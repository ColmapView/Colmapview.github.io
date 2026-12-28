import ColmapWebview.Algebra

/-!
# Keystone Reconstruction & Optimization Invariants

Pure Lean 4.37.1 (zero external dependencies) formalizations of:
1. 3D point track integrity (`obs.length ≥ 2` and distinct image IDs).
2. Track merge observation conservation & weighted barycenter containment.
3. Bounded iterative refinement termination & monotonic early-stopping.
4. Rollback safety invariant (`commitOrRollback`).
5. 7-DoF `TWO_CAMS_FROM_WORLD` gauge uniqueness (full baseline & single camera-B axis).
6. LM trust-region descent monotonicity, invalid-observation rejection, & Soft-L1 robust loss properties.
-/

namespace ColmapWebview.Keystone

open ColmapWebview.Algebra

/-! ## 1. Track Integrity Invariant -/

structure TrackObs where
  imageId : Nat
  featureIdx : Nat
  deriving Repr, DecidableEq

structure Point3DTrack where
  id : Nat
  pos : Vec3
  obs : List TrackObs
  deriving Repr, DecidableEq

def TrackObs.imageIds (obs : List TrackObs) : List Nat :=
  obs.map (·.imageId)

def Point3DTrack.isValid (t : Point3DTrack) : Prop :=
  t.obs.length ≥ 2 ∧ (TrackObs.imageIds t.obs).Nodup

/-- `filterPoints` retains only tracks satisfying `isValid` and an optional extra predicate `p`. -/
def filterPoints (p : Point3DTrack → Bool) (tracks : List Point3DTrack) : List Point3DTrack :=
  tracks.filter fun t => decide (t.obs.length ≥ 2) && decide (TrackObs.imageIds t.obs).Nodup && p t

theorem filterPoints_preserves_integrity
    (p : Point3DTrack → Bool) (tracks : List Point3DTrack) :
    ∀ t ∈ filterPoints p tracks, t.isValid := by
  intro t ht
  simp only [filterPoints, List.mem_filter, Bool.and_eq_true, decide_eq_true_eq] at ht
  exact ht.2.1

/-! ## 2. Track Merge Observation Conservation & Weighted Barycenter -/

def weightedBarycenter1D (la lb xa xb : Rat) : Rat :=
  (la * xa + lb * xb) / (la + lb)

def weightedBarycenter3D (la lb : Rat) (xa xb : Vec3) : Vec3 :=
  ⟨weightedBarycenter1D la lb xa.x xb.x,
   weightedBarycenter1D la lb xa.y xb.y,
   weightedBarycenter1D la lb xa.z xb.z⟩

def mergeTracks (newId : Nat) (ta tb : Point3DTrack) : Point3DTrack :=
  { id := newId
    pos := weightedBarycenter3D (ta.obs.length : Rat) (tb.obs.length : Rat) ta.pos tb.pos
    obs := ta.obs ++ tb.obs }

/-- Merging two disjoint valid tracks conserves observation count exactly,
    maintains `length ≥ 2`, and preserves distinct image IDs. -/
theorem mergeTracks_conserves_and_valid (newId : Nat) (ta tb : Point3DTrack)
    (hva : ta.isValid) (hvb : tb.isValid)
    (hdisj : ∀ img, img ∈ TrackObs.imageIds ta.obs → img ∉ TrackObs.imageIds tb.obs) :
    let m := mergeTracks newId ta tb
    m.obs.length = ta.obs.length + tb.obs.length ∧ m.isValid := by
  intro m
  have hlen : m.obs.length = ta.obs.length + tb.obs.length := by
    simp [m, mergeTracks, List.length_append]
  refine ⟨hlen, ?_, ?_⟩
  · have ha := hva.1
    omega
  · simp only [m, mergeTracks, TrackObs.imageIds, List.map_append]
    exact List.nodup_append.mpr ⟨hva.2, hvb.2, fun a ha b hb heq => by
      subst heq
      exact hdisj a ha hb⟩

/-- Weighted barycenter lies in `[min(xa, xb), max(xa, xb)]` for non-negative weights
    with `la + lb > 0`. -/
theorem weightedBarycenter1D_in_interval (la lb xa xb : Rat)
    (hla : 0 ≤ la) (hlb : 0 ≤ lb) (hsum : 0 < la + lb) :
    min xa xb ≤ weightedBarycenter1D la lb xa xb ∧
    weightedBarycenter1D la lb xa xb ≤ max xa xb := by
  have hinv : 0 < (la + lb)⁻¹ := Rat.inv_pos.mpr hsum
  have hne : la + lb ≠ 0 := Rat.ne_of_gt hsum
  have hmin_a : min xa xb ≤ xa := by grind
  have hmin_b : min xa xb ≤ xb := by grind
  have hmax_a : xa ≤ max xa xb := by grind
  have hmax_b : xb ≤ max xa xb := by grind
  constructor
  · have hmul_a : la * min xa xb ≤ la * xa := rat_mul_le_mul_of_nonneg_left hmin_a hla
    have hmul_b : lb * min xa xb ≤ lb * xb := rat_mul_le_mul_of_nonneg_left hmin_b hlb
    have htot : min xa xb * (la + lb) ≤ la * xa + lb * xb := by
      have : min xa xb * (la + lb) = la * min xa xb + lb * min xa xb := by grind
      rw [this]; grind
    have := rat_mul_le_mul_of_nonneg_right htot (Rat.le_of_lt hinv)
    rw [Rat.mul_assoc, Rat.mul_inv_cancel (la + lb) hne] at this
    simpa [weightedBarycenter1D, Rat.div_def] using this
  · have hmul_a : la * xa ≤ la * max xa xb := rat_mul_le_mul_of_nonneg_left hmax_a hla
    have hmul_b : lb * xb ≤ lb * max xa xb := rat_mul_le_mul_of_nonneg_left hmax_b hlb
    have htot : la * xa + lb * xb ≤ max xa xb * (la + lb) := by
      have : max xa xb * (la + lb) = la * max xa xb + lb * max xa xb := by grind
      rw [this]; grind
    have := rat_mul_le_mul_of_nonneg_right htot (Rat.le_of_lt hinv)
    rw [Rat.mul_assoc, Rat.mul_inv_cancel (la + lb) hne] at this
    simpa [weightedBarycenter1D, Rat.div_def] using this

/-- 3D weighted barycenter lies in the axis-aligned bounding box of `(xa, xb)`. -/
theorem weightedBarycenter3D_in_box (la lb : Rat) (xa xb : Vec3)
    (hla : 0 ≤ la) (hlb : 0 ≤ lb) (hsum : 0 < la + lb) :
    let m := weightedBarycenter3D la lb xa xb
    (min xa.x xb.x ≤ m.x ∧ m.x ≤ max xa.x xb.x) ∧
    (min xa.y xb.y ≤ m.y ∧ m.y ≤ max xa.y xb.y) ∧
    (min xa.z xb.z ≤ m.z ∧ m.z ≤ max xa.z xb.z) :=
  ⟨weightedBarycenter1D_in_interval la lb xa.x xb.x hla hlb hsum,
   weightedBarycenter1D_in_interval la lb xa.y xb.y hla hlb hsum,
   weightedBarycenter1D_in_interval la lb xa.z xb.z hla hlb hsum⟩

/-! ## 3. Bounded Iterative Refinement Termination & Monotonic Early-Stopping -/

structure RefineResult (α : Type) where
  state : α
  stepsUsed : Nat
  deriving Repr

/-- Inner loop running at most `k` iterations with early stopping. -/
def runInner {α : Type} (step : α → α) (stop : α → Bool) (k : Nat) (s : α) : RefineResult α :=
  match k with
  | 0 => ⟨s, 0⟩
  | k' + 1 =>
    if stop s then ⟨s, 0⟩
    else
      let r := runInner step stop k' (step s)
      ⟨r.state, r.stepsUsed + 1⟩

/-- Outer loop running at most `numRounds` rounds, each running at most `numInner` iterations,
    stopping early when `stop` holds. -/
def runRounds {α : Type} (step : α → α) (stop : α → Bool)
    (numRounds numInner : Nat) (s : α) : RefineResult α :=
  match numRounds with
  | 0 => ⟨s, 0⟩
  | r' + 1 =>
    if stop s then ⟨s, 0⟩
    else
      let inner := runInner step stop numInner s
      let rest := runRounds step stop r' numInner inner.state
      ⟨rest.state, inner.stepsUsed + rest.stepsUsed⟩

theorem runInner_steps_le {α : Type} (step : α → α) (stop : α → Bool) (k : Nat) (s : α) :
    (runInner step stop k s).stepsUsed ≤ k := by
  induction k generalizing s with
  | zero => simp [runInner]
  | succ k' ih =>
    simp only [runInner]
    split
    · dsimp only; omega
    · have := ih (step s)
      dsimp only
      omega

/-- Exact upper bound: nested refinement terminates in at most `numRounds * numInner` steps. -/
theorem runRounds_steps_le {α : Type} (step : α → α) (stop : α → Bool)
    (numRounds numInner : Nat) (s : α) :
    (runRounds step stop numRounds numInner s).stepsUsed ≤ numRounds * numInner := by
  induction numRounds generalizing s with
  | zero => simp [runRounds]
  | succ r' ih =>
    simp only [runRounds]
    split
    · dsimp only; omega
    · have h1 := runInner_steps_le step stop numInner s
      have h2 := ih (runInner step stop numInner s).state
      dsimp only
      rw [Nat.succ_mul]
      omega

theorem runInner_obj_nonincreasing {α : Type} (step : α → α) (stop : α → Bool)
    (obj : α → Rat) (hmono : ∀ x, obj (step x) ≤ obj x) (k : Nat) (s : α) :
    obj (runInner step stop k s).state ≤ obj s := by
  induction k generalizing s with
  | zero => exact Rat.le_refl
  | succ k' ih =>
    simp only [runInner]
    split
    · exact Rat.le_refl
    · exact Rat.le_trans (ih (step s)) (hmono s)

/-- Monotonicity: if every step is non-increasing in `obj`, the final output
    never increases `obj`. -/
theorem runRounds_obj_nonincreasing {α : Type} (step : α → α) (stop : α → Bool)
    (obj : α → Rat) (hmono : ∀ x, obj (step x) ≤ obj x)
    (numRounds numInner : Nat) (s : α) :
    obj (runRounds step stop numRounds numInner s).state ≤ obj s := by
  induction numRounds generalizing s with
  | zero => exact Rat.le_refl
  | succ r' ih =>
    simp only [runRounds]
    split
    · exact Rat.le_refl
    · exact Rat.le_trans
        (ih (runInner step stop numInner s).state)
        (runInner_obj_nonincreasing step stop obj hmono numInner s)

/-! ## 4. Rollback Safety Invariant -/

structure Reconstruction where
  hasValidIntrinsics : Bool
  numPoints : Nat
  deriving Repr, DecidableEq

def Reconstruction.isValid (r : Reconstruction) : Prop :=
  r.hasValidIntrinsics = true ∧ r.numPoints > 0

def commitOrRollback (initial refined : Reconstruction) : Reconstruction :=
  if refined.hasValidIntrinsics && decide (refined.numPoints > 0) then refined
  else initial

/-- Whenever `initial` is valid, `commitOrRollback` always returns a valid reconstruction. -/
theorem commitOrRollback_safe (initial refined : Reconstruction)
    (hinit : initial.isValid) :
    (commitOrRollback initial refined).isValid := by
  simp only [commitOrRollback]
  split
  · rename_i h
    simp only [Bool.and_eq_true, decide_eq_true_eq] at h
    exact h
  · exact hinit

/-- If `refined` fails validity, `commitOrRollback` returns `initial` untouched. -/
theorem commitOrRollback_restores_initial (initial refined : Reconstruction)
    (hbad : ¬ refined.isValid) :
    commitOrRollback initial refined = initial := by
  simp only [commitOrRollback]
  split
  · rename_i h
    simp only [Bool.and_eq_true, decide_eq_true_eq] at h
    exact absurd h hbad
  · rfl

/-! ## 5. 7-DoF `TWO_CAMS_FROM_WORLD` Gauge Uniqueness -/

def normSq (v : Vec3) : Rat := v.x * v.x + v.y * v.y + v.z * v.z

/-- Orthogonal matrices preserve squared Euclidean norm. -/
theorem orthogonal_preserves_normSq (r : Mat3) (v : Vec3) (hOrth : r.IsOrthogonal) :
    normSq (Mat3.mulVec r v) = normSq v := by
  have h1 := hOrth.2
  cases r; cases v
  simp only [Mat3.mul, Mat3.transpose, Mat3.id, Mat3.mk.injEq] at h1
  rcases h1 with ⟨c00, c01, c02, _, c11, c12, _, _, c22⟩
  simp only [normSq, Mat3.mulVec]
  grind

/-- Fixing camera A pose `(R_A, t_A)` and camera B baseline distance `‖t_B - t_A‖² > 0`
    uniquely forces any Sim(3) gauge transformation `(s, R, t)` with `s > 0` to be the
    identity `(1, I, 0)`. -/
theorem two_cams_gauge_unique
    (s : Rat) (r ra : Mat3) (t ta tb : Vec3)
    (hs : 0 < s)
    (hRa : ra.IsOrthogonal)
    (hRotA : Mat3.mul ra r.transpose = ra)
    (hTransA : Vec3.sub (Vec3.scale s ta) (Mat3.mulVec (Mat3.mul ra r.transpose) t) = ta)
    (hDist : normSq (Vec3.sub (Vec3.scale s tb) (Vec3.scale s ta)) = normSq (Vec3.sub tb ta))
    (hBaseline : 0 < normSq (Vec3.sub tb ta)) :
    s = 1 ∧ r = Mat3.id ∧ t = ⟨0, 0, 0⟩ := by
  -- 1. Force `s = 1` from baseline distance preservation.
  have hScaleNorm :
      normSq (Vec3.sub (Vec3.scale s tb) (Vec3.scale s ta))
      = (s * s) * normSq (Vec3.sub tb ta) := by
    cases ta; cases tb; simp only [normSq, Vec3.sub, Vec3.scale]; grind
  rw [hScaleNorm] at hDist
  have hs2 : s * s = 1 := by
    have hne : normSq (Vec3.sub tb ta) ≠ 0 := Rat.ne_of_gt hBaseline
    have hmul : (s * s - 1) * normSq (Vec3.sub tb ta) = 0 := by grind
    cases Rat.mul_eq_zero.mp hmul with
    | inl h => grind
    | inr h => exact absurd h hne
  have hs1 : s = 1 := by
    have hfac : (s - 1) * (s + 1) = 0 := by grind
    cases Rat.mul_eq_zero.mp hfac with
    | inl h => grind
    | inr h => grind
  -- 2. Force `R = I` by left-multiplying `R_A * R^T = R_A` by `R_A^T`.
  have hRt : r.transpose = Mat3.id := by
    have := congrArg (Mat3.mul ra.transpose) hRotA
    rw [← Mat3.mul_assoc, hRa.2, Mat3.mul_id_left] at this
    exact this
  have hRid : r = Mat3.id := by
    have := congrArg Mat3.transpose hRt
    cases r; simp [Mat3.transpose, Mat3.id] at this ⊢; exact this
  -- 3. Force `t = 0` from `s t_A - R_A t = t_A` with `s = 1`.
  have ht0 : t = ⟨0, 0, 0⟩ := by
    rw [hRotA, hs1] at hTransA
    have hvec : Mat3.mulVec ra t = ⟨0, 0, 0⟩ := by
      have hx : (Vec3.sub (Vec3.scale 1 ta) (Mat3.mulVec ra t)).x = ta.x := congrArg Vec3.x hTransA
      have hy : (Vec3.sub (Vec3.scale 1 ta) (Mat3.mulVec ra t)).y = ta.y := congrArg Vec3.y hTransA
      have hz : (Vec3.sub (Vec3.scale 1 ta) (Mat3.mulVec ra t)).z = ta.z := congrArg Vec3.z hTransA
      simp only [Vec3.sub, Vec3.scale] at hx hy hz
      apply Vec3.ext_eq <;> grind
    have := congrArg (Mat3.mulVec ra.transpose) hvec
    rw [← Mat3.mulVec_mul, hRa.2, Mat3.mulVec_id] at this
    simpa [Mat3.mulVec, Rat.add_zero] using this
  exact ⟨hs1, hRid, ht0⟩

inductive Axis where
  | x | y | z
  deriving Repr, DecidableEq

def Axis.coord (a : Axis) (v : Vec3) : Rat :=
  match a with
  | .x => v.x
  | .y => v.y
  | .z => v.z

private theorem mat3_transpose_mul (a b : Mat3) :
    (Mat3.mul a b).transpose = Mat3.mul b.transpose a.transpose := by
  cases a; cases b
  simp only [Mat3.mul, Mat3.transpose, Mat3.mk.injEq]
  refine ⟨?_, ?_, ?_, ?_, ?_, ?_, ?_, ?_, ?_⟩ <;> grind

/-- Under Sim(3) `(s, R, t)` with orthogonal `R` and `R_A`, camera B's baseline vector
    `t_B - R_B R_A^T t_A` expressed in camera B's frame scales by `s` (translation `t`
    and rotation `R` both cancel identically). -/
theorem sim3_baseline_in_camB_scales
    (s : Rat) (r ra rb : Mat3) (t ta tb : Vec3)
    (hR : r.IsOrthogonal) (hRa : ra.IsOrthogonal) :
    let ra' := Mat3.mul ra r.transpose
    let ta' := Vec3.sub (Vec3.scale s ta) (Mat3.mulVec ra' t)
    let rb' := Mat3.mul rb r.transpose
    let tb' := Vec3.sub (Vec3.scale s tb) (Mat3.mulVec rb' t)
    Vec3.sub tb' (Mat3.mulVec (Mat3.mul rb' ra'.transpose) ta')
    = Vec3.scale s (Vec3.sub tb (Mat3.mulVec (Mat3.mul rb ra.transpose) ta)) := by
  intro ra' ta' rb' tb'
  have hrel : Mat3.mul rb' ra'.transpose = Mat3.mul rb ra.transpose := by
    simp only [rb', ra']
    rw [mat3_transpose_mul]
    have hrt : r.transpose.transpose = r := by cases r; rfl
    rw [hrt, Mat3.mul_assoc, ← Mat3.mul_assoc r.transpose r ra.transpose,
        hR.2, Mat3.mul_id_left]
  have hcancelT : Mat3.mul (Mat3.mul rb ra.transpose) ra' = rb' := by
    simp only [ra', rb']
    rw [← Mat3.mul_assoc, Mat3.mul_assoc rb ra.transpose ra, hRa.2, Mat3.mul_id_right]
  rw [hrel]
  simp only [tb', ta']
  rw [Mat3.mulVec_sub, Mat3.mulVec_scale, ← Mat3.mulVec_mul, hcancelT]
  cases tb; cases Mat3.mulVec (Mat3.mul rb ra.transpose) ta; cases Mat3.mulVec rb' t
  simp only [Vec3.sub, Vec3.scale, Vec3.mk.injEq]
  refine ⟨?_, ?_, ?_⟩ <;> grind

/-- Fixing camera A's full pose `(R_A, t_A)` AND a single nonzero coordinate
    `(t_B - R_B R_A^T t_A)[axis] ≠ 0` of camera B's baseline in camera B's frame
    uniquely forces any Sim(3) gauge transformation `(s, R, t)` to be `(1, I, 0)`. -/
theorem two_cams_single_axis_gauge_unique
    (axis : Axis) (s : Rat) (r ra rb : Mat3) (t ta tb : Vec3)
    (hR : r.IsOrthogonal)
    (hRa : ra.IsOrthogonal)
    (hRotA : Mat3.mul ra r.transpose = ra)
    (hTransA : Vec3.sub (Vec3.scale s ta) (Mat3.mulVec (Mat3.mul ra r.transpose) t) = ta)
    (hAxis :
      let ra' := Mat3.mul ra r.transpose
      let ta' := Vec3.sub (Vec3.scale s ta) (Mat3.mulVec ra' t)
      let rb' := Mat3.mul rb r.transpose
      let tb' := Vec3.sub (Vec3.scale s tb) (Mat3.mulVec rb' t)
      axis.coord (Vec3.sub tb' (Mat3.mulVec (Mat3.mul rb' ra'.transpose) ta'))
      = axis.coord (Vec3.sub tb (Mat3.mulVec (Mat3.mul rb ra.transpose) ta)))
    (hNonzero : axis.coord (Vec3.sub tb (Mat3.mulVec (Mat3.mul rb ra.transpose) ta)) ≠ 0) :
    s = 1 ∧ r = Mat3.id ∧ t = ⟨0, 0, 0⟩ := by
  -- 1. Force `s = 1` from the single nonzero coordinate of camera B's baseline.
  have hBase := sim3_baseline_in_camB_scales s r ra rb t ta tb hR hRa
  dsimp only at hBase hAxis
  rw [hBase] at hAxis
  have hcoordScale :
      ∀ (v : Vec3), axis.coord (Vec3.scale s v) = s * axis.coord v := by
    intro v; cases axis <;> rfl
  rw [hcoordScale] at hAxis
  have hs1 : s = 1 := by
    have hmul : (s - 1) * axis.coord (Vec3.sub tb (Mat3.mulVec (Mat3.mul rb ra.transpose) ta)) = 0 := by
      grind
    cases Rat.mul_eq_zero.mp hmul with
    | inl h => grind
    | inr h => exact absurd h hNonzero
  -- 2. Force `R = I` by left-multiplying `R_A * R^T = R_A` by `R_A^T`.
  have hRt : r.transpose = Mat3.id := by
    have := congrArg (Mat3.mul ra.transpose) hRotA
    rw [← Mat3.mul_assoc, hRa.2, Mat3.mul_id_left] at this
    exact this
  have hRid : r = Mat3.id := by
    have := congrArg Mat3.transpose hRt
    cases r; simp [Mat3.transpose, Mat3.id] at this ⊢; exact this
  -- 3. Force `t = 0` from `s t_A - R_A t = t_A` with `s = 1`.
  have ht0 : t = ⟨0, 0, 0⟩ := by
    rw [hRotA, hs1] at hTransA
    have hvec : Mat3.mulVec ra t = ⟨0, 0, 0⟩ := by
      have hx : (Vec3.sub (Vec3.scale 1 ta) (Mat3.mulVec ra t)).x = ta.x := congrArg Vec3.x hTransA
      have hy : (Vec3.sub (Vec3.scale 1 ta) (Mat3.mulVec ra t)).y = ta.y := congrArg Vec3.y hTransA
      have hz : (Vec3.sub (Vec3.scale 1 ta) (Mat3.mulVec ra t)).z = ta.z := congrArg Vec3.z hTransA
      simp only [Vec3.sub, Vec3.scale] at hx hy hz
      apply Vec3.ext_eq <;> grind
    have := congrArg (Mat3.mulVec ra.transpose) hvec
    rw [← Mat3.mulVec_mul, hRa.2, Mat3.mulVec_id] at this
    simpa [Mat3.mulVec, Rat.add_zero] using this
  exact ⟨hs1, hRid, ht0⟩

/-! ## 6. LM Trust-Region / Soft-L1 Descent Monotonicity -/

/-- Any accepted LM step (`actualReduction = obj cur - obj cand > 0`)
    strictly decreases the objective. -/
theorem lm_accepted_step_strict_descent (objCur objCand : Rat)
    (hAccept : objCur - objCand > 0) :
    objCand < objCur := by
  grind

/-- Total cost summed over observations currently marked valid. -/
def validObsCost {σ α : Type} (valid : σ → α → Bool) (cost : σ → α → Rat)
    (obs : List α) (s : σ) : Rat :=
  match obs with
  | [] => 0
  | o :: rest =>
    (if valid s o then cost s o else 0) + validObsCost valid cost rest s

/-- Guarded LM acceptance predicate: rejects any candidate that drops a
    previously-valid observation or fails to strictly decrease `validObsCost`. -/
def lmAcceptsValidStep {σ α : Type} (valid : σ → α → Bool) (cost : σ → α → Rat)
    (obs : List α) (cur cand : σ) : Bool :=
  obs.all (fun o => !valid cur o || valid cand o) &&
  decide (validObsCost valid cost obs cand < validObsCost valid cost obs cur)

def lmStepWithValidity {σ α : Type} (valid : σ → α → Bool) (cost : σ → α → Rat)
    (obs : List α) (cur cand : σ) : σ :=
  if lmAcceptsValidStep valid cost obs cur cand then cand else cur

/-- Rejecting steps where any previously-valid observation leaves the valid set
    guarantees that dropping observations can never masquerade as objective descent. -/
theorem lmStepWithValidity_rejects_dropped_obs {σ α : Type}
    (valid : σ → α → Bool) (cost : σ → α → Rat)
    (obs : List α) (cur cand : σ)
    (hdrop : ∃ o ∈ obs, valid cur o = true ∧ valid cand o = false) :
    lmStepWithValidity valid cost obs cur cand = cur := by
  obtain ⟨o, hmem, hcur, hcand⟩ := hdrop
  have hall : obs.all (fun x => !valid cur x || valid cand x) = false := by
    rw [List.all_eq_false]
    exact ⟨o, hmem, by simp [hcur, hcand]⟩
  simp [lmStepWithValidity, lmAcceptsValidStep, hall]

/-- Every guarded LM step either leaves the state unchanged (rejected) or preserves
    all previously-valid observations and strictly decreases `validObsCost`. -/
theorem lmStepWithValidity_preserves_valid_and_descends {σ α : Type}
    (valid : σ → α → Bool) (cost : σ → α → Rat)
    (obs : List α) (cur cand : σ) :
    let next := lmStepWithValidity valid cost obs cur cand
    next = cur ∨
    ((∀ o ∈ obs, valid cur o = true → valid next o = true) ∧
     validObsCost valid cost obs next < validObsCost valid cost obs cur) := by
  intro next
  dsimp only [next, lmStepWithValidity]
  split
  · rename_i hacc
    right
    simp only [lmAcceptsValidStep, Bool.and_eq_true, List.all_eq_true,
      Bool.or_eq_true, Bool.not_eq_true', decide_eq_true_eq] at hacc
    refine ⟨?_, hacc.2⟩
    intro o hmem hcur
    cases hacc.1 o hmem with
    | inl hfalse => rw [hcur] at hfalse; contradiction
    | inr hvalid => exact hvalid
  · left; rfl

/-- Rational characterization of Soft-L1 loss `φ(r) = √(1 + r²) - 1`:
    if `φ ≥ 0` and `(φ + 1)² = 1 + r²`, then `φ > 0 ↔ r ≠ 0` and
    `φ` is strictly increasing in `r²`. -/
theorem softL1_pos_iff_ne_zero (r phi : Rat)
    (hNonneg : 0 ≤ phi)
    (hEq : (phi + 1) * (phi + 1) = 1 + r * r) :
    0 < phi ↔ r ≠ 0 := by
  constructor
  · intro hp hr
    subst hr
    have : phi * (phi + 2) = 0 := by grind
    cases Rat.mul_eq_zero.mp this with
    | inl h => grind
    | inr h => grind
  · intro hr
    have hr2 : 0 < r * r := rat_mul_self_pos_of_ne_zero hr
    by_cases hp : 0 < phi
    · exact hp
    · have hz : phi = 0 := by grind
      subst hz; grind

theorem softL1_strict_mono (r1 r2 phi1 phi2 : Rat)
    (h1 : 0 ≤ phi1) (h2 : 0 ≤ phi2)
    (heq1 : (phi1 + 1) * (phi1 + 1) = 1 + r1 * r1)
    (heq2 : (phi2 + 1) * (phi2 + 1) = 1 + r2 * r2)
    (hlt : r1 * r1 < r2 * r2) :
    phi1 < phi2 := by
  by_cases h : phi1 < phi2
  · exact h
  · exfalso
    have hle : phi2 ≤ phi1 := by grind
    have hpos1 : 0 ≤ phi1 + 1 := by grind
    have hpos2 : 0 ≤ phi2 + 1 := by grind
    have hsq1 : (phi2 + 1) * (phi2 + 1) ≤ (phi2 + 1) * (phi1 + 1) :=
      rat_mul_le_mul_of_nonneg_left (by grind) hpos2
    have hsq2 : (phi2 + 1) * (phi1 + 1) ≤ (phi1 + 1) * (phi1 + 1) :=
      rat_mul_le_mul_of_nonneg_right (by grind) hpos1
    grind

/-! ## 7. Brown-Conrady Distortion Origin Identity & Pixel-Center Shift Involution -/

/-- Exact rational forward Brown-Conrady distortion matching
    `evalBrownConradyForward` in `src/utils/cameraUndistortion.ts`. -/
def brownConradyDistort
    (k1 k2 k3 k4 k5 k6 p1 p2 x y : Rat) : Rat × Rat :=
  let r2 := x * x + y * y
  let r4 := r2 * r2
  let r6 := r4 * r2
  let num := 1 + k1 * r2 + k2 * r4 + k3 * r6
  let den := 1 + k4 * r2 + k5 * r4 + k6 * r6
  let radial := num / den
  let xy2 := 2 * x * y
  (x * radial + p1 * xy2 + p2 * (r2 + 2 * x * x),
   y * radial + p1 * (r2 + 2 * y * y) + p2 * xy2)

/-- The rational Brown-Conrady denominator equals `1` at the optical origin `(0, 0)`
    for arbitrary coefficients `k4, k5, k6`. -/
theorem brownConrady_den_at_origin (k4 k5 k6 : Rat) :
    let r2 : Rat := 0 * 0 + 0 * 0
    let r4 : Rat := r2 * r2
    let r6 : Rat := r4 * r2
    1 + k4 * r2 + k5 * r4 + k6 * r6 = (1 : Rat) := by
  grind

/-- Origin identity: for arbitrary `k1, k2, k3, k4, k5, k6, p1, p2 : Rat`,
    forward Brown-Conrady distortion fixes `(0, 0)`. -/
theorem brownConrady_origin_identity
    (k1 k2 k3 k4 k5 k6 p1 p2 : Rat) :
    brownConradyDistort k1 k2 k3 k4 k5 k6 p1 p2 0 0 = (0, 0) := by
  simp only [brownConradyDistort]
  grind

/-- Pixel-center shift from integer/COLMAP top-left convention to pixel-center convention
    and back is an involution over `Rat`. -/
theorem pixelCenter_add_sub_half (x : Rat) :
    (x + (1 : Rat) / 2) - (1 : Rat) / 2 = x := by
  grind

/-- Pixel-center shift from pixel-center convention to top-left convention
    and back is an involution over `Rat`. -/
theorem pixelCenter_sub_add_half (x : Rat) :
    (x - (1 : Rat) / 2) + (1 : Rat) / 2 = x := by
  grind

/-- Combined pixel-center shift involution laws over `Rat`. -/
theorem pixelCenter_shift_involution (x : Rat) :
    (x + (1 : Rat) / 2) - (1 : Rat) / 2 = x ∧
    (x - (1 : Rat) / 2) + (1 : Rat) / 2 = x :=
  ⟨pixelCenter_add_sub_half x, pixelCenter_sub_add_half x⟩

end ColmapWebview.Keystone
