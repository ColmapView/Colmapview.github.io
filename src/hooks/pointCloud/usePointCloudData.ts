// @refresh reset

import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { GlobalStats, Reconstruction } from '../../types/colmap';
import type { Plane } from '../../utils/ransac';
import type { ColorMode } from '../../store/core/types';
import type { FloorColorMode } from '../../store/stores/floorPlaneStore';
import type { ReconstructionPointSource } from '../../reconstruction/reconstructionProtocol';
import { appLogger } from '../../utils/logger';
import { detectTouchDevice } from '../useIsTouchDevice';
import type { Point3DIdLookup, PointCloudDataResult } from './types';
import type { PointCloudFilterOptions } from '../../paging/pointCloudDataPolicy';
import {
  colorPointPage,
  createGeometryLookup,
  createPointCloudKernel,
  type PointCloudColumns,
  type PointCloudGeometry,
  type PointCloudKernel,
  type PointCloudStyle,
} from './pointCloudKernel';
import {
  createPointCloudSession,
  preparePointCloudColumns,
  type PointCloudInput,
  type PointCloudSession,
} from './pointCloudSession';
import { computeSelectedPointOverlay } from './pointCloudSelectionOverlay';
import { pointPageDistances, pointPageSphere, selectedPagePositions } from './pointPage';
import { usePagedPointView, type UpdatePointView } from './usePagedPointView';

export interface UsePointCloudDataParams {
  enabled: boolean;
  reconstruction: Reconstruction | null;
  wasmReconstruction: ReconstructionPointSource | null;
  colorMode: ColorMode;
  minTrackLength: number;
  maxReprojectionError: number;
  thinning: number;
  selectedImageId: number | null;
  showSelectionHighlight: boolean;
  selectionColor: string;
  floorColorMode: FloorColorMode;
  detectedPlane?: Plane | null;
  pointDistances: Float32Array | null;
  distanceThreshold: number;
}

export interface UsePointCloudDataResult extends PointCloudDataResult {
  precisePositions: Float64Array | null;
  updatePointView: UpdatePointView | null;
  indexToPoint3DIdRef: React.RefObject<Point3DIdLookup>;
}

const PROGRESSIVE_THRESHOLD = 100_000;
const EMPTY_POINT_ID_LOOKUP = new Map<number, bigint>();
const EMPTY_SELECTION = new Set<bigint>();
const UNUSED_HIGHLIGHT: [number, number, number] = [0, 0, 0];

// Small clouds are available on the first render. Keep only the last geometry;
// changing style needs new colors but not a new ordering, lookup or GPU buffer.
function createImmediateRenderer(input: PointCloudInput, stats?: GlobalStats) {
  const source = preparePointCloudColumns(input);
  const preview = stats ? { stats, precisePositions: input.wasmReconstruction?.precisePositions } : undefined;
  let cached: {
    columns: PointCloudColumns;
    kernel: PointCloudKernel;
    filters: PointCloudFilterOptions;
    geometry: PointCloudGeometry;
  } | null = null;
  return (filters: PointCloudFilterOptions, style: PointCloudStyle) => {
    const columns = source.read(filters);
    const kernel = cached?.columns === columns ? cached.kernel : createPointCloudKernel(columns, preview);
    const previous = cached?.filters === filters ? cached.geometry : null;
    const { geometry, colors } = kernel.render({ filters, style, limit: Infinity }, !previous);
    if (geometry) cached = { columns, kernel, filters, geometry };
    return { geometry: geometry ?? previous!, colors };
  };
}

interface InstalledFrame {
  input: PointCloudInput;
  filters: PointCloudFilterOptions;
  style: PointCloudStyle;
  limit: number;
  stage: 'preview' | 'ready';
  geometry: PointCloudGeometry;
  colors: Float32Array;
}

function useProgressiveFrame(
  input: PointCloudInput | null,
  filters: PointCloudFilterOptions,
  style: PointCloudStyle
): InstalledFrame | null {
  const sessionRef = useRef<PointCloudSession | null>(null);
  const [installed, setInstalled] = useState<InstalledFrame | null>(null);

  // Drop both the old scene and its picking IDs in the render that changes
  // sources or filters, not in a later effect. Recoloring keeps the same rows.
  const frame = installed?.input === input && installed.filters === filters ? installed : null;
  if (installed && !frame) setInstalled(null);

  useLayoutEffect(() => {
    if (!input) return;
    const session = createPointCloudSession(input);
    sessionRef.current = session;
    return () => {
      sessionRef.current = null;
      session.dispose();
    };
  }, [input]);

  useLayoutEffect(() => {
    const session = sessionRef.current;
    if (!input || !session || (frame?.stage === 'ready' && frame.style === style)) return;

    const refine = frame?.stage === 'preview';
    const previous = frame?.stage === 'ready' ? frame.geometry : null;
    const limit = refine ? Infinity : frame?.limit ?? (detectTouchDevice() ? 16_384 : 32_768);
    let cancelled = false;
    let pending = false;
    let animationFrame: number | undefined;

    const render = () => {
      animationFrame = undefined;
      pending = true;
      session.render({ filters, style, limit }, !previous).then(({ geometry, colors }) => {
        pending = false;
        if (cancelled) return;
        // Fewer rows than requested proves the filtered cloud is already exact.
        const rows = geometry ?? previous!;
        setInstalled({
          input, filters, style, limit, geometry: rows, colors,
          stage: rows.positions.length / 3 < limit ? 'ready' : 'preview',
        });
      }, (error: unknown) => {
        pending = false;
        if (!cancelled) appLogger.error('[PointCloud] Rendering failed', error);
      });
    };

    if (refine) {
      // The first frame draws the committed preview on the demand canvas.
      // Do not start even a synchronous fallback until it has had a paint.
      animationFrame = requestAnimationFrame(() => {
        animationFrame = requestAnimationFrame(render);
      });
    } else {
      render();
    }
    return () => {
      cancelled = true;
      if (animationFrame !== undefined) cancelAnimationFrame(animationFrame);
      if (pending) session.cancel();
    };
  }, [input, filters, style, frame]);

  return frame;
}

export function usePointCloudData(params: UsePointCloudDataParams): UsePointCloudDataResult {
  const {
    enabled, reconstruction, wasmReconstruction, colorMode,
    minTrackLength, maxReprojectionError, thinning,
    selectedImageId, showSelectionHighlight,
    floorColorMode, detectedPlane, pointDistances, distanceThreshold,
  } = params;
  const points3D = reconstruction?.points3D;
  const count = !enabled || !reconstruction ? 0
    : wasmReconstruction?.hasPoints() ? wasmReconstruction.pointCount : points3D?.size ?? 0;
  const input = useMemo<PointCloudInput | null>(() => (
    count > 0 ? { wasmReconstruction, points3D } : null
  ), [count, wasmReconstruction, points3D]);
  const filters = useMemo(() => ({
    minTrackLength, maxReprojectionError, thinning,
  }), [minTrackLength, maxReprojectionError, thinning]);
  const pagedSource = input?.wasmReconstruction?.paged ? input.wasmReconstruction : null;
  const stats = pagedSource ? reconstruction?.globalStats : undefined;
  const { page, previewIds, updatePointView } = usePagedPointView(
    pagedSource, filters, showSelectionHighlight ? selectedImageId : null,
    reconstruction?.imageToPoint3DIds.size === 0,
  );
  const rows = page?.rows;
  const world = page?.world;
  const bounds = useMemo(() => pagedSource?.getBoundingBox() ?? null, [pagedSource]);
  const pageSphere = useMemo(() => pointPageSphere(bounds), [bounds]);
  const plane = floorColorMode === 'off' ? null : detectedPlane;
  const pageFloor = useMemo(() => (
    rows && world && plane && bounds ? pointPageDistances(rows.positions, world, plane, bounds) : undefined
  ), [rows, world, plane, bounds]);
  const distances = rows ? pageFloor?.distances ?? null : floorColorMode === 'off' ? null : pointDistances;
  const threshold = distances ? distanceThreshold : 0;
  const style = useMemo<PointCloudStyle>(() => ({
    colorMode, floorColorMode, pointDistances: distances, distanceThreshold: threshold,
  }), [colorMode, floorColorMode, distances, threshold]);

  const large = !pagedSource && count >= PROGRESSIVE_THRESHOLD;
  const immediate = useMemo(() => (
    input && !large ? createImmediateRenderer(input, stats) : null
  ), [input, large, stats]);
  const smallFrame = useMemo(() => rows ? null : immediate?.(filters, style), [rows, immediate, filters, style]);
  const pageColors = useMemo(() => (
    rows && stats ? colorPointPage(rows, style, stats, pageFloor) : null
  ), [rows, style, stats, pageFloor]);
  const progressiveFrame = useProgressiveFrame(large ? input : null, filters, style);
  const frame = smallFrame ?? progressiveFrame;
  const geometry = frame?.geometry;
  const positions = rows?.positions ?? geometry?.positions ?? null;
  const indexToPoint3DId = useMemo<Point3DIdLookup>(() => {
    if (rows) return { get: index => rows.point3DIds[index] };
    return geometry ? createGeometryLookup(geometry) : EMPTY_POINT_ID_LOOKUP;
  }, [rows, geometry]);
  const indexToPoint3DIdRef = useRef<Point3DIdLookup>(EMPTY_POINT_ID_LOOKUP);
  useLayoutEffect(() => {
    indexToPoint3DIdRef.current = indexToPoint3DId;
    return () => { indexToPoint3DIdRef.current = EMPTY_POINT_ID_LOOKUP; };
  }, [indexToPoint3DId]);

  const selectionOverlay = useMemo(() => {
    if (!showSelectionHighlight || selectedImageId === null || !positions?.length) {
      return { selectedPositions: null, selectedColors: null };
    }
    if (page) {
      const selectedPositions = page.selectedImageId === selectedImageId
        ? selectedPagePositions(page.rows, page.selectedIds) : null;
      return { selectedPositions, selectedColors: null };
    }
    return computeSelectedPointOverlay({
      pointCount: positions.length / 3,
      positions,
      point3DIds: null,
      pointIdLookup: indexToPoint3DId,
      selectedPointIds: reconstruction?.imageToPoint3DIds.get(selectedImageId) ?? previewIds ?? EMPTY_SELECTION,
      highlightColor: UNUSED_HIGHLIGHT,
      includeColors: false,
    });
  }, [showSelectionHighlight, selectedImageId, positions, indexToPoint3DId, reconstruction, page, previewIds]);

  return {
    positions,
    precisePositions: rows?.precisePositions ?? geometry?.precisePositions ?? null,
    colors: pageColors ?? frame?.colors ?? null,
    sphere: rows ? pageSphere : geometry?.sphere ?? null,
    renderStage: pagedSource ? (page ? 'ready' : 'preview') : progressiveFrame?.stage ?? null,
    updatePointView,
    ...selectionOverlay,
    indexToPoint3DId,
    indexToPoint3DIdRef,
  };
}
