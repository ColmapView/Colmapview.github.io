import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CameraModelId } from '../../types/colmap';
import type { Sim3dEuler } from '../../types/sim3d';
import { buildCamera, buildImage, buildReconstruction } from '../../test/builders';
import {
  computeCameraCenter,
  computeCameraRayOverlapCenter,
  computeCameraRotateCenter,
  computeDefaultReferenceCameraPose,
  selectDefaultReferenceImageId,
} from './defaultReferenceCameraPolicy';

const IDENTITY_TRANSFORM: Sim3dEuler = {
  scale: 1,
  rotationX: 0,
  rotationY: 0,
  rotationZ: 0,
  translationX: 0,
  translationY: 0,
  translationZ: 0,
};

/**
 * Build a COLMAP image located at world center `center` looking along +Z
 * rotated by `worldFromCam` (COLMAP stores world-to-camera qvec/tvec).
 */
function makeImageAt(
  imageId: number,
  cameraId: number,
  center: THREE.Vector3,
  worldForward: THREE.Vector3,
) {
  const dir = worldForward.clone().normalize();
  const zAxis = new THREE.Vector3(0, 0, 1);
  const qWorldFromCam = new THREE.Quaternion().setFromUnitVectors(zAxis, dir);
  const qCamFromWorld = qWorldFromCam.clone().invert();
  const tvec = center.clone().negate().applyQuaternion(qCamFromWorld);
  return buildImage({
    imageId,
    cameraId,
    name: `img_${imageId}.jpg`,
    qvec: [qCamFromWorld.w, qCamFromWorld.x, qCamFromWorld.y, qCamFromWorld.z],
    tvec: [tvec.x, tvec.y, tvec.z],
  });
}

describe('defaultReferenceCameraPolicy', () => {
  it('returns null when reconstruction is null or has no images', () => {
    expect(selectDefaultReferenceImageId(null, new THREE.Vector3())).toBeNull();
    expect(
      computeDefaultReferenceCameraPose(null, IDENTITY_TRANSFORM, [0, 0, 0], 5, 'off', new THREE.Vector3(0, 1, 0)),
    ).toBeNull();

    const empty = buildReconstruction({ cameras: [buildCamera({ cameraId: 1 })], images: [] });
    expect(selectDefaultReferenceImageId(empty, new THREE.Vector3())).toBeNull();
    expect(
      computeDefaultReferenceCameraPose(empty, IDENTITY_TRANSFORM, [0, 0, 0], 5, 'off', new THREE.Vector3(0, 1, 0)),
    ).toBeNull();
  });

  it('prefers forward-facing median eye-level camera over backward-facing and elevation/distance outliers', () => {
    const cam = buildCamera({ cameraId: 1, modelId: CameraModelId.PINHOLE });
    const focus = new THREE.Vector3(0, 0, 0);

    // 1: backward-facing (looking away from focus; excluded from forward-facing pool)
    const back = makeImageAt(1, 1, new THREE.Vector3(0, 0, 5), new THREE.Vector3(0, 0, 1));
    // 2: very far outlier
    const far = makeImageAt(2, 1, new THREE.Vector3(0, 0, 50), new THREE.Vector3(0, 0, -1));
    // 3: high elevation outlier
    const high = makeImageAt(3, 1, new THREE.Vector3(0, 20, 5), new THREE.Vector3(0, -20, -5));
    // 4: typical eye-level, straight at focus (exact median of the 5 forward-facing cameras: distances [4.0, 4.5, 5.0, 20.6, 50])
    const ideal = makeImageAt(4, 1, new THREE.Vector3(0, 0, 5), new THREE.Vector3(0, 0, -1));
    // 5 & 6: two slightly closer eye-level cameras
    const goodNearA = makeImageAt(5, 1, new THREE.Vector3(-1, -0.2, 4.0), new THREE.Vector3(1, 0.2, -4.0));
    const goodNearB = makeImageAt(6, 1, new THREE.Vector3(1, 0.2, 4.5), new THREE.Vector3(-1, -0.2, -4.5));

    const rec = buildReconstruction({
      cameras: [cam],
      images: [back, far, high, ideal, goodNearA, goodNearB],
    });

    expect(selectDefaultReferenceImageId(rec, focus)).toBe(4);
  });

  it('prefers perspective cameras over spherical cameras when both exist', () => {
    const sphericalCam = buildCamera({ cameraId: 1, modelId: CameraModelId.EQUIRECTANGULAR });
    const pinholeCam = buildCamera({ cameraId: 2, modelId: CameraModelId.PINHOLE });
    const focus = new THREE.Vector3(0, 0, 0);

    const pano = makeImageAt(1, 1, new THREE.Vector3(0, 0, 5), new THREE.Vector3(0, 0, -1));
    const pinhole = makeImageAt(2, 2, new THREE.Vector3(1, 0, 6), new THREE.Vector3(-1, 0, -6));

    const rec = buildReconstruction({
      cameras: [sphericalCam, pinholeCam],
      images: [pano, pinhole],
    });

    expect(selectDefaultReferenceImageId(rec, focus)).toBe(2);
  });

  it('computes a Three.js camera pose looking down -Z toward the clamped orbit target', () => {
    const cam = buildCamera({ cameraId: 1, modelId: CameraModelId.PINHOLE });
    const singleImg = makeImageAt(10, 1, new THREE.Vector3(0, 1, 5), new THREE.Vector3(0, -1, -5));
    const singleRec = buildReconstruction({ cameras: [cam], images: [singleImg] });
    expect(
      computeDefaultReferenceCameraPose(
        singleRec,
        IDENTITY_TRANSFORM,
        [0, 0, 0],
        10,
        'off',
        new THREE.Vector3(0, 1, 0),
      ),
    ).toBeNull();

    // Converging two-camera toe-in scene has a valid ray-overlap center.
    const leftImg = makeImageAt(10, 1, new THREE.Vector3(-2, 1, 5), new THREE.Vector3(2, -1, -5));
    const rightImg = makeImageAt(11, 1, new THREE.Vector3(2, 1, 5), new THREE.Vector3(-2, -1, -5));
    const rec = buildReconstruction({ cameras: [cam], images: [leftImg, rightImg] });

    const pose = computeDefaultReferenceCameraPose(
      rec,
      IDENTITY_TRANSFORM,
      [0, 0, 0],
      10,
      'off',
      new THREE.Vector3(0, 1, 0),
    );
    expect(pose).not.toBeNull();
    expect(pose!.referenceImageId).toBe(10);
    expect(pose!.position.distanceTo(new THREE.Vector3(-2, 1, 5))).toBeLessThan(1e-4);

    // Three.js forward (-Z in camera space) points from position toward target.
    const threeForward = new THREE.Vector3(0, 0, -1).applyQuaternion(pose!.quaternion).normalize();
    const toTarget = pose!.target.clone().sub(pose!.position).normalize();
    expect(threeForward.dot(toTarget)).toBeGreaterThan(0.9999);
    expect(pose!.distance).toBeCloseTo(pose!.position.distanceTo(pose!.target), 5);
  });

  it('computes coordinate-wise median camera center resisting outliers and applies Sim3d transforms', () => {
    expect(computeCameraCenter(null, IDENTITY_TRANSFORM)).toBeNull();
    const empty = buildReconstruction({ cameras: [buildCamera({ cameraId: 1 })], images: [] });
    expect(computeCameraCenter(empty, IDENTITY_TRANSFORM)).toBeNull();

    const cam = buildCamera({ cameraId: 1, modelId: CameraModelId.PINHOLE });
    const rec = buildReconstruction({
      cameras: [cam],
      images: [
        makeImageAt(1, 1, new THREE.Vector3(1, 2, 3), new THREE.Vector3(0, 0, -1)),
        makeImageAt(2, 1, new THREE.Vector3(3, 4, 5), new THREE.Vector3(0, 0, -1)),
        makeImageAt(3, 1, new THREE.Vector3(2, 3, 4), new THREE.Vector3(0, 0, -1)),
        makeImageAt(4, 1, new THREE.Vector3(500, -500, 500), new THREE.Vector3(0, 0, -1)),
        makeImageAt(5, 1, new THREE.Vector3(2.5, 3.5, 4.5), new THREE.Vector3(0, 0, -1)),
      ],
    });
    // Sorted xs: [1, 2, 2.5, 3, 500] -> 2.5; ys: [ -500, 2, 3, 3.5, 4] -> 3; zs: [3, 4, 4.5, 5, 500] -> 4.5
    const center = computeCameraCenter(rec, IDENTITY_TRANSFORM);
    expect(center).not.toBeNull();
    expect(center!.x).toBeCloseTo(2.5, 5);
    expect(center!.y).toBeCloseTo(3, 5);
    expect(center!.z).toBeCloseTo(4.5, 5);

    const transformed = computeCameraCenter(rec, {
      scale: 2,
      rotationX: 0,
      rotationY: 0,
      rotationZ: 0,
      translationX: 10,
      translationY: -4,
      translationZ: 1,
    });
    expect(transformed!.x).toBeCloseTo(15, 5);
    expect(transformed!.y).toBeCloseTo(2, 5);
    expect(transformed!.z).toBeCloseTo(10, 5);
  });

  it('uses the camera center as orbit target for orbital scenes even when sceneTarget is far away', () => {
    const cam = buildCamera({ cameraId: 1, modelId: CameraModelId.PINHOLE });
    const camCenter = new THREE.Vector3(2, -1, 3);
    const radius = 5;
    const images = Array.from({ length: 8 }, (_, i) => {
      const angle = (i / 8) * Math.PI * 2;
      const pos = new THREE.Vector3(
        camCenter.x + Math.cos(angle) * radius,
        camCenter.y,
        camCenter.z + Math.sin(angle) * radius,
      );
      return makeImageAt(i + 1, 1, pos, camCenter.clone().sub(pos));
    });
    const rec = buildReconstruction({ cameras: [cam], images });

    const pose = computeDefaultReferenceCameraPose(
      rec,
      IDENTITY_TRANSFORM,
      [100, 50, -80],
      120,
      'off',
      new THREE.Vector3(0, 1, 0),
    );
    expect(pose).not.toBeNull();
    expect(pose!.target.distanceTo(camCenter)).toBeLessThan(1e-4);
    expect(pose!.distance).toBeCloseTo(pose!.position.distanceTo(camCenter), 5);

    const threeForward = new THREE.Vector3(0, 0, -1).applyQuaternion(pose!.quaternion).normalize();
    const toTarget = pose!.target.clone().sub(pose!.position).normalize();
    expect(threeForward.dot(toTarget)).toBeGreaterThan(0.9999);
  });

  it('keeps looking forward along +Z for strictly forward-facing parallel cameras', () => {
    const cam = buildCamera({ cameraId: 1, modelId: CameraModelId.PINHOLE });
    const rec = buildReconstruction({
      cameras: [cam],
      images: [
        makeImageAt(1, 1, new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, 1)),
        makeImageAt(2, 1, new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1)),
      ],
    });

    expect(computeCameraRayOverlapCenter(rec, IDENTITY_TRANSFORM)).toBeNull();
    expect(
      computeDefaultReferenceCameraPose(
        rec,
        IDENTITY_TRANSFORM,
        [0, 0, 5],
        6,
        'off',
        new THREE.Vector3(0, 1, 0),
      ),
    ).toBeNull();

    const rotateCenter = computeCameraRotateCenter(rec, IDENTITY_TRANSFORM);
    expect(rotateCenter).not.toBeNull();
    expect(rotateCenter!.distanceTo(new THREE.Vector3(0, 0, 0))).toBeLessThan(1e-5);
  });

  it('converges on the ray-overlap subject for a tilted 360-degree camera ring', () => {
    const cam = buildCamera({ cameraId: 1, modelId: CameraModelId.PINHOLE });
    const subject = new THREE.Vector3(0, 0, 0);
    const radius = 5;
    const images = Array.from({ length: 8 }, (_, i) => {
      const angle = (i / 8) * Math.PI * 2;
      const pos = new THREE.Vector3(Math.cos(angle) * radius, 2, Math.sin(angle) * radius);
      return makeImageAt(i + 1, 1, pos, subject.clone().sub(pos));
    });
    const rec = buildReconstruction({ cameras: [cam], images });

    const rayCenter = computeCameraRayOverlapCenter(rec, IDENTITY_TRANSFORM);
    expect(rayCenter).not.toBeNull();
    expect(rayCenter!.distanceTo(subject)).toBeLessThan(1e-4);
    expect(computeCameraRotateCenter(rec, IDENTITY_TRANSFORM)!.distanceTo(subject)).toBeLessThan(1e-4);

    const pose = computeDefaultReferenceCameraPose(
      rec,
      IDENTITY_TRANSFORM,
      [50, -30, 80],
      100,
      'off',
      new THREE.Vector3(0, 1, 0),
    );
    expect(pose).not.toBeNull();
    expect(pose!.target.distanceTo(subject)).toBeLessThan(1e-4);
    expect(pose!.target.y).toBeCloseTo(0, 4);
  });

  it('uses the ray-overlap subject for a 120-degree partial arc rather than the camera arc centroid', () => {
    const cam = buildCamera({ cameraId: 1, modelId: CameraModelId.PINHOLE });
    const subject = new THREE.Vector3(1, -2, 0);
    const radius = 6;
    const images = Array.from({ length: 7 }, (_, i) => {
      const angle = -Math.PI / 3 + (i / 6) * ((2 * Math.PI) / 3);
      const pos = new THREE.Vector3(
        subject.x + Math.sin(angle) * radius,
        subject.y + 1,
        subject.z + Math.cos(angle) * radius,
      );
      return makeImageAt(i + 1, 1, pos, subject.clone().sub(pos));
    });
    const rec = buildReconstruction({ cameras: [cam], images });

    const rayCenter = computeCameraRayOverlapCenter(rec, IDENTITY_TRANSFORM);
    expect(rayCenter).not.toBeNull();
    expect(rayCenter!.distanceTo(subject)).toBeLessThan(1e-4);

    const pose = computeDefaultReferenceCameraPose(
      rec,
      IDENTITY_TRANSFORM,
      [40, 20, -30],
      60,
      'off',
      new THREE.Vector3(0, 1, 0),
    );
    expect(pose).not.toBeNull();
    expect(pose!.target.distanceTo(subject)).toBeLessThan(1e-4);
  });

  it('resists a stray outlier camera via IRLS reweighting', () => {
    const cam = buildCamera({ cameraId: 1, modelId: CameraModelId.PINHOLE });
    const subject = new THREE.Vector3(0, 0, 0);
    const radius = 5;
    const images = Array.from({ length: 7 }, (_, i) => {
      const angle = (i / 7) * Math.PI * 2;
      const pos = new THREE.Vector3(Math.cos(angle) * radius, 1.5, Math.sin(angle) * radius);
      return makeImageAt(i + 1, 1, pos, subject.clone().sub(pos));
    });
    images.push(makeImageAt(8, 1, new THREE.Vector3(0, 1.5, 5), new THREE.Vector3(50, 50, 50)));
    const rec = buildReconstruction({ cameras: [cam], images });

    const rayCenter = computeCameraRayOverlapCenter(rec, IDENTITY_TRANSFORM);
    expect(rayCenter).not.toBeNull();
    expect(rayCenter!.distanceTo(subject)).toBeLessThan(0.15);
  });

  it('rejects outward-looking camera rings where rays converge behind the cameras', () => {
    const cam = buildCamera({ cameraId: 1, modelId: CameraModelId.PINHOLE });
    const radius = 5;
    const images = Array.from({ length: 8 }, (_, i) => {
      const angle = (i / 8) * Math.PI * 2;
      const pos = new THREE.Vector3(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
      return makeImageAt(i + 1, 1, pos, pos.clone());
    });
    const rec = buildReconstruction({ cameras: [cam], images });

    expect(computeCameraRayOverlapCenter(rec, IDENTITY_TRANSFORM)).toBeNull();
  });
});
