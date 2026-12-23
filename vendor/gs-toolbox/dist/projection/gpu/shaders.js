// Preprocess Projection Shader
// =============================
// Full preprocess compute shader for Gaussian splatting projection.
// Composes all shared WGSL modules (constants, structs, math, projection,
// spherical-harmonics) with the preprocess-full main body into a single
// string constant — no bundler imports needed.
//
// This shader transforms raw Gaussian data into screen-space SplatData
// (48 bytes each), quantized u32 depths for radix sort, and initialized
// indices [0..N).
//
// Adapted from webgpu/src/shaders/ with all shared modules inlined.
// Uniform layout matches renderer.ts packing (56 floats = 224 bytes).
/**
 * Preprocess WGSL shader source for GPU Gaussian projection.
 *
 * Bindings:
 * - group(0) binding(0): Uniforms (uniform buffer, 224 bytes)
 * - group(0) binding(1): gaussians (storage buffer, Gaussian array, read-only)
 * - group(0) binding(2): shCoeffs (storage buffer, f32 array, read-only)
 * - group(0) binding(3): splatData (storage buffer, SplatData array, read-write)
 * - group(0) binding(4): depths (storage buffer, u32 array, read-write)
 * - group(0) binding(5): indices (storage buffer, u32 array, read-write)
 *
 * Entry points:
 * - main: @compute @workgroup_size(256)
 */
export const preprocessShaderSource = /* wgsl */ `
// =============================================
// Shared Constants
// =============================================

// Camera models
const CAMERA_PINHOLE: u32 = 0u;
const CAMERA_ORTHO: u32 = 1u;

// Render modes
const RENDER_MODE_RGB: u32 = 0u;
const RENDER_MODE_DEPTH: u32 = 1u;
const RENDER_MODE_RGBD: u32 = 2u;

// Alpha threshold (1/255 for early fragment rejection)
const ALPHA_THRESHOLD: f32 = 0.00392156862745098;

// Spherical Harmonics coefficients
const SH_C0: f32 = 0.2820947917738781;
const SH_C1: f32 = 0.48860251190292;
const SH_C2_0: f32 = 1.092548430592079;
const SH_C2_1: f32 = 0.9461746957575601;
const SH_C2_2: f32 = 0.3153915652525201;
const SH_C2_3: f32 = 0.5462742152960395;
const SH_C3_0: f32 = 2.285228997322329;
const SH_C3_1: f32 = 0.4570457994644658;
const SH_C3_2: f32 = 1.445305721320277;
const SH_C3_3: f32 = 1.865881662950577;
const SH_C3_4: f32 = 1.119528997770346;
const SH_C3_5: f32 = 0.5900435899266435;

// =============================================
// Shared Structs
// =============================================

struct Uniforms {
    viewMatrix: mat4x4<f32>,
    projMatrix: mat4x4<f32>,
    viewport: vec4<f32>,      // width, height, focalX, focalY
    camPos: vec3<f32>,
    shDegree: u32,
    nearPlane: f32,
    farPlane: f32,
    eps2d: f32,
    antialiasing: u32,
    cameraModel: u32,
    renderMode: u32,
    numGaussians: u32,
    reverseSort: u32,
    useDepthTest: u32,
    linearOutput: u32,
    cullNear: f32,
    cullAlpha: f32,
    cullMargin: f32,
    writeIndices: u32,
};

struct Gaussian {
    position: vec3<f32>,
    opacity: f32,
    scale: vec3<f32>,
    _pad0: f32,
    rotation: vec4<f32>,     // quaternion (w, x, y, z)
    sh0: vec3<f32>,          // DC spherical harmonic term
    _pad1: f32,
};

struct SplatData {
    mean2d: vec2<f32>,       // Screen-space center (pixels)
    depth: f32,              // View-space depth
    radius: f32,             // Pixel radius for billboard
    conic: vec3<f32>,        // Inverse 2D covariance (upper triangle)
    compensation: f32,       // Anti-aliasing compensation factor
    color: vec4<f32>,        // Pre-evaluated RGB + opacity
};

// =============================================
// Shared Math Utilities
// =============================================

fn quatToMat3(q: vec4<f32>) -> mat3x3<f32> {
    let normSq = dot(q, q);
    if (!(normSq > 1.175494e-38) || !(normSq < 3.402823e+38)) {
        return mat3x3<f32>(
            1.0, 0.0, 0.0,
            0.0, 1.0, 0.0,
            0.0, 0.0, 1.0,
        );
    }
    let nq = q * inverseSqrt(normSq);
    let w = nq.x;
    let x = nq.y;
    let y = nq.z;
    let z = nq.w;
    return mat3x3<f32>(
        1.0 - 2.0*(y*y + z*z), 2.0*(x*y + w*z),       2.0*(x*z - w*y),
        2.0*(x*y - w*z),       1.0 - 2.0*(x*x + z*z), 2.0*(y*z + w*x),
        2.0*(x*z + w*y),       2.0*(y*z - w*x),       1.0 - 2.0*(x*x + y*y),
    );
}

fn calcMaxEigenvalue(a: f32, b: f32, c: f32) -> f32 {
    let mid = 0.5 * (a + c);
    let diff = 0.5 * (a - c);
    return mid + sqrt(diff * diff + b * b);
}

fn addBlur(cov2d: ptr<function, mat2x2<f32>>, eps2d: f32, det_orig: f32) -> vec2<f32> {
    let a0 = (*cov2d)[0][0];
    let c0 = (*cov2d)[1][1];
    (*cov2d)[0][0] = a0 + eps2d;
    (*cov2d)[1][1] = c0 + eps2d;
    let det_blur = det_orig + eps2d * (a0 + c0 + eps2d);
    let compensation = select(0.0, sqrt(det_orig / det_blur), det_blur > 0.0);
    return vec2<f32>(det_blur, compensation);
}

fn computeRadiusExtend(opacity: f32, compensation: f32, alphaThreshold: f32) -> f32 {
    let effectiveOpacity = opacity * compensation;
    if (!(effectiveOpacity >= alphaThreshold)) {
        return 0.0;
    }
    if (!(alphaThreshold > 0.0)) {
        return select(0.0, 3.33, effectiveOpacity > 0.0);
    }
    return min(3.33, sqrt(2.0 * log(effectiveOpacity / alphaThreshold)));
}

fn quantizeDepth(depth: f32, near: f32, far: f32) -> u32 {
    let normalized = clamp((depth - near) / max(far - near, 1e-6), 0.0, 1.0);
    return u32(min(normalized * 4294967040.0, 4294967040.0));
}

fn srgbToLinear(c: vec3<f32>) -> vec3<f32> {
    let cutoff = vec3<f32>(0.04045);
    let low = c / 12.92;
    let high = pow((c + 0.055) / 1.055, vec3<f32>(2.4));
    return select(high, low, c <= cutoff);
}

// =============================================
// Shared Projection Functions
// =============================================

fn computeCov2D_Direct(viewPos: vec3<f32>, scale: vec3<f32>, rot: vec4<f32>, isOrtho: bool, detOrig: ptr<function, f32>) -> mat2x2<f32> {
    let focalX = uniforms.viewport.z;
    let focalY = uniforms.viewport.w;

    // Rows of upper-left 3x3 view rotation W (viewMatrix is column-major)
    let wRow0 = vec3<f32>(uniforms.viewMatrix[0].x, uniforms.viewMatrix[1].x, uniforms.viewMatrix[2].x);
    let wRow1 = vec3<f32>(uniforms.viewMatrix[0].y, uniforms.viewMatrix[1].y, uniforms.viewMatrix[2].y);
    let wRow2 = vec3<f32>(uniforms.viewMatrix[0].z, uniforms.viewMatrix[1].z, uniforms.viewMatrix[2].z);

    // Direct 2-row J * W product with Zwicker tangent clamping for perspective
    var jw0: vec3<f32>;
    var jw1: vec3<f32>;
    if (isOrtho) {
        jw0 = focalX * wRow0;
        jw1 = focalY * wRow1;
    } else {
        let p00 = uniforms.projMatrix[0].x;
        let p11 = uniforms.projMatrix[1].y;
        let hasP00 = abs(p00) > 1e-6;
        let hasP11 = abs(p11) > 1e-6;
        let invP00 = select(0.0, 1.0 / p00, hasP00);
        let invP11 = select(0.0, 1.0 / p11, hasP11);
        let cxTan = -uniforms.projMatrix[2].x * invP00;
        let cyTan = -uniforms.projMatrix[2].y * invP11;
        var limX = 1.3 * abs(invP00);
        if (!hasP00) {
            limX = 0.65 * uniforms.viewport.x / max(abs(focalX), 1e-6);
        }
        var limY = 1.3 * abs(invP11);
        if (!hasP11) {
            limY = 0.65 * uniforms.viewport.y / max(abs(focalY), 1e-6);
        }
        let rz = 1.0 / viewPos.z;
        let txTan = clamp(viewPos.x * rz, cxTan - limX, cxTan + limX);
        let tyTan = clamp(viewPos.y * rz, cyTan - limY, cyTan + limY);
        let J00 = focalX * rz;
        let J11 = focalY * rz;
        jw0 = J00 * (wRow0 - txTan * wRow2);
        jw1 = J11 * (wRow1 - tyTan * wRow2);
    }

    // Direct 2-row T = (J * W) * (R * S), then cov2D = T * transpose(T)
    let R = quatToMat3(rot);
    let rs0 = R[0] * scale.x;
    let rs1 = R[1] * scale.y;
    let rs2 = R[2] * scale.z;

    let t0 = vec3<f32>(dot(jw0, rs0), dot(jw0, rs1), dot(jw0, rs2));
    let t1 = vec3<f32>(dot(jw1, rs0), dot(jw1, rs1), dot(jw1, rs2));

    let cov00 = dot(t0, t0);
    let cov01 = dot(t0, t1);
    let cov11 = dot(t1, t1);
    let tCross = cross(t0, t1);
    *detOrig = dot(tCross, tCross);

    return mat2x2<f32>(cov00, cov01, cov01, cov11);
}

// =============================================
// Shared Spherical Harmonics Evaluation
// =============================================

fn getSHCoeff(gaussianIdx: u32, coeffIdx: u32, numCoeffsPerGaussian: u32) -> vec3<f32> {
    let baseIdx = gaussianIdx * numCoeffsPerGaussian * 3u + coeffIdx * 3u;
    return vec3<f32>(shCoeffs[baseIdx], shCoeffs[baseIdx + 1u], shCoeffs[baseIdx + 2u]);
}

fn evalSH_Degree0(sh0: vec3<f32>) -> vec3<f32> {
    return sh0 * SH_C0 + 0.5;
}

fn evalSH_Degree1(sh0: vec3<f32>, gaussianIdx: u32, dir: vec3<f32>) -> vec3<f32> {
    var result = sh0 * SH_C0;
    let sh1_0 = getSHCoeff(gaussianIdx, 0u, 3u);
    let sh1_1 = getSHCoeff(gaussianIdx, 1u, 3u);
    let sh1_2 = getSHCoeff(gaussianIdx, 2u, 3u);
    result += SH_C1 * (-dir.y * sh1_0 + dir.z * sh1_1 - dir.x * sh1_2);
    return result + 0.5;
}

fn evalSH_Degree2(sh0: vec3<f32>, gaussianIdx: u32, dir: vec3<f32>) -> vec3<f32> {
    var result = sh0 * SH_C0;
    let sh1_0 = getSHCoeff(gaussianIdx, 0u, 8u);
    let sh1_1 = getSHCoeff(gaussianIdx, 1u, 8u);
    let sh1_2 = getSHCoeff(gaussianIdx, 2u, 8u);
    result += SH_C1 * (-dir.y * sh1_0 + dir.z * sh1_1 - dir.x * sh1_2);

    let x2 = dir.x * dir.x;
    let y2 = dir.y * dir.y;
    let z2 = dir.z * dir.z;
    let fTmp0B = -SH_C2_0 * dir.z;
    let fC1 = x2 - y2;
    let fS1 = 2.0 * dir.x * dir.y;
    let pSH6 = SH_C2_1 * z2 - SH_C2_2;
    let pSH7 = fTmp0B * dir.x;
    let pSH5 = fTmp0B * dir.y;
    let pSH8 = SH_C2_3 * fC1;
    let pSH4 = SH_C2_3 * fS1;

    let sh2_0 = getSHCoeff(gaussianIdx, 3u, 8u);
    let sh2_1 = getSHCoeff(gaussianIdx, 4u, 8u);
    let sh2_2 = getSHCoeff(gaussianIdx, 5u, 8u);
    let sh2_3 = getSHCoeff(gaussianIdx, 6u, 8u);
    let sh2_4 = getSHCoeff(gaussianIdx, 7u, 8u);
    result += pSH4 * sh2_0 + pSH5 * sh2_1 + pSH6 * sh2_2 + pSH7 * sh2_3 + pSH8 * sh2_4;

    return result + 0.5;
}

fn evalSH_Degree3(sh0: vec3<f32>, gaussianIdx: u32, dir: vec3<f32>) -> vec3<f32> {
    var result = sh0 * SH_C0;
    let sh1_0 = getSHCoeff(gaussianIdx, 0u, 15u);
    let sh1_1 = getSHCoeff(gaussianIdx, 1u, 15u);
    let sh1_2 = getSHCoeff(gaussianIdx, 2u, 15u);
    result += SH_C1 * (-dir.y * sh1_0 + dir.z * sh1_1 - dir.x * sh1_2);

    let x2 = dir.x * dir.x;
    let y2 = dir.y * dir.y;
    let z2 = dir.z * dir.z;
    let fTmp0B = -SH_C2_0 * dir.z;
    let fC1 = x2 - y2;
    let fS1 = 2.0 * dir.x * dir.y;
    let pSH6 = SH_C2_1 * z2 - SH_C2_2;
    let pSH7 = fTmp0B * dir.x;
    let pSH5 = fTmp0B * dir.y;
    let pSH8 = SH_C2_3 * fC1;
    let pSH4 = SH_C2_3 * fS1;

    let sh2_0 = getSHCoeff(gaussianIdx, 3u, 15u);
    let sh2_1 = getSHCoeff(gaussianIdx, 4u, 15u);
    let sh2_2 = getSHCoeff(gaussianIdx, 5u, 15u);
    let sh2_3 = getSHCoeff(gaussianIdx, 6u, 15u);
    let sh2_4 = getSHCoeff(gaussianIdx, 7u, 15u);
    result += pSH4 * sh2_0 + pSH5 * sh2_1 + pSH6 * sh2_2 + pSH7 * sh2_3 + pSH8 * sh2_4;

    let fTmp0C = -SH_C3_0 * z2 + SH_C3_1;
    let fTmp1B = SH_C3_2 * dir.z;
    let fC2 = dir.x * fC1 - dir.y * fS1;
    let fS2 = dir.x * fS1 + dir.y * fC1;
    let pSH12 = dir.z * (SH_C3_3 * z2 - SH_C3_4);
    let pSH13 = fTmp0C * dir.x;
    let pSH11 = fTmp0C * dir.y;
    let pSH14 = fTmp1B * fC1;
    let pSH10 = fTmp1B * fS1;
    let pSH15 = -SH_C3_5 * fC2;
    let pSH9 = -SH_C3_5 * fS2;

    let sh3_0 = getSHCoeff(gaussianIdx, 8u, 15u);
    let sh3_1 = getSHCoeff(gaussianIdx, 9u, 15u);
    let sh3_2 = getSHCoeff(gaussianIdx, 10u, 15u);
    let sh3_3 = getSHCoeff(gaussianIdx, 11u, 15u);
    let sh3_4 = getSHCoeff(gaussianIdx, 12u, 15u);
    let sh3_5 = getSHCoeff(gaussianIdx, 13u, 15u);
    let sh3_6 = getSHCoeff(gaussianIdx, 14u, 15u);
    result += pSH9 * sh3_0 + pSH10 * sh3_1 + pSH11 * sh3_2 + pSH12 * sh3_3 +
              pSH13 * sh3_4 + pSH14 * sh3_5 + pSH15 * sh3_6;

    return result + 0.5;
}

// =============================================
// Preprocess Main — Bindings + Compute Entry Point
// =============================================

@group(0) @binding(0) var<uniform> uniforms: Uniforms;
@group(0) @binding(1) var<storage, read> gaussians: array<Gaussian>;
@group(0) @binding(2) var<storage, read> shCoeffs: array<f32>;
@group(0) @binding(3) var<storage, read_write> splatData: array<SplatData>;
@group(0) @binding(4) var<storage, read_write> depths: array<u32>;
@group(0) @binding(5) var<storage, read_write> indices: array<u32>;

// Use 2D dispatch to handle >16M elements (65535 * 256 = 16.7M per dimension)
@compute
@workgroup_size(256)
fn main(@builtin(global_invocation_id) global_id: vec3<u32>) {
    // 2D global_id: x varies fastest, then y
    let idx = global_id.x + global_id.y * 65535u * 256u;
    // Live scenes can bind a larger input buffer than the active prefix.
    if (idx >= uniforms.numGaussians || idx >= arrayLength(&gaussians)) {
        return;
    }

    let g = gaussians[idx];
    var splat: SplatData;

    // 1. View-space transform
    let viewPos4 = uniforms.viewMatrix * vec4<f32>(g.position, 1.0);
    let viewPos = viewPos4.xyz;
    let sortDepth = quantizeDepth(-viewPos.z, uniforms.nearPlane, uniforms.farPlane);

    // Initialize output only on frames that are about to sort. When sort is
    // skipped, preserving the previous sorted index buffer keeps translation-
    // only camera updates cheap without changing depth order.
    if (uniforms.writeIndices != 0u) {
        indices[idx] = idx;
    }

    // 2. Frustum culling (skip viewPos.z check for ortho; clip-Z enforces exact near)
    let isOrtho = uniforms.cameraModel == CAMERA_ORTHO;
    if (!isOrtho && !(viewPos.z <= uniforms.cullNear && viewPos.z < 0.0)) {
        splatData[idx].radius = 0.0;
        depths[idx] = sortDepth;
        return;
    }

    // 3. Clip-space projection + clip-Z culling (XY culled after radius computation)
    let clipPos = uniforms.projMatrix * viewPos4;
    if (!(clipPos.w > 0.0) || !(clipPos.z >= -clipPos.w) || !(clipPos.z <= clipPos.w)) {
        splatData[idx].radius = 0.0;
        depths[idx] = sortDepth;
        return;
    }

    // 4-5. Direct 2-row J*W*R*S covariance projection to 2D
    var detOrig = 0.0;
    var cov2D = computeCov2D_Direct(viewPos, g.scale, g.rotation, isOrtho, &detOrig);

    // 6. Anti-aliasing blur
    var compensation = 1.0;
    var det = 0.0;
    if (uniforms.antialiasing != 0u) {
        let blur_result = addBlur(&cov2D, uniforms.eps2d, detOrig);
        det = blur_result.x;
        if (!(det > 0.0)) {
            splatData[idx].radius = 0.0;
            depths[idx] = sortDepth;
            return;
        }
        compensation = blur_result.y;
    } else {
        let a0 = cov2D[0][0];
        let c0 = cov2D[1][1];
        cov2D[0][0] = a0 + uniforms.eps2d;
        cov2D[1][1] = c0 + uniforms.eps2d;
        det = detOrig + uniforms.eps2d * (a0 + c0 + uniforms.eps2d);
    }

    // 7. Max eigenvalue for radius
    let a = cov2D[0][0];
    let b = cov2D[0][1];
    let c = cov2D[1][1];
    let maxEigenvalue = calcMaxEigenvalue(a, b, c);

    // 8. Opacity-aware radius (configurable alpha threshold, fail-closed on NaN)
    let extend = computeRadiusExtend(g.opacity, compensation, uniforms.cullAlpha);
    if (!(extend > 0.0)) {
        splatData[idx].radius = 0.0;
        depths[idx] = sortDepth;
        return;
    }
    let radiusPx = ceil(extend * sqrt(maxEigenvalue));
    if (!(radiusPx > 0.0)) {
        splatData[idx].radius = 0.0;
        depths[idx] = sortDepth;
        return;
    }

    // 9. Screen-space position + post-radius screen-rect intersection cull
    let ndc = clipPos.xy / clipPos.w;
    let viewportWidth = uniforms.viewport.x;
    let viewportHeight = uniforms.viewport.y;
    let screenX = (ndc.x * 0.5 + 0.5) * viewportWidth;
    let screenY = (0.5 - ndc.y * 0.5) * viewportHeight;
    if (!(screenX + radiusPx >= 0.0) || !(screenX - radiusPx <= viewportWidth) ||
        !(screenY + radiusPx >= 0.0) || !(screenY - radiusPx <= viewportHeight)) {
        splatData[idx].radius = 0.0;
        depths[idx] = sortDepth;
        return;
    }

    // 10. Conic (inverse covariance, reusing subtraction-free det, fail-closed on non-positive/NaN)
    if (!(det > 0.0)) {
        splatData[idx].radius = 0.0;
        depths[idx] = sortDepth;
        return;
    }
    let invDet = 1.0 / det;
    let conic = vec3<f32>(c * invDet, -b * invDet, a * invDet);

    // 11. SH evaluation (view-dependent color)
    var color: vec3<f32>;
    if (uniforms.shDegree == 0u) {
        color = evalSH_Degree0(g.sh0);
    } else {
        var shDir: vec3<f32>;
        if (isOrtho) {
            let orthoRaw = -vec3<f32>(uniforms.viewMatrix[0].z, uniforms.viewMatrix[1].z, uniforms.viewMatrix[2].z);
            let orthoLenSq = dot(orthoRaw, orthoRaw);
            shDir = select(vec3<f32>(0.0, 0.0, -1.0), orthoRaw * inverseSqrt(orthoLenSq), orthoLenSq > 1e-20);
        } else {
            let viewDir = normalize(g.position - uniforms.camPos);
            shDir = viewDir;
        }
        if (uniforms.shDegree == 1u) {
            color = evalSH_Degree1(g.sh0, idx, shDir);
        } else if (uniforms.shDegree == 2u) {
            color = evalSH_Degree2(g.sh0, idx, shDir);
        } else {
            color = evalSH_Degree3(g.sh0, idx, shDir);
        }
    }

    // 12. Pack output
    splat.mean2d = vec2<f32>(screenX, screenY);
    splat.depth = -viewPos.z;
    splat.radius = radiusPx;
    splat.conic = conic;
    splat.compensation = compensation;

    // Apply sRGB to linear conversion for Three.js compositing
    var finalColor = clamp(color, vec3<f32>(0.0), vec3<f32>(1.0));
    if (uniforms.linearOutput != 0u) {
        finalColor = srgbToLinear(finalColor);
    }
    splat.color = vec4<f32>(finalColor, g.opacity);

    splatData[idx] = splat;
    depths[idx] = sortDepth;
}
`;
