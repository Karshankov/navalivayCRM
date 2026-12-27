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
  buildCatalogV2Tree,
  queryCatalogV2Items,
  bulkMoveProductsToGroup,
  bulkUpdateCatalogPrices,
  setCatalogV2GroupTotalControl,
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

  // 7. Validation errors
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
