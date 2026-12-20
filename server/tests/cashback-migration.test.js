import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cashback-migration-'));
process.env.DATABASE_FILE = path.join(dir, 'test.db');
process.env.NODE_ENV = 'test';
const { db } = await import('../db.js');
const { migrateCashbackTables } = await import('../migrations/add_cashback_tables.js');
try {
  db.exec('CREATE TABLE customers (id TEXT PRIMARY KEY); CREATE TABLE orders (id TEXT PRIMARY KEY); CREATE TABLE cashback_balances (customer_id TEXT PRIMARY KEY, balance_minor INTEGER NOT NULL DEFAULT 0, year_spent_minor INTEGER NOT NULL DEFAULT 0, manual_level_override INTEGER, updated_at TEXT); INSERT INTO cashback_balances (customer_id,balance_minor) VALUES (\'existing\',1234)');
  migrateCashbackTables();
  migrateCashbackTables();
  for (const name of ['cashback_balances','cashback_ledger','order_cashback_redemptions','cashback_meta']) assert.ok(db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(name));
  assert.equal(db.prepare('SELECT balance_minor FROM cashback_balances WHERE customer_id=?').get('existing').balance_minor, 1234);
  assert.equal(db.prepare("SELECT count(*) n FROM cashback_meta WHERE key='stamps_migrated_at'").get().n, 1);
  db.exec('DROP TABLE cashback_ledger; DROP TABLE cashback_balances; DROP TABLE order_cashback_redemptions; DROP TABLE cashback_meta');
  migrateCashbackTables();
  assert.ok(db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='cashback_ledger'").get());
  console.log('cashback-migration.test.js: ok');
} finally { db.close(); fs.rmSync(dir,{recursive:true,force:true}); }
