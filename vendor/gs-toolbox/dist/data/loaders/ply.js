// Standard + Compressed PLY loader
import { PLY_TYPE_SIZES } from '../../types';
import { sigmoid, SH_C0, normalizeQuaternions } from '../transforms';
import { unpack111011, unpack8888, unpackRot2_10_10_10, decodeCompressedSH, } from '../../codecs';
const _isLittleEndian = (() => {
    const b = new ArrayBuffer(4);
    new Uint32Array(b)[0] = 1;
    return new Uint8Array(b)[0] === 1;
})();
const _headerDecoder = new TextDecoder('utf-8');
function readScalar(dataView, pos, type) {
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
function sortRestProps(props) {
    return props
        .filter(p => p.name.startsWith('f_rest_'))
        .sort((a, b) => parseInt(a.name.slice(7), 10) - parseInt(b.name.slice(7), 10));
}
// --- Header parsing ---
/** Parse a PLY header from text. Handles both standard and compressed formats. */
export function parsePLYHeader(buffer) {
    const bytes = new Uint8Array(buffer, 0, Math.min(16384, buffer.byteLength));
    let format = 'binary_little_endian';
    let vertexCount = 0;
    let chunkCount = 0;
    let shCount = 0;
    let headerLength = 0;
    let currentElement = null;
    let currentElMeta = null;
    const elements = [];
    const properties = [];
    const chunkProperties = [];
    const shProperties = [];
    let vertexOffset = 0;
    let chunkOffset = 0;
    let shOffset = 0;
    let lineStart = 0;
    let sawEndHeader = false;
    while (lineStart < bytes.length) {
        const nl = bytes.indexOf(0x0A, lineStart);
        const lineEnd = nl === -1 ? bytes.length : nl;
        headerLength = nl === -1 ? bytes.length : nl + 1;
        const line = _headerDecoder.decode(bytes.subarray(lineStart, lineEnd)).trim();
        lineStart = headerLength;
        if (!line)
            continue;
        const parts = line.split(/\s+/);
        if (parts[0] === 'format') {
            format = parts[1];
        }
        else if (parts[0] === 'element') {
            const elName = parts[1];
            const elCount = parseInt(parts[2], 10) || 0;
            currentElMeta = { name: elName, count: elCount, rowLength: 0 };
            elements.push(currentElMeta);
            if (elName === 'vertex') {
                vertexCount = elCount;
                currentElement = 'vertex';
            }
            else if (elName === 'chunk') {
                chunkCount = elCount;
                currentElement = 'chunk';
            }
            else if (elName === 'sh') {
                shCount = elCount;
                currentElement = 'sh';
            }
            else {
                currentElement = null;
            }
        }
        else if (parts[0] === 'property' && currentElMeta) {
            const type = parts[1];
            if (type === 'list') {
                throw new Error(`Unsupported PLY list property in element "${currentElMeta.name}": ${line}`);
            }
            const name = parts[2];
            const size = PLY_TYPE_SIZES[type] || 4;
            currentElMeta.rowLength += size;
            if (currentElement === 'vertex') {
                properties.push({ name, type, offset: vertexOffset, size });
                vertexOffset += size;
            }
            else if (currentElement === 'chunk') {
                chunkProperties.push({ name, type, offset: chunkOffset, size });
                chunkOffset += size;
            }
            else if (currentElement === 'sh') {
                shProperties.push({ name, type, offset: shOffset, size });
                shOffset += size;
            }
        }
        else if (parts[0] === 'end_header') {
            sawEndHeader = true;
            break;
        }
    }
    if (!sawEndHeader) {
        throw new Error('Invalid PLY header: missing end_header within 16384 bytes');
    }
    let dataOffset = headerLength;
    let vertexByteOffset;
    let chunkByteOffset;
    let shByteOffset;
    for (const el of elements) {
        if (el.name === 'vertex' && vertexByteOffset === undefined) {
            vertexByteOffset = dataOffset;
        }
        else if (el.name === 'chunk' && chunkByteOffset === undefined) {
            chunkByteOffset = dataOffset;
        }
        else if (el.name === 'sh' && shByteOffset === undefined) {
            shByteOffset = dataOffset;
        }
        dataOffset += el.count * el.rowLength;
    }
    return {
        format,
        vertexCount,
        properties,
        headerLength,
        chunkCount,
        chunkProperties,
        shCount,
        shProperties,
        rowVertexLength: vertexOffset,
        rowChunkLength: chunkOffset,
        rowShLength: shOffset,
        vertexByteOffset,
        chunkByteOffset,
        shByteOffset,
    };
}
/** Check if a PLY has compressed chunk-based format */
export function isCompressedPLY(header) {
    return header.chunkCount > 0 && header.chunkProperties.length > 0;
}
// --- Chunk reading ---
/** Read compressed PLY chunks from buffer */
export function readPLYChunks(buffer, header) {
    const chunkStart = header.chunkByteOffset ?? header.headerLength;
    const dataView = new DataView(buffer, chunkStart);
    const chunks = [];
    // Chunk property name mapping
    const chunkPropMap = new Map();
    for (const p of header.chunkProperties) {
        chunkPropMap.set(p.name, p);
    }
    const readF = (base, name, altName, fallback) => {
        const prop = chunkPropMap.get(name) ?? (altName ? chunkPropMap.get(altName) : undefined);
        if (!prop)
            return fallback;
        return dataView.getFloat32(base + prop.offset, true);
    };
    for (let i = 0; i < header.chunkCount; i++) {
        const base = i * header.rowChunkLength;
        chunks.push({
            minX: readF(base, 'min_x', null, 0), minY: readF(base, 'min_y', null, 0), minZ: readF(base, 'min_z', null, 0),
            maxX: readF(base, 'max_x', null, 0), maxY: readF(base, 'max_y', null, 0), maxZ: readF(base, 'max_z', null, 0),
            minScaleX: readF(base, 'min_scale_x', null, 0), minScaleY: readF(base, 'min_scale_y', null, 0), minScaleZ: readF(base, 'min_scale_z', null, 0),
            maxScaleX: readF(base, 'max_scale_x', null, 0), maxScaleY: readF(base, 'max_scale_y', null, 0), maxScaleZ: readF(base, 'max_scale_z', null, 0),
            minColorR: readF(base, 'min_color_r', 'min_r', 0), minColorG: readF(base, 'min_color_g', 'min_g', 0), minColorB: readF(base, 'min_color_b', 'min_b', 0),
            maxColorR: readF(base, 'max_color_r', 'max_r', 1), maxColorG: readF(base, 'max_color_g', 'max_g', 1), maxColorB: readF(base, 'max_color_b', 'max_b', 1),
        });
    }
    return chunks;
}
// --- Standard PLY body ---
function lerp(a, b, t) {
    return a + (b - a) * t;
}
export function readStandardPLYBody(buffer, header) {
    const { vertexCount, properties, headerLength } = header;
    const vertexStart = header.vertexByteOffset ?? headerLength;
    const propMap = new Map();
    for (const p of properties)
        propMap.set(p.name, p);
    const stride = properties.reduce((sum, p) => sum + p.size, 0);
    const positions = new Float32Array(vertexCount * 3);
    const scales = new Float32Array(vertexCount * 3);
    const rotations = new Float32Array(vertexCount * 4);
    const opacities = new Float32Array(vertexCount);
    const sh0 = new Float32Array(vertexCount * 3);
    // Determine SH degree from numerically sorted f_rest_* properties
    const restProps = sortRestProps(properties);
    let shDegree = 0;
    if (propMap.has('f_rest_0'))
        shDegree = 1;
    if (propMap.has('f_rest_9'))
        shDegree = 2;
    if (propMap.has('f_rest_24'))
        shDegree = 3;
    const shCoeffs = shDegree > 0 ? (shDegree + 1) ** 2 - 1 : 0;
    const shN = shCoeffs > 0 ? new Float32Array(vertexCount * shCoeffs * 3) : undefined;
    const shOffsets = new Int32Array(shCoeffs * 3);
    const shTypes = new Array(shCoeffs * 3);
    if (shCoeffs > 0) {
        const restMap = new Map();
        for (const p of restProps)
            restMap.set(p.name, p);
        for (let j = 0; j < shCoeffs; j++) {
            const rProp = restMap.get(`f_rest_${j}`);
            const gProp = restMap.get(`f_rest_${j + shCoeffs}`);
            const bProp = restMap.get(`f_rest_${j + shCoeffs * 2}`);
            const dst = j * 3;
            shOffsets[dst] = rProp ? rProp.offset : -1;
            shOffsets[dst + 1] = gProp ? gProp.offset : -1;
            shOffsets[dst + 2] = bProp ? bProp.offset : -1;
            shTypes[dst] = rProp ? rProp.type : '';
            shTypes[dst + 1] = gProp ? gProp.type : '';
            shTypes[dst + 2] = bProp ? bProp.type : '';
        }
    }
    const px = propMap.get('x'), py = propMap.get('y'), pz = propMap.get('z');
    const sx = propMap.get('scale_0'), sy = propMap.get('scale_1'), sz = propMap.get('scale_2');
    const rw = propMap.get('rot_0'), rx = propMap.get('rot_1');
    const ry = propMap.get('rot_2'), rz = propMap.get('rot_3');
    const opac = propMap.get('opacity');
    const dc0 = propMap.get('f_dc_0'), dc1 = propMap.get('f_dc_1'), dc2 = propMap.get('f_dc_2');
    const pxOff = px ? px.offset : -1, pyOff = py ? py.offset : -1, pzOff = pz ? pz.offset : -1;
    const sxOff = sx ? sx.offset : -1, syOff = sy ? sy.offset : -1, szOff = sz ? sz.offset : -1;
    const rwOff = rw ? rw.offset : -1, rxOff = rx ? rx.offset : -1, ryOff = ry ? ry.offset : -1, rzOff = rz ? rz.offset : -1;
    const opacOff = opac ? opac.offset : -1;
    const dc0Off = dc0 ? dc0.offset : -1, dc1Off = dc1 ? dc1.offset : -1, dc2Off = dc2 ? dc2.offset : -1;
    const allFloat32 = _isLittleEndian && (stride & 3) === 0
        && properties.every(p => (p.type === 'float' || p.type === 'float32') && (p.offset & 3) === 0);
    const shTotal = shCoeffs * 3;
    if (allFloat32 && vertexCount > 0) {
        const strideF = stride >>> 2;
        const pxF = pxOff >= 0 ? pxOff >>> 2 : -1;
        const pyF = pyOff >= 0 ? pyOff >>> 2 : -1;
        const pzF = pzOff >= 0 ? pzOff >>> 2 : -1;
        const sxF = sxOff >= 0 ? sxOff >>> 2 : -1;
        const syF = syOff >= 0 ? syOff >>> 2 : -1;
        const szF = szOff >= 0 ? szOff >>> 2 : -1;
        const rwF = rwOff >= 0 ? rwOff >>> 2 : -1;
        const rxF = rxOff >= 0 ? rxOff >>> 2 : -1;
        const ryF = ryOff >= 0 ? ryOff >>> 2 : -1;
        const rzF = rzOff >= 0 ? rzOff >>> 2 : -1;
        const opacF = opacOff >= 0 ? opacOff >>> 2 : -1;
        const dc0F = dc0Off >= 0 ? dc0Off >>> 2 : -1;
        const dc1F = dc1Off >= 0 ? dc1Off >>> 2 : -1;
        const dc2F = dc2Off >= 0 ? dc2Off >>> 2 : -1;
        const shFOffsets = new Int32Array(shTotal);
        for (let k = 0; k < shTotal; k++) {
            shFOffsets[k] = shOffsets[k] >= 0 ? shOffsets[k] >>> 2 : -1;
        }
        const aligned = (vertexStart & 3) === 0;
        const f32Direct = aligned ? new Float32Array(buffer, vertexStart, vertexCount * strideF) : null;
        const srcBytes = aligned ? null : new Uint8Array(buffer, vertexStart, vertexCount * stride);
        const batchRows = aligned ? vertexCount : Math.min(vertexCount, Math.max(1, Math.floor(65536 / stride)));
        const scratch = aligned ? null : new Uint8Array(batchRows * stride);
        const scratchF32 = aligned ? null : new Float32Array(scratch.buffer);
        for (let start = 0; start < vertexCount; start += batchRows) {
            const rows = Math.min(batchRows, vertexCount - start);
            let f32;
            let rowStart;
            if (f32Direct) {
                f32 = f32Direct;
                rowStart = 0;
            }
            else {
                scratch.set(srcBytes.subarray(start * stride, (start + rows) * stride));
                f32 = scratchF32;
                rowStart = 0;
            }
            for (let v = 0; v < rows; v++) {
                const i = start + v;
                const base = (f32Direct ? i : rowStart + v) * strideF;
                const p3 = i * 3;
                const q4 = i * 4;
                positions[p3] = pxF >= 0 ? f32[base + pxF] : 0;
                positions[p3 + 1] = pyF >= 0 ? f32[base + pyF] : 0;
                positions[p3 + 2] = pzF >= 0 ? f32[base + pzF] : 0;
                scales[p3] = Math.exp(sxF >= 0 ? f32[base + sxF] : 0);
                scales[p3 + 1] = Math.exp(syF >= 0 ? f32[base + syF] : 0);
                scales[p3 + 2] = Math.exp(szF >= 0 ? f32[base + szF] : 0);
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
                rotations[q4] = qw;
                rotations[q4 + 1] = qx;
                rotations[q4 + 2] = qy;
                rotations[q4 + 3] = qz;
                opacities[i] = sigmoid(opacF >= 0 ? f32[base + opacF] : 0);
                sh0[p3] = dc0F >= 0 ? f32[base + dc0F] : 0;
                sh0[p3 + 1] = dc1F >= 0 ? f32[base + dc1F] : 0;
                sh0[p3 + 2] = dc2F >= 0 ? f32[base + dc2F] : 0;
                if (shN) {
                    const shBase = i * shTotal;
                    for (let k = 0; k < shTotal; k++) {
                        const off = shFOffsets[k];
                        shN[shBase + k] = off >= 0 ? f32[base + off] : 0;
                    }
                }
            }
        }
        return { count: vertexCount, positions, scales, rotations, opacities, sh0, shN, shDegree };
    }
    const dataView = new DataView(buffer, vertexStart);
    const readP = (offset, off, type) => (off >= 0 ? readScalar(dataView, offset + off, type) : 0);
    const pxType = px ? px.type : '', pyType = py ? py.type : '', pzType = pz ? pz.type : '';
    const sxType = sx ? sx.type : '', syType = sy ? sy.type : '', szType = sz ? sz.type : '';
    const rwType = rw ? rw.type : '', rxType = rx ? rx.type : '', ryType = ry ? ry.type : '', rzType = rz ? rz.type : '';
    const opacType = opac ? opac.type : '';
    const dc0Type = dc0 ? dc0.type : '', dc1Type = dc1 ? dc1.type : '', dc2Type = dc2 ? dc2.type : '';
    for (let i = 0; i < vertexCount; i++) {
        const offset = i * stride;
        const p3 = i * 3;
        const q4 = i * 4;
        positions[p3] = readP(offset, pxOff, pxType);
        positions[p3 + 1] = readP(offset, pyOff, pyType);
        positions[p3 + 2] = readP(offset, pzOff, pzType);
        scales[p3] = Math.exp(readP(offset, sxOff, sxType));
        scales[p3 + 1] = Math.exp(readP(offset, syOff, syType));
        scales[p3 + 2] = Math.exp(readP(offset, szOff, szType));
        let qw = readP(offset, rwOff, rwType);
        let qx = readP(offset, rxOff, rxType);
        let qy = readP(offset, ryOff, ryType);
        let qz = readP(offset, rzOff, rzType);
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
        rotations[q4] = qw;
        rotations[q4 + 1] = qx;
        rotations[q4 + 2] = qy;
        rotations[q4 + 3] = qz;
        opacities[i] = sigmoid(readP(offset, opacOff, opacType));
        sh0[p3] = readP(offset, dc0Off, dc0Type);
        sh0[p3 + 1] = readP(offset, dc1Off, dc1Type);
        sh0[p3 + 2] = readP(offset, dc2Off, dc2Type);
        if (shN) {
            const shBase = i * shTotal;
            for (let k = 0; k < shTotal; k++) {
                const off = shOffsets[k];
                shN[shBase + k] = off >= 0 ? readScalar(dataView, offset + off, shTypes[k]) : 0;
            }
        }
    }
    return { count: vertexCount, positions, scales, rotations, opacities, sh0, shN, shDegree };
}
// --- Compressed PLY body ---
export function readCompressedPLYBody(buffer, header, chunks) {
    const { vertexCount, properties, headerLength, rowChunkLength, rowVertexLength } = header;
    const count = vertexCount;
    const propMap = new Map();
    for (const p of properties)
        propMap.set(p.name, p);
    // Data starts after header + chunk data (unless caller provides explicit vertexByteOffset)
    const chunkDataSize = header.chunkCount * rowChunkLength;
    const vertexDataOffset = header.vertexByteOffset ?? (headerLength + chunkDataSize);
    const dataView = new DataView(buffer);
    const positions = new Float32Array(count * 3);
    const scales = new Float32Array(count * 3);
    const rotations = new Float32Array(count * 4);
    const opacities = new Float32Array(count);
    const sh0 = new Float32Array(count * 3);
    const packedPosProp = propMap.get('packed_position');
    const packedRotProp = propMap.get('packed_rotation');
    const packedScaleProp = propMap.get('packed_scale');
    const packedColorProp = propMap.get('packed_color');
    for (let i = 0; i < count; i++) {
        const chunkIdx = i >> 8; // 256 splats per chunk
        const chunk = chunks[Math.min(chunkIdx, chunks.length - 1)];
        const vertexBase = vertexDataOffset + i * rowVertexLength;
        // Position: unpack 11-10-11
        if (packedPosProp) {
            const packed = dataView.getUint32(vertexBase + packedPosProp.offset, true);
            const [px, py, pz] = unpack111011(packed);
            positions[i * 3] = lerp(chunk.minX, chunk.maxX, px);
            positions[i * 3 + 1] = lerp(chunk.minY, chunk.maxY, py);
            positions[i * 3 + 2] = lerp(chunk.minZ, chunk.maxZ, pz);
        }
        // Rotation: unpack 2-10-10-10 (normalized after loop)
        if (packedRotProp) {
            const packed = dataView.getUint32(vertexBase + packedRotProp.offset, true);
            const [w, x, y, z] = unpackRot2_10_10_10(packed);
            rotations[i * 4] = w;
            rotations[i * 4 + 1] = x;
            rotations[i * 4 + 2] = y;
            rotations[i * 4 + 3] = z;
        }
        // Scale: unpack 11-10-11, then lerp log-space, then exp
        if (packedScaleProp) {
            const packed = dataView.getUint32(vertexBase + packedScaleProp.offset, true);
            const [sx, sy, sz] = unpack111011(packed);
            scales[i * 3] = Math.exp(lerp(chunk.minScaleX, chunk.maxScaleX, sx));
            scales[i * 3 + 1] = Math.exp(lerp(chunk.minScaleY, chunk.maxScaleY, sy));
            scales[i * 3 + 2] = Math.exp(lerp(chunk.minScaleZ, chunk.maxScaleZ, sz));
        }
        // Color: unpack 8-8-8-8, lerp through chunk color bounds, → SH DC
        if (packedColorProp) {
            const packed = dataView.getUint32(vertexBase + packedColorProp.offset, true);
            const [cr, cg, cb, ca] = unpack8888(packed);
            const r = lerp(chunk.minColorR, chunk.maxColorR, cr);
            const g = lerp(chunk.minColorG, chunk.maxColorG, cg);
            const b = lerp(chunk.minColorB, chunk.maxColorB, cb);
            sh0[i * 3] = (r - 0.5) / SH_C0;
            sh0[i * 3 + 1] = (g - 0.5) / SH_C0;
            sh0[i * 3 + 2] = (b - 0.5) / SH_C0;
            opacities[i] = ca;
        }
    }
    // Compressed SH (optional) — supports both separate `element sh` and inline `f_rest_*`
    let shDegree = 0;
    let shN;
    const hasSeparateSh = (header.shCount ?? 0) > 0 && Array.isArray(header.shProperties) && header.shProperties.length > 0 && (header.rowShLength ?? 0) > 0;
    if (hasSeparateSh && header.shCount < count) {
        throw new Error(`Compressed PLY SH element count (${header.shCount}) is less than vertex count (${count})`);
    }
    const restProps = sortRestProps(hasSeparateSh ? header.shProperties : properties);
    const shCoeffs = Math.floor(restProps.length / 3);
    if (shCoeffs > 0) {
        if (shCoeffs >= 15)
            shDegree = 3;
        else if (shCoeffs >= 8)
            shDegree = 2;
        else
            shDegree = 1;
        const shDataOffset = hasSeparateSh
            ? (header.shByteOffset ?? (vertexDataOffset + count * rowVertexLength))
            : vertexDataOffset;
        const shStride = hasSeparateSh ? header.rowShLength : rowVertexLength;
        const shOffsets = new Int32Array(shCoeffs * 3);
        for (let j = 0; j < shCoeffs; j++) {
            shOffsets[j * 3] = restProps[j].offset;
            shOffsets[j * 3 + 1] = restProps[j + shCoeffs].offset;
            shOffsets[j * 3 + 2] = restProps[j + shCoeffs * 2].offset;
        }
        shN = new Float32Array(count * shCoeffs * 3);
        for (let i = 0; i < count; i++) {
            const shBase = shDataOffset + i * shStride;
            const dstBase = i * shCoeffs * 3;
            for (let k = 0; k < shCoeffs * 3; k++) {
                shN[dstBase + k] = decodeCompressedSH(dataView.getUint8(shBase + shOffsets[k]));
            }
        }
    }
    // Normalize compressed quaternions (quantization may leave them slightly off unit length)
    normalizeQuaternions(rotations);
    return { count, positions, scales, rotations, opacities, sh0, shN, shDegree };
}
// --- High-level loader ---
/** Load a PLY file (standard or compressed) from ArrayBuffer */
export function loadPLYFromBuffer(buffer) {
    const header = parsePLYHeader(buffer);
    if (header.format !== 'binary_little_endian') {
        throw new Error(`Unsupported PLY format: ${header.format}`);
    }
    if (isCompressedPLY(header)) {
        const chunks = readPLYChunks(buffer, header);
        return readCompressedPLYBody(buffer, header, chunks);
    }
    return readStandardPLYBody(buffer, header);
}
/** Load a PLY file from File, ArrayBuffer, or URL string */
export async function loadPLY(source) {
    let buffer;
    if (typeof source === 'string') {
        const response = await fetch(source);
        if (!response.ok)
            throw new Error(`Failed to fetch PLY: ${response.statusText}`);
        buffer = await response.arrayBuffer();
    }
    else if (source instanceof File) {
        buffer = await source.arrayBuffer();
    }
    else {
        buffer = source;
    }
    return loadPLYFromBuffer(buffer);
}
