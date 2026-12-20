import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import Database from 'better-sqlite3';
import { migrateBetaAccess } from '../../server/migrations/add_beta_access.js';
import { seedBetaTestersFromEnv } from '../../server/utils/beta-guard.js';

function parseArgs(argv) {
  const args = {};
  for (let i = 2; i < argv.length; i += 1) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const key = token.slice(2);
      const val = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : '1';
      args[key] = val;
    }
  }
  return args;
}

function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  const fd = fs.openSync(filePath, 'r');
  const buf = Buffer.allocUnsafe(1024 * 1024);
  try {
    let bytesRead;
    while ((bytesRead = fs.readSync(fd, buf, 0, buf.length, null)) > 0) {
      hash.update(buf.subarray(0, bytesRead));
    }
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest('hex');
}

function tableExists(db, tableName) {
  return Boolean(
    db
      .prepare(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?`)
      .get(tableName),
  );
}

async function main() {
  const args = parseArgs(process.argv);
  const sourceDb = path.resolve(args.source || '/root/staging-import/navalivay.db');
  const targetDb = path.resolve(args.target || '/var/www/NAVALIVAY-BETA/shared/data/navalivay.db');
  const botUsername = String(args['bot-username'] || process.env.TELEGRAM_BOT_USERNAME || 'navalivay_beta_bot')
    .trim()
    .replace(/^@/, '');
  const shortName = String(args['short-name'] || process.env.TELEGRAM_MINI_APP_SHORT_NAME || '').trim();
  const allowedIds = String(
    args['allowed-ids'] || process.env.BETA_ALLOWED_TELEGRAM_IDS || '2035055116,5000670859',
  );

  if (targetDb.startsWith('/var/www/NAVALIVAY/') && !targetDb.startsWith('/var/www/NAVALIVAY-BETA/')) {
    throw new Error(`Refusing to touch production DB path: ${targetDb}`);
  }
  if (!fs.existsSync(sourceDb)) {
    throw new Error(`Source DB not found: ${sourceDb}`);
  }

  console.log(`[prepare-beta-db] Source: ${sourceDb}`);
  console.log(`[prepare-beta-db] Target: ${targetDb}`);

  const sourceHash = sha256File(sourceDb);
  console.log(`[prepare-beta-db] Source SHA-256: ${sourceHash}`);

  const srcCheckDb = new Database(sourceDb, { readonly: true });
  const srcIntegrity = srcCheckDb.pragma('integrity_check', { simple: true });
  srcCheckDb.close();
  if (srcIntegrity !== 'ok') {
    throw new Error(`Source integrity_check failed: ${srcIntegrity}`);
  }
  console.log('[prepare-beta-db] Source integrity_check: ok');

  fs.mkdirSync(path.dirname(targetDb), { recursive: true });

  // Создаём чистую консистентную копию через SQLite Online Backup API
  const srcDb = new Database(sourceDb, { readonly: true });
  await srcDb.backup(targetDb);
  srcDb.close();
  console.log('[prepare-beta-db] Online backup copy created at target.');

  const db = new Database(targetDb);
  db.pragma('foreign_keys = ON');

  const tablesToClear = [
    'business_connections',
    'staff_sessions',
    'pending_notifications',
    'significance_notify_queue',
    'referral_welcome_notifications',
    'referral_notifications',
    'internal_notification_outbox',
    'internal_notification_recipients',
    'userbot_entities',
  ];

  const tx = db.transaction(() => {
    for (const table of tablesToClear) {
      if (tableExists(db, table)) {
        const res = db.prepare(`DELETE FROM ${table}`).run();
        console.log(`[prepare-beta-db] Cleared ${table}: ${res.changes} rows`);
      }
    }

    for (const table of ['custom_reminders', 'revenue_triggers']) {
      if (tableExists(db, table)) {
        const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
        if (cols.includes('enabled')) {
          const res = db.prepare(`UPDATE ${table} SET enabled = 0`).run();
          console.log(`[prepare-beta-db] Disabled ${table} (enabled=0): ${res.changes} rows`);
        } else if (cols.includes('is_active')) {
          const res = db.prepare(`UPDATE ${table} SET is_active = 0`).run();
          console.log(`[prepare-beta-db] Disabled ${table} (is_active=0): ${res.changes} rows`);
        }
      }
    }

    if (tableExists(db, 'settings')) {
      const upsertSetting = db.prepare(
        `INSERT INTO settings (key, value) VALUES (?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      );
      upsertSetting.run('telegram_bot_username', botUsername);
      upsertSetting.run('telegram_mini_app_short_name', shortName);
      upsertSetting.run('bot_auto_replies_enabled', '0');
    }

    migrateBetaAccess(db);
    seedBetaTestersFromEnv(db, {
      BETA_ALLOWED_TELEGRAM_IDS: allowedIds,
      BETA_ALLOWED_OUTGOING_IDS: allowedIds,
    });
  });

  tx();

  const integrityAfter = db.pragma('integrity_check', { simple: true });
  if (integrityAfter !== 'ok') {
    throw new Error(`Target integrity_check failed: ${integrityAfter}`);
  }
  console.log('[prepare-beta-db] Target integrity_check after sanitization: ok');
  db.close();
}

main().catch((err) => {
  console.error('[prepare-beta-db] ERROR:', err?.message || err);
  process.exit(1);
});
