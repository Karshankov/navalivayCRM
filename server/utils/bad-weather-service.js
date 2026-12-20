import fs from 'node:fs';
import path from 'node:path';
import { db } from '../db.js';
import {
  DEFAULT_BAD_WEATHER_MESSAGE,
  DEFAULT_BAD_WEATHER_READ_SECONDS,
  DEFAULT_BAD_WEATHER_STORY_CAPTION,
  DEFAULT_BAD_WEATHER_SUBTITLE,
  DEFAULT_BAD_WEATHER_TIERS,
  DEFAULT_BAD_WEATHER_TITLE,
} from '../migrations/add_bad_weather_promo.js';
import { roundMoney } from './money.js';
import { resolveUploadsDir } from './uploads-dir.js';
import {
  resolveTelegramBotUsername,
  resolveTelegramMiniAppShortName,
} from './env-config.js';

function toMinorUnits(value) {
  return Math.round(roundMoney(Number(value || 0)) * 100);
}
import {
  sendViaUserbot,
  sendStoryViaUserbot,
  deleteStoryViaUserbot,
} from './userbot-client.js';
import { convertLegacyTelegramMarkup, TELEGRAM_HTML_PARSE_MODE } from './telegram-message-format.js';
import { assertOutgoingRecipientAllowed } from './beta-guard.js';
import { getActiveBlockForCustomerId } from './customer-blocks.js';

function getSetting(key, fallback = '') {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row && row.value !== null && row.value !== undefined ? String(row.value) : fallback;
}

function setSetting(key, value) {
  db.prepare(
    `INSERT INTO settings (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
  ).run(key, String(value));
}

export function normalizeBadWeatherTiers(rawTiers) {
  if (!Array.isArray(rawTiers)) return [...DEFAULT_BAD_WEATHER_TIERS];
  const byThreshold = new Map();
  for (const item of rawTiers) {
    if (!item || typeof item !== 'object') continue;
    const min = roundMoney(Number(item.min_order_byn ?? item.minOrderByn ?? item.threshold ?? 0));
    const discount = roundMoney(Number(item.discount_byn ?? item.discountByn ?? item.discount ?? 0));
    if (!Number.isFinite(min) || min < 0) continue;
    if (!Number.isFinite(discount) || discount <= 0) continue;
    byThreshold.set(min, { min_order_byn: min, discount_byn: discount });
  }
  const sorted = [...byThreshold.values()].sort((a, b) => a.min_order_byn - b.min_order_byn);
  return sorted;
}

export function getBadWeatherSettings() {
  const enabled = getSetting('bad_weather_enabled', '0') === '1';
  let tiers = [...DEFAULT_BAD_WEATHER_TIERS];
  try {
    const parsed = JSON.parse(getSetting('bad_weather_tiers', ''));
    if (Array.isArray(parsed)) {
      tiers = normalizeBadWeatherTiers(parsed);
    }
  } catch {
    tiers = [...DEFAULT_BAD_WEATHER_TIERS];
  }

  const readSecondsRaw = Number(
    getSetting('bad_weather_read_seconds', String(DEFAULT_BAD_WEATHER_READ_SECONDS)),
  );
  const read_seconds = Number.isFinite(readSecondsRaw)
    ? Math.max(0, Math.min(30, Math.round(readSecondsRaw)))
    : DEFAULT_BAD_WEATHER_READ_SECONDS;

  const screen_title = getSetting('bad_weather_screen_title', DEFAULT_BAD_WEATHER_TITLE).trim()
    || DEFAULT_BAD_WEATHER_TITLE;
  const screen_subtitle = getSetting('bad_weather_screen_subtitle', DEFAULT_BAD_WEATHER_SUBTITLE).trim()
    || DEFAULT_BAD_WEATHER_SUBTITLE;
  const notification_message = getSetting('bad_weather_notification_message', DEFAULT_BAD_WEATHER_MESSAGE);

  const periodRaw = Number(getSetting('bad_weather_story_period_hours', '24'));
  const story_period_hours = [6, 12, 24, 48].includes(periodRaw) ? periodRaw : 24;

  const story = {
    enabled: getSetting('bad_weather_story_enabled', '0') === '1',
    channel: getSetting('bad_weather_story_channel', '').trim(),
    channel_title: getSetting('bad_weather_story_channel_title', '').trim(),
    image: getSetting('bad_weather_story_image', '').trim(),
    caption: getSetting('bad_weather_story_caption', DEFAULT_BAD_WEATHER_STORY_CAPTION),
    link_url: getSetting('bad_weather_story_link_url', '').trim(),
    link_label: getSetting('bad_weather_story_link_label', 'Открыть магазин').trim() || 'Открыть магазин',
    period_hours: story_period_hours,
    delete_on_disable: getSetting('bad_weather_story_delete_on_disable', '1') === '1',
    last_story_id: Number(getSetting('bad_weather_last_story_id', '')) || null,
    last_story_peer: getSetting('bad_weather_last_story_peer', '').trim() || null,
    last_story_posted_at: getSetting('bad_weather_last_story_posted_at', '').trim() || null,
    last_story_expires_at: getSetting('bad_weather_last_story_expires_at', '').trim() || null,
  };

  return {
    enabled,
    tiers,
    screen_title,
    screen_subtitle,
    read_seconds,
    notification_message,
    default_mini_app_url: resolveDefaultMiniAppUrl(),
    story,
  };
}

export function resolveDefaultMiniAppUrl() {
  const botUsername = resolveTelegramBotUsername(
    process.env,
    getSetting('telegram_bot_username', ''),
  );
  const shortName = resolveTelegramMiniAppShortName(
    process.env,
    getSetting('telegram_mini_app_short_name', ''),
  ).replace(/^\/+|\/+$/g, '');
  if (!/^[A-Za-z0-9_]{5,32}$/.test(botUsername)) return '';
  return shortName ? `https://t.me/${botUsername}/${shortName}` : `https://t.me/${botUsername}`;
}

export function getPublicBadWeatherConfig() {
  const s = getBadWeatherSettings();
  return {
    enabled: s.enabled,
    tiers: s.tiers,
    screen_title: s.screen_title,
    screen_subtitle: s.screen_subtitle,
    read_seconds: s.read_seconds,
  };
}

export function saveBadWeatherSettings(payload = {}) {
  const current = getBadWeatherSettings();
  const nextTiers = payload.tiers !== undefined
    ? normalizeBadWeatherTiers(payload.tiers)
    : current.tiers;

  if (nextTiers.length === 0) {
    const err = new Error('Добавьте хотя бы одну ступень скидки со значением больше 0 BYN');
    err.code = 'invalid_bad_weather_tiers';
    err.status = 400;
    throw err;
  }

  const nextTitle = payload.screen_title !== undefined
    ? String(payload.screen_title || '').trim() || DEFAULT_BAD_WEATHER_TITLE
    : current.screen_title;

  const nextSubtitle = payload.screen_subtitle !== undefined
    ? String(payload.screen_subtitle || '').trim() || DEFAULT_BAD_WEATHER_SUBTITLE
    : current.screen_subtitle;

  let nextReadSeconds = current.read_seconds;
  if (payload.read_seconds !== undefined) {
    const parsed = Number(payload.read_seconds);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 30) {
      const err = new Error('Таймер экрана должен быть от 0 до 30 секунд');
      err.code = 'invalid_read_seconds';
      err.status = 400;
      throw err;
    }
    nextReadSeconds = Math.round(parsed);
  }

  const nextMessage = payload.notification_message !== undefined
    ? String(payload.notification_message ?? '')
    : current.notification_message;

  const storyPayload = payload.story && typeof payload.story === 'object' ? payload.story : null;
  const nextStory = { ...current.story };
  if (storyPayload) {
    if (storyPayload.enabled !== undefined) nextStory.enabled = Boolean(storyPayload.enabled);
    if (storyPayload.channel !== undefined) nextStory.channel = String(storyPayload.channel || '').trim();
    if (storyPayload.channel_title !== undefined) nextStory.channel_title = String(storyPayload.channel_title || '').trim();
    if (storyPayload.image !== undefined) nextStory.image = String(storyPayload.image || '').trim();
    if (storyPayload.caption !== undefined) nextStory.caption = String(storyPayload.caption ?? '');
    if (storyPayload.link_url !== undefined) nextStory.link_url = String(storyPayload.link_url || '').trim();
    if (storyPayload.link_label !== undefined) {
      nextStory.link_label = String(storyPayload.link_label || '').trim() || 'Открыть магазин';
    }
    if (storyPayload.period_hours !== undefined) {
      const p = Number(storyPayload.period_hours);
      nextStory.period_hours = [6, 12, 24, 48].includes(p) ? p : 24;
    }
    if (storyPayload.delete_on_disable !== undefined) {
      nextStory.delete_on_disable = Boolean(storyPayload.delete_on_disable);
    }
  }

  const tx = db.transaction(() => {
    setSetting('bad_weather_tiers', JSON.stringify(nextTiers));
    setSetting('bad_weather_screen_title', nextTitle);
    setSetting('bad_weather_screen_subtitle', nextSubtitle);
    setSetting('bad_weather_read_seconds', String(nextReadSeconds));
    setSetting('bad_weather_notification_message', nextMessage);
    if (storyPayload) {
      setSetting('bad_weather_story_enabled', nextStory.enabled ? '1' : '0');
      setSetting('bad_weather_story_channel', nextStory.channel);
      setSetting('bad_weather_story_channel_title', nextStory.channel_title);
      setSetting('bad_weather_story_image', nextStory.image);
      setSetting('bad_weather_story_caption', nextStory.caption);
      setSetting('bad_weather_story_link_url', nextStory.link_url);
      setSetting('bad_weather_story_link_label', nextStory.link_label);
      setSetting('bad_weather_story_period_hours', String(nextStory.period_hours));
      setSetting('bad_weather_story_delete_on_disable', nextStory.delete_on_disable ? '1' : '0');
    }
  });
  tx.immediate();

  return getBadWeatherSettings();
}

export function setBadWeatherEnabledFlag(enabled) {
  setSetting('bad_weather_enabled', enabled ? '1' : '0');
  return Boolean(enabled);
}

/**
 * Рассчитывает фиксированную скидку в BYN за плохую погоду по сумме товаров заказа.
 * Порог ступени считается до списания кэшбэка.
 */
export function calculateBadWeatherDiscount(subtotalByn, tiers = null) {
  const amount = roundMoney(Number(subtotalByn || 0));
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  const resolvedTiers = Array.isArray(tiers)
    ? normalizeBadWeatherTiers(tiers)
    : getBadWeatherSettings().tiers;
  let matched = null;
  for (const tier of resolvedTiers) {
    if (amount >= tier.min_order_byn) {
      matched = tier;
    }
  }
  if (!matched) return 0;
  return roundMoney(Math.min(amount, matched.discount_byn));
}

export function formatBynClean(value) {
  const n = roundMoney(Number(value || 0));
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1');
}

export function formatBadWeatherTiersForMessage(tiers = getBadWeatherSettings().tiers) {
  const sorted = normalizeBadWeatherTiers(tiers);
  return sorted
    .map((t) => `Заказ от ${formatBynClean(t.min_order_byn)} BYN — <b>−${formatBynClean(t.discount_byn)} BYN</b>`)
    .join('\n');
}

export function renderBadWeatherMessage(template, { discount, oldTotal, newTotal, orderNumber, tiers } = {}) {
  const raw = typeof template === 'string' && template.trim()
    ? template
    : DEFAULT_BAD_WEATHER_MESSAGE;
  const tiersText = formatBadWeatherTiersForMessage(tiers);
  return convertLegacyTelegramMarkup(raw)
    .replace(/\{discount\}/g, formatBynClean(discount))
    .replace(/\{old_total\}/g, formatBynClean(oldTotal))
    .replace(/\{new_total\}/g, formatBynClean(newTotal))
    .replace(/\{order_number\}/g, String(orderNumber ?? ''))
    .replace(/\{tiers\}/g, tiersText);
}

/**
 * Подсчитывает, сколько активных невыданных розничных заказов получат скидку
 * при включении режима «Плохая погода» прямо сейчас.
 */
export function previewActiveOrdersForBadWeather(settings = getBadWeatherSettings()) {
  const rows = db
    .prepare(
      `SELECT id, order_number, total_amount, final_amount, status
         FROM orders
        WHERE status IN ('new', 'in_progress')
          AND COALESCE(is_wholesale, 0) = 0
          AND COALESCE(bad_weather_discount_amount, 0) <= 0`,
    )
    .all();

  let eligibleCount = 0;
  let totalDiscountByn = 0;
  for (const row of rows) {
    const rawDiscount = calculateBadWeatherDiscount(row.total_amount, settings.tiers);
    if (rawDiscount <= 0) continue;
    const oldFinal = roundMoney(Number(row.final_amount || 0));
    const applied = roundMoney(Math.min(oldFinal, rawDiscount));
    if (applied <= 0) continue;
    eligibleCount += 1;
    totalDiscountByn = roundMoney(totalDiscountByn + applied);
  }

  return {
    active_retail_count: rows.length,
    eligible_count: eligibleCount,
    total_discount_byn: totalDiscountByn,
  };
}

/**
 * Применяет скидку «Плохая погода» ко всем активным невыданным розничным заказам
 * (new, in_progress), которым она ещё не применялась, и отправляет Telegram-уведомления.
 */
export async function applyBadWeatherToActiveOrders({ sender = sendViaUserbot } = {}) {
  const settings = getBadWeatherSettings();

  const recalculated = [];
  const tx = db.transaction(() => {
    const orders = db
      .prepare(
        `SELECT o.id, o.order_number, o.customer_id, o.status, o.total_amount,
                o.final_amount, o.payment_type, o.card_amount_minor, o.cash_due_minor,
                o.bad_weather_notified_at,
                c.telegram_id, c.telegram_username
           FROM orders o
           LEFT JOIN customers c ON c.id = o.customer_id AND c.deleted_at IS NULL
          WHERE o.status IN ('new', 'in_progress')
            AND COALESCE(o.is_wholesale, 0) = 0
            AND COALESCE(o.bad_weather_discount_amount, 0) <= 0`,
      )
      .all();

    const getOrderCostStmt = db.prepare(
      'SELECT COALESCE(SUM(total_cost), 0) AS total_cost FROM order_items WHERE order_id = ?',
    );
    const updateOrderStmt = db.prepare(
      `UPDATE orders
          SET bad_weather_discount_amount = ?,
              final_amount = ?,
              profit = ?,
              card_amount_minor = ?,
              cash_due_minor = ?,
              updated_at = DATETIME('now')
        WHERE id = ?`,
    );
    const updateCardOpStmt = db.prepare(
      `UPDATE card_payment_operations
          SET amount_minor = ?
        WHERE order_id = ? AND operation_type = 'order' AND operation_status = 'reserved'`,
    );

    for (const order of orders) {
      const rawDiscount = calculateBadWeatherDiscount(order.total_amount, settings.tiers);
      if (rawDiscount <= 0) continue;

      const oldFinal = roundMoney(Number(order.final_amount || 0));
      const newFinal = Math.max(0, roundMoney(oldFinal - rawDiscount));
      const appliedDiscount = roundMoney(oldFinal - newFinal);
      if (appliedDiscount <= 0) continue;

      const costRow = getOrderCostStmt.get(order.id);
      const totalCost = roundMoney(Number(costRow?.total_cost || 0));
      const newProfit = roundMoney(newFinal - totalCost);

      const newFinalMinor = toMinorUnits(newFinal);
      let newCardMinor = Number(order.card_amount_minor || 0);
      let newCashDueMinor = Number(order.cash_due_minor || 0);

      if (order.payment_type === 'card') {
        newCardMinor = Math.min(newCardMinor, newFinalMinor);
        newCashDueMinor = Math.max(0, newFinalMinor - newCardMinor);
        updateCardOpStmt.run(newCardMinor, order.id);
      } else if (order.payment_type === 'bank_transfer') {
        newCardMinor = 0;
        newCashDueMinor = 0;
      } else {
        newCardMinor = 0;
        newCashDueMinor = newFinalMinor;
      }

      updateOrderStmt.run(
        appliedDiscount,
        newFinal,
        newProfit,
        newCardMinor,
        newCashDueMinor,
        order.id,
      );

      recalculated.push({
        order_id: order.id,
        order_number: order.order_number,
        customer_id: order.customer_id,
        telegram_id: order.telegram_id ? String(order.telegram_id).trim() : '',
        telegram_username: order.telegram_username || null,
        already_notified: Boolean(order.bad_weather_notified_at),
        discount_byn: appliedDiscount,
        old_total_byn: oldFinal,
        new_total_byn: newFinal,
      });
    }
  });
  tx.immediate();

  let notifiedCount = 0;
  let skippedNotifyCount = 0;
  const markNotifiedStmt = db.prepare(
    `UPDATE orders SET bad_weather_notified_at = DATETIME('now') WHERE id = ? AND bad_weather_notified_at IS NULL`,
  );

  for (const item of recalculated) {
    if (item.already_notified || !item.telegram_id) {
      skippedNotifyCount += 1;
      continue;
    }
    if (item.customer_id && getActiveBlockForCustomerId(String(item.customer_id))) {
      skippedNotifyCount += 1;
      continue;
    }
    try {
      assertOutgoingRecipientAllowed({
        chatId: item.telegram_id,
        username: item.telegram_username,
        context: 'bad_weather.recalc',
      });
    } catch {
      skippedNotifyCount += 1;
      continue;
    }

    const text = renderBadWeatherMessage(settings.notification_message, {
      discount: item.discount_byn,
      oldTotal: item.old_total_byn,
      newTotal: item.new_total_byn,
      orderNumber: item.order_number,
      tiers: settings.tiers,
    });

    try {
      const res = await sender({
        chatId: item.telegram_id,
        text,
        parseMode: TELEGRAM_HTML_PARSE_MODE,
        username: item.telegram_username || undefined,
        orderId: item.order_id,
        auto: true,
      });
      if (res && res.ok === false) {
        skippedNotifyCount += 1;
      } else {
        markNotifiedStmt.run(item.order_id);
        notifiedCount += 1;
      }
    } catch (err) {
      console.error('[bad-weather] Failed to notify customer for order', item.order_id, err?.message || err);
      skippedNotifyCount += 1;
    }
  }

  const totalDiscountByn = roundMoney(
    recalculated.reduce((sum, item) => sum + Number(item.discount_byn || 0), 0),
  );

  return {
    recalculated_count: recalculated.length,
    total_discount_byn: totalDiscountByn,
    notified_count: notifiedCount,
    skipped_notify_count: skippedNotifyCount,
    orders: recalculated.map((item) => ({
      order_id: item.order_id,
      order_number: item.order_number,
      discount_byn: item.discount_byn,
      old_total_byn: item.old_total_byn,
      new_total_byn: item.new_total_byn,
    })),
  };
}

export function renderBadWeatherStoryCaption(template, { tiers, appLink } = {}) {
  const raw = typeof template === 'string' ? template.trim() : '';
  if (!raw) return '';
  const tiersText = formatBadWeatherTiersForMessage(tiers);
  const resolvedLink = String(appLink || resolveDefaultMiniAppUrl() || '').trim();
  return convertLegacyTelegramMarkup(raw)
    .replace(/\{tiers\}/g, tiersText)
    .replace(/\{app_link\}/g, resolvedLink);
}

function resolveStoryImageDiskPath(imageUrl) {
  const raw = String(imageUrl || '').trim();
  if (!raw) return null;
  if (raw.startsWith('/uploads/')) {
    const relative = raw.slice('/uploads/'.length).replace(/^\/+/, '');
    const uploadsRoot = resolveUploadsDir();
    const candidate = path.resolve(uploadsRoot, relative);
    if (!candidate.startsWith(uploadsRoot + path.sep)) return null;
    return candidate;
  }
  return null;
}

export function isBadWeatherStoryCurrentlyActive(story = getBadWeatherSettings().story, nowMs = Date.now()) {
  if (!story?.last_story_id || !story?.last_story_expires_at) return false;
  const expiresMs = Date.parse(story.last_story_expires_at);
  return Number.isFinite(expiresMs) && expiresMs > nowMs;
}

export async function publishBadWeatherStory({ force = false, sender = sendStoryViaUserbot } = {}) {
  const settings = getBadWeatherSettings();
  const story = settings.story;
  if (!force && !story.enabled) {
    return { published: false, reason: 'disabled' };
  }
  if (!story.channel) {
    return { published: false, reason: 'channel_not_configured' };
  }
  if (!story.image) {
    return { published: false, reason: 'image_not_configured' };
  }
  if (!force && isBadWeatherStoryCurrentlyActive(story)) {
    return {
      published: false,
      reason: 'already_active',
      story_id: story.last_story_id,
      expires_at: story.last_story_expires_at,
    };
  }

  const diskPath = resolveStoryImageDiskPath(story.image);
  if (!diskPath || !fs.existsSync(diskPath)) {
    return { published: false, reason: 'image_file_missing' };
  }

  const photoBuf = fs.readFileSync(diskPath);
  const caption = renderBadWeatherStoryCaption(story.caption, {
    tiers: settings.tiers,
    appLink: story.link_url || settings.default_mini_app_url,
  });

  const res = await sender({
    channel: story.channel,
    photoBase64: photoBuf.toString('base64'),
    filename: path.basename(diskPath),
    caption,
    parseMode: TELEGRAM_HTML_PARSE_MODE,
    periodHours: story.period_hours,
    linkUrl: story.link_url || '',
  });

  if (!res || !res.ok) {
    return { published: false, reason: res?.error || 'story_send_failed' };
  }

  const now = new Date();
  const expiresAt = new Date(now.getTime() + story.period_hours * 3600 * 1000);
  const peerValue = res.channel_id || story.channel;

  setSetting('bad_weather_last_story_id', res.story_id ? String(res.story_id) : '');
  setSetting('bad_weather_last_story_peer', String(peerValue || ''));
  setSetting('bad_weather_last_story_posted_at', now.toISOString());
  setSetting('bad_weather_last_story_expires_at', expiresAt.toISOString());
  if (res.channel_title) {
    setSetting('bad_weather_story_channel_title', String(res.channel_title));
  }

  return {
    published: true,
    story_id: res.story_id || null,
    channel_id: peerValue,
    channel_title: res.channel_title || story.channel_title || story.channel,
    expires_at: expiresAt.toISOString(),
    link_area_fallback: Boolean(res.link_area_fallback),
  };
}

export async function deleteActiveBadWeatherStory({ deleter = deleteStoryViaUserbot } = {}) {
  const settings = getBadWeatherSettings();
  const story = settings.story;
  if (!story.delete_on_disable) {
    return { deleted: false, reason: 'delete_disabled' };
  }
  if (!story.last_story_id) {
    return { deleted: false, reason: 'no_active_story' };
  }
  const channel = story.last_story_peer || story.channel;
  if (!channel) {
    return { deleted: false, reason: 'missing_channel' };
  }

  const res = await deleter({ channel, storyId: story.last_story_id });
  if (!res || !res.ok) {
    return { deleted: false, reason: res?.error || 'delete_failed' };
  }

  setSetting('bad_weather_last_story_id', '');
  setSetting('bad_weather_last_story_peer', '');
  setSetting('bad_weather_last_story_expires_at', '');

  return { deleted: true, story_id: story.last_story_id };
}
