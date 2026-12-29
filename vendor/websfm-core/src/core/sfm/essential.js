// Calibrated relative pose: the five-point essential-matrix solver (Stewénius,
// Engels & Nistér 2006, action-matrix form) inside a deterministic RANSAC.
//
// Why the SfM init needs it: matching verifies each pair with an UNCALIBRATED
// fundamental matrix, and the init used to turn that F into E = Kbᵀ F Ka. On a
// (near-)planar scene F is not determined — every F in a two-parameter family fits
// points on one plane — so RANSAC returns an arbitrary member and Kᵀ F K is no
// essential matrix at all (σ2/σ1 ≈ 0.6 instead of 1). Its decomposition is a wrong
// pose. Measured on Casa Grande 1978 aerial film (flat desert, nadir), pair 49–50:
// F → E gave a 174–800 px init reprojection median and 12/37 cameras registered,
// while the five-point E on the same matches gives 0.61 px. The calibrated
// five-point problem has no planar degeneracy, which is why COLMAP estimates E
// directly whenever K is known.
//
// All coordinates here are NORMALISED image coordinates ((u − cx)/fx, (v − cy)/fy).
// E is row-major (9 numbers) with x2ᵀ E x1 = 0.
import { solve3 } from '../mat3.js'

// ── polynomials in (x, y, z), degree ≤ 3, as Float64Array(20) over MONOMIALS ──
// Order: the ten cubics first (eliminated), then the ten monomials of degree ≤ 2,
// which form the quotient-ring basis (10 solutions).
const MONOMIALS = [
  [3, 0, 0],
  [2, 1, 0],
  [2, 0, 1],
  [1, 2, 0],
  [1, 1, 1],
  [1, 0, 2],
  [0, 3, 0],
  [0, 2, 1],
  [0, 1, 2],
  [0, 0, 3],
  [2, 0, 0],
  [1, 1, 0],
  [1, 0, 1],
  [0, 2, 0],
  [0, 1, 1],
  [0, 0, 2],
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
  [0, 0, 0],
]
const monoKey = (a, b, c) => a * 16 + b * 4 + c
const MONO_INDEX = new Map(MONOMIALS.map((m, i) => [monoKey(...m), i]))
const BASIS = MONOMIALS.slice(10)
const POLY_MUL_IDX = new Int8Array(400).fill(-1)
for (let i = 0; i < 20; i++) {
  const [a, b, c] = MONOMIALS[i]
  for (let j = 0; j < 20; j++) {
    const [d, e, f] = MONOMIALS[j]
    const k = MONO_INDEX.get(monoKey(a + d, b + e, c + f))
    if (k !== undefined) POLY_MUL_IDX[i * 20 + j] = k
  }
}

function polyMul(p, q) {
  const out = new Float64Array(20)
  for (let i = 0; i < 20; i++) {
    const pi = p[i]
    if (pi === 0) continue
    const row = i * 20
    for (let j = 0; j < 20; j++) {
      const qj = q[j]
      if (qj === 0) continue
      const k = POLY_MUL_IDX[row + j]
      if (k < 0) throw new Error('five-point: degree overflow')
      out[k] += pi * qj
    }
  }
  return out
}
const polyAdd = (p, q, s = 1) => p.map((v, i) => v + s * q[i])
const polyScale = (p, s) => p.map((v) => v * s)

function polyEval(p, x, y, z) {
  let v = 0
  for (let i = 0; i < 20; i++)
    if (p[i]) {
      const [a, b, c] = MONOMIALS[i]
      v += p[i] * x ** a * y ** b * z ** c
    }
  return v
}
function polyGrad(p, x, y, z) {
  let gx = 0,
    gy = 0,
    gz = 0
  for (let i = 0; i < 20; i++) {
    if (!p[i]) continue
    const [a, b, c] = MONOMIALS[i]
    if (a) gx += p[i] * a * x ** (a - 1) * y ** b * z ** c
    if (b) gy += p[i] * b * x ** a * y ** (b - 1) * z ** c
    if (c) gz += p[i] * c * x ** a * y ** b * z ** (c - 1)
  }
  return [gx, gy, gz]
}
// Pre-allocated scratch for polishRoot (zero heap alloc per Gauss-Newton step).
const _prJtJ = [
  [0, 0, 0],
  [0, 0, 0],
  [0, 0, 0],
]
const _prJtr = [0, 0, 0]

// Gauss–Newton on the ten cubic constraints: the eigen step gives each root to
// ~1e-4..1e-8; a few steps bring it to machine precision.
// Evaluates all 20 monomials once per step using plain multiplies (no Math.pow).
function polishRoot(eqs, x, y, z) {
  for (let it = 0; it < 6; it++) {
    const x2 = x * x,
      y2 = y * y,
      z2 = z * z
    const xy = x * y,
      xz = x * z,
      yz = y * z
    const x3 = x2 * x,
      x2y = x2 * y,
      x2z = x2 * z
    const xy2 = x * y2,
      xyz = xy * z,
      xz2 = x * z2
    const y3 = y2 * y,
      y2z = y2 * z,
      yz2 = y * z2,
      z3 = z2 * z

    let j00 = 0,
      j01 = 0,
      j02 = 0,
      j11 = 0,
      j12 = 0,
      j22 = 0
    let b0 = 0,
      b1 = 0,
      b2 = 0
    let rr = 0

    for (let ei = 0; ei < 10; ei++) {
      const p = eqs[ei]
      const c0 = p[0], c1 = p[1], c2 = p[2], c3 = p[3], c4 = p[4]
      const c5 = p[5], c6 = p[6], c7 = p[7], c8 = p[8], c9 = p[9]
      const c10 = p[10], c11 = p[11], c12 = p[12], c13 = p[13], c14 = p[14]
      const c15 = p[15], c16 = p[16], c17 = p[17], c18 = p[18], c19 = p[19]

      const r =
        c0 * x3 + c1 * x2y + c2 * x2z + c3 * xy2 + c4 * xyz + c5 * xz2 +
        c6 * y3 + c7 * y2z + c8 * yz2 + c9 * z3 +
        c10 * x2 + c11 * xy + c12 * xz + c13 * y2 + c14 * yz + c15 * z2 +
        c16 * x + c17 * y + c18 * z + c19
      const gx =
        3 * c0 * x2 + 2 * c1 * xy + 2 * c2 * xz + c3 * y2 + c4 * yz + c5 * z2 +
        2 * c10 * x + c11 * y + c12 * z + c16
      const gy =
        c1 * x2 + 2 * c3 * xy + c4 * xz + 3 * c6 * y2 + 2 * c7 * yz + c8 * z2 +
        c11 * x + 2 * c13 * y + c14 * z + c17
      const gz =
        c2 * x2 + c4 * xy + 2 * c5 * xz + c7 * y2 + 2 * c8 * yz + 3 * c9 * z2 +
        c12 * x + c14 * y + 2 * c15 * z + c18

      rr += r * r
      b0 += gx * r
      b1 += gy * r
      b2 += gz * r
      j00 += gx * gx
      j01 += gx * gy
      j02 += gx * gz
      j11 += gy * gy
      j12 += gy * gz
      j22 += gz * gz
    }
    if (rr < 1e-30) break
    _prJtJ[0][0] = j00
    _prJtJ[0][1] = j01
    _prJtJ[0][2] = j02
    _prJtJ[1][0] = j01
    _prJtJ[1][1] = j11
    _prJtJ[1][2] = j12
    _prJtJ[2][0] = j02
    _prJtJ[2][1] = j12
    _prJtJ[2][2] = j22
    _prJtr[0] = b0
    _prJtr[1] = b1
    _prJtr[2] = b2
    const d = solve3(_prJtJ, _prJtr, 1e-300)
    if (!d) break
    x -= d[0]
    y -= d[1]
    z -= d[2]
  }
  return [x, y, z]
}

// ── small dense linear algebra ──
// Null space of the 5×9 epipolar system: the 4 eigenvectors of AᵀA with the smallest
// eigenvalues (Jacobi, symmetric 9×9).
function jacobiEig(Ain) {
  const n = Ain.length
  const A = Ain.map((r) => Float64Array.from(r))
  const V = Array.from({ length: n }, (_, i) => {
    const r = new Float64Array(n)
    r[i] = 1
    return r
  })
  for (let sweep = 0; sweep < 60; sweep++) {
    let off = 0
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) off += A[p][q] * A[p][q]
    if (off < 1e-30) break
    for (let p = 0; p < n; p++) {
      for (let q = p + 1; q < n; q++) {
        if (Math.abs(A[p][q]) < 1e-300) continue
        const th = (A[q][q] - A[p][p]) / (2 * A[p][q])
        const t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1))
        const c = 1 / Math.sqrt(t * t + 1),
          s = t * c
        for (let k = 0; k < n; k++) {
          const akp = A[k][p],
            akq = A[k][q]
          A[k][p] = c * akp - s * akq
          A[k][q] = s * akp + c * akq
        }
        for (let k = 0; k < n; k++) {
          const apk = A[p][k],
            aqk = A[q][k]
          A[p][k] = c * apk - s * aqk
          A[q][k] = s * apk + c * aqk
        }
        for (let k = 0; k < n; k++) {
          const vkp = V[k][p],
            vkq = V[k][q]
          V[k][p] = c * vkp - s * vkq
          V[k][q] = s * vkp + c * vkq
        }
      }
    }
  }
  const vals = A.map((r, i) => r[i])
  const order = vals.map((v, i) => i).sort((a, b) => vals[a] - vals[b])
  return { values: order.map((i) => vals[i]), vectors: order.map((i) => V.map((r) => r[i])) }
}

// Real eigenvalues of a general real matrix: Hessenberg reduction + Francis
// double-shift QR (after Numerical Recipes' elmhes/hqr). Complex pairs are dropped.
function realEigenvalues(Min) {
  const n = Min.length
  const a = Min.map((r) => Float64Array.from(r))
  // elmhes: Gaussian elimination with pivoting to upper Hessenberg form.
  for (let m = 1; m < n - 1; m++) {
    let x = 0,
      i = m
    for (let j = m; j < n; j++)
      if (Math.abs(a[j][m - 1]) > Math.abs(x)) {
        x = a[j][m - 1]
        i = j
      }
    if (i !== m) {
      for (let j = m - 1; j < n; j++) {
        const t = a[i][j]
        a[i][j] = a[m][j]
        a[m][j] = t
      }
      for (let j = 0; j < n; j++) {
        const t = a[j][i]
        a[j][i] = a[j][m]
        a[j][m] = t
      }
    }
    if (x !== 0) {
      for (i = m + 1; i < n; i++) {
        let y = a[i][m - 1]
        if (y !== 0) {
          y /= x
          a[i][m - 1] = y
          for (let j = m; j < n; j++) a[i][j] -= y * a[m][j]
          for (let j = 0; j < n; j++) a[j][m] += y * a[j][i]
        }
      }
    }
  }
  for (let i = 2; i < n; i++) for (let j = 0; j < i - 1; j++) a[i][j] = 0
  // hqr
  const wr = new Float64Array(n),
    wi = new Float64Array(n)
  let anorm = 0
  for (let i = 0; i < n; i++) for (let j = Math.max(i - 1, 0); j < n; j++) anorm += Math.abs(a[i][j])
  let nn = n - 1,
    t = 0
  while (nn >= 0) {
    let its = 0,
      l
    do {
      for (l = nn; l >= 1; l--) {
        const s = Math.abs(a[l - 1][l - 1]) + Math.abs(a[l][l])
        if (Math.abs(a[l][l - 1]) <= 1e-15 * (s || anorm)) {
          a[l][l - 1] = 0
          break
        }
      }
      const x = a[nn][nn]
      if (l === nn) {
        wr[nn] = x + t
        wi[nn--] = 0
      } else {
        const y = a[nn - 1][nn - 1],
          w = a[nn][nn - 1] * a[nn - 1][nn]
        if (l === nn - 1) {
          const p = 0.5 * (y - x),
            q = p * p + w,
            z = Math.sqrt(Math.abs(q))
          const xx = x + t
          if (q >= 0) {
            const zz = p + (p >= 0 ? Math.abs(z) : -Math.abs(z))
            wr[nn - 1] = wr[nn] = xx + zz
            if (zz) wr[nn] = xx - w / zz
            wi[nn - 1] = wi[nn] = 0
          } else {
            wr[nn - 1] = wr[nn] = xx + p
            wi[nn - 1] = -(wi[nn] = z)
          }
          nn -= 2
        } else {
          if (its === 60) throw new Error('five-point: QR did not converge')
          let xs = x,
            ys = y,
            ws = w
          if (its === 10 || its === 20) {
            t += x
            for (let i = 0; i <= nn; i++) a[i][i] -= x
            const s = Math.abs(a[nn][nn - 1]) + Math.abs(a[nn - 1][nn - 2])
            xs = ys = 0.75 * s
            ws = -0.4375 * s * s
          }
          ++its
          let m, p, q, r, z
          for (m = nn - 2; m >= l; m--) {
            z = a[m][m]
            r = xs - z
            const s0 = ys - z
            p = (r * s0 - ws) / a[m + 1][m] + a[m][m + 1]
            q = a[m + 1][m + 1] - z - r - s0
            r = a[m + 2][m + 1]
            const s = Math.abs(p) + Math.abs(q) + Math.abs(r)
            p /= s
            q /= s
            r /= s
            if (m === l) break
            const u = Math.abs(a[m][m - 1]) * (Math.abs(q) + Math.abs(r))
            const v = Math.abs(p) * (Math.abs(a[m - 1][m - 1]) + Math.abs(z) + Math.abs(a[m + 1][m + 1]))
            if (u <= 1e-15 * v) break
          }
          for (let i = m + 2; i <= nn; i++) {
            a[i][i - 2] = 0
            if (i !== m + 2) a[i][i - 3] = 0
          }
          for (let k = m; k <= nn - 1; k++) {
            if (k !== m) {
              p = a[k][k - 1]
              q = a[k + 1][k - 1]
              r = 0
              if (k !== nn - 1) r = a[k + 2][k - 1]
              const xx = Math.abs(p) + Math.abs(q) + Math.abs(r)
              if (xx !== 0) {
                p /= xx
                q /= xx
                r /= xx
              } else continue
              const s = (p >= 0 ? 1 : -1) * Math.sqrt(p * p + q * q + r * r)
              if (s === 0) continue
              a[k][k - 1] = -s * xx
              p += s
              const xk = p / s,
                yk = q / s,
                zk = r / s
              q /= p
              r /= p
              for (let j = k; j <= nn; j++) {
                p = a[k][j] + q * a[k + 1][j]
                if (k !== nn - 1) {
                  p += r * a[k + 2][j]
                  a[k + 2][j] -= p * zk
                }
                a[k + 1][j] -= p * yk
                a[k][j] -= p * xk
              }
              const mmin = nn < k + 3 ? nn : k + 3
              for (let i = l; i <= mmin; i++) {
                p = xk * a[i][k] + yk * a[i][k + 1]
                if (k !== nn - 1) {
                  p += zk * a[i][k + 2]
                  a[i][k + 2] -= p * r
                }
                a[i][k + 1] -= p * q
                a[i][k] -= p
              }
            } else {
              const s = (p >= 0 ? 1 : -1) * Math.sqrt(p * p + q * q + r * r)
              if (s === 0) continue
              if (l !== m) a[k][k - 1] = -a[k][k - 1]
              p += s
              const xk = p / s,
                yk = q / s,
                zk = r / s
              q /= p
              r /= p
              for (let j = k; j <= nn; j++) {
                p = a[k][j] + q * a[k + 1][j]
                if (k !== nn - 1) {
                  p += r * a[k + 2][j]
                  a[k + 2][j] -= p * zk
                }
                a[k + 1][j] -= p * yk
                a[k][j] -= p * xk
              }
              const mmin = nn < k + 3 ? nn : k + 3
              for (let i = l; i <= mmin; i++) {
                p = xk * a[i][k] + yk * a[i][k + 1]
                if (k !== nn - 1) {
                  p += zk * a[i][k + 2]
                  a[i][k + 2] -= p * r
                }
                a[i][k + 1] -= p * q
                a[i][k] -= p
              }
            }
          }
        }
      }
    } while (l < nn - 1)
  }
  const out = []
  for (let i = 0; i < n; i++) if (Math.abs(wi[i]) <= 1e-9 * (1 + Math.abs(wr[i]))) out.push(wr[i])
  return out
}

// Pre-allocated scratch for 10×10 nullVector.
const _nvA = Array.from({ length: 10 }, () => new Float64Array(10))
const _nvPerm = new Int32Array(10)
const _nvXPerm = new Float64Array(10)
const _nvOut = new Float64Array(10)

// Right null vector of (M − λI) (10×10): Gaussian elimination with complete
// (row + column) pivoting (~330 flops vs ~30,000 flops for Jacobi on BᵀB).
// Falls back to jacobiEig(BᵀB) only if degenerate or non-finite.
function nullVector(M, lambda) {
  const n = M.length
  const useScratch = n === 10
  const A = useScratch ? _nvA : Array.from({ length: n }, () => new Float64Array(n))
  for (let i = 0; i < n; i++) {
    const src = M[i]
    const dst = A[i]
    for (let j = 0; j < n; j++) dst[j] = src[j] - (i === j ? lambda : 0)
  }
  const colPerm = useScratch ? _nvPerm : new Int32Array(n)
  for (let i = 0; i < n; i++) colPerm[i] = i

  const last = n - 1
  let ok = true
  for (let k = 0; k < last; k++) {
    let pivR = k
    let pivC = k
    let maxAbs = 0
    for (let r = k; r < n; r++) {
      const Ar = A[r]
      for (let c = k; c < n; c++) {
        const v = Math.abs(Ar[c])
        if (v > maxAbs) {
          maxAbs = v
          pivR = r
          pivC = c
        }
      }
    }
    if (!(maxAbs > 1e-14) || !Number.isFinite(maxAbs)) {
      ok = false
      break
    }
    if (pivR !== k) {
      const tmp = A[k]
      A[k] = A[pivR]
      A[pivR] = tmp
    }
    if (pivC !== k) {
      for (let r = 0; r < n; r++) {
        const tmp = A[r][k]
        A[r][k] = A[r][pivC]
        A[r][pivC] = tmp
      }
      const tp = colPerm[k]
      colPerm[k] = colPerm[pivC]
      colPerm[pivC] = tp
    }
    const Ak = A[k]
    const piv = Ak[k]
    for (let r = k + 1; r < n; r++) {
      const Ar = A[r]
      const f = Ar[k] / piv
      if (f === 0) continue
      Ar[k] = 0
      for (let c = k + 1; c < n; c++) Ar[c] -= f * Ak[c]
    }
  }
  if (ok) {
    const xPerm = useScratch ? _nvXPerm : new Float64Array(n)
    xPerm[last] = 1
    for (let r = last - 1; r >= 0; r--) {
      const Ar = A[r]
      let s = 0
      for (let c = r + 1; c < n; c++) s += Ar[c] * xPerm[c]
      xPerm[r] = -s / Ar[r]
    }
    const out = useScratch ? _nvOut : new Float64Array(n)
    let normSq = 0
    for (let i = 0; i < n; i++) {
      const v = xPerm[i]
      if (!Number.isFinite(v)) {
        ok = false
        break
      }
      out[colPerm[i]] = v
      normSq += v * v
    }
    if (ok && normSq > 0 && Number.isFinite(normSq)) {
      const inv = 1 / Math.sqrt(normSq)
      for (let i = 0; i < n; i++) out[i] *= inv
      return out
    }
  }

  const B = M.map((r, i) => r.map((v, j) => v - (i === j ? lambda : 0)))
  const BtB = Array.from({ length: n }, (_, i) => {
    const r = new Float64Array(n)
    for (let j = 0; j < n; j++) {
      let s = 0
      for (let k = 0; k < n; k++) s += B[k][i] * B[k][j]
      r[j] = s
    }
    return r
  })
  return jacobiEig(BtB).vectors[0]
}

// ── Zero-alloc scratch & degree-specialized polynomial helpers for fivePoint ──
const _fpA = new Float64Array(45) // 5×9 epipolar system
const _fpPerm = new Int32Array(9)
const _fpNs = [new Float64Array(9), new Float64Array(9), new Float64Array(9), new Float64Array(9)]
const _fpE = Array.from({ length: 9 }, () => new Float64Array(4)) // [x, y, z, 1]
const _fpEEt = Array.from({ length: 9 }, () => new Float64Array(10)) // [x2, xy, xz, y2, yz, z2, x, y, z, 1]
const _fpTr = new Float64Array(10)
const _fpTmpQ = new Float64Array(10)
const _fpEqs = Array.from({ length: 10 }, () => new Float64Array(20))
const _fpM = Array.from({ length: 10 }, () => new Float64Array(20))
const _fpAct = Array.from({ length: 10 }, () => new Float64Array(10))

// MONOMIALS index map for degree ≤ 2 (10 terms, matching MONOMIALS[10..19]):
// 0:x2, 1:xy, 2:xz, 3:y2, 4:yz, 5:z2, 6:x, 7:y, 8:z, 9:1
// Linear polynomial layout: [x, y, z, 1]
// out += s * (a * b) where a, b are length-4 linear, out is length-10 quadratic.
function mulLinLinAdd(a, b, s, out) {
  const a0 = a[0] * s, a1 = a[1] * s, a2 = a[2] * s, a3 = a[3] * s
  const b0 = b[0], b1 = b[1], b2 = b[2], b3 = b[3]
  out[0] += a0 * b0
  out[1] += a0 * b1 + a1 * b0
  out[2] += a0 * b2 + a2 * b0
  out[3] += a1 * b1
  out[4] += a1 * b2 + a2 * b1
  out[5] += a2 * b2
  out[6] += a0 * b3 + a3 * b0
  out[7] += a1 * b3 + a3 * b1
  out[8] += a2 * b3 + a3 * b2
  out[9] += a3 * b3
}

// out += s * (q * l) where q is length-10 quadratic, l is length-4 linear, out is length-20 cubic.
// Cubic indices match MONOMIALS[0..19]:
// 0:x3 1:x2y 2:x2z 3:xy2 4:xyz 5:xz2 6:y3 7:y2z 8:yz2 9:z3
// 10:x2 11:xy 12:xz 13:y2 14:yz 15:z2 16:x 17:y 18:z 19:1
function mulQuadLinAdd(q, l, s, out) {
  const q0 = q[0], q1 = q[1], q2 = q[2], q3 = q[3], q4 = q[4]
  const q5 = q[5], q6 = q[6], q7 = q[7], q8 = q[8], q9 = q[9]
  const lx = l[0] * s, ly = l[1] * s, lz = l[2] * s, l1 = l[3] * s
  out[0] += q0 * lx
  out[1] += q0 * ly + q1 * lx
  out[2] += q0 * lz + q2 * lx
  out[3] += q1 * ly + q3 * lx
  out[4] += q1 * lz + q2 * ly + q4 * lx
  out[5] += q2 * lz + q5 * lx
  out[6] += q3 * ly
  out[7] += q3 * lz + q4 * ly
  out[8] += q4 * lz + q5 * ly
  out[9] += q5 * lz
  out[10] += q0 * l1 + q6 * lx
  out[11] += q1 * l1 + q6 * ly + q7 * lx
  out[12] += q2 * l1 + q6 * lz + q8 * lx
  out[13] += q3 * l1 + q7 * ly
  out[14] += q4 * l1 + q7 * lz + q8 * ly
  out[15] += q5 * l1 + q8 * lz
  out[16] += q6 * l1 + q9 * lx
  out[17] += q7 * l1 + q9 * ly
  out[18] += q8 * l1 + q9 * lz
  out[19] += q9 * l1
}

// Direct 5×9 nullspace via full-pivoting Gauss-Jordan + Modified Gram-Schmidt (~350 flops
// vs ~58,000 flops for AtA + 60-sweep Jacobi). Returns null on near-singular 5-point configs.
function nullSpace5x9Fast(x1, x2) {
  const A = _fpA
  for (let k = 0; k < 5; k++) {
    const u1 = x1[k][0], v1 = x1[k][1]
    const u2 = x2[k][0], v2 = x2[k][1]
    const o = k * 9
    A[o] = u2 * u1
    A[o + 1] = u2 * v1
    A[o + 2] = u2
    A[o + 3] = v2 * u1
    A[o + 4] = v2 * v1
    A[o + 5] = v2
    A[o + 6] = u1
    A[o + 7] = v1
    A[o + 8] = 1
  }
  const perm = _fpPerm
  for (let j = 0; j < 9; j++) perm[j] = j

  for (let k = 0; k < 5; k++) {
    let pr = k, pc = k, maxAbs = 0
    for (let r = k; r < 5; r++) {
      const ro = r * 9
      for (let c = k; c < 9; c++) {
        const v = Math.abs(A[ro + c])
        if (v > maxAbs) {
          maxAbs = v
          pr = r
          pc = c
        }
      }
    }
    if (!(maxAbs > 1e-12) || !Number.isFinite(maxAbs)) return null
    if (pr !== k) {
      const ko = k * 9, po = pr * 9
      for (let c = k; c < 9; c++) {
        const t = A[ko + c]
        A[ko + c] = A[po + c]
        A[po + c] = t
      }
    }
    if (pc !== k) {
      for (let r = 0; r < 5; r++) {
        const ro = r * 9
        const t = A[ro + k]
        A[ro + k] = A[ro + pc]
        A[ro + pc] = t
      }
      const tp = perm[k]
      perm[k] = perm[pc]
      perm[pc] = tp
    }
    const ko = k * 9
    const invPiv = 1 / A[ko + k]
    A[ko + k] = 1
    for (let c = k + 1; c < 9; c++) A[ko + c] *= invPiv
    for (let r = 0; r < 5; r++) {
      if (r === k) continue
      const ro = r * 9
      const f = A[ro + k]
      if (f === 0) continue
      A[ro + k] = 0
      for (let c = k + 1; c < 9; c++) A[ro + c] -= f * A[ko + c]
    }
  }

  // Extract [-B; I_4] unpermuted and orthonormalize via Modified Gram-Schmidt.
  for (let b = 0; b < 4; b++) {
    const v = _fpNs[b]
    v.fill(0)
    v[perm[5 + b]] = 1
    for (let r = 0; r < 5; r++) v[perm[r]] = -A[r * 9 + 5 + b]
    for (let prev = 0; prev < b; prev++) {
      const u = _fpNs[prev]
      let dot = 0
      for (let i = 0; i < 9; i++) dot += u[i] * v[i]
      for (let i = 0; i < 9; i++) v[i] -= dot * u[i]
    }
    let n2 = 0
    for (let i = 0; i < 9; i++) n2 += v[i] * v[i]
    if (!(n2 > 1e-24) || !Number.isFinite(n2)) return null
    const inv = 1 / Math.sqrt(n2)
    for (let i = 0; i < 9; i++) v[i] *= inv
  }
  return _fpNs
}

/**
 * Essential matrices consistent with five normalised correspondences.
 * x1, x2: arrays of [x, y] (≥ 5; exactly the first five are used).
 * Returns up to 10 row-major 9-arrays (real solutions only).
 */
export function fivePoint(x1, x2) {
  let ns = nullSpace5x9Fast(x1, x2)
  if (!ns) {
    const A = []
    for (let k = 0; k < 5; k++) {
      const [u1, v1] = x1[k],
        [u2, v2] = x2[k]
      A.push([u2 * u1, u2 * v1, u2, v2 * u1, v2 * v1, v2, u1, v1, 1])
    }
    const AtA = Array.from({ length: 9 }, (_, i) =>
      Array.from({ length: 9 }, (_, j) => {
        let s = 0
        for (let k = 0; k < 5; k++) s += A[k][i] * A[k][j]
        return s
      }),
    )
    ns = jacobiEig(AtA).vectors.slice(0, 4) // X, Y, Z, W
  }

  // E entries as length-4 linear polynomials [x, y, z, 1].
  const ns0 = ns[0], ns1 = ns[1], ns2 = ns[2], ns3 = ns[3]
  const E = _fpE
  for (let i = 0; i < 9; i++) {
    const p = E[i]
    p[0] = ns0[i]
    p[1] = ns1[i]
    p[2] = ns2[i]
    p[3] = ns3[i]
  }

  const eqs = _fpEqs
  const det = eqs[0]
  det.fill(0)
  // det(E) = E00*(E11*E22 - E12*E21) - E01*(E10*E22 - E12*E20) + E02*(E10*E21 - E11*E20)
  const tmpQ = _fpTmpQ
  tmpQ.fill(0)
  mulLinLinAdd(E[4], E[8], 1, tmpQ)
  mulLinLinAdd(E[5], E[7], -1, tmpQ)
  mulQuadLinAdd(tmpQ, E[0], 1, det)

  tmpQ.fill(0)
  mulLinLinAdd(E[3], E[8], 1, tmpQ)
  mulLinLinAdd(E[5], E[6], -1, tmpQ)
  mulQuadLinAdd(tmpQ, E[1], -1, det)

  tmpQ.fill(0)
  mulLinLinAdd(E[3], E[7], 1, tmpQ)
  mulLinLinAdd(E[4], E[6], -1, tmpQ)
  mulQuadLinAdd(tmpQ, E[2], 1, det)

  // EEt[r*3+c] = sum_k E[r*3+k] * E[c*3+k] (symmetric).
  const EEt = _fpEEt
  for (let r = 0; r < 3; r++) {
    for (let c = r; c < 3; c++) {
      const q = EEt[r * 3 + c]
      q.fill(0)
      mulLinLinAdd(E[r * 3], E[c * 3], 1, q)
      mulLinLinAdd(E[r * 3 + 1], E[c * 3 + 1], 1, q)
      mulLinLinAdd(E[r * 3 + 2], E[c * 3 + 2], 1, q)
      if (c !== r) EEt[c * 3 + r].set(q)
    }
  }
  const tr = _fpTr
  for (let i = 0; i < 10; i++) tr[i] = EEt[0][i] + EEt[4][i] + EEt[8][i]

  // 2 E Eᵀ E − tr(E Eᵀ) E = 0.
  let eqIdx = 1
  for (let r = 0; r < 3; r++) {
    const r3 = r * 3
    for (let c = 0; c < 3; c++) {
      const eq = eqs[eqIdx++]
      eq.fill(0)
      mulQuadLinAdd(EEt[r3], E[c], 2, eq)
      mulQuadLinAdd(EEt[r3 + 1], E[3 + c], 2, eq)
      mulQuadLinAdd(EEt[r3 + 2], E[6 + c], 2, eq)
      mulQuadLinAdd(tr, E[r3 + c], -1, eq)
    }
  }

  // Gauss–Jordan on the 10×20 system: each cubic monomial in terms of the basis.
  const M = _fpM
  for (let i = 0; i < 10; i++) M[i].set(eqs[i])
  for (let col = 0; col < 10; col++) {
    let piv = col
    let best = Math.abs(M[col][col])
    for (let r = col + 1; r < 10; r++) {
      const v = Math.abs(M[r][col])
      if (v > best) {
        best = v
        piv = r
      }
    }
    if (best < 1e-14) return []
    if (piv !== col) {
      const tmp = M[col]
      M[col] = M[piv]
      M[piv] = tmp
    }
    const mc = M[col]
    const invD = 1 / mc[col]
    for (let j = col; j < 20; j++) mc[j] *= invD
    for (let r = 0; r < 10; r++) {
      if (r === col) continue
      const mr = M[r]
      const f = mr[col]
      if (f === 0) continue
      for (let j = col; j < 20; j++) mr[j] -= f * mc[j]
    }
  }

  // Action matrix of multiplication by x on the basis (row i: x·b_i in the basis).
  const act = _fpAct
  for (let i = 0; i < 10; i++) {
    const row = act[i]
    row.fill(0)
    const [a, b, c] = BASIS[i]
    const k = MONO_INDEX.get(monoKey(a + 1, b, c))
    if (k >= 10) {
      row[k - 10] = 1
    } else {
      const mk = M[k]
      for (let j = 0; j < 10; j++) row[j] = -mk[10 + j]
    }
  }

  const out = []
  let lambdas
  try {
    lambdas = realEigenvalues(act)
  } catch {
    return []
  }
  // Basis indices for x, y, z, 1 are fixed: MONOMIALS[16..19] -> 6, 7, 8, 9.
  for (let li = 0; li < lambdas.length; li++) {
    const v = nullVector(act, lambdas[li])
    if (Math.abs(v[9]) < 1e-12) continue
    const inv1 = 1 / v[9]
    const [x, y, z] = polishRoot(eqs, v[6] * inv1, v[7] * inv1, v[8] * inv1)
    const e = new Array(9)
    let n2 = 0
    for (let i = 0; i < 9; i++) {
      const val = x * ns0[i] + y * ns1[i] + z * ns2[i] + ns3[i]
      e[i] = val
      n2 += val * val
    }
    const nrm = Math.sqrt(n2)
    if (!(nrm > 0) || !Number.isFinite(nrm)) continue
    const invN = 1 / nrm
    for (let i = 0; i < 9; i++) e[i] *= invN
    out.push(e)
  }
  return out
}

/** Squared Sampson distance of one normalised correspondence to E. */
export function sampsonSq(E, p1, p2) {
  const x1 = p1[0],
    y1 = p1[1],
    x2 = p2[0],
    y2 = p2[1]
  const e0 = E[0],
    e1 = E[1],
    e2 = E[2],
    e3 = E[3],
    e4 = E[4],
    e5 = E[5],
    e6 = E[6],
    e7 = E[7],
    e8 = E[8]
  const ex0 = e0 * x1 + e1 * y1 + e2
  const ex1 = e3 * x1 + e4 * y1 + e5
  const ex2 = e6 * x1 + e7 * y1 + e8
  const etx0 = e0 * x2 + e3 * y2 + e6
  const etx1 = e1 * x2 + e4 * y2 + e7
  const r = x2 * ex0 + y2 * ex1 + ex2
  const d = ex0 * ex0 + ex1 * ex1 + etx0 * etx0 + etx1 * etx1
  return d > 0 ? (r * r) / d : Infinity
}

function sampsonSqFlat(E, x1, y1, x2, y2) {
  const e0 = E[0],
    e1 = E[1],
    e2 = E[2],
    e3 = E[3],
    e4 = E[4],
    e5 = E[5],
    e6 = E[6],
    e7 = E[7],
    e8 = E[8]
  const ex0 = e0 * x1 + e1 * y1 + e2
  const ex1 = e3 * x1 + e4 * y1 + e5
  const ex2 = e6 * x1 + e7 * y1 + e8
  const etx0 = e0 * x2 + e3 * y2 + e6
  const etx1 = e1 * x2 + e4 * y2 + e7
  const r = x2 * ex0 + y2 * ex1 + ex2
  const d = ex0 * ex0 + ex1 * ex1 + etx0 * etx0 + etx1 * etx1
  return d > 0 ? (r * r) / d : Infinity
}

/**
 * RANSAC over the five-point solver. x1, x2: normalised [x, y] correspondences.
 * `thresh`: Sampson inlier threshold in normalised units (pixels / focal).
 * Deterministic (LCG seeded by the input size) so runs reproduce.
 * Returns { E, inliers (Uint8Array), count, alternatives } or null.
 *
 * `alternatives`: the distinct models (up to sign) that scored within `altFrac` of the
 * best, best first. Over a plane the calibrated problem has TWO exact solutions (the
 * "twin": camera moving along the plane normal instead of across it), and their
 * inlier counts differ by noise — which one RANSAC returns is a coin flip. Casa Grande
 * 1978: one seed took the twin, the whole block registered onto it at 0.75 px, and
 * no similarity could fit the GCPs (9 km). The caller disambiguates (initPair.js);
 * `minIters` keeps the adaptive stop from ending before both twins were sampled.
 */
export function ransacEssential(
  x1,
  x2,
  { thresh = 1e-3, maxIters = 400, minIters = 64, confidence = 0.999, altFrac = 0.9, maxAlternatives = 4 } = {},
) {
  const n = Math.min(x1.length, x2.length)
  if (n < 5) return null
  const t2 = thresh * thresh
  const fx1 = new Float64Array(n)
  const fy1 = new Float64Array(n)
  const fx2 = new Float64Array(n)
  const fy2 = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    fx1[i] = x1[i][0]
    fy1[i] = x1[i][1]
    fx2[i] = x2[i][0]
    fy2[i] = x2[i][1]
  }
  let seed = (0x2545f491 ^ n) >>> 0
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 2 ** 32
  }
  let bestCount = 0,
    iters = maxIters
  const top = [] // { E, count }, distinct up to sign, best first
  const same = (a, b) => Math.abs(a.reduce((acc, v, i) => acc + v * b[i], 0)) > 0.999
  const note = (E, c) => {
    const j = top.findIndex((t) => same(t.E, E))
    if (j >= 0) {
      if (c > top[j].count) top[j] = { E, count: c }
    } else top.push({ E, count: c })
    top.sort((a, b) => b.count - a.count)
    if (top.length > maxAlternatives * 2) top.length = maxAlternatives * 2
  }
  const idx = new Int32Array(5)
  const s1 = new Array(5),
    s2 = new Array(5)
  for (let it = 0; it < iters; it++) {
    let filled = 0
    while (filled < 5) {
      const k = Math.floor(rnd() * n)
      let dup = false
      for (let j = 0; j < filled; j++) {
        if (idx[j] === k) {
          dup = true
          break
        }
      }
      if (!dup) {
        idx[filled] = k
        s1[filled] = x1[k]
        s2[filled] = x2[k]
        filled++
      }
    }
    for (const E of fivePoint(s1, s2)) {
      let c = 0
      for (let i = 0; i < n; i++) if (sampsonSqFlat(E, fx1[i], fy1[i], fx2[i], fy2[i]) <= t2) c++
      if (c >= altFrac * bestCount) note(E, c)
      if (c > bestCount) {
        bestCount = c
        const w = c / n
        const need = Math.log(1 - confidence) / Math.log(Math.max(1e-12, 1 - w ** 5))
        // Never stop before minIters: at a 97 % inlier ratio the adaptive bound is ~3
        // samples, and the planar twin's partner may not be among their roots (Casa
        // Grande pair 48–49: only the twin was found, 74° off the true baseline).
        iters = Math.min(maxIters, Math.max(it + 1, minIters, Math.ceil(need)))
      }
    }
  }
  if (!top.length) return null
  const best = top[0].E
  const inliers = new Uint8Array(n)
  for (let i = 0; i < n; i++) inliers[i] = sampsonSqFlat(best, fx1[i], fy1[i], fx2[i], fy2[i]) <= t2 ? 1 : 0
  const alternatives = top.filter((t) => t.count >= altFrac * bestCount).slice(0, maxAlternatives)
  return { E: best, inliers, count: bestCount, alternatives }
}
