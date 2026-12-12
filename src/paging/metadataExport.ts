import type { MetadataBlock } from '../parsers/colmapWriterUtils';

const BLOCK_ROWS = 4096;
const encoder = new TextEncoder();

/** Keep small camera tables transferable. Larger tables reuse the same COLMAP
 * writers but visit only a bounded group of cameras, sensors or frame mappings. */
export function metadataOutput<T>(rows: Map<number, T>, write: (rows: Map<number, T>, block?: MetadataBlock) => string | ArrayBuffer,
  children?: (row: T) => number): Uint8Array | Generator<Uint8Array> {
  const encode = (block?: MetadataBlock) => {
    const output = write(rows, block);
    return typeof output === 'string' ? encoder.encode(output) : new Uint8Array(output);
  };
  let records = rows.size;
  if (children && records <= BLOCK_ROWS) {
    for (const row of rows.values()) {
      records += children(row);
      if (records > BLOCK_ROWS) break;
    }
  }
  if (records <= BLOCK_ROWS) return encode();

  function* chunks() {
    const ids: number[] = [];
    let header = true, used = 0;
    for (const [id, row] of rows) {
      const count = children?.(row) ?? 0;
      if (used && used + 1 + count > BLOCK_ROWS) {
        yield encode({ ids, header });
        header = false;
        ids.length = 0;
        used = 0;
      }
      if (count >= BLOCK_ROWS) {
        for (let start = 0; start < count; start += BLOCK_ROWS) {
          yield encode({ ids: [id], header, childStart: start, childEnd: Math.min(count, start + BLOCK_ROWS) });
          header = false;
        }
      } else {
        ids.push(id);
        used += 1 + count;
      }
    }
    if (ids.length) yield encode({ ids, header });
  }
  return chunks();
}
