// 3 × 3 matrices as nested arrays ([[a, b, c], [d, e, f], [g, h, i]]), shared by the
// geometry in core/sfm, core/products, core/io and core/eval. Pure. The flat 9-element
// forms (features/guidedTiles.js, sfm/referenceMatch.js) and the solvers chosen for
// their conditioning (sfm/gcpTriangulation.js pivots, sfm/fiducials.js uses the
// symmetric inverse) stay with their callers.

/** A·B. */
export function mul3(A, B) {
  return [0, 1, 2].map((i) => [0, 1, 2].map((j) => A[i][0] * B[0][j] + A[i][1] * B[1][j] + A[i][2] * B[2][j]))
}

/** Aᵀ. */
export function transpose3(A) {
  return [
    [A[0][0], A[1][0], A[2][0]],
    [A[0][1], A[1][1], A[2][1]],
    [A[0][2], A[1][2], A[2][2]],
  ]
}

/** det A, expanded along the first row. */
export function det3(A) {
  return (
    A[0][0] * (A[1][1] * A[2][2] - A[1][2] * A[2][1]) -
    A[0][1] * (A[1][0] * A[2][2] - A[1][2] * A[2][0]) +
    A[0][2] * (A[1][0] * A[2][1] - A[1][1] * A[2][0])
  )
}

/**
 * x with A·x = b, by Cramer's rule; null when |det A| is not above `minDet` (or not a
 * number). The threshold is the caller's: it depends on the scale of A (normal equations
 * in metres squared want another than a rotation).
 * @param {number[][]} A
 * @param {number[]} b
 * @param {number} [minDet]
 * @returns {number[] | null}
 */
export function solve3(A, b, minDet = 1e-12) {
  const det = det3(A)
  if (!(Math.abs(det) > minDet)) return null
  const withColumn = (c) => A.map((row, r) => row.map((v, k) => (k === c ? b[r] : v)))
  return [det3(withColumn(0)) / det, det3(withColumn(1)) / det, det3(withColumn(2)) / det]
}
