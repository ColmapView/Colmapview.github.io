let Ur=null,Er=null,Wa=[];function Oi(){return Er?`; device lost (${Er.reason||"unknown"}${Er.message?`: ${Er.message}`:""})`:""}async function lr(n=250){return Er||await new Promise(e=>(Wa.push(e),setTimeout(e,n))),Oi()}function Ti(){return typeof navigator<"u"&&!!navigator.gpu}const Ri=3e4;let to=0;function Fi({now:n=Date.now}={}){return Ti()?(Ur&&to&&n()-to>=Ri&&(Ur=null),Ur||(to=0,Ur=Ui().then(e=>(e||(to=n()),e))),Ur):Promise.resolve(null)}async function Ui(){try{const n=await navigator.gpu.requestAdapter({powerPreference:"high-performance"});if(!n)return null;const e={};for(const c of["maxBufferSize","maxStorageBufferBindingSize","maxTextureDimension2D"]){const f=n.limits?.[c];typeof f=="number"&&(e[c]=f)}const t=[];n.features?.has?.("subgroups")&&t.push("subgroups"),n.features?.has?.("shader-f16")&&t.push("shader-f16");let r;try{r=await n.requestDevice(t.length?{requiredLimits:e,requiredFeatures:t}:{requiredLimits:e})}catch(c){if(!t.length)throw c;console.warn?.("WebGPU optional features rejected; retrying without optional features",c),r=await n.requestDevice({requiredLimits:e})}Er=null;const o={device:r,adapter:n,info:{},limits:r.limits,isFallback:!!n.isFallbackAdapter,lossInfo:null,hasDp4a:!!navigator.gpu?.wgslLanguageFeatures?.has?.("packed_4x8_integer_dot_product"),hasSubgroups:!!r.features?.has?.("subgroups"),hasF16:!!r.features?.has?.("shader-f16")};r.lost.then(c=>{if(o.lossInfo=c??{reason:"unknown",message:"WebGPU device lost without details"},c?.reason!=="destroyed"){Er=o.lossInfo;for(const f of Wa.splice(0))f()}c?.reason!=="destroyed"&&(Ur=null)});let l={};try{l=n.info??(n.requestAdapterInfo?await n.requestAdapterInfo():{})}catch{}return o.info=l,o}catch(n){return console.warn?.("WebGPU device acquisition failed",n),null}}const Ka=4*2**20;function Gi(n){return n instanceof Uint8Array?n:ArrayBuffer.isView(n)?new Uint8Array(n.buffer,n.byteOffset,n.byteLength):new Uint8Array(n)}function ro(n,e,t,r=0,o=Ka){const l=Gi(t);if(!l.byteLength)return 0;const c=Math.max(4,Math.floor(o/4)*4);let f=0;for(let i=0;i<l.byteLength;i+=c){const u=Math.min(c,l.byteLength-i);if(u%4===0)n.queue.writeBuffer(e,r+i,l,i,u);else{const a=new Uint8Array(Math.ceil(u/4)*4);a.set(l.subarray(i,i+u)),n.queue.writeBuffer(e,r+i,a,0,a.byteLength)}n.queue.submit([]),f++}return f}var ji=`// Brute-force descriptor nearest neighbours (WebGPU backend of crates/matching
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

struct SelectParams {
  nA: u32,
  nB: u32,
  doCols: u32,
  maxCompact: u32,
  ratioSq: f32,
  invScaleSq: f32,
  _p0: u32,
  _p1: u32,
};

@group(0) @binding(11) var<uniform> S: SelectParams;
@group(0) @binding(12) var<storage, read> rowOutIn: array<vec4<u32>>;
@group(0) @binding(13) var<storage, read> colOutIn: array<vec4<u32>>;
@group(0) @binding(14) var<storage, read_write> matchHeader: array<atomic<u32>>;
@group(0) @binding(15) var<storage, read_write> matchOut: array<vec4<u32>>;

@compute @workgroup_size(64)
fn selectMutualMatchesF32(@builtin(global_invocation_id) gid: vec3<u32>) {
  let i = gid.x;
  if (i >= S.nA) { return; }
  let r = unpack(rowOutIn[i]);
  if (r.b == NONE || r.b >= S.nB || r.s1 == SENT) { return; }
  let d1 = max(0.0, normA[i] + r.s1);
  var d2: f32 = SENT;
  if (r.s2 != SENT) {
    d2 = max(0.0, normA[i] + r.s2);
  }
  if (!(d1 < S.ratioSq * d2)) { return; }
  let j = r.b;
  if (S.doCols == 1u) {
    let c = unpack(colOutIn[j]);
    if (c.b != i || c.s1 == SENT) { return; }
    let d1b = max(0.0, normB[j] + c.s1);
    var d2b: f32 = SENT;
    if (c.s2 != SENT) {
      d2b = max(0.0, normB[j] + c.s2);
    }
    if (!(d1b < S.ratioSq * d2b)) { return; }
  }
  let slot = atomicAdd(&matchHeader[0], 1u);
  if (slot < S.maxCompact) {
    matchOut[slot] = vec4<u32>(i, j, bitcast<u32>(sqrt(d1)), 0u);
  }
}
`,pa=`// Exact integer DP4A (\`dot4U8Packed\`) brute-force descriptor matcher for stored
// uint8 RootSIFT descriptors (dim <= 256). Computes exact integer squared norms
// and exact integer s-space top-2 records:
//
//   norm_u32(v) = sum(v_k^2)                  (<= 256 * 255^2 = 16,646,400)
//   s_row(i,j)  = normB[j] - 2 * dot(a_i,b_j) (fits comfortably in signed i32)
//   s_col(i,j)  = normA[i] - 2 * dot(a_i,b_j)
//
// Note: 2^-18 = 1/512^2 is an exact power of two in IEEE-754 float32, so
// converting back via f32(normA[i] + sInt) * invScaleSq preserves exact parity
// with core/features/nnSelect.js \`selectMatches\`.
//
// Shared memory is a single 16 KiB array (\`array<vec4<u32>, 1024>\`) with two lives:
//   - dot phase:    [0,256) A tile, [256,512) B tile (64 rows x 16 u32 = 64 u8 dims)
//   - reduce phase: [0,1024) one top-2 record per (row|col, lane)
//
// Bindings are split so every entry point only references read-only storage for
// inputs and read_write storage for buffers it actually writes (zero
// \`gpu.readwrite_binding_unused_write\` validation warnings).

struct Params {
  nA: u32,
  nB: u32,
  dim4: u32,       // descriptor width / 4 (u32 words per row); any dim4 >= 0 works
  rowBlock0: u32,  // first TA-row block of this dispatch
  nBlocks: u32,    // row blocks in this dispatch (colReduceInt folds this many partials)
  doCols: u32,     // 1 => also produce the column top-2 (cross-check)
  firstChunk: u32, // colReduceInt: 1 => colOut holds no earlier result yet
  _pad: u32,
};

struct SelectParams {
  nA: u32,
  nB: u32,
  doCols: u32,
  maxCompact: u32,
  ratioSq: f32,
  invScaleSq: f32,
  _p0: u32,
  _p1: u32,
};

@group(0) @binding(0) var<uniform> P: Params;
@group(0) @binding(1) var<storage, read> Au8: array<u32>;
@group(0) @binding(2) var<storage, read> Bu8: array<u32>;
@group(0) @binding(3) var<storage, read> normA: array<u32>;
@group(0) @binding(4) var<storage, read> normB: array<u32>;
@group(0) @binding(5) var<storage, read_write> rowOut: array<vec4<u32>>;
@group(0) @binding(6) var<storage, read_write> colPart: array<vec4<u32>>;
@group(0) @binding(7) var<storage, read_write> normOutU32: array<u32>;
@group(0) @binding(8) var<storage, read> colPartIn: array<vec4<u32>>;
@group(0) @binding(9) var<storage, read_write> colOut: array<vec4<u32>>;
@group(0) @binding(10) var<uniform> S: SelectParams;
@group(0) @binding(11) var<storage, read> rowOutIn: array<vec4<u32>>;
@group(0) @binding(12) var<storage, read> colOutIn: array<vec4<u32>>;
@group(0) @binding(13) var<storage, read_write> matchHeader: array<atomic<u32>>;
@group(0) @binding(14) var<storage, read_write> matchOut: array<vec4<u32>>;

const TA: u32 = 64u;
const TB: u32 = 64u;
const KV_U32: u32 = 16u;       // 16 u32 words = 64 u8 dims per K-tile
const KV_VEC4: u32 = 4u;       // 4 vec4<u32> per row per K-tile
const NONE: u32 = 0xffffffffu; // "no candidate" index — loses every tie
const SENT_I32: i32 = 0x7fffffff;
const SENT_F32: f32 = 0x1.fffffep+127f;

// Exact 16 KiB shared memory (fits default maxComputeWorkgroupStorageSize).
var<workgroup> sh: array<vec4<u32>, 1024>;

struct T2I { b: u32, s1: i32, s2: i32 };

fn mergeInt(x: T2I, y: T2I) -> T2I {
  let yWins = y.s1 < x.s1 || (y.s1 == x.s1 && y.b < x.b);
  return T2I(
    select(x.b, y.b, yWins),
    min(x.s1, y.s1),
    min(min(x.s2, y.s2), max(x.s1, y.s1)),
  );
}

fn packInt(t: T2I) -> vec4<u32> {
  return vec4<u32>(t.b, bitcast<u32>(t.s1), bitcast<u32>(t.s2), 0u);
}

fn unpackInt(v: vec4<u32>) -> T2I {
  return T2I(v.x, bitcast<i32>(v.y), bitcast<i32>(v.z));
}

fn dot4x4(a: vec4<u32>, b: vec4<u32>) -> u32 {
  return dot4U8Packed(a.x, b.x)
       + dot4U8Packed(a.y, b.y)
       + dot4U8Packed(a.z, b.z)
       + dot4U8Packed(a.w, b.w);
}

fn rowTop2Int(acc: vec4<u32>, col0: u32) -> T2I {
  var c2 = T2I(NONE, SENT_I32, SENT_I32);
  if (col0 < P.nB) {
    c2 = mergeInt(c2, T2I(col0, i32(normB[col0]) - 2 * i32(acc.x), SENT_I32));
  }
  let c1 = col0 + 16u;
  if (c1 < P.nB) {
    c2 = mergeInt(c2, T2I(c1, i32(normB[c1]) - 2 * i32(acc.y), SENT_I32));
  }
  let c2i = col0 + 32u;
  if (c2i < P.nB) {
    c2 = mergeInt(c2, T2I(c2i, i32(normB[c2i]) - 2 * i32(acc.z), SENT_I32));
  }
  let c3 = col0 + 48u;
  if (c3 < P.nB) {
    c2 = mergeInt(c2, T2I(c3, i32(normB[c3]) - 2 * i32(acc.w), SENT_I32));
  }
  return c2;
}

fn colTop2IntCached(d0: u32, d1: u32, d2: u32, d3: u32, row0: u32, nA0: i32, nA1: i32, nA2: i32, nA3: i32) -> T2I {
  var c2 = T2I(NONE, SENT_I32, SENT_I32);
  if (row0 < P.nA) {
    c2 = mergeInt(c2, T2I(row0, nA0 - 2 * i32(d0), SENT_I32));
  }
  let r1 = row0 + 16u;
  if (r1 < P.nA) {
    c2 = mergeInt(c2, T2I(r1, nA1 - 2 * i32(d1), SENT_I32));
  }
  let r2 = row0 + 32u;
  if (r2 < P.nA) {
    c2 = mergeInt(c2, T2I(r2, nA2 - 2 * i32(d2), SENT_I32));
  }
  let r3 = row0 + 48u;
  if (r3 < P.nA) {
    c2 = mergeInt(c2, T2I(r3, nA3 - 2 * i32(d3), SENT_I32));
  }
  return c2;
}

@compute @workgroup_size(64)
fn computeNormsU8(@builtin(global_invocation_id) gid: vec3<u32>) {
  let i = gid.x;
  if (i >= P.nA) { return; }
  let dim4 = P.dim4;
  let off = i * dim4;
  var s: u32 = 0u;
  for (var k = 0u; k < dim4; k++) {
    let w = Au8[off + k];
    s += dot4U8Packed(w, w);
  }
  normOutU32[i] = s;
}

@compute @workgroup_size(16, 16)
fn nn2TileDp4a(@builtin(local_invocation_id) lid: vec3<u32>,
               @builtin(workgroup_id) wid: vec3<u32>) {
  let tx = lid.x;
  let ty = lid.y;
  let t = ty * 16u + tx;
  let localBlock = wid.x;
  let rowBase = (P.rowBlock0 + localBlock) * TA;
  let dim4 = P.dim4;

  var run = T2I(NONE, SENT_I32, SENT_I32);

  // Cooperative-load mapping: 256 threads <-> 64 rows x 4 vec4<u32> (= 16 u32 words).
  let lr = t / KV_VEC4;
  let lq = t % KV_VEC4;

  // Hoist normA loads into registers once across all B tiles.
  let row0 = rowBase + ty;
  var nA0: i32 = 0;
  var nA1: i32 = 0;
  var nA2: i32 = 0;
  var nA3: i32 = 0;
  if (P.doCols == 1u) {
    if (row0 < P.nA) { nA0 = i32(normA[row0]); }
    if (row0 + 16u < P.nA) { nA1 = i32(normA[row0 + 16u]); }
    if (row0 + 32u < P.nA) { nA2 = i32(normA[row0 + 32u]); }
    if (row0 + 48u < P.nA) { nA3 = i32(normA[row0 + 48u]); }
  }

  let nTilesB = (P.nB + TB - 1u) / TB;
  for (var tb = 0u; tb < nTilesB; tb++) {
    let colBase = tb * TB;
    // Named registers (never indexed local arrays — Firefox Naga rule).
    var acc0 = vec4<u32>(0u);
    var acc1 = vec4<u32>(0u);
    var acc2 = vec4<u32>(0u);
    var acc3 = vec4<u32>(0u);

    for (var k0 = 0u; k0 < dim4; k0 += KV_U32) {
      let kBase = k0 + lq * 4u;
      let ar = rowBase + lr;
      var av = vec4<u32>(0u);
      if (ar < P.nA) {
        let rowOff = ar * dim4;
        if (kBase + 3u < dim4) {
          av = vec4<u32>(
            Au8[rowOff + kBase],
            Au8[rowOff + kBase + 1u],
            Au8[rowOff + kBase + 2u],
            Au8[rowOff + kBase + 3u],
          );
        } else {
          if (kBase < dim4) { av.x = Au8[rowOff + kBase]; }
          if (kBase + 1u < dim4) { av.y = Au8[rowOff + kBase + 1u]; }
          if (kBase + 2u < dim4) { av.z = Au8[rowOff + kBase + 2u]; }
        }
      }
      sh[t] = av;

      let bc = colBase + lr;
      var bv = vec4<u32>(0u);
      if (bc < P.nB) {
        let colOff = bc * dim4;
        if (kBase + 3u < dim4) {
          bv = vec4<u32>(
            Bu8[colOff + kBase],
            Bu8[colOff + kBase + 1u],
            Bu8[colOff + kBase + 2u],
            Bu8[colOff + kBase + 3u],
          );
        } else {
          if (kBase < dim4) { bv.x = Bu8[colOff + kBase]; }
          if (kBase + 1u < dim4) { bv.y = Bu8[colOff + kBase + 1u]; }
          if (kBase + 2u < dim4) { bv.z = Bu8[colOff + kBase + 2u]; }
        }
      }
      sh[256u + t] = bv;
      workgroupBarrier();

      for (var kk = 0u; kk < KV_VEC4; kk++) {
        let a0 = sh[ty * KV_VEC4 + kk];
        let a1 = sh[(ty + 16u) * KV_VEC4 + kk];
        let a2 = sh[(ty + 32u) * KV_VEC4 + kk];
        let a3 = sh[(ty + 48u) * KV_VEC4 + kk];
        let b0 = sh[256u + tx * KV_VEC4 + kk];
        let b1 = sh[256u + (tx + 16u) * KV_VEC4 + kk];
        let b2 = sh[256u + (tx + 32u) * KV_VEC4 + kk];
        let b3 = sh[256u + (tx + 48u) * KV_VEC4 + kk];
        acc0 += vec4<u32>(dot4x4(a0, b0), dot4x4(a0, b1), dot4x4(a0, b2), dot4x4(a0, b3));
        acc1 += vec4<u32>(dot4x4(a1, b0), dot4x4(a1, b1), dot4x4(a1, b2), dot4x4(a1, b3));
        acc2 += vec4<u32>(dot4x4(a2, b0), dot4x4(a2, b1), dot4x4(a2, b2), dot4x4(a2, b3));
        acc3 += vec4<u32>(dot4x4(a3, b0), dot4x4(a3, b1), dot4x4(a3, b2), dot4x4(a3, b3));
      }
      workgroupBarrier();
    }

    // Row reduce via reused shared memory.
    sh[ty * 16u + tx] = packInt(rowTop2Int(acc0, colBase + tx));
    sh[(ty + 16u) * 16u + tx] = packInt(rowTop2Int(acc1, colBase + tx));
    sh[(ty + 32u) * 16u + tx] = packInt(rowTop2Int(acc2, colBase + tx));
    sh[(ty + 48u) * 16u + tx] = packInt(rowTop2Int(acc3, colBase + tx));
    workgroupBarrier();
    if (t < TA) {
      for (var k = 0u; k < 16u; k++) { run = mergeInt(run, unpackInt(sh[t * 16u + k])); }
    }
    workgroupBarrier();

    // Column reduce via reused shared memory.
    if (P.doCols == 1u) {
      sh[tx * 16u + ty] = packInt(colTop2IntCached(acc0.x, acc1.x, acc2.x, acc3.x, row0, nA0, nA1, nA2, nA3));
      sh[(tx + 16u) * 16u + ty] = packInt(colTop2IntCached(acc0.y, acc1.y, acc2.y, acc3.y, row0, nA0, nA1, nA2, nA3));
      sh[(tx + 32u) * 16u + ty] = packInt(colTop2IntCached(acc0.z, acc1.z, acc2.z, acc3.z, row0, nA0, nA1, nA2, nA3));
      sh[(tx + 48u) * 16u + ty] = packInt(colTop2IntCached(acc0.w, acc1.w, acc2.w, acc3.w, row0, nA0, nA1, nA2, nA3));
      workgroupBarrier();
      if (t < TB) {
        var cr = T2I(NONE, SENT_I32, SENT_I32);
        for (var k = 0u; k < 16u; k++) { cr = mergeInt(cr, unpackInt(sh[t * 16u + k])); }
        let col = colBase + t;
        if (col < P.nB) { colPart[localBlock * P.nB + col] = packInt(cr); }
      }
      workgroupBarrier();
    }
  }

  if (t < TA) {
    let row = rowBase + t;
    if (row < P.nA) { rowOut[row] = packInt(run); }
  }
}

@compute @workgroup_size(64)
fn colReduceInt(@builtin(global_invocation_id) gid: vec3<u32>) {
  let j = gid.x;
  if (j >= P.nB) { return; }
  var cr = T2I(NONE, SENT_I32, SENT_I32);
  if (P.firstChunk == 0u) { cr = unpackInt(colOut[j]); }
  for (var k = 0u; k < P.nBlocks; k++) {
    cr = mergeInt(cr, unpackInt(colPartIn[k * P.nB + j]));
  }
  colOut[j] = packInt(cr);
}

@compute @workgroup_size(64)
fn selectMutualMatches(@builtin(global_invocation_id) gid: vec3<u32>) {
  let i = gid.x;
  if (i >= S.nA) { return; }
  let r = unpackInt(rowOutIn[i]);
  if (r.b == NONE || r.b >= S.nB || r.s1 == SENT_I32) { return; }
  let na = i32(normA[i]);
  let d1 = max(0.0, f32(na + r.s1) * S.invScaleSq);
  var d2: f32 = SENT_F32;
  if (r.s2 != SENT_I32) {
    d2 = max(0.0, f32(na + r.s2) * S.invScaleSq);
  }
  if (!(d1 < S.ratioSq * d2)) { return; }
  let j = r.b;
  if (S.doCols == 1u) {
    let c = unpackInt(colOutIn[j]);
    if (c.b != i || c.s1 == SENT_I32) { return; }
    let nb = i32(normB[j]);
    let d1b = max(0.0, f32(nb + c.s1) * S.invScaleSq);
    var d2b: f32 = SENT_F32;
    if (c.s2 != SENT_I32) {
      d2b = max(0.0, f32(nb + c.s2) * S.invScaleSq);
    }
    if (!(d1b < S.ratioSq * d2b)) { return; }
  }
  let slot = atomicAdd(&matchHeader[0], 1u);
  if (slot < S.maxCompact) {
    matchOut[slot] = vec4<u32>(i, j, bitcast<u32>(sqrt(d1)), 0u);
  }
}
`,Di=`enable f16;

// F16-staged brute-force descriptor matcher for GPUs without DP4A (e.g., Apple/Metal)
// that advertise \`shader-f16\`. Stores unpacked uint8 RootSIFT values (x 1/512, exact
// in f16 since 2^-9 and 0..255 are exact) natively as vec4<f16> in shared memory
// (zero pack2x16float/unpack2x16float overhead) while accumulating dot products in f32.

struct Params {
  nA: u32,
  nB: u32,
  dim4: u32,       // descriptor width / 4 (u32 words per row)
  rowBlock0: u32,
  nBlocks: u32,
  doCols: u32,
  firstChunk: u32,
  _pad: u32,
};

@group(0) @binding(0) var<uniform> P: Params;
@group(0) @binding(1) var<storage, read> Au8: array<u32>;
@group(0) @binding(2) var<storage, read> Bu8: array<u32>;
@group(0) @binding(3) var<storage, read> normA: array<f32>;
@group(0) @binding(4) var<storage, read> normB: array<f32>;
@group(0) @binding(5) var<storage, read_write> rowOut: array<vec4<u32>>;
@group(0) @binding(6) var<storage, read_write> colPart: array<vec4<u32>>;

const TA: u32 = 64u;
const TB: u32 = 64u;
const KV: u32 = 4u;            // 4 vec4<u32> = 8 vec4<f16> = 32 u8 dims per K-tile
const KV_F16: u32 = 8u;        // 8 vec4<f16> per row per K-tile
const KV_U32: u32 = 8u;        // 8 u32 words per row per K-tile
const NONE: u32 = 0xffffffffu;
const SENT: f32 = 0x1.fffffep+127f;

// 8 KiB native f16 tile storage + 4 KiB reduction scratch = 12 KiB total (fits 16 KiB limit).
var<workgroup> shF16: array<vec4<f16>, 1024>;
var<workgroup> shRed: array<vec4<u32>, 256>;

struct T2 { b: u32, s1: f32, s2: f32 };

fn merge(x: T2, y: T2) -> T2 {
  let yWins = y.s1 < x.s1 || (y.s1 == x.s1 && y.b < x.b);
  return T2(select(x.b, y.b, yWins), min(x.s1, y.s1), min(min(x.s2, y.s2), max(x.s1, y.s1)));
}

fn pack(t: T2) -> vec4<u32> {
  return vec4<u32>(t.b, bitcast<u32>(t.s1), bitcast<u32>(t.s2), 0u);
}

fn unpack4xU8ToF16(w: u32) -> vec4<f16> {
  return vec4<f16>(
    f16(w & 255u),
    f16((w >> 8u) & 255u),
    f16((w >> 16u) & 255u),
    f16(w >> 24u),
  ) * f16(1.0 / 512.0);
}

fn rowTop2(acc: vec4<f32>, col0: u32) -> T2 {
  var c2 = T2(NONE, SENT, SENT);
  if (col0 < P.nB) { c2 = merge(c2, T2(col0, normB[col0] - 2.0 * acc.x, SENT)); }
  let c1 = col0 + 16u;
  if (c1 < P.nB) { c2 = merge(c2, T2(c1, normB[c1] - 2.0 * acc.y, SENT)); }
  let c2i = col0 + 32u;
  if (c2i < P.nB) { c2 = merge(c2, T2(c2i, normB[c2i] - 2.0 * acc.z, SENT)); }
  let c3 = col0 + 48u;
  if (c3 < P.nB) { c2 = merge(c2, T2(c3, normB[c3] - 2.0 * acc.w, SENT)); }
  return c2;
}

fn colTop2Cached(d0: f32, d1: f32, d2: f32, d3: f32, row0: u32, nA0: f32, nA1: f32, nA2: f32, nA3: f32) -> T2 {
  var c2 = T2(NONE, SENT, SENT);
  if (row0 < P.nA) { c2 = merge(c2, T2(row0, nA0 - 2.0 * d0, SENT)); }
  let r1 = row0 + 16u;
  if (r1 < P.nA) { c2 = merge(c2, T2(r1, nA1 - 2.0 * d1, SENT)); }
  let r2 = row0 + 32u;
  if (r2 < P.nA) { c2 = merge(c2, T2(r2, nA2 - 2.0 * d2, SENT)); }
  let r3 = row0 + 48u;
  if (r3 < P.nA) { c2 = merge(c2, T2(r3, nA3 - 2.0 * d3, SENT)); }
  return c2;
}

@compute @workgroup_size(16, 16)
fn nn2TileF16(@builtin(local_invocation_id) lid: vec3<u32>,
              @builtin(workgroup_id) wid: vec3<u32>) {
  let tx = lid.x;
  let ty = lid.y;
  let t = ty * 16u + tx;
  let localBlock = wid.x;
  let rowBase = (P.rowBlock0 + localBlock) * TA;
  let dim4 = P.dim4;

  var run0 = T2(NONE, SENT, SENT);
  var run1 = T2(NONE, SENT, SENT);
  var run2 = T2(NONE, SENT, SENT);
  var run3 = T2(NONE, SENT, SENT);

  let row0 = rowBase + ty;
  var nA0: f32 = 0.0;
  var nA1: f32 = 0.0;
  var nA2: f32 = 0.0;
  var nA3: f32 = 0.0;
  if (P.doCols == 1u) {
    if (row0 < P.nA) { nA0 = normA[row0]; }
    if (row0 + 16u < P.nA) { nA1 = normA[row0 + 16u]; }
    if (row0 + 32u < P.nA) { nA2 = normA[row0 + 32u]; }
    if (row0 + 48u < P.nA) { nA3 = normA[row0 + 48u]; }
  }

  let lr = t / KV;
  let lk = t % KV;

  let nTilesB = (P.nB + TB - 1u) / TB;
  for (var tb = 0u; tb < nTilesB; tb++) {
    let colBase = tb * TB;
    var acc0 = vec4<f32>(0.0);
    var acc1 = vec4<f32>(0.0);
    var acc2 = vec4<f32>(0.0);
    var acc3 = vec4<f32>(0.0);

    for (var k0 = 0u; k0 < dim4; k0 += KV_U32) {
      let kIdx = k0 + lk * 2u;
      let ar = rowBase + lr;
      var aLo = vec4<f16>(0.0h);
      var aHi = vec4<f16>(0.0h);
      if (ar < P.nA) {
        let rowOff = ar * dim4;
        if (kIdx < dim4) { aLo = unpack4xU8ToF16(Au8[rowOff + kIdx]); }
        if (kIdx + 1u < dim4) { aHi = unpack4xU8ToF16(Au8[rowOff + kIdx + 1u]); }
      }
      shF16[t * 2u] = aLo;
      shF16[t * 2u + 1u] = aHi;

      let bc = colBase + lr;
      var bLo = vec4<f16>(0.0h);
      var bHi = vec4<f16>(0.0h);
      if (bc < P.nB) {
        let colOff = bc * dim4;
        if (kIdx < dim4) { bLo = unpack4xU8ToF16(Bu8[colOff + kIdx]); }
        if (kIdx + 1u < dim4) { bHi = unpack4xU8ToF16(Bu8[colOff + kIdx + 1u]); }
      }
      shF16[512u + t * 2u] = bLo;
      shF16[512u + t * 2u + 1u] = bHi;
      workgroupBarrier();

      for (var kk = 0u; kk < KV_F16; kk++) {
        let a0 = vec4<f32>(shF16[ty * KV_F16 + kk]);
        let a1 = vec4<f32>(shF16[(ty + 16u) * KV_F16 + kk]);
        let a2 = vec4<f32>(shF16[(ty + 32u) * KV_F16 + kk]);
        let a3 = vec4<f32>(shF16[(ty + 48u) * KV_F16 + kk]);
        let b0 = vec4<f32>(shF16[512u + tx * KV_F16 + kk]);
        let b1 = vec4<f32>(shF16[512u + (tx + 16u) * KV_F16 + kk]);
        let b2 = vec4<f32>(shF16[512u + (tx + 32u) * KV_F16 + kk]);
        let b3 = vec4<f32>(shF16[512u + (tx + 48u) * KV_F16 + kk]);
        acc0 += vec4<f32>(dot(a0, b0), dot(a0, b1), dot(a0, b2), dot(a0, b3));
        acc1 += vec4<f32>(dot(a1, b0), dot(a1, b1), dot(a1, b2), dot(a1, b3));
        acc2 += vec4<f32>(dot(a2, b0), dot(a2, b1), dot(a2, b2), dot(a2, b3));
        acc3 += vec4<f32>(dot(a3, b0), dot(a3, b1), dot(a3, b2), dot(a3, b3));
      }
      workgroupBarrier();
    }

    // 4 micro-rounds of 16-row reduction inside 4 KiB shRed.
    shRed[t] = pack(rowTop2(acc0, colBase + tx));
    workgroupBarrier();
    if (tx == 0u) {
      for (var k = 0u; k < 16u; k++) {
        let v = shRed[ty * 16u + k];
        run0 = merge(run0, T2(v.x, bitcast<f32>(v.y), bitcast<f32>(v.z)));
      }
    }
    workgroupBarrier();

    shRed[t] = pack(rowTop2(acc1, colBase + tx));
    workgroupBarrier();
    if (tx == 0u) {
      for (var k = 0u; k < 16u; k++) {
        let v = shRed[ty * 16u + k];
        run1 = merge(run1, T2(v.x, bitcast<f32>(v.y), bitcast<f32>(v.z)));
      }
    }
    workgroupBarrier();

    shRed[t] = pack(rowTop2(acc2, colBase + tx));
    workgroupBarrier();
    if (tx == 0u) {
      for (var k = 0u; k < 16u; k++) {
        let v = shRed[ty * 16u + k];
        run2 = merge(run2, T2(v.x, bitcast<f32>(v.y), bitcast<f32>(v.z)));
      }
    }
    workgroupBarrier();

    shRed[t] = pack(rowTop2(acc3, colBase + tx));
    workgroupBarrier();
    if (tx == 0u) {
      for (var k = 0u; k < 16u; k++) {
        let v = shRed[ty * 16u + k];
        run3 = merge(run3, T2(v.x, bitcast<f32>(v.y), bitcast<f32>(v.z)));
      }
    }
    workgroupBarrier();

    if (P.doCols == 1u) {
      shRed[tx * 16u + ty] = pack(colTop2Cached(acc0.x, acc1.x, acc2.x, acc3.x, row0, nA0, nA1, nA2, nA3));
      workgroupBarrier();
      if (t < 16u) {
        var cr = T2(NONE, SENT, SENT);
        for (var k = 0u; k < 16u; k++) {
          let v = shRed[t * 16u + k];
          cr = merge(cr, T2(v.x, bitcast<f32>(v.y), bitcast<f32>(v.z)));
        }
        let col = colBase + t;
        if (col < P.nB) { colPart[localBlock * P.nB + col] = pack(cr); }
      }
      workgroupBarrier();

      shRed[tx * 16u + ty] = pack(colTop2Cached(acc0.y, acc1.y, acc2.y, acc3.y, row0, nA0, nA1, nA2, nA3));
      workgroupBarrier();
      if (t < 16u) {
        var cr = T2(NONE, SENT, SENT);
        for (var k = 0u; k < 16u; k++) {
          let v = shRed[t * 16u + k];
          cr = merge(cr, T2(v.x, bitcast<f32>(v.y), bitcast<f32>(v.z)));
        }
        let col = colBase + 16u + t;
        if (col < P.nB) { colPart[localBlock * P.nB + col] = pack(cr); }
      }
      workgroupBarrier();

      shRed[tx * 16u + ty] = pack(colTop2Cached(acc0.z, acc1.z, acc2.z, acc3.z, row0, nA0, nA1, nA2, nA3));
      workgroupBarrier();
      if (t < 16u) {
        var cr = T2(NONE, SENT, SENT);
        for (var k = 0u; k < 16u; k++) {
          let v = shRed[t * 16u + k];
          cr = merge(cr, T2(v.x, bitcast<f32>(v.y), bitcast<f32>(v.z)));
        }
        let col = colBase + 32u + t;
        if (col < P.nB) { colPart[localBlock * P.nB + col] = pack(cr); }
      }
      workgroupBarrier();

      shRed[tx * 16u + ty] = pack(colTop2Cached(acc0.w, acc1.w, acc2.w, acc3.w, row0, nA0, nA1, nA2, nA3));
      workgroupBarrier();
      if (t < 16u) {
        var cr = T2(NONE, SENT, SENT);
        for (var k = 0u; k < 16u; k++) {
          let v = shRed[t * 16u + k];
          cr = merge(cr, T2(v.x, bitcast<f32>(v.y), bitcast<f32>(v.z)));
        }
        let col = colBase + 48u + t;
        if (col < P.nB) { colPart[localBlock * P.nB + col] = pack(cr); }
      }
      workgroupBarrier();
    }
  }

  if (tx == 0u) {
    if (row0 < P.nA) { rowOut[row0] = pack(run0); }
    if (row0 + 16u < P.nA) { rowOut[row0 + 16u] = pack(run1); }
    if (row0 + 32u < P.nA) { rowOut[row0 + 32u] = pack(run2); }
    if (row0 + 48u < P.nA) { rowOut[row0 + 48u] = pack(run3); }
  }
}
`;const ma=34028234663852886e22,cr=Math.fround;function Ni(n,e){const t=Math.floor(n.length/e),r=new Float32Array(t);for(let o=0;o<t;o++){let l=0;const c=o*e;for(let f=0;f<e;f++)l=cr(l+cr(n[c+f]*n[c+f]));r[o]=l}return r}function ga(n,e,t){const r=n.best.length,o=new Uint8Array(r),l=new Float32Array(r);for(let c=0;c<r;c++){const f=Math.max(0,cr(e[c]+n.s1[c])),i=Math.max(0,cr(e[c]+n.s2[c]));f<cr(t*i)&&(o[c]=1,l[c]=cr(Math.sqrt(f)))}return{ok:o,dist:l}}function Li({rows:n,cols:e,normsA:t,normsB:r,ratioThreshold:o,crossCheck:l}){const c=cr(cr(o)*cr(o)),f=ga(n,t,c);let i=null;if(l){if(!e)throw new Error("selectMatches: crossCheck needs column top-2");i=ga(e,r,c)}const u=[];for(let a=0;a<n.best.length;a++){if(!f.ok[a])continue;const s=n.best[a];i&&!(i.ok[s]&&e.best[s]===a)||u.push({ia:a,ib:s,dist:f.dist[a]})}return{matches:u,count:u.length}}const Xa=512;function zi(n){if(!(n instanceof Uint8Array))return n;const e=new Float32Array(n.length),t=1/Xa;for(let r=0;r<n.length;r++)e[r]=n[r]*t;return e}const Ha=Object.freeze({tileA:64,tileB:64,workgroup:"16×16",microTile:"4×4",kChunk:16}),bo=2**33,ya=16,$e=16,$t=256,eo=256,qi=8,_r=1/(512*512),ba=2147483647,Mo=256,ha=16,Zo=4096,Vi=2,Gr=16,jr=Zo*$e,ho=Gr+jr,Yi=`
// Strictly disjoint binary-tree reduction across the 16 contiguous tx lanes
// (unlike butterfly ShuffleXor, ShuffleDown never merges a candidate with itself,
// preserving exact duplicate-value s2 ties in multiset top-2).
fn sgRowReduceInt(v: T2I, sgLane: u32) -> T2I {
  var r = v;
  let sub = sgLane & 15u;
  let b8 = subgroupShuffleDown(r.b, 8u);
  let s1_8 = subgroupShuffleDown(r.s1, 8u);
  let s2_8 = subgroupShuffleDown(r.s2, 8u);
  if (sub < 8u) { r = mergeInt(r, T2I(b8, s1_8, s2_8)); }
  let b4 = subgroupShuffleDown(r.b, 4u);
  let s1_4 = subgroupShuffleDown(r.s1, 4u);
  let s2_4 = subgroupShuffleDown(r.s2, 4u);
  if (sub < 4u) { r = mergeInt(r, T2I(b4, s1_4, s2_4)); }
  let b2 = subgroupShuffleDown(r.b, 2u);
  let s1_2 = subgroupShuffleDown(r.s1, 2u);
  let s2_2 = subgroupShuffleDown(r.s2, 2u);
  if (sub < 2u) { r = mergeInt(r, T2I(b2, s1_2, s2_2)); }
  let b1 = subgroupShuffleDown(r.b, 1u);
  let s1_1 = subgroupShuffleDown(r.s1, 1u);
  let s2_1 = subgroupShuffleDown(r.s2, 1u);
  if (sub == 0u) { r = mergeInt(r, T2I(b1, s1_1, s2_1)); }
  return r;
}

@compute @workgroup_size(256)
fn nn2TileDp4aSg(@builtin(local_invocation_id) lid: vec3<u32>,
                 @builtin(workgroup_id) wid: vec3<u32>,
                 @builtin(subgroup_invocation_id) sgLane: u32) {
  let t = lid.x;
  let tx = t & 15u;
  let ty = t >> 4u;
  let localBlock = wid.x;
  let rowBase = (P.rowBlock0 + localBlock) * TA;
  let dim4 = P.dim4;

  var run0 = T2I(NONE, SENT_I32, SENT_I32);
  var run1 = T2I(NONE, SENT_I32, SENT_I32);
  var run2 = T2I(NONE, SENT_I32, SENT_I32);
  var run3 = T2I(NONE, SENT_I32, SENT_I32);

  let lr = t / KV_VEC4;
  let lq = t % KV_VEC4;

  // Hoist normA loads into registers once across all B tiles.
  let row0 = rowBase + ty;
  var nA0: i32 = 0;
  var nA1: i32 = 0;
  var nA2: i32 = 0;
  var nA3: i32 = 0;
  if (P.doCols == 1u) {
    if (row0 < P.nA) { nA0 = i32(normA[row0]); }
    if (row0 + 16u < P.nA) { nA1 = i32(normA[row0 + 16u]); }
    if (row0 + 32u < P.nA) { nA2 = i32(normA[row0 + 32u]); }
    if (row0 + 48u < P.nA) { nA3 = i32(normA[row0 + 48u]); }
  }

  let nTilesB = (P.nB + TB - 1u) / TB;
  for (var tb = 0u; tb < nTilesB; tb++) {
    let colBase = tb * TB;
    var acc0 = vec4<u32>(0u);
    var acc1 = vec4<u32>(0u);
    var acc2 = vec4<u32>(0u);
    var acc3 = vec4<u32>(0u);

    for (var k0 = 0u; k0 < dim4; k0 += KV_U32) {
      let kBase = k0 + lq * 4u;
      let ar = rowBase + lr;
      var av = vec4<u32>(0u);
      if (ar < P.nA) {
        let rowOff = ar * dim4;
        if (kBase + 3u < dim4) {
          av = vec4<u32>(
            Au8[rowOff + kBase],
            Au8[rowOff + kBase + 1u],
            Au8[rowOff + kBase + 2u],
            Au8[rowOff + kBase + 3u],
          );
        } else {
          if (kBase < dim4) { av.x = Au8[rowOff + kBase]; }
          if (kBase + 1u < dim4) { av.y = Au8[rowOff + kBase + 1u]; }
          if (kBase + 2u < dim4) { av.z = Au8[rowOff + kBase + 2u]; }
        }
      }
      sh[t] = av;

      let bc = colBase + lr;
      var bv = vec4<u32>(0u);
      if (bc < P.nB) {
        let colOff = bc * dim4;
        if (kBase + 3u < dim4) {
          bv = vec4<u32>(
            Bu8[colOff + kBase],
            Bu8[colOff + kBase + 1u],
            Bu8[colOff + kBase + 2u],
            Bu8[colOff + kBase + 3u],
          );
        } else {
          if (kBase < dim4) { bv.x = Bu8[colOff + kBase]; }
          if (kBase + 1u < dim4) { bv.y = Bu8[colOff + kBase + 1u]; }
          if (kBase + 2u < dim4) { bv.z = Bu8[colOff + kBase + 2u]; }
        }
      }
      sh[256u + t] = bv;
      workgroupBarrier();

      for (var kk = 0u; kk < KV_VEC4; kk++) {
        let a0 = sh[ty * KV_VEC4 + kk];
        let a1 = sh[(ty + 16u) * KV_VEC4 + kk];
        let a2 = sh[(ty + 32u) * KV_VEC4 + kk];
        let a3 = sh[(ty + 48u) * KV_VEC4 + kk];
        let b0 = sh[256u + tx * KV_VEC4 + kk];
        let b1 = sh[256u + (tx + 16u) * KV_VEC4 + kk];
        let b2 = sh[256u + (tx + 32u) * KV_VEC4 + kk];
        let b3 = sh[256u + (tx + 48u) * KV_VEC4 + kk];
        acc0 += vec4<u32>(dot4x4(a0, b0), dot4x4(a0, b1), dot4x4(a0, b2), dot4x4(a0, b3));
        acc1 += vec4<u32>(dot4x4(a1, b0), dot4x4(a1, b1), dot4x4(a1, b2), dot4x4(a1, b3));
        acc2 += vec4<u32>(dot4x4(a2, b0), dot4x4(a2, b1), dot4x4(a2, b2), dot4x4(a2, b3));
        acc3 += vec4<u32>(dot4x4(a3, b0), dot4x4(a3, b1), dot4x4(a3, b2), dot4x4(a3, b3));
      }
      workgroupBarrier();
    }

    // Subgroup tree row reduce across 16 contiguous tx lanes (no shmem/barriers).
    let rt0 = sgRowReduceInt(rowTop2Int(acc0, colBase + tx), sgLane);
    let rt1 = sgRowReduceInt(rowTop2Int(acc1, colBase + tx), sgLane);
    let rt2 = sgRowReduceInt(rowTop2Int(acc2, colBase + tx), sgLane);
    let rt3 = sgRowReduceInt(rowTop2Int(acc3, colBase + tx), sgLane);
    if (tx == 0u) {
      run0 = mergeInt(run0, rt0);
      run1 = mergeInt(run1, rt1);
      run2 = mergeInt(run2, rt2);
      run3 = mergeInt(run3, rt3);
    }

    if (P.doCols == 1u) {
      sh[tx * 16u + ty] = packInt(colTop2IntCached(acc0.x, acc1.x, acc2.x, acc3.x, row0, nA0, nA1, nA2, nA3));
      sh[(tx + 16u) * 16u + ty] = packInt(colTop2IntCached(acc0.y, acc1.y, acc2.y, acc3.y, row0, nA0, nA1, nA2, nA3));
      sh[(tx + 32u) * 16u + ty] = packInt(colTop2IntCached(acc0.z, acc1.z, acc2.z, acc3.z, row0, nA0, nA1, nA2, nA3));
      sh[(tx + 48u) * 16u + ty] = packInt(colTop2IntCached(acc0.w, acc1.w, acc2.w, acc3.w, row0, nA0, nA1, nA2, nA3));
      workgroupBarrier();
      if (t < TB) {
        var cr = T2I(NONE, SENT_I32, SENT_I32);
        for (var k = 0u; k < 16u; k++) { cr = mergeInt(cr, unpackInt(sh[t * 16u + k])); }
        let col = colBase + t;
        if (col < P.nB) { colPart[localBlock * P.nB + col] = packInt(cr); }
      }
      workgroupBarrier();
    }
  }

  if (tx == 0u) {
    if (row0 < P.nA) { rowOut[row0] = packInt(run0); }
    if (row0 + 16u < P.nA) { rowOut[row0 + 16u] = packInt(run1); }
    if (row0 + 32u < P.nA) { rowOut[row0 + 32u] = packInt(run2); }
    if (row0 + 48u < P.nA) { rowOut[row0 + 48u] = packInt(run3); }
  }
}
`,wa=new WeakMap;async function Wi(n){const{device:e}=n,t=wa.get(e);if(t)return{pipes:t,err:null};e.pushErrorScope("validation");const r=e.createShaderModule({code:ji}),o={nn2:e.createComputePipeline({layout:"auto",compute:{module:r,entryPoint:"nn2Tile"}}),nn2U8:e.createComputePipeline({layout:"auto",compute:{module:r,entryPoint:"nn2TileU8"}}),unpackU8:e.createComputePipeline({layout:"auto",compute:{module:r,entryPoint:"unpackU8A"}}),reduce:e.createComputePipeline({layout:"auto",compute:{module:r,entryPoint:"colReduce"}}),selectF32:e.createComputePipeline({layout:"auto",compute:{module:r,entryPoint:"selectMutualMatchesF32"}}),computeNormsU8:null,dp4a:null,dp4aSg:null,reduceInt:null,selectInt:null,nn2F16:null},l=await e.popErrorScope();if(l)return{pipes:null,err:l.message};if(n.hasDp4a){e.pushErrorScope("validation");try{const f=e.createShaderModule({code:pa}),i=e.createComputePipeline({layout:"auto",compute:{module:f,entryPoint:"computeNormsU8"}}),u=e.createComputePipeline({layout:"auto",compute:{module:f,entryPoint:"nn2TileDp4a"}}),a=e.createComputePipeline({layout:"auto",compute:{module:f,entryPoint:"colReduceInt"}}),s=e.createComputePipeline({layout:"auto",compute:{module:f,entryPoint:"selectMutualMatches"}}),d=await e.popErrorScope();d?console.warn?.("DP4A shader validation failed; falling back to F16/FP32",d.message):(o.computeNormsU8=i,o.dp4a=u,o.reduceInt=a,o.selectInt=s)}catch(f){await e.popErrorScope().catch(()=>{}),console.warn?.("DP4A pipeline creation failed; falling back to F16/FP32",f)}}const c=n.info?.subgroupMinSize??n.limits?.minSubgroupSize??0;if(o.dp4a&&n.hasSubgroups&&typeof c=="number"&&c>=16){e.pushErrorScope("validation");try{const f=`enable subgroups;
${pa}
${Yi}`,i=e.createShaderModule({code:f}),u=e.createComputePipeline({layout:"auto",compute:{module:i,entryPoint:"nn2TileDp4aSg"}}),a=await e.popErrorScope();a?console.warn?.("Subgroup DP4A pipeline failed; using portable DP4A",a.message):o.dp4aSg=u}catch(f){await e.popErrorScope().catch(()=>{}),console.warn?.("Subgroup DP4A pipeline creation failed; using portable DP4A",f)}}if(!o.dp4a&&n.hasF16){e.pushErrorScope("validation");try{const f=e.createShaderModule({code:Di}),i=e.createComputePipeline({layout:"auto",compute:{module:f,entryPoint:"nn2TileF16"}}),u=await e.popErrorScope();u?console.warn?.("F16 shader validation failed; falling back to FP32",u.message):o.nn2F16=i}catch(f){await e.popErrorScope().catch(()=>{}),console.warn?.("F16 pipeline creation failed; falling back to FP32",f)}}return wa.set(e,o),{pipes:o,err:null}}function Ki(){const n=Array.from({length:qi},()=>({rowOut:null,rowCap:0,colPart:null,partCap:0,colOut:null,colCap:0,readBuf:null,readCap:0,paramBuf:null,paramCap:0,dead:!1}));return{slots:n,free:[...n],waiters:[]}}function $a(n){n.rowOut&&n.rowOut.destroy(),n.colPart&&n.colPart.destroy(),n.colOut&&n.colOut.destroy(),n.readBuf&&n.readBuf.destroy(),n.paramBuf&&n.paramBuf.destroy(),n.rowOut=null,n.rowCap=0,n.colPart=null,n.partCap=0,n.colOut=null,n.colCap=0,n.readBuf=null,n.readCap=0,n.paramBuf=null,n.paramCap=0}function Xi(){return{rowOut:null,rowCap:0,colPart:null,partCap:0,colOut:null,colCap:0,paramBuf:null,paramCap:0,selectParamBuf:null,selectParamCap:0,headerBuf:null,headerCap:0,compactBuf:null,compactCap:0,stagingBuf:null,stagingCap:0}}function Za(n){n&&(n.rowOut&&n.rowOut.destroy(),n.colPart&&n.colPart.destroy(),n.colOut&&n.colOut.destroy(),n.paramBuf&&n.paramBuf.destroy(),n.selectParamBuf&&n.selectParamBuf.destroy(),n.headerBuf&&n.headerBuf.destroy(),n.compactBuf&&n.compactBuf.destroy(),n.stagingBuf&&n.stagingBuf.destroy(),n.rowOut=null,n.rowCap=0,n.colPart=null,n.partCap=0,n.colOut=null,n.colCap=0,n.paramBuf=null,n.paramCap=0,n.selectParamBuf=null,n.selectParamCap=0,n.headerBuf=null,n.headerCap=0,n.compactBuf=null,n.compactCap=0,n.stagingBuf=null,n.stagingCap=0)}function Hi(){const n=Array.from({length:Vi},()=>Xi());return{slots:n,free:[...n],waiters:[]}}function $i(n){const e=n.batchScratchPool;return e.free.length>0?e.free.pop():new Promise(t=>e.waiters.push(t))}function Zi(n,e){if(!e||!n.batchScratchPool)return;const t=n.batchScratchPool;t.waiters.length>0?t.waiters.shift()(e):t.free.push(e)}function Ji(n){const e=n.scratchPool;return e.free.length>0?e.free.pop():new Promise(t=>e.waiters.push(t))}function Eo(n,e){e.dead&&($a(e),e.dead=!1);const t=n.scratchPool;t.waiters.length>0?t.waiters.shift()(e):t.free.push(e)}function Jo(n,e){return n instanceof Uint8Array&&(n.byteLength&3)===0&&(e&3)===0}function Qi(n,e){const t=Math.floor(n.length/e),r=new Float32Array(t);for(let o=0;o<t;o++){let l=0;const c=o*e;for(let f=0;f<e;f++){const i=n[c+f];l+=i*i}r[o]=l*_r}return r}let ft=null;function ns(){return{calls:0,uploads:0,uploadBytes:0,hits:0,misses:0,evictions:0,peakBytes:0,gpuMs:0,selectMs:0}}function es(n){const e=n.info??{};return`${[...new Set([e.vendor,e.architecture||e.description].filter(Boolean))].join(" ")||"unknown adapter"}${n.isFallback?" [software adapter]":""}`}async function ts({runId:n,cacheBudgetBytes:e}){const t=await Fi();if(!t)return{ok:!1,reason:"no WebGPU adapter"};const{device:r}=t,{pipes:o,err:l}=await Wi(t);if(l||!o)return{ok:!1,reason:`shader/pipeline: ${l}`};ft&&Ja(ft);const c=r.limits,f=Math.max(16*2**20,Math.min(e,c.maxBufferSize??1/0));return ft={runId:n,device:r,state:t,pipes:o,entries:new Map,bytes:0,budgetBytes:f,stats:ns(),seq:0,settledSeq:0,stagedBytes:0,gate:null,scratchPool:Ki(),batchScratchPool:Hi(),normParamBuf:null},{ok:!0,adapter:es(t),budgetBytes:f,geometry:Ha,macPerDispatch:bo,capabilities:{dp4a:!!o.dp4a,subgroups:!!o.dp4aSg,f16:!!o.nn2F16},limits:{maxStorageBufferBindingSize:c.maxStorageBufferBindingSize,maxComputeWorkgroupStorageSize:c.maxComputeWorkgroupStorageSize}}}function rs(){return ft?.device??null}function os({runId:n,id:e}){const t=ft;if(!t||t.runId!==n||e==null)return null;const r=t.entries.get(e);return!r||r.evicted||r.destroyed||!r.buf?null:{descBuf:r.buf,n:r.n,isU8:!!r.isU8,dim:r.dim}}function as({runId:n}){if(!ft||ft.runId!==n)return null;const e={...ft.stats,cachedAtEnd:ft.entries.size};return Ja(ft),ft=null,e}function Ja(n){for(const e of n.entries.values())e.evicted=!0,Lr(e);if(n.entries.clear(),n.bytes=0,n.scratchPool){for(const e of n.scratchPool.slots)$a(e);for(n.scratchPool.free.length=0;n.scratchPool.waiters.length>0;)n.scratchPool.waiters.shift()(null)}if(n.batchScratchPool){for(const e of n.batchScratchPool.slots)Za(e);for(n.batchScratchPool.free.length=0;n.batchScratchPool.waiters.length>0;)n.batchScratchPool.waiters.shift()(null)}n.normParamBuf&&(n.normParamBuf.destroy(),n.normParamBuf=null)}function Qa(n){n.destroyed||(n.destroyed=!0,n.buf.destroy(),n.normBuf.destroy())}function wo(n){n&&n.refs++}function xo(n){n&&(n.refs--,n.refs<=0&&(n.evicted||n.ephemeral)&&Qa(n))}function Lr(n){n.refs<=0&&Qa(n)}function is(n,e,t,r,{ephemeral:o=!1}={}){const{device:l,pipes:c}=n,f=Jo(e,t),i=!!(f&&c.dp4a&&c.computeNormsU8&&t<=Mo),u=Math.floor(e.length/t),a=u*t,s=Math.max($e,f?a:a*4),d=Math.max($e,u*4),w=GPUBufferUsage;l.pushErrorScope("out-of-memory"),l.pushErrorScope("validation");let m,g,y=null;try{m=l.createBuffer({size:s,usage:w.STORAGE|w.COPY_DST}),g=l.createBuffer({size:d,usage:w.STORAGE|w.COPY_DST|(i?w.COPY_SRC:0)}),i&&u>0&&(y=l.createBuffer({size:32,usage:w.UNIFORM|w.COPY_DST}))}finally{const b=l.popErrorScope(),x=l.popErrorScope();r&&r.push(b,x)}let p=null;if(f){if(u){const b=e.subarray(0,a);n.seq+=ro(l,m,b),n.stagedBytes+=b.byteLength}if(i){if(u>0){n.normParamBuf||(n.normParamBuf=l.createBuffer({size:32,usage:w.UNIFORM|w.COPY_DST}));const b=t/4,x=new Uint32Array([u,0,b,0,0,0,0,0]);l.queue.writeBuffer(n.normParamBuf,0,x),n.stagedBytes+=x.byteLength;const h=l.createBindGroup({layout:c.computeNormsU8.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:n.normParamBuf,offset:0,size:32}},{binding:1,resource:{buffer:m}},{binding:7,resource:{buffer:g}}]}),A=l.createCommandEncoder(),S=A.beginComputePass();S.setPipeline(c.computeNormsU8),S.setBindGroup(0,h),S.dispatchWorkgroups(Math.ceil(u/64)),S.end(),l.queue.submit([A.finish()]),n.seq++}y&&(y.destroy(),y=null)}else p=Qi(e,t),u&&(n.seq+=ro(l,g,p),n.stagedBytes+=p.byteLength)}else{const b=zi(e);if(u){const x=b.subarray(0,a);n.seq+=ro(l,m,x),n.stagedBytes+=x.byteLength}p=Ni(b,t),u&&(n.seq+=ro(l,g,p),n.stagedBytes+=p.byteLength)}return{buf:m,normBuf:g,norms:p,n:u,dim:t,isU8:f,normIsU32:i,bytes:s+d,refs:0,evicted:!1,ephemeral:o,destroyed:!1}}function tr(n,e,t){return e!=null&&n.entries.get(e)?.dim===t}function Dr(n,e,t,r){return!tr(n,e,r)&&!t}function Or(n,e,t,r){if(tr(n,e,r)||!t)return 0;const o=Math.floor(t.length/r);return Jo(t,r)?!!(n.pipes.dp4a&&n.pipes.computeNormsU8&&r<=Mo)?o*r+32:o*(r+4):o*(r+1)*4}function ss(n,e,t,r,o,l){let c=Or(n,e,t,l);return e!=null&&r===e&&t||(c+=Or(n,r,o,l)),c}async function Qo(n,e){const{device:t}=n;let r=e();for(;n.gate||r>0&&r+n.stagedBytes>Ka;){if(n.gate){if(await n.gate,ft!==n)throw new Error("GPU match run ended (call beginGpuMatchRun)");r=e();continue}let o;n.gate=new Promise(l=>o=l);try{if(n.seq>n.settledSeq||n.stagedBytes>0){const l=n.seq;await t.queue.onSubmittedWorkDone().catch(()=>{}),l>n.settledSeq&&(n.settledSeq=l),n.settledSeq===n.seq&&(n.stagedBytes=0)}}finally{n.gate=null,o()}if(ft!==n)throw new Error("GPU match run ended (call beginGpuMatchRun)");break}}function ur(n,e,t,r,o,l){if(e!=null&&n.entries.has(e)){const i=n.entries.get(e);if(i.dim===r)return n.entries.delete(e),n.entries.set(e,i),n.stats.hits++,{entry:i,ephemeral:!1};n.entries.delete(e),n.bytes-=i.bytes,i.evicted=!0,Lr(i)}if(!t)return n.stats.misses++,{miss:!0};const c=e==null,f=is(n,t,r,l,{ephemeral:c});if(n.stats.uploads++,n.stats.uploadBytes+=f.bytes,c)return{entry:f,ephemeral:!0};for(const[i,u]of n.entries){if(n.bytes+f.bytes<=n.budgetBytes)break;o.has(i)||(n.entries.delete(i),n.bytes-=u.bytes,u.evicted=!0,Lr(u),n.stats.evictions++)}return n.entries.set(e,f),n.bytes+=f.bytes,n.stats.peakBytes=Math.max(n.stats.peakBytes,n.bytes),{entry:f,ephemeral:!1}}function zt(n,e){const t=e!=null?n.entries.get(e):null;t&&(n.entries.delete(e),n.bytes-=t.bytes,t.evicted=!0,Lr(t))}function na(n,e,t){if(!(e>0)||e%ya!==0)throw new Error(`descriptor width ${e} is not a multiple of ${ya} — GPU kernel needs it`);const r=n.device.limits,o=Math.min(r.maxStorageBufferBindingSize??1/0,r.maxBufferSize??1/0);for(const l of t){if(!l)continue;const c=Jo(l,e)?1:4,f=Math.floor(l.length/e)*e*c;if(f>o)throw new Error(`descriptor buffer ${Math.round(f/2**20)} MB exceeds GPU binding limit ${Math.round(o/2**20)} MB`)}return o}async function Bo(n,e){const t=e.n,r=Math.max($e,t*4),o=GPUBufferUsage,l=n.createBuffer({size:r,usage:o.STORAGE|o.COPY_DST});if(t===0)return l;if(e.norms)return n.queue.writeBuffer(l,0,e.norms),l;const c=t*4,f=n.createBuffer({size:c,usage:o.COPY_DST|o.MAP_READ}),i=n.createCommandEncoder();i.copyBufferToBuffer(e.normBuf,0,f,0,c);const u=i.finish();n.queue.submit([u]);try{await f.mapAsync(GPUMapMode.READ,0,c);const a=new Uint32Array(f.getMappedRange(0,c)),s=new Float32Array(t);for(let d=0;d<t;d++)s[d]=a[d]*_r;e.norms=s,n.queue.writeBuffer(l,0,s)}finally{f.unmap(),f.destroy()}return l}async function cs({runId:n,id:e,desc:t,dim:r}){const o=ft;if(!o||o.runId!==n)throw new Error("GPU match run not started (call beginGpuMatchRun)");if(e==null)return{ok:!1,reason:"missing cache id"};if(na(o,r,[t]),tr(o,e,r)){const u=o.entries.get(e);return o.entries.delete(e),o.entries.set(e,u),o.stats.hits++,{ok:!0,n:u.n,dim:r,bytes:u.bytes,isU8:u.isU8,cached:!0}}if(!t)return{ok:!1,reason:"missing descriptors"};if(await Qo(o,()=>Or(o,e,t,r)),tr(o,e,r)){const u=o.entries.get(e);return o.entries.delete(e),o.entries.set(e,u),o.stats.hits++,{ok:!0,n:u.n,dim:r,bytes:u.bytes,isU8:u.isU8,cached:!0}}const l=[],f=ur(o,e,t,r,new Set([e]),l);if(l.length>0){const a=(await Promise.all(l)).find(Boolean);if(a)throw zt(o,e),new Error(`GPU descriptor upload failed: ${a.message??a}${await lr()}`)}const i=f.entry;return{ok:!0,n:i.n,dim:r,bytes:i.bytes,isU8:i.isU8,cached:!0}}async function us({runId:n,id:e,descU32Buf:t,n:r,dim:o}){const l=ft;if(!l||l.runId!==n)throw new Error("GPU match run not started (call beginGpuMatchRun)");if(e==null||!t)return{ok:!1,reason:"missing cache id or buffer"};const{device:c,pipes:f}=l;if(!!!(f.dp4a&&f.computeNormsU8&&o<=Mo))return{ok:!1,reason:"DP4A norm kernel unavailable"};const u=Math.max(0,Math.floor(r)),a=Math.max($e,u*o),s=Math.max($e,u*4),d=GPUBufferUsage,w=c.createBuffer({size:s,usage:d.STORAGE|d.COPY_DST|d.COPY_SRC});if(u>0){l.normParamBuf||(l.normParamBuf=c.createBuffer({size:32,usage:d.UNIFORM|d.COPY_DST}));const y=o/4;c.queue.writeBuffer(l.normParamBuf,0,new Uint32Array([u,0,y,0,0,0,0,0]));const p=c.createBindGroup({layout:f.computeNormsU8.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:l.normParamBuf,offset:0,size:32}},{binding:1,resource:{buffer:t}},{binding:7,resource:{buffer:w}}]}),b=c.createCommandEncoder(),x=b.beginComputePass();x.setPipeline(f.computeNormsU8),x.setBindGroup(0,p),x.dispatchWorkgroups(Math.ceil(u/64)),x.end(),c.queue.submit([b.finish()]),l.seq++}const m={buf:t,normBuf:w,norms:null,n:u,dim:o,isU8:!0,normIsU32:!0,bytes:a+s,refs:0,evicted:!1,ephemeral:!1,destroyed:!1},g=l.entries.get(e);g&&(l.entries.delete(e),l.bytes-=g.bytes,g.evicted=!0,Lr(g));for(const[y,p]of l.entries){if(l.bytes+m.bytes<=l.budgetBytes)break;l.entries.delete(y),l.bytes-=p.bytes,p.evicted=!0,Lr(p),l.stats.evictions++}return l.entries.set(e,m),l.bytes+=m.bytes,l.stats.uploads++,l.stats.uploadBytes+=m.bytes,l.stats.peakBytes=Math.max(l.stats.peakBytes,l.bytes),{ok:!0,n:u,dim:o,bytes:m.bytes,isU8:!0,cached:!0}}function ni(n,e,t,r){const o=!!(n.dp4a&&e.isU8&&t.isU8&&e.normIsU32&&t.normIsU32&&r<=Mo),l=!!(!o&&n.nn2F16&&e.isU8&&t.isU8),c=!!(!o&&!l&&e.isU8&&t.isU8),f=e.isU8!==t.isU8;return{useDp4a:o,useF16:l,useU8F32:c,mixedMode:f}}function ei(n,e,t,r,o,l,c,f,i){n.setUint32(e+0,t,!0),n.setUint32(e+4,r,!0),n.setUint32(e+8,o,!0),n.setUint32(e+12,l,!0),n.setUint32(e+16,c,!0),n.setUint32(e+20,f?1:0,!0),n.setUint32(e+24,i?1:0,!0),n.setUint32(e+28,0,!0)}function ls(n,e,t,r,o,l){const c=Math.fround(Math.fround(l)*Math.fround(l));n.setUint32(e+0,t,!0),n.setUint32(e+4,r,!0),n.setUint32(e+8,o?1:0,!0),n.setUint32(e+12,Zo,!0),n.setFloat32(e+16,c,!0),n.setFloat32(e+20,_r,!0),n.setUint32(e+24,0,!0),n.setUint32(e+28,0,!0)}async function ti(n,e,t,r,o,l,c,f,i=[],u=null){const{device:a,pipes:s}=n,d=a.limits,w=Math.min(d.maxStorageBufferBindingSize??1/0,d.maxBufferSize??1/0),m=e.n,g=t.n;if(!m||!g){if(u&&u(),i.length>0){const re=(await Promise.all(i)).find(Boolean);if(re)throw zt(n,r),zt(n,o),new Error(`GPU buffer allocation failed: ${re.message??re}${await lr()}`)}return{matches:[],count:0,nA:m,nB:g,gpuMs:0,selectMs:0,chunks:0}}let y=Ji(n);if(y&&typeof y.then=="function"&&(y=await y,!y||ft!==n))throw u&&u(),new Error("GPU match run ended (call beginGpuMatchRun)");const p=!!f,b=l/4,x=Math.ceil(m/64),h=64*g*l;let A=Math.max(1,Math.min(x,Math.floor(bo/h),d.maxComputeWorkgroupsPerDimension??65535));p&&(A=Math.max(1,Math.min(A,Math.floor(w/(g*$e)))));const S=Math.ceil(x/A),{useDp4a:P,useF16:_,useU8F32:F,mixedMode:C}=ni(s,e,t,l),E=m*$e,B=p?g*$e:$e,k=p?A*g*$e:$e;if(E>w||k>w)throw u&&u(),Eo(n,y),new Error(`top-2 buffers exceed GPU binding limit (${m}×${g} kp)`);const I=P&&!e.norms,T=P&&p&&!t.norms,D=E,v=p?B:0,O=D+v,G=I?m*4:0,R=O+G,j=T?g*4:0,U=R+j,q=S*$t,L=[];let N=e.normBuf,V=t.normBuf;C&&e.isU8&&e.normIsU32&&(N=await Bo(a,e),L.push(N)),C&&t.isU8&&t.normIsU32&&(V=await Bo(a,t),L.push(V));const M=y.rowCap<E||y.partCap<k||y.colCap<B||y.readCap<U||y.paramCap<q,z=GPUBufferUsage;let H=e.buf,W=t.buf,Y=null;(M||C)&&(a.pushErrorScope("out-of-memory"),a.pushErrorScope("validation"));try{if(y.rowCap<E&&(y.rowOut&&y.rowOut.destroy(),y.rowOut=a.createBuffer({size:E,usage:z.STORAGE|z.COPY_SRC}),y.rowCap=E),y.partCap<k&&(y.colPart&&y.colPart.destroy(),y.colPart=a.createBuffer({size:k,usage:z.STORAGE}),y.partCap=k),y.colCap<B&&(y.colOut&&y.colOut.destroy(),y.colOut=a.createBuffer({size:B,usage:z.STORAGE|z.COPY_SRC}),y.colCap=B),y.readCap<U&&(y.readBuf&&y.readBuf.destroy(),y.readBuf=a.createBuffer({size:U,usage:z.COPY_DST|z.MAP_READ}),y.readCap=U),y.paramCap<q&&(y.paramBuf&&y.paramBuf.destroy(),y.paramBuf=a.createBuffer({size:q,usage:z.UNIFORM|z.COPY_DST}),y.paramCap=q),C){const Fn=e.isU8,re=Fn?e:t,Yn=Math.max($e,re.n*l*4);if(Yn>w){for(const Ne of L)Ne.destroy();throw u&&u(),Eo(n,y),new Error(`mixed descriptor buffer exceeds GPU binding limit (${re.n}×${l})`)}const de=a.createBuffer({size:Yn,usage:z.STORAGE});L.push(de);const Hn=Fn?y.paramBuf:a.createBuffer({size:32,usage:z.UNIFORM|z.COPY_DST});if(!Fn){L.push(Hn);const Ne=new Uint32Array([re.n,0,b,0,0,0,0,0]);a.queue.writeBuffer(Hn,0,Ne),n.stagedBytes+=Ne.byteLength}Y={bgUnpack:a.createBindGroup({layout:s.unpackU8.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:Hn,offset:0,size:32}},{binding:8,resource:{buffer:re.buf}},{binding:10,resource:{buffer:de}}]}),workgroups:Math.ceil(re.n*b/64)},Fn?H=de:W=de}}finally{(M||C)&&i.push(a.popErrorScope(),a.popErrorScope())}const{rowOut:$,colPart:X,colOut:J,readBuf:K,paramBuf:rn}=y,on=new ArrayBuffer(q),tn=new DataView(on);for(let Fn=0;Fn<S;Fn++){const re=Fn*A;ei(tn,Fn*$t,m,g,b,re,Math.min(A,x-re),p,Fn===0)}a.queue.writeBuffer(rn,0,on),n.stagedBytes+=q;const sn=P?s.dp4aSg||s.dp4a:_?s.nn2F16:F?s.nn2U8:s.nn2,wn=P?s.reduceInt:s.reduce,Sn=F?8:1,gn=F?9:2,en=performance.now();for(let Fn=0;Fn<S;Fn++){const re=Math.min(A,x-Fn*A),Yn={buffer:rn,offset:Fn*$t,size:32},de=a.createBindGroup({layout:sn.getBindGroupLayout(0),entries:[{binding:0,resource:Yn},{binding:Sn,resource:{buffer:H}},{binding:gn,resource:{buffer:W}},{binding:3,resource:{buffer:N}},{binding:4,resource:{buffer:V}},{binding:5,resource:{buffer:$}},{binding:6,resource:{buffer:X}}]}),Hn=a.createCommandEncoder(),Mn=Hn.beginComputePass();if(Fn===0&&Y&&(Mn.setPipeline(s.unpackU8),Mn.setBindGroup(0,Y.bgUnpack),Mn.dispatchWorkgroups(Y.workgroups)),Mn.setPipeline(sn),Mn.setBindGroup(0,de),Mn.dispatchWorkgroups(re),p){const Ne=a.createBindGroup({layout:wn.getBindGroupLayout(0),entries:P?[{binding:0,resource:Yn},{binding:8,resource:{buffer:X}},{binding:9,resource:{buffer:J}}]:[{binding:0,resource:Yn},{binding:6,resource:{buffer:X}},{binding:7,resource:{buffer:J}}]});Mn.setPipeline(wn),Mn.setBindGroup(0,Ne),Mn.dispatchWorkgroups(Math.ceil(g/64))}Mn.end(),Fn===S-1&&(Hn.copyBufferToBuffer($,0,K,0,E),p&&Hn.copyBufferToBuffer(J,0,K,D,v),I&&Hn.copyBufferToBuffer(e.normBuf,0,K,O,G),T&&Hn.copyBufferToBuffer(t.normBuf,0,K,R,j)),a.queue.submit([Hn.finish()]),n.seq++}const Z=n.seq,Q=()=>{for(const Fn of L)Fn.destroy();L.length=0,u&&u(),Eo(n,y)};if(i.length>0){let Fn;try{Fn=(await Promise.all(i)).find(Boolean)}catch(re){Fn=re}if(Fn)throw y.dead=!0,Q(),zt(n,r),zt(n,o),new Error(`GPU match failed: ${Fn.message??Fn}${await lr()}`)}try{await K.mapAsync(GPUMapMode.READ,0,U)}catch(Fn){throw y.dead=!0,Q(),zt(n,r),zt(n,o),new Error(`GPU match readback failed: ${Fn?.message??Fn}${await lr()}`,{cause:Fn})}Z>n.settledSeq&&(n.settledSeq=Z),n.settledSeq===n.seq&&(n.stagedBytes=0);const un=performance.now()-en,An=(Fn,re,Yn,de)=>{const Hn={best:new Uint32Array(Fn),s1:new Float32Array(Fn),s2:new Float32Array(Fn)};for(let Mn=0;Mn<Fn;Mn++){const Ne=(re+Mn)*4;Hn.best[Mn]=Yn[Ne],Hn.s1[Mn]=de[Ne+1],Hn.s2[Mn]=de[Ne+2]}return Hn},Un=(Fn,re,Yn,de)=>{const Hn={best:new Uint32Array(Fn),s1:new Float32Array(Fn),s2:new Float32Array(Fn)};for(let Mn=0;Mn<Fn;Mn++){const Ne=(re+Mn)*4;Hn.best[Mn]=Yn[Ne];const Pe=de[Ne+1],Je=de[Ne+2];Hn.s1[Mn]=Pe===ba?ma:Math.fround(Pe*_r),Hn.s2[Mn]=Je===ba?ma:Math.fround(Je*_r)}return Hn};let zn,ue,xe=e.norms,Qn=t.norms;try{const Fn=K.getMappedRange(0,U),re=new Uint32Array(Fn);if(P){const Yn=new Int32Array(Fn);if(zn=Un(m,0,re,Yn),ue=p?Un(g,m,re,Yn):null,I){const de=new Float32Array(m),Hn=O>>2;for(let Mn=0;Mn<m;Mn++)de[Mn]=re[Hn+Mn]*_r;e.norms=de,xe=de}if(T){const de=new Float32Array(g),Hn=R>>2;for(let Mn=0;Mn<g;Mn++)de[Mn]=re[Hn+Mn]*_r;t.norms=de,Qn=de}}else{const Yn=new Float32Array(Fn);zn=An(m,0,re,Yn),ue=p?An(g,m,re,Yn):null}}finally{K.unmap(),Q()}const ze=performance.now(),Re=Li({rows:zn,cols:ue,normsA:xe,normsB:Qn,ratioThreshold:c,crossCheck:p}),Me=performance.now()-ze;return n.stats.calls++,n.stats.gpuMs+=un,n.stats.selectMs+=Me,{...Re,nA:m,nB:g,gpuMs:un,selectMs:Me,chunks:S}}async function fs({runId:n,idA:e,idB:t,descA:r,descB:o,dim:l,ratioThreshold:c,crossCheck:f}){const i=ft;if(!i||i.runId!==n)throw new Error("GPU match run not started (call beginGpuMatchRun)");na(i,l,[r,o]),await Qo(i,()=>ss(i,e,r,t,o,l));const u=[],a=new Set([e,t].filter(y=>y!=null));if(Dr(i,e,r,l)||Dr(i,t,o,l)){const y=Dr(i,e,r,l),p=Dr(i,t,o,l);if(!y)if(tr(i,e,l)){const x=i.entries.get(e);i.entries.delete(e),i.entries.set(e,x),i.stats.hits++}else e!=null&&r&&ur(i,e,r,l,a,u);if(!p&&!(e!=null&&t===e))if(tr(i,t,l)){const x=i.entries.get(t);i.entries.delete(t),i.entries.set(t,x),i.stats.hits++}else t!=null&&o&&ur(i,t,o,l,a,u);if(u.length>0){const h=(await Promise.all(u)).find(Boolean);if(h)throw y||zt(i,e),p||zt(i,t),new Error(`GPU buffer allocation failed: ${h.message??h}${await lr()}`)}y&&i.stats.misses++,p&&!(e!=null&&t===e)&&i.stats.misses++;const b=[];return y&&e!=null&&b.push(e),p&&t!=null&&t!==e&&b.push(t),{needs:b}}const s=ur(i,e,r,l,a,u),d=ur(i,t,o,l,a,u),w=s.entry,m=d.entry;return wo(w),wo(m),ti(i,w,m,e,t,l,c,f,u,()=>{xo(w),xo(m)})}function ds(n,e,t,r,o,l,c){const{device:f}=n,i=GPUBufferUsage,u=Math.max($t,l*$t),a=Math.max($t,c*$t),s=Math.max(eo,c*eo),d=Math.max($e,c*jr),w=Math.max($e,c*ho),m=Math.max($e,t),g=Math.max($e,r),y=Math.max($e,o);return e.rowCap<m&&(e.rowOut&&e.rowOut.destroy(),e.rowOut=f.createBuffer({size:m,usage:i.STORAGE|i.COPY_SRC}),e.rowCap=m),e.partCap<g&&(e.colPart&&e.colPart.destroy(),e.colPart=f.createBuffer({size:g,usage:i.STORAGE}),e.partCap=g),e.colCap<y&&(e.colOut&&e.colOut.destroy(),e.colOut=f.createBuffer({size:y,usage:i.STORAGE|i.COPY_SRC}),e.colCap=y),e.paramCap<u&&(e.paramBuf&&e.paramBuf.destroy(),e.paramBuf=f.createBuffer({size:u,usage:i.UNIFORM|i.COPY_DST}),e.paramCap=u),e.selectParamCap<a&&(e.selectParamBuf&&e.selectParamBuf.destroy(),e.selectParamBuf=f.createBuffer({size:a,usage:i.UNIFORM|i.COPY_DST}),e.selectParamCap=a),e.headerCap<s&&(e.headerBuf&&e.headerBuf.destroy(),e.headerBuf=f.createBuffer({size:s,usage:i.STORAGE|i.COPY_DST|i.COPY_SRC}),e.headerCap=s),e.compactCap<d&&(e.compactBuf&&e.compactBuf.destroy(),e.compactBuf=f.createBuffer({size:d,usage:i.STORAGE|i.COPY_SRC}),e.compactCap=d),e.stagingCap<w&&(e.stagingBuf&&e.stagingBuf.destroy(),e.stagingBuf=f.createBuffer({size:w,usage:i.COPY_DST|i.MAP_READ}),e.stagingCap=w),{paramBytes:u,selectParamBytes:a,stagingBytes:c*ho}}async function ps({runId:n,pairs:e}){const t=ft;if(!t||t.runId!==n)throw new Error("GPU match run not started (call beginGpuMatchRun)");if(!e||e.length===0)return{needs:[],results:[]};for(const l of e)na(t,l.dim,[l.descA,l.descB]);await Qo(t,()=>{const l=new Set;let c=0;for(const f of e)f.idA!=null?!l.has(f.idA)&&!tr(t,f.idA,f.dim)&&f.descA&&(l.add(f.idA),c+=Or(t,f.idA,f.descA,f.dim)):f.descA&&(c+=Or(t,null,f.descA,f.dim)),f.idB!=null?!l.has(f.idB)&&!tr(t,f.idB,f.dim)&&f.descB&&(l.add(f.idB),c+=Or(t,f.idB,f.descB,f.dim)):f.descB&&(c+=Or(t,null,f.descB,f.dim));return c});let o=$i(t);if(o&&typeof o.then=="function"&&(o=await o,!o||ft!==t))throw new Error("GPU match run ended (call beginGpuMatchRun)");try{if(ft!==t)throw new Error("GPU match run ended (call beginGpuMatchRun)");return await ms(t,e,o)}finally{Zi(t,o)}}async function ms(n,e,t){const{device:r,pipes:o}=n,l=r.limits,c=Math.min(l.maxStorageBufferBindingSize??1/0,l.maxBufferSize??1/0),f=new Set;for(const m of e)m.idA!=null&&f.add(m.idA),m.idB!=null&&f.add(m.idB);const i=[],u=new Map;for(const m of e){const{idA:g,idB:y,descA:p,descB:b,dim:x}=m;if(g!=null&&!u.has(g))if(tr(n,g,x)){const h=n.entries.get(g);n.entries.delete(g),n.entries.set(g,h),n.stats.hits++,u.set(g,x)}else p&&(ur(n,g,p,x,f,i),u.set(g,x));if(y!=null&&!u.has(y))if(tr(n,y,x)){const h=n.entries.get(y);n.entries.delete(y),n.entries.set(y,h),n.stats.hits++,u.set(y,x)}else b&&(ur(n,y,b,x,f,i),u.set(y,x))}const a=new Set;for(const m of e){const{idA:g,idB:y,descA:p,descB:b,dim:x}=m;Dr(n,g,p,x)&&g!=null&&a.add(g),Dr(n,y,b,x)&&y!=null&&a.add(y)}if(a.size>0){if(i.length>0){const g=(await Promise.all(i)).find(Boolean);if(g){for(const y of u.keys())zt(n,y);throw new Error(`GPU buffer allocation failed: ${g.message??g}${await lr()}`)}}return n.stats.misses+=a.size,{needs:[...a],results:[]}}const s=e.map(m=>{const g=m.idA!=null&&u.has(m.idA)?{entry:n.entries.get(m.idA)}:ur(n,m.idA,m.descA,m.dim,f,i),y=m.idB!=null&&u.has(m.idB)?{entry:n.entries.get(m.idB)}:ur(n,m.idB,m.descB,m.dim,f,i);return wo(g.entry),wo(y.entry),{...m,A:g.entry,B:y.entry}}),d=()=>{for(const m of s)xo(m.A),xo(m.B)};if(i.length>0){const g=(await Promise.all(i)).find(Boolean);if(g){d();for(const y of f)zt(n,y);throw new Error(`GPU buffer allocation failed: ${g.message??g}${await lr()}`)}}const w=new Array(s.length);try{for(let m=0;m<s.length;m+=ha){const g=Math.min(s.length,m+ha),y=s.slice(m,g),p=await gs(n,y,c,t);for(let b=0;b<y.length;b++)w[m+b]=p[b]}}finally{d()}return{needs:[],results:w}}async function gs(n,e,t,r){const{device:o,pipes:l}=n,c=o.limits,f=GPUBufferUsage,i=e.length,u=[],a=[];let s=0,d=0,w=0,m=0,g=0;for(let v=0;v<i;v++){const O=e[v],{A:G,B:R,dim:j,ratioThreshold:U,crossCheck:q}=O,L=G.n,N=R.n;if(!L||!N){a.push({active:!1,p:v,item:O,nA:L,nB:N});continue}g++;const V=!!q,M=j/4,z=Math.ceil(L/64),H=64*N*j;let W=Math.max(1,Math.min(z,Math.floor(bo/H),c.maxComputeWorkgroupsPerDimension??65535));V&&(W=Math.max(1,Math.min(W,Math.floor(t/(N*$e)))));const Y=Math.ceil(z/W),$=L*$e,X=V?N*$e:$e,J=V?W*N*$e:$e;if($>t||J>t){for(const Z of u)Z.destroy();throw new Error(`top-2 buffers exceed GPU binding limit (${L}×${N} kp)`)}const{useDp4a:K,useF16:rn,useU8F32:on,mixedMode:tn}=ni(l,G,R,j);let sn=G.buf,wn=R.buf,Sn=G.normBuf,gn=R.normBuf,en=null;if(tn){G.isU8&&G.normIsU32&&(Sn=await Bo(o,G),u.push(Sn)),R.isU8&&R.normIsU32&&(gn=await Bo(o,R),u.push(gn));const Z=G.isU8,Q=Z?G:R,un=Math.max($e,Q.n*j*4);if(un>t){for(const xe of u)xe.destroy();throw new Error(`mixed descriptor buffer exceeds GPU binding limit (${Q.n}×${j})`)}const An=o.createBuffer({size:un,usage:f.STORAGE}),Un=o.createBuffer({size:32,usage:f.UNIFORM|f.COPY_DST});u.push(An,Un);const zn=new Uint32Array([Q.n,0,M,0,0,0,0,0]);o.queue.writeBuffer(Un,0,zn),n.stagedBytes+=zn.byteLength,en={bgUnpack:o.createBindGroup({layout:l.unpackU8.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:Un,offset:0,size:32}},{binding:8,resource:{buffer:Q.buf}},{binding:10,resource:{buffer:An}}]}),workgroups:Math.ceil(Q.n*M/64)},Z?sn=An:wn=An}s=Math.max(s,$),d=Math.max(d,J),w=Math.max(w,X),a.push({active:!0,p:v,item:O,nA:L,nB:N,dim:j,dim4:M,doCols:V,ratioThreshold:U,totalBlocks:z,blocksPerChunk:W,nChunks:Y,paramBaseSlot:m,useDp4a:K,useF16:rn,useU8F32:on,bufA:sn,bufB:wn,normBufA:Sn,normBufB:gn,mixedUnpackPass:en}),m+=Y}if(g===0){for(const v of u)v.destroy();return a.map(v=>({pairs:new Uint32Array(0),distances:new Float32Array(0),count:0,nA:v.nA,nB:v.nB,gpuMs:0,overflowFallback:!1}))}o.pushErrorScope("out-of-memory"),o.pushErrorScope("validation");let y;try{y=ds(n,r,s,d,w,m,i)}finally{const v=o.popErrorScope(),O=o.popErrorScope(),R=(await Promise.all([v,O])).find(Boolean);if(R){for(const j of u)j.destroy();throw Za(r),new Error(`GPU batch buffer allocation failed: ${R.message??R}${await lr()}`)}}const{paramBytes:p,selectParamBytes:b,stagingBytes:x}=y,h=new ArrayBuffer(p),A=new DataView(h),S=new ArrayBuffer(b),P=new DataView(S);for(const v of a)if(v.active){for(let O=0;O<v.nChunks;O++){const G=O*v.blocksPerChunk;ei(A,(v.paramBaseSlot+O)*$t,v.nA,v.nB,v.dim4,G,Math.min(v.blocksPerChunk,v.totalBlocks-G),v.doCols,O===0)}ls(P,v.p*$t,v.nA,v.nB,v.doCols,v.ratioThreshold)}o.queue.writeBuffer(r.paramBuf,0,h),o.queue.writeBuffer(r.selectParamBuf,0,S),n.stagedBytes+=p+b;const _=performance.now();let F=o.createCommandEncoder();for(const v of a)v.active&&F.clearBuffer(r.headerBuf,v.p*eo,Gr);let C=F.beginComputePass(),E=0;for(const v of a){if(!v.active)continue;const O=v.useDp4a?l.dp4aSg||l.dp4a:v.useF16?l.nn2F16:v.useU8F32?l.nn2U8:l.nn2,G=v.useDp4a?l.reduceInt:l.reduce,R=v.useDp4a?l.selectInt:l.selectF32,j=v.useU8F32?8:1,U=v.useU8F32?9:2;for(let q=0;q<v.nChunks;q++){const L=Math.min(v.blocksPerChunk,v.totalBlocks-q*v.blocksPerChunk),N=L*64*v.nB*v.dim;E>0&&E+N>bo&&(C.end(),o.queue.submit([F.finish()]),n.seq++,F=o.createCommandEncoder(),C=F.beginComputePass(),E=0);const V={buffer:r.paramBuf,offset:(v.paramBaseSlot+q)*$t,size:32};q===0&&v.mixedUnpackPass&&(C.setPipeline(l.unpackU8),C.setBindGroup(0,v.mixedUnpackPass.bgUnpack),C.dispatchWorkgroups(v.mixedUnpackPass.workgroups));const M=o.createBindGroup({layout:O.getBindGroupLayout(0),entries:[{binding:0,resource:V},{binding:j,resource:{buffer:v.bufA}},{binding:U,resource:{buffer:v.bufB}},{binding:3,resource:{buffer:v.normBufA}},{binding:4,resource:{buffer:v.normBufB}},{binding:5,resource:{buffer:r.rowOut}},{binding:6,resource:{buffer:r.colPart}}]});if(C.setPipeline(O),C.setBindGroup(0,M),C.dispatchWorkgroups(L),v.doCols){const z=o.createBindGroup({layout:G.getBindGroupLayout(0),entries:v.useDp4a?[{binding:0,resource:V},{binding:8,resource:{buffer:r.colPart}},{binding:9,resource:{buffer:r.colOut}}]:[{binding:0,resource:V},{binding:6,resource:{buffer:r.colPart}},{binding:7,resource:{buffer:r.colOut}}]});C.setPipeline(G),C.setBindGroup(0,z),C.dispatchWorkgroups(Math.ceil(v.nB/64))}if(q===v.nChunks-1){const z={buffer:r.selectParamBuf,offset:v.p*$t,size:32},H={buffer:r.headerBuf,offset:v.p*eo,size:Gr},W={buffer:r.compactBuf,offset:v.p*jr,size:jr},Y=o.createBindGroup({layout:R.getBindGroupLayout(0),entries:v.useDp4a?[{binding:10,resource:z},{binding:3,resource:{buffer:v.normBufA}},{binding:4,resource:{buffer:v.normBufB}},{binding:11,resource:{buffer:r.rowOut}},{binding:12,resource:{buffer:r.colOut}},{binding:13,resource:H},{binding:14,resource:W}]:[{binding:11,resource:z},{binding:3,resource:{buffer:v.normBufA}},{binding:4,resource:{buffer:v.normBufB}},{binding:12,resource:{buffer:r.rowOut}},{binding:13,resource:{buffer:r.colOut}},{binding:14,resource:H},{binding:15,resource:W}]});C.setPipeline(R),C.setBindGroup(0,Y),C.dispatchWorkgroups(Math.ceil(v.nA/64))}E+=N}}C.end();for(const v of a){if(!v.active)continue;const O=v.p*ho;F.copyBufferToBuffer(r.headerBuf,v.p*eo,r.stagingBuf,O,Gr),F.copyBufferToBuffer(r.compactBuf,v.p*jr,r.stagingBuf,O+Gr,jr)}o.queue.submit([F.finish()]);const B=++n.seq;try{await r.stagingBuf.mapAsync(GPUMapMode.READ,0,x)}catch(v){for(const O of u)O.destroy();for(const O of a)O.active&&(zt(n,O.item.idA),zt(n,O.item.idB));throw new Error(`GPU batch match readback failed: ${v?.message??v}${await lr()}`,{cause:v})}B>n.settledSeq&&(n.settledSeq=B),n.settledSeq===n.seq&&(n.stagedBytes=0);const k=performance.now()-_,I=k/g,T=new Array(i),D=[];try{const v=r.stagingBuf.getMappedRange(0,x),O=new Uint32Array(v),G=new Float32Array(v);for(const R of a){if(!R.active){T[R.p]={pairs:new Uint32Array(0),distances:new Float32Array(0),count:0,nA:R.nA,nB:R.nB,gpuMs:0,overflowFallback:!1};continue}const j=R.p*ho>>2,U=O[j];if(U>Zo){D.push(R.p);continue}const q=j+(Gr>>2),L=U;if(L===0){T[R.p]={pairs:new Uint32Array(0),distances:new Float32Array(0),count:0,nA:R.nA,nB:R.nB,gpuMs:I,overflowFallback:!1};continue}const N=new Int32Array(L);let V=!0,M=-1;for(let W=0;W<L;W++){N[W]=W;const Y=O[q+W*4];Y<M&&(V=!1),M=Y}V||N.sort((W,Y)=>O[q+W*4]-O[q+Y*4]);const z=new Uint32Array(L*2),H=new Float32Array(L);for(let W=0;W<L;W++){const Y=q+N[W]*4;z[W*2]=O[Y],z[W*2+1]=O[Y+1],H[W]=G[Y+2]}T[R.p]={pairs:z,distances:H,count:L,nA:R.nA,nB:R.nB,gpuMs:I,overflowFallback:!1}}}finally{r.stagingBuf.unmap();for(const v of u)v.destroy()}n.stats.calls+=g-D.length,n.stats.gpuMs+=k;for(const v of D){const O=e[v],G=await ti(n,O.A,O.B,O.idA,O.idB,O.dim,O.ratioThreshold,O.crossCheck),R=G.count,j=new Uint32Array(R*2),U=new Float32Array(R);for(let q=0;q<R;q++){const L=G.matches[q];j[q*2]=L.ia,j[q*2+1]=L.ib,U[q]=L.dist}T[v]={pairs:j,distances:U,count:R,nA:G.nA,nB:G.nB,gpuMs:I+G.gpuMs,overflowFallback:!0}}return T}var ri=Object.freeze({__proto__:null,MATCH_GPU_GEOMETRY:Ha,beginGpuMatchRun:ts,endGpuMatchRun:as,getActiveMatchDevice:rs,getCachedGpuDescriptorEntry:os,matchDescriptorBatchGpu:ps,matchDescriptorsGpu:fs,registerGpuDescriptorsDirect:us,uploadGpuDescriptors:cs}),ys=`// Zero-Copy WebGPU SIFT / DoG Front-End
//
// Pipeline:
//   1. rgbaTexToLuma      : texture_2d<f32> -> [0, 1] luma (area-averaged resize / 2x upsample)
//   2. gaussBlurH / V     : shared-memory tiled separable Gaussian blur (max radius 16) + fused DoG write
//   3. downsample2x       : 2x decimation between octaves
//   4. detectExtremaNms   : 3x3x3 NMS + 5-iter 3D Taylor refinement + Harris edge filter
//   5. assignOrientations : 36-bin Gaussian histogram, 1x 5-tap smooth, up to 2 peaks
//   6. extractRootSiftU8  : 1 workgroup (64 threads) per kp -> 4x4x8 RootSIFT packed u32 (matchDp4a layout)
//   7. sampleKeypointRgb  : GPU bilinear RGB sampling at native-px coords -> packed RGB u32
//   8. rgbaTexToPrewarmRgba: area-averaged premultiplied-alpha resize onto opaque black
//
// All entry points bind <= 8 storage buffers via explicit GPUBindGroupLayout in gpuSift.ts,
// avoid dynamic-indexed \`var<function>\` arrays (Naga-safe), avoid reserved WGSL keywords,
// and write every bound \`read_write\` storage buffer.

const PI: f32 = 3.14159265358979323846;
const TWO_PI: f32 = 6.28318530717958647692;

struct ResizeParams {
  dstW: u32,
  dstH: u32,
  srcW: u32,
  srcH: u32,
};

struct BlurParams {
  w: u32,
  h: u32,
  radius: u32,
  // 0 = write blurOut only, 1 = write blurOut + dogOut, 2 = write dogOut only.
  mode: u32,
};

struct DownParams {
  dstW: u32,
  dstH: u32,
  srcW: u32,
  srcH: u32,
};

struct ExtremaParams {
  w: u32,
  h: u32,
  scaleIdx: u32,
  octave: u32,
  contrastThresh: f32,
  edgeThresh: f32,
  maxCands: u32,
  sigmaBase: f32,
  sigmaK: f32,
  octaveScale: f32,
  _p0: f32,
  _p1: f32,
};

// Candidate keypoint: (x_oct, y_oct, sigma_full, response, x_full, y_full, octave_f, _pad)
struct CandKp {
  xOct: f32,
  yOct: f32,
  sigmaFull: f32,
  response: f32,
  xFull: f32,
  yFull: f32,
  octaveF: f32,
  scaleF: f32,
};

struct OrientParams {
  w: u32,
  h: u32,
  numCands: u32,
  maxOut: u32,
  octave: u32,
  scaleIdx: u32,
  maxOrientations: u32,
  octaveScale: f32,
  targetW: f32,
  targetH: f32,
  _p0: f32,
  _p1: f32,
};

// Oriented keypoint: (xOct, yOct, sigmaOct, response, xFull, yFull, sigmaFull, angle)
struct OrientedKp {
  xOct: f32,
  yOct: f32,
  sigmaOct: f32,
  response: f32,
  xFull: f32,
  yFull: f32,
  sigmaFull: f32,
  angle: f32,
};

struct DescParams {
  w: u32,
  h: u32,
  numKps: u32,
  octave: u32,
  scaleIdx: u32,
  dstOffset: u32,
  _p1: u32,
  _p2: u32,
};

struct RgbParams {
  count: u32,
  nativeW: u32,
  nativeH: u32,
  _pad: u32,
};

// ---------------------------------------------------------------------------
// 1. rgbaTexToLuma: sample input RGBA texture with bilinear resize -> [0, 1] luma
// ---------------------------------------------------------------------------
// 1. rgbaTexToLuma: U0, T1, S2, RW3  [1 storage]
@group(0) @binding(0) var<uniform> rszP: ResizeParams;
@group(0) @binding(1) var inputTex: texture_2d<f32>;
@group(0) @binding(2) var inputSampler: sampler;
@group(0) @binding(3) var<storage, read_write> lumaOut: array<f32>;

fn sampleAreaRgba(x: u32, y: u32, premulAlpha: bool) -> vec4f {
  let dstWf = f32(rszP.dstW);
  let dstHf = f32(rszP.dstH);
  if (rszP.srcW <= rszP.dstW && rszP.srcH <= rszP.dstH) {
    let u = (f32(x) + 0.5) / dstWf;
    let v = (f32(y) + 0.5) / dstHf;
    let c = textureSampleLevel(inputTex, inputSampler, vec2f(u, v), 0.0);
    if (premulAlpha) {
      let a = clamp(c.a, 0.0, 1.0);
      return vec4f(c.rgb * a, 1.0);
    }
    return c;
  }
  let x0 = f32(x) / dstWf;
  let x1 = f32(x + 1u) / dstWf;
  let y0 = f32(y) / dstHf;
  let y1 = f32(y + 1u) / dstHf;
  let scaleX = f32(rszP.srcW) / dstWf;
  let scaleY = f32(rszP.srcH) / dstHf;
  let tapsX = select(1u, min(6u, u32(ceil(scaleX))), rszP.srcW > rszP.dstW);
  let tapsY = select(1u, min(6u, u32(ceil(scaleY))), rszP.srcH > rszP.dstH);
  let invX = 1.0 / f32(tapsX);
  let invY = 1.0 / f32(tapsY);
  var acc = vec3f(0.0, 0.0, 0.0);
  var accA = 0.0;
  for (var ty = 0u; ty < tapsY; ty++) {
    let v = mix(y0, y1, (f32(ty) + 0.5) * invY);
    for (var tx = 0u; tx < tapsX; tx++) {
      let u = mix(x0, x1, (f32(tx) + 0.5) * invX);
      let c = textureSampleLevel(inputTex, inputSampler, vec2f(u, v), 0.0);
      if (premulAlpha) {
        let a = clamp(c.a, 0.0, 1.0);
        acc += c.rgb * a;
      } else {
        acc += c.rgb;
      }
      accA += c.a;
    }
  }
  let invN = invX * invY;
  return vec4f(acc * invN, accA * invN);
}

@compute @workgroup_size(16, 16)
fn rgbaTexToLuma(@builtin(global_invocation_id) gid: vec3u) {
  let x = gid.x;
  let y = gid.y;
  if (x >= rszP.dstW || y >= rszP.dstH) { return; }
  let c = sampleAreaRgba(x, y, false);
  // Rec. 601 luma matching websfm-core grayscale conversion.
  let g = 0.299 * c.r + 0.587 * c.g + 0.114 * c.b;
  lumaOut[y * rszP.dstW + x] = g;
}

// ---------------------------------------------------------------------------
// 2. Separable Gaussian blur (horizontal & vertical, clamped border)
// ---------------------------------------------------------------------------
// 2. gaussBlurH: U4, R5, R6, RW7  [3 storage]
//    gaussBlurV: U4, R5, R6, RW7, R12, RW14  [5 storage]
@group(0) @binding(4) var<uniform> blurP: BlurParams;
@group(0) @binding(5) var<storage, read> blurIn: array<f32>;
@group(0) @binding(6) var<storage, read> blurKernel: array<f32>;
@group(0) @binding(7) var<storage, read_write> blurOut: array<f32>;
@group(0) @binding(12) var<storage, read> blurPrev: array<f32>;
@group(0) @binding(14) var<storage, read_write> dogOut: array<f32>;

var<workgroup> tileH: array<f32, 768>; // 16 rows x (16 + 2 * 16) cols
var<workgroup> tileV: array<f32, 768>; // (16 + 2 * 16) rows x 16 cols

@compute @workgroup_size(16, 16)
fn gaussBlurH(
  @builtin(workgroup_id) wgid: vec3u,
  @builtin(local_invocation_id) lid: vec3u,
  @builtin(global_invocation_id) gid: vec3u,
) {
  let validSize = blurP.w > 0u && blurP.h > 0u;
  let maxX = i32(max(blurP.w, 1u)) - 1;
  let maxY = i32(max(blurP.h, 1u)) - 1;
  let rad = i32(min(blurP.radius, 16u));
  let lx = i32(lid.x);
  let ly = i32(lid.y);
  let x = i32(gid.x);
  let y = i32(gid.y);
  let loadRow = u32(clamp(y, 0, maxY)) * blurP.w;
  let baseX = i32(wgid.x) * 16 - 16;
  let tileRow = ly * 48;

  // Cooperatively load center [16..31], left apron [16-rad..15], right apron [32..31+rad].
  if (validSize) {
    let cx = u32(clamp(baseX + lx + 16, 0, maxX));
    tileH[tileRow + lx + 16] = blurIn[loadRow + cx];
    if (lx >= 16 - rad) {
      let lxCoord = u32(clamp(baseX + lx, 0, maxX));
      tileH[tileRow + lx] = blurIn[loadRow + lxCoord];
    }
    if (lx < rad) {
      let rxCoord = u32(clamp(baseX + lx + 32, 0, maxX));
      tileH[tileRow + lx + 32] = blurIn[loadRow + rxCoord];
    }
  }
  workgroupBarrier();

  if (validSize && x <= maxX && y <= maxY) {
    let tMid = tileRow + lx + 16;
    var sum = tileH[tMid] * blurKernel[0];
    for (var k = 1; k <= rad; k++) {
      sum += (tileH[tMid - k] + tileH[tMid + k]) * blurKernel[u32(k)];
    }
    let idx = u32(y) * blurP.w + u32(x);
    blurOut[idx] = sum;
  }
}

@compute @workgroup_size(16, 16)
fn gaussBlurV(
  @builtin(workgroup_id) wgid: vec3u,
  @builtin(local_invocation_id) lid: vec3u,
  @builtin(global_invocation_id) gid: vec3u,
) {
  let validSize = blurP.w > 0u && blurP.h > 0u;
  let maxX = i32(max(blurP.w, 1u)) - 1;
  let maxY = i32(max(blurP.h, 1u)) - 1;
  let rad = i32(min(blurP.radius, 16u));
  let lx = i32(lid.x);
  let ly = i32(lid.y);
  let x = i32(gid.x);
  let y = i32(gid.y);
  let loadX = u32(clamp(x, 0, maxX));
  let baseY = i32(wgid.y) * 16 - 16;

  // Cooperatively load center [16..31], top apron [16-rad..15], bottom apron [32..31+rad].
  if (validSize) {
    let cy = u32(clamp(baseY + ly + 16, 0, maxY));
    tileV[(ly + 16) * 16 + lx] = blurIn[cy * blurP.w + loadX];
    if (ly >= 16 - rad) {
      let ty = u32(clamp(baseY + ly, 0, maxY));
      tileV[ly * 16 + lx] = blurIn[ty * blurP.w + loadX];
    }
    if (ly < rad) {
      let by = u32(clamp(baseY + ly + 32, 0, maxY));
      tileV[(ly + 32) * 16 + lx] = blurIn[by * blurP.w + loadX];
    }
  }
  workgroupBarrier();

  if (validSize && x <= maxX && y <= maxY) {
    let tMid = (ly + 16) * 16 + lx;
    var sum = tileV[tMid] * blurKernel[0];
    for (var k = 1; k <= rad; k++) {
      sum += (tileV[tMid - k * 16] + tileV[tMid + k * 16]) * blurKernel[u32(k)];
    }
    let idx = u32(y) * blurP.w + u32(x);
    if (blurP.mode != 2u) {
      blurOut[idx] = sum;
    }
    if (blurP.mode != 0u) {
      dogOut[idx] = sum - blurPrev[idx];
    }
  }
}

// ---------------------------------------------------------------------------
// 3. downsample2x: decimate octave base image
// ---------------------------------------------------------------------------
// 3. downsample2x: U8, R9, RW10  [2 storage]
@group(0) @binding(8) var<uniform> downP: DownParams;
@group(0) @binding(9) var<storage, read> downIn: array<f32>;
@group(0) @binding(10) var<storage, read_write> downOut: array<f32>;

@compute @workgroup_size(16, 16)
fn downsample2x(@builtin(global_invocation_id) gid: vec3u) {
  let x = gid.x;
  let y = gid.y;
  if (x >= downP.dstW || y >= downP.dstH) { return; }
  let sx = min(x * 2u, downP.srcW - 1u);
  let sy = min(y * 2u, downP.srcH - 1u);
  downOut[y * downP.dstW + x] = downIn[sy * downP.srcW + sx];
}

// ---------------------------------------------------------------------------
// 4. detectExtremaNms: 3x3x3 extrema + 5-iter 3D quadratic refinement + Harris edge filter
// ---------------------------------------------------------------------------
// 4. detectExtremaNms: U15, R16, R17, R18, RW19, RW20  [5 storage]
@group(0) @binding(15) var<uniform> extP: ExtremaParams;
@group(0) @binding(16) var<storage, read> dogPrev: array<f32>;
@group(0) @binding(17) var<storage, read> dogCurr: array<f32>;
@group(0) @binding(18) var<storage, read> dogNext: array<f32>;
@group(0) @binding(19) var<storage, read_write> candCount: array<atomic<u32>>;
@group(0) @binding(20) var<storage, read_write> candOut: array<CandKp>;

fn solve3x3Sym(
  h00: f32, h01: f32, h02: f32,
  h11: f32, h12: f32, h22: f32,
  b0: f32, b1: f32, b2: f32,
) -> vec4f {
  // Returns (x, y, z, ok) solving H * sol = -b via adjugate / det.
  let c00 = h11 * h22 - h12 * h12;
  let c01 = h02 * h12 - h01 * h22;
  let c02 = h01 * h12 - h02 * h11;
  let c11 = h00 * h22 - h02 * h02;
  let c12 = h01 * h02 - h00 * h12;
  let c22 = h00 * h11 - h01 * h01;
  let det = h00 * c00 + h01 * c01 + h02 * c02;
  if (abs(det) < 1e-12) {
    return vec4f(0.0, 0.0, 0.0, 0.0);
  }
  let inv = -1.0 / det;
  let x = (c00 * b0 + c01 * b1 + c02 * b2) * inv;
  let y = (c01 * b0 + c11 * b1 + c12 * b2) * inv;
  let z = (c02 * b0 + c12 * b1 + c22 * b2) * inv;
  return vec4f(x, y, z, 1.0);
}

@compute @workgroup_size(16, 16)
fn detectExtremaNms(@builtin(global_invocation_id) gid: vec3u) {
  let x = gid.x;
  let y = gid.y;
  let w = extP.w;
  let h = extP.h;
  if (x < 2u || y < 2u || x + 2u >= w || y + 2u >= h) { return; }

  let cIdx = y * w + x;
  let val = dogCurr[cIdx];
  let preThresh = 0.8 * extP.contrastThresh;
  if (abs(val) < preThresh) { return; }

  var isMax = true;
  var isMin = true;
  for (var dy = -1; dy <= 1; dy++) {
    let yy = u32(i32(y) + dy);
    let rOff = yy * w;
    for (var dx = -1; dx <= 1; dx++) {
      let xx = u32(i32(x) + dx);
      let idx = rOff + xx;
      let vp = dogPrev[idx];
      let vn = dogNext[idx];
      if (vp >= val || vn >= val) { isMax = false; }
      if (vp <= val || vn <= val) { isMin = false; }
      if (dx != 0 || dy != 0) {
        let vc = dogCurr[idx];
        if (vc >= val) { isMax = false; }
        if (vc <= val) { isMin = false; }
      }
      if (!isMax && !isMin) { return; }
    }
  }

  // 5-iteration 3D quadratic Taylor refinement (Lowe 2004).
  var ix = i32(x);
  var iy = i32(y);
  var ox = 0.0;
  var oy = 0.0;
  var os = 0.0;
  var refVal = val;
  var finalDxx = 0.0;
  var finalDyy = 0.0;
  var finalDxy = 0.0;
  var converged = false;
  let maxX = i32(w) - 2;
  let maxY = i32(h) - 2;
  let maxStep = f32(max(w, h));

  for (var it = 0; it < 5; it++) {
    let ux = u32(ix);
    let uy = u32(iy);
    let cc = dogCurr[uy * w + ux];
    let dx = 0.5 * (dogCurr[uy * w + ux + 1u] - dogCurr[uy * w + ux - 1u]);
    let dy = 0.5 * (dogCurr[(uy + 1u) * w + ux] - dogCurr[(uy - 1u) * w + ux]);
    let ds = 0.5 * (dogNext[uy * w + ux] - dogPrev[uy * w + ux]);

    let dxx = dogCurr[uy * w + ux + 1u] + dogCurr[uy * w + ux - 1u] - 2.0 * cc;
    let dyy = dogCurr[(uy + 1u) * w + ux] + dogCurr[(uy - 1u) * w + ux] - 2.0 * cc;
    let dss = dogNext[uy * w + ux] + dogPrev[uy * w + ux] - 2.0 * cc;
    let dxy = 0.25 * (
      dogCurr[(uy + 1u) * w + ux + 1u] - dogCurr[(uy + 1u) * w + ux - 1u] -
      dogCurr[(uy - 1u) * w + ux + 1u] + dogCurr[(uy - 1u) * w + ux - 1u]
    );
    let dxs = 0.25 * (
      dogNext[uy * w + ux + 1u] - dogNext[uy * w + ux - 1u] -
      dogPrev[uy * w + ux + 1u] + dogPrev[uy * w + ux - 1u]
    );
    let dys = 0.25 * (
      dogNext[(uy + 1u) * w + ux] - dogNext[(uy - 1u) * w + ux] -
      dogPrev[(uy + 1u) * w + ux] + dogPrev[(uy - 1u) * w + ux]
    );

    let sol = solve3x3Sym(dxx, dxy, dxs, dyy, dys, dss, dx, dy, ds);
    if (sol.w < 0.5) { return; }
    ox = sol.x;
    oy = sol.y;
    os = sol.z;
    if (!(abs(ox) < 1e6 && abs(oy) < 1e6 && abs(os) < 1e6)) { return; }
    if (abs(ox) < 0.5 && abs(oy) < 0.5) {
      if (abs(os) >= 0.5) { return; }
      refVal = cc + 0.5 * (dx * ox + dy * oy + ds * os);
      finalDxx = dxx;
      finalDyy = dyy;
      finalDxy = dxy;
      converged = true;
      break;
    }
    ix = ix + i32(round(clamp(ox, -maxStep, maxStep)));
    iy = iy + i32(round(clamp(oy, -maxStep, maxStep)));
    if (ix < 2 || iy < 2 || ix > maxX || iy > maxY) { return; }
  }

  if (!converged || abs(refVal) < extP.contrastThresh) { return; }

  // Edge response rejection (trace^2 / det < (r+1)^2 / r), reusing final Taylor Hessian terms.
  let tr = finalDxx + finalDyy;
  let det = finalDxx * finalDyy - finalDxy * finalDxy;
  let r = extP.edgeThresh;
  let ratioLim = ((r + 1.0) * (r + 1.0)) / r;
  if (det <= 0.0 || tr * tr >= ratioLim * det) { return; }

  let slot = atomicAdd(&candCount[0], 1u);
  if (slot >= extP.maxCands) { return; }

  let xOct = f32(ix) + ox;
  let yOct = f32(iy) + oy;
  let sEff = f32(extP.scaleIdx) + os;
  let sigmaOct = extP.sigmaBase * pow(extP.sigmaK, sEff);
  let xFull = xOct * extP.octaveScale;
  let yFull = yOct * extP.octaveScale;
  candOut[slot] = CandKp(
    xOct,
    yOct,
    sigmaOct * extP.octaveScale,
    abs(refVal),
    xFull,
    yFull,
    f32(extP.octave),
    f32(extP.scaleIdx),
  );
}

// ---------------------------------------------------------------------------
// 6. assignOrientations: 1 workgroup (64 threads) per candidate keypoint
// ---------------------------------------------------------------------------
// 6. assignOrientations: U21, R22, R23, RW24, RW25  [4 storage]
@group(0) @binding(21) var<uniform> oriP: OrientParams;
@group(0) @binding(22) var<storage, read> gaussImg: array<f32>;
@group(0) @binding(23) var<storage, read> candIn: array<CandKp>;
@group(0) @binding(24) var<storage, read_write> outCount: array<atomic<u32>>;
@group(0) @binding(25) var<storage, read_write> kpOut: array<OrientedKp>;

const ORI_FIXED_SCALE: f32 = 16384.0;
var<workgroup> oriHistAtom: array<atomic<i32>, 36>;
var<workgroup> oriHist: array<f32, 36>;
var<workgroup> oriSmooth: array<f32, 36>;

@compute @workgroup_size(64)
fn assignOrientations(
  @builtin(workgroup_id) wid: vec3u,
  @builtin(local_invocation_id) lid: vec3u,
) {
  let cIdx = wid.x;
  let tid = lid.x;
  let activeCand = cIdx < oriP.numCands;

  var c = CandKp(0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
  var sigmaOct = 1.0;
  if (activeCand) {
    c = candIn[cIdx];
    sigmaOct = c.sigmaFull / oriP.octaveScale;
  }

  if (tid < 36u) {
    atomicStore(&oriHistAtom[tid], 0);
  }
  workgroupBarrier();

  if (activeCand) {
    let winSigma = 1.5 * sigmaOct;
    let rad = clamp(i32(ceil(3.0 * winSigma)), 1, 18);
    let inv2SigSq = 1.0 / (2.0 * winSigma * winSigma);
    let cx = i32(round(c.xOct));
    let cy = i32(round(c.yOct));
    let w = i32(oriP.w);
    let h = i32(oriP.h);

    let radC = min(rad, 15);
    let span = 2 * radC + 1;
    let nPix = u32(span * span);

    for (var p = tid; p < nPix; p += 64u) {
      let dy = i32(p / u32(span)) - radC;
      let dx = i32(p % u32(span)) - radC;
      let py = cy + dy;
      let px = cx + dx;
      if (py < 1 || py >= h - 1 || px < 1 || px >= w - 1) { continue; }
      let row = u32(py) * oriP.w;
      let u = u32(px);
      let gx = gaussImg[row + u + 1u] - gaussImg[row + u - 1u];
      let gy = gaussImg[row + oriP.w + u] - gaussImg[row - oriP.w + u];
      let mag = sqrt(gx * gx + gy * gy);
      if (mag <= 1e-7) { continue; }
      let dxf = f32(px) - c.xOct;
      let dyf = f32(py) - c.yOct;
      let wgt = exp(-(dxf * dxf + dyf * dyf) * inv2SigSq);
      var ang = atan2(gy, gx);
      if (ang < 0.0) { ang += TWO_PI; }
      let bin = min(35u, u32(floor((ang / TWO_PI) * 36.0)));
      let qv = i32(round(mag * wgt * ORI_FIXED_SCALE));
      if (qv > 0) {
        atomicAdd(&oriHistAtom[bin], qv);
      }
    }
  }
  workgroupBarrier();

  if (tid < 36u) {
    oriHist[tid] = f32(atomicLoad(&oriHistAtom[tid]));
  }
  workgroupBarrier();

  // Single exact 5-tap pass equivalent to 2x circular [0.25, 0.5, 0.25] smoothing (1 barrier vs 4).
  if (tid < 36u) {
    let hL2 = oriHist[(tid + 34u) % 36u];
    let hL1 = oriHist[(tid + 35u) % 36u];
    let hC = oriHist[tid];
    let hR1 = oriHist[(tid + 1u) % 36u];
    let hR2 = oriHist[(tid + 2u) % 36u];
    oriSmooth[tid] = 0.0625 * (hL2 + hR2) + 0.25 * (hL1 + hR1) + 0.375 * hC;
  }
  workgroupBarrier();

  if (activeCand && tid == 0u) {
    var maxPeak = 0.0;
    for (var b = 0u; b < 36u; b++) {
      maxPeak = max(maxPeak, oriSmooth[b]);
    }
    if (maxPeak <= 1e-7) { return; }
    let thresh = 0.8 * maxPeak;
    var bestB = 0u;
    var bestV = -1.0;
    var secB = 0u;
    var secV = -1.0;

    for (var b = 0u; b < 36u; b++) {
      let v = oriSmooth[b];
      let vl = oriSmooth[(b + 35u) % 36u];
      let vr = oriSmooth[(b + 1u) % 36u];
      if (v >= vl && v > vr && v >= thresh) {
        if (v > bestV) {
          secB = bestB;
          secV = bestV;
          bestB = b;
          bestV = v;
        } else if (v > secV) {
          secB = b;
          secV = v;
        }
      }
    }

    let nEmit = select(0u, select(1u, min(oriP.maxOrientations, 2u), secV >= thresh), bestV >= thresh);
    for (var e = 0u; e < nEmit; e++) {
      let b = select(bestB, secB, e == 1u);
      let vl = oriSmooth[(b + 35u) % 36u];
      let vc = oriSmooth[b];
      let vr = oriSmooth[(b + 1u) % 36u];
      let denom = vl - 2.0 * vc + vr;
      var interp = 0.0;
      if (abs(denom) > 1e-9) {
        interp = clamp(0.5 * (vl - vr) / denom, -0.5, 0.5);
      }
      var ang = ((f32(b) + 0.5 + interp) * TWO_PI) / 36.0;
      if (ang >= TWO_PI) { ang -= TWO_PI; }
      if (ang < 0.0) { ang += TWO_PI; }
      let slot = atomicAdd(&outCount[0], 1u);
      if (slot < oriP.maxOut) {
        kpOut[slot] = OrientedKp(
          c.xOct,
          c.yOct,
          sigmaOct,
          c.response,
          c.xFull,
          c.yFull,
          c.sigmaFull,
          ang,
        );
      }
    }
  }
}

// ---------------------------------------------------------------------------
// 7. extractRootSiftU8: 1 workgroup (64 threads) per surviving keypoint
//    Accumulates rotated 4x4x8 trilinear histogram in workgroup atomic<i32>
//    fixed-point (exact, fast, zero dynamic-indexed var<function> arrays!),
//    then L2-norm -> clip 0.2 -> L2-norm -> RootSIFT -> pack 4 x u8 into u32.
// ---------------------------------------------------------------------------
// 7. extractRootSiftU8: U26, R27, R28, RW29  [3 storage]
@group(0) @binding(26) var<uniform> descP: DescParams;
@group(0) @binding(27) var<storage, read> dGauss: array<f32>;
@group(0) @binding(28) var<storage, read> dKps: array<OrientedKp>;
@group(0) @binding(29) var<storage, read_write> descOutU32: array<u32>;

const HIST_FIXED_SCALE: f32 = 16384.0;
var<workgroup> histAtom: array<atomic<i32>, 128>;
var<workgroup> histF32: array<f32, 128>;
var<workgroup> reduceBuf: array<f32, 64>;

@compute @workgroup_size(64)
fn extractRootSiftU8(
  @builtin(workgroup_id) wid: vec3u,
  @builtin(local_invocation_id) lid: vec3u,
) {
  let kpIdx = wid.x;
  let tid = lid.x;
  let activeKp = kpIdx < descP.numKps;

  atomicStore(&histAtom[tid], 0);
  atomicStore(&histAtom[tid + 64u], 0);
  workgroupBarrier();

  if (activeKp) {
    let kp = dKps[kpIdx];
    let w = i32(descP.w);
    let h = i32(descP.h);
    let histWidth = 3.0 * kp.sigmaOct;
    let rad = clamp(i32(round(histWidth * 1.41421356 * 2.5)), 2, 36);
    let cosT = cos(kp.angle);
    let sinT = sin(kp.angle);
    let invExp = -1.0 / 8.0; // -1 / (2 * (d/2)^2), d=4
    let halfSpan = 2.5 * histWidth;
    let baseX = i32(round(kp.xOct));
    let baseY = i32(round(kp.yOct));
    let yMin = max(1 - baseY, -rad);
    let yMax = min(h - 2 - baseY, rad);
    let minDxBound = max(1 - baseX, -rad);
    let maxDxBound = min(w - 2 - baseX, rad);
    let xBias = kp.xOct - f32(baseX);
    var pixelIdx = 0u;

    // Walk tight per-row intervals of the rotated square/diamond, skipping ~50% empty corners.
    for (var dy = yMin; dy <= yMax; dy++) {
      let py = baseY + dy;
      let dyf = f32(py) - kp.yOct;
      var lo = -1e9;
      var hi = 1e9;
      if (abs(sinT) > 1e-6) {
        let a = (dyf * cosT - halfSpan) / sinT;
        let b = (dyf * cosT + halfSpan) / sinT;
        lo = max(lo, min(a, b));
        hi = min(hi, max(a, b));
      } else if (abs(dyf * cosT) >= halfSpan) {
        continue;
      }
      if (abs(cosT) > 1e-6) {
        let a = (-dyf * sinT - halfSpan) / cosT;
        let b = (-dyf * sinT + halfSpan) / cosT;
        lo = max(lo, min(a, b));
        hi = min(hi, max(a, b));
      } else if (abs(dyf * sinT) >= halfSpan) {
        continue;
      }
      let dxMin = max(minDxBound, i32(floor(xBias + lo)));
      let dxMax = min(maxDxBound, i32(ceil(xBias + hi)));
      if (dxMin > dxMax) { continue; }
      let rowLen = u32(dxMax - dxMin + 1);
      let startIdx = (tid + 64u - (pixelIdx & 63u)) & 63u;
      let row = u32(py) * descP.w;

      for (var local = startIdx; local < rowLen; local += 64u) {
        let dx = dxMin + i32(local);
        let px = baseX + dx;
        let dxf = f32(px) - kp.xOct;
        let rRot = (-(dxf * sinT) + dyf * cosT) / histWidth;
        let cRot = (dxf * cosT + dyf * sinT) / histWidth;
        let rBin = rRot + 1.5;
        let cBin = cRot + 1.5;
        if (rBin <= -1.0 || rBin >= 4.0 || cBin <= -1.0 || cBin >= 4.0) { continue; }

        let u = u32(px);
        let gx = dGauss[row + u + 1u] - dGauss[row + u - 1u];
        let gy = dGauss[row + descP.w + u] - dGauss[row - descP.w + u];
        let mag = sqrt(gx * gx + gy * gy);
        if (mag <= 1e-7) { continue; }

        var ang = atan2(gy, gx) - kp.angle;
        while (ang < 0.0) { ang += TWO_PI; }
        while (ang >= TWO_PI) { ang -= TWO_PI; }
        let oBin = (ang / TWO_PI) * 8.0;
        let wgt = mag * exp((rRot * rRot + cRot * cRot) * invExp);

        let r0 = i32(floor(rBin));
        let c0 = i32(floor(cBin));
        let o0 = i32(floor(oBin));
        let dr = rBin - f32(r0);
        let dc = cBin - f32(c0);
        let do_ = oBin - f32(o0);

        for (var ri = 0; ri < 2; ri++) {
          let rb = r0 + ri;
          if (rb < 0 || rb >= 4) { continue; }
          let wr = select(1.0 - dr, dr, ri == 1);
          for (var ci = 0; ci < 2; ci++) {
            let cb = c0 + ci;
            if (cb < 0 || cb >= 4) { continue; }
            let wc = wr * select(1.0 - dc, dc, ci == 1);
            for (var oi = 0; oi < 2; oi++) {
              let ob = (o0 + oi) & 7;
              let wo = wc * select(1.0 - do_, do_, oi == 1);
              let hIdx = u32((rb * 4 + cb) * 8 + ob);
              let qv = i32(round(wgt * wo * HIST_FIXED_SCALE));
              if (qv > 0) {
                atomicAdd(&histAtom[hIdx], qv);
              }
            }
          }
        }
      }
      pixelIdx += rowLen;
    }
  }
  workgroupBarrier();

  let f0 = f32(atomicLoad(&histAtom[tid]));
  let f1 = f32(atomicLoad(&histAtom[tid + 64u]));
  histF32[tid] = f0;
  histF32[tid + 64u] = f1;
  reduceBuf[tid] = f0 * f0 + f1 * f1;
  workgroupBarrier();

  // Unrolled 64-thread tree reduction for L2 norm (strictly uniform control flow).
  if (tid < 32u) { reduceBuf[tid] += reduceBuf[tid + 32u]; }
  workgroupBarrier();
  if (tid < 16u) { reduceBuf[tid] += reduceBuf[tid + 16u]; }
  workgroupBarrier();
  if (tid < 8u) { reduceBuf[tid] += reduceBuf[tid + 8u]; }
  workgroupBarrier();
  if (tid < 4u) { reduceBuf[tid] += reduceBuf[tid + 4u]; }
  workgroupBarrier();
  if (tid < 2u) { reduceBuf[tid] += reduceBuf[tid + 2u]; }
  workgroupBarrier();
  if (tid < 1u) { reduceBuf[tid] += reduceBuf[tid + 1u]; }
  workgroupBarrier();

  let invL2 = 1.0 / (sqrt(reduceBuf[0]) + 1e-12);
  let c0 = min(0.2, histF32[tid] * invL2);
  let c1 = min(0.2, histF32[tid + 64u] * invL2);
  histF32[tid] = c0;
  histF32[tid + 64u] = c1;
  reduceBuf[tid] = c0 * c0 + c1 * c1;
  workgroupBarrier();

  if (tid < 32u) { reduceBuf[tid] += reduceBuf[tid + 32u]; }
  workgroupBarrier();
  if (tid < 16u) { reduceBuf[tid] += reduceBuf[tid + 16u]; }
  workgroupBarrier();
  if (tid < 8u) { reduceBuf[tid] += reduceBuf[tid + 8u]; }
  workgroupBarrier();
  if (tid < 4u) { reduceBuf[tid] += reduceBuf[tid + 4u]; }
  workgroupBarrier();
  if (tid < 2u) { reduceBuf[tid] += reduceBuf[tid + 2u]; }
  workgroupBarrier();
  if (tid < 1u) { reduceBuf[tid] += reduceBuf[tid + 1u]; }
  workgroupBarrier();

  let invL2b = 1.0 / (sqrt(reduceBuf[0]) + 1e-12);
  let n0 = histF32[tid] * invL2b;
  let n1 = histF32[tid + 64u] * invL2b;
  histF32[tid] = n0;
  histF32[tid + 64u] = n1;
  // L1 norm for RootSIFT conversion.
  reduceBuf[tid] = n0 + n1;
  workgroupBarrier();

  if (tid < 32u) { reduceBuf[tid] += reduceBuf[tid + 32u]; }
  workgroupBarrier();
  if (tid < 16u) { reduceBuf[tid] += reduceBuf[tid + 16u]; }
  workgroupBarrier();
  if (tid < 8u) { reduceBuf[tid] += reduceBuf[tid + 8u]; }
  workgroupBarrier();
  if (tid < 4u) { reduceBuf[tid] += reduceBuf[tid + 4u]; }
  workgroupBarrier();
  if (tid < 2u) { reduceBuf[tid] += reduceBuf[tid + 2u]; }
  workgroupBarrier();
  if (tid < 1u) { reduceBuf[tid] += reduceBuf[tid + 1u]; }
  workgroupBarrier();

  let l1 = reduceBuf[0];
  let invL1 = select(0.0, 1.0 / l1, l1 > 1e-12);
  histF32[tid] = clamp(round(sqrt(max(0.0, n0 * invL1)) * 512.0), 0.0, 255.0);
  histF32[tid + 64u] = clamp(round(sqrt(max(0.0, n1 * invL1)) * 512.0), 0.0, 255.0);
  workgroupBarrier();

  // Pack 4 x u8 into one u32 word (32 words per descriptor, exact matchDp4a.wgsl layout).
  if (activeKp && tid < 32u) {
    let b = tid * 4u;
    let packed =
      u32(histF32[b]) |
      (u32(histF32[b + 1u]) << 8u) |
      (u32(histF32[b + 2u]) << 16u) |
      (u32(histF32[b + 3u]) << 24u);
    descOutU32[(descP.dstOffset + kpIdx) * 32u + tid] = packed;
  }
}

// ---------------------------------------------------------------------------
// 8. sampleKeypointRgb: sample native inputTex at keypoint (x, y) coords
//    Pack r | (g << 8) | (b << 16) into u32 (eliminates full-image CPU readback).
// ---------------------------------------------------------------------------
// 8. sampleKeypointRgb: U30, T1, S2, R31, RW32  [2 storage]
@group(0) @binding(30) var<uniform> rgbP: RgbParams;
@group(0) @binding(31) var<storage, read> rgbCoords: array<vec2f>;
@group(0) @binding(32) var<storage, read_write> rgbOutU32: array<u32>;

@compute @workgroup_size(64)
fn sampleKeypointRgb(@builtin(global_invocation_id) gid: vec3u) {
  let idx = gid.x;
  if (idx >= rgbP.count) { return; }
  let coord = rgbCoords[idx];
  let uv = vec2f(
    (coord.x + 0.5) / f32(rgbP.nativeW),
    (coord.y + 0.5) / f32(rgbP.nativeH),
  );
  let c = textureSampleLevel(inputTex, inputSampler, uv, 0.0);
  let r = u32(round(clamp(c.r, 0.0, 1.0) * 255.0));
  let g = u32(round(clamp(c.g, 0.0, 1.0) * 255.0));
  let b = u32(round(clamp(c.b, 0.0, 1.0) * 255.0));
  rgbOutU32[idx] = r | (g << 8u) | (b << 16u);
}

// ---------------------------------------------------------------------------
// 9. rgbaTexToPrewarmRgba: bilinearly resize native inputTex onto opaque black
//    for zero-redundancy 3DGS training photo prewarm in the same GPU decode.
// ---------------------------------------------------------------------------
// 9. rgbaTexToPrewarmRgba: U0, T1, S2, RW33  [1 storage]
@group(0) @binding(33) var<storage, read_write> prewarmOutU32: array<u32>;

@compute @workgroup_size(16, 16)
fn rgbaTexToPrewarmRgba(@builtin(global_invocation_id) gid: vec3u) {
  let x = gid.x;
  let y = gid.y;
  if (x >= rszP.dstW || y >= rszP.dstH) { return; }
  // Premultiplied alpha averaged per tap before rounding eliminates straight-alpha bleed.
  let c = sampleAreaRgba(x, y, true);
  let r = u32(round(clamp(c.r, 0.0, 1.0) * 255.0));
  let g = u32(round(clamp(c.g, 0.0, 1.0) * 255.0));
  let b = u32(round(clamp(c.b, 0.0, 1.0) * 255.0));
  prewarmOutU32[y * rszP.dstW + x] = r | (g << 8u) | (b << 16u) | (255u << 24u);
}
`;const Rr=128,xa=5;function Ba(n,e){const t=Number.isFinite(e)&&e>0?e:1;return(n+.5)/t-.5}const sr=3,or=sr+3,oo=1.6,va=.5,Sa=Math.pow(2,1/sr),bs=6,Wr=16,_o=16384,Oo=24576,hs=16,ws=32,Kr=32,Pa=new WeakMap;function Ce(n,e){return{binding:n,visibility:GPUShaderStage.COMPUTE,buffer:{type:e}}}async function ar(n,e,t,r){const o=n.createBindGroupLayout({label:`gpuSift:${t}:bgl`,entries:r}),l=n.createPipelineLayout({label:`gpuSift:${t}:pl`,bindGroupLayouts:[o]}),c=await n.createComputePipelineAsync({label:`gpuSift:${t}`,layout:l,compute:{module:e,entryPoint:t}});return{layout:o,pipeline:c}}function xs(n){const e=Pa.get(n);if(e)return e;const t=(async()=>{n.pushErrorScope("validation"),n.pushErrorScope("out-of-memory");try{const r=n.createShaderModule({label:"gpu-sift-dog",code:ys}),[o,l,c,f,i,u,a,s,d]=await Promise.all([ar(n,r,"rgbaTexToLuma",[Ce(0,"uniform"),{binding:1,visibility:GPUShaderStage.COMPUTE,texture:{sampleType:"float"}},{binding:2,visibility:GPUShaderStage.COMPUTE,sampler:{type:"filtering"}},Ce(3,"storage")]),ar(n,r,"rgbaTexToPrewarmRgba",[Ce(0,"uniform"),{binding:1,visibility:GPUShaderStage.COMPUTE,texture:{sampleType:"float"}},{binding:2,visibility:GPUShaderStage.COMPUTE,sampler:{type:"filtering"}},Ce(33,"storage")]),ar(n,r,"gaussBlurH",[Ce(4,"uniform"),Ce(5,"read-only-storage"),Ce(6,"read-only-storage"),Ce(7,"storage")]),ar(n,r,"gaussBlurV",[Ce(4,"uniform"),Ce(5,"read-only-storage"),Ce(6,"read-only-storage"),Ce(7,"storage"),Ce(12,"read-only-storage"),Ce(14,"storage")]),ar(n,r,"downsample2x",[Ce(8,"uniform"),Ce(9,"read-only-storage"),Ce(10,"storage")]),ar(n,r,"detectExtremaNms",[Ce(15,"uniform"),Ce(16,"read-only-storage"),Ce(17,"read-only-storage"),Ce(18,"read-only-storage"),Ce(19,"storage"),Ce(20,"storage")]),ar(n,r,"assignOrientations",[Ce(21,"uniform"),Ce(22,"read-only-storage"),Ce(23,"read-only-storage"),Ce(24,"storage"),Ce(25,"storage")]),ar(n,r,"extractRootSiftU8",[Ce(26,"uniform"),Ce(27,"read-only-storage"),Ce(28,"read-only-storage"),Ce(29,"storage")]),ar(n,r,"sampleKeypointRgb",[Ce(30,"uniform"),{binding:1,visibility:GPUShaderStage.COMPUTE,texture:{sampleType:"float"}},{binding:2,visibility:GPUShaderStage.COMPUTE,sampler:{type:"filtering"}},Ce(31,"read-only-storage"),Ce(32,"storage")])]),w=n.createSampler({magFilter:"linear",minFilter:"linear",addressModeU:"clamp-to-edge",addressModeV:"clamp-to-edge"}),m=await n.popErrorScope(),g=await n.popErrorScope();return m||g?(console.warn?.("[gpuSift] pipeline validation failed:",g?.message??m?.message),null):{rgbaTexToLuma:o,rgbaTexToPrewarmRgba:l,gaussBlurH:c,gaussBlurV:f,downsample2x:i,detectExtremaNms:u,assignOrientations:a,extractRootSiftU8:s,sampleKeypointRgb:d,sampler:w}}catch(r){return await n.popErrorScope().catch(()=>{}),await n.popErrorScope().catch(()=>{}),console.warn?.("[gpuSift] pipeline init error:",r),null}})();return Pa.set(n,t),t}function Aa(n){const e=Math.min(hs,Math.max(1,Math.ceil(3*n))),t=new Float32Array(e+1),r=1/(2*n*n);let o=1;t[0]=1;for(let c=1;c<=e;c++){const f=Math.exp(-(c*c)*r);t[c]=f,o+=2*f}const l=1/o;for(let c=0;c<=e;c++)t[c]*=l;return{data:t,radius:e}}function Bs(n,e,t){const r=Math.max(n,e);if(t>=1200&&r>0&&r<900){const o=Math.min(2,t/r),l=Math.max(1,Math.round(n*o)),c=Math.max(1,Math.round(e*o));return{targetW:l,targetH:c,detectScale:1,scaleX:l/n,scaleY:c/e}}if(t>0&&r>t){const o=t/r,l=Math.max(1,Math.round(n*o)),c=Math.max(1,Math.round(e*o)),f=l/n,i=c/e;return{targetW:l,targetH:c,detectScale:Math.min(f,i),scaleX:f,scaleY:i}}return{targetW:n,targetH:e,detectScale:1,scaleX:1,scaleY:1}}async function vs(n){const e=await xs(n);if(!e)return null;const t=new Float32Array(or);t[0]=oo;for(let B=1;B<or;B++)t[B]=t[B-1]*Sa;const r=Math.sqrt(Math.max(1e-6,oo*oo-va*va)),o=Aa(r),l=Array.from({length:or-1},(B,k)=>{const I=t[k],T=t[k+1];return Aa(Math.sqrt(Math.max(1e-6,T*T-I*I)))}),c=B=>{const k=n.createBuffer({size:Math.max(16,B.byteLength),usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST});return n.queue.writeBuffer(k,0,B.buffer,B.byteOffset,B.byteLength),k},f=c(o.data),i=l.map(B=>c(B.data)),u=new Uint32Array([0,0,0,0]),a=4,s=B=>{if(B){B.baseLuma.destroy(),B.rszParam.destroy(),B.countStage.destroy(),B.oriCountStage.destroy();for(const k of B.levels){for(const I of k.gauss)I.destroy();for(const I of k.dogs)I.destroy();k.blurTmp.destroy();for(const I of k.blurParams)I.destroy();k.downParam.destroy();for(const I of k.candBufs)I.destroy();for(const I of k.countBufs)I.destroy();for(const I of k.extParams)I.destroy();for(const I of k.oriCountBufs)I.destroy();for(const I of k.oriOutBufs)I.destroy();for(const I of k.oriParams)I.destroy()}}},d=B=>{B.prewarmParam?.destroy(),B.prewarmOutBuf?.destroy(),B.prewarmStage?.destroy(),B.prewarmParam=null,B.prewarmOutBuf=null,B.prewarmStage=null,B.prewarmW=0,B.prewarmH=0},w=(B,k,I)=>{const T=k*I*4;return B.prewarmW===k&&B.prewarmH===I&&B.prewarmParam&&B.prewarmOutBuf&&B.prewarmStage?{paramBuf:B.prewarmParam,outBuf:B.prewarmOutBuf,stageBuf:B.prewarmStage,bytes:T}:(d(B),B.prewarmParam=n.createBuffer({size:16,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST}),B.prewarmOutBuf=n.createBuffer({size:Math.max(16,T),usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC}),B.prewarmStage=n.createBuffer({size:Math.max(16,T),usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST}),B.prewarmW=k,B.prewarmH=I,{paramBuf:B.prewarmParam,outBuf:B.prewarmOutBuf,stageBuf:B.prewarmStage,bytes:T})},m=B=>{B.inputTex?.destroy(),B.inputTex=null,B.texW=0,B.texH=0,s(B.pyramid),B.pyramid=null,d(B),B.dead=!1},g=(B,k,I)=>{if(B.inputTex&&B.texW===k&&B.texH===I)return B.inputTex;B.inputTex?.destroy();const T=n.createTexture({size:[k,I],format:"rgba8unorm",usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST|GPUTextureUsage.RENDER_ATTACHMENT});return B.inputTex=T,B.texW=k,B.texH=I,T},y=(B,k,I)=>{if(B.pyramid&&B.pyramid.targetW===k&&B.pyramid.targetH===I)return B.pyramid;s(B.pyramid),B.pyramid=null;const T=(N,V)=>n.createBuffer({size:Math.max(16,N),usage:V}),D=T(k*I*4,GPUBufferUsage.STORAGE),v=T(16,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST),O=[];let G=k,R=I;for(let N=0;N<bs&&Math.min(G,R)>=Wr;N++){const V=G*R*4,M=[];for(let en=0;en<=sr;en++)M.push(T(V,GPUBufferUsage.STORAGE));const z=[],H=[];for(let en=0;en<or;en++)H.push(T(16,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST)),en>0&&z.push(T(V,GPUBufferUsage.STORAGE));const W=T(V,GPUBufferUsage.STORAGE),Y=T(16,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST),$=[],X=[],J=[],K=[],rn=[],on=[],tn=[],sn=[];for(let en=1;en<=sr;en++){const Z=T(_o*ws,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),Q=T(16,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC),un=T(48,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST),An=T(16,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC),Un=T(Oo*Kr,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),zn=T(48,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST);$.push(Z),X.push(Q),J.push(un),K.push(An),rn.push(Un),on.push(zn),tn.push(n.createBindGroup({layout:e.detectExtremaNms.layout,entries:[{binding:15,resource:{buffer:un}},{binding:16,resource:{buffer:z[en-1]}},{binding:17,resource:{buffer:z[en]}},{binding:18,resource:{buffer:z[en+1]}},{binding:19,resource:{buffer:Q}},{binding:20,resource:{buffer:Z}}]})),sn.push(n.createBindGroup({layout:e.assignOrientations.layout,entries:[{binding:21,resource:{buffer:zn}},{binding:22,resource:{buffer:M[en]}},{binding:23,resource:{buffer:Z}},{binding:24,resource:{buffer:An}},{binding:25,resource:{buffer:Un}}]}))}const wn=new Array(or).fill(null),Sn=new Array(or).fill(null);let gn=null;if(N===0)n.queue.writeBuffer(H[0],0,new Uint32Array([G,R,o.radius,0])),wn[0]=n.createBindGroup({layout:e.gaussBlurH.layout,entries:[{binding:4,resource:{buffer:H[0]}},{binding:5,resource:{buffer:D}},{binding:6,resource:{buffer:f}},{binding:7,resource:{buffer:W}}]}),Sn[0]=n.createBindGroup({layout:e.gaussBlurV.layout,entries:[{binding:4,resource:{buffer:H[0]}},{binding:5,resource:{buffer:W}},{binding:6,resource:{buffer:f}},{binding:7,resource:{buffer:M[0]}},{binding:12,resource:{buffer:W}},{binding:14,resource:{buffer:z[0]}}]});else{const en=O[N-1];n.queue.writeBuffer(Y,0,new Uint32Array([G,R,en.w,en.h])),gn=n.createBindGroup({layout:e.downsample2x.layout,entries:[{binding:8,resource:{buffer:Y}},{binding:9,resource:{buffer:en.gauss[sr]}},{binding:10,resource:{buffer:M[0]}}]})}for(let en=1;en<or;en++){const Z=en===or-1?2:1,Q=en===5?M[0]:M[en-1],un=en<=sr?M[en]:en===4?M[0]:M[1];n.queue.writeBuffer(H[en],0,new Uint32Array([G,R,l[en-1].radius,Z])),wn[en]=n.createBindGroup({layout:e.gaussBlurH.layout,entries:[{binding:4,resource:{buffer:H[en]}},{binding:5,resource:{buffer:Q}},{binding:6,resource:{buffer:i[en-1]}},{binding:7,resource:{buffer:W}}]}),Sn[en]=n.createBindGroup({layout:e.gaussBlurV.layout,entries:[{binding:4,resource:{buffer:H[en]}},{binding:5,resource:{buffer:W}},{binding:6,resource:{buffer:i[en-1]}},{binding:7,resource:{buffer:un}},{binding:12,resource:{buffer:Q}},{binding:14,resource:{buffer:z[en-1]}}]})}O.push({w:G,h:R,octaveScale:1<<N,gauss:M,dogs:z,blurTmp:W,blurParams:H,downParam:Y,candBufs:$,countBufs:X,extParams:J,oriCountBufs:K,oriOutBufs:rn,oriParams:on,blurHBindGroups:wn,blurVBindGroups:Sn,downBindGroup:gn,extBindGroups:tn,oriBindGroups:sn}),G=Math.floor(G/2),R=Math.floor(R/2)}const j=O.length*sr,U=T(j*16,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),q=T(j*16,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),L={targetW:k,targetH:I,baseLuma:D,rszParam:v,levels:O,countStage:U,oriCountStage:q};return B.pyramid=L,L};let p=!1,b=0,x=!1;const h=()=>{if(p&&b===0&&!x){x=!0,f.destroy();for(const B of i)B.destroy()}},A=Array.from({length:a},()=>({inputTex:null,texW:0,texH:0,pyramid:null,prewarmW:0,prewarmH:0,prewarmParam:null,prewarmOutBuf:null,prewarmStage:null,dead:!1})),S=[],P=async()=>{if(p)return null;const B=A.pop();return B?(b++,B):await new Promise(k=>S.push(k))},_=B=>{if(p){b=Math.max(0,b-1),m(B),h();return}B.dead&&m(B);const k=S.shift();k?k(B):(b=Math.max(0,b-1),A.push(B))},F=(B,k,I,T)=>{const D=B.levels,v=[];k.setPipeline(e.detectExtremaNms.pipeline);for(let O=0;O<D.length;O++){const G=D[O];for(let R=1;R<=sr;R++){const j=R-1,U=G.countBufs[j],q=G.candBufs[j],L=G.extParams[j];n.queue.writeBuffer(U,0,u);const N=new ArrayBuffer(48),V=new Uint32Array(N),M=new Float32Array(N);V[0]=G.w,V[1]=G.h,V[2]=R,V[3]=O,M[4]=I/sr,M[5]=T,V[6]=_o,M[7]=oo,M[8]=Sa,M[9]=G.octaveScale,n.queue.writeBuffer(L,0,N),k.setBindGroup(0,G.extBindGroups[j]),k.dispatchWorkgroups(Math.ceil(G.w/16),Math.ceil(G.h/16)),v.push({oct:O,scaleIdx:R,candBuf:q,countBuf:U})}}return v},C=async(B,k)=>{const I=B.countStage;await I.mapAsync(GPUMapMode.READ,0,k.length*16);const T=new Uint32Array(I.getMappedRange(0,k.length*16));let D=0;const v=k.map((O,G)=>{const R=Math.min(_o,T[G*4]);return D+=R,{...O,count:R}});return I.unmap(),{totalCands:D,perSlot:v}},E=async(B,k,I)=>{const T=n.createCommandEncoder(),D=T.beginComputePass(),v=F(B,D,k,I);D.end();for(let O=0;O<v.length;O++)T.copyBufferToBuffer(v[O].countBuf,0,B.countStage,O*16,4);return n.queue.submit([T.finish()]),C(B,v)};return{async detect(B,k){if(p)return null;const I=await P();if(!I)return null;if(p)return _(I),null;const T=performance.now(),D=B.width,v=B.height,O=n.limits?.maxTextureDimension2D??8192,G=n.limits?.maxStorageBufferBindingSize??128*1024*1024;if(D<Wr||v<Wr||D>O||v>O)return _(I),null;const{targetW:R,targetH:j,detectScale:U,scaleX:q,scaleY:L}=Bs(D,v,k.maxImageSize);if(R<Wr||j<Wr||R*j*4>G)return _(I),null;const N=k.contrastThreshold??.01,V=k.edgeThreshold??10,M=Math.min(1e4,Math.max(1,k.maxKeypoints??1e4)),z=Math.min(2,Math.max(1,k.maxOrientations??2)),H=Math.min(Math.floor(M*.4),Math.max(1500,Math.round(R*j*.0036))),W=[];let Y=null,$=!1,X=0;const J=()=>{typeof n.pushErrorScope=="function"&&(n.pushErrorScope("validation"),n.pushErrorScope("out-of-memory"),X=2)},K=async()=>{if(X===0)return null;X=0;const on=n.popErrorScope(),tn=n.popErrorScope(),[sn,wn]=await Promise.all([on.catch(()=>null),tn.catch(()=>null)]);return sn??wn??null},rn=(on,tn)=>{const sn=n.createBuffer({size:Math.max(16,on),usage:tn});return W.push(sn),sn};try{J();const on=g(I,D,v);n.queue.copyExternalImageToTexture({source:B},{texture:on},[D,v]);const tn=y(I,R,j),sn=tn.levels,wn=tn.baseLuma,Sn=tn.rszParam;n.queue.writeBuffer(Sn,0,new Uint32Array([R,j,D,v]));const gn=n.createCommandEncoder(),en=gn.beginComputePass();en.setPipeline(e.rgbaTexToLuma.pipeline),en.setBindGroup(0,n.createBindGroup({layout:e.rgbaTexToLuma.layout,entries:[{binding:0,resource:{buffer:Sn}},{binding:1,resource:on.createView()},{binding:2,resource:e.sampler},{binding:3,resource:{buffer:wn}}]})),en.dispatchWorkgroups(Math.ceil(R/16),Math.ceil(j/16));const Z=k.prewarmTarget,Q=Z?Math.round(Z.targetWidth):0,un=Z?Math.round(Z.targetHeight):0,An=Q>=2&&un>=2&&Q*un*4<=G;let Un=0,zn=null,ue=null;if(An){const vn=w(I,Q,un);Un=vn.bytes,n.queue.writeBuffer(vn.paramBuf,0,new Uint32Array([Q,un,D,v])),zn=vn.outBuf,ue=vn.stageBuf,en.setPipeline(e.rgbaTexToPrewarmRgba.pipeline),en.setBindGroup(0,n.createBindGroup({layout:e.rgbaTexToPrewarmRgba.layout,entries:[{binding:0,resource:{buffer:vn.paramBuf}},{binding:1,resource:on.createView()},{binding:2,resource:e.sampler},{binding:33,resource:{buffer:zn}}]})),en.dispatchWorkgroups(Math.ceil(Q/16),Math.ceil(un/16))}const xe=(vn,Gn)=>{const oe=Math.ceil(vn.w/16),ke=Math.ceil(vn.h/16);en.setPipeline(e.gaussBlurH.pipeline),en.setBindGroup(0,vn.blurHBindGroups[Gn]),en.dispatchWorkgroups(oe,ke),en.setPipeline(e.gaussBlurV.pipeline),en.setBindGroup(0,vn.blurVBindGroups[Gn]),en.dispatchWorkgroups(oe,ke)};for(let vn=0;vn<sn.length;vn++){const Gn=sn[vn];vn===0?xe(Gn,0):(en.setPipeline(e.downsample2x.pipeline),en.setBindGroup(0,Gn.downBindGroup),en.dispatchWorkgroups(Math.ceil(Gn.w/16),Math.ceil(Gn.h/16)));for(let oe=1;oe<or;oe++)xe(Gn,oe)}const Qn=F(tn,en,N,V);en.end();for(let vn=0;vn<Qn.length;vn++)gn.copyBufferToBuffer(Qn[vn].countBuf,0,tn.countStage,vn*16,4);An&&zn&&ue&&gn.copyBufferToBuffer(zn,0,ue,0,Un),n.queue.submit([gn.finish()]);const ze=K();let Re,Me=null;if(An&&ue){const vn=ue.mapAsync(GPUMapMode.READ,0,Un).then(()=>{const Gn=new Uint8Array(new ArrayBuffer(Un));return Gn.set(new Uint8Array(ue.getMappedRange(0,Un))),ue.unmap(),Gn}).catch(()=>{});[Me,Re]=await Promise.all([C(tn,Qn).catch(()=>null),vn])}else Me=await C(tn,Qn).catch(()=>null);const Fn=await ze;if(Fn||!Me)return I.dead=!0,Fn&&console.warn?.("[gpuSift] pass1 GPU error:",Fn.message),null;if(p)return null;const re=Re?{prewarmRgba:Re,prewarmWidth:Q,prewarmHeight:un}:{};if(k.faintRetry!==!1&&Me.totalCands<H){J();const vn=E(tn,N*.5,V).catch(()=>null),Gn=K(),[oe,ke]=await Promise.all([vn,Gn]);if(ke||!oe)return I.dead=!0,ke&&console.warn?.("[gpuSift] faint-retry GPU error:",ke.message),null;if(Me=oe,p)return null}J();const Yn=[],de=n.createCommandEncoder(),Hn=de.beginComputePass();Hn.setPipeline(e.assignOrientations.pipeline);for(const vn of Me.perSlot){if(vn.count===0)continue;const Gn=sn[vn.oct],oe=vn.scaleIdx-1,ke=Gn.oriCountBufs[oe],At=Gn.oriOutBufs[oe],Lt=Gn.oriParams[oe];n.queue.writeBuffer(ke,0,u);const Ft=new ArrayBuffer(48),Xe=new Uint32Array(Ft),jt=new Float32Array(Ft);Xe[0]=Gn.w,Xe[1]=Gn.h,Xe[2]=vn.count,Xe[3]=Oo,Xe[4]=vn.oct,Xe[5]=vn.scaleIdx,Xe[6]=z,jt[7]=Gn.octaveScale,jt[8]=R,jt[9]=j,n.queue.writeBuffer(Lt,0,Ft),Hn.setBindGroup(0,Gn.oriBindGroups[oe]),Hn.dispatchWorkgroups(vn.count),Yn.push({oct:vn.oct,scaleIdx:vn.scaleIdx,outBuf:At,countBuf:ke})}if(Hn.end(),Yn.length===0){const vn=n.createBuffer({size:16,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC});return await K()?(vn.destroy(),I.dead=!0,null):{width:D,height:v,detectScale:U,count:0,xyScaleRespAngle:new Float32Array(0),rgb:new Uint8Array(0),descriptorsU8:new Uint8Array(0),descU32Buf:vn,...re,ms:performance.now()-T}}const Mn=tn.oriCountStage;for(let vn=0;vn<Yn.length;vn++)de.copyBufferToBuffer(Yn[vn].countBuf,0,Mn,vn*16,4);n.queue.submit([de.finish()]);const Ne=K(),Pe=await Mn.mapAsync(GPUMapMode.READ,0,Yn.length*16).then(()=>!0).catch(()=>!1),Je=await Ne;if(Je||!Pe)return Pe&&Mn.unmap(),I.dead=!0,Je&&console.warn?.("[gpuSift] orientation GPU error:",Je.message),null;const Ot=new Uint32Array(Mn.getMappedRange(0,Yn.length*16)),We=Yn.map((vn,Gn)=>Math.min(Oo,Ot[Gn*4]));if(Mn.unmap(),p)return null;const bn=We.reduce((vn,Gn)=>vn+Gn,0);if(bn===0){const vn=n.createBuffer({size:16,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC});return{width:D,height:v,detectScale:U,count:0,xyScaleRespAngle:new Float32Array(0),rgb:new Uint8Array(0),descriptorsU8:new Uint8Array(0),descU32Buf:vn,...re,ms:performance.now()-T}}J();const It=Math.max(16,bn*Kr),et=rn(It,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),bt=n.createCommandEncoder(),st=new Int32Array(Yn.length);let dt=0;for(let vn=0;vn<Yn.length;vn++){const Gn=We[vn];if(st[vn]=dt,Gn===0)continue;const oe=Gn*Kr;bt.copyBufferToBuffer(Yn[vn].outBuf,0,et,dt,oe),dt+=oe}n.queue.submit([bt.finish()]);const Vt=K(),ct=await et.mapAsync(GPUMapMode.READ,0,bn*Kr).then(()=>!0).catch(()=>!1);if(await Vt||!ct)return ct&&et.unmap(),I.dead=!0,null;const Ae=new Float32Array(bn*8);if(Ae.set(new Float32Array(et.getMappedRange(0,bn*Kr))),et.unmap(),p)return null;const Ke=new Int32Array(bn);let Gt=0;for(let vn=0;vn<Yn.length;vn++){const Gn=We[vn];Gn!==0&&(Ke.fill(vn,Gt,Gt+Gn),Gt+=Gn)}const pt=new Int32Array(bn);for(let vn=0;vn<bn;vn++)pt[vn]=vn;pt.sort((vn,Gn)=>{const oe=vn*8,ke=Gn*8,At=Ae[ke+3]-Ae[oe+3];if(At!==0)return At;const Lt=Ae[oe+4]-Ae[ke+4];if(Lt!==0)return Lt;const Ft=Ae[oe+5]-Ae[ke+5];if(Ft!==0)return Ft;const Xe=Ae[oe+6]-Ae[ke+6];return Xe!==0?Xe:Ae[oe+7]-Ae[ke+7]});const Ue=Math.min(bn,M),De=new Map;for(let vn=0;vn<Ue;vn++){const Gn=pt[vn],oe=Ke[Gn];let ke=De.get(oe);ke||(ke=[],De.set(oe,ke)),ke.push(Gn)}J();const mt=Math.max(16,Ue*Rr);Y=n.createBuffer({size:mt,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST});const Be=new Float32Array(Ue*xa),ht=new Float32Array(Ue*2),Nt=Math.sqrt(q*L),fn=n.createCommandEncoder(),qn=fn.beginComputePass();qn.setPipeline(e.extractRootSiftU8.pipeline);let Oe=0;for(const[vn,Gn]of De){const oe=Yn[vn],ke=sn[oe.oct],At=Gn.length,Lt=new Float32Array(At*8);for(let jt=0;jt<At;jt++){const ln=Gn[jt]*8;Lt.set(Ae.subarray(ln,ln+8),jt*8);const pn=Oe+jt,_n=pn*xa,On=Ba(Ae[ln+4],q),xn=Ba(Ae[ln+5],L);Be[_n]=On,Be[_n+1]=xn,Be[_n+2]=Ae[ln+6]/Nt,Be[_n+3]=Ae[ln+3],Be[_n+4]=Ae[ln+7],ht[pn*2]=On,ht[pn*2+1]=xn}const Ft=rn(Lt.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST);n.queue.writeBuffer(Ft,0,Lt);const Xe=rn(32,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST);n.queue.writeBuffer(Xe,0,new Uint32Array([ke.w,ke.h,At,oe.oct,oe.scaleIdx,Oe,0,0])),qn.setBindGroup(0,n.createBindGroup({layout:e.extractRootSiftU8.layout,entries:[{binding:26,resource:{buffer:Xe}},{binding:27,resource:{buffer:ke.gauss[oe.scaleIdx]}},{binding:28,resource:{buffer:Ft}},{binding:29,resource:{buffer:Y}}]})),qn.dispatchWorkgroups(At),Oe+=At}const Ct=rn(16,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST);n.queue.writeBuffer(Ct,0,new Uint32Array([Ue,D,v,0]));const se=rn(ht.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST);n.queue.writeBuffer(se,0,ht);const pe=Ue*4,at=rn(pe,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),ut=rn(pe,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST);qn.setPipeline(e.sampleKeypointRgb.pipeline),qn.setBindGroup(0,n.createBindGroup({layout:e.sampleKeypointRgb.layout,entries:[{binding:30,resource:{buffer:Ct}},{binding:1,resource:on.createView()},{binding:2,resource:e.sampler},{binding:31,resource:{buffer:se}},{binding:32,resource:{buffer:at}}]})),qn.dispatchWorkgroups(Math.ceil(Ue/64)),qn.end(),fn.copyBufferToBuffer(at,0,ut,0,pe);const wt=rn(Ue*Rr,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST);fn.copyBufferToBuffer(Y,0,wt,0,Ue*Rr),n.queue.submit([fn.finish()]);const Rt=K(),[tt,xt]=await Promise.all([wt.mapAsync(GPUMapMode.READ,0,Ue*Rr).then(()=>!0).catch(()=>!1),ut.mapAsync(GPUMapMode.READ,0,pe).then(()=>!0).catch(()=>!1)]),Pt=await Rt;if(Pt||!tt||!xt)return tt&&wt.unmap(),xt&&ut.unmap(),I.dead=!0,Pt&&console.warn?.("[gpuSift] descriptor GPU error:",Pt.message),null;const Zt=new Uint8Array(Ue*Rr);Zt.set(new Uint8Array(wt.getMappedRange(0,Ue*Rr))),wt.unmap();const dr=new Uint32Array(ut.getMappedRange(0,pe)),Jt=new Uint8Array(Ue*3);for(let vn=0;vn<Ue;vn++){const Gn=dr[vn];Jt[vn*3]=Gn&255,Jt[vn*3+1]=Gn>>>8&255,Jt[vn*3+2]=Gn>>>16&255}return ut.unmap(),$=!0,{width:D,height:v,detectScale:U,count:Ue,xyScaleRespAngle:Be,rgb:Jt,descriptorsU8:Zt,descU32Buf:Y,...re,ms:performance.now()-T}}catch(on){return I.dead=!0,console.warn?.("[gpuSift] detection failed:",on),null}finally{X>0&&await K(),$||Y?.destroy();for(const on of W)on.destroy();_(I)}},dispose(){if(!p){for(p=!0;S.length>0;)S.shift()(null);for(;A.length>0;)m(A.pop());h()}}}}var Ss=`// WebGPU VLAD encoding (packed u8 RootSIFT descriptors) and top-K cosine similarity.
//
// Each entry point uses its own read vs. read_write storage bindings so no pipeline
// ever declares a read_write binding that it does not write.

struct VladParams {
  batchCount: u32,
  dim4: u32,
  words: u32,
  pad0: u32,
};

struct TopKParams {
  n: u32,
  dim4: u32,
  k: u32,
  pad0: u32,
};

// Fixed-point scale for residual accumulation into atomic<i32>.
// For u8 residuals in [-255, 255] across <= 4000 sampled rows:
// 255 * 64 * 4000 = 65,280,000 << 2,147,483,647 (i32 max).
// The scale cancels out completely in per-word L2 intra-normalization.
const VLAD_ACCUM_SCALE: f32 = 64.0;
const VLAD_ACCUM_INV_SCALE: f32 = 1.0 / 64.0;
const VLAD_RESIDUAL_CLAMP: f32 = 131072.0;

// ── Entry point 1: assignAndAccumVlad ────────────────────────────────────────
// Dispatch: (ceil(maxUseRows / 64), batchCount, 1)
@group(0) @binding(0) var<uniform> params: VladParams;
@group(0) @binding(1) var<storage, read> imgMeta: array<vec4<u32>>;
@group(0) @binding(2) var<storage, read> descPacked: array<u32>;
@group(0) @binding(3) var<storage, read> cbScaled: array<vec4<f32>>;
@group(0) @binding(4) var<storage, read> wordNorms: array<f32>;
@group(0) @binding(5) var<storage, read_write> vladAccum: array<atomic<i32>>;

// Fixed-point scale for centroid sum accumulation into atomic<i32>.
// Each scaled component is clamped to [-65536, 65536] so <= 25,000 samples
// (and RootSIFT values in [0, 1] up to 65,536 samples) cannot overflow i32.
const KM_SCALE: f32 = 1024.0;
const KM_INV_SCALE: f32 = 1.0 / 1024.0;
const KM_CLAMP: f32 = 65536.0;

fn unpackU8Vec4(packed: u32) -> vec4<f32> {
  return vec4<f32>(
    f32(packed & 0xffu),
    f32((packed >> 8u) & 0xffu),
    f32((packed >> 16u) & 0xffu),
    f32((packed >> 24u) & 0xffu),
  );
}

@compute @workgroup_size(64)
fn assignAndAccumVlad(
  @builtin(global_invocation_id) gid: vec3<u32>,
) {
  let imgIdx = gid.y;
  let s = gid.x;
  if (imgIdx >= params.batchCount) {
    return;
  }

  let imgInfo = imgMeta[imgIdx];
  let totalRows = imgInfo.y;
  let useRows = imgInfo.z;
  if (s >= useRows || totalRows == 0u || params.words == 0u || params.dim4 == 0u) {
    return;
  }

  // Exact overflow-free stride mapping matching Math.floor(s * (totalRows / useRows)).
  let q = totalRows / useRows;
  let r = totalRows % useRows;
  let row = select(min(totalRows - 1u, s * q + (s * r) / useRows), s, useRows == totalRows);
  let od4 = imgInfo.x + row * params.dim4;

  var best: u32 = 0u;
  var bestD: f32 = 0.0;
  let dim = params.dim4 * 4u;
  let clampLo = vec4<f32>(-VLAD_RESIDUAL_CLAMP);
  let clampHi = vec4<f32>(VLAD_RESIDUAL_CLAMP);

  if (params.dim4 == 32u) {
    // Named registers (zero dynamic var<function> array indexing — Naga/Metal safe).
    let p0 = descPacked[od4 + 0u];   let p1 = descPacked[od4 + 1u];
    let p2 = descPacked[od4 + 2u];   let p3 = descPacked[od4 + 3u];
    let p4 = descPacked[od4 + 4u];   let p5 = descPacked[od4 + 5u];
    let p6 = descPacked[od4 + 6u];   let p7 = descPacked[od4 + 7u];
    let p8 = descPacked[od4 + 8u];   let p9 = descPacked[od4 + 9u];
    let p10 = descPacked[od4 + 10u]; let p11 = descPacked[od4 + 11u];
    let p12 = descPacked[od4 + 12u]; let p13 = descPacked[od4 + 13u];
    let p14 = descPacked[od4 + 14u]; let p15 = descPacked[od4 + 15u];
    let p16 = descPacked[od4 + 16u]; let p17 = descPacked[od4 + 17u];
    let p18 = descPacked[od4 + 18u]; let p19 = descPacked[od4 + 19u];
    let p20 = descPacked[od4 + 20u]; let p21 = descPacked[od4 + 21u];
    let p22 = descPacked[od4 + 22u]; let p23 = descPacked[od4 + 23u];
    let p24 = descPacked[od4 + 24u]; let p25 = descPacked[od4 + 25u];
    let p26 = descPacked[od4 + 26u]; let p27 = descPacked[od4 + 27u];
    let p28 = descPacked[od4 + 28u]; let p29 = descPacked[od4 + 29u];
    let p30 = descPacked[od4 + 30u]; let p31 = descPacked[od4 + 31u];

    for (var w: u32 = 0u; w < params.words; w = w + 1u) {
      let oc4 = w * 32u;
      var dotSum: f32 = 0.0;
      dotSum += dot(unpackU8Vec4(p0), cbScaled[oc4 + 0u]);
      dotSum += dot(unpackU8Vec4(p1), cbScaled[oc4 + 1u]);
      dotSum += dot(unpackU8Vec4(p2), cbScaled[oc4 + 2u]);
      dotSum += dot(unpackU8Vec4(p3), cbScaled[oc4 + 3u]);
      dotSum += dot(unpackU8Vec4(p4), cbScaled[oc4 + 4u]);
      dotSum += dot(unpackU8Vec4(p5), cbScaled[oc4 + 5u]);
      dotSum += dot(unpackU8Vec4(p6), cbScaled[oc4 + 6u]);
      dotSum += dot(unpackU8Vec4(p7), cbScaled[oc4 + 7u]);
      dotSum += dot(unpackU8Vec4(p8), cbScaled[oc4 + 8u]);
      dotSum += dot(unpackU8Vec4(p9), cbScaled[oc4 + 9u]);
      dotSum += dot(unpackU8Vec4(p10), cbScaled[oc4 + 10u]);
      dotSum += dot(unpackU8Vec4(p11), cbScaled[oc4 + 11u]);
      dotSum += dot(unpackU8Vec4(p12), cbScaled[oc4 + 12u]);
      dotSum += dot(unpackU8Vec4(p13), cbScaled[oc4 + 13u]);
      dotSum += dot(unpackU8Vec4(p14), cbScaled[oc4 + 14u]);
      dotSum += dot(unpackU8Vec4(p15), cbScaled[oc4 + 15u]);
      dotSum += dot(unpackU8Vec4(p16), cbScaled[oc4 + 16u]);
      dotSum += dot(unpackU8Vec4(p17), cbScaled[oc4 + 17u]);
      dotSum += dot(unpackU8Vec4(p18), cbScaled[oc4 + 18u]);
      dotSum += dot(unpackU8Vec4(p19), cbScaled[oc4 + 19u]);
      dotSum += dot(unpackU8Vec4(p20), cbScaled[oc4 + 20u]);
      dotSum += dot(unpackU8Vec4(p21), cbScaled[oc4 + 21u]);
      dotSum += dot(unpackU8Vec4(p22), cbScaled[oc4 + 22u]);
      dotSum += dot(unpackU8Vec4(p23), cbScaled[oc4 + 23u]);
      dotSum += dot(unpackU8Vec4(p24), cbScaled[oc4 + 24u]);
      dotSum += dot(unpackU8Vec4(p25), cbScaled[oc4 + 25u]);
      dotSum += dot(unpackU8Vec4(p26), cbScaled[oc4 + 26u]);
      dotSum += dot(unpackU8Vec4(p27), cbScaled[oc4 + 27u]);
      dotSum += dot(unpackU8Vec4(p28), cbScaled[oc4 + 28u]);
      dotSum += dot(unpackU8Vec4(p29), cbScaled[oc4 + 29u]);
      dotSum += dot(unpackU8Vec4(p30), cbScaled[oc4 + 30u]);
      dotSum += dot(unpackU8Vec4(p31), cbScaled[oc4 + 31u]);
      let dist = wordNorms[w] - 2.0 * dotSum;
      if (w == 0u || dist < bestD) {
        bestD = dist;
        best = w;
      }
    }
    let wordAccumBase = imgIdx * params.words * dim + best * dim;
    let bestCbBase = best * 32u;
    for (var d4: u32 = 0u; d4 < 32u; d4 = d4 + 1u) {
      let x = unpackU8Vec4(descPacked[od4 + d4]);
      let diff = (x - cbScaled[bestCbBase + d4]) * VLAD_ACCUM_SCALE;
      let scaled = clamp(round(diff), clampLo, clampHi);
      let outBase = wordAccumBase + d4 * 4u;
      atomicAdd(&vladAccum[outBase + 0u], i32(scaled.x));
      atomicAdd(&vladAccum[outBase + 1u], i32(scaled.y));
      atomicAdd(&vladAccum[outBase + 2u], i32(scaled.z));
      atomicAdd(&vladAccum[outBase + 3u], i32(scaled.w));
    }
    return;
  }

  for (var w: u32 = 0u; w < params.words; w = w + 1u) {
    let oc4 = w * params.dim4;
    var dotSum: f32 = 0.0;
    for (var d4: u32 = 0u; d4 < params.dim4; d4 = d4 + 1u) {
      let x = unpackU8Vec4(descPacked[od4 + d4]);
      dotSum = dotSum + dot(x, cbScaled[oc4 + d4]);
    }
    let dist = wordNorms[w] - 2.0 * dotSum;
    if (w == 0u || dist < bestD) {
      bestD = dist;
      best = w;
    }
  }

  let wordAccumBase = imgIdx * params.words * dim + best * dim;
  let bestCbBase = best * params.dim4;
  for (var d4: u32 = 0u; d4 < params.dim4; d4 = d4 + 1u) {
    let x = unpackU8Vec4(descPacked[od4 + d4]);
    let diff = (x - cbScaled[bestCbBase + d4]) * VLAD_ACCUM_SCALE;
    let scaled = clamp(round(diff), clampLo, clampHi);
    let outBase = wordAccumBase + d4 * 4u;
    atomicAdd(&vladAccum[outBase + 0u], i32(scaled.x));
    atomicAdd(&vladAccum[outBase + 1u], i32(scaled.y));
    atomicAdd(&vladAccum[outBase + 2u], i32(scaled.z));
    atomicAdd(&vladAccum[outBase + 3u], i32(scaled.w));
  }
}

// ── Entry point 2: normalizeVlad ─────────────────────────────────────────────
// Dispatch: (batchCount, 1, 1) — one workgroup per image.
@group(0) @binding(6) var<storage, read> vladAccumIn: array<i32>;
@group(0) @binding(7) var<storage, read_write> vladOut: array<f32>;

var<workgroup> wgSum: array<f32, 64>;

@compute @workgroup_size(64)
fn normalizeVlad(
  @builtin(workgroup_id) wgId: vec3<u32>,
  @builtin(local_invocation_id) lid: vec3<u32>,
) {
  let imgIdx = wgId.x;
  let tid = lid.x;
  let valid = imgIdx < params.batchCount;
  let dim = params.dim4 * 4u;
  let outLen = params.words * dim;
  let imgBase = imgIdx * outLen;

  // Each invocation owns whole word(s) w = tid, tid + 64, ... so per-word L2
  // intra-normalization and signed-sqrt power normalization need zero barriers
  // inside the word loop (keeping all barriers at top-level uniform flow).
  var localTotal: f32 = 0.0;
  if (valid) {
    for (var w: u32 = tid; w < params.words; w = w + 64u) {
      let ow = imgBase + w * dim;
      var wordSq: f32 = 0.0;
      for (var d: u32 = 0u; d < dim; d = d + 1u) {
        let v = f32(vladAccumIn[ow + d]) * VLAD_ACCUM_INV_SCALE;
        wordSq = wordSq + v * v;
      }
      let invWord = select(0.0, 1.0 / sqrt(max(1e-30, wordSq)), wordSq > 0.0);
      for (var d: u32 = 0u; d < dim; d = d + 1u) {
        let v = f32(vladAccumIn[ow + d]) * VLAD_ACCUM_INV_SCALE * invWord;
        let r = sign(v) * sqrt(abs(v));
        vladOut[ow + d] = r;
        localTotal = localTotal + r * r;
      }
    }
  }

  // Unrolled 64-thread reduction for global L2 normalization (7 barriers total).
  wgSum[tid] = localTotal;
  workgroupBarrier();
  if (tid < 32u) { wgSum[tid] = wgSum[tid] + wgSum[tid + 32u]; }
  workgroupBarrier();
  if (tid < 16u) { wgSum[tid] = wgSum[tid] + wgSum[tid + 16u]; }
  workgroupBarrier();
  if (tid < 8u) { wgSum[tid] = wgSum[tid] + wgSum[tid + 8u]; }
  workgroupBarrier();
  if (tid < 4u) { wgSum[tid] = wgSum[tid] + wgSum[tid + 4u]; }
  workgroupBarrier();
  if (tid < 2u) { wgSum[tid] = wgSum[tid] + wgSum[tid + 2u]; }
  workgroupBarrier();
  if (tid < 1u) { wgSum[tid] = wgSum[tid] + wgSum[tid + 1u]; }
  workgroupBarrier();

  let totalSq = max(0.0, wgSum[0u]);
  let invTotal = select(0.0, 1.0 / sqrt(max(1e-30, totalSq)), totalSq > 0.0);
  if (valid) {
    // Re-walk the same thread-owned word(s) so vladOut has zero cross-thread RAW hazard.
    for (var w: u32 = tid; w < params.words; w = w + 64u) {
      let ow = imgBase + w * dim;
      for (var d: u32 = 0u; d < dim; d = d + 1u) {
        vladOut[ow + d] = vladOut[ow + d] * invTotal;
      }
    }
  }
}

// ── Entry point 3: topKCosine (zero dynamic var<function> arrays) ────────────
// Dispatch: (n, 1, 1) — one workgroup per query image, handles arbitrary k cleanly.
@group(0) @binding(8) var<uniform> tkParams: TopKParams;
@group(0) @binding(9) var<storage, read> vectors: array<vec4<f32>>;
@group(0) @binding(10) var<storage, read_write> topKIndex: array<i32>;
@group(0) @binding(11) var<storage, read_write> topKScore: array<f32>;

var<workgroup> wgTkScore: array<f32, 64>;
var<workgroup> wgTkIdx: array<i32, 64>;

@compute @workgroup_size(64)
fn topKCosine(
  @builtin(workgroup_id) wgId: vec3<u32>,
  @builtin(local_invocation_id) lid: vec3<u32>,
) {
  let i = wgId.x;
  let tid = lid.x;
  let n = tkParams.n;
  let dim4 = tkParams.dim4;
  let k = tkParams.k;
  if (i >= n) {
    return;
  }
  let baseI = i * dim4;
  let outBase = i * k;
  let qNaN = bitcast<f32>(0x7fc00000u | (i & 0u));
  let negInf = -3.402823466e+38;

  var prevS: f32 = 3.402823466e+38;
  var prevI: i32 = -1;

  for (var q: u32 = 0u; q < k; q = q + 1u) {
    var localBestS: f32 = negInf;
    var localBestI: i32 = -1;

    for (var j: u32 = tid; j < n; j = j + 64u) {
      if (j == i) { continue; }
      let baseJ = j * dim4;
      var dotSum: f32 = 0.0;
      for (var d: u32 = 0u; d < dim4; d = d + 1u) {
        dotSum = dotSum + dot(vectors[baseI + d], vectors[baseJ + d]);
      }
      // Guard NaN so invalid entries never poison ranking.
      let s = select(0.0, dotSum, dotSum == dotSum);
      let eligible = (q == 0u) || (s < prevS) || (s == prevS && i32(j) > prevI);
      if (eligible && (s > localBestS || (s == localBestS && (localBestI < 0 || i32(j) < localBestI)))) {
        localBestS = s;
        localBestI = i32(j);
      }
    }

    wgTkScore[tid] = localBestS;
    wgTkIdx[tid] = localBestI;
    workgroupBarrier();

    for (var stride: u32 = 32u; stride > 0u; stride = stride >> 1u) {
      if (tid < stride) {
        let oS = wgTkScore[tid + stride];
        let oI = wgTkIdx[tid + stride];
        let mS = wgTkScore[tid];
        let mI = wgTkIdx[tid];
        let takeOther = oI >= 0 && (mI < 0 || oS > mS || (oS == mS && oI < mI));
        if (takeOther) {
          wgTkScore[tid] = oS;
          wgTkIdx[tid] = oI;
        }
      }
      workgroupBarrier();
    }

    let winI = wgTkIdx[0u];
    let winS = wgTkScore[0u];
    if (tid == 0u) {
      if (winI >= 0) {
        topKIndex[outBase + q] = winI;
        topKScore[outBase + q] = winS;
      } else {
        topKIndex[outBase + q] = -1;
        topKScore[outBase + q] = qNaN;
      }
    }
    prevS = winS;
    prevI = winI;
    workgroupBarrier();
  }
}

// ── Entry point 3b: computeSimSymmetric (tiled SGEMM S = V * V^T) ────────────
// Dispatch: (ceil(n / 16), ceil(n / 16), 1) — upper triangle + mirror.
struct SimParams {
  n: u32,
  dim4: u32,
  pad0: u32,
  pad1: u32,
};

@group(0) @binding(18) var<uniform> simParams: SimParams;
@group(0) @binding(19) var<storage, read_write> simOut: array<f32>;

var<workgroup> wgSimA: array<vec4<f32>, 128>; // 16 rows x 8 vec4<f32> = 2 KiB
var<workgroup> wgSimB: array<vec4<f32>, 128>; // 16 cols x 8 vec4<f32> = 2 KiB

@compute @workgroup_size(16, 16)
fn computeSimSymmetric(
  @builtin(workgroup_id) wgId: vec3<u32>,
  @builtin(local_invocation_id) lid: vec3<u32>,
) {
  // Skip lower triangle completely (2x compute reduction).
  if (wgId.y > wgId.x) {
    return;
  }
  let n = simParams.n;
  let dim4 = simParams.dim4;
  let lx = lid.x;
  let ly = lid.y;
  let t = ly * 16u + lx;
  let row = wgId.y * 16u + ly;
  let col = wgId.x * 16u + lx;

  var acc: f32 = 0.0;
  for (var k0: u32 = 0u; k0 < dim4; k0 = k0 + 8u) {
    if (t < 128u) {
      let r = t / 8u;
      let kk = t & 7u;
      let gr = wgId.y * 16u + r;
      let kIdx = k0 + kk;
      wgSimA[t] = select(vec4<f32>(0.0), vectors[gr * dim4 + kIdx], gr < n && kIdx < dim4);
    } else {
      let u = t - 128u;
      let c = u / 8u;
      let kk = u & 7u;
      let gc = wgId.x * 16u + c;
      let kIdx = k0 + kk;
      wgSimB[u] = select(vec4<f32>(0.0), vectors[gc * dim4 + kIdx], gc < n && kIdx < dim4);
    }
    workgroupBarrier();

    let aBase = ly * 8u;
    let bBase = lx * 8u;
    for (var kk: u32 = 0u; kk < 8u; kk = kk + 1u) {
      acc = acc + dot(wgSimA[aBase + kk], wgSimB[bBase + kk]);
    }
    workgroupBarrier();
  }

  if (row < n && col < n && row <= col) {
    let clean = select(0.0, acc, acc == acc);
    simOut[row * n + col] = clean;
    if (row != col) {
      simOut[col * n + row] = clean;
    }
  }
}

// ── Entry point 4: kmeansAssignAccum ─────────────────────────────────────────
// Dispatch: (ceil(nSamples / 64), 1, 1) — one thread per sample descriptor.
struct KmeansParams {
  nSamples: u32,
  dim4: u32,
  words: u32,
  pad0: u32,
};

@group(0) @binding(12) var<uniform> kmParams: KmeansParams;
@group(0) @binding(13) var<storage, read> kmSamples: array<vec4<f32>>;
@group(0) @binding(14) var<storage, read> kmCentroids: array<vec4<f32>>;
@group(0) @binding(15) var<storage, read> kmCentroidNorms: array<f32>;
@group(0) @binding(16) var<storage, read_write> kmSums: array<atomic<i32>>;
@group(0) @binding(17) var<storage, read_write> kmCounts: array<atomic<u32>>;

@compute @workgroup_size(64)
fn kmeansAssignAccum(
  @builtin(global_invocation_id) gid: vec3<u32>,
) {
  let s = gid.x;
  if (s >= kmParams.nSamples || kmParams.words == 0u || kmParams.dim4 == 0u) {
    return;
  }

  let dim4 = kmParams.dim4;
  let sampleBase = s * dim4;
  var best: u32 = 0u;
  var bestD: f32 = 0.0;
  for (var w: u32 = 0u; w < kmParams.words; w = w + 1u) {
    let centBase = w * dim4;
    var dotSum: f32 = 0.0;
    for (var d4: u32 = 0u; d4 < dim4; d4 = d4 + 1u) {
      dotSum = dotSum + dot(kmSamples[sampleBase + d4], kmCentroids[centBase + d4]);
    }
    let dist = kmCentroidNorms[w] - 2.0 * dotSum;
    if (w == 0u || dist < bestD) {
      bestD = dist;
      best = w;
    }
  }

  let dim = dim4 * 4u;
  let sumBase = best * dim;
  let clampLo = vec4<f32>(-KM_CLAMP);
  let clampHi = vec4<f32>(KM_CLAMP);
  for (var d4: u32 = 0u; d4 < dim4; d4 = d4 + 1u) {
    let scaled = clamp(round(kmSamples[sampleBase + d4] * KM_SCALE), clampLo, clampHi);
    let outBase = sumBase + d4 * 4u;
    atomicAdd(&kmSums[outBase + 0u], i32(scaled.x));
    atomicAdd(&kmSums[outBase + 1u], i32(scaled.y));
    atomicAdd(&kmSums[outBase + 2u], i32(scaled.z));
    atomicAdd(&kmSums[outBase + 3u], i32(scaled.w));
  }
  atomicAdd(&kmCounts[best], 1u);
}

// ── Entry point 5: kmeansUpdateCentroids ─────────────────────────────────────
// Dispatch: (words, 1, 1) — one workgroup updates centroid w and its squared norm
// on GPU so all Lloyd iterations execute in a single command submit + readback.
@group(0) @binding(20) var<storage, read> kmSumsIn: array<i32>;
@group(0) @binding(21) var<storage, read> kmCountsIn: array<u32>;
@group(0) @binding(22) var<storage, read_write> kmCentroidsOut: array<f32>;
@group(0) @binding(23) var<storage, read_write> kmCentroidNormsOut: array<f32>;

@compute @workgroup_size(64)
fn kmeansUpdateCentroids(
  @builtin(workgroup_id) wgId: vec3<u32>,
  @builtin(local_invocation_id) lid: vec3<u32>,
) {
  let w = wgId.x;
  let tid = lid.x;
  let valid = w < kmParams.words;
  let dim = kmParams.dim4 * 4u;
  let base = w * dim;
  var cnt: u32 = 0u;
  if (valid) {
    cnt = kmCountsIn[w];
  }
  let hasMembers = valid && cnt > 0u;
  let invCnt = select(0.0, KM_INV_SCALE / f32(max(1u, cnt)), hasMembers);

  var localNormSq: f32 = 0.0;
  if (hasMembers) {
    for (var d: u32 = tid; d < dim; d = d + 64u) {
      let val = f32(kmSumsIn[base + d]) * invCnt;
      kmCentroidsOut[base + d] = val;
      localNormSq = localNormSq + val * val;
    }
  }

  wgSum[tid] = localNormSq;
  workgroupBarrier();
  if (tid < 32u) { wgSum[tid] = wgSum[tid] + wgSum[tid + 32u]; }
  workgroupBarrier();
  if (tid < 16u) { wgSum[tid] = wgSum[tid] + wgSum[tid + 16u]; }
  workgroupBarrier();
  if (tid < 8u) { wgSum[tid] = wgSum[tid] + wgSum[tid + 8u]; }
  workgroupBarrier();
  if (tid < 4u) { wgSum[tid] = wgSum[tid] + wgSum[tid + 4u]; }
  workgroupBarrier();
  if (tid < 2u) { wgSum[tid] = wgSum[tid] + wgSum[tid + 2u]; }
  workgroupBarrier();
  if (tid < 1u) { wgSum[tid] = wgSum[tid] + wgSum[tid + 1u]; }
  workgroupBarrier();

  if (tid == 0u && hasMembers) {
    kmCentroidNormsOut[w] = wgSum[0u];
  }
}
`;const Yo=4e3,Ps=8;function As(n=1){let e=n>>>0;return()=>{e=e+1831565813>>>0;let t=e;return t=Math.imul(t^t>>>15,t|1),t^=t+Math.imul(t^t>>>7,t|61),((t^t>>>14)>>>0)/4294967296}}function ks(n,e,t,r=1){const o=e>0?Math.floor(n.length/e):0,l=Math.max(1,Math.min(t,o)),c=new Float32Array(l*e);if(o===0)return{codebook:c,words:0,sampleCount:0};const f=As(r),i=new Float64Array(o),u=new Float64Array(o),a=e&-4;for(let m=0;m<o;m++){const g=m*e;let y=0,p=0,b=0,x=0,h=0;for(;h<a;h+=4){const S=n[g+h],P=n[g+h+1],_=n[g+h+2],F=n[g+h+3];y+=S*S,p+=P*P,b+=_*_,x+=F*F}let A=y+p+(b+x);for(;h<e;h++){const S=n[g+h];A+=S*S}u[m]=A}const s=Math.min(o-1,Math.floor(f()*o)),d=s*e;for(let m=0;m<e;m++)c[m]=n[d+m];const w=u[s];for(let m=0;m<o;m++){const g=m*e;let y=0,p=0,b=0,x=0,h=0;for(;h<a;h+=4)y+=n[g+h]*c[h],p+=n[g+h+1]*c[h+1],b+=n[g+h+2]*c[h+2],x+=n[g+h+3]*c[h+3];let A=y+p+(b+x);for(;h<e;h++)A+=n[g+h]*c[h];const S=u[m]+w-2*A;i[m]=S>0?S:0}for(let m=1;m<l;m++){let g=0;for(let h=0;h<o;h++)g+=i[h];let y=o-1;if(g>0){let h=f()*g;for(let A=0;A<o;A++)if(h-=i[A],h<=0){y=A;break}}else y=Math.min(o-1,Math.floor(f()*o));const p=y*e,b=m*e;for(let h=0;h<e;h++)c[b+h]=n[p+h];const x=u[y];for(let h=0;h<o;h++){const A=h*e;let S=0,P=0,_=0,F=0,C=0;for(;C<a;C+=4)S+=n[A+C]*c[b+C],P+=n[A+C+1]*c[b+C+1],_+=n[A+C+2]*c[b+C+2],F+=n[A+C+3]*c[b+C+3];let E=S+P+(_+F);for(;C<e;C++)E+=n[A+C]*c[b+C];const B=u[h]+x-2*E,k=B>0?B:0;k<i[h]&&(i[h]=k)}}return{codebook:c,words:l,sampleCount:o}}function yo(n,e,t,r=-1){const o=t*e,l=new Float32Array(o);for(let f=0;f<o;f++)l[f]=n[f]*Xa;const c=new Float64Array(t);for(let f=0;f<t;f++){const i=f*e;let u=0;for(let a=0;a<e;a++){const s=l[i+a];u+=s*s}c[f]=u}return{id:r,codebook:n,dim:e,words:t,cbScaled:l,norms:c}}function ka(n,e,t,r,o){const l=e>0?Math.floor(n.length/e):0,c=r*e;if(l===0||r===0||e<=0)return new Float32Array(c);const f=o&&o.dim===e&&o.words===r?o:yo(t,e,r),{cbScaled:i,norms:u}=f,a=new Float64Array(c),s=Math.min(l,Yo),d=l/s,w=e&-4;for(let y=0;y<s;y++){const b=(s===l?y:Math.min(l-1,Math.floor(y*d)))*e;let x=0,h=1/0;for(let S=0;S<r;S++){const P=S*e;let _=0,F=0,C=0,E=0,B=0;for(;B<w;B+=4)_+=n[b+B]*i[P+B],F+=n[b+B+1]*i[P+B+1],C+=n[b+B+2]*i[P+B+2],E+=n[b+B+3]*i[P+B+3];let k=_+F+(C+E);for(;B<e;B++)k+=n[b+B]*i[P+B];const I=u[S]-2*k;I<h&&(h=I,x=S)}const A=x*e;for(let S=0;S<e;S++)a[A+S]+=n[b+S]-i[A+S]}const m=new Float32Array(c);let g=0;for(let y=0;y<r;y++){const p=y*e;let b=0;for(let h=0;h<e;h++)b+=a[p+h]*a[p+h];if(!(b>0))continue;const x=1/Math.sqrt(b);for(let h=0;h<e;h++){const A=a[p+h]*x,S=Math.sign(A)*Math.sqrt(Math.abs(A));m[p+h]=S,g+=S*S}}if(g>0){const y=1/Math.sqrt(g);for(let p=0;p<c;p++)m[p]*=y}return m}function Is(n,e,t,r){const o=Math.max(0,Math.floor(r)),l=t>0?Math.min(Math.max(0,Math.floor(e)),Math.floor(n.length/t)):0;if(l===0||o===0)return{index:new Int32Array(0),score:new Float32Array(0),k:o};const c=l*o,f=new Int32Array(c).fill(-1),i=new Float32Array(c).fill(NaN);if(l===1)return{index:f,score:i,k:o};const u=new Int32Array(c),a=new Float64Array(c),s=new Int32Array(l),d=(m,g,y)=>{const p=s[m],b=m*o;if(p===o&&!(y>a[b+o-1]))return;let x=p<o?p:o-1;for(p<o&&(s[m]=p+1);x>0&&a[b+x-1]<y;)a[b+x]=a[b+x-1],u[b+x]=u[b+x-1],x--;a[b+x]=y,u[b+x]=g},w=t&-4;for(let m=0;m<l;m++){const g=m*t;for(let y=m+1;y<l;y++){const p=y*t;let b=0,x=0,h=0,A=0,S=0;for(;S<w;S+=4)b+=n[g+S]*n[p+S],x+=n[g+S+1]*n[p+S+1],h+=n[g+S+2]*n[p+S+2],A+=n[g+S+3]*n[p+S+3];let P=b+x+(h+A);for(;S<t;S++)P+=n[g+S]*n[p+S];d(m,y,P),d(y,m,P)}}for(let m=0;m<l;m++){const g=m*o,y=s[m];for(let p=0;p<y;p++)f[g+p]=u[g+p],i[g+p]=a[g+p]}return{index:f,score:i,k:o}}const Cs=64,Ms=65536,Le=16,To=64*1024*1024,Ro=64,Es=1024;function _s(n,e){const t=new Uint32Array(n.buffer,n.byteOffset,e);let r=2166136261;for(let o=0;o<e;o++)r^=t[o],r=Math.imul(r,16777619)>>>0;return{fp:r,view:t}}function Os(n,e){if(n.length!==e.length)return!1;for(let t=0;t<n.length;t++)if(n[t]!==e[t])return!1;return!0}function Ts(n,e,t){const r=e*t,o=new Int32Array(r).fill(-1),l=new Float32Array(r).fill(NaN),c=new Int32Array(t),f=new Float64Array(t);for(let i=0;i<e;i++){const u=i*e;let a=0;for(let d=0;d<e;d++){if(d===i)continue;const w=n[u+d],m=Number.isFinite(w)?w:0;if(a===t&&!(m>f[t-1]))continue;let g=a<t?a:t-1;for(a<t&&a++;g>0&&f[g-1]<m;)f[g]=f[g-1],c[g]=c[g-1],g--;f[g]=m,c[g]=d}const s=i*t;for(let d=0;d<a;d++)o[s+d]=c[d],l[s+d]=f[d]}return{index:o,score:l,k:t}}function Ia(n,e){return Math.ceil(n/e)*e}function Rs(n,e){if(n<=0||e<=0)return{index:new Int32Array(0),score:new Float32Array(0),k:e};const t=n*e;return{index:new Int32Array(t).fill(-1),score:new Float32Array(t).fill(NaN),k:e}}function Fs(n){if(!n||typeof n.createShaderModule!="function"||typeof n.createComputePipeline!="function"||typeof n.createBuffer!="function")return null;const e=n.limits;if(typeof e?.maxComputeWorkgroupStorageSize=="number"&&e.maxComputeWorkgroupStorageSize<Es)return null;const t=typeof n.pushErrorScope=="function"&&typeof n.popErrorScope=="function";t&&(n.pushErrorScope("out-of-memory"),n.pushErrorScope("validation"));let r,o,l,c,f,i;try{const B=n.createShaderModule({code:Ss});r=n.createComputePipeline({layout:"auto",compute:{module:B,entryPoint:"assignAndAccumVlad"}}),o=n.createComputePipeline({layout:"auto",compute:{module:B,entryPoint:"normalizeVlad"}}),l=n.createComputePipeline({layout:"auto",compute:{module:B,entryPoint:"topKCosine"}}),c=n.createComputePipeline({layout:"auto",compute:{module:B,entryPoint:"computeSimSymmetric"}}),f=n.createComputePipeline({layout:"auto",compute:{module:B,entryPoint:"kmeansAssignAccum"}}),i=n.createComputePipeline({layout:"auto",compute:{module:B,entryPoint:"kmeansUpdateCentroids"}})}catch{return t&&(n.popErrorScope().catch(()=>null),n.popErrorScope().catch(()=>null)),null}const u=t?Promise.all([n.popErrorScope().catch(()=>null),n.popErrorScope().catch(()=>null)]).then(([B,k])=>!!(B||k)):Promise.resolve(!1),a=Math.min(e?.maxStorageBufferBindingSize??To,e?.maxBufferSize??To),s=e?.maxComputeWorkgroupsPerDimension??65535,d=Math.max(Le,Math.min(To,a)),w=Math.max(256,e?.minStorageBufferOffsetAlignment??256);let m=!1,g=Promise.resolve(),y=null;const p=B=>{const k=g.then(async()=>{if(m)throw new Error("GpuVladRunner has been disposed.");return await u,B()});return g=k.then(()=>{},()=>{}),k},b=()=>{y&&(y.cbBuf.destroy(),y.normBuf.destroy(),y=null)},x=(B,k,I)=>{const T=I*k,{fp:D,view:v}=_s(B,T);if(y&&y.fp===D&&y.dim===k&&y.words===I&&Os(y.cbU32,v))return y;b();const O=yo(B,k,I),G=new Float32Array(I);for(let U=0;U<I;U++)G[U]=O.norms[U];const R=n.createBuffer({size:Math.max(Le,O.cbScaled.byteLength),usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST}),j=n.createBuffer({size:Math.max(Le,G.byteLength),usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST});return n.queue.writeBuffer(R,0,O.cbScaled.buffer,O.cbScaled.byteOffset,O.cbScaled.byteLength),n.queue.writeBuffer(j,0,G.buffer,G.byteOffset,G.byteLength),y={fp:D,cbU32:v.slice(),dim:k,words:I,cbBuf:R,normBuf:j},y},h=(B,k,I,T)=>{const D=Math.max(0,T*I),v=new Float32Array(B.length*D);if(D===0||B.length===0)return v;const O=yo(k,I,T);for(let G=0;G<B.length;G++){const R=ka(B[G],I,k,T,O);v.set(R,G*D)}return v},A=async(B,k,I,T,D)=>{const v=B.length,O=I>>>2,G=T*I;let R=0,j=0;const U=new Uint32Array(v*4);for(let Y=0;Y<v;Y++){const $=B[Y],X=$.totalRows*I;U[Y*4+0]=R>>>2,U[Y*4+1]=$.totalRows,U[Y*4+2]=$.useRows,U[Y*4+3]=0,R+=X,$.useRows>j&&(j=$.useRows)}const q=v*G*4;if(j===0)return;const L=GPUBufferUsage,N=n.createBuffer({size:16,usage:L.UNIFORM|L.COPY_DST}),V=n.createBuffer({size:Math.max(Le,U.byteLength),usage:L.STORAGE|L.COPY_DST}),M=n.createBuffer({size:Math.max(Le,R),usage:L.STORAGE|L.COPY_DST}),z=n.createBuffer({size:Math.max(Le,q),usage:L.STORAGE|L.COPY_DST}),H=n.createBuffer({size:Math.max(Le,q),usage:L.STORAGE|L.COPY_SRC}),W=n.createBuffer({size:Math.max(Le,q),usage:L.COPY_DST|L.MAP_READ});try{const Y=new Uint32Array([v,O,T,0]);n.queue.writeBuffer(N,0,Y),n.queue.writeBuffer(V,0,U);let $=0;for(let on=0;on<v;on++){const tn=B[on],sn=tn.totalRows*I;sn>0&&(n.queue.writeBuffer(M,$,tn.desc.buffer,tn.desc.byteOffset,sn),$+=sn)}const X=n.createBindGroup({layout:r.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:N}},{binding:1,resource:{buffer:V}},{binding:2,resource:{buffer:M}},{binding:3,resource:{buffer:k.cbBuf}},{binding:4,resource:{buffer:k.normBuf}},{binding:5,resource:{buffer:z}}]}),J=n.createBindGroup({layout:o.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:N}},{binding:6,resource:{buffer:z}},{binding:7,resource:{buffer:H}}]}),K=n.createCommandEncoder();K.clearBuffer(z,0,q);const rn=K.beginComputePass();rn.setPipeline(r),rn.setBindGroup(0,X),rn.dispatchWorkgroups(Math.ceil(j/Ro),v,1),rn.setPipeline(o),rn.setBindGroup(0,J),rn.dispatchWorkgroups(v,1,1),rn.end(),K.copyBufferToBuffer(H,0,W,0,q),n.queue.submit([K.finish()]),await W.mapAsync(GPUMapMode.READ,0,q);try{const on=new Float32Array(W.getMappedRange(0,q));for(let tn=0;tn<v;tn++){const sn=tn*G;D.set(on.subarray(sn,sn+G),B[tn].index*G)}}finally{W.unmap()}}finally{N.destroy(),V.destroy(),M.destroy(),z.destroy(),H.destroy(),W.destroy()}},S=async(B,k,I,T)=>{if(m)throw new Error("GpuVladRunner has been disposed.");const D=Math.max(0,T*I),v=new Float32Array(B.length*D);if(B.length===0||D===0)return v;const O=T*I*4,G=T*4;if(await u||I<=0||(I&3)!==0||T<=0||k.length<T*I||O>a||G>a||D*4>a)return h(B,k,I,T);const R=x(k,I,T),j=Math.max(1,Math.floor(d/(D*4))),U=Math.min(j,s);let q=[],L=0;const N=[],V=async()=>{if(q.length===0)return;const M=q;q=[],L=0,await A(M,R,I,T,v)};for(let M=0;M<B.length;M++){const z=B[M],H=Math.floor(z.length/I),W=Math.min(H,Yo),Y=H*I;if(Y>d){N.push({index:M,desc:z,totalRows:H,useRows:W});continue}q.length>0&&(q.length>=U||L+Y>d)&&await V(),q.push({index:M,desc:z,totalRows:H,useRows:W}),L+=Y}if(await V(),N.length>0){const M=yo(k,I,T);for(const z of N){const H=ka(z.desc,I,k,T,M);v.set(H,z.index*D)}}return v},P=async(B,k,I,T,D,v,O)=>{const G=GPUBufferUsage,R=B.length,j=R*w,U=R*v,q=n.createBuffer({size:Math.max(Le,j),usage:G.STORAGE|G.COPY_DST}),L=n.createBuffer({size:Math.max(Le,U),usage:G.STORAGE|G.COPY_DST}),N=n.createBuffer({size:Math.max(Le,U),usage:G.STORAGE|G.COPY_SRC}),V=n.createBuffer({size:Math.max(Le,U),usage:G.COPY_DST|G.MAP_READ});try{const M=new Uint32Array(j>>>2),z=w>>>2;for(let Y=0;Y<R;Y++){const $=Y*z;M[$+0]=0,M[$+1]=B[Y].totalRows,M[$+2]=B[Y].useRows,M[$+3]=0}n.queue.writeBuffer(q,0,M);const H=n.createCommandEncoder();H.clearBuffer(L,0,U);const W=H.beginComputePass();W.setPipeline(r);for(let Y=0;Y<R;Y++){const $=B[Y],X=n.createBindGroup({layout:r.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:k}},{binding:1,resource:{buffer:q,offset:Y*w,size:16}},{binding:2,resource:{buffer:$.descBuf}},{binding:3,resource:{buffer:I.cbBuf}},{binding:4,resource:{buffer:I.normBuf}},{binding:5,resource:{buffer:L,offset:Y*v,size:D}}]});W.setBindGroup(0,X),W.dispatchWorkgroups(Math.ceil($.useRows/Ro),1,1)}W.setPipeline(o);for(let Y=0;Y<R;Y++){const $=n.createBindGroup({layout:o.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:k}},{binding:6,resource:{buffer:L,offset:Y*v,size:D}},{binding:7,resource:{buffer:N,offset:Y*v,size:D}}]});W.setBindGroup(0,$),W.dispatchWorkgroups(1,1,1)}W.end(),H.copyBufferToBuffer(N,0,V,0,U),n.queue.submit([H.finish()]),await V.mapAsync(GPUMapMode.READ,0,U);try{const Y=new Float32Array(V.getMappedRange(0,U)),$=v>>>2;for(let X=0;X<R;X++){const J=X*$;O[B[X].index]=Y.slice(J,J+T)}}finally{V.unmap()}}finally{q.destroy(),L.destroy(),N.destroy(),V.destroy()}},_=async(B,k,I,T)=>{if(m)throw new Error("GpuVladRunner has been disposed.");const D=new Array(B.length).fill(null);if(B.length===0)return D;const v=Math.max(0,T*I),O=v*4,G=T*I*4,R=T*4;if(await u||I<=0||(I&3)!==0||T<=0||v===0||k.length<v||G>a||R>a||O>a)return D;const j=[];for(let z=0;z<B.length;z++){const H=B[z];if(!H||!H.isU8||!H.descBuf)continue;const W=Math.floor(H.count);W<=0||W*I>a||j.push({index:z,descBuf:H.descBuf,totalRows:W,useRows:Math.min(W,Yo)})}if(j.length===0)return D;const U=x(k,I,T),q=I>>>2,L=Ia(Math.max(Le,O),w),N=Math.max(1,Math.floor(d/L)),V=Math.min(N,s),M=n.createBuffer({size:16,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});try{n.queue.writeBuffer(M,0,new Uint32Array([1,q,T,0]));for(let z=0;z<j.length;z+=V){const H=j.slice(z,z+V);await P(H,M,U,v,O,L,D)}}finally{M.destroy()}return D},F=async(B,k,I,T)=>{if(m)throw new Error("GpuVladRunner has been disposed.");const D=Math.max(0,Math.floor(T)),v=I>0?Math.min(Math.max(0,Math.floor(k)),Math.floor(B.length/I)):0;if(v===0||D===0||v===1)return Rs(v,D);const O=v*I*4,G=v*v*4,R=Math.ceil(v/16);if(!await u&&(I&3)===0&&O<=a&&G<=a&&G<=d&&R<=s){const $=I>>>2,X=GPUBufferUsage,J=n.createBuffer({size:16,usage:X.UNIFORM|X.COPY_DST}),K=n.createBuffer({size:Math.max(Le,O),usage:X.STORAGE|X.COPY_DST}),rn=n.createBuffer({size:Math.max(Le,G),usage:X.STORAGE|X.COPY_SRC}),on=n.createBuffer({size:Math.max(Le,G),usage:X.COPY_DST|X.MAP_READ});try{n.queue.writeBuffer(J,0,new Uint32Array([v,$,0,0])),n.queue.writeBuffer(K,0,B.buffer,B.byteOffset,O);const tn=n.createBindGroup({layout:c.getBindGroupLayout(0),entries:[{binding:9,resource:{buffer:K}},{binding:18,resource:{buffer:J}},{binding:19,resource:{buffer:rn}}]}),sn=n.createCommandEncoder(),wn=sn.beginComputePass();wn.setPipeline(c),wn.setBindGroup(0,tn),wn.dispatchWorkgroups(R,R,1),wn.end(),sn.copyBufferToBuffer(rn,0,on,0,G),n.queue.submit([sn.finish()]),await on.mapAsync(GPUMapMode.READ,0,G);let Sn;try{Sn=new Float32Array(on.getMappedRange(0,G).slice(0))}finally{on.unmap()}const gn=Ts(Sn,v,Math.min(D,v-1));if(gn.k===D)return{...gn,similarity:Sn};const en=new Int32Array(v*D).fill(-1),Z=new Float32Array(v*D).fill(NaN);for(let Q=0;Q<v;Q++)en.set(gn.index.subarray(Q*gn.k,(Q+1)*gn.k),Q*D),Z.set(gn.score.subarray(Q*gn.k,(Q+1)*gn.k),Q*D);return{index:en,score:Z,k:D,similarity:Sn}}finally{J.destroy(),K.destroy(),rn.destroy(),on.destroy()}}const U=Ia(v*D*4,4),q=v;if(await u||D>Cs||(I&3)!==0||O>a||U>a||q>s)return Is(B,v,I,D);const L=I>>>2,N=GPUBufferUsage,V=n.createBuffer({size:16,usage:N.UNIFORM|N.COPY_DST}),M=n.createBuffer({size:Math.max(Le,O),usage:N.STORAGE|N.COPY_DST}),z=n.createBuffer({size:Math.max(Le,U),usage:N.STORAGE|N.COPY_SRC}),H=n.createBuffer({size:Math.max(Le,U),usage:N.STORAGE|N.COPY_SRC}),W=n.createBuffer({size:Math.max(Le,U),usage:N.COPY_DST|N.MAP_READ}),Y=n.createBuffer({size:Math.max(Le,U),usage:N.COPY_DST|N.MAP_READ});try{const $=new Uint32Array([v,L,D,0]);n.queue.writeBuffer(V,0,$),n.queue.writeBuffer(M,0,B.buffer,B.byteOffset,O);const X=n.createBindGroup({layout:l.getBindGroupLayout(0),entries:[{binding:8,resource:{buffer:V}},{binding:9,resource:{buffer:M}},{binding:10,resource:{buffer:z}},{binding:11,resource:{buffer:H}}]}),J=n.createCommandEncoder(),K=J.beginComputePass();K.setPipeline(l),K.setBindGroup(0,X),K.dispatchWorkgroups(q,1,1),K.end(),J.copyBufferToBuffer(z,0,W,0,U),J.copyBufferToBuffer(H,0,Y,0,U),n.queue.submit([J.finish()]),await Promise.all([W.mapAsync(GPUMapMode.READ,0,U),Y.mapAsync(GPUMapMode.READ,0,U)]);const rn=v*D;let on,tn;try{on=new Int32Array(new Int32Array(W.getMappedRange(0,U)).subarray(0,rn)),tn=new Float32Array(new Float32Array(Y.getMappedRange(0,U)).subarray(0,rn))}finally{W.unmap(),Y.unmap()}return{index:on,score:tn,k:D}}finally{V.destroy(),M.destroy(),z.destroy(),H.destroy(),W.destroy(),Y.destroy()}},C=(B,k,I,T,D,v,O)=>{let G=0,R=-1;const j=I&-4;for(let U=0;U<k;U++){if(O.has(U))continue;const q=U*I;let L=1/0;for(let N=0;N<D;N++){if(v.has(N))continue;const V=N*I;let M=0,z=0,H=0,W=0,Y=0;for(;Y<j;Y+=4){const X=B[q+Y]-T[V+Y],J=B[q+Y+1]-T[V+Y+1],K=B[q+Y+2]-T[V+Y+2],rn=B[q+Y+3]-T[V+Y+3];M+=X*X,z+=J*J,H+=K*K,W+=rn*rn}let $=M+z+(H+W);for(;Y<I;Y++){const X=B[q+Y]-T[V+Y];$+=X*X}$<L&&(L=$)}L>R&&(R=L,G=U)}return G},E=async(B,k,I,T=Ps,D=1)=>{if(m)throw new Error("GpuVladRunner has been disposed.");const v=k>0?Math.floor(B.length/k):0,O=Math.floor(I);if(await u||k<=0||(k&3)!==0||O<1||v<O||v>Ms)return null;const G=v*k*4,R=O*k*4,j=O*4,U=R,q=j,L=R+q,N=Math.ceil(v/Ro);if(G>a||R>a||j>a||N>s||O>s)return null;const{codebook:V}=ks(B,k,O,D);if(T<=0)return{codebook:V,words:O,iterations:0};const M=k>>>2,z=O*k,H=new Float32Array(O);for(let sn=0;sn<O;sn++){const wn=sn*k;let Sn=0;for(let gn=0;gn<k;gn++){const en=V[wn+gn];Sn+=en*en}H[sn]=Sn}const W=GPUBufferUsage,Y=n.createBuffer({size:16,usage:W.UNIFORM|W.COPY_DST}),$=n.createBuffer({size:Math.max(Le,G),usage:W.STORAGE|W.COPY_DST}),X=n.createBuffer({size:Math.max(Le,R),usage:W.STORAGE|W.COPY_DST|W.COPY_SRC}),J=n.createBuffer({size:Math.max(Le,j),usage:W.STORAGE|W.COPY_DST}),K=n.createBuffer({size:Math.max(Le,U),usage:W.STORAGE|W.COPY_DST}),rn=n.createBuffer({size:Math.max(Le,q),usage:W.STORAGE|W.COPY_DST|W.COPY_SRC}),on=n.createBuffer({size:Math.max(Le,L),usage:W.COPY_DST|W.MAP_READ});let tn=0;try{const sn=new Uint32Array([v,M,O,0]);n.queue.writeBuffer(Y,0,sn),n.queue.writeBuffer($,0,B.buffer,B.byteOffset,G),n.queue.writeBuffer(X,0,V.buffer,V.byteOffset,R),n.queue.writeBuffer(J,0,H.buffer,H.byteOffset,j);const wn=n.createBindGroup({layout:f.getBindGroupLayout(0),entries:[{binding:12,resource:{buffer:Y}},{binding:13,resource:{buffer:$}},{binding:14,resource:{buffer:X}},{binding:15,resource:{buffer:J}},{binding:16,resource:{buffer:K}},{binding:17,resource:{buffer:rn}}]}),Sn=n.createBindGroup({layout:i.getBindGroupLayout(0),entries:[{binding:12,resource:{buffer:Y}},{binding:20,resource:{buffer:K}},{binding:21,resource:{buffer:rn}},{binding:22,resource:{buffer:X}},{binding:23,resource:{buffer:J}}]}),gn=n.createCommandEncoder();for(;tn<T;tn++){gn.clearBuffer(K,0,U),gn.clearBuffer(rn,0,q);const Z=gn.beginComputePass();Z.setPipeline(f),Z.setBindGroup(0,wn),Z.dispatchWorkgroups(N,1,1),Z.setPipeline(i),Z.setBindGroup(0,Sn),Z.dispatchWorkgroups(O,1,1),Z.end()}gn.copyBufferToBuffer(X,0,on,0,R),gn.copyBufferToBuffer(rn,0,on,R,q),n.queue.submit([gn.finish()]),await on.mapAsync(GPUMapMode.READ,0,L);const en=[];try{const Z=on.getMappedRange(0,L),Q=new Float32Array(Z,0,z),un=new Uint32Array(Z,R,O);V.set(Q);for(let An=0;An<O;An++)un[An]===0&&en.push(An)}finally{on.unmap()}if(en.length>0){const Z=new Set(en),Q=new Set;for(const un of en){const An=C(B,v,k,V,O,Z,Q);Q.add(An),Z.delete(un);const Un=An*k;V.set(B.subarray(Un,Un+k),un*k)}}}finally{Y.destroy(),$.destroy(),X.destroy(),J.destroy(),K.destroy(),rn.destroy(),on.destroy()}return{codebook:V,words:O,iterations:tn}};return{encodeBatch:(B,k,I,T)=>p(()=>S(B,k,I,T)),encodeResidentBatch:(B,k,I,T)=>p(()=>_(B,k,I,T)),topK:(B,k,I,T)=>p(()=>F(B,k,I,T)),trainCodebook:(B,k,I,T,D)=>p(()=>E(B,k,I,T,D)),dispose(){m||(m=!0,g.finally(b))}}}const he={SIMPLE_PINHOLE:0,PINHOLE:1,SIMPLE_RADIAL:2,RADIAL:3,OPENCV:4,OPENCV_FISHEYE:5,FULL_OPENCV:6,FOV:7,SIMPLE_RADIAL_FISHEYE:8,RADIAL_FISHEYE:9,THIN_PRISM_FISHEYE:10,RAD_TAN_THIN_PRISM_FISHEYE:11,SIMPLE_DIVISION:12,DIVISION:13,SIMPLE_FISHEYE:14,FISHEYE:15,EUCM:16,EQUIRECTANGULAR:17};BigInt(-1);const ea={[he.SIMPLE_PINHOLE]:{id:he.SIMPLE_PINHOLE,colmapName:"SIMPLE_PINHOLE",displayName:"Simple Pinhole",paramNames:["f","cx","cy"],family:"pinhole",projectionClass:"none"},[he.PINHOLE]:{id:he.PINHOLE,colmapName:"PINHOLE",displayName:"Pinhole",paramNames:["fx","fy","cx","cy"],family:"pinhole",projectionClass:"none"},[he.SIMPLE_RADIAL]:{id:he.SIMPLE_RADIAL,colmapName:"SIMPLE_RADIAL",displayName:"Simple Radial",paramNames:["f","cx","cy","k"],family:"pinhole",projectionClass:"perspective-radial"},[he.RADIAL]:{id:he.RADIAL,colmapName:"RADIAL",displayName:"Radial",paramNames:["f","cx","cy","k1","k2"],family:"pinhole",projectionClass:"perspective-radial"},[he.OPENCV]:{id:he.OPENCV,colmapName:"OPENCV",displayName:"OpenCV",paramNames:["fx","fy","cx","cy","k1","k2","p1","p2"],family:"pinhole",projectionClass:"perspective-radial"},[he.OPENCV_FISHEYE]:{id:he.OPENCV_FISHEYE,colmapName:"OPENCV_FISHEYE",displayName:"OpenCV Fisheye",paramNames:["fx","fy","cx","cy","k1","k2","k3","k4"],family:"fisheye",projectionClass:"fisheye"},[he.FULL_OPENCV]:{id:he.FULL_OPENCV,colmapName:"FULL_OPENCV",displayName:"Full OpenCV",paramNames:["fx","fy","cx","cy","k1","k2","p1","p2","k3","k4","k5","k6"],family:"pinhole",projectionClass:"perspective-radial"},[he.FOV]:{id:he.FOV,colmapName:"FOV",displayName:"FOV",paramNames:["fx","fy","cx","cy","ω"],family:"pinhole",projectionClass:"fov"},[he.SIMPLE_RADIAL_FISHEYE]:{id:he.SIMPLE_RADIAL_FISHEYE,colmapName:"SIMPLE_RADIAL_FISHEYE",displayName:"Simple Radial Fisheye",paramNames:["f","cx","cy","k"],family:"fisheye",projectionClass:"fisheye"},[he.RADIAL_FISHEYE]:{id:he.RADIAL_FISHEYE,colmapName:"RADIAL_FISHEYE",displayName:"Radial Fisheye",paramNames:["f","cx","cy","k1","k2"],family:"fisheye",projectionClass:"fisheye"},[he.THIN_PRISM_FISHEYE]:{id:he.THIN_PRISM_FISHEYE,colmapName:"THIN_PRISM_FISHEYE",displayName:"Thin Prism Fisheye",paramNames:["fx","fy","cx","cy","k1","k2","p1","p2","k3","k4","sx1","sy1"],family:"fisheye",projectionClass:"fisheye"},[he.RAD_TAN_THIN_PRISM_FISHEYE]:{id:he.RAD_TAN_THIN_PRISM_FISHEYE,colmapName:"RAD_TAN_THIN_PRISM_FISHEYE",displayName:"Rad-Tan Thin Prism",paramNames:["fx","fy","cx","cy","k1","k2","k3","k4","k5","k6","p1","p2","sx1","sy1","sx2","sy2"],family:"fisheye",projectionClass:"fisheye-radtan"},[he.SIMPLE_DIVISION]:{id:he.SIMPLE_DIVISION,colmapName:"SIMPLE_DIVISION",displayName:"Simple Division",paramNames:["f","cx","cy","k"],family:"pinhole",projectionClass:"division"},[he.DIVISION]:{id:he.DIVISION,colmapName:"DIVISION",displayName:"Division",paramNames:["fx","fy","cx","cy","k"],family:"pinhole",projectionClass:"division"},[he.SIMPLE_FISHEYE]:{id:he.SIMPLE_FISHEYE,colmapName:"SIMPLE_FISHEYE",displayName:"Simple Fisheye",paramNames:["f","cx","cy"],family:"fisheye",projectionClass:"fisheye"},[he.FISHEYE]:{id:he.FISHEYE,colmapName:"FISHEYE",displayName:"Fisheye",paramNames:["fx","fy","cx","cy"],family:"fisheye",projectionClass:"fisheye"},[he.EUCM]:{id:he.EUCM,colmapName:"EUCM",displayName:"EUCM",paramNames:["fx","fy","cx","cy","alpha","beta"],family:"pinhole",projectionClass:"eucm"},[he.EQUIRECTANGULAR]:{id:he.EQUIRECTANGULAR,colmapName:"EQUIRECTANGULAR",displayName:"Equirectangular",paramNames:["w","h"],family:"spherical",projectionClass:"spherical"}};Object.values(ea).forEach(n=>{Object.freeze(n),Object.freeze(n.paramNames)});Object.freeze(ea);new Map(Object.values(ea).map(n=>[n.colmapName,n.id]));const Wo={x:0,y:0,j11:1,j12:0,j22:1,det:1,valid:!0};function ta(n,e,t,r,o,l,c=0,f=0,i=0,u=0,a=Wo){const s=n*n+e*e,d=s*s,w=d*s,m=f!==0||i!==0||u!==0,g=1+t*s+r*d+c*w,y=m?1+f*s+i*d+u*w:1;if(!Number.isFinite(y)||Math.abs(y)<1e-12)return a.x=NaN,a.y=NaN,a.j11=NaN,a.j12=NaN,a.j22=NaN,a.det=NaN,a.valid=!1,!1;const p=m?g/y:g,b=t+2*r*s+3*c*d,x=m?(b*y-g*(f+2*i*s+3*u*d))/(y*y):b,h=2*n*e,A=2*o*e,S=2*l*n;return a.x=n*p+o*h+l*(s+2*n*n),a.y=e*p+o*(s+2*e*e)+l*h,a.j11=p+2*n*n*x+A+6*l*n,a.j12=h*x+2*o*n+l*e*2,a.j22=p+2*e*e*x+6*o*e+S,a.det=a.j11*a.j22-a.j12*a.j12,a.valid=Number.isFinite(a.x)&&Number.isFinite(a.y)&&a.det>0&&a.j11>0&&a.j22>0,a.valid}function Us(n,e,t,r,o,l,c=0,f=0,i=0,u=0,a=Wo,s=20,d=1e-20,w=Gs){if(t===0&&r===0&&o===0&&l===0&&c===0&&f===0&&i===0&&u===0)return a.x=n,a.y=e,a.valid=!0,!0;let m=n,g=e,y=!1;const p=Wo;for(let A=0;A<s;A++){const S=m*m+g*g,P=S*S,_=P*S,F=f!==0||i!==0||u!==0,C=1+t*S+r*P+c*_,E=F?1+f*S+i*P+u*_:1;if(!Number.isFinite(E)||Math.abs(E)<1e-12){y=!0;break}const B=F?C/E:C,k=t+2*r*S+3*c*P,I=F?(k*E-C*(f+2*i*S+3*u*P))/(E*E):k,T=2*m*g,D=m*B+o*T+l*(S+2*m*m)-n,v=g*B+o*(S+2*g*g)+l*T-e,O=B+2*m*m*I+2*o*g+6*l*m,G=T*I+2*o*m+2*l*g,R=B+2*g*g*I+6*o*g+2*l*m,j=O*R-G*G;if(!Number.isFinite(j)||Math.abs(j)<1e-15)break;const U=(R*D-G*v)/j,q=(O*v-G*D)/j;if(m-=U,g-=q,U*U+q*q<d)break}if(y||!Number.isFinite(m)||!Number.isFinite(g))return a.x=n,a.y=e,a.valid=!1,!1;const b=ta(m,g,t,r,o,l,c,f,i,u,p),x=Math.hypot(p.x-n,p.y-e),h=b&&x<=w;return h?(a.x=m,a.y=g,a.valid=!0):(a.x=n,a.y=e,a.valid=!1),h}const Gs=.001,Zn={SIMPLE_PINHOLE:0,PINHOLE:1,SIMPLE_RADIAL:2,RADIAL:3,OPENCV:4,FULL_OPENCV:5},ce=12,fr=1e-9,oi=[{kind:Zn.SIMPLE_PINHOLE,numFocal:1,numExtra:0,numParams:3},{kind:Zn.PINHOLE,numFocal:2,numExtra:0,numParams:4},{kind:Zn.SIMPLE_RADIAL,numFocal:1,numExtra:1,numParams:4},{kind:Zn.RADIAL,numFocal:1,numExtra:2,numParams:5},{kind:Zn.OPENCV,numFocal:2,numExtra:4,numParams:8},{kind:Zn.FULL_OPENCV,numFocal:2,numExtra:8,numParams:12}],yt={x:0,y:0,j11:1,j12:0,j22:1,det:1,valid:!0};function js(n){switch(n){case Zn.SIMPLE_PINHOLE:return he.SIMPLE_PINHOLE;case Zn.PINHOLE:return he.PINHOLE;case Zn.SIMPLE_RADIAL:return he.SIMPLE_RADIAL;case Zn.RADIAL:return he.RADIAL;case Zn.OPENCV:return he.OPENCV;case Zn.FULL_OPENCV:return he.FULL_OPENCV}}function Ar(n,e,t){const r=e*ce;if(t===Zn.PINHOLE||t===Zn.OPENCV||t===Zn.FULL_OPENCV)return[n[r],n[r+1],n[r+2],n[r+3]];const o=n[r];return[o,o,n[r+1],n[r+2]]}function ra(n,e,t,r){const o=oi[n],l=[];if(e)for(let c=0;c<o.numFocal;c++)l.push(c);if(t&&l.push(o.numFocal,o.numFocal+1),r)for(let c=0;c<o.numExtra;c++)l.push(o.numFocal+2+c);return l}function Xt(n,e,t,r,o,l,c,f){if(!(l>fr))return!1;const i=1/l,u=r*i,a=o*i,s=e*ce;let d=u,w=a,m,g,y,p;if(t===Zn.SIMPLE_PINHOLE){if(m=n[s],!(m>0))return!1;g=m,y=n[s+1],p=n[s+2]}else if(t===Zn.PINHOLE){if(m=n[s],g=n[s+1],!(m>0)||!(g>0))return!1;y=n[s+2],p=n[s+3]}else if(t===Zn.SIMPLE_RADIAL){if(m=n[s],!(m>0))return!1;g=m,y=n[s+1],p=n[s+2];const h=n[s+3],A=u*u+a*a,S=1+h*A;d=u*S,w=a*S;const P=S+2*u*u*h,_=2*u*a*h,F=S+2*a*a*h,C=P*F-_*_;if(!Number.isFinite(d)||!Number.isFinite(w)||!(C>0)||!(P>0)||!(F>0))return!1}else if(t===Zn.RADIAL){if(m=n[s],!(m>0))return!1;g=m,y=n[s+1],p=n[s+2];const h=n[s+3],A=n[s+4],S=u*u+a*a,P=S*S,_=1+h*S+A*P,F=h+2*A*S;d=u*_,w=a*_;const C=_+2*u*u*F,E=2*u*a*F,B=_+2*a*a*F,k=C*B-E*E;if(!Number.isFinite(d)||!Number.isFinite(w)||!(k>0)||!(C>0)||!(B>0))return!1}else{let h=0,A=0,S=0,P=0,_=0,F=0,C=0,E=0;if(t===Zn.OPENCV){if(m=n[s],g=n[s+1],!(m>0)||!(g>0))return!1;y=n[s+2],p=n[s+3],h=n[s+4],A=n[s+5],S=n[s+6],P=n[s+7]}else{if(m=n[s],g=n[s+1],!(m>0)||!(g>0))return!1;y=n[s+2],p=n[s+3],h=n[s+4],A=n[s+5],S=n[s+6],P=n[s+7],_=n[s+8],F=n[s+9],C=n[s+10],E=n[s+11]}if(!ta(u,a,h,A,S,P,_,F,C,E,yt)||!yt.valid)return!1;d=yt.x,w=yt.y}const b=m*d+y,x=g*w+p;return!Number.isFinite(b)||!Number.isFinite(x)?!1:(c[f]=b,c[f+1]=x,!0)}function ai(n,e,t,r,o,l,c,f,i){if(!(l>fr))return!1;const u=1/l,a=r*u,s=o*u,d=e*ce,w=ce;let m=a,g=s,y=1,p=0,b=0,x=1,h,A,S,P;if(t===Zn.SIMPLE_PINHOLE){if(h=n[d],!(h>0))return!1;A=h,S=n[d+1],P=n[d+2],i[0]=m,i[1]=1,i[2]=0,i[w]=g,i[w+1]=0,i[w+2]=1}else if(t===Zn.PINHOLE){if(h=n[d],A=n[d+1],!(h>0)||!(A>0))return!1;S=n[d+2],P=n[d+3],i[0]=m,i[1]=0,i[2]=1,i[3]=0,i[w]=0,i[w+1]=g,i[w+2]=0,i[w+3]=1}else if(t===Zn.SIMPLE_RADIAL){if(h=n[d],!(h>0))return!1;A=h,S=n[d+1],P=n[d+2];const I=n[d+3],T=a*a+s*s,D=1+I*T;m=a*D,g=s*D,y=D+2*a*a*I,p=2*a*s*I,b=p,x=D+2*s*s*I;const v=y*x-p*p;if(!Number.isFinite(m)||!Number.isFinite(g)||!(v>0)||!(y>0)||!(x>0))return!1;i[0]=m,i[1]=1,i[2]=0,i[3]=h*a*T,i[w]=g,i[w+1]=0,i[w+2]=1,i[w+3]=A*s*T}else if(t===Zn.RADIAL){if(h=n[d],!(h>0))return!1;A=h,S=n[d+1],P=n[d+2];const I=n[d+3],T=n[d+4],D=a*a+s*s,v=D*D,O=1+I*D+T*v,G=I+2*T*D;m=a*O,g=s*O,y=O+2*a*a*G,p=2*a*s*G,b=p,x=O+2*s*s*G;const R=y*x-p*p;if(!Number.isFinite(m)||!Number.isFinite(g)||!(R>0)||!(y>0)||!(x>0))return!1;i[0]=m,i[1]=1,i[2]=0,i[3]=h*a*D,i[4]=h*a*v,i[w]=g,i[w+1]=0,i[w+2]=1,i[w+3]=A*s*D,i[w+4]=A*s*v}else{i.fill(0);let I=0,T=0,D=0,v=0,O=0,G=0,R=0,j=0;if(t===Zn.OPENCV){if(h=n[d],A=n[d+1],!(h>0)||!(A>0))return!1;S=n[d+2],P=n[d+3],I=n[d+4],T=n[d+5],D=n[d+6],v=n[d+7]}else{if(h=n[d],A=n[d+1],!(h>0)||!(A>0))return!1;S=n[d+2],P=n[d+3],I=n[d+4],T=n[d+5],D=n[d+6],v=n[d+7],O=n[d+8],G=n[d+9],R=n[d+10],j=n[d+11]}if(!ta(a,s,I,T,D,v,O,G,R,j,yt)||!yt.valid)return!1;m=yt.x,g=yt.y,y=yt.j11,p=yt.j12,b=yt.j12,x=yt.j22;const U=a*a+s*s,q=U*U;if(t===Zn.OPENCV){const L=2*a*s;i[0]=m,i[2]=1,i[4]=h*a*U,i[5]=h*a*q,i[6]=h*L,i[7]=h*(U+2*a*a),i[w+1]=g,i[w+3]=1,i[w+4]=A*s*U,i[w+5]=A*s*q,i[w+6]=A*(U+2*s*s),i[w+7]=A*L}else{const L=q*U,N=1+I*U+T*q+O*L,M=1/(1+G*U+R*q+j*L),z=N*M*M,H=2*a*s;i[0]=m,i[2]=1,i[4]=h*a*U*M,i[5]=h*a*q*M,i[6]=h*H,i[7]=h*(U+2*a*a),i[8]=h*a*L*M,i[9]=-h*a*U*z,i[10]=-h*a*q*z,i[11]=-h*a*L*z,i[w+1]=g,i[w+3]=1,i[w+4]=A*s*U*M,i[w+5]=A*s*q*M,i[w+6]=A*(U+2*s*s),i[w+7]=A*H,i[w+8]=A*s*L*M,i[w+9]=-A*s*U*z,i[w+10]=-A*s*q*z,i[w+11]=-A*s*L*z}}const _=h*m+S,F=A*g+P;if(!Number.isFinite(_)||!Number.isFinite(F))return!1;c[0]=_,c[1]=F;const C=h*y,E=h*p,B=A*b,k=A*x;return f[0]=C*u,f[1]=E*u,f[2]=-(C*a+E*s)*u,f[3]=B*u,f[4]=k*u,f[5]=-(B*a+k*s)*u,!0}function oa(n,e,t,r,o,l,c){if(t===Zn.SIMPLE_PINHOLE||t===Zn.PINHOLE)return l[c]=r,l[c+1]=o,!0;const f=e*ce;let i=0,u=0,a=0,s=0,d=0,w=0,m=0,g=0;return t===Zn.SIMPLE_RADIAL?i=n[f+3]:t===Zn.RADIAL?(i=n[f+3],u=n[f+4]):t===Zn.OPENCV?(i=n[f+4],u=n[f+5],a=n[f+6],s=n[f+7]):t===Zn.FULL_OPENCV&&(i=n[f+4],u=n[f+5],a=n[f+6],s=n[f+7],d=n[f+8],w=n[f+9],m=n[f+10],g=n[f+11]),Us(r,o,i,u,a,s,d,w,m,g,yt,20,1e-20,.001)&&yt.x*yt.x+yt.y*yt.y<=100?(l[c]=yt.x,l[c+1]=yt.y,!0):(l[c]=r,l[c+1]=o,!1)}function zr(n,e,t,r,o,l=.1,c=10,f=1){const i=e*ce,u=oi[t];for(let g=0;g<u.numParams;g++)if(!Number.isFinite(n[i+g]))return!0;const a=Math.max(1,r,o),[s,d,w,m]=Ar(n,e,t);if(s<l*a||s>c*a||d<l*a||d>c*a||r>0&&(w<-r*.5||w>r*1.5)||o>0&&(m<-o*.5||m>o*1.5))return!0;for(let g=0;g<u.numExtra;g++)if(Math.abs(n[i+u.numFocal+2+g])>f)return!0;return!1}var Ds=`// ---------------------------------------------------------------------------
// Matrix-free Schur-complement Levenberg-Marquardt Bundle Adjustment (Soft-L1)
//
// Atomic-free, fully deterministic WebGPU compute kernels supporting COLMAP
// camera models:
//   0: SIMPLE_PINHOLE  [f, cx, cy]
//   1: PINHOLE         [fx, fy, cx, cy]
//   2: SIMPLE_RADIAL   [f, cx, cy, k1]
//   3: RADIAL          [f, cx, cy, k1, k2]
//   4: OPENCV          [fx, fy, cx, cy, k1, k2, p1, p2]
//
// Memory layout optimizations:
//   - \`obsJy\`: compacted \`vec2f\` (8 B/entry); global indices derived from \`entityStatic\`.
//   - \`obsEval\`: compacted 32 B (\`jx0, wrx, jx1, wry\`).
//   - \`obsS\`: split \`vec2f\` (8 B/obs) for low-bandwidth gathers in reducePoses/reduceCamsChunked.
//   - \`entityStatic\`: unified \`[imgStatic (12*numImages), camStatic (28*numCameras)]\`.
//   - Shared-memory tree reductions (~7 barriers) in strictly uniform control flow.
//   - Parallel \`pcgApplyBlocks\` across \`ceil(numBlocks/64)\` workgroups with exact k-bounded loops.
//
// NOTE: Each entry point uses its own explicit GPUBindGroupLayout in
// \`gpuSchurBaPipelines.ts\`, binds at most 8 storage buffers, and avoids atomics.
// ---------------------------------------------------------------------------

const WG_SIZE: u32 = 64u;
const CAM_PARAM_STRIDE: u32 = 12u;
const IMG_POSE_STRIDE: u32 = 12u;
const IMG_STATIC_STRIDE: u32 = 12u;
const CAM_STATIC_STRIDE: u32 = 28u;

const MODEL_SIMPLE_PINHOLE: u32 = 0u;
const MODEL_PINHOLE: u32 = 1u;
const MODEL_SIMPLE_RADIAL: u32 = 2u;
const MODEL_RADIAL: u32 = 3u;
const MODEL_OPENCV: u32 = 4u;

const CAM_BLOCK_STRIDE: u32 = 36u; // 8 * 9 / 2 lower-triangle entries
const MAX_POSE_FREE: u32 = 6u;
const MAX_CAM_FREE: u32 = 8u;
const MAX_POSE_TRI: u32 = 21u; // 6 * 7 / 2

struct BaUniforms {
  numObs: u32,
  numPts: u32,
  numY: u32,
  numImages: u32,
  numCameras: u32,
  numCamChunks: u32,
  invRadius: f32,
  depthEps: f32,
  pcgScale: f32,
  _p0: u32,
  _p1: u32,
  _p2: u32,
};

struct ObsStatic {
  pt: u32,
  img: u32,
  cam: u32,
  csrStart: u32,
  u: f32,       // obs_u - cx0[cam]
  v: f32,       // obs_v - cy0[cam]
  csrLen: u32,
  _pad: u32,
};

struct ObsEval {
  jx0: vec3f,
  wrx: f32,
  jx1: vec3f,
  wry: f32,
};

struct PtNormal {
  v00: f32,
  v01: f32,
  v02: f32,
  v11: f32,
  v12: f32,
  v22: f32,
  gx0: f32,
  gx1: f32,
  gx2: f32,
  _p0: f32,
  _p1: f32,
  _p2: f32,
};

struct PtVinv {
  v00: f32,
  v01: f32,
  v02: f32,
  v11: f32,
  v12: f32,
  v22: f32,
  vgx0: f32,
  vgx1: f32,
  vgx2: f32,
  ok: f32,
  _p0: f32,
  _p1: f32,
};

// Shared group-0 binding declarations. Each entry point only statically
// references the bindings listed in its dedicated GPUBindGroupLayout.
@group(0) @binding(0)  var<uniform> uniforms: BaUniforms;
@group(0) @binding(1)  var<storage, read> obsStatic: array<ObsStatic>;
@group(0) @binding(2)  var<storage, read> entityStatic: array<i32>; // [imgStatic (12*numImages), camStatic (28*numCameras)]
@group(0) @binding(3)  var<storage, read> sceneParams: array<f32>;  // [imgPose (12*numImages), camParams (12*numCameras)]
@group(0) @binding(4)  var<storage, read> ptXyz: array<vec4f>;
@group(0) @binding(5)  var<storage, read_write> obsEvalRW: array<ObsEval>;
@group(0) @binding(6)  var<storage, read> obsEvalR: array<ObsEval>;
@group(0) @binding(7)  var<storage, read_write> obsJyRW: array<vec2f>;
@group(0) @binding(8)  var<storage, read> obsJyR: array<vec2f>;
@group(0) @binding(9)  var<storage, read_write> obsSRW: array<vec2f>;
@group(0) @binding(10) var<storage, read> obsSR: array<vec2f>;
@group(0) @binding(11) var<storage, read_write> wgStats: array<vec4f>;
@group(0) @binding(12) var<storage, read> ptPtr: array<u32>;
@group(0) @binding(13) var<storage, read_write> ptNormalRW: array<PtNormal>;
@group(0) @binding(14) var<storage, read> ptNormalR: array<PtNormal>;
@group(0) @binding(15) var<storage, read_write> ptVinvRW: array<PtVinv>;
@group(0) @binding(16) var<storage, read> ptVinvR: array<PtVinv>;
@group(0) @binding(17) var<storage, read> imgObsList: array<u32>;
@group(0) @binding(18) var<storage, read> camObsList: array<u32>;
@group(0) @binding(19) var<storage, read> camChunks: array<vec4u>; // (cam, start, end, outOff)
@group(0) @binding(20) var<storage, read_write> outY: array<f32>;
@group(0) @binding(21) var<storage, read> outYR: array<f32>;
@group(0) @binding(22) var<storage, read_write> poseBlocks: array<f32>;
@group(0) @binding(23) var<storage, read_write> diagY: array<f32>;
@group(0) @binding(24) var<storage, read_write> camPartials: array<f32>;
@group(0) @binding(25) var<storage, read> camPartialsR: array<f32>;
@group(0) @binding(26) var<storage, read_write> camBlockPartials: array<f32>;
@group(0) @binding(27) var<storage, read> inY: array<f32>;
@group(0) @binding(28) var<storage, read_write> inYRW: array<f32>;
@group(0) @binding(29) var<storage, read_write> deltaXRW: array<vec4f>;
@group(0) @binding(30) var<storage, read> deltaXR: array<vec4f>;
// Resident-GPU batched PCG bindings (explicit per-entry layouts in gpuSchurBaPipelines.ts).
@group(0) @binding(31) var<uniform> pcgParams: vec4u; // (numY, numBlocks, numCamChunks, maxIters)
@group(0) @binding(32) var<storage, read_write> pcgScalars: array<f32>; // [rz, pAp, rNormSq, tolSq, done, qPrev, iter, failFlag]
@group(0) @binding(33) var<storage, read> pcgScalarsR: array<f32>;
@group(0) @binding(34) var<storage, read_write> pcgXRZ: array<vec4f>; // (xY, rY, zOrApY, dampY)
@group(0) @binding(35) var<storage, read> pcgXRZR: array<vec4f>;
@group(0) @binding(36) var<storage, read> pcgBlocks: array<vec4u>; // (start, len, lOff, invDOff)
@group(0) @binding(37) var<storage, read> pcgBlockData: array<f32>;
@group(0) @binding(38) var<storage, read> rhsYR: array<f32>;
@group(0) @binding(39) var<storage, read_write> pcgIndirect: array<u32>; // 4 x vec4u (pts, imgs, camChunks, blockWg)

var<workgroup> wgBuf0: array<f32, 64>;
var<workgroup> wgBuf1: array<f32, 64>;
var<workgroup> wgU32: array<u32, 64>;
var<workgroup> wgVec: array<f32, 64u * 8u>;
var<workgroup> wgTri: array<f32, 64u * 36u>; // 9 KiB, fits well under 16 KiB limit

fn isFiniteF32(v: f32) -> bool {
  return (v == v) && (abs(v) < 3.4e38);
}

fn obsIsValid(ev: ObsEval) -> bool {
  return dot(ev.jx0, ev.jx0) + dot(ev.jx1, ev.jx1) > 0.0;
}

fn lmDampDiagonal(diag: f32) -> f32 {
  var safeDiag = 0.0;
  if (diag > 0.0 && isFiniteF32(diag)) {
    safeDiag = diag;
  }
  return clamp(safeDiag, 1e-6, 1e32);
}

fn safeNorm2(rx: f32, ry: f32) -> f32 {
  let ax = abs(rx);
  let ay = abs(ry);
  let m = max(ax, ay);
  if (m == 0.0) { return 0.0; }
  if (!isFiniteF32(m)) { return m; }
  let sx = ax / m;
  let sy = ay / m;
  return m * sqrt(sx * sx + sy * sy);
}

fn softL1CostNorm(r: f32) -> f32 {
  if (!isFiniteF32(r)) {
    return 3.4e38;
  }
  // Avoid r^2 overflow in f32 for large residuals.
  if (r > 1e4) {
    return r - 1.0;
  }
  let sq = r * r;
  // Numerically stable form of sqrt(1 + sq) - 1 (avoids cancellation for small sq).
  return sq / (sqrt(1.0 + sq) + 1.0);
}

fn imgBaseOf(imgIdx: u32) -> u32 {
  return imgIdx * IMG_STATIC_STRIDE;
}

fn camBaseOf(camIdx: u32, numImages: u32) -> u32 {
  return numImages * IMG_STATIC_STRIDE + camIdx * CAM_STATIC_STRIDE;
}

fn neumaierAdd(sum: ptr<function, f32>, comp: ptr<function, f32>, x: f32) {
  let s = *sum;
  let t = s + x;
  if (abs(s) >= abs(x)) {
    *comp += (s - t) + x;
  } else {
    *comp += (x - t) + s;
  }
  *sum = t;
}

fn zeroPcgIndirect() {
  pcgIndirect[0] = 0u;
  pcgIndirect[4] = 0u;
  pcgIndirect[8] = 0u;
  pcgIndirect[12] = 0u;
}

fn wgReduceSum(tid: u32, val: f32) -> f32 {
  wgBuf0[tid] = val;
  workgroupBarrier();
  if (tid < 32u) { wgBuf0[tid] += wgBuf0[tid + 32u]; }
  workgroupBarrier();
  if (tid < 16u) { wgBuf0[tid] += wgBuf0[tid + 16u]; }
  workgroupBarrier();
  if (tid < 8u) { wgBuf0[tid] += wgBuf0[tid + 8u]; }
  workgroupBarrier();
  if (tid < 4u) { wgBuf0[tid] += wgBuf0[tid + 4u]; }
  workgroupBarrier();
  if (tid < 2u) { wgBuf0[tid] += wgBuf0[tid + 2u]; }
  workgroupBarrier();
  if (tid < 1u) { wgBuf0[tid] += wgBuf0[tid + 1u]; }
  workgroupBarrier();
  let res = wgBuf0[0];
  workgroupBarrier();
  return res;
}

fn wgReduceSumPair(tid: u32, v0: f32, v1: f32) -> vec2f {
  wgBuf0[tid] = v0;
  wgBuf1[tid] = v1;
  workgroupBarrier();
  if (tid < 32u) {
    wgBuf0[tid] += wgBuf0[tid + 32u];
    wgBuf1[tid] += wgBuf1[tid + 32u];
  }
  workgroupBarrier();
  if (tid < 16u) {
    wgBuf0[tid] += wgBuf0[tid + 16u];
    wgBuf1[tid] += wgBuf1[tid + 16u];
  }
  workgroupBarrier();
  if (tid < 8u) {
    wgBuf0[tid] += wgBuf0[tid + 8u];
    wgBuf1[tid] += wgBuf1[tid + 8u];
  }
  workgroupBarrier();
  if (tid < 4u) {
    wgBuf0[tid] += wgBuf0[tid + 4u];
    wgBuf1[tid] += wgBuf1[tid + 4u];
  }
  workgroupBarrier();
  if (tid < 2u) {
    wgBuf0[tid] += wgBuf0[tid + 2u];
    wgBuf1[tid] += wgBuf1[tid + 2u];
  }
  workgroupBarrier();
  if (tid < 1u) {
    wgBuf0[tid] += wgBuf0[tid + 1u];
    wgBuf1[tid] += wgBuf1[tid + 1u];
  }
  workgroupBarrier();
  let res = vec2f(wgBuf0[0], wgBuf1[0]);
  workgroupBarrier();
  return res;
}

fn wgReduceMax(tid: u32, val: f32) -> f32 {
  wgBuf0[tid] = val;
  workgroupBarrier();
  if (tid < 32u) { wgBuf0[tid] = max(wgBuf0[tid], wgBuf0[tid + 32u]); }
  workgroupBarrier();
  if (tid < 16u) { wgBuf0[tid] = max(wgBuf0[tid], wgBuf0[tid + 16u]); }
  workgroupBarrier();
  if (tid < 8u) { wgBuf0[tid] = max(wgBuf0[tid], wgBuf0[tid + 8u]); }
  workgroupBarrier();
  if (tid < 4u) { wgBuf0[tid] = max(wgBuf0[tid], wgBuf0[tid + 4u]); }
  workgroupBarrier();
  if (tid < 2u) { wgBuf0[tid] = max(wgBuf0[tid], wgBuf0[tid + 2u]); }
  workgroupBarrier();
  if (tid < 1u) { wgBuf0[tid] = max(wgBuf0[tid], wgBuf0[tid + 1u]); }
  workgroupBarrier();
  let res = wgBuf0[0];
  workgroupBarrier();
  return res;
}

fn wgReduceOrU32(tid: u32, val: u32) -> u32 {
  wgU32[tid] = val;
  workgroupBarrier();
  if (tid < 32u) { wgU32[tid] = wgU32[tid] | wgU32[tid + 32u]; }
  workgroupBarrier();
  if (tid < 16u) { wgU32[tid] = wgU32[tid] | wgU32[tid + 16u]; }
  workgroupBarrier();
  if (tid < 8u) { wgU32[tid] = wgU32[tid] | wgU32[tid + 8u]; }
  workgroupBarrier();
  if (tid < 4u) { wgU32[tid] = wgU32[tid] | wgU32[tid + 4u]; }
  workgroupBarrier();
  if (tid < 2u) { wgU32[tid] = wgU32[tid] | wgU32[tid + 2u]; }
  workgroupBarrier();
  if (tid < 1u) { wgU32[tid] = wgU32[tid] | wgU32[tid + 1u]; }
  workgroupBarrier();
  let res = wgU32[0];
  workgroupBarrier();
  return res;
}

struct ProjResult {
  u: f32,
  v: f32,
  ok: bool,
  dPoint0: vec3f,
  dPoint1: vec3f,
  dParam0: array<f32, 8>,
  dParam1: array<f32, 8>,
};

fn projectOnly(camOff: u32, kind: u32, xc: f32, yc: f32, zc: f32) -> vec3f {
  // Returns vec3f(u_centered, v_centered, ok ? 1.0 : 0.0).
  // Enforces strict orientation-preserving Jacobian guard matching projectWithJacobian.
  if (!(zc > uniforms.depthEps)) {
    return vec3f(0.0, 0.0, 0.0);
  }
  let invZ = 1.0 / zc;
  let a = xc * invZ;
  let b = yc * invZ;
  var mx = a;
  var my = b;
  var fx = 0.0;
  var fy = 0.0;
  var dcx = 0.0;
  var dcy = 0.0;

  if (kind == MODEL_SIMPLE_PINHOLE) {
    fx = sceneParams[camOff];
    if (!(fx > 0.0)) { return vec3f(0.0, 0.0, 0.0); }
    fy = fx;
    dcx = sceneParams[camOff + 1u];
    dcy = sceneParams[camOff + 2u];
  } else if (kind == MODEL_PINHOLE) {
    fx = sceneParams[camOff];
    fy = sceneParams[camOff + 1u];
    if (!(fx > 0.0) || !(fy > 0.0)) { return vec3f(0.0, 0.0, 0.0); }
    dcx = sceneParams[camOff + 2u];
    dcy = sceneParams[camOff + 3u];
  } else if (kind == MODEL_SIMPLE_RADIAL) {
    fx = sceneParams[camOff];
    if (!(fx > 0.0)) { return vec3f(0.0, 0.0, 0.0); }
    fy = fx;
    dcx = sceneParams[camOff + 1u];
    dcy = sceneParams[camOff + 2u];
    let k1 = sceneParams[camOff + 3u];
    let r2 = a * a + b * b;
    let radial = 1.0 + k1 * r2;
    mx = a * radial;
    my = b * radial;
    let j00 = radial + 2.0 * a * a * k1;
    let j01 = 2.0 * a * b * k1;
    let j11 = radial + 2.0 * b * b * k1;
    let det = j00 * j11 - j01 * j01;
    if (!isFiniteF32(mx) || !isFiniteF32(my) || !(det > 0.0) || !(j00 > 0.0) || !(j11 > 0.0)) {
      return vec3f(0.0, 0.0, 0.0);
    }
  } else if (kind == MODEL_RADIAL) {
    fx = sceneParams[camOff];
    if (!(fx > 0.0)) { return vec3f(0.0, 0.0, 0.0); }
    fy = fx;
    dcx = sceneParams[camOff + 1u];
    dcy = sceneParams[camOff + 2u];
    let k1 = sceneParams[camOff + 3u];
    let k2 = sceneParams[camOff + 4u];
    let r2 = a * a + b * b;
    let r4 = r2 * r2;
    let radial = 1.0 + k1 * r2 + k2 * r4;
    let rp = k1 + 2.0 * k2 * r2;
    mx = a * radial;
    my = b * radial;
    let j00 = radial + 2.0 * a * a * rp;
    let j01 = 2.0 * a * b * rp;
    let j11 = radial + 2.0 * b * b * rp;
    let det = j00 * j11 - j01 * j01;
    if (!isFiniteF32(mx) || !isFiniteF32(my) || !(det > 0.0) || !(j00 > 0.0) || !(j11 > 0.0)) {
      return vec3f(0.0, 0.0, 0.0);
    }
  } else if (kind == MODEL_OPENCV) {
    fx = sceneParams[camOff];
    fy = sceneParams[camOff + 1u];
    if (!(fx > 0.0) || !(fy > 0.0)) { return vec3f(0.0, 0.0, 0.0); }
    dcx = sceneParams[camOff + 2u];
    dcy = sceneParams[camOff + 3u];
    let k1 = sceneParams[camOff + 4u];
    let k2 = sceneParams[camOff + 5u];
    let p1 = sceneParams[camOff + 6u];
    let p2 = sceneParams[camOff + 7u];
    let r2 = a * a + b * b;
    let r4 = r2 * r2;
    let radial = 1.0 + k1 * r2 + k2 * r4;
    let rp = k1 + 2.0 * k2 * r2;
    let ab2 = 2.0 * a * b;
    mx = a * radial + p1 * ab2 + p2 * (r2 + 2.0 * a * a);
    my = b * radial + p1 * (r2 + 2.0 * b * b) + p2 * ab2;
    let j00 = radial + 2.0 * a * a * rp + 2.0 * p1 * b + 6.0 * p2 * a;
    let j01 = ab2 * rp + 2.0 * p1 * a + 2.0 * p2 * b;
    let j11 = radial + 2.0 * b * b * rp + 6.0 * p1 * b + 2.0 * p2 * a;
    let det = j00 * j11 - j01 * j01;
    if (!isFiniteF32(mx) || !isFiniteF32(my) || !(det > 0.0) || !(j00 > 0.0) || !(j11 > 0.0)) {
      return vec3f(0.0, 0.0, 0.0);
    }
  } else {
    return vec3f(0.0, 0.0, 0.0);
  }

  let u = fx * mx + dcx;
  let v = fy * my + dcy;
  if (!isFiniteF32(u) || !isFiniteF32(v)) {
    return vec3f(0.0, 0.0, 0.0);
  }
  return vec3f(u, v, 1.0);
}

fn projectWithJacobian(camOff: u32, kind: u32, xc: f32, yc: f32, zc: f32) -> ProjResult {
  var res: ProjResult;
  res.u = 0.0;
  res.v = 0.0;
  res.ok = false;
  res.dPoint0 = vec3f(0.0);
  res.dPoint1 = vec3f(0.0);
  for (var i = 0u; i < 8u; i++) {
    res.dParam0[i] = 0.0;
    res.dParam1[i] = 0.0;
  }

  if (!(zc > uniforms.depthEps)) { return res; }
  let invZ = 1.0 / zc;
  let a = xc * invZ;
  let b = yc * invZ;

  var mx = a;
  var my = b;
  var j00 = 1.0;
  var j01 = 0.0;
  var j10 = 0.0;
  var j11 = 1.0;
  var fx = 0.0;
  var fy = 0.0;
  var dcx = 0.0;
  var dcy = 0.0;
  var numParams = 0u;

  if (kind == MODEL_SIMPLE_PINHOLE) {
    fx = sceneParams[camOff];
    if (!(fx > 0.0)) { return res; }
    fy = fx;
    dcx = sceneParams[camOff + 1u];
    dcy = sceneParams[camOff + 2u];
    numParams = 3u;
    res.dParam0[0] = mx;  res.dParam1[0] = my;
    res.dParam0[1] = 1.0; res.dParam1[1] = 0.0;
    res.dParam0[2] = 0.0; res.dParam1[2] = 1.0;
  } else if (kind == MODEL_PINHOLE) {
    fx = sceneParams[camOff];
    fy = sceneParams[camOff + 1u];
    if (!(fx > 0.0) || !(fy > 0.0)) { return res; }
    dcx = sceneParams[camOff + 2u];
    dcy = sceneParams[camOff + 3u];
    numParams = 4u;
    res.dParam0[0] = mx;  res.dParam1[0] = 0.0;
    res.dParam0[1] = 0.0; res.dParam1[1] = my;
    res.dParam0[2] = 1.0; res.dParam1[2] = 0.0;
    res.dParam0[3] = 0.0; res.dParam1[3] = 1.0;
  } else if (kind == MODEL_SIMPLE_RADIAL) {
    fx = sceneParams[camOff];
    if (!(fx > 0.0)) { return res; }
    fy = fx;
    dcx = sceneParams[camOff + 1u];
    dcy = sceneParams[camOff + 2u];
    let k1 = sceneParams[camOff + 3u];
    let r2 = a * a + b * b;
    let radial = 1.0 + k1 * r2;
    mx = a * radial;
    my = b * radial;
    j00 = radial + 2.0 * a * a * k1;
    j01 = 2.0 * a * b * k1;
    j10 = j01;
    j11 = radial + 2.0 * b * b * k1;
    let det = j00 * j11 - j01 * j01;
    if (!isFiniteF32(mx) || !isFiniteF32(my) || !(det > 0.0) || !(j00 > 0.0) || !(j11 > 0.0)) {
      return res;
    }
    numParams = 4u;
    res.dParam0[0] = mx;          res.dParam1[0] = my;
    res.dParam0[1] = 1.0;         res.dParam1[1] = 0.0;
    res.dParam0[2] = 0.0;         res.dParam1[2] = 1.0;
    res.dParam0[3] = fx * a * r2; res.dParam1[3] = fy * b * r2;
  } else if (kind == MODEL_RADIAL) {
    fx = sceneParams[camOff];
    if (!(fx > 0.0)) { return res; }
    fy = fx;
    dcx = sceneParams[camOff + 1u];
    dcy = sceneParams[camOff + 2u];
    let k1 = sceneParams[camOff + 3u];
    let k2 = sceneParams[camOff + 4u];
    let r2 = a * a + b * b;
    let r4 = r2 * r2;
    let radial = 1.0 + k1 * r2 + k2 * r4;
    let rp = k1 + 2.0 * k2 * r2;
    mx = a * radial;
    my = b * radial;
    j00 = radial + 2.0 * a * a * rp;
    j01 = 2.0 * a * b * rp;
    j10 = j01;
    j11 = radial + 2.0 * b * b * rp;
    let det = j00 * j11 - j01 * j01;
    if (!isFiniteF32(mx) || !isFiniteF32(my) || !(det > 0.0) || !(j00 > 0.0) || !(j11 > 0.0)) {
      return res;
    }
    numParams = 5u;
    res.dParam0[0] = mx;          res.dParam1[0] = my;
    res.dParam0[1] = 1.0;         res.dParam1[1] = 0.0;
    res.dParam0[2] = 0.0;         res.dParam1[2] = 1.0;
    res.dParam0[3] = fx * a * r2; res.dParam1[3] = fy * b * r2;
    res.dParam0[4] = fx * a * r4; res.dParam1[4] = fy * b * r4;
  } else if (kind == MODEL_OPENCV) {
    fx = sceneParams[camOff];
    fy = sceneParams[camOff + 1u];
    if (!(fx > 0.0) || !(fy > 0.0)) { return res; }
    dcx = sceneParams[camOff + 2u];
    dcy = sceneParams[camOff + 3u];
    let k1 = sceneParams[camOff + 4u];
    let k2 = sceneParams[camOff + 5u];
    let p1 = sceneParams[camOff + 6u];
    let p2 = sceneParams[camOff + 7u];
    let r2 = a * a + b * b;
    let r4 = r2 * r2;
    let radial = 1.0 + k1 * r2 + k2 * r4;
    let rp = k1 + 2.0 * k2 * r2;
    let ab2 = 2.0 * a * b;
    mx = a * radial + p1 * ab2 + p2 * (r2 + 2.0 * a * a);
    my = b * radial + p1 * (r2 + 2.0 * b * b) + p2 * ab2;
    j00 = radial + 2.0 * a * a * rp + 2.0 * p1 * b + 6.0 * p2 * a;
    j01 = ab2 * rp + 2.0 * p1 * a + 2.0 * p2 * b;
    j10 = j01;
    j11 = radial + 2.0 * b * b * rp + 6.0 * p1 * b + 2.0 * p2 * a;
    let det = j00 * j11 - j01 * j01;
    if (!isFiniteF32(mx) || !isFiniteF32(my) || !(det > 0.0) || !(j00 > 0.0) || !(j11 > 0.0)) {
      return res;
    }
    numParams = 8u;
    res.dParam0[0] = mx;                        res.dParam1[0] = 0.0;
    res.dParam0[1] = 0.0;                       res.dParam1[1] = my;
    res.dParam0[2] = 1.0;                       res.dParam1[2] = 0.0;
    res.dParam0[3] = 0.0;                       res.dParam1[3] = 1.0;
    res.dParam0[4] = fx * a * r2;               res.dParam1[4] = fy * b * r2;
    res.dParam0[5] = fx * a * r4;               res.dParam1[5] = fy * b * r4;
    res.dParam0[6] = fx * ab2;                  res.dParam1[6] = fy * (r2 + 2.0 * b * b);
    res.dParam0[7] = fx * (r2 + 2.0 * a * a);   res.dParam1[7] = fy * ab2;
  } else {
    return res;
  }

  let u = fx * mx + dcx;
  let v = fy * my + dcy;
  if (!isFiniteF32(u) || !isFiniteF32(v)) { return res; }
  res.u = u;
  res.v = v;

  let fxJ00 = fx * j00;
  let fxJ01 = fx * j01;
  let fyJ10 = fy * j10;
  let fyJ11 = fy * j11;
  let dp0 = vec3f(fxJ00 * invZ, fxJ01 * invZ, -(fxJ00 * a + fxJ01 * b) * invZ);
  let dp1 = vec3f(fyJ10 * invZ, fyJ11 * invZ, -(fyJ10 * a + fyJ11 * b) * invZ);
  if (!isFiniteF32(dp0.x) || !isFiniteF32(dp0.y) || !isFiniteF32(dp0.z) ||
      !isFiniteF32(dp1.x) || !isFiniteF32(dp1.y) || !isFiniteF32(dp1.z)) {
    return res;
  }
  for (var i = 0u; i < numParams; i++) {
    if (!isFiniteF32(res.dParam0[i]) || !isFiniteF32(res.dParam1[i])) {
      return res;
    }
  }
  res.dPoint0 = dp0;
  res.dPoint1 = dp1;
  res.ok = true;
  return res;
}

// ---------------------------------------------------------------------------
// 1. evalObs: per-observation Soft-L1 residual, cost, J_p (32 B), J_y (vec2f)
// Bindings: U0, S1..S4 (r), S5, S7, S11 (rw)  [7 storage buffers]
// ---------------------------------------------------------------------------
@compute @workgroup_size(64)
fn evalObs(
  @builtin(global_invocation_id) gid: vec3u,
  @builtin(local_invocation_id) lid: vec3u,
  @builtin(workgroup_id) wid: vec3u,
) {
  let o = gid.x;
  var localCost = 0.0;
  var localErr = 0.0;
  var localValid = 0.0;

  if (o < uniforms.numObs) {
    let obs = obsStatic[o];
    let imgBase = imgBaseOf(obs.img);
    let camBase = camBaseOf(obs.cam, uniforms.numImages);
    let camKind = bitcast<u32>(entityStatic[camBase]);
    let camNumFree = bitcast<u32>(entityStatic[camBase + 4u]);
    let po = obs.img * IMG_POSE_STRIDE;
    let camOff = uniforms.numImages * IMG_POSE_STRIDE + obs.cam * CAM_PARAM_STRIDE;

    let p = ptXyz[obs.pt].xyz;
    let r0 = vec3f(sceneParams[po], sceneParams[po + 1u], sceneParams[po + 2u]);
    let r1 = vec3f(sceneParams[po + 3u], sceneParams[po + 4u], sceneParams[po + 5u]);
    let r2 = vec3f(sceneParams[po + 6u], sceneParams[po + 7u], sceneParams[po + 8u]);
    let t = vec3f(sceneParams[po + 9u], sceneParams[po + 10u], sceneParams[po + 11u]);

    let rotX = dot(r0, p);
    let rotY = dot(r1, p);
    let rotZ = dot(r2, p);
    let xc = rotX + t.x;
    let yc = rotY + t.y;
    let zc = rotZ + t.z;

    let pr = projectWithJacobian(camOff, camKind, xc, yc, zc);
    var ev: ObsEval;
    ev.jx0 = vec3f(0.0);
    ev.wrx = 0.0;
    ev.jx1 = vec3f(0.0);
    ev.wry = 0.0;

    var obsOk = false;
    if (pr.ok) {
      let rx = pr.u - obs.u;
      let ry = pr.v - obs.v;
      let r = safeNorm2(rx, ry);
      if (isFiniteF32(r)) {
        let s1 = select(sqrt(1.0 + r * r), r, r > 1e4);
        let w = select(1.0 / sqrt(s1), 0.0, !(s1 > 0.0) || !isFiniteF32(s1));
        let wrx = rx * w;
        let wry = ry * w;
        let p0 = pr.dPoint0;
        let p1 = pr.dPoint1;

        let jx0 = vec3f(
          (p0.x * r0.x + p0.y * r1.x + p0.z * r2.x) * w,
          (p0.x * r0.y + p0.y * r1.y + p0.z * r2.y) * w,
          (p0.x * r0.z + p0.y * r1.z + p0.z * r2.z) * w,
        );
        let jx1 = vec3f(
          (p1.x * r0.x + p1.y * r1.x + p1.z * r2.x) * w,
          (p1.x * r0.y + p1.y * r1.y + p1.z * r2.y) * w,
          (p1.x * r0.z + p1.y * r1.z + p1.z * r2.z) * w,
        );

        let finiteOk =
          isFiniteF32(w) && isFiniteF32(wrx) && isFiniteF32(wry) &&
          isFiniteF32(jx0.x) && isFiniteF32(jx0.y) && isFiniteF32(jx0.z) &&
          isFiniteF32(jx1.x) && isFiniteF32(jx1.y) && isFiniteF32(jx1.z) &&
          (dot(jx0, jx0) + dot(jx1, jx1) > 0.0);

        if (finiteOk) {
          ev.jx0 = jx0;
          ev.wrx = wrx;
          ev.jx1 = jx1;
          ev.wry = wry;

          var dPose0: array<f32, 6>;
          var dPose1: array<f32, 6>;
          dPose0[0] = -p0.y * rotZ + p0.z * rotY;
          dPose0[1] =  p0.x * rotZ - p0.z * rotX;
          dPose0[2] = -p0.x * rotY + p0.y * rotX;
          dPose0[3] =  p0.x;
          dPose0[4] =  p0.y;
          dPose0[5] =  p0.z;
          dPose1[0] = -p1.y * rotZ + p1.z * rotY;
          dPose1[1] =  p1.x * rotZ - p1.z * rotX;
          dPose1[2] = -p1.x * rotY + p1.y * rotX;
          dPose1[3] =  p1.x;
          dPose1[4] =  p1.y;
          dPose1[5] =  p1.z;

          var jyFinite = true;
          for (var d = 0u; d < 6u; d++) {
            if (entityStatic[imgBase + d] < 0) { continue; }
            if (!isFiniteF32(dPose0[d] * w) || !isFiniteF32(dPose1[d] * w)) {
              jyFinite = false;
              break;
            }
          }
          if (jyFinite) {
            var localLen = 0u;
            let csrBase = obs.csrStart;
            for (var d = 0u; d < 6u; d++) {
              if (entityStatic[imgBase + d] < 0) { continue; }
              obsJyRW[csrBase + localLen] = vec2f(dPose0[d] * w, dPose1[d] * w);
              localLen += 1u;
            }
            for (var j = 0u; j < camNumFree; j++) {
              let col = bitcast<u32>(entityStatic[camBase + 20u + j]);
              if (entityStatic[camBase + 8u + col] < 0) { continue; }
              obsJyRW[csrBase + localLen] = vec2f(pr.dParam0[col] * w, pr.dParam1[col] * w);
              localLen += 1u;
            }
            localCost = softL1CostNorm(r);
            localErr = r;
            localValid = 1.0;
            obsOk = true;
          }
        }
      }
    }

    if (!obsOk) {
      ev.jx0 = vec3f(0.0);
      ev.wrx = 0.0;
      ev.jx1 = vec3f(0.0);
      ev.wry = 0.0;
      let csrBase = obs.csrStart;
      for (var i = 0u; i < obs.csrLen; i++) {
        obsJyRW[csrBase + i] = vec2f(0.0);
      }
    }

    obsEvalRW[o] = ev;
  }

  let pairSum = wgReduceSumPair(lid.x, localCost, localErr);
  let validSum = wgReduceSum(lid.x, localValid);
  if (lid.x == 0u) {
    wgStats[wid.x] = vec4f(pairSum.x, pairSum.y, 0.0, validSum);
  }
}

// ---------------------------------------------------------------------------
// 2a. reducePoints: deterministic point-grouped V_p (sym 3x3), gX_p, and init obsS
// Bindings: U0, S12 (r), S6 (r), S13 (rw), S9 (rw), S11 (rw)  [5 storage]
// ---------------------------------------------------------------------------
@compute @workgroup_size(64)
fn reducePoints(
  @builtin(global_invocation_id) gid: vec3u,
  @builtin(local_invocation_id) lid: vec3u,
  @builtin(workgroup_id) wid: vec3u,
) {
  let p = gid.x;
  var localMaxGx = 0.0;

  if (p < uniforms.numPts) {
    let start = ptPtr[p];
    let end = ptPtr[p + 1u];

    var v00 = 0.0; var c00 = 0.0;
    var v01 = 0.0; var c01 = 0.0;
    var v02 = 0.0; var c02 = 0.0;
    var v11 = 0.0; var c11 = 0.0;
    var v12 = 0.0; var c12 = 0.0;
    var v22 = 0.0; var c22 = 0.0;
    var gx0 = 0.0; var cg0 = 0.0;
    var gx1 = 0.0; var cg1 = 0.0;
    var gx2 = 0.0; var cg2 = 0.0;

    for (var o = start; o < end; o++) {
      let ev = obsEvalR[o];
      if (!obsIsValid(ev)) {
        obsSRW[o] = vec2f(0.0);
        continue;
      }
      obsSRW[o] = vec2f(ev.wrx, ev.wry);
      let j0 = ev.jx0;
      let j1 = ev.jx1;
      neumaierAdd(&v00, &c00, j0.x * j0.x + j1.x * j1.x);
      neumaierAdd(&v01, &c01, j0.x * j0.y + j1.x * j1.y);
      neumaierAdd(&v02, &c02, j0.x * j0.z + j1.x * j1.z);
      neumaierAdd(&v11, &c11, j0.y * j0.y + j1.y * j1.y);
      neumaierAdd(&v12, &c12, j0.y * j0.z + j1.y * j1.z);
      neumaierAdd(&v22, &c22, j0.z * j0.z + j1.z * j1.z);
      neumaierAdd(&gx0, &cg0, j0.x * ev.wrx + j1.x * ev.wry);
      neumaierAdd(&gx1, &cg1, j0.y * ev.wrx + j1.y * ev.wry);
      neumaierAdd(&gx2, &cg2, j0.z * ev.wrx + j1.z * ev.wry);
    }

    var n: PtNormal;
    n.v00 = v00 + c00;
    n.v01 = v01 + c01;
    n.v02 = v02 + c02;
    n.v11 = v11 + c11;
    n.v12 = v12 + c12;
    n.v22 = v22 + c22;
    n.gx0 = gx0 + cg0;
    n.gx1 = gx1 + cg1;
    n.gx2 = gx2 + cg2;
    n._p0 = 0.0;
    n._p1 = 0.0;
    n._p2 = 0.0;
    ptNormalRW[p] = n;

    localMaxGx = max(abs(n.gx0), max(abs(n.gx1), abs(n.gx2)));
  }

  let maxGx = wgReduceMax(lid.x, localMaxGx);
  if (lid.x == 0u) {
    wgStats[wid.x] = vec4f(0.0, 0.0, maxGx, 0.0);
  }
}

// ---------------------------------------------------------------------------
// 2b. invertPointsAndRhsObs: damp V_p, diagonally equilibrated SPD 3x3 inverse,
//     compute vInvGx, and write obsS[o] = Jx_o * vInvGx for rhsY.
// Bindings: U0, S12 (r), S14 (r), S6 (r), S15 (rw), S9 (rw), S11 (rw)  [6 storage]
// ---------------------------------------------------------------------------
@compute @workgroup_size(64)
fn invertPointsAndRhsObs(
  @builtin(global_invocation_id) gid: vec3u,
  @builtin(local_invocation_id) lid: vec3u,
  @builtin(workgroup_id) wid: vec3u,
) {
  let p = gid.x;
  var singular = 0u;

  if (p < uniforms.numPts) {
    let n = ptNormalR[p];
    let a00 = n.v00 + lmDampDiagonal(n.v00) * uniforms.invRadius;
    let a11 = n.v11 + lmDampDiagonal(n.v11) * uniforms.invRadius;
    let a22 = n.v22 + lmDampDiagonal(n.v22) * uniforms.invRadius;

    var out: PtVinv;
    out.v00 = 0.0; out.v01 = 0.0; out.v02 = 0.0;
    out.v11 = 0.0; out.v12 = 0.0; out.v22 = 0.0;
    out.vgx0 = 0.0; out.vgx1 = 0.0; out.vgx2 = 0.0;
    out.ok = 0.0; out._p0 = 0.0; out._p1 = 0.0;

    if (!(a00 > 0.0) || !(a11 > 0.0) || !(a22 > 0.0) ||
        !isFiniteF32(a00) || !isFiniteF32(a11) || !isFiniteF32(a22)) {
      singular = 1u;
    } else {
      // Diagonal equilibration prevents f32 underflow/overflow in cofactor det.
      let s0 = 1.0 / sqrt(a00);
      let s1 = 1.0 / sqrt(a11);
      let s2 = 1.0 / sqrt(a22);
      let b01 = n.v01 * s0 * s1;
      let b02 = n.v02 * s0 * s2;
      let b12 = n.v12 * s1 * s2;

      let c00 = 1.0 - b12 * b12;
      let c01 = -(b01 - b12 * b02);
      let c02 = b01 * b12 - b02;
      let c11 = 1.0 - b02 * b02;
      let c12 = -(b12 - b01 * b02);
      let c22 = 1.0 - b01 * b01;
      let det = c00 + b01 * c01 + b02 * c02;

      // Strict SPD check matching CPU invertSym3x3: det > tol and positive diagonal cofactors.
      if (!isFiniteF32(det) || !(det > 1e-12) || !(c00 > 0.0) || !(c11 > 0.0) || !(c22 > 0.0)) {
        singular = 1u;
      } else {
        let invDet = 1.0 / det;
        let i00 = c00 * invDet * s0 * s0;
        let i01 = c01 * invDet * s0 * s1;
        let i02 = c02 * invDet * s0 * s2;
        let i11 = c11 * invDet * s1 * s1;
        let i12 = c12 * invDet * s1 * s2;
        let i22 = c22 * invDet * s2 * s2;
        let vgx0 = i00 * n.gx0 + i01 * n.gx1 + i02 * n.gx2;
        let vgx1 = i01 * n.gx0 + i11 * n.gx1 + i12 * n.gx2;
        let vgx2 = i02 * n.gx0 + i12 * n.gx1 + i22 * n.gx2;
        if (!isFiniteF32(i00) || !isFiniteF32(i01) || !isFiniteF32(i02) ||
            !isFiniteF32(i11) || !isFiniteF32(i12) || !isFiniteF32(i22) ||
            !isFiniteF32(vgx0) || !isFiniteF32(vgx1) || !isFiniteF32(vgx2)) {
          singular = 1u;
        } else {
          out.v00 = i00; out.v01 = i01; out.v02 = i02;
          out.v11 = i11; out.v12 = i12; out.v22 = i22;
          out.vgx0 = vgx0;
          out.vgx1 = vgx1;
          out.vgx2 = vgx2;
          out.ok = 1.0;

          let start = ptPtr[p];
          let end = ptPtr[p + 1u];
          let vg = vec3f(vgx0, vgx1, vgx2);
          for (var o = start; o < end; o++) {
            let ev = obsEvalR[o];
            if (!obsIsValid(ev)) {
              obsSRW[o] = vec2f(0.0);
            } else {
              obsSRW[o] = vec2f(dot(ev.jx0, vg), dot(ev.jx1, vg));
            }
          }
        }
      }
    }
    ptVinvRW[p] = out;
  }

  let anySingular = wgReduceOrU32(lid.x, singular);
  if (lid.x == 0u) {
    wgStats[wid.x] = vec4f(0.0, 0.0, 0.0, f32(anySingular));
  }
}

// ---------------------------------------------------------------------------
// 3a. buildPoseBlocks: 1 workgroup per image -> diagY (LM damping diagonal)
//     Shared-memory tree reduction: 7 barriers total (strictly uniform).
// Bindings: U0, S2, S17, S1, S8 (r), S23 (rw)  [5 storage]
// ---------------------------------------------------------------------------
@compute @workgroup_size(64)
fn buildPoseBlocks(
  @builtin(workgroup_id) wid: vec3u,
  @builtin(local_invocation_id) lid: vec3u,
) {
  let imgIdx = wid.x;
  let tid = lid.x;
  let validImg = imgIdx < uniforms.numImages;
  var k = 0u;
  var obsStart = 0u;
  var obsEnd = 0u;
  var pStart = 0u;
  if (validImg) {
    let ib = imgBaseOf(imgIdx);
    k = min(bitcast<u32>(entityStatic[ib + 9u]), MAX_POSE_FREE);
    obsStart = bitcast<u32>(entityStatic[ib + 6u]);
    obsEnd = bitcast<u32>(entityStatic[ib + 7u]);
    if (k > 0u) {
      pStart = u32(entityStatic[ib + 8u]);
    }
  }
  let isActive = validImg && (k > 0u);

  var diag: array<f32, MAX_POSE_FREE>;
  var comp: array<f32, MAX_POSE_FREE>;
  for (var i = 0u; i < MAX_POSE_FREE; i++) {
    diag[i] = 0.0;
    comp[i] = 0.0;
  }

  if (isActive) {
    for (var idx = obsStart + tid; idx < obsEnd; idx += WG_SIZE) {
      let o = imgObsList[idx];
      let csrBase = obsStatic[o].csrStart;
      for (var i = 0u; i < k; i++) {
        let e = obsJyR[csrBase + i];
        neumaierAdd(&diag[i], &comp[i], e.x * e.x + e.y * e.y);
      }
    }
  }

  let base = tid * 8u;
  for (var i = 0u; i < MAX_POSE_FREE; i++) {
    wgVec[base + i] = diag[i] + comp[i];
  }
  workgroupBarrier();
  if (tid < 32u) {
    let d = tid * 8u;
    let s = (tid + 32u) * 8u;
    for (var j = 0u; j < MAX_POSE_FREE; j++) { wgVec[d + j] += wgVec[s + j]; }
  }
  workgroupBarrier();
  if (tid < 16u) {
    let d = tid * 8u;
    let s = (tid + 16u) * 8u;
    for (var j = 0u; j < MAX_POSE_FREE; j++) { wgVec[d + j] += wgVec[s + j]; }
  }
  workgroupBarrier();
  if (tid < 8u) {
    let d = tid * 8u;
    let s = (tid + 8u) * 8u;
    for (var j = 0u; j < MAX_POSE_FREE; j++) { wgVec[d + j] += wgVec[s + j]; }
  }
  workgroupBarrier();
  if (tid < 4u) {
    let d = tid * 8u;
    let s = (tid + 4u) * 8u;
    for (var j = 0u; j < MAX_POSE_FREE; j++) { wgVec[d + j] += wgVec[s + j]; }
  }
  workgroupBarrier();
  if (tid < 2u) {
    let d = tid * 8u;
    let s = (tid + 2u) * 8u;
    for (var j = 0u; j < MAX_POSE_FREE; j++) { wgVec[d + j] += wgVec[s + j]; }
  }
  workgroupBarrier();
  if (tid < 1u) {
    let d = tid * 8u;
    let s = (tid + 1u) * 8u;
    for (var j = 0u; j < MAX_POSE_FREE; j++) { wgVec[d + j] += wgVec[s + j]; }
  }
  workgroupBarrier();
  if (tid == 0u && isActive) {
    for (var j = 0u; j < k; j++) {
      diagY[pStart + j] = wgVec[j];
    }
  }
}

// ---------------------------------------------------------------------------
// 3b. buildPoseSchurBlocks: 1 WG per image -> exact Schur-Jacobi pose blocks
//     S_ii - D_y,i = U_ii - sum_p W_ip V_p^-1 W_ip^T (unique image per point!).
//     Shared-memory tree reduction: 7 barriers total (vs 88).
// Bindings: U0, S2, S17, S1, S6, S8, S16 (r), S22 (rw)  [7 storage]
// ---------------------------------------------------------------------------
@compute @workgroup_size(64)
fn buildPoseSchurBlocks(
  @builtin(workgroup_id) wid: vec3u,
  @builtin(local_invocation_id) lid: vec3u,
) {
  let imgIdx = wid.x;
  let tid = lid.x;
  let validImg = imgIdx < uniforms.numImages;
  var k = 0u;
  var obsStart = 0u;
  var obsEnd = 0u;
  var blockOff = 0u;
  if (validImg) {
    let ib = imgBaseOf(imgIdx);
    k = min(bitcast<u32>(entityStatic[ib + 9u]), MAX_POSE_FREE);
    obsStart = bitcast<u32>(entityStatic[ib + 6u]);
    obsEnd = bitcast<u32>(entityStatic[ib + 7u]);
    blockOff = bitcast<u32>(entityStatic[ib + 10u]);
  }
  let isActive = validImg && (k > 0u);

  var tri: array<f32, MAX_POSE_TRI>;
  var comp: array<f32, MAX_POSE_TRI>;
  for (var t = 0u; t < MAX_POSE_TRI; t++) {
    tri[t] = 0.0;
    comp[t] = 0.0;
  }

  if (isActive) {
    for (var idx = obsStart + tid; idx < obsEnd; idx += WG_SIZE) {
      let o = imgObsList[idx];
      let ev = obsEvalR[o];
      if (!obsIsValid(ev)) { continue; }
      let obs = obsStatic[o];
      let csrBase = obs.csrStart;
      let jx0 = ev.jx0;
      let jx1 = ev.jx1;
      let vi = ptVinvR[obs.pt];

      var j0: array<f32, MAX_POSE_FREE>;
      var j1: array<f32, MAX_POSE_FREE>;
      var w0: array<f32, MAX_POSE_FREE>;
      var w1: array<f32, MAX_POSE_FREE>;
      var w2: array<f32, MAX_POSE_FREE>;
      var tv0: array<f32, MAX_POSE_FREE>;
      var tv1: array<f32, MAX_POSE_FREE>;
      var tv2: array<f32, MAX_POSE_FREE>;
      for (var i = 0u; i < k; i++) {
        let e = obsJyR[csrBase + i];
        j0[i] = e.x;
        j1[i] = e.y;
        let wi0 = e.x * jx0.x + e.y * jx1.x;
        let wi1 = e.x * jx0.y + e.y * jx1.y;
        let wi2 = e.x * jx0.z + e.y * jx1.z;
        w0[i] = wi0;
        w1[i] = wi1;
        w2[i] = wi2;
        tv0[i] = vi.v00 * wi0 + vi.v01 * wi1 + vi.v02 * wi2;
        tv1[i] = vi.v01 * wi0 + vi.v11 * wi1 + vi.v12 * wi2;
        tv2[i] = vi.v02 * wi0 + vi.v12 * wi1 + vi.v22 * wi2;
      }

      var tIdx = 0u;
      for (var j = 0u; j < k; j++) {
        let jx = j0[j];
        let jy = j1[j];
        let tj0 = tv0[j];
        let tj1 = tv1[j];
        let tj2 = tv2[j];
        for (var i = 0u; i <= j; i++) {
          let x = (j0[i] * jx + j1[i] * jy) - (w0[i] * tj0 + w1[i] * tj1 + w2[i] * tj2);
          neumaierAdd(&tri[tIdx], &comp[tIdx], x);
          tIdx += 1u;
        }
      }
    }
  }

  let base = tid * MAX_POSE_TRI;
  for (var t = 0u; t < MAX_POSE_TRI; t++) {
    wgTri[base + t] = tri[t] + comp[t];
  }
  workgroupBarrier();
  if (tid < 32u) {
    let d = tid * MAX_POSE_TRI;
    let s = (tid + 32u) * MAX_POSE_TRI;
    for (var t = 0u; t < MAX_POSE_TRI; t++) { wgTri[d + t] += wgTri[s + t]; }
  }
  workgroupBarrier();
  if (tid < 16u) {
    let d = tid * MAX_POSE_TRI;
    let s = (tid + 16u) * MAX_POSE_TRI;
    for (var t = 0u; t < MAX_POSE_TRI; t++) { wgTri[d + t] += wgTri[s + t]; }
  }
  workgroupBarrier();
  if (tid < 8u) {
    let d = tid * MAX_POSE_TRI;
    let s = (tid + 8u) * MAX_POSE_TRI;
    for (var t = 0u; t < MAX_POSE_TRI; t++) { wgTri[d + t] += wgTri[s + t]; }
  }
  workgroupBarrier();
  if (tid < 4u) {
    let d = tid * MAX_POSE_TRI;
    let s = (tid + 4u) * MAX_POSE_TRI;
    for (var t = 0u; t < MAX_POSE_TRI; t++) { wgTri[d + t] += wgTri[s + t]; }
  }
  workgroupBarrier();
  if (tid < 2u) {
    let d = tid * MAX_POSE_TRI;
    let s = (tid + 2u) * MAX_POSE_TRI;
    for (var t = 0u; t < MAX_POSE_TRI; t++) { wgTri[d + t] += wgTri[s + t]; }
  }
  workgroupBarrier();
  if (tid < 1u) {
    let d = tid * MAX_POSE_TRI;
    let s = (tid + 1u) * MAX_POSE_TRI;
    for (var t = 0u; t < MAX_POSE_TRI; t++) { wgTri[d + t] += wgTri[s + t]; }
  }
  workgroupBarrier();
  if (tid == 0u && isActive) {
    var tIdx = 0u;
    for (var j = 0u; j < k; j++) {
      let rowOff = blockOff + j * k;
      for (var i = 0u; i <= j; i++) {
        poseBlocks[rowOff + i] = wgTri[tIdx];
        tIdx += 1u;
      }
    }
  }
}

// ---------------------------------------------------------------------------
// 3c. buildCamBlocksChunked: 1 workgroup per cam chunk -> partial lower-tri
//     Shared-memory tree reduction: 7 barriers total (vs 144).
// Bindings: U0, S19, S2, S18, S1, S8 (r), S26 (rw)  [6 storage]
// ---------------------------------------------------------------------------
@compute @workgroup_size(64)
fn buildCamBlocksChunked(
  @builtin(workgroup_id) wid: vec3u,
  @builtin(local_invocation_id) lid: vec3u,
) {
  let chIdx = wid.x;
  let tid = lid.x;
  let validCh = chIdx < uniforms.numCamChunks;
  var cLen = 0u;
  var chStart = 0u;
  var chEnd = 0u;
  var outOff = 0u;
  if (validCh) {
    let ch = camChunks[chIdx];
    let cb = camBaseOf(ch.x, uniforms.numImages);
    cLen = min(bitcast<u32>(entityStatic[cb + 4u]), MAX_CAM_FREE);
    chStart = ch.y;
    chEnd = ch.z;
    outOff = ch.w * CAM_BLOCK_STRIDE;
  }
  let isActive = validCh && (cLen > 0u);

  var tri: array<f32, CAM_BLOCK_STRIDE>;
  var comp: array<f32, CAM_BLOCK_STRIDE>;
  for (var t = 0u; t < CAM_BLOCK_STRIDE; t++) {
    tri[t] = 0.0;
    comp[t] = 0.0;
  }

  if (isActive) {
    for (var idx = chStart + tid; idx < chEnd; idx += WG_SIZE) {
      let o = camObsList[idx];
      let obs = obsStatic[o];
      let pLen = bitcast<u32>(entityStatic[imgBaseOf(obs.img) + 9u]);
      let cBase = obs.csrStart + pLen;
      var j0: array<f32, MAX_CAM_FREE>;
      var j1: array<f32, MAX_CAM_FREE>;
      for (var i = 0u; i < cLen; i++) {
        let e = obsJyR[cBase + i];
        j0[i] = e.x;
        j1[i] = e.y;
      }
      var tIdx = 0u;
      for (var j = 0u; j < cLen; j++) {
        let jx = j0[j];
        let jy = j1[j];
        for (var i = 0u; i <= j; i++) {
          neumaierAdd(&tri[tIdx], &comp[tIdx], j0[i] * jx + j1[i] * jy);
          tIdx += 1u;
        }
      }
    }
  }

  let base = tid * CAM_BLOCK_STRIDE;
  for (var t = 0u; t < CAM_BLOCK_STRIDE; t++) {
    wgTri[base + t] = tri[t] + comp[t];
  }
  workgroupBarrier();
  if (tid < 32u) {
    let d = tid * CAM_BLOCK_STRIDE;
    let s = (tid + 32u) * CAM_BLOCK_STRIDE;
    for (var t = 0u; t < CAM_BLOCK_STRIDE; t++) { wgTri[d + t] += wgTri[s + t]; }
  }
  workgroupBarrier();
  if (tid < 16u) {
    let d = tid * CAM_BLOCK_STRIDE;
    let s = (tid + 16u) * CAM_BLOCK_STRIDE;
    for (var t = 0u; t < CAM_BLOCK_STRIDE; t++) { wgTri[d + t] += wgTri[s + t]; }
  }
  workgroupBarrier();
  if (tid < 8u) {
    let d = tid * CAM_BLOCK_STRIDE;
    let s = (tid + 8u) * CAM_BLOCK_STRIDE;
    for (var t = 0u; t < CAM_BLOCK_STRIDE; t++) { wgTri[d + t] += wgTri[s + t]; }
  }
  workgroupBarrier();
  if (tid < 4u) {
    let d = tid * CAM_BLOCK_STRIDE;
    let s = (tid + 4u) * CAM_BLOCK_STRIDE;
    for (var t = 0u; t < CAM_BLOCK_STRIDE; t++) { wgTri[d + t] += wgTri[s + t]; }
  }
  workgroupBarrier();
  if (tid < 2u) {
    let d = tid * CAM_BLOCK_STRIDE;
    let s = (tid + 2u) * CAM_BLOCK_STRIDE;
    for (var t = 0u; t < CAM_BLOCK_STRIDE; t++) { wgTri[d + t] += wgTri[s + t]; }
  }
  workgroupBarrier();
  if (tid < 1u) {
    let d = tid * CAM_BLOCK_STRIDE;
    let s = (tid + 1u) * CAM_BLOCK_STRIDE;
    for (var t = 0u; t < CAM_BLOCK_STRIDE; t++) { wgTri[d + t] += wgTri[s + t]; }
  }
  workgroupBarrier();
  let cTri = (cLen * (cLen + 1u)) >> 1u;
  if (tid == 0u && isActive) {
    for (var t = 0u; t < cTri; t++) {
      camBlockPartials[outOff + t] = wgTri[t];
    }
  }
}

// ---------------------------------------------------------------------------
// 4a. reducePoses: 1 WG per image -> outY[poseStart..+k] = sum Jy^T * obsS
//     Reads split 8 B obsS + 8 B obsJyR; unrolled 7 barriers (strictly uniform).
// Bindings: U0, S2, S17, S1, S10, S8 (r), S20 (rw)  [6 storage]
// ---------------------------------------------------------------------------
@compute @workgroup_size(64)
fn reducePoses(
  @builtin(workgroup_id) wid: vec3u,
  @builtin(local_invocation_id) lid: vec3u,
) {
  let imgIdx = wid.x;
  let tid = lid.x;
  let validImg = imgIdx < uniforms.numImages;
  var k = 0u;
  var obsStart = 0u;
  var obsEnd = 0u;
  var pStart = 0u;
  if (validImg) {
    let ib = imgBaseOf(imgIdx);
    k = min(bitcast<u32>(entityStatic[ib + 9u]), MAX_POSE_FREE);
    obsStart = bitcast<u32>(entityStatic[ib + 6u]);
    obsEnd = bitcast<u32>(entityStatic[ib + 7u]);
    if (k > 0u) {
      pStart = u32(entityStatic[ib + 8u]);
    }
  }
  let isActive = validImg && (k > 0u);

  var acc: array<f32, MAX_POSE_FREE>;
  var comp: array<f32, MAX_POSE_FREE>;
  for (var i = 0u; i < MAX_POSE_FREE; i++) {
    acc[i] = 0.0;
    comp[i] = 0.0;
  }

  if (isActive) {
    for (var idx = obsStart + tid; idx < obsEnd; idx += WG_SIZE) {
      let o = imgObsList[idx];
      let sv = obsSR[o];
      if (sv.x == 0.0 && sv.y == 0.0) { continue; }
      let csrBase = obsStatic[o].csrStart;
      for (var i = 0u; i < k; i++) {
        let e = obsJyR[csrBase + i];
        neumaierAdd(&acc[i], &comp[i], e.x * sv.x + e.y * sv.y);
      }
    }
  }

  let base = tid * 8u;
  wgVec[base + 0u] = acc[0] + comp[0];
  wgVec[base + 1u] = acc[1] + comp[1];
  wgVec[base + 2u] = acc[2] + comp[2];
  wgVec[base + 3u] = acc[3] + comp[3];
  wgVec[base + 4u] = acc[4] + comp[4];
  wgVec[base + 5u] = acc[5] + comp[5];
  workgroupBarrier();
  if (tid < 32u) {
    let dst = tid * 8u;
    let src = (tid + 32u) * 8u;
    for (var j = 0u; j < 6u; j++) { wgVec[dst + j] += wgVec[src + j]; }
  }
  workgroupBarrier();
  if (tid < 16u) {
    let dst = tid * 8u;
    let src = (tid + 16u) * 8u;
    for (var j = 0u; j < 6u; j++) { wgVec[dst + j] += wgVec[src + j]; }
  }
  workgroupBarrier();
  if (tid < 8u) {
    let dst = tid * 8u;
    let src = (tid + 8u) * 8u;
    for (var j = 0u; j < 6u; j++) { wgVec[dst + j] += wgVec[src + j]; }
  }
  workgroupBarrier();
  if (tid < 4u) {
    let dst = tid * 8u;
    let src = (tid + 4u) * 8u;
    for (var j = 0u; j < 6u; j++) { wgVec[dst + j] += wgVec[src + j]; }
  }
  workgroupBarrier();
  if (tid < 2u) {
    let dst = tid * 8u;
    let src = (tid + 2u) * 8u;
    for (var j = 0u; j < 6u; j++) { wgVec[dst + j] += wgVec[src + j]; }
  }
  workgroupBarrier();
  if (tid < 1u) {
    let dst = tid * 8u;
    let src = (tid + 1u) * 8u;
    for (var j = 0u; j < 6u; j++) { wgVec[dst + j] += wgVec[src + j]; }
  }
  workgroupBarrier();
  if (tid == 0u && isActive) {
    for (var j = 0u; j < k; j++) {
      outY[pStart + j] = wgVec[j];
    }
  }
}

// ---------------------------------------------------------------------------
// 4b. reduceCamsChunked: 1 WG per cam chunk -> camPartials[outOff*8+i]
//     Reads split 8 B obsS + 8 B obsJyR; unrolled 7 barriers (strictly uniform).
// Bindings: U0, S19, S18, S2, S1, S10, S8 (r), S24 (rw)  [7 storage]
// ---------------------------------------------------------------------------
@compute @workgroup_size(64)
fn reduceCamsChunked(
  @builtin(workgroup_id) wid: vec3u,
  @builtin(local_invocation_id) lid: vec3u,
) {
  let chIdx = wid.x;
  let tid = lid.x;
  let validCh = chIdx < uniforms.numCamChunks;
  var cLen = 0u;
  var chStart = 0u;
  var chEnd = 0u;
  var outOff = 0u;
  if (validCh) {
    let ch = camChunks[chIdx];
    let cb = camBaseOf(ch.x, uniforms.numImages);
    cLen = min(bitcast<u32>(entityStatic[cb + 4u]), MAX_CAM_FREE);
    chStart = ch.y;
    chEnd = ch.z;
    outOff = ch.w * MAX_CAM_FREE;
  }
  let isActive = validCh && (cLen > 0u);

  var acc: array<f32, MAX_CAM_FREE>;
  var comp: array<f32, MAX_CAM_FREE>;
  for (var i = 0u; i < MAX_CAM_FREE; i++) {
    acc[i] = 0.0;
    comp[i] = 0.0;
  }

  if (isActive) {
    for (var idx = chStart + tid; idx < chEnd; idx += WG_SIZE) {
      let o = camObsList[idx];
      let sv = obsSR[o];
      if (sv.x == 0.0 && sv.y == 0.0) { continue; }
      let obs = obsStatic[o];
      let pLen = bitcast<u32>(entityStatic[imgBaseOf(obs.img) + 9u]);
      let cBase = obs.csrStart + pLen;
      for (var i = 0u; i < cLen; i++) {
        let e = obsJyR[cBase + i];
        neumaierAdd(&acc[i], &comp[i], e.x * sv.x + e.y * sv.y);
      }
    }
  }

  let base = tid * 8u;
  wgVec[base + 0u] = acc[0] + comp[0];
  wgVec[base + 1u] = acc[1] + comp[1];
  wgVec[base + 2u] = acc[2] + comp[2];
  wgVec[base + 3u] = acc[3] + comp[3];
  wgVec[base + 4u] = acc[4] + comp[4];
  wgVec[base + 5u] = acc[5] + comp[5];
  wgVec[base + 6u] = acc[6] + comp[6];
  wgVec[base + 7u] = acc[7] + comp[7];
  workgroupBarrier();
  if (tid < 32u) {
    let dst = tid * 8u;
    let src = (tid + 32u) * 8u;
    for (var j = 0u; j < 8u; j++) { wgVec[dst + j] += wgVec[src + j]; }
  }
  workgroupBarrier();
  if (tid < 16u) {
    let dst = tid * 8u;
    let src = (tid + 16u) * 8u;
    for (var j = 0u; j < 8u; j++) { wgVec[dst + j] += wgVec[src + j]; }
  }
  workgroupBarrier();
  if (tid < 8u) {
    let dst = tid * 8u;
    let src = (tid + 8u) * 8u;
    for (var j = 0u; j < 8u; j++) { wgVec[dst + j] += wgVec[src + j]; }
  }
  workgroupBarrier();
  if (tid < 4u) {
    let dst = tid * 8u;
    let src = (tid + 4u) * 8u;
    for (var j = 0u; j < 8u; j++) { wgVec[dst + j] += wgVec[src + j]; }
  }
  workgroupBarrier();
  if (tid < 2u) {
    let dst = tid * 8u;
    let src = (tid + 2u) * 8u;
    for (var j = 0u; j < 8u; j++) { wgVec[dst + j] += wgVec[src + j]; }
  }
  workgroupBarrier();
  if (tid < 1u) {
    let dst = tid * 8u;
    let src = (tid + 1u) * 8u;
    for (var j = 0u; j < 8u; j++) { wgVec[dst + j] += wgVec[src + j]; }
  }
  workgroupBarrier();
  if (tid == 0u && isActive) {
    for (var j = 0u; j < cLen; j++) {
      camPartials[outOff + j] = wgVec[j];
    }
  }
}

// ---------------------------------------------------------------------------
// 5. schurMatVecPoints: 1 thread per point -> obsS = Jy*inY - Jx*Vinv*b
// Bindings: U0, S12, S1, S2, S8, S6, S16, S27 (r), S9 (rw)  [8 storage]
// ---------------------------------------------------------------------------
@compute @workgroup_size(64)
fn schurMatVecPoints(@builtin(global_invocation_id) gid: vec3u) {
  let p = gid.x;
  if (p >= uniforms.numPts) { return; }

  let start = ptPtr[p];
  let end = ptPtr[p + 1u];
  var b = vec3f(0.0);

  for (var o = start; o < end; o++) {
    let ev = obsEvalR[o];
    if (!obsIsValid(ev)) {
      obsSRW[o] = vec2f(0.0);
      continue;
    }
    let obs = obsStatic[o];
    let ib = imgBaseOf(obs.img);
    let pLen = bitcast<u32>(entityStatic[ib + 9u]);
    let cb = camBaseOf(obs.cam, uniforms.numImages);
    let cLen = bitcast<u32>(entityStatic[cb + 4u]);
    let csrBase = obs.csrStart;
    var jv0 = 0.0;
    var jv1 = 0.0;
    if (pLen > 0u) {
      let pStart = u32(entityStatic[ib + 8u]);
      for (var i = 0u; i < pLen; i++) {
        let e = obsJyR[csrBase + i];
        let vi = inY[pStart + i];
        jv0 += e.x * vi;
        jv1 += e.y * vi;
      }
    }
    if (cLen > 0u) {
      let cStart = u32(entityStatic[cb + 5u]);
      let cBase = csrBase + pLen;
      for (var j = 0u; j < cLen; j++) {
        let e = obsJyR[cBase + j];
        let vi = inY[cStart + j];
        jv0 += e.x * vi;
        jv1 += e.y * vi;
      }
    }
    obsSRW[o] = vec2f(jv0, jv1);
    b += ev.jx0 * jv0 + ev.jx1 * jv1;
  }

  let vi = ptVinvR[p];
  let t = vec3f(
    vi.v00 * b.x + vi.v01 * b.y + vi.v02 * b.z,
    vi.v01 * b.x + vi.v11 * b.y + vi.v12 * b.z,
    vi.v02 * b.x + vi.v12 * b.y + vi.v22 * b.z,
  );

  for (var o = start; o < end; o++) {
    let ev = obsEvalR[o];
    if (!obsIsValid(ev)) { continue; }
    let cur = obsSRW[o];
    obsSRW[o] = vec2f(cur.x - dot(ev.jx0, t), cur.y - dot(ev.jx1, t));
  }
}

// ---------------------------------------------------------------------------
// 6. backSubstituteX: reads pcgXRZR[i].x * uniforms.pcgScale directly (no inY upload).
//    Stores finiteness validity in deltaXRW[p].w (1.0 valid, 0.0 bad).
// Bindings: U0, S12, S1, S2, S8, S6, S16, S35 (r), S29 (rw)  [8 storage]
// ---------------------------------------------------------------------------
@compute @workgroup_size(64)
fn backSubstituteX(@builtin(global_invocation_id) gid: vec3u) {
  let p = gid.x;
  if (p >= uniforms.numPts) { return; }

  let start = ptPtr[p];
  let end = ptPtr[p + 1u];
  let scale = uniforms.pcgScale;
  var wt0 = 0.0;
  var wt1 = 0.0;
  var wt2 = 0.0;

  for (var o = start; o < end; o++) {
    let ev = obsEvalR[o];
    if (!obsIsValid(ev)) { continue; }
    let obs = obsStatic[o];
    let ib = imgBaseOf(obs.img);
    let pLen = bitcast<u32>(entityStatic[ib + 9u]);
    let cb = camBaseOf(obs.cam, uniforms.numImages);
    let cLen = bitcast<u32>(entityStatic[cb + 4u]);
    let csrBase = obs.csrStart;
    var jv0 = 0.0;
    var jv1 = 0.0;
    if (pLen > 0u) {
      let pStart = u32(entityStatic[ib + 8u]);
      for (var i = 0u; i < pLen; i++) {
        let e = obsJyR[csrBase + i];
        let dyi = pcgXRZR[pStart + i].x * scale;
        jv0 += e.x * dyi;
        jv1 += e.y * dyi;
      }
    }
    if (cLen > 0u) {
      let cStart = u32(entityStatic[cb + 5u]);
      let cBase = csrBase + pLen;
      for (var j = 0u; j < cLen; j++) {
        let e = obsJyR[cBase + j];
        let dyi = pcgXRZR[cStart + j].x * scale;
        jv0 += e.x * dyi;
        jv1 += e.y * dyi;
      }
    }
    wt0 += ev.jx0.x * jv0 + ev.jx1.x * jv1;
    wt1 += ev.jx0.y * jv0 + ev.jx1.y * jv1;
    wt2 += ev.jx0.z * jv0 + ev.jx1.z * jv1;
  }

  let vi = ptVinvR[p];
  let dx0 = -vi.vgx0 - (vi.v00 * wt0 + vi.v01 * wt1 + vi.v02 * wt2);
  let dx1 = -vi.vgx1 - (vi.v01 * wt0 + vi.v11 * wt1 + vi.v12 * wt2);
  let dx2 = -vi.vgx2 - (vi.v02 * wt0 + vi.v12 * wt1 + vi.v22 * wt2);
  if (!isFiniteF32(dx0) || !isFiniteF32(dx1) || !isFiniteF32(dx2)) {
    deltaXRW[p] = vec4f(0.0, 0.0, 0.0, 0.0);
  } else {
    deltaXRW[p] = vec4f(dx0, dx1, dx2, 1.0);
  }
}

// ---------------------------------------------------------------------------
// 7. evalModelChange: predicted decrease -(r^T J d + 0.5 ||J d||^2).
//    Reads pcgXRZR[i].x * uniforms.pcgScale directly; propagates dxBad via wgStats.w.
// Bindings: U0, S1, S2, S6, S8, S30, S35 (r), S11 (rw)  [7 storage]
// ---------------------------------------------------------------------------
@compute @workgroup_size(64)
fn evalModelChange(
  @builtin(global_invocation_id) gid: vec3u,
  @builtin(local_invocation_id) lid: vec3u,
  @builtin(workgroup_id) wid: vec3u,
) {
  let o = gid.x;
  var rJd = 0.0;
  var jdSq = 0.0;
  var bad = 0u;

  if (o < uniforms.numObs) {
    let obs = obsStatic[o];
    let dx4 = deltaXR[obs.pt];
    if (dx4.w < 0.5) {
      bad = 1u;
    } else {
      let ev = obsEvalR[o];
      if (obsIsValid(ev)) {
        let scale = uniforms.pcgScale;
        var jd0 = dot(ev.jx0, dx4.xyz);
        var jd1 = dot(ev.jx1, dx4.xyz);
        let ib = imgBaseOf(obs.img);
        let pLen = bitcast<u32>(entityStatic[ib + 9u]);
        let cb = camBaseOf(obs.cam, uniforms.numImages);
        let cLen = bitcast<u32>(entityStatic[cb + 4u]);
        let csrBase = obs.csrStart;
        if (pLen > 0u) {
          let pStart = u32(entityStatic[ib + 8u]);
          for (var i = 0u; i < pLen; i++) {
            let e = obsJyR[csrBase + i];
            let dyi = pcgXRZR[pStart + i].x * scale;
            jd0 += e.x * dyi;
            jd1 += e.y * dyi;
          }
        }
        if (cLen > 0u) {
          let cStart = u32(entityStatic[cb + 5u]);
          let cBase = csrBase + pLen;
          for (var j = 0u; j < cLen; j++) {
            let e = obsJyR[cBase + j];
            let dyi = pcgXRZR[cStart + j].x * scale;
            jd0 += e.x * dyi;
            jd1 += e.y * dyi;
          }
        }
        rJd = ev.wrx * jd0 + ev.wry * jd1;
        jdSq = jd0 * jd0 + jd1 * jd1;
      }
    }
  }

  let pairSum = wgReduceSumPair(lid.x, rJd, jdSq);
  let anyBad = wgReduceOrU32(lid.x, bad);
  if (lid.x == 0u) {
    wgStats[wid.x] = vec4f(pairSum.x, pairSum.y, 0.0, f32(anyBad));
  }
}

// ---------------------------------------------------------------------------
// 8. evalTrialCost: Soft-L1 cost & validity strictly over active obsIsValid set.
// Bindings: U0, S1, S2, S3, S4, S30, S6 (r), S11 (rw)  [7 storage]
// ---------------------------------------------------------------------------
@compute @workgroup_size(64)
fn evalTrialCost(
  @builtin(global_invocation_id) gid: vec3u,
  @builtin(local_invocation_id) lid: vec3u,
  @builtin(workgroup_id) wid: vec3u,
) {
  let o = gid.x;
  var localCost = 0.0;
  var invalid = 0u;

  if (o < uniforms.numObs) {
    if (obsIsValid(obsEvalR[o])) {
      let obs = obsStatic[o];
      let camKind = bitcast<u32>(entityStatic[camBaseOf(obs.cam, uniforms.numImages)]);
      let po = obs.img * IMG_POSE_STRIDE;
      let camOff = uniforms.numImages * IMG_POSE_STRIDE + obs.cam * CAM_PARAM_STRIDE;

      let p = ptXyz[obs.pt].xyz + deltaXR[obs.pt].xyz;
      let r0 = vec3f(sceneParams[po], sceneParams[po + 1u], sceneParams[po + 2u]);
      let r1 = vec3f(sceneParams[po + 3u], sceneParams[po + 4u], sceneParams[po + 5u]);
      let r2 = vec3f(sceneParams[po + 6u], sceneParams[po + 7u], sceneParams[po + 8u]);
      let t = vec3f(sceneParams[po + 9u], sceneParams[po + 10u], sceneParams[po + 11u]);

      let xc = dot(r0, p) + t.x;
      let yc = dot(r1, p) + t.y;
      let zc = dot(r2, p) + t.z;

      let pr = projectOnly(camOff, camKind, xc, yc, zc);
      if (pr.z > 0.5) {
        let r = safeNorm2(pr.x - obs.u, pr.y - obs.v);
        localCost = softL1CostNorm(r);
      } else {
        invalid = 1u;
      }
    }
  }

  let costSum = wgReduceSum(lid.x, localCost);
  let anyInvalid = wgReduceOrU32(lid.x, invalid);
  if (lid.x == 0u) {
    wgStats[wid.x] = vec4f(costSum, 0.0, 0.0, f32(anyInvalid));
  }
}

// ---------------------------------------------------------------------------
// 9. Resident-GPU Batched PCG (Schur-Jacobi preconditioned, parallel blocks)
// ---------------------------------------------------------------------------

// 9a. pcgInitSetup (1 WG): U31, S32(rw), S34(rw), S39(rw)  [3 storage]
@compute @workgroup_size(64)
fn pcgInitSetup(@builtin(local_invocation_id) lid: vec3u) {
  let tid = lid.x;
  let numY = pcgParams.x;

  var rNormLocal = 0.0;
  for (var i = tid; i < numY; i += WG_SIZE) {
    let ri = pcgXRZ[i].y;
    pcgXRZ[i].x = 0.0;
    pcgXRZ[i].z = 0.0;
    rNormLocal += ri * ri;
  }
  let rNormSq = wgReduceSum(tid, rNormLocal);

  if (tid == 0u) {
    let tolSq = pcgScalars[3];
    let finiteR = isFiniteF32(rNormSq);
    let trivialDone = finiteR && (rNormSq <= tolSq || rNormSq <= 1e-24);
    let done = select(0.0, 1.0, trivialDone || !finiteR);
    pcgScalars[0] = 0.0;
    pcgScalars[1] = 0.0;
    pcgScalars[2] = rNormSq;
    pcgScalars[4] = done;
    pcgScalars[5] = 0.0;
    pcgScalars[6] = 0.0;
    pcgScalars[7] = select(0.0, 1.0, !finiteR);
    if (done > 0.5) {
      zeroPcgIndirect();
    }
  }
}

// 9b. pcgApplyBlocks (ceil(numBlocks/64) WGs): exact k-bounded block Cholesky solve.
//     U31, S33(r), S34(rw), S36(r), S37(r)  [4 storage]
@compute @workgroup_size(64)
fn pcgApplyBlocks(@builtin(global_invocation_id) gid: vec3u) {
  let b = gid.x;
  if (b >= pcgParams.y || pcgScalarsR[4] > 0.5) {
    return;
  }
  let blk = pcgBlocks[b];
  let start = blk.x;
  let k = min(blk.y, MAX_CAM_FREE);
  let lOff = blk.z;
  let dOff = blk.w;
  let xrzLen = arrayLength(&pcgXRZ);
  let dataLen = arrayLength(&pcgBlockData);
  if (k == 0u || start > xrzLen || k > xrzLen - start || dOff > dataLen || k > dataLen - dOff) {
    return;
  }
  if (lOff == 0xffffffffu) {
    for (var i = 0u; i < k; i++) {
      pcgXRZ[start + i].z = pcgXRZ[start + i].y * pcgBlockData[dOff + i];
    }
    return;
  }
  let kk = k * k;
  if (lOff > dataLen || kk > dataLen - lOff) {
    return;
  }
  // Forward substitution: L * y = r (store y in .z)
  for (var i = 0u; i < k; i++) {
    var s = pcgXRZ[start + i].y;
    let rowOff = lOff + i * k;
    for (var j = 0u; j < i; j++) {
      s -= pcgBlockData[rowOff + j] * pcgXRZ[start + j].z;
    }
    pcgXRZ[start + i].z = s * pcgBlockData[dOff + i];
  }
  // Backward substitution: L^T * z = y
  for (var rev = 0u; rev < k; rev++) {
    let i = k - 1u - rev;
    let val = pcgXRZ[start + i].z * pcgBlockData[dOff + i];
    pcgXRZ[start + i].z = val;
    let rowOff = lOff + i * k;
    for (var j = 0u; j < i; j++) {
      pcgXRZ[start + j].z -= pcgBlockData[rowOff + j] * val;
    }
  }
}

// 9c. pcgInitDot (1 WG): p = z, rz = r^T z, verify rz > 0 and finite.
//     U31, S32(rw), S34(rw), S28(rw), S39(rw)  [4 storage]
@compute @workgroup_size(64)
fn pcgInitDot(@builtin(local_invocation_id) lid: vec3u) {
  let tid = lid.x;
  let numY = pcgParams.x;
  let wasDone = pcgScalars[4] > 0.5;

  var rzLocal = 0.0;
  if (!wasDone) {
    for (var i = tid; i < numY; i += WG_SIZE) {
      let ri = pcgXRZ[i].y;
      let zi = pcgXRZ[i].z;
      inYRW[i] = zi;
      rzLocal += ri * zi;
    }
  }
  let rz = wgReduceSum(tid, rzLocal);

  if (tid == 0u && !wasDone) {
    let rzValid = isFiniteF32(rz) && rz > 0.0;
    pcgScalars[0] = rz;
    if (!rzValid) {
      pcgScalars[4] = 1.0;
      pcgScalars[7] = 1.0;
      zeroPcgIndirect();
    }
  }
}

// 9d. pcgFoldApAndDot (1 WG): fold Ap + camPartialsR, compute pAp.
//     U31, S2(r), S19(r), S27(r), S32(rw), S34(rw), S21(r), S25(r), S39(rw)  [8 storage]
@compute @workgroup_size(64)
fn pcgFoldApAndDot(@builtin(local_invocation_id) lid: vec3u) {
  let tid = lid.x;
  let numY = pcgParams.x;
  let numCamChunks = pcgParams.z;
  let done = pcgScalars[4] > 0.5;

  if (!done) {
    for (var i = tid; i < numY; i += WG_SIZE) {
      pcgXRZ[i].z = outYR[i] + pcgXRZ[i].w * inY[i];
    }
  }
  workgroupBarrier();

  if (!done && tid == 0u && numCamChunks > 0u) {
    // Infer numImages from entityStatic length vs numCamChunks? Derive cam base via loop isn't needed:
    // cam chunks have camIdx in ch.x and outOff in ch.w; wait, entityStatic starts with images!
    // Use pcgParams.w high bits? No — pass numImages via pcgIndirect[15]!
    let numImages = pcgIndirect[15];
    for (var ch = 0u; ch < numCamChunks; ch++) {
      let cInfo = camChunks[ch];
      let cb = camBaseOf(cInfo.x, numImages);
      let cLen = bitcast<u32>(entityStatic[cb + 4u]);
      if (cLen == 0u) { continue; }
      let start = u32(entityStatic[cb + 5u]);
      let off = cInfo.w * MAX_CAM_FREE;
      for (var j = 0u; j < cLen; j++) {
        pcgXRZ[start + j].z += camPartialsR[off + j];
      }
    }
  }
  workgroupBarrier();

  var pApLocal = 0.0;
  if (!done) {
    for (var i = tid; i < numY; i += WG_SIZE) {
      pApLocal += inY[i] * pcgXRZ[i].z;
    }
  }
  let pAp = wgReduceSum(tid, pApLocal);
  if (tid == 0u) {
    if (done) {
      pcgScalars[1] = 0.0;
    } else {
      pcgScalars[1] = pAp;
      if (!(pAp > 1e-30) || !isFiniteF32(pAp)) {
        pcgScalars[4] = 1.0;
        zeroPcgIndirect();
        if (!isFiniteF32(pAp) || pcgScalars[6] < 0.5) {
          pcgScalars[7] = 1.0;
        }
      }
    }
  }
}

// 9e. pcgStepPrimal (1 WG): update x and r, evaluate convergence.
//     U31, S32(rw), S34(rw), S27(r), S38(r), S39(rw)  [5 storage]
@compute @workgroup_size(64)
fn pcgStepPrimal(@builtin(local_invocation_id) lid: vec3u) {
  let tid = lid.x;
  let numY = pcgParams.x;
  let maxIters = f32(pcgParams.w);

  let doneFlag = pcgScalars[4];
  let wasDone = doneFlag > 0.5;
  let rz = pcgScalars[0];
  let pAp = pcgScalars[1];
  let tolSq = pcgScalars[3];
  let qPrev = pcgScalars[5];
  let iter = pcgScalars[6] + 1.0;
  let alpha = rz / max(pAp, 1e-30);
  let badAlpha = !isFiniteF32(alpha);

  var qLocal = 0.0;
  var rNormLocal = 0.0;
  if (!wasDone) {
    for (var i = tid; i < numY; i += WG_SIZE) {
      let pi = inY[i];
      let api = pcgXRZ[i].z;
      let xi = pcgXRZ[i].x + select(alpha, 0.0, badAlpha) * pi;
      let ri = pcgXRZ[i].y - select(alpha, 0.0, badAlpha) * api;
      pcgXRZ[i].x = xi;
      pcgXRZ[i].y = ri;
      qLocal -= xi * (rhsYR[i] + ri);
      rNormLocal += ri * ri;
    }
  }
  let qr = wgReduceSumPair(tid, qLocal, rNormLocal);
  let qCur = qr.x;
  let rNormSq = qr.y;

  if (tid == 0u && !wasDone) {
    let convergedEarly =
      badAlpha ||
      !isFiniteF32(rNormSq) ||
      rNormSq <= tolSq ||
      iter >= maxIters ||
      (iter >= 2.0 && qCur != 0.0 && (iter * (qCur - qPrev)) / qCur < 0.1);

    pcgScalars[2] = rNormSq;
    pcgScalars[5] = qCur;
    pcgScalars[6] = iter;
    if (convergedEarly) {
      pcgScalars[4] = 1.0;
      zeroPcgIndirect();
      if (badAlpha || !isFiniteF32(rNormSq)) {
        pcgScalars[7] = 1.0;
      }
    }
  }
}

// 9f. pcgStepBeta (1 WG): compute rzNew = r^T z, guard overflow/sign, update p = z + beta * p.
//     U31, S32(rw), S35(r), S28(rw), S39(rw)  [4 storage]
@compute @workgroup_size(64)
fn pcgStepBeta(@builtin(local_invocation_id) lid: vec3u) {
  let tid = lid.x;
  let numY = pcgParams.x;
  let wasDone = pcgScalars[4] > 0.5;
  let rz = pcgScalars[0];

  var rzNewLocal = 0.0;
  if (!wasDone) {
    for (var i = tid; i < numY; i += WG_SIZE) {
      rzNewLocal += pcgXRZR[i].y * pcgXRZR[i].z;
    }
  }
  let rzNew = wgReduceSum(tid, rzNewLocal);
  let rawBeta = rzNew / max(rz, 1e-30);
  let badBeta =
    !isFiniteF32(rzNew) ||
    !(rz > 0.0) ||
    !(rzNew >= 0.0) ||
    !isFiniteF32(rawBeta) ||
    rawBeta < 0.0;

  if (!wasDone && !badBeta) {
    for (var i = tid; i < numY; i += WG_SIZE) {
      inYRW[i] = pcgXRZR[i].z + rawBeta * inYRW[i];
    }
  }

  if (tid == 0u && !wasDone) {
    if (badBeta) {
      pcgScalars[4] = 1.0;
      pcgScalars[7] = 1.0;
      zeroPcgIndirect();
    } else {
      pcgScalars[0] = rzNew;
    }
  }
}
`;const Ca=new WeakMap;function cn(n,e){return{binding:n,visibility:GPUShaderStage.COMPUTE,buffer:{type:e}}}async function vt(n,e,t,r){const o=n.createBindGroupLayout({label:`keystone-ba:${t}:bgl`,entries:r}),l=n.createPipelineLayout({label:`keystone-ba:${t}:pl`,bindGroupLayouts:[o]}),c=await n.createComputePipelineAsync({label:`keystone-ba:${t}`,layout:l,compute:{module:e,entryPoint:t}});return{layout:o,pipeline:c}}function Ns(n){const e=Ca.get(n);if(e)return e;const t=(async()=>{n.pushErrorScope("validation"),n.pushErrorScope("out-of-memory");try{const r=n.createShaderModule({label:"keystone-gpu-schur-ba",code:Ds}),o=cn(0,"uniform"),l=cn(31,"uniform"),[c,f,i,u,a,s,d,w,m,g,y,p,b,x,h,A,S,P]=await Promise.all([vt(n,r,"evalObs",[o,cn(1,"read-only-storage"),cn(2,"read-only-storage"),cn(3,"read-only-storage"),cn(4,"read-only-storage"),cn(5,"storage"),cn(7,"storage"),cn(11,"storage")]),vt(n,r,"reducePoints",[o,cn(12,"read-only-storage"),cn(6,"read-only-storage"),cn(13,"storage"),cn(9,"storage"),cn(11,"storage")]),vt(n,r,"invertPointsAndRhsObs",[o,cn(12,"read-only-storage"),cn(14,"read-only-storage"),cn(6,"read-only-storage"),cn(15,"storage"),cn(9,"storage"),cn(11,"storage")]),vt(n,r,"buildPoseBlocks",[o,cn(2,"read-only-storage"),cn(17,"read-only-storage"),cn(1,"read-only-storage"),cn(8,"read-only-storage"),cn(23,"storage")]),vt(n,r,"buildPoseSchurBlocks",[o,cn(2,"read-only-storage"),cn(17,"read-only-storage"),cn(1,"read-only-storage"),cn(6,"read-only-storage"),cn(8,"read-only-storage"),cn(16,"read-only-storage"),cn(22,"storage")]),vt(n,r,"buildCamBlocksChunked",[o,cn(19,"read-only-storage"),cn(2,"read-only-storage"),cn(18,"read-only-storage"),cn(1,"read-only-storage"),cn(8,"read-only-storage"),cn(26,"storage")]),vt(n,r,"reducePoses",[o,cn(2,"read-only-storage"),cn(17,"read-only-storage"),cn(1,"read-only-storage"),cn(10,"read-only-storage"),cn(8,"read-only-storage"),cn(20,"storage")]),vt(n,r,"reduceCamsChunked",[o,cn(19,"read-only-storage"),cn(18,"read-only-storage"),cn(2,"read-only-storage"),cn(1,"read-only-storage"),cn(10,"read-only-storage"),cn(8,"read-only-storage"),cn(24,"storage")]),vt(n,r,"schurMatVecPoints",[o,cn(12,"read-only-storage"),cn(1,"read-only-storage"),cn(2,"read-only-storage"),cn(8,"read-only-storage"),cn(6,"read-only-storage"),cn(16,"read-only-storage"),cn(27,"read-only-storage"),cn(9,"storage")]),vt(n,r,"backSubstituteX",[o,cn(12,"read-only-storage"),cn(1,"read-only-storage"),cn(2,"read-only-storage"),cn(8,"read-only-storage"),cn(6,"read-only-storage"),cn(16,"read-only-storage"),cn(35,"read-only-storage"),cn(29,"storage")]),vt(n,r,"evalModelChange",[o,cn(1,"read-only-storage"),cn(2,"read-only-storage"),cn(6,"read-only-storage"),cn(8,"read-only-storage"),cn(30,"read-only-storage"),cn(35,"read-only-storage"),cn(11,"storage")]),vt(n,r,"evalTrialCost",[o,cn(1,"read-only-storage"),cn(2,"read-only-storage"),cn(3,"read-only-storage"),cn(4,"read-only-storage"),cn(30,"read-only-storage"),cn(6,"read-only-storage"),cn(11,"storage")]),vt(n,r,"pcgInitSetup",[l,cn(32,"storage"),cn(34,"storage"),cn(39,"storage")]),vt(n,r,"pcgApplyBlocks",[l,cn(33,"read-only-storage"),cn(34,"storage"),cn(36,"read-only-storage"),cn(37,"read-only-storage")]),vt(n,r,"pcgInitDot",[l,cn(32,"storage"),cn(34,"storage"),cn(28,"storage"),cn(39,"storage")]),vt(n,r,"pcgFoldApAndDot",[l,cn(2,"read-only-storage"),cn(19,"read-only-storage"),cn(27,"read-only-storage"),cn(32,"storage"),cn(34,"storage"),cn(21,"read-only-storage"),cn(25,"read-only-storage"),cn(39,"storage")]),vt(n,r,"pcgStepPrimal",[l,cn(32,"storage"),cn(34,"storage"),cn(27,"read-only-storage"),cn(38,"read-only-storage"),cn(39,"storage")]),vt(n,r,"pcgStepBeta",[l,cn(32,"storage"),cn(35,"read-only-storage"),cn(28,"storage"),cn(39,"storage")])]),_=await n.popErrorScope(),F=await n.popErrorScope();return _||F?null:{evalObs:c,reducePoints:f,invertPointsAndRhsObs:i,buildPoseBlocks:u,buildPoseSchurBlocks:a,buildCamBlocksChunked:s,reducePoses:d,reduceCamsChunked:w,schurMatVecPoints:m,backSubstituteX:g,evalModelChange:y,evalTrialCost:p,pcgInitSetup:b,pcgApplyBlocks:x,pcgInitDot:h,pcgFoldApAndDot:A,pcgStepPrimal:S,pcgStepBeta:P}}catch{try{await n.popErrorScope()}catch{}try{await n.popErrorScope()}catch{}return null}})();return Ca.set(n,t),t}function Ls(n,e,t,r,o){const l=n.createBuffer({label:`keystone-ba:${t}`,size:r,usage:o});return e.push(l),l}function Wt(n,e,t){t instanceof ArrayBuffer?n.queue.writeBuffer(e,0,t):n.queue.writeBuffer(e,0,t.buffer,t.byteOffset,t.byteLength)}function zs(n,e,t){return n.createBindGroup({layout:e.layout,entries:t.map(([r,o])=>({binding:r,resource:{buffer:o}}))})}function aa(n,e,t,r,o,l,c){const f=n*n+e*e+t*t;let i,u;if(f<1e-12)i=1-f/6,u=.5-f/24;else{const O=Math.sqrt(f);i=Math.sin(O)/O,u=(1-Math.cos(O))/f}const a=n*n,s=e*e,d=t*t,w=n*e,m=n*t,g=e*t,y=1-u*(s+d),p=u*w-i*t,b=u*m+i*e,x=u*w+i*t,h=1-u*(a+d),A=u*g-i*n,S=u*m-i*e,P=u*g+i*n,_=1-u*(a+s),F=r[o],C=r[o+1],E=r[o+2],B=r[o+3],k=r[o+4],I=r[o+5],T=r[o+6],D=r[o+7],v=r[o+8];l[c]=y*F+p*B+b*T,l[c+1]=y*C+p*k+b*D,l[c+2]=y*E+p*I+b*v,l[c+3]=x*F+h*B+A*T,l[c+4]=x*C+h*k+A*D,l[c+5]=x*E+h*I+A*v,l[c+6]=S*F+P*B+_*T,l[c+7]=S*C+P*k+_*D,l[c+8]=S*E+P*I+_*v}function qs(n,e,t,r,o,l,c,f){if(!(n>0)||!(r>0)||!(l>0)||!Number.isFinite(n)||!Number.isFinite(r)||!Number.isFinite(l)||!Number.isFinite(e)||!Number.isFinite(t)||!Number.isFinite(o))return!1;const i=1/Math.sqrt(n),u=1/Math.sqrt(r),a=1/Math.sqrt(l),s=e*i*u,d=t*i*a,w=o*u*a,m=1-w*w,g=-(s-w*d),y=s*w-d,p=1-d*d,b=-(w-s*d),x=1-s*s,h=m+s*g+d*y;if(!Number.isFinite(h)||!(h>1e-12)||!(m>0)||!(p>0)||!(x>0))return!1;const A=1/h,S=m*A*i*i,P=g*A*i*u,_=y*A*i*a,F=p*A*u*u,C=b*A*u*a,E=x*A*a*a;return!Number.isFinite(S)||!Number.isFinite(P)||!Number.isFinite(_)||!Number.isFinite(F)||!Number.isFinite(C)||!Number.isFinite(E)?!1:(c[f]=S,c[f+1]=P,c[f+2]=_,c[f+3]=P,c[f+4]=F,c[f+5]=C,c[f+6]=_,c[f+7]=C,c[f+8]=E,!0)}const ao=32;let Fo=new Int32Array(0),Uo=new Int32Array(0);function Vs(n){return Fo.length<n&&(Fo=new Int32Array(n)),Uo.length<n&&(Uo=new Int32Array(n)),{firstNz:Fo,active:Uo}}function ii(n,e,t,r,o){if(r===0)return!0;const l=o&&o.length>=r?o:new Float64Array(r);if(r<=ao){for(let i=0;i<r;i++){const u=i*r;for(let a=0;a<=i;a++){const s=a*r;let d=n[u+a],w=0,m=0,g=0,y=0,p=0;for(;w+3<a;w+=4)m+=n[u+w]*n[s+w],g+=n[u+w+1]*n[s+w+1],y+=n[u+w+2]*n[s+w+2],p+=n[u+w+3]*n[s+w+3];for(d-=m+g+(y+p);w<a;w++)d-=n[u+w]*n[s+w];if(i===a){if(!(d>0)||!Number.isFinite(d))return!1;const b=Math.sqrt(d);n[u+i]=b,l[i]=1/b}else n[u+a]=d*l[a]}}for(let i=0;i<r;i++){const u=i*r;let a=e[i],s=0;for(;s+3<i;s+=4)a-=n[u+s]*t[s]+n[u+s+1]*t[s+1]+n[u+s+2]*t[s+2]+n[u+s+3]*t[s+3];for(;s<i;s++)a-=n[u+s]*t[s];t[i]=a*l[i]}for(let i=r-1;i>=0;i--){const u=t[i]*l[i];if(!Number.isFinite(u))return!1;t[i]=u;const a=i*r;for(let s=0;s<i;s++)t[s]-=n[a+s]*u}return!0}const{firstNz:c,active:f}=Vs(r);for(let i=0;i<r;i++){const u=i*r;let a=i;for(let s=0;s<i;s++)if(n[u+s]!==0){a=s;break}c[i]=a}for(let i=0;i<r;i+=ao){const u=i+ao<r?i+ao:r;for(let d=i;d<u;d++){const w=d*r;for(let m=i;m<=d;m++){const g=m*r;let y=n[w+m],p=i;for(;p+3<m;p+=4)y-=n[w+p]*n[g+p]+n[w+p+1]*n[g+p+1]+n[w+p+2]*n[g+p+2]+n[w+p+3]*n[g+p+3];for(;p<m;p++)y-=n[w+p]*n[g+p];if(d===m){if(!(y>0)||!Number.isFinite(y))return!1;const b=Math.sqrt(y);n[w+d]=b,l[d]=1/b}else n[w+m]=y*l[m]}}if(u>=r)break;let a=0;for(let d=u;d<r;d++){const w=c[d];if(w>=u)continue;const m=d*r;let g=!1;const y=w>i?w:i;for(let p=y;p<u;p++)if(n[m+p]!==0){g=!0;break}g&&(f[a++]=d)}if(a===0)continue;for(let d=0;d<a;d++){const w=f[d],m=w*r,g=c[w],y=g>i?g:i;for(let p=y;p<u;p++){const b=p*r;let x=n[m+p],h=y;for(;h+3<p;h+=4)x-=n[m+h]*n[b+h]+n[m+h+1]*n[b+h+1]+n[m+h+2]*n[b+h+2]+n[m+h+3]*n[b+h+3];for(;h<p;h++)x-=n[m+h]*n[b+h];n[m+p]=x*l[p]}}let s=0;for(;s+3<a;s+=4){const d=f[s]*r,w=f[s+1]*r,m=f[s+2]*r,g=f[s+3]*r;let y=0;for(;y+3<s;y+=4){const p=f[y],b=f[y+1],x=f[y+2],h=f[y+3],A=p*r,S=b*r,P=x*r,_=h*r;let F=0,C=0,E=0,B=0,k=0,I=0,T=0,D=0,v=0,O=0,G=0,R=0,j=0,U=0,q=0,L=0;for(let N=i;N<u;N++){const V=n[d+N],M=n[w+N],z=n[m+N],H=n[g+N],W=n[A+N],Y=n[S+N],$=n[P+N],X=n[_+N];F+=V*W,C+=V*Y,E+=V*$,B+=V*X,k+=M*W,I+=M*Y,T+=M*$,D+=M*X,v+=z*W,O+=z*Y,G+=z*$,R+=z*X,j+=H*W,U+=H*Y,q+=H*$,L+=H*X}n[d+p]-=F,n[d+b]-=C,n[d+x]-=E,n[d+h]-=B,n[w+p]-=k,n[w+b]-=I,n[w+x]-=T,n[w+h]-=D,n[m+p]-=v,n[m+b]-=O,n[m+x]-=G,n[m+h]-=R,n[g+p]-=j,n[g+b]-=U,n[g+x]-=q,n[g+h]-=L}for(;y<s;y++){const p=f[y],b=p*r;let x=0,h=0,A=0,S=0;for(let P=i;P<u;P++){const _=n[b+P];x+=n[d+P]*_,h+=n[w+P]*_,A+=n[m+P]*_,S+=n[g+P]*_}n[d+p]-=x,n[w+p]-=h,n[m+p]-=A,n[g+p]-=S}for(let p=0;p<4;p++){const b=f[s+p]*r;for(let x=0;x<=p;x++){const h=f[s+x],A=h*r;let S=0;for(let P=i;P<u;P++)S+=n[b+P]*n[A+P];n[b+h]-=S}}}for(;s<a;s++){const d=f[s]*r;for(let w=0;w<=s;w++){const m=f[w],g=m*r;let y=0;for(let p=i;p<u;p++)y+=n[d+p]*n[g+p];n[d+m]-=y}}}for(let i=0;i<r;i++){const u=i*r;let a=e[i],s=c[i];for(;s+3<i;s+=4)a-=n[u+s]*t[s]+n[u+s+1]*t[s+1]+n[u+s+2]*t[s+2]+n[u+s+3]*t[s+3];for(;s<i;s++)a-=n[u+s]*t[s];t[i]=a*l[i]}for(let i=r-1;i>=0;i--){const u=t[i]*l[i];if(!Number.isFinite(u))return!1;t[i]=u;const a=i*r;let d=c[i];for(;d+3<i;d+=4)t[d]-=n[a+d]*u,t[d+1]-=n[a+d+1]*u,t[d+2]-=n[a+d+2]*u,t[d+3]-=n[a+d+3]*u;for(;d<i;d++)t[d]-=n[a+d]*u}return!0}function Jr(n){const e=n>0&&Number.isFinite(n)?n:0;return e<1e-6?1e-6:e>1e32?1e32:e}const Ys=new Float64Array(9);function Ws(n){const e=Ys;for(let w=0;w<8;w++){const m=n[0],g=n[1],y=n[2],p=n[3],b=n[4],x=n[5],h=n[6],A=n[7],S=n[8],P=b*S-x*A,_=-(p*S-x*h),F=p*A-b*h,C=m*P+g*_+y*F;if(Math.abs(C)<1e-18||!Number.isFinite(C))return!1;const E=1/C;e[0]=P*E,e[1]=_*E,e[2]=F*E,e[3]=-(g*S-y*A)*E,e[4]=(m*S-y*h)*E,e[5]=-(m*A-g*h)*E,e[6]=(g*x-y*b)*E,e[7]=-(m*x-y*p)*E,e[8]=(m*b-g*p)*E;for(let B=0;B<9;B++)n[B]=.5*(n[B]+e[B])}for(let w=0;w<9;w++)if(!Number.isFinite(n[w]))return!1;const t=n[0],r=n[1],o=n[2],l=n[3],c=n[4],f=n[5],i=n[6],u=n[7],a=n[8],s=t*(c*a-f*u)-r*(l*a-f*i)+o*(l*u-c*i);if(!Number.isFinite(s)||!(s>.99))return!1;let d=0;for(let w=0;w<3;w++)for(let m=0;m<3;m++){const g=n[w]*n[m]+n[3+w]*n[3+m]+n[6+w]*n[6+m],y=w===m?g-1:g;d+=y*y}return Number.isFinite(d)&&d<1e-12}function Ks(n,e,t,r,o){const l=e*e,c=t&&t.length>=l?t:new Float64Array(l);c.set(n.subarray(0,l));const f=r&&r.length>=l?r:new Float64Array(l);f.fill(0,0,l);for(let s=0;s<e;s++)f[s*e+s]=1;for(let s=0;s<25;s++){let d=0,w=0;for(let m=0;m<e;m++){w+=c[m*e+m]*c[m*e+m];for(let g=m+1;g<e;g++){const y=c[m*e+g];d+=y*y}}if(d<=1e-24*(w+d)||d===0)break;for(let m=0;m<e-1;m++)for(let g=m+1;g<e;g++){const y=c[m*e+g];if(Math.abs(y)<=1e-24)continue;const p=c[m*e+m],b=c[g*e+g],x=(b-p)/(2*y),h=x===0?1:(x>0?1:-1)/(Math.abs(x)+Math.sqrt(x*x+1)),A=1/Math.sqrt(h*h+1),S=h*A;c[m*e+m]=p-h*y,c[g*e+g]=b+h*y,c[m*e+g]=0,c[g*e+m]=0;for(let P=0;P<e;P++){if(P===m||P===g)continue;const _=c[P*e+m],F=c[P*e+g],C=A*_-S*F,E=S*_+A*F;c[P*e+m]=C,c[m*e+P]=C,c[P*e+g]=E,c[g*e+P]=E}for(let P=0;P<e;P++){const _=f[P*e+m],F=f[P*e+g];f[P*e+m]=A*_-S*F,f[P*e+g]=S*_+A*F}}}let i=0,u=c[0];for(let s=1;s<e;s++){const d=c[s*e+s];d<u&&(u=d,i=s)}const a=o&&o.length>=e?o:new Float64Array(e);for(let s=0;s<e;s++)a[s]=f[s*e+i];return a}function si(n){const{pointCount:e,alive:t,numKeypoints:r,pointOf:o}=n,l=new Int32Array(e);let c=0;for(let d=0;d<e;d++)t[d]&&(c+=1);for(let d=0;d<r;d++){const w=o[d];w>=0&&t[w]&&(l[w]+=1)}const f=new Int32Array(e+1);for(let d=0;d<e;d++)f[d+1]=f[d]+l[d];const i=f[e],u=new Int32Array(i),a=new Int32Array(i),s=new Int32Array(f.subarray(0,e));for(let d=0;d<r;d++){const w=o[d];if(w>=0&&t[w]){const m=s[w]++;u[m]=d,a[m]=w}}return{numLivePoints:c,obsKp:u,obsPt:a,ptPtr:f}}const Go=64,Ko=12,xr=8,Qr=36,Ma=2048,jo=128,Ea=1e-6,_a=32;function Xs(n){for(let e=0;e<n.numCameras;e++){const t=n.cameraModel[e];if(t!==Zn.SIMPLE_PINHOLE&&t!==Zn.PINHOLE&&t!==Zn.SIMPLE_RADIAL&&t!==Zn.RADIAL&&t!==Zn.OPENCV)return!1}return!0}function Hs(n,e,t){const{obsKp:r,ptPtr:o}=t.existingCsr??si(n),l=t.existingCsr!==void 0,c=[],f=[],i=[],u=[0],a=[];for(let M=0;M<n.pointCount;M++){if(!n.alive[M])continue;const z=o[M],H=o[M+1];a.length=0;let W=!0,Y=-1;for(let X=z;X<H;X++){const J=r[X];if(l&&n.pointOf[J]!==M)continue;const K=n.imageOf[J];n.registered[K]&&(t.includeImages&&!t.includeImages[K]||(K<Y&&(W=!1),Y=K,a.push(J)))}if(a.length<2)continue;W||a.sort((X,J)=>n.imageOf[X]-n.imageOf[J]);const $=c.length;c.push(M);for(let X=0;X<a.length;X++)f.push(a[X]),i.push($);u.push(f.length)}const s=c.length,d=f.length,w=Int32Array.from(f),m=Int32Array.from(i),g=Int32Array.from(u),y=new Int32Array(d),p=new Int32Array(d),b=new Uint8Array(n.numImages),x=new Uint8Array(n.numCameras),h=new Uint32Array(n.numImages),A=new Uint32Array(n.numCameras);for(let M=0;M<d;M++){const z=n.imageOf[w[M]];y[M]=z;const H=n.imageCamera[z];p[M]=H,b[z]=1,x[H]=1,h[z]+=1,A[H]+=1}const S=new Uint8Array(n.numImages*6);for(let M=0;M<n.numImages;M++)if(!b[M]||e.constantPose[M])for(let z=0;z<6;z++)S[M*6+z]=1;for(const M of e.fixedTranslation)M.image>=0&&M.image<n.numImages&&(S[M.image*6+3+M.axis]=1);let P=0;const _=new Int32Array(n.numImages*6).fill(-1),F=new Int32Array(n.numImages).fill(-1),C=new Int32Array(n.numImages),E=new Int32Array(n.numImages);let B=0;for(let M=0;M<n.numImages;M++){let z=0;for(let H=0;H<6;H++)S[M*6+H]||(z===0&&(F[M]=P),_[M*6+H]=P++,z+=1);C[M]=z,E[M]=B,B+=z*z}const k=new Array(n.numCameras),I=new Int32Array(n.numCameras*ce).fill(-1),T=new Int32Array(n.numCameras).fill(-1),D=new Int32Array(n.numCameras);let v=0;for(let M=0;M<n.numCameras;M++){if(!x[M]||t.constantCamera?.[M]){k[M]=[],D[M]=v;continue}const z=ra(n.cameraModel[M],t.refineFocalLength,t.refinePrincipalPoint,t.refineExtraParams);if(k[M]=z,D[M]=v,z.length>0){T[M]=P;for(let H=0;H<z.length;H++)I[M*ce+z[H]]=P++;v+=z.length*z.length}}const O=new Int32Array(n.numImages+1);for(let M=0;M<n.numImages;M++)O[M+1]=O[M]+h[M];const G=new Uint32Array(d),R=new Uint32Array(n.numImages);for(let M=0;M<n.numImages;M++)R[M]=O[M];const j=new Int32Array(n.numCameras+1);for(let M=0;M<n.numCameras;M++)j[M+1]=j[M]+A[M];const U=new Uint32Array(d),q=new Uint32Array(n.numCameras);for(let M=0;M<n.numCameras;M++)q[M]=j[M];const L=new Int32Array(d+1);for(let M=0;M<d;M++){const z=y[M],H=p[M];G[R[z]++]=M,U[q[H]++]=M,L[M+1]=L[M]+C[z]+k[H].length}const N=[],V=[];for(let M=0;M<n.numCameras;M++){if(k[M].length===0)continue;const z=j[M],H=j[M+1];for(let W=z;W<H;W+=Ma){const Y=Math.min(W+Ma,H),$=N.length;N.push(M),V.push(M,W,Y,$)}}return{activePts:c,numPts:s,numObs:d,numY:P,obsKp:w,obsPt:m,obsImg:y,obsCam:p,activePtPtr:g,usedImg:b,usedCam:x,poseParamIdx:_,imgPoseStart:F,imgPoseLen:C,poseBlockOff:E,totalPoseBlockCells:B,imgObsPtr:O,imgObsList:G,camFreeCols:k,camParamIdx:I,camBlockStart:T,camBlockOff:D,totalCamBlockCells:v,camObsPtr:j,camObsList:U,camChunks:Uint32Array.from(V),camChunkCam:Int32Array.from(N),numCamChunks:N.length,obsPtr:L}}function $s(n,e,t,r,o,l,c,f,i,u,a){return{obsStaticBytes:Math.max(32,n*32),entityStaticBytes:Math.max(160,(r*12+o*28)*4),sceneParamsBytes:Math.max(48,(r+o)*Ko*4),ptXyzBytes:Math.max(16,e*16),obsEvalBytes:Math.max(32,n*32),obsJyBytes:Math.max(8,c*8),obsSBytes:Math.max(8,n*8),wgStatsBytes:Math.max(16,i*16),ptPtrBytes:Math.max(16,(e+1)*4),ptNormalBytes:Math.max(48,e*48),ptVinvBytes:Math.max(48,e*48),imgObsListBytes:Math.max(16,n*4),camObsListBytes:Math.max(16,n*4),camChunksBytes:Math.max(16,l*16),vecYBytes:Math.max(16,t*4),poseBlocksBytes:Math.max(16,f*4),camPartialsBytes:Math.max(16,l*xr*4),camBlockPartialsBytes:Math.max(16,l*Qr*4),deltaXBytes:Math.max(16,e*16),pcgScalarsBytes:32,pcgXRZBytes:Math.max(16,t*16),pcgBlocksBytes:Math.max(16,u*16),pcgBlockDataBytes:Math.max(16,a*4),rhsYBytes:Math.max(16,t*4),pcgIndirectBytes:64}}function Zs(n,e,t,r,o,l=0){const c=n.maxStorageBufferBindingSize,f=n.maxBufferSize,i=n.maxComputeWorkgroupsPerDimension;if(t>i||r>i||o>i||l>i)return!1;const u=Object.values(e);for(const a of u)if(a>c||a>f)return!1;return!0}function Js(n,e,t,r,o){const{numPts:l,numObs:c,numY:f,obsKp:i,obsPt:u,obsImg:a,obsCam:s,activePtPtr:d,poseParamIdx:w,imgPoseStart:m,imgPoseLen:g,poseBlockOff:y,imgObsPtr:p,camFreeCols:b,camParamIdx:x,camBlockStart:h,camBlockOff:A,camObsPtr:S,numCamChunks:P,obsPtr:_}=e,F=new ArrayBuffer(t.obsStaticBytes),C=new Uint32Array(F),E=new Float32Array(F);for(let O=0;O<c;O++){const G=O*8,R=i[O],j=s[O];C[G]=u[O],C[G+1]=a[O],C[G+2]=j,C[G+3]=_[O],E[G+4]=n.xy[R*2]-r[j],E[G+5]=n.xy[R*2+1]-o[j],C[G+6]=_[O+1]-_[O],C[G+7]=0}const B=new Int32Array(t.entityStaticBytes/4);for(let O=0;O<n.numImages;O++){const G=O*12,R=O*6;B[G]=w[R],B[G+1]=w[R+1],B[G+2]=w[R+2],B[G+3]=w[R+3],B[G+4]=w[R+4],B[G+5]=w[R+5],B[G+6]=p[O],B[G+7]=p[O+1],B[G+8]=m[O],B[G+9]=g[O],B[G+10]=y[O],B[G+11]=0}const k=n.numImages*12;for(let O=0;O<n.numCameras;O++){const G=k+O*28,R=b[O];B[G]=n.cameraModel[O],B[G+1]=S[O],B[G+2]=S[O+1],B[G+3]=A[O],B[G+4]=R.length,B[G+5]=h[O],B[G+6]=0,B[G+7]=0;const j=O*ce;for(let U=0;U<ce;U++)B[G+8+U]=x[j+U];for(let U=0;U<R.length&&U<xr;U++)B[G+20+U]=R[U]}const I=new ArrayBuffer(48),T=new Uint32Array(I),D=new Float32Array(I);T[0]=c,T[1]=l,T[2]=f,T[3]=n.numImages,T[4]=n.numCameras,T[5]=P,D[6]=1e-4,D[7]=fr,D[8]=1;const v=new Uint32Array(d.buffer,d.byteOffset,d.length);return{obsStaticBufData:F,entityStaticData:B,uniformsData:I,uniformsU32:T,uniformsF32:D,ptPtrU32:v}}function Qs(n,e,t,r){let o=0,l=0;for(let c=0;c<n;c++){const f=t[c];f>0&&(o+=1,l+=f*f+f)}for(let c=0;c<e;c++){const f=r[c].length;f>0&&(o+=1,l+=f*f+f)}return{pcgBlockCount:o,pcgDataLen:l}}function nc(n,e,t,r,o,l,c,f,i,u,a,s){const{imgPoseLen:d,imgPoseStart:w,poseBlockOff:m,camFreeCols:g,camBlockStart:y,camBlockOff:p}=t;let b=0,x=0;for(let h=0;h<n;h++){const A=d[h];if(A===0)continue;const S=w[h],P=b*4;if(r[h]){const _=x,F=m[h];for(let E=0;E<A*A;E++)s[_+E]=o[F+E];x+=A*A;const C=x;for(let E=0;E<A;E++)s[C+E]=l[h*6+E];x+=A,a[P]=S,a[P+1]=A,a[P+2]=_,a[P+3]=C}else{a[P]=S,a[P+1]=A,a[P+2]=4294967295,a[P+3]=x;for(let _=0;_<A;_++)s[x+_]=u[S+_];x+=A}b+=1}for(let h=0;h<e;h++){const A=g[h].length;if(A===0)continue;const S=y[h],P=b*4;if(c[h]){const _=x,F=p[h];for(let E=0;E<A*A;E++)s[_+E]=f[F+E];x+=A*A;const C=x;for(let E=0;E<A;E++)s[C+E]=i[h*ce+E];x+=A,a[P]=S,a[P+1]=A,a[P+2]=_,a[P+3]=C}else{a[P]=S,a[P+1]=A,a[P+2]=4294967295,a[P+3]=x;for(let _=0;_<A;_++)s[x+_]=u[S+_];x+=A}b+=1}return x}function ec(n,e){if(e===0)return[0,0,0];const t=new Float64Array(e),r=new Float64Array(e),o=new Float64Array(e);for(let c=0;c<e;c++)t[c]=n[c*3],r[c]=n[c*3+1],o[c]=n[c*3+2];t.sort(),r.sort(),o.sort();const l=e>>1;return[Number.isFinite(t[l])?t[l]:0,Number.isFinite(r[l])?r[l]:0,Number.isFinite(o[l])?o[l]:0]}function ci(n){return n===Zn.PINHOLE||n===Zn.OPENCV?[2,3]:[1,2]}function Oa(n,e,t,r,o,l,c){for(let f=0;f<o;f++)n[e+f*o+f]+=l[c+f];for(let f=0;f<o;f++)for(let i=0;i<=f;i++){let u=n[e+f*o+i];for(let a=0;a<i;a++)u-=n[e+f*o+a]*n[e+i*o+a];if(f===i){if(!(u>1e-18)||!Number.isFinite(u))return!1;const a=Math.sqrt(u);n[e+f*o+f]=a,t[r+f]=1/a}else n[e+f*o+i]=u*t[r+i]}return!0}function Ta(n,e,t,r,o,l){const c=new Float64Array(2);let f=0,i=0,u=0;for(let a=0;a<e.numObs;a++){const s=e.obsKp[a],d=e.obsImg[a],w=e.obsCam[a],m=e.obsPt[a],g=d*9,y=d*3,p=m*3,b=l[p],x=l[p+1],h=l[p+2],A=t[g]*b+t[g+1]*x+t[g+2]*h+r[y],S=t[g+3]*b+t[g+4]*x+t[g+5]*h+r[y+1],P=t[g+6]*b+t[g+7]*x+t[g+8]*h+r[y+2];if(!(P>fr)||!Xt(o,w,n.cameraModel[w],A,S,P,c,0))continue;const _=c[0]-n.xy[s*2],F=c[1]-n.xy[s*2+1],C=_*_+F*F;f+=C/(Math.sqrt(1+C)+1),i+=Math.sqrt(C),u+=1}return{cost:f,meanErr:u>0?i/u:0}}function ui(n,e,t,r,o,l,c){const f=n.numImages;for(let u=0;u<f;u++){const a=u*9,s=u*3,d=u*Ko;c[d]=e[a],c[d+1]=e[a+1],c[d+2]=e[a+2],c[d+3]=e[a+3],c[d+4]=e[a+4],c[d+5]=e[a+5],c[d+6]=e[a+6],c[d+7]=e[a+7],c[d+8]=e[a+8],c[d+9]=t[s],c[d+10]=t[s+1],c[d+11]=t[s+2]}const i=f*Ko;for(let u=0;u<n.numCameras;u++){const a=u*ce,s=i+u*ce,[d,w]=ci(n.cameraModel[u]);for(let m=0;m<ce;m++)c[s+m]=r[a+m];c[s+d]=r[a+d]-o[u],c[s+w]=r[a+w]-l[u]}}function tc(n,e,t,r,o,l,c,f,i,u,a,s,d){ui(n,e,t,r,o,l,c);for(let w=0;w<i;w++){const m=w*3,g=w*4;d[g]=f[m]-u,d[g+1]=f[m+1]-a,d[g+2]=f[m+2]-s,d[g+3]=0}}async function rc(n,e,t,r){if(!n||!Xs(e))return null;const o=await Ns(n);if(!o)return null;const l=r.gradientTolerance??1e-4,c=Hs(e,t,r),{activePts:f,numPts:i,numObs:u,numY:a,usedImg:s,usedCam:d,poseParamIdx:w,imgPoseStart:m,imgPoseLen:g,poseBlockOff:y,totalPoseBlockCells:p,imgObsList:b,camFreeCols:x,camParamIdx:h,camBlockStart:A,camBlockOff:S,totalCamBlockCells:P,camObsList:_,camChunks:F,camChunkCam:C,numCamChunks:E,obsPtr:B}=c;if(i===0||u===0)return{iterations:0,initialCost:0,finalCost:0,numObservations:0,meanReprojErrorPx:0,converged:!0};for(let Z=0;Z<e.numCameras;Z++)if(d[Z]&&e.cameraModel[Z]>Zn.OPENCV)return null;const k=Math.ceil(u/Go),I=Math.ceil(i/Go),T=Math.max(k,I),D=B[u],{pcgBlockCount:v,pcgDataLen:O}=Qs(e.numImages,e.numCameras,g,x),G=Math.ceil(v/Go),R=$s(u,i,a,e.numImages,e.numCameras,E,D,p,T,v,O);if(!Zs(n.limits,R,T,e.numImages,E,G))return null;const j=new Float64Array(e.rotation),U=new Float64Array(e.translation),q=new Float64Array(e.cameraParams),L=new Float64Array(i*3);for(let Z=0;Z<i;Z++){const Q=f[Z]*3,un=e.xyz[Q],An=e.xyz[Q+1],Un=e.xyz[Q+2];if(!Number.isFinite(un)||!Number.isFinite(An)||!Number.isFinite(Un))return null;L[Z*3]=un,L[Z*3+1]=An,L[Z*3+2]=Un}const[N,V,M]=ec(L,i),z=new Float64Array(e.numImages*3);for(let Z=0;Z<e.numImages;Z++){const Q=Z*9,un=Z*3;z[un]=U[un]+j[Q]*N+j[Q+1]*V+j[Q+2]*M,z[un+1]=U[un+1]+j[Q+3]*N+j[Q+4]*V+j[Q+5]*M,z[un+2]=U[un+2]+j[Q+6]*N+j[Q+7]*V+j[Q+8]*M}const H=new Float64Array(e.numCameras),W=new Float64Array(e.numCameras);for(let Z=0;Z<e.numCameras;Z++){const[Q,un]=ci(e.cameraModel[Z]);H[Z]=q[Z*ce+Q],W[Z]=q[Z*ce+un]}const Y=Ta(e,c,j,U,q,L),$=Y.cost;if(!Number.isFinite($))return null;const X=new Float64Array(j.length),J=new Float64Array(z.length),K=new Float64Array(q.length),rn=new Float64Array(L.length),on=Js(e,c,R,H,W),{uniformsData:tn,uniformsF32:sn}=on,wn=new Float32Array(R.sceneParamsBytes/4),Sn=new Float32Array(R.ptXyzBytes/4),gn=[],en=(Z,Q,un)=>Ls(n,gn,Z,Q,un);try{const Z=en("uniforms",48,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST),Q=en("obsStatic",R.obsStaticBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),un=en("entityStatic",R.entityStaticBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),An=en("sceneParams",R.sceneParamsBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),Un=en("ptXyz",R.ptXyzBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),zn=en("obsEval",R.obsEvalBytes,GPUBufferUsage.STORAGE),ue=en("obsJy",R.obsJyBytes,GPUBufferUsage.STORAGE),xe=en("obsS",R.obsSBytes,GPUBufferUsage.STORAGE),Qn=en("wgStats",R.wgStatsBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),ze=en("ptPtr",R.ptPtrBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),Re=en("ptNormal",R.ptNormalBytes,GPUBufferUsage.STORAGE),Me=en("ptVinv",R.ptVinvBytes,GPUBufferUsage.STORAGE),Fn=en("imgObsList",R.imgObsListBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),re=en("camObsList",R.camObsListBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),Yn=en("camChunks",R.camChunksBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),de=en("outY",R.vecYBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),Hn=en("inY",R.vecYBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),Mn=en("poseBlocks",R.poseBlocksBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),Ne=en("diagY",R.vecYBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),Pe=en("camPartials",R.camPartialsBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),Je=en("camBlockPartials",R.camBlockPartialsBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),Ot=en("deltaX",R.deltaXBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),We=en("wgStatsStage",R.wgStatsBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),bn=en("wgStatsStage2",R.wgStatsBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),It=en("outYStage",R.vecYBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),et=en("poseBlocksStage",R.poseBlocksBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),bt=en("diagYStage",R.vecYBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),st=en("camPartialsStage",R.camPartialsBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),dt=en("camBlockPartialsStage",R.camBlockPartialsBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),Vt=en("deltaXStage",R.deltaXBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),ct=en("pcgParams",16,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST),Tt=en("pcgScalars",R.pcgScalarsBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC),Ae=en("pcgScalarsStage",R.pcgScalarsBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),Ke=en("pcgXRZ",R.pcgXRZBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC),Gt=en("pcgXRZStage",R.pcgXRZBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),pt=en("pcgBlocks",R.pcgBlocksBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),Ue=en("pcgBlockData",R.pcgBlockDataBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),De=en("rhsY",R.rhsYBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),mt=en("pcgIndirect",R.pcgIndirectBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.INDIRECT|GPUBufferUsage.COPY_DST),Be=new Uint32Array(16),ht=new Uint32Array([a,v,E,jo]),Nt=new Float32Array(8),fn=new Float32Array(8),qn=new Float32Array(Math.max(4,a*4)),Oe=new Uint32Array(Math.max(4,v*4)),Ct=new Float32Array(Math.max(4,O));n.queue.writeBuffer(ct,0,ht),Wt(n,Q,on.obsStaticBufData),Wt(n,un,on.entityStaticData),Wt(n,ze,on.ptPtrU32),Wt(n,Fn,b),Wt(n,re,_),E>0&&Wt(n,Yn,F);const se=(dn,kn)=>zs(n,dn,kn),pe=se(o.evalObs,[[0,Z],[1,Q],[2,un],[3,An],[4,Un],[5,zn],[7,ue],[11,Qn]]),at=se(o.reducePoints,[[0,Z],[12,ze],[6,zn],[13,Re],[9,xe],[11,Qn]]),ut=se(o.invertPointsAndRhsObs,[[0,Z],[12,ze],[14,Re],[6,zn],[15,Me],[9,xe],[11,Qn]]),wt=se(o.buildPoseBlocks,[[0,Z],[2,un],[17,Fn],[1,Q],[8,ue],[23,Ne]]),Rt=se(o.buildPoseSchurBlocks,[[0,Z],[2,un],[17,Fn],[1,Q],[6,zn],[8,ue],[16,Me],[22,Mn]]),tt=se(o.buildCamBlocksChunked,[[0,Z],[19,Yn],[2,un],[18,re],[1,Q],[8,ue],[26,Je]]),xt=se(o.reducePoses,[[0,Z],[2,un],[17,Fn],[1,Q],[10,xe],[8,ue],[20,de]]),Pt=se(o.reduceCamsChunked,[[0,Z],[19,Yn],[18,re],[2,un],[1,Q],[10,xe],[8,ue],[24,Pe]]),Zt=se(o.schurMatVecPoints,[[0,Z],[12,ze],[1,Q],[2,un],[8,ue],[6,zn],[16,Me],[27,Hn],[9,xe]]),dr=se(o.backSubstituteX,[[0,Z],[12,ze],[1,Q],[2,un],[8,ue],[6,zn],[16,Me],[35,Ke],[29,Ot]]),Jt=se(o.evalModelChange,[[0,Z],[1,Q],[2,un],[6,zn],[8,ue],[30,Ot],[35,Ke],[11,Qn]]),vn=se(o.evalTrialCost,[[0,Z],[1,Q],[2,un],[3,An],[4,Un],[30,Ot],[6,zn],[11,Qn]]),Gn=se(o.pcgInitSetup,[[31,ct],[32,Tt],[34,Ke],[39,mt]]),oe=se(o.pcgApplyBlocks,[[31,ct],[33,Tt],[34,Ke],[36,pt],[37,Ue]]),ke=se(o.pcgInitDot,[[31,ct],[32,Tt],[34,Ke],[28,Hn],[39,mt]]),At=se(o.pcgFoldApAndDot,[[31,ct],[2,un],[19,Yn],[27,Hn],[32,Tt],[34,Ke],[21,de],[25,Pe],[39,mt]]),Lt=se(o.pcgStepPrimal,[[31,ct],[32,Tt],[34,Ke],[27,Hn],[38,De],[39,mt]]),Ft=se(o.pcgStepBeta,[[31,ct],[32,Tt],[35,Ke],[28,Hn],[39,mt]]),Xe=async dn=>{if(dn.length===0)return;const kn=dn.map(ge=>ge.buf.mapAsync(GPUMapMode.READ,0,ge.bytes)),_e=(await Promise.allSettled(kn)).find(ge=>ge.status==="rejected");try{if(_e)throw _e.reason;for(const ge of dn)ge.dst.set(new Float32Array(ge.buf.getMappedRange(0,ge.bytes)))}finally{for(const ge of dn)try{ge.buf.unmap()}catch{}}},jt=dn=>{if(a!==0){for(let kn=0;kn<a;kn++)dn[kn]=nn[kn];if(E>0){for(let kn=0;kn<e.numCameras;kn++){const te=x[kn].length;if(te===0)continue;const _e=A[kn];for(let ge=0;ge<te;ge++)dn[_e+ge]=0}for(let kn=0;kn<E;kn++){const te=C[kn],_e=x[te].length,ge=A[te],Ze=kn*xr;for(let He=0;He<_e;He++)dn[ge+He]+=pn[Ze+He]}}}},nn=new Float32Array(Math.max(1,a)),ln=new Float32Array(Math.max(1,a)),pn=new Float32Array(Math.max(1,E*xr)),_n=new Float32Array(Math.max(1,E*Qr)),On=new Float32Array(Math.max(1,p)),xn=new Float32Array(T*4),Dn=new Float32Array(T*4),ne=new Float32Array(i*4),En=new Float64Array(a),ee=new Float64Array(a),an=new Float64Array(a),yn=new Float64Array(a),mn=new Float64Array(a),Cn=new Float64Array(a),Bn=new Float64Array(a),$n=new Float64Array(p),Tn=new Float64Array(p),Ln=new Float64Array(e.numImages*6),Kn=new Uint8Array(e.numImages),me=new Float64Array(P),ye=new Float64Array(P),hn=new Float64Array(e.numCameras*ce),Vn=new Uint8Array(e.numCameras),we=async()=>{tc(e,j,z,q,H,W,wn,L,i,N,V,M,Sn),n.queue.writeBuffer(An,0,wn),n.queue.writeBuffer(Un,0,Sn),n.queue.writeBuffer(Z,0,tn);const dn=n.createCommandEncoder(),kn=dn.beginComputePass();kn.setPipeline(o.evalObs.pipeline),kn.setBindGroup(0,pe),kn.dispatchWorkgroups(k),kn.end(),dn.copyBufferToBuffer(Qn,0,We,0,k*16);const te=dn.beginComputePass();te.setPipeline(o.reducePoints.pipeline),te.setBindGroup(0,at),te.dispatchWorkgroups(I),a>0&&e.numImages>0&&(te.setPipeline(o.buildPoseBlocks.pipeline),te.setBindGroup(0,wt),te.dispatchWorkgroups(e.numImages)),a>0&&E>0&&(te.setPipeline(o.buildCamBlocksChunked.pipeline),te.setBindGroup(0,tt),te.dispatchWorkgroups(E)),te.end(),dn.copyBufferToBuffer(Qn,0,bn,0,I*16);const _e=[{buf:We,bytes:k*16,dst:xn},{buf:bn,bytes:I*16,dst:Dn}];if(a>0){const jn=dn.beginComputePass();e.numImages>0&&(jn.setPipeline(o.reducePoses.pipeline),jn.setBindGroup(0,xt),jn.dispatchWorkgroups(e.numImages)),E>0&&(jn.setPipeline(o.reduceCamsChunked.pipeline),jn.setBindGroup(0,Pt),jn.dispatchWorkgroups(E)),jn.end(),dn.copyBufferToBuffer(Ne,0,bt,0,a*4),_e.push({buf:bt,bytes:a*4,dst:ln}),dn.copyBufferToBuffer(de,0,It,0,a*4),_e.push({buf:It,bytes:a*4,dst:nn}),E>0&&(dn.copyBufferToBuffer(Je,0,dt,0,E*Qr*4),_e.push({buf:dt,bytes:E*Qr*4,dst:_n}),dn.copyBufferToBuffer(Pe,0,st,0,E*xr*4),_e.push({buf:st,bytes:E*xr*4,dst:pn}))}n.queue.submit([dn.finish()]),await Xe(_e);let ge=0,Ze=0,He=0;for(let jn=0;jn<k;jn++)ge+=xn[jn*4],Ze+=xn[jn*4+1],He+=xn[jn*4+3];if(!Number.isFinite(ge))return null;let ae=0;for(let jn=0;jn<I;jn++){const Te=Dn[jn*4+2];Te>ae&&(ae=Te)}if(a>0){for(let jn=0;jn<a;jn++)ee[jn]=ln[jn];if(E>0){me.fill(0);for(let jn=0;jn<E;jn++){const Te=C[jn],Jn=x[Te].length,lt=S[Te],kt=jn*Qr;let Yt=0;for(let Pn=0;Pn<Jn;Pn++)for(let qe=0;qe<=Pn;qe++)me[lt+Pn*Jn+qe]+=_n[kt+Yt],Yt+=1}for(let jn=0;jn<e.numCameras;jn++){const Te=x[jn].length;if(Te===0)continue;const Jn=A[jn],lt=S[jn];for(let kt=0;kt<Te;kt++)ee[Jn+kt]=me[lt+kt*Te+kt]}}jt(En);for(let jn=0;jn<a;jn++){const Te=Math.abs(En[jn]);Te>ae&&(ae=Te)}}return{cost:ge,meanErr:He>0?Ze/He:0,maxGrad:ae}},be=()=>{Tn.set($n);for(let dn=0;dn<e.numImages;dn++){const kn=g[dn];if(kn===0)continue;const te=m[dn],_e=y[dn];for(let ge=0;ge<kn;ge++){const Ze=Tn[_e+ge*kn+ge]+an[te+ge];Bn[te+ge]=Ze>1e-12&&Number.isFinite(Ze)?1/Ze:Bn[te+ge]}Kn[dn]=Oa(Tn,_e,Ln,dn*6,kn,an,te)?1:0}if(me.length>0){ye.set(me);for(let dn=0;dn<e.numCameras;dn++){const kn=x[dn].length;if(kn===0)continue;const te=A[dn],_e=S[dn];Vn[dn]=Oa(ye,_e,hn,dn*ce,kn,an,te)?1:0}}},fe=async()=>{let dn=0;for(let ae=0;ae<a;ae++){const jn=ee[ae]+an[ae];Bn[ae]=jn>1e-12?1/jn:1;const Te=Math.abs(mn[ae]);if(!Number.isFinite(Te))return-1;Te>dn&&(dn=Te)}if(dn===0)return Cn.fill(0),0;let kn=0;for(let ae=0;ae<a;ae++){const jn=mn[ae]/dn;kn+=jn*jn}const te=dn*Math.sqrt(kn);if(!Number.isFinite(te)||te<=1e-12)return Cn.fill(0),0;const _e=1/te;for(let ae=0;ae<a;ae++){const jn=mn[ae]*_e;nn[ae]=jn,qn[ae*4]=0,qn[ae*4+1]=jn,qn[ae*4+2]=0,qn[ae*4+3]=an[ae]}be();const ge=nc(e.numImages,e.numCameras,c,Kn,Tn,Ln,Vn,ye,hn,Bn,Oe,Ct);v>0&&(Wt(n,pt,Oe.subarray(0,v*4)),Wt(n,Ue,Ct.subarray(0,Math.max(4,ge))));const Ze=Ea*Ea;Nt.fill(0),Nt[3]=Ze,Wt(n,Tt,Nt),Wt(n,Ke,qn.subarray(0,a*4)),Wt(n,De,nn.subarray(0,a)),Be[0]=I,Be[1]=1,Be[2]=1,Be[3]=0,Be[4]=e.numImages,Be[5]=1,Be[6]=1,Be[7]=0,Be[8]=E,Be[9]=1,Be[10]=1,Be[11]=0,Be[12]=G,Be[13]=1,Be[14]=1,Be[15]=e.numImages,Wt(n,mt,Be);for(let ae=0;ae<jo;ae+=_a){const jn=Math.min(_a,jo-ae),Te=n.createCommandEncoder(),Jn=Te.beginComputePass();ae===0&&(Jn.setPipeline(o.pcgInitSetup.pipeline),Jn.setBindGroup(0,Gn),Jn.dispatchWorkgroups(1),G>0&&(Jn.setPipeline(o.pcgApplyBlocks.pipeline),Jn.setBindGroup(0,oe),Jn.dispatchWorkgroupsIndirect(mt,48)),Jn.setPipeline(o.pcgInitDot.pipeline),Jn.setBindGroup(0,ke),Jn.dispatchWorkgroups(1));for(let lt=0;lt<jn;lt++)Jn.setPipeline(o.schurMatVecPoints.pipeline),Jn.setBindGroup(0,Zt),Jn.dispatchWorkgroupsIndirect(mt,0),e.numImages>0&&(Jn.setPipeline(o.reducePoses.pipeline),Jn.setBindGroup(0,xt),Jn.dispatchWorkgroupsIndirect(mt,16)),E>0&&(Jn.setPipeline(o.reduceCamsChunked.pipeline),Jn.setBindGroup(0,Pt),Jn.dispatchWorkgroupsIndirect(mt,32)),Jn.setPipeline(o.pcgFoldApAndDot.pipeline),Jn.setBindGroup(0,At),Jn.dispatchWorkgroups(1),Jn.setPipeline(o.pcgStepPrimal.pipeline),Jn.setBindGroup(0,Lt),Jn.dispatchWorkgroups(1),G>0&&(Jn.setPipeline(o.pcgApplyBlocks.pipeline),Jn.setBindGroup(0,oe),Jn.dispatchWorkgroupsIndirect(mt,48)),Jn.setPipeline(o.pcgStepBeta.pipeline),Jn.setBindGroup(0,Ft),Jn.dispatchWorkgroups(1);if(Jn.end(),Te.copyBufferToBuffer(Tt,0,Ae,0,32),n.queue.submit([Te.finish()]),await Xe([{buf:Ae,bytes:32,dst:fn}]),fn[4]>.5)break}if(!Number.isFinite(fn[7])||fn[7]>.5)return-1;const He=n.createCommandEncoder();He.copyBufferToBuffer(Ke,0,Gt,0,a*16),n.queue.submit([He.finish()]),await Xe([{buf:Gt,bytes:a*16,dst:qn}]);for(let ae=0;ae<a;ae++){const jn=qn[ae*4]*te;if(!Number.isFinite(jn))return-1;Cn[ae]=jn}return te},Nn=r.refineFocalLength||r.refinePrincipalPoint||r.refineExtraParams,Xn=new Uint8Array(e.numCameras);if(Nn)for(let dn=0;dn<e.numCameras;dn++)x[dn].length===0||r.constantCamera?.[dn]||zr(q,dn,e.cameraModel[dn],e.cameraWidth[dn],e.cameraHeight[dn])&&(Xn[dn]=1);let ie=await we();if(!ie)return null;if(ie.maxGrad<=l)return{iterations:0,initialCost:$,finalCost:$,numObservations:u,meanReprojErrorPx:Y.meanErr,converged:!0};let Rn=1e4,Wn=2,In=0,Ee=0,rt=0,Bt=!1;for(;Ee<r.maxIterations;){Ee+=1,sn[6]=1/Rn,n.queue.writeBuffer(Z,0,tn);let dn=n.createCommandEncoder(),kn=dn.beginComputePass();kn.setPipeline(o.invertPointsAndRhsObs.pipeline),kn.setBindGroup(0,ut),kn.dispatchWorkgroups(I),kn.end(),dn.copyBufferToBuffer(Qn,0,We,0,I*16);const te=[{buf:We,bytes:I*16,dst:xn}];if(a>0){const Pn=dn.beginComputePass();e.numImages>0&&(Pn.setPipeline(o.buildPoseSchurBlocks.pipeline),Pn.setBindGroup(0,Rt),Pn.dispatchWorkgroups(e.numImages),Pn.setPipeline(o.reducePoses.pipeline),Pn.setBindGroup(0,xt),Pn.dispatchWorkgroups(e.numImages)),E>0&&(Pn.setPipeline(o.reduceCamsChunked.pipeline),Pn.setBindGroup(0,Pt),Pn.dispatchWorkgroups(E)),Pn.end(),p>0&&(dn.copyBufferToBuffer(Mn,0,et,0,p*4),te.push({buf:et,bytes:p*4,dst:On})),dn.copyBufferToBuffer(de,0,It,0,a*4),te.push({buf:It,bytes:a*4,dst:nn}),E>0&&(dn.copyBufferToBuffer(Pe,0,st,0,E*xr*4),te.push({buf:st,bytes:E*xr*4,dst:pn}))}n.queue.submit([dn.finish()]),await Xe(te);let _e=!1;for(let Pn=0;Pn<I;Pn++)if(xn[Pn*4+3]>.5){_e=!0;break}if(_e){if(In+=1,Rn/=Wn,Wn*=2,In>=10||Rn<1e-32)break;continue}if(a>0){if(p>0)for(let Pn=0;Pn<p;Pn++)$n[Pn]=On[Pn];jt(yn);for(let Pn=0;Pn<a;Pn++)an[Pn]=Jr(ee[Pn])/Rn,mn[Pn]=-En[Pn]+yn[Pn]}const ge=a===0?0:await fe();if(ge<0){if(In+=1,Rn/=Wn,Wn*=2,In>=10||Rn<1e-32)break;continue}sn[8]=ge,n.queue.writeBuffer(Z,0,tn),dn=n.createCommandEncoder(),kn=dn.beginComputePass(),kn.setPipeline(o.backSubstituteX.pipeline),kn.setBindGroup(0,dr),kn.dispatchWorkgroups(I),kn.end(),kn=dn.beginComputePass(),kn.setPipeline(o.evalModelChange.pipeline),kn.setBindGroup(0,Jt),kn.dispatchWorkgroups(k),kn.end(),dn.copyBufferToBuffer(Qn,0,bn,0,k*16),n.queue.submit([dn.finish()]),await Xe([{buf:bn,bytes:k*16,dst:Dn}]);let Ze=!1,He=0,ae=0;for(let Pn=0;Pn<k;Pn++){if(Dn[Pn*4+3]>.5){Ze=!0;break}He+=Dn[Pn*4],ae+=Dn[Pn*4+1]}if(Ze){if(In+=1,Rn/=Wn,Wn*=2,In>=10||Rn<1e-32)break;continue}In=0;const jn=-(He+.5*ae);X.set(j),J.set(z),K.set(q);for(let Pn=0;Pn<e.numImages;Pn++){if(!s[Pn])continue;const qe=Pn*6,gt=w[qe],Ve=w[qe+1],ve=w[qe+2],it=gt>=0?Cn[gt]:0,rr=Ve>=0?Cn[Ve]:0,ot=ve>=0?Cn[ve]:0;(it!==0||rr!==0||ot!==0)&&aa(it,rr,ot,j,Pn*9,X,Pn*9);const Ie=w[qe+3],Ge=w[qe+4],Se=w[qe+5];Ie>=0&&(J[Pn*3]+=Cn[Ie]),Ge>=0&&(J[Pn*3+1]+=Cn[Ge]),Se>=0&&(J[Pn*3+2]+=Cn[Se])}for(let Pn=0;Pn<e.numCameras;Pn++){const qe=x[Pn];for(let gt=0;gt<qe.length;gt++){const Ve=qe[gt],ve=h[Pn*ce+Ve];ve>=0&&(K[Pn*ce+Ve]+=Cn[ve])}}let Te=!1;if(Nn){for(let Pn=0;Pn<e.numCameras;Pn++)if(!(x[Pn].length===0||r.constantCamera?.[Pn]||Xn[Pn])&&zr(K,Pn,e.cameraModel[Pn],e.cameraWidth[Pn],e.cameraHeight[Pn])){Te=!0;break}}if(Te){if(Rn/=Wn,Wn*=2,Rn<1e-32)break;continue}ui(e,X,J,K,H,W,wn),n.queue.writeBuffer(An,0,wn),dn=n.createCommandEncoder(),kn=dn.beginComputePass(),kn.setPipeline(o.evalTrialCost.pipeline),kn.setBindGroup(0,vn),kn.dispatchWorkgroups(k),kn.end(),dn.copyBufferToBuffer(Qn,0,We,0,k*16),n.queue.submit([dn.finish()]),await Xe([{buf:We,bytes:k*16,dst:xn}]);let Jn=0,lt=!1;for(let Pn=0;Pn<k;Pn++){if(xn[Pn*4+3]>.5){lt=!0;break}Jn+=xn[Pn*4]}if(lt||!Number.isFinite(Jn)){if(Rn/=Wn,Wn*=2,Rn<1e-32)break;continue}const kt=ie.cost-Jn,Yt=jn>0?kt/jn:-1;if(Yt>.001){const Pn=n.createCommandEncoder();Pn.copyBufferToBuffer(Ot,0,Vt,0,i*16),n.queue.submit([Pn.finish()]),await Xe([{buf:Vt,bytes:i*16,dst:ne}]);let qe=!0;for(let it=0;it<i;it++){const rr=L[it*3]+ne[it*4],ot=L[it*3+1]+ne[it*4+1],Ie=L[it*3+2]+ne[it*4+2];if(!Number.isFinite(rr)||!Number.isFinite(ot)||!Number.isFinite(Ie)){qe=!1;break}rn[it*3]=rr,rn[it*3+1]=ot,rn[it*3+2]=Ie}if(!qe)return null;rt+=1,j.set(X),z.set(J),q.set(K),L.set(rn);const gt=Math.abs(kt)<=r.functionTolerance*Math.max(1e-12,ie.cost);if(gt||Ee>=r.maxIterations){gt&&(Bt=!0);break}if(ie=await we(),!ie)return null;const Ve=2*Yt-1,ve=Math.max(1/3,1-Ve*Ve*Ve);if(Rn=Math.min(Rn/ve,1e16),Wn=2,ie.maxGrad<=l){Bt=!0;break}}else if(Rn/=Wn,Wn*=2,Rn<1e-32)break}const Mt=new Float64Array(U);if(rt>0){for(let dn=0;dn<e.numImages;dn++){if(!s[dn])continue;const kn=dn*9,te=dn*3;Mt[te]=z[te]-(j[kn]*N+j[kn+1]*V+j[kn+2]*M),Mt[te+1]=z[te+1]-(j[kn+3]*N+j[kn+4]*V+j[kn+5]*M),Mt[te+2]=z[te+2]-(j[kn+6]*N+j[kn+7]*V+j[kn+8]*M)}e.rotation.set(j),e.translation.set(Mt),Nn&&(e.cameraParams.set(q),e.raysDirty=!0);for(let dn=0;dn<i;dn++){const kn=f[dn]*3;e.xyz[kn]=L[dn*3],e.xyz[kn+1]=L[dn*3+1],e.xyz[kn+2]=L[dn*3+2]}}const Et=Ta(e,c,j,Mt,q,L);return{iterations:Ee,initialCost:$,finalCost:Et.cost,numObservations:u,meanReprojErrorPx:Et.meanErr,converged:Bt}}catch{return null}finally{for(const Z of gn)try{Z.destroy()}catch{}}}let vo=null,Ra=!1;async function oc(){if(vo)return!0;if(Ra)return!1;Ra=!0;try{const n=await import("./reconstruction-Uoj6AMCQ.js");return typeof n.default=="function"&&await n.default(),vo=n,!0}catch{return!1}}function ac(n,e,t,r,o,l,c,f=100){const i=n.imageCamera[e],u=n.cameraModel[i],a=ra(u,l,!1,c),s=6+a.length,d=n.rotation.slice(e*9,e*9+9),w=n.translation.slice(e*3,e*3+3),m=n.cameraParams.slice(i*ce,(i+1)*ce),g=new Float64Array(9),y=new Float64Array(3),p=new Float64Array(ce),b=new Float64Array(ce),x=new Float64Array(2),h=new Float64Array(6),A=new Float64Array(2*ce),S=new Float64Array(s),P=new Float64Array(s),_=new Float64Array(s*s),F=new Float64Array(s*s),C=new Float64Array(s),E=new Float64Array(s),B=new Float64Array(s),k=new Uint8Array(o),I=(v,O,G,R)=>{let j=0,U=0,q=0;R&&(_.fill(0),C.fill(0),k.fill(0));for(let L=0;L<o;L++){const N=t[L*3],V=t[L*3+1],M=t[L*3+2],z=v[0]*N+v[1]*V+v[2]*M,H=v[3]*N+v[4]*V+v[5]*M,W=v[6]*N+v[7]*V+v[8]*M,Y=z+O[0],$=H+O[1],X=W+O[2];if(!R&&!k[L])continue;if(!(X>fr)){if(!R)return{cost:1/0,meanErr:1/0,valid:0};continue}if(!(R?ai(G,0,u,Y,$,X,x,h,A):Xt(G,0,u,Y,$,X,x,0))){if(!R)return{cost:1/0,meanErr:1/0,valid:0};continue}R&&(k[L]=1);const K=x[0]-r[L*2],rn=x[1]-r[L*2+1],on=K*K+rn*rn;if(j+=Math.log1p(on),U+=Math.sqrt(on),q+=1,!R)continue;const tn=1/Math.sqrt(1+on),sn=K*tn,wn=rn*tn,Sn=h[0],gn=h[1],en=h[2],Z=h[3],Q=h[4],un=h[5];S[0]=(-gn*W+en*H)*tn,S[1]=(Sn*W-en*z)*tn,S[2]=(-Sn*H+gn*z)*tn,S[3]=Sn*tn,S[4]=gn*tn,S[5]=en*tn,P[0]=(-Q*W+un*H)*tn,P[1]=(Z*W-un*z)*tn,P[2]=(-Z*H+Q*z)*tn,P[3]=Z*tn,P[4]=Q*tn,P[5]=un*tn;for(let An=0;An<a.length;An++){const Un=a[An];S[6+An]=A[Un]*tn,P[6+An]=A[ce+Un]*tn}for(let An=0;An<s;An++){C[An]+=S[An]*sn+P[An]*wn;for(let Un=An;Un<s;Un++){const zn=S[An]*S[Un]+P[An]*P[Un];_[An*s+Un]+=zn,An!==Un&&(_[Un*s+An]+=zn)}}}return{cost:j,meanErr:q>0?U/q:1/0,valid:q}};let T=1e-4,D=I(d,w,m,!0);if(D.valid<4)return{ok:!1,meanErrPx:1/0};for(let v=0;v<f;v++){F.set(_);for(let G=0;G<s;G++){const R=Math.max(_[G*s+G],1e-12);F[G*s+G]+=T*R,E[G]=-C[G]}if(!ii(F,E,B,s)){if(T*=10,T>1e8)break;continue}aa(B[0],B[1],B[2],d,0,g,0),y[0]=w[0]+B[3],y[1]=w[1]+B[4],y[2]=w[2]+B[5],p.set(m);for(let G=0;G<a.length;G++)p[a[G]]+=B[6+G];const O=I(g,y,p,!1);if(O.valid>=4&&O.valid>=D.valid&&O.cost<D.cost){const G=D.cost-O.cost<=1e-10*Math.max(1e-12,D.cost);if(d.set(g),w.set(y),m.set(p),G||v+1>=f){D=O;break}D=I(d,w,m,!0),T=Math.max(T/10,1e-12)}else if(T*=10,T>1e8)break}for(let v=0;v<9;v++)if(!Number.isFinite(d[v]))return{ok:!1,meanErrPx:1/0};for(let v=0;v<3;v++)if(!Number.isFinite(w[v]))return{ok:!1,meanErrPx:1/0};for(let v=0;v<ce;v++)if(!Number.isFinite(m[v]))return{ok:!1,meanErrPx:1/0};return b.set(m),n.rotation.set(d,e*9),n.translation.set(w,e*3),a.length>0&&(n.cameraParams.set(b,i*ce),n.raysDirty=!0),{ok:!0,meanErrPx:D.meanErr}}function ic(n,e,t,r,o,l,c=12,f=500,i=0){if(t<6)return null;const[u,a,s,d]=Ar(r,o,l),w=u>1e-9?1/u:1,m=a>1e-9?1/a:1,g=c*c,y=new Float64Array(2),p=new Uint8Array(t),b=(M,z)=>{let H=0;for(let W=0;W<t;W++){const Y=n[W*3],$=n[W*3+1],X=n[W*3+2],J=M[0]*Y+M[1]*$+M[2]*X+z[0],K=M[3]*Y+M[4]*$+M[5]*X+z[1],rn=M[6]*Y+M[7]*$+M[8]*X+z[2];if(!(rn>fr)){p[W]=0;continue}if(!Xt(r,o,l,J,K,rn,y,0)){p[W]=0;continue}const on=y[0]-e[W*2],tn=y[1]-e[W*2+1];on*on+tn*tn<=g?(p[W]=1,H+=1):p[W]=0}return H},x=new Float64Array(2),h=[],A=new Int32Array(t).fill(-1),S=new Float64Array(t*2);for(let M=0;M<t;M++){const z=(e[M*2]-s)*w,H=(e[M*2+1]-d)*m;if(oa(r,o,l,z,H,x,0)){const W=h.length;A[M]=W,h.push(M),S[W*2]=x[0],S[W*2+1]=x[1]}}const P=h.length;if(P<6)return null;if(vo?.solve_pnp){let M=0,z=0,H=0;for(let X=0;X<P;X++){const J=h[X]*3;M+=n[J],z+=n[J+1],H+=n[J+2]}M/=P,z/=P,H/=P;const W=new Float32Array(P*3),Y=new Float32Array(P*2);for(let X=0;X<P;X++){const J=h[X];W[X*3]=n[J*3]-M,W[X*3+1]=n[J*3+1]-z,W[X*3+2]=n[J*3+2]-H,Y[X*2]=u*S[X*2]+s,Y[X*2+1]=a*S[X*2+1]+d}const $=vo.solve_pnp(W,Y,u,a,s,d,c,f,i>>>0);if($&&$.length>=12+P){const X=new Float64Array(9);for(let rn=0;rn<9;rn++)X[rn]=$[rn];const J=new Float64Array([$[9]-(X[0]*M+X[1]*z+X[2]*H),$[10]-(X[3]*M+X[4]*z+X[5]*H),$[11]-(X[6]*M+X[7]*z+X[8]*H)]),K=b(X,J);if(K>=6)return{R:X,t:J,inliers:p.slice(),inlierCount:K}}}const _=new Float64Array(144),F=new Float64Array(144),C=new Float64Array(144),E=new Float64Array(12),B=new Float64Array(12),k=new Float64Array(9),I=new Float64Array(9),T=new Float64Array(3),D=M=>{const z=M.length;if(z<6)return!1;let H=0,W=0,Y=0;for(let Z=0;Z<z;Z++){const Q=M[Z]*3;H+=n[Q],W+=n[Q+1],Y+=n[Q+2]}H/=z,W/=z,Y/=z;let $=0;for(let Z=0;Z<z;Z++){const Q=M[Z]*3;$+=Math.hypot(n[Q]-H,n[Q+1]-W,n[Q+2]-Y)}const X=$>1e-12?Math.sqrt(3)*z/$:1;_.fill(0);for(let Z=0;Z<z;Z++){const Q=M[Z],un=A[Q];if(un<0)continue;const An=(n[Q*3]-H)*X,Un=(n[Q*3+1]-W)*X,zn=(n[Q*3+2]-Y)*X,ue=S[un*2],xe=S[un*2+1];B[0]=An,B[1]=Un,B[2]=zn,B[3]=1,B[4]=0,B[5]=0,B[6]=0,B[7]=0,B[8]=-ue*An,B[9]=-ue*Un,B[10]=-ue*zn,B[11]=-ue;for(let Qn=0;Qn<12;Qn++){const ze=B[Qn];for(let Re=Qn;Re<12;Re++)_[Qn*12+Re]+=ze*B[Re]}B[0]=0,B[1]=0,B[2]=0,B[3]=0,B[4]=An,B[5]=Un,B[6]=zn,B[7]=1,B[8]=-xe*An,B[9]=-xe*Un,B[10]=-xe*zn,B[11]=-xe;for(let Qn=0;Qn<12;Qn++){const ze=B[Qn];for(let Re=Qn;Re<12;Re++)_[Qn*12+Re]+=ze*B[Re]}}for(let Z=0;Z<12;Z++)for(let Q=Z+1;Q<12;Q++)_[Q*12+Z]=_[Z*12+Q];const J=Ks(_,12,F,C,E);if(!J)return!1;k[0]=J[0],k[1]=J[1],k[2]=J[2],k[3]=J[4],k[4]=J[5],k[5]=J[6],k[6]=J[8],k[7]=J[9],k[8]=J[10];let K=J[3],rn=J[7],on=J[11];if(on<0){for(let Z=0;Z<9;Z++)k[Z]=-k[Z];K=-K,rn=-rn,on=-on}const tn=Math.hypot(k[0],k[1],k[2],k[3],k[4],k[5],k[6],k[7],k[8])/Math.sqrt(3);if(!(tn>1e-12)||!Number.isFinite(tn))return!1;for(let Z=0;Z<9;Z++)I[Z]=k[Z]/tn;let sn=K/tn,wn=rn/tn,Sn=on/tn;if(I[0]*(I[4]*I[8]-I[5]*I[7])-I[1]*(I[3]*I[8]-I[5]*I[6])+I[2]*(I[3]*I[7]-I[4]*I[6])<0){for(let Z=0;Z<9;Z++)I[Z]=-I[Z];sn=-sn,wn=-wn,Sn=-Sn}if(!Ws(I))return!1;T[0]=sn/X-(I[0]*H+I[1]*W+I[2]*Y),T[1]=wn/X-(I[3]*H+I[4]*W+I[5]*Y),T[2]=Sn/X-(I[6]*H+I[7]*W+I[8]*Y);let en=0;for(let Z=0;Z<z;Z++){const Q=M[Z]*3;I[6]*n[Q]+I[7]*n[Q+1]+I[8]*n[Q+2]+T[2]>fr&&(en+=1)}return!(en<z*.5)},v=new Float64Array(9),O=new Float64Array(3);let G=!1;const R=new Uint8Array(t);let j=0,U=(i^2654435769)>>>0||12345;const q=M=>(U^=U<<13,U^=U>>>17,U^=U<<5,(U>>>0)%M),L=Math.max(0,f),N=[];if(D(h)){const M=b(I,T);M>j&&(j=M,G=!0,v.set(I),O.set(T),R.set(p))}for(let M=0;M<L&&j<t*.9;M++){for(N.length=0;N.length<6;){const H=h[q(P)];N.includes(H)||N.push(H)}if(!D(N))continue;const z=b(I,T);z>j&&(j=z,G=!0,v.set(I),O.set(T),R.set(p))}if(!G||j<6)return null;const V=[];for(let M=0;M<t;M++)R[M]&&A[M]>=0&&V.push(M);if(D(V)){const M=b(I,T);M>=j&&(j=M,v.set(I),O.set(T),R.set(p))}return{R:v,t:O,inliers:R,inlierCount:j}}const sc=900,cc=2e6;function uc(n,e){const t=new Uint32Array(n.pointCount);for(let o=0;o<n.numKeypoints;o++){const l=n.pointOf[o];if(l<0||!n.alive[l])continue;const c=n.imageOf[o];n.registered[c]&&(e&&!e[c]||(t[l]+=1))}let r=0;for(let o=0;o<n.pointCount;o++){const l=t[o];l>=2&&(r+=l*(l+1)*.5)}return r}function lc(n,e,t){const{obsKp:r,ptPtr:o}=t.existingCsr??si(n),l=t.existingCsr!==void 0,c=t.maxObsPerPoint!==void 0&&t.maxObsPerPoint>=4?Math.floor(t.maxObsPerPoint):0;let f=null;if(c>0){f=new Uint32Array(n.numImages);for(let v=0;v<n.pointCount;v++){if(!n.alive[v])continue;const O=o[v],G=o[v+1];for(let R=O;R<G;R++){const j=r[R];if(l&&n.pointOf[j]!==v)continue;const U=n.imageOf[j];n.registered[U]&&(t.includeImages&&!t.includeImages[U]||(f[U]+=1))}}}const i=[],u=[],a=[],s=[0],d=[];let w=new Uint8Array(0);for(let v=0;v<n.pointCount;v++){if(!n.alive[v])continue;const O=o[v],G=o[v+1];d.length=0;let R=!0,j=-1;for(let q=O;q<G;q++){const L=r[q];if(l&&n.pointOf[L]!==v)continue;const N=n.imageOf[L];n.registered[N]&&(t.includeImages&&!t.includeImages[N]||(N<j&&(R=!1),j=N,d.push(L)))}if(d.length<2)continue;R||d.sort((q,L)=>n.imageOf[q]-n.imageOf[L]);const U=i.length;if(i.push(v),c>0&&f&&d.length>c){const q=d.length;w.length<q?w=new Uint8Array(q):w.fill(0,0,q),w[0]=1,w[q-1]=1;for(let L=1;L<c-1;L++)w[Math.round(L*(q-1)/(c-1))]=1;for(let L=0;L<q;L++){const N=d[L];(w[L]||f[n.imageOf[N]]<24)&&(u.push(N),a.push(U))}}else for(let q=0;q<d.length;q++)u.push(d[q]),a.push(U);s.push(u.length)}const m=i.length,g=u.length,y=Int32Array.from(u),p=Int32Array.from(a),b=Int32Array.from(s),x=new Int32Array(g),h=new Int32Array(g),A=new Uint8Array(n.numImages),S=new Uint8Array(n.numCameras);for(let v=0;v<g;v++){const O=n.imageOf[y[v]];x[v]=O;const G=n.imageCamera[O];h[v]=G,A[O]=1,S[G]=1}const P=new Uint8Array(n.numImages*6);for(let v=0;v<n.numImages;v++)if(!A[v]||e.constantPose[v])for(let O=0;O<6;O++)P[v*6+O]=1;for(const v of e.fixedTranslation)v.image>=0&&v.image<n.numImages&&(P[v.image*6+3+v.axis]=1);let _=0;const F=new Int32Array(n.numImages*6).fill(-1),C=new Int32Array(n.numImages).fill(-1),E=new Int32Array(n.numImages);for(let v=0;v<n.numImages;v++){let O=0;for(let G=0;G<6;G++)P[v*6+G]||(O===0&&(C[v]=_),F[v*6+G]=_++,O+=1);E[v]=O}const B=_,k=new Array(n.numCameras),I=new Int32Array(n.numCameras*ce).fill(-1);for(let v=0;v<n.numCameras;v++){if(!S[v]||t.constantCamera?.[v]){k[v]=[];continue}const O=ra(n.cameraModel[v],t.refineFocalLength,t.refinePrincipalPoint,t.refineExtraParams);k[v]=O;for(let G=0;G<O.length;G++)I[v*ce+O[G]]=_++}const T=new Int32Array(_).fill(-1);for(let v=0;v<n.numImages;v++){const O=C[v],G=E[v];for(let R=0;R<G;R++)T[O+R]=v}const D=new Int32Array(g+1);for(let v=0;v<g;v++)D[v+1]=D[v]+E[x[v]]+k[h[v]].length;return{activePts:i,numPts:m,numObs:g,numPoseY:B,numY:_,obsKp:y,obsPt:p,obsImg:x,obsCam:h,activePtPtr:b,usedImg:A,poseParamIdx:F,imgPoseStart:C,imgPoseLen:E,yToImg:T,camFreeCols:k,camParamIdx:I,obsPtr:D}}function Fa(n,e,t){const r=t.gradientTolerance??1e-4,o=lc(n,e,t),{activePts:l,numPts:c,numObs:f,numPoseY:i,numY:u,obsKp:a,obsPt:s,obsImg:d,obsCam:w,activePtPtr:m,usedImg:g,poseParamIdx:y,imgPoseStart:p,imgPoseLen:b,yToImg:x,camFreeCols:h,camParamIdx:A,obsPtr:S}=o;if(c===0||f===0)return{iterations:0,initialCost:0,finalCost:0,numObservations:0,meanReprojErrorPx:0,converged:!0};const P=new Float64Array(n.rotation),_=new Float64Array(n.translation),F=new Float64Array(n.cameraParams),C=new Float64Array(c*3);for(let nn=0;nn<c;nn++){const ln=l[nn]*3;C[nn*3]=n.xyz[ln],C[nn*3+1]=n.xyz[ln+1],C[nn*3+2]=n.xyz[ln+2]}const E=new Float64Array(n.rotation.length),B=new Float64Array(n.translation.length),k=new Float64Array(n.cameraParams.length),I=new Float64Array(c*3),T=S[f],D=new Int32Array(f),v=new Uint8Array(f),O=new Int32Array(T),G=new Float64Array(f*2),R=new Float64Array(T),j=new Float64Array(T),U=new Float64Array(f*6);let q=0;for(let nn=0;nn<c;nn++){const ln=m[nn+1]-m[nn];q+=ln*(ln+1)*.5}const L=u<=sc&&q<=cc,N=L?new Float64Array(T*3):new Float64Array(0),V=L?new Float64Array(u*u):new Float64Array(0),M=L?new Int32Array(0):new Int32Array(n.numImages),z=L?new Uint8Array(0):new Uint8Array(n.numImages);let H=0;const W=L?new Int32Array(0):new Int32Array(n.numCameras).fill(-1),Y=L?new Int32Array(0):new Int32Array(n.numCameras),$=L?new Uint8Array(0):new Uint8Array(n.numCameras);let X=0;if(!L){for(let nn=0;nn<n.numImages;nn++){M[nn]=H;const ln=b[nn];H+=ln*ln}for(let nn=0;nn<n.numCameras;nn++){Y[nn]=X;const ln=h[nn];ln.length>0&&(W[nn]=A[nn*ce+ln[0]],X+=ln.length*ln.length)}}const J=L?new Float64Array(0):new Float64Array(H),K=L?new Float64Array(0):new Float64Array(H),rn=L?new Float64Array(0):new Float64Array(n.numImages*6),on=L?new Float64Array(0):new Float64Array(X),tn=L?new Float64Array(0):new Float64Array(X),sn=L?new Float64Array(0):new Float64Array(n.numCameras*ce),wn=new Float64Array(u),Sn=new Float64Array(c*3),gn=new Float64Array(u),en=new Float64Array(c*3),Z=new Float64Array(c*9),Q=new Float64Array(c*9),un=new Float64Array(2),An=new Float64Array(6),Un=new Float64Array(2*ce),zn=new Float64Array(12),ue=(nn,ln,pn,_n)=>{let On=0,xn=0;for(let Dn=0;Dn<f;Dn++){const ne=a[Dn],En=d[Dn],ee=w[Dn],an=s[Dn],yn=n.cameraModel[ee],mn=En*9,Cn=En*3,Bn=an*3,$n=_n[Bn],Tn=_n[Bn+1],Ln=_n[Bn+2],Kn=nn[mn]*$n+nn[mn+1]*Tn+nn[mn+2]*Ln+ln[Cn],me=nn[mn+3]*$n+nn[mn+4]*Tn+nn[mn+5]*Ln+ln[Cn+1],ye=nn[mn+6]*$n+nn[mn+7]*Tn+nn[mn+8]*Ln+ln[Cn+2];if(!(ye>fr)||!Xt(pn,ee,yn,Kn,me,ye,un,0))continue;const hn=un[0]-n.xy[ne*2],Vn=un[1]-n.xy[ne*2+1];On+=Math.hypot(hn,Vn),xn+=1}return xn>0?On/xn:0},xe=(nn,ln,pn,_n,On)=>{let xn=0,Dn=0,ne=0;On&&(wn.fill(0),Sn.fill(0),gn.fill(0),en.fill(0),Z.fill(0),v.fill(0),L?V.fill(0):(J.fill(0),on.fill(0)));for(let En=0;En<f;En++){if(!On&&!v[En])continue;const ee=a[En],an=d[En],yn=w[En],mn=s[En],Cn=n.cameraModel[yn],Bn=an*9,$n=an*3,Tn=mn*3,Ln=_n[Tn],Kn=_n[Tn+1],me=_n[Tn+2],ye=nn[Bn]*Ln+nn[Bn+1]*Kn+nn[Bn+2]*me,hn=nn[Bn+3]*Ln+nn[Bn+4]*Kn+nn[Bn+5]*me,Vn=nn[Bn+6]*Ln+nn[Bn+7]*Kn+nn[Bn+8]*me,we=ye+ln[$n],be=hn+ln[$n+1],fe=Vn+ln[$n+2];if(!(fe>fr)){if(!On)return{cost:1/0,meanErr:1/0};D[En]=0,G[En*2]=0,G[En*2+1]=0,U.fill(0,En*6,En*6+6);continue}if(!(On?ai(pn,yn,Cn,we,be,fe,un,An,Un):Xt(pn,yn,Cn,we,be,fe,un,0))){if(!On)return{cost:1/0,meanErr:1/0};D[En]=0,G[En*2]=0,G[En*2+1]=0,U.fill(0,En*6,En*6+6);continue}const Xn=un[0]-n.xy[ee*2],ie=un[1]-n.xy[ee*2+1],Rn=Xn*Xn+ie*ie,Wn=Math.sqrt(1+Rn);if(xn+=Rn/(Wn+1),ne+=1,!On)continue;Dn+=Math.sqrt(Rn),v[En]=1;const In=1/Math.sqrt(Wn),Ee=Xn*In,rt=ie*In;G[En*2]=Ee,G[En*2+1]=rt;const Bt=An[0],Mt=An[1],Et=An[2],dn=An[3],kn=An[4],te=An[5],_e=(Bt*nn[Bn]+Mt*nn[Bn+3]+Et*nn[Bn+6])*In,ge=(Bt*nn[Bn+1]+Mt*nn[Bn+4]+Et*nn[Bn+7])*In,Ze=(Bt*nn[Bn+2]+Mt*nn[Bn+5]+Et*nn[Bn+8])*In,He=(dn*nn[Bn]+kn*nn[Bn+3]+te*nn[Bn+6])*In,ae=(dn*nn[Bn+1]+kn*nn[Bn+4]+te*nn[Bn+7])*In,jn=(dn*nn[Bn+2]+kn*nn[Bn+5]+te*nn[Bn+8])*In,Te=En*6;U[Te]=_e,U[Te+1]=ge,U[Te+2]=Ze,U[Te+3]=He,U[Te+4]=ae,U[Te+5]=jn,Sn[Tn]+=_e*Ee+He*rt,Sn[Tn+1]+=ge*Ee+ae*rt,Sn[Tn+2]+=Ze*Ee+jn*rt;const Jn=mn*9,lt=_e*_e+He*He,kt=_e*ge+He*ae,Yt=_e*Ze+He*jn,Pn=ge*ge+ae*ae,qe=ge*Ze+ae*jn,gt=Ze*Ze+jn*jn;Z[Jn]+=lt,Z[Jn+1]+=kt,Z[Jn+2]+=Yt,Z[Jn+3]+=kt,Z[Jn+4]+=Pn,Z[Jn+5]+=qe,Z[Jn+6]+=Yt,Z[Jn+7]+=qe,Z[Jn+8]+=gt,en[Tn]+=lt,en[Tn+1]+=Pn,en[Tn+2]+=gt,zn[0]=-Mt*Vn+Et*hn,zn[1]=Bt*Vn-Et*ye,zn[2]=-Bt*hn+Mt*ye,zn[3]=Bt,zn[4]=Mt,zn[5]=Et,zn[6]=-kn*Vn+te*hn,zn[7]=dn*Vn-te*ye,zn[8]=-dn*hn+kn*ye,zn[9]=dn,zn[10]=kn,zn[11]=te;let Ve=0;const ve=S[En],it=ve*3;for(let ot=0;ot<6;ot++){const Ie=y[an*6+ot];if(Ie<0)continue;const Ge=zn[ot]*In,Se=zn[6+ot]*In,Fe=ve+Ve;O[Fe]=Ie,R[Fe]=Ge,j[Fe]=Se,wn[Ie]+=Ge*Ee+Se*rt,gn[Ie]+=Ge*Ge+Se*Se,L&&(N[it+Ve*3]=Ge*_e+Se*He,N[it+Ve*3+1]=Ge*ge+Se*ae,N[it+Ve*3+2]=Ge*Ze+Se*jn),Ve+=1}const rr=h[yn];for(let ot=0;ot<rr.length;ot++){const Ie=rr[ot],Ge=A[yn*ce+Ie];if(Ge<0)continue;const Se=Un[Ie]*In,Fe=Un[ce+Ie]*In,Qe=ve+Ve;O[Qe]=Ge,R[Qe]=Se,j[Qe]=Fe,wn[Ge]+=Se*Ee+Fe*rt,gn[Ge]+=Se*Se+Fe*Fe,L&&(N[it+Ve*3]=Se*_e+Fe*He,N[it+Ve*3+1]=Se*ge+Fe*ae,N[it+Ve*3+2]=Se*Ze+Fe*jn),Ve+=1}if(D[En]=Ve,L&&Ve>0)if(b[an]===6){const Ie=p[an],Ge=R[ve],Se=j[ve],Fe=R[ve+1],Qe=j[ve+1],Dt=R[ve+2],Ut=j[ve+2],_t=R[ve+3],Ht=j[ve+3],pr=R[ve+4],mr=j[ve+4],gr=R[ve+5],yr=j[ve+5];let Ye=Ie*u+Ie;V[Ye]+=Ge*Ge+Se*Se,Ye+=u,V[Ye]+=Fe*Ge+Qe*Se,V[Ye+1]+=Fe*Fe+Qe*Qe,Ye+=u,V[Ye]+=Dt*Ge+Ut*Se,V[Ye+1]+=Dt*Fe+Ut*Qe,V[Ye+2]+=Dt*Dt+Ut*Ut,Ye+=u,V[Ye]+=_t*Ge+Ht*Se,V[Ye+1]+=_t*Fe+Ht*Qe,V[Ye+2]+=_t*Dt+Ht*Ut,V[Ye+3]+=_t*_t+Ht*Ht,Ye+=u,V[Ye]+=pr*Ge+mr*Se,V[Ye+1]+=pr*Fe+mr*Qe,V[Ye+2]+=pr*Dt+mr*Ut,V[Ye+3]+=pr*_t+mr*Ht,V[Ye+4]+=pr*pr+mr*mr,Ye+=u,V[Ye]+=gr*Ge+yr*Se,V[Ye+1]+=gr*Fe+yr*Qe,V[Ye+2]+=gr*Dt+yr*Ut,V[Ye+3]+=gr*_t+yr*Ht,V[Ye+4]+=gr*pr+yr*mr,V[Ye+5]+=gr*gr+yr*yr;for(let Tr=6;Tr<Ve;Tr++){const kr=O[ve+Tr]*u,Ir=R[ve+Tr],Cr=j[ve+Tr];V[kr+Ie]+=Ir*Ge+Cr*Se,V[kr+Ie+1]+=Ir*Fe+Cr*Qe,V[kr+Ie+2]+=Ir*Dt+Cr*Ut,V[kr+Ie+3]+=Ir*_t+Cr*Ht,V[kr+Ie+4]+=Ir*pr+Cr*mr,V[kr+Ie+5]+=Ir*gr+Cr*yr;for(let Yr=6;Yr<=Tr;Yr++)V[kr+O[ve+Yr]]+=Ir*R[ve+Yr]+Cr*j[ve+Yr]}}else for(let Ie=0;Ie<Ve;Ie++){const Ge=O[ve+Ie],Se=R[ve+Ie],Fe=j[ve+Ie];for(let Qe=Ie;Qe<Ve;Qe++){const Dt=O[ve+Qe];V[Dt*u+Ge]+=Se*R[ve+Qe]+Fe*j[ve+Qe]}}else if(!L&&Ve>0){const ot=b[an];if(ot>0){const Ge=M[an];for(let Se=0;Se<ot;Se++){const Fe=ve+Se,Qe=R[Fe],Dt=j[Fe];for(let Ut=Se;Ut<ot;Ut++){const _t=ve+Ut;J[Ge+Ut*ot+Se]+=Qe*R[_t]+Dt*j[_t]}}}const Ie=rr.length;if(Ie>0){const Ge=Y[yn],Se=ve+ot;for(let Fe=0;Fe<Ie;Fe++){const Qe=Se+Fe,Dt=R[Qe],Ut=j[Qe];for(let _t=Fe;_t<Ie;_t++){const Ht=Se+_t;on[Ge+_t*Ie+Fe]+=Dt*R[Ht]+Ut*j[Ht]}}}}}return{cost:xn,meanErr:ne>0?Dn/ne:0}};let Qn=xe(P,_,F,C,!0);const ze=Qn.cost,Re=()=>{let nn=0;for(let ln=0;ln<u;ln++){const pn=Math.abs(wn[ln]);pn>nn&&(nn=pn)}for(let ln=0;ln<c*3;ln++){const pn=Math.abs(Sn[ln]);pn>nn&&(nn=pn)}return nn};if(Re()<=r)return{iterations:0,initialCost:ze,finalCost:Qn.cost,numObservations:f,meanReprojErrorPx:Qn.meanErr,converged:!0};const Me=new Float64Array(u),Fn=new Float64Array(c*3),re=new Float64Array(u),Yn=new Float64Array(u),de=new Float64Array(c*3),Hn=new Float64Array(c*3),Mn=L?new Float64Array(u*u):new Float64Array(0),Ne=L?new Float64Array(u):new Float64Array(0);let Pe=L?new Float64Array(216):new Float64Array(0);const Je=L?new Int32Array(u):new Int32Array(0),Ot=L?new Int32Array(u):new Int32Array(0);let We=L?new Int32Array(Math.min(u,128)):new Int32Array(0),bn=L?new Float64Array(216):new Float64Array(0),It=L?new Int32Array(32):new Int32Array(0),et=L?new Int32Array(32):new Int32Array(0),bt=L?new Int32Array(32):new Int32Array(0),st=0;const dt=L?new Float64Array(0):new Float64Array(u),Vt=L?new Float64Array(0):new Float64Array(u),ct=L?new Float64Array(0):new Float64Array(u),Tt=L?new Float64Array(0):new Float64Array(u),Ae=L?new Float64Array(0):new Float64Array(u);let Ke=L?new Float64Array(0):new Float64Array(32),Gt=L?new Float64Array(0):new Float64Array(32);const pt=L?new Float64Array(0):new Float64Array(18),Ue=L?new Float64Array(0):new Float64Array(18),De=L?new Int32Array(0):new Int32Array(n.numCameras),mt=L?new Int32Array(0):new Int32Array(n.numCameras),Be=L?new Float64Array(0):new Float64Array(n.numCameras*ce*3),ht=L?new Float64Array(0):new Float64Array(ce*3);let Nt=0;const fn=(nn,ln)=>{ln.fill(0);for(let pn=0;pn<c;pn++){const _n=m[pn],On=m[pn+1],xn=On-_n;if(xn>Ke.length){let Cn=Ke.length;for(;Cn<xn;)Cn*=2;Ke=new Float64Array(Cn),Gt=new Float64Array(Cn)}let Dn=0,ne=0,En=0;for(let Cn=_n;Cn<On;Cn++){const Bn=D[Cn],$n=Cn-_n;if(Bn===0){Ke[$n]=0,Gt[$n]=0;continue}const Tn=S[Cn];let Ln=0,Kn=0;for(let ye=0;ye<Bn;ye++){const hn=Tn+ye,Vn=nn[O[hn]];Ln+=R[hn]*Vn,Kn+=j[hn]*Vn}Ke[$n]=Ln,Gt[$n]=Kn;const me=Cn*6;Dn+=U[me]*Ln+U[me+3]*Kn,ne+=U[me+1]*Ln+U[me+4]*Kn,En+=U[me+2]*Ln+U[me+5]*Kn}const ee=pn*9,an=Q[ee]*Dn+Q[ee+1]*ne+Q[ee+2]*En,yn=Q[ee+3]*Dn+Q[ee+4]*ne+Q[ee+5]*En,mn=Q[ee+6]*Dn+Q[ee+7]*ne+Q[ee+8]*En;for(let Cn=_n;Cn<On;Cn++){const Bn=D[Cn];if(Bn===0)continue;const $n=Cn-_n,Tn=Cn*6,Ln=Ke[$n]-(U[Tn]*an+U[Tn+1]*yn+U[Tn+2]*mn),Kn=Gt[$n]-(U[Tn+3]*an+U[Tn+4]*yn+U[Tn+5]*mn),me=S[Cn];for(let ye=0;ye<Bn;ye++){const hn=me+ye;ln[O[hn]]+=R[hn]*Ln+j[hn]*Kn}}}for(let pn=0;pn<u;pn++)ln[pn]+=Me[pn]*nn[pn]},qn=u-i,Oe=L&&qn>0?new Int32Array(qn):new Int32Array(0),Ct=L&&qn>0?new Int32Array(qn):new Int32Array(0);let se=L&&qn>0?new Int32Array(Math.min(qn,16)):new Int32Array(0),pe=L&&qn>0?new Float64Array(Math.min(qn,16)*3):new Float64Array(0),at=0;const ut=nn=>{if(nn>We.length){let ln=We.length;for(;ln<nn;)ln*=2;const pn=new Int32Array(ln);pn.set(We),We=pn}if(nn*3>bn.length){let ln=bn.length;for(;ln<nn*3;)ln*=2;const pn=new Float64Array(ln);pn.set(bn),bn=pn,Pe=new Float64Array(ln)}},wt=nn=>{if(nn>se.length){let ln=se.length;for(;ln<nn;)ln*=2;const pn=new Int32Array(ln);pn.set(se),se=pn}if(nn*3>pe.length){let ln=pe.length;for(;ln<nn*3;)ln*=2;const pn=new Float64Array(ln);pn.set(pe),pe=pn}},Rt=()=>{Mn.set(V);for(let nn=0;nn<u;nn++)Mn[nn*u+nn]+=Me[nn];for(let nn=0;nn<c;nn++){const ln=m[nn],pn=m[nn+1];let _n=0,On=-1,xn=!0,Dn=0;at+=1,at===2147483647&&(Oe.fill(0),at=1);let ne=0;const En=pn-ln;for(let hn=ln;hn<pn;hn++)ne+=D[hn];if(ne===0)continue;if(ut(ne),En>It.length){let hn=It.length;for(;hn<En;)hn*=2;It=new Int32Array(hn),et=new Int32Array(hn),bt=new Int32Array(hn)}qn>0&&wt(Math.min(qn,ne));let ee=0;for(let hn=ln;hn<pn;hn++){const Vn=D[hn];if(Vn===0)continue;const we=S[hn],be=we*3,fe=d[hn],Nn=b[fe];if(Nn>0){const Xn=p[fe];if(Xn<=On){xn=!1;break}On=Xn+Nn-1,It[ee]=Xn,et[ee]=Nn,bt[ee]=_n*3,ee+=1;for(let ie=0;ie<Nn;ie++){const Rn=(_n+ie)*3,Wn=be+ie*3;bn[Rn]=N[Wn],bn[Rn+1]=N[Wn+1],bn[Rn+2]=N[Wn+2]}_n+=Nn}for(let Xn=Nn;Xn<Vn;Xn++){const ie=O[we+Xn],Rn=be+Xn*3,Wn=ie-i;let In;if(Oe[Wn]===at)In=Ct[Wn];else{In=Dn++,Oe[Wn]=at,Ct[Wn]=In,se[In]=ie;const rt=In*3;pe[rt]=0,pe[rt+1]=0,pe[rt+2]=0}const Ee=In*3;pe[Ee]+=N[Rn],pe[Ee+1]+=N[Rn+1],pe[Ee+2]+=N[Rn+2]}}const an=_n;if(xn){if(Dn>0){for(let hn=1;hn<Dn;hn++){const Vn=se[hn],we=pe[hn*3],be=pe[hn*3+1],fe=pe[hn*3+2];let Nn=hn-1;for(;Nn>=0&&se[Nn]>Vn;)se[Nn+1]=se[Nn],pe[(Nn+1)*3]=pe[Nn*3],pe[(Nn+1)*3+1]=pe[Nn*3+1],pe[(Nn+1)*3+2]=pe[Nn*3+2],Nn-=1;se[Nn+1]=Vn,pe[(Nn+1)*3]=we,pe[(Nn+1)*3+1]=be,pe[(Nn+1)*3+2]=fe}ut(_n+Dn);for(let hn=0;hn<Dn;hn++){const Vn=_n++;We[Vn]=se[hn],bn[Vn*3]=pe[hn*3],bn[Vn*3+1]=pe[hn*3+1],bn[Vn*3+2]=pe[hn*3+2]}}}else{st+=1,st===2147483647&&(Je.fill(0),st=1),_n=0;for(let hn=ln;hn<pn;hn++){const Vn=D[hn];if(Vn===0)continue;const we=S[hn],be=we*3;for(let fe=0;fe<Vn;fe++){const Nn=O[we+fe];let Xn;Je[Nn]===st?Xn=Ot[Nn]:(Xn=_n++,Je[Nn]=st,Ot[Nn]=Xn,ut(_n),We[Xn]=Nn,bn[Xn*3]=0,bn[Xn*3+1]=0,bn[Xn*3+2]=0),bn[Xn*3]+=N[be+fe*3],bn[Xn*3+1]+=N[be+fe*3+1],bn[Xn*3+2]+=N[be+fe*3+2]}}}if(_n===0)continue;const yn=nn*9,mn=Q[yn],Cn=Q[yn+1],Bn=Q[yn+2],$n=Q[yn+3],Tn=Q[yn+4],Ln=Q[yn+5],Kn=Q[yn+6],me=Q[yn+7],ye=Q[yn+8];for(let hn=0;hn<_n;hn++){const Vn=hn*3,we=bn[Vn],be=bn[Vn+1],fe=bn[Vn+2];Pe[Vn]=we*mn+be*$n+fe*Kn,Pe[Vn+1]=we*Cn+be*Tn+fe*me,Pe[Vn+2]=we*Bn+be*Ln+fe*ye}if(xn){for(let hn=0;hn<ee;hn++){const Vn=It[hn],we=et[hn],be=bt[hn];for(let Nn=0;Nn<hn;Nn++){const Xn=It[Nn],ie=et[Nn],Rn=bt[Nn];if(ie===6){const Wn=bn[Rn],In=bn[Rn+1],Ee=bn[Rn+2],rt=bn[Rn+3],Bt=bn[Rn+4],Mt=bn[Rn+5],Et=bn[Rn+6],dn=bn[Rn+7],kn=bn[Rn+8],te=bn[Rn+9],_e=bn[Rn+10],ge=bn[Rn+11],Ze=bn[Rn+12],He=bn[Rn+13],ae=bn[Rn+14],jn=bn[Rn+15],Te=bn[Rn+16],Jn=bn[Rn+17];let lt=Vn*u+Xn;for(let kt=0;kt<we;kt++){const Yt=be+kt*3,Pn=Pe[Yt],qe=Pe[Yt+1],gt=Pe[Yt+2];Mn[lt]-=Pn*Wn+qe*In+gt*Ee,Mn[lt+1]-=Pn*rt+qe*Bt+gt*Mt,Mn[lt+2]-=Pn*Et+qe*dn+gt*kn,Mn[lt+3]-=Pn*te+qe*_e+gt*ge,Mn[lt+4]-=Pn*Ze+qe*He+gt*ae,Mn[lt+5]-=Pn*jn+qe*Te+gt*Jn,lt+=u}}else{let Wn=Vn*u+Xn;for(let In=0;In<we;In++){const Ee=be+In*3,rt=Pe[Ee],Bt=Pe[Ee+1],Mt=Pe[Ee+2];for(let Et=0;Et<ie;Et++){const dn=Rn+Et*3;Mn[Wn+Et]-=rt*bn[dn]+Bt*bn[dn+1]+Mt*bn[dn+2]}Wn+=u}}}let fe=Vn*u+Vn;for(let Nn=0;Nn<we;Nn++){const Xn=be+Nn*3,ie=Pe[Xn],Rn=Pe[Xn+1],Wn=Pe[Xn+2];for(let In=0;In<=Nn;In++){const Ee=be+In*3;Mn[fe+In]-=ie*bn[Ee]+Rn*bn[Ee+1]+Wn*bn[Ee+2]}fe+=u}}for(let hn=0;hn<Dn;hn++){const Vn=an+hn,we=Vn*3,be=We[Vn]*u,fe=Pe[we],Nn=Pe[we+1],Xn=Pe[we+2];for(let ie=0;ie<ee;ie++){const Rn=It[ie],Wn=et[ie],In=bt[ie],Ee=be+Rn;if(Wn===6)Mn[Ee]-=fe*bn[In]+Nn*bn[In+1]+Xn*bn[In+2],Mn[Ee+1]-=fe*bn[In+3]+Nn*bn[In+4]+Xn*bn[In+5],Mn[Ee+2]-=fe*bn[In+6]+Nn*bn[In+7]+Xn*bn[In+8],Mn[Ee+3]-=fe*bn[In+9]+Nn*bn[In+10]+Xn*bn[In+11],Mn[Ee+4]-=fe*bn[In+12]+Nn*bn[In+13]+Xn*bn[In+14],Mn[Ee+5]-=fe*bn[In+15]+Nn*bn[In+16]+Xn*bn[In+17];else for(let rt=0;rt<Wn;rt++){const Bt=In+rt*3;Mn[Ee+rt]-=fe*bn[Bt]+Nn*bn[Bt+1]+Xn*bn[Bt+2]}}for(let ie=0;ie<=hn;ie++){const Rn=an+ie,Wn=Rn*3;Mn[be+We[Rn]]-=fe*bn[Wn]+Nn*bn[Wn+1]+Xn*bn[Wn+2]}}}else for(let hn=0;hn<_n;hn++){const Vn=hn*3,we=We[hn],be=we*u,fe=Pe[Vn],Nn=Pe[Vn+1],Xn=Pe[Vn+2];for(let ie=hn;ie<_n;ie++){const Rn=ie*3,Wn=We[ie],In=fe*bn[Rn]+Nn*bn[Rn+1]+Xn*bn[Rn+2];we>=Wn?Mn[be+Wn]-=In:Mn[Wn*u+we]-=In}}}return ii(Mn,re,Yn,u,Ne)},tt=(nn,ln,pn,_n,On,xn)=>{for(let Dn=0;Dn<On;Dn++)nn[ln+Dn*On+Dn]+=Me[xn+Dn];for(let Dn=0;Dn<On;Dn++)for(let ne=0;ne<=Dn;ne++){let En=nn[ln+Dn*On+ne];for(let ee=0;ee<ne;ee++)En-=nn[ln+Dn*On+ee]*nn[ln+ne*On+ee];if(Dn===ne){if(!(En>1e-18)||!Number.isFinite(En))return!1;const ee=Math.sqrt(En);nn[ln+Dn*On+Dn]=ee,pn[_n+Dn]=1/ee}else nn[ln+Dn*On+ne]=En*pn[_n+ne]}return!0},xt=()=>{K.set(J),on.length>0&&tn.set(on);for(let nn=0;nn<c;nn++){const ln=m[nn],pn=m[nn+1],_n=nn*9,On=Q[_n],xn=Q[_n+1],Dn=Q[_n+2],ne=Q[_n+4],En=Q[_n+5],ee=Q[_n+8];Nt+=1,Nt===2147483647&&(De.fill(0),Nt=1);let an=0;for(let yn=ln;yn<pn;yn++){if(!v[yn]||D[yn]===0)continue;const Cn=S[yn],Bn=yn*6,$n=U[Bn],Tn=U[Bn+1],Ln=U[Bn+2],Kn=U[Bn+3],me=U[Bn+4],ye=U[Bn+5],hn=d[yn],Vn=b[hn];if(Vn>0){for(let be=0;be<Vn;be++){const fe=Cn+be,Nn=R[fe],Xn=j[fe],ie=Nn*$n+Xn*Kn,Rn=Nn*Tn+Xn*me,Wn=Nn*Ln+Xn*ye,In=be*3;pt[In]=ie,pt[In+1]=Rn,pt[In+2]=Wn,Ue[In]=ie*On+Rn*xn+Wn*Dn,Ue[In+1]=ie*xn+Rn*ne+Wn*En,Ue[In+2]=ie*Dn+Rn*En+Wn*ee}const we=M[hn];for(let be=0;be<Vn;be++){const fe=be*3,Nn=Ue[fe],Xn=Ue[fe+1],ie=Ue[fe+2],Rn=we+be*Vn;for(let Wn=0;Wn<=be;Wn++){const In=Wn*3;K[Rn+Wn]-=Nn*pt[In]+Xn*pt[In+1]+ie*pt[In+2]}}}if(on.length>0){const we=w[yn],be=h[we].length;if(be>0){const fe=we*ce*3;De[we]!==Nt&&(De[we]=Nt,mt[an++]=we,Be.fill(0,fe,fe+be*3));const Nn=Cn+Vn;for(let Xn=0;Xn<be;Xn++){const ie=Nn+Xn,Rn=R[ie],Wn=j[ie],In=fe+Xn*3;Be[In]+=Rn*$n+Wn*Kn,Be[In+1]+=Rn*Tn+Wn*me,Be[In+2]+=Rn*Ln+Wn*ye}}}}if(an>0)for(let yn=0;yn<an;yn++){const mn=mt[yn],Cn=h[mn].length,Bn=mn*ce*3;for(let Tn=0;Tn<Cn;Tn++){const Ln=Tn*3,Kn=Be[Bn+Ln],me=Be[Bn+Ln+1],ye=Be[Bn+Ln+2];ht[Ln]=Kn*On+me*xn+ye*Dn,ht[Ln+1]=Kn*xn+me*ne+ye*En,ht[Ln+2]=Kn*Dn+me*En+ye*ee}const $n=Y[mn];for(let Tn=0;Tn<Cn;Tn++){const Ln=Tn*3,Kn=ht[Ln],me=ht[Ln+1],ye=ht[Ln+2],hn=$n+Tn*Cn;for(let Vn=0;Vn<=Tn;Vn++){const we=Vn*3;tn[hn+Vn]-=Kn*Be[Bn+we]+me*Be[Bn+we+1]+ye*Be[Bn+we+2]}}}}for(let nn=0;nn<n.numImages;nn++){const ln=b[nn];if(ln===0)continue;const pn=p[nn],_n=M[nn];for(let On=0;On<ln;On++){const xn=K[_n+On*ln+On]+Me[pn+On];Ae[pn+On]=xn>1e-12&&Number.isFinite(xn)?1/xn:Ae[pn+On]}z[nn]=tt(K,_n,rn,nn*6,ln,pn)?1:0}if(on.length>0)for(let nn=0;nn<n.numCameras;nn++){const ln=h[nn].length;if(ln===0)continue;const pn=W[nn],_n=Y[nn];for(let On=0;On<ln;On++){const xn=tn[_n+On*ln+On]+Me[pn+On];Ae[pn+On]=xn>1e-12&&Number.isFinite(xn)?1/xn:Ae[pn+On]}$[nn]=tt(tn,_n,sn,nn*ce,ln,pn)?1:0}},Pt=(nn,ln,pn,_n,On,xn,Dn,ne)=>{for(let En=0;En<On;En++){let ee=Dn[xn+En];for(let an=0;an<En;an++)ee-=nn[ln+En*On+an]*ne[xn+an];ne[xn+En]=ee*pn[_n+En]}for(let En=On-1;En>=0;En--){const ee=ne[xn+En]*pn[_n+En];ne[xn+En]=ee;for(let an=0;an<En;an++)ne[xn+an]-=nn[ln+En*On+an]*ee}},Zt=(nn,ln)=>{for(let pn=0;pn<n.numImages;pn++){const _n=b[pn];if(_n===0)continue;const On=p[pn];if(!z[pn]){for(let xn=0;xn<_n;xn++)ln[On+xn]=nn[On+xn]*Ae[On+xn];continue}Pt(K,M[pn],rn,pn*6,_n,On,nn,ln)}if(on.length>0)for(let pn=0;pn<n.numCameras;pn++){const _n=h[pn].length;if(_n===0)continue;const On=W[pn];if(!$[pn]){for(let xn=0;xn<_n;xn++)ln[On+xn]=nn[On+xn]*Ae[On+xn];continue}Pt(tn,Y[pn],sn,pn*ce,_n,On,nn,ln)}else for(let pn=0;pn<u;pn++)x[pn]<0&&(ln[pn]=nn[pn]*Ae[pn])},dr=()=>{let nn=!0,ln=0;for(let xn=0;xn<u;xn++){const Dn=gn[xn]+Me[xn];Ae[xn]=Dn>1e-12?1/Dn:1,Yn[xn]=0;const ne=re[xn];dt[xn]=ne,ln+=ne*ne}if(ln<=1e-24)return!0;xt(),Zt(dt,Vt),ct.set(Vt);const pn=Math.max(1e-20,1e-16*ln);let _n=0;for(let xn=0;xn<u;xn++)_n+=dt[xn]*Vt[xn];if(!Number.isFinite(_n)||!(_n>0))return!1;let On=0;for(let xn=1;xn<=200;xn++){fn(ct,Tt);let Dn=0;for(let mn=0;mn<u;mn++)Dn+=ct[mn]*Tt[mn];if(!(Dn>1e-30)||!Number.isFinite(Dn)){nn=xn>1;break}const ne=_n/Dn;if(!Number.isFinite(ne))return!1;let En=0,ee=0;for(let mn=0;mn<u;mn++)Yn[mn]+=ne*ct[mn],dt[mn]-=ne*Tt[mn],En-=Yn[mn]*(re[mn]+dt[mn]),ee+=dt[mn]*dt[mn];if(!Number.isFinite(ee))return!1;if(ee<=pn||xn>=2&&En!==0&&xn*(En-On)/En<.1)break;On=En,Zt(dt,Vt);let an=0;for(let mn=0;mn<u;mn++)an+=dt[mn]*Vt[mn];if(!Number.isFinite(an)||!(an>=0))return!1;const yn=an/Math.max(_n,1e-30);if(!Number.isFinite(yn)||yn<0)return!1;for(let mn=0;mn<u;mn++)ct[mn]=Vt[mn]+yn*ct[mn];_n=an}if(!nn)return!1;for(let xn=0;xn<u;xn++)if(!Number.isFinite(Yn[xn]))return!1;return!0},Jt=t.refineFocalLength||t.refinePrincipalPoint||t.refineExtraParams,vn=new Uint8Array(n.numCameras);if(Jt)for(let nn=0;nn<n.numCameras;nn++)h[nn].length===0||t.constantCamera?.[nn]||zr(F,nn,n.cameraModel[nn],n.cameraWidth[nn],n.cameraHeight[nn])&&(vn[nn]=1);let Gn=1e4,oe=2,ke=0,At=0,Lt=0,Ft=!0,Xe=!1;for(;At<t.maxIterations;){At+=1;let nn=!0;for(let an=0;an<c;an++){const yn=an*9,mn=an*3,Cn=Jr(en[mn])/Gn,Bn=Jr(en[mn+1])/Gn,$n=Jr(en[mn+2])/Gn;if(!qs(Z[yn]+Cn,Z[yn+1],Z[yn+2],Z[yn+4]+Bn,Z[yn+5],Z[yn+8]+$n,Q,yn)){nn=!1;break}const Tn=Sn[mn],Ln=Sn[mn+1],Kn=Sn[mn+2];Fn[mn]=Q[yn]*Tn+Q[yn+1]*Ln+Q[yn+2]*Kn,Fn[mn+1]=Q[yn+3]*Tn+Q[yn+4]*Ln+Q[yn+5]*Kn,Fn[mn+2]=Q[yn+6]*Tn+Q[yn+7]*Ln+Q[yn+8]*Kn}if(!nn){if(ke+=1,Gn/=oe,oe*=2,ke>=10||Gn<1e-32)break;continue}for(let an=0;an<u;an++)Me[an]=Jr(gn[an])/Gn,re[an]=-wn[an];for(let an=0;an<f;an++){const yn=D[an];if(yn===0)continue;const mn=S[an],Cn=s[an]*3,Bn=Fn[Cn],$n=Fn[Cn+1],Tn=Fn[Cn+2];if(L){const Ln=mn*3;for(let Kn=0;Kn<yn;Kn++)re[O[mn+Kn]]+=N[Ln+Kn*3]*Bn+N[Ln+Kn*3+1]*$n+N[Ln+Kn*3+2]*Tn}else{const Ln=an*6,Kn=U[Ln]*Bn+U[Ln+1]*$n+U[Ln+2]*Tn,me=U[Ln+3]*Bn+U[Ln+4]*$n+U[Ln+5]*Tn;for(let ye=0;ye<yn;ye++){const hn=mn+ye;re[O[hn]]+=R[hn]*Kn+j[hn]*me}}}if(!(u===0?!0:L?Rt():dr())){if(ke+=1,Gn/=oe,oe*=2,ke>=10||Gn<1e-32)break;continue}let pn=!0;for(let an=0;an<u;an++)if(!Number.isFinite(Yn[an])){pn=!1;break}if(!pn){if(ke+=1,Gn/=oe,oe*=2,ke>=10||Gn<1e-32)break;continue}Hn.fill(0);for(let an=0;an<f;an++){const yn=D[an];if(yn===0)continue;const mn=S[an],Cn=s[an]*3;if(L){const Bn=mn*3;for(let $n=0;$n<yn;$n++){const Tn=Yn[O[mn+$n]];Hn[Cn]+=N[Bn+$n*3]*Tn,Hn[Cn+1]+=N[Bn+$n*3+1]*Tn,Hn[Cn+2]+=N[Bn+$n*3+2]*Tn}}else{let Bn=0,$n=0;for(let Ln=0;Ln<yn;Ln++){const Kn=mn+Ln,me=Yn[O[Kn]];Bn+=R[Kn]*me,$n+=j[Kn]*me}const Tn=an*6;Hn[Cn]+=U[Tn]*Bn+U[Tn+3]*$n,Hn[Cn+1]+=U[Tn+1]*Bn+U[Tn+4]*$n,Hn[Cn+2]+=U[Tn+2]*Bn+U[Tn+5]*$n}}for(let an=0;an<c;an++){const yn=an*9,mn=an*3,Cn=-Sn[mn]-Hn[mn],Bn=-Sn[mn+1]-Hn[mn+1],$n=-Sn[mn+2]-Hn[mn+2],Tn=Q[yn]*Cn+Q[yn+1]*Bn+Q[yn+2]*$n,Ln=Q[yn+3]*Cn+Q[yn+4]*Bn+Q[yn+5]*$n,Kn=Q[yn+6]*Cn+Q[yn+7]*Bn+Q[yn+8]*$n;if(!Number.isFinite(Tn)||!Number.isFinite(Ln)||!Number.isFinite(Kn)){pn=!1;break}de[mn]=Tn,de[mn+1]=Ln,de[mn+2]=Kn}if(!pn){if(ke+=1,Gn/=oe,oe*=2,ke>=10||Gn<1e-32)break;continue}ke=0;let _n=0,On=0;for(let an=0;an<f;an++){if(!v[an])continue;const yn=D[an],mn=S[an],Cn=an*6,Bn=s[an]*3,$n=de[Bn],Tn=de[Bn+1],Ln=de[Bn+2];let Kn=U[Cn]*$n+U[Cn+1]*Tn+U[Cn+2]*Ln,me=U[Cn+3]*$n+U[Cn+4]*Tn+U[Cn+5]*Ln;for(let ye=0;ye<yn;ye++){const hn=mn+ye,Vn=Yn[O[hn]];Kn+=R[hn]*Vn,me+=j[hn]*Vn}_n+=G[an*2]*Kn+G[an*2+1]*me,On+=Kn*Kn+me*me}const xn=-(_n+.5*On);E.set(P),B.set(_),k.set(F);for(let an=0;an<n.numImages;an++){if(!g[an])continue;const yn=an*6,mn=y[yn],Cn=y[yn+1],Bn=y[yn+2],$n=mn>=0?Yn[mn]:0,Tn=Cn>=0?Yn[Cn]:0,Ln=Bn>=0?Yn[Bn]:0;($n!==0||Tn!==0||Ln!==0)&&aa($n,Tn,Ln,P,an*9,E,an*9);const Kn=y[yn+3],me=y[yn+4],ye=y[yn+5];Kn>=0&&(B[an*3]+=Yn[Kn]),me>=0&&(B[an*3+1]+=Yn[me]),ye>=0&&(B[an*3+2]+=Yn[ye])}for(let an=0;an<n.numCameras;an++){const yn=h[an];for(let mn=0;mn<yn.length;mn++){const Cn=yn[mn],Bn=A[an*ce+Cn];Bn>=0&&(k[an*ce+Cn]+=Yn[Bn])}}for(let an=0;an<c*3;an++)I[an]=C[an]+de[an];let Dn=!1;if(Jt){for(let an=0;an<n.numCameras;an++)if(!(h[an].length===0||t.constantCamera?.[an]||vn[an])&&zr(k,an,n.cameraModel[an],n.cameraWidth[an],n.cameraHeight[an])){Dn=!0;break}}if(Dn){if(Gn/=oe,oe*=2,Gn<1e-32)break;continue}const ne=xe(E,B,k,I,!1);if(!Number.isFinite(ne.cost)){if(Gn/=oe,oe*=2,Gn<1e-32)break;continue}const En=Qn.cost-ne.cost,ee=xn>0?En/xn:-1;if(ee>.001){Lt+=1,P.set(E),_.set(B),F.set(k),C.set(I);const an=Math.abs(En)<=t.functionTolerance*Math.max(1e-12,Qn.cost);if(an||At>=t.maxIterations){Qn=ne,Ft=!1,an&&(Xe=!0);break}Qn=xe(P,_,F,C,!0),Ft=!0;const yn=2*ee-1,mn=Math.max(1/3,1-yn*yn*yn);if(Gn=Math.min(Gn/mn,1e16),oe=2,Re()<=r){Xe=!0;break}}else if(Gn/=oe,oe*=2,Gn<1e-32)break}if(Lt>0){n.rotation.set(P),n.translation.set(_),Jt&&(n.cameraParams.set(F),n.raysDirty=!0);for(let nn=0;nn<c;nn++){const ln=l[nn]*3;n.xyz[ln]=C[nn*3],n.xyz[ln+1]=C[nn*3+1],n.xyz[ln+2]=C[nn*3+2]}}const jt=Ft?Qn.meanErr:ue(P,_,F,C);return{iterations:At,initialCost:ze,finalCost:Qn.cost,numObservations:f,meanReprojErrorPx:jt,converged:Xe}}var fc=`// ---------------------------------------------------------------------------
// FastMap WebGPU Global SfM Compute Shaders
//   G1: First-order Huber-weighted SO(3) rotation averaging
//   G2: Scale-invariant normalized coplanarity (epipolar) + cheirality-anchor alignment
//   G3: Parallel multi-view DLT triangulation (4x4 cyclic Jacobi in registers)
// ---------------------------------------------------------------------------

struct RowMat3 {
  r0: vec3f,
  r1: vec3f,
  r2: vec3f,
};

struct RotAvgParams {
  numCams: u32,
  numEdges: u32,
  anchorIdx: u32,
  _pad: u32,
  lr: f32,
  delta: f32,
  beta1: f32,
  beta2: f32,
  invBc1: f32,
  invBc2: f32,
  _p0: f32,
  _p1: f32,
};

struct EdgeRec {
  idxA: u32,
  idxB: u32,
  weight: f32,
  _pad: f32,
};

struct EpiParams {
  numCams: u32,
  numCorr: u32,
  numEdges: u32,
  anchorIdx: u32,
  lrC: f32,
  lrR: f32,
  delta: f32,
  lambdaDir: f32,
  beta1: f32,
  beta2: f32,
  invBc1: f32,
  invBc2: f32,
};

struct TriParams {
  numTracks: u32,
  numCams: u32,
  _p0: u32,
  _p1: u32,
  maxReprojPx: f32,
  minTriangCos: f32, // cos(minTriangAngleRad)
  _p2: f32,
  _p3: f32,
};

const GRAD_SCALE_ROT: f32 = 65536.0;
const GRAD_SCALE_EPI: f32 = 32768.0;
const MAX_ROT_EDGE_GRAD: f32 = 0.25;
const MAX_EPI_CORR_GRAD: f32 = 0.5;
const MAX_EPI_EDGE_GRAD: f32 = 16.0;

// Globally unique bindings across all entry points (max 7 storage buffers/stage).
@group(0) @binding(0) var<uniform> rotParams: RotAvgParams;
@group(0) @binding(1) var<storage, read_write> rotMats: array<vec4f>;
@group(0) @binding(2) var<storage, read> rotEdges: array<EdgeRec>;
@group(0) @binding(3) var<storage, read> rotEdgeR: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> gradOmega: array<atomic<i32>>;
@group(0) @binding(5) var<storage, read_write> rotAdamM: array<vec4f>;
@group(0) @binding(6) var<storage, read_write> rotAdamV: array<vec4f>;

@group(0) @binding(7) var<uniform> epiParams: EpiParams;
@group(0) @binding(8) var<storage, read_write> camCenters: array<vec4f>;
@group(0) @binding(9) var<storage, read_write> gradC: array<atomic<i32>>;
@group(0) @binding(10) var<storage, read> epiCorrMeta: array<vec4u>;
@group(0) @binding(11) var<storage, read> epiCorrRays: array<vec4f>;
@group(0) @binding(12) var<storage, read> epiEdgeT: array<vec4f>;
@group(0) @binding(13) var<storage, read_write> epiAdamM: array<vec4f>;
@group(0) @binding(14) var<storage, read_write> epiAdamV: array<vec4f>;

@group(0) @binding(15) var<uniform> triParams: TriParams;
@group(0) @binding(16) var<storage, read> triCamIntr: array<vec4f>;
@group(0) @binding(17) var<storage, read> triTrackPtr: array<u32>;
@group(0) @binding(18) var<storage, read> triObsMeta: array<u32>;
@group(0) @binding(19) var<storage, read> triObsData: array<vec2f>;
@group(0) @binding(20) var<storage, read_write> triOutPts: array<vec4f>;

// ---------------------------------------------------------------------------
// SO(3) / Row-Major 3x3 helpers
// ---------------------------------------------------------------------------

fn loadRot(cam: u32) -> RowMat3 {
  let b = cam * 3u;
  return RowMat3(rotMats[b].xyz, rotMats[b + 1u].xyz, rotMats[b + 2u].xyz);
}

fn loadEdgeRot(e: u32) -> RowMat3 {
  let b = e * 3u;
  return RowMat3(rotEdgeR[b].xyz, rotEdgeR[b + 1u].xyz, rotEdgeR[b + 2u].xyz);
}

fn storeRot(cam: u32, m: RowMat3) {
  let b = cam * 3u;
  rotMats[b] = vec4f(m.r0, 0.0);
  rotMats[b + 1u] = vec4f(m.r1, 0.0);
  rotMats[b + 2u] = vec4f(m.r2, 0.0);
}

fn transposeRot(m: RowMat3) -> RowMat3 {
  return RowMat3(
    vec3f(m.r0.x, m.r1.x, m.r2.x),
    vec3f(m.r0.y, m.r1.y, m.r2.y),
    vec3f(m.r0.z, m.r1.z, m.r2.z),
  );
}

fn mulRot(a: RowMat3, b: RowMat3) -> RowMat3 {
  let bt = transposeRot(b);
  return RowMat3(
    vec3f(dot(a.r0, bt.r0), dot(a.r0, bt.r1), dot(a.r0, bt.r2)),
    vec3f(dot(a.r1, bt.r0), dot(a.r1, bt.r1), dot(a.r1, bt.r2)),
    vec3f(dot(a.r2, bt.r0), dot(a.r2, bt.r1), dot(a.r2, bt.r2)),
  );
}

fn mulRotVec(m: RowMat3, v: vec3f) -> vec3f {
  return vec3f(dot(m.r0, v), dot(m.r1, v), dot(m.r2, v));
}

fn mulRotTVec(m: RowMat3, v: vec3f) -> vec3f {
  return m.r0 * v.x + m.r1 * v.y + m.r2 * v.z;
}

fn so3Exp(w: vec3f) -> RowMat3 {
  let t2 = dot(w, w);
  var a = 1.0 - t2 / 6.0;
  var b = 0.5 - t2 / 24.0;
  if (t2 >= 1e-8) {
    let t = max(sqrt(t2), 1e-4);
    a = sin(t) / t;
    b = (1.0 - cos(t)) / max(t2, 1e-8);
  }
  let wx2 = w.x * w.x;
  let wy2 = w.y * w.y;
  let wz2 = w.z * w.z;
  let wxy = w.x * w.y;
  let wxz = w.x * w.z;
  let wyz = w.y * w.z;
  return RowMat3(
    vec3f(1.0 - b * (wy2 + wz2), b * wxy - a * w.z, b * wxz + a * w.y),
    vec3f(b * wxy + a * w.z, 1.0 - b * (wx2 + wz2), b * wyz - a * w.x),
    vec3f(b * wxz - a * w.y, b * wyz + a * w.x, 1.0 - b * (wx2 + wy2)),
  );
}

fn so3Log(m: RowMat3) -> vec3f {
  let tr = m.r0.x + m.r1.y + m.r2.z;
  let cosTheta = clamp((tr - 1.0) * 0.5, -1.0, 1.0);
  let theta = acos(cosTheta);
  let v = vec3f(m.r2.y - m.r1.z, m.r0.z - m.r2.x, m.r1.x - m.r0.y);
  if (theta < 1e-4) {
    return 0.5 * v;
  }
  let s = sin(theta);
  if (abs(s) > 1e-4) {
    return (0.5 * theta / s) * v;
  }
  // Near pi: extract dominant axis from symmetric part (R + I) / 2.
  let d = vec3f(
    max(0.0, (m.r0.x + 1.0) * 0.5),
    max(0.0, (m.r1.y + 1.0) * 0.5),
    max(0.0, (m.r2.z + 1.0) * 0.5),
  );
  var axis = vec3f(1.0, 0.0, 0.0);
  if (d.x >= d.y && d.x >= d.z) {
    axis = normalize(vec3f(sqrt(d.x), (m.r0.y + m.r1.x) * 0.25 / max(1e-6, sqrt(d.x)), (m.r0.z + m.r2.x) * 0.25 / max(1e-6, sqrt(d.x))));
  } else if (d.y >= d.z) {
    axis = normalize(vec3f((m.r0.y + m.r1.x) * 0.25 / max(1e-6, sqrt(d.y)), sqrt(d.y), (m.r1.z + m.r2.y) * 0.25 / max(1e-6, sqrt(d.y))));
  } else {
    axis = normalize(vec3f((m.r0.z + m.r2.x) * 0.25 / max(1e-6, sqrt(d.z)), (m.r1.z + m.r2.y) * 0.25 / max(1e-6, sqrt(d.z)), sqrt(d.z)));
  }
  return axis * theta;
}

fn orthonormalize(m: RowMat3) -> RowMat3 {
  let l0 = max(1e-8, length(m.r0));
  let r0 = m.r0 / l0;
  let r1Raw = m.r1 - dot(m.r1, r0) * r0;
  let l1 = max(1e-8, length(r1Raw));
  let r1 = r1Raw / l1;
  let r2 = cross(r0, r1);
  return RowMat3(r0, r1, r2);
}

// ---------------------------------------------------------------------------
// G1: GPU SO(3) Rotation Averaging
// ---------------------------------------------------------------------------

@compute @workgroup_size(128)
fn rotAvgZeroGrad(@builtin(global_invocation_id) gid: vec3u) {
  let cam = gid.x;
  if (cam >= rotParams.numCams) { return; }
  let b = cam * 3u;
  atomicStore(&gradOmega[b], 0);
  atomicStore(&gradOmega[b + 1u], 0);
  atomicStore(&gradOmega[b + 2u], 0);
  rotAdamM[cam] = vec4f(0.0);
  rotAdamV[cam] = vec4f(0.0);
}

@compute @workgroup_size(128)
fn rotAvgPairGrad(@builtin(global_invocation_id) gid: vec3u) {
  let e = gid.x;
  if (e >= rotParams.numEdges) { return; }
  let edge = rotEdges[e];
  let Ri = loadRot(edge.idxA);
  let Rj = loadRot(edge.idxB);
  let Rij = loadEdgeRot(e);

  // E = R_j^T * R_ij * R_i  (should equal I)
  let RjT = transposeRot(Rj);
  let E = mulRot(mulRot(RjT, Rij), Ri);
  let theta = so3Log(E);
  let r = length(theta);
  let hw = select(rotParams.delta / max(r, 1e-8), 1.0, r <= rotParams.delta);
  let g = clamp(edge.weight * hw * theta, vec3f(-MAX_ROT_EDGE_GRAD), vec3f(MAX_ROT_EDGE_GRAD));

  let gi = vec3i(round(g * GRAD_SCALE_ROT));
  let bi = edge.idxA * 3u;
  let bj = edge.idxB * 3u;
  // Right-perturbation R_k <- R_k exp(d_k): dE ~ d_i - d_j => +g on i, -g on j.
  atomicAdd(&gradOmega[bi], gi.x);
  atomicAdd(&gradOmega[bi + 1u], gi.y);
  atomicAdd(&gradOmega[bi + 2u], gi.z);
  atomicAdd(&gradOmega[bj], -gi.x);
  atomicAdd(&gradOmega[bj + 1u], -gi.y);
  atomicAdd(&gradOmega[bj + 2u], -gi.z);
}

@compute @workgroup_size(128)
fn rotAvgAdamStep(@builtin(global_invocation_id) gid: vec3u) {
  let cam = gid.x;
  if (cam >= rotParams.numCams) { return; }
  let b = cam * 3u;
  let gx = f32(atomicExchange(&gradOmega[b], 0)) / GRAD_SCALE_ROT;
  let gy = f32(atomicExchange(&gradOmega[b + 1u], 0)) / GRAD_SCALE_ROT;
  let gz = f32(atomicExchange(&gradOmega[b + 2u], 0)) / GRAD_SCALE_ROT;
  if (cam == rotParams.anchorIdx) { return; }

  let g = vec3f(gx, gy, gz);
  let m = rotParams.beta1 * rotAdamM[cam].xyz + (1.0 - rotParams.beta1) * g;
  let v = rotParams.beta2 * rotAdamV[cam].xyz + (1.0 - rotParams.beta2) * (g * g);
  rotAdamM[cam] = vec4f(m, 0.0);
  rotAdamV[cam] = vec4f(v, 0.0);

  let mHat = m * rotParams.invBc1;
  let vHat = v * rotParams.invBc2;
  var step = -rotParams.lr * mHat / (sqrt(vHat) + vec3f(1e-8));
  let sLen = length(step);
  if (sLen > 0.15) {
    step = step * (0.15 / sLen);
  }
  let Rold = loadRot(cam);
  let Rnew = orthonormalize(mulRot(Rold, so3Exp(step)));
  storeRot(cam, Rnew);
}

// ---------------------------------------------------------------------------
// G2: FastMap Normalized Coplanarity (Epipolar) + Anchor Alignment
// ---------------------------------------------------------------------------

@compute @workgroup_size(128)
fn epipolarZeroGrad(@builtin(global_invocation_id) gid: vec3u) {
  let cam = gid.x;
  if (cam >= epiParams.numCams) { return; }
  let b = cam * 3u;
  atomicStore(&gradC[b], 0);
  atomicStore(&gradC[b + 1u], 0);
  atomicStore(&gradC[b + 2u], 0);
  atomicStore(&gradOmega[b], 0);
  atomicStore(&gradOmega[b + 1u], 0);
  atomicStore(&gradOmega[b + 2u], 0);
  let a = cam * 2u;
  epiAdamM[a] = vec4f(0.0);
  epiAdamM[a + 1u] = vec4f(0.0);
  epiAdamV[a] = vec4f(0.0);
  epiAdamV[a + 1u] = vec4f(0.0);
}

@compute @workgroup_size(128)
fn epipolarPairGrad(@builtin(global_invocation_id) gid: vec3u) {
  let m = gid.x;
  if (m >= epiParams.numCorr) { return; }
  let cMeta = epiCorrMeta[m];
  let camI = cMeta.x;
  let camJ = cMeta.y;
  let w = bitcast<f32>(cMeta.z);
  let rays = epiCorrRays[m];

  let Ri = loadRot(camI);
  let Rj = loadRot(camJ);
  let xi = normalize(vec3f(rays.x, rays.y, 1.0));
  let xj = normalize(vec3f(rays.z, rays.w, 1.0));
  let ui = mulRotTVec(Ri, xi);
  let uj = mulRotTVec(Rj, xj);

  let Ci = camCenters[camI].xyz;
  let Cj = camCenters[camJ].xyz;
  let bVec = Cj - Ci;
  let nb = sqrt(dot(bVec, bVec) + 1e-8);
  let bHat = bVec / nb;

  let eVec = cross(ui, uj);
  let ne = sqrt(dot(eVec, eVec) + 1e-4);
  let eHat = eVec / ne;
  let r = dot(bHat, eHat);
  let invD = 1.0 / max(1e-5, epiParams.delta);
  let u = r * invD;
  // Normalize Pseudo-Huber derivative by delta so fine-stage gradients do not
  // quantize to 0 under GRAD_SCALE_EPI = 32768.0. Floor ne with 1e-4 so
  // near-collinear rays (< 0.6 deg parallax) cannot blow up 1/ne.
  let dLdr = w * u * inverseSqrt(1.0 + u * u);

  let gb = clamp(dLdr * (eHat - r * bHat) / nb, vec3f(-MAX_EPI_CORR_GRAD), vec3f(MAX_EPI_CORR_GRAD));
  let ge = dLdr * (bHat - r * eHat) / ne;
  let gui = cross(uj, ge);
  let guj = cross(ge, ui);
  let gwi = clamp(cross(gui, ui), vec3f(-MAX_EPI_CORR_GRAD), vec3f(MAX_EPI_CORR_GRAD));
  let gwj = clamp(cross(guj, uj), vec3f(-MAX_EPI_CORR_GRAD), vec3f(MAX_EPI_CORR_GRAD));

  let qGb = vec3i(round(gb * GRAD_SCALE_EPI));
  let qGwi = vec3i(round(gwi * GRAD_SCALE_EPI));
  let qGwj = vec3i(round(gwj * GRAD_SCALE_EPI));
  let bi = camI * 3u;
  let bj = camJ * 3u;

  atomicAdd(&gradC[bi], -qGb.x);
  atomicAdd(&gradC[bi + 1u], -qGb.y);
  atomicAdd(&gradC[bi + 2u], -qGb.z);
  atomicAdd(&gradC[bj], qGb.x);
  atomicAdd(&gradC[bj + 1u], qGb.y);
  atomicAdd(&gradC[bj + 2u], qGb.z);

  atomicAdd(&gradOmega[bi], qGwi.x);
  atomicAdd(&gradOmega[bi + 1u], qGwi.y);
  atomicAdd(&gradOmega[bi + 2u], qGwi.z);
  atomicAdd(&gradOmega[bj], qGwj.x);
  atomicAdd(&gradOmega[bj + 1u], qGwj.y);
  atomicAdd(&gradOmega[bj + 2u], qGwj.z);
}

@compute @workgroup_size(128)
fn epipolarEdgeGrad(@builtin(global_invocation_id) gid: vec3u) {
  let e = gid.x;
  if (e >= epiParams.numEdges) { return; }
  let edge = rotEdges[e];
  let tw = epiEdgeT[e];
  let Rj = loadRot(edge.idxB);
  // World baseline direction from A to B: b_dir = -R_B^T * t_ab
  let bDir = -mulRotTVec(Rj, tw.xyz);

  let Ci = camCenters[edge.idxA].xyz;
  let Cj = camCenters[edge.idxB].xyz;
  let bVec = Cj - Ci;
  let nb = sqrt(dot(bVec, bVec) + 1e-6);
  let bHat = bVec / nb;

  let c = dot(bHat, bDir);
  let robustScale = inverseSqrt(1.0 + max(0.0, 1.0 - c) * 4.0);
  let coeff = -epiParams.lambdaDir * tw.w * robustScale;
  let gb = clamp(coeff * (bDir - c * bHat) / nb, vec3f(-MAX_EPI_EDGE_GRAD), vec3f(MAX_EPI_EDGE_GRAD));
  let qGb = vec3i(round(gb * GRAD_SCALE_EPI));
  let bi = edge.idxA * 3u;
  let bj = edge.idxB * 3u;
  atomicAdd(&gradC[bi], -qGb.x);
  atomicAdd(&gradC[bi + 1u], -qGb.y);
  atomicAdd(&gradC[bi + 2u], -qGb.z);
  atomicAdd(&gradC[bj], qGb.x);
  atomicAdd(&gradC[bj + 1u], qGb.y);
  atomicAdd(&gradC[bj + 2u], qGb.z);
}

var<workgroup> wgAnchorPos: vec3f;
var<workgroup> wgSumSq: array<f32, 256>;
var<workgroup> wgInvRms: f32;

@compute @workgroup_size(256)
fn epipolarAdamStep(@builtin(local_invocation_id) lidVec: vec3u) {
  let lid = lidVec.x;
  let n = epiParams.numCams;
  let anchor = epiParams.anchorIdx;

  // Phase 1: Per-camera Adam updates on C and R (grid-stride for any n).
  var cam = lid;
  loop {
    if (cam >= n) { break; }
    let b = cam * 3u;
    let gC = vec3f(
      f32(atomicExchange(&gradC[b], 0)) / GRAD_SCALE_EPI,
      f32(atomicExchange(&gradC[b + 1u], 0)) / GRAD_SCALE_EPI,
      f32(atomicExchange(&gradC[b + 2u], 0)) / GRAD_SCALE_EPI,
    );
    let gW = vec3f(
      f32(atomicExchange(&gradOmega[b], 0)) / GRAD_SCALE_EPI,
      f32(atomicExchange(&gradOmega[b + 1u], 0)) / GRAD_SCALE_EPI,
      f32(atomicExchange(&gradOmega[b + 2u], 0)) / GRAD_SCALE_EPI,
    );
    if (cam != anchor) {
      let mC = epiParams.beta1 * epiAdamM[cam].xyz + (1.0 - epiParams.beta1) * gC;
      let vC = epiParams.beta2 * epiAdamV[cam].xyz + (1.0 - epiParams.beta2) * (gC * gC);
      epiAdamM[cam] = vec4f(mC, 0.0);
      epiAdamV[cam] = vec4f(vC, 0.0);
      var stepC = -epiParams.lrC * (mC * epiParams.invBc1) / (sqrt(max(vec3f(0.0), vC * epiParams.invBc2)) + vec3f(1e-8));
      let lenC = length(stepC);
      if (lenC > 0.25) { stepC = stepC * (0.25 / max(lenC, 1e-8)); }
      camCenters[cam] = vec4f(camCenters[cam].xyz + stepC, 0.0);

      if (epiParams.lrR > 0.0) {
        let mW = epiParams.beta1 * epiAdamM[n + cam].xyz + (1.0 - epiParams.beta1) * gW;
        let vW = epiParams.beta2 * epiAdamV[n + cam].xyz + (1.0 - epiParams.beta2) * (gW * gW);
        epiAdamM[n + cam] = vec4f(mW, 0.0);
        epiAdamV[n + cam] = vec4f(vW, 0.0);
        var stepW = -epiParams.lrR * (mW * epiParams.invBc1) / (sqrt(max(vec3f(0.0), vW * epiParams.invBc2)) + vec3f(1e-8));
        let lenW = length(stepW);
        if (lenW > 0.05) { stepW = stepW * (0.05 / max(lenW, 1e-8)); }
        let Rold = loadRot(cam);
        storeRot(cam, orthonormalize(mulRot(Rold, so3Exp(stepW))));
      }
    }
    cam += 256u;
  }
  workgroupBarrier();

  // Phase 2: Pin anchor to origin.
  if (lid == 0u) {
    wgAnchorPos = camCenters[anchor].xyz;
  }
  workgroupBarrier();

  var localSq = 0.0;
  cam = lid;
  loop {
    if (cam >= n) { break; }
    let shifted = camCenters[cam].xyz - wgAnchorPos;
    camCenters[cam] = vec4f(shifted, 0.0);
    localSq += dot(shifted, shifted);
    cam += 256u;
  }
  wgSumSq[lid] = localSq;
  workgroupBarrier();

  // Uniform unrolled tree reduction for RMS scale (0 barriers inside loops).
  if (lid < 128u) { wgSumSq[lid] = wgSumSq[lid] + wgSumSq[lid + 128u]; }
  workgroupBarrier();
  if (lid < 64u) { wgSumSq[lid] = wgSumSq[lid] + wgSumSq[lid + 64u]; }
  workgroupBarrier();
  if (lid < 32u) { wgSumSq[lid] = wgSumSq[lid] + wgSumSq[lid + 32u]; }
  workgroupBarrier();
  if (lid < 16u) { wgSumSq[lid] = wgSumSq[lid] + wgSumSq[lid + 16u]; }
  workgroupBarrier();
  if (lid < 8u) { wgSumSq[lid] = wgSumSq[lid] + wgSumSq[lid + 8u]; }
  workgroupBarrier();
  if (lid < 4u) { wgSumSq[lid] = wgSumSq[lid] + wgSumSq[lid + 4u]; }
  workgroupBarrier();
  if (lid < 2u) { wgSumSq[lid] = wgSumSq[lid] + wgSumSq[lid + 2u]; }
  workgroupBarrier();
  if (lid < 1u) { wgSumSq[lid] = wgSumSq[lid] + wgSumSq[lid + 1u]; }
  workgroupBarrier();

  if (lid == 0u) {
    let rms = sqrt(max(0.0, wgSumSq[0] / f32(max(1u, n))));
    wgInvRms = select(1.0, 1.0 / max(rms, 1e-6), rms > 1e-6);
  }
  workgroupBarrier();

  cam = lid;
  loop {
    if (cam >= n) { break; }
    camCenters[cam] = vec4f(camCenters[cam].xyz * wgInvRms, 0.0);
    cam += 256u;
  }
}

// ---------------------------------------------------------------------------
// G3: Parallel Multi-View DLT Triangulation (4x4 Cyclic Jacobi)
// ---------------------------------------------------------------------------

fn m4Get(m: ptr<function, array<f32, 16>>, r: u32, c: u32) -> f32 {
  return (*m)[r * 4u + c];
}

fn m4Set(m: ptr<function, array<f32, 16>>, r: u32, c: u32, val: f32) {
  (*m)[r * 4u + c] = val;
}

fn solveDlt4x4(mIn: array<f32, 16>) -> vec4f {
  var M = mIn;
  var diagMax = 1e-12;
  for (var i = 0u; i < 4u; i++) {
    diagMax = max(diagMax, abs(M[i * 4u + i]));
  }
  let invScale = 1.0 / diagMax;
  for (var r = 0u; r < 4u; r++) {
    for (var c = r; c < 4u; c++) {
      let val = M[r * 4u + c] * invScale;
      M[r * 4u + c] = val;
      M[c * 4u + r] = val;
    }
  }

  var V: array<f32, 16>;
  for (var i = 0u; i < 16u; i++) { V[i] = 0.0; }
  V[0] = 1.0; V[5] = 1.0; V[10] = 1.0; V[15] = 1.0;

  let pairP = array<u32, 6>(0u, 0u, 0u, 1u, 1u, 2u);
  let pairQ = array<u32, 6>(1u, 2u, 3u, 2u, 3u, 3u);

  for (var sweep = 0u; sweep < 14u; sweep++) {
    for (var idx = 0u; idx < 6u; idx++) {
      let p = pairP[idx];
      let q = pairQ[idx];
      let apq = m4Get(&M, p, q);
      if (abs(apq) <= 1e-11) { continue; }
      let app = m4Get(&M, p, p);
      let aqq = m4Get(&M, q, q);
      let tau = (aqq - app) / (2.0 * apq);
      let tStep = select(
        -1.0 / (-tau + sqrt(1.0 + tau * tau)),
        1.0 / (tau + sqrt(1.0 + tau * tau)),
        tau >= 0.0,
      );
      let cRot = inverseSqrt(1.0 + tStep * tStep);
      let sRot = tStep * cRot;

      m4Set(&M, p, p, app - tStep * apq);
      m4Set(&M, q, q, aqq + tStep * apq);
      m4Set(&M, p, q, 0.0);
      m4Set(&M, q, p, 0.0);

      for (var r = 0u; r < 4u; r++) {
        if (r == p || r == q) { continue; }
        let arp = m4Get(&M, r, p);
        let arq = m4Get(&M, r, q);
        let nrp = cRot * arp - sRot * arq;
        let nrq = sRot * arp + cRot * arq;
        m4Set(&M, r, p, nrp);
        m4Set(&M, p, r, nrp);
        m4Set(&M, r, q, nrq);
        m4Set(&M, q, r, nrq);
      }
      for (var r = 0u; r < 4u; r++) {
        let vrp = m4Get(&V, r, p);
        let vrq = m4Get(&V, r, q);
        m4Set(&V, r, p, cRot * vrp - sRot * vrq);
        m4Set(&V, r, q, sRot * vrp + cRot * vrq);
      }
    }
  }

  var minCol = 0u;
  var minEig = M[0];
  for (var i = 1u; i < 4u; i++) {
    let e = M[i * 4u + i];
    if (e < minEig) {
      minEig = e;
      minCol = i;
    }
  }

  let vw = m4Get(&V, 3u, minCol);
  if (abs(vw) < 1e-6) {
    return vec4f(0.0, 0.0, 0.0, 0.0);
  }
  let X = vec3f(m4Get(&V, 0u, minCol), m4Get(&V, 1u, minCol), m4Get(&V, 2u, minCol)) / vw;
  if (!(all(X == X)) || length(X) > 1e5) {
    return vec4f(0.0, 0.0, 0.0, 0.0);
  }
  return vec4f(X, 1.0);
}

fn obsReprojErr(cam: u32, od: vec2f, X: vec3f) -> f32 {
  let R = loadRot(cam);
  let C = camCenters[cam].xyz;
  let xc = mulRotVec(R, X - C);
  if (!(xc.z > 1e-4)) {
    return 1e9;
  }
  let intr = triCamIntr[cam];
  // Compare directly in undistorted pixel space without redundant principal-point terms.
  return length(vec2f(intr.x * (xc.x / xc.z - od.x), intr.y * (xc.y / xc.z - od.y)));
}

@compute @workgroup_size(64)
fn triangulateTracks(@builtin(global_invocation_id) gid: vec3u) {
  let tIdx = gid.x;
  if (tIdx >= triParams.numTracks) { return; }

  let start = triTrackPtr[tIdx];
  let end = triTrackPtr[tIdx + 1u];
  let nObs = end - start;
  if (nObs < 2u) {
    triOutPts[tIdx] = vec4f(0.0, 0.0, 0.0, -1.0);
    return;
  }

  // Symmetric 4x4 normal matrix M = sum (a a^T + b b^T)
  var M: array<f32, 16>;
  for (var i = 0u; i < 16u; i++) { M[i] = 0.0; }

  for (var k = start; k < end; k++) {
    let cam = triObsMeta[k];
    let od = triObsData[k];
    let xn = od.x;
    let yn = od.y;

    let R = loadRot(cam);
    let C = camCenters[cam].xyz;
    let t = -mulRotVec(R, C);
    let p0 = vec4f(R.r0, t.x);
    let p1 = vec4f(R.r1, t.y);
    let p2 = vec4f(R.r2, t.z);

    let w = inverseSqrt(1.0 + xn * xn + yn * yn);
    let a = (xn * p2 - p0) * w;
    let b = (yn * p2 - p1) * w;

    for (var r = 0u; r < 4u; r++) {
      let ar = a[r];
      let br = b[r];
      for (var c = r; c < 4u; c++) {
        M[r * 4u + c] += ar * a[c] + br * b[c];
      }
    }
  }

  let sol1 = solveDlt4x4(M);
  if (sol1.w < 0.5) {
    triOutPts[tIdx] = vec4f(0.0, 0.0, 0.0, -1.0);
    return;
  }
  var X = sol1.xyz;

  // 2nd-pass inlier-only DLT refit when nObs >= 3 and some (not all) observations exceed 1.5x threshold.
  if (nObs >= 3u) {
    let refitThresh = triParams.maxReprojPx * 1.5;
    var inlierCount1 = 0u;
    for (var k = start; k < end; k++) {
      let err1 = obsReprojErr(triObsMeta[k], triObsData[k], X);
      if (err1 <= refitThresh) {
        inlierCount1 += 1u;
      }
    }
    if (inlierCount1 >= 2u && inlierCount1 < nObs) {
      var M2: array<f32, 16>;
      for (var i = 0u; i < 16u; i++) { M2[i] = 0.0; }
      for (var k = start; k < end; k++) {
        let cam = triObsMeta[k];
        let od = triObsData[k];
        let err1 = obsReprojErr(cam, od, X);
        if (err1 > refitThresh) { continue; }

        let xn = od.x;
        let yn = od.y;
        let R = loadRot(cam);
        let C = camCenters[cam].xyz;
        let t = -mulRotVec(R, C);
        let p0 = vec4f(R.r0, t.x);
        let p1 = vec4f(R.r1, t.y);
        let p2 = vec4f(R.r2, t.z);
        let w = inverseSqrt(1.0 + xn * xn + yn * yn);
        let a = (xn * p2 - p0) * w;
        let b = (yn * p2 - p1) * w;
        for (var r = 0u; r < 4u; r++) {
          let ar = a[r];
          let br = b[r];
          for (var c = r; c < 4u; c++) {
            M2[r * 4u + c] += ar * a[c] + br * b[c];
          }
        }
      }
      let sol2 = solveDlt4x4(M2);
      if (sol2.w > 0.5) {
        X = sol2.xyz;
      }
    }
  }

  // Verify positive depth, reprojection error, and minimum triangulation parallax angle over inliers.
  var errSum = 0.0;
  var inlierCount = 0u;
  var ray0 = vec3f(0.0, 0.0, 1.0);
  var rayFar = vec3f(0.0, 0.0, 1.0);
  var minDot = 1.0;

  for (var k = start; k < end; k++) {
    let cam = triObsMeta[k];
    let od = triObsData[k];
    let err = obsReprojErr(cam, od, X);
    if (!(err <= triParams.maxReprojPx)) {
      continue;
    }
    errSum += err;

    let dW = X - camCenters[cam].xyz;
    let dLen = length(dW);
    if (dLen > 1e-6) {
      let ray = dW / dLen;
      if (inlierCount == 0u) {
        ray0 = ray;
        rayFar = ray;
      } else {
        let d0 = dot(ray0, ray);
        let df = dot(rayFar, ray);
        if (d0 < minDot) {
          minDot = d0;
          rayFar = ray;
        }
        if (df < minDot) {
          minDot = df;
        }
      }
    }
    inlierCount += 1u;
  }

  if (inlierCount < 2u || minDot > triParams.minTriangCos) {
    triOutPts[tIdx] = vec4f(0.0, 0.0, 0.0, -1.0);
    return;
  }

  triOutPts[tIdx] = vec4f(X, errSum / f32(inlierCount));
}
`;const io=new WeakMap;function le(n,e,t=!1){return{binding:n,visibility:GPUShaderStage.COMPUTE,buffer:t?{type:e,hasDynamicOffset:!0}:{type:e}}}async function br(n,e,t,r){const o=n.createBindGroupLayout({label:`global-sfm:${t}:bgl`,entries:r}),l=n.createPipelineLayout({label:`global-sfm:${t}:pl`,bindGroupLayouts:[o]}),c=await n.createComputePipelineAsync({label:`global-sfm:${t}`,layout:l,compute:{module:e,entryPoint:t}});return{layout:o,pipeline:c}}function ia(n){const e=io.get(n);if(e)return e;const t=(async()=>{n.pushErrorScope("validation"),n.pushErrorScope("out-of-memory");try{const r=n.createShaderModule({label:"global-sfm-wgsl",code:fc}),[o,l,c,f,i,u,a,s]=await Promise.all([br(n,r,"rotAvgZeroGrad",[le(0,"uniform",!0),le(4,"storage"),le(5,"storage"),le(6,"storage")]),br(n,r,"rotAvgPairGrad",[le(0,"uniform",!0),le(1,"storage"),le(2,"read-only-storage"),le(3,"read-only-storage"),le(4,"storage")]),br(n,r,"rotAvgAdamStep",[le(0,"uniform",!0),le(1,"storage"),le(4,"storage"),le(5,"storage"),le(6,"storage")]),br(n,r,"epipolarZeroGrad",[le(7,"uniform",!0),le(9,"storage"),le(4,"storage"),le(13,"storage"),le(14,"storage")]),br(n,r,"epipolarPairGrad",[le(7,"uniform",!0),le(1,"storage"),le(8,"storage"),le(10,"read-only-storage"),le(11,"read-only-storage"),le(9,"storage"),le(4,"storage")]),br(n,r,"epipolarEdgeGrad",[le(7,"uniform",!0),le(1,"storage"),le(8,"storage"),le(2,"read-only-storage"),le(12,"read-only-storage"),le(9,"storage")]),br(n,r,"epipolarAdamStep",[le(7,"uniform",!0),le(1,"storage"),le(8,"storage"),le(9,"storage"),le(4,"storage"),le(13,"storage"),le(14,"storage")]),br(n,r,"triangulateTracks",[le(15,"uniform"),le(1,"storage"),le(8,"storage"),le(16,"read-only-storage"),le(17,"read-only-storage"),le(18,"read-only-storage"),le(19,"read-only-storage"),le(20,"storage")])]),d=await n.popErrorScope(),w=await n.popErrorScope();return d||w?(io.delete(n),null):{rotAvgZeroGrad:o,rotAvgPairGrad:l,rotAvgAdamStep:c,epipolarZeroGrad:f,epipolarPairGrad:i,epipolarEdgeGrad:u,epipolarAdamStep:a,triangulateTracks:s}}catch{try{await n.popErrorScope()}catch{}try{await n.popErrorScope()}catch{}return io.delete(n),null}})();return io.set(n,t),t}function je(n,e,t,r,o){const l=Math.max(16,Math.ceil(r/16)*16),c=n.createBuffer({label:`global-sfm:${t}`,size:l,usage:o});return e.push(c),c}function St(n,e,t){t.byteLength!==0&&n.queue.writeBuffer(e,0,t.buffer,t.byteOffset,t.byteLength)}function Pr(n,e,t){return n.createBindGroup({layout:e.layout,entries:t.map(([r,o,l])=>({binding:r,resource:l!==void 0?{buffer:o,offset:0,size:l}:{buffer:o}}))})}async function So(n,e){await n.mapAsync(GPUMapMode.READ,0,e);const t=new Float32Array(n.getMappedRange(0,e).slice(0));return n.unmap(),t}function sa(n){const e=n.limits?.maxComputeWorkgroupsPerDimension;return typeof e=="number"&&Number.isFinite(e)&&e>0?e:65535}function ca(n){if(!(typeof n.pushErrorScope=="function"&&typeof n.popErrorScope=="function"))return async()=>!1;n.pushErrorScope("out-of-memory"),n.pushErrorScope("validation");let t=!0;return async()=>{if(!t)return!1;t=!1;const r=await n.popErrorScope().catch(()=>null),o=await n.popErrorScope().catch(()=>null);return!!(r||o)}}function ua(n,e){const t=new Float32Array(e*12);for(let r=0;r<e;r++){const o=r*9,l=r*12;t[l]=n[o],t[l+1]=n[o+1],t[l+2]=n[o+2],t[l+4]=n[o+3],t[l+5]=n[o+4],t[l+6]=n[o+5],t[l+8]=n[o+6],t[l+9]=n[o+7],t[l+10]=n[o+8]}return t}function li(n,e){const t=new Float64Array(e*9);for(let r=0;r<e;r++){const o=r*12,l=r*9;t[l]=n[o],t[l+1]=n[o+1],t[l+2]=n[o+2],t[l+3]=n[o+4],t[l+4]=n[o+5],t[l+5]=n[o+6],t[l+6]=n[o+8],t[l+7]=n[o+9],t[l+8]=n[o+10]}return t}function fi(n,e){const t=new Float32Array(e*4);for(let r=0;r<e;r++)t[r*4]=n[r*3],t[r*4+1]=n[r*3+1],t[r*4+2]=n[r*3+2];return t}function dc(n,e){const t=new Float64Array(e*3);for(let r=0;r<e;r++)t[r*3]=n[r*4],t[r*3+1]=n[r*4+1],t[r*3+2]=n[r*4+2];return t}function di(n){const e=n.length,t=new ArrayBuffer(Math.max(16,e*16)),r=new Uint32Array(t),o=new Float32Array(t),l=new Float32Array(Math.max(16,e*12)),c=new Float32Array(Math.max(16,e*4));let f=0,i=0;for(let s=0;s<e;s++){const d=n[s];f+=d.weight;const w=d.parallaxDeg!==void 0?Math.max(.05,Math.min(1,Math.pow(d.parallaxDeg/2,2))):1;i+=d.weight*w}f=e>0?f/e:1,i=e>0?i/e:1;const u=f>1e-12?1/f:1,a=i>1e-12?1/i:1;for(let s=0;s<e;s++){const d=n[s],w=d.weight*u,m=d.parallaxDeg!==void 0?Math.max(.05,Math.min(1,Math.pow(d.parallaxDeg/2,2))):1,g=d.weight*m*a;r[s*4]=d.idxA,r[s*4+1]=d.idxB,o[s*4+2]=w,o[s*4+3]=0;const y=d.R_ab,p=s*12;l[p]=y[0],l[p+1]=y[1],l[p+2]=y[2],l[p+4]=y[3],l[p+5]=y[4],l[p+6]=y[5],l[p+8]=y[6],l[p+9]=y[7],l[p+10]=y[8];const b=d.t_ab,x=s*4;c[x]=b[0],c[x+1]=b[1],c[x+2]=b[2],c[x+3]=g}return{edgeRecs:t,edgeR:l,edgeT:c}}async function pc(n,e,t,r,o=0,l=250){if(e<2||r.length===0||l<=0)return{rotations:new Float64Array(t)};const c=await ia(n);if(!c)return null;const f=Math.ceil(e/128),i=Math.ceil(r.length/128),u=sa(n);if(f>u||i>u)return null;const a=[],s=ca(n);try{const d=ua(t,e),{edgeRecs:w,edgeR:m}=di(r),g=d.byteLength,y=je(n,a,"rotMats",g,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC),p=je(n,a,"rotEdges",w.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),b=je(n,a,"rotEdgeR",m.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),x=je(n,a,"gradOmega",e*12,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),h=je(n,a,"rotAdamM",e*16,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),A=je(n,a,"rotAdamV",e*16,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),S=je(n,a,"rotStage",g,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),P=48,_=Math.max(256,n.limits.minUniformBufferOffsetAlignment),F=new ArrayBuffer(l*_),C=.9,E=.999;for(let G=0;G<l;G++){const R=G*_,j=new Uint32Array(F,R,4),U=new Float32Array(F,R+16,8),q=G/Math.max(1,l-1),L=(15-12.5*q)*Math.PI/180,N=.002+.038*.5*(1+Math.cos(Math.PI*q));j[0]=e,j[1]=r.length,j[2]=o,j[3]=0,U[0]=N,U[1]=L,U[2]=C,U[3]=E,U[4]=1/(1-Math.pow(C,G+1)),U[5]=1/(1-Math.pow(E,G+1))}const B=je(n,a,"rotParamU",F.byteLength,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST);St(n,y,d),St(n,p,new Uint8Array(w)),St(n,b,m),St(n,B,new Uint8Array(F));const k=Pr(n,c.rotAvgZeroGrad,[[0,B,P],[4,x],[5,h],[6,A]]),I=Pr(n,c.rotAvgPairGrad,[[0,B,P],[1,y],[2,p],[3,b],[4,x]]),T=Pr(n,c.rotAvgAdamStep,[[0,B,P],[1,y],[4,x],[5,h],[6,A]]),D=n.createCommandEncoder({label:"global-sfm:rotAvg"}),v=D.beginComputePass();for(let G=0;G<l;G++){const R=[G*_];G===0&&(v.setPipeline(c.rotAvgZeroGrad.pipeline),v.setBindGroup(0,k,R),v.dispatchWorkgroups(f)),v.setPipeline(c.rotAvgPairGrad.pipeline),v.setBindGroup(0,I,R),v.dispatchWorkgroups(i),v.setPipeline(c.rotAvgAdamStep.pipeline),v.setBindGroup(0,T,R),v.dispatchWorkgroups(f)}if(v.end(),D.copyBufferToBuffer(y,0,S,0,g),n.queue.submit([D.finish()]),await s())return null;const O=await So(S,g);return{rotations:li(O,e)}}catch{return await s(),null}finally{await s();for(const d of a)d.destroy()}}async function mc(n,e,t,r,o,l,c,f=0,i=300){const u=c.length>>>2;if(e<2||o.length===0||u===0||i<=0)return{rotations:new Float64Array(t),centers:new Float64Array(r)};const a=await ia(n);if(!a)return null;const s=Math.ceil(e/128),d=Math.ceil(u/128),w=Math.ceil(o.length/128),m=sa(n);if(s>m||d>m||w>m)return null;const g=[],y=ca(n);try{const p=ua(t,e),b=fi(r,e),{edgeRecs:x,edgeT:h}=di(o),A=p.byteLength,S=b.byteLength,P=je(n,g,"epiRot",A,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC),_=je(n,g,"epiCenters",S,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC),F=je(n,g,"epiEdges",x.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),C=je(n,g,"epiEdgeT",h.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),E=je(n,g,"epiCorrMeta",l.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),B=je(n,g,"epiCorrRays",c.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),k=je(n,g,"epiGradC",e*12,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),I=je(n,g,"epiGradO",e*12,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),T=je(n,g,"epiAdamM",e*2*16,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),D=je(n,g,"epiAdamV",e*2*16,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),v=je(n,g,"epiRotStage",A,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),O=je(n,g,"epiCenterStage",S,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),G=48,R=Math.max(256,n.limits.minUniformBufferOffsetAlignment),j=new ArrayBuffer(i*R),U=.9,q=.999,L=Math.floor(i*.5);for(let J=0;J<i;J++){const K=J*R,rn=new Uint32Array(j,K,4),on=new Float32Array(j,K+16,8),tn=J<L,sn=tn?J/Math.max(1,L-1):(J-L)/Math.max(1,i-L-1),wn=tn?.03*(1-.5*sn):.008*(1-.75*sn),Sn=tn?.004*(1-.5*sn):.0015*(1-.75*sn),gn=tn?.015:.004,en=tn?12:2.5;rn[0]=e,rn[1]=u,rn[2]=o.length,rn[3]=f,on[0]=wn,on[1]=Sn,on[2]=gn,on[3]=en,on[4]=U,on[5]=q,on[6]=1/(1-Math.pow(U,J+1)),on[7]=1/(1-Math.pow(q,J+1))}const N=je(n,g,"epiParamU",j.byteLength,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST);St(n,P,p),St(n,_,b),St(n,F,new Uint8Array(x)),St(n,C,h),St(n,E,l),St(n,B,c),St(n,N,new Uint8Array(j));const V=Pr(n,a.epipolarZeroGrad,[[7,N,G],[9,k],[4,I],[13,T],[14,D]]),M=Pr(n,a.epipolarPairGrad,[[7,N,G],[1,P],[8,_],[10,E],[11,B],[9,k],[4,I]]),z=Pr(n,a.epipolarEdgeGrad,[[7,N,G],[1,P],[8,_],[2,F],[12,C],[9,k]]),H=Pr(n,a.epipolarAdamStep,[[7,N,G],[1,P],[8,_],[9,k],[4,I],[13,T],[14,D]]),W=n.createCommandEncoder({label:"global-sfm:epipolar"}),Y=W.beginComputePass();for(let J=0;J<i;J++){const K=[J*R];J===0&&(Y.setPipeline(a.epipolarZeroGrad.pipeline),Y.setBindGroup(0,V,K),Y.dispatchWorkgroups(s)),Y.setPipeline(a.epipolarPairGrad.pipeline),Y.setBindGroup(0,M,K),Y.dispatchWorkgroups(d),Y.setPipeline(a.epipolarEdgeGrad.pipeline),Y.setBindGroup(0,z,K),Y.dispatchWorkgroups(w),Y.setPipeline(a.epipolarAdamStep.pipeline),Y.setBindGroup(0,H,K),Y.dispatchWorkgroups(1)}if(Y.end(),W.copyBufferToBuffer(P,0,v,0,A),W.copyBufferToBuffer(_,0,O,0,S),n.queue.submit([W.finish()]),await y())return null;const[$,X]=await Promise.all([So(v,A),So(O,S)]);return{rotations:li($,e),centers:dc(X,e)}}catch{return await y(),null}finally{await y();for(const p of g)p.destroy()}}async function pi(n,e,t,r,o,l,c,f){if(l.numTracks===0||e<2)return new Float32Array(0);const i=await ia(n);if(!i)return null;const u=Math.ceil(l.numTracks/64);if(u>sa(n))return null;const a=[],s=ca(n);try{const d=ua(t,e),w=fi(r,e),m=l.obsNormXY,g=l.numTracks*16,y=new ArrayBuffer(32),p=new Uint32Array(y,0,4),b=new Float32Array(y,16,4);p[0]=l.numTracks,p[1]=e,b[0]=c,b[1]=Math.cos(f*Math.PI/180);const x=je(n,a,"triParams",32,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST),h=je(n,a,"triRot",d.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),A=je(n,a,"triCenters",w.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),S=je(n,a,"triIntr",o.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),P=je(n,a,"triPtr",l.trackPtr.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),_=je(n,a,"triObsMeta",l.obsImg.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),F=je(n,a,"triObsData",m.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),C=je(n,a,"triOut",g,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),E=je(n,a,"triStage",g,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST);St(n,x,new Uint8Array(y)),St(n,h,d),St(n,A,w),St(n,S,o),St(n,P,l.trackPtr),St(n,_,l.obsImg),St(n,F,m);const B=Pr(n,i.triangulateTracks,[[15,x],[1,h],[8,A],[16,S],[17,P],[18,_],[19,F],[20,C]]),k=n.createCommandEncoder({label:"global-sfm:triangulate"}),I=k.beginComputePass();return I.setPipeline(i.triangulateTracks.pipeline),I.setBindGroup(0,B),I.dispatchWorkgroups(u),I.end(),k.copyBufferToBuffer(C,0,E,0,g),n.queue.submit([k.finish()]),await s()?null:await So(E,g)}catch{return await s(),null}finally{await s();for(const d of a)d.destroy()}}function so(n){return n[0][0]*(n[1][1]*n[2][2]-n[1][2]*n[2][1])-n[0][1]*(n[1][0]*n[2][2]-n[1][2]*n[2][0])+n[0][2]*(n[1][0]*n[2][1]-n[1][1]*n[2][0])}function gc(n,e,t=1e-12){const r=so(n);if(!(Math.abs(r)>t))return null;const o=l=>n.map((c,f)=>c.map((i,u)=>u===l?e[f]:i));return[so(o(0))/r,so(o(1))/r,so(o(2))/r]}const Po=[[3,0,0],[2,1,0],[2,0,1],[1,2,0],[1,1,1],[1,0,2],[0,3,0],[0,2,1],[0,1,2],[0,0,3],[2,0,0],[1,1,0],[1,0,1],[0,2,0],[0,1,1],[0,0,2],[1,0,0],[0,1,0],[0,0,1],[0,0,0]],la=(n,e,t)=>n*16+e*4+t,mi=new Map(Po.map((n,e)=>[la(...n),e])),yc=Po.slice(10),bc=new Int8Array(400).fill(-1);for(let n=0;n<20;n++){const[e,t,r]=Po[n];for(let o=0;o<20;o++){const[l,c,f]=Po[o],i=mi.get(la(e+l,t+c,r+f));i!==void 0&&(bc[n*20+o]=i)}}const Qt=[[0,0,0],[0,0,0],[0,0,0]],co=[0,0,0];function hc(n,e,t,r){for(let o=0;o<6;o++){const l=e*e,c=t*t,f=r*r,i=e*t,u=e*r,a=t*r,s=l*e,d=l*t,w=l*r,m=e*c,g=i*r,y=e*f,p=c*t,b=c*r,x=t*f,h=f*r;let A=0,S=0,P=0,_=0,F=0,C=0,E=0,B=0,k=0,I=0;for(let D=0;D<10;D++){const v=n[D],O=v[0],G=v[1],R=v[2],j=v[3],U=v[4],q=v[5],L=v[6],N=v[7],V=v[8],M=v[9],z=v[10],H=v[11],W=v[12],Y=v[13],$=v[14],X=v[15],J=v[16],K=v[17],rn=v[18],on=v[19],tn=O*s+G*d+R*w+j*m+U*g+q*y+L*p+N*b+V*x+M*h+z*l+H*i+W*u+Y*c+$*a+X*f+J*e+K*t+rn*r+on,sn=3*O*l+2*G*i+2*R*u+j*c+U*a+q*f+2*z*e+H*t+W*r+J,wn=G*l+2*j*i+U*u+3*L*c+2*N*a+V*f+H*e+2*Y*t+$*r+K,Sn=R*l+U*i+2*q*u+N*c+2*V*a+3*M*f+W*e+$*t+2*X*r+rn;I+=tn*tn,E+=sn*tn,B+=wn*tn,k+=Sn*tn,A+=sn*sn,S+=sn*wn,P+=sn*Sn,_+=wn*wn,F+=wn*Sn,C+=Sn*Sn}if(I<1e-30)break;Qt[0][0]=A,Qt[0][1]=S,Qt[0][2]=P,Qt[1][0]=S,Qt[1][1]=_,Qt[1][2]=F,Qt[2][0]=P,Qt[2][1]=F,Qt[2][2]=C,co[0]=E,co[1]=B,co[2]=k;const T=gc(Qt,co,1e-300);if(!T)break;e-=T[0],t-=T[1],r-=T[2]}return[e,t,r]}function gi(n){const e=n.length,t=n.map(c=>Float64Array.from(c)),r=Array.from({length:e},(c,f)=>{const i=new Float64Array(e);return i[f]=1,i});for(let c=0;c<60;c++){let f=0;for(let i=0;i<e;i++)for(let u=i+1;u<e;u++)f+=t[i][u]*t[i][u];if(f<1e-30)break;for(let i=0;i<e;i++)for(let u=i+1;u<e;u++){if(Math.abs(t[i][u])<1e-300)continue;const a=(t[u][u]-t[i][i])/(2*t[i][u]),s=Math.sign(a||1)/(Math.abs(a)+Math.sqrt(a*a+1)),d=1/Math.sqrt(s*s+1),w=s*d;for(let m=0;m<e;m++){const g=t[m][i],y=t[m][u];t[m][i]=d*g-w*y,t[m][u]=w*g+d*y}for(let m=0;m<e;m++){const g=t[i][m],y=t[u][m];t[i][m]=d*g-w*y,t[u][m]=w*g+d*y}for(let m=0;m<e;m++){const g=r[m][i],y=r[m][u];r[m][i]=d*g-w*y,r[m][u]=w*g+d*y}}}const o=t.map((c,f)=>c[f]),l=o.map((c,f)=>f).sort((c,f)=>o[c]-o[f]);return{values:l.map(c=>o[c]),vectors:l.map(c=>r.map(f=>f[c]))}}function wc(n){const e=n.length,t=n.map(u=>Float64Array.from(u));for(let u=1;u<e-1;u++){let a=0,s=u;for(let d=u;d<e;d++)Math.abs(t[d][u-1])>Math.abs(a)&&(a=t[d][u-1],s=d);if(s!==u){for(let d=u-1;d<e;d++){const w=t[s][d];t[s][d]=t[u][d],t[u][d]=w}for(let d=0;d<e;d++){const w=t[d][s];t[d][s]=t[d][u],t[d][u]=w}}if(a!==0)for(s=u+1;s<e;s++){let d=t[s][u-1];if(d!==0){d/=a,t[s][u-1]=d;for(let w=u;w<e;w++)t[s][w]-=d*t[u][w];for(let w=0;w<e;w++)t[w][u]+=d*t[w][s]}}}for(let u=2;u<e;u++)for(let a=0;a<u-1;a++)t[u][a]=0;const r=new Float64Array(e),o=new Float64Array(e);let l=0;for(let u=0;u<e;u++)for(let a=Math.max(u-1,0);a<e;a++)l+=Math.abs(t[u][a]);let c=e-1,f=0;for(;c>=0;){let u=0,a;do{for(a=c;a>=1;a--){const d=Math.abs(t[a-1][a-1])+Math.abs(t[a][a]);if(Math.abs(t[a][a-1])<=1e-15*(d||l)){t[a][a-1]=0;break}}const s=t[c][c];if(a===c)r[c]=s+f,o[c--]=0;else{const d=t[c-1][c-1],w=t[c][c-1]*t[c-1][c];if(a===c-1){const m=.5*(d-s),g=m*m+w,y=Math.sqrt(Math.abs(g)),p=s+f;if(g>=0){const b=m+(m>=0?Math.abs(y):-Math.abs(y));r[c-1]=r[c]=p+b,b&&(r[c]=p-w/b),o[c-1]=o[c]=0}else r[c-1]=r[c]=p+m,o[c-1]=-(o[c]=y);c-=2}else{if(u===60)throw new Error("five-point: QR did not converge");let m=s,g=d,y=w;if(u===10||u===20){f+=s;for(let P=0;P<=c;P++)t[P][P]-=s;const S=Math.abs(t[c][c-1])+Math.abs(t[c-1][c-2]);m=g=.75*S,y=-.4375*S*S}++u;let p,b,x,h,A;for(p=c-2;p>=a;p--){A=t[p][p],h=m-A;const S=g-A;b=(h*S-y)/t[p+1][p]+t[p][p+1],x=t[p+1][p+1]-A-h-S,h=t[p+2][p+1];const P=Math.abs(b)+Math.abs(x)+Math.abs(h);if(b/=P,x/=P,h/=P,p===a)break;const _=Math.abs(t[p][p-1])*(Math.abs(x)+Math.abs(h)),F=Math.abs(b)*(Math.abs(t[p-1][p-1])+Math.abs(A)+Math.abs(t[p+1][p+1]));if(_<=1e-15*F)break}for(let S=p+2;S<=c;S++)t[S][S-2]=0,S!==p+2&&(t[S][S-3]=0);for(let S=p;S<=c-1;S++)if(S!==p){b=t[S][S-1],x=t[S+1][S-1],h=0,S!==c-1&&(h=t[S+2][S-1]);const P=Math.abs(b)+Math.abs(x)+Math.abs(h);if(P!==0)b/=P,x/=P,h/=P;else continue;const _=(b>=0?1:-1)*Math.sqrt(b*b+x*x+h*h);if(_===0)continue;t[S][S-1]=-_*P,b+=_;const F=b/_,C=x/_,E=h/_;x/=b,h/=b;for(let k=S;k<=c;k++)b=t[S][k]+x*t[S+1][k],S!==c-1&&(b+=h*t[S+2][k],t[S+2][k]-=b*E),t[S+1][k]-=b*C,t[S][k]-=b*F;const B=c<S+3?c:S+3;for(let k=a;k<=B;k++)b=F*t[k][S]+C*t[k][S+1],S!==c-1&&(b+=E*t[k][S+2],t[k][S+2]-=b*h),t[k][S+1]-=b*x,t[k][S]-=b}else{const P=(b>=0?1:-1)*Math.sqrt(b*b+x*x+h*h);if(P===0)continue;a!==p&&(t[S][S-1]=-t[S][S-1]),b+=P;const _=b/P,F=x/P,C=h/P;x/=b,h/=b;for(let B=S;B<=c;B++)b=t[S][B]+x*t[S+1][B],S!==c-1&&(b+=h*t[S+2][B],t[S+2][B]-=b*C),t[S+1][B]-=b*F,t[S][B]-=b*_;const E=c<S+3?c:S+3;for(let B=a;B<=E;B++)b=_*t[B][S]+F*t[B][S+1],S!==c-1&&(b+=C*t[B][S+2],t[B][S+2]-=b*h),t[B][S+1]-=b*x,t[B][S]-=b}}}}while(a<c-1)}const i=[];for(let u=0;u<e;u++)Math.abs(o[u])<=1e-9*(1+Math.abs(r[u]))&&i.push(r[u]);return i}const xc=Array.from({length:10},()=>new Float64Array(10)),Bc=new Int32Array(10),vc=new Float64Array(10),Sc=new Float64Array(10);function Pc(n,e){const t=n.length,r=t===10,o=r?xc:Array.from({length:t},()=>new Float64Array(t));for(let a=0;a<t;a++){const s=n[a],d=o[a];for(let w=0;w<t;w++)d[w]=s[w]-(a===w?e:0)}const l=r?Bc:new Int32Array(t);for(let a=0;a<t;a++)l[a]=a;const c=t-1;let f=!0;for(let a=0;a<c;a++){let s=a,d=a,w=0;for(let y=a;y<t;y++){const p=o[y];for(let b=a;b<t;b++){const x=Math.abs(p[b]);x>w&&(w=x,s=y,d=b)}}if(!(w>1e-14)||!Number.isFinite(w)){f=!1;break}if(s!==a){const y=o[a];o[a]=o[s],o[s]=y}if(d!==a){for(let p=0;p<t;p++){const b=o[p][a];o[p][a]=o[p][d],o[p][d]=b}const y=l[a];l[a]=l[d],l[d]=y}const m=o[a],g=m[a];for(let y=a+1;y<t;y++){const p=o[y],b=p[a]/g;if(b!==0){p[a]=0;for(let x=a+1;x<t;x++)p[x]-=b*m[x]}}}if(f){const a=r?vc:new Float64Array(t);a[c]=1;for(let w=c-1;w>=0;w--){const m=o[w];let g=0;for(let y=w+1;y<t;y++)g+=m[y]*a[y];a[w]=-g/m[w]}const s=r?Sc:new Float64Array(t);let d=0;for(let w=0;w<t;w++){const m=a[w];if(!Number.isFinite(m)){f=!1;break}s[l[w]]=m,d+=m*m}if(f&&d>0&&Number.isFinite(d)){const w=1/Math.sqrt(d);for(let m=0;m<t;m++)s[m]*=w;return s}}const i=n.map((a,s)=>a.map((d,w)=>d-(s===w?e:0))),u=Array.from({length:t},(a,s)=>{const d=new Float64Array(t);for(let w=0;w<t;w++){let m=0;for(let g=0;g<t;g++)m+=i[g][s]*i[g][w];d[w]=m}return d});return gi(u).vectors[0]}const Ac=new Float64Array(45),kc=new Int32Array(9),Do=[new Float64Array(9),new Float64Array(9),new Float64Array(9),new Float64Array(9)],Ic=Array.from({length:9},()=>new Float64Array(4)),Cc=Array.from({length:9},()=>new Float64Array(10)),Mc=new Float64Array(10),Ec=new Float64Array(10),_c=Array.from({length:10},()=>new Float64Array(20)),Oc=Array.from({length:10},()=>new Float64Array(20)),Tc=Array.from({length:10},()=>new Float64Array(10));function ir(n,e,t,r){const o=n[0]*t,l=n[1]*t,c=n[2]*t,f=n[3]*t,i=e[0],u=e[1],a=e[2],s=e[3];r[0]+=o*i,r[1]+=o*u+l*i,r[2]+=o*a+c*i,r[3]+=l*u,r[4]+=l*a+c*u,r[5]+=c*a,r[6]+=o*s+f*i,r[7]+=l*s+f*u,r[8]+=c*s+f*a,r[9]+=f*s}function Mr(n,e,t,r){const o=n[0],l=n[1],c=n[2],f=n[3],i=n[4],u=n[5],a=n[6],s=n[7],d=n[8],w=n[9],m=e[0]*t,g=e[1]*t,y=e[2]*t,p=e[3]*t;r[0]+=o*m,r[1]+=o*g+l*m,r[2]+=o*y+c*m,r[3]+=l*g+f*m,r[4]+=l*y+c*g+i*m,r[5]+=c*y+u*m,r[6]+=f*g,r[7]+=f*y+i*g,r[8]+=i*y+u*g,r[9]+=u*y,r[10]+=o*p+a*m,r[11]+=l*p+a*g+s*m,r[12]+=c*p+a*y+d*m,r[13]+=f*p+s*g,r[14]+=i*p+s*y+d*g,r[15]+=u*p+d*y,r[16]+=a*p+w*m,r[17]+=s*p+w*g,r[18]+=d*p+w*y,r[19]+=w*p}function Rc(n,e){const t=Ac;for(let o=0;o<5;o++){const l=n[o][0],c=n[o][1],f=e[o][0],i=e[o][1],u=o*9;t[u]=f*l,t[u+1]=f*c,t[u+2]=f,t[u+3]=i*l,t[u+4]=i*c,t[u+5]=i,t[u+6]=l,t[u+7]=c,t[u+8]=1}const r=kc;for(let o=0;o<9;o++)r[o]=o;for(let o=0;o<5;o++){let l=o,c=o,f=0;for(let a=o;a<5;a++){const s=a*9;for(let d=o;d<9;d++){const w=Math.abs(t[s+d]);w>f&&(f=w,l=a,c=d)}}if(!(f>1e-12)||!Number.isFinite(f))return null;if(l!==o){const a=o*9,s=l*9;for(let d=o;d<9;d++){const w=t[a+d];t[a+d]=t[s+d],t[s+d]=w}}if(c!==o){for(let s=0;s<5;s++){const d=s*9,w=t[d+o];t[d+o]=t[d+c],t[d+c]=w}const a=r[o];r[o]=r[c],r[c]=a}const i=o*9,u=1/t[i+o];t[i+o]=1;for(let a=o+1;a<9;a++)t[i+a]*=u;for(let a=0;a<5;a++){if(a===o)continue;const s=a*9,d=t[s+o];if(d!==0){t[s+o]=0;for(let w=o+1;w<9;w++)t[s+w]-=d*t[i+w]}}}for(let o=0;o<4;o++){const l=Do[o];l.fill(0),l[r[5+o]]=1;for(let i=0;i<5;i++)l[r[i]]=-t[i*9+5+o];for(let i=0;i<o;i++){const u=Do[i];let a=0;for(let s=0;s<9;s++)a+=u[s]*l[s];for(let s=0;s<9;s++)l[s]-=a*u[s]}let c=0;for(let i=0;i<9;i++)c+=l[i]*l[i];if(!(c>1e-24)||!Number.isFinite(c))return null;const f=1/Math.sqrt(c);for(let i=0;i<9;i++)l[i]*=f}return Do}function Fc(n,e){let t=Rc(n,e);if(!t){const b=[];for(let h=0;h<5;h++){const[A,S]=n[h],[P,_]=e[h];b.push([P*A,P*S,P,_*A,_*S,_,A,S,1])}const x=Array.from({length:9},(h,A)=>Array.from({length:9},(S,P)=>{let _=0;for(let F=0;F<5;F++)_+=b[F][A]*b[F][P];return _}));t=gi(x).vectors.slice(0,4)}const r=t[0],o=t[1],l=t[2],c=t[3],f=Ic;for(let b=0;b<9;b++){const x=f[b];x[0]=r[b],x[1]=o[b],x[2]=l[b],x[3]=c[b]}const i=_c,u=i[0];u.fill(0);const a=Ec;a.fill(0),ir(f[4],f[8],1,a),ir(f[5],f[7],-1,a),Mr(a,f[0],1,u),a.fill(0),ir(f[3],f[8],1,a),ir(f[5],f[6],-1,a),Mr(a,f[1],-1,u),a.fill(0),ir(f[3],f[7],1,a),ir(f[4],f[6],-1,a),Mr(a,f[2],1,u);const s=Cc;for(let b=0;b<3;b++)for(let x=b;x<3;x++){const h=s[b*3+x];h.fill(0),ir(f[b*3],f[x*3],1,h),ir(f[b*3+1],f[x*3+1],1,h),ir(f[b*3+2],f[x*3+2],1,h),x!==b&&s[x*3+b].set(h)}const d=Mc;for(let b=0;b<10;b++)d[b]=s[0][b]+s[4][b]+s[8][b];let w=1;for(let b=0;b<3;b++){const x=b*3;for(let h=0;h<3;h++){const A=i[w++];A.fill(0),Mr(s[x],f[h],2,A),Mr(s[x+1],f[3+h],2,A),Mr(s[x+2],f[6+h],2,A),Mr(d,f[x+h],-1,A)}}const m=Oc;for(let b=0;b<10;b++)m[b].set(i[b]);for(let b=0;b<10;b++){let x=b,h=Math.abs(m[b][b]);for(let P=b+1;P<10;P++){const _=Math.abs(m[P][b]);_>h&&(h=_,x=P)}if(h<1e-14)return[];if(x!==b){const P=m[b];m[b]=m[x],m[x]=P}const A=m[b],S=1/A[b];for(let P=b;P<20;P++)A[P]*=S;for(let P=0;P<10;P++){if(P===b)continue;const _=m[P],F=_[b];if(F!==0)for(let C=b;C<20;C++)_[C]-=F*A[C]}}const g=Tc;for(let b=0;b<10;b++){const x=g[b];x.fill(0);const[h,A,S]=yc[b],P=mi.get(la(h+1,A,S));if(P>=10)x[P-10]=1;else{const _=m[P];for(let F=0;F<10;F++)x[F]=-_[10+F]}}const y=[];let p;try{p=wc(g)}catch{return[]}for(let b=0;b<p.length;b++){const x=Pc(g,p[b]);if(Math.abs(x[9])<1e-12)continue;const h=1/x[9],[A,S,P]=hc(i,x[6]*h,x[7]*h,x[8]*h),_=new Array(9);let F=0;for(let B=0;B<9;B++){const k=A*r[B]+S*o[B]+P*l[B]+c[B];_[B]=k,F+=k*k}const C=Math.sqrt(F);if(!(C>0)||!Number.isFinite(C))continue;const E=1/C;for(let B=0;B<9;B++)_[B]*=E;y.push(_)}return y}function Ua(n,e,t,r,o){const l=n[0],c=n[1],f=n[2],i=n[3],u=n[4],a=n[5],s=n[6],d=n[7],w=n[8],m=l*e+c*t+f,g=i*e+u*t+a,y=s*e+d*t+w,p=l*r+i*o+s,b=c*r+u*o+d,x=r*m+o*g+y,h=m*m+g*g+p*p+b*b;return h>0?x*x/h:1/0}function Uc(n,e,{thresh:t=.001,maxIters:r=400,minIters:o=64,confidence:l=.999,altFrac:c=.9,maxAlternatives:f=4}={}){const i=Math.min(n.length,e.length);if(i<5)return null;const u=t*t,a=new Float64Array(i),s=new Float64Array(i),d=new Float64Array(i),w=new Float64Array(i);for(let E=0;E<i;E++)a[E]=n[E][0],s[E]=n[E][1],d[E]=e[E][0],w[E]=e[E][1];let m=(625341585^i)>>>0;const g=()=>(m=m*1664525+1013904223>>>0,m/2**32);let y=0,p=r;const b=[],x=(E,B)=>Math.abs(E.reduce((k,I,T)=>k+I*B[T],0))>.999,h=(E,B)=>{const k=b.findIndex(I=>x(I.E,E));k>=0?B>b[k].count&&(b[k]={E,count:B}):b.push({E,count:B}),b.sort((I,T)=>T.count-I.count),b.length>f*2&&(b.length=f*2)},A=new Int32Array(5),S=new Array(5),P=new Array(5);for(let E=0;E<p;E++){let B=0;for(;B<5;){const k=Math.floor(g()*i);let I=!1;for(let T=0;T<B;T++)if(A[T]===k){I=!0;break}I||(A[B]=k,S[B]=n[k],P[B]=e[k],B++)}for(const k of Fc(S,P)){let I=0;for(let T=0;T<i;T++)Ua(k,a[T],s[T],d[T],w[T])<=u&&I++;if(I>=c*y&&h(k,I),I>y){y=I;const T=I/i,D=Math.log(1-l)/Math.log(Math.max(1e-12,1-T**5));p=Math.min(r,Math.max(E+1,o,Math.ceil(D)))}}}if(!b.length)return null;const _=b[0].E,F=new Uint8Array(i);for(let E=0;E<i;E++)F[E]=Ua(_,a[E],s[E],d[E],w[E])<=u?1:0;const C=b.filter(E=>E.count>=c*y).slice(0,f);return{E:_,inliers:F,count:y,alternatives:C}}function qt(n,e,t){const r=t??new Float64Array(9),o=n[0],l=n[1],c=n[2],f=n[3],i=n[4],u=n[5],a=n[6],s=n[7],d=n[8],w=e[0],m=e[1],g=e[2],y=e[3],p=e[4],b=e[5],x=e[6],h=e[7],A=e[8];return r[0]=o*w+l*y+c*x,r[1]=o*m+l*p+c*h,r[2]=o*g+l*b+c*A,r[3]=f*w+i*y+u*x,r[4]=f*m+i*p+u*h,r[5]=f*g+i*b+u*A,r[6]=a*w+s*y+d*x,r[7]=a*m+s*p+d*h,r[8]=a*g+s*b+d*A,r}function Gc(n,e,t){const r=n[0],o=n[1],l=n[2],c=n[3],f=n[4],i=n[5],u=n[6],a=n[7],s=n[8],d=e[0],w=e[1],m=e[2],g=e[3],y=e[4],p=e[5],b=e[6],x=e[7],h=e[8];t[0]=r*d+c*g+u*b,t[1]=r*w+c*y+u*x,t[2]=r*m+c*p+u*h,t[3]=o*d+f*g+a*b,t[4]=o*w+f*y+a*x,t[5]=o*m+f*p+a*h,t[6]=l*d+i*g+s*b,t[7]=l*w+i*y+s*x,t[8]=l*m+i*p+s*h}function Ga(n,e,t){const r=n[0],o=n[1],l=n[2],c=n[3],f=n[4],i=n[5],u=n[6],a=n[7],s=n[8],d=e[0],w=e[1],m=e[2],g=e[3],y=e[4],p=e[5],b=e[6],x=e[7],h=e[8];t[0]=r*d+o*w+l*m,t[1]=r*g+o*y+l*p,t[2]=r*b+o*x+l*h,t[3]=c*d+f*w+i*m,t[4]=c*g+f*y+i*p,t[5]=c*b+f*x+i*h,t[6]=u*d+a*w+s*m,t[7]=u*g+a*y+s*p,t[8]=u*b+a*x+s*h}function Xo(n){return n[0]*(n[4]*n[8]-n[5]*n[7])-n[1]*(n[3]*n[8]-n[5]*n[6])+n[2]*(n[3]*n[7]-n[4]*n[6])}function Vr(n,e){const t=n[0]*e[0]+n[1]*e[1]+n[2]*e[2]+n[3]*e[3]+n[4]*e[4]+n[5]*e[5]+n[6]*e[6]+n[7]*e[7]+n[8]*e[8],r=Math.max(-1,Math.min(1,(t-1)*.5));return Math.acos(r)}function Ho(n,e,t,r,o,l,c,f){const i=f??new Float64Array(9),u=n[0],a=n[1],s=n[2],d=n[3],w=n[4],m=n[5],g=n[6],y=n[7],p=n[8],b=u*e,x=a*e,h=u*t+a*r+s,A=d*e,S=w*e,P=d*t+w*r+m,_=g*e,F=y*e,C=g*t+y*r+p;return i[0]=o*b,i[1]=o*x,i[2]=o*h,i[3]=o*A,i[4]=o*S,i[5]=o*P,i[6]=l*b+c*A+_,i[7]=l*x+c*S+F,i[8]=l*h+c*P+C,i}function fa(n){let e=0;for(let C=0;C<9;C++){const E=Math.abs(n[C]);E>e&&(e=E)}if(!(e>1e-30)||!Number.isFinite(e))return null;const t=1/e,r=new Float64Array(9);for(let C=0;C<9;C++)r[C]=n[C]*t;const o=new Float64Array(9);Gc(r,r,o);const l=new Float64Array([1,0,0,0,1,0,0,0,1]);for(let C=0;C<30&&!(Math.abs(o[1])+Math.abs(o[2])+Math.abs(o[5])<=1e-15*(Math.abs(o[0])+Math.abs(o[4])+Math.abs(o[8])+1e-30));C++)for(let B=0;B<3;B++){const k=B===0||B===1?0:1,I=B===0?1:2,T=o[k*3+I];if(Math.abs(T)<=1e-18)continue;const D=o[k*3+k],v=o[I*3+I],O=(v-D)/(2*T),G=O>=0?1/(O+Math.sqrt(1+O*O)):-1/(-O+Math.sqrt(1+O*O)),R=1/Math.sqrt(1+G*G),j=G*R;o[k*3+k]=D-G*T,o[I*3+I]=v+G*T,o[k*3+I]=0,o[I*3+k]=0;const U=3-k-I,q=o[U*3+k],L=o[U*3+I];o[U*3+k]=o[k*3+U]=R*q-j*L,o[U*3+I]=o[I*3+U]=j*q+R*L;for(let N=0;N<3;N++){const V=l[N*3+k],M=l[N*3+I];l[N*3+k]=R*V-j*M,l[N*3+I]=j*V+R*M}}const c=[0,1,2],f=[Math.max(0,o[0]),Math.max(0,o[4]),Math.max(0,o[8])];c.sort((C,E)=>f[E]-f[C]);const i=new Float64Array([Math.sqrt(f[c[0]])*e,Math.sqrt(f[c[1]])*e,Math.sqrt(f[c[2]])*e]),u=new Float64Array(9);for(let C=0;C<3;C++){const E=c[C];u[C]=l[E],u[3+C]=l[3+E],u[6+C]=l[6+E]}Xo(u)<0&&(u[2]=-u[2],u[5]=-u[5],u[8]=-u[8]);const a=new Float64Array(9),s=r[0]*u[0]+r[1]*u[3]+r[2]*u[6],d=r[3]*u[0]+r[4]*u[3]+r[5]*u[6],w=r[6]*u[0]+r[7]*u[3]+r[8]*u[6],m=Math.hypot(s,d,w);if(!(m>1e-12))return null;const g=s/m,y=d/m,p=w/m;let b=r[0]*u[1]+r[1]*u[4]+r[2]*u[7],x=r[3]*u[1]+r[4]*u[4]+r[5]*u[7],h=r[6]*u[1]+r[7]*u[4]+r[8]*u[7];const A=b*g+x*y+h*p;b-=A*g,x-=A*y,h-=A*p;const S=Math.hypot(b,x,h);if(!(S>1e-12))return null;b/=S,x/=S,h/=S;const P=y*h-p*x,_=p*b-g*h,F=g*x-y*b;return a[0]=g,a[1]=b,a[2]=P,a[3]=y,a[4]=x,a[5]=_,a[6]=p,a[7]=h,a[8]=F,{U:a,S:i,V:u}}const jc=new Float64Array(3),Dc=new Float64Array(9);function Nc(n,e){let t=0;for(let M=0;M<9;M++){const z=Math.abs(n[M]);z>t&&(t=z)}if(!(t>1e-30)||!Number.isFinite(t))return!1;const r=1/t,o=n[0]*r,l=n[1]*r,c=n[2]*r,f=n[3]*r,i=n[4]*r,u=n[5]*r,a=n[6]*r,s=n[7]*r,d=n[8]*r,w=o*o+f*f+a*a,m=l*l+i*i+s*s,g=c*c+u*u+d*d,y=o*l+f*i+a*s,p=o*c+f*u+a*d,b=l*c+i*u+s*d,x=y*y+p*p+b*b;if(x<=1e-30){let M=Math.max(0,w),z=Math.max(0,m),H=Math.max(0,g);if(M<z){const W=M;M=z,z=W}if(z<H){const W=z;z=H,H=W}if(M<z){const W=M;M=z,z=W}return e[0]=Math.sqrt(M)*t,e[1]=Math.sqrt(z)*t,e[2]=Math.sqrt(H)*t,!0}const h=(w+m+g)/3,A=w-h,S=m-h,P=g-h,_=A*A+S*S+P*P+2*x,F=Math.sqrt(_/6);if(!(F>1e-30)||!Number.isFinite(F)){const M=Math.sqrt(Math.max(0,h))*t;return e[0]=M,e[1]=M,e[2]=M,!0}const C=1/F,E=A*C,B=S*C,k=P*C,I=y*C,T=p*C,D=b*C,v=.5*(E*(B*k-D*D)-I*(I*k-D*T)+T*(I*D-B*T)),O=v<=-1?-1:v>=1?1:v,G=Math.acos(O)/3,R=2*Math.PI/3,j=h+2*F*Math.cos(G),U=h+2*F*Math.cos(G+R),q=3*h-j-U;if(!Number.isFinite(j)||!Number.isFinite(q)||!Number.isFinite(U)){const M=fa(n);return M?(e[0]=M.S[0],e[1]=M.S[1],e[2]=M.S[2],!0):!1}let L=Math.max(0,j),N=Math.max(0,q),V=Math.max(0,U);if(L<N){const M=L;L=N,N=M}if(N<V){const M=N;N=V,V=M}if(L<N){const M=L;L=N,N=M}return e[0]=Math.sqrt(L)*t,e[1]=Math.sqrt(N)*t,e[2]=Math.sqrt(V)*t,!0}function no(n,e,t){const r=Math.max(e,t,1);return Math.max(.3*r,Math.min(3*r,n))}function Lc(n,e){const t=Dc,r=jc,o=[],l=[];for(let _=0;_<e.length;_++){const F=e[_];if(F.inlierCount<24||F.F.length!==9)continue;const C=n[F.idxA],E=n[F.idxB],B=no(C.focalPriorPx,C.width,C.height),k=no(E.focalPriorPx,E.width,E.height);Ho(F.F,B,C.cx,C.cy,k,E.cx,E.cy,t);let I=0,T=0;for(let R=0;R<3;R++)for(let j=0;j<3;j++){const U=t[R*3+j];T+=U*U;const q=.5*(U+t[j*3+R]);I+=q*q}const D=T>1e-30?Math.sqrt(I/T):0;if(D<.04)continue;let v=1;const O=Math.min(F.inlierCount,F.inliers.length>>>1);if(O>=1){const R=Math.min(32,O);l.length=0;for(let U=0;U<R;U++){const q=R===O?U:Math.floor(U*O/R),L=F.inliers[q*2],N=F.inliers[q*2+1],V=C.xy[L*2]-E.xy[N*2],M=C.xy[L*2+1]-E.xy[N*2+1];l.push(Math.hypot(V,M))}l.sort((U,q)=>U-q);const j=Math.max(C.width,C.height,E.width,E.height,1);v=l[l.length>>1]/j}const G=Math.max(.01,v)*Math.sqrt(F.inlierCount);o.push({pair:F,pairScore:G,symFrac:D})}if(o.length<4)return 1;o.sort((_,F)=>F.pairScore-_.pairScore);const c=o.slice(0,48),f=_=>{let F=0,C=0;for(let E=0;E<c.length;E++){const B=c[E],k=B.pair,I=n[k.idxA],T=n[k.idxB],D=no(I.focalPriorPx*_,I.width,I.height),v=no(T.focalPriorPx*_,T.width,T.height);if(Ho(k.F,D,I.cx,I.cy,v,T.cx,T.cy,t),!Nc(t,r))continue;const O=r[0],G=r[1],R=O+G;if(!(R>1e-18))continue;const j=Math.abs(O-G)/R,U=k.inlierCount*Math.min(1,B.symFrac/.12);F+=U*j,C+=U}return C===0?1e9:F/C},i=_=>{const F=f(_);if(F>=1e9)return F;const C=Math.log(_);return F+.002*C*C},u=33,a=Math.log(.28),s=Math.log(2.2);let d=0,w=1/0,m=0,g=1/0;const y=new Float64Array(u);for(let _=0;_<u;_++){const F=Math.exp(a+(s-a)*(_/(u-1)));y[_]=F;const C=f(F);C<g&&(g=C,m=_);const E=Math.log(F),B=C>=1e9?C:C+.002*E*E;B<w&&(w=B,d=_)}if(m===0||m===u-1)return 1;let p=y[Math.max(0,d-1)],b=y[Math.min(u-1,d+1)];const x=.5*(Math.sqrt(5)-1);let h=b-x*(b-p),A=p+x*(b-p),S=i(h),P=i(A);for(let _=0;_<16;_++)S<P?(b=A,A=h,P=S,h=b-x*(b-p),S=i(h)):(p=h,h=A,S=P,A=p+x*(b-p),P=i(A));return S<P?h:A}function zc(n,e,t,r,o,l){const c=Math.hypot(n,e,1),f=n/c,i=e/c,u=1/c,a=Math.hypot(t,r,1),s=t/a,d=r/a,w=1/a,m=o[0]*s+o[3]*d+o[6]*w,g=o[1]*s+o[4]*d+o[7]*w,y=o[2]*s+o[5]*d+o[8]*w,p=-(o[0]*l[0]+o[3]*l[1]+o[6]*l[2]),b=-(o[1]*l[0]+o[4]*l[1]+o[7]*l[2]),x=-(o[2]*l[0]+o[5]*l[1]+o[8]*l[2]),h=f*m+i*g+u*y,A=1-h*h;if(!(A>1e-10))return null;const S=p*f+b*i+x*u,P=p*m+b*g+x*y,_=(S-h*P)/A,F=(h*S-P)/A;if(!Number.isFinite(_)||!Number.isFinite(F))return null;const C=_*u,E=F*w;return{zA:C,zB:E,cosAngle:h}}const qc=new Float64Array([0,-1,0,1,0,0,0,0,1]),Vc=new Float64Array([0,1,0,-1,0,0,0,0,1]),ja=new Float64Array(9),Da=new Float64Array(9),Yc=new Float64Array(9),Wc=new Float64Array(9),hr=new Float64Array(3),Xr=new Float64Array(3);function Na(n,e,t,r,o,l,c,f,i,u,a){const s=a!==void 0?a:fa(n);if(!s)return null;const{U:d,S:w,V:m}=s;if(!(w[0]>1e-15)||w[1]<1e-6*w[0])return null;qt(d,qc,ja),qt(d,Vc,Da);const g=Yc,y=Wc;if(Ga(ja,m,g),Ga(Da,m,y),Xo(g)<0)for(let R=0;R<9;R++)g[R]=-g[R];if(Xo(y)<0)for(let R=0;R<9;R++)y[R]=-y[R];const p=Math.hypot(d[2],d[5],d[8]);if(!(p>1e-12))return null;hr[0]=d[2]/p,hr[1]=d[5]/p,hr[2]=d[8]/p,Xr[0]=-hr[0],Xr[1]=-hr[1],Xr[2]=-hr[2];const b=[g,g,y,y],x=[hr,Xr,hr,Xr],h=r.length>>1;if(h===0)return null;const A=Math.min(64,h),S=1/o,P=1/f,_=Math.cos(.5*Math.PI/180),F=Math.cos(.1*Math.PI/180);let C=-1,E=-1,B=0,k=!1,I=0;const T=new Float64Array(A),D=new Float64Array(A),v=new Float64Array(A),O=[],G=[];for(let R=0;R<4;R++){const j=b[R],U=x[R];let q=0,L=0,N=0;for(let Y=0;Y<A;Y++){const $=Math.floor(Y*h/A),X=r[$*2],J=r[$*2+1],K=(e[X*2]-l)*S,rn=(e[X*2+1]-c)*S,on=(t[J*2]-i)*P,tn=(t[J*2+1]-u)*P,sn=zc(K,rn,on,tn,j,U);if(!sn)continue;T[q]=sn.zA,D[q]=sn.zB,v[q]=sn.cosAngle,q+=1;const wn=Math.abs(sn.cosAngle);wn<=_&&(L+=1),wn<=F&&(N+=1)}const V=L>=8?_:N>0?F:1/0;let M=0,z=0;O.length=0,G.length=0;for(let Y=0;Y<q;Y++){if(V!==1/0&&Math.abs(v[Y])>V)continue;const $=T[Y],X=D[Y];z+=1,O.push($),V===1/0?$>1e-4&&X>1e-4&&(M+=1,G.push(v[Y])):$>1e-4&&X>1e-4&&$<1e6&&X<1e6&&(M+=1,G.push(v[Y]))}const H=z>0?M/z:0;if(M>C||M===C&&H>E)if(C=M,E=H,B=R,O.length>0?(O.sort((Y,$)=>Y-$),k=O[O.length>>1]>0):k=!1,G.length>0){G.sort(($,X)=>$-X);const Y=G[G.length>>1];I=Math.acos(Math.max(-1,Math.min(1,Y)))*180/Math.PI}else I=0}return{R:b[B].slice(),t:x[B].slice(),cheiralityScore:E,medianDepthOk:k,medianParallaxDeg:I}}function da(n){const e=new Map,t=(r,o,l,c)=>{let f=e.get(r);f||(f=new Map,e.set(r,f)),f.set(o,{R:l,forward:c})};for(const r of n)t(r.idxA,r.idxB,r.R_ab,!0),t(r.idxB,r.idxA,r.R_ab,!1);return e}function qr(n,e){if(n.forward)e.set(n.R);else{const t=n.R;e[0]=t[0],e[1]=t[3],e[2]=t[6],e[3]=t[1],e[4]=t[4],e[5]=t[7],e[6]=t[2],e[7]=t[5],e[8]=t[8]}}const Ao=new Float64Array(9),ko=new Float64Array(9),Io=new Float64Array(9),Co=new Float64Array(9),yi=new Float64Array([1,0,0,0,1,0,0,0,1]);function $o(n,e,t,r,o=24){const l=n.get(e),c=n.get(t);if(!l||!c)return{count:0,medianRad:1/0};const f=l.size<c.size?l:c,i=l.size<c.size?c:l,u=[];for(const a of f.keys()){if(a===e||a===t||!i.has(a))continue;const s=c.get(a),d=n.get(a)?.get(e);if(!(!s||!d)&&(qr(s,Ao),qr(d,ko),qt(Ao,r,Co),qt(ko,Co,Io),u.push(Vr(Io,yi)),u.length>=o))break}return u.length===0?{count:0,medianRad:1/0}:(u.sort((a,s)=>a-s),{count:u.length,medianRad:u[u.length>>1]})}function Kc(n,e,t){const r=()=>typeof performance<"u"?performance.now():Date.now(),o=r(),l=n.length,c=[],f=new Float64Array(9),i=[],u=[];for(let F=0;F<e.length;F++){const C=e[F];if(C.inlierCount<16||C.F.length!==9||C.idxA===C.idxB||C.idxA<0||C.idxB<0||C.idxA>=l||C.idxB>=l)continue;const E=n[C.idxA],B=n[C.idxB],k=t[C.idxA],I=t[C.idxB];Ho(C.F,k,E.cx,E.cy,I,B.cx,B.cy,f);const T=fa(f),D=T&&T.S[0]>1e-15?T.S[1]/T.S[0]:0,v=C.inliers.subarray(0,C.inlierCount*2),O=D>1e-6?Na(f,E.xy,B.xy,v,k,E.cx,E.cy,I,B.cx,B.cy,T):null,G=!!(O&&O.medianDepthOk&&(O.cheiralityScore>=.65||D>=.92&&O.cheiralityScore>=.55&&O.medianParallaxDeg<1.5));i.push({pair:C,svRatio:D,decomp:O,pass1Ok:G}),G&&O&&D>=.85&&C.inlierCount>=24&&u.push({idxA:C.idxA,idxB:C.idxB,R_ab:O.R})}const a=da(u),s=r()-o,d=r();let w=0;const m=5*Math.PI/180,g=96;for(let F=0;F<i.length;F++){const C=i[F],E=C.pair,B=n[E.idxA],k=n[E.idxB],I=t[E.idxA],T=t[E.idxB],D=E.inliers.subarray(0,E.inlierCount*2),v=C.pass1Ok&&C.decomp?$o(a,E.idxA,E.idxB,C.decomp.R):{count:0,medianRad:1/0};let O=C.pass1Ok?C.decomp:null;if(!(C.pass1Ok&&C.svRatio>=.7&&v.count>=1&&v.medianRad<=m)&&(!C.pass1Ok||C.svRatio<.85||v.count>0&&v.medianRad>m||v.count===0&&E.inlierCount<30)){w+=1;const j=D.length>>>1,U=Math.min(g,j),q=new Array(U),L=new Array(U),N=1/I,V=1/T;for(let X=0;X<U;X++){const J=U===j?X:Math.floor(X*j/U),K=D[J*2],rn=D[J*2+1];q[X]=[(B.xy[K*2]-B.cx)*N,(B.xy[K*2+1]-B.cy)*N],L[X]=[(k.xy[rn*2]-k.cx)*V,(k.xy[rn*2+1]-k.cy)*V]}const M=B.detectScale,z=k.detectScale,H=X=>typeof X=="number"&&Number.isFinite(X)&&X>0?Math.min(1,X):1,W=Math.min(H(M),H(z)),Y=W<1?Math.min(8,1/W):1,$=Uc(q,L,{thresh:1.2*Y/Math.min(I,T),maxIters:C.pass1Ok?40:60,minIters:C.pass1Ok?12:16,confidence:.99,maxAlternatives:3});if($&&$.count>=12){const X=$.alternatives.length>0?$.alternatives.map(tn=>tn.E):[$.E];let J=null,K=0,rn=1/0,on=-1;for(const tn of X){const sn=Na(tn,B.xy,k.xy,D,I,B.cx,B.cy,T,k.cx,k.cy);if(!sn||sn.cheiralityScore<.65||!sn.medianDepthOk)continue;const wn=$o(a,E.idxA,E.idxB,sn.R);(!J||wn.count>0&&K===0||wn.count>0&&K>0&&(wn.medianRad<rn-1e-9||Math.abs(wn.medianRad-rn)<=1e-9&&sn.cheiralityScore>on)||wn.count===0&&K===0&&sn.cheiralityScore>on)&&(J=sn,K=wn.count,rn=wn.medianRad,on=sn.cheiralityScore)}J&&(C.pass1Ok&&(v.count>0&&(K===0||v.medianRad<=rn)||C.svRatio>=.85&&!(v.count>0&&K>0&&rn<v.medianRad)||C.svRatio>=.92&&!(v.count>0&&K>0&&rn<v.medianRad-.001))||(O=J))}}O&&c.push({idxA:E.idxA,idxB:E.idxB,R_ab:O.R,t_ab:O.t,inliers:D,weight:E.inlierCount*O.cheiralityScore,cheiralityScore:O.cheiralityScore,parallaxDeg:O.medianParallaxDeg})}const y=r()-d,p=r(),b=Jc(l,c,10*Math.PI/180),x=r()-p,h=Array.from({length:l},()=>[]);for(let F=0;F<b.length;F++){const C=b[F];h[C.idxA].push(C.idxB),h[C.idxB].push(C.idxA)}const A=new Uint8Array(l);let S=[];for(let F=0;F<l;F++){if(A[F]||h[F].length===0)continue;const C=[F];A[F]=1;const E=[];for(;C.length>0;){const B=C.pop();E.push(B);for(const k of h[B])A[k]||(A[k]=1,C.push(k))}E.length>S.length&&(S=E)}const P=new Uint8Array(l);for(const F of S)P[F]=1;const _=b.filter(F=>P[F.idxA]&&P[F.idxB]);return S.sort((F,C)=>F-C),{edges:_,componentImages:S,timing:{pass1Ms:s,pass2Ms:y,repairCount:w,pruneMs:x}}}function La(n,e,t,r){let o=n.get(e);o||(o=new Map,n.set(e,o)),o.set(t,{R:r,forward:!0});let l=n.get(t);l||(l=new Map,n.set(t,l)),l.set(e,{R:r,forward:!1})}function Xc(n,e,t,r,o=5){if(!n.get(e)||!n.has(t))return{found:!1,errRad:1/0};const c=new Map([[e,0]]),f=[{node:e,depth:0,R:new Float64Array([1,0,0,0,1,0,0,0,1])}],i=new Float64Array(9);let u=0,a=o+1,s=1/0;for(;u<f.length;){const d=f[u++];if(d.depth>=a||d.depth>=o)continue;const w=n.get(d.node);if(!w)continue;const m=d.depth+1;for(const[g,y]of w){if(g===d.node)continue;if(g===t){qr(y,i);const b=qt(i,d.R),x=Vr(b,r);m<a?(a=m,s=x):x<s&&(s=x);continue}if(m>=o||m>=a)continue;const p=c.get(g);p!==void 0&&p<m||p===void 0&&(c.set(g,m),qr(y,i),f.push({node:g,depth:m,R:qt(i,d.R)}))}}return s<1/0?{found:!0,errRad:s}:{found:!1,errRad:1/0}}function Hc(n,e){const t=Array.from({length:n},()=>[]);for(let l=0;l<e.length;l++){const c=e[l];c.idxA<0||c.idxB<0||c.idxA>=n||c.idxB>=n||(t[c.idxA].push(c.idxB),t[c.idxB].push(c.idxA))}const r=new Uint8Array(n),o=[];for(let l=0;l<n;l++){if(r[l]||t[l].length===0)continue;const c=[l];r[l]=1;const f=[];for(;c.length>0;){const i=c.pop();f.push(i);for(const u of t[i])r[u]||(r[u]=1,c.push(u))}f.sort((i,u)=>i-u),o.push(f)}return o.sort((l,c)=>c.length-l.length),o}function $c(n){const e=new Map,t=(r,o,l,c,f)=>{let i=e.get(r);i||(i=new Map,e.set(r,i)),i.set(o,{R:l,forward:c,weight:f})};for(const r of n)t(r.idxA,r.idxB,r.R_ab,!0,r.weight),t(r.idxB,r.idxA,r.R_ab,!1,r.weight);return e}function Zc(n,e,t){n.get(e)?.delete(t),n.get(t)?.delete(e)}function No(n,e,t){const r=n.get(e.idxA),o=n.get(e.idxB);if(!r||!o)return{count:0,wMed:1/0,goodCnt:0,goodFrac:0,minErr:1/0};const l=r.size<o.size?r:o,c=r.size<o.size?o:r,f=[];let i=0,u=0,a=0,s=1/0;for(const m of l.keys()){if(m===e.idxA||m===e.idxB||!c.has(m))continue;const g=o.get(m),y=n.get(m)?.get(e.idxA);if(!g||!y)continue;qr(g,Ao),qr(y,ko),qt(Ao,e.R_ab,Co),qt(ko,Co,Io);const p=Vr(Io,yi),b=Math.min(g.weight,y.weight);f.push({err:p,tw:b}),i+=b,p<=t&&(u+=b,a+=1),p<s&&(s=p)}if(f.length===0)return{count:0,wMed:1/0,goodCnt:0,goodFrac:0,minErr:1/0};f.sort((m,g)=>m.err-g.err);let d=0,w=f[f.length-1].err;for(let m=0;m<f.length;m++)if(d+=f[m].tw,d>=i*.5){w=f[m].err;break}return{count:f.length,wMed:w,goodCnt:a,goodFrac:u/Math.max(1e-9,i),minErr:s}}function Jc(n,e,t){if(e.length<3)return e;const r=22*Math.PI/180,o=[],l=[],c=[],f=new Map,i=new Int32Array(n);for(let b=0;b<n;b++)i[b]=b;const u=b=>{let x=b;for(;i[x]!==x;)x=i[x];let h=b;for(;i[h]!==x;){const A=i[h];i[h]=x,h=A}return x},a=(b,x)=>{const h=u(b),A=u(x);return h===A?!1:(i[A]=h,!0)},s=new Set(e),d=$c(e),w=new Map,m=(b,x)=>b<x?`${b}:${x}`:`${x}:${b}`,g=new Map;for(const b of e)w.set(m(b.idxA,b.idxB),b),g.set(b,No(d,b,t));const y=t*1.2;for(let b=0;b<e.length;b++){let x=null,h=null;for(const E of s){const B=g.get(E);if(B.count===0||B.wMed<=t)continue;B.goodCnt===0&&B.minErr>y&&(!x||B.minErr>x.st.minErr+1e-9||Math.abs(B.minErr-x.st.minErr)<=1e-9&&E.weight<x.e.weight)&&(x={e:E,st:B});const k=(1-B.goodFrac)*100+B.wMed*180/Math.PI-Math.min(20,Math.log2(Math.max(1,E.weight)));(!h||k>h.score+1e-9||Math.abs(k-h.score)<=1e-9&&E.weight<h.e.weight)&&(h={e:E,st:B,score:k})}const A=x??h;if(!A)break;const S=A.e.idxA,P=A.e.idxB,_=[],F=d.get(S),C=d.get(P);if(F&&C){const E=F.size<C.size?F:C,B=F.size<C.size?C:F;for(const k of E.keys())k!==S&&k!==P&&B.has(k)&&_.push(k)}s.delete(A.e),g.delete(A.e),Zc(d,S,P),f.set(A.e,A.st.wMed),l.push(A.e);for(let E=0;E<_.length;E++){const B=_[E],k=w.get(m(S,B));k&&s.has(k)&&g.set(k,No(d,k,t));const I=w.get(m(P,B));I&&s.has(I)&&g.set(I,No(d,I,t))}}for(const b of s){const x=g.get(b);x.count>0?(f.set(b,x.wMed),o.push(b),a(b.idxA,b.idxB)):c.push(b)}const p=b=>{const x=b.inliers.length>>>1;return x===0||x>=40&&b.cheiralityScore>=.65||x>=24&&b.cheiralityScore>=.75};if(c.length>0){const b=da(o);c.sort((h,A)=>A.weight-h.weight);const x=t*1.5;for(const h of c){const A=Xc(b,h.idxA,h.idxB,h.R_ab,5);A.found?(f.set(h,A.errRad),A.errRad<=x?(o.push(h),La(b,h.idxA,h.idxB,h.R_ab),a(h.idxA,h.idxB)):l.push(h)):p(h)?(o.push(h),La(b,h.idxA,h.idxB,h.R_ab),a(h.idxA,h.idxB)):(f.set(h,Math.PI),l.push(h))}}if(l.length>0){const b=l.filter(x=>(f.get(x)??1/0)<=r&&p(x));b.sort((x,h)=>{const A=Math.floor((f.get(x)??Math.PI)*180/Math.PI/3),S=Math.floor((f.get(h)??Math.PI)*180/Math.PI/3);return A!==S?A-S:h.weight-x.weight});for(const x of b)a(x.idxA,x.idxB)&&o.push(x)}return o.length>0?o:e}function Qc(n,e){const t=new Float64Array(n*9),r=new Float64Array(n*3),o=new Uint8Array(n);for(let P=0;P<n;P++)t[P*9]=1,t[P*9+4]=1,t[P*9+8]=1;if(e.length===0||n===0)return{rotations:t,centers:r,registered:o,componentImages:[],anchorIdx:0};const l=da(e),c=Array.from({length:n},()=>[]),f=new Float64Array(n);for(const P of e){const _=$o(l,P.idxA,P.idxB,P.R_ab),F=_.count>0?1/(1+_.medianRad*180/Math.PI/2):.35,C=P.parallaxDeg!==void 0?Math.max(.15,Math.min(1,P.parallaxDeg/2)):1,E=P.weight*F*C;c[P.idxA].push({to:P.idxB,edge:P,forward:!0,mstScore:E}),c[P.idxB].push({to:P.idxA,edge:P,forward:!1,mstScore:E}),f[P.idxA]+=E,f[P.idxB]+=E}let i=0,u=-1;for(let P=0;P<n;P++)f[P]>u&&(u=f[P],i=P);const a=[i];o[i]=1;const s=new Float64Array(n).fill(-1),d=new Array(n).fill(null),w=new Int32Array(n).fill(-1),m=P=>{for(const _ of c[P])o[_.to]||_.mstScore>s[_.to]&&(s[_.to]=_.mstScore,d[_.to]=_,w[_.to]=P)};m(i);const g=new Float64Array(9),y=new Float64Array(9);for(;;){let P=-1,_=-1;for(let D=0;D<n;D++)!o[D]&&s[D]>_&&(_=s[D],P=D);if(P<0)break;const F=w[P],C=d[P],E=C.edge,B=t.subarray(F*9,F*9+9),k=r[F*3],I=r[F*3+1],T=r[F*3+2];if(C.forward){qt(E.R_ab,B,g),t.set(g,P*9);const D=E.t_ab;r[P*3]=k-(g[0]*D[0]+g[3]*D[1]+g[6]*D[2]),r[P*3+1]=I-(g[1]*D[0]+g[4]*D[1]+g[7]*D[2]),r[P*3+2]=T-(g[2]*D[0]+g[5]*D[1]+g[8]*D[2])}else{const D=E.R_ab;y[0]=D[0],y[1]=D[3],y[2]=D[6],y[3]=D[1],y[4]=D[4],y[5]=D[7],y[6]=D[2],y[7]=D[5],y[8]=D[8],qt(y,B,g),t.set(g,P*9);const v=E.t_ab;r[P*3]=k+(B[0]*v[0]+B[3]*v[1]+B[6]*v[2]),r[P*3+1]=I+(B[1]*v[0]+B[4]*v[1]+B[7]*v[2]),r[P*3+2]=T+(B[2]*v[0]+B[5]*v[1]+B[8]*v[2])}o[P]=1,a.push(P),m(P)}let p=0,b=0,x=0;for(const P of a)p+=r[P*3],b+=r[P*3+1],x+=r[P*3+2];const h=a.length;p/=h,b/=h,x/=h;let A=0;for(const P of a){const _=r[P*3]-p,F=r[P*3+1]-b,C=r[P*3+2]-x;r[P*3]=_,r[P*3+1]=F,r[P*3+2]=C,A+=_*_+F*F+C*C}const S=Math.sqrt(A/Math.max(1,h));if(S>1e-12){const P=1/S;for(const _ of a)r[_*3]*=P,r[_*3+1]*=P,r[_*3+2]*=P}return{rotations:t,centers:r,registered:o,componentImages:a,anchorIdx:i}}const nu=8e4;function bi(n,e,t,r,o=nu,l){const c=n.length,f=new Uint32Array(c+1);for(let T=0;T<c;T++)f[T+1]=f[T]+(n[T].xy.length>>>1);const i=f[c];if(i===0||e.length===0)return uo();const u=new Int32Array(i).fill(-1),a=new Uint8Array(i),s=[],d=T=>{u[T]===-1&&(u[T]=T,s.push(T))},w=T=>{let D=T;for(;u[D]!==D;)D=u[D];let v=T;for(;u[v]!==D;){const O=u[v];u[v]=D,v=O}return D},m=(T,D)=>{const v=w(T),O=w(D);v!==O&&(a[v]<a[O]?u[v]=O:a[v]>a[O]?u[O]=v:(u[O]=v,a[v]+=1))},g=new Uint32Array(i);for(let T=0;T<c;T++)g.fill(T,f[T],f[T+1]);for(let T=0;T<e.length;T++){const D=e[T];if(!r[D.idxA]||!r[D.idxB])continue;const v=f[D.idxA],O=f[D.idxB],G=n[D.idxA].xy.length>>>1,R=n[D.idxB].xy.length>>>1,j=D.inliers;for(let U=0;U<j.length;U+=2){const q=j[U],L=j[U+1];if(q>=G||L>=R)continue;const N=v+q,V=O+L;d(N),d(V),m(N,V)}}if(s.length===0)return uo();const y=new Map;for(let T=0;T<s.length;T++){const D=s[T],v=w(D);let O=y.get(v);O?O.push(D):(O=[D],y.set(v,O))}const p=[],b=new Int32Array(c),x=new Int32Array(c);let h=0;for(const T of y.values()){if(T.length<2)continue;if(T.length===2){g[T[0]]!==g[T[1]]&&p.push(T);continue}h+=1;let D=!1;for(let O=0;O<T.length;O++){const G=g[T[O]];b[G]===h?(x[G]=h,D=!0):b[G]=h}if(!D){p.push(T);continue}const v=[];for(let O=0;O<T.length;O++)x[g[T[O]]]!==h&&v.push(T[O]);v.length>=2&&p.push(v)}if(p.length===0)return uo();let A=p;if(p.length>o){const T=new Int32Array(p.length),D=new Int32Array(p.length);for(let v=0;v<p.length;v++){D[v]=v;const O=p[v];let G=g[O[0]],R=G;for(let j=1;j<O.length;j++){const U=g[O[j]];U<G&&(G=U),U>R&&(R=U)}T[v]=R-G}D.sort((v,O)=>{const G=p[O].length-p[v].length;return G!==0?G:T[O]-T[v]}),A=new Array(o);for(let v=0;v<o;v++)A[v]=p[D[v]]}let S=0;for(let T=0;T<A.length;T++)S+=A[T].length;const P=A.length,_=new Uint32Array(P+1),F=new Uint32Array(S),C=new Float32Array(S*2),E=new Float32Array(S*2),B=new Uint32Array(S);let k=0,I=0;for(let T=0;T<P;T++){const D=A[T],v=I;for(let O=0;O<D.length;O++){const G=D[O],R=g[G],j=G-f[R],U=n[R].xy,q=U[j*2],L=U[j*2+1];let N,V;if(l){const M=l(R,q,L);if(!M)continue;N=M[0],V=M[1]}else{const M=1/t[R];N=(q-n[R].cx)*M,V=(L-n[R].cy)*M}F[I]=R,B[I]=j,E[I*2]=q,E[I*2+1]=L,C[I*2]=N,C[I*2+1]=V,I+=1}I-v>=2?(_[k]=v,k+=1):I=v}return k===0?uo():(_[k]=I,{numTracks:k,numObs:I,trackPtr:k===P?_:_.subarray(0,k+1),obsImg:I===S?F:F.subarray(0,I),obsNormXY:I===S?C:C.subarray(0,I*2),obsPxXY:I===S?E:E.subarray(0,I*2),obsKp:I===S?B:B.subarray(0,I)})}function uo(){return{numTracks:0,numObs:0,trackPtr:new Uint32Array(1),obsImg:new Uint32Array(0),obsNormXY:new Float32Array(0),obsPxXY:new Float32Array(0),obsKp:new Uint32Array(0)}}const Hr={rotAvgIters:250,epipolarIters:300,minTriangAngleDeg:1.5,maxReprojPx:4,focalSearch:!0};function eu(n){const e=[];for(let r=0;r<n.length;r++){const o=n[r].detectScale;typeof o=="number"&&Number.isFinite(o)&&o>0&&e.push(Math.min(1,o))}if(e.length===0)return 1;e.sort((r,o)=>r-o);const t=e[e.length>>1];return t<.99?Math.min(4,1/t):1}function tu(n){if(!n.allFinite)return{accepted:!1,reason:"Non-finite camera pose or 3D point"};if(n.covisComponents!==void 0&&n.covisComponents>1)return{accepted:!1,reason:`3D covisibility graph is disconnected into ${n.covisComponents} components`};if(n.multiViewScaleComponents!==void 0&&n.multiViewScaleComponents>1)return{accepted:!1,reason:`3+-view scale covisibility graph is disconnected into ${n.multiViewScaleComponents} multi-camera components`};if(n.hasBogusIntrinsics===!0)return{accepted:!1,reason:"Bogus camera intrinsics or excessive radial distortion"};if((n.wideBaselineChecked??0)>=10&&n.baselineAgreementFrac!==void 0&&!(n.baselineAgreementFrac>=.55))return{accepted:!1,reason:`Pose-graph baseline direction agreement too low (${(n.baselineAgreementFrac*100).toFixed(1)}% < 55%)`};if((n.checkedEdges??0)>=3){if(n.medianEdgeRotErrDeg!==void 0&&!(n.medianEdgeRotErrDeg<=6))return{accepted:!1,reason:`Pose-graph rotation residual too high (median=${n.medianEdgeRotErrDeg.toFixed(2)}°)`};if(n.edgeAgreementFrac!==void 0&&!(n.edgeAgreementFrac>=.7))return{accepted:!1,reason:`Pose-graph edge agreement too low (${(n.edgeAgreementFrac*100).toFixed(1)}% < 70%)`}}if(n.totalImages!==void 0&&n.totalImages>=6){const o=Math.floor(.5*n.totalImages);if(n.registered<o)return{accepted:!1,reason:`Primary model registered ${n.registered}/${n.totalImages} below 50% gate (${o})`};const l=Math.floor(.7*n.totalImages),c=n.totalRegisteredWithSecondary??n.registered;if(c<l)return{accepted:!1,reason:`Registered ${c}/${n.totalImages} below 70% total-image gate (${l})`}}const e=Math.max(3,Math.floor(.85*n.largestComponent));if(n.registered<e)return{accepted:!1,reason:`Registered ${n.registered}/${n.largestComponent} below 85% gate (${e})`};const t=Math.max(50,n.registered*25);if(n.points3D<t)return{accepted:!1,reason:`3D points ${n.points3D} below minimum gate (${t})`};const r=n.reprojScaleFactor&&n.reprojScaleFactor>1?n.reprojScaleFactor:1;return!(n.medianReprojPx<=2*r)||!(n.meanReprojPx<=3.5*r)?{accepted:!1,reason:`Reprojection error too high (median=${n.medianReprojPx.toFixed(2)}px, mean=${n.meanReprojPx.toFixed(2)}px)`}:{accepted:!0}}function ru(n){switch(n){case"pinhole":return Zn.SIMPLE_PINHOLE;case"radial2":return Zn.RADIAL;case"opencv":case"full_opencv":return Zn.OPENCV;default:return Zn.SIMPLE_RADIAL}}function ou(n,e){const t=e??"auto",r=new Map,o=new Int32Array(n.length),l=[];for(let f=0;f<n.length;f++){const i=n[f],u=t==="per-image"?`img:${i.uuid}`:t==="shared"?`dim:${i.width}x${i.height}`:i.cameraGroupKey??(i.sensorId!==null&&i.sensorId!==void 0?`sensor:${String(i.sensorId)}`:`dim:${i.width}x${i.height}`);let a=r.get(u);if(a===void 0)a=l.length,r.set(u,a),l.push({groupKey:u,sensorId:t==="per-image"?null:i.sensorId??null,width:i.width,height:i.height,cxSum:i.cx,cySum:i.cy,fSum:i.focalPriorPx,imageIndices:[f]});else{const s=l[a];s.sensorId!==(i.sensorId??null)&&(s.sensorId=null),s.cxSum+=i.cx,s.cySum+=i.cy,s.fSum+=i.focalPriorPx,s.imageIndices.push(f)}o[f]=a}const c=l.map(f=>{const i=f.imageIndices.length;return{groupKey:f.groupKey,sensorId:f.sensorId,width:f.width,height:f.height,cx:f.cxSum/i,cy:f.cySum/i,focalPriorPx:f.fSum/i,imageIndices:f.imageIndices}});return{numCameras:c.length,imageCamera:o,camMeta:c}}function au(n,e){const t=new Map;for(const o of e)o.sensorId!==null&&o.sensorId!==void 0&&t.set(o.sensorId,(t.get(o.sensorId)??0)+1);const r=[];for(let o=0;o<n.numCameras;o++){const l=n.cameraModel[o],c=o*ce;let f=0,i=0,u=0,a=0;if(l===Zn.SIMPLE_RADIAL)f=n.cameraParams[c+3];else if(l===Zn.RADIAL)f=n.cameraParams[c+3],i=n.cameraParams[c+4];else if(l===Zn.OPENCV)f=n.cameraParams[c+4],i=n.cameraParams[c+5],u=n.cameraParams[c+6],a=n.cameraParams[c+7];else continue;if(Math.abs(f)===0&&Math.abs(i)===0&&Math.abs(u)===0&&Math.abs(a)===0)continue;const s=e[o],d={...Number.isFinite(f)&&f!==0?{k1:f}:{},...Number.isFinite(i)&&i!==0?{k2:i}:{},...Number.isFinite(u)&&u!==0?{p1:u}:{},...Number.isFinite(a)&&a!==0?{p2:a}:{}};if(Object.keys(d).length===0)continue;const w=s&&s.sensorId!==null&&s.sensorId!==void 0&&(t.get(s.sensorId)??0)>1;if(s&&s.sensorId!==null&&s.sensorId!==void 0&&!w)r.push({sensorId:s.sensorId,...s.groupKey?{cameraGroupKey:s.groupKey}:{},full:!0,...d});else if(s)for(const m of s.imageIndices)n.registered[m]&&r.push({sensorId:s.sensorId??null,...s.groupKey?{cameraGroupKey:s.groupKey}:{},imageUuid:n.imageUuids[m],full:!0,...d})}return r}function hi(n){return{status:"rejected",reason:n,cameras:[],points:{pos:new Float64Array(0),col:null,colorMask:null,viewUuids:[],vcount:new Uint32Array(0),vcam:new Uint32Array(0),vkp:new Uint32Array(0),vx:null,vy:null},summary:{solver:"fastmap-gpu",rejected:!0,reason:n},secondaryModels:[]}}function wr(n,e){return{accepted:!1,rejectReason:n,result:hi(n),stats:{registered:e.registered??0,largestComponent:e.largestComponent??0,points3D:e.points3D??0,medianReprojPx:e.medianReprojPx??1/0,meanReprojPx:e.meanReprojPx??1/0,focalScale:e.focalScale,stageMs:e.stageMs}}}function iu(n,e,t,r,o,l){const c=e*ce;n.fill(0,c,c+ce),t===Zn.OPENCV?(n[c]=r,n[c+1]=r,n[c+2]=o,n[c+3]=l):(n[c]=r,n[c+1]=o,n[c+2]=l)}function su(n,e,t,r,o,l,c,f,i,u,a){const s=n.length,{numCameras:d,imageCamera:w,camMeta:m}=ou(n,a),g=new Int32Array(d),y=new Uint8Array(d),p=new Int32Array(d),b=new Int32Array(d),x=new Int32Array(d),h=new Float64Array(d*ce),A=js(u);for(let N=0;N<d;N++){const V=m[N];let M=0;for(const H of V.imageIndices)M+=e[H];const z=M/V.imageIndices.length;g[N]=N+1,y[N]=u,p[N]=A,b[N]=V.width,x[N]=V.height,iu(h,N,u,z,V.cx,V.cy)}const S=new Int32Array(s),P=new Array(s),_=new Array(s),F=new Int32Array(s),C=new Float64Array(s*3),E=new Int32Array(s+1);for(let N=0;N<s;N++){const V=n[N];S[N]=N+1,P[N]=V.uuid,_[N]=V.uuid,F[N]=o[N]?0:-1;const M=N*9,z=N*3,H=r[z],W=r[z+1],Y=r[z+2];C[z]=-(t[M]*H+t[M+1]*W+t[M+2]*Y),C[z+1]=-(t[M+3]*H+t[M+4]*W+t[M+5]*Y),C[z+2]=-(t[M+6]*H+t[M+7]*W+t[M+8]*Y),E[N+1]=E[N]+(V.xy.length>>>1)}const B=E[s],k=new Float64Array(B*2),I=new Int32Array(B);for(let N=0;N<s;N++){const V=n[N].xy,M=E[N],z=V.length>>>1;for(let H=0;H<z;H++)k[(M+H)*2]=V[H*2],k[(M+H)*2+1]=V[H*2+1],I[M+H]=N}const T=new Int32Array(B).fill(-1),D=new Int32Array(l.numTracks).fill(-1),v=[],O=[],G=[],R=new Float64Array(2),j=f*2;for(let N=0;N<l.numTracks;N++){if(!(c[N*4+3]>=0))continue;const V=c[N*4],M=c[N*4+1],z=c[N*4+2];if(!Number.isFinite(V)||!Number.isFinite(M)||!Number.isFinite(z))continue;const H=l.trackPtr[N],W=l.trackPtr[N+1],Y=[];let $=0,X=0,J=0,K=0;for(let on=H;on<W;on++){const tn=l.obsImg[on],sn=l.obsKp[on],wn=E[tn]+sn,Sn=tn*9,gn=tn*3,en=t[Sn]*V+t[Sn+1]*M+t[Sn+2]*z+C[gn],Z=t[Sn+3]*V+t[Sn+4]*M+t[Sn+5]*z+C[gn+1],Q=t[Sn+6]*V+t[Sn+7]*M+t[Sn+8]*z+C[gn+2],un=w[tn];if(!Xt(h,un,y[un],en,Z,Q,R,0))continue;const An=Math.hypot(R[0]-k[wn*2],R[1]-k[wn*2+1]);if(!Number.isFinite(An)||An>j)continue;Y.push(on);const Un=n[tn].rgb;Un&&sn*3+2<Un.length&&($+=Un[sn*3],X+=Un[sn*3+1],J+=Un[sn*3+2],K+=1)}if(Y.length<2)continue;const rn=v.length/3;D[N]=rn,v.push(V,M,z);for(let on=0;on<Y.length;on++){const tn=Y[on];T[E[l.obsImg[tn]]+l.obsKp[tn]]=rn}K>0?(O.push(Math.round($/K),Math.round(X/K),Math.round(J/K)),G.push(1)):(O.push(180,180,180),G.push(0))}const U=v.length/3,q=new Uint8Array(U).fill(1);return{state:{numCameras:d,cameraIds:g,cameraModel:y,cameraColmapModelId:p,cameraWidth:b,cameraHeight:x,cameraParams:h,initialParams:new Float64Array(h),numImages:s,imageIds:S,imageNames:P,imageUuids:_,imageCamera:w,registered:new Uint8Array(o),rotation:new Float64Array(t),translation:C,component:F,imageOffset:E,numKeypoints:B,xy:k,imageOf:I,pointOf:T,rays:new Float64Array(B*3),raysDirty:!0,corrPtr:new Int32Array(B+1),corrTarget:new Int32Array(0),pairImages:new Int32Array(0),matchPtr:new Int32Array(1),matchKpA:new Int32Array(0),matchKpB:new Int32Array(0),pointCount:U,xyz:Float64Array.from(v),rgb:Uint8Array.from(O),hasColor:Uint8Array.from(G),alive:q,pixelCenterOffset:0,maxAngleErrorRad:2*Math.PI/180,minTriangulationAngleRad:i*Math.PI/180,maxReprojectionErrorPx:f},imgOffset:E,trackToPt:D,camMeta:m}}function Lo(n,e){const t=new Uint8Array(n.numImages);t[e]=1;const r=e*9,o=e*3,l=-(n.rotation[r]*n.translation[o]+n.rotation[r+3]*n.translation[o+1]+n.rotation[r+6]*n.translation[o+2]),c=-(n.rotation[r+1]*n.translation[o]+n.rotation[r+4]*n.translation[o+1]+n.rotation[r+7]*n.translation[o+2]),f=-(n.rotation[r+2]*n.translation[o]+n.rotation[r+5]*n.translation[o+1]+n.rotation[r+8]*n.translation[o+2]);let i=-1,u=-1,a=0;for(let s=0;s<n.numImages;s++){if(s===e||!n.registered[s])continue;const d=s*9,w=s*3,m=-(n.rotation[d]*n.translation[w]+n.rotation[d+3]*n.translation[w+1]+n.rotation[d+6]*n.translation[w+2]),g=-(n.rotation[d+1]*n.translation[w]+n.rotation[d+4]*n.translation[w+1]+n.rotation[d+7]*n.translation[w+2]),y=-(n.rotation[d+2]*n.translation[w]+n.rotation[d+5]*n.translation[w+1]+n.rotation[d+8]*n.translation[w+2]),p=m-l,b=g-c,x=y-f,h=p*p+b*b+x*x;if(h>u){u=h,i=s;const A=Math.abs(n.translation[w]),S=Math.abs(n.translation[w+1]),P=Math.abs(n.translation[w+2]);a=A>=S&&A>=P?0:S>=P?1:2}}return{constantPose:t,fixedTranslation:i>=0?[{image:i,axis:a}]:[]}}function $r(n,e,t){const r=[];let o=!0;const l=new Float64Array(2);for(let s=0;s<n.numImages;s++){if(!n.registered[s])continue;for(let p=0;p<9;p++)Number.isFinite(n.rotation[s*9+p])||(o=!1);for(let p=0;p<3;p++)Number.isFinite(n.translation[s*3+p])||(o=!1);const d=n.imageCamera[s],[w,m,g,y]=Ar(n.cameraParams,d,n.cameraModel[d]);(!Number.isFinite(w)||!(w>1)||!Number.isFinite(m)||!(m>1)||!Number.isFinite(g)||!Number.isFinite(y))&&(o=!1)}const c=new Uint32Array(n.pointCount),f=new Uint8Array(n.pointCount);for(let s=0;s<n.numKeypoints;s++){const d=n.pointOf[s];if(d<0)continue;if(!n.alive[d]){n.pointOf[s]=-1;continue}const w=n.imageOf[s];if(!n.registered[w])continue;const m=n.xyz[d*3],g=n.xyz[d*3+1],y=n.xyz[d*3+2];if(!Number.isFinite(m)||!Number.isFinite(g)||!Number.isFinite(y)){o=!1,f[d]=1,n.pointOf[s]=-1;continue}const p=w*9,b=w*3,x=n.rotation[p]*m+n.rotation[p+1]*g+n.rotation[p+2]*y+n.translation[b],h=n.rotation[p+3]*m+n.rotation[p+4]*g+n.rotation[p+5]*y+n.translation[b+1],A=n.rotation[p+6]*m+n.rotation[p+7]*g+n.rotation[p+8]*y+n.translation[b+2],S=n.imageCamera[w];if(!Xt(n.cameraParams,S,n.cameraModel[S],x,h,A,l,0)){n.pointOf[s]=-1;continue}const _=Math.hypot(l[0]-n.xy[s*2],l[1]-n.xy[s*2+1]);if(!Number.isFinite(_)||_>e){n.pointOf[s]=-1;continue}c[d]+=1,r.push(_)}let i=0,u=!1;for(let s=0;s<n.pointCount;s++)if(n.alive[s]){if(f[s]||c[s]<2){n.alive[s]=0,u=!0;continue}c[s]>=2&&(i+=1)}if(u)for(let s=0;s<n.numKeypoints;s++){const d=n.pointOf[s];d>=0&&!n.alive[d]&&(n.pointOf[s]=-1)}if(r.length===0)return{livePoints:i,medianPx:1/0,meanPx:1/0,allFinite:o};let a=0;for(let s=0;s<r.length;s++)a+=r[s];return r.sort((s,d)=>s-d),{livePoints:i,medianPx:r[r.length>>1],meanPx:a/r.length,allFinite:o}}function cu(n,e){const t=[],r=[],o=new Int32Array(n.numImages).fill(-1);for(let x=0;x<n.numImages;x++){if(!n.registered[x])continue;const h=t.length;o[x]=h;const A=x*9,S=x*3,P=n.imageCamera[x],[_,F,C,E]=Ar(n.cameraParams,P,n.cameraModel[P]),B=n.cameraWidth[P],k=n.cameraHeight[P],I=e[x].uuid;r.push(I),t.push({uuid:I,...B>0&&k>0?{width:B,height:k}:{},R:[[n.rotation[A],n.rotation[A+1],n.rotation[A+2]],[n.rotation[A+3],n.rotation[A+4],n.rotation[A+5]],[n.rotation[A+6],n.rotation[A+7],n.rotation[A+8]]],t:[n.translation[S],n.translation[S+1],n.translation[S+2]],K:{fx:_,fy:F,cx:C,cy:E}})}const l=Array.from({length:n.pointCount},()=>[]);for(let x=0;x<n.numKeypoints;x++){const h=n.pointOf[x];h<0||!n.alive[h]||o[n.imageOf[x]]<0||l[h].push(x)}let c=0,f=0;for(let x=0;x<n.pointCount;x++)n.alive[x]&&l[x].length>=2&&(c+=1,f+=l[x].length);const i=new Float64Array(c*3),u=new Uint8Array(c*3),a=new Uint8Array(c),s=new Uint32Array(c),d=new Uint32Array(f),w=new Uint32Array(f),m=new Float32Array(f),g=new Float32Array(f);let y=0,p=0;const b=new Float64Array(2);for(let x=0;x<n.pointCount;x++){if(!n.alive[x]||l[x].length<2)continue;i[y*3]=n.xyz[x*3],i[y*3+1]=n.xyz[x*3+1],i[y*3+2]=n.xyz[x*3+2],u[y*3]=n.rgb[x*3],u[y*3+1]=n.rgb[x*3+1],u[y*3+2]=n.rgb[x*3+2],a[y]=n.hasColor[x];const h=l[x];s[y]=h.length;for(let A=0;A<h.length;A++){const S=h[A],P=n.imageOf[S],_=n.imageCamera[P],F=n.cameraModel[_],[C,E,B,k]=Ar(n.cameraParams,_,F),I=n.xy[S*2],T=n.xy[S*2+1];d[p]=o[P],w[p]=S-n.imageOffset[P];const D=C>1e-9?(I-B)/C:0,v=E>1e-9?(T-k)/E:0;oa(n.cameraParams,_,F,D,v,b,0)?(m[p]=C*b[0]+B,g[p]=E*b[1]+k):(m[p]=I,g[p]=T),p+=1}y+=1}return{cameras:t,points:{pos:i,col:u,colorMask:a,viewUuids:r,vcount:s,vcam:d,vkp:w,vx:m,vy:g},registeredCount:t.length}}function wi(n){const e=[];for(let g=0;g<n.numImages;g++)n.registered[g]&&e.push(g);const t=e.length;if(t<8)return null;const r=new Float64Array(n.numImages*3),o=new Array(t),l=new Array(t),c=new Array(t);for(let g=0;g<t;g++){const y=e[g],p=y*9,b=y*3,x=-(n.rotation[p]*n.translation[b]+n.rotation[p+3]*n.translation[b+1]+n.rotation[p+6]*n.translation[b+2]),h=-(n.rotation[p+1]*n.translation[b]+n.rotation[p+4]*n.translation[b+1]+n.rotation[p+7]*n.translation[b+2]),A=-(n.rotation[p+2]*n.translation[b]+n.rotation[p+5]*n.translation[b+1]+n.rotation[p+8]*n.translation[b+2]);r[y*3]=x,r[y*3+1]=h,r[y*3+2]=A,o[g]=x,l[g]=h,c[g]=A}o.sort((g,y)=>g-y),l.sort((g,y)=>g-y),c.sort((g,y)=>g-y);const f=t>>1,i=[o[f],l[f],c[f]],u=new Float64Array(n.numImages),a=new Array(t),s=new Float64Array(n.numImages),d=new Array(t),w=t>1024?Math.ceil(t/512):1;for(let g=0;g<t;g++){const y=e[g],p=r[y*3],b=r[y*3+1],x=r[y*3+2],h=Math.hypot(p-i[0],b-i[1],x-i[2]);u[y]=h,a[g]=h;let A=1/0;for(let P=0;P<t;P+=w){const _=e[P];if(_===y)continue;const F=p-r[_*3],C=b-r[_*3+1],E=x-r[_*3+2],B=F*F+C*C+E*E;B<A&&(A=B)}const S=Math.sqrt(A);s[y]=S,d[g]=S}a.sort((g,y)=>g-y),d.sort((g,y)=>g-y);const m=Math.min(t-1,Math.floor(t*.9));return{numRegistered:t,centers:r,medCenter:i,nnDist:s,distCenter:u,medNN:d[f],p90Radius:a[m]}}function zo(n,e,t,r=12,o=t*.75,l){const c=new Uint32Array(n.pointCount);for(let A=0;A<n.numKeypoints;A++){const S=n.pointOf[A];if(!(S<0)){if(!n.alive[S]){n.pointOf[A]=-1;continue}n.registered[n.imageOf[A]]&&(c[S]+=1)}}const f=Array.from({length:n.numImages},()=>[]),i=new Uint32Array(n.numImages),u=new Float64Array(2);for(let A=0;A<n.numKeypoints;A++){const S=n.pointOf[A];if(S<0||!n.alive[S])continue;const P=n.imageOf[A];if(!n.registered[P])continue;const _=n.xyz[S*3],F=n.xyz[S*3+1],C=n.xyz[S*3+2];if(!Number.isFinite(_)||!Number.isFinite(F)||!Number.isFinite(C))continue;const E=P*9,B=P*3,k=n.rotation[E]*_+n.rotation[E+1]*F+n.rotation[E+2]*C+n.translation[B],I=n.rotation[E+3]*_+n.rotation[E+4]*F+n.rotation[E+5]*C+n.translation[B+1],T=n.rotation[E+6]*_+n.rotation[E+7]*F+n.rotation[E+8]*C+n.translation[B+2],D=n.imageCamera[P];if(!Xt(n.cameraParams,D,n.cameraModel[D],k,I,T,u,0))continue;const v=Math.hypot(u[0]-n.xy[A*2],u[1]-n.xy[A*2+1]);Number.isFinite(v)&&v<=t*2&&(f[P].push(v),c[S]>=3&&(i[P]+=1))}let a=0;const s=[];for(let A=0;A<n.numImages;A++)n.registered[A]&&(a+=1,s.push(i[A]));let d=0;a>=6&&(s.sort((A,S)=>A-S),d=s[s.length>>1]);let w=null;const m=l?.maxCamEdgeRotDeg;if(l?.edges&&m!==void 0){w=Array.from({length:n.numImages},()=>[]);const A=new Float64Array(9),S=new Float64Array(9);for(let P=0;P<l.edges.length;P++){const _=l.edges[P];if(!n.registered[_.idxA]||!n.registered[_.idxB])continue;const F=n.rotation.subarray(_.idxA*9,_.idxA*9+9),C=n.rotation.subarray(_.idxB*9,_.idxB*9+9);A[0]=F[0],A[1]=F[3],A[2]=F[6],A[3]=F[1],A[4]=F[4],A[5]=F[7],A[6]=F[2],A[7]=F[5],A[8]=F[8],qt(C,A,S);const E=Vr(S,_.R_ab)*180/Math.PI;Number.isFinite(E)&&(w[_.idxA].push(E),w[_.idxB].push(E))}}const g=l?.checkSpatialOutliers?wi(n):null,y=d>0?Math.max(6,Math.min(40,Math.floor(.15*d))):6,p=d>0?Math.max(15,Math.min(80,Math.floor(.35*d))):15,b=d>0?Math.max(8,Math.min(50,Math.floor(.2*d))):8,x=d>0?Math.max(20,Math.min(100,Math.floor(.4*d))):20;let h=0;for(let A=0;A<n.numImages;A++){if(!n.registered[A]||A===e)continue;const S=f[A],P=S.length;let _=1/0;P>0&&(S.sort((C,E)=>C-E),_=S[P>>1]);let F=P<r||_>o;if(!F&&w&&m!==void 0){const C=w[A];if(C.length>=1){C.sort((k,I)=>k-I);const E=C[C.length>>1],B=i[A];(E>m&&B<y||C.length>=2&&E>Math.max(20,m*2.5)&&B<p)&&(F=!0)}}if(!F&&g&&g.medNN>1e-9&&g.p90Radius>1e-9){const C=g.nnDist[A],E=g.distCenter[A],B=i[A],{medNN:k,p90Radius:I}=g;((C>Math.max(6*k,1.2*I)||E>3.5*I)&&B<b||(C>Math.max(12*k,2.5*I)||E>6*I)&&B<x)&&(F=!0)}if(F){n.registered[A]=0,n.component[A]=-1;const C=n.imageOffset[A],E=n.imageOffset[A+1];for(let B=C;B<E;B++)n.pointOf[B]=-1;h+=1}}if(h>0){const A=new Uint32Array(n.pointCount);for(let P=0;P<n.numKeypoints;P++){const _=n.pointOf[P];_>=0&&n.alive[_]&&n.registered[n.imageOf[P]]&&(A[_]+=1)}let S=!1;for(let P=0;P<n.pointCount;P++)n.alive[P]&&A[P]<2&&(n.alive[P]=0,S=!0);if(S)for(let P=0;P<n.numKeypoints;P++){const _=n.pointOf[P];_>=0&&!n.alive[_]&&(n.pointOf[P]=-1)}}return h}function xi(n){const e=new Uint32Array(n.pointCount);for(let r=0;r<n.numKeypoints;r++){const o=n.pointOf[r];o>=0&&n.alive[o]&&n.registered[n.imageOf[r]]&&(e[o]+=1)}let t=!1;for(let r=0;r<n.pointCount;r++)n.alive[r]&&e[r]<2&&(n.alive[r]=0,t=!0);if(t)for(let r=0;r<n.numKeypoints;r++){const o=n.pointOf[r];o>=0&&!n.alive[o]&&(n.pointOf[r]=-1)}}function za(n,e=2,t=1.2){const r=Math.cos(e*Math.PI/180),o=Math.cos(t*Math.PI/180),l=new Float64Array(n.numImages*3);for(let i=0;i<n.numImages;i++){if(!n.registered[i])continue;const u=i*9,a=i*3;l[i*3]=-(n.rotation[u]*n.translation[a]+n.rotation[u+3]*n.translation[a+1]+n.rotation[u+6]*n.translation[a+2]),l[i*3+1]=-(n.rotation[u+1]*n.translation[a]+n.rotation[u+4]*n.translation[a+1]+n.rotation[u+7]*n.translation[a+2]),l[i*3+2]=-(n.rotation[u+2]*n.translation[a]+n.rotation[u+5]*n.translation[a+1]+n.rotation[u+8]*n.translation[a+2])}const c=Array.from({length:n.pointCount},()=>[]);for(let i=0;i<n.numKeypoints;i++){const u=n.pointOf[i];if(u<0||!n.alive[u])continue;const a=n.imageOf[i];n.registered[a]&&c[u].push(a)}let f=0;for(let i=0;i<n.pointCount;i++){if(!n.alive[i])continue;const u=c[i],a=u.length;if(a<2){n.alive[i]=0,f+=1;continue}const s=n.xyz[i*3],d=n.xyz[i*3+1],w=n.xyz[i*3+2],m=new Float64Array(a),g=new Float64Array(a),y=new Float64Array(a);let p=0;for(let h=0;h<a;h++){const A=u[h]*3,S=s-l[A],P=d-l[A+1],_=w-l[A+2],F=Math.hypot(S,P,_);F>1e-12&&Number.isFinite(F)&&(m[p]=S/F,g[p]=P/F,y[p]=_/F,p+=1)}if(p<2){n.alive[i]=0,f+=1;continue}let b=1;if(p<=8)for(let h=0;h<p;h++)for(let A=h+1;A<p;A++){const S=m[h]*m[A]+g[h]*g[A]+y[h]*y[A];S<b&&(b=S)}else{let h=1,A=1;for(let S=1;S<p;S++){const P=m[0]*m[S]+g[0]*g[S]+y[0]*y[S];P<A&&(A=P,h=S)}b=A;for(let S=0;S<p;S++){if(S===h)continue;const P=m[h]*m[S]+g[h]*g[S]+y[h]*y[S];P<b&&(b=P)}}b>(a===2?r:o)&&(n.alive[i]=0,f+=1)}if(f>0)for(let i=0;i<n.numKeypoints;i++){const u=n.pointOf[i];u>=0&&!n.alive[u]&&(n.pointOf[i]=-1)}return f}function lo(n,e,t=6){const r=n.numImages,o=[],l=new Uint32Array(r);for(let g=0;g<r;g++)n.registered[g]&&o.push(g);if(o.length<=1)return{components:o.length===1?[o]:[],anchorIdx:e,demoted:0};const c=o.length>=8?t:Math.min(3,t),f=Array.from({length:n.pointCount},()=>[]);for(let g=0;g<n.numKeypoints;g++){const y=n.pointOf[g];if(y<0||!n.alive[y])continue;const p=n.imageOf[g];n.registered[p]&&(l[p]+=1,f[y].push(p))}const i=new Map;for(let g=0;g<n.pointCount;g++){if(!n.alive[g])continue;const y=f[g],p=y.length;if(!(p<2))for(let b=0;b<p;b++){const x=y[b];for(let h=b+1;h<p;h++){const A=y[h];if(x===A)continue;const S=x<A?x:A,P=x<A?A:x,_=S*r+P;i.set(_,(i.get(_)??0)+1)}}}const u=Array.from({length:r},()=>[]);for(const[g,y]of i){if(y<c)continue;const p=Math.floor(g/r),b=g-p*r;u[p].push(b),u[b].push(p)}const a=new Uint8Array(r),s=[];for(const g of o){if(a[g])continue;const y=[g];a[g]=1;const p=[];for(;y.length>0;){const b=y.pop();p.push(b);for(const x of u[b])!a[x]&&n.registered[x]&&(a[x]=1,y.push(x))}p.sort((b,x)=>b-x),s.push(p)}if(s.sort((g,y)=>y.length-g.length),s.length<=1)return{components:s,anchorIdx:e,demoted:0};const d=new Uint8Array(r);for(const g of s[0])d[g]=1;let w=0;for(const g of o){if(d[g])continue;n.registered[g]=0,n.component[g]=-1;const y=n.imageOffset[g],p=n.imageOffset[g+1];for(let b=y;b<p;b++)n.pointOf[b]=-1;w+=1}w>0&&xi(n);let m=e;if(!d[m]){let g=-1;for(const y of s[0])l[y]>g&&(g=l[y],m=y)}return{components:s,anchorIdx:m,demoted:w}}function qo(n,e,t=6){const r=n.numImages,o=[],l=new Uint32Array(r);for(let y=0;y<r;y++)n.registered[y]&&o.push(y);if(o.length<=2)return{multiCamComponents:o.length>=2?1:0,anchorIdx:e,demoted:0};const c=Array.from({length:n.pointCount},()=>[]);for(let y=0;y<n.numKeypoints;y++){const p=n.pointOf[y];if(p<0||!n.alive[p])continue;const b=n.imageOf[y];n.registered[b]&&(l[b]+=1,c[p].push(b))}const f=Array.from({length:r},()=>[]),i=new Map;for(let y=0;y<n.pointCount;y++){if(!n.alive[y])continue;const p=c[y],b=p.length;if(!(b<2))if(b>=3)for(let x=0;x<b;x++){const h=p[x];for(let A=x+1;A<b;A++){const S=p[A];h!==S&&(f[h].push(S),f[S].push(h))}}else{const x=p[0],h=p[1];if(x===h)continue;const A=x<h?x:h,S=x<h?h:x,P=A*r+S;i.set(P,(i.get(P)??0)+1)}}const u=new Uint8Array(r),a=[];for(const y of o){if(u[y])continue;const p=[y];u[y]=1;const b=[];for(;p.length>0;){const x=p.pop();b.push(x);for(const h of f[x])!u[h]&&n.registered[h]&&(u[h]=1,p.push(h))}b.sort((x,h)=>x-h),a.push(b)}const s=a.filter(y=>y.length>=2).sort((y,p)=>p.length-y.length);if(s.length<=1)return{multiCamComponents:s.length,anchorIdx:e,demoted:0};const d=s[0],w=new Uint8Array(r);for(const y of d)w[y]=1;for(const y of a){if(y.length!==1)continue;const p=y[0];let b=0;for(const x of d){const h=p<x?p:x,A=p<x?x:p;b+=i.get(h*r+A)??0}b>=t&&(w[p]=1)}let m=0;for(const y of o){if(w[y])continue;n.registered[y]=0,n.component[y]=-1;const p=n.imageOffset[y],b=n.imageOffset[y+1];for(let x=p;x<b;x++)n.pointOf[x]=-1;m+=1}m>0&&xi(n);let g=e;if(!w[g]){let y=-1;for(const p of d)l[p]>y&&(y=l[p],g=p)}return{multiCamComponents:1,anchorIdx:g,demoted:m}}function Bi(n,e,t,r,o,l,c,f,i=.5){const u=n.length,a=[],s=new Set;if(f)for(const y of f){if(!l[y.idxA]||!l[y.idxB])continue;const p=y.idxA<y.idxB?y.idxA:y.idxB,b=y.idxA<y.idxB?y.idxB:y.idxA;s.add(p*u+b),a.push(y)}const d=new Float64Array([1,0,0,0,1,0,0,0,1]),w=new Float64Array(3),m=new Float64Array(9),g=new Float64Array(9);for(let y=0;y<e.length;y++){const p=e[y];if(!l[p.idxA]||!l[p.idxB]||p.idxA===p.idxB)continue;const b=p.idxA<p.idxB?p.idxA:p.idxB,x=p.idxA<p.idxB?p.idxB:p.idxA,h=b*u+x;if(s.has(h))continue;const A=Math.min(p.inlierCount,p.inliers.length>>>1);if(A<12)continue;const S=p.idxA,P=p.idxB,_=r.subarray(S*9,S*9+9),F=r.subarray(P*9,P*9+9),C=o[P*3]-o[S*3],E=o[P*3+1]-o[S*3+1],B=o[P*3+2]-o[S*3+2],k=-(F[0]*C+F[1]*E+F[2]*B),I=-(F[3]*C+F[4]*E+F[5]*B),T=-(F[6]*C+F[7]*E+F[8]*B),D=Math.hypot(k,I,T);if(!(D>1e-9))continue;const v=k/D,O=I/D,G=T/D;for(let $=0;$<3;$++)for(let X=0;X<3;X++)m[$*3+X]=F[$*3]*_[X*3]+F[$*3+1]*_[X*3+1]+F[$*3+2]*_[X*3+2];g[0]=-G*m[3]+O*m[6],g[1]=-G*m[4]+O*m[7],g[2]=-G*m[5]+O*m[8],g[3]=G*m[0]-v*m[6],g[4]=G*m[1]-v*m[7],g[5]=G*m[2]-v*m[8],g[6]=-O*m[0]+v*m[3],g[7]=-O*m[1]+v*m[4],g[8]=-O*m[2]+v*m[5];const R=n[S],j=n[P],U=t[S],q=t[P],L=1/U,N=1/q,V=c/Math.min(U,q),M=V*V,z=Math.min(64,A),H=Math.max(12,Math.ceil(i*z));let W=0,Y=0;for(let $=0;$<z;$++){const X=z===A?$:Math.floor($*A/z),J=p.inliers[X*2],K=p.inliers[X*2+1],rn=(R.xy[J*2]-R.cx)*L,on=(R.xy[J*2+1]-R.cy)*L,tn=(j.xy[K*2]-j.cx)*N,sn=(j.xy[K*2+1]-j.cy)*N,wn=g[0]*rn+g[1]*on+g[2],Sn=g[3]*rn+g[4]*on+g[5],gn=g[6]*rn+g[7]*on+g[8],en=g[0]*tn+g[3]*sn+g[6],Z=g[1]*tn+g[4]*sn+g[7],Q=tn*wn+sn*Sn+gn,un=wn*wn+Sn*Sn+en*en+Z*Z;if(!(un>1e-18)||Q*Q/un>M)continue;W+=1;const An=Math.hypot(rn,on,1),Un=rn/An,zn=on/An,ue=1/An,xe=Math.hypot(tn,sn,1),Qn=tn/xe,ze=sn/xe,Re=1/xe,Me=m[0]*Qn+m[3]*ze+m[6]*Re,Fn=m[1]*Qn+m[4]*ze+m[7]*Re,re=m[2]*Qn+m[5]*ze+m[8]*Re,Yn=-(m[0]*v+m[3]*O+m[6]*G),de=-(m[1]*v+m[4]*O+m[7]*G),Hn=-(m[2]*v+m[5]*O+m[8]*G),Mn=Un*Me+zn*Fn+ue*re,Ne=1-Mn*Mn;if(Ne>1e-10){const Pe=Yn*Un+de*zn+Hn*ue,Je=Yn*Me+de*Fn+Hn*re,Ot=(Pe-Mn*Je)/Ne,We=(Mn*Pe-Je)/Ne;Ot*ue>1e-4&&We*Re>1e-4&&(Y+=1)}}W>=H&&Y>=Math.max(8,Math.ceil(.5*W))&&(s.add(h),a.push({idxA:S,idxB:P,R_ab:d,t_ab:w,inliers:p.inliers.subarray(0,A*2),weight:A,cheiralityScore:Y/Math.max(1,W)}))}return a}function uu(n,e,t=.65){const r=new Uint8Array(n.numCameras);for(let o=0;o<n.numImages;o++)n.registered[o]&&(r[n.imageCamera[o]]=1);for(let o=0;o<n.numCameras;o++){if(!r[o])continue;const l=n.cameraModel[o],c=n.cameraWidth[o],f=n.cameraHeight[o];if(zr(n.cameraParams,o,l,c,f,.25,5,t))return!0;const i=e[o];if(i>0){const[u]=Ar(n.cameraParams,o,l),a=u/i;if(a>2.5||a<.4){const s=o*ce;let d=0;if(l===Zn.SIMPLE_RADIAL)d=Math.abs(n.cameraParams[s+3]);else if(l===Zn.RADIAL)d=Math.max(Math.abs(n.cameraParams[s+3]),Math.abs(n.cameraParams[s+4]));else if(l===Zn.OPENCV)for(let w=4;w<8;w++){const m=Math.abs(n.cameraParams[s+w]);m>d&&(d=m)}else if(l===Zn.FULL_OPENCV)for(let w=4;w<12;w++){const m=Math.abs(n.cameraParams[s+w]);m>d&&(d=m)}if(d>.35)return!0}}}return!1}function lu(n,e){const t=[],r=new Float64Array(9),o=new Float64Array(9);let l=0,c=0,f=0;for(let u=0;u<e.length;u++){const a=e[u];if(!n.registered[a.idxA]||!n.registered[a.idxB])continue;const s=n.rotation.subarray(a.idxA*9,a.idxA*9+9),d=n.rotation.subarray(a.idxB*9,a.idxB*9+9);r[0]=s[0],r[1]=s[3],r[2]=s[6],r[3]=s[1],r[4]=s[4],r[5]=s[7],r[6]=s[2],r[7]=s[5],r[8]=s[8],qt(d,r,o);const w=Vr(o,a.R_ab)*180/Math.PI;if(Number.isFinite(w)&&(t.push(w),w<=15&&(l+=1)),(a.parallaxDeg??0)>=2){const m=a.idxA*3,g=a.idxB*3,y=-(s[0]*n.translation[m]+s[3]*n.translation[m+1]+s[6]*n.translation[m+2]),p=-(s[1]*n.translation[m]+s[4]*n.translation[m+1]+s[7]*n.translation[m+2]),b=-(s[2]*n.translation[m]+s[5]*n.translation[m+1]+s[8]*n.translation[m+2]),x=-(d[0]*n.translation[g]+d[3]*n.translation[g+1]+d[6]*n.translation[g+2]),h=-(d[1]*n.translation[g]+d[4]*n.translation[g+1]+d[7]*n.translation[g+2]),A=-(d[2]*n.translation[g]+d[5]*n.translation[g+1]+d[8]*n.translation[g+2]),S=x-y,P=h-p,_=A-b,F=Math.hypot(S,P,_);if(F>1e-9&&Number.isFinite(F)){const C=a.t_ab,E=-(d[0]*C[0]+d[3]*C[1]+d[6]*C[2]),B=-(d[1]*C[0]+d[4]*C[1]+d[7]*C[2]),k=-(d[2]*C[0]+d[5]*C[1]+d[8]*C[2]);c+=1,(S*E+P*B+_*k)/F>0&&(f+=1)}}}const i=c>0?f/c:1;return t.length===0?{checkedEdges:0,medianEdgeRotErrDeg:0,edgeAgreementFrac:1,wideBaselineChecked:c,baselineAgreementFrac:i}:(t.sort((u,a)=>u-a),{checkedEdges:t.length,medianEdgeRotErrDeg:t[t.length>>1],edgeAgreementFrac:l/t.length,wideBaselineChecked:c,baselineAgreementFrac:i})}function Vo(n,e,t,r,o){const l=n.imageOffset,c=new Uint32Array(n.pointCount);for(let p=0;p<n.numKeypoints;p++){const b=n.pointOf[p];b>=0&&n.alive[b]&&n.registered[n.imageOf[p]]&&(c[b]+=1)}const f=wi(n),i=[];if(f)for(let p=0;p<n.numImages;p++)n.registered[p]&&i.push(p);const u=i.length>1024?Math.ceil(i.length/512):1,a=o?Array.from({length:e.length},()=>[]):null;if(o&&a)for(let p=0;p<o.length;p++){const b=o[p];b.idxA>=0&&b.idxA<e.length&&a[b.idxA].push(b),b.idxB>=0&&b.idxB<e.length&&a[b.idxB].push(b)}const s=Array.from({length:e.length},()=>[]);for(const p of t){const b=n.registered[p.idxA]!==0,x=n.registered[p.idxB]!==0;if(b===x)continue;const h=b?p.idxB:p.idxA,A=b?p.idxA:p.idxB,S=p.inliers,P=Math.min(p.inlierCount,S.length>>>1);for(let _=0;_<P;_++){const F=b?S[_*2]:S[_*2+1],C=b?S[_*2+1]:S[_*2],E=n.pointOf[l[A]+F];E>=0&&n.alive[E]&&s[h].push([C,E])}}const d=new Float64Array(9),w=new Float64Array(9),m=new Float64Array(9),g=new Float64Array(3);let y=0;for(let p=0;p<e.length;p++){if(n.registered[p])continue;const b=s[p];if(b.length<12)continue;const x=new Map;for(const[N,V]of b){const M=x.get(N);(M===void 0||c[V]>c[M])&&x.set(N,V)}if(x.size<12)continue;let h=0;for(const N of x.values())c[N]>=3&&(h+=1);const A=h>=24,S=[],P=[],_=[];for(const[N,V]of x)A&&c[V]<3||(S.push(n.xyz[V*3],n.xyz[V*3+1],n.xyz[V*3+2]),P.push(n.xy[(l[p]+N)*2],n.xy[(l[p]+N)*2+1]),_.push(N));const F=_.length;if(F<12)continue;const C=Float64Array.from(S),E=Float64Array.from(P),B=n.imageCamera[p],k=ic(C,E,F,n.cameraParams,B,n.cameraModel[B],r*2.5,150,p+1);if(!k||k.inlierCount<12)continue;const I=[],T=[];for(let N=0;N<F;N++)k.inliers[N]&&(I.push(S[N*3],S[N*3+1],S[N*3+2]),T.push(P[N*2],P[N*2+1]));const D=T.length>>>1;if(D<12)continue;const v=Float64Array.from(I),O=Float64Array.from(T);m.set(n.rotation.subarray(p*9,p*9+9)),g.set(n.translation.subarray(p*3,p*3+3)),n.rotation.set(k.R,p*9),n.translation.set(k.t,p*3);const G=ac(n,p,v,O,D,!1,!1,40);if(!G.ok||!(G.meanErrPx<=r*1.5)){n.rotation.set(m,p*9),n.translation.set(g,p*3);continue}let R=!0;if(a){const N=a[p],V=[];let M=1/0;const z=n.rotation.subarray(p*9,p*9+9);for(let H=0;H<N.length;H++){const W=N[H],Y=W.idxA===p?W.idxB:W.idxA;if(!n.registered[Y])continue;const $=W.idxA===p?z:n.rotation.subarray(W.idxA*9,W.idxA*9+9),X=W.idxB===p?z:n.rotation.subarray(W.idxB*9,W.idxB*9+9);d[0]=$[0],d[1]=$[3],d[2]=$[6],d[3]=$[1],d[4]=$[4],d[5]=$[7],d[6]=$[2],d[7]=$[5],d[8]=$[8],qt(X,d,w);const J=Vr(w,W.R_ab)*180/Math.PI;Number.isFinite(J)&&(V.push(J),J<M&&(M=J))}V.length>=1&&(V.sort((W,Y)=>W-Y),V[V.length>>1]>12&&M>8&&(R=!1))}if(R&&f&&f.medNN>1e-9&&f.p90Radius>1e-9){const N=p*9,V=p*3,M=-(n.rotation[N]*n.translation[V]+n.rotation[N+3]*n.translation[V+1]+n.rotation[N+6]*n.translation[V+2]),z=-(n.rotation[N+1]*n.translation[V]+n.rotation[N+4]*n.translation[V+1]+n.rotation[N+7]*n.translation[V+2]),H=-(n.rotation[N+2]*n.translation[V]+n.rotation[N+5]*n.translation[V+1]+n.rotation[N+8]*n.translation[V+2]);if(!Number.isFinite(M)||!Number.isFinite(z)||!Number.isFinite(H))R=!1;else{const W=Math.hypot(M-f.medCenter[0],z-f.medCenter[1],H-f.medCenter[2]);let Y=1/0;for(let X=0;X<i.length;X+=u){const J=i[X],K=M-f.centers[J*3],rn=z-f.centers[J*3+1],on=H-f.centers[J*3+2],tn=K*K+rn*rn+on*on;tn<Y&&(Y=tn)}(Math.sqrt(Y)>Math.max(8*f.medNN,1.8*f.p90Radius)||W>4*f.p90Radius)&&(R=!1)}}if(!R){n.rotation.set(m,p*9),n.translation.set(g,p*3);continue}const j=new Float64Array(2),U=p*9,q=p*3,L=[];for(const[N,V]of x){const M=n.xyz[V*3],z=n.xyz[V*3+1],H=n.xyz[V*3+2],W=n.rotation[U]*M+n.rotation[U+1]*z+n.rotation[U+2]*H+n.translation[q],Y=n.rotation[U+3]*M+n.rotation[U+4]*z+n.rotation[U+5]*H+n.translation[q+1],$=n.rotation[U+6]*M+n.rotation[U+7]*z+n.rotation[U+8]*H+n.translation[q+2];if(!Xt(n.cameraParams,B,n.cameraModel[B],W,Y,$,j,0))continue;const X=n.xy[(l[p]+N)*2],J=n.xy[(l[p]+N)*2+1],K=Math.hypot(j[0]-X,j[1]-J);Number.isFinite(K)&&K<=r*1.5&&L.push([N,V])}if(L.length<12){n.rotation.set(m,p*9),n.translation.set(g,p*3);continue}n.registered[p]=1,n.component[p]=0,y+=1;for(const[N,V]of L)n.pointOf[l[p]+N]=V}return y}async function fo(n,e,t,r,o,l,c){const f=new Int32Array(e.numImages).fill(-1),i=[];for(let j=0;j<e.numImages;j++)e.registered[j]&&(f[j]=i.length,i.push(j));const u=i.length;if(u<2)return{updated:0,added:0};const a=new Float64Array(e.numImages),s=new Float64Array(e.numImages*3),d=new Float64Array(e.numImages),w=new Float64Array(e.numImages),m=new Float64Array(e.numImages),g=new Float64Array(e.numImages);for(let j=0;j<e.numImages;j++){const U=e.imageCamera[j],[q,L,N,V]=Ar(e.cameraParams,U,e.cameraModel[U]);a[j]=q,d[j]=q,w[j]=L,m[j]=N,g[j]=V;const M=j*9,z=j*3;s[j*3]=-(e.rotation[M]*e.translation[z]+e.rotation[M+3]*e.translation[z+1]+e.rotation[M+6]*e.translation[z+2]),s[j*3+1]=-(e.rotation[M+1]*e.translation[z]+e.rotation[M+4]*e.translation[z+1]+e.rotation[M+7]*e.translation[z+2]),s[j*3+2]=-(e.rotation[M+2]*e.translation[z]+e.rotation[M+5]*e.translation[z+1]+e.rotation[M+8]*e.translation[z+2])}const y=Bi(t,r,a,e.rotation,s,e.registered,o*2,void 0,.35);if(y.length===0)return{updated:0,added:0};const p=new Float64Array(2),b=(j,U,q)=>{const L=e.imageCamera[j],N=(U-m[j])/d[j],V=(q-g[j])/w[j];return oa(e.cameraParams,L,e.cameraModel[L],N,V,p,0)?[p[0],p[1]]:null},x=bi(t,y,a,e.registered,8e4,b);if(x.numTracks===0)return{updated:0,added:0};const h=new Uint32Array(x.numObs);for(let j=0;j<x.numObs;j++)h[j]=f[x.obsImg[j]];const A={...x,obsImg:h},S=new Float64Array(u*9),P=new Float64Array(u*3),_=new Float32Array(u*4);for(let j=0;j<u;j++){const U=i[j],q=U*9,L=U*3;S.set(e.rotation.subarray(q,q+9),j*9),P[j*3]=-(e.rotation[q]*e.translation[L]+e.rotation[q+3]*e.translation[L+1]+e.rotation[q+6]*e.translation[L+2]),P[j*3+1]=-(e.rotation[q+1]*e.translation[L]+e.rotation[q+4]*e.translation[L+1]+e.rotation[q+7]*e.translation[L+2]),P[j*3+2]=-(e.rotation[q+2]*e.translation[L]+e.rotation[q+5]*e.translation[L+1]+e.rotation[q+8]*e.translation[L+2]),_[j*4]=d[U],_[j*4+1]=w[U],_[j*4+2]=m[U],_[j*4+3]=g[U]}const F=await pi(n,u,S,P,_,A,o,l);if(!F)return{updated:0,added:0};const C=new Float64Array(2),E=[],B=[],k=[],I=new Map,T=new Map;for(let j=0;j<e.numKeypoints;j++){const U=e.pointOf[j];if(U<0||!e.alive[U])continue;const q=e.imageOf[j];let L=I.get(U);L?(L.add(q),T.get(U).push(j)):(L=new Set([q]),I.set(U,L),T.set(U,[j]))}const D=j=>{const U=T.get(j);if(!U){e.alive[j]=0;return}const q=[];for(let L=0;L<U.length;L++){const N=U[L];e.pointOf[N]===j&&q.push(N)}if(q.length<2){e.alive[j]=0;for(let L=0;L<q.length;L++)e.pointOf[q[L]]=-1;T.delete(j),I.delete(j)}else T.set(j,q)},v=new Int32Array(e.numImages);let O=0,G=0,R=0;for(let j=0;j<x.numTracks;j++){if(!(F[j*4+3]>=0))continue;const U=F[j*4],q=F[j*4+1],L=F[j*4+2];if(!Number.isFinite(U)||!Number.isFinite(q)||!Number.isFinite(L))continue;const N=x.trackPtr[j],V=x.trackPtr[j+1],M=[],z=new Set;let H=0,W=0,Y=0,$=0,X=0;for(let J=N;J<V;J++){const K=x.obsImg[J],rn=x.obsKp[J],on=e.imageOffset[K]+rn,tn=K*9,sn=K*3,wn=e.rotation[tn]*U+e.rotation[tn+1]*q+e.rotation[tn+2]*L+e.translation[sn],Sn=e.rotation[tn+3]*U+e.rotation[tn+4]*q+e.rotation[tn+5]*L+e.translation[sn+1],gn=e.rotation[tn+6]*U+e.rotation[tn+7]*q+e.rotation[tn+8]*L+e.translation[sn+2],en=e.imageCamera[K];if(!Xt(e.cameraParams,en,e.cameraModel[en],wn,Sn,gn,C,0))continue;const Z=Math.hypot(C[0]-e.xy[on*2],C[1]-e.xy[on*2+1]);if(!Number.isFinite(Z)||Z>o)continue;Z>X&&(X=Z),M.push(J);const Q=e.pointOf[on];Q>=0&&e.alive[Q]&&z.add(Q);const un=t[K].rgb;un&&rn*3+2<un.length&&(H+=un[rn*3],W+=un[rn*3+1],Y+=un[rn*3+2],$+=1)}if(!(M.length<2))if(z.size>0){let J=-1,K=-1;for(const gn of z){const en=T.get(gn)?.length??0;en>K&&(K=en,J=gn)}const rn=e.xyz[J*3],on=e.xyz[J*3+1],tn=e.xyz[J*3+2];let sn=I.get(J);sn||(sn=new Set,I.set(J,sn));let wn=T.get(J);wn||(wn=[],T.set(J,wn));let Sn=0;for(const gn of z){if(gn===J||!e.alive[gn])continue;const en=T.get(gn);if(!en)continue;const Z=I.get(gn),Q=en.slice(),un=[];for(let An=0;An<Q.length;An++){const Un=Q[An];if(e.pointOf[Un]!==gn)continue;const zn=e.imageOf[Un];if(sn.has(zn)){un.push(Un);continue}const ue=zn*9,xe=zn*3,Qn=e.rotation[ue]*rn+e.rotation[ue+1]*on+e.rotation[ue+2]*tn+e.translation[xe],ze=e.rotation[ue+3]*rn+e.rotation[ue+4]*on+e.rotation[ue+5]*tn+e.translation[xe+1],Re=e.rotation[ue+6]*rn+e.rotation[ue+7]*on+e.rotation[ue+8]*tn+e.translation[xe+2],Me=e.imageCamera[zn];if(!Xt(e.cameraParams,Me,e.cameraModel[Me],Qn,ze,Re,C,0)){un.push(Un);continue}const Fn=Math.hypot(C[0]-e.xy[Un*2],C[1]-e.xy[Un*2+1]);if(!Number.isFinite(Fn)||Fn>o){un.push(Un);continue}e.pointOf[Un]=J,sn.add(zn),wn.push(Un),Z?.delete(zn),Sn+=1}T.set(gn,un),D(gn)}for(let gn=0;gn<M.length;gn++){const en=M[gn],Z=x.obsImg[en],Q=e.imageOffset[Z]+x.obsKp[en];if(e.pointOf[Q]>=0||sn.has(Z))continue;const un=Z*9,An=Z*3,Un=e.rotation[un]*rn+e.rotation[un+1]*on+e.rotation[un+2]*tn+e.translation[An],zn=e.rotation[un+3]*rn+e.rotation[un+4]*on+e.rotation[un+5]*tn+e.translation[An+1],ue=e.rotation[un+6]*rn+e.rotation[un+7]*on+e.rotation[un+8]*tn+e.translation[An+2],xe=e.imageCamera[Z];if(!Xt(e.cameraParams,xe,e.cameraModel[xe],Un,zn,ue,C,0))continue;const Qn=Math.hypot(C[0]-e.xy[Q*2],C[1]-e.xy[Q*2+1]);!Number.isFinite(Qn)||Qn>o||(e.pointOf[Q]=J,sn.add(Z),wn.push(Q),Sn+=1)}Sn>0&&(G+=1)}else{if(c)if(M.length>=3){if(X>c.maxMultiViewReprojPx)continue}else{const tn=x.obsImg[M[0]],sn=x.obsImg[M[1]],wn=U-s[tn*3],Sn=q-s[tn*3+1],gn=L-s[tn*3+2],en=U-s[sn*3],Z=q-s[sn*3+1],Q=L-s[sn*3+2],un=Math.hypot(wn,Sn,gn)*Math.hypot(en,Z,Q),An=Math.cos(c.minTwoViewDeg*Math.PI/180);if(!(un>1e-12)||(wn*en+Sn*Z+gn*Q)/un>An)continue}O+=1;const J=e.pointCount+R,K=new Set,rn=[];let on=0;for(let tn=0;tn<M.length;tn++){const sn=M[tn],wn=x.obsImg[sn],Sn=e.imageOffset[wn]+x.obsKp[sn];e.pointOf[Sn]>=0||v[wn]===O||(v[wn]=O,e.pointOf[Sn]=J,K.add(wn),rn.push(Sn),on+=1)}if(on<2){for(let tn=0;tn<M.length;tn++){const sn=M[tn],wn=e.imageOffset[x.obsImg[sn]]+x.obsKp[sn];e.pointOf[wn]===J&&(e.pointOf[wn]=-1)}continue}I.set(J,K),T.set(J,rn),E.push(U,q,L),$>0?(B.push(Math.round(H/$),Math.round(W/$),Math.round(Y/$)),k.push(1)):(B.push(180,180,180),k.push(0)),R+=1}}if(R>0){const j=e.pointCount,U=j+R,q=new Float64Array(U*3);q.set(e.xyz,0),q.set(E,j*3);const L=new Uint8Array(U*3);L.set(e.rgb,0),L.set(B,j*3);const N=new Uint8Array(U);N.set(e.hasColor,0),N.set(k,j);const V=new Uint8Array(U);V.set(e.alive,0),V.fill(1,j),e.xyz=q,e.rgb=L,e.hasColor=N,e.alive=V,e.pointCount=U}return{updated:G,added:R}}const fu=145,du=12e5,pu=12;async function po(n,e,t,r){let o=0;for(let c=0;c<e.numImages;c++)e.registered[c]&&(o+=1);if(o<=fu){const f=uc(e,r.includeImages)>du&&r.maxObsPerPoint===void 0?{...r,maxObsPerPoint:pu}:r;return Fa(e,t,f)}return await rc(n,e,t,r)??Fa(e,t,r)}async function mu(n,e,t,r){return vi(n,e,t,r,!0)}async function vi(n,e,t,r,o){const l=eu(e),c={},f={rotAvgIters:r?.rotAvgIters??Hr.rotAvgIters,epipolarIters:r?.epipolarIters??Hr.epipolarIters,minTriangAngleDeg:r?.minTriangAngleDeg??Hr.minTriangAngleDeg,maxReprojPx:r?.maxReprojPx??Hr.maxReprojPx*l,focalSearch:r?.focalSearch??Hr.focalSearch,lensModel:r?.lensModel??"radial",cameraGrouping:r?.cameraGrouping??"auto"},i=ru(f.lensModel),u=r?.onLog??(()=>{}),a=r?.onProgress??(()=>{});if(!n)return wr("WebGPU device unavailable",{stageMs:c});if(e.length<3||t.length<2)return wr("Too few images or verified pairs for Global SfM",{stageMs:c});const s=()=>typeof performance<"u"?performance.now():Date.now();a(0,6,"FastMap G0: Relative pose graph & MST init");const d=s(),w=s(),m=f.focalSearch?Lc(e,t):1;c.g0Focal=s()-w;const g=new Float64Array(e.length);for(let fn=0;fn<e.length;fn++)g[fn]=no(e[fn].focalPriorPx*m,e[fn].width,e[fn].height);const y=s(),{edges:p,componentImages:b,timing:x}=Kc(e,t,g);c.g0Graph=s()-y,x&&(c.g0Pass1=x.pass1Ms,c.g0Pass2=x.pass2Ms,c.g0RepairCount=x.repairCount,c.g0Prune=x.pruneMs);const h=b.length;if(h<3||p.length<2)return c.g0=s()-d,wr(`Insufficient connected component (${h} images)`,{largestComponent:h,focalScale:m,stageMs:c});const A=s(),S=Qc(e.length,p);c.g0Mst=s()-A,c.g0=s()-d,u(`[FastMap] G0 done in ${c.g0.toFixed(1)} ms — focalScale=${m.toFixed(3)}, comp=${h}/${e.length}, edges=${p.length}`);const P=S.componentImages.length,_=new Int32Array(e.length).fill(-1),F=new Int32Array(P);let C=1;_[S.anchorIdx]=0,F[0]=S.anchorIdx;for(const fn of S.componentImages)fn!==S.anchorIdx&&(_[fn]=C,F[C]=fn,C+=1);const E=new Float64Array(P*9),B=new Float64Array(P*3),k=new Float32Array(P*4);for(let fn=0;fn<P;fn++){const qn=F[fn];E.set(S.rotations.subarray(qn*9,qn*9+9),fn*9),B.set(S.centers.subarray(qn*3,qn*3+3),fn*3),k[fn*4]=g[qn],k[fn*4+1]=g[qn],k[fn*4+2]=e[qn].cx,k[fn*4+3]=e[qn].cy}const I=[];for(const fn of p){const qn=_[fn.idxA],Oe=_[fn.idxB];qn<0||Oe<0||I.push({...fn,idxA:qn,idxB:Oe})}a(1,6,"FastMap G1: GPU global rotation averaging");const T=s(),D=await pc(n,P,E,I,0,f.rotAvgIters);if(c.g1=s()-T,!D)return wr("GPU rotation averaging failed",{largestComponent:h,focalScale:m,stageMs:c});a(2,6,"FastMap G2: GPU epipolar alignment");const v=s(),O=96;let G=0,R=0;for(const fn of I){G+=Math.min(O,fn.inliers.length>>>1);const qn=fn.parallaxDeg!==void 0?Math.max(.25,Math.min(1,fn.parallaxDeg/1.5)):1;R+=fn.weight*qn}R=I.length>0?R/I.length:1;const j=R>1e-12?1/R:1,U=new Uint32Array(Math.max(4,G*4)),q=new Float32Array(Math.max(4,G*4)),L=new Float32Array(U.buffer);let N=0;for(const fn of I){const qn=fn.inliers.length>>>1,Oe=Math.min(O,qn);if(Oe===0)continue;const Ct=fn.parallaxDeg!==void 0?Math.max(.25,Math.min(1,fn.parallaxDeg/1.5)):1,se=fn.weight*Ct*j/Oe,pe=F[fn.idxA],at=F[fn.idxB],ut=e[pe],wt=e[at],Rt=1/g[pe],tt=1/g[at];for(let xt=0;xt<Oe;xt++){const Pt=Math.floor(xt*qn/Oe),Zt=fn.inliers[Pt*2],dr=fn.inliers[Pt*2+1];U[N*4]=fn.idxA,U[N*4+1]=fn.idxB,L[N*4+2]=se,U[N*4+3]=0,q[N*4]=(ut.xy[Zt*2]-ut.cx)*Rt,q[N*4+1]=(ut.xy[Zt*2+1]-ut.cy)*Rt,q[N*4+2]=(wt.xy[dr*2]-wt.cx)*tt,q[N*4+3]=(wt.xy[dr*2+1]-wt.cy)*tt,N+=1}}const V=await mc(n,P,D.rotations,B,I,U,q,0,f.epipolarIters);if(c.g2=s()-v,!V)return wr("GPU epipolar alignment failed",{largestComponent:h,focalScale:m,stageMs:c});a(3,6,"FastMap G3: GPU multi-view triangulation");const M=s(),z=new Float64Array(S.rotations),H=new Float64Array(S.centers);for(let fn=0;fn<P;fn++){const qn=F[fn];z.set(V.rotations.subarray(fn*9,fn*9+9),qn*9),H.set(V.centers.subarray(fn*3,fn*3+3),qn*3)}const W=Bi(e,t,g,z,H,S.registered,f.maxReprojPx*3,p),Y=bi(e,W,g,S.registered);if(Y.numTracks===0)return c.g3=s()-M,wr("No valid feature tracks formed",{largestComponent:h,focalScale:m,stageMs:c});const $=new Uint32Array(Y.numObs);for(let fn=0;fn<Y.numObs;fn++)$[fn]=_[Y.obsImg[fn]];const X={...Y,obsImg:$},J=await pi(n,P,V.rotations,V.centers,k,X,f.maxReprojPx*2,f.minTriangAngleDeg);if(c.g3=s()-M,!J)return wr("GPU triangulation failed",{largestComponent:h,focalScale:m,stageMs:c});const{state:K,camMeta:rn}=su(e,g,z,H,S.registered,Y,J,f.maxReprojPx,f.minTriangAngleDeg,i,f.cameraGrouping),on=zo(K,S.anchorIdx,f.maxReprojPx,12,f.maxReprojPx*1.5,{edges:p,maxCamEdgeRotDeg:25,checkSpatialOutliers:!1});on>0&&u(`[FastMap] Demoted ${on} weak initial cameras for PnP re-localization`);const tn=s();await oc().catch(()=>!1);let sn=0;(P<e.length||on>0)&&(sn+=Vo(K,e,t,f.maxReprojPx,p)),c.rescue=s()-tn,sn>0&&u(`[FastMap] PnP rescued ${sn} additional images`),a(4,6,"FastMap G4: Bundle Adjustment polish");const wn=s();let gn=S.anchorIdx;const en=e.length<=40?3:6,Z=Math.max(f.minTriangAngleDeg,1.5),Q=Math.min(f.minTriangAngleDeg,1),un=Math.min(f.maxReprojPx,3*l),An=Lo(K,gn),Un=s(),zn=await po(n,K,An,{refineFocalLength:!0,refinePrincipalPoint:!1,refineExtraParams:!1,maxIterations:20,functionTolerance:5e-5,gradientTolerance:1e-4});if(c.g4Ba1=s()-Un,c.g4Ba1Iters=zn?.iterations??0,!zn)return c.g4=s()-wn,wr("Bundle Adjustment polish failed",{largestComponent:h,focalScale:m,stageMs:c});$r(K,f.maxReprojPx),za(K,Z,Q);const ue=s();let xe=0;const Qn=await fo(n,K,e,t,f.maxReprojPx,f.minTriangAngleDeg);xe+=Qn.added;const ze=lo(K,gn,en);gn=ze.anchorIdx,ze.demoted>0&&u(`[FastMap] Demoted ${ze.demoted} disconnected post-BA1 camera(s) for PnP re-localization`);const Re=zo(K,gn,f.maxReprojPx,12,f.maxReprojPx*.75,{edges:p,maxCamEdgeRotDeg:5,checkSpatialOutliers:!0});Re>0&&u(`[FastMap] Demoted ${Re} post-BA1 outlier cameras for PnP re-localization`);for(let fn=0;fn<3;fn++){const qn=Vo(K,e,t,f.maxReprojPx,p);if(qn>0){sn+=qn,u(`[FastMap] Post-BA pass ${fn+1} PnP rescued ${qn} images`);const Oe=await fo(n,K,e,t,f.maxReprojPx,f.minTriangAngleDeg);xe+=Oe.added}else break}c.g4Retri=s()-ue;let Me=i!==Zn.SIMPLE_PINHOLE;const Fn=Lo(K,gn);let re=null,Yn=null,de=null,Hn=null;const Mn=new Float64Array(K.numCameras);if(Me){re=new Float64Array(K.rotation),Yn=new Float64Array(K.translation),de=new Float64Array(K.cameraParams),Hn=new Float64Array(K.xyz);for(let fn=0;fn<K.numCameras;fn++)Mn[fn]=Ar(K.cameraParams,fn,K.cameraModel[fn])[0]}const Ne=s(),Pe=await po(n,K,Fn,{refineFocalLength:!0,refinePrincipalPoint:!1,refineExtraParams:Me,maxIterations:30,functionTolerance:5e-6,gradientTolerance:1e-5});c.g4Ba2=s()-Ne,c.g4Ba2Iters=Pe?.iterations??0,Me&&(!Pe||uu(K,Mn,.65))&&(re&&Yn&&de&&Hn&&(K.rotation.set(re),K.translation.set(Yn),K.cameraParams.set(de),K.xyz.set(Hn),K.raysDirty=!0),Me=!1,u("[FastMap] BA2 distortion/focal runaway detected — retrying without radial distortion refinement","warn"),await po(n,K,Fn,{refineFocalLength:!0,refinePrincipalPoint:!1,refineExtraParams:!1,maxIterations:25,functionTolerance:1e-5,gradientTolerance:1e-4}));let Je=$r(K,un);const Ot=za(K,Z,Q),We=s(),bn=await fo(n,K,e,t,un,.75,{minTwoViewDeg:Z,maxMultiViewReprojPx:un*.65});xe+=bn.added,c.g4PostRetri=s()-We;const It=bn.added>Math.max(100,Math.floor(K.pointCount*.08)),et=lo(K,gn,en);gn=et.anchorIdx,et.demoted>0&&u(`[FastMap] Demoted ${et.demoted} disconnected post-BA2 camera(s)`);const bt=zo(K,gn,un,8,un,{edges:p,maxCamEdgeRotDeg:5,checkSpatialOutliers:!0});bt>0&&u(`[FastMap] Dropped ${bt} under-constrained/outlier cameras after final BA`);const st=qo(K,gn,en);if(gn=st.anchorIdx,st.demoted>0&&u(`[FastMap] Detached ${st.demoted} camera(s) lacking 3+-view scale lock to primary component`),et.demoted>0||bt>0||st.demoted>0){const fn=Vo(K,e,t,f.maxReprojPx,p);if(fn>0){sn+=fn,u(`[FastMap] Post-BA2 rescue re-localized ${fn} camera(s)`);const qn=await fo(n,K,e,t,un,f.minTriangAngleDeg);xe+=qn.added}}let dt=0;for(let fn=0;fn<K.numImages;fn++)K.registered[fn]&&(dt+=1);if((et.demoted>0||bt>0||st.demoted>0||It||Ot>Math.max(50,Math.floor(K.pointCount*.05)))&&dt>=3){const fn=s(),qn=Lo(K,gn),Oe=et.demoted>0||bt>0||st.demoted>0?15:8;await po(n,K,qn,{refineFocalLength:!0,refinePrincipalPoint:!1,refineExtraParams:Me,maxIterations:Oe,functionTolerance:1e-5,gradientTolerance:1e-4}),c.g4Ba3=s()-fn,Je=$r(K,un);const Ct=lo(K,gn,en);gn=Ct.anchorIdx;const se=qo(K,gn,en);gn=se.anchorIdx,(Ct.demoted>0||se.demoted>0)&&(Je=$r(K,un))}else bn.added>0||Ot>0||et.demoted>0||bt>0||st.demoted>0?(c.g4Ba3=0,Je=$r(K,un)):c.g4Ba3=0;c.g4=s()-wn,a(5,6,"FastMap: Quality gate & packing");const ct=lo(K,gn,en),Tt=qo(K,ct.anchorIdx,en),Ae=lu(K,p),Ke=cu(K,e),Gt=au(K,rn),pt=[];let Ue=0;if(o){const fn=new Int32Array(e.length).fill(-1),qn=[];for(let Oe=0;Oe<e.length;Oe++)K.registered[Oe]||(fn[Oe]=qn.length,qn.push(Oe));if(qn.length>=6){const Oe=[];for(const se of t){const pe=fn[se.idxA],at=fn[se.idxB];pe>=0&&at>=0&&pe!==at&&Oe.push({idxA:pe,idxB:at,pair:se})}const Ct=Hc(qn.length,Oe).filter(se=>se.length>=6);for(let se=0;se<Math.min(4,Ct.length);se++){const pe=Ct[se],at=new Int32Array(qn.length).fill(-1),ut=[];for(let tt=0;tt<pe.length;tt++){const xt=qn[pe[tt]];at[pe[tt]]=tt,ut.push(e[xt])}const wt=[];for(const tt of Oe){const xt=at[tt.idxA],Pt=at[tt.idxB];xt>=0&&Pt>=0&&xt!==Pt&&wt.push({...tt.pair,idxA:xt,idxB:Pt})}if(wt.length<3)continue;const Rt=await vi(n,ut,wt,{...f,onLog:void 0,onProgress:void 0},!1);Rt.accepted&&Rt.result.cameras.length>=6&&(Ue+=Rt.result.cameras.length,pt.push({name:`Component ${pt.length+2}`,cameras:Rt.result.cameras,points:Rt.result.points,componentImageUuids:ut.map(tt=>tt.uuid),summary:Rt.result.summary}))}}}const De={registered:Ke.registeredCount,largestComponent:h,points3D:Ke.points.vcount.length,medianReprojPx:Je.medianPx,meanReprojPx:Je.meanPx,focalScale:m,stageMs:c},mt=new Uint8Array(K.numCameras);for(let fn=0;fn<K.numImages;fn++)K.registered[fn]&&(mt[K.imageCamera[fn]]=1);let Be=!1;for(let fn=0;fn<K.numCameras;fn++)if(mt[fn]&&zr(K.cameraParams,fn,K.cameraModel[fn],K.cameraWidth[fn],K.cameraHeight[fn],.25,5,.75)){Be=!0;break}const ht=tu({registered:De.registered,largestComponent:De.largestComponent,totalImages:e.length,totalRegisteredWithSecondary:De.registered+Ue,points3D:De.points3D,medianReprojPx:De.medianReprojPx,meanReprojPx:De.meanReprojPx,allFinite:Je.allFinite,covisComponents:ct.components.length,medianEdgeRotErrDeg:Ae.medianEdgeRotErrDeg,edgeAgreementFrac:Ae.edgeAgreementFrac,checkedEdges:Ae.checkedEdges,reprojScaleFactor:l,multiViewScaleComponents:Tt.multiCamComponents,hasBogusIntrinsics:Be,wideBaselineChecked:Ae.wideBaselineChecked,baselineAgreementFrac:Ae.baselineAgreementFrac});if(!ht.accepted)return u(`[FastMap] Rejected: ${ht.reason}`,"warn"),{accepted:!1,rejectReason:ht.reason,result:hi(ht.reason??"Quality gate failed"),stats:De};const Nt=pt.length>0?`, +${pt.length} secondary (${Ue} cams, ${De.registered+Ue}/${e.length} total)`:"";return u(`[FastMap] Accepted: ${De.registered}/${e.length} cams (${K.numCameras} shared), ${De.points3D} pts (+${xe} retri, -${Ot} low-par), median=${De.medianReprojPx.toFixed(2)}px, mean=${De.meanReprojPx.toFixed(2)}px, edgeMed=${Ae.medianEdgeRotErrDeg.toFixed(2)}°${Nt}`),{accepted:!0,result:{status:"done",cameras:Ke.cameras,points:Ke.points,summary:{solver:"fastmap-gpu",finalReprojMean:De.meanReprojPx,finalReprojMedian:De.medianReprojPx,registered:De.registered,largestComponent:De.largestComponent,uniqueCameras:K.numCameras,points3D:De.points3D,focalScale:m,rescued:sn,retriAdded:xe,...Gt.length>0?{selfCalDistortion:Gt}:{},stageMs:c},secondaryModels:pt},stats:De}}var gu=`// Batched PROSAC Fundamental-Matrix RANSAC geometric verification.
//
// Binding layout splits the two entry points into disjoint bind groups so each
// entry point statically references only the bindings it uses and writes every
// \`read_write\` storage binding it binds (zero \`gpu.readwrite_binding_unused_write\`).

struct VerifyParams {
  pairCount: u32,
  hypPerPair: u32,
  _p0: u32,
  _p1: u32,
};

struct PairMeta {
  ptOffset: u32,
  ptCount: u32,
  hypOffset: u32,
  hypCount: u32,
  threshSq: f32,
  _p0: f32,
  _p1: f32,
  _p2: f32,
};

// Group 0: exclusively for \`scoreFundamentalBatch\`.
@group(0) @binding(0) var<uniform> params: VerifyParams;
@group(0) @binding(1) var<storage, read> pairMeta: array<PairMeta>;
@group(0) @binding(2) var<storage, read> ptsAB: array<vec4<f32>>;
@group(0) @binding(3) var<storage, read> hyps: array<vec4<f32>>;
@group(0) @binding(4) var<storage, read_write> scores: array<vec2<u32>>;

// Group 1: exclusively for \`pickBestHypothesis\`.
@group(1) @binding(0) var<uniform> pickParams: VerifyParams;
@group(1) @binding(1) var<storage, read> pickPairMeta: array<PairMeta>;
@group(1) @binding(2) var<storage, read> scoresIn: array<vec2<u32>>;
@group(1) @binding(3) var<storage, read_write> bestOut: array<vec4<u32>>;

const WG_SIZE: u32 = 64u;
const MAX_FLOAT: f32 = 3.402823466e+38;

var<workgroup> wgInliers: array<u32, WG_SIZE>;
var<workgroup> wgTrunc: array<f32, WG_SIZE>;

var<workgroup> wgBestHyp: array<u32, WG_SIZE>;
var<workgroup> wgBestInliers: array<u32, WG_SIZE>;
var<workgroup> wgBestTrunc: array<f32, WG_SIZE>;

fn isBetterScore(inliersA: u32, truncA: f32, inliersB: u32, truncB: f32) -> bool {
  return (inliersA > inliersB) || (inliersA == inliersB && truncA < truncB);
}

// Dispatch: [maxHyps, pairCount, 1].
// One workgroup evaluates one (hypIdx, pairIdx) against all matches in pixel coords.
@compute @workgroup_size(64)
fn scoreFundamentalBatch(
  @builtin(workgroup_id) wg: vec3<u32>,
  @builtin(local_invocation_index) lane: u32,
) {
  let hypIdx = wg.x;
  let pairIdx = wg.y;
  let validPair = pairIdx < params.pairCount;

  var validHyp = false;
  var hypOffset: u32 = 0u;
  var localInliers: u32 = 0u;
  var localTrunc: f32 = 0.0;

  if (validPair) {
    let pmeta = pairMeta[pairIdx];
    validHyp = hypIdx < pmeta.hypCount;
    hypOffset = pmeta.hypOffset;
    if (validHyp) {
      let hBase = (hypOffset + hypIdx) * 3u;
      let r0 = hyps[hBase + 0u].xyz;
      let r1 = hyps[hBase + 1u].xyz;
      let r2 = hyps[hBase + 2u].xyz;
      let threshSq = pmeta.threshSq;

      let ptOffset = pmeta.ptOffset;
      let ptCount = pmeta.ptCount;
      for (var m: u32 = lane; m < ptCount; m += WG_SIZE) {
        let p = ptsAB[ptOffset + m];
        let xa = vec3<f32>(p.x, p.y, 1.0);
        let xb = vec3<f32>(p.z, p.w, 1.0);

        let Fxa = vec3<f32>(dot(r0, xa), dot(r1, xa), dot(r2, xa));
        let Ftxb = vec3<f32>(
          r0.x * xb.x + r1.x * xb.y + r2.x,
          r0.y * xb.x + r1.y * xb.y + r2.y,
          r0.z * xb.x + r1.z * xb.y + r2.z,
        );

        let num = dot(xb, Fxa);
        let denom = Fxa.x * Fxa.x + Fxa.y * Fxa.y + Ftxb.x * Ftxb.x + Ftxb.y * Ftxb.y;
        let safeDenom = max(denom, 1e-18);
        let e2 = select(1e30, (num * num) / safeDenom, denom > 1e-18);

        if (e2 <= threshSq) {
          localInliers += 1u;
        }
        localTrunc += min(e2, threshSq);
      }
    }
  }

  wgInliers[lane] = localInliers;
  wgTrunc[lane] = localTrunc;
  workgroupBarrier();

  // Unrolled 64-thread tree reduction (strictly uniform control flow).
  if (lane < 32u) {
    wgInliers[lane] += wgInliers[lane + 32u];
    wgTrunc[lane] += wgTrunc[lane + 32u];
  }
  workgroupBarrier();
  if (lane < 16u) {
    wgInliers[lane] += wgInliers[lane + 16u];
    wgTrunc[lane] += wgTrunc[lane + 16u];
  }
  workgroupBarrier();
  if (lane < 8u) {
    wgInliers[lane] += wgInliers[lane + 8u];
    wgTrunc[lane] += wgTrunc[lane + 8u];
  }
  workgroupBarrier();
  if (lane < 4u) {
    wgInliers[lane] += wgInliers[lane + 4u];
    wgTrunc[lane] += wgTrunc[lane + 4u];
  }
  workgroupBarrier();
  if (lane < 2u) {
    wgInliers[lane] += wgInliers[lane + 2u];
    wgTrunc[lane] += wgTrunc[lane + 2u];
  }
  workgroupBarrier();
  if (lane < 1u) {
    wgInliers[lane] += wgInliers[lane + 1u];
    wgTrunc[lane] += wgTrunc[lane + 1u];
  }
  workgroupBarrier();

  if (validHyp && lane == 0u) {
    scores[hypOffset + hypIdx] = vec2<u32>(wgInliers[0], bitcast<u32>(wgTrunc[0]));
  }
}

// Dispatch: [pairCount, 1, 1].
// One workgroup selects the best (highest inlier count, lowest MSAC trunc cost) hypothesis per pair.
@compute @workgroup_size(64)
fn pickBestHypothesis(
  @builtin(workgroup_id) wg: vec3<u32>,
  @builtin(local_invocation_index) lane: u32,
) {
  let pairIdx = wg.x;
  let validPair = pairIdx < pickParams.pairCount;

  var bestHyp: u32 = 0u;
  var bestInliers: u32 = 0u;
  var bestTrunc: f32 = MAX_FLOAT;

  if (validPair) {
    let pmeta = pickPairMeta[pairIdx];
    let hypOffset = pmeta.hypOffset;
    let hypCount = min(pmeta.hypCount, pickParams.hypPerPair);
    let scoresLen = arrayLength(&scoresIn);

    for (var h: u32 = lane; h < pickParams.hypPerPair; h += WG_SIZE) {
      if (h < hypCount && hypOffset < scoresLen && h < scoresLen - hypOffset) {
        let s = scoresIn[hypOffset + h];
        let inl = s.x;
        let trunc = bitcast<f32>(s.y);
        if (isBetterScore(inl, trunc, bestInliers, bestTrunc)) {
          bestHyp = h;
          bestInliers = inl;
          bestTrunc = trunc;
        }
      }
    }
  }

  wgBestHyp[lane] = bestHyp;
  wgBestInliers[lane] = bestInliers;
  wgBestTrunc[lane] = bestTrunc;
  workgroupBarrier();

  // Unrolled 64-thread tree reduction (strictly uniform control flow).
  if (lane < 32u) {
    let otherInl = wgBestInliers[lane + 32u];
    let otherTrunc = wgBestTrunc[lane + 32u];
    if (isBetterScore(otherInl, otherTrunc, wgBestInliers[lane], wgBestTrunc[lane])) {
      wgBestHyp[lane] = wgBestHyp[lane + 32u];
      wgBestInliers[lane] = otherInl;
      wgBestTrunc[lane] = otherTrunc;
    }
  }
  workgroupBarrier();
  if (lane < 16u) {
    let otherInl = wgBestInliers[lane + 16u];
    let otherTrunc = wgBestTrunc[lane + 16u];
    if (isBetterScore(otherInl, otherTrunc, wgBestInliers[lane], wgBestTrunc[lane])) {
      wgBestHyp[lane] = wgBestHyp[lane + 16u];
      wgBestInliers[lane] = otherInl;
      wgBestTrunc[lane] = otherTrunc;
    }
  }
  workgroupBarrier();
  if (lane < 8u) {
    let otherInl = wgBestInliers[lane + 8u];
    let otherTrunc = wgBestTrunc[lane + 8u];
    if (isBetterScore(otherInl, otherTrunc, wgBestInliers[lane], wgBestTrunc[lane])) {
      wgBestHyp[lane] = wgBestHyp[lane + 8u];
      wgBestInliers[lane] = otherInl;
      wgBestTrunc[lane] = otherTrunc;
    }
  }
  workgroupBarrier();
  if (lane < 4u) {
    let otherInl = wgBestInliers[lane + 4u];
    let otherTrunc = wgBestTrunc[lane + 4u];
    if (isBetterScore(otherInl, otherTrunc, wgBestInliers[lane], wgBestTrunc[lane])) {
      wgBestHyp[lane] = wgBestHyp[lane + 4u];
      wgBestInliers[lane] = otherInl;
      wgBestTrunc[lane] = otherTrunc;
    }
  }
  workgroupBarrier();
  if (lane < 2u) {
    let otherInl = wgBestInliers[lane + 2u];
    let otherTrunc = wgBestTrunc[lane + 2u];
    if (isBetterScore(otherInl, otherTrunc, wgBestInliers[lane], wgBestTrunc[lane])) {
      wgBestHyp[lane] = wgBestHyp[lane + 2u];
      wgBestInliers[lane] = otherInl;
      wgBestTrunc[lane] = otherTrunc;
    }
  }
  workgroupBarrier();
  if (lane < 1u) {
    let otherInl = wgBestInliers[lane + 1u];
    let otherTrunc = wgBestTrunc[lane + 1u];
    if (isBetterScore(otherInl, otherTrunc, wgBestInliers[lane], wgBestTrunc[lane])) {
      wgBestHyp[lane] = wgBestHyp[lane + 1u];
      wgBestInliers[lane] = otherInl;
      wgBestTrunc[lane] = otherTrunc;
    }
  }
  workgroupBarrier();

  if (validPair && lane == 0u) {
    bestOut[pairIdx] = vec4<u32>(
      wgBestHyp[0],
      wgBestInliers[0],
      bitcast<u32>(wgBestTrunc[0]),
      0u,
    );
  }
}
`;function yu(n){return n instanceof Error?n.message:String(n)}function bu(n){const e=n.length,t=new Uint32Array(e*2),r=new Float32Array(e);for(let o=0;o<e;o++){const l=n[o];t[o*2]=l.ia,t[o*2+1]=l.ib,r[o]=l.dist}return{pairs:t,distances:r,count:e}}const hu=new Float32Array(1);new Uint32Array(hu.buffer);function wu(n,e,t){const o=(p,b)=>Math.abs(p)<33554432&&Math.abs(b)<33554432?p*67108864+b:`${p},${b}`,l=new Set,c=new Set;let f=1/0,i=1/0,u=-1/0,a=-1/0,s=1/0,d=1/0,w=-1/0,m=-1/0,g=0;const y=Math.min(n.length>>>1,e.length>>>1,t.length);for(let p=0;p<y;p++){if(t[p]<=.5)continue;const b=n[p*2],x=n[p*2+1],h=e[p*2],A=e[p*2+1];g+=1,l.add(o(Math.round(b),Math.round(x))),c.add(o(Math.round(h),Math.round(A))),b<f&&(f=b),x<i&&(i=x),b>u&&(u=b),x>a&&(a=x),h<s&&(s=h),A<d&&(d=A),h>w&&(w=h),A>m&&(m=A)}return{count:g,uniqueA:l.size,uniqueB:c.size,extentA:g>0?Math.hypot(u-f,a-i):0,extentB:g>0?Math.hypot(w-s,m-d):0}}const Si=256,xu=4,Pi=1369948382,Ai=2,Bu=16,vu=32,Su=8,Pu=16,Au=3,Nr=Au*4,ku=16,Iu=8,ki=1e-18,Cu=1e30;function Mu(n){let e=n>>>0;return()=>{e=e+1831565813>>>0;let t=Math.imul(e^e>>>15,1|e);return t=t+Math.imul(t^t>>>7,61|t)^t,((t^t>>>14)>>>0)/4294967296}}function qa(n,e,t){if(e<8||n.length<e*2)return null;let r=0,o=0;for(let i=0;i<e;i++){const u=n[i*2],a=n[i*2+1];if(!Number.isFinite(u)||!Number.isFinite(a))return null;r+=u,o+=a}r/=e,o/=e;let l=0;for(let i=0;i<e;i++){const u=n[i*2]-r,a=n[i*2+1]-o;l+=Math.hypot(u,a)}if(l/=e,!Number.isFinite(l)||l<1e-12)return null;const c=Math.SQRT2/l,f=new Float64Array(e*2);for(let i=0;i<e;i++)f[i*2]=(n[i*2]-r)*c,f[i*2+1]=(n[i*2+1]-o)*c;return{s:c,tx:-c*r,ty:-c*o,coords:f}}function Va(n,e,t,r){if(t<8)return null;let o=0,l=0;for(let i=0;i<t;i++){const u=e[i],a=n[u*2],s=n[u*2+1];if(!Number.isFinite(a)||!Number.isFinite(s))return null;o+=a,l+=s}o/=t,l/=t;let c=0;for(let i=0;i<t;i++){const u=e[i];c+=Math.hypot(n[u*2]-o,n[u*2+1]-l)}if(c/=t,!Number.isFinite(c)||c<1e-12)return null;const f=Math.SQRT2/c;for(let i=0;i<t;i++){const u=e[i];r[i*2]=(n[u*2]-o)*f,r[i*2+1]=(n[u*2+1]-l)*f}return{s:f,tx:-f*o,ty:-f*l,coords:r}}function Ii(n,e){for(let t=0;t<9;t++){const r=e[t];if(r===0)continue;const o=t*9,l=n[o+t];if(l===0){n[o+t]=r;for(let u=t+1;u<9;u++)n[o+u]=e[u],e[u]=0;e[t]=0;return}const c=Math.hypot(l,r),f=l/c,i=r/c;n[o+t]=c,e[t]=0;for(let u=t+1;u<9;u++){const a=n[o+u],s=e[u];n[o+u]=f*a+i*s,e[u]=-i*a+f*s}}}function Ci(n,e,t,r,o=30){e.fill(0);for(let l=0;l<r;l++)e[l*r+l]=1;for(let l=0;l<o;l++){let c=!0;for(let f=0;f<r-1;f++)for(let i=f+1;i<r;i++){let u=0,a=0,s=0;for(let p=0;p<t;p++){const b=p*r,x=n[b+f],h=n[b+i];u+=x*x,a+=h*h,s+=x*h}const d=Math.sqrt(u*a);if(d===0||Math.abs(s)<=1e-14*d)continue;c=!1;const w=(a-u)/(2*s),m=(w>=0?1:-1)/(Math.abs(w)+Math.hypot(1,w)),g=1/Math.hypot(1,m),y=g*m;for(let p=0;p<t;p++){const b=p*r,x=n[b+f],h=n[b+i];n[b+f]=g*x-y*h,n[b+i]=y*x+g*h}for(let p=0;p<r;p++){const b=p*r,x=e[b+f],h=e[b+i];e[b+f]=g*x-y*h,e[b+i]=y*x+g*h}}if(c)break}}function Mi(){return{R:new Float64Array(81),V9:new Float64Array(81),row:new Float64Array(9),fNorm:new Float64Array(9),B3:new Float64Array(9),V3:new Float64Array(9)}}function Ei(n,e,t,r){const{fNorm:o,B3:l,V3:c}=n;let f=0;for(let U=0;U<9;U++){const q=Math.abs(o[U]);q>f&&(f=q)}if(!Number.isFinite(f)||f<1e-18)return!1;const i=1/f;for(let U=0;U<9;U++)l[U]=o[U]*i;Ci(l,c,3,3,24);const u=l[0]*l[0]+l[3]*l[3]+l[6]*l[6],a=l[1]*l[1]+l[4]*l[4]+l[7]*l[7],s=l[2]*l[2]+l[5]*l[5]+l[8]*l[8];let d=0,w=1,m=2,g=u,y=a,p=s;if(y>g&&([d,w]=[w,d],[g,y]=[y,g]),p>y&&([w,m]=[m,w],[y,p]=[p,y]),y>g&&([d,w]=[w,d],[g,y]=[y,g]),g<1e-24||y<1e-24*g)return!1;for(let U=0;U<3;U++){const q=l[U*3+d],L=l[U*3+w];for(let N=0;N<3;N++)o[U*3+N]=q*c[N*3+d]+L*c[N*3+w]}const b=e.s,x=e.tx,h=e.ty,A=t.s,S=t.tx,P=t.ty,_=o[0]*b,F=o[1]*b,C=o[0]*x+o[1]*h+o[2],E=o[3]*b,B=o[4]*b,k=o[3]*x+o[4]*h+o[5],I=o[6]*b,T=o[7]*b,D=o[6]*x+o[7]*h+o[8];r[0]=A*_,r[1]=A*F,r[2]=A*C,r[3]=A*E,r[4]=A*B,r[5]=A*k,r[6]=S*_+P*E+I,r[7]=S*F+P*B+T,r[8]=S*C+P*k+D;let v=0,O=0,G=0;for(let U=0;U<9;U++){const q=r[U];if(!Number.isFinite(q))return!1;v+=q*q;const L=Math.abs(q);L>G&&(G=L,O=q)}const R=Math.sqrt(v);if(!Number.isFinite(R)||R<1e-18)return!1;const j=(O<0?-1:1)/R;for(let U=0;U<9;U++)r[U]*=j;return!0}function _i(n,e,t,r){const{R:o,V9:l,fNorm:c}=n;let f=0;for(let s=0;s<81;s++){const d=Math.abs(o[s]);d>f&&(f=d)}if(!Number.isFinite(f)||f<1e-18)return!1;const i=1/f;for(let s=0;s<81;s++)o[s]*=i;Ci(o,l,9,9,30);let u=0,a=1/0;for(let s=0;s<9;s++){let d=0;for(let w=0;w<9;w++){const m=o[w*9+s];d+=m*m}d<a&&(a=d,u=s)}for(let s=0;s<9;s++)c[s]=l[s*9+u];return Ei(n,e,t,r)}const nr=new Float64Array(72),Fr=new Int32Array(9),mo=new Float64Array(9);function Eu(n,e){for(let o=0;o<9;o++)Fr[o]=o;for(let o=0;o<8;o++){let l=o,c=o,f=0;for(let a=o;a<8;a++){const s=a*9;for(let d=o;d<9;d++){const w=Math.abs(n[s+d]);w>f&&(f=w,l=a,c=d)}}if(!(f>1e-12)||!Number.isFinite(f))return!1;if(l!==o){const a=o*9,s=l*9;for(let d=o;d<9;d++){const w=n[a+d];n[a+d]=n[s+d],n[s+d]=w}}if(c!==o){for(let s=0;s<8;s++){const d=s*9,w=n[d+o];n[d+o]=n[d+c],n[d+c]=w}const a=Fr[o];Fr[o]=Fr[c],Fr[c]=a}const i=o*9,u=n[i+o];for(let a=o+1;a<8;a++){const s=a*9,d=n[s+o]/u;if(d!==0){n[s+o]=0;for(let w=o+1;w<9;w++)n[s+w]-=d*n[i+w]}}}mo[8]=1;for(let o=7;o>=0;o--){const l=o*9;let c=0;for(let i=o+1;i<9;i++)c+=n[l+i]*mo[i];const f=-c/n[l+o];if(!Number.isFinite(f))return!1;mo[o]=f}let t=0;for(let o=0;o<9;o++){const l=mo[o];e[Fr[o]]=l,t+=l*l}if(!(t>0)||!Number.isFinite(t))return!1;const r=1/Math.sqrt(t);for(let o=0;o<9;o++)e[o]*=r;return!0}function _u(n,e,t,r,o){const l=n.coords,c=e.coords;for(let u=0;u<8;u++){const a=t[u]*2,s=l[a],d=l[a+1],w=c[a],m=c[a+1],g=u*9;nr[g+0]=w*s,nr[g+1]=w*d,nr[g+2]=w,nr[g+3]=m*s,nr[g+4]=m*d,nr[g+5]=m,nr[g+6]=s,nr[g+7]=d,nr[g+8]=1}if(Eu(nr,r.fNorm))return Ei(r,n,e,o);const{R:f,row:i}=r;f.fill(0);for(let u=0;u<8;u++){const a=t[u]*2,s=l[a],d=l[a+1],w=c[a],m=c[a+1];i[0]=w*s,i[1]=w*d,i[2]=w,i[3]=m*s,i[4]=m*d,i[5]=m,i[6]=s,i[7]=d,i[8]=1,Ii(f,i)}return _i(r,n,e,o)}function Ou(n,e,t,r,o){const l=Math.max(0,o?.hypCount??Si);if(t<8||l===0||n.length<t*2||e.length<t*2)return{hyps:new Float32Array(0),count:0};const c=qa(n,t),f=qa(e,t);if(!c||!f)return{hyps:new Float32Array(0),count:0};const i=r!=null&&r.length>=t,u=Mu(o?.seed??Pi),a=Mi(),s=new Int32Array(8),d=new Float64Array(9),w=new Float32Array(l*Nr),m=Math.max(1,Math.floor(l*.65)),g=t===8?1:l*4;let y=0;for(let p=0;p<g&&y<l;p++){const b=i&&p<m&&t>8,x=p/m,h=b?Math.min(t,8+Math.max(p,Math.floor((t-8)*x*x))):t;let A=0;if(b&&h<t){const F=r[h-1];F<t&&(s[0]=F,A=1)}const S=b&&h<t?h-1:h;let P=0;for(;A<8&&P<64;){P++;const F=Math.floor(u()*S),C=i?r[F]:F;if(C>=t)continue;let E=!1;const B=n[C*2],k=n[C*2+1],I=e[C*2],T=e[C*2+1];for(let D=0;D<A;D++){const v=s[D];if(v===C){E=!0;break}const O=Math.abs(n[v*2]-B)+Math.abs(n[v*2+1]-k),G=Math.abs(e[v*2]-I)+Math.abs(e[v*2+1]-T);if(O<1e-6||G<1e-6){E=!0;break}}E||(s[A++]=C)}if(A<8||!_u(c,f,s,a,d))continue;const _=y*Nr;w[_+0]=d[0],w[_+1]=d[1],w[_+2]=d[2],w[_+3]=0,w[_+4]=d[3],w[_+5]=d[4],w[_+6]=d[5],w[_+7]=0,w[_+8]=d[6],w[_+9]=d[7],w[_+10]=d[8],w[_+11]=0,y++}return{hyps:y===l?w:w.subarray(0,y*Nr),count:y}}function Tu(n,e,t,r){return n>t||n===t&&e<r}const Kt={cap:0,e2A:new Float64Array(0),denomA:new Float64Array(0),e2B:new Float64Array(0),denomB:new Float64Array(0),inlierIndices:new Int32Array(0),inlierWeights:new Float64Array(0),subNormA:new Float64Array(0),subNormB:new Float64Array(0),bestF:new Float64Array(9),candidateF:new Float64Array(9),solver:Mi()};function Ru(n){if(Kt.cap<n){const e=Math.max(n,Math.ceil(Kt.cap*1.5),256);Kt.cap=e,Kt.e2A=new Float64Array(e),Kt.denomA=new Float64Array(e),Kt.e2B=new Float64Array(e),Kt.denomB=new Float64Array(e),Kt.inlierIndices=new Int32Array(e),Kt.inlierWeights=new Float64Array(e),Kt.subNormA=new Float64Array(e*2),Kt.subNormB=new Float64Array(e*2)}return Kt}function Ya(n,e,t,r,o,l,c){const f=n[0],i=n[1],u=n[2],a=n[3],s=n[4],d=n[5],w=n[6],m=n[7],g=n[8];let y=0,p=0;for(let b=0;b<r;b++){const x=e[b*2],h=e[b*2+1],A=t[b*2],S=t[b*2+1],P=f*x+i*h+u,_=a*x+s*h+d,F=w*x+m*h+g,C=f*A+a*S+w,E=i*A+s*S+m,B=P*P+_*_+C*C+E*E;if(c[b]=B,!(B>ki)){l[b]=Cu,p+=o;continue}const k=A*P+S*_+F,I=k*k/B;l[b]=I,I<=o?(y++,p+=I):p+=o}return{inlierCount:y,truncCost:p}}function Fu(n){return[[n[0],n[1],n[2]],[n[3],n[4],n[5]],[n[6],n[7],n[8]]]}function Uu(n,e,t,r,o,l=Ai){if(t<8||n.length<t*2||e.length<t*2||r.length<9)return null;const c=Ru(t);let f=c.bestF,i=c.candidateF;for(let _=0;_<9;_++){const F=r[_];if(!Number.isFinite(F))return null;f[_]=F}let u=c.e2A,a=c.denomA,s=c.e2B,d=c.denomB,w=Ya(f,n,e,t,o,u,a);if(w.inlierCount<8)return null;const{solver:m,inlierIndices:g,inlierWeights:y,subNormA:p,subNormB:b}=c,x=1/o;for(let _=0;_<l;_++){let F=0;for(let T=0;T<t;T++){const D=a[T];if(!(D>ki))continue;const v=u[T];if(v<=o){const O=1-v*x;if(O<=1e-4)continue;g[F]=T,y[F]=O/Math.sqrt(D),F++}}if(F<8)break;const C=Va(n,g,F,p),E=Va(e,g,F,b);if(!C||!E)break;const{R:B,row:k}=m;B.fill(0);for(let T=0;T<F;T++){const D=y[T],v=p[T*2],O=p[T*2+1],G=b[T*2],R=b[T*2+1];k[0]=D*G*v,k[1]=D*G*O,k[2]=D*G,k[3]=D*R*v,k[4]=D*R*O,k[5]=D*R,k[6]=D*v,k[7]=D*O,k[8]=D,Ii(B,k)}if(!_i(m,C,E,i))break;const I=Ya(i,n,e,t,o,s,d);if(Tu(I.inlierCount,I.truncCost,w.inlierCount,w.truncCost)){const T=f;f=i,i=T;const D=u;u=s,s=D;const v=a;a=d,d=v,w=I}else break}const h=new Float32Array(t);let A=0;for(let _=0;_<t;_++)u[_]<=o&&(h[_]=1,A++);if(A<8)return null;const S=wu(n.subarray(0,t*2),e.subarray(0,t*2),h),P=f.slice();return{F:Fu(P),fFlat:P,inlierMask:h,inlierCount:A,truncCost:w.truncCost,spread:S}}function Zr(n,e,t){if(n>=e)return n;let r=Math.max(n,t);for(;r<e;)r=Math.ceil(r*1.5);return r+15&-16}function Gu(n){const e=n.createShaderModule({label:"PROSAC F-RANSAC verify",code:gu}),t=n.createBindGroupLayout({label:"gpuVerify.scoreBgl",entries:[{binding:0,visibility:GPUShaderStage.COMPUTE,buffer:{type:"uniform"}},{binding:1,visibility:GPUShaderStage.COMPUTE,buffer:{type:"read-only-storage"}},{binding:2,visibility:GPUShaderStage.COMPUTE,buffer:{type:"read-only-storage"}},{binding:3,visibility:GPUShaderStage.COMPUTE,buffer:{type:"read-only-storage"}},{binding:4,visibility:GPUShaderStage.COMPUTE,buffer:{type:"storage"}}]}),r=n.createBindGroupLayout({label:"gpuVerify.emptyBgl",entries:[]}),o=n.createBindGroupLayout({label:"gpuVerify.pickBgl",entries:[{binding:0,visibility:GPUShaderStage.COMPUTE,buffer:{type:"uniform"}},{binding:1,visibility:GPUShaderStage.COMPUTE,buffer:{type:"read-only-storage"}},{binding:2,visibility:GPUShaderStage.COMPUTE,buffer:{type:"read-only-storage"}},{binding:3,visibility:GPUShaderStage.COMPUTE,buffer:{type:"storage"}}]}),l=n.createComputePipeline({label:"gpuVerify.scoreFundamentalBatch",layout:n.createPipelineLayout({bindGroupLayouts:[t]}),compute:{module:e,entryPoint:"scoreFundamentalBatch"}}),c=n.createComputePipeline({label:"gpuVerify.pickBestHypothesis",layout:n.createPipelineLayout({bindGroupLayouts:[r,o]}),compute:{module:e,entryPoint:"pickBestHypothesis"}}),f=n.createBindGroup({label:"gpuVerify.emptyBg",layout:r,entries:[]}),i=n.createBuffer({label:"gpuVerify.params",size:Pu,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});let u=null,a=null,s=null,d=null,w=null,m=null,g=0,y=0,p=0,b=0,x=0,h=null,A=null,S=!1,P=Promise.resolve();const _=()=>{i.destroy(),u?.destroy(),a?.destroy(),s?.destroy(),d?.destroy(),w?.destroy(),m?.destroy(),u=null,a=null,s=null,d=null,w=null,m=null,h=null,A=null},F=(E,B,k,I,T)=>{let D=!h||!A;E>g&&(u?.destroy(),g=Zr(g,E,256),u=n.createBuffer({label:"gpuVerify.pairMeta",size:g,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST}),D=!0),B>y&&(a?.destroy(),y=Zr(y,B,65536),a=n.createBuffer({label:"gpuVerify.ptsAB",size:y,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST}),D=!0),k>p&&(s?.destroy(),p=Zr(p,k,98304),s=n.createBuffer({label:"gpuVerify.hyps",size:p,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST}),D=!0),I>b&&(d?.destroy(),b=Zr(b,I,16384),d=n.createBuffer({label:"gpuVerify.scores",size:b,usage:GPUBufferUsage.STORAGE}),D=!0),T>x&&(w?.destroy(),m?.destroy(),x=Zr(x,T,256),w=n.createBuffer({label:"gpuVerify.bestOut",size:x,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC}),m=n.createBuffer({label:"gpuVerify.readback",size:x,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST}),D=!0),D&&u&&a&&s&&d&&w&&(h=n.createBindGroup({label:"gpuVerify.scoreBg",layout:t,entries:[{binding:0,resource:{buffer:i}},{binding:1,resource:{buffer:u}},{binding:2,resource:{buffer:a}},{binding:3,resource:{buffer:s}},{binding:4,resource:{buffer:d}}]}),A=n.createBindGroup({label:"gpuVerify.pickBg",layout:o,entries:[{binding:0,resource:{buffer:i}},{binding:1,resource:{buffer:u}},{binding:2,resource:{buffer:d}},{binding:3,resource:{buffer:w}}]}))},C=async E=>{if(S)throw new Error("GpuVerifier has been disposed.");const B=new Array(E.length).fill(null);if(E.length===0)return B;const k=[];let I=0,T=0,D=0;for(let Y=0;Y<E.length;Y++){const $=E[Y],X=$.count??Math.min($.ptsA.length>>>1,$.ptsB.length>>>1);if(X<Bu||$.ptsA.length<X*2||$.ptsB.length<X*2)continue;const J=$.ransacThreshPx??xu,K=J*J,rn=Ou($.ptsA,$.ptsB,X,$.order,{hypCount:$.hypCount??Si,seed:$.seed??Pi});rn.count<=0||(k.push({inputIndex:Y,ptsA:$.ptsA,ptsB:$.ptsB,count:X,threshSq:K,loRansacIters:$.loRansacIters??Ai,hyps:rn.hyps,hypCount:rn.count,ptOffset:I,hypOffset:T}),I+=X,T+=rn.count,rn.count>D&&(D=rn.count))}if(k.length===0)return B;const v=k.length,O=new Uint32Array([v,D,0,0]),G=new ArrayBuffer(v*vu),R=new Uint32Array(G),j=new Float32Array(G),U=new Float32Array(I*4),q=new Float32Array(T*Nr);for(let Y=0;Y<v;Y++){const $=k[Y],X=Y*Su;R[X+0]=$.ptOffset,R[X+1]=$.count,R[X+2]=$.hypOffset,R[X+3]=$.hypCount,j[X+4]=$.threshSq,j[X+5]=0,j[X+6]=0,j[X+7]=0;let J=$.ptOffset*4;const{ptsA:K,ptsB:rn,count:on}=$;for(let tn=0;tn<on;tn++)U[J++]=K[tn*2],U[J++]=K[tn*2+1],U[J++]=rn[tn*2],U[J++]=rn[tn*2+1];q.set($.hyps,$.hypOffset*Nr)}const L=v*ku;F(G.byteLength,U.byteLength,q.byteLength,T*Iu,L),n.queue.writeBuffer(i,0,O),n.queue.writeBuffer(u,0,G),n.queue.writeBuffer(a,0,U),n.queue.writeBuffer(s,0,q);const N=n.createCommandEncoder({label:"gpuVerify.batch"}),V=N.beginComputePass({label:"gpuVerify.scorePass"});V.setPipeline(l),V.setBindGroup(0,h),V.dispatchWorkgroups(D,v,1),V.end();const M=N.beginComputePass({label:"gpuVerify.pickPass"});M.setPipeline(c),M.setBindGroup(0,f),M.setBindGroup(1,A),M.dispatchWorkgroups(v,1,1),M.end(),N.copyBufferToBuffer(w,0,m,0,L),n.queue.submit([N.finish()]);const z=m;await z.mapAsync(GPUMapMode.READ,0,L);let H;try{H=new Uint32Array(z.getMappedRange(0,L).slice(0))}finally{z.unmap()}const W=new Float64Array(9);for(let Y=0;Y<v;Y++){const $=k[Y],X=H[Y*4];if(H[Y*4+1]<8||X>=$.hypCount)continue;const K=X*Nr;W[0]=$.hyps[K+0],W[1]=$.hyps[K+1],W[2]=$.hyps[K+2],W[3]=$.hyps[K+4],W[4]=$.hyps[K+5],W[5]=$.hyps[K+6],W[6]=$.hyps[K+8],W[7]=$.hyps[K+9],W[8]=$.hyps[K+10];const rn=Uu($.ptsA,$.ptsB,$.count,W,$.threshSq,$.loRansacIters);rn&&(B[$.inputIndex]={F:rn.F,inlierMask:rn.inlierMask,inlierCount:rn.inlierCount,hInlierCount:null,spread:rn.spread,truncCost:rn.truncCost})}return B};return{verifyBatch(E){const B=P.then(async()=>{if(S)throw new Error("GpuVerifier has been disposed.");return C(E)});return P=B.then(()=>{},()=>{}),B},dispose(){S||(S=!0,P.finally(_))}}}const{beginGpuMatchRun:ju,endGpuMatchRun:Du,matchDescriptorsGpu:Nu}=ri,Sr=ri;let Br=null,vr=null,er=null;function Lu(){const n=Sr.getActiveMatchDevice?.()??null;if(!n)return Promise.resolve(null);if(er&&er.device===n)return er.promise;er?.runner?.dispose();const e={device:n,promise:Promise.resolve(null),runner:null};return e.promise=vs(n).then(t=>er!==e?(t?.dispose(),null):(e.runner=t,t)).catch(()=>(er===e&&(er=null),null)),er=e,e.promise}function go(){const n=Sr.getActiveMatchDevice?.()??null;if(!n)return null;if(Br&&Br.device===n)return Br.runner;Br?.runner.dispose();const e=Fs(n);return e?(Br={device:n,runner:e},e):(Br=null,null)}function zu(){const n=Sr.getActiveMatchDevice?.()??null;if(!n)return null;if(vr&&vr.device===n)return vr.verifier;vr?.verifier.dispose();const e=Gu(n);return e?(vr={device:n,verifier:e},e):(vr=null,null)}function qu(){Br?.runner.dispose(),Br=null,vr?.verifier.dispose(),vr=null,er?.runner?.dispose(),er=null}const nt=self;nt.onmessage=n=>{Vu(n.data)};async function Vu(n){if(n)try{if(n.type==="begin"){const e=await ju({runId:n.runId,cacheBudgetBytes:n.cacheBudgetBytes}),t={id:n.id,ok:!0,type:"begin",result:e};nt.postMessage(t);return}if(n.type==="upload"){const e=Sr.uploadGpuDescriptors;if(!e)throw new Error("uploadGpuDescriptors is not available in websfm-core/gpu-match.");const t=await e({runId:n.runId,id:n.key,desc:n.desc,dim:n.dim}),r={id:n.id,ok:!0,type:"upload",result:t};nt.postMessage(r);return}if(n.type==="matchBatch"){const e=Sr.matchDescriptorBatchGpu;if(!e)throw new Error("matchDescriptorBatchGpu is not available in websfm-core/gpu-match.");const t=await e({runId:n.runId,pairs:n.pairs}),r=new Set;for(const l of t.results)l&&(l.pairs.buffer instanceof ArrayBuffer&&r.add(l.pairs.buffer),l.distances.buffer instanceof ArrayBuffer&&r.add(l.distances.buffer));const o={id:n.id,ok:!0,type:"matchBatch",needs:t.needs,results:t.results};nt.postMessage(o,r.size>0?[...r]:void 0);return}if(n.type==="match"){const e=await Nu({runId:n.runId,idA:n.idA,idB:n.idB,descA:n.descA,descB:n.descB,dim:n.dim,ratioThreshold:n.ratioThreshold,crossCheck:n.crossCheck});if("needs"in e){const c={id:n.id,ok:!0,type:"match",needs:e.needs};nt.postMessage(c);return}const{pairs:t,distances:r,count:o}=bu(e.matches),l={id:n.id,ok:!0,type:"match",pairs:t,distances:r,count:o};nt.postMessage(l,[t.buffer,r.buffer]);return}if(n.type==="vladEncodeBatch"){const e=go();if(!e){nt.postMessage({id:n.id,ok:!0,type:"vladEncodeBatch",vectors:null});return}const t=await e.encodeBatch(n.images,n.codebook,n.dim,n.words),r=t.buffer instanceof ArrayBuffer?[t.buffer]:void 0;nt.postMessage({id:n.id,ok:!0,type:"vladEncodeBatch",vectors:t},r);return}if(n.type==="vladEncodeResidentBatch"){const e=go(),t=Sr.getCachedGpuDescriptorEntry;if(!e||!t){nt.postMessage({id:n.id,ok:!0,type:"vladEncodeResidentBatch",vectors:null});return}const r=n.ids.map(c=>{const f=t({runId:n.runId,id:c});return!f||!f.isU8||f.dim!==n.dim||f.n<=0?null:{descBuf:f.descBuf,count:f.n,isU8:f.isU8}}),o=await e.encodeResidentBatch(r,n.codebook,n.dim,n.words),l=new Set;for(const c of o)c&&c.buffer instanceof ArrayBuffer&&l.add(c.buffer);nt.postMessage({id:n.id,ok:!0,type:"vladEncodeResidentBatch",vectors:o},l.size>0?[...l]:void 0);return}if(n.type==="runGlobalSfm"){const e=Sr.getActiveMatchDevice?.()??null;if(!e){nt.postMessage({id:n.id,ok:!0,type:"runGlobalSfm",result:null});return}const t=await mu(e,n.images,n.pairs,n.options),r=new Set,o=t.result.points;for(const l of[o.pos,o.col,o.colorMask,o.vcount,o.vcam,o.vkp,o.vx,o.vy])l&&l.buffer instanceof ArrayBuffer&&r.add(l.buffer);nt.postMessage({id:n.id,ok:!0,type:"runGlobalSfm",result:t},r.size>0?[...r]:void 0);return}if(n.type==="vladTopK"){const e=go();if(!e){nt.postMessage({id:n.id,ok:!0,type:"vladTopK",result:null});return}const t=await e.topK(n.vectors,n.count,n.dim,n.k),r=new Set;t.index.buffer instanceof ArrayBuffer&&r.add(t.index.buffer),t.score.buffer instanceof ArrayBuffer&&r.add(t.score.buffer),nt.postMessage({id:n.id,ok:!0,type:"vladTopK",result:t},r.size>0?[...r]:void 0);return}if(n.type==="vladTrainCodebook"){const e=go();if(!e){nt.postMessage({id:n.id,ok:!0,type:"vladTrainCodebook",result:null});return}const t=await e.trainCodebook(n.samples,n.dim,n.words,n.iterations,n.seed),r=t?.codebook.buffer instanceof ArrayBuffer?[t.codebook.buffer]:void 0;nt.postMessage({id:n.id,ok:!0,type:"vladTrainCodebook",result:t},r);return}if(n.type==="verifyBatch"){const e=zu();if(!e){nt.postMessage({id:n.id,ok:!0,type:"verifyBatch",results:null});return}const t=await e.verifyBatch(n.pairs),r=new Set;for(const o of t)o?.inlierMask.buffer instanceof ArrayBuffer&&r.add(o.inlierMask.buffer);nt.postMessage({id:n.id,ok:!0,type:"verifyBatch",results:t},r.size>0?[...r]:void 0);return}if(n.type==="detectGpu"){const e=await Lu();if(!e){n.bitmap?.close(),nt.postMessage({id:n.id,ok:!0,type:"detectGpu",result:null});return}const t=n.bitmap??await createImageBitmap(n.blob);let r=null;try{r=await e.detect(t,{maxImageSize:n.maxImageSize,contrastThreshold:n.contrastThreshold,maxKeypoints:n.maxKeypoints,maxOrientations:n.maxOrientations,faintRetry:n.faintRetry,prewarmTarget:n.prewarmTarget})}finally{t.close()}if(!r){nt.postMessage({id:n.id,ok:!0,type:"detectGpu",result:null});return}let o=!1;const l=Sr.registerGpuDescriptorsDirect;if(l&&r.count>0)try{o=!!(await l({runId:n.runId,id:n.uuid,descU32Buf:r.descU32Buf,n:r.count,dim:128})).ok,o||r.descU32Buf.destroy()}catch{r.descU32Buf.destroy()}else r.descU32Buf.destroy();const c={width:r.width,height:r.height,detectScale:r.detectScale,count:r.count,xyScaleRespAngle:r.xyScaleRespAngle,rgb:r.rgb,descriptorsU8:r.descriptorsU8,ms:r.ms,cachedOnGpu:o,...r.prewarmRgba&&r.prewarmWidth&&r.prewarmHeight?{prewarmRgba:r.prewarmRgba,prewarmWidth:r.prewarmWidth,prewarmHeight:r.prewarmHeight}:{}},f=new Set;c.xyScaleRespAngle.buffer instanceof ArrayBuffer&&f.add(c.xyScaleRespAngle.buffer),c.rgb.buffer instanceof ArrayBuffer&&f.add(c.rgb.buffer),c.descriptorsU8.buffer instanceof ArrayBuffer&&f.add(c.descriptorsU8.buffer),c.prewarmRgba?.buffer instanceof ArrayBuffer&&f.add(c.prewarmRgba.buffer),nt.postMessage({id:n.id,ok:!0,type:"detectGpu",result:c},f.size>0?[...f]:void 0);return}if(n.type==="end"){qu(),Du({runId:n.runId});const e={id:n.id,ok:!0,type:"end"};nt.postMessage(e)}}catch(e){const t={id:n.id,ok:!1,error:yu(e)};nt.postMessage(t)}}
