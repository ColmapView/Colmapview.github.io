import { hasMobileSceneBudget } from '../../paging/policy';
import {
  type BufferSlice, COMMON, createComputeKernel,
  dispatchGaussians, FRAME_BYTES, type KernelContext, type Population,
} from './kernels';
import binning from './bins.wgsl?raw';
import sorting from './binSort.wgsl?raw';

const RUN_SIZE = 1024;
const ALLOC_GROUP = 256;
const SORT_GROUP = 256;
const DISPATCH_BYTES = 16;

export type ActiveBatch = {
  ids: GPUBuffer;
  dispatch: GPUBuffer;
};

export async function createBins(ctx: KernelContext): Promise<{
  bin: (encoder: GPUCommandEncoder, count: Population, width: number, height: number) => void;
  clear: (encoder: GPUCommandEncoder, count: Population, width: number, height: number) => void;
  clearInPass: (pass: GPUComputePassEncoder, frameSlice?: BufferSlice, clearStats?: boolean) => void;
  dispatch: (pass: GPUComputePassEncoder, count: Population, frameSlice?: BufferSlice, active?: ActiveBatch) => void;
  ranges: GPUBuffer;
  pairs: GPUBuffer;
  scratch: GPUBuffer;
  tileOrder: GPUBuffer;
  rasterDispatch: GPUBuffer;
}> {
  const { device, capacity, maxTiles, frame, projected, stats, activeIds } = ctx;
  // The two 8-byte pair banks can each use up to one 128 MiB binding.
  // Even at that size, 512-pair runs plus one tail per tile fit a 1D dispatch.
  const bindingLimit = Math.min(device.limits.maxStorageBufferBindingSize, device.limits.maxBufferSize);
  const limitPairs = Math.max(1, Math.floor(bindingLimit / 8));
  const pairCap = hasMobileSceneBudget() ? (1 << 22) : (1 << 24);
  const maxPairs = Math.min(capacity * maxTiles, Math.max(131_072, capacity * 24), pairCap, limitPairs);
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
  const tileOrder = storage('Tile schedule order', maxTiles * 4);
  const rasterDispatch = storage('Raster indirect dispatch', 2 * DISPATCH_BYTES, GPUBufferUsage.INDIRECT | GPUBufferUsage.COPY_DST);

  const buffers = [frame, projected, offsets, pairs, ranges, stats, dispatch, jobs, scratch, tileOrder, rasterDispatch, activeIds];
  const types: GPUBufferBindingType[] = [
    'uniform', 'read-only-storage', 'storage', 'storage', 'storage', 'storage', 'storage', 'storage', 'storage',
    'storage', 'storage', 'read-only-storage',
  ];
  const kernel = (entryPoint: string, bindings: number[], mod = module) =>
    createComputeKernel(
      device,
      mod,
      entryPoint,
      bindings.map(binding => ({
        binding,
        buffer: buffers[binding],
        type: types[binding],
        dynamic: types[binding] === 'uniform',
        size: types[binding] === 'uniform' ? FRAME_BYTES : undefined,
      })),
      frame,
    );
  const [clearFrame, clearCursors, visit, visitActive, allocate, sort, merge] = await Promise.all([
    kernel('clearFrame', [0, 2, 5]),
    ctx.batchViews > 1 ? kernel('clearCursors', [0, 2]) : Promise.resolve(undefined),
    kernel('visitTiles', [0, 1, 2, 3, 8]),
    kernel('visitTilesActive', [0, 1, 2, 3, 8, 11]),
    kernel('allocateTiles', [0, 2, 4, 5, 6, 7, 9, 10]),
    kernel('sortRuns', [3, 7, 8]),
    kernel('mergeRuns', [3, 7, 8]),
  ]);

  function clear(encoder: GPUCommandEncoder, count: Population, width: number, height: number) {
    const tiles = Math.ceil(width / 16) * Math.ceil(height / 16);
    if (!count) {
      encoder.clearBuffer(ranges, 0, tiles * 8);
      encoder.clearBuffer(rasterDispatch, 0, 2 * DISPATCH_BYTES);
      return;
    }
    encoder.clearBuffer(offsets, 0, (1 + tiles) * 4);
  }

  function clearInPass(pass: GPUComputePassEncoder, frameSlice?: BufferSlice, clearStats = true) {
    if (!clearStats && clearCursors) {
      clearCursors(pass, frameSlice);
    } else {
      clearFrame(pass, frameSlice);
    }
    pass.dispatchWorkgroups(1);
  }

  function dispatchBins(pass: GPUComputePassEncoder, count: Population, frameSlice?: BufferSlice, active?: ActiveBatch) {
    if (!count) return;
    if (active && active.ids === activeIds) {
      visitActive(pass, frameSlice);
      pass.dispatchWorkgroupsIndirect(active.dispatch, 0);
      allocate(pass, frameSlice);
      pass.dispatchWorkgroups(1);
      visitActive(pass, frameSlice);
      pass.dispatchWorkgroupsIndirect(active.dispatch, 0);
    } else {
      visit(pass, frameSlice);
      dispatchGaussians(pass, count);
      allocate(pass, frameSlice);
      pass.dispatchWorkgroups(1);
      visit(pass, frameSlice);
      dispatchGaussians(pass, count);
    }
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
    pairs, ranges, scratch, tileOrder, rasterDispatch, clear, clearInPass, dispatch: dispatchBins,
    bin(encoder, count, width, height) {
      clear(encoder, count, width, height);
      if (!count) return;
      const pass = encoder.beginComputePass();
      dispatchBins(pass, count);
      pass.end();
    },
  };
}
