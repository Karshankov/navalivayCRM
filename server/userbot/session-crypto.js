/**
 * Шифрование чувствительных данных мессенджера (GramJS StringSession, пароли прокси)
 * перед записью в SQLite. Алгоритм: AES-256-GCM с случайным 12-байтовым IV.
 */
import crypto from 'crypto';

const PREFIX = 'v1:';
let cachedKey = null;
let cachedSecretSource = null;

function deriveKey(secretInput) {
  const source = String(
    secretInput
      || process.env.USERBOT_SESSION_SECRET
      || process.env.USERBOT_SECRET
      || process.env.JWT_SECRET
      || 'navalivay-local-dev-messenger-key',
  );
  if (cachedKey && cachedSecretSource === source) {
    return cachedKey;
  }
  cachedKey = crypto.scryptSync(source, 'navalivay-tg-messenger-v1', 32);
  cachedSecretSource = source;
  return cachedKey;
}

export function encryptSecret(plaintext, secretOverride = null) {
  if (plaintext == null || plaintext === '') return '';
  const key = deriveKey(secretOverride);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([
    cipher.update(String(plaintext), 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptSecret(payload, secretOverride = null) {
  if (!payload || typeof payload !== 'string') return '';
  if (!payload.startsWith(PREFIX)) {
    // Fallback для незашифрованных dev-значений
    return payload;
  }
  const rest = payload.slice(PREFIX.length);
  const parts = rest.split(':');
  if (parts.length !== 3) {
    throw new Error('invalid_encrypted_payload');
  }
  const [ivHex, tagHex, dataHex] = parts;
  const key = deriveKey(secretOverride);
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    key,
    Buffer.from(ivHex, 'hex'),
  );
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataHex, 'hex')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

export function encryptJson(obj, secretOverride = null) {
  if (!obj) return null;
  return encryptSecret(JSON.stringify(obj), secretOverride);
}

export function decryptJson(payload, secretOverride = null) {
  if (!payload) return null;
  try {
    const raw = decryptSecret(payload, secretOverride);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
