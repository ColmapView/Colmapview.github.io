import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  usePointCloudStore,
  usePointPickingStore,
  useReconstructionStore,
  useTransformStore,
  useUIStore,
} from '../../../store';
import {
  buildReconstruction,
  buildWasmReconstructionWrapper,
} from '../../../test/builders';
import { createIdentityEuler } from '../../../utils/sim3dTransforms';
import { TransformPanel, type TransformPanelProps } from './TransformPanel';
import { ALIGN_GOALS, ALIGN_TOOLS } from '../shared/alignPanelViewModel';
import { TRANSFORM_PENDING_HINT } from '../shared/transformPanelViewModel';

function renderPanel(overrides: Partial<TransformPanelProps> = {}, openAlignTab = true) {
  const props: TransformPanelProps = {
    activePanel: 'transform',
    setActivePanel: vi.fn(),
    onOpenFloorModal: vi.fn(),
    ...overrides,
  };

  const rendered = render(<TransformPanel {...props} />);
  if (openAlignTab && useReconstructionStore.getState().reconstruction) {
    fireEvent.click(screen.getByRole('tab', { name: 'Align' }));
  }
  return rendered;
}

describe('TransformPanel (Move & Align tabs)', () => {
  beforeEach(() => {
    useReconstructionStore.setState(useReconstructionStore.getInitialState(), true);
    usePointPickingStore.setState(usePointPickingStore.getInitialState(), true);
    usePointCloudStore.setState(usePointCloudStore.getInitialState(), true);
    useTransformStore.setState(useTransformStore.getInitialState(), true);
    useUIStore.setState(useUIStore.getInitialState(), true);
    useReconstructionStore.setState({ reconstruction: buildReconstruction() });
  });

  afterEach(() => {
    cleanup();
  });

  it('defaults to the Move tab with Gizmo and transform sliders, and switches cleanly to Align', () => {
    renderPanel({}, false);

    expect(screen.getByRole('tab', { name: 'Move' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('switch', { name: 'Gizmo (T)' })).toBeInTheDocument();
    expect(screen.getByLabelText('Scale')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reload' })).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: 'Align' }));
    expect(screen.getByRole('tab', { name: 'Align' })).toHaveAttribute('aria-selected', 'true');
    for (const tool of ALIGN_TOOLS) {
      expect(screen.getByText(tool.label)).toBeInTheDocument();
    }
    expect(screen.queryByRole('switch', { name: 'Gizmo (T)' })).toBeNull();
  });

  it('arms a picking tool and makes the point cloud pickable', () => {
    usePointCloudStore.setState({ showPointCloud: false, colorMode: 'trackLength' });
    renderPanel();

    fireEvent.click(screen.getByText('1-Point Origin'));

    expect(usePointPickingStore.getState().pickingMode).toBe('origin-1pt');
    expect(usePointCloudStore.getState()).toMatchObject({
      showPointCloud: true,
      colorMode: 'rgb',
    });
  });

  it('swaps splats to splat points so arming never leaves nothing to click', () => {
    usePointCloudStore.setState({ showPointCloud: true, colorMode: 'splats' });
    renderPanel();

    fireEvent.click(screen.getByText('3-Point Align'));

    expect(usePointPickingStore.getState().pickingMode).toBe('normal-3pt');
    expect(usePointCloudStore.getState()).toMatchObject({
      showPointCloud: true,
      colorMode: 'splatPoints',
    });
  });

  it('disarms the active tool when its own row is clicked again', () => {
    usePointPickingStore.setState({ pickingMode: 'distance-2pt' });
    renderPanel();

    fireEvent.click(screen.getByText('2-Point Scale'));

    expect(usePointPickingStore.getState().pickingMode).toBe('off');
  });

  it('cancels picking when clicking the Transform toolbar button while preserving Transform (T) aria-label', () => {
    usePointPickingStore.setState({ pickingMode: 'origin-1pt' });
    renderPanel();

    const trigger = screen.getByRole('button', { name: 'Transform (T): Off' });
    expect(trigger).toHaveAttribute('aria-description', 'Point picking active (click to cancel)');
    fireEvent.click(trigger);

    expect(usePointPickingStore.getState().pickingMode).toBe('off');
    expect(trigger).not.toHaveAttribute('aria-description');
  });

  it('groups each automatic operation with the pick tool that reaches the same goal', () => {
    renderPanel();

    for (const goal of ALIGN_GOALS) {
      const caption = screen.getByText(goal.goal);
      const group = caption.parentElement;
      const labels = [...(group?.querySelectorAll('button') ?? [])].map((b) => b.textContent);

      expect(labels).toEqual(
        goal.automatic ? [goal.automatic.label, goal.pick.label] : [goal.pick.label]
      );
    }
  });

  it('centers the scene at the origin without picking anything', () => {
    renderPanel();

    fireEvent.click(screen.getByRole('button', { name: 'Center at Origin' }));

    expect(useTransformStore.getState().transform).not.toEqual(createIdentityEuler());
  });

  it('opens the floor modal only once the reconstruction has points', () => {
    const onOpenFloorModal = vi.fn();
    renderPanel({ onOpenFloorModal });

    const disabledFloor = screen.getByRole('button', { name: 'Floor Detection' });
    expect(disabledFloor).toBeDisabled();
    expect(disabledFloor.className).toContain('w-full');
    expect(disabledFloor.className).not.toContain('flex-1');
    fireEvent.click(disabledFloor);
    expect(onOpenFloorModal).not.toHaveBeenCalled();

    cleanup();
    useReconstructionStore.setState({
      wasmReconstruction: buildWasmReconstructionWrapper({
        positions: new Float32Array([0, 0, 0]),
      }),
    });
    renderPanel({ onOpenFloorModal });

    fireEvent.click(screen.getByRole('button', { name: 'Floor Detection' }));
    expect(onOpenFloorModal).toHaveBeenCalledTimes(1);
  });

  it('offers a shared Reset/Apply footer across both tabs on the shared transform', () => {
    useTransformStore.setState({ transform: { ...createIdentityEuler(), translationX: 2 } });
    renderPanel();

    expect(screen.getByRole('button', { name: 'Apply' })).toBeEnabled();
    expect(screen.getByText(TRANSFORM_PENDING_HINT)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));

    expect(useTransformStore.getState().transform).toEqual(createIdentityEuler());
  });

  it('disables Reset/Apply while the transform is untouched, and offers no Reload', () => {
    renderPanel();

    expect(screen.getByRole('button', { name: 'Reset' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Apply' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Reload' })).toBeNull();
  });

  it('stays disabled with no reconstruction loaded', () => {
    useReconstructionStore.setState({ reconstruction: null });
    renderPanel({}, false);

    expect(screen.getByLabelText('Transform (T): Off (no data loaded)')).toBeDisabled();
    expect(screen.queryByText('1-Point Origin')).toBeNull();
  });
});
