# Unified VFS & In-Browser WebSfM Design

**Status:** Design specification (pre-implementation, revised after Round 2 architecture audit)  
**Reference upstream baseline:** [`fdahle/websfm`](https://github.com/fdahle/websfm) v1.1.1, commit `8c9e20b5a75426aee600ed3fa7d3c4ca11a89c1c` (MIT License)

This document specifies the architecture for integrating WebSfM's Structure-from-Motion (SfM) engine into ColmapView and unifying all dataset loading onto a layered Virtual Filesystem (`src/vfs/`) with a session-scoped OPFS overlay. The goal is a single client-side workflow:

```text
Local folder / ZIP / Video / Remote URL (HF, Drive ZIP, HTTP, Buckets)
    │
    ▼
SceneVfs + MediaLayer ──► Sparse SfM (WebSfM) ──► SparseLayer (COLMAP) ──► 3DGS Training / Viewer / Export
```

The WebSfM integration mirrors ColmapView's existing 3DGS training architecture ([`vendor/gs-toolbox`](../vendor/gs-toolbox/README.md) + [`src/splat/training/`](../src/splat/training/train.ts) + [`TrainingControl.tsx`](../src/components/viewer3d/TrainingControl.tsx)): a minimal pinned vendored core, lazy dynamic loading on first use, isolated GPU/worker execution, live 3D preview streaming, and clean commit back into the store without reloading the dataset.

---

## 1. Agreed Design Decisions

| Area | Decision |
| --- | --- |
| **Scope (v1)** | Sparse SfM + perspective COLMAP output feeding the existing viewer, export, and 3DGS training. Dense MVS (PatchMatch), Poisson meshing, fisheye SfM output, and the `.websfm` archive format are out of scope for v1. |
| **Entry points** | Local photo folders/ZIPs, raw videos (`.mp4`/`.mov`/`.webm`), remote photo-only folders on Hugging Face & S3/R2 Buckets, image-only ZIP archives on Google Drive (no new OAuth scopes), and re-running/extending SfM on existing scenes. |
| **Data loading** | Full unified VFS rewrite replacing `LoadedFiles`, separate local/archive/URL adapters, and ad-hoc camera importers. Preserves 100% parity with all 10 camera formats, remote providers, and the E2E matrix documented in [supported-dataset-paths.md](supported-dataset-paths.md). |
| **Storage & persistence** | Session-scoped OPFS overlay directory (`colmapview-session-<uuid>/`) with a dedicated recursive Web Locks sweeper for SIFT features, matches, extracted video frames, upright-normalized EXIF copies, and derived outputs. Explicit Export to save. |
| **Drop onto active scene** | Smart auto-routing: splats, masks, and YAML merge automatically; a new complete COLMAP dataset or archive replaces; extra photos or videos prompt **"Add to current scene"** vs **"Open as new scene"**. An explicit **`+ Add media`** UI action also mounts extra media directly. |
| **Raw video ingest** | Extraction dialog on video load (target frame count or FPS + optional sharpness filtering) → single-pass sequential `mediabunny` decode (with sliding-window best-frame buffer and container-rotation bake) into the VFS OPFS overlay so extracted frames behave identically to regular photos. |
| **SfM backends** | Rust/WASM SIFT + WebGPU (`match.wgsl`) & WASM brute-force matching + VLAD pair retrieval + RANSAC fundamental-matrix verification + incremental SfM & Levenberg–Marquardt bundle adjustment (~531 KB core WASM, zero external ML model weights). |
| **Companion packages** | `exifr` (EXIF focal/sensor/GPS/orientation) + lazy `reconstruction-mt` (auto-used only when `crossOriginIsolated`) + lazy `imagecodec` WASM (unlocks TIFF pixel decoding across Gallery, SfM, and 3DGS). |
| **Lens distortion & pixel centers** | Emit `+0.5`-shifted COLMAP half-integer pixel centers with perspective distortion models (`PINHOLE`, `SIMPLE_RADIAL`, `RADIAL`, `OPENCV`, or `FULL_OPENCV` when `k3 !== 0`; `b1 = b2 = 0`; promote single-focal models when `|fx - fy| > 1e-9`) and raw distorted 2D coordinates. Fisheye is excluded in v1 because both 3DGS ([`trainingCamera.ts`](../src/splat/training/trainingCamera.ts#L76-L78)) and `seedFromModel` reject fisheye. |
| **EXIF orientation** | Keep strict `UNSUPPORTED_IMAGE_ORIENTATION` rejection on externally imported non-native camera datasets. For photo-only / SfM workflows, keep `orientation === 1` originals untouched and materialize format-safe upright-baked (`orientation === 1`) copies in `OpfsOverlayMount` **only** for photos with EXIF `orientation !== 1` (JPEG → `.jpg`, PNG/WebP/TIFF → `.png` to preserve alpha and avoid byte/extension mismatches). Every consumer (Gallery, SfM, 3DGS, COLMAP export, desktop COLMAP/PyCOLMAP) shares one consistent upright pixel frame. |
| **UI & live preview** | Mirror [`TrainingControl.tsx`](../src/components/viewer3d/TrainingControl.tsx) / [`TrainingPanel.tsx`](../src/components/viewer3d/panels/TrainingPanel.tsx): compact toolbar SfM control (+ prominent CTA in unposed media mode), 3–4 controls (Quality / max image size, Pairing: Auto / Sequential / Exhaustive / Retrieval, Camera grouping & lens model), and live 3D incremental camera & point-cloud preview in `Scene3D`. |
| **Extending / re-running posed scenes** | Fast pose-locked incremental extension (`seedFromModel`) when session OPFS features exist (with detect/lens controls locked to the session fingerprint); full **"Re-run SfM from scratch"** for any scene (explicitly noted when adding photos to externally imported COLMAP/NeRF models without descriptors). |
| **Vendoring** | Pinned `vendor/websfm-core` package (`"websfm-core": "file:vendor/websfm-core"` in [`package.json`](../package.json)), matching `vendor/gs-toolbox`, with a closure-verifying sync script (`scripts/websfm/sync.mjs`) and license notices in [`public/licenses/supplements.json`](../public/licenses/supplements.json) validated by [`viteLicenseNotices.ts`](../viteLicenseNotices.ts). |

---

## 2. Current Data-Loading Bottlenecks

ColmapView's current loader was designed to inspect a single pre-solved reconstruction and was later expanded across ten camera schemas, archives, remote providers, video bindings, and standalone splats/clouds. In-browser SfM exposes five structural limits:

1. **Fake images-only reconstructions.** [`createImagesOnlyReconstruction`](../src/utils/fileClassification.ts#L169-L226) and [`fileDropzoneImagesOnly.ts`](../src/hooks/fileDropzoneImagesOnly.ts) synthesize a dummy `1920×1080` `PINHOLE` camera with identity poses (`[1, 0, 0, 0]` / `[0, 0, 0]`) and deduplicate entries by `file.name`. Subfolder captures with repeated basenames (such as `cam0/0001.jpg` and `cam1/0001.jpg`) collide, and downstream code has to guess whether a scene has real 3D poses by checking derived state like `pointCount` ([`useTrainingStoreFacade.ts`](../src/components/viewer3d/useTrainingStoreFacade.ts#L34)).
2. **Eager directory scanning discards handles.** [`scanEntry` / `scanDirectoryHandle`](../src/utils/fileScanning.ts) and [`fileDropzoneLocalSources.ts`](../src/hooks/fileDropzoneLocalSources.ts) flatten every dropped or picked folder into an eager `Map<string, File>`, discarding the `FileSystemDirectoryHandle`, and [`collectImageFiles`](../src/utils/imageFileUtils.ts#L68-L83) duplicates entries across multiple suffix/case lookup keys.
3. **Fragmented source state.** Source ownership is split across `LoadedFiles`, `droppedFiles`, `sourceType`, `imageUrlBase`, `cameraImport`, `nativeMedia`, `videoFrames`, and module-level ZIP/URL caches coordinated inside [`fileDropzoneWorkflow.ts`](../src/hooks/fileDropzoneWorkflow.ts) (736 lines) and [`reconstructionStore.ts`](../src/store/reconstructionStore.ts) (820 lines). Incremental scene mutations (add photos → run SfM → tweak settings → train 3DGS → export) are difficult to express cleanly.
4. **No structured OPFS compute workspace.** [`temporaryStorage.ts`](../src/archive/temporaryStorage.ts) and [`sceneFiles.ts`](../src/utils/sceneFiles.ts) provide reliable OPFS streaming and Web Locks crash cleanup, but only for **flat** disposable scratch files matching `/^(archive|download|export|spatial|model|splat)-[\da-f-]+$/i` (removed non-recursively). There is no namespaced session directory for reusable SIFT descriptors, verified match graphs, extracted video frames, upright EXIF copies, or generated COLMAP binaries.
5. **Standalone video and EXIF-rotated photo gaps.** [`videoInput.ts`](../src/dataset/video/videoInput.ts) (`mediabunny`) only decodes frames already referenced by manifest-bound COLMAP timestamps; raw video files cannot launch a scene. Separately, [`trainingPhoto.worker.ts`](../src/splat/training/trainingPhoto.worker.ts#L30-L32), [`importedMedia.ts`](../src/dataset/importers/importedMedia.ts#L26-L28), and [`cameraDatasetPackageExport.ts`](../src/parsers/cameraDatasetPackageExport.ts#L103-L104) all enforce `orientation === 1`, blocking unnormalized portrait phone captures from raw photo SfM → 3DGS → COLMAP export unless normalized cleanly.

---

## 3. Unified Virtual Filesystem Architecture (`src/vfs/`)

Every dataset source mounts behind one read-only `VfsMount` interface, layered beneath a single writable session-scoped OPFS overlay (`WritableVfsOverlay`). Importers, Export, 3DGS training, and WebSfM consume raw bytes through `SceneVfs` and never branch on `local | zip | url | manifest | video`.

### 3.1 Core Interfaces

```ts
/** Canonical POSIX path relative to a mount's owning scene root: no leading '/', no '.'/'..', no backslashes. */
export type VfsPath = string & { readonly __brand: 'VfsPath' };

/**
 * Exact external resource reference for absolute, cross-origin, or signed/query-bearing URLs
 * (e.g., manifest imageNameToUrl, camera JSON absolute links, list.txt HTTP entries).
 */
export interface ExternalUrlBinding {
  readonly url: string;
  readonly filename: string;
  readonly size?: number;
}

/** Preserved dataset origin for Share links (#d=...), Publishing, Hub launches, and Reload. */
export interface SourceProvenance {
  readonly kind: 'local-dir' | 'dropped' | 'local-archive' | 'remote-url' | 'manifest' | 'huggingface' | 'google-drive' | 'bucket' | 'hub';
  readonly sourceName: string | null;
  readonly sourceUrl?: string | null;
  readonly manifest?: import('../types/manifest').ColmapManifest | null;
  readonly boundViewerState?: import('../utils/publishedViewerState').PublishedViewerState | null;
}

export interface VfsStat {
  path: VfsPath;
  size: number;
  lastModified?: number;
  kind: 'file' | 'directory';
  /** Immutable identity token used for cache keys (e.g., ETag, size+mtime, archive CRC). */
  fingerprint?: string;
}

export interface VfsReadOptions {
  signal?: AbortSignal;
  priority?: 'selected' | 'visible' | 'metric' | 'prefetch';
  maxBytes?: number;
  onProgress?: (loaded: number, total: number) => void;
}

export interface VfsMount {
  readonly id: string;
  readonly kind: 'local-dir' | 'dropped' | 'archive' | 'remote' | 'url-table' | 'overlay';
  readonly readonly: boolean;
  /** True when the mount supports complete enumeration without heuristic probing. */
  readonly enumerable: boolean;
  /** Optional subdirectory inside this mount where the selected camera/COLMAP model lives (keeps '../' sibling media inside the owning scene root). */
  readonly modelSubdir?: VfsPath;
  list(prefix?: VfsPath, signal?: AbortSignal): Promise<readonly VfsStat[]>;
  stat(path: VfsPath, signal?: AbortSignal): Promise<VfsStat | null>;
  readFile(path: VfsPath, options?: VfsReadOptions): Promise<File | null>;
  readRange(path: VfsPath, offset: number, length: number, options?: VfsReadOptions): Promise<Uint8Array | null>;
  /**
   * Returns a StructuredCloneable, disk-backed File supporting file.slice() inside Web Workers
   * (ReconstructionLoadFiles and PagedSplatRequest strictly require File; ArchiveByteSource
   * closures in src/archive/byteSource.ts cannot cross postMessage).
   */
  openSeekableFile(path: VfsPath, options?: VfsReadOptions): Promise<File | null>;
  dispose(): Promise<void>;
}

export interface WritableVfsOverlay extends VfsMount {
  readonly readonly: false;
  /** OPFS directory name when disk-backed, allowing SfM/video workers to open it directly via src/vfs/opfsIo.ts without main-thread copies. */
  readonly opfsDirectoryName: string | null;
  write(path: VfsPath, data: Blob | ArrayBufferView | ReadableStream<Uint8Array>, signal?: AbortSignal): Promise<VfsStat>;
  remove(path: VfsPath, signal?: AbortSignal): Promise<void>;
  removePrefix(prefix: VfsPath, signal?: AbortSignal): Promise<void>;
  getFileHandle?(path: VfsPath): Promise<FileSystemFileHandle | null>;
}

export interface SceneVfs {
  readonly overlay: WritableVfsOverlay;
  readonly provenance: SourceProvenance;
  readonly mounts: readonly { mountPoint: VfsPath; mount: VfsMount }[];
  mountLayer(mount: VfsMount, mountPoint?: VfsPath): void;
  unmountLayer(mountId: string): Promise<void>;
  list(prefix?: VfsPath, signal?: AbortSignal): Promise<readonly VfsStat[]>;
  stat(path: VfsPath, signal?: AbortSignal): Promise<VfsStat | null>;
  readFile(path: VfsPath, options?: VfsReadOptions): Promise<File | null>;
  readRange(path: VfsPath, offset: number, length: number, options?: VfsReadOptions): Promise<Uint8Array | null>;
  openSeekableFile(path: VfsPath, options?: VfsReadOptions): Promise<File | null>;
  writeOverlay(path: VfsPath, data: Blob | ArrayBufferView | ReadableStream<Uint8Array>, signal?: AbortSignal): Promise<VfsStat>;
  dispose(): Promise<void>;
}
```

### 3.2 Mount Implementations

| Mount | Backed by | Behavior & preserved limits |
| --- | --- | --- |
| `LocalDirectoryMount` | `FileSystemDirectoryHandle` | Retains the directory handle from `showDirectoryPicker()` lazily instead of flattening every `File` upfront. `list()` walks metadata on demand; `readFile()` / `openSeekableFile()` calls `getFile()` lazily and surfaces `NotReadableError` cleanly if a file changed or was removed on disk. Strictly read-only. |
| `DroppedFilesMount` | Drag-and-drop `File` tree | Resolves `entry.file()` **during the drop scan** (never retains revocable `FileSystemFileEntry` handles past drop completion, since browsers invalidate entries after the drag event). The resulting `File` objects are already lazy disk-backed Blob handles consuming near-zero pixel RAM until read. Preserves hierarchical canonical paths without flattening keys. |
| `ArchiveMount` | Existing `src/archive/` worker (local ZIP/TAR + ranged remote ZIP/TAR) | Serves `list()` from the parsed central directory / TAR index and `readFile()` via lazy single-entry extraction. Because `ArchiveByteSource` ([`byteSource.ts`](../src/archive/byteSource.ts)) contains non-cloneable async closures and both [`ReconstructionLoadFiles`](../src/wasm/reconstructionProtocol.ts#L31-L40) and [`PagedSplatRequest`](../src/splat/pagedSplatProtocol.ts) strictly require `File`, `openSeekableFile()` returns a zero-copy `archiveFile.slice(offset, offset + size)` wrapped as a `File` for uncompressed (stored) local ZIP/TAR entries, and streams compressed/remote entries into a disk-backed `File` inside `OpfsOverlayMount`. Preserves the 2 GiB local ZIP limit, CRC checks, and 64 MiB per-media extraction limit. |
| `RemoteHttpMount` | Fetch + `urlMediaScheduler` + HF/Bucket/Manifest providers | Anchored at the **owning scene root** (storing `modelSubdir` separately) so scoped HF URLs like `kicker/dslr_calibration_jpg` resolve sibling `images/` and `masks/` inside the mount ([`urlLoaderColmapDiscovery.ts`](../src/hooks/urlLoaderColmapDiscovery.ts#L75-L103)). Reuses [`urlMediaScheduler`](../src/dataset/urlMediaScheduler.ts) for priority, request coalescing, and HTTP 429 retry backoff. Preserves HF limits (50 pages / 100,000 entries / 16 MiB per page). For large remote clouds/splats, `openSeekableFile()` streams to OPFS via [`sceneFiles.ts`](../src/utils/sceneFiles.ts). Supports **photo-only folder discovery** on **Hugging Face** and **S3/R2 Buckets**. Google Drive ([`api.ts`](../src/features/googleDrive/api.ts)) stays archive-based (supporting **image-only ZIP archives** via `ArchiveMount` with existing OAuth scopes, avoiding new `drive.files.list` scope verification — see [google-oauth-verification.md](google-oauth-verification.md)). Generic HTTP URLs still require a manifest or explicit `list.txt`. |
| `UrlTableMount` | `ReadonlyMap<VfsPath, ExternalUrlBinding>` | Handles split-host, absolute, cross-origin, and signed/query-bearing URLs (`imageNameToUrl`, camera JSON absolute URLs, `list.txt` HTTP entries) while keeping the exact original URL and query string untouched. Can be stacked alongside `RemoteHttpMount` and `ArchiveMount` (supporting manifests that pair remote HTTP models with remote ranged media archives, [`urlLoaderMediaArchives.ts`](../src/hooks/urlLoaderMediaArchives.ts)). |
| `OpfsOverlayMount` | OPFS directory `colmapview-session-<uuid>/` | Writable session workspace guarded by its **own Web Lock (`colmapview-session:<uuid>`) and recursive directory sweeper** (`removeEntry(name, { recursive: true })`), separate from [`temporaryStorage.ts`](../src/archive/temporaryStorage.ts)'s flat-file sweeper. Exposes `opfsDirectoryName` so SfM and video workers read/write large artifacts directly in OPFS through `src/vfs/opfsIo.ts` (`createSyncAccessHandle()` in Dedicated Workers for Chromium/Firefox/Safari compatibility with `createWritable()` fallback; `createWritable()` on the main thread). Falls back to a bounded in-memory `Map` overlay when OPFS is unavailable (e.g., private browsing). |

### 3.3 Overlay Namespaces

All writable session artifacts live inside well-known prefixes in `OpfsOverlayMount`:

```text
colmapview-session-<uuid>/
  media/video/<video-id>/<frame-NNNN>.jpg   # Extracted video frames (baked upright)
  media/oriented/<media-hash>.<ext>         # Upright-baked copies ONLY for EXIF orientation !== 1 (.jpg for JPEG, .png for PNG/WebP/TIFF)
  sfm/features/<media-hash>.bin             # Keypoints, colors, 128-d SIFT descriptors
  sfm/matches/<pair-hash>.bin               # Verified putative/inlier matches & F matrices
  sfm/sparse/cameras.bin                    # Latest solved COLMAP model (perspective + distortion params)
  sfm/sparse/images.bin
  sfm/sparse/points3D.bin
  splats/<job-id>.ply                       # Locally trained 3DGS outputs
```

Because `OpfsOverlayMount` is guarded by `colmapview-session:<uuid>`, closing the tab or crashing releases the lock and allows the next session's recursive sweeper to remove orphaned session directories cleanly.

**Active-download grace retention:** Browser downloads have no completion callback. Whenever an overlay-backed `File` is handed to `downloadBlob` (matching [`exportStorage.ts`](../src/parsers/exportStorage.ts) and [`sceneFiles.ts`](../src/utils/sceneFiles.ts#L16-L23)), retain that file (or its session lock) under the 24-hour download grace policy so replacing or closing a scene mid-download does not unlink the active download.

### 3.4 Path Canonicalization, Precedence & `SceneVfs` vs `DatasetManager`

- **Canonical paths & `../`:** Normalize separators to `/`, strip leading `./` and `/`, reject `..` traversal past a mount's **owning scene root** (relative metadata paths like `calibration/../images/a.png` resolve inside the owning scene root before becoming a canonical `VfsPath`), and preserve original filename case. Distinct paths that collide after normalization invalidate an authoritative listing ([supported-dataset-paths.md](supported-dataset-paths.md)).
- **Precedence:** Reads check `OpfsOverlayMount` first, then mounted read-only layers in reverse mount order. When appending extra media onto an active scene (`+ Add media` or prompt → *"Add to current scene"*), mount the new layer under a unique conflict-free prefix (e.g., `added-2/<relpath>`) whenever filenames would collide with existing media.
- **Cancellation:** Every `VfsMount` method accepts an `AbortSignal` and settles to `File | null` or `AbortError`, preventing stale reads after scene replacement.
- **Strict responsibility boundary:**
  - **`SceneVfs`** owns **raw bytes, mounts, seekable handles, and rate-limited/coalesced transport (`urlMediaScheduler`)**.
  - **[`DatasetManager`](../src/dataset/DatasetManager.ts)** sits *above* `SceneVfs` + `MediaCatalog` and retains ownership of **display-resized LRU caching** (`getImage` vs transient `getOriginalImage`), **synchronous render-loop peeks** (`getImageSync` / `getMaskSync`), **derived PNG alpha masks** ([`importedMedia.ts`](../src/dataset/importers/importedMedia.ts)), **mask role/inversion metadata**, and `isImageKnownMissing()`.

### 3.5 Smart Drop-onto-Open-Scene Routing

When a user drops files or picks a folder/URL while a scene is already open:

| Dropped payload | Default action |
| --- | --- |
| Gaussian splat (`.ply` Gaussian, `.spz`, `.sog`) | **Auto-merge** into `Derived3DLayer` and activate (current behavior). |
| Configuration (`.yaml` / `.yml`) | **Auto-apply** to the current scene. |
| Masks matching existing media paths | **Auto-merge** into `MediaLayer` mask bindings. |
| Complete COLMAP model, camera metadata, or dataset archive | **Replace** the current scene (preserving unsaved-work confirmation when `confirmReload` applies). |
| Additional raw photos or raw video file(s) | **Prompt:** *"Add to current scene"* (mounts under a conflict-free prefix in `SceneVfs` + appends to `MediaLayer`) vs *"Open as new scene"* (replaces the session). |
| Mixed folder containing photos + stray video(s) (no COLMAP) | **Open photos immediately** into `MediaLayer` / Gallery and surface a non-blocking *"Extract frames from `<video>`"* action rather than interrupting load with a modal. |

An explicit **`+ Add media`** button in the Gallery / SfM toolbar bypasses the prompt and immediately mounts additional photos or videos into the active scene.

---

## 4. Composable Scene Model & Parity Contract

Instead of overloading `LoadedFiles` and fabricating dummy `Reconstruction` objects for unposed photos, scene state in [`reconstructionStore.ts`](../src/store/reconstructionStore.ts) is composed of `SourceProvenance` plus four explicit layers:

| Layer | Contents | Lifecycle |
| --- | --- | --- |
| **`MediaLayer`** | Canonical `MediaCatalog` keyed by `VfsPath` (no basename collisions), optional canonical `effectivePath` pointing at `/media/oriented/<hash>.<ext>` for EXIF-rotated photo-only inputs, lazy EXIF metadata (dimensions, orientation, focal length, sensor model, GPS), optional mask binding, provenance (`photo` vs `video-frame` + source video/timestamp), and SfM registration status (`registered` / `unregistered` so Gallery always shows every photo after SfM commit). | Created immediately when any photos, videos, or camera dataset loads. Valid on its own with zero 3D data. |
| **`SfmSessionLayer`** *(optional)* | Reference to OPFS `/sfm/features/`, `/sfm/matches/`, detect/match settings fingerprint, lens model, camera-group mapping, unmerged `secondaryModels` metadata (if any), and the mapping from WebSfM internal image UUIDs to `VfsPath` / COLMAP `imageId`. | Created and updated by WebSfM runs in this session. [`deletionActions.ts`](../src/store/actions/deletionActions.ts) prunes deleted image UUIDs from its base snapshot so **Extend** never resurrects deleted cameras; camera model edits (`updateCameras` / `CameraConversionModal`) mark it non-extendable (switching `SfmPanel` to **Re-run from scratch**). Cleared on scene replacement or incompatible detect-setting / lens changes. |
| **`SparseLayer`** *(optional)* | Real `Reconstruction` + [`ReconstructionService`](../src/wasm/reconstructionService.ts) snapshot (parsed from native COLMAP, one of the 9 non-native camera adapters, or committed from `OpfsOverlayMount` `/sfm/sparse/*.bin`). | Absent in media-only and splat-only scenes; no dummy `1920×1080` camera is ever synthesized. |
| **`Derived3DLayer`** *(optional)* | Loaded or locally trained Gaussian splats (`splatFileSources`, active source selection, training coordinate correction from [`trainedSplat.ts`](../src/store/trainedSplat.ts)) and standalone XYZ/RGB point clouds. | Independent of `MediaLayer` and `SparseLayer`. Flagged as stale or cleared when a full SfM **Re-run from scratch** changes the scene gauge/origin. |

### 4.1 Feature Capability Matrix

| UI / Feature | Media only | Sparse only | Media + Sparse | Derived 3D only |
| --- | :---: | :---: | :---: | :---: |
| Gallery (browse, inspect, filter, mask view) | Yes | No (metadata list only) | Yes | No |
| **Run SfM (WebSfM)** | **Yes (primary CTA)** | No (needs photos) | Yes (re-run or extend) | No |
| 3D camera frustums, sparse cloud, matches, align/transform | No (live preview during SfM) | Yes | Yes | No |
| **3DGS Training** | No (unlocks after SfM) | No (needs photos) | Yes | No |
| Gaussian splat viewer & controls | No | No | Yes (if splat present) | Yes |
| Export COLMAP model / + images / + masks | Images only | Model only | Full package | Splat only |

### 4.2 100% Parity Checklist (Migration Gate)

Every existing contract must continue to pass without regression when importers move onto `SceneVfs`:

- **10 camera families:** Native COLMAP (binary & text, complete & camera-only, rigs/frames), Blender/NeRF, Nerfstudio, Legacy Instant-NGP, OpenSfM (embedded points + `tracks.csv`), OpenMVG (landmarks + SceauxCastle relocation), Bundler 0.3 (`list.txt`/`images.txt`), Standard 3DGS `cameras.json`, LLFF (`poses_bounds.npy`), DTU/IDR (`cameras*.npz` + `mask/`).
- **Standalone geometry:** XYZ/RGB PLY, Gaussian PLY, gzip SPZ v2, SOG v2.
- **Remote providers & URLs:** Hugging Face (including scoped model containers, sibling ETH3D/BMVS roots, and photo-only folders), Google Drive (archive Open With + publishing + image-only ZIPs), S3/R2 buckets (including photo-only folders), ColmapView manifests (inline `#d=` and URL, including split-host `imageNameToUrl` and remote ranged media archives), Hub launch links, and signed/query-bearing URLs.
- **Native layout rules:** `image_mapping.csv`, nested `images/` registered names, ETH3D distorted vs undistorted variant separation, mask role checks, and ambiguous path/collection prompts (see [dataset-layout-audit.md](dataset-layout-audit.md) and [camera-dataset-imports.md](camera-dataset-imports.md)).
- **Exports & reload safety:** Model ZIP, COLMAP + images, COLMAP + images + masks, `Save ZIP to file` transactional writer, and [`confirmReload`](../src/store/actions/sessionActions.ts#L59-L68) warning before discarding unsaved SfM or 3DGS outputs in the session overlay.
- **Browser matrix:** All 78 cases in `e2e/supported-dataset-paths.spec.ts` passing in Chromium and Firefox.

---

## 5. Raw Video Ingestion, EXIF Orientation & Lazy TIFF Decoding

### 5.1 Raw Video Ingestion Flow

Raw video ingestion is a distinct pipeline producing standard `MediaLayer` photos in OPFS — separate from manifest-bound `VideoFrameMedia` (which keeps serving timestamp-pinned frames for pre-solved COLMAP datasets).

1. **Detection:** Dropping or opening `.mp4`, `.mov`, or `.webm` (or selecting one via `+ Add media`) triggers a lightweight metadata probe via `mediabunny` (`getPrimaryVideoTrack`, display dimensions, container rotation / `displayMatrix`, duration, FPS estimate).
2. **Extraction dialog:** Presents video preview metadata and compact extraction settings:
   - Selection mode: **Target frame count** (e.g., 60 / 120 / 200 frames) or **FPS** (e.g., 0.5 / 1 / 2 fps).
   - **Prefer sharp frames:** Optional sharpness selection (reusing WebSfM's Laplacian-variance sharpness scorer from `core/io/videoFrames.js`) to pick the sharpest frame per bucket and reduce motion blur.
   - **Max frame size:** Optional downscale ceiling (default keeps native resolution up to the video decode budget).
3. **Single-pass sequential decode with sliding-window buffer:** Decodes frames sequentially using `mediabunny` (WebCodecs hardware decode with [`softwareVideoDecoder.ts`](../src/dataset/video/softwareVideoDecoder.ts) fallback), **bakes container rotation metadata (`displayMatrix` 90°/270° on phone videos) upright**, and scores candidate sharpness in-stream. To avoid WebSfM's two-pass seek without buffering the whole video in RAM, each time/motion bucket retains **at most one best candidate frame** in memory; when a bucket closes, the winning frame is encoded to high-quality JPEG (`orientation === 1`) and written directly by the video worker into `OpfsOverlayMount` under `/media/video/<video-id>/frame-NNNN.jpg`.
4. **Catalog mount:** Registers the extracted frames in `MediaLayer` with provenance metadata (source video name, timestamp, sharpness score). Gallery, Export, WebSfM, and 3DGS training treat them identically to ordinary upright photographs.

### 5.2 EXIF Orientation Contract

External camera imports and photo-only SfM workflows intentionally follow different, unambiguous rules:

- **Externally imported non-native camera datasets (Blender/NeRF, Nerfstudio, etc.):** Preserve strict `UNSUPPORTED_IMAGE_ORIENTATION` rejection in [`importedMedia.ts`](../src/dataset/importers/importedMedia.ts#L26-L28), matching existing docs and E2E tests (external calibration files do not unambiguously record whether intrinsics refer to raw sensor or EXIF-rotated pixels).
- **Photo-only / WebSfM workflows:**
  - Photos with EXIF `orientation === 1` stay **byte-for-byte untouched** and are referenced directly from their source mount.
  - Photos with EXIF `orientation !== 1` (tags `2`–`8`, detected across JPEG, PNG `eXIf`, WebP `EXIF`, and TIFF tag 274 via [`imageDimensions.ts`](../src/utils/imageDimensions.ts) / `exifr`) get a **lazy format-safe upright-baked (`orientation === 1`) copy** materialized inside `OpfsOverlayMount` at `/media/oriented/<media-hash>.<ext>` (with the original file retained as metadata provenance):
    - **JPEG → JPEG (`.jpg`, 95% quality)**
    - **PNG / WebP → PNG (`.png`, lossless, preserving alpha)**
    - **TIFF → PNG (`.png`, lossless)**
    - The registered COLMAP image name uses the matching extension so magic bytes and filename extensions never disagree in exports.
  - `MediaLayer` exposes the upright copy as the entry's `effectivePath`.
  - **Consequence:** Every downstream consumer — Gallery, WebSfM SIFT/BA, [`trainingPhoto.worker.ts`](../src/splat/training/trainingPhoto.worker.ts), [`writeCameraDatasetPackage`](../src/parsers/cameraDatasetPackageExport.ts#L103-L104), and external tools like desktop COLMAP/PyCOLMAP and Python 3DGS — sees **100% consistent `orientation === 1` upright pixels matching `camera.width × camera.height`**, with zero special-case orientation guesswork, alpha loss, or 90°-broken exports.

### 5.3 Unified Lazy TIFF Decoding (`decodeRasterBitmap` + `imagecodec` WASM)

As documented in [supported-dataset-paths.md](supported-dataset-paths.md), `.tif`/`.tiff` headers are readable today but browser pixel decoding fails. Vendoring WebSfM's `imagecodec_bg.wasm` (362.6 KB) behind a single shared **`src/utils/rasterDecode.ts` (`decodeRasterBitmap(blob, options)`)** utility fixes this uniformly without duplicating TIFF logic:

- Sniffs TIFF magic bytes (`0x4949` / `0x4d4d`), lazily loads `imagecodec_bg.wasm` → `ImageData` → `ImageBitmap` only when a TIFF is encountered, and falls through directly to native `createImageBitmap` for all other formats.
- Routes **every** pixel-decode call site through `decodeRasterBitmap`:
  - Gallery thumbnails and full-resolution detail inspection,
  - URL/ZIP display thumbnailing ([`imageFileCompression.ts`](../src/utils/imageFileCompression.ts)),
  - Derived/normalized masks ([`importedMedia.ts`](../src/dataset/importers/importedMedia.ts#L60) `alphaMask` and [`cameraDatasetPackageExport.ts`](../src/parsers/cameraDatasetPackageExport.ts) `normalizeFeatureMask`),
  - WebSfM SIFT feature detection and upright-bake normalization (`src/sfm/inputs.ts`),
  - 3DGS photo preparation inside [`trainingPhoto.worker.ts`](../src/splat/training/trainingPhoto.worker.ts), and
  - Export decode sanity checks ([`cameraDatasetPackageExport.ts`](../src/parsers/cameraDatasetPackageExport.ts#L105)).

Non-TIFF scenes never download or instantiate `imagecodec_bg.wasm`.

---

## 6. Vendored `vendor/websfm-core` & `src/sfm/` Pipeline

### 6.1 Vendoring, Transitive Closure & License Compliance

Following the exact pattern of [`vendor/gs-toolbox`](../vendor/gs-toolbox/README.md):

- Add `"websfm-core": "file:vendor/websfm-core"` to [`package.json`](../package.json).
- Maintain `scripts/websfm/sync.mjs`, pinned to upstream commit SHA `8c9e20b5a75426aee600ed3fa7d3c4ca11a89c1c` (`v1.1.1`). The script must **trace and verify the full static/dynamic import closure** from the vendored entrypoints — not just copy top-level folders — so no transitive dependency is missed. Required transitive upstream modules include:
  - `core/i18n/msg.js` (plus a minimal English message catalogue wired via `setErrorRenderer` so `userError()` never leaks raw i18n keys),
  - `core/tuning.js`, `core/defaults.user.js`, `core/constants.js`, `core/imageFrame.js`, `core/mat3.js`, `core/textFormat.js`, `core/stats.js`,
  - `core/bigArray.js` & `core/bufferLimit.js`,
  - `core/products/georef.js` (imported by `bundleSession.js`),
  - `core/io/scanners.js`, `core/io/gpsTag.js`, `core/features/imageQuality.js`,
  - `workers/gpu/device.js` & `workers/gpu/upload.js` (imported by `matchGpu.js`).
- Add a supplement entry in [`public/licenses/supplements.json`](../public/licenses/supplements.json) with `"extra": true` and `"packageRoot": "vendor/websfm-core"` (incorporating Rust crate notices from upstream `src/wasm/third-party.json`) so [`viteLicenseNotices.ts`](../viteLicenseNotices.ts) validates version parity and embeds the MIT + Rust notices into `licenses/dependencies.md`.
- Add `exifr` as a standard npm dependency (MIT license, lazy-imported by `src/sfm/` and media metadata probing).

### 6.2 Asset Inventory & Exclusions

| Included asset (`vendor/websfm-core`) | Size (uncompressed) | Load strategy | Purpose |
| --- | ---: | --- | --- |
| `wasm/detection/sift_bg.wasm` (+ `.js`) | 66.5 KB (+ 6.9 KB) | Lazy on SfM start | SIFT detection + 128-d descriptors + RGB colors |
| `wasm/matching/matching_bg.wasm` (+ `.js`) | 61.9 KB (+ 8.9 KB) | Lazy on SfM start | Lowe ratio test + RANSAC F verification |
| `wasm/reconstruction/reconstruction_bg.wasm` (+ `.js`) | 402.4 KB (+ 43.1 KB) | Lazy on SfM start | P3P/PnP, DLT triangulation, LM bundle adjustment (single-threaded) |
| `wasm/reconstruction-mt/reconstruction_bg.wasm` (+ `.js`) | 552.9 KB (+ 47.4 KB) | Lazy only when `crossOriginIsolated` | Multi-threaded Rayon bundle adjustment (bit-identical output) |
| `wasm/imagecodec/imagecodec_bg.wasm` (+ `.js`) | 362.6 KB (+ 8.5 KB) | Lazy only on `.tif`/`.tiff` decode | TIFF image decoding for Gallery, SfM, and 3DGS |
| `core/features/*`, `core/sfm/*` (+ transitive closure above) | Pure JS | Dynamic chunk on SfM start | Pairing, VLAD retrieval, track building, incremental SfM, self-calibration, `seedFromModel`, `liveSnapshot` |
| `workers/gpu/{matchGpu,device,upload}.js` + `match.wgsl` | Pure JS + WGSL | Lazy in dedicated worker when WebGPU available | GPU-accelerated brute-force descriptor matching |
| `core/io/{metadata,scanners,gpsTag}.js`, `sensor.js`, `videoFrames.js` | Pure JS | Lazy with SfM / video dialog | EXIF focal/sensor priors and frame sharpness scoring |

Core Sparse SfM WASM total is **530.8 KB uncompressed** (~200 KB gzipped), adding **0 bytes** to the initial startup bundle.

**Explicitly excluded from `vendor/websfm-core`:** Vue 3, Pinia, OpenLayers, `proj4`, the 8 MB EPSG catalog, geoid grids, town-name tables, ONNX Runtime Web / learned models (ALIKED/DISK/SuperPoint/LightGlue/FlexGlue/SAM2/PP-OCR), Dense MVS (`mvs.rs` / `patchmatch.wgsl`), Poisson mesh (`mesh_bg.wasm`), `lazcodec_bg.wasm`, and the `.websfm` archive format.

### 6.3 `src/sfm/` Module Breakdown

All modules under `src/sfm/` are loaded via dynamic `import('../../sfm/reconstruct')` only when the user invokes SfM:

- **`inputs.ts`** — Reads `MediaLayer` entries via `DatasetManager` (using `effectivePath` for upright-baked EXIF copies, skipping deleted images), extracts EXIF focal length, sensor width, and GPS priors via `exifr` + `sensor.js`, and decodes pixels via `decodeRasterBitmap` (handling lazy TIFF).
  - **Mask polarity & role translation:** ColmapView uses COLMAP polarity (`0 = excluded`, `255 = keep`) with 5 roles (`validity`, `foreground`, `ignore`, `label`, `unknown`), `invert`, and DTU `binary-luminance`. WebSfM's internal `maskLut` uses the **inverse polarity (`1 = excluded`)**. `inputs.ts` translates masks explicitly into WebSfM's `1 = excluded` LUT and skips `label` / `unknown` masks with an info log rather than misinterpreting colored labels as exclusion masks.
  - **Remote streaming budgets:** For remote photo-only SfM (HF / Bucket), stream SIFT detection with bounded fetch concurrency (2–4 via `urlMediaScheduler`), release each raw `Blob`/`ImageBitmap` immediately after feature extraction (never caching all raw JPEGs in RAM or OPFS), and enforce the 64 MiB/photo cap and 90 s read timeout matching [`src/splat/training/inputs.ts`](../src/splat/training/inputs.ts#L129-L143).
- **`cache.ts`** — Persists per-image SIFT keypoints/descriptors/colors and verified pair matches inside `OpfsOverlayMount` (`/sfm/features/`, `/sfm/matches/`), keyed by media fingerprint + detection settings. When `opfsDirectoryName` is present, **workers open the OPFS directory directly through `src/vfs/opfsIo.ts`** (`createSyncAccessHandle()` in Dedicated Workers with `createWritable()` fallback) to avoid copying large buffers through the main thread (falling back to main-thread `writeOverlay` only when OPFS is unavailable).
- **`workerPool.ts`** — Manages a bounded Web Worker pool (`Math.min(8, hardwareConcurrency - 1)`) mirroring WebSfM's `computeClient.js`:
  - **Detect stage:** Parallel SIFT across workers (with translated `maskLut` applied). When detecting on downscaled rasters (e.g., `maxDim = 1600`), back-map keypoints to native pixel coordinates using WebSfM's exact center-aligned formula **`((x + 0.5) / scale) - 0.5`** (avoiding `0.5 * (1/scale - 1)` px bias) and pass `detectScaleFactor` into `reconstruct()` so reprojection gates stay calibrated.
  - **Pair selection:** `Auto` (sequential/retrieval/exhaustive based on count and EXIF/video provenance), `Sequential`, `Exhaustive`, or `Retrieval` (VLAD global descriptors).
  - **Match stage:** Upstream `workers/gpu/device.js` caches `devicePromise` as a module singleton and **never calls `device.destroy()`**. To guarantee deterministic VRAM release alongside the splat renderer and 3DGS trainer, run WebGPU `match.wgsl` inside a **dedicated ephemeral matching worker** and call `gpuMatchWorker.terminate()` immediately when matching completes (or errors/cancels), falling back transparently to WASM workers when WebGPU is unavailable.
  - **Sparse SfM stage:** Incremental registration, triangulation, and LM BA (selecting `reconstruction-mt` automatically when `globalThis.crossOriginIsolated === true`, otherwise single-threaded `reconstruction` with bit-identical results). When `reconstruct()` returns unmerged `secondaryModels`, commit the largest (primary) model by default, notify with component counts, and expose a component selector reusing [`requestCameraDatasetSelection`](../src/dataset/importers/selection.ts).
- **`previewChannel.ts`** — Mirrors [`src/splat/training/previewChannel.ts`](../src/splat/training/previewChannel.ts), receiving throttled `liveSnapshot` payloads (`{ cameras, pos, col }` with OpenCV world-to-camera `R, t` and `Float64Array` positions). Converts poses and positions through [`colmapTransforms.ts`](../src/utils/colmapTransforms.ts) into the viewer's Three.js coordinate frame so live frustums and points match the final committed `SparseLayer` without inverting or jumping.
- **`commit.ts`** — Converts solved WebSfM cameras and tracks into native COLMAP binaries (`cameras.bin`, `images.bin`, `points3D.bin`) using [`colmapBinaryWriters.ts`](../src/parsers/colmapBinaryWriters.ts):
  - **Half-pixel convention:** WebSfM uses **integer pixel centers** (center `(W - 1) / 2`), whereas COLMAP and 3DGS ([`trainingCamera.ts`](../src/splat/training/trainingCamera.ts#L103)) use **half-integer pixel centers** (`W / 2`). `commit.ts` must add `+0.5` to `cx`, `cy`, and every 2D observation `(x, y)` (matching upstream `colmapModel.js`'s `toColmapPx`).
  - **Exact distortion model mapping & `fx === fy` guard:** WebSfM self-calibration solves Brown–Conrady `k1, k2, k3, p1, p2` plus optional frame affinity `b1, b2`. Because COLMAP has **no `b1`/`b2`** and COLMAP's 8-parameter `OPENCV` has **no `k3`** ([`cameraModelRegistry.ts`](../src/utils/cameraModelRegistry.ts#L25-L27)):
    - Always disable `b1 = b2 = 0` in WebSfM self-cal options.
    - Guard single-focal models (`SIMPLE_RADIAL`, `RADIAL`) with `Math.abs(fx - fy) <= 1e-9`; promote to `OPENCV` / `FULL_OPENCV` if aspect ratio diverges.
    - Emit `SIMPLE_RADIAL` (`f, cx, cy, k1`), `RADIAL` (`f, cx, cy, k1, k2`), `OPENCV` (`fx, fy, cx, cy, k1, k2, p1, p2` with `k3` locked to `0`), or **`FULL_OPENCV`** (`fx, fy, cx, cy, k1, k2, p1, p2, k3, 0, 0, 0`) whenever solved `k3 !== 0`.
    - Emit raw distorted 2D keypoint coordinates (with `+0.5` shift) rather than undistorted pinhole pixels, keeping upright photos untouched.
    - Exclude fisheye models in v1 (unsupported by both `trainingCamera.ts` and `seedFromModel`).
  - Writes the binaries to `OpfsOverlayMount` under `/sfm/sparse/`, loads them through [`ReconstructionService`](../src/wasm/reconstructionService.ts), and commits the new `SparseLayer` while preserving `MediaLayer` (updating each photo's `registered` / `unregistered` badge) and `SfmSessionLayer`. On a **Re-run from scratch**, resets `transformStore` and flags/invalidates any previously trained `Derived3DLayer` splat (since gauge, scale, and origin change).
- **`extend.ts`** — When new photos are added to (or unregistered photos remain in) a scene with an active, non-invalidated `SfmSessionLayer` (and detect settings + lens model match), detects and matches only the new/unregistered photos against existing ones and invokes WebSfM's `seedFromModel` to register them while holding existing camera poses fixed (preserving `transformStore` alignment since base cameras stay in the original SfM frame). For externally imported COLMAP/NeRF models (no `SfmSessionLayer` descriptors) or after camera-model conversion, offers **"Re-run SfM from scratch"** with an explicit note.

### 6.4 Cross-Origin Isolation & COOP/COEP Policy

Production GitHub Pages hosting and Google Drive OAuth popups run without `crossOriginIsolated` ([`vite.config.ts`](../vite.config.ts#L77-L84) uses `same-origin-allow-popups` when OAuth is enabled). WebSfM degrades cleanly:

- **Unisolated (default production & OAuth):** SIFT detection, matching, and RANSAC verification still run across parallel Web Workers (and WebGPU matching requires no isolation). Only bundle adjustment runs on one worker thread.
- **Isolated (`globalThis.crossOriginIsolated === true`, e.g., local dev without OAuth or self-hosted COOP/COEP):** Bundle adjustment lazily imports `reconstruction-mt` and runs on a Rayon thread pool with **bit-identical** results.

No changes to the hosting or OAuth header policy are required.

---

## 7. UI & UX Integration

Mirrors the structure and tone of [`TrainingControl.tsx`](../src/components/viewer3d/TrainingControl.tsx), [`TrainingPanel.tsx`](../src/components/viewer3d/panels/TrainingPanel.tsx), [`useTrainingStoreFacade.ts`](../src/components/viewer3d/useTrainingStoreFacade.ts), and [`ViewerControlsToolbar.tsx`](../src/components/viewer3d/ViewerControlsToolbar.tsx):

- **Toolbar button & panel (`SfmControl` + `SfmPanel`):** Shown in `ViewerControlsToolbar` whenever `MediaLayer` contains at least 2 non-deleted photos. Mirrors `TrainingPanel`'s compact layout:
  - **Quality / max image size** (`1024px`, `1600px`, `2048px`, `Full`)
  - **Pairing** (`Auto`, `Sequential`, `Exhaustive`, `Retrieval`)
  - **Camera grouping & lens** (`Auto`, `Single shared camera` / `Per image`; perspective lenses only: `Radial (k1)`, `Radial (k1, k2)`, `OpenCV`, `OpenCV + k3 (Full)`, `Pinhole`)
  - **Extend-mode locks:** When an active `SfmSessionLayer` is present and **Extend model** is selected, Quality / max image size and Lens model are locked to the session fingerprint (`seedFromModel` requires identical detect settings and fixed intrinsics). Changing either switches the action to **Re-run from scratch** with a brief inline note.
  - Primary action: **Reconstruct 3D** (or **Extend model** + secondary **Re-run from scratch**) and **Cancel**.
- **Unposed media CTA:** When `MediaLayer` is loaded without `SparseLayer`, the 3D viewport displays a focused empty-state call-to-action ("*N photos ready — Reconstruct 3D with WebSfM*") alongside the Gallery panel and **`+ Add media`** button.
- **Progress & live preview:** Progress bar reports stage (`Normalizing photos`, `Detecting features`, `Selecting pairs`, `Matching`, `Reconstructing`, `Optimizing`, `Finalizing`), completed/total count, and live registered-camera / sparse-point counts. Once the initial pair registers, `Scene3D` smoothly fits the camera to the transformed live preview and updates frustums and sparse points every ~2 seconds.
- **Cancellation & scene-change guards:** Starting a new dataset load, switching away, or clicking Cancel aborts in-flight workers, **terminates the ephemeral WebGPU matching worker immediately**, discards incomplete writes under `/sfm/`, and leaves the prior committed scene intact (matching `useTrainingStoreFacade.ts`).
- **Post-completion handoff:** Commits `SparseLayer`, keeps all photos visible in Gallery with `registered` / `unregistered` status badges, shows a summary toast (e.g., *"SfM complete · 118/120 cameras · 42,310 points"*, plus a component selector if unmerged `secondaryModels` exist), and leaves the **3DGS Training** button immediately enabled.

---

## 8. Staged Implementation Roadmap & Verification Gates

Every stage must leave `npm run check`, `npm run test:perf:budget`, and relevant E2E tests green before advancing.

| Stage | Deliverables | Verification gate |
| --- | --- | --- |
| **Stage 1 — `src/vfs/` Core & Mounts** | Implement `VfsMount`, `WritableVfsOverlay`, `ExternalUrlBinding`, `SourceProvenance`, `SceneVfs`, `src/vfs/opfsIo.ts` (`createSyncAccessHandle()` in Dedicated Workers / `createWritable()` on main thread), `LocalDirectoryMount`, `DroppedFilesMount` (resolve `entry.file()` on scan), `ArchiveMount` (zero-copy stored-slice `File` / OPFS-streamed `File` from `openSeekableFile()`), `RemoteHttpMount` (owning-scene root + `urlMediaScheduler` + HF/Bucket photo-only discovery), `UrlTableMount`, and `OpfsOverlayMount` (dedicated recursive Web Locks directory sweeper + 24 h active-download retention + memory fallback). | Unit tests covering path canonicalization & `../` scoping, collision rejection, mount precedence, `openSeekableFile` returning `File`, range reads, abort semantics, recursive session-dir cleanup, worker/main OPFS I/O selection, and memory fallback. |
| **Stage 2A — Migrate Importers, `MediaLayer` & `DatasetManager`** | Migrate all 10 camera formats, native COLMAP, standalone geometry, and photo-only sources onto `SceneVfs`; introduce `MediaLayer` / `SfmSessionLayer` / `SparseLayer` / `Derived3DLayer` + `SourceProvenance`; keep `DatasetManager` owning display cache, sync peeks, and derived masks above `SceneVfs`; provide a derived compatibility projection so Share/Publish/Viewer consumers stay intact during migration; wire smart Add/Replace drop routing (with conflict-free mount prefixes and non-blocking mixed photo+video handling) and `confirmReload`. | `npm run check`, `npm run test:perf:budget`, and all 78 cases of `e2e/supported-dataset-paths.spec.ts` (Chromium & Firefox) + new tests for photo-only nested subfolders, Add/Replace prompt, mixed photo+video drop, HF/Bucket photo-only folders, and Drive image-only ZIPs. |
| **Stage 2B — Retire Legacy State Surface** | Migrate remaining consumers (`datasetPublishing`, `SharePanel`, `useUrlState`, `Reload`, viewer panels) directly onto the 4 scene layers + `SourceProvenance`; wire `deletionActions.ts` and `updateCameras` to keep `SfmSessionLayer` consistent; delete `LoadedFiles`, `droppedFiles`, and `createImagesOnlyReconstruction`. | `npm run check`, `npm run test:perf:budget`, and full E2E matrix passing with zero references to `createImagesOnlyReconstruction` or `LoadedFiles`. |
| **Stage 3 — Video Ingest, Format-Safe EXIF Bake & Unified `decodeRasterBitmap`** | Add raw video extraction dialog + single-pass `mediabunny` OPFS decode (sliding-window best-frame buffer + container rotation bake); vendor `imagecodec_bg.wasm` lazily behind shared `src/utils/rasterDecode.ts` (`decodeRasterBitmap`) and route Gallery, `imageFileCompression.ts`, `alphaMask`, `normalizeFeatureMask`, `trainingPhoto.worker.ts`, export checks, and SfM through it; implement lazy format-safe upright-bake (`/media/oriented/<hash>.<ext>`: JPEG → `.jpg`, PNG/WebP/TIFF → `.png`) for EXIF `orientation !== 1` photos in photo-only/SfM workflows while keeping strict rejection on external camera imports. | Unit & browser tests for `.mp4`/`.webm` extraction (including rotated phone video), EXIF orientations 1–8 across JPEG/PNG/WebP/TIFF preserving alpha and extension parity across Gallery/3DGS/export, and TIFF pixel decode across every decode path. |
| **Stage 4 — Vendor `vendor/websfm-core` & `src/sfm/`** | Add closure-verifying `scripts/websfm/sync.mjs`, `vendor/websfm-core/` (with English `core/i18n` renderer), `public/licenses/supplements.json` entry, and `exifr`; implement `src/sfm/{inputs,cache,workerPool,previewChannel,commit,extend}.ts` including mask polarity/role translation (`1 = excluded`), bounded remote streaming (`2–4` concurrency, immediate release, 64 MiB / 90 s caps), center-aligned `((x + 0.5) / scale) - 0.5` back-mapping + `detectScaleFactor`, direct worker OPFS I/O (`opfsIo.ts`), ephemeral WebGPU matcher worker termination, `+0.5` pixel-center shift, `fx === fy` guard + `OPENCV`/`FULL_OPENCV` (`k3`) mapping with `b1=b2=0`, `colmapTransforms` preview alignment, `secondaryModels` handling, `reconstruction-mt` auto-selection, and `seedFromModel`. | License notice build check (`npm run build`), unit tests for mask polarity translation, center-aligned back-mapping, `+0.5` shift & distortion/`fx !== fy` round-trip (checked with PyCOLMAP / `ReconstructionService`), OPFS cache keys, `seedFromModel` deletion/conversion guards, and headless synthetic SfM smoke test (zero startup bundle growth). |
| **Stage 5 — SfM UI, Live Preview & End-to-End Flow** | Add `SfmControl`, `SfmPanel` (with extend-mode setting locks), Gallery `registered`/`unregistered` badges, `secondaryModels` selector, unposed-media CTA, `+ Add media` trigger, and live incremental snapshot layer in `Scene3D`. | Full `npm run check`, `npm run test:perf:budget`, and E2E tests covering: (a) local photos → SfM → 3DGS training → COLMAP export, (b) raw video → extract → SfM, (c) adding photos → incremental extend (and deletion pruning), (d) re-run invalidating stale transform/splat, and (e) EXIF-rotated phone photos → SfM → 3DGS → COLMAP export. |

---

## 9. Risks & Mitigations

| Risk | Mitigation |
| --- | --- |
| **WebGPU device contention / leaked VRAM** (upstream `device.js` singleton never calls `destroy()`) | Run WebGPU `match.wgsl` inside a dedicated ephemeral matching worker and call `.terminate()` immediately when matching ends, errors, or cancels; fall back transparently to WASM workers. |
| **0.5 px bias, `k3` drop, `fx !== fy`, or downscale bias** in `commit.ts` / `inputs.ts` | Explicitly apply `+0.5` to `cx, cy, x, y` and center-aligned `((x + 0.5) / scale) - 0.5` back-mapping with `detectScaleFactor`; lock `b1 = b2 = 0`; promote single-focal models when `|fx - fy| > 1e-9`; emit `FULL_OPENCV` whenever `k3 !== 0`; exclude fisheye in v1; verify reprojection error via PyCOLMAP / `ReconstructionService` in Stage 4 tests. |
| **Silent mask polarity inversion** in WebSfM SIFT | Explicitly convert COLMAP polarity (`0 = excluded`) plus `role`/`invert`/`binary-luminance` into WebSfM's `1 = excluded` `maskLut`, skipping `label`/`unknown` masks with a log notice. |
| **EXIF orientation / extension mismatch breaking desktop COLMAP or alpha** | Never mix EXIF-oriented intrinsics with raw rotated images, and never encode PNG/WebP/TIFF as `.jpg`: keep external camera imports strictly rejected, and bake upright `orientation === 1` copies into OPFS strictly for `orientation !== 1` photos (`JPEG → .jpg`, `PNG/WebP/TIFF → .png`). |
| **OPFS quota exhaustion, Safari worker writes, orphaned dirs, or broken downloads** | Use a dedicated recursive Web Locks session sweeper (`colmapview-session:<uuid>`) with 24 h active-download retention; route worker OPFS writes through `src/vfs/opfsIo.ts` (`createSyncAccessHandle()` first); stream remote SfM photos with bounded concurrency (`2–4`) and immediate release; fall back to a bounded in-memory overlay when OPFS is unavailable. |
| **Stage 2 migration blast radius (~450+ legacy refs)** | Split into Stage 2A (new core + compatibility projection) and Stage 2B (migrate consumers + delete legacy types), keeping the 78-case E2E suite green at both checkpoints. |
| **Startup bundle size / perf budget regressions** | Gate every import behind dynamic `import()` inside `SfmControl`, video dialog, and TIFF decode paths; enforce `npm run test:perf:budget` at every stage. |
