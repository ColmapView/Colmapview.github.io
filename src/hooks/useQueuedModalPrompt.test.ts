import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useQueuedModalPrompt } from './useQueuedModalPrompt';

describe('useQueuedModalPrompt', () => {
  it('queues requests in FIFO order, resolves Escape with cancelValue, and cancels remaining on unmount', async () => {
    let registered: ((request: string) => Promise<string>) | null = null;
    let activeKeyHandler: ((event: KeyboardEvent) => void) | null = null;
    const registerHandler = vi.fn((handler: typeof registered) => {
      registered = handler;
    });
    const openDialog = vi.fn((handler: (event: KeyboardEvent) => void) => {
      activeKeyHandler = handler;
      return () => {
        if (activeKeyHandler === handler) {
          activeKeyHandler = null;
        }
      };
    });

    const { result, unmount } = renderHook(() =>
      useQueuedModalPrompt<string, string>({
        registerHandler,
        cancelValue: 'cancelled',
        openDialog,
        getFocusableElements: () => [],
      }),
    );

    expect(registered).not.toBeNull();

    let first!: Promise<string>;
    let second!: Promise<string>;
    let third!: Promise<string>;
    await act(async () => {
      first = registered!('first');
      second = registered!('second');
      third = registered!('third');
    });

    expect(result.current.pending?.request).toBe('first');

    act(() => {
      result.current.settle('accepted');
    });
    await expect(first).resolves.toBe('accepted');
    expect(result.current.pending?.request).toBe('second');

    act(() => {
      activeKeyHandler?.(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    });
    await expect(second).resolves.toBe('cancelled');
    expect(result.current.pending?.request).toBe('third');

    unmount();
    await expect(third).resolves.toBe('cancelled');
    expect(registered).toBeNull();
  });

  it('traps Tab focus between first and last focusable elements', async () => {
    let registered: ((request: string) => Promise<boolean>) | null = null;
    let activeKeyHandler: ((event: KeyboardEvent) => void) | null = null;
    const firstBtn = document.createElement('button');
    const lastBtn = document.createElement('button');
    document.body.append(firstBtn, lastBtn);
    const registerHandler = (handler: typeof registered) => {
      registered = handler;
    };
    const openDialog = (handler: (event: KeyboardEvent) => void) => {
      activeKeyHandler = handler;
      return () => {
        if (activeKeyHandler === handler) {
          activeKeyHandler = null;
        }
      };
    };
    const getFocusableElements = () => [firstBtn, lastBtn];

    try {
      const { result, unmount } = renderHook(() =>
        useQueuedModalPrompt<string, boolean>({
          registerHandler,
          cancelValue: false,
          openDialog,
          getFocusableElements,
        }),
      );

      let pending!: Promise<boolean>;
      await act(async () => {
        pending = registered!('prompt');
      });

      lastBtn.focus();
      const tabEvent = new KeyboardEvent('keydown', { key: 'Tab', cancelable: true });
      act(() => {
        activeKeyHandler?.(tabEvent);
      });
      expect(tabEvent.defaultPrevented).toBe(true);
      expect(firstBtn).toHaveFocus();

      const shiftTabEvent = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, cancelable: true });
      act(() => {
        activeKeyHandler?.(shiftTabEvent);
      });
      expect(shiftTabEvent.defaultPrevented).toBe(true);
      expect(lastBtn).toHaveFocus();

      act(() => {
        result.current.settle(true);
      });
      await expect(pending).resolves.toBe(true);
      unmount();
    } finally {
      firstBtn.remove();
      lastBtn.remove();
    }
  });
});
