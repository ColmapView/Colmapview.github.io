import { describe, expect, it } from 'vitest';
import * as path from 'node:path';
import { resolveViteLocalAliasPolicy } from '../../viteLocalAliasPolicy';

const rootDir = path.resolve('/repo/colmap-webview');

function makePathExists(existingPaths: string[]) {
  const normalized = new Set(existingPaths.map((targetPath) => path.normalize(targetPath)));
  return (targetPath: string) => normalized.has(path.normalize(targetPath));
}

function makePolicy({
  env = {},
  localToolboxExists = true,
}: {
  env?: Record<string, string | undefined>;
  localToolboxExists?: boolean;
} = {}) {
  const localToolboxPath = path.resolve(rootDir, '../../gsplat/packages/gs-toolbox/ts/src/index.ts');
  const existingPaths = localToolboxExists ? [localToolboxPath] : [];

  return resolveViteLocalAliasPolicy({
    env,
    rootDir,
    pathExists: makePathExists(existingPaths),
  });
}

function slashPath(targetPath: string): string {
  return targetPath.replaceAll('\\', '/');
}

describe('Vite local alias policy', () => {
  it('keeps installed dependencies without explicit local opt-in, even when checkouts exist', () => {
    const policy = makePolicy();

    expect(policy.aliases).not.toHaveProperty('gs-toolbox');
  });

  it('keeps the installed toolbox when requested local source is absent', () => {
    const policy = makePolicy({
      env: { VITE_USE_LOCAL_GS_TOOLBOX_SOURCE: '1' },
      localToolboxExists: false,
    });

    expect(policy.aliases).not.toHaveProperty('gs-toolbox');
  });

  it('enables local gs-toolbox source only when explicitly requested and present', () => {
    const policy = makePolicy({
      env: { VITE_USE_LOCAL_GS_TOOLBOX_SOURCE: '1' },
    });

    expect(slashPath(policy.aliases['gs-toolbox'])).toContain('/gsplat/packages/gs-toolbox/ts/src/index.ts');
  });
});
