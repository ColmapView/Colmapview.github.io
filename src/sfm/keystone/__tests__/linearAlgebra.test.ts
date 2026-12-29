import { describe, expect, it } from 'vitest';
import {
  invertSym3x3,
  lmDampDiagonal,
  orthonormalize3x3,
  smallestEigenvectorNxN,
  so3LeftMultiply,
  solveCholesky,
  solveCholeskyEquilibrated,
} from '../linearAlgebra';

describe('keystone linearAlgebra', () => {
  it('so3LeftMultiply matches identity at zero and preserves orthogonality', () => {
    const R = new Float64Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    const out = new Float64Array(9);
    so3LeftMultiply(0, 0, 0, R, 0, out, 0);
    expect([...out]).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1]);

    so3LeftMultiply(0.1, -0.2, 0.3, R, 0, out, 0);
    // R^T R should equal I
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) {
        let dot = 0;
        for (let k = 0; k < 3; k++) dot += out[k * 3 + i] * out[k * 3 + j];
        expect(dot).toBeCloseTo(i === j ? 1 : 0, 12);
      }
    }
  });

  it('invertSym3x3 inverts SPD blocks and rejects singular blocks', () => {
    const out = new Float64Array(9);
    expect(invertSym3x3(4, 1, 0, 3, 1, 2, out, 0)).toBe(true);
    // Check row 0 of A * A^-1
    expect(4 * out[0] + 1 * out[3] + 0 * out[6]).toBeCloseTo(1, 12);
    expect(4 * out[1] + 1 * out[4] + 0 * out[7]).toBeCloseTo(0, 12);
    expect(invertSym3x3(1, 1, 1, 1, 1, 1, out, 0)).toBe(false);
  });

  it('solveCholesky solves SPD systems accurately and rejects indefinite matrices', () => {
    const A = new Float64Array([
      4, 0, 0, 0, 0,
      1, 5, 0, 0, 0,
      0, 2, 6, 0, 0,
      0, 0, 1, 7, 0,
      1, 0, 0, 2, 8,
    ]);
    const b = new Float64Array([1, 2, 3, 4, 5]);
    const x = new Float64Array(5);
    const scratch = new Float64Array(5);
    const Aorig = new Float64Array(A);
    expect(solveCholesky(A, b, x, 5, scratch)).toBe(true);
    // Reconstruct symmetric A*x and compare to b.
    for (let i = 0; i < 5; i++) {
      let sum = 0;
      for (let j = 0; j < 5; j++) {
        const aij = i >= j ? Aorig[i * 5 + j] : Aorig[j * 5 + i];
        sum += aij * x[j];
      }
      expect(sum).toBeCloseTo(b[i], 11);
    }

    const bad = new Float64Array([1, 0, 0, -2]);
    expect(solveCholesky(bad, new Float64Array([1, 1]), new Float64Array(2), 2)).toBe(false);
  });

  it('solveCholeskyEquilibrated solves ill-conditioned arrowhead matrices accurately', () => {
    // Mixed-scale SPD arrowhead matrix (diagonal spans 1e-4 to 1e6 -> cond ~ 1e10).
    const n = 4;
    const d = [1e6, 1e4, 1e2, 1e-4];
    const A = new Float64Array(n * n);
    for (let i = 0; i < n; i++) A[i * n + i] = d[i];
    for (let j = 0; j < n - 1; j++) A[(n - 1) * n + j] = 0.25 * Math.sqrt(d[n - 1] * d[j]);
    const xTrue = new Float64Array([1.5, -2.0, 0.75, 3.0]);
    const b = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      let sum = 0;
      for (let j = 0; j < n; j++) {
        const aij = i >= j ? A[i * n + j] : A[j * n + i];
        sum += aij * xTrue[j];
      }
      b[i] = sum;
    }
    const x = new Float64Array(n);
    expect(solveCholeskyEquilibrated(new Float64Array(A), b, x, n)).toBe(true);
    for (let i = 0; i < n; i++) {
      expect(x[i]).toBeCloseTo(xTrue[i], 9);
    }
    const zeroDiag = new Float64Array([1, 0, 0, 0]);
    expect(solveCholeskyEquilibrated(zeroDiag, new Float64Array([1, 1]), new Float64Array(2), 2)).toBe(false);
  });

  it('panel-sparse blocked solveCholesky handles dense, banded+loop+arrowhead, and indefinite matrices', () => {
    const verifySolve = (n: number, A: Float64Array) => {
      const xTrue = new Float64Array(n);
      for (let i = 0; i < n; i++) xTrue[i] = Math.sin(i * 0.37) + 0.5;
      const b = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        let sum = 0;
        for (let j = 0; j < n; j++) {
          const aij = i >= j ? A[i * n + j] : A[j * n + i];
          sum += aij * xTrue[j];
        }
        b[i] = sum;
      }
      const x = new Float64Array(n);
      expect(solveCholesky(new Float64Array(A), b, x, n)).toBe(true);
      for (let i = 0; i < n; i++) {
        expect(x[i]).toBeCloseTo(xTrue[i], 9);
      }
    };

    // 1. Dense n=80 SPD
    {
      const n = 80;
      const A = new Float64Array(n * n);
      for (let i = 0; i < n; i++) {
        for (let j = 0; j <= i; j++) {
          A[i * n + j] = i === j ? n * 2.0 + 1.0 : ((i * 19 + j * 13) % 37 - 18) * 0.01;
        }
      }
      verifySolve(n, A);
    }

    // 2. Banded + loop-closure corner + shared-camera arrowhead n=128 SPD
    {
      const n = 128;
      const A = new Float64Array(n * n);
      for (let i = 0; i < n; i++) {
        A[i * n + i] = 20.0;
        for (let j = Math.max(0, i - 18); j < i; j++) {
          A[i * n + j] = ((i * 7 + j * 11) % 19 - 9) * 0.02;
        }
      }
      // Loop closure connecting early rows [0..8) to late pose rows [118..126)
      for (let i = 118; i < 126; i++) {
        for (let j = 0; j < 8; j++) {
          A[i * n + j] = 0.05;
        }
      }
      // Arrowhead camera rows [126..128) coupled to all poses
      for (let i = 126; i < 128; i++) {
        for (let j = 0; j < 126; j++) {
          A[i * n + j] = ((i + j) % 5 - 2) * 0.01;
        }
        A[i * n + i] = 50.0;
      }
      verifySolve(n, A);
    }

    // 3. Indefinite n=64 rejected cleanly
    {
      const n = 64;
      const A = new Float64Array(n * n);
      for (let i = 0; i < n; i++) A[i * n + i] = i === 45 ? -1.0 : 5.0;
      expect(solveCholesky(A, new Float64Array(n).fill(1), new Float64Array(n), n)).toBe(false);
    }
  });

  it('lmDampDiagonal clamps non-positive and non-finite inputs', () => {
    expect(lmDampDiagonal(0)).toBeCloseTo(1e-6, 12);
    expect(lmDampDiagonal(-5)).toBeCloseTo(1e-6, 12);
    expect(lmDampDiagonal(Number.NaN)).toBeCloseTo(1e-6, 12);
    expect(lmDampDiagonal(100)).toBeGreaterThanOrEqual(100);
  });

  it('orthonormalize3x3 projects perturbed rotations back to O(3)', () => {
    const R = new Float64Array([1.05, 0.02, -0.01, -0.03, 0.96, 0.02, 0.01, -0.01, 1.03]);
    orthonormalize3x3(R);
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) {
        let dot = 0;
        for (let k = 0; k < 3; k++) dot += R[k * 3 + i] * R[k * 3 + j];
        expect(dot).toBeCloseTo(i === j ? 1 : 0, 10);
      }
    }
  });

  it('smallestEigenvectorNxN returns eigenvector of smallest eigenvalue', () => {
    const A = new Float64Array([
      3, 1, 0,
      1, 2, 0,
      0, 0, 0.25,
    ]);
    const v = smallestEigenvectorNxN(A, 3);
    expect(v).not.toBeNull();
    expect(Math.abs(v![2])).toBeCloseTo(1, 10);
    expect(Math.abs(v![0])).toBeCloseTo(0, 10);
    expect(Math.abs(v![1])).toBeCloseTo(0, 10);
  });
});
