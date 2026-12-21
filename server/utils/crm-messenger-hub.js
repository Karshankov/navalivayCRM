/**
 * SSE-хаб и Presence-реестр для встроенного Telegram-клиента CRM.
 *
 * - Выдаёт одноразовые тикеты (TTL 60с) для EventSource.
 * - Принимает live-события от userbot-процесса и мгновенно рассылает их всем
 *   подключённым вкладкам CRM.
 * - Отслеживает присутствие сотрудников в чатах (защита от двойных ответов):
 *   каждый открытый чат шлёт heartbeat раз в 15с, TTL записи — 35с.
 */
import crypto from 'node:crypto';

const TICKET_TTL_MS = 60_000;
const PRESENCE_TTL_MS = 35_000;
const HEARTBEAT_MS = 25_000;

const tickets = new Map(); // ticket -> { expiresAt, employee }
const clients = new Set(); // Set<res>
const presenceByChat = new Map(); // "accountId:peerId" -> Map<staffKey, { staffKey, name, color, typing, updatedAt }>

let heartbeatTimer = null;
let presenceSweepTimer = null;

function chatKey(accountId, peerId) {
  return `${accountId}:${peerId}`;
}

export function issueMessengerSseTicket(employee = null) {
  const now = Date.now();
  for (const [key, val] of tickets.entries()) {
    if (val.expiresAt <= now) tickets.delete(key);
  }
  const ticket = crypto.randomBytes(24).toString('hex');
  tickets.set(ticket, { expiresAt: now + TICKET_TTL_MS, employee });
  return ticket;
}

export function consumeMessengerSseTicket(ticket) {
  if (!ticket || typeof ticket !== 'string') return null;
  const entry = tickets.get(ticket);
  if (!entry) return null;
  tickets.delete(ticket);
  if (entry.expiresAt <= Date.now()) return null;
  return entry;
}

export function broadcastMessengerEvent(event, payload) {
  if (clients.size === 0) return;
  const chunk = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of [...clients]) {
    try {
      res.write(chunk);
    } catch {
      clients.delete(res);
    }
  }
}

export function getPresenceSnapshot(accountId, peerId) {
  const key = chatKey(accountId, peerId);
  const map = presenceByChat.get(key);
  if (!map) return [];
  const now = Date.now();
  const list = [];
  for (const [k, v] of map.entries()) {
    if (now - v.updatedAt > PRESENCE_TTL_MS) {
      map.delete(k);
    } else {
      list.push({
        staffKey: v.staffKey,
        name: v.name,
        color: v.color,
        typing: Boolean(v.typing),
      });
    }
  }
  if (map.size === 0) presenceByChat.delete(key);
  return list;
}

export function getAllPresenceMap() {
  const result = {};
  for (const key of [...presenceByChat.keys()]) {
    const [accountId, peerId] = key.split(':');
    const list = getPresenceSnapshot(accountId, peerId);
    if (list.length > 0) result[key] = list;
  }
  return result;
}

export function updateStaffPresence({ accountId, peerId, staffKey, name, color = '#185dff', typing = false, leave = false }) {
  if (!staffKey) return [];
  // Убираем этого сотрудника из других чатов, если он переключился
  for (const [key, map] of presenceByChat.entries()) {
    if (key !== chatKey(accountId, peerId) && map.has(staffKey)) {
      map.delete(staffKey);
      const [oldAcc, oldPeer] = key.split(':');
      broadcastMessengerEvent('presence:update', {
        accountId: oldAcc,
        peerId: oldPeer,
        viewers: getPresenceSnapshot(oldAcc, oldPeer),
      });
    }
  }

  if (!accountId || !peerId) return [];
  const key = chatKey(accountId, peerId);
  let map = presenceByChat.get(key);
  if (leave) {
    if (map) map.delete(staffKey);
  } else {
    if (!map) {
      map = new Map();
      presenceByChat.set(key, map);
    }
    map.set(staffKey, {
      staffKey,
      name: String(name || 'Менеджер'),
      color: String(color || '#185dff'),
      typing: Boolean(typing),
      updatedAt: Date.now(),
    });
  }

  const viewers = getPresenceSnapshot(accountId, peerId);
  broadcastMessengerEvent('presence:update', { accountId, peerId, viewers });
  return viewers;
}

function ensureTimers() {
  if (!heartbeatTimer) {
    heartbeatTimer = setInterval(() => {
      if (clients.size === 0) {
        clearInterval(heartbeatTimer);
        heartbeatTimer = null;
        return;
      }
      for (const res of [...clients]) {
        try {
          res.write(`: ping\n\n`);
        } catch {
          clients.delete(res);
        }
      }
    }, HEARTBEAT_MS);
    heartbeatTimer.unref?.();
  }
  if (!presenceSweepTimer) {
    presenceSweepTimer = setInterval(() => {
      const now = Date.now();
      for (const [key, map] of [...presenceByChat.entries()]) {
        let changed = false;
        for (const [sk, v] of [...map.entries()]) {
          if (now - v.updatedAt > PRESENCE_TTL_MS) {
            map.delete(sk);
            changed = true;
          }
        }
        if (changed) {
          const [accountId, peerId] = key.split(':');
          broadcastMessengerEvent('presence:update', {
            accountId,
            peerId,
            viewers: getPresenceSnapshot(accountId, peerId),
          });
        }
      }
    }, 10_000);
    presenceSweepTimer.unref?.();
  }
}

export function subscribeMessengerSse(req, res) {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  clients.add(res);
  ensureTimers();

  res.write(`event: connected\ndata: ${JSON.stringify({ ok: true, presence: getAllPresenceMap() })}\n\n`);

  req.on('close', () => {
    clients.delete(res);
  });
}

export function _resetMessengerHubForTests() {
  tickets.clear();
  clients.clear();
  presenceByChat.clear();
}
