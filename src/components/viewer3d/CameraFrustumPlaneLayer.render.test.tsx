import type { ReactElement } from 'react';
import type * as Fiber from '@react-three/fiber';
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { DatasetManager } from '../../dataset';
import { buildCamera, buildDatasetState, buildImage, buildLoadedFiles } from '../../test/builders';
import { subscribeSceneRenderInvalidation } from '../../utils/sceneRenderInvalidation';
import { ImagePlaneFrustumPlanes } from './CameraFrustumPlaneLayer';
import type { FrustumPlane } from './FrustumPlane';
import { ImagePlaneFallbacks } from './ImagePlaneFallbacks';
import { SPLAT_PSNR_GREEN, SPLAT_PSNR_RED, SPLAT_PSNR_UNAVAILABLE_COLOR } from '../../splat/metrics/psnrFormat';
import { buildImagePlaneCandidates } from './imagePlaneWorkingSet';
import { useImagePlaneWorkingSet } from './useImagePlaneWorkingSet';

type Frame = (state: { camera: THREE.Camera; size: { height: number } }) => void;
const frame = vi.hoisted(() => ({ tick: vi.fn<Frame>() as Frame }));
vi.mock('@react-three/fiber', async importOriginal => {
  const fiber = await importOriginal<typeof Fiber>();
  return { ...fiber, useFrame: (callback: Frame) => { frame.tick = callback; } };
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('image planes under demand rendering', () => {
  it('retains the textured plane and refreshes fallback colors during metric and opacity changes', () => {
    const state = buildDatasetState({
      sourceType: 'local',
      loadedFiles: {
        ...buildLoadedFiles(),
        nativeMedia: {
          source: { kind: 'local', files: new Map() },
          selection: { schema: 'colmap', metadataPath: '', sceneRoot: '', split: null },
          bindings: new Map([['1.jpg', { sourceImagePath: '1.jpg', width: 640, height: 480, frameIndex: 1 }]]),
          diagnostics: [], metadataFrameCount: 2,
        },
      },
    });
    const dataset = new DatasetManager(() => state);
    const reads = vi.spyOn(dataset, 'getImage').mockImplementation((_name, options) => {
      const { promise, resolve } = Promise.withResolvers<File | null>();
      options!.signal!.addEventListener('abort', () => resolve(null));
      return promise;
    });
    const camera = new THREE.PerspectiveCamera(90, 1, 0.1, 100);
    const tick = () => act(() => frame.tick({ camera, size: { height: 600 } }));
    const initial: Parameters<typeof ImagePlaneFrustumPlanes>[0] = {
      dataset, cameraScale: 1, hoveredImageId: 0, selectedImageId: null,
      frustums: [0, 1].map(imageId => ({
        image: buildImage({ imageId, name: `${imageId}.jpg` }), camera: buildCamera(),
        position: new THREE.Vector3(imageId, 0, -8), quaternion: new THREE.Quaternion(0, 1, 0, 0),
        cameraIndex: 0, numPoints3D: 0,
      })),
      matchedImageIds: new Set(), pendingDeletions: new Set(), imageFrameIndexMap: new Map(),
      lastNavigationToImageId: null, frustumColorMode: 'splatPsnr', splatPsnrByImage: new Map(),
      frustumSingleColor: '#fff', matchesColor: '#fff', selectionPlaneOpacity: 0.8,
      matchesOpacity: 1, unselectedCameraOpacity: 1, undistortionEnabled: false, undistortionMode: 'cropped',
      onClick: vi.fn(), onContextMenu: vi.fn(), onHover: vi.fn(), touchMode: false,
    };
    const { result, rerender } = renderHook(ImagePlaneFrustumPlanes, { initialProps: initial });
    result.current.props.ref.current = new THREE.Group();
    type Plane = ReactElement<Parameters<typeof FrustumPlane>[0]>;
    const planes = () => result.current.props.children[1] as Plane[];
    const fallback = () => result.current.props.children[0].props as Parameters<typeof ImagePlaneFallbacks>[0];
    tick();
    expect(planes().map(plane => plane.props.image.name)).toEqual(['1.jpg']);
    expect(planes()[0].props.color).toBe(SPLAT_PSNR_UNAVAILABLE_COLOR);
    const firstKey = planes()[0].key;
    const mounted = fallback().mounted;
    const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial(), 2);
    const batch = renderHook(ImagePlaneFallbacks, {
      initialProps: { ...fallback(), candidates: [...fallback().candidates], items: [...fallback().items] },
    });
    batch.result.current!.props.ref.current = mesh;
    batch.rerender(fallback());
    const matrixVersion = mesh.instanceMatrix.version;
    const colors = mesh.geometry.getAttribute('color');
    const metrics = new Map([[0, { psnr: 10, ssim: 0.9 }], [1, { psnr: 30, ssim: 0.2 }]]);
    rerender({ ...initial, splatPsnrByImage: metrics });
    expect(planes()[0].key).toBe(firstKey);
    expect(planes()[0].props.color).toBe(SPLAT_PSNR_GREEN);
    const restyled = { ...initial, splatPsnrByImage: metrics, frustumColorMode: 'splatSsim' as const, selectionPlaneOpacity: 0.4 };
    rerender(restyled);
    batch.rerender(fallback());
    expect(fallback().mounted).toBe(mounted);
    expect(planes()[0].key).toBe(firstKey);
    expect(planes()[0].props).toMatchObject({ color: SPLAT_PSNR_RED, selectionPlaneOpacity: 0.4 });
    expect(mesh.instanceMatrix.version).toBe(matrixVersion);
    expect(colors.getW(0)).toBeCloseTo(0.4);
    expect(colors.getY(0)).toBeCloseTo(new THREE.Color(SPLAT_PSNR_GREEN).g);
    expect(colors.getW(1)).toBe(0);
    tick();
    expect(reads).toHaveBeenCalledOnce();
    expect(reads.mock.calls[0][0]).toBe('1.jpg');
    expect(reads.mock.calls[0][1]?.signal?.aborted).toBe(false);
    rerender({ ...restyled, selectionPlaneOpacity: 0 });
    tick();
    expect(planes()).toHaveLength(0);
    expect(reads.mock.calls[0][1]?.signal?.aborted).toBe(true);
    const wake = vi.fn();
    const unsubscribe = subscribeSceneRenderInvalidation(wake);
    try {
      rerender(restyled);
      expect(wake).toHaveBeenCalled();
      tick();
      expect(planes().map(plane => plane.props.image.name)).toEqual(['1.jpg']);
    } finally {
      unsubscribe();
      batch.unmount();
      mesh.geometry.dispose();
      mesh.material.dispose();
      mesh.dispose();
    }
  });

  it('retains the same mounts through small movements and samples the final dirty pose without another input', () => {
    vi.useFakeTimers();
    let now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const camera = new THREE.PerspectiveCamera(90, 1, 0.1, 100);
    const groupRef = { current: new THREE.Group() };
    const dataset = new DatasetManager(() => ({ sourceType: 'url', imageUrlBase: 'https://example.invalid/', maskUrlBase: null, imageNameToUrl: null, loadedFiles: null }));
    const reads = vi.spyOn(dataset, 'getImage').mockImplementation((_name, options) => {
      const { promise, resolve } = Promise.withResolvers<File | null>();
      options!.signal!.addEventListener('abort', () => resolve(null));
      return promise;
    });
    const items = [0, 30].map((x, imageId) => ({
      frustum: {
        image: buildImage({ imageId, name: `${imageId}.jpg` }), camera: buildCamera(),
        position: new THREE.Vector3(x, 0, -8), quaternion: new THREE.Quaternion(0, 1, 0, 0),
        cameraIndex: 0, numPoints3D: 0,
      },
      style: { color: '#fff', opacity: 0.5 }, isMatched: false, wouldGoBack: false,
    }));
    const planes = buildImagePlaneCandidates(items.map(item => item.frustum), 1, dataset, null);
    const wake = vi.fn();
    const unsubscribe = subscribeSceneRenderInvalidation(wake);
    const tick = () => act(() => frame.tick({ camera, size: { height: 600 } }));
    try {
      const { result, unmount } = renderHook(() => useImagePlaneWorkingSet(groupRef, planes, items, dataset, null, null));
      tick();
      const first = result.current;
      expect(first.map(p => p.index)).toEqual([0]);
      now += 100;
      camera.position.x = 0.1;
      wake.mockClear();
      tick();
      expect(result.current).toBe(first);
      expect(wake).not.toHaveBeenCalled();
      expect(reads).toHaveBeenCalledOnce();
      now += 20;
      camera.position.x = 30;
      tick();
      expect(result.current).toBe(first);
      now += 60;
      act(() => vi.advanceTimersByTime(60));
      expect(wake).toHaveBeenCalledOnce();
      tick();
      expect(result.current.map(p => p.index)).toEqual([1]);
      expect(reads.mock.calls[0][1]?.signal?.aborted).toBe(true);
      expect(reads.mock.calls[1][0]).toBe('1.jpg');
      now += 100;
      groupRef.current.position.x = 30;
      tick();
      expect(result.current.map(p => p.index)).toEqual([0]);
      now += 100;
      camera.rotation.y = Math.PI;
      tick();
      expect(result.current).toHaveLength(0);
      expect(reads.mock.calls.every(([, access]) => access?.signal?.aborted)).toBe(true);
      unmount();
    } finally {
      unsubscribe();
    }
  });
});
