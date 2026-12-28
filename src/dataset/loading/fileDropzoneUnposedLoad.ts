import type { ClearAllOptions } from '../../cache';
import type { ReconstructionSourceType } from '../../store/stores/reconstructionStore';
import type { MediaLayer } from '../../store/core/sceneLayers';
import type { LoadedFiles } from '../../types/colmap';
import type { UrlLoadProgress } from '../../types/manifest';
import { collectImageFiles } from '../../utils/imageFileUtils';
import { createDroppedFilesMount, type SceneVfs } from '../../vfs';
import { buildMediaLayerFromVfs } from '../mediaCatalog';
import { openUnposedSceneWithMounts } from '../sceneMediaActions';
import type { ReconstructionSource } from '../../reconstruction/reconstructionService';

export async function openDroppedUnposedMediaScene(params: {
  files: Map<string, File>;
  sourceType: ReconstructionSourceType;
  splatState: Pick<LoadedFiles, 'splatFile' | 'splatFiles' | 'splatFileSources'>;
  signal: AbortSignal;
  assertCurrent: () => void;
  mapProgress: (localPercent: number) => number;
  clearCaches: (options?: ClearAllOptions) => void;
  reportSceneReplacement: () => void;
  deps: {
    addNotification: (type: 'info' | 'warning', message: string, duration?: number) => void;
    clearSplatPsnr?: () => void;
    resetView: () => void;
    setDroppedFiles: (files: Map<string, File>) => void;
    setLoadedFiles: (files: LoadedFiles, options?: { noneChosen?: boolean }) => void;
    setMediaLayer?: (layer: MediaLayer | null) => void;
    setUrlProgress: (progress: UrlLoadProgress | null) => void;
    setWasmReconstruction: (wasm: ReconstructionSource | null) => void;
    installUnposedMediaScene?: (params: {
      sceneVfs: SceneVfs;
      mediaLayer: MediaLayer;
      sourceType: ReconstructionSourceType;
      sourceUrl?: string | null;
      sourceName?: string | null;
      splatState?: Pick<LoadedFiles, 'splatFile' | 'splatFiles' | 'splatFileSources'>;
      droppedFiles?: Map<string, File> | null;
    }) => void;
  };
}): Promise<void> {
  const { files, sourceType, splatState, signal, assertCurrent, mapProgress, clearCaches, reportSceneReplacement, deps } = params;
  deps.setUrlProgress({ percent: mapProgress(50), message: 'Indexing photos...' });

  await openUnposedSceneWithMounts({
    provenance: { kind: 'dropped', sourceName: null },
    initialMounts: [{ mount: createDroppedFilesMount(files, { id: `dropped-${Date.now()}` }) }],
    sourceType,
    splatState,
    droppedFiles: files,
    signal,
    openUnposedFromVfs: async (vfs, openOptions) => {
      const mediaLayer = await buildMediaLayerFromVfs(vfs, { signal: openOptions.signal });
      assertCurrent();
      if (mediaLayer.order.length === 0 && mediaLayer.pendingVideos.length === 0) {
        throw new Error(
          mediaLayer.hasMasks
            ? 'Drop photos or a reconstruction before adding masks.'
            : 'No supported photos, videos, or COLMAP files found.',
        );
      }

      clearCaches({ preserveZip: true });
      deps.clearSplatPsnr?.();
      deps.setUrlProgress({ percent: mapProgress(95), message: 'Finalizing...' });
      if (deps.installUnposedMediaScene) {
        deps.installUnposedMediaScene({
          sceneVfs: vfs,
          mediaLayer,
          sourceType: openOptions.sourceType,
          splatState: openOptions.splatState,
          droppedFiles: openOptions.droppedFiles,
        });
      } else {
        await vfs.dispose().catch(() => {});
        deps.setDroppedFiles(files);
        deps.setLoadedFiles({
          camerasFile: undefined,
          imagesFile: undefined,
          points3DFile: undefined,
          ...splatState,
          rigsFile: undefined,
          framesFile: undefined,
          imageFiles: collectImageFiles(files),
          hasMasks: mediaLayer.hasMasks,
        });
        deps.setWasmReconstruction(null);
        deps.setMediaLayer?.(mediaLayer);
      }
      deps.resetView();
      const photoCount = mediaLayer.order.length;
      const videoSuffix = mediaLayer.pendingVideos.length
        ? ` (${mediaLayer.pendingVideos.length} video(s) available to extract)`
        : '';
      deps.addNotification('info', `Loaded ${photoCount} photos${videoSuffix}`, 5000);
      reportSceneReplacement();
      return mediaLayer;
    },
  });
}
