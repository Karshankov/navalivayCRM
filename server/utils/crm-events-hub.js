import crypto from 'node:crypto';
import { buildCrmOrderPollSummary } from './crm-order-polling.js';
import { isEmergencyLockdownActive } from './emergency-lockdown.js';

/**
 * SSE-хаб для CRM: живой канбан вместо 15-секундного polling.
 *
 * Клиент (EventSource) подключается к `GET /api/admin/crm/events?ticket=...`
 * (тикет выдаётся обычным POST-запросом — EventSource не умеет заголовки
 * авторизации). Хаб держит Set открытых ответов и раз в 2.5 с пересчитывает
 * poll-summary — те же дешёвые агрегатные запросы, которые сейчас выполняет
 * каждая CRM-вкладка каждые 15 секунд. При изменении summary рассылает его
 * всем подписчикам как `event: summary`; без изменений ничего не шлёт.
 *
 * Один серверный тик в 2.5 с дешевле, чем N вкладок × запрос каждые 15 с:
 * суммарная нагрузка падает, а лаг появления нового заказа — до 2.5 с.
 * Тик и heartbeat работают только пока есть хотя бы один подписчик.
 */

const TICK_INTERVAL_MS = 1500;
const HEARTBEAT_INTERVAL_MS = 25000;

/** Активные SSE-подписки (response объекты Express). */
const clients = new Set();

let tickTimer = null;
let heartbeatTimer = null;

/** Последний отправленный summary: сравнение решает, рассылать ли снова. */
let lastSentSummary = null;
let lastSuccessfulTickAt = -Infinity;

function summariesEqual(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  const keys = [
    'newOrderIds',
    'actionRequiredIds',
    'newCardRequestIds',
    'latestOrderActivityAt',
    'boardRevision',
    'pendingReviewCount',
  ];
  for (const key of keys) {
    const av = a[key];
    const bv = b[key];
    const aJson = Array.isArray(av) ? av.join(',') : av;
    const bJson = Array.isArray(bv) ? bv.join(',') : bv;
    if (aJson !== bJson) return false;
  }
  const aDraw = a.latestMonthlyDraw;
  const bDraw = b.latestMonthlyDraw;
  if (JSON.stringify(aDraw || null) !== JSON.stringify(bDraw || null)) return false;
  return true;
}

function writeSseEvent(res, event, payload) {
  res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
}

function broadcastSummary(summary) {
  for (const res of clients) {
    try {
      writeSseEvent(res, 'summary', summary);
    } catch (error) {
      // Мёртвое соединение: close-обработчик уберёт его из Set.
      console.error('[crm-events] write to client failed:', error?.message || error);
    }
  }
}

function broadcastLockdown() {
  for (const res of clients) {
    try {
      writeSseEvent(res, 'lockdown', { active: true });
    } catch {
      /* close-обработчик уберёт */
    }
  }
}

function tick(db) {
  if (isEmergencyLockdownActive({ bypassCache: true })) {
    broadcastLockdown();
    return false;
  }
  let summary;
  try {
    summary = buildCrmOrderPollSummary({ db });
    lastSuccessfulTickAt = performance.now();
  } catch (error) {
    console.error('[crm-events] poll summary tick failed:', error?.message || error);
    return false;
  }

  if (!summariesEqual(summary, lastSentSummary)) {
    lastSentSummary = summary;
    broadcastSummary(summary);
  }
  return true;
}

function ensureTimers(db) {
  if (clients.size === 0) {
    lastSentSummary = null;
    lastSuccessfulTickAt = -Infinity;
    if (tickTimer) {
      clearInterval(tickTimer);
      tickTimer = null;
    }
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
    return;
  }

  if (!tickTimer) {
    tickTimer = setInterval(() => tick(db), TICK_INTERVAL_MS);
    // Таймеры не должны держать процесс живым (graceful shutdown).
    tickTimer.unref?.();
  }
  if (!heartbeatTimer) {
    heartbeatTimer = setInterval(() => {
      for (const res of clients) {
        try {
          if (performance.now() - lastSuccessfulTickAt < HEARTBEAT_INTERVAL_MS) {
            writeSseEvent(res, 'heartbeat', {});
          }
        } catch {
          /* close-обработчик уберёт */
        }
      }
    }, HEARTBEAT_INTERVAL_MS);
    heartbeatTimer.unref?.();
  }
}

/**
 * Зарегистрировать SSE-подписку. Немедленно шлёт текущий summary (первичная
 * синхронизация вместо первого poll) и следит за разрывом соединения.
 */
export function addCrmEventsClient(db, res) {
  res.on('close', () => {
    clients.delete(res);
    ensureTimers(db);
  });

  clients.add(res);
  ensureTimers(db);

  if (isEmergencyLockdownActive({ bypassCache: true })) {
    try {
      writeSseEvent(res, 'lockdown', { active: true });
    } catch {
      /* noop */
    }
    return;
  }

  // Первое сообщение: клиент стартует с актуальным состоянием, а не с пустым.
  try {
    // Новый подписчик может подключиться между изменением заказа и тиком.
    // Если он увидел свежий снимок, отправляем его и остальным подписчикам.
    const previous = lastSentSummary;
    if (tick(db) && previous === lastSentSummary) {
      writeSseEvent(res, 'summary', lastSentSummary);
    }
  } catch (error) {
    console.error('[crm-events] initial summary failed:', error?.message || error);
  }
}

export function crmEventsClientCount() {
  return clients.size;
}

// ============ Одноразовые тикеты для EventSource ============
//
// EventSource не умеет передавать заголовки Authorization/X-Staff-Token, а
// кассирский/сотруднический вход по ПИН живёт только в памяти страницы. Поэтому
// клиент сначала делает POST /events/ticket (обычный fetch с заголовками),
// получает одноразовый тикет и открывает EventSource с ним в query.

const TICKET_TTL_MS = 30000;
const tickets = new Map(); // ticket -> { expiresAt: number }

function pruneTickets(now = Date.now()) {
  for (const [ticket, meta] of tickets) {
    if (meta.expiresAt <= now) {
      tickets.delete(ticket);
    }
  }
}

export function createCrmEventsTicket() {
  pruneTickets();
  const ticket = crypto.randomUUID() + crypto.randomUUID().replace(/-/g, '');
  tickets.set(ticket, { expiresAt: Date.now() + TICKET_TTL_MS });
  return { ticket, expiresInMs: TICKET_TTL_MS };
}

/**
 * Активировать тикет: одноразовый — повторное использование отклоняется,
 * включая попытку в ту же миллисекунду.
 */
export function consumeCrmEventsTicket(ticket) {
  if (typeof ticket !== 'string' || !ticket) return false;
  const meta = tickets.get(ticket);
  if (!meta) return false;
  tickets.delete(ticket);
  return meta.expiresAt > Date.now();
}
