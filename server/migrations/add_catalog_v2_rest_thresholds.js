import { db } from '../db.js';

export function migrateCatalogV2RestThresholds() {
  try {
    const columns = db.prepare('PRAGMA table_info(category_groups)').all();
    const names = new Set(columns.map((col) => col.name));

    if (!names.has('rest_days_limit')) {
      db.exec('ALTER TABLE category_groups ADD COLUMN rest_days_limit INTEGER DEFAULT NULL;');
      console.log('[migration] Added rest_days_limit to category_groups table');
    }

    if (!names.has('rest_variants_pct')) {
      db.exec('ALTER TABLE category_groups ADD COLUMN rest_variants_pct INTEGER DEFAULT NULL;');
      console.log('[migration] Added rest_variants_pct to category_groups table');
    }
  } catch (error) {
    console.error('[migration] Failed to migrate Catalog 2.0 rest thresholds:', error);
    throw error;
  }
}
