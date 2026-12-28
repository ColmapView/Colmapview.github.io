import { STATS_BYTES } from './kernels';

// A viewer draw can land behind both the current batch and its lookahead.
const INTERACTIVE_BATCH_MS = 24;
const GPU_BATCH_MS = 120;
// Without timestamps we also pay for preview and map delivery. Leave enough
// headroom to grow past one step even when the callback alone takes ~100 ms.
const WALL_BATCH_MS = 200;
const MOBILE_WALL_BATCH_MS = 60;

export function createBatchSizer(capacity: number, interactive = false, mobile = false) {
  const gpuTarget = interactive || mobile ? INTERACTIVE_BATCH_MS : GPU_BATCH_MS;
  const wallTarget = mobile ? MOBILE_WALL_BATCH_MS : WALL_BATCH_MS;
  let size = 1;
  let previousSteps = 0;
  let previousMs = 0;

  return (steps: number, intervalMs: number, gpuMs?: number) => {
    // Two maps can arrive together. Their combined retirement interval gives
    // a throughput estimate and bounds either batch's GPU time (plus rounding).
    const windowMs = intervalMs + previousMs;
    const timed = gpuMs !== undefined && gpuMs > 0 && gpuMs <= windowMs + 1;
    const msPerStep = timed ? gpuMs / steps : Math.max(1, windowMs) / (steps + previousSteps);
    previousSteps = steps;
    previousMs = intervalMs;

    // Warm up quickly with real GPU timings, probe more gradually without
    // them, and never let one unusually expensive view empty the pipeline.
    const wanted = Math.round((timed ? gpuTarget : wallTarget) / msPerStep);
    const minimum = Math.max(1, Math.floor(size / 2));
    const growthCap = timed && !mobile ? 4 : 2;
    size = Math.min(capacity, size * growthCap, Math.max(minimum, wanted));
    return size;
  };
}

export function createBatchTimer(device: GPUDevice) {
  if (!device.features.has('timestamp-query')) return;
  const bytes = 2 * BigUint64Array.BYTES_PER_ELEMENT;
  const querySet = device.createQuerySet({ type: 'timestamp', count: 2 });
  const result = device.createBuffer({
    label: 'Training timestamps', size: bytes, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC,
  });
  return {
    bytes,
    begin: { timestampWrites: { querySet, beginningOfPassWriteIndex: 0 } },
    end: { timestampWrites: { querySet, endOfPassWriteIndex: 1 } },
    resolve(encoder: GPUCommandEncoder, readback: GPUBuffer) {
      // Queue order protects both resources: only the mapped copies overlap.
      encoder.resolveQuerySet(querySet, 0, 2, result, 0);
      encoder.copyBufferToBuffer(result, 0, readback, STATS_BYTES, bytes);
    },
    elapsedMs(buffer: ArrayBuffer) {
      const times = new BigUint64Array(buffer, STATS_BYTES, 2);
      if (times[0] !== 0n) return Number(times[1] - times[0]) / 1e6;
    },
    destroy() {
      result.destroy();
      querySet.destroy();
    },
  };
}
