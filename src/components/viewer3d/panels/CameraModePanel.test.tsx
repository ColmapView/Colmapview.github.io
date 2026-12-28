import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CameraModePanel, type CameraModePanelProps } from './CameraModePanel';

afterEach(() => {
  cleanup();
});

function renderPanel(overrides: Partial<CameraModePanelProps> = {}) {
  const props: CameraModePanelProps = {
    activePanel: 'camera',
    setActivePanel: vi.fn(),
    cameraMode: 'orbit',
    setCameraMode: vi.fn(),
    flySpeed: 2.5,
    setFlySpeed: vi.fn(),
    wasdSpeed: 1,
    setWasdSpeed: vi.fn(),
    flyTransitionDuration: 600,
    setFlyTransitionDuration: vi.fn(),
    pointerLock: true,
    setPointerLock: vi.fn(),
    horizonLock: 'off',
    setHorizonLock: vi.fn(),
    autoRotateMode: 'off',
    setAutoRotateMode: vi.fn(),
    autoRotateSpeed: 0.5,
    setAutoRotateSpeed: vi.fn(),
    onToggleCameraMode: vi.fn(),
    ...overrides,
  };
  render(<CameraModePanel {...props} />);
  return props;
}

describe('CameraModePanel speed sliders', () => {
  it('controls WASD speed with its own slider, separate from fly speed', () => {
    const props = renderPanel({ wasdSpeed: 1.5 });
    const wasd = screen.getByLabelText('WASD Speed') as HTMLInputElement;
    expect(wasd.value).toBe('1.5');

    fireEvent.change(wasd, { target: { value: '0.5' } });
    expect(props.setWasdSpeed).toHaveBeenCalledWith(0.5);
    expect(props.setFlySpeed).not.toHaveBeenCalled();
  });

  it('keeps the fly speed slider for mouse and scroll movement', () => {
    renderPanel({ flySpeed: 2.5 });
    expect((screen.getByLabelText('Fly Speed') as HTMLInputElement).value).toBe('2.5');
  });

  it('splits Controls and Shortcuts into tabs with Horizon (H) and Pointer Lock toggle', () => {
    const props = renderPanel();
    expect(screen.getByRole('tab', { name: 'Controls' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('combobox', { name: 'Horizon (H)' })).toBeInTheDocument();
    expect(screen.queryByText('Mouse:')).toBeNull();

    fireEvent.click(screen.getByRole('switch', { name: 'Pointer Lock' }));
    expect(props.setPointerLock).toHaveBeenCalledWith(false);

    fireEvent.click(screen.getByRole('tab', { name: 'Shortcuts' }));
    expect(screen.getByText('Mouse:')).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Horizon (H)' })).toBeNull();
  });
});
