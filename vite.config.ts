import { defineConfig } from 'vitest/config';
import { loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import * as path from 'node:path';
import pkg from './package.json';
import { resolveViteLocalAliasPolicy } from './viteLocalAliasPolicy';
import { videoDecoderAsset } from './viteVideoDecoderAsset';
import { libarchiveAsset, libarchiveWasmUrlGuard } from './viteLibarchiveAsset';
import { licenseNotices } from './viteLicenseNotices';

export default defineConfig(({ mode }) => {
  const googleDriveClientId = process.env.VITE_GOOGLE_DRIVE_CLIENT_ID
    ?? loadEnv(mode, __dirname, 'VITE_GOOGLE_DRIVE_CLIENT_ID').VITE_GOOGLE_DRIVE_CLIENT_ID;
  const googleDriveSignInEnabled = Boolean(googleDriveClientId?.trim());
  const localAliasPolicy = resolveViteLocalAliasPolicy({
    env: process.env,
    rootDir: __dirname,
    pathExists: fs.existsSync,
  });
  const topLevelThreePath = path.resolve(__dirname, 'node_modules/three').replace(/\\/g, '/');

  const e2eHarnessPlugin = {
    name: 'e2e-webgpu-harness',
    configureServer(server: import('vite').ViteDevServer) {
      const harnessPath = path.resolve(__dirname, 'e2e/webgpu-harness.html');
      server.middlewares.use((req, res, next) => {
        if (req.url?.split('?')[0] !== '/e2e-webgpu-harness.html') {
          next();
          return;
        }
        res.statusCode = 200;
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.end(fs.readFileSync(harnessPath));
      });
    },
  };

  return {
    plugins: [react(), videoDecoderAsset(), ...libarchiveAsset(), licenseNotices(__dirname), e2eHarnessPlugin],
    worker: { format: 'es', plugins: () => [libarchiveWasmUrlGuard()] },

    test: {
      globals: true,
      coverage: {
        provider: 'v8',
        reporter: ['text', 'json', 'html'],
        include: [
          'src/utils/**',
          'src/parsers/**',
          'src/splat/**',
          'src/components/viewer3d/SplatPsnrEvaluator*',
          'src/components/viewer3d/splatPsnrMetric.ts',
        ],
      },
      projects: [
        {
          extends: true,
          test: {
            name: 'node',
            environment: 'node',
            include: [
              'src/sfm/**/*.test.ts',
              'src/splat/training/**/*.test.ts',
              'src/splat/loaders/**/*.test.ts',
              'src/vfs/**/*.test.ts',
              'src/test/testPractices.test.ts',
              'src/test/viewerRules.test.ts',
            ],
            exclude: [
              '**/node_modules/**',
              '**/.git/**',
              'src/sfm/detectRaster.test.ts',
              'src/splat/training/inputs.test.ts',
              'src/vfs/sceneVfs.test.ts',
            ],
          },
        },
        {
          extends: true,
          test: {
            name: 'jsdom',
            environment: 'jsdom',
            setupFiles: ['./src/test/setup.ts'],
            include: ['src/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],
            exclude: [
              '**/node_modules/**',
              '**/.git/**',
              'src/sfm/**/*.test.ts',
              'src/splat/training/**/*.test.ts',
              'src/splat/loaders/**/*.test.ts',
              'src/vfs/**/*.test.ts',
              'src/test/testPractices.test.ts',
              'src/test/viewerRules.test.ts',
            ],
          },
        },
        {
          extends: true,
          test: {
            name: 'jsdom-overrides',
            environment: 'jsdom',
            setupFiles: ['./src/test/setup.ts'],
            include: [
              'src/sfm/detectRaster.test.ts',
              'src/splat/training/inputs.test.ts',
              'src/vfs/sceneVfs.test.ts',
            ],
          },
        },
      ],
    },

    define: {
      __APP_VERSION__: JSON.stringify(pkg.version),
    },

    base: process.env.VITE_BASE || '/',

    resolve: {
      alias: [
        ...Object.entries(localAliasPolicy.aliases).map(([find, replacement]) => ({ find, replacement })),
        { find: /^three$/, replacement: `${topLevelThreePath}/build/three.module.js` },
        { find: /^three\/addons$/, replacement: `${topLevelThreePath}/examples/jsm/Addons.js` },
        { find: /^three\/addons\/(.*)$/, replacement: `${topLevelThreePath}/examples/jsm/$1` },
        { find: /^three\/examples\/fonts\/(.*)$/, replacement: `${topLevelThreePath}/examples/fonts/$1` },
        { find: /^three\/examples\/jsm\/(.*)$/, replacement: `${topLevelThreePath}/examples/jsm/$1` },
        { find: /^three\/src\/(.*)$/, replacement: `${topLevelThreePath}/src/$1` },
        { find: /^three\/tsl$/, replacement: `${topLevelThreePath}/build/three.tsl.js` },
        { find: /^three\/webgpu$/, replacement: `${topLevelThreePath}/build/three.webgpu.js` },
      ],
      dedupe: ['three'],
    },

    server: {
      port: 5173,
      open: true,
      // Fast Refresh can preserve stale R3F hook state after deep renderer edits.
      // Use full reloads in dev so hook-order changes cannot survive in the browser.
      hmr: false,
      // Ignore this checkout's scratch files, including when the checkout itself
      // lives inside a parent .tmp worktree directory.
      watch: { ignored: ['colmap-wasm', '.tmp', '.playwright-cli', 'test-results', 'playwright-report']
        .map(directory => path.resolve(__dirname, directory).replace(/\\/g, '/') + '/**') },
      // OAuth popups need their opener. Keep optional SharedArrayBuffer isolation
      // only when Google sign-in is not configured; production Pages is also unisolated.
      headers: googleDriveSignInEnabled ? {
        'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
      } : {
        'Cross-Origin-Opener-Policy': 'same-origin',
        'Cross-Origin-Embedder-Policy': 'require-corp',
      },
    },

    build: {
      outDir: 'dist',
      assetsDir: 'assets',
      license: { fileName: 'licenses/dependencies.json' },
      sourcemap: false,
      target: 'esnext',
      // Spark is an optional, separately loaded renderer.
      chunkSizeWarningLimit: 3000,
      rollupOptions: {
        output: {
          manualChunks(id) {
            const norm = id.replace(/\\/g, '/');
            if (/\/node_modules\/(react|react-dom|scheduler)\//.test(norm)) {
              return 'react-vendor';
            }
            if (/\/node_modules\/(three|@react-three\/fiber)\//.test(norm)) {
              return 'three-vendor';
            }
            if (/\/node_modules\/@sparkjsdev\/spark\//.test(norm)) {
              return 'spark-vendor';
            }
            if (/\/node_modules\/@tanstack\/react-virtual\//.test(norm)) {
              return 'ui-vendor';
            }
            return undefined;
          },
        },
      },
    },

    optimizeDeps: {
      // Avoid scanning HTML fixtures in SDKs and nested scratch checkouts.
      entries: ['index.html'],
      // Archive workers use deep imports outside the initial scan. Pre-bundle
      // them so first archive use cannot invalidate a concurrent ZIP export.
      include: [
        'react', 'react-dom', 'three', '@zip.js/zip.js/lib/zip-core-native.js',
        'libarchive.js/src/webworker/wasm-gen/libarchive.js',
        'libarchive.js/src/webworker/wasm-module.js',
          'fzstd',
      ],
    },

    // Include WASM files as assets
    assetsInclude: ['**/*.wasm'],
  };
});
