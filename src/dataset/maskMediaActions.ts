import { buildMediaLayerFromVfs } from './mediaCatalog';
import { evictVfsMediaEntries } from './vfsMediaAdapter';
import { ensureActiveSceneVfs, nextDroppedMountId } from './vfsMountActions';
import { useReconstructionStore } from '../store/stores/reconstructionStore';
import type { MediaEntry, MediaLayer } from '../store/core/sceneLayers';
import { useNotificationStore } from '../store/core/notificationStore';
import { VFS_ROOT, createDroppedFilesMount, type VfsPath } from '../vfs';

/** Mount mask files onto the current scene VFS and update only mask bindings on existing entries. */
export async function autoMergeMasksIntoCurrentScene(
  files: ReadonlyMap<string, File>,
  signal?: AbortSignal,
): Promise<number> {
  const currentLayer = useReconstructionStore.getState().mediaLayer;
  if (!currentLayer) {
    useNotificationStore.getState().addNotification(
      'warning',
      'Load photos or a reconstruction before merging masks.',
      4000,
    );
    return 0;
  }

  const { vfs, createdVfs } = await ensureActiveSceneVfs(signal);
  const mount = createDroppedFilesMount(files, { id: nextDroppedMountId('masks') });
  let mounted = false;

  try {
    vfs.mountLayer(mount, VFS_ROOT);
    mounted = true;

    const rebuilt = await buildMediaLayerFromVfs(vfs, { signal });
    signal?.throwIfAborted();

    const nextEntries = new Map<VfsPath, MediaEntry>();
    const updatedMaskTargets: string[] = [];
    let mergedCount = 0;
    let hasMasks = false;

    for (const [path, existing] of currentLayer.entries) {
      const matchedMask = rebuilt.entries.get(path)?.mask;
      if (matchedMask && matchedMask.path !== existing.mask?.path) {
        mergedCount += 1;
        updatedMaskTargets.push(path, existing.registeredName);
        if (existing.effectiveName) updatedMaskTargets.push(existing.effectiveName);
        if (existing.effectivePath) updatedMaskTargets.push(existing.effectivePath);
        if (existing.mask?.path) updatedMaskTargets.push(existing.mask.path);
        if (matchedMask.path) updatedMaskTargets.push(matchedMask.path);
      }
      const nextMask = matchedMask ?? existing.mask;
      if (nextMask) {
        hasMasks = true;
      }
      if (nextMask !== existing.mask) {
        nextEntries.set(path, {
          ...existing,
          ...(nextMask ? { mask: nextMask } : {}),
        });
      } else {
        nextEntries.set(path, existing);
      }
    }

    if (updatedMaskTargets.length > 0) {
      evictVfsMediaEntries(updatedMaskTargets, { masksOnly: true });
    }

    const nextLayer: MediaLayer = {
      ...currentLayer,
      entries: nextEntries,
      hasMasks,
    };

    const store = useReconstructionStore.getState();
    store.attachVfsAndMedia(createdVfs ? vfs : store.sceneVfs, nextLayer, { hasMasks });

    if (mergedCount > 0) {
      useNotificationStore.getState().addNotification(
        'info',
        `Merged ${mergedCount} mask${mergedCount === 1 ? '' : 's'} into current scene`,
        5000,
      );
    } else {
      useNotificationStore.getState().addNotification(
        'info',
        'No matching masks found for current scene',
        4000,
      );
    }

    return mergedCount;
  } catch (error) {
    if (mounted) {
      await vfs.unmountLayer(mount.id).catch(() => {});
    }
    if (createdVfs) {
      await vfs.dispose().catch(() => {});
    }
    throw error;
  }
}
