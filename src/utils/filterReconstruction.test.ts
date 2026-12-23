import { describe, expect, it } from 'vitest';
import { CameraModelId, type Camera, type Image, type Reconstruction } from '../types/colmap';
import { SensorType, type Frame, type Rig } from '../types/rig';
import { filterReconstructionByImageIds } from './filterReconstruction';

function makeCamera(cameraId: number): Camera {
  return {
    cameraId,
    modelId: CameraModelId.PINHOLE,
    width: 640,
    height: 480,
    params: [500, 500, 320, 240],
  };
}

function makeImage(imageId: number, cameraId: number): Image {
  return {
    imageId,
    cameraId,
    qvec: [1, 0, 0, 0],
    tvec: [0, 0, 0],
    name: `img_${imageId}.jpg`,
    points2D: [],
  };
}

describe('filterReconstructionByImageIds rig sensor handling', () => {
  it('preserves non-CAMERA frame.dataIds when dataId collides with a deleted imageId', () => {
    const camSensor = { type: SensorType.CAMERA, id: 1 };
    const imuSensor = { type: SensorType.IMU, id: 10 };
    const rig: Rig = {
      rigId: 1,
      refSensorId: camSensor,
      sensors: [
        { sensorId: camSensor, hasPose: false },
        { sensorId: imuSensor, hasPose: true, pose: { qvec: [1, 0, 0, 0], tvec: [0, 0, 0] } },
      ],
    };
    const frame: Frame = {
      frameId: 1,
      rigId: 1,
      rigFromWorld: { qvec: [1, 0, 0, 0], tvec: [0, 0, 0] },
      dataIds: [
        { sensorId: camSensor, dataId: 5 },
        { sensorId: imuSensor, dataId: 5 }, // same numeric ID as deleted camera image
      ],
    };
    const reconstruction: Reconstruction = {
      cameras: new Map([[1, makeCamera(1)]]),
      images: new Map([[5, makeImage(5, 1)]]),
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

    const filtered = filterReconstructionByImageIds(reconstruction, new Set([5]))!;
    expect(filtered.images.size).toBe(0);
    // Camera 1 is still referenced by the surviving rig
    expect(filtered.cameras.has(1)).toBe(true);
    // IMU dataId must remain even though its numeric ID collided with deleted imageId 5
    const kept = filtered.rigData!.frames.get(1)!.dataIds;
    expect(kept).toEqual([{ sensorId: imuSensor, dataId: 5 }]);
  });
});
