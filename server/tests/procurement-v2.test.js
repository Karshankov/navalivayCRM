/**
 * Закупки 2.0: backend smoke & contract tests on isolated temp DB.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const tempDb = path.resolve(__dirname, `.tmp-procurement-v2-${Date.now()}.db`);
process.env.DATABASE_FILE = tempDb;

const { db, initDb } = await import('../db.js');
const { migrateProcurementV2Fields } = await import('../migrations/add_procurement_v2_fields.js');
const { issueToken } = await import('../auth.js');
const { crmProcurementsV2Router } = await import('../routes/crm-procurements-v2.js');
const { computeLowStockGroups, getLowStockSummary } = await import('../utils/low-stock-groups.js');
const {
  buildProcurementV2Overview,
  getProcurementV2GroupItems,
  getWarehouseRestockCandidates,
} = await import('../utils/procurement-v2.js');

let failed = 0;
let passed = 0;
let server;

function assert(condition, message) {
  if (condition) {
    passed += 1;
    console.log(`  OK: ${message}`);
  } else {
    failed += 1;
    console.error(`  FAIL: ${message}`);
  }
}

function assertEq(actual, expected, message) {
  if (JSON.stringify(actual) === JSON.stringify(expected)) {
    passed += 1;
    console.log(`  OK: ${message}`);
  } else {
    failed += 1;
    console.error(`  FAIL: ${message}\n    expected: ${JSON.stringify(expected)}\n    actual:   ${JSON.stringify(actual)}`);
  }
}

try {
  initDb();
  // Verify migration idempotency
  migrateProcurementV2Fields();

  // Seed categories, groups, products, variants, orders, pos_sales, drafts
  db.prepare(`INSERT INTO categories (id, slug, name, [order]) VALUES ('c_liq', 'liquids', 'Жидкости', 1)`).run();
  db.prepare(`INSERT INTO categories (id, slug, name, [order]) VALUES ('c_cons', 'consumables', 'Расходники', 2)`).run();

  db.prepare(`
    INSERT INTO category_groups (id, categoryId, slug, name, [order], min_stock_threshold, warning_stock_threshold, total_control)
    VALUES
      ('g_wh', 'c_liq', 'wh-save', 'Warehouse Saver', 1, 25, 45, 0),
      ('g_vel', 'c_liq', 'vel-hit', 'Fast Seller', 2, 10, 20, 0),
      ('g_zero', 'c_liq', 'zero-old', 'Zero Dead', 3, 10, null, 0),
      ('g_tc_root', 'c_cons', 'baki', 'Баки', 1, 20, 40, 1),
      ('g_tc_child', 'c_cons', 'baki-pasito', 'Бак PASITO', 2, 10, 20, 0)
  `).run();
  db.prepare(`UPDATE category_groups SET parent_group_id = 'g_tc_root' WHERE id = 'g_tc_child'`).run();
  db.prepare(`UPDATE category_groups SET cover_image = 'data:image/webp;base64,secret-cover-blob' WHERE id = 'g_tc_root'`).run();

  const insertProduct = db.prepare(`
    INSERT INTO products (id, categoryId, groupId, title, priceRub, cost_price, stock, warehouse_stock, has_variants, createdAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, DATETIME('now'))
  `);

  // 1. Warehouse saver: retail = 5, warehouse = 50 -> total 55 > 45 -> GREEN, needsWarehouseTransfer = true
  insertProduct.run('p_wh1', 'c_liq', 'g_wh', 'Mango', 17, 9, 5, 0, 0);
  insertProduct.run('p_wh2', 'c_liq', 'g_wh', 'Berry', 17, 9, 0, 50, 0);

  // 2. Fast seller: total = 30 (> 20 yellow threshold!), but sold 150 in last 30 days (5/day => 6 days left <= 14 yellowDays -> YELLOW!)
  insertProduct.run('p_vel1', 'c_liq', 'g_vel', 'Hit Ice', 17, 8, 25, 0, 0);
  insertProduct.run('p_vel2', 'c_liq', 'g_vel', 'Slow Mint', 17, 8, 5, 0, 0);

  // 3. Zero dead
  insertProduct.run('p_z1', 'c_liq', 'g_zero', 'Old Flavor', 17, 8, 0, 0, 0);

  // 4. Total control child with variants
  insertProduct.run('p_bak', 'c_cons', 'g_tc_child', 'Бак', 25, 12, 999, 999, 1);
  db.prepare(`
    INSERT INTO product_variants (id, product_id, name, stock, warehouse_stock, position)
    VALUES ('v_bak_1', 'p_bak', 'Черный', 3, 5, 1), ('v_bak_2', 'p_bak', 'Сталь', 0, 4, 2)
  `).run();

  // Orders & POS sales
  db.prepare(`
    INSERT INTO orders (id, order_number, total_amount, final_amount, status, paid_at, created_at)
    VALUES ('o1', 1001, 1000, 1000, 'delivered', DATETIME('now', '-5 days'), DATETIME('now', '-5 days'))
  `).run();
  db.prepare(`
    INSERT INTO order_items (id, order_id, product_id, product_title, quantity, price_per_unit, cost_per_unit, total_price, total_cost)
    VALUES ('oi1', 'o1', 'p_vel1', 'Hit Ice', 120, 17, 8, 2040, 960)
  `).run();

  // POS sale with ISO timestamp (T...Z)
  db.prepare(`
    INSERT INTO pos_sales (id, sale_number, product_name, price, cost_price, profit, status, created_at)
    VALUES ('ps1', 2001, 'Hit Ice', 510, 240, 270, 'completed', ?)
  `).run(new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString());
  db.prepare(`
    INSERT INTO pos_sale_items (id, sale_id, source, product_id, title, unit_price, cost_price, quantity, line_total, line_cost)
    VALUES ('psi1', 'ps1', 'catalog', 'p_vel1', 'Hit Ice', 17, 8, 30, 510, 240)
  `).run();

  // Draft procurement & draft transfer
  db.prepare(`INSERT INTO procurements (id, procurement_number, status, total_amount) VALUES ('pr1', 501, 'draft', 90)`).run();
  db.prepare(`INSERT INTO procurement_items (id, procurement_id, product_id, quantity, warehouse_quantity, cost_per_unit, total_cost) VALUES ('pri1', 'pr1', 'p_vel1', 10, 0, 9, 90)`).run();
  db.prepare(`INSERT INTO stock_transfers (id, transfer_number, source_location, destination_location, status) VALUES ('tr1', 77, 'warehouse', 'retail', 'draft')`).run();
  db.prepare(`INSERT INTO stock_transfer_items (id, transfer_id, product_id, variant_id, product_title, variant_name, quantity) VALUES ('tri1', 'tr1', 'p_bak', 'v_bak_2', 'Бак', 'Сталь', 2)`).run();

  const overview = buildProcurementV2Overview(db);
  assert(!JSON.stringify(overview).includes('secret-cover-blob'), 'base64 обложки не попадают в overview payload');

  const gWh = overview.groups.find((g) => g.id === 'g_wh');
  assertEq(gWh?.retailStock, 5, 'Warehouse Saver: розница = 5');
  assertEq(gWh?.warehouseStock, 50, 'Warehouse Saver: склад = 50');
  assertEq(gWh?.totalStock, 55, 'Warehouse Saver: всего = 55');
  assertEq(gWh?.zone, 'green', 'розница 5 + склад 50 при пороге 25 → зелёная зона, а не красная');
  assertEq(gWh?.needsWarehouseTransfer, true, 'срабатывает синий сигнал перемещения со склада');
  assertEq(gWh?.onlyWarehouseCount, 1, 'один вкус пустой в рознице и есть на складе');

  const gZero = overview.groups.find((g) => g.id === 'g_zero');
  assertEq(gZero?.isDormantZero, true, 'нулевая линейка без продаж помечена как dormant zero');
  assertEq(overview.summary.redDormantZeroCount, 1, 'счётчик dormant zero в summary = 1');

  // Auto-yellow buffer when warning_stock_threshold is NULL: redThreshold=20 -> effectiveYellow=32
  db.prepare(`INSERT INTO category_groups (id, categoryId, slug, name, [order], min_stock_threshold) VALUES ('g_autoyel', 'c_liq', 'auto-yel', 'Auto Yellow', 4, 20)`).run();
  insertProduct.run('p_ay', 'c_liq', 'g_autoyel', 'Citrus', 17, 8, 26, 0, 0);
  const ovAutoYel = buildProcurementV2Overview(db);
  const gAy = ovAutoYel.groups.find((g) => g.id === 'g_autoyel');
  assertEq(gAy?.effectiveYellowThreshold, 32, 'авто-буфер жёлтого порога для красного 20 = 32');
  assertEq(gAy?.zone, 'yellow', 'остаток 26 при красном 20 и NULL жёлтом попадает в жёлтую зону');

  const gVel = overview.groups.find((g) => g.id === 'g_vel');
  assertEq(gVel?.soldInWindow, 150, 'продажи суммируют orders + pos_sales с ISO-датой');
  assertEq(gVel?.zone, 'yellow', 'при пороге >20 но запасе на 6 дней (<14) → жёлтая зона');
  assert(gVel?.zoneReasons.includes('warning_days_left'), 'причина попадания в жёлтую зону указана');
  assertEq(gVel?.pendingProcurementQty, 10, 'учитывается кол-во в черновике закупки');
  assertEq(gVel?.pendingProcurementNumbers, [501], 'учитывается номер черновика закупки');
  assert(gVel?.atRiskHits.length === 1 && gVel.atRiskHits[0].id === 'p_vel1', 'хит с низким запасом дней подсвечен');

  const tcRoot = overview.totalControl.find((g) => g.id === 'g_tc_root');
  assertEq(tcRoot?.retailStock, 3, 'Total Control родитель (Баки) рекурсивно считает розницу вариантов (3)');
  assertEq(tcRoot?.warehouseStock, 9, 'Total Control родитель (Баки) рекурсивно считает склад вариантов (5+4=9)');

  const whItems = await getProcurementV2GroupItems(db, 'g_wh');
  assertEq(whItems.length, 2, 'возвращены все вкусы линейки');
  assertEq(whItems[0].id, 'p_wh2', 'первым идёт вкус, который пуст в рознице но есть на складе');

  const tcItems = await getProcurementV2GroupItems(db, 'g_tc_root');
  assertEq(tcItems.length, 2, 'рекурсивный список вкусов для Баки возвращает оба варианта');
  const v2Item = tcItems.find((i) => i.variantId === 'v_bak_2');
  assertEq(v2Item?.pendingTransferQty, 2, 'в позиции видно черновик перемещения');

  const restockCandidates = await getWarehouseRestockCandidates(db);
  assertEq(restockCandidates.map((c) => c.productId), ['p_wh2'], 'кандидаты на пополнение со склада исключают уже стоящие в черновике перемещения');

  // HTTP tests
  const app = express();
  app.use(express.json());
  app.use(crmProcurementsV2Router);
  server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const token = issueToken('admin-test');
  const headers = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };

  const unauth = await fetch(`${baseUrl}/api/admin/crm/procurements-v2/overview`);
  assertEq(unauth.status, 401, 'overview закрыт авторизацией');

  const badThr = await fetch(`${baseUrl}/api/admin/crm/procurements-v2/groups/g_wh`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ redThreshold: 50, yellowThreshold: 30 }),
  });
  assertEq(badThr.status, 400, 'жёлтый порог <= красного отклоняется с 400');

  const badSettings = await fetch(`${baseUrl}/api/admin/crm/procurements-v2/settings`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ redDays: 10, yellowDays: 5 }),
  });
  assertEq(badSettings.status, 400, 'некорректные настройки дней отклоняются с 400');

  const discontinueRes = await fetch(`${baseUrl}/api/admin/crm/procurements-v2/groups/g_zero`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ supplyStatus: 'discontinued', supplyStatusNote: 'Ушла с рынка' }),
  });
  assertEq(discontinueRes.status, 200, 'перевод линейки в discontinued успешен');

  const lowStockAfter = computeLowStockGroups();
  assert(!lowStockAfter.some((g) => g.id === 'g_zero'), 'discontinued линейка убрана из старого low-stock-groups');
  assertEq(getLowStockSummary().count, lowStockAfter.length, 'summary low-stock совпадает со списком');

  const bulkRes = await fetch(`${baseUrl}/api/admin/crm/procurements-v2/groups/bulk-status`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ groupIds: ['g_zero'], supplyStatus: 'active' }),
  });
  assertEq(bulkRes.status, 200, 'массовый возврат в active успешен');
  const bulkJson = await bulkRes.json();
  assertEq(bulkJson.updatedCount, 1, 'массово обновлена 1 линейка');
} finally {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  db.close();
  for (const suffix of ['', '-shm', '-wal']) {
    try { fs.unlinkSync(`${tempDb}${suffix}`); } catch {}
  }
}

console.log(`\nprocurement-v2.test.js: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
