import { getDatasetManager, isSameDatasetIdentity, readCurrentDatasetState, type DatasetManager } from '../../dataset';
import { MAX_CAMERA_MEDIA_BYTES } from '../../dataset/importers/sourceAccess';
import { yieldToMain } from '../../dataset/importers/yieldToMain';
import { hasMobileSceneBudget } from '../../paging/policy';
import { previewOrdinal } from '../../paging/previewOrdinal';
import { useReconstructionStore } from '../../store/stores/reconstructionStore';
import { useNotificationStore } from '../../store/core/notificationStore';
import type { Camera, Image, Reconstruction } from '../../types/colmap';
import { anySignal, timeoutSignal } from '../../utils/abortSignals';
import { awaitWithAbort } from '../../utils/awaitWithAbort';
import { createCanvas2D, releaseCanvas2D } from '../../utils/canvas2d';
import { readPhotoMetadata } from '../../utils/imageDimensions';
import { decodeRasterBitmap, isTiffBlob } from '../../utils/rasterDecode';
import { isReconstructionSnapshot } from '../../reconstruction/reconstructionService';
import { localPhotoWorkers, modelMaxGaussians, trainingPhotoBytes } from './photoBudget';
import {
  MAX_RASTER_PIXELS,
  MAX_TRAINING_VIEWS,
  clearTrainingPhotoPrewarm,
  hasPrewarmedPhoto,
  sendTrainingPhotoRequest,
  stopTrainingPhotoPrewarmWorkers,
  takePrewarmedPhotoEntry,
} from './photoPrewarm';
import { DEFAULT_TRAINING_SETTINGS } from './settings';
import { type Augmented, augmentSeeds, isStereoView, planStereoOverlap } from './stereo';
import {
  cameraNeedsRectification,
  computeTrainingTargetSize,
  packCamera,
  type PhotoPlan,
  planPhoto,
  rectifyPhoto,
} from './trainingCamera';
import { createTrainingBitmap } from './trainingJpeg';
import { trainingExtent, trainingSeeds } from './trainingPoints';
import type { PhotoRequest, PhotoResponse, RectifyPhotoRequest, TrainingData, TrainingProgress, TrainingView } from './types';

export type { TrainingData, TrainingView };

const PHOTO_MEASURE = 'colmap-gaussian-photos';
const MISSING_PHOTOS = 'Load the registered photos with the reconstruction or provide an image mapping.';
// Keep small mobile captures inside iOS Safari's VRAM budget alongside structure, rays, pairs, and the 250k model.
const MOBILE_MAX_RASTER_PIXELS = 480_000;

/** Sample across the capture rather than truncating the trajectory. Count
 * bound images first so holes in a partial import do not bias the sample. */
async function selectPhotos(scene: Reconstruction, dataset: DatasetManager, signal: AbortSignal): Promise<Image[]> {
  async function scan(visit: (image: Image, index: number) => void) {
    let scanned = 0, available = 0;
    for (const image of scene.images.values()) {
      if (!dataset.isImageKnownMissing(image.name)) visit(image, available++);
      if (++scanned % 8192 === 0) {
        await yieldToMain();
        signal.throwIfAborted();
      }
    }
    return available;
  }
  const images: Image[] = [];
  const count = await scan((image, index) => {
    if (index < MAX_TRAINING_VIEWS) images.push(image);
  });
  if (!count) throw new Error(MISSING_PHOTOS);
  if (count > MAX_TRAINING_VIEWS) {
    let row = 0, next = 0;
    await scan((image, index) => {
      if (index !== next) return;
      images[row++] = image;
      if (row < MAX_TRAINING_VIEWS) next = previewOrdinal(row, count, MAX_TRAINING_VIEWS);
    });
  }
  return images;
}

class MainThreadDecodeFallbackError extends Error {}

function decodePhoto(
  worker: Worker,
  request: PhotoRequest | RectifyPhotoRequest,
  signal: AbortSignal,
  transfer?: Transferable[],
): Promise<TrainingView> {
  return sendTrainingPhotoRequest<PhotoRequest | RectifyPhotoRequest, PhotoResponse, TrainingView>(
    worker,
    request,
    signal,
    {
      onMessage: (data, resolve, reject) => {
        if ('error' in data) {
          reject(data.fallbackMainThread
            ? new MainThreadDecodeFallbackError(data.error)
            : new Error(data.error));
        } else {
          resolve(data);
        }
      },
      onMessageError: (_resolve, reject) => reject(new Error('Unable to receive the decoded photo.')),
      onError: (event, reject) => reject(new Error(event.message || 'Unable to start the photo decoder worker.')),
    },
    transfer,
  );
}

async function decodePhotoOnMainThread(
  file: File,
  camera: Camera,
  qvec: Image['qvec'],
  tvec: Image['tvec'],
  maxPixels: number,
  maxImageSize: number,
  photoPlans: Map<string, PhotoPlan>,
  signal: AbortSignal,
): Promise<TrainingView> {
  const metadata = await readPhotoMetadata(file);
  signal.throwIfAborted();
  const { size, orientation, canScaleJpeg } = metadata;
  if (!size) throw new Error('Unreadable photo header. Use JPEG, PNG or WebP photos.');
  if (size.width * size.height > 64_000_000) throw new Error('Photo exceeds 64 megapixels. Downsample it without cropping.');
  if (orientation !== 1) {
    throw new Error('Normalize the EXIF orientation and match the calibrated pixel coordinates before training.');
  }
  const planKey = `${camera.cameraId}:${size.width}x${size.height}`;
  let plan = photoPlans.get(planKey);
  if (!plan) {
    plan = planPhoto(camera, size, maxPixels, maxImageSize);
    photoPlans.set(planKey, plan);
  }
  const pose = packCamera({ qvec, tvec }, plan);
  const canvas = createCanvas2D(plan.width, plan.height, 'training photo decode');
  try {
    const context = canvas.getContext('2d', { alpha: false, willReadFrequently: true })
      ?? canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('Could not initialize 2D canvas context for training.');
    const isTiff = await isTiffBlob(file);
    signal.throwIfAborted();
    const bitmap = isTiff
      ? await decodeRasterBitmap(file, { imageOrientation: 'none' })
      : await createTrainingBitmap(file, size, plan, canScaleJpeg);
    let pixels: Uint8ClampedArray<ArrayBuffer>;
    try {
      context.fillStyle = '#000';
      context.fillRect(0, 0, plan.width, plan.height);
      if (isTiff) {
        context.imageSmoothingEnabled = true;
        context.imageSmoothingQuality = 'high';
      }
      context.drawImage(bitmap, 0, 0, plan.width, plan.height);
      pixels = context.getImageData(0, 0, plan.width, plan.height).data as Uint8ClampedArray<ArrayBuffer>;
    } finally {
      bitmap.close();
    }
    const rgba = rectifyPhoto(plan, pixels);
    await yieldToMain();
    return { width: plan.width, height: plan.height, camera: pose, rgba };
  } finally {
    releaseCanvas2D(canvas);
  }
}

// The plan's unique indices are in registration order. Keep the rest in
// that order too, so a failed read only needs to drain earlier registrations.
function photoOrder(count: number, priority: readonly number[]) {
  const order = priority.slice();
  let next = 0;
  for (let index = 0; index < count; index++) {
    if (index === priority[next]) next++;
    else order.push(index);
  }
  return order;
}

export async function prepareTraining(
  scene: Reconstruction, session: AbortSignal, report: (progress: TrainingProgress) => void,
  maxImageSize = DEFAULT_TRAINING_SETTINGS.maxImageSize, deviceReady?: Promise<GPUDevice>,
  maxGaussians = 0,
): Promise<TrainingData> {
  const initialState = useReconstructionStore.getState();
  const { wasmReconstruction, loadedFiles, sceneVfs, mediaLayer } = initialState;
  const initialDatasetState = readCurrentDatasetState();
  const dataset = getDatasetManager();
  const stop = new AbortController();
  const signal = anySignal([session, stop.signal]);
  function watchScene() {
    const current = useReconstructionStore.getState();
    const currentDatasetState = readCurrentDatasetState();
    if (
      current.reconstruction !== scene
      || current.wasmReconstruction !== wasmReconstruction
      || current.mediaLayer !== initialDatasetState.mediaLayer
      || !isSameDatasetIdentity(initialDatasetState, currentDatasetState)
      || (isReconstructionSnapshot(wasmReconstruction) && wasmReconstruction.reconstruction !== scene)
    ) {
      stop.abort(new DOMException('Training cancelled or reconstruction changed.', 'AbortError'));
    }
  }
  function checkScene() {
    watchScene();
    signal.throwIfAborted();
  }

  const unsubscribe = useReconstructionStore.subscribe(watchScene);
  try {
    checkScene();
    stopTrainingPhotoPrewarmWorkers();
    if (!scene.images.size) throw new Error('Training needs registered camera poses. Load a COLMAP reconstruction.');
    if (!dataset.hasImages()) throw new Error(MISSING_PHOTOS);
    if (dataset.hasMasks?.()) {
      useNotificationStore.getState().addNotification(
        'warning',
        'Active photo masks detected, but 3DGS training does not mask the loss yet. Masked regions will be trained as part of the scene.',
      );
    }
    report({ stage: 'Reading sparse points', completed: 0, total: 1 });
    const seeds = await trainingSeeds(scene, wasmReconstruction, signal);
    performance.clearMeasures(PHOTO_MEASURE);
    const started = performance.now();
    const images = await selectPhotos(scene, dataset, signal);
    // Large captures trade resolution for coverage before sampling.
    const mobileBudget = hasMobileSceneBudget();
    const pixelCap = mobileBudget ? Math.min(MAX_RASTER_PIXELS, MOBILE_MAX_RASTER_PIXELS) : MAX_RASTER_PIXELS;
    const maxPixels = Math.min(pixelCap, Math.floor(trainingPhotoBytes() / (4 * images.length)));
    // Imported archives and videos may share a reader, even on local scenes.
    const media = loadedFiles?.cameraImport ?? loadedFiles?.nativeMedia;
    const sourceKind = media?.source.kind ?? dataset.getSourceType();
    const local = !loadedFiles?.videoFrames && (sourceKind === 'local' || (sourceKind === null && Boolean(sceneVfs)));
    const allPrewarmedUnrectified = images.every(img => {
      if (!hasPrewarmedPhoto(mediaLayer, img.name)) return false;
      const cam = scene.cameras.get(img.cameraId);
      if (!cam || cam.width <= 0 || cam.height <= 0) return false;
      try {
        const target = computeTrainingTargetSize({ width: cam.width, height: cam.height }, maxPixels, maxImageSize);
        return !cameraNeedsRectification(cam, target.width, target.height);
      } catch {
        return false;
      }
    });
    const concurrency = mobileBudget
      ? 1
      : allPrewarmedUnrectified
        ? Math.min(4, images.length)
        : local
          ? await awaitWithAbort(localPhotoWorkers(images, scene.cameras, maxPixels, maxImageSize), signal)
          : Math.min(4, images.length);
    checkScene();
    const sparseCount = Math.floor(seeds.length / 6);
    const seedCeiling = maxGaussians > 0 ? Math.min(modelMaxGaussians(), maxGaussians) : modelMaxGaussians();
    const stereoMaxAdded = Math.max(0, Math.floor(seedCeiling * 0.7) - sparseCount);
    const plan = deviceReady && concurrency > 1 ? planStereoOverlap(images, seeds, stereoMaxAdded) : undefined;
    const order = plan && photoOrder(images.length, plan.indices);
    const views = new Array<TrainingView>(images.length);
    const workers: (Worker | undefined)[] = [];
    let useMainThreadDecode = typeof Worker === 'undefined';
    const photoPlans = new Map<string, PhotoPlan>();
    const stage = images.length === scene.images.size ? 'Preparing photos' : `Preparing ${images.length} of ${scene.images.size} photos`;
    const progress = (completed: number) => report({ stage, completed, total: images.length, splats: sparseCount });
    async function preparePhoto(index: number, slot: number) {
      checkScene();
      const { name, cameraId, qvec, tvec } = images[index];
      const camera = scene.cameras.get(cameraId);
      if (!camera) throw new Error(`Registered photo “${name}” refers to missing camera ${cameraId}. Check the reconstruction.`);
      if (camera.width > 0 && camera.height > 0 && hasPrewarmedPhoto(mediaLayer, name)) {
        let dispatchedRectify = false;
        try {
          const target = computeTrainingTargetSize(
            { width: camera.width, height: camera.height },
            maxPixels,
            maxImageSize,
          );
          const prewarmed = takePrewarmedPhotoEntry(
            mediaLayer,
            name,
            target.width,
            target.height,
            maxPixels,
            maxImageSize,
            camera.width,
            camera.height,
          );
          if (prewarmed) {
            if (cameraNeedsRectification(camera, target.width, target.height)) {
              const planKey = `${cameraId}:${prewarmed.width}x${prewarmed.height}`;
              const rectifyOnMain = async () => {
                let photoPlan = photoPlans.get(planKey);
                if (!photoPlan) {
                  photoPlan = planPhoto(camera, { width: prewarmed.width, height: prewarmed.height }, maxPixels, maxImageSize);
                  photoPlans.set(planKey, photoPlan);
                }
                const pixels = new Uint8ClampedArray(prewarmed.rgba.buffer, prewarmed.rgba.byteOffset, prewarmed.rgba.byteLength);
                const rgba = rectifyPhoto(photoPlan, pixels);
                await yieldToMain();
                return { width: photoPlan.width, height: photoPlan.height, camera: packCamera(images[index], photoPlan), rgba };
              };
              if (useMainThreadDecode) return await rectifyOnMain();
              const worker = workers[slot] ??= new Worker(new URL('./trainingPhoto.worker.ts', import.meta.url),
                { type: 'module', name: 'training-photos' });
              const rectifySignal = anySignal([signal, timeoutSignal(90_000)]);
              dispatchedRectify = true;
              try {
                return await decodePhoto(
                  worker,
                  {
                    mode: 'rectify',
                    camera,
                    qvec,
                    tvec,
                    sourceWidth: prewarmed.width,
                    sourceHeight: prewarmed.height,
                    maxPixels,
                    maxImageSize,
                    rgba: prewarmed.rgba,
                  },
                  rectifySignal,
                  [prewarmed.rgba.buffer],
                );
              } catch (error) {
                if (error instanceof MainThreadDecodeFallbackError) {
                  useMainThreadDecode = true;
                  workers[slot]?.terminate();
                  workers[slot] = undefined;
                }
                throw error;
              }
            }
            const planKey = `${cameraId}:${prewarmed.width}x${prewarmed.height}`;
            let photoPlan = photoPlans.get(planKey);
            if (!photoPlan) {
              photoPlan = planPhoto(camera, { width: prewarmed.width, height: prewarmed.height }, maxPixels, maxImageSize, true);
              photoPlans.set(planKey, photoPlan);
            }
            return {
              width: photoPlan.width,
              height: photoPlan.height,
              camera: packCamera(images[index], photoPlan),
              rgba: prewarmed.rgba,
            };
          }
        } catch {
          checkScene();
          if (dispatchedRectify) {
            // A failed or timed-out rectify may still post a late reply.
            workers[slot]?.terminate();
            workers[slot] = undefined;
          }
          // Fall through to full decode when header dimensions or plan differ.
        }
      }
      const readSignal = anySignal([signal, timeoutSignal(90_000)]);
      let reason: string | undefined;
      try {
        const file = await awaitWithAbort(dataset.getOriginalImage(name, {
          priority: 'metric', signal: readSignal, maxBytes: MAX_CAMERA_MEDIA_BYTES,
          onError: error => { reason = error.message; },
        }), readSignal);
        checkScene();
        readSignal.throwIfAborted();
        if (!file) throw new Error(reason ?? MISSING_PHOTOS);
        if (file.size > MAX_CAMERA_MEDIA_BYTES) throw new Error('Photo exceeds 64 MiB. Downsample it without cropping.');
        if (useMainThreadDecode) {
          return await decodePhotoOnMainThread(file, camera, qvec, tvec, maxPixels, maxImageSize, photoPlans, readSignal);
        }
        const worker = workers[slot] ??= new Worker(new URL('./trainingPhoto.worker.ts', import.meta.url),
          { type: 'module', name: 'training-photos' });
        try {
          return await decodePhoto(worker, { file, camera, qvec, tvec, maxPixels, maxImageSize }, readSignal);
        } catch (error) {
          if (error instanceof MainThreadDecodeFallbackError) {
            useMainThreadDecode = true;
            workers[slot]?.terminate();
            workers[slot] = undefined;
            return await decodePhotoOnMainThread(file, camera, qvec, tvec, maxPixels, maxImageSize, photoPlans, readSignal);
          }
          throw error;
        }
      } catch (error) {
        checkScene();
        const message = readSignal.aborted ? 'Reading the photo timed out. Check the photo source.'
          : error instanceof Error ? error.message : String(error);
        throw new Error(`Cannot prepare registered photo “${name}”. ${message}`, { cause: error });
      }
    }

    // A tiny photo anywhere changes the eligible pose set. Cancel just the
    // speculative pass, then reselect from real views after it releases scratch.
    const discard = plan && new AbortController();
    let stereo: Promise<void> | undefined;
    let augmented: Augmented | undefined;
    function discardStereo() {
      discard?.abort();
      augmented = undefined;
    }
    async function matchEarly() {
      const matching = anySignal([signal, discard!.signal]);
      try {
        const device = await awaitWithAbort(deviceReady!, matching);
        matching.throwIfAborted();
        const result = await plan!.run(device, index => views[index], matching);
        if (!matching.aborted) augmented = result;
      } catch (error) {
        // Observe failures immediately, including while a photo is stalled.
        if (!matching.aborted) stop.abort(error);
      }
    }

    // A free decoder can work one batch ahead of the next progress report.
    // Shared readers advance only after progress. Store by registration, not
    // launch order: stereo and the optimizer borrow the very same views.
    const windowSize = concurrency === 1 ? 1 : 2 * concurrency;
    let next = 0, cursor = 0, failed = images.length;
    let failure: unknown;
    let room: PromiseWithResolvers<void> | undefined;
    function wakeDecoders() {
      room?.resolve();
      room = undefined;
    }
    function advance() {
      const recovering = order && failed < images.length;
      const previous = cursor;
      while (cursor < failed) {
        const index = recovering ? cursor : order?.[cursor] ?? cursor;
        if (!views[index]) break;
        cursor++;
        if (recovering) continue; // Don't report prioritized views twice.
        progress(cursor);
        checkScene();
        if (cursor === plan?.indices.length && !discard!.signal.aborted) stereo = matchEarly();
      }
      if (cursor === failed && failed < images.length) throw failure;
      if (cursor !== previous || recovering) wakeDecoders();
    }
    async function decodeSlot(slot: number) {
      while (next < images.length) {
        const index = order?.[next] ?? next;
        if (index >= failed) return;
        const position = failed < images.length ? index : next;
        if (position >= cursor + windowSize) {
          await (room ??= Promise.withResolvers<void>()).promise;
          checkScene();
          continue;
        }
        next++;
        try {
          const view = await preparePhoto(index, slot);
          views[index] = view;
          if (plan && !isStereoView(view)) discardStereo();
        } catch (error) {
          checkScene();
          if (index < failed) {
            if (plan && failed === images.length) {
              // All lower priority indices have been issued. Jump to the
              // remaining tail and drain in registration order, even if
              // higher priority jobs are still blocking the normal window.
              next = Math.max(next, plan.indices.length);
              cursor = 0;
            }
            failed = index;
            failure = error;
          }
          discardStereo();
          // A timed-out decoder may still post a reply. Don't reuse it to
          // resolve an earlier registration that wasn't in the priority set.
          workers[slot]?.terminate();
          workers[slot] = undefined;
        }
        checkScene();
        advance();
      }
    }

    progress(0);
    try {
      await Promise.all(Array.from({ length: concurrency }, (_, slot) => decodeSlot(slot)));
      checkScene();
      // Keep an actual resolution even for mixed portrait/landscape captures.
      let width = 0, height = 0;
      for (const view of views) {
        if (view.width * view.height > width * height) {
          width = view.width;
          height = view.height;
        }
      }
      performance.measure(PHOTO_MEASURE, {
        start: started, detail: { workers: workers.length, views: views.length, width, height },
      });
    } finally {
      wakeDecoders();
      for (const worker of workers) worker?.terminate();
    }

    const data = { seeds, extent: plan?.extent ?? trainingExtent(seeds, views), views };
    if (!deviceReady) return data;
    if (!augmented) {
      report({ stage: 'Matching stereo views', completed: 0, total: 1, splats: seeds.length / 6 });
      checkScene();
      if (stereo) await awaitWithAbort(stereo, signal);
      checkScene();
      if (!augmented) {
        const device = await awaitWithAbort(deviceReady, signal);
        checkScene();
        augmented = await awaitWithAbort(augmentSeeds(device, data, signal, stereoMaxAdded), signal);
      }
    }
    checkScene();
    return Object.assign(data, augmented);
  } finally {
    clearTrainingPhotoPrewarm();
    unsubscribe();
    stop.abort();
  }
}
