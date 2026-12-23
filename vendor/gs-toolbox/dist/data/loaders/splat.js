// .splat 32-byte binary format loader
import { SH_C0 } from '../transforms';
const _isLittleEndian = (() => {
    const b = new ArrayBuffer(4);
    new Uint32Array(b)[0] = 1;
    return new Uint8Array(b)[0] === 1;
})();
/**
 * Load a .splat file from ArrayBuffer.
 *
 * 32 bytes per Gaussian, little-endian:
 *   0-11:  Position (3×f32) — already linear
 *  12-23:  Scale (3×f32) — already linear
 *  24-27:  Color (RGBA u8) — converted to SH DC + opacity
 *  28-31:  Rotation (4×u8) — decoded and normalized
 */
export function loadSplatFromBuffer(buffer) {
    const STRIDE = 32;
    const count = Math.floor(buffer.byteLength / STRIDE);
    const positions = new Float32Array(count * 3);
    const scales = new Float32Array(count * 3);
    const rotations = new Float32Array(count * 4);
    const opacities = new Float32Array(count);
    const sh0 = new Float32Array(count * 3);
    if (_isLittleEndian && count > 0) {
        const f32 = new Float32Array(buffer, 0, count * 8);
        const u8 = new Uint8Array(buffer, 0, count * STRIDE);
        const inv255 = 1 / 255;
        const invShC0 = 1 / SH_C0;
        for (let i = 0; i < count; i++) {
            const f = i * 8;
            const b = i * STRIDE;
            const p3 = i * 3;
            const q4 = i * 4;
            positions[p3] = f32[f];
            positions[p3 + 1] = f32[f + 1];
            positions[p3 + 2] = f32[f + 2];
            scales[p3] = f32[f + 3];
            scales[p3 + 1] = f32[f + 4];
            scales[p3 + 2] = f32[f + 5];
            sh0[p3] = (u8[b + 24] * inv255 - 0.5) * invShC0;
            sh0[p3 + 1] = (u8[b + 25] * inv255 - 0.5) * invShC0;
            sh0[p3 + 2] = (u8[b + 26] * inv255 - 0.5) * invShC0;
            opacities[i] = u8[b + 27] * inv255;
            const qw = (u8[b + 28] - 128) / 128;
            const qx = (u8[b + 29] - 128) / 128;
            const qy = (u8[b + 30] - 128) / 128;
            const qz = (u8[b + 31] - 128) / 128;
            const qlen = Math.sqrt(qw * qw + qx * qx + qy * qy + qz * qz);
            if (qlen > 0) {
                const inv = 1 / qlen;
                rotations[q4] = qw * inv;
                rotations[q4 + 1] = qx * inv;
                rotations[q4 + 2] = qy * inv;
                rotations[q4 + 3] = qz * inv;
            }
            else {
                rotations[q4] = 1;
                rotations[q4 + 1] = 0;
                rotations[q4 + 2] = 0;
                rotations[q4 + 3] = 0;
            }
        }
        return { count, positions, scales, rotations, opacities, sh0, shDegree: 0 };
    }
    const dataView = new DataView(buffer);
    for (let i = 0; i < count; i++) {
        const off = i * STRIDE;
        // Position (direct)
        positions[i * 3] = dataView.getFloat32(off, true);
        positions[i * 3 + 1] = dataView.getFloat32(off + 4, true);
        positions[i * 3 + 2] = dataView.getFloat32(off + 8, true);
        // Scale (already linear)
        scales[i * 3] = dataView.getFloat32(off + 12, true);
        scales[i * 3 + 1] = dataView.getFloat32(off + 16, true);
        scales[i * 3 + 2] = dataView.getFloat32(off + 20, true);
        // Color → SH DC + opacity
        const r = dataView.getUint8(off + 24) / 255;
        const g = dataView.getUint8(off + 25) / 255;
        const b = dataView.getUint8(off + 26) / 255;
        const a = dataView.getUint8(off + 27) / 255;
        sh0[i * 3] = (r - 0.5) / SH_C0;
        sh0[i * 3 + 1] = (g - 0.5) / SH_C0;
        sh0[i * 3 + 2] = (b - 0.5) / SH_C0;
        opacities[i] = a;
        // Rotation: u8 → [-1,1], normalize
        const qw = (dataView.getUint8(off + 28) - 128) / 128;
        const qx = (dataView.getUint8(off + 29) - 128) / 128;
        const qy = (dataView.getUint8(off + 30) - 128) / 128;
        const qz = (dataView.getUint8(off + 31) - 128) / 128;
        const qlen = Math.sqrt(qw * qw + qx * qx + qy * qy + qz * qz);
        if (qlen > 0) {
            const inv = 1 / qlen;
            rotations[i * 4] = qw * inv;
            rotations[i * 4 + 1] = qx * inv;
            rotations[i * 4 + 2] = qy * inv;
            rotations[i * 4 + 3] = qz * inv;
        }
        else {
            rotations[i * 4] = 1;
            rotations[i * 4 + 1] = 0;
            rotations[i * 4 + 2] = 0;
            rotations[i * 4 + 3] = 0;
        }
    }
    return { count, positions, scales, rotations, opacities, sh0, shDegree: 0 };
}
/** Load a .splat file from File, ArrayBuffer, or URL */
export async function loadSplat(source) {
    let buffer;
    if (typeof source === 'string') {
        const response = await fetch(source);
        if (!response.ok)
            throw new Error(`Failed to fetch splat: ${response.statusText}`);
        buffer = await response.arrayBuffer();
    }
    else if (source instanceof File) {
        buffer = await source.arrayBuffer();
    }
    else {
        buffer = source;
    }
    return loadSplatFromBuffer(buffer);
}
