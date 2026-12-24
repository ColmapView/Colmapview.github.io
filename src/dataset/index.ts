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

import { useMemo } from 'react';
import { useReconstructionStore } from '../store/reconstructionStore';
import { DatasetManager } from './DatasetManager';
import { DatasetDiagnostics } from './DatasetDiagnostics';
import type { DatasetState } from './types';

// Re-export types and class
export { DatasetManager } from './DatasetManager';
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
 * React hook returning a DatasetManager whose identity stays stable across
 * intra-scene mediaLayer edits (such as applying image deletions) while still
 * reading the latest mediaLayer on each call and invalidating on dataset change.
 */
export function useLiveDataset(): DatasetManager {
  const sourceType = useReconstructionStore((s) => s.sourceType);
  const imageUrlBase = useReconstructionStore((s) => s.imageUrlBase);
  const maskUrlBase = useReconstructionStore((s) => s.maskUrlBase);
  const imageNameToUrl = useReconstructionStore((s) => s.imageNameToUrl);
  const loadedFiles = useReconstructionStore((s) => s.loadedFiles);
  const sceneVfs = useReconstructionStore((s) => s.sceneVfs);

  return useMemo(
    () => new DatasetManager(() => ({
      sourceType,
      imageUrlBase,
      maskUrlBase,
      imageNameToUrl,
      loadedFiles,
      sceneVfs,
      mediaLayer: useReconstructionStore.getState().mediaLayer,
    }), readCurrentDatasetState),
    [sourceType, imageUrlBase, maskUrlBase, imageNameToUrl, loadedFiles, sceneVfs]
  );
}

/**
 * React hook for accessing the DatasetManager.
 * Subscribes to source type changes to trigger re-renders when dataset changes.
 *
 * Usage:
 *   const dataset = useDataset();
 *   const file = await dataset.getImage(imageName);
 */
export function useDataset(): DatasetManager {
  const sourceType = useReconstructionStore((s) => s.sourceType);
  const imageUrlBase = useReconstructionStore((s) => s.imageUrlBase);
  const maskUrlBase = useReconstructionStore((s) => s.maskUrlBase);
  const imageNameToUrl = useReconstructionStore((s) => s.imageNameToUrl);
  const loadedFiles = useReconstructionStore((s) => s.loadedFiles);
  const sceneVfs = useReconstructionStore((s) => s.sceneVfs);
  const mediaLayer = useReconstructionStore((s) => s.mediaLayer);

  return useMemo(
    () => new DatasetManager(() => ({
      sourceType,
      imageUrlBase,
      maskUrlBase,
      imageNameToUrl,
      loadedFiles,
      sceneVfs,
      mediaLayer,
    }), readCurrentDatasetState),
    [sourceType, imageUrlBase, maskUrlBase, imageNameToUrl, loadedFiles, sceneVfs, mediaLayer]
  );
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
