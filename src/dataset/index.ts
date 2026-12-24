/**
 * Dataset module: Unified API for accessing images and masks.
 *
 * Usage:
 *   import { useDataset, getDatasetManager } from '../dataset';
 *
 *   // In React components (subscribes to source changes)
 *   const dataset = useDataset();
 *   const file = await dataset.getImage(imageName);
 *
 *   // Outside React (no subscription)
 *   const dataset = getDatasetManager();
 *   const file = await dataset.getImage(imageName);
 */

import { useMemo, useState } from 'react';
import { useReconstructionStore } from '../store/reconstructionStore';
import { getActiveMediaEntries } from '../store/sceneLayers';
import type { SceneVfs } from '../vfs/types';
import { DatasetManager } from './DatasetManager';
import { DatasetDiagnostics } from './DatasetDiagnostics';
import type { DatasetState } from './types';

// Re-export types and class
export { DatasetManager, isSameDatasetIdentity } from './DatasetManager';
export { DatasetDiagnostics } from './DatasetDiagnostics';
export type { DatasetDiagnosticsState, DatasetDiagnosticsStateReader } from './DatasetDiagnostics';
export type {
  DatasetAccessOptions,
  DatasetAccessError,
  MediaPriority,
  DatasetSource,
  DatasetState,
  DatasetStateReader,
  CacheStats,
  CacheEntryStats,
  DatasetMemoryStats,
  ResourceInfo,
  MemoryItem,
  LoadStrategy,
  MemoryType,
} from './types';

// ===========================================================================
// Singleton Instance
// ===========================================================================

let instance: DatasetManager | null = null;
let diagnosticsInstance: DatasetDiagnostics | null = null;

function readCurrentDatasetState(): DatasetState {
  const state = useReconstructionStore.getState();
  return {
    sceneGeneration: state.sceneGeneration,
    sourceType: state.sourceType,
    imageUrlBase: state.imageUrlBase,
    maskUrlBase: state.maskUrlBase,
    imageNameToUrl: state.imageNameToUrl,
    loadedFiles: state.loadedFiles,
    sceneVfs: state.sceneVfs,
    mediaLayer: state.mediaLayer,
  };
}

/**
 * Get the singleton DatasetManager instance.
 * Creates on first call, bound to reconstructionStore.
 *
 * Use this outside of React components where hooks aren't available.
 */
export function getDatasetManager(): DatasetManager {
  if (!instance) {
    instance = new DatasetManager(readCurrentDatasetState);
  }
  return instance;
}

export function getDatasetDiagnostics(): DatasetDiagnostics {
  if (!diagnosticsInstance) {
    diagnosticsInstance = new DatasetDiagnostics(() => {
      const state = useReconstructionStore.getState();
      return {
        sourceType: state.sourceType,
        imageUrlBase: state.imageUrlBase,
        maskUrlBase: state.maskUrlBase,
        imageNameToUrl: state.imageNameToUrl,
        loadedFiles: state.loadedFiles,
        sceneVfs: state.sceneVfs,
        mediaLayer: state.mediaLayer,
        reconstruction: state.reconstruction,
        wasmReconstruction: state.wasmReconstruction,
      };
    });
  }
  return diagnosticsInstance;
}

// ===========================================================================
// React Hook
// ===========================================================================

/**
 * React hook for accessing a DatasetManager bound to the active scene's identity.
 * Stays stable across intra-scene mutations (mediaLayer edits, on-demand null -> vfs
 * attachment, splat tile switches) while always reading live state for that scene
 * and invalidating when the scene or media source actually changes.
 */
export function useDataset(): DatasetManager {
  const sceneGeneration = useReconstructionStore((s) => s.sceneGeneration);
  const sourceType = useReconstructionStore((s) => s.sourceType);
  const imageUrlBase = useReconstructionStore((s) => s.imageUrlBase);
  const maskUrlBase = useReconstructionStore((s) => s.maskUrlBase);
  const imageNameToUrl = useReconstructionStore((s) => s.imageNameToUrl);
  const hasLoadedFiles = useReconstructionStore((s) => s.loadedFiles !== null);
  const imageFiles = useReconstructionStore((s) => s.loadedFiles?.imageFiles ?? null);
  const cameraImport = useReconstructionStore((s) => s.loadedFiles?.cameraImport ?? null);
  const nativeMedia = useReconstructionStore((s) => s.loadedFiles?.nativeMedia ?? null);
  const videoFrames = useReconstructionStore((s) => s.loadedFiles?.videoFrames ?? null);
  const sceneVfs = useReconstructionStore((s) => s.sceneVfs);
  // Subscribe to primitive availability flags so consumers re-render on mediaLayer updates
  // without changing the DatasetManager identity.
  useReconstructionStore((s) => (s.mediaLayer ? getActiveMediaEntries(s.mediaLayer).length > 0 : false));
  useReconstructionStore((s) => Boolean(s.mediaLayer?.hasMasks));

  const [vfsState, setVfsState] = useState<{ vfs: SceneVfs | null; epoch: number }>({
    vfs: sceneVfs,
    epoch: 0,
  });
  let vfsEpoch = vfsState.epoch;
  if (vfsState.vfs !== sceneVfs) {
    const nextEpoch = vfsState.vfs !== null ? vfsState.epoch + 1 : vfsState.epoch;
    vfsEpoch = nextEpoch;
    setVfsState({ vfs: sceneVfs, epoch: nextEpoch });
  }

  return useMemo(() => {
    const live = useReconstructionStore.getState();
    const bound: DatasetState = {
      sceneGeneration,
      sourceType,
      imageUrlBase,
      maskUrlBase,
      imageNameToUrl,
      loadedFiles: hasLoadedFiles
        ? live.loadedFiles ?? { imageFiles: imageFiles ?? new Map(), hasMasks: false }
        : null,
      sceneVfs: live.sceneVfs,
      mediaLayer: live.mediaLayer,
    };
    void cameraImport;
    void nativeMedia;
    void videoFrames;
    void vfsEpoch;
    return new DatasetManager(() => bound, readCurrentDatasetState);
  }, [
    sceneGeneration,
    sourceType,
    imageUrlBase,
    maskUrlBase,
    imageNameToUrl,
    hasLoadedFiles,
    imageFiles,
    cameraImport,
    nativeMedia,
    videoFrames,
    vfsEpoch,
  ]);
}

export function useDatasetDiagnostics(): DatasetDiagnostics {
  const sourceType = useReconstructionStore((s) => s.sourceType);
  const imageUrlBase = useReconstructionStore((s) => s.imageUrlBase);
  const maskUrlBase = useReconstructionStore((s) => s.maskUrlBase);
  const imageNameToUrl = useReconstructionStore((s) => s.imageNameToUrl);
  const loadedFiles = useReconstructionStore((s) => s.loadedFiles);
  const sceneVfs = useReconstructionStore((s) => s.sceneVfs);
  const mediaLayer = useReconstructionStore((s) => s.mediaLayer);
  const reconstruction = useReconstructionStore((s) => s.reconstruction);
  const wasmReconstruction = useReconstructionStore((s) => s.wasmReconstruction);

  return useMemo(
    () => new DatasetDiagnostics(() => ({
      sourceType,
      imageUrlBase,
      maskUrlBase,
      imageNameToUrl,
      loadedFiles,
      sceneVfs,
      mediaLayer,
      reconstruction,
      wasmReconstruction,
    })),
    [sourceType, imageUrlBase, maskUrlBase, imageNameToUrl, loadedFiles, sceneVfs, mediaLayer, reconstruction, wasmReconstruction]
  );
}

/**
 * Reset the singleton instance (useful for testing).
 * @internal
 */
export function resetDatasetManager(): void {
  instance = null;
  diagnosticsInstance = null;
}
