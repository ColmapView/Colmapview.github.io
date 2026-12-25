import { useReconstructionStore, useTransformStore, useCameraStore, useDeletionStore, useExportStore } from '../../store';
import { isReconstructionSnapshot } from '../../reconstruction/reconstructionService';
import { collectShareConfig } from '../shareState';
import { getPublicationViewerBaseUrl } from './publicationLinks';
import { getPublicationSplatSource } from '../../store/reconstructionStore';
import type { LoadedFiles } from '../../types/colmap';
import { getZipImageGeneration } from '../../dataset/zipImageFiles';
import { HfError } from '../huggingface/http';
import type { PublicationInput } from './preparePublication';

const identities = new WeakMap<object, number>();
let nextIdentity = 0;
export function getPublicationSourceKey(state = useReconstructionStore.getState()): string {
  if (!state.reconstruction) return '';
  const identity = isReconstructionSnapshot(state.wasmReconstruction) ? state.wasmReconstruction.service
    : state.loadedFiles?.camerasFile ?? state.reconstruction;
  if (!identities.has(identity)) identities.set(identity, ++nextIdentity);
  const vfsId = state.sceneVfs
    ? (identities.has(state.sceneVfs) ? identities.get(state.sceneVfs) : (identities.set(state.sceneVfs, ++nextIdentity), identities.get(state.sceneVfs)))
    : 0;
  return `${identities.get(identity)}:${state.sourceType}:${state.sourceUrl ?? ''}:${state.sourceType === 'zip' ? getZipImageGeneration() : ''}:${vfsId}`;
}

export function capturePublicationInput(): PublicationInput {
  const state = useReconstructionStore.getState();
  const transform = useTransformStore.getState();
  if (!state.reconstruction || (!state.reconstruction.cameras.size && !state.loadedFiles?.camerasFile)) throw new HfError('Load a COLMAP reconstruction before publishing. Splat-only publication is not supported yet.');
  if (useDeletionStore.getState().pendingDeletions.size) throw new HfError('Apply or clear pending deletions before publishing.');
  return {
    sourceKey: getPublicationSourceKey(), modelRevision: state.reconstructionEditRevision,
    reconstruction: state.reconstruction, source: state.wasmReconstruction,
    dataset: { sourceType: state.sourceType, loadedFiles: state.loadedFiles, imageUrlBase: state.imageUrlBase,
      maskUrlBase: state.maskUrlBase, imageNameToUrl: state.imageNameToUrl,
      sceneVfs: state.sceneVfs, mediaLayer: state.mediaLayer },
    transform: { ...transform.transform }, splatTransform: { ...transform.splatTransform },
    config: collectShareConfig(), viewState: structuredClone(useCameraStore.getState().currentViewState),
    activeSplatId: getPublicationSplatSource(state.loadedFiles)?.id ?? null, appVersion: __APP_VERSION__,
    viewerBaseUrl: getPublicationViewerBaseUrl(window.location),
  };
}

export function assertPublicationInputCurrent(input: PublicationInput): void {
  const current = useReconstructionStore.getState();
  if (getPublicationSourceKey() !== input.sourceKey || current.reconstruction !== input.reconstruction
    || current.reconstructionEditRevision !== input.modelRevision || useDeletionStore.getState().pendingDeletions.size) {
    throw new HfError('The reconstruction changed while preparing. Publish again.');
  }
}

/**
 * The splat uploads package: a remote splat by its source id (its URL fixes the bytes),
 * any other splat by its id and file object, so a replacement dropped under the same name differs.
 */
function activeSplatIdentity(loadedFiles: LoadedFiles | null): string {
  const source = getPublicationSplatSource(loadedFiles);
  if (!source) return '';
  const { id, file, url } = source;
  if (url || !file) return id;
  if (!identities.has(file)) identities.set(file, ++nextIdentity);
  return `${id}#${identities.get(file)}`;
}

/**
 * The dataset state a Hub link belongs to: the publication source plus the active splat, which uploads
 * package. Choosing or replacing the splat keeps the upload job, but a Hub link made before no longer matches.
 */
export function getHubSourceKey(state = useReconstructionStore.getState()): string {
  const key = getPublicationSourceKey(state);
  return key && `${key}|splat:${activeSplatIdentity(state.loadedFiles)}`;
}

/** What a Hub link records as its dataset state. */
export function getHubSource(state = useReconstructionStore.getState()): { key: string; revision: number } {
  return { key: getHubSourceKey(state), revision: state.reconstructionEditRevision };
}

/** The view capture the Hub uses when an upload has no preview. */
export function captureCurrentView(): Promise<Blob | null> {
  return useExportStore.getState().getScreenshotBlob?.() ?? Promise.resolve(null);
}
