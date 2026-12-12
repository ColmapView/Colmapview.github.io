import { readdirSync, readFileSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import { runMetrics } from './metrics.mjs';

const positive = z.number().positive();
const count = z.int().positive();
const label = z.string().trim().min(1);
const hash = z.string().regex(/^[0-9a-f]{64}$/i);
const pointStage = z.object({ count, ms: positive });
const sample = z.object({
  repetition: z.int().nonnegative(), repetitions: count.optional(), buildSha256: hash,
  fixture: z.looseObject({ fingerprint: hash, count, imageCount: z.int().min(10), trackLength: count, seed: z.int() }),
  filtered: z.boolean(), nativeFiles: z.boolean().optional(), format: z.enum(['bin', 'txt']), withRigs: z.boolean(),
  environment: z.looseObject({
    browser: label, cpu: label, cpuCount: count, os: label, ramBytes: count, backend: label, headless: z.boolean(),
    viewport: z.object({ width: count, height: count }), dpr: positive,
  }),
  workerDiagnostic: z.null().optional(),
  instrumentation: z.strictObject({ trace: z.literal(false), processMemory: z.literal(false) }).optional(),
  scene: z.object({
    renderer: label.refine(value => value !== 'unavailable'), usefulSceneProxyMs: positive,
    longTasks: z.array(z.object({ duration: z.number().nonnegative() })), heapAtReady: count.nullable(),
    points: z.object({ fullDraw: pointStage, previewCommit: pointStage.nullable(), fullCommit: pointStage.nullable() }).optional(),
  }),
  selections: z.array(positive).length(10),
  startup: z.tuple([
    z.object({ cache: z.literal('cold'), readyProxyMs: positive, js: z.array(z.object({ compressedBodyBytes: count })).min(1) }),
    z.object({ cache: z.literal('warm'), readyProxyMs: positive }),
  ]),
});

function readSample(file) {
  const result = sample.safeParse(JSON.parse(readFileSync(file, 'utf8')));
  if (!result.success) {
    const errors = result.error.issues.map(issue => `${issue.path.join('.')}: ${issue.message}`);
    throw new Error(`Invalid or instrumented sample ${file}: ${errors.join('; ')}`);
  }
  const row = result.data;
  const { points, usefulSceneProxyMs } = row.scene;
  // Legacy gallery-only reports predate planned repetition counts and, in
  // some runs, native-file and process-memory diagnostics. Never mix protocols.
  if (!points && row.repetitions === undefined) return row;
  if (!points || !row.repetitions || !row.instrumentation || row.nativeFiles === undefined || row.workerDiagnostic !== null) {
    throw new Error(`Incomplete point-draw sample: ${file}`);
  }
  const { fullDraw, previewCommit, fullCommit } = points;
  const expected = row.filtered ? Math.ceil(row.fixture.count / 51) : row.fixture.count;
  if ((row.filtered && row.fixture.trackLength < 2) || fullDraw.count !== expected || fullDraw.ms > usefulSceneProxyMs
    || (fullCommit && (fullCommit.count !== expected || fullCommit.ms > usefulSceneProxyMs))
    || (previewCommit && (!fullCommit || previewCommit.count > expected || previewCommit.ms > fullCommit.ms))) {
    throw new Error(`Invalid point-cloud readiness: ${file}`);
  }
  return row;
}

function readRun(dir) {
  const rows = readdirSync(dir).filter(file => file.endsWith('.json')).map(file => readSample(resolve(dir, file)));
  if (!rows.length) throw new Error(`No timing samples in ${dir}`);
  rows.sort((a, b) => a.repetition - b.repetition);
  const first = rows[0];
  for (const [index, row] of rows.entries()) {
    if (row.repetition !== index || (row.repetitions !== undefined && row.repetitions !== rows.length)) {
      throw new Error(`Missing or duplicate repetitions in ${dir}`);
    }
    if (row.buildSha256 !== first.buildSha256) throw new Error(`Build changed within ${dir}`);
    if (row.scene.points?.previewCommit?.count !== first.scene.points?.previewCommit?.count
      || row.scene.points?.fullCommit?.count !== first.scene.points?.fullCommit?.count) {
      throw new Error(`Inconsistent point-cloud marks in ${dir}`);
    }
  }
  return rows;
}

function requireMatch(reference, row) {
  if (Boolean(row.scene.points) !== Boolean(reference.scene.points)) throw new Error('Readiness protocol mismatch');
  if (row.scene.renderer !== reference.scene.renderer || !isDeepStrictEqual(row.environment, reference.environment)) {
    throw new Error('Browser, renderer or environment mismatch');
  }
  if (!isDeepStrictEqual(row.fixture, reference.fixture) || row.filtered !== reference.filtered
    || Boolean(row.nativeFiles) !== Boolean(reference.nativeFiles) || row.format !== reference.format || row.withRigs !== reference.withRigs) {
    throw new Error('Dataset or configuration mismatch');
  }
  if ((row.scene.heapAtReady === null) !== (reference.scene.heapAtReady === null)) throw new Error('Inconsistent heap support');
}

const tolerancePercent = 10;
const limits = {
  sceneReadinessProxyMs: ['median', 16],
  loadBlockingMs: ['median', 10],
  selectionSchedulingProxyMs: ['p95', 2],
  coarseHeapAtReadinessBytes: ['median', 4 * 1024 * 1024],
  coldCompressedJsBodyBytes: ['median', 4 * 1024],
};

function checkBudget(metrics) {
  const checks = {};
  const failures = [];
  for (const [metric, [statistic, floor]] of Object.entries(limits)) {
    const { before, after } = metrics[metric];
    if (!before) { // Only coarse heap may be unavailable, and only for both entire groups.
      checks[metric] = { statistic, status: 'unsupported' };
      continue;
    }
    const baseline = before[statistic];
    const current = after[statistic];
    const tolerance = baseline * tolerancePercent / 100;
    const limit = baseline + Math.max(tolerance, floor);
    const status = current > limit ? 'regression' : current > baseline + tolerance ? 'within-noise-floor' : 'pass';
    if (status === 'regression') failures.push(metric);
    checks[metric] = { statistic, baseline, current, floor, limit, status };
  }
  return { tolerancePercent, checks, failures, passed: !failures.length };
}

const enforce = process.argv[2] === '--budget';
const args = process.argv.slice(enforce ? 3 : 2);
if (args.length !== 2 || args.some(name => !name || name.startsWith('-'))) {
  throw new Error('Usage: node scripts/performance/compare.mjs [--budget] baseline-run current-run');
}
const [beforeName, afterName] = args;
const [beforeDir, afterDir] = args.map(name => realpathSync(resolve('.tmp/performance/runs', name)));
if (beforeDir === afterDir) throw new Error('Choose two distinct timing runs');
const before = readRun(beforeDir);
const after = readRun(afterDir);
if (before.length !== after.length) throw new Error('Timing groups must have equal repetition counts');
if (enforce && before.length < 5) throw new Error('Budgets require at least five repetitions per build');
for (const group of [before, after]) for (const row of group) requireMatch(before[0], row);
if (enforce && !before[0].scene.points) {
  throw new Error('Budgets require full point draws and complete planned repetitions; legacy gallery runs are descriptive only');
}

const previous = runMetrics(before);
const current = runMetrics(after);
const metrics = {};
for (const [name, baseline] of Object.entries(previous)) {
  const candidate = current[name];
  const change = stat => baseline?.[stat] && candidate ? (candidate[stat] / baseline[stat] - 1) * 100 : null;
  metrics[name] = { before: baseline, after: candidate, medianChangePercent: change('median'), p95ChangePercent: change('p95') };
}
const budget = enforce ? checkBudget(metrics) : undefined;
console.log(JSON.stringify({
  beforeName, afterName, repetitions: [before.length, after.length], fixture: before[0].fixture, filtered: before[0].filtered,
  readinessProtocol: before[0].scene.points ? 'full-point-draw' : 'legacy-gallery',
  renderer: [before[0].scene.renderer, after[0].scene.renderer],
  buildSha256: [before[0].buildSha256, after[0].buildSha256], metrics, budget,
}, null, 2));
if (budget && !budget.passed) {
  console.error(`Performance budget exceeded: ${budget.failures.join(', ')}`);
  process.exitCode = 1;
}
