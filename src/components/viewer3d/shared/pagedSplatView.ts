import { Matrix4, type Camera } from 'three';
import { sceneBudget } from '../../../paging/policy';
import { PagedSplatSource } from '../../../splat/loaders/pagedSplat';
import type { PackedWebGpuGaussianCloud } from '../../../splat/core/gaussianCloudPacking';

// During a long orbit, fetch a smaller working set occasionally. The final
// full-budget request must also run when demand rendering has gone to sleep.
const MOVING_PAGE_INTERVAL_MS = 400;
const SETTLE_MS = 160;

type PageRenderer = (page: File | null) => Promise<void>;
type PackedPageRenderer = (cloud: PackedWebGpuGaussianCloud | null) => Promise<void>;
type PageError = (error: unknown) => void;

export interface SplatPageDisplay {
  file: File;
  connect: (render: PageRenderer, onError: PageError) => () => void;
  connectPacked?: (render: PackedPageRenderer, onError: PageError) => () => void;
}

export interface PagedSplatView extends SplatPageDisplay {
  update: (camera: Camera, model: Matrix4 | null, visible: boolean, deltaSeconds: number) => void;
  dispose: () => void;
}

interface PageSink {
  render: PageRenderer | PackedPageRenderer;
  packed: boolean;
  onError: PageError;
  displayed?: File | PackedWebGpuGaussianCloud | null;
  busy: boolean;
}

type PageSource = Pick<PagedSplatSource, 'read' | 'dispose'> & Partial<Pick<PagedSplatSource, 'readPacked'>>;

interface PageOptions {
  limit?: number;
  open?: (
    file: File,
    preview: (page: File) => void,
    previewPacked?: (cloud: PackedWebGpuGaussianCloud) => void,
  ) => PageSource;
}

/** One index per source, shared across renderer handoffs. Construction is pure:
 * neither a speculative React render nor an unavailable backend starts a worker. */
export function createPagedSplatView(
  file: File,
  onFailure: (file: File, error: unknown) => void,
  {
    limit = sceneBudget().splatLimit,
    open = (input, preview, previewPacked) => new PagedSplatSource(input, preview, previewPacked),
  }: PageOptions = {}
): PagedSplatView {
  const clip = new Matrix4();
  const scratch = new Matrix4();
  let hasCamera = false;
  let visible = false;
  let lastChange = -Infinity;
  let frameMs = 1000 / 60;
  let lastRequest = -Infinity;
  let lastClip: Matrix4 | undefined;
  let lastLimit = 0;
  let timer: number | undefined;
  let source: PageSource | undefined;
  let reading = false;
  let sink: PageSink | undefined;
  // undefined: no result yet. null: a successful query with an empty frustum.
  let page: File | null | undefined;
  let packedPage: PackedWebGpuGaussianCloud | null | undefined;

  function dispose() {
    clearTimeout(timer);
    timer = undefined;
    sink = undefined;
    const previous = source;
    source = undefined;
    previous?.dispose();
    page = undefined;
    packedPage = undefined;
    reading = false;
    hasCamera = false;
    lastClip = undefined;
    lastChange = lastRequest = -Infinity;
  }

  async function present(target: PageSink, next: File | PackedWebGpuGaussianCloud | null) {
    target.busy = true;
    try {
      if (target.packed) {
        await (target.render as PackedPageRenderer)(next as PackedWebGpuGaussianCloud | null);
      } else {
        await (target.render as PageRenderer)(next as File | null);
      }
    } catch (error) {
      if (sink === target) {
        sink = undefined;
        target.onError(error);
      }
      return;
    }
    if (sink !== target) return;
    target.displayed = next;
    target.busy = false;
    pump();
  }

  async function read(request: Matrix4, count: number, wantPacked: boolean) {
    reading = true;
    let reader = source;
    const indexing = !reader;
    try {
      if (!reader) {
        reader = open(
          file,
          preview => {
            if (source !== reader) return;
            page = preview;
            pump();
          },
          previewPacked => {
            if (source !== reader) return;
            packedPage = previewPacked;
            pump();
          },
        );
        source = reader;
      }
      if (wantPacked && reader.readPacked) {
        const next = await reader.readPacked(request.elements, count);
        if (source !== reader) return;
        if (request.equals(clip) || (!indexing && performance.now() - lastChange < SETTLE_MS)) {
          packedPage = next;
          page = undefined;
          lastClip = request;
          lastLimit = count;
        }
      } else {
        const next = await reader.read(request.elements, count);
        if (source !== reader) return;
        // A first read can spend most of its time indexing. Never replace the
        // preview with a long-obsolete pose. Later queries can keep making
        // progress during continuous rotation, but skip stale settled views.
        if (request.equals(clip) || (!indexing && performance.now() - lastChange < SETTLE_MS)) {
          page = next;
          packedPage = undefined;
          lastClip = request;
          lastLimit = count;
        }
      }
    } catch (error) {
      if (source !== reader) return;
      dispose();
      onFailure(file, error);
      return;
    }
    reading = false;
    pump();
  }

  function pump() {
    if (!sink || sink.busy) return;
    const unchanged = lastClip?.equals(clip);
    const now = performance.now();
    const untilSettled = lastChange + SETTLE_MS - now;
    const activePage = sink.packed ? packedPage : page;
    // A page can age behind a preview upload or a renderer handoff. Once
    // settled, decode only the current frustum. A preview has no clip.
    if (activePage !== undefined && activePage !== sink.displayed && (!lastClip || unchanged || untilSettled > 0)) {
      void present(sink, activePage);
      return;
    }
    if (!hasCamera || reading || timer !== undefined || (!visible && sink.displayed !== undefined)) return;
    if (unchanged && lastLimit === limit) return;

    const untilNext = lastRequest + MOVING_PAGE_INTERVAL_MS - now;
    if (untilSettled > 0 && (unchanged || untilNext > 0)) {
      timer = window.setTimeout(() => {
        timer = undefined;
        pump();
      }, unchanged ? untilSettled : Math.min(untilSettled, untilNext));
      return;
    }
    lastRequest = now;
    const count = untilSettled > 0
      ? Math.max(1, Math.floor(limit * Math.max(0.125, Math.min(0.5, 8 / frameMs))))
      : limit;
    void read(clip.clone(), count, sink.packed);
  }

  return {
    file,
    connect(render, onError) {
      const target: PageSink = { render, packed: false, onError, busy: false };
      sink = target;
      pump();
      return () => {
        if (sink === target) sink = undefined;
      };
    },
    connectPacked(render, onError) {
      const target: PageSink = { render, packed: true, onError, busy: false };
      sink = target;
      pump();
      return () => {
        if (sink === target) sink = undefined;
      };
    },
    update(camera, model, show, deltaSeconds) {
      const waking = show && !visible;
      visible = show;
      if (!visible && hasCamera) return;
      camera.updateMatrixWorld();
      scratch.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      if (model) scratch.multiply(model);
      if (hasCamera && scratch.equals(clip)) {
        if (waking) pump();
        return;
      }
      if (hasCamera) {
        lastChange = performance.now();
        // Ignore long gaps between demand frames; smooth shorter frame times.
        if (deltaSeconds > 0 && deltaSeconds < 0.1) frameMs += (deltaSeconds * 1000 - frameMs) / 4;
      }
      hasCamera = true;
      clip.copy(scratch);
      pump();
    },
    dispose,
  };
}
