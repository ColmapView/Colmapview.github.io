import type { PanelTabItem } from '../shared/ControlComponents';

export type ReconstructTab = 'sfm' | 'refine' | '3dgs';

export interface ReconstructTabsOptions {
  sfmAvailable: boolean;
  trainingAvailable: boolean;
  hasSparseModel: boolean;
  canExtend: boolean;
  unregisteredCount: number;
}

export function buildReconstructTabs({
  sfmAvailable,
  trainingAvailable,
  hasSparseModel,
  canExtend,
  unregisteredCount,
}: ReconstructTabsOptions): PanelTabItem<ReconstructTab>[] {
  const hasWebGpu = typeof navigator !== 'undefined' && 'gpu' in navigator && navigator.gpu != null;
  return [
    {
      id: 'sfm',
      label: 'SfM',
      disabled: !sfmAvailable,
      activeDot: canExtend,
      title: !sfmAvailable
        ? 'Add at least 2 photos to reconstruct camera poses'
        : canExtend
          ? `SfM — ${unregisteredCount} unregistered photo${unregisteredCount === 1 ? '' : 's'} ready to extend`
          : 'Structure from Motion pose estimation',
    },
    {
      id: 'refine',
      label: 'Refine',
      disabled: !hasSparseModel,
      title: hasSparseModel
        ? 'Refine camera poses and 3D points with bundle adjustment'
        : 'Reconstruct or load camera poses first',
    },
    {
      id: '3dgs',
      label: '3DGS',
      disabled: !trainingAvailable,
      title: trainingAvailable
        ? 'Train 3D Gaussian Splats'
        : !hasSparseModel
          ? 'Reconstruct or load camera poses first'
          : !hasWebGpu
            ? 'WebGPU is required for 3DGS training'
            : '3DGS training unavailable',
    },
  ];
}

export function resolveEffectiveReconstructTab(
  activeTab: ReconstructTab,
  tabs: readonly PanelTabItem<ReconstructTab>[],
): ReconstructTab {
  if (tabs.some((tab) => tab.id === activeTab && !tab.disabled)) return activeTab;
  return tabs.find((tab) => !tab.disabled)?.id ?? 'sfm';
}
