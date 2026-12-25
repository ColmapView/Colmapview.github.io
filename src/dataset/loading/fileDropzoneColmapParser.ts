import type {
  parseCamerasBinary,
  parseCamerasText,
  parseImagesBinary,
  parseImagesText,
  parsePoints3DBinary,
  parsePointCloudPlyBuffer,
  parsePoints3DText,
} from '../../parsers';
import type { parseWithWasm } from '../../reconstruction/wasmParser';
import type { SkippedCameraRecord } from '../../parsers';
import type { Camera, Image as ColmapImage, Point3D } from '../../types/colmap';
import { appLogger } from '../../utils/logger';
import { getModelPointCount } from '../../wasm/modelPointCount';
import type { RigData } from '../../types/rig';
import { ReconstructionService, type ReconstructionSnapshot, type ReconstructionSource } from '../../reconstruction/reconstructionService';
import type { ReconstructionPhase } from '../../reconstruction/reconstructionProtocol';
import { shouldPageReconstruction } from '../../paging/policy';
import { detachUntrackedCloudObservations } from '../../parsers/untrackedCloudObservations';
import { observationIntegrityWarning } from '../../parsers/observationIntegrity';

export interface ColmapParserFiles {
  camerasFile: File;
  imagesFile: File;
  points3DFile: File;
  rigsFile?: File;
  framesFile?: File;
  cameraOnly?: boolean;
  plyTransform?: readonly number[];
}

export interface ColmapParseResult {
  cameras: Map<number, Camera>;
  images: Map<number, ColmapImage>;
  points3D?: Map<bigint, Point3D>;
  wasmRigData?: RigData;
  wasmWrapper: ReconstructionSource | null;
  usedWasmPath: boolean;
  reconstructionSnapshot?: ReconstructionSnapshot;
}

export interface ColmapParserDeps {
  parseWithWasm: typeof parseWithWasm;
  parseCamerasBinary: typeof parseCamerasBinary;
  parseCamerasText: typeof parseCamerasText;
  parseImagesBinary: typeof parseImagesBinary;
  parseImagesText: typeof parseImagesText;
  parsePoints3DBinary: typeof parsePoints3DBinary;
  parsePointCloudPlyBuffer: typeof parsePointCloudPlyBuffer;
  parsePoints3DText: typeof parsePoints3DText;
}

interface ParseColmapFilesOptions extends ColmapParserFiles {
  parsers?: ColmapParserDeps;
  signal?: AbortSignal;
  onProgress?: (phase: ReconstructionPhase) => void;
  addNotification: (type: 'info' | 'warning', message: string, duration?: number) => void;
  log?: (message: string) => void;
}

export async function parseColmapFiles({
  camerasFile,
  imagesFile,
  points3DFile,
  rigsFile,
  framesFile,
  cameraOnly,
  plyTransform,
  parsers,
  signal,
  onProgress,
  addNotification,
  log = appLogger.info,
}: ParseColmapFilesOptions): Promise<ColmapParseResult> {
  const files = { camerasFile, imagesFile, points3DFile, rigsFile, framesFile, cameraOnly, plyTransform };
  if (!parsers || shouldPageReconstruction(files)) {
    const service = new ReconstructionService(files, { signal, onProgress });
    const snapshot = await service.load();
    addNotification('info', `Loaded ${getModelPointCount(snapshot).toLocaleString()} points`, 5000);
    const integrityWarning = snapshot.reconstruction.observationIntegrity
      ? observationIntegrityWarning(snapshot.reconstruction.observationIntegrity) : null;
    // The scene store owns this warning, so failed/cancelled loads cannot replace it.
    for (const warning of snapshot.data.warnings) if (warning !== integrityWarning) addNotification('warning', warning);
    log(`[Reconstruction] ${service.mode}, ${snapshot.data.diagnostics.parser}: ${JSON.stringify(snapshot.data.diagnostics)}`);
    return {
      cameras: snapshot.reconstruction.cameras, images: snapshot.reconstruction.images,
      wasmRigData: snapshot.reconstruction.rigData, wasmWrapper: snapshot,
      usedWasmPath: snapshot.data.diagnostics.parser === 'wasm', reconstructionSnapshot: snapshot,
    };
  }
  log('[Parser] Attempting WASM parser (memory-optimized)...');
  const wasmResult = cameraOnly ? null : await parsers.parseWithWasm(
    camerasFile,
    imagesFile,
    points3DFile,
    rigsFile,
    framesFile
  );

  if (wasmResult) {
    addNotification(
      'info',
      `Loaded ${wasmResult.wasmWrapper.pointCount.toLocaleString()} points`,
      5000
    );

    return {
      cameras: wasmResult.cameras,
      images: wasmResult.images,
      wasmRigData: wasmResult.rigData,
      wasmWrapper: wasmResult.wasmWrapper,
      usedWasmPath: true,
    };
  }

  log('[Parser] WASM failed, falling back to JS parser (without 2D points)');
  const useLiteImages = imagesFile.name.toLowerCase().endsWith('.bin');

  // Unknown-model cameras in cameras.txt are skipped (partial loads stay
  // useful); collect them so we can surface a single aggregate notification.
  const skippedCameras: SkippedCameraRecord[] = [];

  const [cameras, images, points3D] = await Promise.all([
    camerasFile.name.toLowerCase().endsWith('.bin')
      ? camerasFile.arrayBuffer().then(parsers.parseCamerasBinary)
      : camerasFile.text().then(text =>
          parsers.parseCamerasText(text, { onSkip: record => skippedCameras.push(record) })
        ),
    imagesFile.name.toLowerCase().endsWith('.bin')
      ? imagesFile.arrayBuffer().then(buf => parsers.parseImagesBinary(buf, true))
      : imagesFile.text().then(text => cameraOnly ? parsers.parseImagesText(text, true) : parsers.parseImagesText(text)),
    points3DFile.name.toLowerCase().endsWith('.bin')
      ? points3DFile.arrayBuffer().then(parsers.parsePoints3DBinary)
      : points3DFile.name.toLowerCase().endsWith('.ply')
      ? points3DFile.arrayBuffer().then(parsers.parsePointCloudPlyBuffer)
      : points3DFile.text().then(parsers.parsePoints3DText),
  ]);

  if (cameraOnly) {
    for (const image of images.values()) { image.points2D = []; image.numPoints2D = 0; }
    addNotification('info', 'Camera-only model: no points3D file was supplied. Observations were omitted from the exported model.');
  }
  if (points3DFile.name.toLowerCase().endsWith('.ply')) {
    const detached = detachUntrackedCloudObservations(images);
    if (detached) addNotification('info', `Disconnected ${detached} source point references: generic XYZ PLY vertices have no COLMAP IDs.`);
  }

  if (skippedCameras.length > 0) {
    const uniqueModels = [...new Set(skippedCameras.map(s => s.modelName))];
    addNotification(
      'warning',
      `Skipped ${skippedCameras.length} camera(s) with unsupported model(s): ${uniqueModels.join(', ')}`
    );
  }

  if (useLiteImages) {
    addNotification(
      'info',
      '2D point data not loaded. Keypoint overlay may be limited.',
      5000
    );
  }

  return {
    cameras,
    images,
    points3D,
    wasmWrapper: null,
    usedWasmPath: false,
  };
}
