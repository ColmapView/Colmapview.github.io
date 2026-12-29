// ---------------------------------------------------------------------------
// Zero-alloc linear algebra primitives for Keystone Bundle Adjustment & PnP
// ---------------------------------------------------------------------------

/**
 * Compute `out = exp([wx, wy, wz]×) * R_in` where `R_in` and `out` are row-major 3×3 matrices.
 */
export function so3LeftMultiply(
  wx: number,
  wy: number,
  wz: number,
  RIn: Float64Array,
  inOffset: number,
  ROut: Float64Array,
  outOffset: number,
): void {
  const thetaSq = wx * wx + wy * wy + wz * wz;
  let coeffA: number;
  let coeffB: number;
  if (thetaSq < 1e-12) {
    coeffA = 1.0 - thetaSq / 6.0;
    coeffB = 0.5 - thetaSq / 24.0;
  } else {
    const theta = Math.sqrt(thetaSq);
    coeffA = Math.sin(theta) / theta;
    coeffB = (1.0 - Math.cos(theta)) / thetaSq;
  }

  // dR = I + A * [w]x + B * [w]x^2
  const wx2 = wx * wx;
  const wy2 = wy * wy;
  const wz2 = wz * wz;
  const wxy = wx * wy;
  const wxz = wx * wz;
  const wyz = wy * wz;

  const d00 = 1.0 - coeffB * (wy2 + wz2);
  const d01 = coeffB * wxy - coeffA * wz;
  const d02 = coeffB * wxz + coeffA * wy;
  const d10 = coeffB * wxy + coeffA * wz;
  const d11 = 1.0 - coeffB * (wx2 + wz2);
  const d12 = coeffB * wyz - coeffA * wx;
  const d20 = coeffB * wxz - coeffA * wy;
  const d21 = coeffB * wyz + coeffA * wx;
  const d22 = 1.0 - coeffB * (wx2 + wy2);

  const r00 = RIn[inOffset];
  const r01 = RIn[inOffset + 1];
  const r02 = RIn[inOffset + 2];
  const r10 = RIn[inOffset + 3];
  const r11 = RIn[inOffset + 4];
  const r12 = RIn[inOffset + 5];
  const r20 = RIn[inOffset + 6];
  const r21 = RIn[inOffset + 7];
  const r22 = RIn[inOffset + 8];

  ROut[outOffset] = d00 * r00 + d01 * r10 + d02 * r20;
  ROut[outOffset + 1] = d00 * r01 + d01 * r11 + d02 * r21;
  ROut[outOffset + 2] = d00 * r02 + d01 * r12 + d02 * r22;
  ROut[outOffset + 3] = d10 * r00 + d11 * r10 + d12 * r20;
  ROut[outOffset + 4] = d10 * r01 + d11 * r11 + d12 * r21;
  ROut[outOffset + 5] = d10 * r02 + d11 * r12 + d12 * r22;
  ROut[outOffset + 6] = d20 * r00 + d21 * r10 + d22 * r20;
  ROut[outOffset + 7] = d20 * r01 + d21 * r11 + d22 * r21;
  ROut[outOffset + 8] = d20 * r02 + d21 * r12 + d22 * r22;
}

/**
 * Invert a symmetric positive-definite 3×3 matrix given its upper-triangle entries
 * directly into `out[o..o+8]`, using diagonal equilibration for numerical stability
 * and strict SPD checks (positive equilibrated determinant and diagonal cofactors).
 */
export function invertSym3x3(
  a00: number,
  a01: number,
  a02: number,
  a11: number,
  a12: number,
  a22: number,
  out: Float64Array,
  o: number,
): boolean {
  if (
    !(a00 > 0) ||
    !(a11 > 0) ||
    !(a22 > 0) ||
    !Number.isFinite(a00) ||
    !Number.isFinite(a11) ||
    !Number.isFinite(a22) ||
    !Number.isFinite(a01) ||
    !Number.isFinite(a02) ||
    !Number.isFinite(a12)
  ) {
    return false;
  }

  // Diagonal equilibration prevents underflow/overflow on distant or poorly scaled points.
  const s0 = 1.0 / Math.sqrt(a00);
  const s1 = 1.0 / Math.sqrt(a11);
  const s2 = 1.0 / Math.sqrt(a22);
  const b01 = a01 * s0 * s1;
  const b02 = a02 * s0 * s2;
  const b12 = a12 * s1 * s2;

  const c00 = 1.0 - b12 * b12;
  const c01 = -(b01 - b12 * b02);
  const c02 = b01 * b12 - b02;
  const c11 = 1.0 - b02 * b02;
  const c12 = -(b12 - b01 * b02);
  const c22 = 1.0 - b01 * b01;
  const det = c00 + b01 * c01 + b02 * c02;

  // Strict SPD criterion: positive equilibrated determinant and positive diagonal cofactors.
  if (!Number.isFinite(det) || !(det > 1e-12) || !(c00 > 0) || !(c11 > 0) || !(c22 > 0)) {
    return false;
  }

  const invDet = 1.0 / det;
  const i00 = c00 * invDet * s0 * s0;
  const i01 = c01 * invDet * s0 * s1;
  const i02 = c02 * invDet * s0 * s2;
  const i11 = c11 * invDet * s1 * s1;
  const i12 = c12 * invDet * s1 * s2;
  const i22 = c22 * invDet * s2 * s2;
  if (
    !Number.isFinite(i00) ||
    !Number.isFinite(i01) ||
    !Number.isFinite(i02) ||
    !Number.isFinite(i11) ||
    !Number.isFinite(i12) ||
    !Number.isFinite(i22)
  ) {
    return false;
  }

  out[o] = i00;
  out[o + 1] = i01;
  out[o + 2] = i02;
  out[o + 3] = i01;
  out[o + 4] = i11;
  out[o + 5] = i12;
  out[o + 6] = i02;
  out[o + 7] = i12;
  out[o + 8] = i22;
  return true;
}

const CHOL_PANEL = 32;
let _cholFirstNz = new Int32Array(0);
let _cholActive = new Int32Array(0);

function ensureCholScratch(n: number): { firstNz: Int32Array; active: Int32Array } {
  if (_cholFirstNz.length < n) {
    _cholFirstNz = new Int32Array(n);
  }
  if (_cholActive.length < n) {
    _cholActive = new Int32Array(n);
  }
  return { firstNz: _cholFirstNz, active: _cholActive };
}

/**
 * In-place dense Cholesky factorization and solve `A x = b` for SPD symmetric matrix `A` (n×n).
 * Reads and writes ONLY the lower triangle of `A`.
 * Uses exact panel-sparse (B=32) 4×4 register-blocked right-looking Cholesky with skyline
 * forward/back substitution for n > 32, and a fast scalar path for n <= 32.
 * Returns `false` if matrix is not positive definite.
 */
export function solveCholesky(
  A: Float64Array,
  b: Float64Array,
  x: Float64Array,
  n: number,
  invDiagScratch?: Float64Array,
): boolean {
  if (n === 0) return true;
  const invDiag =
    invDiagScratch && invDiagScratch.length >= n ? invDiagScratch : new Float64Array(n);

  if (n <= CHOL_PANEL) {
    for (let i = 0; i < n; i++) {
      const rowI = i * n;
      for (let j = 0; j <= i; j++) {
        const rowJ = j * n;
        let sum = A[rowI + j];
        let k = 0;
        let s0 = 0, s1 = 0, s2 = 0, s3 = 0;
        for (; k + 3 < j; k += 4) {
          s0 += A[rowI + k] * A[rowJ + k];
          s1 += A[rowI + k + 1] * A[rowJ + k + 1];
          s2 += A[rowI + k + 2] * A[rowJ + k + 2];
          s3 += A[rowI + k + 3] * A[rowJ + k + 3];
        }
        sum -= (s0 + s1) + (s2 + s3);
        for (; k < j; k++) {
          sum -= A[rowI + k] * A[rowJ + k];
        }
        if (i === j) {
          if (!(sum > 0) || !Number.isFinite(sum)) return false;
          const d = Math.sqrt(sum);
          A[rowI + i] = d;
          invDiag[i] = 1.0 / d;
        } else {
          A[rowI + j] = sum * invDiag[j];
        }
      }
    }
    for (let i = 0; i < n; i++) {
      const rowI = i * n;
      let sum = b[i];
      let k = 0;
      for (; k + 3 < i; k += 4) {
        sum -=
          A[rowI + k] * x[k] +
          A[rowI + k + 1] * x[k + 1] +
          A[rowI + k + 2] * x[k + 2] +
          A[rowI + k + 3] * x[k + 3];
      }
      for (; k < i; k++) {
        sum -= A[rowI + k] * x[k];
      }
      x[i] = sum * invDiag[i];
    }
    for (let i = n - 1; i >= 0; i--) {
      const val = x[i] * invDiag[i];
      if (!Number.isFinite(val)) return false;
      x[i] = val;
      const rowI = i * n;
      for (let j = 0; j < i; j++) {
        x[j] -= A[rowI + j] * val;
      }
    }
    return true;
  }

  // Exact panel-sparse (B=32) 4×4 register-blocked right-looking Cholesky.
  const { firstNz, active } = ensureCholScratch(n);
  for (let i = 0; i < n; i++) {
    const rowI = i * n;
    let f = i;
    for (let j = 0; j < i; j++) {
      if (A[rowI + j] !== 0) {
        f = j;
        break;
      }
    }
    firstNz[i] = f;
  }

  for (let p = 0; p < n; p += CHOL_PANEL) {
    const pEnd = p + CHOL_PANEL < n ? p + CHOL_PANEL : n;
    // 1. Factor diagonal panel [p..pEnd) in place.
    for (let i = p; i < pEnd; i++) {
      const ri = i * n;
      for (let j = p; j <= i; j++) {
        const rj = j * n;
        let s = A[ri + j];
        let k = p;
        for (; k + 3 < j; k += 4) {
          s -=
            A[ri + k] * A[rj + k] +
            A[ri + k + 1] * A[rj + k + 1] +
            A[ri + k + 2] * A[rj + k + 2] +
            A[ri + k + 3] * A[rj + k + 3];
        }
        for (; k < j; k++) s -= A[ri + k] * A[rj + k];
        if (i === j) {
          if (!(s > 0) || !Number.isFinite(s)) return false;
          const d = Math.sqrt(s);
          A[ri + i] = d;
          invDiag[i] = 1.0 / d;
        } else {
          A[ri + j] = s * invDiag[j];
        }
      }
    }
    if (pEnd >= n) break;

    // 2. Collect exact per-panel active rows (handles banded + closed-loop + arrowhead sparsity).
    let na = 0;
    for (let i = pEnd; i < n; i++) {
      const f = firstNz[i];
      if (f >= pEnd) continue;
      const ri = i * n;
      let hasNz = false;
      const scanStart = f > p ? f : p;
      for (let k = scanStart; k < pEnd; k++) {
        if (A[ri + k] !== 0) {
          hasNz = true;
          break;
        }
      }
      if (hasNz) active[na++] = i;
    }
    if (na === 0) continue;

    // 3. TRSM: solve L21 * L11^T = A21 for all active rows.
    for (let ai = 0; ai < na; ai++) {
      const i = active[ai];
      const ri = i * n;
      const f = firstNz[i];
      const k0 = f > p ? f : p;
      for (let j = k0; j < pEnd; j++) {
        const rj = j * n;
        let s = A[ri + j];
        let k = k0;
        for (; k + 3 < j; k += 4) {
          s -=
            A[ri + k] * A[rj + k] +
            A[ri + k + 1] * A[rj + k + 1] +
            A[ri + k + 2] * A[rj + k + 2] +
            A[ri + k + 3] * A[rj + k + 3];
        }
        for (; k < j; k++) s -= A[ri + k] * A[rj + k];
        A[ri + j] = s * invDiag[j];
      }
    }

    // 4. SYRK: A22 -= L21 * L21^T over active rows only, 4×4 register-blocked.
    let ai = 0;
    for (; ai + 3 < na; ai += 4) {
      const r0 = active[ai] * n;
      const r1 = active[ai + 1] * n;
      const r2 = active[ai + 2] * n;
      const r3 = active[ai + 3] * n;
      let aj = 0;
      for (; aj + 3 < ai; aj += 4) {
        const j0 = active[aj];
        const j1 = active[aj + 1];
        const j2 = active[aj + 2];
        const j3 = active[aj + 3];
        const c0 = j0 * n;
        const c1 = j1 * n;
        const c2 = j2 * n;
        const c3 = j3 * n;
        let t00 = 0, t01 = 0, t02 = 0, t03 = 0;
        let t10 = 0, t11 = 0, t12 = 0, t13 = 0;
        let t20 = 0, t21 = 0, t22 = 0, t23 = 0;
        let t30 = 0, t31 = 0, t32 = 0, t33 = 0;
        for (let k = p; k < pEnd; k++) {
          const a0 = A[r0 + k], a1 = A[r1 + k], a2 = A[r2 + k], a3 = A[r3 + k];
          const b0 = A[c0 + k], b1 = A[c1 + k], b2 = A[c2 + k], b3 = A[c3 + k];
          t00 += a0 * b0; t01 += a0 * b1; t02 += a0 * b2; t03 += a0 * b3;
          t10 += a1 * b0; t11 += a1 * b1; t12 += a1 * b2; t13 += a1 * b3;
          t20 += a2 * b0; t21 += a2 * b1; t22 += a2 * b2; t23 += a2 * b3;
          t30 += a3 * b0; t31 += a3 * b1; t32 += a3 * b2; t33 += a3 * b3;
        }
        A[r0 + j0] -= t00; A[r0 + j1] -= t01; A[r0 + j2] -= t02; A[r0 + j3] -= t03;
        A[r1 + j0] -= t10; A[r1 + j1] -= t11; A[r1 + j2] -= t12; A[r1 + j3] -= t13;
        A[r2 + j0] -= t20; A[r2 + j1] -= t21; A[r2 + j2] -= t22; A[r2 + j3] -= t23;
        A[r3 + j0] -= t30; A[r3 + j1] -= t31; A[r3 + j2] -= t32; A[r3 + j3] -= t33;
      }
      for (; aj < ai; aj++) {
        const j = active[aj];
        const cj = j * n;
        let t0 = 0, t1 = 0, t2 = 0, t3 = 0;
        for (let k = p; k < pEnd; k++) {
          const b0 = A[cj + k];
          t0 += A[r0 + k] * b0;
          t1 += A[r1 + k] * b0;
          t2 += A[r2 + k] * b0;
          t3 += A[r3 + k] * b0;
        }
        A[r0 + j] -= t0;
        A[r1 + j] -= t1;
        A[r2 + j] -= t2;
        A[r3 + j] -= t3;
      }
      for (let u = 0; u < 4; u++) {
        const ru = active[ai + u] * n;
        for (let v = 0; v <= u; v++) {
          const jv = active[ai + v];
          const cv = jv * n;
          let s = 0;
          for (let k = p; k < pEnd; k++) s += A[ru + k] * A[cv + k];
          A[ru + jv] -= s;
        }
      }
    }
    for (; ai < na; ai++) {
      const ri = active[ai] * n;
      for (let aj = 0; aj <= ai; aj++) {
        const j = active[aj];
        const cj = j * n;
        let s = 0;
        for (let k = p; k < pEnd; k++) s += A[ri + k] * A[cj + k];
        A[ri + j] -= s;
      }
    }
  }

  // Forward substitution L y = b with exact skyline start.
  for (let i = 0; i < n; i++) {
    const rowI = i * n;
    let sum = b[i];
    let k = firstNz[i];
    for (; k + 3 < i; k += 4) {
      sum -=
        A[rowI + k] * x[k] +
        A[rowI + k + 1] * x[k + 1] +
        A[rowI + k + 2] * x[k + 2] +
        A[rowI + k + 3] * x[k + 3];
    }
    for (; k < i; k++) {
      sum -= A[rowI + k] * x[k];
    }
    x[i] = sum * invDiag[i];
  }

  // Back substitution L^T x = y with exact skyline start.
  for (let i = n - 1; i >= 0; i--) {
    const val = x[i] * invDiag[i];
    if (!Number.isFinite(val)) return false;
    x[i] = val;
    const rowI = i * n;
    const f = firstNz[i];
    let j = f;
    for (; j + 3 < i; j += 4) {
      x[j] -= A[rowI + j] * val;
      x[j + 1] -= A[rowI + j + 1] * val;
      x[j + 2] -= A[rowI + j + 2] * val;
      x[j + 3] -= A[rowI + j + 3] * val;
    }
    for (; j < i; j++) {
      x[j] -= A[rowI + j] * val;
    }
  }
  return true;
}

/**
 * Diagonally equilibrated in-place dense Cholesky solve `A x = b`.
 * Improves conditioning on mixed-scale arrowhead Schur systems (poses + focal + distortion).
 * Reads and writes ONLY the lower triangle of `A`.
 */
export function solveCholeskyEquilibrated(
  A: Float64Array,
  b: Float64Array,
  x: Float64Array,
  n: number,
  diagScaleScratch?: Float64Array,
  invDiagScratch?: Float64Array,
): boolean {
  if (n === 0) return true;
  const s =
    diagScaleScratch && diagScaleScratch.length >= n ? diagScaleScratch : new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const d = A[i * n + i];
    if (!(d > 0) || !Number.isFinite(d)) return false;
    s[i] = 1.0 / Math.sqrt(Math.max(d, 1e-18));
  }
  for (let i = 0; i < n; i++) {
    const rowI = i * n;
    const si = s[i];
    for (let j = 0; j <= i; j++) {
      A[rowI + j] *= si * s[j];
    }
    x[i] = b[i] * si;
  }
  if (!solveCholesky(A, x, x, n, invDiagScratch)) return false;
  for (let i = 0; i < n; i++) {
    const xi = x[i] * s[i];
    if (!Number.isFinite(xi)) return false;
    x[i] = xi;
  }
  return true;
}

/**
 * Ceres' LM diagonal clamping (`[min_diagonal, max_diagonal] = [1e-6, 1e32]`).
 */
export function lmDampDiagonal(diag: number): number {
  const safeDiag = diag > 0 && Number.isFinite(diag) ? diag : 0;
  if (safeDiag < 1e-6) return 1e-6;
  if (safeDiag > 1e32) return 1e32;
  return safeDiag;
}

const _orthoInvT = new Float64Array(9);

/**
 * Newton-Schulz polar iteration to project a near-orthogonal 3×3 matrix onto SO(3).
 * Returns `true` iff the resulting matrix satisfies `||R^T R - I||_F < 1e-6 && det(R) > 0.99`.
 */
export function orthonormalize3x3(R: Float64Array): boolean {
  const invT = _orthoInvT;
  for (let iter = 0; iter < 8; iter++) {
    const a00 = R[0], a01 = R[1], a02 = R[2];
    const a10 = R[3], a11 = R[4], a12 = R[5];
    const a20 = R[6], a21 = R[7], a22 = R[8];
    const c00 = a11 * a22 - a12 * a21;
    const c01 = -(a10 * a22 - a12 * a20);
    const c02 = a10 * a21 - a11 * a20;
    const det = a00 * c00 + a01 * c01 + a02 * c02;
    if (Math.abs(det) < 1e-18 || !Number.isFinite(det)) return false;
    const inv = 1.0 / det;
    invT[0] = c00 * inv;
    invT[1] = c01 * inv;
    invT[2] = c02 * inv;
    invT[3] = -(a01 * a22 - a02 * a21) * inv;
    invT[4] = (a00 * a22 - a02 * a20) * inv;
    invT[5] = -(a00 * a21 - a01 * a20) * inv;
    invT[6] = (a01 * a12 - a02 * a11) * inv;
    invT[7] = -(a00 * a12 - a02 * a10) * inv;
    invT[8] = (a00 * a11 - a01 * a10) * inv;
    for (let i = 0; i < 9; i++) R[i] = 0.5 * (R[i] + invT[i]);
  }

  // Verify ||R^T R - I||_F < 1e-6 and det(R) > 0.99.
  for (let i = 0; i < 9; i++) {
    if (!Number.isFinite(R[i])) return false;
  }
  const r00 = R[0], r01 = R[1], r02 = R[2];
  const r10 = R[3], r11 = R[4], r12 = R[5];
  const r20 = R[6], r21 = R[7], r22 = R[8];
  const det =
    r00 * (r11 * r22 - r12 * r21) -
    r01 * (r10 * r22 - r12 * r20) +
    r02 * (r10 * r21 - r11 * r20);
  if (!Number.isFinite(det) || !(det > 0.99)) return false;

  let frobSq = 0;
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      const dot = R[i] * R[j] + R[3 + i] * R[3 + j] + R[6 + i] * R[6 + j];
      const diff = i === j ? dot - 1.0 : dot;
      frobSq += diff * diff;
    }
  }
  return Number.isFinite(frobSq) && frobSq < 1e-12;
}

/**
 * Compute the eigenvector corresponding to the smallest eigenvalue of a symmetric `n×n` matrix
 * using cyclic Jacobi sweeps. Optional scratch buffers eliminate per-call allocations.
 */
export function smallestEigenvectorNxN(
  src: Float64Array,
  n: number,
  aScratch?: Float64Array,
  vScratch?: Float64Array,
  outScratch?: Float64Array,
): Float64Array | null {
  const nn = n * n;
  const A = aScratch && aScratch.length >= nn ? aScratch : new Float64Array(nn);
  A.set(src.subarray(0, nn));
  const V = vScratch && vScratch.length >= nn ? vScratch : new Float64Array(nn);
  V.fill(0, 0, nn);
  for (let i = 0; i < n; i++) V[i * n + i] = 1.0;

  for (let sweep = 0; sweep < 25; sweep++) {
    let offSq = 0;
    let diagSq = 0;
    for (let p = 0; p < n; p++) {
      diagSq += A[p * n + p] * A[p * n + p];
      for (let q = p + 1; q < n; q++) {
        const apq = A[p * n + q];
        offSq += apq * apq;
      }
    }
    if (offSq <= 1e-24 * (diagSq + offSq) || offSq === 0) break;

    for (let p = 0; p < n - 1; p++) {
      for (let q = p + 1; q < n; q++) {
        const apq = A[p * n + q];
        if (Math.abs(apq) <= 1e-24) continue;
        const app = A[p * n + p];
        const aqq = A[q * n + q];
        const theta = (aqq - app) / (2.0 * apq);
        const t =
          theta === 0
            ? 1.0
            : (theta > 0 ? 1.0 : -1.0) / (Math.abs(theta) + Math.sqrt(theta * theta + 1.0));
        const c = 1.0 / Math.sqrt(t * t + 1.0);
        const s = t * c;

        A[p * n + p] = app - t * apq;
        A[q * n + q] = aqq + t * apq;
        A[p * n + q] = 0;
        A[q * n + p] = 0;
        for (let r = 0; r < n; r++) {
          if (r === p || r === q) continue;
          const arp = A[r * n + p];
          const arq = A[r * n + q];
          const nrp = c * arp - s * arq;
          const nrq = s * arp + c * arq;
          A[r * n + p] = nrp;
          A[p * n + r] = nrp;
          A[r * n + q] = nrq;
          A[q * n + r] = nrq;
        }
        for (let r = 0; r < n; r++) {
          const vrp = V[r * n + p];
          const vrq = V[r * n + q];
          V[r * n + p] = c * vrp - s * vrq;
          V[r * n + q] = s * vrp + c * vrq;
        }
      }
    }
  }

  let minCol = 0;
  let minVal = A[0];
  for (let i = 1; i < n; i++) {
    const d = A[i * n + i];
    if (d < minVal) {
      minVal = d;
      minCol = i;
    }
  }
  const out = outScratch && outScratch.length >= n ? outScratch : new Float64Array(n);
  for (let i = 0; i < n; i++) out[i] = V[i * n + minCol];
  return out;
}
