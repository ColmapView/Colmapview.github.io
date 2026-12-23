// Billboard Rasterization Shader
// ==============================
// WGSL vertex+fragment shader for instanced billboard Gaussian splatting.
//
// Vertex shader: Expands each Gaussian into a screen-aligned quad (4 verts per instance, triangle strip).
//   Reads precomputed SplatData (screen position, radius, conic, color) via sorted indices.
//   No redundant projection — all per-Gaussian computation is done in the preprocess stage.
//
// Fragment shader: Evaluates 2D Gaussian falloff using the pre-scaled inverse covariance (conic).
//   alpha = opacity * exp(-0.5 * d^T * Σ^(-1) * d)
//   Supports RGB, depth, and RGBD render modes.
//
// Adapted from webgpu/src/shaders/gaussian-fast.wgsl with a stripped-down uniform struct
// (removed viewMatrix, camPos, shDegree, eps2d, cameraModel, linearOutput which are
// preprocess-only concerns).
/**
 * Billboard WGSL shader source for GPU Gaussian rasterization.
 *
 * Bindings:
 * - group(0) binding(0): Uniforms (uniform buffer, 112 bytes)
 * - group(0) binding(1): sortedIndices (storage buffer, u32 array)
 * - group(0) binding(2): splatData (storage buffer, SplatData array)
 *
 * Entry points:
 * - vs_main: Instanced billboard quad expansion (4 verts per Gaussian, triangle-strip)
 * - fs_main: Gaussian falloff + render mode selection
 */
export const billboardShaderSource = /* wgsl */ `
// Render modes
const RENDER_MODE_RGB: u32 = 0u;
const RENDER_MODE_DEPTH: u32 = 1u;
const RENDER_MODE_RGBD: u32 = 2u;

struct Uniforms {
    projMatrix: mat4x4<f32>,   // offset 0 (64 bytes) — for depth test
    viewport: vec4<f32>,       // offset 64: (width, height, nearPlane, farPlane)
    antialiasing: u32,         // offset 80
    renderMode: u32,           // offset 84
    numGaussians: u32,         // offset 88
    reverseSort: u32,          // offset 92
    useDepthTest: u32,         // offset 96
    alphaThreshold: f32,       // offset 100
    // padding to 112 bytes (next 16-byte boundary after 104)
    _pad0: u32,                // offset 104
    _pad1: u32,                // offset 108
};

// Precomputed per-Gaussian data (from preprocess shader)
struct SplatData {
    mean2d: vec2<f32>,
    depth: f32,
    radius: f32,
    conic: vec3<f32>,
    compensation: f32,
    color: vec4<f32>,
};

@group(0) @binding(0) var<uniform> uniforms: Uniforms;
@group(0) @binding(1) var<storage, read> sortedIndices: array<u32>;
@group(0) @binding(2) var<storage, read> splatData: array<SplatData>;

// Billboard vertices (triangle strip forming a quad)
const QUAD_VERTICES = array<vec2<f32>, 4>(
    vec2<f32>(-1.0, -1.0),
    vec2<f32>( 1.0, -1.0),
    vec2<f32>(-1.0,  1.0),
    vec2<f32>( 1.0,  1.0),
);

struct VertexOutput {
    @builtin(position) position: vec4<f32>,
    @location(0) @interpolate(flat) color: vec4<f32>,
    @location(1) @interpolate(flat) conic: vec3<f32>,
    @location(2) uv: vec2<f32>,
    @location(3) @interpolate(flat) depth: f32,
};

@vertex
fn vs_main(
    @builtin(vertex_index) vertexIndex: u32,
    @builtin(instance_index) instanceIndex: u32,
) -> VertexOutput {
    var output: VertexOutput;

    if (instanceIndex >= uniforms.numGaussians) {
        output.position = vec4<f32>(0.0, 0.0, -2.0, 1.0);
        output.color = vec4<f32>(0.0);
        output.conic = vec3<f32>(0.0);
        output.uv = vec2<f32>(0.0);
        output.depth = 0.0;
        return output;
    }

    var splatIdx = instanceIndex;

    // Support reverse sort order for "over" blending (back-to-front)
    // Radix sort produces front-to-back order, so reverse for over blending
    if (uniforms.reverseSort != 0u && uniforms.numGaussians > 0u) {
        splatIdx = uniforms.numGaussians - 1u - splatIdx;
    }

    // Get sorted Gaussian index
    let gaussianIdx = sortedIndices[splatIdx];
    let splat = splatData[gaussianIdx];

    // Check if Gaussian was culled (radius = 0 or NaN, fail-closed)
    if (!(splat.radius > 0.0)) {
        output.position = vec4<f32>(0.0, 0.0, -2.0, 1.0);
        output.color = vec4<f32>(0.0);
        output.conic = vec3<f32>(0.0);
        output.uv = vec2<f32>(0.0);
        output.depth = 0.0;
        return output;
    }

    let viewportWidth = uniforms.viewport.x;
    let viewportHeight = uniforms.viewport.y;

    // Read precomputed screen position and radius
    let screenPos = splat.mean2d;
    let radiusPx = splat.radius;

    // Convert screen position to NDC
    // Note: No Y flip needed for WebGPU (framebuffer Y=0 is at top)
    let ndcX = (screenPos.x / viewportWidth) * 2.0 - 1.0;
    let ndcY = 1.0 - (screenPos.y / viewportHeight) * 2.0;

    // Expand oriented quad along 2D ellipse principal axes derived from conic (subtraction-free).
    // Note: output.uv is in (+ndcX, +ndcY) pixel-scaled coordinates matching preprocess conic.y sign.
    let c = splat.conic;
    let quadVert = QUAD_VERTICES[vertexIndex];
    var axis1 = vec2<f32>(radiusPx, 0.0);
    var axis2 = vec2<f32>(0.0, radiusPx);
    let detC = c.x * c.z - c.y * c.y;
    if (detC > 0.0 && c.x > 0.0 && c.z > 0.0) {
        // Cancel common 1/detC factor across eigenvectors and eigenvalue ratio
        let mid = 0.5 * (c.z + c.x);
        let halfDiff = 0.5 * (c.z - c.x);
        let halfDelta = sqrt(halfDiff * halfDiff + c.y * c.y);
        let Lambda = mid + halfDelta;
        if (Lambda > 0.0) {
            var dir1: vec2<f32>;
            if (abs(c.y) > 1e-12 * max(c.z, c.x)) {
                if (halfDiff >= 0.0) {
                    dir1 = vec2<f32>(halfDiff + halfDelta, -c.y);
                } else {
                    dir1 = vec2<f32>(-c.y, -halfDiff + halfDelta);
                }
                let lenSq = dot(dir1, dir1);
                dir1 = select(vec2<f32>(1.0, 0.0), dir1 * inverseSqrt(lenSq), lenSq > 0.0);
            } else {
                dir1 = select(vec2<f32>(0.0, 1.0), vec2<f32>(1.0, 0.0), c.z >= c.x);
            }
            let dir2 = vec2<f32>(-dir1.y, dir1.x);
            let minorPx = min(radiusPx, max(0.5, radiusPx * (sqrt(detC) / Lambda)));
            axis1 = dir1 * radiusPx;
            axis2 = dir2 * minorPx;
        }
    }
    let offsetPx = quadVert.x * axis1 + quadVert.y * axis2;
    let finalNdc = vec2<f32>(ndcX, ndcY) + vec2<f32>(
        2.0 * offsetPx.x / viewportWidth,
        2.0 * offsetPx.y / viewportHeight
    );

    // Compute depth based on mode
    var ndcZ = 0.5;  // Default: fixed depth (splats sorted by radix sort)
    if (uniforms.useDepthTest != 0u) {
        // Use projection matrix to compute proper NDC depth
        // splat.depth is stored as positive view-space distance (= -viewPos.z)
        // So view_z = -splat.depth
        let view_z = -splat.depth;

        // Apply projection matrix Z components
        // For perspective: clip_z = proj[2][2] * z + proj[3][2]
        //                  clip_w = proj[2][3] * z + proj[3][3]
        // In WGSL, matrix is column-major: mat[col][row]
        let clip_z = uniforms.projMatrix[2][2] * view_z + uniforms.projMatrix[3][2];
        let clip_w = uniforms.projMatrix[2][3] * view_z + uniforms.projMatrix[3][3];

        // Remap OpenGL [-1, 1] NDC depth to WebGPU [0, 1]
        ndcZ = clamp(0.5 * (clip_z / clip_w) + 0.5, 0.0, 1.0);
    }

    // Pre-multiply opacity * compensation and -0.5 * log2(e) * conic once per vertex
    var opacity = splat.color.w;
    if (uniforms.antialiasing != 0u) {
        opacity *= splat.compensation;
    }

    output.position = vec4<f32>(finalNdc, ndcZ, 1.0);
    output.uv = offsetPx;
    output.conic = vec3<f32>(-0.7213475204444817 * c.x, -1.4426950408889634 * c.y, -0.7213475204444817 * c.z);
    output.color = vec4<f32>(splat.color.rgb, opacity);
    output.depth = splat.depth;

    return output;
}

@fragment
fn fs_main(input: VertexOutput) -> @location(0) vec4<f32> {
    let opacity = input.color.w;
    if (!(opacity > 0.0)) {
        discard;
    }

    // Gaussian falloff using pre-scaled conic (-0.5*log2(e)*c.x, -log2(e)*c.y, -0.5*log2(e)*c.z)
    let d = input.uv;
    let c = input.conic;
    let power = d.x * (c.x * d.x + c.y * d.y) + c.z * d.y * d.y;

    if (!(power <= 0.0)) {
        discard;
    }

    let alpha = min(0.99, opacity * exp2(power));

    // Alpha threshold (fail-closed on NaN)
    if (!(alpha >= uniforms.alphaThreshold)) {
        discard;
    }

    // Render mode handling
    let nearPlane = uniforms.viewport.z;
    let farPlane = uniforms.viewport.w;

    if (uniforms.renderMode == RENDER_MODE_DEPTH) {
        let normalizedDepth = clamp((input.depth - nearPlane) / max(farPlane - nearPlane, 1e-6), 0.0, 1.0);
        return vec4<f32>(vec3<f32>(normalizedDepth) * alpha, alpha);
    } else if (uniforms.renderMode == RENDER_MODE_RGBD) {
        // Keep alpha in .a so hardware alpha blending is not corrupted by depth
        return vec4<f32>(input.color.rgb * alpha, alpha);
    } else {
        return vec4<f32>(input.color.rgb * alpha, alpha);
    }
}
`;
