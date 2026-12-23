import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { resolveCookieNames } from './utils/env-config.js';
import { isEmergencyLockdownActive } from './utils/emergency-lockdown.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ADMIN_CONFIG = process.env.ADMIN_CONFIG || path.resolve(__dirname, './data/admin.json');
const isProduction = process.env.NODE_ENV === 'production';
const SESSION_SECRET = process.env.SESSION_SECRET || (isProduction ? '' : 'change_me_secret');

function assertProductionAuthConfig() {
  if (!isProduction) return;
  if (!SESSION_SECRET || SESSION_SECRET === 'change_me_secret' || SESSION_SECRET.length < 32) {
    throw new Error('SESSION_SECRET must be configured with a strong value in production');
  }
  const p = ADMIN_CONFIG.startsWith('.') ? path.resolve(__dirname, ADMIN_CONFIG) : ADMIN_CONFIG;
  if (!fs.existsSync(p)) {
    throw new Error('ADMIN_CONFIG must point to an existing admin config in production');
  }
}

assertProductionAuthConfig();

function readAdminConfig() {
  const p = ADMIN_CONFIG.startsWith('.') ? path.resolve(__dirname, ADMIN_CONFIG) : ADMIN_CONFIG;
  if (!fs.existsSync(p)) {
    if (isProduction) {
      throw new Error('ADMIN_CONFIG must point to an existing admin config in production');
    }
    return { username: 'admin', passwordHash: 'PLAIN:admin', updatedAt: new Date().toISOString() };
  }
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function writeAdminConfig(cfg) {
  const p = ADMIN_CONFIG.startsWith('.') ? path.resolve(__dirname, ADMIN_CONFIG) : ADMIN_CONFIG;
  const dir = path.dirname(p);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(p, JSON.stringify({ ...cfg, updatedAt: new Date().toISOString() }, null, 2), 'utf8');
}

export async function verifyPassword(inputPassword) {
  const cfg = readAdminConfig();
  const ph = cfg.passwordHash || '';
  if (ph.startsWith('PLAIN:')) {
    if (isProduction) return false;
    const plain = ph.slice('PLAIN:'.length);
    return inputPassword === plain;
  }
  if (ph.startsWith('$2')) { // bcrypt
    return await bcrypt.compare(inputPassword, ph);
  }
  return false;
}

export function issueToken(username) {
  const payload = { u: username, r: 'admin' };
  return jwt.sign(payload, SESSION_SECRET, { expiresIn: '7d' });
}

/**
 * Токен экрана кассы: та же подпись, но роль `pos`. Он открывает только
 * кассовые эндпоинты (продажи, каталог кассы, свои товары), а CRM — нет.
 * Живёт смену: 12 часов хватает и на длинную смену, а потерянный на
 * забытом планшете токен сам протухнет до конца дня.
 */
export function issuePosToken(keyId) {
  const payload = { u: 'pos', r: 'pos', k: keyId };
  return jwt.sign(payload, SESSION_SECRET, { expiresIn: '12h' });
}

export function issueMediaAccessToken(subject) {
  return jwt.sign({ s: String(subject || 'beta'), r: 'media' }, SESSION_SECRET, {
    expiresIn: '24h',
  });
}

export function verifyMediaAccessToken(token) {
  if (!token) return null;
  try {
    const decoded = jwt.verify(token, SESSION_SECRET);
    return decoded && decoded.r === 'media' ? decoded : null;
  } catch {
    return null;
  }
}

export function extractAuthToken(req, { allowPos = false } = {}) {
  const cookies = resolveCookieNames();
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) return header.slice(7);
  if (allowPos && req.cookies) {
    if (req.cookies[cookies.pos]) return req.cookies[cookies.pos];
    if (req.cookies.navalivay_pos) return req.cookies.navalivay_pos;
  }
  if (req.cookies) {
    if (req.cookies[cookies.admin]) return req.cookies[cookies.admin];
    if (req.cookies.navalivay) return req.cookies.navalivay;
  }
  return null;
}

export function verifyRequestAdminOrPosToken(req, { allowPos = false } = {}) {
  const token = extractAuthToken(req, { allowPos });
  if (!token) return null;
  try {
    const decoded = jwt.verify(token, SESSION_SECRET);
    if (decoded.r === 'admin') return decoded;
    if (allowPos && decoded.r === 'pos') return decoded;
    return null;
  } catch {
    return null;
  }
}

/**
 * Кассовая авторизация: пропускает либо админский токен (менеджер, вошедший
 * в CRM), либо кассовый токен/cookie. Именно она висит на кассовых
 * эндпоинтах: экран блокировки не имеет админского входа, но и открывать
 * кассу всему интернету нельзя.
 */
export function posAuthMiddleware(req, res, next) {
  try {
    if (isEmergencyLockdownActive()) {
      return res.status(503).json({ error: 'emergency_lockdown' });
    }
    const decoded = verifyRequestAdminOrPosToken(req, { allowPos: true });
    if (!decoded) {
      return res.status(401).json({ error: 'unauthorized' });
    }
    req.user = decoded;
    next();
  } catch (e) {
    return res.status(401).json({ error: 'unauthorized' });
  }
}

export function authMiddleware(req, res, next) {
  try {
    if (isEmergencyLockdownActive()) {
      return res.status(503).json({ error: 'emergency_lockdown' });
    }
    console.log('[auth] Checking authorization for:', req.method, req.path);
    const decoded = verifyRequestAdminOrPosToken(req, { allowPos: false });
    if (!decoded) {
      console.log('[auth] Unauthorized request');
      return res.status(401).json({ error: 'unauthorized' });
    }
    console.log('[auth] Token verified for user:', decoded.u || decoded.username);
    req.user = decoded;
    next();
  } catch (e) {
    console.log('[auth] Token verification failed:', e.message);
    return res.status(401).json({ error: 'unauthorized' });
  }
}

export async function changePassword(currentPassword, newPassword) {
  const cfg = readAdminConfig();
  const ok = await verifyPassword(currentPassword);
  if (!ok) return false;
  const hash = await bcrypt.hash(newPassword, 10);
  writeAdminConfig({ ...cfg, passwordHash: hash });
  return true;
}

export function getAdminUsername() {
  const cfg = readAdminConfig();
  return cfg.username || 'admin';
}