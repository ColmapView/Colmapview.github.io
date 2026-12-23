import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { withReferences } from './references.mjs';
import { extraReference } from './references-extra.mjs';
import { withDomain, domainNotes } from './domains.mjs';

const contractsText = readFileSync(new URL('./contracts.json', import.meta.url), 'utf8');
const defaultContracts = JSON.parse(contractsText);
const sha256 = text => createHash('sha256').update(text).digest('hex');
const key = (shader, entry) => `${shader}:${entry}`;
const safety = new Set(['safety-compute', 'safety-vendor', 'safety-domain']);
const abi = new Set(['abi', 'guarded-capacity', 'negative-oversize']);
const numerical = new Set(['numerical', 'numerical-reference', 'reduction-order']);

// Inspect declarations, not just launched pipelines: the capture includes dormant modules.
function* entryPoints(source) {
  let depth = 0, lineComment = false, stage, fn = false;
  for (const [token, attribute] of source.matchAll(/\/\*|\*\/|\/\/|\n|@\s*(compute|vertex|fragment)\b|[\p{ID_Start}_]\p{ID_Continue}*/gu)) {
    if (lineComment) lineComment = token !== '\n';
    else if (token === '/*') depth++;
    else if (depth) {
      if (token === '*/') depth--;
    } else if (token === '//') lineComment = true;
    else if (attribute) stage = attribute;
    else if (stage && token === 'fn') fn = true;
    else if (fn && token !== '\n') {
      yield [stage, token];
      stage = undefined;
      fn = false;
    }
  }
}

export function checkInventory(outputDir, { synthetic = false, contracts = defaultContracts } = {}) {
  const expected = synthetic ? { ...contracts.shaders, ...contracts.syntheticShaders } : contracts.shaders;
  const errors = [], hashes = {}, shaders = new Map(), pipelines = new Map(), compute = new Map();
  const inventory = { errors, hashes, shaders, pipelines, compute };
  const covered = new Set();
  for (const { category, spec } of contracts.profiles) {
    if (safety.has(category)) covered.add(`compute:${key(spec.shader, spec.entry)}`);
    if (category === 'render') {
      covered.add(`vertex:${key(spec.shader, spec.vertex_entry)}`);
      covered.add(`fragment:${key(spec.shader, spec.fragment_entry)}`);
    }
  }
  try {
    const text = readFileSync(join(outputDir, 'capture.json'), 'utf8');
    inventory.captureSha256 = sha256(text);
    const { modules, pipelines: launches } = JSON.parse(text);
    if (!Array.isArray(modules) || !modules.length || !Array.isArray(launches)) throw new Error('Invalid capture modules or pipelines');
    const seen = new Set(), declared = new Set();
    for (const module of modules) {
      const file = module?.file;
      if (!Object.hasOwn(expected, file)) errors.push(`Unknown module: ${file}`);
      if (seen.has(file)) errors.push(`Duplicate module: ${file}`);
      seen.add(file);
    }
    const dir = join(outputDir, 'wgsl');
    for (const file of readdirSync(dir)) {
      if (/\.wgsl$/i.test(file) && !seen.has(file)) errors.push(`Unlisted shader: ${file}`);
    }
    for (const [file, hash] of Object.entries(expected)) {
      if (!seen.has(file)) {
        errors.push(`Missing module: ${file}`);
        continue;
      }
      let source;
      try {
        source = readFileSync(join(dir, file), 'utf8').replace(/\r\n?/g, '\n');
      } catch (error) {
        errors.push(`${file}: ${error.message}`);
        continue;
      }
      hashes[file] = sha256(source);
      if (hashes[file] !== hash) errors.push(`SHA-256 mismatch: ${file}`);
      else shaders.set(file, source);
      const before = declared.size;
      for (const [stage, entry] of entryPoints(source)) {
        const id = key(file, entry);
        if (!covered.has(`${stage}:${id}`)) errors.push(`Uncovered ${stage} entry: ${id}`);
        if (stage === 'compute') compute.set(id, { shader: file, entry });
        declared.add(id);
      }
      if (before === declared.size) errors.push(`No entry points: ${file}`);
    }
    for (const launch of launches) {
      const { idx, entry, fragment } = launch;
      const file = modules[idx]?.file;
      const id = key(file, entry);
      if (!declared.has(id)) errors.push(`Unknown pipeline entry: ${id} (module ${idx})`);
      if (fragment && !declared.has(key(file, fragment))) errors.push(`Unknown fragment entry: ${key(file, fragment)}`);
      if (!pipelines.has(id)) pipelines.set(id, []);
      pipelines.get(id).push(launch);
    }
  } catch (error) {
    errors.push(error.message);
  }
  return inventory;
}

const controls = {
  'negative-oversize': ['dispatch_bounds', 'guarded interval exceeds buffer_bytes'],
  'negative-reduction': ['expression', 'Stored integer value does not match'],
};
const claims = new Map([
  ['u32-checked', 'exact_integer_equivalence'], ['u32-wrapping', 'wrapping_integer_equivalence'],
  ['f32-real', 'ideal_real_equivalence'],
]);
const layoutChecks = ['wgsl_layout', 'host_abi_match', 'bindgroup_capacity', 'shader_cross_check'];
const renderChecks = ['stage_signatures', 'interstage_io', 'uniformity_and_discard', 'resource_bindings'];
const optionalCompute = ['mixed_atomic_race', 'subgroup_uniformity', 'barrier', 'workgroup_race'];

export function classifyReceipt(category, receipt, exitCode) {
  const { passed, checks, goal, numerical_claim: claim } = receipt ?? {};
  if (!Array.isArray(checks) || !checks.length || checks.some(c => !c?.name) ||
      new Set(checks.map(c => c.name)).size !== checks.length) return 'error';
  const failures = checks.filter(c => c.status !== 'proved');
  if (Object.hasOwn(controls, category)) {
    const [name, detail] = controls[category];
    const [failure] = failures;
    return passed === false && exitCode === 1 && failures.length === 1 && failure.status === 'failed' &&
      failure.name === name && typeof failure.detail === 'string' && failure.detail.includes(detail)
      ? 'rejected-control' : 'error';
  }
  if (!abi.has(category) && !safety.has(category) && !numerical.has(category) && category !== 'render') return 'error';
  if (passed === false && exitCode === 1 && failures.length && failures.every(c => c.status === 'failed')) return 'unproved';
  if (passed !== true || exitCode !== 0 || failures.length) return 'error';

  const names = new Set(checks.map(c => c.name));
  let required, optional = [];
  if (category === 'render') required = renderChecks;
  else if (category === 'abi') {
    required = layoutChecks;
    optional = ['dispatch_bounds'];
  } else if (category === 'guarded-capacity') required = [...layoutChecks, 'dispatch_guard', 'dispatch_bounds'];
  else {
    required = ['contract', 'bounds', 'race'];
    optional = optionalCompute;
    if (names.has('barrier') !== names.has('workgroup_race')) return 'error';
    if (safety.has(category)) {
      if (goal !== 'safety' || claim !== 'none') return 'error';
      required.push('output_writes');
    } else {
      if (goal !== undefined || ![...claims.values()].includes(claim)) return 'error';
      if (receipt.domain?.semantics && claim !== claims.get(receipt.domain.semantics)) return 'error';
      if (category === 'reduction-order' && claim !== claims.get('u32-wrapping')) return 'error';
      required.push('coverage', 'expression');
    }
  }
  return required.every(name => names.has(name)) && checks.every(c => required.includes(c.name) || optional.includes(c.name))
    ? 'proved' : 'error';
}

const executable = process.env.KERNELVERIFY || 'kernelverify';
const timeout = 60_000;
function invoke(command, specPath, outPath) {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, [command, '--spec', specPath, '--out', outPath], {
      timeout, killSignal: 'SIGKILL', windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'],
    });
    let stderr = '';
    child.stderr.setEncoding('utf8').on('data', text => { if (stderr.length < 2048) stderr += text; });
    child.on('error', reject);
    child.on('close', (code, signal) => {
      if (child.killed) reject(new Error(`Verifier timed out after ${timeout} ms`));
      else if (code !== 0 && code !== 1) reject(new Error(`Verifier exited ${signal ?? code}: ${stderr.trim()}`));
      else resolve(code);
    });
  });
}

async function verify(run, { path, category, spec, notes }, shaders) {
  const { shader, entry, structs } = spec;
  const result = { path, category, shader, entry, notes, status: 'error' };
  try {
    if (!shaders.has(shader)) throw new Error('No matching canonical shader');
    const specPath = join(run, path);
    const contract = { ...spec, shader: relative(dirname(specPath), join(run, 'wgsl', shader)).replaceAll('\\', '/') };
    if (structs) contract.structs = structs.map(name => defaultContracts.layouts[name]);
    const text = JSON.stringify(contract, null, 2) + '\n';
    mkdirSync(dirname(specPath), { recursive: true });
    writeFileSync(specPath, text, { flag: 'wx' });
    result.specSha256 = sha256(text);
    result.receipt = path.replace(/\.json$/, '.receipt.json');
    const outPath = join(run, result.receipt);
    const command = abi.has(category) ? 'webgpu-abi' : category === 'render' ? 'wgsl-render' : 'wgsl';
    result.exitCode = await invoke(command, specPath, outPath);
    const receipt = JSON.parse(readFileSync(outPath, 'utf8'));
    if (receipt.spec_sha256 !== result.specSha256 || receipt.shader_sha256 !== defaultContracts.shaders[shader]) {
      throw new Error('Receipt SHA-256 does not match spec and shader');
    }
    result.claim = receipt.numerical_claim;
    const status = classifyReceipt(category, receipt, result.exitCode);
    if (status === 'proved' && numerical.has(category) && result.claim !== claims.get(spec.semantics)) {
      throw new Error('Numerical claim does not match requested semantics');
    }
    if (status === 'proved' && category === 'abi' && spec.dispatch && !receipt.checks.some(c => c.name === 'dispatch_bounds')) {
      throw new Error('Missing dispatch_bounds proof');
    }
    result.status = status;
    if (status === 'error') result.reason = 'Unexpected verifier exit, checks, claim or control outcome';
    else if (status !== 'proved') result.reason = receipt.checks.filter(c => c.status !== 'proved')
      .map(c => `${c.name}: ${c.detail}`).join('; ');
  } catch (error) {
    result.reason = error.message;
  }
  return result;
}

// This tests reassociation, not addPartial itself. Only independent formulae count as references.
function contiguousTree(start, end) {
  if (end - start === 1) return `inputPartials[${start}u]`;
  const mid = Math.floor((start + end) / 2);
  return `addPartial(${contiguousTree(start, mid)}, ${contiguousTree(mid, end)})`;
}

async function main(outputDir) {
  mkdirSync(outputDir, { recursive: true });
  const { errors, hashes, captureSha256, shaders, pipelines, compute } = checkInventory(outputDir);
  // Isolate every invocation and pin the exact LF-normalized bytes the verifier reads.
  const run = mkdtempSync(join(outputDir, 'verify-'));
  mkdirSync(join(run, 'wgsl'));
  for (const [file, source] of shaders) writeFileSync(join(run, 'wgsl', file), source);
  const jobs = [...defaultContracts.profiles];
  for (const { path, category, spec } of defaultContracts.profiles) {
    if (path === 'compute/20-tree.json') {
      const outputPartials = contiguousTree(0, spec.bindings.inputPartials.elements);
      jobs.push({ path: 'compute/20-main.json', category: 'reduction-order',
        spec: { ...spec, expressions: { outputPartials } }, notes: 'Contiguous balanced tree using the shader’s addPartial helper.' });
    }
    if (!safety.has(category) || !shaders.has(spec.shader)) continue;
    const source = shaders.get(spec.shader);
    const launches = pipelines.get(key(spec.shader, spec.entry)) ?? [];
    try {
      const domain = withDomain(spec, source, path, launches);
      const notes = domain ? domainNotes(spec, source, path, launches) : undefined;
      const direct = withReferences(spec, source, path);
      const reference = direct ?? extraReference(domain ?? spec, source, spec.shader.slice(0, 2));
      if (reference) {
        const assumptions = reference.bindings.params?.nonzero_norms
          ? 'Live prefix only. Assumes a nonzero rotation for each input Gaussian.'
          : direct ? undefined : notes;
        jobs.push({ path: `references/${path}`, category: 'numerical-reference', spec: reference, notes: assumptions });
      }
      if (domain) jobs.push({ path: `domains/${path}`, category: 'safety-domain', spec: domain, notes });
    } catch (error) {
      errors.push(`${path}: ${error.message}`);
    }
  }
  for (const { category, spec } of jobs) {
    if (category === 'numerical' || category === 'numerical-reference') compute.delete(key(spec.shader, spec.entry));
  }
  const missingReferences = [...compute.values()];
  const profiles = new Array(jobs.length);
  let next = 0;
  async function worker() {
    while (next < jobs.length) {
      const index = next++;
      profiles[index] = await verify(run, jobs[index], shaders);
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, availableParallelism()) }, worker));
  const byCategory = {};
  for (const { category, status } of profiles) {
    const totals = byCategory[category] ??= { total: 0, proved: 0, unproved: 0, 'rejected-control': 0, error: 0 };
    totals.total++;
    totals[status]++;
  }
  const exitCode = errors.length || !profiles.length || profiles.some(p => p.status === 'error') ? 1
    : missingReferences.length || profiles.some(p => p.status === 'unproved') ? 2 : 0;
  const provenance = { run: basename(run), timestamp: new Date().toISOString(), executable, node: process.version,
    contractsSha256: sha256(contractsText), captureSha256, shaders: hashes };
  const summary = { exitCode, provenance, errors, byCategory, missingReferences, profiles };
  writeFileSync(join(outputDir, 'summary.json'), JSON.stringify(summary, null, 2) + '\n');
  console.table(byCategory);
  for (const error of errors) console.error(error);
  console.log(`${missingReferences.length} compute entries without independent numerical references. See ${join(outputDir, 'summary.json')}`);
  return exitCode;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 3) {
    console.error('Usage: node scripts/kernelverify/verify.mjs <outputDir>');
    process.exitCode = 1;
  } else process.exitCode = await main(resolve(process.argv[2]));
}
