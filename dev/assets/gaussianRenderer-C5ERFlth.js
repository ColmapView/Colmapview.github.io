import{b8 as w,b7 as B,b9 as N,ec as q,b5 as _,b6 as T,dn as M,dr as $,ed as K}from"./index-DlXKV7y1.js";import{n as R,r as I,g as O}from"./webGpuSplatTelemetry-BN4fPN_t.js";import{g as j}from"./splatRenderBackground-DpZAMul8.js";const J=`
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
`;class Z extends Error{constructor(e,t){super(`${e} does not support ${t}`),this.name="UnsupportedGPUSortCapabilityError"}}function Q(i,e){const t=Math.ceil(i/e),r=65535;if(t<=r)return[t,1];const s=r,o=Math.ceil(t/r);return[s,o]}const ee={pinhole:0,ortho:1};class te{constructor(e,t){this.name="Preprocess",this.configured=!1,this.count=0,this.bindGroup=null,this.device=e,this.shaderModule=e.createShaderModule({code:J}),this.pipeline=e.createComputePipeline({layout:"auto",compute:{module:this.shaderModule,entryPoint:"main"}}),this.uniformBuffer=e.createBuffer({size:256,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST}),this.dummySHBuffer=e.createBuffer({size:16,usage:GPUBufferUsage.STORAGE}),this.uniformData=new Float32Array(56),this.uniformIntView=new Uint32Array(this.uniformData.buffer)}configure(e){this.count=e.count;const t=e.buffers.shCoeffs??this.dummySHBuffer;this.bindGroup=this.device.createBindGroup({layout:this.pipeline.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:this.uniformBuffer}},{binding:1,resource:{buffer:e.buffers.gaussians}},{binding:2,resource:{buffer:t}},{binding:3,resource:{buffer:e.buffers.splatData}},{binding:4,resource:{buffer:e.buffers.depths}},{binding:5,resource:{buffer:e.buffers.indices}}]}),this.configured=!0}setUniforms(e){const t=this.uniformData,r=this.uniformIntView;t.set(e.viewMatrix,0),t.set(e.projMatrix,16),t[32]=e.viewportWidth,t[33]=e.viewportHeight,t[34]=e.focalX,t[35]=e.focalY,t[36]=e.camPos[0],t[37]=e.camPos[1],t[38]=e.camPos[2],r[39]=e.shDegree,t[40]=e.nearPlane,t[41]=e.farPlane,t[42]=e.eps2d??.3,r[43]=e.antialiasing??!0?1:0,r[44]=ee[e.cameraModel??"pinhole"],r[45]=e.renderMode??0,r[46]=e.numGaussians,r[47]=0,r[48]=0,r[49]=e.linearOutput??!1?1:0,t[50]=e.cullNear??-.1,t[51]=e.cullAlpha??1/255,t[52]=e.cullMargin??1.2,r[53]=e.writeIndices??!0?1:0,this.device.queue.writeBuffer(this.uniformBuffer,0,t)}executeInPass(e){if(!this.configured||!this.bindGroup)return;const[t,r]=Q(this.count,256);e.setPipeline(this.pipeline),e.setBindGroup(0,this.bindGroup),e.dispatchWorkgroups(t,r)}execute(e){if(!this.configured||!this.bindGroup)return;const t=e.beginComputePass();this.executeInPass(t),t.end()}destroy(){this.uniformBuffer.destroy(),this.dummySHBuffer.destroy(),this.bindGroup=null,this.configured=!1}}const re=`
// Radix Sort - Histogram Pass
// ============================
// Part 1 of 3-stage radix sort (histogram -> scan -> scatter)
//
// Purpose: Count occurrences of each 8-bit digit (0-255) within each workgroup's
// portion of the data. These local histograms are later combined by the scan pass.
//
// Algorithm:
// 1. Each workgroup processes a contiguous chunk of elements
// 2. Threads collaboratively count digits using shared memory atomics
// 3. Final histogram is written to global memory (256 counts per workgroup)
//
// Performance: O(n/numWorkgroups) per workgroup, highly parallel

struct Uniforms {
    count: u32,
    shift: u32,      // Bit shift for current pass (0, 8, 16, 24)
    numWorkgroups: u32,
    _pad: u32,
};

@group(0) @binding(0) var<storage, read> depths: array<u32>;
@group(0) @binding(1) var<storage, read_write> histograms: array<u32>;  // 256 * numWorkgroups
@group(0) @binding(2) var<uniform> uniforms: Uniforms;

var<workgroup> localHistogram: array<atomic<u32>, 256>;

@compute
@workgroup_size(256)
fn main(
    @builtin(global_invocation_id) global_id: vec3<u32>,
    @builtin(local_invocation_id) local_id: vec3<u32>,
    @builtin(workgroup_id) wg_id: vec3<u32>
) {
    // Initialize local histogram
    atomicStore(&localHistogram[local_id.x], 0u);
    workgroupBarrier();

    // Each thread processes multiple elements
    let elementsPerWorkgroup = (uniforms.count + uniforms.numWorkgroups - 1u) / uniforms.numWorkgroups;
    let startIdx = wg_id.x * elementsPerWorkgroup;
    let endIdx = min(startIdx + elementsPerWorkgroup, uniforms.count);

    // Count digits for this workgroup's elements
    var idx = startIdx + local_id.x;
    while (idx < endIdx) {
        let depth = depths[idx];
        let digit = (depth >> uniforms.shift) & 0xFFu;
        atomicAdd(&localHistogram[digit], 1u);
        idx += 256u;
    }

    workgroupBarrier();

    // Write local histogram to global memory
    let globalOffset = wg_id.x * 256u + local_id.x;
    histograms[globalOffset] = atomicLoad(&localHistogram[local_id.x]);
}
`,ie=`
// Radix Sort - Prefix Sum (Scan) Pass
// =====================================
// Part 2 of 3-stage radix sort (histogram -> scan -> scatter)
//
// Algorithm: Blelloch Parallel Prefix Sum
// Source: Blelloch, G.E. "Prefix Sums and Their Applications" CMU-CS-90-190, 1990
// Reference: https://www.cs.cmu.edu/~guyb/papers/Ble93.pdf
//
// Purpose: Compute global write offsets for each digit by performing prefix sum
// across all workgroup histograms. This determines where each digit's elements
// should be placed in the final sorted order.
//
// Algorithm (Blelloch parallel scan):
// 1. Sum each digit's count across all workgroups (column sum)
// 2. Perform exclusive prefix sum across 256 digits
// 3. Add global offsets back to per-workgroup histograms
//
// After this pass, histograms[wg * 256 + digit] contains the global starting
// index for elements with that digit in that workgroup.
//
// Performance: O(numWorkgroups * 256), runs on single workgroup

struct Uniforms {
    numWorkgroups: u32,
    _pad0: u32,
    _pad1: u32,
    _pad2: u32,
};

@group(0) @binding(0) var<storage, read_write> histograms: array<u32>;  // 256 * numWorkgroups
@group(0) @binding(1) var<storage, read_write> globalOffsets: array<u32>;  // 256 digit offsets
@group(0) @binding(2) var<uniform> uniforms: Uniforms;

var<workgroup> temp: array<u32, 256>;

// Single workgroup processes all 256 digits
// Each digit sums its histogram across all workgroups
@compute
@workgroup_size(256)
fn main(
    @builtin(local_invocation_id) local_id: vec3<u32>
) {
    let digit = local_id.x;

    // Sum this digit's count across all workgroups
    var digitTotal = 0u;
    for (var wg = 0u; wg < uniforms.numWorkgroups; wg++) {
        let count = histograms[wg * 256u + digit];
        // Store prefix sum for this workgroup
        histograms[wg * 256u + digit] = digitTotal;
        digitTotal += count;
    }

    // Store digit total in shared memory
    temp[digit] = digitTotal;
    workgroupBarrier();

    // Parallel prefix sum across digits (Blelloch scan)
    // Up-sweep
    for (var stride = 1u; stride < 256u; stride *= 2u) {
        let idx = (digit + 1u) * stride * 2u - 1u;
        if (idx < 256u) {
            temp[idx] += temp[idx - stride];
        }
        workgroupBarrier();
    }

    // Clear last element for exclusive scan
    if (digit == 255u) {
        temp[255u] = 0u;
    }
    workgroupBarrier();

    // Down-sweep
    for (var stride = 128u; stride > 0u; stride /= 2u) {
        let idx = (digit + 1u) * stride * 2u - 1u;
        if (idx < 256u) {
            let t = temp[idx - stride];
            temp[idx - stride] = temp[idx];
            temp[idx] += t;
        }
        workgroupBarrier();
    }

    // Write global offset for this digit
    globalOffsets[digit] = temp[digit];

    // Update histograms with global offsets
    for (var wg = 0u; wg < uniforms.numWorkgroups; wg++) {
        histograms[wg * 256u + digit] += temp[digit];
    }
}
`,se=`
// Radix Sort - Stable Scatter Pass
// =================================
// Part 3 of 3-stage radix sort (histogram -> scan -> scatter)
//
// Stability: Uses an 8-word bitmask per digit + countOneBits (countBefore) to
// compute deterministic, stable destinations within each 256-element batch.
// Workgroup memory: localOffsets (1 KiB) + digitMasks (8 KiB) = 9 KiB (< 16 KiB).

struct Uniforms {
    count: u32,
    shift: u32,
    numWorkgroups: u32,
    _pad: u32,
};

@group(0) @binding(0) var<storage, read> depthsIn: array<u32>;
@group(0) @binding(1) var<storage, read> indicesIn: array<u32>;
@group(0) @binding(2) var<storage, read_write> depthsOut: array<u32>;
@group(0) @binding(3) var<storage, read_write> indicesOut: array<u32>;
@group(0) @binding(4) var<storage, read_write> histograms: array<u32>;  // Pre-computed offsets per workgroup
@group(0) @binding(5) var<uniform> uniforms: Uniforms;

var<workgroup> localOffsets: array<u32, 256>;            // Running base offset per digit (1 KiB)
var<workgroup> digitMasks: array<atomic<u32>, 256 * 8>;  // 256-bit presence mask per digit (8 KiB)

@compute
@workgroup_size(256)
fn main(
    @builtin(global_invocation_id) global_id: vec3<u32>,
    @builtin(local_invocation_id) local_id: vec3<u32>,
    @builtin(workgroup_id) wg_id: vec3<u32>
) {
    let tid = local_id.x;
    let myWord = tid >> 5u;
    let myBitMask = 1u << (tid & 31u);
    let lowerMask = myBitMask - 1u;

    // Load workgroup's base offsets and clear presence masks before first batch
    localOffsets[tid] = histograms[wg_id.x * 256u + tid];
    for (var w = 0u; w < 8u; w++) {
        atomicStore(&digitMasks[w * 256u + tid], 0u);
    }
    workgroupBarrier();

    // Each workgroup processes a contiguous chunk
    let elementsPerWorkgroup = (uniforms.count + uniforms.numWorkgroups - 1u) / uniforms.numWorkgroups;
    let startIdx = wg_id.x * elementsPerWorkgroup;
    let endIdx = min(startIdx + elementsPerWorkgroup, uniforms.count);

    // Process in batches of 256
    var batchStart = startIdx;
    while (batchStart < endIdx) {
        let batchEnd = min(batchStart + 256u, endIdx);
        let batchSize = batchEnd - batchStart;
        let idx = batchStart + tid;
        let inBounds = tid < batchSize;

        // Step 1: Load element, compute digit, set thread bit in digit mask
        var depth = 0u;
        var origIdx = 0u;
        var digit = 0u;

        if (inBounds) {
            depth = depthsIn[idx];
            origIdx = indicesIn[idx];
            digit = (depth >> uniforms.shift) & 0xFFu;
            atomicOr(&digitMasks[myWord * 256u + digit], myBitMask);
        }
        workgroupBarrier();

        // Step 2: Stable destination via popcount of lower bits; count digit totals before barrier
        var destIdx = 0u;
        if (inBounds) {
            var countBefore = 0u;
            for (var w = 0u; w < myWord; w++) {
                countBefore += countOneBits(atomicLoad(&digitMasks[w * 256u + digit]));
            }
            countBefore += countOneBits(atomicLoad(&digitMasks[myWord * 256u + digit]) & lowerMask);
            destIdx = localOffsets[digit] + countBefore;
        }
        let hasNextBatch = batchEnd < endIdx;
        var batchDigitCount = 0u;
        if (hasNextBatch) {
            for (var w = 0u; w < 8u; w++) {
                batchDigitCount += countOneBits(atomicLoad(&digitMasks[w * 256u + tid]));
            }
        }
        if (inBounds) {
            depthsOut[destIdx] = depth;
            indicesOut[destIdx] = origIdx;
        }

        // Step 3: Update base offsets and clear digit masks for next batch (skip on final batch)
        if (hasNextBatch) {
            workgroupBarrier();
            localOffsets[tid] += batchDigitCount;
            for (var w = 0u; w < 8u; w++) {
                atomicStore(&digitMasks[w * 256u + tid], 0u);
            }
            workgroupBarrier();
        }

        batchStart = batchEnd;
    }
}
`,oe=`
// Radix Sort - Indirect Count Histogram Pass

struct Uniforms {
    maxCount: u32,
    shift: u32,
    maxWorkgroups: u32,
    _pad: u32,
};

@group(0) @binding(0) var<storage, read> depths: array<u32>;
@group(0) @binding(1) var<storage, read_write> histograms: array<u32>;
@group(0) @binding(2) var<uniform> uniforms: Uniforms;
@group(0) @binding(3) var<storage, read> countBuffer: array<u32>;

var<workgroup> localHistogram: array<atomic<u32>, 256>;
var<workgroup> s_activeCount: u32;

fn activeWorkgroups(count: u32) -> u32 {
    if (count == 0u) {
        return 0u;
    }
    return min(uniforms.maxWorkgroups, (count + 255u) / 256u);
}

@compute
@workgroup_size(256)
fn main(
    @builtin(local_invocation_id) local_id: vec3<u32>,
    @builtin(workgroup_id) wg_id: vec3<u32>
) {
    if (local_id.x == 0u) {
        s_activeCount = min(countBuffer[0], uniforms.maxCount);
    }
    let count = workgroupUniformLoad(&s_activeCount);
    let numWorkgroups = activeWorkgroups(count);
    if (wg_id.x >= numWorkgroups) {
        return;
    }

    atomicStore(&localHistogram[local_id.x], 0u);
    workgroupBarrier();

    let elementsPerWorkgroup = (count + numWorkgroups - 1u) / numWorkgroups;
    let startIdx = wg_id.x * elementsPerWorkgroup;
    let endIdx = min(startIdx + elementsPerWorkgroup, count);

    var idx = startIdx + local_id.x;
    while (idx < endIdx) {
        let depth = depths[idx];
        let digit = (depth >> uniforms.shift) & 0xFFu;
        atomicAdd(&localHistogram[digit], 1u);
        idx += 256u;
    }

    workgroupBarrier();

    let globalOffset = wg_id.x * 256u + local_id.x;
    histograms[globalOffset] = atomicLoad(&localHistogram[local_id.x]);
}
`,ae=`
// Radix Sort - Indirect Count Prefix Sum Pass

struct Uniforms {
    maxCount: u32,
    _shift: u32,
    maxWorkgroups: u32,
    _pad: u32,
};

@group(0) @binding(0) var<storage, read_write> histograms: array<u32>;
@group(0) @binding(1) var<storage, read_write> globalOffsets: array<u32>;
@group(0) @binding(2) var<uniform> uniforms: Uniforms;
@group(0) @binding(3) var<storage, read> countBuffer: array<u32>;

var<workgroup> temp: array<u32, 256>;
var<workgroup> s_activeCount: u32;

fn activeWorkgroups(count: u32) -> u32 {
    if (count == 0u) {
        return 0u;
    }
    return min(uniforms.maxWorkgroups, (count + 255u) / 256u);
}

@compute
@workgroup_size(256)
fn main(@builtin(local_invocation_id) local_id: vec3<u32>) {
    let digit = local_id.x;
    if (digit == 0u) {
        s_activeCount = min(countBuffer[0], uniforms.maxCount);
    }
    let count = workgroupUniformLoad(&s_activeCount);
    let numWorkgroups = activeWorkgroups(count);

    var digitTotal = 0u;
    for (var wg = 0u; wg < numWorkgroups; wg++) {
        let histogramIdx = wg * 256u + digit;
        let binCount = histograms[histogramIdx];
        histograms[histogramIdx] = digitTotal;
        digitTotal += binCount;
    }

    temp[digit] = digitTotal;
    workgroupBarrier();

    for (var stride = 1u; stride < 256u; stride *= 2u) {
        let idx = (digit + 1u) * stride * 2u - 1u;
        if (idx < 256u) {
            temp[idx] += temp[idx - stride];
        }
        workgroupBarrier();
    }

    if (digit == 255u) {
        temp[255u] = 0u;
    }
    workgroupBarrier();

    for (var stride = 128u; stride > 0u; stride /= 2u) {
        let idx = (digit + 1u) * stride * 2u - 1u;
        if (idx < 256u) {
            let t = temp[idx - stride];
            temp[idx - stride] = temp[idx];
            temp[idx] += t;
        }
        workgroupBarrier();
    }

    globalOffsets[digit] = temp[digit];

    for (var wg = 0u; wg < numWorkgroups; wg++) {
        histograms[wg * 256u + digit] += temp[digit];
    }
}
`,ne=`
// Radix Sort - Indirect Count Stable Scatter Pass
// Workgroup memory: localOffsets (1 KiB) + digitMasks (8 KiB) = 9 KiB (< 16 KiB).

struct Uniforms {
    maxCount: u32,
    shift: u32,
    maxWorkgroups: u32,
    _pad: u32,
};

@group(0) @binding(0) var<storage, read> depthsIn: array<u32>;
@group(0) @binding(1) var<storage, read> indicesIn: array<u32>;
@group(0) @binding(2) var<storage, read_write> depthsOut: array<u32>;
@group(0) @binding(3) var<storage, read_write> indicesOut: array<u32>;
@group(0) @binding(4) var<storage, read_write> histograms: array<u32>;
@group(0) @binding(5) var<uniform> uniforms: Uniforms;
@group(0) @binding(6) var<storage, read> countBuffer: array<u32>;

var<workgroup> localOffsets: array<u32, 256>;            // Running base offset per digit (1 KiB)
var<workgroup> digitMasks: array<atomic<u32>, 256 * 8>;  // 256-bit presence mask per digit (8 KiB)
var<workgroup> s_activeCount: u32;

fn activeWorkgroups(count: u32) -> u32 {
    if (count == 0u) {
        return 0u;
    }
    return min(uniforms.maxWorkgroups, (count + 255u) / 256u);
}

@compute
@workgroup_size(256)
fn main(
    @builtin(local_invocation_id) local_id: vec3<u32>,
    @builtin(workgroup_id) wg_id: vec3<u32>
) {
    let tid = local_id.x;
    let myWord = tid >> 5u;
    let myBitMask = 1u << (tid & 31u);
    let lowerMask = myBitMask - 1u;
    if (tid == 0u) {
        s_activeCount = min(countBuffer[0], uniforms.maxCount);
    }
    let count = workgroupUniformLoad(&s_activeCount);
    let numWorkgroups = activeWorkgroups(count);
    if (wg_id.x >= numWorkgroups) {
        return;
    }

    localOffsets[tid] = histograms[wg_id.x * 256u + tid];
    for (var w = 0u; w < 8u; w++) {
        atomicStore(&digitMasks[w * 256u + tid], 0u);
    }
    workgroupBarrier();

    let elementsPerWorkgroup = (count + numWorkgroups - 1u) / numWorkgroups;
    let startIdx = wg_id.x * elementsPerWorkgroup;
    let endIdx = min(startIdx + elementsPerWorkgroup, count);

    var batchStart = startIdx;
    while (batchStart < endIdx) {
        let batchEnd = min(batchStart + 256u, endIdx);
        let batchSize = batchEnd - batchStart;
        let idx = batchStart + tid;
        let inBounds = tid < batchSize;

        var depth = 0u;
        var origIdx = 0u;
        var digit = 0u;

        if (inBounds) {
            depth = depthsIn[idx];
            origIdx = indicesIn[idx];
            digit = (depth >> uniforms.shift) & 0xFFu;
            atomicOr(&digitMasks[myWord * 256u + digit], myBitMask);
        }
        workgroupBarrier();

        var destIdx = 0u;
        if (inBounds) {
            var countBefore = 0u;
            for (var w = 0u; w < myWord; w++) {
                countBefore += countOneBits(atomicLoad(&digitMasks[w * 256u + digit]));
            }
            countBefore += countOneBits(atomicLoad(&digitMasks[myWord * 256u + digit]) & lowerMask);
            destIdx = localOffsets[digit] + countBefore;
        }
        let hasNextBatch = batchEnd < endIdx;
        var batchDigitCount = 0u;
        if (hasNextBatch) {
            for (var w = 0u; w < 8u; w++) {
                batchDigitCount += countOneBits(atomicLoad(&digitMasks[w * 256u + tid]));
            }
        }
        if (inBounds) {
            depthsOut[destIdx] = depth;
            indicesOut[destIdx] = origIdx;
        }

        if (hasNextBatch) {
            workgroupBarrier();
            localOffsets[tid] += batchDigitCount;
            for (var w = 0u; w < 8u; w++) {
                atomicStore(&digitMasks[w * 256u + tid], 0u);
            }
            workgroupBarrier();
        }

        batchStart = batchEnd;
    }
}
`,ue=`
// Radix Sort - Indirect Count Copy-Back Pass

struct Uniforms {
    maxCount: u32,
    _shift: u32,
    maxWorkgroups: u32,
    _pad: u32,
};

@group(0) @binding(0) var<storage, read> depthsIn: array<u32>;
@group(0) @binding(1) var<storage, read> indicesIn: array<u32>;
@group(0) @binding(2) var<storage, read_write> depthsOut: array<u32>;
@group(0) @binding(3) var<storage, read_write> indicesOut: array<u32>;
@group(0) @binding(4) var<uniform> uniforms: Uniforms;
@group(0) @binding(5) var<storage, read> countBuffer: array<u32>;

fn activeCount() -> u32 {
    return min(countBuffer[0], uniforms.maxCount);
}

fn activeWorkgroups(count: u32) -> u32 {
    if (count == 0u) {
        return 0u;
    }
    return min(uniforms.maxWorkgroups, (count + 255u) / 256u);
}

@compute
@workgroup_size(256)
fn main(
    @builtin(local_invocation_id) local_id: vec3<u32>,
    @builtin(workgroup_id) wg_id: vec3<u32>
) {
    let count = activeCount();
    let numWorkgroups = activeWorkgroups(count);
    if (wg_id.x >= numWorkgroups) {
        return;
    }

    let elementsPerWorkgroup = (count + numWorkgroups - 1u) / numWorkgroups;
    let startIdx = wg_id.x * elementsPerWorkgroup;
    let endIdx = min(startIdx + elementsPerWorkgroup, count);

    var idx = startIdx + local_id.x;
    while (idx < endIdx) {
        depthsOut[idx] = depthsIn[idx];
        indicesOut[idx] = indicesIn[idx];
        idx += 256u;
    }
}
`,G=new WeakMap;function de(i){let e=G.get(i);return e||(e={histogramPipeline:null,scanPipeline:null,scatterPipeline:null,indirectHistogramPipeline:null,indirectScanPipeline:null,indirectScatterPipeline:null,indirectCopyBackPipeline:null},G.set(i,e)),e}class ce{constructor(e,t){this.configured=!1,this.count=0,this.allocatedCapacity=0,this.allocatedWorkgroups=0,this.numWorkgroups=0,this.buffers=null,this.depthAlt=null,this.indexAlt=null,this.histogramBuffer=null,this.globalOffsetsBuffer=null,this.histogramBindGroups=[],this.scanBindGroups=[],this.scatterBindGroups=[],this.uniformBuffers=[],this.indirectCountBuffer=null,this.indirectMaxCount=0,this.indirectHistogramBindGroups=[],this.indirectScanBindGroups=[],this.indirectScatterBindGroups=[],this.indirectCopyBackBindGroup=null,this.indirectUniformBuffers=[],this.device=e,this.passes=t?.passes??4,t?.startShift!==void 0?this.startShift=t.startShift:this.startShift=(4-this.passes)*8;const r=this.passes*8;if(this.name=`Radix ${r}-bit`,this.capabilities={fixedCount:!0,indirectCount:!0,stable:!0,precisionBits:r,keyFormat:"u32-depth",indexFormat:"u32-index",requiresPowerOfTwo:!1},this.deviceCache=de(e),!this.deviceCache.histogramPipeline){const s=e.createShaderModule({code:re});this.deviceCache.histogramPipeline=e.createComputePipeline({layout:"auto",compute:{module:s,entryPoint:"main"}})}if(!this.deviceCache.scanPipeline){const s=e.createShaderModule({code:ie});this.deviceCache.scanPipeline=e.createComputePipeline({layout:"auto",compute:{module:s,entryPoint:"main"}})}if(!this.deviceCache.scatterPipeline){const s=e.createShaderModule({code:se});this.deviceCache.scatterPipeline=e.createComputePipeline({layout:"auto",compute:{module:s,entryPoint:"main"}})}this.histogramPipeline=this.deviceCache.histogramPipeline,this.scanPipeline=this.deviceCache.scanPipeline,this.scatterPipeline=this.deviceCache.scatterPipeline,this.indirectHistogramPipeline=null,this.indirectScanPipeline=null,this.indirectScatterPipeline=null,this.indirectCopyBackPipeline=null}ensureIndirectPipelines(){const e=this.deviceCache;if(!e.indirectHistogramPipeline){const t=this.device.createShaderModule({code:oe});e.indirectHistogramPipeline=this.device.createComputePipeline({layout:"auto",compute:{module:t,entryPoint:"main"}})}if(!e.indirectScanPipeline){const t=this.device.createShaderModule({code:ae});e.indirectScanPipeline=this.device.createComputePipeline({layout:"auto",compute:{module:t,entryPoint:"main"}})}if(!e.indirectScatterPipeline){const t=this.device.createShaderModule({code:ne});e.indirectScatterPipeline=this.device.createComputePipeline({layout:"auto",compute:{module:t,entryPoint:"main"}})}if(!e.indirectCopyBackPipeline){const t=this.device.createShaderModule({code:ue});e.indirectCopyBackPipeline=this.device.createComputePipeline({layout:"auto",compute:{module:t,entryPoint:"main"}})}this.indirectHistogramPipeline=e.indirectHistogramPipeline,this.indirectScanPipeline=e.indirectScanPipeline,this.indirectScatterPipeline=e.indirectScatterPipeline,this.indirectCopyBackPipeline=e.indirectCopyBackPipeline}configure(e){if(e.count===0){this.configured=!1,this.count=0;return}const t=this.buffers,r=this.count,s=this.numWorkgroups,o=!t||t.depth!==e.buffers.depth||t.index!==e.buffers.index;if(this.count=e.count,this.buffers=e.buffers,this.numWorkgroups=Math.min(1024,Math.ceil(e.count/256)),e.count>this.allocatedCapacity||this.numWorkgroups>this.allocatedWorkgroups||!this.depthAlt||!this.indexAlt||!this.histogramBuffer||!this.globalOffsetsBuffer)this.destroyInternalBuffers(),this.allocatedCapacity=e.count,this.allocatedWorkgroups=this.numWorkgroups,this.depthAlt=this.device.createBuffer({size:e.count*4,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC}),this.indexAlt=this.device.createBuffer({size:e.count*4,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC}),this.histogramBuffer=this.device.createBuffer({size:256*this.numWorkgroups*4,usage:GPUBufferUsage.STORAGE}),this.globalOffsetsBuffer=this.device.createBuffer({size:256*4,usage:GPUBufferUsage.STORAGE}),this.createBindGroups();else if(o||this.uniformBuffers.length===0){this.destroyIndirectBuffers();for(const a of this.uniformBuffers)a.destroy();this.uniformBuffers=[],this.createBindGroups()}else if(r!==this.count||s!==this.numWorkgroups){for(let a=0;a<this.passes;a++){const u=this.startShift+a*8,d=new Uint32Array([this.count,u,this.numWorkgroups,0]);this.device.queue.writeBuffer(this.uniformBuffers[a*2],0,d);const l=new Uint32Array([this.numWorkgroups,0,0,0]);this.device.queue.writeBuffer(this.uniformBuffers[a*2+1],0,l)}if(this.indirectCountBuffer)for(let a=0;a<this.passes;a++){const u=this.startShift+a*8,d=new Uint32Array([this.indirectMaxCount,u,this.numWorkgroups,0]);this.device.queue.writeBuffer(this.indirectUniformBuffers[a],0,d)}}this.configured=!0}createBindGroups(){const{depth:e,index:t}=this.buffers;this.histogramBindGroups=[],this.scanBindGroups=[],this.scatterBindGroups=[];for(let r=0;r<this.passes;r++){const s=this.startShift+r*8,o=r%2!==0,n=o?this.depthAlt:e,a=o?this.indexAlt:t,u=o?e:this.depthAlt,d=o?t:this.indexAlt,l=new Uint32Array([this.count,s,this.numWorkgroups,0]),c=this.device.createBuffer({size:16,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});this.device.queue.writeBuffer(c,0,l),this.uniformBuffers.push(c),this.histogramBindGroups.push(this.device.createBindGroup({layout:this.histogramPipeline.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:n}},{binding:1,resource:{buffer:this.histogramBuffer}},{binding:2,resource:{buffer:c}}]}));const p=new Uint32Array([this.numWorkgroups,0,0,0]),f=this.device.createBuffer({size:16,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});this.device.queue.writeBuffer(f,0,p),this.uniformBuffers.push(f),this.scanBindGroups.push(this.device.createBindGroup({layout:this.scanPipeline.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:this.histogramBuffer}},{binding:1,resource:{buffer:this.globalOffsetsBuffer}},{binding:2,resource:{buffer:f}}]})),this.scatterBindGroups.push(this.device.createBindGroup({layout:this.scatterPipeline.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:n}},{binding:1,resource:{buffer:a}},{binding:2,resource:{buffer:u}},{binding:3,resource:{buffer:d}},{binding:4,resource:{buffer:this.histogramBuffer}},{binding:5,resource:{buffer:c}}]}))}}executeInPass(e){if(this.configured)for(let t=0;t<this.passes;t++)e.setPipeline(this.histogramPipeline),e.setBindGroup(0,this.histogramBindGroups[t]),e.dispatchWorkgroups(this.numWorkgroups),e.setPipeline(this.scanPipeline),e.setBindGroup(0,this.scanBindGroups[t]),e.dispatchWorkgroups(1),e.setPipeline(this.scatterPipeline),e.setBindGroup(0,this.scatterBindGroups[t]),e.dispatchWorkgroups(this.numWorkgroups)}copyBack(e){!this.configured||this.passes%2===0||(e.copyBufferToBuffer(this.depthAlt,0,this.buffers.depth,0,this.count*4),e.copyBufferToBuffer(this.indexAlt,0,this.buffers.index,0,this.count*4))}executeFixed(e){if(!this.configured)return;const t=e.beginComputePass();this.executeInPass(t),t.end(),this.copyBack(e)}createIndirectBindGroups(e,t){this.destroyIndirectBuffers(),this.indirectCountBuffer=e,this.indirectMaxCount=t;const{depth:r,index:s}=this.buffers;for(let o=0;o<this.passes;o++){const n=this.startShift+o*8,a=o%2!==0,u=a?this.depthAlt:r,d=a?this.indexAlt:s,l=a?r:this.depthAlt,c=a?s:this.indexAlt,p=new Uint32Array([t,n,this.numWorkgroups,0]),f=this.device.createBuffer({size:16,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});this.device.queue.writeBuffer(f,0,p),this.indirectUniformBuffers.push(f),this.indirectHistogramBindGroups.push(this.device.createBindGroup({layout:this.indirectHistogramPipeline.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:u}},{binding:1,resource:{buffer:this.histogramBuffer}},{binding:2,resource:{buffer:f}},{binding:3,resource:{buffer:e}}]})),this.indirectScanBindGroups.push(this.device.createBindGroup({layout:this.indirectScanPipeline.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:this.histogramBuffer}},{binding:1,resource:{buffer:this.globalOffsetsBuffer}},{binding:2,resource:{buffer:f}},{binding:3,resource:{buffer:e}}]})),this.indirectScatterBindGroups.push(this.device.createBindGroup({layout:this.indirectScatterPipeline.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:u}},{binding:1,resource:{buffer:d}},{binding:2,resource:{buffer:l}},{binding:3,resource:{buffer:c}},{binding:4,resource:{buffer:this.histogramBuffer}},{binding:5,resource:{buffer:f}},{binding:6,resource:{buffer:e}}]}))}this.passes%2!==0&&(this.indirectCopyBackBindGroup=this.device.createBindGroup({layout:this.indirectCopyBackPipeline.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:this.depthAlt}},{binding:1,resource:{buffer:this.indexAlt}},{binding:2,resource:{buffer:r}},{binding:3,resource:{buffer:s}},{binding:4,resource:{buffer:this.indirectUniformBuffers[0]}},{binding:5,resource:{buffer:e}}]}))}executeIndirect(e,t){if(!this.configured)return;if(t.countOffset!==void 0&&t.countOffset!==0)throw new Z(this.name,"non-zero indirect count offsets");if(t.maxCount>this.count)throw new Error(`${this.name} indirect maxCount ${t.maxCount} exceeds configured capacity ${this.count}`);this.ensureIndirectPipelines(),(this.indirectCountBuffer!==t.countBuffer||this.indirectMaxCount!==t.maxCount)&&this.createIndirectBindGroups(t.countBuffer,t.maxCount);const r=e.beginComputePass();for(let s=0;s<this.passes;s++)r.setPipeline(this.indirectHistogramPipeline),r.setBindGroup(0,this.indirectHistogramBindGroups[s]),r.dispatchWorkgroups(this.numWorkgroups),r.setPipeline(this.indirectScanPipeline),r.setBindGroup(0,this.indirectScanBindGroups[s]),r.dispatchWorkgroups(1),r.setPipeline(this.indirectScatterPipeline),r.setBindGroup(0,this.indirectScatterBindGroups[s]),r.dispatchWorkgroups(this.numWorkgroups);this.passes%2!==0&&(r.setPipeline(this.indirectCopyBackPipeline),r.setBindGroup(0,this.indirectCopyBackBindGroup),r.dispatchWorkgroups(this.numWorkgroups)),r.end()}execute(e){this.executeFixed(e)}destroyInternalBuffers(){this.destroyIndirectBuffers(),this.depthAlt?.destroy(),this.indexAlt?.destroy(),this.histogramBuffer?.destroy(),this.globalOffsetsBuffer?.destroy();for(const e of this.uniformBuffers)e.destroy();this.depthAlt=null,this.indexAlt=null,this.histogramBuffer=null,this.globalOffsetsBuffer=null,this.allocatedCapacity=0,this.allocatedWorkgroups=0,this.uniformBuffers=[],this.histogramBindGroups=[],this.scanBindGroups=[],this.scatterBindGroups=[]}destroyIndirectBuffers(){for(const e of this.indirectUniformBuffers)e.destroy();this.indirectUniformBuffers=[],this.indirectHistogramBindGroups=[],this.indirectScanBindGroups=[],this.indirectScatterBindGroups=[],this.indirectCopyBackBindGroup=null,this.indirectCountBuffer=null,this.indirectMaxCount=0}destroy(){this.destroyInternalBuffers(),this.configured=!1}}const le=`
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
`,fe={rgb:0,depth:1,rgbd:2},H=new WeakMap;function pe(i){let e=H.get(i);return e||(e={shaderModule:i.createShaderModule({code:le}),pipelines:new Map},H.set(i,e)),e}class he{constructor(e,t){this.configured=!1,this.count=0,this.pipeline=null,this.bindGroup=null,this.currentFormat=null,this.currentDepthFormat=null,this.device=e,this.blend=t?.blend??"front-to-back",this.reverseSort=this.blend==="back-to-front",this.name=this.blend==="front-to-back"?"Billboard FTB":"Billboard BTF",this.deviceCache=pe(e),this.shaderModule=this.deviceCache.shaderModule,this.uniformBuffer=e.createBuffer({size:256,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST}),this.uniformData=new Float32Array(28),this.uniformIntView=new Uint32Array(this.uniformData.buffer)}configure(e){this.count=e.count;const t=e.format!==this.currentFormat,r=e.depthFormat!==this.currentDepthFormat;(t||r||!this.pipeline)&&(this.currentFormat=e.format,this.currentDepthFormat=e.depthFormat??null,this.createPipeline(e.format,e.depthFormat)),this.createBindGroup(e.buffers),this.configured=!0}setUniforms(e){const t=this.uniformData,r=this.uniformIntView;e.projMatrix?t.set(e.projMatrix,0):(t.fill(0,0,16),t[0]=1,t[5]=1,t[10]=1,t[15]=1),t[16]=e.viewportWidth,t[17]=e.viewportHeight,t[18]=e.nearPlane,t[19]=e.farPlane,r[20]=e.antialiasing??!0?1:0,r[21]=fe[e.renderMode??"rgb"],r[22]=e.numGaussians??this.count,r[23]=this.reverseSort?1:0,r[24]=e.useDepthTest??!1?1:0,t[25]=e.alphaThreshold??1/255,this.device.queue.writeBuffer(this.uniformBuffer,0,t)}execute(e,t,r,s,o){if(!this.configured||!this.pipeline||!this.bindGroup)return;const a={colorAttachments:[{view:t,clearValue:s??{r:0,g:0,b:0,a:0},loadOp:o??"clear",storeOp:"store"}]};r&&this.currentDepthFormat&&(a.depthStencilAttachment={view:r,depthClearValue:1,depthLoadOp:"clear",depthStoreOp:"store"});const u=e.beginRenderPass(a);u.setPipeline(this.pipeline),u.setBindGroup(0,this.bindGroup),u.draw(4,this.count),u.end()}destroy(){this.uniformBuffer.destroy(),this.pipeline=null,this.bindGroup=null,this.configured=!1}createPipeline(e,t){const r=`${this.blend}|${e}|${t??""}`,s=this.deviceCache.pipelines.get(r);if(s){this.pipeline=s;return}const o=this.getBlendState(),n={layout:"auto",vertex:{module:this.shaderModule,entryPoint:"vs_main"},fragment:{module:this.shaderModule,entryPoint:"fs_main",targets:[{format:e,blend:o}]},primitive:{topology:"triangle-strip",cullMode:"none"}};t&&(n.depthStencil={format:t,depthWriteEnabled:!1,depthCompare:"less"});const a=this.device.createRenderPipeline(n);this.deviceCache.pipelines.set(r,a),this.pipeline=a}createBindGroup(e){this.pipeline&&(this.bindGroup=this.device.createBindGroup({layout:this.pipeline.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:this.uniformBuffer}},{binding:1,resource:{buffer:e.sortedIndices}},{binding:2,resource:{buffer:e.splatData}}]}))}getBlendState(){return this.blend==="front-to-back"?{color:{srcFactor:"one-minus-dst-alpha",dstFactor:"one",operation:"add"},alpha:{srcFactor:"one-minus-dst-alpha",dstFactor:"one",operation:"add"}}:{color:{srcFactor:"one",dstFactor:"one-minus-src-alpha",operation:"add"},alpha:{srcFactor:"one",dstFactor:"one-minus-src-alpha",operation:"add"}}}}const ge=`
struct CompositeUniforms {
    viewport: vec2<f32>,         // offset 0 (8B) — width, height
    depthAware: u32,             // offset 8 (4B) — 0=off, 1=on
    _pad0: u32,                  // offset 12 (4B)
    backgroundColor: vec4<f32>,  // offset 16 (16B)
    nearPlane: f32,              // offset 32 (4B)
    farPlane: f32,               // offset 36 (4B)
    _pad1: u32,                  // offset 40 (4B)
    _pad2: u32,                  // offset 44 (4B)
};

@group(0) @binding(0) var<uniform> uniforms: CompositeUniforms;
@group(0) @binding(1) var colorSampler: sampler;
@group(0) @binding(2) var colorTexture: texture_2d<f32>;
@group(0) @binding(3) var backgroundTexture: texture_2d<f32>;
@group(0) @binding(4) var depthTexture: texture_2d<f32>;

struct VertexOutput {
    @builtin(position) position: vec4<f32>,
    @location(0) uv: vec2<f32>,
};

// Fullscreen triangle: 3 vertices covering the entire viewport
// vertex 0: (-1, -1) uv (0, 1)
// vertex 1: ( 3, -1) uv (2, 1)
// vertex 2: (-1,  3) uv (0,-1)
// The GPU clips the oversized triangle to the viewport automatically.
@vertex
fn vs_main(@builtin(vertex_index) vertexIndex: u32) -> VertexOutput {
    var output: VertexOutput;
    let x = f32(i32(vertexIndex & 1u) * 4 - 1);
    let y = f32(i32(vertexIndex >> 1u) * 4 - 1);
    output.position = vec4<f32>(x, y, 0.0, 1.0);
    // UV: map NDC [-1,1] to [0,1], flip Y for texture coordinates
    output.uv = vec2<f32>((x + 1.0) * 0.5, (1.0 - y) * 0.5);
    return output;
}

// Linearize a non-linear depth value using near/far planes.
// depth is in [0,1] range from the depth texture.
fn linearizeDepth(depth: f32, near: f32, far: f32) -> f32 {
    return near * far / (far - depth * (far - near));
}

@fragment
fn fs_main(input: VertexOutput) -> @location(0) vec4<f32> {
    let uv = input.uv;

    // Sample Gaussian render (premultiplied alpha RGBA)
    let gs = textureSample(colorTexture, colorSampler, uv);

    // Sample background texture (1x1 solid color fallback when no texture provided)
    let bg = textureSample(backgroundTexture, colorSampler, uv);

    // Depth-aware compositing: attenuate Gaussians that are behind background geometry
    if (uniforms.depthAware != 0u) {
        let gsDepth = textureSample(depthTexture, colorSampler, uv).r;
        let gsLinear = linearizeDepth(gsDepth, uniforms.nearPlane, uniforms.farPlane);

        // Background is assumed at far plane when no real depth is available
        let bgLinear = uniforms.farPlane;

        // Where the Gaussian median depth is behind the background,
        // suppress Gaussian contribution and show background instead
        let behindBg = select(0.0, 1.0, gsLinear > bgLinear);
        let effectiveAlpha = gs.a * (1.0 - behindBg);

        // Re-composite: use effective alpha to blend Gaussian and background
        // gs.rgb is premultiplied by gs.a, so scale by (effectiveAlpha / gs.a)
        let gsScaled = select(gs.rgb * (effectiveAlpha / gs.a), vec3<f32>(0.0), gs.a < 0.001);
        let result = vec4<f32>(gsScaled + bg.rgb * (1.0 - effectiveAlpha), 1.0);
        return result;
    }

    // Standard "over" compositing (no depth awareness)
    // gs is premultiplied, so: result = gs + bg * (1 - gs.a)
    let result = gs + bg * (1.0 - gs.a);
    return result;
}
`;class me{constructor(e,t){this.name="Composite",this.configured=!1,this.pipeline=null,this.bindGroup=null,this.currentFormat=null,this.device=e,this.shaderModule=e.createShaderModule({code:ge}),this.sampler=e.createSampler({magFilter:"linear",minFilter:"linear"}),this.uniformBuffer=e.createBuffer({size:64,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST}),this.uniformData=new Float32Array(12),this.uniformIntView=new Uint32Array(this.uniformData.buffer),this.fallbackBackgroundBytes=new Uint8Array([0,0,0,255]),this.fallbackBackgroundTexture=e.createTexture({size:[1,1,1],format:"rgba8unorm",usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST}),e.queue.writeTexture({texture:this.fallbackBackgroundTexture},this.fallbackBackgroundBytes,{bytesPerRow:4},[1,1,1]),this.fallbackDepthTexture=e.createTexture({size:[1,1,1],format:"rgba8unorm",usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST}),e.queue.writeTexture({texture:this.fallbackDepthTexture},new Uint8Array([255,255,255,255]),{bytesPerRow:4},[1,1,1])}configure(e){(e.format!==this.currentFormat||!this.pipeline)&&(this.currentFormat=e.format,this.createPipeline(e.format)),this.createBindGroup(e),this.configured=!0}setUniforms(e){const t=e,r=this.uniformData,s=this.uniformIntView;r[0]=t.viewportWidth,r[1]=t.viewportHeight,s[2]=t.depthAware??!1?1:0;const o=t.backgroundColor??[0,0,0,1];r[4]=o[0],r[5]=o[1],r[6]=o[2],r[7]=o[3],r[8]=t.nearPlane??.1,r[9]=t.farPlane??100,this.device.queue.writeBuffer(this.uniformBuffer,0,r),this.updateFallbackBackgroundTexture(o)}execute(e,t){if(!this.configured||!this.pipeline||!this.bindGroup)return;const r=e.beginRenderPass({colorAttachments:[{view:t,clearValue:{r:0,g:0,b:0,a:0},loadOp:"clear",storeOp:"store"}]});r.setPipeline(this.pipeline),r.setBindGroup(0,this.bindGroup),r.draw(3),r.end()}destroy(){this.uniformBuffer.destroy(),this.fallbackBackgroundTexture.destroy(),this.fallbackDepthTexture.destroy(),this.pipeline=null,this.bindGroup=null,this.configured=!1}createPipeline(e){this.pipeline=this.device.createRenderPipeline({layout:"auto",vertex:{module:this.shaderModule,entryPoint:"vs_main"},fragment:{module:this.shaderModule,entryPoint:"fs_main",targets:[{format:e}]},primitive:{topology:"triangle-list",cullMode:"none"}})}createBindGroup(e){if(!this.pipeline)return;const t=e.buffers.colorTexture.createView(),r=(e.buffers.backgroundTexture??this.fallbackBackgroundTexture).createView(),s=(e.buffers.depthTexture??this.fallbackDepthTexture).createView();this.bindGroup=this.device.createBindGroup({layout:this.pipeline.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:this.uniformBuffer}},{binding:1,resource:this.sampler},{binding:2,resource:t},{binding:3,resource:r},{binding:4,resource:s}]})}updateFallbackBackgroundTexture(e){const t=y(e[0]),r=y(e[1]),s=y(e[2]),o=y(e[3]),n=this.fallbackBackgroundBytes;n[0]===t&&n[1]===r&&n[2]===s&&n[3]===o||(n[0]=t,n[1]=r,n[2]=s,n[3]=o,this.device.queue.writeTexture({texture:this.fallbackBackgroundTexture},n,{bytesPerRow:4},[1,1,1]))}}function y(i){const e=Number.isFinite(i)?i:0;return Math.round(Math.max(0,Math.min(1,e))*255)}function xe(i,e,t,r,s){const o=i.createTexture({size:{width:e,height:t},format:r,usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.TEXTURE_BINDING}),n=o.createView();let a=null,u=null;if(s?.includeDepth){const l=s.depthFormat??"rgba8unorm";a=i.createTexture({size:{width:e,height:t},format:l,usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.TEXTURE_BINDING}),u=a.createView()}const d={colorTexture:o,...a?{depthTexture:a}:{}};return{colorTexture:o,colorView:n,depthTexture:a,depthView:u,width:e,height:t,format:r,output:d}}function ve(i){i.colorTexture.destroy(),i.depthTexture&&i.depthTexture.destroy()}const be=16,W=48,U=Uint32Array.BYTES_PER_ELEMENT,S="rgba16float",we=1e-6,Be=.001,Se=-1e30;function Fe(i){return new ye(i)}class ye{device;scene;configuredCount;configuredShDegree;format;canvasContext;backgroundColor;directRgba16Float;destroyRenderTargets;renderTargetsFactory;createOutputModule;outputAlgorithm;projectionModule;sortModule;rasterModule;outputModule=null;debugValidation;pipelineBuffers;pipelineCapacity;firstFrameCallbacks=new Set;releaseRenderSessionCounter=w;releasePipelineBufferCounters=w;releaseRenderTargetTextureCounters=w;renderTargets=null;frame=null;sortedDepthAxis=null;sortedNearClamped=!1;sortedNearPlane=0;sortedViewDepthOffset=0;configuredOutputFormat=null;configuredOutputTargets=null;lastOutW=0;lastOutH=0;lastOutBg=null;pendingSceneRenderedCallbacks=[];createdAtMs=R();readyState="idle";firstFrameReported=!1;disposed=!1;constructor({device:e,scene:t,format:r,canvasContext:s=null,width:o=1,height:n=1,backgroundColor:a=j(),directRgba16Float:u=!1,projectionAlgorithm:d="preprocess",sortAlgorithm:l="radix-16bit",rasterAlgorithm:c="billboard-ftb",outputAlgorithm:p="composite",debugValidation:f=!1,deps:m={}}){this.device=e,this.scene=t,this.configuredCount=t.count,this.configuredShDegree=t.shDegree,this.format=r,this.canvasContext=s,this.backgroundColor=C(a),this.directRgba16Float=u,this.renderTargetsFactory=m.createRenderTargets??xe,this.destroyRenderTargets=m.destroyRenderTargets??ve,this.createOutputModule=m.createOutputModule??((x,h)=>new me(h)),this.outputAlgorithm=p,this.debugValidation=f,this.readyState="initializing",this.pipelineBuffers=E(e,t.count),this.pipelineCapacity=t.count,this.releasePipelineBufferCounters=B("buffers",3),this.projectionModule=(m.createProjectionModule??((x,h)=>new te(h)))(d,e),this.sortModule=(m.createSortModule??((x,h)=>new ce(h,{passes:2,startShift:16})))(l,e),this.rasterModule=(m.createRasterModule??((x,h)=>new he(h,{blend:"front-to-back"})))(c,e),this.configurePipeline(),this.directRgba16Float?this.configureRaster(S):(this.outputModule=this.createOutputModule(this.outputAlgorithm,e),this.resize(o,n)),this.releaseRenderSessionCounter=B("renderSessions")}setScene(e,t,r){if(this.assertNotDisposed(),t&&this.setCamera(t),r&&this.pendingSceneRenderedCallbacks.push(r),e===this.scene&&e.count===this.configuredCount&&e.shDegree===this.configuredShDegree)return;const s=this.scene;if(e.count>this.pipelineCapacity){N(this.device,q(e.count));const o=E(this.device,e.count);this.disposePipelineBuffers(),this.pipelineBuffers=o,this.pipelineCapacity=e.count,this.releasePipelineBufferCounters=B("buffers",3)}this.scene=e,this.configuredCount=e.count,this.configuredShDegree=e.shDegree,this.sortedDepthAxis=null,this.sortedNearClamped=!1,this.sortedNearPlane=0,this.sortedViewDepthOffset=0,this.configurePipeline(),this.renderTargets?this.configureRasterAndOutput():this.configureRaster(S),s!==e&&s.release()}setCamera(e){this.assertNotDisposed(),Y(e.camera.kind),this.frame=e,this.directRgba16Float||this.resize(e.viewport.pixelWidth,e.viewport.pixelHeight)}setBackgroundColor(e){this.assertNotDisposed(),this.backgroundColor=C(e)}resize(e,t){this.assertNotDisposed();const r=g(e,"pixelWidth"),s=g(t,"pixelHeight");this.directRgba16Float&&!this.renderTargets||this.renderTargets?.width===r&&this.renderTargets.height===s||(this.disposeRenderTargets(),this.renderTargets=this.renderTargetsFactory(this.device,r,s,S),this.releaseRenderTargetTextureCounters=B("textures",F(this.renderTargets)),this.configureRasterAndOutput())}async renderToCanvas(e={}){if(this.assertNotDisposed(),!this.canvasContext)throw new Error("Splat render session has no canvas context");await this.renderToTarget(this.canvasContext.getCurrentTexture(),"canvas",e)}async renderToTexture(e,t={}){await this.renderToTarget(e,"texture",t)}encodeRenderToTexture(e,t,r={}){if(this.assertNotDisposed(),!this.frame)throw new Error("Splat render session requires a camera before rendering");this.encodeRenderPass(e,t,"texture",r)}encodeRenderPass(e,t,r,{positionsChanged:s=!1}){const o=this.frame;if(!o)throw new Error("Splat render session requires a camera before rendering");const n=this.canRenderDirectlyToTarget(t,r);n||this.ensureRenderTargets(o.viewport.pixelWidth,o.viewport.pixelHeight);const a=L(o,this.scene.bounds),u=s||this.shouldSortFrame(o,a),d=_e(o,this.scene,{writeIndices:u,depthRange:a}),l=Pe(o,this.scene,d);this.projectionModule.setUniforms(d),this.rasterModule.setUniforms(l);const c=this.projectionModule,p=this.sortModule;if(u&&typeof c.executeInPass=="function"&&typeof p.executeInPass=="function"){const b=e.beginComputePass();c.executeInPass(b),p.executeInPass(b),b.end(),p.copyBack?.(e)}else this.projectionModule.execute(e),u&&this.sortModule.execute(e);if(u){const b=o.camera.viewMatrix;this.sortedDepthAxis=A(o),this.sortedNearClamped=a.nearClamped,this.sortedNearPlane=a.nearPlane,this.sortedViewDepthOffset=b[14]}if(n)return this.rasterModule.execute(e,t.createView(),void 0,{r:0,g:0,b:0,a:0},"clear"),u;const f=this.requireRenderTargets(),m=t.format??this.format,x=this.ensureOutputModule(m),h=o.viewport.pixelWidth,D=o.viewport.pixelHeight,v=this.backgroundColor;return(this.lastOutW!==h||this.lastOutH!==D||!this.lastOutBg||this.lastOutBg[0]!==v[0]||this.lastOutBg[1]!==v[1]||this.lastOutBg[2]!==v[2]||this.lastOutBg[3]!==v[3])&&(x.setUniforms(Ce(o,v)),this.lastOutW=h,this.lastOutH=D,this.lastOutBg=C(v)),this.rasterModule.execute(e,f.colorView,f.depthView??void 0,{r:0,g:0,b:0,a:0},"clear"),x.execute(e,t.createView()),u}async renderToTarget(e,t,r){if(this.assertNotDisposed(),!this.frame)throw new Error("Splat render session requires a camera before rendering");const{completion:s="completed"}=r,o=R();try{const n=this.debugValidation?Ge(this.device):!1,a=this.device.createCommandEncoder(),u=this.encodeRenderPass(a,e,t,r);this.device.queue.submit([a.finish()]),(s==="completed"||n)&&await We(this.device),await He(this.device,n),I({name:"render",durationMs:O(o),details:{target:t,completion:s,width:this.frame.viewport.pixelWidth,height:this.frame.viewport.pixelHeight,count:this.scene.count,shDegree:this.scene.shDegree,sorted:u}}),this.reportFirstFrame(),this.reportSceneRendered()}catch(n){throw this.readyState="failed",n}}getReadyState(){return this.readyState}onFirstFrame(e){return this.firstFrameReported?(e(),()=>{}):(this.firstFrameCallbacks.add(e),()=>{this.firstFrameCallbacks.delete(e)})}dispose(){this.disposed||(this.disposed=!0,this.projectionModule.destroy(),this.sortModule.destroy(),this.rasterModule.destroy(),this.outputModule?.destroy(),this.outputModule=null,this.configuredOutputFormat=null,this.configuredOutputTargets=null,this.lastOutW=0,this.lastOutH=0,this.lastOutBg=null,this.disposePipelineBuffers(),this.disposeRenderTargets(),this.scene.release(),this.releaseRenderSessionCounter())}canRenderDirectlyToTarget(e,t){return t!=="texture"||!ke(this.backgroundColor)?!1:e.format===S||this.directRgba16Float&&e.format===void 0}ensureOutputModule(e=this.format){return this.outputModule||(this.outputModule=this.createOutputModule(this.outputAlgorithm,this.device),this.configuredOutputFormat=null,this.configuredOutputTargets=null),this.renderTargets&&(this.configuredOutputTargets!==this.renderTargets||this.configuredOutputFormat!==e)&&(this.outputModule.configure({buffers:this.renderTargets.output,format:e}),this.configuredOutputTargets=this.renderTargets,this.configuredOutputFormat=e,this.lastOutW=0,this.lastOutH=0,this.lastOutBg=null),this.outputModule}ensureRenderTargets(e,t){const r=g(e,"pixelWidth"),s=g(t,"pixelHeight");this.renderTargets?.width===r&&this.renderTargets.height===s||(this.disposeRenderTargets(),this.renderTargets=this.renderTargetsFactory(this.device,r,s,S),this.releaseRenderTargetTextureCounters=B("textures",F(this.renderTargets)),this.configureRasterAndOutput())}disposePipelineBuffers(){const e=this.releasePipelineBufferCounters;this.releasePipelineBufferCounters=w;try{this.pipelineBuffers.splatData.destroy(),this.pipelineBuffers.depths.destroy(),this.pipelineBuffers.indices.destroy()}finally{e()}}configurePipeline(){this.projectionModule.configure({count:this.scene.count,buffers:{gaussians:this.scene.gaussianBuffer,...this.scene.shDegree>0?{shCoeffs:this.scene.shBuffer}:{},splatData:this.pipelineBuffers.splatData,depths:this.pipelineBuffers.depths,indices:this.pipelineBuffers.indices}}),this.sortModule.configure({count:this.scene.count,buffers:{depth:this.pipelineBuffers.depths,index:this.pipelineBuffers.indices}})}configureRaster(e){this.rasterModule.configure({count:this.scene.count,buffers:{sortedIndices:this.pipelineBuffers.indices,splatData:this.pipelineBuffers.splatData},format:e})}configureRasterAndOutput(){const e=this.requireRenderTargets();this.configureRaster(e.format),this.ensureOutputModule(this.format)}requireRenderTargets(){if(!this.renderTargets)throw new Error("Splat render session has no render targets");return this.renderTargets}disposeRenderTargets(){if(!this.renderTargets)return;const e=this.renderTargets,t=this.releaseRenderTargetTextureCounters;this.renderTargets=null,this.configuredOutputTargets=null,this.configuredOutputFormat=null,this.releaseRenderTargetTextureCounters=w;try{this.destroyRenderTargets(e)}finally{t()}}reportFirstFrame(){if(this.firstFrameReported){this.readyState==="failed"&&(this.readyState="ready");return}const e=Array.from(this.firstFrameCallbacks);this.firstFrameCallbacks.clear(),this.firstFrameReported=!0,this.readyState="ready",I({name:"first-frame",durationMs:O(this.createdAtMs),details:{count:this.scene.count,width:this.frame?.viewport.pixelWidth??null,height:this.frame?.viewport.pixelHeight??null}});for(const t of e)try{t()}catch(r){z(r)}}reportSceneRendered(){if(this.pendingSceneRenderedCallbacks.length===0)return;const e=this.pendingSceneRenderedCallbacks.splice(0);for(const t of e)try{t()}catch(r){z(r)}}assertNotDisposed(){if(this.disposed)throw new Error("Splat render session has been disposed")}shouldSortFrame(e,t){const r=e.camera.viewMatrix,s=A(e);return!!(!this.sortedDepthAxis||!Ie(this.sortedDepthAxis,s)||t.nearClamped!==this.sortedNearClamped||this.sortedNearClamped&&(t.nearPlane<this.sortedNearPlane-1e-6||r[14]<this.sortedViewDepthOffset-1e-6))}}function _e(i,e,t={}){const r=g(i.viewport.pixelWidth,"viewport pixelWidth"),s=g(i.viewport.pixelHeight,"viewport pixelHeight"),o=k(i.camera.viewMatrix,"viewMatrix"),n=k(i.camera.projectionMatrix,"projectionMatrix"),{nearPlane:a,farPlane:u}=t.depthRange??V(i,e.bounds),d=i.camera.near,l=i.camera.kind==="perspective"?-Math.max(we,typeof d=="number"&&Number.isFinite(d)?d:Be):-(typeof d=="number"&&Number.isFinite(d)?d:Se);return{viewMatrix:o,projMatrix:n,viewportWidth:r,viewportHeight:s,focalX:n[0]*r*.5,focalY:n[5]*s*.5,camPos:i.camera.position,shDegree:e.shDegree,nearPlane:a,farPlane:u,cullNear:l,cameraModel:Y(i.camera.kind),numGaussians:e.count,linearOutput:!1,writeIndices:t.writeIndices??!0}}function Pe(i,e,t=V(i,e.bounds)){const{nearPlane:r,farPlane:s}=t;return{viewportWidth:g(i.viewport.pixelWidth,"viewport pixelWidth"),viewportHeight:g(i.viewport.pixelHeight,"viewport pixelHeight"),nearPlane:r,farPlane:s,numGaussians:e.count,renderMode:"rgb",antialiasing:!0,projMatrix:k(i.camera.projectionMatrix,"projectionMatrix")}}function L(i,e){const t=i.camera.viewMatrix,{center:r,min:s,max:o}=e,n=-(t[2]*r[0]+t[6]*r[1]+t[10]*r[2]+t[14]),a=.5*(Math.abs(t[2])*(o[0]-s[0])+Math.abs(t[6])*(o[1]-s[1])+Math.abs(t[10])*(o[2]-s[2]));if(!Me(i.camera.position)||!Re(e.size)||!Number.isFinite(n)||!Number.isFinite(a)||a<0){const c=De(i.camera.near);return{nearPlane:c,farPlane:Te(i.camera.far,c),nearClamped:!1}}const u=Math.max(5e-4,(Math.abs(n)+a)*1e-6),d=n-a-u,l=n+a+u;if(i.camera.kind==="perspective"){const c=Math.max(0,typeof i.camera.near=="number"&&Number.isFinite(i.camera.near)?i.camera.near:0),p=Math.max(c,d);return{nearPlane:p,farPlane:Math.max(p+u,l),nearClamped:d<c}}return{nearPlane:d,farPlane:l,nearClamped:!1}}function V(i,e){const{nearPlane:t,farPlane:r}=L(i,e);return{nearPlane:t,farPlane:r}}function Ce(i,e=j()){return{viewportWidth:g(i.viewport.pixelWidth,"viewport pixelWidth"),viewportHeight:g(i.viewport.pixelHeight,"viewport pixelHeight"),backgroundColor:e,depthAware:!1}}function E(i,e){const t=Oe(e,"gaussianCount");N(i,q(t));let r=null,s=null,o=null;try{return r=i.createBuffer({label:"webgpu splat renderer: splat data",size:P(t*W,W),usage:_}),s=i.createBuffer({label:"webgpu splat renderer: depths",size:P(t*U),usage:_|T|M}),o=i.createBuffer({label:"webgpu splat renderer: indices",size:P(t*U),usage:_|T|M}),{splatData:r,depths:s,indices:o}}catch(n){throw r?.destroy(),s?.destroy(),o?.destroy(),n}}function P(i,e=be){return Math.max(e,i)}function k(i,e){if(i.length!==16)throw new Error(`Invalid splat renderer ${e}: expected 16 values, got ${i.length}`);return i instanceof Float32Array?i:new Float32Array(i)}function ke(i){return i[0]===0&&i[1]===0&&i[2]===0&&i[3]===1}function C(i){return[i[0],i[1],i[2],i[3]]}function Y(i){if(i==="perspective")return"pinhole";if(i==="orthographic")return"ortho";throw new Error("Splat render session requires a perspective or orthographic camera")}function De(i){return Number.isFinite(i)&&i!==null&&i>0?i:.1}function Te(i,e){const t=e+1,r=Number.isFinite(i)&&i!==null?i:t;return Math.max(e+.001,r)}function Me(i){return i.length>=3&&Number.isFinite(i[0])&&Number.isFinite(i[1])&&Number.isFinite(i[2])}function Re(i){return Number.isFinite(i)&&i>0}function A(i){const e=i.camera.viewMatrix,t=-e[2],r=-e[6],s=-e[10],o=Math.hypot(t,r,s);return!Number.isFinite(o)||o<=0?[0,0,-1]:[t/o,r/o,s/o]}function Ie(i,e){return Math.abs(i[0]-e[0])<=1e-7&&Math.abs(i[1]-e[1])<=1e-7&&Math.abs(i[2]-e[2])<=1e-7}function g(i,e){return $(i,e,"splat renderer")}function Oe(i,e){return K(i,e,"splat renderer")}function Ge(i){const e=i;return e.pushErrorScope?(e.pushErrorScope("validation"),!0):!1}async function He(i,e){if(!e)return;const r=await i.popErrorScope?.();if(r)throw new Error(`Splat render session WebGPU validation failed: ${r.message}`)}async function We(i){await i.queue.onSubmittedWorkDone?.()}function z(i){console.error("Splat render session first-frame callback failed",i)}function F(i){const e=new Set;return X(i,e,new Set),e.size}function X(i,e,t){if(!(!i||typeof i!="object")&&!t.has(i)){if(t.add(i),Ue(i)){e.add(i);return}for(const r of Object.values(i))X(r,e,t)}}function Ue(i){const e=i;return typeof e.createView=="function"&&typeof e.destroy=="function"}export{Fe as c};
