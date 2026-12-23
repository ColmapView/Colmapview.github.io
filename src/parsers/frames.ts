import { BinaryReader } from './BinaryReader';
import type { Frame, FrameDataMapping } from '../types/rig';
import { parseSensorType } from '../utils/sensorTypePolicy';
import {
  parseColmapIntegerToken,
  parseColmapNumberTokens,
} from './colmapTextTokens';
import { parseSensorTypeToken } from './rigs';

/**
 * Parse frames.bin binary file
 *
 * Format:
 * - uint64: num_frames
 * - Per frame:
 *   - uint32: frame_id
 *   - uint32: rig_id
 *   - double[7]: rig_from_world (qw, qx, qy, qz, tx, ty, tz)
 *   - uint32: num_data_ids
 *   - Per data_id:
 *     - int32: sensor_type
 *     - uint32: sensor_id
 *     - uint64: data_id (image ID for camera sensors)
 */
export function parseFramesBinary(buffer: ArrayBuffer): Map<number, Frame> {
  const reader = new BinaryReader(buffer);
  const frames = new Map<number, Frame>();

  const numFrames = reader.readUint64AsNumber();

  for (let i = 0; i < numFrames; i++) {
    const frameId = reader.readUint32();
    const rigId = reader.readUint32();

    // Read rig_from_world pose: qw, qx, qy, qz, tx, ty, tz
    const qw = reader.readFloat64();
    const qx = reader.readFloat64();
    const qy = reader.readFloat64();
    const qz = reader.readFloat64();
    const tx = reader.readFloat64();
    const ty = reader.readFloat64();
    const tz = reader.readFloat64();

    const rigFromWorld = {
      qvec: [qw, qx, qy, qz] as [number, number, number, number],
      tvec: [tx, ty, tz] as [number, number, number],
    };

    const numDataIds = reader.readUint32();
    const dataIds: FrameDataMapping[] = [];

    for (let j = 0; j < numDataIds; j++) {
      const sensorType = parseSensorType(reader.readInt32(), `binary frame ${frameId} data id ${j}`);
      const sensorId = reader.readUint32();
      const rawDataId = reader.readUint64();
      if (rawDataId > BigInt(Number.MAX_SAFE_INTEGER)) {
        throw new RangeError(
          `Binary frame ${frameId} data id ${j} (${rawDataId.toString()}) exceeds Number.MAX_SAFE_INTEGER`,
        );
      }
      const dataId = Number(rawDataId);

      dataIds.push({
        sensorId: { type: sensorType, id: sensorId },
        dataId,
      });
    }

    frames.set(frameId, {
      frameId,
      rigId,
      rigFromWorld,
      dataIds,
    });
  }

  return frames;
}

/**
 * Parse frames.txt text file
 *
 * COLMAP single-line format:
 * # Frame list with one line of data per frame:
 * #   FRAME_ID, RIG_ID, RIG_FROM_WORLD[QW, QX, QY, QZ, TX, TY, TZ], NUM_DATA_IDS, DATA_IDS[] as (SENSOR_TYPE, SENSOR_ID, DATA_ID)
 * 1 1 1 0 0 0 -0 -0 -0 1 CAMERA 1 1
 *
 * Also accepts legacy integer sensor enums (0/1) and legacy multi-line records.
 */
export function parseFramesText(text: string): Map<number, Frame> {
  const frames = new Map<number, Frame>();
  const lines = text.split('\n');

  let i = 0;
  while (i < lines.length) {
    const line = lines[i].trim();
    i++;

    // Skip comments and empty lines
    if (line.startsWith('#') || line === '') continue;

    const parts = line.split(/\s+/);
    if (parts.length < 10) continue;

    // Parse frame header: FRAME_ID, RIG_ID, QW, QX, QY, QZ, TX, TY, TZ, NUM_DATA_IDS
    const frameId = parseColmapIntegerToken(parts[0], { min: 0 });
    const rigId = parseColmapIntegerToken(parts[1], { min: 0 });
    const qvecValues = parseColmapNumberTokens(parts.slice(2, 6));
    const tvecValues = parseColmapNumberTokens(parts.slice(6, 9));
    const numDataIds = parseColmapIntegerToken(parts[9], { min: 0 });

    if (frameId === null || rigId === null || qvecValues === null || tvecValues === null || numDataIds === null) {
      continue;
    }

    const rigFromWorld = {
      qvec: [
        qvecValues[0],
        qvecValues[1],
        qvecValues[2],
        qvecValues[3],
      ] as [number, number, number, number],
      tvec: [
        tvecValues[0],
        tvecValues[1],
        tvecValues[2],
      ] as [number, number, number],
    };

    const dataIds: FrameDataMapping[] = [];

    if (parts.length > 10) {
      // COLMAP single-line format: data ID triplets follow inline on the same line
      let tokenIdx = 10;
      for (let j = 0; j < numDataIds && tokenIdx + 2 < parts.length; j++, tokenIdx += 3) {
        const sensorType = parseSensorTypeToken(parts[tokenIdx], `text frame ${frameId} data id ${j}`);
        const sensorId = parseColmapIntegerToken(parts[tokenIdx + 1], { min: 0 });
        const dataId = parseColmapIntegerToken(parts[tokenIdx + 2], { min: 0 });

        if (sensorType === null || sensorId === null || dataId === null) continue;

        dataIds.push({
          sensorId: {
            type: sensorType,
            id: sensorId,
          },
          dataId,
        });
      }
    } else {
      // Legacy multi-line format: data ID mappings follow on subsequent lines
      for (let j = 0; j < numDataIds && i < lines.length; j++) {
        const dataLine = lines[i].trim();
        i++;

        if (dataLine.startsWith('#') || dataLine === '') {
          j--; // Don't count this line
          continue;
        }

        const dataParts = dataLine.split(/\s+/);
        if (dataParts.length < 3) continue;

        const sensorType = parseSensorTypeToken(dataParts[0], `text frame ${frameId} data id ${j}`);
        const sensorId = parseColmapIntegerToken(dataParts[1], { min: 0 });
        const dataId = parseColmapIntegerToken(dataParts[2], { min: 0 });

        if (sensorType === null || sensorId === null || dataId === null) continue;

        dataIds.push({
          sensorId: {
            type: sensorType,
            id: sensorId,
          },
          dataId,
        });
      }
    }

    frames.set(frameId, {
      frameId,
      rigId,
      rigFromWorld,
      dataIds,
    });
  }

  return frames;
}
