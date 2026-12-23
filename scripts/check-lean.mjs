import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const formalDir = path.join(rootDir, 'formal');

function resolveLakeBinary() {
  const candidates = ['lake'];
  const elanLake = path.join(
    homedir(),
    '.elan',
    'bin',
    process.platform === 'win32' ? 'lake.exe' : 'lake',
  );
  if (existsSync(elanLake)) {
    candidates.unshift(elanLake);
  }
  for (const bin of candidates) {
    const probe = spawnSync(bin, ['--version'], {
      stdio: 'ignore',
      shell: false,
    });
    if (probe.status === 0) {
      return bin;
    }
  }
  return null;
}

if (!existsSync(formalDir)) {
  console.log('[check:lean] formal/ directory not found; skipping.');
  process.exit(0);
}

const lakeBin = resolveLakeBinary();
if (!lakeBin) {
  console.log('[check:lean] Lean/Lake toolchain not installed on this machine; skipping.');
  process.exit(0);
}

const result = spawnSync(lakeBin, ['build'], {
  cwd: formalDir,
  stdio: 'inherit',
  shell: false,
});

if (result.error) {
  console.error('[check:lean] Failed to invoke lake:', result.error.message);
  process.exit(1);
}

process.exit(result.status ?? 1);
