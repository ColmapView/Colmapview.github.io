import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { unavailableObservationIntegrity } from '../parsers/observationIntegrity';
import { selectPagedSnapshot, useReconstructionStore } from '../store/stores/reconstructionStore';
import { buildImage, buildImageStats, buildReconstruction } from '../test/builders/colmapBuilders';
import { buildPagedSnapshot } from '../test/builders/pagedSnapshot';
import { usePagedImageConnections } from './usePagedImageConnections';

function scene() {
  const images = [7, 23, 89].map(imageId => buildImage({ imageId }));
  const reconstruction = buildReconstruction({
    images,
    imageStats: new Map(images.map(({ imageId }) => [imageId, buildImageStats({ covisibleCount: -1 })])),
    globalStats: { totalPoints: 100_000 },
  });
  reconstruction.observationIntegrity = { ...unavailableObservationIntegrity(''), status: 'valid' };
  return buildPagedSnapshot(reconstruction);
}

afterEach(() => {
  cleanup();
  useReconstructionStore.getState().clear();
  vi.restoreAllMocks();
});

it('shares a scan only while a view still needs that row and ignores late results after navigation', async () => {
  const source = scene();
  const oldRow = Promise.withResolvers<Map<number, number>>();
  const read = vi.spyOn(source, 'imageConnections').mockReturnValueOnce(oldRow.promise)
    .mockResolvedValueOnce(new Map([[89, 3]]));
  const first = renderHook(() => usePagedImageConnections(source, 7));
  const second = renderHook((id: number) => usePagedImageConnections(source, id), { initialProps: 7 });
  const signal = read.mock.calls[0][1]!;
  expect(read).toHaveBeenCalledOnce();
  first.unmount();
  expect(signal.aborted).toBe(false);
  second.rerender(23);
  expect(signal.aborted).toBe(true);
  await waitFor(() => expect(second.result.current?.connections?.get(89)).toBe(3));
  await act(async () => { oldRow.resolve(new Map([[23, 42]])); });
  expect(second.result.current?.connections).toEqual(new Map([[89, 3]]));
  expect(source.reconstruction.connectedImagesIndex.size).toBe(0);
  second.unmount();
  source.dispose();
});

it('does not publish a row for another snapshot with identical IDs, or query an untrusted graph', async () => {
  const source = scene();
  const next = scene();
  next.reconstruction.observationIntegrity = unavailableObservationIntegrity('Missing tracks');
  useReconstructionStore.setState({ wasmReconstruction: source, reconstruction: source.reconstruction });
  vi.spyOn(source, 'imageConnections').mockResolvedValue(new Map([[23, 1]]));
  const readNext = vi.spyOn(next, 'imageConnections');
  const { result } = renderHook(() => usePagedImageConnections(useReconstructionStore(selectPagedSnapshot), 7));
  await waitFor(() => expect(result.current?.connections?.has(23)).toBe(true));
  act(() => useReconstructionStore.setState({ reconstruction: next.reconstruction }));
  expect(result.current).toBeNull();
  act(() => useReconstructionStore.setState({ wasmReconstruction: next }));
  expect(result.current).toBeNull();
  expect(readNext).not.toHaveBeenCalled();
  source.dispose();
});
