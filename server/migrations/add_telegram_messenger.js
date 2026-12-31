/**
 * Миграция: встроенный мульти-аккаунтный Telegram-клиент в CRM.
 *
 * Таблицы:
 *   tg_accounts           — подключённые Telegram-аккаунты (зашифрованные сессии и прокси)
 *   tg_dialogs            — кэш диалогов по аккаунтам + привязка к клиенту CRM
 *   tg_messages           — кэш истории сообщений (текст, медиа, реакции, reply, edit/delete)
 *   tg_folders            — кэш папок Telegram для каждого аккаунта
 *   tg_chat_tags          — кастомные CRM-теги чатов («Опт», «VIP», «Спорный» и т.д.)
 *   tg_dialog_tags        — связь диалог ↔ тег
 *   tg_crm_quick_replies  — CRM-шаблоны быстрых ответов с переменными ({имя}, {заказ}, {баланс})
 *
 * Без жёстких FK на customers/orders, чтобы удаление клиента никогда не ломало
 * PRAGMA foreign_key_check. Идемпотентна при повторных запусках.
 */
import { db } from '../db.js';

export function migrateTelegramMessenger() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS tg_accounts (
      id TEXT PRIMARY KEY,
      label TEXT NOT NULL DEFAULT '',
      telegram_user_id TEXT,
      username TEXT,
      first_name TEXT,
      last_name TEXT,
      phone TEXT,
      avatar_path TEXT,
      session_encrypted TEXT NOT NULL,
      proxy_encrypted TEXT,
      status TEXT NOT NULL DEFAULT 'disconnected',
      last_error TEXT,
      is_default INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (DATETIME('now')),
      updated_at TEXT NOT NULL DEFAULT (DATETIME('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_tg_accounts_active
      ON tg_accounts(is_active, is_default DESC, sort_order ASC);
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS tg_dialogs (
      account_id TEXT NOT NULL,
      peer_id TEXT NOT NULL,
      access_hash TEXT,
      customer_id TEXT,
      title TEXT NOT NULL DEFAULT '',
      username TEXT,
      phone TEXT,
      avatar_path TEXT,
      unread_count INTEGER NOT NULL DEFAULT 0,
      is_pinned INTEGER NOT NULL DEFAULT 0,
      is_archived INTEGER NOT NULL DEFAULT 0,
      folder_ids_json TEXT NOT NULL DEFAULT '[]',
      last_message_id INTEGER,
      last_message_text TEXT,
      last_message_media_type TEXT,
      last_message_out INTEGER NOT NULL DEFAULT 0,
      last_message_at TEXT,
      last_read_inbox_max_id INTEGER NOT NULL DEFAULT 0,
      last_read_outbox_max_id INTEGER NOT NULL DEFAULT 0,
      online_status TEXT,
      last_seen_at TEXT,
      updated_at TEXT NOT NULL DEFAULT (DATETIME('now')),
      PRIMARY KEY (account_id, peer_id)
    );
    CREATE INDEX IF NOT EXISTS idx_tg_dialogs_list
      ON tg_dialogs(account_id, is_archived, is_pinned DESC, last_message_at DESC);
    CREATE INDEX IF NOT EXISTS idx_tg_dialogs_customer
      ON tg_dialogs(customer_id);
    CREATE INDEX IF NOT EXISTS idx_tg_dialogs_unread
      ON tg_dialogs(account_id, is_archived, unread_count);
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS tg_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account_id TEXT NOT NULL,
      peer_id TEXT NOT NULL,
      telegram_msg_id INTEGER NOT NULL,
      direction TEXT NOT NULL,
      sender_id TEXT,
      text TEXT,
      entities_json TEXT,
      reply_to_msg_id INTEGER,
      media_type TEXT,
      media_meta_json TEXT,
      media_local_path TEXT,
      reactions_json TEXT NOT NULL DEFAULT '[]',
      is_edited INTEGER NOT NULL DEFAULT 0,
      is_deleted INTEGER NOT NULL DEFAULT 0,
      sent_by_employee_id TEXT,
      created_at TEXT NOT NULL DEFAULT (DATETIME('now')),
      UNIQUE (account_id, peer_id, telegram_msg_id)
    );
    CREATE INDEX IF NOT EXISTS idx_tg_messages_history
      ON tg_messages(account_id, peer_id, telegram_msg_id DESC);
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS tg_folders (
      account_id TEXT NOT NULL,
      folder_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      emoticon TEXT,
      include_peers_json TEXT NOT NULL DEFAULT '[]',
      sort_order INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (DATETIME('now')),
      PRIMARY KEY (account_id, folder_id)
    );
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS tg_chat_tags (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      color TEXT NOT NULL DEFAULT '#185dff',
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (DATETIME('now'))
    );

    CREATE TABLE IF NOT EXISTS tg_dialog_tags (
      account_id TEXT NOT NULL,
      peer_id TEXT NOT NULL,
      tag_id TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (DATETIME('now')),
      PRIMARY KEY (account_id, peer_id, tag_id)
    );
    CREATE INDEX IF NOT EXISTS idx_tg_dialog_tags_tag
      ON tg_dialog_tags(tag_id, account_id);
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS tg_crm_quick_replies (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      shortcut TEXT,
      body TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'general',
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (DATETIME('now')),
      updated_at TEXT NOT NULL DEFAULT (DATETIME('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_tg_crm_quick_replies_order
      ON tg_crm_quick_replies(is_active, sort_order ASC, created_at ASC);
  `);

  // Дефолтные теги и базовые CRM-шаблоны (только если таблицы пустые)
  const tagCount = db.prepare(`SELECT COUNT(*) AS cnt FROM tg_chat_tags`).get()?.cnt || 0;
  if (tagCount === 0) {
    const insertTag = db.prepare(
      `INSERT OR IGNORE INTO tg_chat_tags (id, name, color, sort_order) VALUES (?, ?, ?, ?)`,
    );
    insertTag.run('tag_vip', 'VIP', '#f59e0b', 1);
    insertTag.run('tag_wholesale', 'Опт', '#7c3aed', 2);
    insertTag.run('tag_payment', 'Ждёт оплаты', '#0ea5e9', 3);
    insertTag.run('tag_issue', 'Спорный', '#ef4444', 4);
  }

  const tplCount = db.prepare(`SELECT COUNT(*) AS cnt FROM tg_crm_quick_replies`).get()?.cnt || 0;
  if (tplCount === 0) {
    const insertTpl = db.prepare(
      `INSERT OR IGNORE INTO tg_crm_quick_replies (id, title, shortcut, body, category, sort_order)
       VALUES (?, ?, ?, ?, ?, ?)`,
    );
    insertTpl.run(
      'tpl_hello',
      'Приветствие',
      'привет',
      'Здравствуйте, {имя}! Чем могу помочь?',
      'general',
      1,
    );
    insertTpl.run(
      'tpl_order_ready',
      'Заказ готовится',
      'готовится',
      '{имя}, ваш заказ {заказ} уже в сборке. Как будет готов — сразу напишем!',
      'orders',
      2,
    );
    insertTpl.run(
      'tpl_cashback',
      'Баланс кэшбэка',
      'кэшбэк',
      'Сейчас на вашем балансе кэшбэка {баланс} BYN — можно списать при следующем заказе.',
      'loyalty',
      3,
    );
    insertTpl.run(
      'tpl_thanks',
      'Спасибо',
      'спасибо',
      'Спасибо за обращение! Если появятся вопросы — пишите в любое время.',
      'general',
      4,
    );
  }

  // Автоматизации мессенджера (нерабочее время, авто-теги, автоответ по слову, триггеры по статусу заказа)
  db.exec(`
    CREATE TABLE IF NOT EXISTS tg_automations (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      trigger_type TEXT NOT NULL,
      is_enabled INTEGER NOT NULL DEFAULT 0,
      account_id TEXT,
      config_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (DATETIME('now')),
      updated_at TEXT NOT NULL DEFAULT (DATETIME('now'))
    );

    CREATE TABLE IF NOT EXISTS tg_automation_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      rule_id TEXT NOT NULL,
      account_id TEXT,
      peer_id TEXT NOT NULL,
      action_summary TEXT,
      created_at TEXT NOT NULL DEFAULT (DATETIME('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_tg_automation_runs_lookup
      ON tg_automation_runs(rule_id, peer_id, created_at DESC);
  `);

  const autoCount = db.prepare(`SELECT COUNT(*) AS cnt FROM tg_automations`).get()?.cnt || 0;
  if (autoCount === 0) {
    const insAuto = db.prepare(
      `INSERT OR IGNORE INTO tg_automations (id, name, trigger_type, is_enabled, config_json) VALUES (?, ?, ?, ?, ?)`,
    );
    insAuto.run(
      'auto_off_hours',
      'Автоответ в нерабочее время',
      'off_hours',
      0,
      JSON.stringify({
        workStart: '10:30',
        workEnd: '21:00',
        cooldownHours: 6,
        replyText: 'Здравствуйте! Сейчас нерабочее время (мы работаем с 10:30 до 21:00). Ответим вам сразу после открытия!',
      }),
    );
    insAuto.run(
      'auto_tag_wholesale',
      'Авто-тег «Опт» по ключевым словам',
      'keyword_tag',
      0,
      JSON.stringify({
        keywords: ['опт', 'оптом', 'прайс'],
        tagId: 'tag_wholesale',
      }),
    );
  }

  // Внутренние заметки менеджеров внутри чата (видны только команде CRM, не уходят в Telegram)
  db.exec(`
    CREATE TABLE IF NOT EXISTS tg_internal_notes (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL,
      peer_id TEXT NOT NULL,
      author_id TEXT,
      author_name TEXT NOT NULL DEFAULT 'Менеджер',
      body TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (DATETIME('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_tg_internal_notes_chat
      ON tg_internal_notes(account_id, peer_id, created_at DESC);
  `);

  // Колонки is_muted, pinned_msg_id, pinned_msg_text на tg_dialogs
  const dialogCols = db.prepare(`PRAGMA table_info(tg_dialogs)`).all();
  if (!dialogCols.some((c) => c.name === 'is_muted')) {
    db.exec(`ALTER TABLE tg_dialogs ADD COLUMN is_muted INTEGER NOT NULL DEFAULT 0`);
  }
  if (!dialogCols.some((c) => c.name === 'pinned_msg_id')) {
    db.exec(`ALTER TABLE tg_dialogs ADD COLUMN pinned_msg_id INTEGER`);
  }
  if (!dialogCols.some((c) => c.name === 'pinned_msg_text')) {
    db.exec(`ALTER TABLE tg_dialogs ADD COLUMN pinned_msg_text TEXT`);
  }
  if (!dialogCols.some((c) => c.name === 'is_tg_blocked')) {
    db.exec(`ALTER TABLE tg_dialogs ADD COLUMN is_tg_blocked INTEGER NOT NULL DEFAULT 0`);
  }
  // Флаг наличия фото профиля в Telegram (NULL = неизвестно, 1 = есть, 0 = нет — убирает шторм 404 в Telegram API)
  if (!dialogCols.some((c) => c.name === 'has_photo')) {
    db.exec(`ALTER TABLE tg_dialogs ADD COLUMN has_photo INTEGER`);
  }

  // Индексы для быстрого поиска диалогов/сообщений и lookup вне топ-30
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_tg_dialogs_username
      ON tg_dialogs(account_id, username);
    CREATE INDEX IF NOT EXISTS idx_tg_messages_account_created
      ON tg_messages(account_id, is_deleted, created_at DESC);
  `);

  // Описание шаблона для менеджера (видно только в CRM, не уходит клиенту)
  const qrCols = db.prepare(`PRAGMA table_info(tg_crm_quick_replies)`).all();
  if (!qrCols.some((c) => c.name === 'description')) {
    db.exec(`ALTER TABLE tg_crm_quick_replies ADD COLUMN description TEXT DEFAULT ''`);
  }
}
