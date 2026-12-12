import { useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { DatasetManager } from '../../dataset';
import { useFrustumTextureGeneration } from '../../hooks/useFrustumTexture';
import { requestSceneRender } from '../../utils/sceneRenderInvalidation';
import type { ImagePlaneRenderItem } from './cameraFrustumPlaneLayerPolicy';
import { getFrustumPlaneCullDelay } from './frustumPlaneViewCullingPolicy';
import { createImagePlaneTexturePrefetch } from './imagePlaneTexturePrefetch';
import { buildImagePlaneIndex, selectImagePlaneWorkingSet, type ImagePlaneCandidate } from './imagePlaneWorkingSet';

const EMPTY: ImagePlaneCandidate[] = [];

export function useImagePlaneWorkingSet(
  groupRef: RefObject<THREE.Group | null>,
  candidates: ImagePlaneCandidate[],
  items: ImagePlaneRenderItem[],
  dataset: DatasetManager,
  selectedImageId: number | null,
  hoveredImageId: number | null,
) {
  const generation = useFrustumTextureGeneration();
  const index = useMemo(() => buildImagePlaneIndex(candidates), [candidates]);
  const prefetch = useMemo(() => createImagePlaneTexturePrefetch(dataset), [dataset]);
  const [mounted, setMounted] = useState<{ source: ImagePlaneCandidate[]; planes: ImagePlaneCandidate[] } | null>(null);
  const lastCheck = useRef<number | null>(null);
  const previousItems = useRef(items);
  const poseRef = useRef({
    view: new THREE.Matrix4(), previousView: new THREE.Matrix4(), projection: new THREE.Matrix4(), height: 0,
  });

  useLayoutEffect(() => () => prefetch.cancel(), [prefetch, generation]);
  useLayoutEffect(() => {
    lastCheck.current = null;
    requestSceneRender();
  }, [prefetch, generation, candidates, selectedImageId, hoveredImageId]);

  useLayoutEffect(() => {
    const previous = previousItems.current;
    previousItems.current = items;
    // Only crossing zero changes eligibility. Recoloring and fading a visible
    // plane must not reset the culling deadline or replace its texture lease.
    if (lastCheck.current === null) return;
    if (items.some(({ style }, index) => (style.opacity > 0) !== (previous[index].style.opacity > 0))) {
      lastCheck.current = null;
    }
    // The fallback's per-instance colors are written imperatively, even when
    // there are no mounted textures to invalidate the scene.
    requestSceneRender();
  }, [items]);

  useFrame(({ camera, size }) => {
    const group = groupRef.current;
    const pose = poseRef.current;
    if (!group) return;
    // Trackball updates at priority -2, before Three updates matrices for drawing.
    camera.updateWorldMatrix(true, false);
    group.updateWorldMatrix(true, false);
    pose.view.multiplyMatrices(camera.matrixWorldInverse, group.matrixWorld);
    if (lastCheck.current !== null && pose.height === size.height
      && pose.previousView.equals(pose.view) && pose.projection.equals(camera.projectionMatrix)) return;
    const now = performance.now();
    const delay = getFrustumPlaneCullDelay(now, lastCheck.current);
    if (delay > 0) {
      // Complete the final dirty sample even if the controls stop drawing now.
      requestSceneRender(delay);
      return;
    }
    lastCheck.current = now;
    pose.previousView.copy(pose.view);
    pose.projection.copy(camera.projectionMatrix);
    pose.height = size.height;
    const next = selectImagePlaneWorkingSet(index, items, pose.view, pose.projection, pose.height, selectedImageId, hoveredImageId);
    prefetch.update(next);
    // A priority reorder can change pending work without remounting any planes.
    if (mounted?.source === candidates && mounted.planes.length === next.visible.length
      && next.visible.every(plane => mounted.planes.includes(plane))) return;
    setMounted({ source: candidates, planes: next.visible });
    requestSceneRender();
  });

  // A replaced reconstruction/selection must never display the previous list for a frame.
  return mounted?.source === candidates ? mounted.planes : EMPTY;
}
