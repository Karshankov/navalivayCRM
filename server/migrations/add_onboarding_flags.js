import { db } from '../db.js';

export function migrateOnboardingFlags() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS onboarding_flags (
      telegram_id TEXT NOT NULL,
      flag_key TEXT NOT NULL,
      seen_at TEXT NOT NULL DEFAULT (DATETIME('now')),
      PRIMARY KEY (telegram_id, flag_key)
    );
  `);
}
