import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { ZodError } from 'zod';
import { env, REPO_ROOT } from './config/env.js';
import { initSchema, run } from './db/database.js';
import { ApiError } from './utils/errors.js';
import { newId, nowIso } from './utils/helpers.js';

import authRouter from './modules/auth.js';
import publicRouter from './modules/public.js';
import dashboardRouter from './modules/dashboard.js';
import vehiclesRouter from './modules/vehicles.js';
import batteriesRouter from './modules/batteries.js';
import serviceRequestsRouter from './modules/serviceRequests.js';
import centerRouter from './modules/center.js';
import providerRouter from './modules/provider.js';
import technicianRouter from './modules/technician.js';
import chargingRouter from './modules/charging.js';
import paymentsRouter from './modules/payments.js';
import notificationsRouter from './modules/notifications.js';
import profileRouter from './modules/profile.js';
import uploadsRouter from './modules/uploads.js';
import adminRouter from './modules/admin.js';
import supplierRouter from './modules/supplier.js';
import supportRouter from './modules/support.js';
import customerExtrasRouter from './modules/customerExtras.js';

initSchema();

export const app = express();

app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  }),
);
app.use(cors({ origin: env.corsOrigins.length ? env.corsOrigins : true }));
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: false, limit: '1mb' }));

const isTest = env.nodeEnv === 'test';
const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: isTest ? 1_000_000 : 3000,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: { code: 'RATE_LIMITED', message: 'Too many requests. Please try again shortly.' } },
});
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: isTest ? 1_000_000 : 200,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: { code: 'RATE_LIMITED', message: 'Too many authentication attempts. Please wait and try again.' } },
});
app.use('/api', globalLimiter);
// Only the credential endpoints are tightly limited; session checks (/auth/me) use the global limiter.
app.use(['/api/auth/login', '/api/auth/register'], authLimiter);

fs.mkdirSync(env.uploadsDir, { recursive: true });
app.use(
  '/uploads',
  express.static(env.uploadsDir, {
    dotfiles: 'deny',
    index: false,
    maxAge: '1d',
    setHeaders: (res) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
    },
  }),
);

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'ev-care-charge-api', time: new Date().toISOString(), environment: env.nodeEnv });
});

app.use('/api/auth', authRouter);
app.use('/api', publicRouter);
app.use('/api', dashboardRouter);
app.use('/api/vehicles', vehiclesRouter);
app.use('/api', batteriesRouter);
app.use('/api', serviceRequestsRouter);
app.use('/api', centerRouter);
app.use('/api', providerRouter);
app.use('/api', technicianRouter);
app.use('/api', chargingRouter);
app.use('/api', paymentsRouter);
app.use('/api', notificationsRouter);
app.use('/api', profileRouter);
app.use('/api', uploadsRouter);
app.use('/api', adminRouter);
app.use('/api', supplierRouter);
app.use('/api', supportRouter);
app.use('/api', customerExtrasRouter);

app.use('/api', (_req, _res, next) => {
  next(new ApiError(404, 'API endpoint not found', 'NOT_FOUND'));
});

// Serve the built React app in production.
const frontendDist = path.join(REPO_ROOT, 'frontend', 'dist');
if (env.isProduction && fs.existsSync(frontendDist)) {
  app.use(express.static(frontendDist));
  app.use((req, res, next) => {
    if (req.method === 'GET' && !req.path.startsWith('/api') && !req.path.startsWith('/uploads')) {
      res.sendFile(path.join(frontendDist, 'index.html'));
      return;
    }
    next();
  });
}

app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
  if (res.headersSent) {
    res.end();
    return;
  }
  if (err instanceof ZodError) {
    const first = err.issues[0];
    const field = first?.path?.join('.') ?? '';
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: first ? `${field ? `${field}: ` : ''}${first.message}` : 'Invalid request data',
        details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      },
    });
    return;
  }
  if (err instanceof ApiError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
    return;
  }
  if (err instanceof SyntaxError && 'body' in (err as unknown as Record<string, unknown>)) {
    res.status(400).json({ error: { code: 'BAD_JSON', message: 'Request body contains invalid JSON' } });
    return;
  }
  const message = err instanceof Error ? err.message : 'Unknown error';
  if (/UNIQUE constraint failed/i.test(message)) {
    res.status(409).json({ error: { code: 'CONFLICT', message: 'That record already exists' } });
    return;
  }
  if (/FOREIGN KEY constraint failed/i.test(message)) {
    res.status(409).json({ error: { code: 'CONFLICT', message: 'This record is still referenced by other data and cannot be changed' } });
    return;
  }
  if (!isTest) console.error('[api] Unhandled error:', err);
  try {
    run(
      `INSERT INTO error_logs (id, path, method, status_code, user_id, user_role, message, stack, created_at)
       VALUES (?, ?, ?, 500, ?, ?, ?, ?, ?)`,
      newId(),
      req.originalUrl || req.url,
      req.method,
      req.user?.id ?? null,
      req.user?.role ?? null,
      message.slice(0, 500),
      err instanceof Error ? (err.stack ?? '').slice(0, 3000) : null,
      nowIso(),
    );
  } catch {
    // never fail response if error_logs insert fails
  }
  res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: env.isProduction ? 'Something went wrong on our side. Please try again.' : `Internal server error: ${message}`,
    },
  });
});

export default app;
