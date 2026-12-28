// WebGPU device lifecycle for the compute worker. Lazy singleton that mirrors the
// wasm init pattern (`siftReady ??= initSift()`): the first caller acquires an
// adapter + device, everyone after reuses it. Worker-only — this touches
// `navigator.gpu`, so it must never be imported from `core/*` (which stays
// pure/DOM-free). Returns null whenever GPU is unavailable so callers can fall
// back to the WASM path.

let devicePromise = null
// The browser's reason for the last device it lost ({ reason, message }), kept after the
// device itself is dropped, so a later error can say why the GPU went away.
let lastLoss = null

let lossWaiters = []

/** "; device lost (<reason>: <message>)" for an error message, or '' if none was lost. */
export function lossDetail() {
  if (!lastLoss) return ''
  return `; device lost (${lastLoss.reason || 'unknown'}${lastLoss.message ? `: ${lastLoss.message}` : ''})`
}

/**
 * lossDetail() once the browser has said why, waiting up to `ms`: a failed readback can
 * reject before the device's `lost` promise settles.
 */
export async function lossDetailSoon(ms = 250) {
  if (!lastLoss) await new Promise((done) => (lossWaiters.push(done), setTimeout(done, ms)))
  return lossDetail()
}

// Cheap synchronous probe — is the WebGPU API even present?
export function isGpuAvailable() {
  return typeof navigator !== 'undefined' && !!navigator.gpu
}

// Resolve to { device, adapter, info, limits } or null. Cached; safe to call per
// depth-map run. On device loss the cache is dropped so the next call re-inits
// (or, if the GPU is gone for good, falls back to WASM).
// A failed acquisition (no adapter, the device refused) is tried again once
// RETRY_AFTER_MS has passed: the GPU may come back (its process restarting after a loss),
// and a worker lives for the session. Not on every call, so a machine without a usable
// GPU does not ask for an adapter per image.
const RETRY_AFTER_MS = 30_000
let failedAt = 0
export function ensureDevice({ now = Date.now } = {}) {
  if (!isGpuAvailable()) return Promise.resolve(null)
  if (devicePromise && failedAt && now() - failedAt >= RETRY_AFTER_MS) devicePromise = null
  if (!devicePromise) {
    failedAt = 0
    devicePromise = initDevice().then((state) => {
      if (!state) failedAt = now()
      return state
    })
  }
  return devicePromise
}

async function initDevice() {
  try {
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' })
    if (!adapter) return null

    // Ask for the adapter's *maximum* buffer limits. The defaults (128 MiB
    // storage-binding / 256 MiB buffer) are tiny next to what discrete/Apple GPUs
    // actually support (often multiple GB), and depth-map state scales with
    // pixels (npix×16 B) — at maxDim≈5000 the state buffer alone is ~380 MB and
    // would blow the default cap. Requesting up to `adapter.limits` is always
    // valid (those values are the supported maxima).
    // maxTextureDimension2D joins the buffer limits: the depth-map backend uploads
    // each image as an r8unorm texture, so a working raster wider/taller than the
    // (default 8192) texture cap fails in createTexture. Raise it to the adapter max
    // so large film scans work, and let computeDepthMapGPU pre-flight against it.
    const requiredLimits = {}
    for (const k of ['maxBufferSize', 'maxStorageBufferBindingSize', 'maxTextureDimension2D']) {
      const v = adapter.limits?.[k]
      if (typeof v === 'number') requiredLimits[k] = v
    }
    const requiredFeatures = []
    if (adapter.features?.has?.('subgroups')) requiredFeatures.push('subgroups')
    if (adapter.features?.has?.('shader-f16')) requiredFeatures.push('shader-f16')

    let device
    try {
      device = await adapter.requestDevice(
        requiredFeatures.length ? { requiredLimits, requiredFeatures } : { requiredLimits },
      )
    } catch (featErr) {
      if (!requiredFeatures.length) throw featErr
      console.warn?.('WebGPU optional features rejected; retrying without optional features', featErr)
      device = await adapter.requestDevice({ requiredLimits })
    }
    lastLoss = null // a new device: an earlier loss no longer explains its errors

    // Drop the cached promise if this device is lost, so ensureDevice() re-inits.
    // (Ignore the 'destroyed' reason — that's our own teardown, not a failure.)
    const state = {
      device,
      adapter,
      info: {},
      limits: device.limits,
      isFallback: !!adapter.isFallbackAdapter,
      lossInfo: null,
      hasDp4a: Boolean(navigator.gpu?.wgslLanguageFeatures?.has?.('packed_4x8_integer_dot_product')),
      hasSubgroups: Boolean(device.features?.has?.('subgroups')),
      hasF16: Boolean(device.features?.has?.('shader-f16')),
    }
    device.lost.then((info) => {
      state.lossInfo = info ?? { reason: 'unknown', message: 'WebGPU device lost without details' }
      if (info?.reason !== 'destroyed') {
        lastLoss = state.lossInfo
        for (const done of lossWaiters.splice(0)) done()
      }
      if (info?.reason !== 'destroyed') devicePromise = null
    })

    // Adapter identity (vendor/architecture) for the diagnostic log. The API has
    // moved from requestAdapterInfo() to a plain `.info` getter; support both.
    let info = {}
    try {
      info = adapter.info ?? (adapter.requestAdapterInfo ? await adapter.requestAdapterInfo() : {})
    } catch {
      /* info is best-effort */
    }

    state.info = info
    return state
  } catch (err) {
    // Keep acquisition failures inspectable by callers in browser logs. There is no
    // device to cache here, so the public contract remains null → CPU fallback.
    console.warn?.('WebGPU device acquisition failed', err)
    // Any failure (no adapter, device request rejected) → treat as "no GPU".
    return null
  }
}
