import { performance as timing } from 'node:perf_hooks';
import { describe, expect, it, vi } from 'vitest';
import { buildImage } from '../../test/builders/colmapBuilders';
import { augmentSeeds, planStereoOverlap, planStereoPhotos } from './stereo';

type Photo = { view: { width: number; height: number } };
type Triplet = [Photo, Photo, Photo];

function photo(width = 80, height = 60): Photo {
  return { view: { width, height } };
}

// Replay the queue in order. Check the camera bindings only after all three
// writes, when overwriting a layer still needed by this triplet would show up.
function replay(triplets: Triplet[], budget: number, maxLayers = 256) {
  const pairs = triplets.map(([anchor, partner, witness]) => ({ anchor, partner, witness }));
  const plan = planStereoPhotos(pairs, budget, maxLayers);
  const layers = new Array<Photo>(plan.layers);
  const uploads: Photo[] = [];
  for (const [i, cameras] of triplets.entries()) {
    for (const [r, camera] of cameras.entries()) {
      const { layer, upload } = plan.uses[3 * i + r];
      expect(layer).toBeGreaterThanOrEqual(0);
      expect(layer).toBeLessThan(plan.layers);
      if (upload) {
        layers[layer] = camera;
        uploads.push(camera);
      }
    }
    for (const [r, camera] of cameras.entries()) {
      expect(layers[plan.uses[3 * i + r].layer]).toBe(camera);
    }
  }
  return { plan, uploads };
}

describe('stereo overlap', () => {
  const seeds = new Float32Array([0, 0, 3, 1, 1, 1]);

  it('requests only the aligned triplet but includes the backward-facing camera in the extent', () => {
    // Optical centers -1, 8, 0, 1. The first camera has 90 degrees of roll.
    const images = [
      buildImage({ qvec: [2, 0, 0, 2], tvec: [0, 1, 0] }),
      buildImage({ qvec: [0, 0, 1, 0], tvec: [8, 0, 0] }),
      buildImage(),
      buildImage({ tvec: [-1, 0, 0] }),
    ];
    const plan = planStereoOverlap(images, seeds);
    expect(plan?.indices).toEqual([0, 2, 3]);
    expect(plan?.extent).toBeCloseTo(6.6);
  });

  it('keeps rotation-only witnesses for the distant shell but skips identical poses', () => {
    const images = [0, -1, 1].map(y => buildImage({ qvec: [10, 0, y, 0] }));
    images.push(buildImage({ qvec: [0, 0, 1, 0] }));
    const plan = planStereoOverlap(images, seeds);
    expect(plan?.indices).toEqual([0, 1, 2]);
    expect(plan?.extent).toBe(3);
    expect(planStereoOverlap(images.map(() => buildImage()), seeds)).toBeUndefined();
  });

  it('leaves decoding in order when every image is needed or a registration is invalid', () => {
    const triplet = [-1, 0, 1].map(x => buildImage({ tvec: [x, 0, 0] }));
    expect(planStereoOverlap([...triplet, buildImage({ tvec: [2, 0, 0] })], seeds)).toBeUndefined();
    expect(planStereoOverlap([...triplet, buildImage({ qvec: [0, 0, 0, 0] })], seeds)).toBeUndefined();
    expect(planStereoOverlap([...triplet, buildImage({ tvec: [0, 0, 1e50] })], seeds)).toBeUndefined();
  });
});

describe('stereo texture layers', () => {
  it('uploads a photo only once across role changes and reuses dead layers for unrelated views', () => {
    const a = photo(140, 80), b = photo(60, 160), c = photo(), d = photo(), e = photo(), f = photo();
    const bytes = 140 * 160 * 6;
    const { plan, uploads } = replay([[a, b, c], [d, e, b], [c, d, a], [f, a, d]], 20 * bytes);
    expect(plan).toMatchObject({ width: 140, height: 160, layerBytes: bytes, layers: 5, uniquePhotos: 6 });
    expect(uploads).toHaveLength(6);
    expect(new Set(uploads).size).toBe(6);
  });

  it('evicts the farthest future photo rather than re-uploading a nearer one', () => {
    const a = photo(), b = photo(), c = photo(), d = photo(), e = photo();
    const { plan, uploads } = replay([[a, b, c], [d, a, e], [b, d, e], [c, b, d]], 80 * 60 * 6 * 20, 4);
    expect(plan.layers).toBe(4);
    expect(uploads).toHaveLength(6);
    expect(uploads[5]).toBe(c);
  });

  it('pins pending partner and witness layers even when the new anchor misses in a three-layer cache', () => {
    const a = photo(60, 80), b = photo(), c = photo(), d = photo(), e = photo();
    const { plan, uploads } = replay([[a, b, c], [d, c, a], [a, e, d], [b, d, e]], 80 * 80 * 6 * 4 - 1);
    expect(plan.layers).toBe(3);
    expect(uploads).toHaveLength(6);
    expect(uploads[5]).toBe(b);
  });

  it('does not allocate one layer per photograph for disjoint triplets', () => {
    const triplets = Array.from({ length: 28 }, (): Triplet => [photo(), photo(), photo()]);
    const { plan } = replay(triplets, 80 * 60 * 6 * 100);
    expect(plan.layers).toBe(3);
  });

  it('rejects a budget that fits the source pixels but not even one padded rig', () => {
    const pair = { anchor: photo(60, 80), partner: photo(), witness: photo() };
    expect(() => planStereoPhotos([pair], 80 * 60 * 6 * 3, 256)).toThrow(/budget/);
  });
});

describe('runStereo multi-batch flush ordering', () => {
  it('never calls queue.writeTexture on a layer referenced by an unsubmitted triplet before queue.submit', async ({ onTestFinished }) => {
    const GPUBufferUsageMock = {
      MAP_READ: 1, COPY_SRC: 4, COPY_DST: 8, INDEX: 16, VERTEX: 32, UNIFORM: 64, STORAGE: 128, INDIRECT: 256,
    };
    const GPUTextureUsageMock = {
      COPY_SRC: 1, COPY_DST: 2, TEXTURE_BINDING: 4, STORAGE_BINDING: 8, RENDER_ATTACHMENT: 16,
    };
    vi.stubGlobal('performance', timing);
    vi.stubGlobal('GPUBufferUsage', GPUBufferUsageMock);
    vi.stubGlobal('GPUTextureUsage', GPUTextureUsageMock);
    vi.stubGlobal('GPUShaderStage', { VERTEX: 1, FRAGMENT: 2, COMPUTE: 4 });
    vi.stubGlobal('GPUMapMode', { READ: 1, WRITE: 2 });
    onTestFinished(() => {
      timing.clearMeasures('colmap-gaussian-stereo');
      vi.unstubAllGlobals();
    });

    const RIG_WORDS = 3 * 20 + 8;
    const RIG_STRIDE_BYTES = 512; // ceil(68 * 4 / 256) * 256
    const RIG_STRIDE_WORDS = RIG_STRIDE_BYTES / 4;

    let rigWords = new Uint32Array(0);
    let nextTriplet = 0;
    let coveredBuffer: unknown;
    const unsubmittedLayers = new Set<number>();
    const violations: string[] = [];
    let submitCount = 0;
    let fenceCount = 0;
    let writeTextureCount = 0;
    let lumaPassCount = 0;

    const queue = {
      writeBuffer: vi.fn((buffer: { label?: string }, _offset: number, data: ArrayBufferLike) => {
        if (buffer.label === 'Stereo cameras') {
          const copy = new Uint8Array(data.byteLength);
          copy.set(new Uint8Array(data));
          rigWords = new Uint32Array(copy.buffer);
        }
      }),
      writeTexture: vi.fn((dest: { origin?: number[] }) => {
        const layer = dest.origin?.[2] ?? -1;
        writeTextureCount++;
        if (unsubmittedLayers.has(layer)) {
          violations.push(`writeTexture #${writeTextureCount} overwrote unsubmitted layer ${layer} before submit #${submitCount + 1}`);
        }
      }),
      submit: vi.fn(() => {
        submitCount++;
        unsubmittedLayers.clear();
      }),
      onSubmittedWorkDone: vi.fn(() => {
        fenceCount++;
        return Promise.resolve(undefined);
      }),
    };

    const device = {
      limits: {
        maxTextureArrayLayers: 4,
        minUniformBufferOffsetAlignment: 256,
      },
      queue,
      createBuffer: vi.fn((desc: { label?: string; size: number }) => {
        const backing = new ArrayBuffer(desc.size);
        const buf = {
          label: desc.label,
          size: desc.size,
          destroy: vi.fn(),
          mapAsync: vi.fn(() => Promise.resolve()),
          getMappedRange: vi.fn(() => backing),
        };
        if (desc.label === 'Sparse coverage') coveredBuffer = buf;
        return buf;
      }),
      createTexture: vi.fn(() => ({
        createView: vi.fn(() => ({})),
        destroy: vi.fn(),
      })),
      createSampler: vi.fn(() => ({})),
      createShaderModule: vi.fn(() => ({})),
      createBindGroupLayout: vi.fn(() => ({})),
      createPipelineLayout: vi.fn(() => ({})),
      createBindGroup: vi.fn(() => ({})),
      createRenderPipelineAsync: vi.fn(async () => ({})),
      createComputePipelineAsync: vi.fn(async () => ({})),
      createCommandEncoder: vi.fn(() => ({
        beginRenderPass: vi.fn(() => {
          lumaPassCount++;
          return {
            setPipeline: vi.fn(),
            setBindGroup: vi.fn(),
            setViewport: vi.fn(),
            setScissorRect: vi.fn(),
            draw: vi.fn(),
            end: vi.fn(),
          };
        }),
        clearBuffer: vi.fn((target: unknown) => {
          if (target === coveredBuffer) {
            const base = nextTriplet * RIG_STRIDE_WORDS;
            for (let r = 0; r < 3; r++) {
              unsubmittedLayers.add(rigWords[base + r * 20 + 18]);
            }
            nextTriplet++;
          }
        }),
        beginComputePass: vi.fn(() => ({
          setPipeline: vi.fn(),
          setBindGroup: vi.fn(),
          dispatchWorkgroups: vi.fn(),
          dispatchWorkgroupsIndirect: vi.fn(),
          end: vi.fn(),
        })),
        copyBufferToBuffer: vi.fn(),
        finish: vi.fn(() => ({})),
      })),
    } as unknown as GPUDevice;

    // 16 views along a baseline with maxTextureArrayLayers=4 guarantees repeated
    // layer reuse and forces pendingBytes > pendingLimit (12 * layerBytes) flushes.
    const views = Array.from({ length: 16 }, (_, i) => ({
      width: 8,
      height: 8,
      rgba: new Uint8Array(8 * 8 * 4).fill(i),
      camera: new Float32Array([
        1, 0, 0, -i * 0.1,
        0, 1, 0, 0,
        0, 0, 1, 0,
        8, 8, 4, 4,
      ]),
    }));
    expect(RIG_WORDS).toBe(68);
    await augmentSeeds(
      device,
      { views, seeds: new Float32Array([0, 0, 10, 1, 1, 1]), extent: 2 },
      new AbortController().signal,
    );

    expect(nextTriplet).toBeGreaterThanOrEqual(12);
    expect(fenceCount).toBeGreaterThan(0);
    expect(submitCount).toBeGreaterThan(1);
    expect(writeTextureCount).toBeGreaterThan(12);
    expect(lumaPassCount).toBe(writeTextureCount);
    expect(violations).toEqual([]);
  });

  it('caps mobile anchors to 16, flushes at most every 2 triplets, and respects maxAdded', async ({ onTestFinished }) => {
    const GPUBufferUsageMock = {
      MAP_READ: 1, COPY_SRC: 4, COPY_DST: 8, INDEX: 16, VERTEX: 32, UNIFORM: 64, STORAGE: 128, INDIRECT: 256,
    };
    const GPUTextureUsageMock = {
      COPY_SRC: 1, COPY_DST: 2, TEXTURE_BINDING: 4, STORAGE_BINDING: 8, RENDER_ATTACHMENT: 16,
    };
    vi.stubGlobal('performance', timing);
    vi.stubGlobal('GPUBufferUsage', GPUBufferUsageMock);
    vi.stubGlobal('GPUTextureUsage', GPUTextureUsageMock);
    vi.stubGlobal('GPUShaderStage', { VERTEX: 1, FRAGMENT: 2, COMPUTE: 4 });
    vi.stubGlobal('GPUMapMode', { READ: 1, WRITE: 2 });
    vi.stubGlobal('navigator', { userAgent: 'iPhone OS 26_0 Mobile' });
    onTestFinished(() => {
      timing.clearMeasures('colmap-gaussian-stereo');
      vi.unstubAllGlobals();
    });

    let coveredBuffer: unknown;
    let tripletsSinceSubmit = 0;
    let maxTripletsInSubmit = 0;
    let totalTriplets = 0;
    const device = {
      limits: { maxTextureArrayLayers: 64, minUniformBufferOffsetAlignment: 256 },
      queue: {
        writeBuffer: vi.fn(),
        writeTexture: vi.fn(),
        submit: vi.fn(() => {
          maxTripletsInSubmit = Math.max(maxTripletsInSubmit, tripletsSinceSubmit);
          tripletsSinceSubmit = 0;
        }),
        onSubmittedWorkDone: vi.fn(() => Promise.resolve(undefined)),
      },
      createBuffer: vi.fn((desc: { label?: string; size: number }) => {
        const backing = new ArrayBuffer(desc.size);
        const buf = {
          label: desc.label,
          size: desc.size,
          destroy: vi.fn(),
          mapAsync: vi.fn(() => Promise.resolve()),
          getMappedRange: vi.fn(() => backing),
        };
        if (desc.label === 'Sparse coverage') coveredBuffer = buf;
        return buf;
      }),
      createTexture: vi.fn(() => ({ createView: vi.fn(() => ({})), destroy: vi.fn() })),
      createSampler: vi.fn(() => ({})),
      createShaderModule: vi.fn(() => ({})),
      createBindGroupLayout: vi.fn(() => ({})),
      createPipelineLayout: vi.fn(() => ({})),
      createBindGroup: vi.fn(() => ({})),
      createRenderPipelineAsync: vi.fn(async () => ({})),
      createComputePipelineAsync: vi.fn(async () => ({})),
      createCommandEncoder: vi.fn(() => ({
        beginRenderPass: vi.fn(() => ({
          setPipeline: vi.fn(), setBindGroup: vi.fn(), setViewport: vi.fn(), setScissorRect: vi.fn(), draw: vi.fn(), end: vi.fn(),
        })),
        clearBuffer: vi.fn((target: unknown) => {
          if (target === coveredBuffer) {
            tripletsSinceSubmit++;
            totalTriplets++;
          }
        }),
        beginComputePass: vi.fn(() => ({
          setPipeline: vi.fn(), setBindGroup: vi.fn(), dispatchWorkgroups: vi.fn(), dispatchWorkgroupsIndirect: vi.fn(), end: vi.fn(),
        })),
        copyBufferToBuffer: vi.fn(),
        finish: vi.fn(() => ({})),
      })),
    } as unknown as GPUDevice;

    const views = Array.from({ length: 24 }, (_, i) => ({
      width: 8, height: 8, rgba: new Uint8Array(8 * 8 * 4),
      camera: new Float32Array([1, 0, 0, -i * 0.1, 0, 1, 0, 0, 0, 0, 1, 0, 8, 8, 4, 4]),
    }));
    const sparse = new Float32Array([0, 0, 10, 1, 1, 1]);
    const skipped = await augmentSeeds(device, { views, seeds: sparse, extent: 2 }, new AbortController().signal, 0);
    expect(skipped.seeds).toBe(sparse);
    expect(totalTriplets).toBe(0);

    await augmentSeeds(device, { views, seeds: sparse, extent: 2 }, new AbortController().signal, 50);
    expect(totalTriplets).toBeLessThanOrEqual(16);
    expect(totalTriplets).toBeGreaterThan(2);
    expect(maxTripletsInSubmit).toBeLessThanOrEqual(2);
  });

  it('skips convertLuma render passes on layers used solely by maxDepth === 0 triplets', async ({ onTestFinished }) => {
    const GPUBufferUsageMock = {
      MAP_READ: 1, COPY_SRC: 4, COPY_DST: 8, INDEX: 16, VERTEX: 32, UNIFORM: 64, STORAGE: 128, INDIRECT: 256,
    };
    const GPUTextureUsageMock = {
      COPY_SRC: 1, COPY_DST: 2, TEXTURE_BINDING: 4, STORAGE_BINDING: 8, RENDER_ATTACHMENT: 16,
    };
    vi.stubGlobal('performance', timing);
    vi.stubGlobal('GPUBufferUsage', GPUBufferUsageMock);
    vi.stubGlobal('GPUTextureUsage', GPUTextureUsageMock);
    vi.stubGlobal('GPUShaderStage', { VERTEX: 1, FRAGMENT: 2, COMPUTE: 4 });
    vi.stubGlobal('GPUMapMode', { READ: 1, WRITE: 2 });
    onTestFinished(() => {
      timing.clearMeasures('colmap-gaussian-stereo');
      vi.unstubAllGlobals();
    });

    let lumaPassCount = 0;
    let writeTextureCount = 0;
    const device = {
      limits: { maxTextureArrayLayers: 16, minUniformBufferOffsetAlignment: 256 },
      queue: {
        writeBuffer: vi.fn(),
        writeTexture: vi.fn(() => { writeTextureCount++; }),
        submit: vi.fn(),
        onSubmittedWorkDone: vi.fn(() => Promise.resolve(undefined)),
      },
      createBuffer: vi.fn((desc: { label?: string; size: number }) => {
        const backing = new ArrayBuffer(desc.size);
        return {
          label: desc.label,
          size: desc.size,
          destroy: vi.fn(),
          mapAsync: vi.fn(() => Promise.resolve()),
          getMappedRange: vi.fn(() => backing),
        };
      }),
      createTexture: vi.fn(() => ({ createView: vi.fn(() => ({})), destroy: vi.fn() })),
      createSampler: vi.fn(() => ({})),
      createShaderModule: vi.fn(() => ({})),
      createBindGroupLayout: vi.fn(() => ({})),
      createPipelineLayout: vi.fn(() => ({})),
      createBindGroup: vi.fn(() => ({})),
      createRenderPipelineAsync: vi.fn(async () => ({})),
      createComputePipelineAsync: vi.fn(async () => ({})),
      createCommandEncoder: vi.fn(() => ({
        beginRenderPass: vi.fn(() => {
          lumaPassCount++;
          return {
            setPipeline: vi.fn(), setBindGroup: vi.fn(), setViewport: vi.fn(), setScissorRect: vi.fn(), draw: vi.fn(), end: vi.fn(),
          };
        }),
        clearBuffer: vi.fn(),
        beginComputePass: vi.fn(() => ({
          setPipeline: vi.fn(), setBindGroup: vi.fn(), dispatchWorkgroups: vi.fn(), dispatchWorkgroupsIndirect: vi.fn(), end: vi.fn(),
        })),
        copyBufferToBuffer: vi.fn(),
        finish: vi.fn(() => ({})),
      })),
    } as unknown as GPUDevice;

    // Rotation-only views (coincident camera centers -> maxDepth === 0 for all triplets).
    const makeRotatedView = (yawRad: number) => {
      const c = Math.cos(yawRad), s = Math.sin(yawRad);
      return {
        width: 8, height: 8, rgba: new Uint8Array(8 * 8 * 4),
        camera: new Float32Array([c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0, 8, 8, 4, 4]),
      };
    };
    const views = [makeRotatedView(-0.2), makeRotatedView(0), makeRotatedView(0.2)];
    await augmentSeeds(device, { views, seeds: new Float32Array([0, 0, 3, 1, 1, 1]), extent: 3 }, new AbortController().signal);
    expect(writeTextureCount).toBe(3);
    expect(lumaPassCount).toBe(0);
  });
});
