export function migrateBetaAccess(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS beta_testers (
      id TEXT PRIMARY KEY,
      telegram_id TEXT NOT NULL UNIQUE,
      label TEXT,
      role TEXT NOT NULL DEFAULT 'tester',
      allow_outgoing INTEGER NOT NULL DEFAULT 1,
      active INTEGER NOT NULL DEFAULT 1,
      added_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_beta_testers_telegram_id
      ON beta_testers(telegram_id);

    CREATE TABLE IF NOT EXISTS beta_blocked_sends_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      channel TEXT NOT NULL,
      recipient_telegram_id TEXT,
      reason TEXT NOT NULL,
      context TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_beta_blocked_sends_created_at
      ON beta_blocked_sends_log(created_at DESC);
  `);
}
