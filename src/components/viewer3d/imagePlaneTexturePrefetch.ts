import type { DatasetManager } from '../../dataset';
import { hasFrustumBitmap, loadFrustumBitmapFromFile } from '../../hooks/useFrustumTexture';
import type { ImagePlaneWorkingSet } from './imagePlaneWorkingSet';

const MAX_PENDING_READS = 4;
type Priority = 'visible' | 'prefetch';
type ImageSource = Pick<DatasetManager, 'getImageSync' | 'getImage' | 'getMetricImage'>;
interface Request {
  priority: Priority;
  controller?: AbortController;
  // An active visible read can outlive a demotion into the margin.
  status: 'queued' | Priority | 'done';
}

/** Keep overlapping requests across pose changes. Only the current working set
 * can start reads; completion never advances a cursor through the dataset. */
export function createImagePlaneTexturePrefetch(dataset: ImageSource) {
  let requests = new Map<string, Request>();
  let active = 0;
  let speculative = 0;

  async function load(name: string, priority: Priority, signal: AbortSignal) {
    const cached = dataset.getImageSync(name);
    if (!cached && hasFrustumBitmap(name)) return;
    const options = { priority, signal };
    let file = cached ?? await dataset.getImage(name, options);
    if (!file && !signal.aborted) file = await dataset.getMetricImage(name, options);
    if (file && !signal.aborted) await loadFrustumBitmapFromFile(file, name, priority, signal);
  }

  function pump() {
    for (const [name, request] of requests) {
      if (active >= MAX_PENDING_READS) break;
      if (request.status !== 'queued') continue;
      const { priority } = request;
      // A paused speculative decode must not block all visible slots.
      if (priority === 'prefetch' && speculative > 0) break;
      if (priority === 'prefetch') speculative++;
      active++;
      request.status = priority;
      request.controller = new AbortController();
      void load(name, priority, request.controller.signal).finally(() => {
        request.status = 'done';
        request.controller = undefined;
        active--;
        if (priority === 'prefetch') speculative--;
        pump();
      });
    }
  }

  return {
    update({ visible, nearby }: ImagePlaneWorkingSet) {
      const next = new Map<string, Request>();
      const admit = (name: string, priority: Priority) => {
        if (next.has(name)) return;
        const previous = requests.get(name);
        // Retry once on promotion, not on every pose update. A settled read may
        // have failed, or its unleased bitmap may have since been evicted.
        const promote = previous?.priority === 'prefetch' && priority === 'visible';
        if (!previous || (promote && (previous.status === 'prefetch'
          || (previous.status === 'done' && !hasFrustumBitmap(name))))) {
          next.set(name, { priority, status: 'queued' });
        } else {
          previous.priority = priority;
          next.set(name, previous);
        }
      };
      for (const plane of visible) admit(plane.frustum.image.name, 'visible');
      for (const plane of nearby) admit(plane.frustum.image.name, 'prefetch');
      for (const [name, request] of requests) {
        if (request !== next.get(name)) request.controller?.abort();
      }
      requests = next;
      pump();
    },
    cancel() {
      for (const request of requests.values()) request.controller?.abort();
      requests.clear();
    },
  };
}
