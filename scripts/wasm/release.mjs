import { hash } from 'node:crypto';
import {
  copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync,
  renameSync, rmSync, writeFileSync,
} from 'node:fs';
import { resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import { dependenciesSchema, digest, toolchainSchema } from './toolchain.mjs';

const names = ['colmap_wasm.js', 'colmap_wasm.wasm'];
const manifestSchema = z.strictObject({
  version: z.literal(1), toolchain: toolchainSchema, dependencies: dependenciesSchema,
  sources: z.record(digest, digest).refine(files => Object.keys(files).length > 0),
  artifacts: z.record(z.enum(names), digest),
});
const sha256 = bytes => hash('sha256', bytes);
const digests = pair => Object.fromEntries(names.map(name => [name, sha256(pair[name])]));

function readFile(file) {
  if (!lstatSync(file).isFile()) throw new Error(`Expected a regular file: ${file}`);
  return readFileSync(file);
}

// Name hashes detect additions, deletions and moves without publishing the private tree.
export function sourceInventory(source) {
  const paths = ['CMakeLists.txt'];
  function walk(dir) {
    const folder = resolve(source, dir);
    if (!lstatSync(folder).isDirectory()) throw new Error(`Expected a source directory: ${dir}`);
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      const path = `${dir}/${entry.name}`;
      if (entry.isDirectory()) walk(path);
      else paths.push(path);
    }
  }
  walk('include');
  walk('src');
  return Object.fromEntries(paths.sort().map(path => [sha256(path), sha256(readFile(resolve(source, path)))]));
}

function readPair(dir, published = false) {
  return Object.fromEntries(names.map(name => {
    let bytes = readFile(resolve(dir, name));
    if (name.endsWith('.js')) {
      if (!bytes.length) throw new Error(`Empty ${name}`);
      if (bytes.includes(13)) {
        // Old Windows checkouts predate eol=lf. Accept only Git's whole-file CRLF
        // conversion, never mixed endings or normalization of compiler output.
        const text = bytes.toString('utf8');
        if (!published || /\r(?!\n)|(?<!\r)\n/.test(text)) throw new Error(`Expected LF output in ${name}`);
        bytes = Buffer.from(text.replaceAll('\r\n', '\n'));
      }
    } else if (!WebAssembly.validate(bytes)) {
      throw new Error(`Invalid WebAssembly module: ${name}`);
    }
    return [name, bytes];
  }));
}

export function inspectRelease(root, mode = 'check') {
  const lock = resolve(root, 'scripts/wasm/manifest.json');
  const manifest = manifestSchema.parse(JSON.parse(readFile(lock)));
  const assets = resolve(root, 'public/wasm');
  const published = readPair(assets, true);
  for (const name of names) {
    if (sha256(published[name]) !== manifest.artifacts[name]) {
      throw new Error(`Published ${name} SHA-256 mismatch. Restore the reviewed pair before building.`);
    }
  }
  const source = resolve(root, 'colmap-wasm');
  const sources = existsSync(source) ? sourceInventory(source) : null;
  if (!sources && mode !== 'check') {
    throw new Error('Private colmap-wasm inputs are required to build. Use npm run check:wasm for a public checkout.');
  }
  if (sources && mode !== 'refresh' && !isDeepStrictEqual(sources, manifest.sources)) {
    throw new Error('Private WASM source inventory differs from the manifest. Review the inputs before refreshing.');
  }
  return { root, lock, assets, manifest, published, source, sources, mode };
}

function withScratch(root, run) {
  const tmp = resolve(root, '.tmp');
  mkdirSync(tmp, { recursive: true });
  const dir = mkdtempSync(resolve(tmp, 'wasm-'));
  try {
    return run(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function cleanBuild(root, compile) {
  return withScratch(root, dir => {
    compile(dir);
    return readPair(dir);
  });
}

function install(release, pair, changed) {
  const { root, assets, manifest, lock, sources } = release;
  const next = { ...manifest, sources, artifacts: digests(pair) };
  if (isDeepStrictEqual(next, manifest)) return;
  const updates = changed.map(name => [resolve(assets, name), pair[name]]);
  updates.push([lock, `${JSON.stringify(next, null, 2)}\n`]);

  // Stage all files first. If a later replacement fails, restore the earlier
  // ones, including their original line endings, rather than leaving a split pair.
  withScratch(root, dir => {
    for (const [i, [file, bytes]] of updates.entries()) {
      copyFileSync(file, resolve(dir, `old-${i}`));
      writeFileSync(resolve(dir, `new-${i}`), bytes);
    }
    let count = 0;
    try {
      for (const [file] of updates) {
        renameSync(resolve(dir, `new-${count}`), file);
        count++;
      }
    } catch (error) {
      while (count > 0) {
        count--;
        renameSync(resolve(dir, `old-${count}`), updates[count][0]);
      }
      throw error;
    }
  });
}

export function finishBuild(release, first, second) {
  const unstable = names.filter(name => !first[name].equals(second[name]));
  if (unstable.length) throw new Error(`Clean builds differ: ${unstable.join(', ')}`);
  const changed = names.filter(name => !first[name].equals(release.published[name]));
  if (changed.length && release.mode !== 'refresh') {
    const differences = changed.map(name => `${name}: built ${sha256(first[name])}, published ${release.manifest.artifacts[name]}`);
    throw new Error(`Reproducible builds differ from the published pair. No files changed.\n${differences.join('\n')}`);
  }
  const current = inspectRelease(release.root, release.mode);
  if (!isDeepStrictEqual(current.manifest, release.manifest) || !isDeepStrictEqual(current.sources, release.sources)) {
    throw new Error('WASM inputs or release changed during the build. No files changed.');
  }
  if (release.mode === 'refresh') install(release, first, changed);
  return digests(first);
}
