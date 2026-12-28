/-!
# Memory & Concurrency Safety Formalization

Pure Lean 4.37.1 (zero external dependencies) formalizations of:
1. `GpuJobLock` mutual exclusion state machine (matching `src/utils/gpuJobLock.ts`,
   extended with `keystone`).
2. `LoadGeneration` staleness guard.
3. `CacheManager` priority-ordered eviction, DAG dependency ordering, and bounded LRU
   (matching `src/cache/CacheManager.ts`).
4. `GaussianSceneHandle` refcounted borrow/dispose state machine
   (matching `src/splat/training/resident.ts`).
-/

namespace ColmapWebview.MemoryAndConcurrency

/-! ## 1. `GpuJobLock` Mutual Exclusion -/

inductive GpuJobKind where
  | sfm | training | keystone
  deriving Repr, DecidableEq

structure GpuJobToken where
  kind : GpuJobKind
  id : Nat
  deriving Repr, DecidableEq

structure GpuJobLockState where
  active : Option GpuJobToken
  nextId : Nat
  deriving Repr, DecidableEq

def GpuJobLockState.empty : GpuJobLockState := ⟨none, 0⟩

/-- Invariant: any currently held token has ID strictly below `nextId`. -/
def GpuJobLockState.WellFormed (s : GpuJobLockState) : Prop :=
  ∀ tok, s.active = some tok → tok.id < s.nextId

def acquire (s : GpuJobLockState) (kind : GpuJobKind) : GpuJobLockState × Option GpuJobToken :=
  match s.active with
  | some _ => (s, none)
  | none =>
    let tok : GpuJobToken := ⟨kind, s.nextId⟩
    (⟨some tok, s.nextId + 1⟩, some tok)

def release (s : GpuJobLockState) (tok : GpuJobToken) : GpuJobLockState × Bool :=
  match s.active with
  | some holder =>
    if holder = tok then (⟨none, s.nextId⟩, true)
    else (s, false)
  | none => (s, false)

inductive LockOp where
  | acquire (kind : GpuJobKind)
  | release (tok : GpuJobToken)

def applyOp (s : GpuJobLockState) : LockOp → GpuJobLockState
  | .acquire k => (acquire s k).1
  | .release tok => (release s tok).1

def runTrace (s : GpuJobLockState) : List LockOp → GpuJobLockState
  | [] => s
  | op :: rest => runTrace (applyOp s op) rest

theorem empty_wellFormed : GpuJobLockState.empty.WellFormed := by
  intro tok h; simp [GpuJobLockState.empty] at h

theorem acquire_preserves_wellFormed (s : GpuJobLockState) (k : GpuJobKind)
    (hwf : s.WellFormed) :
    (acquire s k).1.WellFormed := by
  unfold acquire
  split
  · exact hwf
  · intro tok h
    simp only [Option.some.injEq] at h
    subst h
    simp only
    omega

theorem release_preserves_wellFormed (s : GpuJobLockState) (tok : GpuJobToken)
    (hwf : s.WellFormed) :
    (release s tok).1.WellFormed := by
  unfold release
  split
  · split
    · intro t h; simp at h
    · exact hwf
  · exact hwf

theorem runTrace_wellFormed (ops : List LockOp) :
    (runTrace GpuJobLockState.empty ops).WellFormed := by
  have hgen : ∀ (s : GpuJobLockState) (os : List LockOp),
      s.WellFormed → (runTrace s os).WellFormed := by
    intro s os
    induction os generalizing s with
    | nil => exact id
    | cons op rest ih =>
      intro hwf
      apply ih
      cases op with
      | acquire k => exact acquire_preserves_wellFormed s k hwf
      | release t => exact release_preserves_wellFormed s t hwf
  exact hgen GpuJobLockState.empty ops empty_wellFormed

/-- Mutual exclusion: at most one exclusive job can hold the lock at any reachable state. -/
theorem mutual_exclusion (ops : List LockOp) (t1 t2 : GpuJobToken)
    (h1 : (runTrace GpuJobLockState.empty ops).active = some t1)
    (h2 : (runTrace GpuJobLockState.empty ops).active = some t2) :
    t1 = t2 := by
  rw [h1] at h2
  exact Option.some.inj h2

/-- Acquiring while the lock is held fails and leaves the state completely unchanged. -/
theorem acquire_while_held_fails (s : GpuJobLockState) (holder : GpuJobToken) (k : GpuJobKind)
    (hheld : s.active = some holder) :
    acquire s k = (s, none) := by
  simp [acquire, hheld]

/-- Releasing with a stale/wrong token is a strict no-op and returns `false`. -/
theorem release_stale_is_noop (s : GpuJobLockState) (holder stale : GpuJobToken)
    (hheld : s.active = some holder) (hne : stale ≠ holder) :
    release s stale = (s, false) := by
  have hne' : holder ≠ stale := Ne.symm hne
  simp [release, hheld, hne']

/-- Releasing when idle is a strict no-op and returns `false`. -/
theorem release_when_idle_is_noop (s : GpuJobLockState) (tok : GpuJobToken)
    (hidle : s.active = none) :
    release s tok = (s, false) := by
  simp [release, hidle]

/-- Token IDs monotonically increase across all lock operations. -/
theorem nextId_mono_trace (s : GpuJobLockState) (ops : List LockOp) :
    s.nextId ≤ (runTrace s ops).nextId := by
  induction ops generalizing s with
  | nil => exact Nat.le_refl _
  | cons op rest ih =>
    have hstep : s.nextId ≤ (applyOp s op).nextId := by
      cases op with
      | acquire k =>
        simp only [applyOp, acquire]
        split
        · exact Nat.le_refl _
        · dsimp only; omega
      | release t =>
        simp only [applyOp, release]
        split
        · split <;> dsimp only <;> exact Nat.le_refl _
        · exact Nat.le_refl _
    exact Nat.le_trans hstep (ih (applyOp s op))

/-- A token released earlier can never match any future holder issued at or after `s.nextId`. -/
theorem released_token_cannot_release_future_holder
    (s : GpuJobLockState) (oldTok futureTok : GpuJobToken)
    (ops : List LockOp) (hreleased : oldTok.id < s.nextId)
    (hfuture : (runTrace s ops).active = some futureTok)
    (hfresh : s.nextId ≤ futureTok.id) :
    release (runTrace s ops) oldTok = (runTrace s ops, false) := by
  have hne : oldTok ≠ futureTok := by
    intro heq
    rw [heq] at hreleased
    omega
  exact release_stale_is_noop _ futureTok oldTok hfuture hne

/-! ## 2. `LoadGeneration` Staleness Guard -/

structure LoadState (α : Type) where
  gen : Nat
  value : Option α
  deriving Repr, DecidableEq

def bumpGen {α : Type} (s : LoadState α) : LoadState α :=
  { s with gen := s.gen + 1 }

def tryCommitLoad {α : Type} (s : LoadState α) (capturedGen : Nat) (v : α) : LoadState α × Bool :=
  if capturedGen = s.gen then ({ s with value := some v }, true)
  else (s, false)

theorem bumpGen_strictly_increases {α : Type} (s : LoadState α) :
    s.gen < (bumpGen s).gen := by
  simp [bumpGen]

/-- Any async commit captured at a stale generation (`capturedGen < currentGen`) is rejected
    and leaves the state untouched. -/
theorem stale_commit_rejected {α : Type} (s : LoadState α) (capturedGen : Nat) (v : α)
    (hstale : capturedGen < s.gen) :
    tryCommitLoad s capturedGen v = (s, false) := by
  have hne : capturedGen ≠ s.gen := Nat.ne_of_lt hstale
  simp [tryCommitLoad, hne]

/-- After `bumpGen`, committing with the previously captured generation always fails. -/
theorem bumped_invalidates_previous_capture {α : Type} (s : LoadState α) (v : α) :
    tryCommitLoad (bumpGen s) s.gen v = (bumpGen s, false) := by
  exact stale_commit_rejected (bumpGen s) s.gen v (bumpGen_strictly_increases s)

/-- A current-generation commit succeeds and installs `some v`. -/
theorem current_commit_succeeds {α : Type} (s : LoadState α) (v : α) :
    tryCommitLoad s s.gen v = ({ s with value := some v }, true) := by
  simp [tryCommitLoad]

/-! ## 3. `CacheManager` Priority Eviction, DAG Ordering & Bounded LRU -/

structure CacheItem where
  id : Nat
  priority : Nat   -- lower = evicted earlier (`TEXTURE=0 < BITMAP=10 < ... < ARCHIVE=50`)
  bytes : Nat
  pinned : Bool
  deriving Repr, DecidableEq

def totalBytes : List CacheItem → Nat
  | [] => 0
  | x :: rest => x.bytes + totalBytes rest

def evictableBytes : List CacheItem → Nat
  | [] => 0
  | x :: rest => (if x.pinned then 0 else x.bytes) + evictableBytes rest

theorem evictable_le_total (items : List CacheItem) :
    evictableBytes items ≤ totalBytes items := by
  induction items with
  | nil => simp [evictableBytes, totalBytes]
  | cons x rest ih =>
    simp only [evictableBytes, totalBytes]
    cases x.pinned <;> simp <;> omega

/-- Priority-ordered eviction carrying retained pinned bytes explicitly.
    Traverses items (assumed pre-sorted by priority) and drops unpinned items
    until `pinnedUsed + totalBytes remaining ≤ target`. -/
def evictWithPinned (target pinnedUsed : Nat) : List CacheItem → List CacheItem
  | [] => []
  | x :: rest =>
    if pinnedUsed + totalBytes (x :: rest) ≤ target then x :: rest
    else if x.pinned then x :: evictWithPinned target (pinnedUsed + x.bytes) rest
    else evictWithPinned target pinnedUsed rest

/-- Eviction never drops any pinned entry. -/
theorem evictWithPinned_preserves_pinned (target pinnedUsed : Nat) (items : List CacheItem) :
    ∀ x ∈ items, x.pinned = true → x ∈ evictWithPinned target pinnedUsed items := by
  induction items generalizing pinnedUsed with
  | nil => intro x hx; cases hx
  | cons head rest ih =>
    intro x hx hp
    simp only [evictWithPinned]
    split
    · exact hx
    · split
      · cases hx with
        | head => exact List.Mem.head _
        | tail _ hr => exact List.Mem.tail _ (ih (pinnedUsed + head.bytes) x hr hp)
      · rename_i hnotpin
        cases hx with
        | head =>
          rw [hp] at hnotpin
          simp at hnotpin
        | tail _ hr => exact ih pinnedUsed x hr hp

/-- Eviction never increases total bytes. -/
theorem evictWithPinned_bytes_le (target pinnedUsed : Nat) (items : List CacheItem) :
    totalBytes (evictWithPinned target pinnedUsed items) ≤ totalBytes items := by
  induction items generalizing pinnedUsed with
  | nil => simp [evictWithPinned, totalBytes]
  | cons x rest ih =>
    simp only [evictWithPinned]
    split
    · exact Nat.le_refl _
    · split
      · simp only [totalBytes]
        have := ih (pinnedUsed + x.bytes)
        omega
      · simp only [totalBytes]
        have := ih pinnedUsed
        omega

/-- Exact theorem: whenever evictable bytes cover the excess, `evictWithPinned`
    reaches `pinnedUsed + totalBytes ≤ target`. -/
theorem evictWithPinned_meets_budget (target pinnedUsed : Nat) (items : List CacheItem)
    (hcover : pinnedUsed + totalBytes items ≤ target + evictableBytes items) :
    pinnedUsed + totalBytes (evictWithPinned target pinnedUsed items) ≤ target := by
  induction items generalizing pinnedUsed with
  | nil =>
    simp only [evictWithPinned, totalBytes, evictableBytes] at *
    omega
  | cons x rest ih =>
    simp only [evictWithPinned]
    split
    · assumption
    · split
      · rename_i hpin
        simp only [totalBytes, evictableBytes, hpin, ↓reduceIte] at hcover ⊢
        have := ih (pinnedUsed + x.bytes) (by omega)
        omega
      · rename_i hnp
        have hfalse : x.pinned = false := Bool.eq_false_iff.mpr hnp
        simp only [totalBytes, evictableBytes, hfalse, Bool.false_eq_true, ↓reduceIte] at hcover ⊢
        exact ih pinnedUsed (by omega)

/-- DAG disposal order predicate: every dependency `d` appears strictly before `u`. -/
def RespectsDeps (deps : Nat → List Nat) (order : List Nat) : Prop :=
  ∀ u ∈ order, ∀ d ∈ deps u,
    order.idxOf d < order.idxOf u

/-- If `order` respects dependencies, disposing in list order never disposes a node
    while any of its dependencies remain pending in the suffix. -/
theorem respectsDeps_no_pending_dep (deps : Nat → List Nat) (order : List Nat)
    (hord : RespectsDeps deps order) :
    ∀ u ∈ order, ∀ d ∈ deps u,
      ∃ i, i < order.idxOf u ∧ order[i]? = some d := by
  intro u hu d hd
  have hlt := hord u hu d hd
  have hlen : order.idxOf d < order.length := by
    have hu_lt : order.idxOf u < order.length := List.idxOf_lt_length_iff.mpr hu
    omega
  refine ⟨order.idxOf d, hlt, ?_⟩
  simp [List.getElem?_eq_getElem hlen, List.getElem_idxOf]

/-- Bounded LRU cache (ordered most-recently-used at head, least-recently-used at tail). -/
structure LruCache where
  maxBytes : Nat
  entries : List (Nat × Nat)  -- `(key, bytes)`
  deriving Repr, DecidableEq

def lruBytes : List (Nat × Nat) → Nat
  | [] => 0
  | (_, b) :: rest => b + lruBytes rest

private theorem lruBytes_append (a b : List (Nat × Nat)) :
    lruBytes (a ++ b) = lruBytes a + lruBytes b := by
  induction a with
  | nil => simp [lruBytes]
  | cons _ rest ih => simp [lruBytes, ih]; omega

private theorem lruBytes_reverse (xs : List (Nat × Nat)) :
    lruBytes xs.reverse = lruBytes xs := by
  induction xs with
  | nil => rfl
  | cons _ rest ih =>
    simp [List.reverse_cons, lruBytes_append, ih, lruBytes]; omega

/-- Drop oldest (tail) entries from a reversed list until `lruBytes ≤ target`. -/
def trimOldestGo (target : Nat) : List (Nat × Nat) → List (Nat × Nat)
  | [] => []
  | x :: rest =>
    if lruBytes (x :: rest) ≤ target then (x :: rest).reverse
    else trimOldestGo target rest

def trimOldest (target : Nat) (entries : List (Nat × Nat)) : List (Nat × Nat) :=
  trimOldestGo target entries.reverse

theorem trimOldestGo_bytes_le (target : Nat) (rev : List (Nat × Nat)) :
    lruBytes (trimOldestGo target rev) ≤ target := by
  induction rev with
  | nil => simp [trimOldestGo, lruBytes]
  | cons x rest ih =>
    simp only [trimOldestGo]
    split
    · rename_i h
      rw [lruBytes_reverse]
      exact h
    · exact ih

theorem trimOldest_bytes_le (target : Nat) (entries : List (Nat × Nat)) :
    lruBytes (trimOldest target entries) ≤ target :=
  trimOldestGo_bytes_le target entries.reverse

/-- Admitting a new entry whose size fits within `maxBytes` always preserves
    the global bound `usedBytes ≤ maxBytes`. -/
def lruAdmit (c : LruCache) (key bytes : Nat) : LruCache :=
  if bytes > c.maxBytes then c
  else
    let kept := trimOldest (c.maxBytes - bytes) c.entries
    { c with entries := (key, bytes) :: kept }

theorem lruAdmit_preserves_bound (c : LruCache) (key bytes : Nat)
    (hbound : lruBytes c.entries ≤ c.maxBytes) :
    lruBytes (lruAdmit c key bytes).entries ≤ c.maxBytes := by
  unfold lruAdmit
  split
  · exact hbound
  · rename_i hfits
    simp only [lruBytes]
    have htrim := trimOldest_bytes_le (c.maxBytes - bytes) c.entries
    omega

/-! ## 4. `GaussianSceneHandle` Refcounted Borrow & Dispose -/

structure SceneHandleState where
  borrowerCount : Nat
  pendingDispose : Bool
  destroyed : Bool
  deriving Repr, DecidableEq

def SceneHandleState.init : SceneHandleState := ⟨0, false, false⟩

/-- Safety & liveness invariant:
    1. Zero use-after-destroy: active borrowers imply the scene is not destroyed.
    2. Eventual destruction: pending dispose with zero borrowers implies destroyed.
    3. Destruction only occurs after dispose has been requested. -/
def SceneHandleState.WellFormed (s : SceneHandleState) : Prop :=
  (s.borrowerCount > 0 → s.destroyed = false) ∧
  (s.pendingDispose = true ∧ s.borrowerCount = 0 → s.destroyed = true) ∧
  (s.destroyed = true → s.pendingDispose = true)

def acquireBorrowed (s : SceneHandleState) : SceneHandleState × Bool :=
  if !s.pendingDispose && !s.destroyed then
    ({ s with borrowerCount := s.borrowerCount + 1 }, true)
  else (s, false)

def releaseScene (s : SceneHandleState) : SceneHandleState :=
  let nextCount := s.borrowerCount - 1
  let nextDestroyed := s.destroyed || (s.pendingDispose && decide (nextCount = 0))
  { s with borrowerCount := nextCount, destroyed := nextDestroyed }

def disposeScene (s : SceneHandleState) : SceneHandleState :=
  if s.destroyed || s.pendingDispose then s
  else if s.borrowerCount = 0 then { s with pendingDispose := true, destroyed := true }
  else { s with pendingDispose := true }

inductive SceneHandleOp where
  | acquireBorrowed
  | release
  | dispose

def applySceneOp (s : SceneHandleState) : SceneHandleOp → SceneHandleState
  | .acquireBorrowed => (acquireBorrowed s).1
  | .release => releaseScene s
  | .dispose => disposeScene s

def runSceneTrace (s : SceneHandleState) : List SceneHandleOp → SceneHandleState
  | [] => s
  | op :: rest => runSceneTrace (applySceneOp s op) rest

theorem sceneHandle_init_wellFormed : SceneHandleState.init.WellFormed := by
  simp [SceneHandleState.WellFormed, SceneHandleState.init]

theorem acquireBorrowed_preserves_wellFormed (s : SceneHandleState)
    (hwf : s.WellFormed) :
    (acquireBorrowed s).1.WellFormed := by
  unfold acquireBorrowed
  split
  · rename_i h
    simp only [Bool.and_eq_true, Bool.not_eq_true'] at h
    refine ⟨fun _ => h.2, ?_, ?_⟩
    · intro hp; simp [h.1] at hp
    · intro hd; simp [h.2] at hd
  · exact hwf

theorem releaseScene_preserves_wellFormed (s : SceneHandleState)
    (hwf : s.WellFormed) :
    (releaseScene s).WellFormed := by
  simp only [SceneHandleState.WellFormed, releaseScene] at *
  refine ⟨?_, ?_, ?_⟩
  · intro hpos
    have hprev : s.borrowerCount > 0 := by omega
    have hnd := hwf.1 hprev
    have hne : s.borrowerCount - 1 ≠ 0 := by omega
    simp [hnd, hne]
  · intro ⟨hp, hz⟩
    simp [hp, hz]
  · intro hd
    simp only [Bool.or_eq_true, Bool.and_eq_true, decide_eq_true_eq] at hd
    cases hd with
    | inl h => exact hwf.2.2 h
    | inr h => exact h.1

theorem disposeScene_preserves_wellFormed (s : SceneHandleState)
    (hwf : s.WellFormed) :
    (disposeScene s).WellFormed := by
  unfold disposeScene
  split
  · exact hwf
  · split
    · rename_i _ hz
      simp [SceneHandleState.WellFormed, hz]
    · rename_i hne hnz
      simp only [Bool.or_eq_true, not_or] at hne
      simp only [SceneHandleState.WellFormed]
      refine ⟨fun _ => ?_, fun ⟨_, hz⟩ => absurd hz hnz, fun hd => ?_⟩
      · exact Bool.eq_false_iff.mpr hne.1
      · exact absurd (by simp [hd]) hne.1

theorem sceneHandle_trace_wellFormed (ops : List SceneHandleOp) :
    (runSceneTrace SceneHandleState.init ops).WellFormed := by
  have hgen : ∀ (s : SceneHandleState) (os : List SceneHandleOp),
      s.WellFormed → (runSceneTrace s os).WellFormed := by
    intro s os
    induction os generalizing s with
    | nil => exact id
    | cons op rest ih =>
      intro hwf
      apply ih
      cases op with
      | acquireBorrowed => exact acquireBorrowed_preserves_wellFormed s hwf
      | release => exact releaseScene_preserves_wellFormed s hwf
      | dispose => exact disposeScene_preserves_wellFormed s hwf
  exact hgen SceneHandleState.init ops sceneHandle_init_wellFormed

/-- Zero use-after-destroy across every reachable `GaussianSceneHandle` trace. -/
theorem sceneHandle_no_use_after_destroy (ops : List SceneHandleOp) :
    let s := runSceneTrace SceneHandleState.init ops
    s.borrowerCount > 0 → s.destroyed = false :=
  (sceneHandle_trace_wellFormed ops).1

/-- Eventual destruction across every reachable `GaussianSceneHandle` trace. -/
theorem sceneHandle_eventual_destruction (ops : List SceneHandleOp) :
    let s := runSceneTrace SceneHandleState.init ops
    s.pendingDispose = true ∧ s.borrowerCount = 0 → s.destroyed = true :=
  (sceneHandle_trace_wellFormed ops).2.1

/-- Calling `dispose` when no borrower holds the scene destroys it immediately. -/
theorem sceneHandle_dispose_destroys_when_idle (s : SceneHandleState)
    (hwf : s.WellFormed) (hidle : s.borrowerCount = 0) :
    (disposeScene s).destroyed = true := by
  unfold disposeScene
  split
  · rename_i h
    simp only [Bool.or_eq_true] at h
    cases h with
    | inl hd => exact hd
    | inr hp => exact hwf.2.1 ⟨hp, hidle⟩
  · simp

/-- Releasing the final borrower when `pendingDispose = true` destroys the scene. -/
theorem sceneHandle_final_release_destroys (s : SceneHandleState)
    (hp : s.pendingDispose = true) (hlast : s.borrowerCount = 1) :
    (releaseScene s).destroyed = true := by
  simp [releaseScene, hp, hlast]

/-- No new borrow can be acquired once `pendingDispose` or `destroyed` is set. -/
theorem sceneHandle_acquire_after_dispose_fails (s : SceneHandleState)
    (hclosed : s.pendingDispose = true ∨ s.destroyed = true) :
    acquireBorrowed s = (s, false) := by
  unfold acquireBorrowed
  cases hclosed with
  | inl hp => simp [hp]
  | inr hd => simp [hd]

/-! ## 5. `MatchSession` GPU→CPU Fallback State Machine (`src/sfm/matchSession.ts`) -/

/-- Abstract fallback state for `createMatchSession` (with CPU fallback enabled). -/
structure MatchSessionState where
  gpuFailed : Bool
  inFlightGpu : Nat
  pendingCpu : Nat
  cpuActive : Bool
  deriving Repr, DecidableEq

def MatchSessionState.init (hasWebGpu : Bool) : MatchSessionState :=
  { gpuFailed := !hasWebGpu
    inFlightGpu := 0
    pendingCpu := 0
    cpuActive := false }

/-- Invariant: whenever CPU fallback work is queued, at least one CPU worker is active.
    In particular, no reachable state can stall with `inFlightGpu = 0 ∧ pendingCpu > 0 ∧ cpuActive = false`. -/
def MatchSessionState.WellFormed (s : MatchSessionState) : Prop :=
  s.pendingCpu > 0 → s.cpuActive = true

inductive MatchSessionOp where
  | enqueueGpu
  | enqueueCpu
  | gpuSucceed
  | gpuFailTask
  | gpuFailInit
  | cpuFinishTask
  | cpuWorkerExit
  | drainPendingToCpu (n : Nat)
  deriving Repr, DecidableEq

/-- Wave 10 fixed transition rules: every failing GPU task or drain pushes onto
    `pendingCpu` and activates CPU fallback (`cpuActive := true`) whenever `pendingCpu > 0`. -/
def stepMatchSession (s : MatchSessionState) : MatchSessionOp → MatchSessionState
  | .enqueueGpu =>
    if s.gpuFailed then s
    else { s with inFlightGpu := s.inFlightGpu + 1 }
  | .enqueueCpu =>
    { s with pendingCpu := s.pendingCpu + 1, cpuActive := true }
  | .gpuSucceed =>
    if s.inFlightGpu = 0 then s
    else { s with inFlightGpu := s.inFlightGpu - 1 }
  | .gpuFailTask =>
    if s.inFlightGpu = 0 then s
    else
      { gpuFailed := true
        inFlightGpu := s.inFlightGpu - 1
        pendingCpu := s.pendingCpu + 1
        cpuActive := true }
  | .gpuFailInit =>
    { s with
      gpuFailed := true
      cpuActive := s.cpuActive || decide (s.pendingCpu > 0) }
  | .cpuFinishTask =>
    if s.cpuActive && decide (s.pendingCpu > 0) then
      let nextPending := s.pendingCpu - 1
      { s with pendingCpu := nextPending, cpuActive := decide (nextPending > 0) }
    else s
  | .cpuWorkerExit =>
    { s with cpuActive := decide (s.pendingCpu > 0) }
  | .drainPendingToCpu n =>
    let nextPending := s.pendingCpu + n
    { s with
      gpuFailed := true
      pendingCpu := nextPending
      cpuActive := s.cpuActive || decide (nextPending > 0) }

def runMatchSession (s : MatchSessionState) : List MatchSessionOp → MatchSessionState
  | [] => s
  | op :: rest => runMatchSession (stepMatchSession s op) rest

theorem matchSession_init_wellFormed (hasWebGpu : Bool) :
    (MatchSessionState.init hasWebGpu).WellFormed := by
  intro hp
  simp [MatchSessionState.init] at hp

theorem stepMatchSession_preserves_wellFormed (s : MatchSessionState) (op : MatchSessionOp)
    (hwf : s.WellFormed) :
    (stepMatchSession s op).WellFormed := by
  cases op with
  | enqueueGpu =>
    simp only [stepMatchSession]
    split
    · exact hwf
    · exact hwf
  | enqueueCpu =>
    intro _
    simp [stepMatchSession]
  | gpuSucceed =>
    simp only [stepMatchSession]
    split
    · exact hwf
    · exact hwf
  | gpuFailTask =>
    simp only [stepMatchSession]
    split
    · exact hwf
    · intro _; rfl
  | gpuFailInit =>
    intro hp
    simp only [stepMatchSession] at hp ⊢
    simp [hp]
  | cpuFinishTask =>
    simp only [stepMatchSession]
    split
    · intro hp
      simp only [decide_eq_true_eq]
      exact hp
    · exact hwf
  | cpuWorkerExit =>
    intro hp
    simp only [stepMatchSession] at hp ⊢
    simp [hp]
  | drainPendingToCpu n =>
    intro hp
    simp only [stepMatchSession] at hp ⊢
    simp [hp]

theorem matchSession_trace_wellFormed (hasWebGpu : Bool) (ops : List MatchSessionOp) :
    (runMatchSession (MatchSessionState.init hasWebGpu) ops).WellFormed := by
  have hgen : ∀ (s : MatchSessionState) (os : List MatchSessionOp),
      s.WellFormed → (runMatchSession s os).WellFormed := by
    intro s os
    induction os generalizing s with
    | nil => exact id
    | cons op rest ih =>
      intro hwf
      exact ih (stepMatchSession s op) (stepMatchSession_preserves_wellFormed s op hwf)
  exact hgen (MatchSessionState.init hasWebGpu) ops (matchSession_init_wellFormed hasWebGpu)

/-- No deadlock: no reachable `MatchSession` state has
    `inFlightGpu = 0 ∧ pendingCpu > 0 ∧ cpuActive = false`. -/
theorem matchSession_no_deadlock (hasWebGpu : Bool) (ops : List MatchSessionOp) :
    let s := runMatchSession (MatchSessionState.init hasWebGpu) ops
    ¬ (s.inFlightGpu = 0 ∧ s.pendingCpu > 0 ∧ s.cpuActive = false) := by
  intro s ⟨_, hp, hfalse⟩
  have hactive : s.cpuActive = true := matchSession_trace_wellFormed hasWebGpu ops hp
  rw [hactive] at hfalse
  contradiction

/-- Failing an in-flight GPU task always re-queues it onto `pendingCpu`,
    marks `gpuFailed = true`, and ensures `cpuActive = true`. -/
theorem matchSession_gpuFailTask_activates_cpu (s : MatchSessionState)
    (hin : s.inFlightGpu > 0) :
    let s' := stepMatchSession s .gpuFailTask
    s'.gpuFailed = true ∧ s'.pendingCpu = s.pendingCpu + 1 ∧ s'.cpuActive = true := by
  have hne : s.inFlightGpu ≠ 0 := by omega
  simp [stepMatchSession, hne]

end ColmapWebview.MemoryAndConcurrency
