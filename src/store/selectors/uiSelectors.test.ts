import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { useGuideStore } from '../stores/guideStore';
import { useNotificationStore } from '../stores/notificationStore';
import { useUIStore } from '../stores/uiStore';
import {
  showGuideTip,
  triggerResetView,
  useControlButtonState,
  useFooterBrandingState,
  useSetFps,
  useTouchMode,
} from './uiSelectors';

beforeEach(() => {
  useUIStore.setState(useUIStore.getInitialState(), true);
  useGuideStore.setState(useGuideStore.getInitialState(), true);
  useNotificationStore.getState().clearAll();
});

describe('uiSelectors', () => {
  it('triggerResetView increments viewResetTrigger', () => {
    const before = useUIStore.getState().viewResetTrigger;
    triggerResetView();
    expect(useUIStore.getState().viewResetTrigger).toBe(before + 1);
  });

  it('showGuideTip respects maxShows and emits notification', () => {
    expect(showGuideTip('tip-1', 'Tip message', 1)).toBe(true);
    expect(showGuideTip('tip-1', 'Tip message', 1)).toBe(false);
    expect(useNotificationStore.getState().notifications).toHaveLength(1);
  });

  it('exposes touchMode, setFps, control button, and footer branding state', () => {
    const touch = renderHook(useTouchMode);
    const setFps = renderHook(useSetFps);
    const button = renderHook(useControlButtonState);
    const footer = renderHook(useFooterBrandingState);

    expect(touch.result.current).toBe(false);
    expect(button.result.current).toEqual({ touchMode: false, contextMenuOpen: false });
    expect(footer.result.current.embedMode).toBe(false);

    act(() => {
      useUIStore.setState({ touchMode: true, embedMode: true, showContextMenuEditor: true });
      setFps.result.current(60);
    });
    expect(touch.result.current).toBe(true);
    expect(useUIStore.getState().fps).toBe(60);
    expect(button.result.current).toEqual({ touchMode: true, contextMenuOpen: true });
    expect(footer.result.current).toMatchObject({ touchMode: true, embedMode: true });
  });
});
