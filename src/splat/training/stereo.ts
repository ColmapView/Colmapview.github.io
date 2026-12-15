import { yieldToMain } from '../../dataset/importers/yieldToMain';
import { previewOrdinal } from '../../paging/previewOrdinal';
import type { Image } from '../../types/colmap';
import { awaitWithAbort } from '../../utils/awaitWithAbort';
import type { TrainingData, TrainingView } from './inputs';
import { trainingPhotoBytes } from './photoBudget';
import stereo from './stereo.wgsl?raw';
import { cameraCenter, estimateTrainingExtent } from './trainingPoints';
import { tryPackCamera } from './trainingPose';

const MAX_ANCHORS = 28;
const MAX_ADDED = 256_000;
const STRIDE = 3;
const CAMERA_WORDS = 20;
const ROLES = ['anchor', 'partner', 'witness'] as const;
const RIG_WORDS = ROLES.length * CAMERA_WORDS + 8;
const STEREO_MEASURE = 'colmap-gaussian-stereo';

type Pose = { index: number; camera: Float32Array; center: [number, number, number] };
type Rig<T> = Record<typeof ROLES[number], T>;
type Selection = Rig<Pose> & { maxDepth: number };
type StereoGeometry = { poses: Pose[]; selected: Selection[]; seeds: Float32Array; extent: number };
type ViewAt = (index: number) => TrainingView;
type Triplet = Rig<{ view: TrainingView; center: Pose['center'] }> & { columns: number; rows: number; maxDepth: number };
export type Augmented = { seeds: Float32Array; stereoRadii?: Float32Array };
type Photo = Pick<TrainingView, 'width' | 'height'>;

/** Offline cache: each layer tracks the next request for its photo. Reuse
 * dead layers before growing the texture, then evict the farthest future use. */
export function planStereoPhotos(pairs: Rig<{ view: Photo }>[], budget: number, maxLayers: number) {
  const next = new Map<Photo, number>();
  const future = new Uint32Array(pairs.length * ROLES.length);
  let width = 0, height = 0;
  for (let i = pairs.length - 1; i >= 0; i--) {
    for (let r = 0; r < ROLES.length; r++) {
      const { view } = pairs[i][ROLES[r]];
      width = Math.max(width, view.width);
      height = Math.max(height, view.height);
      const index = i * ROLES.length + r;
      future[index] = next.get(view) ?? future.length;
      next.set(view, index);
    }
  }
  // A texture array pads even portrait and landscape photos to a common size.
  const layerBytes = width * height * 4;
  const capacity = Math.min(maxLayers, Math.floor(budget / layerBytes));
  if (capacity < ROLES.length) throw new Error('Stereo photos exceed the GPU cache budget. Downsample them without cropping.');

  const slots: number[] = [];
  const uses: { layer: number; upload: boolean }[] = [];
  for (let start = 0; start < future.length; start += ROLES.length) {
    const end = start + ROLES.length;
    for (let index = start; index < end; index++) {
      let layer = slots.indexOf(index);
      const upload = layer < 0;
      if (upload) {
        const last = Math.max(...slots);
        layer = slots.length < capacity && last < future.length ? slots.length : slots.indexOf(last);
      }
      // Pin all three until dispatch. Pending roles in this same triplet
      // already have earlier next-use indices than any eviction candidate.
      slots[layer] = -1;
      uses.push({ layer, upload });
    }
    for (let index = start; index < end; index++) slots[uses[index].layer] = future[index];
  }
  return { width, height, layerBytes, layers: slots.length, uniquePhotos: next.size, uses };
}

function separation(a: Pose, b: Pose, extent: number) {
  const m = a.camera, n = b.camera;
  const dx = a.center[0] - b.center[0], dy = a.center[1] - b.center[1], dz = a.center[2] - b.center[2];
  return (dx * dx + dy * dy + dz * dz) / (extent * extent)
    + (m[8] - n[8]) ** 2 + (m[9] - n[9]) ** 2 + (m[10] - n[10]) ** 2;
}

// Prefer nearby transverse baselines. An overlapping rotation-only view can
// corroborate a distant color, but cannot establish a triangulated depth.
function neighbor(poses: Pose[], anchor: Pose, extent: number, partner?: Pose) {
  let best: Pose | undefined, score = Infinity, transverse = false;
  const m = anchor.camera;
  for (const pose of poses) {
    const n = pose.camera;
    const alignment = m[8] * n[8] + m[9] * n[9] + m[10] * n[10];
    if (alignment < 0.86 || separation(anchor, pose, extent) < 1e-8
      || (partner && separation(partner, pose, extent) < 1e-8)) continue;
    const x = (pose.center[0] - anchor.center[0]) / extent;
    const y = (pose.center[1] - anchor.center[1]) / extent;
    const z = (pose.center[2] - anchor.center[2]) / extent;
    const lateral = Math.max(Math.abs(m[0] * x + m[1] * y + m[2] * z), Math.abs(m[4] * x + m[5] * y + m[6] * z));
    const useful = lateral > 0.01 && lateral > Math.abs(m[8] * x + m[9] * y + m[10] * z);
    const cost = Math.abs(lateral - 0.06) + 2 * (1 - alignment);
    if (useful === transverse ? cost < score : useful) {
      best = pose;
      score = cost;
      transverse = useful;
    }
  }
  return best && { pose: best, transverse };
}

function selectTriplets(poses: Pose[], extent: number): Selection[] {
  const candidates: Selection[] = [];
  if (poses.length < ROLES.length) return candidates;
  for (const anchor of poses) {
    const partner = neighbor(poses, anchor, extent);
    if (!partner) continue;
    const witness = neighbor(poses, anchor, extent, partner.pose);
    if (!witness) continue;
    const maxDepth = partner.transverse && witness.transverse ? 20 * extent : 0;
    candidates.push({ anchor, partner: partner.pose, witness: witness.pose, maxDepth });
  }
  if (candidates.length <= MAX_ANCHORS) return candidates;

  // COLMAP image order need not follow the trajectory. Sample farthest poses
  // in both position and viewing direction to cover all sides of an orbit.
  const chosen: Selection[] = [];
  const nearest = new Float64Array(candidates.length).fill(Infinity);
  let next = 0;
  while (chosen.length < MAX_ANCHORS) {
    const pair = candidates[next];
    chosen.push(pair);
    let farthest = 0;
    for (let i = 0; i < candidates.length; i++) {
      nearest[i] = Math.min(nearest[i], separation(pair.anchor, candidates[i].anchor, extent));
      if (nearest[i] > farthest) { farthest = nearest[i]; next = i; }
    }
    if (farthest < 1e-8) break;
  }
  return chosen;
}

// One world-space shell shared by every view, outside the camera path and
// scaled by measured distances, not by the most distant triangulation error.
function backgroundSphere({ poses, seeds, extent }: StereoGeometry) {
  let x = 0, y = 0, z = 0;
  for (const { center } of poses) { x += center[0]; y += center[1]; z += center[2]; }
  x /= poses.length; y /= poses.length; z /= poses.length;
  const sample = new Float32Array(Math.min(4096, seeds.length / 6));
  for (let i = 0; i < sample.length; i++) {
    const k = 6 * previewOrdinal(i, seeds.length / 6, sample.length);
    sample[i] = Math.hypot(seeds[k] - x, seeds[k + 1] - y, seeds[k + 2] - z);
  }
  sample.sort();
  const median = sample[sample.length >> 1], far = sample[Math.floor(0.99 * sample.length)];
  return [x, y, z, Math.max(4 * extent, Math.min(1.25 * far, Math.max(10 * extent, 2 * median)))];
}

// Stratify the two streams independently so a large, textureless region
// cannot exhaust the budget for measured geometry (or vice versa).
function sampler(total: number, limit: number) {
  let seen = 0, taken = 0, next = limit ? 0 : total;
  return () => {
    if (seen++ !== next) return false;
    next = ++taken < limit ? previewOrdinal(taken, total, limit) : total;
    return true;
  };
}

async function assemble(
  sparse: Float32Array, pairs: Triplet[], depths: Float32Array, signal: AbortSignal,
): Promise<Augmented> {
  // Only one float comes back per grid site. Positive depths are triangulated;
  // negative ones mark the lower-confidence, color-supported background.
  let measured = 0, distant = 0;
  for (let i = 0; i < depths.length; i++) {
    if (depths[i] > 0) measured++;
    else if (depths[i] < 0) distant++;
  }
  const farCount = Math.min(distant, MAX_ADDED / 2, Math.max(MAX_ADDED / 4, MAX_ADDED - measured));
  const nearCount = Math.min(measured, MAX_ADDED - farCount);
  if (!nearCount && !farCount) return { seeds: sparse };
  const takeNear = sampler(measured, nearCount), takeFar = sampler(distant, farCount);
  const seeds = new Float32Array(sparse.length + 6 * (nearCount + farCount));
  seeds.set(sparse);
  const stereoRadii = new Float32Array(nearCount + farCount);
  const farPixels = farCount ? Math.min(6, Math.max(2.25, 1.5 * Math.sqrt(distant / farCount))) : 0;
  let site = 0, dst = sparse.length, added = 0;
  for (let i = 0; i < pairs.length; i++) {
    if (i && i % 8 === 0) {
      await yieldToMain();
      signal.throwIfAborted();
    }
    const { anchor: { view, center }, columns, rows } = pairs[i];
    const { camera: m, width, rgba } = view;
    const focal = Math.sqrt(m[12] * m[13]);
    for (let y = STRIDE; y <= rows * STRIDE; y += STRIDE) {
      const v = (y + 0.5 - m[15]) / m[13];
      for (let x = STRIDE; x <= columns * STRIDE; x += STRIDE) {
        const d = depths[site++];
        if (!d || !(d > 0 ? takeNear() : takeFar())) continue;
        const u = (x + 0.5 - m[14]) / m[12], z = Math.abs(d);
        const pixel = (y * width + x) * 4;
        for (let c = 0; c < 3; c++) {
          seeds[dst + c] = center[c] + z * (m[c] * u + m[4 + c] * v + m[8 + c]);
          seeds[dst + 3 + c] = rgba[pixel + c] / 255;
        }
        stereoRadii[added++] = Math.max(1e-5, (d > 0 ? 1.5 : farPixels) * z / focal);
        dst += 6;
      }
    }
  }
  return { seeds, stereoRadii };
}

export function isStereoView(view: TrainingView): boolean {
  return view.width > STRIDE * 2 && view.height > STRIDE * 2;
}

/** Until decoded, assume every photo can support a matching window. If any
 * cannot, the caller must reselect with augmentSeeds using the actual views. */
export function planStereoOverlap(images: readonly Image[], seeds: Float32Array) {
  if (images.length <= ROLES.length || !seeds.length) return;
  const poses: Pose[] = [];
  for (let index = 0; index < images.length; index++) {
    const camera = tryPackCamera(images[index]);
    if (!camera) return; // Let the decoder report the error with the photo name.
    poses.push({ index, camera, center: cameraCenter(camera) });
  }
  const extent = estimateTrainingExtent(seeds, poses);
  if (extent === undefined) return;
  const selected = selectTriplets(poses, extent);
  if (!selected.length || selected.length === images.length) return;
  const needed = new Set<number>();
  for (const pair of selected) for (const role of ROLES) needed.add(pair[role].index);
  if (needed.size === images.length) return;

  return {
    indices: [...needed].sort((a, b) => a - b),
    extent,
    run(device: GPUDevice, viewAt: ViewAt, signal: AbortSignal) {
      return runStereo(device, { seeds, extent, poses, selected }, viewAt, signal);
    },
  };
}

export async function augmentSeeds(device: GPUDevice, data: TrainingData, signal: AbortSignal): Promise<Augmented> {
  signal.throwIfAborted();
  const { views, seeds, extent } = data;
  const poses: Pose[] = [];
  if (views.length >= ROLES.length && seeds.length) {
    for (let index = 0; index < views.length; index++) {
      if (!isStereoView(views[index])) continue;
      const { camera } = views[index];
      poses.push({ index, camera, center: cameraCenter(camera) });
    }
  }
  const selected = selectTriplets(poses, extent);
  return runStereo(device, { seeds, extent, poses, selected }, index => views[index], signal);
}

/** Augment only the optimization input. Keep the sparse prefix and decoded
 * targets intact, and release all stereo scratch before allocating the model. */
async function runStereo(
  device: GPUDevice, geometry: StereoGeometry, viewAt: ViewAt, signal: AbortSignal,
): Promise<Augmented> {
  signal.throwIfAborted();
  performance.clearMeasures(STEREO_MEASURE);
  const { seeds, selected } = geometry;
  if (!selected.length) return { seeds };
  const started = performance.now();
  const bind = ({ index, center }: Pose) => ({ view: viewAt(index), center });
  const pairs = selected.map(({ anchor, partner, witness, maxDepth }) => {
    const first = bind(anchor);
    // Pixel indices 3, 6, ... with a three-pixel border for the matching window.
    const columns = Math.floor((first.view.width - STRIDE - 1) / STRIDE);
    const rows = Math.floor((first.view.height - STRIDE - 1) / STRIDE);
    return { anchor: first, partner: bind(partner), witness: bind(witness), columns, rows, maxDepth };
  });

  const budget = trainingPhotoBytes();
  const plan = planStereoPhotos(pairs, budget, device.limits.maxTextureArrayLayers);
  let scratch = 0, sites = 0;
  for (const { columns, rows } of pairs) {
    scratch = Math.max(scratch, columns * rows);
    sites += columns * rows;
  }
  const { STORAGE, COPY_DST, COPY_SRC, MAP_READ, UNIFORM } = GPUBufferUsage;
  const readback = device.createBuffer({ label: 'Stereo readback', size: sites * 4, usage: MAP_READ | COPY_DST });
  const resources: (GPUBuffer | GPUTexture)[] = [];
  function releaseScratch() {
    for (const resource of resources) resource.destroy();
    resources.length = 0;
  }
  function buffer(label: string, size: number, usage: GPUBufferUsageFlags) {
    const value = device.createBuffer({ label, size, usage });
    resources.push(value);
    return value;
  }
  try {
    const photos = device.createTexture({
      label: 'Stereo photos', format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
      size: [plan.width, plan.height, plan.layers],
    });
    resources.push(photos);
    const rig = buffer('Stereo cameras', RIG_WORDS * 4, UNIFORM | COPY_DST);
    const points = buffer('Stereo sparse points', seeds.byteLength, STORAGE | COPY_DST);
    const covered = buffer('Sparse coverage', scratch * 4, STORAGE | COPY_DST);
    const matches = buffer('Stereo depth and disparity', scratch * 8, STORAGE);
    const depths = buffer('Stereo depth samples', sites * 4, STORAGE | COPY_SRC);
    const bindings: GPUBindingResource[] = [
      { buffer: rig }, photos.createView({ dimension: '2d-array' }),
      device.createSampler({ magFilter: 'linear', minFilter: 'linear' }),
      { buffer: points }, { buffer: covered }, { buffer: matches }, { buffer: depths },
    ];
    const module = device.createShaderModule({ label: 'Calibrated stereo', code: `const STRIDE = ${STRIDE}u;\n${stereo}` });
    async function kernel(entryPoint: string, ...indices: number[]) {
      const pipeline = await device.createComputePipelineAsync({ label: entryPoint, layout: 'auto', compute: { module, entryPoint } });
      signal.throwIfAborted();
      const group = device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0), entries: indices.map(binding => ({ binding, resource: bindings[binding] })),
      });
      return (pass: GPUComputePassEncoder, x: number, y = 1) => {
        pass.setPipeline(pipeline);
        pass.setBindGroup(0, group);
        pass.dispatchWorkgroups(x, y);
      };
    }
    const [project, match, select] = await awaitWithAbort(Promise.all([
      kernel('projectSparse', 0, 3, 4), kernel('matchStereo', 0, 1, 2, 5), kernel('selectDepth', 0, 1, 2, 4, 5, 6),
    ]), signal);

    signal.throwIfAborted();
    const floats = new Float32Array(RIG_WORDS), words = new Uint32Array(floats.buffer);
    floats.set(backgroundSphere(geometry), ROLES.length * CAMERA_WORDS);
    const queue = device.queue;
    queue.writeBuffer(points, 0, seeds.buffer, seeds.byteOffset, seeds.byteLength);
    // Queue writes follow the preceding triplet's submit, even on eviction.
    // Bound pending upload snapshots to four full rigs, not four dispatches.
    const pendingLimit = Math.min(budget, 4 * ROLES.length * plan.layerBytes);
    let offset = 0, pendingBytes = 0, uploadedBytes = 0, uploads = 0, fences = 0;
    for (let i = 0; i < pairs.length; i++) {
      signal.throwIfAborted();
      const pair = pairs[i];
      const { columns, rows, maxDepth } = pair;
      for (let r = 0; r < ROLES.length; r++) {
        const { layer, upload } = plan.uses[i * ROLES.length + r];
        const { center, view: { width, height, camera, rgba } } = pair[ROLES[r]];
        const base = r * CAMERA_WORDS;
        floats.set(camera, base);
        for (let c = 0; c < 3; c++) floats[base + 4 * c + 3] = center[c];
        floats[base + 16] = width; floats[base + 17] = height; words[base + 18] = layer;
        if (!upload) continue;
        const bytes = width * height * 4;
        if (pendingBytes + bytes > pendingLimit) {
          await awaitWithAbort(queue.onSubmittedWorkDone(), signal);
          signal.throwIfAborted();
          pendingBytes = 0;
          fences++;
        }
        queue.writeTexture({ texture: photos, origin: [0, 0, layer] }, rgba.buffer,
          { offset: rgba.byteOffset, bytesPerRow: width * 4 }, [width, height]);
        pendingBytes += bytes;
        uploadedBytes += bytes;
        uploads++;
      }
      words[RIG_WORDS - 4] = columns;
      words[RIG_WORDS - 3] = rows;
      words[RIG_WORDS - 2] = offset;
      floats[RIG_WORDS - 1] = maxDepth;
      queue.writeBuffer(rig, 0, floats);
      const encoder = device.createCommandEncoder({ label: 'Stereo triplet' });
      encoder.clearBuffer(covered, 0, columns * rows * 4);
      const pass = encoder.beginComputePass();
      const x = Math.ceil(columns / 8), y = Math.ceil(rows / 8);
      project(pass, Math.ceil(seeds.length / (6 * 128)));
      match(pass, x, y);
      select(pass, x, y);
      pass.end();
      offset += columns * rows;
      if (i === pairs.length - 1) encoder.copyBufferToBuffer(depths, 0, readback, 0, depths.size);
      queue.submit([encoder.finish()]);
    }
    await awaitWithAbort(readback.mapAsync(GPUMapMode.READ), signal);
    signal.throwIfAborted();
    releaseScratch();
    const augmented = await assemble(seeds, pairs, new Float32Array(readback.getMappedRange()), signal);
    signal.throwIfAborted();
    performance.measure(STEREO_MEASURE, {
      start: started,
      detail: {
        triplets: pairs.length, uniquePhotos: plan.uniquePhotos, uploads, uploadedBytes, fences,
        layers: plan.layers, textureBytes: plan.layers * plan.layerBytes,
      },
    });
    return augmented;
  } finally {
    readback.destroy();
    releaseScratch();
  }
}
