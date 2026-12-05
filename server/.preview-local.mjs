import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import cookieParser from 'cookie-parser';
import morgan from 'morgan';
import cors from 'cors';
import helmet from 'helmet';
import { db, initDb } from './db.js';
import { publicRouter } from './routes/.preview-public.mjs';
import { adminRouter } from './routes/admin.js';
import { uploadRouter } from './upload.js';
import { crmRouter } from './routes/crm.js';
import { crmOperationsRouter } from './routes/.preview-crm-operations.mjs';
import { crmFinanceRouter } from './routes/crm-finance.js';
import { financialDayCloseRouter } from './routes/financial-day-close.js';
import { staffRouter } from './routes/staff.js';
import { posRouter } from './routes/pos.js';
import { promoRouter } from './routes/promo.js';
import { loyaltyRouter } from './routes/loyalty.js';
import { wheelRouter } from './routes/wheel.js';
import { remindersRouter } from './routes/reminders.js';
import { archiveOldDeliveredOrders, scheduleArchiving } from './cleanup-delivered-orders.js';

import { startAutoNotifyRetryWorker } from './utils/auto-notify-retry.js';
import { startSignificanceNotifyWorker } from './utils/significance-notify.js';
import { startReferralWelcomeNotificationWorker } from './utils/referral-welcome-notify.js';
import { startInternalNotificationWorker } from './utils/internal-notification-worker.js';
import { startSalaryReminderScheduler } from './utils/salary-reminder-scheduler.js';
import { startCustomReminderScheduler } from './utils/custom-reminder-scheduler.js';
import { startRevenueTriggerScheduler } from './utils/revenue-trigger-scheduler.js';
import { startStaffShiftScheduler } from './utils/staff-service.js';
import { DEV_BACKEND_PORT, PROD_BACKEND_PORT } from '../shared/runtime-ports.js';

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


// Планируем ежедневную архивацию в полночь


/* Авто-розыгрыш отзывов убран: розыгрышей больше не будет, вместо
   них планируется кэшбэк (логику напишем позже). */

// Повтор авто-уведомлений при временной недоступности userbot

// Отложенные сообщения по пометкам значимости (10 минут после выдачи).








// Middlewares
app.use(morgan(':method :safe-url :status :response-time ms - :res[content-length]'));
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use(cors(buildCorsOptions()));
app.use(helmet({ contentSecurityPolicy: false }));

// Defense in depth: API and uploaded files must not appear in search results.
app.use((req, res, next) => {
  res.setHeader(
    'X-Robots-Tag',
    'noindex, nofollow, noarchive, nosnippet, noimageindex',
  );
  next();
});


// Static (БЕЗ КЭША)
const uploadsDir = path.resolve(__dirname, '../uploads');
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

// Local preview: keep CRM and outgoing actions unavailable.
app.use('/api', (req, res, next) => {
  if (req.path === '/telegram/username-status') return res.json({status:'confirmed',hasUsername:true,username:'review_demo'});
  if (req.path === '/referral-authorization/status') return res.json({enabled:false,required:false,authorized:true,blocked:false,first_name:'Demo'});
  const isRead = ['GET', 'HEAD'].includes(req.method);
  const allowedWrite = (req.method === 'POST' && ['/orders', '/admin/login', '/admin/auth/verify', '/admin/crm/staff/shift/open'].includes(req.path)) ||
    (req.method === 'PATCH' && req.path === '/admin/crm/orders/order_1796406960385_om9upj') ||
    (req.method === 'POST' && req.path === '/admin/crm/orders/order_1796406960385_om9upj/issue');
  if (!isRead && !allowedWrite) return res.status(403).json({error:'preview_read_only'});
  next();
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
app.use(crmFinanceRouter);
app.use(financialDayCloseRouter);
app.use(staffRouter);
// POS API
app.use(posRouter);
// Promo API
app.use(promoRouter);
// Loyalty API
app.use(loyaltyRouter);
// Wheel API
app.use(wheelRouter);
// Reminders API (раздел «Напоминания»)
app.use(remindersRouter);


app.listen(PORT, '127.0.0.1', () => {
  console.log(`[navalivay] server listening on :${PORT}`);
});
