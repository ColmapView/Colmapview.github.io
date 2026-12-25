import { afterEach, describe, expect, it } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useUITheme } from '../stores/uiThemeStore';
import { parseUITheme, useSetUITheme, useUIThemeValue } from './uiThemeSelectors';

describe('uiThemeSelectors', () => {
  afterEach(() => {
    localStorage.clear();
    useUITheme.setState({ theme: 'dark' });
  });

  it('reads and updates the UI theme through selector hooks', () => {
    const { result: value } = renderHook(() => useUIThemeValue());
    const { result: setTheme } = renderHook(() => useSetUITheme());

    expect(value.current).toBe('dark');
    act(() => {
      setTheme.current(parseUITheme('light'));
    });
    expect(value.current).toBe('light');
  });
});
