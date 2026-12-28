import { useEffect, type MutableRefObject } from 'react';
import * as THREE from 'three';
import type { CameraProjection } from '../../store/core/types';
import { requestSceneRender } from '../../utils/sceneRenderInvalidation';
import {
  createTrackballProjectionCamera,
  syncOrthographicCameraAspect,
  syncPerspectiveCameraFov,
} from './trackballCameraLifecyclePolicy';
import type { TrackballStateSetter } from './trackballCameraLifecycleTypes';

interface ProjectionSyncOptions {
  cameraProjection: CameraProjection;
  cameraFov: number;
  camera: THREE.Camera;
  size: { width: number; height: number };
  setTrackballState: TrackballStateSetter;
  distanceRef: MutableRefObject<number>;
  orthoZoomRef: MutableRefObject<number>;
  cameraQuatRef: MutableRefObject<THREE.Quaternion>;
}

export function useTrackballProjectionSync({
  cameraProjection,
  cameraFov,
  camera,
  size,
  setTrackballState,
  distanceRef,
  orthoZoomRef,
  cameraQuatRef,
}: ProjectionSyncOptions): void {
  useEffect(() => {
    const isOrtho = camera instanceof THREE.OrthographicCamera;
    const wantsOrtho = cameraProjection === 'orthographic';
    if (isOrtho === wantsOrtho) return;

    const aspect = size.height > 0 ? size.width / size.height : 1;
    const currentPosition = camera.position.clone();
    const currentQuaternion = camera.quaternion.clone();

    if (wantsOrtho) {
      orthoZoomRef.current = 1;
    }

    const newCamera = createTrackballProjectionCamera({
      projection: cameraProjection,
      cameraFov,
      aspect,
      distance: distanceRef.current,
      position: currentPosition,
      quaternion: currentQuaternion,
    });
    setTrackballState({ camera: newCamera });

    cameraQuatRef.current.copy(currentQuaternion);
    requestSceneRender();
  }, [
    cameraProjection,
    cameraFov,
    camera,
    setTrackballState,
    size.width,
    size.height,
    distanceRef,
    orthoZoomRef,
    cameraQuatRef,
  ]);

  // Preserve world-unit top/bottom extents on resize while keeping aspect correct.
  useEffect(() => {
    if (syncOrthographicCameraAspect(camera, size.width, size.height)) {
      requestSceneRender();
    }
  }, [camera, size.width, size.height]);

  useEffect(() => {
    syncPerspectiveCameraFov(camera, cameraFov);
    requestSceneRender();
  }, [cameraFov, camera]);
}
