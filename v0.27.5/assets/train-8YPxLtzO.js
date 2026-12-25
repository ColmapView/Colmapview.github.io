import{c6 as Jt,eb as Ge,ec as Rt,ed as ot,ee as Kt,ab as Te,J as ie,aa as Bt,aG as Xe,ef as pt,U as Ze,eg as Qt,aH as en,V as tn,ac as mt,df as nn,bF as rn,eh as an,ei as sn,b7 as on,ej as cn,ek as ln,bf as un,dc as fn,el as gt,em as dn,en as pn}from"./index-BD6uVm2d.js";import{t as We,a as mn,l as gn,p as hn,r as vn,b as yn}from"./trainingCamera-BuGiWImc.js";import{stopTrainingPhotoPrewarmWorkers as bn,hasPrewarmedPhoto as wn,takePrewarmedPhoto as xn,clearTrainingPhotoPrewarm as Sn,MAX_TRAINING_VIEWS as Ue,sendTrainingPhotoRequest as kn}from"./photoPrewarm-eCLeatGi.js";import"./ply-streaming-Qnhg2uGO.js";import"./three-vendor-gOdeOX_T.js";import"./react-vendor-Cgg2GOmP.js";import"./ui-vendor-CfXgb8g_.js";const It=40,qe=16,_n=It-qe,je=2,De=6,An=Math.log(.1/.9),ht=16;function zn(e,a,i){let t=Math.max(16,Math.ceil(i/(ht/4))),r=new Float32Array(t*6),s=new Int32Array(t),o=new Int32Array(t),n=0;function l(p){if(p<t)return;const f=t*2,h=new Float32Array(f*6);h.set(r),r=h;const g=new Int32Array(f);g.set(s),s=g;const d=new Int32Array(f);d.set(o),o=d,t=f}function c(p,f){let h=1/0,g=1/0,d=1/0,y=-1/0,w=-1/0,v=-1/0;for(let m=p;m<f;m++){const x=a[m],u=e[x],b=e[x+1],_=e[x+2];u<h&&(h=u),u>y&&(y=u),b<g&&(g=b),b>w&&(w=b),_<d&&(d=_),_>v&&(v=_)}const k=n++;l(k);const z=k*6;if(r[z]=h,r[z+1]=g,r[z+2]=d,r[z+3]=y,r[z+4]=w,r[z+5]=v,f-p<=ht)return s[k]=~p,o[k]=f,k;const R=y-h,B=w-g,S=v-d;if(R===0&&B===0&&S===0)return s[k]=~p,o[k]=p+4,k;const I=R>=B&&R>=S?0:B>=S?1:2,C=.5*(I===0?h+y:I===1?g+w:d+v);let P=p;for(let m=p;m<f;m++){const x=a[m];e[x+I]<C&&(a[m]=a[P],a[P++]=x)}(P===p||P===f)&&(P=p+f>>1);const L=c(p,P),A=c(P,f);return s[k]=L,o[k]=A,k}return c(0,i),{bounds:r,nodeA:s,nodeB:o}}function En(e,a,i){const t=e.length/De;if(!t||!Number.isInteger(t))throw new Error("Expected non-empty XYZRGB seed records.");const r=t-(i?.length??0);if(r<0)throw new Error("More stereo radii than Gaussian seeds.");if(!(a>0&&Number.isFinite(a)))throw new Error("Invalid training scene extent.");for(let y=0;y<e.length;y++)if(!Number.isFinite(e[y]))throw new Error("Non-finite Gaussian seed.");const s=new Uint32Array(r);for(let y=0;y<r;y++)s[y]=y*De;const o=r>1?zn(e,s,r):null,n=o?.bounds,l=o?.nodeA,c=o?.nodeB;let p=new Int32Array(64),f=new Float64Array(64);const h=new Float32Array(t*qe),g=a*1e-6,d=a*16;for(let y=0;y<t;y++){const w=y<r?s[y]:y*De,v=e[w],k=e[w+1],z=e[w+2];let R;if(i&&y>=r){if(R=i[y-r],!(R>0&&Number.isFinite(R)))throw new Error("Invalid stereo seed radius.");R=Math.min(d,Math.max(g,R))}else{let I=1/0,C=1/0,P=1/0;if(o){let A=0;for(p[A]=0,f[A++]=0;A>0;){const m=f[--A],x=p[A];if(m>=P)continue;const u=l[x];if(u<0){const K=~u,H=c[x];for(let ee=K;ee<H;ee++){const ve=s[ee];if(ve===w)continue;const ye=e[ve]-v,F=e[ve+1]-k,W=e[ve+2]-z,Y=ye*ye+F*F+W*W;Y>=P||(Y<I?(P=C,C=I,I=Y):Y<C?(P=C,C=Y):P=Y)}continue}const b=u,_=c[x],T=b*6,O=Math.max(0,n[T]-v,v-n[T+3]),G=Math.max(0,n[T+1]-k,k-n[T+4]),M=Math.max(0,n[T+2]-z,z-n[T+5]),E=O*O+G*G+M*M,U=_*6,Q=Math.max(0,n[U]-v,v-n[U+3]),J=Math.max(0,n[U+1]-k,k-n[U+4]),j=Math.max(0,n[U+2]-z,z-n[U+5]),D=Q*Q+J*J+j*j;if(A+2>p.length){const K=p.length*2,H=new Int32Array(K);H.set(p),p=H;const ee=new Float64Array(K);ee.set(f),f=ee}E<=D?(D<P&&(p[A]=_,f[A++]=D),E<P&&(p[A]=b,f[A++]=E)):(E<P&&(p[A]=b,f[A++]=E),D<P&&(p[A]=_,f[A++]=D))}}const L=r>=4?Math.sqrt((I+C+P)/3):r===3?Math.sqrt((I+C)/2):r===2?Math.sqrt(I):a*.01;R=Math.min(d,Math.max(g,L))}const B=Math.log(R),S=w/De*qe;h[S]=v,h[S+1]=k,h[S+2]=z,h[S+3]=An,h[S+4]=h[S+5]=h[S+6]=B,h[S+8]=1,h[S+12]=e[w+3],h[S+13]=e[w+4],h[S+14]=e[w+5]}return h}const Tn=100,Ct=1600,Mt=100,Pn=1200,Rn=500,Bn=700,Lt=16,Gt=128,Ae=`
const DENSIFY_FROM = ${Tn}u;
const DENSIFY_TO = ${Ct}u;
const DENSIFY_EVERY = ${Mt}u;
const RESET_EVERY = ${Pn}u;
const STRUCTURE_EVERY = ${Rn}u;
const BLEND_PRUNE_FROM = ${Bn}u;
const PROJECTION_GROUP = ${Gt}u;

struct Frame {
  row0: vec4f, row1: vec4f, row2: vec4f, intrinsics: vec4f,
  width: u32, height: u32, capacity: u32, step: u32,
  steps: u32, phase: u32, extent: f32, count: u32,
  densifyFrom: u32, densifyTo: u32, resetEvery: u32, structureEvery: u32,
  blendPruneFrom: u32, sh1Start: u32, sh2Start: u32, maxShDegree: u32,
  lrScale: f32, densifyGradThresh: f32, ssimWeight: f32, _pad0: f32,
}
struct Gaussian {
  position: vec4f, scale: vec4f, rotation: vec4f, color: vec4f,
}
// Eight RGB degree-1/2 SH coefficients packed tightly into six vec4s (96 B).
alias Bands = array<vec4f, 6>;
// conic.xyz stores the subtraction-free Cholesky factor L of Q = L * L^T.
struct Projected { center: vec4f, conic: vec4f, color: vec4f }
const GRADIENT_WORDS = ${Lt}u;
struct Gradient { values: array<atomic<i32>, GRADIENT_WORDS> }

fn shortRamp(step: u32, steps: u32) -> f32 {
  let t = max(0.0, (f32(step) / f32(steps) - 0.73) / 0.27);
  return 0.5 - 0.5 * cos(3.14159265359 * t);
}
`,_e=qe*4,Pe=_n*4,Re=It*4,ge=16,In=12,he=144,Ee=92,Cn=Lt*4,tt=185e4,Mn=8,Ln=50;function ct(e,a,i,t,r,s){const o=e.createPipelineLayout({label:a,bindGroupLayouts:[e.createBindGroupLayout({label:a,entries:r.map(({binding:n,type:l,dynamic:c})=>({binding:n,visibility:GPUShaderStage.COMPUTE,buffer:{type:l,hasDynamicOffset:!!c}}))})]});return e.createComputePipelineAsync({label:a,layout:o,compute:{module:i,entryPoint:t,...s?{constants:s}:{}}})}function lt(e,a,i,t){const r=a.getBindGroupLayout(0),s=new WeakMap,o=new WeakMap,n=i.findIndex(h=>h.type==="uniform"&&h.dynamic),l=i.findIndex(h=>h.dynamic&&h.type!=="uniform"),c=n>=0?i[n]:void 0,p=l>=0?i[l]:void 0;function f(h,g){return e.createBindGroup({label:t,layout:r,entries:i.map(d=>{const y=d===c?h:g&&d===p?g:d.buffer,w=d.size!==void 0?{buffer:y,offset:0,size:d.size}:{buffer:y};return{binding:d.binding,resource:w}})})}return{get(h,g){if(l<0||!g){const w=n>=0?h:i[0].buffer;let v=s.get(w);return v||(v=f(h),s.set(w,v)),v}let d=o.get(h);d||(d=new WeakMap,o.set(h,d));let y=d.get(g);return y||(y=f(h,g),d.set(g,y)),y}}}async function ut(e,a,i,t,r,s,o=i){const n=t.some(f=>f.type==="uniform"&&f.dynamic),l=n?await ct(e,o,a,i,t,s):await e.createComputePipelineAsync({label:o,layout:"auto",compute:{module:a,entryPoint:i,...s?{constants:s}:{}}}),c=n?lt(e,l,t,o):void 0,p=n?void 0:e.createBindGroup({layout:l.getBindGroupLayout(0),entries:t.map(f=>({binding:f.binding,resource:{buffer:f.buffer}}))});return(f,h)=>{f.setPipeline(l),c?f.setBindGroup(0,c.get(h?.buffer??r),[h?.offset??0]):f.setBindGroup(0,p)}}function Le(e,a){typeof a=="number"?e.dispatchWorkgroups(Math.ceil(a/Gt)):e.dispatchWorkgroupsIndirect(a,ge)}function Ot(){return Math.min(tt*Re,4*Jt().cacheBytes)}function Gn(e){const a=Ot();return{requiredLimits:{maxBufferSize:Math.min(e.maxBufferSize,Math.max(We(),a)),maxStorageBufferBindingSize:Math.min(e.maxStorageBufferBindingSize,a)}}}function On(e,a,i,t=Ct,r){if(!Number.isInteger(a)||a<1||!i.length)throw new Error("Training requires a sparse point cloud and registered photos.");let s=0,o=0,n=0;for(const{width:z,height:R,rgba:B}of i){if(Math.ceil(z/2)*Math.ceil(R/2)>=511.5*2048)throw new Error("Training photos exceed the gradient range. Downsample them without cropping.");s=Math.max(s,Math.ceil(z/16)*Math.ceil(R/16)),o=Math.max(o,B.byteLength),n+=z*R}const l=Math.min(e.limits.maxStorageBufferBindingSize,e.limits.maxBufferSize);if(o/4*36>l||s*64*32>l)throw new Error("Training photos exceed this GPU’s raster buffer limit. Downsample them without cropping.");const c=Rt(r?{...r,steps:t}:{steps:t}),p=Ge(t,c),f=t<p.densifyFrom+p.densifyEvery?a:a+2*n,h=c.maxGaussians>0?Math.min(tt,c.maxGaussians):tt,g=Math.min(Ot(),l),d=Math.min(f,h,Math.floor(g/Re));if(a>d)throw new Error(`This GPU can train at most ${d} Gaussians. Reduce the initial point cloud.`);const y=[];function w(z){const R=e.createBuffer(z);return y.push(R),R}const v=GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST,k=(z,R)=>w({label:z,size:R,usage:v});return{device:e,capacity:d,maxTiles:s,createBuffer:w,destroyScratch(){for(const z of y)z.destroy();y.length=0},frame:w({label:"Training frame",size:he,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST}),params:e.createBuffer({label:"Training Gaussians",size:d*_e,usage:v}),bands:e.createBuffer({label:"Training SH2",size:d*Pe,usage:v}),projected:k("Projected Gaussians",d*48),gradients:k("Screen gradients",d*Cn),target:k("Training target",o),stats:w({label:"Training statistics and live dispatch",size:ge+In,usage:v|GPUBufferUsage.INDIRECT})}}function Un(e){const a=Uint32Array.from({length:e},(t,r)=>r);let i=42;return t=>{const r=(t-1)%e;if(r===0)for(let s=e-1;s>0;s--){i=Math.imul(i,1664525)+1013904223>>>0;const o=Math.floor(i*(s+1)/4294967296),n=a[s];a[s]=a[o],a[o]=n}return a[r]}}function Ne(e,a){return Math.ceil(e/a)*a}function Dn({device:e,target:a,createBuffer:i},t,r){const s=We(),o=Math.min(e.limits.maxStorageBufferBindingSize,e.limits.maxBufferSize),n=Math.max(256,e.limits.minStorageBufferOffsetAlignment);let l=r>t.length?t.length:0,c=0;for(let v=0;v<l;v++)c+=Ne(t[v].rgba.byteLength,n);const p=!l||c>s,f=Ne(a.size,n),h=p?Math.min(r,Mn,Math.max(1,Math.floor(s/f))):Math.min(r,Ln),g=p?h:0;for(;l&&c+g*f>s;)c-=Ne(t[--l].rgba.byteLength,n);const d=l+g,y=new Array(d),w=new Uint32Array(d);if(d===1)y[0]=a;else{let v=0;for(;v<d;){let k=v,z=0;for(;k<d;){const I=k<l?t[k].rgba.byteLength:a.size,C=Ne(z,n);if(C+Math.max(I,a.size)>o)break;w[k++]=C,z=C+I}const R=k-1<l?t[k-1].rgba.byteLength:a.size,B=w[k-1]+Math.max(R,a.size),S=i({label:"Training photos",size:B,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST});y.fill(S,v,k),v=k}}return{cached:l,maxBatchSteps:h,pages:y,offsets:w}}function Nn(e,{views:a,extent:i},t,r=!1,s=Ge(t)){const{device:o,target:n}=e,l=Un(a.length),{cached:c,maxBatchSteps:p,pages:f,offsets:h}=Dn(e,a,t),g=Math.max(256,o.limits.minUniformBufferOffsetAlignment),d=r?new Uint8Array(0):void 0,y=new ArrayBuffer(g*p),w=new Float32Array(y),v=new Uint32Array(y),k=GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST,z=e.createBuffer({label:"Frame batch",size:y.byteLength,usage:k});let R=-1,B={buffer:n,offset:0};function S(C,P,L,A,m=!1){const x=l(L),u=a[x],{width:b,height:_,camera:T,rgba:O}=u,G=x<c;if(x!==R||!m||!G){const J=G?x:c+P,j=f[J],D=h[J];(!G||x!==R&&L<=a.length)&&(o.queue.writeBuffer(j,D,O.buffer,O.byteOffset,O.byteLength),d&&G&&(u.rgba=d)),!m&&j!==n&&(!G||x!==R)&&C.copyBufferToBuffer(j,D,n,0,b*_*4),B={buffer:j,offset:D},R=x}const M=P*g,E=M/4;w.set(T,E),v[E+16]=b,v[E+17]=_,v[E+18]=e.capacity,v[E+19]=L,v[E+20]=t,v[E+21]=Math.floor((L-1)/a.length)+x&3,w[E+22]=i,v[E+24]=s.densifyFrom,v[E+25]=s.densifyTo,v[E+26]=s.resetEvery,v[E+27]=s.structureEvery,v[E+28]=s.blendPruneFrom,v[E+29]=s.sh1Start,v[E+30]=s.sh2Start,v[E+31]=s.shDegree,w[E+32]=s.effectiveLrScale,w[E+33]=s.densifyGradThreshold,w[E+34]=s.ssimWeight,w[E+35]=0;const U=typeof A=="number";if(U?(v[E+23]=A,m||C.copyBufferToBuffer(z,M,e.frame,0,he)):(C.copyBufferToBuffer(z,M,e.frame,0,Ee),C.copyBufferToBuffer(z,M+Ee+4,e.frame,Ee+4,he-Ee-4)),!m)return C.clearBuffer(e.stats,0,8),u;const Q=U?{buffer:z,offset:M}:{buffer:e.frame,offset:0};return{...u,frame:Q,photo:B}}function I(C,P){o.queue.writeBuffer(z,0,y,0,P*g),o.queue.submit([C.finish()])}return{beginStep:S,submit:I,maxBatchSteps:p}}const Fn=24,qn=120,jn=200;function Hn(e,a=!1){const i=a?Fn:qn;let t=1,r=0,s=0;return(o,n,l)=>{const c=n+s,p=l!==void 0&&l>0&&l<=c+1,f=p?l/o:Math.max(1,c)/(o+r);r=o,s=n;const h=Math.round((p?i:jn)/f),g=Math.max(1,Math.floor(t/2));return t=Math.min(e,t*(p?4:2),Math.max(g,h)),t}}function Wn(e){if(!e.features.has("timestamp-query"))return;const a=2*BigUint64Array.BYTES_PER_ELEMENT,i=e.createQuerySet({type:"timestamp",count:2}),t=e.createBuffer({label:"Training timestamps",size:a,usage:GPUBufferUsage.QUERY_RESOLVE|GPUBufferUsage.COPY_SRC});return{bytes:a,begin:{timestampWrites:{querySet:i,beginningOfPassWriteIndex:0}},end:{timestampWrites:{querySet:i,endOfPassWriteIndex:1}},resolve(r,s){r.resolveQuerySet(i,0,2,t,0),r.copyBufferToBuffer(t,0,s,ge,a)},elapsedMs(r){const s=new BigUint64Array(r,ge,2);if(s[0]!==0n)return Number(s[1]-s[0])/1e6},destroy(){t.destroy(),i.destroy()}}}const Yn=`// Rows of the world-to-camera rotation; the three w lanes hold the world
// camera center. Pixel centers are half-integers, including after undistortion.
struct Camera {
  right: vec4f, down: vec4f, forward: vec4f, lens: vec4f,
  size: vec2f, layer: i32,
}
struct Rig {
  anchor: Camera, partner: Camera, witness: Camera, sphere: vec4f,
  grid: vec2u, start: u32, maxDepth: f32,
}
struct Candidate {
  fx: f32, fy: f32, qx: f32, qy: f32, xy: u32,
}
@group(0) @binding(0) var<uniform> rig: Rig;
@group(0) @binding(1) var photos: texture_2d_array<f32>;
@group(0) @binding(2) var bilinear: sampler;
@group(0) @binding(3) var<storage, read> points: array<f32>;
@group(0) @binding(4) var<storage, read_write> covered: array<atomic<u32>>;
@group(0) @binding(5) var<storage, read_write> matches: array<vec2f>;
@group(0) @binding(6) var<storage, read_write> depths: array<f32>;
@group(0) @binding(7) var luma: texture_2d_array<f32>;
@group(0) @binding(8) var<storage, read_write> candidates: array<Candidate>;
@group(0) @binding(9) var<storage, read_write> candidateCount: atomic<u32>;
@group(0) @binding(10) var<storage, read_write> indirectArgs: array<u32, 3>;
@group(0) @binding(11) var<storage, read> candidateCountRead: u32;
@group(0) @binding(12) var<storage, read> candidatesRead: array<Candidate>;

fn center(cam: Camera) -> vec3f { return vec3f(cam.right.w, cam.down.w, cam.forward.w); }
fn rotate(cam: Camera, v: vec3f) -> vec3f {
  return vec3f(dot(cam.right.xyz, v), dot(cam.down.xyz, v), dot(cam.forward.xyz, v));
}
fn ray(cam: Camera, pixel: vec2f) -> vec3f {
  let uv = (pixel - cam.lens.zw) / cam.lens.xy;
  return cam.right.xyz * uv.x + cam.down.xyz * uv.y + cam.forward.xyz;
}
fn project(cam: Camera, world: vec3f) -> vec3f {
  let v = rotate(cam, world - center(cam));
  if (v.z <= 0.0) { return vec3f(0.0); }
  return vec3f(cam.lens.xy * (v.xy / v.z) + cam.lens.zw, v.z);
}
fn inside(cam: Camera, uv: vec2f, margin: vec2f) -> bool {
  return all(uv >= margin) && all(uv <= cam.size - margin);
}
fn pixelAt(site: vec2u) -> vec2f { return vec2f((site + 1u) * STRIDE) + 0.5; }
fn invPhotoDims() -> vec2f { return 1.0 / vec2f(textureDimensions(photos)); }
fn invLumaDims() -> vec2f { return 1.0 / vec2f(textureDimensions(luma)); }
fn rgbScaled(cam: Camera, uv: vec2f, invDims: vec2f) -> vec3f {
  return textureSampleLevel(photos, bilinear, uv * invDims, cam.layer, 0.0).rgb;
}
fn grayScaled(cam: Camera, uv: vec2f, invDims: vec2f) -> f32 {
  return textureSampleLevel(luma, bilinear, uv * invDims, cam.layer, 0.0).r;
}

@compute @workgroup_size(128)
fn projectSparse(@builtin(global_invocation_id) id: vec3u) {
  let p = 6u * id.x;
  if (p >= arrayLength(&points)) { return; }
  let uv = project(rig.anchor, vec3f(points[p], points[p + 1u], points[p + 2u]));
  if (uv.z <= 0.0 || !inside(rig.anchor, uv.xy, vec2f(0.0))) { return; }
  let site = round((uv.xy - pixelAt(vec2u(0u))) / f32(STRIDE));
  let cell = vec2u(clamp(site, vec2f(0.0), vec2f(rig.grid - 1u)));
  atomicStore(&covered[cell.y * rig.grid.x + cell.x], 1u);
}

struct Window { axial: vec4f, diagonal: vec4f, mid: f32 }
fn gather(cam: Camera, p: vec2f, x: vec2f, y: vec2f, invDims: vec2f) -> Window {
  return Window(
    vec4f(grayScaled(cam, p - x, invDims), grayScaled(cam, p + x, invDims),
          grayScaled(cam, p - y, invDims), grayScaled(cam, p + y, invDims)),
    vec4f(grayScaled(cam, p - x - y, invDims), grayScaled(cam, p + x - y, invDims),
          grayScaled(cam, p - x + y, invDims), grayScaled(cam, p + x + y, invDims)),
    grayScaled(cam, p, invDims));
}
// Partial mean subtraction tolerates exposure differences without making
// unrelated flat patches appear to be perfect matches.
fn energy(a: Window, b: Window, compensation: f32) -> f32 {
  let x = a.axial - b.axial;
  let y = a.diagonal - b.diagonal;
  let z = a.mid - b.mid;
  let sum = dot(x + y, vec4f(1.0)) + z;
  return dot(x, x) + dot(y, y) + z * z - compensation * sum * sum / 9.0;
}

// Search along the actual epipolar line, not the horizontal image row. For a
// source depth Z the destination position is Z*r + t, so the pixel displacement
// from the point at infinity is epipolar / (Z*r.z + t.z). This handles vertical
// baselines, different calibrations and camera roll without rectified images.
fn search(src: Camera, dst: Camera, p: vec2f) -> vec2f {
  let r = rotate(dst, ray(src, p));
  if (r.z <= 0.0) { return vec2f(0.0); }
  let t = rotate(dst, center(src) - center(dst));
  let slope = r.xy / r.z;
  let epipolar = dst.lens.xy * (t.xy - slope * t.z);
  let span = length(epipolar);
  if (span <= 0.0) { return vec2f(0.0); }
  let direction = epipolar / span;
  let start = dst.lens.zw + dst.lens.xy * slope;
  let invDims = invLumaDims();
  let a = gather(src, p, vec2f(1.5, 0.0), vec2f(0.0, 1.5), invDims);
  let contrast = energy(a, Window(), 1.0);
  if (contrast < 0.0006 || a.mid < 3.0 / 255.0) { return vec2f(0.0); }
  let du = rotate(dst, src.right.xyz) * (1.5 / src.lens.x);
  let dv = rotate(dst, src.down.xyz) * (1.5 / src.lens.y);
  let limit = u32(clamp(max(dst.size.x, dst.size.y) / 6.0, 24.0, 128.0));
  // Clip the epipolar ray segment against [0, dst.size] before stepping.
  var dMin = 0.0;
  var dMax = f32(limit + 1u);
  if (abs(direction.x) > 1e-6) {
    let tx0 = -start.x / direction.x;
    let tx1 = (dst.size.x - start.x) / direction.x;
    dMin = max(dMin, min(tx0, tx1));
    dMax = min(dMax, max(tx0, tx1));
  } else if (start.x < 0.0 || start.x > dst.size.x) {
    return vec2f(0.0);
  }
  if (abs(direction.y) > 1e-6) {
    let ty0 = -start.y / direction.y;
    let ty1 = (dst.size.y - start.y) / direction.y;
    dMin = max(dMin, min(ty0, ty1));
    dMax = min(dMax, max(ty0, ty1));
  } else if (start.y < 0.0 || start.y > dst.size.y) {
    return vec2f(0.0);
  }
  let ratio0 = 1.0 / r.z;
  let ratioStep = -t.z / (span * r.z);
  if (ratioStep < 0.0) {
    dMax = min(dMax, -ratio0 / ratioStep);
  }
  if (dMin > dMax) { return vec2f(0.0); }
  let firstD = u32(max(0.0, floor(dMin)));
  let lastD = u32(min(f32(limit + 1u), ceil(dMax)));
  if (firstD > lastD) { return vec2f(0.0); }

  let Au = (du.xy - du.z * slope) * dst.lens.xy;
  let Bu = du.z * direction;
  let Av = (dv.xy - dv.z * slope) * dst.lens.xy;
  let Bv = dv.z * direction;

  var older = 10.0;
  var previous = 10.0;
  var best = 10.0;
  var second = 10.0;
  var disparity = 0.0;
  for (var d = firstD; d <= lastD; d++) {
    let fd = f32(d);
    let q = start + fd * direction;
    // First-order fronto-parallel warp of the support window at this depth.
    let ratio = ratio0 + fd * ratioStep;
    let dx = (Au - fd * Bu) * ratio;
    let dy = (Av - fd * Bv) * ratio;
    var cost = 10.0;
    if (ratio > 0.0 && inside(dst, q, abs(dx) + abs(dy) + 0.5)) {
      cost = energy(a, gather(dst, q, dx, dy, invDims), 0.7);
    }
    // Compare distinct valid local minima, then fit a subpixel parabola.
    if (d >= 2u && older < 10.0 && previous < 10.0 && cost < 10.0
      && previous <= older && previous < cost) {
      if (d > 3u && previous < best) {
        second = best;
        best = previous;
        let curvature = max(older + cost - 2.0 * previous, 1e-8);
        disparity = f32(d) - 1.0 + 0.5 * (older - cost) / curvature;
      } else {
        second = min(second, previous);
      }
    }
    older = previous;
    previous = cost;
  }
  if (disparity <= 3.0 || best >= 0.81 * second || best > 0.015 + 0.5 * contrast) { return vec2f(0.0); }
  return vec2f((span / disparity - t.z) / r.z, disparity);
}

@compute @workgroup_size(8, 8)
fn matchForward(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= rig.grid)) { return; }
  let site = id.y * rig.grid.x + id.x;
  matches[site] = vec2f(0.0);
  if (rig.maxDepth == 0.0) { return; }
  let p = pixelAt(id.xy);
  let f = search(rig.anchor, rig.partner, p);
  if (f.x <= 0.0 || f.x >= rig.maxDepth) { return; }
  let world = center(rig.anchor) + f.x * ray(rig.anchor, p);
  let q = project(rig.partner, world);
  let w = project(rig.witness, world);
  if (!inside(rig.partner, q.xy, vec2f(2.0)) || !inside(rig.witness, w.xy, vec2f(0.5))) { return; }
  let invDims = invPhotoDims();
  let color = rgbScaled(rig.anchor, p, invDims);
  if (any(abs(color - rgbScaled(rig.partner, q.xy, invDims)) > vec3f(32.0 / 255.0))
    || dot(abs(color - rgbScaled(rig.witness, w.xy, invDims)), vec3f(1.0 / 3.0)) > 18.0 / 255.0) { return; }
  let idx = atomicAdd(&candidateCount, 1u);
  candidates[idx] = Candidate(f.x, f.y, q.x, q.y, (id.y << 16u) | id.x);
}

@compute @workgroup_size(1)
fn prepareBackward() {
  let n = candidateCountRead;
  indirectArgs[0] = (n + 63u) / 64u;
  indirectArgs[1] = 1u;
  indirectArgs[2] = 1u;
}

@compute @workgroup_size(64)
fn matchBackward(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= candidateCountRead) { return; }
  let cand = candidatesRead[i];
  let x = cand.xy & 0xffffu;
  let y = cand.xy >> 16u;
  let p = pixelAt(vec2u(x, y));
  let q = vec2f(cand.qx, cand.qy);
  let back = search(rig.partner, rig.anchor, q);
  if (back.x <= 0.0) { return; }
  let reprojection = project(rig.anchor, center(rig.partner) + back.x * ray(rig.partner, q));
  if (reprojection.z <= 0.0 || distance(reprojection.xy, p) >= 1.2) { return; }
  matches[y * rig.grid.x + x] = vec2f(cand.fx, cand.fy);
}

fn localColor(cam: Camera, p: vec2f) -> vec3f {
  let invDims = invPhotoDims();
  let x = vec2f(1.5, 0.0);
  let y = x.yx;
  return (rgbScaled(cam, p, invDims) + rgbScaled(cam, p - x, invDims) + rgbScaled(cam, p + x, invDims)
    + rgbScaled(cam, p - y, invDims) + rgbScaled(cam, p + y, invDims)) * 0.2;
}
fn colorError(cam: Camera, world: vec3f, color: vec3f) -> f32 {
  let q = project(cam, world);
  if (!inside(cam, q.xy, vec2f(2.0))) { return 1.0; }
  return dot(abs(color - localColor(cam, q.xy)), vec3f(1.0 / 3.0));
}
// Low-parallax/textureless sky and foliage are poor triangulation targets.
// Intersect the ray with a common distant shell, accepting it only when a
// second photograph closely agrees, or both neighbors support the local color.
fn distantDepth(p: vec2f) -> f32 {
  let origin = center(rig.anchor);
  let delta = origin - rig.sphere.xyz;
  let direction = ray(rig.anchor, p);
  let a = dot(direction, direction);
  let b = dot(delta, direction);
  let c = dot(delta, delta) - rig.sphere.w * rig.sphere.w;
  let z = (sqrt(b * b - a * c) - b) / a;
  let world = origin + z * direction;
  let color = localColor(rig.anchor, p);
  let left = colorError(rig.partner, world, color);
  let right = colorError(rig.witness, world, color);
  if (min(left, right) < 18.0 / 255.0 || max(left, right) < 32.0 / 255.0) { return -z; }
  return 0.0;
}

@compute @workgroup_size(8, 8)
fn selectDepth(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= rig.grid)) { return; }
  let site = id.y * rig.grid.x + id.x;
  let hit = matches[site];
  var occupied = false;
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let xy = vec2i(id.xy) + vec2i(x, y);
      if (any(xy < vec2i(0)) || any(xy >= vec2i(rig.grid))) { continue; }
      let k = u32(xy.y) * rig.grid.x + u32(xy.x);
      let other = matches[k];
      occupied = occupied || other.x > 0.0 || atomicLoad(&covered[k]) != 0u;
      // Suppress isolated disparity speckles but retain thin connected edges.
      if (k != site && hit.x > 0.0 && other.x > 0.0 && abs(hit.y - other.y) < 2.0 + 0.03 * hit.y) {
        depths[rig.start + site] = hit.x;
        return;
      }
    }
  }
  if (!occupied) { depths[rig.start + site] = distantDepth(pixelAt(id.xy)); }
}
`,Vn=16e4;async function Xn(e,a,i){i.throwIfAborted();const t=a?.hasPoints()?a:null,r=t?.pointCount??e.points3D?.size??0;if(!r)throw new Error("Training needs sparse 3D points. Load points3D.bin or points3D.txt with the registered photos.");const s=Math.min(Vn,r),o=new Float32Array(6*s);if(t){const n=t.getPositions(),l=t.getColors();if(!n||!l)throw new Error("The sparse point buffers are unavailable. Reload the reconstruction.");for(let c=0;c<s;c++){const p=Te(c,r,s)*3,f=c*6;o[f]=n[p],o[f+1]=n[p+1],o[f+2]=n[p+2],o[f+3]=l[p],o[f+4]=l[p+1],o[f+5]=l[p+2]}}else{let n=0,l=0,c=0;for(const p of e.points3D.values()){if(n===c){const f=l*6;if(o.set(p.xyz,f),o[f+3]=p.rgb[0]/255,o[f+4]=p.rgb[1]/255,o[f+5]=p.rgb[2]/255,++l===s)break;c=Te(l,r,s)}++n%32768===0&&(await ot(),i.throwIfAborted())}}for(let n=0;n<o.length;n+=6)for(let l=0;l<3;l++){const c=o[n+l+3];if(!Number.isFinite(o[n+l])||!(c>=0&&c<=1))throw new Error("Invalid sparse point coordinates or color. Check the loaded point cloud.")}return o}function ft(e){return Kt(e)}function Ut(e,a){if(a.length>1){const c=a.map(({camera:d,center:y})=>y??ft(d));let p=0,f=0,h=0;for(const[d,y,w]of c)p+=d,f+=y,h+=w;p/=a.length,f/=a.length,h/=a.length;let g=0;for(const[d,y,w]of c)g=Math.max(g,Math.hypot(d-p,y-f,w-h));if(g>1e-6*Math.hypot(p,f,h))return 1.1*g}const i=e.length/6,t=new Float32Array(Math.min(4096,i)),r=Math.floor(t.length*.05);let s=0;for(let c=0;c<3;c++){for(let f=0;f<t.length;f++)t[f]=e[6*Te(f,i,t.length)+c];t.sort();const p=t[t.length-1-r]-t[r];s+=p*p}if(s>0)return .5*Math.sqrt(s);const[o,n,l]=e;for(const{camera:c}of a){const p=Math.hypot(c[0]*o+c[1]*n+c[2]*l+c[3],c[4]*o+c[5]*n+c[6]*l+c[7],c[8]*o+c[9]*n+c[10]*l+c[11]);if(p>0)return p}}function Zn(e,a){const i=Ut(e,a);if(i!==void 0)return i;throw new Error("The points and cameras coincide. Load a reconstruction with nonzero scene extent.")}const vt=28,Fe=256e3,ce=3,nt=20,X=["anchor","partner","witness"],ke=X.length*nt+8,yt="colmap-gaussian-stereo",$n=`
@group(0) @binding(0) var lumaSrc: texture_2d<f32>;
@vertex fn convertLumaVS(@builtin(vertex_index) idx: u32) -> @builtin(position) vec4f {
  let x = f32((idx << 1u) & 2u);
  let y = f32(idx & 2u);
  return vec4f(x * 2.0 - 1.0, 1.0 - y * 2.0, 0.0, 1.0);
}
@fragment fn convertLumaFS(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let c = textureLoad(lumaSrc, vec2i(pos.xy), 0).rgb;
  return vec4f(dot(c, vec3f(0.299, 0.587, 0.114)), 0.0, 0.0, 1.0);
}`;function Jn(e,a,i){const t=new Map,r=new Uint32Array(e.length*X.length);let s=0,o=0;for(let f=e.length-1;f>=0;f--)for(let h=0;h<X.length;h++){const{view:g}=e[f][X[h]];s=Math.max(s,g.width),o=Math.max(o,g.height);const d=f*X.length+h;r[d]=t.get(g)??r.length,t.set(g,d)}const n=s*o*4,l=Math.min(i,Math.floor(a/n));if(l<X.length)throw new Error("Stereo photos exceed the GPU cache budget. Downsample them without cropping.");const c=[],p=[];for(let f=0;f<r.length;f+=X.length){const h=f+X.length;for(let g=f;g<h;g++){let d=c.indexOf(g);const y=d<0;if(y){const w=Math.max(...c);d=c.length<l&&w<r.length?c.length:c.indexOf(w)}c[d]=-1,p.push({layer:d,upload:y})}for(let g=f;g<h;g++)c[p[g].layer]=r[g]}return{width:s,height:o,layerBytes:n,layers:c.length,uniquePhotos:t.size,uses:p}}function rt(e,a,i){const t=e.camera,r=a.camera,s=e.center[0]-a.center[0],o=e.center[1]-a.center[1],n=e.center[2]-a.center[2];return(s*s+o*o+n*n)/(i*i)+(t[8]-r[8])**2+(t[9]-r[9])**2+(t[10]-r[10])**2}function bt(e,a,i,t){let r,s=1/0,o=!1;const n=a.camera;for(const l of e){const c=l.camera,p=n[8]*c[8]+n[9]*c[9]+n[10]*c[10];if(p<.86||rt(a,l,i)<1e-8||t&&rt(t,l,i)<1e-8)continue;const f=(l.center[0]-a.center[0])/i,h=(l.center[1]-a.center[1])/i,g=(l.center[2]-a.center[2])/i,d=Math.max(Math.abs(n[0]*f+n[1]*h+n[2]*g),Math.abs(n[4]*f+n[5]*h+n[6]*g)),y=d>.01&&d>Math.abs(n[8]*f+n[9]*h+n[10]*g),w=Math.abs(d-.06)+2*(1-p);(y===o?w<s:y)&&(r=l,s=w,o=y)}return r&&{pose:r,transverse:o}}function Dt(e,a){const i=[];if(e.length<X.length)return i;for(const o of e){const n=bt(e,o,a);if(!n)continue;const l=bt(e,o,a,n.pose);if(!l)continue;const c=n.transverse&&l.transverse?20*a:0;i.push({anchor:o,partner:n.pose,witness:l.pose,maxDepth:c})}if(i.length<=vt)return i;const t=[],r=new Float64Array(i.length).fill(1/0);let s=0;for(;t.length<vt;){const o=i[s];t.push(o);let n=0;for(let l=0;l<i.length;l++)r[l]=Math.min(r[l],rt(o.anchor,i[l].anchor,a)),r[l]>n&&(n=r[l],s=l);if(n<1e-8)break}return t}function Kn({poses:e,seeds:a,extent:i}){let t=0,r=0,s=0;for(const{center:c}of e)t+=c[0],r+=c[1],s+=c[2];t/=e.length,r/=e.length,s/=e.length;const o=new Float32Array(Math.min(4096,a.length/6));for(let c=0;c<o.length;c++){const p=6*Te(c,a.length/6,o.length);o[c]=Math.hypot(a[p]-t,a[p+1]-r,a[p+2]-s)}o.sort();const n=o[o.length>>1],l=o[Math.floor(.99*o.length)];return[t,r,s,Math.max(4*i,Math.min(1.25*l,Math.max(10*i,2*n)))]}function wt(e,a){let i=0,t=0,r=a?0:e;return()=>i++!==r?!1:(r=++t<a?Te(t,e,a):e,!0)}async function Qn(e,a,i,t,r){let s=0,o=0;for(let v=0;v<i.length;v++)i[v]>0?s++:i[v]<0&&o++;const n=Math.min(o,Fe/2,Math.max(Fe/4,Fe-s)),l=Math.min(s,Fe-n);if(!l&&!n)return{seeds:e};const c=wt(s,l),p=wt(o,n),f=new Float32Array(e.length+6*(l+n));f.set(e);const h=new Float32Array(l+n),g=n?Math.min(6,Math.max(2.25,1.5*Math.sqrt(o/n))):0;let d=0,y=e.length,w=0;for(let v=0;v<a.length;v++){v&&v%8===0&&(await ot(),r.throwIfAborted());const{anchor:{view:k,center:z},columns:R,rows:B}=a[v],{camera:S,width:I,rgba:C}=k,P=Math.sqrt(S[12]*S[13]);for(let L=ce;L<=B*ce;L+=ce){const A=(L+.5-S[15])/S[13];for(let m=ce;m<=R*ce;m+=ce){const x=i[d++];if(!x||!(x>0?c():p()))continue;const u=(m+.5-S[14])/S[12],b=Math.abs(x),_=(L*I+m)*4;for(let T=0;T<3;T++)f[y+T]=z[T]+b*(S[T]*u+S[4+T]*A+S[8+T]),f[y+3+T]=C[_+T]/255;h[w++]=Math.max(t*1e-6,(x>0?1.5:g)*b/P),y+=6}}}return{seeds:f,stereoRadii:h}}function Nt(e){return e.width>ce*2&&e.height>ce*2}function er(e,a){if(e.length<=X.length||!a.length)return;const i=[];for(let o=0;o<e.length;o++){const n=mn(e[o]);if(!n)return;i.push({index:o,camera:n,center:ft(n)})}const t=Ut(a,i);if(t===void 0)return;const r=Dt(i,t);if(!r.length||r.length===e.length)return;const s=new Set;for(const o of r)for(const n of X)s.add(o[n].index);if(s.size!==e.length)return{indices:[...s].sort((o,n)=>o-n),extent:t,run(o,n,l){return Ft(o,{seeds:a,extent:t,poses:i,selected:r},n,l)}}}async function tr(e,a,i){i.throwIfAborted();const{views:t,seeds:r,extent:s}=a,o=[];if(t.length>=X.length&&r.length)for(let l=0;l<t.length;l++){if(!Nt(t[l]))continue;const{camera:c}=t[l];o.push({index:l,camera:c,center:ft(c)})}const n=Dt(o,s);return Ft(e,{seeds:r,extent:s,poses:o,selected:n},l=>t[l],i)}async function Ft(e,a,i,t){t.throwIfAborted(),performance.clearMeasures(yt);const{seeds:r,selected:s}=a;if(!s.length)return{seeds:r};const o=performance.now(),n=({index:S,center:I})=>({view:i(S),center:I}),l=s.map(({anchor:S,partner:I,witness:C,maxDepth:P})=>{const L=n(S),A=Math.floor((L.view.width-ce-1)/ce),m=Math.floor((L.view.height-ce-1)/ce);return{anchor:L,partner:n(I),witness:n(C),columns:A,rows:m,maxDepth:P}}),c=We(),p=Jn(l,c,e.limits.maxTextureArrayLayers);let f=0,h=0;for(const{columns:S,rows:I}of l)f=Math.max(f,S*I),h+=S*I;const{STORAGE:g,COPY_DST:d,COPY_SRC:y,MAP_READ:w,UNIFORM:v}=GPUBufferUsage,k=e.createBuffer({label:"Stereo readback",size:h*4,usage:w|d}),z=[];function R(){for(const S of z)S.destroy();z.length=0}function B(S,I,C){const P=e.createBuffer({label:S,size:I,usage:C});return z.push(P),P}try{const S=e.createTexture({label:"Stereo photos",format:"rgba8unorm",usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST,size:[p.width,p.height,p.layers]});z.push(S);const I=e.createTexture({label:"Stereo luma",format:"r16float",usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.RENDER_ATTACHMENT,size:[p.width,p.height,p.layers]});z.push(I);const C=ke*4,P=e.limits.minUniformBufferOffsetAlignment||256,L=Math.ceil(C/P)*P,A=B("Stereo cameras",l.length*L,v|d),m=B("Stereo sparse points",r.byteLength,g|d),x=B("Sparse coverage",f*4,g|d),u=B("Stereo depth and disparity",f*8,g|d),b=B("Stereo depth samples",h*4,g|y),_=B("Stereo forward candidates",f*20,g),T=B("Stereo candidate count",4,g|d),O=B("Stereo backward indirect",12,g|GPUBufferUsage.INDIRECT),G=[{buffer:A,size:C},S.createView({dimension:"2d-array"}),e.createSampler({magFilter:"linear",minFilter:"linear"}),{buffer:m},{buffer:x},{buffer:u},{buffer:b},I.createView({dimension:"2d-array"}),{buffer:_},{buffer:T},{buffer:O},{buffer:T},{buffer:_}],M=e.createShaderModule({label:"Calibrated stereo",code:`const STRIDE = ${ce}u;
${Yn}`}),E=e.createShaderModule({label:"Stereo luma convert",code:$n}),U=e.createBindGroupLayout({entries:[{binding:0,visibility:GPUShaderStage.FRAGMENT,texture:{viewDimension:"2d"}}]}),Q=e.createRenderPipelineAsync({label:"convertLuma",layout:e.createPipelineLayout({bindGroupLayouts:[U]}),vertex:{module:E,entryPoint:"convertLumaVS"},fragment:{module:E,entryPoint:"convertLumaFS",targets:[{format:"r16float"}]},primitive:{topology:"triangle-list"}}),J=Array.from({length:p.layers},(Z,se)=>e.createBindGroup({layout:U,entries:[{binding:0,resource:S.createView({dimension:"2d",baseArrayLayer:se,arrayLayerCount:1})}]})),j=Array.from({length:p.layers},(Z,se)=>I.createView({dimension:"2d",baseArrayLayer:se,arrayLayerCount:1}));async function D(Z,...se){const fe=GPUShaderStage.COMPUTE,pe=se.includes(0),ze=e.createBindGroupLayout({entries:se.map(N=>N===0?{binding:N,visibility:fe,buffer:{type:"uniform",hasDynamicOffset:!0}}:N===1||N===7?{binding:N,visibility:fe,texture:{viewDimension:"2d-array"}}:N===2?{binding:N,visibility:fe,sampler:{type:"filtering"}}:{binding:N,visibility:fe,buffer:{type:N===3||N===11||N===12?"read-only-storage":"storage"}})}),oe=await e.createComputePipelineAsync({label:Z,layout:e.createPipelineLayout({bindGroupLayouts:[ze]}),compute:{module:M,entryPoint:Z}});t.throwIfAborted();const re=e.createBindGroup({layout:ze,entries:se.map(N=>({binding:N,resource:G[N]}))});return{dispatch(N,ae,q,le=1){N.setPipeline(oe),pe?N.setBindGroup(0,re,[ae]):N.setBindGroup(0,re),N.dispatchWorkgroups(q,le)},dispatchIndirect(N,ae,q){N.setPipeline(oe),pe?N.setBindGroup(0,re,[ae]):N.setBindGroup(0,re),N.dispatchWorkgroupsIndirect(q,0)}}}const[K,H,ee,ve,ye,F]=await ie(Promise.all([Q,D("projectSparse",0,3,4),D("matchForward",0,1,2,5,7,8,9),D("prepareBackward",10,11),D("matchBackward",0,2,5,7,11,12),D("selectDepth",0,1,2,4,5,6)]),t);t.throwIfAborted();const W=new ArrayBuffer(l.length*L),Y=Kn(a),$=e.queue;$.writeBuffer(m,0,r.buffer,r.byteOffset,r.byteLength);let Oe=0;for(let Z=0;Z<l.length;Z++){const se=l[Z],{columns:fe,rows:pe,maxDepth:ze}=se,oe=Z*L,re=new Float32Array(W,oe,ke),N=new Uint32Array(W,oe,ke);re.set(Y,X.length*nt);for(let ae=0;ae<X.length;ae++){const{layer:q}=p.uses[Z*X.length+ae],{center:le,view:{width:we,height:me,camera:ue}}=se[X[ae]],xe=ae*nt;re.set(ue,xe);for(let Se=0;Se<3;Se++)re[xe+4*Se+3]=le[Se];re[xe+16]=we,re[xe+17]=me,N[xe+18]=q}N[ke-4]=fe,N[ke-3]=pe,N[ke-2]=Oe,re[ke-1]=ze,Oe+=fe*pe}$.writeBuffer(A,0,W);const Ye=Math.min(c,4*X.length*p.layerBytes);let te=0,be=0,Be=0,ne=0,V,de;const Ie=new Set,Ce=[],Ve=(Z=!1)=>{V&&(Z&&V.copyBufferToBuffer(b,0,k,0,b.size),$.submit([V.finish()]),V=void 0,Ie.clear())};for(let Z=0;Z<l.length;Z++){t.throwIfAborted();const se=l[Z],{columns:fe,rows:pe,maxDepth:ze}=se,oe=Z*L;let re=!1;for(let q=0;q<X.length;q++){const{layer:le,upload:we}=p.uses[Z*X.length+q];if(we&&Ie.has(le)){re=!0;break}}re&&Ve();for(let q=0;q<X.length;q++){const{layer:le,upload:we}=p.uses[Z*X.length+q],{view:{width:me,height:ue,rgba:xe}}=se[X[q]];if(Ie.add(le),!we)continue;const Se=me*ue*4;if(te+Se>Ye){Ve(),de&&(await ie(de,t),t.throwIfAborted());const dt=$.onSubmittedWorkDone();dt.catch(()=>{}),de=dt,te=0,ne++}$.writeTexture({texture:S,origin:[0,0,le]},xe.buffer,{offset:xe.byteOffset,bytesPerRow:me*4},[me,ue]),Ce.push({layer:le,width:me,height:ue}),te+=Se,be+=Se,Be++}if(V??=e.createCommandEncoder({label:"Stereo batch"}),Ce.length){for(let q=0;q<Ce.length;q++){const{layer:le,width:we,height:me}=Ce[q],ue=V.beginRenderPass({label:"Convert stereo luma",colorAttachments:[{view:j[le],loadOp:"clear",clearValue:{r:0,g:0,b:0,a:0},storeOp:"store"}]});ue.setPipeline(K),ue.setBindGroup(0,J[le]),ue.setViewport(0,0,we,me,0,1),ue.setScissorRect(0,0,we,me),ue.draw(3),ue.end()}Ce.length=0}V.clearBuffer(x,0,fe*pe*4);const N=Math.ceil(fe/8),ae=Math.ceil(pe/8);if(ze===0){V.clearBuffer(u,0,fe*pe*8);const q=V.beginComputePass();H.dispatch(q,oe,Math.ceil(r.length/768)),F.dispatch(q,oe,N,ae),q.end()}else{V.clearBuffer(T,0,4);const q=V.beginComputePass();H.dispatch(q,oe,Math.ceil(r.length/768)),ee.dispatch(q,oe,N,ae),ve.dispatch(q,oe,1),ye.dispatchIndirect(q,oe,O),F.dispatch(q,oe,N,ae),q.end()}}Ve(!0),await ie(k.mapAsync(GPUMapMode.READ),t),t.throwIfAborted(),R();const $t=await Qn(r,l,new Float32Array(k.getMappedRange()),a.extent,t);return t.throwIfAborted(),performance.measure(yt,{start:o,detail:{triplets:l.length,uniquePhotos:p.uniquePhotos,uploads:Be,uploadedBytes:be,fences:ne,layers:p.layers,textureBytes:p.layers*p.layerBytes}}),$t}finally{k.destroy(),R()}}const xt="colmap-gaussian-photos",at="Load the registered photos with the reconstruction or provide an image mapping.";async function nr(e,a,i){async function t(o){let n=0,l=0;for(const c of e.images.values())a.isImageKnownMissing(c.name)||o(c,l++),++n%8192===0&&(await ot(),i.throwIfAborted());return l}const r=[],s=await t((o,n)=>{n<Ue&&r.push(o)});if(!s)throw new Error(at);if(s>Ue){let o=0,n=0;await t((l,c)=>{c===n&&(r[o++]=l,o<Ue&&(n=Te(o,s,Ue)))})}return r}function rr(e,a,i){return kn(e,a,i,{onMessage:(t,r,s)=>{"error"in t?s(new Error(t.error)):r(t)},onMessageError:(t,r)=>r(new Error("Unable to receive the decoded photo.")),onError:(t,r)=>r(new Error(t.message||"Unable to start the photo decoder worker."))})}function ar(e,a){const i=a.slice();let t=0;for(let r=0;r<e;r++)r===a[t]?t++:i.push(r);return i}async function ir(e,a,i,t=Bt.maxImageSize,r){const s=Xe.getState(),{wasmReconstruction:o,loadedFiles:n,sceneVfs:l,mediaLayer:c}=s,p=pt(),f=Qt(),h=new AbortController,g=Ze([a,h.signal]);function d(){const v=Xe.getState(),k=pt();(v.reconstruction!==e||v.wasmReconstruction!==o||v.mediaLayer!==p.mediaLayer||!nn(p,k)||rn(o)&&o.reconstruction!==e)&&h.abort(new DOMException("Training cancelled or reconstruction changed.","AbortError"))}function y(){d(),g.throwIfAborted()}const w=Xe.subscribe(d);try{let v=function(){M?.abort(),U=void 0},k=function(){ee?.resolve(),ee=void 0},z=function(){const F=x&&K<S.length,W=D;for(;D<K;){const Y=F?D:x?.[D]??D;if(!u[Y])break;D++,!F&&(O(D),y(),D===m?.indices.length&&!M.signal.aborted&&(E=Q()))}if(D===K&&K<S.length)throw H;(D!==W||F)&&k()};if(y(),bn(),!e.images.size)throw new Error("Training needs registered camera poses. Load a COLMAP reconstruction.");if(!f.hasImages())throw new Error(at);f.hasMasks?.()&&en.getState().addNotification("warning","Active photo masks detected, but 3DGS training does not mask the loss yet. Masked regions will be trained as part of the scene."),i({stage:"Reading sparse points",completed:0,total:1});const R=await Xn(e,o,g);performance.clearMeasures(xt);const B=performance.now(),S=await nr(e,f,g),I=Math.floor(We()/(4*S.length)),P=(n?.cameraImport??n?.nativeMedia)?.source.kind??f.getSourceType(),A=!n?.videoFrames&&(P==="local"||P===null&&!!l)?await ie(gn(S,e.cameras,I,t),g):Math.min(4,S.length);y();const m=r&&A>1?er(S,R):void 0,x=m&&ar(S.length,m.indices),u=new Array(S.length),b=[],_=new Map,T=S.length===e.images.size?"Preparing photos":`Preparing ${S.length} of ${e.images.size} photos`,O=F=>i({stage:T,completed:F,total:S.length,splats:R.length/6});async function G(F,W){y();const{name:Y,cameraId:$,qvec:Oe,tvec:Ye}=S[F],te=e.cameras.get($);if(!te)throw new Error(`Registered photo “${Y}” refers to missing camera ${$}. Check the reconstruction.`);if(te.width>0&&te.height>0&&wn(c,Y))try{const ne=`${$}:${te.width}x${te.height}`;let V=_.get(ne);V||(V=hn(te,{width:te.width,height:te.height},I,t),_.set(ne,V));const de=xn(c,Y,V.width,V.height,te.width,te.height);if(de){const Ie=new Uint8ClampedArray(de.buffer,de.byteOffset,de.byteLength);return{width:V.width,height:V.height,camera:yn(S[F],V),rgba:vn(V,Ie)}}}catch{}const be=Ze([g,tn(9e4)]);let Be;try{const ne=await ie(f.getOriginalImage(Y,{priority:"metric",signal:be,maxBytes:mt,onError:de=>{Be=de.message}}),be);if(y(),be.throwIfAborted(),!ne)throw new Error(Be??at);if(ne.size>mt)throw new Error("Photo exceeds 64 MiB. Downsample it without cropping.");const V=b[W]??=new Worker(new URL("/v0.27.5/assets/trainingPhoto.worker-C5x5VGb8.js",import.meta.url),{type:"module",name:"training-photos"});return await rr(V,{file:ne,camera:te,qvec:Oe,tvec:Ye,maxPixels:I,maxImageSize:t},be)}catch(ne){y();const V=be.aborted?"Reading the photo timed out. Check the photo source.":ne instanceof Error?ne.message:String(ne);throw new Error(`Cannot prepare registered photo “${Y}”. ${V}`,{cause:ne})}}const M=m&&new AbortController;let E,U;async function Q(){const F=Ze([g,M.signal]);try{const W=await ie(r,F);F.throwIfAborted();const Y=await m.run(W,$=>u[$],F);F.aborted||(U=Y)}catch(W){F.aborted||h.abort(W)}}const J=A===1?1:2*A;let j=0,D=0,K=S.length,H,ee;async function ve(F){for(;j<S.length;){const W=x?.[j]??j;if(W>=K)return;if((K<S.length?W:j)>=D+J){await(ee??=Promise.withResolvers()).promise,y();continue}j++;try{const $=await G(W,F);u[W]=$,m&&!Nt($)&&v()}catch($){y(),W<K&&(m&&K===S.length&&(j=Math.max(j,m.indices.length),D=0),K=W,H=$),v(),b[F]?.terminate(),b[F]=void 0}y(),z()}}O(0);try{await Promise.all(Array.from({length:A},(Y,$)=>ve($))),y();let F=0,W=0;for(const Y of u)Y.width*Y.height>F*W&&(F=Y.width,W=Y.height);performance.measure(xt,{start:B,detail:{workers:b.length,views:u.length,width:F,height:W}})}finally{k();for(const F of b)F?.terminate()}const ye={seeds:R,extent:m?.extent??Zn(R,u),views:u};if(!r)return ye;if(!U&&(i({stage:"Matching stereo views",completed:0,total:1,splats:R.length/6}),y(),E&&await ie(E,g),y(),!U)){const F=await ie(r,g);y(),U=await ie(tr(F,ye,g),g)}return y(),Object.assign(ye,U)}finally{Sn(),w(),h.abort()}}const sr=`struct FilterCamera {
  rowX: vec4f,
  rowY: vec4f,
  rowZ: vec4f,
  slopes: vec4f,
  invFocal: vec4f, // x = 1 / max(fx, fy)
}

override sigmaScale: f32;
@group(0) @binding(0) var<storage, read> cameras: array<FilterCamera>;
@group(0) @binding(1) var<storage, read_write> params: array<Gaussian>;
@group(0) @binding(2) var<uniform> frame: Frame;

// Cooperative workgroup camera tile: 128 cameras * 80 B = 10,240 B shared memory.
var<workgroup> cameraTile: array<FilterCamera, PROJECTION_GROUP>;

@compute @workgroup_size(PROJECTION_GROUP)
fn smoothGaussians(@builtin(global_invocation_id) id: vec3u,
                   @builtin(local_invocation_index) lane: u32) {
  let isLive = id.x < frame.count;
  var point = vec4f(0.0, 0.0, 0.0, 1.0);
  if (isLive) { point = vec4f(params[id.x].position.xyz, 1.0); }
  let total = arrayLength(&cameras);
  // Every lane in a wave visits the same camera. Reject worse z/f before
  // checking its frustum; an unseen splat needs no smoothing.
  var nearest = 1e30;
  for (var base = 0u; base < total; base += PROJECTION_GROUP) {
    let tileCount = min(PROJECTION_GROUP, total - base);
    if (lane < tileCount) {
      cameraTile[lane] = cameras[base + lane];
    }
    workgroupBarrier();
    if (isLive) {
      for (var i = 0u; i < tileCount; i++) {
        let cam = cameraTile[i];
        let z = dot(cam.rowZ, point);
        if (z < 0.1) { continue; }
        let scaled = z * cam.invFocal.x;
        if (scaled >= nearest) { continue; }
        let xy = vec2f(dot(cam.rowX, point), dot(cam.rowY, point));
        let bounds = z * cam.slopes;
        if (all(xy >= bounds.xy) && all(xy <= bounds.zw)) { nearest = scaled; }
      }
    }
    if (base + PROJECTION_GROUP < total) { workgroupBarrier(); }
  }
  if (isLive) {
    params[id.x].scale.w = select(0.0, nearest * sigmaScale, nearest < 1e30);
  }
}
`,St=20;async function or({device:e,frame:a,params:i,createBuffer:t},r){const s=t({label:"Training camera frusta",size:r.length*St*4,usage:GPUBufferUsage.STORAGE,mappedAtCreation:!0}),o=new Float32Array(s.getMappedRange());for(let g=0;g<r.length;g++){const{camera:d,width:y,height:w}=r[g],v=St*g;for(let S=0;S<12;S++)o[v+S]=d[S];const k=d[12],z=d[13],R=d[14],B=d[15];o[v+12]=(-.15*y-R)/k,o[v+13]=(-.15*w-B)/z,o[v+14]=(1.15*y-R)/k,o[v+15]=(1.15*w-B)/z,o[v+16]=1/Math.max(k,z)}s.unmap();const n="3D Gaussian camera filter",l=[{binding:0,buffer:s,type:"read-only-storage"},{binding:1,buffer:i,type:"storage"},{binding:2,buffer:a,type:"uniform",dynamic:!0,size:he}],c=e.createShaderModule({label:n,code:`${Ae}
${sr}`}),p=await ut(e,c,"smoothGaussians",l,a,{sigmaScale:Math.sqrt(.2)},n),f=(g,d,y)=>{p(g,y),Le(g,d)},h=((g,d)=>{const y=g.beginComputePass({label:n});f(y,d),y.end()});return h.dispatchInPass=f,h}async function cr(e,a,i,t,r=!1){if(i.throwIfAborted(),e.length<=4096*6||typeof Worker>"u")return En(e,a,t);const s=new Worker(new URL("/v0.27.5/assets/seed.worker-Bl4bQAvd.js",import.meta.url),{type:"module",name:"gaussian-seeds"});try{const{promise:o,resolve:n,reject:l}=Promise.withResolvers();s.onmessage=({data:p})=>n(p),s.onerror=p=>l(new Error(p.message||"Could not initialize Gaussians.")),s.onmessageerror=()=>l(new Error("Could not receive Gaussian seeds."));const c=[];return r&&(e.buffer instanceof ArrayBuffer&&e.byteOffset===0&&e.byteLength===e.buffer.byteLength&&c.push(e.buffer),t?.buffer instanceof ArrayBuffer&&t.byteOffset===0&&t.byteLength===t.buffer.byteLength&&c.push(t.buffer)),s.postMessage({seeds:e,extent:a,stereoRadii:t},c),await ie(o,i)}finally{s.terminate()}}new Uint8Array(new Uint16Array([1]).buffer)[0];const $e=Math.floor(8*1024*1024/Re);function lr(e){const a=globalThis.navigator?.hardwareConcurrency,i=Number.isFinite(a)&&a>0?Math.floor(a):1;return Math.min(e,Math.min(4,Math.max(1,i-1)))}function ur({device:e,params:a,bands:i},t,r,s){const o=e.createCommandEncoder({label:"Read Gaussian parameter planes"}),n=s*_e;return o.copyBufferToBuffer(a,r*_e,t,0,n),o.copyBufferToBuffer(i,r*Pe,t,n,s*Pe),e.queue.submit([o.finish()]),t.mapAsync(GPUMapMode.READ,0,s*Re)}async function fr(e,a,i,t){if(i.throwIfAborted(),!Number.isInteger(a)||a<1||a*_e>e.params.size||a*Pe>e.bands.size)throw new Error("Invalid Gaussian count for PLY export.");const r=Math.ceil(a/$e),s=lr(r),o=Math.min(a,$e)*Re,n=e.device.createBuffer({label:"Gaussian PLY readback",size:o,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ});async function l(A){const m=Math.min($e,a-A);return await ur(e,n,A,m),m}const c=[],p=new Array(r),f=[],h=[],g=new Set;let d=1/0,y=1/0,w=1/0,v=-1/0,k=-1/0,z=-1/0,R,B,S=!1;const I=!!t;function C(){R?.resolve(),R=void 0}function P(A){S||(S=!0,B=A),C()}function L(A,m,x,u){const b=new Float32Array(x,0,u/4),{promise:_,resolve:T,reject:O}=Promise.withResolvers();A.onmessage=({data:M})=>T(M),A.onerror=M=>{M.preventDefault(),O(new Error(M.message||"Could not encode Gaussian PLY."))},A.onmessageerror=()=>O(new Error("Could not receive Gaussian PLY.")),A.postMessage({index:m,params:b,computeBounds:I},[x]);const G=_.then(M=>{p[M.index]=M.blob,M.bounds&&(M.bounds[0]<d&&(d=M.bounds[0]),M.bounds[1]<y&&(y=M.bounds[1]),M.bounds[2]<w&&(w=M.bounds[2]),M.bounds[3]>v&&(v=M.bounds[3]),M.bounds[4]>k&&(k=M.bounds[4]),M.bounds[5]>z&&(z=M.bounds[5])),f.push(M.buffer),h.push(A),C()},M=>{P(M)}).finally(()=>{g.delete(G)});g.add(G)}try{for(let u=0;u<s;u++){const b=new Worker(new URL("/v0.27.5/assets/plyExport.worker-C8aiQk00.js",import.meta.url),{type:"module",name:"gaussian-ply"});c.push(b),h.push(b)}let A=l(0);A.catch(()=>{});let m=0;for(let u=0;u<r;u++){const b=await ie(A,i);if(i.throwIfAborted(),S)throw B;const _=b*Re,T=f.pop()??new ArrayBuffer(o),O=new Float32Array(T,0,_/4),G=new Float32Array(n.getMappedRange(0,_));for(O.set(G),n.unmap(),m+=b,m<a&&(A=l(m),A.catch(()=>{}));!h.length&&!S;)await ie((R??=Promise.withResolvers()).promise,i),i.throwIfAborted();if(S)throw B;L(h.pop(),u,T,_)}if(g.size&&(await ie(Promise.all(g),i),i.throwIfAborted()),S)throw B;if(t&&Number.isFinite(d)){const u=[d,y,w],b=[v,k,z],_=[(d+v)*.5,(y+k)*.5,(w+z)*.5],T=Math.max(v-d,k-y,z-w);t({min:u,max:b,center:_,size:T})}const x=an(je);return new File([x.header(a),...p],`trained-${crypto.randomUUID()}.ply`,{type:"application/octet-stream"})}finally{C();for(const A of c)A.terminate();n.destroy()}}const dr=`// The viewer reads four vec4s per Gaussian, then a separate tightly packed
// array of RGB coefficients for the eight nonconstant degree-two SH bases.
struct ViewerGaussian {
  position: vec4f,
  scale: vec4f,
  rotation: vec4f,
  sh0: vec4f,
}

const SH_C0 = 0.2820947918;
@group(0) @binding(0) var<storage, read> params: array<Gaussian>;
@group(0) @binding(1) var<storage, read> bands: array<Bands>;
@group(0) @binding(2) var<storage, read_write> splats: array<ViewerGaussian>;
@group(0) @binding(3) var<storage, read_write> sh: array<array<vec4f, 6>>;

fn packCore(i: u32) {
  let g = params[i];

  // Bake only the world-space mip filter, as in the final PLY. The viewer
  // applies its own screen-space blur and corresponding opacity correction.
  let s = exp(g.scale.xyz);
  var sigma = s;
  var mass = 1.0;
  if (g.scale.w != 0.0) {
    sigma = sqrt(s * s + vec3f(g.scale.w * g.scale.w));
    let ratio = s / sigma;
    mass = ratio.x * ratio.y * ratio.z;
  }
  let alpha = mass / (1.0 + exp(-g.position.w));
  let dc = (g.color.xyz - vec3f(0.5)) / SH_C0;
  splats[i] = ViewerGaussian(vec4f(g.position.xyz, alpha), vec4f(sigma, 0.0),
                            normalize(g.rotation), vec4f(dc, 0.0));
}

@compute @workgroup_size(PREVIEW_GROUP)
fn packPreview(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= arrayLength(&params)) { return; }
  packCore(i);
  // Training SH2 bands are already tightly packed in viewer layout (96 B).
  sh[i] = bands[i];
}

@compute @workgroup_size(PREVIEW_GROUP)
fn packPreviewCore(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= arrayLength(&params)) { return; }
  packCore(i);
}
`,qt=128;function pr({seeds:e,extent:a}){const i=[1/0,1/0,1/0],t=[-1/0,-1/0,-1/0];for(let n=0;n<e.length;n+=6)for(let l=0;l<3;l++){const c=e[n+l];i[l]=Math.min(i[l],c),t[l]=Math.max(t[l],c)}const r=[0,0,0],s=a*.1;let o=0;for(let n=0;n<3;n++)r[n]=(i[n]+t[n])*.5,i[n]-=s,t[n]+=s,o=Math.max(o,t[n]-i[n]);return{min:i,max:t,center:r,size:o}}async function jt(e){const a="Gaussian training preview",i=e.createShaderModule({label:a,code:`${Ae}
const PREVIEW_GROUP = ${qt}u;
${dr}`}),[t,r]=await Promise.all([e.createComputePipelineAsync({label:a,layout:"auto",compute:{module:i,entryPoint:"packPreview"}}),e.createComputePipelineAsync({label:`${a} (core)`,layout:"auto",compute:{module:i,entryPoint:"packPreviewCore"}})]);return{full:t,core:r}}async function mr(e,a,i,t){const{device:r,params:s,bands:o}=e;i.throwIfAborted();const n=sn({count:e.capacity,shDegree:je});on(r,n);const l="Gaussian training preview",c=t??await jt(r);i.throwIfAborted();const p=`training:${crypto.randomUUID()}`,f=r.createBuffer({label:"Preview Gaussians",size:n.gaussianBufferBytes,usage:GPUBufferUsage.STORAGE});let h;try{h=r.createBuffer({label:"Preview SH2",size:n.shBufferBytes,usage:GPUBufferUsage.STORAGE})}catch(v){throw f.destroy(),v}const g=new cn({sceneId:p,device:r,shDegree:je,bounds:a,gaussianBuffer:f,shBuffer:h},i);let d,y;function w(v,k,z=!0){i.throwIfAborted(),g.scene?.count!==v&&(d=void 0,y=void 0);const R=z?c.full:c.core;let B=z?d:y;B||(B=r.createBindGroup({label:l,layout:R.getBindGroupLayout(0),entries:z?[{binding:0,resource:{buffer:s,size:v*_e}},{binding:1,resource:{buffer:o,size:v*Pe}},{binding:2,resource:{buffer:f}},{binding:3,resource:{buffer:h}}]:[{binding:0,resource:{buffer:s,size:v*_e}},{binding:2,resource:{buffer:f}}]}),z?d=B:y=B);const S=r.createCommandEncoder({label:l}),I=S.beginComputePass({label:l});I.setPipeline(R),I.setBindGroup(0,B),I.dispatchWorkgroups(Math.ceil(v/qt)),I.end(),r.queue.submit([S.finish()]),g.publish(v,k)}return{pack:w,retain:(v,k)=>g.retain(v,void 0,k),dispose:g.dispose}}const Ht=`// Each u32 stores the high halves of two floats: first moment in bits
// 31..16, second in 15..0. Arithmetic, parameters and gradients stay f32.
struct Moments {
  position: vec4u,
  scale: vec4u,
  rotation: vec4u,
  color: vec4u,
}

// Tightly packed BF16 moments matching Bands (96 B): 6 vec4u slots.
alias BandMoments = array<vec4u, 6>;

struct History {
  absGradient: f32,
  views: u32,
  blend: f32,
  updates: u32, // last materialized global Adam step; zero for fresh moments
  total: u32,
  high: u32,
  low: u32,
  etaX: f32,
  etaY: f32,
  etaZ: f32,
}

// Same 16 words as raster's atomic Gradient. Only raster needs atomics;
// projection and Adam can clear and load the record in aligned vectors.
struct PackedGradient {
  centerConic: vec4i, // center.xy, conic.xy
  conicRgb: vec4i,    // conic.z, rgb
  peakStats: vec4i,   // peak, abs(center.xy), blend
  carries: vec4i,     // one signed carry triple per three low words
}

struct AdamRates {
  position: f32,
  scale: f32,
  rotation: f32,
  opacity: f32,
  color: f32,
  rest: f32,
  epsilon: f32,
  bounds: vec2f,
}

struct Coast {
  decayM: f32,
  decayV: f32,
  floorFactor: f32,
  pad: f32,
  rates: AdamRates,
}

@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var<storage, read_write> gaussians: array<Gaussian>;
@group(0) @binding(2) var<storage, read_write> projected: array<Projected>;
@group(0) @binding(3) var<storage, read_write> derivatives: array<PackedGradient>;
@group(0) @binding(4) var<storage, read_write> moments: array<Moments>;
@group(0) @binding(5) var<storage, read_write> history: array<History>;
@group(0) @binding(13) var<storage, read_write> bands: array<Bands>;
@group(0) @binding(14) var<storage, read_write> bandMoments: array<BandMoments>;
@group(0) @binding(15) var<storage, read_write> coastTable: array<Coast, 99>;

const SH_C0 = 0.2820947918;
const SH_C1 = 0.4886025119;
const SH_XY = 1.0925484306;
const SH_ZZ = 0.3153915653;
const MIN_SCALE = 1e-6;
const MAX_SCALE = 16.0;
const PIXEL_VARIANCE = 0.3;
const INV_FIXED = 1.0 / 16384.0;

fn gradientScale() -> f32 {
  let samples = (vec2u(frame.width, frame.height) + vec2u(1u)) / 2u;
  return INV_FIXED / f32(samples.x * samples.y);
}

// Bias all three base-1024 digits together before separating them: a
// negative carry can borrow from its neighbor in the stored sum.
fn unpackTriple(low: vec3i, high: i32) -> vec3f {
  let biased = high + 512 * (1 + 1024 + 1024 * 1024);
  let carry = ((vec3i(biased) >> vec3u(0u, 10u, 20u)) & vec3i(1023)) - vec3i(512);
  return vec3f(low) + vec3f(carry) * 4294967296.0;
}

// AbsGS sums unsigned x and y derivatives separately, then takes the
// norm in normalized screen coordinates, not in pixels.
fn screenNorm(sums: vec2f) -> f32 {
  let screen = vec2f(f32(frame.width), f32(frame.height));
  return length(sums * screen) * (0.5 * gradientScale());
}

fn absScreenGradient(i: u32) -> f32 {
  let stats = unpackTriple(derivatives[i].peakStats.yzw, derivatives[i].carries.w);
  return screenNorm(stats.xy);
}

fn opacity(logit: f32) -> f32 {
  return 1.0 / (1.0 + exp(-logit));
}

// The columns are the three principal axes in world space. q is unit wxyz.
fn axes(q: vec4f) -> mat3x3f {
  let xx = 2.0 * q.y * q.yzw;
  let yy = 2.0 * q.z * q.zw;
  let zz = 2.0 * q.w * q.w;
  let w = 2.0 * q.x * q.yzw;
  return mat3x3f(
    vec3f(1.0 - yy.x - zz, xx.y + w.z, xx.z - w.y),
    vec3f(xx.y - w.z, 1.0 - xx.x - zz, yy.y + w.x),
    vec3f(xx.z + w.y, yy.y - w.x, 1.0 - xx.x - yy.x),
  );
}

fn cameraToPoint(point: vec3f) -> vec3f {
  // COLMAP's camera origin in world coordinates is -R^T t.
  return point + (frame.row0.xyz * frame.row0.w + frame.row1.xyz * frame.row1.w
    + frame.row2.xyz * frame.row2.w);
}

struct Appearance {
  rgb: vec3f,
  invDistance: f32,
  direction: vec3f,
  band1: vec3f,
  band2: vec4f,
  last: f32,
}

// Real SH in viewer order. Only the DC term is stored as RGB rather
// than as a coefficient. Leave inactive bands entirely out of the pass.
// Takes a pre-loaded local Bands copy so updateGaussians loads bands[i] once.
fn appearance(i: u32, sh: Bands) -> Appearance {
  var a: Appearance;
  a.rgb = gaussians[i].color.xyz;
  if (frame.maxShDegree < 1u || frame.step < frame.sh1Start) { return a; }

  let ray = cameraToPoint(gaussians[i].position.xyz);
  a.invDistance = inverseSqrt(dot(ray, ray));
  let n = ray * a.invDistance;
  a.direction = n;
  let b = SH_C1 * vec3f(-n.y, n.z, -n.x);
  a.band1 = b;
  let b0 = sh[0];
  let b1 = sh[1];
  let b2 = sh[2];
  let sh1 = b0.xyz;
  let sh2 = vec3f(b0.w, b1.xy);
  let sh3 = vec3f(b1.zw, b2.x);
  a.rgb += b.x * sh1 + b.y * sh2 + b.z * sh3;
  if (frame.maxShDegree < 2u || frame.step < frame.sh2Start) { return a; }

  let b3 = sh[3];
  let b4 = sh[4];
  let b5 = sh[5];
  let sh4 = b2.yzw;
  let sh5 = b3.xyz;
  let sh6 = vec3f(b3.w, b4.xy);
  let sh7 = vec3f(b4.zw, b5.x);
  let sh8 = b5.yzw;
  let c = vec4f(SH_XY * n.x * n.y, -SH_XY * n.y * n.z,
                SH_ZZ * (3.0 * n.z * n.z - 1.0), -SH_XY * n.x * n.z);
  a.band2 = c;
  a.last = (0.5 * SH_XY) * (n.x * n.x - n.y * n.y);
  a.rgb += c.x * sh4 + c.y * sh5 + c.z * sh6 + c.w * sh7 + a.last * sh8;
  return a;
}

// Lightweight color-only SH evaluation for projectGaussians (avoids initializing Appearance).
fn evalColor(i: u32) -> vec3f {
  var rgb = gaussians[i].color.xyz;
  if (frame.maxShDegree < 1u || frame.step < frame.sh1Start) { return rgb; }

  let ray = cameraToPoint(gaussians[i].position.xyz);
  let n = ray * inverseSqrt(dot(ray, ray));
  let b = SH_C1 * vec3f(-n.y, n.z, -n.x);
  let b0 = bands[i][0];
  let b1 = bands[i][1];
  let b2 = bands[i][2];
  let sh1 = b0.xyz;
  let sh2 = vec3f(b0.w, b1.xy);
  let sh3 = vec3f(b1.zw, b2.x);
  rgb += b.x * sh1 + b.y * sh2 + b.z * sh3;
  if (frame.maxShDegree < 2u || frame.step < frame.sh2Start) { return rgb; }

  let b3 = bands[i][3];
  let b4 = bands[i][4];
  let b5 = bands[i][5];
  let sh4 = b2.yzw;
  let sh5 = b3.xyz;
  let sh6 = vec3f(b3.w, b4.xy);
  let sh7 = vec3f(b4.zw, b5.x);
  let sh8 = b5.yzw;
  let c = vec4f(SH_XY * n.x * n.y, -SH_XY * n.y * n.z,
                SH_ZZ * (3.0 * n.z * n.z - 1.0), -SH_XY * n.x * n.z);
  let last = (0.5 * SH_XY) * (n.x * n.x - n.y * n.y);
  rgb += c.x * sh4 + c.y * sh5 + c.z * sh6 + c.w * sh7 + last * sh8;
  return rgb;
}

// The same coefficients also move the mean through the normalized ray.
fn viewGradient(sh: Bands, a: Appearance, dc: vec3f) -> vec3f {
  let n = a.direction;
  let b0 = sh[0];
  let b1 = sh[1];
  let b2 = sh[2];
  let sh1 = b0.xyz;
  let sh2 = vec3f(b0.w, b1.xy);
  let sh3 = vec3f(b1.zw, b2.x);
  var dn = SH_C1 * vec3f(-dot(dc, sh3), -dot(dc, sh1), dot(dc, sh2));
  if (frame.maxShDegree >= 2u && frame.step >= frame.sh2Start) {
    let b3 = sh[3];
    let b4 = sh[4];
    let b5 = sh[5];
    let xy = dot(dc, b2.yzw);
    let yz = dot(dc, b3.xyz);
    let zz = dot(dc, vec3f(b3.w, b4.xy));
    let xz = dot(dc, vec3f(b4.zw, b5.x));
    let diff = dot(dc, b5.yzw);
    dn += vec3f(SH_XY * (xy * n.y - xz * n.z + diff * n.x),
                SH_XY * (xy * n.x - yz * n.z - diff * n.y),
                6.0 * SH_ZZ * zz * n.z - SH_XY * (yz * n.y + xz * n.x));
  }
  return (dn - n * dot(n, dn)) * a.invDistance;
}

struct Jacobian {
  u: vec3f,
  v: vec3f,
}

fn jacobian(ray: vec2f, invZ: f32) -> Jacobian {
  let f = frame.intrinsics.xy * invZ;
  return Jacobian(f.x * (frame.row0.xyz - ray.x * frame.row2.xyz),
                  f.y * (frame.row1.xyz - ray.y * frame.row2.xyz));
}

struct Footprint {
  sigma: vec3f,
  ratio: vec3f,
  mip: vec3f,
  u: vec3f,
  v: vec3f,
  area: vec3f,
  det: f32,
  covariance: vec3f,
  blurredDet: f32,
}

// scale.w is the fixed world-space Mip filter for this optimization window.
// U = J R diag(sigma) has just two rows. det(U U^T) = |u × v|² avoids
// subtracting nearly equal products for large, thin ellipses.
fn footprint(j: Jacobian, r: mat3x3f, scale: vec4f) -> Footprint {
  let s = exp(scale.xyz);
  let sigma2 = s * s + scale.w * scale.w;
  let invSigma = select(vec3f(0.0), inverseSqrt(sigma2), sigma2 > vec3f(0.0));
  let sigma = sigma2 * invSigma;
  let ratio = s * invSigma;
  let mip = scale.w * invSigma;
  let u = (j.u * r) * sigma;
  let v = (j.v * r) * sigma;
  let area = cross(u, v);
  let det = dot(area, area);
  let raw = vec3f(dot(u, u), dot(u, v), dot(v, v));
  let cov = raw + vec3f(PIXEL_VARIANCE, 0.0, PIXEL_VARIANCE);
  let blurredDet = det + PIXEL_VARIANCE * (raw.x + raw.z + PIXEL_VARIANCE);
  return Footprint(sigma, ratio, mip, u, v, area, det, cov, blurredDet);
}

@compute @workgroup_size(PROJECTION_GROUP)
fn projectGaussians(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= frame.count) { return; }
  let p = gaussians[i].position;
  let point = vec4f(p.xyz, 1.0);
  let z = dot(frame.row2, point);
  // Match the viewer's near plane and 1.2 NDC cull margin.
  if (!(z >= 0.1)) {
    projected[i].center.z = 0.0;
    return;
  }
  let invZ = 1.0 / z;
  let ray = vec2f(dot(frame.row0, point), dot(frame.row1, point)) * invZ;
  let center = frame.intrinsics.xy * ray + frame.intrinsics.zw;
  let size = vec2f(f32(frame.width), f32(frame.height));
  if (!all(abs(center - 0.5 * size) <= 0.6 * size) || !(p.w >= -5.5373343)) {
    projected[i].center.z = 0.0;
    return;
  }

  let j = jacobian(ray, invZ);
  let r = axes(normalize(gaussians[i].rotation));
  let shape = footprint(j, r, gaussians[i].scale);
  let cov = shape.covariance;
  // Preserve integrated mass under both filters. Export bakes the world
  // filter into scale and opacity; the viewer applies the pixel filter.
  let mass = shape.ratio.x * shape.ratio.y * shape.ratio.z;
  let invSqrtDet = inverseSqrt(shape.blurredDet);
  let alpha = opacity(p.w) * mass * (sqrt(shape.det) * invSqrtDet);
  if (!(alpha > 1.0 / 255.0)) {
    projected[i].center.z = 0.0;
    return;
  }
  // Exact coordinate extrema of the alpha >= 1/255 ellipse, with a small
  // outward rounding margin for covariance inversion in single precision.
  let radius = sqrt((2.0 * log(255.0 * alpha)) * cov.xz) + vec2f(0.01);
  if (any(center + radius < vec2f(0.5)) || any(center - radius > size - vec2f(0.5))) {
    projected[i].center.z = 0.0;
    return;
  }
  // Only accepted splats can reach raster. Clear even fresh children here:
  // the last growth pass may have used these same bytes for vacancies.
  derivatives[i] = PackedGradient();
  // Store the subtraction-free lower-triangular Cholesky factor L of Q = L L^T.
  // Both cov.z and blurredDet are strictly positive (>= PIXEL_VARIANCE and its square).
  let invSqrtZ = inverseSqrt(cov.z);
  let lower = vec3f((cov.z * invSqrtZ) * invSqrtDet, (-cov.y * invSqrtZ) * invSqrtDet, invSqrtZ);
  let rgb = clamp(evalColor(i), vec3f(0.0), vec3f(1.0));
  projected[i] = Projected(vec4f(center, z, radius.x), vec4f(lower, radius.y), vec4f(rgb, alpha));
}

struct GeometryGradient {
  position: vec3f,
  scale: vec3f,
  rotation: vec4f,
}

fn geometryGradient(g: Gaussian, p: Projected, dCenter: vec2f, dConic: vec3f,
                    dLogPeak: f32) -> GeometryGradient {
  let invZ = 1.0 / p.center.z;
  let point = vec4f(g.position.xyz, 1.0);
  let ray = vec2f(dot(frame.row0, point), dot(frame.row1, point)) * invZ;
  let j = jacobian(ray, invZ);
  let invNorm = inverseSqrt(dot(g.rotation, g.rotation));
  let q = g.rotation * invNorm;
  let r = axes(q);
  let shape = footprint(j, r, g.scale);

  // Raster accumulates conic seeds in whitened coordinates, w = L^T d
  // for Q = L L^T. Thus the inverse-covariance adjoint gives -L H L^T
  // on covariance. Apply -2 L H L^T U; H.xy is half the packed xy seed.
  let l = p.conic.xyz;
  let x = l.x * shape.u + l.y * shape.v;
  let y = l.z * shape.v;
  let dx = -2.0 * dConic.x * x - dConic.y * y;
  let dy = -dConic.y * x - 2.0 * dConic.z * y;
  var du = l.x * dx;
  var dv = l.y * dx + l.z * dy;

  // d log(sqrt(det / blurredDet)) through the two rows. The cutoff on
  // compensated peak opacity guarantees det > 0 for any raster seed.
  let weight = dLogPeak * PIXEL_VARIANCE / shape.blurredDet;
  let coeff = (shape.covariance.x + shape.covariance.z - PIXEL_VARIANCE) / shape.det;
  du += weight * (coeff * cross(shape.v, shape.area) - shape.u);
  dv += weight * (coeff * cross(shape.area, shape.u) - shape.v);

  let dLogSigma = du * shape.u + dv * shape.v;
  // d log(sigma)/d log(s) = (s/sigma)². The other term differentiates
  // the 3D peak correction prod(s/sigma); the filter itself is fixed.
  let mip = shape.mip;
  let dLogScale = shape.ratio * shape.ratio * dLogSigma + mip * mip * dLogPeak;
  let dJu = r * (shape.sigma * du);
  let dJv = r * (shape.sigma * dv);

  // Each perspective row has Hessian -(J_i^T R_z + R_z^T J_i) / z.
  // Sum dJ_i·J_i = sum dLogSigma, before differentiating the 3D filter.
  let rz = frame.row2.xyz;
  let dPosition = j.u * (dCenter.x - dot(dJu, rz) * invZ)
    + j.v * (dCenter.y - dot(dJv, rz) * invZ) - rz * (dot(dLogSigma, vec3f(1.0)) * invZ);

  // For a world-space infinitesimal rotation ω, δR = [ω]x R. Convert its
  // torque to the tangent of the normalized scalar-first quaternion.
  let torque = cross(dJu, j.u) + cross(dJv, j.v);
  let dRotation = (2.0 * invNorm) * vec4f(-dot(torque, q.yzw), q.x * torque + cross(torque, q.yzw));
  return GeometryGradient(dPosition, dLogScale, dRotation);
}

struct AdamStep {
  value: vec4f,
  packed: vec4u,
}

// BF16 keeps f32's exponent range for both moments. Round stochastically:
// nearest rounding alone would lose the 0.001 decay of the second moment.
fn packMoments(m: vec4f, v: vec4f, seed: u32) -> vec4u {
  var bits = vec4u(seed) + vec4u(0u, 1u, 2u, 3u);
  bits = (bits ^ (bits >> vec4u(16u))) * 0x9e3779b9u;
  bits = (bits ^ (bits >> vec4u(16u))) * 0x85ebca6bu;
  bits ^= bits >> vec4u(16u);
  let first = bitcast<vec4u>(m) + (bits & vec4u(0xffffu));
  let second = bitcast<vec4u>(v) + (bits >> vec4u(16u));
  return (first & vec4u(0xffff0000u)) | (second >> vec4u(16u));
}

// Exponential decay uses zero-based progress. Bias correction and the
// cosine ramp use the global one-based clock, never a splat's hit count.
fn adamRates(t: f32, weight: f32) -> AdamRates {
  let progress = (t - 1.0) / f32(frame.steps);
  let ramp = shortRamp(u32(round(t)), frame.steps);
  let root = sqrt(1.0 - pow(0.999, t));
  let bias = weight * frame.lrScale * root / (1.0 - pow(0.9, t));
  let shapeBase = bias * pow(0.08, ramp);
  var resetDamp = 1.0;
  if (frame.resetEvery > 0u) {
    let stepU = u32(max(1.0, round(t)));
    let lastReset = (stepU / frame.resetEvery) * frame.resetEvery;
    if (lastReset > frame.densifyFrom && lastReset <= frame.densifyTo
        && lastReset < frame.steps && stepU > lastReset) {
      let since = t - f32(lastReset);
      if (since < f32(DENSIFY_EVERY)) {
        let u = clamp(since / f32(DENSIFY_EVERY), 0.0, 1.0);
        resetDamp = 0.25 + 0.75 * (0.5 - 0.5 * cos(3.14159265359 * u));
      }
    }
  }
  let shape = shapeBase * resetDamp;
  let color = bias * pow(0.3, progress) * pow(0.6, ramp);
  return AdamRates(
    0.00032 * frame.extent * pow(0.01, progress) * shape,
    0.01 * shape,
    0.006 * pow(1.0 / 6.0, progress) * shape,
    0.035 * color,
    SH_C0 * 0.0025 * color,
    0.00075 * color,
    1e-8 * root,
    log(frame.extent * vec2f(MIN_SCALE, MAX_SCALE)),
  );
}

var<workgroup> groupRates: AdamRates;

// During a gap, m_j / sqrt(v_j) falls as q^j. Sum that series for
// j = 1..n, sampling the varying schedule and epsilon at its weighted
// mean step. The current gradient is separate, with its own exact rates.
fn missedSteps(previous: u32) -> Coast {
  if (previous == 0u || previous + 1u == frame.step) { return Coast(); }
  let n = f32(frame.step - previous - 1u);
  let decayM = pow(0.9, n);
  let decayV = pow(0.999, n);
  const q = 0.9 / sqrt(0.999);
  let power = decayM * inverseSqrt(decayV);
  let weight = (q / (1.0 - q)) * (1.0 - power);
  let mean = 1.0 / (1.0 - q) - n * power / (1.0 - power);
  var rates = adamRates(f32(previous) + mean, weight);
  // Factoring sqrt(0.999^j) out of the denominator also rescales
  // epsilon and the SH variance floor (applied before each decay).
  let invRoot = pow(0.999, -0.5 * mean);
  rates.epsilon *= invRoot;
  return Coast(decayM, decayV, 0.999 * invRoot * invRoot, 0.0, rates);
}

// Precompute the 99-entry lazy-Adam coast lookup once per step before updateGaussians.
@compute @workgroup_size(PROJECTION_GROUP)
fn prepareCoast(@builtin(local_invocation_index) lane: u32) {
  let flushEvery = min(DENSIFY_EVERY, max(1u, frame.steps / 30u));
  let maxGap = (frame.step - 1u) % flushEvery;
  let gap = lane + 1u;
  if (gap >= DENSIFY_EVERY || gap + 1u >= frame.step || gap > maxGap) { return; }
  coastTable[lane] = missedSteps(frame.step - 1u - gap);
}

struct AdamState {
  value: vec4f,
  m: vec4f,
  v: vec4f,
}

fn coast(value: vec4f, packed: vec4u, missed: Coast, rate: vec4f, vFloor: vec4f) -> AdamState {
  var x = value;
  var m = bitcast<vec4f>(packed & vec4u(0xffff0000u));
  var v = bitcast<vec4f>(packed << vec4u(16u));
  if (missed.decayM != 0.0) {
    let variance = max(v, vFloor * missed.floorFactor);
    x -= rate * m / (sqrt(variance) + vec4f(missed.rates.epsilon));
    m *= missed.decayM;
    v *= missed.decayV;
  }
  return AdamState(x, m, max(v, vFloor));
}

fn adam(state: AdamState, grad: vec4f, rate: vec4f, seed: u32, epsilon: f32) -> AdamStep {
  let m = 0.9 * state.m + 0.1 * grad;
  let v = 0.999 * state.v + 0.001 * grad * grad;
  let delta = rate * m / (sqrt(v) + vec4f(epsilon));
  return AdamStep(state.value - delta, packMoments(m, v, seed));
}

fn bandWarmup(stepF: f32, startStep: u32) -> f32 {
  let age = max(1.0, stepF - f32(startStep) + 1.0);
  if (age >= stepF) { return 1.0; }
  let localBias = sqrt(1.0 - pow(0.999, age)) / (1.0 - pow(0.9, age));
  let globalBias = sqrt(1.0 - pow(0.999, stepF)) / (1.0 - pow(0.9, stepF));
  return min(1.0, localBias / max(globalBias, 1e-12));
}

fn adamBand(value: vec4f, grad: vec4f, packed: vec4u, rate: vec4f, missedRate: vec4f,
            epsilon: f32, missed: Coast, seed: u32, vFloor: vec4f) -> AdamStep {
  let state = coast(value, packed, missed, missedRate, vFloor);
  return adam(state, grad, rate, seed, epsilon);
}

fn updateBandSlot(i: u32, slot: u32, value: vec4f, grad: vec4f, rate: vec4f, missedRate: vec4f,
                  epsilon: f32, missed: Coast, seed: u32, vFloor: vec4f) {
  let packed = bandMoments[i][slot];
  // Skip zero-grad zero-momentum writes; the variance floor is re-applied on load.
  if (missed.decayM == 0.0 && all(grad == vec4f(0.0)) && all(packed == vec4u(0u))) { return; }
  let s = adamBand(value, grad, packed, rate, missedRate, epsilon, missed, seed, vFloor);
  bands[i][slot] = s.value;
  bandMoments[i][slot] = s.packed;
}

fn updateBands(i: u32, sh: Bands, a: Appearance, dc: vec4f, rates: AdamRates, missed: Coast, seed: u32) {
  // Apply the SH second-moment floor on load, so never-hit splats need
  // no initialization or writes while a newly active band remains zero.
  let stepF = f32(frame.step);
  let w1 = bandWarmup(stepF, frame.sh1Start);
  let r1 = vec4f(rates.rest * w1);
  let mr1 = vec4f(missed.rates.rest * w1);
  let v1 = select(0.0, 1e-15, frame.maxShDegree >= 1u && frame.step > frame.sh1Start);
  let f1 = vec4f(v1);
  let dc3 = dc.xyz;
  let b = a.band1;
  let g1 = b.x * dc3;
  let g2 = b.y * dc3;
  let g3 = b.z * dc3;
  updateBandSlot(i, 0u, sh[0], vec4f(g1, g2.x), r1, mr1, rates.epsilon, missed, seed + 16u, f1);
  updateBandSlot(i, 1u, sh[1], vec4f(g2.yz, g3.xy), r1, mr1, rates.epsilon, missed, seed + 20u, f1);
  if (frame.maxShDegree < 2u || frame.step < frame.sh2Start) {
    let packed2 = bandMoments[i][2];
    if (!(missed.decayM == 0.0 && g3.z == 0.0 && packed2.x == 0u)) {
      let s2 = adamBand(sh[2], vec4f(g3.z, 0.0, 0.0, 0.0), packed2, r1, mr1, rates.epsilon,
        missed, seed + 24u, vec4f(v1, 0.0, 0.0, 0.0));
      bands[i][2].x = s2.value.x;
      bandMoments[i][2].x = s2.packed.x;
    }
    return;
  }

  let w2 = bandWarmup(stepF, frame.sh2Start);
  let r2 = vec4f(rates.rest * w2);
  let mr2 = vec4f(missed.rates.rest * w2);
  let v2 = select(0.0, 1e-15, frame.maxShDegree >= 2u && frame.step > frame.sh2Start);
  let f2 = vec4f(v2);
  let c = a.band2;
  let g4 = c.x * dc3;
  let g5 = c.y * dc3;
  let g6 = c.z * dc3;
  let g7 = c.w * dc3;
  let g8 = a.last * dc3;
  updateBandSlot(i, 2u, sh[2], vec4f(g3.z, g4), vec4f(r1.x, r2.yzw), vec4f(mr1.x, mr2.yzw),
    rates.epsilon, missed, seed + 24u, vec4f(v1, v2, v2, v2));
  updateBandSlot(i, 3u, sh[3], vec4f(g5, g6.x), r2, mr2, rates.epsilon, missed, seed + 28u, f2);
  updateBandSlot(i, 4u, sh[4], vec4f(g6.yz, g7.xy), r2, mr2, rates.epsilon, missed, seed + 32u, f2);
  updateBandSlot(i, 5u, sh[5], vec4f(g7.z, g8), r2, mr2, rates.epsilon, missed, seed + 36u, f2);
}

// Observation statistics can be nonzero even when every Adam seed is zero.
fn recordObservation(i: u32, packed: vec4i) {
  if (all(packed == vec4i(0))) { return; }
  let stats = unpackTriple(packed.xyz, packed.w);
  let absolute = screenNorm(stats.xy);
  if (absolute != 0.0) {
    history[i].absGradient += absolute;
    history[i].views += 1u;
  }
  // Pixels per megapixel. A well-matched splat can have substantial
  // blend weight even when its color and geometry gradients vanish.
  if (frame.step + DENSIFY_EVERY > frame.blendPruneFrom && stats.z != 0.0) {
    history[i].blend += stats.z * (gradientScale() * 1e6);
  }
}

@compute @workgroup_size(PROJECTION_GROUP)
fn updateGaussians(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_index) lane: u32) {
  if (lane == 0u) { groupRates = adamRates(f32(frame.step), 1.0); }
  let rates = workgroupUniformLoad(&groupRates);
  let i = id.x;
  if (i >= frame.count) { return; }
  // Rejected splats have stale storage. Keep their local seeds at zero so
  // a flush still advances any pending trajectory, without replaying a hit.
  var d: PackedGradient;
  var observed = false;
  if (projected[i].center.z != 0.0) {
    d = derivatives[i];
    if (frame.step > frame.densifyFrom && frame.step <= frame.densifyTo) {
      recordObservation(i, vec4i(d.peakStats.yzw, d.carries.w));
    }
    // Test all nine low words AND their three signed carry triples before
    // touching cold history, model or moment records.
    observed = any((d.centerConic | d.conicRgb | vec4i(d.peakStats.x, d.carries.xyz)) != vec4i(0));
  }
  // Keep the first window dense while Adam's bias correction changes rapidly.
  // Materialize every live trajectory before growth, resets, Mip refreshes and export.
  let flushEvery = min(DENSIFY_EVERY, max(1u, frame.steps / 30u));
  let flush = frame.step <= flushEvery || frame.step % flushEvery == 0u
    || frame.step % DENSIFY_EVERY == 0u || frame.step == frame.steps;
  if (!observed && !flush) { return; }
  let previous = history[i].updates;
  if (!observed && previous == 0u) { return; }

  // Load active SH bands once into local registers (1 global load instead of 3).
  let sh1Active = frame.maxShDegree >= 1u && frame.step >= frame.sh1Start;
  let sh2Active = sh1Active && frame.maxShDegree >= 2u && frame.step >= frame.sh2Start;
  var sh: Bands;
  if (sh1Active) {
    sh[0] = bands[i][0];
    sh[1] = bands[i][1];
    sh[2] = bands[i][2];
    if (sh2Active) {
      sh[3] = bands[i][3];
      sh[4] = bands[i][4];
      sh[5] = bands[i][5];
    }
  }

  var geometry: GeometryGradient;
  var dLogit = 0.0;
  var a: Appearance;
  var dc = vec3f(0.0);
  if (observed) {
    let unit = gradientScale();
    let first = unpackTriple(d.centerConic.xyz, d.carries.x);
    let second = unpackTriple(vec3i(d.centerConic.w, d.conicRgb.xy), d.carries.y);
    let third = unpackTriple(vec3i(d.conicRgb.zw, d.peakStats.x), d.carries.z);
    let center = first.xy;
    let conic = vec3f(first.z, second.xy);
    let rgb = vec3f(second.z, third.xy);
    let peak = third.z;
    let hasShape = any(center != vec2f(0.0)) || any(conic != vec3f(0.0)) || peak != 0.0;
    let hasColor = any(rgb != vec3f(0.0));

    if (hasShape) {
      let p = projected[i];
      let dLogPeak = peak * unit * p.color.w;
      geometry = geometryGradient(gaussians[i], p, center * unit, conic * unit, dLogPeak);
      dLogit = dLogPeak * (1.0 - opacity(gaussians[i].position.w));
    }

    if (hasColor) {
      a = appearance(i, sh);
      let dRgb = rgb * unit;
      let openChannel = ((a.rgb > vec3f(0.0)) | (dRgb < vec3f(0.0)))
        & ((a.rgb < vec3f(1.0)) | (dRgb > vec3f(0.0)));
      dc = select(vec3f(0.0), dRgb, openChannel);
      if (sh1Active) {
        geometry.position += viewGradient(sh, a, dc);
      }
    }
  }

  // Reject a singular projection before a squared derivative can poison
  // the packed optimizer state. Color and logit seeds are fixed-point bounded.
  if (!all(abs(geometry.position) < vec3f(1e19)) || !all(abs(geometry.scale) < vec3f(1e19))
      || !all(abs(geometry.rotation) < vec4f(1e19))) {
    if (!flush || previous == 0u) { return; }
    geometry = GeometryGradient();
    dLogit = 0.0;
    dc = vec3f(0.0);
    a = Appearance();
  }

  // Differentiate the parameters used for this projection, then apply the
  // pending displacement before incorporating the new gradient.
  var missed: Coast;
  if (previous != 0u && previous + 1u < frame.step) {
    let gap = frame.step - previous - 1u;
    if (gap < DENSIFY_EVERY) {
      missed = coastTable[gap - 1u];
    } else {
      missed = missedSteps(previous);
    }
  }
  history[i].updates = frame.step;
  // Keep stochastic rounding indexed by the original interleaved parameter order.
  let seed = frame.step * 0x9e3779b9u + i * 48u;
  let position = coast(gaussians[i].position, moments[i].position, missed,
    vec4f(vec3f(missed.rates.position), missed.rates.opacity), vec4f(0.0));
  let pos = adam(position, vec4f(geometry.position, dLogit),
    vec4f(vec3f(rates.position), rates.opacity), seed, rates.epsilon);
  gaussians[i].position = pos.value;
  moments[i].position = pos.packed;

  var logs = coast(gaussians[i].scale, moments[i].scale, missed, vec4f(missed.rates.scale), vec4f(0.0));
  let lo = vec3f(rates.bounds.x);
  let hi = vec3f(rates.bounds.y);
  if (missed.decayM != 0.0) { logs.value = vec4f(clamp(logs.value.xyz, lo, hi), logs.value.w); }
  let scale = adam(logs, vec4f(geometry.scale, 0.0), vec4f(rates.scale), seed + 4u, rates.epsilon);
  gaussians[i].scale = vec4f(clamp(scale.value.xyz, lo, hi), gaussians[i].scale.w);
  moments[i].scale = scale.packed;

  var q = coast(gaussians[i].rotation, moments[i].rotation, missed, vec4f(missed.rates.rotation), vec4f(0.0));
  if (missed.decayM != 0.0) { q.value = normalize(q.value); }
  let rot = adam(q, geometry.rotation, vec4f(rates.rotation), seed + 8u, rates.epsilon);
  gaussians[i].rotation = normalize(rot.value);
  moments[i].rotation = rot.packed;

  // Adam's DC moments live in SH0 space. Apply C0 to both its incoming
  // derivative and its outgoing step to keep the parameter in direct RGB.
  let colorGrad = vec4f(dc, 0.0);
  let dcState = coast(gaussians[i].color, moments[i].color, missed, vec4f(missed.rates.color), vec4f(0.0));
  let color = adam(dcState, SH_C0 * colorGrad, vec4f(rates.color), seed + 12u, rates.epsilon);
  gaussians[i].color = color.value;
  moments[i].color = color.packed;
  if (sh1Active) { updateBands(i, sh, a, colorGrad, rates, missed, seed); }
}
`,gr=`struct Growth {
  count: atomic<u32>,
  retained: u32,
  pruned: atomic<u32>,
  vacancies: atomic<u32>,
  moves: atomic<u32>,
  survivor: atomic<u32>,
  bins: array<array<atomic<u32>, 3>, SCORE_BINS>,
}

struct Candidate {
  action: u32, // zero keeps the parent
  levels: u32,
  priority: u32,
  seed: u32,
  tickets: vec3u,
}

@group(0) @binding(6) var<storage, read_write> growth: Growth;
@group(0) @binding(7) var<storage, read_write> candidates: array<Candidate>;
@group(0) @binding(8) var<storage, read_write> vacancies: array<u32>;
@group(0) @binding(9) var<storage, read_write> population: array<u32>;

// A separate dispatch sees every family's tail reservation. Invalid counts
// disable further per-Gaussian dispatches and survive until stats retirement.
@compute @workgroup_size(1)
fn publishGrowth() {
  let next = atomicLoad(&growth.count);
  let count = select(0u, next, frame.count != 0u && next <= frame.capacity);
  population[3] = count;
  population[4] = (count + PROJECTION_GROUP - 1u) / PROJECTION_GROUP;
  population[5] = 1u;
  population[6] = 1u;
}

const PRUNE = 1u;
const CLONE = 2u;
const JITTER = 3u;
const GRID = 4u;

@compute @workgroup_size(PROJECTION_GROUP)
fn resetOpacity(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= frame.count) { return; }
  // A reset replaces a growth tick, so both observation windows stay open.
  let alpha = max(1e-5, 0.1 * opacity(gaussians[i].position.w));
  gaussians[i].position.w = log(alpha / (1.0 - alpha));
  moments[i].position.w &= 0x0000ffffu;
}

// The leading three mantissa bits give eight bins per octave. An upgrade
// doubles the family size, reducing evidence per child by exactly eight bins.
// Eligible evidence is >= 1, so even the third upgrade stays above bin zero.
fn upgradeBin(priority: u32, level: u32) -> u32 {
  let offset = 8u * (level + 1u);
  return min(SCORE_BINS - 1u, select(0u, priority - offset, priority > offset));
}

@compute @workgroup_size(PROJECTION_GROUP)
fn classifyGaussians(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= frame.count) { return; }
  let stats = history[i];
  let onStructure = frame.structureEvery > 0u && frame.step % frame.structureEvery == 0u;
  let scale = gaussians[i].scale.xyz;
  let largest = exp(max(scale.x, max(scale.y, scale.z)));
  let floorAlpha = select(0.005, 0.1, onStructure);
  let afterReset = frame.resetEvery > 0u && frame.step > frame.resetEvery;
  let resetWindow = afterReset && frame.step % frame.resetEvery <= DENSIFY_EVERY;
  let underweight = frame.step >= frame.blendPruneFrom && !resetWindow
    && stats.views > 0u && stats.blend < 0.25 * f32(stats.views);
  let oversized = !onStructure && afterReset && largest > frame.extent;
  let overresolved = onStructure && stats.total > 0u && stats.low * 5u > stats.total * 4u;
  if (!(gaussians[i].position.w >= log(floorAlpha / (1.0 - floorAlpha)))
      || underweight || oversized || overresolved) {
    atomicAdd(&growth.pruned, 1u);
    candidates[i].action = PRUNE;
    return;
  }

  let average = stats.absGradient / f32(max(1u, stats.views));
  let threshold = select(frame.densifyGradThresh, 1e-5, onStructure);
  // Strictly more than 64% of structure observations must vote to split.
  let supported = stats.total > 0u && stats.high * 25u > stats.total * 16u;
  if (stats.views == 0u || !select(average > threshold, supported && average >= threshold, onStructure)) {
    candidates[i].action = 0u;
    return;
  }

  var c: Candidate;
  c.action = CLONE;
  c.levels = 1u;
  if (largest > 0.001 * frame.extent) {
    if (onStructure) {
      // ceil(sqrt(eta)), clamped to [1, 2] in this preset.
      let split = vec3u(vec3f(stats.etaX, stats.etaY, stats.etaZ) > vec3f(1.0));
      let levels = split.x + split.y + split.z;
      if (levels > 0u) {
        c.action = GRID;
        c.levels = levels;
      }
    } else {
      c.action = JITTER;
      c.seed = 2u * i; // use the pre-compaction slot for both random draws
    }
  }

  let rawPriority = bitcast<u32>(average / threshold) >> 20u;
  c.priority = select(0u, rawPriority - (127u - 3u) * 8u, rawPriority > (127u - 3u) * 8u);
  for (var level = 0u; level < c.levels; level++) {
    let bin = upgradeBin(c.priority, level);
    c.tickets[level] = atomicAdd(&growth.bins[bin][level], 1u);
  }
  candidates[i] = c;
}

@compute @workgroup_size(1)
fn budgetGrowth() {
  let retained = frame.count - atomicLoad(&growth.pruned);
  growth.retained = retained;
  atomicStore(&growth.count, max(1u, retained));

  // PERF-GS allocates before pruning. Compact first to avoid a second model
  // buffer, but do not spend the freed slots until the next tick.
  var slots = frame.capacity - frame.count;
  for (var b = SCORE_BINS; b > 0u; b--) {
    // Equal-score upgrades cost 1, 2 or 4 extra slots. Prefer cheaper ties;
    // tickets within each cost class avoid a contended compare/exchange loop.
    for (var level = 0u; level < 3u; level++) {
      let demand = atomicLoad(&growth.bins[b - 1u][level]);
      let admitted = min(demand, slots >> level);
      if (admitted < demand) {
        atomicStore(&growth.bins[b - 1u][level], admitted);
        slots = 0u; // no lower score can displace a cutoff family
      } else {
        slots -= admitted << level;
      }
    }
  }
}

@compute @workgroup_size(PROJECTION_GROUP)
fn collectVacancies(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= frame.count) { return; }
  if (growth.retained == 0u) {
    // Training needs a nonempty model. Elect the most opaque original while
    // all parameters are still immutable, breaking ties by original index.
    let value = gaussians[i].position.w;
    // NaN never beats a finite candidate and must not livelock the CAS loop.
    if (!(value == value)) { return; }
    var best = atomicLoad(&growth.survivor);
    loop {
      let other = gaussians[best].position.w;
      if (other == other && (other > value || (other == value && best <= i))) { break; }
      let result = atomicCompareExchangeWeak(&growth.survivor, best, i);
      if (result.exchanged) { break; }
      best = result.old_value;
    }
  } else if (i < growth.retained && candidates[i].action == PRUNE) {
    vacancies[atomicAdd(&growth.vacancies, 1u)] = i;
  }
}

@compute @workgroup_size(PROJECTION_GROUP)
fn compactGaussians(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  // Never read from a prefix slot here: other invocations may overwrite it.
  // Each live tail element has exactly one vacant destination in the prefix.
  if (i < growth.retained || i >= frame.count) { return; }
  var dst = 0u;
  if (growth.retained == 0u) {
    if (i == 0u || i != atomicLoad(&growth.survivor)) { return; }
  } else {
    if (candidates[i].action == PRUNE) { return; }
    dst = vacancies[atomicAdd(&growth.moves, 1u)];
  }
  gaussians[dst] = gaussians[i];
  moments[dst] = moments[i];
  history[dst] = history[i];
  candidates[dst] = candidates[i];
  if (frame.maxShDegree >= 1u && frame.step >= frame.sh1Start) {
    bands[dst] = bands[i];
    bandMoments[dst] = bandMoments[i];
  }
}

// Four Wang-hashed uniforms produce three independent standard normals via
// Box-Muller. Multiplying by the parent's R diag(sigma) gives world jitter.
fn splitNoise(seed: u32) -> vec3f {
  var h = vec4u(seed) + vec4u(1u, 7919u, 73856094u, 73864012u);
  h = (h ^ vec4u(61u)) ^ (h >> vec4u(16u));
  h *= 9u;
  h ^= h >> vec4u(4u);
  h *= 0x27d4eb2du;
  h ^= h >> vec4u(15u);
  let u = vec4f(h) * (1.0 / 4294967296.0);
  let r = sqrt(-2.0 * log(max(u.xz, vec2f(1e-7))));
  let a = 6.28318530718 * u.yw;
  return vec3f(r.x * cos(a.x), r.x * sin(a.x), r.y * cos(a.y));
}

fn clearFirstMoment(m: Moments) -> Moments {
  let mask = vec4u(0x0000ffffu);
  return Moments(m.position & mask, m.scale & mask, m.rotation & mask, m.color & mask);
}

fn newGaussian(dst: u32, parent: u32, child: Gaussian, shActive: bool) {
  gaussians[dst] = child;
  moments[dst] = clearFirstMoment(moments[parent]);
  history[dst] = History();
  if (shActive) {
    if (dst != parent) { bands[dst] = bands[parent]; }
    let mask = vec4u(0x0000ffffu);
    for (var k = 0u; k < 6u; k++) {
      bandMoments[dst][k] = bandMoments[parent][k] & mask;
    }
  }
}

fn splitAxes(scores: vec3f, levels: u32) -> vec3u {
  var eta = scores;
  var mask = vec3u(0u);
  for (var level = 0u; level < levels; level++) {
    let xy = select(0u, 1u, eta.y > eta.x);
    let axis = select(xy, 2u, eta.z > eta[xy]);
    mask[axis] = 1u;
    eta[axis] = 0.0;
  }
  return mask;
}

@compute @workgroup_size(PROJECTION_GROUP)
fn splitGaussians(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= max(1u, growth.retained)) { return; }

  let c = candidates[i];
  var granted = 0u;
  if (c.action == CLONE || c.action == JITTER || c.action == GRID) {
    for (; granted < c.levels; granted++) {
      let bin = upgradeBin(c.priority, granted);
      if (c.tickets[granted] >= atomicLoad(&growth.bins[bin][granted])) { break; }
    }
  }

  let onStructure = frame.structureEvery > 0u && frame.step % frame.structureEvery == 0u;
  if (onStructure) {
    // All children inherit their parent's opacity, including this 0.8 cap.
    gaussians[i].position.w = min(gaussians[i].position.w, log(4.0));
    moments[i].position.w &= 0x0000ffffu;
  }
  let shActive = frame.maxShDegree >= 1u && frame.step >= frame.sh1Start;
  if (granted == 0u || c.action == CLONE) {
    // Only existing parents carry Adam. Their structure window also survives
    // the interleaved AbsGS ticks, even when an upgrade was denied.
    if (onStructure) {
      var cleared: History;
      cleared.updates = history[i].updates;
      history[i] = cleared;
    } else {
      history[i].absGradient = 0.0;
      history[i].views = 0u;
      history[i].blend = 0.0;
    }
    if (granted != 0u) {
      let dst = atomicAdd(&growth.count, 1u);
      newGaussian(dst, i, gaussians[i], shActive);
    }
    return;
  }

  // One writer owns the entire family. The parent becomes child zero; the
  // rest occupy one contiguous tail reservation, disjoint from every reader.
  let size = 1u << granted;
  let tail = atomicAdd(&growth.count, size - 1u);
  var g = gaussians[i];
  let center = g.position.xyz;
  let sigma = exp(g.scale.xyz);
  let rotation = axes(normalize(g.rotation));
  let scaleBounds = log(frame.extent * vec2f(MIN_SCALE, MAX_SCALE));
  let loScale = vec3f(scaleBounds.x);
  let hiScale = vec3f(scaleBounds.y);
  if (c.action == JITTER) {
    g.scale = vec4f(clamp(g.scale.xyz - vec3f(log(1.6)), loScale, hiScale), g.scale.w);
    let seed = c.seed ^ (frame.step * 0x9e3779b9u);
    g.position = vec4f(center + rotation * (sigma * splitNoise(seed)), g.position.w);
    newGaussian(i, i, g, shActive);
    g.position = vec4f(center + rotation * (sigma * splitNoise(seed + 1u)), g.position.w);
    newGaussian(tail, i, g, shActive);
    return;
  }

  // Binary splits halve sigma and place children at ±sqrt(3)/2 sigma,
  // preserving the parent's covariance along every admitted axis.
  let mask = splitAxes(vec3f(history[i].etaX, history[i].etaY, history[i].etaZ), granted);
  g.scale = vec4f(clamp(g.scale.xyz - vec3f(mask) * log(2.0), loScale, hiScale), g.scale.w);
  let offset = sigma * 0.8660254037844386;
  for (var j = 0u; j < size; j++) {
    let bits = vec3u(j, j >> mask.x, j >> (mask.x + mask.y)) & mask;
    let direction = 2.0 * vec3f(bits) - vec3f(mask);
    g.position = vec4f(center + rotation * (offset * direction), g.position.w);
    newGaussian(select(i, tail + j - 1u, j != 0u), i, g, shActive);
  }
}
`,kt=256,hr=40,vr=56;function Je(e){return(a,i,t)=>{const r=a.beginComputePass(t);e(r,i),r.end()}}async function yr(e){const{device:a,capacity:i,frame:t,params:r,projected:s,gradients:o}=e,n=a.createShaderModule({label:"Gaussian projection, Adam and density control",code:`${Ae}
      const SCORE_BINS = ${kt}u;
      ${Ht}
      ${gr}`}),l=e.createBuffer({label:"Gaussian packed Adam moments",size:i*_e,usage:GPUBufferUsage.STORAGE}),c=e.createBuffer({label:"Gaussian SH packed Adam moments",size:i*Pe,usage:GPUBufferUsage.STORAGE}),p=e.createBuffer({label:"Gaussian optimization and growth history",size:i*hr,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST}),f=e.createBuffer({label:"Gaussian growth counts and score histogram",size:(6+kt*3)*4,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST}),h=e.createBuffer({label:"Lazy-Adam coast lookup table",size:99*vr,usage:GPUBufferUsage.STORAGE}),g={0:t,1:r,2:s,3:o,4:l,5:p,6:f,7:s,8:o,9:e.stats,13:e.bands,14:c,15:h};async function d(u,...b){const _=await ut(a,n,u,b.map(T=>({binding:T,buffer:g[T],type:T===0?"uniform":"storage",dynamic:T===0,size:T===0?he:void 0})),t);return(T,O,G)=>{_(T,G),O===void 0?T.dispatchWorkgroups(1):Le(T,O)}}const[y,w,v,k,z,R,B,S,I,C]=await Promise.all([d("projectGaussians",0,1,2,3,13),d("prepareCoast",0,15),d("updateGaussians",0,1,2,3,4,5,13,14,15),d("resetOpacity",0,1,4),d("classifyGaussians",0,1,5,6,7),d("budgetGrowth",0,6),d("collectVacancies",0,1,6,7,8),d("compactGaussians",0,1,4,5,6,7,8,13,14),d("splitGaussians",0,1,4,5,6,7,13,14),d("publishGrowth",0,6,9)]);function P(u,b){if(u===void 0||b===void 0)return!1;const _=Math.min(Mt,Math.max(1,Math.floor(b/30)));return u<=_||(u-1)%_===0}const L=(u,b,_,T)=>{P(b,_)||w(u,void 0,T)},A=(u,b,_,T,O=!1,G)=>{O||L(u,_,T,G),v(u,b,G)},m=u=>{u.clearBuffer(f)},x=(u,b,_)=>(z(u,b,_),R(u,void 0,_),B(u,b,_),S(u,b,_),I(u,b,_),C(u,void 0,_),e.stats);return{project:Je(y),projectInPass:(u,b,_)=>y(u,b,_),prepareCoastInPass:L,update:Je((u,b)=>{b!==void 0&&A(u,b)}),updateInPass:(u,b,_,T,O,G)=>A(u,b,_,T,O,G),reset:Je(k),resetInPass:(u,b,_)=>k(u,b,_),history:p,clearGrowth:m,growInPass:x,grow(u,b){m(u);const _=u.beginComputePass();return x(_,b),_.end(),u.copyBufferToBuffer(e.stats,ge-4,t,Ee,4),e.stats}}}const br=`struct TileCursors {
  mode: u32,
  positions: array<atomic<u32>>,
}

struct SortJob {
  start: u32,   // base of the tile, not the run
  length: u32,
  offset: u32,  // first output in the tile handled by this workgroup
  level: u32,
}

@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var<storage, read> projected: array<Projected>;
@group(0) @binding(2) var<storage, read_write> cursors: TileCursors;
@group(0) @binding(3) var<storage, read_write> pairs: array<vec2u>;
@group(0) @binding(4) var<storage, read_write> ranges: array<vec2u>;
@group(0) @binding(5) var<storage, read_write> stats: array<atomic<u32>>;
@group(0) @binding(6) var<storage, read_write> commands: array<vec4u>;
@group(0) @binding(7) var<storage, read_write> jobs: array<SortJob>;
@group(0) @binding(8) var<storage, read_write> scratch: array<vec2u>;

// The minimum Mahalanobis distance to the tile is zero inside, otherwise
// it lies on a facing edge. Minimize along both edges and clamp to the box.
// l is the subtraction-free lower-triangular Cholesky factor of Q = L * L^T.
fn overlapsTile(lo: vec2f, hi: vec2f, l: vec3f, slopes: vec2f, limit: f32) -> bool {
  let edge = clamp(vec2f(0.0), lo, hi);
  let along = clamp(slopes * edge.yx, lo, hi);
  let x = vec2f(edge.x, along.x);
  let y = vec2f(along.y, edge.y);
  let u = l.x * x + l.y * y;
  let v = l.z * y;
  let distanceSq = u * u + v * v;
  // Conservative at the support boundary using exact whitened coordinates.
  return any(distanceSq <= vec2f(limit));
}

fn visitTile(tile: u32, key: vec2u, emit: bool) {
  let index = atomicAdd(&cursors.positions[tile], 1u);
  if (emit) {
    pairs[index] = key;
  }
}

struct Footprint {
  key: vec2u,
  first: vec2u,
  extent: vec2u,
  center: vec2f,
  conic: vec3f,
  limit: f32,
  slopes: vec2f,
}

// At most one deferred footprint per lane. Keep its intersection data on chip
// so the team never has to fetch the projected Gaussian again.
var<workgroup> wide: array<Footprint, GROUP_SIZE>;
var<workgroup> wideCount: atomic<u32>;
const TEAM_SIZE = 32u;

fn testTile(f: Footprint, tile: vec2u, size: vec2f) -> bool {
  let corner = vec2f(tile) * 16.0;
  let lower = corner + 0.5 - f.center;
  let upper = min(corner + 16.0, size) - 0.5 - f.center;
  return overlapsTile(lower, upper, f.conic, f.slopes, f.limit);
}

// Scratch holds full depth bits and [first tile:16 | 4x4 hits:16].
// Tile counts fit well under 65,535; 0xffff is reserved for deferred wide boxes.
const WIDE_TAG = 0xffffu;

fn countOrDefer(id: u32, size: vec2f, columns: u32) -> vec2u {
  let g = projected[id];
  if (g.center.z <= 0.0) { return vec2u(0u); }
  let center = g.center.xy;
  let radius = vec2f(g.center.w, g.conic.w);
  let lo = center - radius;
  let hi = center + radius;
  if (any(hi < vec2f(0.0)) || any(lo >= size)) { return vec2u(0u); }
  let first = vec2u(max(lo, vec2f(0.0))) >> vec2u(4u);
  let last = vec2u(min(hi, size - 0.5)) >> vec2u(4u);
  let base = first.y * columns + first.x;
  // Positive f32 bit patterns preserve the full depth order as unsigned keys.
  let depth = bitcast<u32>(g.center.z);
  if (all(first == last) && base < WIDE_TAG) {
    atomicAdd(&cursors.positions[base], 1u);
    return vec2u(depth, (base << 16u) | 1u);
  }
  let l = g.conic.xyz;
  let denom = l.y * l.y + l.z * l.z;
  let slopes = vec2f(-l.y / l.x, select(0.0, -(l.x * l.y) / denom, denom > 0.0));
  let limit = (2.0 * log(255.0 * g.color.w) + 0.0001) * 1.000004;
  let extent = last - first + vec2u(1u);
  let f = Footprint(vec2u(depth, id), first, extent, center, l, limit, slopes);
  if (base >= WIDE_TAG || extent.x > 4u || extent.y > 4u) {
    wide[atomicAdd(&wideCount, 1u)] = f;
    return vec2u(0u, WIDE_TAG << 16u);
  }
  // Fixed 4x4 row-major bitmask: bit (dy << 2) | dx eliminates shift packing and division.
  var hits = 0u;
  for (var dy = 0u; dy < extent.y; dy++) {
    var bit = 1u << (dy << 2u);
    let y = first.y + dy;
    for (var dx = 0u; dx < extent.x; dx++) {
      let x = first.x + dx;
      if (testTile(f, vec2u(x, y), size)) {
        atomicAdd(&cursors.positions[y * columns + x], 1u);
        hits |= bit;
      }
      bit <<= 1u;
    }
  }
  return vec2u(depth, (base << 16u) | hits);
}

fn visitSplat(id: u32, size: vec2f, columns: u32, emit: bool) {
  if (emit) {
    let cached = scratch[id];
    let base = cached.y >> 16u;
    if (base != WIDE_TAG) {
      var hits = cached.y & 0xffffu;
      while (hits != 0u) {
        let bit = firstTrailingBit(hits);
        let tile = base + (bit >> 2u) * columns + (bit & 3u);
        visitTile(tile, vec2u(cached.x, id), true);
        hits &= hits - 1u;
      }
      return;
    }
  }
  let coverage = countOrDefer(id, size, columns);
  if (!emit) { scratch[id] = coverage; }
}

// Clear per-step tile cursors, mode flag, and stats[0..1] inside the compute pass.
@compute @workgroup_size(ALLOC_GROUP)
fn clearFrame(@builtin(local_invocation_index) lane: u32) {
  let tiles = ((frame.width + 15u) / 16u) * ((frame.height + 15u) / 16u);
  if (lane == 0u) {
    cursors.mode = 0u;
    atomicStore(&stats[0], 0u);
    atomicStore(&stats[1], 0u);
  }
  for (var i = lane; i < tiles; i += ALLOC_GROUP) {
    atomicStore(&cursors.positions[i], 0u);
  }
}

// Only wide boxes (>4 cols or >4 rows) repeat the intersection test. Both passes
// use the same compiled team path so their counts agree at the support boundary.
@compute @workgroup_size(GROUP_SIZE)
fn visitTiles(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_index) lane: u32) {
  let size = vec2f(f32(frame.width), f32(frame.height));
  let columns = (frame.width + 15u) / 16u;
  let mode = cursors.mode;
  let emit = mode == 1u;
  if (id.x < frame.count && mode != 2u) {
    visitSplat(id.x, size, columns, emit);
  }
  workgroupBarrier();

  let count = atomicLoad(&wideCount);
  let local = lane % TEAM_SIZE;
  for (var j = lane / TEAM_SIZE; j < count; j += GROUP_SIZE / TEAM_SIZE) {
    let f = wide[j];
    let w = f.extent.x;
    let h = f.extent.y;
    if (w <= 4u) {
      for (var y = local; y < h; y += TEAM_SIZE) {
        let ty = f.first.y + y;
        let rowBase = ty * columns;
        for (var x = 0u; x < w; x++) {
          let tx = f.first.x + x;
          if (testTile(f, vec2u(tx, ty), size)) {
            visitTile(rowBase + tx, f.key, emit);
          }
        }
      }
    } else {
      var x = local;
      var y = 0u;
      while (x >= w) {
        x -= w;
        y++;
      }
      while (y < h) {
        let tile = f.first + vec2u(x, y);
        if (testTile(f, tile, size)) {
          visitTile(tile.y * columns + tile.x, f.key, emit);
        }
        x += TEAM_SIZE;
        while (x >= w) {
          x -= w;
          y++;
        }
      }
    }
  }
}

// ceil(log2(ceil(n / RUN_SIZE))) for n >= 1.
fn mergeLevels(n: u32) -> u32 {
  return 32u - countLeadingZeros((n - 1u) / RUN_SIZE);
}

var<workgroup> sums: array<u32, 2u * ALLOC_GROUP>;
var<workgroup> runCounts: array<atomic<u32>, LEVELS>;
var<workgroup> runHeads: array<atomic<u32>, LEVELS>;

@compute @workgroup_size(ALLOC_GROUP)
fn allocateTiles(@builtin(local_invocation_index) lane: u32) {
  // At most 80 x 80 tiles. Scan one subtotal per lane in a single workgroup.
  let tiles = ((frame.width + 15u) / 16u) * ((frame.height + 15u) / 16u);
  let batch = (tiles + ALLOC_GROUP - 1u) / ALLOC_GROUP;
  let first = lane * batch;
  let last = min(first + batch, tiles);
  var subtotal = 0u;
  for (var i = first; i < last; i++) {
    subtotal += atomicLoad(&cursors.positions[i]);
  }
  sums[lane] = subtotal;
  var inclusive = subtotal;
  var bank = 0u;
  workgroupBarrier();
  let lanes = min(tiles, ALLOC_GROUP);
  for (var stride = 1u; stride < lanes; stride *= 2u) {
    // Subtotals fit in u32, but a whole frame of huge splats can wrap it.
    if (lane >= stride) {
      inclusive = min(inclusive + sums[bank + lane - stride], MAX_PAIRS + 1u);
    }
    bank = ALLOC_GROUP - bank;
    sums[bank + lane] = inclusive;
    workgroupBarrier();
  }

  // Reject the whole frame on pool exhaustion. No writes beyond the pool,
  // no partial ranges exposed to raster, and the batch's sticky flag survives.
  let overflow = sums[bank + lanes - 1u] > MAX_PAIRS;
  if (lane == 0u) {
    cursors.mode = select(1u, 2u, overflow);
    if (overflow) { atomicStore(&stats[2], 1u); }
  }
  var start = select(inclusive - subtotal, 0u, overflow);
  for (var i = first; i < last; i++) {
    let n = select(atomicLoad(&cursors.positions[i]), 0u, overflow);
    atomicStore(&cursors.positions[i], start);
    ranges[i] = vec2u(start, start + n);
    start += n;
    if (n > 1u) {
      atomicAdd(&runCounts[mergeLevels(n)], (n + RUN_SIZE - 1u) / RUN_SIZE);
    }
  }
  workgroupBarrier();

  // Put tiles requiring more merges first. Every pass then consumes a shorter
  // prefix of one compact work list; empty and singleton tiles never enter it.
  if (lane < LEVELS) {
    var preceding = 0u;
    for (var level = lane + 1u; level < LEVELS; level++) {
      preceding += atomicLoad(&runCounts[level]);
    }
    atomicStore(&runHeads[lane], preceding);
    commands[lane] = vec4u(preceding + atomicLoad(&runCounts[lane]), 1u, 1u, 0u);
  }
  workgroupBarrier();
  for (var i = first; i < last; i++) {
    let span = ranges[i];
    let n = span.y - span.x;
    if (n > 1u) {
      let runs = (n + RUN_SIZE - 1u) / RUN_SIZE;
      let base = atomicAdd(&runHeads[mergeLevels(n)], runs);
      for (var j = 0u; j < runs; j++) {
        jobs[base + j] = SortJob(span.x, n, j * RUN_SIZE, 0u);
      }
    }
  }
}
`,wr=`var<workgroup> currentJob: SortJob;
var<workgroup> keys: array<vec2u, RUN_SIZE>;
var<workgroup> cuts: array<u32, 2>;

fn loadJob(group: u32, lane: u32) -> SortJob {
  if (lane == 0u) { currentJob = jobs[group]; }
  return workgroupUniformLoad(&currentJob);
}

// Tie-break by splat index: every key in a tile is unique, irrespective of
// the order in which the scatter atomics completed.
fn earlier(a: vec2u, b: vec2u) -> bool {
  return a.x < b.x || (a.x == b.x && a.y < b.y);
}

// Merge two runs in workgroup memory. Each item searches only the opposite
// run, so every lane owns a distinct output and a merge needs just one barrier.
fn mergedRank(key: vec2u, base: u32, i: u32, left: u32, n: u32) -> u32 {
  var lo = select(0u, left, i < left);
  var hi = select(left, n, i < left);
  while (lo < hi) {
    let mid = (lo + hi) >> 1u;
    if (earlier(keys[base + mid], key)) { lo = mid + 1u; }
    else { hi = mid; }
  }
  return i + lo - left;
}

fn storeKey(i: u32, key: vec2u, toScratch: bool) {
  if (toScratch) { scratch[i] = key; }
  else { pairs[i] = key; }
}

const_assert RUN_SIZE == 4u * SORT_GROUP;

// Scalar register-blocked bitonic sort (4 keys/thread, zero pointers or local arrays)
// utilizing all 256 threads in SORT_GROUP for full 1024-element runs.
struct Quad { a: vec2u, b: vec2u, c: vec2u, d: vec2u }

fn merge4(q: Quad, asc: bool) -> Quad {
  var a = q.a; var b = q.b; var c = q.c; var d = q.d;
  if (select(earlier(a, c), earlier(c, a), asc)) { let t = a; a = c; c = t; }
  if (select(earlier(b, d), earlier(d, b), asc)) { let t = b; b = d; d = t; }
  if (select(earlier(a, b), earlier(b, a), asc)) { let t = a; a = b; b = t; }
  if (select(earlier(c, d), earlier(d, c), asc)) { let t = c; c = d; d = t; }
  return Quad(a, b, c, d);
}

fn sort4(q: Quad, asc4: bool) -> Quad {
  var a = q.a; var b = q.b; var c = q.c; var d = q.d;
  if (earlier(b, a)) { let t = a; a = b; b = t; }
  if (earlier(c, d)) { let t = c; c = d; d = t; }
  return merge4(Quad(a, b, c, d), asc4);
}

@compute @workgroup_size(SORT_GROUP)
fn sortRuns(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_index) lane: u32) {
  let job = loadJob(group.x, lane);
  let start = job.start + job.offset;
  let n = min(job.length - job.offset, RUN_SIZE);
  if (n == 0u) { return; }
  // Choose the first bank per tile so every tile finishes in pairs without a copy.
  let toScratch = (mergeLevels(job.length) & 1u) != 0u;
  if (n == 1u) {
    if (lane == 0u) { storeKey(start, pairs[start], toScratch); }
    return;
  }
  if (n == 2u) {
    if (lane == 0u) {
      let a = pairs[start];
      let b = pairs[start + 1u];
      if (earlier(b, a)) {
        storeKey(start, b, toScratch);
        storeKey(start + 1u, a, toScratch);
      } else {
        storeKey(start, a, toScratch);
        storeKey(start + 1u, b, toScratch);
      }
    }
    return;
  }
  // Cap bitonic sort to the next power of two >= n (4..1024).
  let sortSize = 1u << (32u - countLeadingZeros(n - 1u));
  let blockCount = sortSize >> 2u;
  let base = lane << 2u;
  if (lane < blockCount) {
    let lastIdx = n - 1u;
    let a = select(vec2u(0xffffffffu), pairs[start + min(base, lastIdx)], base < n);
    let b = select(vec2u(0xffffffffu), pairs[start + min(base + 1u, lastIdx)], base + 1u < n);
    let c = select(vec2u(0xffffffffu), pairs[start + min(base + 2u, lastIdx)], base + 2u < n);
    let d = select(vec2u(0xffffffffu), pairs[start + min(base + 3u, lastIdx)], base + 3u < n);
    let q = sort4(Quad(a, b, c, d), (base & 4u) == 0u);
    if (sortSize == 4u) {
      if (base < n) { storeKey(start + base, q.a, toScratch); }
      if (base + 1u < n) { storeKey(start + base + 1u, q.b, toScratch); }
      if (base + 2u < n) { storeKey(start + base + 2u, q.c, toScratch); }
      if (base + 3u < n) { storeKey(start + base + 3u, q.d, toScratch); }
    } else {
      keys[base] = q.a;
      keys[base + 1u] = q.b;
      keys[base + 2u] = q.c;
      keys[base + 3u] = q.d;
    }
  }
  if (sortSize == 4u) { return; }
  workgroupBarrier();

  let halfSort = sortSize >> 1u;
  for (var k = 8u; k <= sortSize; k <<= 1u) {
    for (var j = k >> 1u; j >= 4u; j >>= 1u) {
      let mask = j - 1u;
      for (var t = lane; t < halfSort; t += SORT_GROUP) {
        let idx = ((t & ~mask) << 1u) | (t & mask);
        let ixj = idx ^ j;
        let a = keys[idx];
        let b = keys[ixj];
        let ascending = (idx & k) == 0u;
        if (select(earlier(a, b), earlier(b, a), ascending)) {
          keys[idx] = b;
          keys[ixj] = a;
        }
      }
      workgroupBarrier();
    }
    if (lane < blockCount) {
      let q = merge4(Quad(keys[base], keys[base + 1u], keys[base + 2u], keys[base + 3u]), (base & k) == 0u);
      if (k == sortSize) {
        if (base < n) { storeKey(start + base, q.a, toScratch); }
        if (base + 1u < n) { storeKey(start + base + 1u, q.b, toScratch); }
        if (base + 2u < n) { storeKey(start + base + 2u, q.c, toScratch); }
        if (base + 3u < n) { storeKey(start + base + 3u, q.d, toScratch); }
      } else {
        keys[base] = q.a;
        keys[base + 1u] = q.b;
        keys[base + 2u] = q.c;
        keys[base + 3u] = q.d;
      }
    }
    if (k < sortSize) { workgroupBarrier(); }
  }
}

fn readKey(i: u32, fromScratch: bool) -> vec2u {
  if (fromScratch) { return scratch[i]; }
  return pairs[i];
}

// How many of the first k outputs come from the left run? Two such cuts
// restrict a workgroup to exactly RUN_SIZE input items, even on dense tiles.
fn diagonal(start: u32, left: u32, right: u32, k: u32, fromScratch: bool) -> u32 {
  var lo = k - min(k, right);
  var hi = min(k, left);
  while (lo < hi) {
    let mid = (lo + hi) >> 1u;
    let a = readKey(start + mid, fromScratch);
    let b = readKey(start + left + k - mid - 1u, fromScratch);
    if (earlier(a, b)) { lo = mid + 1u; }
    else { hi = mid; }
  }
  return lo;
}

@compute @workgroup_size(SORT_GROUP)
fn mergeRuns(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_index) lane: u32) {
  let job = loadJob(group.x, lane);
  let width = RUN_SIZE << job.level;
  let fromScratch = ((mergeLevels(job.length) - job.level) & 1u) != 0u;
  let first = job.offset & ~(2u * width - 1u);
  let start = job.start + first;
  let size = min(job.length - first, 2u * width);
  let left = min(width, size);
  let k = job.offset - first;
  let n = min(RUN_SIZE, size - k);
  if (lane == 0u) { jobs[group.x].level = job.level + 1u; }
  if (lane < 2u) {
    cuts[lane] = diagonal(start, left, size - left, k + lane * n, fromScratch);
  }
  workgroupBarrier();
  let a = cuts[0];
  let aCount = cuts[1] - a;
  let b = left + k - a;
  for (var i = lane; i < n; i += SORT_GROUP) {
    let src = select(b + i - aCount, a + i, i < aCount);
    keys[i] = readKey(start + src, fromScratch);
  }
  workgroupBarrier();

  // Keep per-lane keys and ranks in registers (4 items/lane at 256 threads),
  // then scatter back into dead keys[0..n-1] for one coalesced global store.
  var myKey: array<vec2u, 4>;
  var myRank: array<u32, 4>;
  for (var s = 0u; s < 4u; s++) {
    let i = lane + s * SORT_GROUP;
    if (i < n) {
      let key = keys[i];
      myKey[s] = key;
      myRank[s] = mergedRank(key, 0u, i, aCount, n);
    } else {
      myRank[s] = RUN_SIZE;
    }
  }
  workgroupBarrier();
  for (var s = 0u; s < 4u; s++) {
    let r = myRank[s];
    if (r < n) { keys[r] = myKey[s]; }
  }
  workgroupBarrier();
  let outBase = job.start + job.offset;
  for (var i = lane; i < n; i += SORT_GROUP) {
    storeKey(outBase + i, keys[i], !fromScratch);
  }
}
`,Me=1024,xr=256,Sr=256,Ke=16;async function kr(e){const{device:a,capacity:i,maxTiles:t,frame:r,projected:s,stats:o}=e,n=Math.min(i*t,Math.max(131072,i*24),1<<24),l=1+Math.ceil(Math.log2(Math.ceil(i/Me))),c=a.createShaderModule({label:"Gaussian tile binning and segmented depth sort",code:`${Ae}
      const GROUP_SIZE = PROJECTION_GROUP;
      const ALLOC_GROUP = ${xr}u;
      const SORT_GROUP = ${Sr}u;
      const RUN_SIZE = ${Me}u;
      const LEVELS = ${l}u;
      const MAX_PAIRS = ${n}u;
      ${br}
      ${wr}`}),p=(m,x,u=0)=>e.createBuffer({label:m,size:x,usage:GPUBufferUsage.STORAGE|u}),f=p("Tile cursors",(1+t)*4,GPUBufferUsage.COPY_DST),h=p("Depth-sorted Gaussian pairs",n*8,GPUBufferUsage.COPY_SRC),g=p("Tile ranges",t*8,GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST),d=p("Tile sort dispatches",l*Ke,GPUBufferUsage.INDIRECT),y=p("Tile sort jobs",(t+Math.floor(n/Me))*16),w=p("Tile merge scratch",(i>64?n:i)*8),v=[r,s,f,h,g,o,d,y,w],k=["uniform","read-only-storage","storage","storage","storage","storage","storage","storage","storage"],z=(m,...x)=>ut(a,c,m,x.map(u=>({binding:u,buffer:v[u],type:k[u],dynamic:k[u]==="uniform",size:k[u]==="uniform"?he:void 0})),r),[R,B,S,I,C]=await Promise.all([z("clearFrame",0,2,5),z("visitTiles",0,1,2,3,8),z("allocateTiles",0,2,4,5,6,7),z("sortRuns",3,7,8),z("mergeRuns",3,7,8)]);function P(m,x,u,b){const _=Math.ceil(u/16)*Math.ceil(b/16);if(!x){m.clearBuffer(g,0,_*8);return}m.clearBuffer(f,0,(1+_)*4)}function L(m,x){R(m,x),m.dispatchWorkgroups(1)}function A(m,x,u){if(!x)return;B(m,u),Le(m,x),S(m,u),m.dispatchWorkgroups(1),B(m,u),Le(m,x);const b=typeof x=="number"?x:i;if(b>1&&(I(m),m.dispatchWorkgroupsIndirect(d,0),b>Me)){C(m);let _=Ke;for(let T=Me;T<b;T*=2)m.dispatchWorkgroupsIndirect(d,_),_+=Ke}}return{pairs:h,ranges:g,scratch:w,clear:P,clearInPass:L,dispatch:A,bin(m,x,u,b){if(P(m,x,u,b),!x)return;const _=m.beginComputePass();A(_,x),_.end()}}}const _r=`
${Ae}

const BATCH = 64u;
const MIN_ALPHA = 1.0 / 255.0;
const MAX_ALPHA = 0.99;
const STOP_T = 1e-4;
const SQRT_HALF_LOG2E = 0.8493218002880191; // sqrt(0.5 * log2(e))

struct Ray {
  mask: vec2u,  // final (possibly partial) batch
  base: u32,
  t: f32,
  gradient: vec3f,
  xy: u32,
}

@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var<storage, read> projected: array<Projected>;
@group(0) @binding(2) var<storage, read> ranges: array<vec2u>;
@group(0) @binding(3) var<storage, read> pairs: array<vec2u>;
@group(0) @binding(4) var<storage, read> photographs: array<u32>;
@group(0) @binding(5) var<storage, read_write> gradients: array<Gradient>;
@group(0) @binding(6) var<storage, read_write> stats: array<atomic<u32>>;
@group(0) @binding(7) var<storage, read_write> masks: array<vec2u>;
@group(0) @binding(8) var<storage, read_write> image: array<f32>;
@group(0) @binding(9) var<storage, read_write> rays: array<Ray>;
@group(0) @binding(10) var<storage, read_write> maps: array<f32>;

struct TileSplat {
  center: vec2f,
  halfLimit: f32,
  qLimit: f32,   // packed into free 4-byte padding at offset 12 (size remains 48 B)
  lower: vec3f,
  id: u32,
  color: vec4f,
}

var<workgroup> tileRange: vec2u;
var<workgroup> cache: array<TileSplat, BATCH>;
var<workgroup> stopped: atomic<u32>;
var<workgroup> batchHitUnion: vec2u;
var<workgroup> tileDone: u32;

fn stageSplat(lane: u32, pairIndex: u32, forward: bool) {
  let id = pairs[pairIndex].y;
  let p = projected[id];
  // Read subtraction-free Cholesky factor L directly from Projected.conic.xyz.
  var lower = p.conic.xyz;
  var halfLimit = 0.0;
  var qLimit = 0.0;
  if (forward) {
    // p.conic.w = sqrt(2*ln(255*alpha) * cov.z) + 0.01; add 3.5 for half-tile rows.
    halfLimit = p.conic.w + 3.5;
    // Pre-scale L by sqrt(0.5 * LOG2E) so ||L^T d||^2 feeds exp2(-q) directly.
    qLimit = log2(255.0 * p.color.w) + 0.0001;
    lower *= SQRT_HALF_LOG2E;
  }
  cache[lane] = TileSplat(p.center.xy, halfLimit, qLimit, lower, id, p.color);
}

// Q = L L^T. Use ||L^T d||² instead of d^T Q d to avoid subtracting
// large nearly equal terms for thin, obliquely oriented ellipses.
fn whiten(g: TileSplat, pixel: vec2f) -> vec2f {
  let d = pixel - g.center;
  return vec2f(dot(g.lower.xy, d), g.lower.z * d.y);
}

fn unpackPixel(p: u32) -> vec2u { return vec2u(p & 65535u, p >> 16u); }

// Planar f32 storage (3 planes for image, 9 planes for maps) preserves full
// f32 precision for finite-difference tests while coalescing per-channel writes.
fn loadRgb(index: u32, pixels: u32) -> vec3f {
  return vec3f(image[index], image[pixels + index], image[2u * pixels + index]);
}

fn storeRgb(index: u32, pixels: u32, rgb: vec3f) {
  image[index] = rgb.r;
  image[pixels + index] = rgb.g;
  image[2u * pixels + index] = rgb.b;
}

@compute @workgroup_size(8, 8)
fn render(@builtin(workgroup_id) tile: vec3u, @builtin(num_workgroups) grid: vec3u,
          @builtin(local_invocation_id) lid: vec3u, @builtin(local_invocation_index) lane: u32) {
  let index = tile.y * grid.x + tile.x;
  if (lane == 0u) { tileRange = ranges[index]; }
  let span = workgroupUniformLoad(&tileRange);

  // Each lane composites one 2x2 cell. Put the supervised pixel first,
  // rotating the scramble over four visits without clamping odd edge cells so
  // border pixels are supervised 1-in-4 phases like interior pixels.
  // The X, Y and XY flips complete the full-resolution SSIM image.
  let dims = vec2u(frame.width, frame.height);
  let pixels = dims.x * dims.y;
  let origin = tile.xy * 16u;
  let cell = origin + lid.xy * 2u;
  let validCell = all(cell < dims);
  // Even edge cells stay within 3.5 pixels of this half's midpoint.
  let halfY = f32(origin.y + (lid.y / 4u) * 8u + 4u);
  let hash = (cell.x * 0x9e3779b9u) ^ (cell.y * 0x85ebca6bu);
  let offset = (((hash ^ (hash >> 16u)) * 0x7feb352du) >> 30u) ^ frame.phase;
  let first = vec2u(offset & 1u, offset >> 1u);
  let sx = select(1.0, -1.0, first.x != 0u);
  let sy = select(1.0, -1.0, first.y != 0u);
  let xy = vec4u(cell + first, cell + (first ^ vec2u(1u)));
  let pixel = vec2f(xy.xy) + vec2f(0.5);
  let valid = (xy.xzxz < vec4u(dims.x)) & (xy.yyww < vec4u(dims.y));
  let cells = (min(vec2u(16u), dims - origin) + vec2u(1u)) / 2u;
  var rgb0 = vec3f(0.0);
  var rgb1 = vec3f(0.0);
  var rgb2 = vec3f(0.0);
  var rgb3 = vec3f(0.0);
  var t = select(vec4f(0.0), vec4f(1.0), valid);
  var base = span.x;
  var mask = vec2u(0u);
  while (base < span.y) {
    mask = vec2u(0u);
    let size = min(BATCH, span.y - base);
    if (lane < size) { stageSplat(lane, base + lane, true); }
    workgroupBarrier();
    if (any(t >= vec4f(STOP_T))) {
      let lowEnd = min(size, 32u);
      for (var k = 0u; k < lowEnd; k++) {
        let g = cache[k];
        if (abs(g.center.y - halfY) > g.halfLimit) { continue; }
        let d = pixel - g.center;
        let u0 = dot(g.lower.xy, d);
        let vz0 = g.lower.z * d.y;
        let stepX = sx * g.lower.x;
        let stepY = sy * g.lower.y;
        let u1 = u0 + stepX;
        let u2 = u0 + stepY;
        let u3 = u1 + stepY;
        let vz1 = vz0 + sy * g.lower.z;
        let vz0_2 = vz0 * vz0;
        let vz1_2 = vz1 * vz1;
        let q = vec4f(u0 * u0 + vz0_2, u1 * u1 + vz0_2, u2 * u2 + vz1_2, u3 * u3 + vz1_2);
        let eligible = (q <= vec4f(g.qLimit)) & (t >= vec4f(STOP_T));
        if (!any(eligible)) { continue; }
        let alpha = min(vec4f(MAX_ALPHA), g.color.w * exp2(-q));
        // Freeze each ray at its own stopping hit, including its residual T.
        let accepted = eligible & (alpha >= vec4f(MIN_ALPHA));
        let a = select(vec4f(0.0), alpha, accepted);
        let blend = t * a;
        rgb0 += blend.x * g.color.rgb;
        rgb1 += blend.y * g.color.rgb;
        rgb2 += blend.z * g.color.rgb;
        rgb3 += blend.w * g.color.rgb;
        t *= vec4f(1.0) - a;
        if (accepted.x) { mask.x |= 1u << k; }
        if (all(t < vec4f(STOP_T))) { break; }
      }
      if (any(t >= vec4f(STOP_T))) {
        for (var k = 32u; k < size; k++) {
          let g = cache[k];
          if (abs(g.center.y - halfY) > g.halfLimit) { continue; }
          let d = pixel - g.center;
          let u0 = dot(g.lower.xy, d);
          let vz0 = g.lower.z * d.y;
          let stepX = sx * g.lower.x;
          let stepY = sy * g.lower.y;
          let u1 = u0 + stepX;
          let u2 = u0 + stepY;
          let u3 = u1 + stepY;
          let vz1 = vz0 + sy * g.lower.z;
          let vz0_2 = vz0 * vz0;
          let vz1_2 = vz1 * vz1;
          let q = vec4f(u0 * u0 + vz0_2, u1 * u1 + vz0_2, u2 * u2 + vz1_2, u3 * u3 + vz1_2);
          let eligible = (q <= vec4f(g.qLimit)) & (t >= vec4f(STOP_T));
          if (!any(eligible)) { continue; }
          let alpha = min(vec4f(MAX_ALPHA), g.color.w * exp2(-q));
          let accepted = eligible & (alpha >= vec4f(MIN_ALPHA));
          let a = select(vec4f(0.0), alpha, accepted);
          let blend = t * a;
          rgb0 += blend.x * g.color.rgb;
          rgb1 += blend.y * g.color.rgb;
          rgb2 += blend.z * g.color.rgb;
          rgb3 += blend.w * g.color.rgb;
          t *= vec4f(1.0) - a;
          if (accepted.x) { mask.y |= 1u << (k - 32u); }
          if (all(t < vec4f(STOP_T))) { break; }
        }
      }
      if (validCell && all(t < vec4f(STOP_T))) {
        if (atomicAdd(&stopped, 1u) + 1u == cells.x * cells.y) { tileDone = 1u; }
      }
    }
    if (base + size == span.y) { break; }
    if (workgroupUniformLoad(&tileDone) != 0u) { break; }
    masks[base + lane] = mask;
    base += BATCH;
  }
  let indices = xy.yyww * dims.x + xy.xzxz;
  if (valid.x) { storeRgb(indices.x, pixels, rgb0); }
  if (valid.y) { storeRgb(indices.y, pixels, rgb1); }
  if (valid.z) { storeRgb(indices.z, pixels, rgb2); }
  if (valid.w) { storeRgb(indices.w, pixels, rgb3); }
  let slot = index * BATCH + lane;
  rays[slot].mask = mask;
  rays[slot].base = base;
  rays[slot].t = t.x;
  rays[slot].xy = xy.x | (xy.y << 16u);
}

// Symmetric half of normalized 11-tap Gaussian (sigma 1.5). Zero padding.
const GAUSS_HALF = array<f32, 6>(
  0.26601172, 0.21300554, 0.10936069, 0.03600077, 0.00759876, 0.00102838);
const SSIM_W = 26u;
const SSIM_H = 26u;
const TILE_PIXELS = SSIM_W * SSIM_H; // 676 pixels
const ROWS = 16u * SSIM_H;           // 416 horizontal sums
// Total workgroup memory: 676*4 + 676*4 + 416*16 = 12,064 B (< 16 KiB).
var<workgroup> tileX: array<f32, TILE_PIXELS>;
var<workgroup> tilePhoto: array<u32, TILE_PIXELS>;
var<workgroup> moments1: array<vec4f, ROWS>;

fn products(x: f32, y: f32) -> vec4f {
  return vec4f(x, y, x * x + y * y, x * y);
}

// The derivative at a pixel in this window is Gaussian weight times
// dot(coefficients, [1, rendered, target]). Use 2 reciprocal divisions instead of 4.
fn ssimCoefficients(m: vec4f) -> vec3f {
  let meansSq = dot(m.xy, m.xy);
  let invLumDen = 1.0 / (meansSq + 0.0001);
  let invVarDen = 1.0 / (max(0.0, m.z - meansSq) + 0.0009);
  let lum = (2.0 * m.x * m.y + 0.0001) * invLumDen;
  let structure = (2.0 * (m.w - m.x * m.y) + 0.0009) * invVarDen;
  let dMean = (2.0 * structure * (m.y - lum * m.x)) * invLumDen;
  let dCov = (2.0 * lum) * invVarDen;
  return vec3f(dMean + dCov * (structure * m.x - m.y), -dCov * structure, dCov);
}

@compute @workgroup_size(16, 16)
fn ssim(@builtin(workgroup_id) block: vec3u, @builtin(local_invocation_id) lid: vec3u,
        @builtin(local_invocation_index) lane: u32, @builtin(global_invocation_id) pixel: vec3u) {
  let dims = vec2u(frame.width, frame.height);
  let pixels = dims.x * dims.y;
  let origin = block.xy * 16u - vec2u(5u);
  // Stage photographs once across all three channels.
  for (var idx = lane; idx < TILE_PIXELS; idx += 256u) {
    let xy = origin + vec2u(idx % SSIM_W, idx / SSIM_W);
    var p = 0u;
    if (all(xy < dims)) { p = photographs[xy.y * dims.x + xy.x]; }
    tilePhoto[idx] = p;
  }
  let valid = all(pixel.xy < dims);
  let outIdx = pixel.y * dims.x + pixel.x;
  for (var channel = 0u; channel < 3u; channel++) {
    let planeBase = channel * pixels;
    for (var idx = lane; idx < TILE_PIXELS; idx += 256u) {
      let xy = origin + vec2u(idx % SSIM_W, idx / SSIM_W);
      var x = 0.0;
      if (all(xy < dims)) { x = image[planeBase + xy.y * dims.x + xy.x]; }
      tileX[idx] = x;
    }
    workgroupBarrier();
    let shift = channel * 8u;
    for (var row = lane; row < ROWS; row += 256u) {
      let center = (row / 16u) * SSIM_W + (row % 16u) + 5u;
      let xc = tileX[center];
      let yc = f32((tilePhoto[center] >> shift) & 255u) * (1.0 / 255.0);
      var sum = GAUSS_HALF[0] * products(xc, yc);
      for (var k = 1u; k <= 5u; k++) {
        let lo = center - k;
        let hi = center + k;
        let xlo = tileX[lo];
        let ylo = f32((tilePhoto[lo] >> shift) & 255u) * (1.0 / 255.0);
        let xhi = tileX[hi];
        let yhi = f32((tilePhoto[hi] >> shift) & 255u) * (1.0 / 255.0);
        sum += GAUSS_HALF[k] * (products(xlo, ylo) + products(xhi, yhi));
      }
      moments1[row] = sum;
    }
    workgroupBarrier();
    if (valid) {
      let center = (lid.y + 5u) * 16u + lid.x;
      var m = GAUSS_HALF[0] * moments1[center];
      for (var k = 1u; k <= 5u; k++) {
        m += GAUSS_HALF[k] * (moments1[center - k * 16u] + moments1[center + k * 16u]);
      }
      let c = ssimCoefficients(m);
      maps[planeBase + outIdx] = c.x;
      maps[(3u + channel) * pixels + outIdx] = c.y;
      maps[(6u + channel) * pixels + outIdx] = c.z;
    }
    // Skip trailing barrier after the final channel.
    if (channel < 2u) { workgroupBarrier(); }
  }
}

// One 32x32 super-tile (4 raster tiles = 256 rays = 100% thread utilization)
// plus 5-pixel apron on every side: 42*42*4 + 32*42*4 = 12,432 B shared memory.
const LOSS_SIDE = 42u;
var<workgroup> coefficients: array<f32, LOSS_SIDE * LOSS_SIDE>;
var<workgroup> horizontal: array<f32, 32u * LOSS_SIDE>;

fn filterScalarPlane(base: u32, origin: vec2u, lane: u32, local: vec2u, valid: bool) -> f32 {
  let dims = vec2u(frame.width, frame.height);
  for (var i = lane; i < LOSS_SIDE * LOSS_SIDE; i += 256u) {
    let xy = origin + vec2u(i % LOSS_SIDE, i / LOSS_SIDE) - vec2u(5u);
    var value = 0.0;
    if (all(xy < dims)) { value = maps[base + xy.y * dims.x + xy.x]; }
    coefficients[i] = value;
  }
  workgroupBarrier();
  for (var i = lane; i < 32u * LOSS_SIDE; i += 256u) {
    let center = (i / 32u) * LOSS_SIDE + (i % 32u) + 5u;
    var sum = GAUSS_HALF[0] * coefficients[center];
    for (var k = 1u; k <= 5u; k++) {
      sum += GAUSS_HALF[k] * (coefficients[center - k] + coefficients[center + k]);
    }
    horizontal[i] = sum;
  }
  workgroupBarrier();
  // Only the supervised rays need the vertical convolution. The next
  // plane's first barrier protects these reads before horizontal is reused.
  var result = 0.0;
  if (valid) {
    let center = (local.y + 5u) * 32u + local.x;
    result = GAUSS_HALF[0] * horizontal[center];
    for (var k = 1u; k <= 5u; k++) {
      result += GAUSS_HALF[k] * (horizontal[center - k * 32u] + horizontal[center + k * 32u]);
    }
  }
  return result;
}

@compute @workgroup_size(256)
fn loss(@builtin(workgroup_id) block: vec3u, @builtin(local_invocation_index) lane: u32) {
  let dims = vec2u(frame.width, frame.height);
  let pixels = dims.x * dims.y;
  let tileCols = (dims.x + 15u) / 16u;
  let tileRows = (dims.y + 15u) / 16u;
  let sub = lane >> 6u;
  let subLane = lane & 63u;
  let tileCoord = block.xy * 2u + vec2u(sub & 1u, sub >> 1u);
  let tileValid = all(tileCoord < vec2u(tileCols, tileRows));
  let slot = (tileCoord.y * tileCols + tileCoord.x) * BATCH + subLane;
  let origin = block.xy * 32u;
  var xy = origin;
  if (tileValid) { xy = unpackPixel(rays[slot].xy); }
  let valid = tileValid && all(xy < dims);
  let local = xy - origin;
  var x = vec3f(0.0);
  var y = vec3f(0.0);
  var i = 0u;
  if (valid) {
    i = xy.y * dims.x + xy.x;
    x = loadRgb(i, pixels);
    y = unpack4x8unorm(photographs[i]).rgb;
  }
  var dSsim = vec3f(0.0);
  for (var c = 0u; c < 3u; c++) {
    let b = filterScalarPlane(c * pixels, origin, lane, local, valid);
    let r = filterScalarPlane((3u + c) * pixels, origin, lane, local, valid);
    let p = filterScalarPlane((6u + c) * pixels, origin, lane, local, valid);
    dSsim[c] = b + r * x[c] + p * y[c];
  }
  var err = 0u;
  var cnt = 0u;
  if (valid) {
    let diff = x - y;
    // L1 + D-SSIM + lambda L2, lambda 6 -> 15.
    // Average RGB here; projection normalizes by the sampled pixel count.
    let lambda = 6.0 + 9.0 * shortRamp(frame.step, frame.steps);
    rays[slot].gradient = ((1.0 - frame.ssimWeight) * sign(diff) - frame.ssimWeight * dSsim + 2.0 * lambda * diff) / 3.0;
    err = u32(round(dot(abs(diff), vec3f(4096.0 / 3.0))));
    cnt = 1u;
  }
  // Reuse coefficients[0..255] and horizontal[0..255] for tree reduction (zero extra shared mem).
  workgroupBarrier();
  coefficients[lane] = bitcast<f32>(err);
  horizontal[lane] = bitcast<f32>(cnt);
  workgroupBarrier();
  for (var s = 128u; s > 0u; s >>= 1u) {
    if (lane < s) {
      coefficients[lane] = bitcast<f32>(bitcast<u32>(coefficients[lane]) + bitcast<u32>(coefficients[lane + s]));
      horizontal[lane] = bitcast<f32>(bitcast<u32>(horizontal[lane]) + bitcast<u32>(horizontal[lane + s]));
    }
    workgroupBarrier();
  }
  if (lane == 0u) {
    let totalErr = bitcast<u32>(coefficients[0]);
    let totalCnt = bitcast<u32>(horizontal[0]);
    if (totalErr != 0u) { atomicAdd(&stats[0], totalErr); }
    if (totalCnt != 0u) { atomicAdd(&stats[1], totalCnt); }
    if (all(block.xy == vec2u(0u))) {
      atomicStore(&stats[3], frame.count);
    }
  }
}

// 2-bank warp-split odd-stride accumulator (2*64*13*4 = 6,656 B; total < 10 KiB).
const STRIDE = 13u;
const BANK_STRIDE = BATCH * STRIDE;
var<workgroup> partials: array<atomic<i32>, 2u * BANK_STRIDE>;
var<workgroup> replayRange: vec3u;
var<workgroup> batchHits: array<atomic<u32>, 2>;

fn toFixed(value: f32) -> i32 {
  return i32(round(clamp(value * 262144.0, -33554430.0, 33554430.0)));
}

fn accumulate(bank: u32, slot: u32, j: u32, value: f32) {
  let fixed = toFixed(value);
  if (fixed != 0) {
    atomicAdd(&partials[bank + slot * STRIDE + j], fixed);
  }
}

fn takeSum(slot: u32, j: u32) -> i32 {
  let idx = slot * STRIDE + j;
  let sum = atomicExchange(&partials[idx], 0)
    + atomicExchange(&partials[BANK_STRIDE + idx], 0);
  return i32(round(f32(sum) * 0.0625));
}

fn publish(slot: u32, id: u32, group: u32) {
  let j = 3u * group;
  let fixed = vec3i(takeSum(slot, j), takeSum(slot, j + 1u), takeSum(slot, j + 2u));
  var old = vec3i(0);
  if (fixed.x != 0) { old.x = atomicAdd(&gradients[id].values[j], fixed.x); }
  if (fixed.y != 0) { old.y = atomicAdd(&gradients[id].values[j + 1u], fixed.y); }
  if (fixed.z != 0) { old.z = atomicAdd(&gradients[id].values[j + 2u], fixed.z); }

  // A signed wrap flips the sign relative to both operands. Only wraps
  // touch the high word: three signed base-1024 digits added as a unit.
  let sum = old + fixed;
  let wrapped = ((sum ^ old) & (sum ^ fixed)) < vec3i(0);
  if (any(wrapped)) {
    let direction = select(vec3i(-1), vec3i(1), fixed > vec3i(0));
    let carry = select(vec3i(0), direction, wrapped);
    atomicAdd(&gradients[id].values[12u + group], carry.x + (carry.y << 10u) + (carry.z << 20u));
  }
}

@compute @workgroup_size(64)
fn backward(@builtin(workgroup_id) tile: vec3u, @builtin(num_workgroups) grid: vec3u,
            @builtin(local_invocation_index) lane: u32) {
  let index = tile.y * grid.x + tile.x;
  let slot = index * BATCH + lane;
  if (lane == 0u) { replayRange = vec3u(ranges[index], rays[slot].base); }
  let span = workgroupUniformLoad(&replayRange);
  if (span.x == span.y) { return; }
  var base = span.z;
  let ray = rays[slot];
  let pixel = vec2f(unpackPixel(ray.xy)) + vec2f(0.5);
  let track = frame.step > frame.densifyFrom && frame.step <= frame.densifyTo;
  let groups = select(3u, 4u, track);
  let word = lane >> 5u;
  let bank = word * BANK_STRIDE;
  let local = lane & 31u;
  let rot = lane & 3u;
  var mask = ray.mask;
  var t = ray.t;
  var tail = 0.0;
  loop {
    if (mask.x != 0u) { atomicOr(&batchHits[0], mask.x); }
    if (mask.y != 0u) { atomicOr(&batchHits[1], mask.y); }
    workgroupBarrier();
    if (lane == 0u) {
      batchHitUnion = vec2u(atomicLoad(&batchHits[0]), atomicLoad(&batchHits[1]));
      atomicStore(&batchHits[0], 0u);
      atomicStore(&batchHits[1], 0u);
    }
    let allHits = workgroupUniformLoad(&batchHitUnion);
    let hit0 = allHits.x;
    let hit1 = allHits.y;
    if ((hit0 | hit1) == 0u) {
      if (base == span.x) { break; }
      base -= BATCH;
      mask = masks[base + lane];
      continue;
    }
    let hits = select(hit0, hit1, word != 0u);
    if ((hits & (1u << local)) != 0u) { stageSplat(lane, base + lane, false); }
    workgroupBarrier();
    while (any(mask != vec2u(0u))) {
      let upper = mask.y != 0u;
      let j = firstLeadingBit(select(mask.x, mask.y, upper));
      let k = j + select(0u, 32u, upper);
      let bit = 1u << j;
      mask ^= select(vec2u(bit, 0u), vec2u(0u, bit), upper);
      let g = cache[k];
      let w = whiten(g, pixel);
      let density = exp2(-0.7213475204444817 * dot(w, w));
      let raw = g.color.w * density;
      let a = min(MAX_ALPHA, raw);
      t = min(1.0, t / (1.0 - a));
      let blend = t * a;
      let difference = dot(ray.gradient, g.color.rgb) - tail;
      tail += a * difference;
      let dAlpha = select(0.0, t * difference, raw <= MAX_ALPHA);
      let dColor = blend * ray.gradient;
      var dCenter = vec2f(0.0);
      var dShape = vec3f(0.0);
      if (dAlpha != 0.0) {
        let dExponent = dAlpha * a;
        let eW = dExponent * w;
        dCenter = vec2f(g.lower.x * eW.x, dot(g.lower.yz, eW));
        dShape = -vec3f(0.5 * eW.x * w.x, eW.x * w.y, 0.5 * eW.y * w.y);
      }
      // Rotate channel group accumulation order by (lane & 3u) to cut bank conflicts.
      for (var c = 0u; c < groups; c++) {
        let grpSum = c + rot;
        let grp = select(grpSum, grpSum - groups, grpSum >= groups);
        switch grp {
          case 0u: {
            if (dAlpha != 0.0) {
              accumulate(bank, k, 0u, dCenter.x);
              accumulate(bank, k, 1u, dCenter.y);
              accumulate(bank, k, 2u, dShape.x);
            }
          }
          case 1u: {
            if (dAlpha != 0.0) {
              accumulate(bank, k, 3u, dShape.y);
              accumulate(bank, k, 4u, dShape.z);
            }
            accumulate(bank, k, 5u, dColor.r);
          }
          case 2u: {
            accumulate(bank, k, 6u, dColor.g);
            accumulate(bank, k, 7u, dColor.b);
            if (dAlpha != 0.0) {
              accumulate(bank, k, 8u, dAlpha * density);
            }
          }
          default: {
            if (dAlpha != 0.0) {
              accumulate(bank, k, 9u, abs(dCenter.x));
              accumulate(bank, k, 10u, abs(dCenter.y));
            }
            accumulate(bank, k, 11u, blend);
          }
        }
      }
    }
    workgroupBarrier();
    let group = local & 3u;
    if (group < groups) {
      for (var bit = local >> 2u; bit < 32u; bit += 8u) {
        if ((hits & (1u << bit)) != 0u) {
          let k = word * 32u + bit;
          publish(k, cache[k].id, group);
        }
      }
    }
    if (base == span.x) { break; }
    base -= BATCH;
    mask = masks[base + lane];
  }
}
`,Ar=`
enable subgroups;
${Ae}

const BATCH = 64u;
const MAX_ALPHA = 0.99;
const STRIDE = 13u;

struct Ray {
  mask: vec2u,
  base: u32,
  t: f32,
  gradient: vec3f,
  xy: u32,
}

@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var<storage, read> projected: array<Projected>;
@group(0) @binding(2) var<storage, read> ranges: array<vec2u>;
@group(0) @binding(3) var<storage, read> pairs: array<vec2u>;
@group(0) @binding(5) var<storage, read_write> gradients: array<Gradient>;
@group(0) @binding(7) var<storage, read_write> masks: array<vec2u>;
@group(0) @binding(9) var<storage, read_write> rays: array<Ray>;

struct TileSplat {
  lower: vec3f,
  id: u32,
  color: vec4f,
  center: vec2f,
}

var<workgroup> cache: array<TileSplat, BATCH>;
var<workgroup> partials: array<atomic<i32>, BATCH * STRIDE>;
var<workgroup> replayRange: vec3u;
var<workgroup> batchHits: array<array<atomic<u32>, 2>, 2>;

fn stageSplat(lane: u32, pairIndex: u32) {
  let id = pairs[pairIndex].y;
  let p = projected[id];
  cache[lane] = TileSplat(p.conic.xyz, id, p.color, p.center.xy);
}

fn whiten(g: TileSplat, pixel: vec2f) -> vec2f {
  let d = pixel - g.center;
  return vec2f(dot(g.lower.xy, d), g.lower.z * d.y);
}

fn unpackPixel(p: u32) -> vec2u { return vec2u(p & 65535u, p >> 16u); }

fn toFixed(value: f32) -> i32 {
  return i32(round(clamp(value * 262144.0, -33554430.0, 33554430.0)));
}

// 1-lane-per-splat publish: zero idle threads when !track, skips zero stores,
// and batches all L2 atomics for a splat onto the same 64 B cache line.
fn publishSplat(k: u32, id: u32, track: bool) {
  let baseIdx = k * STRIDE;
  var carry = vec4i(0);
  var anyWrap = false;
  let limit = select(9u, 12u, track);
  for (var j = 0u; j < limit; j++) {
    let sum = atomicExchange(&partials[baseIdx + j], 0);
    let fixed = i32(round(f32(sum) * 0.0625));
    if (fixed != 0) {
      let old = atomicAdd(&gradients[id].values[j], fixed);
      let next = old + fixed;
      if (((next ^ old) & (next ^ fixed)) < 0) {
        let dir = select(-1, 1, fixed > 0);
        let grp = j / 3u;
        let off = j - grp * 3u;
        carry[grp] += dir << (off * 10u);
        anyWrap = true;
      }
    }
  }
  if (anyWrap) {
    if (carry.x != 0) { atomicAdd(&gradients[id].values[12], carry.x); }
    if (carry.y != 0) { atomicAdd(&gradients[id].values[13], carry.y); }
    if (carry.z != 0) { atomicAdd(&gradients[id].values[14], carry.z); }
    if (carry.w != 0) { atomicAdd(&gradients[id].values[15], carry.w); }
  }
}

@compute @workgroup_size(64)
fn backward(@builtin(workgroup_id) tile: vec3u, @builtin(num_workgroups) grid: vec3u,
            @builtin(local_invocation_index) lane: u32,
            @builtin(subgroup_invocation_id) sgLane: u32,
            @builtin(subgroup_size) sgSize: u32) {
  let index = tile.y * grid.x + tile.x;
  let slot = index * BATCH + lane;
  if (lane == 0u) { replayRange = vec3u(ranges[index], rays[slot].base); }
  let span = workgroupUniformLoad(&replayRange);
  if (span.x == span.y) { return; }
  var base = span.z;
  let ray = rays[slot];
  let pixel = vec2f(unpackPixel(ray.xy)) + vec2f(0.5);
  let track = frame.step > frame.densifyFrom && frame.step <= frame.densifyTo;
  let word = lane >> 5u;
  let local = lane & 31u;
  var curBuf = 0u;
  var curMask = ray.mask;
  var subMask = vec2u(subgroupOr(curMask.x), subgroupOr(curMask.y));
  if (subgroupElect()) {
    if (subMask.x != 0u) { atomicOr(&batchHits[0][0], subMask.x); }
    if (subMask.y != 0u) { atomicOr(&batchHits[0][1], subMask.y); }
  }
  var t = ray.t;
  var tail = 0.0;
  loop {
    // Barrier 1: batchHits[curBuf] writes visible; previous publishSplat() reads finished.
    workgroupBarrier();
    let hit0 = atomicLoad(&batchHits[curBuf][0]);
    let hit1 = atomicLoad(&batchHits[curBuf][1]);
    let anyHit = (hit0 | hit1) != 0u;
    let hasNext = base != span.x;
    let nextBuf = curBuf ^ 1u;
    var nextMask = vec2u(0u);
    var nextSubMask = vec2u(0u);
    if (hasNext) {
      nextMask = masks[base - BATCH + lane];
      nextSubMask = vec2u(subgroupOr(nextMask.x), subgroupOr(nextMask.y));
      if (subgroupElect()) {
        if (nextSubMask.x != 0u) { atomicOr(&batchHits[nextBuf][0], nextSubMask.x); }
        if (nextSubMask.y != 0u) { atomicOr(&batchHits[nextBuf][1], nextSubMask.y); }
      }
    }
    let hits = select(hit0, hit1, word != 0u);
    let myHit = (hits & (1u << local)) != 0u;
    if (myHit) { stageSplat(lane, base + lane); }
    // Barrier 2: cache[] populated; all lanes finished reading batchHits[curBuf].
    workgroupBarrier();
    if (lane == 0u && anyHit) {
      atomicStore(&batchHits[curBuf][0], 0u);
      atomicStore(&batchHits[curBuf][1], 0u);
    }
    // Walk subgroup union mask uniformly so every lane participates in subgroupAdd.
    // When !anyHit, subMask is already 0 so the loop runs zero times.
    while (any(subMask != vec2u(0u))) {
      let upper = subMask.y != 0u;
      let j = firstLeadingBit(select(subMask.x, subMask.y, upper));
      let k = j + select(0u, 32u, upper);
      let bit = 1u << j;
      subMask ^= select(vec2u(bit, 0u), vec2u(0u, bit), upper);
      let laneHit = (select(curMask.x, curMask.y, upper) & bit) != 0u;
      var f5 = 0; var f6 = 0; var f7 = 0;
      var dAlpha = 0.0;
      var a = 0.0;
      var density = 0.0;
      var blend = 0.0;
      var w = vec2f(0.0);
      var lower = vec3f(0.0);
      if (laneHit) {
        let g = cache[k];
        lower = g.lower;
        w = whiten(g, pixel);
        density = exp2(-0.7213475204444817 * dot(w, w));
        let raw = g.color.w * density;
        a = min(MAX_ALPHA, raw);
        t = min(1.0, t / (1.0 - a));
        blend = t * a;
        let difference = dot(ray.gradient, g.color.rgb) - tail;
        tail += a * difference;
        dAlpha = select(0.0, t * difference, raw <= MAX_ALPHA);
        let dColor = blend * ray.gradient;
        f5 = toFixed(dColor.r);
        f6 = toFixed(dColor.g);
        f7 = toFixed(dColor.b);
      }
      // Parallelize subgroup atomicAdds across lanes 0..11 (1 conflict-free op when sgSize >= 12).
      var laneVal = 0;
      let s5 = subgroupAdd(f5);
      let s6 = subgroupAdd(f6);
      let s7 = subgroupAdd(f7);
      if (sgSize >= 12u) {
        if (sgLane == 5u) { laneVal = s5; }
        else if (sgLane == 6u) { laneVal = s6; }
        else if (sgLane == 7u) { laneVal = s7; }
      } else if (sgLane == 0u) {
        let baseIdx = k * STRIDE;
        if (s5 != 0) { atomicAdd(&partials[baseIdx + 5u], s5); }
        if (s6 != 0) { atomicAdd(&partials[baseIdx + 6u], s6); }
        if (s7 != 0) { atomicAdd(&partials[baseIdx + 7u], s7); }
      }
      var f0 = 0; var f1 = 0; var f2 = 0; var f3 = 0;
      var f4 = 0; var f8 = 0; var f9 = 0; var f10 = 0; var f11 = 0;
      if (laneHit) {
        if (dAlpha != 0.0) {
          let dExponent = dAlpha * a;
          let eW = dExponent * w;
          let dCenter = vec2f(lower.x * eW.x, dot(lower.yz, eW));
          let dShape = -vec3f(0.5 * eW.x * w.x, eW.x * w.y, 0.5 * eW.y * w.y);
          f0 = toFixed(dCenter.x);
          f1 = toFixed(dCenter.y);
          f2 = toFixed(dShape.x);
          f3 = toFixed(dShape.y);
          f4 = toFixed(dShape.z);
          f8 = toFixed(dAlpha * density);
          if (track) {
            f9 = toFixed(abs(dCenter.x));
            f10 = toFixed(abs(dCenter.y));
          }
        }
        if (track) { f11 = toFixed(blend); }
      }
      if (subgroupAny(laneHit && dAlpha != 0.0)) {
        let s0 = subgroupAdd(f0);
        let s1 = subgroupAdd(f1);
        let s2 = subgroupAdd(f2);
        let s3 = subgroupAdd(f3);
        let s4 = subgroupAdd(f4);
        let s8 = subgroupAdd(f8);
        if (sgSize >= 12u) {
          if (sgLane == 0u) { laneVal = s0; }
          else if (sgLane == 1u) { laneVal = s1; }
          else if (sgLane == 2u) { laneVal = s2; }
          else if (sgLane == 3u) { laneVal = s3; }
          else if (sgLane == 4u) { laneVal = s4; }
          else if (sgLane == 8u) { laneVal = s8; }
        } else if (sgLane == 0u) {
          let baseIdx = k * STRIDE;
          if (s0 != 0) { atomicAdd(&partials[baseIdx + 0u], s0); }
          if (s1 != 0) { atomicAdd(&partials[baseIdx + 1u], s1); }
          if (s2 != 0) { atomicAdd(&partials[baseIdx + 2u], s2); }
          if (s3 != 0) { atomicAdd(&partials[baseIdx + 3u], s3); }
          if (s4 != 0) { atomicAdd(&partials[baseIdx + 4u], s4); }
          if (s8 != 0) { atomicAdd(&partials[baseIdx + 8u], s8); }
        }
        if (track) {
          let s9 = subgroupAdd(f9);
          let s10 = subgroupAdd(f10);
          if (sgSize >= 12u) {
            if (sgLane == 9u) { laneVal = s9; }
            else if (sgLane == 10u) { laneVal = s10; }
          } else if (sgLane == 0u) {
            let baseIdx = k * STRIDE;
            if (s9 != 0) { atomicAdd(&partials[baseIdx + 9u], s9); }
            if (s10 != 0) { atomicAdd(&partials[baseIdx + 10u], s10); }
          }
        }
      }
      if (track) {
        let s11 = subgroupAdd(f11);
        if (sgSize >= 12u) {
          if (sgLane == 11u) { laneVal = s11; }
        } else if (sgLane == 0u && s11 != 0) {
          atomicAdd(&partials[k * STRIDE + 11u], s11);
        }
      }
      if (sgSize >= 12u && sgLane < 12u && laneVal != 0) {
        atomicAdd(&partials[k * STRIDE + sgLane], laneVal);
      }
    }
    // Barrier 3: partials[] finished; batchHits[curBuf] reset visible before next reuse.
    workgroupBarrier();
    if (myHit) {
      publishSplat(lane, cache[lane].id, track);
    }
    if (!hasNext) { break; }
    base -= BATCH;
    curMask = nextMask;
    subMask = nextSubMask;
    curBuf = nextBuf;
  }
}
`;async function zr(e){const{device:a}=e,i="3DGS tile raster and gradients",t=a.createShaderModule({label:i,code:_r}),r=e.target.size/4,s=(m,x)=>e.createBuffer({label:m,size:x,usage:GPUBufferUsage.STORAGE}),o=kr(e),n=s("Rendered RGB",r*12),l=s("Supervised rays",e.maxTiles*64*32),c=s("SSIM derivatives",r*36),p=["uniform","read-only-storage","read-only-storage","read-only-storage","read-only-storage","storage","storage","storage","storage","storage","storage"],f=(m,x)=>x.map(u=>({binding:u,buffer:m[u],type:p[u],dynamic:u===0||u===4,size:u===0?he:u===4?e.target.size:void 0})),h=await o,g=[e.frame,e.projected,h.ranges,h.pairs,e.target,e.gradients,e.stats,h.scratch,n,l,c],d=(m,x,u=t)=>ct(a,m,u,m,f(g,x)),y=!!a.features?.has("subgroups");let w;if(y){let m=!1;a.pushErrorScope("validation");try{const u=a.createShaderModule({label:`${i} (subgroups)`,code:Ar});w=d("backward",[0,1,2,3,5,7,9],u).catch(b=>{if(!(b instanceof GPUPipelineError))throw b;return m=!0,d("backward",[0,1,2,3,5,7,9],t)})}catch{m=!0,w=d("backward",[0,1,2,3,5,7,9],t)}const x=a.popErrorScope();w=w.then(async u=>await x&&!m?d("backward",[0,1,2,3,5,7,9],t):u,async u=>{throw await x,u})}else w=d("backward",[0,1,2,3,5,7,9],t);const[v,k,z,R]=await Promise.all([d("render",[0,1,2,3,7,8,9]),d("ssim",[0,4,8,10]),d("loss",[0,4,6,8,9,10]),w]);function B(m,x){const u=f(g,x),b=x.includes(4),_=lt(a,m,u,m.label);return(T,O,G,M,E)=>{const U=M?.buffer??e.frame,Q=M?.offset??0;if(T.setPipeline(m),b){const J=E?.buffer??e.target,j=E?.offset??0;T.setBindGroup(0,_.get(U,J),[Q,j])}else T.setBindGroup(0,_.get(U),[Q]);T.dispatchWorkgroups(O,G)}}const S=B(v,[0,1,2,3,7,8,9]),I=B(k,[0,4,8,10]),C=B(z,[0,4,6,8,9,10]),P=B(R,[0,1,2,3,5,7,9]);function L(m,x,u,b,_){const T=Math.ceil(x/16),O=Math.ceil(u/16),G=Math.ceil(x/32),M=Math.ceil(u/32);S(m,T,O,b),I(m,T,O,b,_),C(m,G,M,b,_),P(m,T,O,b)}const A=((m,x,u,b)=>{h.bin(m,x,u,b);const _=m.beginComputePass({label:i});L(_,u,b),_.end()});return A.clearBins=h.clear,A.clearBinsInPass=h.clearInPass,A.dispatchInPass=(m,x,u,b,_,T)=>{h.dispatch(m,x,_),L(m,u,b,_,T)},A}const Er=`struct StructureFilter {
  stage: u32,
  radius: u32,
  level: u32,
  frequency2: f32,
  taps: array<vec4f, ST_TAPS>,
}

@group(0) @binding(6) var<storage, read> photos: array<u32>;
@group(0) @binding(7) var<storage, read_write> stImage: array<vec4f>;
@group(0) @binding(8) var<storage, read_write> stBase: array<vec4f>;
@group(0) @binding(9) var<storage, read_write> stHorizontal: array<vec4f>;
@group(0) @binding(10) var<storage, read_write> stField: array<vec4f>;
@group(0) @binding(11) var<storage, read_write> stPeak: atomic<u32>;
@group(0) @binding(12) var<uniform> stBlur: StructureFilter;

// Cooperative strips including repeated edge pixels. Even the largest
// vertical halo (ST_COLUMNS = 4, radius = 41) uses only 584 * 16 = 9,344 B.
const ST_ROWS = ST_LANES / ST_COLUMNS;
const ROW_STRIP = ST_LANES + 2u * (ST_TAPS - 1u); // 338 vec4f (5,408 B)
var<workgroup> strip: array<vec4f, ST_LANES + 2u * ST_COLUMNS * (ST_TAPS - 1u)>; // 584 (9,344 B)
var<workgroup> rowStrip: array<vec4f, ROW_STRIP>;
var<workgroup> groupPeak: atomic<u32>;
var<workgroup> traceEpsilon: f32;

fn stConvolveRow(p: u32) -> vec4f {
  var result = stBlur.taps[0].xxxy * rowStrip[p];
  for (var d = 1u; d <= stBlur.radius; d++) {
    result += stBlur.taps[d].xxxy * (rowStrip[p - d] + rowStrip[p + d]);
  }
  return result;
}

fn stConvolve(p: u32, stride: u32) -> vec4f {
  var result = stBlur.taps[0].xxxy * strip[p];
  for (var d = 1u; d <= stBlur.radius; d++) {
    let delta = d * stride;
    result += stBlur.taps[d].xxxy * (strip[p - delta] + strip[p + delta]);
  }
  return result;
}

fn cascadeInput(i: u32) -> vec4f {
  if (stBlur.level == 0u) { return unpack4x8unorm(photos[i]); }
  return stImage[i];
}

@compute @workgroup_size(1)
fn clearPeak() {
  atomicStore(&stPeak, 0u);
}

@compute @workgroup_size(ST_LANES)
fn structureRows(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_index) lane: u32) {
  let start = group.x * ST_LANES;
  let row = group.y * frame.width;
  let radius = stBlur.radius;
  if (stBlur.stage == ST_BASE) {
    // Fuse Sobel structure tensor directly into the BASE horizontal pass (-1 dispatch, -32.8 MB/obs, bit-exact).
    let maxX = i32(frame.width) - 1;
    let maxY = i32(frame.height) - 1;
    let y0 = u32(clamp(i32(group.y) - 1, 0, maxY)) * frame.width;
    let y1 = row;
    let y2 = u32(clamp(i32(group.y) + 1, 0, maxY)) * frame.width;
    for (var k = lane; k < ST_LANES + 2u * radius; k += ST_LANES) {
      let cx = clamp(i32(start + k) - i32(radius), 0, maxX);
      let xl = u32(max(cx - 1, 0));
      let xm = u32(cx);
      let xr = u32(min(cx + 1, maxX));
      let tl = stImage[y0 + xl].rgb;
      let tm = stImage[y0 + xm].rgb;
      let tr = stImage[y0 + xr].rgb;
      let ml = stImage[y1 + xl].rgb;
      let mr = stImage[y1 + xr].rgb;
      let bl = stImage[y2 + xl].rgb;
      let bm = stImage[y2 + xm].rgb;
      let br = stImage[y2 + xr].rgb;
      let diagonal = br - tl;
      let opposite = tr - bl;
      let dx = diagonal + opposite + 2.0 * (mr - ml);
      let dy = diagonal - opposite + 2.0 * (bm - tm);
      rowStrip[k] = vec4f(dot(dx, dx), dot(dx, dy), dot(dy, dy), 0.0);
    }
  } else {
    for (var k = lane; k < ST_LANES + 2u * radius; k += ST_LANES) {
      let x = clamp(i32(start + k) - i32(radius), 0, i32(frame.width) - 1);
      let i = row + u32(x);
      if (stBlur.stage == ST_PREBLUR || stBlur.stage == ST_CASCADE) {
        rowStrip[k] = cascadeInput(i);
      } else {
        rowStrip[k] = stBase[i];
      }
    }
  }
  workgroupBarrier();
  let x = start + lane;
  if (x < frame.width) { stHorizontal[row + x] = stConvolveRow(radius + lane); }
}

fn integrateBand(i: u32, value: vec4f) {
  let weight = value.w * value.w * value.w;
  let orientation = value.xyz / (value.x + value.z + traceEpsilon);
  var sum = vec4f(orientation * (stBlur.frequency2 * weight), weight);
  if (stBlur.level != 0u) { sum += stField[i]; }
  if (stBlur.level + 1u == ST_LEVELS) {
    sum = vec4f(sum.xyz / (sum.w + 1e-6), sum.w);
  }
  stField[i] = sum;
}

@compute @workgroup_size(ST_COLUMNS, ST_ROWS)
fn structureColumns(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_index) lane: u32) {
  let x = group.x * ST_COLUMNS + lane % ST_COLUMNS;
  let start = group.y * ST_ROWS;
  let halo = stBlur.radius * ST_COLUMNS;
  if (x < frame.width) {
    for (var k = lane; k < ST_LANES + 2u * halo; k += ST_LANES) {
      let y = clamp(i32(start + k / ST_COLUMNS) - i32(stBlur.radius), 0, i32(frame.height) - 1);
      strip[k] = stHorizontal[u32(y) * frame.width + x];
    }
  }
  if (lane == 0u && stBlur.stage == ST_INTEGRATE) {
    // Dividing the base tensor by the image-wide max trace commutes with
    // the linear blur and cancels in T / trace(T), except in its epsilon.
    traceEpsilon = 1e-8 * (bitcast<f32>(atomicLoad(&stPeak)) + 1e-6);
  }
  workgroupBarrier();
  let y = start + lane / ST_COLUMNS;
  let valid = x < frame.width && y < frame.height;
  var value = vec4f(0.0);
  if (valid) { value = stConvolve(halo + lane, ST_COLUMNS); }
  if (stBlur.stage == ST_BASE) {
    // The trace is nonnegative, so its bit pattern preserves ordering.
    atomicMax(&groupPeak, bitcast<u32>(value.x + value.z));
    workgroupBarrier();
    if (lane == 0u) { atomicMax(&stPeak, atomicLoad(&groupPeak)); }
  }
  if (!valid) { return; }
  let i = y * frame.width + x;
  switch stBlur.stage {
    case ST_PREBLUR: { stImage[i] = value; }
    case ST_BASE: { stBase[i] = value; }
    case ST_CASCADE: {
      // The preceding horizontal pass consumed the old image. Only the
      // same pixel is needed now, so the RGB cascade can advance in place.
      stBase[i].w = length(cascadeInput(i).xyz - value.xyz);
      if (stBlur.level + 1u < ST_LEVELS) { stImage[i] = value; }
    }
    default: { integrateBand(i, value); }
  }
}

// Wang hashes of adjacent seeds give the two uniforms for Box-Muller.
// This observation precedes Adam, so use the number of completed steps.
fn structureNoise(i: u32) -> vec2f {
  let seed = i * 2654435761u + ((frame.step - 1u) & 65535u) * 40503u;
  var pair = vec2u(seed, seed + 1u);
  pair = (pair ^ (pair >> vec2u(16u)) ^ vec2u(61u)) * 9u;
  pair = (pair ^ (pair >> vec2u(4u))) * 0x27d4eb2du;
  let uv = vec2f(pair ^ (pair >> vec2u(15u))) * (1.0 / 4294967295.0);
  let angle = 6.28318530718 * uv.y;
  return sqrt(-2.0 * log(max(uv.x, 1e-7))) * vec2f(cos(angle), sin(angle));
}

// Field lookup uses zero padding, not the clamped edges of the blurs.
fn fieldTap(p: vec2i) -> vec4f {
  if (any(vec2u(p) >= vec2u(frame.width, frame.height))) { return vec4f(0.0); }
  return stField[u32(p.y) * frame.width + u32(p.x)];
}

// Bilinear structure tensor and accumulated DoG energy weight at half-integer pixel center p.
fn structureFrequency(p: vec2f) -> vec4f {
  let q = p - vec2f(0.5);
  let top = vec2i(floor(q));
  let bottom = top + vec2i(0, 1);
  let f = fract(q);
  let a = mix(fieldTap(top), fieldTap(top + vec2i(1, 0)), f.x);
  let b = mix(fieldTap(bottom), fieldTap(bottom + vec2i(1, 0)), f.x);
  return mix(a, b, f.y);
}

const MIN_STRUCTURE_LOGIT = -2.944439; // log(0.05 / 0.95)

@compute @workgroup_size(PROJECTION_GROUP)
fn scoreStructure(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= frame.count) { return; }
  let center = projected[i].center;
  if (center.z <= 0.0 || absScreenGradient(i) < 2e-5 || !(gaussians[i].position.w > MIN_STRUCTURE_LOGIT)) {
    return;
  }

  // Score the three actual axes, without mip smoothing or footprint caps.
  let invFocal = 1.0 / frame.intrinsics.xy;
  let ray = (center.xy - frame.intrinsics.zw) * invFocal;
  let limit = 0.65 * vec2f(f32(frame.width), f32(frame.height)) * abs(invFocal);
  let j = jacobian(clamp(ray, -limit, limit), 1.0 / center.z);
  let rotation = axes(normalize(gaussians[i].rotation));
  let scale = exp(gaussians[i].scale.xyz);
  let u = (j.u * rotation) * scale;
  let v = (j.v * rotation) * scale;

  // Subtraction-free 2D Cholesky factor of U U^T + 0.3 I.
  let area = cross(u, v);
  let det = dot(area, area);
  let uu = dot(u, u);
  let vv = dot(v, v);
  let xx2 = uu + 0.3;
  let invXx = inverseSqrt(xx2);
  let xx = xx2 * invXx;
  let yx = dot(u, v) * invXx;
  let yy = sqrt(det + 0.3 * (uu + vv + 0.3)) * invXx;
  let noise = structureNoise(i);
  let p = center.xy + vec2f(xx * noise.x, yx * noise.x + yy * noise.y);
  // Ignore out-of-bounds samples and flat zero-energy regions so skies/walls/borders
  // are never pruned as overresolved.
  if (any(p < vec2f(0.0)) || any(p >= vec2f(f32(frame.width), f32(frame.height)))) { return; }
  let sw = structureFrequency(p);
  if (sw.w < 1e-6) { return; }
  let s = sw.xyz;
  let etaSq = u * u * s.x + (2.0 * u * v) * s.y + v * v * s.z;
  let eta = sqrt(max(vec3f(0.0), etaSq));
  let strongest = max(eta.x, max(eta.y, eta.z));
  history[i].total += 1u;
  if (strongest > 1.0) { history[i].high += 1u; }
  if (strongest <= 0.1) { history[i].low += 1u; }
  // Quantize only the running maxima, not the per-view threshold tests.
  let nextEta = max(vec3f(history[i].etaX, history[i].etaY, history[i].etaZ), floor(eta * 65536.0) / 65536.0);
  history[i].etaX = nextEta.x;
  history[i].etaY = nextEta.y;
  history[i].etaZ = nextEta.z;
}
`,He=4,it=1.5,Wt=3,Yt=1+Math.round(4*Wt*it**(He-1)),Qe=256,et=4,Vt=0,Xt=1,Zt=2,st=3;function Tr({device:e,createBuffer:a}){const i=(1+Yt)*16,t=e.limits.minUniformBufferOffsetAlignment,r=Math.ceil(i/t)*t,s=new Uint32Array(2+2*He),o=a({label:"Structure filters",size:s.length*r,usage:GPUBufferUsage.UNIFORM,mappedAtCreation:!0}),n=new Float32Array(o.getMappedRange()),l=new Uint32Array(n.buffer);function c(g,d){const y=Math.round(4*d);let w=1;n[g]=1;for(let v=1;v<=y;v++){const k=Math.exp(-.5*v*v/(d*d));n[g+v*4]=k,w+=2*k}for(let v=0;v<=y;v++)n[g+v*4]/=w;return y}let p=0;function f(g,d,y=0,w=0){const v=p*r;s[p++]=v;const k=v/4;l[k]=g,l[k+1]=c(k+4,d),l[k+2]=y,g===st&&(n[k+3]=1/(w*w),c(k+5,y===0?0:2*w))}f(Vt,it),f(Xt,1);let h=0;for(let g=0;g<He;g++){const d=it**g;f(Zt,Math.sqrt(d*d-h*h),g),f(st,Wt*d,g,d),h=d}return o.unmap(),{buffer:o,size:i,offsets:s}}async function Pr(e,a){const{device:i,frame:t,target:r}=e,s=i.createShaderModule({label:"Structure tensor and anisotropic split votes",code:`${Ae}
      const ST_LANES = ${Qe}u;
      const ST_COLUMNS = ${et}u;
      const ST_TAPS = ${Yt}u;
      const ST_LEVELS = ${He}u;
      const ST_PREBLUR = ${Vt}u;
      const ST_BASE = ${Xt}u;
      const ST_CASCADE = ${Zt}u;
      const ST_INTEGRATE = ${st}u;
      ${Ht}
      ${Er}`}),o=m=>e.createBuffer({label:m,size:r.size*4,usage:GPUBufferUsage.STORAGE}),n=o("Structure field"),l=e.createBuffer({label:"Peak structure trace",size:4,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST}),c=Tr(e),p=GPUShaderStage.COMPUTE,f=i.createBindGroupLayout({entries:[{binding:0,visibility:p,buffer:{type:"uniform",hasDynamicOffset:!0}},{binding:6,visibility:p,buffer:{type:"read-only-storage",hasDynamicOffset:!0}},{binding:7,visibility:p,buffer:{type:"storage"}},{binding:8,visibility:p,buffer:{type:"storage"}},{binding:9,visibility:p,buffer:{type:"storage"}},{binding:10,visibility:p,buffer:{type:"storage"}},{binding:11,visibility:p,buffer:{type:"storage"}},{binding:12,visibility:p,buffer:{type:"uniform",hasDynamicOffset:!0}}]}),h=[o("Structure RGB cascade"),o("Structure base and band"),o("Structure horizontal pass"),n,l],g=new WeakMap;function d(m,x){let u=g.get(m);u||(u=new WeakMap,g.set(m,u));let b=u.get(x);return b||(b=i.createBindGroup({layout:f,entries:[{binding:0,resource:{buffer:m,offset:0,size:he}},{binding:6,resource:{buffer:x,offset:0,size:r.size}},{binding:7,resource:{buffer:h[0]}},{binding:8,resource:{buffer:h[1]}},{binding:9,resource:{buffer:h[2]}},{binding:10,resource:{buffer:h[3]}},{binding:11,resource:{buffer:h[4]}},{binding:12,resource:{buffer:c.buffer,size:c.size}}]}),u.set(x,b)),b}const y=i.createPipelineLayout({bindGroupLayouts:[f]}),w=[{binding:0,buffer:t,type:"uniform",dynamic:!0,size:he},{binding:1,buffer:e.params,type:"storage"},{binding:2,buffer:e.projected,type:"storage"},{binding:3,buffer:e.gradients,type:"storage"},{binding:5,buffer:a,type:"storage"},{binding:10,buffer:n,type:"storage"}],v=(m,x=y)=>i.createComputePipelineAsync({label:m,layout:x,compute:{module:s,entryPoint:m}}),[k,z,R,B]=await Promise.all([v("clearPeak","auto"),v("structureRows"),v("structureColumns"),ct(i,"scoreStructure",s,"scoreStructure",w)]),S=i.createBindGroup({layout:k.getBindGroupLayout(0),entries:[{binding:11,resource:{buffer:l}}]}),I=lt(i,B,w,"scoreStructure"),C=new Uint32Array(3),P=m=>{m.clearBuffer(l)},L=(m,x,u,b,_,T)=>{if(!x)return;const O=_?.buffer??t,G=_?.offset??0,M=T?.buffer??r,E=T?.offset??0;m.setPipeline(k),m.setBindGroup(0,S),m.dispatchWorkgroups(1);const U=Math.ceil(u/Qe),Q=Math.ceil(u/et),J=Math.ceil(b/(Qe/et)),j=d(O,M);C[0]=G,C[1]=E;for(let D=0;D<c.offsets.length;D++)C[2]=c.offsets[D],m.setPipeline(z),m.setBindGroup(0,j,C,0,3),m.dispatchWorkgroups(U,b),m.setPipeline(R),m.dispatchWorkgroups(Q,J);m.setPipeline(B),m.setBindGroup(0,I.get(O),[G]),Le(m,x)},A=((m,x,u,b)=>{if(!x)return;P(m);const _=m.beginComputePass({label:"Structure observation"});L(_,x,u,b),_.end()});return A.clear=P,A.dispatchInPass=L,A}const _t=10,Rr=50,Br=100,At=4*1024*1024,zt="colmap-gaussian-device",Et="colmap-gaussian-optimization";function Tt(e,a,i){const t=i??Ge(a);return t.resetEvery>0&&e>t.densifyFrom&&e<=t.densifyTo&&e<a&&e%t.resetEvery===0}function Ir(e){if(!Number.isInteger(e)||e<1||e>4294967295)throw new RangeError("Invalid training step count.")}async function jr(e,a,i,t=Bt){const r=Rt(t),{steps:s,maxImageSize:o}=r;Ir(s);const n=Ge(s,r);return Cr(a,async(l,c,p)=>{const f=gt()?Promise.resolve(void 0):l.then(async I=>{if(!(c.aborted||typeof I.createShaderModule!="function"))try{const C=await jt(I);return c.aborted?void 0:C}catch(C){if(c.aborted||C instanceof GPUPipelineError)return;throw C}}).catch(()=>{}),[h,g,d]=await Promise.all([l,p,ir(e,c,i,o,l)]);c.throwIfAborted();const y=d.seeds.length/6;i({stage:"Initializing Gaussians",completed:0,total:1,splats:y}),c.throwIfAborted();const w=On(h,y,d.views,s,r),v=gt()?void 0:await Pt(h,async()=>mr(w,pr(d),c,await f)),{count:k,loss:z}=await Lr(w,d,c,i,s,!0,v?.pack,n);c.throwIfAborted(),w.destroyScratch(),d.views.length=0;const R=v&&await Pt(h,()=>(v.pack(k,s),v),v);c.throwIfAborted(),i({stage:"Preparing PLY",completed:s,total:s,splats:k,loss:z}),c.throwIfAborted();let B;const S=await fr(w,k,c,I=>{B=I});return c.throwIfAborted(),w.params.destroy(),w.bands.destroy(),dn(S,k,je,g)||!R?{value:S}:{value:S,handoff:()=>R.retain(S,B)}})}async function Pt(e,a,i){e.pushErrorScope("out-of-memory"),e.pushErrorScope("validation"),e.pushErrorScope("internal");let t,r=!1;try{t=await a()}catch(s){if(r=!0,!(s instanceof GPUPipelineError))throw i?.dispose(),s}finally{const[s,o,n]=await Promise.all([e.popErrorScope(),e.popErrorScope(),e.popErrorScope()]);(r||s||o||n)&&((t??i)?.dispose(),t=void 0)}return t}async function Cr(e,a){if(e.aborted)throw new DOMException("Training cancelled","AbortError");const i=un();if(!i)throw new Error("WebGPU is not supported by this browser.");const t=new AbortController,r=()=>t.abort();e.addEventListener("abort",r,{once:!0});let s,o=!1;try{performance.clearMeasures(zt);const n=performance.now(),l=ln(i,{signal:t.signal}).then(f=>{if(f.adapter)return f.adapter;if(f.reason==="timeout")throw new Error(`WebGPU adapter request timed out after ${f.timeoutMs/1e3} seconds. Close other GPU-intensive apps or tabs and retry.`);if(f.reason==="rejected"){const h=f.errorName?` (${f.errorName})`:"";throw new Error(`The browser rejected the WebGPU adapter request${h}. Check WebGPU access or try another browser.`)}throw new Error("The browser returned no WebGPU adapter. Try an up-to-date browser or another device with WebGPU support.")}),c=l.then(async f=>{t.signal.throwIfAborted();const h=Gn(f.limits),{features:g}=f,d=[];g?.has("timestamp-query")&&d.push("timestamp-query"),g?.has("subgroups")&&d.push("subgroups"),d.length&&(h.requiredFeatures=d);const y=await fn(f,h);return t.signal.aborted&&y.destroy(),t.signal.throwIfAborted(),s=y,s.onuncapturederror=w=>{w.preventDefault(),t.abort(new Error(`WebGPU training failed: ${w.error.message}`))},s.lost.then(w=>{t.signal.aborted||t.abort(new Error(`WebGPU device lost during training: ${w.message||w.reason}`))}),performance.measure(zt,{start:n}),s}),p=await ie(a(c,t.signal,l),t.signal);return t.signal.throwIfAborted(),p.handoff&&(p.handoff(),o=!0),p.value}finally{e.removeEventListener("abort",r),t.abort(),s&&(s.onuncapturederror=null,o||s.destroy())}}async function Mr(e,a,i,t){const r=cr(a.seeds,a.extent,i,a.stereoRadii,t);t&&(a.seeds=new Float32Array(0),a.stereoRadii=void 0);const s=await r;i.throwIfAborted();const o=e.device.queue;for(let n=0;n<s.byteLength;n+=At){const l=Math.min(At,s.byteLength-n);o.writeBuffer(e.params,n,s.buffer,s.byteOffset+n,l),n+l<s.byteLength&&o.submit([])}}async function Lr(e,a,i,t,r,s=!1,o,n=Ge(r)){i.throwIfAborted();const{device:l}=e;let c=a.seeds.length/6;const p=yr(e),[f,h,g,d]=await Promise.all([p,zr(e),or(e,a.views),n.densifyTo>n.densifyFrom&&r>=n.densifyFrom+_t?p.then(({history:P})=>Pr(e,P)):void 0,Mr(e,a,i,s)]);i.throwIfAborted();const y=Nn(e,a,r,s,n),w=[],v=Hn(y.maxBatchSteps,!!o),k=Wn(l),z=ge+(k?.bytes??0);let R=0,B=-1/0;function S(P,L){const A=Math.min(P+L,r);let m=!1;const x=l.createCommandEncoder({label:"Gaussian training batch"});let u,b=!1;const _=E=>{const U=k&&(!b||E)?{timestampWrites:{querySet:k.begin.timestampWrites.querySet,...b?{}:{beginningOfPassWriteIndex:0},...E?{endOfPassWriteIndex:1}:{}}}:void 0;return b=!0,x.beginComputePass(U)},O=!(()=>{for(let E=P+1;E<=A;E++){const U=n.densifyTo>0&&E>n.densifyFrom&&E<=n.densifyTo;if(!Tt(E,r,n)&&U&&(E-n.densifyFrom)%n.densifyEvery===0)return!0}return!1})()&&typeof c=="number";for(let E=P+1;E<=A;E++){const U=n.densifyTo>0&&E>n.densifyFrom&&E<=n.densifyTo,Q=!!(d&&U&&E%_t===0),J=Tt(E,r,n),j=!J&&U&&(E-n.densifyFrom)%n.densifyEvery===0,D=!J&&!j&&E>n.densifyTo&&E%100===0&&E<r-100;(j||typeof c!="number")&&u&&(u.end(),u=void 0);const H=y.beginStep(x,E-P-1,E,c,!0);if(j&&f.clearGrowth(x),u||(u=_(O||!j&&E===A)),h.clearBinsInPass(u,H.frame),f.prepareCoastInPass(u,E,r,H.frame),E===1&&g.dispatchInPass(u,c,H.frame),f.projectInPass(u,c,H.frame),h.dispatchInPass(u,c,H.width,H.height,H.frame,H.photo),Q&&d.dispatchInPass(u,c,H.width,H.height,H.frame,H.photo),f.updateInPass(u,c,E,r,!0,H.frame),J?f.resetInPass(u,c,H.frame):D&&g.dispatchInPass(u,c,H.frame),j){c=f.growInPass(u,c,H.frame),u.end(),u=void 0,x.copyBufferToBuffer(e.stats,ge-4,e.frame,Ee,4);const ee=_(E===A);g.dispatchInPass(ee,c),ee.end(),m=!0}else O||(u.end(),u=void 0)}u&&(u.end(),u=void 0);const G=w.pop()??e.createBuffer({label:"Training progress",size:z,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST});x.copyBufferToBuffer(e.stats,0,G,0,ge),k?.resolve(x,G),y.submit(x,A-P);const M=G.mapAsync(GPUMapMode.READ).catch(E=>({error:E}));return{end:A,steps:A-P,grew:m,readback:G,ready:M}}const I=performance.now();let C=I;try{let P=S(0,1),L;for(;;){const{end:A,readback:m}=P,x=await P.ready;if(x)throw i.throwIfAborted(),x.error;const u=performance.now(),b=A===r;let _;try{i.throwIfAborted();const T=m.getMappedRange(),O=new Uint32Array(T,0,ge/4);if(O[2])throw new Error("Training exceeded GPU raster capacity. Too many Gaussians overlap in a view.");if(!O[1])throw new Error("Training sampled no valid photo pixels.");const G=O[3];if(!G||G>e.capacity)throw new Error("Training returned an invalid Gaussian count.");if(L?.grew||(c=G),A===1||b||P.grew||u-R>=Rr){const U=O[0]/(4096*O[1]);if(t({stage:"Training",completed:A,total:r,loss:U,splats:G}),i.throwIfAborted(),b)return performance.clearMeasures(Et),performance.measure(Et,{start:I,end:u}),{count:G,loss:U};R=u}const M=L?.end??A,E=n.shDegree>=1&&M>=n.sh1Start;o&&!L?.grew&&M<r&&!pn()&&u-B>=Br&&(o(G,M,E),i.throwIfAborted(),B=u),_=v(P.steps,u-C,k?.elapsedMs(T)),C=u}finally{m.unmap(),b||w.push(m)}P=L??S(A,_),L=P.end<r?S(P.end,_):void 0}}finally{k?.destroy()}}export{Tt as shouldResetOpacity,jr as trainGaussians};
