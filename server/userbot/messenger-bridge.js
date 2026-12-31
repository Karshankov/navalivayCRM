/**
 * Messenger Bridge: полный MTProto-слой для встроенного Telegram-клиента CRM.
 *
 * Подключается к Express-приложению userbot-процесса (127.0.0.1:8083) и
 * навешивает real-time обработчики на каждый аккаунт в AccountManager.
 */
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import express from 'express';
import { Api } from 'telegram';
import { CustomFile } from 'telegram/client/uploads.js';
import { NewMessage } from 'telegram/events/index.js';
import { strippedPhotoToJpg } from 'telegram/Utils.js';
import { db } from '../db.js';
import { redactSecrets } from './client.js';
import { buildUserbotSendOptions } from './message-format.js';
import { listQuickReplies, readQuickReplyText, sendQuickReply } from './quick-replies.js';
import { assertOutgoingRecipientAllowed, isBetaTesterAllowed } from '../utils/beta-guard.js';
import { isBetaEnv } from '../utils/env-config.js';
import { normalizeProxyConfig } from './account-manager.js';
import { encryptJson } from './session-crypto.js';
import { evaluateIncomingAutomations } from './messenger-automations.js';
import { createBlock, getActiveBlockForCustomerId, getPendingBanForUsername } from '../utils/customer-blocks.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const MEDIA_ROOT = process.env.MESSENGER_MEDIA_DIR
  ? path.resolve(process.env.MESSENGER_MEDIA_DIR)
  : path.join(
      path.dirname(path.resolve(process.env.DATABASE_FILE || path.resolve(__dirname, '../data/navalivay.db'))),
      'messenger-media',
    );
const API_INTERNAL_URL = `http://127.0.0.1:${process.env.PORT || 8082}/api/internal/messenger-event`;
const SHARED_SECRET = (process.env.USERBOT_SECRET || '').trim();

fs.mkdirSync(MEDIA_ROOT, { recursive: true });

function ensureOutgoingAllowedOrThrow(peerId, context = 'messenger') {
  const guard = assertOutgoingRecipientAllowed(String(peerId), { db, channel: 'messenger', context });
  if (!guard.allowed) {
    const err = new Error(guard.reason || 'outgoing_blocked_by_beta_guard');
    err.status = 403;
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Helpers: сериализация GramJS Message -> формат tg_messages
// ---------------------------------------------------------------------------
function extractStrippedThumbDataUrl(sizes) {
  if (!Array.isArray(sizes)) return null;
  try {
    const stripped = sizes.find((s) => s?.className === 'PhotoStrippedSize' && s?.bytes?.length);
    if (stripped) {
      const jpg = strippedPhotoToJpg(Buffer.from(stripped.bytes));
      if (jpg && jpg.length) {
        return `data:image/jpeg;base64,${jpg.toString('base64')}`;
      }
    }
    const cached = sizes.find((s) => s?.className === 'PhotoCachedSize' && s?.bytes?.length);
    if (cached) {
      return `data:image/jpeg;base64,${Buffer.from(cached.bytes).toString('base64')}`;
    }
  } catch {
    /* ignore */
  }
  return null;
}

function detectMediaInfo(msg) {
  const media = msg?.media;
  if (!media) return { mediaType: null, mediaMeta: null };
  const cls = media.className || '';

  if (cls === 'MessageMediaPhoto') {
    const sizes = media.photo?.sizes || [];
    const sized = sizes.filter((s) => Number(s?.w || 0) > 0 && Number(s?.h || 0) > 0);
    const largest = sized.length ? sized[sized.length - 1] : sizes[sizes.length - 1];
    const thumb = extractStrippedThumbDataUrl(sizes);
    return {
      mediaType: 'photo',
      mediaMeta: {
        width: Number(largest?.w || 0) || null,
        height: Number(largest?.h || 0) || null,
        ...(thumb ? { thumb } : {}),
      },
    };
  }

  if (cls === 'MessageMediaDocument' && media.document) {
    const doc = media.document;
    const attrs = Array.isArray(doc.attributes) ? doc.attributes : [];
    const audioAttr = attrs.find((a) => a.className === 'DocumentAttributeAudio');
    const stickerAttr = attrs.find((a) => a.className === 'DocumentAttributeSticker');
    const videoAttr = attrs.find((a) => a.className === 'DocumentAttributeVideo');
    const animatedAttr = attrs.find((a) => a.className === 'DocumentAttributeAnimated');
    const fileAttr = attrs.find((a) => a.className === 'DocumentAttributeFilename');
    const mime = String(doc.mimeType || '');

    if (audioAttr?.voice) {
      let waveform = [];
      if (audioAttr.waveform && audioAttr.waveform.length) {
        // Распаковываем 5-битный waveform Telegram в массив 0..31 (до 40 точек)
        const buf = Buffer.from(audioAttr.waveform);
        const totalSamples = Math.floor((buf.length * 8) / 5);
        for (let i = 0; i < Math.min(totalSamples, 48); i++) {
          const bitIdx = i * 5;
          const byteIdx = bitIdx >> 3;
          const bitOffset = bitIdx & 7;
          const val = ((buf[byteIdx] | ((buf[byteIdx + 1] || 0) << 8)) >> bitOffset) & 31;
          waveform.push(val);
        }
      }
      return {
        mediaType: 'voice',
        mediaMeta: {
          duration: Number(audioAttr.duration || 0),
          waveform,
          mimeType: mime || 'audio/ogg',
        },
      };
    }

    if (stickerAttr) {
      return {
        mediaType: 'sticker',
        mediaMeta: {
          alt: stickerAttr.alt || '',
          mimeType: mime,
          isAnimated: mime === 'application/x-tgsticker',
          isVideo: mime === 'video/webm',
        },
      };
    }

    if (animatedAttr || mime === 'image/gif' || (videoAttr && !videoAttr.roundMessage && animatedAttr)) {
      return {
        mediaType: 'gif',
        mediaMeta: {
          width: Number(videoAttr?.w || 0) || null,
          height: Number(videoAttr?.h || 0) || null,
          mimeType: mime,
        },
      };
    }

    if (videoAttr?.roundMessage) {
      return {
        mediaType: 'video_note',
        mediaMeta: { duration: Number(videoAttr.duration || 0), mimeType: mime },
      };
    }

    if (videoAttr || mime.startsWith('video/')) {
      return {
        mediaType: 'video',
        mediaMeta: {
          duration: Number(videoAttr?.duration || 0),
          width: Number(videoAttr?.w || 0) || null,
          height: Number(videoAttr?.h || 0) || null,
          fileName: fileAttr?.fileName || 'video.mp4',
          size: Number(doc.size || 0),
          mimeType: mime || 'video/mp4',
        },
      };
    }

    return {
      mediaType: 'document',
      mediaMeta: {
        fileName: fileAttr?.fileName || 'Файл',
        size: Number(doc.size || 0),
        mimeType: mime,
      },
    };
  }

  return { mediaType: null, mediaMeta: null };
}

function serializeEntities(entities) {
  if (!Array.isArray(entities) || entities.length === 0) return null;
  return JSON.stringify(
    entities.map((e) => ({
      type: e.className || '',
      offset: Number(e.offset || 0),
      length: Number(e.length || 0),
      url: e.url || undefined,
      documentId: e.documentId ? String(e.documentId) : undefined,
    })),
  );
}

function serializeReactions(reactionsObj) {
  const results = reactionsObj?.results;
  if (!Array.isArray(results) || results.length === 0) return '[]';
  return JSON.stringify(
    results
      .map((r) => ({
        emoticon: r.reaction?.emoticon || null,
        documentId: r.reaction?.documentId ? String(r.reaction.documentId) : null,
        count: Number(r.count || 1),
        chosen: Boolean(r.chosenOrder != null),
      }))
      .filter((r) => r.emoticon || r.documentId),
  );
}

function formatUserStatus(status) {
  if (!status) return { onlineStatus: 'offline', lastSeenAt: null };
  const cls = status.className || '';
  if (cls === 'UserStatusOnline') {
    return { onlineStatus: 'online', lastSeenAt: new Date().toISOString() };
  }
  if (cls === 'UserStatusOffline' && status.wasOnline) {
    return { onlineStatus: 'offline', lastSeenAt: new Date(Number(status.wasOnline) * 1000).toISOString() };
  }
  if (cls === 'UserStatusRecently') return { onlineStatus: 'recently', lastSeenAt: null };
  if (cls === 'UserStatusLastWeek') return { onlineStatus: 'last_week', lastSeenAt: null };
  if (cls === 'UserStatusLastMonth') return { onlineStatus: 'last_month', lastSeenAt: null };
  return { onlineStatus: 'offline', lastSeenAt: null };
}

function toIsoFromUnix(sec) {
  if (!sec) return new Date().toISOString();
  return new Date(Number(sec) * 1000).toISOString().replace('T', ' ').slice(0, 19);
}

let lastPushErrorLogAt = 0;
function logPushErrorThrottled(eventType, detail) {
  const now = Date.now();
  if (now - lastPushErrorLogAt < 15_000) return;
  lastPushErrorLogAt = now;
  console.warn(`[messenger] pushEventToApi(${eventType}) failed:`, redactSecrets(detail));
}

function pushEventToApi(eventType, payload) {
  const headers = { 'Content-Type': 'application/json' };
  if (SHARED_SECRET) headers['X-Userbot-Secret'] = SHARED_SECRET;
  fetch(API_INTERNAL_URL, {
    method: 'POST',
    headers,
    body: JSON.stringify({ event: eventType, payload }),
    signal: AbortSignal.timeout(3000),
  })
    .then((resp) => {
      if (!resp.ok) {
        logPushErrorThrottled(eventType, `HTTP ${resp.status} ${API_INTERNAL_URL}`);
      }
    })
    .catch((err) => {
      logPushErrorThrottled(eventType, err?.message || err);
    });
}

// Простой семафор для ограничения параллельных MTProto-закачек (аватарки / фоновые медиа)
function createConcurrencyLimiter(maxConcurrent = 2) {
  let active = 0;
  const queue = [];
  const next = () => {
    if (active >= maxConcurrent || !queue.length) return;
    active += 1;
    const { fn, resolve, reject } = queue.shift();
    Promise.resolve()
      .then(fn)
      .then(resolve, reject)
      .finally(() => {
        active -= 1;
        next();
      });
  };
  return (fn) =>
    new Promise((resolve, reject) => {
      queue.push({ fn, resolve, reject });
      next();
    });
}

const avatarDownloadLimiter = createConcurrencyLimiter(2);
const backgroundMediaLimiter = createConcurrencyLimiter(2);
const inFlightAvatarDownloads = new Map(); // "accountId:peerId" -> Promise
const inFlightHistoryFetches = new Map(); // "accountId:peerId:offsetId:limit" -> Promise
const inFlightQuickReplies = new Map(); // accountId -> Promise

function extractEntityHasPhoto(entity) {
  if (!entity) return null;
  if (!entity.photo || entity.photo.className === 'UserProfilePhotoEmpty') return 0;
  return 1;
}

// ---------------------------------------------------------------------------
// Prepared statements для tg_dialogs / tg_messages / tg_folders
// ---------------------------------------------------------------------------
const stmtFindCustomerByTg = db.prepare(
  `SELECT id FROM customers WHERE telegram_id = ? AND deleted_at IS NULL LIMIT 1`,
);

const stmtUpsertDialog = db.prepare(`
  INSERT INTO tg_dialogs (
    account_id, peer_id, access_hash, customer_id, title, username, phone,
    unread_count, is_pinned, is_archived,
    last_message_id, last_message_text, last_message_media_type, last_message_out, last_message_at,
    last_read_inbox_max_id, last_read_outbox_max_id, online_status, last_seen_at, has_photo, updated_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, DATETIME('now'))
  ON CONFLICT(account_id, peer_id) DO UPDATE SET
    access_hash = COALESCE(excluded.access_hash, tg_dialogs.access_hash),
    customer_id = COALESCE(tg_dialogs.customer_id, excluded.customer_id),
    title = CASE WHEN excluded.title != '' THEN excluded.title ELSE tg_dialogs.title END,
    username = COALESCE(excluded.username, tg_dialogs.username),
    phone = COALESCE(excluded.phone, tg_dialogs.phone),
    unread_count = excluded.unread_count,
    is_pinned = excluded.is_pinned,
    is_archived = excluded.is_archived,
    last_message_id = COALESCE(excluded.last_message_id, tg_dialogs.last_message_id),
    last_message_text = COALESCE(excluded.last_message_text, tg_dialogs.last_message_text),
    last_message_media_type = excluded.last_message_media_type,
    last_message_out = excluded.last_message_out,
    last_message_at = COALESCE(excluded.last_message_at, tg_dialogs.last_message_at),
    last_read_inbox_max_id = MAX(tg_dialogs.last_read_inbox_max_id, excluded.last_read_inbox_max_id),
    last_read_outbox_max_id = MAX(tg_dialogs.last_read_outbox_max_id, excluded.last_read_outbox_max_id),
    online_status = COALESCE(excluded.online_status, tg_dialogs.online_status),
    last_seen_at = COALESCE(excluded.last_seen_at, tg_dialogs.last_seen_at),
    has_photo = COALESCE(excluded.has_photo, tg_dialogs.has_photo),
    updated_at = DATETIME('now')
`);

const stmtUpsertMessage = db.prepare(`
  INSERT INTO tg_messages (
    account_id, peer_id, telegram_msg_id, direction, sender_id, text, entities_json,
    reply_to_msg_id, media_type, media_meta_json, reactions_json, is_edited, is_deleted,
    sent_by_employee_id, created_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
  ON CONFLICT(account_id, peer_id, telegram_msg_id) DO UPDATE SET
    text = COALESCE(excluded.text, tg_messages.text),
    entities_json = COALESCE(excluded.entities_json, tg_messages.entities_json),
    media_type = COALESCE(excluded.media_type, tg_messages.media_type),
    media_meta_json = COALESCE(excluded.media_meta_json, tg_messages.media_meta_json),
    reactions_json = CASE WHEN excluded.reactions_json != '[]' THEN excluded.reactions_json ELSE tg_messages.reactions_json END,
    is_edited = MAX(tg_messages.is_edited, excluded.is_edited),
    sent_by_employee_id = COALESCE(tg_messages.sent_by_employee_id, excluded.sent_by_employee_id)
`);

function upsertGramJsMessage(accountId, peerId, msg, employeeId = null) {
  if (!msg || !msg.id) return null;
  const direction = msg.out ? 'out' : 'in';
  const senderId = msg.senderId ? String(msg.senderId) : (msg.out ? null : String(peerId));
  const { mediaType, mediaMeta } = detectMediaInfo(msg);
  const replyToMsgId = msg.replyTo?.replyToMsgId ? Number(msg.replyTo.replyToMsgId) : null;
  const createdAt = toIsoFromUnix(msg.date);
  const entitiesJson = serializeEntities(msg.entities);
  const reactionsJson = serializeReactions(msg.reactions);
  const isEdited = msg.editDate ? 1 : 0;

  stmtUpsertMessage.run(
    accountId,
    String(peerId),
    Number(msg.id),
    direction,
    senderId,
    msg.message || null,
    entitiesJson,
    replyToMsgId,
    mediaType,
    mediaMeta ? JSON.stringify(mediaMeta) : null,
    reactionsJson,
    isEdited,
    employeeId || null,
    createdAt,
  );

  return {
    account_id: accountId,
    peer_id: String(peerId),
    telegram_msg_id: Number(msg.id),
    direction,
    sender_id: senderId,
    text: msg.message || '',
    entities: entitiesJson ? JSON.parse(entitiesJson) : [],
    reply_to_msg_id: replyToMsgId,
    media_type: mediaType,
    media_meta: mediaMeta,
    reactions: JSON.parse(reactionsJson),
    is_edited: Boolean(isEdited),
    is_deleted: false,
    sent_by_employee_id: employeeId || null,
    created_at: createdAt,
  };
}

const inFlightMediaDownloads = new Map(); // "accountId:peerId:msgId" -> Promise<{ file_path, media_type }>

function saveLocalMediaCache(accountId, peerId, msgId, buf, ext = 'jpg') {
  try {
    if (!buf || !buf.length || !msgId) return null;
    const dir = path.join(MEDIA_ROOT, String(accountId));
    fs.mkdirSync(dir, { recursive: true });
    const safeExt = String(ext || 'jpg').replace(/[^a-z0-9]/gi, '').toLowerCase() || 'jpg';
    const filePath = path.join(dir, `msg_${peerId}_${msgId}.${safeExt}`);
    fs.writeFileSync(filePath, buf);
    db.prepare(`UPDATE tg_messages SET media_local_path = ? WHERE account_id = ? AND peer_id = ? AND telegram_msg_id = ?`)
      .run(filePath, String(accountId), String(peerId), Number(msgId));
    return filePath;
  } catch {
    return null;
  }
}

async function downloadAndCacheMedia(accountEntry, peerId, msgId, preloadedMsg = null) {
  const accId = accountEntry.id;
  const key = `${accId}:${peerId}:${msgId}`;
  const cachedRow = db
    .prepare(`SELECT media_local_path, media_type FROM tg_messages WHERE account_id = ? AND peer_id = ? AND telegram_msg_id = ?`)
    .get(accId, String(peerId), Number(msgId));
  if (cachedRow?.media_local_path && fs.existsSync(cachedRow.media_local_path)) {
    return { file_path: cachedRow.media_local_path, media_type: cachedRow.media_type };
  }

  const existingPromise = inFlightMediaDownloads.get(key);
  if (existingPromise) return existingPromise;

  const task = (async () => {
    let msg = preloadedMsg;
    if (!msg?.media) {
      const peer = resolvePeer(accountEntry, peerId);
      const msgs = await accountEntry.client.getMessages(peer, { ids: [Number(msgId)] });
      msg = msgs?.[0];
    }
    if (!msg?.media) {
      const err = new Error('media_not_found');
      err.status = 404;
      throw err;
    }

    const buf = await accountEntry.client.downloadMedia(msg, {});
    if (!buf || !buf.length) {
      const err = new Error('media_empty');
      err.status = 404;
      throw err;
    }

    const { mediaType, mediaMeta } = detectMediaInfo(msg);
    const docExt = mediaMeta?.fileName && /\.[a-z0-9]{1,8}$/i.test(mediaMeta.fileName)
      ? mediaMeta.fileName.split('.').pop().toLowerCase()
      : 'bin';
    const ext = mediaType === 'voice' ? 'ogg'
      : mediaType === 'sticker' ? (mediaMeta?.mimeType === 'video/webm' ? 'webm' : 'webp')
      : mediaType === 'gif' || mediaType === 'video_note' || mediaType === 'video' ? 'mp4'
      : mediaType === 'document' ? docExt
      : 'jpg';
    const filePath = saveLocalMediaCache(accId, peerId, msgId, buf, ext);
    if (!filePath) {
      const err = new Error('media_cache_write_failed');
      err.status = 500;
      throw err;
    }
    return { file_path: filePath, media_type: mediaType };
  })().finally(() => {
    inFlightMediaDownloads.delete(key);
  });

  inFlightMediaDownloads.set(key, task);
  return task;
}

// ---------------------------------------------------------------------------
// Резолв InputPeerUser по accountId + peerId
// ---------------------------------------------------------------------------
function resolvePeer(accountEntry, peerId) {
  const row = db
    .prepare(`SELECT access_hash FROM tg_dialogs WHERE account_id = ? AND peer_id = ?`)
    .get(accountEntry.id, String(peerId));
  if (row?.access_hash) {
    return new Api.InputPeerUser({
      userId: BigInt(peerId),
      accessHash: BigInt(row.access_hash),
    });
  }
  const legacy = db
    .prepare(`SELECT access_hash FROM userbot_entities WHERE telegram_id = ?`)
    .get(String(peerId));
  if (legacy?.access_hash) {
    return new Api.InputPeerUser({
      userId: BigInt(peerId),
      accessHash: BigInt(legacy.access_hash),
    });
  }
  return BigInt(peerId);
}

// ---------------------------------------------------------------------------
// Синхронизация диалогов и папок Telegram
// ---------------------------------------------------------------------------
function persistDialogBatch(accountId, items, archived) {
  if (!Array.isArray(items) || !items.length) return 0;
  let saved = 0;
  const tx = db.transaction(() => {
    for (const dialog of items) {
      const entity = dialog?.entity;
      if (!entity || entity.className !== 'User' || entity.bot) continue;
      const peerId = String(entity.id);
      if (isBetaEnv() && !isBetaTesterAllowed(peerId, { db })) continue;

      const customer = stmtFindCustomerByTg.get(peerId);
      const title = [entity.firstName, entity.lastName].filter(Boolean).join(' ')
        || (entity.username ? `@${entity.username}` : `ID ${peerId}`);
      const { onlineStatus, lastSeenAt } = formatUserStatus(entity.status);
      const topMsg = dialog.message;
      const { mediaType } = detectMediaInfo(topMsg);
      const rawDialog = dialog.dialog;
      const hasPhoto = extractEntityHasPhoto(entity);

      stmtUpsertDialog.run(
        accountId,
        peerId,
        entity.accessHash ? String(entity.accessHash) : null,
        customer?.id || null,
        title,
        entity.username || null,
        entity.phone || null,
        Number(dialog.unreadCount || 0),
        dialog.pinned ? 1 : 0,
        archived ? 1 : 0,
        topMsg?.id ? Number(topMsg.id) : null,
        topMsg?.message || null,
        mediaType,
        topMsg?.out ? 1 : 0,
        topMsg?.date ? toIsoFromUnix(topMsg.date) : null,
        Number(rawDialog?.readInboxMaxId || 0),
        Number(rawDialog?.readOutboxMaxId || 0),
        onlineStatus,
        lastSeenAt,
        hasPhoto,
      );

      if (topMsg?.id) {
        upsertGramJsMessage(accountId, peerId, topMsg);
      }
      saved += 1;
    }
  });
  tx();
  return saved;
}

async function syncAccountFolders(accountEntry) {
  if (!accountEntry?.client?.connected) return;
  const client = accountEntry.client;
  try {
    const filtersRes = await client.invoke(new Api.messages.GetDialogFilters());
    const filters = Array.isArray(filtersRes?.filters)
      ? filtersRes.filters
      : Array.isArray(filtersRes)
        ? filtersRes
        : [];
    const customFilters = filters.filter((f) => f?.className === 'DialogFilter');
    const delStmt = db.prepare(`DELETE FROM tg_folders WHERE account_id = ?`);
    const insStmt = db.prepare(`
      INSERT INTO tg_folders (account_id, folder_id, title, emoticon, include_peers_json, sort_order, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, DATETIME('now'))
    `);
    const peerFolderMap = new Map();
    const tx = db.transaction(() => {
      delStmt.run(accountEntry.id);
      customFilters.forEach((f, idx) => {
        const fid = Number(f.id);
        const title = typeof f.title === 'string' ? f.title : (f.title?.text || `Папка ${fid}`);
        const peerIds = (f.includePeers || [])
          .map((p) => (p.userId ? String(p.userId) : null))
          .filter(Boolean);
        insStmt.run(accountEntry.id, fid, title, f.emoticon || null, JSON.stringify(peerIds), idx);
        for (const pid of peerIds) {
          const list = peerFolderMap.get(pid) || [];
          list.push(fid);
          peerFolderMap.set(pid, list);
        }
      });
      const updFolder = db.prepare(
        `UPDATE tg_dialogs SET folder_ids_json = ? WHERE account_id = ? AND peer_id = ?`,
      );
      for (const [pid, fids] of peerFolderMap.entries()) {
        updFolder.run(JSON.stringify(fids), accountEntry.id, pid);
      }
    });
    tx();
  } catch (err) {
    console.warn(`[messenger] syncFolders(${accountEntry.id}):`, redactSecrets(err?.message || err));
  }
}

export async function syncAccountDialogsFromPrefetch(accountEntry, mainDialogs = [], archivedDialogs = []) {
  if (!accountEntry?.id) return { synced: 0 };
  const syncedMain = persistDialogBatch(accountEntry.id, mainDialogs, false);
  const syncedArch = persistDialogBatch(accountEntry.id, archivedDialogs, true);
  await syncAccountFolders(accountEntry);
  const synced = syncedMain + syncedArch;
  pushEventToApi('dialogs:synced', { accountId: accountEntry.id, synced });
  return { synced };
}

export async function syncAccountDialogs(accountEntry, { limit = 30, archivedLimit = 15 } = {}) {
  if (!accountEntry?.client?.connected) return { synced: 0 };
  const client = accountEntry.client;
  const mainBatch = [];
  for await (const dialog of client.iterDialogs({ limit, archived: false })) {
    mainBatch.push(dialog);
  }
  const archBatch = [];
  if (archivedLimit > 0) {
    try {
      for await (const dialog of client.iterDialogs({ limit: archivedLimit, archived: true })) {
        archBatch.push(dialog);
      }
    } catch {
      /* архив может быть пуст */
    }
  }
  const synced = persistDialogBatch(accountEntry.id, mainBatch, false)
    + persistDialogBatch(accountEntry.id, archBatch, true);

  await syncAccountFolders(accountEntry);
  pushEventToApi('dialogs:synced', { accountId: accountEntry.id, synced });
  return { synced };
}

export async function syncMoreAccountDialogs(accountEntry, { offsetDate = 0, offsetId = 0, archived = false, limit = 30 } = {}) {
  if (!accountEntry?.client?.connected) return { synced: 0, remote_has_more: false };
  const client = accountEntry.client;
  const safeLimit = Math.min(Math.max(1, Number(limit || 30)), 60);
  const batch = [];
  const iterOpts = {
    limit: safeLimit,
    archived: Boolean(archived),
    ...(offsetDate > 0 ? { offsetDate: Number(offsetDate) } : {}),
    ...(offsetId > 0 ? { offsetId: Number(offsetId) } : {}),
  };
  for await (const dialog of client.iterDialogs(iterOpts)) {
    batch.push(dialog);
  }
  const synced = persistDialogBatch(accountEntry.id, batch, Boolean(archived));
  return {
    synced,
    fetched: batch.length,
    remote_has_more: batch.length >= safeLimit,
  };
}

// ---------------------------------------------------------------------------
// Навешиваем MTProto event listeners на каждый подключённый аккаунт
// ---------------------------------------------------------------------------
export function attachMessengerListeners(accountEntry) {
  const client = accountEntry.client;
  const accountId = accountEntry.id;

  // 1. Новые сообщения (входящие и исходящие с других устройств)
  client.addEventHandler((event) => {
    try {
      const msg = event.message;
      if (!msg?.peerId?.userId) return;
      const peerId = String(msg.peerId.userId);
      if (isBetaEnv() && !isBetaTesterAllowed(peerId, { db })) return;

      const userEntity = msg.out ? (msg.chat || msg._chat) : (msg.sender || msg._sender);
      const customer = stmtFindCustomerByTg.get(peerId);
      const saved = upsertGramJsMessage(accountId, peerId, msg);
      if (!saved) return;

      const existing = db
        .prepare(`SELECT unread_count, is_pinned, is_archived, last_read_inbox_max_id, last_read_outbox_max_id FROM tg_dialogs WHERE account_id = ? AND peer_id = ?`)
        .get(accountId, peerId);

      const nextUnread = msg.out ? 0 : Number(existing?.unread_count || 0) + 1;
      const title = userEntity
        ? ([userEntity.firstName, userEntity.lastName].filter(Boolean).join(' ') || (userEntity.username ? `@${userEntity.username}` : `ID ${peerId}`))
        : '';

      stmtUpsertDialog.run(
        accountId,
        peerId,
        userEntity?.accessHash ? String(userEntity.accessHash) : null,
        customer?.id || null,
        title,
        userEntity?.username || null,
        userEntity?.phone || null,
        nextUnread,
        Number(existing?.is_pinned || 0),
        Number(existing?.is_archived || 0),
        saved.telegram_msg_id,
        saved.text || null,
        saved.media_type,
        msg.out ? 1 : 0,
        saved.created_at,
        Number(existing?.last_read_inbox_max_id || 0),
        Number(existing?.last_read_outbox_max_id || 0),
        null,
        null,
        extractEntityHasPhoto(userEntity),
      );

      pushEventToApi('message:new', { accountId, peerId, message: saved, unreadCount: nextUnread });

      // Проактивно скачиваем входящее медиа в фоне через семафор (<= 2 параллельно),
      // чтобы пачка фото от клиента не забивала MTProto-канал
      if (['photo', 'voice', 'sticker', 'gif', 'video_note'].includes(saved.media_type)) {
        void backgroundMediaLimiter(() =>
          downloadAndCacheMedia(accountEntry, peerId, saved.telegram_msg_id, msg),
        ).catch(() => {});
      }

      // Если это новый диалог и entity не было в памяти GramJS (например UpdateShortMessage),
      // дозагружаем профиль собеседника асинхронно, чтобы сразу обновить имя, username и access_hash.
      if (!userEntity && !existing) {
        void (async () => {
          try {
            const resolved = msg.out
              ? (await msg.getChat?.().catch(() => null)) || (await client.getEntity(BigInt(peerId)).catch(() => null))
              : (await msg.getSender?.().catch(() => null)) || (await client.getEntity(BigInt(peerId)).catch(() => null));
            if (resolved && resolved.className === 'User') {
              const resolvedTitle = [resolved.firstName, resolved.lastName].filter(Boolean).join(' ')
                || (resolved.username ? `@${resolved.username}` : `ID ${peerId}`);
              db.prepare(`
                UPDATE tg_dialogs
                SET access_hash = COALESCE(?, access_hash),
                    title = CASE WHEN ? != '' THEN ? ELSE title END,
                    username = COALESCE(?, username),
                    phone = COALESCE(?, phone),
                    updated_at = DATETIME('now')
                WHERE account_id = ? AND peer_id = ?
              `).run(
                resolved.accessHash ? String(resolved.accessHash) : null,
                resolvedTitle,
                resolvedTitle,
                resolved.username || null,
                resolved.phone || null,
                accountId,
                peerId,
              );
              pushEventToApi('dialogs:synced', { accountId, peerId });
            }
          } catch {
            /* ignore */
          }
        })();
      }

      // Запуск автоматизаций CRM на входящее сообщение (нерабочее время, авто-теги, ключевые слова)
      if (!msg.out && saved.text) {
        void evaluateIncomingAutomations({
          accountEntry,
          peerId,
          text: saved.text,
          db,
          sendReply: async (replyText) => {
            await accountEntry.rateLimitedDelay();
            const peer = resolvePeer(accountEntry, peerId);
            const sent = await accountEntry.client.sendMessage(peer, buildUserbotSendOptions(replyText, null));
            const outSaved = upsertGramJsMessage(accountId, peerId, sent, 'automation');
            if (outSaved) {
              db.prepare(`UPDATE tg_dialogs SET last_message_id = ?, last_message_text = ?, last_message_media_type = NULL, last_message_out = 1, last_message_at = ?, updated_at = DATETIME('now') WHERE account_id = ? AND peer_id = ?`)
                .run(outSaved.telegram_msg_id, outSaved.text, outSaved.created_at, accountId, peerId);
              pushEventToApi('message:new', { accountId, peerId, message: outSaved, unreadCount: nextUnread });
            }
          },
          onDialogUpdated: (accId, pId) => {
            pushEventToApi('dialogs:synced', { accountId: accId, peerId: pId });
          },
        });
      }
    } catch (err) {
      console.error(`[messenger] NewMessage(${accountId}):`, redactSecrets(err?.message || err));
    }
  }, new NewMessage({}));

  // 2. Raw MTProto updates: редактирование, удаление, прочтение, typing, онлайн, реакции
  client.addEventHandler((update) => {
    try {
      const cls = update?.className;
      if (!cls) return;

      if (cls === 'UpdatePeerBlocked' && update.peerId?.userId) {
        const peerId = String(update.peerId.userId);
        if (isBetaEnv() && !isBetaTesterAllowed(peerId, { db })) return;
        const blocked = Boolean(update.blocked);
        db.prepare(`UPDATE tg_dialogs SET is_tg_blocked = ?, updated_at = DATETIME('now') WHERE account_id = ? AND peer_id = ?`)
          .run(blocked ? 1 : 0, accountId, peerId);
        if (blocked) {
          ensurePermanentCrmBlockForPeer(peerId, null, 'telegram_app');
        }
        pushEventToApi('dialogs:synced', { accountId, peerId });
        return;
      }

      if (cls === 'UpdateEditMessage' && update.message?.peerId?.userId) {
        const peerId = String(update.message.peerId.userId);
        if (isBetaEnv() && !isBetaTesterAllowed(peerId, { db })) return;
        const saved = upsertGramJsMessage(accountId, peerId, update.message);
        if (saved) pushEventToApi('message:edit', { accountId, peerId, message: saved });
        return;
      }

      if (cls === 'UpdateDeleteMessages' && Array.isArray(update.messages) && update.messages.length) {
        const ids = update.messages.map(Number).filter(Boolean);
        if (!ids.length) return;
        const ph = ids.map(() => '?').join(',');
        const affected = db
          .prepare(`SELECT DISTINCT peer_id FROM tg_messages WHERE account_id = ? AND telegram_msg_id IN (${ph})`)
          .all(accountId, ...ids);
        db.prepare(`UPDATE tg_messages SET is_deleted = 1 WHERE account_id = ? AND telegram_msg_id IN (${ph})`)
          .run(accountId, ...ids);
        for (const row of affected) {
          if (isBetaEnv() && !isBetaTesterAllowed(row.peer_id, { db })) continue;
          pushEventToApi('message:delete', { accountId, peerId: row.peer_id, messageIds: ids });
        }
        return;
      }

      if (cls === 'UpdateReadHistoryOutbox' && update.peer?.userId) {
        const peerId = String(update.peer.userId);
        if (isBetaEnv() && !isBetaTesterAllowed(peerId, { db })) return;
        const maxId = Number(update.maxId || 0);
        db.prepare(`UPDATE tg_dialogs SET last_read_outbox_max_id = MAX(last_read_outbox_max_id, ?) WHERE account_id = ? AND peer_id = ?`)
          .run(maxId, accountId, peerId);
        pushEventToApi('dialog:read_outbox', { accountId, peerId, maxId });
        return;
      }

      if (cls === 'UpdateReadHistoryInbox' && update.peer?.userId) {
        const peerId = String(update.peer.userId);
        if (isBetaEnv() && !isBetaTesterAllowed(peerId, { db })) return;
        const maxId = Number(update.maxId || 0);
        const stillUnread = Number(update.stillUnreadCount || 0);
        db.prepare(`UPDATE tg_dialogs SET last_read_inbox_max_id = MAX(last_read_inbox_max_id, ?), unread_count = ? WHERE account_id = ? AND peer_id = ?`)
          .run(maxId, stillUnread, accountId, peerId);
        pushEventToApi('dialog:read_inbox', { accountId, peerId, maxId, unreadCount: stillUnread });
        return;
      }

      if (cls === 'UpdateUserTyping' && update.userId) {
        const peerId = String(update.userId);
        if (isBetaEnv() && !isBetaTesterAllowed(peerId, { db })) return;
        const action = update.action?.className || 'SendMessageTypingAction';
        pushEventToApi('peer:typing', { accountId, peerId, action });
        return;
      }

      if (cls === 'UpdateUserStatus' && update.userId) {
        const peerId = String(update.userId);
        if (isBetaEnv() && !isBetaTesterAllowed(peerId, { db })) return;
        const { onlineStatus, lastSeenAt } = formatUserStatus(update.status);
        db.prepare(`UPDATE tg_dialogs SET online_status = ?, last_seen_at = COALESCE(?, last_seen_at) WHERE account_id = ? AND peer_id = ?`)
          .run(onlineStatus, lastSeenAt, accountId, peerId);
        pushEventToApi('peer:status', { accountId, peerId, onlineStatus, lastSeenAt });
        return;
      }

      if (cls === 'UpdateMessageReactions' && update.peer?.userId && update.msgId) {
        const peerId = String(update.peer.userId);
        if (isBetaEnv() && !isBetaTesterAllowed(peerId, { db })) return;
        const msgId = Number(update.msgId);
        const reactionsJson = serializeReactions(update.reactions);
        db.prepare(`UPDATE tg_messages SET reactions_json = ? WHERE account_id = ? AND peer_id = ? AND telegram_msg_id = ?`)
          .run(reactionsJson, accountId, peerId, msgId);
        pushEventToApi('message:reactions', { accountId, peerId, msgId, reactions: JSON.parse(reactionsJson) });
      }
    } catch {
      /* не роняем event loop */
    }
  });
}

// ---------------------------------------------------------------------------
// Регистрация HTTP-маршрутов /messenger/* на внутреннем Express-сервере userbot
// ---------------------------------------------------------------------------
export function registerMessengerBridgeRoutes(app, { accountManager, authFlow, checkSecret }) {
  app.use('/messenger', express.json({ limit: '20mb' }));

  const requireAcc = (req, res) => {
    const accountId = String(req.body?.account_id || req.query?.account_id || '').trim();
    const acc = accountManager.getAccount(accountId || null);
    if (!acc || !acc.client?.connected) {
      res.status(503).json({ ok: false, error: 'account_not_connected' });
      return null;
    }
    return acc;
  };

  // --- Аккаунты ---
  app.get('/messenger/accounts', checkSecret, (_req, res) => {
    res.json({ ok: true, accounts: accountManager.listRuntimeAccounts() });
  });

  app.post('/messenger/accounts/:id/reconnect', checkSecret, async (req, res) => {
    try {
      const row = db.prepare(`SELECT * FROM tg_accounts WHERE id = ?`).get(req.params.id);
      if (!row) return res.status(404).json({ ok: false, error: 'account_not_found' });
      await accountManager.connectAccountByRow(row);
      res.json({ ok: true, accounts: accountManager.listRuntimeAccounts() });
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(err?.message || err) });
    }
  });

  app.patch('/messenger/accounts/:id', checkSecret, async (req, res) => {
    try {
      const row = db.prepare(`SELECT * FROM tg_accounts WHERE id = ?`).get(req.params.id);
      if (!row) return res.status(404).json({ ok: false, error: 'account_not_found' });
      const { label, proxy, is_default } = req.body || {};
      if (typeof label === 'string') {
        db.prepare(`UPDATE tg_accounts SET label = ?, updated_at = DATETIME('now') WHERE id = ?`)
          .run(label.trim(), row.id);
      }
      if (is_default === true) {
        db.prepare(`UPDATE tg_accounts SET is_default = 0`).run();
        db.prepare(`UPDATE tg_accounts SET is_default = 1 WHERE id = ?`).run(row.id);
      }
      if (proxy !== undefined) {
        const encProxy = proxy ? encryptJson(normalizeProxyConfig(proxy)) : null;
        db.prepare(`UPDATE tg_accounts SET proxy_encrypted = ?, updated_at = DATETIME('now') WHERE id = ?`)
          .run(encProxy, row.id);
        const updated = db.prepare(`SELECT * FROM tg_accounts WHERE id = ?`).get(row.id);
        await accountManager.connectAccountByRow(updated);
      }
      res.json({ ok: true, accounts: accountManager.listRuntimeAccounts() });
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(err?.message || err) });
    }
  });

  app.delete('/messenger/accounts/:id', checkSecret, async (req, res) => {
    try {
      await accountManager.disconnectAccount(req.params.id);
      db.prepare(`UPDATE tg_accounts SET is_active = 0, status = 'disconnected' WHERE id = ?`).run(req.params.id);
      res.json({ ok: true, accounts: accountManager.listRuntimeAccounts() });
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(err?.message || err) });
    }
  });

  // --- Авторизация QR / Phone / 2FA ---
  app.post('/messenger/auth/qr/start', checkSecret, async (req, res) => {
    try {
      const data = await authFlow.startQrLogin(req.body || {});
      res.json(data);
    } catch (err) {
      res.status(err.status || 500).json({ ok: false, error: err.message });
    }
  });

  app.get('/messenger/auth/qr/:authId', checkSecret, async (req, res) => {
    try {
      const data = await authFlow.getAuthStatus(req.params.authId);
      res.json(data);
    } catch (err) {
      res.status(err.status || 500).json({ ok: false, error: err.message });
    }
  });

  app.post('/messenger/auth/phone/start', checkSecret, async (req, res) => {
    try {
      const data = await authFlow.startPhoneLogin(req.body || {});
      res.json(data);
    } catch (err) {
      res.status(err.status || 500).json({ ok: false, error: err.message });
    }
  });

  app.post('/messenger/auth/phone/verify', checkSecret, async (req, res) => {
    try {
      const data = await authFlow.verifyPhoneCode(req.body?.authId, req.body?.code);
      res.json(data);
    } catch (err) {
      res.status(err.status || 500).json({ ok: false, error: err.message });
    }
  });

  app.post('/messenger/auth/2fa', checkSecret, async (req, res) => {
    try {
      const data = await authFlow.submit2faPassword(req.body?.authId, req.body?.password);
      res.json(data);
    } catch (err) {
      res.status(err.status || 500).json({ ok: false, error: err.message });
    }
  });

  // --- Диалоги: синк, догрузка, pin, archive, markRead ---
  app.post('/messenger/dialogs/sync', checkSecret, async (req, res) => {
    const acc = requireAcc(req, res);
    if (!acc) return;
    try {
      const limit = Math.min(Math.max(1, Number(req.body?.limit || 60)), 150);
      const archivedLimit = req.body?.archived_limit != null
        ? Math.min(Math.max(0, Number(req.body.archived_limit)), 60)
        : 20;
      const result = await syncAccountDialogs(acc, { limit, archivedLimit });
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(err?.message || err) });
    }
  });

  app.post('/messenger/dialogs/sync-more', checkSecret, async (req, res) => {
    const acc = requireAcc(req, res);
    if (!acc) return;
    try {
      const result = await syncMoreAccountDialogs(acc, {
        offsetDate: Number(req.body?.offset_date || 0),
        offsetId: Number(req.body?.offset_id || 0),
        archived: Boolean(req.body?.archived),
        limit: Math.min(Math.max(1, Number(req.body?.limit || 30)), 60),
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(err?.message || err) });
    }
  });

  app.post('/messenger/dialogs/pin', checkSecret, async (req, res) => {
    const acc = requireAcc(req, res);
    if (!acc) return;
    const { peer_id, pinned } = req.body || {};
    try {
      const peer = resolvePeer(acc, peer_id);
      await acc.client.invoke(
        new Api.messages.ToggleDialogPin({
          peer: new Api.InputDialogPeer({ peer }),
          pinned: Boolean(pinned),
        }),
      );
      db.prepare(`UPDATE tg_dialogs SET is_pinned = ? WHERE account_id = ? AND peer_id = ?`)
        .run(pinned ? 1 : 0, acc.id, String(peer_id));
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(err?.message || err) });
    }
  });

  app.post('/messenger/dialogs/archive', checkSecret, async (req, res) => {
    const acc = requireAcc(req, res);
    if (!acc) return;
    const { peer_id, archived } = req.body || {};
    try {
      const peer = resolvePeer(acc, peer_id);
      await acc.client.invoke(
        new Api.folders.EditPeerFolders({
          folderPeers: [new Api.InputFolderPeer({ peer, folderId: archived ? 1 : 0 })],
        }),
      );
      db.prepare(`UPDATE tg_dialogs SET is_archived = ? WHERE account_id = ? AND peer_id = ?`)
        .run(archived ? 1 : 0, acc.id, String(peer_id));
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(err?.message || err) });
    }
  });

  app.post('/messenger/dialogs/read', checkSecret, async (req, res) => {
    const acc = requireAcc(req, res);
    if (!acc) return;
    const { peer_id, max_id } = req.body || {};
    try {
      const peer = resolvePeer(acc, peer_id);
      await acc.client.invoke(new Api.messages.ReadHistory({ peer, maxId: Number(max_id || 0) }));
      db.prepare(`UPDATE tg_dialogs SET unread_count = 0, last_read_inbox_max_id = MAX(last_read_inbox_max_id, ?) WHERE account_id = ? AND peer_id = ?`)
        .run(Number(max_id || 0), acc.id, String(peer_id));
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(err?.message || err) });
    }
  });

  // --- История сообщений и поиск ---
  app.post('/messenger/messages/history', checkSecret, async (req, res) => {
    const acc = requireAcc(req, res);
    if (!acc) return;
    const { peer_id, offset_id = 0, limit = 30 } = req.body || {};
    const safeLimit = Math.min(Math.max(1, Number(limit || 30)), 100);
    const safeOffset = Number(offset_id || 0);
    const key = `${acc.id}:${peer_id}:${safeOffset}:${safeLimit}`;
    try {
      let task = inFlightHistoryFetches.get(key);
      if (!task) {
        task = (async () => {
          const peer = resolvePeer(acc, peer_id);
          const history = await acc.client.invoke(
            new Api.messages.GetHistory({
              peer,
              offsetId: safeOffset,
              limit: safeLimit,
            }),
          );
          const msgs = Array.isArray(history?.messages) ? history.messages : [];
          let fetchedCount = 0;
          const tx = db.transaction(() => {
            for (const m of msgs) {
              if (m.className === 'Message') {
                const s = upsertGramJsMessage(acc.id, String(peer_id), m);
                if (s) fetchedCount += 1;
              }
            }
          });
          tx();
          return { ok: true, fetched: fetchedCount, has_more: msgs.length >= safeLimit };
        })().finally(() => {
          inFlightHistoryFetches.delete(key);
        });
        inFlightHistoryFetches.set(key, task);
      }
      const result = await task;
      res.json(result);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(err?.message || err) });
    }
  });

  app.post('/messenger/messages/search', checkSecret, async (req, res) => {
    const acc = requireAcc(req, res);
    if (!acc) return;
    const { peer_id, q, limit = 30 } = req.body || {};
    try {
      const peer = resolvePeer(acc, peer_id);
      const result = await acc.client.invoke(
        new Api.messages.Search({
          peer,
          q: String(q || ''),
          filter: new Api.InputMessagesFilterEmpty(),
          minDate: 0,
          maxDate: 0,
          offsetId: 0,
          addOffset: 0,
          limit: Math.min(Number(limit || 30), 50),
          maxId: 0,
          minId: 0,
          hash: 0n,
        }),
      );
      const msgs = (result?.messages || [])
        .filter((m) => m.className === 'Message')
        .map((m) => upsertGramJsMessage(acc.id, String(peer_id), m))
        .filter(Boolean);
      res.json({ ok: true, messages: msgs });
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(err?.message || err) });
    }
  });

  // --- Отправка: текст, фото, голос, стикер, GIF ---
  app.post('/messenger/messages/send', checkSecret, async (req, res) => {
    const acc = requireAcc(req, res);
    if (!acc) return;
    const { peer_id, text, reply_to_msg_id, parse_mode, employee_id } = req.body || {};
    try {
      ensureOutgoingAllowedOrThrow(peer_id, 'messenger');
      await acc.rateLimitedDelay();
      const peer = resolvePeer(acc, peer_id);
      const sendOpts = buildUserbotSendOptions(String(text || ''), parse_mode === 'html' ? 'html' : null);
      if (reply_to_msg_id) sendOpts.replyTo = Number(reply_to_msg_id);
      const sent = await acc.client.sendMessage(peer, sendOpts);
      const saved = upsertGramJsMessage(acc.id, String(peer_id), sent, employee_id || null);
      if (saved) {
        db.prepare(`UPDATE tg_dialogs SET last_message_id = ?, last_message_text = ?, last_message_media_type = NULL, last_message_out = 1, last_message_at = ?, unread_count = 0, updated_at = DATETIME('now') WHERE account_id = ? AND peer_id = ?`)
          .run(saved.telegram_msg_id, saved.text, saved.created_at, acc.id, String(peer_id));
        pushEventToApi('message:new', { accountId: acc.id, peerId: String(peer_id), message: saved, unreadCount: 0 });
      }
      res.json({ ok: true, message: saved });
    } catch (err) {
      res.status(err.status || 500).json({ ok: false, error: redactSecrets(err?.errorMessage || err?.message || err) });
    }
  });

  app.post('/messenger/messages/photo', checkSecret, async (req, res) => {
    const acc = requireAcc(req, res);
    if (!acc) return;
    const { peer_id, image_base64, filename = 'photo.jpg', caption = '', reply_to_msg_id, employee_id } = req.body || {};
    try {
      ensureOutgoingAllowedOrThrow(peer_id, 'messenger');
      await acc.rateLimitedDelay();
      const buf = Buffer.from(String(image_base64 || '').replace(/^data:[^;]+;base64,/, ''), 'base64');
      if (!buf.length) return res.status(400).json({ ok: false, error: 'empty_photo' });
      const peer = resolvePeer(acc, peer_id);
      const extMatchIn = String(filename || '').match(/\.([a-z0-9]{2,5})$/i);
      const safeExt = extMatchIn && /^(jpg|jpeg|png|webp|gif)$/i.test(extMatchIn[1]) ? extMatchIn[1].toLowerCase() : 'jpg';
      const safePhotoName = `photo.${safeExt}`;
      const file = new CustomFile(safePhotoName, buf.length, '', buf);
      const sent = await acc.client.sendFile(peer, {
        file,
        caption: String(caption || ''),
        replyTo: reply_to_msg_id ? Number(reply_to_msg_id) : undefined,
      });
      const saved = upsertGramJsMessage(acc.id, String(peer_id), sent, employee_id || null);
      if (saved) {
        // Сразу кэшируем отправленное фото на диск — браузер получит его за <1мс без перекачивания из Telegram
        saveLocalMediaCache(acc.id, String(peer_id), saved.telegram_msg_id, buf, safeExt);
        if (!saved.media_type) {
          saved.media_type = 'photo';
          db.prepare(`UPDATE tg_messages SET media_type = 'photo' WHERE account_id = ? AND peer_id = ? AND telegram_msg_id = ?`)
            .run(acc.id, String(peer_id), saved.telegram_msg_id);
        }
        db.prepare(`UPDATE tg_dialogs SET last_message_id = ?, last_message_text = ?, last_message_media_type = ?, last_message_out = 1, last_message_at = ?, unread_count = 0, updated_at = DATETIME('now') WHERE account_id = ? AND peer_id = ?`)
          .run(saved.telegram_msg_id, saved.text || '', saved.media_type || 'photo', saved.created_at, acc.id, String(peer_id));
        pushEventToApi('message:new', { accountId: acc.id, peerId: String(peer_id), message: saved, unreadCount: 0 });
      }
      res.json({ ok: true, message: saved });
    } catch (err) {
      res.status(err.status || 500).json({ ok: false, error: redactSecrets(err?.errorMessage || err?.message || err) });
    }
  });

  app.post('/messenger/messages/file', checkSecret, async (req, res) => {
    const acc = requireAcc(req, res);
    if (!acc) return;
    const {
      peer_id,
      file_base64,
      filename = 'file.bin',
      mime_type = '',
      caption = '',
      reply_to_msg_id,
      force_document = false,
      employee_id,
    } = req.body || {};
    try {
      ensureOutgoingAllowedOrThrow(peer_id, 'messenger');
      await acc.rateLimitedDelay();
      const buf = Buffer.from(String(file_base64 || '').replace(/^data:[^;]+;base64,/, ''), 'base64');
      if (!buf.length) return res.status(400).json({ ok: false, error: 'empty_file' });
      const safeName = String(filename || 'file.bin').replace(/[/\\]/g, '_');
      const peer = resolvePeer(acc, peer_id);
      const file = new CustomFile(safeName, buf.length, '', buf);
      const isMediaNative = /^image\/|^video\//i.test(String(mime_type || ''));
      const isVideo = /^video\//i.test(String(mime_type || ''));
      const sent = await acc.client.sendFile(peer, {
        file,
        caption: String(caption || ''),
        forceDocument: Boolean(force_document || !isMediaNative),
        supportsStreaming: isVideo,
        replyTo: reply_to_msg_id ? Number(reply_to_msg_id) : undefined,
      });
      const saved = upsertGramJsMessage(acc.id, String(peer_id), sent, employee_id || null);
      if (saved) {
        const extMatch = safeName.match(/\.([a-z0-9]{1,8})$/i);
        saveLocalMediaCache(acc.id, String(peer_id), saved.telegram_msg_id, buf, extMatch ? extMatch[1] : 'bin');
        db.prepare(`UPDATE tg_dialogs SET last_message_id = ?, last_message_text = ?, last_message_media_type = ?, last_message_out = 1, last_message_at = ?, unread_count = 0, updated_at = DATETIME('now') WHERE account_id = ? AND peer_id = ?`)
          .run(saved.telegram_msg_id, saved.text || '', saved.media_type || 'document', saved.created_at, acc.id, String(peer_id));
        pushEventToApi('message:new', { accountId: acc.id, peerId: String(peer_id), message: saved, unreadCount: 0 });
      }
      res.json({ ok: true, message: saved });
    } catch (err) {
      res.status(err.status || 500).json({ ok: false, error: redactSecrets(err?.errorMessage || err?.message || err) });
    }
  });

  app.post('/messenger/messages/voice', checkSecret, async (req, res) => {
    const acc = requireAcc(req, res);
    if (!acc) return;
    const { peer_id, audio_base64, duration = 1, reply_to_msg_id, employee_id } = req.body || {};
    try {
      ensureOutgoingAllowedOrThrow(peer_id, 'messenger');
      await acc.rateLimitedDelay();
      const buf = Buffer.from(String(audio_base64 || '').replace(/^data:[^;]+;base64,/, ''), 'base64');
      if (!buf.length) return res.status(400).json({ ok: false, error: 'empty_voice' });
      const peer = resolvePeer(acc, peer_id);
      const file = new CustomFile('voice.ogg', buf.length, '', buf);
      const sent = await acc.client.sendFile(peer, {
        file,
        voiceNote: true,
        attributes: [
          new Api.DocumentAttributeAudio({
            voice: true,
            duration: Math.max(1, Math.round(Number(duration) || 1)),
          }),
        ],
        replyTo: reply_to_msg_id ? Number(reply_to_msg_id) : undefined,
      });
      const saved = upsertGramJsMessage(acc.id, String(peer_id), sent, employee_id || null);
      if (saved) {
        saveLocalMediaCache(acc.id, String(peer_id), saved.telegram_msg_id, buf, 'ogg');
        db.prepare(`UPDATE tg_dialogs SET last_message_id = ?, last_message_text = '', last_message_media_type = 'voice', last_message_out = 1, last_message_at = ?, unread_count = 0, updated_at = DATETIME('now') WHERE account_id = ? AND peer_id = ?`)
          .run(saved.telegram_msg_id, saved.created_at, acc.id, String(peer_id));
        pushEventToApi('message:new', { accountId: acc.id, peerId: String(peer_id), message: saved, unreadCount: 0 });
      }
      res.json({ ok: true, message: saved });
    } catch (err) {
      res.status(err.status || 500).json({ ok: false, error: redactSecrets(err?.errorMessage || err?.message || err) });
    }
  });

  app.post('/messenger/messages/document-send', checkSecret, async (req, res) => {
    const acc = requireAcc(req, res);
    if (!acc) return;
    const { peer_id, document_id, access_hash, file_reference_b64, reply_to_msg_id, employee_id } = req.body || {};
    try {
      ensureOutgoingAllowedOrThrow(peer_id, 'messenger');
      await acc.rateLimitedDelay();
      const peer = resolvePeer(acc, peer_id);
      const inputDoc = new Api.InputDocument({
        id: BigInt(document_id),
        accessHash: BigInt(access_hash),
        fileReference: Buffer.from(String(file_reference_b64 || ''), 'base64'),
      });
      const sent = await acc.client.sendFile(peer, {
        file: inputDoc,
        replyTo: reply_to_msg_id ? Number(reply_to_msg_id) : undefined,
      });
      const saved = upsertGramJsMessage(acc.id, String(peer_id), sent, employee_id || null);
      if (saved) {
        db.prepare(`UPDATE tg_dialogs SET last_message_id = ?, last_message_text = ?, last_message_media_type = ?, last_message_out = 1, last_message_at = ?, unread_count = 0, updated_at = DATETIME('now') WHERE account_id = ? AND peer_id = ?`)
          .run(saved.telegram_msg_id, saved.text || '', saved.media_type || 'document', saved.created_at, acc.id, String(peer_id));
        pushEventToApi('message:new', { accountId: acc.id, peerId: String(peer_id), message: saved, unreadCount: 0 });
      }
      res.json({ ok: true, message: saved });
    } catch (err) {
      res.status(err.status || 500).json({ ok: false, error: redactSecrets(err?.errorMessage || err?.message || err) });
    }
  });

  // --- Редактирование, удаление, реакции, typing ---
  app.post('/messenger/messages/edit', checkSecret, async (req, res) => {
    const acc = requireAcc(req, res);
    if (!acc) return;
    const { peer_id, msg_id, text } = req.body || {};
    try {
      const peer = resolvePeer(acc, peer_id);
      await acc.client.editMessage(peer, { message: Number(msg_id), text: String(text || '') });
      db.prepare(`UPDATE tg_messages SET text = ?, is_edited = 1 WHERE account_id = ? AND peer_id = ? AND telegram_msg_id = ?`)
        .run(String(text || ''), acc.id, String(peer_id), Number(msg_id));
      pushEventToApi('message:edit', {
        accountId: acc.id,
        peerId: String(peer_id),
        message: { telegram_msg_id: Number(msg_id), text: String(text || ''), is_edited: true },
      });
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(err?.errorMessage || err?.message || err) });
    }
  });

  app.post('/messenger/messages/forward', checkSecret, async (req, res) => {
    const acc = requireAcc(req, res);
    if (!acc) return;
    const { from_peer_id, to_peer_id, msg_ids } = req.body || {};
    try {
      ensureOutgoingAllowedOrThrow(to_peer_id, 'forward');
      const ids = (Array.isArray(msg_ids) ? msg_ids : [msg_ids]).map(Number).filter(Boolean);
      if (!ids.length) return res.status(400).json({ ok: false, error: 'msg_ids_required' });
      await acc.rateLimitedDelay();
      const fromPeer = resolvePeer(acc, from_peer_id);
      const toPeer = resolvePeer(acc, to_peer_id);
      await acc.client.forwardMessages(toPeer, { messages: ids, fromPeer });
      pushEventToApi('dialogs:synced', { accountId: acc.id, peerId: String(to_peer_id) });
      res.json({ ok: true, forwarded: ids.length });
    } catch (err) {
      res.status(err.status || 500).json({ ok: false, error: redactSecrets(err?.errorMessage || err?.message || err) });
    }
  });

  app.post('/messenger/dialogs/resolve', checkSecret, async (req, res) => {
    const acc = requireAcc(req, res);
    if (!acc) return;
    const rawQuery = String(req.body?.query || '').trim();
    if (!rawQuery) return res.status(400).json({ ok: false, error: 'query_required' });
    try {
      let user = null;
      const cleanedPhone = rawQuery.replace(/[\s()-]/g, '');
      if (/^\+?\d{7,15}$/.test(cleanedPhone)) {
        const imported = await acc.client.invoke(
          new Api.contacts.ImportContacts({
            contacts: [
              new Api.InputPhoneContact({
                clientId: BigInt(Date.now()),
                phone: cleanedPhone,
                firstName: cleanedPhone,
                lastName: '',
              }),
            ],
          }),
        );
        user = (imported?.users || [])[0] || null;
      } else {
        const username = rawQuery.replace(/^@/, '').replace(/^https?:\/\/t\.me\//i, '').trim();
        if (!username) return res.status(400).json({ ok: false, error: 'invalid_username' });
        const resolved = await acc.client.invoke(new Api.contacts.ResolveUsername({ username }));
        user = (resolved?.users || [])[0] || null;
      }
      if (!user?.id) {
        return res.status(404).json({ ok: false, error: 'user_not_found' });
      }
      const peerId = String(user.id);
      const customer = stmtFindCustomerByTg.get(peerId);
      const title = [user.firstName, user.lastName].filter(Boolean).join(' ')
        || (user.username ? `@${user.username}` : `ID ${peerId}`);
      const { onlineStatus, lastSeenAt } = formatUserStatus(user.status);
      stmtUpsertDialog.run(
        acc.id,
        peerId,
        user.accessHash ? String(user.accessHash) : null,
        customer?.id || null,
        title,
        user.username || null,
        user.phone || null,
        0,
        0,
        0,
        null,
        null,
        null,
        0,
        new Date().toISOString().replace('T', ' ').slice(0, 19),
        0,
        0,
        onlineStatus,
        lastSeenAt,
        extractEntityHasPhoto(user),
      );
      pushEventToApi('dialogs:synced', { accountId: acc.id, peerId });
      res.json({
        ok: true,
        peer_id: peerId,
        title,
        username: user.username || null,
      });
    } catch (err) {
      res.status(err.status || 400).json({ ok: false, error: redactSecrets(err?.errorMessage || err?.message || err) });
    }
  });

  app.post('/messenger/dialogs/delete-history', checkSecret, async (req, res) => {
    const acc = requireAcc(req, res);
    if (!acc) return;
    const { peer_id, revoke = false } = req.body || {};
    try {
      const peer = resolvePeer(acc, peer_id);
      await acc.client.invoke(
        new Api.messages.DeleteHistory({
          justClear: false,
          revoke: Boolean(revoke),
          peer,
          maxId: 0,
        }),
      );
      db.prepare(`DELETE FROM tg_messages WHERE account_id = ? AND peer_id = ?`).run(acc.id, String(peer_id));
      db.prepare(`DELETE FROM tg_dialogs WHERE account_id = ? AND peer_id = ?`).run(acc.id, String(peer_id));
      pushEventToApi('dialogs:synced', { accountId: acc.id, peerId: String(peer_id) });
      res.json({ ok: true, revoked: Boolean(revoke) });
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(err?.errorMessage || err?.message || err) });
    }
  });

  function ensurePermanentCrmBlockForPeer(peerId, usernameHint = null, actor = 'telegram_sync') {
    try {
      const customer = db.prepare(`SELECT id, telegram_username FROM customers WHERE telegram_id = ? AND deleted_at IS NULL LIMIT 1`).get(String(peerId));
      if (customer?.id) {
        if (getActiveBlockForCustomerId(customer.id)) return { alreadyBlocked: true, kind: 'active' };
        createBlock({
          customer_id: customer.id,
          block_until: null, // Навсегда
          reason: 'Заблокирован в Telegram',
          blocked_by: actor,
          block_type: 'full',
          replace: false,
        });
        return { created: true, kind: 'active', customer_id: customer.id };
      }
      const dlg = db.prepare(`SELECT username FROM tg_dialogs WHERE peer_id = ? AND username IS NOT NULL LIMIT 1`).get(String(peerId));
      const uname = usernameHint || dlg?.username || null;
      if (uname) {
        if (getPendingBanForUsername(uname)) return { alreadyBlocked: true, kind: 'pending' };
        createBlock({
          telegram_username: uname,
          block_until: null, // Навсегда
          reason: 'Заблокирован в Telegram',
          blocked_by: actor,
          block_type: 'full',
          replace: false,
        });
        return { created: true, kind: 'pending', telegram_username: uname };
      }
      return { skipped: true };
    } catch (err) {
      return { skipped: true, error: err?.message };
    }
  }

  app.post('/messenger/peer/block', checkSecret, async (req, res) => {
    const acc = requireAcc(req, res);
    if (!acc) return;
    const { peer_id, actor } = req.body || {};
    try {
      const peer = resolvePeer(acc, peer_id);
      await acc.client.invoke(new Api.contacts.Block({ id: peer }));
      db.prepare(`UPDATE tg_dialogs SET is_tg_blocked = 1, updated_at = DATETIME('now') WHERE account_id = ? AND peer_id = ?`)
        .run(acc.id, String(peer_id));
      const crmBlock = ensurePermanentCrmBlockForPeer(peer_id, null, actor || 'messenger_ui');
      pushEventToApi('dialogs:synced', { accountId: acc.id, peerId: String(peer_id) });
      res.json({ ok: true, blocked: true, crm_block: crmBlock });
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(err?.errorMessage || err?.message || err) });
    }
  });

  app.post('/messenger/peer/unblock', checkSecret, async (req, res) => {
    const acc = requireAcc(req, res);
    if (!acc) return;
    const { peer_id } = req.body || {};
    try {
      const peer = resolvePeer(acc, peer_id);
      await acc.client.invoke(new Api.contacts.Unblock({ id: peer }));
      db.prepare(`UPDATE tg_dialogs SET is_tg_blocked = 0, updated_at = DATETIME('now') WHERE account_id = ? AND peer_id = ?`)
        .run(acc.id, String(peer_id));
      pushEventToApi('dialogs:synced', { accountId: acc.id, peerId: String(peer_id) });
      res.json({ ok: true, blocked: false });
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(err?.errorMessage || err?.message || err) });
    }
  });

  app.post('/messenger/blocks/sync', checkSecret, async (req, res) => {
    const acc = requireAcc(req, res);
    if (!acc) return;
    try {
      let offset = 0;
      const limit = 100;
      let totalBlocked = 0;
      let crmCreated = 0;
      let crmAlready = 0;

      for (let page = 0; page < 10; page++) {
        const result = await acc.client.invoke(new Api.contacts.GetBlocked({ offset, limit }));
        const users = Array.isArray(result?.users) ? result.users : [];
        const blockedList = Array.isArray(result?.blocked) ? result.blocked : [];
        if (!blockedList.length && !users.length) break;

        const userMap = new Map();
        for (const u of users) {
          if (u?.id) userMap.set(String(u.id), u);
        }

        for (const b of blockedList) {
          const uid = b?.peerId?.userId ? String(b.peerId.userId) : (b?.userId ? String(b.userId) : null);
          if (!uid) continue;
          totalBlocked += 1;
          db.prepare(`UPDATE tg_dialogs SET is_tg_blocked = 1, updated_at = DATETIME('now') WHERE account_id = ? AND peer_id = ?`)
            .run(acc.id, uid);
          const u = userMap.get(uid);
          const resBlock = ensurePermanentCrmBlockForPeer(uid, u?.username || null, 'telegram_blocked_sync');
          if (resBlock?.created) crmCreated += 1;
          else if (resBlock?.alreadyBlocked) crmAlready += 1;
        }

        if (blockedList.length < limit) break;
        offset += blockedList.length;
      }

      pushEventToApi('dialogs:synced', { accountId: acc.id });
      res.json({ ok: true, total_blocked_tg: totalBlocked, crm_created: crmCreated, crm_already_blocked: crmAlready });
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(err?.errorMessage || err?.message || err) });
    }
  });

  app.post('/messenger/messages/pin', checkSecret, async (req, res) => {
    const acc = requireAcc(req, res);
    if (!acc) return;
    const { peer_id, msg_id, unpin = false } = req.body || {};
    try {
      const peer = resolvePeer(acc, peer_id);
      await acc.client.invoke(
        new Api.messages.UpdatePinnedMessage({
          peer,
          id: Number(msg_id),
          unpin: Boolean(unpin),
          silent: true,
        }),
      );
      if (unpin) {
        db.prepare(`UPDATE tg_dialogs SET pinned_msg_id = NULL, pinned_msg_text = NULL, updated_at = DATETIME('now') WHERE account_id = ? AND peer_id = ?`)
          .run(acc.id, String(peer_id));
      } else {
        const msgRow = db.prepare(`SELECT text, media_type FROM tg_messages WHERE account_id = ? AND peer_id = ? AND telegram_msg_id = ?`)
          .get(acc.id, String(peer_id), Number(msg_id));
        const preview = msgRow?.text || (msgRow?.media_type ? `[${msgRow.media_type}]` : `Сообщение #${msg_id}`);
        db.prepare(`UPDATE tg_dialogs SET pinned_msg_id = ?, pinned_msg_text = ?, updated_at = DATETIME('now') WHERE account_id = ? AND peer_id = ?`)
          .run(Number(msg_id), String(preview).slice(0, 140), acc.id, String(peer_id));
      }
      pushEventToApi('dialogs:synced', { accountId: acc.id, peerId: String(peer_id) });
      res.json({ ok: true, pinned_msg_id: unpin ? null : Number(msg_id) });
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(err?.errorMessage || err?.message || err) });
    }
  });

  app.post('/messenger/messages/delete', checkSecret, async (req, res) => {
    const acc = requireAcc(req, res);
    if (!acc) return;
    const { peer_id, msg_ids, revoke = true } = req.body || {};
    try {
      const ids = (Array.isArray(msg_ids) ? msg_ids : [msg_ids]).map(Number).filter(Boolean);
      const peer = resolvePeer(acc, peer_id);
      await acc.client.deleteMessages(peer, ids, { revoke: Boolean(revoke) });
      const ph = ids.map(() => '?').join(',');
      db.prepare(`UPDATE tg_messages SET is_deleted = 1 WHERE account_id = ? AND peer_id = ? AND telegram_msg_id IN (${ph})`)
        .run(acc.id, String(peer_id), ...ids);
      pushEventToApi('message:delete', { accountId: acc.id, peerId: String(peer_id), messageIds: ids });
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(err?.errorMessage || err?.message || err) });
    }
  });

  app.post('/messenger/messages/react', checkSecret, async (req, res) => {
    const acc = requireAcc(req, res);
    if (!acc) return;
    const { peer_id, msg_id, emoticon } = req.body || {};
    try {
      const peer = resolvePeer(acc, peer_id);
      const reaction = emoticon ? [new Api.ReactionEmoji({ emoticon: String(emoticon) })] : [];
      const resUpdates = await acc.client.invoke(
        new Api.messages.SendReaction({
          peer,
          msgId: Number(msg_id),
          reaction,
        }),
      );
      const updatesList = Array.isArray(resUpdates?.updates) ? resUpdates.updates : [];
      const reactionUpd = updatesList.find((u) => u?.className === 'UpdateMessageReactions');
      let reactions = null;
      if (reactionUpd?.reactions) {
        const reactionsJson = serializeReactions(reactionUpd.reactions);
        db.prepare(`UPDATE tg_messages SET reactions_json = ? WHERE account_id = ? AND peer_id = ? AND telegram_msg_id = ?`)
          .run(reactionsJson, acc.id, String(peer_id), Number(msg_id));
        reactions = JSON.parse(reactionsJson);
        pushEventToApi('message:reactions', { accountId: acc.id, peerId: String(peer_id), msgId: Number(msg_id), reactions });
      }
      res.json({ ok: true, reactions });
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(err?.errorMessage || err?.message || err) });
    }
  });

  app.post('/messenger/messages/typing', checkSecret, async (req, res) => {
    const acc = requireAcc(req, res);
    if (!acc) return;
    const { peer_id, action = 'typing' } = req.body || {};
    try {
      const peer = resolvePeer(acc, peer_id);
      const tgAction = action === 'record_voice'
        ? new Api.SendMessageRecordAudioAction()
        : action === 'cancel'
          ? new Api.SendMessageCancelAction()
          : new Api.SendMessageTypingAction();
      await acc.client.invoke(new Api.messages.SetTyping({ peer, action: tgAction }));
      res.json({ ok: true });
    } catch {
      res.json({ ok: false });
    }
  });

  // --- Быстрые ответы Telegram Business (per-account, с дедупликацией и 15-мин кэшем) ---
  app.get('/messenger/quick-replies', checkSecret, async (req, res) => {
    const acc = requireAcc(req, res);
    if (!acc) return;
    const force = req.query.refresh === '1';
    if (!force && acc.quickRepliesCache.items && Date.now() < acc.quickRepliesCache.expiresAt) {
      return res.json({ ok: true, items: acc.quickRepliesCache.items, cached: true });
    }
    try {
      let task = !force ? inFlightQuickReplies.get(acc.id) : null;
      if (!task) {
        task = (async () => {
          const list = await listQuickReplies(acc.client);
          const enriched = [];
          for (const item of list.slice(0, 40)) {
            const text = await readQuickReplyText(acc.client, item.topMessage, item.id);
            enriched.push({ ...item, text });
          }
          acc.quickRepliesCache = { items: enriched, expiresAt: Date.now() + 15 * 60 * 1000 };
          return enriched;
        })().finally(() => {
          inFlightQuickReplies.delete(acc.id);
        });
        inFlightQuickReplies.set(acc.id, task);
      }
      const items = await task;
      res.json({ ok: true, items });
    } catch (err) {
      res.json({ ok: true, items: [], note: redactSecrets(err?.message || err) });
    }
  });

  app.post('/messenger/quick-replies/send', checkSecret, async (req, res) => {
    const acc = requireAcc(req, res);
    if (!acc) return;
    const { peer_id, shortcut_id, shortcut_count = 1 } = req.body || {};
    try {
      ensureOutgoingAllowedOrThrow(peer_id, 'messenger');
      await acc.rateLimitedDelay();
      const peer = resolvePeer(acc, peer_id);
      const result = await sendQuickReply({
        client: acc.client,
        peer,
        shortcut: { id: Number(shortcut_id), count: Number(shortcut_count) || 1 },
        idempotencyKey: `crm-qr-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(err.status || 500).json({ ok: false, error: redactSecrets(err?.errorMessage || err?.message || err) });
    }
  });

  // --- Стикеры и сохранённые GIF ---
  app.get('/messenger/stickers', checkSecret, async (req, res) => {
    const acc = requireAcc(req, res);
    if (!acc) return;
    if (acc.stickersCache.items && Date.now() < acc.stickersCache.expiresAt) {
      return res.json({ ok: true, sets: acc.stickersCache.items });
    }
    try {
      const allSets = await acc.client.invoke(new Api.messages.GetAllStickers({ hash: 0n }));
      const sets = [];
      for (const s of (allSets?.sets || []).slice(0, 8)) {
        const full = await acc.client.invoke(
          new Api.messages.GetStickerSet({
            stickerset: new Api.InputStickerSetID({ id: s.id, accessHash: s.accessHash }),
            hash: 0,
          }),
        );
        const docs = (full?.documents || []).slice(0, 24).map((d) => {
          const stAttr = (d.attributes || []).find((a) => a.className === 'DocumentAttributeSticker');
          return {
            id: String(d.id),
            access_hash: String(d.accessHash),
            file_reference_b64: Buffer.from(d.fileReference || []).toString('base64'),
            alt: stAttr?.alt || '',
            mime_type: d.mimeType || 'image/webp',
          };
        });
        sets.push({ id: String(s.id), title: s.title, stickers: docs });
      }
      acc.stickersCache = { items: sets, expiresAt: Date.now() + 15 * 60 * 1000 };
      res.json({ ok: true, sets });
    } catch (err) {
      res.json({ ok: true, sets: [], note: redactSecrets(err?.message || err) });
    }
  });

  app.get('/messenger/gifs', checkSecret, async (req, res) => {
    const acc = requireAcc(req, res);
    if (!acc) return;
    if (acc.gifsCache.items && Date.now() < acc.gifsCache.expiresAt) {
      return res.json({ ok: true, gifs: acc.gifsCache.items });
    }
    try {
      const saved = await acc.client.invoke(new Api.messages.GetSavedGifs({ hash: 0n }));
      const gifs = (saved?.gifs || []).slice(0, 30).map((d) => ({
        id: String(d.id),
        access_hash: String(d.accessHash),
        file_reference_b64: Buffer.from(d.fileReference || []).toString('base64'),
        mime_type: d.mimeType || 'video/mp4',
      }));
      acc.gifsCache = { items: gifs, expiresAt: Date.now() + 10 * 60 * 1000 };
      res.json({ ok: true, gifs });
    } catch (err) {
      res.json({ ok: true, gifs: [], note: redactSecrets(err?.message || err) });
    }
  });

  // --- Скачивание медиа и аватарок с кэшем на диск и дедупликацией in-flight ---
  app.post('/messenger/media/download', checkSecret, async (req, res) => {
    const acc = requireAcc(req, res);
    if (!acc) return;
    const { peer_id, msg_id } = req.body || {};
    try {
      const result = await downloadAndCacheMedia(acc, String(peer_id), Number(msg_id));
      res.json({ ok: true, file_path: result.file_path, media_type: result.media_type });
    } catch (err) {
      res.status(err.status || 500).json({ ok: false, error: redactSecrets(err?.message || err) });
    }
  });

  const avatarMissCache = new Map();

  app.post('/messenger/avatar/download', checkSecret, async (req, res) => {
    const acc = requireAcc(req, res);
    if (!acc) return;
    const peerId = String(req.body?.peer_id || '').trim();
    if (!peerId) return res.status(400).json({ ok: false, error: 'missing_peer_id' });
    const missKey = `${acc.id}:${peerId}`;
    const missUntil = avatarMissCache.get(missKey) || 0;
    if (missUntil > Date.now()) {
      return res.status(404).json({ ok: false, error: 'no_avatar' });
    }

    // Если в БД уже известно, что у контакта нет фото — не дёргаем Telegram API
    const dlgMeta = db
      .prepare(`SELECT has_photo, avatar_path FROM tg_dialogs WHERE account_id = ? AND peer_id = ?`)
      .get(acc.id, peerId);
    if (dlgMeta && dlgMeta.has_photo === 0) {
      return res.status(404).json({ ok: false, error: 'no_avatar' });
    }

    const dir = path.join(MEDIA_ROOT, acc.id, 'avatars');
    const filePath = path.join(dir, `${peerId.replace(/[^0-9a-z_-]/gi, '')}.jpg`);
    if (fs.existsSync(filePath)) {
      return res.json({ ok: true, file_path: filePath });
    }

    try {
      let task = inFlightAvatarDownloads.get(missKey);
      if (!task) {
        task = avatarDownloadLimiter(async () => {
          fs.mkdirSync(dir, { recursive: true });
          if (fs.existsSync(filePath)) return filePath;
          const peer = resolvePeer(acc, peerId);
          const buf = await acc.client.downloadProfilePhoto(peer, { isBig: false });
          if (!buf || !buf.length) {
            avatarMissCache.set(missKey, Date.now() + 60 * 60 * 1000);
            db.prepare(`UPDATE tg_dialogs SET has_photo = 0 WHERE account_id = ? AND peer_id = ?`)
              .run(acc.id, peerId);
            return null;
          }
          fs.writeFileSync(filePath, buf);
          db.prepare(`UPDATE tg_dialogs SET avatar_path = ?, has_photo = 1 WHERE account_id = ? AND peer_id = ?`)
            .run(filePath, acc.id, peerId);
          return filePath;
        }).finally(() => {
          inFlightAvatarDownloads.delete(missKey);
        });
        inFlightAvatarDownloads.set(missKey, task);
      }
      const savedPath = await task;
      if (!savedPath) {
        return res.status(404).json({ ok: false, error: 'no_avatar' });
      }
      res.json({ ok: true, file_path: savedPath });
    } catch {
      avatarMissCache.set(missKey, Date.now() + 15 * 60 * 1000);
      res.status(404).json({ ok: false, error: 'no_avatar' });
    }
  });

  app.post('/messenger/doc-thumb/download', checkSecret, async (req, res) => {
    const acc = requireAcc(req, res);
    if (!acc) return;
    const { document_id, access_hash, file_reference_b64, mime_type = 'image/webp' } = req.body || {};
    if (!document_id || !access_hash) return res.status(400).json({ ok: false, error: 'missing_doc_ref' });
    try {
      const dir = path.join(MEDIA_ROOT, acc.id, 'thumbs');
      fs.mkdirSync(dir, { recursive: true });
      const ext = mime_type === 'video/webm' ? 'webm' : mime_type === 'video/mp4' ? 'mp4' : 'webp';
      const safeId = String(document_id).replace(/[^0-9]/g, '');
      const filePath = path.join(dir, `${safeId}.${ext}`);
      if (fs.existsSync(filePath)) {
        return res.json({ ok: true, file_path: filePath });
      }
      const loc = new Api.InputDocumentFileLocation({
        id: BigInt(document_id),
        accessHash: BigInt(access_hash),
        fileReference: Buffer.from(String(file_reference_b64 || ''), 'base64'),
        thumbSize: '',
      });
      const buf = await acc.client.downloadFile(loc, {});
      if (!buf || !buf.length) return res.status(404).json({ ok: false, error: 'thumb_empty' });
      fs.writeFileSync(filePath, buf);
      res.json({ ok: true, file_path: filePath });
    } catch {
      res.status(404).json({ ok: false, error: 'thumb_unavailable' });
    }
  });

  app.get('/messenger/custom-emoji/sets', checkSecret, async (req, res) => {
    const acc = requireAcc(req, res);
    if (!acc) return;
    try {
      const emojiStickers = await acc.client.invoke(new Api.messages.GetEmojiStickers({ hash: 0n }));
      const sets = [];
      for (const s of (emojiStickers?.sets || []).slice(0, 6)) {
        const full = await acc.client.invoke(
          new Api.messages.GetStickerSet({
            stickerset: new Api.InputStickerSetID({ id: s.id, accessHash: s.accessHash }),
            hash: 0,
          }),
        );
        const items = (full?.documents || []).slice(0, 32).map((d) => {
          const ceAttr = (d.attributes || []).find((a) => a.className === 'DocumentAttributeCustomEmoji');
          return {
            id: String(d.id),
            alt: ceAttr?.alt || '✨',
            mime_type: d.mimeType || 'image/webp',
          };
        });
        if (items.length) sets.push({ id: String(s.id), title: s.title, emojis: items });
      }
      res.json({ ok: true, sets });
    } catch (err) {
      res.json({ ok: true, sets: [], note: redactSecrets(err?.message || err) });
    }
  });

  app.post('/messenger/custom-emoji/download', checkSecret, async (req, res) => {
    const acc = requireAcc(req, res);
    if (!acc) return;
    const { document_id } = req.body || {};
    if (!document_id) return res.status(400).json({ ok: false, error: 'missing_document_id' });
    try {
      const dir = path.join(MEDIA_ROOT, acc.id, 'custom-emoji');
      fs.mkdirSync(dir, { recursive: true });
      const safeId = String(document_id).replace(/[^0-9]/g, '');
      for (const ext of ['webp', 'webm']) {
        const p = path.join(dir, `${safeId}.${ext}`);
        if (fs.existsSync(p)) return res.json({ ok: true, file_path: p });
      }
      const docs = await acc.client.invoke(
        new Api.messages.GetCustomEmojiDocuments({ documentId: [BigInt(safeId)] }),
      );
      const doc = docs?.[0];
      if (!doc || !doc.id) return res.status(404).json({ ok: false, error: 'emoji_not_found' });
      const buf = await acc.client.downloadMedia(doc, {});
      if (!buf || !buf.length) return res.status(404).json({ ok: false, error: 'emoji_empty' });
      const ext = doc.mimeType === 'video/webm' ? 'webm' : 'webp';
      const filePath = path.join(dir, `${safeId}.${ext}`);
      fs.writeFileSync(filePath, buf);
      res.json({ ok: true, file_path: filePath });
    } catch {
      res.status(404).json({ ok: false, error: 'emoji_unavailable' });
    }
  });
}
