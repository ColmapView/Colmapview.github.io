import { useEffect, useLayoutEffect, useMemo } from 'react';
import { addAfterEffect, useFrame } from '@react-three/fiber';
import type * as THREE from 'three';
import { isRecordingGifNow } from '../../../store/selectors/cameraSelectors';
import { requestSceneRender } from '../../../utils/sceneRenderInvalidation';
import { createPointMotion } from './pointMotion';

/** Own the main geometry and its optional, draw-only motion index together. */
export function usePointMotionDraw(geometry: THREE.BufferGeometry | null, enabled: boolean): void {
  const motion = useMemo(() => geometry && createPointMotion(geometry.getAttribute('position').count), [geometry]);

  useLayoutEffect(() => {
    if (!geometry || !motion || !enabled) return;
    // Manual renders (screenshots) and raycasts between frames must see every
    // row. Fiber's after-effect also runs when Three culled the whole cloud.
    const restore = () => {
      if (geometry.index !== null) geometry.setIndex(null);
    };
    const unsubscribe = addAfterEffect(restore);
    return () => {
      unsubscribe();
      restore();
      motion.reset();
    };
  }, [geometry, motion, enabled]);

  // Trackball updates at -2. Recorders render inside the frame, before Fiber.
  useFrame(({ camera, frameloop }) => {
    if (!geometry || !motion || !enabled) return;
    if (isRecordingGifNow()) {
      motion.reset();
      return;
    }
    const remaining = motion.update(camera, performance.now());
    if (remaining === 0) return;
    geometry.setIndex(motion.index);
    // The shared scheduler coalesces deadlines. An earlier wake will recheck
    // the pose and request the balance, even after the last input event.
    if (frameloop === 'demand') requestSceneRender(remaining);
  }, -1);

  useEffect(() => () => {
    if (!geometry) return;
    // Three releases only the index attached at the time of disposal.
    if (motion?.index) geometry.setIndex(motion.index);
    geometry.dispose();
    if (motion?.index) geometry.setIndex(null);
  }, [geometry, motion]);
}
