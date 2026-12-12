import { inspectRelease } from './release.mjs';

if (process.argv.length !== 2) throw new Error('Usage: npm run check:wasm');
const { sources, manifest } = inspectRelease(process.cwd());
console.log('Verified published WASM pair.', sources ? 'Private source hashes match.' : 'Public checkout: no private sources required.');
console.log(manifest.artifacts);
