import * as THREE from 'three';
import type { Reconstruction } from '../../types/colmap';
import type { Sim3dEuler } from '../../types/sim3d';
import type { HorizonLockMode } from '../../store/types';
import { CONTROLS } from '../../theme';
import { isSphericalCameraModel } from '../../utils/cameraModelRegistry';
import { getImageWorldPose } from '../../utils/colmapTransforms';
import { createSim3dFromEuler } from '../../utils/sim3dTransforms';

export interface DefaultCameraPose {
  readonly position: THREE.Vector3;
  readonly quaternion: THREE.Quaternion;
  readonly target: THREE.Vector3;
  readonly distance: number;
  readonly referenceImageId: number;
}

const MAX_REFERENCE_SAMPLES = 256;
const MIN_FORWARD_ALIGNMENT = 0.25;
// COLMAP camera optical axis is +Z (+Y down); Three.js camera looks down -Z (+Y up).
const COLMAP_TO_THREE_FLIP = new THREE.Quaternion().setFromAxisAngle(
  new THREE.Vector3(1, 0, 0),
  Math.PI,
);

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[mid] : 0.5 * (sorted[mid - 1] + sorted[mid]);
}

interface SampledCameraPose {
  readonly imageId: number;
  readonly position: THREE.Vector3;
  readonly forward: THREE.Vector3;
}

function sampleSortedImages(
  reconstruction: Reconstruction,
  nonSphericalOnly: boolean,
): SampledCameraPose[] {
  const ids: number[] = [];
  for (const [imageId, img] of reconstruction.images) {
    const cam = reconstruction.cameras.get(img.cameraId);
    if (!cam) continue;
    if (nonSphericalOnly && isSphericalCameraModel(cam.modelId)) continue;
    ids.push(imageId);
  }
  ids.sort((a, b) => a - b);

  const selectedIds = ids.length <= MAX_REFERENCE_SAMPLES
    ? ids
    : Array.from({ length: MAX_REFERENCE_SAMPLES }, (_, i) =>
        ids[Math.floor((i * (ids.length - 1)) / (MAX_REFERENCE_SAMPLES - 1))],
      );

  const out: SampledCameraPose[] = [];
  for (const imageId of selectedIds) {
    const img = reconstruction.images.get(imageId);
    if (!img) continue;
    const { position, quaternion } = getImageWorldPose(img);
    if (
      !Number.isFinite(position.x) ||
      !Number.isFinite(position.y) ||
      !Number.isFinite(position.z) ||
      !Number.isFinite(quaternion.x) ||
      !Number.isFinite(quaternion.y) ||
      !Number.isFinite(quaternion.z) ||
      !Number.isFinite(quaternion.w)
    ) {
      continue;
    }
    const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(quaternion).normalize();
    out.push({ imageId, position, forward });
  }
  return out;
}

export function selectDefaultReferenceImageId(
  reconstruction: Reconstruction | null,
  sceneFocus: THREE.Vector3,
): number | null {
  if (!reconstruction || reconstruction.images.size === 0) return null;

  let samples = sampleSortedImages(reconstruction, true);
  if (samples.length === 0) {
    samples = sampleSortedImages(reconstruction, false);
  }
  if (samples.length === 0) return null;

  const candidates = samples.map((sample) => {
    const toFocus = sceneFocus.clone().sub(sample.position);
    const distance = toFocus.length();
    const cos = distance > 1e-9 ? sample.forward.dot(toFocus.divideScalar(distance)) : 0;
    return {
      imageId: sample.imageId,
      distance,
      elevation: sample.position.y,
      cos,
    };
  });

  const forwardFacing = candidates.filter((c) => c.cos > MIN_FORWARD_ALIGNMENT);
  const pool = forwardFacing.length > 0 ? forwardFacing : candidates;

  const dMed = median(pool.map((c) => c.distance));
  const yMed = median(pool.map((c) => c.elevation));
  const denom = Math.max(dMed, 1e-6);

  let best = pool[0];
  let bestScore = Infinity;
  for (const c of pool) {
    const score =
      Math.abs(c.distance - dMed) / denom +
      0.35 * (Math.abs(c.elevation - yMed) / denom) -
      0.5 * Math.max(0, c.cos);
    if (score < bestScore) {
      bestScore = score;
      best = c;
    }
  }
  return best.imageId;
}

function computeRawCameraCenter(reconstruction: Reconstruction | null): THREE.Vector3 | null {
  if (!reconstruction || reconstruction.images.size === 0) return null;
  const xs: number[] = [];
  const ys: number[] = [];
  const zs: number[] = [];
  for (const img of reconstruction.images.values()) {
    if (!reconstruction.cameras.has(img.cameraId)) continue;
    const { position } = getImageWorldPose(img);
    if (!Number.isFinite(position.x) || !Number.isFinite(position.y) || !Number.isFinite(position.z)) continue;
    xs.push(position.x);
    ys.push(position.y);
    zs.push(position.z);
  }
  if (xs.length === 0) return null;
  return new THREE.Vector3(median(xs), median(ys), median(zs));
}

export function computeCameraCenter(
  reconstruction: Reconstruction | null,
  transform: Sim3dEuler,
): THREE.Vector3 | null {
  const raw = computeRawCameraCenter(reconstruction);
  if (!raw) return null;
  const sim3d = createSim3dFromEuler(transform);
  return raw.applyQuaternion(sim3d.rotation).multiplyScalar(sim3d.scale).add(sim3d.translation);
}

function hasForwardFacingCandidate(
  reconstruction: Reconstruction,
  focus: THREE.Vector3,
): boolean {
  let samples = sampleSortedImages(reconstruction, true);
  if (samples.length === 0) samples = sampleSortedImages(reconstruction, false);
  for (const sample of samples) {
    const toFocus = focus.clone().sub(sample.position);
    const distance = toFocus.length();
    if (distance > 1e-9 && sample.forward.dot(toFocus.divideScalar(distance)) > MIN_FORWARD_ALIGNMENT) {
      return true;
    }
  }
  return false;
}

function solveWeightedRayIntersection(
  samples: readonly SampledCameraPose[],
  weights: readonly number[],
  refOrigin: THREE.Vector3,
): THREE.Vector3 | null {
  let wSum = 0;
  let a00 = 0;
  let a01 = 0;
  let a02 = 0;
  let a11 = 0;
  let a12 = 0;
  let a22 = 0;
  let bx = 0;
  let by = 0;
  let bz = 0;

  for (let i = 0; i < samples.length; i++) {
    const w = weights[i];
    if (!(w > 0)) continue;
    const { position, forward } = samples[i];
    const px = position.x - refOrigin.x;
    const py = position.y - refOrigin.y;
    const pz = position.z - refOrigin.z;
    const dx = forward.x;
    const dy = forward.y;
    const dz = forward.z;

    wSum += w;
    a00 += w * (1 - dx * dx);
    a11 += w * (1 - dy * dy);
    a22 += w * (1 - dz * dz);
    a01 -= w * dx * dy;
    a02 -= w * dx * dz;
    a12 -= w * dy * dz;

    const dotDP = dx * px + dy * py + dz * pz;
    bx += w * (px - dotDP * dx);
    by += w * (py - dotDP * dy);
    bz += w * (pz - dotDP * dz);
  }

  if (wSum <= 1e-9) return null;
  const invW = 1 / wSum;
  a00 *= invW;
  a01 *= invW;
  a02 *= invW;
  a11 *= invW;
  a12 *= invW;
  a22 *= invW;
  bx *= invW;
  by *= invW;
  bz *= invW;

  const c00 = a11 * a22 - a12 * a12;
  const c01 = a02 * a12 - a01 * a22;
  const c02 = a01 * a12 - a02 * a11;
  const c11 = a00 * a22 - a02 * a02;
  const c12 = a01 * a02 - a00 * a12;
  const c22 = a00 * a11 - a01 * a01;

  const det = a00 * c00 + a01 * c01 + a02 * c02;
  if (!Number.isFinite(det) || det < 5e-4) return null;

  const invDet = 1 / det;
  const dx = (c00 * bx + c01 * by + c02 * bz) * invDet;
  const dy = (c01 * bx + c11 * by + c12 * bz) * invDet;
  const dz = (c02 * bx + c12 * by + c22 * bz) * invDet;
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || !Number.isFinite(dz)) return null;

  return new THREE.Vector3(refOrigin.x + dx, refOrigin.y + dy, refOrigin.z + dz);
}

function computeRawCameraRayOverlapCenter(reconstruction: Reconstruction | null): THREE.Vector3 | null {
  if (!reconstruction || reconstruction.images.size < 2) return null;
  const samples = sampleSortedImages(reconstruction, true);
  if (samples.length < 2) return null;

  const xs = samples.map((s) => s.position.x);
  const ys = samples.map((s) => s.position.y);
  const zs = samples.map((s) => s.position.z);
  const refOrigin = new THREE.Vector3(median(xs), median(ys), median(zs));
  const camSpread = Math.max(median(samples.map((s) => s.position.distanceTo(refOrigin))), 1e-3);

  const weights = new Array<number>(samples.length).fill(1);
  let center = solveWeightedRayIntersection(samples, weights, refOrigin);
  if (!center) return null;

  const perpDists = new Array<number>(samples.length);
  const depths = new Array<number>(samples.length);
  for (let iter = 0; iter < 3; iter++) {
    let inFrontCount = 0;
    for (let i = 0; i < samples.length; i++) {
      const { position, forward } = samples[i];
      const vx = center.x - position.x;
      const vy = center.y - position.y;
      const vz = center.z - position.z;
      const t = forward.x * vx + forward.y * vy + forward.z * vz;
      depths[i] = t;
      if (t > 0) inFrontCount++;
      const rx = vx - t * forward.x;
      const ry = vy - t * forward.y;
      const rz = vz - t * forward.z;
      perpDists[i] = Math.hypot(rx, ry, rz);
    }
    const sigma = Math.max(median(perpDists), 0.05 * camSpread, 1e-6);
    const invSigma = 1 / sigma;
    for (let i = 0; i < samples.length; i++) {
      if (inFrontCount >= 2 && depths[i] <= 0) {
        weights[i] = 0;
      } else {
        const u = perpDists[i] * invSigma;
        weights[i] = 1 / (1 + u * u);
      }
    }
    const next = solveWeightedRayIntersection(samples, weights, refOrigin);
    if (!next) break;
    center = next;
  }

  let convergingCount = 0;
  for (let i = 0; i < samples.length; i++) {
    const { position, forward } = samples[i];
    const vx = center.x - position.x;
    const vy = center.y - position.y;
    const vz = center.z - position.z;
    const dist = Math.hypot(vx, vy, vz);
    if (dist > 1e-9) {
      const t = forward.x * vx + forward.y * vy + forward.z * vz;
      if (t > 0 && t / dist > 0.1) convergingCount++;
    }
  }
  if (convergingCount < Math.max(2, Math.ceil(samples.length * 0.5))) return null;
  if (center.distanceTo(refOrigin) > Math.max(camSpread * 12, 1e-3)) return null;
  return center;
}

export function computeCameraRayOverlapCenter(
  reconstruction: Reconstruction | null,
  transform: Sim3dEuler,
): THREE.Vector3 | null {
  const raw = computeRawCameraRayOverlapCenter(reconstruction);
  if (!raw) return null;
  const sim3d = createSim3dFromEuler(transform);
  return raw.applyQuaternion(sim3d.rotation).multiplyScalar(sim3d.scale).add(sim3d.translation);
}

export function computeCameraRotateCenter(
  reconstruction: Reconstruction | null,
  transform: Sim3dEuler,
): THREE.Vector3 | null {
  return computeCameraRayOverlapCenter(reconstruction, transform)
    ?? computeCameraCenter(reconstruction, transform);
}

export function computeDefaultReferenceCameraPose(
  reconstruction: Reconstruction | null,
  transform: Sim3dEuler,
  sceneTarget: readonly [number, number, number],
  sceneRadius: number,
  horizonLock: HorizonLockMode,
  worldUp: THREE.Vector3,
): DefaultCameraPose | null {
  if (!reconstruction || reconstruction.images.size === 0) return null;

  const sim3d = createSim3dFromEuler(transform);
  const transformedTarget = new THREE.Vector3(sceneTarget[0], sceneTarget[1], sceneTarget[2]);
  const invScale = sim3d.scale > 1e-9 ? 1 / sim3d.scale : 1;
  const invRot = sim3d.rotation.clone().invert();
  const rawFocus = transformedTarget.clone().sub(sim3d.translation).multiplyScalar(invScale).applyQuaternion(invRot);
  const rawRayCenter = computeRawCameraRayOverlapCenter(reconstruction);
  const rawPosCenter = computeRawCameraCenter(reconstruction);
  const rawRotateCenter = rawRayCenter
    ?? (rawPosCenter && reconstruction.images.size >= 2 && hasForwardFacingCandidate(reconstruction, rawPosCenter)
      ? rawPosCenter
      : null);
  const transformedRotateCenter = rawRotateCenter
    ? rawRotateCenter.clone().applyQuaternion(sim3d.rotation).multiplyScalar(sim3d.scale).add(sim3d.translation)
    : null;

  const selectionFocus = rawRotateCenter && hasForwardFacingCandidate(reconstruction, rawRotateCenter)
    ? rawRotateCenter
    : rawFocus;
  const referenceImageId = selectDefaultReferenceImageId(reconstruction, selectionFocus);
  if (referenceImageId === null) return null;
  const image = reconstruction.images.get(referenceImageId);
  if (!image) return null;

  const { position: rawPos, quaternion: rawWorldFromCam } = getImageWorldPose(image);
  const transformedPos = rawPos
    .clone()
    .applyQuaternion(sim3d.rotation)
    .multiplyScalar(sim3d.scale)
    .add(sim3d.translation);

  const transformedQuat = sim3d.rotation.clone().multiply(rawWorldFromCam).multiply(COLMAP_TO_THREE_FLIP);
  const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(transformedQuat).normalize();
  const camUp = new THREE.Vector3(0, 1, 0).applyQuaternion(transformedQuat).normalize();

  let orbitTarget: THREE.Vector3;
  let distance: number;
  let lookDir = forward;
  if (transformedRotateCenter !== null) {
    const toRotateCenter = transformedRotateCenter.clone().sub(transformedPos);
    const camCenterDist = toRotateCenter.length();
    const cosToCamCenter = camCenterDist >= CONTROLS.minDistance
      ? forward.dot(toRotateCenter.clone().divideScalar(camCenterDist))
      : -1;
    if (camCenterDist >= CONTROLS.minDistance && cosToCamCenter > 0.1) {
      orbitTarget = transformedRotateCenter.clone();
      distance = camCenterDist;
      lookDir = toRotateCenter.divideScalar(camCenterDist);
    } else {
      const projDepth = transformedTarget.clone().sub(transformedPos).dot(forward);
      const minDist = Math.max(CONTROLS.minDistance, sceneRadius * 0.08);
      const maxDist = Math.max(sceneRadius * 2.5, CONTROLS.minDistance * 10);
      const rawDist = projDepth > 0 ? projDepth : Math.max(CONTROLS.minDistance, sceneRadius * 0.6);
      distance = Math.max(minDist, Math.min(maxDist, rawDist));
      orbitTarget = transformedPos.clone().addScaledVector(forward, distance);
    }
  } else {
    const projDepth = transformedTarget.clone().sub(transformedPos).dot(forward);
    const minDist = Math.max(CONTROLS.minDistance, sceneRadius * 0.08);
    const maxDist = Math.max(sceneRadius * 2.5, CONTROLS.minDistance * 10);
    const rawDist = projDepth > 0 ? projDepth : Math.max(CONTROLS.minDistance, sceneRadius * 0.6);
    distance = Math.max(minDist, Math.min(maxDist, rawDist));
    orbitTarget = transformedPos.clone().addScaledVector(forward, distance);
  }
  const up = horizonLock !== 'off' && Math.abs(lookDir.dot(worldUp)) < 0.98 ? worldUp : camUp;
  const lookMatrix = new THREE.Matrix4().lookAt(transformedPos, orbitTarget, up);
  const quaternion = new THREE.Quaternion().setFromRotationMatrix(lookMatrix);

  return {
    position: transformedPos,
    quaternion,
    target: orbitTarget,
    distance,
    referenceImageId,
  };
}
