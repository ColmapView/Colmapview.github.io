import { useGuideStore } from '../stores/guideStore';
import { useUIStore, type UIState } from '../stores/uiStore';

export function triggerResetView(): void {
  useUIStore.getState().resetView();
}

export function showGuideTip(tipId: string, message: string, maxShows?: number): boolean {
  return useGuideStore.getState().showTip(tipId, message, maxShows);
}

export function useTouchMode(): boolean {
  return useUIStore((s) => s.touchMode);
}

export function useSetFps(): UIState['setFps'] {
  return useUIStore((s) => s.setFps);
}

export interface ControlButtonUiState {
  touchMode: boolean;
  contextMenuOpen: boolean;
}

export function useControlButtonState(): ControlButtonUiState {
  const touchMode = useUIStore((s) => s.touchMode);
  const contextMenuOpen = useUIStore((s) => s.contextMenuPosition !== null || s.showContextMenuEditor);
  return { touchMode, contextMenuOpen };
}

export interface FooterBrandingUiState {
  autoHideButtons: boolean;
  embedMode: boolean;
  touchMode: boolean;
}

export function useFooterBrandingState(): FooterBrandingUiState {
  const autoHideButtons = useUIStore((s) => s.autoHideElements.buttons);
  const embedMode = useUIStore((s) => s.embedMode);
  const touchMode = useUIStore((s) => s.touchMode);
  return { autoHideButtons, embedMode, touchMode };
}
