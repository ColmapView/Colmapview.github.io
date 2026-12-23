// node scripts/kernelverify/dispatch.mjs <captureDir>
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { classifyReceipt } from './verify.mjs';

const contracts = JSON.parse(readFileSync(new URL('./contracts.json', import.meta.url), 'utf8'));
const { layouts } = contracts;
const template = contracts.profiles.find(p => p.category === 'guarded-capacity').spec;
const interfaces = new Map();
for (const { category, spec } of contracts.profiles) {
  if (category === 'safety-compute' || category === 'safety-vendor') {
    interfaces.set(`${spec.shader}:${spec.entry}`, Object.values(spec.bindings).map(b => b.binding));
  }
}
const sha256 = text => createHash('sha256').update(text).digest('hex');
const u32 = 0xffffffff;
const ceil = (n, size) => Math.ceil(n / size);
const shWords = degree => 3 * ((degree + 1) ** 2 - 1);

class Missing extends Error {}
function known(value, name) {
  if (value == null) throw new Missing(name);
  return value;
}
function requireRange(ok, reason) {
  if (!ok) throw new RangeError(reason);
}
function index(value) {
  requireRange(Number.isSafeInteger(value) && value >= 0 && value <= u32, 'u32 index overflow');
  return value;
}

function sameRange(a, b) {
  requireRange(known(a.id, 'binding identity') === known(b.id, 'producer identity')
    && a.offset === b.offset && a.bytes === b.bytes, 'binding does not match producer range');
}

// allocateTiles packs all runs for the largest tiles first. Command k launches
// exactly the prefix requiring at least k merges; singletons have no jobs.
const runSize = 1024;
const levelsFor = n => 1 + Math.ceil(Math.log2(ceil(n, runSize)));
function runPrefixes(ranges, tiles, count, { levels, maxPairs }) {
  const prefixes = new Array(levels).fill(0);
  let start = 0;
  for (let i = 0; i < tiles; i++) {
    const end = index(ranges[2 * i + 1]);
    const n = end - start;
    requireRange(ranges[2 * i] === start && n >= 0 && n <= count && end <= maxPairs, 'invalid allocated tile span');
    if (n > 1) {
      const level = levelsFor(n) - 1;
      requireRange(level < levels, 'tile exceeds allocated merge levels');
      prefixes[level] += ceil(n, runSize);
    }
    start = end;
  }
  for (let i = levels - 1; i > 0; i--) prefixes[i - 1] += prefixes[i];
  return prefixes;
}

// No captured dispatch, buffer size or uniform value from the profile survives.
function guarded(dispatch, count, { bytes, offset }) {
  const guard = template.dispatch_guard;
  return {
    ...template, shader: `../wgsl/${template.shader}`, dispatch,
    structs: template.structs.map(name => layouts[name]),
    bindings: [{ ...template.bindings[0], offset, buffer_bytes: offset + bytes }],
    dispatch_guard: { ...guard, uniform: { ...guard.uniform, value: count } },
  };
}

// Binding ranges are in bytes *after* applying any dynamic offset. In particular
// an allocation is not an arrayLength, even when both refer to the same buffer.
export function checkLaunch(id, { entry, groups, dispatch, indirect, word46, method, submission, pass, readback }, trace = {}) {
  const result = { status: 'checked' };
  const sort = id === '04' && (entry === 'sortRuns' || entry === 'mergeRuns');
  const visit = id === '04' && entry === 'visitTiles';
  const batch = pass != null && trace.batch?.pass === pass && trace.batch.submission === submission ? trace.batch : null;
  const resource = b => known(groups?.[0]?.find(r => r.binding === b), `binding ${b}`);
  function bytes(b) {
    const r = resource(b);
    const size = known(r.bytes, `binding ${b} bytes`), offset = known(r.offset, `binding ${b} offset`);
    requireRange(Number.isSafeInteger(size) && size > 0 && !(size % 4) && Number.isSafeInteger(offset) && offset >= 0
      && !(offset % 4) && Number.isSafeInteger(size + offset) && (r.allocation == null ||
        (Number.isSafeInteger(r.allocation) && size + offset <= r.allocation)), `binding ${b} range exceeds allocation or is malformed`);
    return size;
  }
  function fit(b, count, stride = 4) {
    requireRange(bytes(b) >= count * stride, `binding ${b} needs ${count} × ${stride} bytes`);
  }
  function prefix(b, stride) {
    const n = bytes(b) / stride;
    requireRange(Number.isInteger(n), `binding ${b} partial record`);
    return index(n);
  }
  function word(b, i, min = 0) {
    const words = resource(b).uniformWords;
    const value = known(words === undefined && id === '07' && i === 46 ? word46 : words?.[i], `binding ${b} word ${i}`);
    requireRange(Number.isInteger(value) && value >= min && value <= u32, `binding ${b} word ${i} out of range`);
    return value;
  }
  function observed(name, source, length, offset = 0, moment = 'after-pass') {
    const sample = known(readback?.[name], `missing GPU readback: ${name}`);
    const words = known(sample.words, `missing ${name} words`);
    requireRange(Number.isSafeInteger(known(submission, 'submission')) && submission > 0
      && Number.isSafeInteger(known(pass, 'pass')) && pass > 0, 'invalid pass identity');
    requireRange(sample.source === 'gpu-copy' && sample.moment === moment
      && sample.id === known(source.id, `${name} resource identity`) && sample.offset === source.offset + offset,
      `wrong ${name} readback source or moment`);
    requireRange(Array.isArray(words) && words.length <= (name === 'ranges' ? source.bytes / 4 : length),
      `malformed ${name} readback`);
    if (words.length < length) throw new Missing(`truncated ${name} readback`);
    return words;
  }
  function command(source, offset) {
    requireRange(indirect.id === known(source.id, 'command producer identity') && indirect.offset === source.offset + offset
      && offset + 12 <= source.bytes && source.offset + source.bytes <= indirect.bytes
      && (source.allocation == null || source.allocation === indirect.bytes),
      'indirect command does not match producer');
  }
  function grid(x, y = 1) {
    requireRange(dispatch[0] === x && dispatch[1] === y && dispatch[2] === 1, `expected dispatch ${x}×${y}×1`);
  }
  function viewerGrid(n, lanes = 256) {
    // gs-toolbox/sort/gpu/types.js getWorkgroupCounts and the literal WGSL row pitch.
    const count = ceil(n, lanes);
    grid(Math.min(count, 65535), ceil(count, 65535));
    index(dispatch[0] * dispatch[1] * lanes - 1);
  }
  function metricGrid(columns, rows = 1) {
    // psnrTextureCompute.ts repacks the last (possibly partial) row on overflow.
    const n = index(columns * rows);
    const y = columns <= 65535 && rows <= 65535 ? rows : ceil(n, 65535);
    grid(ceil(n, y), y);
    return n;
  }
  function texture(b, width, height) {
    const dims = known(resource(b).dims, `binding ${b} texture dimensions`);
    requireRange(width <= dims[0] && height <= dims[1] && Math.max(width, height) <= 0x7fffffff, `binding ${b} texture region`);
  }
  try {
    if (method === 'dispatchWorkgroupsIndirect') known(indirect, 'indirect command');
    if (indirect) {
      requireRange(Number.isSafeInteger(known(indirect.bytes, 'indirect buffer size')) && Number.isSafeInteger(indirect.offset)
        && indirect.offset >= 0 && !(indirect.offset % 4) && indirect.offset + 12 <= indirect.bytes,
        'indirect dispatch command out of range');
      if (!(sort || visit || (id === '05' && entry === 'smoothGaussians')
        || (id === '02' && (entry === 'projectGaussians' || entry === 'updateGaussians')))) {
        return { status: 'unsupported', reason: 'no indirect launch model' };
      }
      requireRange(dispatch == null && (method == null || method === 'dispatchWorkgroupsIndirect'), 'ambiguous indirect launch');
      // The count pass precedes allocateTiles, which also binds stats for writing.
      // Only the first visit can use a pre-pass copy of the command.
      dispatch = observed('indirect', indirect, 3, 0, visit && !batch ? 'before-pass' : 'after-pass');
    }
    known(dispatch, 'dispatch');
    requireRange(Array.isArray(dispatch) && dispatch.length === 3
      && dispatch.every((n, axis) => Number.isInteger(n) && n >= (indirect && !axis ? 0 : 1) && n <= 65535),
      'invalid dispatch dimensions');
    if (sort) {
      if (!indirect) return { status: 'unsupported', reason: 'expected GPU tile command' };
      const prefixes = known(batch?.prefixes, 'missing tile allocation in this pass');
      const level = known(batch.next, 'missing tile emission in this pass');
      requireRange(level < batch.commands && (entry === 'sortRuns') === (level === 0), 'unexpected tile sort stage');
      command(batch.dispatches, level * 16);
      grid(prefixes[level]);
      sameRange(resource(7), batch.jobs);
      sameRange(resource(3), batch.pairs);
      sameRange(resource(8), batch.scratch);
      fit(7, dispatch[0], layouts.SortJob.total_bytes);
      fit(3, trace.bins.maxPairs, 8);
      if (batch.capacity > 64) fit(8, trace.bins.maxPairs, 8);
      batch.next++;
    } else if (id === '07') {
      // preprocess.js writes 56 words; gaussianRenderer.ts allocates outputs
      // for the live scene, not the full capacity of a resident preview.
      fit(0, 56);
      const n = word(0, 46, 1);
      bytes(3);
      result.guard = guarded(dispatch, n, resource(3));
      viewerGrid(n);
      fit(1, n, layouts.ViewerGaussian.total_bytes);
      fit(3, n, layouts.SplatData.total_bytes);
      fit(4, n); fit(5, n);
      const degree = word(0, 39);
      requireRange(degree <= 3, 'invalid SH degree');
      const words = n * shWords(degree);
      if (words) index(words - 1);
      fit(2, Math.max(4, words));
    } else if (id === '01') {
      const n = prefix(0, layouts.Gaussian.total_bytes);
      requireRange(prefix(1, layouts.Bands.total_bytes) === n, 'preview input prefixes disagree');
      grid(ceil(n, 128));
      fit(2, n, layouts.ViewerGaussian.total_bytes); fit(3, n, shWords(2) * 4);
    } else if ((id >= '08' && id <= '14') || (id >= '26' && id <= '28')) {
      // radix-sort.js / radix4-sort.js: indirect COUNT sorts still dispatch
      // directly. Check the upper bound, not an inferred countBuffer[0].
      const bounded = id >= '11' && id <= '14';
      const scan = ['09', '12', '27'].includes(id), scatter = ['10', '13', '28'].includes(id);
      const copy = id === '14', bits = id >= '26' ? 4 : 8, bins = 2 ** bits;
      const uniform = copy ? 4 : scatter ? 5 : 2;
      fit(uniform, 4);
      if (bounded) fit(uniform + 1, 1);
      const rows = word(uniform, scan && !bounded ? 0 : 2, 1);
      requireRange(rows <= 1024, 'radix group cap exceeded');
      grid(scan ? 1 : rows);
      if (scan) {
        // Both radix hosts allocate and bind the complete table. A smaller
        // row count also fails: it leaves some groups' offsets unscanned.
        requireRange(prefix(0, bins * 4) === rows, 'scan histogram row count mismatch');
        fit(1, bins);
        if (bounded) index(word(uniform, 0) + 255);
      }
      else {
        const n = word(uniform, 0, bounded ? 0 : 1), shift = word(uniform, 1);
        const expected = Math.min(1024, ceil(n, 256));
        requireRange(bounded ? rows >= expected : rows === expected, 'radix group/count mismatch');
        requireRange(shift < 32 && shift % bits === 0, 'invalid radix shift');
        // count + groups - 1, the rounded-up chunk end, and idx += 256u.
        index(n + Math.max(rows, 255));
        fit(0, n);
        if (scatter || copy) { fit(1, n); fit(2, n); fit(3, n); }
        if (!copy) fit(scatter ? 4 : 1, rows * bins);
      }
    } else if (id === '21') {
      fit(0, 12);
      const cameras = word(0, 2, 1), n = word(0, 3), channels = word(0, 4, 1), out = word(0, 5, 1);
      const pixels = index(word(0, 0, 1) * word(0, 1, 1) * cameras);
      const mode = word(0, 6), background = word(0, 7);
      requireRange(mode <= 4 && background <= 2 && out === (mode === 0 ? channels : mode <= 2 ? 1 : channels + 1), 'tensor channel layout');
      viewerGrid(pixels, 64);
      fit(1, index(n * cameras)); fit(2, n * cameras, 32); fit(3, index(n * cameras * channels)); fit(4, n);
      if (background) fit(5, index(channels * (background === 2 ? cameras : 1)));
      fit(6, index(pixels * out)); fit(7, pixels);
    } else if (id === '36') {
      fit(2, 4);
      const keys = word(2, 0, 1), offsets = word(2, 1, 1);
      viewerGrid(Math.max(keys, offsets)); fit(0, keys); fit(1, offsets);
      trace.clear = { submission, keys, offsets, input: resource(0), output: resource(1) };
    } else if (id === '37') {
      fit(4, 8);
      const n = word(4, 0, 1), max = word(4, 3, 1), tiles = word(4, 1, 1) * word(4, 2, 1);
      requireRange(tiles <= 65536 && word(4, 5) === 16, '16-bit tile key or tile size mismatch');
      viewerGrid(n); fit(0, n, layouts.SplatData.total_bytes); fit(1, max); fit(2, max); fit(3, 1);
      trace.intersect = { submission, n, max, tiles, keys: resource(1), counter: resource(3), clear: trace.clear };
    } else if (id === '34') {
      // Both allocations have a four-word minimum. Neither allocation tells
      // us the logical number of tiles, the end sentinel or the active count.
      fit(2, 1);
      const count = index(observed('counter', resource(2), 1)[0]);
      fit(0, count);
      const producer = known(trace.intersect, 'missing tile intersection producer');
      const clear = known(producer.clear, 'missing tile clear producer');
      const { n, max, tiles } = producer;
      requireRange(submission === producer.submission && submission === clear.submission
        && clear.keys === max && clear.offsets === tiles + 1, 'tile producer mismatch');
      sameRange(resource(0), clear.input); sameRange(resource(0), producer.keys);
      sameRange(resource(1), clear.output); sameRange(resource(2), producer.counter);
      viewerGrid(max);
      requireRange(prefix(0, 4) === Math.max(4, max) && prefix(1, 4) === Math.max(4, tiles + 1),
        'tiled allocation does not match active limits');
      requireRange(count <= max && count <= n * tiles, 'intersection count exceeds producer bound');
      if (count) {
        const keys = observed('keys', resource(0), count);
        let previous = 0;
        for (const key of keys) {
          index(key);
          requireRange((key >>> 16) < tiles, 'tile ID outside active offsets');
          requireRange(key >= previous, 'unsorted active intersection keys');
          previous = key;
        }
      }
    } else if (id === '35') {
      grid(1); fit(2, 4); fit(0, index(word(2, 0, 1) + 1)); fit(1, 1);
    } else if (id === '38') {
      fit(0, 12);
      const w = word(0, 0, 1), h = word(0, 1, 1), x = word(0, 2, 1), y = word(0, 3, 1);
      requireRange(x === ceil(w, 16) && y === ceil(h, 16), 'tiled viewport mismatch');
      grid(x, y); fit(3, index(x * y + 1)); fit(4, index(w * h), 16);
    } else if (id === '22') {
      fit(2, 4);
      const j = word(2, 0, 1), k = word(2, 1, 1), n = word(2, 2, 1);
      requireRange(j < k && k <= n && [j, k, n].every(v => Number.isInteger(Math.log2(v))), 'invalid bitonic stage');
      viewerGrid(n); fit(0, n); fit(1, n);
    } else if (id === '24') {
      grid(1); fit(0, 65536);
    } else if (id === '23' || id === '25') {
      const scatter = id === '25', b = scatter ? 5 : 2;
      fit(b, 4);
      const n = word(b, 0, 1);
      requireRange([0, 16].includes(word(b, 1)), 'invalid counting shift');
      viewerGrid(n); index(n - 1 + dispatch[0] * dispatch[1] * 256);
      fit(0, n); fit(scatter ? 4 : 1, 65536);
      if (scatter) { fit(1, n); fit(2, n); fit(3, n); }
    } else if (id === '17') {
      fit(3, 4);
      const n = word(3, 0, 1);
      grid(ceil(n, 64)); fit(0, n); fit(1, n); fit(2, dispatch[0], 8);
    } else if (id === '18') {
      fit(3, 4);
      const w = word(3, 2, 1), h = word(3, 3, 1);
      grid(ceil(w, 8), ceil(h, 8));
      texture(0, word(3, 0, 1), word(3, 1, 1)); texture(2, w, h);
    } else if (id === '19') {
      fit(4, 1, layouts.CompareParams.total_bytes);
      const w = word(4, 0, 1), h = word(4, 1, 1);
      const evalX = word(4, 8), evalY = word(4, 9);
      const evalW = word(4, 10, 1), evalH = word(4, 11, 1);
      requireRange(evalX + evalW <= w && evalY + evalH <= h, 'eval region exceeds texture bounds');
      const columns = ceil(evalW, 16);
      const count = metricGrid(columns, ceil(evalH, 16));
      requireRange(word(4, 13) === dispatch[0] && word(4, 14) === count && word(4, 15) === columns, 'metric tile grid mismatch');
      requireRange(prefix(3, layouts.MetricPartial.total_bytes) === count, 'compare partial count mismatch');
      const mask = word(4, 12);
      requireRange(mask <= 1, 'invalid mask flag');
      for (let b = 0; b < 2 + mask; b++) texture(b, w + word(4, 2 + b * 2), h + word(4, 3 + b * 2));
    } else if (id === '20') {
      const stride = layouts.MetricPartial.total_bytes;
      const n = prefix(0, stride), out = prefix(1, stride);
      requireRange(n > 1 && out === ceil(n, 256), 'reduction prefix mismatch');
      metricGrid(out); index(dispatch[0] * dispatch[1] * 256 - 1);
    } else if (id === '00') {
      fit(0, 1, layouts.Rig.total_bytes);
      const w = word(0, 64, 1), h = word(0, 65, 1), sites = index(w * h);
      if (entry === 'projectSparse') grid(ceil(prefix(3, 6 * 4), 128));
      else { grid(ceil(w, 8), ceil(h, 8)); fit(5, sites, 8); }
      if (entry !== 'matchStereo') fit(4, sites);
      if (entry === 'selectDepth') fit(6, index(word(0, 66) + sites));
    } else if (id >= '02' && id <= '06') {
      const frame = id === '05' ? 2 : 0;
      fit(frame, 1, layouts.Frame.total_bytes);
      const capacity = word(frame, 18, 1);
      let tiles;
      if (id === '04') {
        const { levels, maxPairs } = known(trace.bins, 'missing tile shader specialization');
        requireRange(levels === levelsFor(capacity) && levels <= 128 && maxPairs >= capacity && maxPairs <= 2 ** 24,
          'invalid tile shader specialization');
        const w = word(frame, 16, 1), h = word(frame, 17, 1);
        index(w + 15); index(h + 15);
        tiles = index(ceil(w, 16) * ceil(h, 16));
        // kernels.ts bounds the packed tile tag; allocateTiles clamps prefix
        // sums only after the first addition of two per-lane subtotals.
        requireRange(ceil(w, 2) * ceil(h, 2) < 511.5 * 2048, 'training photo exceeds sample limit');
        index(2 * ceil(tiles, 128) * capacity);
        fit(2, tiles + 1);
        if (entry === 'allocateTiles') {
          grid(1); fit(4, tiles, 8); fit(5, 3); fit(6, levels, 16);
          fit(7, tiles + Math.floor(maxPairs / runSize), layouts.SortJob.total_bytes);
          if (pass != null) {
            known(batch, 'missing tile count in this pass');
            sameRange(resource(0), batch.frame); sameRange(resource(2), batch.cursors);
            requireRange(!batch.prefixes && capacity === batch.capacity && tiles === batch.tiles, 'tile allocation mismatch');
            const ranges = observed('ranges', resource(4), tiles * 2);
            batch.prefixes = runPrefixes(ranges, tiles, batch.count, trace.bins);
            batch.dispatches = resource(6);
            batch.jobs = resource(7);
          }
          return result;
        }
      }
      if (id === '03' || entry.startsWith('structure')) {
        const w = word(frame, 16, 1), h = word(frame, 17, 1), pixels = index(w * h);
        const x = ceil(w, 16), y = ceil(h, 16), tiles = x * y;
        if (id === '03') {
          grid(x, entry === 'ssim' ? ceil(h, 8) : y);
          if (entry !== 'ssim') fit(9, tiles * 64, layouts.Ray.total_bytes);
          if (entry !== 'backward') fit(8, pixels, 12);
          if (entry === 'ssim' || entry === 'loss') { fit(4, pixels); fit(10, pixels, 36); }
          else { fit(2, tiles, 8); fit(1, capacity, layouts.Projected.total_bytes); }
          if (entry === 'backward') fit(5, capacity, layouts.Gradient.total_bytes);
        } else {
          if (entry === 'structureRows') grid(ceil(w, 256), h);
          else grid(ceil(w, 8), ceil(h, 32));
          fit(6, pixels); fit(11, 1); fit(12, 1, layouts.StructureFilter.total_bytes);
          for (let b = 7; b <= 10; b++) fit(b, pixels, 16);
        }
      } else if (entry === 'prepareCoast') {
        grid(1); fit(15, 99, layouts.Coast.total_bytes);
      } else if (entry === 'budgetGrowth' || entry === 'publishGrowth') {
        grid(1); fit(6, 1, layouts.Growth.total_bytes);
        if (entry === 'publishGrowth') {
          fit(9, 7); index(capacity + 128);
          trace.growth = { frame: resource(0), population: resource(9), capacity };
        }
      } else {
        let n;
        if (indirect) {
          // publishGrowth writes a disabled [0,1,1] on an invalid population.
          // Observe the actual guard too, never recover n by rounding the grid.
          const growth = known(trace.growth, 'missing live dispatch producer');
          command(growth.population, 16); sameRange(resource(frame), growth.frame);
          n = index(observed('frameCount', resource(frame), 1, 23 * 4)[0]);
          const shadow = resource(frame).uniformWords[23];
          requireRange(capacity === growth.capacity && (shadow == null || shadow === n)
            && (growth.count == null || growth.count === n), 'live frame mismatch');
          index(n + 128);
        } else n = word(frame, 23, 1);
        requireRange(n <= capacity, 'frame count exceeds capacity');
        grid(ceil(n, 128));
        if (visit) {
          fit(1, capacity, layouts.Projected.total_bytes);
          fit(3, trace.bins.maxPairs, 8); fit(8, n, 8);
          if (batch) {
            known(batch.prefixes, 'missing tile allocation before emission');
            sameRange(resource(0), batch.frame); sameRange(resource(1), batch.projected);
            sameRange(resource(2), batch.cursors); sameRange(resource(3), batch.pairs); sameRange(resource(8), batch.scratch);
            requireRange(batch.next == null && n === batch.count && capacity === batch.capacity && tiles === batch.tiles
              && !!indirect === batch.indirect, 'tile count and emission disagree');
            batch.next = 0;
          } else {
            const bound = indirect ? capacity : n;
            trace.batch = { pass, submission, capacity, tiles, count: n, indirect: !!indirect,
              commands: bound > 1 ? levelsFor(bound) : 0, frame: resource(0), projected: resource(1),
              cursors: resource(2), pairs: resource(3), scratch: resource(8) };
          }
        } else {
          fit(1, capacity, layouts.Gaussian.total_bytes);
          if (id === '05') prefix(0, layouts.FilterCamera.total_bytes);
          else {
            if (indirect) {
              resource(2); resource(3); resource(13);
              if (entry === 'updateGaussians') {
                resource(4); resource(5); resource(14); resource(15);
                // gradientScale rounds both dimensions up before multiplying.
                const w = index(word(frame, 16, 1) + 1), h = index(word(frame, 17, 1) + 1);
                index(Math.floor(w / 2) * Math.floor(h / 2));
              }
            }
            const strides = { 2: 48, 3: 64, 4: 64, 5: 48, 7: 32, 8: 4, 13: 96, 14: 96 };
            for (const { binding: b } of groups[0]) {
              if (strides[b]) fit(b, capacity, strides[b]);
              if (b === 6) fit(b, 1, layouts.Growth.total_bytes);
              if (b === 15) fit(b, 99, layouts.Coast.total_bytes);
            }
            if (entry === 'scoreStructure') fit(10, index(word(0, 16, 1) * word(0, 17, 1)), 16);
          }
        }
        if (indirect) trace.growth.count = n;
      }
    } else return { status: 'unsupported', reason: 'no host launch model' };
  } catch (error) {
    if (!(error instanceof Missing || error instanceof RangeError)) throw error;
    result.status = error instanceof Missing ? 'incomplete' : 'invalid';
    result.reason = error.message;
  }
  return result;
}

function runGuard(dir, call, guard, shaderHash) {
  const spec = join(dir, `${call}.json`), out = join(dir, `${call}.receipt.json`);
  const text = JSON.stringify(guard, null, 2) + '\n';
  writeFileSync(spec, text);
  const child = spawnSync(process.env.KERNELVERIFY || 'kernelverify', ['webgpu-abi', '--spec', spec, '--out', out],
    { encoding: 'utf8', windowsHide: true, timeout: 60000 });
  if (child.error) return { call, status: 'error', reason: child.error.message };
  if (![0, 1].includes(child.status)) return { call, status: 'error', reason: child.stderr || child.signal || `exit ${child.status}` };
  let receipt;
  try {
    receipt = JSON.parse(readFileSync(out, 'utf8'));
  } catch (error) {
    return { call, status: 'error', reason: error.message };
  }
  if (receipt?.spec_sha256 !== sha256(text) || receipt.shader_sha256 !== shaderHash) {
    return { call, status: 'error', reason: 'guard receipt hash mismatch' };
  }
  return { call, status: classifyReceipt('guarded-capacity', receipt, child.status) };
}

function main(dir) {
  const raw = readFileSync(join(dir, 'capture.json'), 'utf8');
  const { calls, modules, pipelines, workload, errors = [] } = JSON.parse(raw);
  const expected = workload?.fixture === 'card' ? { ...contracts.shaders, ...contracts.syntheticShaders } : contracts.shaders;
  const hashes = new Map(), trace = {};
  for (const { file } of modules) {
    if (!Object.hasOwn(expected, file)) { errors.push(`Unrecognized module ${file}`); continue; }
    const text = readFileSync(join(dir, 'wgsl', file), 'utf8');
    const hash = sha256(text);
    if (hash !== expected[file] && sha256(text.replace(/\r\n?/g, '\n')) !== expected[file]) errors.push(`Shader drift: ${file}`);
    else {
      hashes.set(file, hash);
      // Generated by bins.ts; these differ between the card and dataset.
      if (file.startsWith('04-')) trace.bins = {
        levels: Number(/const LEVELS = (\d+)u;/.exec(text)?.[1]),
        maxPairs: Number(/const MAX_PAIRS = (\d+)u;/.exec(text)?.[1]),
      };
    }
  }
  const rows = new Map(), guards = [], counts = { checked: 0, unsupported: 0, incomplete: 0, invalid: 0 };
  const preview = new Map(), partials = new Map();
  let guardDir, projections = 0, draws = 0;
  for (const [i, call] of (calls ?? pipelines).entries()) {
    const pipeline = calls ? pipelines[call.pipeline] : call;
    if (!pipeline) { errors.push(`Unidentified pipeline at call ${i}`); continue; }
    if (!calls && !call.dispatch && !call.indirect) continue;
    if (pipeline.kind === 'Render') { draws++; continue; }
    const { entry, idx } = pipeline, file = modules[idx]?.file;
    const bindings = interfaces.get(`${file}:${entry}`);
    if (!hashes.has(file) || !bindings) {
      errors.push(`Unmatched launch ${i}: ${file}:${entry}`);
      continue;
    }
    const id = file.slice(0, 2);
    const result = checkLaunch(id, { ...call, entry }, trace);
    if (id === '07') {
      projections++;
      if (result.guard) {
        guardDir ??= mkdtempSync(join(dir, 'dispatch-'));
        guards.push(runGuard(guardDir, i, result.guard, hashes.get(file)));
      }
    }
    if (result.status === 'checked' && bindings.some(b => !call.groups[0].some(r => r.binding === b))) {
      Object.assign(result, { status: 'incomplete', reason: 'missing shader binding' });
    }
    // Only calls[] records queue order. A larger backing allocation can hide
    // both a stale preview prefix and stale partials in a reduction chain.
    if (calls && result.status === 'checked') {
      const binding = b => call.groups[0].find(r => r.binding === b);
      if (['01', '07', '19', '20'].includes(id) && call.groups[0].some(r => r.id == null)) {
        Object.assign(result, { status: 'incomplete', reason: 'missing resource identity' });
      } else if (id === '01') {
        preview.set(binding(2).id, { count: binding(0).bytes / layouts.Gaussian.total_bytes, sh: binding(3).id });
      } else if (id === '07') {
        const packed = preview.get(binding(1).id);
        if (packed && (packed.count !== result.guard.dispatch_guard.uniform.value || packed.sh !== binding(2).id)) {
          Object.assign(result, { status: 'invalid', reason: 'projection does not match published preview prefix' });
        }
      } else if (id === '19') {
        partials.set(binding(3).id, binding(3).bytes);
      } else if (id === '20') {
        const source = binding(0), output = binding(1);
        if (!partials.has(source.id)) Object.assign(result, { status: 'incomplete', reason: 'no observed partial producer' });
        else if (source.id === output.id || partials.get(source.id) !== source.bytes) {
          Object.assign(result, { status: 'invalid', reason: 'reduction input does not match produced prefix' });
        } else partials.set(output.id, output.bytes);
      }
    }
    const { status, reason } = result;
    counts[status]++;
    const key = `${id}:${entry}:${status}:${reason ?? ''}`;
    if (!rows.has(key)) rows.set(key, { id, entry, status, reason, first: i, count: 0 });
    rows.get(key).count++;
  }
  const proved = guards.filter(g => g.status === 'proved').length;
  const failed = errors.length || counts.invalid || guards.length !== proved;
  const partial = !calls || counts.unsupported || counts.incomplete || !counts.checked || projections !== guards.length;
  const status = failed ? 'failed' : partial ? 'partial' : 'checked';
  const report = {
    status, captureSha256: sha256(raw), source: calls ? 'submitted calls' : 'legacy pipeline samples (submission not established)',
    scope: 'Compute launches only. Checked means host arithmetic and capacity checks, not a shader proof.',
    assumptions: [
      'Observed: dispatch dimensions, effective binding ranges, texture sizes and known uniform words. Legacy word46 supplies only numGaussians.',
      'Modeled: host grids, strides and active prefixes; portable 65535-axis limit. Indirect-count radix uses maxCount, not a readback.',
      'Indirect checks use recorded GPU commands, live frame counts and per-pass tile spans. Offset encoding checks the observed counter and sorted active keys.',
      'Does not prove general storage contents, data-dependent indices, scatter destinations, sorting, growth, tile occupancy or numerical results.',
      'Native webgpu-abi proofs cover only direct SplatData accesses at binding 3 under the recorded numGaussians guard.',
    ],
    counts, drawsExcluded: draws, launches: [...rows.values()], errors,
    projection: { observed: projections, proved, directory: guardDir && basename(guardDir), guards },
  };
  writeFileSync(join(dir, 'dispatch.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(`dispatch ${status}: ${JSON.stringify(counts)}, projection guards ${proved}/${projections}`);
  process.exitCode = failed ? 1 : partial ? 2 : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 3) throw new Error('Usage: node scripts/kernelverify/dispatch.mjs <captureDir>');
  main(resolve(process.argv[2]));
}
