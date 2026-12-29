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

/**
 * In-place dense Cholesky factorization and solve `A x = b` for SPD symmetric matrix `A` (n×n).
 * Reads and writes ONLY the lower triangle of `A`.
 * Uses `invDiag`, 4-wide unrolled dot products, and row-contiguous axpy back-substitution.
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

  // Factor A = L L^T in lower triangle of A.
  for (let i = 0; i < n; i++) {
    const rowI = i * n;
    for (let j = 0; j <= i; j++) {
      const rowJ = j * n;
      let sum = A[rowI + j];
      let k = 0;
      for (; k + 3 < j; k += 4) {
        sum -=
          A[rowI + k] * A[rowJ + k] +
          A[rowI + k + 1] * A[rowJ + k + 1] +
          A[rowI + k + 2] * A[rowJ + k + 2] +
          A[rowI + k + 3] * A[rowJ + k + 3];
      }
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

  // Forward substitution L y = b (4-wide unrolled inner dot product).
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

  // Back substitution L^T x = y (row-contiguous axpy over lower triangle).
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
