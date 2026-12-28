import type { CameraDatasetImportContext } from '../../types/cameraDatasetImport';
import { getPreparedCameraContext, prepareLocalCameraDataset } from '../importers/prepareCameraDataset';
import { chooseMixedCameraScene, isPathInCameraScene } from '../importers/sceneDiscovery';
import { CAMERA_POINT_CLOUD_PATH } from '../media/importerTypes';

export async function discoverAndPrepareCameraImport(
  files: Map<string, File>,
  signal: AbortSignal,
): Promise<{
  files: Map<string, File>;
  cameraImport: CameraDatasetImportContext | undefined;
  companion: File | undefined;
}> {
  let nextFiles = files;
  const selected = getPreparedCameraContext(nextFiles)
    ? null
    : await chooseMixedCameraScene([...nextFiles.keys()], signal);
  if (selected && !selected.metadataPath) {
    nextFiles = new Map([...nextFiles].filter(([path]) => isPathInCameraScene(path, selected)));
  }
  const prepared = await prepareLocalCameraDataset(nextFiles, { signal, metadataPath: selected?.metadataPath });
  if (prepared) nextFiles = prepared.files;
  const cameraImport = getPreparedCameraContext(nextFiles);
  const companion = cameraImport?.pointCloud ? nextFiles.get(CAMERA_POINT_CLOUD_PATH) : undefined;
  return { files: nextFiles, cameraImport, companion };
}

export function emitCameraAndNativeMediaNotifications(params: {
  cameraImport: CameraDatasetImportContext | undefined;
  nativeMedia: CameraDatasetImportContext | undefined;
  hasMasks: boolean;
  addNotification: (type: 'info' | 'warning', message: string, duration?: number) => void;
}): void {
  const { cameraImport, nativeMedia, hasMasks, addNotification } = params;
  if (cameraImport) {
    const omitted = cameraImport.metadataFrameCount - cameraImport.bindings.size;
    const skippedSettings = cameraImport.diagnostics.some((d) => d.code === 'UNAVAILABLE_SETTINGS');
    addNotification(
      omitted || skippedSettings ? 'warning' : 'info',
      `Imported ${cameraImport.bindings.size} posed photos (${cameraImport.selection.schema})${omitted ? `; ${omitted} missing or unregistered views omitted` : ''}${skippedSettings ? '; optional view settings skipped' : ''}.`,
      7000,
    );
    for (const diagnostic of cameraImport.diagnostics) {
      if (diagnostic.code === 'AMBIGUOUS_POINT_CLOUD') addNotification('warning', diagnostic.message, 7000);
    }
  }
  if (nativeMedia?.diagnostics.length) {
    const ambiguousPhotos = nativeMedia.diagnostics.filter((item) => item.code.startsWith('AMBIGUOUS') && item.code !== 'AMBIGUOUS_MASK_PATH').length;
    const ambiguousMasks = nativeMedia.diagnostics.filter((item) => item.code === 'AMBIGUOUS_MASK_PATH').length;
    if (ambiguousPhotos) addNotification('warning', `${ambiguousPhotos} ambiguous photo paths were left unbound. Provide an image_mapping.csv to identify the original photos.`, 7000);
    if (ambiguousMasks) addNotification('warning', `${ambiguousMasks} ambiguous mask paths were left unbound.`, 7000);
    const missing = nativeMedia.diagnostics.filter((item) => item.code === 'MISSING_IMAGE').length;
    if (missing) {
      const maskHint = hasMasks ? ' Masks are matched; choose Show: Mask in the gallery to view them.' : '';
      addNotification('warning', `Loaded camera geometry; ${nativeMedia.bindings.size}/${nativeMedia.metadataFrameCount} photos matched.${maskHint} Supply the missing images or an image_mapping.csv to enable all photo previews and photo export.`, 9000);
    }
  }
}
