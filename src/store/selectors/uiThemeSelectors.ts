import { parseUITheme, useUITheme, type UITheme } from '../stores/uiThemeStore';

export { parseUITheme, type UITheme };

export function useUIThemeValue(): UITheme {
  return useUITheme((state) => state.theme);
}

export function useSetUITheme(): (theme: UITheme) => void {
  return useUITheme((state) => state.setTheme);
}
