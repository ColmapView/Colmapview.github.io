import type { ColmapManifest } from '../types/manifest';
import { clearAllCaches } from '../cache';
import { useNotificationStore } from '../store/stores/notificationStore';
import { isManifestUrl } from '../utils/urlUtils';
import { fetchDatasetResource } from '../utils/fetchDatasetResource';
import { huggingFaceDatasetInfoUrl } from '../utils/huggingFaceUrl';
import { parseGoogleDriveFileUrl } from '../features/googleDrive/googleDriveUrl';
import { resolveGoogleDriveArchive } from '../features/googleDrive/api';
import { assertGoogleDriveHostAllowed } from '../features/googleDrive/config';
import { checkHuggingFaceDatasetAccess } from '../features/huggingface/datasetAccess';
import { createRemoteHttpMount } from '../vfs';
import { openUnposedSceneWithMounts } from '../dataset/sceneMediaActions';
import { urlMediaScheduler } from '../utils/urlMediaScheduler';
import { isArchiveUrl } from '../dataset/loading/zipLoader';
import {
  createDefaultManifest,
  getArchiveUrlDetectedLogMessage,
  getDefaultUrlManifestLogMessage,
  getManifestLoadedLogMessage,
  getUrlNormalizationLogMessage,
  normalizeLoadUrl,
} from '../dataset/loading/urlLoaderPolicy';
import { fetchUrlManifest, withDiscoveredColmapPaths } from '../dataset/loading/urlLoaderManifestFetch';
import { loadZipUrlSource } from '../dataset/loading/urlLoaderZipSource';
import { loadManifestSource } from '../dataset/loading/urlLoaderManifestSource';
import { isSplatUrl, loadSplatUrlSource } from '../dataset/loading/urlLoaderSplatSource';
import { loadCameraUrlSource } from '../dataset/loading/urlLoaderCameraSource';
import { getDiscoveredPhotoOnlyFolder } from '../dataset/loading/urlLoaderColmapDiscovery';
import { settingsBesideOnce, type UrlLoadContext } from './urlLoaderSettingsFlow';

export async function dispatchUrlLoad(
  url: string,
  load: UrlLoadContext,
  logInfo: (...args: unknown[]) => void,
): Promise<boolean> {
  const driveFile = parseGoogleDriveFileUrl(url);
  if (driveFile) {
    assertGoogleDriveHostAllowed();
    load.setUrlProgress({ percent: 0, message: 'Checking Google Drive file...' });
    const source = await resolveGoogleDriveArchive(driveFile, { signal: load.signal });
    load.assertCurrent();
    return loadZipUrlSource(source.url, {
      ...load,
      log: logInfo,
      sourceUrl: driveFile.sourceUrl,
      archiveOptions: source.options,
      onSceneReplaced: () => {
        clearAllCaches();
        load.sceneReplaced = true;
      },
    });
  }

  const normalized = normalizeLoadUrl(url);
  const normalizedUrl = normalized.url;
  for (const step of normalized.steps) logInfo(getUrlNormalizationLogMessage(step));

  const hfInfoUrl = huggingFaceDatasetInfoUrl(normalizedUrl);
  if (hfInfoUrl) {
    load.setUrlProgress({ percent: 0, message: 'Checking Hugging Face dataset access...' });
    await checkHuggingFaceDatasetAccess(hfInfoUrl, load.fetchImpl, load.signal);
    load.assertCurrent();
  }

  if (isSplatUrl(normalizedUrl)) {
    load.setUrlProgress({ percent: 0, message: 'Loading 3D file...' });
    const settings = settingsBesideOnce(normalizedUrl, load);
    settings.start();
    const loaded = await loadSplatUrlSource(normalizedUrl, {
      ...load,
      log: logInfo,
      beforeSceneCommit: settings.beforeSceneCommit,
    });
    if (loaded) await settings.settle();
    return loaded;
  }

  if (isArchiveUrl(normalizedUrl)) {
    load.setUrlProgress({ percent: 0, message: 'Loading archive...' });
    logInfo(getArchiveUrlDetectedLogMessage(normalizedUrl));
    const settings = settingsBesideOnce(normalizedUrl, load);
    const loaded = await loadZipUrlSource(normalizedUrl, {
      ...load,
      log: logInfo,
      onSceneReplaced: () => {
        clearAllCaches();
        load.sceneReplaced = true;
      },
      processFiles: (files, range, options) => {
        const processing = load.processFiles(files, range, options);
        if (!load.hasEmbeddedViewerSettings) settings.start();
        return processing;
      },
      beforeSceneCommit: async () => {
        if (!load.hasEmbeddedViewerSettings) await settings.beforeSceneCommit();
      },
    });
    if (loaded && !load.hasEmbeddedViewerSettings) await settings.settle();
    return loaded;
  }

  if (/\/(?:bundle\.out|poses_bounds\.npy|cameras(?:_sphere|_normalized)?\.npz)$/i.test(new URL(normalizedUrl).pathname)) {
    const settings = settingsBesideOnce(normalizedUrl, load);
    settings.start();
    return loadCameraUrlSource(normalizedUrl, { ...load, beforeSceneCommit: settings.beforeSceneCommit });
  }

  let manifest: ColmapManifest;
  if (isManifestUrl(normalizedUrl)) {
    const document = await fetchUrlManifest(normalizedUrl, load, true);
    if ('kind' in document && document.kind === 'camera-dataset') {
      const metadataUrl = document.manifest?.metadataUrl ?? normalizedUrl;
      const settings = settingsBesideOnce(metadataUrl, load);
      settings.start();
      return loadCameraUrlSource(
        metadataUrl,
        { ...load, beforeSceneCommit: settings.beforeSceneCommit },
        document.metadataFile,
        document.manifest,
        normalizedUrl,
      );
    }
    manifest = document as ColmapManifest;
    logInfo(getManifestLoadedLogMessage(manifest));
  } else {
    load.setUrlProgress({ percent: 1, message: 'Discovering dataset files...' });
    manifest = await withDiscoveredColmapPaths(createDefaultManifest(normalizedUrl), {
      fetchImpl: load.fetchImpl,
      log: logInfo,
      onLargeDatasetWarning: (message) => {
        load.assertCurrent();
        useNotificationStore.getState().addNotification('warning', message, 8000);
      },
    });
    logInfo(getDefaultUrlManifestLogMessage(normalizedUrl));
  }
  load.assertCurrent();

  const photoOnly = getDiscoveredPhotoOnlyFolder(manifest);
  if (photoOnly) {
    let sourceName: string | null = null;
    try {
      const segments = new URL(normalizedUrl).pathname.split('/').filter(Boolean);
      const last = segments.at(-1);
      sourceName = last ? decodeURIComponent(last) : null;
    } catch {
      sourceName = null;
    }
    const remoteMount = createRemoteHttpMount({
      baseUrl: photoOnly.baseUrl,
      filePaths: photoOnly.filePaths,
      scheduler: urlMediaScheduler,
      fetchImpl: (input, init) => fetchDatasetResource(
        typeof input === 'string' ? input : input instanceof URL ? input.href : input.url,
        undefined,
        init,
      ),
    });
    await openUnposedSceneWithMounts({
      provenance: { kind: photoOnly.kind, sourceUrl: normalizedUrl, sourceName },
      initialMounts: [{ mount: remoteMount }],
      sourceType: 'url',
      sourceUrl: normalizedUrl,
      sourceName,
      signal: load.signal,
      onBeforeInstall: () => {
        load.assertCurrent();
        clearAllCaches();
        load.sceneReplaced = true;
      },
    });
    load.assertCurrent();
    return true;
  }

  const loaded = await loadManifestSource(manifest, { type: 'url', sourceUrl: normalizedUrl }, {
    ...load,
    log: logInfo,
    onRemoteSplatCatalog: (candidates) => {
      load.onRemoteSplatCatalog(candidates, manifest.baseUrl);
    },
  });
  load.assertCurrent();
  return loaded;
}
