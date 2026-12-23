import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { ResolvedConfig, ViteDevServer } from 'vite';
import { describe, expect, it, vi } from 'vitest';
import {
  LIBARCHIVE_WASM_PUBLIC_PATH,
  libarchiveAsset,
  libarchiveWasmUrlGuard,
  stripLibarchiveFallbackWasmUrl,
} from '../../viteLibarchiveAsset';

type Middleware = (req: IncomingMessage, res: ServerResponse, next: () => void) => void;

function runTransform(code: string, id: string) {
  const hook = libarchiveWasmUrlGuard().transform;
  const fn = typeof hook === 'function' ? hook : hook?.handler;
  if (!fn) throw new Error('Expected transform hook on libarchiveWasmUrlGuard.');
  return fn.call({} as never, code, id);
}

describe('libarchive asset deduplication', () => {
  it('rewrites the installed libarchive.js fallback URL without leaving a duplicate asset URL', () => {
    const gluePath = createRequire(import.meta.url).resolve('libarchive.js/src/webworker/wasm-gen/libarchive.js');
    const source = readFileSync(gluePath, 'utf8');
    expect(source).toMatch(/new\s+URL\(\s*['"]libarchive\.wasm['"]\s*,\s*import\.meta\.url\s*\)\.href/);

    const transformed = stripLibarchiveFallbackWasmUrl(source);
    expect(transformed).toContain('locateFile("libarchive.wasm")');
    expect(transformed).not.toMatch(/new\s+URL\([^)]*libarchive\.wasm/);
  });

  it('transforms POSIX and Windows libarchive.js paths (with or without queries) and ignores other modules', () => {
    const sample = 'wasmBinaryFile = new URL("libarchive.wasm", import.meta.url).href;';
    const expected = 'wasmBinaryFile = locateFile("libarchive.wasm");';

    expect(runTransform(sample, '/repo/node_modules/libarchive.js/src/webworker/wasm-gen/libarchive.js'))
      .toEqual({ code: expected, map: null });
    expect(runTransform(sample, 'C:\\repo\\node_modules\\libarchive.js\\src\\webworker\\wasm-gen\\libarchive.js?v=123'))
      .toEqual({ code: expected, map: null });
    expect(runTransform(sample, '/repo/src/archive/nativeArchive.ts')).toBeUndefined();
    expect(runTransform('export const ok = true;', '/repo/node_modules/libarchive.js/src/webworker/wasm-gen/libarchive.js'))
      .toBeUndefined();
  });

  it('emits workers/libarchive.wasm with WASM magic bytes during build', () => {
    const [, assetPlugin] = libarchiveAsset();
    const emitFile = vi.fn();
    const hook = assetPlugin.generateBundle;
    const fn = typeof hook === 'function' ? hook : hook?.handler;
    if (!fn) throw new Error('Expected generateBundle hook on libarchive-wasm-asset.');

    fn.call({ emitFile } as never, {} as never, {} as never, false);

    expect(emitFile).toHaveBeenCalledOnce();
    const [asset] = emitFile.mock.calls[0];
    expect(asset.type).toBe('asset');
    expect(asset.fileName).toBe(LIBARCHIVE_WASM_PUBLIC_PATH);
    expect(Array.from((asset.source as Uint8Array).slice(0, 4))).toEqual([0x00, 0x61, 0x73, 0x6d]);
  });

  it('serves workers/libarchive.wasm under / and /v1.2.3/ for GET and HEAD and passes other routes through', () => {
    for (const base of ['/', '/v1.2.3/']) {
      const [, assetPlugin] = libarchiveAsset();
      const configHook = assetPlugin.configResolved;
      const onConfig = typeof configHook === 'function' ? configHook : configHook?.handler;
      onConfig?.call({} as never, { base } as ResolvedConfig);

      let middleware: Middleware | undefined;
      const server = {
        middlewares: {
          use: (fn: Middleware) => { middleware = fn; },
        },
      } as unknown as ViteDevServer;
      const serverHook = assetPlugin.configureServer;
      const onServer = typeof serverHook === 'function' ? serverHook : serverHook?.handler;
      onServer?.call({} as never, server);
      if (!middleware) throw new Error('Expected configureServer to register middleware.');

      // GET match
      const getHead = vi.fn();
      const getEnd = vi.fn();
      const getNext = vi.fn();
      middleware(
        { method: 'GET', url: `${base}${LIBARCHIVE_WASM_PUBLIC_PATH}?cache=1` } as IncomingMessage,
        { writeHead: getHead, end: getEnd } as unknown as ServerResponse,
        getNext,
      );
      expect(getNext).not.toHaveBeenCalled();
      expect(getHead).toHaveBeenCalledWith(200, expect.objectContaining({
        'Content-Type': 'application/wasm',
        'Cache-Control': 'no-store',
      }));
      const getBody = getEnd.mock.calls[0][0] as Uint8Array;
      expect(Array.from(getBody.slice(0, 4))).toEqual([0x00, 0x61, 0x73, 0x6d]);

      // HEAD match
      const headWrite = vi.fn();
      const headEnd = vi.fn();
      const headNext = vi.fn();
      middleware(
        { method: 'HEAD', url: `${base}${LIBARCHIVE_WASM_PUBLIC_PATH}` } as IncomingMessage,
        { writeHead: headWrite, end: headEnd } as unknown as ServerResponse,
        headNext,
      );
      expect(headNext).not.toHaveBeenCalled();
      expect(headWrite).toHaveBeenCalledWith(200, expect.objectContaining({
        'Content-Type': 'application/wasm',
        'Content-Length': getBody.byteLength,
      }));
      expect(headEnd).toHaveBeenCalledWith(undefined);

      // Unrelated route and non-read method pass through
      const otherNext = vi.fn();
      middleware(
        { method: 'GET', url: `${base}index.html` } as IncomingMessage,
        {} as ServerResponse,
        otherNext,
      );
      expect(otherNext).toHaveBeenCalledOnce();

      const postNext = vi.fn();
      middleware(
        { method: 'POST', url: `${base}${LIBARCHIVE_WASM_PUBLIC_PATH}` } as IncomingMessage,
        {} as ServerResponse,
        postNext,
      );
      expect(postNext).toHaveBeenCalledOnce();
    }
  });
});
