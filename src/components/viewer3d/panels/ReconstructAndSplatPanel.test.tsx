import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SFM_SETTINGS, computeDetectFingerprint } from '../../../sfm/settings';
import { DEFAULT_TRAINING_SETTINGS } from '../../../splat/training/settings';
import type { SfmSessionLayer } from '../../../store/core/sceneLayers';
import {
  ReconstructAndSplatPanel,
  type ReconstructAndSplatPanelProps,
} from './ReconstructAndSplatPanel';
import {
  buildReconstructTabs,
  resolveEffectiveReconstructTab,
} from './reconstructPanelViewModel';

afterEach(cleanup);

function makeSession(): SfmSessionLayer {
  return {
    opfsDirectoryName: 'dir',
    detectSettingsFingerprint: computeDetectFingerprint(DEFAULT_SFM_SETTINGS),
    settings: DEFAULT_SFM_SETTINGS,
    uuidToPath: new Map(),
    pathToUuid: new Map(),
    baseSnapshot: null,
    secondaryModels: [],
    extendable: true,
  };
}

function withMockGpu(fn: () => void) {
  const originalGpu = Object.getOwnPropertyDescriptor(navigator, 'gpu');
  Object.defineProperty(navigator, 'gpu', { value: {}, configurable: true });
  try {
    fn();
  } finally {
    if (originalGpu) {
      Object.defineProperty(navigator, 'gpu', originalGpu);
    } else {
      delete (navigator as { gpu?: unknown }).gpu;
    }
  }
}

function renderPanel(overrides: Partial<ReconstructAndSplatPanelProps> = {}) {
  const props: ReconstructAndSplatPanelProps = {
    activeTab: '3dgs',
    sfmAvailable: true,
    trainingAvailable: true,
    hasSparseModel: true,
    canExtend: false,
    unregisteredCount: 0,
    sfmBusy: false,
    trainingBusy: false,
    onOneClick3dgs: vi.fn(),
    onRefineKeystone: vi.fn(),
    sfmPanelProps: {
      settings: DEFAULT_SFM_SETTINGS,
      onSettingsChange: vi.fn(),
      job: null,
      loading: false,
      sfmSessionLayer: null,
      isImportedSparseModel: false,
      unregisteredCount: 0,
      secondaryModelCount: 0,
      onRun: vi.fn(),
      onCancel: vi.fn(),
      onSwitchComponent: vi.fn(),
    },
    trainingPanelProps: {
      settings: { ...DEFAULT_TRAINING_SETTINGS },
      onSettingsChange: vi.fn(),
      job: null,
      loading: false,
      onTrain: vi.fn(),
      onCancel: vi.fn(),
    },
    ...overrides,
  };
  return { ...render(<ReconstructAndSplatPanel {...props} />), props };
}

describe('ReconstructAndSplatPanel', () => {
  it('builds SfM, Refine, and 3DGS tabs with disabled states and extend dot', () => {
    const unposedTabs = buildReconstructTabs({
      sfmAvailable: true,
      trainingAvailable: false,
      hasSparseModel: false,
      canExtend: false,
      unregisteredCount: 0,
    });
    expect(unposedTabs.map((t) => ({ id: t.id, label: t.label, disabled: t.disabled }))).toEqual([
      { id: 'sfm', label: 'SfM', disabled: false },
      { id: 'refine', label: 'Refine', disabled: true },
      { id: '3dgs', label: '3DGS', disabled: true },
    ]);
    expect(resolveEffectiveReconstructTab('3dgs', unposedTabs)).toBe('sfm');

    const extendableTabs = buildReconstructTabs({
      sfmAvailable: true,
      trainingAvailable: true,
      hasSparseModel: true,
      canExtend: true,
      unregisteredCount: 5,
    });
    expect(extendableTabs.map((t) => ({ id: t.id, disabled: t.disabled, activeDot: t.activeDot }))).toEqual([
      { id: 'sfm', disabled: false, activeDot: true },
      { id: 'refine', disabled: false, activeDot: undefined },
      { id: '3dgs', disabled: false, activeDot: undefined },
    ]);
  });

  it('shows one-click Reconstruct & Train 3DGS alongside Reconstruct poses in SfM tab for unposed datasets', () => {
    withMockGpu(() => {
      const { props } = renderPanel({
        activeTab: 'sfm',
        hasSparseModel: false,
        trainingAvailable: false,
      });

      expect(screen.queryByRole('combobox', { name: 'Step' })).toBeNull();
      const oneClick = screen.getByTestId('reconstruct-one-click-3dgs-btn');
      expect(oneClick).toHaveTextContent('Reconstruct & Train 3DGS');
      fireEvent.click(oneClick);
      expect(props.onOneClick3dgs).toHaveBeenCalledTimes(1);

      const sfmBtn = screen.getByTestId('sfm-reconstruct-btn');
      expect(sfmBtn).toHaveTextContent('Reconstruct poses');
      fireEvent.click(sfmBtn);
      expect(props.sfmPanelProps.onRun).toHaveBeenCalledWith('fresh');
    });
  });

  it('offers Extend (+N), Re-run poses, and one-click Extend & Train 3DGS on extendable models and Keystone on Refine tab', () => {
    withMockGpu(() => {
      const session = makeSession();
      const { props, rerender } = renderPanel({
        activeTab: 'sfm',
        canExtend: true,
        unregisteredCount: 5,
        sfmPanelProps: {
          settings: DEFAULT_SFM_SETTINGS,
          onSettingsChange: vi.fn(),
          job: null,
          loading: false,
          sfmSessionLayer: session,
          isImportedSparseModel: false,
          unregisteredCount: 5,
          secondaryModelCount: 0,
          onRun: vi.fn(),
          onCancel: vi.fn(),
          onSwitchComponent: vi.fn(),
        },
      });

      fireEvent.click(screen.getByTestId('sfm-extend-btn'));
      expect(props.sfmPanelProps.onRun).toHaveBeenCalledWith('extend');
      fireEvent.click(screen.getByTestId('sfm-rerun-fresh-btn'));
      expect(props.sfmPanelProps.onRun).toHaveBeenCalledWith('fresh');
      expect(screen.getByTestId('reconstruct-one-click-3dgs-btn')).toHaveTextContent('Extend & Train 3DGS');

      rerender(
        <ReconstructAndSplatPanel
          {...props}
          activeTab="refine"
          canExtend={true}
          unregisteredCount={5}
        />,
      );
      fireEvent.click(screen.getByTestId('sfm-keystone-refine-btn'));
      expect(props.onRefineKeystone).toHaveBeenCalledTimes(1);
      expect(screen.getByRole('link', { name: 'Keystone' })).toHaveAttribute(
        'href',
        'https://github.com/sithu31296/keystone',
      );
    });
  });

  it('shows cancel controls while SfM or training is running', () => {
    const { props, rerender } = renderPanel({
      sfmBusy: true,
      sfmPanelProps: {
        settings: DEFAULT_SFM_SETTINGS,
        onSettingsChange: vi.fn(),
        job: {
          status: 'running',
          mode: 'fresh',
          progress: { stage: 'matching', label: 'Matching features', completed: 1, total: 2 },
        },
        loading: true,
        sfmSessionLayer: null,
        isImportedSparseModel: false,
        unregisteredCount: 0,
        secondaryModelCount: 0,
        onRun: vi.fn(),
        onCancel: vi.fn(),
        onSwitchComponent: vi.fn(),
      },
    });

    expect(screen.getByRole('button', { name: 'Cancel reconstruction' })).toBeInTheDocument();

    rerender(
      <ReconstructAndSplatPanel
        {...props}
        sfmBusy={false}
        trainingBusy={true}
        trainingPanelProps={{
          ...props.trainingPanelProps,
          job: {
            status: 'running',
            progress: { stage: 'Training', completed: 10, total: 100, loss: 0.1 },
          },
        }}
      />,
    );
    expect(screen.getByRole('button', { name: 'Cancel training' })).toBeInTheDocument();
  });

  it('keeps pending videos and multi-component switcher accessible on SfM and 3DGS tabs', () => {
    const { props, rerender } = renderPanel({
      activeTab: 'sfm',
      hasSparseModel: false,
      trainingAvailable: false,
      sfmPanelProps: {
        settings: DEFAULT_SFM_SETTINGS,
        onSettingsChange: vi.fn(),
        job: null,
        loading: false,
        sfmSessionLayer: null,
        isImportedSparseModel: false,
        unregisteredCount: 0,
        secondaryModelCount: 0,
        pendingVideos: [{ path: 'clip.mp4' as never, name: 'clip.mp4' }],
        onRun: vi.fn(),
        onCancel: vi.fn(),
        onSwitchComponent: vi.fn(),
      },
    });
    expect(screen.getByTestId('sfm-pending-video-extract-btn')).toHaveTextContent('Extract clip.mp4');

    rerender(
      <ReconstructAndSplatPanel
        {...props}
        activeTab="3dgs"
        hasSparseModel
        trainingAvailable
        sfmPanelProps={{
          ...props.sfmPanelProps,
          secondaryModelCount: 2,
          sfmSessionLayer: makeSession(),
        }}
      />,
    );
    expect(screen.getByRole('button', { name: 'Switch component (3)' })).toBeInTheDocument();
    expect(screen.getByTestId('sfm-pending-video-extract-btn')).toBeInTheDocument();
  });

  it('displays Step 1/2 and Step 2/2 badges during chained Poses + 3DGS runs', () => {
    const { props, rerender } = renderPanel({
      sfmBusy: true,
      pipelineChained: true,
      sfmPanelProps: {
        settings: DEFAULT_SFM_SETTINGS,
        onSettingsChange: vi.fn(),
        job: {
          status: 'running',
          mode: 'fresh',
          progress: { stage: 'matching', label: 'Matching', completed: 1, total: 2 },
        },
        loading: true,
        sfmSessionLayer: null,
        isImportedSparseModel: false,
        unregisteredCount: 0,
        secondaryModelCount: 0,
        onRun: vi.fn(),
        onCancel: vi.fn(),
        onSwitchComponent: vi.fn(),
      },
    });
    expect(screen.getByTestId('pipeline-step-badge')).toHaveTextContent('Step 1/2 · Poses');

    rerender(
      <ReconstructAndSplatPanel
        {...props}
        sfmBusy={false}
        trainingBusy={true}
        pipelineChained={true}
        trainingPanelProps={{
          ...props.trainingPanelProps,
          job: {
            status: 'running',
            progress: { stage: 'Training', completed: 10, total: 100, loss: 0.1 },
          },
        }}
      />,
    );
    expect(screen.getByTestId('pipeline-step-badge')).toHaveTextContent('Step 2/2 · 3DGS');
  });

  it('displays last refine timing breakdown on the Refine tab', () => {
    renderPanel({
      activeTab: 'refine',
      lastRefineTiming: {
        totalMs: 3200,
        stages: [
          { label: 'Hydrate', durationMs: 400 },
          { label: 'Refine', durationMs: 2500 },
          { label: 'Commit', durationMs: 300 },
        ],
      },
    });
    expect(screen.getByTestId('refine-last-timing')).toHaveTextContent('Last refine: 3.2s');
    expect(screen.getByTestId('refine-last-timing')).toHaveTextContent('Hydrate 0.4s · Refine 2.5s · Commit 0.3s');
  });
});
