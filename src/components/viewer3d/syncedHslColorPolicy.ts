import { hexToHsl, hslToHex } from '../../utils/colorUtils';

interface HslColor {
  h: number;
  s: number;
  l: number;
}

function syncHslWithHex(currentHsl: HslColor, nextHex: string): HslColor {
  return hslToHex(currentHsl.h, currentHsl.s, currentHsl.l) !== nextHex
    ? hexToHsl(nextHex)
    : currentHsl;
}

export interface SyncedHslColorState {
  sourceHexColor: string;
  hsl: HslColor;
}

export type SyncedHslColorAction =
  | { type: 'sync-source'; hexColor: string }
  | { type: 'set-local'; hsl: HslColor };

export function createSyncedHslColorState(hexColor: string): SyncedHslColorState {
  return {
    sourceHexColor: hexColor,
    hsl: hexToHsl(hexColor),
  };
}

export function getSourceSyncedHslColorState(
  state: SyncedHslColorState,
  hexColor: string
): SyncedHslColorState {
  if (state.sourceHexColor === hexColor) {
    return state;
  }

  return {
    sourceHexColor: hexColor,
    hsl: syncHslWithHex(state.hsl, hexColor),
  };
}

export function getLocallyEditedHslColorState(
  state: SyncedHslColorState,
  hsl: HslColor
): SyncedHslColorState {
  return {
    ...state,
    hsl,
  };
}

export function syncedHslColorReducer(
  state: SyncedHslColorState,
  action: SyncedHslColorAction
): SyncedHslColorState {
  if (action.type === 'sync-source') {
    return getSourceSyncedHslColorState(state, action.hexColor);
  }

  return getLocallyEditedHslColorState(state, action.hsl);
}

export function getHexForHslColor(hsl: HslColor): string {
  return hslToHex(hsl.h, hsl.s, hsl.l);
}
