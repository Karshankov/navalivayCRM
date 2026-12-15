import { db } from "../db.js";

function hasColumn(tableName, columnName) {
  const columns = db.prepare(`PRAGMA table_info(${tableName})`).all();
  return columns.some((col) => col.name === columnName);
}

function addColumnIfMissing(tableName, columnName, definitionSql) {
  if (hasColumn(tableName, columnName)) return false;
  db.exec(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${definitionSql}`);
  return true;
}

export function migrateReferralProgram() {
  // 1. Таблица одноразовых реферальных ссылок (создаётся первой, т.к. на неё ссылается customer_referrals).
  db.exec(`
    CREATE TABLE IF NOT EXISTS referral_invite_links (
      id TEXT PRIMARY KEY,
      token TEXT NOT NULL UNIQUE,
      inviter_customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'used')),
      used_by_customer_id TEXT REFERENCES customers(id) ON DELETE SET NULL,
      used_at TEXT,
      created_at TEXT NOT NULL DEFAULT (DATETIME('now'))
    )
  `);
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_referral_invite_links_inviter
      ON referral_invite_links(inviter_customer_id, created_at DESC)
  `);
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_referral_invite_links_token
      ON referral_invite_links(token)
  `);

  // 2. Поля учёта прогресса и вознаграждений в customer_referrals (без потери существующих связей).
  addColumnIfMissing("customer_referrals", "invite_link_id", "TEXT REFERENCES referral_invite_links(id) ON DELETE SET NULL");
  addColumnIfMissing("customer_referrals", "required_orders", "INTEGER");
  addColumnIfMissing("customer_referrals", "reward_minor", "INTEGER");
  addColumnIfMissing("customer_referrals", "completed_orders_count", "INTEGER NOT NULL DEFAULT 0");
  const addedRewardStatus = addColumnIfMissing(
    "customer_referrals",
    "reward_status",
    "TEXT NOT NULL DEFAULT 'pending'",
  );
  addColumnIfMissing("customer_referrals", "rewarded_at", "TEXT");
  addColumnIfMissing("customer_referrals", "reward_ledger_id", "TEXT");
  addColumnIfMissing("customer_referrals", "conditions_source", "TEXT NOT NULL DEFAULT 'global'");
  addColumnIfMissing("customer_referrals", "required_amount_minor", "INTEGER");
  addColumnIfMissing("customer_referrals", "completed_amount_minor", "INTEGER NOT NULL DEFAULT 0");

  // Помечаем все исторические связи, созданные до запуска новой реферальной программы, как legacy.
  const backfillDone = db
    .prepare("SELECT value FROM settings WHERE key = 'referral_program_legacy_backfill_done'")
    .get();
  if (!backfillDone || addedRewardStatus) {
    db.prepare(`
      UPDATE customer_referrals
      SET reward_status = 'legacy',
          conditions_source = 'legacy'
      WHERE reward_status = 'pending'
        AND invite_link_id IS NULL
        AND required_orders IS NULL
        AND reward_minor IS NULL
    `).run();
    db.prepare(
      "INSERT INTO settings (key, value) VALUES ('referral_program_legacy_backfill_done', '1') ON CONFLICT(key) DO UPDATE SET value = '1'",
    ).run();
  }

  // 3. Индивидуальные условия реферальной программы на клиенте.
  addColumnIfMissing("customers", "referral_custom_required_orders", "INTEGER");
  addColumnIfMissing("customers", "referral_custom_reward_minor", "INTEGER");
  addColumnIfMissing("customers", "referral_custom_required_amount_minor", "INTEGER");

  // 4. Гранулярные права сотрудников (для manage_referrals).
  addColumnIfMissing("employees", "permissions", "TEXT NOT NULL DEFAULT '[]'");

  // 5. Учёт выданных заказов в реферальной программе (1 запись на заказ = защита от повторного учёта).
  db.exec(`
    CREATE TABLE IF NOT EXISTS referral_order_credits (
      order_id TEXT PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
      invitee_customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
      inviter_customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'counted' CHECK(status IN ('counted', 'reverted')),
      counted_at TEXT NOT NULL DEFAULT (DATETIME('now')),
      reverted_at TEXT
    )
  `);
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_referral_order_credits_invitee
      ON referral_order_credits(invitee_customer_id, status)
  `);
  addColumnIfMissing("referral_order_credits", "order_amount_minor", "INTEGER NOT NULL DEFAULT 0");

  // 6. Очередь однократных Telegram-уведомлений (через userbot).
  db.exec(`
    CREATE TABLE IF NOT EXISTS referral_notifications (
      id TEXT PRIMARY KEY,
      event_type TEXT NOT NULL CHECK(event_type IN ('new_referral', 'reward_earned')),
      inviter_customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
      invitee_customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
      payload_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'sent', 'failed')),
      attempts INTEGER NOT NULL DEFAULT 0,
      next_attempt_at TEXT,
      last_error TEXT,
      sent_at TEXT,
      created_at TEXT NOT NULL DEFAULT (DATETIME('now'))
    )
  `);
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_referral_notifications_due
      ON referral_notifications(status, next_attempt_at)
  `);

  // 7. Глобальные настройки реферальной программы.
  const existingSettings = db
    .prepare("SELECT value FROM settings WHERE key = 'referral_program_settings'")
    .get();
  if (!existingSettings) {
    db.prepare(
      "INSERT INTO settings (key, value) VALUES ('referral_program_settings', ?)",
    ).run(
      JSON.stringify({
        status: "active",
        required_amount_minor: 15000,
        reward_minor: 1000,
      }),
    );
  } else {
    try {
      const parsed = JSON.parse(existingSettings.value || "{}");
      if (!parsed.required_amount_minor) {
        db.prepare(
          "UPDATE settings SET value = ? WHERE key = 'referral_program_settings'",
        ).run(
          JSON.stringify({
            status: parsed.status || "active",
            required_amount_minor: 15000,
            reward_minor: 1000,
          }),
        );
        db.prepare(`
          UPDATE customer_referrals
          SET required_amount_minor = 15000,
              reward_minor = 1000
          WHERE reward_status = 'pending'
            AND conditions_source = 'global'
            AND required_amount_minor IS NULL
        `).run();
      }
    } catch {
      /* ignore malformed json */
    }
  }
}
