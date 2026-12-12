import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DatasetManager } from '../../dataset';
import { useSelectedFrustumImageFile } from './useSelectedFrustumImageFile';

function datasetFor(base: string) {
  return new DatasetManager(() => ({ sourceType: 'url', imageUrlBase: base, maskUrlBase: null, imageNameToUrl: null, loadedFiles: null }));
}

describe('selected frustum image request identity', () => {
  it('uses the warm display cache immediately and cancels a cold selected read when selection leaves', () => {
    const dataset = datasetFor('https://example.invalid/');
    const file = new File(['preview'], 'warm.jpg');
    vi.spyOn(dataset, 'getImageSync').mockImplementation(name => name === file.name ? file : undefined);
    const pending = Promise.withResolvers<File | null>();
    const getImage = vi.spyOn(dataset, 'getImage').mockReturnValue(pending.promise);
    const { result, rerender } = renderHook(({ imageName, isSelected }) => useSelectedFrustumImageFile({
      dataset, imageName, isSelected, showImagePlane: true,
    }), { initialProps: { imageName: file.name, isSelected: true } });
    expect(result.current).toBe(file);
    expect(getImage).not.toHaveBeenCalled();
    rerender({ imageName: 'cold.jpg', isSelected: true });
    expect(result.current).toBeUndefined();
    expect(getImage).toHaveBeenCalledWith('cold.jpg', { priority: 'selected', signal: expect.any(AbortSignal) });
    rerender({ imageName: 'cold.jpg', isSelected: false });
    expect(getImage.mock.calls[0][1]?.signal?.aborted).toBe(true);
    pending.resolve(null);
  });

  it('does not display the previous dataset image while the same name is pending or missing', async () => {
    const a = datasetFor('https://a.example/');
    const b = datasetFor('https://b.example/');
    const oldFile = new File(['old'], 'same.jpg');
    vi.spyOn(a, 'getImage').mockResolvedValue(oldFile);
    let complete!: (file: File | null) => void;
    const loadB = vi.spyOn(b, 'getImage').mockImplementation(() => new Promise(resolve => { complete = resolve; }));
    const { result, rerender, unmount } = renderHook(({ dataset }) => useSelectedFrustumImageFile({
      dataset, imageName: 'same.jpg', isSelected: true, showImagePlane: true,
    }), { initialProps: { dataset: a } });
    await waitFor(() => expect(result.current).toBe(oldFile));
    rerender({ dataset: b });
    expect(result.current).toBeUndefined();
    await act(async () => { complete(null); });
    expect(result.current).toBeUndefined();
    const options = loadB.mock.calls[0][1]!;
    expect(options.priority).toBe('selected');
    expect(options.signal!.aborted).toBe(false);
    unmount();
    expect(options.signal!.aborted).toBe(true);
  });
});
