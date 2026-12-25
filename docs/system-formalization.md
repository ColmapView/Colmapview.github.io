# System Formalization: Memory, Concurrency & Wire Formats (`colmap-webview`)

This document specifies the runtime memory hierarchy, peak VRAM formulas, bounded cache
budgets, worker concurrency state machines, binary wire formats, and WGSL ↔ host ABI byte
tables for `colmap-webview`. Mathematical equations and numerical invariants live in
[`docs/math-formalization.md`](math-formalization.md).

---

## 1. Memory Hierarchy & Data-Transfer Calculus

### 1.1 Tier Inventory Across Execution Contexts

| Execution Context / Tier | Primary Assets | Ownership / Transfer Mechanism | Backing Store |
|---|---|---|---|
| **Main Thread (JS Heap)** | Zustand stores, `CacheManager` registries, thumbnail blob URLs, `BinaryWriter` export chunks, URL/VFS/ZIP file handles | `WeakMap` / `Map` LRU caches; `URL.revokeObjectURL()` on eviction | Browser JS heap |
| **OPFS Overlay (`sfm/`, `media/oriented/`)** | `SFMF` features, `SFMM`/`SFMB` matches, EXIF-baked upright JPEGs/PNGs, extracted video frames | `SyncAccessHandle` in workers; async `FileSystemFileHandle` on main thread; slice reads (`file.slice(32 + 23*N)`) | Origin Private File System |
| **OPFS Spatial / Compressed Paging** | Paged `.bin`/`.ply` point clouds, octree nodes, SPZ/SOG decoded column staging | `SpatialFile` synchronous read/write in worker; RAM fallback only if OPFS open fails | OPFS (or bounded RAM `<= cacheBytes`) |
| **WASM Heaps** | `websfm-core` / SIFT / RANSAC / BA, `gs-toolbox` SPZ/SOG decoders, TIFF/EXIF decoders | `TypedArray` copies across WASM linear memory; workers terminated on phase completion to reclaim non-shrinking WASM memory | Per-worker linear memory |
| **WebGPU Device (3DGS Trainer)** | `params`, `bands`, `projected`, `gradients`, `moments`, `bandMoments`, `history`, `coastTable`, `target`, photo cache pages, tile bins/sort scratch, preview buffers | Dedicated `GPUDevice` acquired via `GpuJobLock('training')`; `ctx.destroyScratch()` before handoff; `device.destroy()` on abort | GPU VRAM / unified memory |
| **WebGPU Device (Viewer)** | `ViewerGaussian` / SH buffers, radix sort keys/histograms, `rgba16float` offscreen target, PSNR/SSIM tile targets | Shared viewer device; cooperative handoff from trainer when compatible | GPU VRAM / unified memory |
| **WebGPU Device (SfM GPU Matcher)** | Resident descriptor LRU (`desc` + `norm` `f32` buffers), tile match output staging | Ephemeral `matchGpu.worker.ts`; **always** terminated in `finally` to free VRAM immediately | GPU VRAM / unified memory |
| **WebGL / Three.js Textures** | Camera frustum textures, undistortion GLSL shader targets, Spark splat textures | Managed via `CacheManager` priority `0` (`TEXTURE`) before `BITMAP` (`10`) and `BLOB_URL` (`20`) | GPU VRAM / driver pool |

### 1.2 Worker Families

| Worker Script | Pool / Lifecycle | Peak Responsibility |
|---|---|---|
| `src/sfm/detect.worker.ts` | Bounded group (`min(32, max(1, hw - 1))`); retired via `retireDetectWorkers()` | Image decode, EXIF/mask LUT, SIFT detection (`faintRetry` + `maxOrientations = 2` on `<= 1024 px`), in-flight `codebookSample`, direct OPFS `SFMF` write |
| `src/sfm/matchGpu.worker.ts` | Persistent streaming `MatchSession` across detection → VLAD retrieval → bridge repair; terminated in `finally` on completion/abort | WebGPU descriptor LRU (`384 MiB` target budget) + batched cosine/ratio matching (`GPU_PIPELINE_DEPTH = 8`) |
| `src/sfm/matchVerify.worker.ts` | Bounded group (`min(32, max(1, hw - 1))`); surplus retired via `retireSurplusCpuWorkers()` | WASM matching fallback, RANSAC/MAGSAC `F`/`H` verification, VLAD retrieval (`DEFAULT_RETRIEVAL_TOP_K = 20` + sequential backbone union), component bridge repair & low-degree rescue |
| `src/sfm/sfm.worker.ts` | Single active coordinator (+ Rayon pool via `startThreadPool` when `crossOriginIsolated`); terminated on abort | Incremental in-browser SfM (inspired by WebSfM) reconstruction, `seedFromModel`, live snapshots, multi-threaded Rayon WASM BA, Keystone refinement |
| `src/splat/training/trainingPhoto.worker.ts` | Up to `1..12` workers (`localPhotoWorkers`) | JPEG decode (WebCodecs or bitmap), resize, lens undistortion, packed RGBA target output |
| `src/splat/training/seed.worker.ts` | Ephemeral one-shot worker | k-d tree 3-NN sparse seeding (`seedGaussians`) with transferable `seeds` buffer |
| `src/splat/training/plyExport.worker.ts` | Ephemeral streaming worker | Recycles single 8 MiB transferable `ArrayBuffer` chunk to encode planar PLY `Blob` parts |
| `src/splat/pagedSplat.worker.ts` | Active while paging large splats | Octree/spatial paging for `.ply`, `.sog`, `.spz` |
| `src/splat/gaussianCloudLoader.worker.ts` | Active during load | Cloud decoding & batch packing into viewer buffers |

### 1.3 Whole-Buffer Transfer Guard
To prevent `DataCloneError` or unintended partial-view detachment when transferring `TypedArray` backing buffers via `postMessage(msg, [view.buffer])`, transfers are guarded by:
```ts
view.byteOffset === 0 && view.byteLength === view.buffer.byteLength
```
(See `src/sfm/workerPool.ts` `runDetect` for `maskLut`.) Non-owning views or subarrays are copied or passed without transfer. `BinaryWriter.toBlob()` produces an immutable snapshot backed by `toArrayBuffer()`, leaving the writer safe for continued writes or repeated calls.

### 1.4 Peak VRAM Formulas

Let $N$ be Gaussian capacity (`capacity`), $P_{\max} = \max_k (W_k H_k)$ be the largest training image pixel count, $T_{\max} = \max_k \lceil W_k / 16 \rceil \lceil H_k / 16 \rceil$ be the maximum 16×16 tile count, $M_{\text{pairs}}$ be the tile-splat pair pool size, and $B_{\text{photo}}$ be `trainingPhotoBytes()`.

#### 3DGS Trainer Peak VRAM
$$\begin{aligned}
V_{\text{train}}(N, P_{\max}, T_{\max}) &= \underbrace{N \cdot (64_{\text{params}} + 96_{\text{bands}} + 48_{\text{projected}} + 64_{\text{grad}} + 64_{\text{moments}} + 96_{\text{bandMom}} + 40_{\text{history}})}_{472\,N\text{ B (finalized packed History; }480\,N\text{ B pre-pack)}} \\
&\quad + \underbrace{99 \cdot 56_{\text{coast}}}_{5{,}544\text{ B}} + \underbrace{3{,}096_{\text{growth}} + 144_{\text{frame}} + 28_{\text{stats}}}_{3{,}268\text{ B}} \\
&\quad + \underbrace{4 P_{\max} + 12 P_{\max} + 36 P_{\max}}_{52\,P_{\max}\text{ B (target + image + SSIM maps)}} + \underbrace{B_{\text{photo}}}_{\text{resident/scratch photo pages}} \\
&\quad + \underbrace{M_{\text{pairs}} \cdot 16_{\text{pairs+scratch}} + 64\,T_{\max} \cdot 32_{\text{Ray}}}_{\text{tile binning + backward rays}} + V_{\text{preview}}(N)
\end{aligned}$$
where $V_{\text{preview}}(N) = N \cdot (64_{\text{ViewerGaussian}} + 96_{\text{sh}}) = 160\,N$ B when live preview is enabled.
Capacity is bounded by:
$$N \le \min\!\left(1{,}850{,}000,\; \left\lfloor \frac{\min(4 \cdot B_{\text{cache}},\; L_{\text{binding}},\; L_{\text{buffer}})}{160} \right\rfloor\right)$$
where `GAUSSIAN_BYTES = 160` ($40 \times 4$ B = `CORE_BYTES` 64 B + `SH_BYTES` 96 B).

#### WebGPU Viewer Peak VRAM
$$V_{\text{viewer}}(N, W, H) = \underbrace{160\,N}_{\text{ViewerGaussian + SH2}} + \underbrace{48\,N_{\text{vis}}}_{\text{SplatData}} + \underbrace{8\,N_{\text{sort}} \cdot 2}_{\text{radix ping-pong}} + \underbrace{8\,W H}_{\text{rgba16float target}} + V_{\text{tiles}}$$
(`rgba16float` = 8 B/pixel; eliminates 8-bit UNORM translucent-splat underflow.)

#### In-Browser SfM (Inspired by WebSfM) WebGPU Matcher Peak VRAM
$$V_{\text{sfm-match}} \le \min\!\left(B_{\text{gpu-budget}},\; 384\text{ MiB}\right) + V_{\text{pair-staging}}$$
Per cached image entry (Wave 1B/1C target budget `384 MiB`, pipeline depth `8`, dynamic concurrency `min(32, max(1, hw - 1))`):
$$\text{approxGpuEntryBytes}(n_{\text{kp}}, d) = \max(16, 4 n_{\text{kp}} d) + \max(16, 4 n_{\text{kp}})$$
Cache-block tile size for pair ordering:
$$\text{tileSize} = \operatorname{clamp}_{[8, 36]}\!\left(\left\lfloor \frac{0.85 \cdot B_{\text{eff}}}{2 \cdot \bar{B}_{\text{entry}}} \right\rfloor\right)$$

### 1.5 Bounded Cache, Eviction & Timing Budget Table

| Budget / Constant | Value | Scope / File | Notes |
|---|---:|---|---|
| `sceneBudget()` — `MOBILE` | `131,072` pts / `65,536` splats / `32 MiB` cache | `src/paging/policy.ts` | `deviceMemory <= 4` or mobile UA / touch-primary iPadOS |
| `sceneBudget()` — `DESKTOP` | `393,216` pts / `196,608` splats / `96 MiB` cache | `src/paging/policy.ts` | Default desktop tier |
| `sceneBudget()` — `WORKSTATION` | `1,048,576` pts / `393,216` splats / `192 MiB` cache | `src/paging/policy.ts` | `deviceMemory >= 8 && hardwareConcurrency >= 12` |
| `PAGED_POINT_BYTES` | `128 MiB` (`.bin`), `64 MiB` (text/PLY) | `src/paging/policy.ts` | Threshold switching to OPFS paging |
| `MAX_PREVIEW_POINTS` | `32,768` | `src/paging/policy.ts` | Streaming sparse preview cap |
| `trainingPhotoBytes()` | `4 * cacheBytes` (workstation) / `2 * cacheBytes` (other) | `src/splat/training/photoBudget.ts` | GPU packed RGBA photo cache budget |
| `DECODE_SCRATCH_BYTES` | `1 GiB` | `src/splat/training/photoBudget.ts` | Caps parallel `localPhotoWorkers` (`1..12`) |
| `DEFAULT_GPU_CACHE_BUDGET_BYTES` (Wave 1B/1C target) | `384 MiB` (min `16 MiB`, depth `8`) | `src/sfm/workerPool.ts` | Persistent streaming `MatchSession` WebGPU descriptor LRU |
| `DEFAULT_RETRIEVAL_TOP_K` (Wave 1B/1C) | `20` (+ sequential backbone union) | `src/sfm/` | VLAD retrieval top-$K$ before bridge repair & low-degree rescue |
| **Thumbnail LRU budget (finalized target)** | **`64 MiB`** (~75 KiB/thumb at 256px JPEG q=0.75) | `src/hooks/useThumbnail.ts` | Bounded LRU revoking oldest blob URLs on pressure |
| `DEFAULT_SNAPSHOT_INTERVAL_MS` (finalized) | `250 ms` | SfM live snapshots | Track 2/6 finalized responsiveness target |
| `REPORT_INTERVAL_MS` (finalized) | `50 ms` | `src/splat/training/train.ts` | Progress telemetry throttle |
| `PREVIEW_INTERVAL_MS` (finalized) | `100 ms` (10 Hz) | `src/splat/training/train.ts` | Live training preview frame cadence |
| `INTERACTIVE_BATCH_MS` (finalized) | `24 ms` | `src/splat/training/batchTiming.ts` | GPU batch target while previewing (`120 ms` headless, `200 ms` untimed wall) |
| `FULL_SH_UPGRADE_IDLE_MS` (finalized) | `250 ms` | `WebGpuSplatCanvasLayer.tsx` | Idle delay before promoting SH0 preview to full SH |
| `idleTimeout` (finalized) | `100 ms` | `src/hooks/useThumbnail.ts` | Thumbnail `requestIdleCallback` timeout |
| `settleDelay` (finalized) | `75 ms` | `useImageGalleryScrollSettle.ts` | Gallery scroll settle debounce |

---

## 2. Concurrency & State Machines

### 2.1 `GpuJobLock` Mutual Exclusion (`src/utils/gpuJobLock.ts`)

Opaque frozen token `{ kind }` guarantees a finishing or cancelled job can never release a lock owned by a newer job.

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> LockedSfm: "acquireGpuJob('sfm') -> tokenA"
    Idle --> LockedTraining: "acquireGpuJob('training') -> tokenB"
    LockedSfm --> LockedSfm: "acquireGpuJob(*) -> null (rejected)"
    LockedSfm --> LockedSfm: "releaseGpuJob(staleToken) -> false"
    LockedSfm --> Idle: "releaseGpuJob(tokenA) -> true"
    LockedTraining --> LockedTraining: "acquireGpuJob(*) -> null (rejected)"
    LockedTraining --> LockedTraining: "releaseGpuJob(staleToken) -> false"
    LockedTraining --> Idle: "releaseGpuJob(tokenB) -> true"
```

### 2.2 `LoadGeneration` Staleness Guard (`src/wasm/reconstructionLoadLifecycle.ts`)

Every `beginReconstructionLoad()` increments the monotonic `generation` counter and aborts the previous `AbortController`. `assertCurrent()` rejects stale continuations whenever `signal.aborted || token !== generation`.

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Loading: "beginReconstructionLoad() [gen++, new AbortController]"
    Loading --> Loading: "beginReconstructionLoad() [abort prev, gen++]"
    Loading --> Committed: "markReconstructionSceneCommitted(signal)"
    Loading --> Idle: "cancelPendingReconstructionLoad() [gen++, abort]"
    Loading --> Idle: "finish() [only if active === controller]"
    Committed --> Idle: "finish() / cancelPendingReconstructionLoad()"
    Committed --> Loading: "beginReconstructionLoad() [abort prev, gen++]"
```

### 2.3 `SfmWorkerPool` Streaming `MatchSession` & Backpressure (`src/sfm/workerPool.ts`)

In-browser SfM (inspired by WebSfM) reuses one persistent streaming `MatchSession` across detection → VLAD retrieval (`DEFAULT_RETRIEVAL_TOP_K = 20` unioned with sequential backbone) → component bridge repair & low-degree rescue, while overlapping in-flight `codebookSample` collection during detection.

```mermaid
flowchart LR
    Detect["Detect Pool (<= 32 workers, faintRetry, maxOrientations=2 <= 1024px)"] --> Sample["In-flight codebookSample"]
    Sample --> Pairs["Tile-Blocked Pairs (VLAD top-20 + seq backbone + bridge/rescue)"]
    Pairs --> Pin["Pin (idA, idB) in pinnedIds"]
    Pin --> DepthGate{"inFlight.size < 8?"}
    DepthGate -- "No (backpressure)" --> Wait["await Promise.race(inFlight)"]
    Wait --> DepthGate
    DepthGate -- "Yes" --> CheckLRU{"Resident in gpuResident (384 MiB)?"}
    CheckLRU -- "Hit" --> Touch["Touch LRU + reuse GPU buffer"]
    CheckLRU -- "Miss" --> Coalesce["Coalesce in-flight descriptor load"]
    Coalesce --> Evict["Mark resident + evict unpinned LRU"]
    Touch --> Dispatch["MatchSession.callGpu (max 3 retry attempts)"]
    Evict --> Dispatch
    Dispatch --> Needs{"resp.needs non-empty?"}
    Needs -- "Yes" --> Reload["High-pressure reload & retry"]
    Reload --> Dispatch
    Needs -- "No" --> Unpin["Unpin (idA, idB) + emit RawPairMatchResult"]
    Dispatch -- "Error / No WebGPU" --> Terminate["Terminate GPU worker (finally)"]
    Terminate --> WasmFallback["Fallback remaining pairs to WASM pool (Rayon BA if COI)"]
```

### 2.4 One-Click 3DGS Chaining Latch

Prevents double-launching 3DGS training or leaking `GpuJobLock` across the automated in-browser SfM (inspired by WebSfM) → COLMAP commit → 3DGS training transition.

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> RunningSfm: "User clicks Run (acquire 'sfm' token)"
    RunningSfm --> CommittingModel: "In-browser SfM done + commit (+0.5 shift)"
    RunningSfm --> Idle: "Error / Cancel (release 'sfm' token)"
    CommittingModel --> ChainingLatch: "Latch set + release 'sfm' token"
    ChainingLatch --> RunningTraining: "Acquire 'training' token + clear latch"
    ChainingLatch --> Idle: "Abort / LoadGeneration changed (clear latch)"
    RunningTraining --> HandedOff: "Export PLY + optional preview handoff"
    RunningTraining --> Idle: "Error / Cancel (destroy device, release token)"
    HandedOff --> Idle: "withTrainedSplat() + release 'training' token"
```

### 2.5 Keystone Iterative Refinement Loop (`src/sfm/keystone/`)

```mermaid
flowchart LR
    Init["Existing Model + Verified Pairs"] --> Graph["Correspondence Graph (planar if nH >= 0.9 * nE)"]
    Graph --> Round0["Round 0: Unposed PnP Registration"]
    Round0 --> Snapshot["Snapshot (poses, points3D)"]
    Snapshot --> Merge["Weighted-Barycenter Track Merge + BFS Completion"]
    Merge --> Triangulate["LO-RANSAC Multi-View DLT"]
    Triangulate --> Gauge["7-DoF TWO_CAMS_FROM_WORLD Gauge Fix"]
    Gauge --> BA["Soft-L1 LM Bundle Adjustment"]
    BA --> Accept{"Improved & finite?"}
    Accept -- "No" --> Rollback["Atomic Rollback to Snapshot"]
    Rollback --> Done["Emit Refined Model"]
    Accept -- "Yes" --> More{"Rounds left & converged == false?"}
    More -- "Yes" --> Snapshot
    More -- "No" --> Done
```

### 2.6 `CacheManager` Priority Eviction DAG (`src/cache/CacheManager.ts`, `src/cache/registerCaches.ts`)

`clearAll()` executes strict ascending priority buckets, running Kahn's topological sort on `dependsOn` edges within each bucket. Re-entry is guarded by `isClearing`, and `preserveZip: true` skips `zipCache`.

```mermaid
flowchart LR
    P0["Priority 0: TEXTURE (frustumTextures)"] --> P10["Priority 10: BITMAP (frustumBitmaps)"]
    P10 --> P20["Priority 20: BLOB_URL (thumbnails, maskedThumbnails)"]
    P20 --> P30["Priority 30: FILE_CACHE (sharedDecode, urlImages, videoFrames, urlMasks, zipImages, zipMasks, vfsImages, vfsMasks)"]
    P30 --> P40["Priority 40: STORE_STATE (floorPlaneStore, pointPickingStore, cameraStoreNavigation, uiStoreImageDetail)"]
    P40 --> P50["Priority 50: ARCHIVE (zipCache - skippable via preserveZip)"]
```

---

## 3. Binary Wire Formats & ABI Byte Tables

All multi-byte integer and floating-point fields across all wire formats and WGSL structs are **little-endian**.

### 3.1 `SFMF` v1 — Feature Record (`src/sfm/cache.ts`)

| Offset | Size (B) | Type | Field | Contract |
|---:|---:|---|---|---|
| `0` | `4` | `[u8; 4]` | `magic` | `'SFMF'` (`0x53 0x46 0x4d 0x46`) |
| `4` | `4` | `u32` | `version` | `1` |
| `8` | `4` | `u32` | `width` | Native image width |
| `12` | `4` | `u32` | `height` | Native image height |
| `16` | `8` | `f64` | `detectScale` | Must be finite |
| `24` | `4` | `u32` | `count` | Keypoint count $K$ |
| `28` | `4` | `u32` | `reserved` | `0` |
| `32` | `20K` | `f32[5K]` | `xyScaleRespAngle` | Stride 5: `(x, y, scale, response, angle)` |
| `32 + 20K` | `3K` | `u8[3K]` | `rgb` | Sampled RGB per keypoint |
| `32 + 23K` | `128K` | `u8[128K]` | `descriptorsU8` | Quantized RootSIFT (`round(512 * sqrt(d_j / L1))`) |

**Total length**: `32 + 151 * K` bytes. Descriptor-only slice read starts at `32 + 23 * K`.

### 3.2 `SFMM` v1 — Pair Match Record (`src/sfm/cache.ts`)

| Offset | Size (B) | Type | Field | Contract |
|---:|---:|---|---|---|
| `0` | `4` | `[u8; 4]` | `magic` | `'SFMM'` (`0x53 0x46 0x4d 0x4d`) |
| `4` | `4` | `u32` | `version` | `1` |
| `8` | `4` | `u32` | `inlierCount` | $M$ |
| `12` | `4` | `u32` | `hasF` | `0` or `1` (`M > 0` requires `hasF === 1`) |
| `16` | `4` | `u32` | `idALen` | UTF-8 byte length of `idA` |
| `20` | `4` | `u32` | `idBLen` | UTF-8 byte length of `idB` |
| `24` | `idALen + idBLen` | `utf8` | `idA`, `idB` | Canonical pair camera IDs |
| `24 + idsLen` | `pad` | `u8[pad]` | `zeroPad` | `(4 - (idsLen % 4)) % 4` zero bytes |
| `aligned` | `72 * hasF` | `f64[9]` | `F` | Row-major fundamental matrix (all finite) |
| `aligned + 72*hasF` | `8M` | `u32[2M]` | `inliers` | Interleaved `(idxA, idxB)` pairs |

### 3.3 `SFMB` v1 — Match Batch Record (`src/sfm/cache.ts`)

| Offset | Size (B) | Type | Field | Contract |
|---:|---:|---|---|---|
| `0` | `4` | `[u8; 4]` | `magic` | **Canonical `'SFMB'`** (`[0x53, 0x46, 0x4d, 0x42]`). Reader also accepts legacy little-endian `0x53464d42` (`'BMFS'` bytes) |
| `4` | `4` | `u32` LE | `version` | `1` |
| `8` | `4` | `u32` LE | `count` | Number of framed `SFMM` records |
| `12..` | variable | `[u32 len, u8[len]]*` | `records` | Length-prefixed `SFMM` records |

### 3.4 COLMAP `.bin` Formats (`src/parsers/colmapBinaryWriters.ts`, `cameras.ts`, `images.ts`, `points3d.ts`)

| File | Header | Per-Record Binary Layout (all LE) |
|---|---|---|
| `cameras.bin` | `u64 num_cameras` | `u32 camera_id`, `i32 model_id`, `u64 width`, `u64 height`, `f64[numParams(model_id)] params` |
| `images.bin` | `u64 num_images` | `u32 image_id`, `f64[4] qvec (w,x,y,z)`, `f64[3] tvec`, `u32 camera_id`, `cstr name (\0)`, `u64 num_points2D`, `num_points2D * (f64 x, f64 y, u64 point3D_id)` (`0xFFFFFFFFFFFFFFFFn` → `-1n`) |
| `points3D.bin` | `u64 num_points` | `u64 point3D_id`, `f64[3] xyz`, `u8[3] rgb`, `f64 error`, `u64 track_length`, `track_length * (u32 image_id, u32 point2D_idx)` |
| `rigs.bin` | `u64 num_rigs` | `u32 rig_id`, `u32 num_sensors`, `[i32 ref_type, u32 ref_id]`, non-ref sensors: `i32 type, u32 id, u8 has_pose, [f64[4] qvec, f64[3] tvec if has_pose]` |
| `frames.bin` | `u64 num_frames` | `u32 frame_id`, `u32 rig_id`, `f64[4] qvec`, `f64[3] tvec`, `u32 num_data_ids`, `num_data_ids * (i32 type, u32 id, u64 data_id)` |

### 3.5 Trained PLY, SOG & SPZ Formats
- **Trained PLY (`model.ts`, `gaussianPlyBatch.ts`)**: Standard binary little-endian `vertex` header containing `f32` properties: `x, y, z, nx, ny, nz, f_dc_0..2, f_rest_0..23 (SH degree 2, 24 floats), opacity (logit), scale_0..2 (log baked sigma), rot_0..3 (unit wxyz)`.
- **SOG (`sogBundle.ts`)**: ZIP container with `meta.json` (`version: 1|2`, `count`, `shBands`, `means`, `scales`, `quats`, `sh0`, optional `shN`) + WebP textures.
- **SPZ (`compressedPaging.ts`)**: Fixed header (`count` at `u32` offset `8`) followed by columnar attribute streams streamed in `8192`-row slices.

### 3.6 WGSL ↔ Host ABI Struct Byte Tables

All sizes verified against `src/splat/training/{kernels.ts,projection.wgsl,raster.ts,stereo.wgsl}` and `scripts/kernelverify/contracts.json`.

| Struct | Address Space | Align | Size (B) | Exact Field Byte Offsets |
|---|---|---:|---:|---|
| **`Camera`** (`stereo.wgsl`) | uniform | 16 | **80** | `right@0:vec4f`, `down@16:vec4f`, `forward@32:vec4f`, `lens@48:vec4f`, `size@64:vec2f`, `layer@72:i32`, `_pad@76:4B` |
| **`Rig`** (`stereo.wgsl`) | uniform | 16 | **272** | `anchor@0:Camera(80)`, `partner@80:Camera(80)`, `witness@160:Camera(80)`, `sphere@240:vec4f`, `grid@256:vec2u`, `start@264:u32`, `maxDepth@268:f32` |
| **`Frame`** (`kernels.ts`) | uniform | 16 | **144** | `row0@0:vec4f`, `row1@16:vec4f`, `row2@32:vec4f`, `intrinsics@48:vec4f`, `width@64:u32`, `height@68:u32`, `capacity@72:u32`, `step@76:u32`, `steps@80:u32`, `phase@84:u32`, `extent@88:f32`, `count@92:u32`, `densifyFrom@96:u32`, `densifyTo@100:u32`, `resetEvery@104:u32`, `structureEvery@108:u32`, `blendPruneFrom@112:u32`, `sh1Start@116:u32`, `sh2Start@120:u32`, `maxShDegree@124:u32`, `lrScale@128:f32`, `densifyGradThresh@132:f32`, `ssimWeight@136:f32`, `_pad0@140:f32` (`FRAME_BYTES = 36 * 4 = 144`) |
| **`Gaussian`** (`kernels.ts`) | storage | 16 | **64** | `position@0:vec4f`, `scale@16:vec4f`, `rotation@32:vec4f`, `color@48:vec4f` (`CORE_FLOATS = 16`, `CORE_BYTES = 64`) |
| **`ViewerGaussian`** (`preview.wgsl`) | storage | 16 | **64** | `position@0:vec4f`, `scale@16:vec4f`, `rotation@32:vec4f`, `sh0@48:vec4f` |
| **`Bands`** (`kernels.ts`) | storage | 16 | **96** | `array<vec4f, 6>@0` (24 SH1+SH2 floats, zero padding) |
| **`Projected`** (`kernels.ts`) | storage | 16 | **48** | `center@0:vec4f`, `conic@16:vec4f` (Cholesky `L` + `radius.y`), `color@32:vec4f` |
| **`TileSplat`** (`raster.ts`) | workgroup | 16 | **48** | `center@0:vec2f`, `halfLimit@8:f32`, `qLimit@12:f32`, `lower@16:vec3f`, `id@28:u32`, `color@32:vec4f` |
| **`Moments`** (`projection.wgsl`) | storage | 16 | **64** | `position@0:vec4u`, `scale@16:vec4u`, `rotation@32:vec4u`, `color@48:vec4u` (BF16 paired `m|v`) |
| **`BandMoments`** (`projection.wgsl`) | storage | 16 | **96** | `array<vec4u, 6>@0` |
| **`PackedGradient`** (`projection.wgsl`) | storage | 16 | **64** | `centerConic@0:vec4i`, `conicRgb@16:vec4i`, `peakStats@32:vec4i`, `carries@48:vec4i` |
| **`Gradient`** (`kernels.ts`) | storage | 4 | **64** | `values@0:array<atomic<i32>, 16>` (12 low words + 4 carry triples) |
| **`History` (finalized packed)** | storage | 4 | **40** | `absGradient@0:f32`, `views@4:u32`, `blend@8:f32`, `updates@12:u32`, `total@16:u32`, `high@20:u32`, `low@24:u32`, `etaX@28:f32`, `etaY@32:f32`, `etaZ@36:f32` (replaces pre-pack 48 B struct with `pad@28` & `vec3f eta@32`) |
| **`Coast`** (`projection.wgsl`) | storage | 8 | **56** | `decayM@0:f32`, `decayV@4:f32`, `floorFactor@8:f32`, `pad@12:f32`, `rates@16:AdamRates(40)` (`position@16..epsilon@40`, 4 B implicit align pad `@44`, `bounds@48:vec2f`). Array stride `COAST_ENTRY_BYTES = 56` (`roundUp(8, 56) = 56`) |
| **`Ray`** (`raster.ts`) | storage | 16 | **32** | `mask@0:vec2u`, `base@8:u32`, `t@12:f32`, `gradient@16:vec3f`, `xy@28:u32` |
| **`SortJob`** (`bins.wgsl`) | storage | 4 | **16** | `start@0:u32`, `length@4:u32`, `offset@8:u32`, `level@12:u32` |
| **`CompareParams`** (PSNR) | uniform | 8 | **64** | `size@0:vec2i`, `renderedOrigin@8:vec2i`, `groundTruthOrigin@16:vec2i`, `maskOrigin@24:vec2i`, `evalOffset@32:vec2i`, `evalSize@40:vec2i`, `hasMask@48:u32`, `dispatchX@52:u32`, `workgroupCount@56:u32`, `tileColumns@60:u32` |
| **`MetricPartial`** (PSNR) | storage | 8 | **32** | `sumSquaredError@0:vec2u`, `validPixelCount@8:vec2u`, `ssimScaledSum@16:vec2u`, `ssimWindowCount@24:vec2u` |
| **`ResizeParams`** (PSNR) | uniform | 4 | **16** | `sourceWidth@0:u32`, `sourceHeight@4:u32`, `targetWidth@8:u32`, `targetHeight@12:u32` |
| **`StructureFilter`** (`structure.wgsl`) | uniform | 16 | **688** | `stage@0:u32`, `radius@4:u32`, `level@8:u32`, `frequency2@12:f32`, `taps@16:array<vec4f, 42>` |
| **`Growth`** (`projectionGrowth.wgsl`) | storage | 4 | **3096** | `count..survivor@0..20` (6×4 B), `bins@24:array<array<atomic<u32>, 3>, 256>` (3072 B) |

> **Note on `Gaussian` & `Projected` sizes**: In the actual WGSL kernels (`src/splat/training/kernels.ts` and `scripts/kernelverify/contracts.json`), `Gaussian` is **64 B** (4 × `vec4f`, matching `CORE_BYTES = 64`) and `Projected` is **48 B** (3 × `vec4f`, matching `capacity * 48`). The `TileSplat` and viewer `SplatData` structs are also **48 B**.
