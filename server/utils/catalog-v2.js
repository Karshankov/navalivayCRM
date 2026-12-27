import { loadDiscountRecords } from './catalog-discounts.js';
import { listSignificanceMarks } from './significance-marks.js';
import {
  getActiveWholesaleTiers,
  getBulkGroupAverageCostStats,
  getBulkGroupWholesalePrices,
} from '../wholesale-service.js';
import { getBulkGroupLinePrices } from './line-price.js';
import {
  computeIncompleteGroups,
  getIncompleteGroupsSummary,
} from './category-group-completeness.js';
import { attachPosPublications } from '../routes/pos.js';
import { syncProductSearchIndex } from '../services/product-search-service.js';
import { getCachedCoverUrl, resolveCoverImage } from '../services/image-thumbnail-service.js';
import { bumpCatalogRevision } from './catalog-revision.js';

function resolveNodeCoverUrl(kind, id, coverImage, updatedAt) {
  if (!coverImage) return null;
  const raw = String(coverImage).trim();
  if (!raw) return null;
  if (/^https?:\/\//i.test(raw)) return raw;
  const cached = getCachedCoverUrl(raw);
  if (cached) return cached;
  const v = updatedAt ? `?v=${encodeURIComponent(updatedAt)}` : '';
  return `/api/admin/catalog-v2/cover/${kind}/${encodeURIComponent(id)}${v}`;
}

export async function resolveCatalogV2CoverRedirect(db, kind, id) {
  if (kind !== 'category' && kind !== 'group') {
    throw createCatalogV2Error(400, 'invalid_kind', 'Invalid cover kind');
  }
  const table = kind === 'category' ? 'categories' : 'category_groups';
  const row = db.prepare(`SELECT id, cover_image FROM ${table} WHERE id = ?`).get(id);
  if (!row || !row.cover_image) {
    throw createCatalogV2Error(404, 'cover_not_found', 'Cover not found');
  }
  const raw = String(row.cover_image).trim();
  if (/^https?:\/\//i.test(raw)) {
    return { redirectUrl: raw };
  }
  const thumbUrl = await resolveCoverImage(raw, {
    sourceType: kind === 'category' ? 'category' : 'category_group',
    sourceId: id,
    sourceField: 'cover_image',
  });
  if (thumbUrl && !thumbUrl.startsWith('data:')) {
    return { redirectUrl: thumbUrl };
  }
  const match = raw.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (match) {
    return {
      buffer: Buffer.from(match[2], 'base64'),
      contentType: match[1],
    };
  }
  return { redirectUrl: raw };
}

function createCatalogV2Error(status, code, message) {
  return Object.assign(new Error(message || code), { status, code });
}

function toNumber(value, fallback = 0) {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function roundMoney(value) {
  return Math.round(toNumber(value, 0) * 100) / 100;
}

function computePositionCounts(db) {
  const simpleRows = db.prepare(`
    SELECT
      p.categoryId,
      p.groupId,
      COUNT(*) AS positionCount,
      COUNT(*) AS directProductCount,
      COALESCE(SUM(COALESCE(p.stock, 0)), 0) AS retailStock,
      COALESCE(SUM(COALESCE(p.warehouse_stock, 0)), 0) AS warehouseStock,
      COALESCE(SUM(CASE WHEN COALESCE(p.stock, 0) + COALESCE(p.warehouse_stock, 0) > 0 THEN 1 ELSE 0 END), 0) AS inStockCount
    FROM products p
    WHERE COALESCE(p.has_variants, 0) = 0
    GROUP BY p.categoryId, p.groupId
  `).all();

  const variantProductRows = db.prepare(`
    SELECT
      p.id AS productId,
      p.categoryId,
      p.groupId,
      COUNT(v.id) AS variantCount,
      COALESCE(SUM(COALESCE(v.stock, 0)), 0) AS variantRetail,
      COALESCE(SUM(COALESCE(v.warehouse_stock, 0)), 0) AS variantWarehouse,
      COALESCE(SUM(CASE WHEN COALESCE(v.stock, 0) + COALESCE(v.warehouse_stock, 0) > 0 THEN 1 ELSE 0 END), 0) AS variantInStock,
      COALESCE(p.stock, 0) AS baseRetail,
      COALESCE(p.warehouse_stock, 0) AS baseWarehouse
    FROM products p
    LEFT JOIN product_variants v ON v.product_id = p.id
    WHERE COALESCE(p.has_variants, 0) = 1
    GROUP BY p.id
  `).all();

  const bucketByGroup = new Map();
  const ungroupedByCategory = new Map();

  function addToBucket(targetMap, key, delta) {
    const cur = targetMap.get(key) || {
      positionCount: 0,
      directProductCount: 0,
      retailStock: 0,
      warehouseStock: 0,
      inStockCount: 0,
    };
    cur.positionCount += delta.positionCount;
    cur.directProductCount += delta.directProductCount;
    cur.retailStock += delta.retailStock;
    cur.warehouseStock += delta.warehouseStock;
    cur.inStockCount += delta.inStockCount;
    targetMap.set(key, cur);
  }

  for (const row of simpleRows) {
    const delta = {
      positionCount: toNumber(row.positionCount),
      directProductCount: toNumber(row.directProductCount),
      retailStock: toNumber(row.retailStock),
      warehouseStock: toNumber(row.warehouseStock),
      inStockCount: toNumber(row.inStockCount),
    };
    if (row.groupId) {
      addToBucket(bucketByGroup, String(row.groupId), delta);
    } else if (row.categoryId) {
      addToBucket(ungroupedByCategory, String(row.categoryId), delta);
    }
  }

  for (const row of variantProductRows) {
    const hasVariants = toNumber(row.variantCount) > 0;
    const retail = hasVariants ? toNumber(row.variantRetail) : toNumber(row.baseRetail);
    const warehouse = hasVariants ? toNumber(row.variantWarehouse) : toNumber(row.baseWarehouse);
    const delta = {
      positionCount: hasVariants ? toNumber(row.variantCount) : 1,
      directProductCount: 1,
      retailStock: retail,
      warehouseStock: warehouse,
      inStockCount: hasVariants
        ? toNumber(row.variantInStock)
        : (retail + warehouse > 0 ? 1 : 0),
    };
    if (row.groupId) {
      addToBucket(bucketByGroup, String(row.groupId), delta);
    } else if (row.categoryId) {
      addToBucket(ungroupedByCategory, String(row.categoryId), delta);
    }
  }

  return { bucketByGroup, ungroupedByCategory };
}

/**
 * Полное дерево категорий и рекурсивных линеек для «Каталог 2.0» без base64-обложек.
 */
export function buildCatalogV2Tree(db) {
  const categoryRows = db.prepare(`
    SELECT
      c.id,
      c.slug,
      c.name,
      c.[order] AS sortOrder,
      c.hide_empty AS hideEmpty,
      c.cover_image AS rawCoverImage,
      CASE WHEN c.cover_image IS NOT NULL AND c.cover_image != '' THEN 1 ELSE 0 END AS hasCoverImage,
      c.display_mode AS displayMode,
      c.storefront_filters_profile AS storefrontFiltersProfile
    FROM categories c
    ORDER BY c.[order] ASC, c.name ASC
  `).all();

  const categoriesWithPos = attachPosPublications('category', categoryRows);
  const crossSellCounts = new Map(
    db.prepare('SELECT categoryId, COUNT(*) AS cnt FROM category_cross_sells GROUP BY categoryId')
      .all()
      .map((row) => [String(row.categoryId), toNumber(row.cnt)]),
  );

  const groupRows = db.prepare(`
    SELECT
      g.id,
      g.categoryId,
      g.slug,
      g.name,
      g.cover_zoom AS coverZoom,
      g.cover_shift AS coverShift,
      g.cover_offset_y AS coverOffsetY,
      g.cover_manual AS coverManual,
      g.cover_image AS rawCoverImage,
      g.updatedAt AS updatedAt,
      CASE WHEN g.cover_image IS NOT NULL AND g.cover_image != '' THEN 1 ELSE 0 END AS hasCoverImage,
      g.[order] AS sortOrder,
      g.hide_empty AS hideEmpty,
      g.parent_group_id AS parentId,
      g.meta_label AS metaLabel,
      g.meta_value AS metaValue,
      g.min_stock_threshold AS minStockThreshold,
      g.total_control AS totalControl,
      g.new_since AS newSince,
      g.new_until AS newUntil,
      CASE WHEN g.new_until > DATETIME('now') THEN 1 ELSE 0 END AS isNew,
      CAST(julianday(g.new_until) - julianday(g.new_since) AS INTEGER) AS newDaysTotal,
      CAST(CEIL(julianday(g.new_until) - julianday('now')) AS INTEGER) AS newDaysLeft,
      g.waive_description AS waiveDescription,
      g.waive_min_stock AS waiveMinStock,
      g.waive_wholesale AS waiveWholesale,
      g.waive_strength_tier AS waiveStrengthTier,
      g.strength_tier AS strengthTier,
      g.significance_mark_id AS significanceMarkId
    FROM category_groups g
    ORDER BY g.categoryId ASC, g.[order] ASC, g.name ASC
  `).all();

  const groupsWithPos = attachPosPublications('group', groupRows);
  const groupIds = groupsWithPos.map((g) => String(g.id));
  const discounts = loadDiscountRecords();
  const wholesaleMap = getBulkGroupWholesalePrices(groupIds);
  const avgCostMap = getBulkGroupAverageCostStats(groupIds);
  const linePriceMap = getBulkGroupLinePrices(groupIds);
  const { bucketByGroup, ungroupedByCategory } = computePositionCounts(db);

  const nodesById = new Map();
  const childrenByParent = new Map();

  for (const row of groupsWithPos) {
    const id = String(row.id);
    const direct = bucketByGroup.get(id) || {
      positionCount: 0,
      directProductCount: 0,
      retailStock: 0,
      warehouseStock: 0,
      inStockCount: 0,
    };
    const avgCost = avgCostMap.get(id);
    const node = {
      id,
      categoryId: String(row.categoryId),
      slug: row.slug,
      name: row.name,
      order: toNumber(row.sortOrder),
      parentId: row.parentId ? String(row.parentId) : null,
      hasCoverImage: Boolean(row.hasCoverImage),
      coverUrl: resolveNodeCoverUrl('group', id, row.rawCoverImage, row.updatedAt),
      coverZoom: row.coverZoom ?? null,
      coverShift: row.coverShift ?? null,
      coverOffsetY: row.coverOffsetY ?? null,
      coverManual: row.coverManual != null ? Boolean(row.coverManual) : null,
      hideEmpty: Boolean(row.hideEmpty),
      metaLabel: row.metaLabel ?? null,
      metaValue: row.metaValue ?? null,
      minStockThreshold: row.minStockThreshold ?? null,
      totalControl: Boolean(row.totalControl),
      isNew: Boolean(row.isNew),
      newSince: row.newSince ?? null,
      newUntil: row.newUntil ?? null,
      newDaysTotal: row.newDaysTotal ?? null,
      newDaysLeft: row.newDaysLeft ?? null,
      waiveDescription: Boolean(row.waiveDescription),
      waiveMinStock: Boolean(row.waiveMinStock),
      waiveWholesale: Boolean(row.waiveWholesale),
      waiveStrengthTier: Boolean(row.waiveStrengthTier),
      strengthTier: row.strengthTier ?? null,
      significanceMarkId: row.significanceMarkId ?? null,
      posPublication: row.pos_publication ?? null,
      discount: discounts.group.get(id) ?? null,
      wholesalePrices: wholesaleMap.get(id) || {},
      averageCostAuto: avgCost?.averageCostAuto ?? null,
      productsWithCostCount: avgCost?.productsWithCostCount ?? 0,
      linePrice: linePriceMap.get(id) ?? null,
      directProductCount: direct.directProductCount,
      directPositionCount: direct.positionCount,
      directRetailStock: direct.retailStock,
      directWarehouseStock: direct.warehouseStock,
      directInStockCount: direct.inStockCount,
      totalProductCount: direct.directProductCount,
      totalPositionCount: direct.positionCount,
      totalRetailStock: direct.retailStock,
      totalWarehouseStock: direct.warehouseStock,
      totalStock: direct.retailStock + direct.warehouseStock,
      inStockCount: direct.inStockCount,
      childGroupCount: 0,
      hasChildren: false,
    };
    nodesById.set(id, node);
  }

  for (const node of nodesById.values()) {
    const parentKey = node.parentId && nodesById.has(node.parentId) ? node.parentId : `__cat:${node.categoryId}`;
    const list = childrenByParent.get(parentKey) || [];
    list.push(node);
    childrenByParent.set(parentKey, list);
  }

  function aggregateGroup(node, visited = new Set()) {
    if (visited.has(node.id)) {
      return {
        productCount: 0,
        positionCount: 0,
        retailStock: 0,
        warehouseStock: 0,
        inStockCount: 0,
      };
    }
    visited.add(node.id);
    const children = (childrenByParent.get(node.id) || []).sort(
      (a, b) => a.order - b.order || a.name.localeCompare(b.name, 'ru'),
    );
    let productCount = node.directProductCount;
    let positionCount = node.directPositionCount;
    let retailStock = node.directRetailStock;
    let warehouseStock = node.directWarehouseStock;
    let inStockCount = node.directInStockCount;

    for (const child of children) {
      const sub = aggregateGroup(child, visited);
      productCount += sub.productCount;
      positionCount += sub.positionCount;
      retailStock += sub.retailStock;
      warehouseStock += sub.warehouseStock;
      inStockCount += sub.inStockCount;
    }

    node.childGroupCount = children.length;
    node.hasChildren = children.length > 0;
    node.totalProductCount = productCount;
    node.totalPositionCount = positionCount;
    node.totalRetailStock = retailStock;
    node.totalWarehouseStock = warehouseStock;
    node.totalStock = retailStock + warehouseStock;
    node.inStockCount = inStockCount;

    return { productCount, positionCount, retailStock, warehouseStock, inStockCount };
  }

  const orderedGroups = [];
  function collectOrdered(list) {
    list.sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, 'ru'));
    for (const node of list) {
      orderedGroups.push(node);
      const children = childrenByParent.get(node.id) || [];
      if (children.length > 0) {
        collectOrdered(children);
      }
    }
  }

  const categories = categoriesWithPos.map((cat) => {
    const id = String(cat.id);
    const roots = childrenByParent.get(`__cat:${id}`) || [];
    let productCount = 0;
    let positionCount = 0;
    let retailStock = 0;
    let warehouseStock = 0;
    let inStockCount = 0;

    for (const root of roots) {
      const sub = aggregateGroup(root);
      productCount += sub.productCount;
      positionCount += sub.positionCount;
      retailStock += sub.retailStock;
      warehouseStock += sub.warehouseStock;
      inStockCount += sub.inStockCount;
    }
    collectOrdered(roots);

    const ungrouped = ungroupedByCategory.get(id) || {
      positionCount: 0,
      directProductCount: 0,
      retailStock: 0,
      warehouseStock: 0,
      inStockCount: 0,
    };

    return {
      id,
      slug: cat.slug,
      name: cat.name,
      order: toNumber(cat.sortOrder),
      hideEmpty: Boolean(cat.hideEmpty),
      hasCoverImage: Boolean(cat.hasCoverImage),
      coverUrl: resolveNodeCoverUrl('category', id, cat.rawCoverImage, null),
      displayMode: cat.displayMode || 'default',
      storefrontFiltersProfile: cat.storefrontFiltersProfile || 'none',
      posPublication: cat.pos_publication ?? null,
      crossSellCount: crossSellCounts.get(id) || 0,
      childGroupCount: roots.length,
      ungroupedCount: ungrouped.positionCount,
      ungroupedProductCount: ungrouped.directProductCount,
      ungroupedRetailStock: ungrouped.retailStock,
      ungroupedWarehouseStock: ungrouped.warehouseStock,
      ungroupedInStockCount: ungrouped.inStockCount,
      totalProductCount: productCount + ungrouped.directProductCount,
      totalPositionCount: positionCount + ungrouped.positionCount,
      totalRetailStock: retailStock + ungrouped.retailStock,
      totalWarehouseStock: warehouseStock + ungrouped.warehouseStock,
      totalStock: retailStock + warehouseStock + ungrouped.retailStock + ungrouped.warehouseStock,
      inStockCount: inStockCount + ungrouped.inStockCount,
    };
  });

  const summary = categories.reduce(
    (acc, cat) => {
      acc.categoriesCount += 1;
      acc.totalProductCount += cat.totalProductCount;
      acc.totalPositionCount += cat.totalPositionCount;
      acc.totalRetailStock += cat.totalRetailStock;
      acc.totalWarehouseStock += cat.totalWarehouseStock;
      acc.totalStock += cat.totalStock;
      acc.inStockCount += cat.inStockCount;
      return acc;
    },
    {
      categoriesCount: 0,
      groupsCount: orderedGroups.length,
      totalProductCount: 0,
      totalPositionCount: 0,
      totalRetailStock: 0,
      totalWarehouseStock: 0,
      totalStock: 0,
      inStockCount: 0,
    },
  );

  return {
    categories,
    groups: orderedGroups,
    summary,
    incompleteGroups: computeIncompleteGroups(),
    incompleteSummary: getIncompleteGroupsSummary(),
    wholesaleTiers: getActiveWholesaleTiers(),
    significanceMarks: listSignificanceMarks({ includeInactive: false }),
  };
}

function collectDescendantGroupIds(groups, rootGroupId) {
  const childrenMap = new Map();
  for (const g of groups) {
    if (!g.parentId) continue;
    const list = childrenMap.get(g.parentId) || [];
    list.push(g.id);
    childrenMap.set(g.parentId, list);
  }
  const result = new Set([rootGroupId]);
  const queue = [rootGroupId];
  while (queue.length > 0) {
    const cur = queue.shift();
    for (const childId of childrenMap.get(cur) || []) {
      if (!result.has(childId)) {
        result.add(childId);
        queue.push(childId);
      }
    }
  }
  return Array.from(result);
}

/**
 * Список позиций (товаров и отдельных вариантов) для правой области «Каталог 2.0».
 * Фильтрация поиска выполняется в JS для корректного lowerCase кириллицы.
 */
export function queryCatalogV2Items(db, options = {}) {
  const scope = ['all', 'category', 'group', 'ungrouped'].includes(options.scope)
    ? options.scope
    : 'all';
  const categoryId = options.categoryId ? String(options.categoryId) : null;
  const groupId = options.groupId ? String(options.groupId) : null;
  const includeChildren = options.includeChildren !== false && options.includeChildren !== 'false';
  const search = typeof options.search === 'string' ? options.search.trim().toLowerCase() : '';
  const page = Math.max(parseInt(options.page ?? '1', 10) || 1, 1);
  const limit = Math.min(Math.max(parseInt(options.limit ?? '100', 10) || 100, 1), 600);

  const tree = search || (scope === 'group' && includeChildren) ? buildCatalogV2Tree(db) : null;

  let whereSql = '';
  const params = [];

  if (!search) {
    if (scope === 'category' && categoryId) {
      whereSql = 'WHERE p.categoryId = ?';
      params.push(categoryId);
    } else if (scope === 'ungrouped' && categoryId) {
      whereSql = 'WHERE p.categoryId = ? AND p.groupId IS NULL';
      params.push(categoryId);
    } else if (scope === 'group' && groupId) {
      if (includeChildren && tree) {
        const ids = collectDescendantGroupIds(tree.groups, groupId);
        const placeholders = ids.map(() => '?').join(',');
        whereSql = `WHERE p.groupId IN (${placeholders})`;
        params.push(...ids);
      } else {
        whereSql = 'WHERE p.groupId = ?';
        params.push(groupId);
      }
    }
  }

  const productRows = db.prepare(`
    SELECT
      p.id,
      p.categoryId,
      p.groupId,
      p.title,
      p.priceRub,
      p.cost_price AS costPrice,
      p.stock,
      p.warehouse_stock AS warehouseStock,
      p.has_variants AS hasVariants,
      c.name AS categoryName,
      g.name AS groupName
    FROM products p
    LEFT JOIN categories c ON c.id = p.categoryId
    LEFT JOIN category_groups g ON g.id = p.groupId
    ${whereSql}
    ORDER BY c.[order] ASC, g.[order] ASC, p.title COLLATE NOCASE ASC
  `).all(...params);

  const variantProductIds = productRows
    .filter((row) => Boolean(row.hasVariants))
    .map((row) => String(row.id));

  const variantsByProduct = new Map();
  if (variantProductIds.length > 0) {
    const chunkSize = 400;
    for (let i = 0; i < variantProductIds.length; i += chunkSize) {
      const chunk = variantProductIds.slice(i, i + chunkSize);
      const placeholders = chunk.map(() => '?').join(',');
      const vRows = db.prepare(`
        SELECT
          id,
          product_id AS productId,
          name,
          color_code AS colorCode,
          price_rub AS priceRub,
          stock,
          warehouse_stock AS warehouseStock,
          position
        FROM product_variants
        WHERE product_id IN (${placeholders})
        ORDER BY product_id ASC, position ASC, name COLLATE NOCASE ASC
      `).all(...chunk);
      for (const v of vRows) {
        const list = variantsByProduct.get(String(v.productId)) || [];
        list.push(v);
        variantsByProduct.set(String(v.productId), list);
      }
    }
  }

  const discounts = loadDiscountRecords();
  const expanded = [];

  for (const p of productRows) {
    const pid = String(p.id);
    const productDiscount = discounts.product.get(pid) ?? null;
    const groupDiscount = p.groupId ? discounts.group.get(String(p.groupId)) ?? null : null;
    const variants = p.hasVariants ? variantsByProduct.get(pid) || [] : [];

    if (p.hasVariants && variants.length > 0) {
      for (const v of variants) {
        const vid = String(v.id);
        const retailStock = toNumber(v.stock);
        const warehouseStock = toNumber(v.warehouseStock);
        expanded.push({
          rowKey: `${pid}:${vid}`,
          productId: pid,
          variantId: vid,
          categoryId: String(p.categoryId),
          categoryName: p.categoryName || '',
          groupId: p.groupId ? String(p.groupId) : null,
          groupName: p.groupName || null,
          title: p.title,
          variantName: v.name,
          colorCode: v.colorCode ?? null,
          hasVariants: true,
          retailStock,
          warehouseStock,
          totalStock: retailStock + warehouseStock,
          priceRub: v.priceRub != null ? toNumber(v.priceRub) : toNumber(p.priceRub),
          costPrice: toNumber(p.costPrice),
          discount: discounts.variant.get(vid) ?? productDiscount,
          groupDiscount,
        });
      }
    } else {
      const retailStock = toNumber(p.stock);
      const warehouseStock = toNumber(p.warehouseStock);
      expanded.push({
        rowKey: pid,
        productId: pid,
        variantId: null,
        categoryId: String(p.categoryId),
        categoryName: p.categoryName || '',
        groupId: p.groupId ? String(p.groupId) : null,
        groupName: p.groupName || null,
        title: p.title,
        variantName: null,
        colorCode: null,
        hasVariants: Boolean(p.hasVariants),
        retailStock,
        warehouseStock,
        totalStock: retailStock + warehouseStock,
        priceRub: toNumber(p.priceRub),
        costPrice: toNumber(p.costPrice),
        discount: productDiscount,
        groupDiscount,
      });
    }
  }

  let matchedNodes = [];
  let filtered = expanded;

  if (search && tree) {
    filtered = expanded.filter((item) => {
      const haystack = [
        item.title,
        item.variantName || '',
        item.groupName || '',
        item.categoryName || '',
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(search);
    });

    const catMatches = tree.categories
      .filter((c) => c.name.toLowerCase().includes(search))
      .map((c) => ({
        nodeType: 'category',
        id: c.id,
        name: c.name,
        categoryId: c.id,
        parentId: null,
        hasCoverImage: c.hasCoverImage,
        coverUrl: c.coverUrl,
        totalStock: c.totalStock,
        childGroupCount: c.childGroupCount,
        totalProductCount: c.totalPositionCount,
        hasChildren: true,
      }));

    const groupMatches = tree.groups
      .filter((g) => g.name.toLowerCase().includes(search))
      .map((g) => ({
        nodeType: 'group',
        id: g.id,
        name: g.name,
        categoryId: g.categoryId,
        parentId: g.parentId,
        hasCoverImage: g.hasCoverImage,
        coverUrl: g.coverUrl,
        totalStock: g.totalStock,
        childGroupCount: g.childGroupCount,
        totalProductCount: g.totalPositionCount,
        hasChildren: g.hasChildren,
      }));

    matchedNodes = [...catMatches, ...groupMatches];
  }

  const stats = filtered.reduce(
    (acc, item) => {
      acc.totalStock += item.totalStock;
      acc.retailStock += item.retailStock;
      acc.warehouseStock += item.warehouseStock;
      if (item.totalStock > 0) acc.inStockCount += 1;
      acc.totalPositions += 1;
      return acc;
    },
    {
      totalStock: 0,
      retailStock: 0,
      warehouseStock: 0,
      inStockCount: 0,
      totalPositions: 0,
    },
  );

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const offset = (page - 1) * limit;
  const items = filtered.slice(offset, offset + limit);

  return {
    items,
    stats,
    matchedNodes,
    pagination: {
      page,
      limit,
      total,
      totalPages,
      hasMore: offset + items.length < total,
    },
  };
}

/**
 * Массовый перенос выбранных товаров в другую линейку (или в «Без линейки» внутри категории).
 */
export function bulkMoveProductsToGroup(db, { productIds, targetGroupId, targetCategoryId }) {
  const uniqueIds = Array.from(
    new Set((Array.isArray(productIds) ? productIds : []).map((id) => String(id || '').trim()).filter(Boolean)),
  );
  if (uniqueIds.length === 0) {
    throw createCatalogV2Error(400, 'products_required', 'Выберите хотя бы один товар');
  }
  if (uniqueIds.length > 500) {
    throw createCatalogV2Error(400, 'too_many_items', 'За один раз можно перенести не более 500 товаров');
  }

  let nextGroupId = targetGroupId ? String(targetGroupId).trim() : null;
  let nextCategoryId = null;

  if (nextGroupId) {
    const group = db
      .prepare('SELECT id, categoryId FROM category_groups WHERE id = ?')
      .get(nextGroupId);
    if (!group) {
      throw createCatalogV2Error(404, 'group_not_found', 'Целевая линейка не найдена');
    }
    nextCategoryId = String(group.categoryId);
  } else {
    const catId = targetCategoryId ? String(targetCategoryId).trim() : '';
    const category = catId
      ? db.prepare('SELECT id FROM categories WHERE id = ?').get(catId)
      : null;
    if (!category) {
      throw createCatalogV2Error(400, 'category_required', 'Укажите категорию или линейку');
    }
    nextCategoryId = String(category.id);
    nextGroupId = null;
  }

  const updateStmt = db.prepare('UPDATE products SET categoryId = ?, groupId = ? WHERE id = ?');
  const tx = db.transaction(() => {
    let updatedCount = 0;
    for (const productId of uniqueIds) {
      const info = updateStmt.run(nextCategoryId, nextGroupId, productId);
      updatedCount += info.changes;
    }
    return updatedCount;
  });

  const updatedCount = tx();
  syncProductSearchIndex();
  bumpCatalogRevision(db, 'catalog-v2:bulk-move-group');

  return {
    ok: true,
    updatedCount,
    categoryId: nextCategoryId,
    groupId: nextGroupId,
  };
}

/**
 * Массовое обновление розничной цены для выбранных товаров и/или вариантов.
 */
export function bulkUpdateCatalogPrices(db, { items, priceRub }) {
  const numericPrice = Number(priceRub);
  if (!Number.isFinite(numericPrice) || numericPrice < 0) {
    throw createCatalogV2Error(400, 'invalid_price', 'Укажите корректную неотрицательную цену');
  }
  const normalizedPrice = roundMoney(numericPrice);

  const normalizedItems = [];
  const seen = new Set();
  for (const raw of Array.isArray(items) ? items : []) {
    const productId = String(raw?.productId || '').trim();
    const variantId = raw?.variantId ? String(raw.variantId).trim() : null;
    if (!productId) continue;
    const key = variantId ? `${productId}:${variantId}` : productId;
    if (seen.has(key)) continue;
    seen.add(key);
    normalizedItems.push({ productId, variantId });
  }

  if (normalizedItems.length === 0) {
    throw createCatalogV2Error(400, 'items_required', 'Выберите хотя бы одну позицию');
  }
  if (normalizedItems.length > 500) {
    throw createCatalogV2Error(400, 'too_many_items', 'За один раз можно обновить не более 500 позиций');
  }

  const updateProductStmt = db.prepare('UPDATE products SET priceRub = ? WHERE id = ?');
  const updateVariantStmt = db.prepare('UPDATE product_variants SET price_rub = ? WHERE id = ? AND product_id = ?');

  const tx = db.transaction(() => {
    let updatedCount = 0;
    for (const item of normalizedItems) {
      if (item.variantId) {
        updatedCount += updateVariantStmt.run(normalizedPrice, item.variantId, item.productId).changes;
      } else {
        updatedCount += updateProductStmt.run(normalizedPrice, item.productId).changes;
      }
    }
    return updatedCount;
  });

  const updatedCount = tx();
  syncProductSearchIndex();
  bumpCatalogRevision(db, 'catalog-v2:bulk-price');

  return {
    ok: true,
    updatedCount,
    priceRub: normalizedPrice,
  };
}
