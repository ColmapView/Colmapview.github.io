// SPZ (Splat Packed Zipped) format loader
// Gzip compressed with fixed-point quantization
// Source: Niantic Labs (MIT License)
import { gunzipSync } from 'fflate';
import { decodeFixed24, decodeSmallestThree32Into, decodeSPZLogScale, decodeSPZSigmoidOpacity, decodeSPZColor, fromHalf, } from '../../codecs';
import { SH_C0 } from '../transforms';
const SPARK_SPZ_MAGIC = 0x5053474e; // "NGSP"
const SPARK_SPZ_SH_VECS = { 1: 3, 2: 8, 3: 15 };
const SPARK_SPZ_LOD_FLAG = 0x80;
const _spzLogScaleLut = new Float32Array(256);
const _spzOpacityLut = new Float32Array(256);
const _spzColorLut = new Float32Array(256);
const _sparkScaleLut = new Float32Array(256);
const _sparkSh0Lut = new Float32Array(256);
const _sparkOpacityLut1 = new Float32Array(256);
const _sparkOpacityLut2 = new Float32Array(256);
for (let i = 0; i < 256; i++) {
    _spzLogScaleLut[i] = decodeSPZLogScale(i);
    _spzOpacityLut[i] = decodeSPZSigmoidOpacity(i);
    _spzColorLut[i] = decodeSPZColor(i);
    _sparkScaleLut[i] = Math.exp(i / 16 - 10);
    _sparkSh0Lut[i] = (i / 255 - 0.5) / 0.15;
    _sparkOpacityLut1[i] = i / 255;
    _sparkOpacityLut2[i] = (i / 255) * 2;
}
const _sparkQuatTmp = new Float64Array(4);
/** Parse SPZ header from decompressed data (16 bytes) */
export function parseSPZHeader(data) {
    requireBytes(data, 0, 16, 'SPZ header');
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    return {
        magic: view.getUint32(0, true),
        version: view.getUint32(4, true),
        numPoints: view.getUint32(8, true),
        shDegree: view.getUint8(12),
        flags: view.getUint8(13),
        reserved: view.getUint16(14, true),
    };
}
/** Validate SPZ magic bytes ("SPZ\0") */
export function validateSPZMagic(header) {
    const magicStr = String.fromCharCode((header.magic) & 0xFF, (header.magic >> 8) & 0xFF, (header.magic >> 16) & 0xFF, (header.magic >> 24) & 0xFF);
    if (magicStr !== 'SPZ\0') {
        throw new Error(`Invalid SPZ magic: expected "SPZ\\0", got "${magicStr}"`);
    }
}
/** Parse Spark/Niantic NGSP SPZ header from decompressed data. */
export function parseSparkSPZHeader(data) {
    requireBytes(data, 0, 16, 'Spark SPZ header');
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    return {
        magic: view.getUint32(0, true),
        version: view.getUint32(4, true),
        numSplats: view.getUint32(8, true),
        shDegree: data[12],
        fractionalBits: data[13],
        flags: data[14],
        reserved: data[15],
    };
}
/** Decode SPZ positions from decompressed data */
export function decodeSPZPositions(data, count, offset, posScale, posBias) {
    requireBytes(data, offset, count * 9, 'SPZ positions');
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
        const base = offset + i * 9;
        positions[i * 3] = decodeFixed24(data, base, posScale, posBias);
        positions[i * 3 + 1] = decodeFixed24(data, base + 3, posScale, posBias);
        positions[i * 3 + 2] = decodeFixed24(data, base + 6, posScale, posBias);
    }
    return positions;
}
/** Decode SPZ rotations from decompressed data */
export function decodeSPZRotations(data, count, offset) {
    requireBytes(data, offset, count * 4, 'SPZ rotations');
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const rotations = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
        decodeSmallestThree32Into(view.getUint32(offset + i * 4, true), rotations, i * 4);
    }
    return rotations;
}
/** Decode SPZ scales from decompressed data */
export function decodeSPZScales(data, count, offset) {
    requireBytes(data, offset, count * 3, 'SPZ scales');
    const scales = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
        const base = offset + i * 3;
        scales[i * 3] = _spzLogScaleLut[data[base]];
        scales[i * 3 + 1] = _spzLogScaleLut[data[base + 1]];
        scales[i * 3 + 2] = _spzLogScaleLut[data[base + 2]];
    }
    return scales;
}
/** Decode SPZ opacities from decompressed data */
export function decodeSPZOpacities(data, count, offset) {
    requireBytes(data, offset, count, 'SPZ opacities');
    const opacities = new Float32Array(count);
    for (let i = 0; i < count; i++) {
        opacities[i] = _spzOpacityLut[data[offset + i]];
    }
    return opacities;
}
/** Decode SPZ SH0 (DC) from decompressed data */
export function decodeSPZSH0(data, count, offset) {
    requireBytes(data, offset, count * 3, 'SPZ SH0');
    const sh0 = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
        const base = offset + i * 3;
        sh0[i * 3] = _spzColorLut[data[base]];
        sh0[i * 3 + 1] = _spzColorLut[data[base + 1]];
        sh0[i * 3 + 2] = _spzColorLut[data[base + 2]];
    }
    return sh0;
}
/** Decode SPZ higher-order SH from decompressed data.
 * SPZ stores SH in interleaved order [R0,G0,B0, R1,G1,B1, ...] — color is the
 * inner (fastest-varying) axis, matching our GaussianCloud.shN layout.
 * (Confirmed against Niantic's splat-types.h reference implementation.) */
export function decodeSPZSHN(data, count, offset, shDegree) {
    if (shDegree === 0)
        return undefined;
    const numCoeffs = (shDegree + 1) * (shDegree + 1) - 1;
    const total = numCoeffs * 3;
    const shN = new Float32Array(count * total);
    for (let i = 0; i < count; i++) {
        const srcBase = offset + i * total;
        const dstBase = i * total;
        for (let j = 0; j < total; j++) {
            const byteOff = srcBase + j;
            if (byteOff < data.length) {
                shN[dstBase + j] = _spzColorLut[data[byteOff]];
            }
        }
    }
    return shN;
}
/** Load SPZ from decompressed Uint8Array */
export function loadSPZFromDecompressed(data) {
    const header = parseSPZHeader(data);
    if (header.magic === SPARK_SPZ_MAGIC) {
        return loadSparkSPZFromDecompressed(data);
    }
    validateSPZMagic(header);
    if (header.version < 1 || header.version > 3) {
        throw new Error(`Unsupported SPZ version: ${header.version}`);
    }
    if (header.shDegree > 3) {
        throw new Error(`Unsupported SPZ SH degree: ${header.shDegree}`);
    }
    const count = header.numPoints;
    const shDegree = header.shDegree;
    const posScale = 10.0;
    const posBias = 0.0;
    // Section offsets (header = 16 bytes)
    const HEADER_SIZE = 16;
    const posOffset = HEADER_SIZE;
    const rotOffset = posOffset + count * 9; // 3 × 3 bytes
    const scaleOffset = rotOffset + count * 4; // 1 × 4 bytes
    const opacOffset = scaleOffset + count * 3; // 3 × 1 byte
    const sh0Offset = opacOffset + count; // 1 × 1 byte
    const shNOffset = sh0Offset + count * 3; // 3 × 1 byte
    if (shDegree > 0) {
        const numCoeffs = (shDegree + 1) * (shDegree + 1) - 1;
        requireBytes(data, shNOffset, count * numCoeffs * 3, 'SPZ SH');
    }
    else {
        requireBytes(data, sh0Offset, count * 3, 'SPZ SH0');
    }
    const positions = decodeSPZPositions(data, count, posOffset, posScale, posBias);
    const rotations = decodeSPZRotations(data, count, rotOffset);
    const scales = decodeSPZScales(data, count, scaleOffset);
    const opacities = decodeSPZOpacities(data, count, opacOffset);
    const sh0 = decodeSPZSH0(data, count, sh0Offset);
    const shN = decodeSPZSHN(data, count, shNOffset, shDegree);
    return { count, positions, scales, rotations, opacities, sh0, shN, shDegree };
}
/** Load Spark/Niantic NGSP SPZ from decompressed gzip payload. */
export function loadSparkSPZFromDecompressed(data) {
    const header = parseSparkSPZHeader(data);
    if (header.magic !== SPARK_SPZ_MAGIC) {
        throw new Error(`Invalid Spark SPZ magic: 0x${header.magic.toString(16).padStart(8, '0')}`);
    }
    if (header.version < 1 || header.version > 3) {
        throw new Error(`Unsupported Spark SPZ version: ${header.version}`);
    }
    if (header.version >= 2 && header.fractionalBits > 30) {
        throw new Error(`Unsupported Spark SPZ fractionalBits: ${header.fractionalBits}`);
    }
    if (header.shDegree > 3) {
        throw new Error(`Unsupported SPZ SH degree: ${header.shDegree}`);
    }
    const count = header.numSplats;
    const shDegree = header.shDegree;
    const positions = new Float32Array(count * 3);
    const scales = new Float32Array(count * 3);
    const rotations = new Float32Array(count * 4);
    const opacities = new Float32Array(count);
    const sh0 = new Float32Array(count * 3);
    const shComponents = SPARK_SPZ_SH_VECS[shDegree] ? SPARK_SPZ_SH_VECS[shDegree] * 3 : 0;
    const shN = shComponents > 0 ? new Float32Array(count * shComponents) : undefined;
    let offset = 16;
    if (header.version === 1) {
        requireBytes(data, offset, count * 6, 'Spark SPZ centers');
        for (let i = 0; i < count; i++) {
            const src = offset + i * 6;
            positions[i * 3] = fromHalf(data[src] | (data[src + 1] << 8));
            positions[i * 3 + 1] = fromHalf(data[src + 2] | (data[src + 3] << 8));
            positions[i * 3 + 2] = fromHalf(data[src + 4] | (data[src + 5] << 8));
        }
        offset += count * 6;
    }
    else {
        requireBytes(data, offset, count * 9, 'Spark SPZ centers');
        const fixed = 2 ** header.fractionalBits;
        for (let i = 0; i < count; i++) {
            const src = offset + i * 9;
            positions[i * 3] = readI24LE(data, src) / fixed;
            positions[i * 3 + 1] = readI24LE(data, src + 3) / fixed;
            positions[i * 3 + 2] = readI24LE(data, src + 6) / fixed;
        }
        offset += count * 9;
    }
    requireBytes(data, offset, count, 'Spark SPZ opacities');
    const opacityLut = (header.flags & SPARK_SPZ_LOD_FLAG) !== 0 ? _sparkOpacityLut2 : _sparkOpacityLut1;
    for (let i = 0; i < count; i++)
        opacities[i] = opacityLut[data[offset + i]];
    offset += count;
    requireBytes(data, offset, count * 3, 'Spark SPZ RGB');
    for (let i = 0; i < count; i++) {
        const src = offset + i * 3;
        sh0[i * 3] = _sparkSh0Lut[data[src]];
        sh0[i * 3 + 1] = _sparkSh0Lut[data[src + 1]];
        sh0[i * 3 + 2] = _sparkSh0Lut[data[src + 2]];
    }
    offset += count * 3;
    requireBytes(data, offset, count * 3, 'Spark SPZ scales');
    for (let i = 0; i < count; i++) {
        const src = offset + i * 3;
        scales[i * 3] = _sparkScaleLut[data[src]];
        scales[i * 3 + 1] = _sparkScaleLut[data[src + 1]];
        scales[i * 3 + 2] = _sparkScaleLut[data[src + 2]];
    }
    offset += count * 3;
    const quatBytes = header.version === 3 ? 4 : 3;
    requireBytes(data, offset, count * quatBytes, 'Spark SPZ rotations');
    for (let i = 0; i < count; i++) {
        const src = offset + i * quatBytes;
        const dst = i * 4;
        if (header.version === 3) {
            decodeSparkSPZQuaternion32Into(data[src] | (data[src + 1] << 8) | (data[src + 2] << 16) | (data[src + 3] << 24), rotations, dst);
        }
        else {
            const x = data[src] / 127.5 - 1;
            const y = data[src + 1] / 127.5 - 1;
            const z = data[src + 2] / 127.5 - 1;
            const w = Math.sqrt(Math.max(0, 1 - x * x - y * y - z * z));
            const lenSq = w * w + x * x + y * y + z * z;
            if (lenSq > 1e-20) {
                const inv = 1 / Math.sqrt(lenSq);
                rotations[dst] = w * inv;
                rotations[dst + 1] = x * inv;
                rotations[dst + 2] = y * inv;
                rotations[dst + 3] = z * inv;
            }
            else {
                rotations[dst] = 1;
                rotations[dst + 1] = 0;
                rotations[dst + 2] = 0;
                rotations[dst + 3] = 0;
            }
        }
    }
    offset += count * quatBytes;
    if (shN && shComponents > 0) {
        requireBytes(data, offset, count * shComponents, 'Spark SPZ SH');
        for (let i = 0; i < count; i++) {
            const src = offset + i * shComponents;
            const dst = i * shComponents;
            for (let j = 0; j < shComponents; j++)
                shN[dst + j] = (data[src + j] - 128) / 128;
        }
        offset += count * shComponents;
    }
    const metadata = {
        format: 'spz',
        provider: 'spark',
        version: header.version,
        fractionalBits: header.fractionalBits,
        flags: header.flags,
    };
    if ((header.flags & SPARK_SPZ_LOD_FLAG) !== 0) {
        requireBytes(data, offset, count * 6, 'Spark SPZ LOD extension');
        metadata.sparkSpz = {
            childCount: readU16Section(data, offset, count),
            childStart: readU32Section(data, offset + count * 2, count),
        };
    }
    return { count, positions, scales, rotations, opacities, sh0, shN, shDegree, metadata };
}
/** Load SPZ from gzip-compressed ArrayBuffer */
export function loadSPZFromBuffer(compressed) {
    let data;
    try {
        data = gunzipSync(new Uint8Array(compressed));
    }
    catch {
        throw new Error('Failed to decompress SPZ file — invalid gzip');
    }
    return loadSPZFromDecompressed(data);
}
/** Load SPZ from File, ArrayBuffer, or URL */
export async function loadSPZ(source) {
    let buffer;
    if (typeof source === 'string') {
        const response = await fetch(source);
        if (!response.ok)
            throw new Error(`Failed to fetch SPZ: ${response.statusText}`);
        buffer = await response.arrayBuffer();
    }
    else if (source instanceof File) {
        buffer = await source.arrayBuffer();
    }
    else {
        buffer = source;
    }
    return loadSPZFromBuffer(buffer);
}
function readI24LE(data, offset) {
    let value = data[offset] | (data[offset + 1] << 8) | (data[offset + 2] << 16);
    if (value & 0x800000)
        value |= 0xff000000;
    return value;
}
function decodeSparkSPZQuaternion32Into(packed, out, offset) {
    const largestIndex = packed >>> 30;
    let remaining = packed;
    const valueMask = (1 << 9) - 1;
    const maxValue = Math.SQRT1_2;
    const q = _sparkQuatTmp;
    let sumSquares = 0;
    for (let j = 3; j >= 0; j--) {
        if (j === largestIndex)
            continue;
        const value = remaining & valueMask;
        const sign = (remaining >>> 9) & 1;
        remaining >>>= 10;
        const component = maxValue * (value / valueMask) * (sign ? -1 : 1);
        q[j] = component;
        sumSquares += component * component;
    }
    q[largestIndex] = Math.sqrt(Math.max(0, 1 - sumSquares));
    const x = q[0], y = q[1], z = q[2], w = q[3];
    const lenSq = w * w + x * x + y * y + z * z;
    if (lenSq > 1e-20) {
        const inv = 1 / Math.sqrt(lenSq);
        out[offset] = w * inv;
        out[offset + 1] = x * inv;
        out[offset + 2] = y * inv;
        out[offset + 3] = z * inv;
    }
    else {
        out[offset] = 1;
        out[offset + 1] = 0;
        out[offset + 2] = 0;
        out[offset + 3] = 0;
    }
}
function readU16Section(data, offset, count) {
    const view = new DataView(data.buffer, data.byteOffset + offset, count * 2);
    const out = new Uint16Array(count);
    for (let i = 0; i < count; i++)
        out[i] = view.getUint16(i * 2, true);
    return out;
}
function readU32Section(data, offset, count) {
    const view = new DataView(data.buffer, data.byteOffset + offset, count * 4);
    const out = new Uint32Array(count);
    for (let i = 0; i < count; i++)
        out[i] = view.getUint32(i * 4, true);
    return out;
}
function requireBytes(data, offset, length, label) {
    if (offset + length > data.byteLength) {
        throw new Error(`Incomplete ${label}: expected ${length} bytes at ${offset}, got ${data.byteLength - offset}`);
    }
}
