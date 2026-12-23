/-!
# Algebraic Foundations for `colmap-webview`

Pure Lean 4.37.1 (zero external dependencies) formalizations of:
1. EXIF D₄ dihedral group (matching `src/vfs/exifBake.ts` exactly).
2. 3DGS subtraction-free Lagrange identity, regularized covariance & mip-filter
   positivity, Cholesky factorization, and `inverseSqrt` lowering equivalence.
3. Sim(3) scale-rotation pinhole projection & cheirality invariance.
-/

namespace ColmapWebview.Algebra

/-! ## Small core `Rat` helpers (no Mathlib) -/

theorem rat_mul_self_nonneg (x : Rat) : 0 ≤ x * x := by
  by_cases h : 0 ≤ x
  · exact Rat.mul_nonneg h h
  · have hn : 0 ≤ -x := by grind
    have := Rat.mul_nonneg hn hn
    grind

theorem rat_mul_self_pos_of_ne_zero {x : Rat} (hx : x ≠ 0) : 0 < x * x := by
  by_cases h : 0 < x
  · exact Rat.mul_pos h h
  · have hn : 0 < -x := by grind
    have := Rat.mul_pos hn hn
    grind

theorem rat_lt_of_le_of_lt {a b c : Rat} (hab : a ≤ b) (hbc : b < c) : a < c := by
  grind

theorem rat_mul_inv_rev (a b : Rat) (ha : a ≠ 0) (hb : b ≠ 0) :
    (a * b)⁻¹ = b⁻¹ * a⁻¹ := by
  have hab : a * b ≠ 0 := fun h => by
    cases Rat.mul_eq_zero.mp h with
    | inl h1 => exact ha h1
    | inr h2 => exact hb h2
  have h1 : (a * b) * (b⁻¹ * a⁻¹) = 1 := by
    calc (a * b) * (b⁻¹ * a⁻¹)
        = a * (b * b⁻¹) * a⁻¹ := by grind
      _ = a * 1 * a⁻¹ := by rw [Rat.mul_inv_cancel b hb]
      _ = a * a⁻¹ := by grind
      _ = 1 := Rat.mul_inv_cancel a ha
  calc (a * b)⁻¹
      = (a * b)⁻¹ * 1 := by grind
    _ = (a * b)⁻¹ * ((a * b) * (b⁻¹ * a⁻¹)) := by rw [h1]
    _ = ((a * b)⁻¹ * (a * b)) * (b⁻¹ * a⁻¹) := by grind
    _ = 1 * (b⁻¹ * a⁻¹) := by rw [Rat.inv_mul_cancel (a * b) hab]
    _ = b⁻¹ * a⁻¹ := by grind

theorem rat_mul_le_mul_of_nonneg_right {a b c : Rat} (hab : a ≤ b) (hc : 0 ≤ c) :
    a * c ≤ b * c := by
  have h : 0 ≤ (b - a) * c := Rat.mul_nonneg (by grind) hc
  grind

theorem rat_mul_le_mul_of_nonneg_left {a b c : Rat} (hab : a ≤ b) (hc : 0 ≤ c) :
    c * a ≤ c * b := by
  have h : 0 ≤ c * (b - a) := Rat.mul_nonneg hc (by grind)
  grind

/-! ## 1. EXIF D₄ Dihedral Group (`src/vfs/exifBake.ts`) -/

inductive ExifOrient where
  | o1 | o2 | o3 | o4 | o5 | o6 | o7 | o8
  deriving DecidableEq, Repr

namespace ExifOrient

/-- Whether the orientation swaps width and height (tags 5..8). -/
def swapsDims : ExifOrient → Bool
  | o1 | o2 | o3 | o4 => false
  | o5 | o6 | o7 | o8 => true

/-- Exact dimension transform matching `orientedDimensions` in `src/vfs/exifBake.ts`. -/
def applyDims (o : ExifOrient) (w h : Int) : Int × Int :=
  if o.swapsDims then (h, w) else (w, h)

/-- Exact 2D affine pixel transform matching `applyExifOrientationTransform`
    in `src/vfs/exifBake.ts` (canvas `transform(a,b,c,d,e,f)` sends `(x,y)` to
    `(a*x + c*y + e, b*x + d*y + f)`). -/
def applyPoint (o : ExifOrient) (w h : Int) (p : Int × Int) : Int × Int :=
  let (x, y) := p
  match o with
  | o1 => (x, y)
  | o2 => (w - x, y)
  | o3 => (w - x, h - y)
  | o4 => (x, h - y)
  | o5 => (y, x)
  | o6 => (h - y, x)
  | o7 => (h - y, w - x)
  | o8 => (y, w - x)

/-- Linear 2x2 part `(a, c, b, d)` of the affine transform for determinant checks. -/
def linearMatrix : ExifOrient → (Int × Int × Int × Int)
  | o1 => (1, 0, 0, 1)
  | o2 => (-1, 0, 0, 1)
  | o3 => (-1, 0, 0, -1)
  | o4 => (1, 0, 0, -1)
  | o5 => (0, 1, 1, 0)
  | o6 => (0, -1, 1, 0)
  | o7 => (0, -1, -1, 0)
  | o8 => (0, 1, -1, 0)

def det (o : ExifOrient) : Int :=
  let (a, c, b, d) := o.linearMatrix
  a * d - c * b

/-- Group composition `comp g₂ g₁` applies `g₁` first, then `g₂`. -/
def comp : ExifOrient → ExifOrient → ExifOrient
  | o1, g => g
  | g, o1 => g
  -- Row o2: (w - x, y)
  | o2, o2 => o1 | o2, o3 => o4 | o2, o4 => o3
  | o2, o5 => o6 | o2, o6 => o5 | o2, o7 => o8 | o2, o8 => o7
  -- Row o3: (w - x, h - y)
  | o3, o2 => o4 | o3, o3 => o1 | o3, o4 => o2
  | o3, o5 => o7 | o3, o6 => o8 | o3, o7 => o5 | o3, o8 => o6
  -- Row o4: (x, h - y)
  | o4, o2 => o3 | o4, o3 => o2 | o4, o4 => o1
  | o4, o5 => o8 | o4, o6 => o7 | o4, o7 => o6 | o4, o8 => o5
  -- Row o5: (y, x)
  | o5, o2 => o8 | o5, o3 => o7 | o5, o4 => o6
  | o5, o5 => o1 | o5, o6 => o4 | o5, o7 => o3 | o5, o8 => o2
  -- Row o6: (h - y, x)
  | o6, o2 => o7 | o6, o3 => o8 | o6, o4 => o5
  | o6, o5 => o2 | o6, o6 => o3 | o6, o7 => o4 | o6, o8 => o1
  -- Row o7: (h - y, w - x)
  | o7, o2 => o6 | o7, o3 => o5 | o7, o4 => o8
  | o7, o5 => o3 | o7, o6 => o2 | o7, o7 => o1 | o7, o8 => o4
  -- Row o8: (y, w - x)
  | o8, o2 => o5 | o8, o3 => o6 | o8, o4 => o7
  | o8, o5 => o4 | o8, o6 => o1 | o8, o7 => o2 | o8, o8 => o3

/-- Exact inverse table: `o6⁻¹ = o8`, `o8⁻¹ = o6`, all others self-inverse. -/
def inv : ExifOrient → ExifOrient
  | o1 => o1
  | o2 => o2
  | o3 => o3
  | o4 => o4
  | o5 => o5
  | o6 => o8
  | o7 => o7
  | o8 => o6

theorem comp_o1_left (g : ExifOrient) : comp o1 g = g := by
  cases g <;> rfl

theorem comp_o1_right (g : ExifOrient) : comp g o1 = g := by
  cases g <;> rfl

theorem comp_assoc (a b c : ExifOrient) :
    comp (comp a b) c = comp a (comp b c) := by
  cases a <;> cases b <;> cases c <;> rfl

theorem comp_inv_left (g : ExifOrient) : comp g.inv g = o1 := by
  cases g <;> rfl

theorem comp_inv_right (g : ExifOrient) : comp g g.inv = o1 := by
  cases g <;> rfl

theorem inv_involutive (g : ExifOrient) : g.inv.inv = g := by
  cases g <;> rfl

theorem inv_o6 : inv o6 = o8 := rfl
theorem inv_o8 : inv o8 = o6 := rfl

theorem inv_self_of_ne_6_8 (g : ExifOrient) (h6 : g ≠ o6) (h8 : g ≠ o8) :
    g.inv = g := by
  cases g <;> first | rfl | exact absurd rfl h6 | exact absurd rfl h8

theorem det_is_unit (g : ExifOrient) : g.det = 1 ∨ g.det = -1 := by
  cases g <;> decide

theorem swapsDims_comp (g2 g1 : ExifOrient) :
    (comp g2 g1).swapsDims = xor g2.swapsDims g1.swapsDims := by
  cases g2 <;> cases g1 <;> rfl

theorem applyDims_homomorphism (g2 g1 : ExifOrient) (w h : Int) :
    let (w', h') := g1.applyDims w h
    g2.applyDims w' h' = (comp g2 g1).applyDims w h := by
  cases g2 <;> cases g1 <;> simp [applyDims, swapsDims, comp]

/-- Pixel-coordinate group homomorphism matching `src/vfs/exifBake.ts` exactly. -/
theorem applyPoint_homomorphism (g2 g1 : ExifOrient) (w h x y : Int) :
    let (w', h') := g1.applyDims w h
    g2.applyPoint w' h' (g1.applyPoint w h (x, y)) =
      (comp g2 g1).applyPoint w h (x, y) := by
  cases g2 <;> cases g1 <;> simp [applyDims, swapsDims, applyPoint, comp] <;> omega

theorem applyPoint_inv_left (o : ExifOrient) (w h x y : Int) :
    let (w', h') := o.applyDims w h
    o.inv.applyPoint w' h' (o.applyPoint w h (x, y)) = (x, y) := by
  cases o <;> simp [applyDims, swapsDims, applyPoint, inv] <;> omega

theorem applyPoint_inv_right (o : ExifOrient) (w h x y : Int) :
    let (w', h') := o.inv.applyDims w h
    o.applyPoint w' h' (o.inv.applyPoint w h (x, y)) = (x, y) := by
  cases o <;> simp [applyDims, swapsDims, applyPoint, inv] <;> omega

/-- Applying an orientation preserves the bounding box `[0, w] × [0, h]`
    into `[0, w'] × [0, h']`. -/
theorem applyPoint_in_bounds (o : ExifOrient) (w h x y : Int)
    (hx0 : 0 ≤ x) (hxw : x ≤ w) (hy0 : 0 ≤ y) (hyh : y ≤ h) :
    let (w', h') := o.applyDims w h
    let (x', y') := o.applyPoint w h (x, y)
    0 ≤ x' ∧ x' ≤ w' ∧ 0 ≤ y' ∧ y' ≤ h' := by
  cases o <;> simp [applyDims, swapsDims, applyPoint] <;> omega

end ExifOrient

/-! ## 2. 3DGS Subtraction-Free Lagrange Identity & Cholesky Positivity -/

private theorem sq_nonneg_int (x : Int) : 0 ≤ x * x := by
  by_cases h : 0 ≤ x
  · exact Int.mul_nonneg h h
  · have hn : 0 ≤ -x := by omega
    have := Int.mul_nonneg hn hn
    simpa [Int.neg_mul, Int.mul_neg, Int.neg_neg] using this

/-- Lagrange identity in ℝ³ over `Int`:
    `‖u × v‖² = ‖u‖²‖v‖² - (u · v)²` for `u = (a, c, e)`, `v = (b, d, f)`. -/
theorem lagrange_identity_3d_int (a b c d e f : Int) :
    (a * d - b * c) * (a * d - b * c)
      + (a * f - b * e) * (a * f - b * e)
      + (c * f - d * e) * (c * f - d * e)
    = (a * a + c * c + e * e) * (b * b + d * d + f * f)
      - (a * b + c * d + e * f) * (a * b + c * d + e * f) := by
  grind

/-- Subtraction-free non-negativity of the 2D covariance determinant (Cauchy-Schwarz). -/
theorem lagrange_nonneg_int (a b c d e f : Int) :
    0 ≤ (a * a + c * c + e * e) * (b * b + d * d + f * f)
      - (a * b + c * d + e * f) * (a * b + c * d + e * f) := by
  rw [← lagrange_identity_3d_int]
  have h1 := sq_nonneg_int (a * d - b * c)
  have h2 := sq_nonneg_int (a * f - b * e)
  have h3 := sq_nonneg_int (c * f - d * e)
  omega

/-- Lagrange identity over `Rat` (exact match to `projection.wgsl`'s `cross(u, v)`). -/
theorem lagrange_identity_3d_rat (u0 u1 u2 v0 v1 v2 : Rat) :
    (u1 * v2 - u2 * v1) * (u1 * v2 - u2 * v1)
      + (u2 * v0 - u0 * v2) * (u2 * v0 - u0 * v2)
      + (u0 * v1 - u1 * v0) * (u0 * v1 - u1 * v0)
    = (u0 * u0 + u1 * u1 + u2 * u2) * (v0 * v0 + v1 * v1 + v2 * v2)
      - (u0 * v0 + u1 * v1 + u2 * v2) * (u0 * v0 + u1 * v1 + u2 * v2) := by
  grind

/-- Regularized 2D covariance determinant expansion:
    `det(Σ + λI) = det(Σ) + λ * tr(Σ) + λ²`. -/
theorem regularized_det_expansion (a b c lam : Rat) :
    (a + lam) * (c + lam) - b * b
    = (a * c - b * b) + lam * (a + c) + lam * lam := by
  grind

/-- Regularized 2D covariance determinant is strictly positive for any PSD `Σ` and `λ > 0`. -/
theorem regularized_det_pos (a b c lam : Rat)
    (ha : 0 ≤ a) (hc : 0 ≤ c) (hdet : 0 ≤ a * c - b * b) (hlam : 0 < lam) :
    0 < (a + lam) * (c + lam) - b * b := by
  rw [regularized_det_expansion]
  have hlam2 : 0 < lam * lam := Rat.mul_pos hlam hlam
  have htr : 0 ≤ lam * (a + c) := Rat.mul_nonneg (Rat.le_of_lt hlam) (by grind)
  grind

/-- 3DGS mip-filter identity: adding `s² I` with `s ≠ 0` strictly increases `det(Σ)`. -/
theorem mip_filter_det_gt (a b c s : Rat)
    (ha : 0 ≤ a) (hc : 0 ≤ c) (hs : s ≠ 0) :
    a * c - b * b < (a + s * s) * (c + s * s) - b * b := by
  rw [regularized_det_expansion]
  have hs2 : 0 < s * s := rat_mul_self_pos_of_ne_zero hs
  have hs4 : 0 < (s * s) * (s * s) := Rat.mul_pos hs2 hs2
  have htr : 0 ≤ (s * s) * (a + c) := Rat.mul_nonneg (Rat.le_of_lt hs2) (by grind)
  grind

/-- 3DGS mip-filter opacity compensation squared ratio lies in `[0, 1]`. -/
theorem mip_filter_ratio_bounds (a b c s : Rat)
    (ha : 0 ≤ a) (hc : 0 ≤ c) (hdet : 0 ≤ a * c - b * b) (hs : s ≠ 0) :
    let det0 := a * c - b * b
    let detM := (a + s * s) * (c + s * s) - b * b
    0 ≤ det0 / detM ∧ det0 / detM ≤ 1 := by
  intro det0 detM
  have hgt : det0 < detM := mip_filter_det_gt a b c s ha hc hs
  have hpos : 0 < detM := rat_lt_of_le_of_lt hdet hgt
  have hinv_pos : 0 < detM⁻¹ := Rat.inv_pos.mpr hpos
  constructor
  · rw [Rat.div_def]
    exact Rat.mul_nonneg hdet (Rat.le_of_lt hinv_pos)
  · rw [Rat.div_def]
    have hmul : det0 * detM⁻¹ ≤ detM * detM⁻¹ :=
      rat_mul_le_mul_of_nonneg_right (Rat.le_of_lt hgt) (Rat.le_of_lt hinv_pos)
    have hne : detM ≠ 0 := Rat.ne_of_gt hpos
    rw [Rat.mul_inv_cancel detM hne] at hmul
    exact hmul

/-- 2×2 lower-triangular Cholesky reconstruction `L * L^T = [[a, b], [b, c]]`. -/
theorem cholesky_2x2_reconstruction (a b c l00 l10 l11 : Rat)
    (h00 : l00 * l00 = a)
    (h10 : l00 * l10 = b)
    (h11 : l10 * l10 + l11 * l11 = c) :
    (l00 * l00 = a) ∧
    (l00 * l10 = b) ∧
    (l10 * l00 = b) ∧
    (l10 * l10 + l11 * l11 = c) := by
  refine ⟨h00, h10, ?_, h11⟩
  grind

/-- Exact inverse-covariance Cholesky factor used in `projection.wgsl`:
    For `Σ = [[covX, covY], [covY, covZ]]` with `covZ > 0`, `det = covX*covZ - covY² > 0`,
    and `l00 = covZ * invSqrtZ * invSqrtDet`, `l10 = -covY * invSqrtZ * invSqrtDet`,
    `l11 = invSqrtZ`, we have `L * L^T = Σ⁻¹`. -/
theorem wgsl_conic_cholesky_inverse (covX covY covZ invSqrtZ invSqrtDet : Rat)
    (hZ : invSqrtZ * invSqrtZ * covZ = 1)
    (hDet : invSqrtDet * invSqrtDet * (covX * covZ - covY * covY) = 1) :
    let det := covX * covZ - covY * covY
    let l00 := (covZ * invSqrtZ) * invSqrtDet
    let l10 := (-covY * invSqrtZ) * invSqrtDet
    let l11 := invSqrtZ
    l00 * l00 * det = covZ ∧
    l00 * l10 * det = -covY ∧
    (l10 * l10 + l11 * l11) * det = covX := by
  intro det l00 l10 l11
  refine ⟨?_, ?_, ?_⟩
  · have : l00 * l00 * det = covZ * (invSqrtZ * invSqrtZ * covZ) * (invSqrtDet * invSqrtDet * det) := by
      simp only [l00]; grind
    rw [this, hZ, hDet]; grind
  · have : l00 * l10 * det = (-covY) * (invSqrtZ * invSqrtZ * covZ) * (invSqrtDet * invSqrtDet * det) := by
      simp only [l00, l10]; grind
    rw [this, hZ, hDet]; grind
  · have : (l10 * l10 + l11 * l11) * det
        = (covY * covY) * (invSqrtZ * invSqrtZ) * (invSqrtDet * invSqrtDet * det)
          + (invSqrtZ * invSqrtZ) * det := by
      simp only [l10, l11]; grind
    rw [this, hDet]
    have hsum : (covY * covY) * (invSqrtZ * invSqrtZ) * 1 + (invSqrtZ * invSqrtZ) * det
        = covX * (invSqrtZ * invSqrtZ * covZ) := by
      simp only [det]; grind
    rw [hsum, hZ]; grind

/-- `inverseSqrt` lowering equivalence: normalization produces unit norm. -/
theorem inverseSqrt_unit_norm (s w invSigma : Rat)
    (h : invSigma * invSigma * (s * s + w * w) = 1) :
    (s * invSigma) * (s * invSigma) + (w * invSigma) * (w * invSigma) = 1 := by
  have : (s * invSigma) * (s * invSigma) + (w * invSigma) * (w * invSigma)
      = invSigma * invSigma * (s * s + w * w) := by grind
  rw [this, h]

/-- `inverseSqrt` lowering equivalence: `sigma = (s² + w²) * invSigma` satisfies `sigma² = s² + w²`. -/
theorem inverseSqrt_sqrt_recover (s w invSigma : Rat)
    (h : invSigma * invSigma * (s * s + w * w) = 1) :
    ((s * s + w * w) * invSigma) * ((s * s + w * w) * invSigma) = s * s + w * w := by
  have : ((s * s + w * w) * invSigma) * ((s * s + w * w) * invSigma)
      = (s * s + w * w) * (invSigma * invSigma * (s * s + w * w)) := by grind
  rw [this, h]; grind

/-! ## 3. Sim(3) Scale-Rotation Projection Invariance -/

structure Vec3 where
  x : Rat
  y : Rat
  z : Rat
  deriving Repr, DecidableEq

structure Mat3 where
  r00 : Rat
  r01 : Rat
  r02 : Rat
  r10 : Rat
  r11 : Rat
  r12 : Rat
  r20 : Rat
  r21 : Rat
  r22 : Rat
  deriving Repr, DecidableEq

namespace Vec3

def add (a b : Vec3) : Vec3 := ⟨a.x + b.x, a.y + b.y, a.z + b.z⟩
def sub (a b : Vec3) : Vec3 := ⟨a.x - b.x, a.y - b.y, a.z - b.z⟩
def scale (s : Rat) (a : Vec3) : Vec3 := ⟨s * a.x, s * a.y, s * a.z⟩

theorem ext_eq {a b : Vec3} (hx : a.x = b.x) (hy : a.y = b.y) (hz : a.z = b.z) : a = b := by
  cases a; cases b; simp_all

end Vec3

namespace Mat3

def id : Mat3 := ⟨1, 0, 0, 0, 1, 0, 0, 0, 1⟩

def transpose (m : Mat3) : Mat3 :=
  ⟨m.r00, m.r10, m.r20,
   m.r01, m.r11, m.r21,
   m.r02, m.r12, m.r22⟩

def mulVec (m : Mat3) (v : Vec3) : Vec3 :=
  ⟨m.r00 * v.x + m.r01 * v.y + m.r02 * v.z,
   m.r10 * v.x + m.r11 * v.y + m.r12 * v.z,
   m.r20 * v.x + m.r21 * v.y + m.r22 * v.z⟩

def mul (a b : Mat3) : Mat3 :=
  ⟨a.r00 * b.r00 + a.r01 * b.r10 + a.r02 * b.r20,
   a.r00 * b.r01 + a.r01 * b.r11 + a.r02 * b.r21,
   a.r00 * b.r02 + a.r01 * b.r12 + a.r02 * b.r22,
   a.r10 * b.r00 + a.r11 * b.r10 + a.r12 * b.r20,
   a.r10 * b.r01 + a.r11 * b.r11 + a.r12 * b.r21,
   a.r10 * b.r02 + a.r11 * b.r12 + a.r12 * b.r22,
   a.r20 * b.r00 + a.r21 * b.r10 + a.r22 * b.r20,
   a.r20 * b.r01 + a.r21 * b.r11 + a.r22 * b.r21,
   a.r20 * b.r02 + a.r21 * b.r12 + a.r22 * b.r22⟩

def IsOrthogonal (r : Mat3) : Prop := mul r r.transpose = id ∧ mul r.transpose r = id

theorem mul_id_right (m : Mat3) : mul m id = m := by
  cases m; simp [mul, id, Rat.add_zero, Rat.zero_add]

theorem mul_id_left (m : Mat3) : mul id m = m := by
  cases m; simp [mul, id, Rat.add_zero, Rat.zero_add]

theorem mul_assoc (a b c : Mat3) : mul (mul a b) c = mul a (mul b c) := by
  cases a; cases b; cases c
  simp only [mul, Mat3.mk.injEq]
  refine ⟨?_, ?_, ?_, ?_, ?_, ?_, ?_, ?_, ?_⟩ <;> grind

theorem mulVec_mul (a b : Mat3) (v : Vec3) : mulVec (mul a b) v = mulVec a (mulVec b v) := by
  cases a; cases b; cases v
  simp only [mul, mulVec, Vec3.mk.injEq]
  refine ⟨?_, ?_, ?_⟩ <;> grind

theorem mulVec_add (m : Mat3) (a b : Vec3) :
    mulVec m (Vec3.add a b) = Vec3.add (mulVec m a) (mulVec m b) := by
  cases m; cases a; cases b
  simp only [mulVec, Vec3.add, Vec3.mk.injEq]
  refine ⟨?_, ?_, ?_⟩ <;> grind

theorem mulVec_sub (m : Mat3) (a b : Vec3) :
    mulVec m (Vec3.sub a b) = Vec3.sub (mulVec m a) (mulVec m b) := by
  cases m; cases a; cases b
  simp only [mulVec, Vec3.sub, Vec3.mk.injEq]
  refine ⟨?_, ?_, ?_⟩ <;> grind

theorem mulVec_scale (m : Mat3) (s : Rat) (v : Vec3) :
    mulVec m (Vec3.scale s v) = Vec3.scale s (mulVec m v) := by
  cases m; cases v
  simp only [mulVec, Vec3.scale, Vec3.mk.injEq]
  refine ⟨?_, ?_, ?_⟩ <;> grind

theorem mulVec_id (v : Vec3) : mulVec id v = v := by
  cases v; simp [mulVec, id, Rat.add_zero, Rat.zero_add]

end Mat3

/-- World-to-camera transform `X_cam = R_c * X + t_c`. -/
def worldToCam (rc : Mat3) (tc x : Vec3) : Vec3 :=
  Vec3.add (Mat3.mulVec rc x) tc

/-- Under Sim(3) `(s, R, t)` sending `X' = s R X + t` and camera
    `(R_c, t_c) ↦ (R_c R^T, s t_c - R_c R^T t)`, the camera-frame point scales
    by `s`: `X'_cam = s * X_cam`. -/
theorem sim3_camera_frame_scales
    (s : Rat) (r rc : Mat3) (t tc x : Vec3)
    (hOrth : r.IsOrthogonal) :
    let x' := Vec3.add (Vec3.scale s (Mat3.mulVec r x)) t
    let rc' := Mat3.mul rc r.transpose
    let tc' := Vec3.sub (Vec3.scale s tc) (Mat3.mulVec rc' t)
    worldToCam rc' tc' x' = Vec3.scale s (worldToCam rc tc x) := by
  intro x' rc' tc'
  have hcancel : Mat3.mul rc' r = rc := by
    simp only [rc']
    rw [Mat3.mul_assoc, hOrth.2, Mat3.mul_id_right]
  simp only [worldToCam, x', tc']
  rw [Mat3.mulVec_add, Mat3.mulVec_scale, ← Mat3.mulVec_mul, hcancel]
  cases Mat3.mulVec rc x; cases Mat3.mulVec rc' t; cases tc
  simp only [Vec3.add, Vec3.sub, Vec3.scale, Vec3.mk.injEq]
  refine ⟨?_, ?_, ?_⟩ <;> grind

/-- Pinhole projection `(x/z, y/z)` is strictly invariant under Sim(3) for `s ≠ 0` and `z ≠ 0`. -/
theorem sim3_pinhole_invariant
    (s : Rat) (r rc : Mat3) (t tc x : Vec3)
    (hs : s ≠ 0) (hOrth : r.IsOrthogonal)
    (hz : (worldToCam rc tc x).z ≠ 0) :
    let x' := Vec3.add (Vec3.scale s (Mat3.mulVec r x)) t
    let rc' := Mat3.mul rc r.transpose
    let tc' := Vec3.sub (Vec3.scale s tc) (Mat3.mulVec rc' t)
    let p := worldToCam rc tc x
    let p' := worldToCam rc' tc' x'
    p'.x / p'.z = p.x / p.z ∧ p'.y / p'.z = p.y / p.z := by
  intro x' rc' tc' p p'
  have hp' : p' = Vec3.scale s p := sim3_camera_frame_scales s r rc t tc x hOrth
  rw [hp']
  simp only [Vec3.scale]
  constructor
  · rw [Rat.div_def, Rat.div_def, rat_mul_inv_rev s p.z hs hz]
    calc (s * p.x) * (p.z⁻¹ * s⁻¹)
        = p.x * p.z⁻¹ * (s * s⁻¹) := by grind
      _ = p.x * p.z⁻¹ * 1 := by rw [Rat.mul_inv_cancel s hs]
      _ = p.x * p.z⁻¹ := by grind
  · rw [Rat.div_def, Rat.div_def, rat_mul_inv_rev s p.z hs hz]
    calc (s * p.y) * (p.z⁻¹ * s⁻¹)
        = p.y * p.z⁻¹ * (s * s⁻¹) := by grind
      _ = p.y * p.z⁻¹ * 1 := by rw [Rat.mul_inv_cancel s hs]
      _ = p.y * p.z⁻¹ := by grind

/-- Cheirality (`z > 0`) is strictly preserved under Sim(3) for `s > 0`. -/
theorem sim3_cheirality_invariant
    (s : Rat) (r rc : Mat3) (t tc x : Vec3)
    (hs : 0 < s) (hOrth : r.IsOrthogonal) :
    let x' := Vec3.add (Vec3.scale s (Mat3.mulVec r x)) t
    let rc' := Mat3.mul rc r.transpose
    let tc' := Vec3.sub (Vec3.scale s tc) (Mat3.mulVec rc' t)
    (worldToCam rc' tc' x').z > 0 ↔ (worldToCam rc tc x).z > 0 := by
  intro x' rc' tc'
  have hp' := sim3_camera_frame_scales s r rc t tc x hOrth
  change (worldToCam rc' tc' x').z > 0 ↔ _
  rw [hp']
  simp only [Vec3.scale]
  constructor
  · intro h
    by_cases hz : (worldToCam rc tc x).z > 0
    · exact hz
    · have hneg : 0 ≤ -(worldToCam rc tc x).z := by grind
      have hprod : 0 ≤ s * (-(worldToCam rc tc x).z) :=
        Rat.mul_nonneg (Rat.le_of_lt hs) hneg
      grind
  · intro hz
    exact Rat.mul_pos hs hz

end ColmapWebview.Algebra
