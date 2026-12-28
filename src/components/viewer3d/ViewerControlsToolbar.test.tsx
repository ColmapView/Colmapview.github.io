import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  useCameraStore,
  useImageMetricsStore,
  usePointCloudStore,
  useReconstructionStore,
  useRigStore,
  useSplatBackendStore,
  useUIStore,
} from '../../store';
import { ViewerControlsToolbar } from './ViewerControlsToolbar';
import { useViewerControlsController } from './useViewerControlsController';
import { TOOLBAR_GROUP_LABELS } from './viewerControlsLayoutPolicy';
import { CameraModelId } from '../../types/colmap';
import { buildCamera, buildFile, buildImage, buildLoadedFiles, buildPoint3D, buildReconstruction } from '../../test/builders';

afterEach(cleanup);

/**
 * Contract: the toolbar's four visual clusters are also announced clusters.
 * The hairline dividers are aria-hidden decoration, so without the group
 * wrappers a screen reader hears one flat run of controls.
 */
function ToolbarHarness() {
  const controller = useViewerControlsController();
  return <ViewerControlsToolbar controller={controller} />;
}

describe('ViewerControlsToolbar cluster semantics', () => {
  beforeEach(() => {
    useImageMetricsStore.setState(useImageMetricsStore.getInitialState(), true);
    usePointCloudStore.setState(usePointCloudStore.getInitialState(), true);
    useCameraStore.setState(useCameraStore.getInitialState(), true);
    useReconstructionStore.setState(useReconstructionStore.getInitialState(), true);
    useSplatBackendStore.setState(useSplatBackendStore.getInitialState(), true);
    useUIStore.setState(useUIStore.getInitialState(), true);
    useRigStore.setState(useRigStore.getInitialState(), true);
  });

  it('announces the four clusters in column order', () => {
    render(<ToolbarHarness />);

    const groups = screen.getAllByRole('group');
    expect(groups.map((group) => group.getAttribute('aria-label'))).toEqual([
      TOOLBAR_GROUP_LABELS.view,
      TOOLBAR_GROUP_LABELS.data,
      TOOLBAR_GROUP_LABELS.capture,
      TOOLBAR_GROUP_LABELS.app,
    ]);
  });

  it('puts every control inside a cluster and every divider outside one', () => {
    render(<ToolbarHarness />);

    const toolbar = screen.getByTestId('viewer-controls');
    const grouped = screen
      .getAllByRole('group')
      .flatMap((group) => [...within(group).getAllByRole('button')]);

    // No control may sit between the groups: a panel added outside a wrapper
    // would be the one control the screen reader hears with no cluster.
    expect(grouped).toEqual([...toolbar.querySelectorAll('button')]);
    expect(grouped.length).toBeGreaterThan(5);

    // Dividers stay direct children of the flex column, between the groups.
    for (const divider of toolbar.querySelectorAll('div[aria-hidden="true"]')) {
      expect(divider.parentElement).toBe(toolbar);
    }
  });

  it('opens Reconstruct & 3DGS above Save screenshot on the 3DGS tab without starting it, retaining settings across panels and input modes', () => {
    render(<ToolbarHarness />);
    const capture = within(screen.getByRole('group', { name: TOOLBAR_GROUP_LABELS.capture }));
    expect(screen.queryByRole('button', { name: 'Reconstruct & 3DGS' })).toBeNull();
    act(() => useReconstructionStore.setState({
      reconstruction: buildReconstruction({ points3D: [buildPoint3D()] }),
      loadedFiles: buildLoadedFiles({ imageFiles: [buildFile()] }),
      sourceType: 'local',
    }));
    const training = screen.getByRole('button', { name: 'Reconstruct & 3DGS' });
    const screenshot = capture.getByRole('button', { name: 'Save screenshot' });
    expect(capture.getAllByRole('button').slice(0, 2)).toEqual([training, screenshot]);
    fireEvent.mouseEnter(training.parentElement!);
    fireEvent.click(training);
    const panel = () => screen.getByRole('region', { name: 'Reconstruct & 3DGS' });
    expect(training).toHaveAttribute('aria-controls', panel().id);
    const controls = within(panel());
    expect(controls.getByRole('tab', { name: '3DGS' })).toHaveAttribute('aria-selected', 'true');
    const train = controls.getByRole('button', { name: 'Train' });
    expect(train).toBeEnabled();
    expect(controls.getByRole('combobox', { name: 'Quality' })).toHaveValue('balanced');
    const advDetails = controls.getByTestId('training-advanced-section') as HTMLDetailsElement;
    expect(advDetails.open).toBe(false);
    fireEvent.click(controls.getByText('Advanced'));
    fireEvent.change(controls.getByRole('combobox', { name: 'Steps' }), { target: { value: '1000' } });
    fireEvent.change(controls.getByRole('combobox', { name: 'Resolution' }), { target: { value: '640' } });
    fireEvent.mouseEnter(screen.getByRole('button', { name: 'Settings' }).parentElement!);
    expect(training).toHaveAttribute('aria-expanded', 'false');

    fireEvent.keyDown(training, { key: 'ArrowDown' });
    expect(within(panel()).getByRole('tab', { name: '3DGS' })).toHaveFocus();
    fireEvent.click(within(panel()).getByText('Advanced'));
    const stepsSelect = within(panel()).getByRole('combobox', { name: 'Steps' });
    expect(stepsSelect).toHaveValue('1000');
    fireEvent.keyDown(stepsSelect, { key: 'Escape' });
    expect(training).toHaveFocus();
    expect(training).toHaveAttribute('aria-expanded', 'false');

    fireEvent.keyDown(training, { key: 'ArrowDown' });
    const credit = within(panel()).getByRole('link', { name: 'PERF-GS' });
    expect(credit).toHaveAttribute('href', 'https://github.com/electronicarts/perf-gs');
    expect(credit).toHaveAttribute('target', '_blank');
    act(() => credit.focus());
    fireEvent.keyDown(credit, { key: 'Tab' });
    expect(screenshot).toHaveFocus();
    expect(training).toHaveAttribute('aria-expanded', 'false');

    act(() => useUIStore.setState({ touchMode: true }));
    fireEvent.click(training);
    fireEvent.click(training);
    fireEvent.click(within(panel()).getByText('Advanced'));
    expect(within(panel()).getByRole('combobox', { name: 'Resolution' })).toHaveValue('640');
    expect(within(panel()).getByRole('button', { name: 'Train' })).toBeEnabled();
    expect(within(panel()).queryByRole('alert')).toBeNull();
    expect(useCameraStore.getState().flyToImageId).toBeNull();

    act(() => useReconstructionStore.setState({ loading: true }));
    expect(within(panel()).getByRole('button', { name: 'Train' })).toBeDisabled();
  });

  it('groups publishing and social destinations under Share', () => {
    render(<ToolbarHarness />);
    const capture = screen.getByRole('group', { name: TOOLBAR_GROUP_LABELS.capture });
    expect(within(capture).getAllByRole('button').map(button => button.getAttribute('aria-label'))).toEqual([
      'Save screenshot', 'Share', 'Export (no data loaded)',
    ]);
    expect(screen.queryByRole('button', { name: 'Bucket storage' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Share to X' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Share to LinkedIn' })).toBeNull();
  });

  it('omits the duplicate desktop gallery toggle and keeps the touch drawer opener', () => {
    const { rerender } = render(<ToolbarHarness />);
    const app = screen.getByRole('group', { name: TOOLBAR_GROUP_LABELS.app });
    expect(within(app).getAllByRole('button').map(button => button.getAttribute('aria-label'))).toEqual(['Settings']);
    act(() => useUIStore.setState({ touchMode: true }));
    rerender(<ToolbarHarness />);
    expect(within(app).getByRole('button', { name: 'Show gallery' })).toBeInTheDocument();
  });

  it('drops editing tools and hotkey hints in touch mode', () => {
    act(() => useUIStore.setState({ touchMode: true }));
    render(<ToolbarHarness />);

    const labels = screen.getAllByRole('button').map(button => button.getAttribute('aria-label'));
    expect(labels.some(label => label?.startsWith('Transform'))).toBe(false);
    expect(labels.some(label => label?.startsWith('Align tools'))).toBe(false);
    expect(labels.some(label => label?.startsWith('Rig'))).toBe(false);
    expect(labels).toContain('View options');
    expect(labels.some(label => /\([A-Z]\)/.test(label ?? ''))).toBe(false);
  });

  it('consolidates Transform+Align and Cameras+Matches+Select+Rig on desktop', () => {
    render(<ToolbarHarness />);

    const labels = screen.getAllByRole('button').map(button => button.getAttribute('aria-label'));
    expect(labels.some(label => label?.startsWith('Transform (T):'))).toBe(true);
    expect(labels.some(label => label?.startsWith('Frustum mode (F)'))).toBe(true);
    expect(labels.some(label => label?.startsWith('Align tools'))).toBe(false);
    expect(labels.some(label => label?.startsWith('Matches'))).toBe(false);
    expect(labels.some(label => label?.startsWith('Rig'))).toBe(false);
  });

  it('updates the Match tab availability inside Cameras as the selected camera family changes in a mixed Image Plane session', () => {
    useReconstructionStore.setState({ reconstruction: buildReconstruction({
      cameras: [buildCamera(), buildCamera({ cameraId: 2, modelId: CameraModelId.EQUIRECTANGULAR })],
      images: [buildImage(), buildImage({ imageId: 2, cameraId: 2 })],
    }) });
    useCameraStore.setState({ cameraDisplayMode: 'imageplane', showCameras: true, selectedImageId: null });
    render(<ToolbarHarness />);

    const camerasButton = screen.getByRole('button', { name: 'Image plane mode (F)' });
    fireEvent.mouseEnter(camerasButton.parentElement!);
    const matchTab = () => screen.queryByRole('tab', { name: 'Match' });

    expect(matchTab()).toBeEnabled();
    act(() => useCameraStore.getState().setSelectedImageId(1));
    expect(matchTab()).toBeDisabled();
    act(() => useCameraStore.getState().setSelectedImageId(2));
    expect(matchTab()).toBeEnabled();
    act(() => useCameraStore.getState().setShowCameras(false));
    expect(matchTab()).toBeNull();
  });

  it('resets the Reconstruct & 3DGS selected step when sceneGeneration changes', () => {
    act(() => useReconstructionStore.setState({
      reconstruction: buildReconstruction({ points3D: [buildPoint3D()] }),
      loadedFiles: buildLoadedFiles({ imageFiles: [buildFile('a.jpg'), buildFile('b.jpg')] }),
      sourceType: 'local',
    }));
    render(<ToolbarHarness />);

    const training = screen.getByRole('button', { name: 'Reconstruct & 3DGS' });
    fireEvent.mouseEnter(training.parentElement!);
    const panel = screen.getByRole('region', { name: 'Reconstruct & 3DGS' });
    expect(within(panel).getByRole('tab', { name: '3DGS' })).toHaveAttribute('aria-selected', 'true');

    fireEvent.click(within(panel).getByRole('tab', { name: 'Refine' }));
    expect(within(panel).getByRole('tab', { name: 'Refine' })).toHaveAttribute('aria-selected', 'true');

    act(() => useReconstructionStore.setState((state) => ({ sceneGeneration: state.sceneGeneration + 1 })));
    expect(within(panel).getByRole('tab', { name: '3DGS' })).toHaveAttribute('aria-selected', 'true');
  });
});
