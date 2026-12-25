import { useId } from 'react';
import { controlPanelStyles } from '../../theme';
import { parseUITheme, useSetUITheme, useUIThemeValue } from '../../store/selectors/uiThemeSelectors';

export function ThemeSelect() {
  const id = useId();
  const theme = useUIThemeValue();
  const setTheme = useSetUITheme();
  return (
    <div className={controlPanelStyles.row}>
      <label htmlFor={id} className={controlPanelStyles.label}>Theme</label>
      <select id={id} className={controlPanelStyles.selectRight} value={theme}
        onChange={event => setTheme(parseUITheme(event.target.value))}>
        <option value="dark">Dark</option>
        <option value="light">Light</option>
        <option value="system">System</option>
      </select>
    </div>
  );
}
