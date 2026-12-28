import { useEffect, useRef, type MutableRefObject } from 'react';
import * as THREE from 'three';
import type { Reconstruction } from '../../types/colmap';
import type { Sim3dEuler } from '../../types/sim3d';
import type { ViewDirection } from '../../store/stores/uiStore';
import type { CameraViewState, HorizonLockMode } from '../../store/core/types';
import { computeCameraRotateCenter, computeDefaultReferenceCameraPose } from './defaultReferenceCameraPolicy';
import {
  buildCameraViewStateHash,
  getResetViewVectors,
  getViewDirectionVectors,
} from './trackballControlsViewModel';
import {
  applyTrackballViewVectors,
  clearTrackballMotion,
  getTrackballInitialDistance,
} from './trackballCameraLifecyclePolicy';
import type { CameraRefs, MotionRefs, TrackballStateSetter } from './trackballCameraLifecycleTypes';
export type { TrackballStateSetter } from './trackballCameraLifecycleTypes';
export { useTrackballModeSync } from './useTrackballModeSync';
export { useTrackballProjectionSync } from './useTrackballProjectionSync';
import { createTrackballControlsApi } from './trackballControlsApi';
import { useTrackballUrlCameraRestore } from './useTrackballUrlCameraRestore';
import { requestSceneRender } from '../../utils/sceneRenderInvalidation';

const IDENTITY_SIM3D_EULER: Sim3dEuler = {
  scale: 1,
  rotationX: 0,
  rotationY: 0,
  rotationZ: 0,
  translationX: 0,
  translationY: 0,
  translationZ: 0,
};

interface ViewResetOptions extends CameraRefs, MotionRefs {
  target: [number, number, number];
  radius: number;
  resetTrigger: number;
  viewDirection?: ViewDirection | null;
  viewTrigger: number;
  camera: THREE.Camera;
  reconstruction?: Reconstruction | null;
  transform?: Sim3dEuler;
  horizonLock: HorizonLockMode;
  worldUpVec: THREE.Vector3;
  horizonLockRef: MutableRefObject<HorizonLockMode>;
  worldUpRef: MutableRefObject<THREE.Vector3>;
}

export function useTrackballViewResets({
  target,
  radius,
  resetTrigger,
  viewDirection,
  viewTrigger,
  camera,
  reconstruction = null,
  transform = IDENTITY_SIM3D_EULER,
  horizonLock,
  worldUpVec,
  horizonLockRef,
  worldUpRef,
  targetVecRef,
  cameraQuatRef,
  distanceRef,
  targetDistanceRef,
  angularVelocityRef,
  flyVelocityRef,
}: ViewResetOptions): void {
  const [targetX, targetY, targetZ] = target;
  const lastResetTriggerRef = useRef(resetTrigger);
  const lastViewTriggerRef = useRef(viewTrigger);
  const lastHorizonLockRef = useRef(horizonLock);
  const prevReconstructionRef = useRef<Reconstruction | null>(reconstruction);
  const transformRef = useRef(transform);
  useEffect(() => {
    transformRef.current = transform;
  }, [transform]);

  useEffect(() => {
    const isReset = resetTrigger !== lastResetTriggerRef.current;
    lastResetTriggerRef.current = resetTrigger;
    const isNewReconstruction = prevReconstructionRef.current === null && reconstruction !== null;
    prevReconstructionRef.current = reconstruction;

    if (!isReset && !isNewReconstruction && distanceRef.current !== 5) return;

    const refPose = computeDefaultReferenceCameraPose(
      reconstruction,
      transformRef.current,
      [targetX, targetY, targetZ],
      radius,
      horizonLockRef.current,
      worldUpRef.current,
    );
    if (refPose) {
      targetVecRef.current.copy(refPose.target);
      cameraQuatRef.current.copy(refPose.quaternion);
      distanceRef.current = refPose.distance;
      targetDistanceRef.current = refPose.distance;
      camera.position.copy(refPose.position);
      camera.quaternion.copy(refPose.quaternion);
      clearTrackballMotion(angularVelocityRef.current, flyVelocityRef.current);
      requestSceneRender();
      return;
    }

    const cameraCenter = computeCameraRotateCenter(reconstruction, transformRef.current);
    if (cameraCenter) {
      targetVecRef.current.copy(cameraCenter);
    } else {
      targetVecRef.current.set(targetX, targetY, targetZ);
    }
    distanceRef.current = getTrackballInitialDistance(radius);
    targetDistanceRef.current = distanceRef.current;

    applyTrackballViewVectors(
      camera,
      targetVecRef.current,
      cameraQuatRef.current,
      getResetViewVectors(distanceRef.current, horizonLockRef.current !== 'off', worldUpRef.current)
    );
    clearTrackballMotion(angularVelocityRef.current, flyVelocityRef.current);
    requestSceneRender();
  }, [
    targetX,
    targetY,
    targetZ,
    radius,
    resetTrigger,
    reconstruction,
    camera,
    targetVecRef,
    cameraQuatRef,
    distanceRef,
    targetDistanceRef,
    horizonLockRef,
    worldUpRef,
    angularVelocityRef,
    flyVelocityRef,
  ]);

  useEffect(() => {
    const isTriggered = viewTrigger !== lastViewTriggerRef.current;
    lastViewTriggerRef.current = viewTrigger;

    if (!isTriggered || !viewDirection) return;

    if (viewDirection === 'reset') {
      const refPose = computeDefaultReferenceCameraPose(
        reconstruction,
        transformRef.current,
        [targetX, targetY, targetZ],
        radius,
        horizonLockRef.current,
        worldUpRef.current,
      );
      if (refPose) {
        targetVecRef.current.copy(refPose.target);
        cameraQuatRef.current.copy(refPose.quaternion);
        distanceRef.current = refPose.distance;
        targetDistanceRef.current = refPose.distance;
        camera.position.copy(refPose.position);
        camera.quaternion.copy(refPose.quaternion);
        clearTrackballMotion(angularVelocityRef.current, flyVelocityRef.current);
        requestSceneRender();
        return;
      }
    }

    const cameraCenter = computeCameraRotateCenter(reconstruction, transformRef.current);
    if (cameraCenter) {
      targetVecRef.current.copy(cameraCenter);
    } else {
      targetVecRef.current.set(targetX, targetY, targetZ);
    }
    distanceRef.current = getTrackballInitialDistance(radius);
    targetDistanceRef.current = distanceRef.current;

    applyTrackballViewVectors(
      camera,
      targetVecRef.current,
      cameraQuatRef.current,
      getViewDirectionVectors(
        viewDirection,
        distanceRef.current,
        horizonLockRef.current !== 'off',
        worldUpRef.current
      )
    );
    clearTrackballMotion(angularVelocityRef.current, flyVelocityRef.current);
    requestSceneRender();
  }, [
    targetX,
    targetY,
    targetZ,
    radius,
    viewTrigger,
    viewDirection,
    reconstruction,
    camera,
    targetVecRef,
    cameraQuatRef,
    distanceRef,
    targetDistanceRef,
    horizonLockRef,
    worldUpRef,
    angularVelocityRef,
    flyVelocityRef,
  ]);

  useEffect(() => {
    const modeChanged = lastHorizonLockRef.current !== horizonLock;
    lastHorizonLockRef.current = horizonLock;

    if (!modeChanged) return;

    distanceRef.current = getTrackballInitialDistance(radius);
    targetDistanceRef.current = distanceRef.current;

    applyTrackballViewVectors(
      camera,
      targetVecRef.current,
      cameraQuatRef.current,
      getResetViewVectors(distanceRef.current, horizonLock !== 'off', worldUpVec)
    );
    clearTrackballMotion(angularVelocityRef.current, flyVelocityRef.current);
    requestSceneRender();
  }, [
    horizonLock,
    camera,
    worldUpVec,
    radius,
    targetVecRef,
    cameraQuatRef,
    distanceRef,
    targetDistanceRef,
    angularVelocityRef,
    flyVelocityRef,
  ]);
}

interface ViewStateSyncOptions extends CameraRefs {
  camera: THREE.Camera;
  hasReconstruction: boolean;
  enabledRef: MutableRefObject<boolean>;
  draggingRef: MutableRefObject<boolean>;
  wheelHandledRef: MutableRefObject<boolean>;
  isAnimatingRef?: MutableRefObject<unknown>;
  getCurrentViewState: () => CameraViewState;
  setTrackballState: TrackballStateSetter;
  navActions: {
    setCurrentViewState: (state: CameraViewState) => void;
  };
}

export function useTrackballViewStateSync({
  camera,
  hasReconstruction,
  enabledRef,
  draggingRef,
  wheelHandledRef,
  isAnimatingRef,
  getCurrentViewState,
  setTrackballState,
  navActions,
  targetVecRef,
  cameraQuatRef,
  distanceRef,
  targetDistanceRef,
}: ViewStateSyncOptions): void {
  const lastSyncedStateRef = useRef('');

  useEffect(() => {
    const controls = createTrackballControlsApi({
      enabled: enabledRef,
      dragging: draggingRef,
      wheelHandled: wheelHandledRef,
      getCurrentViewState,
    });

    setTrackballState({ controls });
    return () => setTrackballState({ controls: null });
  }, [setTrackballState, enabledRef, draggingRef, wheelHandledRef, getCurrentViewState]);

  useTrackballUrlCameraRestore({
    hasReconstruction,
    camera,
    targetVecRef,
    cameraQuatRef,
    distanceRef,
    targetDistanceRef,
  });

  useEffect(() => {
    const syncViewState = () => {
      if (isAnimatingRef?.current) return;

      const state = getCurrentViewState();
      const stateHash = buildCameraViewStateHash(state);
      if (stateHash !== lastSyncedStateRef.current) {
        lastSyncedStateRef.current = stateHash;
        navActions.setCurrentViewState(state);
      }
    };

    syncViewState();
    const interval = setInterval(syncViewState, 500);

    return () => {
      clearInterval(interval);
    };
  }, [getCurrentViewState, isAnimatingRef, navActions]);
}
