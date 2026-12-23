// WebGPU brute-force descriptor matcher — drop-in for core/features/bruteforce.js
// `matchDescriptors` (same `{ matches, count }` result). The GPU computes only the
// per-row/per-column top-2 (match.wgsl); the ratio test + mutual filter are
// core/features/nnSelect.js `selectMatches`, the same rule the WASM crate applies.
//
// Descriptor buffers are cached on the GPU per matching run, keyed by image uuid:
// exhaustive matching touches each image N−1 times, and re-uploading (and, before
// that, structured-cloning to the worker) ~4 MB per side per pair would dominate a
// ~10 ms kernel. The cache is an LRU under a byte budget; a miss is reported back
// as `{ needs: [ids] }` so the caller resends — eviction can never corrupt a match.
// Subset-gate calls pass `id: null` and use throw-away buffers.
//
// Concurrency: several calls may be in flight on this worker at once. Cached calls
// (and small subset-gate uploads within GPU_UPLOAD_CHUNK_BYTES) enter the synchronous
// resolve → encode → submit section without awaiting so they pipeline onto the GPU
// queue together; a call whose uncached descriptor upload would push live BAR1 staging
// past GPU_UPLOAD_CHUNK_BYTES drains the queue first and uploads in 4 MiB slices
// (upload.js). Every per-call scratch buffer is private to that call.
//
// Worker-only (touches navigator.gpu) — never import from core/*.

import { ensureDevice, lossDetailSoon } from './device.js'
import { GPU_UPLOAD_CHUNK_BYTES, writeBufferChunked } from './upload.js'
import shaderSrc from './match.wgsl?raw'
import { descriptorNorms, selectMatches } from '../../core/features/nnSelect.js'
import { descriptorsAsFloat } from '../../core/features/siftDescriptors.js'

// Kernel geometry — must agree with the constants in match.wgsl.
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
const RECORD = 16 // bytes per vec4<u32> top-2 record
const UNIFORM_STRIDE = 256 // minUniformBufferOffsetAlignment upper bound
const SCRATCH_POOL_SIZE = 8
const INV_U8_SCALE_SQ = 1 / (512 * 512) // 2^-18, exact in IEEE 754 float32 and float64

const pipelineCache = new WeakMap()

function getPipelines(device) {
  let cached = pipelineCache.get(device)
  if (cached) return cached
  const module = device.createShaderModule({ code: shaderSrc })
  cached = {
    nn2: device.createComputePipeline({ layout: 'auto', compute: { module, entryPoint: 'nn2Tile' } }),
    nn2U8: device.createComputePipeline({ layout: 'auto', compute: { module, entryPoint: 'nn2TileU8' } }),
    unpackU8: device.createComputePipeline({ layout: 'auto', compute: { module, entryPoint: 'unpackU8A' } }),
    reduce: device.createComputePipeline({ layout: 'auto', compute: { module, entryPoint: 'colReduce' } }),
  }
  pipelineCache.set(device, cached)
  return cached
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
 * @returns {Promise<{ok:true, adapter, budgetBytes, geometry, macPerDispatch, limits} | {ok:false, reason}>}
 */
export async function beginGpuMatchRun({ runId, cacheBudgetBytes }) {
  const state = await ensureDevice()
  if (!state) return { ok: false, reason: 'no WebGPU adapter' }
  const { device } = state
  device.pushErrorScope('validation')
  getPipelines(device)
  const err = await device.popErrorScope()
  if (err) return { ok: false, reason: `shader/pipeline: ${err.message}` }
  if (run) releaseEntries(run)
  const lim = device.limits
  const budgetBytes = Math.max(16 * 2 ** 20, Math.min(cacheBudgetBytes, lim.maxBufferSize ?? Infinity))
  run = {
    runId,
    device,
    entries: new Map(),
    bytes: 0,
    budgetBytes,
    stats: freshStats(),
    seq: 0,
    settledSeq: 0,
    stagedBytes: 0,
    gate: null,
    scratchPool: createScratchPool(),
  }
  return {
    ok: true,
    adapter: adapterLabel(state),
    budgetBytes,
    geometry: MATCH_GPU_GEOMETRY,
    macPerDispatch: MAC_PER_DISPATCH,
    limits: {
      maxStorageBufferBindingSize: lim.maxStorageBufferBindingSize,
      maxComputeWorkgroupStorageSize: lim.maxComputeWorkgroupStorageSize,
    },
  }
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
  for (const e of r.entries.values()) destroyEntry(e)
  r.entries.clear()
  r.bytes = 0
  if (r.scratchPool) {
    for (const slot of r.scratchPool.slots) destroySlotBuffers(slot)
    r.scratchPool.free.length = 0
    while (r.scratchPool.waiters.length > 0) r.scratchPool.waiters.shift()(null)
  }
}

function destroyEntry(e) {
  e.buf.destroy()
  e.normBuf.destroy()
}

// Stored uint8 RootSIFT (4-byte aligned) is uploaded directly as packed u32 words
// (quarter the VRAM & staging traffic) and unpacked inside nn2TileU8 with exact
// bit-identical float32 scaling (× 1/512). Float32 or unaligned inputs stay float32.
function createEntry(r, stored, dim, allocErrs) {
  const { device } = r
  const isU8 = canUploadAsPackedU8(stored, dim)
  const n = Math.floor(stored.length / dim)
  const descLen = n * dim
  const descBytes = Math.max(RECORD, isU8 ? descLen : descLen * 4)
  const normBytes = Math.max(RECORD, n * 4)

  device.pushErrorScope('out-of-memory')
  device.pushErrorScope('validation')
  let buf
  let normBuf
  try {
    buf = device.createBuffer({ size: descBytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST })
    normBuf = device.createBuffer({
      size: normBytes,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    })
  } finally {
    const valP = device.popErrorScope()
    const oomP = device.popErrorScope()
    if (allocErrs) allocErrs.push(valP, oomP)
  }

  let norms
  if (isU8) {
    if (n) {
      const payload = stored.subarray(0, descLen)
      r.seq += writeBufferChunked(device, buf, payload)
      r.stagedBytes += payload.byteLength
    }
    norms = descriptorNormsU8(stored, dim)
  } else {
    const desc = descriptorsAsFloat(stored)
    if (n) {
      const payload = desc.subarray(0, descLen)
      r.seq += writeBufferChunked(device, buf, payload)
      r.stagedBytes += payload.byteLength
    }
    norms = descriptorNorms(desc, dim)
  }
  if (n) {
    r.seq += writeBufferChunked(device, normBuf, norms)
    r.stagedBytes += norms.byteLength
  }
  return { buf, normBuf, norms, n, dim, isU8, bytes: descBytes + normBytes }
}

function isCached(r, id, dim) {
  return id != null && r.entries.get(id)?.dim === dim
}

function willMiss(r, id, desc, dim) {
  return !isCached(r, id, dim) && !desc
}

function neededUploadBytes(r, idA, descA, idB, descB, dim) {
  let bytes = 0
  if (!isCached(r, idA, dim) && descA) {
    const n = Math.floor(descA.length / dim)
    bytes += canUploadAsPackedU8(descA, dim) ? n * (dim + 4) : n * (dim + 1) * 4
  }
  if (!(idA != null && idB === idA && descA) && !isCached(r, idB, dim) && descB) {
    const n = Math.floor(descB.length / dim)
    bytes += canUploadAsPackedU8(descB, dim) ? n * (dim + 4) : n * (dim + 1) * 4
  }
  return bytes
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
    destroyEntry(e) // re-detected at another width
  }
  if (!desc) {
    r.stats.misses++
    return { miss: true }
  }
  const e = createEntry(r, desc, dim, allocErrs)
  r.stats.uploads++
  r.stats.uploadBytes += e.bytes
  if (id == null) return { entry: e, ephemeral: true }
  // Evict least-recently-used entries (never the other side of this pair).
  for (const [oid, oe] of r.entries) {
    if (r.bytes + e.bytes <= r.budgetBytes) break
    if (keep.has(oid)) continue
    r.entries.delete(oid)
    r.bytes -= oe.bytes
    destroyEntry(oe)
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
  destroyEntry(e)
}

/**
 * Match one pair on the GPU.
 * @param {object} a
 * @param {string} a.runId
 * @param {string|null} a.idA, a.idB  cache keys (image uuids); null ⇒ throw-away buffers
 * @param {Float32Array|Uint8Array|null} a.descA, a.descB  required on a cache miss (uint8:
 *   stored RootSIFT, widened on upload)
 * @param {number} a.dim  descriptor width (128 SIFT / 256 SuperPoint)
 * @returns {Promise<{needs:string[]} | {matches, count, nA, nB, gpuMs, selectMs, chunks}>}
 */
export async function matchDescriptorsGpu({ runId, idA, idB, descA, descB, dim, ratioThreshold, crossCheck }) {
  // Capture the run: a later begin/end must not redirect this call's bookkeeping.
  const r = run
  if (!r || r.runId !== runId) throw new Error('GPU match run not started (call beginGpuMatchRun)')
  if (!(dim > 0) || dim % KCHUNK !== 0) {
    throw new Error(`descriptor width ${dim} is not a multiple of ${KCHUNK} — GPU kernel needs it`)
  }
  const { device } = r
  const lim = device.limits
  const bindCap = Math.min(lim.maxStorageBufferBindingSize ?? Infinity, lim.maxBufferSize ?? Infinity)
  const pre = [descA, descB].map((d) => {
    if (!d) return 0
    const bpe = canUploadAsPackedU8(d, dim) ? 1 : 4
    return Math.floor(d.length / dim) * dim * bpe
  })
  if (Math.max(...pre) > bindCap) {
    throw new Error(
      `descriptor buffer ${Math.round(Math.max(...pre) / 2 ** 20)} MB exceeds GPU binding limit ` +
        `${Math.round(bindCap / 2 ** 20)} MB`,
    )
  }

  // Wait behind any active upload drain, and drain the GPU queue ourselves before
  // uploading descriptors that would push live BAR1 staging past GPU_UPLOAD_CHUNK_BYTES
  // (upload.js): copies queued behind a running compute dispatch cannot release their
  // staging blocks until that dispatch finishes. Cached pairs (needed === 0) skip this.
  let needed = neededUploadBytes(r, idA, descA, idB, descB, dim)
  while (r.gate || (needed > 0 && needed + r.stagedBytes > GPU_UPLOAD_CHUNK_BYTES)) {
    if (r.gate) {
      await r.gate
      if (run !== r) throw new Error('GPU match run ended (call beginGpuMatchRun)')
      needed = neededUploadBytes(r, idA, descA, idB, descB, dim)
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

  // Acquire a reusable scratch slot (synchronously whenever free slots exist).
  let slot = acquireScratchSlot(r)
  if (slot && typeof slot.then === 'function') {
    slot = await slot
    if (!slot || run !== r) throw new Error('GPU match run ended (call beginGpuMatchRun)')
    // Re-check staging gate after yielding in case another call queued uploads.
    needed = neededUploadBytes(r, idA, descA, idB, descB, dim)
  }

  // ── Synchronous section: resolve → allocate (only if growing) → encode → submit ─
  const allocErrs = []
  const keep = new Set([idA, idB].filter((x) => x != null))
  if (willMiss(r, idA, descA, dim) || willMiss(r, idB, descB, dim)) {
    const missA = willMiss(r, idA, descA, dim)
    const missB = willMiss(r, idB, descB, dim)
    // Cache whichever side WAS provided so the retry only has to resend the missing side.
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
    releaseScratchSlot(r, slot)
    if (allocErrs.length > 0) {
      const errs = await Promise.all(allocErrs)
      const firstErr = errs.find(Boolean)
      if (firstErr) {
        if (missA === false) evict(r, idA)
        if (missB === false) evict(r, idB)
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
  const nA = A.n
  const nB = B.n
  const transientBufs = []
  const cleanupInputs = () => {
    for (const b of transientBufs) b.destroy()
    transientBufs.length = 0
    for (const s of [sa, sb]) if (s.ephemeral) destroyEntry(s.entry)
  }
  if (!nA || !nB) {
    cleanupInputs()
    releaseScratchSlot(r, slot)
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

  const doCols = !!crossCheck
  const dim4 = dim / 4
  const totalBlocks = Math.ceil(nA / 64)
  const macPerBlock = 64 * nB * dim
  let blocksPerChunk = Math.max(
    1,
    Math.min(totalBlocks, Math.floor(MAC_PER_DISPATCH / macPerBlock), lim.maxComputeWorkgroupsPerDimension ?? 65535),
  )
  // The column partials buffer is blocksPerChunk × nB records — keep it bindable.
  if (doCols) blocksPerChunk = Math.max(1, Math.min(blocksPerChunk, Math.floor(bindCap / (nB * RECORD))))
  const nChunks = Math.ceil(totalBlocks / blocksPerChunk)

  const rowBytes = nA * RECORD
  const colBytes = doCols ? nB * RECORD : RECORD
  const partBytes = doCols ? blocksPerChunk * nB * RECORD : RECORD
  if (rowBytes > bindCap || partBytes > bindCap) {
    cleanupInputs()
    releaseScratchSlot(r, slot)
    throw new Error(`top-2 buffers exceed GPU binding limit (${nA}×${nB} kp)`)
  }

  const readBytes = rowBytes + (doCols ? colBytes : 0)
  const paramBytes = nChunks * UNIFORM_STRIDE
  const needGrow =
    slot.rowCap < rowBytes ||
    slot.partCap < partBytes ||
    slot.colCap < colBytes ||
    slot.readCap < readBytes ||
    slot.paramCap < paramBytes
  const { nn2, nn2U8, unpackU8, reduce } = getPipelines(device)
  const S = GPUBufferUsage
  const mixedMode = A.isU8 !== B.isU8
  const useU8 = A.isU8 && B.isU8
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
    // Rare mixed u8/f32 fallback: unpack the u8 side into a transient f32 buffer on GPU.
    if (mixedMode) {
      const u8IsA = A.isU8
      const u8Entry = u8IsA ? A : B
      const unpackedSize = Math.max(RECORD, u8Entry.n * dim * 4)
      if (unpackedSize > bindCap) {
        cleanupInputs()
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
        layout: unpackU8.getBindGroupLayout(0),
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
  // One Params record per chunk, each at its own 256-byte uniform offset.
  const params = new ArrayBuffer(paramBytes)
  const pv = new DataView(params)
  for (let c = 0; c < nChunks; c++) {
    const o = c * UNIFORM_STRIDE
    const rowBlock0 = c * blocksPerChunk
    pv.setUint32(o + 0, nA, true)
    pv.setUint32(o + 4, nB, true)
    pv.setUint32(o + 8, dim4, true)
    pv.setUint32(o + 12, rowBlock0, true)
    pv.setUint32(o + 16, Math.min(blocksPerChunk, totalBlocks - rowBlock0), true)
    pv.setUint32(o + 20, doCols ? 1 : 0, true)
    pv.setUint32(o + 24, c === 0 ? 1 : 0, true)
  }
  device.queue.writeBuffer(paramBuf, 0, params)
  r.stagedBytes += paramBytes

  const activeNn2 = useU8 ? nn2U8 : nn2
  const bindA = useU8 ? 8 : 1
  const bindB = useU8 ? 9 : 2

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
        { binding: 3, resource: { buffer: A.normBuf } },
        { binding: 4, resource: { buffer: B.normBuf } },
        { binding: 5, resource: { buffer: rowOut } },
        { binding: 6, resource: { buffer: colPart } },
      ],
    })
    const enc = device.createCommandEncoder()
    const pass = enc.beginComputePass()
    if (c === 0 && mixedUnpackPass) {
      pass.setPipeline(unpackU8)
      pass.setBindGroup(0, mixedUnpackPass.bgUnpack)
      pass.dispatchWorkgroups(mixedUnpackPass.workgroups)
    }
    pass.setPipeline(activeNn2)
    pass.setBindGroup(0, bgTile)
    pass.dispatchWorkgroups(nBlocks)
    if (doCols) {
      const bgReduce = device.createBindGroup({
        layout: reduce.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: p },
          { binding: 6, resource: { buffer: colPart } },
          { binding: 7, resource: { buffer: colOut } },
        ],
      })
      pass.setPipeline(reduce)
      pass.setBindGroup(0, bgReduce)
      pass.dispatchWorkgroups(Math.ceil(nB / 64))
    }
    pass.end()
    if (c === nChunks - 1) {
      enc.copyBufferToBuffer(rowOut, 0, readBuf, 0, rowBytes)
      if (doCols) enc.copyBufferToBuffer(colOut, 0, readBuf, rowBytes, colBytes)
    }
    // One submit per chunk: the watchdog bound is per submission on some drivers.
    device.queue.submit([enc.finish()])
    r.seq++
  }
  const callSeq = r.seq
  // ── End of synchronous section ─────────────────────────────────────────────

  const releaseAll = () => {
    cleanupInputs()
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
      // A failed upload may have left an invalid cached buffer — drop both sides so a
      // later pair re-uploads rather than failing on the same broken entry forever.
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
  const normsA = A.norms
  const normsB = B.norms
  const top2 = (n, rec0, u, fl) => {
    const t = { best: new Uint32Array(n), s1: new Float32Array(n), s2: new Float32Array(n) }
    for (let i = 0; i < n; i++) {
      const o = (rec0 + i) * 4
      t.best[i] = u[o]
      t.s1[i] = fl[o + 1]
      t.s2[i] = fl[o + 2]
    }
    return t
  }
  let rows
  let cols
  try {
    const mapped = readBuf.getMappedRange(0, readBytes)
    const u = new Uint32Array(mapped)
    const fl = new Float32Array(mapped)
    rows = top2(nA, 0, u, fl)
    cols = doCols ? top2(nB, nA, u, fl) : null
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
