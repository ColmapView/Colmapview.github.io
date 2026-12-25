# Mathematical Formalization & Numerical Contracts (`colmap-webview`)

This document is the authoritative specification of every coordinate frame, projection equation,
distortion/undistortion branch, EXIF $D_4$ orientation action, Sim(3) action, SfM geometric
invariant, Keystone iterative pose refinement contract, 3DGS forward/backward adjoint, codec
representation, spatial octree/frustum math, and evaluation metric implemented in `colmap-webview`.

Cross-references to machine-checked Lean 4 proofs live in `formal/ColmapWebview/`
(see Section 10).

---

## 1. Coordinate Frames, Pixel-Center Conventions & EXIF $D_4$ Symmetry

### 1.1 Coordinate Systems
| System | Axes | Forward | Up | Handedness |
|---|---|---|---|---|
| **COLMAP / OpenCV / in-browser SfM (inspired by WebSfM) camera frame** | $(+X, +Y, +Z)$ | $+Z$ | $-Y$ (down) | Right-handed |
| **Three.js / OpenGL camera frame** | $(+X, +Y, +Z)$ | $-Z$ | $+Y$ | Right-handed |
| **World-to-camera transform** | $x_{\text{cam}} = R X_{\text{world}} + t$ | — | — | $R \in SO(3)$ |
| **Camera center in world frame** | $C = -R^T t$ | — | — | — |
| **OpenCV ↔ Three.js conversion** | $R_X(\pi) = \operatorname{diag}(1, -1, -1)$ | — | — | Proper rotation ($\det = +1$) |

### 1.2 Pixel-Center Conventions
- **In-browser SfM (inspired by WebSfM, `vendor/websfm-core`)**: **0-indexed pixel centers** — pixel $(i_x, i_y)$ has center $(i_x, i_y)$, so an image of size $W \times H$ has nominal principal point $c_x = (W - 1)/2$, $c_y = (H - 1)/2$, and $W = 2c_x + 1$, $H = 2c_y + 1$.
  - Center-aligned detection back-mapping (`src/sfm/siftParse.ts`):
    $$x_{\text{native}} = \frac{x_{\text{det}} + 0.5}{s_x} - 0.5, \qquad y_{\text{native}} = \frac{y_{\text{det}} + 0.5}{s_y} - 0.5$$
    Keypoint scale back-maps by the geometric mean $\sqrt{s_x s_y}$.
- **COLMAP / 3DGS / WebGPU PSNR**: **0.5-offset pixel centers** — pixel $(i_x, i_y)$ has center $(i_x + 0.5, i_y + 0.5)$, with nominal $c_x = W/2$, $c_y = H/2$.
  - `src/sfm/commit.ts` shifts WebSfM coordinates and principal points by **`+0.5`** (`COLMAP_PIXEL_CENTER_SHIFT = 0.5`).
  - Projection residuals $(u - c_x)/f_x$ are algebraically invariant under the shift.

### 1.3 Quaternions & Rotations
- **Hamilton scalar-first convention** `[qw, qx, qy, qz]` in COLMAP, WebSfM, `src/sfm/math.ts`, `src/splat/training/`, and `vendor/gs-toolbox/`.
- **Three.js convention** is scalar-last `(x, y, z, w)`.
- **Normalization invariant**: Every ingested quaternion is normalized before matrix conversion, `.invert()`, or `.applyQuaternion()` (because Three.js `.invert()` is `.conjugate()` and `.applyQuaternion()` scales vectors by $\|q\|^2$). Zero/non-finite norm falls back to identity `[1, 0, 0, 0]`.
- **`rotationToQuat` (`src/sfm/math.ts`)**: Uses Shepperd's 4-branch method with finiteness and proper-rotation guard ($\det(R) > 0$) and normalizes `-0` to `0`.
- **Eigendecomposition (`vendor/gs-toolbox/dist/data/pack.js`)**: Before extracting a quaternion from sorted eigenvector matrix $V$, if $\det(V) < 0$, negate column 2 ($v_2 \leftarrow -v_2$) so $V \in SO(3)$ while preserving $\Sigma = V \Lambda V^T$.

### 1.4 EXIF $D_4$ Dihedral Group & Video `displayMatrix` (`src/vfs/exifBake.ts`, `src/dataset/video/rawVideoExtract.ts`)

The 8 EXIF orientation tags $\{1, \dots, 8\}$ form the dihedral group $D_4$ acting on the raw bitmap domain $[0, W] \times [0, H]$ via `ctx.transform(a, b, c, d, e, f)` with affine map:
$$\begin{pmatrix} x' \\ y' \end{pmatrix} = \begin{pmatrix} a & c \\ b & d \end{pmatrix} \begin{pmatrix} x \\ y \end{pmatrix} + \begin{pmatrix} e \\ f \end{pmatrix}$$
(Note Canvas2D column-major argument order `(a, b, c, d, e, f)`.)

| EXIF Tag | Linear Matrix $\begin{pmatrix}a & c \\ b & d\end{pmatrix}$ | Translation $(e, f)$ | Output Size $(W', H')$ | $\det$ | Group Element | Inverse Tag |
|---:|---|---|---|---:|---|---:|
| `1` | $\begin{pmatrix} 1 & 0 \\ 0 & 1 \end{pmatrix}$ | $(0, 0)$ | $(W, H)$ | $+1$ | $e$ (identity) | `1` |
| `2` | $\begin{pmatrix} -1 & 0 \\ 0 & 1 \end{pmatrix}$ | $(W, 0)$ | $(W, H)$ | $-1$ | $s$ (flip H) | `2` |
| `3` | $\begin{pmatrix} -1 & 0 \\ 0 & -1 \end{pmatrix}$ | $(W, H)$ | $(W, H)$ | $+1$ | $r^2$ ($180^\circ$) | `3` |
| `4` | $\begin{pmatrix} 1 & 0 \\ 0 & -1 \end{pmatrix}$ | $(0, H)$ | $(W, H)$ | $-1$ | $s r^2$ (flip V) | `4` |
| `5` | $\begin{pmatrix} 0 & 1 \\ 1 & 0 \end{pmatrix}$ | $(0, 0)$ | $(H, W)$ | $-1$ | $s r$ (transpose) | `5` |
| `6` | $\begin{pmatrix} 0 & -1 \\ 1 & 0 \end{pmatrix}$ | $(H, 0)$ | $(H, W)$ | $+1$ | $r$ ($90^\circ$ CW) | **`8`** |
| `7` | $\begin{pmatrix} 0 & -1 \\ -1 & 0 \end{pmatrix}$ | $(H, W)$ | $(H, W)$ | $-1$ | $s r^3$ (anti-transpose) | `7` |
| `8` | $\begin{pmatrix} 0 & 1 \\ -1 & 0 \end{pmatrix}$ | $(0, W)$ | $(H, W)$ | $+1$ | $r^3$ ($270^\circ$ CW) | **`6`** |

**Invariants**:
1. **Closure & inverse**: Every element $g \in D_4$ maps $[0, W] \times [0, H]$ bijectively onto $[0, W'] \times [0, H']$ (and discrete pixel indices $(i, j) \mapsto (i', j')$ with continuous center $(i + 0.5, j + 0.5)$ mapping strictly inside $[0, W'] \times [0, H']$). Six elements are involutions ($g^2 = e$); only tags `6` and `8` are non-trivial inverses of each other ($T_6 \circ T_8 = T_8 \circ T_6 = e$).
2. **Dimension swap**: `orientedDimensions(W, H, o)` returns $(H, W)$ iff $o \in \{5, 6, 7, 8\}$; otherwise $(W, H)$.
3. **Container preservation**: JPEG sources bake to lossy `'jpg'` ($q = 0.95$); all other formats (PNG, WebP, TIFF, BMP) bake to lossless `'png'` to preserve alpha and avoid mismatched extensions.
4. **Video `displayMatrix` normalization**: MP4/QTFF/WebM track headers expose a 3×3 homogeneous `displayMatrix` whose upper-left $2 \times 2$ submatrix encodes rotation $\theta \in \{0^\circ, 90^\circ, 180^\circ, 270^\circ\}$ (and optional mirror). `mediabunny` `CanvasSink` normalizes frame rotation into upright display pixels before `rawVideoExtract.ts` runs Laplacian-variance sharpness scoring (downscaled to `SHARP_SCORE_MAX_DIM = 512`) and bucket selection over `[0, durationSec]` (`RAW_VIDEO_MAX_FRAMES = 500`, `DEFAULT_JPEG_QUALITY = 0.92`). When `rotation % 180 === 90`, nominal extracted dimensions swap relative to coded frame dimensions.

---

## 2. Sim(3) Transformations, Rigs & Alignment

### 2.1 Action on Points, Cameras & Rigs (`src/utils/sim3dTransforms.ts`)
For a world Sim(3) transform $T = (s, R_w, t_w)$ with $s \in (0, \infty)$ and $R_w \in SO(3)$:
$$X' = s R_w X + t_w$$
- **Composition**: $(s_2, R_2, t_2) \circ (s_1, R_1, t_1) = (s_2 s_1,\; R_2 R_1,\; t_2 + s_2 R_2 t_1)$.
- **Inverse**: $(s, R, t)^{-1} = \left(s^{-1},\; R^T,\; -s^{-1} R^T t\right)$.
- **World-to-camera pose $(R_c, t_c)$**:
  $$R'_c = R_c R_w^T, \qquad t'_c = s t_c - R'_c t_w$$
  satisfying $R'_c X' + t'_c = s (R_c X + t_c)$ — preserving both **perspective projection** $\pi(R'_c X' + t'_c) = \pi(R_c X + t_c)$ and **cheirality** ($\operatorname{sign}(z') = \operatorname{sign}(z)$ since $s > 0$).
- **Rig poses (`rig_from_world` and `sensor_from_rig`)**:
  - `rig_from_world`: $R'_r = R_r R_w^T$, $t'_r = s t_r - R'_r t_w$.
  - `sensor_from_rig`: **$R'_s = R_s$, $t'_s = s \cdot t_s$** (mandatory to preserve $T_{s\leftarrow r}' T_{r\leftarrow w}' = T_{c\leftarrow w}'$ whenever $s \ne 1$).
- **Metric WebGPU PSNR near/far (`src/splat/webgpu/cameraFrames.ts`)**:
  Both `near` and `far` are scaled by $s = \|M_{\text{col0}}\|$ so frustum depth culling and PSNR/SSIM are strictly Sim(3) scale-invariant.

### 2.2 Plane Fitting & Normal Alignment (`src/utils/ransac.ts`, `src/utils/sim3dAlignment.ts`)
- **Scale-invariant collinearity test**:
  Reject iff $\|v_1\|^2 = 0 \lor \|v_2\|^2 = 0 \lor \|v_1 \times v_2\|^2 \le 10^{-12} \|v_1\|^2 \|v_2\|^2$.
- **PCA least-squares normal refit**: After Hartley–Zisserman adaptive RANSAC ($p = 0.999$) selects the best inlier set, compute the 3×3 covariance $C = \sum (p_i - \bar{p})(p_i - \bar{p})^T$ and solve for its minimum-eigenvalue eigenvector via analytic symmetric 3×3 Jacobi eigendecomposition (preserving sign via $\hat{n}_{\text{refit}} \cdot \hat{n}_{\text{raw}} \ge 0$).
- **Anti-parallel ($180^\circ$) normal alignment** when $\hat{n} \cdot \hat{u} \approx -1$:
  Choose seed axis $e \in \{(1,0,0), (0,0,1)\}$ with $|e \cdot \hat{u}| \le 0.9$, orthogonalize $\hat{a} = \frac{e \times \hat{u}}{\|e \times \hat{u}\|}$, and set $q = \operatorname{AxisAngle}(\hat{a}, \pi)$.
- **Plane equation consistency**: `plane.d = -dot(plane.normal, plane.centroid)` with unit `plane.normal`.
- **Stratified subsampling**: Bin $i$ draws uniformly from $[\lfloor i \cdot \text{step} \rfloor, \lfloor (i + 1) \cdot \text{step} \rfloor)$ (strictly distinct indices).

---

## 3. Camera Models, Distortion, Inverses & Conversions

### 3.1 Forward Brown–Conrady Distortion (`commit.ts`, `reconstruct.ts`, `cameraUndistortion.ts`)
For normalized pinhole coordinates $(x_n, y_n) = ((u - c_x)/f_x, (v - c_y)/f_y)$ and $r^2 = x_n^2 + y_n^2$:
$$R = \frac{1 + k_1 r^2 + k_2 r^4 + k_3 r^6}{1 + k_4 r^2 + k_5 r^4 + k_6 r^6} - 1$$
(reducing to $k_1 r^2 + k_2 r^4 + k_3 r^6$ when $k_4 = k_5 = k_6 = 0$),
$$x_d = x_n (1 + R) + 2 p_1 x_n y_n + p_2 (r^2 + 2 x_n^2), \qquad y_d = y_n (1 + R) + p_1 (r^2 + 2 y_n^2) + 2 p_2 x_n y_n$$
$$u_d = f_x x_d + c_x, \qquad v_d = f_y y_d + c_y$$

### 3.2 Inverse Distortion Branch & Domain Guards (`cameraUndistortion.ts`, `src/shaders/undistortion.ts`)
- **Perspective radial Newton inverse** (up to 20 iterations, step convergence $\|\Delta\|^2 < 10^{-20}$):
  1. Guard $|1 + k_4 r^2 + k_5 r^4 + k_6 r^6| \ge 10^{-12}$ in `FULL_OPENCV` (CPU returns `valid: false`; GLSL signals `valid = false`, and the fragment bounds check uses NaN-rejecting `!(sampleUv.x >= 0.0 && sampleUv.x <= 1.0 && sampleUv.y >= 0.0 && sampleUv.y <= 1.0)`).
  2. Exit early on convergence (`dot(step, step) < 1e-20` on CPU, `1e-12` on GLSL) and reject divergent `!(r2 < 1e12)`.
  3. Analytic Jacobian of $f(u) = u + \delta(u)$:
     $$J_{11} = 1 + R + 2x^2 R' + 2p_1 y + 6p_2 x, \quad J_{12} = J_{21} = 2xy R' + 2p_1 x + 2p_2 y, \quad J_{22} = 1 + R + 2y^2 R' + 6p_1 y + 2p_2 x$$
  4. Evaluate residual and Jacobian **after** the final update; require NaN-safe convergence AND orientation-preserving branch:
     $$\|f(u) - p\| \le 10^{-3} \;\land\; \det J(u) > 0 \;\land\; J_{11}(u) > 0 \;\land\; J_{22}(u) > 0$$
     (rejecting both the outer folded branch $\det J < 0$ and the $180^\circ$-inverted negative branch $J_{11}, J_{22} < 0$).
- **Fisheye inverse**: Non-periodic bound $\theta \in [0, \pi/2 - 10^{-3})$, $f'(\theta) > 0$, and verified residual + orientation-preserving 2D Jacobian.
- **`FOV` forward/inverse**: Separate $|\omega| < 10^{-5}$ (identity limit $1$) from $r < 10^{-5}$ (exact L'Hôpital limits $\frac{2\tan(\omega/2)}{\omega}$ forward and $\frac{\omega}{2\tan(\omega/2)}$ inverse). Even-function guard $|\omega r_d| < \pi/2 - 10^{-6}$ (handles both $\omega > 0$ and $\omega < 0$).
- **`DIVISION` forward**: For pincushion $k_{\text{Div}} > 0$ with $1 - 4 k_{\text{Div}} r_u^2 < 0$, signal out-of-domain (`NaN` / `valid = false`) instead of snapping back to identity.

### 3.3 `FOV <-> SIMPLE_RADIAL / RADIAL` Conversion (`cameraModelPerspectiveConversions.ts`)
With $a = 2\tan(\omega/2)$, expanding $r_d = \frac{\arctan(a r)}{\omega}$ gives:
- **`FOV -> SIMPLE_RADIAL / RADIAL`**:
  $$f' = f \cdot \frac{a}{\omega}, \qquad k_1 = -\frac{a^2}{3}, \qquad k_2 = +\frac{a^4}{5}$$
- **`SIMPLE_RADIAL / RADIAL -> FOV`** (barrel $k_1 < 0$ only):
  $$a = \sqrt{-3 k_1}, \qquad \omega = 2\arctan(a/2), \qquad f_{\text{FOV}} = f \cdot \frac{\omega}{a}$$
- Aspect checks use $\frac{|f_x - f_y|}{\max(|f_x|, |f_y|)}$ and reject zero or sign-mismatched focal lengths.

---

## 4. In-Browser SfM (Inspired by WebSfM) Pipeline Invariants (`src/sfm/`)

### 4.1 SIFT Detection, RootSIFT Quantization & Center Alignment (`src/sfm/siftParse.ts`)
- Downscale target preserves aspect ratio without upscaling: $s_x = W_{\text{det}}/W$, $s_y = H_{\text{det}}/H$, $\bar{s} = \sqrt{s_x s_y}$.
- **Adaptive orientation & faint-feature retry (Wave 1B/1C)**: Detection uses `maxOrientations = 2` on images with long side `<= 1024 px`, and runs a `faintRetry` pass when initial feature yield is sparse so low-contrast views retain matchable keypoints.
- Keypoint coordinates back-map using center alignment `((c + 0.5) / s) - 0.5`; scale back-maps by `rawScale / sqrt(s_x * s_y)`.
- **RootSIFT uint8 quantization** (`SIFT_DESC_LEN = 128`, `SIFT_U8_SCALE = 512`):
  $$q_j = \operatorname{clamp}_{[0, 255]}\!\left(\operatorname{round}\!\left(512 \sqrt{\frac{|d_j|}{\sum_{k=0}^{127} |d_k|}}\right)\right)$$
  For zero-norm descriptors ($L_1 = 0$), output remains all zeros.
- **Mask filtering**: Any keypoint landing on `maskLut[my * effMaskW + mx] === 1` is dropped before packing into `SfmFeatureRecord`.

### 4.2 VLAD Retrieval, $s$-Space Matching & Geometric Verification
- **VLAD retrieval & in-flight codebook sampling**: During detection, an in-flight `codebookSample` collects representative descriptors directly before the final image finishes. Global descriptors are aggregated against the $k$-means codebook (loaded via descriptor-only OPFS slice `file.slice(32 + count * 23)` avoiding keypoint/RGB decode); residuals are intra-normalized and L2-normalized for cosine-similarity top-$K$ pair selection with **`DEFAULT_RETRIEVAL_TOP_K = 20`**, unioned with a sequential backbone for ordered captures.
- **$s$-space (cosine / L2) matching & Lowe ratio test**:
  With default `ratioThreshold = 0.8` and mutual `crossCheck = true`, candidate pairs are dispatched over a persistent streaming `MatchSession` in tile-blocked order so descriptor working sets remain resident in the GPU LRU cache (`DEFAULT_GPU_CACHE_BUDGET_BYTES = 384 MiB` target, `tileSize` clamped to `[8, 36]`, `GPU_PIPELINE_DEPTH = 8`).
- **Component bridge repair & low-degree rescue**: After initial geometric verification, disconnected pose-graph components are linked via targeted bridge-pair matching, and low-degree images receive rescue retrieval/matching passes to maximize single-component coverage.
- **Canonical match cache key**: `pairCacheKey(a, b)` (`a__b` with UTF-16 code-unit ordering `a <= b`) across `cache.ts` and `reconstruct.ts`. Non-finite `F` entries and `inlierCount > 0 && hasF === 0` are rejected.
- **Pair graph connectivity**: Under mixed GPS coverage ($51\%\text{–}99\%$), non-GPS photos are linked via VLAD retrieval (with sequential fallback) so every photo has degree $\ge 1$.
- **Geometric verification acceptance** (RANSAC / MAGSAC fundamental matrix `F`, optional homography skip gate `hSkipBelow`):
  $$n_{\text{in}} \ge 15 \;\land\; \left(n_{\text{in}} \ge 30 \lor \frac{n_{\text{in}}}{n_{\text{raw}}} \ge 0.15\right) \;\land\; \min(u_A, u_B) \ge \max\!\left(8, \lceil 0.5\, n_{\text{in}} \rceil\right)$$
  plus minimum spatial extent per image.
- **Multi-threaded Rayon WASM BA**: When `crossOriginIsolated` is true, sparse bundle adjustment initializes the Rayon worker thread pool (`startThreadPool`) to parallelize Jacobian evaluation and linear solves across cores.

### 4.3 `REFINE_BIT` Intrinsics Mask (`src/sfm/settings.ts`)
| `SfmLensModel` | `resolveRefineIntrinsics()` Token String | Upstream `REFINE_BIT` Mask | COLMAP Output Model |
|---|---|---|---|
| `'pinhole'` | `'f'` | `1` | `SIMPLE_PINHOLE` / `PINHOLE` |
| `'radial'` | `'f,k1'` | `1 \| 4 = 5` | `SIMPLE_RADIAL` |
| `'radial2'` | `'f,k1,k2'` | `1 \| 4 \| 8 = 13` | `RADIAL` |
| `'opencv'` | `'f,cxcy,k1,k2,p'` | `1 \| 2 \| 4 \| 8 \| 256 = 271` | `OPENCV` |
| `'full_opencv'` | `'f,cxcy,k1,k2,k3,p'` | `1 \| 2 \| 4 \| 8 \| 16 \| 256 = 287` | `FULL_OPENCV` |

Skew/non-square pixel bits (`b1 = 512`, `b2 = 1024`) and fisheye `k4 = 32` are **never** emitted for perspective WebSfM runs.

### 4.4 `seedFromModel`, `secondaryModels` & `+0.5` Pixel-Center Commit
- **Incremental extension (`src/sfm/extend.ts`)**: `validateExtendSession` requires matching `detectSettingsFingerprint`, non-empty `baseSnapshot.cameras`, saved pixel observations (`vx`/`vy`), and at least one surviving 2-view point (`vcount[i] >= 2`). `filterExtendPairs` excludes already-registered `(A, B)` pairs. `sfm.worker.ts` rehydrates `points` into `SparsePoints` before calling `reconstruct()` / `seedFromModel()`.
- **Delete-before-Extend**: Pruning cameras filters their views from `baseSnapshot.points` and drops points left with $< 2$ surviving views, preventing `seedFromModel` from resurrecting deleted cameras.
- **Secondary models**: Disconnected reconstruction components are retained in `result.secondaryModels` (summaries) and `result.secondaryModelPayloads` (cameras + sparse points).
- **`+0.5` pixel-center commit (`src/sfm/commit.ts`)**: Shifts WebSfM `cx`, `cy`, and raw 2D observation coordinates by `COLMAP_PIXEL_CENTER_SHIFT = 0.5`. Reprojection error written to `points3D.bin` is the mean Euclidean error in **raw distorted pixel space** via Brown–Conrady projection against raw keypoints from `images.bin`.
- **Mask-aware cache keys & EXIF-oriented external masks**: Feature and match-batch cache fingerprints incorporate deterministic mask metadata (kind/path/role/invert/file identity). For `kind === 'file'` masks with orientation `1` paired with a photo baked from swapped orientation $o \in \{5..8\}$ ($W \ne H$), rotate only if the mask aspect matches the raw pre-bake sensor orientation; WASM-decoded TIFF masks apply mask EXIF orientation explicitly.
- **Stable photo UUID**: Keyed solely on canonical VFS path (invariant across EXIF baking). Camera dimensions resolve strictly from positive values (`photo.width > 0` → `featureMeta.width > 0` → `round(2 cx + 1)`).

---

## 5. Keystone Iterative Pose Refinement (`src/sfm/keystone/`)

Keystone is an iterative multi-view pose and structure refinement pass operating over an existing SfM model and verified pair correspondences.

### 5.1 Correspondence Graph & Planar Homography Fallback
- Verified pairwise matches induce an undirected correspondence graph $G = (V, E)$ with per-pair epipolar inlier count $n_E$ and homography inlier count $n_H$.
- **Planar fallback criterion**: A pair is flagged planar / pure-rotation dominated when:
  $$n_H \ge 0.9 \cdot n_E$$
  Under planar dominance, initialization/triangulation falls back from essential/fundamental matrix decomposition to homography decomposition to avoid ill-conditioned baselines and cheirality flips.

### 5.2 LO-RANSAC Multi-View DLT Triangulation
- For each candidate track $\{(c_k, \hat{u}_k)\}_{k=1}^m$ ($m \ge 2$) with normalized rays/bearings in camera frame $x_k = P_k \tilde{X}$, the homogeneous DLT matrix $A \in \mathbb{R}^{2m \times 4}$ stacks rows:
  $$x_{k,x} P_k^{(3)} - P_k^{(1)}, \qquad x_{k,y} P_k^{(3)} - P_k^{(2)}$$
- **LO-RANSAC**: Minimal 2-view samples propose $\tilde{X}$ (smallest right singular vector of $A$), score all $m$ views by reprojection residual and positive depth ($z_k > 0$), and run local optimization (refitting DLT over the inlier subset) to resist outlier observations inside long tracks.

### 5.3 Weighted-Barycenter Track Merging & BFS Track Completion
- **Track merging**: When two tracks $a, b$ sharing an observation are merged with positive weights (inverse-variance / observation-count weights) $\lambda_a, \lambda_b > 0$ and 3D estimates $X_a, X_b$, the merged position is the weighted barycenter:
  $$X_{ab} = \frac{\lambda_a X_a + \lambda_b X_b}{\lambda_a + \lambda_b}$$
  preserving the convex hull and reducing variance strictly below $\max(\sigma_a^2, \sigma_b^2)$ for independent unbiased estimates.
- **BFS track completion**: Transitive closure over verified pair edges proceeds via breadth-first search with visited-set cycle guards and per-camera uniqueness (rejecting conflicting keypoints within the same view).

### 5.4 7-DoF `TWO_CAMS_FROM_WORLD` Gauge Fixing
- Monocular SfM has a 7-DoF Sim(3) gauge nullspace (3 translation, 3 rotation, 1 global scale).
- **`TWO_CAMS_FROM_WORLD` gauge**: Fix the pose of the primary anchor camera $(R_1, t_1)$ (6 DoF) and the unit baseline norm $\|C_2 - C_1\| = 1$ (1 DoF) to a secondary anchor camera with strong parallax, eliminating all 7 gauge zero modes from the Levenberg–Marquardt normal equations $J^T J + \lambda I$.

### 5.5 Soft-L1 Levenberg–Marquardt Bundle Adjustment
- For each residual vector $r_i \in \mathbb{R}^2$ (reprojection error normalized by robust scale $s$), the **Soft-L1** loss is:
  $$\rho(r) = 2\!\left(\sqrt{1 + \|r\|^2} - 1\right)$$
  with properties:
  - Quadratic near zero: $\rho(r) = \|r\|^2 - \tfrac{1}{4}\|r\|^4 + O(\|r\|^6)$ (smooth $C^\infty$ at $r = 0$, matching L2).
  - Linear in outliers: $\rho(r) \sim 2\|r\|$ as $\|r\| \to \infty$ (bounded influence $\rho'(\|r\|) = \frac{2\|r\|}{\sqrt{1+\|r\|^2}} < 2$).
  - Strictly convex in $\|r\|$ and monotonically increasing in $\|r\|^2$.
- **Round-0 unposed registration**: Before the main refinement rounds, unposed cameras with sufficient 2D–3D matches to the triangulated cloud are registered via PnP + RANSAC into the gauge-fixed frame.
- **Rollback safety (`commitOrRollback`)**: Each run snapshots initial camera poses, intrinsics, and 3D points before refinement; the refined result is committed **only** when validity guards pass (nonzero triangulated points, finite pose/point coordinates, and no newly diverged camera intrinsics) — otherwise `commitOrRollback` restores the initial snapshot atomically (`status: 'rollback'`, matching `formal/ColmapWebview/Keystone.lean` `commitOrRollback_safe`).

---

## 6. 3DGS Training & Rendering Math (`src/splat/training/`, `vendor/gs-toolbox/`)

### 6.1 Subtraction-Free 2D Cholesky Factor (`projection.wgsl`, `bins.wgsl`, `raster.ts`)
For raw 2D covariance $\Sigma_{2D,\text{raw}} = \begin{pmatrix} a_0 & b \\ b & c_0 \end{pmatrix}$ with $J W R S = [u, v]$:
$$\det_{\text{raw}} = \|u \times v\|^2, \qquad \det_{\text{blur}} = \det_{\text{raw}} + \varepsilon (a_0 + c_0 + \varepsilon)$$
with $\Sigma_{xx} = a_0 + \varepsilon$, $\Sigma_{yy} = c_0 + \varepsilon$, $\Sigma_{xy} = b$ ($\varepsilon = 0.3$).
The lower-triangular Cholesky factor $L$ of $Q = \Sigma_{2D}^{-1} = L L^T$ is stored directly in `Projected.conic.xyz` **with zero subtractions**:
$$L = \left(\sqrt{\frac{\Sigma_{yy}}{\det_{\text{blur}}}},\; \frac{-\Sigma_{xy}}{\sqrt{\Sigma_{yy}\det_{\text{blur}}}},\; \frac{1}{\sqrt{\Sigma_{yy}}}\right)$$
Evaluation in `raster.ts` and `bins.wgsl` uses $q(dx, dy) = (L_x dx + L_y dy)^2 + (L_z dy)^2$.
2×2 cells skip `exp(-0.5 * q)` bit-exactly when $\forall p,\; q_p > 2\ln(255 \cdot \alpha_{\text{peak}}) + 10^{-4}$.

### 6.2 SHORT Loss & Full Forward/Backward Adjoint (`raster.ts`, `projection.wgsl`)
- **Cosine ramp** (`kernels.ts`):
  $$\text{shortRamp}(t, T) = \frac{1}{2} - \frac{1}{2}\cos\!\left(\pi \cdot \max\!\left(0, \frac{t/T - 0.73}{0.27}\right)\right)$$
- **SHORT per-pixel objective** (`raster.ts`):
  $$\mathcal{L}_{\text{SHORT}}(x, y) = 0.7\,\|x - y\|_1 + 0.3\,(1 - \operatorname{SSIM}(x, y)) + \lambda\,\|x - y\|_2^2, \qquad \lambda = 6 + 9\,\text{shortRamp}(t, T)$$
  Averaged across RGB channels, giving the supervised ray gradient:
  $$g_{\text{ray}} = \frac{1}{3}\!\left(0.7\,\operatorname{sign}(x - y) - 0.3\,\nabla_x \operatorname{SSIM}(x, y) + 2\lambda(x - y)\right)$$
  Mean progress error reports `round(dot(|x - y|, vec3(4096/3)))` over exact valid supervised pixels.
- **Backward alpha-compositing replay** (back-to-front per tile batch of 64 splats):
  $$T_k = \min\!\left(1, \frac{T_{k+1}}{1 - \alpha_k}\right), \qquad \Delta_k = g_{\text{ray}} \cdot c_k - \text{tail}_{k+1}, \qquad \text{tail}_k = \text{tail}_{k+1} + \alpha_k \Delta_k$$
  $$\frac{\partial \mathcal{L}}{\partial \alpha_k} = \begin{cases} T_k \Delta_k & \alpha_{\text{raw}} \le 0.99 \\ 0 & \text{otherwise} \end{cases}, \qquad \frac{\partial \mathcal{L}}{\partial c_k} = (T_k \alpha_k)\,g_{\text{ray}}$$
  In whitened coordinates $w = L^T d$:
  $$\frac{\partial \mathcal{L}}{\partial \mu} = \frac{\partial \mathcal{L}}{\partial \alpha}\alpha \begin{pmatrix} L_x w_x \\ L_y w_x + L_z w_y \end{pmatrix}, \qquad \frac{\partial \mathcal{L}}{\partial \text{conic}} = -\frac{\partial \mathcal{L}}{\partial \alpha}\alpha \begin{pmatrix} \tfrac{1}{2} w_x^2 \\ w_x w_y \\ \tfrac{1}{2} w_y^2 \end{pmatrix}$$
- **Projection adjoint (`geometryGradient`)**:
  - Whitened conic adjoint on $U = [u, v]$: $H$ packed with $H_{xy} = \tfrac{1}{2} d_{\text{conic}, y}$, giving $-2 L H L^T U$ mapped back via $d_u = L_x d_x$, $d_v = L_y d_x + L_z d_y$.
  - Mip/blur determinant compensation derivative: with $w_{\det} = d_{\log\text{peak}} \cdot \frac{\varepsilon}{\det_{\text{blur}}}$ and $c_{\det} = \frac{\Sigma_{xx} + \Sigma_{yy} - \varepsilon}{\det_{\text{raw}}}$:
    $$d_u \mathrel{+}= w_{\det}\bigl(c_{\det}(v \times a) - u\bigr), \qquad d_v \mathrel{+}= w_{\det}\bigl(c_{\det}(a \times u) - v\bigr)$$
  - Scale, position, and rotation adjoints:
    $$\frac{\partial \mathcal{L}}{\partial \log s} = \left(\frac{s}{\sigma}\right)^2 \odot (d_u \odot u + d_v \odot v) + \left(\frac{\sigma_{\text{mip}}}{\sigma}\right)^2 d_{\log\text{peak}}$$
    $$\frac{\partial \mathcal{L}}{\partial p} = J_u\!\left(d_{c,x} - \frac{d_{J_u} \cdot r_z}{z}\right) + J_v\!\left(d_{c,y} - \frac{d_{J_v} \cdot r_z}{z}\right) - r_z \frac{\sum_j d_{\log\sigma, j}}{z}$$
    $$\tau = d_{J_u} \times J_u + d_{J_v} \times J_v, \qquad \frac{\partial \mathcal{L}}{\partial q} = \frac{2}{\|q\|} \begin{pmatrix} -\tau \cdot q_{xyz} \\ q_w \tau + \tau \times q_{xyz} \end{pmatrix}$$
  - **Signed-wrap carry-triple fixed-point accumulation** (`raster.ts`, `projection.wgsl`):
    Each partial sum scales by `262144` ($2^{18}$), clamped to `[-33554430, 33554430]`, summed across 2 warp-split banks, then divided by 16 (`0.0625`) into global fixed-point scale `INV_FIXED = 1 / 16384` ($2^{-14}$). Three signed low `i32` words share one packed `i32` carry word of three signed base-1024 digits (`[-512, 511]`):
    $$\text{carry}_{\text{packed}} = c_x + (c_y \ll 10) + (c_z \ll 20)$$
    A signed 32-bit wrap is detected iff $((old + fixed) \oplus old) \land ((old + fixed) \oplus fixed) < 0$, adding $\pm 1$ to the corresponding digit. Unpacking biases all three digits together before masking so negative borrows propagate accurately:
    $$\text{biased} = h + 512(1 + 1024 + 1024^2), \qquad c_k = ((\text{biased} \gg 10k) \mathbin{\&} 1023) - 512, \qquad v_k = \text{low}_k + c_k \cdot 2^{32}$$

### 6.3 Stable Eigenvalues & Off-Center Zwicker Clamping (`vendor/gs-toolbox/dist/projection/gpu/shaders.js`)
Avoid catastrophic cancellation in $a^2 - 2ac + 4b^2 + c^2$:
$$m = \tfrac{1}{2}(a + c), \qquad d = \tfrac{1}{2}(a - c), \qquad \Delta = \sqrt{d^2 + b^2}, \qquad \lambda_{1,2} = m \pm \Delta$$
Perspective tangent clamping derives frustum center and half-extent directly from `projMatrix`:
$$c_{x,\tan} = -\frac{P_{20}}{P_{00}}, \qquad \lim_x = \frac{1.3}{|P_{00}|}, \qquad t_x = \operatorname{clamp}\!\left(\frac{v_x}{v_z},\, c_{x,\tan} - \lim_x,\, c_{x,\tan} + \lim_x\right) v_z$$
(and analogously for $y$). All cull guards are fail-closed on `NaN` (`!(x > 0.0)`).

### 6.4 Per-Camera 3D Mip-Splatting Filter & Overflow-Safe Mip Baking (`mip.wgsl`, `model.ts`, `preview.wgsl`)
- Per-camera minimum world-space filter (`sigmaScale = sqrt(0.2)`):
  $$\sigma_{\text{3D}}(p) = \sqrt{0.2} \cdot \min_{\substack{k:\, p \in \text{frustum}_k \\ z_k \ge 0.1}} \frac{z_k}{f_k}, \qquad f_k = \max(f_{x,k}, f_{y,k})$$
- **Mip baking on preview & PLY export** (`preview.wgsl`, `model.ts`):
  $$\sigma_{\text{baked}} = \sqrt{s^2 + \sigma_{\text{3D}}^2}, \qquad \alpha_{\text{baked}} = \alpha \prod_{j \in \{x,y,z\}} \frac{s_j}{\sigma_{\text{baked}, j}}$$
  In log space (`axisDelta` in `model.ts`), with $d = \log \sigma_{\text{3D}} - \log s$:
  $$\log\sigma_{\text{baked}} - \log s = \max(0, d) + \frac{1}{2}\ln\!\left(1 + e^{-2|d|}\right)$$
  avoiding `exp(-2 * x)` overflow to `Infinity` for $d < -355$.

### 6.5 Directional Structure Tensor, Densification & Pruning (`structure.wgsl`, `projectionGrowth.wgsl`)
- Pixel-center lookup subtracts `0.5`: `q = p - 0.5`.
- Directional Nyquist ratio along projected axis $(u_k, v_k)$:
  $$\eta_k = \sqrt{u_k^2 s_x + 2 u_k v_k s_y + v_k^2 s_z}$$
- OOB samples and negligible texture energy (`sum.w < 1e-6`) are excluded from `overresolved` voting (`low * 5 > total * 4`).
- Structure split vote requires `high * 25 > total * 16` (strictly $> 64\%$) and `average >= 1e-5`; AbsGS tick (`step % 500 != 0`) requires `average > 0.00060`.
- **Upgrades**: `CLONE` (+1 slot), `JITTER` (+1 slot, scale divided by `1.6`, Wang/Box–Muller jitter), `GRID` (1–3 axes chosen by `eta > 1.0`, halving $\sigma$ and placing children at $\pm \tfrac{\sqrt{3}}{2}\sigma$ to preserve covariance).
- **256-bin score histogram (`budgetGrowth`)**: Leading 3 mantissa bits give 8 bins per octave; each upgrade level shifts priority down by `8 * (level + 1)` bins and consumes $2^{\text{level}}$ slots.
- **2D sampling footprint**: Uses subtraction-free $l_{yy} = \sqrt{\|u \times v\|^2 + 0.3(\|u\|^2 + \|v\|^2 + 0.3)} / l_{xx}$.
- **Opacities & pruning**: `resetOpacity` sets $\alpha \leftarrow \max(10^{-5}, 0.1\,\alpha)$ every `RESET_EVERY = 1200`; `floorAlpha = 0.005` (0.1 on structure ticks); blend pruning (`step >= 700`) drops splats with `blend < 0.25 * views`; `oversized` drops `max(s) > extent`.

### 6.6 RGB Bounds, BF16 Moments, Lazy-Adam Coasting & Packed Structs (`projection.wgsl`)
- **Inward-gradient RGB gate**: `((a.rgb > 0) | (dRgb < 0)) & ((a.rgb < 1) | (dRgb > 0))` prevents `0`/`255` seeds from becoming permanently frozen dead channels.
- **BF16 stochastic rounding** (`packMoments`): Packs `(m, v)` into one `u32` (high 16 bits of `m`, high 16 bits of `v`) with independent Wang-hashed 16-bit uniform rounding noise so the $0.001$ second-moment decay is unbiased.
- **Lazy-Adam coasting**: For gap $n = t - t_{\text{prev}} - 1$ with $q = \beta_1 / \sqrt{\beta_2} = 0.9 / \sqrt{0.999}$:
  $$\text{weight} = \frac{q}{1 - q}(1 - q^n), \qquad \bar{j} = \frac{1}{1 - q} - \frac{n q^n}{1 - q^n}$$
  Precomputed in a 1-workgroup `prepareCoast` pass into `coastTable[0..98]` (target finalized stride `COAST_ENTRY_BYTES = 56` B); short runs cap the flush interval at $\min(100, \max(1, \lfloor \text{steps}/30 \rfloor))$.
- **Packed `History` (target 40 B, Track 2/6)**: Replaces `pad: u32`, `eta: vec3f`, `reserved: f32` (48 B) with scalar `etaX, etaY, etaZ: f32` (`10 * 4 B = 40 B`, alignment 4 B), saving 8 B per splat (~14.8 MiB at 1.85M splats).

### 6.7 `Bands` Packing, `raster.ts`, `binSort.wgsl`, `structure.wgsl` & `trainedSplat.ts`
- `Bands`: `array<vec4f, 6>` (96 B, 24 SH1+SH2 coefficients, zero padding).
- `BandMoments`: `array<vec4u, 6>` (96 B).
- `TileSplat`: 48 B with `qLimit` stored at byte offset 12.
- `raster.ts` tightly packs `image` (`array<f32>`, 12 B/px) and `maps` (`array<f32>`, 36 B/px) instead of `vec3f` (16/48 B/px).
- `raster.ts` `ssim` uses 1-channel shared-memory staging (`12,096 B < 16 KiB`) with symmetric 6-weight 11-tap Gaussian ($\sigma = 1.5$); `loss` stores `coefficients: array<array<f32, 3>, SIDE * SIDE>` (`8,112 B`, total `13,112 B < 16 KiB`).
- `raster.ts` `backward` uses 2-bank warp-split `partials` (`9,748 B < 16 KiB`), while optional feature-gated `BACKWARD_SUBGROUPS` uses single-bank `partials` (`3,328 B`, total `6,432 B < 16 KiB`) with error-scope fallback to standard `backward`.
- `binSort.wgsl`: `sortRuns` guards global loads and caps bitonic stages to `nextPow2(n)` (0 barriers for `n = 1`); `mergeRuns` reuses dead `keys[0..1023]` instead of a separate `stage[512]` buffer (`12,312 B -> 8,216 B`, saving 1 barrier).
- `structure.wgsl`: `structureRows` and `structureSobel` use `rowStrip: array<vec4f, 340>` (`5,440 B`) instead of `structureColumns`' `strip` (`14,592 B`).
- **`trainedSplat.ts` Sim(3) correction**: A trained PLY bakes the scene's active Sim(3) edits $T_{\text{applied}}$ into its vertex coordinates. `withTrainedSplat` records the per-`File` correction $T_{\text{applied}}^{-1}$ in a `WeakMap<File, Sim3d>`, so subsequent viewer transforms compose $T_{\text{applied,next}} \circ T_{\text{applied}}^{-1}$ on the trained PLY while leaving the original scene/tiles unaffected.

---

## 7. Spherical Harmonics Constants & SOG/SPZ/PLY Representations

### 7.1 Real Spherical Harmonics Constants (`projection.wgsl`, `preview.wgsl`, `gs-toolbox`)
| Constant | Value | Exact Expression | Basis Function |
|---|---:|---|---|
| `SH_C0` | `0.2820947918` | $\frac{1}{2\sqrt{\pi}}$ | $Y_0^0 = C_0$ |
| `SH_C1` | `0.4886025119` | $\frac{1}{2}\sqrt{\frac{3}{\pi}}$ | $Y_1^{(-1,0,1)} = C_1 (-n_y, n_z, -n_x)$ |
| `SH_XY` | `1.0925484306` | $\frac{1}{2}\sqrt{\frac{15}{\pi}}$ | $Y_2^{-2} = C_{xy} n_x n_y$, $Y_2^{-1} = -C_{xy} n_y n_z$, $Y_2^{1} = -C_{xy} n_x n_z$, $Y_2^{2} = \frac{1}{2}C_{xy}(n_x^2 - n_y^2)$ |
| `SH_ZZ` | `0.3153915653` | $\frac{1}{4}\sqrt{\frac{5}{\pi}}$ | $Y_2^0 = C_{zz}(3 n_z^2 - 1)$ |

DC color conversion between direct RGB $c \in [0,1]^3$ and SH0 coefficient $f_{\text{dc}}$:
$$f_{\text{dc}} = \frac{c - 0.5}{C_0}, \qquad c = C_0 f_{\text{dc}} + 0.5$$

### 7.2 SOG / SPZ / PLY Validation & Numerical Guards
- **SOG (`src/splat/sogBundle.ts`)**: Zip archive containing `meta.json` (v1/v2) + WebP textures (`means`, `scales`, `quats`, `sh0`, optional `shN` labels & palette). Hard preflight caps: `MAX_ENTRIES = 64`, `MAX_DIRECTORY_BYTES = 1 MiB`, `MAX_META_BYTES = 1 MiB`, `MAX_SPLATS = 50,000,000`, `MAX_TEXTURE_SIDE = 16,384`, `SPLAT_TEXTURE_SLACK_PIXELS = 65,536`, `MAX_PALETTE_PIXELS = 2048 × 2048`. Directories are rebuilt from checked entries before passing to Spark.
- **Compressed PLY batch packing**: Floors positive scales at `1e-38` before `Math.log` and clamps opacity to `[0, 1]` before logit.
- **SPZ (`src/splat/compressedPaging.ts`)**: Streams slices of `BATCH_ROWS = 8192` rows from OPFS column storage, rewriting the header count field (`offset 8, u32 LE`) per chunk.

---

## 8. Spatial Octree, LOD & Gribb–Hartmann Frustum Planes (`src/paging/`)

### 8.1 Two-Level Octree Partitioning (`src/paging/spatialTree.ts`)
- Dense nodes partition two octree levels at once ($4 \times 4 \times 4 = 64$ suboctants), bounding active write staging buffers to 64 pages irrespective of $N$.
- Opposite-octant visit order `OCTANTS = [0, 7, 1, 6, 2, 5, 3, 4]` XORed with a deterministic Xorshift32 per-parent orientation mask prevents spatial aliasing across adjacent cells.
- Maximum subdivision depth is clamped to `MAX_DEPTH = 24`.

### 8.2 Gribb–Hartmann Frustum Plane Extraction (`src/paging/spatialFrustum.ts`)
Given column-major $4 \times 4$ clip matrix $M$ (`clip[0..15]`), the six inward-facing homogeneous half-space planes $p = (a, b, c, d)$ with $\|n\| = \sqrt{a^2 + b^2 + c^2}$ are:
$$p_{k,\pm} = \text{row}_3(M) \pm \text{row}_k(M), \qquad k \in \{0, 1, 2\}$$
- **Sphere visibility test** (radius $r \ge 0$): visible iff $\forall p,\; a x + b y + c z + d \ge -r\,\|n\|$.
- **AABB classification** (`-1` outside, `0` intersects, `+1` strictly inside) via positive/negative support vertices:
  - Outside if $\exists p$ with $\max(a x_{\min}, a x_{\max}) + \max(b y_{\min}, b y_{\max}) + \max(c z_{\min}, c z_{\max}) + d < -r\,\|n\|$.
  - Intersecting if $\exists p$ with $\min(a x_{\min}, a x_{\max}) + \min(b y_{\min}, b y_{\max}) + \min(c z_{\min}, c z_{\max}) + d < 0$.
  - Otherwise strictly inside (`+1`).

---

## 9. WebGPU Blending, Depth Keys, Indirect Radix, PSNR/SSIM & COLMAP Formats

- **Blending format**: Both interactive viewer offscreen `RenderTargets` and PSNR target use **`rgba16float`** (eliminating 8-bit UNORM translucent-splat underflow). PSNR renders directly to `rgba16float` over opaque black with zero composite pass; `psnrTextureCompute.ts` loads `f16` RGB directly via `textureLoad` and ignores `.a`.
- **`quantizeDepth` & `shouldSortFrame`**: Uses `4294967040.0` (`0x4f7fffff`, largest `f32 < 2^32`) with denominator `max(far - near, 1e-6)` to prevent `f32 → u32` wrap to `0u` and division by zero. `shouldSortFrame` tracks `sortedNearClamped` (`rawNear < nearPlane`) and forces re-sort on backward translation when prior foreground splats were clamped to `0u`.
- **Indirect radix sort uniformity**: All 3 indirect radix shaders broadcast `min(countBuffer[0], uniforms.maxCount)` via `workgroupUniformLoad(&s_activeCount)` so barriers remain statically uniform.
- **`tiledRasterSource`**: Evaluates `-conic.y * delta.x * delta.y` (Y-up `conic` vs Y-down `delta`), accumulates the threshold-crossing splat before `nextT < 1e-4` termination, clamps float tile bounds before `i32()`, and outputs premultiplied `vec3(normDepth)` in `RENDER_MODE_DEPTH`.
- **Tiled PSNR/SSIM**: Pads rendered/uploaded tiles with a 5 px overlap apron (`SSIM_APRON_RADIUS = 5`) and evaluates only the non-overlapping interior `(evalOffset, evalSize)` using `TILE = 16` (`15,392 B < 16 KiB`). Fully masked/transparent tiles early-exit via `workgroupUniformLoad(&tileValidFlag)`. Final per-tile reduction reuses integer `samples: array<vec2<u32>, 676>` (zero `bitcast<f32>` subnormal FTZ UB), and `packRgb` guards `NaN`.
- **Point histograms**: Exclude negative sentinel errors (`error < 0`), non-finite values, and `trackLength < 2` (matching `TRACK_LENGTH_BINS` `min: 2`) from both `mean` and `total` so bin percentages sum to `100%`.
- **COLMAP text formats**: `rigs.txt` and `frames.txt` emit single-line records with string sensor types (`CAMERA`/`IMU`).
- **`images.bin` / `points3D.bin` observations**: `point3D_id` is decoded as unsigned `uint64`, mapping only `0xFFFFFFFFFFFFFFFFn` to unmatched `-1n`.

---

## 10. Lean 4 Machine-Checked Proof Cross-References (`formal/ColmapWebview/`)

| Lean 4 Module | Formalized Domain | Key Theorems / Contracts |
|---|---|---|
| `formal/ColmapWebview/Algebra.lean` | $D_4$ EXIF orientation group, Sim(3) group laws & pose invariance, quaternion normalization, camera distortion monotonicity | $D_4$ closure & exact inverses (`6 ↔ 8`, 6 involutions); Sim(3) projection & cheirality invariance; rig `sensor_from_rig` scaling preservation |
| `formal/ColmapWebview/KernelFusion.lean` | 3DGS subtraction-free Cholesky factorization, signed-wrap carry-triple bijection, Lazy-Adam coast series, SHORT ramp & mip-baking log-sum-exp stability | $L L^T = \Sigma_{2D}^{-1}$ with positive pivots; `unpackTriple(packTriple(v)) = v` on `[-512, 511]`; closed-form geometric coast weight |
| `formal/ColmapWebview/Keystone.lean` | Weighted-barycenter track merging, Soft-L1 loss convexity/boundedness, 7-DoF gauge freedom, monotonic rollback safety | Convex-hull containment of merged track; $\rho(r) = 2(\sqrt{1+r^2}-1) \ge 0$ and $\rho'(r) \in (-2, 2)$; rollback preserves non-degradation |
| `formal/ColmapWebview/MemoryAndConcurrency.lean` | `GpuJobLock` mutual exclusion & token safety, `LoadGeneration` monotonicity, `CacheManager` topological disposal ordering, whole-buffer transfer guard | At most one active GPU job; stale tokens cannot release newer owners; strict priority DAG acyclicity & order preservation |

Executable property & ABI contract tests live under `src/test/formalContracts/` (see [`docs/system-formalization.md`](system-formalization.md) for wire formats, memory budgets, and state machines).
