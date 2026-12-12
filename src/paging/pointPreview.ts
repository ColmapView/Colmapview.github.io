import type { PagedModel } from './pagedReconstruction';
import type { PointBatch } from './pointFile';
import { MAX_PREVIEW_POINTS } from './policy';
import { previewOrdinal } from './previewOrdinal';

// Dense tracks must never shrink the geometry used for floor estimation.
// On overflow, leave all highlighting to the exact selected-image page query.
const MEMBERSHIP_LIMIT = 2 ** 18;

export class PointPreview {
  readonly columns;
  readonly membership = new Map<number, Set<bigint>>();
  private next = 0;
  private references = 0;

  constructor(model: PagedModel) {
    const count = Math.min(model.count, MAX_PREVIEW_POINTS);
    this.columns = {
      positions: new Float32Array(count * 3), precisePositions: new Float64Array(count * 3), colors: new Float32Array(count * 3),
      errors: new Float32Array(count), trackLengths: new Uint32Array(count), point3DIds: new BigUint64Array(count),
    };
  }

  sample(model: PagedModel, batch: PointBatch): void {
    const { positions, precisePositions, colors, errors, trackLengths, point3DIds } = this.columns;
    while (this.next < point3DIds.length) {
      const i = previewOrdinal(this.next, model.count, point3DIds.length) - batch.first;
      if (i >= batch.count) break;
      const row = this.next++, id = batch.ids[i];
      for (let c = 0; c < 3; c++) {
        const value = batch.xyz[i * 3 + c];
        precisePositions[row * 3 + c] = value;
        positions[row * 3 + c] = value;
        colors[row * 3 + c] = batch.rgb[i * 3 + c] / 255;
      }
      point3DIds[row] = id;
      errors[row] = batch.errors[i];
      const start = batch.offsets[i], end = batch.offsets[i + 1];
      trackLengths[row] = end - start;
      if (this.references > MEMBERSHIP_LIMIT) continue;
      for (let t = start; t < end; t++) {
        const image = batch.imageIds[t];
        if (!model.data.images.has(image)) continue;
        let ids = this.membership.get(image);
        if (!ids) this.membership.set(image, ids = new Set());
        const before = ids.size;
        ids.add(id);
        if (ids.size !== before && ++this.references > MEMBERSHIP_LIMIT) {
          this.membership.clear();
          break;
        }
      }
    }
  }
}
