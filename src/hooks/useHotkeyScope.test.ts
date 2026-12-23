import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useUIStore } from '../store';
import { registerOpenModal } from '../utils/modalDialog';
import { useHotkeyScope } from './useHotkeyScope';

const enableScope = vi.fn();
const disableScope = vi.fn();

vi.mock('react-hotkeys-hook', () => ({
  useHotkeysContext: () => ({
    enableScope,
    disableScope,
  }),
}));

describe('useHotkeyScope', () => {
  beforeEach(() => {
    enableScope.mockReset();
    disableScope.mockReset();
    useUIStore.setState({ imageDetailId: null });
  });

  it('enables viewer scope when no modal or image detail is open', () => {
    const { result } = renderHook(() => useHotkeyScope());

    expect(result.current.isModalOpen).toBe(false);
    expect(disableScope).toHaveBeenCalledWith('modal');
    expect(enableScope).toHaveBeenCalledWith('viewer');
  });

  it('disables viewer scope and enables modal scope when image detail is open', () => {
    useUIStore.setState({ imageDetailId: 7 });
    const { result } = renderHook(() => useHotkeyScope());

    expect(result.current.isModalOpen).toBe(true);
    expect(disableScope).toHaveBeenCalledWith('viewer');
    expect(enableScope).toHaveBeenCalledWith('modal');
  });

  it('disables viewer and modal scopes while a registered modal dialog is open', () => {
    const { result } = renderHook(() => useHotkeyScope());
    enableScope.mockReset();
    disableScope.mockReset();

    let closeFirst!: () => void;
    let closeSecond!: () => void;
    act(() => {
      closeFirst = registerOpenModal();
      closeSecond = registerOpenModal();
    });

    expect(result.current.isModalOpen).toBe(true);
    expect(disableScope).toHaveBeenCalledWith('viewer');
    expect(disableScope).toHaveBeenCalledWith('modal');
    expect(enableScope).not.toHaveBeenCalledWith('viewer');

    enableScope.mockReset();
    disableScope.mockReset();
    act(() => {
      closeFirst();
    });
    expect(result.current.isModalOpen).toBe(true);
    expect(enableScope).not.toHaveBeenCalledWith('viewer');

    act(() => {
      closeSecond();
    });
    expect(result.current.isModalOpen).toBe(false);
    expect(enableScope).toHaveBeenCalledWith('viewer');
  });
});
