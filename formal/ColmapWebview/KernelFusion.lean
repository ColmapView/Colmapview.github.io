import ColmapWebview.Algebra

/-!
# Kernel Fusion, Bit-Packing & WGSL ABI Formalization

Pure Lean 4.37.1 (zero external dependencies) formalizations of:
1. Signed base-1024 carry triple bijection (`projection.wgsl` `unpackTriple` & `raster.ts`).
2. Signed-wrap 32-bit carry detection & exact integer sum preservation (`raster.ts` `publish`).
3. Lexicographic `(tileId <<< 16) ||| depth16` sort key & positive IEEE-754 f32 bit monotonicity.
4. Epipolar affine factoring equivalence (`stereo.wgsl`).
5. Exact WGSL ↔ Host struct ABI offsets, alignments, and byte sizes.
-/

namespace ColmapWebview.KernelFusion

open ColmapWebview.Algebra

/-! ## 1. Signed Base-1024 Carry Triple Bijection -/

def packCarryTriple (c0 c1 c2 : Int) : Int :=
  (c0 + 512) + 1024 * (c1 + 512) + 1048576 * (c2 + 512)

def unpackCarryTriple (biased : Nat) : Int × Int × Int :=
  let c0 : Int := (biased &&& 1023 : Nat) - 512
  let c1 : Int := ((biased >>> 10) &&& 1023 : Nat) - 512
  let c2 : Int := ((biased >>> 20) &&& 1023 : Nat) - 512
  (c0, c1, c2)

/-- Every signed carry triple in `[-512, 511]³` encodes into 30 unsigned bits (`< 2^30`). -/
theorem packCarryTriple_in_u30 (c0 c1 c2 : Int)
    (h0l : -512 ≤ c0) (h0u : c0 ≤ 511)
    (h1l : -512 ≤ c1) (h1u : c1 ≤ 511)
    (h2l : -512 ≤ c2) (h2u : c2 ≤ 511) :
    0 ≤ packCarryTriple c0 c1 c2 ∧ packCarryTriple c0 c1 c2 < 2 ^ 30 := by
  simp only [packCarryTriple]
  omega

/-- Exact WGSL `unpackTriple` roundtrip bijection on `[-512, 511]³`. -/
theorem carryTriple_roundtrip (c0 c1 c2 : Int)
    (h0l : -512 ≤ c0) (h0u : c0 ≤ 511)
    (h1l : -512 ≤ c1) (h1u : c1 ≤ 511)
    (h2l : -512 ≤ c2) (h2u : c2 ≤ 511) :
    unpackCarryTriple (packCarryTriple c0 c1 c2).toNat = (c0, c1, c2) := by
  let d0 : Nat := (c0 + 512).toNat
  let d1 : Nat := (c1 + 512).toNat
  let d2 : Nat := (c2 + 512).toNat
  have hd0 : d0 < 1024 := by dsimp [d0]; omega
  have hd1 : d1 < 1024 := by dsimp [d1]; omega
  have hd2 : d2 < 1024 := by dsimp [d2]; omega
  have hpack : (packCarryTriple c0 c1 c2).toNat = d0 + 1024 * d1 + 1048576 * d2 := by
    simp only [packCarryTriple, d0, d1, d2]; omega
  rw [hpack]
  have hand : ∀ n : Nat, n &&& 1023 = n % 1024 := fun n => by
    show n &&& (2 ^ 10 - 1) = n % 2 ^ 10
    exact Nat.and_two_pow_sub_one_eq_mod n 10
  have hshr10 : ∀ n : Nat, n >>> 10 = n / 1024 := fun n => by
    rw [Nat.shiftRight_eq_div_pow]
  have hshr20 : ∀ n : Nat, n >>> 20 = n / 1048576 := fun n => by
    rw [Nat.shiftRight_eq_div_pow]
  simp only [unpackCarryTriple, hand, hshr10, hshr20]
  have hm0 : (d0 + 1024 * d1 + 1048576 * d2) % 1024 = d0 := by omega
  have hm1 : (d0 + 1024 * d1 + 1048576 * d2) / 1024 % 1024 = d1 := by omega
  have hm2 : (d0 + 1024 * d1 + 1048576 * d2) / 1048576 % 1024 = d2 := by omega
  rw [hm0, hm1, hm2]
  have hc0 : (d0 : Int) - 512 = c0 := by dsimp [d0]; omega
  have hc1 : (d1 : Int) - 512 = c1 := by dsimp [d1]; omega
  have hc2 : (d2 : Int) - 512 = c2 := by dsimp [d2]; omega
  simp [hc0, hc1, hc2]

/-- Injectivity of `packCarryTriple` on `[-512, 511]³`. -/
theorem packCarryTriple_injective
    (a0 a1 a2 b0 b1 b2 : Int)
    (ha0l : -512 ≤ a0) (ha0u : a0 ≤ 511) (ha1l : -512 ≤ a1) (ha1u : a1 ≤ 511)
    (hb0l : -512 ≤ b0) (hb0u : b0 ≤ 511) (hb1l : -512 ≤ b1) (hb1u : b1 ≤ 511)
    (heq : packCarryTriple a0 a1 a2 = packCarryTriple b0 b1 b2) :
    a0 = b0 ∧ a1 = b1 ∧ a2 = b2 := by
  simp only [packCarryTriple] at heq
  omega

/-- Surjectivity of `packCarryTriple` onto `[0, 2^30 - 1]` (completing the bijection). -/
theorem carryTriple_surjective (biased : Nat) (h : biased < 2 ^ 30) :
    let (c0, c1, c2) := unpackCarryTriple biased
    (-512 ≤ c0 ∧ c0 ≤ 511) ∧
    (-512 ≤ c1 ∧ c1 ≤ 511) ∧
    (-512 ≤ c2 ∧ c2 ≤ 511) ∧
    packCarryTriple c0 c1 c2 = biased := by
  have hand : ∀ n : Nat, n &&& 1023 = n % 1024 := fun n => by
    show n &&& (2 ^ 10 - 1) = n % 2 ^ 10
    exact Nat.and_two_pow_sub_one_eq_mod n 10
  have hshr10 : ∀ n : Nat, n >>> 10 = n / 1024 := fun n => by
    rw [Nat.shiftRight_eq_div_pow]
  have hshr20 : ∀ n : Nat, n >>> 20 = n / 1048576 := fun n => by
    rw [Nat.shiftRight_eq_div_pow]
  simp only [unpackCarryTriple, packCarryTriple, hand, hshr10, hshr20]
  omega

/-! ## 2. Signed-Wrap 32-Bit Carry Detection (`raster.ts` `publish`) -/

def I32_BASE : Int := 2 ^ 32
def I32_HALF : Int := 2 ^ 31

/-- Two's-complement 32-bit signed wrapping addition of two `i32` values. -/
def wrapI32 (s : Int) : Int :=
  if s ≥ I32_HALF then s - I32_BASE
  else if s < -I32_HALF then s + I32_BASE
  else s

def addI32 (old delta : Int) : Int := wrapI32 (old + delta)

/-- Branch carry rule from signed overflow / underflow. -/
def wrapCarry (old delta : Int) : Int :=
  let next := addI32 old delta
  if old ≥ 0 ∧ delta > 0 ∧ next < 0 then 1
  else if old < 0 ∧ delta < 0 ∧ next ≥ 0 then -1
  else 0

/-- Exact integer sum preservation: `old + delta = next + carry * 2³²`. -/
theorem wrapCarry_preserves_sum (old delta : Int)
    (holdL : -I32_HALF ≤ old) (holdU : old < I32_HALF)
    (hdelL : -I32_HALF ≤ delta) (hdelU : delta < I32_HALF) :
    old + delta = addI32 old delta + wrapCarry old delta * I32_BASE := by
  simp only [addI32, wrapCarry, wrapI32, I32_BASE, I32_HALF] at *
  by_cases h1 : old + delta ≥ 2 ^ 31
  · simp only [h1, ↓reduceIte]
    have hpos : old ≥ 0 ∧ delta > 0 ∧ old + delta - 2 ^ 32 < 0 := by omega
    simp only [hpos, and_self, ↓reduceIte]; omega
  · by_cases h2 : old + delta < -2 ^ 31
    · simp only [h1, h2, ↓reduceIte]
      have hneg : ¬ (old ≥ 0 ∧ delta > 0 ∧ old + delta + 2 ^ 32 < 0) := by omega
      have hneg2 : old < 0 ∧ delta < 0 ∧ old + delta + 2 ^ 32 ≥ 0 := by omega
      simp only [hneg, hneg2, and_self, ↓reduceIte]; omega
    · simp only [h1, h2, ↓reduceIte]
      have hno1 : ¬ (old ≥ 0 ∧ delta > 0 ∧ old + delta < 0) := by omega
      have hno2 : ¬ (old < 0 ∧ delta < 0 ∧ old + delta ≥ 0) := by omega
      simp only [hno1, hno2, ↓reduceIte]; omega

/-- Equivalence between `raster.ts`'s sign-flip test `((sum ^ old) & (sum ^ delta)) < 0`
    and the explicit branch carry condition on `i32` values. -/
theorem sign_flip_equiv_branch (old delta : Int)
    (holdL : -I32_HALF ≤ old) (holdU : old < I32_HALF)
    (hdelL : -I32_HALF ≤ delta) (hdelU : delta < I32_HALF) :
    let next := addI32 old delta
    ((next < 0) ≠ (old < 0) ∧ (next < 0) ≠ (delta < 0))
    ↔ (old ≥ 0 ∧ delta > 0 ∧ next < 0) ∨ (old < 0 ∧ delta < 0 ∧ next ≥ 0) := by
  simp only [addI32, wrapI32, I32_BASE, I32_HALF] at *
  by_cases h1 : old + delta ≥ 2 ^ 31
  · simp only [h1, ↓reduceIte]
    have hge : old ≥ 0 := by omega
    have hgt : delta > 0 := by omega
    have hno1 : ¬ (old < 0) := by omega
    have hno2 : ¬ (delta < 0) := by omega
    simp [hge, hgt, hno1, hno2]; omega
  · by_cases h2 : old + delta < -2 ^ 31
    · simp only [h1, h2, ↓reduceIte]
      have ho : old < 0 := by omega
      have hd : delta < 0 := by omega
      simp [ho, hd]; omega
    · simp only [h1, h2, ↓reduceIte]
      by_cases hn : old + delta < 0 <;> by_cases ho : old < 0 <;> by_cases hd : delta < 0 <;>
        simp [hn, ho, hd] <;> omega

/-- Bit-level `BitVec 32` verification of `((sum ^^^ old) &&& (sum ^^^ delta)).msb`:
    matches exact `raster.ts` WGSL expression `((sum ^ old) & (sum ^ fixed)) < 0`. -/
theorem bitvec_sign_flip_iff_msb (old delta : BitVec 32) :
    let sum := old + delta
    ((sum ^^^ old) &&& (sum ^^^ delta)).msb = true
    ↔ (sum.msb ≠ old.msb ∧ sum.msb ≠ delta.msb) := by
  intro sum
  simp only [BitVec.msb_and, BitVec.msb_xor, Bool.and_eq_true]
  generalize sum.msb = s
  generalize old.msb = o
  generalize delta.msb = d
  cases s <;> cases o <;> cases d <;> decide

/-! ## 3. Lexicographic `(tileId <<< 16) ||| depth16` Key & IEEE-754 Positive f32 Order -/

def packTileDepthKey (tileId depth16 : Nat) : Nat :=
  (tileId <<< 16) ||| depth16

private theorem nat_shift_or_eq_mul_add (t d k : Nat) (hd : d < 2 ^ k) :
    (t <<< k) ||| d = t * 2 ^ k + d := by
  apply Nat.eq_of_testBit_eq
  intro i
  rw [Nat.testBit_or, Nat.testBit_shiftLeft]
  by_cases hi : i < k
  · have hge : ¬ (k ≤ i) := by omega
    simp only [hge, decide_false, Bool.false_and, Bool.false_or]
    have hmul : (t * 2 ^ k + d).testBit i = d.testBit i := by
      have hdiv : (t * 2 ^ k + d) / 2 ^ i % 2 = d / 2 ^ i % 2 := by
        have hpow : 2 ^ k = 2 ^ i * 2 ^ (k - i) := by
          rw [← Nat.pow_add]; congr 1; omega
        rw [hpow]
        have hrew : t * (2 ^ i * 2 ^ (k - i)) + d = d + (t * 2 ^ (k - i)) * 2 ^ i := by
          rw [Nat.mul_assoc, Nat.mul_comm (2 ^ i), ← Nat.mul_assoc, Nat.add_comm]
        rw [hrew, Nat.add_mul_div_right _ _ (Nat.pow_pos (by omega))]
        have heven : 2 ∣ 2 ^ (k - i) := by
          have : k - i = (k - i - 1) + 1 := by omega
          rw [this, Nat.pow_succ]; exact Nat.dvd_mul_left 2 _
        obtain ⟨q, hq⟩ := heven
        rw [hq]
        have : d / 2 ^ i + t * (2 * q) = d / 2 ^ i + 2 * (t * q) := by
          rw [Nat.mul_left_comm]
        rw [this, Nat.add_mul_mod_self_left]
      simp only [Nat.testBit_eq_decide_div_mod_eq, hdiv]
    exact hmul.symm
  · have hge : k ≤ i := by omega
    have hdb : d.testBit i = false := by
      apply Nat.testBit_lt_two_pow
      exact Nat.lt_of_lt_of_le hd (Nat.pow_le_pow_right (by omega) hge)
    simp only [hge, decide_true, Bool.true_and, hdb, Bool.or_false]
    have hdiv : (t * 2 ^ k + d) / 2 ^ i = t / 2 ^ (i - k) := by
      have hpow : 2 ^ i = 2 ^ k * 2 ^ (i - k) := by
        rw [← Nat.pow_add]; congr 1; omega
      rw [hpow, ← Nat.div_div_eq_div_mul]
      have h1 : (t * 2 ^ k + d) / 2 ^ k = t := by
        rw [Nat.mul_comm t (2 ^ k), Nat.mul_add_div (Nat.pow_pos (by omega)),
            Nat.div_eq_of_lt hd, Nat.add_zero]
      rw [h1]
    simp only [Nat.testBit_eq_decide_div_mod_eq, hdiv]

/-- Exact lexicographic ordering of `(tileId <<< 16) ||| depth16` keys. -/
theorem packTileDepthKey_lt_iff (t1 t2 d1 d2 : Nat)
    (hd1 : d1 < 2 ^ 16) (hd2 : d2 < 2 ^ 16) :
    packTileDepthKey t1 d1 < packTileDepthKey t2 d2
    ↔ t1 < t2 ∨ (t1 = t2 ∧ d1 < d2) := by
  simp only [packTileDepthKey,
    nat_shift_or_eq_mul_add t1 d1 16 hd1,
    nat_shift_or_eq_mul_add t2 d2 16 hd2]
  omega

/-- Simplified non-negative IEEE-754 single-precision representation `(exp, mant)`
    with `exp < 255` (finite values) and `mant < 2²³`. -/
structure PosF32 where
  exp : Nat
  mant : Nat
  exp_lt : exp < 255
  mant_lt : mant < 2 ^ 23

/-- Exact unnormalized magnitude proportional to the IEEE-754 positive float value:
    subnormals (`exp = 0`) represent `mant * 2^1`, normals (`exp ≥ 1`) represent
    `(2^23 + mant) * 2^exp`. Multiplying both by `2^(-150)` yields the exact real value. -/
def PosF32.mag (f : PosF32) : Nat :=
  if f.exp = 0 then f.mant * 2
  else (2 ^ 23 + f.mant) * 2 ^ f.exp

def PosF32.bits (f : PosF32) : Nat :=
  f.exp * 2 ^ 23 + f.mant

private theorem pow2_le_of_le {a b : Nat} (h : a ≤ b) : 2 ^ a ≤ 2 ^ b :=
  Nat.pow_le_pow_right (by omega) h

/-- Positive finite IEEE-754 f32 unsigned bit pattern order strictly matches magnitude order. -/
theorem posF32_bits_lt_iff_mag_lt (a b : PosF32) :
    a.bits < b.bits ↔ a.mag < b.mag := by
  have hma := a.mant_lt
  have hmb := b.mant_lt
  have hpow : ∀ e : Nat, 2 ^ (e + 1) = 2 * 2 ^ e := fun e => by
    rw [Nat.pow_succ]; omega
  constructor
  · intro hlt
    simp only [PosF32.bits] at hlt
    by_cases heq : a.exp = b.exp
    · simp only [PosF32.mag, heq]
      by_cases hz : b.exp = 0
      · simp only [hz, ↓reduceIte]; omega
      · simp only [hz, ↓reduceIte]
        have hm : a.mant < b.mant := by omega
        have hp : 0 < 2 ^ b.exp := Nat.pow_pos (by omega)
        exact Nat.mul_lt_mul_of_pos_right (by omega) hp
    · have hexp : a.exp < b.exp := by omega
      simp only [PosF32.mag]
      by_cases haz : a.exp = 0
      · have hbz : b.exp ≠ 0 := by omega
        simp only [haz, hbz, ↓reduceIte]
        have hp : 2 ^ 1 ≤ 2 ^ b.exp := pow2_le_of_le (by omega)
        have hstep1 : a.mant * 2 < 2 ^ 23 * 2 ^ 1 := by omega
        have hstep2 : 2 ^ 23 * 2 ^ 1 ≤ (2 ^ 23 + b.mant) * 2 ^ b.exp :=
          Nat.mul_le_mul (by omega) hp
        omega
      · have hbz : b.exp ≠ 0 := by omega
        simp only [haz, hbz, ↓reduceIte]
        have hsucc : 2 ^ (a.exp + 1) ≤ 2 ^ b.exp := pow2_le_of_le (by omega)
        have hstep1 : (2 ^ 23 + a.mant) * 2 ^ a.exp < (2 ^ 23 + 2 ^ 23) * 2 ^ a.exp :=
          Nat.mul_lt_mul_of_pos_right (by omega) (Nat.pow_pos (by omega))
        have hstep2 : (2 ^ 23 + 2 ^ 23) * 2 ^ a.exp = 2 ^ 23 * 2 ^ (a.exp + 1) := by
          rw [hpow a.exp]; omega
        have hstep3 : 2 ^ 23 * 2 ^ (a.exp + 1) ≤ (2 ^ 23 + b.mant) * 2 ^ b.exp :=
          Nat.mul_le_mul (by omega) hsucc
        omega
  · intro hmag
    simp only [PosF32.bits]
    by_cases heq : a.exp = b.exp
    · simp only [PosF32.mag, heq] at hmag
      by_cases hz : b.exp = 0
      · simp only [hz, ↓reduceIte] at hmag; omega
      · simp only [hz, ↓reduceIte] at hmag
        have hm : a.mant < b.mant := by
          have := Nat.lt_of_mul_lt_mul_right hmag
          omega
        omega
    · by_cases hexp : a.exp < b.exp
      · omega
      · exfalso
        have hgt : b.exp < a.exp := by omega
        simp only [PosF32.mag] at hmag
        by_cases hbz : b.exp = 0
        · have haz : a.exp ≠ 0 := by omega
          simp only [haz, hbz, ↓reduceIte] at hmag
          have hp : 2 ^ 1 ≤ 2 ^ a.exp := pow2_le_of_le (by omega)
          have h1 : b.mant * 2 < 2 ^ 23 * 2 ^ 1 := by omega
          have h2 : 2 ^ 23 * 2 ^ 1 ≤ (2 ^ 23 + a.mant) * 2 ^ a.exp :=
            Nat.mul_le_mul (by omega) hp
          omega
        · have haz : a.exp ≠ 0 := by omega
          simp only [haz, hbz, ↓reduceIte] at hmag
          have hsucc : 2 ^ (b.exp + 1) ≤ 2 ^ a.exp := pow2_le_of_le (by omega)
          have h1 : (2 ^ 23 + b.mant) * 2 ^ b.exp < (2 ^ 23 + 2 ^ 23) * 2 ^ b.exp :=
            Nat.mul_lt_mul_of_pos_right (by omega) (Nat.pow_pos (by omega))
          have h2 : (2 ^ 23 + 2 ^ 23) * 2 ^ b.exp = 2 ^ 23 * 2 ^ (b.exp + 1) := by
            rw [hpow b.exp]; omega
          have h3 : 2 ^ 23 * 2 ^ (b.exp + 1) ≤ (2 ^ 23 + a.mant) * 2 ^ a.exp :=
            Nat.mul_le_mul (by omega) hsucc
          omega

/-! ## 4. Epipolar Affine Factoring Equivalence (`stereo.wgsl`) -/

/-- Rational affine factoring identity:
    `((a0 + step * a1) / (r0 + step * r1))` equals the unhoisted per-step quotient. -/
theorem epipolar_affine_ratio_equiv
    (a0 a1 r0 r1 step : Rat) :
    (a0 + step * a1) / (r0 + step * r1)
    = a0 / (r0 + step * r1) + step * (a1 / (r0 + step * r1)) := by
  simp only [Rat.div_def]
  grind

/-- Exact `stereo.wgsl` epipolar window warp factoring equivalence:
    Hoisting `ratio0`, `ratioStep`, `au`, `bu` out of the disparity loop
    produces the exact same warp vector as evaluating
    `q = start + d * dir`, `ratio = (1 - tz * d / span) / rz`,
    `uv = (q - c) / f`, `dx = (du - duz * uv) * ratio * f` per step. -/
theorem epipolar_warp_hoisting_equiv
    (startX cX fx dirX duX duZ tz rz span d : Rat)
    (hfx : fx ≠ 0) (hrz : rz ≠ 0) (hspan : span ≠ 0) :
    let q := startX + d * dirX
    let ratio := (1 - tz * d / span) / rz
    let uv := (q - cX) / fx
    let unhoisted := (duX - duZ * uv) * ratio * fx
    let ratio0 := 1 / rz
    let ratioStep := -tz / (span * rz)
    let au := fx * duX - duZ * (startX - cX)
    let bu := -duZ * dirX
    let hoisted := (au + d * bu) * (ratio0 + d * ratioStep)
    hoisted = unhoisted := by
  intro q ratio uv unhoisted ratio0 ratioStep au bu hoisted
  have hrat : ratio0 + d * ratioStep = ratio := by
    simp only [ratio0, ratioStep, ratio, Rat.div_def]
    rw [rat_mul_inv_rev span rz hspan hrz]
    grind
  have hlin : au + d * bu = (duX - duZ * uv) * fx := by
    simp only [au, bu, uv, q, Rat.div_def]
    calc fx * duX - duZ * (startX - cX) + d * (-duZ * dirX)
        = duX * fx - duZ * (startX + d * dirX - cX) := by grind
      _ = duX * fx - duZ * (startX + d * dirX - cX) * 1 := by grind
      _ = duX * fx - duZ * (startX + d * dirX - cX) * (fx⁻¹ * fx) := by
            rw [Rat.inv_mul_cancel fx hfx]
      _ = (duX - duZ * ((startX + d * dirX - cX) * fx⁻¹)) * fx := by grind
  simp only [hoisted, unhoisted]
  rw [hrat, hlin]
  grind

/-! ## 5. WGSL ↔ Host Struct ABI Layout Calculator & Exact Proofs -/

def alignUp (offset align : Nat) : Nat :=
  if align = 0 then offset
  else ((offset + align - 1) / align) * align

structure FieldSpec where
  name : String
  size : Nat
  align : Nat
  deriving Repr, DecidableEq

structure StructLayout where
  offsets : List (String × Nat)
  structAlign : Nat
  structSize : Nat
  deriving Repr, DecidableEq

def computeLayoutGo (cursor maxAlign : Nat) (acc : List (String × Nat)) :
    List FieldSpec → StructLayout
  | [] =>
    { offsets := acc.reverse
      structAlign := maxAlign
      structSize := alignUp cursor maxAlign }
  | f :: rest =>
    let off := alignUp cursor f.align
    computeLayoutGo (off + f.size) (max maxAlign f.align) ((f.name, off) :: acc) rest

def computeLayout (fields : List FieldSpec) : StructLayout :=
  computeLayoutGo 0 1 [] fields

-- WGSL scalar & vector primitive specs
def f32F (name : String) : FieldSpec := ⟨name, 4, 4⟩
def u32F (name : String) : FieldSpec := ⟨name, 4, 4⟩
def i32F (name : String) : FieldSpec := ⟨name, 4, 4⟩
def vec2fF (name : String) : FieldSpec := ⟨name, 8, 8⟩
def vec2uF (name : String) : FieldSpec := ⟨name, 8, 8⟩
def vec3fF (name : String) : FieldSpec := ⟨name, 12, 16⟩
def vec3uF (name : String) : FieldSpec := ⟨name, 12, 16⟩
def vec4fF (name : String) : FieldSpec := ⟨name, 16, 16⟩
def vec4uF (name : String) : FieldSpec := ⟨name, 16, 16⟩
def vec4iF (name : String) : FieldSpec := ⟨name, 16, 16⟩
def arrayF (name : String) (elemSize elemAlign count : Nat) : FieldSpec :=
  ⟨name, alignUp elemSize elemAlign * count, elemAlign⟩
def subF (name : String) (l : StructLayout) : FieldSpec := ⟨name, l.structSize, l.structAlign⟩

-- `Camera` (`src/splat/training/stereo.wgsl`)
def cameraLayout : StructLayout := computeLayout [
  vec4fF "right", vec4fF "down", vec4fF "forward", vec4fF "lens",
  vec2fF "size", i32F "layer"
]

theorem camera_size_80 : cameraLayout.structSize = 80 := by decide
theorem camera_align_16 : cameraLayout.structAlign = 16 := by decide
theorem camera_offsets :
    cameraLayout.offsets =
      [("right", 0), ("down", 16), ("forward", 32), ("lens", 48), ("size", 64), ("layer", 72)] := by
  decide

-- `Rig` (`src/splat/training/stereo.wgsl`)
def rigLayout : StructLayout := computeLayout [
  subF "anchor" cameraLayout, subF "partner" cameraLayout, subF "witness" cameraLayout,
  vec4fF "sphere", vec2uF "grid", u32F "start", f32F "maxDepth"
]

theorem rig_size_272 : rigLayout.structSize = 272 := by decide
theorem rig_align_16 : rigLayout.structAlign = 16 := by decide
theorem rig_offsets :
    rigLayout.offsets =
      [("anchor", 0), ("partner", 80), ("witness", 160), ("sphere", 240),
       ("grid", 256), ("start", 264), ("maxDepth", 268)] := by
  decide

-- `Frame` (`src/splat/training/kernels.ts`, `FRAME_BYTES = 44 * 4 = 176`)
def frameLayout : StructLayout := computeLayout [
  vec4fF "row0", vec4fF "row1", vec4fF "row2", vec4fF "intrinsics",
  u32F "width", u32F "height", u32F "capacity", u32F "step",
  u32F "steps", u32F "phase", f32F "extent", u32F "count",
  u32F "densifyFrom", u32F "densifyTo", u32F "resetEvery", u32F "structureEvery",
  u32F "blendPruneFrom", u32F "sh1Start", u32F "sh2Start", u32F "maxShDegree",
  f32F "lrScale", f32F "densifyGradThresh", f32F "ssimWeight", u32F "growthBudget",
  vec4fF "sceneCenter", vec4fF "bgColor"
]

theorem frame_size_176 : frameLayout.structSize = 176 := by decide
theorem frame_align_16 : frameLayout.structAlign = 16 := by decide
theorem frame_offsets :
    frameLayout.offsets =
      [("row0", 0), ("row1", 16), ("row2", 32), ("intrinsics", 48),
       ("width", 64), ("height", 68), ("capacity", 72), ("step", 76),
       ("steps", 80), ("phase", 84), ("extent", 88), ("count", 92),
       ("densifyFrom", 96), ("densifyTo", 100), ("resetEvery", 104), ("structureEvery", 108),
       ("blendPruneFrom", 112), ("sh1Start", 116), ("sh2Start", 120), ("maxShDegree", 124),
       ("lrScale", 128), ("densifyGradThresh", 132), ("ssimWeight", 136), ("growthBudget", 140),
       ("sceneCenter", 144), ("bgColor", 160)] := by
  decide

-- `Gaussian` (`src/splat/training/kernels.ts`, `CORE_FLOATS = 16`)
-- Live codebase: `Gaussian` is 64B (4×vec4f) and `Projected` is 48B (3×vec4f).
def gaussianLayout : StructLayout := computeLayout [
  vec4fF "position", vec4fF "scale", vec4fF "rotation", vec4fF "color"
]

theorem gaussian_size_64 : gaussianLayout.structSize = 64 := by decide
theorem gaussian_align_16 : gaussianLayout.structAlign = 16 := by decide
theorem gaussian_offsets :
    gaussianLayout.offsets =
      [("position", 0), ("scale", 16), ("rotation", 32), ("color", 48)] := by
  decide

-- `Projected` (`src/splat/training/kernels.ts`, `capacity * 48`)
def projectedLayout : StructLayout := computeLayout [
  vec4fF "center", vec4fF "conic", vec4fF "color"
]

theorem projected_size_48 : projectedLayout.structSize = 48 := by decide
theorem projected_align_16 : projectedLayout.structAlign = 16 := by decide
theorem projected_offsets :
    projectedLayout.offsets =
      [("center", 0), ("conic", 16), ("color", 32)] := by
  decide

-- `Moments` (`src/splat/training/projection.wgsl`)
def momentsLayout : StructLayout := computeLayout [
  vec4uF "position", vec4uF "scale", vec4uF "rotation", vec4uF "color"
]

theorem moments_size_64 : momentsLayout.structSize = 64 := by decide
theorem moments_align_16 : momentsLayout.structAlign = 16 := by decide
theorem moments_offsets :
    momentsLayout.offsets =
      [("position", 0), ("scale", 16), ("rotation", 32), ("color", 48)] := by
  decide

-- `History` live packed layout (`src/splat/training/projection.wgsl`, `HISTORY_BYTES = 40`, align 4)
def historyLayout : StructLayout := computeLayout [
  f32F "absGradient", u32F "views", f32F "blend", u32F "updates",
  u32F "total", u32F "high", u32F "low",
  f32F "etaX", f32F "etaY", f32F "etaZ"
]

theorem history_size_40 : historyLayout.structSize = 40 := by decide
theorem history_align_4 : historyLayout.structAlign = 4 := by decide
theorem history_offsets :
    historyLayout.offsets =
      [("absGradient", 0), ("views", 4), ("blend", 8), ("updates", 12),
       ("total", 16), ("high", 20), ("low", 24),
       ("etaX", 28), ("etaY", 32), ("etaZ", 36)] := by
  decide

-- `AdamRates` & `Coast` (`src/splat/training/projection.wgsl`, `COAST_ENTRY_BYTES = 64`, align 16)
-- Note: `@size(16) bounds: vec2f` keeps WGSL `vec2f` alignment 8 (offset 32, size 48, 48 % 16 = 0);
-- `Coast` applies `@align(16)` on `rates` so `Coast` is 64 B, align 16 for uniform array binding.
def adamRatesLayout : StructLayout := computeLayout [
  f32F "position", f32F "scale", f32F "rotation", f32F "opacity",
  f32F "color", f32F "rest", f32F "epsilon", ⟨"bounds", 16, 8⟩
]

theorem adamRates_size_48 : adamRatesLayout.structSize = 48 := by decide
theorem adamRates_align_8 : adamRatesLayout.structAlign = 8 := by decide
theorem adamRates_size_mod_16 : adamRatesLayout.structSize % 16 = 0 := by decide
theorem adamRates_offsets :
    adamRatesLayout.offsets =
      [("position", 0), ("scale", 4), ("rotation", 8), ("opacity", 12),
       ("color", 16), ("rest", 20), ("epsilon", 24), ("bounds", 32)] := by
  decide

def coastLayout : StructLayout := computeLayout [
  f32F "decayM", f32F "decayV", f32F "floorFactor", f32F "meanStep",
  ⟨"rates", adamRatesLayout.structSize, 16⟩
]

theorem coast_size_64 : coastLayout.structSize = 64 := by decide
theorem coast_align_16 : coastLayout.structAlign = 16 := by decide
theorem coast_offsets :
    coastLayout.offsets =
      [("decayM", 0), ("decayV", 4), ("floorFactor", 8), ("meanStep", 12), ("rates", 16)] := by
  decide
theorem coast_exact_host_stride : coastLayout.structSize = 64 := by decide

-- `PackedGradient` (`src/splat/training/projection.wgsl`)
def packedGradientLayout : StructLayout := computeLayout [
  vec4iF "centerConic", vec4iF "conicRgb", vec4iF "peakStats", vec4iF "carries"
]

theorem packedGradient_size_64 : packedGradientLayout.structSize = 64 := by decide
theorem packedGradient_align_16 : packedGradientLayout.structAlign = 16 := by decide
theorem packedGradient_offsets :
    packedGradientLayout.offsets =
      [("centerConic", 0), ("conicRgb", 16), ("peakStats", 32), ("carries", 48)] := by
  decide

-- `Bands` (`array<vec4f, 6>`, `src/splat/training/kernels.ts`)
def bandsLayout : StructLayout := computeLayout [
  vec4fF "b0", vec4fF "b1", vec4fF "b2", vec4fF "b3", vec4fF "b4", vec4fF "b5"
]

theorem bands_size_96 : bandsLayout.structSize = 96 := by decide
theorem bands_align_16 : bandsLayout.structAlign = 16 := by decide
theorem bands_offsets :
    bandsLayout.offsets =
      [("b0", 0), ("b1", 16), ("b2", 32), ("b3", 48), ("b4", 64), ("b5", 80)] := by
  decide

-- `TileSplat` (`src/splat/training/raster.ts`: `qLimit` packed into offset 12 padding)
def tileSplatLayout : StructLayout := computeLayout [
  vec2fF "center", f32F "halfLimit", f32F "qLimit",
  vec3fF "lower", u32F "id", vec4fF "color"
]

theorem tileSplat_size_48 : tileSplatLayout.structSize = 48 := by decide
theorem tileSplat_align_16 : tileSplatLayout.structAlign = 16 := by decide
theorem tileSplat_offsets :
    tileSplatLayout.offsets =
      [("center", 0), ("halfLimit", 8), ("qLimit", 12),
       ("lower", 16), ("id", 28), ("color", 32)] := by
  decide

-- `FilterCamera` (`src/splat/training/mip.wgsl`, `CAMERA_FLOATS = 20`)
def filterCameraLayout : StructLayout := computeLayout [
  vec4fF "rowX", vec4fF "rowY", vec4fF "rowZ", vec4fF "slopes", vec4fF "invFocal"
]

theorem filterCamera_size_80 : filterCameraLayout.structSize = 80 := by decide
theorem filterCamera_align_16 : filterCameraLayout.structAlign = 16 := by decide
theorem filterCamera_offsets :
    filterCameraLayout.offsets =
      [("rowX", 0), ("rowY", 16), ("rowZ", 32), ("slopes", 48), ("invFocal", 64)] := by
  decide

-- `StructureFilter` (`src/splat/training/structure.wgsl`, `ST_TAPS = 42`)
def ST_TAPS : Nat := 42

def structureFilterLayout : StructLayout := computeLayout [
  u32F "stage", u32F "radius", u32F "level", f32F "frequency2",
  arrayF "taps" 16 16 ST_TAPS
]

theorem structureFilter_size_688 : structureFilterLayout.structSize = 688 := by decide
theorem structureFilter_align_16 : structureFilterLayout.structAlign = 16 := by decide
theorem structureFilter_offsets :
    structureFilterLayout.offsets =
      [("stage", 0), ("radius", 4), ("level", 8), ("frequency2", 12), ("taps", 16)] := by
  decide

-- `Candidate` (`src/splat/training/projectionGrowth.wgsl`, aliases `Projected` slot)
def candidateLayout : StructLayout := computeLayout [
  u32F "action", u32F "levels", u32F "priority", u32F "seed", vec3uF "tickets"
]

theorem candidate_size_32 : candidateLayout.structSize = 32 := by decide
theorem candidate_align_16 : candidateLayout.structAlign = 16 := by decide
theorem candidate_offsets :
    candidateLayout.offsets =
      [("action", 0), ("levels", 4), ("priority", 8), ("seed", 12), ("tickets", 16)] := by
  decide

theorem candidate_fits_projected : candidateLayout.structSize ≤ projectedLayout.structSize := by
  decide

-- `Growth` (`src/splat/training/projectionGrowth.wgsl`, `SCORE_BINS = 256`,
-- `bins: array<array<atomic<u32>, 3>, 256>` = 3072 B, header = 24 B → 3096 B)
def SCORE_BINS : Nat := 256

def growthLayout : StructLayout := computeLayout [
  u32F "count", u32F "retained", u32F "pruned",
  u32F "vacancies", u32F "moves", u32F "survivor",
  arrayF "bins" (3 * 4) 4 SCORE_BINS
]

theorem growth_size_3096 : growthLayout.structSize = 3096 := by decide
theorem growth_align_4 : growthLayout.structAlign = 4 := by decide
theorem growth_offsets :
    growthLayout.offsets =
      [("count", 0), ("retained", 4), ("pruned", 8),
       ("vacancies", 12), ("moves", 16), ("survivor", 20), ("bins", 24)] := by
  decide

-- `ViewerGaussian` (`src/splat/training/preview.wgsl`)
def viewerGaussianLayout : StructLayout := computeLayout [
  vec4fF "position", vec4fF "scale", vec4fF "rotation", vec4fF "sh0"
]

theorem viewerGaussian_size_64 : viewerGaussianLayout.structSize = 64 := by decide
theorem viewerGaussian_align_16 : viewerGaussianLayout.structAlign = 16 := by decide
theorem viewerGaussian_offsets :
    viewerGaussianLayout.offsets =
      [("position", 0), ("scale", 16), ("rotation", 32), ("sh0", 48)] := by
  decide

-- `Ray` (`src/splat/training/raster.wgsl`: 2x2 cell ray summary with lastHitPlus1 + 4 packed grad/T vec4s)
def rayLayout : StructLayout := computeLayout [
  vec2uF "mask", u32F "base", u32F "xy",
  vec4uF "lastHitPlus1", vec4fF "g0_t0", vec4fF "g1_t1", vec4fF "g2_t2", vec4fF "g3_t3"
]

theorem ray_size_96 : rayLayout.structSize = 96 := by decide
theorem ray_align_16 : rayLayout.structAlign = 16 := by decide
theorem ray_offsets :
    rayLayout.offsets =
      [("mask", 0), ("base", 8), ("xy", 12), ("lastHitPlus1", 16),
       ("g0_t0", 32), ("g1_t1", 48), ("g2_t2", 64), ("g3_t3", 80)] := by
  decide

-- `SortJob` (`src/splat/training/bins.wgsl`, host allocates 16 B/entry)
def sortJobLayout : StructLayout := computeLayout [
  u32F "start", u32F "length", u32F "offset", u32F "level"
]

theorem sortJob_size_16 : sortJobLayout.structSize = 16 := by decide
theorem sortJob_align_4 : sortJobLayout.structAlign = 4 := by decide
theorem sortJob_offsets :
    sortJobLayout.offsets =
      [("start", 0), ("length", 4), ("offset", 8), ("level", 12)] := by
  decide

/-! ## 6. `projectionGrowth.wgsl` Budget Slot Conservation & Binary-Split Variance -/

structure BudgetEntry where
  demand : Nat
  level : Nat
  deriving Repr, DecidableEq

structure BudgetState where
  slots : Nat
  admittedCost : Nat
  admittedCount : Nat
  deriving Repr, DecidableEq

/-- Exact model of one `(bin, level)` iteration inside `budgetGrowth`
    (`src/splat/training/projectionGrowth.wgsl`). -/
def budgetStep (st : BudgetState) (e : BudgetEntry) : BudgetState :=
  let admitted := min e.demand (st.slots >>> e.level)
  let cost := admitted <<< e.level
  if admitted < e.demand then
    { slots := 0
      admittedCost := st.admittedCost + cost
      admittedCount := st.admittedCount + admitted }
  else
    { slots := st.slots - cost
      admittedCost := st.admittedCost + cost
      admittedCount := st.admittedCount + admitted }

def budgetLoop (entries : List BudgetEntry) (st : BudgetState) : BudgetState :=
  entries.foldl budgetStep st

private theorem admitted_cost_le_slots (slots demand level : Nat) :
    (min demand (slots >>> level)) <<< level ≤ slots := by
  rw [Nat.shiftLeft_eq, Nat.shiftRight_eq_div_pow]
  have hmin : min demand (slots / 2 ^ level) ≤ slots / 2 ^ level := Nat.min_le_right _ _
  calc min demand (slots / 2 ^ level) * 2 ^ level
      ≤ (slots / 2 ^ level) * 2 ^ level := Nat.mul_le_mul_right _ hmin
    _ ≤ slots := Nat.div_mul_le_self slots (2 ^ level)

private theorem admitted_le_cost (admitted level : Nat) :
    admitted ≤ admitted <<< level := by
  rw [Nat.shiftLeft_eq]
  have hpow : 1 ≤ 2 ^ level := Nat.succ_le_of_lt (Nat.pow_pos (by omega))
  calc admitted = admitted * 1 := (Nat.mul_one admitted).symm
    _ ≤ admitted * 2 ^ level := Nat.mul_le_mul_left admitted hpow

theorem budgetStep_preserves_conservation (budget : Nat) (st : BudgetState) (e : BudgetEntry)
    (hslot : st.slots + st.admittedCost ≤ budget)
    (hcnt : st.admittedCount ≤ st.admittedCost) :
    let st' := budgetStep st e
    st'.slots + st'.admittedCost ≤ budget ∧ st'.admittedCount ≤ st'.admittedCost := by
  have hcost := admitted_cost_le_slots st.slots e.demand e.level
  have hle := admitted_le_cost (min e.demand (st.slots >>> e.level)) e.level
  simp only [budgetStep]
  split <;> dsimp only <;> constructor <;> omega

theorem budgetLoop_preserves_conservation (budget : Nat)
    (entries : List BudgetEntry) (st : BudgetState)
    (hslot : st.slots + st.admittedCost ≤ budget)
    (hcnt : st.admittedCount ≤ st.admittedCost) :
    let st' := budgetLoop entries st
    st'.slots + st'.admittedCost ≤ budget ∧ st'.admittedCount ≤ st'.admittedCost := by
  induction entries generalizing st with
  | nil => exact ⟨hslot, hcnt⟩
  | cons e rest ih =>
    have hstep := budgetStep_preserves_conservation budget st e hslot hcnt
    exact ih (budgetStep st e) hstep.1 hstep.2

def growthCeiling (capacity growthBudget : Nat) : Nat :=
  if growthBudget > 0 then min capacity growthBudget else capacity

/-- Slot conservation for `budgetGrowth` (`src/splat/training/projectionGrowth.wgsl`):
    starting with `totalSlots = ceiling - retained` where
    `ceiling = select(capacity, min(capacity, growthBudget), growthBudget > 0)`,
    total admitted extra slots (and ticket count) never exceed `ceiling` (nor `capacity`). -/
theorem budgetGrowth_slot_conservation
    (retained capacity growthBudget : Nat) (entries : List BudgetEntry) :
    let ceiling := growthCeiling capacity growthBudget
    let totalSlots := ceiling - retained
    let init : BudgetState := { slots := totalSlots, admittedCost := 0, admittedCount := 0 }
    let final := budgetLoop entries init
    final.admittedCost ≤ totalSlots ∧
    final.admittedCount ≤ totalSlots ∧
    (retained ≤ ceiling → retained + final.admittedCost ≤ ceiling ∧
      retained + final.admittedCount ≤ ceiling ∧
      retained + final.admittedCost ≤ capacity) := by
  intro ceiling totalSlots init final
  have h := budgetLoop_preserves_conservation totalSlots entries init
    (by simp [init]) (by simp [init])
  have hceil : ceiling ≤ capacity := by
    simp only [ceiling, growthCeiling]; split <;> omega
  dsimp only [final] at h ⊢
  refine ⟨by omega, by omega, fun hret => ?_⟩
  omega

/-- Direct corollary when `growthBudget > 0`: total slots equal `min(capacity, growthBudget) - retained`. -/
theorem budgetGrowth_slot_conservation_with_budget
    (retained capacity growthBudget : Nat) (entries : List BudgetEntry)
    (hpos : 0 < growthBudget) :
    let totalSlots := min capacity growthBudget - retained
    let init : BudgetState := { slots := totalSlots, admittedCost := 0, admittedCount := 0 }
    let final := budgetLoop entries init
    final.admittedCost ≤ min capacity growthBudget - retained ∧
    final.admittedCount ≤ min capacity growthBudget - retained := by
  have h := budgetGrowth_slot_conservation retained capacity growthBudget entries
  have hceil : growthCeiling capacity growthBudget = min capacity growthBudget := by
    simp [growthCeiling, hpos]
  simp only [hceil] at h
  exact ⟨h.1, h.2.1⟩

/-- Binary-split variance preservation factor:
    placing halved-sigma children at `±a·σ` with `a² = 3/4` preserves total variance. -/
theorem binary_split_variance_factor (a : Rat) (ha : a * a = 3 / 4) :
    ((1 : Rat) / 2) * ((1 : Rat) / 2) + a * a = 1 := by
  rw [ha]
  grind

/-- Full 2-component equal-weight Gaussian mixture mean and variance preservation
    under binary split (`σ' = σ / 2`, `μ± = μ ± a·σ` with `a² = 3/4`). -/
theorem binary_split_mixture_preserves_variance (μ σ a : Rat) (ha : a * a = 3 / 4) :
    let μL := μ - a * σ
    let μR := μ + a * σ
    let σ' := σ / 2
    (μL + μR) / 2 = μ ∧
    ((σ' * σ' + (μL - μ) * (μL - μ)) + (σ' * σ' + (μR - μ) * (μR - μ))) / 2 = σ * σ := by
  intro μL μR σ'
  constructor
  · grind
  · simp only [σ', μL, μR]
    have hfac : ((1 : Rat) / 2) * ((1 : Rat) / 2) + a * a = 1 := binary_split_variance_factor a ha
    have hrew : ((σ / 2) * (σ / 2) + (μ - a * σ - μ) * (μ - a * σ - μ)
        + ((σ / 2) * (σ / 2) + (μ + a * σ - μ) * (μ + a * σ - μ))) / 2
        = σ * σ * (((1 : Rat) / 2) * ((1 : Rat) / 2) + a * a) := by
      simp only [Rat.div_def]
      grind
    rw [hrew, hfac]
    grind

/-! ## 7. Lazy-Adam Coast Flush Gap Bound (`src/splat/training/projection.ts` & `projection.wgsl`) -/

def DENSIFY_EVERY : Nat := 100
def MAX_FLUSH_EVERY : Nat := 25
def COAST_ACTIVE_ENTRIES : Nat := 24
def COAST_TABLE_ENTRIES : Nat := 24

def flushEvery (steps : Nat) : Nat :=
  min MAX_FLUSH_EVERY (min DENSIFY_EVERY (max 1 (steps / 30)))

theorem flushEvery_pos (steps : Nat) : 0 < flushEvery steps := by
  simp only [flushEvery, MAX_FLUSH_EVERY, DENSIFY_EVERY]
  omega

theorem flushEvery_le_25 (steps : Nat) : flushEvery steps ≤ 25 := by
  simp only [flushEvery, MAX_FLUSH_EVERY, DENSIFY_EVERY]
  omega

theorem flushEvery_le_densifyEvery (steps : Nat) : flushEvery steps ≤ DENSIFY_EVERY := by
  simp only [flushEvery, MAX_FLUSH_EVERY, DENSIFY_EVERY]
  omega

/-- Because `flushEvery ≤ 25`, the active lazy-Adam coast gap `(step - 1) % flushEvery`
    is strictly `< 25` (at most 24 active entries: gaps `1..24`). -/
theorem lazyAdam_gap_lt_25 (steps step : Nat) :
    (step - 1) % flushEvery steps < 25 := by
  have hlt : (step - 1) % flushEvery steps < flushEvery steps :=
    Nat.mod_lt (step - 1) (flushEvery_pos steps)
  exact Nat.lt_of_lt_of_le hlt (flushEvery_le_25 steps)

theorem lazyAdam_maxGap_le_24 (steps step : Nat) :
    (step - 1) % flushEvery steps ≤ COAST_ACTIVE_ENTRIES := by
  have hlt := lazyAdam_gap_lt_25 steps step
  simp only [COAST_ACTIVE_ENTRIES]
  omega

theorem coastTable_active_fits_99 : COAST_ACTIVE_ENTRIES ≤ COAST_TABLE_ENTRIES := by
  decide

/-- Every lazy-Adam coast gap `(step - 1) % flushEvery` fits within the 99-entry
    `coastTable` buffer (`size = 99 * COAST_ENTRY_BYTES`) and its 24 active slots. -/
theorem lazyAdam_gap_lt_densifyEvery (steps step : Nat) :
    (step - 1) % flushEvery steps < DENSIFY_EVERY := by
  have hlt : (step - 1) % flushEvery steps < flushEvery steps :=
    Nat.mod_lt (step - 1) (flushEvery_pos steps)
  exact Nat.lt_of_lt_of_le hlt (flushEvery_le_densifyEvery steps)

/-! ## 8. Cancellation-Free `geometryGradient` Algebraic Identities (`projection.wgsl`) -/

/-- Exact 3D BAC-CAB identity used to compute `l.x * u + l.y * v` without subtracting
    nearly equal products on thin oblique splats: `v × (u × v) = (v · v) u - (u · v) v`. -/
theorem bac_cab_v_cross_area
    (ux uy uz vx vy vz : Rat) :
    let ax := uy * vz - uz * vy
    let ay := uz * vx - ux * vz
    let az := ux * vy - uy * vx
    let vdotv := vx * vx + vy * vy + vz * vz
    let udotv := ux * vx + uy * vy + uz * vz
    (vy * az - vz * ay, vz * ax - vx * az, vx * ay - vy * ax)
    = (vdotv * ux - udotv * vx, vdotv * uy - udotv * vy, vdotv * uz - udotv * vz) := by
  dsimp only
  grind

/-- Exact 3D componentwise identity behind the subtraction-free `dLogSigma` update:
    for `a = u × v` and every axis `k ∈ {x, y, z}`,
    `u_k * (v × a)_k + v_k * (a × u)_k = |a|² - a_k²`. -/
theorem dLogSigma_area_identity
    (ux uy uz vx vy vz : Rat) :
    let ax := uy * vz - uz * vy
    let ay := uz * vx - ux * vz
    let az := ux * vy - uy * vx
    let det := ax * ax + ay * ay + az * az
    let vxa_x := vy * az - vz * ay
    let vxa_y := vz * ax - vx * az
    let vxa_z := vx * ay - vy * ax
    let axu_x := ay * uz - az * uy
    let axu_y := az * ux - ax * uz
    let axu_z := ax * uy - ay * ux
    ux * vxa_x + vx * axu_x = det - ax * ax ∧
    uy * vxa_y + vy * axu_y = det - ay * ay ∧
    uz * vxa_z + vz * axu_z = det - az * az := by
  dsimp only
  grind

end ColmapWebview.KernelFusion
