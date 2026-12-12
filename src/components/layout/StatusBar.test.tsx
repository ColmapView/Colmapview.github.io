import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useReconstructionStore } from '../../store/reconstructionStore';
import { buildReconstruction } from '../../test/builders/colmapBuilders';
import { buildPagedSnapshot } from '../../test/builders/pagedSnapshot';
import { StatusBar } from './StatusBar';

afterEach(() => {
  cleanup();
  useReconstructionStore.getState().clear();
  vi.restoreAllMocks();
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
