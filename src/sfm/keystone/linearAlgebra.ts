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
 * Invert a symmetric 3×3 matrix given its upper-triangle entries directly into `out[o..o+8]`.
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
  const c00 = a11 * a22 - a12 * a12;
  const c01 = -(a01 * a22 - a12 * a02);
  const c02 = a01 * a12 - a11 * a02;
  const c11 = a00 * a22 - a02 * a02;
  const c12 = -(a00 * a12 - a01 * a02);
  const c22 = a00 * a11 - a01 * a01;
  const det = a00 * c00 + a01 * c01 + a02 * c02;
  if (!Number.isFinite(det) || Math.abs(det) <= 1e-30) return false;
  const inv = 1.0 / det;
  out[o] = c00 * inv;
  out[o + 1] = c01 * inv;
  out[o + 2] = c02 * inv;
  out[o + 3] = c01 * inv;
  out[o + 4] = c11 * inv;
  out[o + 5] = c12 * inv;
  out[o + 6] = c02 * inv;
  out[o + 7] = c12 * inv;
  out[o + 8] = c22 * inv;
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
 * Ceres' LM diagonal damping with Jacobi scaling, clamped to `[1e-6, 1e32]`.
 */
export function lmDampDiagonal(diag: number): number {
  const safeDiag = diag > 0 && Number.isFinite(diag) ? diag : 0;
  const scale = 1.0 + Math.sqrt(safeDiag);
  const scaleSq = scale * scale;
  let scaled = safeDiag / scaleSq;
  if (scaled < 1e-6) scaled = 1e-6;
  else if (scaled > 1e32) scaled = 1e32;
  return scaled * scaleSq;
}

/**
 * Newton-Schulz polar iteration to project a near-orthogonal 3×3 matrix onto O(3).
 */
export function orthonormalize3x3(R: Float64Array): void {
  const invT = new Float64Array(9);
  for (let iter = 0; iter < 8; iter++) {
    const a00 = R[0], a01 = R[1], a02 = R[2];
    const a10 = R[3], a11 = R[4], a12 = R[5];
    const a20 = R[6], a21 = R[7], a22 = R[8];
    const c00 = a11 * a22 - a12 * a21;
    const c01 = -(a10 * a22 - a12 * a20);
    const c02 = a10 * a21 - a11 * a20;
    const det = a00 * c00 + a01 * c01 + a02 * c02;
    if (Math.abs(det) < 1e-18 || !Number.isFinite(det)) break;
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
}

/**
 * Compute the eigenvector corresponding to the smallest eigenvalue of a symmetric `n×n` matrix
 * using cyclic Jacobi sweeps.
 */
export function smallestEigenvectorNxN(src: Float64Array, n: number): Float64Array | null {
  const A = new Float64Array(src);
  const V = new Float64Array(n * n);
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
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) out[i] = V[i * n + minCol];
  return out;
}
