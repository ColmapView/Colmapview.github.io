import { cleanBuild, finishBuild, inspectRelease } from './release.mjs';
import { prepareToolchain } from './toolchain.mjs';

const args = process.argv.slice(2);
if (args.length && (args.length !== 1 || args[0] !== '--refresh')) {
  throw new Error('Usage: npm run build:wasm [-- --refresh]');
}
const mode = args.length ? 'refresh' : 'build';
const release = inspectRelease(process.cwd(), mode);
const compile = await prepareToolchain(release.source, release.manifest);
const first = cleanBuild(release.root, compile);
const second = cleanBuild(release.root, compile);
const artifacts = finishBuild(release, first, second);
console.log(mode === 'refresh' ? 'Refreshed WASM release from two identical builds.' : 'Two clean builds match the published WASM pair.');
console.log(artifacts);
