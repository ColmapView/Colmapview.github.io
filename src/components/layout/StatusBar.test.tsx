import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useReconstructionStore } from '../../store/stores/reconstructionStore';
import { useUIStore } from '../../store/stores/uiStore';
import { buildReconstruction } from '../../test/builders/colmapBuilders';
import { buildPagedSnapshot } from '../../test/builders/pagedSnapshot';
import { StatusBar } from './StatusBar';

afterEach(() => {
  cleanup();
  useReconstructionStore.getState().clear();
  useUIStore.getState().setShowHotkeyHelp(false);
  vi.restoreAllMocks();
});

it('focuses the About button on click and opens the About tab', () => {
  render(<StatusBar />);
  const aboutButton = screen.getByRole('button', { name: /About ColmapView, version/ });
  expect(document.activeElement).toBe(document.body);
  fireEvent.click(aboutButton);
  expect(document.activeElement).toBe(aboutButton);
  expect(useUIStore.getState().showHotkeyHelp).toBe(true);
  expect(useUIStore.getState().hotkeyHelpInitialTab).toBe('about');
});

it('shows full point totals and the model histogram rather than a chart of the preview', async () => {
  const totalPoints = 12_345_680;
  const reconstruction = buildReconstruction({ globalStats: { totalPoints, avgTrackLength: 8.25 } });
  const snapshot = buildPagedSnapshot(reconstruction);
  vi.spyOn(snapshot, 'histogram').mockResolvedValue({
    total: totalPoints, mean: 8.25,
    bins: [{ label: '8', count: totalPoints * 0.75, percentage: 75 }, { label: '9', count: totalPoints * 0.25, percentage: 25 }],
  });
  useReconstructionStore.setState({ reconstruction, wasmReconstruction: snapshot });
  render(<StatusBar />);
  expect(screen.getByText(totalPoints.toLocaleString())).toBeInTheDocument();
  fireEvent.mouseEnter(screen.getByText('8.25'));
  expect(await screen.findByText('Track Length Distribution')).toBeInTheDocument();
  expect(screen.getByText('75%')).toBeInTheDocument();
  expect(screen.getByText('25%')).toBeInTheDocument();
});
