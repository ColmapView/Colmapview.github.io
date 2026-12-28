import { useReconstructionStore } from '../../store/stores/reconstructionStore';
import { getActiveMediaEntries } from '../../store/core/sceneLayers';
import { useImageMetricsStore } from '../../store/stores/imageMetricsStore';
import { useUIStore } from '../../store/stores/uiStore';

export interface StatusBarStoreFacade {
  urlLoading: ReturnType<typeof useReconstructionStore.getState>['urlLoading'];
  reconstruction: ReturnType<typeof useReconstructionStore.getState>['reconstruction'];
  wasmReconstruction: ReturnType<typeof useReconstructionStore.getState>['wasmReconstruction'];
  unposedPhotoCount: number;
  hasSplatFile: boolean;
  splatPsnrFrameReady: ReturnType<typeof useImageMetricsStore.getState>['splatPsnrFrameReady'];
  splatPsnrByImage: ReturnType<typeof useImageMetricsStore.getState>['splatPsnrMetrics'];
  fps: ReturnType<typeof useUIStore.getState>['fps'];
  autoHideButtons: ReturnType<typeof useUIStore.getState>['autoHideElements']['buttons'];
  isIdle: ReturnType<typeof useUIStore.getState>['isIdle'];
  showAutoHideEditor: ReturnType<typeof useUIStore.getState>['showAutoHideEditor'];
  /** Opens the shared keyboard-shortcuts / About panel (HotkeyHelpModal). */
  setShowHotkeyHelp: ReturnType<typeof useUIStore.getState>['setShowHotkeyHelp'];
}

export function useStatusBarStoreFacade(): StatusBarStoreFacade {
  const urlLoading = useReconstructionStore((s) => s.urlLoading);
  const reconstruction = useReconstructionStore((s) => s.reconstruction);
  const wasmReconstruction = useReconstructionStore((s) => s.wasmReconstruction);
  const mediaLayer = useReconstructionStore((s) => s.mediaLayer);
  const hasSplatFile = useReconstructionStore((s) => Boolean(s.loadedFiles?.splatFile));
  const splatPsnrFrameReady = useImageMetricsStore((s) => s.splatPsnrFrameReady);
  const splatPsnrByImage = useImageMetricsStore((s) => s.splatPsnrMetrics);
  const fps = useUIStore((s) => s.fps);
  const autoHideButtons = useUIStore((s) => s.autoHideElements.buttons);
  const isIdle = useUIStore((s) => s.isIdle);
  const showAutoHideEditor = useUIStore((s) => s.showAutoHideEditor);
  const setShowHotkeyHelp = useUIStore((s) => s.setShowHotkeyHelp);
  const unposedPhotoCount = !reconstruction && mediaLayer ? getActiveMediaEntries(mediaLayer).length : 0;

  return {
    urlLoading,
    reconstruction,
    wasmReconstruction,
    unposedPhotoCount,
    hasSplatFile,
    splatPsnrFrameReady,
    splatPsnrByImage,
    fps,
    autoHideButtons,
    isIdle,
    showAutoHideEditor,
    setShowHotkeyHelp,
  };
}
