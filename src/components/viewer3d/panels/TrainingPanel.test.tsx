import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { computeTrainingSchedule } from '../../../splat/training/schedule';
import { DEFAULT_TRAINING_SETTINGS, TRAINING_PRESETS, getDefaultTrainingSettings } from '../../../splat/training/settings';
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
  it('switches presets via the Quality dropdown and displays Custom for non-preset settings', () => {
    const { props, rerender } = renderPanel();

    const quality = screen.getByRole('combobox', { name: 'Quality' });
    expect(quality).toHaveValue('balanced');
    expect(screen.queryByRole('option', { name: 'Custom' })).toBeNull();

    fireEvent.change(quality, { target: { value: 'ultra' } });
    expect(props.onSettingsChange).toHaveBeenCalledWith(TRAINING_PRESETS.ultra);

    rerender(
      <TrainingPanel
        {...props}
        settings={{ ...DEFAULT_TRAINING_SETTINGS, steps: 30000 }}
      />,
    );
    expect(screen.getByRole('combobox', { name: 'Quality' })).toHaveValue('custom');
    expect(screen.getByRole('option', { name: 'Custom' })).toBeInTheDocument();
  });

  it('shows a summary readout at top level and puts Steps, Resolution, Max splats, and SH degree in collapsed Advanced', () => {
    const { props } = renderPanel({ settings: { ...TRAINING_PRESETS.high } });
    expect(screen.getByTestId('training-summary-readout')).toHaveTextContent(
      `${TRAINING_PRESETS.high.steps.toLocaleString()} steps · ${TRAINING_PRESETS.high.maxImageSize}px · ${TRAINING_PRESETS.high.maxGaussians > 0 ? '1M' : 'Auto'} splats · SH${TRAINING_PRESETS.high.shDegree}`,
    );
    const details = screen.getByTestId('training-advanced-section') as HTMLDetailsElement;
    expect(details.open).toBe(false);

    fireEvent.click(screen.getByText('Advanced'));
    const expected = computeTrainingSchedule(TRAINING_PRESETS.high.steps, TRAINING_PRESETS.high);
    expect(screen.getByTestId('training-schedule-readout')).toHaveTextContent(
      `Densify ${expected.densifyFrom}–${expected.densifyTo} · Opacity decay · LR ×${expected.effectiveLrScale.toFixed(2)}`,
    );

    fireEvent.change(screen.getByRole('combobox', { name: 'Steps' }), { target: { value: '30000' } });
    expect(props.onSettingsChange).toHaveBeenLastCalledWith({
      ...TRAINING_PRESETS.high,
      steps: 30000,
    });

    fireEvent.change(screen.getByRole('combobox', { name: 'Resolution' }), { target: { value: '2048' } });
    expect(props.onSettingsChange).toHaveBeenLastCalledWith({
      ...TRAINING_PRESETS.high,
      maxImageSize: 2048,
    });

    fireEvent.change(screen.getByRole('combobox', { name: 'Max splats' }), { target: { value: '500000' } });
    expect(props.onSettingsChange).toHaveBeenLastCalledWith({ ...TRAINING_PRESETS.high, maxGaussians: 500000 });

    fireEvent.change(screen.getByRole('combobox', { name: 'SH degree' }), { target: { value: '1' } });
    expect(props.onSettingsChange).toHaveBeenLastCalledWith({ ...TRAINING_PRESETS.high, shDegree: 1 });

    fireEvent.change(screen.getByRole('combobox', { name: 'SH degree' }), { target: { value: '3' } });
    expect(props.onSettingsChange).toHaveBeenLastCalledWith({ ...TRAINING_PRESETS.high, shDegree: 3 });

    expect(screen.queryByRole('combobox', { name: 'Densify' })).toBeNull();
    expect(screen.queryByRole('combobox', { name: 'LR scale' })).toBeNull();
    expect(screen.queryByRole('combobox', { name: 'SSIM' })).toBeNull();
  });

  it('renders an optional pipeline step badge while training is active', () => {
    renderPanel({
      stepBadge: 'Step 2/2 · 3DGS',
      job: {
        status: 'running',
        progress: { stage: 'Training', completed: 50, total: 100, loss: 0.05 },
      },
    });
    expect(screen.getByTestId('pipeline-step-badge')).toHaveTextContent('Step 2/2 · 3DGS');
  });

  it('defaults to Fast preset on mobile and Balanced preset on desktop', () => {
    expect(getDefaultTrainingSettings(true)).toEqual(TRAINING_PRESETS.fast);
    expect(getDefaultTrainingSettings(false)).toEqual(DEFAULT_TRAINING_SETTINGS);
  });

  it('displays live elapsed time and ETA while training and last run breakdown with optional pipeline total when idle', () => {
    const now = performance.now();
    const { props, rerender } = renderPanel({
      job: {
        status: 'running',
        startedAt: now - 5200,
        trainStartedAt: now - 4200,
        progress: { stage: 'Training', completed: 50, total: 100, loss: 0.05 },
      },
    });
    expect(screen.getByTestId('training-elapsed-time')).toHaveTextContent(/Elapsed [5-9]s/);
    expect(screen.getByTestId('training-eta')).toHaveTextContent(/~[4-9]s left/);

    rerender(
      <TrainingPanel
        {...props}
        job={null}
        lastTiming={{
          totalMs: 20200,
          stages: [
            { label: 'Photos', durationMs: 900 },
            { label: 'Init', durationMs: 600 },
            { label: 'Train', durationMs: 18200 },
            { label: 'PLY', durationMs: 500 },
          ],
        }}
        pipelineTotalMs={26500}
      />,
    );
    expect(screen.getByTestId('training-last-timing')).toHaveTextContent('Last run: 20.2s · Total: 26.5s');
    expect(screen.getByTestId('training-last-timing')).toHaveTextContent('Photos 0.9s · Init 0.6s · Train 18.2s · PLY 0.5s');
  });
});
