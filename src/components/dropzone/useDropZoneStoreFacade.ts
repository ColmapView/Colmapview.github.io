import { hasUrlToLoad, useReconstructionStore, useUIStore } from '../../store';
import { getActiveMediaEntries } from '../../store/core/sceneLayers';

export interface DropZoneStoreFacadeData {
  error: ReturnType<typeof useReconstructionStore.getState>['error'];
  reconstruction: ReturnType<typeof useReconstructionStore.getState>['reconstruction'];
  hasScene: boolean;
  touchMode: ReturnType<typeof useUIStore.getState>['touchMode'];
  galleryCollapsed: boolean;
  embedMode: boolean;
  hasUrlLoadRequest: boolean;
}

export interface DropZoneStoreFacadeActions {
  setError: ReturnType<typeof useReconstructionStore.getState>['setError'];
  cancelLoading: ReturnType<typeof useReconstructionStore.getState>['cancelLoading'];
}

export interface DropZoneStoreFacade {
  data: DropZoneStoreFacadeData;
  actions: DropZoneStoreFacadeActions;
}

export function useDropZoneStoreFacade(): DropZoneStoreFacade {
  const error = useReconstructionStore((s) => s.error);
  const setError = useReconstructionStore((s) => s.setError);
  const cancelLoading = useReconstructionStore((s) => s.cancelLoading);
  const reconstruction = useReconstructionStore((s) => s.reconstruction);
  const mediaLayer = useReconstructionStore((s) => s.mediaLayer);
  const urlError = useReconstructionStore((s) => s.urlError);
  const touchMode = useUIStore((s) => s.touchMode);
  const galleryCollapsed = useUIStore((s) => s.galleryCollapsed);
  const embedMode = useUIStore((s) => s.embedMode);

  const hasMedia = Boolean(
    mediaLayer && (getActiveMediaEntries(mediaLayer).length > 0 || mediaLayer.pendingVideos.length > 0),
  );

  return {
    data: {
      error,
      reconstruction,
      hasScene: Boolean(reconstruction || hasMedia),
      touchMode,
      galleryCollapsed,
      embedMode,
      // Failed shared links must expose the load page so users can sign in and retry.
      hasUrlLoadRequest: hasUrlToLoad() && !urlError,
    },
    actions: {
      setError,
      cancelLoading,
    },
  };
}
