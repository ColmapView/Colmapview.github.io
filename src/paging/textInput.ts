import { parseColmapBigIntToken, parseColmapIntegerToken, parseColmapNumberToken } from '../parsers/colmapTextTokens';
import { COLMAP_INVALID_POINT3D_ID } from '../parsers/colmapWriterUtils';
import { parseImagePose, parseObservationCoordinate } from '../parsers/images';
import {
  assertDeclaredColmapTextSchema, isPhotometricImagesText, isPhotometricPointsText, PHOTOMETRIC_COLMAP_WARNING,
} from '../parsers/photometricColmap';
import { NativeWriter, readWindow, WINDOW_BYTES, type ModelStorage } from './normalizationIO';

interface RowPart { text: string; last: boolean }

/** Yield synchronously iterable blocks, not a promise per row. A pose fits in
 * one window. Tracks, observations and PLY lists can span arbitrarily many;
 * split them only between tokens. Preserve empty observation rows and CRLF. */
export async function* textBlocks(file: File, signal: AbortSignal, source: ((prefix: string) => void) | { first: ArrayBuffer; offset: number }) {
  const decoder = new TextDecoder();
  const header = typeof source === 'function' ? source : undefined;
  let carry = '', skipLF = false, comment = false;
  function* split(text: string, eof: boolean): Generator<RowPart> {
    let start = skipLF && text.startsWith('\n') ? 1 : 0;
    skipLF = text.endsWith('\r');
    const newline = /\r\n?|\n/g;
    newline.lastIndex = start;
    let match: RegExpExecArray | null;
    while ((match = newline.exec(text))) {
      yield { text: comment ? '' : text.slice(start, match.index), last: true };
      start = newline.lastIndex;
      comment = false;
    }
    if (start === text.length || comment) return;
    const tail = text.slice(start);
    if (eof) { yield { text: tail, last: true }; return; }
    if (header && tail.trimStart().startsWith('#')) { comment = true; return; }
    if (tail.length <= WINDOW_BYTES) { carry = tail; return; }
    let cut = tail.length;
    while (cut && !/\s/.test(tail[cut - 1])) cut--;
    if (!cut || tail.length - cut > WINDOW_BYTES) throw new Error(`Oversized token in ${file.name}.`);
    carry = tail.slice(cut);
    yield { text: tail.slice(0, cut), last: false };
  }
  for (let start = 0; start < file.size;) {
    const buffer = !start && typeof source !== 'function' ? source.first : await readWindow(file, start, signal);
    const bytes = !start && typeof source !== 'function' ? new Uint8Array(buffer, source.offset) : buffer;
    const eof = start + buffer.byteLength === file.size;
    const text = carry + decoder.decode(bytes, { stream: !eof });
    carry = '';
    if (!start) header?.(text);
    yield split(text, eof);
    start += buffer.byteLength;
  }
}

const unsigned = { min: 0 };
const color = { min: 0, max: 255 };

function pointId(token: string): bigint | null {
  const id = parseColmapBigIntToken(token);
  if (id === null) return null;
  if (id < -0x8000000000000000n || id > COLMAP_INVALID_POINT3D_ID) {
    throw new Error('Point ID is outside the COLMAP uint64 range.');
  }
  // Earlier text exports printed high-bit IDs as signed int64. Recover the
  // native bits, including the all-ones sentinel for an unmatched feature.
  return id < 0n ? BigInt.asUintN(64, id) : id;
}

function writePointHeader(out: NativeWriter, fields: string[], rgb: number): boolean {
  const id = pointId(fields[0]);
  const x = parseColmapNumberToken(fields[1]), y = parseColmapNumberToken(fields[2]), z = parseColmapNumberToken(fields[3]);
  const r = parseColmapIntegerToken(fields[rgb], color), g = parseColmapIntegerToken(fields[rgb + 1], color);
  const b = parseColmapIntegerToken(fields[rgb + 2], color), error = parseColmapNumberToken(fields[rgb + 3]);
  if (id === null || x === null || y === null || z === null || r === null || g === null || b === null || error === null) return false;
  out.point(id, x, y, z, r, g, b, error);
  return true;
}

export async function normalizeTextPoints(file: File, storage: ModelStorage, warnings: string[]) {
  const out = new NativeWriter(storage), fields: string[] = [], token = /\S+/g;
  let rgb = 4, count = 0, skipped = 0, field = 0, countAt = -1, tracks = 0, imageId: number | null = null;
  const blocks = textBlocks(file, storage.signal, prefix => {
    assertDeclaredColmapTextSchema(prefix, 'points3D');
    if (isPhotometricPointsText(prefix)) { rgb = 8; warnings.push(PHOTOMETRIC_COLMAP_WARNING); }
  });
  for await (const rows of blocks) {
    for (const { text, last } of rows) {
      if (!field && text.trimStart().startsWith('#')) continue;
      token.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = token.exec(text))) {
        const word = match[0];
        if (field < rgb + 4) {
          fields[field++] = word;
          if (field === rgb + 4) {
            if (out.remaining < 51) await out.flush();
            if (!writePointHeader(out, fields, rgb)) break;
            countAt = out.position - 8;
            count++;
          }
        } else if (countAt < 0) break;
        else if (field++ % 2 === 0) imageId = parseColmapIntegerToken(word, unsigned);
        else {
          const index = parseColmapIntegerToken(word, unsigned);
          if (imageId === null || index === null) { skipped++; continue; }
          if (imageId > 0xffffffff || index > 0xffffffff) throw new Error('Track element exceeds the COLMAP uint32 range.');
          if (out.remaining < 8) await out.flush();
          out.view.setUint32(out.used, imageId, true);
          out.view.setUint32(out.used + 4, index, true);
          out.used += 8; tracks++;
        }
      }
      if (!last) continue;
      if (countAt >= 0 && tracks) {
        const patch = out.count(countAt, tracks);
        if (patch) await patch;
      }
      if (field && (countAt < 0 || field % 2)) skipped++;
      field = tracks = 0;
      countAt = -1;
    }
  }
  if (skipped && !count) throw new Error('No valid 3D points were recognized in points3D.txt. Check the text schema.');
  if (skipped) warnings.push(`Skipped ${skipped.toLocaleString()} malformed points or track elements in points3D.txt.`);
  return out.finish('points3D.bin', count);
}

export async function normalizeTextImages(file: File, storage: ModelStorage, warnings: string[], cameraOnly: boolean, detach: boolean) {
  const out = new NativeWriter(storage), encoder = new TextEncoder(), token = /\S+/g;
  let photometric = false, images = 0, skipped = 0, detached = 0, countAt = -1, observations = 0;
  let part = false, field = 0, x: number | null = null, y: number | null = null;
  const blocks = textBlocks(file, storage.signal, prefix => {
    assertDeclaredColmapTextSchema(prefix, 'images');
    photometric = isPhotometricImagesText(prefix);
    if (photometric && !warnings.includes(PHOTOMETRIC_COLMAP_WARNING)) warnings.push(PHOTOMETRIC_COLMAP_WARNING);
  });
  for await (const rows of blocks) {
    for (const { text, last } of rows) {
      if (!part && last && (!text.trim() || text.trimStart().startsWith('#'))) { countAt = -1; continue; }
      if (!part && last) {
        const pose = parseImagePose(text, photometric, countAt >= 0);
        if (pose) {
          if (pose.imageId > 0xffffffff || pose.cameraId > 0xffffffff) throw new Error('Image or camera ID exceeds the COLMAP uint32 range.');
          const name = encoder.encode(pose.name);
          if (!name.length || name.includes(0) || name.length + 73 > WINDOW_BYTES) throw new Error('Invalid or oversized image name.');
          if (out.remaining < name.length + 73) await out.flush();
          const p = out.used, v = out.view;
          v.setUint32(p, pose.imageId, true);
          for (let i = 0; i < 4; i++) v.setFloat64(p + 4 + i * 8, pose.qvec[i], true);
          for (let i = 0; i < 3; i++) v.setFloat64(p + 36 + i * 8, pose.tvec[i], true);
          v.setUint32(p + 60, pose.cameraId, true);
          out.bytes.set(name, p + 64);
          v.setUint8(p + 64 + name.length, 0);
          v.setBigUint64(p + 65 + name.length, 0n, true);
          out.used += name.length + 73;
          countAt = out.position - 8;
          images++;
          continue;
        }
      }
      if (countAt < 0) {
        if (!last) throw new Error('Oversized image pose in images.txt.');
        skipped++; continue;
      }
      part = !last;
      if (!cameraOnly) {
        const stride = photometric ? 4 : 3;
        token.lastIndex = 0;
        let match: RegExpExecArray | null;
        while ((match = token.exec(text))) {
          const column = field++ % stride;
          if (column === 0) x = parseObservationCoordinate(match[0]);
          else if (column === 1) y = parseObservationCoordinate(match[0]);
          else if (column === stride - 1) {
            const id = pointId(match[0]);
            if (x === null || y === null || id === null) throw new Error(`Malformed feature ${observations} in images.txt.`);
            if (detach && id !== COLMAP_INVALID_POINT3D_ID) detached++;
            if (out.remaining < 24) await out.flush();
            out.view.setFloat64(out.used, x, true); out.view.setFloat64(out.used + 8, y, true);
            out.view.setBigUint64(out.used + 16, detach ? COLMAP_INVALID_POINT3D_ID : id, true);
            out.used += 24; observations++;
          }
        }
        if (last && field % stride) throw new Error(`Incomplete feature ${observations} in images.txt.`);
      }
      if (!last) continue;
      if (observations) {
        const patch = out.count(countAt, observations);
        if (patch) await patch;
      }
      countAt = -1;
      field = observations = 0;
    }
  }
  if (!images && skipped) throw new Error('No valid image poses were recognized in images.txt. Check the text schema and camera IDs; convert custom formats to COLMAP first.');
  if (skipped) warnings.push(`Skipped ${skipped.toLocaleString()} malformed poses in images.txt.`);
  return { file: await out.finish('images.bin', images), detached };
}
