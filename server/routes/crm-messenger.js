/**
 * REST API встроенного Telegram-клиента CRM (/api/admin/crm/messenger/*).
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { db } from '../db.js';
import { authMiddleware } from '../auth.js';
import { getCustomerCashbackSummary } from '../utils/cashback-service.js';
import {
  createBlock,
  getActiveBlockForCustomerId,
  getPendingBanForUsername,
  unblockCustomerBlock,
} from '../utils/customer-blocks.js';
import { getDiscountBlockStatus } from '../utils/customer-discount-block.js';
import { getCardCustomerSnapshot } from '../utils/card-payment-service.js';
import { pickupBarcode } from '../utils/pickup-barcode.js';
import { renderBarcodePhoto } from '../utils/barcode-image.js';
import {
  broadcastMessengerEvent,
  consumeMessengerSseTicket,
  getPresenceSnapshot,
  issueMessengerSseTicket,
  subscribeMessengerSse,
  updateStaffPresence,
} from '../utils/crm-messenger-hub.js';

export const crmMessengerRouter = express.Router();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const MEDIA_ROOT = process.env.MESSENGER_MEDIA_DIR
  ? path.resolve(process.env.MESSENGER_MEDIA_DIR)
  : path.join(
      path.dirname(path.resolve(process.env.DATABASE_FILE || path.resolve(__dirname, '../data/navalivay.db'))),
      'messenger-media',
    );

const USERBOT_BASE = `http://127.0.0.1:${process.env.USERBOT_HTTP_PORT || 8083}`;
const SHARED_SECRET = (process.env.USERBOT_SECRET || '').trim();

async function callUserbot(endpoint, { method = 'GET', body = null, timeoutMs = 25_000 } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (SHARED_SECRET) headers['X-Userbot-Secret'] = SHARED_SECRET;
  const resp = await fetch(`${USERBOT_BASE}${endpoint}`, {
    method,
    headers,
    body: body != null ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(timeoutMs),
  });
  const data = await resp.json().catch(() => ({ ok: false, error: `http_${resp.status}` }));
  if (!resp.ok) {
    const err = new Error(data?.error || `userbot_http_${resp.status}`);
    err.status = resp.status;
    err.payload = data;
    throw err;
  }
  return data;
}

export function interpolateCrmTemplate(body, context = {}) {
  const name = context.customerName || 'клиент';
  const orderNumber = context.activeOrderNumber ? `#${context.activeOrderNumber}` : '';
  const orderAmount = context.activeOrderAmount != null ? `${context.activeOrderAmount} BYN` : '';
  const balance = context.cashbackBalanceByn != null
    ? Number(context.cashbackBalanceByn).toFixed(2).replace(/\.00$/, '')
    : '0';
  return String(body || '')
    .replace(/\{имя\}/gi, name)
    .replace(/\{заказ\}/gi, orderNumber)
    .replace(/\{сумма_заказа\}/gi, orderAmount)
    .replace(/\{баланс\}/gi, balance);
}

function safeEqualSecret(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const ab = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  if (ab.length !== bb.length) return false;
  return crypto.timingSafeEqual(ab, bb);
}

// ---------------------------------------------------------------------------
// 1. Внутренний webhook от userbot-процесса → ретрансляция в SSE
// ---------------------------------------------------------------------------
crmMessengerRouter.post('/api/internal/messenger-event', express.json({ limit: '1mb' }), (req, res) => {
  if (SHARED_SECRET) {
    const got = req.header('X-Userbot-Secret') || '';
    if (!safeEqualSecret(got, SHARED_SECRET)) {
      return res.status(401).json({ ok: false, error: 'unauthorized' });
    }
  } else {
    const ip = String(req.socket?.remoteAddress || req.ip || '');
    const isLoopback = ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
    if (!isLoopback) {
      return res.status(403).json({ ok: false, error: 'loopback_only' });
    }
  }
  const { event, payload } = req.body || {};
  if (event) {
    broadcastMessengerEvent(String(event), payload || {});
  }
  return res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// 2. SSE-поток и Presence сотрудников
// ---------------------------------------------------------------------------
crmMessengerRouter.post('/api/admin/crm/messenger/events/ticket', authMiddleware, (req, res) => {
  const ticket = issueMessengerSseTicket(req.staff || null);
  res.json({ ticket });
});

crmMessengerRouter.get('/api/admin/crm/messenger/events', (req, res) => {
  const ticket = String(req.query.ticket || '').trim();
  const valid = consumeMessengerSseTicket(ticket);
  if (!valid) {
    return res.status(401).json({ error: 'invalid_sse_ticket' });
  }
  subscribeMessengerSse(req, res);
});

crmMessengerRouter.post('/api/admin/crm/messenger/presence', authMiddleware, (req, res) => {
  const { account_id, peer_id, typing = false, leave = false, staff_key, staff_name, staff_color } = req.body || {};
  const staffKey = String(
    req.staff?.employeeId || staff_key || req.user?.id || 'admin',
  );
  const name = String(
    req.staff?.name || staff_name || 'Администратор',
  );
  const color = String(req.staff?.color || staff_color || '#185dff');
  const viewers = updateStaffPresence({
    accountId: account_id ? String(account_id) : null,
    peerId: peer_id ? String(peer_id) : null,
    staffKey,
    name,
    color,
    typing: Boolean(typing),
    leave: Boolean(leave),
  });
  res.json({ ok: true, viewers });
});

// ---------------------------------------------------------------------------
// 3. Управление Telegram-аккаунтами и QR / Phone / 2FA авторизация
// ---------------------------------------------------------------------------
crmMessengerRouter.get('/api/admin/crm/messenger/accounts', authMiddleware, async (_req, res) => {
  try {
    const data = await callUserbot('/messenger/accounts', { timeoutMs: 5000 });
    return res.json(data);
  } catch {
    // Fallback из SQLite, если userbot временно недоступен
    const rows = db.prepare(`
      SELECT id, label, telegram_user_id, username, first_name, last_name, phone,
             status, last_error, is_default,
             COALESCE((SELECT SUM(unread_count) FROM tg_dialogs d WHERE d.account_id = tg_accounts.id AND d.is_archived = 0), 0) AS unread_total
      FROM tg_accounts WHERE is_active = 1
      ORDER BY is_default DESC, sort_order ASC
    `).all();
    return res.json({
      ok: true,
      userbot_offline: true,
      accounts: rows.map((r) => ({ ...r, connected: false, is_default: Number(r.is_default) === 1 })),
    });
  }
});

crmMessengerRouter.post('/api/admin/crm/messenger/accounts/auth/qr/start', authMiddleware, async (req, res) => {
  try {
    const data = await callUserbot('/messenger/auth/qr/start', { method: 'POST', body: req.body || {} });
    res.json(data);
  } catch (err) {
    res.status(err.status || 500).json({ ok: false, error: err.message });
  }
});

crmMessengerRouter.get('/api/admin/crm/messenger/accounts/auth/qr/:authId', authMiddleware, async (req, res) => {
  try {
    const data = await callUserbot(`/messenger/auth/qr/${encodeURIComponent(req.params.authId)}`);
    res.json(data);
  } catch (err) {
    res.status(err.status || 500).json({ ok: false, error: err.message });
  }
});

crmMessengerRouter.post('/api/admin/crm/messenger/accounts/auth/phone/start', authMiddleware, async (req, res) => {
  try {
    const data = await callUserbot('/messenger/auth/phone/start', { method: 'POST', body: req.body || {} });
    res.json(data);
  } catch (err) {
    res.status(err.status || 500).json({ ok: false, error: err.message });
  }
});

crmMessengerRouter.post('/api/admin/crm/messenger/accounts/auth/phone/verify', authMiddleware, async (req, res) => {
  try {
    const data = await callUserbot('/messenger/auth/phone/verify', { method: 'POST', body: req.body || {} });
    res.json(data);
  } catch (err) {
    res.status(err.status || 500).json({ ok: false, error: err.message });
  }
});

crmMessengerRouter.post('/api/admin/crm/messenger/accounts/auth/2fa', authMiddleware, async (req, res) => {
  try {
    const data = await callUserbot('/messenger/auth/2fa', { method: 'POST', body: req.body || {} });
    res.json(data);
  } catch (err) {
    res.status(err.status || 500).json({ ok: false, error: err.message });
  }
});

crmMessengerRouter.post('/api/admin/crm/messenger/accounts/:id/reconnect', authMiddleware, async (req, res) => {
  try {
    const data = await callUserbot(`/messenger/accounts/${encodeURIComponent(req.params.id)}/reconnect`, { method: 'POST' });
    res.json(data);
  } catch (err) {
    res.status(err.status || 500).json({ ok: false, error: err.message });
  }
});

crmMessengerRouter.patch('/api/admin/crm/messenger/accounts/:id', authMiddleware, async (req, res) => {
  try {
    const data = await callUserbot(`/messenger/accounts/${encodeURIComponent(req.params.id)}`, { method: 'PATCH', body: req.body || {} });
    res.json(data);
  } catch (err) {
    res.status(err.status || 500).json({ ok: false, error: err.message });
  }
});

crmMessengerRouter.delete('/api/admin/crm/messenger/accounts/:id', authMiddleware, async (req, res) => {
  try {
    const data = await callUserbot(`/messenger/accounts/${encodeURIComponent(req.params.id)}`, { method: 'DELETE' });
    res.json(data);
  } catch (err) {
    res.status(err.status || 500).json({ ok: false, error: err.message });
  }
});

// ---------------------------------------------------------------------------
// 4. Диалоги, папки, умные фильтры CRM, пагинация по 30, привязка клиента
// ---------------------------------------------------------------------------
function enrichDialogRows(accountId, rows) {
  if (!Array.isArray(rows) || !rows.length) return [];

  const customerIds = [...new Set(
    rows.map((r) => r.customer_id || r.matched_customer_id).filter(Boolean).map(String),
  )];
  const activeOrdersByCustomer = new Map();
  if (customerIds.length) {
    const ph = customerIds.map(() => '?').join(',');
    const activeOrderRows = db.prepare(`
      SELECT customer_id, order_number, delivery_type
      FROM orders
      WHERE status IN ('new', 'in_progress', 'completed')
        AND customer_id IN (${ph})
      ORDER BY created_at DESC
    `).all(...customerIds);
    for (const o of activeOrderRows) {
      const key = String(o.customer_id);
      let stat = activeOrdersByCustomer.get(key);
      if (!stat) {
        stat = { count: 0, deliveryCount: 0, latestOrderNumber: o.order_number || null };
        activeOrdersByCustomer.set(key, stat);
      }
      stat.count += 1;
      if (o.delivery_type === 'delivery') stat.deliveryCount += 1;
    }
  }

  const peerIds = [...new Set(rows.map((r) => String(r.peer_id)))];
  const tagsByPeer = new Map();
  if (peerIds.length) {
    const ph = peerIds.map(() => '?').join(',');
    const tagRows = db.prepare(`
      SELECT dt.peer_id, t.id, t.name, t.color
      FROM tg_dialog_tags dt
      JOIN tg_chat_tags t ON t.id = dt.tag_id
      WHERE dt.account_id = ? AND dt.peer_id IN (${ph})
      ORDER BY t.sort_order ASC
    `).all(accountId, ...peerIds);
    for (const tr of tagRows) {
      const list = tagsByPeer.get(tr.peer_id) || [];
      list.push({ id: tr.id, name: tr.name, color: tr.color });
      tagsByPeer.set(tr.peer_id, list);
    }
  }

  return rows.map((r) => {
    const folders = (() => {
      try { return JSON.parse(r.folder_ids_json || '[]'); } catch { return []; }
    })();
    const tags = tagsByPeer.get(r.peer_id) || [];
    const customerId = r.customer_id || r.matched_customer_id || null;
    const activeStat = customerId ? activeOrdersByCustomer.get(String(customerId)) : null;
    const hasPhoto = r.has_photo === null || r.has_photo === undefined
      ? true
      : Number(r.has_photo) === 1;
    return {
      account_id: r.account_id,
      peer_id: r.peer_id,
      customer_id: customerId,
      title: r.title || r.customer_first_name || (r.username ? `@${r.username}` : `ID ${r.peer_id}`),
      username: r.username || r.customer_username || null,
      has_avatar: Boolean(r.avatar_path),
      has_photo: hasPhoto,
      unread_count: Number(r.unread_count || 0),
      is_pinned: Number(r.is_pinned) === 1,
      is_archived: Number(r.is_archived) === 1,
      is_muted: Number(r.is_muted) === 1,
      is_tg_blocked: Number(r.is_tg_blocked) === 1,
      pinned_msg_id: r.pinned_msg_id ? Number(r.pinned_msg_id) : null,
      pinned_msg_text: r.pinned_msg_text || null,
      folder_ids: folders,
      last_message_id: r.last_message_id,
      last_message_text: r.last_message_text || '',
      last_message_media_type: r.last_message_media_type || null,
      last_message_out: Number(r.last_message_out) === 1,
      last_message_at: r.last_message_at,
      last_read_inbox_max_id: Number(r.last_read_inbox_max_id || 0),
      last_read_outbox_max_id: Number(r.last_read_outbox_max_id || 0),
      online_status: r.online_status || 'offline',
      last_seen_at: r.last_seen_at || null,
      active_orders_count: activeStat ? activeStat.count : 0,
      active_delivery_count: activeStat ? activeStat.deliveryCount : 0,
      active_order_number: activeStat ? activeStat.latestOrderNumber : null,
      customer_total_orders: Number(r.customer_total_orders || 0),
      tags,
      viewers: getPresenceSnapshot(r.account_id, r.peer_id),
    };
  });
}

crmMessengerRouter.get('/api/admin/crm/messenger/dialogs', authMiddleware, (req, res) => {
  try {
    const accountId = String(req.query.accountId || '').trim();
    const filter = String(req.query.filter || 'all').trim();
    const folderId = req.query.folderId ? Number(req.query.folderId) : null;
    const tagId = String(req.query.tagId || '').trim();
    const search = String(req.query.search || '').trim().toLowerCase();
    const limit = Math.min(Math.max(1, Number(req.query.limit || 30)), 100);
    const offset = Math.max(0, Number(req.query.offset || 0));

    if (!accountId) {
      return res.json({
        ok: true,
        dialogs: [],
        total: 0,
        limit,
        offset,
        has_more: false,
        folders: [],
        total_unread: 0,
        archived_count: 0,
      });
    }

    const where = ['d.account_id = ?'];
    const params = [accountId];

    if (filter === 'archived') {
      where.push('d.is_archived = 1');
    } else {
      where.push('d.is_archived = 0');
      if (filter === 'unread') {
        where.push('d.unread_count > 0');
      } else if (filter === 'waiting_reply') {
        where.push('d.last_message_out = 0 AND d.last_message_id IS NOT NULL');
      } else if (filter === 'active_order') {
        where.push(`EXISTS (
          SELECT 1 FROM orders o
          WHERE o.status IN ('new', 'in_progress', 'completed')
            AND o.customer_id = COALESCE(d.customer_id, c.id)
        )`);
      } else if (filter === 'delivery') {
        where.push(`EXISTS (
          SELECT 1 FROM orders o
          WHERE o.status IN ('new', 'in_progress', 'completed')
            AND o.delivery_type = 'delivery'
            AND o.customer_id = COALESCE(d.customer_id, c.id)
        )`);
      }
    }

    if (tagId) {
      where.push(`EXISTS (
        SELECT 1 FROM tg_dialog_tags dt
        WHERE dt.account_id = d.account_id AND dt.peer_id = d.peer_id AND dt.tag_id = ?
      )`);
      params.push(tagId);
    }

    const baseJoin = `
      FROM tg_dialogs d
      LEFT JOIN customers c ON (
        (d.customer_id IS NOT NULL AND c.id = d.customer_id)
        OR (d.customer_id IS NULL AND c.telegram_id = d.peer_id AND c.deleted_at IS NULL)
      )
    `;

    let pageRows = [];
    let total = 0;

    if (!search && folderId == null) {
      const whereSql = where.join(' AND ');
      total = Number(
        db.prepare(`SELECT COUNT(*) AS cnt ${baseJoin} WHERE ${whereSql}`).get(...params)?.cnt || 0,
      );
      pageRows = db.prepare(`
        SELECT
          d.*,
          c.id AS matched_customer_id,
          c.first_name AS customer_first_name,
          c.last_name AS customer_last_name,
          c.telegram_username AS customer_username,
          c.total_orders AS customer_total_orders
        ${baseJoin}
        WHERE ${whereSql}
        ORDER BY d.is_pinned DESC, d.last_message_at DESC
        LIMIT ? OFFSET ?
      `).all(...params, limit, offset);
    } else {
      // При поиске (поддержка кириллицы без учёта регистра + номер активного заказа) или фильтре папки
      const whereSql = where.join(' AND ');
      const candidates = db.prepare(`
        SELECT
          d.*,
          c.id AS matched_customer_id,
          c.first_name AS customer_first_name,
          c.last_name AS customer_last_name,
          c.telegram_username AS customer_username,
          c.phone AS customer_phone,
          c.total_orders AS customer_total_orders
        ${baseJoin}
        WHERE ${whereSql}
        ORDER BY d.is_pinned DESC, d.last_message_at DESC
      `).all(...params);

      let orderNumbersByCustomer = null;
      if (search && /#?\d/.test(search)) {
        const orderRows = db.prepare(`
          SELECT customer_id, order_number
          FROM orders
          WHERE status IN ('new', 'in_progress', 'completed') AND customer_id IS NOT NULL
        `).all();
        orderNumbersByCustomer = new Map();
        for (const o of orderRows) {
          const key = String(o.customer_id);
          const list = orderNumbersByCustomer.get(key) || [];
          list.push(`#${o.order_number}`);
          orderNumbersByCustomer.set(key, list);
        }
      }

      const filtered = candidates.filter((r) => {
        if (folderId != null) {
          let fids = [];
          try { fids = JSON.parse(r.folder_ids_json || '[]'); } catch { fids = []; }
          if (!fids.includes(folderId)) return false;
        }
        if (search) {
          const cid = r.customer_id || r.matched_customer_id || null;
          const orderNums = cid && orderNumbersByCustomer ? (orderNumbersByCustomer.get(String(cid)) || []) : [];
          const hay = [
            r.title || '',
            r.customer_first_name || '',
            r.customer_last_name || '',
            r.username ? `@${r.username}` : '',
            r.customer_username ? `@${r.customer_username}` : '',
            r.phone || '',
            r.customer_phone || '',
            r.peer_id || '',
            r.last_message_text || '',
            ...orderNums,
          ].join(' ').toLowerCase();
          if (!hay.includes(search)) return false;
        }
        return true;
      });
      total = filtered.length;
      pageRows = filtered.slice(offset, offset + limit);
    }

    const dialogs = enrichDialogRows(accountId, pageRows);

    const folders = db
      .prepare(`SELECT folder_id, title, emoticon FROM tg_folders WHERE account_id = ? ORDER BY sort_order ASC`)
      .all(accountId);

    const totalUnread = Number(
      db.prepare(`SELECT COALESCE(SUM(unread_count), 0) AS cnt FROM tg_dialogs WHERE account_id = ? AND is_archived = 0`)
        .get(accountId)?.cnt || 0,
    );
    const archivedCount = Number(
      db.prepare(`SELECT COUNT(*) AS cnt FROM tg_dialogs WHERE account_id = ? AND is_archived = 1`)
        .get(accountId)?.cnt || 0,
    );

    res.json({
      ok: true,
      dialogs,
      total,
      limit,
      offset,
      has_more: offset + dialogs.length < total,
      folders,
      total_unread: totalUnread,
      archived_count: archivedCount,
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

crmMessengerRouter.get('/api/admin/crm/messenger/dialogs/lookup', authMiddleware, (req, res) => {
  try {
    const accountId = String(req.query.accountId || '').trim();
    const peerId = String(req.query.peerId || req.query.telegramId || '').trim();
    const customerId = String(req.query.customerId || '').trim();
    const username = String(req.query.username || '').trim().replace(/^@/, '');

    if (!accountId || (!peerId && !customerId && !username)) {
      return res.json({ ok: true, dialog: null });
    }

    const conds = [];
    const params = [accountId];
    if (peerId) {
      conds.push('d.peer_id = ?');
      params.push(peerId);
    }
    if (customerId) {
      conds.push('(d.customer_id = ? OR c.id = ?)');
      params.push(customerId, customerId);
    }
    if (username) {
      conds.push('(LOWER(d.username) = LOWER(?) OR LOWER(c.telegram_username) = LOWER(?))');
      params.push(username, username);
    }

    const row = db.prepare(`
      SELECT
        d.*,
        c.id AS matched_customer_id,
        c.first_name AS customer_first_name,
        c.last_name AS customer_last_name,
        c.telegram_username AS customer_username,
        c.total_orders AS customer_total_orders
      FROM tg_dialogs d
      LEFT JOIN customers c ON (
        (d.customer_id IS NOT NULL AND c.id = d.customer_id)
        OR (d.customer_id IS NULL AND c.telegram_id = d.peer_id AND c.deleted_at IS NULL)
      )
      WHERE d.account_id = ? AND (${conds.join(' OR ')})
      ORDER BY d.last_message_at DESC
      LIMIT 1
    `).get(...params);

    if (!row) {
      return res.json({ ok: true, dialog: null });
    }
    const [dialog] = enrichDialogRows(accountId, [row]);
    return res.json({ ok: true, dialog: dialog || null });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

crmMessengerRouter.post('/api/admin/crm/messenger/dialogs/sync', authMiddleware, async (req, res) => {
  try {
    const data = await callUserbot('/messenger/dialogs/sync', { method: 'POST', body: req.body || {}, timeoutMs: 45_000 });
    res.json(data);
  } catch (err) {
    res.status(err.status || 500).json({ ok: false, error: err.message });
  }
});

crmMessengerRouter.post('/api/admin/crm/messenger/dialogs/sync-more', authMiddleware, async (req, res) => {
  try {
    const data = await callUserbot('/messenger/dialogs/sync-more', { method: 'POST', body: req.body || {}, timeoutMs: 30_000 });
    res.json(data);
  } catch (err) {
    res.status(err.status || 500).json({ ok: false, error: err.message });
  }
});

crmMessengerRouter.post('/api/admin/crm/messenger/dialogs/:accountId/:peerId/pin', authMiddleware, async (req, res) => {
  try {
    const data = await callUserbot('/messenger/dialogs/pin', {
      method: 'POST',
      body: { account_id: req.params.accountId, peer_id: req.params.peerId, pinned: Boolean(req.body?.pinned) },
    });
    res.json(data);
  } catch (err) {
    res.status(err.status || 500).json({ ok: false, error: err.message });
  }
});

crmMessengerRouter.post('/api/admin/crm/messenger/dialogs/:accountId/:peerId/archive', authMiddleware, async (req, res) => {
  try {
    const data = await callUserbot('/messenger/dialogs/archive', {
      method: 'POST',
      body: { account_id: req.params.accountId, peer_id: req.params.peerId, archived: Boolean(req.body?.archived) },
    });
    res.json(data);
  } catch (err) {
    res.status(err.status || 500).json({ ok: false, error: err.message });
  }
});

crmMessengerRouter.post('/api/admin/crm/messenger/dialogs/:accountId/:peerId/read', authMiddleware, async (req, res) => {
  try {
    const data = await callUserbot('/messenger/dialogs/read', {
      method: 'POST',
      body: { account_id: req.params.accountId, peer_id: req.params.peerId, max_id: Number(req.body?.max_id || 0) },
    });
    res.json(data);
  } catch (err) {
    res.status(err.status || 500).json({ ok: false, error: err.message });
  }
});

crmMessengerRouter.post('/api/admin/crm/messenger/dialogs/:accountId/:peerId/link-customer', authMiddleware, (req, res) => {
  const customerId = String(req.body?.customer_id || '').trim();
  if (!customerId) return res.status(400).json({ ok: false, error: 'customer_id_required' });
  const customer = db.prepare(`SELECT id FROM customers WHERE id = ? AND deleted_at IS NULL`).get(customerId);
  if (!customer) return res.status(404).json({ ok: false, error: 'customer_not_found' });
  db.prepare(`UPDATE tg_dialogs SET customer_id = ?, updated_at = DATETIME('now') WHERE account_id = ? AND peer_id = ?`)
    .run(customer.id, req.params.accountId, req.params.peerId);
  res.json({ ok: true, customer_id: customer.id });
});

crmMessengerRouter.post('/api/admin/crm/messenger/dialogs/:accountId/:peerId/create-customer', authMiddleware, (req, res) => {
  const { accountId, peerId } = req.params;
  const dialog = db.prepare(`SELECT * FROM tg_dialogs WHERE account_id = ? AND peer_id = ?`).get(accountId, peerId);
  const existing = db.prepare(`SELECT id FROM customers WHERE telegram_id = ? AND deleted_at IS NULL`).get(peerId);
  if (existing) {
    db.prepare(`UPDATE tg_dialogs SET customer_id = ? WHERE account_id = ? AND peer_id = ?`).run(existing.id, accountId, peerId);
    return res.json({ ok: true, customer_id: existing.id, existed: true });
  }
  const id = `cust_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const firstName = String(req.body?.first_name || dialog?.title || `Клиент ${peerId}`).trim();
  const username = dialog?.username || req.body?.username || null;
  db.prepare(`
    INSERT INTO customers (id, telegram_id, telegram_username, first_name, created_at, updated_at)
    VALUES (?, ?, ?, ?, DATETIME('now'), DATETIME('now'))
  `).run(id, peerId, username, firstName);
  db.prepare(`UPDATE tg_dialogs SET customer_id = ?, updated_at = DATETIME('now') WHERE account_id = ? AND peer_id = ?`)
    .run(id, accountId, peerId);
  res.json({ ok: true, customer_id: id, existed: false });
});

// ---------------------------------------------------------------------------
// 5. Сообщения, история, поиск, медиа, отправка, правка, удаление, реакции
// ---------------------------------------------------------------------------
crmMessengerRouter.get('/api/admin/crm/messenger/messages/:accountId/:peerId', authMiddleware, async (req, res) => {
  try {
    const { accountId, peerId } = req.params;
    const beforeId = Number(req.query.beforeId || 0);
    const limit = Math.min(Math.max(1, Number(req.query.limit || 40)), 100);
    const sync = req.query.sync === '1';
    const search = String(req.query.search || '').trim();

    if (search) {
      try {
        const remote = await callUserbot('/messenger/messages/search', {
          method: 'POST',
          body: { account_id: accountId, peer_id: peerId, q: search, limit: 30 },
        });
        return res.json({ ok: true, messages: remote.messages || [], has_more: false });
      } catch {
        const local = db.prepare(`
          SELECT * FROM tg_messages
          WHERE account_id = ? AND peer_id = ? AND is_deleted = 0 AND LOWER(COALESCE(text, '')) LIKE ?
          ORDER BY telegram_msg_id DESC LIMIT 40
        `).all(accountId, peerId, `%${search.toLowerCase()}%`);
        return res.json({ ok: true, messages: local.map(formatMessageRow).reverse(), has_more: false });
      }
    }

    let remoteHasMore = true;
    if (sync) {
      try {
        const r = await callUserbot('/messenger/messages/history', {
          method: 'POST',
          body: { account_id: accountId, peer_id: peerId, offset_id: beforeId, limit },
        });
        remoteHasMore = Boolean(r.has_more);
      } catch {
        /* fallback на кэш SQLite */
      }
    }

    const rows = beforeId > 0
      ? db.prepare(`
          SELECT * FROM tg_messages
          WHERE account_id = ? AND peer_id = ? AND is_deleted = 0 AND telegram_msg_id < ?
          ORDER BY telegram_msg_id DESC LIMIT ?
        `).all(accountId, peerId, beforeId, limit)
      : db.prepare(`
          SELECT * FROM tg_messages
          WHERE account_id = ? AND peer_id = ? AND is_deleted = 0
          ORDER BY telegram_msg_id DESC LIMIT ?
        `).all(accountId, peerId, limit);

    res.json({
      ok: true,
      messages: rows.map(formatMessageRow).reverse(),
      has_more: rows.length >= limit || (sync && remoteHasMore),
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

function formatMessageRow(r) {
  return {
    id: r.id,
    account_id: r.account_id,
    peer_id: r.peer_id,
    telegram_msg_id: r.telegram_msg_id,
    direction: r.direction,
    sender_id: r.sender_id,
    text: r.text || '',
    entities: (() => { try { return r.entities_json ? JSON.parse(r.entities_json) : []; } catch { return []; } })(),
    reply_to_msg_id: r.reply_to_msg_id || null,
    media_type: r.media_type || null,
    media_meta: (() => { try { return r.media_meta_json ? JSON.parse(r.media_meta_json) : null; } catch { return null; } })(),
    reactions: (() => { try { return r.reactions_json ? JSON.parse(r.reactions_json) : []; } catch { return []; } })(),
    is_edited: Number(r.is_edited) === 1,
    is_deleted: Number(r.is_deleted) === 1,
    sent_by_employee_id: r.sent_by_employee_id || null,
    created_at: r.created_at,
  };
}

crmMessengerRouter.post('/api/admin/crm/messenger/messages/:accountId/:peerId/send', authMiddleware, async (req, res) => {
  try {
    const data = await callUserbot('/messenger/messages/send', {
      method: 'POST',
      body: {
        account_id: req.params.accountId,
        peer_id: req.params.peerId,
        text: req.body?.text,
        reply_to_msg_id: req.body?.reply_to_msg_id,
        parse_mode: req.body?.parse_mode || 'plain',
        employee_id: req.staff?.employeeId || null,
      },
    });
    res.json(data);
  } catch (err) {
    res.status(err.status || 500).json({ ok: false, error: err.message });
  }
});

crmMessengerRouter.post('/api/admin/crm/messenger/messages/:accountId/:peerId/photo', authMiddleware, express.json({ limit: '30mb' }), async (req, res) => {
  try {
    const data = await callUserbot('/messenger/messages/photo', {
      method: 'POST',
      body: {
        account_id: req.params.accountId,
        peer_id: req.params.peerId,
        image_base64: req.body?.image_base64,
        filename: req.body?.filename || 'photo.jpg',
        caption: req.body?.caption || '',
        reply_to_msg_id: req.body?.reply_to_msg_id,
        employee_id: req.staff?.employeeId || null,
      },
      timeoutMs: 60_000,
    });
    res.json(data);
  } catch (err) {
    res.status(err.status || 500).json({ ok: false, error: err.message });
  }
});

crmMessengerRouter.post('/api/admin/crm/messenger/messages/:accountId/:peerId/file', authMiddleware, express.json({ limit: '30mb' }), async (req, res) => {
  try {
    const data = await callUserbot('/messenger/messages/file', {
      method: 'POST',
      body: {
        account_id: req.params.accountId,
        peer_id: req.params.peerId,
        file_base64: req.body?.file_base64,
        filename: req.body?.filename || 'file.bin',
        mime_type: req.body?.mime_type || '',
        caption: req.body?.caption || '',
        reply_to_msg_id: req.body?.reply_to_msg_id,
        force_document: Boolean(req.body?.force_document),
        employee_id: req.staff?.employeeId || null,
      },
      timeoutMs: 60_000,
    });
    res.json(data);
  } catch (err) {
    res.status(err.status || 500).json({ ok: false, error: err.message });
  }
});

crmMessengerRouter.post('/api/admin/crm/messenger/messages/:accountId/:peerId/voice', authMiddleware, express.json({ limit: '30mb' }), async (req, res) => {
  try {
    const data = await callUserbot('/messenger/messages/voice', {
      method: 'POST',
      body: {
        account_id: req.params.accountId,
        peer_id: req.params.peerId,
        audio_base64: req.body?.audio_base64,
        duration: req.body?.duration || 1,
        reply_to_msg_id: req.body?.reply_to_msg_id,
        employee_id: req.staff?.employeeId || null,
      },
      timeoutMs: 60_000,
    });
    res.json(data);
  } catch (err) {
    res.status(err.status || 500).json({ ok: false, error: err.message });
  }
});

crmMessengerRouter.post('/api/admin/crm/messenger/messages/:accountId/:peerId/document', authMiddleware, async (req, res) => {
  try {
    const data = await callUserbot('/messenger/messages/document-send', {
      method: 'POST',
      body: {
        account_id: req.params.accountId,
        peer_id: req.params.peerId,
        document_id: req.body?.document_id,
        access_hash: req.body?.access_hash,
        file_reference_b64: req.body?.file_reference_b64,
        reply_to_msg_id: req.body?.reply_to_msg_id,
        employee_id: req.staff?.employeeId || null,
      },
      timeoutMs: 60_000,
    });
    res.json(data);
  } catch (err) {
    res.status(err.status || 500).json({ ok: false, error: err.message });
  }
});

crmMessengerRouter.post('/api/admin/crm/messenger/messages/:accountId/:peerId/forward', authMiddleware, async (req, res) => {
  try {
    const data = await callUserbot('/messenger/messages/forward', {
      method: 'POST',
      body: {
        account_id: req.params.accountId,
        from_peer_id: req.params.peerId,
        to_peer_id: req.body?.to_peer_id,
        msg_ids: req.body?.msg_ids,
      },
    });
    res.json(data);
  } catch (err) {
    res.status(err.status || 500).json({ ok: false, error: err.message });
  }
});

crmMessengerRouter.patch('/api/admin/crm/messenger/messages/:accountId/:peerId/:msgId', authMiddleware, async (req, res) => {
  try {
    const data = await callUserbot('/messenger/messages/edit', {
      method: 'POST',
      body: {
        account_id: req.params.accountId,
        peer_id: req.params.peerId,
        msg_id: Number(req.params.msgId),
        text: req.body?.text,
      },
    });
    res.json(data);
  } catch (err) {
    res.status(err.status || 500).json({ ok: false, error: err.message });
  }
});

crmMessengerRouter.post('/api/admin/crm/messenger/messages/:accountId/:peerId/:msgId/pin', authMiddleware, async (req, res) => {
  try {
    const data = await callUserbot('/messenger/messages/pin', {
      method: 'POST',
      body: {
        account_id: req.params.accountId,
        peer_id: req.params.peerId,
        msg_id: Number(req.params.msgId),
        unpin: Boolean(req.body?.unpin),
      },
    });
    res.json(data);
  } catch (err) {
    res.status(err.status || 500).json({ ok: false, error: err.message });
  }
});

crmMessengerRouter.post('/api/admin/crm/messenger/messages/:accountId/:peerId/batch-delete', authMiddleware, async (req, res) => {
  try {
    const msgIds = Array.isArray(req.body?.msg_ids) ? req.body.msg_ids.map(Number).filter(Boolean) : [];
    if (!msgIds.length) return res.status(400).json({ ok: false, error: 'msg_ids_required' });
    const data = await callUserbot('/messenger/messages/delete', {
      method: 'POST',
      body: {
        account_id: req.params.accountId,
        peer_id: req.params.peerId,
        msg_ids: msgIds,
        revoke: req.body?.revoke !== false,
      },
    });
    res.json(data);
  } catch (err) {
    res.status(err.status || 500).json({ ok: false, error: err.message });
  }
});

crmMessengerRouter.delete('/api/admin/crm/messenger/messages/:accountId/:peerId/:msgId', authMiddleware, async (req, res) => {
  try {
    const data = await callUserbot('/messenger/messages/delete', {
      method: 'POST',
      body: {
        account_id: req.params.accountId,
        peer_id: req.params.peerId,
        msg_ids: [Number(req.params.msgId)],
        revoke: req.query.revoke !== '0',
      },
    });
    res.json(data);
  } catch (err) {
    res.status(err.status || 500).json({ ok: false, error: err.message });
  }
});

crmMessengerRouter.post('/api/admin/crm/messenger/messages/:accountId/:peerId/:msgId/react', authMiddleware, async (req, res) => {
  try {
    const data = await callUserbot('/messenger/messages/react', {
      method: 'POST',
      body: {
        account_id: req.params.accountId,
        peer_id: req.params.peerId,
        msg_id: Number(req.params.msgId),
        emoticon: req.body?.emoticon || '',
      },
    });
    res.json(data);
  } catch (err) {
    res.status(err.status || 500).json({ ok: false, error: err.message });
  }
});

crmMessengerRouter.post('/api/admin/crm/messenger/messages/:accountId/:peerId/typing', authMiddleware, async (req, res) => {
  try {
    const data = await callUserbot('/messenger/messages/typing', {
      method: 'POST',
      body: { account_id: req.params.accountId, peer_id: req.params.peerId, action: req.body?.action || 'typing' },
      timeoutMs: 3000,
    });
    res.json(data);
  } catch {
    res.json({ ok: false });
  }
});

// Позволяем передавать JWT через ?token= для <img>/<audio>/<video> тегов
function queryTokenToHeader(req, _res, next) {
  if (!req.headers.authorization && req.query?.token) {
    req.headers.authorization = `Bearer ${String(req.query.token)}`;
  }
  next();
}

// Медиа и аватарки (мгновенно отдаём с диска при cache-hit, без лишнего HTTP-вызова в userbot)
crmMessengerRouter.get('/api/admin/crm/messenger/media/:accountId/:peerId/:msgId', queryTokenToHeader, authMiddleware, async (req, res) => {
  try {
    const accountId = String(req.params.accountId || '').trim();
    const peerId = String(req.params.peerId || '').trim();
    const msgId = Number(req.params.msgId);
    const cached = db
      .prepare(`SELECT media_local_path FROM tg_messages WHERE account_id = ? AND peer_id = ? AND telegram_msg_id = ?`)
      .get(accountId, peerId, msgId);
    if (cached?.media_local_path && fs.existsSync(cached.media_local_path)) {
      res.setHeader('Cache-Control', 'private, max-age=604800, immutable');
      return res.sendFile(cached.media_local_path);
    }
    const data = await callUserbot('/messenger/media/download', {
      method: 'POST',
      body: { account_id: accountId, peer_id: peerId, msg_id: msgId },
      timeoutMs: 30_000,
    });
    if (!data?.file_path || !fs.existsSync(data.file_path)) {
      return res.status(404).end();
    }
    res.setHeader('Cache-Control', 'private, max-age=604800, immutable');
    return res.sendFile(data.file_path);
  } catch {
    return res.status(404).end();
  }
});

crmMessengerRouter.get('/api/admin/crm/messenger/avatar/:accountId/:peerId', queryTokenToHeader, authMiddleware, async (req, res) => {
  try {
    const accountId = String(req.params.accountId || '').replace(/[^0-9a-z_-]/gi, '');
    const peerId = String(req.params.peerId || '').replace(/[^0-9a-z_-]/gi, '');
    const directPath = path.join(MEDIA_ROOT, accountId, 'avatars', `${peerId}.jpg`);
    if (fs.existsSync(directPath)) {
      res.setHeader('Cache-Control', 'private, max-age=86400');
      return res.sendFile(directPath);
    }
    const dlgMeta = db
      .prepare(`SELECT has_photo FROM tg_dialogs WHERE account_id = ? AND peer_id = ?`)
      .get(req.params.accountId, req.params.peerId);
    if (dlgMeta && dlgMeta.has_photo === 0) {
      res.setHeader('Cache-Control', 'private, max-age=3600');
      return res.status(404).end();
    }
    const data = await callUserbot('/messenger/avatar/download', {
      method: 'POST',
      body: { account_id: req.params.accountId, peer_id: req.params.peerId },
      timeoutMs: 15_000,
    });
    if (!data?.file_path || !fs.existsSync(data.file_path)) {
      return res.status(404).end();
    }
    res.setHeader('Cache-Control', 'private, max-age=86400');
    return res.sendFile(data.file_path);
  } catch {
    return res.status(404).end();
  }
});

crmMessengerRouter.get('/api/admin/crm/messenger/doc-thumb/:accountId/:docId', queryTokenToHeader, authMiddleware, async (req, res) => {
  try {
    const accountId = String(req.params.accountId || '').replace(/[^0-9a-z_-]/gi, '');
    const safeId = String(req.params.docId || '').replace(/[^0-9]/g, '');
    const mime = String(req.query.mime || 'image/webp');
    const ext = mime === 'video/webm' ? 'webm' : mime === 'video/mp4' ? 'mp4' : 'webp';
    const directPath = path.join(MEDIA_ROOT, accountId, 'thumbs', `${safeId}.${ext}`);
    if (safeId && fs.existsSync(directPath)) {
      res.setHeader('Cache-Control', 'private, max-age=604800, immutable');
      return res.sendFile(directPath);
    }
    const data = await callUserbot('/messenger/doc-thumb/download', {
      method: 'POST',
      body: {
        account_id: req.params.accountId,
        document_id: req.params.docId,
        access_hash: String(req.query.accessHash || ''),
        file_reference_b64: String(req.query.fileRef || ''),
        mime_type: mime,
      },
      timeoutMs: 15_000,
    });
    if (!data?.file_path || !fs.existsSync(data.file_path)) {
      return res.status(404).end();
    }
    res.setHeader('Cache-Control', 'private, max-age=604800, immutable');
    return res.sendFile(data.file_path);
  } catch {
    return res.status(404).end();
  }
});

crmMessengerRouter.get('/api/admin/crm/messenger/custom-emoji-sets/:accountId', authMiddleware, async (req, res) => {
  try {
    const data = await callUserbot(`/messenger/custom-emoji/sets?account_id=${encodeURIComponent(req.params.accountId)}`, {
      timeoutMs: 20_000,
    });
    res.json(data);
  } catch {
    res.json({ ok: true, sets: [] });
  }
});

crmMessengerRouter.get('/api/admin/crm/messenger/custom-emoji/:accountId/:docId', queryTokenToHeader, authMiddleware, async (req, res) => {
  try {
    const accountId = String(req.params.accountId || '').replace(/[^0-9a-z_-]/gi, '');
    const safeId = String(req.params.docId || '').replace(/[^0-9]/g, '');
    if (safeId) {
      for (const ext of ['webp', 'webm']) {
        const directPath = path.join(MEDIA_ROOT, accountId, 'custom-emoji', `${safeId}.${ext}`);
        if (fs.existsSync(directPath)) {
          res.setHeader('Cache-Control', 'private, max-age=604800, immutable');
          return res.sendFile(directPath);
        }
      }
    }
    const data = await callUserbot('/messenger/custom-emoji/download', {
      method: 'POST',
      body: {
        account_id: req.params.accountId,
        document_id: req.params.docId,
      },
      timeoutMs: 15_000,
    });
    if (!data?.file_path || !fs.existsSync(data.file_path)) {
      return res.status(404).end();
    }
    res.setHeader('Cache-Control', 'private, max-age=604800, immutable');
    return res.sendFile(data.file_path);
  } catch {
    return res.status(404).end();
  }
});

// Стикеры и GIF
crmMessengerRouter.get('/api/admin/crm/messenger/stickers/:accountId', authMiddleware, async (req, res) => {
  try {
    const data = await callUserbot(`/messenger/stickers?account_id=${encodeURIComponent(req.params.accountId)}`);
    res.json(data);
  } catch {
    res.json({ ok: true, sets: [] });
  }
});

crmMessengerRouter.get('/api/admin/crm/messenger/gifs/:accountId', authMiddleware, async (req, res) => {
  try {
    const data = await callUserbot(`/messenger/gifs?account_id=${encodeURIComponent(req.params.accountId)}`);
    res.json(data);
  } catch {
    res.json({ ok: true, gifs: [] });
  }
});

// ---------------------------------------------------------------------------
// 6. Быстрые ответы (Telegram Business по запросу + CRM-шаблоны из SQLite) и теги чатов
// ---------------------------------------------------------------------------
crmMessengerRouter.get('/api/admin/crm/messenger/quick-replies/:accountId', authMiddleware, async (req, res) => {
  const crmTemplates = db
    .prepare(`SELECT * FROM tg_crm_quick_replies WHERE is_active = 1 ORDER BY sort_order ASC, created_at ASC`)
    .all();
  const refresh = req.query.refresh === '1';
  const includeBusiness = refresh || req.query.includeBusiness === '1';
  if (!includeBusiness) {
    return res.json({
      ok: true,
      telegram_business: [],
      crm_templates: crmTemplates,
      business_loaded: false,
    });
  }
  let telegramBusiness = [];
  try {
    const refreshQs = refresh ? '&refresh=1' : '';
    const data = await callUserbot(
      `/messenger/quick-replies?account_id=${encodeURIComponent(req.params.accountId)}${refreshQs}`,
    );
    telegramBusiness = data.items || [];
  } catch {
    telegramBusiness = [];
  }
  res.json({
    ok: true,
    telegram_business: telegramBusiness,
    crm_templates: crmTemplates,
    business_loaded: true,
  });
});

crmMessengerRouter.post('/api/admin/crm/messenger/messages/:accountId/:peerId/quick-reply', authMiddleware, async (req, res) => {
  try {
    const data = await callUserbot('/messenger/quick-replies/send', {
      method: 'POST',
      body: {
        account_id: req.params.accountId,
        peer_id: req.params.peerId,
        shortcut_id: req.body?.shortcut_id,
        shortcut_count: req.body?.shortcut_count || 1,
      },
    });
    res.json(data);
  } catch (err) {
    res.status(err.status || 500).json({ ok: false, error: err.message });
  }
});

crmMessengerRouter.post('/api/admin/crm/messenger/crm-quick-replies', authMiddleware, (req, res) => {
  const title = String(req.body?.title || '').trim();
  const body = String(req.body?.body || '').trim();
  const shortcut = String(req.body?.shortcut || '').trim().replace(/^\/+/, '') || null;
  const description = String(req.body?.description || '').trim();
  if (!title || !body) return res.status(400).json({ ok: false, error: 'title_and_body_required' });
  const id = `tpl_${crypto.randomBytes(5).toString('hex')}`;
  const sortOrder = (db.prepare(`SELECT COALESCE(MAX(sort_order), 0) AS m FROM tg_crm_quick_replies`).get()?.m || 0) + 1;
  db.prepare(`INSERT INTO tg_crm_quick_replies (id, title, shortcut, description, body, sort_order) VALUES (?, ?, ?, ?, ?, ?)`)
    .run(id, title, shortcut, description, body, sortOrder);
  const created = db.prepare(`SELECT * FROM tg_crm_quick_replies WHERE id = ?`).get(id);
  res.json({ ok: true, template: created });
});

crmMessengerRouter.patch('/api/admin/crm/messenger/crm-quick-replies/:id', authMiddleware, (req, res) => {
  const title = String(req.body?.title || '').trim();
  const body = String(req.body?.body || '').trim();
  const shortcut = String(req.body?.shortcut || '').trim().replace(/^\/+/, '') || null;
  const description = String(req.body?.description || '').trim();
  if (!title || !body) return res.status(400).json({ ok: false, error: 'title_and_body_required' });
  db.prepare(`UPDATE tg_crm_quick_replies SET title = ?, shortcut = ?, description = ?, body = ?, updated_at = DATETIME('now') WHERE id = ?`)
    .run(title, shortcut, description, body, req.params.id);
  const updated = db.prepare(`SELECT * FROM tg_crm_quick_replies WHERE id = ?`).get(req.params.id);
  res.json({ ok: true, template: updated });
});

crmMessengerRouter.delete('/api/admin/crm/messenger/crm-quick-replies/:id', authMiddleware, (req, res) => {
  db.prepare(`DELETE FROM tg_crm_quick_replies WHERE id = ?`).run(req.params.id);
  res.json({ ok: true });
});

// Теги чатов CRM
crmMessengerRouter.get('/api/admin/crm/messenger/tags', authMiddleware, (_req, res) => {
  const tags = db.prepare(`SELECT * FROM tg_chat_tags ORDER BY sort_order ASC, name ASC`).all();
  res.json({ ok: true, tags });
});

crmMessengerRouter.post('/api/admin/crm/messenger/tags', authMiddleware, (req, res) => {
  const name = String(req.body?.name || '').trim();
  const color = String(req.body?.color || '#185dff').trim();
  if (!name) return res.status(400).json({ ok: false, error: 'name_required' });
  const id = `tag_${crypto.randomBytes(4).toString('hex')}`;
  try {
    db.prepare(`INSERT INTO tg_chat_tags (id, name, color) VALUES (?, ?, ?)`).run(id, name, color);
    res.json({ ok: true, tag: db.prepare(`SELECT * FROM tg_chat_tags WHERE id = ?`).get(id) });
  } catch {
    res.status(409).json({ ok: false, error: 'tag_exists' });
  }
});

crmMessengerRouter.delete('/api/admin/crm/messenger/tags/:id', authMiddleware, (req, res) => {
  db.prepare(`DELETE FROM tg_dialog_tags WHERE tag_id = ?`).run(req.params.id);
  db.prepare(`DELETE FROM tg_chat_tags WHERE id = ?`).run(req.params.id);
  res.json({ ok: true });
});

crmMessengerRouter.put('/api/admin/crm/messenger/dialogs/:accountId/:peerId/tags', authMiddleware, (req, res) => {
  const { accountId, peerId } = req.params;
  const tagIds = Array.isArray(req.body?.tag_ids) ? req.body.tag_ids.map(String) : [];
  const tx = db.transaction(() => {
    db.prepare(`DELETE FROM tg_dialog_tags WHERE account_id = ? AND peer_id = ?`).run(accountId, peerId);
    const ins = db.prepare(`INSERT OR IGNORE INTO tg_dialog_tags (account_id, peer_id, tag_id) VALUES (?, ?, ?)`);
    for (const tid of tagIds) ins.run(accountId, peerId, tid);
  });
  tx();
  const tags = db.prepare(`
    SELECT t.id, t.name, t.color FROM tg_dialog_tags dt
    JOIN tg_chat_tags t ON t.id = dt.tag_id
    WHERE dt.account_id = ? AND dt.peer_id = ?
  `).all(accountId, peerId);
  res.json({ ok: true, tags });
});

// ---------------------------------------------------------------------------
// 7. Правая панель «Карточка клиента» — агрегированный контекст
// ---------------------------------------------------------------------------
crmMessengerRouter.get('/api/admin/crm/messenger/customer-context/:accountId/:peerId', authMiddleware, (req, res) => {
  try {
    const { accountId, peerId } = req.params;
    const dialog = db.prepare(`SELECT * FROM tg_dialogs WHERE account_id = ? AND peer_id = ?`).get(accountId, peerId);
    let customer = null;
    if (dialog?.customer_id) {
      customer = db.prepare(`SELECT * FROM customers WHERE id = ? AND deleted_at IS NULL`).get(dialog.customer_id);
    }
    if (!customer) {
      customer = db.prepare(`SELECT * FROM customers WHERE telegram_id = ? AND deleted_at IS NULL`).get(peerId);
    }

    const tags = db.prepare(`
      SELECT t.id, t.name, t.color FROM tg_dialog_tags dt
      JOIN tg_chat_tags t ON t.id = dt.tag_id
      WHERE dt.account_id = ? AND dt.peer_id = ?
    `).all(accountId, peerId);

    if (!customer) {
      const peerUsername = dialog?.username || '';
      let pendingBlock = null;
      try {
        if (peerUsername) pendingBlock = getPendingBanForUsername(peerUsername);
      } catch { pendingBlock = null; }

      let pendingInviteBan = null;
      try {
        if (peerUsername) {
          pendingInviteBan = db.prepare(`
            SELECT id, reason, created_at
            FROM pending_customer_invite_bans
            WHERE telegram_username = ? COLLATE NOCASE
            LIMIT 1
          `).get(peerUsername) || null;
        }
      } catch { pendingInviteBan = null; }

      return res.json({
        ok: true,
        matched: false,
        peer: {
          peer_id: peerId,
          title: dialog?.title || `ID ${peerId}`,
          username: dialog?.username || null,
          phone: dialog?.phone || null,
          is_tg_blocked: Number(dialog?.is_tg_blocked || 0) === 1,
        },
        active_block: pendingBlock || null,
        invite_ban: pendingInviteBan,
        is_tg_blocked: Number(dialog?.is_tg_blocked || 0) === 1,
        tags,
      });
    }

    const cashback = getCustomerCashbackSummary(customer.id);
    const activeBlock = getActiveBlockForCustomerId(customer.id)
      || (customer.telegram_username || dialog?.username
        ? getPendingBanForUsername(customer.telegram_username || dialog?.username || '')
        : null);
    const activeOrders = db.prepare(`
      SELECT id, order_number, status, delivery_type, delivery_address,
             COALESCE(final_amount, total_amount) AS final_amount,
             payment_type, created_at
      FROM orders
      WHERE customer_id = ? AND status IN ('new', 'in_progress', 'completed')
      ORDER BY created_at DESC LIMIT 10
    `).all(customer.id);

    const recentOrders = db.prepare(`
      SELECT id, order_number, status, delivery_type,
             COALESCE(final_amount, total_amount) AS final_amount,
             created_at, paid_at
      FROM orders
      WHERE customer_id = ? AND status IN ('delivered', 'cancelled')
      ORDER BY created_at DESC LIMIT 8
    `).all(customer.id);

    const statsRow = db.prepare(`
      SELECT
        COUNT(*) AS orders_count,
        COALESCE(SUM(COALESCE(final_amount, total_amount)), 0) AS total_spent,
        MAX(COALESCE(paid_at, created_at)) AS last_order_at
      FROM orders
      WHERE customer_id = ? AND status = 'delivered'
    `).get(customer.id);

    let cancelledOrdersCount = 0;
    try {
      const cancelRow = db.prepare(`
        SELECT COUNT(*) AS cnt FROM orders WHERE customer_id = ? AND status = 'cancelled'
      `).get(customer.id);
      cancelledOrdersCount = Number(cancelRow?.cnt || 0);
    } catch { cancelledOrdersCount = 0; }

    let posStatsRow = { pos_count: 0, pos_spent: 0, last_pos_at: null };
    try {
      posStatsRow = db.prepare(`
        SELECT
          COUNT(*) AS pos_count,
          COALESCE(SUM(price), 0) AS pos_spent,
          MAX(COALESCE(completed_at, created_at)) AS last_pos_at
        FROM pos_sales
        WHERE customer_id = ? AND status = 'completed'
      `).get(customer.id) || posStatsRow;
    } catch { /* pos_sales table or column might not exist in older fixtures */ }

    const ordersCount = Number(statsRow?.orders_count || 0);
    const ordersSpent = Number(statsRow?.total_spent || 0);
    const posSalesCount = Number(posStatsRow?.pos_count || 0);
    const posSalesSpent = Number(posStatsRow?.pos_spent || 0);
    const purchasesCount = ordersCount + posSalesCount;
    const combinedSpent = Math.round((ordersSpent + posSalesSpent) * 100) / 100;
    const avgCheckByn = purchasesCount > 0 ? Math.round((combinedSpent / purchasesCount) * 100) / 100 : 0;
    const lastOrderAt = statsRow?.last_order_at || null;
    const lastPosAt = posStatsRow?.last_pos_at || null;
    const lastPurchaseAt = [lastOrderAt, lastPosAt]
      .filter(Boolean)
      .sort()
      .pop() || null;

    let referrals = [];
    try {
      referrals = db.prepare(`
        SELECT cr.invitee_customer_id AS id, cr.created_at,
               c2.first_name, c2.last_name, c2.telegram_username,
               (SELECT COUNT(*) FROM orders o WHERE o.customer_id = cr.invitee_customer_id AND o.status IN ('delivered', 'completed')) AS orders_count
        FROM customer_referrals cr
        LEFT JOIN customers c2 ON c2.id = cr.invitee_customer_id
        WHERE cr.inviter_customer_id = ?
        ORDER BY cr.created_at DESC
        LIMIT 15
      `).all(customer.id);
    } catch { referrals = []; }

    let inviteBan = null;
    try {
      inviteBan = db.prepare(`
        SELECT id, reason, banned_at AS created_at
        FROM customer_invite_bans
        WHERE customer_id = ? AND active = 1
        ORDER BY banned_at DESC LIMIT 1
      `).get(customer.id) || null;
      if (!inviteBan && (customer.telegram_username || dialog?.username)) {
        inviteBan = db.prepare(`
          SELECT id, reason, created_at
          FROM pending_customer_invite_bans
          WHERE telegram_username = ? COLLATE NOCASE
          LIMIT 1
        `).get(customer.telegram_username || dialog?.username) || null;
      }
    } catch { inviteBan = null; }

    let discountBlock = { blocked: false, until: null, comment: null };
    try {
      discountBlock = getDiscountBlockStatus(customer);
    } catch { discountBlock = { blocked: false, until: null, comment: null }; }

    let cardPaymentBlocked = false;
    try {
      if (customer.telegram_id || customer.telegram_username) {
        const cardSnap = getCardCustomerSnapshot(customer.telegram_id || '', customer.telegram_username || '');
        cardPaymentBlocked = Boolean(cardSnap && cardSnap.enabled === false);
      }
    } catch { cardPaymentBlocked = false; }

    res.json({
      ok: true,
      matched: true,
      customer: {
        id: customer.id,
        first_name: customer.first_name,
        last_name: customer.last_name,
        telegram_id: customer.telegram_id,
        telegram_username: customer.telegram_username,
        phone: customer.phone,
        client_number: customer.client_number || null,
        orders_count: ordersCount,
        pos_sales_count: posSalesCount,
        purchases_count: purchasesCount,
        cancelled_orders_count: cancelledOrdersCount,
        orders_spent_byn: ordersSpent,
        pos_sales_spent_byn: posSalesSpent,
        total_spent_byn: combinedSpent,
        avg_check_byn: avgCheckByn,
        last_purchase_at: lastPurchaseAt,
        discount_blocked_until: customer.discount_blocked_until || null,
      },
      cashback: cashback
        ? {
            level: cashback.level,
            rate: cashback.rate,
            balance_byn: Number(cashback.balanceMinor || 0) / 100,
            lifetime_spent_byn: Number(cashback.lifetimeSpentMinor || 0) / 100,
            frozen: Boolean(cashback.frozen),
          }
        : null,
      active_block: activeBlock || null,
      is_tg_blocked: Number(dialog?.is_tg_blocked || 0) === 1,
      invite_ban: inviteBan,
      discount_block: discountBlock,
      card_payment_blocked: cardPaymentBlocked,
      referrals,
      referrals_count: referrals.length,
      active_orders: activeOrders,
      recent_orders: recentOrders,
      tags,
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// ---------------------------------------------------------------------------
// 8. Автоматизации мессенджера (нерабочее время, авто-теги, ключевые слова, статус заказа)
// ---------------------------------------------------------------------------
crmMessengerRouter.get('/api/admin/crm/messenger/automations', authMiddleware, (_req, res) => {
  try {
    const rows = db.prepare(`
      SELECT a.*,
        (SELECT COUNT(*) FROM tg_automation_runs r WHERE r.rule_id = a.id) AS runs_count
      FROM tg_automations a
      ORDER BY a.created_at ASC
    `).all();
    res.json({
      ok: true,
      rules: rows.map((r) => ({
        id: r.id,
        name: r.name,
        trigger_type: r.trigger_type,
        is_enabled: Number(r.is_enabled) === 1,
        account_id: r.account_id || null,
        config: (() => { try { return JSON.parse(r.config_json || '{}'); } catch { return {}; } })(),
        runs_count: Number(r.runs_count || 0),
        created_at: r.created_at,
      })),
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

crmMessengerRouter.post('/api/admin/crm/messenger/automations', authMiddleware, (req, res) => {
  try {
    const name = String(req.body?.name || '').trim();
    const triggerType = String(req.body?.trigger_type || '').trim();
    const allowed = ['off_hours', 'keyword_tag', 'keyword_reply', 'order_status'];
    if (!name || !allowed.includes(triggerType)) {
      return res.status(400).json({ ok: false, error: 'invalid_automation_payload' });
    }
    const id = `auto_${crypto.randomBytes(5).toString('hex')}`;
    const isEnabled = req.body?.is_enabled ? 1 : 0;
    const accountId = req.body?.account_id ? String(req.body.account_id) : null;
    const configJson = JSON.stringify(req.body?.config || {});
    db.prepare(`
      INSERT INTO tg_automations (id, name, trigger_type, is_enabled, account_id, config_json)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(id, name, triggerType, isEnabled, accountId, configJson);
    res.json({ ok: true, id });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

crmMessengerRouter.patch('/api/admin/crm/messenger/automations/:id', authMiddleware, (req, res) => {
  try {
    const existing = db.prepare(`SELECT * FROM tg_automations WHERE id = ?`).get(req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: 'not_found' });
    const name = req.body?.name != null ? String(req.body.name).trim() : existing.name;
    const isEnabled = req.body?.is_enabled != null ? (req.body.is_enabled ? 1 : 0) : existing.is_enabled;
    const configJson = req.body?.config != null ? JSON.stringify(req.body.config) : existing.config_json;
    db.prepare(`
      UPDATE tg_automations
      SET name = ?, is_enabled = ?, config_json = ?, updated_at = DATETIME('now')
      WHERE id = ?
    `).run(name, isEnabled, configJson, req.params.id);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

crmMessengerRouter.delete('/api/admin/crm/messenger/automations/:id', authMiddleware, (req, res) => {
  db.prepare(`DELETE FROM tg_automation_runs WHERE rule_id = ?`).run(req.params.id);
  db.prepare(`DELETE FROM tg_automations WHERE id = ?`).run(req.params.id);
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// 9. Глобальный поиск, общие медиа/файлы/ссылки, внутренние заметки, штрихкод заказа
// ---------------------------------------------------------------------------
crmMessengerRouter.get('/api/admin/crm/messenger/search-global', authMiddleware, (req, res) => {
  try {
    const accountId = String(req.query.accountId || '').trim();
    const q = String(req.query.q || '').trim();
    if (!accountId || q.length < 2) {
      return res.json({ ok: true, results: [] });
    }
    const like = `%${q}%`;
    const rows = db.prepare(`
      SELECT m.account_id, m.peer_id, m.telegram_msg_id, m.direction, m.text, m.created_at,
             d.title AS dialog_title, d.username AS dialog_username
      FROM tg_messages m
      LEFT JOIN tg_dialogs d ON d.account_id = m.account_id AND d.peer_id = m.peer_id
      WHERE m.account_id = ? AND m.is_deleted = 0 AND m.text LIKE ?
      ORDER BY m.created_at DESC
      LIMIT 30
    `).all(accountId, like);
    res.json({ ok: true, results: rows });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

crmMessengerRouter.get('/api/admin/crm/messenger/shared-media/:accountId/:peerId', authMiddleware, (req, res) => {
  try {
    const { accountId, peerId } = req.params;
    const mediaRows = db.prepare(`
      SELECT telegram_msg_id, media_type, media_meta_json, text, created_at
      FROM tg_messages
      WHERE account_id = ? AND peer_id = ? AND is_deleted = 0
        AND media_type IN ('photo', 'video', 'document')
      ORDER BY telegram_msg_id DESC
      LIMIT 60
    `).all(accountId, peerId);

    const photos = [];
    const files = [];
    for (const r of mediaRows) {
      let meta = null;
      try { meta = r.media_meta_json ? JSON.parse(r.media_meta_json) : null; } catch { meta = null; }
      const item = {
        account_id: accountId,
        peer_id: peerId,
        telegram_msg_id: r.telegram_msg_id,
        media_type: r.media_type,
        media_meta: meta,
        text: r.text || '',
        created_at: r.created_at,
      };
      if (r.media_type === 'photo' || r.media_type === 'video') photos.push(item);
      else files.push(item);
    }

    const linkRows = db.prepare(`
      SELECT telegram_msg_id, text, created_at
      FROM tg_messages
      WHERE account_id = ? AND peer_id = ? AND is_deleted = 0
        AND (text LIKE '%http://%' OR text LIKE '%https://%')
      ORDER BY telegram_msg_id DESC
      LIMIT 40
    `).all(accountId, peerId);

    const links = [];
    const urlRx = /https?:\/\/[^\s<>"']+/gi;
    for (const r of linkRows) {
      const matches = String(r.text || '').match(urlRx) || [];
      for (const url of matches) {
        links.push({ url, telegram_msg_id: r.telegram_msg_id, created_at: r.created_at });
      }
    }

    res.json({ ok: true, photos: photos.slice(0, 40), files: files.slice(0, 40), links: links.slice(0, 40) });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

crmMessengerRouter.get('/api/admin/crm/messenger/notes/:accountId/:peerId', authMiddleware, (req, res) => {
  try {
    const notes = db.prepare(`
      SELECT id, account_id, peer_id, author_id, author_name, body, created_at
      FROM tg_internal_notes
      WHERE account_id = ? AND peer_id = ?
      ORDER BY created_at DESC
      LIMIT 50
    `).all(req.params.accountId, req.params.peerId);
    res.json({ ok: true, notes });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

crmMessengerRouter.post('/api/admin/crm/messenger/notes/:accountId/:peerId', authMiddleware, (req, res) => {
  try {
    const body = String(req.body?.body || '').trim();
    if (!body) return res.status(400).json({ ok: false, error: 'body_required' });
    const id = `note_${crypto.randomBytes(5).toString('hex')}`;
    const authorId = req.staff?.employeeId || req.user?.id || null;
    const authorName = String(req.staff?.name || 'Администратор');
    db.prepare(`
      INSERT INTO tg_internal_notes (id, account_id, peer_id, author_id, author_name, body)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(id, req.params.accountId, req.params.peerId, authorId, authorName, body);
    const created = db.prepare(`SELECT * FROM tg_internal_notes WHERE id = ?`).get(id);
    res.json({ ok: true, note: created });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

crmMessengerRouter.delete('/api/admin/crm/messenger/notes/:id', authMiddleware, (req, res) => {
  db.prepare(`DELETE FROM tg_internal_notes WHERE id = ?`).run(req.params.id);
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// 10. Telegram Block/Unblock, удаление всего диалога и аналитика мессенджера
// ---------------------------------------------------------------------------
crmMessengerRouter.post('/api/admin/crm/messenger/dialogs/:accountId/:peerId/mute', authMiddleware, (req, res) => {
  try {
    const muted = req.body?.muted ? 1 : 0;
    db.prepare(`UPDATE tg_dialogs SET is_muted = ?, updated_at = DATETIME('now') WHERE account_id = ? AND peer_id = ?`)
      .run(muted, req.params.accountId, req.params.peerId);
    res.json({ ok: true, is_muted: muted === 1 });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

crmMessengerRouter.post('/api/admin/crm/messenger/dialogs/resolve', authMiddleware, async (req, res) => {
  try {
    const data = await callUserbot('/messenger/dialogs/resolve', {
      method: 'POST',
      body: { account_id: req.body?.account_id, query: req.body?.query },
    });
    res.json(data);
  } catch (err) {
    res.status(err.status || 400).json({ ok: false, error: err.message });
  }
});

crmMessengerRouter.post('/api/admin/crm/messenger/blocks/sync', authMiddleware, async (req, res) => {
  try {
    const data = await callUserbot('/messenger/blocks/sync', {
      method: 'POST',
      body: { account_id: req.body?.account_id },
      timeoutMs: 45_000,
    });
    res.json(data);
  } catch (err) {
    res.status(err.status || 500).json({ ok: false, error: err.message });
  }
});

crmMessengerRouter.post('/api/admin/crm/messenger/crm-block', authMiddleware, (req, res) => {
  try {
    const { customer_id, telegram_username, reason } = req.body || {};
    const block = createBlock({
      customer_id: customer_id || undefined,
      telegram_username: telegram_username || undefined,
      block_until: null,
      reason: String(reason || 'Заблокирован из чата Telegram CRM').trim(),
      blocked_by: req.user?.u || req.staff?.name || 'admin',
      block_type: 'full',
      replace: false,
    });
    res.json({ ok: true, block });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

crmMessengerRouter.delete('/api/admin/crm/messenger/crm-block/:blockId', authMiddleware, (req, res) => {
  try {
    const out = unblockCustomerBlock(req.params.blockId, {
      unblocked_by: req.user?.u || req.staff?.name || 'admin',
      unblock_reason: 'Разблокирован из чата Telegram CRM',
    });
    res.json({ ok: true, block: out });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

crmMessengerRouter.post('/api/admin/crm/messenger/dialogs/:accountId/:peerId/block', authMiddleware, async (req, res) => {
  try {
    const data = await callUserbot('/messenger/peer/block', {
      method: 'POST',
      body: { account_id: req.params.accountId, peer_id: req.params.peerId, actor: req.user?.u || req.staff?.name || 'messenger_ui' },
    });
    res.json(data);
  } catch (err) {
    res.status(err.status || 500).json({ ok: false, error: err.message });
  }
});

crmMessengerRouter.post('/api/admin/crm/messenger/dialogs/:accountId/:peerId/unblock', authMiddleware, async (req, res) => {
  try {
    const data = await callUserbot('/messenger/peer/unblock', {
      method: 'POST',
      body: { account_id: req.params.accountId, peer_id: req.params.peerId },
    });
    res.json(data);
  } catch (err) {
    res.status(err.status || 500).json({ ok: false, error: err.message });
  }
});

crmMessengerRouter.delete('/api/admin/crm/messenger/dialogs/:accountId/:peerId/history', authMiddleware, async (req, res) => {
  try {
    const revoke = req.query.revoke === '1' || req.body?.revoke === true;
    const data = await callUserbot('/messenger/dialogs/delete-history', {
      method: 'POST',
      body: { account_id: req.params.accountId, peer_id: req.params.peerId, revoke },
    });
    res.json(data);
  } catch (err) {
    res.status(err.status || 500).json({ ok: false, error: err.message });
  }
});

crmMessengerRouter.get('/api/admin/crm/messenger/analytics', authMiddleware, (req, res) => {
  try {
    const accountId = String(req.query.accountId || '').trim();
    const whereAcc = accountId ? `AND account_id = ?` : '';
    const params = accountId ? [accountId] : [];

    const totals = db.prepare(`
      SELECT
        COUNT(*) AS total_messages,
        SUM(CASE WHEN direction = 'in' THEN 1 ELSE 0 END) AS incoming_count,
        SUM(CASE WHEN direction = 'out' THEN 1 ELSE 0 END) AS outgoing_count,
        COUNT(DISTINCT peer_id) AS active_dialogs
      FROM tg_messages
      WHERE is_deleted = 0 ${whereAcc}
    `).get(...params) || {};

    const byEmployee = db.prepare(`
      SELECT COALESCE(NULLIF(sent_by_employee_id, ''), 'telegram_app') AS employee_id,
             COUNT(*) AS sent_count
      FROM tg_messages
      WHERE is_deleted = 0 AND direction = 'out' ${whereAcc}
      GROUP BY employee_id
      ORDER BY sent_count DESC
      LIMIT 15
    `).all(...params);

    const hourlyRaw = db.prepare(`
      SELECT CAST(strftime('%H', created_at) AS INTEGER) AS hour_utc, COUNT(*) AS cnt
      FROM tg_messages
      WHERE is_deleted = 0 ${whereAcc}
      GROUP BY hour_utc
    `).all(...params);
    const hourly = Array.from({ length: 24 }, (_, h) => ({ hour: h, count: 0 }));
    for (const r of hourlyRaw) {
      // Перевод UTC -> Минск (+3)
      const hMinsk = (Number(r.hour_utc || 0) + 3) % 24;
      hourly[hMinsk].count += Number(r.cnt || 0);
    }

    // Среднее время первого ответа по диалогам (в минутах, учитываем ответы в течение 24ч)
    const pairs = db.prepare(`
      SELECT peer_id, direction, created_at
      FROM tg_messages
      WHERE is_deleted = 0 ${whereAcc}
      ORDER BY peer_id ASC, created_at ASC
      LIMIT 2000
    `).all(...params);
    const responseDiffsMin = [];
    let lastInTsByPeer = null;
    let prevPeer = null;
    for (const row of pairs) {
      const ts = new Date(String(row.created_at).includes('T') ? row.created_at : `${String(row.created_at).replace(' ', 'T')}Z`).getTime();
      if (Number.isNaN(ts)) continue;
      if (row.peer_id !== prevPeer) {
        prevPeer = row.peer_id;
        lastInTsByPeer = null;
      }
      if (row.direction === 'in') {
        if (lastInTsByPeer === null) lastInTsByPeer = ts;
      } else if (row.direction === 'out' && lastInTsByPeer !== null) {
        const diffMin = (ts - lastInTsByPeer) / 60_000;
        if (diffMin >= 0 && diffMin <= 1440) responseDiffsMin.push(diffMin);
        lastInTsByPeer = null;
      }
    }
    const avgFirstResponseMin = responseDiffsMin.length
      ? Math.round((responseDiffsMin.reduce((a, b) => a + b, 0) / responseDiffsMin.length) * 10) / 10
      : null;

    res.json({
      ok: true,
      totals: {
        total_messages: Number(totals.total_messages || 0),
        incoming_count: Number(totals.incoming_count || 0),
        outgoing_count: Number(totals.outgoing_count || 0),
        active_dialogs: Number(totals.active_dialogs || 0),
      },
      avg_first_response_min: avgFirstResponseMin,
      response_samples: responseDiffsMin.length,
      by_employee: byEmployee,
      hourly,
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

crmMessengerRouter.post('/api/admin/crm/messenger/messages/:accountId/:peerId/send-order-barcode', authMiddleware, async (req, res) => {
  try {
    const { accountId, peerId } = req.params;
    const orderId = String(req.body?.order_id || '').trim();
    if (!orderId) return res.status(400).json({ ok: false, error: 'order_id_required' });
    const order = db.prepare(`
      SELECT id, order_number, customer_id, delivery_type, delivery_address, status,
             COALESCE(final_amount, total_amount) AS final_amount
      FROM orders WHERE id = ?
    `).get(orderId);
    if (!order) return res.status(404).json({ ok: false, error: 'order_not_found' });

    const amount = Number(order.final_amount || 0).toLocaleString('ru-RU', { maximumFractionDigits: 2 });
    const lines = [
      `Заказ #${order.order_number}`,
      `Сумма к оплате: ${amount} BYN`,
      order.delivery_type === 'delivery'
        ? `Доставка: ${order.delivery_address || 'Яндекс Доставка (по тарифу)'}`
        : 'Способ получения: Самовывоз',
    ];
    const caption = lines.join('\n');

    if (order.delivery_type !== 'delivery' && order.customer_id) {
      const code = pickupBarcode(db, order.customer_id);
      const photoBuf = await renderBarcodePhoto(code, { label: 'Штрих-код для получения' });
      const data = await callUserbot('/messenger/messages/photo', {
        method: 'POST',
        body: {
          account_id: accountId,
          peer_id: peerId,
          image_base64: photoBuf.toString('base64'),
          filename: `order_${order.order_number}_barcode.png`,
          caption,
          employee_id: req.staff?.employeeId || null,
        },
        timeoutMs: 30_000,
      });
      return res.json(data);
    }

    const data = await callUserbot('/messenger/messages/send', {
      method: 'POST',
      body: {
        account_id: accountId,
        peer_id: peerId,
        text: caption,
        parse_mode: 'plain',
        employee_id: req.staff?.employeeId || null,
      },
    });
    return res.json(data);
  } catch (err) {
    res.status(err.status || 500).json({ ok: false, error: err.message });
  }
});
