import{da as Ne,db as je,dc as ae,k as q,dd as ot,ae as ze,o as Ae,de as At,t as Tt,df as Ze,bk as Rt,dg as Pt,b0 as Bt,dh as Mt,aR as Gt,aQ as Ct,aO as It,di as Ut,dj as Ot,dk as Lt}from"./index-D84w2hdo.js";import"./pako.esm-awwjIm7w.js";import"./three-vendor-BosfXyk9.js";import"./react-vendor-Cgg2GOmP.js";import"./ui-vendor-B5r3tEHy.js";let Te;function Dt(e){return e instanceof TypeError||e instanceof DOMException&&(e.name==="NotSupportedError"||e.name==="DataCloneError"||e.name==="EncodingError"||e.name==="InvalidStateError")}async function Nt(){if(typeof ImageDecoder>"u")return!1;try{Te??=await ImageDecoder.isTypeSupported?.("image/jpeg")??!0}catch(e){if(!Dt(e))throw e;Te=!1}return Te}const ct=192*1024*1024,jt=1024**3;function ke(){const{cacheBytes:e}=Ne();return e*(e>=ct?4:2)}async function qt(e,s,c,n){if(e.length<2||Ne().cacheBytes<ct)return 1;const r=Math.min(c,n**2);let o=0,a=!0;for(const{cameraId:u,name:g}of e){const d=s.get(u);if(!d)continue;const p=d.width*d.height;p>o&&(o=p),a&&=p>=8*r&&d.width%2===0&&d.height%2===0&&/\.jpe?g$/i.test(g)}const t=4*o+20*r,i=globalThis.navigator.hardwareConcurrency,l=Math.max(1,Math.min(12,Math.floor(i*2/3),Math.floor(jt/t),Math.max(2,Math.ceil(e.length/4)))),f=i>=16?4:3;return l<=f||!a?Math.min(l,f):await Nt()?l:f}const lt=48,we=16,Ft=lt-we,Ge=2,ge=6,Ht=Math.log(.1/.9),Yt=16;function Ce(e,s,c,n){let r=1/0,o=1/0,a=1/0,t=-1/0,i=-1/0,l=-1/0;for(let v=c;v<n;v++){const m=s[v],z=e[m],A=e[m+1],k=e[m+2];r=Math.min(r,z),o=Math.min(o,A),a=Math.min(a,k),t=Math.max(t,z),i=Math.max(i,A),l=Math.max(l,k)}const f={minX:r,minY:o,minZ:a,maxX:t,maxY:i,maxZ:l,start:c,end:n};if(n-c<=Yt)return f;const u=t-r,g=i-o,d=l-a;if(u===0&&g===0&&d===0)return f.end=c+4,f;const p=u>=g&&u>=d?0:g>=d?1:2,h=.5*(p===0?r+t:p===1?o+i:a+l);let y=c;for(let v=c;v<n;v++){const m=s[v];e[m+p]<h&&(s[v]=s[y],s[y++]=m)}return f.left=Ce(e,s,c,y),f.right=Ce(e,s,y,n),f}function We(e,s,c,n){const r=Math.max(0,e.minX-s,s-e.maxX),o=Math.max(0,e.minY-c,c-e.maxY),a=Math.max(0,e.minZ-n,n-e.maxZ);return r*r+o*o+a*a}function Zt(e,s,c){const n=e.length/ge;if(!n||!Number.isInteger(n))throw new Error("Expected non-empty XYZRGB seed records.");const r=n-(c?.length??0);if(r<0)throw new Error("More stereo radii than Gaussian seeds.");if(!(s>0&&Number.isFinite(s)))throw new Error("Invalid training scene extent.");for(let v=0;v<e.length;v++)if(!Number.isFinite(e[v]))throw new Error("Non-finite Gaussian seed.");const o=new Uint32Array(r);for(let v=0;v<r;v++)o[v]=v*ge;const a=r>1?Ce(e,o,0,r):null,t=new Float32Array(n*we);let i,l,f,u,g,d,p;function h(v){if(v.left&&v.right){const m=We(v.left,l,f,u),z=We(v.right,l,f,u);m<=z?(m<p&&h(v.left),z<p&&h(v.right)):(z<p&&h(v.right),m<p&&h(v.left));return}for(let m=v.start;m<v.end;m++){const z=o[m];if(z===i)continue;const A=e[z]-l,k=e[z+1]-f,x=e[z+2]-u,b=A*A+k*k+x*x;b>=p||(b<g?(p=d,d=g,g=b):b<d?(p=d,d=b):p=b)}}const y=Math.max(s*1e-6,Math.sqrt(1e-7));for(let v=0;v<n;v++){i=v<r?o[v]:v*ge,l=e[i],f=e[i+1],u=e[i+2];let m;if(c&&v>=r){if(m=c[v-r],!(m>0&&Number.isFinite(m)))throw new Error("Invalid stereo seed radius.")}else{g=d=p=1/0,a&&h(a);const k=r>=4?Math.sqrt((g+d+p)/3):r===3?Math.sqrt((g+d)/2):r===2?Math.sqrt(g):s*.01;m=Math.min(s*16,Math.max(y,k))}const z=Math.log(m),A=i/ge*we;t[A]=l,t[A+1]=f,t[A+2]=u,t[A+3]=Ht,t[A+4]=t[A+5]=t[A+6]=z,t[A+8]=1,t[A+12]=e[i+3],t[A+13]=e[i+4],t[A+14]=e[i+5]}return t}const be=100,xe=1600,qe=100,ut=1200,Wt=500,Vt=650,dt=16,ft=128,ce=`
const DENSIFY_TO = ${xe}u;
const DENSIFY_EVERY = ${qe}u;
const RESET_EVERY = ${ut}u;
const STRUCTURE_EVERY = ${Wt}u;
const BLEND_PRUNE_FROM = ${Vt}u;
const PROJECTION_GROUP = ${ft}u;

struct Frame { row0: vec4f, row1: vec4f, row2: vec4f, intrinsics: vec4f, width: u32, height: u32, capacity: u32, step: u32, steps: u32, phase: u32, extent: f32, count: u32 }
struct Gaussian {
  position: vec4f, scale: vec4f, rotation: vec4f, color: vec4f,
}
struct Bands {
  sh1: vec4f, sh2: vec4f, sh3: vec4f, sh4: vec4f, sh5: vec4f, sh6: vec4f, sh7: vec4f, sh8: vec4f,
}
struct Projected { center: vec4f, conic: vec4f, color: vec4f }
const GRADIENT_WORDS = ${dt}u;
struct Gradient { values: array<atomic<i32>, GRADIENT_WORDS> }

// Triangular factor of the screen conic, used in both halves of the backward pass.
fn cholesky(q: vec3f) -> vec3f {
  let xx = sqrt(q.x);
  let yx = q.y / xx;
  return vec3f(xx, yx, sqrt(max(0.0, q.z - yx*yx)));
}

fn shortRamp(step: u32, steps: u32) -> f32 {
  let t = max(0.0, (f32(step) / f32(steps) - 0.73) / 0.27);
  return 0.5 - 0.5 * cos(3.14159265359 * t);
}
`,ie=we*4,se=Ft*4,oe=lt*4,X=16,$t=12,ee=96,Jt=dt*4,Xt=185e4,Kt=8,Qt=50;function fe(e,s){typeof s=="number"?e.dispatchWorkgroups(Math.ceil(s/ft)):e.dispatchWorkgroupsIndirect(s,X)}function pt(){return Math.min(Xt*oe,4*Ne().cacheBytes)}function en(e){const s=pt();return{requiredLimits:{maxBufferSize:Math.min(e.maxBufferSize,Math.max(ke(),s)),maxStorageBufferBindingSize:Math.min(e.maxStorageBufferBindingSize,s)}}}function tn(e,s,c,n=xe){if(!Number.isInteger(s)||s<1||!c.length)throw new Error("Training requires a sparse point cloud and registered photos.");let r=0,o=0,a=0;for(const{width:h,height:y,rgba:v}of c){if(Math.ceil(h/2)*Math.ceil(y/2)>=511.5*2048)throw new Error("Training photos exceed the gradient range. Downsample them without cropping.");r=Math.max(r,Math.ceil(h/16)*Math.ceil(y/16)),o=Math.max(o,v.byteLength),a+=h*y}const t=Math.min(e.limits.maxStorageBufferBindingSize,e.limits.maxBufferSize);if(o/4*48>t||r*64*32>t)throw new Error("Training photos exceed this GPU’s raster buffer limit. Downsample them without cropping.");const i=n<be+qe?s:s+2*a,l=Math.min(pt(),t),f=Math.min(i,Math.floor(l/oe));if(s>f)throw new Error(`This GPU can train at most ${f} Gaussians. Reduce the initial point cloud.`);const u=[];function g(h){const y=e.createBuffer(h);return u.push(y),y}const d=GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST,p=(h,y)=>g({label:h,size:y,usage:d});return{device:e,capacity:f,maxTiles:r,createBuffer:g,destroyScratch(){for(const h of u)h.destroy();u.length=0},frame:g({label:"Training frame",size:ee,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST}),params:e.createBuffer({label:"Training Gaussians",size:f*ie,usage:d}),bands:e.createBuffer({label:"Training SH2",size:f*se,usage:d}),projected:p("Projected Gaussians",f*48),gradients:p("Screen gradients",f*Jt),target:p("Training target",o),stats:g({label:"Training statistics and live dispatch",size:X+$t,usage:d|GPUBufferUsage.INDIRECT})}}function nn(e){const s=Uint32Array.from({length:e},(n,r)=>r);let c=42;return n=>{const r=(n-1)%e;if(r===0)for(let o=e-1;o>0;o--){c=Math.imul(c,1664525)+1013904223>>>0;const a=Math.floor(c*(o+1)/4294967296),t=s[o];s[o]=s[a],s[a]=t}return s[r]}}function rn({device:e,target:s,createBuffer:c},n,r){const o=ke();let a=r>n.length?n.length:0,t=0;for(let p=0;p<a;p++)t+=n[p].rgba.byteLength;const i=!a||t>o,l=i?Math.min(r,Kt,Math.max(1,Math.floor(o/s.size))):Math.min(r,Qt),f=i?l:0;for(;a&&t+f*s.size>o;)t-=n[--a].rgba.byteLength;const u=a+f,g=new Array(u),d=new Uint32Array(u);if(u===1)g[0]=s;else{let p=0;for(;p<u;){let h=p,y=0;for(;h<u;){const m=h<a?n[h].rgba.byteLength:s.size;if(y+m>e.limits.maxBufferSize)break;d[h++]=y,y+=m}const v=c({label:"Training photos",size:y,usage:GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST});g.fill(v,p,h),p=h}}return{cached:a,maxBatchSteps:l,pages:g,offsets:d}}function an(e,{views:s,extent:c},n,r=!1){const{device:o,target:a}=e,t=nn(s.length),{cached:i,maxBatchSteps:l,pages:f,offsets:u}=rn(e,s,n),g=r?new Uint8Array(0):void 0,d=new ArrayBuffer(ee*l),p=new Float32Array(d),h=new Uint32Array(d),y=GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST,v=e.createBuffer({label:"Frame batch",size:d.byteLength,usage:y});let m=-1;function z(k,x,b,S){const w=t(b),_=s[w],{width:R,height:E,camera:M,rgba:P}=_;if(w!==m){const j=w<i?w:i+x,C=f[j],L=u[j];(w>=i||b<=s.length)&&(o.queue.writeBuffer(C,L,P.buffer,P.byteOffset,P.byteLength),g&&w<i&&(_.rgba=g)),C!==a&&k.copyBufferToBuffer(C,L,a,0,R*E*4),m=w}const T=x*(ee/4);p.set(M,T),h[T+16]=R,h[T+17]=E,h[T+18]=e.capacity,h[T+19]=b,h[T+20]=n,h[T+21]=Math.floor((b-1)/s.length)+w&3,p[T+22]=c;const G=typeof S=="number";return G&&(h[T+23]=S),k.copyBufferToBuffer(v,x*ee,e.frame,0,G?ee:ee-4),k.clearBuffer(e.stats,0,8),_}function A(k,x){o.queue.writeBuffer(v,0,d,0,x*ee),o.queue.submit([k.finish()])}return{beginStep:z,submit:A,maxBatchSteps:l}}const sn=35,on=120,cn=200;function ln(e,s=!1){const c=s?sn:on;let n=1,r=0,o=0;return(a,t,i)=>{const l=t+o,f=i!==void 0&&i>0&&i<=l+1,u=f?i/a:Math.max(1,l)/(a+r);r=a,o=t;const g=Math.round((f?c:cn)/u),d=Math.max(1,Math.floor(n/2));return n=Math.min(e,n*(f?4:2),Math.max(d,g)),n}}function un(e){if(!e.features.has("timestamp-query"))return;const s=2*BigUint64Array.BYTES_PER_ELEMENT,c=e.createQuerySet({type:"timestamp",count:2}),n=e.createBuffer({label:"Training timestamps",size:s,usage:GPUBufferUsage.QUERY_RESOLVE|GPUBufferUsage.COPY_SRC});return{bytes:s,begin:{timestampWrites:{querySet:c,beginningOfPassWriteIndex:0}},end:{timestampWrites:{querySet:c,endOfPassWriteIndex:1}},resolve(r,o){r.resolveQuerySet(c,0,2,n,0),r.copyBufferToBuffer(n,0,o,X,s)},elapsedMs(r){const o=new BigUint64Array(r,X,2);if(o[0]!==0n)return Number(o[1]-o[0])/1e6},destroy(){n.destroy(),c.destroy()}}}const dn=`// Rows of the world-to-camera rotation; the three w lanes hold the world
// camera center. Pixel centers are half-integers, including after undistortion.
struct Camera {
  right: vec4f, down: vec4f, forward: vec4f, lens: vec4f,
  size: vec2f, layer: i32,
}
struct Rig {
  anchor: Camera, partner: Camera, witness: Camera, sphere: vec4f,
  grid: vec2u, start: u32, maxDepth: f32,
}
@group(0) @binding(0) var<uniform> rig: Rig;
@group(0) @binding(1) var photos: texture_2d_array<f32>;
@group(0) @binding(2) var bilinear: sampler;
@group(0) @binding(3) var<storage, read> points: array<f32>;
@group(0) @binding(4) var<storage, read_write> covered: array<atomic<u32>>;
@group(0) @binding(5) var<storage, read_write> matches: array<vec2f>;
@group(0) @binding(6) var<storage, read_write> depths: array<f32>;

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
fn rgb(cam: Camera, uv: vec2f) -> vec3f {
  return textureSampleLevel(photos, bilinear, uv / vec2f(textureDimensions(photos)), cam.layer, 0.0).rgb;
}
fn gray(cam: Camera, uv: vec2f) -> f32 {
  return dot(rgb(cam, uv), vec3f(0.299, 0.587, 0.114));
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
fn gather(cam: Camera, p: vec2f, x: vec2f, y: vec2f) -> Window {
  return Window(
    vec4f(gray(cam, p - x), gray(cam, p + x), gray(cam, p - y), gray(cam, p + y)),
    vec4f(gray(cam, p - x - y), gray(cam, p + x - y), gray(cam, p - x + y), gray(cam, p + x + y)),
    gray(cam, p));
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
  let a = gather(src, p, vec2f(1.5, 0.0), vec2f(0.0, 1.5));
  let contrast = energy(a, Window(), 1.0);
  if (contrast < 0.0006 || a.mid < 3.0 / 255.0) { return vec2f(0.0); }
  let du = rotate(dst, src.right.xyz) * (1.5 / src.lens.x);
  let dv = rotate(dst, src.down.xyz) * (1.5 / src.lens.y);
  let limit = u32(clamp(max(dst.size.x, dst.size.y) / 6.0, 24.0, 128.0));
  var older = 10.0;
  var previous = 10.0;
  var best = 10.0;
  var second = 10.0;
  var disparity = 0.0;
  for (var d = 0u; d <= limit + 1u; d++) {
    let q = start + f32(d) * direction;
    // First-order fronto-parallel warp of the support window at this depth.
    let ratio = (1.0 - t.z * f32(d) / span) / r.z;
    let uv = (q - dst.lens.zw) / dst.lens.xy;
    let dx = (du.xy - du.z * uv) * ratio * dst.lens.xy;
    let dy = (dv.xy - dv.z * uv) * ratio * dst.lens.xy;
    var cost = 10.0;
    if (ratio > 0.0 && inside(dst, q, abs(dx) + abs(dy) + 0.5)) {
      cost = energy(a, gather(dst, q, dx, dy), 0.7);
    }
    // Compare distinct local minima, then fit a subpixel parabola to the
    // winning triplet. No image-sized cost volume is materialized.
    if (previous <= older && previous < cost) {
      if (previous < best) {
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

fn verifiedDepth(p: vec2f) -> vec2f {
  if (rig.maxDepth == 0.0) { return vec2f(0.0); }
  let f = search(rig.anchor, rig.partner, p);
  if (f.x <= 0.0 || f.x >= rig.maxDepth) { return vec2f(0.0); }
  let world = center(rig.anchor) + f.x * ray(rig.anchor, p);
  let q = project(rig.partner, world);
  let w = project(rig.witness, world);
  if (!inside(rig.partner, q.xy, vec2f(2.0)) || !inside(rig.witness, w.xy, vec2f(0.5))) { return vec2f(0.0); }
  let color = rgb(rig.anchor, p);
  if (any(abs(color - rgb(rig.partner, q.xy)) > vec3f(32.0 / 255.0))
    || dot(abs(color - rgb(rig.witness, w.xy)), vec3f(1.0 / 3.0)) > 18.0 / 255.0) { return vec2f(0.0); }
  let back = search(rig.partner, rig.anchor, q.xy);
  if (back.x <= 0.0) { return vec2f(0.0); }
  let reprojection = project(rig.anchor, center(rig.partner) + back.x * ray(rig.partner, q.xy));
  if (reprojection.z <= 0.0 || distance(reprojection.xy, p) >= 1.2) { return vec2f(0.0); }
  return f;
}

@compute @workgroup_size(8, 8)
fn matchStereo(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= rig.grid)) { return; }
  matches[id.y * rig.grid.x + id.x] = verifiedDepth(pixelAt(id.xy));
}

fn localColor(cam: Camera, p: vec2f) -> vec3f {
  let x = vec2f(1.5, 0.0);
  let y = x.yx;
  return (rgb(cam, p) + rgb(cam, p - x) + rgb(cam, p + x) + rgb(cam, p - y) + rgb(cam, p + y)) * 0.2;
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
`,fn=16e4;async function pn(e,s,c){c.throwIfAborted();const n=s?.hasPoints()?s:null,r=n?.pointCount??e.points3D?.size??0;if(!r)throw new Error("Training needs sparse 3D points. Load points3D.bin or points3D.txt with the registered photos.");const o=Math.min(fn,r),a=new Float32Array(6*o);if(n){const t=n.getPositions(),i=n.getColors();if(!t||!i)throw new Error("The sparse point buffers are unavailable. Reload the reconstruction.");for(let l=0;l<o;l++){const f=ae(l,r,o)*3,u=l*6;a[u]=t[f],a[u+1]=t[f+1],a[u+2]=t[f+2],a[u+3]=i[f],a[u+4]=i[f+1],a[u+5]=i[f+2]}}else{let t=0,i=0,l=0;for(const f of e.points3D.values()){if(t===l){const u=i*6;if(a.set(f.xyz,u),a[u+3]=f.rgb[0]/255,a[u+4]=f.rgb[1]/255,a[u+5]=f.rgb[2]/255,++i===o)break;l=ae(i,r,o)}++t%32768===0&&(await je(),c.throwIfAborted())}}for(let t=0;t<a.length;t+=6)for(let i=0;i<3;i++){const l=a[t+i+3];if(!Number.isFinite(a[t+i])||!(l>=0&&l<=1))throw new Error("Invalid sparse point coordinates or color. Check the loaded point cloud.")}return a}function Fe(e){return[-(e[0]*e[3]+e[4]*e[7]+e[8]*e[11]),-(e[1]*e[3]+e[5]*e[7]+e[9]*e[11]),-(e[2]*e[3]+e[6]*e[7]+e[10]*e[11])]}function ht(e,s){if(s.length>1){const l=s.map(({camera:p,center:h})=>h??Fe(p));let f=0,u=0,g=0;for(const[p,h,y]of l)f+=p,u+=h,g+=y;f/=s.length,u/=s.length,g/=s.length;let d=0;for(const[p,h,y]of l)d=Math.max(d,Math.hypot(p-f,h-u,y-g));if(d>1e-6*Math.hypot(f,u,g))return 1.1*d}const c=e.length/6,n=new Float32Array(Math.min(4096,c)),r=Math.floor(n.length*.05);let o=0;for(let l=0;l<3;l++){for(let u=0;u<n.length;u++)n[u]=e[6*ae(u,c,n.length)+l];n.sort();const f=n[n.length-1-r]-n[r];o+=f*f}if(o>0)return .5*Math.sqrt(o);const[a,t,i]=e;for(const{camera:l}of s){const f=Math.hypot(l[0]*a+l[1]*t+l[2]*i+l[3],l[4]*a+l[5]*t+l[6]*i+l[7],l[8]*a+l[9]*t+l[10]*i+l[11]);if(f>0)return f}}function hn(e,s){const c=ht(e,s);if(c!==void 0)return c;throw new Error("The points and cameras coincide. Load a reconstruction with nonzero scene extent.")}function mn({qvec:e,tvec:s},c){const[n,r,o,a]=e,t=2/(n*n+r*r+o*o+a*a);if(!(t>0))return;const i=new Float32Array(12);return i[0]=1-t*(o*o+a*a),i[1]=t*(r*o-a*n),i[2]=t*(r*a+o*n),i[3]=s[0],i[4]=t*(r*o+a*n),i[5]=1-t*(r*r+a*a),i[6]=t*(o*a-r*n),i[7]=s[1],i[8]=t*(r*a-o*n),i[9]=t*(o*a+r*n),i[10]=1-t*(r*r+o*o),i[11]=s[2],i.every(Number.isFinite)?i:void 0}const Ve=28,ve=256e3,F=3,Ie=20,D=["anchor","partner","witness"],re=D.length*Ie+8,$e="colmap-gaussian-stereo";function gn(e,s,c){const n=new Map,r=new Uint32Array(e.length*D.length);let o=0,a=0;for(let u=e.length-1;u>=0;u--)for(let g=0;g<D.length;g++){const{view:d}=e[u][D[g]];o=Math.max(o,d.width),a=Math.max(a,d.height);const p=u*D.length+g;r[p]=n.get(d)??r.length,n.set(d,p)}const t=o*a*4,i=Math.min(c,Math.floor(s/t));if(i<D.length)throw new Error("Stereo photos exceed the GPU cache budget. Downsample them without cropping.");const l=[],f=[];for(let u=0;u<r.length;u+=D.length){const g=u+D.length;for(let d=u;d<g;d++){let p=l.indexOf(d);const h=p<0;if(h){const y=Math.max(...l);p=l.length<i&&y<r.length?l.length:l.indexOf(y)}l[p]=-1,f.push({layer:p,upload:h})}for(let d=u;d<g;d++)l[f[d].layer]=r[d]}return{width:o,height:a,layerBytes:t,layers:l.length,uniquePhotos:n.size,uses:f}}function Ue(e,s,c){const n=e.camera,r=s.camera,o=e.center[0]-s.center[0],a=e.center[1]-s.center[1],t=e.center[2]-s.center[2];return(o*o+a*a+t*t)/(c*c)+(n[8]-r[8])**2+(n[9]-r[9])**2+(n[10]-r[10])**2}function Je(e,s,c,n){let r,o=1/0,a=!1;const t=s.camera;for(const i of e){const l=i.camera,f=t[8]*l[8]+t[9]*l[9]+t[10]*l[10];if(f<.86||Ue(s,i,c)<1e-8||n&&Ue(n,i,c)<1e-8)continue;const u=(i.center[0]-s.center[0])/c,g=(i.center[1]-s.center[1])/c,d=(i.center[2]-s.center[2])/c,p=Math.max(Math.abs(t[0]*u+t[1]*g+t[2]*d),Math.abs(t[4]*u+t[5]*g+t[6]*d)),h=p>.01&&p>Math.abs(t[8]*u+t[9]*g+t[10]*d),y=Math.abs(p-.06)+2*(1-f);(h===a?y<o:h)&&(r=i,o=y,a=h)}return r&&{pose:r,transverse:a}}function mt(e,s){const c=[];if(e.length<D.length)return c;for(const a of e){const t=Je(e,a,s);if(!t)continue;const i=Je(e,a,s,t.pose);if(!i)continue;const l=t.transverse&&i.transverse?20*s:0;c.push({anchor:a,partner:t.pose,witness:i.pose,maxDepth:l})}if(c.length<=Ve)return c;const n=[],r=new Float64Array(c.length).fill(1/0);let o=0;for(;n.length<Ve;){const a=c[o];n.push(a);let t=0;for(let i=0;i<c.length;i++)r[i]=Math.min(r[i],Ue(a.anchor,c[i].anchor,s)),r[i]>t&&(t=r[i],o=i);if(t<1e-8)break}return n}function vn({poses:e,seeds:s,extent:c}){let n=0,r=0,o=0;for(const{center:l}of e)n+=l[0],r+=l[1],o+=l[2];n/=e.length,r/=e.length,o/=e.length;const a=new Float32Array(Math.min(4096,s.length/6));for(let l=0;l<a.length;l++){const f=6*ae(l,s.length/6,a.length);a[l]=Math.hypot(s[f]-n,s[f+1]-r,s[f+2]-o)}a.sort();const t=a[a.length>>1],i=a[Math.floor(.99*a.length)];return[n,r,o,Math.max(4*c,Math.min(1.25*i,Math.max(10*c,2*t)))]}function Xe(e,s){let c=0,n=0,r=s?0:e;return()=>c++!==r?!1:(r=++n<s?ae(n,e,s):e,!0)}async function yn(e,s,c,n){let r=0,o=0;for(let y=0;y<c.length;y++)c[y]>0?r++:c[y]<0&&o++;const a=Math.min(o,ve/2,Math.max(ve/4,ve-r)),t=Math.min(r,ve-a);if(!t&&!a)return{seeds:e};const i=Xe(r,t),l=Xe(o,a),f=new Float32Array(e.length+6*(t+a));f.set(e);const u=new Float32Array(t+a),g=a?Math.min(6,Math.max(2.25,1.5*Math.sqrt(o/a))):0;let d=0,p=e.length,h=0;for(let y=0;y<s.length;y++){y&&y%8===0&&(await je(),n.throwIfAborted());const{anchor:{view:v,center:m},columns:z,rows:A}=s[y],{camera:k,width:x,rgba:b}=v,S=Math.sqrt(k[12]*k[13]);for(let w=F;w<=A*F;w+=F){const _=(w+.5-k[15])/k[13];for(let R=F;R<=z*F;R+=F){const E=c[d++];if(!E||!(E>0?i():l()))continue;const M=(R+.5-k[14])/k[12],P=Math.abs(E),T=(w*x+R)*4;for(let G=0;G<3;G++)f[p+G]=m[G]+P*(k[G]*M+k[4+G]*_+k[8+G]),f[p+3+G]=b[T+G]/255;u[h++]=Math.max(1e-5,(E>0?1.5:g)*P/S),p+=6}}}return{seeds:f,stereoRadii:u}}function gt(e){return e.width>F*2&&e.height>F*2}function bn(e,s){if(e.length<=D.length||!s.length)return;const c=[];for(let a=0;a<e.length;a++){const t=mn(e[a]);if(!t)return;c.push({index:a,camera:t,center:Fe(t)})}const n=ht(s,c);if(n===void 0)return;const r=mt(c,n);if(!r.length||r.length===e.length)return;const o=new Set;for(const a of r)for(const t of D)o.add(a[t].index);if(o.size!==e.length)return{indices:[...o].sort((a,t)=>a-t),extent:n,run(a,t,i){return vt(a,{seeds:s,extent:n,poses:c,selected:r},t,i)}}}async function wn(e,s,c){c.throwIfAborted();const{views:n,seeds:r,extent:o}=s,a=[];if(n.length>=D.length&&r.length)for(let i=0;i<n.length;i++){if(!gt(n[i]))continue;const{camera:l}=n[i];a.push({index:i,camera:l,center:Fe(l)})}const t=mt(a,o);return vt(e,{seeds:r,extent:o,poses:a,selected:t},i=>n[i],c)}async function vt(e,s,c,n){n.throwIfAborted(),performance.clearMeasures($e);const{seeds:r,selected:o}=s;if(!o.length)return{seeds:r};const a=performance.now(),t=({index:x,center:b})=>({view:c(x),center:b}),i=o.map(({anchor:x,partner:b,witness:S,maxDepth:w})=>{const _=t(x),R=Math.floor((_.view.width-F-1)/F),E=Math.floor((_.view.height-F-1)/F);return{anchor:_,partner:t(b),witness:t(S),columns:R,rows:E,maxDepth:w}}),l=ke(),f=gn(i,l,e.limits.maxTextureArrayLayers);let u=0,g=0;for(const{columns:x,rows:b}of i)u=Math.max(u,x*b),g+=x*b;const{STORAGE:d,COPY_DST:p,COPY_SRC:h,MAP_READ:y,UNIFORM:v}=GPUBufferUsage,m=e.createBuffer({label:"Stereo readback",size:g*4,usage:y|p}),z=[];function A(){for(const x of z)x.destroy();z.length=0}function k(x,b,S){const w=e.createBuffer({label:x,size:b,usage:S});return z.push(w),w}try{const x=e.createTexture({label:"Stereo photos",format:"rgba8unorm",usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST,size:[f.width,f.height,f.layers]});z.push(x);const b=k("Stereo cameras",re*4,v|p),S=k("Stereo sparse points",r.byteLength,d|p),w=k("Sparse coverage",u*4,d|p),_=k("Stereo depth and disparity",u*8,d),R=k("Stereo depth samples",g*4,d|h),E=[{buffer:b},x.createView({dimension:"2d-array"}),e.createSampler({magFilter:"linear",minFilter:"linear"}),{buffer:S},{buffer:w},{buffer:_},{buffer:R}],M=e.createShaderModule({label:"Calibrated stereo",code:`const STRIDE = ${F}u;
${dn}`});async function P(I,...N){const V=await e.createComputePipelineAsync({label:I,layout:"auto",compute:{module:M,entryPoint:I}});n.throwIfAborted();const J=e.createBindGroup({layout:V.getBindGroupLayout(0),entries:N.map(Z=>({binding:Z,resource:E[Z]}))});return(Z,H,$=1)=>{Z.setPipeline(V),Z.setBindGroup(0,J),Z.dispatchWorkgroups(H,$)}}const[T,G,j]=await q(Promise.all([P("projectSparse",0,3,4),P("matchStereo",0,1,2,5),P("selectDepth",0,1,2,4,5,6)]),n);n.throwIfAborted();const C=new Float32Array(re),L=new Uint32Array(C.buffer);C.set(vn(s),D.length*Ie);const U=e.queue;U.writeBuffer(S,0,r.buffer,r.byteOffset,r.byteLength);const Y=Math.min(l,4*D.length*f.layerBytes);let le=0,K=0,pe=0,te=0,B=0;for(let I=0;I<i.length;I++){n.throwIfAborted();const N=i[I],{columns:V,rows:J,maxDepth:Z}=N;for(let Q=0;Q<D.length;Q++){const{layer:He,upload:Et}=f.uses[I*D.length+Q],{center:_t,view:{width:he,height:Ee,camera:zt,rgba:Ye}}=N[D[Q]],ue=Q*Ie;C.set(zt,ue);for(let me=0;me<3;me++)C[ue+4*me+3]=_t[me];if(C[ue+16]=he,C[ue+17]=Ee,L[ue+18]=He,!Et)continue;const _e=he*Ee*4;K+_e>Y&&(await q(U.onSubmittedWorkDone(),n),n.throwIfAborted(),K=0,B++),U.writeTexture({texture:x,origin:[0,0,He]},Ye.buffer,{offset:Ye.byteOffset,bytesPerRow:he*4},[he,Ee]),K+=_e,pe+=_e,te++}L[re-4]=V,L[re-3]=J,L[re-2]=le,C[re-1]=Z,U.writeBuffer(b,0,C);const H=e.createCommandEncoder({label:"Stereo triplet"});H.clearBuffer(w,0,V*J*4);const $=H.beginComputePass(),W=Math.ceil(V/8),ne=Math.ceil(J/8);T($,Math.ceil(r.length/768)),G($,W,ne),j($,W,ne),$.end(),le+=V*J,I===i.length-1&&H.copyBufferToBuffer(R,0,m,0,R.size),U.submit([H.finish()])}await q(m.mapAsync(GPUMapMode.READ),n),n.throwIfAborted(),A();const O=await yn(r,i,new Float32Array(m.getMappedRange()),n);return n.throwIfAborted(),performance.measure($e,{start:a,detail:{triplets:i.length,uniquePhotos:f.uniquePhotos,uploads:te,uploadedBytes:pe,fences:B,layers:f.layers,textureBytes:f.layers*f.layerBytes}}),O}finally{m.destroy(),A()}}const ye=512,Ke="colmap-gaussian-photos",Oe="Load the registered photos with the reconstruction or provide an image mapping.";async function xn(e,s,c){async function n(a){let t=0,i=0;for(const l of e.images.values())s.isImageKnownMissing(l.name)||a(l,i++),++t%8192===0&&(await je(),c.throwIfAborted());return i}const r=[],o=await n((a,t)=>{t<ye&&r.push(a)});if(!o)throw new Error(Oe);if(o>ye){let a=0,t=0;await n((i,l)=>{l===t&&(r[a++]=i,a<ye&&(t=ae(a,o,ye)))})}return r}function Sn(e,s,c){const{promise:n,resolve:r,reject:o}=Promise.withResolvers();return e.onmessage=({data:a})=>{"error"in a?o(new Error(a.error)):r(a)},e.onmessageerror=()=>o(new Error("Unable to receive the decoded photo.")),e.onerror=a=>o(new Error(a.message||"Unable to start the photo decoder worker.")),e.postMessage(s),q(n,c)}function kn(e,s){const c=s.slice();let n=0;for(let r=0;r<e;r++)r===s[n]?n++:c.push(r);return c}async function En(e,s,c,n=ot.maxImageSize,r){const{wasmReconstruction:o,loadedFiles:a}=ze.getState(),t=At(),i=new AbortController,l=Ae([s,i.signal]);function f(){const d=ze.getState();(d.reconstruction!==e||d.loadedFiles!==a||d.wasmReconstruction!==o||Rt(o)&&o.reconstruction!==e)&&i.abort(new DOMException("Training cancelled or reconstruction changed.","AbortError"))}function u(){f(),l.throwIfAborted()}const g=ze.subscribe(f);try{let d=function(){P?.abort(),G=void 0},p=function(){K?.resolve(),K=void 0},h=function(){const B=S&&Y<m.length,O=U;for(;U<Y;){const I=B?U:S?.[U]??U;if(!w[I])break;U++,!B&&(E(U),u(),U===b?.indices.length&&!P.signal.aborted&&(T=j()))}if(U===Y&&Y<m.length)throw le;(U!==O||B)&&p()};if(u(),!e.images.size)throw new Error("Training needs registered camera poses. Load a COLMAP reconstruction.");if(!t.hasImages())throw new Error(Oe);c({stage:"Reading sparse points",completed:0,total:1});const y=await pn(e,o,l);performance.clearMeasures(Ke);const v=performance.now(),m=await xn(e,t,l),z=Math.floor(ke()/(4*m.length)),A=a?.cameraImport??a?.nativeMedia,x=!a?.videoFrames&&(A?.source.kind??t.getSourceType())==="local"?await q(qt(m,e.cameras,z,n),l):1;u();const b=r&&x>1?bn(m,y):void 0,S=b&&kn(m.length,b.indices),w=new Array(m.length),_=[],R=m.length===e.images.size?"Preparing photos":`Preparing ${m.length} of ${e.images.size} photos`,E=B=>c({stage:R,completed:B,total:m.length,splats:y.length/6});async function M(B,O){u();const{name:I,cameraId:N,qvec:V,tvec:J}=m[B],Z=e.cameras.get(N);if(!Z)throw new Error(`Registered photo “${I}” refers to missing camera ${N}. Check the reconstruction.`);const H=Ae([l,Tt(9e4)]);let $;try{const W=await q(t.getOriginalImage(I,{priority:"metric",signal:H,maxBytes:Ze,onError:Q=>{$=Q.message}}),H);if(u(),H.throwIfAborted(),!W)throw new Error($??Oe);if(W.size>Ze)throw new Error("Photo exceeds 64 MiB. Downsample it without cropping.");const ne=_[O]??=new Worker(new URL("/v0.26.1/assets/trainingPhoto.worker-JxYj-VhB.js",import.meta.url),{type:"module",name:"training-photos"});return await Sn(ne,{file:W,camera:Z,qvec:V,tvec:J,maxPixels:z,maxImageSize:n},H)}catch(W){u();const ne=H.aborted?"Reading the photo timed out. Check the photo source.":W instanceof Error?W.message:String(W);throw new Error(`Cannot prepare registered photo “${I}”. ${ne}`,{cause:W})}}const P=b&&new AbortController;let T,G;async function j(){const B=Ae([l,P.signal]);try{const O=await q(r,B);B.throwIfAborted();const I=await b.run(O,N=>w[N],B);B.aborted||(G=I)}catch(O){B.aborted||i.abort(O)}}const C=x===1?1:2*x;let L=0,U=0,Y=m.length,le,K;async function pe(B){for(;L<m.length;){const O=S?.[L]??L;if(O>=Y)return;if((Y<m.length?O:L)>=U+C){await(K??=Promise.withResolvers()).promise,u();continue}L++;try{const N=await M(O,B);w[O]=N,b&&!gt(N)&&d()}catch(N){u(),O<Y&&(b&&Y===m.length&&(L=Math.max(L,b.indices.length),U=0),Y=O,le=N),d(),_[B]?.terminate(),_[B]=void 0}u(),h()}}E(0);try{await Promise.all(Array.from({length:x},(I,N)=>pe(N))),u();let B=0,O=0;for(const I of w)I.width*I.height>B*O&&(B=I.width,O=I.height);performance.measure(Ke,{start:v,detail:{workers:_.length,views:w.length,width:B,height:O}})}finally{p();for(const B of _)B?.terminate()}const te={seeds:y,extent:b?.extent??hn(y,w),views:w};if(!r)return te;if(!G&&(c({stage:"Matching stereo views",completed:0,total:1,splats:y.length/6}),u(),T&&await q(T,l),u(),!G)){const B=await q(r,l);u(),G=await q(wn(B,te,l),l)}return u(),Object.assign(te,G)}finally{g(),i.abort()}}const _n=`struct FilterCamera {
  rowX: vec4f,
  rowY: vec4f,
  rowZ: vec4f,
  slopes: vec4f,
}

override sigmaPerDepth: f32;
@group(0) @binding(0) var<storage, read> cameras: array<FilterCamera>;
@group(0) @binding(1) var<storage, read_write> params: array<Gaussian>;
@group(0) @binding(2) var<uniform> frame: Frame;

@compute @workgroup_size(PROJECTION_GROUP)
fn smoothGaussians(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= frame.count) { return; }
  let point = vec4f(params[id.x].position.xyz, 1.0);
  // Every lane in a wave visits the same camera. Reject worse depths before
  // checking its frustum; an unseen splat needs no smoothing.
  var nearest = 0.0;
  for (var i = 0u; i < arrayLength(&cameras); i++) {
    let z = dot(cameras[i].rowZ, point);
    if (z <= 0.2 || (nearest > 0.0 && z >= nearest)) { continue; }
    let xy = vec2f(dot(cameras[i].rowX, point), dot(cameras[i].rowY, point));
    let bounds = z * cameras[i].slopes;
    if (all(xy >= bounds.xy) && all(xy <= bounds.zw)) { nearest = z; }
  }
  params[id.x].scale.w = nearest * sigmaPerDepth;
}
`,Qe=16;async function zn({device:e,frame:s,params:c,createBuffer:n},r){const o=n({label:"Training camera frusta",size:r.length*Qe*4,usage:GPUBufferUsage.STORAGE,mappedAtCreation:!0}),a=new Float32Array(o.getMappedRange());let t=0;for(let u=0;u<r.length;u++){const{camera:g,width:d,height:p}=r[u],h=Qe*u;for(let A=0;A<12;A++)a[h+A]=g[A];const y=g[12],v=g[13],m=g[14],z=g[15];t=Math.max(t,y),a[h+12]=(-.15*d-m)/y,a[h+13]=(-.15*p-z)/v,a[h+14]=(1.15*d-m)/y,a[h+15]=(1.15*p-z)/v}o.unmap();const i="3D Gaussian camera filter",l=await e.createComputePipelineAsync({label:i,layout:"auto",compute:{module:e.createShaderModule({label:i,code:`${ce}
${_n}`}),entryPoint:"smoothGaussians",constants:{sigmaPerDepth:Math.sqrt(.2)/t}}}),f=e.createBindGroup({label:i,layout:l.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:o}},{binding:1,resource:{buffer:c}},{binding:2,resource:{buffer:s}}]});return(u,g)=>{const d=u.beginComputePass({label:i});d.setPipeline(l),d.setBindGroup(0,f),fe(d,g),d.end()}}async function An(e,s,c,n,r=!1){if(c.throwIfAborted(),e.length<=4096*6||typeof Worker>"u")return Zt(e,s,n);const o=new Worker(new URL("/v0.26.1/assets/seed.worker-BdvS-6nU.js",import.meta.url),{type:"module",name:"gaussian-seeds"});try{const{promise:a,resolve:t,reject:i}=Promise.withResolvers();o.onmessage=({data:f})=>t(f),o.onerror=f=>i(new Error(f.message||"Could not initialize Gaussians.")),o.onmessageerror=()=>i(new Error("Could not receive Gaussian seeds."));const l=[];return r&&(e.buffer instanceof ArrayBuffer&&l.push(e.buffer),n?.buffer instanceof ArrayBuffer&&l.push(n.buffer)),o.postMessage({seeds:e,extent:s,stereoRadii:n},l),await q(a,c)}finally{o.terminate()}}const et=Math.floor(8*1024*1024/oe);function Tn({device:e,params:s,bands:c},n,r,o){const a=e.createCommandEncoder({label:"Read Gaussian parameter planes"}),t=o*ie;return a.copyBufferToBuffer(s,r*ie,n,0,t),a.copyBufferToBuffer(c,r*se,n,t,o*se),e.queue.submit([a.finish()]),n.mapAsync(GPUMapMode.READ,0,o*oe)}async function Rn(e,s,c){if(c.throwIfAborted(),!Number.isInteger(s)||s<1||s*ie>e.params.size||s*se>e.bands.size)throw new Error("Invalid Gaussian count for PLY export.");const n=Math.min(s,et)*oe,r=e.device.createBuffer({label:"Gaussian PLY readback",size:n,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ});async function o(t){const i=Math.min(et,s-t);return await Tn(e,r,t,i),i}let a;try{let t=await q(o(0),c);c.throwIfAborted(),a=new Worker(new URL("/v0.26.1/assets/plyExport.worker-Wipxed5w.js",import.meta.url),{type:"module",name:"gaussian-ply"});let i=new ArrayBuffer(n),l=0;for(;;){const f=t*oe,u=new Float32Array(i,0,f/4);u.set(new Float32Array(r.getMappedRange(0,f))),r.unmap(),l+=t;const g=l===s,{promise:d,resolve:p,reject:h}=Promise.withResolvers();a.onmessage=({data:m})=>p(m),a.onerror=m=>{m.preventDefault(),h(new Error(m.message||"Could not encode Gaussian PLY."))},a.onmessageerror=()=>h(new Error("Could not receive Gaussian PLY.")),a.postMessage({params:u,final:g},[i]);const[y,v]=await q(Promise.all([d,g?0:o(l)]),c);if(c.throwIfAborted(),y instanceof File)return y;i=y,t=v}}finally{a?.terminate(),r.destroy()}}const Pn=`// The viewer reads four vec4s per Gaussian, then a separate tightly packed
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

@compute @workgroup_size(PREVIEW_GROUP)
fn packPreview(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= arrayLength(&params)) { return; }
  let g = params[i];

  // Bake only the world-space mip filter, as in the final PLY. The viewer
  // applies its own screen-space blur and corresponding opacity correction.
  let s = exp(g.scale.xyz);
  let sigma = sqrt(s * s + vec3f(g.scale.w * g.scale.w));
  let ratio = s / sigma;
  let alpha = (ratio.x * ratio.y * ratio.z) / (1.0 + exp(-g.position.w));
  let dc = (g.color.xyz - vec3f(0.5)) / SH_C0;
  splats[i] = ViewerGaussian(vec4f(g.position.xyz, alpha), vec4f(sigma, 0.0),
                            normalize(g.rotation), vec4f(dc, 0.0));

  // Strip the training padding without introducing WGSL's vec3 array stride.
  let b = bands[i];
  sh[i][0] = vec4f(b.sh1.xyz, b.sh2.x);
  sh[i][1] = vec4f(b.sh2.yz, b.sh3.xy);
  sh[i][2] = vec4f(b.sh3.z, b.sh4.xyz);
  sh[i][3] = vec4f(b.sh5.xyz, b.sh6.x);
  sh[i][4] = vec4f(b.sh6.yz, b.sh7.xy);
  sh[i][5] = vec4f(b.sh7.z, b.sh8.xyz);
}
`,tt=128;function Bn({seeds:e,extent:s}){const c=[1/0,1/0,1/0],n=[-1/0,-1/0,-1/0];for(let t=0;t<e.length;t+=6)for(let i=0;i<3;i++){const l=e[t+i];c[i]=Math.min(c[i],l),n[i]=Math.max(n[i],l)}const r=[0,0,0],o=s*.1;let a=0;for(let t=0;t<3;t++)r[t]=(c[t]+n[t])*.5,c[t]-=o,n[t]+=o,a=Math.max(a,n[t]-c[t]);return{min:c,max:n,center:r,size:a}}async function Mn(e,s,c){const{device:n,params:r,bands:o}=e;c.throwIfAborted();const a=Pt({count:e.capacity,shDegree:Ge});Bt(n,a);const t="Gaussian training preview",i=await n.createComputePipelineAsync({label:t,layout:"auto",compute:{module:n.createShaderModule({label:t,code:`${ce}
const PREVIEW_GROUP = ${tt}u;
${Pn}`}),entryPoint:"packPreview"}});c.throwIfAborted();const l=`training:${crypto.randomUUID()}`,f=n.createBuffer({label:"Preview Gaussians",size:a.gaussianBufferBytes,usage:GPUBufferUsage.STORAGE});let u;try{u=n.createBuffer({label:"Preview SH2",size:a.shBufferBytes,usage:GPUBufferUsage.STORAGE})}catch(h){throw f.destroy(),h}const g=new Mt({sceneId:l,device:n,shDegree:Ge,bounds:s,gaussianBuffer:f,shBuffer:u},c);let d;function p(h,y){c.throwIfAborted(),(!d||g.scene?.count!==h)&&(d=n.createBindGroup({label:t,layout:i.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:r,size:h*ie}},{binding:1,resource:{buffer:o,size:h*se}},{binding:2,resource:{buffer:f}},{binding:3,resource:{buffer:u}}]}));const v=n.createCommandEncoder({label:t}),m=v.beginComputePass({label:t});m.setPipeline(i),m.setBindGroup(0,d),m.dispatchWorkgroups(Math.ceil(h/tt)),m.end(),n.queue.submit([v.finish()]),g.publish(h,y)}return{pack:p,retain:g.retain,dispose:g.dispose}}const yt=`// Each u32 stores the high halves of two floats: first moment in bits
// 31..16, second in 15..0. Arithmetic, parameters and gradients stay f32.
struct Moments {
  position: vec4u,
  scale: vec4u,
  rotation: vec4u,
  color: vec4u,
}

struct BandMoments {
  sh1: vec4u,
  sh2: vec4u,
  sh3: vec4u,
  sh4: vec4u,
  sh5: vec4u,
  sh6: vec4u,
  sh7: vec4u,
  sh8: vec4u,
}

struct History {
  absGradient: f32,
  views: u32,
  blend: f32,
  updates: u32, // last materialized global Adam step; zero for fresh moments
  total: u32,
  high: u32,
  low: u32,
  pad: u32,
  eta: vec3f,
  reserved: f32,
}

// Same 16 words as raster's atomic Gradient. Only raster needs atomics;
// projection and Adam can clear and load the record in aligned vectors.
struct PackedGradient {
  centerConic: vec4i, // center.xy, conic.xy
  conicRgb: vec4i,    // conic.z, rgb
  peakStats: vec4i,   // peak, abs(center.xy), blend
  carries: vec4i,     // one signed carry triple per three low words
}

@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var<storage, read_write> gaussians: array<Gaussian>;
@group(0) @binding(2) var<storage, read_write> projected: array<Projected>;
@group(0) @binding(3) var<storage, read_write> derivatives: array<PackedGradient>;
@group(0) @binding(4) var<storage, read_write> moments: array<Moments>;
@group(0) @binding(5) var<storage, read_write> history: array<History>;
@group(0) @binding(13) var<storage, read_write> bands: array<Bands>;
@group(0) @binding(14) var<storage, read_write> bandMoments: array<BandMoments>;

const SH_C0 = 0.2820947918;
const SH_C1 = 0.4886025119;
const SH_XY = 1.0925484306;
const SH_ZZ = 0.3153915653;
const SH1_START = 500u;
const SH2_START = 1000u;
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
fn appearance(i: u32) -> Appearance {
  var a: Appearance;
  a.rgb = gaussians[i].color.xyz;
  if (frame.step < SH1_START) { return a; }

  let ray = cameraToPoint(gaussians[i].position.xyz);
  a.invDistance = inverseSqrt(dot(ray, ray));
  let n = ray * a.invDistance;
  a.direction = n;
  let b = SH_C1 * vec3f(-n.y, n.z, -n.x);
  a.band1 = b;
  a.rgb += b.x * bands[i].sh1.xyz + b.y * bands[i].sh2.xyz + b.z * bands[i].sh3.xyz;
  if (frame.step < SH2_START) { return a; }

  let c = vec4f(SH_XY * n.x * n.y, -SH_XY * n.y * n.z,
                SH_ZZ * (3.0 * n.z * n.z - 1.0), -SH_XY * n.x * n.z);
  a.band2 = c;
  a.last = (0.5 * SH_XY) * (n.x * n.x - n.y * n.y);
  a.rgb += c.x * bands[i].sh4.xyz + c.y * bands[i].sh5.xyz
    + c.z * bands[i].sh6.xyz + c.w * bands[i].sh7.xyz + a.last * bands[i].sh8.xyz;
  return a;
}

// The same coefficients also move the mean through the normalized ray.
fn viewGradient(i: u32, a: Appearance, dc: vec3f) -> vec3f {
  let n = a.direction;
  var dn = SH_C1 * vec3f(-dot(dc, bands[i].sh3.xyz),
                         -dot(dc, bands[i].sh1.xyz), dot(dc, bands[i].sh2.xyz));
  if (frame.step >= SH2_START) {
    let xy = dot(dc, bands[i].sh4.xyz);
    let yz = dot(dc, bands[i].sh5.xyz);
    let zz = dot(dc, bands[i].sh6.xyz);
    let xz = dot(dc, bands[i].sh7.xyz);
    let diff = dot(dc, bands[i].sh8.xyz);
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
  let sigma = sqrt(s * s + vec3f(scale.w * scale.w));
  let u = (j.u * r) * sigma;
  let v = (j.v * r) * sigma;
  let area = cross(u, v);
  let det = dot(area, area);
  let raw = vec3f(dot(u, u), dot(u, v), dot(v, v));
  let cov = raw + vec3f(PIXEL_VARIANCE, 0.0, PIXEL_VARIANCE);
  let blurredDet = det + PIXEL_VARIANCE * (raw.x + raw.z + PIXEL_VARIANCE);
  return Footprint(sigma, s / sigma, u, v, area, det, cov, blurredDet);
}

@compute @workgroup_size(PROJECTION_GROUP)
fn projectGaussians(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= frame.count) { return; }
  let p = gaussians[i].position;
  let point = vec4f(p.xyz, 1.0);
  let z = dot(frame.row2, point);
  // Match the viewer's near plane and 1.2 NDC cull margin.
  if (z < 0.1) {
    projected[i].center.z = 0.0;
    return;
  }
  let invZ = 1.0 / z;
  let ray = vec2f(dot(frame.row0, point), dot(frame.row1, point)) * invZ;
  let center = frame.intrinsics.xy * ray + frame.intrinsics.zw;
  let size = vec2f(f32(frame.width), f32(frame.height));
  if (any(abs(center - 0.5 * size) > 0.6 * size) || p.w < -5.5373343) {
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
  let alpha = opacity(p.w) * mass * sqrt(shape.det / shape.blurredDet);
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
  let conic = vec3f(cov.z, -cov.y, cov.x) / shape.blurredDet;
  let rgb = clamp(appearance(i).rgb, vec3f(0.0), vec3f(1.0));
  projected[i] = Projected(vec4f(center, z, radius.x), vec4f(conic, radius.y), vec4f(rgb, alpha));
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
  let l = cholesky(p.conic.xyz);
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
  let mip = vec3f(g.scale.w) / shape.sigma;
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

// Exponential decay uses zero-based progress. Bias correction and the
// cosine ramp use the global one-based clock, never a splat's hit count.
fn adamRates(t: f32, weight: f32) -> AdamRates {
  let progress = (t - 1.0) / f32(frame.steps);
  let ramp = shortRamp(u32(round(t)), frame.steps);
  let root = sqrt(1.0 - pow(0.999, t));
  let bias = weight * root / (1.0 - pow(0.9, t));
  let shape = bias * pow(0.08, ramp);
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

struct Coast {
  decayM: f32,
  decayV: f32,
  floorFactor: f32,
  rates: AdamRates,
}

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
  return Coast(decayM, decayV, 0.999 * invRoot * invRoot, rates);
}

struct AdamState {
  value: vec4f,
  m: vec4f,
  v: vec4f,
}

fn coast(value: vec4f, packed: vec4u, missed: Coast, rate: vec4f, vFloor: f32) -> AdamState {
  var x = value;
  var m = bitcast<vec4f>(packed & vec4u(0xffff0000u));
  var v = bitcast<vec4f>(packed << vec4u(16u));
  if (missed.decayM != 0.0) {
    let variance = max(v, vec4f(vFloor * missed.floorFactor));
    x -= rate * m / (sqrt(variance) + vec4f(missed.rates.epsilon));
    m *= missed.decayM;
    v *= missed.decayV;
  }
  return AdamState(x, m, max(v, vec4f(vFloor)));
}

fn adam(state: AdamState, grad: vec4f, rate: vec4f, seed: u32, epsilon: f32) -> AdamStep {
  let m = 0.9 * state.m + 0.1 * grad;
  let v = 0.999 * state.v + 0.001 * grad * grad;
  let delta = rate * m / (sqrt(v) + vec4f(epsilon));
  return AdamStep(state.value - delta, packMoments(m, v, seed));
}

fn adamBand(value: vec4f, grad: vec4f, packed: vec4u, rates: AdamRates, missed: Coast,
            seed: u32, vFloor: f32) -> AdamStep {
  let state = coast(value, packed, missed, vec4f(missed.rates.rest), vFloor);
  return adam(state, grad, vec4f(rates.rest), seed, rates.epsilon);
}

fn updateBands(i: u32, a: Appearance, dc: vec4f, rates: AdamRates, missed: Coast, seed: u32) {
  // Apply the SH second-moment floor on load, so never-hit splats need
  // no initialization or writes while a newly active band remains zero.
  let v1 = select(0.0, 1e-15, frame.step > SH1_START);
  let b = a.band1;
  let sh1 = adamBand(bands[i].sh1, b.x * dc, bandMoments[i].sh1, rates, missed, seed + 16u, v1);
  let sh2 = adamBand(bands[i].sh2, b.y * dc, bandMoments[i].sh2, rates, missed, seed + 20u, v1);
  let sh3 = adamBand(bands[i].sh3, b.z * dc, bandMoments[i].sh3, rates, missed, seed + 24u, v1);
  bands[i].sh1 = sh1.value;
  bands[i].sh2 = sh2.value;
  bands[i].sh3 = sh3.value;
  bandMoments[i].sh1 = sh1.packed;
  bandMoments[i].sh2 = sh2.packed;
  bandMoments[i].sh3 = sh3.packed;
  if (frame.step < SH2_START) { return; }

  let v2 = select(0.0, 1e-15, frame.step > SH2_START);
  let c = a.band2;
  let sh4 = adamBand(bands[i].sh4, c.x * dc, bandMoments[i].sh4, rates, missed, seed + 28u, v2);
  let sh5 = adamBand(bands[i].sh5, c.y * dc, bandMoments[i].sh5, rates, missed, seed + 32u, v2);
  let sh6 = adamBand(bands[i].sh6, c.z * dc, bandMoments[i].sh6, rates, missed, seed + 36u, v2);
  let sh7 = adamBand(bands[i].sh7, c.w * dc, bandMoments[i].sh7, rates, missed, seed + 40u, v2);
  let sh8 = adamBand(bands[i].sh8, a.last * dc, bandMoments[i].sh8, rates, missed, seed + 44u, v2);
  bands[i].sh4 = sh4.value;
  bands[i].sh5 = sh5.value;
  bands[i].sh6 = sh6.value;
  bands[i].sh7 = sh7.value;
  bands[i].sh8 = sh8.value;
  bandMoments[i].sh4 = sh4.packed;
  bandMoments[i].sh5 = sh5.packed;
  bandMoments[i].sh6 = sh6.packed;
  bandMoments[i].sh7 = sh7.packed;
  bandMoments[i].sh8 = sh8.packed;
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
  if (frame.step > BLEND_PRUNE_FROM - DENSIFY_EVERY && stats.z != 0.0) {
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
    if (frame.step <= DENSIFY_TO) {
      recordObservation(i, vec4i(d.peakStats.yzw, d.carries.w));
    }
    // Test all nine low words AND their three signed carry triples before
    // touching cold history, model or moment records.
    observed = any((d.centerConic | d.conicRgb | vec4i(d.peakStats.x, d.carries.xyz)) != vec4i(0));
  }
  // Keep the first window dense while Adam's bias correction changes rapidly.
  // Materialize every live trajectory before growth, resets, Mip refreshes and export.
  let flush = frame.step <= DENSIFY_EVERY || frame.step % DENSIFY_EVERY == 0u || frame.step == frame.steps;
  if (!observed && !flush) { return; }
  let previous = history[i].updates;
  if (!observed && previous == 0u) { return; }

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

  var geometry: GeometryGradient;
  var dLogit = 0.0;
  if (hasShape) {
    let p = projected[i];
    let dLogPeak = peak * unit * p.color.w;
    geometry = geometryGradient(gaussians[i], p, center * unit, conic * unit, dLogPeak);
    dLogit = dLogPeak * (1.0 - opacity(gaussians[i].position.w));
  }

  var a: Appearance;
  var dc: vec3f;
  if (hasColor) {
    a = appearance(i);
    let dRgb = rgb * unit;
    dc = select(vec3f(0.0), dRgb, (a.rgb >= vec3f(0.0)) & (a.rgb <= vec3f(1.0)));
    if (frame.step >= SH1_START) {
      geometry.position += viewGradient(i, a, dc);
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
  let missed = missedSteps(previous);
  history[i].updates = frame.step;
  // Keep stochastic rounding indexed by the original interleaved parameter order.
  let seed = frame.step * 0x9e3779b9u + i * 48u;
  let position = coast(gaussians[i].position, moments[i].position, missed,
    vec4f(vec3f(missed.rates.position), missed.rates.opacity), 0.0);
  let pos = adam(position, vec4f(geometry.position, dLogit),
    vec4f(vec3f(rates.position), rates.opacity), seed, rates.epsilon);
  gaussians[i].position = pos.value;
  moments[i].position = pos.packed;

  var logs = coast(gaussians[i].scale, moments[i].scale, missed, vec4f(missed.rates.scale), 0.0);
  let lo = vec3f(rates.bounds.x);
  let hi = vec3f(rates.bounds.y);
  if (missed.decayM != 0.0) { logs.value = vec4f(clamp(logs.value.xyz, lo, hi), logs.value.w); }
  let scale = adam(logs, vec4f(geometry.scale, 0.0), vec4f(rates.scale), seed + 4u, rates.epsilon);
  gaussians[i].scale = vec4f(clamp(scale.value.xyz, lo, hi), gaussians[i].scale.w);
  moments[i].scale = scale.packed;

  var q = coast(gaussians[i].rotation, moments[i].rotation, missed, vec4f(missed.rates.rotation), 0.0);
  if (missed.decayM != 0.0) { q.value = normalize(q.value); }
  let rot = adam(q, geometry.rotation, vec4f(rates.rotation), seed + 8u, rates.epsilon);
  gaussians[i].rotation = normalize(rot.value);
  moments[i].rotation = rot.packed;

  // Adam's DC moments live in SH0 space. Apply C0 to both its incoming
  // derivative and its outgoing step to keep the parameter in direct RGB.
  let colorGrad = vec4f(dc, 0.0);
  let dcState = coast(gaussians[i].color, moments[i].color, missed, vec4f(missed.rates.color), 0.0);
  let color = adam(dcState, SH_C0 * colorGrad, vec4f(rates.color), seed + 12u, rates.epsilon);
  gaussians[i].color = color.value;
  moments[i].color = color.packed;
  if (frame.step >= SH1_START) { updateBands(i, a, colorGrad, rates, missed, seed); }
}
`,Gn=`struct Growth {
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
  moments[i].position.w = 0u;
}

// The leading three mantissa bits give eight bins per octave. An upgrade
// doubles the family size, reducing evidence per child by exactly eight bins.
// Eligible evidence is >= 1, so even the third upgrade stays above bin zero.
fn upgradeBin(priority: u32, level: u32) -> u32 {
  return min(SCORE_BINS - 1u, priority - 8u * (level + 1u));
}

@compute @workgroup_size(PROJECTION_GROUP)
fn classifyGaussians(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= frame.count) { return; }
  let stats = history[i];
  let onStructure = frame.step % STRUCTURE_EVERY == 0u;
  let scale = gaussians[i].scale.xyz;
  let largest = exp(max(scale.x, max(scale.y, scale.z)));
  let floorAlpha = select(0.005, 0.1, onStructure);
  let afterReset = frame.step > RESET_EVERY;
  let resetWindow = afterReset && frame.step % RESET_EVERY <= DENSIFY_EVERY;
  let underweight = frame.step >= BLEND_PRUNE_FROM && !resetWindow
    && stats.views > 0u && stats.blend < 0.25 * f32(stats.views);
  let oversized = !onStructure && afterReset && largest > frame.extent;
  let overresolved = onStructure && stats.total > 0u && stats.low * 5u > stats.total * 4u;
  if (gaussians[i].position.w < log(floorAlpha / (1.0 - floorAlpha))
      || underweight || oversized || overresolved) {
    atomicAdd(&growth.pruned, 1u);
    candidates[i].action = PRUNE;
    return;
  }

  let average = stats.absGradient / f32(max(1u, stats.views));
  let threshold = select(0.00060, 1e-5, onStructure);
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
      let split = vec3u(stats.eta > vec3f(1.0));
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

  c.priority = (bitcast<u32>(average / threshold) >> 20u) - (127u - 16u) * 8u;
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
    var best = atomicLoad(&growth.survivor);
    loop {
      let other = gaussians[best].position.w;
      if (other > value || (other == value && best <= i)) { break; }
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
  bands[dst] = bands[i];
  moments[dst] = moments[i];
  bandMoments[dst] = bandMoments[i];
  history[dst] = history[i];
  candidates[dst] = candidates[i];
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

fn newGaussian(dst: u32, parent: u32, child: Gaussian) {
  gaussians[dst] = child;
  if (dst != parent) { bands[dst] = bands[parent]; }
  moments[dst] = Moments();
  bandMoments[dst] = BandMoments();
  history[dst] = History();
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

  let onStructure = frame.step % STRUCTURE_EVERY == 0u;
  if (onStructure) {
    // All children inherit their parent's opacity, including this 0.8 cap.
    gaussians[i].position.w = min(gaussians[i].position.w, log(4.0));
    moments[i].position.w = 0u;
  }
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
      newGaussian(dst, i, gaussians[i]);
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
  if (c.action == JITTER) {
    g.scale = vec4f(g.scale.xyz - vec3f(log(1.6)), g.scale.w);
    g.position = vec4f(center + rotation * (sigma * splitNoise(c.seed)), g.position.w);
    newGaussian(i, i, g);
    g.position = vec4f(center + rotation * (sigma * splitNoise(c.seed + 1u)), g.position.w);
    newGaussian(tail, i, g);
    return;
  }

  // Binary splits halve sigma and place children at ±sqrt(3)/2 sigma,
  // preserving the parent's covariance along every admitted axis.
  let mask = splitAxes(history[i].eta, granted);
  g.scale = vec4f(g.scale.xyz - vec3f(mask) * log(2.0), g.scale.w);
  let offset = sigma * 0.8660254037844386;
  for (var j = 0u; j < size; j++) {
    let bits = vec3u(j, j >> mask.x, j >> (mask.x + mask.y)) & mask;
    let direction = 2.0 * vec3f(bits) - vec3f(mask);
    g.position = vec4f(center + rotation * (offset * direction), g.position.w);
    newGaussian(select(i, tail + j - 1u, j != 0u), i, g);
  }
}
`,nt=256;function Re(e){return(s,c,n)=>{const r=s.beginComputePass(n);e(r,c),r.end()}}async function Cn(e){const{device:s,capacity:c,frame:n,params:r,projected:o,gradients:a}=e,t=s.createShaderModule({label:"Gaussian projection, Adam and density control",code:`${ce}
      const SCORE_BINS = ${nt}u;
      ${yt}
      ${Gn}`}),i=e.createBuffer({label:"Gaussian packed Adam moments",size:c*ie,usage:GPUBufferUsage.STORAGE}),l=e.createBuffer({label:"Gaussian SH packed Adam moments",size:c*se,usage:GPUBufferUsage.STORAGE}),f=e.createBuffer({label:"Gaussian optimization and growth history",size:c*48,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST}),u=e.createBuffer({label:"Gaussian growth counts and score histogram",size:(6+nt*3)*4,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST}),g={0:n,1:r,2:o,3:a,4:i,5:f,6:u,7:o,8:a,9:e.stats,13:e.bands,14:l};async function d(b,...S){const w=await s.createComputePipelineAsync({label:b,layout:"auto",compute:{module:t,entryPoint:b}}),_=s.createBindGroup({layout:w.getBindGroupLayout(0),entries:S.map(R=>({binding:R,resource:{buffer:g[R]}}))});return(R,E)=>{R.setPipeline(w),R.setBindGroup(0,_),E===void 0?R.dispatchWorkgroups(1):fe(R,E)}}const[p,h,y,v,m,z,A,k,x]=await Promise.all([d("projectGaussians",0,1,2,3,13),d("updateGaussians",0,1,2,3,4,5,13,14),d("resetOpacity",0,1,4),d("classifyGaussians",0,1,5,6,7),d("budgetGrowth",0,6),d("collectVacancies",0,1,6,7,8),d("compactGaussians",0,1,4,5,6,7,8,13,14),d("splitGaussians",0,1,4,5,6,7,13,14),d("publishGrowth",0,6,9)]);return{project:Re(p),update:Re(h),reset:Re(y),history:f,grow(b,S){b.clearBuffer(u);const w=b.beginComputePass();return v(w,S),m(w),z(w,S),A(w,S),k(w,S),x(w),w.end(),b.copyBufferToBuffer(e.stats,X-4,n,n.size-4,4),e.stats}}}const In=`struct TileCursors {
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
fn overlapsTile(lo: vec2f, hi: vec2f, q: vec3f, slopes: vec2f, limit: f32) -> bool {
  let edge = clamp(vec2f(0.0), lo, hi);
  let along = clamp(slopes * edge.yx, lo, hi);
  let x = vec2f(edge.x, along.x);
  let y = vec2f(along.y, edge.y);
  let diagonal = q.x * x * x + q.z * y * y;
  let distanceSq = diagonal + 2.0 * q.y * x * y;
  // Conservative at the support boundary, including cancellation in thin ellipses.
  return any(distanceSq <= vec2f(limit) + 0.000004 * diagonal);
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

// Scratch holds full depth bits and [first tile:22 | log2 row stride:2 | hits:8].
// The photo sample limit bounds tile count below 2^20, leaving this tag free.
const WIDE_TAG = 0xffffffffu;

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
  if (all(first == last)) {
    atomicAdd(&cursors.positions[base], 1u);
    return vec2u(depth, (base << 10u) | 1u);
  }
  let slopes = -g.conic.yy / g.conic.xz;
  let limit = 2.0 * log(255.0 * g.color.w) + 0.0001;
  let extent = last - first + vec2u(1u);
  let f = Footprint(vec2u(depth, id), first, extent, center, g.conic.xyz, limit, slopes);
  if (extent.x * extent.y > 8u) {
    wide[atomicAdd(&wideCount, 1u)] = f;
    return vec2u(0u, WIDE_TAG);
  }
  // Rounding the row stride up to a power of two still fits eight bits
  // (e.g. 3x2 becomes 4x2) and avoids integer division on scatter.
  let shift = 32u - countLeadingZeros(extent.x - 1u);
  var hits = 0u;
  for (var y = first.y; y <= last.y; y++) {
    var bit = 1u << ((y - first.y) << shift);
    for (var x = first.x; x <= last.x; x++) {
      if (testTile(f, vec2u(x, y), size)) {
        atomicAdd(&cursors.positions[y * columns + x], 1u);
        hits |= bit;
      }
      bit <<= 1u;
    }
  }
  return vec2u(depth, (base << 10u) | (shift << 8u) | hits);
}

fn visitSplat(id: u32, size: vec2f, columns: u32, emit: bool) {
  if (emit) {
    let cached = scratch[id];
    if (cached.y != WIDE_TAG) {
      let base = cached.y >> 10u;
      let shift = (cached.y >> 8u) & 3u;
      let rowMask = (1u << shift) - 1u;
      var hits = cached.y & 255u;
      while (hits != 0u) {
        let bit = firstTrailingBit(hits);
        let tile = base + (bit >> shift) * columns + (bit & rowMask);
        visitTile(tile, vec2u(cached.x, id), true);
        hits &= hits - 1u;
      }
      return;
    }
  }
  let coverage = countOrDefer(id, size, columns);
  if (!emit) { scratch[id] = coverage; }
}

// Only wide boxes repeat the intersection test. Both passes use the same
// compiled team path so their counts agree even at the support boundary.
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
  for (var j = lane / TEAM_SIZE; j < count; j += GROUP_SIZE / TEAM_SIZE) {
    let f = wide[j];
    let n = f.extent.x * f.extent.y;
    for (var i = lane % TEAM_SIZE; i < n; i += TEAM_SIZE) {
      let y = i / f.extent.x;
      let x = i - y * f.extent.x;
      let tile = f.first + vec2u(x, y);
      if (testTile(f, tile, size)) {
        visitTile(tile.y * columns + tile.x, f.key, emit);
      }
    }
  }
}

// ceil(log2(ceil(n / RUN_SIZE))) for n >= 1.
fn mergeLevels(n: u32) -> u32 {
  return 32u - countLeadingZeros((n - 1u) / RUN_SIZE);
}

var<workgroup> sums: array<u32, 2u * GROUP_SIZE>;
var<workgroup> runCounts: array<atomic<u32>, LEVELS>;
var<workgroup> runHeads: array<atomic<u32>, LEVELS>;

@compute @workgroup_size(GROUP_SIZE)
fn allocateTiles(@builtin(local_invocation_index) lane: u32) {
  // At most 80 x 80 tiles. Scan one subtotal per lane in a single workgroup.
  let tiles = ((frame.width + 15u) / 16u) * ((frame.height + 15u) / 16u);
  let batch = (tiles + GROUP_SIZE - 1u) / GROUP_SIZE;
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
  let lanes = min(tiles, GROUP_SIZE);
  for (var stride = 1u; stride < lanes; stride *= 2u) {
    // Subtotals fit in u32, but a whole frame of huge splats can wrap it.
    if (lane >= stride) {
      inclusive = min(inclusive + sums[bank + lane - stride], MAX_PAIRS + 1u);
    }
    bank = GROUP_SIZE - bank;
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
`,Un=`var<workgroup> currentJob: SortJob;
var<workgroup> keys: array<vec2u, 2u * RUN_SIZE>;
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

fn orderedPair(a: vec2u, b: vec2u) -> vec4u {
  return select(vec4u(a, b), vec4u(b, a), earlier(b, a));
}

const_assert RUN_SIZE == 4u * GROUP_SIZE;

@compute @workgroup_size(GROUP_SIZE)
fn sortRuns(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_index) lane: u32) {
  let job = loadJob(group.x, lane);
  let start = job.start + job.offset;
  let n = min(job.length - job.offset, RUN_SIZE);
  let base = 4u * lane;
  if (base < n) {
    // Read four coalesced rows. Only the last lane can have a partial
    // quartet; its padding sorts beyond n and never enters a merge.
    let stride = n / 4u;
    var a: vec2u;
    var b = vec2u(0xffffffffu);
    var c = b;
    var d = b;
    if (lane < stride) {
      let src = start + lane;
      a = pairs[src];
      b = pairs[src + stride];
      c = pairs[src + 2u * stride];
      d = pairs[src + 3u * stride];
    } else {
      a = pairs[start + base];
      if (base + 1u < n) { b = pairs[start + base + 1u]; }
      if (base + 2u < n) { c = pairs[start + base + 2u]; }
    }

    let ab = orderedPair(a, b);
    let cd = orderedPair(c, d);
    let low = orderedPair(ab.xy, cd.xy);
    let high = orderedPair(ab.zw, cd.zw);
    let middle = orderedPair(low.zw, high.xy);
    keys[base] = low.xy;
    keys[base + 1u] = middle.xy;
    keys[base + 2u] = middle.zw;
    keys[base + 3u] = high.zw;
  }
  workgroupBarrier();
  var bank = 0u;
  for (var width = 4u; width < n; width *= 2u) {
    let next = RUN_SIZE - bank;
    let span = 2u * width;
    for (var i = lane; i < n; i += GROUP_SIZE) {
      let first = i & ~(span - 1u);
      let size = min(n - first, span);
      let key = keys[bank + i];
      let rank = mergedRank(key, bank + first, i - first, min(width, size), size);
      keys[next + first + rank] = key;
    }
    workgroupBarrier();
    bank = next;
  }
  // Choose the first bank per tile so every tile finishes in pairs without a copy.
  let toScratch = (mergeLevels(job.length) & 1u) != 0u;
  for (var i = lane; i < n; i += GROUP_SIZE) {
    storeKey(start + i, keys[bank + i], toScratch);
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

@compute @workgroup_size(GROUP_SIZE)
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
  for (var i = lane; i < n; i += GROUP_SIZE) {
    let src = select(b + i - aCount, a + i, i < aCount);
    keys[i] = readKey(start + src, fromScratch);
  }
  workgroupBarrier();
  for (var i = lane; i < n; i += GROUP_SIZE) {
    let key = keys[i];
    let rank = mergedRank(key, 0u, i, aCount, n);
    storeKey(job.start + job.offset + rank, key, !fromScratch);
  }
}
`,de=512,Pe=16;async function On(e){const{device:s,capacity:c,maxTiles:n,frame:r,projected:o,stats:a}=e,t=Math.min(c*n,Math.max(131072,c*24),1<<24),i=1+Math.ceil(Math.log2(Math.ceil(c/de))),l=s.createShaderModule({label:"Gaussian tile binning and segmented depth sort",code:`${ce}
      const GROUP_SIZE = PROJECTION_GROUP;
      const RUN_SIZE = ${de}u;
      const LEVELS = ${i}u;
      const MAX_PAIRS = ${t}u;
      ${In}
      ${Un}`}),f=(b,S,w=0)=>e.createBuffer({label:b,size:S,usage:GPUBufferUsage.STORAGE|w}),u=f("Tile cursors",(1+n)*4,GPUBufferUsage.COPY_DST),g=f("Depth-sorted Gaussian pairs",t*8,GPUBufferUsage.COPY_SRC),d=f("Tile ranges",n*8,GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST),p=f("Tile sort dispatches",i*Pe,GPUBufferUsage.INDIRECT),h=f("Tile sort jobs",(n+Math.floor(t/de))*16),y=f("Tile merge scratch",(c>64?t:c)*8),v=[r,o,u,g,d,a,p,h,y];async function m(b,...S){const w=await s.createComputePipelineAsync({label:b,layout:"auto",compute:{module:l,entryPoint:b}}),_=s.createBindGroup({layout:w.getBindGroupLayout(0),entries:S.map(R=>({binding:R,resource:{buffer:v[R]}}))});return R=>{R.setPipeline(w),R.setBindGroup(0,_)}}const[z,A,k,x]=await Promise.all([m("visitTiles",0,1,2,3,8),m("allocateTiles",0,2,4,5,6,7),m("sortRuns",3,7,8),m("mergeRuns",3,7,8)]);return{pairs:g,ranges:d,scratch:y,bin(b,S,w,_){const R=Math.ceil(w/16)*Math.ceil(_/16);if(!S){b.clearBuffer(d,0,R*8);return}b.clearBuffer(u,0,(1+R)*4);const E=b.beginComputePass();z(E),fe(E,S),A(E),E.dispatchWorkgroups(1),z(E),fe(E,S);const M=typeof S=="number"?S:c;if(M>1&&(k(E),E.dispatchWorkgroupsIndirect(p,0),M>de)){x(E);let P=Pe;for(let T=de;T<M;T*=2)E.dispatchWorkgroupsIndirect(p,P),P+=Pe}E.end()}}}const Ln=`
${ce}

const BATCH = 64u;
const MIN_ALPHA = 1.0 / 255.0;
const MAX_ALPHA = 0.99;
const STOP_T = 1e-4;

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
@group(0) @binding(8) var<storage, read_write> image: array<vec3f>;
@group(0) @binding(9) var<storage, read_write> rays: array<Ray>;
@group(0) @binding(10) var<storage, read_write> maps: array<vec3f>;

struct TileSplat {
  center: vec2f,
  halfLimit: f32,
  lower: vec3f,
  id: u32,
  color: vec4f,
}

var<workgroup> tileRange: vec2u;
var<workgroup> cache: array<TileSplat, BATCH>;
var<workgroup> stopped: atomic<u32>;
var<workgroup> tileDone: u32;

fn stageSplat(lane: u32, pairIndex: u32, forward: bool) {
  let id = pairs[pairIndex].y;
  let p = projected[id];
  let lower = cholesky(p.conic.xyz);
  var halfLimit = 0.0;
  if (forward) {
    // q >= (lower.z * dy)^2. Use the actual rounded factor: cancellation
    // in thin ellipses can widen support beyond the projected Y radius.
    // Pad the alpha cutoff in q as in binning, then include all eight rows.
    halfLimit = sqrt(2.0 * log(255.0 * p.color.w) + 0.0001) + 3.5 * lower.z;
  }
  cache[lane] = TileSplat(p.center.xy, halfLimit, lower, id, p.color);
}

// Q = L L^T. Use ||L^T d||² instead of d^T Q d to avoid subtracting
// large nearly equal terms for thin, obliquely oriented ellipses.
fn whiten(g: TileSplat, pixel: vec2f) -> vec2f {
  let d = pixel - g.center;
  return vec2f(dot(g.lower.xy, d), g.lower.z * d.y);
}

fn unpackPixel(p: u32) -> vec2u { return vec2u(p & 65535u, p >> 16u); }

@compute @workgroup_size(8, 8)
fn render(@builtin(workgroup_id) tile: vec3u, @builtin(num_workgroups) grid: vec3u,
          @builtin(local_invocation_id) lid: vec3u, @builtin(local_invocation_index) lane: u32) {
  let index = tile.y * grid.x + tile.x;
  if (lane == 0u) { tileRange = ranges[index]; }
  let span = workgroupUniformLoad(&tileRange);

  // Each lane composites one 2x2 cell. Put the supervised pixel first,
  // rotating the scramble over four visits and clamping partial edge cells.
  // The X, Y and XY flips complete the full-resolution SSIM image.
  let dims = vec2u(frame.width, frame.height);
  let origin = tile.xy * 16u;
  let cell = origin + lid.xy * 2u;
  // Even clamped edge cells stay within 3.5 pixels of this half's midpoint.
  let halfY = f32(origin.y + (lid.y / 4u) * 8u + 4u);
  let hash = (cell.x * 0x9e3779b9u) ^ (cell.y * 0x85ebca6bu);
  let offset = (((hash ^ (hash >> 16u)) * 0x7feb352du) >> 30u) ^ frame.phase;
  let first = min(vec2u(offset & 1u, offset >> 1u), dims - vec2u(1u) - cell);
  let xy = vec4u(cell + first, cell + (first ^ vec2u(1u)));
  let pixel = vec4f(xy) + vec4f(0.5);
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
      for (var k = 0u; k < size; k++) {
        let g = cache[k];
        if (abs(g.center.y - halfY) * g.lower.z > g.halfLimit) { continue; }
        let w0 = whiten(g, pixel.xy);
        let w1 = whiten(g, pixel.zy);
        let w2 = whiten(g, pixel.xw);
        let w3 = whiten(g, pixel.zw);
        let q = vec4f(dot(w0, w0), dot(w1, w1), dot(w2, w2), dot(w3, w3));
        let alpha = min(vec4f(MAX_ALPHA), g.color.w * exp(-0.5 * q));
        // Freeze each ray at its own stopping hit, including its residual T.
        let accepted = (alpha >= vec4f(MIN_ALPHA)) & (t >= vec4f(STOP_T));
        let a = select(vec4f(0.0), alpha, accepted);
        let blend = t * a;
        rgb0 += blend.x * g.color.rgb;
        rgb1 += blend.y * g.color.rgb;
        rgb2 += blend.z * g.color.rgb;
        rgb3 += blend.w * g.color.rgb;
        t *= vec4f(1.0) - a;
        let bit = select(0u, 1u << (k & 31u), accepted.x);
        mask |= select(vec2u(0u, bit), vec2u(bit, 0u), k < 32u);
      }
      if (all(t < vec4f(STOP_T))) {
        if (atomicAdd(&stopped, 1u) + 1u == cells.x * cells.y) { tileDone = 1u; }
      }
    }
    if (base + size == span.y) { break; }
    if (workgroupUniformLoad(&tileDone) != 0u) { break; }
    masks[base + lane] = mask;
    base += BATCH;
  }
  let indices = xy.yyww * frame.width + xy.xzxz;
  if (valid.x) { image[indices.x] = rgb0; }
  if (valid.y) { image[indices.y] = rgb1; }
  if (valid.z) { image[indices.z] = rgb2; }
  if (valid.w) { image[indices.w] = rgb3; }
  let slot = index * BATCH + lane;
  rays[slot].mask = mask;
  rays[slot].base = base;
  rays[slot].t = t.x;
  rays[slot].xy = xy.x | (xy.y << 16u);
}

// Normalized 11-tap Gaussian (sigma 1.5). Both convolutions use zero padding.
const GAUSS = array<f32, 11>(
  0.00102838, 0.00759876, 0.03600077, 0.10936069, 0.21300554, 0.26601172,
  0.21300554, 0.10936069, 0.03600077, 0.00759876, 0.00102838);
const ROWS = 16u * 18u;
var<workgroup> moments: array<mat3x4f, ROWS>;

fn rowStart(block: vec2u, row: u32) -> vec2u {
  // Negative apron coordinates wrap unsigned and fail the bounds check.
  return block * vec2u(16u, 8u) + vec2u(row % 16u, row / 16u) - vec2u(5u);
}

fn products(x: f32, y: f32) -> vec4f {
  return vec4f(x, y, x*x + y*y, x*y);
}

// The derivative at a pixel in this window is Gaussian weight times
// dot(coefficients, [1, rendered, target]). Differentiate both means and
// centered second moments, including the derivative of the local mean.
fn ssimCoefficients(m: vec4f) -> vec3f {
  let meansSq = dot(m.xy, m.xy);
  let lumDen = meansSq + 0.0001;
  let varDen = max(0.0, m.z - meansSq) + 0.0009;
  let lum = (2.0 * m.x * m.y + 0.0001) / lumDen;
  let structure = (2.0 * (m.w - m.x * m.y) + 0.0009) / varDen;
  let dMean = 2.0 * structure * (m.y - lum * m.x) / lumDen;
  let dCov = 2.0 * lum / varDen;
  return vec3f(dMean + dCov * (structure * m.x - m.y), -dCov * structure, dCov);
}

@compute @workgroup_size(16, 8)
fn ssim(@builtin(workgroup_id) block: vec3u, @builtin(local_invocation_index) lane: u32,
        @builtin(global_invocation_id) pixel: vec3u) {
  let dims = vec2u(frame.width, frame.height);
  for (var row = lane; row < ROWS; row += 128u) {
    let start = rowStart(block.xy, row);
    // Explicitly reset every row: SwiftShader can carry implicit matrix
    // initializers across loop iterations, corrupting even constant images.
    var sum = mat3x4f(vec4f(0), vec4f(0), vec4f(0));
    for (var k = 0u; k < 11u; k++) {
      let xy = start + vec2u(k, 0u);
      if (all(xy < dims)) {
        let i = xy.y * frame.width + xy.x;
        let x = image[i];
        let y = unpack4x8unorm(photographs[i]).rgb;
        sum += GAUSS[k] * mat3x4f(products(x.r, y.r), products(x.g, y.g), products(x.b, y.b));
      }
    }
    moments[row] = sum;
  }
  workgroupBarrier();
  if (any(pixel.xy >= dims)) { return; }
  var m = mat3x4f(vec4f(0), vec4f(0), vec4f(0));
  for (var k = 0u; k < 11u; k++) { m += GAUSS[k] * moments[lane + 16u*k]; }
  // Store the three terms in separate RGB planes so the transpose pass
  // can fetch a contiguous tile of one term at a time.
  let rows = transpose(mat3x3f(
    ssimCoefficients(m[0]), ssimCoefficients(m[1]), ssimCoefficients(m[2])));
  let i = pixel.y * frame.width + pixel.x;
  let pixels = frame.width * frame.height;
  maps[i] = rows[0];
  maps[pixels + i] = rows[1];
  maps[2u * pixels + i] = rows[2];
}

// One 16x16 tile plus the five-pixel apron on every side. The horizontal
// sums use a 12-byte stride so both stages fit together in 16 KiB.
const SIDE = 26u;
var<workgroup> coefficients: array<vec3f, SIDE * SIDE>;
var<workgroup> horizontal: array<array<f32, 3>, 16u * SIDE>;
var<workgroup> errorSum: atomic<u32>;

fn filterPlane(base: u32, origin: vec2u, lane: u32, local: vec2u, valid: bool) -> vec3f {
  let dims = vec2u(frame.width, frame.height);
  for (var i = lane; i < SIDE * SIDE; i += 256u) {
    let xy = origin + vec2u(i % SIDE, i / SIDE) - vec2u(5u);
    var value = vec3f(0.0);
    if (all(xy < dims)) { value = maps[base + xy.y * frame.width + xy.x]; }
    coefficients[i] = value;
  }
  workgroupBarrier();
  for (var i = lane; i < 16u * SIDE; i += 256u) {
    let start = (i / 16u) * SIDE + i % 16u;
    var sum = vec3f(0.0);
    for (var k = 0u; k < 11u; k++) { sum += GAUSS[k] * coefficients[start + k]; }
    horizontal[i] = array<f32, 3>(sum.r, sum.g, sum.b);
  }
  workgroupBarrier();
  // Only the supervised rays need the vertical convolution. The next
  // plane's first barrier protects these reads before horizontal is reused.
  var result = vec3f(0.0);
  if (valid) {
    for (var k = 0u; k < 11u; k++) {
      let row = horizontal[(local.y + k) * 16u + local.x];
      result += GAUSS[k] * vec3f(row[0], row[1], row[2]);
    }
  }
  return result;
}

@compute @workgroup_size(256)
fn loss(@builtin(workgroup_id) tile: vec3u, @builtin(num_workgroups) grid: vec3u,
        @builtin(local_invocation_index) lane: u32) {
  let dims = vec2u(frame.width, frame.height);
  let origin = tile.xy * 16u;
  let slot = (tile.y * grid.x + tile.x) * BATCH + lane;
  var xy = origin;
  if (lane < BATCH) { xy = unpackPixel(rays[slot].xy); }
  let valid = lane < BATCH && all(xy < dims);
  let local = xy - origin;
  let pixels = frame.width * frame.height;
  let bias = filterPlane(0u, origin, lane, local, valid);
  let rendered = filterPlane(pixels, origin, lane, local, valid);
  let photo = filterPlane(2u * pixels, origin, lane, local, valid);
  if (valid) {
    let i = xy.y * frame.width + xy.x;
    let x = image[i];
    let y = unpack4x8unorm(photographs[i]).rgb;
    let dSsim = bias + rendered * x + photo * y;
    let diff = x - y;
    // SHORT: 0.7 L1 + 0.3 (1 - SSIM) + lambda L2, lambda 6 -> 15.
    // Average RGB here; projection normalizes by the sampled pixel count.
    let lambda = 6.0 + 9.0 * shortRamp(frame.step, frame.steps);
    rays[slot].gradient = (0.7 * sign(diff) - 0.3 * dSsim + 2.0 * lambda * diff) / 3.0;
    atomicAdd(&errorSum, u32(round(dot(abs(diff), vec3f(4096.0 / 3.0)))));
  }
  workgroupBarrier();
  if (lane == 0u) {
    // Progress reports mean RGB absolute error, including empty black tiles.
    atomicAdd(&stats[0], atomicLoad(&errorSum));
    if (slot == 0u) {
      let strata = (dims + vec2u(1u)) / 2u;
      atomicStore(&stats[1], strata.x * strata.y);
      atomicStore(&stats[3], frame.count);
    }
  }
}

// An odd stride spreads different splats' same-channel atomic updates
// across shared-memory banks, including when all 12 channels are active.
const STRIDE = 13u;
var<workgroup> partials: array<atomic<i32>, BATCH * STRIDE>;
var<workgroup> replayRange: vec3u;
var<workgroup> batchHits: array<atomic<u32>, 2>;

fn accumulate(slot: u32, j: u32, value: f32) {
  // Four extra fractional bits locally. At most 64 lanes contribute, and
  // the whitened quadratic derivatives no longer grow with radius squared.
  let fixed = i32(round(clamp(value * 262144.0, -33554430.0, 33554430.0)));
  atomicAdd(&partials[slot * STRIDE + j], fixed);
}

fn takeSum(slot: u32, j: u32) -> i32 {
  let sum = atomicExchange(&partials[slot * STRIDE + j], 0);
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
  let track = frame.step <= DENSIFY_TO;
  let groups = select(3u, 4u, track);
  let word = lane >> 5u;
  let local = lane & 31u;
  var mask = ray.mask;
  var t = ray.t;
  var tail = 0.0;
  loop {
    // Only fetch and publish splats hit by at least one supervised ray.
    // No bit can be set past the end of a partial batch. This barrier also
    // protects the preceding batch's cross-lane reads of cache during publish.
    if (mask.x != 0u) { atomicOr(&batchHits[0], mask.x); }
    if (mask.y != 0u) { atomicOr(&batchHits[1], mask.y); }
    workgroupBarrier();
    let hits = atomicLoad(&batchHits[word]);
    if ((hits & (1u << local)) != 0u) { stageSplat(lane, base + lane, false); }
    workgroupBarrier();
    if (lane < 2u) { atomicStore(&batchHits[lane], 0u); }
    // Replay only accepted hits. Store T directly, not 1 - accumulated
    // opacity: the last accepted hit can leave as little as 1e-6.
    while (any(mask != vec2u(0u))) {
      let upper = mask.y != 0u;
      let j = firstLeadingBit(select(mask.x, mask.y, upper));
      let k = j + select(0u, 32u, upper);
      let bit = 1u << j;
      mask ^= select(vec2u(bit, 0u), vec2u(0u, bit), upper);
      let g = cache[k];
      let w = whiten(g, pixel);
      let density = exp(-0.5 * dot(w, w));
      let raw = g.color.w * density;
      let a = min(MAX_ALPHA, raw);
      t = min(1.0, t / (1.0 - a));
      let blend = t * a;
      // tail is dot(dRgb, color behind this splat). Saturation stops only
      // the coverage derivative, not color, occlusion or blend tracking.
      let difference = dot(ray.gradient, g.color.rgb) - tail;
      tail += a * difference;
      let dAlpha = select(0.0, t * difference, raw <= MAX_ALPHA);
      let dExponent = dAlpha * a;
      let dCenter = dExponent * vec2f(g.lower.x * w.x, dot(g.lower.yz, w));
      let dShape = -dExponent * vec3f(0.5 * w.x*w.x, w.x*w.y, 0.5 * w.y*w.y);
      let dColor = blend * ray.gradient;
      accumulate(k, 0u, dCenter.x);
      accumulate(k, 1u, dCenter.y);
      accumulate(k, 2u, dShape.x);
      accumulate(k, 3u, dShape.y);
      accumulate(k, 4u, dShape.z);
      accumulate(k, 5u, dColor.r);
      accumulate(k, 6u, dColor.g);
      accumulate(k, 7u, dColor.b);
      accumulate(k, 8u, dAlpha * density);
      if (track) {
        accumulate(k, 9u, abs(dCenter.x));
        accumulate(k, 10u, abs(dCenter.y));
        accumulate(k, 11u, blend);
      }
    }
    workgroupBarrier();
    // Four neighboring lanes publish the triples of one Gradient together
    // rather than scattering every channel across unrelated cache lines.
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
`;async function Dn(e){const{device:s}=e,c="3DGS tile raster and gradients",n=s.createShaderModule({label:c,code:Ln}),r=m=>s.createComputePipelineAsync({label:m,layout:"auto",compute:{module:n,entryPoint:m}}),[o,a,t,i,l]=await Promise.all([On(e),r("render"),r("ssim"),r("loss"),r("backward")]),f=(m,z)=>e.createBuffer({label:m,size:z,usage:GPUBufferUsage.STORAGE}),u=e.target.size/4,g=[e.frame,e.projected,o.ranges,o.pairs,e.target,e.gradients,e.stats,o.scratch,f("Rendered RGB",u*16),f("Supervised rays",e.maxTiles*64*32),f("SSIM derivatives",u*48)];function d(m,...z){const A=s.createBindGroup({layout:m.getBindGroupLayout(0),entries:z.map(k=>({binding:k,resource:{buffer:g[k]}}))});return(k,x,b)=>{k.setPipeline(m),k.setBindGroup(0,A),k.dispatchWorkgroups(x,b)}}const p=d(a,0,1,2,3,7,8,9),h=d(t,0,4,8,10),y=d(i,0,4,6,8,9,10),v=d(l,0,1,2,3,5,7,9);return(m,z,A,k)=>{o.bin(m,z,A,k);const x=m.beginComputePass({label:c}),b=Math.ceil(A/16),S=Math.ceil(k/16),w=Math.ceil(k/8);p(x,b,S),h(x,b,w),y(x,b,S),v(x,b,S),x.end()}}const Nn=`struct StructureFilter {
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
// vertical halo fits in WebGPU's baseline 16 KiB of workgroup storage.
const ST_ROWS = ST_LANES / ST_COLUMNS;
var<workgroup> strip: array<vec4f, ST_LANES + 2u * ST_COLUMNS * (ST_TAPS - 1u)>;
var<workgroup> groupPeak: atomic<u32>;
var<workgroup> traceEpsilon: f32;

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

@compute @workgroup_size(ST_LANES)
fn structureRows(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_index) lane: u32) {
  let start = group.x * ST_LANES;
  let row = group.y * frame.width;
  let radius = stBlur.radius;
  for (var k = lane; k < ST_LANES + 2u * radius; k += ST_LANES) {
    let x = clamp(i32(start + k) - i32(radius), 0, i32(frame.width) - 1);
    let i = row + u32(x);
    if (stBlur.stage == ST_PREBLUR || stBlur.stage == ST_CASCADE) {
      strip[k] = cascadeInput(i);
    } else {
      strip[k] = stBase[i];
    }
  }
  workgroupBarrier();
  let x = start + lane;
  if (x < frame.width) { stHorizontal[row + x] = stConvolve(radius + lane, 1u); }
}

fn integrateBand(i: u32, value: vec4f) {
  let weight = value.w * value.w * value.w;
  let orientation = value.xyz / (value.x + value.z + traceEpsilon);
  var sum = vec4f(orientation * (stBlur.frequency2 * weight), weight);
  if (stBlur.level != 0u) { sum += stField[i]; }
  if (stBlur.level + 1u == ST_LEVELS) {
    sum = vec4f(sum.xyz / (sum.w + 1e-6), 0.0);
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

@compute @workgroup_size(ST_COLUMNS, ST_ROWS)
fn structureSobel(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= frame.width || id.y >= frame.height) { return; }
  let x0 = max(id.x, 1u) - 1u;
  let x1 = min(id.x + 1u, frame.width - 1u);
  let above = (max(id.y, 1u) - 1u) * frame.width;
  let row = id.y * frame.width;
  let below = min(id.y + 1u, frame.height - 1u) * frame.width;
  let diagonal = stImage[below + x1].rgb - stImage[above + x0].rgb;
  let opposite = stImage[above + x1].rgb - stImage[below + x0].rgb;
  let dx = diagonal + opposite + 2.0 * (stImage[row + x1].rgb - stImage[row + x0].rgb);
  let dy = diagonal - opposite + 2.0 * (stImage[below + id.x].rgb - stImage[above + id.x].rgb);
  stBase[row + id.x] = vec4f(dot(dx, dx), dot(dx, dy), dot(dy, dy), 0.0);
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
fn fieldTap(p: vec2i) -> vec3f {
  if (any(vec2u(p) >= vec2u(frame.width, frame.height))) { return vec3f(0.0); }
  return stField[u32(p.y) * frame.width + u32(p.x)].xyz;
}

fn structureFrequency(p: vec2f) -> f32 {
  let top = vec2i(floor(p));
  let bottom = top + vec2i(0, 1);
  let f = fract(p);
  let a = mix(fieldTap(top), fieldTap(top + vec2i(1, 0)), f.x);
  let b = mix(fieldTap(bottom), fieldTap(bottom + vec2i(1, 0)), f.x);
  let s = mix(a, b, f.y);
  let lambda = 0.5 * (s.x + s.z) + length(vec2f(0.5 * (s.x - s.z), s.y));
  return sqrt(max(0.0, lambda)) + 1e-8;
}

@compute @workgroup_size(PROJECTION_GROUP)
fn scoreStructure(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= frame.count) { return; }
  let center = projected[i].center;
  if (center.z <= 0.0 || absScreenGradient(i) < 2e-5 || opacity(gaussians[i].position.w) <= 0.05) {
    return;
  }

  // Score the three actual axes, without mip smoothing or footprint caps.
  let focal = frame.intrinsics.xy;
  let ray = (center.xy - frame.intrinsics.zw) / focal;
  let limit = 0.65 * vec2f(f32(frame.width), f32(frame.height)) / abs(focal);
  let j = jacobian(clamp(ray, -limit, limit), 1.0 / center.z);
  let rotation = axes(normalize(gaussians[i].rotation));
  let scale = exp(gaussians[i].scale.xyz);
  let u = (j.u * rotation) * scale;
  let v = (j.v * rotation) * scale;

  // Draw one location from the 2D footprint via its Cholesky factor.
  let xx = sqrt(dot(u, u) + 0.3);
  let yx = dot(u, v) / xx;
  let yy = sqrt(max(dot(v, v) + 0.3 - yx * yx, 1e-6));
  let noise = structureNoise(i);
  let p = center.xy + vec2f(xx * noise.x, yx * noise.x + yy * noise.y);
  let eta = sqrt(u * u + v * v + vec3f(1e-8)) * structureFrequency(p);
  let strongest = max(eta.x, max(eta.y, eta.z));
  history[i].total += 1u;
  if (strongest > 1.0) { history[i].high += 1u; }
  if (strongest <= 0.1) { history[i].low += 1u; }
  // Quantize only the running maxima, not the per-view threshold tests.
  history[i].eta = max(history[i].eta, floor(eta * 65536.0) / 65536.0);
}
`,Se=4,Le=1.5,bt=3,wt=1+Math.round(4*bt*Le**(Se-1)),Be=256,Me=8,xt=0,St=1,kt=2,De=3;function jn({device:e,createBuffer:s}){const c=(1+wt)*16,n=e.limits.minUniformBufferOffsetAlignment,r=Math.ceil(c/n)*n,o=new Uint32Array(2+2*Se),a=s({label:"Structure filters",size:o.length*r,usage:GPUBufferUsage.UNIFORM,mappedAtCreation:!0}),t=new Float32Array(a.getMappedRange()),i=new Uint32Array(t.buffer);function l(d,p){const h=Math.round(4*p);let y=1;t[d]=1;for(let v=1;v<=h;v++){const m=Math.exp(-.5*v*v/(p*p));t[d+v*4]=m,y+=2*m}for(let v=0;v<=h;v++)t[d+v*4]/=y;return h}let f=0;function u(d,p,h=0,y=0){const v=f*r;o[f++]=v;const m=v/4;i[m]=d,i[m+1]=l(m+4,p),i[m+2]=h,d===De&&(t[m+3]=1/(y*y),l(m+5,h===0?0:2*y))}u(xt,Le),u(St,1);let g=0;for(let d=0;d<Se;d++){const p=Le**d;u(kt,Math.sqrt(p*p-g*g),d),u(De,bt*p,d,p),g=p}return a.unmap(),{buffer:a,size:c,offsets:o}}async function qn(e,s){const{device:c,frame:n,target:r}=e,o=c.createShaderModule({label:"Structure tensor and anisotropic split votes",code:`${ce}
      const ST_LANES = ${Be}u;
      const ST_COLUMNS = ${Me}u;
      const ST_TAPS = ${wt}u;
      const ST_LEVELS = ${Se}u;
      const ST_PREBLUR = ${xt}u;
      const ST_BASE = ${St}u;
      const ST_CASCADE = ${kt}u;
      const ST_INTEGRATE = ${De}u;
      ${yt}
      ${Nn}`}),a=x=>e.createBuffer({label:x,size:r.size*4,usage:GPUBufferUsage.STORAGE}),t=a("Structure field"),i=e.createBuffer({label:"Peak structure trace",size:4,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST}),l=jn(e),f=[[0,n,"uniform"],[6,r,"read-only-storage"],[7,a("Structure RGB cascade"),"storage"],[8,a("Structure base and band"),"storage"],[9,a("Structure horizontal pass"),"storage"],[10,t,"storage"],[11,i,"storage"]],u=GPUShaderStage.COMPUTE,g=c.createBindGroupLayout({entries:[...f.map(([x,,b])=>({binding:x,visibility:u,buffer:{type:b}})),{binding:12,visibility:u,buffer:{type:"uniform",hasDynamicOffset:!0}}]}),d=c.createBindGroup({layout:g,entries:[...f.map(([x,b])=>({binding:x,resource:{buffer:b}})),{binding:12,resource:{buffer:l.buffer,size:l.size}}]}),p=c.createPipelineLayout({bindGroupLayouts:[g]}),h=(x,b=p)=>c.createComputePipelineAsync({label:x,layout:b,compute:{module:o,entryPoint:x}}),[y,v,m,z]=await Promise.all([h("structureRows"),h("structureColumns"),h("structureSobel"),h("scoreStructure","auto")]),A=[[0,n],[1,e.params],[2,e.projected],[3,e.gradients],[5,s],[10,t]],k=c.createBindGroup({layout:z.getBindGroupLayout(0),entries:A.map(([x,b])=>({binding:x,resource:{buffer:b}}))});return(x,b,S,w)=>{if(!b)return;x.clearBuffer(i);const _=x.beginComputePass({label:"Structure observation"}),R=Math.ceil(S/Be),E=Math.ceil(S/Me),M=Math.ceil(w/(Be/Me));for(let P=0;P<l.offsets.length;P++)_.setPipeline(y),_.setBindGroup(0,d,l.offsets,P,1),_.dispatchWorkgroups(R,w),_.setPipeline(v),_.dispatchWorkgroups(E,M),P===0&&(_.setPipeline(m),_.dispatchWorkgroups(E,M));_.setPipeline(z),_.setBindGroup(0,k),fe(_,b),_.end()}}const rt=10,Fn=100,Hn=1e3/15,at="colmap-gaussian-device",it="colmap-gaussian-optimization";function Yn(e){if(!Number.isInteger(e)||e<1||e>4294967295)throw new RangeError("Invalid training step count.")}async function er(e,s,c,n=ot){const{steps:r,maxImageSize:o}=n;return Yn(r),Zn(s,async(a,t,i)=>{const[l,f,u]=await Promise.all([a,i,En(e,t,c,o,a)]);t.throwIfAborted();const g=u.seeds.length/6;c({stage:"Initializing Gaussians",completed:0,total:1,splats:g}),t.throwIfAborted();const d=tn(l,g,u.views,r),p=Ot()?void 0:await st(l,()=>Mn(d,Bn(u),t)),{count:h,loss:y}=await Vn(d,u,t,c,r,!0,p?.pack);t.throwIfAborted(),d.destroyScratch(),u.views.length=0;const v=p&&await st(l,()=>(p.pack(h,r),p));t.throwIfAborted(),c({stage:"Preparing PLY",completed:r,total:r,splats:h,loss:y}),t.throwIfAborted();const m=await Rn(d,h,t);return t.throwIfAborted(),d.params.destroy(),d.bands.destroy(),Lt(m,h,Ge,f)||!v?{value:m}:{value:m,handoff:()=>v.retain(m)}})}async function st(e,s){e.pushErrorScope("out-of-memory"),e.pushErrorScope("validation"),e.pushErrorScope("internal");let c;try{c=await s()}catch(n){if(!(n instanceof GPUPipelineError))throw n}finally{const[n,r,o]=await Promise.all([e.popErrorScope(),e.popErrorScope(),e.popErrorScope()]);(n||r||o)&&(c?.dispose(),c=void 0)}return c}async function Zn(e,s){if(e.aborted)throw new DOMException("Training cancelled","AbortError");const c=Ct();if(!c)throw new Error("WebGPU is not supported by this browser.");const n=new AbortController,r=()=>n.abort();e.addEventListener("abort",r,{once:!0});let o,a=!1;try{performance.clearMeasures(at);const t=performance.now(),i=Gt(c).then(u=>{if(!u)throw new Error(It(c));return u}),l=i.then(async u=>{n.signal.throwIfAborted();const g=en(u.limits),{features:d}=u;d?.has("timestamp-query")&&(g.requiredFeatures=["timestamp-query"]);const p=await Ut(u,g);return n.signal.aborted&&p.destroy(),n.signal.throwIfAborted(),o=p,o.onuncapturederror=h=>{h.preventDefault(),n.abort(new Error(`WebGPU training failed: ${h.error.message}`))},o.lost.then(h=>{n.signal.aborted||n.abort(new Error(`WebGPU device lost during training: ${h.message||h.reason}`))}),performance.measure(at,{start:t}),o}),f=await q(s(l,n.signal,i),n.signal);return n.signal.throwIfAborted(),f.handoff&&(f.handoff(),a=!0),f.value}finally{e.removeEventListener("abort",r),n.abort(),o&&(o.onuncapturederror=null,a||o.destroy())}}async function Wn(e,s,c,n){const r=An(s.seeds,s.extent,c,s.stereoRadii,n);n&&(s.seeds=new Float32Array(0),s.stereoRadii=void 0);const o=await r;c.throwIfAborted(),e.device.queue.writeBuffer(e.params,0,o.buffer,o.byteOffset,o.byteLength)}async function Vn(e,s,c,n,r,o=!1,a){c.throwIfAborted();const{device:t}=e;let i=s.seeds.length/6;const l=Cn(e),[f,u,g,d]=await Promise.all([l,Dn(e),zn(e,s.views),r>=be+rt?l.then(({history:S})=>qn(e,S)):void 0,Wn(e,s,c,o)]);c.throwIfAborted();const p=an(e,s,r,o),h=[],y=ln(p.maxBatchSteps,!!a),v=un(t),m=X+(v?.bytes??0);let z=0,A=-1/0;function k(S,w){const _=Math.min(S+w,r);let R=!1;const E=t.createCommandEncoder({label:"Gaussian training batch"});for(let T=S+1;T<=_;T++){const{width:G,height:j}=p.beginStep(E,T-S-1,T,i);T===1&&g(E,i),f.project(E,i,T===S+1?v?.begin:void 0),u(E,i,G,j);const C=T>be&&T<=xe;d&&C&&T%rt===0&&d(E,i,G,j),f.update(E,i,T===_?v?.end:void 0),C&&T%ut===0?f.reset(E,i):C&&(T-be)%qe===0?(i=f.grow(E,i),g(E,i),R=!0):T>xe&&T%100===0&&T<r-100&&g(E,i)}const M=h.pop()??e.createBuffer({label:"Training progress",size:m,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST});E.copyBufferToBuffer(e.stats,0,M,0,X),v?.resolve(E,M),p.submit(E,_-S);const P=M.mapAsync(GPUMapMode.READ).catch(T=>({error:T}));return{end:_,steps:_-S,grew:R,readback:M,ready:P}}const x=performance.now();let b=x;try{let S=k(0,1),w;for(;;){const{end:_,readback:R}=S,E=await S.ready;if(E)throw c.throwIfAborted(),E.error;const M=performance.now(),P=_===r;let T;try{c.throwIfAborted();const G=R.getMappedRange(),j=new Uint32Array(G,0,X/4);if(j[2])throw new Error("Training exceeded GPU raster capacity. Too many Gaussians overlap in a view.");if(!j[1])throw new Error("Training sampled no valid photo pixels.");const C=j[3];if(!C||C>e.capacity)throw new Error("Training returned an invalid Gaussian count.");if(w?.grew||(i=C),_===1||P||S.grew||M-z>=Fn){const U=j[0]/(4096*j[1]);if(n({stage:"Training",completed:_,total:r,loss:U,splats:C}),c.throwIfAborted(),P)return performance.clearMeasures(it),performance.measure(it,{start:x,end:M}),{count:C,loss:U};z=M}const L=w?.end??_;a&&!w?.grew&&L<r&&M-A>=Hn&&(a(C,L),c.throwIfAborted(),A=M),T=y(S.steps,M-b,v?.elapsedMs(G)),b=M}finally{R.unmap(),P||h.push(R)}S=w??k(_,T),w=S.end<r?k(S.end,T):void 0}}finally{v?.destroy()}}export{er as trainGaussians};
