import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { STORAGE_KEYS } from '../core/migration';
import { mergePointCloudPersistedState } from '../core/persistedStoreMigrations';
import { isSplatColorMode, type PointCloudState } from '../core/types';

export type { PointCloudState };

/**
 * Canonical point-display defaults for a plain (non-splat) dataset. The store's
 * initial state below and the splat-less restore in reconstructionStore.ts both
 * consume these so the two stay in lockstep. The registry default in
 * config/registry/definitions/pointCloud.ts mirrors these values as literals (kept
 * literal there to keep the pure config-definition modules free of store imports).
 */
export const POINT_CLOUD_DEFAULT_SIZE = 2;
export const POINT_CLOUD_DEFAULT_OPACITY = 1;

export const usePointCloudStore = create<PointCloudState>()(
  persist(
    (set) => ({
      showPointCloud: true,
      showSplats: false,
      pointSize: POINT_CLOUD_DEFAULT_SIZE,
      pointOpacity: POINT_CLOUD_DEFAULT_OPACITY,
      colorMode: 'rgb',
      minTrackLength: 2,
      maxReprojectionError: Infinity,
      thinning: 0,
      selectedPointId: null,

      setShowPointCloud: (showPointCloud) => set({ showPointCloud }),
      setShowSplats: (showSplats) => set((state) => {
        let colorMode = state.colorMode;
        if (showSplats) {
          colorMode = 'splats';
        } else if (isSplatColorMode(colorMode)) {
          colorMode = 'rgb';
        }

        return {
          showPointCloud: showSplats ? true : state.showPointCloud,
          showSplats,
          colorMode,
        };
      }),
      togglePointCloud: () => set((state) => ({ showPointCloud: !state.showPointCloud })),
      toggleSplats: () => set((state) => {
        const showSplats = !isSplatColorMode(state.colorMode);
        return {
          showPointCloud: showSplats ? true : state.showPointCloud,
          showSplats,
          colorMode: showSplats ? 'splats' : 'rgb',
        };
      }),
      setPointSize: (pointSize) => set({ pointSize }),
      setPointOpacity: (pointOpacity) => set({ pointOpacity }),
      setColorMode: (colorMode) => set({ colorMode, showSplats: isSplatColorMode(colorMode) }),
      setMinTrackLength: (minTrackLength) => set({ minTrackLength }),
      setMaxReprojectionError: (maxReprojectionError) => set({ maxReprojectionError }),
      setThinning: (thinning) => set({ thinning }),
      setSelectedPointId: (selectedPointId) => set({ selectedPointId }),
      applyPersistedPatch: (patch) => set(() => ({
        ...patch,
        ...(patch.colorMode !== undefined ? { showSplats: isSplatColorMode(patch.colorMode) } : {}),
      })),
    }),
    {
      name: STORAGE_KEYS.pointCloud,
      version: 0,
      partialize: (state) => ({
        showPointCloud: state.showPointCloud,
        pointSize: state.pointSize,
        pointOpacity: state.pointOpacity,
        colorMode: state.colorMode,
        minTrackLength: state.minTrackLength,
        maxReprojectionError: state.maxReprojectionError,
        thinning: state.thinning,
      }),
      merge: mergePointCloudPersistedState,
    }
  )
);
