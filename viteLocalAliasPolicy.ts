import * as path from 'node:path';

export interface ViteLocalAliasPolicyOptions {
  env: Record<string, string | undefined>;
  rootDir: string;
  pathExists: (targetPath: string) => boolean;
}

export interface ViteLocalAliasPolicy {
  aliases: Record<string, string>;
  localGsToolboxSourcePath: string;
}

export function resolveViteLocalAliasPolicy({
  env,
  rootDir,
  pathExists,
}: ViteLocalAliasPolicyOptions): ViteLocalAliasPolicy {
  const localGsToolboxSourcePath = path.resolve(rootDir, '../../gsplat/packages/gs-toolbox/ts/src/index.ts');
  const aliases: Record<string, string> = {
    '@': path.resolve(rootDir, './src'),
  };

  if (env.VITE_USE_LOCAL_GS_TOOLBOX_SOURCE === '1' && pathExists(localGsToolboxSourcePath)) {
    aliases['gs-toolbox'] = localGsToolboxSourcePath;
  }

  return {
    aliases,
    localGsToolboxSourcePath,
  };
}
