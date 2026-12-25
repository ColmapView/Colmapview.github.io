import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { Matrix4, type Camera, type Object3D } from 'three';
import type { PointViewResult } from '../../paging/pointView';
import { sceneBudget } from '../../paging/policy';
import { useNotificationStore } from '../../store/stores/notificationStore';
import { requestSceneRender } from '../../utils/sceneRenderInvalidation';
import type { ReconstructionPointSource } from '../../reconstruction/reconstructionProtocol';
import type { PointCloudFilterOptions } from '../../paging/pointCloudDataPolicy';

const SETTLE_MS = 120;

export type UpdatePointView = (camera: Camera, group: Object3D, demand: boolean) => void;

interface Target {
  filters: PointCloudFilterOptions;
  selectedImageId: number | null;
}

interface PointViewSession {
  configure(filters: PointCloudFilterOptions, selectedImageId: number | null): void;
  update: UpdatePointView;
  dispose(): void;
}

interface InstalledPage extends Target {
  source: ReconstructionPointSource;
  clip: Matrix4;
  world: Matrix4;
  rows: Omit<PointViewResult, 'selectedIds'>;
  selectedIds: BigUint64Array;
}

function samePointOrder(previous: BigUint64Array, next: BigUint64Array): boolean {
  if (previous.length !== next.length) return false;
  if (previous === next || !previous.length) return true;
  // Compare both words of each ID without boxing a page of bigints.
  const a = new Uint32Array(previous.buffer, previous.byteOffset, previous.length * 2);
  const b = new Uint32Array(next.buffer, next.byteOffset, next.length * 2);
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

/** One worker read per source at a time. Camera churn replaces a single desired
 * view; only a settled view can supersede a read in the reconstruction worker. */
function createViewSession(
  source: ReconstructionPointSource, install: (page: InstalledPage | null) => void,
): PointViewSession {
  const { pointLimit } = sceneBudget();
  const { addNotification, removeNotification } = useNotificationStore.getState();
  const clip = new Matrix4();
  const world = new Matrix4();
  const scratch = new Matrix4();
  let notification: string | null = addNotification('info', 'Preparing point cloud view…', 0);
  let target: Target | null = null;
  let installed: InstalledPage | null = null;
  let active: AbortController | null = null;
  let hasPose = false;
  let dirty = false;
  let settleAt = 0;

  function clearNotification() {
    if (notification !== null) removeNotification(notification);
    notification = null;
  }

  function configure(filters: PointCloudFilterOptions, selectedImageId: number | null) {
    target = { filters, selectedImageId };
    active?.abort();
    if (installed?.filters !== filters) installed = null;
    // Dismissing an overlay or returning to the last committed selection can
    // supersede an in-flight selection scan without replacing the base page.
    dirty = !installed || !installed.clip.equals(clip) || !installed.world.equals(world)
      || (selectedImageId !== null && installed.selectedImageId !== selectedImageId);
    requestSceneRender();
  }

  async function read(view: Target) {
    const controller = new AbortController();
    active = controller;
    dirty = false;
    try {
      if (!source.pointView) throw new Error('The reconstruction cannot provide point views.');
      const result = await source.pointView({
        ...view.filters, selectedImageId: view.selectedImageId, clip: clip.toArray(), limit: pointLimit,
      }, controller.signal);
      if (controller.signal.aborted || dirty) return;

      // Worker recovery can change the spatial traversal even at the same
      // pose. Only reuse attributes if the selected IDs address identical rows.
      const { selectedIds, ...rows } = result;
      const sameRows = installed?.clip.equals(clip) && samePointOrder(installed.rows.point3DIds, rows.point3DIds)
        ? installed : null;
      installed = {
        ...view, source, selectedIds,
        clip: sameRows?.clip ?? clip.clone(),
        world: sameRows?.world.equals(world) ? sameRows.world : world.clone(),
        rows: sameRows?.rows ?? rows,
      };
      clearNotification();
      install(installed);
    } catch (error) {
      if (controller.signal.aborted || dirty) return;
      if (!installed?.clip.equals(clip) || !installed.world.equals(world)) {
        installed = null;
        install(null);
      }
      clearNotification();
      const message = error instanceof Error ? error.message : String(error);
      notification = addNotification('warning', `Could not load the point cloud view: ${message}`);
    } finally {
      active = null;
      if (dirty) requestSceneRender();
    }
  }

  const update: UpdatePointView = (camera, group, demand) => {
    if (!target) return;
    camera.updateWorldMatrix(true, false);
    group.updateWorldMatrix(true, false);
    scratch.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(group.matrixWorld);
    if (!hasPose || !clip.equals(scratch) || !world.equals(group.matrixWorld)) {
      clip.copy(scratch);
      world.copy(group.matrixWorld);
      if (hasPose) {
        settleAt = performance.now() + SETTLE_MS;
        // An indefinitely moving camera can leave the last frustum entirely.
        // Switch once per gesture to the filtered, scene-wide preview and keep
        // it through the final read, even if the prior page was empty.
        if (installed) {
          installed = null;
          install(null);
        }
      }
      hasPose = true;
      dirty = true;
    }
    if (!dirty) return;
    const remaining = settleAt - performance.now();
    if (remaining > 0) {
      if (demand) requestSceneRender(remaining);
    } else if (active) {
      // Wait for acknowledgement even when the worker ignores cancellation.
      // Its finally block wakes the latest target, never a queue of old poses.
      active.abort();
    } else {
      void read(target);
    }
  };

  function dispose() {
    target = null;
    installed = null;
    dirty = false;
    active?.abort();
    clearNotification();
  }

  return { configure, update, dispose };
}

interface PreviewMembership {
  source: ReconstructionPointSource;
  imageId: number;
  ids: ReadonlySet<bigint>;
}

/** Dense scenes omit the preview graph. Resolve just the active image once,
 * independently of pose/filters, so an uninterrupted orbit can still highlight
 * preview rows. The normal overlay path intersects these IDs with filtered rows. */
function usePreviewMembership(source: ReconstructionPointSource | null, imageId: number | null) {
  const [loaded, setLoaded] = useState<PreviewMembership | null>(null);
  const current = loaded?.source === source && loaded.imageId === imageId ? loaded : null;
  if (loaded && !current) setLoaded(null);

  useLayoutEffect(() => {
    if (!source?.previewMembership || imageId === null) return;
    const controller = new AbortController();
    let warning: string | undefined;
    source.previewMembership(imageId, controller.signal).then(ids => {
      if (controller.signal.aborted || !ids.length) return;
      setLoaded({ source, imageId, ids: new Set(ids) });
      requestSceneRender();
    }, (error: unknown) => {
      if (controller.signal.aborted) return;
      const message = error instanceof Error ? error.message : String(error);
      warning = useNotificationStore.getState().addNotification('warning', `Could not highlight preview points: ${message}`);
    });
    return () => {
      controller.abort();
      if (warning) useNotificationStore.getState().removeNotification(warning);
    };
  }, [source, imageId]);

  return current?.ids;
}

export function usePagedPointView(
  source: ReconstructionPointSource | null,
  filters: PointCloudFilterOptions,
  selectedImageId: number | null,
  missingPreviewMembership: boolean,
) {
  const previewIds = usePreviewMembership(missingPreviewMembership ? source : null, selectedImageId);
  const session = useRef<PointViewSession | null>(null);
  const [installed, setInstalled] = useState<InstalledPage | null>(null);
  const page = installed?.source === source && installed.filters === filters ? installed : null;
  if (installed && !page) setInstalled(null);

  useLayoutEffect(() => {
    if (!source) return;
    const current = createViewSession(source, setInstalled);
    session.current = current;
    return () => {
      session.current = null;
      current.dispose();
    };
  }, [source]);

  useLayoutEffect(() => {
    session.current?.configure(filters, selectedImageId);
  }, [source, filters, selectedImageId]);

  const updatePointView = useCallback<UpdatePointView>((camera, group, demand) => {
    session.current?.update(camera, group, demand);
  }, []);
  return { page, previewIds: page ? undefined : previewIds, updatePointView: source ? updatePointView : null };
}
