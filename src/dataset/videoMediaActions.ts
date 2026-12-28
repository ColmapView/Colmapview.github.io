import { autoMergeMasksIntoCurrentScene } from './maskMediaActions';
import {
  appendDroppedFilesToCurrentScene,
  classifyLocalMediaPayload,
  isRawVideoFileName,
} from './unposedSceneActions';
import {
  buildFallbackMediaLayer,
  ensureActiveSceneVfs,
  nextDroppedMountId,
  normalizeSlashes,
} from './vfsMountActions';
import { requestVideoExtraction } from './video/videoExtractRequest';
import type { RawVideoExtractProgress, VideoSamplingPlan } from './video/rawVideoExtract';
import { clearAllCaches } from '../cache';
import { useReconstructionStore } from '../store/stores/reconstructionStore';
import type { MediaEntry, PendingVideoEntry } from '../store/core/sceneLayers';
import { useNotificationStore } from '../store/core/notificationStore';
import { useUIStore } from '../store/stores/uiStore';
import { stripVideoExtension } from '../utils/imageFileLookupPolicy';
import {
  VFS_ROOT,
  assertVfsPath,
  createDroppedFilesMount,
  normalizeVfsPath,
  openSceneVfs,
  type SceneVfs,
  type VfsPath,
} from '../vfs';

function createVideoId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `video-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
}

/** Queue extra raw videos onto the current scene VFS as pending videos so none are dropped. */
export async function queuePendingVideosInCurrentScene(
  videos: readonly File[],
  signal?: AbortSignal,
): Promise<number> {
  if (videos.length === 0) return 0;
  const { vfs, mediaLayer: existingLayer, createdVfs } = await ensureActiveSceneVfs(signal);
  const fileMap = new Map<string, File>();
  const addedEntries: PendingVideoEntry[] = [];
  const usedPaths = new Set<string>(existingLayer.pendingVideos.map(v => v.path));
  for (const video of videos) {
    const baseKey = normalizeSlashes(video.webkitRelativePath || video.name);
    let key = baseKey;
    let suffix = 2;
    while (fileMap.has(key) || usedPaths.has(key)) {
      const dot = baseKey.lastIndexOf('.');
      key = dot > 0
        ? `${baseKey.slice(0, dot)}_${suffix}${baseKey.slice(dot)}`
        : `${baseKey}_${suffix}`;
      suffix += 1;
    }
    const vfsPath = normalizeVfsPath(key);
    if (!vfsPath || vfsPath === VFS_ROOT) continue;
    fileMap.set(vfsPath, video);
    usedPaths.add(vfsPath);
    addedEntries.push({ path: vfsPath, name: video.name });
  }
  if (fileMap.size === 0) {
    if (createdVfs) await vfs.dispose().catch(() => {});
    return 0;
  }
  const mount = createDroppedFilesMount(fileMap, { id: nextDroppedMountId('added-videos') });
  vfs.mountLayer(mount, VFS_ROOT);
  const store = useReconstructionStore.getState();
  store.attachVfsAndMedia(createdVfs ? vfs : store.sceneVfs, {
    ...existingLayer,
    pendingVideos: [...existingLayer.pendingVideos, ...addedEntries],
  });
  return addedEntries.length;
}

/** Remove a pending video chip from the current MediaLayer. */
export function dismissPendingVideoFromCurrentScene(pendingPath: VfsPath): void {
  const store = useReconstructionStore.getState();
  const layer = store.mediaLayer;
  if (!layer) return;
  const nextPending = layer.pendingVideos.filter(video => video.path !== pendingPath);
  if (nextPending.length !== layer.pendingVideos.length) {
    store.setMediaLayer({ ...layer, pendingVideos: nextPending });
  }
}

/** Add selected files from an "+ Add media" control directly into the current scene without prompting. */
export async function addMediaFilesToCurrentScene(fileList: readonly File[]): Promise<void> {
  const videos: File[] = [];
  const otherFiles = new Map<string, File>();

  for (const file of fileList) {
    if (isRawVideoFileName(file.name)) {
      videos.push(file);
      continue;
    }
    const baseKey = normalizeSlashes(file.webkitRelativePath || file.name);
    let key = baseKey;
    let suffix = 2;
    while (otherFiles.has(key)) {
      const dot = baseKey.lastIndexOf('.');
      key = dot > 0
        ? `${baseKey.slice(0, dot)}_${suffix}${baseKey.slice(dot)}`
        : `${baseKey}_${suffix}`;
      suffix += 1;
    }
    otherFiles.set(key, file);
  }

  if (otherFiles.size > 0) {
    const kind = classifyLocalMediaPayload([...otherFiles.keys()]);
    if (kind === 'masks-only') {
      await autoMergeMasksIntoCurrentScene(otherFiles);
    } else {
      await appendDroppedFilesToCurrentScene(otherFiles);
    }
  }
  if (videos.length > 0) {
    if (videos.length > 1) {
      await queuePendingVideosInCurrentScene(videos.slice(1));
      useNotificationStore.getState().addNotification(
        'info',
        `Queued ${videos.length - 1} additional video(s) for extraction.`,
        5000,
      );
    }
    requestVideoExtraction({ file: videos[0], mode: 'append-to-scene' });
  }
}

/** Read a pending raw video from the current SceneVfs and launch frame extraction in append mode. */
export async function extractPendingVideoFromCurrentScene(pendingPath: VfsPath): Promise<void> {
  const file = await useReconstructionStore.getState().sceneVfs?.readFile(pendingPath);
  if (!file) {
    useNotificationStore.getState().addNotification('warning', 'Could not read pending video file.');
    return;
  }
  requestVideoExtraction({
    file,
    mode: 'append-to-scene',
    pendingVideoPath: pendingPath,
  });
}

export interface ExtractAndCommitRawVideoParams {
  file: File;
  mode: 'new-scene' | 'append-to-scene';
  pendingVideoPath?: VfsPath;
  sampling: VideoSamplingPlan;
  preferSharp: boolean;
  maxFrameSize: number;
  signal: AbortSignal;
  onProgress?: (progress: RawVideoExtractProgress) => void;
}

/**
 * Extract frames from a raw video file into the OPFS overlay and commit them
 * cleanly into either a new unposed scene or the active scene (fixing F3 when
 * appending to an imported scene whose `sceneVfs` started as `null`).
 */
export async function extractAndCommitRawVideo(
  params: ExtractAndCommitRawVideoParams,
): Promise<{ frameCount: number; aborted: boolean }> {
  const { file, mode, pendingVideoPath, sampling, preferSharp, maxFrameSize, signal, onProgress } = params;
  const initialStore = useReconstructionStore.getState();
  const initialReconstruction = initialStore.reconstruction;
  const initialSceneVfs = initialStore.sceneVfs;

  let vfs: SceneVfs | null = null;
  let createdFreshVfs = false;

  if (mode === 'append-to-scene') {
    const ensured = await ensureActiveSceneVfs(signal);
    vfs = ensured.vfs;
    createdFreshVfs = ensured.createdVfs;
  } else {
    vfs = await openSceneVfs({
      provenance: {
        kind: 'dropped',
        sourceName: stripVideoExtension(file.name),
      },
      signal,
    });
    createdFreshVfs = true;
  }

  const videoId = createVideoId();
  const { extractRawVideoFrames } = await import('./video/rawVideoExtract');
  let frames;
  try {
    const overlay = await vfs.ensureWritableOverlay(signal);
    frames = await extractRawVideoFrames(file, {
      overlay,
      videoId,
      sampling,
      preferSharp,
      maxFrameSize: maxFrameSize > 0 ? maxFrameSize : undefined,
      signal,
      onProgress,
    });
  } catch (error) {
    if (createdFreshVfs) {
      await vfs.dispose().catch(() => {});
    }
    throw error;
  }

  if (signal.aborted) {
    if (createdFreshVfs) {
      await vfs.dispose().catch(() => {});
    }
    return { frameCount: 0, aborted: true };
  }

  const latestStore = useReconstructionStore.getState();
  if (mode === 'append-to-scene') {
    const sceneChanged =
      latestStore.sceneGeneration !== initialStore.sceneGeneration
      || latestStore.reconstruction !== initialReconstruction
      || (initialSceneVfs !== null && latestStore.sceneVfs !== initialSceneVfs);
    if (sceneChanged) {
      await vfs.overlay?.removePrefix(assertVfsPath(`media/video/${videoId}`)).catch(() => {});
      if (createdFreshVfs) {
        await vfs.dispose().catch(() => {});
      }
      return { frameCount: 0, aborted: true };
    }
  }

  if (frames.length === 0) {
    await vfs.overlay?.removePrefix(assertVfsPath(`media/video/${videoId}`)).catch(() => {});
    if (createdFreshVfs) {
      await vfs.dispose().catch(() => {});
    }
    useNotificationStore.getState().addNotification(
      'warning',
      `No frames could be extracted from ${file.name}.`,
      6000,
    );
    return { frameCount: 0, aborted: false };
  }

  const newEntries = new Map<VfsPath, MediaEntry>();
  const newOrder: VfsPath[] = [];
  for (const frame of frames) {
    newEntries.set(frame.path, {
      path: frame.path,
      registeredName: frame.path,
      orientation: 1,
      width: frame.width,
      height: frame.height,
      sourceKind: 'video-frame',
      videoProvenance: {
        videoName: file.name,
        timestampSec: frame.timestampSec,
        ...(frame.sharpness !== undefined ? { sharpness: frame.sharpness } : {}),
      },
      registrationStatus: 'unposed',
    });
    newOrder.push(frame.path);
  }

  if (mode === 'new-scene') {
    clearAllCaches();
    latestStore.installUnposedMediaScene({
      sceneVfs: vfs,
      mediaLayer: {
        entries: newEntries,
        order: newOrder,
        hasMasks: false,
        pendingVideos: [],
      },
      sourceType: 'local',
      sourceName: stripVideoExtension(file.name),
    });
    useUIStore.getState().resetView();
  } else {
    const existingLayer = latestStore.mediaLayer ?? buildFallbackMediaLayer(latestStore.loadedFiles);
    const mergedEntries = new Map(existingLayer.entries);
    const mergedOrder = [...existingLayer.order];
    for (const path of newOrder) {
      const entry = newEntries.get(path);
      if (!entry) continue;
      if (!mergedEntries.has(path)) {
        mergedOrder.push(path);
      }
      mergedEntries.set(path, entry);
    }
    const pendingVideos = pendingVideoPath
      ? existingLayer.pendingVideos.filter((video) => video.path !== pendingVideoPath)
      : existingLayer.pendingVideos;
    latestStore.attachVfsAndMedia(
      createdFreshVfs && !latestStore.sceneVfs ? vfs : latestStore.sceneVfs,
      {
        entries: mergedEntries,
        order: mergedOrder,
        hasMasks: existingLayer.hasMasks,
        pendingVideos,
      },
    );
  }

  useNotificationStore.getState().addNotification(
    'info',
    `Extracted ${frames.length} frames from ${file.name}`,
  );
  return { frameCount: frames.length, aborted: false };
}
