import { useCallback, useEffect, useMemo, useRef, type MutableRefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { AutoRotateMode, AxesCoordinateSystem, CameraMode, HorizonLockMode } from '../../store/core/types';
import { CAMERA, CONTROLS } from '../../theme';
import { getWorldUp } from '../../utils/coordinateSystems';
import {
  easeOutCubic,
  getKeyboardMovementAcceleration,
  getKeyboardMoveSpeed,
} from './trackballControlsViewModel';
import {
  computeGotoFrameQuaternion,
  getAutoRotateDelta,
  getCappedFrameDeltaMs,
  getFrameDamping,
  getOrbitDistanceStep,
  shouldApplyAngularVelocity,
  type XYVelocity,
} from './trackballFramePolicy';
import type { TrackballAnimationTarget } from './useTrackballFlyTo';
import { hasTrackballRenderActivity } from './sceneRenderActivityPolicy';

interface TrackballFrameLoopOptions {
  camera: THREE.Camera;
  cameraMode: CameraMode;
  radius: number;
  /** WASD/QE keyboard movement speed; mouse and scroll use flySpeed elsewhere. */
  wasdSpeed: number;
  autoRotateMode: AutoRotateMode;
  autoRotateSpeed: number;
  axesCoordinateSystem: AxesCoordinateSystem;
  enabledRef: MutableRefObject<boolean>;
  isDraggingRef: MutableRefObject<boolean>;
  interactingRef?: MutableRefObject<boolean>;
  horizonLockRef: MutableRefObject<HorizonLockMode>;
  worldUpRef: MutableRefObject<THREE.Vector3>;
  targetVecRef: MutableRefObject<THREE.Vector3>;
  cameraQuatRef: MutableRefObject<THREE.Quaternion>;
  distanceRef: MutableRefObject<number>;
  targetDistanceRef: MutableRefObject<number>;
  angularVelocityRef: MutableRefObject<XYVelocity>;
  flyVelocityRef: MutableRefObject<THREE.Vector3>;
  keysPressedRef: MutableRefObject<Set<string>>;
  animationTargetRef: MutableRefObject<TrackballAnimationTarget | null>;
}

interface TrackballFrameLoopApi {
  applyRotation: (deltaX: number, deltaY: number) => void;
  updateCamera: () => void;
}

export function useTrackballFrameLoop({
  camera,
  cameraMode,
  radius,
  wasdSpeed,
  autoRotateMode,
  autoRotateSpeed,
  axesCoordinateSystem,
  enabledRef,
  isDraggingRef,
  interactingRef,
  horizonLockRef,
  worldUpRef,
  targetVecRef,
  cameraQuatRef,
  distanceRef,
  targetDistanceRef,
  angularVelocityRef,
  flyVelocityRef,
  keysPressedRef,
  animationTargetRef,
}: TrackballFrameLoopOptions): TrackballFrameLoopApi {
  const lastFrameTime = useRef(0);
  const quatX = useRef(new THREE.Quaternion());
  const quatY = useRef(new THREE.Quaternion());
  const scratchLocalX = useRef(new THREE.Vector3());
  const scratchLocalY = useRef(new THREE.Vector3());
  const scratchForward = useRef(new THREE.Vector3());
  const scratchRight = useRef(new THREE.Vector3());
  const scratchOffset = useRef(new THREE.Vector3());

  useEffect(() => {
    let hiddenAt: number | null = null;
    const onVisibilityChange = () => {
      const now = performance.now();
      lastFrameTime.current = 0;
      if (document.hidden) {
        hiddenAt = now;
      } else if (hiddenAt !== null) {
        const animation = animationTargetRef.current;
        if (animation) animation.startTime += Math.max(0, now - Math.max(hiddenAt, animation.startTime));
        hiddenAt = null;
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [animationTargetRef]);

  const absoluteWorldUp = useMemo(() => {
    const up = getWorldUp(axesCoordinateSystem);
    return new THREE.Vector3(...up);
  }, [axesCoordinateSystem]);

  const applyRotation = useCallback((deltaX: number, deltaY: number) => {
    if (Math.abs(deltaX) < 1e-10 && Math.abs(deltaY) < 1e-10) return;

    if (horizonLockRef.current !== 'off') {
      const worldUp = worldUpRef.current;
      const localX = scratchLocalX.current.set(1, 0, 0).applyQuaternion(cameraQuatRef.current);
      const forward = scratchForward.current.set(0, 0, -1).applyQuaternion(cameraQuatRef.current);
      const forwardDotUp = forward.dot(worldUp);
      const currentElevation = Math.asin(Math.max(-1, Math.min(1, -forwardDotUp)));
      const maxElevation = Math.PI / 2 - 0.02;
      const newElevation = currentElevation + deltaY;
      const clampedDeltaY = newElevation > maxElevation
        ? maxElevation - currentElevation
        : newElevation < -maxElevation
          ? -maxElevation - currentElevation
          : deltaY;

      quatY.current.setFromAxisAngle(worldUp, -deltaX);
      quatX.current.setFromAxisAngle(localX, -clampedDeltaY);
      cameraQuatRef.current.premultiply(quatX.current);
      cameraQuatRef.current.premultiply(quatY.current);
      cameraQuatRef.current.normalize();
      return;
    }

    const localX = scratchLocalX.current.set(1, 0, 0).applyQuaternion(cameraQuatRef.current);
    const localY = scratchLocalY.current.set(0, 1, 0).applyQuaternion(cameraQuatRef.current);

    quatY.current.setFromAxisAngle(localY, -deltaX);
    quatX.current.setFromAxisAngle(localX, -deltaY);
    cameraQuatRef.current.premultiply(quatX.current);
    cameraQuatRef.current.premultiply(quatY.current);
    cameraQuatRef.current.normalize();
  }, [cameraQuatRef, horizonLockRef, worldUpRef]);

  const updateCamera = useCallback(() => {
    if (cameraMode === 'orbit') {
      const offset = scratchOffset.current.set(0, 0, distanceRef.current);
      offset.applyQuaternion(cameraQuatRef.current);

      camera.position.copy(targetVecRef.current).add(offset);
      camera.quaternion.copy(cameraQuatRef.current);
      camera.updateMatrixWorld();
      return;
    }

    camera.quaternion.copy(cameraQuatRef.current);
    camera.updateMatrixWorld();
  }, [camera, cameraMode, cameraQuatRef, distanceRef, targetVecRef]);

  const updateKeyboardMovement = useCallback((frameFlyDamping?: number) => {
    if (keysPressedRef.current.size === 0 && flyVelocityRef.current.lengthSq() === 0) {
      return false;
    }

    if (keysPressedRef.current.size > 0) {
      const moveSpeed = getKeyboardMoveSpeed(
        radius,
        CONTROLS.moveSpeedMultiplier,
        wasdSpeed,
        CONTROLS.shiftSpeedBoost,
        keysPressedRef.current
      );
      const forward = scratchForward.current.set(0, 0, -1).applyQuaternion(cameraQuatRef.current);
      const right = scratchRight.current.set(1, 0, 0).applyQuaternion(cameraQuatRef.current);
      const acceleration = getKeyboardMovementAcceleration(keysPressedRef.current, {
        forward,
        right,
        up: absoluteWorldUp,
      }, moveSpeed);

      flyVelocityRef.current.add(acceleration);
    }
    flyVelocityRef.current.multiplyScalar(frameFlyDamping ?? CONTROLS.flyDamping);

    if (flyVelocityRef.current.lengthSq() <= 1e-8) {
      flyVelocityRef.current.set(0, 0, 0);
      return false;
    }

    if (cameraMode === 'fly') {
      camera.position.add(flyVelocityRef.current);
    } else {
      targetVecRef.current.add(flyVelocityRef.current);
    }
    return true;
  }, [absoluteWorldUp, camera, cameraMode, cameraQuatRef, flyVelocityRef, keysPressedRef, radius, targetVecRef, wasdSpeed]);

  useFrame((state) => {
    const active = hasTrackballRenderActivity({
      enabled: enabledRef.current,
      interacting: interactingRef?.current ?? isDraggingRef.current,
      animating: animationTargetRef.current !== null,
      keys: keysPressedRef.current,
      angularVelocity: angularVelocityRef.current,
      minAngularVelocity: CONTROLS.minVelocity,
      flyVelocityLength: flyVelocityRef.current.length(),
      orbitDistanceDelta: cameraMode === 'orbit' ? targetDistanceRef.current - distanceRef.current : 0,
      autoRotate: cameraMode === 'orbit' && autoRotateMode !== 'off',
    });
    const now = performance.now();
    // An idle/hidden interval is not a simulation step. Keep normal frame damping on wake.
    const frameDeltaMs = lastFrameTime.current === 0
      ? CAMERA.frameTimeMs
      : getCappedFrameDeltaMs(now, lastFrameTime.current, 100);
    lastFrameTime.current = active ? now : 0;
    // Checking before the tick includes one final settling frame for camera-dependent consumers.
    if (active) state.invalidate();

    if (!enabledRef.current) {
      angularVelocityRef.current.x = 0;
      angularVelocityRef.current.y = 0;
      flyVelocityRef.current.set(0, 0, 0);
      animationTargetRef.current = null;
      return;
    }

    if (animationTargetRef.current) {
      const anim = animationTargetRef.current;
      const elapsed = now - anim.startTime;
      const progress = Math.min(elapsed / anim.duration, 1);
      const easedProgress = easeOutCubic(progress);

      camera.position.lerpVectors(anim.startPosition, anim.endPosition, easedProgress);
      // Horizon lock ON/'flip': keep every interpolated frame level instead of letting the raw
      // slerp roll the horizon mid-flight and re-level only at the end. Lock OFF => raw slerp.
      computeGotoFrameQuaternion(
        camera.quaternion,
        anim.startQuaternion,
        anim.endQuaternion,
        easedProgress,
        horizonLockRef.current,
        worldUpRef.current
      );
      targetVecRef.current.lerpVectors(anim.startTarget, anim.endTarget, easedProgress);
      distanceRef.current = anim.startDistance + (anim.endDistance - anim.startDistance) * easedProgress;
      targetDistanceRef.current = distanceRef.current;
      cameraQuatRef.current.copy(camera.quaternion);
      camera.updateMatrixWorld();

      if (progress >= 1) {
        animationTargetRef.current = null;
      }
      return;
    }

    let needsUpdate = false;
    const frameDamping = getFrameDamping(CONTROLS.damping, frameDeltaMs, CAMERA.frameTimeMs);
    const frameFlyDamping = getFrameDamping(CONTROLS.flyDamping, frameDeltaMs, CAMERA.frameTimeMs);

    if (cameraMode === 'orbit') {
      const distanceStep = getOrbitDistanceStep(
        distanceRef.current,
        targetDistanceRef.current,
        0.0001,
        CAMERA.zoomTransitionFactor
      );
      if (distanceStep.changed) {
        distanceRef.current = distanceStep.distance;
        needsUpdate = true;
      }

      if (!isDraggingRef.current) {
        if (shouldApplyAngularVelocity(angularVelocityRef.current, CONTROLS.minVelocity)) {
          applyRotation(angularVelocityRef.current.x, angularVelocityRef.current.y);
          needsUpdate = true;
          angularVelocityRef.current.x *= frameDamping;
          angularVelocityRef.current.y *= frameDamping;
        } else if (autoRotateMode !== 'off') {
          const autoRotateDelta = getAutoRotateDelta(autoRotateMode, autoRotateSpeed, frameDeltaMs);
          quatY.current.setFromAxisAngle(worldUpRef.current, autoRotateDelta);
          cameraQuatRef.current.premultiply(quatY.current);
          cameraQuatRef.current.normalize();
          needsUpdate = true;
        }
      }

      if (updateKeyboardMovement(frameFlyDamping)) {
        needsUpdate = true;
      }

      if (needsUpdate) {
        updateCamera();
      }
      return;
    }

    let needsQuatUpdate = false;

    if (!isDraggingRef.current && shouldApplyAngularVelocity(angularVelocityRef.current, CONTROLS.minVelocity)) {
      applyRotation(angularVelocityRef.current.x, angularVelocityRef.current.y);
      needsQuatUpdate = true;
      angularVelocityRef.current.x *= frameDamping;
      angularVelocityRef.current.y *= frameDamping;
    }

    updateKeyboardMovement(frameFlyDamping);

    if (needsQuatUpdate) {
      camera.quaternion.copy(cameraQuatRef.current);
    }
    camera.updateMatrixWorld();
  }, -2);

  return { applyRotation, updateCamera };
}
