import { describe, expect, it } from 'vitest';
import {
  invertSym3x3,
  lmDampDiagonal,
  orthonormalize3x3,
  smallestEigenvectorNxN,
  so3LeftMultiply,
  solveCholesky,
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
