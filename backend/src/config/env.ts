import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const here = path.dirname(fileURLToPath(import.meta.url));
// Works for both `src/config` (tsx) and `dist/config` (compiled JS): both are two levels below backend/.
export const BACKEND_ROOT = path.resolve(here, '..', '..');
export const REPO_ROOT = path.resolve(BACKEND_ROOT, '..');

dotenv.config({ path: path.join(REPO_ROOT, '.env'), quiet: true });
dotenv.config({ path: path.join(BACKEND_ROOT, '.env'), quiet: true });

function resolveFromRepo(value: string): string {
  return path.isAbsolute(value) ? value : path.resolve(REPO_ROOT, value);
}

const isProduction = process.env.NODE_ENV === 'production';

export const env = {
  nodeEnv: process.env.NODE_ENV ?? 'development',
  isProduction,
  port: Number(process.env.PORT ?? 4000),
  jwtSecret: process.env.JWT_SECRET ?? 'ev-care-charge-development-secret-change-me-in-production-2026',
  dbPath: resolveFromRepo(process.env.DB_PATH ?? 'backend/data/evcare.db'),
  uploadsDir: resolveFromRepo(process.env.UPLOADS_DIR ?? 'backend/uploads'),
  aiServiceUrl: (process.env.AI_SERVICE_URL ?? 'http://127.0.0.1:8000').replace(/\/$/, ''),
  publicUrl: (process.env.PUBLIC_URL ?? `http://localhost:${process.env.PORT ?? 4000}`).replace(/\/$/, ''),
  corsOrigins: (process.env.CORS_ORIGIN ?? 'http://localhost:5173,http://127.0.0.1:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  frontendUrl: process.env.FRONTEND_URL ?? 'http://localhost:5173',
};
