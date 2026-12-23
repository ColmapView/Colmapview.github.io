import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { Plugin, ResolvedConfig } from 'vite';

export const LIBARCHIVE_WASM_PUBLIC_PATH = 'workers/libarchive.wasm';

const LIBARCHIVE_GLUE_SUFFIX = '/libarchive.js/src/webworker/wasm-gen/libarchive.js';
const FALLBACK_WASM_URL_PATTERN = /new\s+URL\(\s*['"]libarchive\.wasm['"]\s*,\s*import\.meta\.url\s*\)\.href/g;

/**
 * Replace libarchive.js's unreachable `new URL('libarchive.wasm', import.meta.url).href`
 * fallback with the Emscripten `locateFile` helper so Vite does not emit a second
 * duplicate copy into `assets/`.
 */
export function stripLibarchiveFallbackWasmUrl(code: string): string {
  return code.replace(FALLBACK_WASM_URL_PATTERN, 'locateFile("libarchive.wasm")');
}

/**
 * Pre-transform guard run in both the main build and worker child builds before
 * Vite's built-in `vite:asset-import-meta-url` plugin sees `libarchive.js`.
 */
export function libarchiveWasmUrlGuard(): Plugin {
  return {
    name: 'libarchive-wasm-url-guard',
    enforce: 'pre',
    apply: 'build',
    transform(code, id) {
      const normalized = id.split('?', 1)[0].replace(/\\/g, '/');
      if (!normalized.endsWith(LIBARCHIVE_GLUE_SUFFIX)) return;
      const next = stripLibarchiveFallbackWasmUrl(code);
      if (next === code) return;
      return { code: next, map: null };
    },
  };
}

/**
 * Serve and emit `libarchive.wasm` once at `${base}workers/libarchive.wasm` directly
 * from `node_modules/libarchive.js`, avoiding both a checked-in binary copy and
 * Vite's duplicate `assets/libarchive-*.wasm` asset.
 */
export function libarchiveAsset(): Plugin[] {
  let config: ResolvedConfig;
  let cached: Uint8Array | undefined;
  const bytes = (): Uint8Array => {
    if (!cached) {
      const file = createRequire(import.meta.url).resolve('libarchive.js/src/webworker/wasm-gen/libarchive.wasm');
      const raw = readFileSync(file);
      cached = new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
    }
    return cached;
  };

  return [
    libarchiveWasmUrlGuard(),
    {
      name: 'libarchive-wasm-asset',
      configResolved(value) { config = value; },
      configureServer(server) {
        server.middlewares.use((request, response, next) => {
          const isRead = request.method === 'GET' || request.method === 'HEAD';
          if (!isRead || request.url?.split('?')[0] !== config.base + LIBARCHIVE_WASM_PUBLIC_PATH) {
            next();
            return;
          }
          const body = bytes();
          response.writeHead(200, {
            'Content-Type': 'application/wasm',
            'Content-Length': body.byteLength,
            'Cache-Control': 'no-store',
          });
          response.end(request.method === 'HEAD' ? undefined : body);
        });
      },
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: LIBARCHIVE_WASM_PUBLIC_PATH, source: bytes() });
      },
    },
  ];
}
