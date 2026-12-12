# Architecture Guide

This project is a Vite, React, TypeScript viewer for COLMAP reconstructions. Keep changes aligned with these module boundaries so future work stays easy to locate, test, and review.

## Dependency Direction

UI should depend on application boundaries, not low-level implementation helpers. The preferred flow is:

`components/` -> `hooks/` or `nodes/` -> `store/`, `dataset/`, `parsers/`, `utils/`

Core modules should not import from `components/`. Parser and dataset code should stay UI-free.

## Module Ownership

- `components/`: render UI, wire events, and compose hooks. Avoid source-specific file loading, storage policies, parser details, and direct browser globals when a shared helper exists.
- `dataset/`: own image and mask access across local, URL, manifest, and ZIP sources. Components should use `useDataset()` instead of importing image-file utilities.
- `archive/`: one worker per active archive, indexed ZIP/TAR readers, compatibility codecs, temporary storage, and image previews. All upload, drop, URL, Hugging Face, and Google Drive archive inputs use this boundary.
- `splat/`: splat decoding, renderer backends, and shared loading policy. Device budgets, automatic loading, and eligibility for loading without retained file bytes belong in `splat/loadingPolicy.ts`; stores, URL loaders, and the picker import that policy directly.
- `store/`: own shared app state, persistence, and user actions. Keep UI rendering out of store actions.
- `nodes/`: expose derived viewer state for camera, selection, navigation, and matches. Use nodes when multiple components need the same derived state.
- `hooks/`: own reusable React behavior, subscriptions, and component-facing view models.
- `features/`: browser provider authentication and transport, plus shared publication workflows.
- `parsers/`: read and write COLMAP data. Keep this layer deterministic and independent of React.
- `utils/`: framework-light helpers and shared policies such as confirmation, cursor ownership, and storage key handling.
- `theme/` and `icons/`: design tokens, reusable class names, and visual primitives.

## Facades And Controllers

When a component or hook needs many store selectors, node selectors, and actions, introduce a feature-local facade or controller instead of spreading those subscriptions across render code. Use names that describe the boundary, such as `useViewerControlsController` or `useGlobalContextMenuActionDeps`.

Facades should adapt stores and nodes into typed dependencies. Pure executors and policies should receive those dependencies as parameters and avoid importing stores directly. This keeps behavior testable with plain objects while limiting store wiring to one feature-owned hook.

URL manifest loading keeps its existing entry point in `hooks/urlLoaderManifestFetch.ts`, which validates documents and transfers model files. `urlLoaderColmapDiscovery.ts` owns remote model/media layout discovery; `urlLoaderSplatDiscovery.ts` returns selectable splat catalogs without activating them. `urlLoaderHuggingFaceListing.ts` owns pagination with separate contracts for best-effort discovery and complete, scene-scoped media indexing. `urlLoaderManifestSource.ts` coordinates parsing, optional settings, and the final splat activation decision after saved settings settle.

Shared reconstruction calculations live in `utils/floorPlaneAlignment.ts` and `utils/histogram.ts`. The reconstruction worker and UI use these same calculations and data types. Modal styles, labels, and chart layout stay in the component policies; computation modules must not depend on those UI modules.

## Storage Providers

Storage providers own authentication and transport under `features/`. Google Drive and Hugging Face access tokens stay in tab memory. `bucketStorage/connection.ts` signs requests directly in the browser with keys held in a closure and exposes only a redacted render snapshot. No provider credentials are persisted by the app or sent to its Worker. See [browser connections](account-sessions.md) for ownership, expiry and the retirement of the former service.

Provider auth modules expose synchronous getters for the current tab token. They check expiry and permissions; reconnecting requires an explicit sign-in action. Request code reads the current token when needed and keeps public reads anonymous.

`fetchDatasetResource` composes bucket and Hugging Face request policies for discovery, lazy media, ranges, and re-publication; authenticated bucket requests stay within the configured bucket root. Provider credentials never enter reconstruction state or published manifests.

Upload dialogs share access, progress, and result controls under `components/upload/`. The provider controllers retain their own transport and permission rules. All three use `prepareTransferPublication` to pin source revisions and copy original assets, including authorized private sources. Hugging Face captures the chosen visibility with the upload job and receipt, checks it before each commit, verifies private destinations with repository-scoped authentication, and verifies public files anonymously. Bucket uploads preserve existing bucket permissions.

`datasetPublishing/publicationSnapshot.ts` captures the current scene and its revision. Default upload names belong to the pure `publicationDatasetName.ts` policy, also used as the Drive and bucket dialogs' store selector. Provider-specific archive-name validation belongs to `googleDrive/archivePolicy.ts`.

Bucket listing, multipart transfers, and manifest-last publication have independent, dependency-injected boundaries. Store subscriptions and scene invalidation live in `bucketStorage/publicationRuntime.ts`; the dialog consumes component facades. `datasetPublishing/prepareTransferPublication.ts` shares original-media preparation between Drive ZIP packaging and bucket object uploads. See [bucket storage](bucket-storage.md) for connection formats, permissions, and CORS.

## Archive Processing

`zipLoader` opens an archive session, extracts reconstruction/settings/splat files, and keeps image entries lazy. Readers expose entry listing and closing; every entry supports original extraction and worker previews. Repeated close callers wait for the same cleanup and receive the same failure. The session worker runs one operation at a time and selects waiting work by current consumer priority: selected, visible, metrics, then prefetch. Cancelling a consumer removes its queued work or cancels its current read; replacing or closing the archive terminates its worker. Failed incoming loads leave the installed dataset intact.

Application reader and entry contracts belong to `archive/types.ts`. They describe the session API shared by loaders, lazy image access, and test builders; vendor codec declarations stay separate from this public boundary.

ZIP uses the central directory, including ZIP64 offsets, with stored/deflate extraction and size/CRC checks. TAR indexes headers and skips file bodies, distinguishing POSIX filename prefixes from GNU timestamp fields. These containers do not require a whole-archive WASM allocation. Gzip TAR streams to temporary origin-private browser storage (OPFS) before indexing when storage access is usable; unavailable storage or quota failures use the bounded compatibility codec. xz/bzip2 TAR, 7z, and uncommon ZIP/TAR features use that WASM codec inside the same worker. Compatibility archives must fit below 2 GiB. Indexed extraction limits each file to 2 GiB and bounds index size/count; available memory and disk quota still govern usable dataset size.

Known-size remote ZIP/TAR files of at least 32 MiB use validated HTTP byte ranges, with a 4 MiB range cache and provider authentication on the main thread. Servers that cannot expose valid ranges fall back to a complete download. Large or unknown-size downloads probe OPFS access before streaming to disk. Failed storage setup cancels its response and retries once in memory; the memory fallback retains the 2 GiB download limit even when the container supports larger files. Setup failures and cancellation release temporary-file leases and stream readers. Closing a session removes its temporary files. Browser locks protect active temporary files across tabs/workers and allow later disk-backed loads to remove files abandoned by reloads or crashes. Files returned from temporary storage own their extracted bytes so they remain readable after cleanup.

Display requests check image headers before decoding, refusing unreadable dimensions and sources above 64 megapixels. Worker previews request resized bitmaps where safe, preserve the browser decoder's aspect ratio/orientation, and fit the existing screen/2048-pixel bounds. Extreme aspect ratios use a source decode bounded by the same pixel limit rather than risk upscaling. Opaque previews use JPEG quality 0.75, suitable JPEGs are reused without decoding, and transparency stays PNG. Display images and masks share a 128 MiB byte-budget LRU cache. Raw originals remain available without resizing, recompression, or preview pixel limits for export and image metrics; masks stay lossless. This cache budget covers retained encoded files, not browser decode/GPU memory.

`useUIStore` remains a shared domain store, so treat workflow-local facades as the documented selector boundary for UI state. A facade can be small when it is the explicit store boundary for a component, but it must stay feature-local, return only the fields the caller needs, and have a colocated test. Do not add a facade as a pass-through for non-store helpers; use direct imports for pure helpers and controllers for workflows that need orchestration.

Non-component store hook calls are allowed only in documented boundary modules: dataset public hooks, node selector hooks, and application/controller hooks that translate store state into workflow dependencies. Those callers are recorded in `src/components/componentStoreBoundary.test.ts` so new direct store subscriptions outside a boundary fail review instead of becoming invisible coupling.

The boundary regression test in `src/components/componentStoreBoundary.test.ts` enforces two rules:

- Production component files must not call Zustand store hooks outside `*StoreFacade` modules.
- Every production store facade must have a colocated test.
- Direct store hook calls outside component facades must stay in the documented boundary caller list.

## Point-cloud rendering

Point-cloud filtering, geometry, and color calculation belong in the pure `pointCloudKernel.ts`; it does not depend on React or workers. `pointCloudSession.ts` prepares source columns and owns large-scene worker sessions, while `usePointCloudData` owns React lifecycle and chooses synchronous rendering for smaller inputs or a progressive preview followed by exact filtered geometry for large inputs. A separate point-cloud rendering worker handles this work when available; the reconstruction worker remains responsible for reconstruction processing. If rendering workers are unavailable, the session falls back to the local kernel.

Recoloring reuses geometry. The displayed preview is only a rendering step: selection IDs correspond to the displayed points, thinning remains in effect, and exports continue to use the full dataset.

## Image planes

Image Plane mode reserves one of 64 textured camera slots for the selection when present. The selected camera can also show one full-resolution image. Other slots favor hovered, visible, larger and more central photos. Distant, back-facing, very small or excess cameras retain lightweight, clickable geometry. A narrow margin can warm up to eight additional previews without creating textures. Only four background plane reads/decodes can be in flight, including at most one margin read. Gallery thumbnails, explicit image requests and metric computations have their own lifetimes.

Camera motion reprioritizes the list, preserving overlapping work and cancelling departed requests. Previews are at most 128 pixels on their longest side (at most 4 MiB of active RGBA previews before mipmaps). This is a working-set limit, not a limit on transient decoder storage or total GPU memory. Images and textures are released after materials detach; the separate inactive cache budgets apply only to resources no longer in use. Changing datasets retires the old cache and drops late results.

## Popup Layering

Popup z-index behavior is centralized in `theme/zIndex.ts`, CSS variables, and the popup inventory tests. New modal, context-menu, hover-card, or tooltip surfaces should use the existing layer constants and update `components/ui/popupLayerInventory.ts` when ownership paths move. Do not change z-index values as part of organization-only refactors.

## Testing Strategy

Use colocated Vitest files for pure helpers, store actions, hooks, and parser behavior. Use builders in `src/test/builders/` for cameras, images, reconstructions, loaded files, and dataset state instead of hand-assembling large object graphs in each test.

Use Playwright in `e2e/` for browser behavior and real workflow coverage. Prefer locator assertions and app state signals over fixed sleeps.

The root TypeScript solution checks app sources, build configuration, unit tests, browser tests and tooling. `tsconfig.tooling.json` includes the deployment browser specs/config under `scripts/deployment/` and the Node fixture generators under `tests/`. `npm run check:code` checks them even though Playwright and `vite-node` transpile without typechecking. Imported JavaScript helper signatures are inferred for TypeScript callers, while ESLint owns JavaScript diagnostics.

## Validation Commands

- `npm run check:code`: JavaScript/TypeScript lint and all TypeScript projects without executing tests or building assets.
- `npm run check`: code checks, unit tests, and production build, matching CI.
- `npm run test:deployment:config`: deployment configuration and artifact policy checks without a browser.
- `npm run test:e2e`: serial Chromium browser workflow validation. Use explicit Playwright project names for Firefox and WebGPU; see [contributing](../CONTRIBUTING.md).
- `npm run test:pycolmap`: Python compatibility checks for parser/export changes.

Run the narrowest relevant command while editing, then `npm run check` before handoff. Run Playwright when changing viewer, modal, loading, export, or keyboard/mouse behavior.

## Boundary Enforcement

ESLint guards the first high-risk boundaries:

- `src/components/**` must not import `utils/imageFileUtils` directly.
- `src/archive/**`, `src/dataset/**`, `src/parsers/**`, `src/splat/**`, `src/store/**`, and `src/wasm/**` must not import UI components.

If a future change needs to cross these boundaries, add a small public API in the owning module instead of importing through the boundary.
