// A small dense linear system A·x = b, by Gauss-Jordan elimination with partial
// pivoting: the normal equations of the fiducial fits (a few unknowns). Pure.
// → x, or null when a pivot falls below 1e-12 (the system is singular).
export function solveLinear(A, b) {
  const n = b.length,
    M = A.map((r, i) => [...r, b[i]])
  for (let c = 0; c < n; c++) {
    let p = c
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r
    if (!(Math.abs(M[p][c]) > 1e-12)) return null
    ;[M[c], M[p]] = [M[p], M[c]]
    const d = M[c][c]
    for (let j = c; j <= n; j++) M[c][j] /= d
    for (let r = 0; r < n; r++)
      if (r !== c) {
        const f = M[r][c]
        for (let j = c; j <= n; j++) M[r][j] -= f * M[c][j]
      }
  }
  return M.map((r) => r[n])
}
