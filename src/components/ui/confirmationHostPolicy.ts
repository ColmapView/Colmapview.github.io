import type { CSSProperties } from 'react';
import type { ConfirmationRequest } from '../../utils/confirmation';
import { Z_INDEX, floatingPanelStyles } from '../../theme';

type ConfirmationDialogSize = NonNullable<ConfirmationRequest['size']> | 'wide';

const BASE_CONFIRMATION_DIALOG_CLASS =
  `${floatingPanelStyles.surface} w-full p-4`;

const CONFIRMATION_DIALOG_MAX_WIDTH_PX: Record<ConfirmationDialogSize, number> = {
  compact: 340,
  default: 420,
  wide: 480,
};

export function getConfirmationOverlayStyle(): CSSProperties {
  return {
    zIndex: Z_INDEX.mouseTooltip + 1,
  };
}

export function getConfirmationDialogClass(size: ConfirmationDialogSize = 'default'): string {
  void size;
  return BASE_CONFIRMATION_DIALOG_CLASS;
}

export function getConfirmationDialogStyle(size: ConfirmationDialogSize = 'default'): CSSProperties {
  return {
    maxWidth: CONFIRMATION_DIALOG_MAX_WIDTH_PX[size],
  };
}
