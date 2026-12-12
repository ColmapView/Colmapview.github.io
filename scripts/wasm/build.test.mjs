import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { hash } from 'node:crypto';
import {
  appendFileSync, copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync,
  renameSync, rmSync, writeFileSync,
} from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { cleanBuild, finishBuild, inspectRelease, sourceInventory } from './release.mjs';
import { verifyDependencies } from './toolchain.mjs';

const js = 'colmap_wasm.js';
const wasm = 'colmap_wasm.wasm';
const lock = 'scripts/wasm/manifest.json';
const files = [lock, `public/wasm/${js}`, `public/wasm/${wasm}`];

// Exercise real files without requiring the private tree or modifying any checkout assets.
function checkout(t, privateInputs = false) {
  mkdirSync('.tmp', { recursive: true });
  const root = mkdtempSync(resolve('.tmp', 'wasm-test-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const path = file => resolve(root, file);
  const snapshot = () => files.map(file => readFileSync(path(file)));
  for (const dir of ['scripts/wasm', 'public/wasm']) mkdirSync(path(dir), { recursive: true });
  for (const file of files) copyFileSync(file, path(file));
  if (privateInputs) {
    const source = path('colmap-wasm');
    mkdirSync(resolve(source, 'include'), { recursive: true });
    mkdirSync(resolve(source, 'src/nested'), { recursive: true });
    writeFileSync(resolve(source, 'CMakeLists.txt'), 'project(example)\n');
    writeFileSync(resolve(source, 'include/example.h'), 'int example();\n');
    writeFileSync(resolve(source, 'src/nested/example.cpp'), 'int example() { return 1; }\n');
    const manifest = JSON.parse(readFileSync(path(lock)));
    manifest.sources = sourceInventory(source);
    writeFileSync(path(lock), JSON.stringify(manifest));
  }
  return { root, path, snapshot };
}

function changedPair(pair) {
  return {
    [js]: Buffer.concat([pair[js], Buffer.from('\n')]),
    // An extra valid custom section: byte equality matters even for runnable modules.
    [wasm]: Buffer.concat([pair[wasm], Buffer.from([0, 2, 1, 120])]),
  };
}

test('public checkout verifies without the SDK but cannot build, refresh or bypass the argument guard', t => {
  const { root, snapshot } = checkout(t);
  const before = snapshot();
  const run = (script, ...args) => spawnSync(process.execPath, [resolve(`scripts/wasm/${script}.mjs`), ...args], {
    cwd: root, encoding: 'utf8',
  });
  const checked = run('verify');
  assert.equal(checked.status, 0, checked.stderr);
  assert.match(checked.stdout, /Public checkout/);
  for (const args of [[], ['--refresh'], ['--refresh', '--force']]) {
    const result = run('build', ...args);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, args.length > 1 ? /Usage:/ : /Private colmap-wasm inputs are required/);
  }
  assert.deepEqual(snapshot(), before);
});

test('Git CRLF checkouts preserve the locked JS bytes; mixed endings and changed JS do not', t => {
  const { root, path } = checkout(t);
  const file = path(`public/wasm/${js}`);
  const original = inspectRelease(root).published[js];
  writeFileSync(file, original.toString().replaceAll('\n', '\r\n'));
  assert.deepEqual(inspectRelease(root).published[js], original);
  appendFileSync(file, '\n');
  assert.throws(() => inspectRelease(root), /Expected LF/);
  writeFileSync(file, Buffer.concat([original, Buffer.from(' ')]));
  assert.throws(() => inspectRelease(root), /js SHA-256 mismatch/);
});

test('a missing or drifted public module blocks even an intentional refresh', t => {
  const { root, path } = checkout(t, true);
  const file = path(`public/wasm/${wasm}`);
  writeFileSync(file, changedPair(inspectRelease(root).published)[wasm]);
  assert.throws(() => inspectRelease(root, 'refresh'), /wasm SHA-256 mismatch/);
  rmSync(file);
  assert.throws(() => inspectRelease(root), { code: 'ENOENT' });
});

test('private inventory detects moved, added, removed and edited build inputs', t => {
  const { root, path } = checkout(t, true);
  const from = path('colmap-wasm/src/nested/example.cpp');
  const to = path('colmap-wasm/src/moved.cpp');
  const drift = () => assert.throws(() => inspectRelease(root), /source inventory differs/);
  renameSync(from, to);
  drift();
  copyFileSync(to, from);
  drift();
  rmSync(to);
  const expected = inspectRelease(root).manifest.sources;
  rmSync(from);
  drift();
  writeFileSync(from, 'int example() { return 1; }\n');
  assert.deepEqual(inspectRelease(root).sources, expected);
  appendFileSync(path('colmap-wasm/CMakeLists.txt'), 'add_compile_options(-O0)\n');
  drift();
});

test('a changed dependency or a manifest missing its pin fails closed', async t => {
  const { root, path } = checkout(t);
  const file = `public/wasm/${wasm}`;
  const expected = { library: hash('sha256', readFileSync(path(file))) };
  appendFileSync(path(file), '\0');
  await assert.rejects(verifyDependencies(root, { library: file }, expected), /SHA-256 mismatch: library/);
  const manifest = JSON.parse(readFileSync(path(lock)));
  delete manifest.dependencies.sdk.emcc;
  writeFileSync(path(lock), JSON.stringify(manifest));
  assert.throws(() => inspectRelease(root), /emcc/);
});

test('failed or incomplete builds leave no stale output for the next build', t => {
  const { root, path, snapshot } = checkout(t, true);
  const before = snapshot();
  assert.throws(() => cleanBuild(root, dir => {
    copyFileSync(path(`public/wasm/${wasm}`), resolve(dir, wasm));
  }), /colmap_wasm\.js/);
  assert.throws(() => cleanBuild(root, dir => {
    writeFileSync(resolve(dir, js), 'export default 1;\n');
  }), /colmap_wasm\.wasm/);
  assert.deepEqual(readdirSync(path('.tmp')), []);
  assert.deepEqual(snapshot(), before);
});

test('unreproducible candidates cannot refresh; a stable but different pair cannot auto-install', t => {
  const { root, snapshot } = checkout(t, true);
  const before = snapshot();
  const release = inspectRelease(root, 'build');
  const candidate = changedPair(release.published);
  for (const name of [js, wasm]) {
    const other = { ...candidate, [name]: release.published[name] };
    assert.throws(() => finishBuild(inspectRelease(root, 'refresh'), candidate, other), /Clean builds differ/);
  }
  assert.throws(() => finishBuild(release, candidate, changedPair(release.published)), /differ from the published pair/);
  assert.deepEqual(snapshot(), before);
});

test('refresh rejects inputs changed mid-build, then installs both reviewed outputs and the new inventory', t => {
  const { root, path, snapshot } = checkout(t, true);
  const before = snapshot();
  const release = inspectRelease(root, 'refresh');
  const candidate = changedPair(release.published);
  const second = changedPair(release.published);
  appendFileSync(path('colmap-wasm/include/example.h'), 'int changed();\n');
  assert.throws(() => finishBuild(release, candidate, second), /changed during the build/);
  assert.deepEqual(snapshot(), before);
  const updated = inspectRelease(root, 'refresh');
  finishBuild(updated, candidate, second);
  const installed = inspectRelease(root, 'build');
  assert.deepEqual(installed.published, candidate);
  assert.notDeepEqual(installed.manifest.sources, release.manifest.sources);
  assert.deepEqual(finishBuild(installed, candidate, second), installed.manifest.artifacts);
});
