import{b1 as b,b2 as B,av as Te,bn as Pe,bo as ve,bp as Ee,bq as Re}from"./index-BIOIqWd1.js";import{loadGaussianCloudFromFile as ye}from"./gaussianCloudLoader-eAUwmIWV.js";import{P as Ie,a as Ge}from"./SplatPsnrEvaluator-CP_xB5Or.js";import{c as _e}from"./gaussianRenderer-oimG2jaC.js";import{G as Me}from"./gaussianSceneResourceManager-uj5lB9SB.js";import{n as L,g as z,r as ue}from"./webGpuSplatTelemetry-BN4fPN_t.js";import{g as X}from"./splatRenderBackground-DpZAMul8.js";import"./three-vendor-C80DZT98.js";import"./react-vendor-Cgg2GOmP.js";import"./ui-vendor-BypQVQjQ.js";import"./pako.esm-awwjIm7w.js";import"./visibleSplatRuntimeRegistry-CKXjc4Rw.js";const Ne=8,Ue=64,Ce=1,Be=2,Q=4,Ae=8,We=16,W=8,ee=new WeakMap;function ke({device:r,source:e,sourceOrigin:i={x:0,y:0},sourceWidth:t=e.width-i.x,sourceHeight:a=e.height-i.y,targetWidth:s,targetHeight:c}){const o=G(e.width,"bitmap width"),d=G(e.height,"bitmap height"),u=re(i.x,"source origin x"),m=re(i.y,"source origin y"),l=G(t,"source width"),n=G(a,"source height"),h=G(s,"target width"),g=G(c,"target height");if(u+l>o||m+n>d)throw new Error(`Invalid WebGPU PSNR ground-truth texture source region: ${u},${m} ${l}x${n} exceeds bitmap ${o}x${d}`);const p=r.createTexture({size:{width:l,height:n},format:"rgba8unorm",usage:Be|Q|We}),S=b("textures");try{r.queue.copyExternalImageToTexture({source:e,origin:{x:u,y:m}},{texture:p,colorSpace:"srgb",premultipliedAlpha:!1},{width:l,height:n})}catch(x){throw p.destroy(),S(),x}if(l===h&&n===g){let x=!1;return{texture:p,width:h,height:g,dispose:()=>{x||(x=!0,p.destroy(),S())}}}const f=r.createTexture({size:{width:h,height:g},format:"rgba8unorm",usage:Ce|Q|Ae}),P=b("textures");try{$e({device:r,sourceTexture:p,targetTexture:f,sourceWidth:l,sourceHeight:n,targetWidth:h,targetHeight:g})}catch(x){throw f.destroy(),p.destroy(),P(),S(),x}let w=!1;return{texture:f,width:h,height:g,dispose:()=>{w||(w=!0,f.destroy(),p.destroy(),P(),S())}}}function $e({device:r,sourceTexture:e,targetTexture:i,sourceWidth:t,sourceHeight:a,targetWidth:s,targetHeight:c}){const o=Oe(r),d=new Uint32Array([t,a,s,c]),u=De(r,d);try{const m=r.createBindGroup({layout:o.pipeline.getBindGroupLayout(0),entries:[{binding:0,resource:e.createView()},{binding:1,resource:o.sampler},{binding:2,resource:i.createView()},{binding:3,resource:{buffer:u.buffer}}]}),l=r.createCommandEncoder(),n=l.beginComputePass();n.setPipeline(o.pipeline),n.setBindGroup(0,m),n.dispatchWorkgroups(Math.ceil(s/W),Math.ceil(c/W)),n.end(),r.queue.submit([l.finish()])}finally{u.buffer.destroy(),u.releaseCounter()}}function Oe(r){const e=ee.get(r);if(e)return e;const i=r.createShaderModule({code:Fe()}),t={pipeline:r.createComputePipeline({layout:"auto",compute:{module:i,entryPoint:"main"}}),sampler:r.createSampler({magFilter:"linear",minFilter:"linear",addressModeU:"clamp-to-edge",addressModeV:"clamp-to-edge"})};return ee.set(r,t),t}function De(r,e){const i=r.createBuffer({size:Math.max(16,e.byteLength),usage:Ue|Ne}),t=b("buffers");try{const a=new Uint8Array(e.byteLength);return a.set(new Uint8Array(e.buffer,e.byteOffset,e.byteLength)),r.queue.writeBuffer(i,0,a),{buffer:i,releaseCounter:t}}catch(a){throw i.destroy(),t(),a}}function Fe(){return`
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

@compute @workgroup_size(${W}, ${W})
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
`}function G(r,e){if(!Number.isInteger(r)||r<=0)throw new Error(`Invalid WebGPU PSNR ground-truth texture ${e}: expected a positive integer`);return r}function re(r,e){if(!Number.isInteger(r)||r<0)throw new Error(`Invalid WebGPU PSNR ground-truth texture ${e}: expected a non-negative integer`);return r}const N=8,_=N*N,qe=1,te=4,ie=8,Le=64,ae=128,ze=1,Xe=4294967296,ce=5e5,He=8,R=He*Uint32Array.BYTES_PER_ELEMENT,Ye=65535,ne=new WeakMap;async function Ve({device:r,renderedTexture:e,groundTruthTexture:i,maskTexture:t,width:a,height:s,renderedOrigin:c,groundTruthOrigin:o,maskOrigin:d}){return le(await de({device:r,renderedTexture:e,groundTruthTexture:i,maskTexture:t,width:a,height:s,renderedOrigin:c,groundTruthOrigin:o,maskOrigin:d}))}async function de({device:r,renderedTexture:e,groundTruthTexture:i,maskTexture:t,width:a,height:s,renderedOrigin:c={x:0,y:0},groundTruthOrigin:o={x:0,y:0},maskOrigin:d=o}){const u=oe(a,"width"),m=oe(s,"height"),l=u*m;if(!Number.isSafeInteger(l))throw new Error("Invalid WebGPU PSNR texture size: pixel count exceeds safe integer range");const n=Math.ceil(u/N),h=Math.ceil(m/N),g=n*h,p=se(r,n,h),S=g*R;if(S>r.limits?.maxStorageBufferBindingSize||S>r.limits?.maxBufferSize)throw new Error("Invalid WebGPU PSNR dispatch: partials exceed the device storage buffer limit");q(e,c,u,m,"renderedOrigin"),q(i,o,u,m,"groundTruthOrigin"),q(t,d,u,m,"maskOrigin");const f=Qe(r),P=L();let w=null,x=null,T=null,U=null,H=B,Y=B,V=B,J=B;try{w=r.createBuffer({size:S,usage:ae|te}),H=b("buffers"),T=r.createBuffer({size:R,usage:qe|ie}),V=b("buffers");const K=new Uint32Array([u,m,c.x,c.y,o.x,o.y,d.x,d.y,t?1:0,p.x,g,n]);U=r.createBuffer({size:K.byteLength,usage:Le|ie}),J=b("buffers"),r.queue.writeBuffer(U,0,K);const Z=i.createView(),he=r.createBindGroup({layout:f.compare.getBindGroupLayout(0),entries:[{binding:0,resource:e.createView()},{binding:1,resource:Z},{binding:2,resource:t?.createView()??Z},{binding:3,resource:{buffer:w}},{binding:4,resource:{buffer:U}}]}),k=r.createCommandEncoder(),E=k.beginComputePass();E.setPipeline(f.compare),E.setBindGroup(0,he),E.dispatchWorkgroups(p.x,p.y);let C=w,I=g;if(I>1){x=r.createBuffer({size:Math.ceil(I/_)*R,usage:ae|te}),Y=b("buffers");let $=x;const xe=f.reduce.getBindGroupLayout(0);for(E.setPipeline(f.reduce);I>1;){const O=Math.ceil(I/_),j=se(r,O),we=r.createBindGroup({layout:xe,entries:[{binding:0,resource:{buffer:C,size:I*R}},{binding:1,resource:{buffer:$,size:O*R}}]});E.setBindGroup(0,we),E.dispatchWorkgroups(j.x,j.y),I=O;const be=$;$=C,C=be}}E.end(),k.copyBufferToBuffer(C,0,T,0,R),r.queue.submit([k.finish()]);const ge=L();await T.mapAsync(ze);const fe=z(ge),v=new Uint32Array(T.getMappedRange()),Se={sumSquaredError:A(v[0],v[1],"squared error"),validPixelCount:A(v[2],v[3],"valid pixel count"),ssimScaledSum:A(v[4],v[5],"SSIM scaled sum"),ssimWindowCount:A(v[6],v[7],"SSIM window count")};return T.unmap(),ue({name:"psnr-reduction",durationMs:z(P),readbackBytes:R,readbackDurationMs:fe,details:{width:u,height:m,pixelCount:l,masked:!!t,compareWorkgroups:g,compareDispatchX:p.x,compareDispatchY:p.y}}),Se}finally{w?.destroy(),H(),x?.destroy(),Y(),T?.destroy(),V(),U?.destroy(),J()}}function le({sumSquaredError:r,validPixelCount:e,ssimScaledSum:i,ssimWindowCount:t}){const a=M(r,"sumSquaredError"),s=M(e,"validPixelCount"),c=Ze({ssimScaledSum:i,ssimWindowCount:t});if(s===0)return D(F({sumSquaredError:a,psnr:NaN,mse:NaN,validPixelCount:0},{ssimScaledSum:i,ssimWindowCount:t}),c);const o=a/(s*3);return D(o===0?F({sumSquaredError:a,psnr:1/0,mse:o,validPixelCount:s},{ssimScaledSum:i,ssimWindowCount:t}):F({sumSquaredError:a,psnr:10*Math.log10(65025/o),mse:o,validPixelCount:s},{ssimScaledSum:i,ssimWindowCount:t}),c)}function Je(r){let e=0,i=0,t=0,a=0,s=!0,c=!1;for(const d of r){if(c=!0,e+=M(d.sumSquaredError,"sumSquaredError"),i+=M(d.validPixelCount,"validPixelCount"),Ke(d)?(t+=M(d.ssimScaledSum,"ssimScaledSum"),a+=M(d.ssimWindowCount,"ssimWindowCount")):s=!1,!Number.isSafeInteger(e))throw new Error("Invalid WebGPU PSNR sumSquaredError: accumulated value exceeds JavaScript safe integer range");if(!Number.isSafeInteger(i))throw new Error("Invalid WebGPU PSNR validPixelCount: accumulated value exceeds JavaScript safe integer range");if(!Number.isSafeInteger(t))throw new Error("Invalid WebGPU PSNR ssimScaledSum: accumulated value exceeds JavaScript safe integer range");if(!Number.isSafeInteger(a))throw new Error("Invalid WebGPU PSNR ssimWindowCount: accumulated value exceeds JavaScript safe integer range")}const o={sumSquaredError:e,validPixelCount:i};return c&&s&&(o.ssimScaledSum=t,o.ssimWindowCount=a),o}function Ke(r){return r.ssimScaledSum!==void 0&&r.ssimWindowCount!==void 0}function Ze({ssimScaledSum:r,ssimWindowCount:e}){if(!(r===void 0||e===void 0||e<=0))return Math.max(-1,Math.min(1,r/(e*ce)-1))}function D(r,e){return e===void 0?r:{...r,ssim:e}}function F(r,e){return e.ssimScaledSum===void 0||e.ssimWindowCount===void 0?r:{...r,ssimScaledSum:e.ssimScaledSum,ssimWindowCount:e.ssimWindowCount}}function se(r,e,i=1){const t=je(r);if(e<=t&&i<=t)return{x:e,y:i};const a=e*i,s=Math.ceil(a/t);if(s>t)throw new Error(`Invalid WebGPU PSNR dispatch: ${a} workgroups exceeds ${t}x${t} grid`);return{x:Math.ceil(a/s),y:s}}function je(r){const e=r.limits?.maxComputeWorkgroupsPerDimension;return typeof e=="number"&&Number.isInteger(e)&&e>0?e:Ye}function Qe(r){const e=ne.get(r);if(e)return e;const i=r.createShaderModule({code:er()}),t=r.createShaderModule({code:rr()}),a={compare:r.createComputePipeline({layout:"auto",compute:{module:i,entryPoint:"main"}}),reduce:r.createComputePipeline({layout:"auto",compute:{module:t,entryPoint:"main"}})};return ne.set(r,a),a}const pe=`
struct MetricPartial {
  sumSquaredError: vec2<u32>,
  validPixelCount: vec2<u32>,
  ssimScaledSum: vec2<u32>,
  ssimWindowCount: vec2<u32>,
}
`;function er(){return`
${pe}

struct CompareParams {
  size: vec2<i32>,
  renderedOrigin: vec2<i32>,
  groundTruthOrigin: vec2<i32>,
  maskOrigin: vec2<i32>,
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

const TILE = ${N}u;
const LANES = TILE * TILE;
const RADIUS = 5u;
const APRON = TILE + 2u * RADIUS;
const ROWS = TILE * APRON;
const GAUSSIAN = array<f32, 11>(
  0.00102838008448, 0.00759875813524, 0.0360007721284, 0.109360689510, 0.213005537711,
  0.266011724862,
  0.213005537711, 0.109360689510, 0.0360007721284, 0.00759875813524, 0.00102838008448
);

// Keep adjacent lanes' rows contiguous. The four w components hold weight and RGB cross moments.
struct HorizontalMoments {
  rendered: array<vec4<f32>, ROWS>,
  groundTruth: array<vec4<f32>, ROWS>,
  renderedSquared: array<vec4<f32>, ROWS>,
  groundTruthSquared: array<vec4<f32>, ROWS>,
}

// 324 packed pairs + 144 rows of 16 floats + 64 padded triples = 12,832 bytes.
var<workgroup> samples: array<vec2<u32>, APRON * APRON>;
var<workgroup> rows: HorizontalMoments;
var<workgroup> partialSums: array<vec3<u32>, LANES>;

fn packRgb(value: vec3<f32>) -> u32 {
  let bytes = vec3<u32>(round(clamp(value, vec3<f32>(0.0), vec3<f32>(1.0)) * 255.0));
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

fn filterRow(row: u32, renderedBase: vec3<f32>, truthBase: vec3<f32>) {
  let first = (row / TILE) * APRON + row % TILE;
  var weightSum = 0.0;
  var renderedSum = vec3<f32>(0.0);
  var truthSum = vec3<f32>(0.0);
  var renderedSquared = vec3<f32>(0.0);
  var truthSquared = vec3<f32>(0.0);
  var product = vec3<f32>(0.0);
  for (var tap = 0u; tap < 11u; tap++) {
    let pair = samples[first + tap];
    let weight = select(0.0, GAUSSIAN[tap], pair.y != 0u);
    let r = rgbBytes(pair.x) - renderedBase;
    let t = rgbBytes(pair.y) - truthBase;
    let rw = r * weight;
    let tw = t * weight;
    weightSum += weight;
    renderedSum += rw;
    truthSum += tw;
    renderedSquared += r * rw;
    truthSquared += t * tw;
    product += r * tw;
  }
  rows.rendered[row] = vec4<f32>(renderedSum, weightSum);
  rows.groundTruth[row] = vec4<f32>(truthSum, product.r);
  rows.renderedSquared[row] = vec4<f32>(renderedSquared, product.g);
  rows.groundTruthSquared[row] = vec4<f32>(truthSquared, product.b);
}

fn windowSsim(first: u32, renderedBase: vec3<f32>, truthBase: vec3<f32>) -> f32 {
  var r = vec4<f32>(0.0);
  var t = vec4<f32>(0.0);
  var rr = vec4<f32>(0.0);
  var tt = vec4<f32>(0.0);
  for (var tap = 0u; tap < 11u; tap++) {
    let row = first + tap * TILE;
    let weight = GAUSSIAN[tap];
    r += rows.rendered[row] * weight;
    t += rows.groundTruth[row] * weight;
    rr += rows.renderedSquared[row] * weight;
    tt += rows.groundTruthSquared[row] * weight;
  }

  // Normalize only after both axes. A valid center always contributes positive weight.
  let invWeight = 1.0 / r.w;
  let dr = r.xyz * invWeight;
  let dt = t.xyz * invWeight;
  let renderedVariance = max(vec3<f32>(0.0), rr.xyz * invWeight - dr * dr);
  let truthVariance = max(vec3<f32>(0.0), tt.xyz * invWeight - dt * dt);
  let covariance = vec3<f32>(t.w, rr.w, tt.w) * invWeight - dr * dt;
  let renderedMean = dr + renderedBase;
  let truthMean = dt + truthBase;
  let c1 = vec3<f32>(6.5025);
  let c2 = vec3<f32>(58.5225);
  let numerator = (2.0 * renderedMean * truthMean + c1) * (2.0 * covariance + c2);
  let denominator = (renderedMean * renderedMean + truthMean * truthMean + c1)
    * (renderedVariance + truthVariance + c2);
  let ssim = numerator / denominator;
  return clamp((ssim.x + ssim.y + ssim.z) / 3.0, -1.0, 1.0);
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
  let origin = tile * TILE;
  for (var i = lane; i < APRON * APRON; i += LANES) {
    let offset = vec2<u32>(i % APRON, i / APRON);
    samples[i] = loadPair(vec2<i32>(origin + offset) - vec2<i32>(i32(RADIUS)));
  }
  workgroupBarrier();

  // Use one shift per column across both axes to avoid cancellation in bright, flat windows.
  let column = lane % TILE + RADIUS;
  let baseY = min(TILE / 2u, u32(params.size.y) - origin.y - 1u);
  let anchor = samples[(baseY + RADIUS) * APRON + column];
  let base = select(vec2<u32>(0x00808080u), anchor, anchor.y != 0u);
  let renderedBase = rgbBytes(base.x);
  let truthBase = rgbBytes(base.y);
  for (var row = lane; row < ROWS; row += LANES) {
    filterRow(row, renderedBase, truthBase);
  }
  workgroupBarrier();

  let center = samples[(lane / TILE + RADIUS) * APRON + column];
  var partial = vec3<u32>(0u);
  if (center.y != 0u) {
    let diff = rgbBytes(center.x) - rgbBytes(center.y);
    let ssim = windowSsim(lane, renderedBase, truthBase);
    let shifted = u32(round((ssim + 1.0) * ${ce}.0));
    partial = vec3<u32>(u32(dot(diff, diff)), 1u, shifted);
  }

  // 64 RGB errors and 64 shifted scores each fit in u32; widen at the tile boundary.
  partialSums[lane] = partial;
  for (var stride = LANES / 2u; stride > 0u; stride /= 2u) {
    workgroupBarrier();
    if (lane < stride) {
      partialSums[lane] += partialSums[lane + stride];
    }
  }
  if (lane == 0u) {
    let sums = partialSums[0];
    let count = vec2<u32>(sums.y, 0u);
    partials[groupIndex] = MetricPartial(vec2<u32>(sums.x, 0u), count, vec2<u32>(sums.z, 0u), count);
  }
}
`}function rr(){return`
${pe}

@group(0) @binding(0) var<storage, read> inputPartials: array<MetricPartial>;
@group(0) @binding(1) var<storage, read_write> outputPartials: array<MetricPartial>;

var<workgroup> partialSums: array<MetricPartial, ${_}>;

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

@compute @workgroup_size(${_})
fn main(
  @builtin(local_invocation_index) lane: u32,
  @builtin(workgroup_id) groupId: vec3<u32>,
  @builtin(num_workgroups) grid: vec3<u32>
) {
  let groupIndex = groupId.y * grid.x + groupId.x;
  let index = groupIndex * ${_}u + lane;
  var partial: MetricPartial;
  if (index < arrayLength(&inputPartials)) {
    partial = inputPartials[index];
  }

  partialSums[lane] = partial;
  for (var stride = ${_/2}u; stride > 0u; stride /= 2u) {
    workgroupBarrier();
    if (lane < stride) {
      partialSums[lane] = addPartial(partialSums[lane], partialSums[lane + stride]);
    }
  }
  if (lane == 0u && groupIndex < arrayLength(&outputPartials)) {
    outputPartials[groupIndex] = partialSums[0];
  }
}
`}function A(r,e,i){const t=e*Xe+r;if(!Number.isSafeInteger(t))throw new Error(`Invalid WebGPU PSNR ${i}: reduced value exceeds JavaScript safe integer range`);return t}function M(r,e){if(!Number.isSafeInteger(r)||r<0)throw new Error(`Invalid WebGPU PSNR ${e}: expected a non-negative safe integer`);return r}function oe(r,e){if(!Number.isInteger(r)||r<=0)throw new Error(`Invalid WebGPU PSNR texture ${e}: expected a positive integer`);return r}function q(r,e,i,t,a){if(!Number.isInteger(e.x)||e.x<0||r&&e.x+i>r.width)throw new Error(`Invalid WebGPU PSNR texture ${a}.x: expected an in-bounds integer offset`);if(!Number.isInteger(e.y)||e.y<0||r&&e.y+t>r.height)throw new Error(`Invalid WebGPU PSNR texture ${a}.y: expected an in-bounds integer offset`)}const tr=1,ir=4,ar=16,me="rgba8unorm",nr=tr|ir|ar,sr={colorSpaceConversion:"none",premultiplyAlpha:"none"},or=(r,e)=>globalThis.createImageBitmap(r,e);async function Ur(r){const{splatFile:e,deps:i={}}=r;if(Te(e))throw new Error(Pe);let t,a;try{if("borrowedScene"in r)a=r.borrowedScene;else{const{device:d,sharedScene:u}=r,m=i.loadGaussianCloudFromFile??ye,l=r.loadedCloud??await m(e),n={sceneId:u?.sceneId??dr(e,l),cloud:l.cloud,labelPrefix:`psnr ${e.name}`};u?a=u.resourceManager.acquire(d,n):(t=i.createSceneResourceManager?.()??new Me,a=t.acquire(d,n))}const{device:s}=a,o=(i.createRenderSession??_e)({device:s,scene:a,format:me,width:1,height:1,backgroundColor:X(),sortAlgorithm:"radix"});return new ur({device:s,renderSession:o,ownedManager:t,deps:i})}catch(s){throw a?.release(),t?.dispose(),s}}class ur{device;renderSession;ownedManager;createBitmap;createGroundTruthTexture;computePsnrFromTextures;computePsnrTextureReductionFromTextures;createMetricFrame;activeResourceScopes=new Set;releasePsnrSessionCounter=b("psnrSessions");renderQueue=Promise.resolve();disposed=!1;constructor({device:e,renderSession:i,ownedManager:t,deps:a}){this.device=e,this.renderSession=i,this.ownedManager=t,this.createBitmap=a.createBitmap??or,this.createGroundTruthTexture=a.createGroundTruthTexture??ke,this.computePsnrFromTextures=a.computePsnrFromTextures??Ve,this.computePsnrTextureReductionFromTextures=a.computePsnrTextureReductionFromTextures??de,this.createMetricFrame=a.createMetricFrame??ve}async computeImageMetric(e){return(await this.submitImageMetric(e)).result}async submitImageMetric({imageFile:e,maskFile:i,image:t,camera:a,width:s,height:c,transform:o,modelTransform:d}){this.assertNotDisposed();const u=y(s,"width"),m=y(c,"height");lr(a),pr({camera:a,width:u,height:m,imageName:t.name});const l=this.createResourceScope(),n=b("activePsnrImageJobs"),h=()=>{l.releaseAll(),this.activeResourceScopes.delete(l),n()},g=L();try{const p=l.decodeBitmap(this.createBitmap,e,"image");let S,f=null;i?[S,f]=await Promise.all([p,l.decodeBitmap(this.createBitmap,i,"mask")]):S=await p,this.assertNotDisposed();const P=y(S.width,"source width"),w=y(S.height,"source height");mr({camera:a,sourceWidth:P,sourceHeight:w,imageName:t.name}),f&&hr({camera:a,sourceWidth:y(f.width,"mask source width"),sourceHeight:y(f.height,"mask source height"),imageName:t.name});const x=fr(this.device);if(Sr(x,u,m,P,w))return this.submitSingleImageMetric({resources:l,bitmap:S,maskBitmap:f,release:h,telemetryStart:g,image:t,camera:a,width:u,height:m,transform:o,modelTransform:d});xr({maxTextureDimension2D:x,sourceWidth:P,sourceHeight:w,targetWidth:u,targetHeight:m});const T=await this.computeTiledImageMetric({resources:l,bitmap:S,maskBitmap:f,image:t,camera:a,width:u,height:m,transform:o,modelTransform:d,maxTextureDimension2D:x});return this.recordImageTelemetry({telemetryStart:g,image:t,width:u,height:m,tiled:!0,result:T}),h(),{result:Promise.resolve(T),dispose:h}}catch(p){throw h(),p}}dispose(){if(!this.disposed){this.disposed=!0;for(const e of this.activeResourceScopes)e.releaseAll();this.activeResourceScopes.clear(),this.renderSession.dispose(),this.ownedManager?.dispose(),this.releasePsnrSessionCounter()}}submitSingleImageMetric({resources:e,bitmap:i,maskBitmap:t,release:a,telemetryStart:s,image:c,camera:o,width:d,height:u,transform:m,modelTransform:l}){const n=this.createGroundTruthTexture({device:this.device,source:i,targetWidth:d,targetHeight:u});e.trackGroundTruthTexture(n);const h=t?this.createGroundTruthTexture({device:this.device,source:t,targetWidth:d,targetHeight:u}):null;h&&e.trackGroundTruthTexture(h);const g=this.createRenderedTexture(d,u,c.name);e.trackRenderedTexture(g);const p=this.createMetricFrame({image:c,camera:o,width:d,height:u,transform:m,modelTransform:l});return{result:this.renderMetricFrameToTexture({resources:e,frame:p,target:g.texture,backgroundColor:X()}).then(async()=>{this.assertNotDisposed(e);const f=await this.computePsnrFromTextures({device:this.device,renderedTexture:g.texture,groundTruthTexture:n.texture,...h?{maskTexture:h.texture}:{},width:d,height:u});return this.assertNotDisposed(e),this.recordImageTelemetry({telemetryStart:s,image:c,width:d,height:u,tiled:!1,result:f}),f}).finally(a),dispose:a}}async computeTiledImageMetric({resources:e,bitmap:i,maskBitmap:t,image:a,camera:s,width:c,height:o,transform:d,modelTransform:u,maxTextureDimension2D:m}){const l=[];for(const n of wr(c,o,m)){this.assertNotDisposed();let h=null,g=null,p=null;try{g=this.createGroundTruthTexture({device:this.device,source:i,sourceOrigin:{x:n.originX,y:n.originY},sourceWidth:n.width,sourceHeight:n.height,targetWidth:n.width,targetHeight:n.height}),e.trackGroundTruthTexture(g),t&&(p=this.createGroundTruthTexture({device:this.device,source:t,sourceOrigin:{x:n.originX,y:n.originY},sourceWidth:n.width,sourceHeight:n.height,targetWidth:n.width,targetHeight:n.height}),e.trackGroundTruthTexture(p)),h=this.createRenderedTexture(n.width,n.height,a.name,n),e.trackRenderedTexture(h);const S=this.createMetricFrame({image:a,camera:s,width:n.width,height:n.height,transform:d,modelTransform:u,tile:{fullWidth:c,fullHeight:o,originX:n.originX,originY:n.originY}});await this.renderMetricFrameToTexture({resources:e,frame:S,target:h.texture,backgroundColor:X()}),this.assertNotDisposed(),l.push(await this.computePsnrTextureReductionFromTextures({device:this.device,renderedTexture:h.texture,groundTruthTexture:g.texture,...p?{maskTexture:p.texture}:{},width:n.width,height:n.height})),this.assertNotDisposed()}finally{h&&e.destroyRenderedTexture(h),g&&e.disposeGroundTruthTexture(g),p&&e.disposeGroundTruthTexture(p)}}return le(Je(l))}renderMetricFrameToTexture({resources:e,frame:i,target:t,backgroundColor:a}){return this.enqueueRender(()=>(this.assertNotDisposed(e),this.renderSession.setCamera(i),this.renderSession.setBackgroundColor(a),this.renderSession.renderToTexture(t,{completion:"submitted"})))}enqueueRender(e){const i=this.renderQueue.then(e,e);return this.renderQueue=i.then(()=>{},()=>{}),i}createResourceScope(){const e=new cr;return this.activeResourceScopes.add(e),e}recordImageTelemetry({telemetryStart:e,image:i,width:t,height:a,tiled:s,result:c}){const o=z(e);ue({name:"psnr-image",durationMs:o,imagesPerSecond:o>0?1e3/o:0,details:{imageName:i.name,width:t,height:a,tiled:s,validPixelCount:c.validPixelCount}})}createRenderedTexture(e,i,t,a){return{texture:this.device.createTexture({label:a?`webgpu splat psnr rendered ${t} tile ${a.originX},${a.originY}`:`webgpu splat psnr rendered ${t}`,size:{width:e,height:i},format:me,usage:nr}),releaseCounter:b("textures")}}assertNotDisposed(e){if(this.disposed)throw new Error("WebGPU splat PSNR session has been disposed");if(e&&!this.activeResourceScopes.has(e))throw new Error("WebGPU splat PSNR image metric has been disposed")}}class cr{bitmap=null;maskBitmap=null;renderedTextures=new Set;groundTruthTextures=new Set;released=!1;async decodeBitmap(e,i,t){const a=await e(i,sr);return this.released?a.close():t==="image"?this.bitmap=a:this.maskBitmap=a,a}trackRenderedTexture(e){if(this.released){e.texture.destroy(),e.releaseCounter();return}this.renderedTextures.add(e)}destroyRenderedTexture(e){this.renderedTextures.delete(e)&&(e.texture.destroy(),e.releaseCounter())}trackGroundTruthTexture(e){if(this.released){e.dispose();return}this.groundTruthTextures.add(e)}disposeGroundTruthTexture(e){this.groundTruthTextures.delete(e)&&e.dispose()}releaseAll(){if(!this.released){this.released=!0,this.bitmap?.close(),this.bitmap=null,this.maskBitmap?.close(),this.maskBitmap=null;for(const e of this.renderedTextures)e.texture.destroy(),e.releaseCounter();this.renderedTextures.clear();for(const e of this.groundTruthTextures)e.dispose();this.groundTruthTextures.clear()}}}function dr(r,e){return["psnr",e.format,r.name,r.size,r.lastModified,e.byteLength].join(":")}function lr(r){if(!Ee(r.modelId))throw new Error(`WebGPU PSNR currently requires an undistorted pinhole ground-truth image for camera model ${gr(r.modelId)}`)}function pr({camera:r,width:e,height:i,imageName:t}){if(!(e===r.width&&i===r.height))throw new Error(`WebGPU PSNR requires full-resolution metric rendering for ${t}: requested ${e}x${i}, camera is ${r.width}x${r.height}`)}function mr({camera:r,sourceWidth:e,sourceHeight:i,imageName:t}){if(!(e===r.width&&i===r.height))throw new Ie(`WebGPU PSNR requires an ${Ge} for ${t}: decoded ${e}x${i}, camera is ${r.width}x${r.height}. Load the image set that belongs to the sparse model.`)}function hr({camera:r,sourceWidth:e,sourceHeight:i,imageName:t}){if(!(e===r.width&&i===r.height))throw new Error(`WebGPU PSNR requires a mask matching the PINHOLE camera for ${t}: decoded ${e}x${i}, camera is ${r.width}x${r.height}.`)}function gr(r){for(const[e,i]of Object.entries(Re))if(i===r)return e;return String(r)}function fr(r){const e=r.limits?.maxTextureDimension2D;return typeof e=="number"&&Number.isInteger(e)&&e>0?e:Number.MAX_SAFE_INTEGER}function Sr(r,e,i,t,a){return e<=r&&i<=r&&t<=r&&a<=r}function xr({maxTextureDimension2D:r,sourceWidth:e,sourceHeight:i,targetWidth:t,targetHeight:a}){if(e!==t||i!==a)throw new Error(`WebGPU PSNR texture-limit tiling currently requires decoded source size ${e}x${i} to match target size ${t}x${a}`);if(!Number.isInteger(r)||r<=0)throw new Error("WebGPU PSNR texture-limit tiling requires a positive maxTextureDimension2D")}function wr(r,e,i){const t=[],a=y(i,"tile size");for(let s=0;s<e;s+=a)for(let c=0;c<r;c+=a)t.push({originX:c,originY:s,width:Math.min(a,r-c),height:Math.min(a,e-s)});return t}function y(r,e){if(!Number.isInteger(r)||r<=0)throw new Error(`Invalid WebGPU splat PSNR ${e}: expected a positive integer`);return r}export{Ur as createWebGpuSplatPsnrSession};
