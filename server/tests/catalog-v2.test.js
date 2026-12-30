import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const TMP_DB = path.resolve(__dirname, `./.tmp-catalog-v2-${Date.now()}.db`);

process.env.DATABASE_FILE = TMP_DB;

const { db, initDb } = await import('../db.js');
initDb();

const {
  applyCatalogV2GroupRetailPrice,
  buildCatalogV2Tree,
  bulkMoveProductsToGroup,
  bulkSetCatalogV2Discounts,
  bulkUpdateCatalogPrices,
  getCatalogV2RestSettings,
  queryCatalogV2Items,
  saveCatalogV2RestSettings,
  setCatalogV2GroupNewBadge,
  setCatalogV2GroupTotalControl,
  updateCatalogV2GroupRestThresholds,
} = await import('../utils/catalog-v2.js');

try {
  // Seed categories, 3-level groups, variant products, and ungrouped product
  db.prepare(`
    INSERT INTO categories (id, slug, name, [order], hide_empty, cover_image)
    VALUES
      ('cat_liq', 'liquids', 'Жидкости', 0, 0, 'https://example.com/liq.webp'),
      ('cat_dev', 'devices', 'Устройства', 1, 0, NULL),
      ('cat_parts', 'rashodniki', 'Расходники', 2, 0, NULL)
  `).run();

  db.prepare(`
    INSERT INTO category_groups (id, categoryId, slug, name, [order], hide_empty, parent_group_id, min_stock_threshold, total_control, cover_image)
    VALUES
      ('grp_root', 'cat_liq', 'podonki', 'PODONKI', 0, 1, NULL, NULL, 0, 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='),
      ('grp_mid', 'cat_liq', 'podonki-mal', 'PODONKI MALASIAN', 0, 1, 'grp_root', NULL, 0, NULL),
      ('grp_leaf', 'cat_liq', 'podonki-mal-v2', 'PODONKI MALASIAN V2', 0, 1, 'grp_mid', 10, 1, NULL),
      ('grp_dev', 'cat_dev', 'xros', 'XROS 6 MINI', 0, 1, NULL, 5, 0, NULL),
      ('grp_parts', 'cat_parts', 'xros-cart', 'Картриджи для XROS', 0, 1, NULL, 50, 1, NULL)
  `).run();

  db.prepare(`
    INSERT INTO products (id, categoryId, groupId, title, priceRub, cost_price, stock, warehouse_stock, has_variants, createdAt)
    VALUES
      ('prod_1', 'cat_liq', 'grp_leaf', 'Вишня Лайм', 15, 5.5, 4, 10, 0, datetime('now')),
      ('prod_2', 'cat_liq', 'grp_leaf', 'Манго Лёд', 15, 5.5, 0, 0, 0, datetime('now')),
      ('prod_ungrouped', 'cat_liq', NULL, 'Никобустер', 5, 1.5, 100, 20, 0, datetime('now')),
      ('prod_var', 'cat_dev', 'grp_dev', 'XROS 6 MINI', 65, 35, 0, 0, 1, datetime('now')),
      ('prod_part_1', 'cat_parts', 'grp_parts', 'Xros 0.7 Ω (3ML - боковая заправка)', 10, 5, 0, 0, 0, datetime('now')),
      ('prod_part_2', 'cat_parts', 'grp_parts', 'Xros 0.8 Ω', 10, 5, 28, 0, 0, datetime('now'))
  `).run();

  db.prepare(`
    INSERT INTO product_variants (id, product_id, name, color_code, price_rub, stock, warehouse_stock, position)
    VALUES
      ('var_black', 'prod_var', 'Чёрный', '#111111', 65, 3, 5, 0),
      ('var_blue', 'prod_var', 'Синий', '#2563eb', 68, 0, 2, 1)
  `).run();

  // 1. Tree aggregates (3 levels + ungrouped + variants)
  const tree = buildCatalogV2Tree(db);
  assert.ok(tree.categories.length >= 2);

  const liq = tree.categories.find((c) => c.id === 'cat_liq');
  assert.ok(liq);
  assert.equal(liq.coverUrl, 'https://example.com/liq.webp');
  assert.equal('rawCoverImage' in liq, false);
  assert.equal(liq.totalRetailStock, 104); // 4 + 0 + 100
  assert.equal(liq.totalWarehouseStock, 30); // 10 + 0 + 20
  assert.equal(liq.totalStock, 134);
  assert.equal(liq.ungroupedCount, 1);
  assert.equal(liq.ungroupedRetailStock, 100);

  const rootGrp = tree.groups.find((g) => g.id === 'grp_root');
  assert.ok(rootGrp);
  assert.equal(rootGrp.hasChildren, true);
  assert.equal('rawCoverImage' in rootGrp, false);
  assert.ok(typeof rootGrp.coverUrl === 'string' && rootGrp.coverUrl.includes('grp_root'));
  assert.equal(rootGrp.totalRetailStock, 4);
  assert.equal(rootGrp.totalWarehouseStock, 10);
  assert.equal(rootGrp.totalStock, 14);
  assert.equal(rootGrp.inStockCount, 1);

  const devGrp = tree.groups.find((g) => g.id === 'grp_dev');
  assert.ok(devGrp);
  assert.equal(devGrp.totalPositionCount, 2);
  assert.equal(devGrp.totalRetailStock, 3);
  assert.equal(devGrp.totalWarehouseStock, 7);
  assert.equal(devGrp.inStockCount, 2);

  // 2. Cyrillic case-insensitive global search + variant expansion
  const searchRes = queryCatalogV2Items(db, { search: 'чёрный' });
  assert.equal(searchRes.items.length, 1);
  assert.equal(searchRes.items[0].rowKey, 'prod_var:var_black');
  assert.equal(searchRes.items[0].retailStock, 3);
  assert.equal(searchRes.items[0].warehouseStock, 5);

  const nodeSearch = queryCatalogV2Items(db, { search: 'malasian' });
  assert.equal(nodeSearch.matchedNodes.length, 2);
  assert.equal(nodeSearch.items.length, 2);

  // 3. Scope group with descendants
  const rootItems = queryCatalogV2Items(db, { scope: 'group', groupId: 'grp_root', includeChildren: true });
  assert.equal(rootItems.items.length, 2);
  assert.equal(rootItems.stats.totalStock, 14);

  // 4. Bulk price update (both simple product and specific variant)
  const priceRes = bulkUpdateCatalogPrices(db, {
    items: [
      { productId: 'prod_1', variantId: null },
      { productId: 'prod_var', variantId: 'var_blue' },
    ],
    priceRub: 19.5,
  });
  assert.equal(priceRes.updatedCount, 2);
  assert.equal(db.prepare('SELECT priceRub FROM products WHERE id = ?').get('prod_1').priceRub, 19.5);
  assert.equal(db.prepare('SELECT price_rub FROM product_variants WHERE id = ?').get('var_blue').price_rub, 19.5);
  assert.equal(db.prepare('SELECT price_rub FROM product_variants WHERE id = ?').get('var_black').price_rub, 65);

  // 5. Bulk move products to another category's group
  const moveRes = bulkMoveProductsToGroup(db, {
    productIds: ['prod_2'],
    targetGroupId: 'grp_dev',
  });
  assert.equal(moveRes.updatedCount, 1);
  const movedRow = db.prepare('SELECT categoryId, groupId FROM products WHERE id = ?').get('prod_2');
  assert.equal(movedRow.categoryId, 'cat_dev');
  assert.equal(movedRow.groupId, 'grp_dev');

  // 6. Control analytics, consumables previewPositions, onlyStock filter & totalControl toggle
  const leafGrp = tree.groups.find((g) => g.id === 'grp_leaf');
  assert.ok(leafGrp);
  assert.equal(leafGrp.emptyPositionCount, 1);
  assert.equal(leafGrp.firstEmptyName, 'Манго Лёд');
  assert.equal(leafGrp.controlRank, 2);
  assert.equal(leafGrp.controlInfo, 'Нет · Манго Лёд');

  const partsGrp = tree.groups.find((g) => g.id === 'grp_parts');
  assert.ok(partsGrp);
  assert.equal(partsGrp.isConsumableCategory, true);
  assert.equal(partsGrp.controlRank, 1); // 28 < 50 threshold
  assert.equal(partsGrp.controlInfo, 'Ниже порога 50');
  assert.equal(partsGrp.previewPositions.length, 2);
  assert.equal(partsGrp.previewPositions[0].name, 'Xros 0.7 Ω');
  assert.equal(partsGrp.previewPositions[0].spec, '3ML - боковая заправка');
  assert.equal(partsGrp.previewPositions[0].totalStock, 0);

  const devGrpTree = tree.groups.find((g) => g.id === 'grp_dev');
  assert.equal(devGrpTree.movePositionCount, 1); // var_blue: retail 0, warehouse 2
  assert.equal(devGrpTree.controlRank, 3);

  const onlyStockItems = queryCatalogV2Items(db, { scope: 'group', groupId: 'grp_parts', onlyStock: true });
  assert.equal(onlyStockItems.items.length, 1);
  assert.equal(onlyStockItems.items[0].productId, 'prod_part_2');

  const toggleRes = setCatalogV2GroupTotalControl(db, 'grp_dev', true);
  assert.equal(toggleRes.totalControl, true);
  assert.equal(db.prepare('SELECT total_control FROM category_groups WHERE id = ?').get('grp_dev').total_control, 1);

  // 7. v20: New badge by Minsk date, lineup retail price, bulk discounts, tree price ranges & sorting
  const newRes = setCatalogV2GroupNewBadge(db, 'grp_leaf', { untilDate: '2099-05-10' });
  assert.equal(newRes.isNew, true);
  assert.equal(newRes.newUntilDate, '2099-05-10');

  const retailRes = applyCatalogV2GroupRetailPrice(db, 'grp_root', { priceRub: 18 });
  assert.equal(retailRes.priceRub, 18);
  assert.equal(db.prepare('SELECT priceRub FROM products WHERE id = ?').get('prod_1').priceRub, 18);

  const discRes = bulkSetCatalogV2Discounts(db, {
    items: [{ productId: 'prod_1', variantId: null }],
    price: 12.5,
    untilDate: '2099-06-01',
  });
  assert.equal(discRes.updatedCount, 1);
  assert.equal(discRes.price, 12.5);

  const treeAfterV20 = buildCatalogV2Tree(db);
  const liqAfter = treeAfterV20.categories.find((c) => c.id === 'cat_liq');
  const rootAfter = treeAfterV20.groups.find((g) => g.id === 'grp_root');
  const leafAfter = treeAfterV20.groups.find((g) => g.id === 'grp_leaf');
  assert.equal(liqAfter.hasActiveDiscounts, true);
  assert.equal(rootAfter.hasActiveDiscounts, true);
  assert.equal(leafAfter.isNew, true);
  assert.equal(leafAfter.newUntilDate, '2099-05-10');
  assert.equal(leafAfter.baseRetailMin, 18);
  assert.equal(leafAfter.retailMin, 12.5);
  assert.equal(leafAfter.costMin, 5.5);

  // Sorting inside lineup: total_asc puts 0-stock first; zeroStockCount reports hidden zeros under onlyStock
  const partsSortedAsc = queryCatalogV2Items(db, {
    scope: 'group',
    groupId: 'grp_parts',
    sort: 'total_asc',
    onlyStock: false,
  });
  assert.equal(partsSortedAsc.items[0].productId, 'prod_part_1');
  assert.equal(partsSortedAsc.items[0].totalStock, 0);
  assert.equal(partsSortedAsc.stats.zeroStockCount, 1);

  const partsOnlyStock = queryCatalogV2Items(db, {
    scope: 'group',
    groupId: 'grp_parts',
    onlyStock: true,
  });
  assert.equal(partsOnlyStock.items.length, 1);
  assert.equal(partsOnlyStock.stats.zeroStockCount, 1);

  // Remove discount & new badge
  const removeDisc = bulkSetCatalogV2Discounts(db, {
    items: [{ productId: 'prod_1', variantId: null }],
    price: null,
  });
  assert.equal(removeDisc.price, null);
  const clearNew = setCatalogV2GroupNewBadge(db, 'grp_leaf', { untilDate: null });
  assert.equal(clearNew.isNew, false);

  // 8. Validation errors
  assert.throws(
    () => bulkUpdateCatalogPrices(db, { items: [{ productId: 'prod_1' }], priceRub: -1 }),
    (err) => err.status === 400 && err.code === 'invalid_price',
  );
  assert.throws(
    () => bulkMoveProductsToGroup(db, { productIds: ['prod_1'], targetGroupId: 'missing' }),
    (err) => err.status === 404 && err.code === 'group_not_found',
  );
  assert.throws(
    () => setCatalogV2GroupTotalControl(db, 'missing', true),
    (err) => err.status === 404 && err.code === 'group_not_found',
  );
  assert.throws(
    () => setCatalogV2GroupNewBadge(db, 'grp_leaf', { untilDate: '2020-01-01' }),
    (err) => err.status === 400 && err.code === 'past_until_date',
  );
  assert.throws(
    () => bulkSetCatalogV2Discounts(db, { items: [{ productId: 'prod_1' }], price: 25 }),
    (err) => err.status === 400 && err.code === 'discount_not_lower',
  );

  // 9. Rest tab (v28): global settings, sales window/source, per-group thresholds, empty_since sync & moveRetailMax
  const defRest = getCatalogV2RestSettings(db);
  assert.equal(defRest.salesWindowDays, 7);
  assert.equal(defRest.salesSource, 'all');
  assert.equal(defRest.buyDaysLimit, 4);
  assert.equal(defRest.buyVariantsPct, 50);
  assert.equal(defRest.soonDaysHorizon, 14);
  assert.equal(defRest.moveRetailMax, 1);
  assert.equal(defRest.zeroHideAfterDays, 15);
  assert.deepEqual(defRest.calcDayOptions, [7, 14, 21, 30]);

  // Seed a recent POS sale (2 days ago, qty 7) and an older delivered online order (10 days ago, qty 14) for prod_1 (grp_leaf)
  db.prepare(`
    INSERT INTO pos_sales (id, sale_number, product_name, price, cost_price, profit, status, created_at, completed_at)
    VALUES ('pos_sale_1', 1001, 'Вишня Лайм', 126, 38.5, 87.5, 'completed', datetime('now', '-2 days'), datetime('now', '-2 days'))
  `).run();
  db.prepare(`
    INSERT INTO pos_sale_items (id, sale_id, source, product_id, title, unit_price, cost_price, quantity, discount_amount, line_total, line_cost)
    VALUES ('psi_1', 'pos_sale_1', 'catalog', 'prod_1', 'Вишня Лайм', 18, 5.5, 7, 0, 126, 38.5)
  `).run();

  db.prepare(`
    INSERT INTO orders (id, order_number, status, delivery_type, total_amount, discount_amount, discount_percent, final_amount, profit, created_at, updated_at, completed_at)
    VALUES ('ord_1', 2001, 'delivered', 'pickup', 252, 0, 0, 252, 175, datetime('now', '-10 days'), datetime('now', '-10 days'), datetime('now', '-10 days'))
  `).run();
  db.prepare(`
    INSERT INTO order_items (id, order_id, product_id, base_product_id, product_title, quantity, price_per_unit, cost_per_unit, discount_amount, total_price, total_cost)
    VALUES ('oi_1', 'ord_1', 'prod_1', 'prod_1', 'Вишня Лайм', 14, 18, 5.5, 0, 252, 77)
  `).run();

  // Seed two zero-stock groups: one already empty 20 days ago, one with NULL empty_since
  db.prepare(`
    INSERT INTO category_groups (id, categoryId, slug, name, [order], hide_empty, parent_group_id, empty_since)
    VALUES
      ('grp_zero_old', 'cat_liq', 'zero-old', 'OLD ZERO', 10, 1, NULL, datetime('now', '-20 days')),
      ('grp_zero_new', 'cat_liq', 'zero-new', 'NEW ZERO', 11, 1, NULL, NULL)
  `).run();
  db.prepare(`
    INSERT INTO products (id, categoryId, groupId, title, priceRub, cost_price, stock, warehouse_stock, has_variants, createdAt)
    VALUES
      ('prod_z_old', 'cat_liq', 'grp_zero_old', 'Мята', 15, 5, 0, 0, 0, datetime('now')),
      ('prod_z_new', 'cat_liq', 'grp_zero_new', 'Кола', 15, 5, 0, 0, 0, datetime('now'))
  `).run();

  // Default 7d / all: only pos_sale_1 (7 шт.) falls into 7d window -> rate 1/day, stock 14 -> 14 days
  const treeRest7 = buildCatalogV2Tree(db);
  const leaf7 = treeRest7.groups.find((g) => g.id === 'grp_leaf');
  assert.equal(leaf7.salesWindowQty, 7);
  assert.equal(leaf7.dailySalesRate, 1);
  assert.equal(leaf7.restDaysLeft, 14);
  assert.ok(leaf7.restSearchText.includes('вишня лайм'));

  const zeroOld = treeRest7.groups.find((g) => g.id === 'grp_zero_old');
  const zeroNew = treeRest7.groups.find((g) => g.id === 'grp_zero_new');
  assert.ok(zeroOld.emptyAgeDays >= 19);
  assert.equal(zeroNew.emptyAgeDays, 0);
  assert.ok(db.prepare('SELECT empty_since FROM category_groups WHERE id = ?').get('grp_zero_new').empty_since);

  // Switch to 30d / all and moveRetailMax=3 (so var_black retail=3 warehouse=5 also triggers move)
  const saved30All = saveCatalogV2RestSettings(db, {
    ...defRest,
    salesWindowDays: 30,
    salesSource: 'all',
    moveRetailMax: 3,
    calcDayOptions: [5, 10, 20],
  });
  assert.equal(saved30All.salesWindowDays, 30);
  assert.deepEqual(saved30All.calcDayOptions, [5, 10, 20]);

  const treeRest30All = buildCatalogV2Tree(db);
  const leaf30All = treeRest30All.groups.find((g) => g.id === 'grp_leaf');
  assert.equal(leaf30All.salesWindowQty, 21); // 7 POS + 14 order
  const dev30 = treeRest30All.groups.find((g) => g.id === 'grp_dev');
  assert.equal(dev30.restMovePositionCount, 2); // var_black (3/5) + var_blue (0/2)

  // Switch to 30d / pos_only -> excludes delivered online order
  saveCatalogV2RestSettings(db, { ...saved30All, salesSource: 'pos_only' });
  const treeRestPosOnly = buildCatalogV2Tree(db);
  const leafPosOnly = treeRestPosOnly.groups.find((g) => g.id === 'grp_leaf');
  assert.equal(leafPosOnly.salesWindowQty, 7);

  // Per-group threshold overrides and reset to global (null)
  const thrRes = updateCatalogV2GroupRestThresholds(db, 'grp_leaf', {
    restDaysLimit: 6,
    restVariantsPct: 75,
    minStockThreshold: 25,
  });
  assert.equal(thrRes.restDaysLimit, 6);
  assert.equal(thrRes.restVariantsPct, 75);
  assert.equal(thrRes.minStockThreshold, 25);

  const treeWithThr = buildCatalogV2Tree(db);
  const leafThr = treeWithThr.groups.find((g) => g.id === 'grp_leaf');
  assert.equal(leafThr.restDaysLimit, 6);
  assert.equal(leafThr.restVariantsPct, 75);
  assert.equal(leafThr.minStockThreshold, 25);

  const thrReset = updateCatalogV2GroupRestThresholds(db, 'grp_leaf', {
    restDaysLimit: null,
    restVariantsPct: null,
    minStockThreshold: 0,
  });
  assert.equal(thrReset.restDaysLimit, null);
  assert.equal(thrReset.restVariantsPct, null);
  assert.equal(thrReset.minStockThreshold, null);

  // Rest settings & threshold validation errors
  assert.throws(
    () => saveCatalogV2RestSettings(db, { salesWindowDays: 0 }),
    (err) => err.status === 400 && err.code === 'invalid_sales_window_days',
  );
  assert.throws(
    () => saveCatalogV2RestSettings(db, { salesSource: 'invalid' }),
    (err) => err.status === 400 && err.code === 'invalid_sales_source',
  );
  assert.throws(
    () => updateCatalogV2GroupRestThresholds(db, 'grp_leaf', { restVariantsPct: 150 }),
    (err) => err.status === 400 && err.code === 'invalid_rest_variants_pct',
  );

  console.log('catalog-v2 tests passed');
} finally {
  db.close();
  for (const suffix of ['', '-wal', '-shm']) {
    const target = `${TMP_DB}${suffix}`;
    if (fs.existsSync(target)) {
      fs.unlinkSync(target);
    }
  }
}
