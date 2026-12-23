import { compareVfsStats, throwIfAborted } from './mountUtils';
import { createOpfsOverlayMount, type OpfsOverlayMountOptions } from './opfsOverlayMount';
import {
  VFS_ROOT,
  assertVfsPath,
  hasPrefixVfsPath,
  joinVfsPath,
  normalizeVfsPath,
  stripPrefixVfsPath,
} from './paths';
import type {
  MountedLayer,
  SceneVfs,
  SourceProvenance,
  VfsMount,
  VfsPath,
  VfsReadOptions,
  VfsStat,
  WritableVfsOverlay,
} from './types';

export interface CreateSceneVfsOptions {
  overlay: WritableVfsOverlay;
  provenance: SourceProvenance;
  initialMounts?: readonly { mountPoint?: VfsPath; mount: VfsMount }[];
}

export interface OpenSceneVfsOptions {
  provenance: SourceProvenance;
  overlayOptions?: OpfsOverlayMountOptions;
  initialMounts?: readonly { mountPoint?: VfsPath; mount: VfsMount }[];
  createMounts?: (
    overlay: WritableVfsOverlay,
    signal?: AbortSignal,
  ) => Promise<readonly { mountPoint?: VfsPath; mount: VfsMount }[]>;
  signal?: AbortSignal;
}

/**
 * Create an OPFS-backed SceneVfs and run any async mount factories inside a
 * rollback boundary so the overlay is always disposed on failure or abort.
 */
export async function openSceneVfs(options: OpenSceneVfsOptions): Promise<SceneVfs> {
  const signal = options.signal ?? options.overlayOptions?.signal;
  throwIfAborted(signal);
  const overlay = await createOpfsOverlayMount({
    ...options.overlayOptions,
    ...(signal ? { signal } : {}),
  });
  let vfs: SceneVfs | null = null;
  try {
    throwIfAborted(signal);
    const createdMounts = options.createMounts
      ? await options.createMounts(overlay, signal)
      : [];
    throwIfAborted(signal);
    vfs = createSceneVfs({
      overlay,
      provenance: options.provenance,
      initialMounts: [...(options.initialMounts ?? []), ...createdMounts],
    });
    return vfs;
  } catch (error) {
    if (vfs) {
      await vfs.dispose().catch(() => {});
    } else {
      await overlay.dispose().catch(() => {});
    }
    throw error;
  }
}

function sanitizePrefixBase(baseName: string): string {
  const sanitized = baseName
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[.-]+|[.-]+$/g, '');
  return sanitized.length > 0 ? sanitized : 'added';
}

function topLevelSegment(path: VfsPath): string | null {
  if (path === VFS_ROOT) return null;
  const slash = path.indexOf('/');
  return slash < 0 ? path : path.slice(0, slash);
}

/**
 * Compose a writable overlay with an ordered stack of mounted layers.
 * Resolution order is always: overlay -> most recently mounted layer -> older layers.
 */
export function createSceneVfs(options: CreateSceneVfsOptions): SceneVfs {
  const { overlay, provenance, initialMounts } = options;
  const layers: MountedLayer[] = [];
  let disposePromise: Promise<void> | null = null;

  function mountLayer(mount: VfsMount, mountPoint: VfsPath = VFS_ROOT): void {
    const normalizedMountPoint = assertVfsPath(mountPoint);
    if (layers.some(layer => layer.mount.id === mount.id)) {
      throw new Error(`VFS mount "${mount.id}" is already mounted`);
    }
    layers.push(Object.freeze({ mountPoint: normalizedMountPoint, mount }));
  }

  if (initialMounts) {
    for (const entry of initialMounts) {
      mountLayer(entry.mount, entry.mountPoint);
    }
  }

  async function findInLayers<T>(
    path: VfsPath,
    signal: AbortSignal | undefined,
    queryOverlay: (canonicalPath: VfsPath) => Promise<T | null>,
    queryLayer: (layer: MountedLayer, relativePath: VfsPath) => Promise<T | null>,
  ): Promise<T | null> {
    const canonicalPath = assertVfsPath(path);
    throwIfAborted(signal);

    const overlayResult = await queryOverlay(canonicalPath);
    if (overlayResult !== null) return overlayResult;

    const snapshot = layers.slice();
    for (let i = snapshot.length - 1; i >= 0; i--) {
      const layer = snapshot[i];
      if (!hasPrefixVfsPath(canonicalPath, layer.mountPoint)) continue;
      throwIfAborted(signal);
      const relativePath = stripPrefixVfsPath(canonicalPath, layer.mountPoint);
      if (relativePath === null) continue;
      const result = await queryLayer(layer, relativePath);
      if (result !== null) return result;
    }

    return null;
  }

  return {
    overlay,
    provenance,

    get mounts(): readonly MountedLayer[] {
      return Object.freeze(layers.slice());
    },

    mountLayer,

    async unmountLayer(mountId: string): Promise<void> {
      const index = layers.findIndex(layer => layer.mount.id === mountId);
      if (index < 0) return;
      const [removed] = layers.splice(index, 1);
      await removed.mount.dispose();
    },

    allocateUniquePrefix(baseName: string, existingPaths?: Iterable<string>): VfsPath {
      const used = new Set<string>();
      for (const layer of layers) {
        const segment = topLevelSegment(layer.mountPoint);
        if (segment !== null) used.add(segment);
      }
      if (existingPaths) {
        for (const raw of existingPaths) {
          const normalized = normalizeVfsPath(raw);
          if (normalized === null) continue;
          const segment = topLevelSegment(normalized);
          if (segment !== null) used.add(segment);
        }
      }

      const candidate = sanitizePrefixBase(baseName);
      if (!used.has(candidate)) {
        return assertVfsPath(candidate);
      }

      let suffix = 2;
      while (used.has(`${candidate}-${suffix}`)) {
        suffix++;
      }
      return assertVfsPath(`${candidate}-${suffix}`);
    },

    async list(prefix: VfsPath = VFS_ROOT, signal?: AbortSignal): Promise<readonly VfsStat[]> {
      const canonicalPrefix = assertVfsPath(prefix);
      throwIfAborted(signal);

      const entries = new Map<VfsPath, VfsStat>();
      const overlayEntries = await overlay.list(canonicalPrefix, signal);
      for (const entry of overlayEntries) {
        if (!entries.has(entry.path)) {
          entries.set(entry.path, entry);
        }
      }

      const snapshot = layers.slice();
      for (let i = snapshot.length - 1; i >= 0; i--) {
        const layer = snapshot[i];
        if (!layer.mount.enumerable) continue;

        let subPrefix: VfsPath;
        if (hasPrefixVfsPath(canonicalPrefix, layer.mountPoint)) {
          const stripped = stripPrefixVfsPath(canonicalPrefix, layer.mountPoint);
          if (stripped === null) continue;
          subPrefix = stripped;
        } else if (hasPrefixVfsPath(layer.mountPoint, canonicalPrefix)) {
          subPrefix = VFS_ROOT;
        } else {
          continue;
        }

        throwIfAborted(signal);
        const layerEntries = await layer.mount.list(subPrefix, signal);
        for (const entry of layerEntries) {
          const fullPath = joinVfsPath(layer.mountPoint, entry.path);
          if (fullPath === null || entries.has(fullPath)) continue;
          entries.set(fullPath, fullPath === entry.path ? entry : { ...entry, path: fullPath });
        }
      }

      return [...entries.values()].sort(compareVfsStats);
    },

    stat(path: VfsPath, signal?: AbortSignal): Promise<VfsStat | null> {
      return findInLayers(
        path,
        signal,
        canonicalPath => overlay.stat(canonicalPath, signal),
        async (layer, relativePath) => {
          const entry = await layer.mount.stat(relativePath, signal);
          if (entry === null) return null;
          const fullPath = joinVfsPath(layer.mountPoint, entry.path);
          if (fullPath === null || fullPath === entry.path) return entry;
          return { ...entry, path: fullPath };
        },
      );
    },

    readFile(path: VfsPath, options?: VfsReadOptions): Promise<File | null> {
      return findInLayers(
        path,
        options?.signal,
        canonicalPath => overlay.readFile(canonicalPath, options),
        (layer, relativePath) => layer.mount.readFile(relativePath, options),
      );
    },

    readRange(
      path: VfsPath,
      offset: number,
      length: number,
      options?: VfsReadOptions,
    ): Promise<Uint8Array<ArrayBuffer> | null> {
      return findInLayers(
        path,
        options?.signal,
        canonicalPath => overlay.readRange(canonicalPath, offset, length, options),
        (layer, relativePath) => layer.mount.readRange(relativePath, offset, length, options),
      );
    },

    openSeekableFile(path: VfsPath, options?: VfsReadOptions): Promise<File | null> {
      return findInLayers(
        path,
        options?.signal,
        canonicalPath => overlay.openSeekableFile(canonicalPath, options),
        (layer, relativePath) => layer.mount.openSeekableFile(relativePath, options),
      );
    },

    async writeOverlay(
      path: VfsPath,
      data: Blob | ArrayBufferView | ReadableStream<Uint8Array>,
      signal?: AbortSignal,
    ): Promise<VfsStat> {
      throwIfAborted(signal);
      return overlay.write(assertVfsPath(path), data, signal);
    },

    dispose(): Promise<void> {
      if (disposePromise === null) {
        disposePromise = (async () => {
          const toDispose = layers.splice(0, layers.length);
          const errors: unknown[] = [];
          for (const layer of toDispose) {
            try {
              await layer.mount.dispose();
            } catch (err) {
              errors.push(err);
            }
          }
          try {
            await overlay.dispose();
          } catch (err) {
            errors.push(err);
          }
          if (errors.length === 1) throw errors[0];
          if (errors.length > 1) {
            throw new AggregateError(errors, 'Failed to dispose one or more VFS mounts');
          }
        })();
      }
      return disposePromise;
    },
  };
}
