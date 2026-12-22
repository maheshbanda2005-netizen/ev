// Find a suitable Python interpreter for the local AI engine.
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');

export function findPython() {
  const candidates = [];
  if (process.env.PYTHON_BIN) candidates.push(process.env.PYTHON_BIN);
  candidates.push(join(root, '.tools', 'python', 'python.exe'));
  candidates.push(join(root, '.tools', 'python', 'bin', 'python'));
  candidates.push('python');
  candidates.push('python3');
  candidates.push('py');

  for (const candidate of candidates) {
    if (candidate.includes('\\') || candidate.includes('/')) {
      if (!existsSync(candidate)) continue;
    }
    const args = candidate === 'py' ? ['-3', '--version'] : ['--version'];
    try {
      const result = spawnSync(candidate, args, { encoding: 'utf8' });
      if (result.status === 0 && /Python 3\./.test(`${result.stdout} ${result.stderr}`)) {
        return { bin: candidate, prefix: candidate === 'py' ? ['-3'] : [] };
      }
    } catch {
      // try next candidate
    }
  }
  return null;
}
