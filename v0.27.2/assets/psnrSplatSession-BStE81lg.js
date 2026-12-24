import{bm as R,bn as D,aR as Ee,bJ as ye,bK as Ie,bL as Ge,a7 as Ue}from"./index-B2sI1CyG.js";import{loadGaussianCloudFromFile as _e}from"./gaussianCloudLoader-BKoJvX2t.js";import{P as Ce,a as Ne}from"./SplatPsnrEvaluator-ClVJQi1R.js";import{c as Ae}from"./gaussianRenderer-D1L-6cEV.js";import{G as Me}from"./gaussianSceneResourceManager-BR4NJ1IF.js";import{n as $,g as J,r as me}from"./webGpuSplatTelemetry-BN4fPN_t.js";import{g as B}from"./splatRenderBackground-DpZAMul8.js";import"./three-vendor-3fkiMYMh.js";import"./react-vendor-Cgg2GOmP.js";import"./ui-vendor-DsdLHCIl.js";import"./ply-streaming-BE4N6UKK.js";import"./visibleSplatRuntimeRegistry-Dfz6Fqoc.js";const We=8,Be=64,ke=1,Oe=2,re=4,De=8,Fe=16,L=8,ie=new WeakMap;function $e({device:t,source:e,sourceOrigin:r={x:0,y:0},sourceWidth:o=e.width-r.x,sourceHeight:i=e.height-r.y,targetWidth:s,targetHeight:n}){const u=N(e.width,"bitmap width"),c=N(e.height,"bitmap height"),l=oe(r.x,"source origin x"),S=oe(r.y,"source origin y"),d=N(o,"source width"),h=N(i,"source height"),p=N(s,"target width"),f=N(n,"target height");if(l+d>u||S+h>c)throw new Error(`Invalid WebGPU PSNR ground-truth texture source region: ${l},${S} ${d}x${h} exceeds bitmap ${u}x${c}`);const m=t.createTexture({size:{width:d,height:h},format:"rgba8unorm",usage:Oe|re|Fe}),a=R("textures");try{t.queue.copyExternalImageToTexture({source:e,origin:{x:l,y:S}},{texture:m,colorSpace:"srgb",premultipliedAlpha:!1},{width:d,height:h})}catch(w){throw m.destroy(),a(),w}if(d===p&&h===f){let w=!1;return{texture:m,width:p,height:f,dispose:()=>{w||(w=!0,m.destroy(),a())}}}const g=t.createTexture({size:{width:p,height:f},format:"rgba8unorm",usage:ke|re|De}),x=R("textures");try{Le({device:t,sourceTexture:m,targetTexture:g,sourceWidth:d,sourceHeight:h,targetWidth:p,targetHeight:f})}catch(w){throw g.destroy(),m.destroy(),x(),a(),w}m.destroy(),a();let T=!1;return{texture:g,width:p,height:f,dispose:()=>{T||(T=!0,g.destroy(),x())}}}function Le({device:t,sourceTexture:e,targetTexture:r,sourceWidth:o,sourceHeight:i,targetWidth:s,targetHeight:n}){const u=ze(t),c=new Uint32Array([o,i,s,n]),l=qe(t,c);try{const S=t.createBindGroup({layout:u.pipeline.getBindGroupLayout(0),entries:[{binding:0,resource:e.createView()},{binding:1,resource:u.sampler},{binding:2,resource:r.createView()},{binding:3,resource:{buffer:l.buffer}}]}),d=t.createCommandEncoder(),h=d.beginComputePass();h.setPipeline(u.pipeline),h.setBindGroup(0,S),h.dispatchWorkgroups(Math.ceil(s/L),Math.ceil(n/L)),h.end(),t.queue.submit([d.finish()])}finally{l.buffer.destroy(),l.releaseCounter()}}function ze(t){const e=ie.get(t);if(e)return e;const r=t.createShaderModule({code:He()}),o={pipeline:t.createComputePipeline({layout:"auto",compute:{module:r,entryPoint:"main"}}),sampler:t.createSampler({magFilter:"linear",minFilter:"linear",addressModeU:"clamp-to-edge",addressModeV:"clamp-to-edge"})};return ie.set(t,o),o}function qe(t,e){const r=t.createBuffer({size:Math.max(16,e.byteLength),usage:Be|We}),o=R("buffers");try{return t.queue.writeBuffer(r,0,e),{buffer:r,releaseCounter:o}}catch(i){throw r.destroy(),o(),i}}function He(){return`
struct ResizeParams {
  sourceWidth: u32,
  sourceHeight: u32,
  targetWidth: u32,
  targetHeight: u32,
}

@group(0) @binding(0) var sourceTexture: texture_2d<f32>;
@group(0) @binding(1) var sourceSampler: sampler;
@group(0) @binding(2) var targetTexture: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(3) var<uniform> params: ResizeParams;

@compute @workgroup_size(${L}, ${L})
fn main(@builtin(global_invocation_id) globalId: vec3<u32>) {
  if (globalId.x >= params.targetWidth || globalId.y >= params.targetHeight) {
    return;
  }

  let uv = vec2<f32>(
    (f32(globalId.x) + 0.5) / f32(params.targetWidth),
    (f32(globalId.y) + 0.5) / f32(params.targetHeight)
  );
  let color = textureSampleLevel(sourceTexture, sourceSampler, uv, 0.0);
  textureStore(targetTexture, vec2<i32>(i32(globalId.x), i32(globalId.y)), color);
}
`}function N(t,e){if(!Number.isInteger(t)||t<=0)throw new Error(`Invalid WebGPU PSNR ground-truth texture ${e}: expected a positive integer`);return t}function oe(t,e){if(!Number.isInteger(t)||t<0)throw new Error(`Invalid WebGPU PSNR ground-truth texture ${e}: expected a non-negative integer`);return t}const C=16,A=C*C,Xe=16,Ye=1,se=4,ae=8,Ve=64,ne=128,Je=1,Ke=4294967296,ge=5e5,Ze=8,G=Ze*Uint32Array.BYTES_PER_ELEMENT,Qe=65535,ue=new WeakMap;function K(t,e,r){const o=y(e,"width"),i=y(r,"height"),s=o*i;if(!Number.isSafeInteger(s))throw new Error("Invalid WebGPU PSNR texture size: pixel count exceeds safe integer range");const n=Math.ceil(o/C),u=Math.ceil(i/C),c=n*u;ee(t,n,u);const l=c*G;if(l>t.limits?.maxStorageBufferBindingSize||l>t.limits?.maxBufferSize)throw new Error("Invalid WebGPU PSNR dispatch: partials exceed the device storage buffer limit");let S=null,d=null,h=null,p=null,f=D,m=D,a=D,g=D;try{S=t.createBuffer({size:l,usage:ne|se}),f=R("buffers"),c>1&&(d=t.createBuffer({size:Math.ceil(c/A)*G,usage:ne|se}),m=R("buffers")),h=t.createBuffer({size:G,usage:Ye|ae}),a=R("buffers"),p=t.createBuffer({size:Xe*Uint32Array.BYTES_PER_ELEMENT,usage:Ve|ae}),g=R("buffers")}catch(T){throw S?.destroy(),f(),d?.destroy(),m(),h?.destroy(),a(),p?.destroy(),g(),T}let x=!1;return{width:o,height:i,maxWorkgroupCount:c,partialA:S,partialB:d,readbackBuffer:h,paramsBuffer:p,dispose:()=>{x||(x=!0,S?.destroy(),f(),d?.destroy(),m(),h?.destroy(),a(),p?.destroy(),g())}}}function Z({device:t,encoder:e,resources:r,renderedTexture:o,groundTruthTexture:i,maskTexture:s,width:n,height:u,renderedOrigin:c={x:0,y:0},groundTruthOrigin:l={x:0,y:0},maskOrigin:S=l,evalOffset:d={x:0,y:0},evalSize:h}){const p=y(n,"width"),f=y(u,"height"),m=p*f;if(!Number.isSafeInteger(m))throw new Error("Invalid WebGPU PSNR texture size: pixel count exceeds safe integer range");const a=h??{width:p,height:f},g=y(a.width,"evalSize.width"),x=y(a.height,"evalSize.height");Se(d,g,x,p,f),W(o,c,p,f,"renderedOrigin"),W(i,l,p,f,"groundTruthOrigin"),W(s,S,p,f,"maskOrigin");const T=Math.ceil(g/C),w=Math.ceil(x/C),P=T*w;if(P>r.maxWorkgroupCount)throw new Error("Invalid WebGPU PSNR dispatch: workgroup count exceeds pooled buffer capacity");const v=ee(t,T,w),b=ot(t),k=new Uint32Array([p,f,c.x,c.y,l.x,l.y,S.x,S.y,d.x,d.y,g,x,s?1:0,v.x,P,T]);t.queue.writeBuffer(r.paramsBuffer,0,k);const O=i.createView(),z=t.createBindGroup({layout:b.compare.getBindGroupLayout(0),entries:[{binding:0,resource:o.createView()},{binding:1,resource:O},{binding:2,resource:s?.createView()??O},{binding:3,resource:{buffer:r.partialA,size:P*G}},{binding:4,resource:{buffer:r.paramsBuffer}}]}),E=e.beginComputePass();E.setPipeline(b.compare),E.setBindGroup(0,z),E.dispatchWorkgroups(v.x,v.y);let I=r.partialA,U=P;if(U>1){if(!r.partialB)throw new Error("Invalid WebGPU PSNR compute resources: missing reduction scratch buffer");let q=r.partialB;const ve=b.reduce.getBindGroupLayout(0);for(E.setPipeline(b.reduce);U>1;){const H=Math.ceil(U/A),te=ee(t,H),Re=t.createBindGroup({layout:ve,entries:[{binding:0,resource:{buffer:I,size:U*G}},{binding:1,resource:{buffer:q,size:H*G}}]});E.setBindGroup(0,Re),E.dispatchWorkgroups(te.x,te.y),U=H;const be=q;q=I,I=be}}return E.end(),e.copyBufferToBuffer(I,0,r.readbackBuffer,0,G),{width:g,height:x,pixelCount:g*x,masked:!!s,compareWorkgroupCount:P,compareDispatchX:v.x,compareDispatchY:v.y}}async function Q(t,e,r=$()){const o=$();await t.readbackBuffer.mapAsync(Je);const i=J(o),s=new Uint32Array(t.readbackBuffer.getMappedRange()),n={sumSquaredError:F(s[0],s[1],"squared error"),validPixelCount:F(s[2],s[3],"valid pixel count"),ssimScaledSum:F(s[4],s[5],"SSIM scaled sum"),ssimWindowCount:F(s[6],s[7],"SSIM window count")};return t.readbackBuffer.unmap(),me({name:"psnr-reduction",durationMs:J(r),readbackBytes:G,readbackDurationMs:i,details:{width:e.width,height:e.height,pixelCount:e.pixelCount,masked:e.masked,compareWorkgroups:e.compareWorkgroupCount,compareDispatchX:e.compareDispatchX,compareDispatchY:e.compareDispatchY}}),n}async function je(t){return j(await fe(t))}async function fe({device:t,renderedTexture:e,groundTruthTexture:r,maskTexture:o,width:i,height:s,renderedOrigin:n={x:0,y:0},groundTruthOrigin:u={x:0,y:0},maskOrigin:c=u,evalOffset:l={x:0,y:0},evalSize:S}){const d=y(i,"width"),h=y(s,"height"),p=d*h;if(!Number.isSafeInteger(p))throw new Error("Invalid WebGPU PSNR texture size: pixel count exceeds safe integer range");const f=S??{width:d,height:h};Se(l,y(f.width,"evalSize.width"),y(f.height,"evalSize.height"),d,h),W(e,n,d,h,"renderedOrigin"),W(r,u,d,h,"groundTruthOrigin"),W(o,c,d,h,"maskOrigin");const m=K(t,f.width,f.height),a=$();try{const g=t.createCommandEncoder(),x=Z({device:t,encoder:g,resources:m,renderedTexture:e,groundTruthTexture:r,maskTexture:o,width:d,height:h,renderedOrigin:n,groundTruthOrigin:u,maskOrigin:c,evalOffset:l,evalSize:f});return t.queue.submit([g.finish()]),await Q(m,x,a)}finally{m.dispose()}}function j({sumSquaredError:t,validPixelCount:e,ssimScaledSum:r,ssimWindowCount:o}){const i=M(t,"sumSquaredError"),s=M(e,"validPixelCount"),n=rt({ssimScaledSum:r,ssimWindowCount:o});if(s===0)return X(Y({sumSquaredError:i,psnr:NaN,mse:NaN,validPixelCount:0},{ssimScaledSum:r,ssimWindowCount:o}),n);const u=i/(s*3);return X(u===0?Y({sumSquaredError:i,psnr:1/0,mse:u,validPixelCount:s},{ssimScaledSum:r,ssimWindowCount:o}):Y({sumSquaredError:i,psnr:10*Math.log10(65025/u),mse:u,validPixelCount:s},{ssimScaledSum:r,ssimWindowCount:o}),n)}function et(t){let e=0,r=0,o=0,i=0,s=!0,n=!1;for(const c of t){if(n=!0,e+=M(c.sumSquaredError,"sumSquaredError"),r+=M(c.validPixelCount,"validPixelCount"),tt(c)?(o+=M(c.ssimScaledSum,"ssimScaledSum"),i+=M(c.ssimWindowCount,"ssimWindowCount")):s=!1,!Number.isSafeInteger(e))throw new Error("Invalid WebGPU PSNR sumSquaredError: accumulated value exceeds JavaScript safe integer range");if(!Number.isSafeInteger(r))throw new Error("Invalid WebGPU PSNR validPixelCount: accumulated value exceeds JavaScript safe integer range");if(!Number.isSafeInteger(o))throw new Error("Invalid WebGPU PSNR ssimScaledSum: accumulated value exceeds JavaScript safe integer range");if(!Number.isSafeInteger(i))throw new Error("Invalid WebGPU PSNR ssimWindowCount: accumulated value exceeds JavaScript safe integer range")}const u={sumSquaredError:e,validPixelCount:r};return n&&s&&(u.ssimScaledSum=o,u.ssimWindowCount=i),u}function tt(t){return t.ssimScaledSum!==void 0&&t.ssimWindowCount!==void 0}function rt({ssimScaledSum:t,ssimWindowCount:e}){if(!(t===void 0||e===void 0||e<=0))return Math.max(-1,Math.min(1,t/(e*ge)-1))}function X(t,e){return e===void 0?t:{...t,ssim:e}}function Y(t,e){return e.ssimScaledSum===void 0||e.ssimWindowCount===void 0?t:{...t,ssimScaledSum:e.ssimScaledSum,ssimWindowCount:e.ssimWindowCount}}function ee(t,e,r=1){const o=it(t);if(e<=o&&r<=o)return{x:e,y:r};const i=e*r,s=Math.ceil(i/o);if(s>o)throw new Error(`Invalid WebGPU PSNR dispatch: ${i} workgroups exceeds ${o}x${o} grid`);return{x:Math.ceil(i/s),y:s}}function it(t){const e=t.limits?.maxComputeWorkgroupsPerDimension;return typeof e=="number"&&Number.isInteger(e)&&e>0?e:Qe}function ot(t){const e=ue.get(t);if(e)return e;const r=t.createShaderModule({code:st()}),o=t.createShaderModule({code:at()}),i={compare:t.createComputePipeline({layout:"auto",compute:{module:r,entryPoint:"main"}}),reduce:t.createComputePipeline({layout:"auto",compute:{module:o,entryPoint:"main"}})};return ue.set(t,i),i}const xe=`
struct MetricPartial {
  sumSquaredError: vec2<u32>,
  validPixelCount: vec2<u32>,
  ssimScaledSum: vec2<u32>,
  ssimWindowCount: vec2<u32>,
}
`;function st(){return`
${xe}

struct CompareParams {
  size: vec2<i32>,
  renderedOrigin: vec2<i32>,
  groundTruthOrigin: vec2<i32>,
  maskOrigin: vec2<i32>,
  evalOffset: vec2<i32>,
  evalSize: vec2<i32>,
  hasMask: u32,
  dispatchX: u32,
  workgroupCount: u32,
  tileColumns: u32,
}

@group(0) @binding(0) var renderedTexture: texture_2d<f32>;
@group(0) @binding(1) var groundTruthTexture: texture_2d<f32>;
@group(0) @binding(2) var maskTexture: texture_2d<f32>;
@group(0) @binding(3) var<storage, read_write> partials: array<MetricPartial>;
@group(0) @binding(4) var<uniform> params: CompareParams;

const TILE = ${C}u;
const LANES = TILE * TILE;
const RADIUS = 5u;
const APRON = TILE + 2u * RADIUS;
const ROWS = TILE * APRON;
const GAUSSIAN = array<f32, 11>(
  0.00102838008448, 0.00759875813524, 0.0360007721284, 0.109360689510, 0.213005537711,
  0.266011724862,
  0.213005537711, 0.109360689510, 0.0360007721284, 0.00759875813524, 0.00102838008448
);

// 26x26 packed pairs (5,408 B) + 6x416 single-channel moments (9,984 B) = 15,392 B (< 16 KiB).
var<workgroup> samples: array<vec2<u32>, APRON * APRON>;
var<workgroup> rowWeight: array<f32, ROWS>;
var<workgroup> rowR: array<f32, ROWS>;
var<workgroup> rowT: array<f32, ROWS>;
var<workgroup> rowRR: array<f32, ROWS>;
var<workgroup> rowTT: array<f32, ROWS>;
var<workgroup> rowRT: array<f32, ROWS>;
var<workgroup> tileHasValid: atomic<u32>;
var<workgroup> tileValidFlag: u32;

fn packRgb(value: vec3<f32>) -> u32 {
  let safe = select(vec3<f32>(0.0), clamp(value, vec3<f32>(0.0), vec3<f32>(1.0)), value == value);
  let bytes = vec3<u32>(round(safe * 255.0));
  return bytes.r | (bytes.g << 8u) | (bytes.b << 16u);
}

fn rgbBytes(value: u32) -> vec3<f32> {
  return vec3<f32>((vec3<u32>(value) >> vec3<u32>(0u, 8u, 16u)) & vec3<u32>(255u));
}

fn loadPair(position: vec2<i32>) -> vec2<u32> {
  if (any(position < vec2<i32>(0)) || any(position >= params.size)) {
    return vec2<u32>(0u);
  }
  let truth = textureLoad(groundTruthTexture, position + params.groundTruthOrigin, 0);
  if (truth.a <= 0.0) {
    return vec2<u32>(0u);
  }
  if (params.hasMask != 0u) {
    let mask = textureLoad(maskTexture, position + params.maskOrigin, 0);
    if (mask.a <= 0.0 || max(mask.r, max(mask.g, mask.b)) <= 0.5) {
      return vec2<u32>(0u);
    }
  }
  let rendered = textureLoad(renderedTexture, position + params.renderedOrigin, 0);
  // Mark valid black separately from out-of-bounds, masked and transparent pixels.
  return vec2<u32>(packRgb(rendered.rgb), packRgb(truth.rgb) | 0x01000000u);
}

fn filterRowChannel(row: u32, shift: u32, rBase: f32, tBase: f32, writeWeight: bool) {
  let first = (row / TILE) * APRON + row % TILE;
  var weightSum = 0.0;
  var rSum = 0.0;
  var tSum = 0.0;
  var rrSum = 0.0;
  var ttSum = 0.0;
  var rtSum = 0.0;
  for (var tap = 0u; tap < 11u; tap++) {
    let pair = samples[first + tap];
    if (pair.y == 0u) {
      continue;
    }
    let weight = GAUSSIAN[tap];
    let r = f32((pair.x >> shift) & 255u) - rBase;
    let t = f32((pair.y >> shift) & 255u) - tBase;
    let rw = r * weight;
    let tw = t * weight;
    if (writeWeight) {
      weightSum += weight;
    }
    rSum += rw;
    tSum += tw;
    rrSum += r * rw;
    ttSum += t * tw;
    rtSum += r * tw;
  }
  if (writeWeight) {
    rowWeight[row] = weightSum;
  }
  rowR[row] = rSum;
  rowT[row] = tSum;
  rowRR[row] = rrSum;
  rowTT[row] = ttSum;
  rowRT[row] = rtSum;
}

fn windowSsimChannel(first: u32, rBase: f32, tBase: f32, invWeight: f32) -> f32 {
  let centerRow = first + 5u * TILE;
  let centerWeight = GAUSSIAN[5u];
  var r = rowR[centerRow] * centerWeight;
  var t = rowT[centerRow] * centerWeight;
  var rr = rowRR[centerRow] * centerWeight;
  var tt = rowTT[centerRow] * centerWeight;
  var rt = rowRT[centerRow] * centerWeight;
  for (var tap = 0u; tap < 5u; tap++) {
    let rowA = first + tap * TILE;
    let rowB = first + (10u - tap) * TILE;
    let weight = GAUSSIAN[tap];
    r += (rowR[rowA] + rowR[rowB]) * weight;
    t += (rowT[rowA] + rowT[rowB]) * weight;
    rr += (rowRR[rowA] + rowRR[rowB]) * weight;
    tt += (rowTT[rowA] + rowTT[rowB]) * weight;
    rt += (rowRT[rowA] + rowRT[rowB]) * weight;
  }

  // Normalize only after both axes. A valid center always contributes positive weight.
  let dr = r * invWeight;
  let dt = t * invWeight;
  let renderedVariance = max(0.0, rr * invWeight - dr * dr);
  let truthVariance = max(0.0, tt * invWeight - dt * dt);
  let covariance = rt * invWeight - dr * dt;
  let renderedMean = dr + rBase;
  let truthMean = dt + tBase;
  let c1 = 6.5025;
  let c2 = 58.5225;
  return ((2.0 * renderedMean * truthMean + c1) * (2.0 * covariance + c2))
    / ((renderedMean * renderedMean + truthMean * truthMean + c1)
      * (renderedVariance + truthVariance + c2));
}

@compute @workgroup_size(TILE, TILE)
fn main(
  @builtin(local_invocation_index) lane: u32,
  @builtin(workgroup_id) groupId: vec3<u32>
) {
  let groupIndex = groupId.y * params.dispatchX + groupId.x;
  if (groupIndex >= params.workgroupCount) {
    return;
  }
  var tile = groupId.xy;
  if (params.dispatchX != params.tileColumns) {
    tile = vec2<u32>(groupIndex % params.tileColumns, groupIndex / params.tileColumns);
  }
  let origin = vec2<u32>(params.evalOffset) + tile * TILE;
  if (lane == 0u) {
    atomicStore(&tileHasValid, 0u);
  }
  for (var i = lane; i < APRON * APRON; i += LANES) {
    let offset = vec2<u32>(i % APRON, i / APRON);
    samples[i] = loadPair(vec2<i32>(origin + offset) - vec2<i32>(i32(RADIUS)));
  }
  workgroupBarrier();

  // Use one shift per column across both axes to avoid cancellation in bright, flat windows.
  let tx = lane % TILE;
  let ty = lane / TILE;
  let column = tx + RADIUS;
  let evalEnd = params.evalOffset + params.evalSize;
  let baseY = min(TILE / 2u, u32(max(0, evalEnd.y - i32(origin.y) - 1)));
  let anchor = samples[(baseY + RADIUS) * APRON + column];
  let base = select(vec2<u32>(0x00808080u), anchor, anchor.y != 0u);

  let evalPos = vec2<i32>(origin + vec2<u32>(tx, ty));
  let inEvalRect = all(evalPos >= params.evalOffset) && all(evalPos < evalEnd);
  let center = samples[(ty + RADIUS) * APRON + column];
  let isValidCenter = inEvalRect && center.y != 0u;

  if (isValidCenter) {
    atomicStore(&tileHasValid, 1u);
  }
  workgroupBarrier();
  if (lane == 0u) {
    tileValidFlag = atomicLoad(&tileHasValid);
  }
  if (workgroupUniformLoad(&tileValidFlag) == 0u) {
    if (lane == 0u) {
      partials[groupIndex] = MetricPartial(vec2<u32>(0u), vec2<u32>(0u), vec2<u32>(0u), vec2<u32>(0u));
    }
    return;
  }

  var invWeight = 0.0;
  var ssimSum = 0.0;
  for (var ch = 0u; ch < 3u; ch++) {
    let shift = ch * 8u;
    let rBase = f32((base.x >> shift) & 255u);
    let tBase = f32((base.y >> shift) & 255u);
    for (var row = lane; row < ROWS; row += LANES) {
      filterRowChannel(row, shift, rBase, tBase, ch == 0u);
    }
    workgroupBarrier();
    if (isValidCenter) {
      if (ch == 0u) {
        var w = rowWeight[lane + 5u * TILE] * GAUSSIAN[5u];
        for (var tap = 0u; tap < 5u; tap++) {
          let rowA = lane + tap * TILE;
          let rowB = lane + (10u - tap) * TILE;
          w += (rowWeight[rowA] + rowWeight[rowB]) * GAUSSIAN[tap];
        }
        invWeight = 1.0 / w;
      }
      ssimSum += windowSsimChannel(lane, rBase, tBase, invWeight);
    }
    workgroupBarrier();
  }

  var partial = vec3<u32>(0u);
  if (isValidCenter) {
    let diff = rgbBytes(center.x) - rgbBytes(center.y);
    let ssim = clamp(ssimSum / 3.0, -1.0, 1.0);
    let shifted = u32(round((ssim + 1.0) * ${ge}.0));
    partial = vec3<u32>(u32(dot(diff, diff)), 1u, shifted);
  }

  // Reuse u32 samples after the final channel barrier for exact integer reduction (no float FTZ UB).
  samples[lane] = vec2<u32>(partial.x, partial.y);
  samples[LANES + lane] = vec2<u32>(partial.z, 0u);
  for (var stride = LANES / 2u; stride > 0u; stride /= 2u) {
    workgroupBarrier();
    if (lane < stride) {
      samples[lane] += samples[lane + stride];
      samples[LANES + lane].x += samples[LANES + lane + stride].x;
    }
  }
  if (lane == 0u) {
    let xy = samples[0];
    let z = samples[LANES].x;
    let count = vec2<u32>(xy.y, 0u);
    partials[groupIndex] = MetricPartial(
      vec2<u32>(xy.x, 0u),
      count,
      vec2<u32>(z, 0u),
      count
    );
  }
}
`}function at(){return`
${xe}

@group(0) @binding(0) var<storage, read> inputPartials: array<MetricPartial>;
@group(0) @binding(1) var<storage, read_write> outputPartials: array<MetricPartial>;

var<workgroup> partialSums: array<MetricPartial, ${A}>;

fn addU64(a: vec2<u32>, b: vec2<u32>) -> vec2<u32> {
  let lo = a.x + b.x;
  let carry = select(0u, 1u, lo < a.x);
  return vec2<u32>(lo, a.y + b.y + carry);
}

fn addPartial(a: MetricPartial, b: MetricPartial) -> MetricPartial {
  return MetricPartial(
    addU64(a.sumSquaredError, b.sumSquaredError),
    addU64(a.validPixelCount, b.validPixelCount),
    addU64(a.ssimScaledSum, b.ssimScaledSum),
    addU64(a.ssimWindowCount, b.ssimWindowCount)
  );
}

@compute @workgroup_size(${A})
fn main(
  @builtin(local_invocation_index) lane: u32,
  @builtin(workgroup_id) groupId: vec3<u32>,
  @builtin(num_workgroups) grid: vec3<u32>
) {
  let groupIndex = groupId.y * grid.x + groupId.x;
  let index = groupIndex * ${A}u + lane;
  var partial: MetricPartial;
  if (index < arrayLength(&inputPartials)) {
    partial = inputPartials[index];
  }

  partialSums[lane] = partial;
  for (var stride = ${A/2}u; stride > 0u; stride /= 2u) {
    workgroupBarrier();
    if (lane < stride) {
      partialSums[lane] = addPartial(partialSums[lane], partialSums[lane + stride]);
    }
  }
  if (lane == 0u && groupIndex < arrayLength(&outputPartials)) {
    outputPartials[groupIndex] = partialSums[0];
  }
}
`}function F(t,e,r){const o=e*Ke+t;if(!Number.isSafeInteger(o))throw new Error(`Invalid WebGPU PSNR ${r}: reduced value exceeds JavaScript safe integer range`);return o}function M(t,e){if(!Number.isSafeInteger(t)||t<0)throw new Error(`Invalid WebGPU PSNR ${e}: expected a non-negative safe integer`);return t}function y(t,e){if(!Number.isInteger(t)||t<=0)throw new Error(`Invalid WebGPU PSNR texture ${e}: expected a positive integer`);return t}function W(t,e,r,o,i){if(!Number.isInteger(e.x)||e.x<0||t&&e.x+r>t.width)throw new Error(`Invalid WebGPU PSNR texture ${i}.x: expected an in-bounds integer offset`);if(!Number.isInteger(e.y)||e.y<0||t&&e.y+o>t.height)throw new Error(`Invalid WebGPU PSNR texture ${i}.y: expected an in-bounds integer offset`)}function Se(t,e,r,o,i){if(!Number.isInteger(t.x)||t.x<0||t.x+e>o)throw new Error("Invalid WebGPU PSNR texture evalOffset.x: expected an in-bounds integer offset");if(!Number.isInteger(t.y)||t.y<0||t.y+r>i)throw new Error("Invalid WebGPU PSNR texture evalOffset.y: expected an in-bounds integer offset")}const nt=1,ut=2,Te=4,we=16,Pe="rgba16float",ce="rgba8unorm",ct=nt|Te|we,le=ut|Te|we,lt=2,V=256*1024*1024,de=5,dt={colorSpaceConversion:"none",premultiplyAlpha:"none"},ht=(t,e)=>globalThis.createImageBitmap(t,e);async function kt(t){const{splatFile:e,deps:r={}}=t;if(Ee(e))throw new Error(ye);let o,i;try{if("borrowedScene"in t)i=t.borrowedScene;else{const{device:c,sharedScene:l}=t,S=r.loadGaussianCloudFromFile??_e,d=t.loadedCloud??await S(e),h={sceneId:l?.sceneId??gt(e,d),cloud:d.cloud,labelPrefix:`psnr ${e.name}`};l?i=l.resourceManager.acquire(c,h):(o=r.createSceneResourceManager?.()??new Me,i=o.acquire(c,h))}const{device:s}=i,u=(r.createRenderSession??Ae)({device:s,scene:i,format:Pe,width:1,height:1,backgroundColor:B(),sortAlgorithm:"radix",directRgba16Float:!0});return new pt({device:s,renderSession:u,ownedManager:o,deps:r})}catch(s){throw i?.release(),o?.dispose(),s}}class pt{device;renderSession;ownedManager;createBitmap;createGroundTruthTexture;hasCustomGroundTruthFactory;computePsnrFromTextures;computePsnrTextureReductionFromTextures;hasCustomComputeDeps;createMetricFrame;activeResourceScopes=new Set;resourcePools=new Map;poolUseSeq=0;releasePsnrSessionCounter=R("psnrSessions");renderQueue=Promise.resolve();disposed=!1;constructor({device:e,renderSession:r,ownedManager:o,deps:i}){this.device=e,this.renderSession=r,this.ownedManager=o,this.createBitmap=i.createBitmap??ht,this.hasCustomGroundTruthFactory=!!i.createGroundTruthTexture,this.createGroundTruthTexture=i.createGroundTruthTexture??$e,this.hasCustomComputeDeps=!!(i.computePsnrFromTextures||i.computePsnrTextureReductionFromTextures),this.computePsnrFromTextures=i.computePsnrFromTextures??je,this.computePsnrTextureReductionFromTextures=i.computePsnrTextureReductionFromTextures??fe,this.createMetricFrame=i.createMetricFrame??Ie}async computeImageMetric(e){return(await this.submitImageMetric(e)).result}async submitImageMetric({imageFile:e,maskFile:r,image:o,camera:i,width:s,height:n,transform:u,modelTransform:c}){this.assertNotDisposed();const l=_(s,"width"),S=_(n,"height");ft(i),xt({camera:i,width:l,height:S,imageName:o.name});const d=this.createResourceScope(),h=R("activePsnrImageJobs"),p=()=>{d.releaseAll(),this.activeResourceScopes.delete(d),h()},f=$();try{const m=d.decodeBitmap(this.createBitmap,e,"image");let a,g=null;r?[a,g]=await Promise.all([m,d.decodeBitmap(this.createBitmap,r,"mask")]):a=await m,this.assertNotDisposed();const x=_(a.width,"source width"),T=_(a.height,"source height");St({camera:i,sourceWidth:x,sourceHeight:T,imageName:o.name}),g&&Tt({camera:i,sourceWidth:_(g.width,"mask source width"),sourceHeight:_(g.height,"mask source height"),imageName:o.name});const w=Pt(this.device);if(vt(w,l,S,x,T))return this.submitSingleImageMetric({resources:d,bitmap:a,maskBitmap:g,release:p,telemetryStart:f,image:o,camera:i,width:l,height:S,transform:u,modelTransform:c});Rt({maxTextureDimension2D:w,sourceWidth:x,sourceHeight:T,targetWidth:l,targetHeight:S});const P=await this.computeTiledImageMetric({resources:d,bitmap:a,maskBitmap:g,image:o,camera:i,width:l,height:S,transform:u,modelTransform:c,maxTextureDimension2D:w});return this.recordImageTelemetry({telemetryStart:f,image:o,width:l,height:S,tiled:!0,result:P}),p(),{result:Promise.resolve(P),dispose:p}}catch(m){throw p(),m}}dispose(){if(!this.disposed){this.disposed=!0;for(const e of this.activeResourceScopes)e.releaseAll();this.activeResourceScopes.clear(),this.disposeResourcePools(),this.renderSession.dispose(),this.ownedManager?.dispose(),this.releasePsnrSessionCounter()}}submitSingleImageMetric({resources:e,bitmap:r,maskBitmap:o,release:i,telemetryStart:s,image:n,camera:u,width:c,height:l,transform:S,modelTransform:d}){const h=this.canUseSingleEncoderFastPath(),p=this.acquirePoolSlot(c,l,h);try{const f=this.createMetricFrame({image:n,camera:u,width:c,height:l,transform:S,modelTransform:d});let m;if(this.hasCustomGroundTruthFactory){const x=this.createGroundTruthTexture({device:this.device,source:r,targetWidth:c,targetHeight:l});e.trackGroundTruthTexture(x),m=x.texture}else m=this.uploadToPooledGroundTruthTexture(p.slot,r,{x:0,y:0},c,l);let a;if(o)if(this.hasCustomGroundTruthFactory){const x=this.createGroundTruthTexture({device:this.device,source:o,targetWidth:c,targetHeight:l});e.trackGroundTruthTexture(x),a=x.texture}else a=this.uploadToPooledMaskTexture(p.slot,o,{x:0,y:0},c,l);return h?{result:this.enqueueRender(()=>{this.assertNotDisposed(e);const T=p.slot.computeResources;if(!T||!this.renderSession.encodeRenderToTexture)throw new Error("Single-encoder PSNR path is missing compute resources");this.renderSession.setCamera(f),this.renderSession.setBackgroundColor(B());const w=this.device.createCommandEncoder();this.renderSession.encodeRenderToTexture(w,p.slot.renderedTexture.texture,{completion:"submitted"});const P=Z({device:this.device,encoder:w,resources:T,renderedTexture:p.slot.renderedTexture.texture,groundTruthTexture:m,...a?{maskTexture:a}:{},width:c,height:l});return this.device.queue.submit([w.finish()]),{computeResources:T,meta:P}}).then(async({computeResources:T,meta:w})=>{this.assertNotDisposed(e);const P=await Q(T,w,s);this.assertNotDisposed(e);const v=j(P);return this.recordImageTelemetry({telemetryStart:s,image:n,width:c,height:l,tiled:!1,result:v}),v}).finally(()=>{p.release(),i()}),dispose:i}:{result:this.renderMetricFrameToTexture({resources:e,frame:f,target:p.slot.renderedTexture.texture,backgroundColor:B()}).then(async()=>{this.assertNotDisposed(e);const x=await this.computePsnrFromTextures({device:this.device,renderedTexture:p.slot.renderedTexture.texture,groundTruthTexture:m,...a?{maskTexture:a}:{},width:c,height:l});return this.assertNotDisposed(e),this.recordImageTelemetry({telemetryStart:s,image:n,width:c,height:l,tiled:!1,result:x}),x}).finally(()=>{p.release(),i()}),dispose:i}}catch(f){throw p.release(),f}}async computeTiledImageMetric({resources:e,bitmap:r,maskBitmap:o,image:i,camera:s,width:n,height:u,transform:c,modelTransform:l,maxTextureDimension2D:S}){const d=this.canUseSingleEncoderFastPath(),h=bt(n,u,S),p=new Array(h.length),f=async m=>{const a=h[m];this.assertNotDisposed();const g=this.acquirePoolSlot(a.width,a.height,d);let x=null,T=null;const w={x:a.evalOffsetX,y:a.evalOffsetY},P={width:a.evalWidth,height:a.evalHeight};try{let v;this.hasCustomGroundTruthFactory?(x=this.createGroundTruthTexture({device:this.device,source:r,sourceOrigin:{x:a.originX,y:a.originY},sourceWidth:a.width,sourceHeight:a.height,targetWidth:a.width,targetHeight:a.height}),e.trackGroundTruthTexture(x),v=x.texture):v=this.uploadToPooledGroundTruthTexture(g.slot,r,{x:a.originX,y:a.originY},a.width,a.height);let b;o&&(this.hasCustomGroundTruthFactory?(T=this.createGroundTruthTexture({device:this.device,source:o,sourceOrigin:{x:a.originX,y:a.originY},sourceWidth:a.width,sourceHeight:a.height,targetWidth:a.width,targetHeight:a.height}),e.trackGroundTruthTexture(T),b=T.texture):b=this.uploadToPooledMaskTexture(g.slot,o,{x:a.originX,y:a.originY},a.width,a.height));const k=this.createMetricFrame({image:i,camera:s,width:a.width,height:a.height,transform:c,modelTransform:l,tile:{fullWidth:n,fullHeight:u,originX:a.originX,originY:a.originY}});if(d){const{computeResources:O,meta:z}=await this.enqueueRender(()=>{this.assertNotDisposed();const E=g.slot.computeResources;if(!E||!this.renderSession.encodeRenderToTexture)throw new Error("Single-encoder PSNR path is missing compute resources");this.renderSession.setCamera(k),this.renderSession.setBackgroundColor(B());const I=this.device.createCommandEncoder();this.renderSession.encodeRenderToTexture(I,g.slot.renderedTexture.texture,{completion:"submitted"});const U=Z({device:this.device,encoder:I,resources:E,renderedTexture:g.slot.renderedTexture.texture,groundTruthTexture:v,...b?{maskTexture:b}:{},width:a.width,height:a.height,evalOffset:w,evalSize:P});return this.device.queue.submit([I.finish()]),{computeResources:E,meta:U}});this.assertNotDisposed(),p[m]=await Q(O,z)}else await this.renderMetricFrameToTexture({resources:e,frame:k,target:g.slot.renderedTexture.texture,backgroundColor:B()}),this.assertNotDisposed(),p[m]=await this.computePsnrTextureReductionFromTextures({device:this.device,renderedTexture:g.slot.renderedTexture.texture,groundTruthTexture:v,...b?{maskTexture:b}:{},width:a.width,height:a.height,evalOffset:w,evalSize:P});this.assertNotDisposed()}finally{g.release(),x&&e.disposeGroundTruthTexture(x),T&&e.disposeGroundTruthTexture(T)}};if(d&&h.length>1){let m=0;const a=async()=>{for(;m<h.length;){const g=m++;await f(g)}};await Promise.all([a(),a()])}else for(let m=0;m<h.length;m++)await f(m);return j(et(p))}renderMetricFrameToTexture({resources:e,frame:r,target:o,backgroundColor:i}){return this.enqueueRender(()=>(this.assertNotDisposed(e),this.renderSession.setCamera(r),this.renderSession.setBackgroundColor(i),this.renderSession.renderToTexture(o,{completion:"submitted"})))}enqueueRender(e){const r=this.renderQueue.then(e,e);return this.renderQueue=r.then(()=>{},()=>{}),r}createResourceScope(){const e=new mt;return this.activeResourceScopes.add(e),e}recordImageTelemetry({telemetryStart:e,image:r,width:o,height:i,tiled:s,result:n}){const u=J(e);me({name:"psnr-image",durationMs:u,imagesPerSecond:u>0?1e3/u:0,details:{imageName:r.name,width:o,height:i,tiled:s,validPixelCount:n.validPixelCount}})}canUseSingleEncoderFastPath(){return!this.hasCustomComputeDeps&&typeof this.renderSession.encodeRenderToTexture=="function"}trimPools(){for(const[e,r]of this.resourcePools.entries()){const o=[];for(const i of r)i.inUse?o.push(i):this.destroyPoolSlot(i);o.length>0?this.resourcePools.set(e,o):this.resourcePools.delete(e)}}evictIdlePoolSlots(e){let r=0;const o=[];for(const i of this.resourcePools.values())for(const s of i)r+=he(s),s.inUse||o.push(s);if(!(r<=e||o.length===0)){o.sort((i,s)=>i.lastUsedAt-s.lastUsedAt);for(const i of o){if(r<=e)break;const s=he(i),n=this.resourcePools.get(i.key);if(n){const u=n.indexOf(i);u!==-1&&n.splice(u,1),n.length===0&&this.resourcePools.delete(i.key)}this.destroyPoolSlot(i),r-=s}}}acquirePoolSlot(e,r,o){const i=`${e}x${r}`;let s=this.resourcePools.get(i);s||(s=[],this.resourcePools.set(i,s));let n=s.find(l=>!l.inUse),u=!0;n?(n.inUse=!0,n.lastUsedAt=++this.poolUseSeq,o&&!n.computeResources&&(n.computeResources=K(this.device,e,r),this.evictIdlePoolSlots(V))):(n={key:i,width:e,height:r,renderedTexture:this.createRenderedTexture(e,r),groundTruthTexture:null,maskTexture:null,computeResources:o?K(this.device,e,r):null,lastUsedAt:++this.poolUseSeq,inUse:!0,disposed:!1},s.length<lt?(s.push(n),this.evictIdlePoolSlots(V)):u=!1);let c=!1;return{slot:n,release:()=>{c||(c=!0,!u||this.disposed?this.destroyPoolSlot(n):(n.inUse=!1,n.lastUsedAt=++this.poolUseSeq,this.evictIdlePoolSlots(V)))}}}uploadToPooledGroundTruthTexture(e,r,o,i,s){if(!e.groundTruthTexture){const n=this.device.createTexture({label:`webgpu splat psnr gt pool ${i}x${s}`,size:{width:i,height:s},format:ce,usage:le});e.groundTruthTexture={texture:n,releaseCounter:R("textures")}}return this.device.queue.copyExternalImageToTexture({source:r,origin:o},{texture:e.groundTruthTexture.texture,colorSpace:"srgb",premultipliedAlpha:!1},{width:i,height:s}),e.groundTruthTexture.texture}uploadToPooledMaskTexture(e,r,o,i,s){if(!e.maskTexture){const n=this.device.createTexture({label:`webgpu splat psnr mask pool ${i}x${s}`,size:{width:i,height:s},format:ce,usage:le});e.maskTexture={texture:n,releaseCounter:R("textures")}}return this.device.queue.copyExternalImageToTexture({source:r,origin:o},{texture:e.maskTexture.texture,colorSpace:"srgb",premultipliedAlpha:!1},{width:i,height:s}),e.maskTexture.texture}destroyPoolSlot(e){e.disposed||(e.disposed=!0,e.renderedTexture.texture.destroy(),e.renderedTexture.releaseCounter(),e.groundTruthTexture&&(e.groundTruthTexture.texture.destroy(),e.groundTruthTexture.releaseCounter(),e.groundTruthTexture=null),e.maskTexture&&(e.maskTexture.texture.destroy(),e.maskTexture.releaseCounter(),e.maskTexture=null),e.computeResources?.dispose(),e.computeResources=null)}disposeResourcePools(){for(const e of this.resourcePools.values())for(const r of e)this.destroyPoolSlot(r);this.resourcePools.clear()}createRenderedTexture(e,r){return{texture:this.device.createTexture({label:`webgpu splat psnr rendered pool ${e}x${r}`,size:{width:e,height:r},format:Pe,usage:ct}),releaseCounter:R("textures")}}assertNotDisposed(e){if(this.disposed)throw new Error("WebGPU splat PSNR session has been disposed");if(e&&!this.activeResourceScopes.has(e))throw new Error("WebGPU splat PSNR image metric has been disposed")}}class mt{bitmap=null;maskBitmap=null;groundTruthTextures=new Set;released=!1;async decodeBitmap(e,r,o){const i=await e(r,dt);return this.released?i.close():o==="image"?this.bitmap=i:this.maskBitmap=i,i}trackGroundTruthTexture(e){if(this.released){e.dispose();return}this.groundTruthTextures.add(e)}disposeGroundTruthTexture(e){this.groundTruthTextures.delete(e)&&e.dispose()}releaseAll(){if(!this.released){this.released=!0,this.bitmap?.close(),this.bitmap=null,this.maskBitmap?.close(),this.maskBitmap=null;for(const e of this.groundTruthTextures)e.dispose();this.groundTruthTextures.clear()}}}function he(t){const e=t.width*t.height;let r=e*8;return t.groundTruthTexture&&(r+=e*4),t.maskTexture&&(r+=e*4),t.computeResources&&(r+=Math.ceil(t.width/16)*Math.ceil(t.height/16)*32),r}function gt(t,e){return["psnr",e.format,t.name,t.size,t.lastModified,e.byteLength].join(":")}function ft(t){if(!Ge(t.modelId))throw new Error(`WebGPU PSNR currently requires an undistorted pinhole ground-truth image for camera model ${wt(t.modelId)}`)}function xt({camera:t,width:e,height:r,imageName:o}){if(!(e===t.width&&r===t.height))throw new Error(`WebGPU PSNR requires full-resolution metric rendering for ${o}: requested ${e}x${r}, camera is ${t.width}x${t.height}`)}function St({camera:t,sourceWidth:e,sourceHeight:r,imageName:o}){if(!(e===t.width&&r===t.height))throw new Ce(`WebGPU PSNR requires an ${Ne} for ${o}: decoded ${e}x${r}, camera is ${t.width}x${t.height}. Load the image set that belongs to the sparse model.`)}function Tt({camera:t,sourceWidth:e,sourceHeight:r,imageName:o}){if(!(e===t.width&&r===t.height))throw new Error(`WebGPU PSNR requires a mask matching the PINHOLE camera for ${o}: decoded ${e}x${r}, camera is ${t.width}x${t.height}.`)}function wt(t){for(const[e,r]of Object.entries(Ue))if(r===t)return e;return String(t)}function Pt(t){const e=t.limits?.maxTextureDimension2D;return typeof e=="number"&&Number.isInteger(e)&&e>0?e:Number.MAX_SAFE_INTEGER}function vt(t,e,r,o,i){return e<=t&&r<=t&&o<=t&&i<=t}function Rt({maxTextureDimension2D:t,sourceWidth:e,sourceHeight:r,targetWidth:o,targetHeight:i}){if(e!==o||r!==i)throw new Error(`WebGPU PSNR texture-limit tiling currently requires decoded source size ${e}x${r} to match target size ${o}x${i}`);if(!Number.isInteger(t)||t<=0)throw new Error("WebGPU PSNR texture-limit tiling requires a positive maxTextureDimension2D")}function pe(t,e){const r=2*de+1;if(e<r)throw new Error(`WebGPU PSNR texture-limit tiling requires maxTextureDimension2D >= ${r}, got ${e}`);const o=de,i=[];for(let s=0;s<t;){const n=Math.min(o,s),u=e-n,c=t-s,l=c<=u?c:Math.max(1,u-o),S=Math.min(o,t-(s+l));i.push({origin:s-n,size:n+l+S,evalOffset:n,evalSize:l}),s+=l}return i}function bt(t,e,r){const o=[],i=_(r,"tile size"),s=pe(e,i),n=pe(t,i);for(const u of s)for(const c of n)o.push({originX:c.origin,originY:u.origin,width:c.size,height:u.size,evalOffsetX:c.evalOffset,evalOffsetY:u.evalOffset,evalWidth:c.evalSize,evalHeight:u.evalSize});return o}function _(t,e){if(!Number.isInteger(t)||t<=0)throw new Error(`Invalid WebGPU splat PSNR ${e}: expected a positive integer`);return t}export{kt as createWebGpuSplatPsnrSession};
