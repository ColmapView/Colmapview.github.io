import{loadGaussianCloudFromFile as be}from"./gaussianCloudLoader-lTHsZ8cd.js";import{b5 as R,cC as Ee,b3 as re,cD as ie,b6 as $,cE as ye,b4 as se,cF as Ie,cG as pe,cH as _e,cI as he,cJ as me,cK as Ue,cL as Ge,cM as Ne,aN as Ce,cN as Ae,cO as Me,cP as Be}from"./index-BrUHv-E2.js";import{c as We}from"./gaussianRenderer-DexPf4Wi.js";import{G as ke}from"./gaussianSceneResourceManager-D0gjQ8mf.js";import{n as z,g as J,r as fe}from"./webGpuSplatTelemetry-BN4fPN_t.js";import{P as Oe,a as De}from"./SplatPsnrEvaluator-DHsVGU8_.js";import{g as F}from"./splatRenderBackground-DpZAMul8.js";import"./ply-streaming-DwYvIRjQ.js";import"./three-vendor-C_6UTIsw.js";import"./react-vendor-Cgg2GOmP.js";import"./ui-vendor-BM1vJdZT.js";import"./webGpuCloudFallback-Dhq9-bmx.js";const Fe=8,$e=64,Le=1,ze=2,oe=4,qe=8,Xe=16,q=8,ae=new WeakMap;function He({device:t,source:e,sourceOrigin:r={x:0,y:0},sourceWidth:s=e.width-r.x,sourceHeight:i=e.height-r.y,targetWidth:o,targetHeight:a}){const n=M(e.width,"bitmap width"),u=M(e.height,"bitmap height"),c=ne(r.x,"source origin x"),x=ne(r.y,"source origin y"),d=M(s,"source width"),p=M(i,"source height"),h=M(o,"target width"),g=M(a,"target height");if(c+d>n||x+p>u)throw new Error(`Invalid WebGPU PSNR ground-truth texture source region: ${c},${x} ${d}x${p} exceeds bitmap ${n}x${u}`);const m=t.createTexture({size:{width:d,height:p},format:"rgba8unorm",usage:ze|oe|Xe}),l=R("textures");try{t.queue.copyExternalImageToTexture({source:e,origin:{x:c,y:x}},{texture:m,colorSpace:"srgb",premultipliedAlpha:!1},{width:d,height:p})}catch(T){throw m.destroy(),l(),T}if(d===h&&p===g){let T=!1;return{texture:m,width:h,height:g,dispose:()=>{T||(T=!0,m.destroy(),l())}}}const f=t.createTexture({size:{width:h,height:g},format:"rgba8unorm",usage:Le|oe|qe}),S=R("textures");try{Ye({device:t,sourceTexture:m,targetTexture:f,sourceWidth:d,sourceHeight:p,targetWidth:h,targetHeight:g})}catch(T){throw f.destroy(),m.destroy(),S(),l(),T}m.destroy(),l();let w=!1;return{texture:f,width:h,height:g,dispose:()=>{w||(w=!0,f.destroy(),S())}}}function Ye({device:t,sourceTexture:e,targetTexture:r,sourceWidth:s,sourceHeight:i,targetWidth:o,targetHeight:a}){const n=Ve(t),u=new Uint32Array([s,i,o,a]),c=Je(t,u);try{const x=t.createBindGroup({layout:n.pipeline.getBindGroupLayout(0),entries:[{binding:0,resource:e.createView()},{binding:1,resource:n.sampler},{binding:2,resource:r.createView()},{binding:3,resource:{buffer:c.buffer}}]}),d=t.createCommandEncoder(),p=d.beginComputePass();p.setPipeline(n.pipeline),p.setBindGroup(0,x),p.dispatchWorkgroups(Math.ceil(o/q),Math.ceil(a/q)),p.end(),t.queue.submit([d.finish()])}finally{c.buffer.destroy(),c.releaseCounter()}}function Ve(t){const e=ae.get(t);if(e)return e;const r=t.createShaderModule({code:Ke()}),s={pipeline:t.createComputePipeline({layout:"auto",compute:{module:r,entryPoint:"main"}}),sampler:t.createSampler({magFilter:"linear",minFilter:"linear",addressModeU:"clamp-to-edge",addressModeV:"clamp-to-edge"})};return ae.set(t,s),s}function Je(t,e){const r=t.createBuffer({size:Math.max(16,e.byteLength),usage:$e|Fe}),s=R("buffers");try{return t.queue.writeBuffer(r,0,e),{buffer:r,releaseCounter:s}}catch(i){throw r.destroy(),s(),i}}function Ke(){return`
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

@compute @workgroup_size(${q}, ${q})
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
`}function M(t,e){if(!Number.isInteger(t)||t<=0)throw new Error(`Invalid WebGPU PSNR ground-truth texture ${e}: expected a positive integer`);return t}function ne(t,e){if(!Number.isInteger(t)||t<0)throw new Error(`Invalid WebGPU PSNR ground-truth texture ${e}: expected a non-negative integer`);return t}const C=16,B=C*C,Ze=16,Qe=4294967296,ge=5e5,je=8,_=je*Uint32Array.BYTES_PER_ELEMENT,et=65535,ue=new WeakMap;function K(t,e,r){const s=b(e,"width"),i=b(r,"height"),o=s*i;if(!Number.isSafeInteger(o))throw new Error("Invalid WebGPU PSNR texture size: pixel count exceeds safe integer range");const a=Math.ceil(s/C),n=Math.ceil(i/C),u=a*n;ee(t,a,n);const c=u*_;if(c>t.limits?.maxStorageBufferBindingSize||c>t.limits?.maxBufferSize)throw new Error("Invalid WebGPU PSNR dispatch: partials exceed the device storage buffer limit");let x=null,d=null,p=null,h=null,g=$,m=$,l=$,f=$;try{x=t.createBuffer({size:c,usage:re|ie}),g=R("buffers"),u>1&&(d=t.createBuffer({size:Math.ceil(u/B)*_,usage:re|ie}),m=R("buffers")),p=t.createBuffer({size:_,usage:ye|se}),l=R("buffers"),h=t.createBuffer({size:Ze*Uint32Array.BYTES_PER_ELEMENT,usage:Ie|se}),f=R("buffers")}catch(w){throw x?.destroy(),g(),d?.destroy(),m(),p?.destroy(),l(),h?.destroy(),f(),w}let S=!1;return{width:s,height:i,maxWorkgroupCount:u,partialA:x,partialB:d,readbackBuffer:p,paramsBuffer:h,dispose:()=>{S||(S=!0,x?.destroy(),g(),d?.destroy(),m(),p?.destroy(),l(),h?.destroy(),f())}}}function Z({device:t,encoder:e,resources:r,renderedTexture:s,groundTruthTexture:i,maskTexture:o,width:a,height:n,renderedOrigin:u={x:0,y:0},groundTruthOrigin:c={x:0,y:0},maskOrigin:x=c,evalOffset:d={x:0,y:0},evalSize:p}){const h=b(a,"width"),g=b(n,"height"),m=h*g;if(!Number.isSafeInteger(m))throw new Error("Invalid WebGPU PSNR texture size: pixel count exceeds safe integer range");const l=p??{width:h,height:g},f=b(l.width,"evalSize.width"),S=b(l.height,"evalSize.height");we(d,f,S,h,g),k(s,u,h,g,"renderedOrigin"),k(i,c,h,g,"groundTruthOrigin"),k(o,x,h,g,"maskOrigin");const w=Math.ceil(f/C),T=Math.ceil(S/C),P=w*T;if(P>r.maxWorkgroupCount)throw new Error("Invalid WebGPU PSNR dispatch: workgroup count exceeds pooled buffer capacity");const v=ee(t,w,T),U=at(t),G=new Uint32Array([h,g,u.x,u.y,c.x,c.y,x.x,x.y,d.x,d.y,f,S,o?1:0,v.x,P,w]);t.queue.writeBuffer(r.paramsBuffer,0,G);const O=i.createView(),A=t.createBindGroup({layout:U.compare.getBindGroupLayout(0),entries:[{binding:0,resource:s.createView()},{binding:1,resource:O},{binding:2,resource:o?.createView()??O},{binding:3,resource:{buffer:r.partialA,size:P*_}},{binding:4,resource:{buffer:r.paramsBuffer}}]}),E=e.beginComputePass();E.setPipeline(U.compare),E.setBindGroup(0,A),E.dispatchWorkgroups(v.x,v.y);let I=r.partialA,y=P;if(y>1){if(!r.partialB)throw new Error("Invalid WebGPU PSNR compute resources: missing reduction scratch buffer");let D=r.partialB;const Pe=U.reduce.getBindGroupLayout(0);for(E.setPipeline(U.reduce);y>1;){const X=Math.ceil(y/B),te=ee(t,X),ve=t.createBindGroup({layout:Pe,entries:[{binding:0,resource:{buffer:I,size:y*_}},{binding:1,resource:{buffer:D,size:X*_}}]});E.setBindGroup(0,ve),E.dispatchWorkgroups(te.x,te.y),y=X;const Re=D;D=I,I=Re}}return E.end(),e.copyBufferToBuffer(I,0,r.readbackBuffer,0,_),{width:f,height:S,pixelCount:f*S,masked:!!o,compareWorkgroupCount:P,compareDispatchX:v.x,compareDispatchY:v.y}}async function Q(t,e,r=z()){const s=z();await t.readbackBuffer.mapAsync(Ee);const i=J(s),o=new Uint32Array(t.readbackBuffer.getMappedRange()),a={sumSquaredError:L(o[0],o[1],"squared error"),validPixelCount:L(o[2],o[3],"valid pixel count"),ssimScaledSum:L(o[4],o[5],"SSIM scaled sum"),ssimWindowCount:L(o[6],o[7],"SSIM window count")};return t.readbackBuffer.unmap(),fe({name:"psnr-reduction",durationMs:J(r),readbackBytes:_,readbackDurationMs:i,details:{width:e.width,height:e.height,pixelCount:e.pixelCount,masked:e.masked,compareWorkgroups:e.compareWorkgroupCount,compareDispatchX:e.compareDispatchX,compareDispatchY:e.compareDispatchY}}),a}async function tt(t){return j(await xe(t))}async function xe({device:t,renderedTexture:e,groundTruthTexture:r,maskTexture:s,width:i,height:o,renderedOrigin:a={x:0,y:0},groundTruthOrigin:n={x:0,y:0},maskOrigin:u=n,evalOffset:c={x:0,y:0},evalSize:x}){const d=b(i,"width"),p=b(o,"height"),h=d*p;if(!Number.isSafeInteger(h))throw new Error("Invalid WebGPU PSNR texture size: pixel count exceeds safe integer range");const g=x??{width:d,height:p};we(c,b(g.width,"evalSize.width"),b(g.height,"evalSize.height"),d,p),k(e,a,d,p,"renderedOrigin"),k(r,n,d,p,"groundTruthOrigin"),k(s,u,d,p,"maskOrigin");const m=K(t,g.width,g.height),l=z();try{const f=t.createCommandEncoder(),S=Z({device:t,encoder:f,resources:m,renderedTexture:e,groundTruthTexture:r,maskTexture:s,width:d,height:p,renderedOrigin:a,groundTruthOrigin:n,maskOrigin:u,evalOffset:c,evalSize:g});return t.queue.submit([f.finish()]),await Q(m,S,l)}finally{m.dispose()}}function j({sumSquaredError:t,validPixelCount:e,ssimScaledSum:r,ssimWindowCount:s}){const i=W(t,"sumSquaredError"),o=W(e,"validPixelCount"),a=st({ssimScaledSum:r,ssimWindowCount:s});if(o===0)return H(Y({sumSquaredError:i,psnr:NaN,mse:NaN,validPixelCount:0},{ssimScaledSum:r,ssimWindowCount:s}),a);const n=i/(o*3);return H(n===0?Y({sumSquaredError:i,psnr:1/0,mse:n,validPixelCount:o},{ssimScaledSum:r,ssimWindowCount:s}):Y({sumSquaredError:i,psnr:10*Math.log10(65025/n),mse:n,validPixelCount:o},{ssimScaledSum:r,ssimWindowCount:s}),a)}function rt(t){let e=0,r=0,s=0,i=0,o=!0,a=!1;for(const u of t){if(a=!0,e+=W(u.sumSquaredError,"sumSquaredError"),r+=W(u.validPixelCount,"validPixelCount"),it(u)?(s+=W(u.ssimScaledSum,"ssimScaledSum"),i+=W(u.ssimWindowCount,"ssimWindowCount")):o=!1,!Number.isSafeInteger(e))throw new Error("Invalid WebGPU PSNR sumSquaredError: accumulated value exceeds JavaScript safe integer range");if(!Number.isSafeInteger(r))throw new Error("Invalid WebGPU PSNR validPixelCount: accumulated value exceeds JavaScript safe integer range");if(!Number.isSafeInteger(s))throw new Error("Invalid WebGPU PSNR ssimScaledSum: accumulated value exceeds JavaScript safe integer range");if(!Number.isSafeInteger(i))throw new Error("Invalid WebGPU PSNR ssimWindowCount: accumulated value exceeds JavaScript safe integer range")}const n={sumSquaredError:e,validPixelCount:r};return a&&o&&(n.ssimScaledSum=s,n.ssimWindowCount=i),n}function it(t){return t.ssimScaledSum!==void 0&&t.ssimWindowCount!==void 0}function st({ssimScaledSum:t,ssimWindowCount:e}){if(!(t===void 0||e===void 0||e<=0))return Math.max(-1,Math.min(1,t/(e*ge)-1))}function H(t,e){return e===void 0?t:{...t,ssim:e}}function Y(t,e){return e.ssimScaledSum===void 0||e.ssimWindowCount===void 0?t:{...t,ssimScaledSum:e.ssimScaledSum,ssimWindowCount:e.ssimWindowCount}}function ee(t,e,r=1){const s=ot(t);if(e<=s&&r<=s)return{x:e,y:r};const i=e*r,o=Math.ceil(i/s);if(o>s)throw new Error(`Invalid WebGPU PSNR dispatch: ${i} workgroups exceeds ${s}x${s} grid`);return{x:Math.ceil(i/o),y:o}}function ot(t){const e=t.limits?.maxComputeWorkgroupsPerDimension;return typeof e=="number"&&Number.isInteger(e)&&e>0?e:et}function at(t){const e=ue.get(t);if(e)return e;const r=t.createShaderModule({code:nt()}),s=t.createShaderModule({code:ut()}),i={compare:t.createComputePipeline({layout:"auto",compute:{module:r,entryPoint:"main"}}),reduce:t.createComputePipeline({layout:"auto",compute:{module:s,entryPoint:"main"}})};return ue.set(t,i),i}const Se=`
struct MetricPartial {
  sumSquaredError: vec2<u32>,
  validPixelCount: vec2<u32>,
  ssimScaledSum: vec2<u32>,
  ssimWindowCount: vec2<u32>,
}
`;function nt(){return`
${Se}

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
`}function ut(){return`
${Se}

@group(0) @binding(0) var<storage, read> inputPartials: array<MetricPartial>;
@group(0) @binding(1) var<storage, read_write> outputPartials: array<MetricPartial>;

var<workgroup> partialSums: array<MetricPartial, ${B}>;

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

@compute @workgroup_size(${B})
fn main(
  @builtin(local_invocation_index) lane: u32,
  @builtin(workgroup_id) groupId: vec3<u32>,
  @builtin(num_workgroups) grid: vec3<u32>
) {
  let groupIndex = groupId.y * grid.x + groupId.x;
  let index = groupIndex * ${B}u + lane;
  var partial: MetricPartial;
  if (index < arrayLength(&inputPartials)) {
    partial = inputPartials[index];
  }

  partialSums[lane] = partial;
  for (var stride = ${B/2}u; stride > 0u; stride /= 2u) {
    workgroupBarrier();
    if (lane < stride) {
      partialSums[lane] = addPartial(partialSums[lane], partialSums[lane + stride]);
    }
  }
  if (lane == 0u && groupIndex < arrayLength(&outputPartials)) {
    outputPartials[groupIndex] = partialSums[0];
  }
}
`}function L(t,e,r){const s=e*Qe+t;if(!Number.isSafeInteger(s))throw new Error(`Invalid WebGPU PSNR ${r}: reduced value exceeds JavaScript safe integer range`);return s}function W(t,e){if(!Number.isSafeInteger(t)||t<0)throw new Error(`Invalid WebGPU PSNR ${e}: expected a non-negative safe integer`);return t}function b(t,e){return pe(t,e,"WebGPU PSNR texture")}function k(t,e,r,s,i){if(!Number.isInteger(e.x)||e.x<0||t&&e.x+r>t.width)throw new Error(`Invalid WebGPU PSNR texture ${i}.x: expected an in-bounds integer offset`);if(!Number.isInteger(e.y)||e.y<0||t&&e.y+s>t.height)throw new Error(`Invalid WebGPU PSNR texture ${i}.y: expected an in-bounds integer offset`)}function we(t,e,r,s,i){if(!Number.isInteger(t.x)||t.x<0||t.x+e>s)throw new Error("Invalid WebGPU PSNR texture evalOffset.x: expected an in-bounds integer offset");if(!Number.isInteger(t.y)||t.y<0||t.y+r>i)throw new Error("Invalid WebGPU PSNR texture evalOffset.y: expected an in-bounds integer offset")}const Te="rgba16float",ct="rgba8unorm",lt=Ue|he|me,dt=_e|he|me,pt=2,V=256*1024*1024,ht={colorSpaceConversion:"none",premultiplyAlpha:"none"};function ce(t){const e=t.width*t.height;let r=e*8;return t.groundTruthTexture&&(r+=e*4),t.maskTexture&&(r+=e*4),t.computeResources&&(r+=Math.ceil(t.width/16)*Math.ceil(t.height/16)*32),r}class mt{bitmap=null;maskBitmap=null;groundTruthTextures=new Set;released=!1;async decodeBitmap(e,r,s){const i=await e(r,ht);return this.released?i.close():s==="image"?this.bitmap=i:this.maskBitmap=i,i}trackGroundTruthTexture(e){if(this.released){e.dispose();return}this.groundTruthTextures.add(e)}disposeGroundTruthTexture(e){this.groundTruthTextures.delete(e)&&e.dispose()}releaseAll(){if(!this.released){this.released=!0,this.bitmap?.close(),this.bitmap=null,this.maskBitmap?.close(),this.maskBitmap=null;for(const e of this.groundTruthTextures)e.dispose();this.groundTruthTextures.clear()}}}class ft{device;pools=new Map;useSeq=0;disposed=!1;constructor(e){this.device=e}acquire(e,r,s){const i=`${e}x${r}`;let o=this.pools.get(i);o||(o=[],this.pools.set(i,o));let a=o.find(c=>!c.inUse),n=!0;a?(a.inUse=!0,a.lastUsedAt=++this.useSeq,s&&!a.computeResources&&(a.computeResources=K(this.device,e,r),this.evictIdleSlots(V))):(a={key:i,width:e,height:r,renderedTexture:this.createRenderedTexture(e,r),groundTruthTexture:null,maskTexture:null,computeResources:s?K(this.device,e,r):null,lastUsedAt:++this.useSeq,inUse:!0,disposed:!1},o.length<pt?(o.push(a),this.evictIdleSlots(V)):n=!1);let u=!1;return{slot:a,release:()=>{u||(u=!0,!n||this.disposed?this.destroySlot(a):(a.inUse=!1,a.lastUsedAt=++this.useSeq,this.evictIdleSlots(V)))}}}uploadPooledTexture(e,r,s,i,o,a){const n=r==="gt"?"groundTruthTexture":"maskTexture";if(!e[n]){const u=this.device.createTexture({label:`webgpu splat psnr ${r} pool ${o}x${a}`,size:{width:o,height:a},format:ct,usage:dt});e[n]={texture:u,releaseCounter:R("textures")}}return this.device.queue.copyExternalImageToTexture({source:s,origin:i},{texture:e[n].texture,colorSpace:"srgb",premultipliedAlpha:!1},{width:o,height:a}),e[n].texture}trim(){for(const[e,r]of this.pools.entries()){const s=[];for(const i of r)i.inUse?s.push(i):this.destroySlot(i);s.length>0?this.pools.set(e,s):this.pools.delete(e)}}dispose(){this.disposed=!0;for(const e of this.pools.values())for(const r of e)this.destroySlot(r);this.pools.clear()}evictIdleSlots(e){let r=0;const s=[];for(const i of this.pools.values())for(const o of i)r+=ce(o),o.inUse||s.push(o);if(!(r<=e||s.length===0)){s.sort((i,o)=>i.lastUsedAt-o.lastUsedAt);for(const i of s){if(r<=e)break;const o=ce(i),a=this.pools.get(i.key);if(a){const n=a.indexOf(i);n!==-1&&a.splice(n,1),a.length===0&&this.pools.delete(i.key)}this.destroySlot(i),r-=o}}}destroySlot(e){e.disposed||(e.disposed=!0,e.renderedTexture.texture.destroy(),e.renderedTexture.releaseCounter(),e.groundTruthTexture&&(e.groundTruthTexture.texture.destroy(),e.groundTruthTexture.releaseCounter(),e.groundTruthTexture=null),e.maskTexture&&(e.maskTexture.texture.destroy(),e.maskTexture.releaseCounter(),e.maskTexture=null),e.computeResources?.dispose(),e.computeResources=null)}createRenderedTexture(e,r){return{texture:this.device.createTexture({label:`webgpu splat psnr rendered pool ${e}x${r}`,size:{width:e,height:r},format:Te,usage:lt}),releaseCounter:R("textures")}}}const le=5;function N(t,e){return pe(t,e,"WebGPU splat PSNR")}function gt(t){for(const[e,r]of Object.entries(Ne))if(r===t)return e;return String(t)}function xt(t){if(!Ge(t.modelId))throw new Error(`WebGPU PSNR currently requires an undistorted pinhole ground-truth image for camera model ${gt(t.modelId)}`)}function St({camera:t,width:e,height:r,imageName:s}){if(!(e===t.width&&r===t.height))throw new Error(`WebGPU PSNR requires full-resolution metric rendering for ${s}: requested ${e}x${r}, camera is ${t.width}x${t.height}`)}function wt({camera:t,sourceWidth:e,sourceHeight:r,imageName:s}){if(!(e===t.width&&r===t.height))throw new Oe(`WebGPU PSNR requires an ${De} for ${s}: decoded ${e}x${r}, camera is ${t.width}x${t.height}. Load the image set that belongs to the sparse model.`)}function Tt({camera:t,sourceWidth:e,sourceHeight:r,imageName:s}){if(!(e===t.width&&r===t.height))throw new Error(`WebGPU PSNR requires a mask matching the PINHOLE camera for ${s}: decoded ${e}x${r}, camera is ${t.width}x${t.height}.`)}function Pt(t){const e=t.limits?.maxTextureDimension2D;return typeof e=="number"&&Number.isInteger(e)&&e>0?e:Number.MAX_SAFE_INTEGER}function vt(t,e,r,s,i){return e<=t&&r<=t&&s<=t&&i<=t}function Rt({maxTextureDimension2D:t,sourceWidth:e,sourceHeight:r,targetWidth:s,targetHeight:i}){if(e!==s||r!==i)throw new Error(`WebGPU PSNR texture-limit tiling currently requires decoded source size ${e}x${r} to match target size ${s}x${i}`);if(!Number.isInteger(t)||t<=0)throw new Error("WebGPU PSNR texture-limit tiling requires a positive maxTextureDimension2D")}function de(t,e){const r=2*le+1;if(e<r)throw new Error(`WebGPU PSNR texture-limit tiling requires maxTextureDimension2D >= ${r}, got ${e}`);const s=le,i=[];for(let o=0;o<t;){const a=Math.min(s,o),n=e-a,u=t-o,c=u<=n?u:Math.max(1,n-s),x=Math.min(s,t-(o+c));i.push({origin:o-a,size:a+c+x,evalOffset:a,evalSize:c}),o+=c}return i}function bt(t,e,r){const s=[],i=N(r,"tile size"),o=de(e,i),a=de(t,i);for(const n of o)for(const u of a)s.push({originX:u.origin,originY:n.origin,width:u.size,height:n.size,evalOffsetX:u.evalOffset,evalOffsetY:n.evalOffset,evalWidth:u.evalSize,evalHeight:n.evalSize});return s}const Et=(t,e)=>Be(t,e);async function Ft(t){const{splatFile:e,deps:r={}}=t;if(Ce(e))throw new Error(Ae);let s,i;try{if("borrowedScene"in t)i=t.borrowedScene;else{const{device:u,sharedScene:c}=t,x=r.loadGaussianCloudFromFile??be,d=t.loadedCloud??await x(e),p={sceneId:c?.sceneId??It(e,d),cloud:d.cloud,labelPrefix:`psnr ${e.name}`};c?i=c.resourceManager.acquire(u,p):(s=r.createSceneResourceManager?.()??new ke,i=s.acquire(u,p))}const{device:o}=i,n=(r.createRenderSession??We)({device:o,scene:i,format:Te,width:1,height:1,backgroundColor:F(),sortAlgorithm:"radix",directRgba16Float:!0});return new yt({device:o,renderSession:n,ownedManager:s,deps:r})}catch(o){throw i?.release(),s?.dispose(),o}}class yt{device;renderSession;ownedManager;createBitmap;createGroundTruthTexture;hasCustomGroundTruthFactory;computePsnrFromTextures;computePsnrTextureReductionFromTextures;hasCustomComputeDeps;createMetricFrame;activeResourceScopes=new Set;pool;releasePsnrSessionCounter=R("psnrSessions");renderQueue=Promise.resolve();disposed=!1;constructor({device:e,renderSession:r,ownedManager:s,deps:i}){this.device=e,this.renderSession=r,this.ownedManager=s,this.pool=new ft(e),this.createBitmap=i.createBitmap??Et,this.hasCustomGroundTruthFactory=!!i.createGroundTruthTexture,this.createGroundTruthTexture=i.createGroundTruthTexture??He,this.hasCustomComputeDeps=!!(i.computePsnrFromTextures||i.computePsnrTextureReductionFromTextures),this.computePsnrFromTextures=i.computePsnrFromTextures??tt,this.computePsnrTextureReductionFromTextures=i.computePsnrTextureReductionFromTextures??xe,this.createMetricFrame=i.createMetricFrame??Me}async computeImageMetric(e){return(await this.submitImageMetric(e)).result}async submitImageMetric({imageFile:e,maskFile:r,image:s,camera:i,width:o,height:a,transform:n,modelTransform:u}){this.assertNotDisposed();const c=N(o,"width"),x=N(a,"height");xt(i),St({camera:i,width:c,height:x,imageName:s.name});const d=this.createResourceScope(),p=R("activePsnrImageJobs"),h=()=>{d.releaseAll(),this.activeResourceScopes.delete(d),p()},g=z();try{const m=d.decodeBitmap(this.createBitmap,e,"image");let l,f=null;r?[l,f]=await Promise.all([m,d.decodeBitmap(this.createBitmap,r,"mask")]):l=await m,this.assertNotDisposed();const S=N(l.width,"source width"),w=N(l.height,"source height");wt({camera:i,sourceWidth:S,sourceHeight:w,imageName:s.name}),f&&Tt({camera:i,sourceWidth:N(f.width,"mask source width"),sourceHeight:N(f.height,"mask source height"),imageName:s.name});const T=Pt(this.device);if(vt(T,c,x,S,w))return this.submitSingleImageMetric({resources:d,bitmap:l,maskBitmap:f,release:h,telemetryStart:g,image:s,camera:i,width:c,height:x,transform:n,modelTransform:u});Rt({maxTextureDimension2D:T,sourceWidth:S,sourceHeight:w,targetWidth:c,targetHeight:x});const P=await this.computeTiledImageMetric({resources:d,bitmap:l,maskBitmap:f,image:s,camera:i,width:c,height:x,transform:n,modelTransform:u,maxTextureDimension2D:T});return this.recordImageTelemetry({telemetryStart:g,image:s,width:c,height:x,tiled:!0,result:P}),h(),{result:Promise.resolve(P),dispose:h}}catch(m){throw h(),m}}trimPools(){this.pool.trim()}dispose(){if(!this.disposed){this.disposed=!0;for(const e of this.activeResourceScopes)e.releaseAll();this.activeResourceScopes.clear(),this.pool.dispose(),this.renderSession.dispose(),this.ownedManager?.dispose(),this.releasePsnrSessionCounter()}}resolveInputTexture(e,r,s,i,o,a,n,u){if(this.hasCustomGroundTruthFactory){const c=this.createGroundTruthTexture({device:this.device,source:i,...u?{sourceOrigin:o,sourceWidth:a,sourceHeight:n}:{},targetWidth:a,targetHeight:n});return e.trackGroundTruthTexture(c),{gpuTexture:c.texture,tracked:c}}return{gpuTexture:this.pool.uploadPooledTexture(r,s,i,o,a,n),tracked:null}}submitSingleImageMetric({resources:e,bitmap:r,maskBitmap:s,release:i,telemetryStart:o,image:a,camera:n,width:u,height:c,transform:x,modelTransform:d}){const p=this.canUseSingleEncoderFastPath(),h=this.pool.acquire(u,c,p);try{const g=this.createMetricFrame({image:a,camera:n,width:u,height:c,transform:x,modelTransform:d}),m=this.resolveInputTexture(e,h.slot,"gt",r,{x:0,y:0},u,c,!1).gpuTexture,l=s?this.resolveInputTexture(e,h.slot,"mask",s,{x:0,y:0},u,c,!1).gpuTexture:void 0;return p?{result:this.enqueueRender(()=>{this.assertNotDisposed(e);const w=h.slot.computeResources;if(!w||!this.renderSession.encodeRenderToTexture)throw new Error("Single-encoder PSNR path is missing compute resources");this.renderSession.setCamera(g),this.renderSession.setBackgroundColor(F());const T=this.device.createCommandEncoder();this.renderSession.encodeRenderToTexture(T,h.slot.renderedTexture.texture,{completion:"submitted"});const P=Z({device:this.device,encoder:T,resources:w,renderedTexture:h.slot.renderedTexture.texture,groundTruthTexture:m,...l?{maskTexture:l}:{},width:u,height:c});return this.device.queue.submit([T.finish()]),{computeResources:w,meta:P}}).then(async({computeResources:w,meta:T})=>{this.assertNotDisposed(e);const P=await Q(w,T,o);this.assertNotDisposed(e);const v=j(P);return this.recordImageTelemetry({telemetryStart:o,image:a,width:u,height:c,tiled:!1,result:v}),v}).finally(()=>{h.release(),i()}),dispose:i}:{result:this.renderMetricFrameToTexture({resources:e,frame:g,target:h.slot.renderedTexture.texture,backgroundColor:F()}).then(async()=>{this.assertNotDisposed(e);const S=await this.computePsnrFromTextures({device:this.device,renderedTexture:h.slot.renderedTexture.texture,groundTruthTexture:m,...l?{maskTexture:l}:{},width:u,height:c});return this.assertNotDisposed(e),this.recordImageTelemetry({telemetryStart:o,image:a,width:u,height:c,tiled:!1,result:S}),S}).finally(()=>{h.release(),i()}),dispose:i}}catch(g){throw h.release(),g}}async computeTiledImageMetric({resources:e,bitmap:r,maskBitmap:s,image:i,camera:o,width:a,height:n,transform:u,modelTransform:c,maxTextureDimension2D:x}){const d=this.canUseSingleEncoderFastPath(),p=bt(a,n,x),h=new Array(p.length),g=async m=>{const l=p[m];this.assertNotDisposed();const f=this.pool.acquire(l.width,l.height,d);let S=null,w=null;const T={x:l.evalOffsetX,y:l.evalOffsetY},P={width:l.evalWidth,height:l.evalHeight};try{const v=this.resolveInputTexture(e,f.slot,"gt",r,{x:l.originX,y:l.originY},l.width,l.height,!0);S=v.tracked;const U=v.gpuTexture;let G;if(s){const A=this.resolveInputTexture(e,f.slot,"mask",s,{x:l.originX,y:l.originY},l.width,l.height,!0);w=A.tracked,G=A.gpuTexture}const O=this.createMetricFrame({image:i,camera:o,width:l.width,height:l.height,transform:u,modelTransform:c,tile:{fullWidth:a,fullHeight:n,originX:l.originX,originY:l.originY}});if(d){const{computeResources:A,meta:E}=await this.enqueueRender(()=>{this.assertNotDisposed();const I=f.slot.computeResources;if(!I||!this.renderSession.encodeRenderToTexture)throw new Error("Single-encoder PSNR path is missing compute resources");this.renderSession.setCamera(O),this.renderSession.setBackgroundColor(F());const y=this.device.createCommandEncoder();this.renderSession.encodeRenderToTexture(y,f.slot.renderedTexture.texture,{completion:"submitted"});const D=Z({device:this.device,encoder:y,resources:I,renderedTexture:f.slot.renderedTexture.texture,groundTruthTexture:U,...G?{maskTexture:G}:{},width:l.width,height:l.height,evalOffset:T,evalSize:P});return this.device.queue.submit([y.finish()]),{computeResources:I,meta:D}});this.assertNotDisposed(),h[m]=await Q(A,E)}else await this.renderMetricFrameToTexture({resources:e,frame:O,target:f.slot.renderedTexture.texture,backgroundColor:F()}),this.assertNotDisposed(),h[m]=await this.computePsnrTextureReductionFromTextures({device:this.device,renderedTexture:f.slot.renderedTexture.texture,groundTruthTexture:U,...G?{maskTexture:G}:{},width:l.width,height:l.height,evalOffset:T,evalSize:P});this.assertNotDisposed()}finally{f.release(),S&&e.disposeGroundTruthTexture(S),w&&e.disposeGroundTruthTexture(w)}};if(d&&p.length>1){let m=0;const l=async()=>{for(;m<p.length;){const f=m++;await g(f)}};await Promise.all([l(),l()])}else for(let m=0;m<p.length;m++)await g(m);return j(rt(h))}renderMetricFrameToTexture({resources:e,frame:r,target:s,backgroundColor:i}){return this.enqueueRender(()=>(this.assertNotDisposed(e),this.renderSession.setCamera(r),this.renderSession.setBackgroundColor(i),this.renderSession.renderToTexture(s,{completion:"submitted"})))}enqueueRender(e){const r=this.renderQueue.then(e,e);return this.renderQueue=r.then(()=>{},()=>{}),r}createResourceScope(){const e=new mt;return this.activeResourceScopes.add(e),e}recordImageTelemetry({telemetryStart:e,image:r,width:s,height:i,tiled:o,result:a}){const n=J(e);fe({name:"psnr-image",durationMs:n,imagesPerSecond:n>0?1e3/n:0,details:{imageName:r.name,width:s,height:i,tiled:o,validPixelCount:a.validPixelCount}})}canUseSingleEncoderFastPath(){return!this.hasCustomComputeDeps&&typeof this.renderSession.encodeRenderToTexture=="function"}assertNotDisposed(e){if(this.disposed)throw new Error("WebGPU splat PSNR session has been disposed");if(e&&!this.activeResourceScopes.has(e))throw new Error("WebGPU splat PSNR image metric has been disposed")}}function It(t,e){return["psnr",e.format,t.name,t.size,t.lastModified,e.byteLength].join(":")}export{Ft as createWebGpuSplatPsnrSession};
