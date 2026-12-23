// Chunked CPU → GPU uploads for WebGPU buffers and 8-bit 2D / 2D-array textures.
//
// Why: wgpu (Firefox's WebGPU engine, via gpu-allocator) places every queue.writeBuffer
// and queue.writeTexture staging allocation in a host-visible, device-local Vulkan heap
// (PCIe BAR1) without falling back to host RAM when that heap's VK_EXT_memory_budget
// threshold is reached, and turns a staging OOM inside writeBuffer or writeTexture into
// a lost device. On a discrete GPU without resizable BAR (a ~256 MiB BAR1 window shared
// with other processes, where NVIDIA's Linux driver also subtracts system-wide BAR1
// usage from the reported budget), staging ~25 MiB or more at once loses the device with
// "Out of memory".
//
// Submitting each ≤ 4 MiB slice while the GPU queue is idle lets wgpu reclaim and reuse
// one staging block before the next slice arrives, capping live BAR1 staging without
// waiting on Firefox's 100 ms onSubmittedWorkDone timer.
//
// Worker-only (touches WebGPU objects) — never import from core/*.

export const GPU_UPLOAD_CHUNK_BYTES = 4 * 2 ** 20

function asBytes(data) {
  if (data instanceof Uint8Array) return data
  if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
  return new Uint8Array(data)
}

/**
 * Copy `data` into `buffer` at `bufferOffset` in slices of at most `chunkBytes`,
 * submitting the queue after each slice so staging memory can be reclaimed on an idle
 * queue before the next slice is staged. Returns the number of submissions made.
 */
export function writeBufferChunked(device, buffer, data, bufferOffset = 0, chunkBytes = GPU_UPLOAD_CHUNK_BYTES) {
  const bytes = asBytes(data)
  if (!bytes.byteLength) return 0
  // WebGPU requires writeBuffer byte offsets and sizes to be multiples of 4.
  const step = Math.max(4, Math.floor(chunkBytes / 4) * 4)
  let submits = 0
  for (let off = 0; off < bytes.byteLength; off += step) {
    const len = Math.min(step, bytes.byteLength - off)
    if (len % 4 === 0) {
      device.queue.writeBuffer(buffer, bufferOffset + off, bytes, off, len)
    } else {
      const tail = new Uint8Array(Math.ceil(len / 4) * 4)
      tail.set(bytes.subarray(off, off + len))
      device.queue.writeBuffer(buffer, bufferOffset + off, tail, 0, tail.byteLength)
    }
    device.queue.submit([])
    submits++
  }
  return submits
}

/**
 * Copy one tightly packed 1-byte-per-texel (`r8unorm`) `w × h` plane into `layer` of
 * `texture` in row bands of at most `chunkBytes`, submitting after each band.
 */
export function writeR8TextureLayerChunked(
  device,
  texture,
  data,
  w,
  h,
  layer = 0,
  chunkBytes = GPU_UPLOAD_CHUNK_BYTES,
) {
  if (!(w > 0) || !(h > 0)) return 0
  const bytes = asBytes(data)
  const rowsPerBand = Math.max(1, Math.floor(chunkBytes / w))
  let submits = 0
  for (let y = 0; y < h; y += rowsPerBand) {
    const rows = Math.min(rowsPerBand, h - y)
    device.queue.writeTexture(
      { texture, origin: [0, y, layer] },
      bytes,
      { offset: y * w, bytesPerRow: w, rowsPerImage: rows },
      { width: w, height: rows, depthOrArrayLayers: 1 },
    )
    device.queue.submit([])
    submits++
  }
  return submits
}
