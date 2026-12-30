import { BinaryReader } from './BinaryReader';
import { assertDeclaredColmapTextSchema, isPhotometricImagesText } from './photometricColmap';
import { UNMATCHED_POINT3D_ID, type Image, type Point2D } from '../types/colmap';
import { COLMAP_INVALID_POINT3D_ID } from './colmapWriterUtils';
import {
  parseColmapBigIntToken,
  parseColmapIntegerToken,
  parseColmapNumberToken,
  parseColmapNumberTokens,
} from './colmapTextTokens';

/**
 * Parse images.bin binary file
 *
 * Format:
 * - uint64: num_images
 * - Per image:
 *   - uint32: image_id
 *   - double[4]: quaternion (qw, qx, qy, qz)
 *   - double[3]: translation (tx, ty, tz)
 *   - uint32: camera_id
 *   - string: name (null-terminated)
 *   - uint64: num_points2D
 *   - Per point2D:
 *     - double: x
 *     - double: y
 *     - uint64: point3D_id (-1 if not triangulated)
 *
 * @param buffer - The binary buffer to parse
 * @param skipPoints2D - If true, skip storing 2D point data for memory optimization (lite mode).
 *                       For large datasets (1GB+ images.bin), this reduces memory by ~80-90%.
 */
export function parseImagesBinary(
  buffer: ArrayBuffer,
  skipPoints2D: boolean = false
): Map<number, Image> {
  const reader = new BinaryReader(buffer);
  const images = new Map<number, Image>();

  const numImages = reader.readUint64AsNumber();

  for (let i = 0; i < numImages; i++) {
    const imageId = reader.readUint32();

    // Read quaternion (qw, qx, qy, qz)
    const qvec: [number, number, number, number] = [
      reader.readFloat64(),
      reader.readFloat64(),
      reader.readFloat64(),
      reader.readFloat64(),
    ];

    // Read translation (tx, ty, tz)
    const tvec: [number, number, number] = [
      reader.readFloat64(),
      reader.readFloat64(),
      reader.readFloat64(),
    ];

    const cameraId = reader.readUint32();
    const name = reader.readString();

    const numPoints2D = reader.readUint64AsNumber();
    const points2D: Point2D[] = [];

    if (skipPoints2D) {
      // Skip all points2D data: each point is 8 + 8 + 8 = 24 bytes (x, y, point3D_id)
      reader.skip(numPoints2D * 24);
    } else {
      for (let j = 0; j < numPoints2D; j++) {
        const x = reader.readFloat64();
        const y = reader.readFloat64();
        const id = reader.readUint64();

        points2D.push({
          xy: [x, y],
          point3DId: id === COLMAP_INVALID_POINT3D_ID ? UNMATCHED_POINT3D_ID : id,
        });
      }
    }

    images.set(imageId, {
      imageId,
      qvec,
      tvec,
      cameraId,
      name,
      points2D,
      numPoints2D, // Always store the count
    });
  }

  return images;
}

/** Unassigned features can have nonfinite coordinates. They still occupy a
 * feature index, and a later track targeting one must fail integrity checks. */
export function parseObservationCoordinate(token: string): number | null {
  const value = parseColmapNumberToken(token);
  if (value !== null) return value;
  if (/^[+-]?nan$/i.test(token)) return NaN;
  if (/^[+-]?inf(?:inity)?$/i.test(token)) return token.startsWith('-') ? -Infinity : Infinity;
  return null;
}

/**
 * Parse images.txt text file
 *
 * Format:
 * # Image list with two lines of data per image:
 * #   IMAGE_ID, QW, QX, QY, QZ, TX, TY, TZ, CAMERA_ID, NAME
 * #   POINTS2D[] as (X, Y, POINT3D_ID)
 * # Number of images: N, mean observations per image: M
 * 1 0.851773 0.0165051 0.503764 -0.142941 -0.737434 1.02973 3.74354 1 image001.jpg
 * 2362.39 248.498 58396 1784.7 268.254 59027 1784.7 268.254 -1
 */
export function parseImagePose(line: string, photometric: boolean, expectingObservations = false): Omit<Image, 'points2D'> | null {
  // Some camera-only exports omit blank observation rows. Require a
  // nonnumeric filename before taking an observation row for the next pose.
  if (expectingObservations && !/[^\d.eE+\-\s]/.test(line)) return null;
  const parts = line.trim().split(/\s+/);
  if (parts.length < (photometric ? 15 : 10)) return null;
  const imageId = parseColmapIntegerToken(parts[0], { min: 0 });
  const pose = parseColmapNumberTokens(parts.slice(1, 8));
  const cameraId = parseColmapIntegerToken(parts[photometric ? 11 : 8], { min: 0 });
  if (imageId === null || pose === null || cameraId === null) return null;
  const name = photometric ? parts.slice(12, -2) : parts.slice(9);
  if (expectingObservations && !name.some(token => parseObservationCoordinate(token) === null)) return null;
  return {
    imageId, cameraId, name: name.join(' '),
    qvec: [pose[0], pose[1], pose[2], pose[3]],
    tvec: [pose[4], pose[5], pose[6]],
  };
}

function countWhitespaceTokens(line: string): number {
  let count = 0;
  let inToken = false;
  for (let i = 0; i < line.length; i++) {
    const code = line.charCodeAt(i);
    const isWs = code === 32 || code === 9 || code === 13 || code === 10 || code === 12 || code === 11;
    if (isWs) {
      inToken = false;
    } else if (!inToken) {
      inToken = true;
      count += 1;
    }
  }
  return count;
}

export function parseImagesText(text: string, skipPoints2D = false): Map<number, Image> {
  assertDeclaredColmapTextSchema(text, 'images');
  const images = new Map<number, Image>();
  const photometric = isPhotometricImagesText(text);
  const lines = text.split('\n');

  let i = 0;
  while (i < lines.length) {
    const line = lines[i].trim();

    // Skip comments and empty lines
    if (line.startsWith('#') || line === '') {
      i++;
      continue;
    }

    const pose = parseImagePose(line, photometric);
    if (!pose) {
      i++;
      continue;
    }

    i++;
    const points2D: Point2D[] = [];
    let numPoints2D = 0;
    const nextIsHeader = i < lines.length && parseImagePose(lines[i], photometric, true);

    if (!nextIsHeader && i < lines.length && !lines[i].startsWith('#')) {
      const pointsLine = lines[i].trim();
      if (pointsLine !== '') {
        // Points are in triplets: X, Y, POINT3D_ID (quadruplets in photometric schema)
        const stride = photometric ? 4 : 3;
        if (skipPoints2D) {
          numPoints2D = Math.floor(countWhitespaceTokens(pointsLine) / stride);
        } else {
          const pointsParts = pointsLine.split(/\s+/);
          for (let j = 0; j + stride - 1 < pointsParts.length; j += stride) {
            const x = parseObservationCoordinate(pointsParts[j]);
            const y = parseObservationCoordinate(pointsParts[j + 1]);
            const rawPoint3DId = parseColmapBigIntToken(pointsParts[j + stride - 1]);

            if (x === null || y === null || rawPoint3DId === null) continue;

            const point3DId = rawPoint3DId === COLMAP_INVALID_POINT3D_ID ? UNMATCHED_POINT3D_ID : rawPoint3DId;
            points2D.push({
              xy: [x, y],
              point3DId,
            });
          }
          numPoints2D = points2D.length;
        }
      }
    }

    images.set(pose.imageId, { ...pose, points2D, numPoints2D });

    if (!nextIsHeader) i++;
  }

  return images;
}
