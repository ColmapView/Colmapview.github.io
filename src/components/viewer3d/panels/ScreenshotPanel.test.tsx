import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useExportStore, useNotificationStore } from '../../../store';
import { ScreenshotPanel } from './ScreenshotPanel';

describe('ScreenshotPanel', () => {
  beforeEach(() => {
    useExportStore.setState(useExportStore.getInitialState(), true);
    useNotificationStore.setState(useNotificationStore.getInitialState(), true);
  });

  afterEach(cleanup);

  it('splits Static and Record controls into tabs without duplicating Format labels', () => {
    render(<ScreenshotPanel activePanel="screenshot" setActivePanel={vi.fn()} />);

    expect(screen.getByRole('tab', { name: 'Static' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getAllByLabelText('Format')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Record' })).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: 'Record' }));
    expect(screen.getByRole('tab', { name: 'Record' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getAllByLabelText('Format')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Record' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Copy' })).toBeNull();
  });

  it('auto-switches to Record while recording is active and exposes accessible Remove watermark toggle', () => {
    render(<ScreenshotPanel activePanel="screenshot" setActivePanel={vi.fn()} />);

    const watermarkButton = screen.getByRole('button', { name: /Remove watermark/i });
    expect(watermarkButton).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(watermarkButton);
    expect(useExportStore.getState().screenshotHideLogo).toBe(true);
    expect(screen.getByRole('button', { name: /Watermark Removed/i })).toHaveAttribute('aria-pressed', 'true');

    act(() => useExportStore.setState({ isRecordingGif: true }));
    const recordTab = screen.getByRole('tab', { name: 'Record' });
    const staticTab = screen.getByRole('tab', { name: 'Static' });
    expect(recordTab).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('button', { name: 'Save screenshot' })).toHaveAttribute('aria-description', 'Recording active');

    // Every tab's aria-controls resolves to the live tabpanel in the DOM.
    const tabpanel = screen.getByRole('tabpanel');
    expect(recordTab).toHaveAttribute('aria-controls', tabpanel.id);
    expect(staticTab).toHaveAttribute('aria-controls', tabpanel.id);

    // Switching back to Static while recording stays responsive without desyncing aria-selected,
    // and ending recording does not unexpectedly jump tabs.
    fireEvent.click(staticTab);
    expect(staticTab).toHaveAttribute('aria-selected', 'true');
    expect(recordTab).toHaveAttribute('aria-selected', 'false');
    expect(screen.getByRole('button', { name: 'Copy' })).toBeInTheDocument();

    act(() => useExportStore.setState({ isRecordingGif: false }));
    expect(staticTab).toHaveAttribute('aria-selected', 'true');
  });
});
