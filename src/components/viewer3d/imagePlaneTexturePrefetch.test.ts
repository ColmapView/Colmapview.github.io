import { waitFor } from '@testing-library/react';
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DatasetAccessOptions } from '../../dataset';
import { clearFrustumTextureCache, getFrustumTextureCacheStats, hasFrustumBitmap } from '../../hooks/useFrustumTexture';
import { buildCamera, buildFile, buildImage, buildImageBitmap } from '../../test/builders';
import { createImagePlaneTexturePrefetch } from './imagePlaneTexturePrefetch';
import { MAX_IMAGE_PLANE_TEXTURES } from './cameraFrustumConstants';
import { buildImagePlaneCandidates, buildImagePlaneIndex, selectImagePlaneWorkingSet } from './imagePlaneWorkingSet';

function candidates(count: number) {
  const camera = buildCamera();
  return buildImagePlaneCandidates(Array.from({ length: count }, (_, index) => ({
    camera, image: buildImage({ imageId: index, name: `${index}.jpg` }), position: new THREE.Vector3(0, 0, -8),
    quaternion: new THREE.Quaternion(0, 1, 0, 0), cameraIndex: 0, numPoints3D: 0,
  })), 1, { isImageKnownMissing: () => false }, null);
}

afterEach(() => {
  clearFrustumTextureCache();
  vi.unstubAllGlobals();
});

describe('view-dependent image-plane reads', () => {
  it('does not continue through the reconstruction when a batch finishes, or allocate GPU textures for prefetch', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn(async () => buildImageBitmap({ width: 64, height: 64 })));
    const getImage = vi.fn(async (name: string, _options?: DatasetAccessOptions) => buildFile(name));
    const prefetch = createImagePlaneTexturePrefetch({ getImageSync: () => undefined, getImage, getMetricImage: vi.fn() });
    const projection = new THREE.PerspectiveCamera(90, 1, 0.1, 100).projectionMatrix;
    const planes = candidates(500);
    const items = planes.map(({ frustum }) => ({
      frustum, style: { color: '#fff', opacity: 1 }, isMatched: false, wouldGoBack: false,
    }));
    const set = selectImagePlaneWorkingSet(buildImagePlaneIndex(planes), items, new THREE.Matrix4(), projection, 600, null, 450);
    prefetch.update(set);
    expect(getImage).toHaveBeenCalledTimes(4);
    expect(getImage.mock.calls[0][0]).toBe('450.jpg');
    await waitFor(() => expect(getFrustumTextureCacheStats().bitmaps).toBe(MAX_IMAGE_PLANE_TEXTURES));
    prefetch.update(set);
    expect(getImage).toHaveBeenCalledTimes(MAX_IMAGE_PLANE_TEXTURES);
    expect(getFrustumTextureCacheStats().textures).toBe(0);
    prefetch.cancel();
  });

  it('reuses cached previews, prefers display media, and only falls back to metric files for missing images', async () => {
    const decode = vi.fn(async () => buildImageBitmap({ width: 30, height: 30 }));
    vi.stubGlobal('createImageBitmap', decode);
    const [cached, display, margin] = candidates(3);
    const files = [buildFile('cached'), buildFile('display'), buildFile('metric')];
    const dataset = {
      getImageSync: (name: string) => name === '0.jpg' ? files[0] : undefined,
      getImage: vi.fn(async (name: string) => name === '1.jpg' ? files[1] : null),
      getMetricImage: vi.fn(async () => files[2]),
    };
    const prefetch = createImagePlaneTexturePrefetch(dataset);
    prefetch.update({ visible: [cached, display], nearby: [margin] });
    await waitFor(() => expect(getFrustumTextureCacheStats().bitmaps).toBe(3));
    expect(dataset.getImage).toHaveBeenCalledTimes(2);
    expect(dataset.getImage).toHaveBeenCalledWith('1.jpg', { priority: 'visible', signal: expect.any(AbortSignal) });
    expect(dataset.getMetricImage).toHaveBeenCalledExactlyOnceWith('2.jpg', { priority: 'prefetch', signal: expect.any(AbortSignal) });
    for (const file of files) expect(decode).toHaveBeenCalledWith(file);
    prefetch.update({ visible: [margin], nearby: [] });
    expect(dataset.getImage).toHaveBeenCalledTimes(2);
    expect(decode).toHaveBeenCalledTimes(3);
    prefetch.cancel();
  });

  it.each(['unavailable download', 'failed decode', 'lost bitmap'])(
    'retries a settled speculative preview on promotion: %s', async failure => {
      const decode = vi.fn(async () => buildImageBitmap({ width: 30, height: 30 }));
      if (failure === 'failed decode') decode.mockRejectedValueOnce(new Error('decode failed'));
      vi.stubGlobal('createImageBitmap', decode);
      const getImage = vi.fn(async (name: string, _options?: DatasetAccessOptions): Promise<File | null> => buildFile(name));
      if (failure === 'unavailable download') getImage.mockResolvedValueOnce(null);
      const prefetch = createImagePlaneTexturePrefetch({
        getImageSync: () => undefined, getImage, getMetricImage: async () => null,
      });
      const [target, next] = candidates(2);
      prefetch.update({ visible: [], nearby: [target, next] });
      // Only one speculative job runs at a time, so the first is now settled.
      await waitFor(() => expect(hasFrustumBitmap('1.jpg')).toBe(true));
      if (failure === 'lost bitmap') {
        expect(hasFrustumBitmap('0.jpg')).toBe(true);
        clearFrustumTextureCache();
      }
      expect(hasFrustumBitmap('0.jpg')).toBe(false);
      prefetch.update({ visible: [], nearby: [target] });
      prefetch.update({ visible: [target], nearby: [] });
      await waitFor(() => expect(hasFrustumBitmap('0.jpg')).toBe(true));
      expect(getImage.mock.calls.filter(([name]) => name === '0.jpg').map(([, access]) => access?.priority))
        .toEqual(['prefetch', 'visible']);
      prefetch.cancel();
    },
  );

  it('does not loop on a failed visible retry while the camera moves within the same tier', async () => {
    const getImage = vi.fn(async () => null);
    const getMetricImage = vi.fn(async () => null);
    const prefetch = createImagePlaneTexturePrefetch({ getImageSync: () => undefined, getImage, getMetricImage });
    const [target] = candidates(1);
    prefetch.update({ visible: [], nearby: [target] });
    await waitFor(() => expect(getMetricImage).toHaveBeenCalledOnce());
    prefetch.update({ visible: [target], nearby: [] });
    await waitFor(() => expect(getMetricImage).toHaveBeenCalledTimes(2));
    prefetch.update({ visible: [target], nearby: [] });
    prefetch.update({ visible: [target], nearby: [] });
    expect(getImage).toHaveBeenCalledTimes(2);
    prefetch.cancel();
  });

  it('does not let speculative reads fill the visible slots, and promotes a margin photo when it enters view', async () => {
    const getImage = vi.fn((_name: string, access?: DatasetAccessOptions) => {
      const { promise, resolve } = Promise.withResolvers<File | null>();
      access!.signal!.addEventListener('abort', () => resolve(null));
      return promise;
    });
    const prefetch = createImagePlaneTexturePrefetch({ getImageSync: () => undefined, getImage, getMetricImage: vi.fn() });
    const [first, next, a, b, c] = candidates(5);
    prefetch.update({ visible: [], nearby: [first, next] });
    expect(getImage).toHaveBeenCalledOnce();
    expect(getImage.mock.calls[0][1]?.priority).toBe('prefetch');
    prefetch.update({ visible: [first, a, b, c], nearby: [next] });
    expect(getImage.mock.calls[0][1]?.signal?.aborted).toBe(true);
    expect(getImage.mock.calls[1][0]).toBe('0.jpg');
    expect(getImage.mock.calls[1][1]?.priority).toBe('visible');
    await waitFor(() => expect(getImage).toHaveBeenCalledTimes(5));
    expect(getImage.mock.calls.slice(1).every(([, access]) => access?.priority === 'visible')).toBe(true);
    // Crossing the edge again must not abort an already-visible transfer.
    prefetch.update({ visible: [a, b, c], nearby: [first, next] });
    prefetch.update({ visible: [first, a, b, c], nearby: [next] });
    expect(getImage.mock.calls[1][1]?.signal?.aborted).toBe(false);
    prefetch.cancel();
  });

  it('cancels obsolete reads while preserving overlaps and ignores late completions after replacement', async () => {
    const decode = vi.fn(async () => buildImageBitmap({ width: 16, height: 16 }));
    vi.stubGlobal('createImageBitmap', decode);
    const pending = new Map<string, { resolve: (file: File | null) => void; signal: AbortSignal }>();
    const getImage = vi.fn((name: string, options?: DatasetAccessOptions) => {
      const { promise, resolve } = Promise.withResolvers<File | null>();
      pending.set(name, { resolve, signal: options!.signal! });
      return promise;
    });
    const dataset = { getImageSync: () => undefined, getImage, getMetricImage: vi.fn() };
    const prefetch = createImagePlaneTexturePrefetch(dataset);
    const [first, kept, next, last, queued] = candidates(5);
    prefetch.update({ visible: [first, kept, next, last, queued], nearby: [] });
    prefetch.update({ visible: [kept, last], nearby: [] });
    expect(pending.get('0.jpg')!.signal.aborted).toBe(true);
    expect(pending.get('1.jpg')!.signal.aborted).toBe(false);
    pending.get('0.jpg')!.resolve(buildFile('obsolete'));
    pending.get('2.jpg')!.resolve(null);
    pending.get('1.jpg')!.resolve(buildFile('kept'));
    await waitFor(() => expect(hasFrustumBitmap('1.jpg')).toBe(true));
    prefetch.cancel();
    expect(pending.get('3.jpg')!.signal.aborted).toBe(true);
    pending.get('3.jpg')!.resolve(buildFile('replaced'));
    await Promise.resolve();
    expect(getImage).toHaveBeenCalledTimes(4);
    expect(dataset.getMetricImage).not.toHaveBeenCalled();
    expect(decode).toHaveBeenCalledOnce();
    expect(hasFrustumBitmap('0.jpg')).toBe(false);
    expect(hasFrustumBitmap('3.jpg')).toBe(false);
  });
});
