// Tiled Rasterization Shaders
// ============================
// WGSL compute shaders for tiled Gaussian splatting rasterization.
//
// Pipeline: Clear -> Intersect -> Sort -> OffsetEncode -> OffsetFix -> Rasterize -> Blit
// Clear, Intersect and OffsetEncode use getWorkgroupCounts: 65535 groups per full row.
//
// The screen is divided into 16x16 tiles. Each Gaussian is intersected with
// its overlapping tiles, producing (key, gaussianId) pairs. Keys are packed as
// (tile_id << 16) | depth_16bit so a single radix sort groups by tile with
// approximate depth ordering within each tile. Per-tile rasterization uses
// shared memory batching and early transmittance termination.
// =============================================
// Stage 0: Clear
// =============================================
/**
 * Clears intersection keys to 0xFFFFFFFF and tile offsets to 0xFFFFFFFF.
 *
 * Bindings:
 * - group(0) binding(0): isectKeys (storage rw, u32 array)
 * - group(0) binding(1): tileOffsets (storage rw, u32 array)
 * - group(0) binding(2): params (uniform, vec4<u32>: keysSize, offsetsSize, _, _)
 */
export const tileClearSource = /* wgsl */ `
struct ClearParams {
    keysSize: u32,
    offsetsSize: u32,
    _pad0: u32,
    _pad1: u32,
};

@group(0) @binding(0) var<storage, read_write> isectKeys: array<u32>;
@group(0) @binding(1) var<storage, read_write> tileOffsets: array<u32>;
@group(0) @binding(2) var<uniform> params: ClearParams;

@compute @workgroup_size(256)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
    let idx = gid.x + gid.y * 65535u * 256u;
    if (idx < params.keysSize) {
        isectKeys[idx] = 0xFFFFFFFFu;
    }
    if (idx < params.offsetsSize) {
        tileOffsets[idx] = 0xFFFFFFFFu;
    }
}
`;
// =============================================
// Stage 1: Tile Intersection
// =============================================
/**
 * Computes tile-Gaussian intersections and writes packed sort keys.
 *
 * For each Gaussian, reads precomputed SplatData (mean2d, radius, depth),
 * computes tile bounding box, and writes (tile_id<<16 | depth16, gaussianId)
 * pairs using atomic allocation.
 *
 * Bindings:
 * - group(0) binding(0): splatData (storage read, SplatData array)
 * - group(0) binding(1): isectKeys (storage rw, u32 array)
 * - group(0) binding(2): isectVals (storage rw, u32 array)
 * - group(0) binding(3): atomicCounter (storage rw, atomic<u32> array)
 * - group(0) binding(4): params (uniform)
 */
export const tileIntersectSource = /* wgsl */ `
struct SplatData {
    mean2d: vec2<f32>,
    depth: f32,
    radius: f32,
    conic: vec3<f32>,
    compensation: f32,
    color: vec4<f32>,
};

struct IntersectParams {
    numGaussians: u32,
    tileWidth: u32,
    tileHeight: u32,
    maxIsects: u32,
    farPlane: f32,
    tileSize: u32,
    nearPlane: f32,
    _pad1: u32,
};

@group(0) @binding(0) var<storage, read> splatData: array<SplatData>;
@group(0) @binding(1) var<storage, read_write> isectKeys: array<u32>;
@group(0) @binding(2) var<storage, read_write> isectVals: array<u32>;
@group(0) @binding(3) var<storage, read_write> atomicCounter: array<atomic<u32>>;
@group(0) @binding(4) var<uniform> params: IntersectParams;

@compute @workgroup_size(256)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
    let idx = gid.x + gid.y * 65535u * 256u;
    if (idx >= params.numGaussians) { return; }

    let splat = splatData[idx];
    let r = splat.radius;
    if (!(r > 0.0) || !(splat.depth == splat.depth)) { return; }

    let mean = splat.mean2d;
    let ts = f32(params.tileSize);
    let tw = f32(params.tileWidth);
    let th = f32(params.tileHeight);

    // Compute tight axis-aligned ellipse half-extents rx = extend*sqrt(cov00), ry = extend*sqrt(cov11)
    var rx = r;
    var ry = r;
    let c = splat.conic;
    let detC = c.x * c.z - c.y * c.y;
    if (detC > 0.0 && c.x > 0.0 && c.z > 0.0) {
        // Cancel common 1/detC factor in cov00/lam1 and cov11/lam1
        let mid = 0.5 * (c.z + c.x);
        let halfDiff = 0.5 * (c.z - c.x);
        let Lambda = mid + sqrt(halfDiff * halfDiff + c.y * c.y);
        if (Lambda > 0.0) {
            let invLam = 1.0 / Lambda;
            rx = min(r, r * sqrt(max(0.0, c.z * invLam)));
            ry = min(r, r * sqrt(max(0.0, c.x * invLam)));
        }
    }

    // Reject off-screen and non-finite splats before clamping tile bounds (fail-closed on NaN)
    if (!(mean.x + rx > 0.0) || !(mean.y + ry > 0.0) ||
        !(mean.x - rx < tw * ts) || !(mean.y - ry < th * ts)) {
        return;
    }

    // Clamp float tile bounds to [0, tileWidth/Height] BEFORE i32() conversion to prevent INT_MIN wrap
    let minTileX = u32(i32(clamp(floor((mean.x - rx) / ts), 0.0, tw)));
    let minTileY = u32(i32(clamp(floor((mean.y - ry) / ts), 0.0, th)));
    let maxTileX = u32(i32(clamp(ceil((mean.x + rx) / ts), 0.0, tw)));
    let maxTileY = u32(i32(clamp(ceil((mean.y + ry) / ts), 0.0, th)));

    if (maxTileX <= minTileX || maxTileY <= minTileY) { return; }

    let tileCount = (maxTileX - minTileX) * (maxTileY - minTileY);

    // Reserve only the prefix that fits. Clamp before adding so the counter cannot wrap.
    let capacity = min(params.maxIsects, min(arrayLength(&isectKeys), arrayLength(&isectVals)));
    var pos = atomicLoad(&atomicCounter[0]);
    var writeEnd: u32;
    loop {
        if (pos >= capacity) { return; }
        writeEnd = pos + min(tileCount, capacity - pos);
        let reservation = atomicCompareExchangeWeak(&atomicCounter[0], pos, writeEnd);
        if (reservation.exchanged) { break; }
        pos = reservation.old_value;
    }

    // Quantize depth to 16 bits relative to [nearPlane, farPlane] (fail-closed on NaN)
    let depthRange = max(params.farPlane - params.nearPlane, 1e-6);
    let rawNormDepth = (splat.depth - params.nearPlane) / depthRange;
    if (!(rawNormDepth == rawNormDepth)) { return; }
    let depth16 = u32(clamp(rawNormDepth, 0.0, 1.0) * 65535.0);

    for (var ty = minTileY; ty < maxTileY; ty++) {
        for (var tx = minTileX; tx < maxTileX; tx++) {
            if (pos >= writeEnd) { return; }
            let tileId = ty * params.tileWidth + tx;
            isectKeys[pos] = (tileId << 16u) | (depth16 & 0xFFFFu);
            isectVals[pos] = idx;
            pos++;
        }
    }
}
`;
// =============================================
// Stage 3a: Offset Encode
// =============================================
/**
 * Detects tile boundaries in sorted intersection keys.
 *
 * For each intersection, checks if its tile_id differs from the previous
 * entry. At boundaries, writes the start index into tileOffsets.
 *
 * Bindings:
 * - group(0) binding(0): isectKeys (storage read, sorted u32 array)
 * - group(0) binding(1): tileOffsets (storage rw, u32 array)
 * - group(0) binding(2): counter (storage read, u32 array — totalIsects)
 */
export const offsetEncodeSource = /* wgsl */ `
@group(0) @binding(0) var<storage, read> isectKeys: array<u32>;
@group(0) @binding(1) var<storage, read_write> tileOffsets: array<u32>;
@group(0) @binding(2) var<storage, read> counter: array<u32>;

@compute @workgroup_size(256)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
    let idx = gid.x + gid.y * 65535u * 256u;
    let totalIsects = counter[0];
    if (idx >= totalIsects) { return; }

    let key = isectKeys[idx];
    let tileId = key >> 16u;

    let isFirst = (idx == 0u) || ((isectKeys[idx - 1u] >> 16u) != tileId);
    if (isFirst) {
        tileOffsets[tileId] = idx;
    }
}
`;
// =============================================
// Stage 3b: Offset Fix
// =============================================
/**
 * Fills gaps in tile offsets for empty tiles using backward propagation.
 *
 * After offset encode, tiles with no intersections still have the sentinel
 * value 0xFFFFFFFF. This shader propagates backward: empty tiles get the
 * next valid tile's offset. Sets tileOffsets[numTiles] = totalIsects as
 * the end sentinel for the last tile.
 *
 * Uses a single workgroup with only thread 0 doing sequential work.
 * numTiles is typically <35K (4K resolution at 16x16 tiles), so this is fast.
 *
 * Bindings:
 * - group(0) binding(0): tileOffsets (storage rw, u32 array, numTiles+1 entries)
 * - group(0) binding(1): counter (storage read, u32 array — totalIsects)
 * - group(0) binding(2): params (uniform, vec4<u32>: numTiles, _, _, _)
 */
export const offsetFixSource = /* wgsl */ `
@group(0) @binding(0) var<storage, read_write> tileOffsets: array<u32>;
@group(0) @binding(1) var<storage, read> counter: array<u32>;
@group(0) @binding(2) var<uniform> params: vec4<u32>;

var<workgroup> s_min: array<u32, 256>;

@compute @workgroup_size(256)
fn main(@builtin(local_invocation_index) lidx: u32) {
    let numTiles = params.x;
    let totalIsects = counter[0];

    if (lidx == 0u) {
        tileOffsets[numTiles] = totalIsects;
    }

    // Parallel suffix-min scan in backward 256-tile chunks.
    // Valid offsets are strictly increasing and < 0xFFFFFFFFu, so suffix-min
    // over empty sentinels (0xFFFFFFFFu) is identical to backward propagation.
    var suffixCarry = totalIsects;
    let numChunks = (numTiles + 255u) / 256u;
    for (var c = 0u; c < numChunks; c++) {
        let chunkStart = (numChunks - 1u - c) * 256u;
        let idx = chunkStart + lidx;
        var val = 0xFFFFFFFFu;
        if (idx < numTiles) {
            val = tileOffsets[idx];
        }
        s_min[lidx] = val;
        workgroupBarrier();

        for (var stride = 1u; stride < 256u; stride *= 2u) {
            let cur = s_min[lidx];
            var rhs = 0xFFFFFFFFu;
            if (lidx + stride < 256u) {
                rhs = s_min[lidx + stride];
            }
            workgroupBarrier();
            s_min[lidx] = min(cur, rhs);
            workgroupBarrier();
        }

        let resolved = min(s_min[lidx], suffixCarry);
        if (idx < numTiles) {
            tileOffsets[idx] = resolved;
        }
        suffixCarry = min(s_min[0], suffixCarry);
        workgroupBarrier();
    }
}
`;
// =============================================
// Stage 4: Tiled Rasterization
// =============================================
/**
 * Per-tile alpha blending with shared memory batching and early termination.
 *
 * Each workgroup processes one 16x16 tile (256 threads, one per pixel).
 * Gaussians are loaded in batches of 256 into shared memory for cooperative
 * evaluation. Front-to-back alpha blending with transmittance tracking;
 * pixels terminate early when transmittance drops below 1e-4.
 *
 * Shared memory layout (per workgroup):
 *   s_mean2d: array<vec2<f32>, 256>  — 2048 bytes
 *   s_conic:  array<vec4<f32>, 256>  — 4096 bytes (xyz=conic, w=depth)
 *   s_color:  array<vec4<f32>, 256>  — 4096 bytes (rgb=color, a=opacity)
 *   Total: 10240 bytes (well within 16KB limit)
 *
 * Bindings:
 * - group(0) binding(0): uniforms (uniform buffer)
 * - group(0) binding(1): splatData (storage read, SplatData array)
 * - group(0) binding(2): isectVals (storage read, u32 array — gaussian indices)
 * - group(0) binding(3): tileOffsets (storage read, u32 array — CSR offsets)
 * - group(0) binding(4): outputColor (storage rw, vec4<f32> array — W*H pixels)
 */
export const tiledRasterSource = /* wgsl */ `
const TILE_SIZE = 16u;
const BATCH_SIZE = 256u;

const RENDER_MODE_RGB: u32 = 0u;
const RENDER_MODE_DEPTH: u32 = 1u;
const RENDER_MODE_RGBD: u32 = 2u;

struct SplatData {
    mean2d: vec2<f32>,
    depth: f32,
    radius: f32,
    conic: vec3<f32>,
    compensation: f32,
    color: vec4<f32>,
};

struct RasterUniforms {
    viewportWidth: u32,
    viewportHeight: u32,
    tileWidth: u32,
    tileHeight: u32,
    nearPlane: f32,
    farPlane: f32,
    antialiasing: u32,
    renderMode: u32,
    alphaThreshold: f32,
    _pad0: u32,
    _pad1: u32,
    _pad2: u32,
};

@group(0) @binding(0) var<uniform> uniforms: RasterUniforms;
@group(0) @binding(1) var<storage, read> splatData: array<SplatData>;
@group(0) @binding(2) var<storage, read> isectVals: array<u32>;
@group(0) @binding(3) var<storage, read> tileOffsets: array<u32>;
@group(0) @binding(4) var<storage, read_write> outputColor: array<vec4<f32>>;

var<workgroup> s_mean2d: array<vec2<f32>, BATCH_SIZE>;
var<workgroup> s_conic: array<vec4<f32>, BATCH_SIZE>;
var<workgroup> s_color: array<vec4<f32>, BATCH_SIZE>;
var<workgroup> aliveCount: atomic<u32>;
var<workgroup> aliveFlag: u32;

@compute @workgroup_size(16, 16)
fn main(
    @builtin(workgroup_id) wgid: vec3<u32>,
    @builtin(local_invocation_id) lid: vec3<u32>,
    @builtin(local_invocation_index) lidx: u32,
) {
    let tileX = wgid.x;
    let tileY = wgid.y;
    let tileId = tileY * uniforms.tileWidth + tileX;

    let pixelX = tileX * TILE_SIZE + lid.x;
    let pixelY = tileY * TILE_SIZE + lid.y;
    let px = f32(pixelX) + 0.5;
    let py = f32(pixelY) + 0.5;

    let inside = pixelX < uniforms.viewportWidth && pixelY < uniforms.viewportHeight;
    var done = !inside;

    // Tile's intersection range (CSR format)
    let rangeStart = tileOffsets[tileId];
    let rangeEnd = tileOffsets[tileId + 1u];
    let numInTile = rangeEnd - rangeStart;
    let numBatches = (numInTile + BATCH_SIZE - 1u) / BATCH_SIZE;

    // Accumulation state
    var T = 1.0f;
    var color = vec3<f32>(0.0, 0.0, 0.0);
    var accDepth = 0.0f;

    for (var b = 0u; b < numBatches; b++) {
        // Early-exit once all 256 pixels in this tile are done (T < 1e-4 or outside viewport).
        if (lidx == 0u) {
            atomicStore(&aliveCount, 0u);
        }
        workgroupBarrier();

        if (!done) {
            atomicAdd(&aliveCount, 1u);
        }
        workgroupBarrier();

        if (lidx == 0u) {
            aliveFlag = atomicLoad(&aliveCount);
        }
        if (workgroupUniformLoad(&aliveFlag) == 0u) {
            break;
        }

        // Collaborative load into shared memory
        let batchStart = rangeStart + b * BATCH_SIZE;
        let loadIdx = batchStart + lidx;
        if (loadIdx < rangeEnd) {
            let g = isectVals[loadIdx];
            let splat = splatData[g];
            s_mean2d[lidx] = splat.mean2d;
            // Pre-scale conic for exp2(-0.7213475204444817 * (c.x*dx^2 - 2*c.y*dx*dy + c.z*dy^2))
            // Y-axis is flipped relative to OpenGL clip space, so negate off-diagonal cross term.
            // Pack depth into conic.w for depth/rgbd modes.
            let c = splat.conic;
            s_conic[lidx] = vec4<f32>(
                -0.7213475204444817 * c.x,
                1.4426950408889634 * c.y,
                -0.7213475204444817 * c.z,
                splat.depth
            );

            var opacity = splat.color.a;
            if (uniforms.antialiasing != 0u) {
                opacity *= splat.compensation;
            }
            s_color[lidx] = vec4<f32>(splat.color.rgb, opacity);
        }

        // Synchronize after load
        workgroupBarrier();

        // Process batch
        let batchSize = min(BATCH_SIZE, rangeEnd - batchStart);
        for (var t = 0u; t < batchSize; t++) {
            if (done) { break; }

            let mean = s_mean2d[t];
            let conic = s_conic[t].xyz;
            let splatDepth = s_conic[t].w;
            let rgba = s_color[t];

            let delta = mean - vec2<f32>(px, py);
            let power = delta.x * (conic.x * delta.x + conic.y * delta.y) +
                        conic.z * delta.y * delta.y;

            if (!(rgba.a > 0.0)) { continue; }
            if (!(power <= 0.0)) { continue; }

            let alpha = min(0.99, rgba.a * exp2(power));
            if (!(alpha >= uniforms.alphaThreshold)) { continue; }

            // Accumulate threshold-crossing splat before terminating transmittance
            let weight = alpha * T;
            color += rgba.rgb * weight;

            if (uniforms.renderMode != RENDER_MODE_RGB) {
                accDepth += splatDepth * weight;
            }

            let nextT = T * (1.0 - alpha);
            T = nextT;
            if (nextT < 1e-4) {
                done = true;
                break;
            }
        }
    }

    // Write output
    if (inside) {
        let pixelId = pixelY * uniforms.viewportWidth + pixelX;
        let rasterAlpha = 1.0 - T;

        if (uniforms.renderMode == RENDER_MODE_DEPTH) {
            let nearP = uniforms.nearPlane;
            let farP = uniforms.farPlane;
            // normDepth is already premultiplied by rasterAlpha (= sum(weight_i))
            let normDepth = clamp((accDepth - nearP * rasterAlpha) / max(farP - nearP, 1e-6), 0.0, 1.0);
            outputColor[pixelId] = vec4<f32>(vec3<f32>(normDepth), rasterAlpha);
        } else if (uniforms.renderMode == RENDER_MODE_RGBD) {
            let nearP = uniforms.nearPlane;
            let farP = uniforms.farPlane;
            let normDepth = clamp((accDepth - nearP * rasterAlpha) / max(farP - nearP, 1e-6), 0.0, 1.0);
            outputColor[pixelId] = vec4<f32>(color, normDepth);
        } else {
            outputColor[pixelId] = vec4<f32>(color, rasterAlpha);
        }
    }
}
`;
// =============================================
// Stage 5: Blit (Copy Storage Buffer to Texture)
// =============================================
/**
 * Fullscreen triangle that reads from the output storage buffer and writes
 * to the color attachment texture. Avoids requiring STORAGE_BINDING on the
 * render target texture.
 *
 * Bindings:
 * - group(0) binding(0): outputColor (storage read, vec4<f32> array)
 * - group(0) binding(1): blitParams (uniform, vec2<u32>: width, height)
 *
 * Entry points:
 * - vs_blit: Generates fullscreen triangle (3 vertices, no vertex buffer)
 * - fs_blit: Reads pixel color from storage buffer by position
 */
export const blitSource = /* wgsl */ `
@group(0) @binding(0) var<storage, read> outputColor: array<vec4<f32>>;
@group(0) @binding(1) var<uniform> blitParams: vec4<u32>;

@vertex
fn vs_blit(@builtin(vertex_index) vid: u32) -> @builtin(position) vec4<f32> {
    // Fullscreen triangle: 3 vertices cover clip space
    let x = f32(i32(vid & 1u) * 4 - 1);
    let y = f32(i32(vid & 2u) * 2 - 1);
    return vec4<f32>(x, y, 0.0, 1.0);
}

@fragment
fn fs_blit(@builtin(position) pos: vec4<f32>) -> @location(0) vec4<f32> {
    let pixelX = u32(pos.x);
    let pixelY = u32(pos.y);
    let width = blitParams.x;
    let height = blitParams.y;
    if (pixelX >= width || pixelY >= height) {
        return vec4<f32>(0.0, 0.0, 0.0, 0.0);
    }
    let idx = pixelY * width + pixelX;
    return outputColor[idx];
}
`;
