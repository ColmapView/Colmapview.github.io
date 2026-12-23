import { describe, expect, it, vi } from 'vitest';
import { BinaryReader } from './BinaryReader';
import { CameraModelId, UNMATCHED_POINT3D_ID } from '../types/colmap';
import { SensorType, type Frame, type Rig } from '../types/rig';
import {
  buildCamera,
  buildImage,
  buildPoint2D,
  buildPoint3D,
  buildWasmReconstructionWrapper,
} from '../test/builders';
import {
  writeCamerasBinary,
  writeFramesBinary,
  writeImagesBinary,
  writePoints3DBinary,
  writeRigsBinary,
} from './colmapBinaryWriters';
import { COLMAP_INVALID_POINT3D_ID } from './colmapWriterUtils';
import { parseImagesBinary } from './images';

describe('colmapBinaryWriters', () => {
  it('writes cameras in sorted ID order', () => {
    const cameras = new Map([
      [2, buildCamera({
        cameraId: 2,
        modelId: CameraModelId.SIMPLE_PINHOLE,
        width: 100,
        height: 80,
        params: [50, 50, 40],
      })],
      [1, buildCamera({ cameraId: 1 })],
    ]);
    const reader = new BinaryReader(writeCamerasBinary(cameras));

    expect(reader.readUint64AsNumber()).toBe(2);
    expect(reader.readUint32()).toBe(1);
    expect(reader.readInt32()).toBe(CameraModelId.PINHOLE);
    expect(reader.readUint64AsNumber()).toBe(640);
    expect(reader.readUint64AsNumber()).toBe(480);
    expect([reader.readFloat64(), reader.readFloat64(), reader.readFloat64(), reader.readFloat64()])
      .toEqual([500, 500, 320, 240]);

    expect(reader.readUint32()).toBe(2);
    expect(reader.readInt32()).toBe(CameraModelId.SIMPLE_PINHOLE);
    expect(reader.readUint64AsNumber()).toBe(100);
    expect(reader.readUint64AsNumber()).toBe(80);
    expect([reader.readFloat64(), reader.readFloat64(), reader.readFloat64()])
      .toEqual([50, 50, 40]);
    expect(reader.remaining).toBe(0);
  });

  it('writes images in sorted ID order and maps unmatched points to UINT64_MAX', () => {
    const getImagePoints2DArray = vi.fn(() => [
      buildPoint2D({ xy: [4.5, 5.5], point3DId: 9n }),
    ]);
    const wasmReconstruction = buildWasmReconstructionWrapper({ getImagePoints2DArray });
    const images = new Map([
      [3, buildImage({ imageId: 3, name: 'lazy.jpg', points2D: [] })],
      [1, buildImage({
        imageId: 1,
        qvec: [0.5, 0.5, 0.5, 0.5],
        tvec: [0, 1, 2],
        name: 'alpha.jpg',
        points2D: [
          buildPoint2D({ xy: [1, 2], point3DId: 5n }),
          buildPoint2D({ xy: [3, 4], point3DId: UNMATCHED_POINT3D_ID }),
        ],
      })],
    ]);
    const reader = new BinaryReader(writeImagesBinary(images, wasmReconstruction));

    expect(reader.readUint64AsNumber()).toBe(2);
    expect(reader.readUint32()).toBe(1);
    expect([
      reader.readFloat64(),
      reader.readFloat64(),
      reader.readFloat64(),
      reader.readFloat64(),
      reader.readFloat64(),
      reader.readFloat64(),
      reader.readFloat64(),
    ]).toEqual([0.5, 0.5, 0.5, 0.5, 0, 1, 2]);
    expect(reader.readUint32()).toBe(1);
    expect(reader.readString()).toBe('alpha.jpg');
    expect(reader.readUint64AsNumber()).toBe(2);
    expect([reader.readFloat64(), reader.readFloat64(), reader.readUint64()])
      .toEqual([1, 2, 5n]);
    expect([reader.readFloat64(), reader.readFloat64(), reader.readUint64()])
      .toEqual([3, 4, COLMAP_INVALID_POINT3D_ID]);

    expect(reader.readUint32()).toBe(3);
    expect([
      reader.readFloat64(),
      reader.readFloat64(),
      reader.readFloat64(),
      reader.readFloat64(),
      reader.readFloat64(),
      reader.readFloat64(),
      reader.readFloat64(),
    ]).toEqual([1, 0, 0, 0, 0, 0, 0]);
    expect(reader.readUint32()).toBe(1);
    expect(reader.readString()).toBe('lazy.jpg');
    expect(reader.readUint64AsNumber()).toBe(1);
    expect([reader.readFloat64(), reader.readFloat64(), reader.readUint64()])
      .toEqual([4.5, 5.5, 9n]);
    expect(getImagePoints2DArray).toHaveBeenCalledWith(3);
    expect(reader.remaining).toBe(0);
  });

  it('round-trips the unsigned upper half of feature IDs and maps only UINT64_MAX to unmatched', () => {
    const ids = [0n, 1n << 63n, COLMAP_INVALID_POINT3D_ID - 1n, UNMATCHED_POINT3D_ID];
    const image = buildImage({ points2D: ids.map(point3DId => buildPoint2D({ point3DId })) });
    const bytes = writeImagesBinary(new Map([[image.imageId, image]]));
    expect(parseImagesBinary(bytes).get(image.imageId)!.points2D.map(point => point.point3DId)).toEqual(ids);
  });

  it('writes 3D points in sorted ID order with tracks', () => {
    const points3D = new Map([
      [2n, buildPoint3D({
        point3DId: 2n,
        xyz: [4, 5, 6],
        rgb: [7, 8, 9],
        error: 1.25,
        track: [{ imageId: 7, point2DIdx: 1 }],
      })],
      [1n, buildPoint3D({
        point3DId: 1n,
        xyz: [1, 2, 3],
        rgb: [1, 2, 3],
        error: 0.5,
        track: [
          { imageId: 9, point2DIdx: 4 },
          { imageId: 8, point2DIdx: 3 },
        ],
      })],
    ]);
    const reader = new BinaryReader(writePoints3DBinary(points3D));

    expect(reader.readUint64AsNumber()).toBe(2);
    expect(reader.readUint64()).toBe(1n);
    expect([reader.readFloat64(), reader.readFloat64(), reader.readFloat64()])
      .toEqual([1, 2, 3]);
    expect([reader.readUint8(), reader.readUint8(), reader.readUint8()])
      .toEqual([1, 2, 3]);
    expect(reader.readFloat64()).toBe(0.5);
    expect(reader.readUint64AsNumber()).toBe(2);
    expect([reader.readUint32(), reader.readUint32(), reader.readUint32(), reader.readUint32()])
      .toEqual([9, 4, 8, 3]);

    expect(reader.readUint64()).toBe(2n);
    expect([reader.readFloat64(), reader.readFloat64(), reader.readFloat64()])
      .toEqual([4, 5, 6]);
    expect([reader.readUint8(), reader.readUint8(), reader.readUint8()])
      .toEqual([7, 8, 9]);
    expect(reader.readFloat64()).toBe(1.25);
    expect(reader.readUint64AsNumber()).toBe(1);
    expect([reader.readUint32(), reader.readUint32()]).toEqual([7, 1]);
    expect(reader.remaining).toBe(0);
  });

  it('writes rig records with reference sensors and posed sensors', () => {
    const rig: Rig = {
      rigId: 3,
      refSensorId: { type: SensorType.CAMERA, id: 1 },
      sensors: [
        { sensorId: { type: SensorType.CAMERA, id: 1 }, hasPose: false },
        {
          sensorId: { type: SensorType.CAMERA, id: 2 },
          hasPose: true,
          pose: { qvec: [1, 0, 0, 0], tvec: [1, 2, 3] },
        },
      ],
    };
    const reader = new BinaryReader(writeRigsBinary(new Map([[3, rig]])));

    expect(reader.readUint64AsNumber()).toBe(1);
    expect(reader.readUint32()).toBe(3);
    expect(reader.readUint32()).toBe(2);
    expect(reader.readInt32()).toBe(SensorType.CAMERA);
    expect(reader.readUint32()).toBe(1);
    expect(reader.readInt32()).toBe(SensorType.CAMERA);
    expect(reader.readUint32()).toBe(2);
    expect(reader.readUint8()).toBe(1);
    expect([
      reader.readFloat64(),
      reader.readFloat64(),
      reader.readFloat64(),
      reader.readFloat64(),
      reader.readFloat64(),
      reader.readFloat64(),
      reader.readFloat64(),
    ]).toEqual([1, 0, 0, 0, 1, 2, 3]);
    expect(reader.remaining).toBe(0);
  });

  it('writes frame records with pose and data IDs', () => {
    const frame: Frame = {
      frameId: 5,
      rigId: 3,
      rigFromWorld: { qvec: [1, 0, 0, 0], tvec: [1, 2, 3] },
      dataIds: [{ sensorId: { type: SensorType.CAMERA, id: 1 }, dataId: 42 }],
    };
    const reader = new BinaryReader(writeFramesBinary(new Map([[5, frame]])));

    expect(reader.readUint64AsNumber()).toBe(1);
    expect(reader.readUint32()).toBe(5);
    expect(reader.readUint32()).toBe(3);
    expect([
      reader.readFloat64(),
      reader.readFloat64(),
      reader.readFloat64(),
      reader.readFloat64(),
      reader.readFloat64(),
      reader.readFloat64(),
      reader.readFloat64(),
    ]).toEqual([1, 0, 0, 0, 1, 2, 3]);
    expect(reader.readUint32()).toBe(1);
    expect(reader.readInt32()).toBe(SensorType.CAMERA);
    expect(reader.readUint32()).toBe(1);
    expect(reader.readUint64AsNumber()).toBe(42);
    expect(reader.remaining).toBe(0);
  });

  it('guards missing sensor pose and writes empty rigs consistently in binary output', () => {
    const rigs = new Map<number, Rig>([
      [1, { rigId: 1, refSensorId: null, sensors: [] }],
      [2, {
        rigId: 2,
        refSensorId: { type: SensorType.CAMERA, id: 1 },
        sensors: [
          { sensorId: { type: SensorType.CAMERA, id: 1 }, hasPose: false },
          { sensorId: { type: SensorType.IMU, id: 2 }, hasPose: true },
        ],
      }],
    ]);
    const reader = new BinaryReader(writeRigsBinary(rigs));

    expect(reader.readUint64AsNumber()).toBe(2);
    expect(reader.readUint32()).toBe(1);
    expect(reader.readUint32()).toBe(0);
    expect(reader.readUint32()).toBe(2);
    expect(reader.readUint32()).toBe(2);
    expect(reader.readInt32()).toBe(SensorType.CAMERA);
    expect(reader.readUint32()).toBe(1);
    expect(reader.readInt32()).toBe(SensorType.IMU);
    expect(reader.readUint32()).toBe(2);
    expect(reader.readUint8()).toBe(0);
    expect(reader.remaining).toBe(0);
  });

  it('skips the sensor matching refSensorId even when it is not at index 0', () => {
    const rig: Rig = {
      rigId: 7,
      refSensorId: { type: SensorType.CAMERA, id: 2 },
      sensors: [
        {
          sensorId: { type: SensorType.CAMERA, id: 1 },
          hasPose: true,
          pose: { qvec: [1, 0, 0, 0], tvec: [0.1, 0.2, 0.3] },
        },
        { sensorId: { type: SensorType.CAMERA, id: 2 }, hasPose: false },
      ],
    };
    const reader = new BinaryReader(writeRigsBinary(new Map([[7, rig]])));
    expect(reader.readUint64AsNumber()).toBe(1);
    expect(reader.readUint32()).toBe(7);
    expect(reader.readUint32()).toBe(2);
    expect(reader.readInt32()).toBe(SensorType.CAMERA);
    expect(reader.readUint32()).toBe(2); // ref sensor written in header
    // Non-ref sensor (camera 1, index 0) MUST be written with its pose
    expect(reader.readInt32()).toBe(SensorType.CAMERA);
    expect(reader.readUint32()).toBe(1);
    expect(reader.readUint8()).toBe(1);
    expect([
      reader.readFloat64(), reader.readFloat64(), reader.readFloat64(), reader.readFloat64(),
      reader.readFloat64(), reader.readFloat64(), reader.readFloat64(),
    ]).toEqual([1, 0, 0, 0, 0.1, 0.2, 0.3]);
    expect(reader.remaining).toBe(0);
  });
});
