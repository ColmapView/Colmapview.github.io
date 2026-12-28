import { useMemo } from 'react';
import { useUIStore } from '../../store';
import type { MatchesDisplayMode } from '../../store/core/types';

export interface MatchesNodeActions {
  setVisible: (visible: boolean) => void;
  setDisplayMode: (mode: MatchesDisplayMode) => void;
  setOpacity: (opacity: number) => void;
  setColor: (color: string) => void;
  setLineWidth: (lineWidth: number) => void;
  toggleVisible: () => void;
}

export function useMatchesNodeActions(): MatchesNodeActions {
  return useMemo(
    () => ({
      setVisible: (v) => useUIStore.getState().setShowMatches(v),
      setDisplayMode: (m) => useUIStore.getState().setMatchesDisplayMode(m),
      setOpacity: (o) => useUIStore.getState().setMatchesOpacity(o),
      setColor: (c) => useUIStore.getState().setMatchesColor(c),
      setLineWidth: (w) => useUIStore.getState().setMatchesLineWidth(w),
      toggleVisible: () => useUIStore.getState().toggleMatches(),
    }),
    []
  );
}
