import type { DatasetState } from './media/types';

export function isSameDatasetIdentity(bound: DatasetState, current: DatasetState): boolean {
  if (
    bound.sceneGeneration !== undefined
    && current.sceneGeneration !== undefined
    && bound.sceneGeneration !== current.sceneGeneration
  ) {
    return false;
  }
  if (
    bound.sourceType !== current.sourceType
    || bound.imageUrlBase !== current.imageUrlBase
    || bound.maskUrlBase !== current.maskUrlBase
    || bound.imageNameToUrl !== current.imageNameToUrl
  ) {
    return false;
  }
  // Replacing an already-attached SceneVfs is a new scene; on-demand null -> vfs attachment is same-scene.
  if (bound.sceneVfs != null && bound.sceneVfs !== current.sceneVfs) {
    return false;
  }
  // Switching splat tiles (splatFile/splatFiles/splatFileSources) wraps loadedFiles without replacing media.
  if (bound.loadedFiles !== current.loadedFiles) {
    if (!bound.loadedFiles || !current.loadedFiles) return false;
    if (
      bound.loadedFiles.imageFiles !== current.loadedFiles.imageFiles
      || bound.loadedFiles.cameraImport !== current.loadedFiles.cameraImport
      || bound.loadedFiles.nativeMedia !== current.loadedFiles.nativeMedia
      || bound.loadedFiles.videoFrames !== current.loadedFiles.videoFrames
    ) {
      return false;
    }
  }
  return true;
}
