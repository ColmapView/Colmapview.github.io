import { useCallback, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { useDataset } from '../../dataset';
import { requestCameraDatasetSelection, type CameraDatasetCandidate } from '../../dataset/importers/selection';
import type { KeystoneOptions, KeystonePackedPoints, KeystoneProgress } from '../../sfm/keystone';
import { clearSfmPreview, convertLiveSnapshotToPreview, setSfmPreview, type SfmCameraDims } from '../../sfm/previewChannel';
import type { SerializedSfmCamera } from '../../sfm/sfm.worker';
import type {
  SfmBakedCopyInfo,
  SfmCommitResult,
  SfmLensModel,
  SfmPreparedPhotoRef,
  SfmProgress,
  SfmSecondaryModelPayload,
  SfmSecondaryModelSummary,
  SfmSettings,
  SfmSolvedCamera,
  SfmSolvedPoint,
  SfmStage,
} from '../../sfm/types';
import { DEFAULT_SFM_SETTINGS, computeDetectFingerprint } from '../../sfm/settings';
import { useNotificationStore, useReconstructionStore, useUIStore } from '../../store';
import { isDatasetSceneReplacementPending } from '../../store/reconstructionStore';
import { getActiveMediaEntries, type PendingVideoEntry, type SfmSessionLayer } from '../../store/sceneLayers';
import { ensureActiveSceneVfs } from '../../dataset/sceneMediaActions';
import { parseColmapFiles } from '../../hooks/fileDropzoneColmapParser';
import { buildColmapReconstruction } from '../../hooks/fileDropzoneReconstruction';
import type { SceneVfs } from '../../vfs/types';
import { onReconstructionLoadStart } from '../../wasm/reconstructionLoadLifecycle';
import {
  acquireGpuJob,
  getActiveGpuJob,
  releaseGpuJob,
  type GpuJobToken,
} from '../../utils/gpuJobLock';

export type SfmJob =
  | { readonly status: 'running'; readonly mode: 'fresh' | 'extend'; readonly progress: SfmProgress }
  | { readonly status: 'failed'; readonly message: string };

interface SavedSecondaryModelState {
  readonly payloads: readonly SfmSecondaryModelPayload[];
  readonly preparedPhotos: readonly SfmPreparedPhotoRef[];
  readonly rawKeypointsByUuid: ReadonlyMap<string, Float32Array>;
  readonly lensModel: SfmLensModel;
  readonly primaryCommit: SfmCommitResult;
  readonly sessionLayer: SfmSessionLayer;
}

const EMPTY_SECONDARY_MODELS: readonly SfmSecondaryModelSummary[] = [];
const EMPTY_PENDING_VIDEOS: readonly PendingVideoEntry[] = [];

function mapKeystonePhase(phase: KeystoneProgress['phase']): SfmStage {
  switch (phase) {
    case 'features':
      return 'detecting';
    case 'matching':
      return 'matching';
    case 'correspondences':
      return 'selecting-pairs';
    case 'triangulation':
    case 'registration':
      return 'reconstructing';
    case 'refinement':
      return 'optimizing';
    case 'finalize':
      return 'finalizing';
  }
}

function mapKeystoneProgress(progress: KeystoneProgress): SfmProgress {
  const clamped = Number.isFinite(progress.progress) ? Math.min(1, Math.max(0, progress.progress)) : 0;
  const label = progress.totalRounds > 1
    ? `Keystone (${progress.round}/${progress.totalRounds}): ${progress.message}`
    : `Keystone: ${progress.message}`;
  return {
    stage: mapKeystonePhase(progress.phase),
    label,
    completed: Math.round(clamped * 100),
    total: 100,
    registeredCameras: progress.registeredCameras,
    sparsePoints: progress.pointCount,
  };
}

function computePointMeanReprojError(
  xyz: readonly [number, number, number],
  views: SfmSolvedPoint['views'],
  camByUuid: ReadonlyMap<string, SfmSolvedCamera>,
): number {
  let sum = 0;
  let count = 0;
  for (let i = 0; i < views.length; i++) {
    const view = views[i];
    if (!Number.isFinite(view.x) || !Number.isFinite(view.y)) continue;
    const cam = camByUuid.get(view.uuid);
    if (!cam) continue;
    const xc = cam.R[0][0] * xyz[0] + cam.R[0][1] * xyz[1] + cam.R[0][2] * xyz[2] + cam.t[0];
    const yc = cam.R[1][0] * xyz[0] + cam.R[1][1] * xyz[1] + cam.R[1][2] * xyz[2] + cam.t[1];
    const zc = cam.R[2][0] * xyz[0] + cam.R[2][1] * xyz[1] + cam.R[2][2] * xyz[2] + cam.t[2];
    if (!(zc > 1e-9)) continue;
    const x = xc / zc;
    const y = yc / zc;
    const d = cam.distortion;
    let xd = x;
    let yd = y;
    if (d) {
      const k1 = d.k1 ?? 0;
      const k2 = d.k2 ?? 0;
      const k3 = d.k3 ?? 0;
      const p1 = d.p1 ?? 0;
      const p2 = d.p2 ?? 0;
      const r2 = x * x + y * y;
      const rad = 1 + r2 * (k1 + r2 * (k2 + r2 * k3));
      const xy = x * y;
      xd = x * rad + 2 * p1 * xy + p2 * (r2 + 2 * x * x);
      yd = y * rad + p1 * (r2 + 2 * y * y) + 2 * p2 * xy;
    }
    const err = Math.hypot(cam.K.fx * xd + cam.K.cx - view.x, cam.K.fy * yd + cam.K.cy - view.y);
    if (Number.isFinite(err)) {
      sum += err;
      count++;
    }
  }
  return count > 0 ? sum / count : 0;
}

function mapKeystonePoints(
  points: KeystonePackedPoints,
  solvedCameras: readonly SfmSolvedCamera[],
): SfmSolvedPoint[] {
  const precomputedErrors = points.errors;
  const camByUuid = precomputedErrors ? null : new Map(solvedCameras.map((c) => [c.uuid, c]));
  const count = points.vcount.length;
  const out: SfmSolvedPoint[] = new Array(count);
  let slot = 0;
  for (let i = 0; i < count; i++) {
    const viewCount = points.vcount[i];
    const views: SfmSolvedPoint['views'][number][] = new Array(viewCount);
    for (let v = 0; v < viewCount; v++) {
      const s = slot++;
      views[v] = {
        uuid: points.viewUuids[points.vcam[s]] ?? '',
        featureIdx: points.vkp[s],
        x: points.vx ? points.vx[s] : Number.NaN,
        y: points.vy ? points.vy[s] : Number.NaN,
      };
    }
    const hasColor = points.col !== null && (!points.colorMask || points.colorMask[i] === 1);
    const rgb: readonly [number, number, number] = hasColor && points.col
      ? [points.col[i * 3], points.col[i * 3 + 1], points.col[i * 3 + 2]]
      : [200, 200, 200];
    const xyz: readonly [number, number, number] = [points.pos[i * 3], points.pos[i * 3 + 1], points.pos[i * 3 + 2]];
    out[i] = {
      xyz,
      rgb,
      error: precomputedErrors
        ? precomputedErrors[i]
        : computePointMeanReprojError(xyz, views, camByUuid!),
      views,
    };
  }
  return out;
}

function mapKeystoneCamera(
  cam: SerializedSfmCamera & { readonly distortion?: SfmSolvedCamera['distortion'] },
  dimsByUuid: ReadonlyMap<string, SfmCameraDims>,
): SfmSolvedCamera {
  const dims = dimsByUuid.get(cam.uuid);
  const width = dims && dims.width > 0 ? dims.width : Math.round(cam.K.cx * 2 + 1);
  const height = dims && dims.height > 0 ? dims.height : Math.round(cam.K.cy * 2 + 1);
  return {
    uuid: cam.uuid,
    width,
    height,
    R: cam.R,
    t: cam.t,
    K: cam.K,
    distortion: cam.distortion ?? null,
  };
}

function isDuplicatePointCountNotice(type: 'info' | 'warning', message: string): boolean {
  return type === 'info' && message.startsWith('Loaded ') && message.endsWith(' points');
}

async function ensureSceneVfs(
  signal: AbortSignal,
  isCommittingRef: RefObject<boolean>,
): Promise<SceneVfs | null> {
  const existing = useReconstructionStore.getState().sceneVfs;
  if (existing) return existing;

  const { vfs, createdVfs } = await ensureActiveSceneVfs(signal);
  if (signal.aborted) {
    if (createdVfs) void vfs.dispose().catch(() => {});
    return null;
  }

  // Re-check in case another load installed a VFS while the overlay initialized.
  const latest = useReconstructionStore.getState().sceneVfs;
  if (latest && latest !== vfs) {
    if (createdVfs) void vfs.dispose().catch(() => {});
    return latest;
  }

  isCommittingRef.current = true;
  try {
    useReconstructionStore.getState().setSceneVfs(vfs);
  } finally {
    isCommittingRef.current = false;
  }
  return vfs;
}

async function commitParsedColmap(params: {
  commit: SfmCommitResult;
  sessionLayer: SfmSessionLayer;
  bakedCopies?: readonly SfmBakedCopyInfo[];
  isExtend: boolean;
  registeredInputPaths?: ReadonlySet<import('../../vfs/types').VfsPath>;
  signal: AbortSignal;
  isCommittingRef: RefObject<boolean>;
}): Promise<boolean> {
  const { commit, sessionLayer, bakedCopies, isExtend, registeredInputPaths, signal, isCommittingRef } = params;
  if (signal.aborted) return false;

  const parseResult = commit.directModel
    ? {
        cameras: commit.directModel.cameras,
        images: commit.directModel.images,
        points3D: commit.directModel.points3D,
        wasmWrapper: null,
        usedWasmPath: false,
      }
    : await parseColmapFiles({
        camerasFile: commit.camerasFile,
        imagesFile: commit.imagesFile,
        points3DFile: commit.points3DFile,
        signal,
        addNotification: (type, message, duration) => {
          if (isDuplicatePointCountNotice(type, message)) return;
          useNotificationStore.getState().addNotification(type, message, duration);
        },
      });
  if (signal.aborted) {
    parseResult.wasmWrapper?.dispose();
    return false;
  }

  let built;
  try {
    built = await buildColmapReconstruction({ parseResult });
  } catch (error) {
    parseResult.wasmWrapper?.dispose();
    throw error;
  }

  if (signal.aborted) {
    parseResult.wasmWrapper?.dispose();
    return false;
  }

  isCommittingRef.current = true;
  try {
    useReconstructionStore.getState().commitSfmScene({
      reconstruction: built.reconstruction,
      wasmReconstruction: parseResult.wasmWrapper,
      commit,
      sessionLayer,
      bakedCopies,
      isExtend,
      registeredInputPaths,
    });
  } finally {
    isCommittingRef.current = false;
  }
  return true;
}

export function useSfmStoreFacade() {
  const mediaLayer = useReconstructionStore((s) => s.mediaLayer);
  const sfmSessionLayer = useReconstructionStore((s) => s.sfmSessionLayer);
  const sparseLayer = useReconstructionStore((s) => s.sparseLayer);
  const reconstruction = useReconstructionStore((s) => s.reconstruction);
  const sceneVfs = useReconstructionStore((s) => s.sceneVfs);
  const loading = useReconstructionStore((s) => s.loading || s.urlLoading || s.urlLoadActive);
  const embedMode = useUIStore((s) => s.embedMode);
  const dataset = useDataset();

  const [job, setJob] = useState<SfmJob | null>(null);
  const activeRef = useRef<AbortController | null>(null);
  const gpuTokenRef = useRef<GpuJobToken | null>(null);
  const noticeRef = useRef<string | undefined>(undefined);
  const isCommittingRef = useRef(false);
  const secondaryRef = useRef<SavedSecondaryModelState | null>(null);

  const activeEntries = useMemo(() => getActiveMediaEntries(mediaLayer), [mediaLayer]);
  const activePhotoCount = activeEntries.length;
  const unregisteredCount = useMemo(
    () => activeEntries.reduce((count, entry) => count + (entry.registrationStatus !== 'registered' ? 1 : 0), 0),
    [activeEntries],
  );
  const available = !embedMode && activePhotoCount >= 2;
  const hasSparseModel = sparseLayer !== null || reconstruction !== null;
  const isImportedSparseModel = sparseLayer?.origin === 'imported' && sfmSessionLayer === null;
  const secondaryModels = sfmSessionLayer?.secondaryModels ?? EMPTY_SECONDARY_MODELS;
  const pendingVideos = mediaLayer?.pendingVideos ?? EMPTY_PENDING_VIDEOS;

  const clearNotice = useCallback(() => {
    if (!noticeRef.current) return;
    useNotificationStore.getState().removeNotification(noticeRef.current);
    noticeRef.current = undefined;
  }, []);

  const cancel = useCallback(() => {
    activeRef.current?.abort();
    activeRef.current = null;
    clearNotice();
    setJob(null);
  }, [clearNotice]);

  useLayoutEffect(() => {
    const resetForSceneChange = () => {
      if (isCommittingRef.current) return;
      secondaryRef.current = null;
      if (activeRef.current) {
        cancel();
        return;
      }
      clearNotice();
      setJob((prev) => (prev === null ? prev : null));
    };
    const stopWatchingLoads = onReconstructionLoadStart(resetForSceneChange);
    const unsubscribe = useReconstructionStore.subscribe((state, previous) => {
      if (isCommittingRef.current) return;
      if (state.sceneGeneration !== previous.sceneGeneration || (previous.sceneVfs !== null && state.sceneVfs !== previous.sceneVfs)) {
        resetForSceneChange();
      } else if (state.urlLoadActive && !previous.urlLoadActive && activeRef.current) {
        cancel();
      } else if (state.reconstruction !== previous.reconstruction) {
        // Preserve secondaryRef across in-place edits (transform/delete/convert)
        // when the scene still belongs to the same SfM session.
        if (state.sfmSessionLayer === null && previous.sfmSessionLayer !== null) {
          resetForSceneChange();
        }
      }
    });
    return () => {
      stopWatchingLoads();
      unsubscribe();
      activeRef.current?.abort();
      activeRef.current = null;
      if (gpuTokenRef.current) {
        releaseGpuJob(gpuTokenRef.current);
        gpuTokenRef.current = null;
      }
      clearNotice();
    };
  }, [cancel, clearNotice]);

  const run = useCallback(async (
    settings: SfmSettings,
    mode: 'fresh' | 'extend',
    options?: { chainTraining?: boolean; maxTrainingImageSize?: number },
  ): Promise<boolean> => {
    if (!available || loading || activeRef.current || isDatasetSceneReplacementPending()) return false;
    const currentMediaLayer = useReconstructionStore.getState().mediaLayer;
    if (!currentMediaLayer) return false;

    const gpuToken = acquireGpuJob('sfm');
    if (!gpuToken) {
      const blocker = getActiveGpuJob();
      const message = blocker === 'training'
        ? '3DGS training is currently using the GPU. Wait for it to finish or cancel it before running SfM.'
        : 'Another GPU job is already running. Wait for it to finish or cancel it before running SfM.';
      useNotificationStore.getState().addNotification('warning', message, 6000);
      setJob({ status: 'failed', message });
      return false;
    }

    const currentSession = useReconstructionStore.getState().sfmSessionLayer;
    const effectiveMode: 'fresh' | 'extend' = mode === 'extend' && currentSession ? 'extend' : 'fresh';

    const controller = new AbortController();
    const { signal } = controller;
    activeRef.current = controller;
    gpuTokenRef.current = gpuToken;
    clearNotice();

    setJob({
      status: 'running',
      mode: effectiveMode,
      progress: {
        stage: 'normalizing',
        label: 'Preparing SfM…',
        completed: 0,
        total: activePhotoCount,
      },
    });

    let succeeded = false;
    let finished = false;
    let prewarmStarted = false;
    const prewarmState: { mod: typeof import('../../splat/training/photoPrewarm') | null } = { mod: null };
    try {
      const { runSfmReconstruction, extendSfmReconstruction } = await import('../../sfm/reconstruct');
      if (signal.aborted) return false;

      const vfs = await ensureSceneVfs(signal, isCommittingRef);
      if (!vfs || signal.aborted) return false;

      const latestMediaLayer = useReconstructionStore.getState().mediaLayer;
      if (!latestMediaLayer) return false;
      const inputPaths = new Set(getActiveMediaEntries(latestMediaLayer).map((entry) => entry.path));
      const latestSession = useReconstructionStore.getState().sfmSessionLayer;
      const shouldExtend = effectiveMode === 'extend' && latestSession !== null;

      let prewarmMod: typeof import('../../splat/training/photoPrewarm') | null = null;
      if (options?.chainTraining) {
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
        overlay: vfs.overlay,
        settings,
        opfsDirectoryName: vfs.overlay.opfsDirectoryName,
        signal,
        ...(prewarmMod
          ? {
              prewarmTraining: {
                maxImageSize: options?.maxTrainingImageSize,
                hasBudget: (bytes: number) =>
                  prewarmMod!.getTrainingPhotoPrewarmRemainingBytes(latestMediaLayer) >= bytes,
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
            setJob({ status: 'running', mode: effectiveMode, progress });
            if (options?.chainTraining && !prewarmStarted && progress.stage === 'reconstructing') {
              prewarmStarted = true;
              const startWith = (mod: typeof import('../../splat/training/photoPrewarm')) => {
                prewarmState.mod = mod;
                if (signal.aborted || (finished && !succeeded)) {
                  mod.clearTrainingPhotoPrewarm();
                  return;
                }
                const activeLayer = useReconstructionStore.getState().mediaLayer;
                if (!activeLayer) return;
                mod.startTrainingPhotoPrewarm({
                  sceneKey: activeLayer,
                  photos: getActiveMediaEntries(activeLayer),
                  dataset,
                  overlay: useReconstructionStore.getState().sceneVfs?.overlay ?? null,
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
          }
        },
      };

      const result = shouldExtend && latestSession
        ? await extendSfmReconstruction({ ...opts, baseSession: latestSession })
        : await runSfmReconstruction(opts);

      if (signal.aborted) return false;

      const prevState = useReconstructionStore.getState();
      const hadSplatBefore = Boolean(
        prevState.loadedFiles?.splatFile || prevState.derived3DLayer?.splatFile,
      );

      const committed = await commitParsedColmap({
        commit: result.commit,
        sessionLayer: {
          ...result.sessionLayer,
          activeComponentIndex: 1,
          activeOutputPrefix: 'sfm/sparse' as import('../../vfs/types').VfsPath,
        },
        bakedCopies: result.bakedCopies,
        isExtend: shouldExtend,
        registeredInputPaths: inputPaths,
        signal,
        isCommittingRef,
      });
      if (!committed || signal.aborted) return false;

      secondaryRef.current = result.secondaryModelPayloads.length > 0
        ? {
            payloads: result.secondaryModelPayloads,
            preparedPhotos: result.preparedPhotos,
            rawKeypointsByUuid: result.rawKeypointsByUuid,
            lensModel: settings.lensModel,
            primaryCommit: result.commit,
            sessionLayer: result.sessionLayer,
          }
        : null;

      setJob(null);

      const notifications = useNotificationStore.getState();
      const latestPhotoCount = getActiveMediaEntries(useReconstructionStore.getState().mediaLayer).length;
      noticeRef.current = notifications.addNotification(
        'info',
        `SfM complete · ${result.commit.cameraCount}/${latestPhotoCount} cameras · ${result.commit.pointCount.toLocaleString()} points`,
      );
      if (result.secondaryModels.length > 0) {
        notifications.addNotification(
          'info',
          `${result.secondaryModels.length} additional disconnected component(s) found. Switch components in the SfM panel.`,
        );
      }
      if (!shouldExtend && hadSplatBefore) {
        notifications.addNotification(
          'warning',
          'Previous splat was cleared because re-running SfM changed the scene coordinate frame.',
        );
      }
      succeeded = true;
    } catch (error) {
      if (!signal.aborted) {
        const message = error instanceof Error ? error.message : String(error);
        clearNotice();
        useNotificationStore.getState().addNotification('warning', `SfM failed: ${message}`, 7000);
        setJob({
          status: 'failed',
          message,
        });
      }
    } finally {
      finished = true;
      if (!succeeded && prewarmStarted) {
        prewarmState.mod?.clearTrainingPhotoPrewarm();
      }
      if (activeRef.current === controller) {
        activeRef.current = null;
      }
      if (gpuTokenRef.current === gpuToken) {
        gpuTokenRef.current = null;
      }
      releaseGpuJob(gpuToken);
    }
    return succeeded;
  }, [activePhotoCount, available, clearNotice, dataset, loading]);

  const runKeystone = useCallback(async (options?: KeystoneOptions): Promise<boolean> => {
    if (!hasSparseModel || loading || activeRef.current || isDatasetSceneReplacementPending()) return false;
    const state = useReconstructionStore.getState();
    const currentRec = state.reconstruction;
    const currentMediaLayer = state.mediaLayer;
    if (!currentRec || !currentMediaLayer) return false;

    const gpuToken = acquireGpuJob('sfm');
    if (!gpuToken) {
      const blocker = getActiveGpuJob();
      const message = blocker === 'training'
        ? '3DGS training is currently using the GPU. Wait for it to finish or cancel it before running Keystone refinement.'
        : 'Another GPU job is already running. Wait for it to finish or cancel it before running Keystone refinement.';
      useNotificationStore.getState().addNotification('warning', message, 6000);
      setJob({ status: 'failed', message });
      return false;
    }

    const controller = new AbortController();
    const { signal } = controller;
    activeRef.current = controller;
    gpuTokenRef.current = gpuToken;
    clearNotice();

    setJob({
      status: 'running',
      mode: 'fresh',
      progress: {
        stage: 'detecting',
        label: 'Keystone: preparing refinement…',
        completed: 0,
        total: 100,
      },
    });

    let succeeded = false;
    try {
      const { hydrateKeystoneDataset, runKeystoneRefinement } = await import('../../sfm/keystone');
      const { buildColmapFromWebSfm } = await import('../../sfm/commit');
      if (signal.aborted) return false;

      const vfs = await ensureSceneVfs(signal, isCommittingRef);
      if (!vfs || signal.aborted) return false;

      const entries = getActiveMediaEntries(currentMediaLayer);
      const dimsByUuid = new Map<string, SfmCameraDims>();
      const inputImages = [];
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
      } | null;
      const hydratedDataset = await hydrateKeystoneDataset({
        reconstruction: currentRec,
        wasmReconstruction:
          wasmCandidate &&
          (typeof wasmCandidate.buildPoints3DMap === 'function' ||
            typeof wasmCandidate.getImagePoints2DArray === 'function')
            ? wasmCandidate
            : null,
        loadedFiles: state.loadedFiles,
        overlay: vfs.overlay,
        sfmSessionLayer: state.sfmSessionLayer,
        signal,
      });
      if (signal.aborted) return false;

      const keystoneResult = await runKeystoneRefinement({
        dataset: hydratedDataset,
        sceneId: vfs.overlay.opfsDirectoryName ?? 'keystone',
        images: inputImages,
        options,
        signal,
        onProgress: (p) => {
          if (!signal.aborted) {
            setJob({ status: 'running', mode: 'fresh', progress: mapKeystoneProgress(p) });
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
        setJob(null);
        const reason = keystoneResult.report.rollbackReason;
        noticeRef.current = useNotificationStore.getState().addNotification(
          'info',
          reason
            ? `Keystone refinement rolled back (${reason}).`
            : 'Keystone refinement rolled back (no improvement over initial poses).',
        );
        return false;
      }

      const solvedCameras = keystoneResult.cameras.map((cam) => mapKeystoneCamera(cam, dimsByUuid));
      const solvedPoints = mapKeystonePoints(keystoneResult.points, solvedCameras);
      const currentSession = useReconstructionStore.getState().sfmSessionLayer;
      const lensModel = currentSession?.settings.lensModel ?? DEFAULT_SFM_SETTINGS.lensModel;
      const outputPrefix = (currentSession?.activeOutputPrefix ?? 'sfm/sparse') as import('../../vfs/types').VfsPath;
      const photos: SfmPreparedPhotoRef[] = entries.map((entry) => ({
        uuid: currentSession?.pathToUuid.get(entry.path) ?? entry.registeredName,
        path: entry.path,
        registeredName: entry.registeredName,
      }));

      const commit = await buildColmapFromWebSfm({
        solvedCameras,
        solvedPoints,
        photos,
        viewsAlreadyDistorted: true,
        lensModel,
        overlay: vfs.overlay,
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
            opfsDirectoryName: vfs.overlay.opfsDirectoryName ?? '',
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

      const committed = await commitParsedColmap({
        commit,
        sessionLayer: nextSession,
        isExtend: false,
        registeredInputPaths: new Set(entries.map((e) => e.path)),
        signal,
        isCommittingRef,
      });
      if (!committed || signal.aborted) return false;

      setJob(null);
      const { report } = keystoneResult;
      noticeRef.current = useNotificationStore.getState().addNotification(
        'info',
        `Keystone refined ${report.finalRegistered} cameras · ${report.finalPoints.toLocaleString()} points (${report.meanReprojErrorPx.toFixed(2)}px mean reproj)`,
      );
      succeeded = true;
    } catch (error) {
      if (!signal.aborted) {
        const message = error instanceof Error ? error.message : String(error);
        clearNotice();
        useNotificationStore.getState().addNotification('warning', `Keystone failed: ${message}`, 7000);
        setJob({
          status: 'failed',
          message,
        });
      }
    } finally {
      clearSfmPreview();
      if (activeRef.current === controller) {
        activeRef.current = null;
      }
      if (gpuTokenRef.current === gpuToken) {
        gpuTokenRef.current = null;
      }
      releaseGpuJob(gpuToken);
    }
    return succeeded;
  }, [clearNotice, hasSparseModel, loading]);

  const switchSecondaryModel = useCallback(async () => {
    const saved = secondaryRef.current;
    if (!saved || saved.payloads.length === 0) return;
    if (loading || activeRef.current || isDatasetSceneReplacementPending()) return;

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
    activeRef.current = controller;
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
        useNotificationStore.getState().addNotification('warning', message, 6000);
        return;
      }
      gpuTokenRef.current = gpuToken;

      const componentNumber = selected.component ?? 1;
      let commit: SfmCommitResult;
      let nextSession: SfmSessionLayer;

      if (componentNumber === 1) {
        commit = saved.primaryCommit;
        nextSession = {
          ...saved.sessionLayer,
          activeComponentIndex: 1,
          activeOutputPrefix: 'sfm/sparse' as import('../../vfs/types').VfsPath,
        };
      } else {
        const payload = saved.payloads[componentNumber - 2];
        if (!payload) return;

        const vfs = await ensureSceneVfs(signal, isCommittingRef);
        if (!vfs || signal.aborted) return;

        const outputPrefix = `sfm/component-${componentNumber}` as import('../../vfs/types').VfsPath;
        const { commitSecondarySfmModel } = await import('../../sfm/reconstruct');
        if (signal.aborted) return;

        commit = await commitSecondarySfmModel({
          solvedCameras: payload.solvedCameras,
          solvedPoints: payload.solvedPoints,
          photos: saved.preparedPhotos,
          rawKeypointsByUuid: saved.rawKeypointsByUuid,
          lensModel: saved.lensModel,
          overlay: vfs.overlay,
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

      const prevState = useReconstructionStore.getState();
      const hadSplatBefore = Boolean(
        prevState.loadedFiles?.splatFile || prevState.derived3DLayer?.splatFile,
      );

      const committed = await commitParsedColmap({
        commit,
        sessionLayer: nextSession,
        isExtend: false,
        signal,
        isCommittingRef,
      });
      if (!committed || signal.aborted) return;

      clearNotice();
      const latestPhotoCount = getActiveMediaEntries(useReconstructionStore.getState().mediaLayer).length;
      noticeRef.current = useNotificationStore.getState().addNotification(
        'info',
        `Switched to Component ${componentNumber} · ${commit.cameraCount}/${latestPhotoCount} cameras · ${commit.pointCount.toLocaleString()} points`,
      );
      if (hadSplatBefore) {
        useNotificationStore.getState().addNotification(
          'warning',
          'Previous splat was cleared because switching components changed the scene coordinate frame.',
        );
      }
    } catch (error) {
      if (!signal.aborted) {
        clearNotice();
        setJob({
          status: 'failed',
          message: error instanceof Error ? error.message : String(error),
        });
      }
    } finally {
      if (activeRef.current === controller) {
        activeRef.current = null;
      }
      if (gpuToken) {
        if (gpuTokenRef.current === gpuToken) {
          gpuTokenRef.current = null;
        }
        releaseGpuJob(gpuToken);
      }
    }
  }, [clearNotice, loading]);

  return {
    available,
    loading,
    job,
    activePhotoCount,
    unregisteredCount,
    hasSparseModel,
    isImportedSparseModel,
    sfmSessionLayer,
    secondaryModels,
    pendingVideos,
    sceneVfs,
    run,
    runKeystone,
    cancel,
    switchSecondaryModel,
  };
}
