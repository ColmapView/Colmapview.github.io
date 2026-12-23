# Vendored websfm-core

Minimal vendored subset of [fdahle/websfm](https://github.com/fdahle/websfm) for
in-browser feature detection, matching, WebGPU matching, video keyframe selection,
EXIF/sensor metadata helpers, COLMAP model I/O, and incremental SfM reconstruction.

## Provenance

- Upstream repository: `https://github.com/fdahle/websfm.git`
- Upstream tag: `v1.1.1`
- Pinned commit: `8c9e20b5a75426aee600ed3fa7d3c4ca11a89c1c`
- Vendored package version: `1.1.1-colmapview.1`
- Sync command: `node scripts/websfm/sync.mjs` (or `--source <local-websfm-checkout>`)

## Exclusions and local shims

- Excluded WASM modules: `mesh`, `mesh-64`, `lazcodec`.
- Local shim: `src/core/crs.js` replaces upstream CRS handling so `proj4`,
  `epsg-index`, and `geotiff` are never pulled into the bundle. It implements
  local/metric passthrough and accurate WGS84 (`EPSG:4326`) tangent-plane transforms.
- Local helper: `i18nEn.js` renders English error messages via built-in `Intl` APIs
  without pulling in `intl-messageformat`.
- Copied files: 154 total files (including generated manifests, shims, and WASM artifacts).

## Vendored WASM modules

- `src/wasm/detection/sift_bg.wasm` (66.5 KB)
- `src/wasm/matching/matching_bg.wasm` (61.9 KB)
- `src/wasm/reconstruction/reconstruction_bg.wasm` (402.4 KB)
- `src/wasm/reconstruction-mt/reconstruction_bg.wasm` (552.9 KB)
- `src/wasm/imagecodec/imagecodec_bg.wasm` (362.6 KB)

## License

MIT License (upstream `fdahle/websfm`), plus third-party Rust crate notices for the
vendored WebAssembly modules. See `LICENSE`.
