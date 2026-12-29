// WebGPU brute-force descriptor matcher — drop-in for core/features/bruteforce.js
// `matchDescriptors` (same `{ matches, count }` result). Supports:
//   • Exact integer DP4A (`dot4U8Packed`) matching for uint8 RootSIFT (dim <= 256)
//   • Optional subgroup-accelerated row reduction (`nn2TileDp4aSg`) when available
//   • F16-staged fallback (`matchF16.wgsl`) when !dp4a && shader-f16
//   • Portable FP32 fallback (`match.wgsl`) for float32 / unaligned / dim > 256
//   • Fused GPU ratio + mutual cross-check compaction & batched multi-pair dispatch
//
// Descriptor buffers are cached on the GPU per matching run, keyed by image uuid:
// exhaustive matching touches each image N−1 times, and re-uploading ~4 MB per side
// per pair would dominate a ~10 ms kernel. The cache is an LRU under a byte budget;
// a miss is reported back as `{ needs: [ids] }` so the caller resends — eviction can
// never corrupt a match. Subset-gate calls pass `id: null` and use throw-away buffers.
//
// Worker-only (touches navigator.gpu) — never import from core/*.

import { ensureDevice, lossDetailSoon } from './device.js'
import { GPU_UPLOAD_CHUNK_BYTES, writeBufferChunked } from './upload.js'
import shaderSrc from './match.wgsl?raw'
import dp4aShaderSrc from './matchDp4a.wgsl?raw'
import f16ShaderSrc from './matchF16.wgsl?raw'
import { S_SENTINEL, descriptorNorms, selectMatches } from '../../core/features/nnSelect.js'
import { descriptorsAsFloat } from '../../core/features/siftDescriptors.js'

// Kernel geometry — must agree with the constants in match.wgsl / matchDp4a.wgsl.
export const MATCH_GPU_GEOMETRY = Object.freeze({
  tileA: 64,
  tileB: 64,
  workgroup: '16×16',
  microTile: '4×4',
  kChunk: 16,
})
// Upper bound on multiply-adds per dispatch. A pair is split into row-block chunks
// so no single dispatch approaches the OS GPU watchdog (Windows TDR ≈ 2 s): 2³³
// MAC is ~9 GMAC — one 8.4k×8.4k×128 pair — i.e. ~0.1 s at a modest 200 GFLOP/s.
const MAC_PER_DISPATCH = 2 ** 33
const KCHUNK = 16
const RECORD = 16 // bytes per vec4<u32> top-2 or compact match record
const UNIFORM_STRIDE = 256 // minUniformBufferOffsetAlignment upper bound
const HEADER_STRIDE = 256 // minStorageBufferOffsetAlignment upper bound
const SCRATCH_POOL_SIZE = 8
const INV_U8_SCALE_SQ = 1 / (512 * 512) // 2^-18, exact in IEEE 754 float32 and float64
const SENT_I32 = 0x7fffffff
const MAX_DP4A_DIM = 256
const MAX_BATCH_PAIRS = 16
const MAX_COMPACT_MATCHES = 4096
const BATCH_SCRATCH_POOL_SIZE = 2
const COMPACT_HEADER_BYTES = 16
const COMPACT_MATCH_BYTES = MAX_COMPACT_MATCHES * RECORD // 65,536 B
const COMPACT_STAGING_BYTES = COMPACT_HEADER_BYTES + COMPACT_MATCH_BYTES // 65,552 B

// Subgroup-accelerated DP4A row reduction appended when `enable subgroups;` is valid
// and adapter reports subgroupMinSize >= 16. Column reduction stays in shared memory
// inside the uniform `P.doCols == 1u` branch, so zero barriers sit in non-uniform flow.
const DP4A_SG_ENTRY_WGSL = `
// Strictly disjoint binary-tree reduction across the 16 contiguous tx lanes
// (unlike butterfly ShuffleXor, ShuffleDown never merges a candidate with itself,
// preserving exact duplicate-value s2 ties in multiset top-2).
fn sgRowReduceInt(v: T2I, sgLane: u32) -> T2I {
  var r = v;
  let sub = sgLane & 15u;
  let b8 = subgroupShuffleDown(r.b, 8u);
  let s1_8 = subgroupShuffleDown(r.s1, 8u);
  let s2_8 = subgroupShuffleDown(r.s2, 8u);
  if (sub < 8u) { r = mergeInt(r, T2I(b8, s1_8, s2_8)); }
  let b4 = subgroupShuffleDown(r.b, 4u);
  let s1_4 = subgroupShuffleDown(r.s1, 4u);
  let s2_4 = subgroupShuffleDown(r.s2, 4u);
  if (sub < 4u) { r = mergeInt(r, T2I(b4, s1_4, s2_4)); }
  let b2 = subgroupShuffleDown(r.b, 2u);
  let s1_2 = subgroupShuffleDown(r.s1, 2u);
  let s2_2 = subgroupShuffleDown(r.s2, 2u);
  if (sub < 2u) { r = mergeInt(r, T2I(b2, s1_2, s2_2)); }
  let b1 = subgroupShuffleDown(r.b, 1u);
  let s1_1 = subgroupShuffleDown(r.s1, 1u);
  let s2_1 = subgroupShuffleDown(r.s2, 1u);
  if (sub == 0u) { r = mergeInt(r, T2I(b1, s1_1, s2_1)); }
  return r;
}

@compute @workgroup_size(256)
fn nn2TileDp4aSg(@builtin(local_invocation_id) lid: vec3<u32>,
                 @builtin(workgroup_id) wid: vec3<u32>,
                 @builtin(subgroup_invocation_id) sgLane: u32) {
  let t = lid.x;
  let tx = t & 15u;
  let ty = t >> 4u;
  let localBlock = wid.x;
  let rowBase = (P.rowBlock0 + localBlock) * TA;
  let dim4 = P.dim4;

  var run0 = T2I(NONE, SENT_I32, SENT_I32);
  var run1 = T2I(NONE, SENT_I32, SENT_I32);
  var run2 = T2I(NONE, SENT_I32, SENT_I32);
  var run3 = T2I(NONE, SENT_I32, SENT_I32);

  let lr = t / KV_VEC4;
  let lq = t % KV_VEC4;

  // Hoist normA loads into registers once across all B tiles.
  let row0 = rowBase + ty;
  var nA0: i32 = 0;
  var nA1: i32 = 0;
  var nA2: i32 = 0;
  var nA3: i32 = 0;
  if (P.doCols == 1u) {
    if (row0 < P.nA) { nA0 = i32(normA[row0]); }
    if (row0 + 16u < P.nA) { nA1 = i32(normA[row0 + 16u]); }
    if (row0 + 32u < P.nA) { nA2 = i32(normA[row0 + 32u]); }
    if (row0 + 48u < P.nA) { nA3 = i32(normA[row0 + 48u]); }
  }

  let nTilesB = (P.nB + TB - 1u) / TB;
  for (var tb = 0u; tb < nTilesB; tb++) {
    let colBase = tb * TB;
    var acc0 = vec4<u32>(0u);
    var acc1 = vec4<u32>(0u);
    var acc2 = vec4<u32>(0u);
    var acc3 = vec4<u32>(0u);

    for (var k0 = 0u; k0 < dim4; k0 += KV_U32) {
      let kBase = k0 + lq * 4u;
      let ar = rowBase + lr;
      var av = vec4<u32>(0u);
      if (ar < P.nA) {
        let rowOff = ar * dim4;
        if (kBase + 3u < dim4) {
          av = vec4<u32>(
            Au8[rowOff + kBase],
            Au8[rowOff + kBase + 1u],
            Au8[rowOff + kBase + 2u],
            Au8[rowOff + kBase + 3u],
          );
        } else {
          if (kBase < dim4) { av.x = Au8[rowOff + kBase]; }
          if (kBase + 1u < dim4) { av.y = Au8[rowOff + kBase + 1u]; }
          if (kBase + 2u < dim4) { av.z = Au8[rowOff + kBase + 2u]; }
        }
      }
      sh[t] = av;

      let bc = colBase + lr;
      var bv = vec4<u32>(0u);
      if (bc < P.nB) {
        let colOff = bc * dim4;
        if (kBase + 3u < dim4) {
          bv = vec4<u32>(
            Bu8[colOff + kBase],
            Bu8[colOff + kBase + 1u],
            Bu8[colOff + kBase + 2u],
            Bu8[colOff + kBase + 3u],
          );
        } else {
          if (kBase < dim4) { bv.x = Bu8[colOff + kBase]; }
          if (kBase + 1u < dim4) { bv.y = Bu8[colOff + kBase + 1u]; }
          if (kBase + 2u < dim4) { bv.z = Bu8[colOff + kBase + 2u]; }
        }
      }
      sh[256u + t] = bv;
      workgroupBarrier();

      for (var kk = 0u; kk < KV_VEC4; kk++) {
        let a0 = sh[ty * KV_VEC4 + kk];
        let a1 = sh[(ty + 16u) * KV_VEC4 + kk];
        let a2 = sh[(ty + 32u) * KV_VEC4 + kk];
        let a3 = sh[(ty + 48u) * KV_VEC4 + kk];
        let b0 = sh[256u + tx * KV_VEC4 + kk];
        let b1 = sh[256u + (tx + 16u) * KV_VEC4 + kk];
        let b2 = sh[256u + (tx + 32u) * KV_VEC4 + kk];
        let b3 = sh[256u + (tx + 48u) * KV_VEC4 + kk];
        acc0 += vec4<u32>(dot4x4(a0, b0), dot4x4(a0, b1), dot4x4(a0, b2), dot4x4(a0, b3));
        acc1 += vec4<u32>(dot4x4(a1, b0), dot4x4(a1, b1), dot4x4(a1, b2), dot4x4(a1, b3));
        acc2 += vec4<u32>(dot4x4(a2, b0), dot4x4(a2, b1), dot4x4(a2, b2), dot4x4(a2, b3));
        acc3 += vec4<u32>(dot4x4(a3, b0), dot4x4(a3, b1), dot4x4(a3, b2), dot4x4(a3, b3));
      }
      workgroupBarrier();
    }

    // Subgroup tree row reduce across 16 contiguous tx lanes (no shmem/barriers).
    let rt0 = sgRowReduceInt(rowTop2Int(acc0, colBase + tx), sgLane);
    let rt1 = sgRowReduceInt(rowTop2Int(acc1, colBase + tx), sgLane);
    let rt2 = sgRowReduceInt(rowTop2Int(acc2, colBase + tx), sgLane);
    let rt3 = sgRowReduceInt(rowTop2Int(acc3, colBase + tx), sgLane);
    if (tx == 0u) {
      run0 = mergeInt(run0, rt0);
      run1 = mergeInt(run1, rt1);
      run2 = mergeInt(run2, rt2);
      run3 = mergeInt(run3, rt3);
    }

    if (P.doCols == 1u) {
      sh[tx * 16u + ty] = packInt(colTop2IntCached(acc0.x, acc1.x, acc2.x, acc3.x, row0, nA0, nA1, nA2, nA3));
      sh[(tx + 16u) * 16u + ty] = packInt(colTop2IntCached(acc0.y, acc1.y, acc2.y, acc3.y, row0, nA0, nA1, nA2, nA3));
      sh[(tx + 32u) * 16u + ty] = packInt(colTop2IntCached(acc0.z, acc1.z, acc2.z, acc3.z, row0, nA0, nA1, nA2, nA3));
      sh[(tx + 48u) * 16u + ty] = packInt(colTop2IntCached(acc0.w, acc1.w, acc2.w, acc3.w, row0, nA0, nA1, nA2, nA3));
      workgroupBarrier();
      if (t < TB) {
        var cr = T2I(NONE, SENT_I32, SENT_I32);
        for (var k = 0u; k < 16u; k++) { cr = mergeInt(cr, unpackInt(sh[t * 16u + k])); }
        let col = colBase + t;
        if (col < P.nB) { colPart[localBlock * P.nB + col] = packInt(cr); }
      }
      workgroupBarrier();
    }
  }

  if (tx == 0u) {
    if (row0 < P.nA) { rowOut[row0] = packInt(run0); }
    if (row0 + 16u < P.nA) { rowOut[row0 + 16u] = packInt(run1); }
    if (row0 + 32u < P.nA) { rowOut[row0 + 32u] = packInt(run2); }
    if (row0 + 48u < P.nA) { rowOut[row0 + 48u] = packInt(run3); }
  }
}
`

const pipelineCache = new WeakMap()

async function compilePipelines(state) {
  const { device } = state
  const cached = pipelineCache.get(device)
  if (cached) return { pipes: cached, err: null }

  device.pushErrorScope('validation')
  const module = device.createShaderModule({ code: shaderSrc })
  const pipes = {
    nn2: device.createComputePipeline({ layout: 'auto', compute: { module, entryPoint: 'nn2Tile' } }),
    nn2U8: device.createComputePipeline({ layout: 'auto', compute: { module, entryPoint: 'nn2TileU8' } }),
    unpackU8: device.createComputePipeline({ layout: 'auto', compute: { module, entryPoint: 'unpackU8A' } }),
    reduce: device.createComputePipeline({ layout: 'auto', compute: { module, entryPoint: 'colReduce' } }),
    selectF32: device.createComputePipeline({
      layout: 'auto',
      compute: { module, entryPoint: 'selectMutualMatchesF32' },
    }),
    computeNormsU8: null,
    dp4a: null,
    dp4aSg: null,
    reduceInt: null,
    selectInt: null,
    nn2F16: null,
  }
  const baseErr = await device.popErrorScope()
  if (baseErr) return { pipes: null, err: baseErr.message }

  if (state.hasDp4a) {
    device.pushErrorScope('validation')
    try {
      const dp4aMod = device.createShaderModule({ code: dp4aShaderSrc })
      const computeNormsU8 = device.createComputePipeline({
        layout: 'auto',
        compute: { module: dp4aMod, entryPoint: 'computeNormsU8' },
      })
      const dp4a = device.createComputePipeline({
        layout: 'auto',
        compute: { module: dp4aMod, entryPoint: 'nn2TileDp4a' },
      })
      const reduceInt = device.createComputePipeline({
        layout: 'auto',
        compute: { module: dp4aMod, entryPoint: 'colReduceInt' },
      })
      const selectInt = device.createComputePipeline({
        layout: 'auto',
        compute: { module: dp4aMod, entryPoint: 'selectMutualMatches' },
      })
      const dp4aErr = await device.popErrorScope()
      if (dp4aErr) {
        console.warn?.('DP4A shader validation failed; falling back to F16/FP32', dp4aErr.message)
      } else {
        pipes.computeNormsU8 = computeNormsU8
        pipes.dp4a = dp4a
        pipes.reduceInt = reduceInt
        pipes.selectInt = selectInt
      }
    } catch (e) {
      await device.popErrorScope().catch(() => {})
      console.warn?.('DP4A pipeline creation failed; falling back to F16/FP32', e)
    }
  }

  const sgMin = state.info?.subgroupMinSize ?? state.limits?.minSubgroupSize ?? 0
  if (pipes.dp4a && state.hasSubgroups && typeof sgMin === 'number' && sgMin >= 16) {
    device.pushErrorScope('validation')
    try {
      const sgSrc = `enable subgroups;\n${dp4aShaderSrc}\n${DP4A_SG_ENTRY_WGSL}`
      const sgMod = device.createShaderModule({ code: sgSrc })
      const dp4aSg = device.createComputePipeline({
        layout: 'auto',
        compute: { module: sgMod, entryPoint: 'nn2TileDp4aSg' },
      })
      const sgErr = await device.popErrorScope()
      if (sgErr) {
        console.warn?.('Subgroup DP4A pipeline failed; using portable DP4A', sgErr.message)
      } else {
        pipes.dp4aSg = dp4aSg
      }
    } catch (e) {
      await device.popErrorScope().catch(() => {})
      console.warn?.('Subgroup DP4A pipeline creation failed; using portable DP4A', e)
    }
  }

  if (!pipes.dp4a && state.hasF16) {
    device.pushErrorScope('validation')
    try {
      const f16Mod = device.createShaderModule({ code: f16ShaderSrc })
      const nn2F16 = device.createComputePipeline({
        layout: 'auto',
        compute: { module: f16Mod, entryPoint: 'nn2TileF16' },
      })
      const f16Err = await device.popErrorScope()
      if (f16Err) {
        console.warn?.('F16 shader validation failed; falling back to FP32', f16Err.message)
      } else {
        pipes.nn2F16 = nn2F16
      }
    } catch (e) {
      await device.popErrorScope().catch(() => {})
      console.warn?.('F16 pipeline creation failed; falling back to FP32', e)
    }
  }

  pipelineCache.set(device, pipes)
  return { pipes, err: null }
}

function createScratchPool() {
  const slots = Array.from({ length: SCRATCH_POOL_SIZE }, () => ({
    rowOut: null,
    rowCap: 0,
    colPart: null,
    partCap: 0,
    colOut: null,
    colCap: 0,
    readBuf: null,
    readCap: 0,
    paramBuf: null,
    paramCap: 0,
    dead: false,
  }))
  return { slots, free: [...slots], waiters: [] }
}

function destroySlotBuffers(slot) {
  if (slot.rowOut) slot.rowOut.destroy()
  if (slot.colPart) slot.colPart.destroy()
  if (slot.colOut) slot.colOut.destroy()
  if (slot.readBuf) slot.readBuf.destroy()
  if (slot.paramBuf) slot.paramBuf.destroy()
  slot.rowOut = null
  slot.rowCap = 0
  slot.colPart = null
  slot.partCap = 0
  slot.colOut = null
  slot.colCap = 0
  slot.readBuf = null
  slot.readCap = 0
  slot.paramBuf = null
  slot.paramCap = 0
}

function createBatchScratch() {
  return {
    rowOut: null,
    rowCap: 0,
    colPart: null,
    partCap: 0,
    colOut: null,
    colCap: 0,
    paramBuf: null,
    paramCap: 0,
    selectParamBuf: null,
    selectParamCap: 0,
    headerBuf: null,
    headerCap: 0,
    compactBuf: null,
    compactCap: 0,
    stagingBuf: null,
    stagingCap: 0,
  }
}

function destroyBatchScratch(bs) {
  if (!bs) return
  if (bs.rowOut) bs.rowOut.destroy()
  if (bs.colPart) bs.colPart.destroy()
  if (bs.colOut) bs.colOut.destroy()
  if (bs.paramBuf) bs.paramBuf.destroy()
  if (bs.selectParamBuf) bs.selectParamBuf.destroy()
  if (bs.headerBuf) bs.headerBuf.destroy()
  if (bs.compactBuf) bs.compactBuf.destroy()
  if (bs.stagingBuf) bs.stagingBuf.destroy()
  bs.rowOut = null
  bs.rowCap = 0
  bs.colPart = null
  bs.partCap = 0
  bs.colOut = null
  bs.colCap = 0
  bs.paramBuf = null
  bs.paramCap = 0
  bs.selectParamBuf = null
  bs.selectParamCap = 0
  bs.headerBuf = null
  bs.headerCap = 0
  bs.compactBuf = null
  bs.compactCap = 0
  bs.stagingBuf = null
  bs.stagingCap = 0
}

function createBatchScratchPool() {
  const slots = Array.from({ length: BATCH_SCRATCH_POOL_SIZE }, () => createBatchScratch())
  return { slots, free: [...slots], waiters: [] }
}

function acquireBatchScratch(r) {
  const pool = r.batchScratchPool
  if (pool.free.length > 0) return pool.free.pop()
  return new Promise((resolve) => pool.waiters.push(resolve))
}

function releaseBatchScratch(r, bs) {
  if (!bs || !r.batchScratchPool) return
  const pool = r.batchScratchPool
  if (pool.waiters.length > 0) {
    pool.waiters.shift()(bs)
  } else {
    pool.free.push(bs)
  }
}

function acquireScratchSlot(r) {
  const pool = r.scratchPool
  if (pool.free.length > 0) return pool.free.pop()
  return new Promise((resolve) => pool.waiters.push(resolve))
}

function releaseScratchSlot(r, slot) {
  if (slot.dead) {
    destroySlotBuffers(slot)
    slot.dead = false
  }
  const pool = r.scratchPool
  if (pool.waiters.length > 0) {
    pool.waiters.shift()(slot)
  } else {
    pool.free.push(slot)
  }
}

function canUploadAsPackedU8(stored, dim) {
  return stored instanceof Uint8Array && (stored.byteLength & 3) === 0 && (dim & 3) === 0
}

// Exact squared descriptor norms directly from packed uint8 RootSIFT (÷ 512):
// sum(b*b) <= 2^24 for dim=256 (and far smaller for SIFT), so sum * 2^-18 is bit-exact.
function descriptorNormsU8(descU8, dim) {
  const n = Math.floor(descU8.length / dim)
  const out = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    let s = 0
    const o = i * dim
    for (let k = 0; k < dim; k++) {
      const b = descU8[o + k]
      s += b * b
    }
    out[i] = s * INV_U8_SCALE_SQ
  }
  return out
}

// ── Per-run state (one run at a time per worker) ────────────────────────────

let run = null

function freshStats() {
  return { calls: 0, uploads: 0, uploadBytes: 0, hits: 0, misses: 0, evictions: 0, peakBytes: 0, gpuMs: 0, selectMs: 0 }
}

function adapterLabel(state) {
  const info = state.info ?? {}
  const id = [...new Set([info.vendor, info.architecture || info.description].filter(Boolean))].join(' ')
  return `${id || 'unknown adapter'}${state.isFallback ? ' [software adapter]' : ''}`
}

/**
 * Start a run: acquire the device, compile the pipelines (so a shader error
 * surfaces here, before any pair depends on it) and reset the cache.
 * @returns {Promise<{ok:true, adapter, budgetBytes, geometry, macPerDispatch, capabilities, limits} | {ok:false, reason}>}
 */
export async function beginGpuMatchRun({ runId, cacheBudgetBytes }) {
  const state = await ensureDevice()
  if (!state) return { ok: false, reason: 'no WebGPU adapter' }
  const { device } = state
  const { pipes, err } = await compilePipelines(state)
  if (err || !pipes) return { ok: false, reason: `shader/pipeline: ${err}` }
  if (run) releaseEntries(run)
  const lim = device.limits
  const budgetBytes = Math.max(16 * 2 ** 20, Math.min(cacheBudgetBytes, lim.maxBufferSize ?? Infinity))
  run = {
    runId,
    device,
    state,
    pipes,
    entries: new Map(),
    bytes: 0,
    budgetBytes,
    stats: freshStats(),
    seq: 0,
    settledSeq: 0,
    stagedBytes: 0,
    gate: null,
    scratchPool: createScratchPool(),
    batchScratchPool: createBatchScratchPool(),
    normParamBuf: null,
  }
  return {
    ok: true,
    adapter: adapterLabel(state),
    budgetBytes,
    geometry: MATCH_GPU_GEOMETRY,
    macPerDispatch: MAC_PER_DISPATCH,
    capabilities: {
      dp4a: Boolean(pipes.dp4a),
      subgroups: Boolean(pipes.dp4aSg),
      f16: Boolean(pipes.nn2F16),
    },
    limits: {
      maxStorageBufferBindingSize: lim.maxStorageBufferBindingSize,
      maxComputeWorkgroupStorageSize: lim.maxComputeWorkgroupStorageSize,
    },
  }
}

/** Return the currently active WebGPU device for this match run (or null). */
export function getActiveMatchDevice() {
  return run?.device ?? null
}

/**
 * Read-only lookup for a resident GPU descriptor buffer in the active match run.
 * Returns `{ descBuf, n, isU8, dim }` for a live, non-evicted entry, else `null`.
 * Does NOT transfer ownership or alter LRU order.
 */
export function getCachedGpuDescriptorEntry({ runId, id }) {
  const r = run
  if (!r || r.runId !== runId || id == null) return null
  const e = r.entries.get(id)
  if (!e || e.evicted || e.destroyed || !e.buf) return null
  return { descBuf: e.buf, n: e.n, isU8: Boolean(e.isU8), dim: e.dim }
}

/** End a run: free every cached buffer, return the run's counters. */
export function endGpuMatchRun({ runId }) {
  if (!run || run.runId !== runId) return null
  const stats = { ...run.stats, cachedAtEnd: run.entries.size }
  releaseEntries(run)
  run = null
  return stats
}

function releaseEntries(r) {
  for (const e of r.entries.values()) {
    e.evicted = true
    destroyEntryIfUnused(e)
  }
  r.entries.clear()
  r.bytes = 0
  if (r.scratchPool) {
    for (const slot of r.scratchPool.slots) destroySlotBuffers(slot)
    r.scratchPool.free.length = 0
    while (r.scratchPool.waiters.length > 0) r.scratchPool.waiters.shift()(null)
  }
  if (r.batchScratchPool) {
    for (const bs of r.batchScratchPool.slots) destroyBatchScratch(bs)
    r.batchScratchPool.free.length = 0
    while (r.batchScratchPool.waiters.length > 0) r.batchScratchPool.waiters.shift()(null)
  }
  if (r.normParamBuf) {
    r.normParamBuf.destroy()
    r.normParamBuf = null
  }
}

function destroyEntry(e) {
  if (e.destroyed) return
  e.destroyed = true
  e.buf.destroy()
  e.normBuf.destroy()
}

function retainEntry(e) {
  if (e) e.refs++
}

function releaseEntryRef(e) {
  if (!e) return
  e.refs--
  if (e.refs <= 0 && (e.evicted || e.ephemeral)) destroyEntry(e)
}

function destroyEntryIfUnused(e) {
  if (e.refs <= 0) destroyEntry(e)
}

// Stored uint8 RootSIFT (4-byte aligned) is uploaded directly as packed u32 words
// (quarter the VRAM & staging traffic). When DP4A is active and dim <= 256, squared
// norms are computed directly on the GPU via `computeNormsU8` (zero CPU loop).
// Float32 or unaligned inputs stay float32.
function createEntry(r, stored, dim, allocErrs, { ephemeral = false } = {}) {
  const { device, pipes } = r
  const isU8 = canUploadAsPackedU8(stored, dim)
  const normIsU32 = Boolean(isU8 && pipes.dp4a && pipes.computeNormsU8 && dim <= MAX_DP4A_DIM)
  const n = Math.floor(stored.length / dim)
  const descLen = n * dim
  const descBytes = Math.max(RECORD, isU8 ? descLen : descLen * 4)
  const normBytes = Math.max(RECORD, n * 4)
  const S = GPUBufferUsage

  device.pushErrorScope('out-of-memory')
  device.pushErrorScope('validation')
  let buf
  let normBuf
  let normParamBuf = null
  try {
    buf = device.createBuffer({ size: descBytes, usage: S.STORAGE | S.COPY_DST })
    normBuf = device.createBuffer({
      size: normBytes,
      usage: S.STORAGE | S.COPY_DST | (normIsU32 ? S.COPY_SRC : 0),
    })
    if (normIsU32 && n > 0) {
      normParamBuf = device.createBuffer({ size: 32, usage: S.UNIFORM | S.COPY_DST })
    }
  } finally {
    const valP = device.popErrorScope()
    const oomP = device.popErrorScope()
    if (allocErrs) allocErrs.push(valP, oomP)
  }

  let norms = null
  if (isU8) {
    if (n) {
      const payload = stored.subarray(0, descLen)
      r.seq += writeBufferChunked(device, buf, payload)
      r.stagedBytes += payload.byteLength
    }
    if (normIsU32) {
      if (n > 0) {
        if (!r.normParamBuf) {
          r.normParamBuf = device.createBuffer({ size: 32, usage: S.UNIFORM | S.COPY_DST })
        }
        const dim4 = dim / 4
        const up = new Uint32Array([n, 0, dim4, 0, 0, 0, 0, 0])
        device.queue.writeBuffer(r.normParamBuf, 0, up)
        r.stagedBytes += up.byteLength
        const bgNorm = device.createBindGroup({
          layout: pipes.computeNormsU8.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: { buffer: r.normParamBuf, offset: 0, size: 32 } },
            { binding: 1, resource: { buffer: buf } },
            { binding: 7, resource: { buffer: normBuf } },
          ],
        })
        const enc = device.createCommandEncoder()
        const pass = enc.beginComputePass()
        pass.setPipeline(pipes.computeNormsU8)
        pass.setBindGroup(0, bgNorm)
        pass.dispatchWorkgroups(Math.ceil(n / 64))
        pass.end()
        device.queue.submit([enc.finish()])
        r.seq++
      }
      if (normParamBuf) {
        normParamBuf.destroy()
        normParamBuf = null
      }
    } else {
      norms = descriptorNormsU8(stored, dim)
      if (n) {
        r.seq += writeBufferChunked(device, normBuf, norms)
        r.stagedBytes += norms.byteLength
      }
    }
  } else {
    const desc = descriptorsAsFloat(stored)
    if (n) {
      const payload = desc.subarray(0, descLen)
      r.seq += writeBufferChunked(device, buf, payload)
      r.stagedBytes += payload.byteLength
    }
    norms = descriptorNorms(desc, dim)
    if (n) {
      r.seq += writeBufferChunked(device, normBuf, norms)
      r.stagedBytes += norms.byteLength
    }
  }

  return {
    buf,
    normBuf,
    norms,
    n,
    dim,
    isU8,
    normIsU32,
    bytes: descBytes + normBytes,
    refs: 0,
    evicted: false,
    ephemeral,
    destroyed: false,
  }
}

function isCached(r, id, dim) {
  return id != null && r.entries.get(id)?.dim === dim
}

function willMiss(r, id, desc, dim) {
  return !isCached(r, id, dim) && !desc
}

function estimateSideUploadBytes(r, id, desc, dim) {
  if (isCached(r, id, dim) || !desc) return 0
  const n = Math.floor(desc.length / dim)
  const isU8 = canUploadAsPackedU8(desc, dim)
  if (!isU8) return n * (dim + 1) * 4
  const normIsU32 = Boolean(r.pipes.dp4a && r.pipes.computeNormsU8 && dim <= MAX_DP4A_DIM)
  return normIsU32 ? n * dim + 32 : n * (dim + 4)
}

function neededUploadBytes(r, idA, descA, idB, descB, dim) {
  let bytes = estimateSideUploadBytes(r, idA, descA, dim)
  if (!(idA != null && idB === idA && descA)) {
    bytes += estimateSideUploadBytes(r, idB, descB, dim)
  }
  return bytes
}

async function waitForStagingGate(r, getNeeded) {
  const { device } = r
  let needed = getNeeded()
  while (r.gate || (needed > 0 && needed + r.stagedBytes > GPU_UPLOAD_CHUNK_BYTES)) {
    if (r.gate) {
      await r.gate
      if (run !== r) throw new Error('GPU match run ended (call beginGpuMatchRun)')
      needed = getNeeded()
      continue
    }
    let releaseGate
    r.gate = new Promise((res) => (releaseGate = res))
    try {
      if (r.seq > r.settledSeq || r.stagedBytes > 0) {
        const targetSeq = r.seq
        await device.queue.onSubmittedWorkDone().catch(() => {})
        if (targetSeq > r.settledSeq) r.settledSeq = targetSeq
        if (r.settledSeq === r.seq) r.stagedBytes = 0
      }
    } finally {
      r.gate = null
      releaseGate()
    }
    if (run !== r) throw new Error('GPU match run ended (call beginGpuMatchRun)')
    break
  }
}

// Resolve one side to a GPU entry: cached (LRU touch), uploaded now (cached when it
// has an id), or a miss the caller must resend. Synchronous.
function resolveSide(r, id, desc, dim, keep, allocErrs) {
  if (id != null && r.entries.has(id)) {
    const e = r.entries.get(id)
    if (e.dim === dim) {
      r.entries.delete(id)
      r.entries.set(id, e) // LRU touch
      r.stats.hits++
      return { entry: e, ephemeral: false }
    }
    r.entries.delete(id)
    r.bytes -= e.bytes
    e.evicted = true
    destroyEntryIfUnused(e) // re-detected at another width
  }
  if (!desc) {
    r.stats.misses++
    return { miss: true }
  }
  const ephemeral = id == null
  const e = createEntry(r, desc, dim, allocErrs, { ephemeral })
  r.stats.uploads++
  r.stats.uploadBytes += e.bytes
  if (ephemeral) return { entry: e, ephemeral: true }
  // Evict least-recently-used entries (never anything protected in `keep`).
  for (const [oid, oe] of r.entries) {
    if (r.bytes + e.bytes <= r.budgetBytes) break
    if (keep.has(oid)) continue
    r.entries.delete(oid)
    r.bytes -= oe.bytes
    oe.evicted = true
    destroyEntryIfUnused(oe)
    r.stats.evictions++
  }
  r.entries.set(id, e)
  r.bytes += e.bytes
  r.stats.peakBytes = Math.max(r.stats.peakBytes, r.bytes)
  return { entry: e, ephemeral: false }
}

function evict(r, id) {
  const e = id != null ? r.entries.get(id) : null
  if (!e) return
  r.entries.delete(id)
  r.bytes -= e.bytes
  e.evicted = true
  destroyEntryIfUnused(e)
}

function assertDimAndLimits(r, dim, descs) {
  if (!(dim > 0) || dim % KCHUNK !== 0) {
    throw new Error(`descriptor width ${dim} is not a multiple of ${KCHUNK} — GPU kernel needs it`)
  }
  const lim = r.device.limits
  const bindCap = Math.min(lim.maxStorageBufferBindingSize ?? Infinity, lim.maxBufferSize ?? Infinity)
  for (const d of descs) {
    if (!d) continue
    const bpe = canUploadAsPackedU8(d, dim) ? 1 : 4
    const sz = Math.floor(d.length / dim) * dim * bpe
    if (sz > bindCap) {
      throw new Error(
        `descriptor buffer ${Math.round(sz / 2 ** 20)} MB exceeds GPU binding limit ` +
          `${Math.round(bindCap / 2 ** 20)} MB`,
      )
    }
  }
  return bindCap
}

// Rare mixed-mode helper: when one side was uploaded with u32 norms for DP4A and the
// other side is float32, read back the u32 norms and upload a transient f32 buffer.
async function buildTransientF32NormBuf(device, entry) {
  const n = entry.n
  const normBytes = Math.max(RECORD, n * 4)
  const S = GPUBufferUsage
  const outBuf = device.createBuffer({ size: normBytes, usage: S.STORAGE | S.COPY_DST })
  if (n === 0) return outBuf
  if (entry.norms) {
    device.queue.writeBuffer(outBuf, 0, entry.norms)
    return outBuf
  }
  const readBytes = n * 4
  const rb = device.createBuffer({ size: readBytes, usage: S.COPY_DST | S.MAP_READ })
  const enc = device.createCommandEncoder()
  enc.copyBufferToBuffer(entry.normBuf, 0, rb, 0, readBytes)
  const cmd = enc.finish()
  device.queue.submit([cmd])
  try {
    await rb.mapAsync(GPUMapMode.READ, 0, readBytes)
    const u = new Uint32Array(rb.getMappedRange(0, readBytes))
    const f32 = new Float32Array(n)
    for (let i = 0; i < n; i++) f32[i] = u[i] * INV_U8_SCALE_SQ
    entry.norms = f32
    device.queue.writeBuffer(outBuf, 0, f32)
  } finally {
    rb.unmap()
    rb.destroy()
  }
  return outBuf
}

/**
 * Pre-upload one descriptor set into the LRU cache (computing exact integer norms on
 * GPU when DP4A is active and dim <= 256).
 * @returns {Promise<{ok:true, n, dim, bytes, isU8, cached:true} | {ok:false, reason}>}
 */
export async function uploadGpuDescriptors({ runId, id, desc, dim }) {
  const r = run
  if (!r || r.runId !== runId) throw new Error('GPU match run not started (call beginGpuMatchRun)')
  if (id == null) return { ok: false, reason: 'missing cache id' }
  assertDimAndLimits(r, dim, [desc])

  if (isCached(r, id, dim)) {
    const e = r.entries.get(id)
    r.entries.delete(id)
    r.entries.set(id, e)
    r.stats.hits++
    return { ok: true, n: e.n, dim, bytes: e.bytes, isU8: e.isU8, cached: true }
  }
  if (!desc) return { ok: false, reason: 'missing descriptors' }

  await waitForStagingGate(r, () => estimateSideUploadBytes(r, id, desc, dim))
  if (isCached(r, id, dim)) {
    const e = r.entries.get(id)
    r.entries.delete(id)
    r.entries.set(id, e)
    r.stats.hits++
    return { ok: true, n: e.n, dim, bytes: e.bytes, isU8: e.isU8, cached: true }
  }

  const allocErrs = []
  const keep = new Set([id])
  const side = resolveSide(r, id, desc, dim, keep, allocErrs)
  if (allocErrs.length > 0) {
    const errs = await Promise.all(allocErrs)
    const firstErr = errs.find(Boolean)
    if (firstErr) {
      evict(r, id)
      throw new Error(`GPU descriptor upload failed: ${firstErr.message ?? firstErr}${await lossDetailSoon()}`)
    }
  }
  const e = side.entry
  return { ok: true, n: e.n, dim, bytes: e.bytes, isU8: e.isU8, cached: true }
}

/**
 * Zero-copy handoff: take ownership of an already-resident packed uint8 RootSIFT
 * `GPUBuffer` (e.g. produced directly by GPU SIFT), compute its exact integer norms
 * on the GPU, and insert it straight into the matcher LRU cache with zero CPU copy.
 */
export async function registerGpuDescriptorsDirect({ runId, id, descU32Buf, n, dim }) {
  const r = run
  if (!r || r.runId !== runId) throw new Error('GPU match run not started (call beginGpuMatchRun)')
  if (id == null || !descU32Buf) return { ok: false, reason: 'missing cache id or buffer' }
  const { device, pipes } = r
  const normIsU32 = Boolean(pipes.dp4a && pipes.computeNormsU8 && dim <= MAX_DP4A_DIM)
  if (!normIsU32) return { ok: false, reason: 'DP4A norm kernel unavailable' }

  const safeN = Math.max(0, Math.floor(n))
  const descBytes = Math.max(RECORD, safeN * dim)
  const normBytes = Math.max(RECORD, safeN * 4)
  const S = GPUBufferUsage
  const normBuf = device.createBuffer({
    size: normBytes,
    usage: S.STORAGE | S.COPY_DST | S.COPY_SRC,
  })
  if (safeN > 0) {
    if (!r.normParamBuf) {
      r.normParamBuf = device.createBuffer({ size: 32, usage: S.UNIFORM | S.COPY_DST })
    }
    const dim4 = dim / 4
    device.queue.writeBuffer(r.normParamBuf, 0, new Uint32Array([safeN, 0, dim4, 0, 0, 0, 0, 0]))
    const bgNorm = device.createBindGroup({
      layout: pipes.computeNormsU8.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: r.normParamBuf, offset: 0, size: 32 } },
        { binding: 1, resource: { buffer: descU32Buf } },
        { binding: 7, resource: { buffer: normBuf } },
      ],
    })
    const enc = device.createCommandEncoder()
    const pass = enc.beginComputePass()
    pass.setPipeline(pipes.computeNormsU8)
    pass.setBindGroup(0, bgNorm)
    pass.dispatchWorkgroups(Math.ceil(safeN / 64))
    pass.end()
    device.queue.submit([enc.finish()])
    r.seq++
  }

  const entry = {
    buf: descU32Buf,
    normBuf,
    norms: null,
    n: safeN,
    dim,
    isU8: true,
    normIsU32: true,
    bytes: descBytes + normBytes,
    refs: 0,
    evicted: false,
    ephemeral: false,
    destroyed: false,
  }
  const prev = r.entries.get(id)
  if (prev) {
    r.entries.delete(id)
    r.bytes -= prev.bytes
    prev.evicted = true
    destroyEntryIfUnused(prev)
  }
  for (const [oid, oe] of r.entries) {
    if (r.bytes + entry.bytes <= r.budgetBytes) break
    r.entries.delete(oid)
    r.bytes -= oe.bytes
    oe.evicted = true
    destroyEntryIfUnused(oe)
    r.stats.evictions++
  }
  r.entries.set(id, entry)
  r.bytes += entry.bytes
  r.stats.uploads++
  r.stats.uploadBytes += entry.bytes
  r.stats.peakBytes = Math.max(r.stats.peakBytes, r.bytes)
  return { ok: true, n: safeN, dim, bytes: entry.bytes, isU8: true, cached: true }
}

function chooseMode(pipes, A, B, dim) {
  const useDp4a = Boolean(pipes.dp4a && A.isU8 && B.isU8 && A.normIsU32 && B.normIsU32 && dim <= MAX_DP4A_DIM)
  const useF16 = Boolean(!useDp4a && pipes.nn2F16 && A.isU8 && B.isU8)
  const useU8F32 = Boolean(!useDp4a && !useF16 && A.isU8 && B.isU8)
  const mixedMode = A.isU8 !== B.isU8
  return { useDp4a, useF16, useU8F32, mixedMode }
}

function writeChunkParams(view, offset, nA, nB, dim4, rowBlock0, nBlocks, doCols, firstChunk) {
  view.setUint32(offset + 0, nA, true)
  view.setUint32(offset + 4, nB, true)
  view.setUint32(offset + 8, dim4, true)
  view.setUint32(offset + 12, rowBlock0, true)
  view.setUint32(offset + 16, nBlocks, true)
  view.setUint32(offset + 20, doCols ? 1 : 0, true)
  view.setUint32(offset + 24, firstChunk ? 1 : 0, true)
  view.setUint32(offset + 28, 0, true)
}

function writeSelectParams(view, offset, nA, nB, doCols, ratioThreshold) {
  const ratioSq = Math.fround(Math.fround(ratioThreshold) * Math.fround(ratioThreshold))
  view.setUint32(offset + 0, nA, true)
  view.setUint32(offset + 4, nB, true)
  view.setUint32(offset + 8, doCols ? 1 : 0, true)
  view.setUint32(offset + 12, MAX_COMPACT_MATCHES, true)
  view.setFloat32(offset + 16, ratioSq, true)
  view.setFloat32(offset + 20, INV_U8_SCALE_SQ, true)
  view.setUint32(offset + 24, 0, true)
  view.setUint32(offset + 28, 0, true)
}

// Internal helper: full rowOut/colOut readback + JS `selectMatches` for one resolved
// pair (used by `matchDescriptorsGpu` and by `matchDescriptorBatchGpu` overflow fallback).
async function runFullReadbackMatch(r, A, B, idA, idB, dim, ratioThreshold, crossCheck, allocErrs = [], cleanupRef = null) {
  const { device, pipes } = r
  const lim = device.limits
  const bindCap = Math.min(lim.maxStorageBufferBindingSize ?? Infinity, lim.maxBufferSize ?? Infinity)
  const nA = A.n
  const nB = B.n
  if (!nA || !nB) {
    if (cleanupRef) cleanupRef()
    if (allocErrs.length > 0) {
      const errs = await Promise.all(allocErrs)
      const firstErr = errs.find(Boolean)
      if (firstErr) {
        evict(r, idA)
        evict(r, idB)
        throw new Error(`GPU buffer allocation failed: ${firstErr.message ?? firstErr}${await lossDetailSoon()}`)
      }
    }
    return { matches: [], count: 0, nA, nB, gpuMs: 0, selectMs: 0, chunks: 0 }
  }

  let slot = acquireScratchSlot(r)
  if (slot && typeof slot.then === 'function') {
    slot = await slot
    if (!slot || run !== r) {
      if (cleanupRef) cleanupRef()
      throw new Error('GPU match run ended (call beginGpuMatchRun)')
    }
  }

  const doCols = !!crossCheck
  const dim4 = dim / 4
  const totalBlocks = Math.ceil(nA / 64)
  const macPerBlock = 64 * nB * dim
  let blocksPerChunk = Math.max(
    1,
    Math.min(totalBlocks, Math.floor(MAC_PER_DISPATCH / macPerBlock), lim.maxComputeWorkgroupsPerDimension ?? 65535),
  )
  if (doCols) blocksPerChunk = Math.max(1, Math.min(blocksPerChunk, Math.floor(bindCap / (nB * RECORD))))
  const nChunks = Math.ceil(totalBlocks / blocksPerChunk)

  const { useDp4a, useF16, useU8F32, mixedMode } = chooseMode(pipes, A, B, dim)
  const rowBytes = nA * RECORD
  const colBytes = doCols ? nB * RECORD : RECORD
  const partBytes = doCols ? blocksPerChunk * nB * RECORD : RECORD
  if (rowBytes > bindCap || partBytes > bindCap) {
    if (cleanupRef) cleanupRef()
    releaseScratchSlot(r, slot)
    throw new Error(`top-2 buffers exceed GPU binding limit (${nA}×${nB} kp)`)
  }

  const needNormA = useDp4a && !A.norms
  const needNormB = useDp4a && doCols && !B.norms
  const readOffCol = rowBytes
  const colReadBytes = doCols ? colBytes : 0
  const readOffNormA = readOffCol + colReadBytes
  const normAReadBytes = needNormA ? nA * 4 : 0
  const readOffNormB = readOffNormA + normAReadBytes
  const normBReadBytes = needNormB ? nB * 4 : 0
  const readBytes = readOffNormB + normBReadBytes
  const paramBytes = nChunks * UNIFORM_STRIDE

  const transientBufs = []
  let normBufA = A.normBuf
  let normBufB = B.normBuf
  if (mixedMode && A.isU8 && A.normIsU32) {
    normBufA = await buildTransientF32NormBuf(device, A)
    transientBufs.push(normBufA)
  }
  if (mixedMode && B.isU8 && B.normIsU32) {
    normBufB = await buildTransientF32NormBuf(device, B)
    transientBufs.push(normBufB)
  }

  const needGrow =
    slot.rowCap < rowBytes ||
    slot.partCap < partBytes ||
    slot.colCap < colBytes ||
    slot.readCap < readBytes ||
    slot.paramCap < paramBytes
  const S = GPUBufferUsage
  let bufA = A.buf
  let bufB = B.buf
  let mixedUnpackPass = null
  if (needGrow || mixedMode) {
    device.pushErrorScope('out-of-memory')
    device.pushErrorScope('validation')
  }
  try {
    if (slot.rowCap < rowBytes) {
      if (slot.rowOut) slot.rowOut.destroy()
      slot.rowOut = device.createBuffer({ size: rowBytes, usage: S.STORAGE | S.COPY_SRC })
      slot.rowCap = rowBytes
    }
    if (slot.partCap < partBytes) {
      if (slot.colPart) slot.colPart.destroy()
      slot.colPart = device.createBuffer({ size: partBytes, usage: S.STORAGE })
      slot.partCap = partBytes
    }
    if (slot.colCap < colBytes) {
      if (slot.colOut) slot.colOut.destroy()
      slot.colOut = device.createBuffer({ size: colBytes, usage: S.STORAGE | S.COPY_SRC })
      slot.colCap = colBytes
    }
    if (slot.readCap < readBytes) {
      if (slot.readBuf) slot.readBuf.destroy()
      slot.readBuf = device.createBuffer({ size: readBytes, usage: S.COPY_DST | S.MAP_READ })
      slot.readCap = readBytes
    }
    if (slot.paramCap < paramBytes) {
      if (slot.paramBuf) slot.paramBuf.destroy()
      slot.paramBuf = device.createBuffer({ size: paramBytes, usage: S.UNIFORM | S.COPY_DST })
      slot.paramCap = paramBytes
    }
    if (mixedMode) {
      const u8IsA = A.isU8
      const u8Entry = u8IsA ? A : B
      const unpackedSize = Math.max(RECORD, u8Entry.n * dim * 4)
      if (unpackedSize > bindCap) {
        for (const b of transientBufs) b.destroy()
        if (cleanupRef) cleanupRef()
        releaseScratchSlot(r, slot)
        throw new Error(`mixed descriptor buffer exceeds GPU binding limit (${u8Entry.n}×${dim})`)
      }
      const unpackedBuf = device.createBuffer({ size: unpackedSize, usage: S.STORAGE })
      transientBufs.push(unpackedBuf)
      const unpackParamBuf = u8IsA
        ? slot.paramBuf
        : device.createBuffer({ size: 32, usage: S.UNIFORM | S.COPY_DST })
      if (!u8IsA) {
        transientBufs.push(unpackParamBuf)
        const up = new Uint32Array([u8Entry.n, 0, dim4, 0, 0, 0, 0, 0])
        device.queue.writeBuffer(unpackParamBuf, 0, up)
        r.stagedBytes += up.byteLength
      }
      const bgUnpack = device.createBindGroup({
        layout: pipes.unpackU8.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: unpackParamBuf, offset: 0, size: 32 } },
          { binding: 8, resource: { buffer: u8Entry.buf } },
          { binding: 10, resource: { buffer: unpackedBuf } },
        ],
      })
      mixedUnpackPass = { bgUnpack, workgroups: Math.ceil((u8Entry.n * dim4) / 64) }
      if (u8IsA) bufA = unpackedBuf
      else bufB = unpackedBuf
    }
  } finally {
    if (needGrow || mixedMode) {
      allocErrs.push(device.popErrorScope(), device.popErrorScope())
    }
  }

  const { rowOut, colPart, colOut, readBuf, paramBuf } = slot
  const params = new ArrayBuffer(paramBytes)
  const pv = new DataView(params)
  for (let c = 0; c < nChunks; c++) {
    const rowBlock0 = c * blocksPerChunk
    writeChunkParams(
      pv,
      c * UNIFORM_STRIDE,
      nA,
      nB,
      dim4,
      rowBlock0,
      Math.min(blocksPerChunk, totalBlocks - rowBlock0),
      doCols,
      c === 0,
    )
  }
  device.queue.writeBuffer(paramBuf, 0, params)
  r.stagedBytes += paramBytes

  const activeNn2 = useDp4a
    ? pipes.dp4aSg || pipes.dp4a
    : useF16
      ? pipes.nn2F16
      : useU8F32
        ? pipes.nn2U8
        : pipes.nn2
  const activeReduce = useDp4a ? pipes.reduceInt : pipes.reduce
  const bindA = useU8F32 ? 8 : 1
  const bindB = useU8F32 ? 9 : 2

  const t0 = performance.now()
  for (let c = 0; c < nChunks; c++) {
    const nBlocks = Math.min(blocksPerChunk, totalBlocks - c * blocksPerChunk)
    const p = { buffer: paramBuf, offset: c * UNIFORM_STRIDE, size: 32 }
    const bgTile = device.createBindGroup({
      layout: activeNn2.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: p },
        { binding: bindA, resource: { buffer: bufA } },
        { binding: bindB, resource: { buffer: bufB } },
        { binding: 3, resource: { buffer: normBufA } },
        { binding: 4, resource: { buffer: normBufB } },
        { binding: 5, resource: { buffer: rowOut } },
        { binding: 6, resource: { buffer: colPart } },
      ],
    })
    const enc = device.createCommandEncoder()
    const pass = enc.beginComputePass()
    if (c === 0 && mixedUnpackPass) {
      pass.setPipeline(pipes.unpackU8)
      pass.setBindGroup(0, mixedUnpackPass.bgUnpack)
      pass.dispatchWorkgroups(mixedUnpackPass.workgroups)
    }
    pass.setPipeline(activeNn2)
    pass.setBindGroup(0, bgTile)
    pass.dispatchWorkgroups(nBlocks)
    if (doCols) {
      const bgReduce = device.createBindGroup({
        layout: activeReduce.getBindGroupLayout(0),
        entries: useDp4a
          ? [
              { binding: 0, resource: p },
              { binding: 8, resource: { buffer: colPart } },
              { binding: 9, resource: { buffer: colOut } },
            ]
          : [
              { binding: 0, resource: p },
              { binding: 6, resource: { buffer: colPart } },
              { binding: 7, resource: { buffer: colOut } },
            ],
      })
      pass.setPipeline(activeReduce)
      pass.setBindGroup(0, bgReduce)
      pass.dispatchWorkgroups(Math.ceil(nB / 64))
    }
    pass.end()
    if (c === nChunks - 1) {
      enc.copyBufferToBuffer(rowOut, 0, readBuf, 0, rowBytes)
      if (doCols) enc.copyBufferToBuffer(colOut, 0, readBuf, readOffCol, colReadBytes)
      if (needNormA) enc.copyBufferToBuffer(A.normBuf, 0, readBuf, readOffNormA, normAReadBytes)
      if (needNormB) enc.copyBufferToBuffer(B.normBuf, 0, readBuf, readOffNormB, normBReadBytes)
    }
    device.queue.submit([enc.finish()])
    r.seq++
  }
  const callSeq = r.seq

  const releaseAll = () => {
    for (const b of transientBufs) b.destroy()
    transientBufs.length = 0
    if (cleanupRef) cleanupRef()
    releaseScratchSlot(r, slot)
  }

  if (allocErrs.length > 0) {
    let gpuErr
    try {
      const errs = await Promise.all(allocErrs)
      gpuErr = errs.find(Boolean)
    } catch (err) {
      gpuErr = err
    }
    if (gpuErr) {
      slot.dead = true
      releaseAll()
      evict(r, idA)
      evict(r, idB)
      throw new Error(`GPU match failed: ${gpuErr.message ?? gpuErr}${await lossDetailSoon()}`)
    }
  }
  try {
    await readBuf.mapAsync(GPUMapMode.READ, 0, readBytes)
  } catch (err) {
    slot.dead = true
    releaseAll()
    evict(r, idA)
    evict(r, idB)
    throw new Error(`GPU match readback failed: ${err?.message ?? err}${await lossDetailSoon()}`, { cause: err })
  }
  if (callSeq > r.settledSeq) r.settledSeq = callSeq
  if (r.settledSeq === r.seq) r.stagedBytes = 0
  const gpuMs = performance.now() - t0

  const top2F32 = (n, rec0, u, fl) => {
    const t = { best: new Uint32Array(n), s1: new Float32Array(n), s2: new Float32Array(n) }
    for (let i = 0; i < n; i++) {
      const o = (rec0 + i) * 4
      t.best[i] = u[o]
      t.s1[i] = fl[o + 1]
      t.s2[i] = fl[o + 2]
    }
    return t
  }
  const top2I32 = (n, rec0, u, i32) => {
    const t = { best: new Uint32Array(n), s1: new Float32Array(n), s2: new Float32Array(n) }
    for (let i = 0; i < n; i++) {
      const o = (rec0 + i) * 4
      t.best[i] = u[o]
      const s1i = i32[o + 1]
      const s2i = i32[o + 2]
      t.s1[i] = s1i === SENT_I32 ? S_SENTINEL : Math.fround(s1i * INV_U8_SCALE_SQ)
      t.s2[i] = s2i === SENT_I32 ? S_SENTINEL : Math.fround(s2i * INV_U8_SCALE_SQ)
    }
    return t
  }

  let rows
  let cols
  let normsA = A.norms
  let normsB = B.norms
  try {
    const mapped = readBuf.getMappedRange(0, readBytes)
    const u = new Uint32Array(mapped)
    if (useDp4a) {
      const i32 = new Int32Array(mapped)
      rows = top2I32(nA, 0, u, i32)
      cols = doCols ? top2I32(nB, nA, u, i32) : null
      if (needNormA) {
        const out = new Float32Array(nA)
        const base = readOffNormA >> 2
        for (let i = 0; i < nA; i++) out[i] = u[base + i] * INV_U8_SCALE_SQ
        A.norms = out
        normsA = out
      }
      if (needNormB) {
        const out = new Float32Array(nB)
        const base = readOffNormB >> 2
        for (let i = 0; i < nB; i++) out[i] = u[base + i] * INV_U8_SCALE_SQ
        B.norms = out
        normsB = out
      }
    } else {
      const fl = new Float32Array(mapped)
      rows = top2F32(nA, 0, u, fl)
      cols = doCols ? top2F32(nB, nA, u, fl) : null
    }
  } finally {
    readBuf.unmap()
    releaseAll()
  }

  const t1 = performance.now()
  const res = selectMatches({ rows, cols, normsA, normsB, ratioThreshold, crossCheck: doCols })
  const selectMs = performance.now() - t1

  r.stats.calls++
  r.stats.gpuMs += gpuMs
  r.stats.selectMs += selectMs
  return { ...res, nA, nB, gpuMs, selectMs, chunks: nChunks }
}

/**
 * Match one pair on the GPU.
 * @param {object} a
 * @param {string} a.runId
 * @param {string|null} a.idA, a.idB  cache keys (image uuids); null ⇒ throw-away buffers
 * @param {Float32Array|Uint8Array|null} a.descA, a.descB  required on a cache miss
 * @param {number} a.dim  descriptor width (128 SIFT / 256 SuperPoint)
 * @returns {Promise<{needs:string[]} | {matches, count, nA, nB, gpuMs, selectMs, chunks}>}
 */
export async function matchDescriptorsGpu({ runId, idA, idB, descA, descB, dim, ratioThreshold, crossCheck }) {
  const r = run
  if (!r || r.runId !== runId) throw new Error('GPU match run not started (call beginGpuMatchRun)')
  assertDimAndLimits(r, dim, [descA, descB])

  await waitForStagingGate(r, () => neededUploadBytes(r, idA, descA, idB, descB, dim))

  const allocErrs = []
  const keep = new Set([idA, idB].filter((x) => x != null))
  if (willMiss(r, idA, descA, dim) || willMiss(r, idB, descB, dim)) {
    const missA = willMiss(r, idA, descA, dim)
    const missB = willMiss(r, idB, descB, dim)
    if (!missA) {
      if (isCached(r, idA, dim)) {
        const e = r.entries.get(idA)
        r.entries.delete(idA)
        r.entries.set(idA, e)
        r.stats.hits++
      } else if (idA != null && descA) {
        resolveSide(r, idA, descA, dim, keep, allocErrs)
      }
    }
    if (!missB && !(idA != null && idB === idA)) {
      if (isCached(r, idB, dim)) {
        const e = r.entries.get(idB)
        r.entries.delete(idB)
        r.entries.set(idB, e)
        r.stats.hits++
      } else if (idB != null && descB) {
        resolveSide(r, idB, descB, dim, keep, allocErrs)
      }
    }
    if (allocErrs.length > 0) {
      const errs = await Promise.all(allocErrs)
      const firstErr = errs.find(Boolean)
      if (firstErr) {
        if (!missA) evict(r, idA)
        if (!missB) evict(r, idB)
        throw new Error(`GPU buffer allocation failed: ${firstErr.message ?? firstErr}${await lossDetailSoon()}`)
      }
    }
    if (missA) r.stats.misses++
    if (missB && !(idA != null && idB === idA)) r.stats.misses++
    const needs = []
    if (missA && idA != null) needs.push(idA)
    if (missB && idB != null && idB !== idA) needs.push(idB)
    return { needs }
  }

  const sa = resolveSide(r, idA, descA, dim, keep, allocErrs)
  const sb = resolveSide(r, idB, descB, dim, keep, allocErrs)
  const A = sa.entry
  const B = sb.entry
  retainEntry(A)
  retainEntry(B)
  const cleanupRef = () => {
    releaseEntryRef(A)
    releaseEntryRef(B)
  }
  return runFullReadbackMatch(r, A, B, idA, idB, dim, ratioThreshold, crossCheck, allocErrs, cleanupRef)
}

function ensureBatchBuffers(r, bs, maxRowBytes, maxPartBytes, maxColBytes, totalChunks, nPairs) {
  const { device } = r
  const S = GPUBufferUsage
  const paramBytes = Math.max(UNIFORM_STRIDE, totalChunks * UNIFORM_STRIDE)
  const selectParamBytes = Math.max(UNIFORM_STRIDE, nPairs * UNIFORM_STRIDE)
  const headerBytes = Math.max(HEADER_STRIDE, nPairs * HEADER_STRIDE)
  const compactBytes = Math.max(RECORD, nPairs * COMPACT_MATCH_BYTES)
  const stagingBytes = Math.max(RECORD, nPairs * COMPACT_STAGING_BYTES)
  const rowCap = Math.max(RECORD, maxRowBytes)
  const partCap = Math.max(RECORD, maxPartBytes)
  const colCap = Math.max(RECORD, maxColBytes)

  if (bs.rowCap < rowCap) {
    if (bs.rowOut) bs.rowOut.destroy()
    bs.rowOut = device.createBuffer({ size: rowCap, usage: S.STORAGE | S.COPY_SRC })
    bs.rowCap = rowCap
  }
  if (bs.partCap < partCap) {
    if (bs.colPart) bs.colPart.destroy()
    bs.colPart = device.createBuffer({ size: partCap, usage: S.STORAGE })
    bs.partCap = partCap
  }
  if (bs.colCap < colCap) {
    if (bs.colOut) bs.colOut.destroy()
    bs.colOut = device.createBuffer({ size: colCap, usage: S.STORAGE | S.COPY_SRC })
    bs.colCap = colCap
  }
  if (bs.paramCap < paramBytes) {
    if (bs.paramBuf) bs.paramBuf.destroy()
    bs.paramBuf = device.createBuffer({ size: paramBytes, usage: S.UNIFORM | S.COPY_DST })
    bs.paramCap = paramBytes
  }
  if (bs.selectParamCap < selectParamBytes) {
    if (bs.selectParamBuf) bs.selectParamBuf.destroy()
    bs.selectParamBuf = device.createBuffer({ size: selectParamBytes, usage: S.UNIFORM | S.COPY_DST })
    bs.selectParamCap = selectParamBytes
  }
  if (bs.headerCap < headerBytes) {
    if (bs.headerBuf) bs.headerBuf.destroy()
    bs.headerBuf = device.createBuffer({ size: headerBytes, usage: S.STORAGE | S.COPY_DST | S.COPY_SRC })
    bs.headerCap = headerBytes
  }
  if (bs.compactCap < compactBytes) {
    if (bs.compactBuf) bs.compactBuf.destroy()
    bs.compactBuf = device.createBuffer({ size: compactBytes, usage: S.STORAGE | S.COPY_SRC })
    bs.compactCap = compactBytes
  }
  if (bs.stagingCap < stagingBytes) {
    if (bs.stagingBuf) bs.stagingBuf.destroy()
    bs.stagingBuf = device.createBuffer({ size: stagingBytes, usage: S.COPY_DST | S.MAP_READ })
    bs.stagingCap = stagingBytes
  }
  return { paramBytes, selectParamBytes, stagingBytes: nPairs * COMPACT_STAGING_BYTES }
}

/**
 * Match a batch of pairs with fused GPU ratio + mutual cross-check compaction and
 * a single command encoder / staging readback (up to 16 pairs per sub-batch).
 *
 * @param {object} a
 * @param {string} a.runId
 * @param {Array<{idA, idB, descA, descB, dim, ratioThreshold, crossCheck}>} a.pairs
 * @returns {Promise<{needs: string[], results: Array<{pairs: Uint32Array, distances: Float32Array, count: number, nA: number, nB: number, gpuMs: number, overflowFallback: boolean}>}>}
 */
export async function matchDescriptorBatchGpu({ runId, pairs }) {
  const r = run
  if (!r || r.runId !== runId) throw new Error('GPU match run not started (call beginGpuMatchRun)')
  if (!pairs || pairs.length === 0) return { needs: [], results: [] }

  for (const p of pairs) {
    assertDimAndLimits(r, p.dim, [p.descA, p.descB])
  }

  // Drain staging gate if any missing descriptor uploads across the batch would push
  // live BAR1 staging past GPU_UPLOAD_CHUNK_BYTES.
  const estimateBatchUploads = () => {
    const seen = new Set()
    let total = 0
    for (const p of pairs) {
      if (p.idA != null) {
        if (!seen.has(p.idA) && !isCached(r, p.idA, p.dim) && p.descA) {
          seen.add(p.idA)
          total += estimateSideUploadBytes(r, p.idA, p.descA, p.dim)
        }
      } else if (p.descA) {
        total += estimateSideUploadBytes(r, null, p.descA, p.dim)
      }
      if (p.idB != null) {
        if (!seen.has(p.idB) && !isCached(r, p.idB, p.dim) && p.descB) {
          seen.add(p.idB)
          total += estimateSideUploadBytes(r, p.idB, p.descB, p.dim)
        }
      } else if (p.descB) {
        total += estimateSideUploadBytes(r, null, p.descB, p.dim)
      }
    }
    return total
  }
  await waitForStagingGate(r, estimateBatchUploads)

  // Acquire one of 2 double-buffered batch scratch slots so GPU execution of batch N+1
  // overlaps with CPU readback/sorting of batch N.
  let bs = acquireBatchScratch(r)
  if (bs && typeof bs.then === 'function') {
    bs = await bs
    if (!bs || run !== r) throw new Error('GPU match run ended (call beginGpuMatchRun)')
  }
  try {
    if (run !== r) throw new Error('GPU match run ended (call beginGpuMatchRun)')
    return await executeBatchLocked(r, pairs, bs)
  } finally {
    releaseBatchScratch(r, bs)
  }
}

async function executeBatchLocked(r, pairs, bs) {
  const { device, pipes } = r
  const lim = device.limits
  const bindCap = Math.min(lim.maxStorageBufferBindingSize ?? Infinity, lim.maxBufferSize ?? Infinity)

  // Protect all non-null cache keys in this batch from LRU eviction by sibling pairs.
  const keep = new Set()
  for (const p of pairs) {
    if (p.idA != null) keep.add(p.idA)
    if (p.idB != null) keep.add(p.idB)
  }

  // Pass 1a: cache/LRU-touch every provided side across the batch first so a pair
  // mentioning the same id with `descA: null, descB: buf` resolves cleanly with zero
  // spurious misses.
  const allocErrs = []
  const cachedOrProvided = new Map() // id -> dim
  for (const p of pairs) {
    const { idA, idB, descA, descB, dim } = p
    if (idA != null && !cachedOrProvided.has(idA)) {
      if (isCached(r, idA, dim)) {
        const e = r.entries.get(idA)
        r.entries.delete(idA)
        r.entries.set(idA, e)
        r.stats.hits++
        cachedOrProvided.set(idA, dim)
      } else if (descA) {
        resolveSide(r, idA, descA, dim, keep, allocErrs)
        cachedOrProvided.set(idA, dim)
      }
    }
    if (idB != null && !cachedOrProvided.has(idB)) {
      if (isCached(r, idB, dim)) {
        const e = r.entries.get(idB)
        r.entries.delete(idB)
        r.entries.set(idB, e)
        r.stats.hits++
        cachedOrProvided.set(idB, dim)
      } else if (descB) {
        resolveSide(r, idB, descB, dim, keep, allocErrs)
        cachedOrProvided.set(idB, dim)
      }
    }
  }

  // Pass 1b: collect deduplicated missing cache ids.
  const needsSet = new Set()
  for (const p of pairs) {
    const { idA, idB, descA, descB, dim } = p
    if (willMiss(r, idA, descA, dim) && idA != null) needsSet.add(idA)
    if (willMiss(r, idB, descB, dim) && idB != null) needsSet.add(idB)
  }

  if (needsSet.size > 0) {
    if (allocErrs.length > 0) {
      const errs = await Promise.all(allocErrs)
      const firstErr = errs.find(Boolean)
      if (firstErr) {
        for (const id of cachedOrProvided.keys()) evict(r, id)
        throw new Error(`GPU buffer allocation failed: ${firstErr.message ?? firstErr}${await lossDetailSoon()}`)
      }
    }
    r.stats.misses += needsSet.size
    return { needs: [...needsSet], results: [] }
  }

  // All entries are now available (either cached above or ephemeral with desc).
  const resolved = pairs.map((p) => {
    const sa =
      p.idA != null && cachedOrProvided.has(p.idA)
        ? { entry: r.entries.get(p.idA), ephemeral: false }
        : resolveSide(r, p.idA, p.descA, p.dim, keep, allocErrs)
    const sb =
      p.idB != null && cachedOrProvided.has(p.idB)
        ? { entry: r.entries.get(p.idB), ephemeral: false }
        : resolveSide(r, p.idB, p.descB, p.dim, keep, allocErrs)
    retainEntry(sa.entry)
    retainEntry(sb.entry)
    return { ...p, A: sa.entry, B: sb.entry }
  })

  const releaseAllResolved = () => {
    for (const item of resolved) {
      releaseEntryRef(item.A)
      releaseEntryRef(item.B)
    }
  }

  if (allocErrs.length > 0) {
    const errs = await Promise.all(allocErrs)
    const firstErr = errs.find(Boolean)
    if (firstErr) {
      releaseAllResolved()
      for (const id of keep) evict(r, id)
      throw new Error(`GPU buffer allocation failed: ${firstErr.message ?? firstErr}${await lossDetailSoon()}`)
    }
  }

  const allResults = new Array(resolved.length)
  try {
    for (let start = 0; start < resolved.length; start += MAX_BATCH_PAIRS) {
      const end = Math.min(resolved.length, start + MAX_BATCH_PAIRS)
      const sub = resolved.slice(start, end)
      const subRes = await runCompactSubBatch(r, sub, bindCap, bs)
      for (let i = 0; i < sub.length; i++) {
        allResults[start + i] = subRes[i]
      }
    }
  } finally {
    releaseAllResolved()
  }
  return { needs: [], results: allResults }
}

async function runCompactSubBatch(r, sub, bindCap, bs) {
  const { device, pipes } = r
  const lim = device.limits
  const S = GPUBufferUsage
  const nPairs = sub.length
  const transientBufs = []

  // Prepare per-pair dispatch geometry & handle rare mixed-mode transient buffers.
  const plans = []
  let maxRowBytes = 0
  let maxPartBytes = 0
  let maxColBytes = 0
  let totalChunks = 0
  let activePairs = 0

  for (let p = 0; p < nPairs; p++) {
    const item = sub[p]
    const { A, B, dim, ratioThreshold, crossCheck } = item
    const nA = A.n
    const nB = B.n
    if (!nA || !nB) {
      plans.push({ active: false, p, item, nA, nB })
      continue
    }
    activePairs++
    const doCols = !!crossCheck
    const dim4 = dim / 4
    const totalBlocks = Math.ceil(nA / 64)
    const macPerBlock = 64 * nB * dim
    let blocksPerChunk = Math.max(
      1,
      Math.min(totalBlocks, Math.floor(MAC_PER_DISPATCH / macPerBlock), lim.maxComputeWorkgroupsPerDimension ?? 65535),
    )
    if (doCols) blocksPerChunk = Math.max(1, Math.min(blocksPerChunk, Math.floor(bindCap / (nB * RECORD))))
    const nChunks = Math.ceil(totalBlocks / blocksPerChunk)

    const rowBytes = nA * RECORD
    const colBytes = doCols ? nB * RECORD : RECORD
    const partBytes = doCols ? blocksPerChunk * nB * RECORD : RECORD
    if (rowBytes > bindCap || partBytes > bindCap) {
      for (const b of transientBufs) b.destroy()
      throw new Error(`top-2 buffers exceed GPU binding limit (${nA}×${nB} kp)`)
    }

    const { useDp4a, useF16, useU8F32, mixedMode } = chooseMode(pipes, A, B, dim)
    let bufA = A.buf
    let bufB = B.buf
    let normBufA = A.normBuf
    let normBufB = B.normBuf
    let mixedUnpackPass = null
    if (mixedMode) {
      if (A.isU8 && A.normIsU32) {
        normBufA = await buildTransientF32NormBuf(device, A)
        transientBufs.push(normBufA)
      }
      if (B.isU8 && B.normIsU32) {
        normBufB = await buildTransientF32NormBuf(device, B)
        transientBufs.push(normBufB)
      }
      const u8IsA = A.isU8
      const u8Entry = u8IsA ? A : B
      const unpackedSize = Math.max(RECORD, u8Entry.n * dim * 4)
      if (unpackedSize > bindCap) {
        for (const b of transientBufs) b.destroy()
        throw new Error(`mixed descriptor buffer exceeds GPU binding limit (${u8Entry.n}×${dim})`)
      }
      const unpackedBuf = device.createBuffer({ size: unpackedSize, usage: S.STORAGE })
      const unpackParamBuf = device.createBuffer({ size: 32, usage: S.UNIFORM | S.COPY_DST })
      transientBufs.push(unpackedBuf, unpackParamBuf)
      const up = new Uint32Array([u8Entry.n, 0, dim4, 0, 0, 0, 0, 0])
      device.queue.writeBuffer(unpackParamBuf, 0, up)
      r.stagedBytes += up.byteLength
      const bgUnpack = device.createBindGroup({
        layout: pipes.unpackU8.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: unpackParamBuf, offset: 0, size: 32 } },
          { binding: 8, resource: { buffer: u8Entry.buf } },
          { binding: 10, resource: { buffer: unpackedBuf } },
        ],
      })
      mixedUnpackPass = { bgUnpack, workgroups: Math.ceil((u8Entry.n * dim4) / 64) }
      if (u8IsA) bufA = unpackedBuf
      else bufB = unpackedBuf
    }

    maxRowBytes = Math.max(maxRowBytes, rowBytes)
    maxPartBytes = Math.max(maxPartBytes, partBytes)
    maxColBytes = Math.max(maxColBytes, colBytes)
    plans.push({
      active: true,
      p,
      item,
      nA,
      nB,
      dim,
      dim4,
      doCols,
      ratioThreshold,
      totalBlocks,
      blocksPerChunk,
      nChunks,
      paramBaseSlot: totalChunks,
      useDp4a,
      useF16,
      useU8F32,
      bufA,
      bufB,
      normBufA,
      normBufB,
      mixedUnpackPass,
    })
    totalChunks += nChunks
  }

  if (activePairs === 0) {
    for (const b of transientBufs) b.destroy()
    return plans.map((pl) => ({
      pairs: new Uint32Array(0),
      distances: new Float32Array(0),
      count: 0,
      nA: pl.nA,
      nB: pl.nB,
      gpuMs: 0,
      overflowFallback: false,
    }))
  }

  device.pushErrorScope('out-of-memory')
  device.pushErrorScope('validation')
  let bufSizes
  try {
    bufSizes = ensureBatchBuffers(
      r,
      bs,
      maxRowBytes,
      maxPartBytes,
      maxColBytes,
      totalChunks,
      nPairs,
    )
  } finally {
    const valP = device.popErrorScope()
    const oomP = device.popErrorScope()
    const errs = await Promise.all([valP, oomP])
    const firstErr = errs.find(Boolean)
    if (firstErr) {
      for (const b of transientBufs) b.destroy()
      destroyBatchScratch(bs)
      throw new Error(`GPU batch buffer allocation failed: ${firstErr.message ?? firstErr}${await lossDetailSoon()}`)
    }
  }
  const { paramBytes, selectParamBytes, stagingBytes } = bufSizes

  const paramArr = new ArrayBuffer(paramBytes)
  const pv = new DataView(paramArr)
  const selectArr = new ArrayBuffer(selectParamBytes)
  const sv = new DataView(selectArr)
  for (const pl of plans) {
    if (!pl.active) continue
    for (let c = 0; c < pl.nChunks; c++) {
      const rowBlock0 = c * pl.blocksPerChunk
      writeChunkParams(
        pv,
        (pl.paramBaseSlot + c) * UNIFORM_STRIDE,
        pl.nA,
        pl.nB,
        pl.dim4,
        rowBlock0,
        Math.min(pl.blocksPerChunk, pl.totalBlocks - rowBlock0),
        pl.doCols,
        c === 0,
      )
    }
    writeSelectParams(sv, pl.p * UNIFORM_STRIDE, pl.nA, pl.nB, pl.doCols, pl.ratioThreshold)
  }
  device.queue.writeBuffer(bs.paramBuf, 0, paramArr)
  device.queue.writeBuffer(bs.selectParamBuf, 0, selectArr)
  r.stagedBytes += paramBytes + selectParamBytes

  const t0 = performance.now()
  let enc = device.createCommandEncoder()
  for (const pl of plans) {
    if (!pl.active) continue
    enc.clearBuffer(bs.headerBuf, pl.p * HEADER_STRIDE, COMPACT_HEADER_BYTES)
  }
  let pass = enc.beginComputePass()
  let encMacs = 0

  for (const pl of plans) {
    if (!pl.active) continue
    const activeNn2 = pl.useDp4a
      ? pipes.dp4aSg || pipes.dp4a
      : pl.useF16
        ? pipes.nn2F16
        : pl.useU8F32
          ? pipes.nn2U8
          : pipes.nn2
    const activeReduce = pl.useDp4a ? pipes.reduceInt : pipes.reduce
    const activeSelect = pl.useDp4a ? pipes.selectInt : pipes.selectF32
    const bindA = pl.useU8F32 ? 8 : 1
    const bindB = pl.useU8F32 ? 9 : 2

    for (let c = 0; c < pl.nChunks; c++) {
      const nBlocks = Math.min(pl.blocksPerChunk, pl.totalBlocks - c * pl.blocksPerChunk)
      const chunkMacs = nBlocks * 64 * pl.nB * pl.dim
      if (encMacs > 0 && encMacs + chunkMacs > MAC_PER_DISPATCH) {
        pass.end()
        device.queue.submit([enc.finish()])
        r.seq++
        enc = device.createCommandEncoder()
        pass = enc.beginComputePass()
        encMacs = 0
      }

      const pUniform = { buffer: bs.paramBuf, offset: (pl.paramBaseSlot + c) * UNIFORM_STRIDE, size: 32 }
      if (c === 0 && pl.mixedUnpackPass) {
        pass.setPipeline(pipes.unpackU8)
        pass.setBindGroup(0, pl.mixedUnpackPass.bgUnpack)
        pass.dispatchWorkgroups(pl.mixedUnpackPass.workgroups)
      }
      const bgTile = device.createBindGroup({
        layout: activeNn2.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: pUniform },
          { binding: bindA, resource: { buffer: pl.bufA } },
          { binding: bindB, resource: { buffer: pl.bufB } },
          { binding: 3, resource: { buffer: pl.normBufA } },
          { binding: 4, resource: { buffer: pl.normBufB } },
          { binding: 5, resource: { buffer: bs.rowOut } },
          { binding: 6, resource: { buffer: bs.colPart } },
        ],
      })
      pass.setPipeline(activeNn2)
      pass.setBindGroup(0, bgTile)
      pass.dispatchWorkgroups(nBlocks)
      if (pl.doCols) {
        const bgReduce = device.createBindGroup({
          layout: activeReduce.getBindGroupLayout(0),
          entries: pl.useDp4a
            ? [
                { binding: 0, resource: pUniform },
                { binding: 8, resource: { buffer: bs.colPart } },
                { binding: 9, resource: { buffer: bs.colOut } },
              ]
            : [
                { binding: 0, resource: pUniform },
                { binding: 6, resource: { buffer: bs.colPart } },
                { binding: 7, resource: { buffer: bs.colOut } },
              ],
        })
        pass.setPipeline(activeReduce)
        pass.setBindGroup(0, bgReduce)
        pass.dispatchWorkgroups(Math.ceil(pl.nB / 64))
      }
      if (c === pl.nChunks - 1) {
        const sUniform = { buffer: bs.selectParamBuf, offset: pl.p * UNIFORM_STRIDE, size: 32 }
        const headerRes = { buffer: bs.headerBuf, offset: pl.p * HEADER_STRIDE, size: COMPACT_HEADER_BYTES }
        const matchRes = { buffer: bs.compactBuf, offset: pl.p * COMPACT_MATCH_BYTES, size: COMPACT_MATCH_BYTES }
        const bgSelect = device.createBindGroup({
          layout: activeSelect.getBindGroupLayout(0),
          entries: pl.useDp4a
            ? [
                { binding: 10, resource: sUniform },
                { binding: 3, resource: { buffer: pl.normBufA } },
                { binding: 4, resource: { buffer: pl.normBufB } },
                { binding: 11, resource: { buffer: bs.rowOut } },
                { binding: 12, resource: { buffer: bs.colOut } },
                { binding: 13, resource: headerRes },
                { binding: 14, resource: matchRes },
              ]
            : [
                { binding: 11, resource: sUniform },
                { binding: 3, resource: { buffer: pl.normBufA } },
                { binding: 4, resource: { buffer: pl.normBufB } },
                { binding: 12, resource: { buffer: bs.rowOut } },
                { binding: 13, resource: { buffer: bs.colOut } },
                { binding: 14, resource: headerRes },
                { binding: 15, resource: matchRes },
              ],
        })
        pass.setPipeline(activeSelect)
        pass.setBindGroup(0, bgSelect)
        pass.dispatchWorkgroups(Math.ceil(pl.nA / 64))
      }
      encMacs += chunkMacs
    }
  }
  pass.end()

  // Copy every active pair's header (16 B) + compact records (65,536 B) into ONE staging buffer.
  for (const pl of plans) {
    if (!pl.active) continue
    const dstBase = pl.p * COMPACT_STAGING_BYTES
    enc.copyBufferToBuffer(bs.headerBuf, pl.p * HEADER_STRIDE, bs.stagingBuf, dstBase, COMPACT_HEADER_BYTES)
    enc.copyBufferToBuffer(
      bs.compactBuf,
      pl.p * COMPACT_MATCH_BYTES,
      bs.stagingBuf,
      dstBase + COMPACT_HEADER_BYTES,
      COMPACT_MATCH_BYTES,
    )
  }
  device.queue.submit([enc.finish()])
  const callSeq = ++r.seq

  try {
    await bs.stagingBuf.mapAsync(GPUMapMode.READ, 0, stagingBytes)
  } catch (err) {
    for (const b of transientBufs) b.destroy()
    for (const pl of plans) {
      if (pl.active) {
        evict(r, pl.item.idA)
        evict(r, pl.item.idB)
      }
    }
    throw new Error(`GPU batch match readback failed: ${err?.message ?? err}${await lossDetailSoon()}`, {
      cause: err,
    })
  }
  if (callSeq > r.settledSeq) r.settledSeq = callSeq
  if (r.settledSeq === r.seq) r.stagedBytes = 0
  const batchGpuMs = performance.now() - t0
  const perPairGpuMs = batchGpuMs / activePairs

  const results = new Array(nPairs)
  const overflowIndices = []
  try {
    const mapped = bs.stagingBuf.getMappedRange(0, stagingBytes)
    const u = new Uint32Array(mapped)
    const fl = new Float32Array(mapped)
    for (const pl of plans) {
      if (!pl.active) {
        results[pl.p] = {
          pairs: new Uint32Array(0),
          distances: new Float32Array(0),
          count: 0,
          nA: pl.nA,
          nB: pl.nB,
          gpuMs: 0,
          overflowFallback: false,
        }
        continue
      }
      const headerWord = (pl.p * COMPACT_STAGING_BYTES) >> 2
      const trueCount = u[headerWord]
      if (trueCount > MAX_COMPACT_MATCHES) {
        overflowIndices.push(pl.p)
        continue
      }
      const recBase = headerWord + (COMPACT_HEADER_BYTES >> 2)
      const count = trueCount
      if (count === 0) {
        results[pl.p] = {
          pairs: new Uint32Array(0),
          distances: new Float32Array(0),
          count: 0,
          nA: pl.nA,
          nB: pl.nB,
          gpuMs: perPairGpuMs,
          overflowFallback: false,
        }
        continue
      }
      // Sort ascending by `ia` so compact output is deterministic and matches nnSelect.js.
      const idx = new Int32Array(count)
      let sorted = true
      let prev = -1
      for (let k = 0; k < count; k++) {
        idx[k] = k
        const ia = u[recBase + k * 4]
        if (ia < prev) sorted = false
        prev = ia
      }
      if (!sorted) idx.sort((a, b) => u[recBase + a * 4] - u[recBase + b * 4])

      const pairArr = new Uint32Array(count * 2)
      const distArr = new Float32Array(count)
      for (let k = 0; k < count; k++) {
        const o = recBase + idx[k] * 4
        pairArr[k * 2] = u[o]
        pairArr[k * 2 + 1] = u[o + 1]
        distArr[k] = fl[o + 2]
      }
      results[pl.p] = {
        pairs: pairArr,
        distances: distArr,
        count,
        nA: pl.nA,
        nB: pl.nB,
        gpuMs: perPairGpuMs,
        overflowFallback: false,
      }
    }
  } finally {
    bs.stagingBuf.unmap()
    for (const b of transientBufs) b.destroy()
  }

  r.stats.calls += activePairs - overflowIndices.length
  r.stats.gpuMs += batchGpuMs

  // Transparent lossless fallback for any pair exceeding MAX_COMPACT_MATCHES.
  for (const pIdx of overflowIndices) {
    const item = sub[pIdx]
    const full = await runFullReadbackMatch(
      r,
      item.A,
      item.B,
      item.idA,
      item.idB,
      item.dim,
      item.ratioThreshold,
      item.crossCheck,
    )
    const count = full.count
    const pairArr = new Uint32Array(count * 2)
    const distArr = new Float32Array(count)
    for (let k = 0; k < count; k++) {
      const m = full.matches[k]
      pairArr[k * 2] = m.ia
      pairArr[k * 2 + 1] = m.ib
      distArr[k] = m.dist
    }
    results[pIdx] = {
      pairs: pairArr,
      distances: distArr,
      count,
      nA: full.nA,
      nB: full.nB,
      gpuMs: perPairGpuMs + full.gpuMs,
      overflowFallback: true,
    }
  }

  return results
}
