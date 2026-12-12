import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';

const script = resolve('scripts/performance/compare.mjs');
const MiB = 1024 * 1024;

function timing(repetition, repetitions, group) {
  return {
    repetition, repetitions, buildSha256: (group === 'before' ? 'a' : 'b').repeat(64),
    fixture: { fingerprint: 'c'.repeat(64), count: 120000, imageCount: 120, trackLength: 2, seed: 42 },
    filtered: false, withRigs: false, format: 'bin', nativeFiles: false,
    environment: {
      browser: 'Chromium 145', cpu: 'desktop', cpuCount: 8, os: 'Linux', ramBytes: 16384 * MiB,
      backend: 'WebGL point cloud', headless: true, viewport: { width: 1280, height: 720 }, dpr: 1,
    },
    workerDiagnostic: null, instrumentation: { trace: false, processMemory: false },
    scene: {
      renderer: 'ANGLE', usefulSceneProxyMs: 1000, heapAtReady: 100 * MiB, longTasks: [{ duration: 150 }],
      points: {
        fullDraw: { count: 120000, ms: 950 },
        previewCommit: { count: 32768, ms: 300 }, fullCommit: { count: 120000, ms: 900 },
      },
    },
    selections: Array(10).fill(30),
    startup: [
      { cache: 'cold', readyProxyMs: 300, js: [{ compressedBodyBytes: 400000 }, { compressedBodyBytes: 200000 }] },
      { cache: 'warm', readyProxyMs: 150, js: [] },
    ],
  };
}

// Run the real CLI in a private tree, never writing into measured run directories.
function runs(t, change, repetitions = 5) {
  mkdirSync('.tmp', { recursive: true });
  const cwd = mkdtempSync(resolve('.tmp', 'budget-test-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  for (const group of ['before', 'after']) {
    const dir = resolve(cwd, '.tmp/performance/runs', group);
    mkdirSync(dir, { recursive: true });
    for (let i = 0; i < repetitions; i++) {
      const row = timing(i, repetitions, group);
      change?.(row, group);
      writeFileSync(resolve(dir, `${group}-${i}.json`), JSON.stringify(row));
    }
  }
  return (...args) => spawnSync(process.execPath, [script, ...args, 'before', 'after'], { cwd, encoding: 'utf8' });
}

test('the exact 10% limit and small increases below absolute floors pass without heap support', t => {
  const compare = runs(t, (row, group) => {
    row.scene.heapAtReady = null;
    row.scene.longTasks = [];
    row.selections.fill(10);
    if (group === 'before') {
      // A retained non-progressive build still has a verified full draw.
      row.scene.points.previewCommit = row.scene.points.fullCommit = null;
    } else {
      row.scene.usefulSceneProxyMs = 1100;
      row.scene.longTasks = [{ duration: 60 }];
      row.selections.fill(12);
      row.startup[0].js[1].compressedBodyBytes += 60000;
    }
  });
  const result = compare('--budget');
  assert.equal(result.status, 0, result.stderr);
  const { metrics, budget } = JSON.parse(result.stdout);
  assert.equal(budget.passed, true);
  assert.equal(metrics.pointPreviewCommitMs.before, null);
  assert.equal(metrics.pointPreviewCommitMs.after.median, 300);
  assert.equal(metrics.pointFullDrawMs.after.median, 950);
  assert.equal(budget.checks.sceneReadinessProxyMs.current, 1100);
  assert.equal(budget.checks.loadBlockingMs.status, 'within-noise-floor');
  assert.equal(budget.checks.selectionSchedulingProxyMs.status, 'within-noise-floor');
  assert.equal(budget.checks.coarseHeapAtReadinessBytes.status, 'unsupported');
  assert.equal(budget.checks.coldCompressedJsBodyBytes.current, 660000);
});

test('descriptive comparisons succeed but the gate fails all five regressions including a pooled tail only', t => {
  const compare = runs(t, (row, group) => {
    if (group !== 'after') return;
    row.scene.usefulSceneProxyMs = 1101;
    row.scene.longTasks = [{ duration: 100 }, { duration: 111 }];
    row.scene.heapAtReady = 111 * MiB;
    row.startup[0].js[1].compressedBodyBytes += 60001;
    // Rank 48 of 50 moves; neither the median nor a typical per-load p95 changes.
    if (row.repetition === 0) row.selections.fill(34, 7);
  });
  const descriptive = compare();
  assert.equal(descriptive.status, 0, descriptive.stderr);
  const { metrics } = JSON.parse(descriptive.stdout);
  assert.equal(metrics.selectionSchedulingProxyMs.after.median, 30);
  assert.equal(metrics.selectionSchedulingProxyMs.after.p95, 34);
  assert.equal(metrics.loadBlockingMs.after.median, 111);
  const result = compare('--budget');
  assert.equal(result.status, 1);
  const { budget } = JSON.parse(result.stdout);
  assert.equal(budget.passed, false);
  assert.deepEqual(budget.failures.sort(), [
    'coarseHeapAtReadinessBytes', 'coldCompressedJsBodyBytes', 'loadBlockingMs',
    'sceneReadinessProxyMs', 'selectionSchedulingProxyMs',
  ]);
});

test('a zero baseline cannot hide new blocking on an already exact filtered scene', t => {
  const compare = runs(t, (row, group) => {
    row.filtered = true;
    row.scene.points.previewCommit = null;
    row.scene.points.fullCommit.count = row.scene.points.fullDraw.count = 2353;
    row.scene.longTasks = group === 'before' ? [] : [{ duration: 61 }];
  });
  const result = compare('--budget');
  assert.equal(result.status, 1);
  assert.deepEqual(JSON.parse(result.stdout).budget.failures, ['loadBlockingMs']);
});

function legacy(row) {
  delete row.scene.points;
  delete row.repetitions;
  delete row.nativeFiles;
  delete row.instrumentation;
}

test('even five matching historical samples per build are descriptive only', t => {
  const compare = runs(t, legacy);
  const descriptive = compare();
  assert.equal(descriptive.status, 0, descriptive.stderr);
  assert.equal(JSON.parse(descriptive.stdout).readinessProtocol, 'legacy-gallery');
  const gate = compare('--budget');
  assert.notEqual(gate.status, 0);
  assert.match(gate.stderr, /full point draws/);
});

test('a complete but short draw-verified group cannot pass the budget', t => {
  const gate = runs(t, undefined, 4)('--budget');
  assert.notEqual(gate.status, 0);
  assert.match(gate.stderr, /at least five/);
});

test('gallery-only and draw-verified groups cannot be pooled', t => {
  const compare = runs(t, (row, group) => {
    if (group === 'before') legacy(row);
  });
  const result = compare('--budget');
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Readiness protocol mismatch/);
});

for (const [reason, change, error] of [
  ['duplicate repetition', row => { row.repetition = 0; }, /duplicate repetitions/],
  ['incomplete planned group', row => { row.repetitions++; }, /Missing or duplicate/],
  ['draw without planned repetitions', row => { delete row.repetitions; }, /Incomplete point-draw sample/],
  ['mixed builds', row => { row.buildSha256 = 'f'.repeat(64); }, /Build changed/],
  ['instrumented load', row => { row.instrumentation.processMemory = true; }, /instrumentation/],
  ['different browser', row => { row.environment.browser = 'Chromium 146'; }, /environment mismatch/],
  ['different fixture', row => { row.fixture.fingerprint = 'e'.repeat(64); }, /Dataset or configuration/],
  ['missing selection', row => { row.selections.pop(); }, /selections/],
  ['invalid duration', row => { row.scene.longTasks[0].duration = -1; }, /longTasks/],
  ['inconsistent heap', row => { row.scene.heapAtReady = null; }, /heap support/],
  ['no cold JS data', row => { row.startup[0].js = []; }, /startup/],
  ['preview substituted for full draw', row => { row.scene.points.fullDraw.count = 32768; }, /point-cloud readiness/],
]) {
  test(`rejects a single bad sample: ${reason}`, t => {
    const compare = runs(t, (row, group) => {
      if (group === 'after' && row.repetition === 4) change(row);
    });
    const result = compare('--budget');
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, error);
  });
}
