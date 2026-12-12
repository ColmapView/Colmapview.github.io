import type { PublishAsset } from './types';
import type { ColmapManifest } from '../../types/manifest';
import { disposeExport } from '../../parsers/exportStorage';

export const PUBLICATION_MODEL_DIRECTORY = 'sparse/0';

/** The model layout written by the publication exporter, including optional rig data. */
export function publicationModelFiles(assets: readonly PublishAsset[]): ColmapManifest['files'] {
  const paths = new Set(assets.filter(asset => asset.kind === 'colmap').map(asset => asset.path));
  const directory = PUBLICATION_MODEL_DIRECTORY;
  return {
    cameras: `${directory}/cameras.bin`, images: `${directory}/images.bin`, points3D: `${directory}/points3D.bin`,
    ...(paths.has(`${directory}/rigs.bin`) ? { rigs: `${directory}/rigs.bin` } : {}),
    ...(paths.has(`${directory}/frames.bin`) ? { frames: `${directory}/frames.bin` } : {}),
  };
}

/** A retry can revisit an opened file when building a batch failed before the commit. */
export function stagedPublicationAsset(path: string, kind: PublishAsset['kind'], content: Blob | PublishAsset['open']): PublishAsset {
  let source: typeof content | undefined = content;
  return { path, kind, size: typeof content === 'function' ? null : content.size,
    async open(signal) {
      signal.throwIfAborted();
      if (!source) throw new Error('Prepare the publication again before opening its files.');
      if (typeof source === 'function') {
        const blob = await source(signal);
        // ZIP cancellation may have already released this asset while its download finished.
        if (signal.aborted) await disposeExport(blob);
        signal.throwIfAborted();
        source = blob;
      }
      return source;
    },
    release() {
      const file = source;
      source = undefined;
      if (file && typeof file !== 'function') return disposeExport(file);
    },
  };
}

/** Consumption and job disposal can both reach an asset; release its ownership only once. */
export function releasePublicationAsset(asset: PublishAsset): void | Promise<void> {
  const release = asset.release;
  if (!release) return;
  delete asset.release;
  return release();
}

export async function releasePublicationAssets(assets: readonly PublishAsset[], start = 0, end = assets.length): Promise<void> {
  for (let index = start; index < end; index++) {
    const pending = releasePublicationAsset(assets[index]);
    if (pending) await pending;
  }
}
