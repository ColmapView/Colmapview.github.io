# ColmapView

The easiest way to view COLMAP reconstruction data. Open the page, drag and drop your files, done.

View point clouds, camera frustums, and image matches directly in your browser. No installation required. More visualization features than the original COLMAP GUI.

**[Live Demo](https://colmapview.github.io/)** | **[Releases](https://github.com/ColmapView/colmapview.github.io/releases)**

## Highlight Features

### 3D Visualization
- **Point Cloud Rendering** - GPU-accelerated with WASM. Color by RGB, reprojection error, or track length. Adjustable size, opacity, and thinning.
- **Camera Frustums** - Display as frustum pyramids, arrows, or textured image planes. Color by camera ID or rig frame.
- **Multi-Camera Rig Support** - Visualize synchronized camera connections with animated highlighting.
- **9 Coordinate Systems** - COLMAP, OpenCV, Three.js, OpenGL, Vulkan, Blender, Houdini, Unity, Unreal.

### Transform & Alignment Tools
- **1-Point Origin** - Click one point to move the world origin to it.
- **2-Point Scale** - Click two points and type the real-world distance between them.
- **3-Point Align** - Click three points clockwise to level that plane with Y-up.
- **Interactive Gizmo** - Visual rotation/translation/scale controls.

The toolbar's **Align** button holds everything that works out *where the scene should sit*, grouped by goal — *Set the origin* (Center at Origin, or 1-Point Origin), *Set the scale* (2-Point Scale), *Level the scene* (Floor Detection, or 3-Point Align) — so the automatic route and the pick-points route to the same result sit together. **Transform** (`T`) is the other half: the gizmo and the scale/rotate/translate sliders, for a transform you dial in by hand. Results stack onto one pending transform, and both panels offer the **Reset** / **Apply** that commits it. The viewport's right-click menu offers the same operations (the sliders stay in the panel).

### Image Viewing
- **Gallery View** - Grid or list layout with virtual scrolling for large datasets.
- **Image Detail Modal** - Full camera intrinsics, pose data, and matched image browsing.
- **Camera Videos** - Use a [v5 manifest](docs/dataset-manifests.md) to bind registered views to zero-based video frame indices or source times. Play and seek supported recordings from image details; Previous/Next reuses a bounded cache, while larger clips remain available for matched stills.
- **Match Visualization** - Animated feature connections between images.
- **Lens Undistortion** - Real-time preview for COLMAP's projective and fisheye camera models.

### Export & Sharing
- **Multiple Export Formats** - COLMAP binary/text, PLY point clouds, config YAML, ZIP archives.
- **Screenshot & Recording** - PNG/JPEG/WebP screenshots, GIF/WebM/MP4 video export with quality controls.
- **URL Sharing** - Share reconstructions with encoded camera view state. Embeddable iframes. Add `&splat=<path>` to a `?url=` link to open a specific splat from the dataset without the splat picker (for example `&splat=surface_gaussians.ply`), or `&splat=none` for the COLMAP scene only. A share link's own splat choice takes precedence, and touch devices still ask before downloading a splat over their memory budget.
- **Social Sharing** - One-click share to X/LinkedIn with auto-generated stats.
- **Publish to Google Drive** - On the configured [custom viewer](https://colmapview.opsiclear.com/), save the current dataset as a ZIP with link sharing or Private access. Includes source photos or matched video frames, masks, the active splat, and viewer settings. GitHub and preview viewers offer an explicit link to the custom host. See [Drive publishing setup](docs/google-drive-publishing.md) and [dual-host deployment](docs/dual-hosting.md).
- **Self-Contained Assets** - The interface typefaces (IBM Plex Sans, JetBrains Mono) ship with the app, so a page load makes no Google Fonts request — embeds and offline use stay self-contained.

### Data Loading
- **Drag & Drop** - COLMAP folders, ZIP archives, or image-only galleries.
- **URL Loading** - Load remote reconstructions with **Load URL**, or with a **Load manifest** file that points at one. The reconstruction is discovered wherever it lives in a Hugging Face repo or directory listing.
- **Google Drive archives** - On the configured [custom viewer](https://colmapview.opsiclear.com/), paste a public ZIP or TAR sharing URL to load directly through Google's API without signing in; compressed TAR is supported too. For a private archive, connect with the **Google Drive** button next to Upload configuration and choose the file through Google Picker, with tabs for Shared with me, Starred and Shared drives. Uses only per-file `drive.file` access; an arbitrary private URL alone does not authorize the file. GitHub and preview viewers offer **Use Google Drive** to open the archive on the custom host. Drive publishing creates ZIPs. See [Drive and Picker setup](docs/google-drive-loading.md) and [dual-host deployment](docs/dual-hosting.md).
- **Private Hugging Face datasets** - Connect with the 🤗 account icon, approve the requested access, and paste a dataset, folder, manifest, or archive link. Sign-in asks for repository read access; where Hugging Face publishing is enabled, it also asks for permission to create datasets and write to the ones ColmapView creates. Images and masks load with the same session. See [Hugging Face setup](docs/hugging-face-loading.md).
- **Dataset uploads** - Open **Share** to upload to Hugging Face, Google Drive, or an S3-compatible bucket. Hugging Face datasets are public and Drive ZIPs are shared with anyone with the link by default, with a Private choice; bucket uploads use the bucket's existing permissions. See [Hugging Face publication](docs/hugging-face-publishing.md).
- **Spatial Hub** - Every verified upload on a Hub-enabled host also gets a link with a preview card: a short name when anyone can open the data, an unguessable one otherwise. Short links open the viewer at the same address, including each catalog scene's `/s/d/<code>` link. Anyone with that link can see the card and dataset link; dataset permissions still apply. The finished upload shows the share link. Hosted builds use the configured Hub on colmapview.opsiclear.com; local development and e2e builds can override it with `VITE_HUB_BASE_URL`.
- **Browser connections** - Google Drive and Hugging Face tokens and bucket keys stay in the current tab. Loading and publishing reuse that connection; reconnect after reload or expiry. ColmapView does not store user credentials on its server. See [connection behavior and retirement](docs/account-sessions.md).
- **Share on Hub** - Submit a loaded public dataset or completed public upload for discovery in the Hub catalog. The compact form reuses the upload design, requires consent and a bot check, and keeps review-only sources pending. See [public Hub sharing](docs/hub-publication.md) for availability and verification limits.
- **Images-Only Mode** - View image galleries without COLMAP reconstruction data.
- **Profile System** - Save and switch between different configuration presets.

### Point Filtering & Analysis
- **Track Length Filter** - Hide points with few observations.
- **Reprojection Error Filter** - Remove high-error outliers.
- **Statistics Display** - Point count, error distribution, co-visibility metrics.
- **Floor Plane Detection** - Automatic ground plane identification with RANSAC, aligned to the axis you choose.

### Navigation & Controls
- **Orbit & Fly Modes** - Trackball rotation or first-person flight navigation.
- **Perspective/Orthographic** - Toggle projection modes with FOV control.
- **Fly-to-Camera** - Right-click any frustum to animate the view into it.
- **Auto Orbit** - Continuous orbiting for presentations, cycling off / clockwise / counter-clockwise.
- **Keyboard Shortcuts** - Full hotkey support for all major actions, listed in the in-app Help panel.

### Performance
- **Large point clouds** - A preview appears first. While you move, the viewer can draw fewer points. For very large files it loads detail for the current view instead of keeping every point on the GPU. Zoom in and pause to refine a region. Point counts and exports refer to the model, not the displayed sample.
- **WASM Acceleration** - Memory-efficient parsing for large reconstructions (1M+ points).
- **Lazy Loading** - 2D points loaded on-demand to handle 1.9GB+ images.bin files.
- **GPU Instancing** - Efficient rendering of thousands of cameras.
- **Virtual Scrolling** - Smooth gallery navigation with 10,000+ images.

## Usage

1. Open https://colmapview.github.io/ in your browser
2. Drag and drop a COLMAP reconstruction folder containing:
   - `cameras.bin` or `cameras.txt`
   - `images.bin` or `images.txt`
   - `points3D.bin` or `points3D.txt`
   - Optionally: an `images/` subfolder with the source images, a `masks/` folder, splats (`.spz`, `.ply`, or PlayCanvas `.sog`), and a config `.yaml`
3. Or use the landing panel: **Explore** opens the public Hub catalog in a new tab, **Load URL** takes a remote reconstruction, and **Load manifest** takes a manifest file that points at one. Right-click **Load manifest** to download an example.

For scenes with separate model, photo, mask or XYZ cloud folders, use an [explicit dataset manifest](docs/dataset-manifests.md).

For gated or private sources, see [manifest access requirements](docs/manifest-access.md) and the [gated-scene template](docs/examples/gated-scene.manifest.json).

Subfolders are scanned automatically (`sparse/0/`, `sparse/`, or any subfolder). A folder of images alone loads as a gallery. For other formats, including NeRF, OpenMVG and LLFF, see [camera datasets and export options](docs/camera-dataset-imports.md).

### Large scenes

The viewer switches to paged loading for large binary models, text models and XYZ point clouds. Keep source files available while the scene is open. Indexing and some downloads or exports use temporary browser storage; check available site storage if an operation fails. Camera metadata still needs to fit in memory. For the lowest overhead, prefer native binary files and a local folder over text or compressed archives.

### Archives

Drop an archive instead of a folder, or paste its URL. For large scenes, prefer ZIP or uncompressed TAR: the viewer reads photos on demand and can open archives larger than 2 GiB, with a 2 GiB limit per extracted file. Preview images are limited to 64 megapixels; previews do not replace the originals used for export or image comparisons.

For remote ZIP or TAR files of known size (32 MiB or more), enable HTTP byte ranges and expose `Content-Range` through CORS to avoid a full download. Without usable ranges, allow enough temporary browser storage for the download. Gzip TAR also needs space for the decompressed archive. In-memory downloads and compatibility formats such as 7z, xz and bzip2 TAR are limited to 2 GiB. [Google Drive](docs/google-drive-loading.md) accepts ZIP and TAR only, including compressed TAR.

### Gaussian splats and image comparisons

Choose a splat in the point cloud menu or press `N` to cycle through files. PLY and SPZ can use WebGPU over HTTPS or localhost. PlayCanvas SOG uses Spark. To try Spark for other formats, use `?splatBackend=spark`; remove the override to return to automatic selection. On capable desktops, WebGPU can display a large PLY in full. Models that exceed the device budget load in camera-dependent pages.

On phones and tablets, the viewer pages large SOG models as you move the camera, showing up to 65,536 splats at a time. Use HTTPS and allow browser storage for paging. For remote files over 50 MB, select the model in the point cloud menu to start the download.

PSNR and SSIM require WebGPU, a complete resident PLY or SPZ splat, and matching undistorted `SIMPLE_PINHOLE` or `PINHOLE` photos. The viewer does not score a partial view of a paged splat. Other cameras are skipped. Check the photo dimensions and alignment if scores are missing or unexpectedly low. PSNR assumes a black render background, which can differ from the training background.

### Train a Gaussian splat

Inspired by [PERF-GS](https://github.com/electronicarts/perf-gs), ColmapView’s WebGPU trainer runs locally in your browser over HTTPS or `localhost`. Remote photos may need to download first.

Load COLMAP points and matching registered photos, then open **3DGS training** just above **Save screenshot** in the viewer toolbar. Choose the iteration count and maximum image size, then press **Train**. The defaults are 3,000 steps and 1,280 pixels on the long side.

On supported WebGPU devices, a live preview starts automatically. You can move around the splat or close the panel without interrupting training. Reopen **3DGS training** to check progress or choose **Cancel training**.

When training finishes, the browser prepares the PLY in the background and selects it as the active splat. Open **Export** (the download arrow) and choose **Download PLY** to save it before leaving the page. Export saves the active splat, so if you switch models, select the trained one in **Point Cloud** first. The file includes view-dependent color and baked-in 3D smoothing.

Use undistorted `PINHOLE` or `SIMPLE_PINHOLE` photos. The device memory budget can further limit resolution. If you have an uncropped downsampled set (for example, `images_4` from Mip-NeRF 360), drop it with `sparse` instead of the originals. Keep the original filenames and camera calibration. To hold out test views, omit those photos from the training import.

## Interface Tour

**Viewer toolbar** (right edge) - four clusters separated by hairlines:

| Cluster | Contains |
|---------|----------|
| View | View options, axes/grid, camera mode, background, Transform, Align |
| Data | Point cloud, camera display, matches, selection highlight, rigs |
| Capture | 3DGS training, Screenshot, Share, Publish to Hugging Face / Google Drive when configured, Export |
| App | Settings, gallery toggle |

The matches and selection-highlight buttons appear only while cameras are shown.

**Settings > Tools** lists the app's tool windows in one place: *Delete Images from Model*, *Convert Camera Model*, *Floor Detection*, and *Auto-hide 3D Elements* (the last appears once the idle-hide timeout is on). Each keeps its original entry point too — deletion and camera conversion also live in Export, floor detection also in Align.

**Help panel** - titled *Help*, with **Essentials**, **Camera Controls**, and **About** tabs. Open it with `I` or `?`, or from the status bar's `⌨ Shortcuts` entry (on a phone, the touch status bar's `? Help`).

**Gallery** - the divider between the viewport and the gallery is draggable to resize it, and carries a chevron handle that collapses the gallery and brings it back. The toolbar's gallery button does the same from the far side.

**Appearance** - choose Dark (default), Light or System in Settings. The theme stays on this device and does not change the scene or shared links. A fresh viewport starts dark; `B` toggles between white and black. A saved profile keeps its own background.

## Controls

### 3D Viewer
| Action | Control |
|--------|---------|
| Rotate | Left mouse drag |
| Pan | Right mouse drag |
| Zoom | Scroll wheel |
| Select camera | Click on camera |
| Fly to camera | Right-click on camera |
| Open image details | Double-click on camera |
| Point size | Ctrl + Scroll |
| Frustum size | Alt + Scroll |

### Image Gallery
| Action | Control |
|--------|---------|
| Select image | Click |
| Open details | Double-click |
| Fly to camera | Right-click |
| Adjust thumbnail size | Shift + Scroll |

### Keyboard Shortcuts
| Action | Key |
|--------|-----|
| Show help | I or ? |
| Reset view | R |
| Axis views | 1-6 |
| Toggle grid | G |
| Toggle background | B |
| Toggle orbit/fly mode | C |
| Cycle horizon lock | H |
| Cycle auto orbit | O |
| Cycle point cloud color mode | P |
| Cycle frustum display | F |
| Cycle matches display | M |
| Toggle undistorted view | U |
| Switch to next splat file | N |
| Toggle transform gizmo | T |
| Fly (in fly mode) | W A S D, Q down, E or Space up, Shift to boost |
| Adjust point cloud size | Ctrl + Scroll |
| Adjust camera frustum size | Alt + Scroll |
| Previous / next image | ← → |
| Fly to previous / next image | Shift + ← → |
| Close modal, or cancel an armed Align tool | Escape |
| Reset guide tips | Shift + 0 |
| Random COLMAP joke | Shift + Z |

Axes are hidden on a fresh load and toggle from the toolbar's axes/grid button or the right-click menu, not from `G`.

## Supported Camera Models

ColmapView supports all 18 COLMAP camera models (ids 0-17), with real-time undistortion for the projective and fisheye models:

- SIMPLE_PINHOLE, PINHOLE
- SIMPLE_RADIAL, RADIAL
- OPENCV, OPENCV_FISHEYE, FULL_OPENCV
- FOV
- SIMPLE_RADIAL_FISHEYE, RADIAL_FISHEYE
- THIN_PRISM_FISHEYE
- RAD_TAN_THIN_PRISM_FISHEYE
- SIMPLE_DIVISION, DIVISION
- SIMPLE_FISHEYE, FISHEYE
- EUCM
- EQUIRECTANGULAR

Notes:

- Models 11-16 (RAD_TAN_THIN_PRISM_FISHEYE, SIMPLE_DIVISION, DIVISION, SIMPLE_FISHEYE, FISHEYE, EUCM) render image previews in cropped mode.
- EQUIRECTANGULAR (id 17) uses a 2:1 panorama, not planar undistortion. Other aspect ratios stretch to fit. Select a grid sphere to see its panorama. Press `U` to step inside at the capture center and compare the photo in the center circle with the reconstruction around it. Hover the circle to fade the photo, scroll inside it to zoom, and scroll outward with the pointer outside it to leave.

See [camera model conversions](docs/camera-model-conversions.md) before changing calibration models.

## Development

Use Node.js 22.12 or later and npm (`.nvmrc` selects Node 22, matching CI). Normal development uses the committed WASM assets; rebuilding WASM requires a separate local `colmap-wasm/` source checkout.

```sh
npm ci
npm run dev
```

See the [contributor guide](CONTRIBUTING.md) for tests, browser setup and troubleshooting, and [dual-host deployment](docs/dual-hosting.md) for releases.

## Links

- [About ColmapView](https://colmapview.github.io/latest/about.html)
- [Privacy policy](https://colmapview.github.io/latest/privacy.html)
- [Terms of use](https://colmapview.github.io/latest/terms.html)
- [Google OAuth verification packet](docs/google-oauth-verification.md)
- [COLMAP Documentation](https://colmap.github.io/)
- [GitHub Repository](https://github.com/ColmapView/colmapview.github.io)
- [Report Issues](https://github.com/ColmapView/colmapview.github.io/issues)

## Acknowledgements

### 3D Gaussian Splatting

Stefano Scolari’s [PERF-GS training design](https://github.com/electronicarts/perf-gs#architecture-from-a-high-level) (Electronic Arts, 2026) informed our sparse-point initialization, tiled rendering, sampled pixel supervision and GPU optimizer. Our independent TypeScript and WGSL implementation follows the [Ultrafast preset](https://github.com/electronicarts/perf-gs/blob/87f287f60c1131a4620b3eed173401c83177d8f6/src/trainer/frontend/settings.py) for its training schedule. See [NOTICE](NOTICE) for the PERF-GS license and upstream notices.

The trainer builds on [3D Gaussian Splatting for Real-Time Radiance Field Rendering](https://repo-sam.inria.fr/fungraph/3d-gaussian-splatting/) (Kerbl et al., 2023) and uses absolute screen-space gradients for splitting, following [AbsGS](https://arxiv.org/abs/2404.10484) (Ye et al., 2024).

Structure-aware splitting and pruning follow [SAD-GS](https://arxiv.org/abs/2604.28016); camera-based smoothing and opacity compensation follow [Mip-Splatting](https://niujinshuchong.github.io/mip-splatting/). The WebGPU implementation uses its own pixel sampling pattern rather than NVIDIA’s STBN assets.

### COLMAP

This project is built to visualize reconstructions from [COLMAP](https://colmap.github.io/), a general-purpose Structure-from-Motion (SfM) and Multi-View Stereo (MVS) pipeline developed by Johannes L. Schönberger and contributors.

If you use COLMAP in your research, please cite their papers:

> Schönberger, J.L., and Frahm, J.M. (2016). Structure-from-Motion Revisited. *Conference on Computer Vision and Pattern Recognition (CVPR)*.

> Schönberger, J.L., Zheng, E., Pollefeys, M., and Frahm, J.M. (2016). Pixelwise View Selection for Unstructured Multi-View Stereo. *European Conference on Computer Vision (ECCV)*.

## License

ColmapView, including its WebGPU trainer, is licensed under the [GNU Affero General Public License v3.0](LICENSE) with an attribution requirement under Section 7(b).

**If you deploy this software**, retain the visible attribution "Built with ColmapView by OpsiClear" with a link to this repository. See [NOTICE](NOTICE) for the requirements and third-party notices. Self-hosted fonts retain their SIL Open Font License; their complete copyright and licenses ship in `public/fonts/`.
