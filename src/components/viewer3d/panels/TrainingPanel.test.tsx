import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { computeTrainingSchedule } from '../../../splat/training/schedule';
import { DEFAULT_TRAINING_SETTINGS, TRAINING_PRESETS } from '../../../splat/training/settings';
import { TrainingPanel, type TrainingPanelProps } from './TrainingPanel';

afterEach(cleanup);

function renderPanel(overrides: Partial<TrainingPanelProps> = {}) {
  const props: TrainingPanelProps = {
    settings: { ...DEFAULT_TRAINING_SETTINGS },
    onSettingsChange: vi.fn(),
    job: null,
    loading: false,
    onTrain: vi.fn(),
    onCancel: vi.fn(),
    ...overrides,
  };
  return { ...render(<TrainingPanel {...props} />), props };
}

describe('TrainingPanel', () => {
  it('highlights the active quality preset and switches settings when another preset is clicked', () => {
    const { props } = renderPanel();

    expect(screen.getByTestId('training-preset-balanced')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('training-preset-high')).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(screen.getByTestId('training-preset-ultra'));
    expect(props.onSettingsChange).toHaveBeenCalledWith(TRAINING_PRESETS.ultra);
  });

  it('exposes expanded Iterations and Max image size options', () => {
    const { props } = renderPanel();

    fireEvent.change(screen.getByRole('combobox', { name: 'Iterations' }), { target: { value: '30000' } });
    expect(props.onSettingsChange).toHaveBeenLastCalledWith({
      ...DEFAULT_TRAINING_SETTINGS,
      steps: 30000,
    });

    fireEvent.change(screen.getByRole('combobox', { name: 'Max image size' }), { target: { value: '2048' } });
    expect(props.onSettingsChange).toHaveBeenLastCalledWith({
      ...DEFAULT_TRAINING_SETTINGS,
      maxImageSize: 2048,
    });
  });

  it('renders a collapsed Advanced section by default with all controls and live schedule readout', () => {
    const { props } = renderPanel({ settings: { ...TRAINING_PRESETS.high } });
    const details = screen.getByTestId('training-advanced-section') as HTMLDetailsElement;
    expect(details.open).toBe(false);

    fireEvent.click(screen.getByText('Advanced'));
    const expected = computeTrainingSchedule(TRAINING_PRESETS.high.steps, TRAINING_PRESETS.high);
    expect(screen.getByTestId('training-schedule-readout')).toHaveTextContent(
      `Densify ${expected.densifyFrom}–${expected.densifyTo} · Reset ${expected.resetEvery} · LR ×${expected.effectiveLrScale.toFixed(2)}`,
    );

    fireEvent.change(screen.getByRole('combobox', { name: 'SH degree' }), { target: { value: '1' } });
    expect(props.onSettingsChange).toHaveBeenLastCalledWith({ ...TRAINING_PRESETS.high, shDegree: 1 });

    fireEvent.change(screen.getByRole('combobox', { name: 'Max splats' }), { target: { value: '500000' } });
    expect(props.onSettingsChange).toHaveBeenLastCalledWith({ ...TRAINING_PRESETS.high, maxGaussians: 500000 });

    fireEvent.change(screen.getByRole('combobox', { name: 'Densification' }), { target: { value: '0.00025' } });
    expect(props.onSettingsChange).toHaveBeenLastCalledWith({ ...TRAINING_PRESETS.high, densifyGradThreshold: 0.00025 });

    fireEvent.change(screen.getByRole('combobox', { name: 'Learning rate' }), { target: { value: '1.25' } });
    expect(props.onSettingsChange).toHaveBeenLastCalledWith({ ...TRAINING_PRESETS.high, lrScale: 1.25 });

    fireEvent.change(screen.getByRole('combobox', { name: 'D-SSIM weight' }), { target: { value: '0.35' } });
    expect(props.onSettingsChange).toHaveBeenLastCalledWith({ ...TRAINING_PRESETS.high, ssimWeight: 0.35 });
  });
});
