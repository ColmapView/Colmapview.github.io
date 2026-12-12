import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { delimiter, dirname, resolve } from 'node:path';
import { z } from 'zod';

const sdkFiles = {
  emcc: 'emcc.py', emxx: 'em++.py', emConfig: 'em-config.py', link: 'tools/link.py',
  cmakePlatform: 'cmake/Modules/Platform/Emscripten.cmake', npmLock: 'package-lock.json',
  bindHeader: 'cache/sysroot/include/emscripten/bind.h', valHeader: 'cache/sysroot/include/emscripten/val.h',
};
const libraries = [
  'libembind', 'libembind-rtti', 'libc++', 'libc++abi', 'libc++-noexcept', 'libc++abi-noexcept',
  'libc', 'libdlmalloc', 'libcompiler_rt', 'libhtml5', 'libstubs',
];
const windowsFiles = {
  emcc: 'emscripten/emcc.bat', emxx: 'emscripten/em++.bat', emConfig: 'emscripten/em-config.bat',
  clang: 'bin/clang.exe', clangxx: 'bin/clang++.exe', wasmLd: 'bin/wasm-ld.exe',
  wasmOpt: 'bin/wasm-opt.exe', wasmFinalize: 'bin/wasm-emscripten-finalize.exe', wasmMetaDce: 'bin/wasm-metadce.exe',
  ...Object.fromEntries(libraries.map(name => [name, `emscripten/cache/sysroot/lib/wasm32-emscripten/${name}.a`])),
};

const version = z.string().regex(/^\d+\.\d+\.\d+$/);
const revision = z.string().regex(/^[0-9a-f]{40}$/);
export const digest = z.string().regex(/^[0-9a-f]{64}$/);
export const toolchainSchema = z.strictObject({
  emsdkRelease: revision, emscripten: version, emscriptenRevision: revision, cmake: version,
  ninja: z.string().regex(/^\d+\.\d+\.\d+(?:[.-][a-z0-9-]+)*$/), python: version, node: version,
});
export const dependenciesSchema = z.strictObject({
  sdk: z.record(z.enum(Object.keys(sdkFiles)), digest),
  windows: z.record(z.enum(['cmake', 'ninja', 'node', 'python', 'pythonDll', ...Object.keys(windowsFiles)]), digest),
});

function onPath(name) {
  for (const dir of process.env.PATH.split(delimiter)) {
    const file = resolve(dir, name);
    if (dir && existsSync(file)) return file;
  }
  throw new Error(`Missing ${name} on PATH. Provision the pinned WASM toolchain offline.`);
}

function requireVersion(name, actual, expected) {
  if (actual !== expected) throw new Error(`${name} version mismatch: expected ${expected}, got ${actual}`);
}

export async function verifyDependencies(base, files, expected) {
  for (const [name, file] of Object.entries(files)) {
    const hash = createHash('sha256');
    for await (const chunk of createReadStream(resolve(base, file))) hash.update(chunk);
    if (hash.digest('hex') !== expected[name]) throw new Error(`WASM dependency SHA-256 mismatch: ${name}`);
  }
}

export async function prepareToolchain(source, { toolchain: pin, dependencies }) {
  const windows = process.platform === 'win32';
  const sdk = resolve((!windows && process.env.EMSDK) || resolve(source, 'emsdk'));
  const upstream = resolve(sdk, 'upstream');
  const em = resolve(upstream, 'emscripten');
  const cmake = windows ? resolve(source, `cmake-${pin.cmake}-windows-x86_64/bin/cmake.exe`) : onPath('cmake');
  const ninja = onPath(windows ? 'ninja.exe' : 'ninja');
  const python = windows ? resolve(sdk, `python/${pin.python}_64bit/python.exe`) : onPath('python3');
  const node = resolve(sdk, `node/${pin.node}_64bit/bin`, windows ? 'node.exe' : 'node');
  const metadata = name => readFileSync(resolve(upstream, name), 'utf8').trim();
  requireVersion('emsdk', metadata('.emsdk_version'), `releases-${pin.emsdkRelease}-64bit`);
  requireVersion('Emscripten', JSON.parse(metadata('emscripten/emscripten-version.txt')), pin.emscripten);
  requireVersion('Emscripten revision', metadata('emscripten/emscripten-revision.txt'), pin.emscriptenRevision);
  await verifyDependencies(em, sdkFiles, dependencies.sdk);
  if (windows) {
    const pythonAbi = pin.python.split('.').slice(0, 2).join('');
    await verifyDependencies(upstream, {
      cmake, ninja, node, python, pythonDll: resolve(dirname(python), `python${pythonAbi}.dll`), ...windowsFiles,
    }, dependencies.windows);
  }

  // Do not inherit user CMake flags, SDK overrides or a user-level .emscripten file.
  const { SystemRoot, ComSpec, PATHEXT, PATH } = process.env;
  const env = {
    SystemRoot, ComSpec, PATHEXT,
    PATH: [dirname(python), dirname(node), dirname(cmake), dirname(ninja), em, PATH].join(delimiter),
    EM_LLVM_ROOT: resolve(upstream, 'bin'), EM_BINARYEN_ROOT: upstream, EM_NODE_JS: node,
    EMSDK_PYTHON: python, EM_CACHE: resolve(em, 'cache'), EM_FROZEN_CACHE: '1',
    SOURCE_DATE_EPOCH: '0', TZ: 'UTC', LC_ALL: 'C', PYTHONHASHSEED: '0', BINARYEN_CORES: '1',
  };
  const firstLine = file => execFileSync(file, ['--version'], { env, encoding: 'utf8' }).split(/\r?\n/, 1)[0];
  requireVersion('CMake', firstLine(cmake), `cmake version ${pin.cmake}`);
  requireVersion('Ninja', firstLine(ninja), pin.ninja);
  requireVersion('Python', firstLine(python), `Python ${pin.python}`);
  requireVersion('Node', firstLine(node), `v${pin.node}`);

  return function compile(dir) {
    // Emscripten reads EM_* overrides only when its config file exists.
    const config = resolve(dir, 'emscripten.cfg');
    writeFileSync(config, '');
    const options = {
      cwd: dir, stdio: 'inherit',
      env: { ...env, EM_CONFIG: config, TEMP: dir, TMP: dir, TMPDIR: dir, HOME: dir, USERPROFILE: dir },
    };
    execFileSync(cmake, [
      '-S', source, '-B', dir, '-G', 'Ninja', `-DCMAKE_MAKE_PROGRAM=${ninja}`,
      `-DCMAKE_TOOLCHAIN_FILE=${resolve(em, sdkFiles.cmakePlatform)}`, `-DCMAKE_CROSSCOMPILING_EMULATOR=${node}`,
      '-DCMAKE_BUILD_TYPE=Release', '-DCOLMAP_WASM_LTO=OFF',
    ], options);
    execFileSync(cmake, ['--build', dir, '--target', 'colmap_wasm', '--parallel'], options);
  };
}
