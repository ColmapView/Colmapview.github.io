import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_HYP_PER_PAIR,
  createGpuVerifier,
  generateProsacHypotheses,
  polishFundamentalLoRansac,
  sampsonErrorSq,
  scoreFundamentalBatchCpu,
} from './gpuVerify';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(rng: () => number): number {
  const u1 = Math.max(1e-12, rng());
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

type Mat3 = [
  [number, number, number],
  [number, number, number],
  [number, number, number],
];

function matMul3(a: Mat3, b: Mat3): Mat3 {
  const out: Mat3 = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      out[r][c] = a[r][0] * b[0][c] + a[r][1] * b[1][c] + a[r][2] * b[2][c];
    }
  }
  return out;
}

function transpose3(a: Mat3): Mat3 {
  return [
    [a[0][0], a[1][0], a[2][0]],
    [a[0][1], a[1][1], a[2][1]],
    [a[0][2], a[1][2], a[2][2]],
  ];
}

function rotationY(rad: number): Mat3 {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return [
    [c, 0, s],
    [0, 1, 0],
    [-s, 0, c],
  ];
}

function rotationX(rad: number): Mat3 {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return [
    [1, 0, 0],
    [0, c, -s],
    [0, s, c],
  ];
}

function buildSyntheticStereoScene(options: {
  inliers: number;
  outliers: number;
  noiseSigmaPx: number;
  seed: number;
  width?: number;
  height?: number;
}) {
  const width = options.width ?? 1280;
  const height = options.height ?? 720;
  const rng = mulberry32(options.seed);

  const fx = 950;
  const fy = 950;
  const cx = width * 0.5;
  const cy = height * 0.5;
  const K: Mat3 = [
    [fx, 0, cx],
    [0, fy, cy],
    [0, 0, 1],
  ];
  const Kinv: Mat3 = [
    [1 / fx, 0, -cx / fx],
    [0, 1 / fy, -cy / fy],
    [0, 0, 1],
  ];

  // Camera B relative to A: yaw + slight pitch + baseline along X and Z.
  const R = matMul3(rotationX(0.08), rotationY(-0.22));
  const t: [number, number, number] = [-0.85, 0.12, 0.25];
  const tx: Mat3 = [
    [0, -t[2], t[1]],
    [t[2], 0, -t[0]],
    [-t[1], t[0], 0],
  ];
  const E = matMul3(tx, R);
  const FtrueMat = matMul3(matMul3(transpose3(Kinv), E), Kinv);
  const Ftrue = new Float64Array(9);
  let normSq = 0;
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      const v = FtrueMat[r][c];
      Ftrue[r * 3 + c] = v;
      normSq += v * v;
    }
  }
  const norm = Math.sqrt(normSq);
  for (let i = 0; i < 9; i++) Ftrue[i] /= norm;

  const total = options.inliers + options.outliers;
  const ptsA = new Float32Array(total * 2);
  const ptsB = new Float32Array(total * 2);
  const isTrueInlier = new Uint8Array(total);
  const order = new Uint32Array(total);

  let placedInliers = 0;
  while (placedInliers < options.inliers) {
    const X = (rng() - 0.5) * 6.0;
    const Y = (rng() - 0.5) * 3.5;
    const Z = 3.5 + rng() * 6.5;

    const ax = fx * (X / Z) + cx;
    const ay = fy * (Y / Z) + cy;
    const bx3 = R[0][0] * X + R[0][1] * Y + R[0][2] * Z + t[0];
    const by3 = R[1][0] * X + R[1][1] * Y + R[1][2] * Z + t[1];
    const bz3 = R[2][0] * X + R[2][1] * Y + R[2][2] * Z + t[2];
    if (bz3 <= 0.5) continue;

    const bx = fx * (bx3 / bz3) + cx;
    const by = fy * (by3 / bz3) + cy;
    if (ax < 10 || ax > width - 10 || ay < 10 || ay > height - 10) continue;
    if (bx < 10 || bx > width - 10 || by < 10 || by > height - 10) continue;

    const idx = placedInliers;
    ptsA[idx * 2] = ax + gaussian(rng) * options.noiseSigmaPx;
    ptsA[idx * 2 + 1] = ay + gaussian(rng) * options.noiseSigmaPx;
    ptsB[idx * 2] = bx + gaussian(rng) * options.noiseSigmaPx;
    ptsB[idx * 2 + 1] = by + gaussian(rng) * options.noiseSigmaPx;
    isTrueInlier[idx] = 1;
    placedInliers++;
  }

  let placedOutliers = 0;
  while (placedOutliers < options.outliers) {
    const ax = rng() * width;
    const ay = rng() * height;
    const bx = rng() * width;
    const by = rng() * height;
    // Ensure generated outliers are genuinely gross (far from the true epipolar line).
    if (sampsonErrorSq(Ftrue, ax, ay, bx, by) < 100.0) continue;
    const idx = options.inliers + placedOutliers;
    ptsA[idx * 2] = ax;
    ptsA[idx * 2 + 1] = ay;
    ptsB[idx * 2] = bx;
    ptsB[idx * 2 + 1] = by;
    isTrueInlier[idx] = 0;
    placedOutliers++;
  }

  // Deterministic pseudo-PROSAC order (mostly good early, some mixed later).
  for (let i = 0; i < total; i++) order[i] = i;
  for (let i = total - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = order[i];
    order[i] = order[j];
    order[j] = tmp;
  }

  // Return K too to satisfy unused check if needed.
  void K;
  return { ptsA, ptsB, count: total, isTrueInlier, Ftrue, order };
}

describe('gpuVerify CPU geometry & PROSAC F-RANSAC', () => {
  it('generates deterministic rank-2 unit-Frobenius hypotheses with PROSAC sampling', () => {
    const scene = buildSyntheticStereoScene({
      inliers: 140,
      outliers: 60,
      noiseSigmaPx: 0.5,
      seed: 1337,
    });

    const run1 = generateProsacHypotheses(scene.ptsA, scene.ptsB, scene.count, scene.order, {
      hypCount: 64,
      seed: 42,
    });
    const run2 = generateProsacHypotheses(scene.ptsA, scene.ptsB, scene.count, scene.order, {
      hypCount: 64,
      seed: 42,
    });
    const runDiffSeed = generateProsacHypotheses(scene.ptsA, scene.ptsB, scene.count, scene.order, {
      hypCount: 64,
      seed: 99,
    });

    expect(run1.count).toBe(64);
    expect(run2.hyps).toEqual(run1.hyps);
    expect(runDiffSeed.hyps).not.toEqual(run1.hyps);

    // Every hypothesis must satisfy ||F||_F ≈ 1 and det(F) ≈ 0 (rank-2).
    for (let h = 0; h < run1.count; h++) {
      const b = h * 12;
      const r00 = run1.hyps[b + 0];
      const r01 = run1.hyps[b + 1];
      const r02 = run1.hyps[b + 2];
      const r10 = run1.hyps[b + 4];
      const r11 = run1.hyps[b + 5];
      const r12 = run1.hyps[b + 6];
      const r20 = run1.hyps[b + 8];
      const r21 = run1.hyps[b + 9];
      const r22 = run1.hyps[b + 10];

      const fNormSq =
        r00 * r00 + r01 * r01 + r02 * r02 +
        r10 * r10 + r11 * r11 + r12 * r12 +
        r20 * r20 + r21 * r21 + r22 * r22;
      expect(fNormSq).toBeCloseTo(1.0, 5);

      const det =
        r00 * (r11 * r22 - r12 * r21) -
        r01 * (r10 * r22 - r12 * r20) +
        r02 * (r10 * r21 - r11 * r20);
      expect(Math.abs(det)).toBeLessThan(1e-5);
    }
  });

  it('recovers >= 98% true inliers and 0 outliers with Sampson error < 2.0 px (30% outliers, 0.5 px noise)', () => {
    const inlierCountTarget = 210;
    const outlierCountTarget = 90; // 30% gross outliers
    const threshPx = 2.0;
    const threshSq = threshPx * threshPx;

    const scene = buildSyntheticStereoScene({
      inliers: inlierCountTarget,
      outliers: outlierCountTarget,
      noiseSigmaPx: 0.5,
      seed: 202612,
    });

    const hyps = generateProsacHypotheses(scene.ptsA, scene.ptsB, scene.count, scene.order, {
      hypCount: DEFAULT_HYP_PER_PAIR,
      seed: 0x12345678,
    });
    expect(hyps.count).toBe(DEFAULT_HYP_PER_PAIR);

    const best = scoreFundamentalBatchCpu(
      scene.ptsA,
      scene.ptsB,
      scene.count,
      hyps.hyps,
      hyps.count,
      threshSq,
    );
    expect(best).not.toBeNull();
    expect(best!.inlierCount).toBeGreaterThan(inlierCountTarget * 0.9);

    const b = best!.hypIdx * 12;
    const initialF = [
      hyps.hyps[b + 0], hyps.hyps[b + 1], hyps.hyps[b + 2],
      hyps.hyps[b + 4], hyps.hyps[b + 5], hyps.hyps[b + 6],
      hyps.hyps[b + 8], hyps.hyps[b + 9], hyps.hyps[b + 10],
    ];

    const polished = polishFundamentalLoRansac(
      scene.ptsA,
      scene.ptsB,
      scene.count,
      initialF,
      threshSq,
      2,
    );
    expect(polished).not.toBeNull();

    let recoveredTrueInliers = 0;
    let falsePositiveOutliers = 0;
    let maxInlierErrPx = 0;
    for (let i = 0; i < scene.count; i++) {
      if (polished!.inlierMask[i] > 0.5) {
        const errPx = Math.sqrt(
          sampsonErrorSq(
            polished!.fFlat,
            scene.ptsA[i * 2],
            scene.ptsA[i * 2 + 1],
            scene.ptsB[i * 2],
            scene.ptsB[i * 2 + 1],
          ),
        );
        if (errPx > maxInlierErrPx) maxInlierErrPx = errPx;
        if (scene.isTrueInlier[i] === 1) recoveredTrueInliers++;
        else falsePositiveOutliers++;
      }
    }

    expect(recoveredTrueInliers).toBeGreaterThanOrEqual(Math.ceil(inlierCountTarget * 0.98));
    expect(falsePositiveOutliers).toBe(0);
    expect(maxInlierErrPx).toBeLessThan(2.0);
    expect(polished!.spread.count).toBe(polished!.inlierCount);
    expect(polished!.spread.extentA).toBeGreaterThan(100);
    expect(polished!.spread.extentB).toBeGreaterThan(100);

    // Confirm true F alignment (cosine similarity |<F_est, F_true>| close to 1).
    let dot = 0;
    for (let i = 0; i < 9; i++) dot += polished!.fFlat[i] * scene.Ftrue[i];
    expect(Math.abs(dot)).toBeGreaterThan(0.9999);
  });

  it('produces exact zero Sampson error on noiseless correspondences after LO-RANSAC polish', () => {
    const scene = buildSyntheticStereoScene({
      inliers: 40,
      outliers: 10,
      noiseSigmaPx: 0.0,
      seed: 777,
    });

    const hyps = generateProsacHypotheses(scene.ptsA, scene.ptsB, scene.count, null, {
      hypCount: 128,
      seed: 7,
    });
    const best = scoreFundamentalBatchCpu(
      scene.ptsA,
      scene.ptsB,
      scene.count,
      hyps.hyps,
      hyps.count,
      4.0,
    );
    expect(best).not.toBeNull();
    const b = best!.hypIdx * 12;
    const initialF = [
      hyps.hyps[b + 0], hyps.hyps[b + 1], hyps.hyps[b + 2],
      hyps.hyps[b + 4], hyps.hyps[b + 5], hyps.hyps[b + 6],
      hyps.hyps[b + 8], hyps.hyps[b + 9], hyps.hyps[b + 10],
    ];
    const polished = polishFundamentalLoRansac(
      scene.ptsA,
      scene.ptsB,
      scene.count,
      initialF,
      4.0,
      2,
    );
    expect(polished).not.toBeNull();
    expect(polished!.inlierCount).toBe(40);
    expect(polished!.truncCost).toBeLessThan(1e-2 + 10 * 4.0);
  });

  it('rejects degenerate and insufficient-point inputs cleanly', () => {
    const tiny = new Float32Array(14);
    expect(generateProsacHypotheses(tiny, tiny, 7).count).toBe(0);
    expect(polishFundamentalLoRansac(tiny, tiny, 7, new Float64Array(9), 4.0)).toBeNull();

    // All coincident points fail Hartley normalization safely.
    const same = new Float32Array(32).fill(100);
    expect(generateProsacHypotheses(same, same, 16).count).toBe(0);
  });

  it('breaks equal-inlier ties by lower truncated MSAC cost', () => {
    const scene = buildSyntheticStereoScene({
      inliers: 30,
      outliers: 0,
      noiseSigmaPx: 0.0,
      seed: 314,
    });
    const hyps = new Float32Array(24);
    // hyp 0: slightly perturbed F (still all inliers under huge threshold, higher truncCost)
    hyps[0] = scene.Ftrue[0] + 1e-6;
    hyps[1] = scene.Ftrue[1];
    hyps[2] = scene.Ftrue[2];
    hyps[4] = scene.Ftrue[3];
    hyps[5] = scene.Ftrue[4];
    hyps[6] = scene.Ftrue[5];
    hyps[8] = scene.Ftrue[6];
    hyps[9] = scene.Ftrue[7];
    hyps[10] = scene.Ftrue[8];
    // hyp 1: exact Ftrue (zero truncCost)
    hyps[12] = scene.Ftrue[0];
    hyps[13] = scene.Ftrue[1];
    hyps[14] = scene.Ftrue[2];
    hyps[16] = scene.Ftrue[3];
    hyps[17] = scene.Ftrue[4];
    hyps[18] = scene.Ftrue[5];
    hyps[20] = scene.Ftrue[6];
    hyps[21] = scene.Ftrue[7];
    hyps[22] = scene.Ftrue[8];

    const best = scoreFundamentalBatchCpu(scene.ptsA, scene.ptsB, scene.count, hyps, 2, 100.0);
    expect(best).not.toBeNull();
    expect(best!.inlierCount).toBe(30);
    expect(best!.hypIdx).toBe(1);
    expect(best!.truncCost).toBeLessThan(1e-6);
  });

  it('serializes concurrent verifyBatch calls without overlapping mapAsync', async () => {
    const mapState = new WeakMap<object, boolean>();
    let activeMaps = 0;
    let maxConcurrentMaps = 0;
    const g = globalThis as unknown as {
      GPUMapMode?: { READ: number };
      GPUBufferUsage?: Record<string, number>;
      GPUShaderStage?: { COMPUTE: number };
    };
    const savedMapMode = g.GPUMapMode;
    const savedBufUsage = g.GPUBufferUsage;
    const savedStage = g.GPUShaderStage;
    g.GPUMapMode = { READ: 1 };
    g.GPUBufferUsage = {
      UNIFORM: 1,
      STORAGE: 2,
      COPY_DST: 4,
      COPY_SRC: 8,
      MAP_READ: 16,
    };
    g.GPUShaderStage = { COMPUTE: 1 };

    const makeMockBuffer = (size: number) => {
      const data = new ArrayBuffer(size);
      const buf = {
        size,
        destroyed: false,
        mapAsync: vi.fn(async () => {
          if (mapState.get(buf)) {
            throw new Error('Buffer already has an outstanding map pending');
          }
          mapState.set(buf, true);
          activeMaps++;
          maxConcurrentMaps = Math.max(maxConcurrentMaps, activeMaps);
          await new Promise((resolve) => setTimeout(resolve, 10));
        }),
        getMappedRange: vi.fn(() => data),
        unmap: vi.fn(() => {
          mapState.set(buf, false);
          activeMaps--;
        }),
        destroy: vi.fn(() => {
          buf.destroyed = true;
        }),
      };
      return buf;
    };

    const mockDevice = {
      createShaderModule: vi.fn(() => ({})),
      createBindGroupLayout: vi.fn(() => ({})),
      createPipelineLayout: vi.fn(() => ({})),
      createComputePipeline: vi.fn(() => ({})),
      createBindGroup: vi.fn(() => ({})),
      createBuffer: vi.fn(({ size }: { size: number }) => makeMockBuffer(size)),
      createCommandEncoder: vi.fn(() => ({
        beginComputePass: () => ({
          setPipeline: vi.fn(),
          setBindGroup: vi.fn(),
          dispatchWorkgroups: vi.fn(),
          end: vi.fn(),
        }),
        copyBufferToBuffer: vi.fn(),
        finish: vi.fn(() => ({})),
      })),
      queue: {
        writeBuffer: vi.fn(),
        submit: vi.fn(),
      },
    } as unknown as GPUDevice;

    try {
      const verifier = createGpuVerifier(mockDevice);
      const scene = buildSyntheticStereoScene({
        inliers: 24,
        outliers: 4,
        noiseSigmaPx: 0.25,
        seed: 55,
      });
      const pair = { ptsA: scene.ptsA, ptsB: scene.ptsB, count: scene.count, hypCount: 16 };
      const all = await Promise.all([
        verifier.verifyBatch([pair]),
        verifier.verifyBatch([pair]),
        verifier.verifyBatch([pair]),
        verifier.verifyBatch([pair]),
      ]);
      expect(all).toHaveLength(4);
      expect(maxConcurrentMaps).toBe(1);
      verifier.dispose();
    } finally {
      if (savedMapMode === undefined) delete g.GPUMapMode;
      else g.GPUMapMode = savedMapMode;
      if (savedBufUsage === undefined) delete g.GPUBufferUsage;
      else g.GPUBufferUsage = savedBufUsage;
      if (savedStage === undefined) delete g.GPUShaderStage;
      else g.GPUShaderStage = savedStage;
    }
  });

  it('PROSAC produces distinct hypotheses on early expansion steps and ignores out-of-bounds order entries', () => {
    const scene = buildSyntheticStereoScene({
      inliers: 80,
      outliers: 20,
      noiseSigmaPx: 0.1,
      seed: 99,
    });
    const order = new Uint32Array(scene.count);
    for (let i = 0; i < scene.count; i++) order[i] = i;
    // Inject one out-of-bounds index inside early pool to ensure guard works cleanly.
    order[9] = 999999;

    const gen = generateProsacHypotheses(scene.ptsA, scene.ptsB, scene.count, order, {
      hypCount: 32,
      seed: 42,
    });
    expect(gen.count).toBeGreaterThanOrEqual(24);

    // Check early hypotheses are not identical copies of {order[0..7]}.
    const uniqueHashes = new Set<string>();
    const checkCount = Math.min(16, gen.count);
    for (let h = 0; h < checkCount; h++) {
      const b = h * 12;
      uniqueHashes.add(
        `${gen.hyps[b].toFixed(5)},${gen.hyps[b + 1].toFixed(5)},${gen.hyps[b + 4].toFixed(5)},${gen.hyps[b + 8].toFixed(5)}`,
      );
    }
    expect(uniqueHashes.size).toBeGreaterThan(10);
  });
});
