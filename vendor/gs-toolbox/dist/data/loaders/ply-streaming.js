// Streaming PLY loader with progressive loading support
import { parsePLYHeader, isCompressedPLY } from './ply';
import { sigmoid } from '../transforms';
const _isLittleEndian = (() => {
    const b = new ArrayBuffer(4);
    new Uint32Array(b)[0] = 1;
    return new Uint8Array(b)[0] === 1;
})();
/**
 * Load PLY with streaming — calls onChunk as data arrives.
 *
 * Only supports URL sources (File/ArrayBuffer are already in memory).
 * Only supports standard (non-compressed) PLY format for streaming.
 *
 * @param source - URL to fetch
 * @param options - Streaming options with onChunk callback
 * @returns Complete GaussianCloud when done
 */
export async function loadPLYStreaming(source, options) {
    const chunkSize = options?.chunkSize ?? 10000;
    const response = await fetch(source);
    if (!response.ok)
        throw new Error(`Failed to fetch PLY: ${response.statusText}`);
    if (!response.body) {
        throw new Error('ReadableStream not available — cannot stream');
    }
    const reader = response.body.getReader();
    const chunks = [];
    let totalBytes = 0;
    // Phase 1: Read enough data to parse the header
    let header = null;
    let headerBuffer = null;
    const headerDecoder = new TextDecoder();
    while (!header) {
        const { done, value } = await reader.read();
        if (done)
            throw new Error('Unexpected end of stream before PLY header');
        chunks.push(value);
        totalBytes += value.length;
        // Try to parse header from accumulated bytes once full end_header\r?\n arrives
        const accumulated = concatChunks(chunks, totalBytes);
        const text = headerDecoder.decode(accumulated.subarray(0, Math.min(16384, accumulated.length)));
        if (/^end_header\r?\n/m.test(text)) {
            const tempBuffer = accumulated.buffer.slice(accumulated.byteOffset, accumulated.byteOffset + accumulated.byteLength);
            header = parsePLYHeader(tempBuffer);
            headerBuffer = accumulated;
        }
        else if (accumulated.length >= 16384) {
            throw new Error('PLY header exceeds maximum supported size (16384 bytes)');
        }
    }
    if (header.format !== 'binary_little_endian') {
        throw new Error(`Unsupported PLY format for streaming: ${header.format}`);
    }
    if (isCompressedPLY(header)) {
        throw new Error('Streaming not supported for compressed PLY. Use loadPLY() instead.');
    }
    const { vertexCount, properties, headerLength } = header;
    const propMap = new Map();
    for (const p of properties)
        propMap.set(p.name, p);
    const stride = properties.reduce((sum, p) => sum + p.size, 0);
    if (vertexCount > 0 && stride <= 0) {
        throw new Error('Invalid PLY vertex stride: expected > 0');
    }
    // Determine SH degree
    let shDegree = 0;
    if (propMap.has('f_rest_0'))
        shDegree = 1;
    if (propMap.has('f_rest_9'))
        shDegree = 2;
    if (propMap.has('f_rest_24'))
        shDegree = 3;
    const numSHCoeffs = shDegree > 0 ? (shDegree + 1) ** 2 - 1 : 0;
    // Pre-allocate full-size typed arrays
    const positions = new Float32Array(vertexCount * 3);
    const scales = new Float32Array(vertexCount * 3);
    const rotations = new Float32Array(vertexCount * 4);
    const opacities = new Float32Array(vertexCount);
    const sh0 = new Float32Array(vertexCount * 3);
    const shN = numSHCoeffs > 0 ? new Float32Array(vertexCount * numSHCoeffs * 3) : undefined;
    // Property references
    const px = propMap.get('x'), py = propMap.get('y'), pz = propMap.get('z');
    const sx = propMap.get('scale_0'), sy = propMap.get('scale_1'), sz = propMap.get('scale_2');
    const rw = propMap.get('rot_0'), rx = propMap.get('rot_1');
    const ry = propMap.get('rot_2'), rz = propMap.get('rot_3');
    const opac = propMap.get('opacity');
    const dc0 = propMap.get('f_dc_0'), dc1 = propMap.get('f_dc_1'), dc2 = propMap.get('f_dc_2');
    // Precompute SH property offsets/types once outside the vertex loop
    const shTotal = numSHCoeffs * 3;
    const shOffsets = new Int32Array(shTotal);
    const shTypes = new Array(shTotal);
    for (let j = 0; j < numSHCoeffs; j++) {
        const rProp = propMap.get(`f_rest_${j}`);
        const gProp = propMap.get(`f_rest_${j + numSHCoeffs}`);
        const bProp = propMap.get(`f_rest_${j + numSHCoeffs * 2}`);
        const dst = j * 3;
        shOffsets[dst] = rProp ? rProp.offset : -1;
        shOffsets[dst + 1] = gProp ? gProp.offset : -1;
        shOffsets[dst + 2] = bProp ? bProp.offset : -1;
        shTypes[dst] = rProp ? rProp.type : '';
        shTypes[dst + 1] = gProp ? gProp.type : '';
        shTypes[dst + 2] = bProp ? bProp.type : '';
    }
    // The cloud object is returned to onChunk callbacks with increasing count
    const cloud = {
        count: 0,
        positions, scales, rotations, opacities, sh0, shN, shDegree,
    };
    // Phase 2: Stream vertex data (skip preceding non-vertex elements across chunk boundaries)
    const allFloat32 = _isLittleEndian && stride > 0 && (stride & 3) === 0
        && properties.every(p => (p.type === 'float' || p.type === 'float32') && (p.offset & 3) === 0);
    const strideF = stride >>> 2;
    const pxF = px ? px.offset >>> 2 : -1, pyF = py ? py.offset >>> 2 : -1, pzF = pz ? pz.offset >>> 2 : -1;
    const sxF = sx ? sx.offset >>> 2 : -1, syF = sy ? sy.offset >>> 2 : -1, szF = sz ? sz.offset >>> 2 : -1;
    const rwF = rw ? rw.offset >>> 2 : -1, rxF = rx ? rx.offset >>> 2 : -1, ryF = ry ? ry.offset >>> 2 : -1, rzF = rz ? rz.offset >>> 2 : -1;
    const opacF = opac ? opac.offset >>> 2 : -1;
    const dc0F = dc0 ? dc0.offset >>> 2 : -1, dc1F = dc1 ? dc1.offset >>> 2 : -1, dc2F = dc2 ? dc2.offset >>> 2 : -1;
    const shFOffsets = new Int32Array(shTotal);
    for (let k = 0; k < shTotal; k++) {
        shFOffsets[k] = shOffsets[k] >= 0 ? shOffsets[k] >>> 2 : -1;
    }
    const f32BatchRows = allFloat32 ? Math.max(1, Math.floor(65536 / stride)) : 0;
    const f32Scratch = allFloat32 ? new Uint8Array(f32BatchRows * stride) : null;
    const f32ScratchView = f32Scratch ? new Float32Array(f32Scratch.buffer) : null;

    let loadedVertices = 0;
    let lastChunkNotify = 0;
    const vertexStart = header.vertexByteOffset ?? headerLength;
    let skipRemaining = Math.max(0, vertexStart - headerLength);
    let pendingBytes = headerBuffer.subarray(Math.min(headerLength, headerBuffer.length));
    if (skipRemaining > 0 && pendingBytes.length > 0) {
        const skipped = Math.min(skipRemaining, pendingBytes.length);
        pendingBytes = pendingBytes.subarray(skipped);
        skipRemaining -= skipped;
    }
    let reading = true;
    while (reading) {
        if (skipRemaining > 0) {
            const skipped = Math.min(skipRemaining, pendingBytes.length);
            pendingBytes = pendingBytes.subarray(skipped);
            skipRemaining -= skipped;
        }
        const availableVertices = skipRemaining > 0 || stride <= 0
            ? 0
            : Math.min(Math.floor(pendingBytes.length / stride), vertexCount - loadedVertices);
        if (allFloat32 && availableVertices > 0) {
            const aligned = (pendingBytes.byteOffset & 3) === 0;
            const directF32 = aligned ? new Float32Array(pendingBytes.buffer, pendingBytes.byteOffset, availableVertices * strideF) : null;
            for (let start = 0; start < availableVertices; start += f32BatchRows) {
                const rows = Math.min(f32BatchRows, availableVertices - start);
                let f32;
                let baseStart;
                if (directF32) {
                    f32 = directF32;
                    baseStart = start;
                }
                else {
                    f32Scratch.set(pendingBytes.subarray(start * stride, (start + rows) * stride));
                    f32 = f32ScratchView;
                    baseStart = 0;
                }
                for (let v = 0; v < rows; v++) {
                    const i = loadedVertices + start + v;
                    const base = (baseStart + v) * strideF;
                    positions[i * 3] = pxF >= 0 ? f32[base + pxF] : 0;
                    positions[i * 3 + 1] = pyF >= 0 ? f32[base + pyF] : 0;
                    positions[i * 3 + 2] = pzF >= 0 ? f32[base + pzF] : 0;
                    scales[i * 3] = Math.exp(sxF >= 0 ? f32[base + sxF] : 0);
                    scales[i * 3 + 1] = Math.exp(syF >= 0 ? f32[base + syF] : 0);
                    scales[i * 3 + 2] = Math.exp(szF >= 0 ? f32[base + szF] : 0);
                    let qw = rwF >= 0 ? f32[base + rwF] : 0;
                    let qx = rxF >= 0 ? f32[base + rxF] : 0;
                    let qy = ryF >= 0 ? f32[base + ryF] : 0;
                    let qz = rzF >= 0 ? f32[base + rzF] : 0;
                    const qlen = Math.sqrt(qw * qw + qx * qx + qy * qy + qz * qz);
                    if (qlen > 0) {
                        const inv = 1 / qlen;
                        qw *= inv;
                        qx *= inv;
                        qy *= inv;
                        qz *= inv;
                    }
                    else {
                        qw = 1;
                        qx = 0;
                        qy = 0;
                        qz = 0;
                    }
                    rotations[i * 4] = qw;
                    rotations[i * 4 + 1] = qx;
                    rotations[i * 4 + 2] = qy;
                    rotations[i * 4 + 3] = qz;
                    opacities[i] = sigmoid(opacF >= 0 ? f32[base + opacF] : 0);
                    sh0[i * 3] = dc0F >= 0 ? f32[base + dc0F] : 0;
                    sh0[i * 3 + 1] = dc1F >= 0 ? f32[base + dc1F] : 0;
                    sh0[i * 3 + 2] = dc2F >= 0 ? f32[base + dc2F] : 0;
                    if (shN && shTotal > 0) {
                        const shBase = i * shTotal;
                        for (let k = 0; k < shTotal; k++) {
                            const shOff = shFOffsets[k];
                            shN[shBase + k] = shOff >= 0 ? f32[base + shOff] : 0;
                        }
                    }
                }
            }
        }
        else if (availableVertices > 0) {
            const dataView = new DataView(pendingBytes.buffer, pendingBytes.byteOffset, pendingBytes.byteLength);
            for (let v = 0; v < availableVertices; v++) {
                const i = loadedVertices + v;
                const offset = v * stride;
                positions[i * 3] = readFloat(dataView, offset, px);
                positions[i * 3 + 1] = readFloat(dataView, offset, py);
                positions[i * 3 + 2] = readFloat(dataView, offset, pz);
                scales[i * 3] = Math.exp(readFloat(dataView, offset, sx));
                scales[i * 3 + 1] = Math.exp(readFloat(dataView, offset, sy));
                scales[i * 3 + 2] = Math.exp(readFloat(dataView, offset, sz));
                let qw = readFloat(dataView, offset, rw);
                let qx = readFloat(dataView, offset, rx);
                let qy = readFloat(dataView, offset, ry);
                let qz = readFloat(dataView, offset, rz);
                const qlen = Math.sqrt(qw * qw + qx * qx + qy * qy + qz * qz);
                if (qlen > 0) {
                    const inv = 1 / qlen;
                    qw *= inv;
                    qx *= inv;
                    qy *= inv;
                    qz *= inv;
                }
                else {
                    qw = 1;
                    qx = 0;
                    qy = 0;
                    qz = 0;
                }
                rotations[i * 4] = qw;
                rotations[i * 4 + 1] = qx;
                rotations[i * 4 + 2] = qy;
                rotations[i * 4 + 3] = qz;
                opacities[i] = sigmoid(readFloat(dataView, offset, opac));
                sh0[i * 3] = readFloat(dataView, offset, dc0);
                sh0[i * 3 + 1] = readFloat(dataView, offset, dc1);
                sh0[i * 3 + 2] = readFloat(dataView, offset, dc2);
                if (shN && shTotal > 0) {
                    const shBase = i * shTotal;
                    for (let k = 0; k < shTotal; k++) {
                        const shOff = shOffsets[k];
                        shN[shBase + k] = shOff >= 0 ? readScalarAt(dataView, offset + shOff, shTypes[k]) : 0;
                    }
                }
            }
        }
        loadedVertices += availableVertices;
        const consumedBytes = availableVertices * stride;
        pendingBytes = pendingBytes.subarray(consumedBytes);
        // Notify if we've loaded enough new vertices
        if (options?.onChunk && loadedVertices - lastChunkNotify >= chunkSize) {
            cloud.count = loadedVertices;
            options.onChunk(cloud, loadedVertices, vertexCount);
            lastChunkNotify = loadedVertices;
        }
        // Check if we're done
        if (loadedVertices >= vertexCount) {
            reading = false;
            break;
        }
        // Read more data
        const { done, value } = await reader.read();
        if (done) {
            reading = false;
            break;
        }
        // Append new data to pending
        if (pendingBytes.length > 0) {
            const combined = new Uint8Array(pendingBytes.length + value.length);
            combined.set(pendingBytes);
            combined.set(value, pendingBytes.length);
            pendingBytes = combined;
        }
        else {
            pendingBytes = value;
        }
    }
    // Final notification
    cloud.count = loadedVertices;
    if (options?.onChunk && loadedVertices !== lastChunkNotify) {
        options.onChunk(cloud, loadedVertices, vertexCount);
    }
    return cloud;
}
function concatChunks(chunks, totalLength) {
    const result = new Uint8Array(totalLength);
    let offset = 0;
    for (const chunk of chunks) {
        result.set(chunk, offset);
        offset += chunk.length;
    }
    return result;
}
function scalarSize(type) {
    switch (type) {
        case 'double':
        case 'float64': return 8;
        case 'short':
        case 'ushort':
        case 'int16':
        case 'uint16': return 2;
        case 'char':
        case 'uchar':
        case 'int8':
        case 'uint8': return 1;
        default: return 4;
    }
}
function readScalarAt(dataView, pos, type) {
    const size = scalarSize(type);
    if (pos + size > dataView.byteLength)
        return 0;
    switch (type) {
        case 'float':
        case 'float32': return dataView.getFloat32(pos, true);
        case 'double':
        case 'float64': return dataView.getFloat64(pos, true);
        case 'uchar':
        case 'uint8': return dataView.getUint8(pos);
        case 'char':
        case 'int8': return dataView.getInt8(pos);
        case 'ushort':
        case 'uint16': return dataView.getUint16(pos, true);
        case 'short':
        case 'int16': return dataView.getInt16(pos, true);
        case 'uint':
        case 'uint32': return dataView.getUint32(pos, true);
        case 'int':
        case 'int32': return dataView.getInt32(pos, true);
        default: return 0;
    }
}
function readFloat(dataView, offset, prop) {
    if (!prop)
        return 0;
    return readScalarAt(dataView, offset + prop.offset, prop.type);
}
