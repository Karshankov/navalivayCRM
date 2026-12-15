import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_UPLOADS_DIR = path.resolve(__dirname, '../../uploads');

export function resolveUploadsDir(env = process.env) {
  const configured = String(env.UPLOADS_DIR || '').trim();
  if (!configured) return DEFAULT_UPLOADS_DIR;
  return path.resolve(configured);
}

export function resolveUploadsSubdir(subdir, env = process.env) {
  return path.join(resolveUploadsDir(env), subdir);
}
