import 'dotenv/config';
import express from 'express';
import zlib from 'node:zlib';
import path from 'path';
import { fileURLToPath } from 'url';
import cookieParser from 'cookie-parser';
import morgan from 'morgan';
import cors from 'cors';
import helmet from 'helmet';
import { db, initDb } from './db.js';
import { publicRouter } from './routes/public.js';
import { adminRouter } from './routes/admin.js';
import { uploadRouter } from './upload.js';
import { crmRouter } from './routes/crm.js';
import { crmOperationsRouter } from './routes/crm-operations.js';
import { crmProcurementsV2Router } from './routes/crm-procurements-v2.js';
import { crmMessengerRouter } from './routes/crm-messenger.js';
import { crmFinanceRouter } from './routes/crm-finance.js';
import { financialDayCloseRouter } from './routes/financial-day-close.js';
import { staffRouter } from './routes/staff.js';
import { posRouter } from './routes/pos.js';
import { remindersRouter } from './routes/reminders.js';
import { archiveOldDeliveredOrders, scheduleArchiving } from './cleanup-delivered-orders.js';

import { startAutoNotifyRetryWorker } from './utils/auto-notify-retry.js';
import { startSignificanceNotifyWorker } from './utils/significance-notify.js';
import { startReferralWelcomeNotificationWorker } from './utils/referral-welcome-notify.js';
import { startReferralNotificationWorker } from './utils/referral-notify-worker.js';
import { startInternalNotificationWorker } from './utils/internal-notification-worker.js';
import { startSalaryReminderScheduler } from './utils/salary-reminder-scheduler.js';
import { startCustomReminderScheduler } from './utils/custom-reminder-scheduler.js';
import { startRevenueTriggerScheduler } from './utils/revenue-trigger-scheduler.js';
import { startStaffShiftScheduler } from './utils/staff-service.js';
import { startPickupScheduleWorker } from './utils/pickup-schedule-worker.js';
import { DEV_BACKEND_PORT, PROD_BACKEND_PORT } from '../shared/runtime-ports.js';
import { resolveUploadsDir } from './utils/uploads-dir.js';
import { warmupAllCoverThumbnails } from './services/image-thumbnail-service.js';
import {
  isBetaEnv,
  readBuildInfo,
  resolveAppEnv,
} from './utils/env-config.js';
import {
  isBetaOutgoingEnabled,
  isBetaTesterAllowed,
} from './utils/beta-guard.js';
import {
  issueMediaAccessToken,
  verifyMediaAccessToken,
  verifyRequestAdminOrPosToken,
} from './auth.js';
import {
  getTelegramInitDataFromRequest,
  verifyTelegramMiniAppInitData,
} from './telegram-miniapp-auth.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const isProduction = String(process.env.NODE_ENV || '').toLowerCase() === 'production';
const PORT = process.env.PORT || (isProduction ? PROD_BACKEND_PORT : DEV_BACKEND_PORT);
app.set('trust proxy', 1);

function parseAllowedCorsOrigins() {
  const configured = String(process.env.CORS_ORIGINS || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  if (configured.length) return configured;

  if (process.env.BASE_URL) {
    try {
      return [new URL(process.env.BASE_URL).origin];
    } catch (error) {
      console.warn('[cors] Invalid BASE_URL, no production CORS origin configured');
    }
  }
  return [];
}

function buildCorsOptions() {
  if (process.env.NODE_ENV !== 'production') {
    return { origin: true, credentials: true };
  }
  const allowedOrigins = parseAllowedCorsOrigins();
  return {
    credentials: true,
    origin(origin, callback) {
      if (!origin) return callback(null, true);
      if (allowedOrigins.includes(origin)) return callback(null, true);
      return callback(null, false);
    },
  };
}

function sanitizeRequestUrl(originalUrl = '') {
  if (!originalUrl || !originalUrl.includes('?')) {
    return originalUrl;
  }

  const [pathname, queryString] = originalUrl.split('?', 2);
  const params = new URLSearchParams(queryString);
  ['telegram_id', 'telegram_username'].forEach((key) => {
    if (params.has(key)) {
      params.set(key, '[redacted]');
    }
  });
  const sanitizedQuery = params.toString();
  return sanitizedQuery ? `${pathname}?${sanitizedQuery}` : pathname;
}

morgan.token('safe-url', (req) => sanitizeRequestUrl(req.originalUrl || req.url || ''));

// Init DB (tables + seed)
initDb();

// Архивация старых выданных заказов при старте
archiveOldDeliveredOrders();

// Планируем ежедневную архивацию в полночь
scheduleArchiving();

/* Авто-розыгрыш отзывов убран: розыгрышей больше не будет, вместо
   них планируется кэшбэк (логику напишем позже). */

// Повтор авто-уведомлений при временной недоступности userbot
startAutoNotifyRetryWorker();
// Отложенные сообщения по пометкам значимости (10 минут после выдачи).
startSignificanceNotifyWorker();
startReferralWelcomeNotificationWorker();
startReferralNotificationWorker();
startInternalNotificationWorker(db);
startSalaryReminderScheduler(db);
startCustomReminderScheduler(db);
startRevenueTriggerScheduler(db);
startStaffShiftScheduler();
startPickupScheduleWorker();

// Middlewares
app.use(morgan(':method :safe-url :status :response-time ms - :res[content-length]'));
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use(cors(buildCorsOptions()));
app.use(helmet({ contentSecurityPolicy: false }));

// Встроенное gzip-сжатие JSON-ответов > 1 КБ (каталог /api/products и /api/categories
// сжимаются ~в 8-10 раз без внешних зависимостей; SSE и бинарные потоки не затрагиваются).
app.use((req, res, next) => {
  const acceptEncoding = String(req.headers['accept-encoding'] || '');
  if (!acceptEncoding.includes('gzip')) return next();

  const originalJson = res.json.bind(res);
  res.json = (body) => {
    if (res.headersSent) return originalJson(body);
    try {
      const payload = JSON.stringify(body);
      if (typeof payload !== 'string' || payload.length < 1024) {
        return originalJson(body);
      }
      const compressed = zlib.gzipSync(Buffer.from(payload, 'utf8'), { level: 6 });
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Length', String(compressed.length));
      return res.send(compressed);
    } catch {
      return originalJson(body);
    }
  };
  next();
});

// Defense in depth: API and uploaded files must not appear in search results.
app.use((req, res, next) => {
  res.setHeader(
    'X-Robots-Tag',
    'noindex, nofollow, noarchive, nosnippet, noimageindex',
  );
  next();
});


// Static (БЕЗ КЭША)
const uploadsDir = resolveUploadsDir();

function setBetaMediaCookie(res, subject) {
  const token = issueMediaAccessToken(subject);
  res.cookie('navalivay_beta_media', token, {
    httpOnly: true,
    secure: isProduction,
    sameSite: 'lax',
    path: '/',
    maxAge: 24 * 60 * 60 * 1000,
  });
}

function authorizeBetaRequest(req, res, { allowMediaCookie = false } = {}) {
  if (!isBetaEnv()) return { ok: true, mode: 'non-beta' };

  const adminOrPos = verifyRequestAdminOrPosToken(req, { allowPos: true });
  if (adminOrPos) {
    return { ok: true, mode: 'admin' };
  }

  if (allowMediaCookie && req.cookies?.navalivay_beta_media) {
    if (verifyMediaAccessToken(req.cookies.navalivay_beta_media)) {
      return { ok: true, mode: 'media_cookie' };
    }
  }

  const initData = getTelegramInitDataFromRequest(req);
  if (initData) {
    try {
      const identity = verifyTelegramMiniAppInitData(initData);
      if (isBetaTesterAllowed(identity.telegramId, { db })) {
        setBetaMediaCookie(res, identity.telegramId);
        return { ok: true, mode: 'telegram', identity };
      }
      return {
        ok: false,
        status: 403,
        error: 'beta_access_denied',
        message: 'Доступ к BETA-окружению ограничен списком тестировщиков',
      };
    } catch (err) {
      return {
        ok: false,
        status: Number(err?.status || 401),
        error: err?.code || 'telegram_auth_invalid',
        message: err?.message || 'Ошибка авторизации Telegram Mini App',
      };
    }
  }

  return {
    ok: false,
    status: 401,
    error: 'beta_auth_required',
    message: 'Для доступа к BETA требуется авторизация тестировщика',
  };
}

app.get('/api/system/env', (req, res) => {
  res.json({
    appEnv: resolveAppEnv(),
    isBeta: isBetaEnv(),
    outgoingEnabled: isBetaOutgoingEnabled(),
    build: readBuildInfo(),
  });
});

app.get('/api/beta/auth-check', (req, res) => {
  const check = authorizeBetaRequest(req, res, { allowMediaCookie: true });
  if (!check.ok) {
    return res.status(check.status || 401).end();
  }
  return res.status(204).end();
});

// Глобальная защита BETA: закрывает весь /uploads и все клиентские /api/* от неавторизованных лиц
if (isBetaEnv()) {
  app.use((req, res, next) => {
    const p = req.path || '';
    if (
      p === '/api/health' ||
      p === '/api/system/env' ||
      p === '/api/admin/login' ||
      p === '/api/admin/pos/session' ||
      p === '/api/beta/auth-check' ||
      p === '/api/internal/messenger-event'
    ) {
      return next();
    }
    if (p.startsWith('/api/admin/') || p.startsWith('/api/staff/') || p.startsWith('/api/pos/')) {
      return next();
    }
    if (p.startsWith('/uploads') || p.startsWith('/api/')) {
      const check = authorizeBetaRequest(req, res, {
        allowMediaCookie:
          p.startsWith('/uploads') ||
          p.startsWith('/api/customer-photo/') ||
          p.endsWith('/cover') ||
          p.endsWith('/image'),
      });
      if (!check.ok) {
        return res.status(check.status || 403).json({
          error: check.error || 'beta_access_denied',
          message: check.message || 'Доступ к BETA закрыт',
        });
      }
    }
    return next();
  });
}

app.use('/uploads', express.static(uploadsDir, { 
  maxAge: 0,
  etag: false,
  lastModified: false,
  setHeaders: (res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.setHeader('X-Content-Type-Options', 'nosniff');
  }
}));

// Health
app.get('/api/health', (req, res) => {
  res.json({ ok: true, uptime: process.uptime() });
});

// Public API
app.use(publicRouter);
// Admin API
app.use(adminRouter);
// Upload API
app.use(uploadRouter);
// CRM API
app.use(crmRouter);
app.use(crmOperationsRouter);
app.use(crmProcurementsV2Router);
app.use(crmMessengerRouter);
app.use(crmFinanceRouter);
app.use(financialDayCloseRouter);
app.use(staffRouter);
// POS API
app.use(posRouter);
// Reminders API (раздел «Напоминания»)
app.use(remindersRouter);


app.listen(PORT, () => {
  console.log(`[navalivay] server listening on :${PORT}`);
  setTimeout(() => { void warmupAllCoverThumbnails(); }, 200);
});
