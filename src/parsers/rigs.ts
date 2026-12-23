import { BinaryReader } from './BinaryReader';
import { SensorType } from '../types/rig';
import type { Rig, RigSensor, SensorId } from '../types/rig';
import { parseSensorType } from '../utils/sensorTypePolicy';
import {
  parseColmapIntegerToken,
  parseColmapNumberTokens,
} from './colmapTextTokens';

const SENSOR_TYPE_BY_NAME: Record<string, SensorType> = {
  CAMERA: SensorType.CAMERA,
  IMU: SensorType.IMU,
};

/**
 * Parse a COLMAP text sensor type token.
 * Supports string enum names (`CAMERA`/`IMU`) as well as legacy integer IDs (`0`/`1`).
 * Returns null for non-integer non-name tokens so callers can skip malformed lines,
 * and throws via parseSensorType for unsupported integer sensor IDs.
 */
export function parseSensorTypeToken(token: string, context: string): SensorType | null {
  const upper = token.toUpperCase();
  if (Object.prototype.hasOwnProperty.call(SENSOR_TYPE_BY_NAME, upper)) {
    return SENSOR_TYPE_BY_NAME[upper];
  }
  const intValue = parseColmapIntegerToken(token);
  if (intValue === null) {
    return null;
  }
  return parseSensorType(intValue, context);
}

/**
 * Parse rigs.bin binary file
 *
 * Format:
 * - uint64: num_rigs
 * - Per rig:
 *   - uint32: rig_id
 *   - uint32: num_sensors
 *   - if num_sensors > 0:
 *     - int32: ref_sensor_type, uint32: ref_sensor_id (reference sensor with identity pose)
 *   - for each additional sensor (num_sensors - 1):
 *     - int32: type, uint32: id, uint8: has_pose
 *     - if has_pose: double[7] (qw, qx, qy, qz, tx, ty, tz)
 */
export function parseRigsBinary(buffer: ArrayBuffer): Map<number, Rig> {
  const reader = new BinaryReader(buffer);
  const rigs = new Map<number, Rig>();

  const numRigs = reader.readUint64AsNumber();

  for (let i = 0; i < numRigs; i++) {
    const rigId = reader.readUint32();
    const numSensors = reader.readUint32();

    const sensors: RigSensor[] = [];
    let refSensorId: SensorId | null = null;

    if (numSensors > 0) {
      // Read reference sensor (first sensor, always has identity pose)
      const refType = parseSensorType(reader.readInt32(), `binary rig ${rigId} reference sensor`);
      const refId = reader.readUint32();
      refSensorId = { type: refType, id: refId };

      sensors.push({
        sensorId: refSensorId,
        hasPose: false, // Reference sensor has identity pose (implicit)
      });

      // Read additional sensors
      for (let j = 1; j < numSensors; j++) {
        const sensorType = parseSensorType(reader.readInt32(), `binary rig ${rigId} sensor ${j}`);
        const sensorId = reader.readUint32();
        const hasPose = reader.readUint8() !== 0;

        const sensor: RigSensor = {
          sensorId: { type: sensorType, id: sensorId },
          hasPose,
        };

        if (hasPose) {
          // Read sensor_from_rig pose: qw, qx, qy, qz, tx, ty, tz
          const qw = reader.readFloat64();
          const qx = reader.readFloat64();
          const qy = reader.readFloat64();
          const qz = reader.readFloat64();
          const tx = reader.readFloat64();
          const ty = reader.readFloat64();
          const tz = reader.readFloat64();

          sensor.pose = {
            qvec: [qw, qx, qy, qz],
            tvec: [tx, ty, tz],
          };
        }

        sensors.push(sensor);
      }
    }

    rigs.set(rigId, {
      rigId,
      refSensorId,
      sensors,
    });
  }

  return rigs;
}

/**
 * Parse rigs.txt text file
 *
 * COLMAP single-line format:
 * # Rig calib list with one line of data per calib:
 * #   RIG_ID, NUM_SENSORS, REF_SENSOR_TYPE, REF_SENSOR_ID, SENSORS[] as (SENSOR_TYPE, SENSOR_ID, HAS_POSE, [QW, QX, QY, QZ, TX, TY, TZ])
 * 1 1 CAMERA 1
 * 2 2 CAMERA 1 CAMERA 2 1 1 0 0 0 0.1 0 0
 *
 * Also accepts legacy integer sensor enums (0/1) and legacy multi-line records.
 */
export function parseRigsText(text: string): Map<number, Rig> {
  const rigs = new Map<number, Rig>();
  const lines = text.split('\n');

  let i = 0;
  while (i < lines.length) {
    const line = lines[i].trim();
    i++;

    // Skip comments and empty lines
    if (line.startsWith('#') || line === '') continue;

    const parts = line.split(/\s+/);
    if (parts.length < 2) continue;

    const rigId = parseColmapIntegerToken(parts[0], { min: 0 });
    const numSensors = parseColmapIntegerToken(parts[1], { min: 0 });
    if (rigId === null || numSensors === null) {
      continue;
    }

    if (numSensors === 0) {
      rigs.set(rigId, {
        rigId,
        refSensorId: null,
        sensors: [],
      });
      continue;
    }

    if (parts.length < 4) continue;

    // Parse rig header: RIG_ID, NUM_SENSORS, REF_SENSOR_TYPE, REF_SENSOR_ID
    const refSensorType = parseSensorTypeToken(parts[2], `text rig ${rigId} reference sensor`);
    const refSensorIdValue = parseColmapIntegerToken(parts[3], { min: 0 });

    if (refSensorType === null || refSensorIdValue === null) {
      continue;
    }

    const refSensorId: SensorId = {
      type: refSensorType,
      id: refSensorIdValue,
    };

    const sensors: RigSensor[] = [];

    // Add reference sensor with identity pose
    sensors.push({
      sensorId: refSensorId,
      hasPose: false,
    });

    if (parts.length > 4) {
      // COLMAP single-line format: remaining sensors follow inline on the same line
      let tokenIdx = 4;
      for (let j = 1; j < numSensors && tokenIdx + 2 < parts.length; j++) {
        const sensorType = parseSensorTypeToken(parts[tokenIdx], `text rig ${rigId} sensor ${j}`);
        const sensorId = parseColmapIntegerToken(parts[tokenIdx + 1], { min: 0 });
        const hasPoseValue = parseColmapIntegerToken(parts[tokenIdx + 2], { min: 0 });
        tokenIdx += 3;

        if (sensorType === null || sensorId === null || hasPoseValue === null) {
          break;
        }

        const hasPose = hasPoseValue !== 0;
        const sensor: RigSensor = {
          sensorId: { type: sensorType, id: sensorId },
          hasPose,
        };

        if (hasPose) {
          if (tokenIdx + 6 >= parts.length) break;
          const qvecValues = parseColmapNumberTokens(parts.slice(tokenIdx, tokenIdx + 4));
          const tvecValues = parseColmapNumberTokens(parts.slice(tokenIdx + 4, tokenIdx + 7));
          tokenIdx += 7;
          if (qvecValues === null || tvecValues === null) break;

          sensor.pose = {
            qvec: [
              qvecValues[0],
              qvecValues[1],
              qvecValues[2],
              qvecValues[3],
            ],
            tvec: [
              tvecValues[0],
              tvecValues[1],
              tvecValues[2],
            ],
          };
        }

        sensors.push(sensor);
      }
    } else {
      // Legacy multi-line format: additional sensors follow on subsequent lines
      for (let j = 1; j < numSensors && i < lines.length; j++) {
        const sensorLine = lines[i].trim();
        i++;

        if (sensorLine.startsWith('#') || sensorLine === '') {
          j--; // Don't count this line
          continue;
        }

        const sensorParts = sensorLine.split(/\s+/);
        if (sensorParts.length < 3) continue;

        const sensorType = parseSensorTypeToken(sensorParts[0], `text rig ${rigId} sensor ${j}`);
        const sensorId = parseColmapIntegerToken(sensorParts[1], { min: 0 });
        const hasPoseValue = parseColmapIntegerToken(sensorParts[2], { min: 0 });

        if (sensorType === null || sensorId === null || hasPoseValue === null) continue;

        const hasPose = hasPoseValue !== 0;

        const sensor: RigSensor = {
          sensorId: { type: sensorType, id: sensorId },
          hasPose,
        };

        if (hasPose) {
          if (sensorParts.length < 10) continue;
          const qvecValues = parseColmapNumberTokens(sensorParts.slice(3, 7));
          const tvecValues = parseColmapNumberTokens(sensorParts.slice(7, 10));
          if (qvecValues === null || tvecValues === null) continue;

          sensor.pose = {
            qvec: [
              qvecValues[0],
              qvecValues[1],
              qvecValues[2],
              qvecValues[3],
            ],
            tvec: [
              tvecValues[0],
              tvecValues[1],
              tvecValues[2],
            ],
          };
        }

        sensors.push(sensor);
      }
    }

    rigs.set(rigId, {
      rigId,
      refSensorId,
      sensors,
    });
  }

  return rigs;
}
