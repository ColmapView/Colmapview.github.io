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
    expect(controls.getByRole('tab', { name: '3DGS Splats' })).toHaveAttribute('aria-selected', 'true');
    const train = controls.getByRole('button', { name: 'Train' });
    expect(train).toBeEnabled();
    expect(controls.getByTestId('training-quality-presets')).toBeVisible();
    expect((controls.getByTestId('training-advanced-section') as HTMLDetailsElement).open).toBe(false);
    fireEvent.change(controls.getByRole('combobox', { name: 'Iterations' }), { target: { value: '1000' } });
    fireEvent.change(controls.getByRole('combobox', { name: 'Max image size' }), { target: { value: '640' } });
    fireEvent.mouseEnter(screen.getByRole('button', { name: 'Settings' }).parentElement!);
    expect(training).toHaveAttribute('aria-expanded', 'false');

    fireEvent.keyDown(training, { key: 'ArrowDown' });
    const firstTab = within(panel()).getByRole('tab', { name: '3DGS Splats' });
    expect(firstTab).toHaveFocus();
    const iterations = within(panel()).getByRole('combobox', { name: 'Iterations' });
    expect(iterations).toHaveValue('1000');
    fireEvent.keyDown(iterations, { key: 'Escape' });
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
    expect(within(panel()).getByRole('combobox', { name: 'Max image size' })).toHaveValue('640');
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

  it('drops editing tools, the unavailable rig button and hotkey hints in touch mode', () => {
    act(() => useUIStore.setState({ touchMode: true }));
    render(<ToolbarHarness />);

    const labels = screen.getAllByRole('button').map(button => button.getAttribute('aria-label'));
    expect(labels.some(label => label?.startsWith('Transform'))).toBe(false);
    expect(labels.some(label => label?.startsWith('Align tools'))).toBe(false);
    expect(labels.some(label => label?.startsWith('Rig'))).toBe(false);
    expect(labels).toContain('View options');
    expect(labels.some(label => /\([A-Z]\)/.test(label ?? ''))).toBe(false);
  });

  it('keeps editing tools and the rig button on desktop', () => {
    render(<ToolbarHarness />);

    const labels = screen.getAllByRole('button').map(button => button.getAttribute('aria-label'));
    expect(labels.some(label => label?.startsWith('Align tools'))).toBe(true);
    expect(labels.some(label => label?.startsWith('Transform'))).toBe(true);
    expect(labels.some(label => label?.startsWith('Rig'))).toBe(true);
  });

  it('updates Matches availability as the selected camera family changes in a mixed Image Plane session', () => {
    useReconstructionStore.setState({ reconstruction: buildReconstruction({
      cameras: [buildCamera(), buildCamera({ cameraId: 2, modelId: CameraModelId.EQUIRECTANGULAR })],
      images: [buildImage(), buildImage({ imageId: 2, cameraId: 2 })],
    }) });
    useCameraStore.setState({ cameraDisplayMode: 'imageplane', showCameras: true, selectedImageId: null });
    render(<ToolbarHarness />);
    const matchesButton = () => screen.queryByRole('button', { name: /Matches.*\(M\)/ });
    expect(matchesButton()).toBeInTheDocument();
    act(() => useCameraStore.getState().setSelectedImageId(1));
    expect(matchesButton()).toBeNull();
    act(() => useCameraStore.getState().setSelectedImageId(2));
    expect(matchesButton()).toBeInTheDocument();
    act(() => useCameraStore.getState().setShowCameras(false));
    expect(matchesButton()).toBeNull();
  });
});
