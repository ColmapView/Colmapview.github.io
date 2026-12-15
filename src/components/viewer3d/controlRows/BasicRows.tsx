import { memo, useId, type WheelEvent } from 'react';
import { controlPanelStyles, inputStyles } from '../../../theme';
import { ToggleSwitch } from '../../ui/ToggleSwitch';
import { useKeyHintLabel } from '../keyboardHintsContext';
import {
  getNextSelectRowValue,
  getSelectRowOptionValue,
  getToggledRowValue,
  type SelectRowOption,
} from './basicRowsPolicy';

const styles = controlPanelStyles;

export interface ToggleRowProps {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}

export const ToggleRow = memo(function ToggleRow({ label: rawLabel, checked, disabled, onChange }: ToggleRowProps) {
  const label = useKeyHintLabel(rawLabel);
  return (
    <label className={styles.row}>
      <span className={styles.label}>{label}</span>
      <span className="flex-1" />
      <ToggleSwitch ariaLabel={label} checked={checked} disabled={disabled} onChange={() => onChange(getToggledRowValue(checked))} size="sm" />
    </label>
  );
});

export interface SelectRowProps<T extends string = string> {
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: readonly SelectRowOption<T>[];
  disabled?: boolean;
  wrapLabel?: boolean;
}

export function SelectRow<T extends string>({ label: rawLabel, value, onChange, options, disabled, wrapLabel = false }: SelectRowProps<T>) {
  const label = useKeyHintLabel(rawLabel);
  const id = useId();
  const handleWheel = (e: WheelEvent) => {
    e.preventDefault();
    const nextValue = getNextSelectRowValue(options, value, e.deltaY);
    if (nextValue !== null) {
      onChange(nextValue);
    }
  };

  return (
    <div className={styles.row} onWheel={disabled ? undefined : handleWheel}>
      <label htmlFor={id} className={styles.label} style={wrapLabel ? { whiteSpace: 'normal' } : undefined}>{label}</label>
      <select
        id={id}
        value={value}
        disabled={disabled}
        onChange={(e) => {
          const nextValue = getSelectRowOptionValue(options, e.target.value);
          if (nextValue !== null) {
            onChange(nextValue);
          }
        }}
        className={disabled ? `${styles.selectRight} ${inputStyles.disabled}` : styles.selectRight}
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>{opt.label}</option>
        ))}
      </select>
    </div>
  );
}
