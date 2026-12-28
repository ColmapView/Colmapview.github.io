import {
  applyTransformToData,
  usePointPickingStore,
  useReconstructionStore,
  useTransformStore,
  useUIStore,
  type PointPickingState,
  type TransformState,
  type UIState,
} from '../../../store';
import { selectHasPendingTransform } from '../shared/transformPanelViewModel';

export interface TransformPanelShellStoreFacade {
  hasReconstruction: boolean;
  hasPendingTransform: boolean;
  resetTransform: TransformState['resetTransform'];
  showGizmo: boolean;
  toggleGizmo: UIState['toggleGizmo'];
  isPicking: boolean;
  setPickingMode: PointPickingState['setPickingMode'];
  applyTransformToData: typeof applyTransformToData;
}

export interface TransformMoveTabStoreFacade {
  transform: TransformState['transform'];
  setTransform: TransformState['setTransform'];
}

/**
 * Outer Transform panel shell subscriptions. Subscribes only to derived booleans
 * (`hasPendingTransform`, `isPicking`, `hasReconstruction`) so per-frame gizmo
 * drags never re-render the shell, tabs, or footer.
 */
export function useTransformPanelShellStoreFacade(): TransformPanelShellStoreFacade {
  const hasReconstruction = useReconstructionStore((s) => s.reconstruction !== null);
  const hasPendingTransform = useTransformStore(selectHasPendingTransform);
  const resetTransform = useTransformStore((s) => s.resetTransform);
  const showGizmo = useUIStore((s) => s.showGizmo);
  const toggleGizmo = useUIStore((s) => s.toggleGizmo);
  const isPicking = usePointPickingStore((s) => s.pickingMode !== 'off');
  const setPickingMode = usePointPickingStore((s) => s.setPickingMode);

  return {
    hasReconstruction,
    hasPendingTransform,
    resetTransform,
    showGizmo,
    toggleGizmo,
    isPicking,
    setPickingMode,
    applyTransformToData,
  };
}

/**
 * Isolated transform-slider subscription for the Move tab so gizmo drags only
 * update the Move tab while it is mounted.
 */
export function useTransformMoveTabStoreFacade(): TransformMoveTabStoreFacade {
  const transform = useTransformStore((s) => s.transform);
  const setTransform = useTransformStore((s) => s.setTransform);

  return {
    transform,
    setTransform,
  };
}
