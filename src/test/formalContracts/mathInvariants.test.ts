import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { applyExifOrientationTransform, orientedDimensions } from '../../vfs/exifBake';
import { CameraModelId, type CameraIntrinsics } from '../../types/colmap';
import {
  distortNormalized,
  evalBrownConradyForwardAndJacobian,
  undistortBrownConradyScalar,
  undistortNormalized,
} from '../../utils/cameraUndistortion';
import {
  cameraCenterFromPacked3x4,
  cameraCenterFromRt,
  quatToRotationRowMajor,
  rotationToQuat,
} from '../../utils/poseMath';
import {
  composeSim3d,
  inverseSim3d,
  transformCameraPose,
  transformPoint,
} from '../../utils/sim3dTransforms';
import type { Sim3d } from '../../types/sim3d';

// ── EXIF D4 group helpers ────────────────────────────────────────────────────

type Affine2D = readonly [number, number, number, number, number, number];

function captureExifAffine(width: number, height: number, orientation: number): Affine2D {
  let captured: Affine2D = [1, 0, 0, 1, 0, 0];
  const fakeCtx = {
    transform(a: number, b: number, c: number, d: number, e: number, f: number) {
      captured = [a, b, c, d, e, f];
    },
  } as unknown as CanvasRenderingContext2D;
  applyExifOrientationTransform(fakeCtx, width, height, orientation);
  return captured;
}

function applyAffine([a, b, c, d, e, f]: Affine2D, x: number, y: number): [number, number] {
  return [a * x + c * y + e, b * x + d * y + f];
}

const EXIF_INVERSE: Readonly<Record<number, number>> = {
  1: 1,
  2: 2,
  3: 3,
  4: 4,
  5: 5,
  6: 8,
  7: 7,
  8: 6,
};

// ── 3DGS helpers mirroring projection.wgsl / raster.ts ───────────────────────

function cholesky2D(a0: number, b: number, c0: number, eps = 0.3) {
  const syy = c0 + eps;
  const detRaw = a0 * c0 - b * b;
  const detBlur = detRaw + eps * (a0 + c0 + eps);
  const invSqrtZ = 1 / Math.sqrt(syy);
  const invSqrtDet = 1 / Math.sqrt(detBlur);
  return {
    detBlur,
    lx: syy * invSqrtZ * invSqrtDet,
    ly: -b * invSqrtZ * invSqrtDet,
    lz: invSqrtZ,
  };
}

function packCarryTriple(c0: number, c1: number, c2: number): number {
  return (c0 + (c1 << 10) + (c2 << 20)) | 0;
}

function unpackCarryTriple(high: number): [number, number, number] {
  const biased = (high + 512 * (1 + 1024 + 1024 * 1024)) | 0;
  return [
    (biased & 1023) - 512,
    ((biased >>> 10) & 1023) - 512,
    ((biased >>> 20) & 1023) - 512,
  ];
}

function signedWrapCarry(oldVal: number, delta: number): number {
  const oldI32 = oldVal | 0;
  const fixI32 = delta | 0;
  const sum = (oldI32 + fixI32) | 0;
  const wrapped = ((sum ^ oldI32) & (sum ^ fixI32)) < 0;
  if (!wrapped) return 0;
  return fixI32 > 0 ? 1 : -1;
}

describe('mathInvariants: EXIF D4 group', () => {
  const W = 7;
  const H = 5;

  it('satisfies closure, bijection, and exact inverses across all 64 compositions', () => {
    for (let o1 = 1; o1 <= 8; o1++) {
      const m1 = captureExifAffine(W, H, o1);
      const d1 = orientedDimensions(W, H, o1);
      // Verify inverse round-trip on every discrete pixel center
      const invTag = EXIF_INVERSE[o1];
      const mInv = captureExifAffine(d1.width, d1.height, invTag);
      const dInv = orientedDimensions(d1.width, d1.height, invTag);
      expect(dInv).toEqual({ width: W, height: H });

      const seen = new Set<string>();
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const [x1, y1] = applyAffine(m1, x + 0.5, y + 0.5);
          expect(x1).toBeGreaterThanOrEqual(0);
          expect(x1).toBeLessThanOrEqual(d1.width);
          expect(y1).toBeGreaterThanOrEqual(0);
          expect(y1).toBeLessThanOrEqual(d1.height);
          seen.add(`${x1},${y1}`);

          const [x2, y2] = applyAffine(mInv, x1, y1);
          expect(x2).toBeCloseTo(x + 0.5, 12);
          expect(y2).toBeCloseTo(y + 0.5, 12);
        }
      }
      expect(seen.size).toBe(W * H);

      // Verify all 64 compositions land in D4
      const allTags = Array.from({ length: 8 }, (_, i) => i + 1);
      for (let o2 = 1; o2 <= 8; o2++) {
        const m2 = captureExifAffine(d1.width, d1.height, o2);
        const d2 = orientedDimensions(d1.width, d1.height, o2);
        const matched = allTags.filter((o3) => {
          const d3 = orientedDimensions(W, H, o3);
          if (d3.width !== d2.width || d3.height !== d2.height) return false;
          const m3 = captureExifAffine(W, H, o3);
          for (const [tx, ty] of [[0.5, 0.5], [W - 0.5, 0.5], [0.5, H - 0.5], [W - 0.5, H - 0.5]]) {
            const [ax, ay] = applyAffine(m1, tx, ty);
            const [bx, by] = applyAffine(m2, ax, ay);
            const [cx, cy] = applyAffine(m3, tx, ty);
            if (Math.abs(bx - cx) > 1e-12 || Math.abs(by - cy) > 1e-12) return false;
          }
          return true;
        });
        expect(matched).toHaveLength(1);
        if (o2 === invTag) {
          expect(matched[0]).toBe(1);
        }
      }
    }
  });
});

describe('mathInvariants: Sim(3) projection and cheirality invariance', () => {
  it('preserves normalized projection and depth sign under arbitrary Sim(3) transforms', () => {
    const qWorld = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.3, -0.7, 0.5, 'XYZ')).normalize();
    const tSim: Sim3d = {
      scale: 3.7,
      rotation: qWorld,
      translation: new THREE.Vector3(-4.2, 1.9, 8.5),
    };
    const qCam = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.2, 0.4, 0.1, 'XYZ')).normalize();
    const qvec: [number, number, number, number] = [qCam.w, qCam.x, qCam.y, qCam.z];
    const tvec: [number, number, number] = [0.5, -1.2, 2.3];
    const posePrime = transformCameraPose(tSim, qvec, tvec);

    const testPoints: [number, number, number][] = [
      [0.2, -0.3, 4.0],
      [-1.5, 2.1, 6.5],
      [3.0, 0.0, -5.0], // behind camera -> negative z must stay negative
    ];

    for (const X of testPoints) {
      const Xcam = new THREE.Vector3(...X).applyQuaternion(qCam).add(new THREE.Vector3(...tvec));
      const Xprime = transformPoint(tSim, X);
      const qCamPrime = new THREE.Quaternion(
        posePrime.qvec[1],
        posePrime.qvec[2],
        posePrime.qvec[3],
        posePrime.qvec[0],
      );
      const XcamPrime = new THREE.Vector3(...Xprime)
        .applyQuaternion(qCamPrime)
        .add(new THREE.Vector3(...posePrime.tvec));

      expect(Math.sign(XcamPrime.z)).toBe(Math.sign(Xcam.z));
      expect(XcamPrime.z).toBeCloseTo(tSim.scale * Xcam.z, 10);
      expect(XcamPrime.x / XcamPrime.z).toBeCloseTo(Xcam.x / Xcam.z, 10);
      expect(XcamPrime.y / XcamPrime.z).toBeCloseTo(Xcam.y / Xcam.z, 10);
    }

    // Group inverse law: inverse(tSim) ∘ tSim ≈ identity
    const roundTrip = composeSim3d(inverseSim3d(tSim), tSim);
    expect(roundTrip.scale).toBeCloseTo(1, 12);
    expect(roundTrip.translation.length()).toBeLessThan(1e-12);
    expect(Math.abs(roundTrip.rotation.w)).toBeCloseTo(1, 12);
  });

  it('round-trips live poseMath rotationToQuat / quatToRotationRowMajor / cameraCenterFromRt', () => {
    const qInput = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.4, -0.8, 1.1, 'XYZ')).normalize();
    const R = new Float64Array(9);
    expect(quatToRotationRowMajor([qInput.w, qInput.x, qInput.y, qInput.z], R)).toBe(true);
    const qOut = rotationToQuat([
      [R[0], R[1], R[2]],
      [R[3], R[4], R[5]],
      [R[6], R[7], R[8]],
    ]);
    expect(qOut[0]).toBeGreaterThanOrEqual(0);
    expect(Math.hypot(...qOut)).toBeCloseTo(1, 12);
    const R2 = new Float64Array(9);
    expect(quatToRotationRowMajor(qOut, R2)).toBe(true);
    for (let i = 0; i < 9; i++) expect(R2[i]).toBeCloseTo(R[i], 12);

    const t = [1.5, -2.5, 4.0];
    const c1 = cameraCenterFromRt(R, t);
    const packed = new Float64Array([
      R[0], R[1], R[2], t[0],
      R[3], R[4], R[5], t[1],
      R[6], R[7], R[8], t[2],
    ]);
    const c2 = cameraCenterFromPacked3x4(packed);
    for (let i = 0; i < 3; i++) expect(c1[i]).toBeCloseTo(c2[i], 12);
  });
});

describe('mathInvariants: camera distortion inverse and Jacobian', () => {
  it('round-trips OPENCV and FULL_OPENCV models and agrees with live scalar Jacobian', () => {
    const models: { id: CameraModelId; intrinsics: CameraIntrinsics }[] = [
      {
        id: CameraModelId.OPENCV,
        intrinsics: {
          fx: 1000, fy: 1000, cx: 500, cy: 400,
          k1: -0.18, k2: 0.04, k3: 0, k4: 0, k5: 0, k6: 0,
          p1: 0.002, p2: -0.001, omega: 0,
          sx1: 0, sy1: 0, sx2: 0, sy2: 0, alpha: 0, beta: 0, kDiv: 0,
        },
      },
      {
        id: CameraModelId.FULL_OPENCV,
        intrinsics: {
          fx: 1200, fy: 1180, cx: 640, cy: 360,
          k1: -0.22, k2: 0.07, k3: -0.01, k4: 0.02, k5: 0.005, k6: 0,
          p1: -0.001, p2: 0.0015, omega: 0,
          sx1: 0, sy1: 0, sx2: 0, sy2: 0, alpha: 0, beta: 0, kDiv: 0,
        },
      },
    ];

    const eps = 1e-6;
    for (const { id, intrinsics } of models) {
      for (const [x, y] of [[0, 0], [0.15, -0.1], [-0.3, 0.25], [0.35, 0.35]]) {
        const d = distortNormalized({ x, y }, intrinsics, id);
        const u = undistortNormalized(d, intrinsics, id);
        expect(u.valid).toBe(true);
        expect(u.x).toBeCloseTo(x, 8);
        expect(u.y).toBeCloseTo(y, 8);

        // Orientation-preserving finite-difference Jacobian determinant > 0
        const dxp = distortNormalized({ x: x + eps, y }, intrinsics, id);
        const dxm = distortNormalized({ x: x - eps, y }, intrinsics, id);
        const dyp = distortNormalized({ x, y: y + eps }, intrinsics, id);
        const dym = distortNormalized({ x, y: y - eps }, intrinsics, id);
        const j11 = (dxp.x - dxm.x) / (2 * eps);
        const j21 = (dxp.y - dxm.y) / (2 * eps);
        const j12 = (dyp.x - dym.x) / (2 * eps);
        const j22 = (dyp.y - dym.y) / (2 * eps);
        expect(j11 * j22 - j12 * j21).toBeGreaterThan(0);
        expect(j11).toBeGreaterThan(0);
        expect(j22).toBeGreaterThan(0);

        // Verify live zero-alloc scalar helpers match exactly
        const out = { x: 0, y: 0, j11: 0, j12: 0, j22: 0, det: 0, valid: false };
        expect(evalBrownConradyForwardAndJacobian(
          x, y,
          intrinsics.k1, intrinsics.k2, intrinsics.p1, intrinsics.p2,
          intrinsics.k3, intrinsics.k4, intrinsics.k5, intrinsics.k6,
          out,
        )).toBe(true);
        expect(out.j11).toBeCloseTo(j11, 5);
        expect(out.j12).toBeCloseTo(j12, 5);
        expect(out.j22).toBeCloseTo(j22, 5);
        expect(undistortBrownConradyScalar(
          out.x, out.y,
          intrinsics.k1, intrinsics.k2, intrinsics.p1, intrinsics.p2,
          intrinsics.k3, intrinsics.k4, intrinsics.k5, intrinsics.k6,
          out,
        )).toBe(true);
        expect(out.x).toBeCloseTo(x, 8);
        expect(out.y).toBeCloseTo(y, 8);
      }
    }
  });
});

describe('mathInvariants: 3DGS Cholesky, mip filter, SH DC, and carry triples', () => {
  it('computes exact subtraction-free 2D Cholesky factorization L L^T = Sigma_2D^-1', () => {
    const cases: [number, number, number][] = [
      [4.0, 1.5, 2.0],
      [100.0, 9.9, 1.0],
      [0.01, 0.0, 0.01],
      [25.0, -12.0, 6.25],
    ];
    for (const [a0, b, c0] of cases) {
      const eps = 0.3;
      const { lx, ly, lz, detBlur } = cholesky2D(a0, b, c0, eps);
      expect(detBlur).toBeGreaterThan(0);
      const q00 = lx * lx;
      const q01 = lx * ly;
      const q11 = ly * ly + lz * lz;
      expect(q00).toBeCloseTo((c0 + eps) / detBlur, 10);
      expect(q01).toBeCloseTo(-b / detBlur, 10);
      expect(q11).toBeCloseTo((a0 + eps) / detBlur, 10);
    }
  });

  it('satisfies mip-filter monotonicity and overflow-safe axisDelta stability', () => {
    const axisDelta = (logScale: number, logFilter: number) => {
      const d = logFilter - logScale;
      return Math.max(0, d) + 0.5 * Math.log1p(Math.exp(-2 * Math.abs(d)));
    };
    const logScale = -2.0;
    const prev = axisDelta(logScale, -10.0);
    expect(Number.isFinite(axisDelta(logScale, -500.0))).toBe(true); // would overflow naive exp(-2*d)
    expect(axisDelta(logScale, -500.0)).toBeCloseTo(0, 12);
    let last = prev;
    for (const logFilter of [-5, -3, -2, -1, 0, 2]) {
      const cur = axisDelta(logScale, logFilter);
      expect(cur).toBeGreaterThanOrEqual(last);
      const direct = 0.5 * Math.log(Math.exp(2 * logScale) + Math.exp(2 * logFilter)) - logScale;
      expect(cur).toBeCloseTo(direct, 10);
      last = cur;
    }
  });

  it('matches SH_C0 DC round-trip and exp2/exp parity', () => {
    const SH_C0 = 0.2820947918;
    for (const c of [0, 0.25, 0.5, 0.75, 1]) {
      const dc = (c - 0.5) / SH_C0;
      expect(dc * SH_C0 + 0.5).toBeCloseTo(c, 12);
    }
    const LOG2E = Math.LOG2E;
    for (const q of [0, 0.5, 2, 5, 11.1]) {
      expect(2 ** (-0.5 * LOG2E * q)).toBeCloseTo(Math.exp(-0.5 * q), 10);
    }
  });

  it('bijects signed base-1024 carry triples across edge values -512..511', () => {
    const edges = [-512, -511, -1, 0, 1, 511];
    for (const a of edges) {
      for (const b of edges) {
        for (const c of edges) {
          const packed = packCarryTriple(a, b, c);
          expect(unpackCarryTriple(packed)).toEqual([a, b, c]);
        }
      }
    }
  });

  it('detects signed 32-bit wrap carries accurately on overflow/underflow boundaries', () => {
    expect(signedWrapCarry(0x7fffffff, 1)).toBe(1);
    expect(signedWrapCarry(0x7fffffff, 0)).toBe(0);
    expect(signedWrapCarry(-0x80000000, -1)).toBe(-1);
    expect(signedWrapCarry(-0x80000000, 1)).toBe(0);
    expect(signedWrapCarry(100, -200)).toBe(0);
    expect(signedWrapCarry(-100, 200)).toBe(0);
    expect(signedWrapCarry(0x40000000, 0x40000000)).toBe(1);
    expect(signedWrapCarry(-0x40000000, -0x40000001)).toBe(-1);
  });
});

describe('mathInvariants: Keystone Soft-L1 loss and weighted barycenter', () => {
  const softL1 = (r: number) => 2 * (Math.sqrt(1 + r * r) - 1);

  it('satisfies quadratic-near-zero and linear-outlier growth', () => {
    expect(softL1(0)).toBe(0);
    expect(softL1(1e-3)).toBeCloseTo(1e-6, 10);
    expect(softL1(1000) / (2 * 1000)).toBeCloseTo(1, 2);
    // Bounded derivative magnitude < 2
    for (const r of [-1e4, -10, -1, 0, 1, 10, 1e4]) {
      const dr = (2 * r) / Math.sqrt(1 + r * r);
      expect(Math.abs(dr)).toBeLessThan(2);
    }
  });

  it('keeps weighted-barycenter track merge inside the convex hull', () => {
    const xa = 1.5, xb = 5.5, la = 3, lb = 1;
    const xm = (la * xa + lb * xb) / (la + lb);
    expect(xm).toBeCloseTo(2.5, 12);
    expect(xm).toBeGreaterThanOrEqual(Math.min(xa, xb));
    expect(xm).toBeLessThanOrEqual(Math.max(xa, xb));
  });
});
