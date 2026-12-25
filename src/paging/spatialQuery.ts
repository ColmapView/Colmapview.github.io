import type { SpatialBatch } from './spatialTypes';
import type { Frustum } from './spatialFrustum';
import { copyRow, spatialRandom, type SpatialNode, type SpatialTree } from './spatialTree';

type Accept = ((record: DataView, offset: number) => boolean) | undefined;

function resizeResult(bytes: Uint8Array<ArrayBuffer>, length: number) {
  if (!bytes.length || !length) return new Uint8Array(length);
  if (typeof bytes.buffer.transferToFixedLength === 'function') {
    return new Uint8Array(bytes.buffer.transferToFixedLength(length));
  }
  if (length < bytes.length) return bytes.slice(0, length);
  const next = new Uint8Array(length);
  next.set(bytes);
  return next;
}

function finishResult(bytes: Uint8Array<ArrayBuffer>, used: number) {
  if (used === bytes.length) return bytes;
  // A caller can retain this result until the next camera update.
  return used * 2 <= bytes.length ? resizeResult(bytes, used) : bytes.subarray(0, used);
}

/** Rescan only when the index couldn't be stored. Reservoir sampling uses the
 * accepted population, so ordered files don't reduce to their first region. */
export async function scanSpatialView(batches: AsyncIterable<SpatialBatch>, stride: number,
  frustum: Frustum, limit: number, accept: Accept) {
  const random = spatialRandom();
  let eligible = 0;
  let bytes = new Uint8Array();
  let out = new DataView(bytes.buffer);
  for await (const { positions, records, radii } of batches) {
    const src = new DataView(records.buffer, records.byteOffset, records.byteLength);
    for (let i = 0, offset = 0; i < positions.length; i += 3, offset += stride) {
      const x = positions[i], y = positions[i + 1], z = positions[i + 2], r = radii?.[i / 3] ?? 0;
      if (!Number.isFinite(x + y + z + r) || r < 0) throw new Error('Invalid spatial position or radius.');
      if (!frustum.visible(x, y, z, r) || (accept && !accept(src, offset))) continue;
      const slot = ++eligible <= limit ? eligible - 1 : Math.floor(random() * eligible);
      if (slot >= limit) continue;
      if (slot * stride === bytes.length) {
        bytes = resizeResult(bytes, Math.min(limit, Math.max(1024, slot * 2)) * stride);
        out = new DataView(bytes.buffer);
      }
      copyRow(out, slot * stride, src, offset, stride);
    }
  }
  return finishResult(bytes, Math.min(eligible, limit) * stride);
}

interface Cursor {
  node: SpatialNode;
  inside: boolean;
  page: number;
  slot: number;
  order?: Uint32Array;
  children?: Cursor[];
}

/** One small permutation per page size class, not one index per source row. */
function pageOrder(count: number, orders: Map<number, Uint32Array>) {
  const length = 2 ** Math.ceil(Math.log2(count));
  let order = orders.get(length);
  if (!order) {
    const random = spatialRandom();
    order = new Uint32Array(length);
    for (let i = 0; i < length; i++) {
      const j = Math.floor(random() * (i + 1));
      order[i] = order[j];
      order[j] = i;
    }
    orders.set(length, order);
  }
  return order;
}

export async function querySpatialTree(tree: SpatialTree, frustum: Frustum, limit: number,
  accept: Accept, pause: () => Promise<void>) {
  function visible(nodes: SpatialNode[], inside: boolean) {
    const cursors: Cursor[] = [];
    for (const node of nodes) {
      const state = inside ? 1 : frustum.classify(node, node.radius);
      if (state >= 0) cursors.push({ node, inside: state === 1, page: 0, slot: 0 });
    }
    return cursors;
  }

  const roots = visible(tree.roots, false);
  if (!roots.length) return new Uint8Array();
  const { stride, pages, xyz, radius } = tree;
  const count = Math.min(limit, roots.reduce((sum, cursor) => sum + cursor.node.count, 0));
  // Intersecting root bounds only give an upper bound. A narrow view or a
  // selective filter may yield a handful of rows from a very large subtree.
  let capacity = !accept && roots.every(cursor => cursor.inside) ? count : 0;
  let bytes = new Uint8Array(capacity * stride);
  let out = new DataView(bytes.buffer);
  function grow(required: number) {
    capacity = Math.min(count, Math.max(required, pages.capacity, capacity * 2));
    bytes = resizeResult(bytes, capacity * stride);
    out = new DataView(bytes.buffer);
  }
  const scratch = {};
  const orders = new Map<number, Uint32Array>();
  let written = 0;

  async function visit(cursor: Cursor, target: number): Promise<boolean> {
    const { node, inside } = cursor;
    while (cursor.page < node.pages.length && written < target) {
      await pause();
      const page = node.pages[cursor.page];
      const src = pages.read(page, scratch);
      if (!cursor.slot && target - written < page.count) cursor.order = pageOrder(page.count, orders);
      const order = cursor.order;
      const end = order?.length ?? page.count;
      if (inside && !accept && !order && stride === pages.rowBytes) {
        if (written + page.count > capacity) grow(written + page.count);
        bytes.set(new Uint8Array(src.buffer, src.byteOffset, page.count * stride), written * stride);
        written += page.count;
        cursor.slot = end;
      } else {
        while (cursor.slot < end && written < target) {
          const slot = cursor.slot++;
          const i = order ? order[slot] : slot;
          if (i >= page.count) continue;
          const from = i * pages.rowBytes;
          if (!inside && !frustum.visible(tree.coordinate(src, from + xyz, 0), tree.coordinate(src, from + xyz, 1),
            tree.coordinate(src, from + xyz, 2), radius < 0 ? 0 : src.getFloat32(from + radius, true))) continue;
          if (accept && !accept(src, from)) continue;
          if (written === capacity) grow(written + 1);
          copyRow(out, written++ * stride, src, from, stride);
        }
      }
      if (cursor.slot < end) return true;
      cursor.slot = 0;
      cursor.order = undefined;
      cursor.page++;
    }
    if (cursor.page < node.pages.length) return true;
    if (!node.children.length) return false;
    if (written === target) return true;
    const children = cursor.children ??= visible(node.children, inside);
    await distribute(children, target);
    return children.length !== 0;
  }

  // Redistribute unfilled grants among surviving siblings. Cursors store only
  // offsets: a highly selective predicate can walk every page without pinning it.
  async function distribute(active: Cursor[], target: number, chunk = pages.capacity) {
    while (active.length && written < target) {
      let keep = 0;
      for (let i = 0; i < active.length; i++) {
        const cursor = active[i];
        // Children are spatially interleaved. Round grants up to whole pages
        // so a small residual visits a distributed subset, not one row per
        // disk page across the entire frontier.
        const left = target - written;
        const grant = Math.min(left, chunk * Math.ceil(left / (chunk * (active.length - i))));
        if (!grant || await visit(cursor, written + grant)) active[keep++] = cursor;
      }
      active.length = keep;
    }
  }

  // Preserve broad coverage across the at most eight root cells even when
  // the entire overview is smaller than a page.
  await distribute(roots, count, 1);
  return finishResult(bytes, written * stride);
}
