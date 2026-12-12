const littleEndian = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1;

/** Sorted IDs need no index. Duplicate IDs must select every matching row. */
export function buildPointIdOrder(ids: BigUint64Array): Uint32Array | null | 'duplicates' {
  let previous = ids[0];
  for (let i = 1; i < ids.length; i++) {
    const id = ids[i];
    if (id === previous) return 'duplicates';
    if (id < previous) return sortPointIds(ids);
    previous = id;
  }
  return null;
}

// Stable byte-wise radix sort of row indices, not the source IDs. Avoid
// O(N log N) bigint comparisons and boxing a JS array of millions of rows.
function sortPointIds(ids: BigUint64Array): Uint32Array | 'duplicates' {
  const bytes = new Uint8Array(ids.buffer, ids.byteOffset, ids.byteLength);
  const stride = ids.BYTES_PER_ELEMENT;
  let order = new Uint32Array(ids.length);
  let scratch = new Uint32Array(ids.length);
  const counts = new Uint32Array(256);
  for (let i = 0; i < ids.length; i++) order[i] = i;

  for (let pass = 0; pass < stride; pass++) {
    const byte = littleEndian ? pass : stride - 1 - pass;
    counts.fill(0);
    for (let i = byte; i < bytes.length; i += stride) counts[bytes[i]]++;
    if (counts[bytes[byte]] === ids.length) continue;

    let offset = 0;
    for (let i = 0; i < counts.length; i++) {
      const size = counts[i];
      counts[i] = offset;
      offset += size;
    }
    for (let i = 0; i < order.length; i++) {
      const row = order[i];
      scratch[counts[bytes[row * stride + byte]]++] = row;
    }
    const swap = order;
    order = scratch;
    scratch = swap;
  }

  let previous = ids[order[0]];
  for (let i = 1; i < order.length; i++) {
    const id = ids[order[i]];
    if (id === previous) return 'duplicates';
    previous = id;
  }
  return order;
}
