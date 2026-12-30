import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const UPSTREAM_REPO = 'https://github.com/fdahle/websfm.git';
const UPSTREAM_COMMIT = '8c9e20b5a75426aee600ed3fa7d3c4ca11a89c1c';
const UPSTREAM_VERSION = '1.1.1-colmapview.1';
const UPSTREAM_TAG = 'v1.1.1';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPT_DIR, '../..');
const OUT_DIR = path.join(REPO_ROOT, 'vendor', 'websfm-core');
const PUBLIC_LICENSE_PATH = path.join(REPO_ROOT, 'licenses', 'supplements', 'websfm-core.txt');

const SEED_FILES = [
  // Features
  'src/core/features/sift.js',
  'src/core/features/bruteforce.js',
  'src/core/features/verify.js',
  'src/core/features/retrieval.js',
  'src/core/features/keypoints.js',
  'src/core/features/siftDescriptors.js',
  'src/core/features/nnSelect.js',
  'src/core/features/imageQuality.js',
  'src/core/features/preselect.js',
  'src/core/features/sequentialPairs.js',
  // SfM
  'src/core/sfm/sfm.js',
  'src/core/sfm/reconstruction.js',
  'src/core/sfm/extendModel.js',
  'src/core/sfm/liveSnapshot.js',
  'src/core/sfm/distortion.js',
  'src/core/sfm/displayFrame.js',
  'src/core/sfm/pixelConvention.js',
  'src/core/sfm/sparsePoints.js',
  'src/core/sfm/keypointSet.js',
  'src/core/sfm/matchCodec.js',
  'src/core/sfm/selfCalHolds.js',
  // IO
  'src/core/io/metadata.js',
  'src/core/io/sensor.js',
  'src/core/io/videoFrames.js',
  // i18n
  'src/core/i18n/msg.js',
  // GPU matching
  'src/workers/gpu/matchGpu.js',
];

const ALLOWED_WASM_DIRS = [
  'detection',
  'matching',
  'reconstruction',
  'reconstruction-mt',
  'imagecodec',
];

const FORBIDDEN_WASM_DIRS = new Set(['mesh', 'mesh-64', 'lazcodec']);

const FORBIDDEN_PACKAGES = new Set([
  'vue',
  'pinia',
  'ol',
  'proj4',
  'onnxruntime-web',
  'epsg-index',
  'geotiff',
  '@anthropic-ai/sdk',
  '@sqlite.org/sqlite-wasm',
  'katex',
  'marked',
  'delaunator',
]);

const WASM_CRATE_ROOTS = ['sift', 'matching', 'reconstruction', 'imagecodec'];

// Minimal local shims that break heavy upstream dependency chains cleanly.
// Forbidden-package assertions remain active on the entire resulting graph.
const SHIM_MODULES = new Map([
  ['src/core/crs.js', buildCrsShim],
  ['src/core/products/tiles3d.js', buildTiles3dShim],
]);

const EXCLUDED_I18N_AREAS = new Set(['dense', 'dialog']);

function parseArgs(argv) {
  let sourceDir = null;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--source') {
      const next = argv[i + 1];
      if (!next) {
        throw new Error('Missing directory argument after --source');
      }
      sourceDir = path.resolve(next);
      i++;
    } else if (arg.startsWith('--source=')) {
      sourceDir = path.resolve(arg.slice('--source='.length));
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return { sourceDir };
}

function runGit(cwd, args) {
  execFileSync('git', args, { cwd, stdio: 'pipe' });
}

function fetchUpstream(tempDir) {
  console.log(`Fetching ${UPSTREAM_REPO} @ ${UPSTREAM_COMMIT} ...`);
  runGit(tempDir, ['init', '-q']);
  runGit(tempDir, ['remote', 'add', 'origin', UPSTREAM_REPO]);
  runGit(tempDir, ['fetch', '--depth', '1', 'origin', UPSTREAM_COMMIT]);
  runGit(tempDir, ['checkout', '-q', 'FETCH_HEAD']);
}

function stripJsComments(code) {
  let out = '';
  let i = 0;
  const n = code.length;
  while (i < n) {
    const ch = code[i];
    const next = code[i + 1];
    if (ch === '/' && next === '/') {
      i += 2;
      while (i < n && code[i] !== '\n') i++;
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < n && !(code[i] === '*' && code[i + 1] === '/')) {
        if (code[i] === '\n') out += '\n';
        i++;
      }
      i += 2;
      out += ' ';
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch;
      out += ch;
      i++;
      while (i < n) {
        if (code[i] === '\\') {
          out += code[i] + (code[i + 1] ?? '');
          i += 2;
          continue;
        }
        out += code[i];
        if (code[i] === quote) {
          i++;
          break;
        }
        i++;
      }
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

function extractImportSpecifiers(code) {
  const clean = stripJsComments(code);
  const specifiers = new Set();
  const reFrom =
    /(?:^|[;\n}])\s*(?:import|export)\s+(?:type\s+)?(?:\*\s*(?:as\s+[A-Za-z0-9_$]+\s*)?|\{[^}]*\}|[A-Za-z0-9_$]+(?:\s*,\s*(?:\*\s*as\s+[A-Za-z0-9_$]+|\{[^}]*\}))?)\s+from\s*['"]([^'"]+)['"]/g;
  const reSideEffect = /(?:^|[;\n}])\s*import\s*['"]([^'"]+)['"]/g;
  const reDynamic = /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
  let match;
  while ((match = reFrom.exec(clean)) !== null) {
    specifiers.add(match[1]);
  }
  while ((match = reSideEffect.exec(clean)) !== null) {
    specifiers.add(match[1]);
  }
  while ((match = reDynamic.exec(clean)) !== null) {
    specifiers.add(match[1]);
  }
  return [...specifiers];
}

function toPosix(p) {
  return p.split(path.sep).join('/');
}

function getPackageName(specifier) {
  const clean = specifier.split('?')[0];
  if (clean.startsWith('@')) {
    return clean.split('/').slice(0, 2).join('/');
  }
  return clean.split('/')[0];
}

function resolveLocalModule(fromAbs, rawSpec) {
  const cleanSpec = rawSpec.split('?')[0];
  const base = path.resolve(path.dirname(fromAbs), cleanSpec);
  const fileCandidates = [
    base,
    `${base}.js`,
    `${base}.mjs`,
    `${base}.ts`,
    path.join(base, 'index.js'),
    path.join(base, 'index.mjs'),
    path.join(base, 'index.ts'),
  ];
  for (const candidate of fileCandidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return candidate;
    }
  }
  if (fs.existsSync(base) && fs.statSync(base).isDirectory()) {
    const pkgJsonPath = path.join(base, 'package.json');
    if (fs.existsSync(pkgJsonPath)) {
      const pkg = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8'));
      if (typeof pkg.main === 'string') {
        const mainAbs = path.resolve(base, pkg.main);
        if (fs.existsSync(mainAbs) && fs.statSync(mainAbs).isFile()) {
          return mainAbs;
        }
      }
    }
  }
  return null;
}

function checkForbiddenWasmRel(rel, chain) {
  const match = /^src\/wasm\/([^/]+)(?:\/|$)/.exec(rel);
  if (match && FORBIDDEN_WASM_DIRS.has(match[1])) {
    throw new Error(
      `Forbidden WASM directory "${match[1]}" reached via: ${chain.join(' -> ')}`,
    );
  }
}

function collectClosure(sourceRoot, seedFiles) {
  const visited = new Map();
  const shimsUsed = new Set();
  const externalPackages = new Map();
  const queue = [];

  for (const seed of seedFiles) {
    const abs = path.resolve(sourceRoot, seed);
    if (!fs.existsSync(abs)) {
      throw new Error(`Seed file not found in upstream checkout: ${seed}`);
    }
    queue.push({ rel: seed, chain: [seed] });
  }

  while (queue.length > 0) {
    const { rel, chain } = queue.shift();
    checkForbiddenWasmRel(rel, chain);

    if (SHIM_MODULES.has(rel)) {
      shimsUsed.add(rel);
      continue;
    }
    if (visited.has(rel)) continue;

    const abs = path.resolve(sourceRoot, rel);
    if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) {
      throw new Error(`Unresolved module in closure: ${chain.join(' -> ')}`);
    }

    visited.set(rel, chain);

    if (!/\.(?:m?js|ts)$/.test(rel)) continue;
    const code = fs.readFileSync(abs, 'utf8');
    const specifiers = extractImportSpecifiers(code);

    for (const spec of specifiers) {
      if (spec.startsWith('.') || spec.startsWith('/')) {
        const targetAbs = resolveLocalModule(abs, spec);
        if (!targetAbs) {
          throw new Error(`Unresolved relative import "${spec}" via: ${chain.join(' -> ')}`);
        }
        const targetRel = toPosix(path.relative(sourceRoot, targetAbs));
        if (targetRel.startsWith('..')) {
          throw new Error(
            `Relative import escapes upstream root ("${spec}" -> "${targetRel}") via: ${chain.join(' -> ')}`,
          );
        }
        checkForbiddenWasmRel(targetRel, [...chain, targetRel]);
        if (SHIM_MODULES.has(targetRel)) {
          shimsUsed.add(targetRel);
        } else if (!visited.has(targetRel)) {
          queue.push({ rel: targetRel, chain: [...chain, targetRel] });
        }
      } else if (!spec.startsWith('node:') && !spec.startsWith('virtual:')) {
        const pkg = getPackageName(spec);
        if (FORBIDDEN_PACKAGES.has(pkg)) {
          throw new Error(
            `Forbidden package "${pkg}" imported via: ${chain.join(' -> ')} -> ${spec}`,
          );
        }
        if (!externalPackages.has(pkg)) {
          externalPackages.set(pkg, [...chain, spec]);
        }
      }
    }
  }

  return { files: visited, shimsUsed, externalPackages };
}

function discoverEnglishI18nAreas(sourceRoot, closureFiles) {
  const areas = new Set(['error']);
  for (const rel of closureFiles.keys()) {
    if (!/\.(?:m?js|ts)$/.test(rel)) continue;
    const code = fs.readFileSync(path.join(sourceRoot, rel), 'utf8');
    for (const match of code.matchAll(/\bmsg\(\s*['"]([A-Za-z0-9_]+)\./g)) {
      areas.add(match[1]);
    }
    for (const match of code.matchAll(/\bscoped\(\s*['"]([A-Za-z0-9_]+)/g)) {
      areas.add(match[1]);
    }
  }
  const existing = [];
  for (const area of [...areas].sort()) {
    if (EXCLUDED_I18N_AREAS.has(area)) continue;
    const rel = `src/core/i18n/en/${area}.js`;
    if (fs.existsSync(path.join(sourceRoot, rel))) {
      existing.push({ area, rel });
    }
  }
  return existing;
}

function copyDirectoryRecursive(srcDir, dstDir, filterFn) {
  fs.mkdirSync(dstDir, { recursive: true });
  const copied = [];
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    if (filterFn && !filterFn(entry.name, path.join(srcDir, entry.name))) continue;
    const srcPath = path.join(srcDir, entry.name);
    const dstPath = path.join(dstDir, entry.name);
    if (entry.isDirectory()) {
      copied.push(...copyDirectoryRecursive(srcPath, dstPath, filterFn));
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, dstPath);
      copied.push(dstPath);
    }
  }
  return copied;
}

function verifyCopiedGraph(outRoot) {
  const allJsFiles = [];
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (/\.(?:m?js|ts)$/.test(entry.name) && !entry.name.endsWith('.d.ts')) {
        allJsFiles.push(full);
      }
    }
  }
  walk(outRoot);

  // Verify no forbidden WASM directory exists in output
  const wasmOutRoot = path.join(outRoot, 'src', 'wasm');
  if (fs.existsSync(wasmOutRoot)) {
    for (const entry of fs.readdirSync(wasmOutRoot, { withFileTypes: true })) {
      if (FORBIDDEN_WASM_DIRS.has(entry.name)) {
        throw new Error(`Forbidden WASM directory present in output: src/wasm/${entry.name}`);
      }
    }
  }

  const externals = new Map();
  for (const fileAbs of allJsFiles) {
    const rel = toPosix(path.relative(outRoot, fileAbs));
    const code = fs.readFileSync(fileAbs, 'utf8');
    const specs = extractImportSpecifiers(code);
    for (const spec of specs) {
      if (spec.startsWith('.') || spec.startsWith('/')) {
        const targetAbs = resolveLocalModule(fileAbs, spec);
        if (!targetAbs) {
          throw new Error(`Unresolved relative import in output: ${rel} -> ${spec}`);
        }
        const targetRel = toPosix(path.relative(outRoot, targetAbs));
        if (targetRel.startsWith('..')) {
          throw new Error(`Relative import escapes vendor/websfm-core: ${rel} -> ${spec}`);
        }
        checkForbiddenWasmRel(targetRel, [rel, targetRel]);
      } else if (!spec.startsWith('node:') && !spec.startsWith('virtual:')) {
        const pkg = getPackageName(spec);
        if (FORBIDDEN_PACKAGES.has(pkg)) {
          throw new Error(`Forbidden package in output: ${rel} -> ${spec}`);
        }
        if (!externals.has(pkg)) externals.set(pkg, `${rel} -> ${spec}`);
      }
    }
  }
  return { checkedFiles: allJsFiles.length, externals };
}

function buildCrsShim() {
  return `// Minimal local shim replacing upstream src/core/crs.js inside vendored websfm-core.
// Avoids bundling proj4, epsg-index, and geotiff while keeping EPSG:4326 <-> local
// metric tangent-plane conversions accurate for GPS-assisted preselect and camera priors.

const WGS84_A = 6378137.0
const WGS84_F = 1 / 298.257223563
const WGS84_E2 = 2 * WGS84_F - WGS84_F * WGS84_F
const DEG_TO_RAD = Math.PI / 180
const RAD_TO_DEG = 180 / Math.PI
const LOCAL_AEQD_RE = /^LOCAL:aeqd:([-+]?\\d+(?:\\.\\d+)?):([-+]?\\d+(?:\\.\\d+)?)$/i

function normalizeCode(crs) {
  if (crs == null) return ''
  const raw = typeof crs === 'string' ? crs : typeof crs.code === 'string' ? crs.code : ''
  return raw.trim()
}

function isLocalOrEmpty(code) {
  return !code || code.toLowerCase() === 'local'
}

function parseLocalAeqd(code) {
  const match = LOCAL_AEQD_RE.exec(code)
  if (!match) return null
  const lon0 = Number(match[1])
  const lat0 = Number(match[2])
  if (!Number.isFinite(lon0) || !Number.isFinite(lat0)) return null
  return { lon0, lat0 }
}

function tangentScales(lat0Deg) {
  const phi = lat0Deg * DEG_TO_RAD
  const sinPhi = Math.sin(phi)
  const cosPhi = Math.cos(phi)
  const denom = 1 - WGS84_E2 * sinPhi * sinPhi
  const sqrtDenom = Math.sqrt(denom)
  const meridional = (WGS84_A * (1 - WGS84_E2)) / (denom * sqrtDenom)
  const primeVertical = WGS84_A / sqrtDenom
  return {
    metersPerRadLon: primeVertical * Math.max(Math.abs(cosPhi), 1e-12),
    metersPerRadLat: meridional,
  }
}

export function isGeographic(crs) {
  const code = normalizeCode(crs).toUpperCase()
  return code === 'EPSG:4326' || code === 'WGS84'
}

export function metresPerCrsUnit(crs) {
  if (isGeographic(crs)) return null
  const code = normalizeCode(crs)
  if (isLocalOrEmpty(code) || parseLocalAeqd(code)) return 1
  throw new Error(
    \`Unsupported CRS "\${code}" in vendored websfm-core (only local/metric frames and EPSG:4326 are supported without proj4).\`,
  )
}

export function localMetricFrame(lon, lat) {
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) {
    throw new Error(\`Invalid origin for localMetricFrame: (\${lon}, \${lat})\`)
  }
  return \`LOCAL:aeqd:\${lon.toFixed(5)}:\${lat.toFixed(5)}\`
}

export function transform(coord, from, to) {
  const fromCode = normalizeCode(from)
  const toCode = normalizeCode(to)

  if (
    fromCode.toUpperCase() === toCode.toUpperCase() ||
    (isLocalOrEmpty(fromCode) && isLocalOrEmpty(toCode)) ||
    (isGeographic(fromCode) && isGeographic(toCode))
  ) {
    return coord.slice()
  }

  const fromLocal = parseLocalAeqd(fromCode)
  const toLocal = parseLocalAeqd(toCode)

  if (isGeographic(fromCode) && toLocal) {
    const { metersPerRadLon, metersPerRadLat } = tangentScales(toLocal.lat0)
    const rawDLon = coord[0] - toLocal.lon0
    const dLon = ((((rawDLon + 180) % 360) + 360) % 360) - 180
    const dLat = coord[1] - toLocal.lat0
    const x = dLon * DEG_TO_RAD * metersPerRadLon
    const y = dLat * DEG_TO_RAD * metersPerRadLat
    return coord.length > 2 ? [x, y, coord[2]] : [x, y]
  }

  if (fromLocal && isGeographic(toCode)) {
    const { metersPerRadLon, metersPerRadLat } = tangentScales(fromLocal.lat0)
    const rawLon = fromLocal.lon0 + (coord[0] / metersPerRadLon) * RAD_TO_DEG
    const lon = ((((rawLon + 180) % 360) + 360) % 360) - 180
    const lat = fromLocal.lat0 + (coord[1] / metersPerRadLat) * RAD_TO_DEG
    return coord.length > 2 ? [lon, lat, coord[2]] : [lon, lat]
  }

  throw new Error(
    \`Unsupported CRS transform ("\${fromCode || 'local'}" -> "\${toCode || 'local'}") in vendored websfm-core (no proj4 bundled).\`,
  )
}
`;
}

function buildTiles3dShim() {
  return `// Minimal local shim replacing upstream src/core/products/tiles3d.js inside vendored websfm-core.
// Keeps geodeticToEcef for localFrame.js without pulling in lod/streamed, cloudEdit, voxelAccumulator, or knn.
import { WGS84_A, WGS84_E2 } from '../constants.js'

export function geodeticToEcef(lonDeg, latDeg, h = 0) {
  const lon = (lonDeg * Math.PI) / 180
  const lat = (latDeg * Math.PI) / 180
  const sinLat = Math.sin(lat),
    cosLat = Math.cos(lat)
  const N = WGS84_A / Math.sqrt(1 - WGS84_E2 * sinLat * sinLat)
  return [(N + h) * cosLat * Math.cos(lon), (N + h) * cosLat * Math.sin(lon), (N * (1 - WGS84_E2) + h) * sinLat]
}
`;
}

function buildI18nEnHelper(i18nAreas) {
  const imports = i18nAreas
    .map(({ area }) => `import ${area} from './src/core/i18n/en/${area}.js'`)
    .join('\n');
  const entries = i18nAreas.map(({ area }) => `  ${area},`).join('\n');

  return `// Dependency-free English error renderer for vendored websfm-core.
// Formats upstream ICU subset ({name}, {name, number}, plural, select, selectordinal)
// using built-in Intl APIs without pulling in intl-messageformat.
import { isMsg, setErrorRenderer } from './src/core/i18n/msg.js'
${imports}

const numberFmt = new Intl.NumberFormat('en')
const intFmt = new Intl.NumberFormat('en', { maximumFractionDigits: 0 })
const pluralRules = new Intl.PluralRules('en')
const ordinalRules = new Intl.PluralRules('en', { type: 'ordinal' })
const listFmt = new Intl.ListFormat('en', { type: 'conjunction' })

const RICH_TAG_RE = /<\\/?(?:strong|em|code|kbd)>/g

function flattenCatalog(tree, prefix = '', out = {}) {
  for (const [key, value] of Object.entries(tree)) {
    const fullKey = prefix ? \`\${prefix}.\${key}\` : key
    if (typeof value === 'string') out[fullKey] = value
    else if (value && typeof value === 'object') flattenCatalog(value, fullKey, out)
  }
  return out
}

const CATALOG = flattenCatalog({
${entries}
})

function findMatchingBrace(str, start) {
  let depth = 0
  for (let i = start; i < str.length; i++) {
    if (str[i] === "'") {
      if (str[i + 1] === "'") {
        i++
        continue
      }
      i++
      while (i < str.length && str[i] !== "'") i++
      continue
    }
    if (str[i] === '{') depth++
    else if (str[i] === '}') {
      depth--
      if (depth === 0) return i
    }
  }
  return -1
}

function parseOptions(body) {
  const options = {}
  let i = 0
  while (i < body.length) {
    while (i < body.length && /\\s/.test(body[i])) i++
    if (i >= body.length) break
    let key = ''
    while (i < body.length && !/[\\s{]/.test(body[i])) key += body[i++]
    while (i < body.length && /\\s/.test(body[i])) i++
    if (body[i] !== '{') break
    const end = findMatchingBrace(body, i)
    if (end === -1) break
    options[key] = body.slice(i + 1, end)
    i = end + 1
  }
  return options
}

function formatParamValue(value) {
  if (isMsg(value)) return renderEnglish(value)
  if (Array.isArray(value)) return listFmt.format(value.map((item) => String(formatParamValue(item))))
  return value ?? ''
}

function formatIcu(template, params, hashValue = null) {
  let out = ''
  let i = 0
  while (i < template.length) {
    const ch = template[i]
    if (ch === '#') {
      out += hashValue != null ? numberFmt.format(hashValue) : '#'
      i++
      continue
    }
    if (ch === "'" && i + 1 < template.length) {
      if (template[i + 1] === "'") {
        out += "'"
        i += 2
        continue
      }
      if ('{}#'.includes(template[i + 1])) {
        i++
        while (i < template.length) {
          if (template[i] === "'") {
            if (template[i + 1] === "'") {
              out += "'"
              i += 2
              continue
            }
            i++
            break
          }
          out += template[i++]
        }
        continue
      }
    }
    if (ch !== '{') {
      out += ch
      i++
      continue
    }
    const end = findMatchingBrace(template, i)
    if (end === -1) {
      out += ch
      i++
      continue
    }
    const expr = template.slice(i + 1, end)
    i = end + 1
    const firstComma = expr.indexOf(',')
    if (firstComma === -1) {
      out += String(formatParamValue(params?.[expr.trim()]))
      continue
    }
    const name = expr.slice(0, firstComma).trim()
    const rest = expr.slice(firstComma + 1)
    const secondComma = rest.indexOf(',')
    const type = (secondComma === -1 ? rest : rest.slice(0, secondComma)).trim()
    const detail = secondComma === -1 ? '' : rest.slice(secondComma + 1).trim()
    const rawVal = params?.[name]

    if (type === 'number') {
      const num = Number(rawVal)
      if (!Number.isFinite(num)) {
        out += String(formatParamValue(rawVal))
      } else if (detail.includes('precision-integer')) {
        out += intFmt.format(num)
      } else {
        out += numberFmt.format(num)
      }
      continue
    }

    if (type === 'select') {
      const options = parseOptions(detail)
      const branch = options[String(rawVal)] ?? options.other ?? ''
      out += formatIcu(branch, params, hashValue)
      continue
    }

    if (type === 'plural' || type === 'selectordinal') {
      const num = Number(rawVal)
      const options = parseOptions(detail)
      const exactKey = \`=\${num}\`
      const rule = type === 'selectordinal' ? ordinalRules : pluralRules
      const category = Number.isFinite(num) ? rule.select(num) : 'other'
      const branch = options[exactKey] ?? options[category] ?? options.other ?? ''
      out += formatIcu(branch, params, Number.isFinite(num) ? num : null)
      continue
    }

    out += String(formatParamValue(rawVal))
  }
  return out.replace(RICH_TAG_RE, '')
}

export function renderEnglish(message) {
  if (!isMsg(message)) return message ?? ''
  const template = CATALOG[message.key]
  if (template == null) return message.key
  return formatIcu(template, message.params)
}

export function installEnglishErrors() {
  setErrorRenderer(renderEnglish)
}

export { CATALOG }
`;
}

function buildPackageJson() {
  return `${JSON.stringify(
    {
      name: 'websfm-core',
      version: UPSTREAM_VERSION,
      description: `Vendored core SfM, feature, matching, and WASM subset of fdahle/websfm (${UPSTREAM_TAG}, commit ${UPSTREAM_COMMIT.slice(0, 12)}).`,
      type: 'module',
      license: 'MIT',
      types: './index.d.ts',
      exports: {
        '.': {
          types: './index.d.ts',
          default: './index.js',
        },
        './sfm': './src/core/sfm/sfm.js',
        './features/*': './src/core/features/*.js',
        './gpu-match': './src/workers/gpu/matchGpu.js',
        './video-frames': './src/core/io/videoFrames.js',
        './metadata': './src/core/io/metadata.js',
        './sensor': './src/core/io/sensor.js',
        './i18n': './src/core/i18n/msg.js',
        './i18n-en': './i18nEn.js',
        './wasm/detection': './src/wasm/detection/sift.js',
        './wasm/matching': './src/wasm/matching/matching.js',
        './wasm/reconstruction': './src/wasm/reconstruction/reconstruction.js',
        './wasm/reconstruction-mt': './src/wasm/reconstruction-mt/reconstruction.js',
        './wasm/imagecodec': './src/wasm/imagecodec/imagecodec.js',
        './src/*': './src/*',
      },
      dependencies: {
        exifr: '^7.1.3',
      },
    },
    null,
    2,
  )}\n`;
}

function buildIndexJs() {
  return `export * from './src/core/sfm/sfm.js'
export { installEnglishErrors, renderEnglish } from './i18nEn.js'
export { msg, scoped, isMsg, setErrorRenderer, userError } from './src/core/i18n/msg.js'
`;
}

function buildIndexDts() {
  return `declare module 'websfm-core' {
  export function cloneSfmInput<T>(input: T): T;
  export function reconstruct(input: Record<string, unknown>, options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  export function retriangulatePairs(...args: unknown[]): unknown;
  export function mergeSplitTracks(...args: unknown[]): unknown;
  export function pruneFinalTwoViewTracks(...args: unknown[]): unknown;
  export function completeTracks(...args: unknown[]): unknown;
  export function installEnglishErrors(): void;
  export function renderEnglish(message: unknown): string;
  export function msg(key: string, params?: Record<string, unknown>): { key: string; params?: Record<string, unknown> };
  export function scoped(prefix: string): (key: string, params?: Record<string, unknown>) => { key: string; params?: Record<string, unknown> };
  export function isMsg(value: unknown): value is { key: string; params?: Record<string, unknown> };
  export function setErrorRenderer(fn: ((message: { key: string; params?: Record<string, unknown> }) => string) | null): void;
  export function userError(message: { key: string; params?: Record<string, unknown> }): Error & { msg?: { key: string; params?: Record<string, unknown> } };
}

declare module 'websfm-core/sfm' {
  export function cloneSfmInput<T>(input: T): T;
  export function reconstruct(input: Record<string, unknown>, options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  export function retriangulatePairs(...args: unknown[]): unknown;
  export function mergeSplitTracks(...args: unknown[]): unknown;
  export function pruneFinalTwoViewTracks(...args: unknown[]): unknown;
  export function completeTracks(...args: unknown[]): unknown;
}

declare module 'websfm-core/features/*' {
  const mod: Record<string, (...args: never[]) => unknown>;
  export = mod;
}

declare module 'websfm-core/gpu-match' {
  export const MATCH_GPU_GEOMETRY: Record<string, unknown>;
  export function beginGpuMatchRun(...args: unknown[]): Promise<unknown>;
  export function endGpuMatchRun(...args: unknown[]): Promise<void>;
  export function matchDescriptorsGpu(...args: unknown[]): Promise<unknown>;
}

declare module 'websfm-core/video-frames' {
  export const VIDEO_ANALYSIS: Record<string, unknown>;
  export function isVideoFile(file: File | { name?: string; type?: string }): boolean;
  export function frameTimestamp(index: number, fps: number): number;
  export function frameFileName(prefix: string, index: number, ext?: string): string;
  export function estimateFps(...args: unknown[]): number;
  export function intervalTimes(...args: unknown[]): number[];
  export function analysisTimes(...args: unknown[]): number[];
  export function lumaOf(...args: unknown[]): Uint8ClampedArray;
  export function fitSize(width: number, height: number, maxDim: number): { width: number; height: number };
  export function laplacianVariance(...args: unknown[]): number;
  export function scoreFrame(...args: unknown[]): Record<string, unknown>;
  export function motionPyramid(...args: unknown[]): unknown;
  export function measureMotion(...args: unknown[]): number;
  export function createMotionTracker(...args: unknown[]): Record<string, unknown>;
  export function relativeSharpness(...args: unknown[]): number;
  export function selectKeyframes(...args: unknown[]): unknown[];
}

declare module 'websfm-core/metadata' {
  export const FIELD_DEFS: Record<string, unknown>;
  export function tagNumber(...args: unknown[]): number | null;
  export function bandMetadata(...args: unknown[]): Record<string, unknown> | null;
  export function droneYprToOpk(...args: unknown[]): Record<string, number> | null;
  export function orientationNumber(...args: unknown[]): number;
  export function opkForOrientation(...args: unknown[]): Record<string, number> | null;
  export function normalizeExifMetadata(...args: unknown[]): Record<string, unknown>;
  export function extractMetadata(file: Blob | ArrayBuffer | Uint8Array, ...args: unknown[]): Promise<Record<string, unknown>>;
  export function formatExposure(...args: unknown[]): string;
}

declare module 'websfm-core/sensor' {
  export const FIDUCIAL_ROLES: unknown;
  export const SENSOR_ROLES: unknown;
  export function guessMapping(...args: unknown[]): Record<string, unknown>;
  export function guessFocalUnit(...args: unknown[]): string;
  export function buildSensors(...args: unknown[]): unknown[];
  export function planSensorImport(...args: unknown[]): Record<string, unknown>;
  export function sensorImportImageIds(...args: unknown[]): string[];
  export function exifSignature(...args: unknown[]): string;
  export function rollOf(...args: unknown[]): unknown;
  export function sensorGroupOf(...args: unknown[]): string;
  export function sameScanFormat(...args: unknown[]): boolean;
  export function exifLabel(...args: unknown[]): string;
  export function sensorFromExif(...args: unknown[]): Record<string, unknown> | null;
  export function sniffDelimiter(text: string): string;
  export function parseRows(text: string, ...args: unknown[]): unknown[][];
}

declare module 'websfm-core/i18n' {
  export function msg(key: string, params?: Record<string, unknown>): { key: string; params?: Record<string, unknown> };
  export function scoped(prefix: string): (key: string, params?: Record<string, unknown>) => { key: string; params?: Record<string, unknown> };
  export function isMsg(value: unknown): value is { key: string; params?: Record<string, unknown> };
  export function setErrorRenderer(fn: ((message: { key: string; params?: Record<string, unknown> }) => string) | null): void;
  export function userError(message: { key: string; params?: Record<string, unknown> }): Error & { msg?: { key: string; params?: Record<string, unknown> } };
}

declare module 'websfm-core/i18n-en' {
  export const CATALOG: Record<string, string>;
  export function installEnglishErrors(): void;
  export function renderEnglish(message: unknown): string;
}

declare module 'websfm-core/wasm/detection' {
  export * from './src/wasm/detection/sift';
  import init from './src/wasm/detection/sift';
  export default init;
}

declare module 'websfm-core/wasm/matching' {
  export * from './src/wasm/matching/matching';
  import init from './src/wasm/matching/matching';
  export default init;
}

declare module 'websfm-core/wasm/reconstruction' {
  export * from './src/wasm/reconstruction/reconstruction';
  import init from './src/wasm/reconstruction/reconstruction';
  export default init;
}

declare module 'websfm-core/wasm/reconstruction-mt' {
  export * from './src/wasm/reconstruction-mt/reconstruction';
  import init from './src/wasm/reconstruction-mt/reconstruction';
  export default init;
}

declare module 'websfm-core/wasm/imagecodec' {
  export * from './src/wasm/imagecodec/imagecodec';
  import init from './src/wasm/imagecodec/imagecodec';
  export default init;
}

declare module 'websfm-core/src/*' {
  const mod: unknown;
  export default mod;
}
`;
}

function resolveRelevantRustCrates(sourceRoot) {
  const thirdPartyPath = path.join(sourceRoot, 'src', 'wasm', 'third-party.json');
  if (!fs.existsSync(thirdPartyPath)) return { crates: [], texts: {} };
  const thirdParty = JSON.parse(fs.readFileSync(thirdPartyPath, 'utf8'));

  const lockPath = path.join(sourceRoot, 'crates', 'Cargo.lock');
  if (!fs.existsSync(lockPath)) {
    return thirdParty;
  }

  const lockText = fs.readFileSync(lockPath, 'utf8');
  const byKey = new Map();
  const byName = new Map();
  for (const block of lockText.split('[[package]]').slice(1)) {
    const name = /name\s*=\s*"([^"]+)"/.exec(block)?.[1];
    const version = /version\s*=\s*"([^"]+)"/.exec(block)?.[1];
    const depsBlock = /dependencies\s*=\s*\[([\s\S]*?)\]/.exec(block)?.[1] ?? '';
    const deps = [...depsBlock.matchAll(/"([^"\s]+)/g)].map((m) => m[1]);
    if (!name || !version) continue;
    const key = `${name}@${version}`;
    byKey.set(key, { name, version, deps });
    if (!byName.has(name)) byName.set(name, []);
    byName.get(name).push(key);
  }

  const reached = new Set(['Rust standard library']);
  const seen = new Set();
  const queue = [...WASM_CRATE_ROOTS];
  while (queue.length > 0) {
    const item = queue.shift();
    if (seen.has(item)) continue;
    seen.add(item);
    const keys = byName.get(item) ?? (byKey.has(item) ? [item] : []);
    for (const key of keys) {
      const pkg = byKey.get(key);
      if (!pkg) continue;
      reached.add(pkg.name);
      for (const dep of pkg.deps) queue.push(dep);
    }
  }

  const crates = (thirdParty.crates ?? []).filter((crate) => reached.has(crate.name));
  return { crates, texts: thirdParty.texts ?? {} };
}

function buildCombinedLicense(sourceRoot) {
  const upstreamLicense = fs.readFileSync(path.join(sourceRoot, 'LICENSE'), 'utf8').trim();
  const { crates, texts } = resolveRelevantRustCrates(sourceRoot);

  const lines = [
    upstreamLicense,
    '',
    '================================================================================',
    'Third-party Rust crate notices for vendored WebAssembly modules',
    `(detection, matching, reconstruction, reconstruction-mt, imagecodec)`,
    `Source: ${UPSTREAM_REPO} (${UPSTREAM_TAG}, commit ${UPSTREAM_COMMIT})`,
    'Filtered from upstream src/wasm/third-party.json using crates/Cargo.lock.',
    'Note: Rust standard library COPYRIGHT-library (1.4 MB) is omitted here;',
    'its dual license is MIT OR Apache-2.0 (https://github.com/rust-lang/rust).',
    '================================================================================',
    '',
  ];

  const referencedTextIds = new Set();
  for (const crate of crates) {
    const authors = crate.authors?.length ? ` | Authors: ${crate.authors.join(', ')}` : '';
    const textIds =
      crate.name === 'Rust standard library'
        ? []
        : (crate.texts ?? []).map((entry) => entry.id).filter((id) => typeof texts[id] === 'string');
    for (const id of textIds) referencedTextIds.add(id);
    const refs = textIds.length ? ` | Notice IDs: ${textIds.join(', ')}` : '';
    lines.push(`- ${crate.name} ${crate.version} (${crate.license})${authors}`);
    if (crate.url) lines.push(`  URL: ${crate.url}${refs}`);
  }

  lines.push('');
  lines.push('--- Deduplicated License Texts ---');
  lines.push('');
  for (const id of [...referencedTextIds].sort()) {
    lines.push(`[Notice ${id}]`);
    lines.push(texts[id].trim());
    lines.push('');
  }

  return `${lines.join('\n').trim()}\n`;
}

function buildReadme(totalFiles, wasmSizes) {
  const wasmList = wasmSizes
    .map((item) => `- \`${item.rel}\` (${item.kb.toFixed(1)} KB)`)
    .join('\n');

  return `# Vendored websfm-core

Minimal vendored subset of [fdahle/websfm](https://github.com/fdahle/websfm) for
in-browser feature detection, matching, WebGPU matching, video keyframe selection,
EXIF/sensor metadata helpers, COLMAP model I/O, and incremental SfM reconstruction.

## Provenance

- Upstream repository: \`${UPSTREAM_REPO}\`
- Upstream tag: \`${UPSTREAM_TAG}\`
- Pinned commit: \`${UPSTREAM_COMMIT}\`
- Vendored package version: \`${UPSTREAM_VERSION}\`
- Sync command: \`node scripts/websfm/sync.mjs\` (or \`--source <local-websfm-checkout>\`)

## Exclusions and local shims

- Excluded WASM modules: \`mesh\`, \`mesh-64\`, \`lazcodec\`.
- Local shim: \`src/core/crs.js\` replaces upstream CRS handling so \`proj4\`,
  \`epsg-index\`, and \`geotiff\` are never pulled into the bundle. It implements
  local/metric passthrough and accurate WGS84 (\`EPSG:4326\`) tangent-plane transforms.
- Local helper: \`i18nEn.js\` renders English error messages via built-in \`Intl\` APIs
  without pulling in \`intl-messageformat\`.
- Copied files: ${totalFiles} total files (including generated manifests, shims, and WASM artifacts).

## Vendored WASM modules

${wasmList}

## License

MIT License (upstream \`fdahle/websfm\`), plus third-party Rust crate notices for the
vendored WebAssembly modules. See \`LICENSE\`.
`;
}

function main() {
  const { sourceDir } = parseArgs(process.argv.slice(2));
  let tempDir = null;
  const sourceRoot = sourceDir ?? (() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'websfm-sync-'));
    fetchUpstream(tempDir);
    return tempDir;
  })();

  try {
    const closure = collectClosure(sourceRoot, SEED_FILES);
    const i18nAreas = discoverEnglishI18nAreas(sourceRoot, closure.files);

    // Prepare clean output directory
    fs.rmSync(OUT_DIR, { recursive: true, force: true });
    fs.mkdirSync(OUT_DIR, { recursive: true });

    let copiedCount = 0;

    // Copy closure files
    for (const rel of [...closure.files.keys()].sort()) {
      const srcAbs = path.join(sourceRoot, rel);
      const dstAbs = path.join(OUT_DIR, rel);
      fs.mkdirSync(path.dirname(dstAbs), { recursive: true });
      fs.copyFileSync(srcAbs, dstAbs);
      copiedCount++;
    }

    // Copy English i18n catalogue files needed by i18nEn.js
    for (const { rel } of i18nAreas) {
      if (closure.files.has(rel)) continue;
      const srcAbs = path.join(sourceRoot, rel);
      const dstAbs = path.join(OUT_DIR, rel);
      fs.mkdirSync(path.dirname(dstAbs), { recursive: true });
      fs.copyFileSync(srcAbs, dstAbs);
      copiedCount++;
    }

    // Copy allowed WASM directories in full (excluding .gitignore)
    const wasmSizes = [];
    for (const dir of ALLOWED_WASM_DIRS) {
      const srcWasmDir = path.join(sourceRoot, 'src', 'wasm', dir);
      if (!fs.existsSync(srcWasmDir)) {
        throw new Error(`Expected WASM directory missing: src/wasm/${dir}`);
      }
      const dstWasmDir = path.join(OUT_DIR, 'src', 'wasm', dir);
      const copiedWasmFiles = copyDirectoryRecursive(
        srcWasmDir,
        dstWasmDir,
        (name) => name !== '.gitignore',
      );
      for (const dstFile of copiedWasmFiles) {
        const rel = toPosix(path.relative(OUT_DIR, dstFile));
        if (!closure.files.has(rel)) {
          copiedCount++;
        }
        if (dstFile.endsWith('.wasm')) {
          wasmSizes.push({
            rel,
            bytes: fs.statSync(dstFile).size,
            kb: fs.statSync(dstFile).size / 1024,
          });
        }
      }
    }

    // Write local shims
    for (const [shimRel, buildFn] of SHIM_MODULES) {
      if (!closure.shimsUsed.has(shimRel)) continue;
      const dstAbs = path.join(OUT_DIR, shimRel);
      fs.mkdirSync(path.dirname(dstAbs), { recursive: true });
      fs.writeFileSync(dstAbs, buildFn(), 'utf8');
      copiedCount++;
    }

    // Write generated package files
    const combinedLicense = buildCombinedLicense(sourceRoot);
    fs.writeFileSync(path.join(OUT_DIR, 'i18nEn.js'), buildI18nEnHelper(i18nAreas), 'utf8');
    fs.writeFileSync(path.join(OUT_DIR, 'package.json'), buildPackageJson(), 'utf8');
    fs.writeFileSync(path.join(OUT_DIR, 'index.js'), buildIndexJs(), 'utf8');
    fs.writeFileSync(path.join(OUT_DIR, 'index.d.ts'), buildIndexDts(), 'utf8');
    fs.writeFileSync(path.join(OUT_DIR, 'LICENSE'), combinedLicense, 'utf8');
    const totalFiles = copiedCount + 6;
    fs.writeFileSync(path.join(OUT_DIR, 'README.md'), buildReadme(totalFiles, wasmSizes), 'utf8');

    // Sync public license copy
    fs.mkdirSync(path.dirname(PUBLIC_LICENSE_PATH), { recursive: true });
    fs.writeFileSync(PUBLIC_LICENSE_PATH, combinedLicense, 'utf8');

    // Verify every relative import and forbidden package assertion on the final output
    const verification = verifyCopiedGraph(OUT_DIR);

    console.log('Sync succeeded.');
    console.log(`  Copied/generated files: ${totalFiles}`);
    console.log(`  Verified JS/TS modules: ${verification.checkedFiles}`);
    console.log(`  Shims written: ${[...closure.shimsUsed].join(', ') || 'none'}`);
    console.log(`  i18n EN areas: ${i18nAreas.map((a) => a.area).join(', ')}`);
    console.log(`  External packages: ${[...verification.externals.keys()].sort().join(', ') || 'none'}`);
    console.log('  WASM sizes:');
    for (const item of wasmSizes.sort((a, b) => a.rel.localeCompare(b.rel))) {
      console.log(`    ${item.rel}: ${item.kb.toFixed(1)} KB`);
    }
    const totalWasmKb = wasmSizes.reduce((sum, item) => sum + item.kb, 0);
    console.log(`    TOTAL WASM: ${totalWasmKb.toFixed(1)} KB`);
  } finally {
    if (tempDir) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  }
}

main();
