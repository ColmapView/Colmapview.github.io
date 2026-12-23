import type { Reconstruction, SplatFileSource } from '../../types/colmap';
import type { ReconstructionSource } from '../../wasm/reconstructionService';
import type { Sim3dEuler } from '../../types/sim3d';
import type { CameraViewState } from '../../store/types';
import type { ShareConfig } from '../../utils/shareDataCodec';
import type { DatasetState } from '../../dataset/types';
import { DatasetManager } from '../../dataset/DatasetManager';
import { hasVfsMediaEntry } from '../../dataset/vfsMediaAdapter';
import { prepareVideoFrameExport } from '../../dataset/video/videoFrameFile';
import { prepareReconstructionFiles } from '../../parsers/prepareReconstructionFiles';
import { discardExportFiles } from '../../parsers/exportStorage';
import { retainSceneFile } from '../../utils/sceneFiles';
import { composeSim3d, createIdentityEuler, createSim3dFromEuler, sim3dToEuler } from '../../utils/sim3dTransforms';
import { parsePublishedViewerState, sanitizeShareConfig } from '../../utils/publishedViewerState';
import { getZipImageGeneration } from '../../utils/zipImageFiles';
import { findZipEntry, getActiveZipImageIndex } from '../../utils/zipArchiveState';
import { buildImageUrl, buildMaskUrlCandidates, getMaskPathVariants } from '../../utils/imageFileLookupPolicy';
import { HfError } from '../huggingface/http';
import { parseHfAssetUrl, pinHfAssetUrl, publicationPath } from './publicationPaths';
import { MAX_BUFFERED_PUBLICATION_FILE_BYTES, type PreparedPublication, type PublishAsset, type PublicationImageFormat } from './types';
import { downloadRemoteFile } from './downloadRemoteFile';
import { DATASET_VIEWER_SETTINGS_FILE, serializeDatasetViewerSettings } from '../../utils/datasetViewerSettings';
import { PUBLICATION_PREVIEW_PATH, MAX_PREVIEW_INPUT_BYTES } from './publicationPreview';
import { PUBLICATION_MODEL_DIRECTORY, stagedPublicationAsset } from './publicationAssets';
import { publicationJpegNames } from './publicationImageNames';

export interface PublicationInput {
  sourceKey: string; modelRevision: number; reconstruction: Reconstruction; source: ReconstructionSource | null;
  dataset: DatasetState; transform: Sim3dEuler; splatTransform: Sim3dEuler;
  config: ShareConfig; viewState: CameraViewState | null; activeSplatId: string | null;
  appVersion: string; viewerBaseUrl: string;
  preview?: Blob;
  /** Drive packages the active scene; Hub publications keep all splat sources by default. */
  splats?: 'all' | 'active';
  imageFormat?: PublicationImageFormat;
}
interface PrepareDeps {
  resolveRevision: (repoId: string, revision: string, signal: AbortSignal) => Promise<string>;
  /** Files under a folder at a pinned revision; empty when the folder is missing. */
  listFiles: (repoId: string, revision: string, path: string, signal: AbortSignal) => Promise<Array<{ path: string; size: number }>>;
  assertCurrent: () => void;
  progress: (message: string) => void;
  pinAssetUrl?: (url: string) => Promise<string>;
  /** A mask already read while probing, or the listed file to download with the images. */
  readRemoteMask?: (base: string, name: string, signal: AbortSignal) => Promise<{ blob: Blob } | { url: string; size: number } | null>;
  /** Bound a remote splat while downloading, before it becomes a complete Blob. */
  maxAssetBytes?: number;
  /** The exact size of a remote image or splat at its pinned revision, or null where the host lists none. */
  remoteSize?: (url: string, signal: AbortSignal) => Promise<number | null>;
}

interface CapturedSplat extends SplatFileSource { release?: () => Promise<void> }

/** Switching tiles leaves the reconstruction current, but can unload the exact File we captured. */
function publicationSplats({ dataset, splats, activeSplatId }: PublicationInput): CapturedSplat[] {
  const loaded = dataset.loadedFiles;
  const sources = loaded?.splatFileSources?.length ? loaded.splatFileSources
    : (loaded?.splatFiles ?? (loaded?.splatFile ? [loaded.splatFile] : [])).map(file => ({ id: file.name, path: file.name, file }));
  const selected: CapturedSplat[] = [];
  for (const source of sources) {
    if (splats === 'active' && source.id !== activeSplatId) continue;
    selected.push({ ...source, release: source.file?.size ? retainSceneFile(source.file) : undefined });
  }
  return selected;
}

export function checkAssetSize(size: number, path: string, kind: PublishAsset['kind']): void {
  if (!Number.isSafeInteger(size) || size < 0) throw new HfError(`The file ${path} has an invalid size.`, undefined, true);
  // Model files, archives and splats can be disk-backed and are consumed as Blobs.
  if (kind !== 'splat' && kind !== 'colmap' && kind !== 'archive' && size > MAX_BUFFERED_PUBLICATION_FILE_BYTES) {
    throw new HfError(`The file ${path} exceeds the 128 MiB publication limit for non-splat files.`, undefined, true);
  }
}

export async function preparePublication(input: PublicationInput, signal: AbortSignal, deps: PrepareDeps): Promise<PreparedPublication> {
  signal.throwIfAborted();
  deps.assertCurrent();
  const splats = publicationSplats(input);
  let exported: Record<string, Blob> | undefined;
  try {
    deps.progress('Exporting current COLMAP reconstruction…');
    const imageNames = input.imageFormat === 'jpeg' ? publicationJpegNames(input.reconstruction.images) : undefined;
    const outputNames = imageNames ? new Map([...input.reconstruction.images].map(([id, image]) => [image.name, imageNames.get(id)!])) : undefined;
    exported = await prepareReconstructionFiles(input.reconstruction, input.source, input.transform, signal, imageNames);
    return await prepareAssets(input, signal, deps, splats, exported, outputNames);
  } catch (error) {
    if (exported) await discardExportFiles(exported);
    for (const source of splats) if (source.release) await source.release();
    throw error;
  }
}

async function prepareAssets(input: PublicationInput, signal: AbortSignal, deps: PrepareDeps,
  splats: CapturedSplat[], exported: Record<string, Blob>, outputNames?: Map<string, string>): Promise<PreparedPublication> {
  const check = () => { signal.throwIfAborted(); deps.assertCurrent(); };
  check();
  if (!['cameras.bin', 'images.bin', 'points3D.bin'].every(name => exported[name])) throw new HfError('The reconstruction export is incomplete.');
  const assets: PublishAsset[] = [];
  const paths = new Set<string>();
  const add = (asset: PublishAsset) => {
    asset.path = publicationPath(asset.path);
    const collisionKey = asset.path.normalize('NFC');
    if (paths.has(collisionKey)) throw new HfError(`Two selected files use the path ${asset.path}.`, undefined, true);
    if (asset.size !== null) checkAssetSize(asset.size, asset.path, asset.kind);
    paths.add(collisionKey); assets.push(asset);
  };
  const fixed = (path: string, content: Blob, kind: PublishAsset['kind']): PublishAsset =>
    ({ path, kind, size: content.size, open: async targetSignal => { targetSignal.throwIfAborted(); return content; } });
  for (const [name, content] of Object.entries(exported)) {
    add(stagedPublicationAsset(`${PUBLICATION_MODEL_DIRECTORY}/${name}`, 'colmap', content));
  }
  if (input.preview) {
    if (input.preview.type !== 'image/png' || !input.preview.size || input.preview.size > MAX_PREVIEW_INPUT_BYTES) {
      throw new HfError('Choose a valid preview image before publishing.');
    }
    add(fixed(PUBLICATION_PREVIEW_PATH, input.preview, 'preview'));
  }

  const captured: DatasetState = { ...input.dataset, imageNameToUrl: input.dataset.imageNameToUrl ? { ...input.dataset.imageNameToUrl } : null,
    loadedFiles: input.dataset.loadedFiles ? { ...input.dataset.loadedFiles, imageFiles: new Map(input.dataset.loadedFiles.imageFiles) } : null };
  const manager = new DatasetManager(() => captured);
  const zipGeneration = getZipImageGeneration();
  const revisions = new Map<string, Promise<string>>();
  const resolveSha = (repoId: string, revision: string) => {
    const key = `${repoId}/${revision}`;
    if (!revisions.has(key)) revisions.set(key, deps.resolveRevision(repoId, revision, signal));
    return revisions.get(key)!;
  };
  const pin = async (value: string) => deps.pinAssetUrl ? deps.pinAssetUrl(value) : pinHfAssetUrl(value, resolveSha);
  // One listing of the remote mask folder replaces a request per image; sizes also batch exactly.
  let remoteMasks: Promise<Map<string, number>> | undefined;
  const listRemoteMasks = (base: string) => remoteMasks ??= (async () => {
    const folder = parseHfAssetUrl(base);
    const files = await deps.listFiles(folder.repoId, await resolveSha(folder.repoId, folder.revision), folder.path, signal);
    const prefix = folder.path ? `${folder.path}/` : '';
    return new Map(files.filter(file => file.path.startsWith(prefix)).map(file => [file.path.slice(prefix.length), file.size]));
  })();
  const remote = async (url: string, path: string, kind: PublishAsset['kind']): Promise<PublishAsset> => {
    const pinned = await pin(url);
    const limit = Math.min(deps.maxAssetBytes ?? Infinity, kind === 'splat' ? Infinity : MAX_BUFFERED_PUBLICATION_FILE_BYTES);
    return stagedPublicationAsset(path, kind, targetSignal => downloadRemoteFile(pinned, path, targetSignal, limit));
  };
  const isRemote = captured.sourceType === 'url' || captured.sourceType === 'manifest';
  let videoFrameCount = 0;
  const media = async (name: string, mask: boolean): Promise<PublishAsset | null> => {
    // Masks go where buildMaskUrlCandidates looks: masks/<name without a leading images/>.png.
    const outputName = publicationPath(outputNames?.get(name) ?? name);
    const path = mask ? `masks/${outputName.replace(/^images\//i, '')}.png` : `images/${outputName}`;
    // VFS-backed scenes (WebSfM, image-only archives, remote photo folders, auto-merged masks)
    // must resolve through DatasetManager / vfsMediaAdapter rather than legacy imageFiles/zipIndex/URL maps.
    if (captured.sceneVfs && captured.mediaLayer && hasVfsMediaEntry(captured, name)) {
      const hasVfsMask = Boolean(
        [...captured.mediaLayer.entries.values()].some(
          entry =>
            (entry.effectiveName === name || entry.registeredName === name || entry.path === name) &&
            entry.mask,
        ),
      );
      if (!mask || hasVfsMask) {
        let failed = false;
        const readVfs = async (targetSignal: AbortSignal) => {
          failed = false;
          targetSignal.throwIfAborted();
          const options = { signal: targetSignal, onError: () => { failed = true; } };
          const value = await (mask ? manager.getMask(name, options) : manager.getOriginalImage(name, options));
          targetSignal.throwIfAborted();
          if (!value || failed) {
            throw new HfError(`Could not retrieve selected file ${path}.`);
          }
          checkAssetSize(value.size, path, mask ? 'mask' : 'image');
          return value;
        };
        if (isRemote || captured.sourceType === 'zip') {
          const entry = [...captured.mediaLayer.entries.values()].find(
            item => item.effectiveName === name || item.registeredName === name || item.path === name,
          );
          const statPath = mask ? entry?.mask?.kind === 'file' ? entry.mask.path : undefined : (entry?.effectivePath ?? entry?.path);
          const stat = statPath ? await captured.sceneVfs.stat(statPath, signal).catch(() => null) : null;
          if (stat && stat.size > 0) checkAssetSize(stat.size, path, mask ? 'mask' : 'image');
          return { path, kind: mask ? 'mask' : 'image', size: stat && stat.size > 0 ? stat.size : null, open: readVfs };
        }
        const value = await (mask
          ? manager.getMask(name, { signal, onError: () => { failed = true; } })
          : manager.getOriginalImage(name, { signal, onError: () => { failed = true; } }));
        if (failed) throw new HfError(`Could not retrieve selected file ${path}.`);
        if (!value && !mask) throw new HfError(`Original image ${name} is unavailable. Load its original file before publishing.`, undefined, true);
        if (value) {
          checkAssetSize(value.size, path, mask ? 'mask' : 'image');
          return fixed(path, value, mask ? 'mask' : 'image');
        }
        if (mask) return null;
      }
    }
    if (isRemote && mask) {
      if (!captured.maskUrlBase) return null;
      if (deps.readRemoteMask) {
        const found = await deps.readRemoteMask(captured.maskUrlBase, name, signal);
        check();
        if (!found) return null;
        if ('blob' in found) return stagedPublicationAsset(path, 'mask', found.blob);
        const asset = await remote(found.url, path, 'mask');
        asset.size = found.size;
        return asset;
      }
      const base = captured.maskUrlBase.replace(/\/?$/, '/');
      const available = await listRemoteMasks(base);
      // Accept each name the viewer tries, in its order.
      for (const candidate of buildMaskUrlCandidates(base, name)) {
        const size = available.get(candidate.url.slice(base.length).split('/').map(decodeURIComponent).join('/'));
        if (size === undefined) continue;
        const asset = await remote(candidate.url, path, 'mask');
        asset.size = size;
        return asset;
      }
      return null;
    }
    if (!mask && captured.loadedFiles?.videoFrames?.has(name)) {
      videoFrameCount++;
      return { path, kind: 'image', size: null, open: async targetSignal => {
        targetSignal.throwIfAborted(); deps.assertCurrent();
        const value = await manager.getOriginalImage(name, { signal: targetSignal, priority: 'selected', maxBytes: MAX_BUFFERED_PUBLICATION_FILE_BYTES });
        targetSignal.throwIfAborted(); deps.assertCurrent();
        if (!value) throw new HfError(`Could not retrieve selected video frame ${name}.`);
        const output = input.imageFormat === 'jpeg' ? value : await prepareVideoFrameExport(value, outputName, targetSignal);
        checkAssetSize(output.size, path, 'image');
        return output;
      } };
    }
    if (isRemote) {
      const url = captured.imageNameToUrl?.[name] || (captured.imageUrlBase ? buildImageUrl(captured.imageUrlBase, name).url : null);
      if (!url) throw new HfError(`Original image ${name} is unavailable. Load its original file before publishing.`, undefined, true);
      const asset = await remote(url, path, 'image');
      // A listed size lets the Drive ZIP limit refuse an oversized dataset before any image downloads.
      asset.size = await deps.remoteSize?.(url, signal) ?? null;
      return asset;
    }
    let failed = false;
    const read = async (targetSignal: AbortSignal) => {
      failed = false;
      targetSignal.throwIfAborted();
      if (captured.sourceType === 'zip' && getZipImageGeneration() !== zipGeneration) throw new HfError('The source archive changed. Publish again.');
      const options = { signal: targetSignal, onError: () => { failed = true; } };
      const value = await (mask ? manager.getMask(name, options) : manager.getOriginalImage(name, options));
      targetSignal.throwIfAborted();
      if (!value || failed) throw new HfError(`Could not retrieve selected file ${path}.`);
      checkAssetSize(value.size, path, mask ? 'mask' : 'image');
      return value;
    };
    if (captured.sourceType === 'zip') {
      const index = getActiveZipImageIndex();
      if (!index || getZipImageGeneration() !== zipGeneration) throw new HfError('The source archive changed. Publish again.');
      const entry = (mask ? getMaskPathVariants(name) : [name]).map(variant => findZipEntry(variant, index)).find(Boolean);
      if (!entry) {
        if (mask) return null;
        throw new HfError(`Original image ${name} is missing from the archive.`, undefined, true);
      }
      checkAssetSize(entry.size, path, mask ? 'mask' : 'image');
      // Archive entries are extracted when uploaded, not while preparing.
      return { path, kind: mask ? 'mask' : 'image', size: entry.size, open: read };
    }
    const value = mask ? await manager.getMask(name, { signal, onError: () => { failed = true; } })
      : await manager.getOriginalImage(name, { signal, onError: () => { failed = true; } });
    if (failed) throw new HfError(`Could not retrieve selected file ${path}.`);
    // The captured files never gain the original, so a retry would fail the same way.
    if (!value && !mask) throw new HfError(`Original image ${name} is unavailable. Load its original file before publishing.`, undefined, true);
    if (!value) return null;
    return fixed(path, value, mask ? 'mask' : 'image');
  };

  const imageNameToPath: Record<string, string> = Object.create(null);
  for (const name of new Set([...input.reconstruction.images.values()].map(image => image.name))) {
    check();
    deps.progress(`Checking assets: ${name}`);
    const image = await media(name, false);
    if (!image) throw new HfError(`Original image ${name} is missing.`);
    add(image);
    imageNameToPath[outputNames?.get(name) ?? name] = image.path;
    const mask = await media(name, true);
    if (mask) add(mask);
  }
  const splatPaths: string[] = [];
  let activeSourceId: string | undefined;
  for (const source of splats) {
    const path = `splats/${publicationPath(source.path)}`;
    if (source.file?.size) {
      const asset = fixed(path, source.file, 'splat');
      if (source.release) asset.release = source.release;
      add(asset);
    } else if (source.url) {
      const asset = await remote(source.url, path, 'splat');
      asset.size = await deps.remoteSize?.(source.url, signal) ?? null;
      // The catalogued size was read at load (0 when unknown); the source may have changed since, so it only plans.
      if (asset.size === null && source.size !== undefined && source.size > 0) asset.estimatedSize = source.size;
      add(asset);
    }
    else throw new HfError(`Original splat ${source.path} is unavailable. Load its original file before publishing.`, undefined, true);
    splatPaths.push(path);
    if (source.id === input.activeSplatId) activeSourceId = path;
  }
  const config: ShareConfig = sanitizeShareConfig(structuredClone(input.config));
  config.transform = createIdentityEuler();
  // With no splat showing, COLMAP only is saved just when the publisher chose None; else the first splat.
  const chosenSourceId = input.activeSplatId !== null ? activeSourceId ?? splatPaths[0] ?? ''
    : input.config.splat?.activeSourceId === '' ? '' : splatPaths[0];
  config.splat = { transform: sim3dToEuler(composeSim3d(createSim3dFromEuler(input.transform), createSim3dFromEuler(input.splatTransform))),
    ...(chosenSourceId === undefined ? {} : { activeSourceId: chosenSourceId }) };
  if (config.camera?.selectedImageId !== undefined && !input.reconstruction.images.has(config.camera.selectedImageId as number)) delete config.camera.selectedImageId;
  if (!splatPaths.length && config.pointCloud && ['splats', 'splatPoints', 'splatRainbowPoints'].includes(String(config.pointCloud.colorMode))) {
    config.pointCloud.colorMode = 'rgb';
    config.pointCloud.showPointCloud = true;
  }
  const viewerState = parsePublishedViewerState({ version: 1, viewerVersion: input.appVersion, viewState: input.viewState, config });
  add(fixed(DATASET_VIEWER_SETTINGS_FILE, new Blob([serializeDatasetViewerSettings(viewerState)], { type: 'application/yaml' }), 'viewer-state'));
  check();
  if (assets.length >= 100_000) throw new HfError('This dataset has too many files for browser publication.', undefined, true);
  const folders = new Map<string, Set<string>>();
  for (const path of paths) {
    const parts = path.split('/');
    for (let i = 1; i <= parts.length; i++) {
      const parent = parts.slice(0, i - 1).join('/');
      const key = parts.slice(0, i).join('/');
      if (i < parts.length && paths.has(key)) throw new HfError('An output file conflicts with a directory.', undefined, true);
      const entries = folders.get(parent) ?? new Set<string>();
      entries.add(parts[i - 1]); folders.set(parent, entries);
    }
  }
  if ([...folders.values()].some(entries => entries.size >= 10_000)) throw new HfError('A dataset folder has too many files for publication.', undefined, true);
  return { operationId: crypto.randomUUID(), sourceKey: input.sourceKey, modelRevision: input.modelRevision,
    assets, viewerState, imageNameToPath, splatPaths, viewerBaseUrl: input.viewerBaseUrl,
    ...(videoFrameCount > 0 && { videoFrameCount }),
    ...(input.imageFormat === 'jpeg' ? { imageFormat: input.imageFormat } : {}),
    ...(input.preview ? { previewPath: PUBLICATION_PREVIEW_PATH } : {}),
    counts: { cameras: input.reconstruction.cameras.size, images: input.reconstruction.images.size,
      points: input.reconstruction.globalStats?.totalPoints ?? input.reconstruction.points3D?.size ?? 0 } };
}
