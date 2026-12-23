import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SFM_SETTINGS, computeDetectFingerprint } from '../../../sfm/settings';
import { useNotificationStore } from '../../../store/stores/notificationStore';
import type { SfmSessionLayer } from '../../../store/sceneLayers';
import type { VfsPath } from '../../../vfs/types';
import { clearPendingTrainingTrigger, subscribeOpenAndStartTraining } from '../trainingTrigger';
import { SfmPanel, type SfmPanelProps } from './SfmPanel';

const extractPendingVideoMock = vi.hoisted(() => vi.fn<(path: VfsPath) => Promise<void>>(async () => undefined));
const dismissPendingVideoMock = vi.hoisted(() => vi.fn<(path: VfsPath) => void>());

vi.mock('../../../dataset/sceneMediaActions', () => ({
  extractPendingVideoFromCurrentScene: extractPendingVideoMock,
  dismissPendingVideoFromCurrentScene: dismissPendingVideoMock,
}));

afterEach(() => {
  cleanup();
  clearPendingTrainingTrigger();
  extractPendingVideoMock.mockClear();
  dismissPendingVideoMock.mockClear();
  useNotificationStore.setState({ notifications: [] });
});

function makeSession(overrides: Partial<SfmSessionLayer> = {}): SfmSessionLayer {
  return {
    opfsDirectoryName: 'dir',
    detectSettingsFingerprint: computeDetectFingerprint(DEFAULT_SFM_SETTINGS),
    settings: DEFAULT_SFM_SETTINGS,
    uuidToPath: new Map(),
    pathToUuid: new Map(),
    baseSnapshot: null,
    secondaryModels: [],
    extendable: true,
    ...overrides,
  };
}

function renderPanel(overrides: Partial<SfmPanelProps> = {}) {
  const props: SfmPanelProps = {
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
    ...overrides,
  };
  return { ...render(<SfmPanel {...props} />), props };
}

describe('SfmPanel', () => {
  it('renders all 4 setting dropdowns and forwards changes', () => {
    const { props } = renderPanel();

    fireEvent.change(screen.getByRole('combobox', { name: 'Max image size' }), {
      target: { value: '2048' },
    });
    expect(props.onSettingsChange).toHaveBeenCalledWith({
      ...DEFAULT_SFM_SETTINGS,
      maxImageSize: 2048,
    });

    fireEvent.change(screen.getByRole('combobox', { name: 'Pairing' }), {
      target: { value: 'exhaustive' },
    });
    expect(props.onSettingsChange).toHaveBeenCalledWith({
      ...DEFAULT_SFM_SETTINGS,
      pairing: 'exhaustive',
    });

    fireEvent.change(screen.getByRole('combobox', { name: 'Grouping' }), {
      target: { value: 'shared' },
    });
    expect(props.onSettingsChange).toHaveBeenCalledWith({
      ...DEFAULT_SFM_SETTINGS,
      cameraGrouping: 'shared',
    });

    fireEvent.change(screen.getByRole('combobox', { name: 'Lens model' }), {
      target: { value: 'opencv' },
    });
    expect(props.onSettingsChange).toHaveBeenCalledWith({
      ...DEFAULT_SFM_SETTINGS,
      lensModel: 'opencv',
    });

    expect(screen.getByText(/Inspired by/)).toBeInTheDocument();
    const link = screen.getByRole('link', { name: 'WebSfM' });
    expect(link).toHaveAttribute('href', 'https://github.com/fdahle/websfm');
    const keystoneLink = screen.getByRole('link', { name: 'Keystone' });
    expect(keystoneLink).toHaveAttribute('href', 'https://github.com/sithu31296/keystone');
  });

  it('shows Reconstruct 3D for fresh unposed datasets', () => {
    const { props } = renderPanel();
    const button = screen.getByRole('button', { name: 'Reconstruct 3D' });
    fireEvent.click(button);
    expect(props.onRun).toHaveBeenCalledWith('fresh');
  });

  it('shows Extend model primary and Re-run from scratch secondary when extendable', () => {
    const { props } = renderPanel({
      sfmSessionLayer: makeSession(),
      unregisteredCount: 4,
    });
    fireEvent.click(screen.getByRole('button', { name: 'Extend model (+4)' }));
    expect(props.onRun).toHaveBeenCalledWith('extend');

    fireEvent.click(screen.getByRole('button', { name: 'Re-run from scratch' }));
    expect(props.onRun).toHaveBeenCalledWith('fresh');
  });

  it('warns inline when session cannot be extended and only offers fresh re-run', () => {
    renderPanel({
      sfmSessionLayer: makeSession({
        extendable: false,
        nonExtendableReason: 'Model edited externally.',
      }),
      unregisteredCount: 3,
    });
    expect(screen.getByText('Model edited externally.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Extend model/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Re-run from scratch' })).toBeInTheDocument();
  });

  it('explains why imported sparse models must be reconstructed from scratch', () => {
    renderPanel({ isImportedSparseModel: true });
    expect(
      screen.getByText('Existing model has no cached SfM descriptors; running SfM will reconstruct from scratch.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Re-run from scratch' })).toBeInTheDocument();
  });

  it('renders Switch component button and active component label when secondary models exist', () => {
    const { props } = renderPanel({
      secondaryModelCount: 2,
      sfmSessionLayer: makeSession({ activeComponentIndex: 2 }),
    });
    expect(screen.getByTestId('sfm-active-component')).toHaveTextContent('Active: Component 2 of 3');
    const button = screen.getByRole('button', { name: 'Switch component (3)' });
    fireEvent.click(button);
    expect(props.onSwitchComponent).toHaveBeenCalledTimes(1);
  });

  it('surfaces pendingVideos with path disambiguation, dismiss, and error toast on failure', async () => {
    const pathA = 'a/clip.mp4' as VfsPath;
    const pathB = 'b/clip.mp4' as VfsPath;
    extractPendingVideoMock.mockRejectedValueOnce(new Error('VFS unreadable'));

    renderPanel({
      pendingVideos: [
        { path: pathA, name: 'clip.mp4' },
        { path: pathB, name: 'clip.mp4' },
      ],
    });

    const extractButtons = screen.getAllByTestId('sfm-pending-video-extract-btn');
    expect(extractButtons[0]).toHaveTextContent('Extract a/clip.mp4');
    expect(extractButtons[1]).toHaveTextContent('Extract b/clip.mp4');
    expect(extractButtons[0]).not.toHaveClass('text-xs');

    fireEvent.click(extractButtons[0]);
    await waitFor(() => {
      expect(useNotificationStore.getState().notifications.some((n) => n.message.includes('VFS unreadable'))).toBe(true);
    });

    const dismissButtons = screen.getAllByTestId('sfm-pending-video-dismiss-btn');
    expect(dismissButtons[1]).not.toHaveClass('hover-ds-tertiary');
    fireEvent.click(dismissButtons[1]);
    expect(dismissPendingVideoMock).toHaveBeenCalledWith(pathB);
  });

  it('renders progress stats and Cancel button while running', () => {
    const { props } = renderPanel({
      job: {
        status: 'running',
        mode: 'fresh',
        progress: {
          stage: 'reconstructing',
          label: 'Running incremental SfM',
          completed: 3,
          total: 4,
          registeredCameras: 3,
          sparsePoints: 1200,
        },
      },
    });
    expect(screen.getByRole('status')).toHaveTextContent('Running incremental SfM');
    expect(screen.getByText('75%')).toBeInTheDocument();
    expect(screen.getByText('1,200')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel reconstruction' }));
    expect(props.onCancel).toHaveBeenCalledTimes(1);
  });

  it('renders alert on failure and disables buttons while loading', () => {
    renderPanel({
      loading: true,
      job: { status: 'failed', message: 'Worker crashed' },
    });
    expect(screen.getByRole('alert')).toHaveTextContent('Worker crashed');
    expect(screen.getByRole('button', { name: 'Reconstruct 3D' })).toBeDisabled();
  });

  it('shows Refine poses (Keystone) and Train 3DGS buttons when a sparse model is present', () => {
    const originalGpu = Object.getOwnPropertyDescriptor(navigator, 'gpu');
    Object.defineProperty(navigator, 'gpu', { value: {}, configurable: true });
    const onRefineKeystone = vi.fn();
    const onTrainTrigger = vi.fn();
    const unsub = subscribeOpenAndStartTraining(onTrainTrigger);

    try {
      renderPanel({ hasSparseModel: true, onRefineKeystone });

      fireEvent.click(screen.getByTestId('sfm-keystone-refine-btn'));
      expect(onRefineKeystone).toHaveBeenCalledTimes(1);

      fireEvent.click(screen.getByTestId('sfm-train-3dgs-btn'));
      expect(onTrainTrigger).toHaveBeenCalledTimes(1);
    } finally {
      unsub();
      if (originalGpu) {
        Object.defineProperty(navigator, 'gpu', originalGpu);
      } else {
        delete (navigator as { gpu?: unknown }).gpu;
      }
    }
  });
});
