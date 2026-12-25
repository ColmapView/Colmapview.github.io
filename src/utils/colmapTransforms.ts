/**
 * COLMAP coordinate transform utilities.
 *
 * COLMAP stores camera poses as world-to-camera transforms (qvec, tvec),
 * where qvec is a quaternion in (w, x, y, z) format.
 *
 * These utilities convert to world coordinates for 3D visualization.
 */

import * as THREE from 'three';
import type { Image } from '../types/colmap';
import { normalizeQuat, rotateVecByQuat } from './poseMath';

/**
 * Convert COLMAP qvec [w, x, y, z] to a normalized THREE.Quaternion (x, y, z, w).
 * Falls back to identity if the quaternion has zero or non-finite norm.
 */
export function qvecToQuaternion(qvec: [number, number, number, number]): THREE.Quaternion {
  const unit = normalizeQuat(qvec, 0);
  if (!unit) {
    return new THREE.Quaternion(0, 0, 0, 1);
  }
  return new THREE.Quaternion(unit[1], unit[2], unit[3], unit[0]);
}

/**
 * Convert COLMAP qvec to THREE.Quaternion.
 * COLMAP uses (w, x, y, z) format, THREE uses (x, y, z, w).
 * The result is normalized and inverted to convert from world-to-camera to camera-to-world.
 */
export function getImageWorldQuaternion(image: Image): THREE.Quaternion {
  return qvecToQuaternion(image.qvec).invert();
}

/**
 * Get the world position of a camera from its COLMAP pose.
 * Converts from world-to-camera (qvec, tvec) to camera position in world space.
 */
export function getImageWorldPosition(image: Image): THREE.Vector3 {
  const unit = normalizeQuat(image.qvec, 0) ?? [1, 0, 0, 0];
  const inv: [number, number, number, number] = [unit[0], -unit[1], -unit[2], -unit[3]];
  const [px, py, pz] = rotateVecByQuat(inv, -image.tvec[0], -image.tvec[1], -image.tvec[2]);
  return new THREE.Vector3(px, py, pz);
}

/**
 * Get both world position and quaternion for an image.
 * More efficient when you need both values.
 */
export function getImageWorldPose(image: Image): { position: THREE.Vector3; quaternion: THREE.Quaternion } {
  const quaternion = getImageWorldQuaternion(image);
  const t = new THREE.Vector3(image.tvec[0], image.tvec[1], image.tvec[2]);
  const position = t.negate().applyQuaternion(quaternion);
  return { position, quaternion };
}
