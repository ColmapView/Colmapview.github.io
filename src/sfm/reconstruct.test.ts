import { describe, it, expect, vi } from 'vitest';
import type { MediaLayer, SfmSessionLayer } from '../store/core/sceneLayers';
import { createOpfsOverlayMount } from '../vfs/opfsOverlayMount';
import type { VfsPath } from '../vfs/types';
import {
  classifyExtendImages,
  filterExtendPairs,
  validateExtendSession,
} from './extend';
import type { SfmBaseSnapshot } from './extend';
import type { PreparedSfmMediaResult } from './inputs';
import {
  extractSolvedDistortion,
  extendSfmReconstruction,
  hasSequentialCaptureOrder,
  planBridgeRepairPairs,
  runSfmReconstruction,
} from './reconstruct';
import { runDetectSiftWithRetry } from './detect.worker';
import { DEFAULT_SFM_SETTINGS, computeDetectFingerprint } from './settings';
import type { SerializedReconstructResult } from './sfm.worker';
import {
  SIFT_DESC_LEN,
  SIFT_FLAT_STRIDE,
  SIFT_KP_STRIDE,
  backMapCenterAligned,
  computeDetectScale,
  featureRecordToKeypointSet,
  parseSiftFlatBuffer,
  planPairStrategy,
} from './siftParse';
import type { SfmFeatureRecord } from './types';
import { createSfmWorkerPool } from './workerPool';
import type { SfmWorkerPool, WorkerLike } from './workerPool';

const mockPrepareSfmMediaMetadata = vi.hoisted(() =>
  vi.fn<typeof import('./inputs').prepareSfmMediaMetadata>(),
);

const mockTranslateMaskToWebSfmLut = vi.hoisted(() =>
  vi.fn<typeof import('./maskTranslate').translateMaskToWebSfmLut>(),
);

vi.mock('./inputs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./inputs')>();
  return {
    ...actual,
    prepareSfmMediaMetadata: mockPrepareSfmMediaMetadata,
  };
});

vi.mock('./maskTranslate', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./maskTranslate')>();
  mockTranslateMaskToWebSfmLut.mockImplementation(actual.translateMaskToWebSfmLut);
  return {
    ...actual,
    translateMaskToWebSfmLut: mockTranslateMaskToWebSfmLut,
  };
});

function makeFlatBuffer(
  entries: readonly {
    x: number;
    y: number;
    scale: number;
    response: number;
    angle: number;
    desc: readonly number[] | Float32Array;
  }[],
  rawFound = 999,
  suppressed = 42,
): Float32Array {
  const buf = new Float32Array(entries.length * SIFT_FLAT_STRIDE + 2);
  entries.forEach((entry, i) => {
    const base = i * SIFT_FLAT_STRIDE;
    buf[base] = entry.x;
    buf[base + 1] = entry.y;
    buf[base + 2] = entry.scale;
    buf[base + 3] = entry.response;
    buf[base + 4] = entry.angle;
    for (let d = 0; d < SIFT_DESC_LEN; d++) {
      buf[base + SIFT_KP_STRIDE + d] = entry.desc[d] ?? 0;
    }
  });
  buf[buf.length - 2] = rawFound;
  buf[buf.length - 1] = suppressed;
  return buf;
}

class MockWorker implements WorkerLike {
  onmessage: ((event: MessageEvent<unknown>) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  terminated = false;
  readonly messages: unknown[] = [];
  private readonly handler: (msg: Record<string, unknown>, worker: MockWorker) => void;

  constructor(handler: (msg: Record<string, unknown>, worker: MockWorker) => void) {
    this.handler = handler;
  }

  postMessage(message: unknown): void {
    this.messages.push(message);
    const msg = message as Record<string, unknown>;
    queueMicrotask(() => {
      if (this.terminated) return;
      this.handler(msg, this);
    });
  }

  emit(data: unknown): void {
    if (this.terminated) return;
    this.onmessage?.({ data } as MessageEvent<unknown>);
  }

  terminate(): void {
    this.terminated = true;
  }
}

function makeBaseSession(overrides: Partial<SfmSessionLayer> = {}): SfmSessionLayer {
  const snapshot: SfmBaseSnapshot = {
    cameras: [
      {
        uuid: 'cam-a',
        R: [
          [1, 0, 0],
          [0, 1, 0],
          [0, 0, 1],
        ],
        t: [0, 0, 0],
        K: { fx: 1000, fy: 1000, cx: 500, cy: 400 },
      },
      {
        uuid: 'cam-b',
        R: [
          [1, 0, 0],
          [0, 1, 0],
          [0, 0, 1],
        ],
        t: [1, 0, 0],
        K: { fx: 1000, fy: 1000, cx: 500, cy: 400 },
      },
    ],
    points: {
      pos: new Float64Array([0, 0, 5]),
      col: new Uint8Array([100, 120, 140]),
      colorMask: new Uint8Array([1]),
      viewUuids: ['cam-a', 'cam-b'],
      vcount: new Uint32Array([2]),
      vcam: new Uint32Array([0, 1]),
      vkp: new Uint32Array([0, 0]),
      vx: new Float32Array([500, 490]),
      vy: new Float32Array([400, 400]),
    },
    summary: {},
    calibration: null,
  };

  return {
    opfsDirectoryName: 'sfm-cache-test',
    detectSettingsFingerprint: computeDetectFingerprint(DEFAULT_SFM_SETTINGS),
    settings: { ...DEFAULT_SFM_SETTINGS },
    uuidToPath: new Map([
      ['cam-a', 'images/a.jpg' as VfsPath],
      ['cam-b', 'images/b.jpg' as VfsPath],
    ]),
    pathToUuid: new Map([
      ['images/a.jpg' as VfsPath, 'cam-a'],
      ['images/b.jpg' as VfsPath, 'cam-b'],
    ]),
    baseSnapshot: snapshot,
    secondaryModels: [],
    extendable: true,
    ...overrides,
  };
}

describe('siftParse', () => {
  it('computes center-aligned back-mapping accurately', () => {
    expect(backMapCenterAligned(0, 1)).toBeCloseTo(0, 12);
    expect(backMapCenterAligned(10, 1)).toBeCloseTo(10, 12);
    // At scale 0.5, pixel center 0 maps to ((0 + 0.5) / 0.5) - 0.5 = 0.5
    expect(backMapCenterAligned(0, 0.5)).toBeCloseTo(0.5, 12);
    // Pixel center 3.5 maps to ((3.5 + 0.5) / 0.5) - 0.5 = 7.5
    expect(backMapCenterAligned(3.5, 0.5)).toBeCloseTo(7.5, 12);
  });

  it('computes detect scale without upscaling', () => {
    expect(computeDetectScale(4000, 3000, 0)).toEqual({
      targetWidth: 4000,
      targetHeight: 3000,
      scale: 1,
      scaleX: 1,
      scaleY: 1,
    });
    expect(computeDetectScale(1200, 800, 1600)).toEqual({
      targetWidth: 1200,
      targetHeight: 800,
      scale: 1,
      scaleX: 1,
      scaleY: 1,
    });
    const landscape = computeDetectScale(4000, 2000, 1000);
    expect(landscape.scale).toBeCloseTo(0.25, 12);
    expect(landscape.scaleX).toBeCloseTo(0.25, 12);
    expect(landscape.scaleY).toBeCloseTo(0.25, 12);
    expect(landscape.targetWidth).toBe(1000);
    expect(landscape.targetHeight).toBe(500);

    const portrait = computeDetectScale(1500, 3000, 1500);
    expect(portrait.scale).toBeCloseTo(0.5, 12);
    expect(portrait.scaleX).toBeCloseTo(0.5, 12);
    expect(portrait.scaleY).toBeCloseTo(0.5, 12);
    expect(portrait.targetWidth).toBe(750);
    expect(portrait.targetHeight).toBe(1500);

    // Non-uniform rounding case exposes distinct scaleX / scaleY
    const odd = computeDetectScale(1000, 333, 500);
    expect(odd.targetWidth).toBe(500);
    expect(odd.targetHeight).toBe(167);
    expect(odd.scaleX).toBeCloseTo(500 / 1000, 12);
    expect(odd.scaleY).toBeCloseTo(167 / 333, 12);
    expect(odd.scaleX).not.toBeCloseTo(odd.scaleY, 5);
  });

  it('back-maps coordinates using per-axis detectScaleX / detectScaleY and geometric-mean scale', () => {
    const flat = makeFlatBuffer([{ x: 10, y: 20, scale: 2, response: 0.4, angle: 0.1, desc: [1, 1] }]);
    const rec = parseSiftFlatBuffer(flat, {
      width: 1000,
      height: 333,
      detectScale: 0.5,
      detectScaleX: 0.5,
      detectScaleY: 167 / 333,
    });
    expect(rec.count).toBe(1);
    expect(rec.xyScaleRespAngle[0]).toBeCloseTo(backMapCenterAligned(10, 0.5), 4);
    expect(rec.xyScaleRespAngle[1]).toBeCloseTo(backMapCenterAligned(20, 167 / 333), 4);
    expect(rec.xyScaleRespAngle[2]).toBeCloseTo(2 / Math.sqrt(0.5 * (167 / 333)), 4);
  });

  it('skips the 2 trailing sentinels, applies center-aligned back-map, masking, RGB, and RootSIFT u8', () => {
    const descKept = new Float32Array(SIFT_DESC_LEN);
    descKept[0] = 3;
    descKept[1] = 1; // L1 = 4 -> sqrt([0.75, 0.25]) -> round([443.4, 256]) -> clamped [255, 255]

    const descNormal = new Float32Array(SIFT_DESC_LEN);
    for (let i = 0; i < 16; i++) descNormal[i] = 1; // L1 = 16 -> sqrt(1/16)=0.25 -> 0.25*512 = 128

    const descZero = new Float32Array(SIFT_DESC_LEN);

    const flat = makeFlatBuffer(
      [
        { x: 1, y: 0, scale: 2, response: 0.5, angle: 0.25, desc: descKept },
        { x: 0, y: 1, scale: 1.5, response: 0.3, angle: -0.5, desc: descNormal },
        { x: 1, y: 1, scale: 1, response: 0.1, angle: 0.1, desc: descZero },
      ],
      12345,
      678,
    );

    // Detection image is 2x2; native is 4x4 (detectScale = 0.5)
    const rgba = new Uint8ClampedArray([
      10, 20, 30, 255,   // (0, 0)
      40, 50, 60, 255,   // (1, 0)
      70, 80, 90, 255,   // (0, 1)
      100, 110, 120, 255, // (1, 1)
    ]);

    // Native mask 4x4: exclude keypoint #1 at native ((0+0.5)/0.5 - 0.5, (1+0.5)/0.5 - 0.5) = (0.5, 2.5) -> rounded (1, 3)
    const maskLut = new Uint8Array(4 * 4);
    maskLut[3 * 4 + 1] = 1;

    const record = parseSiftFlatBuffer(flat, {
      width: 4,
      height: 4,
      detectScale: 0.5,
      rgba,
      rgbaWidth: 2,
      rgbaHeight: 2,
      maskLut,
    });

    // 3 input entries, 1 masked out -> 2 kept (trailing sentinels ignored!)
    expect(record.count).toBe(2);
    expect(record.xyScaleRespAngle.length).toBe(2 * SIFT_KP_STRIDE);
    expect(record.rgb.length).toBe(6);
    expect(record.descriptorsU8.length).toBe(2 * SIFT_DESC_LEN);

    // First kept keypoint: raw (1, 0), scale 2 -> native (2.5, 0.5), scale 4
    expect(record.xyScaleRespAngle[0]).toBeCloseTo(2.5, 5);
    expect(record.xyScaleRespAngle[1]).toBeCloseTo(0.5, 5);
    expect(record.xyScaleRespAngle[2]).toBeCloseTo(4.0, 5);
    expect(record.xyScaleRespAngle[3]).toBeCloseTo(0.5, 5);
    expect(record.xyScaleRespAngle[4]).toBeCloseTo(0.25, 5);
    expect([record.rgb[0], record.rgb[1], record.rgb[2]]).toEqual([40, 50, 60]);

    // Clamped RootSIFT values
    expect(record.descriptorsU8[0]).toBe(255);
    expect(record.descriptorsU8[1]).toBe(255);
    expect(record.descriptorsU8[2]).toBe(0);

    // Second kept keypoint (originally index 2): all-zero descriptor stays zero, RGB (1,1)
    expect([record.rgb[3], record.rgb[4], record.rgb[5]]).toEqual([100, 110, 120]);
    expect(record.descriptorsU8[SIFT_DESC_LEN]).toBe(0);

    // Verify exact RootSIFT quantization without clamping when mask is absent
    const unmasked = parseSiftFlatBuffer(flat, {
      width: 4,
      height: 4,
      detectScale: 0.5,
    });
    expect(unmasked.count).toBe(3);
    expect(unmasked.descriptorsU8[SIFT_DESC_LEN]).toBe(128);
    expect(unmasked.descriptorsU8[SIFT_DESC_LEN + 15]).toBe(128);
    expect(unmasked.descriptorsU8[SIFT_DESC_LEN + 16]).toBe(0);
  });

  it('converts SfmFeatureRecord into a typed KeypointSet without object arrays', () => {
    const record = parseSiftFlatBuffer(
      makeFlatBuffer([{ x: 3, y: 4, scale: 2, response: 1, angle: 0, desc: [1, 1] }]),
      {
        width: 10,
        height: 10,
        detectScale: 1,
        rgba: new Uint8Array(10 * 10 * 4).fill(77),
        rgbaWidth: 10,
        rgbaHeight: 10,
      },
    );
    const kp = featureRecordToKeypointSet(record);
    expect(kp.n).toBe(1);
    expect(kp.xy).toBeInstanceOf(Float64Array);
    expect(kp.xy[0]).toBe(3);
    expect(kp.xy[1]).toBe(4);
    expect(kp.scale?.[0]).toBe(2);
    expect(kp.hasColor?.[0]).toBe(1);
    expect(kp.rgb?.[0]).toBe(77);
  });

  it('handles empty or sentinel-only buffers cleanly', () => {
    const empty = parseSiftFlatBuffer(new Float32Array([10, 0]), {
      width: 100,
      height: 100,
      detectScale: 1,
    });
    expect(empty.count).toBe(0);
    expect(empty.xyScaleRespAngle.length).toBe(0);
  });

  it('selects pair strategies accurately', () => {
    expect(planPairStrategy(new Array(100).fill({}), 'exhaustive')).toBe('exhaustive');
    expect(planPairStrategy(new Array(5).fill({}), 'retrieval')).toBe('retrieval');

    // auto <= 30 -> exhaustive
    expect(planPairStrategy(new Array(30).fill({ kind: 'video-frame' }), 'auto')).toBe('exhaustive');

    // auto > 30 with video-frame majority -> sequential
    const videoSet = [
      ...new Array(20).fill({ kind: 'video-frame' }),
      ...new Array(15).fill({ kind: 'photo' }),
    ];
    expect(planPairStrategy(videoSet, 'auto')).toBe('sequential');

    // auto > 30 with GPS majority -> preselect
    const gpsSet = [
      ...new Array(20).fill({ kind: 'photo', gps: { lat: 37.7, lon: -122.4 } }),
      ...new Array(15).fill({ kind: 'photo' }),
    ];
    expect(planPairStrategy(gpsSet, 'auto')).toBe('preselect');

    // auto > 30 without majority video or GPS -> retrieval
    const plainSet = new Array(40).fill({ kind: 'photo' });
    expect(planPairStrategy(plainSet, 'auto')).toBe('retrieval');
  });
});

describe('workerPool GPU-to-WASM fallback contract', () => {
  it('uses WebGPU happy path, handles cache needs refill, and terminates GPU worker in finally', async () => {
    const gpuWorkers: MockWorker[] = [];
    const cpuWorkers: MockWorker[] = [];
    const gpuCache = new Set<string>();
    const loadDescriptors = vi.fn(async (uuid: string) => new Uint8Array(SIFT_DESC_LEN).fill(uuid.charCodeAt(0)));

    const pool = createSfmWorkerPool({
      hasWebGpu: true,
      concurrency: 2,
      createGpuWorker: () => {
        const w = new MockWorker((msg, self) => {
          if (msg.type === 'begin') {
            self.emit({ id: msg.id, ok: true, type: 'begin', result: { ok: true, adapter: 'mock-gpu', budgetBytes: 1024 } });
          } else if (msg.type === 'match') {
            const idA = msg.idA as string;
            const idB = msg.idB as string;
            const needs: string[] = [];
            if (!gpuCache.has(idA) && !msg.descA) needs.push(idA);
            if (!gpuCache.has(idB) && !msg.descB) needs.push(idB);
            if (needs.length > 0) {
              self.emit({ id: msg.id, ok: true, type: 'match', needs });
              return;
            }
            if (msg.descA) gpuCache.add(idA);
            if (msg.descB) gpuCache.add(idB);
            self.emit({
              id: msg.id,
              ok: true,
              type: 'match',
              pairs: new Uint32Array([0, 1]),
              distances: new Float32Array([0.1]),
              count: 1,
            });
          } else if (msg.type === 'end') {
            self.emit({ id: msg.id, ok: true, type: 'end' });
          }
        });
        gpuWorkers.push(w);
        return w;
      },
      createCpuWorker: () => {
        const w = new MockWorker(() => {});
        cpuWorkers.push(w);
        return w;
      },
    });

    const summary = await pool.runMatchPairs(
      [
        { idA: 'a', idB: 'b' },
        { idA: 'a', idB: 'c' },
      ],
      loadDescriptors,
    );

    expect(summary.backend).toBe('webgpu');
    expect(summary.results).toHaveLength(2);
    expect(summary.results[0].count).toBe(1);
    expect(summary.results[1].count).toBe(1);
    // 'a' should only be loaded once thanks to GPU descriptor cache reuse
    expect(loadDescriptors.mock.calls.filter(([id]) => id === 'a')).toHaveLength(1);
    expect(gpuWorkers).toHaveLength(1);
    expect(gpuWorkers[0].terminated).toBe(true);
    expect(cpuWorkers).toHaveLength(0);
    pool.terminateAll();
  });

  it('falls back to WASM when WebGPU begin fails and still terminates GPU worker', async () => {
    const gpuWorkers: MockWorker[] = [];
    const cpuWorkers: MockWorker[] = [];
    const loadDescriptors = vi.fn(async () => new Uint8Array(SIFT_DESC_LEN).fill(1));

    const pool = createSfmWorkerPool({
      hasWebGpu: true,
      concurrency: 2,
      createGpuWorker: () => {
        const w = new MockWorker((msg, self) => {
          if (msg.type === 'begin') {
            self.emit({ id: msg.id, ok: true, type: 'begin', result: { ok: false, reason: 'no WebGPU adapter' } });
          }
        });
        gpuWorkers.push(w);
        return w;
      },
      createCpuWorker: () => {
        const w = new MockWorker((msg, self) => {
          if (msg.type === 'matchWasm') {
            self.emit({
              id: msg.id,
              ok: true,
              type: 'matchWasm',
              pairs: new Uint32Array([2, 3]),
              distances: new Float32Array([0.2]),
              count: 1,
            });
          }
        });
        cpuWorkers.push(w);
        return w;
      },
    });

    const summary = await pool.runMatchPairs([{ idA: 'a', idB: 'b' }], loadDescriptors);
    expect(summary.backend).toBe('wasm');
    expect(summary.fallbackReason).toBe('no WebGPU adapter');
    expect(summary.results[0].pairs).toEqual(new Uint32Array([2, 3]));
    expect(gpuWorkers).toHaveLength(1);
    expect(gpuWorkers[0].terminated).toBe(true);
    expect(cpuWorkers.length).toBeGreaterThan(0);
    pool.terminateAll();
  });

  it('preserves completed GPU pairs and falls back remaining pairs to WASM on mid-run error', async () => {
    const gpuWorkers: MockWorker[] = [];
    let gpuMatchCalls = 0;

    const pool = createSfmWorkerPool({
      hasWebGpu: true,
      concurrency: 1,
      createGpuWorker: () => {
        const w = new MockWorker((msg, self) => {
          if (msg.type === 'begin') {
            self.emit({ id: msg.id, ok: true, type: 'begin', result: { ok: true, adapter: 'mock', budgetBytes: 1024 } });
          } else if (msg.type === 'match') {
            gpuMatchCalls++;
            if (gpuMatchCalls === 1) {
              self.emit({
                id: msg.id,
                ok: true,
                type: 'match',
                pairs: new Uint32Array([0, 0]),
                distances: new Float32Array([0.05]),
                count: 1,
              });
            } else {
              self.emit({ id: msg.id, ok: false, error: 'GPU device lost' });
            }
          }
        });
        gpuWorkers.push(w);
        return w;
      },
      createCpuWorker: () =>
        new MockWorker((msg, self) => {
          if (msg.type === 'matchWasm') {
            self.emit({
              id: msg.id,
              ok: true,
              type: 'matchWasm',
              pairs: new Uint32Array([4, 5]),
              distances: new Float32Array([0.3]),
              count: 1,
            });
          }
        }),
    });

    const summary = await pool.runMatchPairs(
      [
        { idA: 'a', idB: 'b' },
        { idA: 'b', idB: 'c' },
      ],
      async () => new Uint8Array(SIFT_DESC_LEN).fill(2),
    );

    expect(summary.backend).toBe('mixed');
    expect(summary.fallbackReason).toBe('GPU device lost');
    expect(summary.results[0].pairs).toEqual(new Uint32Array([0, 0]));
    expect(summary.results[1].pairs).toEqual(new Uint32Array([4, 5]));
    expect(gpuWorkers[0].terminated).toBe(true);
    pool.terminateAll();
  });

  it('skips GPU worker creation when WebGPU is unavailable', async () => {
    const createGpuWorker = vi.fn(() => new MockWorker(() => {}));
    const pool = createSfmWorkerPool({
      hasWebGpu: false,
      createGpuWorker,
      createCpuWorker: () =>
        new MockWorker((msg, self) => {
          self.emit({
            id: msg.id,
            ok: true,
            type: 'matchWasm',
            pairs: new Uint32Array(0),
            distances: new Float32Array(0),
            count: 0,
          });
        }),
    });

    const summary = await pool.runMatchPairs(
      [{ idA: 'a', idB: 'b' }],
      async () => new Uint8Array(SIFT_DESC_LEN).fill(1),
    );
    expect(summary.backend).toBe('wasm');
    expect(createGpuWorker).not.toHaveBeenCalled();
    pool.terminateAll();
  });

  it('terminates workers immediately when AbortSignal fires', async () => {
    const controller = new AbortController();
    const cpuWorkers: MockWorker[] = [];
    const pool = createSfmWorkerPool({
      hasWebGpu: false,
      signal: controller.signal,
      createCpuWorker: () => {
        const w = new MockWorker(() => {
          // Never reply; simulate long-running task.
        });
        cpuWorkers.push(w);
        return w;
      },
    });

    const promise = pool.runVerifyPair({
      ptsA: new Float32Array(16),
      ptsB: new Float32Array(16),
    });

    await Promise.resolve();
    controller.abort();

    await expect(promise).rejects.toMatchObject({ name: 'AbortError' });
    expect(cpuWorkers.length).toBeGreaterThan(0);
    expect(cpuWorkers[0].terminated).toBe(true);
  });
});

describe('extend gating & distortion extraction', () => {
  it('validates extendability through canExtendSfmSession', () => {
    const base = makeBaseSession();
    expect(validateExtendSession(base, DEFAULT_SFM_SETTINGS)).toEqual({ ok: true });

    expect(validateExtendSession(null, DEFAULT_SFM_SETTINGS).ok).toBe(false);

    const changedMax = { ...DEFAULT_SFM_SETTINGS, maxImageSize: 2048 };
    expect(validateExtendSession(base, changedMax).ok).toBe(false);

    const changedLens = { ...DEFAULT_SFM_SETTINGS, lensModel: 'opencv' as const };
    expect(validateExtendSession(base, changedLens).ok).toBe(false);

    const changedGrouping = { ...DEFAULT_SFM_SETTINGS, cameraGrouping: 'per-image' as const };
    expect(validateExtendSession(base, changedGrouping).ok).toBe(false);

    const notExtendable = makeBaseSession({ extendable: false, nonExtendableReason: 'corrupt' });
    expect(validateExtendSession(notExtendable, DEFAULT_SFM_SETTINGS)).toEqual({
      ok: false,
      reason: 'corrupt',
    });
  });

  it('classifies new/unregistered images and skips already-registered pairs', () => {
    const base = makeBaseSession();
    const cls = classifyExtendImages(base, ['cam-a', 'cam-b', 'cam-c', 'cam-d']);
    expect([...cls.existingRegisteredUuids]).toEqual(['cam-a', 'cam-b']);
    expect(cls.candidateUuids).toEqual(['cam-c', 'cam-d']);

    const filtered = filterExtendPairs(
      [
        { idA: 'cam-a', idB: 'cam-b' },
        { idA: 'cam-a', idB: 'cam-c' },
        { idA: 'cam-c', idB: 'cam-d' },
      ],
      cls.existingRegisteredUuids,
    );
    expect(filtered).toEqual([
      { idA: 'cam-a', idB: 'cam-c' },
      { idA: 'cam-c', idB: 'cam-d' },
    ]);
  });

  it('extracts solved perspective distortion safely from WebSfM summary rows', () => {
    const summary = {
      selfCalDistortion: [
        { sensorId: 1, full: true, k1: -0.1, k2: 0.02, k3: 0, p1: 0.001, p2: -0.002 },
        { sensorId: null, imageUuid: 'solo', full: true, k1: -0.25 },
        { sensorId: 2, full: true, fisheye: true, k1: 0.1 },
      ],
    };

    expect(extractSolvedDistortion(summary, 'cam-1', 1)).toEqual({
      k1: -0.1,
      k2: 0.02,
      k3: 0,
      p1: 0.001,
      p2: -0.002,
    });
    expect(extractSolvedDistortion(summary, 'solo', null)).toEqual({ k1: -0.25 });
    expect(extractSolvedDistortion(summary, 'fish', 2)).toBeNull();
    expect(extractSolvedDistortion(null, 'cam-1', 1)).toBeNull();
  });

  it('returns bakedCopies, secondaryModelPayloads, preparedPhotos, and rawKeypointsByUuid from runSfmReconstruction', async () => {
    const pathA = 'images/a.jpg' as VfsPath;
    const pathB = 'images/b.jpg' as VfsPath;
    const pathC = 'images/c.jpg' as VfsPath;
    const bakedPathB = 'media/oriented/hash-b.jpg' as VfsPath;

    const prepared: PreparedSfmMediaResult = {
      photos: [
        {
          uuid: 'u-a',
          path: pathA,
          effectivePath: pathA,
          registeredName: 'a.jpg',
          width: 1000,
          height: 800,
          orientation: 1,
          wasBaked: false,
          sensorId: 1,
          sensorGroupKey: '1000x800',
          metadata: {},
          sensor: null,
          hasMask: false,
        },
        {
          uuid: 'u-b',
          path: pathB,
          effectivePath: bakedPathB,
          registeredName: 'b_upright.jpg',
          width: 800,
          height: 1000,
          orientation: 6,
          wasBaked: true,
          sensorId: 2,
          sensorGroupKey: '800x1000',
          metadata: {},
          sensor: null,
          hasMask: false,
        },
        {
          uuid: 'u-c',
          path: pathC,
          effectivePath: pathC,
          registeredName: 'c.jpg',
          width: 1000,
          height: 800,
          orientation: 1,
          wasBaked: false,
          sensorId: 1,
          sensorGroupKey: '1000x800',
          metadata: {},
          sensor: null,
          hasMask: false,
        },
      ],
      sensors: new Map([
        [1, { sensorId: 1, groupKey: '1000x800', width: 1000, height: 800, sensor: null }],
        [2, { sensorId: 2, groupKey: '800x1000', width: 800, height: 1000, sensor: null }],
      ]),
      sensorIdByGroupKey: new Map([
        ['1000x800', 1],
        ['800x1000', 2],
      ]),
      uuidToPath: new Map([
        ['u-a', pathA],
        ['u-b', pathB],
        ['u-c', pathC],
      ]),
      pathToUuid: new Map([
        [pathA, 'u-a'],
        [pathB, 'u-b'],
        [pathC, 'u-c'],
      ]),
    };
    mockPrepareSfmMediaMetadata.mockResolvedValueOnce(prepared);

    const makeFeatures = (x: number, y: number): SfmFeatureRecord => ({
      width: 1000,
      height: 800,
      detectScale: 1,
      count: 1,
      xyScaleRespAngle: new Float32Array([x, y, 2, 0.5, 0.1]),
      rgb: new Uint8Array([10, 20, 30]),
      descriptorsU8: new Uint8Array(SIFT_DESC_LEN).fill(1),
    });

    const rawResult: SerializedReconstructResult = {
      status: 'done',
      cameras: [
        {
          uuid: 'u-a',
          R: [
            [1, 0, 0],
            [0, 1, 0],
            [0, 0, 1],
          ],
          t: [0, 0, 0],
          K: { fx: 1000, fy: 1000, cx: 500, cy: 400 },
        },
        {
          uuid: 'u-b',
          R: [
            [1, 0, 0],
            [0, 1, 0],
            [0, 0, 1],
          ],
          t: [1, 0, 0],
          K: { fx: 900, fy: 900, cx: 400, cy: 500 },
        },
      ],
      points: {
        pos: new Float64Array([0, 0, 5]),
        col: new Uint8Array([10, 20, 30]),
        colorMask: new Uint8Array([1]),
        viewUuids: ['u-a', 'u-b'],
        vcount: new Uint32Array([2]),
        vcam: new Uint32Array([0, 1]),
        vkp: new Uint32Array([0, 0]),
        vx: new Float32Array([10, 20]),
        vy: new Float32Array([11, 21]),
      },
      summary: {
        selfCalDistortion: [{ sensorId: 1, full: true, k1: -0.05 }],
      },
      secondaryModels: [
        {
          name: 'component-1',
          cameras: [
            {
              uuid: 'u-c',
              R: [
                [1, 0, 0],
                [0, 1, 0],
                [0, 0, 1],
              ],
              t: [2, 0, 0],
              K: { fx: 950, fy: 950, cx: 500, cy: 400 },
            },
          ],
          points: {
            pos: new Float64Array([1, 2, 3]),
            col: new Uint8Array([111, 122, 133]),
            colorMask: new Uint8Array([1]),
            viewUuids: ['u-c'],
            vcount: new Uint32Array([1]),
            vcam: new Uint32Array([0]),
            vkp: new Uint32Array([0]),
            vx: new Float32Array([30]),
            vy: new Float32Array([31]),
          },
          componentImageUuids: ['u-c'],
          summary: {
            selfCalDistortion: [{ sensorId: 1, full: true, k1: -0.02 }],
          },
        },
      ],
    };

    const featureMap = new Map<string, SfmFeatureRecord>([
      ['u-a', makeFeatures(10, 11)],
      ['u-b', makeFeatures(20, 21)],
      ['u-c', makeFeatures(30, 31)],
    ]);

    const pool: SfmWorkerPool = {
      concurrency: 1,
      runDetect: vi.fn(async (task) => ({
        uuid: task.uuid,
        features: featureMap.get(task.uuid)!,
        ms: 1,
        storedDirect: false as const,
      })),
      runMatchPairs: vi.fn(async () => ({
        results: [],
        backend: 'wasm' as const,
      })),
      runVerifyPair: vi.fn(async () => null),
      runRetrieval: vi.fn(async () => {
        throw new Error('Unexpected retrieval call');
      }),
      runSparseReconstruct: vi.fn(async () => rawResult),
      terminateAll: vi.fn(),
    retireDetectWorkers: vi.fn(),
    retireSurplusCpuWorkers: vi.fn(),
    };

    const overlay = await createOpfsOverlayMount({ forceMemory: true });
    const mediaLayer: MediaLayer = {
      entries: new Map(),
      order: [],
      hasMasks: false,
      pendingVideos: [],
    };
    const dataset = {
      getOriginalImage: vi.fn(async (name: string) => new File([new Uint8Array([1, 2, 3])], name)),
      getSourceType: vi.fn(() => 'local' as const),
    };

    const result = await runSfmReconstruction({
      mediaLayer,
      dataset,
      overlay,
      pool,
      settings: { pairing: 'exhaustive', lensModel: 'radial' },
    });

    expect(result.bakedCopies).toEqual([
      {
        path: pathB,
        effectivePath: bakedPathB,
        effectiveName: 'b_upright.jpg',
        width: 800,
        height: 1000,
        originalOrientation: 6,
        rawExifMetadata: expect.any(Object),
      },
    ]);

    expect(result.preparedPhotos).toEqual([
      { uuid: 'u-a', path: pathA, registeredName: 'a.jpg' },
      { uuid: 'u-b', path: pathB, registeredName: 'b_upright.jpg' },
      { uuid: 'u-c', path: pathC, registeredName: 'c.jpg' },
    ]);

    expect(result.rawKeypointsByUuid.size).toBe(3);
    expect(Array.from(result.rawKeypointsByUuid.get('u-a')!)).toEqual(
      Array.from(featureMap.get('u-a')!.xyScaleRespAngle),
    );
    expect(Array.from(result.rawKeypointsByUuid.get('u-b')!)).toEqual(
      Array.from(featureMap.get('u-b')!.xyScaleRespAngle),
    );
    expect(Array.from(result.rawKeypointsByUuid.get('u-c')!)).toEqual(
      Array.from(featureMap.get('u-c')!.xyScaleRespAngle),
    );

    expect(result.secondaryModels).toEqual([
      {
        index: 0,
        cameraCount: 1,
        pointCount: 1,
        imagePaths: [pathC],
      },
    ]);

    expect(result.secondaryModelPayloads).toHaveLength(1);
    expect(result.secondaryModelPayloads[0].summary).toEqual(result.secondaryModels[0]);
    expect(result.secondaryModelPayloads[0].solvedCameras).toEqual([
      {
        uuid: 'u-c',
        width: 1000,
        height: 800,
        R: rawResult.secondaryModels[0].cameras[0].R,
        t: [2, 0, 0],
        K: { fx: 950, fy: 950, cx: 500, cy: 400 },
        distortion: { k1: -0.02 },
        groupKey: '1000x800',
      },
    ]);
    // Point (1,2,3) with identity R, t=(2,0,0) projects to ((1+2)/3*950+500, (2+0)/3*950+400) = (1450, 1033.333...)
    // Observed at (30, 31) -> real non-zero Euclidean reprojection error > 0
    expect(result.secondaryModelPayloads[0].solvedPoints).toHaveLength(1);
    const secPt = result.secondaryModelPayloads[0].solvedPoints[0];
    expect(secPt.xyz).toEqual([1, 2, 3]);
    expect(secPt.rgb).toEqual([111, 122, 133]);
    expect(secPt.views).toEqual([{ uuid: 'u-c', featureIdx: 0, x: 30, y: 31 }]);
    expect(secPt.error).toBeGreaterThan(0);
    expect(Number.isFinite(secPt.error)).toBe(true);

    await overlay.dispose();
  });

  it('loads file-backed masks via dataset.getMask using the original catalog name even after EXIF baking', async () => {
    const pathA = 'images/photo.tif' as VfsPath;
    const bakedPathA = 'media/oriented/baked-photo.png' as VfsPath;
    const maskPathA = 'masks/photo.png' as VfsPath;
    const maskFile = new File([new Uint8Array([255, 255, 255, 255])], 'photo.png', {
      type: 'image/png',
    });
    const fakeLut = new Uint8Array(4 * 4);
    mockTranslateMaskToWebSfmLut.mockResolvedValueOnce({ lut: fakeLut });

    mockPrepareSfmMediaMetadata.mockResolvedValueOnce({
      photos: [
        {
          uuid: 'u-tif',
          path: pathA,
          effectivePath: bakedPathA,
          registeredName: 'photo.png',
          width: 4,
          height: 4,
          orientation: 6,
          wasBaked: true,
          sensorId: 1,
          sensorGroupKey: '4x4',
          metadata: {},
          sensor: null,
          hasMask: true,
          mask: {
            kind: 'file',
            path: maskPathA,
            role: 'validity',
            invert: false,
          },
        },
      ],
      sensors: new Map([[1, { sensorId: 1, groupKey: '4x4', width: 4, height: 4, sensor: null }]]),
      sensorIdByGroupKey: new Map([['4x4', 1]]),
      uuidToPath: new Map([['u-tif', pathA]]),
      pathToUuid: new Map([[pathA, 'u-tif']]),
    });

    const runDetect = vi.fn(async (task: { uuid: string; maskLut?: Uint8Array | null }) => ({
      uuid: task.uuid,
      features: {
        width: 4,
        height: 4,
        detectScale: 1,
        count: 0,
        xyScaleRespAngle: new Float32Array(0),
        rgb: new Uint8Array(0),
        descriptorsU8: new Uint8Array(0),
      },
      ms: 1,
      storedDirect: false as const,
    }));

    const pool: SfmWorkerPool = {
      concurrency: 1,
      runDetect,
      runMatchPairs: vi.fn(async () => ({ results: [], backend: 'wasm' as const })),
      runVerifyPair: vi.fn(async () => null),
      runRetrieval: vi.fn(async () => {
        throw new Error('Unexpected retrieval call');
      }),
      runSparseReconstruct: vi.fn(async () => ({
        status: 'done' as const,
        cameras: [],
        points: {
          pos: new Float64Array(0),
          col: null,
          colorMask: null,
          viewUuids: [],
          vcount: new Uint32Array(0),
          vcam: new Uint32Array(0),
          vkp: new Uint32Array(0),
          vx: null,
          vy: null,
        },
        summary: {},
        secondaryModels: [],
      })),
      terminateAll: vi.fn(),
    retireDetectWorkers: vi.fn(),
    retireSurplusCpuWorkers: vi.fn(),
    };

    const overlay = await createOpfsOverlayMount({ forceMemory: true });
    // Note: overlay does NOT contain the mask or the baked file; readFile returns null.
    const mediaLayer: MediaLayer = {
      entries: new Map([
        [
          pathA,
          {
            path: pathA,
            registeredName: 'photo.tif',
            orientation: 6,
            sourceKind: 'photo',
            registrationStatus: 'unposed',
            mask: { kind: 'file', path: maskPathA, role: 'validity', invert: false },
          },
        ],
      ]),
      order: [pathA],
      hasMasks: true,
      pendingVideos: [],
    };
    const getOriginalImage = vi.fn(async (name: string) => new File([new Uint8Array([1, 2, 3])], name));
    const getMask = vi.fn(async () => maskFile);

    await runSfmReconstruction({
      mediaLayer,
      dataset: {
        getOriginalImage,
        getMask,
        getSourceType: () => 'local',
      },
      overlay,
      pool,
    });

    expect(getOriginalImage).toHaveBeenCalledWith('photo.tif', expect.objectContaining({ priority: 'metric' }));
    expect(getMask).toHaveBeenCalledWith('photo.tif', expect.objectContaining({ priority: 'metric' }));
    expect(runDetect).toHaveBeenCalledWith(
      expect.objectContaining({
        mask: expect.objectContaining({
          blob: maskFile,
          role: 'validity',
          invert: false,
          channel: 'red',
        }),
      }),
    );

    await overlay.dispose();
  });

  it('logs skippedReason when a mask has an unverified label or unknown role', async () => {
    const pathLabel = 'images/label.jpg' as VfsPath;
    const pathUnknown = 'images/unknown.jpg' as VfsPath;
    const maskFile = new File([new Uint8Array([0, 0, 0, 255])], 'mask.png', { type: 'image/png' });

    mockPrepareSfmMediaMetadata.mockResolvedValueOnce({
      photos: [
        {
          uuid: 'u-label',
          path: pathLabel,
          effectivePath: pathLabel,
          registeredName: 'label.jpg',
          width: 4,
          height: 4,
          orientation: 1,
          wasBaked: false,
          sensorId: 1,
          sensorGroupKey: '4x4',
          metadata: {},
          sensor: null,
          hasMask: true,
          mask: { kind: 'file', path: 'masks/label.png' as VfsPath, role: 'label', invert: false },
        },
        {
          uuid: 'u-unknown',
          path: pathUnknown,
          effectivePath: pathUnknown,
          registeredName: 'unknown.jpg',
          width: 4,
          height: 4,
          orientation: 1,
          wasBaked: false,
          sensorId: 1,
          sensorGroupKey: '4x4',
          metadata: {},
          sensor: null,
          hasMask: true,
          mask: { kind: 'file', path: 'masks/unknown.png' as VfsPath, role: 'unknown', invert: false },
        },
      ],
      sensors: new Map([[1, { sensorId: 1, groupKey: '4x4', width: 4, height: 4, sensor: null }]]),
      sensorIdByGroupKey: new Map([['4x4', 1]]),
      uuidToPath: new Map([
        ['u-label', pathLabel],
        ['u-unknown', pathUnknown],
      ]),
      pathToUuid: new Map([
        [pathLabel, 'u-label'],
        [pathUnknown, 'u-unknown'],
      ]),
    });

    const runDetect = vi.fn(async (task: { uuid: string; maskLut?: Uint8Array | null }) => ({
      uuid: task.uuid,
      features: {
        width: 4,
        height: 4,
        detectScale: 1,
        count: 0,
        xyScaleRespAngle: new Float32Array(0),
        rgb: new Uint8Array(0),
        descriptorsU8: new Uint8Array(0),
      },
      ms: 1,
      storedDirect: false as const,
    }));

    const pool: SfmWorkerPool = {
      concurrency: 1,
      runDetect,
      runMatchPairs: vi.fn(async () => ({ results: [], backend: 'wasm' as const })),
      runVerifyPair: vi.fn(async () => null),
      runRetrieval: vi.fn(async () => {
        throw new Error('Unexpected retrieval call');
      }),
      runSparseReconstruct: vi.fn(async () => ({
        status: 'done' as const,
        cameras: [],
        points: {
          pos: new Float64Array(0),
          col: null,
          colorMask: null,
          viewUuids: [],
          vcount: new Uint32Array(0),
          vcam: new Uint32Array(0),
          vkp: new Uint32Array(0),
          vx: null,
          vy: null,
        },
        summary: {},
        secondaryModels: [],
      })),
      terminateAll: vi.fn(),
    retireDetectWorkers: vi.fn(),
    retireSurplusCpuWorkers: vi.fn(),
    };

    const overlay = await createOpfsOverlayMount({ forceMemory: true });
    const onLog = vi.fn();

    await runSfmReconstruction({
      mediaLayer: {
        entries: new Map(),
        order: [],
        hasMasks: true,
        pendingVideos: [],
      },
      dataset: {
        getOriginalImage: vi.fn(async (name: string) => new File([new Uint8Array([1])], name)),
        getMask: vi.fn(async () => maskFile),
        getSourceType: () => 'local',
      },
      overlay,
      pool,
      onLog,
    });

    expect(onLog).toHaveBeenCalledWith(
      'Skipping label mask (unverified role for SfM).',
      'info',
      'Mask',
    );
    expect(onLog).toHaveBeenCalledWith(
      'Skipping unknown mask (unverified role for SfM).',
      'info',
      'Mask',
    );
    expect(runDetect).toHaveBeenNthCalledWith(1, expect.objectContaining({ mask: null }));
    expect(runDetect).toHaveBeenNthCalledWith(2, expect.objectContaining({ mask: null }));

    await overlay.dispose();
  });

  it('preserves existing sensorId values across extend when a new sensor group sorts earlier', async () => {
    const actualInputs = await vi.importActual<typeof import('./inputs')>('./inputs');

    const pathNew = 'images/a_new.jpg' as VfsPath;
    const pathExistingA = 'images/b_existing.jpg' as VfsPath;
    const pathExistingB = 'images/c_existing.jpg' as VfsPath;

    const baseSensorIds = new Map<string, number>([['1200x900', 1]]);
    const extendSettings = {
      ...DEFAULT_SFM_SETTINGS,
      cameraGrouping: 'shared' as const,
      pairing: 'exhaustive' as const,
    };
    const baseSession = makeBaseSession({
      opfsDirectoryName: null,
      settings: extendSettings,
      detectSettingsFingerprint: computeDetectFingerprint(extendSettings),
      uuidToPath: new Map([
        ['cam-a', pathExistingA],
        ['cam-b', pathExistingB],
      ]),
      pathToUuid: new Map([
        [pathExistingA, 'cam-a'],
        [pathExistingB, 'cam-b'],
      ]),
      sensorIdByGroupKey: baseSensorIds,
    });

    const mediaLayer: MediaLayer = {
      entries: new Map([
        [
          pathNew,
          {
            path: pathNew,
            registeredName: 'a_new.jpg',
            orientation: 1,
            width: 800,
            height: 600,
            sourceKind: 'photo',
            registrationStatus: 'unposed',
          },
        ],
        [
          pathExistingA,
          {
            path: pathExistingA,
            registeredName: 'b_existing.jpg',
            orientation: 1,
            width: 1200,
            height: 900,
            sourceKind: 'photo',
            registrationStatus: 'registered',
          },
        ],
        [
          pathExistingB,
          {
            path: pathExistingB,
            registeredName: 'c_existing.jpg',
            orientation: 1,
            width: 1200,
            height: 900,
            sourceKind: 'photo',
            registrationStatus: 'registered',
          },
        ],
      ]),
      order: [pathNew, pathExistingA, pathExistingB],
      hasMasks: false,
      pendingVideos: [],
    };

    const dataset = {
      getOriginalImage: vi.fn(async (name: string) => new File([new Uint8Array([1, 2, 3])], name)),
      getSourceType: () => 'local' as const,
    };

    mockPrepareSfmMediaMetadata.mockImplementationOnce((layer, ds, ov, settings, opts) =>
      actualInputs.prepareSfmMediaMetadata(layer, ds, ov, settings, {
        ...opts,
        readMetadata: async (blob: Blob) => ({
          size: (blob as File).name === 'a_new.jpg'
            ? { width: 800, height: 600 }
            : { width: 1200, height: 900 },
          orientation: 1,
        }),
      }),
    );

    const runSparseReconstruct = vi.fn(async () => ({
      status: 'done' as const,
      cameras: [
        {
          uuid: 'cam-a',
          R: [
            [1, 0, 0],
            [0, 1, 0],
            [0, 0, 1],
          ] as [
            [number, number, number],
            [number, number, number],
            [number, number, number],
          ],
          t: [0, 0, 0] as [number, number, number],
          K: { fx: 1000, fy: 1000, cx: 600, cy: 450 },
        },
        {
          uuid: 'cam-b',
          R: [
            [1, 0, 0],
            [0, 1, 0],
            [0, 0, 1],
          ] as [
            [number, number, number],
            [number, number, number],
            [number, number, number],
          ],
          t: [1, 0, 0] as [number, number, number],
          K: { fx: 1000, fy: 1000, cx: 600, cy: 450 },
        },
      ],
      points: {
        pos: new Float64Array([0, 0, 5]),
        col: new Uint8Array([100, 120, 140]),
        colorMask: new Uint8Array([1]),
        viewUuids: ['cam-a', 'cam-b'],
        vcount: new Uint32Array([2]),
        vcam: new Uint32Array([0, 1]),
        vkp: new Uint32Array([0, 0]),
        vx: new Float32Array([600, 590]),
        vy: new Float32Array([450, 450]),
      },
      summary: {},
      secondaryModels: [],
    }));

    const pool: SfmWorkerPool = {
      concurrency: 1,
      runDetect: vi.fn(async (task) => ({
        uuid: task.uuid,
        features: {
          width: 1200,
          height: 900,
          detectScale: 1,
          count: 0,
          xyScaleRespAngle: new Float32Array(0),
          rgb: new Uint8Array(0),
          descriptorsU8: new Uint8Array(0),
        },
        ms: 1,
        storedDirect: false as const,
      })),
      runMatchPairs: vi.fn(async () => ({ results: [], backend: 'wasm' as const })),
      runVerifyPair: vi.fn(async () => null),
      runRetrieval: vi.fn(async () => {
        throw new Error('Unexpected retrieval call');
      }),
      runSparseReconstruct,
      terminateAll: vi.fn(),
    retireDetectWorkers: vi.fn(),
    retireSurplusCpuWorkers: vi.fn(),
    };

    const overlay = await createOpfsOverlayMount({ forceMemory: true });
    const result = await extendSfmReconstruction({
      baseSession,
      mediaLayer,
      dataset,
      overlay,
      pool,
      settings: { ...DEFAULT_SFM_SETTINGS, cameraGrouping: 'shared', pairing: 'exhaustive' },
    });

    expect(mockPrepareSfmMediaMetadata).toHaveBeenCalledWith(
      mediaLayer,
      dataset,
      overlay,
      expect.objectContaining({ cameraGrouping: 'shared' }),
      expect.objectContaining({ seedSensorIds: baseSensorIds }),
    );

    expect(result.sessionLayer.sensorIdByGroupKey).toEqual(
      new Map([
        ['1200x900', 1],
        ['800x600', 2],
      ]),
    );

    const reconstructInput = (runSparseReconstruct.mock.calls as unknown[][])[0][0] as {
      images: { name: string; sensorId: number }[];
    };
    const sensorIdByName = new Map(reconstructInput.images.map((img) => [img.name, img.sensorId]));
    expect(sensorIdByName.get('b_existing.jpg')).toBe(1);
    expect(sensorIdByName.get('c_existing.jpg')).toBe(1);
    expect(sensorIdByName.get('a_new.jpg')).toBe(2);

    await overlay.dispose();
  });
});

describe('Wave 2 SfM math, caching, verification, and worker pool regressions', () => {
  it('hits the match batch cache using unified pairCacheKey (__)', async () => {
    const { createSfmCache, pairCacheKey } = await import('./cache');
    const overlay = await createOpfsOverlayMount({ forceMemory: true });
    const cache = createSfmCache(overlay);
    const fp = computeDetectFingerprint(DEFAULT_SFM_SETTINGS);
    await cache.writeMatchBatch(fp, [
      {
        idA: 'u-a',
        idB: 'u-b',
        inliers: new Uint32Array([0, 0, 1, 1]),
        F: [0, 0, 0, 0, 0, -1, 0, 1, 0],
        inlierCount: 2,
      },
    ]);
    const check = await cache.readMatchBatch(fp);
    expect(check.has(pairCacheKey('u-a', 'u-b'))).toBe(true);

    const pathA = 'images/a.jpg' as VfsPath;
    const pathB = 'images/b.jpg' as VfsPath;
    mockPrepareSfmMediaMetadata.mockResolvedValueOnce({
      photos: [
        {
          uuid: 'u-a',
          path: pathA,
          effectivePath: pathA,
          registeredName: 'a.jpg',
          width: 100,
          height: 100,
          orientation: 1,
          wasBaked: false,
          sensorId: 1,
          sensorGroupKey: '100x100',
          metadata: {},
          sensor: null,
          hasMask: false,
        },
        {
          uuid: 'u-b',
          path: pathB,
          effectivePath: pathB,
          registeredName: 'b.jpg',
          width: 100,
          height: 100,
          orientation: 1,
          wasBaked: false,
          sensorId: 1,
          sensorGroupKey: '100x100',
          metadata: {},
          sensor: null,
          hasMask: false,
        },
      ],
      sensors: new Map([[1, { sensorId: 1, groupKey: '100x100', width: 100, height: 100, sensor: null }]]),
      sensorIdByGroupKey: new Map([['100x100', 1]]),
      uuidToPath: new Map([
        ['u-a', pathA],
        ['u-b', pathB],
      ]),
      pathToUuid: new Map([
        [pathA, 'u-a'],
        [pathB, 'u-b'],
      ]),
    });

    const runMatchPairs = vi.fn(async (pairs) => {
      expect(pairs).toHaveLength(0);
      return { results: [], backend: 'wasm' as const };
    });
    const runSparseReconstruct = vi.fn(async () => ({
      status: 'done' as const,
      cameras: [],
      points: {
        pos: new Float64Array(0),
        col: null,
        colorMask: null,
        viewUuids: [],
        vcount: new Uint32Array(0),
        vcam: new Uint32Array(0),
        vkp: new Uint32Array(0),
        vx: null,
        vy: null,
      },
      summary: {},
      secondaryModels: [],
    }));

    const pool: SfmWorkerPool = {
      concurrency: 1,
      runDetect: vi.fn(async (task) => ({
        uuid: task.uuid,
        features: {
          width: 100,
          height: 100,
          detectScale: 1,
          count: 2,
          xyScaleRespAngle: new Float32Array(10),
          rgb: new Uint8Array(6),
          descriptorsU8: new Uint8Array(2 * SIFT_DESC_LEN).fill(1),
        },
        ms: 1,
        storedDirect: false as const,
      })),
      runMatchPairs,
      runVerifyPair: vi.fn(async () => null),
      runRetrieval: vi.fn(async () => {
        throw new Error('Unexpected retrieval call');
      }),
      runSparseReconstruct,
      terminateAll: vi.fn(),
      retireDetectWorkers: vi.fn(),
      retireSurplusCpuWorkers: vi.fn(),
    };

    await runSfmReconstruction({
      mediaLayer: { entries: new Map(), order: [], hasMasks: false, pendingVideos: [] },
      dataset: {
        getOriginalImage: vi.fn(async (name: string) => new File([new Uint8Array([1])], name)),
        getSourceType: () => 'local',
      },
      overlay,
      pool,
      settings: { pairing: 'exhaustive' },
    });

    expect(runMatchPairs).toHaveBeenCalledTimes(1);
    const input = (runSparseReconstruct.mock.calls as unknown[][])[0][0] as {
      pairs: Array<{ idA: string; idB: string; inlierCount: number }>;
    };
    expect(input.pairs).toHaveLength(1);
    expect(input.pairs[0]).toMatchObject({ idA: 'u-a', idB: 'u-b', inlierCount: 2 });
    await overlay.dispose();
  });

  it('links non-GPS photos in mixed-GPS preselect mode so no photo has degree 0', async () => {
    const photos = Array.from({ length: 32 }, (_, i) => {
      const uuid = `p-${i}`;
      const path = `images/${i}.jpg` as VfsPath;
      const hasGps = i < 28;
      return {
        uuid,
        path,
        effectivePath: path,
        registeredName: `${i}.jpg`,
        width: 100,
        height: 100,
        orientation: 1,
        wasBaked: false,
        sensorId: 1,
        sensorGroupKey: '100x100',
        metadata: hasGps ? { gpsLat: 37.7 + i * 0.0001, gpsLon: -122.4 } : {},
        sensor: null,
        hasMask: false,
      };
    });
    mockPrepareSfmMediaMetadata.mockResolvedValueOnce({
      photos,
      sensors: new Map([[1, { sensorId: 1, groupKey: '100x100', width: 100, height: 100, sensor: null }]]),
      sensorIdByGroupKey: new Map([['100x100', 1]]),
      uuidToPath: new Map(photos.map((p) => [p.uuid, p.path])),
      pathToUuid: new Map(photos.map((p) => [p.path, p.uuid])),
    });

    const seenPairs: Array<{ idA: string; idB: string }> = [];
    const pool: SfmWorkerPool = {
      concurrency: 1,
      runDetect: vi.fn(async (task) => ({
        uuid: task.uuid,
        features: {
          width: 100,
          height: 100,
          detectScale: 1,
          count: 1,
          xyScaleRespAngle: new Float32Array([10, 10, 1, 1, 0]),
          rgb: new Uint8Array([1, 2, 3]),
          descriptorsU8: new Uint8Array(SIFT_DESC_LEN).fill(1),
        },
        ms: 1,
        storedDirect: false as const,
      })),
      runMatchPairs: vi.fn(async (pairs) => {
        seenPairs.push(...pairs);
        return { results: [], backend: 'wasm' as const };
      }),
      runVerifyPair: vi.fn(async () => null),
      runRetrieval: (async (task) => {
        if (task.op === 'trainCodebook') {
          return { codebook: new Float32Array(SIFT_DESC_LEN), words: 1, iterations: 1 };
        }
        if (task.op === 'vladEncode') {
          return { vector: new Float32Array(SIFT_DESC_LEN).fill(1) };
        }
        if (task.op === 'topKSimilar') {
          const n = photos.length;
          const index = new Int32Array(n * task.k);
          for (let i = 0; i < n; i++) {
            for (let j = 0; j < task.k; j++) {
              index[i * task.k + j] = (i + j + 1) % n;
            }
          }
          return { index, score: new Float32Array(n * task.k).fill(1), k: task.k };
        }
        throw new Error('Unexpected retrieval op');
      }) as SfmWorkerPool['runRetrieval'],
      runSparseReconstruct: vi.fn(async () => ({
        status: 'done' as const,
        cameras: [],
        points: {
          pos: new Float64Array(0),
          col: null,
          colorMask: null,
          viewUuids: [],
          vcount: new Uint32Array(0),
          vcam: new Uint32Array(0),
          vkp: new Uint32Array(0),
          vx: null,
          vy: null,
        },
        summary: {},
        secondaryModels: [],
      })),
      terminateAll: vi.fn(),
      retireDetectWorkers: vi.fn(),
      retireSurplusCpuWorkers: vi.fn(),
    };

    const overlay = await createOpfsOverlayMount({ forceMemory: true });
    await runSfmReconstruction({
      mediaLayer: { entries: new Map(), order: [], hasMasks: false, pendingVideos: [] },
      dataset: {
        getOriginalImage: vi.fn(async (name: string) => new File([new Uint8Array([1])], name)),
        getSourceType: () => 'local',
      },
      overlay,
      pool,
      settings: { pairing: 'auto' },
    });

    const degree = new Map<string, number>();
    for (const p of photos) degree.set(p.uuid, 0);
    for (const pair of seenPairs) {
      degree.set(pair.idA, (degree.get(pair.idA) ?? 0) + 1);
      degree.set(pair.idB, (degree.get(pair.idB) ?? 0) + 1);
    }
    for (const p of photos) {
      expect(degree.get(p.uuid)).toBeGreaterThanOrEqual(1);
    }
    await overlay.dispose();
  });

  it('rejects verified pairs failing ratio or unique-inlier fraction gates', async () => {
    const pathA = 'images/a.jpg' as VfsPath;
    const pathB = 'images/b.jpg' as VfsPath;
    const pathC = 'images/c.jpg' as VfsPath;
    mockPrepareSfmMediaMetadata.mockResolvedValueOnce({
      photos: [
        {
          uuid: 'u-a',
          path: pathA,
          effectivePath: pathA,
          registeredName: 'a.jpg',
          width: 1000,
          height: 1000,
          orientation: 1,
          wasBaked: false,
          sensorId: 1,
          sensorGroupKey: '1000x1000',
          metadata: {},
          sensor: null,
          hasMask: false,
        },
        {
          uuid: 'u-b',
          path: pathB,
          effectivePath: pathB,
          registeredName: 'b.jpg',
          width: 1000,
          height: 1000,
          orientation: 1,
          wasBaked: false,
          sensorId: 1,
          sensorGroupKey: '1000x1000',
          metadata: {},
          sensor: null,
          hasMask: false,
        },
        {
          uuid: 'u-c',
          path: pathC,
          effectivePath: pathC,
          registeredName: 'c.jpg',
          width: 1000,
          height: 1000,
          orientation: 1,
          wasBaked: false,
          sensorId: 1,
          sensorGroupKey: '1000x1000',
          metadata: {},
          sensor: null,
          hasMask: false,
        },
      ],
      sensors: new Map([[1, { sensorId: 1, groupKey: '1000x1000', width: 1000, height: 1000, sensor: null }]]),
      sensorIdByGroupKey: new Map([['1000x1000', 1]]),
      uuidToPath: new Map([
        ['u-a', pathA],
        ['u-b', pathB],
        ['u-c', pathC],
      ]),
      pathToUuid: new Map([
        [pathA, 'u-a'],
        [pathB, 'u-b'],
        [pathC, 'u-c'],
      ]),
    });

    const mkFeat = (): SfmFeatureRecord => ({
      width: 1000,
      height: 1000,
      detectScale: 1,
      count: 200,
      xyScaleRespAngle: new Float32Array(200 * SIFT_KP_STRIDE),
      rgb: new Uint8Array(200 * 3),
      descriptorsU8: new Uint8Array(200 * SIFT_DESC_LEN).fill(1),
    });
    const runSparseReconstruct = vi.fn(async () => ({
      status: 'done' as const,
      cameras: [],
      points: {
        pos: new Float64Array(0),
        col: null,
        colorMask: null,
        viewUuids: [],
        vcount: new Uint32Array(0),
        vcam: new Uint32Array(0),
        vkp: new Uint32Array(0),
        vx: null,
        vy: null,
      },
      summary: {},
      secondaryModels: [],
    }));
    const mkRaw = (idA: string, idB: string, count: number) => ({
      idA,
      idB,
      pairs: new Uint32Array(count * 2),
      distances: new Float32Array(count).fill(0.2),
      count,
    });
    let verifyCall = 0;
    const pool: SfmWorkerPool = {
      concurrency: 1,
      runDetect: vi.fn(async (task) => ({
        uuid: task.uuid,
        features: mkFeat(),
        ms: 1,
        storedDirect: false as const,
      })),
      runMatchPairs: vi.fn(async (pairs, _load, opts) => {
        // Pair 0 (u-a,u-b): 20/200 = 10% (< 15% ratio gate) -> reject
        // Pair 1 (u-a,u-c): 30/30 = 100% but uniqueA = 10 (< ceil(30*0.5)=15) -> reject
        // Pair 2 (u-b,u-c): 20/100 = 20% and uniqueA=12 >= 10, uniqueB=12 >= 10 -> accept
        const raws = [
          mkRaw(pairs[0].idA, pairs[0].idB, 200),
          mkRaw(pairs[1].idA, pairs[1].idB, 30),
          mkRaw(pairs[2].idA, pairs[2].idB, 100),
        ];
        raws.forEach((r, idx) => opts?.onPairDone?.(r, idx + 1, raws.length));
        return { results: raws, backend: 'wasm' as const };
      }),
      runVerifyPair: vi.fn(async (task) => {
        const n = task.ptsA.length >>> 1;
        const mask = new Float32Array(n);
        verifyCall++;
        if (verifyCall === 1) {
          mask.fill(1, 0, 20);
          return {
            F: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
            inlierMask: mask,
            inlierCount: 20,
            hInlierCount: null,
            spread: { count: 20, uniqueA: 20, uniqueB: 20, extentA: 100, extentB: 100 },
          };
        }
        if (verifyCall === 2) {
          mask.fill(1, 0, 30);
          return {
            F: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
            inlierMask: mask,
            inlierCount: 30,
            hInlierCount: null,
            spread: { count: 30, uniqueA: 10, uniqueB: 30, extentA: 100, extentB: 100 },
          };
        }
        mask.fill(1, 0, 20);
        return {
          F: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
          inlierMask: mask,
          inlierCount: 20,
          hInlierCount: null,
          spread: { count: 20, uniqueA: 12, uniqueB: 12, extentA: 100, extentB: 100 },
        };
      }),
      runRetrieval: vi.fn(async () => {
        throw new Error('Unexpected retrieval call');
      }),
      runSparseReconstruct,
      terminateAll: vi.fn(),
      retireDetectWorkers: vi.fn(),
      retireSurplusCpuWorkers: vi.fn(),
    };

    const overlay = await createOpfsOverlayMount({ forceMemory: true });
    await runSfmReconstruction({
      mediaLayer: { entries: new Map(), order: [], hasMasks: false, pendingVideos: [] },
      dataset: {
        getOriginalImage: vi.fn(async (name: string) => new File([new Uint8Array([1])], name)),
        getSourceType: () => 'local',
      },
      overlay,
      pool,
      settings: { pairing: 'exhaustive' },
    });

    // Pair 0 (u-a,u-b): 20/200 = 10% (< 15% ratio gate) -> retained as weak PnP bridge
    // Pair 1 (u-a,u-c): 30/30 = 100% but uniqueA = 10 (< ceil(30*0.35)=11) -> reject
    // Pair 2 (u-b,u-c): 20/100 = 20% and uniqueA=12 >= 8, uniqueB=12 >= 8 -> accept strong
    const input = (runSparseReconstruct.mock.calls as unknown[][])[0][0] as {
      pairs: Array<{ idA: string; idB: string; inlierCount: number; weak?: boolean }>;
    };
    expect(input.pairs).toHaveLength(2);
    expect(input.pairs[0]).toMatchObject({ idA: 'u-a', idB: 'u-b', inlierCount: 20, weak: true });
    expect(input.pairs[1]).toMatchObject({ idA: 'u-b', idB: 'u-c', inlierCount: 20 });
    expect(input.pairs[1].weak).toBeUndefined();
    await overlay.dispose();
  });

  it('computes Brown-Conrady Point3D.error against raw distorted keypoints and resolves width=0 fallback', async () => {
    const { distortNormalizedPoint } = await import('./commit');
    const pathA = 'images/a.heic' as VfsPath;
    const K = { fx: 1000, fy: 1000, cx: 400, cy: 300 };
    const distortion = { k1: -0.25, k2: 0.05 };
    const [xd, yd] = distortNormalizedPoint(1 / 5, 1 / 5, distortion);
    const rawU = K.fx * xd + K.cx;
    const rawV = K.fy * yd + K.cy;

    mockPrepareSfmMediaMetadata.mockResolvedValueOnce({
      photos: [
        {
          uuid: 'u-heic',
          path: pathA,
          effectivePath: pathA,
          registeredName: 'a.heic',
          width: 0,
          height: 0,
          orientation: 1,
          wasBaked: false,
          sensorId: 1,
          sensorGroupKey: 'image:u-heic',
          metadata: {},
          sensor: null,
          hasMask: false,
        },
      ],
      sensors: new Map([[1, { sensorId: 1, groupKey: 'image:u-heic', width: 0, height: 0, sensor: null }]]),
      sensorIdByGroupKey: new Map([['image:u-heic', 1]]),
      uuidToPath: new Map([['u-heic', pathA]]),
      pathToUuid: new Map([[pathA, 'u-heic']]),
    });

    const pool: SfmWorkerPool = {
      concurrency: 1,
      runDetect: vi.fn(async (task) => ({
        uuid: task.uuid,
        features: {
          width: 801,
          height: 601,
          detectScale: 1,
          count: 1,
          xyScaleRespAngle: new Float32Array([rawU, rawV, 1, 1, 0]),
          rgb: new Uint8Array([1, 2, 3]),
          descriptorsU8: new Uint8Array(SIFT_DESC_LEN).fill(1),
        },
        ms: 1,
        storedDirect: false as const,
      })),
      runMatchPairs: vi.fn(async () => ({ results: [], backend: 'wasm' as const })),
      runVerifyPair: vi.fn(async () => null),
      runRetrieval: vi.fn(async () => {
        throw new Error('Unexpected retrieval call');
      }),
      runSparseReconstruct: vi.fn(async () => ({
        status: 'done' as const,
        cameras: [
          {
            uuid: 'u-heic',
            R: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
            t: [0, 0, 0] as [number, number, number],
            K,
          },
        ],
        points: {
          pos: new Float64Array([1, 1, 5]),
          col: new Uint8Array([10, 20, 30]),
          colorMask: new Uint8Array([1]),
          viewUuids: ['u-heic'],
          vcount: new Uint32Array([1]),
          vcam: new Uint32Array([0]),
          vkp: new Uint32Array([0]),
          vx: new Float32Array([0]),
          vy: new Float32Array([0]),
        },
        summary: {
          selfCalDistortion: [{ sensorId: 1, full: true, ...distortion }],
        },
        secondaryModels: [
          {
            name: 'component-1',
            cameras: [
              {
                uuid: 'u-heic',
                R: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
                t: [0, 0, 0] as [number, number, number],
                K,
              },
            ],
            points: {
              pos: new Float64Array([1, 1, 5]),
              col: new Uint8Array([10, 20, 30]),
              colorMask: new Uint8Array([1]),
              viewUuids: ['u-heic'],
              vcount: new Uint32Array([1]),
              vcam: new Uint32Array([0]),
              vkp: new Uint32Array([0]),
              vx: new Float32Array([0]),
              vy: new Float32Array([0]),
            },
            componentImageUuids: ['u-heic'],
            summary: {
              selfCalDistortion: [{ sensorId: 1, full: true, ...distortion }],
            },
          },
        ],
      })),
      terminateAll: vi.fn(),
      retireDetectWorkers: vi.fn(),
      retireSurplusCpuWorkers: vi.fn(),
    };

    const overlay = await createOpfsOverlayMount({ forceMemory: true });
    const result = await runSfmReconstruction({
      mediaLayer: { entries: new Map(), order: [], hasMasks: false, pendingVideos: [] },
      dataset: {
        getOriginalImage: vi.fn(async (name: string) => new File([new Uint8Array([1])], name)),
        getSourceType: () => 'local',
      },
      overlay,
      pool,
    });

    // Camera width/height fell back from 0 to featureMeta (801x601).
    expect(result.secondaryModelPayloads[0].solvedCameras[0].width).toBe(801);
    expect(result.secondaryModelPayloads[0].solvedCameras[0].height).toBe(601);
    // Exact Brown-Conrady projection vs raw distorted keypoint gives ~0 px error.
    expect(result.secondaryModelPayloads[0].solvedPoints[0].error).toBeLessThan(1e-3);
    await overlay.dispose();
  });

  it('keys deterministicPhotoUuid stably on entry.path across effectivePath and dimension changes', async () => {
    const pathA = 'images/photo.jpg' as VfsPath;
    const seenUuids: string[] = [];
    mockPrepareSfmMediaMetadata.mockImplementation(async (_ml, _ds, _ov, _s, opts) => {
      seenUuids.push(
        opts!.createUuid!(
          {
            path: pathA,
            registeredName: 'photo.jpg',
            effectivePath: seenUuids.length === 0 ? undefined : ('media/oriented/b.jpg' as VfsPath),
            width: seenUuids.length === 0 ? 1000 : 800,
            height: seenUuids.length === 0 ? 800 : 1000,
            orientation: 1,
            sourceKind: 'photo',
            registrationStatus: 'unposed',
          },
          0,
        ),
      );
      return {
        photos: [],
        sensors: new Map(),
        sensorIdByGroupKey: new Map(),
        uuidToPath: new Map(),
        pathToUuid: new Map(),
      };
    });

    const pool: SfmWorkerPool = {
      concurrency: 1,
      runDetect: vi.fn(),
      runMatchPairs: vi.fn(async () => ({ results: [], backend: 'wasm' as const })),
      runVerifyPair: vi.fn(async () => null),
      runRetrieval: vi.fn(),
      runSparseReconstruct: vi.fn(async () => ({
        status: 'done' as const,
        cameras: [],
        points: {
          pos: new Float64Array(0),
          col: null,
          colorMask: null,
          viewUuids: [],
          vcount: new Uint32Array(0),
          vcam: new Uint32Array(0),
          vkp: new Uint32Array(0),
          vx: null,
          vy: null,
        },
        summary: {},
        secondaryModels: [],
      })),
      terminateAll: vi.fn(),
      retireDetectWorkers: vi.fn(),
      retireSurplusCpuWorkers: vi.fn(),
    };

    const overlay = await createOpfsOverlayMount({ forceMemory: true });
    await runSfmReconstruction({
      mediaLayer: { entries: new Map(), order: [], hasMasks: false, pendingVideos: [] },
      dataset: { getOriginalImage: vi.fn(), getSourceType: () => 'local' },
      overlay,
      pool,
    });
    await runSfmReconstruction({
      mediaLayer: { entries: new Map(), order: [], hasMasks: false, pendingVideos: [] },
      dataset: { getOriginalImage: vi.fn(), getSourceType: () => 'local' },
      overlay,
      pool,
    });

    expect(seenUuids).toHaveLength(2);
    expect(seenUuids[0]).toBe(seenUuids[1]);
    await overlay.dispose();
  });

  it('rejects queued waiters cleanly when dead-worker replacement factory throws', async () => {
    let created = 0;
    const pool = createSfmWorkerPool({
      hasWebGpu: false,
      concurrency: 1,
      createCpuWorker: () => {
        created++;
        if (created > 1) {
          throw new Error('Worker spawn failed');
        }
        return new MockWorker((_msg, self) => {
          self.onerror?.({ message: 'boom' } as ErrorEvent);
        });
      },
    });

    const p1 = pool.runVerifyPair({ ptsA: new Float32Array(4), ptsB: new Float32Array(4) });
    const p2 = pool.runVerifyPair({ ptsA: new Float32Array(4), ptsB: new Float32Array(4) });

    await expect(p1).rejects.toThrow(/boom/);
    await expect(p2).rejects.toThrow(/Worker spawn failed/);
    pool.terminateAll();
  });

  it('propagates non-abort loadDescriptors I/O errors on the WebGPU path instead of swallowing them', async () => {
    const gpuWorkers: MockWorker[] = [];
    const pool = createSfmWorkerPool({
      hasWebGpu: true,
      concurrency: 1,
      createGpuWorker: () => {
        const w = new MockWorker((msg, self) => {
          if (msg.type === 'begin') {
            self.emit({
              id: msg.id,
              ok: true,
              type: 'begin',
              result: { ok: true, adapter: 'mock', budgetBytes: 1024 * 1024 },
            });
          }
        });
        gpuWorkers.push(w);
        return w;
      },
    });

    await expect(
      pool.runMatchPairs([{ idA: 'a', idB: 'b' }], async () => {
        throw new Error('OPFS read failed');
      }),
    ).rejects.toThrow(/OPFS read failed/);
    expect(gpuWorkers[0].terminated).toBe(true);
    pool.terminateAll();
  });

  it('does not retain results array when onPairDone is provided', async () => {
    const seen: string[] = [];
    const pool = createSfmWorkerPool({
      hasWebGpu: true,
      concurrency: 1,
      createGpuWorker: () =>
        new MockWorker((msg, self) => {
          if (msg.type === 'begin') {
            self.emit({
              id: msg.id,
              ok: true,
              type: 'begin',
              result: { ok: true, adapter: 'mock', budgetBytes: 32 * 1024 * 1024 },
            });
          } else if (msg.type === 'match') {
            self.emit({
              id: msg.id,
              ok: true,
              type: 'match',
              pairs: new Uint32Array([0, 1]),
              distances: new Float32Array([0.2]),
              count: 1,
            });
          } else if (msg.type === 'end') {
            self.emit({ id: msg.id, ok: true, type: 'end' });
          }
        }),
    });

    const summary = await pool.runMatchPairs(
      [
        { idA: 'a', idB: 'b' },
        { idA: 'b', idB: 'c' },
      ],
      async (id) => new Uint8Array(SIFT_DESC_LEN).fill(id.charCodeAt(0)),
      {
        onPairDone: (res) => {
          seen.push(`${res.idA}:${res.idB}`);
        },
      },
    );

    expect(summary.backend).toBe('webgpu');
    expect(seen).toHaveLength(2);
    expect(summary.results).toHaveLength(0);
    pool.terminateAll();
  });

  it('retries bounded { needs } responses instead of failing after a single eviction miss', async () => {
    let attemptsForAB = 0;
    const pool = createSfmWorkerPool({
      hasWebGpu: true,
      concurrency: 1,
      createGpuWorker: () =>
        new MockWorker((msg, self) => {
          if (msg.type === 'begin') {
            self.emit({
              id: msg.id,
              ok: true,
              type: 'begin',
              result: { ok: true, adapter: 'mock', budgetBytes: 32 * 1024 * 1024 },
            });
          } else if (msg.type === 'match') {
            attemptsForAB++;
            if (attemptsForAB < 3) {
              self.emit({ id: msg.id, ok: true, type: 'match', needs: ['a'] });
              return;
            }
            self.emit({
              id: msg.id,
              ok: true,
              type: 'match',
              pairs: new Uint32Array([0, 1]),
              distances: new Float32Array([0.15]),
              count: 1,
            });
          } else if (msg.type === 'end') {
            self.emit({ id: msg.id, ok: true, type: 'end' });
          }
        }),
    });

    const summary = await pool.runMatchPairs(
      [{ idA: 'a', idB: 'b' }],
      async (id) => new Uint8Array(SIFT_DESC_LEN).fill(id.charCodeAt(0)),
    );

    expect(summary.backend).toBe('webgpu');
    expect(attemptsForAB).toBe(3);
    expect(summary.results[0].count).toBe(1);
    pool.terminateAll();
  });

  it('calls beforeDispatch even on GPU LRU cache hits and transfers owned descriptors zero-copy', async () => {
    const gpuCache = new Set<string>();
    const transferredLengths: number[] = [];
    const pool = createSfmWorkerPool({
      hasWebGpu: true,
      concurrency: 1,
      createGpuWorker: () => {
        const w = new MockWorker((msg, self) => {
          if (msg.type === 'begin') {
            self.emit({
              id: msg.id,
              ok: true,
              type: 'begin',
              result: { ok: true, adapter: 'mock', budgetBytes: 64 * 1024 * 1024 },
            });
          } else if (msg.type === 'match') {
            if (msg.descA) gpuCache.add(msg.idA as string);
            if (msg.descB) gpuCache.add(msg.idB as string);
            self.emit({
              id: msg.id,
              ok: true,
              type: 'match',
              pairs: new Uint32Array([0, 1]),
              distances: new Float32Array([0.1]),
              count: 1,
            });
          } else if (msg.type === 'end') {
            self.emit({ id: msg.id, ok: true, type: 'end' });
          }
        });
        const origPost = w.postMessage.bind(w);
        w.postMessage = (message: unknown, transfer?: Transferable[]) => {
          transferredLengths.push(transfer?.length ?? 0);
          origPost(message);
        };
        return w;
      },
    });

    const beforeDispatch = vi.fn();
    const summary = await pool.runMatchPairs(
      [
        { idA: 'a', idB: 'b' },
        { idA: 'a', idB: 'b' },
      ],
      async () => ({ desc: new Uint8Array(SIFT_DESC_LEN).fill(7), owned: true }),
      { beforeDispatch },
    );

    expect(summary.backend).toBe('webgpu');
    // Second pair is a complete GPU LRU cache hit, yet beforeDispatch still ran twice.
    expect(beforeDispatch).toHaveBeenCalledTimes(2);
    // [begin=0, match1=2 owned buffers, match2=0 cache hit, end=0]
    expect(transferredLengths).toEqual([0, 2, 0, 0]);
    pool.terminateAll();
  });

  it('aborts active and queued tasks on a caller-supplied pool when external signal fires', async () => {
    const pathA = 'images/a.jpg' as VfsPath;
    mockPrepareSfmMediaMetadata.mockResolvedValueOnce({
      photos: [
        {
          uuid: 'u-a',
          path: pathA,
          effectivePath: pathA,
          registeredName: 'a.jpg',
          width: 100,
          height: 100,
          orientation: 1,
          wasBaked: false,
          sensorId: 1,
          sensorGroupKey: '100x100',
          metadata: {},
          sensor: null,
          hasMask: false,
        },
      ],
      sensors: new Map([[1, { sensorId: 1, groupKey: '100x100', width: 100, height: 100, sensor: null }]]),
      sensorIdByGroupKey: new Map([['100x100', 1]]),
      uuidToPath: new Map([['u-a', pathA]]),
      pathToUuid: new Map([[pathA, 'u-a']]),
    });

    const controller = new AbortController();
    const pool = createSfmWorkerPool({
      hasWebGpu: false,
      concurrency: 1,
      createDetectWorker: () =>
        new MockWorker(() => {
          controller.abort(new DOMException('Cancelled', 'AbortError'));
        }),
    });
    const terminateSpy = vi.spyOn(pool, 'terminateAll');
    const overlay = await createOpfsOverlayMount({ forceMemory: true });

    await expect(
      runSfmReconstruction({
        mediaLayer: { entries: new Map(), order: [], hasMasks: false, pendingVideos: [] },
        dataset: {
          getOriginalImage: vi.fn(async (name: string) => new File([new Uint8Array([1])], name)),
          getSourceType: () => 'local',
        },
        overlay,
        pool,
        signal: controller.signal,
      }),
    ).rejects.toMatchObject({ name: 'AbortError' });

    expect(terminateSpy).toHaveBeenCalledTimes(1);
    await overlay.dispose();
  });
});

describe('Wave 1B concurrency, faint retry, sequential retrieval, and bridge repair', () => {
  it('allows worker pool concurrency up to 32 (and clamps above 32)', () => {
    const p16 = createSfmWorkerPool({ hasWebGpu: false, concurrency: 16 });
    const p64 = createSfmWorkerPool({ hasWebGpu: false, concurrency: 64 });
    expect(p16.concurrency).toBe(16);
    expect(p64.concurrency).toBe(32);
    p16.terminateAll();
    p64.terminateAll();
  });

  it('detects sequential capture filenames and rejects random UUID names', () => {
    const dscPhotos = Array.from({ length: 10 }, (_, i) => ({
      registeredName: `_DSC${8679 + i}.JPG`,
    }));
    expect(hasSequentialCaptureOrder(dscPhotos)).toBe(true);

    const uuidPhotos = [
      'a1b2c3d4-1111-4000-8000-000000000001.jpg',
      'f9e8d7c6-2222-4000-8000-000000000002.jpg',
      '0123abcd-3333-4000-8000-000000000003.jpg',
      'deadbeef-4444-4000-8000-000000000004.jpg',
      'cafe0011-5555-4000-8000-000000000005.jpg',
    ].map((registeredName) => ({ registeredName }));
    expect(hasSequentialCaptureOrder(uuidPhotos)).toBe(false);
  });

  it('retries faint photos at half contrast with >=2 orientations and keeps the larger result', async () => {
    const calls: Array<{ contrastThreshold?: number; maxKeypoints?: number; maxOrientations?: number }> = [];
    const makeFlatCount = (count: number) => new Float32Array(count * SIFT_FLAT_STRIDE + 2);
    const detectFn = vi.fn(async (_d: Uint8ClampedArray | Uint8Array, _w: number, _h: number, opts?: { contrastThreshold?: number; maxKeypoints?: number; maxOrientations?: number }) => {
      calls.push(opts ?? {});
      if (calls.length === 1) return { flat: makeFlatCount(200), ms: 5 };
      return { flat: makeFlatCount(900), ms: 7 };
    });

    const out = await runDetectSiftWithRetry(
      new Uint8Array(618 * 411 * 4),
      { targetWidth: 618, targetHeight: 411, maxKeypoints: 10_000, contrastThreshold: 0.01 },
      detectFn,
    );
    expect(out.retried).toBe(true);
    expect(Math.floor((out.flat.length - 2) / SIFT_FLAT_STRIDE)).toBe(900);
    // Low-res frame defaults to maxOrientations=2.
    expect(calls[0].maxOrientations).toBe(2);
    expect(calls[0].contrastThreshold).toBeCloseTo(0.01, 6);
    expect(calls[1].contrastThreshold).toBeCloseTo(0.005, 6);
    expect(calls[1].maxOrientations).toBe(2);

    // Sufficient keypoints (>= area-scaled faintThreshold capped at 40% of maxKeypoints = 4000) skips retry,
    // and unspecified maxOrientations defaults to 2 even above 1024px.
    const noRetryCalls: Array<{ maxOrientations?: number }> = [];
    const noRetryOut = await runDetectSiftWithRetry(
      new Uint8Array(1600 * 1200 * 4),
      { targetWidth: 1600, targetHeight: 1200, maxKeypoints: 10_000 },
      async (_d, _w, _h, opts) => {
        noRetryCalls.push({ maxOrientations: opts?.maxOrientations });
        return { flat: makeFlatCount(4500), ms: 4 };
      },
    );
    expect(noRetryOut.retried).toBe(false);
    expect(noRetryCalls).toEqual([{ maxOrientations: 2 }]);
  });

  it('caps bridge repair pairs at 128 and skips singleton components in section 1', async () => {
    const { MAX_BRIDGE_REPAIR_PAIRS, selectDiverseRetrievalIndex, DEFAULT_RETRIEVAL_WORDS } =
      await import('./pairPlanning');
    const { DEFAULT_KMEANS_ITERATIONS } = await import('./retrievalMath');
    const { rootSiftRowToU8 } = await import('./siftParse');
    expect(DEFAULT_RETRIEVAL_WORDS).toBe(64);
    expect(DEFAULT_KMEANS_ITERATIONS).toBe(8);
    expect(MAX_BRIDGE_REPAIR_PAIRS).toBe(128);

    // 25 disconnected photos with sequential order & no strong matches -> capped at 128 pairs.
    const photos = Array.from({ length: 25 }, (_, i) => ({
      uuid: `p-${i}`,
      registeredName: `_DSC${9000 + i}.JPG`,
    }));
    const repair = planBridgeRepairPairs(photos, [], new Set(), null, 0, true);
    expect(repair.length).toBeLessThanOrEqual(MAX_BRIDGE_REPAIR_PAIRS);
    expect(repair.length).toBe(MAX_BRIDGE_REPAIR_PAIRS);

    // Single isolated camera with no VLAD / no sequential order produces no section-1 bridge pair.
    const isolated = planBridgeRepairPairs(
      [
        { uuid: 'a', registeredName: 'x.jpg' },
        { uuid: 'b', registeredName: 'y.jpg' },
        { uuid: 'c', registeredName: 'z.jpg' },
      ],
      [{ idA: 'a', idB: 'b', inliers: new Uint32Array(30), F: [1, 0, 0, 0, 1, 0, 0, 0, 1], inlierCount: 15 }],
      new Set(['a__b']),
      null,
      0,
      false,
    );
    expect(isolated).toEqual([]);

    // Diverse cross-ring selection skips a duplicate of the first extra and picks an orthogonal vector.
    const vecs = new Float32Array([
      1, 0, 0, 0,       // 0: query
      0.9, 0.435, 0, 0, // 1: top-k
      0.6, 0.8, 0, 0,   // 2: first extra (taken)
      0.58, 0.81, 0, 0, // 3: near-duplicate of 2 -> dot(2,3) > dot(0,3), skipped
      0.5, 0, 0.866, 0, // 4: orthogonal extra -> kept
    ]);
    const ranked = new Int32Array([
      1, 2, 3, 4,
      0, 2, 3, 4,
      0, 1, 3, 4,
      0, 1, 2, 4,
      0, 1, 2, 3,
    ]);
    const diverse = selectDiverseRetrievalIndex(vecs, 4, ranked, null, 5, 1, 2, 4);
    expect(diverse.width).toBe(3);
    expect(Array.from(diverse.index.subarray(0, 3))).toEqual([1, 2, 4]);

    // 4x unrolled rootSiftRowToU8 matches naive reference bit-for-bit (aligned and tail lengths).
    for (const dim of [128, 131]) {
      const flat = new Float32Array(dim);
      for (let j = 0; j < dim; j++) flat[j] = ((j * 37) % 101 - 50) / 17;
      const got = new Uint8Array(dim);
      rootSiftRowToU8(flat, 0, got, 0, dim);

      const expected = new Uint8Array(dim);
      let l1 = 0;
      for (let j = 0; j < dim; j++) l1 += flat[j] < 0 ? -flat[j] : flat[j];
      const inv = 1 / l1;
      for (let j = 0; j < dim; j++) {
        const q = (Math.sqrt((flat[j] < 0 ? -flat[j] : flat[j]) * inv) * 512 + 0.5) | 0;
        expected[j] = q <= 0 ? 0 : q >= 255 ? 255 : q;
      }
      expect(got).toEqual(expected);
    }
  });

  it('plans component bridge repair pairs using highest VLAD similarity and rescues low-degree cameras', () => {
    const photos = ['a', 'b', 'c', 'd'].map((uuid, i) => ({
      uuid,
      registeredName: `_DSC${8700 + i}.JPG`,
    }));
    // Two disconnected components: {a, b} and {c, d}
    const verified = [
      { idA: 'a', idB: 'b', inliers: new Uint32Array(30), F: [1, 0, 0, 0, 1, 0, 0, 0, 1], inlierCount: 15 },
      { idA: 'c', idB: 'd', inliers: new Uint32Array(30), F: [1, 0, 0, 0, 1, 0, 0, 0, 1], inlierCount: 15 },
    ];
    const tried = new Set<string>(['a__b', 'c__d']);
    // VLAD dim = 2: b and c point in the same direction (highest cross-component similarity).
    const vladVectors = new Float32Array([
      1, 0, // a
      0, 1, // b
      0, 1, // c
      -1, 0, // d
    ]);

    const bridge = planBridgeRepairPairs(photos, verified, tried, vladVectors, 2, true);
    expect(bridge.length).toBeGreaterThan(0);
    // Highest-similarity bridge pair b__c must come first.
    expect(bridge[0]).toEqual({ idA: 'b', idB: 'c' });
    // Already-tried pairs must never be re-queued.
    expect(bridge.some((p) => (p.idA === 'a' && p.idB === 'b') || (p.idA === 'c' && p.idB === 'd'))).toBe(false);
  });

  it('unions sequential backbone into retrieval mode for sequentially numbered captures', async () => {
    const count = 35;
    const photos = Array.from({ length: count }, (_, i) => {
      const path = `images/_DSC${8679 + i}.JPG` as VfsPath;
      return {
        uuid: `u-${i}`,
        path,
        effectivePath: path,
        registeredName: `_DSC${8679 + i}.JPG`,
        width: 618,
        height: 411,
        orientation: 1,
        wasBaked: false,
        sensorId: 1,
        sensorGroupKey: '618x411',
        metadata: {},
        sensor: null,
        hasMask: false,
      };
    });
    mockPrepareSfmMediaMetadata.mockResolvedValueOnce({
      photos,
      sensors: new Map([[1, { sensorId: 1, groupKey: '618x411', width: 618, height: 411, sensor: null }]]),
      sensorIdByGroupKey: new Map([['618x411', 1]]),
      uuidToPath: new Map(photos.map((p) => [p.uuid, p.path])),
      pathToUuid: new Map(photos.map((p) => [p.path, p.uuid])),
    });

    let firstPassPairs: Array<{ idA: string; idB: string }> = [];
    let matchCall = 0;
    const pool: SfmWorkerPool = {
      concurrency: 2,
      runDetect: vi.fn(async (task) => ({
        uuid: task.uuid,
        features: {
          width: 618,
          height: 411,
          detectScale: 1,
          count: 1,
          xyScaleRespAngle: new Float32Array([10, 10, 1, 1, 0]),
          rgb: new Uint8Array([1, 2, 3]),
          descriptorsU8: new Uint8Array(SIFT_DESC_LEN).fill(1),
        },
        ms: 1,
        storedDirect: false as const,
      })),
      runMatchPairs: vi.fn(async (pairs) => {
        if (matchCall++ === 0) firstPassPairs = pairs;
        return { results: [], backend: 'wasm' as const };
      }),
      runVerifyPair: vi.fn(async () => null),
      runRetrieval: vi.fn(async (task) => {
        if (task.op === 'trainCodebook') {
          return { codebook: new Float32Array(SIFT_DESC_LEN * 2), words: 2, iterations: 1 };
        }
        if (task.op === 'vladEncode') {
          return { vector: new Float32Array(SIFT_DESC_LEN * 2) };
        }
        // Return empty retrieval neighbors (-1) so only sequential backbone pairs remain.
        const rows = (task.to ?? count) - (task.from ?? 0);
        return { index: new Int32Array(rows * task.k).fill(-1), score: new Float32Array(rows * task.k), k: task.k };
      }) as SfmWorkerPool['runRetrieval'],
      runSparseReconstruct: vi.fn(async () => ({
        status: 'done' as const,
        cameras: [],
        points: {
          pos: new Float64Array(0),
          col: null,
          colorMask: null,
          viewUuids: [],
          vcount: new Uint32Array(0),
          vcam: new Uint32Array(0),
          vkp: new Uint32Array(0),
          vx: null,
          vy: null,
        },
        summary: {},
        secondaryModels: [],
      })),
      terminateAll: vi.fn(),
      retireDetectWorkers: vi.fn(),
      retireSurplusCpuWorkers: vi.fn(),
    };

    const overlay = await createOpfsOverlayMount({ forceMemory: true });
    await runSfmReconstruction({
      mediaLayer: { entries: new Map(), order: [], hasMasks: false, pendingVideos: [] },
      dataset: {
        getOriginalImage: vi.fn(async (name: string) => new File([new Uint8Array([1])], name)),
        getSourceType: () => 'local',
      },
      overlay,
      pool,
      settings: { pairing: 'retrieval' },
    });

    // Sequential backbone links adjacent photos (u-0 <-> u-1) and wraps around (u-0 <-> u-34).
    const keys = new Set(firstPassPairs.map((p) => `${p.idA}__${p.idB}`));
    expect(keys.has('u-0__u-1')).toBe(true);
    expect(keys.has('u-0__u-34')).toBe(true);
    await overlay.dispose();
  });
});

describe('Wave 1C persistent MatchSession and streaming detection-matching pipeline', () => {
  it('reuses a single GPU worker across multiple enqueuePairs waves with per-pair ratioThreshold and terminates on close()', async () => {
    const gpuWorkers: MockWorker[] = [];
    const ratioByPair = new Map<string, number>();
    const gpuCache = new Set<string>();
    const pool = createSfmWorkerPool({
      hasWebGpu: true,
      concurrency: 2,
      createGpuWorker: () => {
        const w = new MockWorker((msg, self) => {
          if (msg.type === 'begin') {
            self.emit({
              id: msg.id,
              ok: true,
              type: 'begin',
              result: { ok: true, adapter: 'mock', budgetBytes: 64 * 1024 * 1024 },
            });
          } else if (msg.type === 'match') {
            const key = `${msg.idA}__${msg.idB}`;
            ratioByPair.set(key, msg.ratioThreshold as number);
            if (msg.descA) gpuCache.add(msg.idA as string);
            if (msg.descB) gpuCache.add(msg.idB as string);
            self.emit({
              id: msg.id,
              ok: true,
              type: 'match',
              pairs: new Uint32Array([0, 1]),
              distances: new Float32Array([0.1]),
              count: 1,
            });
          } else if (msg.type === 'end') {
            self.emit({ id: msg.id, ok: true, type: 'end' });
          }
        });
        gpuWorkers.push(w);
        return w;
      },
    });

    const loadDescriptors = vi.fn(async () => ({ desc: new Uint8Array(SIFT_DESC_LEN).fill(3), owned: true }));
    const seen: string[] = [];
    const session = pool.openMatchSession!(loadDescriptors, {
      ratioThreshold: 0.8,
      onPairDone: (res) => {
        seen.push(`${res.idA}__${res.idB}`);
      },
    });

    // Wave A: backbone
    session.enqueuePairs([{ idA: 'a', idB: 'b' }]);
    await session.drain();
    // Wave B: retrieval (reuses 'a' and 'b' from warm VRAM cache)
    session.enqueuePairs([{ idA: 'a', idB: 'c' }]);
    await session.drain();
    // Wave C: bridge repair with relaxed ratio threshold
    session.enqueuePairs([{ idA: 'b', idB: 'c' }], { ratioThreshold: 0.85 });
    const summary = await session.finish();
    await session.close();

    expect(gpuWorkers).toHaveLength(1);
    expect(gpuWorkers[0].terminated).toBe(true);
    expect(summary.backend).toBe('webgpu');
    expect(seen).toEqual(['a__b', 'a__c', 'b__c']);
    expect(ratioByPair.get('a__b')).toBe(0.8);
    expect(ratioByPair.get('a__c')).toBe(0.8);
    expect(ratioByPair.get('b__c')).toBe(0.85);
    // Each image descriptor buffer loaded only once across all 3 waves!
    expect(loadDescriptors).toHaveBeenCalledTimes(3);
    pool.terminateAll();
  });

  it('defers CPU WASM fallback pairs until setAllowCpuFallback(true) when WebGPU is unavailable', async () => {
    let wasmCalls = 0;
    const pool = createSfmWorkerPool({
      hasWebGpu: false,
      concurrency: 1,
      createCpuWorker: () =>
        new MockWorker((msg, self) => {
          if (msg.type === 'matchWasm') {
            wasmCalls++;
            self.emit({
              id: msg.id,
              ok: true,
              type: 'matchWasm',
              pairs: new Uint32Array([0, 1]),
              distances: new Float32Array([0.1]),
              count: 1,
            });
          }
        }),
    });

    const session = pool.openMatchSession!(
      async () => new Uint8Array(SIFT_DESC_LEN).fill(1),
      { deferCpuFallback: true },
    );
    session.enqueuePairs([{ idA: 'a', idB: 'b' }]);
    await new Promise((r) => setTimeout(r, 20));
    expect(wasmCalls).toBe(0);

    session.setAllowCpuFallback(true);
    const summary = await session.finish();
    await session.close();
    expect(wasmCalls).toBe(1);
    expect(summary.backend).toBe('wasm');
    expect(summary.results).toHaveLength(1);
    pool.terminateAll();
  });

  it('streams early pairs before remaining images finish detection, avoids duplicates, and reuses in-flight codebook samples', async () => {
    const entriesMap = new Map<VfsPath, import('../store/core/sceneLayers').MediaEntry>();
    const order: VfsPath[] = [];
    ['a.jpg', 'b.jpg', 'c.jpg'].forEach((name) => {
      const path = `images/${name}` as VfsPath;
      entriesMap.set(path, {
        path,
        registeredName: name,
        orientation: 1,
        width: 640,
        height: 480,
        sourceKind: 'photo',
        registrationStatus: 'unposed',
      });
      order.push(path);
    });

    mockPrepareSfmMediaMetadata.mockImplementationOnce(async (_ml, _ds, _ov, _s, opts) => {
      const generated = order.map((path, idx) => {
        const entry = entriesMap.get(path)!;
        const uuid = opts!.createUuid!(entry, idx);
        return {
          uuid,
          path,
          effectivePath: path,
          registeredName: entry.registeredName,
          width: 640,
          height: 480,
          orientation: 1,
          wasBaked: false,
          sensorId: 1,
          sensorGroupKey: '640x480',
          metadata: {},
          sensor: null,
          hasMask: false,
        };
      });
      return {
        photos: generated,
        sensors: new Map([[1, { sensorId: 1, groupKey: '640x480', width: 640, height: 480, sensor: null }]]),
        sensorIdByGroupKey: new Map([['640x480', 1]]),
        uuidToPath: new Map(generated.map((p) => [p.uuid, p.path])),
        pathToUuid: new Map(generated.map((p) => [p.path, p.uuid])),
      };
    });

    let resolveImage2!: () => void;
    const image2Gate = new Promise<void>((r) => {
      resolveImage2 = r;
    });
    let image2Done = false;
    let image2Uuid: string | null = null;
    const uuidByName = new Map<string, string>();
    const enqueuedDuringDetection: Array<{ pair: string; beforeImage2Done: boolean }> = [];
    const allEnqueuedKeys: string[] = [];
    let sessionClosed = false;

    const pool: SfmWorkerPool = {
      concurrency: 3,
      runDetect: vi.fn(async (task) => {
        const isImg2 = task.blob instanceof File && task.blob.name === 'c.jpg';
        if (task.blob instanceof File) uuidByName.set(task.blob.name, task.uuid);
        if (isImg2) {
          image2Uuid = task.uuid;
          await image2Gate;
          image2Done = true;
        }
        return {
          uuid: task.uuid,
          features: {
            width: 640,
            height: 480,
            detectScale: 1,
            count: 1,
            xyScaleRespAngle: new Float32Array([10, 10, 1, 1, 0]),
            rgb: new Uint8Array([1, 2, 3]),
            descriptorsU8: new Uint8Array(SIFT_DESC_LEN).fill(1),
          },
          ms: 1,
          storedDirect: false as const,
          codebookSample: new Float32Array(SIFT_DESC_LEN).fill(0.25),
        };
      }),
      runMatchPairs: vi.fn(async () => ({ results: [], backend: 'wasm' as const })),
      openMatchSession: vi.fn((_load, opts) => ({
        isGpuActive: true,
        enqueuePairs(pairs: readonly { idA: string; idB: string }[]) {
          for (const p of pairs) {
            const key = `${p.idA}__${p.idB}`;
            allEnqueuedKeys.push(key);
            enqueuedDuringDetection.push({ pair: key, beforeImage2Done: !image2Done });
            if (image2Uuid && p.idA !== image2Uuid && p.idB !== image2Uuid) {
              // Unblock image 2 once (img0, img1) has already streamed to MatchSession!
              resolveImage2();
            }
            opts?.onPairDone?.(
              {
                idA: p.idA,
                idB: p.idB,
                pairs: new Uint32Array(0),
                distances: new Float32Array(0),
                count: 0,
              },
              allEnqueuedKeys.length,
              allEnqueuedKeys.length,
            );
          }
        },
        setAllowCpuFallback() {},
        async drain() {},
        async finish() {
          return { results: [], backend: 'webgpu' as const };
        },
        async close() {
          sessionClosed = true;
        },
      })),
      runVerifyPair: vi.fn(async () => null),
      runRetrieval: vi.fn(async () => {
        throw new Error('Unexpected retrieval call');
      }),
      runSparseReconstruct: vi.fn(async () => ({
        status: 'done' as const,
        cameras: [],
        points: {
          pos: new Float64Array(0),
          col: null,
          colorMask: null,
          viewUuids: [],
          vcount: new Uint32Array(0),
          vcam: new Uint32Array(0),
          vkp: new Uint32Array(0),
          vx: null,
          vy: null,
        },
        summary: {},
        secondaryModels: [],
      })),
      terminateAll: vi.fn(),
      retireDetectWorkers: vi.fn(),
      retireSurplusCpuWorkers: vi.fn(),
    };

    const overlay = await createOpfsOverlayMount({ forceMemory: true });
    await runSfmReconstruction({
      mediaLayer: { entries: entriesMap, order, hasMasks: false, pendingVideos: [] },
      dataset: {
        getOriginalImage: vi.fn(async (name: string) => new File([new Uint8Array([1])], name)),
        getSourceType: () => 'local',
      },
      overlay,
      pool,
      settings: { pairing: 'exhaustive' },
    });

    const uA = uuidByName.get('a.jpg')!;
    const uB = uuidByName.get('b.jpg')!;
    const abKey = uA <= uB ? `${uA}__${uB}` : `${uB}__${uA}`;
    // (a, b) MUST have streamed to MatchSession BEFORE image 2 finished detection!
    expect(enqueuedDuringDetection.find((e) => e.pair === abKey)?.beforeImage2Done).toBe(true);
    // Exhaustive 3 images => exactly 3 unique pairs, zero duplicates across phases.
    expect(new Set(allEnqueuedKeys).size).toBe(3);
    expect(allEnqueuedKeys).toHaveLength(3);
    expect(sessionClosed).toBe(true);
    await overlay.dispose();
  });

  it('reuses in-flight codebookSample from detect workers during retrieval training without extra OPFS descriptor reads', async () => {
    const entriesMap = new Map<VfsPath, import('../store/core/sceneLayers').MediaEntry>();
    const order: VfsPath[] = [];
    for (let i = 0; i < 4; i++) {
      const name = `photo_${i}.jpg`;
      const path = `images/${name}` as VfsPath;
      entriesMap.set(path, {
        path,
        registeredName: name,
        orientation: 1,
        width: 640,
        height: 480,
        sourceKind: 'photo',
        registrationStatus: 'unposed',
      });
      order.push(path);
    }

    mockPrepareSfmMediaMetadata.mockImplementationOnce(async (_ml, _ds, _ov, _s, opts) => {
      const generated = order.map((path, idx) => {
        const entry = entriesMap.get(path)!;
        return {
          uuid: opts!.createUuid!(entry, idx),
          path,
          effectivePath: path,
          registeredName: entry.registeredName,
          width: 640,
          height: 480,
          orientation: 1,
          wasBaked: false,
          sensorId: 1,
          sensorGroupKey: '640x480',
          metadata: {},
          sensor: null,
          hasMask: false,
        };
      });
      return {
        photos: generated,
        sensors: new Map([[1, { sensorId: 1, groupKey: '640x480', width: 640, height: 480, sensor: null }]]),
        sensorIdByGroupKey: new Map([['640x480', 1]]),
        uuidToPath: new Map(generated.map((p) => [p.uuid, p.path])),
        pathToUuid: new Map(generated.map((p) => [p.path, p.uuid])),
      };
    });

    const sampleValue = 0.375;
    let capturedSamples: Float32Array | null = null;
    const pool: SfmWorkerPool = {
      concurrency: 2,
      runDetect: vi.fn(async (task) => ({
        uuid: task.uuid,
        features: {
          width: 640,
          height: 480,
          detectScale: 1,
          count: 1,
          xyScaleRespAngle: new Float32Array([10, 10, 1, 1, 0]),
          rgb: new Uint8Array([1, 2, 3]),
          // Different bytes from sampleValue so we prove in-flight sample was reused!
          descriptorsU8: new Uint8Array(SIFT_DESC_LEN).fill(10),
        },
        ms: 1,
        storedDirect: false as const,
        codebookSample: new Float32Array(SIFT_DESC_LEN).fill(sampleValue),
      })),
      runMatchPairs: vi.fn(async () => ({ results: [], backend: 'wasm' as const })),
      runVerifyPair: vi.fn(async () => null),
      runRetrieval: vi.fn(async (task) => {
        if (task.op === 'trainCodebook') {
          capturedSamples = task.samples instanceof Float32Array ? task.samples.slice() : null;
          return { codebook: new Float32Array(SIFT_DESC_LEN * 2), words: 2, iterations: 1 };
        }
        if (task.op === 'vladEncode') {
          return { vector: new Float32Array(SIFT_DESC_LEN * 2) };
        }
        return { index: new Int32Array(4 * task.k).fill(-1), score: new Float32Array(4 * task.k), k: task.k };
      }) as SfmWorkerPool['runRetrieval'],
      runSparseReconstruct: vi.fn(async () => ({
        status: 'done' as const,
        cameras: [],
        points: {
          pos: new Float64Array(0),
          col: null,
          colorMask: null,
          viewUuids: [],
          vcount: new Uint32Array(0),
          vcam: new Uint32Array(0),
          vkp: new Uint32Array(0),
          vx: null,
          vy: null,
        },
        summary: {},
        secondaryModels: [],
      })),
      terminateAll: vi.fn(),
      retireDetectWorkers: vi.fn(),
      retireSurplusCpuWorkers: vi.fn(),
    };

    const overlay = await createOpfsOverlayMount({ forceMemory: true });
    await runSfmReconstruction({
      mediaLayer: { entries: entriesMap, order, hasMasks: false, pendingVideos: [] },
      dataset: {
        getOriginalImage: vi.fn(async (name: string) => new File([new Uint8Array([1])], name)),
        getSourceType: () => 'local',
      },
      overlay,
      pool,
      settings: { pairing: 'retrieval' },
    });

    expect(capturedSamples).not.toBeNull();
    expect(capturedSamples!.length).toBe(4 * SIFT_DESC_LEN);
    expect(capturedSamples![0]).toBeCloseTo(sampleValue, 6);
    await overlay.dispose();
  });

  it('produces identical ascending PROSAC order with comparator-free numeric sort (including negative and -0 distances)', async () => {
    const { buildProsacOrder } = await import('./workerUtils');
    const dists = new Float32Array([0.5, -0.0, 0.0, -1.25, 0.5, 1e-6, -1e-6, 0.0, 2.0, -1.25]);
    const got = buildProsacOrder(dists, dists.length);
    const expected = new Uint32Array(dists.length);
    for (let i = 0; i < dists.length; i++) expected[i] = i;
    expected.sort((a, b) => dists[a] - dists[b] || a - b);
    expect(got).toEqual(expected);

    expect(buildProsacOrder(new Float32Array([0.1, Number.NaN]), 2)).toBeNull();
    expect(buildProsacOrder(new Float32Array([0.1, Infinity]), 2)).toBeNull();
  });
});
