import { getDatasetManager, isSameDatasetIdentity, readCurrentDatasetState, type DatasetManager } from '../../dataset';
import { MAX_CAMERA_MEDIA_BYTES } from '../../dataset/importers/sourceAccess';
import { yieldToMain } from '../../dataset/importers/yieldToMain';
import { previewOrdinal } from '../../paging/previewOrdinal';
import { useReconstructionStore } from '../../store/reconstructionStore';
import { useNotificationStore } from '../../store/stores/notificationStore';
import type { Camera, Image, Reconstruction } from '../../types/colmap';
import { anySignal, timeoutSignal } from '../../utils/abortSignals';
import { awaitWithAbort } from '../../utils/awaitWithAbort';
import { isReconstructionSnapshot } from '../../reconstruction/reconstructionService';
import { getCameraIntrinsics } from '../../utils/cameraIntrinsics';
import { getCameraModelDescriptor } from '../../utils/cameraModelRegistry';
import { localPhotoWorkers, trainingPhotoBytes } from './photoBudget';
import {
  MAX_TRAINING_VIEWS,
  clearTrainingPhotoPrewarm,
  hasPrewarmedPhoto,
  sendTrainingPhotoRequest,
  stopTrainingPhotoPrewarmWorkers,
  takePrewarmedPhotoEntry,
} from './photoPrewarm';
import { DEFAULT_TRAINING_SETTINGS } from './settings';
import { type Augmented, augmentSeeds, isStereoView, planStereoOverlap } from './stereo';
import { computeTrainingTargetSize, packCamera, type PhotoPlan, planPhoto } from './trainingCamera';
import { trainingExtent, trainingSeeds } from './trainingPoints';
import type { PhotoRequest, PhotoResponse, RectifyPhotoRequest, TrainingData, TrainingProgress, TrainingView } from './types';

export type { TrainingData, TrainingView };

const PHOTO_MEASURE = 'colmap-gaussian-photos';
const MISSING_PHOTOS = 'Load the registered photos with the reconstruction or provide an image mapping.';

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
        if ('error' in data) reject(new Error(data.error));
        else resolve(data);
      },
      onMessageError: (_resolve, reject) => reject(new Error('Unable to receive the decoded photo.')),
      onError: (event, reject) => reject(new Error(event.message || 'Unable to start the photo decoder worker.')),
    },
    transfer,
  );
}

function cameraHasDistortion(camera: Camera): boolean {
  const model = getCameraModelDescriptor(camera.modelId);
  if (!model || model.projectionClass !== 'perspective-radial') return false;
  const i = getCameraIntrinsics(camera);
  return Boolean(i.k1 || i.k2 || i.k3 || i.k4 || i.k5 || i.k6 || i.p1 || i.p2);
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
    const maxPixels = Math.floor(trainingPhotoBytes() / (4 * images.length));
    // Imported archives and videos may share a reader, even on local scenes.
    const media = loadedFiles?.cameraImport ?? loadedFiles?.nativeMedia;
    const sourceKind = media?.source.kind ?? dataset.getSourceType();
    const local = !loadedFiles?.videoFrames && (sourceKind === 'local' || (sourceKind === null && Boolean(sceneVfs)));
    const concurrency = local
      ? await awaitWithAbort(localPhotoWorkers(images, scene.cameras, maxPixels, maxImageSize), signal)
      : Math.min(4, images.length);
    checkScene();
    const plan = deviceReady && concurrency > 1 ? planStereoOverlap(images, seeds) : undefined;
    const order = plan && photoOrder(images.length, plan.indices);
    const views = new Array<TrainingView>(images.length);
    const workers: (Worker | undefined)[] = [];
    const photoPlans = new Map<string, PhotoPlan>();
    const stage = images.length === scene.images.size ? 'Preparing photos' : `Preparing ${images.length} of ${scene.images.size} photos`;
    const progress = (completed: number) => report({ stage, completed, total: images.length, splats: seeds.length / 6 });
    async function preparePhoto(index: number, slot: number) {
      checkScene();
      const { name, cameraId, qvec, tvec } = images[index];
      const camera = scene.cameras.get(cameraId);
      if (!camera) throw new Error(`Registered photo “${name}” refers to missing camera ${cameraId}. Check the reconstruction.`);
      if (camera.width > 0 && camera.height > 0 && hasPrewarmedPhoto(mediaLayer, name)) {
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
            if (cameraHasDistortion(camera)) {
              const worker = workers[slot] ??= new Worker(new URL('./trainingPhoto.worker.ts', import.meta.url),
                { type: 'module', name: 'training-photos' });
              const rectifySignal = anySignal([signal, timeoutSignal(90_000)]);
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
            }
            const planKey = `${cameraId}:${prewarmed.width}x${prewarmed.height}`;
            let photoPlan = photoPlans.get(planKey);
            if (!photoPlan) {
              photoPlan = planPhoto(camera, { width: prewarmed.width, height: prewarmed.height }, maxPixels, maxImageSize);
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
          // Fall through to full worker decode when header dimensions or plan differ.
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
        const worker = workers[slot] ??= new Worker(new URL('./trainingPhoto.worker.ts', import.meta.url),
          { type: 'module', name: 'training-photos' });
        return await decodePhoto(worker, { file, camera, qvec, tvec, maxPixels, maxImageSize }, readSignal);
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
        augmented = await awaitWithAbort(augmentSeeds(device, data, signal), signal);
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
