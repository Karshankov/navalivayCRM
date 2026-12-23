import crypto from "crypto";
import { db } from "../db.js";
import { resolveCatalogUnitPrice } from "./order-line-pricing.js";
import {
  applyDiscountToPrice,
  loadActiveDiscounts,
  pickDiscountFromMaps,
  resolveDiscountPrice,
} from "./catalog-discounts.js";

const PUBLIC_LOT_CARDS_CACHE_TTL_MS = 10_000;
let publicLotCardsCache = { expiresAt: 0, data: null };

export function invalidatePublicLotsCache() {
  publicLotCardsCache = { expiresAt: 0, data: null };
}

export const VALID_LOT_THEMES = new Set(["red", "blue", "graphite"]);
export const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
export const VALID_PRICING_MODES = new Set(["fixed", "dynamic", "discount_rub"]);
export const VALID_STEP_PRICING_MODES = new Set([
  "included",
  "catalog",
  "gift",
  "fixed_price",
  "discount_rub",
  "percent_discount",
]);
export const VALID_TARGET_TYPES = new Set(["category", "group", "product"]);

function isValidTheme(val) {
  return VALID_LOT_THEMES.has(val) || HEX_COLOR_RE.test(val);
}

function clampNumber(val, min, max, fallback) {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

function roundMoney(value) {
  return Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;
}

function generateId(prefix) {
  return `${prefix}_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
}

function parseBoolInt(value, defaultVal = 0) {
  if (value === undefined || value === null) return defaultVal ? 1 : 0;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value === "number") return value ? 1 : 0;
  if (typeof value === "string") {
    const v = value.trim().toLowerCase();
    if (v === "true" || v === "1" || v === "yes") return 1;
    if (v === "false" || v === "0" || v === "no") return 0;
  }
  return defaultVal ? 1 : 0;
}

/**
 * Validates and normalizes incoming admin lot payload.
 */
export function normalizeLotPayload(raw = {}) {
  const title = String(raw.title ?? "").trim();
  if (!title) {
    const err = new Error("Укажите название лота");
    err.status = 400;
    err.code = "lot_title_required";
    throw err;
  }

  const kicker = String(raw.kicker ?? "").trim();
  const description = String(raw.description ?? "").trim();
  const image_url = raw.image_url ? String(raw.image_url).trim() : null;
  const image_scale = Math.round(clampNumber(raw.image_scale, 0.4, 2.5, 1) * 100) / 100;
  const image_offset_x = Math.round(clampNumber(raw.image_offset_x, -80, 80, 0));
  const image_offset_y = Math.round(clampNumber(raw.image_offset_y, -80, 80, 0));
  const rawTheme = String(raw.theme || "").trim();
  const theme = isValidTheme(rawTheme) ? rawTheme : "red";
  const cta_label = String(raw.cta_label ?? "").trim() || "Собрать";
  const pricing_mode = VALID_PRICING_MODES.has(String(raw.pricing_mode || "").trim())
    ? String(raw.pricing_mode).trim()
    : "fixed";

  let fixed_price = null;
  let discount_rub = null;
  if (pricing_mode === "fixed") {
    const parsed = Number(raw.fixed_price);
    if (!Number.isFinite(parsed) || parsed < 0) {
      const err = new Error("Укажите корректную фиксированную цену лота");
      err.status = 400;
      err.code = "lot_fixed_price_invalid";
      throw err;
    }
    fixed_price = roundMoney(parsed);
  } else if (pricing_mode === "discount_rub") {
    const parsed = Number(raw.discount_rub);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      const err = new Error("Укажите корректную скидку в рублях (больше 0)");
      err.status = 400;
      err.code = "lot_discount_rub_invalid";
      throw err;
    }
    discount_rub = roundMoney(parsed);
  }

  let old_price = null;
  if (raw.old_price !== undefined && raw.old_price !== null && raw.old_price !== "") {
    const parsedOld = Number(raw.old_price);
    if (Number.isFinite(parsedOld) && parsedOld > 0) {
      old_price = roundMoney(parsedOld);
    }
  }

  const cashback_accrual_enabled = parseBoolInt(raw.cashback_accrual_enabled, 0);
  const cashback_redemption_enabled = parseBoolInt(raw.cashback_redemption_enabled, 1);
  const cashback_level_progress_enabled = parseBoolInt(raw.cashback_level_progress_enabled, 1);
  const is_active = parseBoolInt(raw.is_active, 1);

  const rawSteps = Array.isArray(raw.steps) ? raw.steps : [];
  if (rawSteps.length === 0) {
    const err = new Error("Добавьте хотя бы один шаг в лот");
    err.status = 400;
    err.code = "lot_steps_required";
    throw err;
  }

  const steps = rawSteps.map((s, idx) => {
    const stepTitle = String(s?.title ?? "").trim();
    const shortLabel = String(s?.short_label ?? "").trim() || stepTitle || `Шаг ${idx + 1}`;
    const subtitle = String(s?.subtitle ?? "").trim();
    const requiredQty = Math.max(1, Math.min(20, Math.floor(Number(s?.required_qty || 1))));
    const rawMode = String(s?.step_pricing_mode || "").trim();
    const step_pricing_mode = pricing_mode === "fixed" || pricing_mode === "discount_rub"
      ? "included"
      : (VALID_STEP_PRICING_MODES.has(rawMode) && rawMode !== "included" ? rawMode : "catalog");

    let step_price_value = 0;
    if (step_pricing_mode === "fixed_price" || step_pricing_mode === "discount_rub") {
      const val = Number(s?.step_price_value);
      step_price_value = Number.isFinite(val) && val >= 0 ? roundMoney(val) : 0;
    } else if (step_pricing_mode === "percent_discount") {
      const val = Number(s?.step_price_value);
      step_price_value = Number.isFinite(val) ? Math.max(0, Math.min(100, val)) : 0;
    }

    const badge_label = String(s?.badge_label ?? "").trim()
      || (step_pricing_mode === "gift" ? "В подарок" : "");

    const rawTargets = Array.isArray(s?.targets) ? s.targets : [];
    const seenTargets = new Set();
    const targets = [];
    for (const t of rawTargets) {
      const tType = String(t?.target_type || "").trim();
      const tId = String(t?.target_id || "").trim();
      if (!VALID_TARGET_TYPES.has(tType) || !tId) continue;
      const dedupKey = `${tType}:${tId}`;
      if (seenTargets.has(dedupKey)) continue;
      seenTargets.add(dedupKey);
      targets.push({ target_type: tType, target_id: tId });
    }

    if (targets.length === 0) {
      const err = new Error(`Выберите хотя бы одну категорию, линейку или товар для шага «${shortLabel}»`);
      err.status = 400;
      err.code = "lot_step_targets_required";
      throw err;
    }

    return {
      id: s?.id && String(s.id).trim() ? String(s.id).trim() : generateId("lstep"),
      step_order: idx,
      short_label: shortLabel,
      title: stepTitle || shortLabel,
      subtitle,
      required_qty: requiredQty,
      step_pricing_mode,
      step_price_value,
      badge_label,
      targets,
    };
  });

  return {
    title,
    kicker,
    description,
    image_url,
    image_scale,
    image_offset_x,
    image_offset_y,
    theme,
    cta_label,
    pricing_mode,
    fixed_price,
    discount_rub,
    old_price,
    cashback_accrual_enabled,
    cashback_redemption_enabled,
    cashback_level_progress_enabled,
    is_active,
    steps,
  };
}

/**
 * Helper: collect all descendant group IDs for a given set of group IDs.
 */
function expandGroupHierarchy(groupIds) {
  if (!groupIds.length) return new Set();
  const allGroups = db.prepare("SELECT id, parent_group_id FROM category_groups").all();
  const childrenByParent = new Map();
  for (const g of allGroups) {
    if (!g.parent_group_id) continue;
    const list = childrenByParent.get(g.parent_group_id) || [];
    list.push(g.id);
    childrenByParent.set(g.parent_group_id, list);
  }
  const result = new Set(groupIds);
  const queue = [...groupIds];
  while (queue.length > 0) {
    const current = queue.shift();
    const children = childrenByParent.get(current) || [];
    for (const childId of children) {
      if (!result.has(childId)) {
        result.add(childId);
        queue.push(childId);
      }
    }
  }
  return result;
}

/**
 * Resolves all products matching a step's targets.
 */
function resolveTargetProductRows(targets) {
  const categoryIds = [];
  const groupIds = [];
  const productIds = [];

  for (const t of targets) {
    if (t.target_type === "category") categoryIds.push(t.target_id);
    else if (t.target_type === "group") groupIds.push(t.target_id);
    else if (t.target_type === "product") productIds.push(t.target_id);
  }

  const expandedGroupIds = Array.from(expandGroupHierarchy(groupIds));
  const conditions = [];
  const params = [];

  if (categoryIds.length > 0) {
    conditions.push(`p.categoryId IN (${categoryIds.map(() => "?").join(",")})`);
    params.push(...categoryIds);
  }
  if (expandedGroupIds.length > 0) {
    conditions.push(`p.groupId IN (${expandedGroupIds.map(() => "?").join(",")})`);
    params.push(...expandedGroupIds);
  }
  if (productIds.length > 0) {
    conditions.push(`p.id IN (${productIds.map(() => "?").join(",")})`);
    params.push(...productIds);
  }

  if (conditions.length === 0) return [];

  return db
    .prepare(
      `SELECT p.id,
              p.title,
              p.categoryId,
              p.groupId,
              p.priceRub,
              p.stock,
              p.has_variants,
              p.use_category_image,
              c.name AS category_name,
              g.name AS group_name,
              g.meta_value AS group_description,
              CASE WHEN g.cover_image LIKE '/uploads/%' THEN g.cover_image ELSE NULL END AS group_cover_path,
              g.parent_group_id AS group_parent_id,
              pg.name AS parent_group_name
       FROM products p
       LEFT JOIN categories c ON c.id = p.categoryId
       LEFT JOIN category_groups g ON g.id = p.groupId
       LEFT JOIN category_groups pg ON pg.id = g.parent_group_id
       WHERE (${conditions.join(" OR ")})
       ORDER BY COALESCE(g.[order], 9999) ASC, p.title ASC`,
    )
    .all(...params);
}

function buildLightweightCoverUrl(product) {
  if (product.group_cover_path && String(product.group_cover_path).startsWith("/uploads/")) {
    return product.group_cover_path;
  }
  if (product.groupId) {
    return `/api/category-groups/${encodeURIComponent(product.groupId)}/cover`;
  }
  return null;
}

/**
 * Resolves in-stock variants per productId (lightweight — never loads base64 color_image).
 */
function loadInStockVariantsMap(productIds) {
  const map = new Map();
  if (!productIds.length) return map;
  const rows = db
    .prepare(
      `SELECT id, product_id, name, color_code, price_rub, stock, position
       FROM product_variants
       WHERE product_id IN (${productIds.map(() => "?").join(",")})
         AND COALESCE(stock, 0) > 0
       ORDER BY position ASC, name ASC`,
    )
    .all(...productIds);
  for (const row of rows) {
    const list = map.get(row.product_id) || [];
    list.push(row);
    map.set(row.product_id, list);
  }
  return map;
}

/**
 * Computes effective retail unit price of a product/variant (with active catalog discount if any).
 * Accepts optional preloaded activeDiscounts map to avoid N+1 SQL queries.
 */
function computeEffectiveRetailPrice(product, variant = null, activeDiscounts = null) {
  const basePrice = resolveCatalogUnitPrice(variant?.price_rub, product.priceRub);
  if (basePrice <= 0) return 0;
  const target = {
    productId: product.id,
    variantId: variant?.id || null,
    groupId: product.groupId || null,
  };
  const discountPrice = activeDiscounts
    ? pickDiscountFromMaps(activeDiscounts, target)
    : resolveDiscountPrice(target);
  return applyDiscountToPrice(basePrice, discountPrice);
}

/**
 * Computes the unit price of an option inside a dynamic step.
 */
function computeStepOptionDisplayPrice(step, pricingMode, effectiveRetailPrice) {
  if (pricingMode === "fixed") return null;
  if (pricingMode === "discount_rub") return roundMoney(effectiveRetailPrice);
  if (step.step_pricing_mode === "gift") return 0;
  if (step.step_pricing_mode === "catalog") return roundMoney(effectiveRetailPrice);
  if (step.step_pricing_mode === "discount_rub") {
    const disc = Math.max(0, Number(step.step_price_value || 0));
    const perUnitDisc = disc / Math.max(1, Number(step.required_qty || 1));
    return roundMoney(Math.max(0, effectiveRetailPrice - perUnitDisc));
  }
  if (step.step_pricing_mode === "percent_discount") {
    const pct = Math.max(0, Math.min(100, Number(step.step_price_value || 0)));
    return roundMoney(effectiveRetailPrice * (1 - pct / 100));
  }
  if (step.step_pricing_mode === "fixed_price") {
    const perUnit = Number(step.step_price_value || 0) / Math.max(1, Number(step.required_qty || 1));
    return roundMoney(perUnit);
  }
  return roundMoney(effectiveRetailPrice);
}

/**
 * Resolves a single step into accordion families with strictly in-stock options (stock > 0).
 */
export function resolveStepForStorefront(step, pricingMode, activeDiscounts = null) {
  const productRows = resolveTargetProductRows(step.targets || []);
  if (productRows.length === 0) {
    return {
      families: [],
      totalAvailableStock: 0,
      optionCount: 0,
    };
  }

  const discounts = activeDiscounts || loadActiveDiscounts();
  const productIds = productRows.map((p) => p.id);
  const variantsMap = loadInStockVariantsMap(productIds);

  // Build families:
  // - Products with variants -> each product (or its group) is an accordion family with models/color options
  // - Products without variants in a group -> group is an accordion family with flavors/products as options
  // - Direct products without group -> grouped under category name (or standalone)
  const familyMap = new Map();
  let totalAvailableStock = 0;
  let optionCount = 0;

  for (const product of productRows) {
    const hasVariants = Boolean(product.has_variants);
    const productImage = buildLightweightCoverUrl(product);

    if (hasVariants) {
      const variants = variantsMap.get(product.id) || [];
      if (variants.length === 0) continue;

      const familyKey = product.groupId ? `group:${product.groupId}` : `product:${product.id}`;
      let family = familyMap.get(familyKey);
      if (!family) {
        family = {
          id: familyKey,
          title: product.group_name || product.title,
          description: product.group_description || "",
          image: productImage,
          kind: "device",
          minPrice: null,
          maxPrice: null,
          models: [],
          _modelMap: new Map(),
        };
        familyMap.set(familyKey, family);
      }

      let model = family._modelMap.get(product.id);
      if (!model) {
        model = {
          productId: product.id,
          title: product.title,
          options: [],
        };
        family._modelMap.set(product.id, model);
        family.models.push(model);
      }

      for (const variant of variants) {
        const stock = Number(variant.stock || 0);
        if (stock <= 0) continue;
        const retailPrice = computeEffectiveRetailPrice(product, variant, discounts);
        if (retailPrice <= 0) continue;
        const displayPrice = computeStepOptionDisplayPrice(step, pricingMode, retailPrice);

        if (displayPrice !== null) {
          family.minPrice = family.minPrice === null ? displayPrice : Math.min(family.minPrice, displayPrice);
          family.maxPrice = family.maxPrice === null ? displayPrice : Math.max(family.maxPrice, displayPrice);
        }

        model.options.push({
          key: `${product.id}::${variant.id}`,
          productId: product.id,
          variantId: variant.id,
          productTitle: product.title,
          groupName: product.group_name || null,
          label: variant.name,
          colorCode: variant.color_code || null,
          colorImage: null,
          image: productImage,
          stock,
          retailPrice,
          displayPrice,
        });
        totalAvailableStock += stock;
        optionCount += 1;
      }
    } else {
      const stock = Number(product.stock || 0);
      if (stock <= 0) continue;
      const retailPrice = computeEffectiveRetailPrice(product, null, discounts);
      if (retailPrice <= 0) continue;
      const displayPrice = computeStepOptionDisplayPrice(step, pricingMode, retailPrice);

      const familyKey = product.groupId
        ? `group:${product.groupId}`
        : `cat:${product.categoryId || "direct"}`;
      let family = familyMap.get(familyKey);
      if (!family) {
        family = {
          id: familyKey,
          title: product.group_name || product.category_name || "Товары",
          description: product.group_description || "",
          image: productImage,
          kind: "line",
          minPrice: null,
          maxPrice: null,
          models: [
            {
              productId: null,
              title: "Варианты",
              options: [],
            },
          ],
          _modelMap: null,
        };
        familyMap.set(familyKey, family);
      }

      if (displayPrice !== null) {
        family.minPrice = family.minPrice === null ? displayPrice : Math.min(family.minPrice, displayPrice);
        family.maxPrice = family.maxPrice === null ? displayPrice : Math.max(family.maxPrice, displayPrice);
      }

      family.models[0].options.push({
        key: `${product.id}::`,
        productId: product.id,
        variantId: null,
        productTitle: product.title,
        groupName: product.group_name || null,
        label: product.title,
        colorCode: null,
        colorImage: null,
        image: productImage,
        stock,
        retailPrice,
        displayPrice,
      });
      totalAvailableStock += stock;
      optionCount += 1;
    }
  }

  const families = Array.from(familyMap.values())
    .map((f) => {
      const cleanModels = f.models.filter((m) => m.options.length > 0);
      return {
        id: f.id,
        title: f.title,
        description: f.description,
        image: f.image,
        kind: f.kind,
        minPrice: f.minPrice,
        maxPrice: f.maxPrice,
        models: cleanModels,
      };
    })
    .filter((f) => f.models.length > 0);

  return {
    families,
    totalAvailableStock,
    optionCount,
  };
}

function hydrateLotRows(lotRows) {
  if (!lotRows.length) return [];
  const lotIds = lotRows.map((l) => l.id);
  const stepRows = db
    .prepare(
      `SELECT * FROM lot_steps
       WHERE lot_id IN (${lotIds.map(() => "?").join(",")})
       ORDER BY step_order ASC`,
    )
    .all(...lotIds);

  const stepIds = stepRows.map((s) => s.id);
  const targetRows = stepIds.length
    ? db
        .prepare(
          `SELECT * FROM lot_step_targets
           WHERE step_id IN (${stepIds.map(() => "?").join(",")})
           ORDER BY display_order ASC`,
        )
        .all(...stepIds)
    : [];

  const targetsByStep = new Map();
  for (const t of targetRows) {
    const list = targetsByStep.get(t.step_id) || [];
    list.push({
      id: t.id,
      target_type: t.target_type,
      target_id: t.target_id,
      display_order: t.display_order,
    });
    targetsByStep.set(t.step_id, list);
  }

  const stepsByLot = new Map();
  for (const s of stepRows) {
    const list = stepsByLot.get(s.lot_id) || [];
    list.push({
      id: s.id,
      lot_id: s.lot_id,
      step_order: s.step_order,
      short_label: s.short_label,
      title: s.title,
      subtitle: s.subtitle || "",
      required_qty: Number(s.required_qty || 1),
      step_pricing_mode: s.step_pricing_mode || "included",
      step_price_value: Number(s.step_price_value || 0),
      badge_label: s.badge_label || "",
      targets: targetsByStep.get(s.id) || [],
    });
    stepsByLot.set(s.lot_id, list);
  }

  return lotRows.map((l) => ({
    id: l.id,
    title: l.title,
    kicker: l.kicker || "",
    description: l.description || "",
    image_url: l.image_url || null,
    image_scale: l.image_scale !== null && l.image_scale !== undefined ? Number(l.image_scale) : 1,
    image_offset_x: l.image_offset_x !== null && l.image_offset_x !== undefined ? Number(l.image_offset_x) : 0,
    image_offset_y: l.image_offset_y !== null && l.image_offset_y !== undefined ? Number(l.image_offset_y) : 0,
    theme: l.theme || "red",
    cta_label: l.cta_label || "Собрать",
    pricing_mode: l.pricing_mode || "fixed",
    fixed_price: l.fixed_price !== null && l.fixed_price !== undefined ? Number(l.fixed_price) : null,
    discount_rub: l.discount_rub !== null && l.discount_rub !== undefined ? Number(l.discount_rub) : null,
    old_price: l.old_price !== null && l.old_price !== undefined ? Number(l.old_price) : null,
    cashback_accrual_enabled: Boolean(l.cashback_accrual_enabled),
    cashback_redemption_enabled: Boolean(l.cashback_redemption_enabled),
    cashback_level_progress_enabled: Boolean(l.cashback_level_progress_enabled),
    is_active: Boolean(l.is_active),
    display_order: Number(l.display_order || 0),
    created_at: l.created_at,
    updated_at: l.updated_at,
    steps: stepsByLot.get(l.id) || [],
  }));
}

/**
 * Fast SQL-only stock availability check for a single step (avoids building full families trees).
 */
function countStepAvailableStock(targets) {
  const categoryIds = [];
  const groupIds = [];
  const productIds = [];

  for (const t of targets || []) {
    if (t.target_type === "category") categoryIds.push(t.target_id);
    else if (t.target_type === "group") groupIds.push(t.target_id);
    else if (t.target_type === "product") productIds.push(t.target_id);
  }

  const expandedGroupIds = Array.from(expandGroupHierarchy(groupIds));
  const conditions = [];
  const params = [];

  if (categoryIds.length > 0) {
    conditions.push(`p.categoryId IN (${categoryIds.map(() => "?").join(",")})`);
    params.push(...categoryIds);
  }
  if (expandedGroupIds.length > 0) {
    conditions.push(`p.groupId IN (${expandedGroupIds.map(() => "?").join(",")})`);
    params.push(...expandedGroupIds);
  }
  if (productIds.length > 0) {
    conditions.push(`p.id IN (${productIds.map(() => "?").join(",")})`);
    params.push(...productIds);
  }

  if (conditions.length === 0) return 0;

  const whereClause = `(${conditions.join(" OR ")})`;
  const nonVariantRow = db
    .prepare(
      `SELECT COALESCE(SUM(p.stock), 0) AS total
       FROM products p
       WHERE ${whereClause}
         AND COALESCE(p.has_variants, 0) = 0
         AND COALESCE(p.stock, 0) > 0
         AND COALESCE(p.priceRub, 0) > 0`,
    )
    .get(...params);

  const variantRow = db
    .prepare(
      `SELECT COALESCE(SUM(v.stock), 0) AS total
       FROM products p
       JOIN product_variants v ON v.product_id = p.id
       WHERE ${whereClause}
         AND COALESCE(p.has_variants, 0) = 1
         AND COALESCE(v.stock, 0) > 0
         AND COALESCE(v.price_rub, p.priceRub, 0) > 0`,
    )
    .get(...params);

  return Number(nonVariantRow?.total || 0) + Number(variantRow?.total || 0);
}

/**
 * Lightweight public lot cards for /api/bootstrap and Home screen (~1-3 KB, <10 ms).
 * Omits heavy per-step product trees; full steps are loaded on demand via getPublicLotById().
 */
export function getPublicLotCards({ bypassCache = false } = {}) {
  const now = Date.now();
  if (!bypassCache && publicLotCardsCache.data && now < publicLotCardsCache.expiresAt) {
    return publicLotCardsCache.data;
  }

  const lotRows = db
    .prepare("SELECT * FROM lots WHERE is_active = 1 ORDER BY display_order ASC, created_at ASC")
    .all();

  const hydrated = hydrateLotRows(lotRows);
  const availableCards = [];

  for (const lot of hydrated) {
    if (!lot.steps.length) continue;
    let isLotAvailable = true;
    const summarySteps = [];

    for (const step of lot.steps) {
      const availableStock = countStepAvailableStock(step.targets);
      if (availableStock < step.required_qty) {
        isLotAvailable = false;
        break;
      }
      summarySteps.push({
        id: step.id,
        step_order: step.step_order,
        short_label: step.short_label,
        title: step.title,
        subtitle: step.subtitle,
        required_qty: step.required_qty,
        step_pricing_mode: step.step_pricing_mode,
        step_price_value: step.step_price_value,
        badge_label: step.badge_label,
        families: [],
      });
    }

    if (isLotAvailable) {
      availableCards.push({
        ...lot,
        detailsLoaded: false,
        steps: summarySteps,
      });
    }
  }

  publicLotCardsCache = {
    expiresAt: now + PUBLIC_LOT_CARDS_CACHE_TTL_MS,
    data: availableCards,
  };
  return availableCards;
}

/**
 * Resolves a single active public lot with its full in-stock families/options.
 */
export function getPublicLotById(lotId) {
  const row = db.prepare("SELECT * FROM lots WHERE id = ? AND is_active = 1").get(lotId);
  if (!row) return null;
  const lot = hydrateLotRows([row])[0];
  if (!lot || !lot.steps.length) return null;

  const activeDiscounts = loadActiveDiscounts();
  const resolvedSteps = [];
  for (const step of lot.steps) {
    const resolved = resolveStepForStorefront(step, lot.pricing_mode, activeDiscounts);
    if (resolved.totalAvailableStock < step.required_qty || resolved.families.length === 0) {
      return null;
    }
    resolvedSteps.push({
      id: step.id,
      step_order: step.step_order,
      short_label: step.short_label,
      title: step.title,
      subtitle: step.subtitle,
      required_qty: step.required_qty,
      step_pricing_mode: step.step_pricing_mode,
      step_price_value: step.step_price_value,
      badge_label: step.badge_label,
      families: resolved.families,
    });
  }

  return {
    ...lot,
    detailsLoaded: true,
    steps: resolvedSteps,
  };
}

/**
 * Public storefront lots: active only, with resolved in-stock families.
 * Automatically hides any lot where any step has fewer available units than required_qty.
 */
export function getPublicLots() {
  const lotRows = db
    .prepare("SELECT * FROM lots WHERE is_active = 1 ORDER BY display_order ASC, created_at ASC")
    .all();

  const hydrated = hydrateLotRows(lotRows);
  const activeDiscounts = loadActiveDiscounts();
  const availableLots = [];

  for (const lot of hydrated) {
    if (!lot.steps.length) continue;
    let isLotAvailable = true;
    const resolvedSteps = [];

    for (const step of lot.steps) {
      const resolved = resolveStepForStorefront(step, lot.pricing_mode, activeDiscounts);
      if (resolved.totalAvailableStock < step.required_qty || resolved.families.length === 0) {
        isLotAvailable = false;
        break;
      }
      resolvedSteps.push({
        id: step.id,
        step_order: step.step_order,
        short_label: step.short_label,
        title: step.title,
        subtitle: step.subtitle,
        required_qty: step.required_qty,
        step_pricing_mode: step.step_pricing_mode,
        step_price_value: step.step_price_value,
        badge_label: step.badge_label,
        families: resolved.families,
      });
    }

    if (isLotAvailable) {
      availableLots.push({
        ...lot,
        detailsLoaded: true,
        steps: resolvedSteps,
      });
    }
  }

  return availableLots;
}

/**
 * Admin listing: all lots with live availability diagnostics.
 */
export function listAdminLots() {
  const lotRows = db
    .prepare("SELECT * FROM lots ORDER BY display_order ASC, created_at DESC")
    .all();

  const hydrated = hydrateLotRows(lotRows);
  return hydrated.map((lot) => {
    const unavailableSteps = [];
    let isAvailableOnStorefront = lot.is_active && lot.steps.length > 0;
    for (const step of lot.steps) {
      const availableStock = countStepAvailableStock(step.targets);
      if (availableStock < step.required_qty) {
        isAvailableOnStorefront = false;
        unavailableSteps.push(step.short_label);
      }
    }
    return {
      ...lot,
      is_available_on_storefront: isAvailableOnStorefront,
      unavailable_steps: unavailableSteps,
    };
  });
}

export function getAdminLotById(id) {
  const row = db.prepare("SELECT * FROM lots WHERE id = ?").get(id);
  if (!row) return null;
  return hydrateLotRows([row])[0] || null;
}

export function createLot(rawPayload) {
  const data = normalizeLotPayload(rawPayload);
  const lotId = generateId("lot");
  const maxOrderRow = db.prepare("SELECT COALESCE(MAX(display_order), -1) AS m FROM lots").get();
  const displayOrder = Number(maxOrderRow?.m ?? -1) + 1;

  const tx = db.transaction(() => {
    db.prepare(
      `INSERT INTO lots (
        id, title, kicker, description, image_url,
        image_scale, image_offset_x, image_offset_y,
        theme, cta_label,
        pricing_mode, fixed_price, discount_rub, old_price,
        cashback_accrual_enabled, cashback_redemption_enabled, cashback_level_progress_enabled,
        is_active, display_order
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      lotId,
      data.title,
      data.kicker,
      data.description,
      data.image_url,
      data.image_scale,
      data.image_offset_x,
      data.image_offset_y,
      data.theme,
      data.cta_label,
      data.pricing_mode,
      data.fixed_price,
      data.discount_rub,
      data.old_price,
      data.cashback_accrual_enabled,
      data.cashback_redemption_enabled,
      data.cashback_level_progress_enabled,
      data.is_active,
      displayOrder,
    );

    const insertStep = db.prepare(
      `INSERT INTO lot_steps (
        id, lot_id, step_order, short_label, title, subtitle,
        required_qty, step_pricing_mode, step_price_value, badge_label
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    const insertTarget = db.prepare(
      `INSERT INTO lot_step_targets (id, step_id, target_type, target_id, display_order)
       VALUES (?, ?, ?, ?, ?)`,
    );

    for (const step of data.steps) {
      const stepId = generateId("lstep");
      insertStep.run(
        stepId,
        lotId,
        step.step_order,
        step.short_label,
        step.title,
        step.subtitle,
        step.required_qty,
        step.step_pricing_mode,
        step.step_price_value,
        step.badge_label,
      );
      step.targets.forEach((t, tIdx) => {
        insertTarget.run(generateId("ltgt"), stepId, t.target_type, t.target_id, tIdx);
      });
    }
  });

  tx();
  invalidatePublicLotsCache();
  return getAdminLotById(lotId);
}

export function updateLot(id, rawPayload) {
  const existing = db.prepare("SELECT id FROM lots WHERE id = ?").get(id);
  if (!existing) {
    const err = new Error("Лот не найден");
    err.status = 404;
    err.code = "lot_not_found";
    throw err;
  }

  const data = normalizeLotPayload(rawPayload);

  const existingStepRows = db
    .prepare("SELECT id FROM lot_steps WHERE lot_id = ?")
    .all(id);
  const existingStepIds = new Set(existingStepRows.map((r) => String(r.id)));
  const usedStepIds = new Set();

  const tx = db.transaction(() => {
    db.prepare(
      `UPDATE lots
       SET title = ?,
           kicker = ?,
           description = ?,
           image_url = ?,
           image_scale = ?,
           image_offset_x = ?,
           image_offset_y = ?,
           theme = ?,
           cta_label = ?,
           pricing_mode = ?,
           fixed_price = ?,
           discount_rub = ?,
           old_price = ?,
           cashback_accrual_enabled = ?,
           cashback_redemption_enabled = ?,
           cashback_level_progress_enabled = ?,
           is_active = ?,
           updated_at = DATETIME('now')
       WHERE id = ?`,
    ).run(
      data.title,
      data.kicker,
      data.description,
      data.image_url,
      data.image_scale,
      data.image_offset_x,
      data.image_offset_y,
      data.theme,
      data.cta_label,
      data.pricing_mode,
      data.fixed_price,
      data.discount_rub,
      data.old_price,
      data.cashback_accrual_enabled,
      data.cashback_redemption_enabled,
      data.cashback_level_progress_enabled,
      data.is_active,
      id,
    );

    db.prepare("DELETE FROM lot_steps WHERE lot_id = ?").run(id);

    const insertStep = db.prepare(
      `INSERT INTO lot_steps (
        id, lot_id, step_order, short_label, title, subtitle,
        required_qty, step_pricing_mode, step_price_value, badge_label
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    const insertTarget = db.prepare(
      `INSERT INTO lot_step_targets (id, step_id, target_type, target_id, display_order)
       VALUES (?, ?, ?, ?, ?)`,
    );

    for (const step of data.steps) {
      const candidateId = step.id ? String(step.id).trim() : "";
      const stepId =
        candidateId && existingStepIds.has(candidateId) && !usedStepIds.has(candidateId)
          ? candidateId
          : generateId("lstep");
      usedStepIds.add(stepId);
      insertStep.run(
        stepId,
        id,
        step.step_order,
        step.short_label,
        step.title,
        step.subtitle,
        step.required_qty,
        step.step_pricing_mode,
        step.step_price_value,
        step.badge_label,
      );
      step.targets.forEach((t, tIdx) => {
        insertTarget.run(generateId("ltgt"), stepId, t.target_type, t.target_id, tIdx);
      });
    }
  });

  tx();
  invalidatePublicLotsCache();
  return getAdminLotById(id);
}

export function reorderLots(orderedIds) {
  if (!Array.isArray(orderedIds)) return;
  const stmt = db.prepare("UPDATE lots SET display_order = ?, updated_at = DATETIME('now') WHERE id = ?");
  const tx = db.transaction(() => {
    orderedIds.forEach((lotId, index) => {
      stmt.run(index, String(lotId));
    });
  });
  tx();
  invalidatePublicLotsCache();
}

export function toggleLotActive(id, isActive) {
  const existing = db.prepare("SELECT id FROM lots WHERE id = ?").get(id);
  if (!existing) {
    const err = new Error("Лот не найден");
    err.status = 404;
    err.code = "lot_not_found";
    throw err;
  }
  db.prepare("UPDATE lots SET is_active = ?, updated_at = DATETIME('now') WHERE id = ?").run(
    parseBoolInt(isActive, 0),
    id,
  );
  invalidatePublicLotsCache();
  return getAdminLotById(id);
}

export function deleteLot(id) {
  const res = db.prepare("DELETE FROM lots WHERE id = ?").run(id);
  invalidatePublicLotsCache();
  return res.changes > 0;
}

/**
 * Checks whether a product belongs to a step's allowed targets.
 */
function buildAllowedProductIdSet(targets) {
  const rows = resolveTargetProductRows(targets);
  return new Set(rows.map((r) => String(r.id)));
}

/**
 * Distributes an exact total price (in BYN) across line items proportionally to base weights.
 * Guarantees SUM(item.total_price) === exactTotalByn down to the kopeck.
 */
function distributeAmountExact(entries, exactTotalByn) {
  const totalMinor = Math.round(roundMoney(exactTotalByn) * 100);
  const weightSum = entries.reduce((sum, e) => sum + Math.max(0, Number(e.weight || 0)), 0);

  let allocatedMinor = 0;
  return entries.map((entry, idx) => {
    const isLast = idx === entries.length - 1;
    let shareMinor;
    if (isLast) {
      shareMinor = Math.max(0, totalMinor - allocatedMinor);
    } else if (weightSum > 0) {
      shareMinor = Math.round((totalMinor * Math.max(0, Number(entry.weight || 0))) / weightSum);
      shareMinor = Math.min(shareMinor, Math.max(0, totalMinor - allocatedMinor));
    } else {
      shareMinor = Math.floor(totalMinor / entries.length);
    }
    allocatedMinor += shareMinor;
    const totalPrice = shareMinor / 100;
    const qty = Math.max(1, Number(entry.quantity || 1));
    const pricePerUnit = roundMoney(totalPrice / qty);
    return {
      ...entry,
      total_price: roundMoney(totalPrice),
      price_per_unit: pricePerUnit,
    };
  });
}

/**
 * Validates and builds finalized order_items for all requested lot instances in an order.
 * Checks combined stock demand across regular items + all lot instances.
 *
 * @param {object} params
 * @param {Array} params.lotRequests - [{ instanceId?, lotId, selections: [{ stepId, productId, variantId?, quantity }] }]
 * @param {Map<string, number>} [params.regularDemandByKey] - Map of `${productId}::${variantId||''}` -> qty already demanded by regular items
 * @param {Map<string, number>} [params.reservedStockByKey] - Map of `${productId}::${variantId||''}` -> extra qty already reserved on edited order
 */
export function buildValidatedLotOrderItems({
  lotRequests = [],
  regularDemandByKey = new Map(),
  reservedStockByKey = new Map(),
} = {}) {
  if (!Array.isArray(lotRequests) || lotRequests.length === 0) {
    return { items: [], totalAmount: 0, totalCost: 0 };
  }

  const cumulativeDemand = new Map(regularDemandByKey);
  const activeDiscounts = loadActiveDiscounts();
  const finalizedItems = [];
  let grandTotalAmount = 0;
  let grandTotalCost = 0;

  for (const reqLot of lotRequests) {
    const lotId = String(reqLot?.lotId || reqLot?.lot_id || "").trim();
    const lot = getAdminLotById(lotId);
    if (!lot || !lot.is_active) {
      const err = new Error("Выбранный лот больше не доступен");
      err.status = 400;
      err.code = "lot_unavailable";
      throw err;
    }

    const instanceId = String(reqLot?.instanceId || reqLot?.instance_id || "").trim() || generateId("linst");
    const rawSelections = Array.isArray(reqLot?.selections) ? reqLot.selections : [];

    // Pre-build allowed product IDs per step for validation and stale-stepId fallback
    const currentStepIdSet = new Set(lot.steps.map((s) => s.id));
    const allowedByStepId = new Map();
    for (const step of lot.steps) {
      allowedByStepId.set(step.id, buildAllowedProductIdSet(step.targets));
    }

    // Group selections by stepId; keep orphaned selections (e.g. if admin edited lot
    // while customer already had it in cart) so we can map them safely by allowedProductIds.
    const selectionsByStep = new Map();
    const orphanedSelections = [];
    for (const sel of rawSelections) {
      const sId = String(sel?.stepId || sel?.step_id || "").trim();
      if (sId && currentStepIdSet.has(sId)) {
        const list = selectionsByStep.get(sId) || [];
        list.push(sel);
        selectionsByStep.set(sId, list);
      } else {
        orphanedSelections.push(sel);
      }
    }

    if (orphanedSelections.length > 0) {
      for (const sel of orphanedSelections) {
        const productId = String(sel?.productId || sel?.product_id || "").trim();
        const qty = Number(sel?.quantity || 0);
        if (!productId || !Number.isInteger(qty) || qty <= 0) continue;
        // Find the first step that still needs quantity and allows this productId
        const targetStep = lot.steps.find((step) => {
          const existing = selectionsByStep.get(step.id) || [];
          const usedQty = existing.reduce((sum, s) => sum + Number(s?.quantity || 0), 0);
          if (usedQty + qty > step.required_qty) return false;
          return allowedByStepId.get(step.id)?.has(productId);
        });
        if (targetStep) {
          const list = selectionsByStep.get(targetStep.id) || [];
          list.push(sel);
          selectionsByStep.set(targetStep.id, list);
        }
      }
    }

    const stepPreparedEntries = [];

    for (const step of lot.steps) {
      const stepSels = selectionsByStep.get(step.id) || [];
      const totalSelectedQty = stepSels.reduce((sum, s) => sum + Number(s?.quantity || 0), 0);
      if (totalSelectedQty !== step.required_qty) {
        const err = new Error(`В лоте «${lot.title}» на шаге «${step.short_label}» нужно выбрать ${step.required_qty} шт.`);
        err.status = 400;
        err.code = "lot_step_quantity_mismatch";
        throw err;
      }

      const allowedProductIds = allowedByStepId.get(step.id) || buildAllowedProductIdSet(step.targets);

      const stepEntries = [];
      for (const sel of stepSels) {
        const productId = String(sel?.productId || sel?.product_id || "").trim();
        const variantId = sel?.variantId || sel?.variant_id ? String(sel.variantId || sel.variant_id).trim() : null;
        const qty = Number(sel?.quantity || 0);

        if (!Number.isInteger(qty) || qty <= 0) {
          const err = new Error("Некорректное количество товара в лоте");
          err.status = 400;
          err.code = "invalid_item_quantity";
          throw err;
        }

        if (!allowedProductIds.has(productId)) {
          const err = new Error(`Товар не участвует в шаге «${step.short_label}» лота «${lot.title}»`);
          err.status = 400;
          err.code = "lot_item_not_allowed";
          throw err;
        }

        const product = db.prepare("SELECT * FROM products WHERE id = ?").get(productId);
        if (!product) {
          const err = new Error(`Товар не найден: ${productId}`);
          err.status = 400;
          throw err;
        }

        let variantData = null;
        let availableStock = Number(product.stock ?? 0);
        if (variantId) {
          variantData = db.prepare("SELECT * FROM product_variants WHERE id = ?").get(variantId);
          if (!variantData || String(variantData.product_id) !== String(product.id)) {
            const err = new Error(`Вариант товара не найден: ${variantId}`);
            err.status = 400;
            throw err;
          }
          availableStock = Number(variantData.stock ?? 0);
        } else if (product.has_variants) {
          const err = new Error(`Выберите вариант для товара: ${product.title}`);
          err.status = 400;
          err.code = "variant_required";
          throw err;
        }

        const stockKey = `${product.id}::${variantData?.id || ""}`;
        const prevDemand = cumulativeDemand.get(stockKey) || 0;
        const extraReserved = reservedStockByKey.get(stockKey) || 0;
        if (prevDemand + qty > availableStock + extraReserved) {
          const label = variantData ? `${product.title} (${variantData.name})` : product.title;
          const err = new Error(`Недостаточно товара для лота: ${label}`);
          err.status = 400;
          err.code = "insufficient_stock";
          throw err;
        }
        cumulativeDemand.set(stockKey, prevDemand + qty);

        const basePricePerUnit = resolveCatalogUnitPrice(variantData?.price_rub, product.priceRub);
        const retailUnitPrice = computeEffectiveRetailPrice(product, variantData, activeDiscounts);
        const costPerUnit = Number(product.cost_price || 0);
        const groupName = product.groupId
          ? db.prepare("SELECT name FROM category_groups WHERE id = ?").get(product.groupId)?.name || null
          : null;

        stepEntries.push({
          id: generateId("oi"),
          product_id: product.id,
          variant_id: variantData?.id || null,
          product_title: variantData ? `${product.title} - ${variantData.name}` : product.title || "Без названия",
          group_name: groupName,
          base_product_title: product.title || "Без названия",
          base_product_id: product.id,
          variant_name: variantData?.name || null,
          quantity: qty,
          base_price_per_unit: basePricePerUnit,
          retail_unit_price: retailUnitPrice,
          cost_per_unit: costPerUnit,
          total_cost: roundMoney(costPerUnit * qty),
          weight: retailUnitPrice * qty,
          lot_id: lot.id,
          lot_instance_id: instanceId,
          lot_title: lot.title,
          lot_step_id: step.id,
          lot_cashback_accrual: lot.cashback_accrual_enabled ? 1 : 0,
          lot_cashback_redemption: lot.cashback_redemption_enabled ? 1 : 0,
          lot_cashback_level_progress: lot.cashback_level_progress_enabled ? 1 : 0,
          _step: step,
        });
      }

      stepPreparedEntries.push({ step, entries: stepEntries });
    }

    // Price the lot instance
    let pricedLotEntries = [];
    if (lot.pricing_mode === "fixed") {
      const flat = stepPreparedEntries.flatMap((s) => s.entries);
      pricedLotEntries = distributeAmountExact(flat, Number(lot.fixed_price || 0));
    } else if (lot.pricing_mode === "discount_rub") {
      const flat = stepPreparedEntries.flatMap((s) => s.entries);
      const rawTotal = flat.reduce((sum, e) => sum + Number(e.retail_unit_price || 0) * Number(e.quantity || 1), 0);
      const targetTotal = Math.max(0, roundMoney(rawTotal - Number(lot.discount_rub || 0)));
      pricedLotEntries = distributeAmountExact(flat, targetTotal);
    } else {
      for (const { step, entries } of stepPreparedEntries) {
        if (step.step_pricing_mode === "gift") {
          for (const e of entries) {
            pricedLotEntries.push({ ...e, price_per_unit: 0, total_price: 0 });
          }
        } else if (step.step_pricing_mode === "fixed_price") {
          const distributed = distributeAmountExact(entries, Number(step.step_price_value || 0));
          pricedLotEntries.push(...distributed);
        } else if (step.step_pricing_mode === "discount_rub") {
          const rawStepSum = entries.reduce((sum, e) => sum + Number(e.retail_unit_price || 0) * Number(e.quantity || 1), 0);
          const targetStepSum = Math.max(0, roundMoney(rawStepSum - Number(step.step_price_value || 0)));
          const distributed = distributeAmountExact(entries, targetStepSum);
          pricedLotEntries.push(...distributed);
        } else if (step.step_pricing_mode === "percent_discount") {
          const pct = Math.max(0, Math.min(100, Number(step.step_price_value || 0)));
          for (const e of entries) {
            const unit = roundMoney(e.retail_unit_price * (1 - pct / 100));
            pricedLotEntries.push({ ...e, price_per_unit: unit, total_price: roundMoney(unit * e.quantity) });
          }
        } else {
          // 'catalog'
          for (const e of entries) {
            const unit = roundMoney(e.retail_unit_price);
            pricedLotEntries.push({ ...e, price_per_unit: unit, total_price: roundMoney(unit * e.quantity) });
          }
        }
      }
    }

    for (const item of pricedLotEntries) {
      const catalogDiscountPerUnit = Math.max(
        0,
        roundMoney(Number(item.base_price_per_unit || 0) - Number(item.price_per_unit || 0)),
      );
      grandTotalAmount = roundMoney(grandTotalAmount + Number(item.total_price || 0));
      grandTotalCost = roundMoney(grandTotalCost + Number(item.total_cost || 0));
      finalizedItems.push({
        id: item.id,
        product_id: item.product_id,
        variant_id: item.variant_id,
        product_title: item.product_title,
        group_name: item.group_name,
        base_product_title: item.base_product_title,
        base_product_id: item.base_product_id,
        variant_name: item.variant_name,
        quantity: item.quantity,
        price_per_unit: item.price_per_unit,
        base_price_per_unit: item.base_price_per_unit,
        catalog_discount_per_unit: catalogDiscountPerUnit,
        cost_per_unit: item.cost_per_unit,
        manual_discount_amount: 0,
        loyalty_discount_amount: 0,
        loyalty_units_applied: 0,
        discount_amount: 0,
        total_price: item.total_price,
        total_cost: item.total_cost,
        excludedFromWholesaleMin: true,
        lot_id: item.lot_id,
        lot_instance_id: item.lot_instance_id,
        lot_title: item.lot_title,
        lot_step_id: item.lot_step_id,
        lot_cashback_accrual: item.lot_cashback_accrual,
        lot_cashback_redemption: item.lot_cashback_redemption,
        lot_cashback_level_progress: item.lot_cashback_level_progress,
      });
    }
  }

  return {
    items: finalizedItems,
    totalAmount: grandTotalAmount,
    totalCost: grandTotalCost,
  };
}
