import { resolveFirstImageThumbnail } from '../services/image-thumbnail-service.js';

export const DEFAULT_PROCUREMENT_V2_SETTINGS = Object.freeze({
  redDays: 5,
  yellowDays: 14,
  salesWindowDays: 30,
  zoneMode: 'combined',
  deadStockDays: 60,
});

const ALLOWED_SALES_WINDOWS = new Set([7, 14, 30, 60, 90]);
const ALLOWED_DEAD_STOCK_WINDOWS = new Set([30, 60, 90, 120]);
const ALLOWED_ZONE_MODES = new Set(['combined', 'velocity', 'thresholds']);
const ZONE_URGENCY = Object.freeze({ red: 3, yellow: 2, green: 1 });

function createCodedError(code, status = 400, message = code) {
  const err = new Error(message);
  err.code = code;
  err.status = status;
  return err;
}

function itemKey(productId, variantId) {
  return `${String(productId)}::${variantId ? String(variantId) : ''}`;
}

function toSqliteUtcString(date) {
  return date.toISOString().replace('T', ' ').replace(/\.\d{3}Z$/, '');
}

function roundNumber(value, digits = 2) {
  const num = Number(value || 0);
  if (!Number.isFinite(num)) return 0;
  const factor = 10 ** digits;
  return Math.round(num * factor) / factor;
}

export function getProcurementV2Settings(database) {
  const rows = database
    .prepare(
      `SELECT key, value FROM settings
       WHERE key IN (
         'procurement_v2_red_days',
         'procurement_v2_yellow_days',
         'procurement_v2_sales_window_days',
         'procurement_v2_zone_mode',
         'procurement_v2_dead_stock_days'
       )`,
    )
    .all();

  const map = new Map(rows.map((r) => [r.key, r.value]));
  const redDays = Number.parseInt(map.get('procurement_v2_red_days'), 10);
  const yellowDays = Number.parseInt(map.get('procurement_v2_yellow_days'), 10);
  const salesWindowDays = Number.parseInt(map.get('procurement_v2_sales_window_days'), 10);
  const deadStockDays = Number.parseInt(map.get('procurement_v2_dead_stock_days'), 10);
  const zoneModeRaw = String(map.get('procurement_v2_zone_mode') || '').trim();

  const safeRed = Number.isInteger(redDays) && redDays >= 1 && redDays <= 60
    ? redDays
    : DEFAULT_PROCUREMENT_V2_SETTINGS.redDays;
  const safeYellow = Number.isInteger(yellowDays) && yellowDays > safeRed && yellowDays <= 180
    ? yellowDays
    : Math.max(safeRed + 1, DEFAULT_PROCUREMENT_V2_SETTINGS.yellowDays);

  return {
    redDays: safeRed,
    yellowDays: safeYellow,
    salesWindowDays: ALLOWED_SALES_WINDOWS.has(salesWindowDays)
      ? salesWindowDays
      : DEFAULT_PROCUREMENT_V2_SETTINGS.salesWindowDays,
    zoneMode: ALLOWED_ZONE_MODES.has(zoneModeRaw)
      ? zoneModeRaw
      : DEFAULT_PROCUREMENT_V2_SETTINGS.zoneMode,
    deadStockDays: ALLOWED_DEAD_STOCK_WINDOWS.has(deadStockDays)
      ? deadStockDays
      : DEFAULT_PROCUREMENT_V2_SETTINGS.deadStockDays,
  };
}

export function updateProcurementV2Settings(database, patch = {}) {
  const current = getProcurementV2Settings(database);

  const nextRed = patch.redDays !== undefined ? Number(patch.redDays) : current.redDays;
  const nextYellow = patch.yellowDays !== undefined ? Number(patch.yellowDays) : current.yellowDays;
  const nextWindow = patch.salesWindowDays !== undefined ? Number(patch.salesWindowDays) : current.salesWindowDays;
  const nextMode = patch.zoneMode !== undefined ? String(patch.zoneMode).trim() : current.zoneMode;
  const nextDead = patch.deadStockDays !== undefined ? Number(patch.deadStockDays) : current.deadStockDays;

  if (!Number.isInteger(nextRed) || nextRed < 1 || nextRed > 60) {
    throw createCodedError('invalid_settings', 400, 'redDays must be integer 1..60');
  }
  if (!Number.isInteger(nextYellow) || nextYellow < 2 || nextYellow > 180 || nextYellow <= nextRed) {
    throw createCodedError('invalid_settings', 400, 'yellowDays must be integer > redDays and <= 180');
  }
  if (!ALLOWED_SALES_WINDOWS.has(nextWindow)) {
    throw createCodedError('invalid_settings', 400, 'invalid salesWindowDays');
  }
  if (!ALLOWED_ZONE_MODES.has(nextMode)) {
    throw createCodedError('invalid_settings', 400, 'invalid zoneMode');
  }
  if (!ALLOWED_DEAD_STOCK_WINDOWS.has(nextDead)) {
    throw createCodedError('invalid_settings', 400, 'invalid deadStockDays');
  }

  const upsert = database.prepare(
    `INSERT INTO settings (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
  );
  const tx = database.transaction(() => {
    upsert.run('procurement_v2_red_days', String(nextRed));
    upsert.run('procurement_v2_yellow_days', String(nextYellow));
    upsert.run('procurement_v2_sales_window_days', String(nextWindow));
    upsert.run('procurement_v2_zone_mode', nextMode);
    upsert.run('procurement_v2_dead_stock_days', String(nextDead));
  });
  tx();

  return getProcurementV2Settings(database);
}

export function classifyProcurementZone({
  totalStock,
  redThreshold,
  yellowThreshold,
  daysLeft,
  settings,
}) {
  const safeTotal = Math.max(0, Number(totalStock || 0));
  const safeRedThr = redThreshold !== null && redThreshold !== undefined && Number(redThreshold) > 0
    ? Number(redThreshold)
    : null;
  const safeYellowThr = yellowThreshold !== null && yellowThreshold !== undefined && Number(yellowThreshold) > 0
    ? Number(yellowThreshold)
    : null;
  const effectiveYellowThr = safeYellowThr ?? (
    safeRedThr !== null ? Math.max(safeRedThr + 5, Math.ceil(safeRedThr * 1.6)) : null
  );

  let thresholdZone = null;
  if (safeRedThr !== null && safeTotal < safeRedThr) {
    thresholdZone = 'red';
  } else if (effectiveYellowThr !== null && safeTotal <= effectiveYellowThr) {
    thresholdZone = 'yellow';
  } else if (safeRedThr !== null || effectiveYellowThr !== null) {
    thresholdZone = 'green';
  }

  let velocityZone = null;
  if (daysLeft !== null && daysLeft !== undefined && Number.isFinite(daysLeft)) {
    if (daysLeft < settings.redDays) {
      velocityZone = 'red';
    } else if (daysLeft <= settings.yellowDays) {
      velocityZone = 'yellow';
    } else {
      velocityZone = 'green';
    }
  }

  if (safeTotal === 0) {
    return {
      zone: 'red',
      thresholdZone: thresholdZone ?? 'red',
      velocityZone,
      effectiveYellowThreshold: effectiveYellowThr,
      reasons: ['zero_stock'],
      unconfigured: false,
    };
  }

  let zone = 'green';
  let unconfigured = false;

  if (settings.zoneMode === 'thresholds') {
    zone = thresholdZone ?? 'green';
    unconfigured = thresholdZone === null;
  } else if (settings.zoneMode === 'velocity') {
    if (velocityZone !== null) {
      zone = velocityZone;
    } else if (thresholdZone !== null) {
      zone = thresholdZone;
    } else {
      zone = 'green';
      unconfigured = true;
    }
  } else {
    if (thresholdZone === null && velocityZone === null) {
      zone = 'green';
      unconfigured = true;
    } else if (thresholdZone === null) {
      zone = velocityZone;
    } else if (velocityZone === null) {
      zone = thresholdZone;
    } else {
      zone = ZONE_URGENCY[thresholdZone] >= ZONE_URGENCY[velocityZone] ? thresholdZone : velocityZone;
    }
  }

  const reasons = [];
  if (zone === 'red') {
    if (thresholdZone === 'red' && settings.zoneMode !== 'velocity') {
      reasons.push('below_red_threshold');
    }
    if (velocityZone === 'red' && settings.zoneMode !== 'thresholds') {
      reasons.push('low_days_left');
    }
    if (!reasons.length && thresholdZone === 'red') {
      reasons.push('below_red_threshold');
    }
  } else if (zone === 'yellow') {
    if (thresholdZone === 'yellow' && settings.zoneMode !== 'velocity') {
      reasons.push('below_yellow_threshold');
    }
    if (velocityZone === 'yellow' && settings.zoneMode !== 'thresholds') {
      reasons.push('warning_days_left');
    }
    if (!reasons.length && thresholdZone === 'yellow') {
      reasons.push('below_yellow_threshold');
    }
  }

  return {
    zone,
    thresholdZone,
    velocityZone,
    effectiveYellowThreshold: effectiveYellowThr,
    reasons,
    unconfigured,
  };
}

function loadSalesMap(database, windowDays) {
  const map = new Map();
  const addQty = (productId, variantId, qty) => {
    const n = Number(qty || 0);
    if (!Number.isFinite(n) || n <= 0) return;
    const key = itemKey(productId, variantId);
    map.set(key, (map.get(key) || 0) + n);
  };

  const orderRows = database
    .prepare(
      `SELECT oi.product_id, oi.variant_id, SUM(oi.quantity) AS qty
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       WHERE o.status IN ('completed', 'delivered')
         AND o.paid_at IS NOT NULL
         AND datetime(o.paid_at) >= datetime('now', '-' || ? || ' days')
       GROUP BY oi.product_id, COALESCE(oi.variant_id, '')`,
    )
    .all(Number(windowDays));

  for (const row of orderRows) {
    addQty(row.product_id, row.variant_id, row.qty);
  }

  const hasPos = database
    .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'pos_sale_items'")
    .get();
  if (hasPos) {
    const posRows = database
      .prepare(
        `SELECT psi.product_id, psi.variant_id, SUM(psi.quantity) AS qty
         FROM pos_sale_items psi
         JOIN pos_sales ps ON ps.id = psi.sale_id
         WHERE ps.status = 'completed'
           AND psi.product_id IS NOT NULL
           AND datetime(ps.created_at) >= datetime('now', '-' || ? || ' days')
         GROUP BY psi.product_id, COALESCE(psi.variant_id, '')`,
      )
      .all(Number(windowDays));

    for (const row of posRows) {
      addQty(row.product_id, row.variant_id, row.qty);
    }
  }

  return map;
}

function loadPendingDraftMaps(database) {
  const procByItem = new Map();
  const procByGroup = new Map();
  const transferByItem = new Map();
  const transferByGroup = new Map();

  const procRows = database
    .prepare(
      `SELECT pi.product_id, pi.variant_id, pi.quantity, pr.procurement_number, p.groupId, p.categoryId
       FROM procurement_items pi
       JOIN procurements pr ON pr.id = pi.procurement_id
       JOIN products p ON p.id = pi.product_id
       WHERE pr.status = 'draft'`,
    )
    .all();

  for (const row of procRows) {
    const qty = Number(row.quantity || 0);
    if (qty <= 0) continue;
    const key = itemKey(row.product_id, row.variant_id);
    const entry = procByItem.get(key) || { qty: 0, numbers: new Set() };
    entry.qty += qty;
    entry.numbers.add(Number(row.procurement_number));
    procByItem.set(key, entry);

    const gKey = row.groupId ? String(row.groupId) : `ungrouped:${row.categoryId}`;
    const gEntry = procByGroup.get(gKey) || { qty: 0, numbers: new Set() };
    gEntry.qty += qty;
    gEntry.numbers.add(Number(row.procurement_number));
    procByGroup.set(gKey, gEntry);
  }

  const transferRows = database
    .prepare(
      `SELECT sti.product_id, sti.variant_id, sti.quantity, st.transfer_number, p.groupId, p.categoryId
       FROM stock_transfer_items sti
       JOIN stock_transfers st ON st.id = sti.transfer_id
       JOIN products p ON p.id = sti.product_id
       WHERE st.status = 'draft'
         AND st.source_location = 'warehouse'
         AND st.destination_location = 'retail'`,
    )
    .all();

  for (const row of transferRows) {
    const qty = Number(row.quantity || 0);
    if (qty <= 0) continue;
    const key = itemKey(row.product_id, row.variant_id);
    const entry = transferByItem.get(key) || { qty: 0, numbers: new Set() };
    entry.qty += qty;
    entry.numbers.add(Number(row.transfer_number));
    transferByItem.set(key, entry);

    const gKey = row.groupId ? String(row.groupId) : `ungrouped:${row.categoryId}`;
    const gEntry = transferByGroup.get(gKey) || { qty: 0, numbers: new Set() };
    gEntry.qty += qty;
    gEntry.numbers.add(Number(row.transfer_number));
    transferByGroup.set(gKey, gEntry);
  }

  return { procByItem, procByGroup, transferByItem, transferByGroup };
}

function loadSupplierMaps(database) {
  const lastGroupSupplier = new Map();
  const groupSupplierRows = database
    .prepare(
      `SELECT p.groupId, pr.supplier_name
       FROM procurement_items pi
       JOIN procurements pr ON pr.id = pi.procurement_id
       JOIN products p ON p.id = pi.product_id
       WHERE pr.status = 'completed'
         AND pr.supplier_name IS NOT NULL
         AND TRIM(pr.supplier_name) != ''
         AND p.groupId IS NOT NULL
       ORDER BY COALESCE(pr.completed_at, pr.created_at) DESC, pi.rowid DESC`,
    )
    .all();

  for (const row of groupSupplierRows) {
    const gid = String(row.groupId);
    if (!lastGroupSupplier.has(gid)) {
      lastGroupSupplier.set(gid, String(row.supplier_name).trim());
    }
  }

  const allSupplierRows = database
    .prepare(
      `SELECT DISTINCT TRIM(supplier_name) AS name
       FROM procurements
       WHERE supplier_name IS NOT NULL AND TRIM(supplier_name) != ''
       UNION
       SELECT DISTINCT TRIM(default_supplier) AS name
       FROM category_groups
       WHERE default_supplier IS NOT NULL AND TRIM(default_supplier) != ''
       ORDER BY name COLLATE NOCASE ASC`,
    )
    .all();

  const suppliers = allSupplierRows.map((r) => r.name).filter(Boolean);
  return { lastGroupSupplier, suppliers };
}

function loadLastItemCostMap(database) {
  const map = new Map();
  const rows = database
    .prepare(
      `SELECT pi.product_id, pi.variant_id, pi.cost_per_unit
       FROM procurement_items pi
       JOIN procurements pr ON pr.id = pi.procurement_id
       WHERE pr.status = 'completed'
       ORDER BY COALESCE(pr.completed_at, pr.created_at) DESC, pi.rowid DESC`,
    )
    .all();
  for (const row of rows) {
    const key = itemKey(row.product_id, row.variant_id);
    if (!map.has(key)) {
      map.set(key, Number(row.cost_per_unit || 0));
    }
  }
  return map;
}

function loadCashBudget(database) {
  const hasCash = database
    .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'cash_accounts'")
    .get();
  if (!hasCash) {
    return { totalLiquidBalance: 0, accounts: [] };
  }
  const rows = database
    .prepare('SELECT id, name, balance FROM cash_accounts ORDER BY rowid ASC')
    .all();
  const accounts = rows.map((r) => ({
    id: String(r.id),
    name: String(r.name),
    balance: roundNumber(r.balance, 2),
  }));
  const totalLiquidBalance = roundNumber(
    accounts
      .filter((a) => {
        const lower = a.name.toLowerCase();
        return a.balance > 0 && !lower.includes('заморожен') && !lower.includes('прибыль');
      })
      .reduce((sum, a) => sum + a.balance, 0),
    2,
  );
  return { totalLiquidBalance, accounts };
}

function loadAllSellableItems(database) {
  return database
    .prepare(
      `SELECT
         p.id AS product_id,
         NULL AS variant_id,
         0 AS is_variant,
         COALESCE(NULLIF(TRIM(p.title), ''), 'Без названия') AS title,
         NULL AS variant_name,
         p.categoryId AS category_id,
         p.groupId AS group_id,
         MAX(0, COALESCE(p.stock, 0)) AS retail_stock,
         MAX(0, COALESCE(p.warehouse_stock, 0)) AS warehouse_stock,
         COALESCE(p.priceRub, 0) AS price_rub,
         COALESCE(p.cost_price, 0) AS cost_price
       FROM products p
       WHERE COALESCE(p.has_variants, 0) = 0

       UNION ALL

       SELECT
         p.id AS product_id,
         pv.id AS variant_id,
         1 AS is_variant,
         COALESCE(NULLIF(TRIM(p.title), ''), 'Без названия') AS title,
         NULLIF(TRIM(pv.name), '') AS variant_name,
         p.categoryId AS category_id,
         p.groupId AS group_id,
         MAX(0, COALESCE(pv.stock, 0)) AS retail_stock,
         MAX(0, COALESCE(pv.warehouse_stock, 0)) AS warehouse_stock,
         COALESCE(NULLIF(pv.price_rub, 0), p.priceRub, 0) AS price_rub,
         COALESCE(p.cost_price, 0) AS cost_price
       FROM products p
       JOIN product_variants pv ON pv.product_id = p.id
       WHERE COALESCE(p.has_variants, 0) = 1`,
    )
    .all();
}

function computeGroupMetrics({
  id,
  name,
  categoryId,
  categoryName,
  parentGroupId = null,
  parentGroupName = null,
  hasCoverImage = false,
  isSynthetic = false,
  totalControl = false,
  redThreshold = null,
  yellowThreshold = null,
  supplyStatus = 'active',
  supplyStatusNote = null,
  defaultSupplier = null,
  lastSupplierName = null,
  pause = null,
  items = [],
  salesMap,
  deadSalesMap,
  procByGroup,
  transferByGroup,
  settings,
}) {
  let retailStock = 0;
  let warehouseStock = 0;
  let retailCostValue = 0;
  let warehouseCostValue = 0;
  let soldInWindow = 0;
  let soldInDeadWindow = 0;
  let inStockRetailCount = 0;
  let onlyWarehouseCount = 0;
  let zeroTotalCount = 0;
  let zeroRetailWarehouseUnits = 0;
  let deadStockCount = 0;
  let deadStockValue = 0;

  const enrichedItems = items.map((raw) => {
    const key = itemKey(raw.product_id, raw.variant_id);
    const retail = Math.max(0, Number(raw.retail_stock || 0));
    const warehouse = Math.max(0, Number(raw.warehouse_stock || 0));
    const total = retail + warehouse;
    const costPrice = Number(raw.cost_price || 0);
    const itemSold = salesMap.get(key) || 0;
    const itemDeadSold = deadSalesMap.get(key) || 0;
    const daily = itemSold / settings.salesWindowDays;
    const itemDaysLeft = daily > 0 ? roundNumber(total / daily, 1) : null;
    const isDead = total > 0 && itemDeadSold === 0;

    retailStock += retail;
    warehouseStock += warehouse;
    retailCostValue += retail * costPrice;
    warehouseCostValue += warehouse * costPrice;
    soldInWindow += itemSold;
    soldInDeadWindow += itemDeadSold;

    if (retail > 0) inStockRetailCount += 1;
    if (retail === 0 && warehouse > 0) {
      onlyWarehouseCount += 1;
      zeroRetailWarehouseUnits += warehouse;
    }
    if (total === 0) zeroTotalCount += 1;
    if (isDead) {
      deadStockCount += 1;
      deadStockValue += total * costPrice;
    }

    const label = raw.variant_name ? `${raw.title} · ${raw.variant_name}` : raw.title;
    return {
      id: raw.variant_id || raw.product_id,
      productId: String(raw.product_id),
      variantId: raw.variant_id ? String(raw.variant_id) : null,
      label,
      retailStock: retail,
      warehouseStock: warehouse,
      totalStock: total,
      soldInWindow: itemSold,
      dailySales: roundNumber(daily, 2),
      daysLeft: itemDaysLeft,
      isDeadStock: isDead,
    };
  });

  const positiveSelling = enrichedItems
    .filter((i) => i.soldInWindow > 0)
    .sort((a, b) => b.soldInWindow - a.soldInWindow);
  const avgPositiveSales = positiveSelling.length
    ? positiveSelling.reduce((s, i) => s + i.soldInWindow, 0) / positiveSelling.length
    : 0;
  const hitCutoffIndex = Math.max(1, Math.ceil(positiveSelling.length * 0.25));
  const hitIds = new Set(
    positiveSelling
      .filter((i, idx) =>
        (positiveSelling.length <= 5 && i.soldInWindow >= 10)
        || (positiveSelling.length > 2 && idx < hitCutoffIndex && i.soldInWindow >= avgPositiveSales * 1.2)
        || i.soldInWindow >= avgPositiveSales * 2,
      )
      .map((i) => i.id),
  );

  const hitAlertHorizon = Math.max(settings.redDays + 3, 8);
  const atRiskHits = enrichedItems
    .filter((i) => hitIds.has(i.id) && i.daysLeft !== null && i.daysLeft < hitAlertHorizon)
    .sort((a, b) => (a.daysLeft ?? 999) - (b.daysLeft ?? 999))
    .slice(0, 2)
    .map((i) => ({
      id: i.id,
      label: i.label,
      daysLeft: i.daysLeft,
      retailStock: i.retailStock,
      warehouseStock: i.warehouseStock,
    }));

  const totalStock = retailStock + warehouseStock;
  const dailySales = roundNumber(soldInWindow / settings.salesWindowDays, 2);
  const daysLeft = dailySales > 0 ? roundNumber(totalStock / dailySales, 1) : null;

  const zoneInfo = classifyProcurementZone({
    totalStock,
    redThreshold,
    yellowThreshold,
    daysLeft,
    settings,
  });

  const recommendedRedThreshold = dailySales > 0
    ? Math.max(1, Math.ceil(dailySales * settings.redDays))
    : null;
  const recommendedYellowThreshold = dailySales > 0
    ? Math.max((recommendedRedThreshold || 1) + 1, Math.ceil(dailySales * settings.yellowDays))
    : null;

  const needsWarehouseTransfer = onlyWarehouseCount > 0
    || (warehouseStock > 0 && redThreshold !== null && redThreshold > 0 && retailStock < redThreshold);

  const gProc = procByGroup.get(String(id)) || { qty: 0, numbers: new Set() };
  const gTransfer = transferByGroup.get(String(id)) || { qty: 0, numbers: new Set() };

  const previewItems = [...enrichedItems]
    .sort((a, b) =>
      a.retailStock - b.retailStock
      || a.totalStock - b.totalStock
      || b.soldInWindow - a.soldInWindow
      || a.label.localeCompare(b.label, 'ru', { numeric: true, sensitivity: 'base' }),
    )
    .slice(0, 4);

  return {
    id: String(id),
    name,
    categoryId: categoryId ? String(categoryId) : null,
    categoryName: categoryName || null,
    parentGroupId: parentGroupId ? String(parentGroupId) : null,
    parentGroupName: parentGroupName || null,
    hasCoverImage: Boolean(hasCoverImage),
    isSynthetic: Boolean(isSynthetic),
    totalControl: Boolean(totalControl),
    redThreshold: redThreshold !== null && Number(redThreshold) > 0 ? Number(redThreshold) : null,
    yellowThreshold: yellowThreshold !== null && Number(yellowThreshold) > 0 ? Number(yellowThreshold) : null,
    effectiveYellowThreshold: zoneInfo.effectiveYellowThreshold ?? null,
    recommendedRedThreshold,
    recommendedYellowThreshold,
    isDormantZero: totalStock === 0 && soldInWindow === 0,
    supplyStatus: supplyStatus === 'discontinued' ? 'discontinued' : 'active',
    supplyStatusNote: supplyStatusNote || null,
    defaultSupplier: defaultSupplier || null,
    lastSupplierName: lastSupplierName || null,
    effectiveSupplier: defaultSupplier || lastSupplierName || null,
    isPaused: Boolean(pause),
    pauseInfo: pause
      ? { pausedUntil: pause.paused_until, reason: pause.pause_reason, pausedBy: pause.paused_by }
      : null,
    retailStock,
    warehouseStock,
    totalStock,
    retailCostValue: roundNumber(retailCostValue, 2),
    warehouseCostValue: roundNumber(warehouseCostValue, 2),
    soldInWindow,
    soldInDeadWindow,
    dailySales,
    daysLeft,
    zone: zoneInfo.zone,
    thresholdZone: zoneInfo.thresholdZone,
    velocityZone: zoneInfo.velocityZone,
    zoneReasons: zoneInfo.reasons,
    unconfigured: zoneInfo.unconfigured,
    needsWarehouseTransfer,
    itemCount: enrichedItems.length,
    inStockRetailCount,
    onlyWarehouseCount,
    zeroRetailWarehouseUnits,
    zeroTotalCount,
    deadStockCount,
    deadStockValue: roundNumber(deadStockValue, 2),
    atRiskHits,
    pendingProcurementQty: gProc.qty,
    pendingProcurementNumbers: Array.from(gProc.numbers).sort((a, b) => a - b),
    pendingTransferQty: gTransfer.qty,
    pendingTransferNumbers: Array.from(gTransfer.numbers).sort((a, b) => a - b),
    previewItems,
  };
}

function compareActiveGroups(a, b) {
  const zoneOrder = { red: 0, yellow: 1, green: 2 };
  const zDiff = zoneOrder[a.zone] - zoneOrder[b.zone];
  if (zDiff !== 0) return zDiff;

  if (a.zone === 'red') {
    if (a.totalStock > 0 && b.totalStock === 0) return -1;
    if (a.totalStock === 0 && b.totalStock > 0) return 1;
    if (a.totalStock > 0) {
      const aDays = a.daysLeft ?? 99999;
      const bDays = b.daysLeft ?? 99999;
      if (aDays !== bDays) return aDays - bDays;
      const aRatio = a.redThreshold ? a.totalStock / a.redThreshold : 1;
      const bRatio = b.redThreshold ? b.totalStock / b.redThreshold : 1;
      if (aRatio !== bRatio) return aRatio - bRatio;
      return b.soldInWindow - a.soldInWindow;
    }
    return b.soldInWindow - a.soldInWindow || a.name.localeCompare(b.name, 'ru');
  }

  if (a.zone === 'yellow') {
    const aDays = a.daysLeft ?? 99999;
    const bDays = b.daysLeft ?? 99999;
    if (aDays !== bDays) return aDays - bDays;
    const aRatio = a.yellowThreshold ? a.totalStock / a.yellowThreshold : 1;
    const bRatio = b.yellowThreshold ? b.totalStock / b.yellowThreshold : 1;
    if (aRatio !== bRatio) return aRatio - bRatio;
    return b.soldInWindow - a.soldInWindow;
  }

  if (a.needsWarehouseTransfer !== b.needsWarehouseTransfer) {
    return a.needsWarehouseTransfer ? -1 : 1;
  }
  if ((a.atRiskHits.length > 0) !== (b.atRiskHits.length > 0)) {
    return a.atRiskHits.length > 0 ? -1 : 1;
  }
  const aDays = a.daysLeft ?? 99999;
  const bDays = b.daysLeft ?? 99999;
  if (aDays !== bDays) return aDays - bDays;
  return b.soldInWindow - a.soldInWindow || a.name.localeCompare(b.name, 'ru');
}

export function buildProcurementV2Overview(database) {
  const settings = getProcurementV2Settings(database);
  const salesMap = loadSalesMap(database, settings.salesWindowDays);
  const deadSalesMap = settings.deadStockDays === settings.salesWindowDays
    ? salesMap
    : loadSalesMap(database, settings.deadStockDays);
  const { procByItem, procByGroup, transferByItem, transferByGroup } = loadPendingDraftMaps(database);
  const { lastGroupSupplier, suppliers } = loadSupplierMaps(database);
  const cashBudget = loadCashBudget(database);

  const categories = database
    .prepare('SELECT id, name FROM categories ORDER BY [order] ASC, name COLLATE NOCASE ASC')
    .all()
    .map((c) => ({ id: String(c.id), name: String(c.name) }));
  const categoryNameById = new Map(categories.map((c) => [c.id, c.name]));

  const groupRows = database
    .prepare(
      `SELECT
         g.id, g.name, g.categoryId, c.name AS category_name,
         g.parent_group_id, pg.name AS parent_group_name,
         g.[order] AS sort_order,
         g.min_stock_threshold, g.warning_stock_threshold,
         COALESCE(g.total_control, 0) AS total_control,
         COALESCE(g.supply_status, 'active') AS supply_status,
         g.supply_status_note, g.default_supplier,
         CASE WHEN g.cover_image IS NOT NULL AND g.cover_image != '' THEN 1 ELSE 0 END AS has_cover_image
       FROM category_groups g
       LEFT JOIN categories c ON c.id = g.categoryId
       LEFT JOIN category_groups pg ON pg.id = g.parent_group_id
       ORDER BY c.[order] ASC, g.[order] ASC, g.name COLLATE NOCASE ASC`,
    )
    .all();

  const pauseRows = database
    .prepare(
      `SELECT group_id, paused_until, pause_reason, paused_by
       FROM category_group_supply_pauses
       WHERE paused_until > DATETIME('now')
       ORDER BY paused_until DESC`,
    )
    .all();
  const pauseByGroup = new Map();
  for (const row of pauseRows) {
    const gid = String(row.group_id);
    if (!pauseByGroup.has(gid)) pauseByGroup.set(gid, row);
  }

  const allItems = loadAllSellableItems(database);
  const itemsByGroup = new Map();
  const ungroupedByCat = new Map();

  for (const item of allItems) {
    if (item.group_id) {
      const gid = String(item.group_id);
      const list = itemsByGroup.get(gid) || [];
      list.push(item);
      itemsByGroup.set(gid, list);
    } else {
      const cid = String(item.category_id);
      const list = ungroupedByCat.get(cid) || [];
      list.push(item);
      ungroupedByCat.set(cid, list);
    }
  }

  // Child adjacency for recursive Total Control groups (like "Баки")
  const childrenByParent = new Map();
  for (const g of groupRows) {
    if (g.parent_group_id) {
      const pid = String(g.parent_group_id);
      const list = childrenByParent.get(pid) || [];
      list.push(String(g.id));
      childrenByParent.set(pid, list);
    }
  }
  const collectSubtreeItems = (rootId) => {
    const seen = new Set([String(rootId)]);
    const queue = [String(rootId)];
    const collected = [];
    while (queue.length) {
      const cur = queue.shift();
      const own = itemsByGroup.get(cur) || [];
      collected.push(...own);
      for (const ch of childrenByParent.get(cur) || []) {
        if (!seen.has(ch)) {
          seen.add(ch);
          queue.push(ch);
        }
      }
    }
    return collected;
  };

  const groups = [];
  for (const g of groupRows) {
    const ownItems = itemsByGroup.get(String(g.id)) || [];
    if (!ownItems.length) continue;

    groups.push(
      computeGroupMetrics({
        id: g.id,
        name: g.name,
        categoryId: g.categoryId,
        categoryName: g.category_name,
        parentGroupId: g.parent_group_id,
        parentGroupName: g.parent_group_name,
        hasCoverImage: g.has_cover_image,
        isSynthetic: false,
        totalControl: Boolean(g.total_control),
        redThreshold: g.min_stock_threshold,
        yellowThreshold: g.warning_stock_threshold,
        supplyStatus: g.supply_status,
        supplyStatusNote: g.supply_status_note,
        defaultSupplier: g.default_supplier,
        lastSupplierName: lastGroupSupplier.get(String(g.id)) || null,
        pause: pauseByGroup.get(String(g.id)) || null,
        items: ownItems,
        salesMap,
        deadSalesMap,
        procByGroup,
        transferByGroup,
        settings,
      }),
    );
  }

  for (const [cid, catItems] of ungroupedByCat.entries()) {
    const hasActivity = catItems.some((item) => {
      const total = Number(item.retail_stock || 0) + Number(item.warehouse_stock || 0);
      const sold = salesMap.get(itemKey(item.product_id, item.variant_id)) || 0;
      return total > 0 || sold > 0;
    });
    if (!hasActivity) continue;

    groups.push(
      computeGroupMetrics({
        id: `ungrouped:${cid}`,
        name: `Без линейки (${categoryNameById.get(cid) || 'Категория'})`,
        categoryId: cid,
        categoryName: categoryNameById.get(cid) || null,
        isSynthetic: true,
        items: catItems,
        salesMap,
        deadSalesMap,
        procByGroup,
        transferByGroup,
        settings,
      }),
    );
  }

  groups.sort(compareActiveGroups);

  const totalControl = groupRows
    .filter((g) => Number(g.total_control || 0) === 1 && g.supply_status !== 'discontinued')
    .map((g) => {
      const subtreeItems = collectSubtreeItems(g.id);
      return computeGroupMetrics({
        id: g.id,
        name: g.name,
        categoryId: g.categoryId,
        categoryName: g.category_name,
        parentGroupId: g.parent_group_id,
        parentGroupName: g.parent_group_name,
        hasCoverImage: g.has_cover_image,
        isSynthetic: false,
        totalControl: true,
        redThreshold: g.min_stock_threshold,
        yellowThreshold: g.warning_stock_threshold,
        supplyStatus: g.supply_status,
        supplyStatusNote: g.supply_status_note,
        defaultSupplier: g.default_supplier,
        lastSupplierName: lastGroupSupplier.get(String(g.id)) || null,
        pause: pauseByGroup.get(String(g.id)) || null,
        items: subtreeItems,
        salesMap,
        deadSalesMap,
        procByGroup,
        transferByGroup,
        settings,
      });
    });

  const activeGroups = groups.filter((g) => g.supplyStatus === 'active' && !g.isPaused);
  const pausedGroups = groups.filter((g) => g.supplyStatus === 'active' && g.isPaused);
  const discontinuedGroups = groups.filter((g) => g.supplyStatus === 'discontinued');

  const draftProcurementsCount = Number(
    database.prepare("SELECT COUNT(*) AS c FROM procurements WHERE status = 'draft'").get()?.c || 0,
  );
  const draftTransfersCount = Number(
    database.prepare("SELECT COUNT(*) AS c FROM stock_transfers WHERE status = 'draft'").get()?.c || 0,
  );

  const summary = {
    activeCount: activeGroups.length,
    redCount: activeGroups.filter((g) => g.zone === 'red').length,
    redLiveCount: activeGroups.filter((g) => g.zone === 'red' && !g.isDormantZero).length,
    redDormantZeroCount: activeGroups.filter((g) => g.zone === 'red' && g.isDormantZero).length,
    yellowCount: activeGroups.filter((g) => g.zone === 'yellow').length,
    greenCount: activeGroups.filter((g) => g.zone === 'green').length,
    totalControlCount: totalControl.length,
    needsTransferCount: activeGroups.filter((g) => g.needsWarehouseTransfer).length,
    missingRetailFlavorsCount: activeGroups.reduce((s, g) => s + g.onlyWarehouseCount, 0),
    missingRetailWarehouseUnits: activeGroups.reduce((s, g) => s + g.zeroRetailWarehouseUnits, 0),
    deadStockGroupsCount: activeGroups.filter((g) => g.deadStockCount > 0).length,
    deadStockTotalValue: roundNumber(activeGroups.reduce((s, g) => s + g.deadStockValue, 0), 2),
    pausedCount: pausedGroups.length,
    discontinuedCount: discontinuedGroups.length,
    draftProcurementsCount,
    draftTransfersCount,
    totalRetailUnits: groups.reduce((s, g) => s + g.retailStock, 0),
    totalWarehouseUnits: groups.reduce((s, g) => s + g.warehouseStock, 0),
    totalRetailCostValue: roundNumber(groups.reduce((s, g) => s + g.retailCostValue, 0), 2),
    totalWarehouseCostValue: roundNumber(groups.reduce((s, g) => s + g.warehouseCostValue, 0), 2),
    pendingItemKeysCount: procByItem.size + transferByItem.size,
  };

  return {
    settings,
    summary,
    cashBudget,
    suppliers,
    categories,
    totalControl,
    groups,
  };
}

export async function getProcurementV2GroupItems(database, groupId) {
  if (!groupId) {
    throw createCodedError('group_id_required', 400);
  }
  const settings = getProcurementV2Settings(database);
  const salesMap = loadSalesMap(database, settings.salesWindowDays);
  const deadSalesMap = settings.deadStockDays === settings.salesWindowDays
    ? salesMap
    : loadSalesMap(database, settings.deadStockDays);
  const { procByItem, transferByItem } = loadPendingDraftMaps(database);
  const lastCostMap = loadLastItemCostMap(database);

  const gidStr = String(groupId);
  let rows = [];

  if (gidStr.startsWith('ungrouped:')) {
    const categoryId = gidStr.slice('ungrouped:'.length);
    const cat = database.prepare('SELECT id, name, cover_image FROM categories WHERE id = ?').get(categoryId);
    if (!cat) throw createCodedError('group_not_found', 404);

    rows = database
      .prepare(
        `SELECT
           p.id AS product_id, NULL AS variant_id, 0 AS is_variant,
           COALESCE(NULLIF(TRIM(p.title), ''), 'Без названия') AS title,
           NULL AS variant_name,
           p.categoryId AS category_id, c.name AS category_name,
           NULL AS group_id, NULL AS group_name, NULL AS group_cover,
           c.cover_image AS category_cover,
           MAX(0, COALESCE(p.stock, 0)) AS retail_stock,
           MAX(0, COALESCE(p.warehouse_stock, 0)) AS warehouse_stock,
           COALESCE(p.priceRub, 0) AS price_rub,
           COALESCE(p.cost_price, 0) AS cost_price,
           COALESCE(p.stock, 0) + COALESCE(p.warehouse_stock, 0) AS company_stock,
           (SELECT url FROM product_images WHERE productId = p.id AND variant_id IS NULL ORDER BY position LIMIT 1) AS product_image
         FROM products p
         LEFT JOIN categories c ON c.id = p.categoryId
         WHERE p.categoryId = ? AND p.groupId IS NULL AND COALESCE(p.has_variants, 0) = 0

         UNION ALL

         SELECT
           p.id AS product_id, pv.id AS variant_id, 1 AS is_variant,
           COALESCE(NULLIF(TRIM(p.title), ''), 'Без названия') AS title,
           NULLIF(TRIM(pv.name), '') AS variant_name,
           p.categoryId AS category_id, c.name AS category_name,
           NULL AS group_id, NULL AS group_name, NULL AS group_cover,
           c.cover_image AS category_cover,
           MAX(0, COALESCE(pv.stock, 0)) AS retail_stock,
           MAX(0, COALESCE(pv.warehouse_stock, 0)) AS warehouse_stock,
           COALESCE(NULLIF(pv.price_rub, 0), p.priceRub, 0) AS price_rub,
           COALESCE(p.cost_price, 0) AS cost_price,
           (SELECT COALESCE(SUM(av.stock + av.warehouse_stock), 0) FROM product_variants av WHERE av.product_id = p.id) AS company_stock,
           COALESCE(
             (SELECT url FROM product_images WHERE productId = p.id AND variant_id = pv.id ORDER BY position LIMIT 1),
             (SELECT url FROM product_images WHERE productId = p.id AND variant_id IS NULL ORDER BY position LIMIT 1)
           ) AS product_image
         FROM products p
         JOIN product_variants pv ON pv.product_id = p.id
         LEFT JOIN categories c ON c.id = p.categoryId
         WHERE p.categoryId = ? AND p.groupId IS NULL AND COALESCE(p.has_variants, 0) = 1`,
      )
      .all(categoryId, categoryId);
  } else {
    const group = database
      .prepare('SELECT id, total_control FROM category_groups WHERE id = ?')
      .get(gidStr);
    if (!group) throw createCodedError('group_not_found', 404);

    const directCount = Number(
      database.prepare('SELECT COUNT(*) AS c FROM products WHERE groupId = ?').get(gidStr)?.c || 0,
    );
    const useRecursive = Number(group.total_control || 0) === 1 && directCount === 0;

    let targetGroupIds = [gidStr];
    if (useRecursive) {
      const subtreeRows = database
        .prepare(
          `WITH RECURSIVE sub(id) AS (
             SELECT id FROM category_groups WHERE id = ?
             UNION ALL
             SELECT cg.id FROM category_groups cg JOIN sub ON cg.parent_group_id = sub.id
           )
           SELECT id FROM sub`,
        )
        .all(gidStr);
      targetGroupIds = subtreeRows.map((r) => String(r.id));
    }

    const placeholders = targetGroupIds.map(() => '?').join(',');
    rows = database
      .prepare(
        `SELECT
           p.id AS product_id, NULL AS variant_id, 0 AS is_variant,
           COALESCE(NULLIF(TRIM(p.title), ''), 'Без названия') AS title,
           NULL AS variant_name,
           p.categoryId AS category_id, c.name AS category_name,
           cg.id AS group_id, cg.name AS group_name, cg.cover_image AS group_cover,
           c.cover_image AS category_cover,
           MAX(0, COALESCE(p.stock, 0)) AS retail_stock,
           MAX(0, COALESCE(p.warehouse_stock, 0)) AS warehouse_stock,
           COALESCE(p.priceRub, 0) AS price_rub,
           COALESCE(p.cost_price, 0) AS cost_price,
           COALESCE(p.stock, 0) + COALESCE(p.warehouse_stock, 0) AS company_stock,
           (SELECT url FROM product_images WHERE productId = p.id AND variant_id IS NULL ORDER BY position LIMIT 1) AS product_image
         FROM products p
         LEFT JOIN category_groups cg ON cg.id = p.groupId
         LEFT JOIN categories c ON c.id = p.categoryId
         WHERE p.groupId IN (${placeholders}) AND COALESCE(p.has_variants, 0) = 0

         UNION ALL

         SELECT
           p.id AS product_id, pv.id AS variant_id, 1 AS is_variant,
           COALESCE(NULLIF(TRIM(p.title), ''), 'Без названия') AS title,
           NULLIF(TRIM(pv.name), '') AS variant_name,
           p.categoryId AS category_id, c.name AS category_name,
           cg.id AS group_id, cg.name AS group_name, cg.cover_image AS group_cover,
           c.cover_image AS category_cover,
           MAX(0, COALESCE(pv.stock, 0)) AS retail_stock,
           MAX(0, COALESCE(pv.warehouse_stock, 0)) AS warehouse_stock,
           COALESCE(NULLIF(pv.price_rub, 0), p.priceRub, 0) AS price_rub,
           COALESCE(p.cost_price, 0) AS cost_price,
           (SELECT COALESCE(SUM(av.stock + av.warehouse_stock), 0) FROM product_variants av WHERE av.product_id = p.id) AS company_stock,
           COALESCE(
             (SELECT url FROM product_images WHERE productId = p.id AND variant_id = pv.id ORDER BY position LIMIT 1),
             (SELECT url FROM product_images WHERE productId = p.id AND variant_id IS NULL ORDER BY position LIMIT 1)
           ) AS product_image
         FROM products p
         JOIN product_variants pv ON pv.product_id = p.id
         LEFT JOIN category_groups cg ON cg.id = p.groupId
         LEFT JOIN categories c ON c.id = p.categoryId
         WHERE p.groupId IN (${placeholders}) AND COALESCE(p.has_variants, 0) = 1`,
      )
      .all(...targetGroupIds, ...targetGroupIds);
  }

  const positiveSalesList = rows
    .map((r) => salesMap.get(itemKey(r.product_id, r.variant_id)) || 0)
    .filter((n) => n > 0)
    .sort((a, b) => b - a);
  const avgSales = positiveSalesList.length
    ? positiveSalesList.reduce((s, n) => s + n, 0) / positiveSalesList.length
    : 0;
  const hitThreshold = positiveSalesList.length
    ? Math.max(
        positiveSalesList[Math.min(positiveSalesList.length - 1, Math.max(0, Math.ceil(positiveSalesList.length * 0.25) - 1))],
        avgSales * 1.2,
      )
    : Infinity;

  const items = await Promise.all(
    rows.map(async (row) => {
      const key = itemKey(row.product_id, row.variant_id);
      const retailStock = Math.max(0, Number(row.retail_stock || 0));
      const warehouseStock = Math.max(0, Number(row.warehouse_stock || 0));
      const totalStock = retailStock + warehouseStock;
      const costPrice = Number(row.cost_price || 0);
      const lastProcurementCost = lastCostMap.get(key) ?? costPrice;
      const soldInWindow = salesMap.get(key) || 0;
      const soldInDeadWindow = deadSalesMap.get(key) || 0;
      const dailySales = roundNumber(soldInWindow / settings.salesWindowDays, 2);
      const daysLeft = dailySales > 0 ? roundNumber(totalStock / dailySales, 1) : null;
      const isDeadStock = totalStock > 0 && soldInDeadWindow === 0;
      const isHit = soldInWindow > 0 && (
        (positiveSalesList.length <= 5 && soldInWindow >= 10)
        || soldInWindow >= hitThreshold
        || soldInWindow >= avgSales * 2
      );
      const speedTag = isHit ? 'hit' : isDeadStock ? 'dead' : 'normal';

      const pendingProc = procByItem.get(key);
      const pendingTrans = transferByItem.get(key);
      const label = row.variant_name ? `${row.title} · ${row.variant_name}` : row.title;
      const image = await resolveFirstImageThumbnail([
        row.product_image,
        row.group_cover,
        row.category_cover,
      ]);

      return {
        id: String(row.variant_id || row.product_id),
        key: row.variant_id ? `${row.product_id}:${row.variant_id}` : String(row.product_id),
        productId: String(row.product_id),
        variantId: row.variant_id ? String(row.variant_id) : null,
        isVariant: Boolean(row.is_variant),
        title: row.title,
        variantName: row.variant_name || null,
        label,
        categoryId: row.category_id ? String(row.category_id) : null,
        categoryName: row.category_name || null,
        subGroupId: row.group_id ? String(row.group_id) : null,
        subGroupName: row.group_name && String(row.group_id) !== gidStr ? row.group_name : null,
        groupName: row.group_name || null,
        retailStock,
        warehouseStock,
        totalStock,
        companyStock: Number(row.company_stock || totalStock),
        priceRub: Number(row.price_rub || 0),
        costPrice: roundNumber(costPrice, 2),
        lastProcurementCost: roundNumber(lastProcurementCost, 2),
        soldInWindow,
        soldInDeadWindow,
        dailySales,
        daysLeft,
        speedTag,
        needsWarehouseTransfer: retailStock === 0 && warehouseStock > 0,
        pendingProcurementQty: pendingProc?.qty || 0,
        pendingProcurementNumbers: pendingProc ? Array.from(pendingProc.numbers).sort((a, b) => a - b) : [],
        pendingTransferQty: pendingTrans?.qty || 0,
        pendingTransferNumbers: pendingTrans ? Array.from(pendingTrans.numbers).sort((a, b) => a - b) : [],
        image: image || null,
      };
    }),
  );

  items.sort((a, b) => {
    if (a.needsWarehouseTransfer !== b.needsWarehouseTransfer) {
      return a.needsWarehouseTransfer ? -1 : 1;
    }
    if ((a.totalStock === 0) !== (b.totalStock === 0)) {
      return a.totalStock === 0 ? -1 : 1;
    }
    if (a.totalStock === 0 && b.totalStock === 0) {
      return b.soldInWindow - a.soldInWindow || a.label.localeCompare(b.label, 'ru', { numeric: true, sensitivity: 'base' });
    }
    const aDays = a.daysLeft ?? 99999;
    const bDays = b.daysLeft ?? 99999;
    if (aDays !== bDays) return aDays - bDays;
    if (a.retailStock !== b.retailStock) return a.retailStock - b.retailStock;
    return a.totalStock - b.totalStock || b.soldInWindow - a.soldInWindow || a.label.localeCompare(b.label, 'ru', { numeric: true, sensitivity: 'base' });
  });

  return items;
}

export async function getWarehouseRestockCandidates(database, { groupIds = null, targetRetail = 1 } = {}) {
  const safeTarget = Math.max(1, Math.min(20, Math.floor(Number(targetRetail || 1))));
  const { transferByItem } = loadPendingDraftMaps(database);

  const filterIds = Array.isArray(groupIds) && groupIds.length
    ? new Set(groupIds.map((id) => String(id)))
    : null;

  const rows = database
    .prepare(
      `SELECT
         p.id AS product_id, NULL AS variant_id,
         COALESCE(NULLIF(TRIM(p.title), ''), 'Без названия') AS title,
         NULL AS variant_name,
         c.name AS category_name,
         cg.id AS group_id, cg.name AS group_name, cg.cover_image AS group_cover,
         c.cover_image AS category_cover,
         COALESCE(cg.supply_status, 'active') AS supply_status,
         MAX(0, COALESCE(p.stock, 0)) AS retail_stock,
         MAX(0, COALESCE(p.warehouse_stock, 0)) AS warehouse_stock,
         (SELECT url FROM product_images WHERE productId = p.id AND variant_id IS NULL ORDER BY position LIMIT 1) AS product_image
       FROM products p
       LEFT JOIN category_groups cg ON cg.id = p.groupId
       LEFT JOIN categories c ON c.id = p.categoryId
       WHERE COALESCE(p.has_variants, 0) = 0
         AND COALESCE(p.stock, 0) <= 0
         AND COALESCE(p.warehouse_stock, 0) > 0

       UNION ALL

       SELECT
         p.id AS product_id, pv.id AS variant_id,
         COALESCE(NULLIF(TRIM(p.title), ''), 'Без названия') AS title,
         NULLIF(TRIM(pv.name), '') AS variant_name,
         c.name AS category_name,
         cg.id AS group_id, cg.name AS group_name, cg.cover_image AS group_cover,
         c.cover_image AS category_cover,
         COALESCE(cg.supply_status, 'active') AS supply_status,
         MAX(0, COALESCE(pv.stock, 0)) AS retail_stock,
         MAX(0, COALESCE(pv.warehouse_stock, 0)) AS warehouse_stock,
         COALESCE(
           (SELECT url FROM product_images WHERE productId = p.id AND variant_id = pv.id ORDER BY position LIMIT 1),
           (SELECT url FROM product_images WHERE productId = p.id AND variant_id IS NULL ORDER BY position LIMIT 1)
         ) AS product_image
       FROM products p
       JOIN product_variants pv ON pv.product_id = p.id
       LEFT JOIN category_groups cg ON cg.id = p.groupId
       LEFT JOIN categories c ON c.id = p.categoryId
       WHERE COALESCE(p.has_variants, 0) = 1
         AND COALESCE(pv.stock, 0) <= 0
         AND COALESCE(pv.warehouse_stock, 0) > 0`,
    )
    .all();

  const filtered = rows.filter((row) => {
    if (filterIds) {
      return row.group_id && filterIds.has(String(row.group_id));
    }
    return row.supply_status !== 'discontinued';
  });

  const candidates = await Promise.all(
    filtered.map(async (row) => {
      const key = itemKey(row.product_id, row.variant_id);
      const pending = transferByItem.get(key);
      const warehouseStock = Number(row.warehouse_stock || 0);
      const image = await resolveFirstImageThumbnail([
        row.product_image,
        row.group_cover,
        row.category_cover,
      ]);
      return {
        productId: String(row.product_id),
        variantId: row.variant_id ? String(row.variant_id) : null,
        title: row.variant_name ? `${row.title}, ${row.variant_name}` : row.title,
        categoryName: row.category_name || null,
        groupId: row.group_id ? String(row.group_id) : null,
        groupName: row.group_name || null,
        image: image || null,
        available: warehouseStock,
        quantity: Math.min(warehouseStock, safeTarget),
        inDraftTransferNumbers: pending ? Array.from(pending.numbers).sort((a, b) => a - b) : [],
      };
    }),
  );

  return candidates.filter((c) => c.inDraftTransferNumbers.length === 0);
}

export function updateProcurementV2Group(database, groupId, payload = {}, actorUser = 'admin') {
  const gid = String(groupId || '').trim();
  if (!gid) throw createCodedError('group_id_required', 400);
  if (gid.startsWith('ungrouped:')) {
    throw createCodedError('synthetic_group_readonly', 400);
  }

  const current = database
    .prepare('SELECT * FROM category_groups WHERE id = ?')
    .get(gid);
  if (!current) throw createCodedError('group_not_found', 404);

  let nextTotalControl = Number(current.total_control || 0);
  if ('totalControl' in payload) {
    if (typeof payload.totalControl !== 'boolean') {
      throw createCodedError('invalid_total_control', 400);
    }
    nextTotalControl = payload.totalControl ? 1 : 0;
  }

  const parseThreshold = (raw, prev, code) => {
    if (raw === undefined) return prev;
    if (raw === null || raw === '') return null;
    const n = Number(raw);
    if (!Number.isInteger(n) || n < 0 || n > 100000) {
      throw createCodedError(code, 400);
    }
    return n === 0 ? null : n;
  };

  const nextRed = parseThreshold(payload.redThreshold, current.min_stock_threshold ?? null, 'invalid_red_threshold');
  const nextYellow = parseThreshold(payload.yellowThreshold, current.warning_stock_threshold ?? null, 'invalid_yellow_threshold');
  if (nextRed !== null && nextYellow !== null && nextYellow <= nextRed) {
    throw createCodedError('invalid_threshold_range', 400, 'Жёлтый порог должен быть больше красного');
  }

  let nextSupplyStatus = current.supply_status || 'active';
  let statusChanged = false;
  if ('supplyStatus' in payload) {
    if (!['active', 'discontinued'].includes(payload.supplyStatus)) {
      throw createCodedError('invalid_supply_status', 400);
    }
    statusChanged = payload.supplyStatus !== nextSupplyStatus;
    nextSupplyStatus = payload.supplyStatus;
  }

  let nextNote = current.supply_status_note ?? null;
  if ('supplyStatusNote' in payload) {
    const trimmed = payload.supplyStatusNote === null ? null : String(payload.supplyStatusNote || '').trim();
    nextNote = trimmed ? trimmed.slice(0, 200) : null;
  }

  let nextSupplier = current.default_supplier ?? null;
  if ('defaultSupplier' in payload) {
    const trimmed = payload.defaultSupplier === null ? null : String(payload.defaultSupplier || '').trim();
    nextSupplier = trimmed ? trimmed.slice(0, 120) : null;
  }

  let pauseOp = 'keep';
  let pauseDays = 0;
  if ('pauseDays' in payload) {
    if (payload.pauseDays === null || payload.pauseDays === 0) {
      pauseOp = 'clear';
    } else {
      const days = Number(payload.pauseDays);
      if (!Number.isInteger(days) || days < 1 || days > 90) {
        throw createCodedError('invalid_pause_days', 400);
      }
      pauseOp = 'set';
      pauseDays = days;
    }
  }

  const tx = database.transaction(() => {
    database
      .prepare(
        `UPDATE category_groups
         SET total_control = ?,
             min_stock_threshold = ?,
             warning_stock_threshold = ?,
             supply_status = ?,
             supply_status_note = ?,
             supply_status_updated_at = CASE WHEN ? = 1 THEN DATETIME('now') ELSE supply_status_updated_at END,
             default_supplier = ?,
             updatedAt = DATETIME('now')
         WHERE id = ?`,
      )
      .run(
        nextTotalControl,
        nextRed,
        nextYellow,
        nextSupplyStatus,
        nextNote,
        statusChanged ? 1 : 0,
        nextSupplier,
        gid,
      );

    if (pauseOp === 'clear') {
      database
        .prepare('DELETE FROM category_group_supply_pauses WHERE group_id = ?')
        .run(gid);
    } else if (pauseOp === 'set') {
      const pausedUntil = toSqliteUtcString(new Date(Date.now() + pauseDays * 24 * 60 * 60 * 1000));
      database.prepare('DELETE FROM category_group_supply_pauses WHERE group_id = ?').run(gid);
      database
        .prepare(
          `INSERT INTO category_group_supply_pauses (group_id, paused_until, pause_reason, paused_by)
           VALUES (?, ?, ?, ?)`,
        )
        .run(gid, pausedUntil, `custom_${pauseDays}`, actorUser || 'admin');
    }
  });
  tx();

  return database.prepare('SELECT id, total_control, min_stock_threshold, warning_stock_threshold, supply_status, supply_status_note, default_supplier FROM category_groups WHERE id = ?').get(gid);
}

export function bulkUpdateSupplyStatus(database, { groupIds, supplyStatus, note = null } = {}) {
  if (!Array.isArray(groupIds) || groupIds.length === 0 || groupIds.length > 500) {
    throw createCodedError('invalid_group_ids', 400);
  }
  if (!['active', 'discontinued'].includes(supplyStatus)) {
    throw createCodedError('invalid_supply_status', 400);
  }

  const cleanIds = Array.from(
    new Set(
      groupIds
        .map((id) => String(id || '').trim())
        .filter((id) => id && !id.startsWith('ungrouped:')),
    ),
  );
  if (!cleanIds.length) {
    return { updatedCount: 0 };
  }

  const cleanNote = note === null || note === undefined ? null : String(note).trim().slice(0, 200) || null;
  const placeholders = cleanIds.map(() => '?').join(',');

  const tx = database.transaction(() => {
    const res = database
      .prepare(
        `UPDATE category_groups
         SET supply_status = ?,
             supply_status_note = COALESCE(?, supply_status_note),
             supply_status_updated_at = DATETIME('now'),
             updatedAt = DATETIME('now')
         WHERE id IN (${placeholders})`,
      )
      .run(supplyStatus, cleanNote, ...cleanIds);
    return res.changes;
  });

  const updatedCount = tx();
  return { updatedCount };
}
