import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  buildCameraHitBvh,
  collectCameraHitBvhCandidates,
  intersectRaySphere,
  intersectRayUnitQuad,
  raycastCameraHitBvh,
  writeSphereWorldBounds,
  writeUnitQuadWorldBounds,
} from './cameraHitBvh';

describe('cameraHitBvh', () => {
  it('handles empty input', () => {
    const bvh = buildCameraHitBvh(new Float32Array(0), 0);
    const ray = new THREE.Ray(new THREE.Vector3(0, 0, 5), new THREE.Vector3(0, 0, -1));
    expect(raycastCameraHitBvh(bvh, ray, 0, 100, () => 1)).toBeNull();
    const candidates: number[] = [42];
    collectCameraHitBvhCandidates(bvh, ray, 0, 100, candidates);
    expect(candidates).toEqual([]);
  });

  it('finds the closest sphere hit across many cameras matching brute force', () => {
    const count = 512;
    const centers: THREE.Vector3[] = [];
    const bounds = new Float32Array(count * 6);
    const radius = 0.25;

    for (let i = 0; i < count; i++) {
      const c = new THREE.Vector3(
        ((i % 16) - 8) * 1.1,
        ((Math.floor(i / 16) % 8) - 4) * 1.1,
        Math.floor(i / 128) * -2.0,
      );
      centers.push(c);
      writeSphereWorldBounds(c, radius, bounds, i * 6);
    }

    const bvh = buildCameraHitBvh(bounds, count);
    // Aim straight at camera index 200 (occluded behind 72 and ahead of 328).
    const target = centers[200];
    const ray = new THREE.Ray(new THREE.Vector3(target.x, target.y, 10), new THREE.Vector3(0, 0, -1));

    const bvhHit = raycastCameraHitBvh(bvh, ray, 0.01, 1000, (idx, closest) =>
      intersectRaySphere(ray, centers[idx], radius, 0.01, closest),
    );

    let bruteIdx = -1;
    let bruteDist = 1000;
    for (let i = 0; i < count; i++) {
      const d = intersectRaySphere(ray, centers[i], radius, 0.01, bruteDist);
      if (d < bruteDist) {
        bruteDist = d;
        bruteIdx = i;
      }
    }

    expect(bvhHit).not.toBeNull();
    expect(bvhHit!.instanceId).toBe(bruteIdx);
    expect(bvhHit!.distance).toBeCloseTo(bruteDist, 5);
  });

  it('intersects scaled and rotated unit quads accurately', () => {
    const matrices: THREE.Matrix4[] = [];
    const bounds = new Float32Array(2 * 6);

    const m0 = new THREE.Matrix4().compose(
      new THREE.Vector3(0, 0, -2),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI / 6, 0)),
      new THREE.Vector3(2, 1, 1),
    );
    const m1 = new THREE.Matrix4().compose(
      new THREE.Vector3(0, 0, -5),
      new THREE.Quaternion(),
      new THREE.Vector3(4, 4, 1),
    );
    matrices.push(m0, m1);
    writeUnitQuadWorldBounds(m0, bounds, 0);
    writeUnitQuadWorldBounds(m1, bounds, 6);

    const bvh = buildCameraHitBvh(bounds, 2);
    const rayHitFront = new THREE.Ray(new THREE.Vector3(0.5, 0, 2), new THREE.Vector3(0, 0, -1));
    const hit0 = raycastCameraHitBvh(bvh, rayHitFront, 0.01, 100, (idx, closest) =>
      intersectRayUnitQuad(rayHitFront, matrices[idx], 0.01, closest),
    );
    expect(hit0?.instanceId).toBe(0);

    // Outside m0's width, hits m1 behind it.
    const rayHitBack = new THREE.Ray(new THREE.Vector3(1.5, 1.5, 2), new THREE.Vector3(0, 0, -1));
    const hit1 = raycastCameraHitBvh(bvh, rayHitBack, 0.01, 100, (idx, closest) =>
      intersectRayUnitQuad(rayHitBack, matrices[idx], 0.01, closest),
    );
    expect(hit1?.instanceId).toBe(1);
    expect(hit1?.distance).toBeCloseTo(7, 5);
  });
});
