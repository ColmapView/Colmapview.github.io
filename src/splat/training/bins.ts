import {
  type BufferSlice, COMMON, createDynamicPipeline, createFrameBindGroupCache,
  dispatchGaussians, FRAME_BYTES, type KernelContext, type Population,
} from './kernels';
import binning from './bins.wgsl?raw';
import sorting from './binSort.wgsl?raw';

const RUN_SIZE = 1024;
const ALLOC_GROUP = 256;
const SORT_GROUP = 256;
const DISPATCH_BYTES = 16;

export async function createBins(ctx: KernelContext): Promise<{
  bin: (encoder: GPUCommandEncoder, count: Population, width: number, height: number) => void;
  clear: (encoder: GPUCommandEncoder, count: Population, width: number, height: number) => void;
  clearInPass: (pass: GPUComputePassEncoder, frameSlice?: BufferSlice) => void;
  dispatch: (pass: GPUComputePassEncoder, count: Population, frameSlice?: BufferSlice) => void;
  ranges: GPUBuffer;
  pairs: GPUBuffer;
  scratch: GPUBuffer;
}> {
  const { device, capacity, maxTiles, frame, projected, stats } = ctx;
  // The two 8-byte pair banks can each use up to one 128 MiB binding.
  // Even at that size, 512-pair runs plus one tail per tile fit a 1D dispatch.
  const maxPairs = Math.min(capacity * maxTiles, Math.max(131_072, capacity * 24), 1 << 24);
  const levels = 1 + Math.ceil(Math.log2(Math.ceil(capacity / RUN_SIZE)));
  const module = device.createShaderModule({
    label: 'Gaussian tile binning and segmented depth sort',
    code: `${COMMON}
      const GROUP_SIZE = PROJECTION_GROUP;
      const ALLOC_GROUP = ${ALLOC_GROUP}u;
      const SORT_GROUP = ${SORT_GROUP}u;
      const RUN_SIZE = ${RUN_SIZE}u;
      const LEVELS = ${levels}u;
      const MAX_PAIRS = ${maxPairs}u;
      ${binning}
      ${sorting}`,
  });
  const storage = (label: string, size: number, usage = 0) => ctx.createBuffer({
    label, size, usage: GPUBufferUsage.STORAGE | usage,
  });
  const offsets = storage('Tile cursors', (1 + maxTiles) * 4, GPUBufferUsage.COPY_DST);
  const pairs = storage('Depth-sorted Gaussian pairs', maxPairs * 8, GPUBufferUsage.COPY_SRC);
  const ranges = storage('Tile ranges', maxTiles * 8, GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST);
  const dispatch = storage('Tile sort dispatches', levels * DISPATCH_BYTES, GPUBufferUsage.INDIRECT);
  // At most one partial run per tile, plus all complete runs.
  const jobs = storage('Tile sort jobs', (maxTiles + Math.floor(maxPairs / RUN_SIZE)) * 16);
  // Before sorting, the same bank holds one coverage record per live splat.
  // Up to 64 splats, neither merging nor the raster's batch masks need it.
  const scratch = storage('Tile merge scratch', (capacity > 64 ? maxPairs : capacity) * 8);

  const buffers = [frame, projected, offsets, pairs, ranges, stats, dispatch, jobs, scratch];
  const types: GPUBufferBindingType[] = [
    'uniform', 'read-only-storage', 'storage', 'storage', 'storage', 'storage', 'storage', 'storage', 'storage',
  ];
  async function kernel(entryPoint: string, ...bindings: number[]) {
    const hasFrame = bindings[0] === 0;
    const specs = bindings.map(binding => ({
      binding, buffer: buffers[binding], type: types[binding],
      dynamic: binding === 0, size: binding === 0 ? FRAME_BYTES : undefined,
    }));
    const pipeline = hasFrame
      ? await createDynamicPipeline(device, entryPoint, module, entryPoint, specs)
      : await device.createComputePipelineAsync({
        label: entryPoint, layout: 'auto', compute: { module, entryPoint },
      });
    const cache = hasFrame ? createFrameBindGroupCache(device, pipeline, specs, entryPoint) : undefined;
    const staticGroup = !hasFrame ? device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: bindings.map(binding => ({ binding, resource: { buffer: buffers[binding] } })),
    }) : undefined;
    return (pass: GPUComputePassEncoder, frameSlice?: BufferSlice) => {
      pass.setPipeline(pipeline);
      if (cache) {
        pass.setBindGroup(0, cache.get(frameSlice?.buffer ?? frame), [frameSlice?.offset ?? 0]);
      } else {
        pass.setBindGroup(0, staticGroup!);
      }
    };
  }
  const [clearFrame, visit, allocate, sort, merge] = await Promise.all([
    kernel('clearFrame', 0, 2, 5),
    kernel('visitTiles', 0, 1, 2, 3, 8),
    kernel('allocateTiles', 0, 2, 4, 5, 6, 7),
    kernel('sortRuns', 3, 7, 8),
    kernel('mergeRuns', 3, 7, 8),
  ]);

  function clear(encoder: GPUCommandEncoder, count: Population, width: number, height: number) {
    const tiles = Math.ceil(width / 16) * Math.ceil(height / 16);
    if (!count) {
      encoder.clearBuffer(ranges, 0, tiles * 8);
      return;
    }
    encoder.clearBuffer(offsets, 0, (1 + tiles) * 4);
  }

  function clearInPass(pass: GPUComputePassEncoder, frameSlice?: BufferSlice) {
    clearFrame(pass, frameSlice);
    pass.dispatchWorkgroups(1);
  }

  function dispatchBins(pass: GPUComputePassEncoder, count: Population, frameSlice?: BufferSlice) {
    if (!count) return;
    visit(pass, frameSlice);
    dispatchGaussians(pass, count);
    allocate(pass, frameSlice);
    pass.dispatchWorkgroups(1);
    visit(pass, frameSlice);
    dispatchGaussians(pass, count);
    // Only bound the number of merge levels here. The GPU issues zero jobs
    // for levels beyond the longest tile in this frame.
    const bound = typeof count === 'number' ? count : capacity;
    if (bound > 1) {
      sort(pass);
      pass.dispatchWorkgroupsIndirect(dispatch, 0);
      if (bound > RUN_SIZE) {
        merge(pass);
        let offset = DISPATCH_BYTES;
        for (let span = RUN_SIZE; span < bound; span *= 2) {
          pass.dispatchWorkgroupsIndirect(dispatch, offset);
          offset += DISPATCH_BYTES;
        }
      }
    }
  }

  return {
    pairs, ranges, scratch, clear, clearInPass, dispatch: dispatchBins,
    bin(encoder, count, width, height) {
      clear(encoder, count, width, height);
      if (!count) return;
      const pass = encoder.beginComputePass();
      dispatchBins(pass, count);
      pass.end();
    },
  };
}
