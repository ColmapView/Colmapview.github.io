# Contributing to ColmapView

Use Node.js 22.12 or later and npm. CI uses Node 22; `.nvmrc` selects that major version for version managers. The committed `package-lock.json` is the dependency source of truth.

## Start developing

```sh
git clone https://github.com/ColmapView/colmapview.github.io.git
cd colmapview.github.io
npm ci
npm run dev
```

Open `http://localhost:5173`. Run commands from this repository's root. The viewer works with the built-in sample and committed WASM assets; provider credentials and a WASM toolchain are optional.

For custom scenes, see [dataset manifests](docs/dataset-manifests.md) and [camera dataset formats](docs/camera-dataset-imports.md).

## Get feedback while editing

| Command | Checks |
| --- | --- |
| `npm run check:code` | Lint and all TypeScript projects: app, build config, browser/unit tests, deployment specs and fixture generators |
| `npm test -- src/hooks/urlLoaderManifestFetch.test.ts` | Watch one Vitest file; omit the path to watch the full suite |
| `npm run test:run -- src/hooks/urlLoaderManifestFetch.test.ts` | Run one Vitest file once |
| `npm run typecheck:tests` | Check unit tests and their imports without lint or a build |
| `npm run check` | Code checks, WASM integrity, unit and performance budget tests, and production build; the same core check as CI |
| `npm run test:deployment:config` | Hosting configuration, artifact policy and offline release recovery tests |

For coverage, use `npm run test:coverage`. To compare production builds, follow the [performance measurement procedure](docs/performance-results.md#reproduce).

## Browser workflows

Install Chromium once for the locked Playwright version:

```sh
npx playwright install chromium
npm run test:e2e -- e2e/drop-zone.spec.ts
```

`npm run test:e2e` runs the Chromium project with one worker, matching the normal CI project. Add a spec path or `--grep` to focus a run. The suite starts an isolated Vite server at `http://localhost:5187`; set `COLMAP_WEBVIEW_E2E_PORT` to change that port. Install browsers again after upgrading Playwright.

Use `npm run test:e2e:ui`, `npm run test:e2e:headed`, or `npm run test:e2e:debug` for interactive debugging of the same project. Production artifact checks use `npm run test:deployment` and build synthetic hosting profiles without account credentials.

The separate [Browser matrix](.github/workflows/browser-matrix.yml) runs weekly and from **Actions → Run workflow**, not on PRs or as a deployment gate. Firefox and WebKit load the committed reconstruction, exercise the gallery and pick cameras in the scene. Chromium renders synthetic Gaussians and checks pixel and PSNR results with SwiftShader. To reproduce (POSIX shell; use `xvfb-run -a` for headed tests on Linux without a display):

```sh
npx playwright install firefox webkit chromium
npx playwright test --project=firefox --project=webkit --headed --workers=1 e2e/gallery.spec.ts e2e/object-context-menu.spec.ts
COLMAP_WEBVIEW_REQUIRE_WEBGPU=1 npx playwright test --project=chromium-webgpu --workers=1 e2e/webgpu-render.spec.ts e2e/webgpu-psnr.spec.ts
```

`COLMAP_WEBVIEW_REQUIRE_WEBGPU=1` makes an unavailable or wrong render adapter a failure instead of a local skip. Matrix jobs also reject empty or skipped runs. Inspect the job's `test-results` artifact for the JSON report and failure traces. Neither GPU job uses the external dataset required by `chromium-webgpu-bicycle`.

**Optional physical GPU:** provision an isolated, ephemeral Windows x64 runner with an interactive desktop, current GPU drivers and installed Chrome. Restrict the private `colmapview-webgpu` runner group to **only** `ColmapView/colmapview.github.io/.github/workflows/browser-matrix.yml@refs/heads/main` on protected `main`, and label the runner `webgpu-windows-x64`. Do not give it production credentials or access to private services. Leave hardware disabled if the group cannot enforce that workflow/ref restriction. Set the repository Actions variable `COLMAPVIEW_WEBGPU_HARDWARE_ENABLED=true` to enable the weekly hardware job; for a manual run on `main` also select **hardware**. To reproduce locally in PowerShell:

```powershell
$env:COLMAP_WEBVIEW_WEBGPU_CHANNEL = 'chrome'
$env:COLMAP_WEBVIEW_REQUIRE_WEBGPU = '1'
npx playwright test --project=chromium-webgpu-hardware --headed --workers=1 e2e/webgpu-render.spec.ts
```

For the optional large-cloud check, use installed Chrome as above and set `COLMAP_WEBVIEW_BICYCLE_DATASET` to the bicycle scene directory containing `sparse/0/`, `images/` and `output/splat_30000.ply`:

```powershell
$env:COLMAP_WEBVIEW_BICYCLE_DATASET = (Resolve-Path '../360_v2/bicycle').Path
npx playwright test --project=chromium-webgpu-bicycle --workers=1 e2e/webgpu-bicycle.spec.ts
```

For camera rendering issues, compare `U` off and on with a known photo on the affected GPU. Check straight edges in cropped and full-frame modes where available. For a 2:1 panorama, compare the horizon and recognizable landmarks with the point cloud at the capture center. Include the camera model, browser, GPU, screenshots and any WebGL warnings in the report.

### WebGPU shader verification

The browser matrix checks the synthetic shader inventory and runs numeric comparisons on a GPU. It does not run the native KernelVerify prover. To check the Bicycle specialization locally, point `KV_DATASET` at the scene directory and `KERNELVERIFY` at a build with WGSL safety, render and WebGPU ABI support:

```sh
KV_DATASET=../360_v2/bicycle npm run kernelverify:capture
export KERNELVERIFY=/path/to/kernelverify
npm run kernelverify:verify
node scripts/kernelverify/dispatch.mjs .tmp/kernelverify
```

`kernelverify:verify` exits with `0` for a complete proof set, `1` for runner, inventory or control failures, and `2` for missing references or unresolved proofs. Read `.tmp/kernelverify/summary.json` by entry point and assumption. A conditional proof does not establish the preceding pass's outputs. `dispatch.json` checks observed launches, not every possible input. GPU timestamps measure whole passes, not hardware efficiency.

The Bicycle capture samples every twelfth photograph. For a repeat run, use a fresh directory with `node scripts/kernelverify/capture.mjs <dir>`, then pass the same directory to `verify.mjs` and `dispatch.mjs`. If a shader changes, review its contracts and both capture modes before updating the hashes in `scripts/kernelverify/contracts.json`.

## Optional tools and troubleshooting

- **WASM:** `npm run check:wasm` verifies the shipped JS/WASM pair without a compiler. With the separate private `colmap-wasm/` checkout, Emscripten 4.0.23, CMake 3.31.4 and Ninja, `npm run build:wasm` compares two clean offline builds with the shipped files. For an intentional parser update only, use `npm run build:wasm -- --refresh`, review the lock and both assets together, then rerun the ordinary build verification. Keep the private sources and SDK out of this repository.
- **Hub short links:** build the viewer with the default `/` base and run `npm run build:assets` and `npm run test:viewer` in the [Hub checkout](https://github.com/ColmapView/colmapview_hub). Set `HUB_VIEWER_DIST` to the absolute path of this checkout's `dist` if it is not the Hub's sibling `../colmap-webview/dist`. This exercises the compiled viewer with the local Worker rather than a fixture shell.
- **COLMAP round trips:** `npm run test:pycolmap` needs `uv`. Synthetic importer checks run without external data; the bicycle cases use the optional dataset described in the [pycolmap test guide](tests/pycolmap/README.md).
- **Local providers:** follow the relevant [Drive](docs/google-drive-loading.md), [Hugging Face](docs/hugging-face-loading.md), or [bucket](docs/bucket-storage.md) guide. The [Hub development guide](https://github.com/ColmapView/colmapview_hub/blob/main/docs/development.md) covers the separate service.
- **Worktrees:** install dependencies in each checkout. A shared or junctioned `node_modules` can cause Vite to report font assets outside its serving allow list; use checkout-local dependencies to resolve that error.
- **Port in use:** stop the old test server or choose another `COLMAP_WEBVIEW_E2E_PORT`. Browser tests intentionally refuse to reuse an unrelated development server.

## Releases

Update `CHANGELOG.md` and set both package versions with `npm version X.Y.Z --no-git-tag-version`. Run the checks and commit the release. Before tagging a change to share startup or dataset loading, run the Hub's `viewer-integration.yml` workflow with `viewer_ref` set to the published candidate commit SHA. It also tests the minimum catalog viewer, `v0.25.0`. Create a matching `vX.Y.Z` tag after validation. The [dual-host deployment guide](docs/dual-hosting.md) owns host configuration, publication and verification details.

Production builds emit `licenses/dependencies.md` using Vite's module inventory.
`viteLicenseNotices.ts` completes missing notices from reviewed upstream copies in
`public/licenses/supplements.json` and includes separately copied archive/vendor
code. A dependency update that changes a supplemented version requires checking
its upstream license and updating the recorded version and source. Missing text
fails the build. Keep complete font copyrights and OFL copies in `public/fonts/`;
the font distribution tests compare them with the installed packages. Builds do
not fetch licenses from the network.

Pushes to `main` publish `/dev/`. Version tags publish `/vX.Y.Z/`, update `/latest/`, and publish the configured custom viewer after validation. A tag that disagrees with `package.json` is rejected.
