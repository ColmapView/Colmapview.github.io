import { usePointPickingStore } from '../../store';

export function useShowDistanceModal(): boolean {
  return usePointPickingStore((s) => s.showDistanceModal);
}
