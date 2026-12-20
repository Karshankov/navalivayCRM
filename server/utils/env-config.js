import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SERVER_ROOT = path.resolve(__dirname, '..');

const PROD_HOST_RE = /(^|\.)navalivay\.store$/i;
const PROD_DB_PATH_FRAGMENT = '/var/www/NAVALIVAY/server/data/navalivay.db';
const DEFAULT_BETA_ORIGIN = 'https://beta.navalivay.store';

export function resolveAppEnv(env = process.env) {
  const raw = String(env.APP_ENV || '').trim().toLowerCase();
  if (raw === 'beta' || raw === 'staging') return 'beta';
  if (raw === 'production' || raw === 'prod') return 'production';
  if (raw === 'local' || raw === 'development' || raw === 'dev') return 'local';
  return String(env.NODE_ENV || '').toLowerCase() === 'production'
    ? 'production'
    : 'local';
}

export function isBetaEnv(env = process.env) {
  return resolveAppEnv(env) === 'beta';
}

export function isProductionEnv(env = process.env) {
  return resolveAppEnv(env) === 'production';
}

export function isLocalEnv(env = process.env) {
  return resolveAppEnv(env) === 'local';
}

export function resolveBaseUrl(env = process.env) {
  const explicit = String(env.BASE_URL || '').trim().replace(/\/+$/, '');
  if (explicit) return explicit;
  if (isBetaEnv(env)) return DEFAULT_BETA_ORIGIN;
  if (isProductionEnv(env)) return 'https://navalivay.store';
  return 'http://127.0.0.1:5173';
}

export function resolveTelegramBotUsername(env = process.env, fallback = '') {
  const explicit = String(env.TELEGRAM_BOT_USERNAME || '')
    .trim()
    .replace(/^@/, '');
  if (explicit) return explicit;
  if (isBetaEnv(env)) return 'navalivay_beta_bot';
  return String(fallback || '').trim().replace(/^@/, '');
}

export function resolveTelegramMiniAppShortName(env = process.env, fallback = '') {
  const explicit = String(env.TELEGRAM_MINI_APP_SHORT_NAME || '').trim();
  if (explicit) return explicit;
  return String(fallback || '').trim();
}

export function resolveManagerUsername(env = process.env, fallback = 'Rez0nsky') {
  const explicit = String(env.MANAGER_USERNAME || '')
    .trim()
    .replace(/^@/, '');
  if (explicit) return explicit;
  return String(fallback || '').trim().replace(/^@/, '');
}

export function resolveCookieNames(env = process.env) {
  if (isBetaEnv(env)) {
    return {
      admin: 'navalivay_beta',
      pos: 'navalivay_beta_pos',
    };
  }
  return {
    admin: 'navalivay',
    pos: 'navalivay_pos',
  };
}

export function parseTelegramIdList(rawValue) {
  return Array.from(
    new Set(
      String(rawValue || '')
        .split(/[\s,;]+/)
        .map((item) => item.trim())
        .filter((item) => /^\d+$/.test(item)),
    ),
  );
}

export function assertEnvironmentIsolation({ env = process.env, requireBotToken = false } = {}) {
  const appEnv = resolveAppEnv(env);
  if (appEnv !== 'beta') return { appEnv };

  const errors = [];
  const dbFile = path.resolve(
    String(env.DATABASE_FILE || path.resolve(SERVER_ROOT, './data/navalivay.db')),
  );

  if (dbFile === PROD_DB_PATH_FRAGMENT || dbFile.startsWith('/var/www/NAVALIVAY/')) {
    errors.push(`DATABASE_FILE points to production path: ${dbFile}`);
  }

  const baseUrl = String(env.BASE_URL || '').trim();
  if (!baseUrl) {
    errors.push('BASE_URL must be explicitly set to https://beta.navalivay.store in BETA');
  } else {
    try {
      const parsed = new URL(baseUrl);
      if (parsed.hostname.toLowerCase() === 'navalivay.store' || !PROD_HOST_RE.test(parsed.hostname)) {
        if (parsed.hostname.toLowerCase() === 'navalivay.store') {
          errors.push(`BASE_URL points to production host: ${baseUrl}`);
        }
      }
      if (!parsed.hostname.toLowerCase().startsWith('beta.') && parsed.hostname !== '127.0.0.1' && parsed.hostname !== 'localhost') {
        errors.push(`BASE_URL hostname must be beta.* in BETA environment: ${parsed.hostname}`);
      }
    } catch {
      errors.push(`BASE_URL is invalid: ${baseUrl}`);
    }
  }

  if (String(env.ALLOW_TEST_TELEGRAM_AUTH || '') === '1') {
    errors.push('ALLOW_TEST_TELEGRAM_AUTH=1 is forbidden in BETA');
  }
  if (String(env.ALLOW_INSECURE_TELEGRAM_AUTH || '') === '1') {
    errors.push('ALLOW_INSECURE_TELEGRAM_AUTH=1 is forbidden in BETA');
  }

  const sessionSecret = String(env.SESSION_SECRET || '');
  if (sessionSecret.length < 32 || sessionSecret === 'change_me_secret') {
    errors.push('SESSION_SECRET must be configured with at least 32 characters in BETA');
  }

  const staffPepper = String(env.STAFF_PIN_PEPPER || '');
  if (staffPepper.length < 32) {
    errors.push('STAFF_PIN_PEPPER must be configured with at least 32 characters in BETA');
  }

  const allowedIds = parseTelegramIdList(env.BETA_ALLOWED_TELEGRAM_IDS);
  if (allowedIds.length === 0) {
    errors.push('BETA_ALLOWED_TELEGRAM_IDS must contain at least one Telegram ID in BETA');
  }

  const botUsername = String(env.TELEGRAM_BOT_USERNAME || '').trim().replace(/^@/, '').toLowerCase();
  if (botUsername === 'navalivay_bot' || botUsername === 'navalivay_store_bot') {
    errors.push(`TELEGRAM_BOT_USERNAME looks like production bot: ${botUsername}`);
  }

  if (requireBotToken && !String(env.BOT_TOKEN || '').trim()) {
    errors.push('BOT_TOKEN is required in BETA');
  }

  const adminConfigPath = env.ADMIN_CONFIG
    ? path.resolve(String(env.ADMIN_CONFIG))
    : path.resolve(SERVER_ROOT, './data/admin.json');
  if (adminConfigPath.startsWith('/var/www/NAVALIVAY/')) {
    errors.push(`ADMIN_CONFIG points to production path: ${adminConfigPath}`);
  }

  if (errors.length > 0) {
    const err = new Error(`[BETA-ISOLATION] Startup blocked:\n- ${errors.join('\n- ')}`);
    err.code = 'beta_isolation_violation';
    throw err;
  }

  return { appEnv, dbFile, baseUrl, allowedIds };
}

export function readBuildInfo(rootDir = path.resolve(SERVER_ROOT, '..')) {
  const candidates = [
    path.join(rootDir, 'build-info.json'),
    path.join(SERVER_ROOT, 'build-info.json'),
  ];
  for (const filePath of candidates) {
    try {
      if (fs.existsSync(filePath)) {
        const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
        return {
          version: parsed.version || parsed.commit || 'unknown',
          commit: parsed.commit || null,
          branch: parsed.branch || 'beta',
          builtAt: parsed.builtAt || null,
          deployedAt: parsed.deployedAt || null,
        };
      }
    } catch {
      // ignore malformed build-info.json
    }
  }
  return {
    version: process.env.BUILD_VERSION || 'dev',
    commit: process.env.BUILD_COMMIT || null,
    branch: process.env.BUILD_BRANCH || 'beta',
    builtAt: null,
    deployedAt: null,
  };
}
