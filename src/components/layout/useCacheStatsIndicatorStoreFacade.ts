import { useReconstructionStore } from '../../store/reconstructionStore';
import { getActiveMediaEntries } from '../../store/sceneLayers';

export interface CacheStatsIndicatorStoreFacade {
  reconstruction: ReturnType<typeof useReconstructionStore.getState>['reconstruction'];
  hasSplatFile: boolean;
  hasMediaLayer: boolean;
  unposedPhotoCount: number;
}

export function useCacheStatsIndicatorStoreFacade(): CacheStatsIndicatorStoreFacade {
  const reconstruction = useReconstructionStore((s) => s.reconstruction);
  const hasSplatFile = useReconstructionStore((s) => Boolean(s.loadedFiles?.splatFile));
  const mediaLayer = useReconstructionStore((s) => s.mediaLayer);
  const hasMediaLayer = Boolean(mediaLayer);
  const unposedPhotoCount = !reconstruction && mediaLayer ? getActiveMediaEntries(mediaLayer).length : 0;

  return { reconstruction, hasSplatFile, hasMediaLayer, unposedPhotoCount };
}
