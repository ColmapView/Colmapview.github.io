let K=null,q=null,_e=[];function He(){return q?`; device lost (${q.reason||"unknown"}${q.message?`: ${q.message}`:""})`:""}async function X(e=250){return q||await new Promise(t=>(_e.push(t),setTimeout(t,e))),He()}function Ze(){return typeof navigator<"u"&&!!navigator.gpu}const Je=3e4;let ee=0;function Qe({now:e=Date.now}={}){return Ze()?(K&&ee&&e()-ee>=Je&&(K=null),K||(ee=0,K=Xe().then(t=>(t||(ee=e()),t))),K):Promise.resolve(null)}async function Xe(){try{const e=await navigator.gpu.requestAdapter({powerPreference:"high-performance"});if(!e)return null;const t={};for(const o of["maxBufferSize","maxStorageBufferBindingSize","maxTextureDimension2D"]){const i=e.limits?.[o];typeof i=="number"&&(t[o]=i)}const r=await e.requestDevice({requiredLimits:t});q=null;const s={device:r,adapter:e,info:{},limits:r.limits,isFallback:!!e.isFallbackAdapter,lossInfo:null};r.lost.then(o=>{if(s.lossInfo=o??{reason:"unknown",message:"WebGPU device lost without details"},o?.reason!=="destroyed"){q=s.lossInfo;for(const i of _e.splice(0))i()}o?.reason!=="destroyed"&&(K=null)});let a={};try{a=e.info??(e.requestAdapterInfo?await e.requestAdapterInfo():{})}catch{}return s.info=a,s}catch(e){return console.warn?.("WebGPU device acquisition failed",e),null}}const Ge=4*2**20;function et(e){return e instanceof Uint8Array?e:ArrayBuffer.isView(e)?new Uint8Array(e.buffer,e.byteOffset,e.byteLength):new Uint8Array(e)}function ie(e,t,r,s=0,a=Ge){const o=et(r);if(!o.byteLength)return 0;const i=Math.max(4,Math.floor(a/4)*4);let l=0;for(let n=0;n<o.byteLength;n+=i){const p=Math.min(i,o.byteLength-n);if(p%4===0)e.queue.writeBuffer(t,s+n,o,n,p);else{const d=new Uint8Array(Math.ceil(p/4)*4);d.set(o.subarray(n,n+p)),e.queue.writeBuffer(t,s+n,d,0,d.byteLength)}e.queue.submit([]),l++}return l}var tt=`// Brute-force descriptor nearest neighbours (WebGPU backend of crates/matching
// \`match_descriptors\`). Computes ONLY the per-row (A→B) and per-column (B→A) top-2
// in s-space from one pass over the dot matrix A·Bᵀ; the ratio test and the mutual
// filter run in JS (core/features/nnSelect.js \`selectMatches\`), so the decision rule
// has a single implementation shared with the tests. The Na×Nb matrix is never
// materialised — only 16-byte top-2 records leave the GPU.
//
//   s_row(i,j) = ‖b_j‖² − 2·a_i·b_j     (query a_i, the crate's A→B scan)
//   s_col(i,j) = ‖a_i‖² − 2·a_i·b_j     (query b_j, the B→A scan)
//
// Ties: every reduction uses \`merge\`, i.e. (s, idx) lexicographic for the best and
// the multiset second-smallest for s2 — identical to the crate's ascending strict-\`<\`
// scan whatever order partial results combine in (pinned by nnSelect.test.js).
//
// Records are vec4<u32> = (best index, bits(s1), bits(s2), 0). Floats are bitcast
// INTO u32, never the reverse: a small index bitcast to f32 is a denormal, and a
// driver may flush denormals to zero on a float load/store.
//
// Pass 1 \`nn2Tile\`: one workgroup owns TA=64 A rows and streams all of B in TB=64
// column tiles; 16×16 threads, each a 4×4 micro-tile (rows ty+16r, cols tx+16c),
// k streamed through workgroup memory 16 floats at a time. Per tile it folds the
// row candidates into a running per-row top-2 (kept in registers of threads 0..63)
// and writes one column partial per (row block, column) — each slot is written by
// exactly one workgroup, so no atomics. Pass 2 \`colReduce\` folds the partials of
// this dispatch's row blocks into the running per-column result.

struct Params {
  nA: u32,
  nB: u32,
  dim4: u32,       // descriptor width / 4 (vec4 per row); a multiple of KV
  rowBlock0: u32,  // first TA-row block of this dispatch
  nBlocks: u32,    // row blocks in this dispatch (pass 2 folds this many partials)
  doCols: u32,     // 1 ⇒ also produce the column top-2 (cross-check)
  firstChunk: u32, // pass 2: 1 ⇒ colOut holds no earlier result yet
  _pad: u32,
};

@group(0) @binding(0) var<uniform> P: Params;
@group(0) @binding(1) var<storage, read> A: array<vec4<f32>>;
@group(0) @binding(2) var<storage, read> B: array<vec4<f32>>;
@group(0) @binding(3) var<storage, read> normA: array<f32>;
@group(0) @binding(4) var<storage, read> normB: array<f32>;
@group(0) @binding(5) var<storage, read_write> rowOut: array<vec4<u32>>;  // [nA]
@group(0) @binding(6) var<storage, read_write> colPart: array<vec4<u32>>; // [nBlocks × nB]
@group(0) @binding(7) var<storage, read_write> colOut: array<vec4<u32>>;  // [nB]
@group(0) @binding(8) var<storage, read> Au8: array<u32>;
@group(0) @binding(9) var<storage, read> Bu8: array<u32>;
@group(0) @binding(10) var<storage, read_write> unpackedOut: array<vec4<f32>>;

const TA: u32 = 64u;
const TB: u32 = 64u;
const KV: u32 = 4u;            // vec4s per k-chunk (16 floats)
const NONE: u32 = 0xffffffffu; // "no candidate" index — loses every tie
const SENT: f32 = 0x1.fffffep+127f; // f32::MAX, the crate's sentinel

// 16 KiB, the WebGPU default maxComputeWorkgroupStorageSize. Two lives:
// dot phase — [0,256) A tile, [256,512) B tile (64 rows × 4 vec4 each);
// reduce phase — [0,1024) one candidate record per (row|col, thread lane).
var<workgroup> sh: array<vec4<u32>, 1024>;

struct T2 { b: u32, s1: f32, s2: f32 };

fn merge(x: T2, y: T2) -> T2 {
  let yWins = y.s1 < x.s1 || (y.s1 == x.s1 && y.b < x.b);
  return T2(select(x.b, y.b, yWins), min(x.s1, y.s1), min(min(x.s2, y.s2), max(x.s1, y.s1)));
}

fn pack(t: T2) -> vec4<u32> {
  return vec4<u32>(t.b, bitcast<u32>(t.s1), bitcast<u32>(t.s2), 0u);
}

fn unpack(v: vec4<u32>) -> T2 {
  return T2(v.x, bitcast<f32>(v.y), bitcast<f32>(v.z));
}

// One thread's candidates for one row: its micro-tile row \`acc\` (columns col0 + 16c),
// folded in column order as the 4×4 loop did.
fn rowTop2(acc: vec4<f32>, col0: u32) -> T2 {
  var c2 = T2(NONE, SENT, SENT);
  for (var c = 0u; c < 4u; c++) {
    let col = col0 + 16u * c;
    if (col < P.nB) { c2 = merge(c2, T2(col, normB[col] - 2.0 * acc[c], SENT)); }
  }
  return c2;
}

// One thread's candidates for one column: its 4 dot products with rows row0 + 16r.
fn colTop2(d0: f32, d1: f32, d2: f32, d3: f32, row0: u32) -> T2 {
  var c2 = T2(NONE, SENT, SENT);
  let d = vec4<f32>(d0, d1, d2, d3);
  for (var r = 0u; r < 4u; r++) {
    let row = row0 + 16u * r;
    if (row < P.nA) { c2 = merge(c2, T2(row, normA[row] - 2.0 * d[r], SENT)); }
  }
  return c2;
}

@compute @workgroup_size(16, 16)
fn nn2Tile(@builtin(local_invocation_id) lid: vec3<u32>,
           @builtin(workgroup_id) wid: vec3<u32>) {
  let tx = lid.x;
  let ty = lid.y;
  let t = ty * 16u + tx;
  let localBlock = wid.x;
  let rowBase = (P.rowBlock0 + localBlock) * TA;
  let dim4 = P.dim4;

  // Running row top-2; meaningful only in threads t < TA (row rowBase + t).
  var run = T2(NONE, SENT, SENT);

  // Cooperative-load coordinates: 256 threads ↔ 64 rows × KV vec4.
  let lr = t / KV;
  let lk = t % KV;

  let nTilesB = (P.nB + TB - 1u) / TB;
  for (var tb = 0u; tb < nTilesB; tb++) {
    let colBase = tb * TB;
    // Micro-tile row r is the vec4 accR (component c = column tx + 16c), in named
    // registers, not local arrays: Firefox's compiler (naga) keeps a \`var\` array indexed
    // by a loop counter in bounds-checked function memory, which ran this kernel ~6×
    // slower than Chrome on the same GPU. Zeroed explicitly per B tile: Chrome's Vulkan
    // path on NVIDIA (Linux, 2026-10) once initialised a per-tile array a single time,
    // so later tiles kept the earlier tiles' dot products (0 matches past 64 columns).
    var acc0 = vec4<f32>(0.0);
    var acc1 = vec4<f32>(0.0);
    var acc2 = vec4<f32>(0.0);
    var acc3 = vec4<f32>(0.0);

    for (var k0 = 0u; k0 < dim4; k0 += KV) {
      let ar = rowBase + lr;
      var av = vec4<f32>(0.0);
      if (ar < P.nA) { av = A[ar * dim4 + k0 + lk]; }
      sh[t] = bitcast<vec4<u32>>(av);
      let bc = colBase + lr;
      var bv = vec4<f32>(0.0);
      if (bc < P.nB) { bv = B[bc * dim4 + k0 + lk]; }
      sh[256u + t] = bitcast<vec4<u32>>(bv);
      workgroupBarrier();

      for (var kk = 0u; kk < KV; kk++) {
        let a0 = bitcast<vec4<f32>>(sh[ty * KV + kk]);
        let a1 = bitcast<vec4<f32>>(sh[(ty + 16u) * KV + kk]);
        let a2 = bitcast<vec4<f32>>(sh[(ty + 32u) * KV + kk]);
        let a3 = bitcast<vec4<f32>>(sh[(ty + 48u) * KV + kk]);
        let b0 = bitcast<vec4<f32>>(sh[256u + tx * KV + kk]);
        let b1 = bitcast<vec4<f32>>(sh[256u + (tx + 16u) * KV + kk]);
        let b2 = bitcast<vec4<f32>>(sh[256u + (tx + 32u) * KV + kk]);
        let b3 = bitcast<vec4<f32>>(sh[256u + (tx + 48u) * KV + kk]);
        acc0 += vec4<f32>(dot(a0, b0), dot(a0, b1), dot(a0, b2), dot(a0, b3));
        acc1 += vec4<f32>(dot(a1, b0), dot(a1, b1), dot(a1, b2), dot(a1, b3));
        acc2 += vec4<f32>(dot(a2, b0), dot(a2, b1), dot(a2, b2), dot(a2, b3));
        acc3 += vec4<f32>(dot(a3, b0), dot(a3, b1), dot(a3, b2), dot(a3, b3));
      }
      workgroupBarrier();
    }

    // ── Rows: each thread reduces its 4 columns per row, lane tx → scratch ──
    sh[ty * 16u + tx] = pack(rowTop2(acc0, colBase + tx));
    sh[(ty + 16u) * 16u + tx] = pack(rowTop2(acc1, colBase + tx));
    sh[(ty + 32u) * 16u + tx] = pack(rowTop2(acc2, colBase + tx));
    sh[(ty + 48u) * 16u + tx] = pack(rowTop2(acc3, colBase + tx));
    workgroupBarrier();
    if (t < TA) {
      for (var k = 0u; k < 16u; k++) { run = merge(run, unpack(sh[t * 16u + k])); }
    }
    workgroupBarrier();

    // ── Columns: each thread reduces its 4 rows per column, lane ty → scratch ──
    if (P.doCols == 1u) {
      let row0 = rowBase + ty;
      sh[tx * 16u + ty] = pack(colTop2(acc0.x, acc1.x, acc2.x, acc3.x, row0));
      sh[(tx + 16u) * 16u + ty] = pack(colTop2(acc0.y, acc1.y, acc2.y, acc3.y, row0));
      sh[(tx + 32u) * 16u + ty] = pack(colTop2(acc0.z, acc1.z, acc2.z, acc3.z, row0));
      sh[(tx + 48u) * 16u + ty] = pack(colTop2(acc0.w, acc1.w, acc2.w, acc3.w, row0));
      workgroupBarrier();
      if (t < TB) {
        var cr = T2(NONE, SENT, SENT);
        for (var k = 0u; k < 16u; k++) { cr = merge(cr, unpack(sh[t * 16u + k])); }
        let col = colBase + t;
        if (col < P.nB) { colPart[localBlock * P.nB + col] = pack(cr); }
      }
      workgroupBarrier();
    }
  }

  if (t < TA) {
    let row = rowBase + t;
    if (row < P.nA) { rowOut[row] = pack(run); }
  }
}

fn unpack4xU8Scaled(w: u32) -> vec4<f32> {
  return vec4<f32>(
    f32(w & 255u),
    f32((w >> 8u) & 255u),
    f32((w >> 16u) & 255u),
    f32(w >> 24u),
  ) * (1.0 / 512.0);
}

@compute @workgroup_size(16, 16)
fn nn2TileU8(@builtin(local_invocation_id) lid: vec3<u32>,
             @builtin(workgroup_id) wid: vec3<u32>) {
  let tx = lid.x;
  let ty = lid.y;
  let t = ty * 16u + tx;
  let localBlock = wid.x;
  let rowBase = (P.rowBlock0 + localBlock) * TA;
  let dim4 = P.dim4;

  var run = T2(NONE, SENT, SENT);

  let lr = t / KV;
  let lk = t % KV;

  let nTilesB = (P.nB + TB - 1u) / TB;
  for (var tb = 0u; tb < nTilesB; tb++) {
    let colBase = tb * TB;
    var acc0 = vec4<f32>(0.0);
    var acc1 = vec4<f32>(0.0);
    var acc2 = vec4<f32>(0.0);
    var acc3 = vec4<f32>(0.0);

    for (var k0 = 0u; k0 < dim4; k0 += KV) {
      let ar = rowBase + lr;
      var av = vec4<f32>(0.0);
      if (ar < P.nA) { av = unpack4xU8Scaled(Au8[ar * dim4 + k0 + lk]); }
      sh[t] = bitcast<vec4<u32>>(av);
      let bc = colBase + lr;
      var bv = vec4<f32>(0.0);
      if (bc < P.nB) { bv = unpack4xU8Scaled(Bu8[bc * dim4 + k0 + lk]); }
      sh[256u + t] = bitcast<vec4<u32>>(bv);
      workgroupBarrier();

      for (var kk = 0u; kk < KV; kk++) {
        let a0 = bitcast<vec4<f32>>(sh[ty * KV + kk]);
        let a1 = bitcast<vec4<f32>>(sh[(ty + 16u) * KV + kk]);
        let a2 = bitcast<vec4<f32>>(sh[(ty + 32u) * KV + kk]);
        let a3 = bitcast<vec4<f32>>(sh[(ty + 48u) * KV + kk]);
        let b0 = bitcast<vec4<f32>>(sh[256u + tx * KV + kk]);
        let b1 = bitcast<vec4<f32>>(sh[256u + (tx + 16u) * KV + kk]);
        let b2 = bitcast<vec4<f32>>(sh[256u + (tx + 32u) * KV + kk]);
        let b3 = bitcast<vec4<f32>>(sh[256u + (tx + 48u) * KV + kk]);
        acc0 += vec4<f32>(dot(a0, b0), dot(a0, b1), dot(a0, b2), dot(a0, b3));
        acc1 += vec4<f32>(dot(a1, b0), dot(a1, b1), dot(a1, b2), dot(a1, b3));
        acc2 += vec4<f32>(dot(a2, b0), dot(a2, b1), dot(a2, b2), dot(a2, b3));
        acc3 += vec4<f32>(dot(a3, b0), dot(a3, b1), dot(a3, b2), dot(a3, b3));
      }
      workgroupBarrier();
    }

    sh[ty * 16u + tx] = pack(rowTop2(acc0, colBase + tx));
    sh[(ty + 16u) * 16u + tx] = pack(rowTop2(acc1, colBase + tx));
    sh[(ty + 32u) * 16u + tx] = pack(rowTop2(acc2, colBase + tx));
    sh[(ty + 48u) * 16u + tx] = pack(rowTop2(acc3, colBase + tx));
    workgroupBarrier();
    if (t < TA) {
      for (var k = 0u; k < 16u; k++) { run = merge(run, unpack(sh[t * 16u + k])); }
    }
    workgroupBarrier();

    if (P.doCols == 1u) {
      let row0 = rowBase + ty;
      sh[tx * 16u + ty] = pack(colTop2(acc0.x, acc1.x, acc2.x, acc3.x, row0));
      sh[(tx + 16u) * 16u + ty] = pack(colTop2(acc0.y, acc1.y, acc2.y, acc3.y, row0));
      sh[(tx + 32u) * 16u + ty] = pack(colTop2(acc0.z, acc1.z, acc2.z, acc3.z, row0));
      sh[(tx + 48u) * 16u + ty] = pack(colTop2(acc0.w, acc1.w, acc2.w, acc3.w, row0));
      workgroupBarrier();
      if (t < TB) {
        var cr = T2(NONE, SENT, SENT);
        for (var k = 0u; k < 16u; k++) { cr = merge(cr, unpack(sh[t * 16u + k])); }
        let col = colBase + t;
        if (col < P.nB) { colPart[localBlock * P.nB + col] = pack(cr); }
      }
      workgroupBarrier();
    }
  }

  if (t < TA) {
    let row = rowBase + t;
    if (row < P.nA) { rowOut[row] = pack(run); }
  }
}

@compute @workgroup_size(64)
fn unpackU8A(@builtin(global_invocation_id) gid: vec3<u32>) {
  let idx = gid.x;
  if (idx >= P.nA * P.dim4) { return; }
  unpackedOut[idx] = unpack4xU8Scaled(Au8[idx]);
}

@compute @workgroup_size(64)
fn colReduce(@builtin(global_invocation_id) gid: vec3<u32>) {
  let j = gid.x;
  if (j >= P.nB) { return; }
  var cr = T2(NONE, SENT, SENT);
  if (P.firstChunk == 0u) { cr = unpack(colOut[j]); }
  for (var k = 0u; k < P.nBlocks; k++) { cr = merge(cr, unpack(colPart[k * P.nB + j])); }
  colOut[j] = pack(cr);
}
`;const U=Math.fround;function nt(e,t){const r=Math.floor(e.length/t),s=new Float32Array(r);for(let a=0;a<r;a++){let o=0;const i=a*t;for(let l=0;l<t;l++)o=U(o+U(e[i+l]*e[i+l]));s[a]=o}return s}function Ce(e,t,r){const s=e.best.length,a=new Uint8Array(s),o=new Float32Array(s);for(let i=0;i<s;i++){const l=Math.max(0,U(t[i]+e.s1[i])),n=Math.max(0,U(t[i]+e.s2[i]));l<U(r*n)&&(a[i]=1,o[i]=U(Math.sqrt(l)))}return{ok:a,dist:o}}function rt({rows:e,cols:t,normsA:r,normsB:s,ratioThreshold:a,crossCheck:o}){const i=U(U(a)*U(a)),l=Ce(e,r,i);let n=null;if(o){if(!t)throw new Error("selectMatches: crossCheck needs column top-2");n=Ce(t,s,i)}const p=[];for(let d=0;d<e.best.length;d++){if(!l.ok[d])continue;const w=e.best[d];n&&!(n.ok[w]&&t.best[w]===d)||p.push({ia:d,ib:w,dist:l.dist[d]})}return{matches:p,count:p.length}}const ot=512;function at(e){if(!(e instanceof Uint8Array))return e;const t=new Float32Array(e.length),r=1/ot;for(let s=0;s<e.length;s++)t[s]=e[s]*r;return t}const st=Object.freeze({tileA:64,tileB:64,workgroup:"16×16",microTile:"4×4",kChunk:16}),Ne=2**33,Ae=16,S=16,ue=256,ct=8,it=1/(512*512),Oe=new WeakMap;function qe(e){let t=Oe.get(e);if(t)return t;const r=e.createShaderModule({code:tt});return t={nn2:e.createComputePipeline({layout:"auto",compute:{module:r,entryPoint:"nn2Tile"}}),nn2U8:e.createComputePipeline({layout:"auto",compute:{module:r,entryPoint:"nn2TileU8"}}),unpackU8:e.createComputePipeline({layout:"auto",compute:{module:r,entryPoint:"unpackU8A"}}),reduce:e.createComputePipeline({layout:"auto",compute:{module:r,entryPoint:"colReduce"}})},Oe.set(e,t),t}function ut(){const e=Array.from({length:ct},()=>({rowOut:null,rowCap:0,colPart:null,partCap:0,colOut:null,colCap:0,readBuf:null,readCap:0,paramBuf:null,paramCap:0,dead:!1}));return{slots:e,free:[...e],waiters:[]}}function ze(e){e.rowOut&&e.rowOut.destroy(),e.colPart&&e.colPart.destroy(),e.colOut&&e.colOut.destroy(),e.readBuf&&e.readBuf.destroy(),e.paramBuf&&e.paramBuf.destroy(),e.rowOut=null,e.rowCap=0,e.colPart=null,e.partCap=0,e.colOut=null,e.colCap=0,e.readBuf=null,e.readCap=0,e.paramBuf=null,e.paramCap=0}function lt(e){const t=e.scratchPool;return t.free.length>0?t.free.pop():new Promise(r=>t.waiters.push(r))}function F(e,t){t.dead&&(ze(t),t.dead=!1);const r=e.scratchPool;r.waiters.length>0?r.waiters.shift()(t):r.free.push(t)}function re(e,t){return e instanceof Uint8Array&&(e.byteLength&3)===0&&(t&3)===0}function ft(e,t){const r=Math.floor(e.length/t),s=new Float32Array(r);for(let a=0;a<r;a++){let o=0;const i=a*t;for(let l=0;l<t;l++){const n=e[i+l];o+=n*n}s[a]=o*it}return s}let g=null;function pt(){return{calls:0,uploads:0,uploadBytes:0,hits:0,misses:0,evictions:0,peakBytes:0,gpuMs:0,selectMs:0}}function dt(e){const t=e.info??{};return`${[...new Set([t.vendor,t.architecture||t.description].filter(Boolean))].join(" ")||"unknown adapter"}${e.isFallback?" [software adapter]":""}`}async function ht({runId:e,cacheBudgetBytes:t}){const r=await Qe();if(!r)return{ok:!1,reason:"no WebGPU adapter"};const{device:s}=r;s.pushErrorScope("validation"),qe(s);const a=await s.popErrorScope();if(a)return{ok:!1,reason:`shader/pipeline: ${a.message}`};g&&Re(g);const o=s.limits,i=Math.max(16*2**20,Math.min(t,o.maxBufferSize??1/0));return g={runId:e,device:s,entries:new Map,bytes:0,budgetBytes:i,stats:pt(),seq:0,settledSeq:0,stagedBytes:0,gate:null,scratchPool:ut()},{ok:!0,adapter:dt(r),budgetBytes:i,geometry:st,macPerDispatch:Ne,limits:{maxStorageBufferBindingSize:o.maxStorageBufferBindingSize,maxComputeWorkgroupStorageSize:o.maxComputeWorkgroupStorageSize}}}function bt({runId:e}){if(!g||g.runId!==e)return null;const t={...g.stats,cachedAtEnd:g.entries.size};return Re(g),g=null,t}function Re(e){for(const t of e.entries.values())W(t);if(e.entries.clear(),e.bytes=0,e.scratchPool){for(const t of e.scratchPool.slots)ze(t);for(e.scratchPool.free.length=0;e.scratchPool.waiters.length>0;)e.scratchPool.waiters.shift()(null)}}function W(e){e.buf.destroy(),e.normBuf.destroy()}function yt(e,t,r,s){const{device:a}=e,o=re(t,r),i=Math.floor(t.length/r),l=i*r,n=Math.max(S,o?l:l*4),p=Math.max(S,i*4);a.pushErrorScope("out-of-memory"),a.pushErrorScope("validation");let d,w;try{d=a.createBuffer({size:n,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST}),w=a.createBuffer({size:p,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST})}finally{const m=a.popErrorScope(),u=a.popErrorScope();s&&s.push(m,u)}let M;if(o){if(i){const m=t.subarray(0,l);e.seq+=ie(a,d,m),e.stagedBytes+=m.byteLength}M=ft(t,r)}else{const m=at(t);if(i){const u=m.subarray(0,l);e.seq+=ie(a,d,u),e.stagedBytes+=u.byteLength}M=nt(m,r)}return i&&(e.seq+=ie(a,w,M),e.stagedBytes+=M.byteLength),{buf:d,normBuf:w,norms:M,n:i,dim:r,isU8:o,bytes:n+p}}function j(e,t,r){return t!=null&&e.entries.get(t)?.dim===r}function te(e,t,r,s){return!j(e,t,s)&&!r}function le(e,t,r,s,a,o){let i=0;if(!j(e,t,o)&&r){const l=Math.floor(r.length/o);i+=re(r,o)?l*(o+4):l*(o+1)*4}if(!(t!=null&&s===t&&r)&&!j(e,s,o)&&a){const l=Math.floor(a.length/o);i+=re(a,o)?l*(o+4):l*(o+1)*4}return i}function ne(e,t,r,s,a,o){if(t!=null&&e.entries.has(t)){const l=e.entries.get(t);if(l.dim===s)return e.entries.delete(t),e.entries.set(t,l),e.stats.hits++,{entry:l,ephemeral:!1};e.entries.delete(t),e.bytes-=l.bytes,W(l)}if(!r)return e.stats.misses++,{miss:!0};const i=yt(e,r,s,o);if(e.stats.uploads++,e.stats.uploadBytes+=i.bytes,t==null)return{entry:i,ephemeral:!0};for(const[l,n]of e.entries){if(e.bytes+i.bytes<=e.budgetBytes)break;a.has(l)||(e.entries.delete(l),e.bytes-=n.bytes,W(n),e.stats.evictions++)}return e.entries.set(t,i),e.bytes+=i.bytes,e.stats.peakBytes=Math.max(e.stats.peakBytes,e.bytes),{entry:i,ephemeral:!1}}function _(e,t){const r=t!=null?e.entries.get(t):null;r&&(e.entries.delete(t),e.bytes-=r.bytes,W(r))}async function wt({runId:e,idA:t,idB:r,descA:s,descB:a,dim:o,ratioThreshold:i,crossCheck:l}){const n=g;if(!n||n.runId!==e)throw new Error("GPU match run not started (call beginGpuMatchRun)");if(!(o>0)||o%Ae!==0)throw new Error(`descriptor width ${o} is not a multiple of ${Ae} — GPU kernel needs it`);const{device:p}=n,d=p.limits,w=Math.min(d.maxStorageBufferBindingSize??1/0,d.maxBufferSize??1/0),M=[s,a].map(c=>{if(!c)return 0;const f=re(c,o)?1:4;return Math.floor(c.length/o)*o*f});if(Math.max(...M)>w)throw new Error(`descriptor buffer ${Math.round(Math.max(...M)/2**20)} MB exceeds GPU binding limit ${Math.round(w/2**20)} MB`);let m=le(n,t,s,r,a,o);for(;n.gate||m>0&&m+n.stagedBytes>Ge;){if(n.gate){if(await n.gate,g!==n)throw new Error("GPU match run ended (call beginGpuMatchRun)");m=le(n,t,s,r,a,o);continue}let c;n.gate=new Promise(f=>c=f);try{if(n.seq>n.settledSeq||n.stagedBytes>0){const f=n.seq;await p.queue.onSubmittedWorkDone().catch(()=>{}),f>n.settledSeq&&(n.settledSeq=f),n.settledSeq===n.seq&&(n.stagedBytes=0)}}finally{n.gate=null,c()}if(g!==n)throw new Error("GPU match run ended (call beginGpuMatchRun)");break}let u=lt(n);if(u&&typeof u.then=="function"){if(u=await u,!u||g!==n)throw new Error("GPU match run ended (call beginGpuMatchRun)");m=le(n,t,s,r,a,o)}const v=[],Y=new Set([t,r].filter(c=>c!=null));if(te(n,t,s,o)||te(n,r,a,o)){const c=te(n,t,s,o),f=te(n,r,a,o);if(!c)if(j(n,t,o)){const k=n.entries.get(t);n.entries.delete(t),n.entries.set(t,k),n.stats.hits++}else t!=null&&s&&ne(n,t,s,o,Y,v);if(!f&&!(t!=null&&r===t))if(j(n,r,o)){const k=n.entries.get(r);n.entries.delete(r),n.entries.set(r,k),n.stats.hits++}else r!=null&&a&&ne(n,r,a,o,Y,v);if(F(n,u),v.length>0){const y=(await Promise.all(v)).find(Boolean);if(y)throw c===!1&&_(n,t),f===!1&&_(n,r),new Error(`GPU buffer allocation failed: ${y.message??y}${await X()}`)}c&&n.stats.misses++,f&&!(t!=null&&r===t)&&n.stats.misses++;const b=[];return c&&t!=null&&b.push(t),f&&r!=null&&r!==t&&b.push(r),{needs:b}}const fe=ne(n,t,s,o,Y,v),pe=ne(n,r,a,o,Y,v),E=fe.entry,G=pe.entry,x=E.n,P=G.n,H=[],Z=()=>{for(const c of H)c.destroy();H.length=0;for(const c of[fe,pe])c.ephemeral&&W(c.entry)};if(!x||!P){if(Z(),F(n,u),v.length>0){const f=(await Promise.all(v)).find(Boolean);if(f)throw _(n,t),_(n,r),new Error(`GPU buffer allocation failed: ${f.message??f}${await X()}`)}return{matches:[],count:0,nA:x,nB:P,gpuMs:0,selectMs:0,chunks:0}}const T=!!l,oe=o/4,J=Math.ceil(x/64),Ve=64*P*o;let C=Math.max(1,Math.min(J,Math.floor(Ne/Ve),d.maxComputeWorkgroupsPerDimension??65535));T&&(C=Math.max(1,Math.min(C,Math.floor(w/(P*S)))));const D=Math.ceil(J/C),A=x*S,z=T?P*S:S,L=T?C*P*S:S;if(A>w||L>w)throw Z(),F(n,u),new Error(`top-2 buffers exceed GPU binding limit (${x}×${P} kp)`);const R=A+(T?z:0),V=D*ue,de=u.rowCap<A||u.partCap<L||u.colCap<z||u.readCap<R||u.paramCap<V,{nn2:Ke,nn2U8:Ie,unpackU8:he,reduce:be}=qe(p),B=GPUBufferUsage,ae=E.isU8!==G.isU8,se=E.isU8&&G.isU8;let ye=E.buf,we=G.buf,Q=null;(de||ae)&&(p.pushErrorScope("out-of-memory"),p.pushErrorScope("validation"));try{if(u.rowCap<A&&(u.rowOut&&u.rowOut.destroy(),u.rowOut=p.createBuffer({size:A,usage:B.STORAGE|B.COPY_SRC}),u.rowCap=A),u.partCap<L&&(u.colPart&&u.colPart.destroy(),u.colPart=p.createBuffer({size:L,usage:B.STORAGE}),u.partCap=L),u.colCap<z&&(u.colOut&&u.colOut.destroy(),u.colOut=p.createBuffer({size:z,usage:B.STORAGE|B.COPY_SRC}),u.colCap=z),u.readCap<R&&(u.readBuf&&u.readBuf.destroy(),u.readBuf=p.createBuffer({size:R,usage:B.COPY_DST|B.MAP_READ}),u.readCap=R),u.paramCap<V&&(u.paramBuf&&u.paramBuf.destroy(),u.paramBuf=p.createBuffer({size:V,usage:B.UNIFORM|B.COPY_DST}),u.paramCap=V),ae){const c=E.isU8,f=c?E:G,b=Math.max(S,f.n*o*4);if(b>w)throw Z(),F(n,u),new Error(`mixed descriptor buffer exceeds GPU binding limit (${f.n}×${o})`);const k=p.createBuffer({size:b,usage:B.STORAGE});H.push(k);const y=c?u.paramBuf:p.createBuffer({size:32,usage:B.UNIFORM|B.COPY_DST});if(!c){H.push(y);const O=new Uint32Array([f.n,0,oe,0,0,0,0,0]);p.queue.writeBuffer(y,0,O),n.stagedBytes+=O.byteLength}Q={bgUnpack:p.createBindGroup({layout:he.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:y,offset:0,size:32}},{binding:8,resource:{buffer:f.buf}},{binding:10,resource:{buffer:k}}]}),workgroups:Math.ceil(f.n*oe/64)},c?ye=k:we=k}}finally{(de||ae)&&v.push(p.popErrorScope(),p.popErrorScope())}const{rowOut:ke,colPart:ge,colOut:me,readBuf:$,paramBuf:Be}=u,ve=new ArrayBuffer(V),N=new DataView(ve);for(let c=0;c<D;c++){const f=c*ue,b=c*C;N.setUint32(f+0,x,!0),N.setUint32(f+4,P,!0),N.setUint32(f+8,oe,!0),N.setUint32(f+12,b,!0),N.setUint32(f+16,Math.min(C,J-b),!0),N.setUint32(f+20,T?1:0,!0),N.setUint32(f+24,c===0?1:0,!0)}p.queue.writeBuffer(Be,0,ve),n.stagedBytes+=V;const Pe=se?Ie:Ke,De=se?8:1,Le=se?9:2,$e=performance.now();for(let c=0;c<D;c++){const f=Math.min(C,J-c*C),b={buffer:Be,offset:c*ue,size:32},k=p.createBindGroup({layout:Pe.getBindGroupLayout(0),entries:[{binding:0,resource:b},{binding:De,resource:{buffer:ye}},{binding:Le,resource:{buffer:we}},{binding:3,resource:{buffer:E.normBuf}},{binding:4,resource:{buffer:G.normBuf}},{binding:5,resource:{buffer:ke}},{binding:6,resource:{buffer:ge}}]}),y=p.createCommandEncoder(),h=y.beginComputePass();if(c===0&&Q&&(h.setPipeline(he),h.setBindGroup(0,Q.bgUnpack),h.dispatchWorkgroups(Q.workgroups)),h.setPipeline(Pe),h.setBindGroup(0,k),h.dispatchWorkgroups(f),T){const O=p.createBindGroup({layout:be.getBindGroupLayout(0),entries:[{binding:0,resource:b},{binding:6,resource:{buffer:ge}},{binding:7,resource:{buffer:me}}]});h.setPipeline(be),h.setBindGroup(0,O),h.dispatchWorkgroups(Math.ceil(P/64))}h.end(),c===D-1&&(y.copyBufferToBuffer(ke,0,$,0,A),T&&y.copyBufferToBuffer(me,0,$,A,z)),p.queue.submit([y.finish()]),n.seq++}const xe=n.seq,ce=()=>{Z(),F(n,u)};if(v.length>0){let c;try{c=(await Promise.all(v)).find(Boolean)}catch(f){c=f}if(c)throw u.dead=!0,ce(),_(n,t),_(n,r),new Error(`GPU match failed: ${c.message??c}${await X()}`)}try{await $.mapAsync(GPUMapMode.READ,0,R)}catch(c){throw u.dead=!0,ce(),_(n,t),_(n,r),new Error(`GPU match readback failed: ${c?.message??c}${await X()}`,{cause:c})}xe>n.settledSeq&&(n.settledSeq=xe),n.settledSeq===n.seq&&(n.stagedBytes=0);const Te=performance.now()-$e,Fe=E.norms,We=G.norms,Se=(c,f,b,k)=>{const y={best:new Uint32Array(c),s1:new Float32Array(c),s2:new Float32Array(c)};for(let h=0;h<c;h++){const O=(f+h)*4;y.best[h]=b[O],y.s1[h]=k[O+1],y.s2[h]=k[O+2]}return y};let Ue,Me;try{const c=$.getMappedRange(0,R),f=new Uint32Array(c),b=new Float32Array(c);Ue=Se(x,0,f,b),Me=T?Se(P,x,f,b):null}finally{$.unmap(),ce()}const je=performance.now(),Ye=rt({rows:Ue,cols:Me,normsA:Fe,normsB:We,ratioThreshold:i,crossCheck:T}),Ee=performance.now()-je;return n.stats.calls++,n.stats.gpuMs+=Te,n.stats.selectMs+=Ee,{...Ye,nA:x,nB:P,gpuMs:Te,selectMs:Ee,chunks:D}}function kt(e){return e instanceof Error?e.message:String(e)}function gt(e){const t=e.length,r=new Uint32Array(t*2),s=new Float32Array(t);for(let a=0;a<t;a++){const o=e[a];r[a*2]=o.ia,r[a*2+1]=o.ib,s[a]=o.dist}return{pairs:r,distances:s,count:t}}const mt=new Float32Array(1);new Uint32Array(mt.buffer);const I=self;I.onmessage=e=>{Bt(e.data)};async function Bt(e){if(e)try{if(e.type==="begin"){const t=await ht({runId:e.runId,cacheBudgetBytes:e.cacheBudgetBytes}),r={id:e.id,ok:!0,type:"begin",result:t};I.postMessage(r);return}if(e.type==="match"){const t=await wt({runId:e.runId,idA:e.idA,idB:e.idB,descA:e.descA,descB:e.descB,dim:e.dim,ratioThreshold:e.ratioThreshold,crossCheck:e.crossCheck});if("needs"in t){const i={id:e.id,ok:!0,type:"match",needs:t.needs};I.postMessage(i);return}const{pairs:r,distances:s,count:a}=gt(t.matches),o={id:e.id,ok:!0,type:"match",pairs:r,distances:s,count:a};I.postMessage(o,[r.buffer,s.buffer]);return}if(e.type==="end"){bt({runId:e.runId});const t={id:e.id,ok:!0,type:"end"};I.postMessage(t)}}catch(t){const r={id:e.id,ok:!1,error:kt(t)};I.postMessage(r)}}
