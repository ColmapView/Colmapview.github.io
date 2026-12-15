import { COMMON, dispatchGaussians, type KernelContext, type Population } from './kernels';
import binning from './bins.wgsl?raw';
import sorting from './binSort.wgsl?raw';

const RUN_SIZE = 512;
const DISPATCH_BYTES = 16;

export async function createBins(ctx: KernelContext): Promise<{
  bin: (encoder: GPUCommandEncoder, count: Population, width: number, height: number) => void;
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
  async function kernel(entryPoint: string, ...bindings: number[]) {
    const pipeline = await device.createComputePipelineAsync({
      label: entryPoint, layout: 'auto', compute: { module, entryPoint },
    });
    const group = device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: bindings.map(binding => ({ binding, resource: { buffer: buffers[binding] } })),
    });
    return (pass: GPUComputePassEncoder) => {
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, group);
    };
  }
  const [visit, allocate, sort, merge] = await Promise.all([
    kernel('visitTiles', 0, 1, 2, 3, 8),
    kernel('allocateTiles', 0, 2, 4, 5, 6, 7),
    kernel('sortRuns', 3, 7, 8),
    kernel('mergeRuns', 3, 7, 8),
  ]);

  return {
    pairs, ranges, scratch,
    bin(encoder, count, width, height) {
      const tiles = Math.ceil(width / 16) * Math.ceil(height / 16);
      if (!count) {
        encoder.clearBuffer(ranges, 0, tiles * 8);
        return;
      }
      encoder.clearBuffer(offsets, 0, (1 + tiles) * 4);
      const pass = encoder.beginComputePass();
      visit(pass);
      dispatchGaussians(pass, count);
      allocate(pass);
      pass.dispatchWorkgroups(1);
      visit(pass);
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
      pass.end();
    },
  };
}
