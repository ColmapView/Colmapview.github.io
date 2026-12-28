import { memo, useId, type WheelEvent } from 'react';
import { controlPanelStyles, inputStyles } from '../../../theme';
import { ToggleSwitch } from '../../ui/ToggleSwitch';
import { useKeyHintLabel } from './keyboardHintsContext';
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
      <span className="text-ds-secondary text-sm flex-1 min-w-0">{label}</span>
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
  labelAutoWidth?: boolean;
  labelClassName?: string;
}

export function SelectRow<T extends string>({
  label: rawLabel,
  value,
  onChange,
  options,
  disabled,
  wrapLabel = false,
  labelAutoWidth = false,
  labelClassName: customLabelClassName,
}: SelectRowProps<T>) {
  const label = useKeyHintLabel(rawLabel);
  const id = useId();
  const handleWheel = (e: WheelEvent) => {
    e.preventDefault();
    const nextValue = getNextSelectRowValue(options, value, e.deltaY);
    if (nextValue !== null) {
      onChange(nextValue);
    }
  };

  const labelClassName = customLabelClassName
    ?? (labelAutoWidth
      ? 'text-ds-secondary text-sm whitespace-nowrap flex-shrink-0'
      : styles.label);

  return (
    <div className={styles.row} onWheel={disabled ? undefined : handleWheel}>
      <label htmlFor={id} className={labelClassName} style={wrapLabel ? { whiteSpace: 'normal' } : undefined}>{label}</label>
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
