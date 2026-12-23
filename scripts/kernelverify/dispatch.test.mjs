import assert from 'node:assert/strict';
import test from 'node:test';
import { checkLaunch } from './dispatch.mjs';

function launch(dispatch, sizes, entry = 'main') {
  const resources = sizes.map((bytes, binding) => ({ binding, offset: 0, bytes }));
  return { dispatch, groups: { 0: resources }, entry };
}

function projection(count, degree = 2) {
  const p = launch([Math.ceil(count / 256), 1, 1], [256, count * 64, count * 96, count * 48, count * 4, count * 4]);
  const words = [];
  words[39] = degree;
  words[46] = count;
  p.groups[0][0].uniformWords = words;
  return p;
}

test('projection uses the live count even when inputs cover the entire padded grid', () => {
  const p = projection(220309);
  p.groups[0][1].bytes = 118400000;
  p.groups[0][2].bytes = 177600000;
  const splats = p.groups[0][3];
  splats.offset = 256;
  const { status, guard } = checkLaunch('07', p);
  assert.equal(status, 'checked');
  assert.equal(guard.dispatch_guard.uniform.value, 220309);
  assert.equal(guard.bindings[0].buffer_bytes, splats.offset + splats.bytes);
  splats.bytes -= 48;
  assert.equal(checkLaunch('07', p).status, 'invalid');
  splats.bytes += 48;
  p.dispatch[0]--;
  assert.equal(checkLaunch('07', p).status, 'invalid');
});

test('missing SH degree is not degree zero; a short packed SH buffer fails independently of splatData', () => {
  const p = projection(257);
  p.groups[0][2].bytes -= 4;
  assert.equal(checkLaunch('07', p).status, 'invalid');
  p.groups[0][0].uniformWords[39] = null;
  assert.equal(checkLaunch('07', p).status, 'incomplete');
  p.groups[0][0].uniformWords[39] = 0;
  p.groups[0][2].bytes = 16;
  assert.equal(checkLaunch('07', p).status, 'checked');
});

test('projection row stride must match WGSL and the last padded ID must not wrap', () => {
  const p = projection(65535 * 256 + 1, 0);
  p.dispatch = [65535, 2, 1];
  assert.equal(checkLaunch('07', p).status, 'checked');
  p.dispatch = [32768, 2, 1];
  assert.equal(checkLaunch('07', p).status, 'invalid');
  const overflow = projection(0xffffffff, 0);
  overflow.dispatch = [65535, 257, 1];
  assert.match(checkLaunch('07', overflow).reason, /overflow/);
});

test('preview requires matching active prefixes, not merely enough output allocation', () => {
  const p = launch([1491, 1, 1], [12212800, 18319200, 118400000, 177600000], 'packPreview');
  assert.equal(checkLaunch('01', p).status, 'checked');
  p.groups[0][1].bytes += 96;
  assert.equal(checkLaunch('01', p).status, 'invalid');
  p.groups[0][1].bytes -= 96;
  p.groups[0][3].bytes = 190825 * 96 - 4;
  assert.equal(checkLaunch('01', p).status, 'invalid');
});

test('radix uses the 1024 group cap, but scan runs once over all histogram rows', () => {
  const p = launch([1024, 1, 1], [1140632, 1048576, 16]);
  p.groups[0][2].uniformWords = [285158, 8, 1024];
  assert.equal(checkLaunch('08', p).status, 'checked');
  p.groups[0][2].uniformWords[2]--;
  assert.equal(checkLaunch('08', p).status, 'invalid');
  const scan = launch([1, 1, 1], [1048576, 1024, 16]);
  scan.groups[0][2].uniformWords = [1024];
  assert.equal(checkLaunch('09', scan).status, 'checked');
  scan.groups[0][2].uniformWords[0]--;
  assert.equal(checkLaunch('09', scan).status, 'invalid');
  scan.groups[0][2].uniformWords[0]++;
  scan.groups[0][0].bytes -= 4;
  assert.equal(checkLaunch('09', scan).status, 'invalid');
});

test('scatter rejects u32 chunk rounding overflow and undersized ping-pong outputs', () => {
  const p = launch([1024, 1, 1], [1140632, 1140632, 1140632, 1140628, 1048576, 16]);
  p.groups[0][5].uniformWords = [285158, 24, 1024];
  assert.equal(checkLaunch('10', p).status, 'invalid');
  p.groups[0][5].uniformWords[0] = 0xffffffff;
  assert.match(checkLaunch('10', p).reason, /overflow/);
});

test('binding offsets count against allocation, not against the effective prefix', () => {
  const p = launch([1, 1, 1], [1280, 32]);
  Object.assign(p.groups[0][1], { offset: 256, allocation: 288 });
  assert.equal(checkLaunch('20', p).status, 'checked');
  p.groups[0][1].allocation -= 4;
  assert.equal(checkLaunch('20', p).status, 'invalid');
  assert.equal(checkLaunch('04', { indirect: { bytes: 16, offset: 8 } }).status, 'invalid');
  assert.equal(checkLaunch('04', { indirect: { bytes: 16, offset: 0 } }).status, 'unsupported');
});

function copy(call, name, buffer, words, offset = 0, moment = 'after-pass') {
  call.readback ??= {};
  call.readback[name] = { source: 'gpu-copy', moment, id: buffer.id, offset: buffer.offset + offset, words };
}

function recorded(entry, pass, dispatch, bindings) {
  const resources = Object.entries(bindings).map(([binding, [id, bytes, uniformWords]]) =>
    ({ binding: Number(binding), id, bytes, allocation: bytes, offset: 0, uniformWords }));
  return { entry, pass, submission: 1, dispatch, groups: { 0: resources } };
}

function indirect(call, id, bytes, offset, dimensions, moment) {
  call.indirect = { id, bytes, offset };
  copy(call, 'indirect', call.indirect, dimensions, 0, moment);
  return call;
}

function frame(count, capacity = 2048) {
  const words = [];
  words[16] = 32; words[17] = 16; words[18] = capacity; words[23] = count;
  return [1, 96, words];
}

function live(count, capacity = 2048) {
  const trace = {};
  const publish = recorded('publishGrowth', 1, [1, 1, 1], { 0: frame(1025, capacity), 6: [2, 3096], 9: [3, 28] });
  assert.equal(checkLaunch('02', publish, trace).status, 'checked');
  const project = recorded('projectGaussians', 2, undefined, {
    0: frame(null, capacity), 1: [4, capacity * 64], 2: [5, capacity * 48], 3: [6, capacity * 64], 13: [7, capacity * 96],
  });
  indirect(project, 3, 28, 16, [Math.ceil(count / 128), 1, 1]);
  copy(project, 'frameCount', project.groups[0][0], [count], 92);
  return { project, trace };
}

test('live grids require both the published command and actual frame guard, including disabled dispatches', () => {
  const { project, trace } = live(129);
  const check = () => checkLaunch('02', project, trace).status;
  assert.equal(check(), 'checked');
  for (const grid of [[1, 1, 1], [3, 1, 1], [2, 0, 1], [2, 1, 2], [65536, 1, 1], [-1, 1, 1]]) {
    project.readback.indirect.words = grid;
    assert.equal(check(), 'invalid');
  }
  project.readback.indirect.words = [0, 1, 1];
  assert.equal(check(), 'invalid');
  const disabled = live(0);
  assert.equal(checkLaunch('02', disabled.project, disabled.trace).status, 'checked');
  const oversized = live(2049);
  assert.equal(checkLaunch('02', oversized.project, oversized.trace).status, 'invalid');
});

test('indirect launch evidence must identify the producer, pass, frame word and complete binding ranges', () => {
  const { project, trace } = live(2048);
  const check = () => checkLaunch('02', project, trace).status;
  assert.equal(checkLaunch('02', project).status, 'incomplete');
  assert.equal(checkLaunch('02', { ...project, entry: 'budgetGrowth' }, trace).status, 'unsupported');
  project.groups[0][2].bytes -= 48;
  assert.equal(check(), 'invalid');
  project.groups[0][2].bytes += 48;
  project.readback.frameCount.offset = 88;
  assert.equal(check(), 'invalid');
  project.readback.frameCount.offset = 92;
  project.readback.indirect.moment = 'before-pass';
  assert.equal(check(), 'invalid');
  project.readback.indirect.moment = 'after-pass';
  project.readback.indirect.id++;
  assert.equal(check(), 'invalid');
  project.readback.indirect.id--;
  delete project.readback.frameCount;
  assert.equal(check(), 'incomplete');
  delete project.readback.indirect;
  assert.equal(check(), 'incomplete');
});

test('filter and Adam use the same published prefix but different frames and storage layouts', () => {
  const { trace } = live(129);
  const filter = indirect(recorded('smoothGaussians', 2, undefined, {
    0: [8, 160], 1: [4, 2048 * 64], 2: frame(null),
  }), 3, 28, 16, [2, 1, 1]);
  copy(filter, 'frameCount', filter.groups[0][2], [129], 92);
  assert.equal(checkLaunch('05', filter, trace).status, 'checked');
  filter.groups[0][0].bytes -= 4;
  assert.equal(checkLaunch('05', filter, trace).status, 'invalid');
  const update = indirect(recorded('updateGaussians', 3, undefined, {
    0: frame(null), 1: [4, 2048 * 64], 2: [5, 2048 * 48], 3: [6, 2048 * 64], 4: [9, 2048 * 64],
    5: [10, 2048 * 48], 13: [7, 2048 * 96], 14: [11, 2048 * 96], 15: [12, 99 * 64],
  }), 3, 28, 16, [2, 1, 1]);
  copy(update, 'frameCount', update.groups[0][0], [130], 92);
  assert.equal(checkLaunch('02', update, trace).status, 'invalid'); // Same rounded grid, stale guard.
  update.readback.frameCount.words[0] = 129;
  assert.equal(checkLaunch('02', update, trace).status, 'checked');
  update.groups[0][0].uniformWords[16] = 0xffffffff;
  assert.match(checkLaunch('02', update, trace).reason, /overflow/);
  update.groups[0][0].uniformWords[16] = 32;
  update.groups[0].find(r => r.binding === 14).bytes -= 96;
  assert.equal(checkLaunch('02', update, trace).status, 'invalid');
});

function bins(dynamic = false) {
  const capacity = 4096;
  const count = 2049;
  const trace = dynamic ? live(count, capacity).trace : {};
  trace.bins = { levels: 3, maxPairs: 4096 };
  const visit = recorded('visitTiles', 3, dynamic ? undefined : [17, 1, 1], {
    0: frame(dynamic ? null : count, capacity), 1: [5, capacity * 48], 2: [8, 12], 3: [9, 4096 * 8], 8: [10, 4096 * 8],
  });
  if (dynamic) {
    indirect(visit, 3, 28, 16, [17, 1, 1], 'before-pass');
    copy(visit, 'frameCount', visit.groups[0][0], [count], 92);
  }
  const allocate = recorded('allocateTiles', 3, [1, 1, 1], {
    0: frame(dynamic ? null : count, capacity), 2: [8, 12], 4: [11, 16], 5: [3, 28], 6: [12, 48], 7: [13, 160],
  });
  copy(allocate, 'ranges', allocate.groups[0][2], [0, 1025, 1025, 1026]);
  const run = (level, x) => indirect(recorded(level ? 'mergeRuns' : 'sortRuns', 3, undefined,
    { 3: [9, 4096 * 8], 7: [13, 160], 8: [10, 4096 * 8] }), 12, 48, level * 16, [x, 1, 1]);
  const check = call => checkLaunch('04', call, trace).status;
  assert.equal(check(visit), 'checked');
  return { visit, allocate, run, check };
}

test('tile jobs consume the allocated run prefixes in order, not capacity or padded pair counts', () => {
  const { visit, allocate, run, check } = bins();
  assert.equal(check(allocate), 'checked');
  assert.equal(check(run(0, 2)), 'incomplete');
  assert.equal(check(visit), 'checked');
  assert.equal(check(run(0, 3)), 'invalid'); // The singleton has no sort job.
  assert.equal(check(run(0, 2)), 'checked');
  assert.equal(check(run(2, 0)), 'invalid'); // Skips the first merge.
  assert.equal(check(run(1, 0)), 'invalid');
  assert.equal(check(run(1, 2)), 'checked');
  const empty = run(2, 0);
  empty.readback.indirect.words[2] = 2;
  assert.equal(check(empty), 'invalid');
  assert.equal(check(run(2, 0)), 'checked');
});

test('an empty tile sort still needs the emission command after the stats-writing allocation', () => {
  const { visit, allocate, run, check } = bins(true);
  allocate.readback.ranges.words = [0, 0, 0, 1];
  assert.equal(check(allocate), 'checked');
  assert.equal(check(visit), 'invalid'); // Pre-pass command cannot stand in for the second visit.
  visit.readback.indirect.moment = 'after-pass';
  assert.equal(check(visit), 'checked');
  assert.equal(check(run(0, 1)), 'invalid');
  assert.equal(check(run(0, 0)), 'checked');
});

test('tile jobs reject corrupt spans, undersized storage, missing range copies and foreign work lists', () => {
  const { visit, allocate, run, check } = bins();
  allocate.readback.ranges.words = [0, 2050, 2050, 2050];
  assert.equal(check(allocate), 'invalid');
  allocate.readback.ranges.words = [0, 1025, 1024, 1026];
  assert.equal(check(allocate), 'invalid');
  allocate.readback.ranges.words = [0, 1025];
  assert.equal(check(allocate), 'incomplete');
  allocate.readback.ranges.words = [0, 1025, 1025, 1026];
  allocate.groups[0][5].bytes = 16;
  assert.equal(check(allocate), 'invalid');
  allocate.groups[0][5].bytes = 160;
  assert.equal(check(allocate), 'checked');
  assert.equal(check(visit), 'checked');
  const sort = run(0, 2);
  sort.groups[0][1].id++;
  assert.equal(check(sort), 'invalid');
  sort.groups[0][1].id--;
  sort.pass++;
  assert.equal(check(sort), 'incomplete');
});

function encodeTiles() {
  const trace = {};
  const clear = recorded('main', 1, [2, 1, 1], { 0: [1, 1028], 1: [2, 16], 2: [3, 16, [257, 3]] });
  const intersect = recorded('main', 2, [1, 1, 1], {
    0: [4, 200 * 48], 1: [1, 1028], 2: [5, 1028], 3: [6, 4], 4: [7, 32, [200, 2, 1, 257, 0, 16]],
  });
  assert.equal(checkLaunch('36', clear, trace).status, 'checked');
  assert.equal(checkLaunch('37', intersect, trace).status, 'checked');
  const encode = recorded('main', 3, [2, 1, 1], { 0: [1, 1028], 1: [2, 16], 2: [6, 4] });
  copy(encode, 'counter', encode.groups[0][2], [3]);
  copy(encode, 'keys', encode.groups[0][0], [2, 2, 0x10000]);
  return { encode, check: () => checkLaunch('34', encode, trace).status };
}

test('offset encoding uses the producer grid and excludes sentinel, padded and out-of-bounds tile IDs', () => {
  const { encode, check } = encodeTiles();
  assert.equal(check(), 'checked');
  encode.dispatch[0] = 1;
  assert.equal(check(), 'invalid');
  encode.dispatch[0] = 2;
  for (const key of [0x20000, 0x30000, 0x40000, -1, 0x100000000]) {
    encode.readback.keys.words[2] = key;
    assert.equal(check(), 'invalid');
  }
  encode.readback.keys.words = [3, 2, 0x10000];
  assert.equal(check(), 'invalid');
  encode.readback.keys.words = [0x10000, 0, 0x10000];
  assert.equal(check(), 'invalid');
  encode.readback.counter.words[0] = 258;
  assert.equal(check(), 'invalid');
});

test('missing active keys are not inferred from the key allocation, and zero intersections need none', () => {
  const { encode, check } = encodeTiles();
  encode.readback.keys.words.pop();
  assert.equal(check(), 'incomplete');
  delete encode.readback.keys;
  assert.equal(check(), 'incomplete');
  encode.readback.counter.words[0] = 0;
  assert.equal(check(), 'checked');
  delete encode.readback.counter;
  assert.equal(check(), 'incomplete');
});

test('missing launch uniforms are not inferred from otherwise valid buffer sizes', () => {
  const p = projection(257);
  delete p.groups[0][0].uniformWords;
  assert.equal(checkLaunch('07', p).status, 'incomplete');
  p.word46 = 257;
  const result = checkLaunch('07', p);
  assert.equal(result.status, 'incomplete');
  assert.equal(result.guard.dispatch_guard.uniform.value, 257);
  const hist = launch([1, 1, 1], [68, 1024, 16]);
  assert.equal(checkLaunch('08', hist).status, 'incomplete');
});

test('compare writes one partial per tile and rejects a stale dispatch stride', () => {
  const p = launch([4, 3, 1], [null, null, null, 12 * 32, 64]);
  for (const b of [0, 1, 2]) p.groups[0][b].dims = [57, 39];
  p.groups[0][4].uniformWords = [57, 39, 0, 0, 0, 0, 0, 0, 0, 0, 57, 39, 1, 4, 12, 4];
  assert.equal(checkLaunch('19', p).status, 'checked');
  p.groups[0][4].uniformWords[13] = 3;
  assert.equal(checkLaunch('19', p).status, 'invalid');
  p.groups[0][4].uniformWords[13] = 4;
  p.groups[0][3].bytes -= 32;
  assert.equal(checkLaunch('19', p).status, 'invalid');
});

test('a reduction cannot include a stale tail from a previous ping-pong pass', () => {
  const p = launch([2, 1, 1], [264 * 32, 2 * 32]);
  assert.equal(checkLaunch('20', p).status, 'checked');
  p.groups[0][1].bytes = 264 * 32;
  assert.equal(checkLaunch('20', p).status, 'invalid');
  p.groups[0][1].bytes = 2 * 32;
  p.dispatch[0] = 1;
  assert.equal(checkLaunch('20', p).status, 'invalid');
});
