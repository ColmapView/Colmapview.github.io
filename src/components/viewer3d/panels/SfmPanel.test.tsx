import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SFM_SETTINGS, computeDetectFingerprint } from '../../../sfm/settings';
import { useNotificationStore } from '../../../store/core/notificationStore';
import type { SfmSessionLayer } from '../../../store/core/sceneLayers';
import type { VfsPath } from '../../../vfs/types';
import { SfmPanel, type SfmPanelProps } from './SfmPanel';

const extractPendingVideoMock = vi.hoisted(() => vi.fn<(path: VfsPath) => Promise<void>>(async () => undefined));
const dismissPendingVideoMock = vi.hoisted(() => vi.fn<(path: VfsPath) => void>());

vi.mock('../../../dataset/sceneMediaActions', () => ({
  extractPendingVideoFromCurrentScene: extractPendingVideoMock,
  dismissPendingVideoFromCurrentScene: dismissPendingVideoMock,
}));

afterEach(() => {
  cleanup();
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
  it('renders Resolution at top level and Pairing/Grouping/Lens inside collapsed Advanced', () => {
    const { props } = renderPanel();

    fireEvent.change(screen.getByRole('combobox', { name: 'Resolution' }), {
      target: { value: '2048' },
    });
    expect(props.onSettingsChange).toHaveBeenCalledWith({
      ...DEFAULT_SFM_SETTINGS,
      maxImageSize: 2048,
    });

    const details = screen.getByTestId('sfm-advanced-section') as HTMLDetailsElement;
    expect(details.open).toBe(false);
    fireEvent.click(screen.getByText('Advanced'));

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

    fireEvent.change(screen.getByRole('combobox', { name: 'Lens' }), {
      target: { value: 'opencv' },
    });
    expect(props.onSettingsChange).toHaveBeenCalledWith({
      ...DEFAULT_SFM_SETTINGS,
      lensModel: 'opencv',
    });

    expect(screen.getByText(/Inspired by/)).toBeInTheDocument();
    const link = screen.getByRole('link', { name: 'WebSfM' });
    expect(link).toHaveAttribute('href', 'https://github.com/fdahle/websfm');
  });

  it('shows Reconstruct poses for fresh unposed datasets', () => {
    const { props } = renderPanel();
    fireEvent.click(screen.getByRole('button', { name: 'Reconstruct poses' }));
    expect(props.onRun).toHaveBeenCalledWith('fresh');
  });

  it('honors mode="extend" and mode="fresh" CTAs', () => {
    const { props, rerender } = renderPanel({
      mode: 'extend',
      sfmSessionLayer: makeSession(),
      unregisteredCount: 4,
    });
    fireEvent.click(screen.getByRole('button', { name: 'Extend (+4)' }));
    expect(props.onRun).toHaveBeenCalledWith('extend');
    fireEvent.click(screen.getByTestId('sfm-rerun-fresh-btn'));
    expect(props.onRun).toHaveBeenLastCalledWith('fresh');

    rerender(
      <SfmPanel
        {...props}
        mode="fresh"
        sfmSessionLayer={makeSession()}
        unregisteredCount={4}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Re-run poses' }));
    expect(props.onRun).toHaveBeenLastCalledWith('fresh');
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
    expect(screen.queryByRole('button', { name: /Extend/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Re-run poses' })).toBeInTheDocument();
  });

  it('shows concise note for imported sparse models without cached descriptors', () => {
    renderPanel({ isImportedSparseModel: true });
    expect(screen.getByText('Reconstructs poses from scratch.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Re-run poses' })).toBeInTheDocument();
  });

  it('renders Switch component button and active component label when secondary models exist', () => {
    const { props } = renderPanel({
      secondaryModelCount: 2,
      sfmSessionLayer: makeSession({ activeComponentIndex: 2 }),
    });
    expect(screen.getByTestId('sfm-active-component')).toHaveTextContent('Active: Component 2 of 3');
    fireEvent.click(screen.getByRole('button', { name: 'Switch component (3)' }));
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

    fireEvent.click(extractButtons[0]);
    await waitFor(() => {
      expect(useNotificationStore.getState().notifications.some((n) => n.message.includes('VFS unreadable'))).toBe(true);
    });

    const dismissButtons = screen.getAllByTestId('sfm-pending-video-dismiss-btn');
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
    expect(screen.getByRole('button', { name: 'Reconstruct poses' })).toBeDisabled();
  });

  it('locks non-extendable settings with an inline hint while in extend mode', () => {
    renderPanel({
      mode: 'extend',
      sfmSessionLayer: makeSession(),
      unregisteredCount: 3,
    });
    expect(screen.getByRole('combobox', { name: 'Resolution' })).toBeDisabled();
    fireEvent.click(screen.getByText('Advanced'));
    expect(screen.getByRole('combobox', { name: 'Pairing' })).toBeEnabled();
    expect(screen.getByRole('combobox', { name: 'Grouping' })).toBeDisabled();
    expect(screen.getByRole('combobox', { name: 'Lens' })).toBeDisabled();
    expect(screen.getByText(/match the existing session/i)).toBeInTheDocument();
  });

  it('scopes out Keystone refine failures from the SfM panel and renders stepBadge while running', () => {
    const { rerender, props } = renderPanel({
      job: { status: 'failed', message: 'Keystone diverged', operation: 'refine' },
    });
    expect(screen.queryByRole('alert')).toBeNull();

    rerender(
      <SfmPanel
        {...props}
        stepBadge="Step 1/2 · Poses"
        job={{
          status: 'running',
          mode: 'fresh',
          progress: { stage: 'matching', label: 'Matching', completed: 1, total: 2 },
        }}
      />,
    );
    expect(screen.getByTestId('pipeline-step-badge')).toHaveTextContent('Step 1/2 · Poses');
  });

  it('displays live elapsed time while running and last run breakdown when idle', () => {
    const startedAt = performance.now() - 4200;
    const { props, rerender } = renderPanel({
      job: {
        status: 'running',
        mode: 'fresh',
        startedAt,
        progress: {
          stage: 'matching',
          label: 'Matching features',
          completed: 2,
          total: 4,
        },
      },
    });
    expect(screen.getByTestId('sfm-elapsed-time')).toHaveTextContent(/Elapsed [4-9]s/);

    rerender(
      <SfmPanel
        {...props}
        job={null}
        lastTiming={{
          totalMs: 4400,
          stages: [
            { label: 'Detect', durationMs: 1200 },
            { label: 'Match', durationMs: 800 },
            { label: 'Solve', durationMs: 2400 },
          ],
        }}
      />,
    );
    expect(screen.getByTestId('sfm-last-timing')).toHaveTextContent('Last run: 4.4s');
    expect(screen.getByTestId('sfm-last-timing')).toHaveTextContent('Detect 1.2s · Match 0.8s · Solve 2.4s');
  });
});
