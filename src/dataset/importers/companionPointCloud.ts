import { parsePointCloudPlyFile, parsePointCloudPlyHeader, PLY_HEADER_READ_LIMIT_BYTES } from '../../parsers/plyPointCloud';
import type { ExplicitCameraPointCloud } from '../../types/cameraDatasetManifest';
import { numpyPointCloud } from './numpyPointCloud';
import { validateCloudTransform, xyzRgbPly } from './pointCloudFile';
import { releaseUninstalledSceneFile } from '../../archive/sceneFiles';
import { shouldPageFile } from '../../paging/policy';
import { readCameraPlyFile, readCameraSourceFile } from './sourceAccess';
import { imageResourceUrl, leafPath, parentPath, resolveSourcePath } from './sourcePaths';
import { importError, MAX_CAMERA_METADATA_BYTES, type CameraDatasetSource, type ImportDiagnostic } from '../media/importerTypes';
import { yieldToMain } from './yieldToMain';

const pointCloudName = /^(?:points_gt|points3d|points|point_cloud|sparse_pc)\.ply$/i;

/** Associate only a declared cloud or a unique, scene-local point-cloud filename. */
export async function readCompanionPointCloud(source: CameraDatasetSource, metadataPath: string,
  metadata: Record<string, unknown>, diagnostics: ImportDiagnostic[], signal?: AbortSignal,
  explicit?: ExplicitCameraPointCloud,
): Promise<{ file: File; sourcePath: string; plyTransform?: readonly number[] } | undefined> {
  const root = parentPath(metadataPath);
  const declared = explicit?.url ?? metadata.ply_file_path;
  let path: string | undefined;
  if (declared !== undefined) {
    path = resolveSourcePath(root, declared, root, source.kind === 'url', source.kind === 'url' ? source.baseUrl : undefined);
    if (!new RegExp(`\\.${explicit?.format === 'npz' ? 'npz' : 'ply'}(?:[?#]|$)`, 'i').test(path)) return importError('INVALID_POINT_CLOUD', 'Point selection must identify the declared PLY or NPZ format.');
  } else {
    const paths = source.kind === 'local' ? [...source.files.keys()] : source.kind === 'archive' ? [...source.entries.keys()] : source.filePaths;
    const candidates = paths?.filter(candidate => parentPath(candidate) === root && pointCloudName.test(leafPath(candidate))) ?? [];
    if (candidates.length > 1) {
      diagnostics.push({ code: 'AMBIGUOUS_POINT_CLOUD', severity: 'warning', path: root,
        message: 'Multiple companion point clouds are present. Set ply_file_path in the camera metadata to select one.' });
      return;
    }
    path = candidates[0];
  }
  if (path === undefined) return;
  const matrix = explicit?.transform;
  if (matrix) validateCloudTransform(matrix);
  const original = explicit?.format === 'npz'
    ? await readCameraSourceFile(source, path, signal, MAX_CAMERA_METADATA_BYTES)
    : await readCameraPlyFile(source, path, signal);
  if (!original) return importError('SOURCE_ACCESS_FAILED', `Companion point cloud is missing: ${path}`);

  let retained = false;
  try {
    signal?.throwIfAborted();
    let file = explicit?.format === 'npz'
      ? await numpyPointCloud(new Uint8Array(await original.arrayBuffer()), explicit.array!, explicit.frame!, signal)
      : original;
    const prefix = await file.slice(0, PLY_HEADER_READ_LIMIT_BYTES).arrayBuffer();
    signal?.throwIfAborted();
    let cloud;
    try {
      cloud = parsePointCloudPlyHeader(prefix);
    } catch (error) {
      return importError('INVALID_POINT_CLOUD', `Invalid companion PLY ${path}: ${error instanceof Error ? error.message : String(error)}`);
    }
    const count = cloud.vertexElement.count;
    if (!/\.ply$/i.test(file.name) || !count || !Number.isSafeInteger(count)
      || cloud.header.elements.some(element => element.name === 'face' && element.count > 0)) {
      return importError('INVALID_POINT_CLOUD', `Companion geometry must be a nonempty XYZ point cloud, without mesh faces or Gaussian splat properties: ${path}`);
    }
    let plyTransform: readonly number[] | undefined;
    if (matrix) {
      // A paged conversion applies the similarity once while streaming XYZ into the worker's model.
      if (shouldPageFile(file)) plyTransform = matrix;
      else file = await transformSmallCloud(file, matrix, signal);
      diagnostics.push({ code: 'TRANSFORMED_POINT_CLOUD', severity: 'info', path,
        message: 'Applied the explicit cloud-to-camera-world similarity to XYZ only. Camera poses are unchanged.' });
    }
    signal?.throwIfAborted();
    const sourcePath = source.kind === 'url' ? imageResourceUrl(source.baseUrl, path) : path;
    retained = file === original;
    return { file, sourcePath, plyTransform };
  } finally {
    if (!retained && source.kind === 'url') await releaseUninstalledSceneFile(original);
  }
}

async function transformSmallCloud(file: File, matrix: readonly number[], signal?: AbortSignal): Promise<File> {
  const points = await parsePointCloudPlyFile(file);
  let steps = 0;
  for (const point of points.values()) {
    if (++steps % 1024 === 0) await yieldToMain();
    signal?.throwIfAborted();
    const xyz = point.xyz;
    point.xyz = [0, 1, 2].map(row => matrix[row * 4] * xyz[0] + matrix[row * 4 + 1] * xyz[1] + matrix[row * 4 + 2] * xyz[2] + matrix[row * 4 + 3]) as [number, number, number];
  }
  return xyzRgbPly(points.values(), points.size);
}
