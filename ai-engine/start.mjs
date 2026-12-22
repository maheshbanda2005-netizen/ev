import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findPython } from './find-python.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const python = findPython();

if (!python) {
  console.error('[ai] Python 3 was not found. Install Python or run npm run setup:python. The API will use its deterministic fallback analyzer.');
  process.exit(0);
}

const modelPath = join(here, 'models', 'soh_model.joblib');
if (!existsSync(modelPath)) {
  console.log('[ai] Model artifacts missing. Training demo models first...');
  const trained = spawnSync(python.bin, [...python.prefix, join(here, 'training', 'train_models.py')], {
    stdio: 'inherit',
    cwd: here,
  });
  if (trained.status !== 0) {
    console.error('[ai] Training failed. The backend will use its fallback analyzer.');
    process.exit(0);
  }
}

const port = process.env.AI_PORT || '8000';
console.log(`[ai] Starting FastAPI ML service on http://127.0.0.1:${port}`);
const child = spawn(
  python.bin,
  [
    ...python.prefix,
    '-m',
    'uvicorn',
    'main:app',
    '--host',
    '127.0.0.1',
    '--port',
    port,
    '--app-dir',
    here,
  ],
  { stdio: 'inherit', cwd: here, env: { ...process.env, PYTHONUNBUFFERED: '1' } }
);

child.on('exit', (code) => process.exit(code ?? 0));
process.on('SIGINT', () => child.kill('SIGINT'));
process.on('SIGTERM', () => child.kill('SIGTERM'));
