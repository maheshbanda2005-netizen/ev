import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findPython } from './find-python.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const python = findPython();

if (!python) {
  console.error('Python 3 was not found. Run `npm run setup:python` (or install Python 3.11+) and `pip install -r ai-engine/requirements.txt`.');
  process.exit(1);
}

const result = spawnSync(
  python.bin,
  [...python.prefix, join(here, 'training', 'train_models.py')],
  { stdio: 'inherit', cwd: here }
);
process.exit(result.status ?? 1);
