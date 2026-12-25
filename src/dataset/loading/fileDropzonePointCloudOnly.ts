import type { LoadedFiles, Point3D, Point3DId, Reconstruction } from '../../types/colmap';
import { parsePointCloudPlyFile } from '../../parsers';
import { shouldPageFile } from '../../paging/policy';
import { ReconstructionService, type ReconstructionSnapshot } from '../../reconstruction/reconstructionService';
import { createEmptyReconstruction } from '../../utils/fileClassification';
import { appLogger } from '../../utils/logger';

interface ProgressUpdate {
  percent: number;
  message: string;
  currentFile?: string;
}

interface RunPointCloudOnlyLoadOptions {
  signal?: AbortSignal;
  /** Awaited after parsing, before the point cloud replaces the scene. */
  beforeCommit?: () => Promise<void>;
  pointCloudFile: File;
  mapProgress: (localPercent: number) => number;
  setUrlProgress: (progress: ProgressUpdate) => void;
  setLoadedFiles: (files: LoadedFiles) => void;
  setWasmReconstruction: (source: ReconstructionSnapshot | null) => void;
  clearSplatPsnr?: () => void;
  clearCaches: (options: { preserveZip: true }) => void;
  setReconstruction: (reconstruction: Reconstruction) => void;
  resetView: () => void;
  parsePointCloudFile?: typeof parsePointCloudPlyFile;
  addNotification: (type: 'info' | 'warning', message: string, duration?: number) => void;
  log?: (message: string) => void;
}

export async function runPointCloudOnlyLoad({
  signal,
  beforeCommit,
  pointCloudFile,
  mapProgress,
  setUrlProgress,
  setLoadedFiles,
  setWasmReconstruction,
  clearSplatPsnr,
  clearCaches,
  setReconstruction,
  resetView,
  parsePointCloudFile = parsePointCloudPlyFile,
  addNotification,
  log = appLogger.info,
}: RunPointCloudOnlyLoadOptions): Promise<Reconstruction> {
  log(`[PointCloud] Creating point-cloud scene from ${pointCloudFile.name}`);

  setUrlProgress({
    percent: mapProgress(50),
    message: 'Loading point cloud...',
    currentFile: pointCloudFile.name,
  });

  signal?.throwIfAborted();
  let source: ReconstructionSnapshot | null = null;
  if (shouldPageFile(pointCloudFile)) {
    // Empty binary camera/image tables are service inputs, not part of the user's dataset.
    const emptyTable = new Uint8Array(8);
    source = await new ReconstructionService({
      camerasFile: new File([emptyTable], 'cameras.bin'),
      imagesFile: new File([emptyTable], 'images.bin'),
      points3DFile: pointCloudFile,
    }, { signal }).load();
  }

  let installed = false;
  try {
    const reconstruction = source?.reconstruction
      ?? createPointCloudOnlyReconstruction(await parsePointCloudFile(pointCloudFile));
    signal?.throwIfAborted();
    await beforeCommit?.();
    signal?.throwIfAborted();

    clearSplatPsnr?.();
    setLoadedFiles({
      camerasFile: undefined,
      imagesFile: undefined,
      points3DFile: pointCloudFile,
      splatFile: undefined,
      splatFiles: [],
      splatFileSources: [],
      rigsFile: undefined,
      framesFile: undefined,
      imageFiles: new Map(),
      hasMasks: false,
    });
    setWasmReconstruction(source);
    installed = true;
    clearCaches({ preserveZip: true });

    setUrlProgress({
      percent: mapProgress(95),
      message: 'Finalizing point cloud...',
      currentFile: pointCloudFile.name,
    });
    setReconstruction(reconstruction);
    resetView();
    const count = reconstruction.globalStats.totalPoints.toLocaleString();
    addNotification('info', `Loaded ${count} points`, 5000);
    if (source) for (const warning of source.data.warnings) addNotification('warning', warning);
    log(`[PointCloud] Loaded ${count} points from ${pointCloudFile.name}`);
    return reconstruction;
  } finally {
    if (!installed) source?.dispose();
  }
}

export function createPointCloudOnlyReconstruction(
  points3D: Map<Point3DId, Point3D>
): Reconstruction {
  const reconstruction = createEmptyReconstruction();
  reconstruction.points3D = points3D;
  reconstruction.globalStats = {
    minError: 0,
    maxError: 0,
    avgError: 0,
    minTrackLength: 0,
    maxTrackLength: 0,
    avgTrackLength: 0,
    totalObservations: 0,
    totalPoints: points3D.size,
  };
  return reconstruction;
}
