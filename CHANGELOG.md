# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.28.4] - 2026-12-30

### Fixed

- Preserve solved camera distortion when `cameraGrouping: 'shared'` uses `dim:WxH` group keys, align Global SfM gauge scale axis selection to `|-R_far * (C_far - C_anchor)|`, add `ba3` distortion/focal runaway rollback protection, and refresh `finalMetrics` after post-BA co-visibility and multi-view scale checks (`runGlobalSfm.ts`).
- Eliminate cross-denominator `posCount` cheirality bias in `decomposeEssentialAndCheirality` and handle equal-depth shortest paths in `shortestCycleErrRad` (`relativePose.ts`).
- Compute Global SfM EXIF focal priors using `focalPlaneXRes` and CIPA 35mm diagonal scaling, and attach `.catch()` handlers to queued feature cache writes (`reconstruct.ts`).
- Run progressive camera model promotion on CPU fallback when `gpuDevice` is unavailable, keep constant-camera masks active during promotion BA, and remove dead `sharedIntrinsics` branching (`refiner.ts`).
- Drain in-flight training batches and flush final steps before tearing down GPU resources on `earlyStop` (`train.ts`).
- Filter `SESSION_CREATED_MARKER` in OPFS overlay `getFileHandle`, surface worker `onmessageerror` failures in `ManagedWorker`, and coalesce synchronous store updates while preserving active splat display defaults during extend (`opfsOverlayMount.ts`, `workerPool.ts`, `reconstructionStore.ts`).

### Changed

- Replace `@react-three/drei` with lightweight in-repo `HtmlOverlay` and `BillboardGroup` components, removing `@react-three/drei` and pruning 33 transitive packages from `package-lock.json`.
- Move raw license supplement sources out of `public/licenses/` into `licenses/supplements/` (keeping generated `dist/licenses/dependencies.md` intact), update `viteLicenseNotices.ts`, `scripts/websfm/sync.mjs`, `NOTICE`, and `CONTRIBUTING.md`, and remove obsolete supplement texts (`dist/licenses/`: `-48.2%`).
- Split Vite vendor chunks cleanly (`react-vendor` / `three-vendor`), lazy-load modals (`ImageDetailModal`, `HotkeyHelpModal`, `SplatPickerModal`, `DistanceInputModal`), extract shared constants/types to fix defeated dynamic imports (`matchGpu.worker`: `-58.8%`), instantiate only required `gs-toolbox` modules directly (`gaussianRenderer`: `-47.9%`), losslessly compress `public/favicon.ico` (`-72.1%`), and remove verified dead exports and unused CSS rules (`dist/` total `-409.9 KB`, main `index` `-108 KB`).
- Speed up local tooling and test suites via cached ESLint with ignored generated/vendor trees, incremental per-project TypeScript checks, split Vitest `node` / `jsdom` projects (`-36.4%` runtime), and fake timers in `WebGpuSplatCanvasLayer.test.tsx`.

### Performance

- Defer `pcgXRZBuf` readback and fuse 3 compute pass boundaries in `gpuSchurBa.ts` (`-1` GPU submit and `-1` CPU-GPU sync stall per LM iteration), and unroll the 6-DoF Schur fast path in `schurBa.ts`.
- Replace `O(P·k²)` pair adjacency with `O(P·k)` Union-Find in `enforceMultiViewScaleComponent`, hoist scratch buffers in `pruneLowParallaxPoints`, switch loop edge keys to numeric indices, hoist intrinsics and reuse pre-screen metrics in `progressiveCamera.ts`, and chunk VLAD GPU encoding batches to cap peak RAM (`pairPlanning.ts`).
- Defer fallback 3DGS raster shader compilation and replace 27-barrier shared-memory exposure reduction with 0-barrier `subgroupAdd` + `subgroupElect` in `rasterBackwardSubgroups.wgsl`.
- Cache decompressed FFmpeg WASM blobs across frames in `softwareVideoDecoder.ts`, avoid token-array allocations in `images.ts` (`skipPoints2D`) and `points3d.ts`, and reuse scratch sets in `BatchedArrowMeshes.tsx`.

## [0.28.3] - 2026-12-29

### Added

- Add stepwise, rollback-safe progressive camera model promotion (`SIMPLE_PINHOLE -> SIMPLE_RADIAL -> RADIAL -> OPENCV`) with sensor monotonicity, corner round-trip, BIC, RMS/outer-ring drop, and pose/focal stability gates (`progressiveCamera.ts`).
- Add zero-allocation single-pass outer/inner residual anisotropy pre-screening (`minPreScreenOuterRmsPx = 0.20`, `minPreScreenOuterOverInner = 1.25`) so well-fit scenes skip trial BA in ~10–60 ms while distorted lenses and explicit `radial2`/`opencv`/`full_opencv` requests (`forcePromoteUpTo`) still promote progressively.
- Add opt-in `progressiveCameraModel` support in `KeystoneOptions` (default `false`), `SfmSettings`, and `GlobalSfmOptions` (default `true`), forwarding progressive camera diagnostics and `stageMs.g4ProgCam` timings from the GPU Global SfM worker to reconstruction logs.

## [0.28.2] - 2026-12-29

### Added

- Add full end-to-end SH degree 3 (`0 | 1 | 2 | 3`) support across WebGPU training kernels (`projectionSh3.wgsl`), live preview packing, PLY export/workers, and the `TrainingPanel` selector (`ultra` preset defaults to SH3).
- Add single-warp half-tile `@workgroup_size(32)` backward raster kernel (`backwardWarp32`) with dual indirect dispatch gated on `subgroupMinSize >= 32`.
- Add opt-in per-view 3×4 affine exposure compensation (`exposureCompensation`, default `false`), opt-in adaptive plateau early stopping (`earlyStop`, default `false`), and opt-in rolling-shutter SfM option (`rollingShutter`, default `'off'`).

### Changed

- Upgrade FP64 Schur bundle adjustment Cholesky solver to panel-sparse (`B=32`) `4×4` register-blocked factorization with skyline substitution and add `solveCholeskyEquilibrated` (`1.70×–19.35×` faster, `maxErr <= 1.8e-18`).
- Improve Global SfM video reconstruction with post-BA2 wide-baseline re-triangulation (`trackPolicy`), adaptive sparse-graph co-visibility thresholds, and post-BA2 camera rescue + optional `ba3` polish.

## [0.28.1] - 2026-12-29

### Added

- Add multi-scale exponential temporal hops (`+15, +22, +32, +48`) and outside-window VLAD loop-closure retrieval for sequential video pairing.
- Add wide-angle lens support (`clampFocalPx >= 0.30 * maxDim`) with rotation-observable focal search and monotonic boundary-collapse protection.
- Add full-baseline track observation striding (`maxObsPerPoint`) for Exact FP64 Cholesky bundle adjustment on long-track video scenes.
- Add BA2 radial-distortion/focal runaway recovery, camera-intrinsics/wide-baseline quality gates, and Keystone catastrophic-regression rollback protection.

### Changed

- Upgrade Global SfM with parallax-conditioned cheirality (`>= 0.5°`), parallax-weighted MST/epipolar alignment, true multi-view track merging in retriangulation, multi-view scale-component enforcement, and adaptive weak-camera auditing.
- Optimize end-to-end GPU SfM (SIFT, VLAD, matching, verification, GPU Schur BA) and WebGPU 3DGS training kernels/schedules (projection, rasterization, subgroups backward, structure/stereo/bins, lazy Adam) with updated Lean formal proofs and numeric E2E coverage.

### Fixed

- Preserve authoritative camera `width`/`height` across SfM snapshots, commits, media hydration, and Keystone pose refinement so Refine no longer corrupts poses.
- Prevent boundary-adjacent duplicate frame selection in sharp-frame video extraction (`SlidingBucketSelector` `minGapSec`).
- Propagate `detectScale` through Global SfM verification/reprojection gates and tighten faint SIFT response filtering.

## [0.28.0] - 2026-12-28

### Added

- Add WebGPU SIFT, VLAD, Global SfM, and GPU Schur bundle adjustment for Keystone pose refinement.
- Add live elapsed time, ETA, and per-stage timing summaries across SfM, Refine (Keystone), 3DGS training, completion notices, and chained one-click pipelines.
- Enable iOS Safari WebGPU 3DGS training with mobile memory/batch/stereo/export budgets, portable-default WebGPU limit negotiation, recoverable `requestDevice` feature fallback, WebKit canvas/bitmap fallbacks, best-effort screen wake lock, and mobile-safe `Fast` defaults.

### Changed

- Redesign viewer controls with horizontal `PanelTabs` across camera, align, screenshot, and reconstruct hover panels, unifying `SfM`, `Refine`, and `3DGS` with one-click `Reconstruct & Train 3DGS` and overlapped photo prewarming.
- Upgrade 3DGS rasterization, lazy-Adam updates, and error-guided densification for higher speed and reconstruction quality.
- Debloat dead legacy shims, unused barrel exports, and external verification scaffolding.

### Fixed

- Add tightly packed SH1 live preview shader (`packPreviewSh1`) matching the 36 B/splat viewer SH1 layout.
- Fix WebKit SfM raster/concurrency stability and hover-panel focus/blur click handling.

## [0.27.5] - 2026-12-24

### Changed

- Eliminate all 8 runtime file SCCs across `src/` by extracting leaf type modules (`types/cameraDatasetImport.ts`, `types/datasetAccess.ts`, `types/observationIntegrity.ts`, `types/viewerSettings.ts`, `types/boundingBox.ts`, `splat/training/types.ts`, `paging/{pagedModelTypes,pointViewTypes,spatialTypes}.ts`, `dataset/loading/urlLoaderManifestTypes.ts`, `sfm/matchTypes.ts`) and decoupling `src/store/types.ts` and `src/hooks/pointCloud/types.ts`.
- Cut upward `src/utils/` cross-layer imports from 52 to 13 (`-75%`, eliminating all `utils -> {store, wasm, vfs, config, splat}` imports) by extracting `src/utils/readBlobArrayBuffer.ts`, decoupling `floorPlaneAlignment.ts`/`sim3dTransforms.ts`/`splatLoadingProgressPolicy.ts`, and relocating 11 domain-coupled modules to `src/wasm/`, `src/dataset/video/`, `src/config/`, `src/archive/`, `src/dataset/loading/`, and `src/features/googleDrive/`.

### Fixed

- Replace undefined `--bg-surface` CSS custom property on checkbox/radio hover in `src/index.css` with `--bg-hover`.

## [0.27.4] - 2026-12-24

### Fixed

- Read archived `gh-pages` release pages directly from the already-fetched `FETCH_HEAD` Git snapshot in `scripts/deployment/prepare-archived-pages.mjs` instead of unauthenticated `api.github.com` / `raw.githubusercontent.com` HTTP requests, eliminating GitHub Actions runner IP rate-limit (HTTP 403) and transient CDN (HTTP 503) release failures and preventing commit drift against `hub-site.mjs --preserve-published`.

## [0.27.3] - 2026-12-24

### Changed

- Remove dead UI subtrees, unused CSS utility classes, orphaned local gsplat adapter, duplicate SfM match loop (`workerPool.runMatchPairs` → `openMatchSession`), and legacy store/barrel shims, and lazy-load dev-only `Scene3DE2EProbe`.
- Split `reconstructionStore`, `reconstruct.ts`, `keystone/bundleAdjust.ts`, `psnrSplatSession.ts`, and `reconstructionAuthority.ts` behind cleaner boundaries; add atomic `commitReconstructionScene` / `attachVfsAndMedia` / `markMediaEntriesDeleted`, pooled `UrlFileCache` budgets, `DatasetManager.resolveMediaAsset`, `StagedDatasetPayload`, and lazy-overlay read-only `SceneVfs` (`overlay: null` + coalesced `ensureWritableOverlay`) for zero-OPFS local posed scenes.
- Extract imperative controllers (`sfmJobController`, `trainingJobController`, `visibleSplatSessionController`, `SplatPsnrEvaluatorController`, `exportPanelController`), consolidate trivial store facades into `src/store/selectors/` with tightened store-boundary checks, relocate non-hook loaders to `src/dataset/loading/`, unify Brown-Conrady/pose/transferable/preview-channel/worker-protocol helpers, and align `KernelFusion.lean`, `GpuJobKind`, and live `formalContracts` tests.

### Fixed

- Preserve `'0.01'` and `'100'` persisted `cameraScaleFactor` values across reloads in `persistedStoreMigrations.ts`.
- Clear buffered 3DGS training prewarm frames if SfM fails or aborts during Stages 2–4 before reconstruction, and composite transparent PNG prewarm frames onto opaque black.
- Support `FULL_OPENCV` (`k3..k6`) and orientation-preserving Jacobian guards in Keystone camera models, TIFF ground-truth decoding in WebGPU PSNR sessions, borrower refcounting on resident trained GPU scenes, and O(1) indexed media lookups in dataset publication prep.

## [0.27.2] - 2026-12-24

### Changed

- Eliminate redundant COLMAP `.bin` re-parsing on non-paged SfM and Keystone commits by passing the in-memory `directModel` straight to reconstruction building.
- Downsample 3DGS training RGBA frames directly from SfM Stage 2's decoded bitmap during chained **Reconstruct & Train 3DGS**, skipping redundant photo re-reads and re-decodes.
- Reuse cached URL/ZIP display images in `vfsMediaAdapter` when no EXIF-baked override is active, and mount `loadedFiles.imageFiles` fallback during on-demand VFS initialization.
- Remove 1.35 MiB of unreferenced static assets from production builds, serve `e2e-webgpu-harness.html` from Vite dev server only, and cache Playwright Chromium binaries in read-only CI validation jobs.

## [0.27.1] - 2026-12-24

### Fixed

- Track explicit scene identity (`sceneGeneration`) and unify `useDataset()` so intra-scene VFS attachment, media edits, and splat tile switches never invalidate photo reads (fixes `Failed to read photo ...` when running SfM on URL, archive, or imported camera datasets).

## [0.27.0] - 2026-12-23

### Added

- Run in-browser Structure-from-Motion (SfM) reconstruction inspired by [WebSfM](https://github.com/fdahle/websfm) and pose refinement inspired by [Keystone](https://github.com/sithu31296/keystone) from the unified **Reconstruct & 3DGS** panel, including one-click **Reconstruct & Train 3DGS**, incremental extend/prune support, live sparse preview, and direct pose-free folder, ZIP, photo, video, and manifest detection (with raw video frame extraction).
- Expand **3DGS Splats** training options with quality presets, SH degree, max Gaussians, densification sensitivity, step-scaled learning rate, and SSIM weight controls.
- Add Lean 4 formal verification proofs (`formal/`, `npm run check:lean`) and formal contract tests covering algebra, kernel fusion, Keystone pose refinement, and memory/concurrency invariants.

### Changed

- Default the initial and reset camera view to a representative reference photo and set the default rotate center to the optical-ray overlap convergence point (IRLS least-squares with positive-depth gating and fallback to the median camera center or scene bounds).
- Optimize SfM, Keystone, and WebGPU 3DGS pipelines with packed `u8` WebGPU feature matching, direct OPFS feature storage, flat TypedArray BVH seeding, compacted two-pass `r16float` stereo seeding, single-pass batched GPU training steps, subgroup-reduced backward rasterization, fused Sobel structure-tensor passes, backpressured live preview, and multi-worker PLY export.
- Deduplicate `libarchive.wasm` bundling and unify virtual filesystem (VFS) media layering across local and remote scenes.

### Fixed

- Smooth mid-training 3DGS optimization by preserving calibrated Adam second moments across opacity resets, structure ticks, and split children, with a post-reset cosine shape-LR ramp and SH1/SH2 band warmup.
- Prevent double-distortion when committing Keystone-refined cameras and improve single-component recovery on 360° captures.

## [0.26.1] - 2026-12-15

### Fixed

- Fix a blank splat view on Safari and open SOG files even when the browser lacks a built-in lossless WebP decoder.

### Changed

- On phones and tablets, page large SOG models as you move the camera instead of expanding the whole model at once. Each view shows up to 65,536 splats.

## [0.26.0] - 2026-12-23

### Added

- Open **3DGS training** above **Save screenshot** to train a splat from COLMAP points and matching registered photos. Watch it update live in the scene or cancel at any time. Choose **Export** → **Download PLY** to keep it beyond the session.
  Inspired by Stefano Scolari’s [PERF-GS](https://github.com/electronicarts/perf-gs), the independent WebGPU trainer runs locally in your browser over HTTPS or `localhost`. Remote photos may download first. Undistorted `PINHOLE` or `SIMPLE_PINHOLE` photos are recommended.

### Changed

- Compute PSNR and SSIM faster on the GPU for fully loaded splats.
- Improve paging for large splats as you navigate the scene.
- Paired releases can restore the previous viewer on both hosts after a failed rollout without removing published version directories.
- Verify the shipped WASM files during normal checks and reproduce them with two clean private builds before replacing them.
- Large point clouds show a preview before the exact filtered display is ready; recoloring reuses the displayed geometry.
- Image Plane mode now loads a limited set of photos near your current view instead of the entire reconstruction. The selected photo stays in focus, and other cameras remain clickable as muted planes while you navigate.

## [0.25.19] - 2026-11-27

### Added

- Add a `splat` query parameter to viewer links: `?url=…&splat=<path>` opens that splat from the dataset instead of showing the splat picker, and `&splat=none` opens the COLMAP scene only. A `#d=` share link's splat choice still wins, Hub share addresses accept it as a visitor override, and touch devices keep the existing memory-budget prompt.

## [0.25.18] - 2026-11-24

### Fixed

- Restore the custom 12px rounded scrollbars in Chromium and Safari, which `0.25.15` had replaced with platform scrollbars; Firefox keeps the themed `scrollbar-color`.
- Keep `ImageDetailModal` mounted while closed again, so match-line opacity, mask view mode and the lazy 2D-point cache survive closing and reopening an image.

## [0.25.17] - 2026-11-23

### Fixed

- Import and mount `ImageDetailModal` synchronously in `AppLayout` so opening an image from the gallery renders the detail modal immediately without a lazy-chunk suspense gap (superseding unpublished `0.25.16`).

## [0.25.16] - 2026-11-23

### Fixed

- Pin GitHub Actions browser validation and deployment workflows to `ubuntu-24.04` for Playwright `1.58` Chromium compatibility (superseding unpublished `0.25.15`).

## [0.25.15] - 2026-11-23

### Changed

- Modernize web-platform defaults and accessibility without changing visuals: add `color-scheme` and `text-scale` metadata with FOUC-free startup theme sync, scale policy typography with `rem`, adopt standard `scrollbar-color` with `@supports` fallback, add `<main>` and `<aside aria-label="Image gallery">` landmarks, support `@media (forced-colors: active)` on controls and swatches, and send `X-Content-Type-Options: nosniff` and `Permissions-Policy` headers on Cloudflare Pages artifacts.
- Improve responsiveness and initial load bundle size: extract a shared `scheduler.yield()` helper across all dataset importers, split optional modals, touch gallery drawer, Google Drive Open With helper, WebGPU splat layer, and PSNR evaluator with `React.lazy()`, and modernize `Error` causes, `TextDecoder`, `.toSorted()`, and `Promise.withResolvers()`.
- Align Hub publication checks with the JavaScript gallery.

### Fixed

- Respect IME composition (`isComposing` / `keyCode === 229`) before committing `Enter` edits in color and slider rows, expose close-button accessible names on floating windows, and route `ConfirmationHost` and `TouchGalleryDrawer` through modal focus trapping and Escape handling.
- Keep toast notifications in a pre-mounted `region` with `ariaNotify()` support, hover/focus auto-dismiss pause, unmount timer cleanup, reduced-motion overrides, and keyboard-accessible touch expansion; move `CopyableField` copy status into a sibling live region with automatic reset and VoiceOver repeat handling; stop emitting idle `mousemove` state updates in `MouseTooltip`.

## [0.25.14] - 2026-10-31

### Fixed

- Stop reporting valid COLMAP and GLOMAP models as having inconsistent feature links. A point that observes several features of one image (COLMAP track merging, as in Mip-NeRF 360 `bicycle`) and a track that claims a feature its image leaves unassigned (GLOMAP output) are accepted, as COLMAP's own reader accepts them. Feature matching and COLMAP export are available again for these scenes.

## [0.25.13] - 2026-10-31

### Changed

- On touch screens, the first tap on a camera selects it, a second tap flies into it, and a tap inside toggles its transparency. Long-press opens the photo instead of a custom context menu.
- Declutter touch controls: hide hotkey hints, WASD speed, pointer lock, Transform, Align and the empty Rig button; move About into Settings; hide the touch footer once a scene is loaded; cap touch popovers at 60% of the screen height.
- Show at most two notifications on touch, clamped to three lines with tap to expand.
- Size camera frustums relative to the scene on fresh loads, so tightly clustered reconstructions stay visible. Saved and shared views keep their own size, and the scale menu gains 0.01× and 100×.

### Fixed

- Stop one-finger touch drags from rotating the camera twice and requesting pointer lock, which showed the Android "to show your cursor" banner.

## [0.25.12] - 2026-10-29

### Changed

- Rename ColmapView Hub to Spatial Hub in upload disclosures, errors, Explore Hub tooltips, policy pages and current documentation. Existing URLs and integration identifiers remain compatible.

### Fixed

- Check Hub empty-result semantics independently of its compact visible count wording in publication smoke tests.
- Let Hub publication proceed during viewer validation while preserving release order and preventing stale Hub files from replacing newer publications.
- Remove temporary Hub frontend download and root-publication fixtures after deployment tests.

## [0.25.11] - 2026-10-28

### Added

- Optional repository-scoped manifest access requirements for gated and private Hugging Face datasets, with a design guide and validated example.

### Fixed

- Explain gated access in the connection dialog while preserving valid sessions when a dataset requires publisher approval. Keep credentials in tab memory and preserve the current scene when required reads fail.

## [0.25.10] - 2026-10-26

### Fixed

- Keep View on Hub on the GitHub gallery after publishing from the GitHub viewer. Preserve strict backend receipt validation, canonical share URLs and configured development Hub destinations.

## [0.25.9] - 2026-10-26

### Fixed

- Update mouse and touch Explore Hub browser checks to the canonical gallery address. Keep their requests mocked when a destination changes so stale tests cannot fall through to production.

## [0.25.8] - 2026-10-26

### Changed

- Retire `/hub/datasets/` as the gallery address. Explore Hub opens `/hub/` on the current host; old gallery and metadata bookmarks use compatibility redirects.
- Accept compatible publication receipts and open the canonical gallery after sharing, including when talking to an older Hub release.
- Test the public Hub frontend in the read-only release validation job, then merge its verified files into root publication and verify the live result. Skip independent frontend publication when its files have not changed.
- Update Hub privacy wording for the cookie-path migration and keep ambient cookies out of share creation requests.

## [0.25.7] - 2026-10-26

### Changed

- Open a real Hub gallery on both GitHub Pages and OpsiClear. Explore Hub stays on the current production host, and root releases preserve the separately published Hub pages.
- Add a verified public-frontend deployment workflow, with browser checks and separate read/write jobs. Keep publication, private shares and provider sign-in handling on the existing backend/viewer paths. Clarify per-host Hub analytics consent and cookies in the privacy policy.

## [0.25.6] - 2026-10-26

### Fixed

- Publish working GitHub Pages `/hub/` and `/hub/datasets/` entry points. Open the public catalog with GitHub viewer selection, retain catalog filters, and discard unrelated URL state. Keep a usable fallback when JavaScript is disabled.

## [0.25.5] - 2026-10-26

### Changed

- Update the privacy disclosure after retiring the obsolete Hub R2 bucket. Recovery uses a verified database export kept separately from the live Hub.

## [0.25.4] - 2026-10-26

### Changed

- Keep GitHub visitors on the GitHub viewer when opening datasets through Explore Hub. Preserve the choice through catalog navigation without cookies or arbitrary return URLs.
- Remove the Explore Hub underline on desktop and touch layouts.
- Generate smaller Hub previews in the browser: 320 × 168 low-quality JPEGs capped at 16 KiB, with image metadata removed.

## [0.25.3] - 2026-10-25

### Changed

- Rename the startup link to **Explore Hub** on desktop and touch layouts.

## [0.24.2] - 2026-10-25

### Fixed

- Keep a short link's dataset pinned when visitor query parameters contain a separate Drive launch request. Supersede the unreleased 0.24.1 candidate before Hub rollout.

## [0.24.1] - 2026-10-25

### Fixed

- Restore the saved camera from a short link's startup data in the active trackball controller. Supersede the unreleased 0.24.0 candidate before enabling Hub viewer documents.

## [0.24.0] - 2026-10-25

### Added

- Load Hub shares directly at their short address, without expanding the address bar. Preserve saved camera views, settings, reloads and browser authentication. Shares of the same scene keep its short path; loading another dataset or clearing the scene releases the old address.

## [0.23.6] - 2026-10-25

### Changed

- Update the privacy policy to locate Hub analytics settings in the footer after removing the floating control.

## [0.23.5] - 2026-10-25

### Changed

- Disclose the Hub's upcoming consent-based analytics cookies, session and interaction measurement, consent renewal, withdrawal, browser privacy choices, retention and international transfers. Earlier cookieless consent does not authorize the expanded measurement. The viewer and policy pages continue to load no analytics.

## [0.23.4] - 2026-10-24

### Fixed

- Distribute full dependency licenses with every production build and link them from About. Complete omitted npm license files from reviewed upstream copies, include separately copied archive and vendor code, and reject missing or stale supplements before publication.
- Pin the native FFmpeg core source and Docker build instructions to its actual release commit. Keep dataset, font and dependency licenses separate from the viewer's AGPL.

## [0.23.3] - 2026-10-24

Prepared and superseded by 0.23.4 before deployment.

### Fixed

- Distribute the complete JetBrains Mono copyright and OFL alongside IBM Plex Sans, expose both font licenses on About, and describe self-hosted font downloads in Privacy. Correct stale source and attribution references.
- Remove automatic Google Analytics and remote Google Fonts links from hosted archive HTML during releases. Keep original source tags and viewer bundles, include OFL notices in the archives, and fail before upload on unrecognized Google integrations.
- Update Privacy for explicit Hub analytics opt-in, withdrawal, choice retention and public catalog scope.

## [0.23.2] - 2026-10-24

### Changed

- Replace Try a Toy with Explore, opening the public Hub catalog in a new tab on desktop and touch layouts. Remove the random sample-loading action and its stale hover help.
- Disclose cookieless measurement on public Hub catalog pages. The viewer and policy pages continue to load no analytics.

## [0.23.1] - 2026-10-24

### Fixed

- Clarify matched video frames across export controls, publication options, generated dataset READMEs and current guides. Source formats preserve photo bytes and use the manifest's fixed frame for video-backed views.
- Remove the unresolved timestamp from the return-to-frame tooltip, explain playback limits, and align public help and policy descriptions with the actual upload defaults and image contents.

## [0.23.0] - 2026-10-24

### Added

- Version 5 manifests select zero-based video frames in presentation order, with shared bounded metadata indices for images from the same recording. Versions 1–4 retain their existing contracts.

### Fixed

- Keep indexed stills, playback start, metrics, exports and publishing on the same source frame, including variable frame timing. Large clips remain eligible for ranged still extraction without offering oversized whole-video playback.
- Publish video-derived images without requiring a loose-photo URL. Encode JPEG-named derived package images as JPEG while retaining lossless decoded pixels in the image cache.

## [0.22.0] - 2026-10-24

### Added

- Play individual camera videos in the same image bounds with a floating control bar. Keep video mode through Previous/Next and prefetch adjacent recordings in a bounded three-recording cache. Reuse cached files and prepared MP4 copies for playback and seeking.
- Clear the playback window when video mode or its detail closes, or the scene changes. Pause hidden tabs and neighbor downloads, and keep static overlays out of playback.

### Fixed

- Restore declared capture speed when recordings use a slower encoded clock, including DanceNet3D's 30 fps capture packaged at 1 fps. Retiming preserves encoded pictures, matched stills and geometry.
- Update Mediabunny to 1.62.1 so disposing an input during its first read settles cancellation and suppresses obsolete background failures.
- Keep original and metric reads responsive during cached playback, including reads coalesced with gallery work. Exports retain the registered still instead of the currently playing frame.
- Preserve fractional seek and pause positions between video frames, and check encoded group budgets from metadata before reading remaining packet payloads.
- Give the last MP4 recording frame its full duration at every speed, and close recording encoders after completion or failed configuration.

## [0.21.1] - 2026-10-23

### Fixed

- Preserve matching B-frames around open GOP boundaries and the last video frame in software decoding. Select the actual decoded frame without seeking or duplicating neighbors.
- Keep development hot reload working in checkouts located inside a parent `.tmp` directory.

## [0.21.0] - 2026-10-23

### Added

- Load exact per-camera video frames through version 4 dataset manifests. Gallery, camera-plane, detail and export reads share asynchronous request ownership, prioritized work and a bounded frame cache.
- Release video decoders and compressed buffers after each read, cancel work when consumers leave, and dispose pending and cached frames on scene replacement. Decode unsupported native codecs in an on-demand FFmpeg.wasm Worker.

## [0.20.6] - 2026-10-22

### Fixed

- Preserve signed camera intrinsics in image planes, framing and selection targets, keeping source calibration and photograph orientation intact.
- Validate native feature and point-track relationships before enabling matching or COLMAP export. Inconsistent sources retain camera/point viewing and PLY export; binary/text/ZIP downloads and upload preparation report the source problem.
- Keep one integrity warning for the committed scene, clear it when a valid scene replaces it, and suppress stale image-match selections on untrusted graphs.

## [0.20.5] - 2026-10-22

### Added

- Index a checked, complete prefix of a plain TAR photo archive. A selected capture frame can load without scanning later frames, while byte ranges still validate the original archive size.

### Fixed

- Preserve dataset queries and view fragments when the GitHub Pages root forwards to `/latest/`.

## [0.20.4] - 2026-10-21

### Fixed

- Validate streamed download bytes with both native Node 22 Blobs and JSDOM Blobs so the large-file release passes the deployment gate. Includes the large-pose and dense-statistics fixes documented in 0.20.3.

## [0.20.3] - 2026-10-21

### Fixed

- Load large binary pose files through a bounded header index in the browser worker, retaining original observation bytes for on-demand reads instead of allocating one multi-GB buffer.
- Stream large downloads into the browser's Blob store and commit smaller downloads in batches to reduce temporary renderer memory.
- Compute exact dense-track connection weights using bounded bitsets when that requires less work. Preserve the existing sparse/duplicate-reference path, camera poses, point IDs, observations and statistics.

### Validation

- The AstroVision Itokawa segment imports its original 1 camera model, 560 poses and 396,245 points from 2.9 GB of native files in a temporary regular Chromium profile. Full photos, masks and large-model exports retain separate coverage.
- A real-worker regression reads original observations beyond a 2 GiB file offset, including full-precision coordinates and sparse bigint point IDs.

## [0.20.2] - 2026-10-20

### Changed

- Explain on hover that Google Drive links on GitHub Pages open colmapview.opsiclear.com in a new tab, including the URL dialog handoff.

## [0.20.1] - 2026-10-20

### Added

- Add a compact **Share on Hub** dialog for loaded public dataset URLs and completed public uploads, with optional license metadata, explicit discovery consent, server source verification and Turnstile protection. Sources needing manual review remain unpublished until approved.

### Changed

- Use the Hugging Face repository name as the dataset title and allow public uploads without a license selection.
- Use compact provider icons in completed Hugging Face (🤗) and Google Drive uploads and remove the duplicate Open link action from upload results.

## [0.19.11] - 2026-10-20

### Fixed

- Label camera views without a bound source photo as unavailable instead of leaving a loading placeholder. Available photos continue loading lazily, and all camera geometry is retained.
- Report ambiguous mask paths separately from photo-mapping problems.

## [0.19.10] - 2026-10-20

### Added

- Version 3 manifests select one integrity-checked XYZ or Gaussian frame from ZIP/ZIP64 or a bounded TAR/Zstandard prefix, preserving the original camera model and avoiding whole-sequence downloads.
- Read auxiliary list properties in ASCII and binary XYZ PLY vertices without inventing COLMAP observations.

### Fixed

- Respect `skipImages` during lazy media access, while retaining explicitly bound masks without RGB photographs.
- Pre-bundle archive worker dependencies on the development server so the first archive import cannot invalidate a concurrent ZIP export.

## [0.19.9] - 2026-10-20

### Changed

- Validate splat rendering from a fixed view and wait for exposed canvas targets and complete imports in browser regression checks. This release includes the dataset loading fixes from the unreleased 0.19.6–0.19.8 candidates.

## [0.19.8] - 2026-10-20

### Fixed

- Preserve the camera manifest URL when sharing an explicit cloud or temporal frame selection, so reopening the link retains the same data.

## [0.19.7] - 2026-10-20

### Fixed

- Use a bounded sample of central point extents when framing clouds with cameras, keeping distant outliers from shrinking the subject. Point-only scenes retain their full bounds.

## [0.19.6] - 2026-10-20

### Added

- Explicit camera metadata manifests with nonstandard XYZ cloud paths, checked world transforms, and bounded numeric NPZ frame selections with matching NeRF camera subsets.
- OpenSfM native track sidecars, preserving source feature coordinates, reciprocal tracks, untriangulated observations and computed pixel errors.

### Fixed

- Frame the point cloud together with camera positions on initial load and reset.
- Disconnect source image references when loading generic XYZ PLY vertices, whose IDs do not identify the original COLMAP landmarks. Preserve the feature coordinates and native model behavior.

## [0.19.5] - 2026-10-20

### Fixed

- Import the selected OpenSfM reconstruction's embedded XYZ/RGB points, including Berlin's 1,430 landmarks, without inventing observation tracks.
- Accept the native parser's null track buffer when every point has an empty track. Preserve finite statistics and COLMAP export for these binary models, and show imported OpenSfM geometry with a zero track threshold.

## [0.19.4] - 2026-10-20

### Fixed

- Preserve OpenMVG sparse landmarks and image observations instead of exporting an empty point cloud. Map view IDs and compact sparse feature IDs into reciprocal COLMAP tracks, retain geometry when photos are missing, and derive reprojection errors from the imported cameras.

## [0.19.3] - 2026-10-20

### Changed

- Keep Google Drive and Hugging Face tokens and bucket signing keys in the current browser tab. Remove the server connection client and Remember option; reconnect after reload or token expiry.
- Preserve the archive selected through Drive Open with during direct Google sign-in, without another Picker selection. Support password-manager autofill for bucket keys.
- Update the privacy policy and provider guides for browser-only connections and retirement of existing saved credentials.
- Prevent caching of Hugging Face OAuth callback responses on Cloudflare, preserving the existing no-referrer and PKCE protections.
- Preserve distinct case-sensitive filenames in companion photo archives while rejecting duplicate mounted paths.
- Prefer qualified photo paths and exact mask names over guessed aliases; leave ambiguous case matches unresolved and reject duplicate file paths consistently across archive decoders.
- Import declared or uniquely named scene-local XYZ PLY clouds with NeRF camera metadata, preserve their coordinates through COLMAP export and show points without feature tracks. Reject ambiguous, mesh and Gaussian companions instead of guessing.
- Simplify dataset selection helpers and extend type checks to deployment tooling and browser tests.

## [0.19.2] - 2026-10-19

### Fixed

- Preserve consecutive camera-only COLMAP text poses when empty observation rows are omitted.
- Load scene-owned companion ZIP/TAR photographs and masks through version 2 manifests, with lazy byte-range access and reader cleanup on cancellation, reset and replacement.
- Resolve listed Nerfstudio `images_N` folders when originals are absent, check the resize dimensions and scale pixel intrinsics while preserving poses and distortion.

## [0.19.1] - 2026-10-19

### Fixed
- Reopen private Hugging Face datasets after reload using an existing saved publishing connection when no separate read connection exists. Continue to prefer a saved read-only connection when available.

## [0.19.0] - 2026-10-19

### Added
- Optional remembered Google Drive and Hugging Face connections on the custom website, using a secure session cookie and encrypted server credentials with a maximum 30-day lifetime.
- Restore the matching Google account for Drive Open with and load its archive without another ColmapView sign-in click. Renew access tokens for reading and publishing when the provider permits it.
- An explicit Remember this connection choice for S3-compatible buckets, with short-lived server-signed requests and a separate upload permission step for saved read-only connections.

### Changed
- Separate remembered Hugging Face reading and publishing permissions, and forget saved credentials on Disconnect or Sign out.
- Document connection storage, expiry and provider setup in the privacy policy and maintainer guides. Production activation requires the new server OAuth configuration.

## [0.18.2] - 2026-10-19

### Added
- Open a single ZIP or TAR selected through Google Drive's Open with menu, with explicit account sign-in and resource-key support.
- Add ColmapView to Google Drive through a separate installation action. Ordinary loading and publishing retain their existing per-file permission.

### Changed
- Validate Drive launch state, discard previous account tokens and remove launch JSON/account hints from the address bar. Other hosts offer a trusted handoff to the Drive-enabled viewer.
- Update the privacy policy and Drive setup/review documentation for menu installation and the new launch flow.

## [0.17.9] - 2026-10-18

### Changed

- Remove Hub deletion controls from completed uploads and Previous upload across Hugging Face, Google Drive and bucket storage.
- Allow leaving the page once the upload and its Hub link have finished, without requiring the private delete link to be shown.
- Update the privacy and provider help text to match the upload result and explain how to request Hub link removal.

## [0.17.7] - 2026-10-18

### Changed

- Use `/s/<id>` for upload share links when the Hub provides the shorter address. Existing Hub links and delete links remain supported.
- Open `/s/<id>` addresses on colmapview.github.io through the shared Hub while retaining the saved viewer destination.

### Fixed

- Retry the saved Drive dataset link after sign-in so app-created and previously authorized files can open without the file picker.
- Keep Cancel selection available above Google's picker and return to the connected account dialog if its iframe never loads.
- Clarify Google Drive sign-in, private-file access and timeout recovery messages.

## [0.17.5] - 2026-10-18

### Fixed

- Preserve a zero minimum track length in saved settings and share links so explicit camera + XYZ PLY manifests can show points without observation tracks.
- Report point filtering after saved and shared settings have been restored, rather than warning about the previous filter during a manifest load.
- Honor an explicitly empty splat list without probing the manifest host for unrelated assets.
- Preserve dark byte-valued PLY colors during import and COLMAP export instead of treating a channel value of one as normalized white.

## [0.17.4] - 2026-10-18

### Fixed

- Complete preference resets before the reloaded app restores its stores. Background FPS and idle updates can no longer undo Reset by saving the old white background or other preferences while the reload waits for the server.

## [0.17.3] - 2026-10-18

### Added

- Save COLMAP photo and mask ZIP packages directly to a chosen file in browsers with a native save picker, bypassing browser-storage quota and the bounded memory fallback. The destination is committed only after the complete package validates; ordinary downloads remain available.

### Fixed

- Treat native save-picker dismissal as cancellation and ignore selections that arrive after an export is cancelled or its scene changes.
- Suggest direct saving when browser storage is insufficient for a photo-package download.

## [0.17.2] - 2026-10-18

### Fixed

- Stream COLMAP photo and mask packages to temporary browser-managed disk storage, removing the 256 MiB aggregate limit when writable storage is available. ZIP64 supports large archives; original photos, camera calibration and mask validation are preserved.
- Discard incomplete exports on cancellation, missing media or disk errors. Preserve bounded small exports on browsers without writable storage, and explain storage limits for larger packages.

## [0.17.1] - 2026-10-17

### Fixed

- Discover sibling photographs and masks for ETH3D calibration-folder links, retaining the exact selected COLMAP model and original registered image paths.
- Keep distorted and undistorted photo representations separate during automatic native media matching, including local folders and archives.

## [0.17.0] - 2026-10-17

### Added

- Import supported NeRF/Blender, Nerfstudio, Gaussian camera JSON, LLFF, DTU camera NPZ, RealityCapture XMP, OpenSfM, OpenMVG and Bundler camera datasets with their photographs.
- Export camera datasets as COLMAP, COLMAP with original images, or COLMAP with images and validated masks. Camera-only native models can load without a sparse point cloud.

### Fixed

- Find photographs and masks above nested COLMAP model folders in local folders, archives and Hugging Face datasets while retaining the selected model.
- Keep image names, explicit mappings, masks and scene ownership consistent across loading and export. Cancelled or replaced loads cannot populate a newer scene.
- Preserve mask display and downloads when original photographs are unavailable, and clarify unsupported RGB errors.
- Update the privacy disclosure for camera metadata and source-directory requests, and remove outdated statements about analytics on the current release.

## [0.16.14] - 2026-10-15

### Fixed

- Keep the leave-page warning until the private Hub delete link is fully visible, including in small or scrolled upload dialogs.
- Preserve focus on the result or progress message when reopening an upload dialog.

## [0.16.13] - 2026-10-15

### Added

- Create a ColmapView Hub card for every upload where the Hub is enabled: a short name when anyone can open the data (Hugging Face Public, Drive "Anyone with the link", or a bucket that passes the anonymous check), an unguessable name otherwise. A line beside the publish button discloses it.
- Show a visible private delete link with each Hub link, keep the last Hub link in a "Previous upload" block after the upload result resets, and show a toast when a Hub link finishes while its dialog is closed.
- Use the newest matching Hub link for Share → Copy link, X and LinkedIn.

### Changed

- Name Drive files and bucket folders after the dataset, crop Hub thumbnails to fill the card, and send license names with links.
- Explain Hub failures briefly and offer Retry only for network errors, timeouts, rate limits, outages and card previews that could not be made.
- Title results by access ("Published …" or "Saved … privately"), remove the bucket dialog's read-only Access row, and move focus through sign-in, progress and results.
- Create Hub links only on colmapview.opsiclear.com and colmapview.github.io. Deployment builds ignore `VITE_HUB_BASE_URL`; local development and e2e builds use it when it is set.
- State that anyone with a Hub link can see the dataset link as well as the title, description and preview.

### Fixed

- Bucket uploads on internal hosts, or whose public access cannot be confirmed, no longer get short names.
- Cut Hub titles and descriptions at a word or character boundary within the Hub's limits.
- Describe the current public defaults and the Hub in the privacy policy, terms, About page and OAuth documentation.

## [0.16.12] - 2026-10-13

### Changed

- Default Hugging Face and Google Drive uploads to public access, while retaining the Private choice. Bucket uploads continue to use the bucket's configured permissions and public endpoint.
- Simplify all upload forms by removing Hub listing controls and the extra contents and shortening notes. Public uploads still receive an unlisted short link automatically.
- Keep completed upload results available when reopening the dialog, without an "Upload another dataset" action.

## [0.16.11] - 2026-10-13

### Added

- Include the actual upload inventory in Hub metadata: COLMAP file, camera and point counts; images, masks and Gaussian splats; viewer settings and cover presence; folder/ZIP format and original/JPEG encoding.
- Retain the inner asset inventory when packaging ZIPs and forward it only after verified upload completion. Shortening retries keep the same metadata snapshot.

## [0.16.10] - 2026-10-12

### Added

- Automatically shorten verified public Hugging Face and shared Google Drive upload links with ColmapView Hub. Bucket uploads are checked without credentials before shortening; private uploads retain their direct viewer links and send nothing to the Hub.
- Save a small base64 JPEG preview, supplied license information, and dataset metadata with each Hub link. Optional "List on Hub" listing stays off by default.
- Retry failed shortening without repeating the storage upload, and provide a private management link to remove the Hub record and its listing.

### Changed

- Use the same short-link result and management controls across all three upload dialogs. Link creation runs after verified upload completion and continues when the dialog is closed.

## [0.16.9] - 2026-10-12

### Fixed

- Align calibrated camera image planes with COLMAP pixel rays when the principal point is off-center, using the same Y-down convention in plane geometry and cropped/full-frame undistortion shaders.
- Correct regression tests that assumed Y-up image coordinates, and verify actual ImageBitmap loading, GPU texture upload, and radial/tangential distortion with independent negative controls.

## [0.16.8] - 2026-10-12

### Added

- Open the appropriate bucket, Hugging Face, or Google Drive connection dialog when a dataset load needs access and sign-in is available. Bucket recovery prefills the endpoint and retries the failed load without keeping credentials outside the tab.
- Include both deployed viewer origins and the current development origin in CORS whitelist guidance, with readable expanded help on narrow screens.

### Fixed

- Identify unsigned private R2 endpoints before their authentication error can appear as a CORS failure.
- Preserve storage access information through required model downloads and archive worker range reads, while keeping optional missing masks optional.

### Changed

- Reuse the same account dialogs for manual entry and load recovery, and represent public reads, private reads, and uploads with explicit bucket connection modes.

## [0.16.6] - 2026-10-12

### Added

- Optional full-resolution JPEG image copies at 85% quality for ZIP uploads to Hugging Face, bucket storage, and Google Drive. Original files remain the default. Conversion runs in one worker, updates image and mask references, and removes source image metadata without changing the model's pixel coordinates.

### Fixed

- Keep blocking dialog headers and controls above notifications while preserving the floating tool window layer.
- Preserve UTF-8 image filenames in the JavaScript COLMAP binary reader and writer.

## [0.16.4] - 2026-10-11

### Added

- Choose Folder or ZIP archive format for Hugging Face and bucket uploads. ZIP links open the archive directly, retain original dataset files and viewer settings, and share the Google Drive packager.

### Changed

- Bucket uploads under Share use the same preview, form, progress, and result layout as Hugging Face. Bucket URL loading and file browsing stay under Load.
- Google Drive uploads use the shared upload layout and current-view preview, while retaining their ZIP file and sharing options.
- Upload dialog account controls wrap below the title on narrow screens.
- Share viewer-link generation and temporary-file cleanup across upload providers, and release confirmed Hugging Face upload buffers before preparing the next batch.
- Use one COLMAP publication layout for exports and storage manifests, with direct Folder and ZIP metadata verification.

## [0.16.3] - 2026-10-11

### Added

- Publish to private Hugging Face repositories and copy viewer links that prompt recipients to sign in when access is required.

### Changed

- Use consistent upload controls, progress, cancellation and result links across Hugging Face, Google Drive and bucket storage.
- Share one Google Drive connection between loading and publishing, so connecting or disconnecting applies to both.

### Fixed

- Keep loading and error dialogs within narrow viewports and preserve the tool's keyboard focus behavior while its code loads.
- Recover failed tool imports by reloading the viewer instead of retrying a cached failed import.
- Show the exact bucket upload destination after a partial failure and allow browsing its uploaded source files and nested folders.
- Provide copy confirmation and a selectable manual fallback when the browser refuses clipboard access.

## [0.16.1] - 2026-10-10

### Fixed

- Remove unused CSS tooltip boxes that created horizontal scrollbars in Align, Share and other scrollable controls, while preserving visible mouse and keyboard hints.
- Keep loading help cards within the viewport and outside the startup panel's scroll bounds, and prevent them from blocking storage buttons when keyboard focus returns after closing a dialog.
- Let the startup toolbar wrap on narrow screens so its controls and dismiss button remain reachable.

## 0.16.0 - 2026-10-10

### Added

- Load Google Drive ZIP and TAR datasets through the native file picker or a public file link, and publish the current scene as a private or shared ZIP on the configured custom-domain viewer.
- Read and upload datasets in S3-compatible storage, including AWS S3, Cloudflare R2 and MinIO. Public URLs need no keys; pasted access keys and secrets stay in the current tab.
- Sign in to Hugging Face to read private datasets and retry shared links after connecting.

### Changed

- Share archive extraction and JPEG preview processing in a worker across local files, URLs and cloud storage, with bounded decoding and recovery from browser storage failures.
- Simplify loading and account dialogs, group storage and social actions under Share, and make popup sizing and keyboard navigation consistent.
- Consolidate dataset loading, cancellation and splat activation to reduce duplicate work and stale updates.

### Fixed

- Preserve the current scene, loading overlay, Cancel control and restored view or alignment through failed, cancelled and superseded loads.
- Respect COLMAP-only selections in reloads and saved viewer settings, and defer optional splat downloads until a selection is made.
- Keep a new Google Drive sign-in connected when an older request expires, and recheck file access and private sharing before retrying.
- Handle encoded filenames, missing optional assets, slow provider responses and late settings without carrying warnings into another scene.
- Preserve original images during publication and verify uploaded manifests or Drive archive checksums before completing publication.

### Privacy and deployment

- Remove automatic Google Analytics collection and load provider SDKs only when their controls are used.
- Restrict Drive access to its configured HTTPS origin and offer an explicit handoff from unsupported hosts without transferring account credentials.
- Keep custom production, GitHub and preview builds isolated, reject mismatched release versions and refuse server code in static preview uploads.

## [0.15.4] - 2026-10-04

### Fixed

- Keep image preview labels and match controls consistent with the selected camera in reconstructions containing both regular and spherical cameras.
- Clarify regular-camera display settings and show the correct panorama controls for spherical-only reconstructions, including saved display preferences.
- Keep viewer control popups visible and correctly anchored when the scene or visible viewport changes, including mobile keyboard resizing.
- Restore keyboard focus and navigation, hover behavior, and touch dismissal for viewer control popups.
- Prevent repeated idle-state updates.

## [0.15.3] - 2026-09-29

### Changed

- Published dataset cards link one clean viewer URL, the same one the publish dialog copies: `https://colmapview.github.io/latest/?url=https://huggingface.co/datasets/<owner>/<name>`. It opens the current viewer on the dataset's latest revision, replacing the version-pinned, encoded links.
- Published dataset cards set `viewer: false`, so Hugging Face no longer converts the images to Parquet and shows them as a table.

## [0.15.2] - 2026-09-29

### Changed

- Rebalance the Hugging Face publish dialog: the result sits centred beside the preview with equal link buttons, the account prefix joins the repository name field, and the shorter title fits on phones.
- Start a fresh publication form when a different dataset is loaded after publishing, replacing the "Publish another dataset" button.

## [0.15.1] - 2026-09-29

### Added

- A WASD Speed slider in the Camera Mode panel, separate from Fly Speed, with a slower default (1.0, previously the shared 2.5). Fly Speed keeps controlling fly-mode mouse and scroll movement.

### Changed

- Enable Hugging Face publishing on colmapview.github.io.

### Fixed

- Open SOG bundles zipped with macOS Finder, whose `__MACOSX/._meta.json` sidecars were refused. Spark now always reads the validated `meta.json`, because the rebuilt zip directory lists it first.

## [0.15.0] - 2026-09-29

### Added

- Publish the loaded dataset to Hugging Face in one click. Sign in with Hugging Face, choose a repository name, a license (Creative Commons 4.0, CC0, MIT, Apache 2.0 or other) and a preview image. ColmapView uploads the COLMAP model, images, masks, splats and viewer settings, then gives a viewer link to the dataset. Available when the deployment configures a Hugging Face OAuth client.
- Open a Hugging Face dataset by its page URL (`?url=https://huggingface.co/datasets/<owner>/<name>`), following its latest revision.
- Apply viewer settings saved with a dataset: `colmapview.yaml` in folders, archives and Hugging Face datasets, or `viewerStatePath` in a manifest. Settings found in a parent folder apply display options only.
- Load and render PlayCanvas SOG (`.sog`) splats from local files, folders, archives, URLs, manifests and Hugging Face datasets. SOG renders with Spark; PLY and SPZ keep the WebGPU renderer and GPU PSNR.

### Changed

- When a dataset offers several splats, the splat picker lists them smallest first. PLY and SPZ stay the automatic choice over SOG.
- Share links from an edited scene point to the original dataset and say that edits are excluded.

### Fixed

- Include splats drawn by the WebGPU renderer in screenshots.
- Load images and masks whose COLMAP names contain `%`, `#` or `?` from URLs.
- Cancel an in-progress URL load when a local folder or ZIP is opened.

### Security

- Validate SOG bundles (structure, metadata, texture sizes and device splat limits) before rendering, so malformed or oversized files are refused with a reason instead of reaching the GPU. Spark then receives the file with a zip directory rebuilt from the checked entries, never the file's own, so it decodes exactly the archive that was checked.

## [0.14.5] - 2026-09-27

### Added

- Progress and cancellation for COLMAP, image and mask exports, with protection against repeated download clicks.
- Retry controls for failed image loads in the gallery and image detail viewer.

### Changed

- Upgrade SparkJS to 2.2.0.
- Compress reconstruction and media ZIP exports in a shared worker to keep the interface responsive.
- Export images from their original source resolution and honor the selected JPEG quality through 100%.
- Simplify PSNR task orchestration and remove unused dependencies and the obsolete Spark PSNR session.
- Require lint, unit tests, production builds and Chromium checks before deployment.

### Fixed

- Prevent cancelled or superseded dataset, splat and thumbnail loads from publishing stale results.
- Recover stalled media requests, release failed archive readers and enforce ZIP download size limits while streaming.
- Preserve image-cache pause behavior and release decoded image resources after errors or cancellation.
- Report partial image and mask exports accurately, skip empty downloads and reject conflicting output filenames.
- Prepare all COLMAP files before starting downloads so serialization failures cannot leave a partial file set.
- Warn before reloading reconstructions with applied edits, including deletions, transforms and camera conversions.
- Keep extremely narrow image previews at least one pixel in each dimension.

## [0.14.4] - 2026-09-13

### Changed

- Move reconstruction parsing and ownership into a worker to improve loading responsiveness.
- Reuse point-cloud and frustum resources during selection, and upload only changed frustum segments during animation.
- Render settled static scenes on demand and defer optional viewer tools until opened.
- Bound inactive image, mask, thumbnail and texture caches, with shared request scheduling and cancellation.
- Limit development-server scanning to application entrypoints and exclude SDK and scratch trees.

### Fixed

- Preserve gallery scroll position and refresh cache recency correctly during image revisits.
- Prevent stale reconstruction, image and floor-detection results from reappearing after cancellation or replacement.
- Keep picking and texture arrival working when fully transparent image planes skip drawing.

## [0.14.3] - 2026-09-09

### Fixed

- Respect explicit COLMAP frame metadata when drawing rig connections, preventing persistent false lines for repeated filenames in different folders, including extensionless video frame names.
- Share frame grouping between rig rendering and controls so visibility and availability agree, while preserving filename inference for legacy models without rig metadata.

## [0.14.2] - 2026-09-06

### Changed

- Made standard desktop buttons more compact at 32px while preserving touch targets.
- Unified image viewer button styling and aligned the image number field with navigation buttons.
- Moved Theme into Settings > Customization with consistent label and field alignment.

### Fixed

- Aligned context-menu and auto-hide switch rows and improved switch contrast in both themes.
- Made switch labels clickable and ensured keyboard activation works consistently.
- Connected shared slider, select, color, and profile labels to their controls.
- Added accessible numeric editing, slider edit focus restoration, and labels for image navigation and opacity inputs.

## [0.14.1] - 2026-09-06

### Fixed

- Restored the original Load Dataset header layout and mobile dismiss row by removing the startup theme selector.
- Kept Dark, Light, and System appearance controls in Settings, with existing saved preferences preserved.

## [0.14.0] - 2026-09-06

### Added

- Light interface mode, with Dark, Light, and System choices in Load Dataset and Settings.
- Persistent appearance preferences, cross-tab synchronization, and automatic response to system theme changes. Scene backgrounds and image colors remain independent.

### Changed

- Unified panel presets and startup actions with standard button sizing: 40px on desktop and 44px on touch. Selected and disabled states retain consistent geometry.
- Reorganized startup header controls to keep the title readable alongside the theme selector.
- Excluded scratch prototypes and browser artifacts from linting.

### Documentation

- Documented native Three.js splat migration feasibility tests. The production rendering backend remains unchanged.

## [0.13.0] - 2026-09-06

### Changed

- Simplified the Load Dataset panel, moved setup guidance into contextual help, and consolidated sample dataset and manifest actions.
- Centralized panel surfaces, buttons, form controls, selection states, and feedback styles around the Load Dataset design.
- Refined viewer and menu icons, simplified the gallery divider, and removed redundant arrows from image navigation.
- Standardized panel actions, including Reload, Reset, and Apply, with consistent sizing and recognizable disabled states.
- Made the version number open About directly.

### Fixed

- Corrected inconsistent panel borders, heading margins, and spacing across floating tools and dialogs.
- Added keyboard access and Escape dismissal to viewer panels, tooltips, and inline color editors, including focus restoration.
- Kept tooltip placement within the viewport and improved narrow-screen panel layout.

### Development

- Added a design-system guide and regression coverage for panel borders, unsupported CSS utilities, keyboard interactions, and mobile layouts.

## [0.12.0] - 2026-08-31

### Changed

- **Align and Transform are split by what they do, not by how old they are.** Align now holds every operation that works out where the scene should sit — **Center at Origin** and **Floor Detection** moved there from Transform — and groups them by goal, so the automatic way and the pick-points way of doing the same thing finally sit next to each other: *Set the origin* offers Center at Origin or 1-Point Origin, *Set the scale* offers 2-Point Scale, *Level the scene* offers Floor Detection or 3-Point Align. Transform keeps the gizmo and the sliders — the transform you dial in by hand. Both panels now show the same **Reset** and **Apply**, because there is one pending transform underneath and it should be committable from wherever you changed it; **Reload** is unchanged and stays in Transform, since re-reading the dropped files is not an alignment.

### Fixed

- Choosing a splat no longer flashes a "no splat renderer is available" warning while the compatibility renderer is still downloading — that window now shows a brief "Preparing splat renderer..." note, and the warning is reserved for the case where the download actually failed.
- When WebGPU is hidden because the page was loaded over plain HTTP, the app now says so and suggests HTTPS, instead of wrongly advising a "WebGPU-capable browser".
- The compatibility-renderer notice is informational (auto-dismissing) and appears once per session, instead of a persistent warning re-raised for every splat file.
- A compatibility-renderer download that never arrives — offline, blocked CDN, ad-blocker — now settles: the "Preparing splat renderer..." note clears and the honest "no renderer available" warning appears. It previously stayed "preparing" for the rest of the session, with the warning suppressed behind it. Note that the failure is final for the page: dropping another splat will not retry the download, so reload once the network is back.
- Asking for the compatibility renderer with `?splatBackend=spark` and then not getting it no longer leaves you without an explanation. The app now warns that the renderer could not be loaded and offers the way out — remove the setting and let the app choose a renderer, or reload. Forcing WebGPU and failing already said why; forcing the compatibility renderer said nothing about the cause, and on a dropped file could say nothing at all.
- On a browser the app already knows cannot run WebGPU, the app no longer tells the user to reload over HTTPS — advice that could not have helped there. (Over plain HTTP the browser hides WebGPU entirely, so a browser we have no other reason to rule out is still given the HTTPS advice; that case is indistinguishable from the outside.)
- The "Preparing splat renderer..." line is shown once, not simultaneously by the loading overlay and a notification.
- Retrying a splat that failed to render warns again instead of failing silently over a blank viewport, while the once-per-session compatibility notice stays once per session.
- When the WebGPU renderer fails at runtime, the message reports what the driver said without appending "Enable WebGPU in your browser" — on a machine whose browser is perfectly capable, that advice pointed at the wrong thing.
- The Align panel's hint says what is actually useful now: results stack onto one pending transform, so several operations can be combined before a single Apply.

## [0.11.0] - 2026-08-29

### Added

- An **Align** button in the viewer toolbar, exposing the gizmo toggle and the 1-point origin / 2-point scale / 3-point align tools that were previously buried in the Transform panel or the right-click menu. While a picking mode is armed the button becomes its cancel affordance — the right-click menu is taken over by picking, so there was no mouse-reachable way out. The instructional "right-click anywhere" toast is retired now that the actions are visible.
- A collapse handle on the gallery's own edge, so the panel can be hidden and restored where it lives instead of only from the far side of the toolbar.
- A Tools section in Settings listing the deletion, camera-conversion, floor-detection, and auto-hide windows, so the app's tool windows can be found by reading rather than by hunting.
- Continuous integration now runs the browser end-to-end suite on every push and pull request; it previously existed but nothing executed it.

### Changed

- **The 3D viewport opens dark by default** (the same surface tone as the interface), so the canvas and the chrome read as one instrument instead of a dark frame around a white hole. The grid is a neutral ink that recedes instead of the old orange, which was chosen for a white canvas. Pressing **B** still returns the white background, and existing profiles keep whatever background they had saved.
- Status colours are consolidated onto one palette. Success, warning, error, and info each had two to five different renderings depending on which vocabulary the code reached for; there is now a single calm tone per meaning. Eighteen leftover colour rules were deleted.
- Muted text meets the AA contrast minimum (it was 2.4:1), and the secondary tier was raised alongside it so the three text weights stay visually distinct rather than collapsing into two.
- Tool panels and hover panels reflow at the compact breakpoint instead of being shrunk with a transform, so their text renders sharp rather than scaled. Footprints are unchanged: panel widths are identical and heights land within a few pixels.
- Toolbar clusters are announced as labelled groups to assistive tech, pressing Tab wakes chrome that has faded out, the idle fade is slower, and the shortcuts panel is titled "Help" now that it also carries the About tab.
- The floating ⓘ button in the top-left corner of the viewport is gone. It opened the same Help panel as the status bar's "Shortcuts" entry and appeared in exactly the same situations, so it was redundant; the panel is still one click away there, and the `I` / `?` hotkey is unchanged.
- The gizmo toggle and the alignment tools each have one home now: the gizmo stays in Transform (whose toolbar button toggles it, and which owns the `T` shortcut), and 1-Point Origin / 2-Point Scale / 3-Point Align live in Align. They were showing in both panels, in adjacent toolbar buttons. The right-click menu still offers all four.
- The viewer↔gallery divider has a proper grab handle: a small rectangular grip fades in as you reach it — on the divider itself, or approaching from the gallery side, since the hit strip deliberately stays off the canvas — and stays lit for the whole drag, instead of a hairline that flashed a full-height bar on hover. It sits clear of the collapse chevron, and the collapsed divider shows no grip, since there is nothing to drag.

### Fixed

- Splat previews no longer download the 5 MB compatibility renderer when WebGPU will draw them — including on the first drop of a fresh session, which previously slipped through because the WebGPU renderer only reports ready after a splat canvas mounts.
- The divider's grab strip no longer overhangs the 3D viewport, where a drag that started in the canvas's rightmost 4 pixels silently resized the gallery instead of orbiting.
- The gallery's collapse tab stays fully on-screen while the gallery is collapsed; it previously lost half its width to the window edge, leaving a ~6px sliver as the reopen affordance.
- The Help panel can now be opened on touch devices, from the status bar.
- On touch devices, a tap anywhere — including the bare canvas — now wakes chrome hidden by the idle fade. Previously the only touch wake surface was the invisible box of a faded control, which nothing on screen hinted at, so idle chrome was effectively unrecoverable in practice.
- The touch status bar is 44px tall and its Help entry fills the bar, so the tap target is the visible control itself; the previous invisible tap box was centered on a 24px bar and swallowed orbit gestures that began in the strip of canvas above it.
- Idle auto-hide no longer switches itself off for the rest of the session after a click on a control that closes with the click — the load buttons, the splat chooser. The hover pause now notices its element is gone instead of waiting for a mouseout that can never arrive.
- Text labels drawn inside the 3D scene now use the interface typeface once fonts finish loading, instead of staying on a system fallback.
- Floating tool windows no longer drift upward in the stacking order across a long session; the counter resets once the last window closes.
- The "unavailable" marker in the cache-statistics tooltip is visible again.
- COLMAP's `database.db` is no longer picked up when a folder is dropped. Nothing ever read it — the viewer works from the sparse model files — but the memory tooltip listed it as a loaded "Database" resource and added its size to the JS memory total, which overstated the figure by the whole file (routinely hundreds of megabytes). The unused SQLite reader that went with it, and the 644 KB WebAssembly binary it shipped in every build, are gone too.

### Notes

- The splat renderer (5 MB) is loaded on demand and is not part of the initial page load; a test now enforces that, so it cannot regress silently.
- If WebGPU fails after successfully initializing (device loss), the compatibility renderer now starts its 5 MB download at failure time instead of having a head start — an accepted tradeoff, since prefetching it while WebGPU is healthy would re-create the download the gate exists to avoid.
- On machines whose WebGPU adapter fails intermittently, the viewer now waits out up to ~21 seconds of adapter retries (three attempts, backing off) before declaring WebGPU failed and downloading the compatibility renderer — previously the renderer was already warm on such machines. Bounded and self-healing, accepted for the same reason as above.

## [0.10.0] - 2026-08-12

### Added

- An About tab in the keyboard-shortcuts panel, collecting the brand, project links, license, and COLMAP credit that used to crowd the status bar. The status bar now carries status plus a visible "⌨ Shortcuts" entry that opens the panel — the ⓘ button and the (I) hotkey still work as before.
- Visible "Open example dataset" and "Download example manifest" links on the landing panel, for actions that were previously reachable only by right-clicking a button.
- A contract test that fails the build when the code asks for a styling class the stylesheet doesn't define. This project has no Tailwind, so an undefined class was a silent no-op; auditing every one of them restored a batch of styling that had been declared but never painted (see Fixed).

### Changed

- The viewer toolbar is grouped into four clusters — view, data, capture, app — separated by hairlines, instead of one undifferentiated column of 15 buttons. Button order is unchanged.
- Toolbar hover labels read as words instead of codes (Both, Axes, Grid, Orbit, Fly, Track, Frust, Arrow, Image, Rig, Blink, Error, Splat); true initialisms (RGB, RNB, S+P) are kept, and the disabled rig chip no longer shouts "N/A".
- The landing panel's toy-dataset button is now styled as the primary action, and "Load JSON" is renamed "Load manifest" — a manifest is what it loads.
- Loading gallery tiles show the image name once, in the caption strip, instead of repeating it in the placeholder.
- New typography: IBM Plex Sans for the interface, JetBrains Mono for hex values, hotkey chips, and numeric readouts. The mono face was named in the stylesheet but never loaded, so those readouts silently fell back to a system font. Both faces ship with the app, so a page load makes no Google Fonts request — required for GitHub Pages and the offline-capable embed mode.
- Removed the unused floating-action-button components and the style rules left orphaned by earlier cleanups. No visible change.

### Fixed

- Hover, press, and focus styling that the code declared but the stylesheet never defined now actually renders: highlight states across menus, toggles, and buttons; drop-zone hover cards sit above their trigger instead of dropping below it; the confirmation-dialog scrim dims the page behind it; the drop-zone header divider is a visible hairline; the image-detail jump input squares off against its button; caution-status text takes its intended amber.
- Panels, menus, and dialogs stack in a real layer scale instead of arbitrary class names that set no z-index at all, so a floating tool window can no longer paint over a dialog that is blocking it.
- Floating tool windows are proper dialogs for assistive tech: each carries a dialog role and an accessible name, takes focus when it opens, and returns focus to whatever opened it when it closes.
- Compact controls in touch mode get an invisible 44px tap target, so small buttons are reliably hittable on a phone without looking any different — and the expansion sits beneath its neighbors, so it can't steal their taps.
- The drop zone's controls are operable by keyboard and announced to screen readers.
- Chrome that fades out while the viewer is idle now also leaves the tab order, so Tab no longer lands on invisible controls; it stays hover-revealable as before.
- Focus rings on dropdowns and editable values appear for keyboard focus only, instead of boxing the control on a mouse click.
- The example-dataset link opens its new tab without handing that tab a handle back to the app.

## [0.9.3] - 2026-07-04

### Changed

- Scrolling out of a spherical panorama's lens now detaches immediately: with a 360° camera selected and (U) undistortion on, flicking the wheel outward with the cursor outside the circular lens deselects the camera and closes the photosphere, leaving the view where it is. (U) stays on, so the next selected camera comes straight up undistorted. Previously the wheel slowly dollied the eye out from the panorama center.

### Fixed

- Zooming out with the mouse wheel no longer crawls when the camera is close to its orbit target: the near-range step is floored to a sensible fraction of the scene so the start isn't sluggish, while the mid- and far-range zoom speed is unchanged.

## [0.9.2] - 2026-07-04

### Added

- Circular ground-truth lens for spherical (360°) panoramas: with (U) undistortion on, the viewer steps inside the photosphere and shows the panorama photo through a viewport-centered circle while the live reconstruction (points and splats) shows around it — a direct photo-vs-reconstruction comparison that stays aligned at every depth. Hover the circle to fade the photo and see the reconstruction underneath; scroll inside it to zoom the field of view with the photo staying locked to the points, like scrolling a pinhole camera's image plane.

### Changed

- (U) undistortion for spherical cameras now enters the panorama at its capture center instead of projecting a portal disk from outside the sphere. The earlier portal overlaid correctly only near one anchored depth and drifted elsewhere; from the center the photo overlays the point cloud exactly at all depths.
- Flying to a spherical camera no longer changes the field of view — a field of view you set (for example by zooming the lens) now persists as you move between panoramas — and no longer briefly shows the full panorama texture mid-flight; only the circular lens appears, once the view arrives inside the sphere.
- Origin axes are hidden by default on a fresh load (the grid still shows); toggle axes from the context menu or the View panel. Saved settings are unaffected.
- PSNR/SSIM splat metrics now apply only to the camera models the metric renderer supports (undistorted pinhole: SIMPLE_PINHOLE and PINHOLE). The PSNR/SSIM color modes and gallery border modes appear only for datasets containing at least one such camera; a compute skips unsupported images up front with a notice; and spherical, fisheye, and distorted-pinhole cameras render in their normal per-camera color under a metric mode instead of a gray "no data" color.

### Fixed

- Point size no longer stays small after viewing a Gaussian-splat dataset: the splat display preset (small, faint points) persisted into later splat-less sessions; loading a dataset without a splat now restores the normal point size and opacity.
- Scrolling a side panel or modal no longer gets captured into a camera field-of-view change while a spherical camera's lens is active.
- Zooming out from inside a panorama is smooth — the zoom no longer snaps at a floor distance.
- The (O) auto-orbit shortcut is now shown in the Camera Mode panel ("Auto Orbit (O)").
- On datasets with only spherical cameras, the camera-display button, hotkey, and context-menu entry toggle camera visibility instead of cycling through arrow/image/frustum modes that have no effect on grid spheres.

## [0.9.1] - 2026-07-03

### Added

- Hotkey (O) cycles auto orbit (off / clockwise / counter-clockwise), matching the context-menu action; listed in the hotkey help.

### Changed

- "Auto Rotate" is now called "Auto Orbit" across the UI (context menu, camera panel, settings description; the speed slider reads "Orbit Speed"). Saved settings are unaffected.

### Fixed

- Loading a dataset without any splat no longer leaves the point cloud stuck in a splat color mode from a previous session (which hid the points behind a nonexistent splat): the mode drops to RGB on load, the splat options disappear from the point panel, and the color-mode cycle (hotkey/menu) skips them too. Datasets with pickable splat tiles keep the splat modes.
- Go-to animations no longer roll the horizon mid-flight when horizon lock is on: every interpolated frame stays level instead of tilting through the shortest 3D arc and re-leveling at the end.
- Flying to a spherical (360°) camera now honors horizon lock — previously it always preserved the current roll, which could land the view sideways or upside down with the lock enabled. With the lock off, the current roll is still preserved.

## [0.9.0] - 2026-07-02

### Added

- Support all 18 COLMAP camera models (ids 0-17), including the models new in COLMAP 4.1: RAD_TAN_THIN_PRISM_FISHEYE, SIMPLE_DIVISION, DIVISION, SIMPLE_FISHEYE, FISHEYE, EUCM, and the spherical EQUIRECTANGULAR panorama model. A single camera-model registry drives parsing, display names, parameter labels, and distortion dispatch; the WASM fast-path parser accepts the new models too.
- Spherical (360°) camera rendering: EQUIRECTANGULAR cameras draw as lat/long grid spheres alongside pinhole frustums; selecting one shows its panorama as a photosphere (look-through inspection view) aligned to COLMAP's convention (image center = camera forward, validated against real spherical SfM reconstructions).
- (U) undistortion for spherical cameras: a view-tracking portal disk cropped to the sphere's silhouette, sampled by viewer ray so the panorama content overlays the point cloud from any viewpoint — the spherical equivalent of the pinhole undistorted image planes.
- Fly-to for spherical cameras stops outside the sphere and orbits its center (auto-FOV frames the sphere), and fly-to no longer re-orients the view to an assumed world-up — the current roll is preserved (COLMAP gravity is often +Y, which used to flip the scene on go-to).
- Distortion support for the new models on both CPU and GPU: EUCM, DIVISION/SIMPLE_DIVISION, SIMPLE_FISHEYE/FISHEYE, and the previously-broken RAD_TAN_THIN_PRISM_FISHEYE now render undistorted image previews correctly, guarded by a structural-exhaustiveness + CPU/GLSL numerical parity contract and independent COLMAP-derived oracle tests.
- Notify when cameras are skipped or excluded: loading a cameras.txt with unknown model names now shows an aggregate warning (previously silent console-only), and splat-PSNR computes report how many spherical images were excluded (PSNR is pinhole-only).
- Selecting a spherical camera shows a one-time "Press U to toggle the panorama overlay" tip, so the portal view is discoverable (the pinhole undistortion tip is gated on distortion coefficients, which spherical cameras don't have).

### Changed

- Camera parameter labels in the image-detail modal come from the model registry (EUCM shows alpha/beta, all COLMAP 4.1 models labeled; FOV's fifth parameter now displays as ω).
- The Data panel no longer shows a spherical camera's panorama width as its "Focal" value.
- Spherical grid spheres dim with the same standby/unselected opacity rules as pinhole frustums — and brighten on hover like them; their invisible hit targets are instanced (the camera-size slider no longer rebuilds per-camera geometry).
- The image-detail modal shows a spherical camera's entry as `panorama=WxH` instead of an empty parameter list, and the (U) hotkey description now reads "Toggle undistorted view (panorama overlay for 360 cameras)".
- The Camera Display panel hides its pinhole-only controls (display Mode, Selection α) when a reconstruction contains only spherical cameras — those controls have no effect on grid spheres; mixed datasets keep them.

### Fixed

- Text export corrupted values in scientific notation and large integers (e.g. a 5e-10 distortion coefficient exported as 0.5, 1e16 as "1") — camera params, quaternions, and point coordinates now round-trip exactly through cameras/images/points3D .txt.
- Model 11 (RAD_TAN_THIN_PRISM_FISHEYE) reconstructions rendered with no distortion applied at all.
- Division-model undistortion returned invalid results past the model's horizon for strong barrel coefficients, and EUCM had a NaN hole at an exact FOV boundary — both now report invalid samples like their sibling models.

## [0.8.2] - 2026-06-24

### Fixed

- Stop flooding the console and network when a dataset's ground-truth images don't match the sparse model (e.g. raw frames vs the undistorted set COLMAP was solved on): WebGPU PSNR now detects the systematic metric-image/camera size mismatch once, logs a single summary, and skips the remaining images instead of failing every one. Mask probing also stops after repeated misses on a maskless dataset rather than firing two 404s per image.

## [0.8.1] - 2026-06-23

### Added

- Resolve images for datasets that renamed them to sequential placeholders (e.g. `0.jpg`) before running COLMAP and ship an `image_mapping.csv` mapping those names back to the original files (such as wildflow coral datasets). A pluggable image-source resolver maps each COLMAP image name to its real path — including images split across multiple folders — and falls back to the discovered images directory for any unmapped names.

## [0.8.0] - 2026-06-23

### Added

- Lazy on-demand loading for remote datasets with many splats: discover every splat tile, pick one in a new Splat Picker (or stay on the COLMAP scene), and download the selected tile on demand while previous tiles are offloaded to bound memory.
- COLMAP model discovery for Hugging Face and direct URLs that finds the reconstruction wherever it lives (`colmap/`, repo root, `sparse/0/`, …) and locates the images directory, instead of requiring `sparse/0/`.
- Byte-level download progress (e.g. "45 MB / 120 MB") for COLMAP files and splats in the loading overlay.
- Automatically switch to a splat display mode when a splat is selected or loaded.

### Changed

- Replace the deprecated mp4-muxer library with Mediabunny for WebCodecs MP4 recording.
- Default fisheye cameras to cropped undistortion mode.
- Update GitHub Actions runtime actions (checkout/setup-node to v6).

### Fixed

- Fix OpenCV-fisheye and OpenCV camera undistortion (≥90°/FOV-singularity guard, Newton inverse with Jacobian, degenerate-parameter guards, and full-frame validity culling).
- Load splat tiles whose filenames contain `#`, spaces, or other special characters instead of failing with 404 (URL path segments are encoded once, and double-encoding on directory-listing hosts is avoided).
- Fix MP4 recordings dropping frames at 2×/3×/4× playback speeds.
- Fix lazy splat-selection race conditions, a stuck loading overlay, and unbounded reads while classifying remote splats.

## [0.7.8] - 2026-06-13

### Added

- Add Spark splat rendering fallback for browsers without reliable WebGPU support.
- Add WebGPU unsupported warnings that point users toward WebGPU-capable browsers for full features.
- Detect generic PLY point clouds separately from Gaussian-splat PLY files and load them as 3D points.

### Changed

- Keep WebGPU PSNR/SSIM computation on the WebGPU path only, avoiding Spark/frontend renderer crosstalk.
- Hide PSNR/SSIM camera-frustum and gallery visualization paths while Spark is the active splat backend.

### Fixed

- Fix WebGPU PSNR/SSIM startup regressions and stale metric UI after Spark fallback.
- Avoid Spark teardown errors during renderer disposal and backend switching.
- Fix Three shader include resolution for Spark splat rendering.

## [0.7.7] - 2026-06-09

### Fixed

- Load all discovered remote `.spz` and `.ply` splat files from Hugging Face and directory URLs instead of only the preferred candidate.

## [0.7.6] - 2026-06-09

### Added

- Add gallery/list thumbnail display options for image, masked image, inverse masked image, mask, and hover mask.

### Changed

- Include gallery view, sort, border, thumbnail, column, and camera-filter settings in copied share and embed URLs.
- Treat mask files as alpha masks for gallery masked-image thumbnails and splat PSNR/SSIM metrics.
- Include WebGPU splat loading in the initial loading progress flow with calibrated read, decode, upload, and first-frame phases.
- Reduce image-plane thumbnail and frustum texture main-thread spikes by processing decode/resize/cache work in smaller batches.

### Fixed

- Fix WebGPU splat loading notification cleanup causing recursive React updates.
- Fix WebGPU splat overlay sizing to use the actual Three canvas backing buffer, avoiding subpixel image-frustum/splat misalignment at fractional viewport sizes.
- Avoid smooth virtual-gallery scroll warnings when selecting cameras in dynamically sized list layouts.

## [0.7.5] - 2026-06-08

### Added

- Add `H` hotkey support for cycling horizon lock modes.
- Add gallery/list border coloring options for none, camera, PSNR, and SSIM.
- Add splat-aware transform persistence for applied transforms, share URLs, reload prompts, and export warnings.

### Changed

- Default splat datasets to Splats + Points mode with smaller, translucent points.
- Default floor detection down direction toward the side with fewer cameras.
- Hide the gallery header unless the pointer is over the top of the gallery.
- Combine PSNR and SSIM into one PSNR/SSIM column in gallery list view.
- Include axes, grid, and gizmo in the default idle auto-hide set.

### Fixed

- Fix image plane thumbnails rendering as white rectangles by aligning local texture loading with the published release behavior.
- Apply transforms correctly to splat rendering and PSNR evaluation paths.
- Preserve splat state while switching active splat files in the same dataset.
- Switch point-picking transform tools to a point-visible display mode when the current display lacks points.

## [0.7.1] - 2026-06-04

### Fixed

- Propagate parse failures from URL and ZIP loaders so failed imports no longer report success.
- Support large inline share manifests without 16-bit length overflows or Base64 stack overflows.
- Clear pending touch long-press timers when scene controls unmount or touch mode is disabled.

## [0.7.0] - 2026-06-03

### Added

- Splat point-cloud rendering support with dedicated runtime store facades and render-policy tests.
- Browser and Python validation coverage for export, archive loading, gallery, modals, viewer controls, and COLMAP round trips.
- Typed helpers for camera-model conversion, URL/share state, ZIP/archive handling, DOM targets, canvas guards, and numeric/color parsing.

### Changed

- Decomposed the gallery, image-detail modal, viewer controls, camera frustums, origin axes, trackball controls, and export panels into focused components, view models, policy helpers, and store facades.
- Hardened persisted-store migrations, configuration import/export, URL-loaded datasets, and file-drop workflows around explicit validation boundaries.
- Updated release deployment to run the full project check before publishing versioned builds.

### Fixed

- Prevented generated Playwright CLI snapshots from appearing as release artifacts.
- Improved cleanup for object URLs, ZIP archives, WASM fallbacks, screenshot recording resources, and texture/cache lifecycles.
- Tightened parser and writer behavior for COLMAP text/binary exports, masks, image paths, camera models, rigs, and point filtering.

## [0.3.0] - 2026-01-20

### Added

- **WASM Reconstruction Module**: In-browser WASM-based reconstruction processing
  - Parse and manipulate reconstruction data directly in WebAssembly
  - Improved performance for large datasets
- **Image Statistics Parser**: New parser for computing image-level statistics
  - Track coverage, reprojection errors, and observation counts per image
- **Enhanced Point Cloud Visualization**:
  - Improved GPU-instanced rendering performance
  - Better color mode transitions
- **Camera Frustum Tooltips**: Hover tooltips showing image info and statistics
- **Mobile Layout Improvements**: Better responsive design for mobile devices
- **Stat Histograms**: Visual distribution histograms for numerical statistics
- **Reset/Upload Config Buttons**: Quick actions in startup panel

### Changed

- Enhanced writers module with more export format options
- Improved TrackballControls with smoother navigation
- Better image detail modal with enhanced metadata display
- Refactored camera intrinsics utilities for cleaner code
- Updated ESLint config to exclude WASM build artifacts

### Fixed

- Fixed match data not reloading correctly when opening new dataset with existing dataset open
- Fixed lazy-loaded 2D points cache not clearing when loading new dataset
- Fixed state declaration order in CameraFrustums component
- Fixed ESLint warnings for React hooks patterns

## [0.2.5] - 2026-01-19

### Added

- **Rig Blink Mode**: Toggle between rig camera views for multi-camera setups
- Dotted line icon indicator for rig mode

### Changed

- Consolidated CSS styling
- Fixed loading panel behavior

## [0.2.4] - 2026-01-18

### Added

- **WASM Module**: WebAssembly support for reconstruction processing
- **Rig Detection**: Automatic detection of multi-camera rig setups
- **Axis System Improvements**: Better coordinate system visualization

## [0.2.3] - 2026-01-17

### Added

- **Lite Parser**: Optimized parser for handling large datasets efficiently

## [0.2.2] - 2026-01-16

### Changed

- Version bump with stability improvements

## [0.2.1] - 2026-01-15

### Added

- Major feature update with multiple enhancements

## [0.2.0] - 2026-01-14

### Added

- **Context Menu**: Right-click context menu for 3D viewer actions
- **Config Registry**: Centralized configuration management system
- **Point Picking Tools**: Interactive point selection for measurements
- **Transform Gizmo**: Visual transform manipulation controls
- **Export Functionality**: Export reconstructions to various formats
- **Keyboard Shortcuts**: Comprehensive hotkey support
- **Settings Persistence**: LocalStorage-based settings save/restore
- **Version Display**: Version number in status bar

### Changed

- Improved camera controls and gizmo UX
- Enhanced gallery with better tooltips and labels
- Better design system consistency
- Improved computational efficiency across codebase

### Fixed

- Image panel reset on new dataset load
- Gallery text truncation and wrapping
- Shift+Scroll zoom behavior in gallery
- Point cloud color saturation issues
- Hover transparency on selected frustums
- COLMAP file detection robustness

## [0.1.2] - 2026-01-13

### Added

- **Mask Overlay Support**: Load mask images from `/masks` folder mirroring the images folder structure
  - Supports exact filename match (`masks/photo.jpg`) and `.png` suffix (`masks/photo.jpg.png`)
  - Toggle mask overlay in Image Detail Modal with adjustable opacity slider
  - Press 'M' keyboard shortcut to toggle mask on/off
  - Robust path matching handles various folder structures

### Changed

- Improved file finding logic for COLMAP files (better handling of nested directories)
- Refactored frustum texture loading into dedicated hook for better code organization
- Updated README with clearer project description

## [0.1.1] - 2026-01-13

### Changed

- Simplified README to focus on user documentation
- Moved development documentation to CONTRIBUTING.md

## [0.1.0] - 2026-01-13

### Added

- **3D Point Cloud Visualization**: View colored point clouds with adjustable point size
- **Color Modes**: RGB, reprojection error, and track length coloring options
- **Camera Frustums**: Display camera positions and orientations in 3D space
- **Image Plane Textures**: Optional texture display on camera frustums
- **Image Gallery**: Browse reconstruction images in grid or list view
- **Camera Filtering**: Filter images by camera ID in the gallery
- **Image Detail Modal**: View detailed image metadata, camera parameters, and statistics
- **2D/3D Keypoint Visualization**: Toggle display of keypoints in image detail view
- **Match Visualization**: Side-by-side view of matched images with green connecting lines (COLMAP style)
- **Interactive 3D Controls**: Smooth trackball navigation with zoom, pan, and rotation
- **Fly-to-Camera**: Right-click camera to animate view to that camera's perspective
- **Point Filtering**: Filter point cloud by minimum track length
- **Rainbow Mode**: Animated CMY color cycling for selected points and cameras
- **Auto-Rotate**: Optional automatic rotation of the 3D view
- **Background Color**: Customizable viewer background color
- **Axes Display**: Optional coordinate axes overlay with adjustable opacity
- **COLMAP File Support**: Parse binary and text formats for cameras, images, and points3D
- **Database Support**: Load COLMAP SQLite database files (.db)
- **Drag-and-Drop Loading**: Drop COLMAP folders or files directly into the browser
- **Responsive Layout**: Resizable panels for gallery and 3D viewer
- **Status Bar**: Display loading status and statistics
- **GitHub Pages Deployment**: Automatic CI/CD deployment via GitHub Actions

### Technical

- Built with React 19, Three.js, React Three Fiber, and Zustand
- Vite 7 build system with optimized chunking
- Tailwind CSS 4 for styling
- Deno 2.0 / Node.js 22 runtime support
- TypeScript for type safety
- Deno native test runner for testing

[Unreleased]: https://github.com/ColmapView/colmapview.github.io/compare/v0.27.3...HEAD
[0.27.3]: https://github.com/ColmapView/colmapview.github.io/compare/v0.27.2...v0.27.3
[0.27.2]: https://github.com/ColmapView/colmapview.github.io/compare/v0.27.1...v0.27.2
[0.27.1]: https://github.com/ColmapView/colmapview.github.io/compare/v0.27.0...v0.27.1
[0.27.0]: https://github.com/ColmapView/colmapview.github.io/compare/v0.26.1...v0.27.0
[0.26.1]: https://github.com/ColmapView/colmapview.github.io/compare/v0.26.0...v0.26.1
[0.26.0]: https://github.com/ColmapView/colmapview.github.io/compare/v0.25.19...v0.26.0
[0.20.1]: https://github.com/ColmapView/colmapview.github.io/compare/v0.19.11...v0.20.1
[0.17.2]: https://github.com/ColmapView/colmapview.github.io/compare/v0.17.1...v0.17.2
[0.16.4]: https://github.com/ColmapView/colmapview.github.io/compare/v0.16.3...v0.16.4
[0.16.3]: https://github.com/ColmapView/colmapview.github.io/compare/v0.16.1...v0.16.3
[0.16.1]: https://github.com/ColmapView/colmapview.github.io/compare/v0.16.0...v0.16.1
[0.16.0]: https://github.com/ColmapView/colmapview.github.io/compare/v0.15.4...v0.16.0
[0.15.4]: https://github.com/ColmapView/colmapview.github.io/compare/v0.15.3...v0.15.4
[0.15.3]: https://github.com/ColmapView/colmapview.github.io/compare/v0.15.2...v0.15.3
[0.15.2]: https://github.com/ColmapView/colmapview.github.io/compare/v0.15.1...v0.15.2
[0.15.1]: https://github.com/ColmapView/colmapview.github.io/compare/v0.15.0...v0.15.1
[0.15.0]: https://github.com/ColmapView/colmapview.github.io/compare/v0.14.5...v0.15.0
[0.14.5]: https://github.com/ColmapView/colmapview.github.io/compare/v0.14.4...v0.14.5
[0.14.4]: https://github.com/ColmapView/colmapview.github.io/compare/v0.14.3...v0.14.4
[0.12.0]: https://github.com/ColmapView/colmapview.github.io/compare/v0.11.0...v0.12.0
[0.11.0]: https://github.com/ColmapView/colmapview.github.io/compare/v0.10.0...v0.11.0
[0.10.0]: https://github.com/ColmapView/colmapview.github.io/compare/v0.9.3...v0.10.0
[0.9.3]: https://github.com/ColmapView/colmapview.github.io/compare/v0.9.2...v0.9.3
[0.9.2]: https://github.com/ColmapView/colmapview.github.io/compare/v0.9.1...v0.9.2
[0.9.1]: https://github.com/ColmapView/colmapview.github.io/compare/v0.9.0...v0.9.1
[0.9.0]: https://github.com/ColmapView/colmapview.github.io/compare/v0.8.2...v0.9.0
[0.8.2]: https://github.com/ColmapView/colmapview.github.io/compare/v0.8.1...v0.8.2
[0.8.1]: https://github.com/ColmapView/colmapview.github.io/compare/v0.8.0...v0.8.1
[0.8.0]: https://github.com/ColmapView/colmapview.github.io/compare/v0.7.8...v0.8.0
[0.7.8]: https://github.com/ColmapView/colmapview.github.io/compare/v0.7.7...v0.7.8
[0.7.7]: https://github.com/ColmapView/colmapview.github.io/compare/v0.7.6...v0.7.7
[0.7.6]: https://github.com/ColmapView/colmapview.github.io/compare/v0.7.5...v0.7.6
[0.7.5]: https://github.com/ColmapView/colmapview.github.io/compare/v0.7.1...v0.7.5
[0.7.1]: https://github.com/ColmapView/colmapview.github.io/compare/v0.7.0...v0.7.1
[0.7.0]: https://github.com/ColmapView/colmapview.github.io/compare/v0.6.1...v0.7.0
[0.3.0]: https://github.com/ColmapView/colmapview.github.io/compare/v0.2.5...v0.3.0
[0.2.5]: https://github.com/ColmapView/colmapview.github.io/compare/v0.2.4...v0.2.5
[0.2.4]: https://github.com/ColmapView/colmapview.github.io/compare/v0.2.3...v0.2.4
[0.2.3]: https://github.com/ColmapView/colmapview.github.io/compare/v0.2.2...v0.2.3
[0.2.2]: https://github.com/ColmapView/colmapview.github.io/compare/v0.2.1...v0.2.2
[0.2.1]: https://github.com/ColmapView/colmapview.github.io/compare/v0.2.0...v0.2.1
[0.2.0]: https://github.com/ColmapView/colmapview.github.io/compare/v0.1.2...v0.2.0
[0.1.2]: https://github.com/ColmapView/colmapview.github.io/compare/v0.1.1...v0.1.2
[0.1.1]: https://github.com/ColmapView/colmapview.github.io/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/ColmapView/colmapview.github.io/releases/tag/v0.1.0
