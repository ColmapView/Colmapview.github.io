import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import type { Sim3dEuler } from '../types/sim3d';
import type { Image, Reconstruction } from '../types/colmap';
import { SensorType, type Rig, type Frame } from '../types/rig';
import { getImageWorldQuaternion, qvecToQuaternion } from './colmapTransforms';
import {
  composeSim3d,
  createIdentityEuler,
  createSim3dFromEuler,
  inverseSim3d,
  isIdentityEuler,
  isSameEuler,
  transformCameraPose,
  transformReconstruction,
} from './sim3dTransforms';

describe('transform comparison', () => {
  const moved: Sim3dEuler = { scale: 1.5, rotationX: 0.1, rotationY: -0.2, rotationZ: 0.3,
    translationX: 4, translationY: -5, translationZ: 6 };

  it.each(Object.keys(moved) as (keyof Sim3dEuler)[])('treats a rounding-sized change of %s as the same transform', key => {
    expect(isSameEuler({ ...moved, [key]: moved[key] + 1e-10 }, moved)).toBe(true);
    expect(isSameEuler({ ...moved, [key]: moved[key] + 1e-6 }, moved)).toBe(false);
  });

  it.each([5e-10, 2e-9])('measures identity with the same tolerance (a change of %s)', change => {
    const nearIdentity = { ...createIdentityEuler(), translationX: change };
    expect(isSameEuler(nearIdentity, createIdentityEuler())).toBe(change < 1e-9);
    expect(isIdentityEuler(nearIdentity)).toBe(change < 1e-9);
  });
});

describe('quaternion normalization and Sim3d guards', () => {
  function makeImage(qvec: [number, number, number, number], tvec: [number, number, number] = [0, 0, 0]): Image {
    return {
      imageId: 1,
      qvec,
      tvec,
      cameraId: 1,
      name: 'img.jpg',
      points2D: [],
    };
  }

  it('normalizes scaled and 6-digit rounded ECEF qvecs in getImageWorldQuaternion and transformCameraPose', () => {
    const scaledQvec: [number, number, number, number] = [2, 0, 0, 0];
    const worldQ = getImageWorldQuaternion(makeImage(scaledQvec));
    expect(worldQ.length()).toBeCloseTo(1, 12);
    expect(Math.abs(worldQ.w)).toBeCloseTo(1, 12);
    expect(worldQ.x).toBeCloseTo(0, 12);

    const sim3d = createSim3dFromEuler({
      scale: 2.5,
      rotationX: 0.2,
      rotationY: -0.3,
      rotationZ: 0.1,
      translationX: 1,
      translationY: -2,
      translationZ: 3,
    });
    const resScaled = transformCameraPose(sim3d, scaledQvec, [1, 2, 3]);
    const resUnit = transformCameraPose(sim3d, [1, 0, 0, 0], [1, 2, 3]);
    for (let i = 0; i < 4; i++) {
      expect(Math.abs(resScaled.qvec[i] - resUnit.qvec[i])).toBeLessThan(1e-12);
    }
    for (let i = 0; i < 3; i++) {
      expect(Math.abs(resScaled.tvec[i] - resUnit.tvec[i])).toBeLessThan(1e-12);
    }

    // 6-digit rounded ECEF-like quaternion (norm != 1)
    const ecefQvec: [number, number, number, number] = [0.683013, 0.183013, 0.683013, -0.183013];
    const ecefNorm = Math.hypot(...ecefQvec);
    const ecefUnit: [number, number, number, number] = [
      ecefQvec[0] / ecefNorm,
      ecefQvec[1] / ecefNorm,
      ecefQvec[2] / ecefNorm,
      ecefQvec[3] / ecefNorm,
    ];
    const worldQEcef = getImageWorldQuaternion(makeImage(ecefQvec));
    const worldQUnit = getImageWorldQuaternion(makeImage(ecefUnit));
    expect(worldQEcef.length()).toBeCloseTo(1, 12);
    expect(Math.abs(worldQEcef.x - worldQUnit.x)).toBeLessThan(1e-12);
    expect(Math.abs(worldQEcef.y - worldQUnit.y)).toBeLessThan(1e-12);
    expect(Math.abs(worldQEcef.z - worldQUnit.z)).toBeLessThan(1e-12);
    expect(Math.abs(worldQEcef.w - worldQUnit.w)).toBeLessThan(1e-12);
  });

  it('falls back to identity for zero-norm or non-finite qvec', () => {
    const qZero = qvecToQuaternion([0, 0, 0, 0]);
    expect(qZero.toArray()).toEqual([0, 0, 0, 1]);
    const qNaN = qvecToQuaternion([NaN, 0, 0, 0]);
    expect(qNaN.toArray()).toEqual([0, 0, 0, 1]);
    const worldZero = getImageWorldQuaternion(makeImage([0, 0, 0, 0]));
    expect(worldZero.equals(new THREE.Quaternion())).toBe(true);
  });

  it('rejects non-positive and non-finite scales in inverseSim3d and composeSim3d', () => {
    const id = createSim3dFromEuler(createIdentityEuler());
    for (const badScale of [0, -1, NaN, Infinity, -Infinity]) {
      expect(() => inverseSim3d({ ...id, scale: badScale })).toThrow(/Invalid Sim3d scale/);
      expect(() => composeSim3d({ ...id, scale: badScale }, id)).toThrow(/Invalid Sim3d scale/);
      expect(() => composeSim3d(id, { ...id, scale: badScale })).toThrow(/Invalid Sim3d scale/);
    }
  });

  it('scales rig sensor_from_rig tvec to preserve sensor_from_rig * rig_from_world == cam_from_world to < 1e-12', () => {
    const composePose = (
      a: { qvec: [number, number, number, number]; tvec: [number, number, number] },
      b: { qvec: [number, number, number, number]; tvec: [number, number, number] }
    ) => {
      const qa = qvecToQuaternion(a.qvec);
      const qb = qvecToQuaternion(b.qvec);
      const q = qa.clone().multiply(qb).normalize();
      const t = new THREE.Vector3(...b.tvec).applyQuaternion(qa).add(new THREE.Vector3(...a.tvec));
      return {
        qvec: [q.w, q.x, q.y, q.z] as [number, number, number, number],
        tvec: [t.x, t.y, t.z] as [number, number, number],
      };
    };

    const sensorFromRig = {
      qvec: [0.9238795325112867, 0.0, 0.3826834323650898, 0.0] as [number, number, number, number],
      tvec: [0.25, -0.1, 0.05] as [number, number, number],
    };
    const rigFromWorld = {
      qvec: [0.7071067811865476, 0.0, 0.7071067811865476, 0.0] as [number, number, number, number],
      tvec: [1.2, -0.4, 3.5] as [number, number, number],
    };
    const camFromWorld = composePose(sensorFromRig, rigFromWorld);

    const rig: Rig = {
      rigId: 1,
      refSensorId: { type: SensorType.CAMERA, id: 1 },
      sensors: [
        { sensorId: { type: SensorType.CAMERA, id: 1 }, hasPose: false },
        { sensorId: { type: SensorType.CAMERA, id: 2 }, hasPose: true, pose: sensorFromRig },
      ],
    };
    const frame: Frame = {
      frameId: 1,
      rigId: 1,
      rigFromWorld,
      dataIds: [
        { sensorId: { type: SensorType.CAMERA, id: 1 }, dataId: 1 },
        { sensorId: { type: SensorType.CAMERA, id: 2 }, dataId: 2 },
      ],
    };
    const reconstruction: Reconstruction = {
      cameras: new Map(),
      images: new Map([
        [2, { imageId: 2, cameraId: 2, name: 'cam2.jpg', points2D: [], ...camFromWorld }],
      ]),
      points3D: new Map(),
      imageStats: new Map(),
      connectedImagesIndex: new Map(),
      imageToPoint3DIds: new Map(),
      globalStats: {
        minError: 0, maxError: 0, avgError: 0,
        minTrackLength: 0, maxTrackLength: 0, avgTrackLength: 0,
        totalObservations: 0, totalPoints: 0,
      },
      rigData: {
        rigs: new Map([[1, rig]]),
        frames: new Map([[1, frame]]),
      },
    };

    const sim3d = createSim3dFromEuler({
      scale: 3.7,
      rotationX: 0.15,
      rotationY: -0.6,
      rotationZ: 0.4,
      translationX: -2.1,
      translationY: 5.3,
      translationZ: 1.8,
    });
    const transformed = transformReconstruction(sim3d, reconstruction);
    const newSensorPose = transformed.rigData!.rigs.get(1)!.sensors[1].pose!;
    const newRigFromWorld = transformed.rigData!.frames.get(1)!.rigFromWorld;
    const newCamFromWorld = transformed.images.get(2)!;

    // Input rig pose must not be mutated
    expect(rig.sensors[1].pose!.tvec).toEqual([0.25, -0.1, 0.05]);

    const recomposed = composePose(newSensorPose, newRigFromWorld);
    const dotQ =
      recomposed.qvec[0] * newCamFromWorld.qvec[0] +
      recomposed.qvec[1] * newCamFromWorld.qvec[1] +
      recomposed.qvec[2] * newCamFromWorld.qvec[2] +
      recomposed.qvec[3] * newCamFromWorld.qvec[3];
    expect(Math.abs(Math.abs(dotQ) - 1)).toBeLessThan(1e-12);
    for (let i = 0; i < 3; i++) {
      expect(Math.abs(recomposed.tvec[i] - newCamFromWorld.tvec[i])).toBeLessThan(1e-12);
    }
  });
});
