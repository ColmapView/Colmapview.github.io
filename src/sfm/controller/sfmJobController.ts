import type { DatasetManager } from '../../dataset';
import { requestCameraDatasetSelection, type CameraDatasetCandidate } from '../../dataset/importers/selection';
import type { KeystoneOptions } from '../keystone';
import {
  mapKeystoneCamera,
  mapKeystonePoints,
  mapKeystoneProgress,
} from './commitAdapter';
import { COLMAP_PIXEL_CENTER_SHIFT } from '../../utils/cameraUndistortion';
import { clearSfmPreview, convertLiveSnapshotToPreview, setSfmPreview, type SfmCameraDims } from '../previewChannel';
import { trainingPhotoBytes } from '../../splat/training/photoBudget';
import { MAX_RASTER_PIXELS } from '../../splat/training/constants';
import { DEFAULT_TRAINING_SETTINGS } from '../../splat/training/settings';
import { computeTrainingTargetSize } from '../../splat/training/trainingCamera';
import type { SfmPrewarmPhotoDims } from '../reconstruct';
import { DEFAULT_SFM_SETTINGS, computeDetectFingerprint } from '../settings';
import type {
  SfmBakedCopyInfo,
  SfmCommitResult,
  SfmLensModel,
  SfmPreparedPhotoRef,
  SfmProgress,
  SfmSecondaryModelPayload,
  SfmSettings,
} from '../types';
import { CameraModelId, type LoadedFiles, type Reconstruction } from '../../types/colmap';
import type { MediaLayer, SfmSessionLayer } from '../../store/core/sceneLayers';
import { getActiveMediaEntries } from '../../store/core/sceneLayers';
import type { SceneVfs, VfsPath } from '../../vfs/types';
import {
  acquireGpuJob,
  getActiveGpuJob,
  releaseGpuJob,
  type GpuJobToken,
} from '../../utils/gpuJobLock';
import {
  createStageTimer,
  formatDurationMs,
  type JobTimingSummary,
} from '../../utils/formatDuration';

export type SfmJobOperation = 'sfm' | 'extend' | 'refine' | 'pipeline';

export interface SfmLastTiming extends JobTimingSummary {
  readonly operation: 'sfm' | 'extend' | 'refine';
}

export type SfmJob =
  | {
      readonly status: 'running';
      readonly mode: 'fresh' | 'extend';
      readonly progress: SfmProgress;
      readonly startedAt?: number;
    }
  | { readonly status: 'failed'; readonly message: string; readonly operation?: SfmJobOperation };

function mapSfmStageLabel(stage: SfmProgress['stage']): string {
  switch (stage) {
    case 'normalizing':
    case 'detecting':
      return 'Detect';
    case 'selecting-pairs':
    case 'matching':
      return 'Match';
    case 'reconstructing':
    case 'optimizing':
      return 'Solve';
    case 'finalizing':
      return 'Commit';
  }
}

export interface SavedSecondaryModelState {
  readonly payloads: readonly SfmSecondaryModelPayload[];
  readonly preparedPhotos: readonly SfmPreparedPhotoRef[];
  readonly rawKeypointsByUuid: ReadonlyMap<string, Float32Array>;
  readonly lensModel: SfmLensModel;
  readonly primaryCommit: SfmCommitResult;
  readonly sessionLayer: SfmSessionLayer;
}

export interface SfmJobCommitRequest {
  readonly commit: SfmCommitResult;
  readonly sessionLayer: SfmSessionLayer;
  readonly bakedCopies?: readonly SfmBakedCopyInfo[];
  readonly isExtend: boolean;
  readonly registeredInputPaths?: ReadonlySet<VfsPath>;
  readonly signal: AbortSignal;
}

export interface SfmJobStateSnapshot {
  readonly reconstruction: Reconstruction | null;
  readonly wasmReconstruction: unknown;
  readonly loadedFiles: LoadedFiles | null;
  readonly mediaLayer: MediaLayer | null;
  readonly sfmSessionLayer: SfmSessionLayer | null;
  readonly sceneVfs: SceneVfs | null;
}

export interface SfmJobControllerHost {
  getState: () => SfmJobStateSnapshot;
  isSceneReplacementPending: () => boolean;
  ensureSceneVfs: (signal: AbortSignal) => Promise<SceneVfs | null>;
  commitParsedColmap: (request: SfmJobCommitRequest) => Promise<boolean>;
  addNotification: (type: 'info' | 'warning', message: string, duration?: number) => string;
  removeNotification: (id: string) => void;
  setJob: (job: SfmJob | null) => void;
  onTimingComplete?: (timing: SfmLastTiming | null) => void;
}

export interface SfmRunOptions {
  readonly chainTraining?: boolean;
  readonly maxTrainingImageSize?: number;
}

function defaultPrewarmPlanner(
  photoDims: SfmPrewarmPhotoDims,
): { targetWidth: number; targetHeight: number } | null {
  const viewCount = Math.min(512, Math.max(1, photoDims.totalPhotos));
  const maxPixels = Math.min(MAX_RASTER_PIXELS, Math.floor(trainingPhotoBytes() / (4 * viewCount)));
  if (maxPixels < 4) return null;
  const target = computeTrainingTargetSize(
    { width: photoDims.width, height: photoDims.height },
    maxPixels,
    photoDims.maxImageSize ?? DEFAULT_TRAINING_SETTINGS.maxImageSize,
  );
  return { targetWidth: target.width, targetHeight: target.height };
}

function deriveLensModelFromCameras(
  cameras: ReadonlyMap<number, { readonly modelId: CameraModelId }>,
): SfmLensModel {
  let hasFullOpenCv = false;
  let hasOpenCv = false;
  let hasRadial2 = false;
  let hasRadial = false;
  let hasPinhole = false;
  for (const cam of cameras.values()) {
    switch (cam.modelId) {
      case CameraModelId.FULL_OPENCV:
        hasFullOpenCv = true;
        break;
      case CameraModelId.OPENCV:
        hasOpenCv = true;
        break;
      case CameraModelId.RADIAL:
        hasRadial2 = true;
        break;
      case CameraModelId.SIMPLE_RADIAL:
        hasRadial = true;
        break;
      case CameraModelId.SIMPLE_PINHOLE:
      case CameraModelId.PINHOLE:
        hasPinhole = true;
        break;
    }
  }
  if (hasFullOpenCv) return 'full_opencv';
  if (hasOpenCv) return 'opencv';
  if (hasRadial2) return 'radial2';
  if (hasRadial) return 'radial';
  if (hasPinhole) return 'pinhole';
  return DEFAULT_SFM_SETTINGS.lensModel;
}

export class SfmJobController {
  private active: AbortController | null = null;
  private gpuToken: GpuJobToken | null = null;
  private pendingCleanup: Promise<void> | null = null;
  private noticeId: string | undefined = undefined;
  private secondary: SavedSecondaryModelState | null = null;
  private readonly host: SfmJobControllerHost;

  constructor(host: SfmJobControllerHost) {
    this.host = host;
  }

  private markCleanupStarted(): () => void {
    let resolveFn!: () => void;
    const promise = new Promise<void>((resolve) => {
      resolveFn = resolve;
    });
    this.pendingCleanup = promise;
    return () => {
      if (this.pendingCleanup === promise) {
        this.pendingCleanup = null;
      }
      resolveFn();
    };
  }

  private async awaitPendingCleanup(): Promise<void> {
    while (this.pendingCleanup) {
      await this.pendingCleanup;
    }
  }

  clearNotice(): void {
    if (!this.noticeId) return;
    this.host.removeNotification(this.noticeId);
    this.noticeId = undefined;
  }

  cancel(): void {
    this.active?.abort();
    this.active = null;
    this.clearNotice();
    this.host.setJob(null);
  }

  resetForSceneChange(): void {
    this.secondary = null;
    this.host.onTimingComplete?.(null);
    if (this.active) {
      this.cancel();
      return;
    }
    this.clearNotice();
    this.host.setJob(null);
  }

  cancelActiveIfRunning(): void {
    if (this.active) {
      this.cancel();
    }
  }

  dispose(): void {
    this.active?.abort();
    this.active = null;
    if (this.gpuToken) {
      releaseGpuJob(this.gpuToken);
      this.gpuToken = null;
    }
    this.clearNotice();
  }

  async run(params: {
    available: boolean;
    loading: boolean;
    activePhotoCount: number;
    dataset: DatasetManager;
    settings: SfmSettings;
    mode: 'fresh' | 'extend';
    options?: SfmRunOptions;
  }): Promise<boolean> {
    const { available, loading, activePhotoCount, dataset, settings, mode, options } = params;
    if (!available || loading || this.active || this.host.isSceneReplacementPending()) return false;
    const currentMediaLayer = this.host.getState().mediaLayer;
    if (!currentMediaLayer) return false;

    if (this.pendingCleanup) {
      await this.awaitPendingCleanup();
      if (this.active || this.host.isSceneReplacementPending()) return false;
    }

    const operation: SfmJobOperation = options?.chainTraining
      ? 'pipeline'
      : mode === 'extend'
        ? 'extend'
        : 'sfm';

    const gpuToken = acquireGpuJob('sfm');
    if (!gpuToken) {
      const blocker = getActiveGpuJob();
      const message = blocker === 'training'
        ? '3DGS training is currently using the GPU. Wait for it to finish or cancel it before running SfM.'
        : 'Another GPU job is already running. Wait for it to finish or cancel it before running SfM.';
      this.host.addNotification('warning', message, 6000);
      this.host.setJob({ status: 'failed', message, operation });
      return false;
    }

    const currentSession = this.host.getState().sfmSessionLayer;
    const effectiveMode: 'fresh' | 'extend' = mode === 'extend' && currentSession ? 'extend' : 'fresh';

    const controller = new AbortController();
    const { signal } = controller;
    this.active = controller;
    this.gpuToken = gpuToken;
    const doneCleanup = this.markCleanupStarted();
    this.clearNotice();

    const startedAt = performance.now();
    const timer = createStageTimer();
    timer.enter('Detect');

    this.host.setJob({
      status: 'running',
      mode: effectiveMode,
      startedAt,
      progress: {
        stage: 'normalizing',
        label: 'Preparing SfM…',
        completed: 0,
        total: activePhotoCount,
      },
    });

    let succeeded = false;
    const prewarmState: { mod: typeof import('../../splat/training/photoPrewarm') | null } = { mod: null };
    try {
      const { runSfmReconstruction, extendSfmReconstruction } = await import('../reconstruct');
      if (signal.aborted) return false;

      const vfs = await this.host.ensureSceneVfs(signal);
      if (!vfs || signal.aborted) return false;
      const overlay = await vfs.ensureWritableOverlay(signal);
      if (signal.aborted) return false;

      const latestState = this.host.getState();
      const latestMediaLayer = latestState.mediaLayer;
      if (!latestMediaLayer) return false;
      const inputPaths = new Set(getActiveMediaEntries(latestMediaLayer).map((entry) => entry.path));
      const latestSession = latestState.sfmSessionLayer;
      const shouldExtend = effectiveMode === 'extend' && latestSession !== null;

      const hasWebGpu = typeof navigator !== 'undefined' && 'gpu' in navigator && navigator.gpu != null;
      const shouldPrewarm = Boolean(options?.chainTraining || (!shouldExtend && hasWebGpu));
      let prewarmMod: typeof import('../../splat/training/photoPrewarm') | null = null;
      if (shouldPrewarm) {
        try {
          prewarmMod = await import('../../splat/training/photoPrewarm');
          if (!signal.aborted) {
            prewarmState.mod = prewarmMod;
            prewarmMod.initTrainingPhotoPrewarmSession(latestMediaLayer);
          }
        } catch {
          // Best-effort pre-warm; training prepares photos normally on fallback.
        }
      }

      const opts = {
        mediaLayer: latestMediaLayer,
        dataset,
        overlay,
        settings,
        opfsDirectoryName: overlay.opfsDirectoryName,
        signal,
        prewarmPlanner: defaultPrewarmPlanner,
        ...(prewarmMod
          ? {
              prewarmTraining: {
                maxImageSize: options?.maxTrainingImageSize ?? DEFAULT_TRAINING_SETTINGS.maxImageSize,
                hasBudget: (bytes: number) =>
                  prewarmMod!.getTrainingPhotoPrewarmRemainingBytes(latestMediaLayer) >= bytes,
                reserveBudget: (bytes: number) =>
                  prewarmMod!.reserveTrainingPhotoPrewarmBytes(latestMediaLayer, bytes),
                releaseBudget: (bytes: number) =>
                  prewarmMod!.releaseTrainingPhotoPrewarmBytes(latestMediaLayer, bytes),
                onDecoded: (
                  registeredName: string,
                  entry: {
                    width: number;
                    height: number;
                    sourceWidth: number;
                    sourceHeight: number;
                    rgba: Uint8Array<ArrayBuffer>;
                  },
                ) => {
                  prewarmMod!.putPrewarmedPhoto(latestMediaLayer, registeredName, entry);
                },
              },
            }
          : {}),
        onProgress: (progress: SfmProgress) => {
          if (!signal.aborted) {
            timer.enter(mapSfmStageLabel(progress.stage));
            this.host.setJob({ status: 'running', mode: effectiveMode, progress, startedAt });
          }
        },
      };

      const result = shouldExtend && latestSession
        ? await extendSfmReconstruction({ ...opts, baseSession: latestSession })
        : await runSfmReconstruction(opts);

      if (signal.aborted) return false;

      const prevState = this.host.getState();
      const hadSplatBefore = Boolean(prevState.loadedFiles?.splatFile);

      timer.enter('Commit');
      const committed = await this.host.commitParsedColmap({
        commit: result.commit,
        sessionLayer: {
          ...result.sessionLayer,
          activeComponentIndex: 1,
          activeOutputPrefix: 'sfm/sparse' as VfsPath,
        },
        bakedCopies: result.bakedCopies,
        isExtend: shouldExtend,
        registeredInputPaths: inputPaths,
        signal,
      });
      if (!committed || signal.aborted) return false;
      const committedMediaLayer = this.host.getState().mediaLayer;
      prewarmState.mod?.rebindTrainingPhotoPrewarmSceneKey(latestMediaLayer, committedMediaLayer);
      // Defer background photo prewarm until mediaLayer contains baked upright paths/names.
      if (options?.chainTraining && committedMediaLayer) {
        const startWith = (mod: typeof import('../../splat/training/photoPrewarm')) => {
          prewarmState.mod = mod;
          if (signal.aborted) {
            mod.clearTrainingPhotoPrewarm();
            return;
          }
          mod.startTrainingPhotoPrewarm({
            sceneKey: committedMediaLayer,
            photos: getActiveMediaEntries(committedMediaLayer),
            dataset,
            overlay: this.host.getState().sceneVfs?.overlay ?? null,
            maxImageSize: options?.maxTrainingImageSize,
            preserveExisting: true,
            signal,
          });
        };
        if (prewarmMod) {
          startWith(prewarmMod);
        } else {
          void import('../../splat/training/photoPrewarm')
            .then(startWith)
            .catch(() => {
              // Best-effort pre-warm; training prepares photos normally on fallback.
            });
        }
      }

      this.secondary = result.secondaryModelPayloads.length > 0
        ? {
            payloads: result.secondaryModelPayloads,
            preparedPhotos: result.preparedPhotos,
            rawKeypointsByUuid: result.rawKeypointsByUuid,
            lensModel: settings.lensModel,
            primaryCommit: result.commit,
            sessionLayer: result.sessionLayer,
          }
        : null;

      const timing = timer.finish();
      this.host.onTimingComplete?.({ ...timing, operation: shouldExtend ? 'extend' : 'sfm' });
      this.host.setJob(null);

      const latestPhotoCount = getActiveMediaEntries(this.host.getState().mediaLayer).length;
      this.noticeId = this.host.addNotification(
        'info',
        `SfM complete · ${result.commit.cameraCount}/${latestPhotoCount} cameras · ${result.commit.pointCount.toLocaleString()} points · ${formatDurationMs(timing.totalMs)}`,
      );
      if (result.secondaryModels.length > 0) {
        this.host.addNotification(
          'info',
          `${result.secondaryModels.length} additional disconnected component(s) found. Switch components in the SfM panel.`,
        );
      }
      if (!shouldExtend && hadSplatBefore) {
        this.host.addNotification(
          'warning',
          'Previous splat was cleared because re-running SfM changed the scene coordinate frame.',
        );
      }
      succeeded = true;
    } catch (error) {
      if (!signal.aborted) {
        const message = error instanceof Error ? error.message : String(error);
        this.clearNotice();
        this.host.addNotification('warning', `SfM failed: ${message}`, 7000);
        this.host.setJob({
          status: 'failed',
          message,
          operation,
        });
      }
    } finally {
      // Clear any pre-warmed RGBA frames even if Stage 2–4 failed before commit.
      if (!succeeded && prewarmState.mod) {
        prewarmState.mod.clearTrainingPhotoPrewarm();
      }
      if (this.active === controller) {
        this.active = null;
      }
      if (this.gpuToken === gpuToken) {
        this.gpuToken = null;
      }
      releaseGpuJob(gpuToken);
      doneCleanup();
    }
    return succeeded;
  }

  async runKeystone(params: {
    hasSparseModel: boolean;
    loading: boolean;
    options?: KeystoneOptions;
  }): Promise<boolean> {
    const { hasSparseModel, loading, options } = params;
    if (!hasSparseModel || loading || this.active || this.host.isSceneReplacementPending()) return false;
    const state = this.host.getState();
    const currentRec = state.reconstruction;
    const currentMediaLayer = state.mediaLayer;
    if (!currentRec || !currentMediaLayer) return false;

    if (this.pendingCleanup) {
      await this.awaitPendingCleanup();
      if (this.active || this.host.isSceneReplacementPending()) return false;
    }

    const gpuToken = acquireGpuJob('keystone');
    if (!gpuToken) {
      const blocker = getActiveGpuJob();
      const message = blocker === 'training'
        ? '3DGS training is currently using the GPU. Wait for it to finish or cancel it before running Keystone refinement.'
        : 'Another GPU job is already running. Wait for it to finish or cancel it before running Keystone refinement.';
      this.host.addNotification('warning', message, 6000);
      this.host.setJob({ status: 'failed', message, operation: 'refine' });
      return false;
    }

    const controller = new AbortController();
    const { signal } = controller;
    this.active = controller;
    this.gpuToken = gpuToken;
    const doneCleanup = this.markCleanupStarted();
    this.clearNotice();

    const startedAt = performance.now();
    const timer = createStageTimer();
    timer.enter('Hydrate');

    this.host.setJob({
      status: 'running',
      mode: 'fresh',
      startedAt,
      progress: {
        stage: 'detecting',
        label: 'Keystone: preparing refinement…',
        completed: 0,
        total: 100,
      },
    });

    let succeeded = false;
    try {
      const { hydrateKeystoneDataset, runKeystoneRefinement } = await import('../keystone');
      const { buildColmapFromWebSfm } = await import('../commit');
      if (signal.aborted) return false;

      const vfs = await this.host.ensureSceneVfs(signal);
      if (!vfs || signal.aborted) return false;
      const overlay = await vfs.ensureWritableOverlay(signal);
      if (signal.aborted) return false;

      const entries = getActiveMediaEntries(currentMediaLayer);
      const dimsByUuid = new Map<string, SfmCameraDims>();
      const inputImages: Array<{ uuid: string; name: string; width: number; height: number }> = [];
      for (const entry of entries) {
        if (signal.aborted) return false;
        const uuid = currentMediaLayer && state.sfmSessionLayer?.pathToUuid.get(entry.path)
          ? state.sfmSessionLayer.pathToUuid.get(entry.path)!
          : entry.registeredName;
        if (entry.width && entry.height) {
          dimsByUuid.set(uuid, { width: entry.width, height: entry.height });
        }
        inputImages.push({
          uuid,
          name: entry.registeredName,
          width: entry.width ?? 0,
          height: entry.height ?? 0,
        });
      }
      if (signal.aborted) return false;

      const wasmCandidate = state.wasmReconstruction as {
        buildPoints3DMap?: () => Map<bigint, import('../../types/colmap').Point3D>;
        getImagePoints2DArray?: (imageId: number) => import('../../types/colmap').Point2D[];
        observations?: (
          imageIds: number[],
          signal?: AbortSignal,
        ) => Promise<Map<number, import('../../types/colmap').Point2D[]>>;
        readonly precisePositions?: Float64Array;
        getPositions?: () => Float32Array | null;
        getColors?: () => Float32Array | null;
        getErrors?: () => Float32Array | null;
        getPoint3DIds?: () => BigUint64Array | null;
      } | null;
      const hydratedDataset = await hydrateKeystoneDataset({
        reconstruction: currentRec,
        wasmReconstruction:
          wasmCandidate &&
          (typeof wasmCandidate.buildPoints3DMap === 'function' ||
            typeof wasmCandidate.getImagePoints2DArray === 'function' ||
            typeof wasmCandidate.observations === 'function')
            ? wasmCandidate
            : null,
        loadedFiles: state.loadedFiles,
        overlay,
        sfmSessionLayer: state.sfmSessionLayer,
        signal,
      });
      if (signal.aborted) return false;

      // Prefer authoritative camera dimensions from the hydrated reconstruction over potentially stale mediaLayer metadata.
      const hydratedDimsByName = new Map<string, SfmCameraDims>();
      for (const img of hydratedDataset.images.values()) {
        const cam = hydratedDataset.cameras.get(img.cameraId);
        if (cam && cam.width > 0 && cam.height > 0) {
          const d: SfmCameraDims = { width: cam.width, height: cam.height };
          hydratedDimsByName.set(img.name, d);
          if (!dimsByUuid.has(img.name)) {
            dimsByUuid.set(img.name, d);
          }
        }
      }
      for (let i = 0; i < inputImages.length; i++) {
        const entry = entries[i];
        const hydratedDims =
          hydratedDimsByName.get(entry.registeredName) ??
          (entry.effectiveName ? hydratedDimsByName.get(entry.effectiveName) : undefined);
        if (hydratedDims) {
          const imgInput = inputImages[i];
          dimsByUuid.set(imgInput.uuid, hydratedDims);
          inputImages[i] = { ...imgInput, width: hydratedDims.width, height: hydratedDims.height };
        }
      }

      timer.enter('Refine');
      const keystoneResult = await runKeystoneRefinement({
        dataset: hydratedDataset,
        sceneId: overlay.opfsDirectoryName ?? 'keystone',
        images: inputImages,
        options,
        signal,
        onProgress: (p) => {
          if (!signal.aborted) {
            this.host.setJob({ status: 'running', mode: 'fresh', progress: mapKeystoneProgress(p), startedAt });
          }
        },
        onLiveSnapshot: (snap) => {
          if (!signal.aborted) {
            setSfmPreview(convertLiveSnapshotToPreview(snap, signal, dimsByUuid));
          }
        },
      });
      if (signal.aborted || keystoneResult.status === 'aborted') return false;

      if (keystoneResult.status === 'rollback') {
        this.host.setJob(null);
        const reason = keystoneResult.report.rollbackReason;
        this.noticeId = this.host.addNotification(
          'info',
          reason
            ? `Keystone refinement rolled back (${reason}).`
            : 'Keystone refinement rolled back (no improvement over initial poses).',
        );
        return false;
      }

      const solvedCameras = keystoneResult.cameras.map((cam) => mapKeystoneCamera(cam, dimsByUuid));
      const solvedPoints = mapKeystonePoints(keystoneResult.points, solvedCameras);
      const currentSession = this.host.getState().sfmSessionLayer;
      const lensModel = currentSession?.settings.lensModel ?? deriveLensModelFromCameras(hydratedDataset.cameras);
      const outputPrefix = (currentSession?.activeOutputPrefix ?? 'sfm/sparse') as VfsPath;
      const photos: SfmPreparedPhotoRef[] = entries.map((entry) => ({
        uuid: currentSession?.pathToUuid.get(entry.path) ?? entry.registeredName,
        path: entry.path,
        registeredName: entry.registeredName,
      }));
      const uuidByName = new Map<string, string>();
      for (let i = 0; i < photos.length; i++) {
        const p = photos[i];
        uuidByName.set(p.registeredName, p.uuid);
        const effName = entries[i]?.effectiveName;
        if (effName) uuidByName.set(effName, p.uuid);
      }

      // Preserve full keypoint lists (including unmatched keypoints) so images.bin
      // indices stay aligned with any OPFS-cached matches on subsequent Keystone runs.
      const rawKeypointsByUuid = new Map<string, Float32Array>();
      for (const img of hydratedDataset.images.values()) {
        if (img.points2D.length === 0) continue;
        const uuid = uuidByName.get(img.name) ?? img.name;
        const packed = new Float32Array(img.points2D.length * 5);
        for (let k = 0; k < img.points2D.length; k++) {
          packed[k * 5] = img.points2D[k].xy[0] - COLMAP_PIXEL_CENTER_SHIFT;
          packed[k * 5 + 1] = img.points2D[k].xy[1] - COLMAP_PIXEL_CENTER_SHIFT;
        }
        rawKeypointsByUuid.set(uuid, packed);
      }

      timer.enter('Commit');
      const commit = await buildColmapFromWebSfm({
        solvedCameras,
        solvedPoints,
        photos,
        rawKeypointsByUuid,
        viewsAlreadyDistorted: true,
        lensModel,
        overlay,
        outputPrefix,
        signal,
      });
      if (signal.aborted) return false;

      const nextSession: SfmSessionLayer = currentSession
        ? {
            ...currentSession,
            activeOutputPrefix: outputPrefix,
            extendable: false,
            nonExtendableReason: 'Model refined with Keystone; re-run SfM from scratch to extend.',
          }
        : {
            opfsDirectoryName: overlay.opfsDirectoryName ?? '',
            detectSettingsFingerprint: computeDetectFingerprint(DEFAULT_SFM_SETTINGS),
            settings: DEFAULT_SFM_SETTINGS,
            uuidToPath: new Map(photos.map((p) => [p.uuid, p.path])),
            pathToUuid: new Map(photos.map((p) => [p.path, p.uuid])),
            baseSnapshot: null,
            secondaryModels: [],
            activeComponentIndex: 1,
            activeOutputPrefix: outputPrefix,
            extendable: false,
            nonExtendableReason: 'Model refined with Keystone; re-run SfM from scratch to extend.',
          };

      const committed = await this.host.commitParsedColmap({
        commit,
        sessionLayer: nextSession,
        isExtend: false,
        registeredInputPaths: new Set(entries.map((e) => e.path)),
        signal,
      });
      if (!committed || signal.aborted) return false;
      void import('../../splat/training/photoPrewarm')
        .then((mod) => mod.rebindTrainingPhotoPrewarmSceneKey(currentMediaLayer, this.host.getState().mediaLayer))
        .catch(() => {});

      const timing = timer.finish();
      this.host.onTimingComplete?.({ ...timing, operation: 'refine' });
      this.host.setJob(null);
      const { report } = keystoneResult;
      this.noticeId = this.host.addNotification(
        'info',
        `Keystone refined ${report.finalRegistered} cameras · ${report.finalPoints.toLocaleString()} points (${report.meanReprojErrorPx.toFixed(2)}px mean reproj) · ${formatDurationMs(timing.totalMs)}`,
      );
      succeeded = true;
    } catch (error) {
      if (!signal.aborted) {
        const message = error instanceof Error ? error.message : String(error);
        this.clearNotice();
        this.host.addNotification('warning', `Keystone failed: ${message}`, 7000);
        this.host.setJob({
          status: 'failed',
          message,
          operation: 'refine',
        });
      }
    } finally {
      clearSfmPreview();
      if (this.active === controller) {
        this.active = null;
      }
      if (this.gpuToken === gpuToken) {
        this.gpuToken = null;
      }
      releaseGpuJob(gpuToken);
      doneCleanup();
    }
    return succeeded;
  }

  async switchSecondaryModel(loading: boolean): Promise<void> {
    const saved = this.secondary;
    if (!saved || saved.payloads.length === 0) return;
    if (loading || this.active || this.host.isSceneReplacementPending()) return;

    const candidates: CameraDatasetCandidate[] = [
      {
        path: 'sfm/component-1',
        sceneRoot: 'sfm/component-1',
        label: `Component 1 (primary) · ${saved.primaryCommit.cameraCount} cameras · ${saved.primaryCommit.pointCount.toLocaleString()} points`,
        component: 1,
      },
      ...saved.payloads.map((payload, idx): CameraDatasetCandidate => ({
        path: `sfm/component-${idx + 2}`,
        sceneRoot: `sfm/component-${idx + 2}`,
        label: `Component ${idx + 2} · ${payload.summary.cameraCount} cameras · ${payload.summary.pointCount.toLocaleString()} points`,
        component: idx + 2,
      })),
    ];

    const controller = new AbortController();
    const { signal } = controller;
    this.active = controller;
    let gpuToken: GpuJobToken | null = null;

    try {
      const selected = await requestCameraDatasetSelection(candidates, signal);
      if (!selected || signal.aborted) return;

      gpuToken = acquireGpuJob('sfm');
      if (!gpuToken) {
        const blocker = getActiveGpuJob();
        const message = blocker === 'training'
          ? '3DGS training is currently using the GPU. Wait for it to finish or cancel it before switching SfM components.'
          : 'Another GPU job is already running. Wait for it to finish or cancel it before switching SfM components.';
        this.host.addNotification('warning', message, 6000);
        return;
      }
      this.gpuToken = gpuToken;

      const componentNumber = selected.component ?? 1;
      let commit: SfmCommitResult;
      let nextSession: SfmSessionLayer;

      if (componentNumber === 1) {
        commit = saved.primaryCommit;
        nextSession = {
          ...saved.sessionLayer,
          activeComponentIndex: 1,
          activeOutputPrefix: 'sfm/sparse' as VfsPath,
        };
      } else {
        const payload = saved.payloads[componentNumber - 2];
        if (!payload) return;

        const vfs = await this.host.ensureSceneVfs(signal);
        if (!vfs || signal.aborted) return;
        const overlay = await vfs.ensureWritableOverlay(signal);
        if (signal.aborted) return;

        const outputPrefix = `sfm/component-${componentNumber}` as VfsPath;
        const { commitSecondarySfmModel } = await import('../reconstruct');
        if (signal.aborted) return;

        commit = await commitSecondarySfmModel({
          solvedCameras: payload.solvedCameras,
          solvedPoints: payload.solvedPoints,
          photos: saved.preparedPhotos,
          rawKeypointsByUuid: saved.rawKeypointsByUuid,
          lensModel: saved.lensModel,
          overlay,
          outputPrefix,
          signal,
        });
        if (signal.aborted) return;

        nextSession = {
          ...saved.sessionLayer,
          activeComponentIndex: componentNumber,
          activeOutputPrefix: outputPrefix,
          extendable: false,
          nonExtendableReason: 'Switched to a secondary disconnected component; re-run SfM from scratch to extend.',
        };
      }

      const prevState = this.host.getState();
      const prevMediaLayer = prevState.mediaLayer;
      const hadSplatBefore = Boolean(prevState.loadedFiles?.splatFile);

      const committed = await this.host.commitParsedColmap({
        commit,
        sessionLayer: nextSession,
        isExtend: false,
        signal,
      });
      if (!committed || signal.aborted) return;
      void import('../../splat/training/photoPrewarm')
        .then((mod) => mod.rebindTrainingPhotoPrewarmSceneKey(prevMediaLayer, this.host.getState().mediaLayer))
        .catch(() => {});

      this.clearNotice();
      const latestPhotoCount = getActiveMediaEntries(this.host.getState().mediaLayer).length;
      this.noticeId = this.host.addNotification(
        'info',
        `Switched to Component ${componentNumber} · ${commit.cameraCount}/${latestPhotoCount} cameras · ${commit.pointCount.toLocaleString()} points`,
      );
      if (hadSplatBefore) {
        this.host.addNotification(
          'warning',
          'Previous splat was cleared because switching components changed the scene coordinate frame.',
        );
      }
    } catch (error) {
      if (!signal.aborted) {
        this.clearNotice();
        this.host.setJob({
          status: 'failed',
          message: error instanceof Error ? error.message : String(error),
        });
      }
    } finally {
      if (this.active === controller) {
        this.active = null;
      }
      if (gpuToken) {
        if (this.gpuToken === gpuToken) {
          this.gpuToken = null;
        }
        releaseGpuJob(gpuToken);
      }
    }
  }
}
