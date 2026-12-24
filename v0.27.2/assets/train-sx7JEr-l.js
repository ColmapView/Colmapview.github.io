import{c9 as Zt,dS as Le,dT as Tt,dU as lt,Y as Te,u as ne,X as Pt,aA as $e,E as Je,dV as $t,aB as Jt,F as Kt,_ as dt,dW as Qt,bG as en,dX as tn,dY as nn,bo as rn,dZ as an,d_ as sn,bb as on,d$ as cn,e0 as pt,e1 as ln,e2 as un}from"./index-B2sI1CyG.js";import{t as Ye,a as fn,l as dn,p as pn,r as mn,b as gn}from"./trainingCamera-CkCCGJfF.js";import{stopTrainingPhotoPrewarmWorkers as hn,hasPrewarmedPhoto as vn,takePrewarmedPhoto as yn,clearTrainingPhotoPrewarm as bn}from"./photoPrewarm-Symw_cSb.js";import"./ply-streaming-BE4N6UKK.js";import"./three-vendor-3fkiMYMh.js";import"./react-vendor-Cgg2GOmP.js";import"./ui-vendor-DsdLHCIl.js";const Bt=40,je=16,wn=Bt-je,He=2,De=6,xn=Math.log(.1/.9),mt=16;function Sn(e,r,s){let t=Math.max(16,Math.ceil(s/(mt/4))),a=new Float32Array(t*6),i=new Int32Array(t),o=new Int32Array(t),n=0;function u(f){if(f<t)return;const d=t*2,v=new Float32Array(d*6);v.set(a),a=v;const h=new Int32Array(d);h.set(i),i=h;const g=new Int32Array(d);g.set(o),o=g,t=d}function c(f,d){let v=1/0,h=1/0,g=1/0,y=-1/0,b=-1/0,m=-1/0;for(let p=f;p<d;p++){const x=r[p],l=e[x],w=e[x+1],_=e[x+2];l<v&&(v=l),l>y&&(y=l),w<h&&(h=w),w>b&&(b=w),_<g&&(g=_),_>m&&(m=_)}const S=n++;u(S);const E=S*6;if(a[E]=v,a[E+1]=h,a[E+2]=g,a[E+3]=y,a[E+4]=b,a[E+5]=m,d-f<=mt)return i[S]=~f,o[S]=d,S;const P=y-v,I=b-h,k=m-g;if(P===0&&I===0&&k===0)return i[S]=~f,o[S]=f+4,S;const R=P>=I&&P>=k?0:I>=k?1:2,C=.5*(R===0?v+y:R===1?h+b:g+m);let T=f;for(let p=f;p<d;p++){const x=r[p];e[x+R]<C&&(r[p]=r[T],r[T++]=x)}(T===f||T===d)&&(T=f+d>>1);const O=c(f,T),z=c(T,d);return i[S]=O,o[S]=z,S}return c(0,s),{bounds:a,nodeA:i,nodeB:o}}function kn(e,r,s){const t=e.length/De;if(!t||!Number.isInteger(t))throw new Error("Expected non-empty XYZRGB seed records.");const a=t-(s?.length??0);if(a<0)throw new Error("More stereo radii than Gaussian seeds.");if(!(r>0&&Number.isFinite(r)))throw new Error("Invalid training scene extent.");for(let y=0;y<e.length;y++)if(!Number.isFinite(e[y]))throw new Error("Non-finite Gaussian seed.");const i=new Uint32Array(a);for(let y=0;y<a;y++)i[y]=y*De;const o=a>1?Sn(e,i,a):null,n=o?.bounds,u=o?.nodeA,c=o?.nodeB;let f=new Int32Array(64),d=new Float64Array(64);const v=new Float32Array(t*je),h=r*1e-6,g=r*16;for(let y=0;y<t;y++){const b=y<a?i[y]:y*De,m=e[b],S=e[b+1],E=e[b+2];let P;if(s&&y>=a){if(P=s[y-a],!(P>0&&Number.isFinite(P)))throw new Error("Invalid stereo seed radius.");P=Math.min(g,Math.max(h,P))}else{let R=1/0,C=1/0,T=1/0;if(o){let z=0;for(f[z]=0,d[z++]=0;z>0;){const p=d[--z],x=f[z];if(p>=T)continue;const l=u[x];if(l<0){const Q=~l,H=c[x];for(let ee=Q;ee<H;ee++){const ve=i[ee];if(ve===b)continue;const ye=e[ve]-m,N=e[ve+1]-S,W=e[ve+2]-E,Y=ye*ye+N*N+W*W;Y>=T||(Y<R?(T=C,C=R,R=Y):Y<C?(T=C,C=Y):T=Y)}continue}const w=l,_=c[x],B=w*6,L=Math.max(0,n[B]-m,m-n[B+3]),M=Math.max(0,n[B+1]-S,S-n[B+4]),G=Math.max(0,n[B+2]-E,E-n[B+5]),A=L*L+M*M+G*G,U=_*6,$=Math.max(0,n[U]-m,m-n[U+3]),K=Math.max(0,n[U+1]-S,S-n[U+4]),j=Math.max(0,n[U+2]-E,E-n[U+5]),D=$*$+K*K+j*j;if(z+2>f.length){const Q=f.length*2,H=new Int32Array(Q);H.set(f),f=H;const ee=new Float64Array(Q);ee.set(d),d=ee}A<=D?(D<T&&(f[z]=_,d[z++]=D),A<T&&(f[z]=w,d[z++]=A)):(A<T&&(f[z]=w,d[z++]=A),D<T&&(f[z]=_,d[z++]=D))}}const O=a>=4?Math.sqrt((R+C+T)/3):a===3?Math.sqrt((R+C)/2):a===2?Math.sqrt(R):r*.01;P=Math.min(g,Math.max(h,O))}const I=Math.log(P),k=b/De*je;v[k]=m,v[k+1]=S,v[k+2]=E,v[k+3]=xn,v[k+4]=v[k+5]=v[k+6]=I,v[k+8]=1,v[k+12]=e[b+3],v[k+13]=e[b+4],v[k+14]=e[b+5]}return v}const _n=100,Rt=1600,It=100,An=1200,zn=500,En=700,Ct=16,Mt=128,Ae=`
const DENSIFY_FROM = ${_n}u;
const DENSIFY_TO = ${Rt}u;
const DENSIFY_EVERY = ${It}u;
const RESET_EVERY = ${An}u;
const STRUCTURE_EVERY = ${zn}u;
const BLEND_PRUNE_FROM = ${En}u;
const PROJECTION_GROUP = ${Mt}u;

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
const GRADIENT_WORDS = ${Ct}u;
struct Gradient { values: array<atomic<i32>, GRADIENT_WORDS> }

fn shortRamp(step: u32, steps: u32) -> f32 {
  let t = max(0.0, (f32(step) / f32(steps) - 0.73) / 0.27);
  return 0.5 - 0.5 * cos(3.14159265359 * t);
}
`,_e=je*4,Pe=wn*4,Be=Bt*4,he=16,Tn=12,pe=144,Ee=92,Pn=Ct*4,rt=185e4,Bn=8,Rn=50;function Oe(e,r,s,t,a,i){const o=e.createPipelineLayout({label:r,bindGroupLayouts:[e.createBindGroupLayout({label:r,entries:a.map(({binding:n,type:u,dynamic:c})=>({binding:n,visibility:GPUShaderStage.COMPUTE,buffer:{type:u,hasDynamicOffset:!!c}}))})]});return e.createComputePipelineAsync({label:r,layout:o,compute:{module:s,entryPoint:t,...i?{constants:i}:{}}})}function Ve(e,r,s,t){const a=r.getBindGroupLayout(0),i=new WeakMap,o=new WeakMap,n=s.findIndex(f=>f.binding===0),u=s.findIndex(f=>f.dynamic&&f.binding!==0);function c(f,d){return e.createBindGroup({label:t,layout:a,entries:s.map(v=>{const h=v.binding===0?f:d&&v===s[u]?d:v.buffer,g=v.size!==void 0?{buffer:h,offset:0,size:v.size}:{buffer:h};return{binding:v.binding,resource:g}})})}return{get(f,d){if(u<0||!d){const g=n>=0?f:s[0].buffer;let y=i.get(g);return y||(y=c(f),i.set(g,y)),y}let v=o.get(f);v||(v=new WeakMap,o.set(f,v));let h=v.get(d);return h||(h=c(f,d),v.set(d,h)),h}}}function Ge(e,r){typeof r=="number"?e.dispatchWorkgroups(Math.ceil(r/Mt)):e.dispatchWorkgroupsIndirect(r,he)}function Gt(){return Math.min(rt*Be,4*Zt().cacheBytes)}function In(e){const r=Gt();return{requiredLimits:{maxBufferSize:Math.min(e.maxBufferSize,Math.max(Ye(),r)),maxStorageBufferBindingSize:Math.min(e.maxStorageBufferBindingSize,r)}}}function Cn(e,r,s,t=Rt,a){if(!Number.isInteger(r)||r<1||!s.length)throw new Error("Training requires a sparse point cloud and registered photos.");let i=0,o=0,n=0;for(const{width:E,height:P,rgba:I}of s){if(Math.ceil(E/2)*Math.ceil(P/2)>=511.5*2048)throw new Error("Training photos exceed the gradient range. Downsample them without cropping.");i=Math.max(i,Math.ceil(E/16)*Math.ceil(P/16)),o=Math.max(o,I.byteLength),n+=E*P}const u=Math.min(e.limits.maxStorageBufferBindingSize,e.limits.maxBufferSize);if(o/4*36>u||i*64*32>u)throw new Error("Training photos exceed this GPU’s raster buffer limit. Downsample them without cropping.");const c=Tt(a?{...a,steps:t}:{steps:t}),f=Le(t,c),d=t<f.densifyFrom+f.densifyEvery?r:r+2*n,v=c.maxGaussians>0?Math.min(rt,c.maxGaussians):rt,h=Math.min(Gt(),u),g=Math.min(d,v,Math.floor(h/Be));if(r>g)throw new Error(`This GPU can train at most ${g} Gaussians. Reduce the initial point cloud.`);const y=[];function b(E){const P=e.createBuffer(E);return y.push(P),P}const m=GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST,S=(E,P)=>b({label:E,size:P,usage:m});return{device:e,capacity:g,maxTiles:i,createBuffer:b,destroyScratch(){for(const E of y)E.destroy();y.length=0},frame:b({label:"Training frame",size:pe,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST}),params:e.createBuffer({label:"Training Gaussians",size:g*_e,usage:m}),bands:e.createBuffer({label:"Training SH2",size:g*Pe,usage:m}),projected:S("Projected Gaussians",g*48),gradients:S("Screen gradients",g*Pn),target:S("Training target",o),stats:b({label:"Training statistics and live dispatch",size:he+Tn,usage:m|GPUBufferUsage.INDIRECT})}}function Mn(e){const r=Uint32Array.from({length:e},(t,a)=>a);let s=42;return t=>{const a=(t-1)%e;if(a===0)for(let i=e-1;i>0;i--){s=Math.imul(s,1664525)+1013904223>>>0;const o=Math.floor(s*(i+1)/4294967296),n=r[i];r[i]=r[o],r[o]=n}return r[a]}}function Fe(e,r){return Math.ceil(e/r)*r}function Gn({device:e,target:r,createBuffer:s},t,a){const i=Ye(),o=Math.min(e.limits.maxStorageBufferBindingSize,e.limits.maxBufferSize),n=Math.max(256,e.limits.minStorageBufferOffsetAlignment);let u=a>t.length?t.length:0,c=0;for(let m=0;m<u;m++)c+=Fe(t[m].rgba.byteLength,n);const f=!u||c>i,d=Fe(r.size,n),v=f?Math.min(a,Bn,Math.max(1,Math.floor(i/d))):Math.min(a,Rn),h=f?v:0;for(;u&&c+h*d>i;)c-=Fe(t[--u].rgba.byteLength,n);const g=u+h,y=new Array(g),b=new Uint32Array(g);if(g===1)y[0]=r;else{let m=0;for(;m<g;){let S=m,E=0;for(;S<g;){const R=S<u?t[S].rgba.byteLength:r.size,C=Fe(E,n);if(C+Math.max(R,r.size)>o)break;b[S++]=C,E=C+R}const P=S-1<u?t[S-1].rgba.byteLength:r.size,I=b[S-1]+Math.max(P,r.size),k=s({label:"Training photos",size:I,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST});y.fill(k,m,S),m=S}}return{cached:u,maxBatchSteps:v,pages:y,offsets:b}}function Ln(e,{views:r,extent:s},t,a=!1,i=Le(t)){const{device:o,target:n}=e,u=Mn(r.length),{cached:c,maxBatchSteps:f,pages:d,offsets:v}=Gn(e,r,t),h=Math.max(256,o.limits.minUniformBufferOffsetAlignment),g=a?new Uint8Array(0):void 0,y=new ArrayBuffer(h*f),b=new Float32Array(y),m=new Uint32Array(y),S=GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST,E=e.createBuffer({label:"Frame batch",size:y.byteLength,usage:S});let P=-1,I={buffer:n,offset:0};function k(C,T,O,z,p=!1){const x=u(O),l=r[x],{width:w,height:_,camera:B,rgba:L}=l,M=x<c;if(x!==P||!p||!M){const K=M?x:c+T,j=d[K],D=v[K];(!M||x!==P&&O<=r.length)&&(o.queue.writeBuffer(j,D,L.buffer,L.byteOffset,L.byteLength),g&&M&&(l.rgba=g)),!p&&j!==n&&(!M||x!==P)&&C.copyBufferToBuffer(j,D,n,0,w*_*4),I={buffer:j,offset:D},P=x}const G=T*h,A=G/4;b.set(B,A),m[A+16]=w,m[A+17]=_,m[A+18]=e.capacity,m[A+19]=O,m[A+20]=t,m[A+21]=Math.floor((O-1)/r.length)+x&3,b[A+22]=s,m[A+24]=i.densifyFrom,m[A+25]=i.densifyTo,m[A+26]=i.resetEvery,m[A+27]=i.structureEvery,m[A+28]=i.blendPruneFrom,m[A+29]=i.sh1Start,m[A+30]=i.sh2Start,m[A+31]=i.shDegree,b[A+32]=i.effectiveLrScale,b[A+33]=i.densifyGradThreshold,b[A+34]=i.ssimWeight,b[A+35]=0;const U=typeof z=="number";if(U?(m[A+23]=z,p||C.copyBufferToBuffer(E,G,e.frame,0,pe)):(C.copyBufferToBuffer(E,G,e.frame,0,Ee),C.copyBufferToBuffer(E,G+Ee+4,e.frame,Ee+4,pe-Ee-4)),!p)return C.clearBuffer(e.stats,0,8),l;const $=U?{buffer:E,offset:G}:{buffer:e.frame,offset:0};return{...l,frame:$,photo:I}}function R(C,T){o.queue.writeBuffer(E,0,y,0,T*h),o.queue.submit([C.finish()])}return{beginStep:k,submit:R,maxBatchSteps:f}}const On=24,Un=120,Dn=200;function Fn(e,r=!1){const s=r?On:Un;let t=1,a=0,i=0;return(o,n,u)=>{const c=n+i,f=u!==void 0&&u>0&&u<=c+1,d=f?u/o:Math.max(1,c)/(o+a);a=o,i=n;const v=Math.round((f?s:Dn)/d),h=Math.max(1,Math.floor(t/2));return t=Math.min(e,t*(f?4:2),Math.max(h,v)),t}}function Nn(e){if(!e.features.has("timestamp-query"))return;const r=2*BigUint64Array.BYTES_PER_ELEMENT,s=e.createQuerySet({type:"timestamp",count:2}),t=e.createBuffer({label:"Training timestamps",size:r,usage:GPUBufferUsage.QUERY_RESOLVE|GPUBufferUsage.COPY_SRC});return{bytes:r,begin:{timestampWrites:{querySet:s,beginningOfPassWriteIndex:0}},end:{timestampWrites:{querySet:s,endOfPassWriteIndex:1}},resolve(a,i){a.resolveQuerySet(s,0,2,t,0),a.copyBufferToBuffer(t,0,i,he,r)},elapsedMs(a){const i=new BigUint64Array(a,he,2);if(i[0]!==0n)return Number(i[1]-i[0])/1e6},destroy(){t.destroy(),s.destroy()}}}const qn=`// Rows of the world-to-camera rotation; the three w lanes hold the world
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
`,jn=16e4;async function Hn(e,r,s){s.throwIfAborted();const t=r?.hasPoints()?r:null,a=t?.pointCount??e.points3D?.size??0;if(!a)throw new Error("Training needs sparse 3D points. Load points3D.bin or points3D.txt with the registered photos.");const i=Math.min(jn,a),o=new Float32Array(6*i);if(t){const n=t.getPositions(),u=t.getColors();if(!n||!u)throw new Error("The sparse point buffers are unavailable. Reload the reconstruction.");for(let c=0;c<i;c++){const f=Te(c,a,i)*3,d=c*6;o[d]=n[f],o[d+1]=n[f+1],o[d+2]=n[f+2],o[d+3]=u[f],o[d+4]=u[f+1],o[d+5]=u[f+2]}}else{let n=0,u=0,c=0;for(const f of e.points3D.values()){if(n===c){const d=u*6;if(o.set(f.xyz,d),o[d+3]=f.rgb[0]/255,o[d+4]=f.rgb[1]/255,o[d+5]=f.rgb[2]/255,++u===i)break;c=Te(u,a,i)}++n%32768===0&&(await lt(),s.throwIfAborted())}}for(let n=0;n<o.length;n+=6)for(let u=0;u<3;u++){const c=o[n+u+3];if(!Number.isFinite(o[n+u])||!(c>=0&&c<=1))throw new Error("Invalid sparse point coordinates or color. Check the loaded point cloud.")}return o}function ut(e){return[-(e[0]*e[3]+e[4]*e[7]+e[8]*e[11]),-(e[1]*e[3]+e[5]*e[7]+e[9]*e[11]),-(e[2]*e[3]+e[6]*e[7]+e[10]*e[11])]}function Lt(e,r){if(r.length>1){const c=r.map(({camera:g,center:y})=>y??ut(g));let f=0,d=0,v=0;for(const[g,y,b]of c)f+=g,d+=y,v+=b;f/=r.length,d/=r.length,v/=r.length;let h=0;for(const[g,y,b]of c)h=Math.max(h,Math.hypot(g-f,y-d,b-v));if(h>1e-6*Math.hypot(f,d,v))return 1.1*h}const s=e.length/6,t=new Float32Array(Math.min(4096,s)),a=Math.floor(t.length*.05);let i=0;for(let c=0;c<3;c++){for(let d=0;d<t.length;d++)t[d]=e[6*Te(d,s,t.length)+c];t.sort();const f=t[t.length-1-a]-t[a];i+=f*f}if(i>0)return .5*Math.sqrt(i);const[o,n,u]=e;for(const{camera:c}of r){const f=Math.hypot(c[0]*o+c[1]*n+c[2]*u+c[3],c[4]*o+c[5]*n+c[6]*u+c[7],c[8]*o+c[9]*n+c[10]*u+c[11]);if(f>0)return f}}function Wn(e,r){const s=Lt(e,r);if(s!==void 0)return s;throw new Error("The points and cameras coincide. Load a reconstruction with nonzero scene extent.")}const gt=28,Ne=256e3,ce=3,at=20,X=["anchor","partner","witness"],ke=X.length*at+8,ht="colmap-gaussian-stereo",Yn=`
@group(0) @binding(0) var lumaSrc: texture_2d<f32>;
@vertex fn convertLumaVS(@builtin(vertex_index) idx: u32) -> @builtin(position) vec4f {
  let x = f32((idx << 1u) & 2u);
  let y = f32(idx & 2u);
  return vec4f(x * 2.0 - 1.0, 1.0 - y * 2.0, 0.0, 1.0);
}
@fragment fn convertLumaFS(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let c = textureLoad(lumaSrc, vec2i(pos.xy), 0).rgb;
  return vec4f(dot(c, vec3f(0.299, 0.587, 0.114)), 0.0, 0.0, 1.0);
}`;function Vn(e,r,s){const t=new Map,a=new Uint32Array(e.length*X.length);let i=0,o=0;for(let d=e.length-1;d>=0;d--)for(let v=0;v<X.length;v++){const{view:h}=e[d][X[v]];i=Math.max(i,h.width),o=Math.max(o,h.height);const g=d*X.length+v;a[g]=t.get(h)??a.length,t.set(h,g)}const n=i*o*4,u=Math.min(s,Math.floor(r/n));if(u<X.length)throw new Error("Stereo photos exceed the GPU cache budget. Downsample them without cropping.");const c=[],f=[];for(let d=0;d<a.length;d+=X.length){const v=d+X.length;for(let h=d;h<v;h++){let g=c.indexOf(h);const y=g<0;if(y){const b=Math.max(...c);g=c.length<u&&b<a.length?c.length:c.indexOf(b)}c[g]=-1,f.push({layer:g,upload:y})}for(let h=d;h<v;h++)c[f[h].layer]=a[h]}return{width:i,height:o,layerBytes:n,layers:c.length,uniquePhotos:t.size,uses:f}}function it(e,r,s){const t=e.camera,a=r.camera,i=e.center[0]-r.center[0],o=e.center[1]-r.center[1],n=e.center[2]-r.center[2];return(i*i+o*o+n*n)/(s*s)+(t[8]-a[8])**2+(t[9]-a[9])**2+(t[10]-a[10])**2}function vt(e,r,s,t){let a,i=1/0,o=!1;const n=r.camera;for(const u of e){const c=u.camera,f=n[8]*c[8]+n[9]*c[9]+n[10]*c[10];if(f<.86||it(r,u,s)<1e-8||t&&it(t,u,s)<1e-8)continue;const d=(u.center[0]-r.center[0])/s,v=(u.center[1]-r.center[1])/s,h=(u.center[2]-r.center[2])/s,g=Math.max(Math.abs(n[0]*d+n[1]*v+n[2]*h),Math.abs(n[4]*d+n[5]*v+n[6]*h)),y=g>.01&&g>Math.abs(n[8]*d+n[9]*v+n[10]*h),b=Math.abs(g-.06)+2*(1-f);(y===o?b<i:y)&&(a=u,i=b,o=y)}return a&&{pose:a,transverse:o}}function Ot(e,r){const s=[];if(e.length<X.length)return s;for(const o of e){const n=vt(e,o,r);if(!n)continue;const u=vt(e,o,r,n.pose);if(!u)continue;const c=n.transverse&&u.transverse?20*r:0;s.push({anchor:o,partner:n.pose,witness:u.pose,maxDepth:c})}if(s.length<=gt)return s;const t=[],a=new Float64Array(s.length).fill(1/0);let i=0;for(;t.length<gt;){const o=s[i];t.push(o);let n=0;for(let u=0;u<s.length;u++)a[u]=Math.min(a[u],it(o.anchor,s[u].anchor,r)),a[u]>n&&(n=a[u],i=u);if(n<1e-8)break}return t}function Xn({poses:e,seeds:r,extent:s}){let t=0,a=0,i=0;for(const{center:c}of e)t+=c[0],a+=c[1],i+=c[2];t/=e.length,a/=e.length,i/=e.length;const o=new Float32Array(Math.min(4096,r.length/6));for(let c=0;c<o.length;c++){const f=6*Te(c,r.length/6,o.length);o[c]=Math.hypot(r[f]-t,r[f+1]-a,r[f+2]-i)}o.sort();const n=o[o.length>>1],u=o[Math.floor(.99*o.length)];return[t,a,i,Math.max(4*s,Math.min(1.25*u,Math.max(10*s,2*n)))]}function yt(e,r){let s=0,t=0,a=r?0:e;return()=>s++!==a?!1:(a=++t<r?Te(t,e,r):e,!0)}async function Zn(e,r,s,t,a){let i=0,o=0;for(let m=0;m<s.length;m++)s[m]>0?i++:s[m]<0&&o++;const n=Math.min(o,Ne/2,Math.max(Ne/4,Ne-i)),u=Math.min(i,Ne-n);if(!u&&!n)return{seeds:e};const c=yt(i,u),f=yt(o,n),d=new Float32Array(e.length+6*(u+n));d.set(e);const v=new Float32Array(u+n),h=n?Math.min(6,Math.max(2.25,1.5*Math.sqrt(o/n))):0;let g=0,y=e.length,b=0;for(let m=0;m<r.length;m++){m&&m%8===0&&(await lt(),a.throwIfAborted());const{anchor:{view:S,center:E},columns:P,rows:I}=r[m],{camera:k,width:R,rgba:C}=S,T=Math.sqrt(k[12]*k[13]);for(let O=ce;O<=I*ce;O+=ce){const z=(O+.5-k[15])/k[13];for(let p=ce;p<=P*ce;p+=ce){const x=s[g++];if(!x||!(x>0?c():f()))continue;const l=(p+.5-k[14])/k[12],w=Math.abs(x),_=(O*R+p)*4;for(let B=0;B<3;B++)d[y+B]=E[B]+w*(k[B]*l+k[4+B]*z+k[8+B]),d[y+3+B]=C[_+B]/255;v[b++]=Math.max(t*1e-6,(x>0?1.5:h)*w/T),y+=6}}}return{seeds:d,stereoRadii:v}}function Ut(e){return e.width>ce*2&&e.height>ce*2}function $n(e,r){if(e.length<=X.length||!r.length)return;const s=[];for(let o=0;o<e.length;o++){const n=fn(e[o]);if(!n)return;s.push({index:o,camera:n,center:ut(n)})}const t=Lt(r,s);if(t===void 0)return;const a=Ot(s,t);if(!a.length||a.length===e.length)return;const i=new Set;for(const o of a)for(const n of X)i.add(o[n].index);if(i.size!==e.length)return{indices:[...i].sort((o,n)=>o-n),extent:t,run(o,n,u){return Dt(o,{seeds:r,extent:t,poses:s,selected:a},n,u)}}}async function Jn(e,r,s){s.throwIfAborted();const{views:t,seeds:a,extent:i}=r,o=[];if(t.length>=X.length&&a.length)for(let u=0;u<t.length;u++){if(!Ut(t[u]))continue;const{camera:c}=t[u];o.push({index:u,camera:c,center:ut(c)})}const n=Ot(o,i);return Dt(e,{seeds:a,extent:i,poses:o,selected:n},u=>t[u],s)}async function Dt(e,r,s,t){t.throwIfAborted(),performance.clearMeasures(ht);const{seeds:a,selected:i}=r;if(!i.length)return{seeds:a};const o=performance.now(),n=({index:k,center:R})=>({view:s(k),center:R}),u=i.map(({anchor:k,partner:R,witness:C,maxDepth:T})=>{const O=n(k),z=Math.floor((O.view.width-ce-1)/ce),p=Math.floor((O.view.height-ce-1)/ce);return{anchor:O,partner:n(R),witness:n(C),columns:z,rows:p,maxDepth:T}}),c=Ye(),f=Vn(u,c,e.limits.maxTextureArrayLayers);let d=0,v=0;for(const{columns:k,rows:R}of u)d=Math.max(d,k*R),v+=k*R;const{STORAGE:h,COPY_DST:g,COPY_SRC:y,MAP_READ:b,UNIFORM:m}=GPUBufferUsage,S=e.createBuffer({label:"Stereo readback",size:v*4,usage:b|g}),E=[];function P(){for(const k of E)k.destroy();E.length=0}function I(k,R,C){const T=e.createBuffer({label:k,size:R,usage:C});return E.push(T),T}try{const k=e.createTexture({label:"Stereo photos",format:"rgba8unorm",usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST,size:[f.width,f.height,f.layers]});E.push(k);const R=e.createTexture({label:"Stereo luma",format:"r16float",usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.RENDER_ATTACHMENT,size:[f.width,f.height,f.layers]});E.push(R);const C=ke*4,T=e.limits.minUniformBufferOffsetAlignment||256,O=Math.ceil(C/T)*T,z=I("Stereo cameras",u.length*O,m|g),p=I("Stereo sparse points",a.byteLength,h|g),x=I("Sparse coverage",d*4,h|g),l=I("Stereo depth and disparity",d*8,h|g),w=I("Stereo depth samples",v*4,h|y),_=I("Stereo forward candidates",d*20,h),B=I("Stereo candidate count",4,h|g),L=I("Stereo backward indirect",12,h|GPUBufferUsage.INDIRECT),M=[{buffer:z,size:C},k.createView({dimension:"2d-array"}),e.createSampler({magFilter:"linear",minFilter:"linear"}),{buffer:p},{buffer:x},{buffer:l},{buffer:w},R.createView({dimension:"2d-array"}),{buffer:_},{buffer:B},{buffer:L},{buffer:B},{buffer:_}],G=e.createShaderModule({label:"Calibrated stereo",code:`const STRIDE = ${ce}u;
${qn}`}),A=e.createShaderModule({label:"Stereo luma convert",code:Yn}),U=e.createBindGroupLayout({entries:[{binding:0,visibility:GPUShaderStage.FRAGMENT,texture:{viewDimension:"2d"}}]}),$=e.createRenderPipelineAsync({label:"convertLuma",layout:e.createPipelineLayout({bindGroupLayouts:[U]}),vertex:{module:A,entryPoint:"convertLumaVS"},fragment:{module:A,entryPoint:"convertLumaFS",targets:[{format:"r16float"}]},primitive:{topology:"triangle-list"}}),K=Array.from({length:f.layers},(Z,se)=>e.createBindGroup({layout:U,entries:[{binding:0,resource:k.createView({dimension:"2d",baseArrayLayer:se,arrayLayerCount:1})}]})),j=Array.from({length:f.layers},(Z,se)=>R.createView({dimension:"2d",baseArrayLayer:se,arrayLayerCount:1}));async function D(Z,...se){const fe=GPUShaderStage.COMPUTE,me=se.includes(0),ze=e.createBindGroupLayout({entries:se.map(F=>F===0?{binding:F,visibility:fe,buffer:{type:"uniform",hasDynamicOffset:!0}}:F===1||F===7?{binding:F,visibility:fe,texture:{viewDimension:"2d-array"}}:F===2?{binding:F,visibility:fe,sampler:{type:"filtering"}}:{binding:F,visibility:fe,buffer:{type:F===3||F===11||F===12?"read-only-storage":"storage"}})}),oe=await e.createComputePipelineAsync({label:Z,layout:e.createPipelineLayout({bindGroupLayouts:[ze]}),compute:{module:G,entryPoint:Z}});t.throwIfAborted();const ae=e.createBindGroup({layout:ze,entries:se.map(F=>({binding:F,resource:M[F]}))});return{dispatch(F,ie,q,le=1){F.setPipeline(oe),me?F.setBindGroup(0,ae,[ie]):F.setBindGroup(0,ae),F.dispatchWorkgroups(q,le)},dispatchIndirect(F,ie,q){F.setPipeline(oe),me?F.setBindGroup(0,ae,[ie]):F.setBindGroup(0,ae),F.dispatchWorkgroupsIndirect(q,0)}}}const[Q,H,ee,ve,ye,N]=await ne(Promise.all([$,D("projectSparse",0,3,4),D("matchForward",0,1,2,5,7,8,9),D("prepareBackward",10,11),D("matchBackward",0,2,5,7,11,12),D("selectDepth",0,1,2,4,5,6)]),t);t.throwIfAborted();const W=new ArrayBuffer(u.length*O),Y=Xn(r),J=e.queue;J.writeBuffer(p,0,a.buffer,a.byteOffset,a.byteLength);let Ue=0;for(let Z=0;Z<u.length;Z++){const se=u[Z],{columns:fe,rows:me,maxDepth:ze}=se,oe=Z*O,ae=new Float32Array(W,oe,ke),F=new Uint32Array(W,oe,ke);ae.set(Y,X.length*at);for(let ie=0;ie<X.length;ie++){const{layer:q}=f.uses[Z*X.length+ie],{center:le,view:{width:we,height:ge,camera:ue}}=se[X[ie]],xe=ie*at;ae.set(ue,xe);for(let Se=0;Se<3;Se++)ae[xe+4*Se+3]=le[Se];ae[xe+16]=we,ae[xe+17]=ge,F[xe+18]=q}F[ke-4]=fe,F[ke-3]=me,F[ke-2]=Ue,ae[ke-1]=ze,Ue+=fe*me}J.writeBuffer(z,0,W);const Xe=Math.min(c,4*X.length*f.layerBytes);let te=0,be=0,Re=0,re=0,V,de;const Ie=new Set,Ce=[],Ze=(Z=!1)=>{V&&(Z&&V.copyBufferToBuffer(w,0,S,0,w.size),J.submit([V.finish()]),V=void 0,Ie.clear())};for(let Z=0;Z<u.length;Z++){t.throwIfAborted();const se=u[Z],{columns:fe,rows:me,maxDepth:ze}=se,oe=Z*O;let ae=!1;for(let q=0;q<X.length;q++){const{layer:le,upload:we}=f.uses[Z*X.length+q];if(we&&Ie.has(le)){ae=!0;break}}ae&&Ze();for(let q=0;q<X.length;q++){const{layer:le,upload:we}=f.uses[Z*X.length+q],{view:{width:ge,height:ue,rgba:xe}}=se[X[q]];if(Ie.add(le),!we)continue;const Se=ge*ue*4;if(te+Se>Xe){Ze(),de&&(await ne(de,t),t.throwIfAborted());const ft=J.onSubmittedWorkDone();ft.catch(()=>{}),de=ft,te=0,re++}J.writeTexture({texture:k,origin:[0,0,le]},xe.buffer,{offset:xe.byteOffset,bytesPerRow:ge*4},[ge,ue]),Ce.push({layer:le,width:ge,height:ue}),te+=Se,be+=Se,Re++}if(V??=e.createCommandEncoder({label:"Stereo batch"}),Ce.length){for(let q=0;q<Ce.length;q++){const{layer:le,width:we,height:ge}=Ce[q],ue=V.beginRenderPass({label:"Convert stereo luma",colorAttachments:[{view:j[le],loadOp:"clear",clearValue:{r:0,g:0,b:0,a:0},storeOp:"store"}]});ue.setPipeline(Q),ue.setBindGroup(0,K[le]),ue.setViewport(0,0,we,ge,0,1),ue.setScissorRect(0,0,we,ge),ue.draw(3),ue.end()}Ce.length=0}V.clearBuffer(x,0,fe*me*4);const F=Math.ceil(fe/8),ie=Math.ceil(me/8);if(ze===0){V.clearBuffer(l,0,fe*me*8);const q=V.beginComputePass();H.dispatch(q,oe,Math.ceil(a.length/768)),N.dispatch(q,oe,F,ie),q.end()}else{V.clearBuffer(B,0,4);const q=V.beginComputePass();H.dispatch(q,oe,Math.ceil(a.length/768)),ee.dispatch(q,oe,F,ie),ve.dispatch(q,oe,1),ye.dispatchIndirect(q,oe,L),N.dispatch(q,oe,F,ie),q.end()}}Ze(!0),await ne(S.mapAsync(GPUMapMode.READ),t),t.throwIfAborted(),P();const Xt=await Zn(a,u,new Float32Array(S.getMappedRange()),r.extent,t);return t.throwIfAborted(),performance.measure(ht,{start:o,detail:{triplets:u.length,uniquePhotos:f.uniquePhotos,uploads:Re,uploadedBytes:be,fences:re,layers:f.layers,textureBytes:f.layers*f.layerBytes}}),Xt}finally{S.destroy(),P()}}const qe=512,bt="colmap-gaussian-photos",st="Load the registered photos with the reconstruction or provide an image mapping.";async function Kn(e,r,s){async function t(o){let n=0,u=0;for(const c of e.images.values())r.isImageKnownMissing(c.name)||o(c,u++),++n%8192===0&&(await lt(),s.throwIfAborted());return u}const a=[],i=await t((o,n)=>{n<qe&&a.push(o)});if(!i)throw new Error(st);if(i>qe){let o=0,n=0;await t((u,c)=>{c===n&&(a[o++]=u,o<qe&&(n=Te(o,i,qe)))})}return a}function Qn(e,r,s){const{promise:t,resolve:a,reject:i}=Promise.withResolvers();return e.onmessage=({data:o})=>{"error"in o?i(new Error(o.error)):a(o)},e.onmessageerror=()=>i(new Error("Unable to receive the decoded photo.")),e.onerror=o=>i(new Error(o.message||"Unable to start the photo decoder worker.")),e.postMessage(r),ne(t,s)}function er(e,r){const s=r.slice();let t=0;for(let a=0;a<e;a++)a===r[t]?t++:s.push(a);return s}async function tr(e,r,s,t=Pt.maxImageSize,a){const i=$e.getState(),{wasmReconstruction:o,loadedFiles:n,sceneVfs:u,mediaLayer:c}=i,f={sceneGeneration:i.sceneGeneration,sourceType:i.sourceType,imageUrlBase:i.imageUrlBase,maskUrlBase:i.maskUrlBase,imageNameToUrl:i.imageNameToUrl,loadedFiles:i.loadedFiles,sceneVfs:i.sceneVfs,mediaLayer:i.mediaLayer},d=$t(),v=new AbortController,h=Je([r,v.signal]);function g(){const m=$e.getState(),S={sceneGeneration:m.sceneGeneration,sourceType:m.sourceType,imageUrlBase:m.imageUrlBase,maskUrlBase:m.maskUrlBase,imageNameToUrl:m.imageNameToUrl,loadedFiles:m.loadedFiles,sceneVfs:m.sceneVfs,mediaLayer:m.mediaLayer};(m.reconstruction!==e||m.wasmReconstruction!==o||m.mediaLayer!==f.mediaLayer||!Qt(f,S)||en(o)&&o.reconstruction!==e)&&v.abort(new DOMException("Training cancelled or reconstruction changed.","AbortError"))}function y(){g(),h.throwIfAborted()}const b=$e.subscribe(g);try{let m=function(){G?.abort(),U=void 0},S=function(){ee?.resolve(),ee=void 0},E=function(){const N=x&&Q<k.length,W=D;for(;D<Q;){const Y=N?D:x?.[D]??D;if(!l[Y])break;D++,!N&&(L(D),y(),D===p?.indices.length&&!G.signal.aborted&&(A=$()))}if(D===Q&&Q<k.length)throw H;(D!==W||N)&&S()};if(y(),hn(),!e.images.size)throw new Error("Training needs registered camera poses. Load a COLMAP reconstruction.");if(!d.hasImages())throw new Error(st);d.hasMasks?.()&&Jt.getState().addNotification("warning","Active photo masks detected, but 3DGS training does not mask the loss yet. Masked regions will be trained as part of the scene."),s({stage:"Reading sparse points",completed:0,total:1});const P=await Hn(e,o,h);performance.clearMeasures(bt);const I=performance.now(),k=await Kn(e,d,h),R=Math.floor(Ye()/(4*k.length)),T=(n?.cameraImport??n?.nativeMedia)?.source.kind??d.getSourceType(),z=!n?.videoFrames&&(T==="local"||T===null&&!!u)?await ne(dn(k,e.cameras,R,t),h):Math.min(4,k.length);y();const p=a&&z>1?$n(k,P):void 0,x=p&&er(k.length,p.indices),l=new Array(k.length),w=[],_=new Map,B=k.length===e.images.size?"Preparing photos":`Preparing ${k.length} of ${e.images.size} photos`,L=N=>s({stage:B,completed:N,total:k.length,splats:P.length/6});async function M(N,W){y();const{name:Y,cameraId:J,qvec:Ue,tvec:Xe}=k[N],te=e.cameras.get(J);if(!te)throw new Error(`Registered photo “${Y}” refers to missing camera ${J}. Check the reconstruction.`);if(te.width>0&&te.height>0&&vn(c,Y))try{const re=`${J}:${te.width}x${te.height}`;let V=_.get(re);V||(V=pn(te,{width:te.width,height:te.height},R,t),_.set(re,V));const de=yn(c,Y,V.width,V.height,te.width,te.height);if(de){const Ie=new Uint8ClampedArray(de.buffer,de.byteOffset,de.byteLength);return{width:V.width,height:V.height,camera:gn(k[N],V),rgba:mn(V,Ie)}}}catch{}const be=Je([h,Kt(9e4)]);let Re;try{const re=await ne(d.getOriginalImage(Y,{priority:"metric",signal:be,maxBytes:dt,onError:de=>{Re=de.message}}),be);if(y(),be.throwIfAborted(),!re)throw new Error(Re??st);if(re.size>dt)throw new Error("Photo exceeds 64 MiB. Downsample it without cropping.");const V=w[W]??=new Worker(new URL("/v0.27.2/assets/trainingPhoto.worker-49FQy6Wz.js",import.meta.url),{type:"module",name:"training-photos"});return await Qn(V,{file:re,camera:te,qvec:Ue,tvec:Xe,maxPixels:R,maxImageSize:t},be)}catch(re){y();const V=be.aborted?"Reading the photo timed out. Check the photo source.":re instanceof Error?re.message:String(re);throw new Error(`Cannot prepare registered photo “${Y}”. ${V}`,{cause:re})}}const G=p&&new AbortController;let A,U;async function $(){const N=Je([h,G.signal]);try{const W=await ne(a,N);N.throwIfAborted();const Y=await p.run(W,J=>l[J],N);N.aborted||(U=Y)}catch(W){N.aborted||v.abort(W)}}const K=z===1?1:2*z;let j=0,D=0,Q=k.length,H,ee;async function ve(N){for(;j<k.length;){const W=x?.[j]??j;if(W>=Q)return;if((Q<k.length?W:j)>=D+K){await(ee??=Promise.withResolvers()).promise,y();continue}j++;try{const J=await M(W,N);l[W]=J,p&&!Ut(J)&&m()}catch(J){y(),W<Q&&(p&&Q===k.length&&(j=Math.max(j,p.indices.length),D=0),Q=W,H=J),m(),w[N]?.terminate(),w[N]=void 0}y(),E()}}L(0);try{await Promise.all(Array.from({length:z},(Y,J)=>ve(J))),y();let N=0,W=0;for(const Y of l)Y.width*Y.height>N*W&&(N=Y.width,W=Y.height);performance.measure(bt,{start:I,detail:{workers:w.length,views:l.length,width:N,height:W}})}finally{S();for(const N of w)N?.terminate()}const ye={seeds:P,extent:p?.extent??Wn(P,l),views:l};if(!a)return ye;if(!U&&(s({stage:"Matching stereo views",completed:0,total:1,splats:P.length/6}),y(),A&&await ne(A,h),y(),!U)){const N=await ne(a,h);y(),U=await ne(Jn(N,ye,h),h)}return y(),Object.assign(ye,U)}finally{bn(),b(),v.abort()}}const nr=`struct FilterCamera {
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
`,wt=20;async function rr({device:e,frame:r,params:s,createBuffer:t},a){const i=t({label:"Training camera frusta",size:a.length*wt*4,usage:GPUBufferUsage.STORAGE,mappedAtCreation:!0}),o=new Float32Array(i.getMappedRange());for(let b=0;b<a.length;b++){const{camera:m,width:S,height:E}=a[b],P=wt*b;for(let T=0;T<12;T++)o[P+T]=m[T];const I=m[12],k=m[13],R=m[14],C=m[15];o[P+12]=(-.15*S-R)/I,o[P+13]=(-.15*E-C)/k,o[P+14]=(1.15*S-R)/I,o[P+15]=(1.15*E-C)/k,o[P+16]=1/Math.max(I,k)}i.unmap();const n="3D Gaussian camera filter",u=[{binding:0,buffer:i,type:"read-only-storage"},{binding:1,buffer:s,type:"storage"},{binding:2,buffer:r,type:"uniform",dynamic:!0,size:pe}],c=e.createShaderModule({label:n,code:`${Ae}
${nr}`}),f=await Oe(e,n,c,"smoothGaussians",u,{sigmaScale:Math.sqrt(.2)}),d=f.getBindGroupLayout(0),v=new WeakMap,h=b=>{let m=v.get(b);return m||(m=e.createBindGroup({label:n,layout:d,entries:[{binding:0,resource:{buffer:i}},{binding:1,resource:{buffer:s}},{binding:2,resource:{buffer:b,offset:0,size:pe}}]}),v.set(b,m)),m},g=(b,m,S)=>{const E=S?.buffer??r,P=S?.offset??0;b.setPipeline(f),b.setBindGroup(0,h(E),[P]),Ge(b,m)},y=((b,m)=>{const S=b.beginComputePass({label:n});g(S,m),S.end()});return y.dispatchInPass=g,y}async function ar(e,r,s,t,a=!1){if(s.throwIfAborted(),e.length<=4096*6||typeof Worker>"u")return kn(e,r,t);const i=new Worker(new URL("/v0.27.2/assets/seed.worker-Bl4bQAvd.js",import.meta.url),{type:"module",name:"gaussian-seeds"});try{const{promise:o,resolve:n,reject:u}=Promise.withResolvers();i.onmessage=({data:f})=>n(f),i.onerror=f=>u(new Error(f.message||"Could not initialize Gaussians.")),i.onmessageerror=()=>u(new Error("Could not receive Gaussian seeds."));const c=[];return a&&(e.buffer instanceof ArrayBuffer&&e.byteOffset===0&&e.byteLength===e.buffer.byteLength&&c.push(e.buffer),t?.buffer instanceof ArrayBuffer&&t.byteOffset===0&&t.byteLength===t.buffer.byteLength&&c.push(t.buffer)),i.postMessage({seeds:e,extent:r,stereoRadii:t},c),await ne(o,s)}finally{i.terminate()}}new Uint8Array(new Uint16Array([1]).buffer)[0];const Ke=Math.floor(8*1024*1024/Be);function ir(e){const r=globalThis.navigator?.hardwareConcurrency,s=Number.isFinite(r)&&r>0?Math.floor(r):1;return Math.min(e,Math.min(4,Math.max(1,s-1)))}function sr({device:e,params:r,bands:s},t,a,i){const o=e.createCommandEncoder({label:"Read Gaussian parameter planes"}),n=i*_e;return o.copyBufferToBuffer(r,a*_e,t,0,n),o.copyBufferToBuffer(s,a*Pe,t,n,i*Pe),e.queue.submit([o.finish()]),t.mapAsync(GPUMapMode.READ,0,i*Be)}async function or(e,r,s,t){if(s.throwIfAborted(),!Number.isInteger(r)||r<1||r*_e>e.params.size||r*Pe>e.bands.size)throw new Error("Invalid Gaussian count for PLY export.");const a=Math.ceil(r/Ke),i=ir(a),o=Math.min(r,Ke)*Be,n=e.device.createBuffer({label:"Gaussian PLY readback",size:o,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ});async function u(z){const p=Math.min(Ke,r-z);return await sr(e,n,z,p),p}const c=[],f=new Array(a),d=[],v=[],h=new Set;let g=1/0,y=1/0,b=1/0,m=-1/0,S=-1/0,E=-1/0,P,I,k=!1;const R=!!t;function C(){P?.resolve(),P=void 0}function T(z){k||(k=!0,I=z),C()}function O(z,p,x,l){const w=new Float32Array(x,0,l/4),{promise:_,resolve:B,reject:L}=Promise.withResolvers();z.onmessage=({data:G})=>B(G),z.onerror=G=>{G.preventDefault(),L(new Error(G.message||"Could not encode Gaussian PLY."))},z.onmessageerror=()=>L(new Error("Could not receive Gaussian PLY.")),z.postMessage({index:p,params:w,computeBounds:R},[x]);const M=_.then(G=>{f[G.index]=G.blob,G.bounds&&(G.bounds[0]<g&&(g=G.bounds[0]),G.bounds[1]<y&&(y=G.bounds[1]),G.bounds[2]<b&&(b=G.bounds[2]),G.bounds[3]>m&&(m=G.bounds[3]),G.bounds[4]>S&&(S=G.bounds[4]),G.bounds[5]>E&&(E=G.bounds[5])),d.push(G.buffer),v.push(z),C()},G=>{T(G)}).finally(()=>{h.delete(M)});h.add(M)}try{for(let l=0;l<i;l++){const w=new Worker(new URL("/v0.27.2/assets/plyExport.worker-C8aiQk00.js",import.meta.url),{type:"module",name:"gaussian-ply"});c.push(w),v.push(w)}let z=u(0);z.catch(()=>{});let p=0;for(let l=0;l<a;l++){const w=await ne(z,s);if(s.throwIfAborted(),k)throw I;const _=w*Be,B=d.pop()??new ArrayBuffer(o),L=new Float32Array(B,0,_/4),M=new Float32Array(n.getMappedRange(0,_));for(L.set(M),n.unmap(),p+=w,p<r&&(z=u(p),z.catch(()=>{}));!v.length&&!k;)await ne((P??=Promise.withResolvers()).promise,s),s.throwIfAborted();if(k)throw I;O(v.pop(),l,B,_)}if(h.size&&(await ne(Promise.all(h),s),s.throwIfAborted()),k)throw I;if(t&&Number.isFinite(g)){const l=[g,y,b],w=[m,S,E],_=[(g+m)*.5,(y+S)*.5,(b+E)*.5],B=Math.max(m-g,S-y,E-b);t({min:l,max:w,center:_,size:B})}const x=tn(He);return new File([x.header(r),...f],`trained-${crypto.randomUUID()}.ply`,{type:"application/octet-stream"})}finally{C();for(const z of c)z.terminate();n.destroy()}}const cr=`// The viewer reads four vec4s per Gaussian, then a separate tightly packed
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
`,Ft=128;function lr({seeds:e,extent:r}){const s=[1/0,1/0,1/0],t=[-1/0,-1/0,-1/0];for(let n=0;n<e.length;n+=6)for(let u=0;u<3;u++){const c=e[n+u];s[u]=Math.min(s[u],c),t[u]=Math.max(t[u],c)}const a=[0,0,0],i=r*.1;let o=0;for(let n=0;n<3;n++)a[n]=(s[n]+t[n])*.5,s[n]-=i,t[n]+=i,o=Math.max(o,t[n]-s[n]);return{min:s,max:t,center:a,size:o}}async function Nt(e){const r="Gaussian training preview",s=e.createShaderModule({label:r,code:`${Ae}
const PREVIEW_GROUP = ${Ft}u;
${cr}`}),[t,a]=await Promise.all([e.createComputePipelineAsync({label:r,layout:"auto",compute:{module:s,entryPoint:"packPreview"}}),e.createComputePipelineAsync({label:`${r} (core)`,layout:"auto",compute:{module:s,entryPoint:"packPreviewCore"}})]);return{full:t,core:a}}async function ur(e,r,s,t){const{device:a,params:i,bands:o}=e;s.throwIfAborted();const n=nn({count:e.capacity,shDegree:He});rn(a,n);const u="Gaussian training preview",c=t??await Nt(a);s.throwIfAborted();const f=`training:${crypto.randomUUID()}`,d=a.createBuffer({label:"Preview Gaussians",size:n.gaussianBufferBytes,usage:GPUBufferUsage.STORAGE});let v;try{v=a.createBuffer({label:"Preview SH2",size:n.shBufferBytes,usage:GPUBufferUsage.STORAGE})}catch(m){throw d.destroy(),m}const h=new an({sceneId:f,device:a,shDegree:He,bounds:r,gaussianBuffer:d,shBuffer:v},s);let g,y;function b(m,S,E=!0){s.throwIfAborted(),h.scene?.count!==m&&(g=void 0,y=void 0);const P=E?c.full:c.core;let I=E?g:y;I||(I=a.createBindGroup({label:u,layout:P.getBindGroupLayout(0),entries:E?[{binding:0,resource:{buffer:i,size:m*_e}},{binding:1,resource:{buffer:o,size:m*Pe}},{binding:2,resource:{buffer:d}},{binding:3,resource:{buffer:v}}]:[{binding:0,resource:{buffer:i,size:m*_e}},{binding:2,resource:{buffer:d}}]}),E?g=I:y=I);const k=a.createCommandEncoder({label:u}),R=k.beginComputePass({label:u});R.setPipeline(P),R.setBindGroup(0,I),R.dispatchWorkgroups(Math.ceil(m/Ft)),R.end(),a.queue.submit([k.finish()]),h.publish(m,S)}return{pack:b,retain:(m,S)=>h.retain(m,void 0,S),dispose:h.dispose}}const qt=`// Each u32 stores the high halves of two floats: first moment in bits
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
`,fr=`struct Growth {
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
`,xt=256,dr=40,pr=56;function Qe(e){return(r,s,t)=>{const a=r.beginComputePass(t);e(a,s),a.end()}}async function mr(e){const{device:r,capacity:s,frame:t,params:a,projected:i,gradients:o}=e,n=r.createShaderModule({label:"Gaussian projection, Adam and density control",code:`${Ae}
      const SCORE_BINS = ${xt}u;
      ${qt}
      ${fr}`}),u=e.createBuffer({label:"Gaussian packed Adam moments",size:s*_e,usage:GPUBufferUsage.STORAGE}),c=e.createBuffer({label:"Gaussian SH packed Adam moments",size:s*Pe,usage:GPUBufferUsage.STORAGE}),f=e.createBuffer({label:"Gaussian optimization and growth history",size:s*dr,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST}),d=e.createBuffer({label:"Gaussian growth counts and score histogram",size:(6+xt*3)*4,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST}),v=e.createBuffer({label:"Lazy-Adam coast lookup table",size:99*pr,usage:GPUBufferUsage.STORAGE}),h={0:t,1:a,2:i,3:o,4:u,5:f,6:d,7:i,8:o,9:e.stats,13:e.bands,14:c,15:v};async function g(l,...w){const _=w[0]===0,B=w.map(A=>({binding:A,buffer:h[A],type:A===0?"uniform":"storage",dynamic:A===0,size:A===0?pe:void 0})),L=_?await Oe(r,l,n,l,B):await r.createComputePipelineAsync({label:l,layout:"auto",compute:{module:n,entryPoint:l}}),M=_?Ve(r,L,B,l):void 0,G=_?void 0:r.createBindGroup({layout:L.getBindGroupLayout(0),entries:w.map(A=>({binding:A,resource:{buffer:h[A]}}))});return(A,U,$)=>{A.setPipeline(L),M?A.setBindGroup(0,M.get($?.buffer??t),[$?.offset??0]):A.setBindGroup(0,G),U===void 0?A.dispatchWorkgroups(1):Ge(A,U)}}const[y,b,m,S,E,P,I,k,R,C]=await Promise.all([g("projectGaussians",0,1,2,3,13),g("prepareCoast",0,15),g("updateGaussians",0,1,2,3,4,5,13,14,15),g("resetOpacity",0,1,4),g("classifyGaussians",0,1,5,6,7),g("budgetGrowth",0,6),g("collectVacancies",0,1,6,7,8),g("compactGaussians",0,1,4,5,6,7,8,13,14),g("splitGaussians",0,1,4,5,6,7,13,14),g("publishGrowth",0,6,9)]);function T(l,w){if(l===void 0||w===void 0)return!1;const _=Math.min(It,Math.max(1,Math.floor(w/30)));return l<=_||(l-1)%_===0}const O=(l,w,_,B)=>{T(w,_)||b(l,void 0,B)},z=(l,w,_,B,L=!1,M)=>{L||O(l,_,B,M),m(l,w,M)},p=l=>{l.clearBuffer(d)},x=(l,w,_)=>(E(l,w,_),P(l,void 0,_),I(l,w,_),k(l,w,_),R(l,w,_),C(l,void 0,_),e.stats);return{project:Qe(y),projectInPass:(l,w,_)=>y(l,w,_),prepareCoastInPass:O,update:Qe((l,w)=>{w!==void 0&&z(l,w)}),updateInPass:(l,w,_,B,L,M)=>z(l,w,_,B,L,M),reset:Qe(S),resetInPass:(l,w,_)=>S(l,w,_),history:f,clearGrowth:p,growInPass:x,grow(l,w){p(l);const _=l.beginComputePass();return x(_,w),_.end(),l.copyBufferToBuffer(e.stats,he-4,t,Ee,4),e.stats}}}const gr=`struct TileCursors {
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
`,hr=`var<workgroup> currentJob: SortJob;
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
`,Me=1024,vr=256,yr=256,et=16;async function br(e){const{device:r,capacity:s,maxTiles:t,frame:a,projected:i,stats:o}=e,n=Math.min(s*t,Math.max(131072,s*24),1<<24),u=1+Math.ceil(Math.log2(Math.ceil(s/Me))),c=r.createShaderModule({label:"Gaussian tile binning and segmented depth sort",code:`${Ae}
      const GROUP_SIZE = PROJECTION_GROUP;
      const ALLOC_GROUP = ${vr}u;
      const SORT_GROUP = ${yr}u;
      const RUN_SIZE = ${Me}u;
      const LEVELS = ${u}u;
      const MAX_PAIRS = ${n}u;
      ${gr}
      ${hr}`}),f=(p,x,l=0)=>e.createBuffer({label:p,size:x,usage:GPUBufferUsage.STORAGE|l}),d=f("Tile cursors",(1+t)*4,GPUBufferUsage.COPY_DST),v=f("Depth-sorted Gaussian pairs",n*8,GPUBufferUsage.COPY_SRC),h=f("Tile ranges",t*8,GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST),g=f("Tile sort dispatches",u*et,GPUBufferUsage.INDIRECT),y=f("Tile sort jobs",(t+Math.floor(n/Me))*16),b=f("Tile merge scratch",(s>64?n:s)*8),m=[a,i,d,v,h,o,g,y,b],S=["uniform","read-only-storage","storage","storage","storage","storage","storage","storage","storage"];async function E(p,...x){const l=x[0]===0,w=x.map(M=>({binding:M,buffer:m[M],type:S[M],dynamic:M===0,size:M===0?pe:void 0})),_=l?await Oe(r,p,c,p,w):await r.createComputePipelineAsync({label:p,layout:"auto",compute:{module:c,entryPoint:p}}),B=l?Ve(r,_,w,p):void 0,L=l?void 0:r.createBindGroup({layout:_.getBindGroupLayout(0),entries:x.map(M=>({binding:M,resource:{buffer:m[M]}}))});return(M,G)=>{M.setPipeline(_),B?M.setBindGroup(0,B.get(G?.buffer??a),[G?.offset??0]):M.setBindGroup(0,L)}}const[P,I,k,R,C]=await Promise.all([E("clearFrame",0,2,5),E("visitTiles",0,1,2,3,8),E("allocateTiles",0,2,4,5,6,7),E("sortRuns",3,7,8),E("mergeRuns",3,7,8)]);function T(p,x,l,w){const _=Math.ceil(l/16)*Math.ceil(w/16);if(!x){p.clearBuffer(h,0,_*8);return}p.clearBuffer(d,0,(1+_)*4)}function O(p,x){P(p,x),p.dispatchWorkgroups(1)}function z(p,x,l){if(!x)return;I(p,l),Ge(p,x),k(p,l),p.dispatchWorkgroups(1),I(p,l),Ge(p,x);const w=typeof x=="number"?x:s;if(w>1&&(R(p),p.dispatchWorkgroupsIndirect(g,0),w>Me)){C(p);let _=et;for(let B=Me;B<w;B*=2)p.dispatchWorkgroupsIndirect(g,_),_+=et}}return{pairs:v,ranges:h,scratch:b,clear:T,clearInPass:O,dispatch:z,bin(p,x,l,w){if(T(p,x,l,w),!x)return;const _=p.beginComputePass();z(_,x),_.end()}}}const wr=`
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
`,xr=`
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
`;async function Sr(e){const{device:r}=e,s="3DGS tile raster and gradients",t=r.createShaderModule({label:s,code:wr}),a=e.target.size/4,i=(p,x)=>e.createBuffer({label:p,size:x,usage:GPUBufferUsage.STORAGE}),o=br(e),n=i("Rendered RGB",a*12),u=i("Supervised rays",e.maxTiles*64*32),c=i("SSIM derivatives",a*36),f=["uniform","read-only-storage","read-only-storage","read-only-storage","read-only-storage","storage","storage","storage","storage","storage","storage"],d=(p,x)=>x.map(l=>({binding:l,buffer:p[l],type:f[l],dynamic:l===0||l===4,size:l===0?pe:l===4?e.target.size:void 0})),v=await o,h=[e.frame,e.projected,v.ranges,v.pairs,e.target,e.gradients,e.stats,v.scratch,n,u,c],g=(p,x,l=t)=>Oe(r,p,l,p,d(h,x)),y=!!r.features?.has("subgroups");let b;if(y){let p=!1;r.pushErrorScope("validation");try{const l=r.createShaderModule({label:`${s} (subgroups)`,code:xr});b=g("backward",[0,1,2,3,5,7,9],l).catch(w=>{if(!(w instanceof GPUPipelineError))throw w;return p=!0,g("backward",[0,1,2,3,5,7,9],t)})}catch{p=!0,b=g("backward",[0,1,2,3,5,7,9],t)}const x=r.popErrorScope();b=b.then(async l=>await x&&!p?g("backward",[0,1,2,3,5,7,9],t):l,async l=>{throw await x,l})}else b=g("backward",[0,1,2,3,5,7,9],t);const[m,S,E,P]=await Promise.all([g("render",[0,1,2,3,7,8,9]),g("ssim",[0,4,8,10]),g("loss",[0,4,6,8,9,10]),b]);function I(p,x){const l=d(h,x),w=x.includes(4),_=Ve(r,p,l,p.label);return(B,L,M,G,A)=>{const U=G?.buffer??e.frame,$=G?.offset??0;if(B.setPipeline(p),w){const K=A?.buffer??e.target,j=A?.offset??0;B.setBindGroup(0,_.get(U,K),[$,j])}else B.setBindGroup(0,_.get(U),[$]);B.dispatchWorkgroups(L,M)}}const k=I(m,[0,1,2,3,7,8,9]),R=I(S,[0,4,8,10]),C=I(E,[0,4,6,8,9,10]),T=I(P,[0,1,2,3,5,7,9]);function O(p,x,l,w,_){const B=Math.ceil(x/16),L=Math.ceil(l/16),M=Math.ceil(x/32),G=Math.ceil(l/32);k(p,B,L,w),R(p,B,L,w,_),C(p,M,G,w,_),T(p,B,L,w)}const z=((p,x,l,w)=>{v.bin(p,x,l,w);const _=p.beginComputePass({label:s});O(_,l,w),_.end()});return z.clearBins=v.clear,z.clearBinsInPass=v.clearInPass,z.dispatchInPass=(p,x,l,w,_,B)=>{v.dispatch(p,x,_),O(p,l,w,_,B)},z}const kr=`struct StructureFilter {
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
`,We=4,ot=1.5,jt=3,Ht=1+Math.round(4*jt*ot**(We-1)),tt=256,nt=4,Wt=0,Yt=1,Vt=2,ct=3;function _r({device:e,createBuffer:r}){const s=(1+Ht)*16,t=e.limits.minUniformBufferOffsetAlignment,a=Math.ceil(s/t)*t,i=new Uint32Array(2+2*We),o=r({label:"Structure filters",size:i.length*a,usage:GPUBufferUsage.UNIFORM,mappedAtCreation:!0}),n=new Float32Array(o.getMappedRange()),u=new Uint32Array(n.buffer);function c(h,g){const y=Math.round(4*g);let b=1;n[h]=1;for(let m=1;m<=y;m++){const S=Math.exp(-.5*m*m/(g*g));n[h+m*4]=S,b+=2*S}for(let m=0;m<=y;m++)n[h+m*4]/=b;return y}let f=0;function d(h,g,y=0,b=0){const m=f*a;i[f++]=m;const S=m/4;u[S]=h,u[S+1]=c(S+4,g),u[S+2]=y,h===ct&&(n[S+3]=1/(b*b),c(S+5,y===0?0:2*b))}d(Wt,ot),d(Yt,1);let v=0;for(let h=0;h<We;h++){const g=ot**h;d(Vt,Math.sqrt(g*g-v*v),h),d(ct,jt*g,h,g),v=g}return o.unmap(),{buffer:o,size:s,offsets:i}}async function Ar(e,r){const{device:s,frame:t,target:a}=e,i=s.createShaderModule({label:"Structure tensor and anisotropic split votes",code:`${Ae}
      const ST_LANES = ${tt}u;
      const ST_COLUMNS = ${nt}u;
      const ST_TAPS = ${Ht}u;
      const ST_LEVELS = ${We}u;
      const ST_PREBLUR = ${Wt}u;
      const ST_BASE = ${Yt}u;
      const ST_CASCADE = ${Vt}u;
      const ST_INTEGRATE = ${ct}u;
      ${qt}
      ${kr}`}),o=p=>e.createBuffer({label:p,size:a.size*4,usage:GPUBufferUsage.STORAGE}),n=o("Structure field"),u=e.createBuffer({label:"Peak structure trace",size:4,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST}),c=_r(e),f=GPUShaderStage.COMPUTE,d=s.createBindGroupLayout({entries:[{binding:0,visibility:f,buffer:{type:"uniform",hasDynamicOffset:!0}},{binding:6,visibility:f,buffer:{type:"read-only-storage",hasDynamicOffset:!0}},{binding:7,visibility:f,buffer:{type:"storage"}},{binding:8,visibility:f,buffer:{type:"storage"}},{binding:9,visibility:f,buffer:{type:"storage"}},{binding:10,visibility:f,buffer:{type:"storage"}},{binding:11,visibility:f,buffer:{type:"storage"}},{binding:12,visibility:f,buffer:{type:"uniform",hasDynamicOffset:!0}}]}),v=[o("Structure RGB cascade"),o("Structure base and band"),o("Structure horizontal pass"),n,u],h=new WeakMap;function g(p,x){let l=h.get(p);l||(l=new WeakMap,h.set(p,l));let w=l.get(x);return w||(w=s.createBindGroup({layout:d,entries:[{binding:0,resource:{buffer:p,offset:0,size:pe}},{binding:6,resource:{buffer:x,offset:0,size:a.size}},{binding:7,resource:{buffer:v[0]}},{binding:8,resource:{buffer:v[1]}},{binding:9,resource:{buffer:v[2]}},{binding:10,resource:{buffer:v[3]}},{binding:11,resource:{buffer:v[4]}},{binding:12,resource:{buffer:c.buffer,size:c.size}}]}),l.set(x,w)),w}const y=s.createPipelineLayout({bindGroupLayouts:[d]}),b=[{binding:0,buffer:t,type:"uniform",dynamic:!0,size:pe},{binding:1,buffer:e.params,type:"storage"},{binding:2,buffer:e.projected,type:"storage"},{binding:3,buffer:e.gradients,type:"storage"},{binding:5,buffer:r,type:"storage"},{binding:10,buffer:n,type:"storage"}],m=(p,x=y)=>s.createComputePipelineAsync({label:p,layout:x,compute:{module:i,entryPoint:p}}),[S,E,P,I]=await Promise.all([m("clearPeak","auto"),m("structureRows"),m("structureColumns"),Oe(s,"scoreStructure",i,"scoreStructure",b)]),k=s.createBindGroup({layout:S.getBindGroupLayout(0),entries:[{binding:11,resource:{buffer:u}}]}),R=Ve(s,I,b,"scoreStructure"),C=new Uint32Array(3),T=p=>{p.clearBuffer(u)},O=(p,x,l,w,_,B)=>{if(!x)return;const L=_?.buffer??t,M=_?.offset??0,G=B?.buffer??a,A=B?.offset??0;p.setPipeline(S),p.setBindGroup(0,k),p.dispatchWorkgroups(1);const U=Math.ceil(l/tt),$=Math.ceil(l/nt),K=Math.ceil(w/(tt/nt)),j=g(L,G);C[0]=M,C[1]=A;for(let D=0;D<c.offsets.length;D++)C[2]=c.offsets[D],p.setPipeline(E),p.setBindGroup(0,j,C,0,3),p.dispatchWorkgroups(U,w),p.setPipeline(P),p.dispatchWorkgroups($,K);p.setPipeline(I),p.setBindGroup(0,R.get(L),[M]),Ge(p,x)},z=((p,x,l,w)=>{if(!x)return;T(p);const _=p.beginComputePass({label:"Structure observation"});O(_,x,l,w),_.end()});return z.clear=T,z.dispatchInPass=O,z}const St=10,zr=50,Er=100,kt=4*1024*1024,_t="colmap-gaussian-device",At="colmap-gaussian-optimization";function zt(e,r,s){const t=s??Le(r);return t.resetEvery>0&&e>t.densifyFrom&&e<=t.densifyTo&&e<r&&e%t.resetEvery===0}function Tr(e){if(!Number.isInteger(e)||e<1||e>4294967295)throw new RangeError("Invalid training step count.")}async function Dr(e,r,s,t=Pt){const a=Tt(t),{steps:i,maxImageSize:o}=a;Tr(i);const n=Le(i,a);return Pr(r,async(u,c,f)=>{const d=pt()?Promise.resolve(void 0):u.then(async R=>{if(!(c.aborted||typeof R.createShaderModule!="function"))try{const C=await Nt(R);return c.aborted?void 0:C}catch(C){if(c.aborted||C instanceof GPUPipelineError)return;throw C}}).catch(()=>{}),[v,h,g]=await Promise.all([u,f,tr(e,c,s,o,u)]);c.throwIfAborted();const y=g.seeds.length/6;s({stage:"Initializing Gaussians",completed:0,total:1,splats:y}),c.throwIfAborted();const b=Cn(v,y,g.views,i,a),m=pt()?void 0:await Et(v,async()=>ur(b,lr(g),c,await d)),{count:S,loss:E}=await Rr(b,g,c,s,i,!0,m?.pack,n);c.throwIfAborted(),b.destroyScratch(),g.views.length=0;const P=m&&await Et(v,()=>(m.pack(S,i),m));c.throwIfAborted(),s({stage:"Preparing PLY",completed:i,total:i,splats:S,loss:E}),c.throwIfAborted();let I;const k=await or(b,S,c,R=>{I=R});return c.throwIfAborted(),b.params.destroy(),b.bands.destroy(),ln(k,S,He,h)||!P?{value:k}:{value:k,handoff:()=>P.retain(k,I)}})}async function Et(e,r){e.pushErrorScope("out-of-memory"),e.pushErrorScope("validation"),e.pushErrorScope("internal");let s;try{s=await r()}catch(t){if(!(t instanceof GPUPipelineError))throw t}finally{const[t,a,i]=await Promise.all([e.popErrorScope(),e.popErrorScope(),e.popErrorScope()]);(t||a||i)&&(s?.dispose(),s=void 0)}return s}async function Pr(e,r){if(e.aborted)throw new DOMException("Training cancelled","AbortError");const s=on();if(!s)throw new Error("WebGPU is not supported by this browser.");const t=new AbortController,a=()=>t.abort();e.addEventListener("abort",a,{once:!0});let i,o=!1;try{performance.clearMeasures(_t);const n=performance.now(),u=sn(s,{signal:t.signal}).then(d=>{if(d.adapter)return d.adapter;if(d.reason==="timeout")throw new Error(`WebGPU adapter request timed out after ${d.timeoutMs/1e3} seconds. Close other GPU-intensive apps or tabs and retry.`);if(d.reason==="rejected"){const v=d.errorName?` (${d.errorName})`:"";throw new Error(`The browser rejected the WebGPU adapter request${v}. Check WebGPU access or try another browser.`)}throw new Error("The browser returned no WebGPU adapter. Try an up-to-date browser or another device with WebGPU support.")}),c=u.then(async d=>{t.signal.throwIfAborted();const v=In(d.limits),{features:h}=d,g=[];h?.has("timestamp-query")&&g.push("timestamp-query"),h?.has("subgroups")&&g.push("subgroups"),g.length&&(v.requiredFeatures=g);const y=await cn(d,v);return t.signal.aborted&&y.destroy(),t.signal.throwIfAborted(),i=y,i.onuncapturederror=b=>{b.preventDefault(),t.abort(new Error(`WebGPU training failed: ${b.error.message}`))},i.lost.then(b=>{t.signal.aborted||t.abort(new Error(`WebGPU device lost during training: ${b.message||b.reason}`))}),performance.measure(_t,{start:n}),i}),f=await ne(r(c,t.signal,u),t.signal);return t.signal.throwIfAborted(),f.handoff&&(f.handoff(),o=!0),f.value}finally{e.removeEventListener("abort",a),t.abort(),i&&(i.onuncapturederror=null,o||i.destroy())}}async function Br(e,r,s,t){const a=ar(r.seeds,r.extent,s,r.stereoRadii,t);t&&(r.seeds=new Float32Array(0),r.stereoRadii=void 0);const i=await a;s.throwIfAborted();const o=e.device.queue;for(let n=0;n<i.byteLength;n+=kt){const u=Math.min(kt,i.byteLength-n);o.writeBuffer(e.params,n,i.buffer,i.byteOffset+n,u),n+u<i.byteLength&&o.submit([])}}async function Rr(e,r,s,t,a,i=!1,o,n=Le(a)){s.throwIfAborted();const{device:u}=e;let c=r.seeds.length/6;const f=mr(e),[d,v,h,g]=await Promise.all([f,Sr(e),rr(e,r.views),n.densifyTo>n.densifyFrom&&a>=n.densifyFrom+St?f.then(({history:T})=>Ar(e,T)):void 0,Br(e,r,s,i)]);s.throwIfAborted();const y=Ln(e,r,a,i,n),b=[],m=Fn(y.maxBatchSteps,!!o),S=Nn(u),E=he+(S?.bytes??0);let P=0,I=-1/0;function k(T,O){const z=Math.min(T+O,a);let p=!1;const x=u.createCommandEncoder({label:"Gaussian training batch"});let l,w=!1;const _=A=>{const U=S&&(!w||A)?{timestampWrites:{querySet:S.begin.timestampWrites.querySet,...w?{}:{beginningOfPassWriteIndex:0},...A?{endOfPassWriteIndex:1}:{}}}:void 0;return w=!0,x.beginComputePass(U)},L=!(()=>{for(let A=T+1;A<=z;A++){const U=n.densifyTo>0&&A>n.densifyFrom&&A<=n.densifyTo;if(!zt(A,a,n)&&U&&(A-n.densifyFrom)%n.densifyEvery===0)return!0}return!1})()&&typeof c=="number";for(let A=T+1;A<=z;A++){const U=n.densifyTo>0&&A>n.densifyFrom&&A<=n.densifyTo,$=!!(g&&U&&A%St===0),K=zt(A,a,n),j=!K&&U&&(A-n.densifyFrom)%n.densifyEvery===0,D=!K&&!j&&A>n.densifyTo&&A%100===0&&A<a-100;(j||typeof c!="number")&&l&&(l.end(),l=void 0);const H=y.beginStep(x,A-T-1,A,c,!0);if(j&&d.clearGrowth(x),l||(l=_(L||!j&&A===z)),v.clearBinsInPass(l,H.frame),d.prepareCoastInPass(l,A,a,H.frame),A===1&&h.dispatchInPass(l,c,H.frame),d.projectInPass(l,c,H.frame),v.dispatchInPass(l,c,H.width,H.height,H.frame,H.photo),$&&g.dispatchInPass(l,c,H.width,H.height,H.frame,H.photo),d.updateInPass(l,c,A,a,!0,H.frame),K?d.resetInPass(l,c,H.frame):D&&h.dispatchInPass(l,c,H.frame),j){c=d.growInPass(l,c,H.frame),l.end(),l=void 0,x.copyBufferToBuffer(e.stats,he-4,e.frame,Ee,4);const ee=_(A===z);h.dispatchInPass(ee,c),ee.end(),p=!0}else L||(l.end(),l=void 0)}l&&(l.end(),l=void 0);const M=b.pop()??e.createBuffer({label:"Training progress",size:E,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST});x.copyBufferToBuffer(e.stats,0,M,0,he),S?.resolve(x,M),y.submit(x,z-T);const G=M.mapAsync(GPUMapMode.READ).catch(A=>({error:A}));return{end:z,steps:z-T,grew:p,readback:M,ready:G}}const R=performance.now();let C=R;try{let T=k(0,1),O;for(;;){const{end:z,readback:p}=T,x=await T.ready;if(x)throw s.throwIfAborted(),x.error;const l=performance.now(),w=z===a;let _;try{s.throwIfAborted();const B=p.getMappedRange(),L=new Uint32Array(B,0,he/4);if(L[2])throw new Error("Training exceeded GPU raster capacity. Too many Gaussians overlap in a view.");if(!L[1])throw new Error("Training sampled no valid photo pixels.");const M=L[3];if(!M||M>e.capacity)throw new Error("Training returned an invalid Gaussian count.");if(O?.grew||(c=M),z===1||w||T.grew||l-P>=zr){const U=L[0]/(4096*L[1]);if(t({stage:"Training",completed:z,total:a,loss:U,splats:M}),s.throwIfAborted(),w)return performance.clearMeasures(At),performance.measure(At,{start:R,end:l}),{count:M,loss:U};P=l}const G=O?.end??z,A=n.shDegree>=1&&G>=n.sh1Start;o&&!O?.grew&&G<a&&!un()&&l-I>=Er&&(o(M,G,A),s.throwIfAborted(),I=l),_=m(T.steps,l-C,S?.elapsedMs(B)),C=l}finally{p.unmap(),w||b.push(p)}T=O??k(z,_),O=T.end<a?k(T.end,_):void 0}}finally{S?.destroy()}}export{zt as shouldResetOpacity,Dr as trainGaussians};
