import type {
  Camera,
  CameraId,
  Image,
  ImageId,
  Point2D,
  Point3D,
  Point3DId,
} from '../types/colmap';
import { UNMATCHED_POINT3D_ID } from '../types/colmap';
import type { Frame, FrameId, Rig, RigId } from '../types/rig';
import type { WasmReconstructionWrapper } from '../wasm/reconstruction';
import { CAMERA_MODEL_COLMAP_NAMES as CAMERA_MODEL_NAMES } from '../utils/cameraModelNames';
import { formatDouble, sortedKeys, toTextPoint3DId, type MetadataBlock } from './colmapWriterUtils';

export function writeCamerasText(cameras: Map<CameraId, Camera>, block?: MetadataBlock): string {
  const lines: string[] = [];

  if (!block || block.header) {
    lines.push('# Camera list with one line of data per camera:');
    lines.push('#   CAMERA_ID, MODEL, WIDTH, HEIGHT, PARAMS[]');
    lines.push(`# Number of cameras: ${cameras.size}`);
  }

  for (const cameraId of block?.ids ?? sortedKeys(cameras)) {
    const cam = cameras.get(cameraId)!;
    const modelName = CAMERA_MODEL_NAMES[cam.modelId] ?? 'UNKNOWN';
    const params = cam.params.map(formatDouble).join(' ');
    lines.push(`${cameraId} ${modelName} ${cam.width} ${cam.height} ${params}`);
  }

  return lines.join('\n') + '\n';
}

export function imagesTextHeader(count: number, observations: number): string {
  const mean = count ? (observations / count).toFixed(6) : '0';
  return '# Image list with two lines of data per image:\n'
    + '#   IMAGE_ID, QW, QX, QY, QZ, TX, TY, TZ, CAMERA_ID, NAME\n'
    + '#   POINTS2D[] as (X, Y, POINT3D_ID)\n'
    + `# Number of images: ${count}, mean observations per image: ${mean}`;
}

export function pointsTextHeader(count: number, tracks: number): string {
  const mean = count ? (tracks / count).toFixed(6) : '0';
  return '# 3D point list with one line of data per point:\n'
    + '#   POINT3D_ID, X, Y, Z, R, G, B, ERROR, TRACK[] as (IMAGE_ID, POINT2D_IDX)\n'
    + `# Number of points: ${count}, mean track length: ${mean}`;
}

export function imagePoseText(image: Image, name = image.name): string {
  return `${image.imageId} ${image.qvec.map(formatDouble).join(' ')} ${image.tvec.map(formatDouble).join(' ')} ${image.cameraId} ${name}`;
}

export function writeImagesText(
  images: Map<ImageId, Image>,
  wasmReconstruction?: WasmReconstructionWrapper | null
): string {
  const lines: string[] = [];

  const getPoints2D = (img: Image): Point2D[] => {
    if (img.points2D.length > 0) return img.points2D;
    if (wasmReconstruction) {
      return wasmReconstruction.getImagePoints2DArray(img.imageId);
    }
    return [];
  };

  let totalObs = 0;
  for (const img of images.values()) {
    const points2D = getPoints2D(img);
    totalObs += points2D.filter((p) => p.point3DId !== UNMATCHED_POINT3D_ID).length;
  }
  lines.push(imagesTextHeader(images.size, totalObs));

  for (const imageId of sortedKeys(images)) {
    const img = images.get(imageId)!;
    lines.push(imagePoseText(img));

    const points2D = getPoints2D(img);
    const points2DStr = points2D
      .map((p) => `${formatDouble(p.xy[0])} ${formatDouble(p.xy[1])} ${toTextPoint3DId(p.point3DId)}`)
      .join(' ');
    lines.push(points2DStr);
  }

  return lines.join('\n') + '\n';
}

export function writePoints3DText(points3D: Map<Point3DId, Point3D>): string {
  const lines: string[] = [];

  let totalTrackLen = 0;
  for (const pt of points3D.values()) {
    totalTrackLen += pt.track.length;
  }
  lines.push(pointsTextHeader(points3D.size, totalTrackLen));

  for (const point3DId of sortedKeys(points3D)) {
    const pt = points3D.get(point3DId)!;
    const [x, y, z] = pt.xyz;
    const [r, g, b] = pt.rgb;
    const trackStr = pt.track.map((t) => `${t.imageId} ${t.point2DIdx}`).join(' ');

    lines.push(
      [
        point3DId.toString(),
        formatDouble(x),
        formatDouble(y),
        formatDouble(z),
        r,
        g,
        b,
        formatDouble(pt.error),
        trackStr,
      ].join(' ')
    );
  }

  return lines.join('\n') + '\n';
}

export function writeRigsText(rigs: Map<RigId, Rig>, block?: MetadataBlock): string {
  const lines: string[] = [];

  if (!block || block.header) {
    lines.push('# Rig list with one line per sensor');
    lines.push('# RIG_ID, NUM_SENSORS, REF_SENSOR_TYPE, REF_SENSOR_ID');
    lines.push('# SENSOR_TYPE, SENSOR_ID, HAS_POSE[, QW, QX, QY, QZ, TX, TY, TZ]');
    lines.push(`# Number of rigs: ${rigs.size}`);
  }

  for (const rigId of block?.ids ?? sortedKeys(rigs)) {
    const rig = rigs.get(rigId)!;
    if (!block?.childStart) {
      lines.push(`${rigId} ${rig.sensors.length} ${rig.refSensorId?.type ?? 0} ${rig.refSensorId?.id ?? 0}`);
    }

    for (let i = Math.max(1, block?.childStart ?? 0); i < (block?.childEnd ?? rig.sensors.length); i++) {
      const sensor = rig.sensors[i];
      const hasPose = sensor.hasPose ? 1 : 0;

      if (sensor.hasPose && sensor.pose) {
        const [qw, qx, qy, qz] = sensor.pose.qvec;
        const [tx, ty, tz] = sensor.pose.tvec;
        lines.push(
          `${sensor.sensorId.type} ${sensor.sensorId.id} ${hasPose} ${formatDouble(qw)} ${formatDouble(qx)} ${formatDouble(qy)} ${formatDouble(qz)} ${formatDouble(tx)} ${formatDouble(ty)} ${formatDouble(tz)}`
        );
      } else {
        lines.push(`${sensor.sensorId.type} ${sensor.sensorId.id} ${hasPose}`);
      }
    }
  }

  return lines.join('\n') + '\n';
}

export function writeFramesText(frames: Map<FrameId, Frame>, block?: MetadataBlock): string {
  const lines: string[] = [];

  if (!block || block.header) {
    lines.push('# Frame list with one line of data per frame');
    lines.push('# FRAME_ID, RIG_ID, QW, QX, QY, QZ, TX, TY, TZ, NUM_DATA_IDS');
    lines.push('# SENSOR_TYPE, SENSOR_ID, DATA_ID');
    lines.push(`# Number of frames: ${frames.size}`);
  }

  for (const frameId of block?.ids ?? sortedKeys(frames)) {
    const frame = frames.get(frameId)!;
    if (!block?.childStart) {
      const { qvec, tvec } = frame.rigFromWorld;
      lines.push(`${frameId} ${frame.rigId} ${qvec.map(formatDouble).join(' ')} ${tvec.map(formatDouble).join(' ')} ${frame.dataIds.length}`);
    }

    for (let i = block?.childStart ?? 0; i < (block?.childEnd ?? frame.dataIds.length); i++) {
      const dataMapping = frame.dataIds[i];
      lines.push(
        `${dataMapping.sensorId.type} ${dataMapping.sensorId.id} ${dataMapping.dataId}`
      );
    }
  }

  return lines.join('\n') + '\n';
}
