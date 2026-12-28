import { useCallback, useLayoutEffect, useMemo, useState, type RefObject } from 'react';
import { useDataset } from '../../../dataset';
import { ensureActiveSceneVfs } from '../../../dataset/sceneMediaActions';
import { parseColmapFiles } from '../../../dataset/loading/fileDropzoneColmapParser';
import { buildColmapReconstruction } from '../../../dataset/loading/fileDropzoneReconstruction';
import type { KeystoneOptions } from '../../../sfm/keystone';
import {
  SfmJobController,
  type SfmJob,
  type SfmJobCommitRequest,
  type SfmLastTiming,
  type SfmRunOptions,
} from '../../../sfm/controller/sfmJobController';
import type { SfmSettings } from '../../../sfm/types';
import { useNotificationStore, useReconstructionStore, useUIStore } from '../../../store';
import { isDatasetSceneReplacementPending } from '../../../store/stores/reconstructionStore';
import {
  getActiveMediaEntries,
  type PendingVideoEntry,
  type SfmSessionLayer,
} from '../../../store/core/sceneLayers';
import type { SceneVfs } from '../../../vfs/types';
import { onReconstructionLoadStart } from '../../../wasm/reconstructionLoadLifecycle';

export type { SfmJob, SfmLastTiming };

const EMPTY_SECONDARY_MODELS: readonly import('../../../sfm/types').SfmSecondaryModelSummary[] = [];
const EMPTY_PENDING_VIDEOS: readonly PendingVideoEntry[] = [];

function isDuplicatePointCountNotice(type: 'info' | 'warning', message: string): boolean {
  return type === 'info' && message.startsWith('Loaded ') && message.endsWith(' points');
}

async function ensureSceneVfs(
  signal: AbortSignal,
  isCommittingRef: RefObject<boolean>,
): Promise<SceneVfs | null> {
  const existing = useReconstructionStore.getState().sceneVfs;
  if (existing) {
    await existing.ensureWritableOverlay(signal);
    if (signal.aborted) return null;
    return existing;
  }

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

async function commitParsedColmap(
  request: SfmJobCommitRequest,
  isCommittingRef: RefObject<boolean>,
): Promise<boolean> {
  const { commit, sessionLayer, bakedCopies, isExtend, registeredInputPaths, signal } = request;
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
      sessionLayer: sessionLayer as SfmSessionLayer,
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
  const reconstructionOrigin = useReconstructionStore((s) => s.reconstructionOrigin);
  const reconstruction = useReconstructionStore((s) => s.reconstruction);
  const sceneVfs = useReconstructionStore((s) => s.sceneVfs);
  const sceneGeneration = useReconstructionStore((s) => s.sceneGeneration);
  const loading = useReconstructionStore((s) => s.loading || s.urlLoading || s.urlLoadActive);
  const embedMode = useUIStore((s) => s.embedMode);
  const dataset = useDataset();

  const [job, setJob] = useState<SfmJob | null>(null);
  const [lastSfmTiming, setLastSfmTiming] = useState<SfmLastTiming | null>(null);
  const [lastRefineTiming, setLastRefineTiming] = useState<SfmLastTiming | null>(null);
  const [sessionState] = useState(() => {
    const isCommittingRef: RefObject<boolean> = { current: false };
    const controller = new SfmJobController({
      getState: () => {
        const s = useReconstructionStore.getState();
        return {
          reconstruction: s.reconstruction,
          wasmReconstruction: s.wasmReconstruction,
          loadedFiles: s.loadedFiles,
          mediaLayer: s.mediaLayer,
          sfmSessionLayer: s.sfmSessionLayer,
          sceneVfs: s.sceneVfs,
        };
      },
      isSceneReplacementPending: isDatasetSceneReplacementPending,
      ensureSceneVfs: (signal) => ensureSceneVfs(signal, isCommittingRef),
      commitParsedColmap: (request) => commitParsedColmap(request, isCommittingRef),
      addNotification: (type, message, duration) =>
        useNotificationStore.getState().addNotification(type, message, duration),
      removeNotification: (id) => useNotificationStore.getState().removeNotification(id),
      setJob: (next) => setJob((prev) => (next === null && prev === null ? prev : next)),
      onTimingComplete: (timing) => {
        if (timing === null) {
          setLastSfmTiming(null);
          setLastRefineTiming(null);
        } else if (timing.operation === 'refine') {
          setLastRefineTiming(timing);
        } else {
          setLastSfmTiming(timing);
        }
      },
    });
    return { isCommittingRef, controller };
  });
  const { isCommittingRef, controller } = sessionState;

  const activeEntries = useMemo(() => getActiveMediaEntries(mediaLayer), [mediaLayer]);
  const activePhotoCount = activeEntries.length;
  const unregisteredCount = useMemo(
    () => activeEntries.reduce((count, entry) => count + (entry.registrationStatus !== 'registered' ? 1 : 0), 0),
    [activeEntries],
  );
  const available = !embedMode && activePhotoCount >= 2;
  const hasSparseModel = reconstructionOrigin !== null || reconstruction !== null;
  const isImportedSparseModel = reconstructionOrigin === 'imported' && sfmSessionLayer === null;
  const secondaryModels = sfmSessionLayer?.secondaryModels ?? EMPTY_SECONDARY_MODELS;
  const pendingVideos = mediaLayer?.pendingVideos ?? EMPTY_PENDING_VIDEOS;

  const cancel = useCallback(() => {
    controller.cancel();
  }, [controller]);

  useLayoutEffect(() => {
    const resetForSceneChange = () => {
      if (isCommittingRef.current) return;
      controller.resetForSceneChange();
    };
    const stopWatchingLoads = onReconstructionLoadStart(resetForSceneChange);
    const unsubscribe = useReconstructionStore.subscribe((state, previous) => {
      if (isCommittingRef.current) return;
      if (state.sceneGeneration !== previous.sceneGeneration || (previous.sceneVfs !== null && state.sceneVfs !== previous.sceneVfs)) {
        resetForSceneChange();
      } else if (state.urlLoadActive && !previous.urlLoadActive) {
        controller.cancelActiveIfRunning();
      } else if (state.reconstruction !== previous.reconstruction) {
        // Preserve secondary models across in-place edits (transform/delete/convert)
        // when the scene still belongs to the same SfM session.
        if (state.sfmSessionLayer === null && previous.sfmSessionLayer !== null) {
          resetForSceneChange();
        }
      }
    });
    return () => {
      stopWatchingLoads();
      unsubscribe();
      controller.dispose();
    };
  }, [controller, isCommittingRef]);

  const run = useCallback(async (
    settings: SfmSettings,
    mode: 'fresh' | 'extend',
    options?: SfmRunOptions,
  ): Promise<boolean> => {
    return controller.run({
      available,
      loading,
      activePhotoCount,
      dataset,
      settings,
      mode,
      options,
    });
  }, [activePhotoCount, available, controller, dataset, loading]);

  const runKeystone = useCallback(async (options?: KeystoneOptions): Promise<boolean> => {
    return controller.runKeystone({
      hasSparseModel,
      loading,
      options,
    });
  }, [controller, hasSparseModel, loading]);

  const switchSecondaryModel = useCallback(async () => {
    return controller.switchSecondaryModel(loading);
  }, [controller, loading]);

  return {
    available,
    loading,
    job,
    lastSfmTiming,
    lastRefineTiming,
    activePhotoCount,
    unregisteredCount,
    hasSparseModel,
    isImportedSparseModel,
    sfmSessionLayer,
    secondaryModels,
    pendingVideos,
    sceneVfs,
    sceneGeneration,
    run,
    runKeystone,
    cancel,
    switchSecondaryModel,
  };
}
