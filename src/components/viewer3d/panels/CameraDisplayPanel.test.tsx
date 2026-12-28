import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useUIStore } from '../../../store';
import { CameraDisplayPanel, type CameraDisplayPanelProps } from './CameraDisplayPanel';

afterEach(() => {
  cleanup();
  useUIStore.setState(useUIStore.getInitialState(), true);
});

function renderPanel(overrides: Partial<CameraDisplayPanelProps> = {}) {
  const props: CameraDisplayPanelProps = {
    activePanel: 'scale',
    setActivePanel: vi.fn(),
    showCameras: true,
    setShowCameras: vi.fn(),
    cameraDisplayMode: 'frustum',
    setCameraDisplayMode: vi.fn(),
    frustumColorMode: 'byCamera',
    setFrustumColorMode: vi.fn(),
    hasRigData: false,
    cameraContext: { hasPinholeCameras: true, hasSphericalCameras: false, selectedCameraFamily: null },
    frustumSingleColor: '#ff0000',
    onFrustumColorPickerChange: vi.fn(),
    frustumHsl: { h: 0, s: 100, l: 50 },
    onFrustumHueChange: vi.fn(),
    onFrustumSaturationChange: vi.fn(),
    onFrustumLightnessChange: vi.fn(),
    cameraScaleFactor: '1',
    setCameraScaleFactor: vi.fn(),
    cameraScale: 0.1,
    setCameraScale: vi.fn(),
    frustumStandbyOpacity: 0.5,
    setFrustumStandbyOpacity: vi.fn(),
    frustumLineWidth: 2,
    setFrustumLineWidth: vi.fn(),
    selectionPlaneOpacity: 0.4,
    setSelectionPlaneOpacity: vi.fn(),
    unselectedCameraOpacity: 0.6,
    setUnselectedCameraOpacity: vi.fn(),
    undistortionEnabled: false,
    setUndistortionEnabled: vi.fn(),
    autoFovEnabled: true,
    setAutoFovEnabled: vi.fn(),
    splatMetricVisualizationsAvailable: false,
    onCycleCameraDisplayMode: vi.fn(),
    matches: {
      showMatches: false,
      setShowMatches: vi.fn(),
      matchesDisplayMode: 'static',
      setMatchesDisplayMode: vi.fn(),
      matchesOpacity: 0.8,
      setMatchesOpacity: vi.fn(),
      matchesColor: '#ff00ff',
      setMatchesColor: vi.fn(),
      matchesLineWidth: 2,
      setMatchesLineWidth: vi.fn(),
    },
    selection: {
      showSelectionHighlight: true,
      setShowSelectionHighlight: vi.fn(),
      selectionColorMode: 'rainbow',
      setSelectionColorMode: vi.fn(),
      selectionColor: '#ff00ff',
      setSelectionColor: vi.fn(),
      selectionAnimationSpeed: 1,
      setSelectionAnimationSpeed: vi.fn(),
    },
    rig: {
      hasRigData: false,
      showRig: true,
      setShowRig: vi.fn(),
      rigDisplayMode: 'static',
      setRigDisplayMode: vi.fn(),
      rigColorMode: 'single',
      setRigColorMode: vi.fn(),
      rigLineColor: '#00ffff',
      setRigLineColor: vi.fn(),
      rigLineOpacity: 0.8,
      setRigLineOpacity: vi.fn(),
      rigLineWidth: 2,
      setRigLineWidth: vi.fn(),
      cameraCount: 2,
      frameCount: 3,
    },
    ...overrides,
  };

  return { ...render(<CameraDisplayPanel {...props} />), props };
}

describe('CameraDisplayPanel spherical-only controls', () => {
  it('keeps the Mode and collapsed Appearance controls when pinhole cameras are present', () => {
    renderPanel();

    const appearance = screen.getByTestId('camera-appearance-section') as HTMLDetailsElement;
    expect(appearance.open).toBe(false);
    expect(screen.queryByText('Mode')).not.toBeNull();
    fireEvent.click(screen.getByText('Appearance'));
    expect(screen.queryByText('Selection α')).not.toBeNull();
  });

  it('hides only the Mode row for spherical-only datasets — Selection α stays inside Appearance', () => {
    renderPanel({ cameraContext: { hasPinholeCameras: false, hasSphericalCameras: true, selectedCameraFamily: null } });

    expect(screen.queryByText('Mode')).toBeNull();
    fireEvent.click(screen.getByText('Appearance'));
    expect(screen.queryByText('Selection α')).not.toBeNull();
  });

  it('keeps other camera controls accessible for spherical-only datasets', () => {
    renderPanel({ cameraContext: { hasPinholeCameras: false, hasSphericalCameras: true, selectedCameraFamily: null } });

    expect(screen.queryByText('Show Cameras')).not.toBeNull();
    fireEvent.click(screen.getByText('Appearance'));
    expect(screen.queryByText('Line Width')).not.toBeNull();
    expect(screen.queryByText('Standby α')).not.toBeNull();
    expect(screen.queryByText('Unselected α')).not.toBeNull();
  });

  it('scopes mixed display modes to regular cameras and adapts the preview label without changing its setting', () => {
    const onPreviewChange = vi.fn();
    const { rerender, props } = renderPanel({
      cameraContext: { hasPinholeCameras: true, hasSphericalCameras: true, selectedCameraFamily: null },
      undistortionEnabled: true,
      setUndistortionEnabled: onPreviewChange,
    });
    expect(screen.getByText('Regular camera display')).toBeInTheDocument();
    expect(screen.getByText('Panoramas stay spherical.')).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Image preview (U)' })).toHaveAttribute('aria-checked', 'true');

    for (const [family, label] of [['spherical', 'Panorama view (U)'], ['pinhole', 'Lens undistortion (U)']] as const) {
      rerender(<CameraDisplayPanel {...props} cameraContext={{ ...props.cameraContext, selectedCameraFamily: family }} />);
      expect(screen.getByRole('switch', { name: label })).toHaveAttribute('aria-checked', 'true');
      expect(onPreviewChange).not.toHaveBeenCalled();
    }
    fireEvent.click(screen.getByRole('switch', { name: 'Lens undistortion (U)' }));
    expect(onPreviewChange).toHaveBeenCalledExactlyOnceWith(false);
  });

  it('strips the (U) hotkey hint from switch aria-label in touch mode', () => {
    useUIStore.setState({ touchMode: true });
    renderPanel();
    expect(screen.getByRole('switch', { name: 'Lens undistortion' })).toBeInTheDocument();
    expect(screen.queryByRole('switch', { name: /Lens undistortion \(U\)/ })).toBeNull();
  });

  it('describes panorama controls accurately even with a saved Image Plane setting', () => {
    renderPanel({
      cameraContext: { hasPinholeCameras: false, hasSphericalCameras: true, selectedCameraFamily: null },
      cameraDisplayMode: 'imageplane',
    });
    expect(screen.getByRole('button', { name: 'Panorama cameras (F)' })).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Panorama view (U)' })).toBeInTheDocument();
    expect(screen.getByText('Panoramas:')).toBeInTheDocument();
    expect(screen.queryByText('Image Plane:')).not.toBeInTheDocument();
  });
});

describe('CameraDisplayPanel consolidated tabs', () => {
  it('shows Display, Match, and Select tabs without Rig when no rig data exists, and adds Rig when present', () => {
    const { rerender, props } = renderPanel({ hasRigData: false });
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Display', 'Match', 'Select']);

    rerender(<CameraDisplayPanel {...props} hasRigData rig={{ ...props.rig, hasRigData: true }} />);
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Display', 'Match', 'Select', 'Rig']);
  });

  it('hides the tab bar when Show Cameras is off', () => {
    renderPanel({ showCameras: false, hasRigData: true });
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.getByText('Show Cameras')).toBeInTheDocument();
  });

  it('switches across Match, Select, and Rig tabs and reports active sub-layers via aria-description', () => {
    const { props } = renderPanel({
      hasRigData: true,
      matches: {
        showMatches: true,
        setShowMatches: vi.fn(),
        matchesDisplayMode: 'static',
        setMatchesDisplayMode: vi.fn(),
        matchesOpacity: 0.8,
        setMatchesOpacity: vi.fn(),
        matchesColor: '#ff00ff',
        setMatchesColor: vi.fn(),
        matchesLineWidth: 2,
        setMatchesLineWidth: vi.fn(),
      },
      selection: {
        showSelectionHighlight: false,
        setShowSelectionHighlight: vi.fn(),
        selectionColorMode: 'rainbow',
        setSelectionColorMode: vi.fn(),
        selectionColor: '#ff00ff',
        setSelectionColor: vi.fn(),
        selectionAnimationSpeed: 1,
        setSelectionAnimationSpeed: vi.fn(),
      },
      rig: {
        hasRigData: true,
        showRig: true,
        setShowRig: vi.fn(),
        rigDisplayMode: 'static',
        setRigDisplayMode: vi.fn(),
        rigColorMode: 'single',
        setRigColorMode: vi.fn(),
        rigLineColor: '#00ffff',
        setRigLineColor: vi.fn(),
        rigLineOpacity: 0.8,
        setRigLineOpacity: vi.fn(),
        rigLineWidth: 2,
        setRigLineWidth: vi.fn(),
        cameraCount: 2,
        frameCount: 3,
      },
    });

    const trigger = screen.getByRole('button', { name: 'Frustum mode (F)' });
    expect(trigger).toHaveAttribute('aria-description', 'Matches on, Rig on');

    fireEvent.click(screen.getByRole('tab', { name: 'Match' }));
    expect(screen.getByRole('switch', { name: 'Show Matches (M)' })).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(screen.getByRole('switch', { name: 'Show Matches (M)' }));
    expect(props.matches.setShowMatches).toHaveBeenCalledWith(false);

    fireEvent.click(screen.getByRole('tab', { name: 'Select' }));
    expect(screen.getByText('Selection highlight hidden.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Rig' }));
    expect(screen.getByText('2 cameras, 3 frames')).toBeInTheDocument();
  });

  it('disables Match tab and falls back to Display when imageplane mode disables matches', () => {
    const { rerender, props } = renderPanel({ cameraDisplayMode: 'frustum' });
    fireEvent.click(screen.getByRole('tab', { name: 'Match' }));
    expect(screen.getByRole('switch', { name: 'Show Matches (M)' })).toBeInTheDocument();

    rerender(<CameraDisplayPanel {...props} cameraDisplayMode="imageplane" />);
    const matchTab = screen.getByRole('tab', { name: 'Match' });
    expect(matchTab).toBeDisabled();
    expect(matchTab).toHaveAttribute('title', 'Match lines are replaced by image planes');
    expect(screen.getByRole('tab', { name: 'Display' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('Show Cameras')).toBeInTheDocument();
  });

  it('iterates through preset modes when re-clicking active Display, Match, Select, and Rig tabs', () => {
    const onCycleMatch = vi.fn();
    const onCycleSelect = vi.fn();
    const onCycleRig = vi.fn();
    const { props } = renderPanel({
      hasRigData: true,
      cameraDisplayMode: 'frustum',
      matches: {
        showMatches: false,
        setShowMatches: vi.fn(),
        matchesDisplayMode: 'static',
        setMatchesDisplayMode: vi.fn(),
        matchesOpacity: 0.8,
        setMatchesOpacity: vi.fn(),
        matchesColor: '#ff00ff',
        setMatchesColor: vi.fn(),
        matchesLineWidth: 2,
        setMatchesLineWidth: vi.fn(),
        onCycleMode: onCycleMatch,
      },
      selection: {
        showSelectionHighlight: true,
        setShowSelectionHighlight: vi.fn(),
        selectionColorMode: 'rainbow',
        setSelectionColorMode: vi.fn(),
        selectionColor: '#ff00ff',
        setSelectionColor: vi.fn(),
        selectionAnimationSpeed: 1,
        setSelectionAnimationSpeed: vi.fn(),
        onCycleMode: onCycleSelect,
      },
      rig: {
        hasRigData: true,
        showRig: true,
        setShowRig: vi.fn(),
        rigDisplayMode: 'static',
        setRigDisplayMode: vi.fn(),
        rigColorMode: 'single',
        setRigColorMode: vi.fn(),
        rigLineColor: '#00ffff',
        setRigLineColor: vi.fn(),
        rigLineOpacity: 0.8,
        setRigLineOpacity: vi.fn(),
        rigLineWidth: 2,
        setRigLineWidth: vi.fn(),
        cameraCount: 2,
        frameCount: 3,
        onCycleMode: onCycleRig,
      },
    });

    // Display is active initially -> re-clicking cycles frustum -> arrow without hiding cameras.
    fireEvent.click(screen.getByRole('tab', { name: 'Display' }));
    expect(props.setCameraDisplayMode).toHaveBeenCalledExactlyOnceWith('arrow');
    expect(props.setShowCameras).not.toHaveBeenCalled();

    // First click on Match switches tab only; second click cycles mode.
    fireEvent.click(screen.getByRole('tab', { name: 'Match' }));
    expect(onCycleMatch).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('tab', { name: 'Match' }));
    expect(onCycleMatch).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('tab', { name: 'Select' }));
    expect(onCycleSelect).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('tab', { name: 'Select' }));
    expect(onCycleSelect).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('tab', { name: 'Rig' }));
    expect(onCycleRig).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('tab', { name: 'Rig' }));
    expect(onCycleRig).toHaveBeenCalledTimes(1);
  });
});
