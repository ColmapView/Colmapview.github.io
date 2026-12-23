import { describe, expect, it } from 'vitest';
import { BinaryWriter } from './BinaryWriter';
import { parseRigsBinary, parseRigsText } from './rigs';
import { SensorType } from '../types/rig';

describe('parseRigsBinary', () => {
  it('parses supported sensor types', () => {
    const result = parseRigsBinary(createBinaryRigBuffer(SensorType.CAMERA, SensorType.IMU));

    const rig = result.get(1);
    expect(rig).toBeDefined();
    expect(rig!.refSensorId?.type).toBe(SensorType.CAMERA);
    expect(rig!.sensors[1].sensorId.type).toBe(SensorType.IMU);
  });

  it('rejects unsupported reference sensor types', () => {
    expect(() => parseRigsBinary(createBinaryRigBuffer(999, SensorType.CAMERA))).toThrow(
      'Unsupported sensor type 999 in binary rig 1 reference sensor'
    );
  });

  it('rejects unsupported additional sensor types', () => {
    expect(() => parseRigsBinary(createBinaryRigBuffer(SensorType.CAMERA, 999))).toThrow(
      'Unsupported sensor type 999 in binary rig 1 sensor 1'
    );
  });
});

describe('parseRigsText', () => {
  it('parses supported sensor types', () => {
    const result = parseRigsText(`1 2 0 1
1 2 0`);

    const rig = result.get(1);
    expect(rig).toBeDefined();
    expect(rig!.refSensorId?.type).toBe(SensorType.CAMERA);
    expect(rig!.sensors[1].sensorId.type).toBe(SensorType.IMU);
  });

  it('rejects unsupported reference sensor types', () => {
    expect(() => parseRigsText('1 1 999 1')).toThrow(
      'Unsupported sensor type 999 in text rig 1 reference sensor'
    );
  });

  it('rejects unsupported additional sensor types', () => {
    expect(() => parseRigsText(`1 2 0 1
999 2 0`)).toThrow(
      'Unsupported sensor type 999 in text rig 1 sensor 1'
    );
  });

  it('skips rigs with partial numeric header tokens', () => {
    const result = parseRigsText(`1 1 0px 1
2 1 0 1`);

    expect([...result.keys()]).toEqual([2]);
  });

  it('skips malformed additional sensor lines without corrupting valid sensors', () => {
    const result = parseRigsText(`1 3 0 1
1 2 1 1 0 0 0 0 0 bad
1 3 1 1 0 0 0 0 0 0`);

    expect(result.get(1)?.sensors).toEqual([
      { sensorId: { type: SensorType.CAMERA, id: 1 }, hasPose: false },
      {
        sensorId: { type: SensorType.IMU, id: 3 },
        hasPose: true,
        pose: {
          qvec: [1, 0, 0, 0],
          tvec: [0, 0, 0],
        },
      },
    ]);
  });

  it('parses COLMAP single-line string-enum rigs with inline sensors', () => {
    const result = parseRigsText(`# Rig calib list with one line of data per calib:
#   RIG_ID, NUM_SENSORS, REF_SENSOR_TYPE, REF_SENSOR_ID, SENSORS[] as (SENSOR_TYPE, SENSOR_ID, HAS_POSE, [QW, QX, QY, QZ, TX, TY, TZ])
# Number of rigs: 3
1 1 CAMERA 1
2 3 CAMERA 1 CAMERA 2 1 1 0 0 0 0.1 -0.2 0.3 IMU 1 0
3 0`);

    expect(result.size).toBe(3);
    expect(result.get(1)).toEqual({
      rigId: 1,
      refSensorId: { type: SensorType.CAMERA, id: 1 },
      sensors: [{ sensorId: { type: SensorType.CAMERA, id: 1 }, hasPose: false }],
    });
    expect(result.get(2)).toEqual({
      rigId: 2,
      refSensorId: { type: SensorType.CAMERA, id: 1 },
      sensors: [
        { sensorId: { type: SensorType.CAMERA, id: 1 }, hasPose: false },
        {
          sensorId: { type: SensorType.CAMERA, id: 2 },
          hasPose: true,
          pose: { qvec: [1, 0, 0, 0], tvec: [0.1, -0.2, 0.3] },
        },
        { sensorId: { type: SensorType.IMU, id: 1 }, hasPose: false },
      ],
    });
    expect(result.get(3)).toEqual({
      rigId: 3,
      refSensorId: null,
      sensors: [],
    });
  });
});

function createBinaryRigBuffer(refSensorType: number, additionalSensorType: number): ArrayBuffer {
  const writer = new BinaryWriter();
  writer.writeUint64FromNumber(1);
  writer.writeUint32(1);
  writer.writeUint32(2);
  writer.writeInt32(refSensorType);
  writer.writeUint32(1);
  writer.writeInt32(additionalSensorType);
  writer.writeUint32(2);
  writer.writeUint8(0);
  return writer.toArrayBuffer();
}
