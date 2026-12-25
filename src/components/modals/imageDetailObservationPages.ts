import { yieldToMain } from '../../dataset/importers/yieldToMain';
import { VIZ_COLORS } from '../../theme';
import { UNMATCHED_POINT3D_ID, type Image, type Point2D } from '../../types/colmap';
import { MAX_OBSERVATION_PAGE } from '../../reconstruction/reconstructionProtocol';
import type { ReconstructionSnapshot } from '../../reconstruction/reconstructionService';
import {
  drawCircle, getMatchLineEndpoints,
  type DrawKeypointsOptions, type DrawMatchLinesOptions, type ImageDetailCanvasContext,
} from './imageDetailCanvasDrawing';

export interface ImageObservationStream {
  source: Pick<ReconstructionSnapshot, 'observationPage'>;
  image: Image;
  matchedImage: Image | null;
  matchCount: number;
}

type OverlayContext = ImageDetailCanvasContext & Pick<CanvasRenderingContext2D, 'globalCompositeOperation'>;
const PAINT_BATCH = 2048;

function isTracked(id: bigint) {
  return id !== UNMATCHED_POINT3D_ID && id !== 0xffffffffffffffffn;
}

async function* observationPages(
  source: ImageObservationStream['source'], image: Image, signal: AbortSignal
) {
  const total = image.numPoints2D ?? image.points2D.length;
  for (let first = 0; first < total && !signal.aborted; first += MAX_OBSERVATION_PAGE) {
    const count = Math.min(MAX_OBSERVATION_PAGE, total - first);
    const points = await source.observationPage(image.imageId, first, count, signal);
    if (signal.aborted) return;
    if (points.length !== count) throw new Error(`Incomplete observation page for image ${image.imageId}`);
    yield points;
  }
}

/** Append directly to the canvas; the modal never retains an array for the whole image. */
export async function paintKeypointPages(
  ctx: OverlayContext, { source, image }: ImageObservationStream,
  { camera, imageWidth, imageHeight, showPoints2D, showPoints3D }: Omit<DrawKeypointsOptions, 'points2D'>,
  signal: AbortSignal
) {
  if (!showPoints2D && !showPoints3D) return;
  const scaleX = imageWidth / camera.width;
  const scaleY = imageHeight / camera.height;
  for await (const points of observationPages(source, image, signal)) {
    // Keep I/O windows large (a GLOMAP lookup may require a track scan), but
    // yield between short paint batches so navigation can cancel the old view.
    for (let first = 0; first < points.length; first += PAINT_BATCH) {
      if (first) await yieldToMain();
      if (signal.aborted) return;
      const end = Math.min(first + PAINT_BATCH, points.length);
      // Later untracked features must not cover triangulated ones from earlier pages.
      for (let pass = showPoints2D ? 0 : 1; pass < 2; pass++) {
        const tracked = pass === 1;
        ctx.globalCompositeOperation = tracked ? 'source-over' : 'destination-over';
        ctx.fillStyle = tracked && showPoints3D ? VIZ_COLORS.point.untriangulated : VIZ_COLORS.point.triangulated;
        ctx.beginPath();
        for (let i = first; i < end; i++) {
          const point = points[i];
          if (isTracked(point.point3DId) !== tracked) continue;
          const x = point.xy[0] * scaleX, y = point.xy[1] * scaleY;
          ctx.moveTo(x + 2, y);
          ctx.arc(x, y, 2, 0, Math.PI * 2);
        }
        ctx.fill();
      }
    }
  }
}

/** A merged COLMAP track may have several features in the same image. Like buildMatchLines,
 * emit every primary feature and use the last matching feature in the other image. */
export async function paintMatchPages(
  ctx: ImageDetailCanvasContext, markers: ImageDetailCanvasContext,
  { source, image, matchedImage }: ImageObservationStream,
  layout: DrawMatchLinesOptions['layout'], signal: AbortSignal
) {
  if (!matchedImage) return;
  const singlePage = (matchedImage.numPoints2D ?? matchedImage.points2D.length) <= MAX_OBSERVATION_PAGE;
  const lookup = new Map<bigint, Point2D['xy'] | null>();
  // The common case reads each image just once. When both are oversized, retain
  // only the current primary window's IDs while scanning the second image.
  for await (const primary of observationPages(source, image, signal)) {
    if (signal.aborted) return;
    if (!singlePage) {
      lookup.clear();
      for (const { point3DId } of primary) {
        if (isTracked(point3DId)) lookup.set(point3DId, null);
      }
      if (lookup.size === 0) continue;
    }
    if (!singlePage || lookup.size === 0) {
      for await (const other of observationPages(source, matchedImage, signal)) {
        if (signal.aborted) return;
        for (const { point3DId, xy } of other) {
          if (isTracked(point3DId) && (singlePage || lookup.has(point3DId))) lookup.set(point3DId, xy);
        }
      }
      if (signal.aborted || lookup.size === 0) return;
    }

    ctx.strokeStyle = markers.fillStyle = VIZ_COLORS.point.triangulated;
    ctx.lineWidth = 1;
    let drawn = 0;
    for (const { point3DId, xy } of primary) {
      const match = lookup.get(point3DId);
      if (!match) continue;
      if (drawn === PAINT_BATCH) {
        await yieldToMain();
        if (signal.aborted) return;
        drawn = 0;
      }
      const { x1, y1, x2, y2 } = getMatchLineEndpoints(xy, match, layout);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      drawCircle(markers, x1, y1, 2);
      drawCircle(markers, x2, y2, 2);
      drawn++;
    }
  }
}
