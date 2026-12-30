let Nr=null,_r=null,ai=[];function Yi(){return _r?`; device lost (${_r.reason||"unknown"}${_r.message?`: ${_r.message}`:""})`:""}async function pr(n=250){return _r||await new Promise(e=>(ai.push(e),setTimeout(e,n))),Yi()}function Wi(){return typeof navigator<"u"&&!!navigator.gpu}const Ki=3e4;let ao=0;function Hi({now:n=Date.now}={}){return Wi()?(Nr&&ao&&n()-ao>=Ki&&(Nr=null),Nr||(ao=0,Nr=Xi().then(e=>(e||(ao=n()),e))),Nr):Promise.resolve(null)}async function Xi(){try{const n=await navigator.gpu.requestAdapter({powerPreference:"high-performance"});if(!n)return null;const e={};for(const c of["maxBufferSize","maxStorageBufferBindingSize","maxTextureDimension2D"]){const f=n.limits?.[c];typeof f=="number"&&(e[c]=f)}const t=[];n.features?.has?.("subgroups")&&t.push("subgroups"),n.features?.has?.("shader-f16")&&t.push("shader-f16");let o;try{o=await n.requestDevice(t.length?{requiredLimits:e,requiredFeatures:t}:{requiredLimits:e})}catch(c){if(!t.length)throw c;console.warn?.("WebGPU optional features rejected; retrying without optional features",c),o=await n.requestDevice({requiredLimits:e})}_r=null;const r={device:o,adapter:n,info:{},limits:o.limits,isFallback:!!n.isFallbackAdapter,lossInfo:null,hasDp4a:!!navigator.gpu?.wgslLanguageFeatures?.has?.("packed_4x8_integer_dot_product"),hasSubgroups:!!o.features?.has?.("subgroups"),hasF16:!!o.features?.has?.("shader-f16")};o.lost.then(c=>{if(r.lossInfo=c??{reason:"unknown",message:"WebGPU device lost without details"},c?.reason!=="destroyed"){_r=r.lossInfo;for(const f of ai.splice(0))f()}c?.reason!=="destroyed"&&(Nr=null)});let s={};try{s=n.info??(n.requestAdapterInfo?await n.requestAdapterInfo():{})}catch{}return r.info=s,r}catch(n){return console.warn?.("WebGPU device acquisition failed",n),null}}const ii=4*2**20;function $i(n){return n instanceof Uint8Array?n:ArrayBuffer.isView(n)?new Uint8Array(n.buffer,n.byteOffset,n.byteLength):new Uint8Array(n)}function io(n,e,t,o=0,r=ii){const s=$i(t);if(!s.byteLength)return 0;const c=Math.max(4,Math.floor(r/4)*4);let f=0;for(let i=0;i<s.byteLength;i+=c){const l=Math.min(c,s.byteLength-i);if(l%4===0)n.queue.writeBuffer(e,o+i,s,i,l);else{const a=new Uint8Array(Math.ceil(l/4)*4);a.set(s.subarray(i,i+l)),n.queue.writeBuffer(e,o+i,a,0,a.byteLength)}n.queue.submit([]),f++}return f}var Zi=`// Brute-force descriptor nearest neighbours (WebGPU backend of crates/matching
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
`,va=`// Exact integer DP4A (\`dot4U8Packed\`) brute-force descriptor matcher for stored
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
`,Ji=`enable f16;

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
`;const Pa=34028234663852886e22,dr=Math.fround;function Qi(n,e){const t=Math.floor(n.length/e),o=new Float32Array(t);for(let r=0;r<t;r++){let s=0;const c=r*e;for(let f=0;f<e;f++)s=dr(s+dr(n[c+f]*n[c+f]));o[r]=s}return o}function Sa(n,e,t){const o=n.best.length,r=new Uint8Array(o),s=new Float32Array(o);for(let c=0;c<o;c++){const f=Math.max(0,dr(e[c]+n.s1[c])),i=Math.max(0,dr(e[c]+n.s2[c]));f<dr(t*i)&&(r[c]=1,s[c]=dr(Math.sqrt(f)))}return{ok:r,dist:s}}function ns({rows:n,cols:e,normsA:t,normsB:o,ratioThreshold:r,crossCheck:s}){const c=dr(dr(r)*dr(r)),f=Sa(n,t,c);let i=null;if(s){if(!e)throw new Error("selectMatches: crossCheck needs column top-2");i=Sa(e,o,c)}const l=[];for(let a=0;a<n.best.length;a++){if(!f.ok[a])continue;const u=n.best[a];i&&!(i.ok[u]&&e.best[u]===a)||l.push({ia:a,ib:u,dist:f.dist[a]})}return{matches:l,count:l.length}}const si=512;function es(n){if(!(n instanceof Uint8Array))return n;const e=new Float32Array(n.length),t=1/si;for(let o=0;o<n.length;o++)e[o]=n[o]*t;return e}const ci=Object.freeze({tileA:64,tileB:64,workgroup:"16×16",microTile:"4×4",kChunk:16}),xo=2**33,Aa=16,$e=16,nr=256,oo=256,ts=8,Or=1/(512*512),ka=2147483647,Fo=256,Ia=16,ca=4096,rs=2,jr=16,Dr=ca*$e,Bo=jr+Dr,os=`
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
`,Ma=new WeakMap;async function as(n){const{device:e}=n,t=Ma.get(e);if(t)return{pipes:t,err:null};e.pushErrorScope("validation");const o=e.createShaderModule({code:Zi}),r={nn2:e.createComputePipeline({layout:"auto",compute:{module:o,entryPoint:"nn2Tile"}}),nn2U8:e.createComputePipeline({layout:"auto",compute:{module:o,entryPoint:"nn2TileU8"}}),unpackU8:e.createComputePipeline({layout:"auto",compute:{module:o,entryPoint:"unpackU8A"}}),reduce:e.createComputePipeline({layout:"auto",compute:{module:o,entryPoint:"colReduce"}}),selectF32:e.createComputePipeline({layout:"auto",compute:{module:o,entryPoint:"selectMutualMatchesF32"}}),computeNormsU8:null,dp4a:null,dp4aSg:null,reduceInt:null,selectInt:null,nn2F16:null},s=await e.popErrorScope();if(s)return{pipes:null,err:s.message};if(n.hasDp4a){e.pushErrorScope("validation");try{const f=e.createShaderModule({code:va}),i=e.createComputePipeline({layout:"auto",compute:{module:f,entryPoint:"computeNormsU8"}}),l=e.createComputePipeline({layout:"auto",compute:{module:f,entryPoint:"nn2TileDp4a"}}),a=e.createComputePipeline({layout:"auto",compute:{module:f,entryPoint:"colReduceInt"}}),u=e.createComputePipeline({layout:"auto",compute:{module:f,entryPoint:"selectMutualMatches"}}),d=await e.popErrorScope();d?console.warn?.("DP4A shader validation failed; falling back to F16/FP32",d.message):(r.computeNormsU8=i,r.dp4a=l,r.reduceInt=a,r.selectInt=u)}catch(f){await e.popErrorScope().catch(()=>{}),console.warn?.("DP4A pipeline creation failed; falling back to F16/FP32",f)}}const c=n.info?.subgroupMinSize??n.limits?.minSubgroupSize??0;if(r.dp4a&&n.hasSubgroups&&typeof c=="number"&&c>=16){e.pushErrorScope("validation");try{const f=`enable subgroups;
${va}
${os}`,i=e.createShaderModule({code:f}),l=e.createComputePipeline({layout:"auto",compute:{module:i,entryPoint:"nn2TileDp4aSg"}}),a=await e.popErrorScope();a?console.warn?.("Subgroup DP4A pipeline failed; using portable DP4A",a.message):r.dp4aSg=l}catch(f){await e.popErrorScope().catch(()=>{}),console.warn?.("Subgroup DP4A pipeline creation failed; using portable DP4A",f)}}if(!r.dp4a&&n.hasF16){e.pushErrorScope("validation");try{const f=e.createShaderModule({code:Ji}),i=e.createComputePipeline({layout:"auto",compute:{module:f,entryPoint:"nn2TileF16"}}),l=await e.popErrorScope();l?console.warn?.("F16 shader validation failed; falling back to FP32",l.message):r.nn2F16=i}catch(f){await e.popErrorScope().catch(()=>{}),console.warn?.("F16 pipeline creation failed; falling back to FP32",f)}}return Ma.set(e,r),{pipes:r,err:null}}function is(){const n=Array.from({length:ts},()=>({rowOut:null,rowCap:0,colPart:null,partCap:0,colOut:null,colCap:0,readBuf:null,readCap:0,paramBuf:null,paramCap:0,dead:!1}));return{slots:n,free:[...n],waiters:[]}}function ui(n){n.rowOut&&n.rowOut.destroy(),n.colPart&&n.colPart.destroy(),n.colOut&&n.colOut.destroy(),n.readBuf&&n.readBuf.destroy(),n.paramBuf&&n.paramBuf.destroy(),n.rowOut=null,n.rowCap=0,n.colPart=null,n.partCap=0,n.colOut=null,n.colCap=0,n.readBuf=null,n.readCap=0,n.paramBuf=null,n.paramCap=0}function ss(){return{rowOut:null,rowCap:0,colPart:null,partCap:0,colOut:null,colCap:0,paramBuf:null,paramCap:0,selectParamBuf:null,selectParamCap:0,headerBuf:null,headerCap:0,compactBuf:null,compactCap:0,stagingBuf:null,stagingCap:0}}function li(n){n&&(n.rowOut&&n.rowOut.destroy(),n.colPart&&n.colPart.destroy(),n.colOut&&n.colOut.destroy(),n.paramBuf&&n.paramBuf.destroy(),n.selectParamBuf&&n.selectParamBuf.destroy(),n.headerBuf&&n.headerBuf.destroy(),n.compactBuf&&n.compactBuf.destroy(),n.stagingBuf&&n.stagingBuf.destroy(),n.rowOut=null,n.rowCap=0,n.colPart=null,n.partCap=0,n.colOut=null,n.colCap=0,n.paramBuf=null,n.paramCap=0,n.selectParamBuf=null,n.selectParamCap=0,n.headerBuf=null,n.headerCap=0,n.compactBuf=null,n.compactCap=0,n.stagingBuf=null,n.stagingCap=0)}function cs(){const n=Array.from({length:rs},()=>ss());return{slots:n,free:[...n],waiters:[]}}function us(n){const e=n.batchScratchPool;return e.free.length>0?e.free.pop():new Promise(t=>e.waiters.push(t))}function ls(n,e){if(!e||!n.batchScratchPool)return;const t=n.batchScratchPool;t.waiters.length>0?t.waiters.shift()(e):t.free.push(e)}function fs(n){const e=n.scratchPool;return e.free.length>0?e.free.pop():new Promise(t=>e.waiters.push(t))}function Go(n,e){e.dead&&(ui(e),e.dead=!1);const t=n.scratchPool;t.waiters.length>0?t.waiters.shift()(e):t.free.push(e)}function ua(n,e){return n instanceof Uint8Array&&(n.byteLength&3)===0&&(e&3)===0}function ds(n,e){const t=Math.floor(n.length/e),o=new Float32Array(t);for(let r=0;r<t;r++){let s=0;const c=r*e;for(let f=0;f<e;f++){const i=n[c+f];s+=i*i}o[r]=s*Or}return o}let dt=null;function ms(){return{calls:0,uploads:0,uploadBytes:0,hits:0,misses:0,evictions:0,peakBytes:0,gpuMs:0,selectMs:0}}function ps(n){const e=n.info??{};return`${[...new Set([e.vendor,e.architecture||e.description].filter(Boolean))].join(" ")||"unknown adapter"}${n.isFallback?" [software adapter]":""}`}async function gs({runId:n,cacheBudgetBytes:e}){const t=await Hi();if(!t)return{ok:!1,reason:"no WebGPU adapter"};const{device:o}=t,{pipes:r,err:s}=await as(t);if(s||!r)return{ok:!1,reason:`shader/pipeline: ${s}`};dt&&fi(dt);const c=o.limits,f=Math.max(16*2**20,Math.min(e,c.maxBufferSize??1/0));return dt={runId:n,device:o,state:t,pipes:r,entries:new Map,bytes:0,budgetBytes:f,stats:ms(),seq:0,settledSeq:0,stagedBytes:0,gate:null,scratchPool:is(),batchScratchPool:cs(),normParamBuf:null},{ok:!0,adapter:ps(t),budgetBytes:f,geometry:ci,macPerDispatch:xo,capabilities:{dp4a:!!r.dp4a,subgroups:!!r.dp4aSg,f16:!!r.nn2F16},limits:{maxStorageBufferBindingSize:c.maxStorageBufferBindingSize,maxComputeWorkgroupStorageSize:c.maxComputeWorkgroupStorageSize}}}function ys(){return dt?.device??null}function bs({runId:n,id:e}){const t=dt;if(!t||t.runId!==n||e==null)return null;const o=t.entries.get(e);return!o||o.evicted||o.destroyed||!o.buf?null:{descBuf:o.buf,n:o.n,isU8:!!o.isU8,dim:o.dim}}function hs({runId:n}){if(!dt||dt.runId!==n)return null;const e={...dt.stats,cachedAtEnd:dt.entries.size};return fi(dt),dt=null,e}function fi(n){for(const e of n.entries.values())e.evicted=!0,qr(e);if(n.entries.clear(),n.bytes=0,n.scratchPool){for(const e of n.scratchPool.slots)ui(e);for(n.scratchPool.free.length=0;n.scratchPool.waiters.length>0;)n.scratchPool.waiters.shift()(null)}if(n.batchScratchPool){for(const e of n.batchScratchPool.slots)li(e);for(n.batchScratchPool.free.length=0;n.batchScratchPool.waiters.length>0;)n.batchScratchPool.waiters.shift()(null)}n.normParamBuf&&(n.normParamBuf.destroy(),n.normParamBuf=null)}function di(n){n.destroyed||(n.destroyed=!0,n.buf.destroy(),n.normBuf.destroy())}function vo(n){n&&n.refs++}function Po(n){n&&(n.refs--,n.refs<=0&&(n.evicted||n.ephemeral)&&di(n))}function qr(n){n.refs<=0&&di(n)}function ws(n,e,t,o,{ephemeral:r=!1}={}){const{device:s,pipes:c}=n,f=ua(e,t),i=!!(f&&c.dp4a&&c.computeNormsU8&&t<=Fo),l=Math.floor(e.length/t),a=l*t,u=Math.max($e,f?a:a*4),d=Math.max($e,l*4),h=GPUBufferUsage;s.pushErrorScope("out-of-memory"),s.pushErrorScope("validation");let g,p,y=null;try{g=s.createBuffer({size:u,usage:h.STORAGE|h.COPY_DST}),p=s.createBuffer({size:d,usage:h.STORAGE|h.COPY_DST|(i?h.COPY_SRC:0)}),i&&l>0&&(y=s.createBuffer({size:32,usage:h.UNIFORM|h.COPY_DST}))}finally{const b=s.popErrorScope(),B=s.popErrorScope();o&&o.push(b,B)}let m=null;if(f){if(l){const b=e.subarray(0,a);n.seq+=io(s,g,b),n.stagedBytes+=b.byteLength}if(i){if(l>0){n.normParamBuf||(n.normParamBuf=s.createBuffer({size:32,usage:h.UNIFORM|h.COPY_DST}));const b=t/4,B=new Uint32Array([l,0,b,0,0,0,0,0]);s.queue.writeBuffer(n.normParamBuf,0,B),n.stagedBytes+=B.byteLength;const w=s.createBindGroup({layout:c.computeNormsU8.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:n.normParamBuf,offset:0,size:32}},{binding:1,resource:{buffer:g}},{binding:7,resource:{buffer:p}}]}),P=s.createCommandEncoder(),A=P.beginComputePass();A.setPipeline(c.computeNormsU8),A.setBindGroup(0,w),A.dispatchWorkgroups(Math.ceil(l/64)),A.end(),s.queue.submit([P.finish()]),n.seq++}y&&(y.destroy(),y=null)}else m=ds(e,t),l&&(n.seq+=io(s,p,m),n.stagedBytes+=m.byteLength)}else{const b=es(e);if(l){const B=b.subarray(0,a);n.seq+=io(s,g,B),n.stagedBytes+=B.byteLength}m=Qi(b,t),l&&(n.seq+=io(s,p,m),n.stagedBytes+=m.byteLength)}return{buf:g,normBuf:p,norms:m,n:l,dim:t,isU8:f,normIsU32:i,bytes:u+d,refs:0,evicted:!1,ephemeral:r,destroyed:!1}}function ir(n,e,t){return e!=null&&n.entries.get(e)?.dim===t}function Lr(n,e,t,o){return!ir(n,e,o)&&!t}function Rr(n,e,t,o){if(ir(n,e,o)||!t)return 0;const r=Math.floor(t.length/o);return ua(t,o)?!!(n.pipes.dp4a&&n.pipes.computeNormsU8&&o<=Fo)?r*o+32:r*(o+4):r*(o+1)*4}function xs(n,e,t,o,r,s){let c=Rr(n,e,t,s);return e!=null&&o===e&&t||(c+=Rr(n,o,r,s)),c}async function la(n,e){const{device:t}=n;let o=e();for(;n.gate||o>0&&o+n.stagedBytes>ii;){if(n.gate){if(await n.gate,dt!==n)throw new Error("GPU match run ended (call beginGpuMatchRun)");o=e();continue}let r;n.gate=new Promise(s=>r=s);try{if(n.seq>n.settledSeq||n.stagedBytes>0){const s=n.seq;await t.queue.onSubmittedWorkDone().catch(()=>{}),s>n.settledSeq&&(n.settledSeq=s),n.settledSeq===n.seq&&(n.stagedBytes=0)}}finally{n.gate=null,r()}if(dt!==n)throw new Error("GPU match run ended (call beginGpuMatchRun)");break}}function mr(n,e,t,o,r,s){if(e!=null&&n.entries.has(e)){const i=n.entries.get(e);if(i.dim===o)return n.entries.delete(e),n.entries.set(e,i),n.stats.hits++,{entry:i,ephemeral:!1};n.entries.delete(e),n.bytes-=i.bytes,i.evicted=!0,qr(i)}if(!t)return n.stats.misses++,{miss:!0};const c=e==null,f=ws(n,t,o,s,{ephemeral:c});if(n.stats.uploads++,n.stats.uploadBytes+=f.bytes,c)return{entry:f,ephemeral:!0};for(const[i,l]of n.entries){if(n.bytes+f.bytes<=n.budgetBytes)break;r.has(i)||(n.entries.delete(i),n.bytes-=l.bytes,l.evicted=!0,qr(l),n.stats.evictions++)}return n.entries.set(e,f),n.bytes+=f.bytes,n.stats.peakBytes=Math.max(n.stats.peakBytes,n.bytes),{entry:f,ephemeral:!1}}function Kt(n,e){const t=e!=null?n.entries.get(e):null;t&&(n.entries.delete(e),n.bytes-=t.bytes,t.evicted=!0,qr(t))}function fa(n,e,t){if(!(e>0)||e%Aa!==0)throw new Error(`descriptor width ${e} is not a multiple of ${Aa} — GPU kernel needs it`);const o=n.device.limits,r=Math.min(o.maxStorageBufferBindingSize??1/0,o.maxBufferSize??1/0);for(const s of t){if(!s)continue;const c=ua(s,e)?1:4,f=Math.floor(s.length/e)*e*c;if(f>r)throw new Error(`descriptor buffer ${Math.round(f/2**20)} MB exceeds GPU binding limit ${Math.round(r/2**20)} MB`)}return r}async function So(n,e){const t=e.n,o=Math.max($e,t*4),r=GPUBufferUsage,s=n.createBuffer({size:o,usage:r.STORAGE|r.COPY_DST});if(t===0)return s;if(e.norms)return n.queue.writeBuffer(s,0,e.norms),s;const c=t*4,f=n.createBuffer({size:c,usage:r.COPY_DST|r.MAP_READ}),i=n.createCommandEncoder();i.copyBufferToBuffer(e.normBuf,0,f,0,c);const l=i.finish();n.queue.submit([l]);try{await f.mapAsync(GPUMapMode.READ,0,c);const a=new Uint32Array(f.getMappedRange(0,c)),u=new Float32Array(t);for(let d=0;d<t;d++)u[d]=a[d]*Or;e.norms=u,n.queue.writeBuffer(s,0,u)}finally{f.unmap(),f.destroy()}return s}async function Bs({runId:n,id:e,desc:t,dim:o}){const r=dt;if(!r||r.runId!==n)throw new Error("GPU match run not started (call beginGpuMatchRun)");if(e==null)return{ok:!1,reason:"missing cache id"};if(fa(r,o,[t]),ir(r,e,o)){const l=r.entries.get(e);return r.entries.delete(e),r.entries.set(e,l),r.stats.hits++,{ok:!0,n:l.n,dim:o,bytes:l.bytes,isU8:l.isU8,cached:!0}}if(!t)return{ok:!1,reason:"missing descriptors"};if(await la(r,()=>Rr(r,e,t,o)),ir(r,e,o)){const l=r.entries.get(e);return r.entries.delete(e),r.entries.set(e,l),r.stats.hits++,{ok:!0,n:l.n,dim:o,bytes:l.bytes,isU8:l.isU8,cached:!0}}const s=[],f=mr(r,e,t,o,new Set([e]),s);if(s.length>0){const a=(await Promise.all(s)).find(Boolean);if(a)throw Kt(r,e),new Error(`GPU descriptor upload failed: ${a.message??a}${await pr()}`)}const i=f.entry;return{ok:!0,n:i.n,dim:o,bytes:i.bytes,isU8:i.isU8,cached:!0}}async function vs({runId:n,id:e,descU32Buf:t,n:o,dim:r}){const s=dt;if(!s||s.runId!==n)throw new Error("GPU match run not started (call beginGpuMatchRun)");if(e==null||!t)return{ok:!1,reason:"missing cache id or buffer"};const{device:c,pipes:f}=s;if(!!!(f.dp4a&&f.computeNormsU8&&r<=Fo))return{ok:!1,reason:"DP4A norm kernel unavailable"};const l=Math.max(0,Math.floor(o)),a=Math.max($e,l*r),u=Math.max($e,l*4),d=GPUBufferUsage,h=c.createBuffer({size:u,usage:d.STORAGE|d.COPY_DST|d.COPY_SRC});if(l>0){s.normParamBuf||(s.normParamBuf=c.createBuffer({size:32,usage:d.UNIFORM|d.COPY_DST}));const y=r/4;c.queue.writeBuffer(s.normParamBuf,0,new Uint32Array([l,0,y,0,0,0,0,0]));const m=c.createBindGroup({layout:f.computeNormsU8.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:s.normParamBuf,offset:0,size:32}},{binding:1,resource:{buffer:t}},{binding:7,resource:{buffer:h}}]}),b=c.createCommandEncoder(),B=b.beginComputePass();B.setPipeline(f.computeNormsU8),B.setBindGroup(0,m),B.dispatchWorkgroups(Math.ceil(l/64)),B.end(),c.queue.submit([b.finish()]),s.seq++}const g={buf:t,normBuf:h,norms:null,n:l,dim:r,isU8:!0,normIsU32:!0,bytes:a+u,refs:0,evicted:!1,ephemeral:!1,destroyed:!1},p=s.entries.get(e);p&&(s.entries.delete(e),s.bytes-=p.bytes,p.evicted=!0,qr(p));for(const[y,m]of s.entries){if(s.bytes+g.bytes<=s.budgetBytes)break;s.entries.delete(y),s.bytes-=m.bytes,m.evicted=!0,qr(m),s.stats.evictions++}return s.entries.set(e,g),s.bytes+=g.bytes,s.stats.uploads++,s.stats.uploadBytes+=g.bytes,s.stats.peakBytes=Math.max(s.stats.peakBytes,s.bytes),{ok:!0,n:l,dim:r,bytes:g.bytes,isU8:!0,cached:!0}}function mi(n,e,t,o){const r=!!(n.dp4a&&e.isU8&&t.isU8&&e.normIsU32&&t.normIsU32&&o<=Fo),s=!!(!r&&n.nn2F16&&e.isU8&&t.isU8),c=!!(!r&&!s&&e.isU8&&t.isU8),f=e.isU8!==t.isU8;return{useDp4a:r,useF16:s,useU8F32:c,mixedMode:f}}function pi(n,e,t,o,r,s,c,f,i){n.setUint32(e+0,t,!0),n.setUint32(e+4,o,!0),n.setUint32(e+8,r,!0),n.setUint32(e+12,s,!0),n.setUint32(e+16,c,!0),n.setUint32(e+20,f?1:0,!0),n.setUint32(e+24,i?1:0,!0),n.setUint32(e+28,0,!0)}function Ps(n,e,t,o,r,s){const c=Math.fround(Math.fround(s)*Math.fround(s));n.setUint32(e+0,t,!0),n.setUint32(e+4,o,!0),n.setUint32(e+8,r?1:0,!0),n.setUint32(e+12,ca,!0),n.setFloat32(e+16,c,!0),n.setFloat32(e+20,Or,!0),n.setUint32(e+24,0,!0),n.setUint32(e+28,0,!0)}async function gi(n,e,t,o,r,s,c,f,i=[],l=null){const{device:a,pipes:u}=n,d=a.limits,h=Math.min(d.maxStorageBufferBindingSize??1/0,d.maxBufferSize??1/0),g=e.n,p=t.n;if(!g||!p){if(l&&l(),i.length>0){const ae=(await Promise.all(i)).find(Boolean);if(ae)throw Kt(n,o),Kt(n,r),new Error(`GPU buffer allocation failed: ${ae.message??ae}${await pr()}`)}return{matches:[],count:0,nA:g,nB:p,gpuMs:0,selectMs:0,chunks:0}}let y=fs(n);if(y&&typeof y.then=="function"&&(y=await y,!y||dt!==n))throw l&&l(),new Error("GPU match run ended (call beginGpuMatchRun)");const m=!!f,b=s/4,B=Math.ceil(g/64),w=64*p*s;let P=Math.max(1,Math.min(B,Math.floor(xo/w),d.maxComputeWorkgroupsPerDimension??65535));m&&(P=Math.max(1,Math.min(P,Math.floor(h/(p*$e)))));const A=Math.ceil(B/P),{useDp4a:S,useF16:E,useU8F32:T,mixedMode:C}=mi(u,e,t,s),O=g*$e,x=m?p*$e:$e,M=m?P*p*$e:$e;if(O>h||M>h)throw l&&l(),Go(n,y),new Error(`top-2 buffers exceed GPU binding limit (${g}×${p} kp)`);const I=S&&!e.norms,k=S&&m&&!t.norms,U=O,v=m?x:0,_=U+v,j=I?g*4:0,F=_+j,N=k?p*4:0,G=F+N,q=A*nr,L=[];let D=e.normBuf,z=t.normBuf;C&&e.isU8&&e.normIsU32&&(D=await So(a,e),L.push(D)),C&&t.isU8&&t.normIsU32&&(z=await So(a,t),L.push(z));const R=y.rowCap<O||y.partCap<M||y.colCap<x||y.readCap<G||y.paramCap<q,V=GPUBufferUsage;let $=e.buf,Y=t.buf,W=null;(R||C)&&(a.pushErrorScope("out-of-memory"),a.pushErrorScope("validation"));try{if(y.rowCap<O&&(y.rowOut&&y.rowOut.destroy(),y.rowOut=a.createBuffer({size:O,usage:V.STORAGE|V.COPY_SRC}),y.rowCap=O),y.partCap<M&&(y.colPart&&y.colPart.destroy(),y.colPart=a.createBuffer({size:M,usage:V.STORAGE}),y.partCap=M),y.colCap<x&&(y.colOut&&y.colOut.destroy(),y.colOut=a.createBuffer({size:x,usage:V.STORAGE|V.COPY_SRC}),y.colCap=x),y.readCap<G&&(y.readBuf&&y.readBuf.destroy(),y.readBuf=a.createBuffer({size:G,usage:V.COPY_DST|V.MAP_READ}),y.readCap=G),y.paramCap<q&&(y.paramBuf&&y.paramBuf.destroy(),y.paramBuf=a.createBuffer({size:q,usage:V.UNIFORM|V.COPY_DST}),y.paramCap=q),C){const _n=e.isU8,ae=_n?e:t,Yn=Math.max($e,ae.n*s*4);if(Yn>h){for(const je of L)je.destroy();throw l&&l(),Go(n,y),new Error(`mixed descriptor buffer exceeds GPU binding limit (${ae.n}×${s})`)}const pe=a.createBuffer({size:Yn,usage:V.STORAGE});L.push(pe);const Jn=_n?y.paramBuf:a.createBuffer({size:32,usage:V.UNIFORM|V.COPY_DST});if(!_n){L.push(Jn);const je=new Uint32Array([ae.n,0,b,0,0,0,0,0]);a.queue.writeBuffer(Jn,0,je),n.stagedBytes+=je.byteLength}W={bgUnpack:a.createBindGroup({layout:u.unpackU8.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:Jn,offset:0,size:32}},{binding:8,resource:{buffer:ae.buf}},{binding:10,resource:{buffer:pe}}]}),workgroups:Math.ceil(ae.n*b/64)},_n?$=pe:Y=pe}}finally{(R||C)&&i.push(a.popErrorScope(),a.popErrorScope())}const{rowOut:X,colPart:H,colOut:J,readBuf:rn,paramBuf:K}=y,on=new ArrayBuffer(q),tn=new DataView(on);for(let _n=0;_n<A;_n++){const ae=_n*P;pi(tn,_n*nr,g,p,b,ae,Math.min(P,B-ae),m,_n===0)}a.queue.writeBuffer(K,0,on),n.stagedBytes+=q;const sn=S?u.dp4aSg||u.dp4a:E?u.nn2F16:T?u.nn2U8:u.nn2,bn=S?u.reduceInt:u.reduce,Sn=T?8:1,In=T?9:2,Q=performance.now();for(let _n=0;_n<A;_n++){const ae=Math.min(P,B-_n*P),Yn={buffer:K,offset:_n*nr,size:32},pe=a.createBindGroup({layout:sn.getBindGroupLayout(0),entries:[{binding:0,resource:Yn},{binding:Sn,resource:{buffer:$}},{binding:In,resource:{buffer:Y}},{binding:3,resource:{buffer:D}},{binding:4,resource:{buffer:z}},{binding:5,resource:{buffer:X}},{binding:6,resource:{buffer:H}}]}),Jn=a.createCommandEncoder(),Cn=Jn.beginComputePass();if(_n===0&&W&&(Cn.setPipeline(u.unpackU8),Cn.setBindGroup(0,W.bgUnpack),Cn.dispatchWorkgroups(W.workgroups)),Cn.setPipeline(sn),Cn.setBindGroup(0,pe),Cn.dispatchWorkgroups(ae),m){const je=a.createBindGroup({layout:bn.getBindGroupLayout(0),entries:S?[{binding:0,resource:Yn},{binding:8,resource:{buffer:H}},{binding:9,resource:{buffer:J}}]:[{binding:0,resource:Yn},{binding:6,resource:{buffer:H}},{binding:7,resource:{buffer:J}}]});Cn.setPipeline(bn),Cn.setBindGroup(0,je),Cn.dispatchWorkgroups(Math.ceil(p/64))}Cn.end(),_n===A-1&&(Jn.copyBufferToBuffer(X,0,rn,0,O),m&&Jn.copyBufferToBuffer(J,0,rn,U,v),I&&Jn.copyBufferToBuffer(e.normBuf,0,rn,_,j),k&&Jn.copyBufferToBuffer(t.normBuf,0,rn,F,N)),a.queue.submit([Jn.finish()]),n.seq++}const Z=n.seq,nn=()=>{for(const _n of L)_n.destroy();L.length=0,l&&l(),Go(n,y)};if(i.length>0){let _n;try{_n=(await Promise.all(i)).find(Boolean)}catch(ae){_n=ae}if(_n)throw y.dead=!0,nn(),Kt(n,o),Kt(n,r),new Error(`GPU match failed: ${_n.message??_n}${await pr()}`)}try{await rn.mapAsync(GPUMapMode.READ,0,G)}catch(_n){throw y.dead=!0,nn(),Kt(n,o),Kt(n,r),new Error(`GPU match readback failed: ${_n?.message??_n}${await pr()}`,{cause:_n})}Z>n.settledSeq&&(n.settledSeq=Z),n.settledSeq===n.seq&&(n.stagedBytes=0);const fn=performance.now()-Q,xn=(_n,ae,Yn,pe)=>{const Jn={best:new Uint32Array(_n),s1:new Float32Array(_n),s2:new Float32Array(_n)};for(let Cn=0;Cn<_n;Cn++){const je=(ae+Cn)*4;Jn.best[Cn]=Yn[je],Jn.s1[Cn]=pe[je+1],Jn.s2[Cn]=pe[je+2]}return Jn},Gn=(_n,ae,Yn,pe)=>{const Jn={best:new Uint32Array(_n),s1:new Float32Array(_n),s2:new Float32Array(_n)};for(let Cn=0;Cn<_n;Cn++){const je=(ae+Cn)*4;Jn.best[Cn]=Yn[je];const Ae=pe[je+1],mt=pe[je+2];Jn.s1[Cn]=Ae===ka?Pa:Math.fround(Ae*Or),Jn.s2[Cn]=mt===ka?Pa:Math.fround(mt*Or)}return Jn};let Vn,ue,Se=e.norms,Hn=t.norms;try{const _n=rn.getMappedRange(0,G),ae=new Uint32Array(_n);if(S){const Yn=new Int32Array(_n);if(Vn=Gn(g,0,ae,Yn),ue=m?Gn(p,g,ae,Yn):null,I){const pe=new Float32Array(g),Jn=_>>2;for(let Cn=0;Cn<g;Cn++)pe[Cn]=ae[Jn+Cn]*Or;e.norms=pe,Se=pe}if(k){const pe=new Float32Array(p),Jn=F>>2;for(let Cn=0;Cn<p;Cn++)pe[Cn]=ae[Jn+Cn]*Or;t.norms=pe,Hn=pe}}else{const Yn=new Float32Array(_n);Vn=xn(g,0,ae,Yn),ue=m?xn(p,g,ae,Yn):null}}finally{rn.unmap(),nn()}const Ze=performance.now(),Ee=ns({rows:Vn,cols:ue,normsA:Se,normsB:Hn,ratioThreshold:c,crossCheck:m}),Re=performance.now()-Ze;return n.stats.calls++,n.stats.gpuMs+=fn,n.stats.selectMs+=Re,{...Ee,nA:g,nB:p,gpuMs:fn,selectMs:Re,chunks:A}}async function Ss({runId:n,idA:e,idB:t,descA:o,descB:r,dim:s,ratioThreshold:c,crossCheck:f}){const i=dt;if(!i||i.runId!==n)throw new Error("GPU match run not started (call beginGpuMatchRun)");fa(i,s,[o,r]),await la(i,()=>xs(i,e,o,t,r,s));const l=[],a=new Set([e,t].filter(y=>y!=null));if(Lr(i,e,o,s)||Lr(i,t,r,s)){const y=Lr(i,e,o,s),m=Lr(i,t,r,s);if(!y)if(ir(i,e,s)){const B=i.entries.get(e);i.entries.delete(e),i.entries.set(e,B),i.stats.hits++}else e!=null&&o&&mr(i,e,o,s,a,l);if(!m&&!(e!=null&&t===e))if(ir(i,t,s)){const B=i.entries.get(t);i.entries.delete(t),i.entries.set(t,B),i.stats.hits++}else t!=null&&r&&mr(i,t,r,s,a,l);if(l.length>0){const w=(await Promise.all(l)).find(Boolean);if(w)throw y||Kt(i,e),m||Kt(i,t),new Error(`GPU buffer allocation failed: ${w.message??w}${await pr()}`)}y&&i.stats.misses++,m&&!(e!=null&&t===e)&&i.stats.misses++;const b=[];return y&&e!=null&&b.push(e),m&&t!=null&&t!==e&&b.push(t),{needs:b}}const u=mr(i,e,o,s,a,l),d=mr(i,t,r,s,a,l),h=u.entry,g=d.entry;return vo(h),vo(g),gi(i,h,g,e,t,s,c,f,l,()=>{Po(h),Po(g)})}function As(n,e,t,o,r,s,c){const{device:f}=n,i=GPUBufferUsage,l=Math.max(nr,s*nr),a=Math.max(nr,c*nr),u=Math.max(oo,c*oo),d=Math.max($e,c*Dr),h=Math.max($e,c*Bo),g=Math.max($e,t),p=Math.max($e,o),y=Math.max($e,r);return e.rowCap<g&&(e.rowOut&&e.rowOut.destroy(),e.rowOut=f.createBuffer({size:g,usage:i.STORAGE|i.COPY_SRC}),e.rowCap=g),e.partCap<p&&(e.colPart&&e.colPart.destroy(),e.colPart=f.createBuffer({size:p,usage:i.STORAGE}),e.partCap=p),e.colCap<y&&(e.colOut&&e.colOut.destroy(),e.colOut=f.createBuffer({size:y,usage:i.STORAGE|i.COPY_SRC}),e.colCap=y),e.paramCap<l&&(e.paramBuf&&e.paramBuf.destroy(),e.paramBuf=f.createBuffer({size:l,usage:i.UNIFORM|i.COPY_DST}),e.paramCap=l),e.selectParamCap<a&&(e.selectParamBuf&&e.selectParamBuf.destroy(),e.selectParamBuf=f.createBuffer({size:a,usage:i.UNIFORM|i.COPY_DST}),e.selectParamCap=a),e.headerCap<u&&(e.headerBuf&&e.headerBuf.destroy(),e.headerBuf=f.createBuffer({size:u,usage:i.STORAGE|i.COPY_DST|i.COPY_SRC}),e.headerCap=u),e.compactCap<d&&(e.compactBuf&&e.compactBuf.destroy(),e.compactBuf=f.createBuffer({size:d,usage:i.STORAGE|i.COPY_SRC}),e.compactCap=d),e.stagingCap<h&&(e.stagingBuf&&e.stagingBuf.destroy(),e.stagingBuf=f.createBuffer({size:h,usage:i.COPY_DST|i.MAP_READ}),e.stagingCap=h),{paramBytes:l,selectParamBytes:a,stagingBytes:c*Bo}}async function ks({runId:n,pairs:e}){const t=dt;if(!t||t.runId!==n)throw new Error("GPU match run not started (call beginGpuMatchRun)");if(!e||e.length===0)return{needs:[],results:[]};for(const s of e)fa(t,s.dim,[s.descA,s.descB]);await la(t,()=>{const s=new Set;let c=0;for(const f of e)f.idA!=null?!s.has(f.idA)&&!ir(t,f.idA,f.dim)&&f.descA&&(s.add(f.idA),c+=Rr(t,f.idA,f.descA,f.dim)):f.descA&&(c+=Rr(t,null,f.descA,f.dim)),f.idB!=null?!s.has(f.idB)&&!ir(t,f.idB,f.dim)&&f.descB&&(s.add(f.idB),c+=Rr(t,f.idB,f.descB,f.dim)):f.descB&&(c+=Rr(t,null,f.descB,f.dim));return c});let r=us(t);if(r&&typeof r.then=="function"&&(r=await r,!r||dt!==t))throw new Error("GPU match run ended (call beginGpuMatchRun)");try{if(dt!==t)throw new Error("GPU match run ended (call beginGpuMatchRun)");return await Is(t,e,r)}finally{ls(t,r)}}async function Is(n,e,t){const{device:o,pipes:r}=n,s=o.limits,c=Math.min(s.maxStorageBufferBindingSize??1/0,s.maxBufferSize??1/0),f=new Set;for(const g of e)g.idA!=null&&f.add(g.idA),g.idB!=null&&f.add(g.idB);const i=[],l=new Map;for(const g of e){const{idA:p,idB:y,descA:m,descB:b,dim:B}=g;if(p!=null&&!l.has(p))if(ir(n,p,B)){const w=n.entries.get(p);n.entries.delete(p),n.entries.set(p,w),n.stats.hits++,l.set(p,B)}else m&&(mr(n,p,m,B,f,i),l.set(p,B));if(y!=null&&!l.has(y))if(ir(n,y,B)){const w=n.entries.get(y);n.entries.delete(y),n.entries.set(y,w),n.stats.hits++,l.set(y,B)}else b&&(mr(n,y,b,B,f,i),l.set(y,B))}const a=new Set;for(const g of e){const{idA:p,idB:y,descA:m,descB:b,dim:B}=g;Lr(n,p,m,B)&&p!=null&&a.add(p),Lr(n,y,b,B)&&y!=null&&a.add(y)}if(a.size>0){if(i.length>0){const p=(await Promise.all(i)).find(Boolean);if(p){for(const y of l.keys())Kt(n,y);throw new Error(`GPU buffer allocation failed: ${p.message??p}${await pr()}`)}}return n.stats.misses+=a.size,{needs:[...a],results:[]}}const u=e.map(g=>{const p=g.idA!=null&&l.has(g.idA)?{entry:n.entries.get(g.idA)}:mr(n,g.idA,g.descA,g.dim,f,i),y=g.idB!=null&&l.has(g.idB)?{entry:n.entries.get(g.idB)}:mr(n,g.idB,g.descB,g.dim,f,i);return vo(p.entry),vo(y.entry),{...g,A:p.entry,B:y.entry}}),d=()=>{for(const g of u)Po(g.A),Po(g.B)};if(i.length>0){const p=(await Promise.all(i)).find(Boolean);if(p){d();for(const y of f)Kt(n,y);throw new Error(`GPU buffer allocation failed: ${p.message??p}${await pr()}`)}}const h=new Array(u.length);try{for(let g=0;g<u.length;g+=Ia){const p=Math.min(u.length,g+Ia),y=u.slice(g,p),m=await Ms(n,y,c,t);for(let b=0;b<y.length;b++)h[g+b]=m[b]}}finally{d()}return{needs:[],results:h}}async function Ms(n,e,t,o){const{device:r,pipes:s}=n,c=r.limits,f=GPUBufferUsage,i=e.length,l=[],a=[];let u=0,d=0,h=0,g=0,p=0;for(let v=0;v<i;v++){const _=e[v],{A:j,B:F,dim:N,ratioThreshold:G,crossCheck:q}=_,L=j.n,D=F.n;if(!L||!D){a.push({active:!1,p:v,item:_,nA:L,nB:D});continue}p++;const z=!!q,R=N/4,V=Math.ceil(L/64),$=64*D*N;let Y=Math.max(1,Math.min(V,Math.floor(xo/$),c.maxComputeWorkgroupsPerDimension??65535));z&&(Y=Math.max(1,Math.min(Y,Math.floor(t/(D*$e)))));const W=Math.ceil(V/Y),X=L*$e,H=z?D*$e:$e,J=z?Y*D*$e:$e;if(X>t||J>t){for(const Z of l)Z.destroy();throw new Error(`top-2 buffers exceed GPU binding limit (${L}×${D} kp)`)}const{useDp4a:rn,useF16:K,useU8F32:on,mixedMode:tn}=mi(s,j,F,N);let sn=j.buf,bn=F.buf,Sn=j.normBuf,In=F.normBuf,Q=null;if(tn){j.isU8&&j.normIsU32&&(Sn=await So(r,j),l.push(Sn)),F.isU8&&F.normIsU32&&(In=await So(r,F),l.push(In));const Z=j.isU8,nn=Z?j:F,fn=Math.max($e,nn.n*N*4);if(fn>t){for(const Se of l)Se.destroy();throw new Error(`mixed descriptor buffer exceeds GPU binding limit (${nn.n}×${N})`)}const xn=r.createBuffer({size:fn,usage:f.STORAGE}),Gn=r.createBuffer({size:32,usage:f.UNIFORM|f.COPY_DST});l.push(xn,Gn);const Vn=new Uint32Array([nn.n,0,R,0,0,0,0,0]);r.queue.writeBuffer(Gn,0,Vn),n.stagedBytes+=Vn.byteLength,Q={bgUnpack:r.createBindGroup({layout:s.unpackU8.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:Gn,offset:0,size:32}},{binding:8,resource:{buffer:nn.buf}},{binding:10,resource:{buffer:xn}}]}),workgroups:Math.ceil(nn.n*R/64)},Z?sn=xn:bn=xn}u=Math.max(u,X),d=Math.max(d,J),h=Math.max(h,H),a.push({active:!0,p:v,item:_,nA:L,nB:D,dim:N,dim4:R,doCols:z,ratioThreshold:G,totalBlocks:V,blocksPerChunk:Y,nChunks:W,paramBaseSlot:g,useDp4a:rn,useF16:K,useU8F32:on,bufA:sn,bufB:bn,normBufA:Sn,normBufB:In,mixedUnpackPass:Q}),g+=W}if(p===0){for(const v of l)v.destroy();return a.map(v=>({pairs:new Uint32Array(0),distances:new Float32Array(0),count:0,nA:v.nA,nB:v.nB,gpuMs:0,overflowFallback:!1}))}r.pushErrorScope("out-of-memory"),r.pushErrorScope("validation");let y;try{y=As(n,o,u,d,h,g,i)}finally{const v=r.popErrorScope(),_=r.popErrorScope(),F=(await Promise.all([v,_])).find(Boolean);if(F){for(const N of l)N.destroy();throw li(o),new Error(`GPU batch buffer allocation failed: ${F.message??F}${await pr()}`)}}const{paramBytes:m,selectParamBytes:b,stagingBytes:B}=y,w=new ArrayBuffer(m),P=new DataView(w),A=new ArrayBuffer(b),S=new DataView(A);for(const v of a)if(v.active){for(let _=0;_<v.nChunks;_++){const j=_*v.blocksPerChunk;pi(P,(v.paramBaseSlot+_)*nr,v.nA,v.nB,v.dim4,j,Math.min(v.blocksPerChunk,v.totalBlocks-j),v.doCols,_===0)}Ps(S,v.p*nr,v.nA,v.nB,v.doCols,v.ratioThreshold)}r.queue.writeBuffer(o.paramBuf,0,w),r.queue.writeBuffer(o.selectParamBuf,0,A),n.stagedBytes+=m+b;const E=performance.now();let T=r.createCommandEncoder();for(const v of a)v.active&&T.clearBuffer(o.headerBuf,v.p*oo,jr);let C=T.beginComputePass(),O=0;for(const v of a){if(!v.active)continue;const _=v.useDp4a?s.dp4aSg||s.dp4a:v.useF16?s.nn2F16:v.useU8F32?s.nn2U8:s.nn2,j=v.useDp4a?s.reduceInt:s.reduce,F=v.useDp4a?s.selectInt:s.selectF32,N=v.useU8F32?8:1,G=v.useU8F32?9:2;for(let q=0;q<v.nChunks;q++){const L=Math.min(v.blocksPerChunk,v.totalBlocks-q*v.blocksPerChunk),D=L*64*v.nB*v.dim;O>0&&O+D>xo&&(C.end(),r.queue.submit([T.finish()]),n.seq++,T=r.createCommandEncoder(),C=T.beginComputePass(),O=0);const z={buffer:o.paramBuf,offset:(v.paramBaseSlot+q)*nr,size:32};q===0&&v.mixedUnpackPass&&(C.setPipeline(s.unpackU8),C.setBindGroup(0,v.mixedUnpackPass.bgUnpack),C.dispatchWorkgroups(v.mixedUnpackPass.workgroups));const R=r.createBindGroup({layout:_.getBindGroupLayout(0),entries:[{binding:0,resource:z},{binding:N,resource:{buffer:v.bufA}},{binding:G,resource:{buffer:v.bufB}},{binding:3,resource:{buffer:v.normBufA}},{binding:4,resource:{buffer:v.normBufB}},{binding:5,resource:{buffer:o.rowOut}},{binding:6,resource:{buffer:o.colPart}}]});if(C.setPipeline(_),C.setBindGroup(0,R),C.dispatchWorkgroups(L),v.doCols){const V=r.createBindGroup({layout:j.getBindGroupLayout(0),entries:v.useDp4a?[{binding:0,resource:z},{binding:8,resource:{buffer:o.colPart}},{binding:9,resource:{buffer:o.colOut}}]:[{binding:0,resource:z},{binding:6,resource:{buffer:o.colPart}},{binding:7,resource:{buffer:o.colOut}}]});C.setPipeline(j),C.setBindGroup(0,V),C.dispatchWorkgroups(Math.ceil(v.nB/64))}if(q===v.nChunks-1){const V={buffer:o.selectParamBuf,offset:v.p*nr,size:32},$={buffer:o.headerBuf,offset:v.p*oo,size:jr},Y={buffer:o.compactBuf,offset:v.p*Dr,size:Dr},W=r.createBindGroup({layout:F.getBindGroupLayout(0),entries:v.useDp4a?[{binding:10,resource:V},{binding:3,resource:{buffer:v.normBufA}},{binding:4,resource:{buffer:v.normBufB}},{binding:11,resource:{buffer:o.rowOut}},{binding:12,resource:{buffer:o.colOut}},{binding:13,resource:$},{binding:14,resource:Y}]:[{binding:11,resource:V},{binding:3,resource:{buffer:v.normBufA}},{binding:4,resource:{buffer:v.normBufB}},{binding:12,resource:{buffer:o.rowOut}},{binding:13,resource:{buffer:o.colOut}},{binding:14,resource:$},{binding:15,resource:Y}]});C.setPipeline(F),C.setBindGroup(0,W),C.dispatchWorkgroups(Math.ceil(v.nA/64))}O+=D}}C.end();for(const v of a){if(!v.active)continue;const _=v.p*Bo;T.copyBufferToBuffer(o.headerBuf,v.p*oo,o.stagingBuf,_,jr),T.copyBufferToBuffer(o.compactBuf,v.p*Dr,o.stagingBuf,_+jr,Dr)}r.queue.submit([T.finish()]);const x=++n.seq;try{await o.stagingBuf.mapAsync(GPUMapMode.READ,0,B)}catch(v){for(const _ of l)_.destroy();for(const _ of a)_.active&&(Kt(n,_.item.idA),Kt(n,_.item.idB));throw new Error(`GPU batch match readback failed: ${v?.message??v}${await pr()}`,{cause:v})}x>n.settledSeq&&(n.settledSeq=x),n.settledSeq===n.seq&&(n.stagedBytes=0);const M=performance.now()-E,I=M/p,k=new Array(i),U=[];try{const v=o.stagingBuf.getMappedRange(0,B),_=new Uint32Array(v),j=new Float32Array(v);for(const F of a){if(!F.active){k[F.p]={pairs:new Uint32Array(0),distances:new Float32Array(0),count:0,nA:F.nA,nB:F.nB,gpuMs:0,overflowFallback:!1};continue}const N=F.p*Bo>>2,G=_[N];if(G>ca){U.push(F.p);continue}const q=N+(jr>>2),L=G;if(L===0){k[F.p]={pairs:new Uint32Array(0),distances:new Float32Array(0),count:0,nA:F.nA,nB:F.nB,gpuMs:I,overflowFallback:!1};continue}const D=new Int32Array(L);let z=!0,R=-1;for(let Y=0;Y<L;Y++){D[Y]=Y;const W=_[q+Y*4];W<R&&(z=!1),R=W}z||D.sort((Y,W)=>_[q+Y*4]-_[q+W*4]);const V=new Uint32Array(L*2),$=new Float32Array(L);for(let Y=0;Y<L;Y++){const W=q+D[Y]*4;V[Y*2]=_[W],V[Y*2+1]=_[W+1],$[Y]=j[W+2]}k[F.p]={pairs:V,distances:$,count:L,nA:F.nA,nB:F.nB,gpuMs:I,overflowFallback:!1}}}finally{o.stagingBuf.unmap();for(const v of l)v.destroy()}n.stats.calls+=p-U.length,n.stats.gpuMs+=M;for(const v of U){const _=e[v],j=await gi(n,_.A,_.B,_.idA,_.idB,_.dim,_.ratioThreshold,_.crossCheck),F=j.count,N=new Uint32Array(F*2),G=new Float32Array(F);for(let q=0;q<F;q++){const L=j.matches[q];N[q*2]=L.ia,N[q*2+1]=L.ib,G[q]=L.dist}k[v]={pairs:N,distances:G,count:F,nA:j.nA,nB:j.nB,gpuMs:I+j.gpuMs,overflowFallback:!0}}return k}var yi=Object.freeze({__proto__:null,MATCH_GPU_GEOMETRY:ci,beginGpuMatchRun:gs,endGpuMatchRun:hs,getActiveMatchDevice:ys,getCachedGpuDescriptorEntry:bs,matchDescriptorBatchGpu:ks,matchDescriptorsGpu:Ss,registerGpuDescriptorsDirect:vs,uploadGpuDescriptors:Bs}),Cs=`// Zero-Copy WebGPU SIFT / DoG Front-End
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
`;const Ur=128,Ca=5;function Ea(n,e){const t=Number.isFinite(e)&&e>0?e:1;return(n+.5)/t-.5}const fr=3,cr=fr+3,so=1.6,_a=.5,Oa=Math.pow(2,1/fr),Es=6,Hr=16,No=16384,jo=24576,_s=16,Os=32,Xr=32,Ra=new WeakMap;function Ie(n,e){return{binding:n,visibility:GPUShaderStage.COMPUTE,buffer:{type:e}}}async function ur(n,e,t,o){const r=n.createBindGroupLayout({label:`gpuSift:${t}:bgl`,entries:o}),s=n.createPipelineLayout({label:`gpuSift:${t}:pl`,bindGroupLayouts:[r]}),c=await n.createComputePipelineAsync({label:`gpuSift:${t}`,layout:s,compute:{module:e,entryPoint:t}});return{layout:r,pipeline:c}}function Rs(n){const e=Ra.get(n);if(e)return e;const t=(async()=>{n.pushErrorScope("validation"),n.pushErrorScope("out-of-memory");try{const o=n.createShaderModule({label:"gpu-sift-dog",code:Cs}),[r,s,c,f,i,l,a,u,d]=await Promise.all([ur(n,o,"rgbaTexToLuma",[Ie(0,"uniform"),{binding:1,visibility:GPUShaderStage.COMPUTE,texture:{sampleType:"float"}},{binding:2,visibility:GPUShaderStage.COMPUTE,sampler:{type:"filtering"}},Ie(3,"storage")]),ur(n,o,"rgbaTexToPrewarmRgba",[Ie(0,"uniform"),{binding:1,visibility:GPUShaderStage.COMPUTE,texture:{sampleType:"float"}},{binding:2,visibility:GPUShaderStage.COMPUTE,sampler:{type:"filtering"}},Ie(33,"storage")]),ur(n,o,"gaussBlurH",[Ie(4,"uniform"),Ie(5,"read-only-storage"),Ie(6,"read-only-storage"),Ie(7,"storage")]),ur(n,o,"gaussBlurV",[Ie(4,"uniform"),Ie(5,"read-only-storage"),Ie(6,"read-only-storage"),Ie(7,"storage"),Ie(12,"read-only-storage"),Ie(14,"storage")]),ur(n,o,"downsample2x",[Ie(8,"uniform"),Ie(9,"read-only-storage"),Ie(10,"storage")]),ur(n,o,"detectExtremaNms",[Ie(15,"uniform"),Ie(16,"read-only-storage"),Ie(17,"read-only-storage"),Ie(18,"read-only-storage"),Ie(19,"storage"),Ie(20,"storage")]),ur(n,o,"assignOrientations",[Ie(21,"uniform"),Ie(22,"read-only-storage"),Ie(23,"read-only-storage"),Ie(24,"storage"),Ie(25,"storage")]),ur(n,o,"extractRootSiftU8",[Ie(26,"uniform"),Ie(27,"read-only-storage"),Ie(28,"read-only-storage"),Ie(29,"storage")]),ur(n,o,"sampleKeypointRgb",[Ie(30,"uniform"),{binding:1,visibility:GPUShaderStage.COMPUTE,texture:{sampleType:"float"}},{binding:2,visibility:GPUShaderStage.COMPUTE,sampler:{type:"filtering"}},Ie(31,"read-only-storage"),Ie(32,"storage")])]),h=n.createSampler({magFilter:"linear",minFilter:"linear",addressModeU:"clamp-to-edge",addressModeV:"clamp-to-edge"}),g=await n.popErrorScope(),p=await n.popErrorScope();return g||p?(console.warn?.("[gpuSift] pipeline validation failed:",p?.message??g?.message),null):{rgbaTexToLuma:r,rgbaTexToPrewarmRgba:s,gaussBlurH:c,gaussBlurV:f,downsample2x:i,detectExtremaNms:l,assignOrientations:a,extractRootSiftU8:u,sampleKeypointRgb:d,sampler:h}}catch(o){return await n.popErrorScope().catch(()=>{}),await n.popErrorScope().catch(()=>{}),console.warn?.("[gpuSift] pipeline init error:",o),null}})();return Ra.set(n,t),t}function Fa(n){const e=Math.min(_s,Math.max(1,Math.ceil(3*n))),t=new Float32Array(e+1),o=1/(2*n*n);let r=1;t[0]=1;for(let c=1;c<=e;c++){const f=Math.exp(-(c*c)*o);t[c]=f,r+=2*f}const s=1/r;for(let c=0;c<=e;c++)t[c]*=s;return{data:t,radius:e}}function Fs(n,e,t){const o=Math.max(n,e);if(t>=1200&&o>0&&o<900){const r=Math.min(2,t/o),s=Math.max(1,Math.round(n*r)),c=Math.max(1,Math.round(e*r));return{targetW:s,targetH:c,detectScale:1,scaleX:s/n,scaleY:c/e}}if(t>0&&o>t){const r=t/o,s=Math.max(1,Math.round(n*r)),c=Math.max(1,Math.round(e*r)),f=s/n,i=c/e;return{targetW:s,targetH:c,detectScale:Math.min(f,i),scaleX:f,scaleY:i}}return{targetW:n,targetH:e,detectScale:1,scaleX:1,scaleY:1}}async function Ts(n){const e=await Rs(n);if(!e)return null;const t=new Float32Array(cr);t[0]=so;for(let x=1;x<cr;x++)t[x]=t[x-1]*Oa;const o=Math.sqrt(Math.max(1e-6,so*so-_a*_a)),r=Fa(o),s=Array.from({length:cr-1},(x,M)=>{const I=t[M],k=t[M+1];return Fa(Math.sqrt(Math.max(1e-6,k*k-I*I)))}),c=x=>{const M=n.createBuffer({size:Math.max(16,x.byteLength),usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST});return n.queue.writeBuffer(M,0,x.buffer,x.byteOffset,x.byteLength),M},f=c(r.data),i=s.map(x=>c(x.data)),l=new Uint32Array([0,0,0,0]),a=4,u=x=>{if(x){x.baseLuma.destroy(),x.rszParam.destroy(),x.countStage.destroy(),x.oriCountStage.destroy();for(const M of x.levels){for(const I of M.gauss)I.destroy();for(const I of M.dogs)I.destroy();M.blurTmp.destroy();for(const I of M.blurParams)I.destroy();M.downParam.destroy();for(const I of M.candBufs)I.destroy();for(const I of M.countBufs)I.destroy();for(const I of M.extParams)I.destroy();for(const I of M.oriCountBufs)I.destroy();for(const I of M.oriOutBufs)I.destroy();for(const I of M.oriParams)I.destroy()}}},d=x=>{x.prewarmParam?.destroy(),x.prewarmOutBuf?.destroy(),x.prewarmStage?.destroy(),x.prewarmParam=null,x.prewarmOutBuf=null,x.prewarmStage=null,x.prewarmW=0,x.prewarmH=0},h=(x,M,I)=>{const k=M*I*4;return x.prewarmW===M&&x.prewarmH===I&&x.prewarmParam&&x.prewarmOutBuf&&x.prewarmStage?{paramBuf:x.prewarmParam,outBuf:x.prewarmOutBuf,stageBuf:x.prewarmStage,bytes:k}:(d(x),x.prewarmParam=n.createBuffer({size:16,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST}),x.prewarmOutBuf=n.createBuffer({size:Math.max(16,k),usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC}),x.prewarmStage=n.createBuffer({size:Math.max(16,k),usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST}),x.prewarmW=M,x.prewarmH=I,{paramBuf:x.prewarmParam,outBuf:x.prewarmOutBuf,stageBuf:x.prewarmStage,bytes:k})},g=x=>{x.inputTex?.destroy(),x.inputTex=null,x.texW=0,x.texH=0,u(x.pyramid),x.pyramid=null,d(x),x.dead=!1},p=(x,M,I)=>{if(x.inputTex&&x.texW===M&&x.texH===I)return x.inputTex;x.inputTex?.destroy();const k=n.createTexture({size:[M,I],format:"rgba8unorm",usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST|GPUTextureUsage.RENDER_ATTACHMENT});return x.inputTex=k,x.texW=M,x.texH=I,k},y=(x,M,I)=>{if(x.pyramid&&x.pyramid.targetW===M&&x.pyramid.targetH===I)return x.pyramid;u(x.pyramid),x.pyramid=null;const k=(D,z)=>n.createBuffer({size:Math.max(16,D),usage:z}),U=k(M*I*4,GPUBufferUsage.STORAGE),v=k(16,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST),_=[];let j=M,F=I;for(let D=0;D<Es&&Math.min(j,F)>=Hr;D++){const z=j*F*4,R=[];for(let Q=0;Q<=fr;Q++)R.push(k(z,GPUBufferUsage.STORAGE));const V=[],$=[];for(let Q=0;Q<cr;Q++)$.push(k(16,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST)),Q>0&&V.push(k(z,GPUBufferUsage.STORAGE));const Y=k(z,GPUBufferUsage.STORAGE),W=k(16,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST),X=[],H=[],J=[],rn=[],K=[],on=[],tn=[],sn=[];for(let Q=1;Q<=fr;Q++){const Z=k(No*Os,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),nn=k(16,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC),fn=k(48,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST),xn=k(16,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC),Gn=k(jo*Xr,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),Vn=k(48,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST);X.push(Z),H.push(nn),J.push(fn),rn.push(xn),K.push(Gn),on.push(Vn),tn.push(n.createBindGroup({layout:e.detectExtremaNms.layout,entries:[{binding:15,resource:{buffer:fn}},{binding:16,resource:{buffer:V[Q-1]}},{binding:17,resource:{buffer:V[Q]}},{binding:18,resource:{buffer:V[Q+1]}},{binding:19,resource:{buffer:nn}},{binding:20,resource:{buffer:Z}}]})),sn.push(n.createBindGroup({layout:e.assignOrientations.layout,entries:[{binding:21,resource:{buffer:Vn}},{binding:22,resource:{buffer:R[Q]}},{binding:23,resource:{buffer:Z}},{binding:24,resource:{buffer:xn}},{binding:25,resource:{buffer:Gn}}]}))}const bn=new Array(cr).fill(null),Sn=new Array(cr).fill(null);let In=null;if(D===0)n.queue.writeBuffer($[0],0,new Uint32Array([j,F,r.radius,0])),bn[0]=n.createBindGroup({layout:e.gaussBlurH.layout,entries:[{binding:4,resource:{buffer:$[0]}},{binding:5,resource:{buffer:U}},{binding:6,resource:{buffer:f}},{binding:7,resource:{buffer:Y}}]}),Sn[0]=n.createBindGroup({layout:e.gaussBlurV.layout,entries:[{binding:4,resource:{buffer:$[0]}},{binding:5,resource:{buffer:Y}},{binding:6,resource:{buffer:f}},{binding:7,resource:{buffer:R[0]}},{binding:12,resource:{buffer:Y}},{binding:14,resource:{buffer:V[0]}}]});else{const Q=_[D-1];n.queue.writeBuffer(W,0,new Uint32Array([j,F,Q.w,Q.h])),In=n.createBindGroup({layout:e.downsample2x.layout,entries:[{binding:8,resource:{buffer:W}},{binding:9,resource:{buffer:Q.gauss[fr]}},{binding:10,resource:{buffer:R[0]}}]})}for(let Q=1;Q<cr;Q++){const Z=Q===cr-1?2:1,nn=Q===5?R[0]:R[Q-1],fn=Q<=fr?R[Q]:Q===4?R[0]:R[1];n.queue.writeBuffer($[Q],0,new Uint32Array([j,F,s[Q-1].radius,Z])),bn[Q]=n.createBindGroup({layout:e.gaussBlurH.layout,entries:[{binding:4,resource:{buffer:$[Q]}},{binding:5,resource:{buffer:nn}},{binding:6,resource:{buffer:i[Q-1]}},{binding:7,resource:{buffer:Y}}]}),Sn[Q]=n.createBindGroup({layout:e.gaussBlurV.layout,entries:[{binding:4,resource:{buffer:$[Q]}},{binding:5,resource:{buffer:Y}},{binding:6,resource:{buffer:i[Q-1]}},{binding:7,resource:{buffer:fn}},{binding:12,resource:{buffer:nn}},{binding:14,resource:{buffer:V[Q-1]}}]})}_.push({w:j,h:F,octaveScale:1<<D,gauss:R,dogs:V,blurTmp:Y,blurParams:$,downParam:W,candBufs:X,countBufs:H,extParams:J,oriCountBufs:rn,oriOutBufs:K,oriParams:on,blurHBindGroups:bn,blurVBindGroups:Sn,downBindGroup:In,extBindGroups:tn,oriBindGroups:sn}),j=Math.floor(j/2),F=Math.floor(F/2)}const N=_.length*fr,G=k(N*16,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),q=k(N*16,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),L={targetW:M,targetH:I,baseLuma:U,rszParam:v,levels:_,countStage:G,oriCountStage:q};return x.pyramid=L,L};let m=!1,b=0,B=!1;const w=()=>{if(m&&b===0&&!B){B=!0,f.destroy();for(const x of i)x.destroy()}},P=Array.from({length:a},()=>({inputTex:null,texW:0,texH:0,pyramid:null,prewarmW:0,prewarmH:0,prewarmParam:null,prewarmOutBuf:null,prewarmStage:null,dead:!1})),A=[],S=async()=>{if(m)return null;const x=P.pop();return x?(b++,x):await new Promise(M=>A.push(M))},E=x=>{if(m){b=Math.max(0,b-1),g(x),w();return}x.dead&&g(x);const M=A.shift();M?M(x):(b=Math.max(0,b-1),P.push(x))},T=(x,M,I,k)=>{const U=x.levels,v=[];M.setPipeline(e.detectExtremaNms.pipeline);for(let _=0;_<U.length;_++){const j=U[_];for(let F=1;F<=fr;F++){const N=F-1,G=j.countBufs[N],q=j.candBufs[N],L=j.extParams[N];n.queue.writeBuffer(G,0,l);const D=new ArrayBuffer(48),z=new Uint32Array(D),R=new Float32Array(D);z[0]=j.w,z[1]=j.h,z[2]=F,z[3]=_,R[4]=I/fr,R[5]=k,z[6]=No,R[7]=so,R[8]=Oa,R[9]=j.octaveScale,n.queue.writeBuffer(L,0,D),M.setBindGroup(0,j.extBindGroups[N]),M.dispatchWorkgroups(Math.ceil(j.w/16),Math.ceil(j.h/16)),v.push({oct:_,scaleIdx:F,candBuf:q,countBuf:G})}}return v},C=async(x,M)=>{const I=x.countStage;await I.mapAsync(GPUMapMode.READ,0,M.length*16);const k=new Uint32Array(I.getMappedRange(0,M.length*16));let U=0;const v=M.map((_,j)=>{const F=Math.min(No,k[j*4]);return U+=F,{..._,count:F}});return I.unmap(),{totalCands:U,perSlot:v}},O=async(x,M,I)=>{const k=n.createCommandEncoder(),U=k.beginComputePass(),v=T(x,U,M,I);U.end();for(let _=0;_<v.length;_++)k.copyBufferToBuffer(v[_].countBuf,0,x.countStage,_*16,4);return n.queue.submit([k.finish()]),C(x,v)};return{async detect(x,M){if(m)return null;const I=await S();if(!I)return null;if(m)return E(I),null;const k=performance.now(),U=x.width,v=x.height,_=n.limits?.maxTextureDimension2D??8192,j=n.limits?.maxStorageBufferBindingSize??128*1024*1024;if(U<Hr||v<Hr||U>_||v>_)return E(I),null;const{targetW:F,targetH:N,detectScale:G,scaleX:q,scaleY:L}=Fs(U,v,M.maxImageSize);if(F<Hr||N<Hr||F*N*4>j)return E(I),null;const D=M.contrastThreshold??.01,z=M.edgeThreshold??10,R=Math.min(1e4,Math.max(1,M.maxKeypoints??1e4)),V=Math.min(2,Math.max(1,M.maxOrientations??2)),$=Math.min(Math.floor(R*.4),Math.max(1500,Math.round(F*N*.0036))),Y=[];let W=null,X=!1,H=0;const J=()=>{typeof n.pushErrorScope=="function"&&(n.pushErrorScope("validation"),n.pushErrorScope("out-of-memory"),H=2)},rn=async()=>{if(H===0)return null;H=0;const on=n.popErrorScope(),tn=n.popErrorScope(),[sn,bn]=await Promise.all([on.catch(()=>null),tn.catch(()=>null)]);return sn??bn??null},K=(on,tn)=>{const sn=n.createBuffer({size:Math.max(16,on),usage:tn});return Y.push(sn),sn};try{J();const on=p(I,U,v);n.queue.copyExternalImageToTexture({source:x},{texture:on},[U,v]);const tn=y(I,F,N),sn=tn.levels,bn=tn.baseLuma,Sn=tn.rszParam;n.queue.writeBuffer(Sn,0,new Uint32Array([F,N,U,v]));const In=n.createCommandEncoder(),Q=In.beginComputePass();Q.setPipeline(e.rgbaTexToLuma.pipeline),Q.setBindGroup(0,n.createBindGroup({layout:e.rgbaTexToLuma.layout,entries:[{binding:0,resource:{buffer:Sn}},{binding:1,resource:on.createView()},{binding:2,resource:e.sampler},{binding:3,resource:{buffer:bn}}]})),Q.dispatchWorkgroups(Math.ceil(F/16),Math.ceil(N/16));const Z=M.prewarmTarget,nn=Z?Math.round(Z.targetWidth):0,fn=Z?Math.round(Z.targetHeight):0,xn=nn>=2&&fn>=2&&nn*fn*4<=j;let Gn=0,Vn=null,ue=null;if(xn){const Pn=h(I,nn,fn);Gn=Pn.bytes,n.queue.writeBuffer(Pn.paramBuf,0,new Uint32Array([nn,fn,U,v])),Vn=Pn.outBuf,ue=Pn.stageBuf,Q.setPipeline(e.rgbaTexToPrewarmRgba.pipeline),Q.setBindGroup(0,n.createBindGroup({layout:e.rgbaTexToPrewarmRgba.layout,entries:[{binding:0,resource:{buffer:Pn.paramBuf}},{binding:1,resource:on.createView()},{binding:2,resource:e.sampler},{binding:33,resource:{buffer:Vn}}]})),Q.dispatchWorkgroups(Math.ceil(nn/16),Math.ceil(fn/16))}const Se=(Pn,Nn)=>{const ie=Math.ceil(Pn.w/16),Pe=Math.ceil(Pn.h/16);Q.setPipeline(e.gaussBlurH.pipeline),Q.setBindGroup(0,Pn.blurHBindGroups[Nn]),Q.dispatchWorkgroups(ie,Pe),Q.setPipeline(e.gaussBlurV.pipeline),Q.setBindGroup(0,Pn.blurVBindGroups[Nn]),Q.dispatchWorkgroups(ie,Pe)};for(let Pn=0;Pn<sn.length;Pn++){const Nn=sn[Pn];Pn===0?Se(Nn,0):(Q.setPipeline(e.downsample2x.pipeline),Q.setBindGroup(0,Nn.downBindGroup),Q.dispatchWorkgroups(Math.ceil(Nn.w/16),Math.ceil(Nn.h/16)));for(let ie=1;ie<cr;ie++)Se(Nn,ie)}const Hn=T(tn,Q,D,z);Q.end();for(let Pn=0;Pn<Hn.length;Pn++)In.copyBufferToBuffer(Hn[Pn].countBuf,0,tn.countStage,Pn*16,4);xn&&Vn&&ue&&In.copyBufferToBuffer(Vn,0,ue,0,Gn),n.queue.submit([In.finish()]);const Ze=rn();let Ee,Re=null;if(xn&&ue){const Pn=ue.mapAsync(GPUMapMode.READ,0,Gn).then(()=>{const Nn=new Uint8Array(new ArrayBuffer(Gn));return Nn.set(new Uint8Array(ue.getMappedRange(0,Gn))),ue.unmap(),Nn}).catch(()=>{});[Re,Ee]=await Promise.all([C(tn,Hn).catch(()=>null),Pn])}else Re=await C(tn,Hn).catch(()=>null);const _n=await Ze;if(_n||!Re)return I.dead=!0,_n&&console.warn?.("[gpuSift] pass1 GPU error:",_n.message),null;if(m)return null;const ae=Ee?{prewarmRgba:Ee,prewarmWidth:nn,prewarmHeight:fn}:{};if(M.faintRetry!==!1&&Re.totalCands<$){J();const Pn=O(tn,D*.5,z).catch(()=>null),Nn=rn(),[ie,Pe]=await Promise.all([Pn,Nn]);if(Pe||!ie)return I.dead=!0,Pe&&console.warn?.("[gpuSift] faint-retry GPU error:",Pe.message),null;if(Re=ie,m)return null}J();const Yn=[],pe=n.createCommandEncoder(),Jn=pe.beginComputePass();Jn.setPipeline(e.assignOrientations.pipeline);for(const Pn of Re.perSlot){if(Pn.count===0)continue;const Nn=sn[Pn.oct],ie=Pn.scaleIdx-1,Pe=Nn.oriCountBufs[ie],St=Nn.oriOutBufs[ie],Wt=Nn.oriParams[ie];n.queue.writeBuffer(Pe,0,l);const Tt=new ArrayBuffer(48),He=new Uint32Array(Tt),Dt=new Float32Array(Tt);He[0]=Nn.w,He[1]=Nn.h,He[2]=Pn.count,He[3]=jo,He[4]=Pn.oct,He[5]=Pn.scaleIdx,He[6]=V,Dt[7]=Nn.octaveScale,Dt[8]=F,Dt[9]=N,n.queue.writeBuffer(Wt,0,Tt),Jn.setBindGroup(0,Nn.oriBindGroups[ie]),Jn.dispatchWorkgroups(Pn.count),Yn.push({oct:Pn.oct,scaleIdx:Pn.scaleIdx,outBuf:St,countBuf:Pe})}if(Jn.end(),Yn.length===0){const Pn=n.createBuffer({size:16,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC});return await rn()?(Pn.destroy(),I.dead=!0,null):{width:U,height:v,detectScale:G,count:0,xyScaleRespAngle:new Float32Array(0),rgb:new Uint8Array(0),descriptorsU8:new Uint8Array(0),descU32Buf:Pn,...ae,ms:performance.now()-k}}const Cn=tn.oriCountStage;for(let Pn=0;Pn<Yn.length;Pn++)pe.copyBufferToBuffer(Yn[Pn].countBuf,0,Cn,Pn*16,4);n.queue.submit([pe.finish()]);const je=rn(),Ae=await Cn.mapAsync(GPUMapMode.READ,0,Yn.length*16).then(()=>!0).catch(()=>!1),mt=await je;if(mt||!Ae)return Ae&&Cn.unmap(),I.dead=!0,mt&&console.warn?.("[gpuSift] orientation GPU error:",mt.message),null;const Ft=new Uint32Array(Cn.getMappedRange(0,Yn.length*16)),Te=Yn.map((Pn,Nn)=>Math.min(jo,Ft[Nn*4]));if(Cn.unmap(),m)return null;const hn=Te.reduce((Pn,Nn)=>Pn+Nn,0);if(hn===0){const Pn=n.createBuffer({size:16,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC});return{width:U,height:v,detectScale:G,count:0,xyScaleRespAngle:new Float32Array(0),rgb:new Uint8Array(0),descriptorsU8:new Uint8Array(0),descU32Buf:Pn,...ae,ms:performance.now()-k}}J();const kt=Math.max(16,hn*Xr),yt=K(kt,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),qt=n.createCommandEncoder(),ct=new Int32Array(Yn.length);let Qe=0;for(let Pn=0;Pn<Yn.length;Pn++){const Nn=Te[Pn];if(ct[Pn]=Qe,Nn===0)continue;const ie=Nn*Xr;qt.copyBufferToBuffer(Yn[Pn].outBuf,0,yt,Qe,ie),Qe+=ie}n.queue.submit([qt.finish()]);const pt=rn(),ut=await yt.mapAsync(GPUMapMode.READ,0,hn*Xr).then(()=>!0).catch(()=>!1);if(await pt||!ut)return ut&&yt.unmap(),I.dead=!0,null;const _e=new Float32Array(hn*8);if(_e.set(new Float32Array(yt.getMappedRange(0,hn*Xr))),yt.unmap(),m)return null;const tt=new Int32Array(hn);let bt=0;for(let Pn=0;Pn<Yn.length;Pn++){const Nn=Te[Pn];Nn!==0&&(tt.fill(Pn,bt,bt+Nn),bt+=Nn)}const ht=new Int32Array(hn);for(let Pn=0;Pn<hn;Pn++)ht[Pn]=Pn;ht.sort((Pn,Nn)=>{const ie=Pn*8,Pe=Nn*8,St=_e[Pe+3]-_e[ie+3];if(St!==0)return St;const Wt=_e[ie+4]-_e[Pe+4];if(Wt!==0)return Wt;const Tt=_e[ie+5]-_e[Pe+5];if(Tt!==0)return Tt;const He=_e[ie+6]-_e[Pe+6];return He!==0?He:_e[ie+7]-_e[Pe+7]});const De=Math.min(hn,R),It=new Map;for(let Pn=0;Pn<De;Pn++){const Nn=ht[Pn],ie=tt[Nn];let Pe=It.get(ie);Pe||(Pe=[],It.set(ie,Pe)),Pe.push(Nn)}J();const it=Math.max(16,De*Ur);W=n.createBuffer({size:it,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST});const Zn=new Float32Array(De*Ca),Mt=new Float32Array(De*2),Nt=Math.sqrt(q*L),Ct=n.createCommandEncoder(),Le=Ct.beginComputePass();Le.setPipeline(e.extractRootSiftU8.pipeline);let ln=0;for(const[Pn,Nn]of It){const ie=Yn[Pn],Pe=sn[ie.oct],St=Nn.length,Wt=new Float32Array(St*8);for(let Dt=0;Dt<St;Dt++){const un=Nn[Dt]*8;Wt.set(_e.subarray(un,un+8),Dt*8);const mn=ln+Dt,Rn=mn*Ca,Fn=Ea(_e[un+4],q),Bn=Ea(_e[un+5],L);Zn[Rn]=Fn,Zn[Rn+1]=Bn,Zn[Rn+2]=_e[un+6]/Nt,Zn[Rn+3]=_e[un+3],Zn[Rn+4]=_e[un+7],Mt[mn*2]=Fn,Mt[mn*2+1]=Bn}const Tt=K(Wt.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST);n.queue.writeBuffer(Tt,0,Wt);const He=K(32,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST);n.queue.writeBuffer(He,0,new Uint32Array([Pe.w,Pe.h,St,ie.oct,ie.scaleIdx,ln,0,0])),Le.setBindGroup(0,n.createBindGroup({layout:e.extractRootSiftU8.layout,entries:[{binding:26,resource:{buffer:He}},{binding:27,resource:{buffer:Pe.gauss[ie.scaleIdx]}},{binding:28,resource:{buffer:Tt}},{binding:29,resource:{buffer:W}}]})),Le.dispatchWorkgroups(St),ln+=St}const me=K(16,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST);n.queue.writeBuffer(me,0,new Uint32Array([De,U,v,0]));const Wn=K(Mt.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST);n.queue.writeBuffer(Wn,0,Mt);const fe=De*4,Ne=K(fe,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),rt=K(fe,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST);Le.setPipeline(e.sampleKeypointRgb.pipeline),Le.setBindGroup(0,n.createBindGroup({layout:e.sampleKeypointRgb.layout,entries:[{binding:30,resource:{buffer:me}},{binding:1,resource:on.createView()},{binding:2,resource:e.sampler},{binding:31,resource:{buffer:Wn}},{binding:32,resource:{buffer:Ne}}]})),Le.dispatchWorkgroups(Math.ceil(De/64)),Le.end(),Ct.copyBufferToBuffer(Ne,0,rt,0,fe);const lt=K(De*Ur,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST);Ct.copyBufferToBuffer(W,0,lt,0,De*Ur),n.queue.submit([Ct.finish()]);const jt=rn(),[Et,wt]=await Promise.all([lt.mapAsync(GPUMapMode.READ,0,De*Ur).then(()=>!0).catch(()=>!1),rt.mapAsync(GPUMapMode.READ,0,fe).then(()=>!0).catch(()=>!1)]),Ke=await jt;if(Ke||!Et||!wt)return Et&&lt.unmap(),wt&&rt.unmap(),I.dead=!0,Ke&&console.warn?.("[gpuSift] descriptor GPU error:",Ke.message),null;const Pt=new Uint8Array(De*Ur);Pt.set(new Uint8Array(lt.getMappedRange(0,De*Ur))),lt.unmap();const Xt=new Uint32Array(rt.getMappedRange(0,fe)),Yt=new Uint8Array(De*3);for(let Pn=0;Pn<De;Pn++){const Nn=Xt[Pn];Yt[Pn*3]=Nn&255,Yt[Pn*3+1]=Nn>>>8&255,Yt[Pn*3+2]=Nn>>>16&255}return rt.unmap(),X=!0,{width:U,height:v,detectScale:G,count:De,xyScaleRespAngle:Zn,rgb:Yt,descriptorsU8:Pt,descU32Buf:W,...ae,ms:performance.now()-k}}catch(on){return I.dead=!0,console.warn?.("[gpuSift] detection failed:",on),null}finally{H>0&&await rn(),X||W?.destroy();for(const on of Y)on.destroy();E(I)}},dispose(){if(!m){for(m=!0;A.length>0;)A.shift()(null);for(;P.length>0;)g(P.pop());w()}}}}var Us=`// WebGPU VLAD encoding (packed u8 RootSIFT descriptors) and top-K cosine similarity.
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
`;const na=4e3,Gs=8;function Ns(n=1){let e=n>>>0;return()=>{e=e+1831565813>>>0;let t=e;return t=Math.imul(t^t>>>15,t|1),t^=t+Math.imul(t^t>>>7,t|61),((t^t>>>14)>>>0)/4294967296}}function js(n,e,t,o=1){const r=e>0?Math.floor(n.length/e):0,s=Math.max(1,Math.min(t,r)),c=new Float32Array(s*e);if(r===0)return{codebook:c,words:0,sampleCount:0};const f=Ns(o),i=new Float64Array(r),l=new Float64Array(r),a=e&-4;for(let g=0;g<r;g++){const p=g*e;let y=0,m=0,b=0,B=0,w=0;for(;w<a;w+=4){const A=n[p+w],S=n[p+w+1],E=n[p+w+2],T=n[p+w+3];y+=A*A,m+=S*S,b+=E*E,B+=T*T}let P=y+m+(b+B);for(;w<e;w++){const A=n[p+w];P+=A*A}l[g]=P}const u=Math.min(r-1,Math.floor(f()*r)),d=u*e;for(let g=0;g<e;g++)c[g]=n[d+g];const h=l[u];for(let g=0;g<r;g++){const p=g*e;let y=0,m=0,b=0,B=0,w=0;for(;w<a;w+=4)y+=n[p+w]*c[w],m+=n[p+w+1]*c[w+1],b+=n[p+w+2]*c[w+2],B+=n[p+w+3]*c[w+3];let P=y+m+(b+B);for(;w<e;w++)P+=n[p+w]*c[w];const A=l[g]+h-2*P;i[g]=A>0?A:0}for(let g=1;g<s;g++){let p=0;for(let w=0;w<r;w++)p+=i[w];let y=r-1;if(p>0){let w=f()*p;for(let P=0;P<r;P++)if(w-=i[P],w<=0){y=P;break}}else y=Math.min(r-1,Math.floor(f()*r));const m=y*e,b=g*e;for(let w=0;w<e;w++)c[b+w]=n[m+w];const B=l[y];for(let w=0;w<r;w++){const P=w*e;let A=0,S=0,E=0,T=0,C=0;for(;C<a;C+=4)A+=n[P+C]*c[b+C],S+=n[P+C+1]*c[b+C+1],E+=n[P+C+2]*c[b+C+2],T+=n[P+C+3]*c[b+C+3];let O=A+S+(E+T);for(;C<e;C++)O+=n[P+C]*c[b+C];const x=l[w]+B-2*O,M=x>0?x:0;M<i[w]&&(i[w]=M)}}return{codebook:c,words:s,sampleCount:r}}function wo(n,e,t,o=-1){const r=t*e,s=new Float32Array(r);for(let f=0;f<r;f++)s[f]=n[f]*si;const c=new Float64Array(t);for(let f=0;f<t;f++){const i=f*e;let l=0;for(let a=0;a<e;a++){const u=s[i+a];l+=u*u}c[f]=l}return{id:o,codebook:n,dim:e,words:t,cbScaled:s,norms:c}}function Ta(n,e,t,o,r){const s=e>0?Math.floor(n.length/e):0,c=o*e;if(s===0||o===0||e<=0)return new Float32Array(c);const f=r&&r.dim===e&&r.words===o?r:wo(t,e,o),{cbScaled:i,norms:l}=f,a=new Float64Array(c),u=Math.min(s,na),d=s/u,h=e&-4;for(let y=0;y<u;y++){const b=(u===s?y:Math.min(s-1,Math.floor(y*d)))*e;let B=0,w=1/0;for(let A=0;A<o;A++){const S=A*e;let E=0,T=0,C=0,O=0,x=0;for(;x<h;x+=4)E+=n[b+x]*i[S+x],T+=n[b+x+1]*i[S+x+1],C+=n[b+x+2]*i[S+x+2],O+=n[b+x+3]*i[S+x+3];let M=E+T+(C+O);for(;x<e;x++)M+=n[b+x]*i[S+x];const I=l[A]-2*M;I<w&&(w=I,B=A)}const P=B*e;for(let A=0;A<e;A++)a[P+A]+=n[b+A]-i[P+A]}const g=new Float32Array(c);let p=0;for(let y=0;y<o;y++){const m=y*e;let b=0;for(let w=0;w<e;w++)b+=a[m+w]*a[m+w];if(!(b>0))continue;const B=1/Math.sqrt(b);for(let w=0;w<e;w++){const P=a[m+w]*B,A=Math.sign(P)*Math.sqrt(Math.abs(P));g[m+w]=A,p+=A*A}}if(p>0){const y=1/Math.sqrt(p);for(let m=0;m<c;m++)g[m]*=y}return g}function Ds(n,e,t,o){const r=Math.max(0,Math.floor(o)),s=t>0?Math.min(Math.max(0,Math.floor(e)),Math.floor(n.length/t)):0;if(s===0||r===0)return{index:new Int32Array(0),score:new Float32Array(0),k:r};const c=s*r,f=new Int32Array(c).fill(-1),i=new Float32Array(c).fill(NaN);if(s===1)return{index:f,score:i,k:r};const l=new Int32Array(c),a=new Float64Array(c),u=new Int32Array(s),d=(g,p,y)=>{const m=u[g],b=g*r;if(m===r&&!(y>a[b+r-1]))return;let B=m<r?m:r-1;for(m<r&&(u[g]=m+1);B>0&&a[b+B-1]<y;)a[b+B]=a[b+B-1],l[b+B]=l[b+B-1],B--;a[b+B]=y,l[b+B]=p},h=t&-4;for(let g=0;g<s;g++){const p=g*t;for(let y=g+1;y<s;y++){const m=y*t;let b=0,B=0,w=0,P=0,A=0;for(;A<h;A+=4)b+=n[p+A]*n[m+A],B+=n[p+A+1]*n[m+A+1],w+=n[p+A+2]*n[m+A+2],P+=n[p+A+3]*n[m+A+3];let S=b+B+(w+P);for(;A<t;A++)S+=n[p+A]*n[m+A];d(g,y,S),d(y,g,S)}}for(let g=0;g<s;g++){const p=g*r,y=u[g];for(let m=0;m<y;m++)f[p+m]=l[p+m],i[p+m]=a[p+m]}return{index:f,score:i,k:r}}const Ls=64,zs=65536,ze=16,Do=64*1024*1024,Lo=64,Vs=1024;function qs(n,e){const t=new Uint32Array(n.buffer,n.byteOffset,e);let o=2166136261;for(let r=0;r<e;r++)o^=t[r],o=Math.imul(o,16777619)>>>0;return{fp:o,view:t}}function Ys(n,e){if(n.length!==e.length)return!1;for(let t=0;t<n.length;t++)if(n[t]!==e[t])return!1;return!0}function Ws(n,e,t){const o=e*t,r=new Int32Array(o).fill(-1),s=new Float32Array(o).fill(NaN),c=new Int32Array(t),f=new Float64Array(t);for(let i=0;i<e;i++){const l=i*e;let a=0;for(let d=0;d<e;d++){if(d===i)continue;const h=n[l+d],g=Number.isFinite(h)?h:0;if(a===t&&!(g>f[t-1]))continue;let p=a<t?a:t-1;for(a<t&&a++;p>0&&f[p-1]<g;)f[p]=f[p-1],c[p]=c[p-1],p--;f[p]=g,c[p]=d}const u=i*t;for(let d=0;d<a;d++)r[u+d]=c[d],s[u+d]=f[d]}return{index:r,score:s,k:t}}function Ua(n,e){return Math.ceil(n/e)*e}function Ks(n,e){if(n<=0||e<=0)return{index:new Int32Array(0),score:new Float32Array(0),k:e};const t=n*e;return{index:new Int32Array(t).fill(-1),score:new Float32Array(t).fill(NaN),k:e}}function Hs(n){if(!n||typeof n.createShaderModule!="function"||typeof n.createComputePipeline!="function"||typeof n.createBuffer!="function")return null;const e=n.limits;if(typeof e?.maxComputeWorkgroupStorageSize=="number"&&e.maxComputeWorkgroupStorageSize<Vs)return null;const t=typeof n.pushErrorScope=="function"&&typeof n.popErrorScope=="function";t&&(n.pushErrorScope("out-of-memory"),n.pushErrorScope("validation"));let o,r,s,c,f,i;try{const x=n.createShaderModule({code:Us});o=n.createComputePipeline({layout:"auto",compute:{module:x,entryPoint:"assignAndAccumVlad"}}),r=n.createComputePipeline({layout:"auto",compute:{module:x,entryPoint:"normalizeVlad"}}),s=n.createComputePipeline({layout:"auto",compute:{module:x,entryPoint:"topKCosine"}}),c=n.createComputePipeline({layout:"auto",compute:{module:x,entryPoint:"computeSimSymmetric"}}),f=n.createComputePipeline({layout:"auto",compute:{module:x,entryPoint:"kmeansAssignAccum"}}),i=n.createComputePipeline({layout:"auto",compute:{module:x,entryPoint:"kmeansUpdateCentroids"}})}catch{return t&&(n.popErrorScope().catch(()=>null),n.popErrorScope().catch(()=>null)),null}const l=t?Promise.all([n.popErrorScope().catch(()=>null),n.popErrorScope().catch(()=>null)]).then(([x,M])=>!!(x||M)):Promise.resolve(!1),a=Math.min(e?.maxStorageBufferBindingSize??Do,e?.maxBufferSize??Do),u=e?.maxComputeWorkgroupsPerDimension??65535,d=Math.max(ze,Math.min(Do,a)),h=Math.max(256,e?.minStorageBufferOffsetAlignment??256);let g=!1,p=Promise.resolve(),y=null;const m=x=>{const M=p.then(async()=>{if(g)throw new Error("GpuVladRunner has been disposed.");return await l,x()});return p=M.then(()=>{},()=>{}),M},b=()=>{y&&(y.cbBuf.destroy(),y.normBuf.destroy(),y=null)},B=(x,M,I)=>{const k=I*M,{fp:U,view:v}=qs(x,k);if(y&&y.fp===U&&y.dim===M&&y.words===I&&Ys(y.cbU32,v))return y;b();const _=wo(x,M,I),j=new Float32Array(I);for(let G=0;G<I;G++)j[G]=_.norms[G];const F=n.createBuffer({size:Math.max(ze,_.cbScaled.byteLength),usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST}),N=n.createBuffer({size:Math.max(ze,j.byteLength),usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST});return n.queue.writeBuffer(F,0,_.cbScaled.buffer,_.cbScaled.byteOffset,_.cbScaled.byteLength),n.queue.writeBuffer(N,0,j.buffer,j.byteOffset,j.byteLength),y={fp:U,cbU32:v.slice(),dim:M,words:I,cbBuf:F,normBuf:N},y},w=(x,M,I,k)=>{const U=Math.max(0,k*I),v=new Float32Array(x.length*U);if(U===0||x.length===0)return v;const _=wo(M,I,k);for(let j=0;j<x.length;j++){const F=Ta(x[j],I,M,k,_);v.set(F,j*U)}return v},P=async(x,M,I,k,U)=>{const v=x.length,_=I>>>2,j=k*I;let F=0,N=0;const G=new Uint32Array(v*4);for(let W=0;W<v;W++){const X=x[W],H=X.totalRows*I;G[W*4+0]=F>>>2,G[W*4+1]=X.totalRows,G[W*4+2]=X.useRows,G[W*4+3]=0,F+=H,X.useRows>N&&(N=X.useRows)}const q=v*j*4;if(N===0)return;const L=GPUBufferUsage,D=n.createBuffer({size:16,usage:L.UNIFORM|L.COPY_DST}),z=n.createBuffer({size:Math.max(ze,G.byteLength),usage:L.STORAGE|L.COPY_DST}),R=n.createBuffer({size:Math.max(ze,F),usage:L.STORAGE|L.COPY_DST}),V=n.createBuffer({size:Math.max(ze,q),usage:L.STORAGE|L.COPY_DST}),$=n.createBuffer({size:Math.max(ze,q),usage:L.STORAGE|L.COPY_SRC}),Y=n.createBuffer({size:Math.max(ze,q),usage:L.COPY_DST|L.MAP_READ});try{const W=new Uint32Array([v,_,k,0]);n.queue.writeBuffer(D,0,W),n.queue.writeBuffer(z,0,G);let X=0;for(let on=0;on<v;on++){const tn=x[on],sn=tn.totalRows*I;sn>0&&(n.queue.writeBuffer(R,X,tn.desc.buffer,tn.desc.byteOffset,sn),X+=sn)}const H=n.createBindGroup({layout:o.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:D}},{binding:1,resource:{buffer:z}},{binding:2,resource:{buffer:R}},{binding:3,resource:{buffer:M.cbBuf}},{binding:4,resource:{buffer:M.normBuf}},{binding:5,resource:{buffer:V}}]}),J=n.createBindGroup({layout:r.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:D}},{binding:6,resource:{buffer:V}},{binding:7,resource:{buffer:$}}]}),rn=n.createCommandEncoder();rn.clearBuffer(V,0,q);const K=rn.beginComputePass();K.setPipeline(o),K.setBindGroup(0,H),K.dispatchWorkgroups(Math.ceil(N/Lo),v,1),K.setPipeline(r),K.setBindGroup(0,J),K.dispatchWorkgroups(v,1,1),K.end(),rn.copyBufferToBuffer($,0,Y,0,q),n.queue.submit([rn.finish()]),await Y.mapAsync(GPUMapMode.READ,0,q);try{const on=new Float32Array(Y.getMappedRange(0,q));for(let tn=0;tn<v;tn++){const sn=tn*j;U.set(on.subarray(sn,sn+j),x[tn].index*j)}}finally{Y.unmap()}}finally{D.destroy(),z.destroy(),R.destroy(),V.destroy(),$.destroy(),Y.destroy()}},A=async(x,M,I,k)=>{if(g)throw new Error("GpuVladRunner has been disposed.");const U=Math.max(0,k*I),v=new Float32Array(x.length*U);if(x.length===0||U===0)return v;const _=k*I*4,j=k*4;if(await l||I<=0||(I&3)!==0||k<=0||M.length<k*I||_>a||j>a||U*4>a)return w(x,M,I,k);const F=B(M,I,k),N=Math.max(1,Math.floor(d/(U*4))),G=Math.min(N,u);let q=[],L=0;const D=[],z=async()=>{if(q.length===0)return;const R=q;q=[],L=0,await P(R,F,I,k,v)};for(let R=0;R<x.length;R++){const V=x[R],$=Math.floor(V.length/I),Y=Math.min($,na),W=$*I;if(W>d){D.push({index:R,desc:V,totalRows:$,useRows:Y});continue}q.length>0&&(q.length>=G||L+W>d)&&await z(),q.push({index:R,desc:V,totalRows:$,useRows:Y}),L+=W}if(await z(),D.length>0){const R=wo(M,I,k);for(const V of D){const $=Ta(V.desc,I,M,k,R);v.set($,V.index*U)}}return v},S=async(x,M,I,k,U,v,_)=>{const j=GPUBufferUsage,F=x.length,N=F*h,G=F*v,q=n.createBuffer({size:Math.max(ze,N),usage:j.STORAGE|j.COPY_DST}),L=n.createBuffer({size:Math.max(ze,G),usage:j.STORAGE|j.COPY_DST}),D=n.createBuffer({size:Math.max(ze,G),usage:j.STORAGE|j.COPY_SRC}),z=n.createBuffer({size:Math.max(ze,G),usage:j.COPY_DST|j.MAP_READ});try{const R=new Uint32Array(N>>>2),V=h>>>2;for(let W=0;W<F;W++){const X=W*V;R[X+0]=0,R[X+1]=x[W].totalRows,R[X+2]=x[W].useRows,R[X+3]=0}n.queue.writeBuffer(q,0,R);const $=n.createCommandEncoder();$.clearBuffer(L,0,G);const Y=$.beginComputePass();Y.setPipeline(o);for(let W=0;W<F;W++){const X=x[W],H=n.createBindGroup({layout:o.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:M}},{binding:1,resource:{buffer:q,offset:W*h,size:16}},{binding:2,resource:{buffer:X.descBuf}},{binding:3,resource:{buffer:I.cbBuf}},{binding:4,resource:{buffer:I.normBuf}},{binding:5,resource:{buffer:L,offset:W*v,size:U}}]});Y.setBindGroup(0,H),Y.dispatchWorkgroups(Math.ceil(X.useRows/Lo),1,1)}Y.setPipeline(r);for(let W=0;W<F;W++){const X=n.createBindGroup({layout:r.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:M}},{binding:6,resource:{buffer:L,offset:W*v,size:U}},{binding:7,resource:{buffer:D,offset:W*v,size:U}}]});Y.setBindGroup(0,X),Y.dispatchWorkgroups(1,1,1)}Y.end(),$.copyBufferToBuffer(D,0,z,0,G),n.queue.submit([$.finish()]),await z.mapAsync(GPUMapMode.READ,0,G);try{const W=new Float32Array(z.getMappedRange(0,G)),X=v>>>2;for(let H=0;H<F;H++){const J=H*X;_[x[H].index]=W.slice(J,J+k)}}finally{z.unmap()}}finally{q.destroy(),L.destroy(),D.destroy(),z.destroy()}},E=async(x,M,I,k)=>{if(g)throw new Error("GpuVladRunner has been disposed.");const U=new Array(x.length).fill(null);if(x.length===0)return U;const v=Math.max(0,k*I),_=v*4,j=k*I*4,F=k*4;if(await l||I<=0||(I&3)!==0||k<=0||v===0||M.length<v||j>a||F>a||_>a)return U;const N=[];for(let V=0;V<x.length;V++){const $=x[V];if(!$||!$.isU8||!$.descBuf)continue;const Y=Math.floor($.count);Y<=0||Y*I>a||N.push({index:V,descBuf:$.descBuf,totalRows:Y,useRows:Math.min(Y,na)})}if(N.length===0)return U;const G=B(M,I,k),q=I>>>2,L=Ua(Math.max(ze,_),h),D=Math.max(1,Math.floor(d/L)),z=Math.min(D,u),R=n.createBuffer({size:16,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});try{n.queue.writeBuffer(R,0,new Uint32Array([1,q,k,0]));for(let V=0;V<N.length;V+=z){const $=N.slice(V,V+z);await S($,R,G,v,_,L,U)}}finally{R.destroy()}return U},T=async(x,M,I,k)=>{if(g)throw new Error("GpuVladRunner has been disposed.");const U=Math.max(0,Math.floor(k)),v=I>0?Math.min(Math.max(0,Math.floor(M)),Math.floor(x.length/I)):0;if(v===0||U===0||v===1)return Ks(v,U);const _=v*I*4,j=v*v*4,F=Math.ceil(v/16);if(!await l&&(I&3)===0&&_<=a&&j<=a&&j<=d&&F<=u){const X=I>>>2,H=GPUBufferUsage,J=n.createBuffer({size:16,usage:H.UNIFORM|H.COPY_DST}),rn=n.createBuffer({size:Math.max(ze,_),usage:H.STORAGE|H.COPY_DST}),K=n.createBuffer({size:Math.max(ze,j),usage:H.STORAGE|H.COPY_SRC}),on=n.createBuffer({size:Math.max(ze,j),usage:H.COPY_DST|H.MAP_READ});try{n.queue.writeBuffer(J,0,new Uint32Array([v,X,0,0])),n.queue.writeBuffer(rn,0,x.buffer,x.byteOffset,_);const tn=n.createBindGroup({layout:c.getBindGroupLayout(0),entries:[{binding:9,resource:{buffer:rn}},{binding:18,resource:{buffer:J}},{binding:19,resource:{buffer:K}}]}),sn=n.createCommandEncoder(),bn=sn.beginComputePass();bn.setPipeline(c),bn.setBindGroup(0,tn),bn.dispatchWorkgroups(F,F,1),bn.end(),sn.copyBufferToBuffer(K,0,on,0,j),n.queue.submit([sn.finish()]),await on.mapAsync(GPUMapMode.READ,0,j);let Sn;try{Sn=new Float32Array(on.getMappedRange(0,j).slice(0))}finally{on.unmap()}const In=Ws(Sn,v,Math.min(U,v-1));if(In.k===U)return{...In,similarity:Sn};const Q=new Int32Array(v*U).fill(-1),Z=new Float32Array(v*U).fill(NaN);for(let nn=0;nn<v;nn++)Q.set(In.index.subarray(nn*In.k,(nn+1)*In.k),nn*U),Z.set(In.score.subarray(nn*In.k,(nn+1)*In.k),nn*U);return{index:Q,score:Z,k:U,similarity:Sn}}finally{J.destroy(),rn.destroy(),K.destroy(),on.destroy()}}const G=Ua(v*U*4,4),q=v;if(await l||U>Ls||(I&3)!==0||_>a||G>a||q>u)return Ds(x,v,I,U);const L=I>>>2,D=GPUBufferUsage,z=n.createBuffer({size:16,usage:D.UNIFORM|D.COPY_DST}),R=n.createBuffer({size:Math.max(ze,_),usage:D.STORAGE|D.COPY_DST}),V=n.createBuffer({size:Math.max(ze,G),usage:D.STORAGE|D.COPY_SRC}),$=n.createBuffer({size:Math.max(ze,G),usage:D.STORAGE|D.COPY_SRC}),Y=n.createBuffer({size:Math.max(ze,G),usage:D.COPY_DST|D.MAP_READ}),W=n.createBuffer({size:Math.max(ze,G),usage:D.COPY_DST|D.MAP_READ});try{const X=new Uint32Array([v,L,U,0]);n.queue.writeBuffer(z,0,X),n.queue.writeBuffer(R,0,x.buffer,x.byteOffset,_);const H=n.createBindGroup({layout:s.getBindGroupLayout(0),entries:[{binding:8,resource:{buffer:z}},{binding:9,resource:{buffer:R}},{binding:10,resource:{buffer:V}},{binding:11,resource:{buffer:$}}]}),J=n.createCommandEncoder(),rn=J.beginComputePass();rn.setPipeline(s),rn.setBindGroup(0,H),rn.dispatchWorkgroups(q,1,1),rn.end(),J.copyBufferToBuffer(V,0,Y,0,G),J.copyBufferToBuffer($,0,W,0,G),n.queue.submit([J.finish()]),await Promise.all([Y.mapAsync(GPUMapMode.READ,0,G),W.mapAsync(GPUMapMode.READ,0,G)]);const K=v*U;let on,tn;try{on=new Int32Array(new Int32Array(Y.getMappedRange(0,G)).subarray(0,K)),tn=new Float32Array(new Float32Array(W.getMappedRange(0,G)).subarray(0,K))}finally{Y.unmap(),W.unmap()}return{index:on,score:tn,k:U}}finally{z.destroy(),R.destroy(),V.destroy(),$.destroy(),Y.destroy(),W.destroy()}},C=(x,M,I,k,U,v,_)=>{let j=0,F=-1;const N=I&-4;for(let G=0;G<M;G++){if(_.has(G))continue;const q=G*I;let L=1/0;for(let D=0;D<U;D++){if(v.has(D))continue;const z=D*I;let R=0,V=0,$=0,Y=0,W=0;for(;W<N;W+=4){const H=x[q+W]-k[z+W],J=x[q+W+1]-k[z+W+1],rn=x[q+W+2]-k[z+W+2],K=x[q+W+3]-k[z+W+3];R+=H*H,V+=J*J,$+=rn*rn,Y+=K*K}let X=R+V+($+Y);for(;W<I;W++){const H=x[q+W]-k[z+W];X+=H*H}X<L&&(L=X)}L>F&&(F=L,j=G)}return j},O=async(x,M,I,k=Gs,U=1)=>{if(g)throw new Error("GpuVladRunner has been disposed.");const v=M>0?Math.floor(x.length/M):0,_=Math.floor(I);if(await l||M<=0||(M&3)!==0||_<1||v<_||v>zs)return null;const j=v*M*4,F=_*M*4,N=_*4,G=F,q=N,L=F+q,D=Math.ceil(v/Lo);if(j>a||F>a||N>a||D>u||_>u)return null;const{codebook:z}=js(x,M,_,U);if(k<=0)return{codebook:z,words:_,iterations:0};const R=M>>>2,V=_*M,$=new Float32Array(_);for(let sn=0;sn<_;sn++){const bn=sn*M;let Sn=0;for(let In=0;In<M;In++){const Q=z[bn+In];Sn+=Q*Q}$[sn]=Sn}const Y=GPUBufferUsage,W=n.createBuffer({size:16,usage:Y.UNIFORM|Y.COPY_DST}),X=n.createBuffer({size:Math.max(ze,j),usage:Y.STORAGE|Y.COPY_DST}),H=n.createBuffer({size:Math.max(ze,F),usage:Y.STORAGE|Y.COPY_DST|Y.COPY_SRC}),J=n.createBuffer({size:Math.max(ze,N),usage:Y.STORAGE|Y.COPY_DST}),rn=n.createBuffer({size:Math.max(ze,G),usage:Y.STORAGE|Y.COPY_DST}),K=n.createBuffer({size:Math.max(ze,q),usage:Y.STORAGE|Y.COPY_DST|Y.COPY_SRC}),on=n.createBuffer({size:Math.max(ze,L),usage:Y.COPY_DST|Y.MAP_READ});let tn=0;try{const sn=new Uint32Array([v,R,_,0]);n.queue.writeBuffer(W,0,sn),n.queue.writeBuffer(X,0,x.buffer,x.byteOffset,j),n.queue.writeBuffer(H,0,z.buffer,z.byteOffset,F),n.queue.writeBuffer(J,0,$.buffer,$.byteOffset,N);const bn=n.createBindGroup({layout:f.getBindGroupLayout(0),entries:[{binding:12,resource:{buffer:W}},{binding:13,resource:{buffer:X}},{binding:14,resource:{buffer:H}},{binding:15,resource:{buffer:J}},{binding:16,resource:{buffer:rn}},{binding:17,resource:{buffer:K}}]}),Sn=n.createBindGroup({layout:i.getBindGroupLayout(0),entries:[{binding:12,resource:{buffer:W}},{binding:20,resource:{buffer:rn}},{binding:21,resource:{buffer:K}},{binding:22,resource:{buffer:H}},{binding:23,resource:{buffer:J}}]}),In=n.createCommandEncoder();for(;tn<k;tn++){In.clearBuffer(rn,0,G),In.clearBuffer(K,0,q);const Z=In.beginComputePass();Z.setPipeline(f),Z.setBindGroup(0,bn),Z.dispatchWorkgroups(D,1,1),Z.setPipeline(i),Z.setBindGroup(0,Sn),Z.dispatchWorkgroups(_,1,1),Z.end()}In.copyBufferToBuffer(H,0,on,0,F),In.copyBufferToBuffer(K,0,on,F,q),n.queue.submit([In.finish()]),await on.mapAsync(GPUMapMode.READ,0,L);const Q=[];try{const Z=on.getMappedRange(0,L),nn=new Float32Array(Z,0,V),fn=new Uint32Array(Z,F,_);z.set(nn);for(let xn=0;xn<_;xn++)fn[xn]===0&&Q.push(xn)}finally{on.unmap()}if(Q.length>0){const Z=new Set(Q),nn=new Set;for(const fn of Q){const xn=C(x,v,M,z,_,Z,nn);nn.add(xn),Z.delete(fn);const Gn=xn*M;z.set(x.subarray(Gn,Gn+M),fn*M)}}}finally{W.destroy(),X.destroy(),H.destroy(),J.destroy(),rn.destroy(),K.destroy(),on.destroy()}return{codebook:z,words:_,iterations:tn}};return{encodeBatch:(x,M,I,k)=>m(()=>A(x,M,I,k)),encodeResidentBatch:(x,M,I,k)=>m(()=>E(x,M,I,k)),topK:(x,M,I,k)=>m(()=>T(x,M,I,k)),trainCodebook:(x,M,I,k,U)=>m(()=>O(x,M,I,k,U)),dispose(){g||(g=!0,p.finally(b))}}}const we={SIMPLE_PINHOLE:0,PINHOLE:1,SIMPLE_RADIAL:2,RADIAL:3,OPENCV:4,OPENCV_FISHEYE:5,FULL_OPENCV:6,FOV:7,SIMPLE_RADIAL_FISHEYE:8,RADIAL_FISHEYE:9,THIN_PRISM_FISHEYE:10,RAD_TAN_THIN_PRISM_FISHEYE:11,SIMPLE_DIVISION:12,DIVISION:13,SIMPLE_FISHEYE:14,FISHEYE:15,EUCM:16,EQUIRECTANGULAR:17};BigInt(-1);const da={[we.SIMPLE_PINHOLE]:{id:we.SIMPLE_PINHOLE,colmapName:"SIMPLE_PINHOLE",displayName:"Simple Pinhole",paramNames:["f","cx","cy"],family:"pinhole",projectionClass:"none"},[we.PINHOLE]:{id:we.PINHOLE,colmapName:"PINHOLE",displayName:"Pinhole",paramNames:["fx","fy","cx","cy"],family:"pinhole",projectionClass:"none"},[we.SIMPLE_RADIAL]:{id:we.SIMPLE_RADIAL,colmapName:"SIMPLE_RADIAL",displayName:"Simple Radial",paramNames:["f","cx","cy","k"],family:"pinhole",projectionClass:"perspective-radial"},[we.RADIAL]:{id:we.RADIAL,colmapName:"RADIAL",displayName:"Radial",paramNames:["f","cx","cy","k1","k2"],family:"pinhole",projectionClass:"perspective-radial"},[we.OPENCV]:{id:we.OPENCV,colmapName:"OPENCV",displayName:"OpenCV",paramNames:["fx","fy","cx","cy","k1","k2","p1","p2"],family:"pinhole",projectionClass:"perspective-radial"},[we.OPENCV_FISHEYE]:{id:we.OPENCV_FISHEYE,colmapName:"OPENCV_FISHEYE",displayName:"OpenCV Fisheye",paramNames:["fx","fy","cx","cy","k1","k2","k3","k4"],family:"fisheye",projectionClass:"fisheye"},[we.FULL_OPENCV]:{id:we.FULL_OPENCV,colmapName:"FULL_OPENCV",displayName:"Full OpenCV",paramNames:["fx","fy","cx","cy","k1","k2","p1","p2","k3","k4","k5","k6"],family:"pinhole",projectionClass:"perspective-radial"},[we.FOV]:{id:we.FOV,colmapName:"FOV",displayName:"FOV",paramNames:["fx","fy","cx","cy","ω"],family:"pinhole",projectionClass:"fov"},[we.SIMPLE_RADIAL_FISHEYE]:{id:we.SIMPLE_RADIAL_FISHEYE,colmapName:"SIMPLE_RADIAL_FISHEYE",displayName:"Simple Radial Fisheye",paramNames:["f","cx","cy","k"],family:"fisheye",projectionClass:"fisheye"},[we.RADIAL_FISHEYE]:{id:we.RADIAL_FISHEYE,colmapName:"RADIAL_FISHEYE",displayName:"Radial Fisheye",paramNames:["f","cx","cy","k1","k2"],family:"fisheye",projectionClass:"fisheye"},[we.THIN_PRISM_FISHEYE]:{id:we.THIN_PRISM_FISHEYE,colmapName:"THIN_PRISM_FISHEYE",displayName:"Thin Prism Fisheye",paramNames:["fx","fy","cx","cy","k1","k2","p1","p2","k3","k4","sx1","sy1"],family:"fisheye",projectionClass:"fisheye"},[we.RAD_TAN_THIN_PRISM_FISHEYE]:{id:we.RAD_TAN_THIN_PRISM_FISHEYE,colmapName:"RAD_TAN_THIN_PRISM_FISHEYE",displayName:"Rad-Tan Thin Prism",paramNames:["fx","fy","cx","cy","k1","k2","k3","k4","k5","k6","p1","p2","sx1","sy1","sx2","sy2"],family:"fisheye",projectionClass:"fisheye-radtan"},[we.SIMPLE_DIVISION]:{id:we.SIMPLE_DIVISION,colmapName:"SIMPLE_DIVISION",displayName:"Simple Division",paramNames:["f","cx","cy","k"],family:"pinhole",projectionClass:"division"},[we.DIVISION]:{id:we.DIVISION,colmapName:"DIVISION",displayName:"Division",paramNames:["fx","fy","cx","cy","k"],family:"pinhole",projectionClass:"division"},[we.SIMPLE_FISHEYE]:{id:we.SIMPLE_FISHEYE,colmapName:"SIMPLE_FISHEYE",displayName:"Simple Fisheye",paramNames:["f","cx","cy"],family:"fisheye",projectionClass:"fisheye"},[we.FISHEYE]:{id:we.FISHEYE,colmapName:"FISHEYE",displayName:"Fisheye",paramNames:["fx","fy","cx","cy"],family:"fisheye",projectionClass:"fisheye"},[we.EUCM]:{id:we.EUCM,colmapName:"EUCM",displayName:"EUCM",paramNames:["fx","fy","cx","cy","alpha","beta"],family:"pinhole",projectionClass:"eucm"},[we.EQUIRECTANGULAR]:{id:we.EQUIRECTANGULAR,colmapName:"EQUIRECTANGULAR",displayName:"Equirectangular",paramNames:["w","h"],family:"spherical",projectionClass:"spherical"}};Object.values(da).forEach(n=>{Object.freeze(n),Object.freeze(n.paramNames)});Object.freeze(da);new Map(Object.values(da).map(n=>[n.colmapName,n.id]));const ea={x:0,y:0,j11:1,j12:0,j22:1,det:1,valid:!0};function To(n,e,t,o,r,s,c=0,f=0,i=0,l=0,a=ea){const u=n*n+e*e,d=u*u,h=d*u,g=f!==0||i!==0||l!==0,p=1+t*u+o*d+c*h,y=g?1+f*u+i*d+l*h:1;if(!Number.isFinite(y)||Math.abs(y)<1e-12)return a.x=NaN,a.y=NaN,a.j11=NaN,a.j12=NaN,a.j22=NaN,a.det=NaN,a.valid=!1,!1;const m=g?p/y:p,b=t+2*o*u+3*c*d,B=g?(b*y-p*(f+2*i*u+3*l*d))/(y*y):b,w=2*n*e,P=2*r*e,A=2*s*n;return a.x=n*m+r*w+s*(u+2*n*n),a.y=e*m+r*(u+2*e*e)+s*w,a.j11=m+2*n*n*B+P+6*s*n,a.j12=w*B+2*r*n+s*e*2,a.j22=m+2*e*e*B+6*r*e+A,a.det=a.j11*a.j22-a.j12*a.j12,a.valid=Number.isFinite(a.x)&&Number.isFinite(a.y)&&a.det>0&&a.j11>0&&a.j22>0,a.valid}function Xs(n,e,t,o,r,s,c=0,f=0,i=0,l=0,a=ea,u=20,d=1e-20,h=$s){if(t===0&&o===0&&r===0&&s===0&&c===0&&f===0&&i===0&&l===0)return a.x=n,a.y=e,a.valid=!0,!0;let g=n,p=e,y=!1;const m=ea;for(let P=0;P<u;P++){const A=g*g+p*p,S=A*A,E=S*A,T=f!==0||i!==0||l!==0,C=1+t*A+o*S+c*E,O=T?1+f*A+i*S+l*E:1;if(!Number.isFinite(O)||Math.abs(O)<1e-12){y=!0;break}const x=T?C/O:C,M=t+2*o*A+3*c*S,I=T?(M*O-C*(f+2*i*A+3*l*S))/(O*O):M,k=2*g*p,U=g*x+r*k+s*(A+2*g*g)-n,v=p*x+r*(A+2*p*p)+s*k-e,_=x+2*g*g*I+2*r*p+6*s*g,j=k*I+2*r*g+2*s*p,F=x+2*p*p*I+6*r*p+2*s*g,N=_*F-j*j;if(!Number.isFinite(N)||Math.abs(N)<1e-15)break;const G=(F*U-j*v)/N,q=(_*v-j*U)/N;if(g-=G,p-=q,G*G+q*q<d)break}if(y||!Number.isFinite(g)||!Number.isFinite(p))return a.x=n,a.y=e,a.valid=!1,!1;const b=To(g,p,t,o,r,s,c,f,i,l,m),B=Math.hypot(m.x-n,m.y-e),w=b&&B<=h;return w?(a.x=g,a.y=p,a.valid=!0):(a.x=n,a.y=e,a.valid=!1),w}const $s=.001,yn={SIMPLE_PINHOLE:0,PINHOLE:1,SIMPLE_RADIAL:2,RADIAL:3,OPENCV:4,FULL_OPENCV:5},oe=12,er=1e-9,Ao=[{kind:yn.SIMPLE_PINHOLE,numFocal:1,numExtra:0,numParams:3},{kind:yn.PINHOLE,numFocal:2,numExtra:0,numParams:4},{kind:yn.SIMPLE_RADIAL,numFocal:1,numExtra:1,numParams:4},{kind:yn.RADIAL,numFocal:1,numExtra:2,numParams:5},{kind:yn.OPENCV,numFocal:2,numExtra:4,numParams:8},{kind:yn.FULL_OPENCV,numFocal:2,numExtra:8,numParams:12}],We={x:0,y:0,j11:1,j12:0,j22:1,det:1,valid:!0};function bi(n){switch(n){case yn.SIMPLE_PINHOLE:return we.SIMPLE_PINHOLE;case yn.PINHOLE:return we.PINHOLE;case yn.SIMPLE_RADIAL:return we.SIMPLE_RADIAL;case yn.RADIAL:return we.RADIAL;case yn.OPENCV:return we.OPENCV;case yn.FULL_OPENCV:return we.FULL_OPENCV}}function Vt(n,e,t){const o=e*oe;if(t===yn.PINHOLE||t===yn.OPENCV||t===yn.FULL_OPENCV)return[n[o],n[o+1],n[o+2],n[o+3]];const r=n[o];return[r,r,n[o+1],n[o+2]]}function ma(n,e,t,o){const r=Ao[n],s=[];if(e)for(let c=0;c<r.numFocal;c++)s.push(c);if(t&&s.push(r.numFocal,r.numFocal+1),o)for(let c=0;c<r.numExtra;c++)s.push(r.numFocal+2+c);return s}function zt(n,e,t,o,r,s,c,f){if(!(s>er))return!1;const i=1/s,l=o*i,a=r*i,u=e*oe;let d=l,h=a,g,p,y,m;if(t===yn.SIMPLE_PINHOLE){if(g=n[u],!(g>0))return!1;p=g,y=n[u+1],m=n[u+2]}else if(t===yn.PINHOLE){if(g=n[u],p=n[u+1],!(g>0)||!(p>0))return!1;y=n[u+2],m=n[u+3]}else if(t===yn.SIMPLE_RADIAL){if(g=n[u],!(g>0))return!1;p=g,y=n[u+1],m=n[u+2];const w=n[u+3],P=l*l+a*a,A=1+w*P;d=l*A,h=a*A;const S=A+2*l*l*w,E=2*l*a*w,T=A+2*a*a*w,C=S*T-E*E;if(!Number.isFinite(d)||!Number.isFinite(h)||!(C>0)||!(S>0)||!(T>0))return!1}else if(t===yn.RADIAL){if(g=n[u],!(g>0))return!1;p=g,y=n[u+1],m=n[u+2];const w=n[u+3],P=n[u+4],A=l*l+a*a,S=A*A,E=1+w*A+P*S,T=w+2*P*A;d=l*E,h=a*E;const C=E+2*l*l*T,O=2*l*a*T,x=E+2*a*a*T,M=C*x-O*O;if(!Number.isFinite(d)||!Number.isFinite(h)||!(M>0)||!(C>0)||!(x>0))return!1}else{let w=0,P=0,A=0,S=0,E=0,T=0,C=0,O=0;if(t===yn.OPENCV){if(g=n[u],p=n[u+1],!(g>0)||!(p>0))return!1;y=n[u+2],m=n[u+3],w=n[u+4],P=n[u+5],A=n[u+6],S=n[u+7]}else{if(g=n[u],p=n[u+1],!(g>0)||!(p>0))return!1;y=n[u+2],m=n[u+3],w=n[u+4],P=n[u+5],A=n[u+6],S=n[u+7],E=n[u+8],T=n[u+9],C=n[u+10],O=n[u+11]}if(!To(l,a,w,P,A,S,E,T,C,O,We)||!We.valid)return!1;d=We.x,h=We.y}const b=g*d+y,B=p*h+m;return!Number.isFinite(b)||!Number.isFinite(B)?!1:(c[f]=b,c[f+1]=B,!0)}function hi(n,e,t,o,r,s,c,f,i){if(!(s>er))return!1;const l=1/s,a=o*l,u=r*l,d=e*oe,h=oe;let g=a,p=u,y=1,m=0,b=0,B=1,w,P,A,S;if(t===yn.SIMPLE_PINHOLE){if(w=n[d],!(w>0))return!1;P=w,A=n[d+1],S=n[d+2],i[0]=g,i[1]=1,i[2]=0,i[h]=p,i[h+1]=0,i[h+2]=1}else if(t===yn.PINHOLE){if(w=n[d],P=n[d+1],!(w>0)||!(P>0))return!1;A=n[d+2],S=n[d+3],i[0]=g,i[1]=0,i[2]=1,i[3]=0,i[h]=0,i[h+1]=p,i[h+2]=0,i[h+3]=1}else if(t===yn.SIMPLE_RADIAL){if(w=n[d],!(w>0))return!1;P=w,A=n[d+1],S=n[d+2];const I=n[d+3],k=a*a+u*u,U=1+I*k;g=a*U,p=u*U,y=U+2*a*a*I,m=2*a*u*I,b=m,B=U+2*u*u*I;const v=y*B-m*m;if(!Number.isFinite(g)||!Number.isFinite(p)||!(v>0)||!(y>0)||!(B>0))return!1;i[0]=g,i[1]=1,i[2]=0,i[3]=w*a*k,i[h]=p,i[h+1]=0,i[h+2]=1,i[h+3]=P*u*k}else if(t===yn.RADIAL){if(w=n[d],!(w>0))return!1;P=w,A=n[d+1],S=n[d+2];const I=n[d+3],k=n[d+4],U=a*a+u*u,v=U*U,_=1+I*U+k*v,j=I+2*k*U;g=a*_,p=u*_,y=_+2*a*a*j,m=2*a*u*j,b=m,B=_+2*u*u*j;const F=y*B-m*m;if(!Number.isFinite(g)||!Number.isFinite(p)||!(F>0)||!(y>0)||!(B>0))return!1;i[0]=g,i[1]=1,i[2]=0,i[3]=w*a*U,i[4]=w*a*v,i[h]=p,i[h+1]=0,i[h+2]=1,i[h+3]=P*u*U,i[h+4]=P*u*v}else{i.fill(0);let I=0,k=0,U=0,v=0,_=0,j=0,F=0,N=0;if(t===yn.OPENCV){if(w=n[d],P=n[d+1],!(w>0)||!(P>0))return!1;A=n[d+2],S=n[d+3],I=n[d+4],k=n[d+5],U=n[d+6],v=n[d+7]}else{if(w=n[d],P=n[d+1],!(w>0)||!(P>0))return!1;A=n[d+2],S=n[d+3],I=n[d+4],k=n[d+5],U=n[d+6],v=n[d+7],_=n[d+8],j=n[d+9],F=n[d+10],N=n[d+11]}if(!To(a,u,I,k,U,v,_,j,F,N,We)||!We.valid)return!1;g=We.x,p=We.y,y=We.j11,m=We.j12,b=We.j12,B=We.j22;const G=a*a+u*u,q=G*G;if(t===yn.OPENCV){const L=2*a*u;i[0]=g,i[2]=1,i[4]=w*a*G,i[5]=w*a*q,i[6]=w*L,i[7]=w*(G+2*a*a),i[h+1]=p,i[h+3]=1,i[h+4]=P*u*G,i[h+5]=P*u*q,i[h+6]=P*(G+2*u*u),i[h+7]=P*L}else{const L=q*G,D=1+I*G+k*q+_*L,R=1/(1+j*G+F*q+N*L),V=D*R*R,$=2*a*u;i[0]=g,i[2]=1,i[4]=w*a*G*R,i[5]=w*a*q*R,i[6]=w*$,i[7]=w*(G+2*a*a),i[8]=w*a*L*R,i[9]=-w*a*G*V,i[10]=-w*a*q*V,i[11]=-w*a*L*V,i[h+1]=p,i[h+3]=1,i[h+4]=P*u*G*R,i[h+5]=P*u*q*R,i[h+6]=P*(G+2*u*u),i[h+7]=P*$,i[h+8]=P*u*L*R,i[h+9]=-P*u*G*V,i[h+10]=-P*u*q*V,i[h+11]=-P*u*L*V}}const E=w*g+A,T=P*p+S;if(!Number.isFinite(E)||!Number.isFinite(T))return!1;c[0]=E,c[1]=T;const C=w*y,O=w*m,x=P*b,M=P*B;return f[0]=C*l,f[1]=O*l,f[2]=-(C*a+O*u)*l,f[3]=x*l,f[4]=M*l,f[5]=-(x*a+M*u)*l,!0}function Uo(n,e,t,o,r,s,c){if(t===yn.SIMPLE_PINHOLE||t===yn.PINHOLE)return s[c]=o,s[c+1]=r,!0;const f=e*oe;let i=0,l=0,a=0,u=0,d=0,h=0,g=0,p=0;return t===yn.SIMPLE_RADIAL?i=n[f+3]:t===yn.RADIAL?(i=n[f+3],l=n[f+4]):t===yn.OPENCV?(i=n[f+4],l=n[f+5],a=n[f+6],u=n[f+7]):t===yn.FULL_OPENCV&&(i=n[f+4],l=n[f+5],a=n[f+6],u=n[f+7],d=n[f+8],h=n[f+9],g=n[f+10],p=n[f+11]),Xs(o,r,i,l,a,u,d,h,g,p,We,20,1e-20,.001)&&We.x*We.x+We.y*We.y<=100?(s[c]=We.x,s[c+1]=We.y,!0):(s[c]=o,s[c+1]=r,!1)}function Fr(n,e,t,o,r,s=.1,c=10,f=1){const i=e*oe,l=Ao[t];for(let p=0;p<l.numParams;p++)if(!Number.isFinite(n[i+p]))return!0;const a=Math.max(1,o,r),[u,d,h,g]=Vt(n,e,t);if(u<s*a||u>c*a||d<s*a||d>c*a||o>0&&(h<-o*.5||h>o*1.5)||r>0&&(g<-r*.5||g>r*1.5))return!0;for(let p=0;p<l.numExtra;p++)if(Math.abs(n[i+l.numFocal+2+p])>f)return!0;return!1}function Ga(n,e=yn.OPENCV){const t=e===yn.FULL_OPENCV?yn.OPENCV:e;if(n===t)return null;let o=null;switch(n){case yn.SIMPLE_PINHOLE:o=yn.SIMPLE_RADIAL;break;case yn.PINHOLE:o=yn.OPENCV;break;case yn.SIMPLE_RADIAL:o=yn.RADIAL;break;case yn.RADIAL:o=yn.OPENCV;break;default:return null}return o>t?null:o}function Na(n,e,t,o){if(t===o)return;const r=e*oe,[s,c,f,i]=Vt(n,e,t);let l=0,a=0,u=0,d=0;switch(t===yn.SIMPLE_RADIAL?l=n[r+3]:t===yn.RADIAL?(l=n[r+3],a=n[r+4]):(t===yn.OPENCV||t===yn.FULL_OPENCV)&&(l=n[r+4],a=n[r+5],u=n[r+6],d=n[r+7]),n.fill(0,r,r+oe),o){case yn.SIMPLE_PINHOLE:n[r]=s,n[r+1]=f,n[r+2]=i;break;case yn.PINHOLE:n[r]=s,n[r+1]=c,n[r+2]=f,n[r+3]=i;break;case yn.SIMPLE_RADIAL:n[r]=s,n[r+1]=f,n[r+2]=i,n[r+3]=l;break;case yn.RADIAL:n[r]=s,n[r+1]=f,n[r+2]=i,n[r+3]=l,n[r+4]=a;break;case yn.OPENCV:case yn.FULL_OPENCV:n[r]=s,n[r+1]=c,n[r+2]=f,n[r+3]=i,n[r+4]=l,n[r+5]=a,n[r+6]=u,n[r+7]=d;break}}const zo=new Float64Array(2);function Zs(n,e,t,o,r){const s=e*oe,[c,f,i,l]=Vt(n,e,t);if(!Number.isFinite(c)||!Number.isFinite(f)||!Number.isFinite(i)||!Number.isFinite(l)||!(c>0)||!(f>0))return!1;if(t===yn.SIMPLE_PINHOLE||t===yn.PINHOLE)return!0;let a=0,u=0,d=0,h=0,g=0,p=0,y=0,m=0;if(t===yn.SIMPLE_RADIAL)a=n[s+3];else if(t===yn.RADIAL)a=n[s+3],u=n[s+4];else if(t===yn.OPENCV){if(a=n[s+4],u=n[s+5],d=n[s+6],h=n[s+7],Math.abs(d)>.03||Math.abs(h)>.03||Math.abs(c-f)/Math.max(c,f)>.03)return!1}else if(a=n[s+4],u=n[s+5],d=n[s+6],h=n[s+7],g=n[s+8],p=n[s+9],y=n[s+10],m=n[s+11],Math.abs(d)>.03||Math.abs(h)>.03||Math.abs(c-f)/Math.max(c,f)>.03)return!1;if(!Number.isFinite(a)||!Number.isFinite(u)||!Number.isFinite(d)||!Number.isFinite(h)||!Number.isFinite(g)||!Number.isFinite(p)||!Number.isFinite(y)||!Number.isFinite(m)||Math.abs(a)>.65||Math.abs(u)>.45||!(o>0)||!(r>0))return!1;const b=6,B=1/c,w=1/f;for(let P=0;P<=b;P++){const A=P/b*r,S=(A-l)*w;for(let E=0;E<=b;E++){const T=E/b*o,C=(T-i)*B;if(!Uo(n,e,t,C,S,zo,0))return!1;const O=zo[0],x=zo[1];if(!To(O,x,a,u,d,h,g,p,y,m,We)||!We.valid||!(We.det>.1)||!(We.j11>.1)||!(We.j22>.1))return!1;if((E===0||E===b)&&(P===0||P===b)){const I=c*We.x+i,k=f*We.y+l;if(!Number.isFinite(I)||!Number.isFinite(k)||Math.hypot(I-T,k-A)>.1)return!1}}}return!0}var Js=`// ---------------------------------------------------------------------------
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
`;const ja=new WeakMap;function cn(n,e){return{binding:n,visibility:GPUShaderStage.COMPUTE,buffer:{type:e}}}async function Bt(n,e,t,o){const r=n.createBindGroupLayout({label:`keystone-ba:${t}:bgl`,entries:o}),s=n.createPipelineLayout({label:`keystone-ba:${t}:pl`,bindGroupLayouts:[r]}),c=await n.createComputePipelineAsync({label:`keystone-ba:${t}`,layout:s,compute:{module:e,entryPoint:t}});return{layout:r,pipeline:c}}function Qs(n){const e=ja.get(n);if(e)return e;const t=(async()=>{n.pushErrorScope("validation"),n.pushErrorScope("out-of-memory");try{const o=n.createShaderModule({label:"keystone-gpu-schur-ba",code:Js}),r=cn(0,"uniform"),s=cn(31,"uniform"),[c,f,i,l,a,u,d,h,g,p,y,m,b,B,w,P,A,S]=await Promise.all([Bt(n,o,"evalObs",[r,cn(1,"read-only-storage"),cn(2,"read-only-storage"),cn(3,"read-only-storage"),cn(4,"read-only-storage"),cn(5,"storage"),cn(7,"storage"),cn(11,"storage")]),Bt(n,o,"reducePoints",[r,cn(12,"read-only-storage"),cn(6,"read-only-storage"),cn(13,"storage"),cn(9,"storage"),cn(11,"storage")]),Bt(n,o,"invertPointsAndRhsObs",[r,cn(12,"read-only-storage"),cn(14,"read-only-storage"),cn(6,"read-only-storage"),cn(15,"storage"),cn(9,"storage"),cn(11,"storage")]),Bt(n,o,"buildPoseBlocks",[r,cn(2,"read-only-storage"),cn(17,"read-only-storage"),cn(1,"read-only-storage"),cn(8,"read-only-storage"),cn(23,"storage")]),Bt(n,o,"buildPoseSchurBlocks",[r,cn(2,"read-only-storage"),cn(17,"read-only-storage"),cn(1,"read-only-storage"),cn(6,"read-only-storage"),cn(8,"read-only-storage"),cn(16,"read-only-storage"),cn(22,"storage")]),Bt(n,o,"buildCamBlocksChunked",[r,cn(19,"read-only-storage"),cn(2,"read-only-storage"),cn(18,"read-only-storage"),cn(1,"read-only-storage"),cn(8,"read-only-storage"),cn(26,"storage")]),Bt(n,o,"reducePoses",[r,cn(2,"read-only-storage"),cn(17,"read-only-storage"),cn(1,"read-only-storage"),cn(10,"read-only-storage"),cn(8,"read-only-storage"),cn(20,"storage")]),Bt(n,o,"reduceCamsChunked",[r,cn(19,"read-only-storage"),cn(18,"read-only-storage"),cn(2,"read-only-storage"),cn(1,"read-only-storage"),cn(10,"read-only-storage"),cn(8,"read-only-storage"),cn(24,"storage")]),Bt(n,o,"schurMatVecPoints",[r,cn(12,"read-only-storage"),cn(1,"read-only-storage"),cn(2,"read-only-storage"),cn(8,"read-only-storage"),cn(6,"read-only-storage"),cn(16,"read-only-storage"),cn(27,"read-only-storage"),cn(9,"storage")]),Bt(n,o,"backSubstituteX",[r,cn(12,"read-only-storage"),cn(1,"read-only-storage"),cn(2,"read-only-storage"),cn(8,"read-only-storage"),cn(6,"read-only-storage"),cn(16,"read-only-storage"),cn(35,"read-only-storage"),cn(29,"storage")]),Bt(n,o,"evalModelChange",[r,cn(1,"read-only-storage"),cn(2,"read-only-storage"),cn(6,"read-only-storage"),cn(8,"read-only-storage"),cn(30,"read-only-storage"),cn(35,"read-only-storage"),cn(11,"storage")]),Bt(n,o,"evalTrialCost",[r,cn(1,"read-only-storage"),cn(2,"read-only-storage"),cn(3,"read-only-storage"),cn(4,"read-only-storage"),cn(30,"read-only-storage"),cn(6,"read-only-storage"),cn(11,"storage")]),Bt(n,o,"pcgInitSetup",[s,cn(32,"storage"),cn(34,"storage"),cn(39,"storage")]),Bt(n,o,"pcgApplyBlocks",[s,cn(33,"read-only-storage"),cn(34,"storage"),cn(36,"read-only-storage"),cn(37,"read-only-storage")]),Bt(n,o,"pcgInitDot",[s,cn(32,"storage"),cn(34,"storage"),cn(28,"storage"),cn(39,"storage")]),Bt(n,o,"pcgFoldApAndDot",[s,cn(2,"read-only-storage"),cn(19,"read-only-storage"),cn(27,"read-only-storage"),cn(32,"storage"),cn(34,"storage"),cn(21,"read-only-storage"),cn(25,"read-only-storage"),cn(39,"storage")]),Bt(n,o,"pcgStepPrimal",[s,cn(32,"storage"),cn(34,"storage"),cn(27,"read-only-storage"),cn(38,"read-only-storage"),cn(39,"storage")]),Bt(n,o,"pcgStepBeta",[s,cn(32,"storage"),cn(35,"read-only-storage"),cn(28,"storage"),cn(39,"storage")])]),E=await n.popErrorScope(),T=await n.popErrorScope();return E||T?null:{evalObs:c,reducePoints:f,invertPointsAndRhsObs:i,buildPoseBlocks:l,buildPoseSchurBlocks:a,buildCamBlocksChunked:u,reducePoses:d,reduceCamsChunked:h,schurMatVecPoints:g,backSubstituteX:p,evalModelChange:y,evalTrialCost:m,pcgInitSetup:b,pcgApplyBlocks:B,pcgInitDot:w,pcgFoldApAndDot:P,pcgStepPrimal:A,pcgStepBeta:S}}catch{try{await n.popErrorScope()}catch{}try{await n.popErrorScope()}catch{}return null}})();return ja.set(n,t),t}function nc(n,e,t,o,r){const s=n.createBuffer({label:`keystone-ba:${t}`,size:o,usage:r});return e.push(s),s}function Zt(n,e,t){t instanceof ArrayBuffer?n.queue.writeBuffer(e,0,t):n.queue.writeBuffer(e,0,t.buffer,t.byteOffset,t.byteLength)}function ec(n,e,t){return n.createBindGroup({layout:e.layout,entries:t.map(([o,r])=>({binding:o,resource:{buffer:r}}))})}function pa(n,e,t,o,r,s,c){const f=n*n+e*e+t*t;let i,l;if(f<1e-12)i=1-f/6,l=.5-f/24;else{const _=Math.sqrt(f);i=Math.sin(_)/_,l=(1-Math.cos(_))/f}const a=n*n,u=e*e,d=t*t,h=n*e,g=n*t,p=e*t,y=1-l*(u+d),m=l*h-i*t,b=l*g+i*e,B=l*h+i*t,w=1-l*(a+d),P=l*p-i*n,A=l*g-i*e,S=l*p+i*n,E=1-l*(a+u),T=o[r],C=o[r+1],O=o[r+2],x=o[r+3],M=o[r+4],I=o[r+5],k=o[r+6],U=o[r+7],v=o[r+8];s[c]=y*T+m*x+b*k,s[c+1]=y*C+m*M+b*U,s[c+2]=y*O+m*I+b*v,s[c+3]=B*T+w*x+P*k,s[c+4]=B*C+w*M+P*U,s[c+5]=B*O+w*I+P*v,s[c+6]=A*T+S*x+E*k,s[c+7]=A*C+S*M+E*U,s[c+8]=A*O+S*I+E*v}function tc(n,e,t,o,r,s,c,f){if(!(n>0)||!(o>0)||!(s>0)||!Number.isFinite(n)||!Number.isFinite(o)||!Number.isFinite(s)||!Number.isFinite(e)||!Number.isFinite(t)||!Number.isFinite(r))return!1;const i=1/Math.sqrt(n),l=1/Math.sqrt(o),a=1/Math.sqrt(s),u=e*i*l,d=t*i*a,h=r*l*a,g=1-h*h,p=-(u-h*d),y=u*h-d,m=1-d*d,b=-(h-u*d),B=1-u*u,w=g+u*p+d*y;if(!Number.isFinite(w)||!(w>1e-12)||!(g>0)||!(m>0)||!(B>0))return!1;const P=1/w,A=g*P*i*i,S=p*P*i*l,E=y*P*i*a,T=m*P*l*l,C=b*P*l*a,O=B*P*a*a;return!Number.isFinite(A)||!Number.isFinite(S)||!Number.isFinite(E)||!Number.isFinite(T)||!Number.isFinite(C)||!Number.isFinite(O)?!1:(c[f]=A,c[f+1]=S,c[f+2]=E,c[f+3]=S,c[f+4]=T,c[f+5]=C,c[f+6]=E,c[f+7]=C,c[f+8]=O,!0)}const co=32;let Vo=new Int32Array(0),qo=new Int32Array(0);function rc(n){return Vo.length<n&&(Vo=new Int32Array(n)),qo.length<n&&(qo=new Int32Array(n)),{firstNz:Vo,active:qo}}function wi(n,e,t,o,r){if(o===0)return!0;const s=r&&r.length>=o?r:new Float64Array(o);if(o<=co){for(let i=0;i<o;i++){const l=i*o;for(let a=0;a<=i;a++){const u=a*o;let d=n[l+a],h=0,g=0,p=0,y=0,m=0;for(;h+3<a;h+=4)g+=n[l+h]*n[u+h],p+=n[l+h+1]*n[u+h+1],y+=n[l+h+2]*n[u+h+2],m+=n[l+h+3]*n[u+h+3];for(d-=g+p+(y+m);h<a;h++)d-=n[l+h]*n[u+h];if(i===a){if(!(d>0)||!Number.isFinite(d))return!1;const b=Math.sqrt(d);n[l+i]=b,s[i]=1/b}else n[l+a]=d*s[a]}}for(let i=0;i<o;i++){const l=i*o;let a=e[i],u=0;for(;u+3<i;u+=4)a-=n[l+u]*t[u]+n[l+u+1]*t[u+1]+n[l+u+2]*t[u+2]+n[l+u+3]*t[u+3];for(;u<i;u++)a-=n[l+u]*t[u];t[i]=a*s[i]}for(let i=o-1;i>=0;i--){const l=t[i]*s[i];if(!Number.isFinite(l))return!1;t[i]=l;const a=i*o;for(let u=0;u<i;u++)t[u]-=n[a+u]*l}return!0}const{firstNz:c,active:f}=rc(o);for(let i=0;i<o;i++){const l=i*o;let a=i;for(let u=0;u<i;u++)if(n[l+u]!==0){a=u;break}c[i]=a}for(let i=0;i<o;i+=co){const l=i+co<o?i+co:o;for(let d=i;d<l;d++){const h=d*o;for(let g=i;g<=d;g++){const p=g*o;let y=n[h+g],m=i;for(;m+3<g;m+=4)y-=n[h+m]*n[p+m]+n[h+m+1]*n[p+m+1]+n[h+m+2]*n[p+m+2]+n[h+m+3]*n[p+m+3];for(;m<g;m++)y-=n[h+m]*n[p+m];if(d===g){if(!(y>0)||!Number.isFinite(y))return!1;const b=Math.sqrt(y);n[h+d]=b,s[d]=1/b}else n[h+g]=y*s[g]}}if(l>=o)break;let a=0;for(let d=l;d<o;d++){const h=c[d];if(h>=l)continue;const g=d*o;let p=!1;const y=h>i?h:i;for(let m=y;m<l;m++)if(n[g+m]!==0){p=!0;break}p&&(f[a++]=d)}if(a===0)continue;for(let d=0;d<a;d++){const h=f[d],g=h*o,p=c[h],y=p>i?p:i;for(let m=y;m<l;m++){const b=m*o;let B=n[g+m],w=y;for(;w+3<m;w+=4)B-=n[g+w]*n[b+w]+n[g+w+1]*n[b+w+1]+n[g+w+2]*n[b+w+2]+n[g+w+3]*n[b+w+3];for(;w<m;w++)B-=n[g+w]*n[b+w];n[g+m]=B*s[m]}}let u=0;for(;u+3<a;u+=4){const d=f[u]*o,h=f[u+1]*o,g=f[u+2]*o,p=f[u+3]*o;let y=0;for(;y+3<u;y+=4){const m=f[y],b=f[y+1],B=f[y+2],w=f[y+3],P=m*o,A=b*o,S=B*o,E=w*o;let T=0,C=0,O=0,x=0,M=0,I=0,k=0,U=0,v=0,_=0,j=0,F=0,N=0,G=0,q=0,L=0;for(let D=i;D<l;D++){const z=n[d+D],R=n[h+D],V=n[g+D],$=n[p+D],Y=n[P+D],W=n[A+D],X=n[S+D],H=n[E+D];T+=z*Y,C+=z*W,O+=z*X,x+=z*H,M+=R*Y,I+=R*W,k+=R*X,U+=R*H,v+=V*Y,_+=V*W,j+=V*X,F+=V*H,N+=$*Y,G+=$*W,q+=$*X,L+=$*H}n[d+m]-=T,n[d+b]-=C,n[d+B]-=O,n[d+w]-=x,n[h+m]-=M,n[h+b]-=I,n[h+B]-=k,n[h+w]-=U,n[g+m]-=v,n[g+b]-=_,n[g+B]-=j,n[g+w]-=F,n[p+m]-=N,n[p+b]-=G,n[p+B]-=q,n[p+w]-=L}for(;y<u;y++){const m=f[y],b=m*o;let B=0,w=0,P=0,A=0;for(let S=i;S<l;S++){const E=n[b+S];B+=n[d+S]*E,w+=n[h+S]*E,P+=n[g+S]*E,A+=n[p+S]*E}n[d+m]-=B,n[h+m]-=w,n[g+m]-=P,n[p+m]-=A}for(let m=0;m<4;m++){const b=f[u+m]*o;for(let B=0;B<=m;B++){const w=f[u+B],P=w*o;let A=0;for(let S=i;S<l;S++)A+=n[b+S]*n[P+S];n[b+w]-=A}}}for(;u<a;u++){const d=f[u]*o;for(let h=0;h<=u;h++){const g=f[h],p=g*o;let y=0;for(let m=i;m<l;m++)y+=n[d+m]*n[p+m];n[d+g]-=y}}}for(let i=0;i<o;i++){const l=i*o;let a=e[i],u=c[i];for(;u+3<i;u+=4)a-=n[l+u]*t[u]+n[l+u+1]*t[u+1]+n[l+u+2]*t[u+2]+n[l+u+3]*t[u+3];for(;u<i;u++)a-=n[l+u]*t[u];t[i]=a*s[i]}for(let i=o-1;i>=0;i--){const l=t[i]*s[i];if(!Number.isFinite(l))return!1;t[i]=l;const a=i*o;let d=c[i];for(;d+3<i;d+=4)t[d]-=n[a+d]*l,t[d+1]-=n[a+d+1]*l,t[d+2]-=n[a+d+2]*l,t[d+3]-=n[a+d+3]*l;for(;d<i;d++)t[d]-=n[a+d]*l}return!0}function eo(n){const e=n>0&&Number.isFinite(n)?n:0;return e<1e-6?1e-6:e>1e32?1e32:e}const oc=new Float64Array(9);function ac(n){const e=oc;for(let h=0;h<8;h++){const g=n[0],p=n[1],y=n[2],m=n[3],b=n[4],B=n[5],w=n[6],P=n[7],A=n[8],S=b*A-B*P,E=-(m*A-B*w),T=m*P-b*w,C=g*S+p*E+y*T;if(Math.abs(C)<1e-18||!Number.isFinite(C))return!1;const O=1/C;e[0]=S*O,e[1]=E*O,e[2]=T*O,e[3]=-(p*A-y*P)*O,e[4]=(g*A-y*w)*O,e[5]=-(g*P-p*w)*O,e[6]=(p*B-y*b)*O,e[7]=-(g*B-y*m)*O,e[8]=(g*b-p*m)*O;for(let x=0;x<9;x++)n[x]=.5*(n[x]+e[x])}for(let h=0;h<9;h++)if(!Number.isFinite(n[h]))return!1;const t=n[0],o=n[1],r=n[2],s=n[3],c=n[4],f=n[5],i=n[6],l=n[7],a=n[8],u=t*(c*a-f*l)-o*(s*a-f*i)+r*(s*l-c*i);if(!Number.isFinite(u)||!(u>.99))return!1;let d=0;for(let h=0;h<3;h++)for(let g=0;g<3;g++){const p=n[h]*n[g]+n[3+h]*n[3+g]+n[6+h]*n[6+g],y=h===g?p-1:p;d+=y*y}return Number.isFinite(d)&&d<1e-12}function ic(n,e,t,o,r){const s=e*e,c=t&&t.length>=s?t:new Float64Array(s);c.set(n.subarray(0,s));const f=o&&o.length>=s?o:new Float64Array(s);f.fill(0,0,s);for(let u=0;u<e;u++)f[u*e+u]=1;for(let u=0;u<25;u++){let d=0,h=0;for(let g=0;g<e;g++){h+=c[g*e+g]*c[g*e+g];for(let p=g+1;p<e;p++){const y=c[g*e+p];d+=y*y}}if(d<=1e-24*(h+d)||d===0)break;for(let g=0;g<e-1;g++)for(let p=g+1;p<e;p++){const y=c[g*e+p];if(Math.abs(y)<=1e-24)continue;const m=c[g*e+g],b=c[p*e+p],B=(b-m)/(2*y),w=B===0?1:(B>0?1:-1)/(Math.abs(B)+Math.sqrt(B*B+1)),P=1/Math.sqrt(w*w+1),A=w*P;c[g*e+g]=m-w*y,c[p*e+p]=b+w*y,c[g*e+p]=0,c[p*e+g]=0;for(let S=0;S<e;S++){if(S===g||S===p)continue;const E=c[S*e+g],T=c[S*e+p],C=P*E-A*T,O=A*E+P*T;c[S*e+g]=C,c[g*e+S]=C,c[S*e+p]=O,c[p*e+S]=O}for(let S=0;S<e;S++){const E=f[S*e+g],T=f[S*e+p];f[S*e+g]=P*E-A*T,f[S*e+p]=A*E+P*T}}}let i=0,l=c[0];for(let u=1;u<e;u++){const d=c[u*e+u];d<l&&(l=d,i=u)}const a=r&&r.length>=e?r:new Float64Array(e);for(let u=0;u<e;u++)a[u]=f[u*e+i];return a}function xi(n){const{pointCount:e,alive:t,numKeypoints:o,pointOf:r}=n,s=new Int32Array(e);let c=0;for(let d=0;d<e;d++)t[d]&&(c+=1);for(let d=0;d<o;d++){const h=r[d];h>=0&&t[h]&&(s[h]+=1)}const f=new Int32Array(e+1);for(let d=0;d<e;d++)f[d+1]=f[d]+s[d];const i=f[e],l=new Int32Array(i),a=new Int32Array(i),u=new Int32Array(f.subarray(0,e));for(let d=0;d<o;d++){const h=r[d];if(h>=0&&t[h]){const g=u[h]++;l[g]=d,a[g]=h}}return{numLivePoints:c,obsKp:l,obsPt:a,ptPtr:f}}const Yo=64,ta=12,vr=8,to=36,Da=2048,Wo=128,La=1e-6,za=32;function sc(n){for(let e=0;e<n.numCameras;e++){const t=n.cameraModel[e];if(t!==yn.SIMPLE_PINHOLE&&t!==yn.PINHOLE&&t!==yn.SIMPLE_RADIAL&&t!==yn.RADIAL&&t!==yn.OPENCV)return!1}return!0}function cc(n,e,t){const{obsKp:o,ptPtr:r}=t.existingCsr??xi(n),s=t.existingCsr!==void 0,c=[],f=[],i=[],l=[0],a=[];for(let R=0;R<n.pointCount;R++){if(!n.alive[R])continue;const V=r[R],$=r[R+1];a.length=0;let Y=!0,W=-1;for(let H=V;H<$;H++){const J=o[H];if(s&&n.pointOf[J]!==R)continue;const rn=n.imageOf[J];n.registered[rn]&&(t.includeImages&&!t.includeImages[rn]||(rn<W&&(Y=!1),W=rn,a.push(J)))}if(a.length<2)continue;Y||a.sort((H,J)=>n.imageOf[H]-n.imageOf[J]);const X=c.length;c.push(R);for(let H=0;H<a.length;H++)f.push(a[H]),i.push(X);l.push(f.length)}const u=c.length,d=f.length,h=Int32Array.from(f),g=Int32Array.from(i),p=Int32Array.from(l),y=new Int32Array(d),m=new Int32Array(d),b=new Uint8Array(n.numImages),B=new Uint8Array(n.numCameras),w=new Uint32Array(n.numImages),P=new Uint32Array(n.numCameras);for(let R=0;R<d;R++){const V=n.imageOf[h[R]];y[R]=V;const $=n.imageCamera[V];m[R]=$,b[V]=1,B[$]=1,w[V]+=1,P[$]+=1}const A=new Uint8Array(n.numImages*6);for(let R=0;R<n.numImages;R++)if(!b[R]||e.constantPose[R])for(let V=0;V<6;V++)A[R*6+V]=1;for(const R of e.fixedTranslation)R.image>=0&&R.image<n.numImages&&(A[R.image*6+3+R.axis]=1);let S=0;const E=new Int32Array(n.numImages*6).fill(-1),T=new Int32Array(n.numImages).fill(-1),C=new Int32Array(n.numImages),O=new Int32Array(n.numImages);let x=0;for(let R=0;R<n.numImages;R++){let V=0;for(let $=0;$<6;$++)A[R*6+$]||(V===0&&(T[R]=S),E[R*6+$]=S++,V+=1);C[R]=V,O[R]=x,x+=V*V}const M=new Array(n.numCameras),I=new Int32Array(n.numCameras*oe).fill(-1),k=new Int32Array(n.numCameras).fill(-1),U=new Int32Array(n.numCameras);let v=0;for(let R=0;R<n.numCameras;R++){if(!B[R]||t.constantCamera?.[R]){M[R]=[],U[R]=v;continue}const V=ma(n.cameraModel[R],t.refineFocalLength,t.refinePrincipalPoint,t.refineExtraParams);if(M[R]=V,U[R]=v,V.length>0){k[R]=S;for(let $=0;$<V.length;$++)I[R*oe+V[$]]=S++;v+=V.length*V.length}}const _=new Int32Array(n.numImages+1);for(let R=0;R<n.numImages;R++)_[R+1]=_[R]+w[R];const j=new Uint32Array(d),F=new Uint32Array(n.numImages);for(let R=0;R<n.numImages;R++)F[R]=_[R];const N=new Int32Array(n.numCameras+1);for(let R=0;R<n.numCameras;R++)N[R+1]=N[R]+P[R];const G=new Uint32Array(d),q=new Uint32Array(n.numCameras);for(let R=0;R<n.numCameras;R++)q[R]=N[R];const L=new Int32Array(d+1);for(let R=0;R<d;R++){const V=y[R],$=m[R];j[F[V]++]=R,G[q[$]++]=R,L[R+1]=L[R]+C[V]+M[$].length}const D=[],z=[];for(let R=0;R<n.numCameras;R++){if(M[R].length===0)continue;const V=N[R],$=N[R+1];for(let Y=V;Y<$;Y+=Da){const W=Math.min(Y+Da,$),X=D.length;D.push(R),z.push(R,Y,W,X)}}return{activePts:c,numPts:u,numObs:d,numY:S,obsKp:h,obsPt:g,obsImg:y,obsCam:m,activePtPtr:p,usedImg:b,usedCam:B,poseParamIdx:E,imgPoseStart:T,imgPoseLen:C,poseBlockOff:O,totalPoseBlockCells:x,imgObsPtr:_,imgObsList:j,camFreeCols:M,camParamIdx:I,camBlockStart:k,camBlockOff:U,totalCamBlockCells:v,camObsPtr:N,camObsList:G,camChunks:Uint32Array.from(z),camChunkCam:Int32Array.from(D),numCamChunks:D.length,obsPtr:L}}function uc(n,e,t,o,r,s,c,f,i,l,a){return{obsStaticBytes:Math.max(32,n*32),entityStaticBytes:Math.max(160,(o*12+r*28)*4),sceneParamsBytes:Math.max(48,(o+r)*ta*4),ptXyzBytes:Math.max(16,e*16),obsEvalBytes:Math.max(32,n*32),obsJyBytes:Math.max(8,c*8),obsSBytes:Math.max(8,n*8),wgStatsBytes:Math.max(16,i*16),ptPtrBytes:Math.max(16,(e+1)*4),ptNormalBytes:Math.max(48,e*48),ptVinvBytes:Math.max(48,e*48),imgObsListBytes:Math.max(16,n*4),camObsListBytes:Math.max(16,n*4),camChunksBytes:Math.max(16,s*16),vecYBytes:Math.max(16,t*4),poseBlocksBytes:Math.max(16,f*4),camPartialsBytes:Math.max(16,s*vr*4),camBlockPartialsBytes:Math.max(16,s*to*4),deltaXBytes:Math.max(16,e*16),pcgScalarsBytes:32,pcgXRZBytes:Math.max(16,t*16),pcgBlocksBytes:Math.max(16,l*16),pcgBlockDataBytes:Math.max(16,a*4),rhsYBytes:Math.max(16,t*4),pcgIndirectBytes:64}}function lc(n,e,t,o,r,s=0){const c=n.maxStorageBufferBindingSize,f=n.maxBufferSize,i=n.maxComputeWorkgroupsPerDimension;if(t>i||o>i||r>i||s>i)return!1;const l=Object.values(e);for(const a of l)if(a>c||a>f)return!1;return!0}function fc(n,e,t,o,r){const{numPts:s,numObs:c,numY:f,obsKp:i,obsPt:l,obsImg:a,obsCam:u,activePtPtr:d,poseParamIdx:h,imgPoseStart:g,imgPoseLen:p,poseBlockOff:y,imgObsPtr:m,camFreeCols:b,camParamIdx:B,camBlockStart:w,camBlockOff:P,camObsPtr:A,numCamChunks:S,obsPtr:E}=e,T=new ArrayBuffer(t.obsStaticBytes),C=new Uint32Array(T),O=new Float32Array(T);for(let _=0;_<c;_++){const j=_*8,F=i[_],N=u[_];C[j]=l[_],C[j+1]=a[_],C[j+2]=N,C[j+3]=E[_],O[j+4]=n.xy[F*2]-o[N],O[j+5]=n.xy[F*2+1]-r[N],C[j+6]=E[_+1]-E[_],C[j+7]=0}const x=new Int32Array(t.entityStaticBytes/4);for(let _=0;_<n.numImages;_++){const j=_*12,F=_*6;x[j]=h[F],x[j+1]=h[F+1],x[j+2]=h[F+2],x[j+3]=h[F+3],x[j+4]=h[F+4],x[j+5]=h[F+5],x[j+6]=m[_],x[j+7]=m[_+1],x[j+8]=g[_],x[j+9]=p[_],x[j+10]=y[_],x[j+11]=0}const M=n.numImages*12;for(let _=0;_<n.numCameras;_++){const j=M+_*28,F=b[_];x[j]=n.cameraModel[_],x[j+1]=A[_],x[j+2]=A[_+1],x[j+3]=P[_],x[j+4]=F.length,x[j+5]=w[_],x[j+6]=0,x[j+7]=0;const N=_*oe;for(let G=0;G<oe;G++)x[j+8+G]=B[N+G];for(let G=0;G<F.length&&G<vr;G++)x[j+20+G]=F[G]}const I=new ArrayBuffer(48),k=new Uint32Array(I),U=new Float32Array(I);k[0]=c,k[1]=s,k[2]=f,k[3]=n.numImages,k[4]=n.numCameras,k[5]=S,U[6]=1e-4,U[7]=er,U[8]=1;const v=new Uint32Array(d.buffer,d.byteOffset,d.length);return{obsStaticBufData:T,entityStaticData:x,uniformsData:I,uniformsU32:k,uniformsF32:U,ptPtrU32:v}}function dc(n,e,t,o){let r=0,s=0;for(let c=0;c<n;c++){const f=t[c];f>0&&(r+=1,s+=f*f+f)}for(let c=0;c<e;c++){const f=o[c].length;f>0&&(r+=1,s+=f*f+f)}return{pcgBlockCount:r,pcgDataLen:s}}function mc(n,e,t,o,r,s,c,f,i,l,a,u){const{imgPoseLen:d,imgPoseStart:h,poseBlockOff:g,camFreeCols:p,camBlockStart:y,camBlockOff:m}=t;let b=0,B=0;for(let w=0;w<n;w++){const P=d[w];if(P===0)continue;const A=h[w],S=b*4;if(o[w]){const E=B,T=g[w];for(let O=0;O<P*P;O++)u[E+O]=r[T+O];B+=P*P;const C=B;for(let O=0;O<P;O++)u[C+O]=s[w*6+O];B+=P,a[S]=A,a[S+1]=P,a[S+2]=E,a[S+3]=C}else{a[S]=A,a[S+1]=P,a[S+2]=4294967295,a[S+3]=B;for(let E=0;E<P;E++)u[B+E]=l[A+E];B+=P}b+=1}for(let w=0;w<e;w++){const P=p[w].length;if(P===0)continue;const A=y[w],S=b*4;if(c[w]){const E=B,T=m[w];for(let O=0;O<P*P;O++)u[E+O]=f[T+O];B+=P*P;const C=B;for(let O=0;O<P;O++)u[C+O]=i[w*oe+O];B+=P,a[S]=A,a[S+1]=P,a[S+2]=E,a[S+3]=C}else{a[S]=A,a[S+1]=P,a[S+2]=4294967295,a[S+3]=B;for(let E=0;E<P;E++)u[B+E]=l[A+E];B+=P}b+=1}return B}function pc(n,e){if(e===0)return[0,0,0];const t=new Float64Array(e),o=new Float64Array(e),r=new Float64Array(e);for(let c=0;c<e;c++)t[c]=n[c*3],o[c]=n[c*3+1],r[c]=n[c*3+2];t.sort(),o.sort(),r.sort();const s=e>>1;return[Number.isFinite(t[s])?t[s]:0,Number.isFinite(o[s])?o[s]:0,Number.isFinite(r[s])?r[s]:0]}function Bi(n){return n===yn.PINHOLE||n===yn.OPENCV?[2,3]:[1,2]}function Va(n,e,t,o,r,s,c){for(let f=0;f<r;f++)n[e+f*r+f]+=s[c+f];for(let f=0;f<r;f++)for(let i=0;i<=f;i++){let l=n[e+f*r+i];for(let a=0;a<i;a++)l-=n[e+f*r+a]*n[e+i*r+a];if(f===i){if(!(l>1e-18)||!Number.isFinite(l))return!1;const a=Math.sqrt(l);n[e+f*r+f]=a,t[o+f]=1/a}else n[e+f*r+i]=l*t[o+i]}return!0}function qa(n,e,t,o,r,s){const c=new Float64Array(2);let f=0,i=0,l=0;for(let a=0;a<e.numObs;a++){const u=e.obsKp[a],d=e.obsImg[a],h=e.obsCam[a],g=e.obsPt[a],p=d*9,y=d*3,m=g*3,b=s[m],B=s[m+1],w=s[m+2],P=t[p]*b+t[p+1]*B+t[p+2]*w+o[y],A=t[p+3]*b+t[p+4]*B+t[p+5]*w+o[y+1],S=t[p+6]*b+t[p+7]*B+t[p+8]*w+o[y+2];if(!(S>er)||!zt(r,h,n.cameraModel[h],P,A,S,c,0))continue;const E=c[0]-n.xy[u*2],T=c[1]-n.xy[u*2+1],C=E*E+T*T;f+=C/(Math.sqrt(1+C)+1),i+=Math.sqrt(C),l+=1}return{cost:f,meanErr:l>0?i/l:0}}function vi(n,e,t,o,r,s,c){const f=n.numImages;for(let l=0;l<f;l++){const a=l*9,u=l*3,d=l*ta;c[d]=e[a],c[d+1]=e[a+1],c[d+2]=e[a+2],c[d+3]=e[a+3],c[d+4]=e[a+4],c[d+5]=e[a+5],c[d+6]=e[a+6],c[d+7]=e[a+7],c[d+8]=e[a+8],c[d+9]=t[u],c[d+10]=t[u+1],c[d+11]=t[u+2]}const i=f*ta;for(let l=0;l<n.numCameras;l++){const a=l*oe,u=i+l*oe,[d,h]=Bi(n.cameraModel[l]);for(let g=0;g<oe;g++)c[u+g]=o[a+g];c[u+d]=o[a+d]-r[l],c[u+h]=o[a+h]-s[l]}}function gc(n,e,t,o,r,s,c,f,i,l,a,u,d){vi(n,e,t,o,r,s,c);for(let h=0;h<i;h++){const g=h*3,p=h*4;d[p]=f[g]-l,d[p+1]=f[g+1]-a,d[p+2]=f[g+2]-u,d[p+3]=0}}async function yc(n,e,t,o){if(!n||!sc(e))return null;const r=await Qs(n);if(!r)return null;const s=o.gradientTolerance??1e-4,c=cc(e,t,o),{activePts:f,numPts:i,numObs:l,numY:a,usedImg:u,usedCam:d,poseParamIdx:h,imgPoseStart:g,imgPoseLen:p,poseBlockOff:y,totalPoseBlockCells:m,imgObsList:b,camFreeCols:B,camParamIdx:w,camBlockStart:P,camBlockOff:A,totalCamBlockCells:S,camObsList:E,camChunks:T,camChunkCam:C,numCamChunks:O,obsPtr:x}=c;if(i===0||l===0)return{iterations:0,initialCost:0,finalCost:0,numObservations:0,meanReprojErrorPx:0,converged:!0};for(let Z=0;Z<e.numCameras;Z++)if(d[Z]&&e.cameraModel[Z]>yn.OPENCV)return null;const M=Math.ceil(l/Yo),I=Math.ceil(i/Yo),k=Math.max(M,I),U=x[l],{pcgBlockCount:v,pcgDataLen:_}=dc(e.numImages,e.numCameras,p,B),j=Math.ceil(v/Yo),F=uc(l,i,a,e.numImages,e.numCameras,O,U,m,k,v,_);if(!lc(n.limits,F,k,e.numImages,O,j))return null;const N=new Float64Array(e.rotation),G=new Float64Array(e.translation),q=new Float64Array(e.cameraParams),L=new Float64Array(i*3);for(let Z=0;Z<i;Z++){const nn=f[Z]*3,fn=e.xyz[nn],xn=e.xyz[nn+1],Gn=e.xyz[nn+2];if(!Number.isFinite(fn)||!Number.isFinite(xn)||!Number.isFinite(Gn))return null;L[Z*3]=fn,L[Z*3+1]=xn,L[Z*3+2]=Gn}const[D,z,R]=pc(L,i),V=new Float64Array(e.numImages*3);for(let Z=0;Z<e.numImages;Z++){const nn=Z*9,fn=Z*3;V[fn]=G[fn]+N[nn]*D+N[nn+1]*z+N[nn+2]*R,V[fn+1]=G[fn+1]+N[nn+3]*D+N[nn+4]*z+N[nn+5]*R,V[fn+2]=G[fn+2]+N[nn+6]*D+N[nn+7]*z+N[nn+8]*R}const $=new Float64Array(e.numCameras),Y=new Float64Array(e.numCameras);for(let Z=0;Z<e.numCameras;Z++){const[nn,fn]=Bi(e.cameraModel[Z]);$[Z]=q[Z*oe+nn],Y[Z]=q[Z*oe+fn]}const W=qa(e,c,N,G,q,L),X=W.cost;if(!Number.isFinite(X))return null;const H=new Float64Array(N.length),J=new Float64Array(V.length),rn=new Float64Array(q.length),K=new Float64Array(L.length),on=fc(e,c,F,$,Y),{uniformsData:tn,uniformsF32:sn}=on,bn=new Float32Array(F.sceneParamsBytes/4),Sn=new Float32Array(F.ptXyzBytes/4),In=[],Q=(Z,nn,fn)=>nc(n,In,Z,nn,fn);try{const Z=Q("uniforms",48,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST),nn=Q("obsStatic",F.obsStaticBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),fn=Q("entityStatic",F.entityStaticBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),xn=Q("sceneParams",F.sceneParamsBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),Gn=Q("ptXyz",F.ptXyzBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),Vn=Q("obsEval",F.obsEvalBytes,GPUBufferUsage.STORAGE),ue=Q("obsJy",F.obsJyBytes,GPUBufferUsage.STORAGE),Se=Q("obsS",F.obsSBytes,GPUBufferUsage.STORAGE),Hn=Q("wgStats",F.wgStatsBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),Ze=Q("ptPtr",F.ptPtrBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),Ee=Q("ptNormal",F.ptNormalBytes,GPUBufferUsage.STORAGE),Re=Q("ptVinv",F.ptVinvBytes,GPUBufferUsage.STORAGE),_n=Q("imgObsList",F.imgObsListBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),ae=Q("camObsList",F.camObsListBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),Yn=Q("camChunks",F.camChunksBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),pe=Q("outY",F.vecYBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),Jn=Q("inY",F.vecYBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),Cn=Q("poseBlocks",F.poseBlocksBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),je=Q("diagY",F.vecYBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),Ae=Q("camPartials",F.camPartialsBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),mt=Q("camBlockPartials",F.camBlockPartialsBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),Ft=Q("deltaX",F.deltaXBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),Te=Q("wgStatsStage",F.wgStatsBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),hn=Q("wgStatsStage2",F.wgStatsBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),kt=Q("outYStage",F.vecYBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),yt=Q("poseBlocksStage",F.poseBlocksBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),qt=Q("diagYStage",F.vecYBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),ct=Q("camPartialsStage",F.camPartialsBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),Qe=Q("camBlockPartialsStage",F.camBlockPartialsBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),pt=Q("deltaXStage",F.deltaXBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),ut=Q("pcgParams",16,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST),Gt=Q("pcgScalars",F.pcgScalarsBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC),_e=Q("pcgScalarsStage",F.pcgScalarsBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),tt=Q("pcgXRZ",F.pcgXRZBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC),bt=Q("pcgXRZStage",F.pcgXRZBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),ht=Q("pcgBlocks",F.pcgBlocksBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),De=Q("pcgBlockData",F.pcgBlockDataBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),It=Q("rhsY",F.rhsYBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),it=Q("pcgIndirect",F.pcgIndirectBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.INDIRECT|GPUBufferUsage.COPY_DST),Zn=new Uint32Array(16),Mt=new Uint32Array([a,v,O,Wo]),Nt=new Float32Array(8),Ct=new Float32Array(8),Le=new Float32Array(Math.max(4,a*4)),ln=new Uint32Array(Math.max(4,v*4)),me=new Float32Array(Math.max(4,_));n.queue.writeBuffer(ut,0,Mt),Zt(n,nn,on.obsStaticBufData),Zt(n,fn,on.entityStaticData),Zt(n,Ze,on.ptPtrU32),Zt(n,_n,b),Zt(n,ae,E),O>0&&Zt(n,Yn,T);const Wn=(dn,kn)=>ec(n,dn,kn),fe=Wn(r.evalObs,[[0,Z],[1,nn],[2,fn],[3,xn],[4,Gn],[5,Vn],[7,ue],[11,Hn]]),Ne=Wn(r.reducePoints,[[0,Z],[12,Ze],[6,Vn],[13,Ee],[9,Se],[11,Hn]]),rt=Wn(r.invertPointsAndRhsObs,[[0,Z],[12,Ze],[14,Ee],[6,Vn],[15,Re],[9,Se],[11,Hn]]),lt=Wn(r.buildPoseBlocks,[[0,Z],[2,fn],[17,_n],[1,nn],[8,ue],[23,je]]),jt=Wn(r.buildPoseSchurBlocks,[[0,Z],[2,fn],[17,_n],[1,nn],[6,Vn],[8,ue],[16,Re],[22,Cn]]),Et=Wn(r.buildCamBlocksChunked,[[0,Z],[19,Yn],[2,fn],[18,ae],[1,nn],[8,ue],[26,mt]]),wt=Wn(r.reducePoses,[[0,Z],[2,fn],[17,_n],[1,nn],[10,Se],[8,ue],[20,pe]]),Ke=Wn(r.reduceCamsChunked,[[0,Z],[19,Yn],[18,ae],[2,fn],[1,nn],[10,Se],[8,ue],[24,Ae]]),Pt=Wn(r.schurMatVecPoints,[[0,Z],[12,Ze],[1,nn],[2,fn],[8,ue],[6,Vn],[16,Re],[27,Jn],[9,Se]]),Xt=Wn(r.backSubstituteX,[[0,Z],[12,Ze],[1,nn],[2,fn],[8,ue],[6,Vn],[16,Re],[35,tt],[29,Ft]]),Yt=Wn(r.evalModelChange,[[0,Z],[1,nn],[2,fn],[6,Vn],[8,ue],[30,Ft],[35,tt],[11,Hn]]),Pn=Wn(r.evalTrialCost,[[0,Z],[1,nn],[2,fn],[3,xn],[4,Gn],[30,Ft],[6,Vn],[11,Hn]]),Nn=Wn(r.pcgInitSetup,[[31,ut],[32,Gt],[34,tt],[39,it]]),ie=Wn(r.pcgApplyBlocks,[[31,ut],[33,Gt],[34,tt],[36,ht],[37,De]]),Pe=Wn(r.pcgInitDot,[[31,ut],[32,Gt],[34,tt],[28,Jn],[39,it]]),St=Wn(r.pcgFoldApAndDot,[[31,ut],[2,fn],[19,Yn],[27,Jn],[32,Gt],[34,tt],[21,pe],[25,Ae],[39,it]]),Wt=Wn(r.pcgStepPrimal,[[31,ut],[32,Gt],[34,tt],[27,Jn],[38,It],[39,it]]),Tt=Wn(r.pcgStepBeta,[[31,ut],[32,Gt],[35,tt],[28,Jn],[39,it]]),He=async dn=>{if(dn.length===0)return;const kn=dn.map(ye=>ye.buf.mapAsync(GPUMapMode.READ,0,ye.bytes)),Ce=(await Promise.allSettled(kn)).find(ye=>ye.status==="rejected");try{if(Ce)throw Ce.reason;for(const ye of dn)ye.dst.set(new Float32Array(ye.buf.getMappedRange(0,ye.bytes)))}finally{for(const ye of dn)try{ye.buf.unmap()}catch{}}},Dt=dn=>{if(a!==0){for(let kn=0;kn<a;kn++)dn[kn]=en[kn];if(O>0){for(let kn=0;kn<e.numCameras;kn++){const re=B[kn].length;if(re===0)continue;const Ce=P[kn];for(let ye=0;ye<re;ye++)dn[Ce+ye]=0}for(let kn=0;kn<O;kn++){const re=C[kn],Ce=B[re].length,ye=P[re],Je=kn*vr;for(let Xe=0;Xe<Ce;Xe++)dn[ye+Xe]+=mn[Je+Xe]}}}},en=new Float32Array(Math.max(1,a)),un=new Float32Array(Math.max(1,a)),mn=new Float32Array(Math.max(1,O*vr)),Rn=new Float32Array(Math.max(1,O*to)),Fn=new Float32Array(Math.max(1,m)),Bn=new Float32Array(k*4),Dn=new Float32Array(k*4),ee=new Float32Array(i*4),On=new Float64Array(a),te=new Float64Array(a),an=new Float64Array(a),gn=new Float64Array(a),pn=new Float64Array(a),En=new Float64Array(a),vn=new Float64Array(a),Qn=new Float64Array(m),Tn=new Float64Array(m),zn=new Float64Array(e.numImages*6),Xn=new Uint8Array(e.numImages),ge=new Float64Array(S),be=new Float64Array(S),wn=new Float64Array(e.numCameras*oe),qn=new Uint8Array(e.numCameras),xe=async()=>{gc(e,N,V,q,$,Y,bn,L,i,D,z,R,Sn),n.queue.writeBuffer(xn,0,bn),n.queue.writeBuffer(Gn,0,Sn),n.queue.writeBuffer(Z,0,tn);const dn=n.createCommandEncoder(),kn=dn.beginComputePass();kn.setPipeline(r.evalObs.pipeline),kn.setBindGroup(0,fe),kn.dispatchWorkgroups(M),kn.end(),dn.copyBufferToBuffer(Hn,0,Te,0,M*16);const re=dn.beginComputePass();re.setPipeline(r.reducePoints.pipeline),re.setBindGroup(0,Ne),re.dispatchWorkgroups(I),a>0&&e.numImages>0&&(re.setPipeline(r.buildPoseBlocks.pipeline),re.setBindGroup(0,lt),re.dispatchWorkgroups(e.numImages)),a>0&&O>0&&(re.setPipeline(r.buildCamBlocksChunked.pipeline),re.setBindGroup(0,Et),re.dispatchWorkgroups(O)),re.end(),dn.copyBufferToBuffer(Hn,0,hn,0,I*16);const Ce=[{buf:Te,bytes:M*16,dst:Bn},{buf:hn,bytes:I*16,dst:Dn}];if(a>0){const jn=dn.beginComputePass();e.numImages>0&&(jn.setPipeline(r.reducePoses.pipeline),jn.setBindGroup(0,wt),jn.dispatchWorkgroups(e.numImages)),O>0&&(jn.setPipeline(r.reduceCamsChunked.pipeline),jn.setBindGroup(0,Ke),jn.dispatchWorkgroups(O)),jn.end(),dn.copyBufferToBuffer(je,0,qt,0,a*4),Ce.push({buf:qt,bytes:a*4,dst:un}),dn.copyBufferToBuffer(pe,0,kt,0,a*4),Ce.push({buf:kt,bytes:a*4,dst:en}),O>0&&(dn.copyBufferToBuffer(mt,0,Qe,0,O*to*4),Ce.push({buf:Qe,bytes:O*to*4,dst:Rn}),dn.copyBufferToBuffer(Ae,0,ct,0,O*vr*4),Ce.push({buf:ct,bytes:O*vr*4,dst:mn}))}n.queue.submit([dn.finish()]),await He(Ce);let ye=0,Je=0,Xe=0;for(let jn=0;jn<M;jn++)ye+=Bn[jn*4],Je+=Bn[jn*4+1],Xe+=Bn[jn*4+3];if(!Number.isFinite(ye))return null;let se=0;for(let jn=0;jn<I;jn++){const Oe=Dn[jn*4+2];Oe>se&&(se=Oe)}if(a>0){for(let jn=0;jn<a;jn++)te[jn]=un[jn];if(O>0){ge.fill(0);for(let jn=0;jn<O;jn++){const Oe=C[jn],ne=B[Oe].length,ft=A[Oe],At=jn*to;let $t=0;for(let An=0;An<ne;An++)for(let Ve=0;Ve<=An;Ve++)ge[ft+An*ne+Ve]+=Rn[At+$t],$t+=1}for(let jn=0;jn<e.numCameras;jn++){const Oe=B[jn].length;if(Oe===0)continue;const ne=P[jn],ft=A[jn];for(let At=0;At<Oe;At++)te[ne+At]=ge[ft+At*Oe+At]}}Dt(On);for(let jn=0;jn<a;jn++){const Oe=Math.abs(On[jn]);Oe>se&&(se=Oe)}}return{cost:ye,meanErr:Xe>0?Je/Xe:0,maxGrad:se}},he=()=>{Tn.set(Qn);for(let dn=0;dn<e.numImages;dn++){const kn=p[dn];if(kn===0)continue;const re=g[dn],Ce=y[dn];for(let ye=0;ye<kn;ye++){const Je=Tn[Ce+ye*kn+ye]+an[re+ye];vn[re+ye]=Je>1e-12&&Number.isFinite(Je)?1/Je:vn[re+ye]}Xn[dn]=Va(Tn,Ce,zn,dn*6,kn,an,re)?1:0}if(ge.length>0){be.set(ge);for(let dn=0;dn<e.numCameras;dn++){const kn=B[dn].length;if(kn===0)continue;const re=P[dn],Ce=A[dn];qn[dn]=Va(be,Ce,wn,dn*oe,kn,an,re)?1:0}}},de=async()=>{let dn=0;for(let se=0;se<a;se++){const jn=te[se]+an[se];vn[se]=jn>1e-12?1/jn:1;const Oe=Math.abs(pn[se]);if(!Number.isFinite(Oe))return-1;Oe>dn&&(dn=Oe)}if(dn===0)return En.fill(0),0;let kn=0;for(let se=0;se<a;se++){const jn=pn[se]/dn;kn+=jn*jn}const re=dn*Math.sqrt(kn);if(!Number.isFinite(re)||re<=1e-12)return En.fill(0),0;const Ce=1/re;for(let se=0;se<a;se++){const jn=pn[se]*Ce;en[se]=jn,Le[se*4]=0,Le[se*4+1]=jn,Le[se*4+2]=0,Le[se*4+3]=an[se]}he();const ye=mc(e.numImages,e.numCameras,c,Xn,Tn,zn,qn,be,wn,vn,ln,me);v>0&&(Zt(n,ht,ln.subarray(0,v*4)),Zt(n,De,me.subarray(0,Math.max(4,ye))));const Je=La*La;Nt.fill(0),Nt[3]=Je,Zt(n,Gt,Nt),Zt(n,tt,Le.subarray(0,a*4)),Zt(n,It,en.subarray(0,a)),Zn[0]=I,Zn[1]=1,Zn[2]=1,Zn[3]=0,Zn[4]=e.numImages,Zn[5]=1,Zn[6]=1,Zn[7]=0,Zn[8]=O,Zn[9]=1,Zn[10]=1,Zn[11]=0,Zn[12]=j,Zn[13]=1,Zn[14]=1,Zn[15]=e.numImages,Zt(n,it,Zn);for(let se=0;se<Wo;se+=za){const jn=Math.min(za,Wo-se),Oe=n.createCommandEncoder(),ne=Oe.beginComputePass();se===0&&(ne.setPipeline(r.pcgInitSetup.pipeline),ne.setBindGroup(0,Nn),ne.dispatchWorkgroups(1),j>0&&(ne.setPipeline(r.pcgApplyBlocks.pipeline),ne.setBindGroup(0,ie),ne.dispatchWorkgroupsIndirect(it,48)),ne.setPipeline(r.pcgInitDot.pipeline),ne.setBindGroup(0,Pe),ne.dispatchWorkgroups(1));for(let ft=0;ft<jn;ft++)ne.setPipeline(r.schurMatVecPoints.pipeline),ne.setBindGroup(0,Pt),ne.dispatchWorkgroupsIndirect(it,0),e.numImages>0&&(ne.setPipeline(r.reducePoses.pipeline),ne.setBindGroup(0,wt),ne.dispatchWorkgroupsIndirect(it,16)),O>0&&(ne.setPipeline(r.reduceCamsChunked.pipeline),ne.setBindGroup(0,Ke),ne.dispatchWorkgroupsIndirect(it,32)),ne.setPipeline(r.pcgFoldApAndDot.pipeline),ne.setBindGroup(0,St),ne.dispatchWorkgroups(1),ne.setPipeline(r.pcgStepPrimal.pipeline),ne.setBindGroup(0,Wt),ne.dispatchWorkgroups(1),j>0&&(ne.setPipeline(r.pcgApplyBlocks.pipeline),ne.setBindGroup(0,ie),ne.dispatchWorkgroupsIndirect(it,48)),ne.setPipeline(r.pcgStepBeta.pipeline),ne.setBindGroup(0,Tt),ne.dispatchWorkgroups(1);if(ne.end(),Oe.copyBufferToBuffer(Gt,0,_e,0,32),n.queue.submit([Oe.finish()]),await He([{buf:_e,bytes:32,dst:Ct}]),Ct[4]>.5)break}if(!Number.isFinite(Ct[7])||Ct[7]>.5)return-1;const Xe=n.createCommandEncoder();Xe.copyBufferToBuffer(tt,0,bt,0,a*16),n.queue.submit([Xe.finish()]),await He([{buf:bt,bytes:a*16,dst:Le}]);for(let se=0;se<a;se++){const jn=Le[se*4]*re;if(!Number.isFinite(jn))return-1;En[se]=jn}return re},Ln=o.refineFocalLength||o.refinePrincipalPoint||o.refineExtraParams,$n=new Uint8Array(e.numCameras);if(Ln)for(let dn=0;dn<e.numCameras;dn++)B[dn].length===0||o.constantCamera?.[dn]||Fr(q,dn,e.cameraModel[dn],e.cameraWidth[dn],e.cameraHeight[dn])&&($n[dn]=1);let ce=await xe();if(!ce)return null;if(ce.maxGrad<=s)return{iterations:0,initialCost:X,finalCost:X,numObservations:l,meanReprojErrorPx:W.meanErr,converged:!0};let Un=1e4,Kn=2,Mn=0,Me=0,ot=0,xt=!1;for(;Me<o.maxIterations;){Me+=1,sn[6]=1/Un,n.queue.writeBuffer(Z,0,tn);let dn=n.createCommandEncoder(),kn=dn.beginComputePass();kn.setPipeline(r.invertPointsAndRhsObs.pipeline),kn.setBindGroup(0,rt),kn.dispatchWorkgroups(I),kn.end(),dn.copyBufferToBuffer(Hn,0,Te,0,I*16);const re=[{buf:Te,bytes:I*16,dst:Bn}];if(a>0){const An=dn.beginComputePass();e.numImages>0&&(An.setPipeline(r.buildPoseSchurBlocks.pipeline),An.setBindGroup(0,jt),An.dispatchWorkgroups(e.numImages),An.setPipeline(r.reducePoses.pipeline),An.setBindGroup(0,wt),An.dispatchWorkgroups(e.numImages)),O>0&&(An.setPipeline(r.reduceCamsChunked.pipeline),An.setBindGroup(0,Ke),An.dispatchWorkgroups(O)),An.end(),m>0&&(dn.copyBufferToBuffer(Cn,0,yt,0,m*4),re.push({buf:yt,bytes:m*4,dst:Fn})),dn.copyBufferToBuffer(pe,0,kt,0,a*4),re.push({buf:kt,bytes:a*4,dst:en}),O>0&&(dn.copyBufferToBuffer(Ae,0,ct,0,O*vr*4),re.push({buf:ct,bytes:O*vr*4,dst:mn}))}n.queue.submit([dn.finish()]),await He(re);let Ce=!1;for(let An=0;An<I;An++)if(Bn[An*4+3]>.5){Ce=!0;break}if(Ce){if(Mn+=1,Un/=Kn,Kn*=2,Mn>=10||Un<1e-32)break;continue}if(a>0){if(m>0)for(let An=0;An<m;An++)Qn[An]=Fn[An];Dt(gn);for(let An=0;An<a;An++)an[An]=eo(te[An])/Un,pn[An]=-On[An]+gn[An]}const ye=a===0?0:await de();if(ye<0){if(Mn+=1,Un/=Kn,Kn*=2,Mn>=10||Un<1e-32)break;continue}sn[8]=ye,n.queue.writeBuffer(Z,0,tn),dn=n.createCommandEncoder(),kn=dn.beginComputePass(),kn.setPipeline(r.backSubstituteX.pipeline),kn.setBindGroup(0,Xt),kn.dispatchWorkgroups(I),kn.end(),kn=dn.beginComputePass(),kn.setPipeline(r.evalModelChange.pipeline),kn.setBindGroup(0,Yt),kn.dispatchWorkgroups(M),kn.end(),dn.copyBufferToBuffer(Hn,0,hn,0,M*16),n.queue.submit([dn.finish()]),await He([{buf:hn,bytes:M*16,dst:Dn}]);let Je=!1,Xe=0,se=0;for(let An=0;An<M;An++){if(Dn[An*4+3]>.5){Je=!0;break}Xe+=Dn[An*4],se+=Dn[An*4+1]}if(Je){if(Mn+=1,Un/=Kn,Kn*=2,Mn>=10||Un<1e-32)break;continue}Mn=0;const jn=-(Xe+.5*se);H.set(N),J.set(V),rn.set(q);for(let An=0;An<e.numImages;An++){if(!u[An])continue;const Ve=An*6,gt=h[Ve],qe=h[Ve+1],Be=h[Ve+2],st=gt>=0?En[gt]:0,sr=qe>=0?En[qe]:0,at=Be>=0?En[Be]:0;(st!==0||sr!==0||at!==0)&&pa(st,sr,at,N,An*9,H,An*9);const ke=h[Ve+3],Ue=h[Ve+4],ve=h[Ve+5];ke>=0&&(J[An*3]+=En[ke]),Ue>=0&&(J[An*3+1]+=En[Ue]),ve>=0&&(J[An*3+2]+=En[ve])}for(let An=0;An<e.numCameras;An++){const Ve=B[An];for(let gt=0;gt<Ve.length;gt++){const qe=Ve[gt],Be=w[An*oe+qe];Be>=0&&(rn[An*oe+qe]+=En[Be])}}let Oe=!1;if(Ln){for(let An=0;An<e.numCameras;An++)if(!(B[An].length===0||o.constantCamera?.[An]||$n[An])&&Fr(rn,An,e.cameraModel[An],e.cameraWidth[An],e.cameraHeight[An])){Oe=!0;break}}if(Oe){if(Un/=Kn,Kn*=2,Un<1e-32)break;continue}vi(e,H,J,rn,$,Y,bn),n.queue.writeBuffer(xn,0,bn),dn=n.createCommandEncoder(),kn=dn.beginComputePass(),kn.setPipeline(r.evalTrialCost.pipeline),kn.setBindGroup(0,Pn),kn.dispatchWorkgroups(M),kn.end(),dn.copyBufferToBuffer(Hn,0,Te,0,M*16),n.queue.submit([dn.finish()]),await He([{buf:Te,bytes:M*16,dst:Bn}]);let ne=0,ft=!1;for(let An=0;An<M;An++){if(Bn[An*4+3]>.5){ft=!0;break}ne+=Bn[An*4]}if(ft||!Number.isFinite(ne)){if(Un/=Kn,Kn*=2,Un<1e-32)break;continue}const At=ce.cost-ne,$t=jn>0?At/jn:-1;if($t>.001){const An=n.createCommandEncoder();An.copyBufferToBuffer(Ft,0,pt,0,i*16),n.queue.submit([An.finish()]),await He([{buf:pt,bytes:i*16,dst:ee}]);let Ve=!0;for(let st=0;st<i;st++){const sr=L[st*3]+ee[st*4],at=L[st*3+1]+ee[st*4+1],ke=L[st*3+2]+ee[st*4+2];if(!Number.isFinite(sr)||!Number.isFinite(at)||!Number.isFinite(ke)){Ve=!1;break}K[st*3]=sr,K[st*3+1]=at,K[st*3+2]=ke}if(!Ve)return null;ot+=1,N.set(H),V.set(J),q.set(rn),L.set(K);const gt=Math.abs(At)<=o.functionTolerance*Math.max(1e-12,ce.cost);if(gt||Me>=o.maxIterations){gt&&(xt=!0);break}if(ce=await xe(),!ce)return null;const qe=2*$t-1,Be=Math.max(1/3,1-qe*qe*qe);if(Un=Math.min(Un/Be,1e16),Kn=2,ce.maxGrad<=s){xt=!0;break}}else if(Un/=Kn,Kn*=2,Un<1e-32)break}const _t=new Float64Array(G);if(ot>0){for(let dn=0;dn<e.numImages;dn++){if(!u[dn])continue;const kn=dn*9,re=dn*3;_t[re]=V[re]-(N[kn]*D+N[kn+1]*z+N[kn+2]*R),_t[re+1]=V[re+1]-(N[kn+3]*D+N[kn+4]*z+N[kn+5]*R),_t[re+2]=V[re+2]-(N[kn+6]*D+N[kn+7]*z+N[kn+8]*R)}e.rotation.set(N),e.translation.set(_t),Ln&&(e.cameraParams.set(q),e.raysDirty=!0);for(let dn=0;dn<i;dn++){const kn=f[dn]*3;e.xyz[kn]=L[dn*3],e.xyz[kn+1]=L[dn*3+1],e.xyz[kn+2]=L[dn*3+2]}}const Ot=qa(e,c,N,_t,q,L);return{iterations:Me,initialCost:X,finalCost:Ot.cost,numObservations:l,meanReprojErrorPx:Ot.meanErr,converged:xt}}catch{return null}finally{for(const Z of In)try{Z.destroy()}catch{}}}const ra=.55,oa=.65,Ya=4,ko=Ya*Ya,zr=new Float64Array(2);function bc(n){return{cameraModel:n.cameraModel.slice(),cameraColmapModelId:n.cameraColmapModelId.slice(),cameraParams:n.cameraParams.slice(),rotation:n.rotation.slice(),translation:n.translation.slice(),xyz:n.xyz.slice()}}function uo(n,e){n.cameraModel.set(e.cameraModel),n.cameraColmapModelId.set(e.cameraColmapModelId),n.cameraParams.set(e.cameraParams),n.rotation.set(e.rotation),n.translation.set(e.translation),n.xyz.set(e.xyz),n.raysDirty=!0}function hc(n){const e=new Int32Array(n.numCameras),t=new Int32Array(n.numCameras),o=new Int32Array(n.numCameras);for(let u=0;u<n.numImages;u++)n.registered[u]&&(o[n.imageCamera[u]]+=1);let r=0;for(let u=0;u<n.numKeypoints;u++){const d=n.pointOf[u];if(d<0||!n.alive[d])continue;const h=n.imageOf[u];n.registered[h]&&(r+=1)}const s=new Int32Array(r),c=new Int32Array(r),f=new Int32Array(r),i=new Uint8Array(r),l=new Uint8Array(r);let a=0;for(let u=0;u<n.numKeypoints;u++){const d=n.pointOf[u];if(d<0||!n.alive[d])continue;const h=n.imageOf[u];if(!n.registered[h])continue;const g=n.imageCamera[h],p=n.cameraModel[g],[,,y,m]=Vt(n.cameraParams,g,p),b=Math.max(1,n.cameraWidth[g]*.5),B=Math.max(1,n.cameraHeight[g]*.5),w=n.xy[u*2],P=n.xy[u*2+1],A=Math.hypot((w-y)/b,(P-m)/B),S=A<ra?1:0,E=A>=oa?1:0;s[a]=u,c[a]=d,f[a]=g,i[a]=S,l[a]=E,e[g]+=1,t[g]+=E,a+=1}return{kps:s,pts:c,cams:f,isInner:i,isOuter:l,camObsCount:e,camOuterCount:t,camRegCount:o}}function Ko(n,e,t){const o=new Uint8Array(n.numCameras);for(const y of t)o[y]=1;const r=new Map,s=new Float64Array(n.numCameras),c=new Int32Array(n.numCameras),f=new Float64Array(n.numCameras),i=new Int32Array(n.numCameras),l=new Float64Array(n.numCameras),a=new Int32Array(n.numCameras);for(const y of t)r.set(y,[]);const u=n.rotation,d=n.translation,h=n.xyz,g=n.xy;for(let y=0;y<e.kps.length;y++){const m=e.cams[y];if(!o[m])continue;const b=e.kps[y],B=e.pts[y],w=n.imageOf[b],P=w*9,A=w*3,S=B*3,E=h[S],T=h[S+1],C=h[S+2],O=u[P]*E+u[P+1]*T+u[P+2]*C+d[A],x=u[P+3]*E+u[P+4]*T+u[P+5]*C+d[A+1],M=u[P+6]*E+u[P+7]*T+u[P+8]*C+d[A+2];if(!(M>er)||!zt(n.cameraParams,m,n.cameraModel[m],O,x,M,zr,0))continue;const I=zr[0]-g[b*2],k=zr[1]-g[b*2+1],U=I*I+k*k;if(!Number.isFinite(U))continue;const v=U>ko?ko:U;s[m]+=v,c[m]+=1,r.get(m).push(Math.sqrt(U)),e.isInner[y]&&(f[m]+=v,i[m]+=1),e.isOuter[y]&&(l[m]+=v,a[m]+=1)}const p=new Map;for(const y of t){const m=r.get(y),b=c[y],B=i[y],w=a[y];let P=1/0;m.length>0&&(m.sort((S,E)=>S-E),P=m[m.length>>1]);const A=s[y];p.set(y,{validObs:b,sse:A,rmsPx:b>0?Math.sqrt(A/b):1/0,medPx:P,innerValidObs:B,innerRmsPx:B>0?Math.sqrt(f[y]/B):1/0,outerValidObs:w,outerRmsPx:w>0?Math.sqrt(l[y]/w):1/0})}return p}function wc(n,e,t){const o=[],r=n.rotation;for(let s=0;s<n.numImages;s++){if(!n.registered[s]||n.imageCamera[s]!==t)continue;const c=s*9;let f=0;for(let l=0;l<9;l++)f+=r[c+l]*e[c+l];const i=Math.max(-1,Math.min(1,.5*(f-1)));o.push(Math.acos(i)*180/Math.PI)}return o.length===0?0:(o.sort((s,c)=>s-c),o[o.length>>1])}function tr(n){switch(n){case yn.SIMPLE_PINHOLE:return"SIMPLE_PINHOLE";case yn.PINHOLE:return"PINHOLE";case yn.SIMPLE_RADIAL:return"SIMPLE_RADIAL";case yn.RADIAL:return"RADIAL";case yn.OPENCV:return"OPENCV";case yn.FULL_OPENCV:return"FULL_OPENCV"}}function xc(n){const e=n.numCameras,t=new Int32Array(e),o=new Int32Array(e),r=new Int32Array(e),s=new Int32Array(e),c=new Int32Array(e),f=new Int32Array(e),i=new Float64Array(e),l=new Float64Array(e),a=new Float64Array(e),u=new Float64Array(e),d=new Float64Array(e),h=new Float64Array(e),g=new Float64Array(e);for(let k=0;k<e;k++){const[,,U,v]=Vt(n.cameraParams,k,n.cameraModel[k]);u[k]=U,d[k]=v,h[k]=1/Math.max(1,n.cameraWidth[k]*.5),g[k]=1/Math.max(1,n.cameraHeight[k]*.5)}for(let k=0;k<n.numImages;k++)n.registered[k]&&(t[n.imageCamera[k]]+=1);const p=n.rotation,y=n.translation,m=n.xyz,b=n.xy,B=n.alive,w=n.registered,P=n.pointOf,A=n.imageOf,S=n.imageCamera,E=n.cameraModel,T=n.cameraParams,C=ra*ra,O=oa*oa;for(let k=0;k<n.numKeypoints;k++){const U=P[k];if(U<0||!B[U])continue;const v=A[k];if(!w[v])continue;const _=S[v],j=b[k*2],F=b[k*2+1],N=(j-u[_])*h[_],G=(F-d[_])*g[_],q=N*N+G*G,L=q>=O;o[_]+=1,L&&(r[_]+=1);const D=v*9,z=v*3,R=U*3,V=m[R],$=m[R+1],Y=m[R+2],W=p[D]*V+p[D+1]*$+p[D+2]*Y+y[z],X=p[D+3]*V+p[D+4]*$+p[D+5]*Y+y[z+1],H=p[D+6]*V+p[D+7]*$+p[D+8]*Y+y[z+2];if(!(H>er)||!zt(T,_,E[_],W,X,H,zr,0))continue;const J=zr[0]-j,rn=zr[1]-F,K=J*J+rn*rn;if(!Number.isFinite(K))continue;const on=K>ko?ko:K;i[_]+=on,s[_]+=1,q<C?(l[_]+=on,c[_]+=1):L&&(a[_]+=on,f[_]+=1)}const x=new Float64Array(e),M=new Float64Array(e),I=new Float64Array(e);for(let k=0;k<e;k++)x[k]=s[k]>0?Math.sqrt(i[k]/s[k]):1/0,M[k]=c[k]>0?Math.sqrt(l[k]/c[k]):1/0,I[k]=f[k]>0?Math.sqrt(a[k]/f[k]):1/0;return{camRegCount:t,camObsCount:o,camOuterCount:r,validObs:s,rmsPx:x,innerValidObs:c,innerRmsPx:M,outerValidObs:f,outerRmsPx:I}}async function Bc(n,e,t,o={}){const r=o.maxModelKind??yn.OPENCV,s=o.minRegisteredImages??10,c=o.minObservations??500,f=o.allowPromoteFromPinhole??!1,i=o.maxTiers??2,l=o.minPreScreenOuterRmsPx??.2,a=o.minPreScreenOuterOverInner??1.25,u=o.forcePromoteUpTo,d=o.skipPreScreen??!1,h=o.onLog??(()=>{});let g=null;const p=[];let y=0;for(let m=0;m<i;m++){const b=[];if(g===null){const x=xc(n);for(let M=0;M<n.numCameras;M++){const I=n.cameraModel[M];if(!f&&(I===yn.SIMPLE_PINHOLE||I===yn.PINHOLE))continue;const k=Ga(I,r);if(k===null||x.camRegCount[M]<s||x.camObsCount[M]<c)continue;const U=Math.max(60,Math.ceil(.1*x.camObsCount[M]));if(!(x.camOuterCount[M]<U)){if(!d&&!(u!==void 0&&I<u)){const v=x.innerRmsPx[M],_=x.outerRmsPx[M],j=x.innerValidObs[M]>=30&&v>1e-9;if(!(_>=l&&(!j||_>=v*a))){const N=j?(_/v).toFixed(3):"n/a";h(`Progressive camera pre-screen skip cam ${M}: ${tr(I)} -> ${tr(k)} (rms=${x.rmsPx[M].toFixed(3)}px, inner=${v.toFixed(3)}px, outer=${_.toFixed(3)}px, ratio=${N})`);continue}}b.push({camIdx:M,fromKind:I,toKind:k})}}if(b.length===0)break;g=hc(n)}else{const x=[];for(let I=0;I<n.numCameras;I++){const k=n.cameraModel[I];if(!f&&(k===yn.SIMPLE_PINHOLE||k===yn.PINHOLE))continue;const U=Ga(k,r);if(U===null||g.camRegCount[I]<s||g.camObsCount[I]<c)continue;const v=Math.max(60,Math.ceil(.1*g.camObsCount[I]));g.camOuterCount[I]<v||x.push({camIdx:I,fromKind:k,toKind:U})}if(x.length===0)break;const M=Ko(n,g,x.map(I=>I.camIdx));for(const I of x){if(!d&&!(u!==void 0&&I.fromKind<u)){const k=M.get(I.camIdx),U=k.innerValidObs>=30&&k.innerRmsPx>1e-9;if(!(k.outerRmsPx>=l&&(!U||k.outerRmsPx>=k.innerRmsPx*a))){const _=U?(k.outerRmsPx/k.innerRmsPx).toFixed(3):"n/a";h(`Progressive camera pre-screen skip cam ${I.camIdx}: ${tr(I.fromKind)} -> ${tr(I.toKind)} (rms=${k.rmsPx.toFixed(3)}px, inner=${k.innerRmsPx.toFixed(3)}px, outer=${k.outerRmsPx.toFixed(3)}px, ratio=${_})`);continue}}b.push(I)}if(b.length===0)break}const B=g,w=Ko(n,B,b.map(x=>x.camIdx));y+=1;const P=new Float64Array(n.numCameras);for(const x of b)P[x.camIdx]=Vt(n.cameraParams,x.camIdx,x.fromKind)[0];const A=bc(n);for(const x of b)Na(n.cameraParams,x.camIdx,x.fromKind,x.toKind),n.cameraModel[x.camIdx]=x.toKind;n.raysDirty=!0;const S={refineFocalLength:!0,refinePrincipalPoint:!1,refineExtraParams:!0,maxIterations:20,functionTolerance:1e-6,gradientTolerance:1e-5},T=await e(t,S)!==null,C=(x,M)=>{if(!M){for(const U of x){const v=w.get(U.camIdx);h(`Progressive camera reject cam ${U.camIdx}: ${tr(U.fromKind)} -> ${tr(U.toKind)} (baseRms=${v.rmsPx.toFixed(3)}, baseOuter=${v.outerRmsPx.toFixed(3)}, reason=ba-failed)`)}return[]}const I=Ko(n,B,x.map(U=>U.camIdx)),k=[];for(const U of x){const v=U.camIdx,_=n.cameraWidth[v],j=n.cameraHeight[v],F=w.get(v),N=I.get(v),G=wc(n,A.rotation,v),q=2*N.validObs,L=Ao[U.toKind].numParams-Ao[U.fromKind].numParams,D=q>0?q*Math.log(Math.max(N.sse,1e-12)/Math.max(F.sse,1e-12))+L*Math.log(Math.max(2,q)):1/0,z=X=>{h(`Progressive camera reject cam ${v}: ${tr(U.fromKind)} -> ${tr(U.toKind)} (rms ${F.rmsPx.toFixed(3)} -> ${N.rmsPx.toFixed(3)}px, outer ${F.outerRmsPx.toFixed(3)} -> ${N.outerRmsPx.toFixed(3)}px, dBIC=${Number.isFinite(D)?D.toFixed(1):"inf"}, poseShift=${Number.isFinite(G)?G.toFixed(3):"inf"}°, reason=${X})`)};if(Fr(n.cameraParams,v,U.toKind,_,j,.25,5,.65)){z("bogus-params");continue}if(!Zs(n.cameraParams,v,U.toKind,_,j)){z("non-monotonic-distortion");continue}if(F.validObs===0||N.validObs<F.validObs*.995){z("obs-retention");continue}const R=P[v],[V]=Vt(n.cameraParams,v,U.toKind);if(!(R>0)||!Number.isFinite(V)||Math.abs(V-R)/R>.15){z("focal-drift");continue}if(!Number.isFinite(G)||G>1.5){z("pose-shift");continue}if(N.medPx>F.medPx*1.01){z("median-regression");continue}if(!(D<-20)){z("bic");continue}const $=U.toKind===yn.OPENCV?.05:.04,Y=N.rmsPx<=F.rmsPx*(1-$),W=F.outerValidObs>0&&N.outerValidObs>=F.outerValidObs*.99&&N.outerRmsPx<=F.outerRmsPx*(1-.07)&&N.rmsPx<=F.rmsPx*(1-.025);if(!Y&&!W){z("rms-drop");continue}k.push({camIdx:v,fromKind:U.fromKind,toKind:U.toKind,baseRmsPx:F.rmsPx,afterRmsPx:N.rmsPx,baseOuterRmsPx:F.outerRmsPx,afterOuterRmsPx:N.outerRmsPx,deltaBic:D,medianPoseShiftDeg:G})}return k};let O=C(b,T);if(O.length===0){uo(n,A);break}if(O.length<b.length){uo(n,A);const x=new Set(O.map(k=>k.camIdx)),M=b.filter(k=>x.has(k.camIdx));for(const k of M)Na(n.cameraParams,k.camIdx,k.fromKind,k.toKind),n.cameraModel[k.camIdx]=k.toKind;n.raysDirty=!0;const I=await e(t,S);if(O=C(M,I!==null),O.length===0){uo(n,A);break}if(O.length<M.length){uo(n,A);break}}for(const x of O)n.cameraColmapModelId[x.camIdx]=bi(x.toKind),p.push(x),h(`Progressive camera upgrade cam ${x.camIdx}: ${tr(x.fromKind)} -> ${tr(x.toKind)} (rms ${x.baseRmsPx.toFixed(3)} -> ${x.afterRmsPx.toFixed(3)}px, outer ${x.baseOuterRmsPx.toFixed(3)} -> ${x.afterOuterRmsPx.toFixed(3)}px, dBIC=${x.deltaBic.toFixed(1)}, poseShift=${x.medianPoseShiftDeg.toFixed(3)}°)`);n.raysDirty=!0}return{promotions:p,tiersTried:y}}let Io=null,Wa=!1;async function vc(){if(Io)return!0;if(Wa)return!1;Wa=!0;try{const n=await import("./reconstruction-DEoSdNDH.js");return typeof n.default=="function"&&await n.default(),Io=n,!0}catch{return!1}}function Pc(n,e,t,o,r,s,c,f=100){const i=n.imageCamera[e],l=n.cameraModel[i],a=ma(l,s,!1,c),u=6+a.length,d=n.rotation.slice(e*9,e*9+9),h=n.translation.slice(e*3,e*3+3),g=n.cameraParams.slice(i*oe,(i+1)*oe),p=new Float64Array(9),y=new Float64Array(3),m=new Float64Array(oe),b=new Float64Array(oe),B=new Float64Array(2),w=new Float64Array(6),P=new Float64Array(2*oe),A=new Float64Array(u),S=new Float64Array(u),E=new Float64Array(u*u),T=new Float64Array(u*u),C=new Float64Array(u),O=new Float64Array(u),x=new Float64Array(u),M=new Uint8Array(r),I=(v,_,j,F)=>{let N=0,G=0,q=0;F&&(E.fill(0),C.fill(0),M.fill(0));for(let L=0;L<r;L++){const D=t[L*3],z=t[L*3+1],R=t[L*3+2],V=v[0]*D+v[1]*z+v[2]*R,$=v[3]*D+v[4]*z+v[5]*R,Y=v[6]*D+v[7]*z+v[8]*R,W=V+_[0],X=$+_[1],H=Y+_[2];if(!F&&!M[L])continue;if(!(H>er)){if(!F)return{cost:1/0,meanErr:1/0,valid:0};continue}if(!(F?hi(j,0,l,W,X,H,B,w,P):zt(j,0,l,W,X,H,B,0))){if(!F)return{cost:1/0,meanErr:1/0,valid:0};continue}F&&(M[L]=1);const rn=B[0]-o[L*2],K=B[1]-o[L*2+1],on=rn*rn+K*K;if(N+=Math.log1p(on),G+=Math.sqrt(on),q+=1,!F)continue;const tn=1/Math.sqrt(1+on),sn=rn*tn,bn=K*tn,Sn=w[0],In=w[1],Q=w[2],Z=w[3],nn=w[4],fn=w[5];A[0]=(-In*Y+Q*$)*tn,A[1]=(Sn*Y-Q*V)*tn,A[2]=(-Sn*$+In*V)*tn,A[3]=Sn*tn,A[4]=In*tn,A[5]=Q*tn,S[0]=(-nn*Y+fn*$)*tn,S[1]=(Z*Y-fn*V)*tn,S[2]=(-Z*$+nn*V)*tn,S[3]=Z*tn,S[4]=nn*tn,S[5]=fn*tn;for(let xn=0;xn<a.length;xn++){const Gn=a[xn];A[6+xn]=P[Gn]*tn,S[6+xn]=P[oe+Gn]*tn}for(let xn=0;xn<u;xn++){C[xn]+=A[xn]*sn+S[xn]*bn;for(let Gn=xn;Gn<u;Gn++){const Vn=A[xn]*A[Gn]+S[xn]*S[Gn];E[xn*u+Gn]+=Vn,xn!==Gn&&(E[Gn*u+xn]+=Vn)}}}return{cost:N,meanErr:q>0?G/q:1/0,valid:q}};let k=1e-4,U=I(d,h,g,!0);if(U.valid<4)return{ok:!1,meanErrPx:1/0};for(let v=0;v<f;v++){T.set(E);for(let j=0;j<u;j++){const F=Math.max(E[j*u+j],1e-12);T[j*u+j]+=k*F,O[j]=-C[j]}if(!wi(T,O,x,u)){if(k*=10,k>1e8)break;continue}pa(x[0],x[1],x[2],d,0,p,0),y[0]=h[0]+x[3],y[1]=h[1]+x[4],y[2]=h[2]+x[5],m.set(g);for(let j=0;j<a.length;j++)m[a[j]]+=x[6+j];const _=I(p,y,m,!1);if(_.valid>=4&&_.valid>=U.valid&&_.cost<U.cost){const j=U.cost-_.cost<=1e-10*Math.max(1e-12,U.cost);if(d.set(p),h.set(y),g.set(m),j||v+1>=f){U=_;break}U=I(d,h,g,!0),k=Math.max(k/10,1e-12)}else if(k*=10,k>1e8)break}for(let v=0;v<9;v++)if(!Number.isFinite(d[v]))return{ok:!1,meanErrPx:1/0};for(let v=0;v<3;v++)if(!Number.isFinite(h[v]))return{ok:!1,meanErrPx:1/0};for(let v=0;v<oe;v++)if(!Number.isFinite(g[v]))return{ok:!1,meanErrPx:1/0};return b.set(g),n.rotation.set(d,e*9),n.translation.set(h,e*3),a.length>0&&(n.cameraParams.set(b,i*oe),n.raysDirty=!0),{ok:!0,meanErrPx:U.meanErr}}function Sc(n,e,t,o,r,s,c=12,f=500,i=0){if(t<6)return null;const[l,a,u,d]=Vt(o,r,s),h=l>1e-9?1/l:1,g=a>1e-9?1/a:1,p=c*c,y=new Float64Array(2),m=new Uint8Array(t),b=(R,V)=>{let $=0;for(let Y=0;Y<t;Y++){const W=n[Y*3],X=n[Y*3+1],H=n[Y*3+2],J=R[0]*W+R[1]*X+R[2]*H+V[0],rn=R[3]*W+R[4]*X+R[5]*H+V[1],K=R[6]*W+R[7]*X+R[8]*H+V[2];if(!(K>er)){m[Y]=0;continue}if(!zt(o,r,s,J,rn,K,y,0)){m[Y]=0;continue}const on=y[0]-e[Y*2],tn=y[1]-e[Y*2+1];on*on+tn*tn<=p?(m[Y]=1,$+=1):m[Y]=0}return $},B=new Float64Array(2),w=[],P=new Int32Array(t).fill(-1),A=new Float64Array(t*2);for(let R=0;R<t;R++){const V=(e[R*2]-u)*h,$=(e[R*2+1]-d)*g;if(Uo(o,r,s,V,$,B,0)){const Y=w.length;P[R]=Y,w.push(R),A[Y*2]=B[0],A[Y*2+1]=B[1]}}const S=w.length;if(S<6)return null;if(Io?.solve_pnp){let R=0,V=0,$=0;for(let H=0;H<S;H++){const J=w[H]*3;R+=n[J],V+=n[J+1],$+=n[J+2]}R/=S,V/=S,$/=S;const Y=new Float32Array(S*3),W=new Float32Array(S*2);for(let H=0;H<S;H++){const J=w[H];Y[H*3]=n[J*3]-R,Y[H*3+1]=n[J*3+1]-V,Y[H*3+2]=n[J*3+2]-$,W[H*2]=l*A[H*2]+u,W[H*2+1]=a*A[H*2+1]+d}const X=Io.solve_pnp(Y,W,l,a,u,d,c,f,i>>>0);if(X&&X.length>=12+S){const H=new Float64Array(9);for(let K=0;K<9;K++)H[K]=X[K];const J=new Float64Array([X[9]-(H[0]*R+H[1]*V+H[2]*$),X[10]-(H[3]*R+H[4]*V+H[5]*$),X[11]-(H[6]*R+H[7]*V+H[8]*$)]),rn=b(H,J);if(rn>=6)return{R:H,t:J,inliers:m.slice(),inlierCount:rn}}}const E=new Float64Array(144),T=new Float64Array(144),C=new Float64Array(144),O=new Float64Array(12),x=new Float64Array(12),M=new Float64Array(9),I=new Float64Array(9),k=new Float64Array(3),U=R=>{const V=R.length;if(V<6)return!1;let $=0,Y=0,W=0;for(let Z=0;Z<V;Z++){const nn=R[Z]*3;$+=n[nn],Y+=n[nn+1],W+=n[nn+2]}$/=V,Y/=V,W/=V;let X=0;for(let Z=0;Z<V;Z++){const nn=R[Z]*3;X+=Math.hypot(n[nn]-$,n[nn+1]-Y,n[nn+2]-W)}const H=X>1e-12?Math.sqrt(3)*V/X:1;E.fill(0);for(let Z=0;Z<V;Z++){const nn=R[Z],fn=P[nn];if(fn<0)continue;const xn=(n[nn*3]-$)*H,Gn=(n[nn*3+1]-Y)*H,Vn=(n[nn*3+2]-W)*H,ue=A[fn*2],Se=A[fn*2+1];x[0]=xn,x[1]=Gn,x[2]=Vn,x[3]=1,x[4]=0,x[5]=0,x[6]=0,x[7]=0,x[8]=-ue*xn,x[9]=-ue*Gn,x[10]=-ue*Vn,x[11]=-ue;for(let Hn=0;Hn<12;Hn++){const Ze=x[Hn];for(let Ee=Hn;Ee<12;Ee++)E[Hn*12+Ee]+=Ze*x[Ee]}x[0]=0,x[1]=0,x[2]=0,x[3]=0,x[4]=xn,x[5]=Gn,x[6]=Vn,x[7]=1,x[8]=-Se*xn,x[9]=-Se*Gn,x[10]=-Se*Vn,x[11]=-Se;for(let Hn=0;Hn<12;Hn++){const Ze=x[Hn];for(let Ee=Hn;Ee<12;Ee++)E[Hn*12+Ee]+=Ze*x[Ee]}}for(let Z=0;Z<12;Z++)for(let nn=Z+1;nn<12;nn++)E[nn*12+Z]=E[Z*12+nn];const J=ic(E,12,T,C,O);if(!J)return!1;M[0]=J[0],M[1]=J[1],M[2]=J[2],M[3]=J[4],M[4]=J[5],M[5]=J[6],M[6]=J[8],M[7]=J[9],M[8]=J[10];let rn=J[3],K=J[7],on=J[11];if(on<0){for(let Z=0;Z<9;Z++)M[Z]=-M[Z];rn=-rn,K=-K,on=-on}const tn=Math.hypot(M[0],M[1],M[2],M[3],M[4],M[5],M[6],M[7],M[8])/Math.sqrt(3);if(!(tn>1e-12)||!Number.isFinite(tn))return!1;for(let Z=0;Z<9;Z++)I[Z]=M[Z]/tn;let sn=rn/tn,bn=K/tn,Sn=on/tn;if(I[0]*(I[4]*I[8]-I[5]*I[7])-I[1]*(I[3]*I[8]-I[5]*I[6])+I[2]*(I[3]*I[7]-I[4]*I[6])<0){for(let Z=0;Z<9;Z++)I[Z]=-I[Z];sn=-sn,bn=-bn,Sn=-Sn}if(!ac(I))return!1;k[0]=sn/H-(I[0]*$+I[1]*Y+I[2]*W),k[1]=bn/H-(I[3]*$+I[4]*Y+I[5]*W),k[2]=Sn/H-(I[6]*$+I[7]*Y+I[8]*W);let Q=0;for(let Z=0;Z<V;Z++){const nn=R[Z]*3;I[6]*n[nn]+I[7]*n[nn+1]+I[8]*n[nn+2]+k[2]>er&&(Q+=1)}return!(Q<V*.5)},v=new Float64Array(9),_=new Float64Array(3);let j=!1;const F=new Uint8Array(t);let N=0,G=(i^2654435769)>>>0||12345;const q=R=>(G^=G<<13,G^=G>>>17,G^=G<<5,(G>>>0)%R),L=Math.max(0,f),D=[];if(U(w)){const R=b(I,k);R>N&&(N=R,j=!0,v.set(I),_.set(k),F.set(m))}for(let R=0;R<L&&N<t*.9;R++){for(D.length=0;D.length<6;){const $=w[q(S)];D.includes($)||D.push($)}if(!U(D))continue;const V=b(I,k);V>N&&(N=V,j=!0,v.set(I),_.set(k),F.set(m))}if(!j||N<6)return null;const z=[];for(let R=0;R<t;R++)F[R]&&P[R]>=0&&z.push(R);if(U(z)){const R=b(I,k);R>=N&&(N=R,v.set(I),_.set(k),F.set(m))}return{R:v,t:_,inliers:F,inlierCount:N}}const Ac=900,kc=2e6;function Ic(n,e){const t=new Uint32Array(n.pointCount);for(let r=0;r<n.numKeypoints;r++){const s=n.pointOf[r];if(s<0||!n.alive[s])continue;const c=n.imageOf[r];n.registered[c]&&(e&&!e[c]||(t[s]+=1))}let o=0;for(let r=0;r<n.pointCount;r++){const s=t[r];s>=2&&(o+=s*(s+1)*.5)}return o}function Mc(n,e,t){const{obsKp:o,ptPtr:r}=t.existingCsr??xi(n),s=t.existingCsr!==void 0,c=t.maxObsPerPoint!==void 0&&t.maxObsPerPoint>=4?Math.floor(t.maxObsPerPoint):0;let f=null;if(c>0){f=new Uint32Array(n.numImages);for(let v=0;v<n.pointCount;v++){if(!n.alive[v])continue;const _=r[v],j=r[v+1];for(let F=_;F<j;F++){const N=o[F];if(s&&n.pointOf[N]!==v)continue;const G=n.imageOf[N];n.registered[G]&&(t.includeImages&&!t.includeImages[G]||(f[G]+=1))}}}const i=[],l=[],a=[],u=[0],d=[];let h=new Uint8Array(0);for(let v=0;v<n.pointCount;v++){if(!n.alive[v])continue;const _=r[v],j=r[v+1];d.length=0;let F=!0,N=-1;for(let q=_;q<j;q++){const L=o[q];if(s&&n.pointOf[L]!==v)continue;const D=n.imageOf[L];n.registered[D]&&(t.includeImages&&!t.includeImages[D]||(D<N&&(F=!1),N=D,d.push(L)))}if(d.length<2)continue;F||d.sort((q,L)=>n.imageOf[q]-n.imageOf[L]);const G=i.length;if(i.push(v),c>0&&f&&d.length>c){const q=d.length;h.length<q?h=new Uint8Array(q):h.fill(0,0,q),h[0]=1,h[q-1]=1;for(let L=1;L<c-1;L++)h[Math.round(L*(q-1)/(c-1))]=1;for(let L=0;L<q;L++){const D=d[L];(h[L]||f[n.imageOf[D]]<24)&&(l.push(D),a.push(G))}}else for(let q=0;q<d.length;q++)l.push(d[q]),a.push(G);u.push(l.length)}const g=i.length,p=l.length,y=Int32Array.from(l),m=Int32Array.from(a),b=Int32Array.from(u),B=new Int32Array(p),w=new Int32Array(p),P=new Uint8Array(n.numImages),A=new Uint8Array(n.numCameras);for(let v=0;v<p;v++){const _=n.imageOf[y[v]];B[v]=_;const j=n.imageCamera[_];w[v]=j,P[_]=1,A[j]=1}const S=new Uint8Array(n.numImages*6);for(let v=0;v<n.numImages;v++)if(!P[v]||e.constantPose[v])for(let _=0;_<6;_++)S[v*6+_]=1;for(const v of e.fixedTranslation)v.image>=0&&v.image<n.numImages&&(S[v.image*6+3+v.axis]=1);let E=0;const T=new Int32Array(n.numImages*6).fill(-1),C=new Int32Array(n.numImages).fill(-1),O=new Int32Array(n.numImages);for(let v=0;v<n.numImages;v++){let _=0;for(let j=0;j<6;j++)S[v*6+j]||(_===0&&(C[v]=E),T[v*6+j]=E++,_+=1);O[v]=_}const x=E,M=new Array(n.numCameras),I=new Int32Array(n.numCameras*oe).fill(-1);for(let v=0;v<n.numCameras;v++){if(!A[v]||t.constantCamera?.[v]){M[v]=[];continue}const _=ma(n.cameraModel[v],t.refineFocalLength,t.refinePrincipalPoint,t.refineExtraParams);M[v]=_;for(let j=0;j<_.length;j++)I[v*oe+_[j]]=E++}const k=new Int32Array(E).fill(-1);for(let v=0;v<n.numImages;v++){const _=C[v],j=O[v];for(let F=0;F<j;F++)k[_+F]=v}const U=new Int32Array(p+1);for(let v=0;v<p;v++)U[v+1]=U[v]+O[B[v]]+M[w[v]].length;return{activePts:i,numPts:g,numObs:p,numPoseY:x,numY:E,obsKp:y,obsPt:m,obsImg:B,obsCam:w,activePtPtr:b,usedImg:P,poseParamIdx:T,imgPoseStart:C,imgPoseLen:O,yToImg:k,camFreeCols:M,camParamIdx:I,obsPtr:U}}function Ka(n,e,t){const o=t.gradientTolerance??1e-4,r=Mc(n,e,t),{activePts:s,numPts:c,numObs:f,numPoseY:i,numY:l,obsKp:a,obsPt:u,obsImg:d,obsCam:h,activePtPtr:g,usedImg:p,poseParamIdx:y,imgPoseStart:m,imgPoseLen:b,yToImg:B,camFreeCols:w,camParamIdx:P,obsPtr:A}=r;if(c===0||f===0)return{iterations:0,initialCost:0,finalCost:0,numObservations:0,meanReprojErrorPx:0,converged:!0};const S=new Float64Array(n.rotation),E=new Float64Array(n.translation),T=new Float64Array(n.cameraParams),C=new Float64Array(c*3);for(let en=0;en<c;en++){const un=s[en]*3;C[en*3]=n.xyz[un],C[en*3+1]=n.xyz[un+1],C[en*3+2]=n.xyz[un+2]}const O=new Float64Array(n.rotation.length),x=new Float64Array(n.translation.length),M=new Float64Array(n.cameraParams.length),I=new Float64Array(c*3),k=A[f],U=new Int32Array(f),v=new Uint8Array(f),_=new Int32Array(k),j=new Float64Array(f*2),F=new Float64Array(k),N=new Float64Array(k),G=new Float64Array(f*6);let q=0;for(let en=0;en<c;en++){const un=g[en+1]-g[en];q+=un*(un+1)*.5}const L=l<=Ac&&q<=kc,D=L?new Float64Array(k*3):new Float64Array(0),z=L?new Float64Array(l*l):new Float64Array(0),R=L?new Int32Array(0):new Int32Array(n.numImages),V=L?new Uint8Array(0):new Uint8Array(n.numImages);let $=0;const Y=L?new Int32Array(0):new Int32Array(n.numCameras).fill(-1),W=L?new Int32Array(0):new Int32Array(n.numCameras),X=L?new Uint8Array(0):new Uint8Array(n.numCameras);let H=0;if(!L){for(let en=0;en<n.numImages;en++){R[en]=$;const un=b[en];$+=un*un}for(let en=0;en<n.numCameras;en++){W[en]=H;const un=w[en];un.length>0&&(Y[en]=P[en*oe+un[0]],H+=un.length*un.length)}}const J=L?new Float64Array(0):new Float64Array($),rn=L?new Float64Array(0):new Float64Array($),K=L?new Float64Array(0):new Float64Array(n.numImages*6),on=L?new Float64Array(0):new Float64Array(H),tn=L?new Float64Array(0):new Float64Array(H),sn=L?new Float64Array(0):new Float64Array(n.numCameras*oe),bn=new Float64Array(l),Sn=new Float64Array(c*3),In=new Float64Array(l),Q=new Float64Array(c*3),Z=new Float64Array(c*9),nn=new Float64Array(c*9),fn=new Float64Array(2),xn=new Float64Array(6),Gn=new Float64Array(2*oe),Vn=new Float64Array(12),ue=(en,un,mn,Rn)=>{let Fn=0,Bn=0;for(let Dn=0;Dn<f;Dn++){const ee=a[Dn],On=d[Dn],te=h[Dn],an=u[Dn],gn=n.cameraModel[te],pn=On*9,En=On*3,vn=an*3,Qn=Rn[vn],Tn=Rn[vn+1],zn=Rn[vn+2],Xn=en[pn]*Qn+en[pn+1]*Tn+en[pn+2]*zn+un[En],ge=en[pn+3]*Qn+en[pn+4]*Tn+en[pn+5]*zn+un[En+1],be=en[pn+6]*Qn+en[pn+7]*Tn+en[pn+8]*zn+un[En+2];if(!(be>er)||!zt(mn,te,gn,Xn,ge,be,fn,0))continue;const wn=fn[0]-n.xy[ee*2],qn=fn[1]-n.xy[ee*2+1];Fn+=Math.hypot(wn,qn),Bn+=1}return Bn>0?Fn/Bn:0},Se=(en,un,mn,Rn,Fn)=>{let Bn=0,Dn=0,ee=0;Fn&&(bn.fill(0),Sn.fill(0),In.fill(0),Q.fill(0),Z.fill(0),v.fill(0),L?z.fill(0):(J.fill(0),on.fill(0)));for(let On=0;On<f;On++){if(!Fn&&!v[On])continue;const te=a[On],an=d[On],gn=h[On],pn=u[On],En=n.cameraModel[gn],vn=an*9,Qn=an*3,Tn=pn*3,zn=Rn[Tn],Xn=Rn[Tn+1],ge=Rn[Tn+2],be=en[vn]*zn+en[vn+1]*Xn+en[vn+2]*ge,wn=en[vn+3]*zn+en[vn+4]*Xn+en[vn+5]*ge,qn=en[vn+6]*zn+en[vn+7]*Xn+en[vn+8]*ge,xe=be+un[Qn],he=wn+un[Qn+1],de=qn+un[Qn+2];if(!(de>er)){if(!Fn)return{cost:1/0,meanErr:1/0};U[On]=0,j[On*2]=0,j[On*2+1]=0,G.fill(0,On*6,On*6+6);continue}if(!(Fn?hi(mn,gn,En,xe,he,de,fn,xn,Gn):zt(mn,gn,En,xe,he,de,fn,0))){if(!Fn)return{cost:1/0,meanErr:1/0};U[On]=0,j[On*2]=0,j[On*2+1]=0,G.fill(0,On*6,On*6+6);continue}const $n=fn[0]-n.xy[te*2],ce=fn[1]-n.xy[te*2+1],Un=$n*$n+ce*ce,Kn=Math.sqrt(1+Un);if(Bn+=Un/(Kn+1),ee+=1,!Fn)continue;Dn+=Math.sqrt(Un),v[On]=1;const Mn=1/Math.sqrt(Kn),Me=$n*Mn,ot=ce*Mn;j[On*2]=Me,j[On*2+1]=ot;const xt=xn[0],_t=xn[1],Ot=xn[2],dn=xn[3],kn=xn[4],re=xn[5],Ce=(xt*en[vn]+_t*en[vn+3]+Ot*en[vn+6])*Mn,ye=(xt*en[vn+1]+_t*en[vn+4]+Ot*en[vn+7])*Mn,Je=(xt*en[vn+2]+_t*en[vn+5]+Ot*en[vn+8])*Mn,Xe=(dn*en[vn]+kn*en[vn+3]+re*en[vn+6])*Mn,se=(dn*en[vn+1]+kn*en[vn+4]+re*en[vn+7])*Mn,jn=(dn*en[vn+2]+kn*en[vn+5]+re*en[vn+8])*Mn,Oe=On*6;G[Oe]=Ce,G[Oe+1]=ye,G[Oe+2]=Je,G[Oe+3]=Xe,G[Oe+4]=se,G[Oe+5]=jn,Sn[Tn]+=Ce*Me+Xe*ot,Sn[Tn+1]+=ye*Me+se*ot,Sn[Tn+2]+=Je*Me+jn*ot;const ne=pn*9,ft=Ce*Ce+Xe*Xe,At=Ce*ye+Xe*se,$t=Ce*Je+Xe*jn,An=ye*ye+se*se,Ve=ye*Je+se*jn,gt=Je*Je+jn*jn;Z[ne]+=ft,Z[ne+1]+=At,Z[ne+2]+=$t,Z[ne+3]+=At,Z[ne+4]+=An,Z[ne+5]+=Ve,Z[ne+6]+=$t,Z[ne+7]+=Ve,Z[ne+8]+=gt,Q[Tn]+=ft,Q[Tn+1]+=An,Q[Tn+2]+=gt,Vn[0]=-_t*qn+Ot*wn,Vn[1]=xt*qn-Ot*be,Vn[2]=-xt*wn+_t*be,Vn[3]=xt,Vn[4]=_t,Vn[5]=Ot,Vn[6]=-kn*qn+re*wn,Vn[7]=dn*qn-re*be,Vn[8]=-dn*wn+kn*be,Vn[9]=dn,Vn[10]=kn,Vn[11]=re;let qe=0;const Be=A[On],st=Be*3;for(let at=0;at<6;at++){const ke=y[an*6+at];if(ke<0)continue;const Ue=Vn[at]*Mn,ve=Vn[6+at]*Mn,Fe=Be+qe;_[Fe]=ke,F[Fe]=Ue,N[Fe]=ve,bn[ke]+=Ue*Me+ve*ot,In[ke]+=Ue*Ue+ve*ve,L&&(D[st+qe*3]=Ue*Ce+ve*Xe,D[st+qe*3+1]=Ue*ye+ve*se,D[st+qe*3+2]=Ue*Je+ve*jn),qe+=1}const sr=w[gn];for(let at=0;at<sr.length;at++){const ke=sr[at],Ue=P[gn*oe+ke];if(Ue<0)continue;const ve=Gn[ke]*Mn,Fe=Gn[oe+ke]*Mn,nt=Be+qe;_[nt]=Ue,F[nt]=ve,N[nt]=Fe,bn[Ue]+=ve*Me+Fe*ot,In[Ue]+=ve*ve+Fe*Fe,L&&(D[st+qe*3]=ve*Ce+Fe*Xe,D[st+qe*3+1]=ve*ye+Fe*se,D[st+qe*3+2]=ve*Je+Fe*jn),qe+=1}if(U[On]=qe,L&&qe>0)if(b[an]===6){const ke=m[an],Ue=F[Be],ve=N[Be],Fe=F[Be+1],nt=N[Be+1],Lt=F[Be+2],Ut=N[Be+2],Rt=F[Be+3],Qt=N[Be+3],gr=F[Be+4],yr=N[Be+4],br=F[Be+5],hr=N[Be+5];let Ye=ke*l+ke;z[Ye]+=Ue*Ue+ve*ve,Ye+=l,z[Ye]+=Fe*Ue+nt*ve,z[Ye+1]+=Fe*Fe+nt*nt,Ye+=l,z[Ye]+=Lt*Ue+Ut*ve,z[Ye+1]+=Lt*Fe+Ut*nt,z[Ye+2]+=Lt*Lt+Ut*Ut,Ye+=l,z[Ye]+=Rt*Ue+Qt*ve,z[Ye+1]+=Rt*Fe+Qt*nt,z[Ye+2]+=Rt*Lt+Qt*Ut,z[Ye+3]+=Rt*Rt+Qt*Qt,Ye+=l,z[Ye]+=gr*Ue+yr*ve,z[Ye+1]+=gr*Fe+yr*nt,z[Ye+2]+=gr*Lt+yr*Ut,z[Ye+3]+=gr*Rt+yr*Qt,z[Ye+4]+=gr*gr+yr*yr,Ye+=l,z[Ye]+=br*Ue+hr*ve,z[Ye+1]+=br*Fe+hr*nt,z[Ye+2]+=br*Lt+hr*Ut,z[Ye+3]+=br*Rt+hr*Qt,z[Ye+4]+=br*gr+hr*yr,z[Ye+5]+=br*br+hr*hr;for(let Tr=6;Tr<qe;Tr++){const Ir=_[Be+Tr]*l,Mr=F[Be+Tr],Cr=N[Be+Tr];z[Ir+ke]+=Mr*Ue+Cr*ve,z[Ir+ke+1]+=Mr*Fe+Cr*nt,z[Ir+ke+2]+=Mr*Lt+Cr*Ut,z[Ir+ke+3]+=Mr*Rt+Cr*Qt,z[Ir+ke+4]+=Mr*gr+Cr*yr,z[Ir+ke+5]+=Mr*br+Cr*hr;for(let Kr=6;Kr<=Tr;Kr++)z[Ir+_[Be+Kr]]+=Mr*F[Be+Kr]+Cr*N[Be+Kr]}}else for(let ke=0;ke<qe;ke++){const Ue=_[Be+ke],ve=F[Be+ke],Fe=N[Be+ke];for(let nt=ke;nt<qe;nt++){const Lt=_[Be+nt];z[Lt*l+Ue]+=ve*F[Be+nt]+Fe*N[Be+nt]}}else if(!L&&qe>0){const at=b[an];if(at>0){const Ue=R[an];for(let ve=0;ve<at;ve++){const Fe=Be+ve,nt=F[Fe],Lt=N[Fe];for(let Ut=ve;Ut<at;Ut++){const Rt=Be+Ut;J[Ue+Ut*at+ve]+=nt*F[Rt]+Lt*N[Rt]}}}const ke=sr.length;if(ke>0){const Ue=W[gn],ve=Be+at;for(let Fe=0;Fe<ke;Fe++){const nt=ve+Fe,Lt=F[nt],Ut=N[nt];for(let Rt=Fe;Rt<ke;Rt++){const Qt=ve+Rt;on[Ue+Rt*ke+Fe]+=Lt*F[Qt]+Ut*N[Qt]}}}}}return{cost:Bn,meanErr:ee>0?Dn/ee:0}};let Hn=Se(S,E,T,C,!0);const Ze=Hn.cost,Ee=()=>{let en=0;for(let un=0;un<l;un++){const mn=Math.abs(bn[un]);mn>en&&(en=mn)}for(let un=0;un<c*3;un++){const mn=Math.abs(Sn[un]);mn>en&&(en=mn)}return en};if(Ee()<=o)return{iterations:0,initialCost:Ze,finalCost:Hn.cost,numObservations:f,meanReprojErrorPx:Hn.meanErr,converged:!0};const Re=new Float64Array(l),_n=new Float64Array(c*3),ae=new Float64Array(l),Yn=new Float64Array(l),pe=new Float64Array(c*3),Jn=new Float64Array(c*3),Cn=L?new Float64Array(l*l):new Float64Array(0),je=L?new Float64Array(l):new Float64Array(0);let Ae=L?new Float64Array(216):new Float64Array(0);const mt=L?new Int32Array(l):new Int32Array(0),Ft=L?new Int32Array(l):new Int32Array(0);let Te=L?new Int32Array(Math.min(l,128)):new Int32Array(0),hn=L?new Float64Array(216):new Float64Array(0),kt=L?new Int32Array(32):new Int32Array(0),yt=L?new Int32Array(32):new Int32Array(0),qt=L?new Int32Array(32):new Int32Array(0),ct=0;const Qe=L?new Float64Array(0):new Float64Array(l),pt=L?new Float64Array(0):new Float64Array(l),ut=L?new Float64Array(0):new Float64Array(l),Gt=L?new Float64Array(0):new Float64Array(l),_e=L?new Float64Array(0):new Float64Array(l);let tt=L?new Float64Array(0):new Float64Array(32),bt=L?new Float64Array(0):new Float64Array(32);const ht=L?new Float64Array(0):new Float64Array(18),De=L?new Float64Array(0):new Float64Array(18),It=L?new Int32Array(0):new Int32Array(n.numCameras),it=L?new Int32Array(0):new Int32Array(n.numCameras),Zn=L?new Float64Array(0):new Float64Array(n.numCameras*oe*3),Mt=L?new Float64Array(0):new Float64Array(oe*3);let Nt=0;const Ct=(en,un)=>{un.fill(0);for(let mn=0;mn<c;mn++){const Rn=g[mn],Fn=g[mn+1],Bn=Fn-Rn;if(Bn>tt.length){let En=tt.length;for(;En<Bn;)En*=2;tt=new Float64Array(En),bt=new Float64Array(En)}let Dn=0,ee=0,On=0;for(let En=Rn;En<Fn;En++){const vn=U[En],Qn=En-Rn;if(vn===0){tt[Qn]=0,bt[Qn]=0;continue}const Tn=A[En];let zn=0,Xn=0;for(let be=0;be<vn;be++){const wn=Tn+be,qn=en[_[wn]];zn+=F[wn]*qn,Xn+=N[wn]*qn}tt[Qn]=zn,bt[Qn]=Xn;const ge=En*6;Dn+=G[ge]*zn+G[ge+3]*Xn,ee+=G[ge+1]*zn+G[ge+4]*Xn,On+=G[ge+2]*zn+G[ge+5]*Xn}const te=mn*9,an=nn[te]*Dn+nn[te+1]*ee+nn[te+2]*On,gn=nn[te+3]*Dn+nn[te+4]*ee+nn[te+5]*On,pn=nn[te+6]*Dn+nn[te+7]*ee+nn[te+8]*On;for(let En=Rn;En<Fn;En++){const vn=U[En];if(vn===0)continue;const Qn=En-Rn,Tn=En*6,zn=tt[Qn]-(G[Tn]*an+G[Tn+1]*gn+G[Tn+2]*pn),Xn=bt[Qn]-(G[Tn+3]*an+G[Tn+4]*gn+G[Tn+5]*pn),ge=A[En];for(let be=0;be<vn;be++){const wn=ge+be;un[_[wn]]+=F[wn]*zn+N[wn]*Xn}}}for(let mn=0;mn<l;mn++)un[mn]+=Re[mn]*en[mn]},Le=l-i,ln=L&&Le>0?new Int32Array(Le):new Int32Array(0),me=L&&Le>0?new Int32Array(Le):new Int32Array(0);let Wn=L&&Le>0?new Int32Array(Math.min(Le,16)):new Int32Array(0),fe=L&&Le>0?new Float64Array(Math.min(Le,16)*3):new Float64Array(0),Ne=0;const rt=en=>{if(en>Te.length){let un=Te.length;for(;un<en;)un*=2;const mn=new Int32Array(un);mn.set(Te),Te=mn}if(en*3>hn.length){let un=hn.length;for(;un<en*3;)un*=2;const mn=new Float64Array(un);mn.set(hn),hn=mn,Ae=new Float64Array(un)}},lt=en=>{if(en>Wn.length){let un=Wn.length;for(;un<en;)un*=2;const mn=new Int32Array(un);mn.set(Wn),Wn=mn}if(en*3>fe.length){let un=fe.length;for(;un<en*3;)un*=2;const mn=new Float64Array(un);mn.set(fe),fe=mn}},jt=()=>{Cn.set(z);for(let en=0;en<l;en++)Cn[en*l+en]+=Re[en];for(let en=0;en<c;en++){const un=g[en],mn=g[en+1];let Rn=0,Fn=-1,Bn=!0,Dn=0;Ne+=1,Ne===2147483647&&(ln.fill(0),Ne=1);let ee=0;const On=mn-un;for(let wn=un;wn<mn;wn++)ee+=U[wn];if(ee===0)continue;if(rt(ee),On>kt.length){let wn=kt.length;for(;wn<On;)wn*=2;kt=new Int32Array(wn),yt=new Int32Array(wn),qt=new Int32Array(wn)}Le>0&&lt(Math.min(Le,ee));let te=0;for(let wn=un;wn<mn;wn++){const qn=U[wn];if(qn===0)continue;const xe=A[wn],he=xe*3,de=d[wn],Ln=b[de];if(Ln>0){const $n=m[de];if($n<=Fn){Bn=!1;break}Fn=$n+Ln-1,kt[te]=$n,yt[te]=Ln,qt[te]=Rn*3,te+=1;for(let ce=0;ce<Ln;ce++){const Un=(Rn+ce)*3,Kn=he+ce*3;hn[Un]=D[Kn],hn[Un+1]=D[Kn+1],hn[Un+2]=D[Kn+2]}Rn+=Ln}for(let $n=Ln;$n<qn;$n++){const ce=_[xe+$n],Un=he+$n*3,Kn=ce-i;let Mn;if(ln[Kn]===Ne)Mn=me[Kn];else{Mn=Dn++,ln[Kn]=Ne,me[Kn]=Mn,Wn[Mn]=ce;const ot=Mn*3;fe[ot]=0,fe[ot+1]=0,fe[ot+2]=0}const Me=Mn*3;fe[Me]+=D[Un],fe[Me+1]+=D[Un+1],fe[Me+2]+=D[Un+2]}}const an=Rn;if(Bn){if(Dn>0){for(let wn=1;wn<Dn;wn++){const qn=Wn[wn],xe=fe[wn*3],he=fe[wn*3+1],de=fe[wn*3+2];let Ln=wn-1;for(;Ln>=0&&Wn[Ln]>qn;)Wn[Ln+1]=Wn[Ln],fe[(Ln+1)*3]=fe[Ln*3],fe[(Ln+1)*3+1]=fe[Ln*3+1],fe[(Ln+1)*3+2]=fe[Ln*3+2],Ln-=1;Wn[Ln+1]=qn,fe[(Ln+1)*3]=xe,fe[(Ln+1)*3+1]=he,fe[(Ln+1)*3+2]=de}rt(Rn+Dn);for(let wn=0;wn<Dn;wn++){const qn=Rn++;Te[qn]=Wn[wn],hn[qn*3]=fe[wn*3],hn[qn*3+1]=fe[wn*3+1],hn[qn*3+2]=fe[wn*3+2]}}}else{ct+=1,ct===2147483647&&(mt.fill(0),ct=1),Rn=0;for(let wn=un;wn<mn;wn++){const qn=U[wn];if(qn===0)continue;const xe=A[wn],he=xe*3;for(let de=0;de<qn;de++){const Ln=_[xe+de];let $n;mt[Ln]===ct?$n=Ft[Ln]:($n=Rn++,mt[Ln]=ct,Ft[Ln]=$n,rt(Rn),Te[$n]=Ln,hn[$n*3]=0,hn[$n*3+1]=0,hn[$n*3+2]=0),hn[$n*3]+=D[he+de*3],hn[$n*3+1]+=D[he+de*3+1],hn[$n*3+2]+=D[he+de*3+2]}}}if(Rn===0)continue;const gn=en*9,pn=nn[gn],En=nn[gn+1],vn=nn[gn+2],Qn=nn[gn+3],Tn=nn[gn+4],zn=nn[gn+5],Xn=nn[gn+6],ge=nn[gn+7],be=nn[gn+8];for(let wn=0;wn<Rn;wn++){const qn=wn*3,xe=hn[qn],he=hn[qn+1],de=hn[qn+2];Ae[qn]=xe*pn+he*Qn+de*Xn,Ae[qn+1]=xe*En+he*Tn+de*ge,Ae[qn+2]=xe*vn+he*zn+de*be}if(Bn){for(let wn=0;wn<te;wn++){const qn=kt[wn],xe=yt[wn],he=qt[wn];for(let Ln=0;Ln<wn;Ln++){const $n=kt[Ln],ce=yt[Ln],Un=qt[Ln];if(ce===6){const Kn=hn[Un],Mn=hn[Un+1],Me=hn[Un+2],ot=hn[Un+3],xt=hn[Un+4],_t=hn[Un+5],Ot=hn[Un+6],dn=hn[Un+7],kn=hn[Un+8],re=hn[Un+9],Ce=hn[Un+10],ye=hn[Un+11],Je=hn[Un+12],Xe=hn[Un+13],se=hn[Un+14],jn=hn[Un+15],Oe=hn[Un+16],ne=hn[Un+17];let ft=qn*l+$n;for(let At=0;At<xe;At++){const $t=he+At*3,An=Ae[$t],Ve=Ae[$t+1],gt=Ae[$t+2];Cn[ft]-=An*Kn+Ve*Mn+gt*Me,Cn[ft+1]-=An*ot+Ve*xt+gt*_t,Cn[ft+2]-=An*Ot+Ve*dn+gt*kn,Cn[ft+3]-=An*re+Ve*Ce+gt*ye,Cn[ft+4]-=An*Je+Ve*Xe+gt*se,Cn[ft+5]-=An*jn+Ve*Oe+gt*ne,ft+=l}}else{let Kn=qn*l+$n;for(let Mn=0;Mn<xe;Mn++){const Me=he+Mn*3,ot=Ae[Me],xt=Ae[Me+1],_t=Ae[Me+2];for(let Ot=0;Ot<ce;Ot++){const dn=Un+Ot*3;Cn[Kn+Ot]-=ot*hn[dn]+xt*hn[dn+1]+_t*hn[dn+2]}Kn+=l}}}let de=qn*l+qn;for(let Ln=0;Ln<xe;Ln++){const $n=he+Ln*3,ce=Ae[$n],Un=Ae[$n+1],Kn=Ae[$n+2];for(let Mn=0;Mn<=Ln;Mn++){const Me=he+Mn*3;Cn[de+Mn]-=ce*hn[Me]+Un*hn[Me+1]+Kn*hn[Me+2]}de+=l}}for(let wn=0;wn<Dn;wn++){const qn=an+wn,xe=qn*3,he=Te[qn]*l,de=Ae[xe],Ln=Ae[xe+1],$n=Ae[xe+2];for(let ce=0;ce<te;ce++){const Un=kt[ce],Kn=yt[ce],Mn=qt[ce],Me=he+Un;if(Kn===6)Cn[Me]-=de*hn[Mn]+Ln*hn[Mn+1]+$n*hn[Mn+2],Cn[Me+1]-=de*hn[Mn+3]+Ln*hn[Mn+4]+$n*hn[Mn+5],Cn[Me+2]-=de*hn[Mn+6]+Ln*hn[Mn+7]+$n*hn[Mn+8],Cn[Me+3]-=de*hn[Mn+9]+Ln*hn[Mn+10]+$n*hn[Mn+11],Cn[Me+4]-=de*hn[Mn+12]+Ln*hn[Mn+13]+$n*hn[Mn+14],Cn[Me+5]-=de*hn[Mn+15]+Ln*hn[Mn+16]+$n*hn[Mn+17];else for(let ot=0;ot<Kn;ot++){const xt=Mn+ot*3;Cn[Me+ot]-=de*hn[xt]+Ln*hn[xt+1]+$n*hn[xt+2]}}for(let ce=0;ce<=wn;ce++){const Un=an+ce,Kn=Un*3;Cn[he+Te[Un]]-=de*hn[Kn]+Ln*hn[Kn+1]+$n*hn[Kn+2]}}}else for(let wn=0;wn<Rn;wn++){const qn=wn*3,xe=Te[wn],he=xe*l,de=Ae[qn],Ln=Ae[qn+1],$n=Ae[qn+2];for(let ce=wn;ce<Rn;ce++){const Un=ce*3,Kn=Te[ce],Mn=de*hn[Un]+Ln*hn[Un+1]+$n*hn[Un+2];xe>=Kn?Cn[he+Kn]-=Mn:Cn[Kn*l+xe]-=Mn}}}return wi(Cn,ae,Yn,l,je)},Et=(en,un,mn,Rn,Fn,Bn)=>{for(let Dn=0;Dn<Fn;Dn++)en[un+Dn*Fn+Dn]+=Re[Bn+Dn];for(let Dn=0;Dn<Fn;Dn++)for(let ee=0;ee<=Dn;ee++){let On=en[un+Dn*Fn+ee];for(let te=0;te<ee;te++)On-=en[un+Dn*Fn+te]*en[un+ee*Fn+te];if(Dn===ee){if(!(On>1e-18)||!Number.isFinite(On))return!1;const te=Math.sqrt(On);en[un+Dn*Fn+Dn]=te,mn[Rn+Dn]=1/te}else en[un+Dn*Fn+ee]=On*mn[Rn+ee]}return!0},wt=()=>{rn.set(J),on.length>0&&tn.set(on);for(let en=0;en<c;en++){const un=g[en],mn=g[en+1],Rn=en*9,Fn=nn[Rn],Bn=nn[Rn+1],Dn=nn[Rn+2],ee=nn[Rn+4],On=nn[Rn+5],te=nn[Rn+8];Nt+=1,Nt===2147483647&&(It.fill(0),Nt=1);let an=0;for(let gn=un;gn<mn;gn++){if(!v[gn]||U[gn]===0)continue;const En=A[gn],vn=gn*6,Qn=G[vn],Tn=G[vn+1],zn=G[vn+2],Xn=G[vn+3],ge=G[vn+4],be=G[vn+5],wn=d[gn],qn=b[wn];if(qn>0){for(let he=0;he<qn;he++){const de=En+he,Ln=F[de],$n=N[de],ce=Ln*Qn+$n*Xn,Un=Ln*Tn+$n*ge,Kn=Ln*zn+$n*be,Mn=he*3;ht[Mn]=ce,ht[Mn+1]=Un,ht[Mn+2]=Kn,De[Mn]=ce*Fn+Un*Bn+Kn*Dn,De[Mn+1]=ce*Bn+Un*ee+Kn*On,De[Mn+2]=ce*Dn+Un*On+Kn*te}const xe=R[wn];for(let he=0;he<qn;he++){const de=he*3,Ln=De[de],$n=De[de+1],ce=De[de+2],Un=xe+he*qn;for(let Kn=0;Kn<=he;Kn++){const Mn=Kn*3;rn[Un+Kn]-=Ln*ht[Mn]+$n*ht[Mn+1]+ce*ht[Mn+2]}}}if(on.length>0){const xe=h[gn],he=w[xe].length;if(he>0){const de=xe*oe*3;It[xe]!==Nt&&(It[xe]=Nt,it[an++]=xe,Zn.fill(0,de,de+he*3));const Ln=En+qn;for(let $n=0;$n<he;$n++){const ce=Ln+$n,Un=F[ce],Kn=N[ce],Mn=de+$n*3;Zn[Mn]+=Un*Qn+Kn*Xn,Zn[Mn+1]+=Un*Tn+Kn*ge,Zn[Mn+2]+=Un*zn+Kn*be}}}}if(an>0)for(let gn=0;gn<an;gn++){const pn=it[gn],En=w[pn].length,vn=pn*oe*3;for(let Tn=0;Tn<En;Tn++){const zn=Tn*3,Xn=Zn[vn+zn],ge=Zn[vn+zn+1],be=Zn[vn+zn+2];Mt[zn]=Xn*Fn+ge*Bn+be*Dn,Mt[zn+1]=Xn*Bn+ge*ee+be*On,Mt[zn+2]=Xn*Dn+ge*On+be*te}const Qn=W[pn];for(let Tn=0;Tn<En;Tn++){const zn=Tn*3,Xn=Mt[zn],ge=Mt[zn+1],be=Mt[zn+2],wn=Qn+Tn*En;for(let qn=0;qn<=Tn;qn++){const xe=qn*3;tn[wn+qn]-=Xn*Zn[vn+xe]+ge*Zn[vn+xe+1]+be*Zn[vn+xe+2]}}}}for(let en=0;en<n.numImages;en++){const un=b[en];if(un===0)continue;const mn=m[en],Rn=R[en];for(let Fn=0;Fn<un;Fn++){const Bn=rn[Rn+Fn*un+Fn]+Re[mn+Fn];_e[mn+Fn]=Bn>1e-12&&Number.isFinite(Bn)?1/Bn:_e[mn+Fn]}V[en]=Et(rn,Rn,K,en*6,un,mn)?1:0}if(on.length>0)for(let en=0;en<n.numCameras;en++){const un=w[en].length;if(un===0)continue;const mn=Y[en],Rn=W[en];for(let Fn=0;Fn<un;Fn++){const Bn=tn[Rn+Fn*un+Fn]+Re[mn+Fn];_e[mn+Fn]=Bn>1e-12&&Number.isFinite(Bn)?1/Bn:_e[mn+Fn]}X[en]=Et(tn,Rn,sn,en*oe,un,mn)?1:0}},Ke=(en,un,mn,Rn,Fn,Bn,Dn,ee)=>{for(let On=0;On<Fn;On++){let te=Dn[Bn+On];for(let an=0;an<On;an++)te-=en[un+On*Fn+an]*ee[Bn+an];ee[Bn+On]=te*mn[Rn+On]}for(let On=Fn-1;On>=0;On--){const te=ee[Bn+On]*mn[Rn+On];ee[Bn+On]=te;for(let an=0;an<On;an++)ee[Bn+an]-=en[un+On*Fn+an]*te}},Pt=(en,un)=>{for(let mn=0;mn<n.numImages;mn++){const Rn=b[mn];if(Rn===0)continue;const Fn=m[mn];if(!V[mn]){for(let Bn=0;Bn<Rn;Bn++)un[Fn+Bn]=en[Fn+Bn]*_e[Fn+Bn];continue}Ke(rn,R[mn],K,mn*6,Rn,Fn,en,un)}if(on.length>0)for(let mn=0;mn<n.numCameras;mn++){const Rn=w[mn].length;if(Rn===0)continue;const Fn=Y[mn];if(!X[mn]){for(let Bn=0;Bn<Rn;Bn++)un[Fn+Bn]=en[Fn+Bn]*_e[Fn+Bn];continue}Ke(tn,W[mn],sn,mn*oe,Rn,Fn,en,un)}else for(let mn=0;mn<l;mn++)B[mn]<0&&(un[mn]=en[mn]*_e[mn])},Xt=()=>{let en=!0,un=0;for(let Bn=0;Bn<l;Bn++){const Dn=In[Bn]+Re[Bn];_e[Bn]=Dn>1e-12?1/Dn:1,Yn[Bn]=0;const ee=ae[Bn];Qe[Bn]=ee,un+=ee*ee}if(un<=1e-24)return!0;wt(),Pt(Qe,pt),ut.set(pt);const mn=Math.max(1e-20,1e-16*un);let Rn=0;for(let Bn=0;Bn<l;Bn++)Rn+=Qe[Bn]*pt[Bn];if(!Number.isFinite(Rn)||!(Rn>0))return!1;let Fn=0;for(let Bn=1;Bn<=200;Bn++){Ct(ut,Gt);let Dn=0;for(let pn=0;pn<l;pn++)Dn+=ut[pn]*Gt[pn];if(!(Dn>1e-30)||!Number.isFinite(Dn)){en=Bn>1;break}const ee=Rn/Dn;if(!Number.isFinite(ee))return!1;let On=0,te=0;for(let pn=0;pn<l;pn++)Yn[pn]+=ee*ut[pn],Qe[pn]-=ee*Gt[pn],On-=Yn[pn]*(ae[pn]+Qe[pn]),te+=Qe[pn]*Qe[pn];if(!Number.isFinite(te))return!1;if(te<=mn||Bn>=2&&On!==0&&Bn*(On-Fn)/On<.1)break;Fn=On,Pt(Qe,pt);let an=0;for(let pn=0;pn<l;pn++)an+=Qe[pn]*pt[pn];if(!Number.isFinite(an)||!(an>=0))return!1;const gn=an/Math.max(Rn,1e-30);if(!Number.isFinite(gn)||gn<0)return!1;for(let pn=0;pn<l;pn++)ut[pn]=pt[pn]+gn*ut[pn];Rn=an}if(!en)return!1;for(let Bn=0;Bn<l;Bn++)if(!Number.isFinite(Yn[Bn]))return!1;return!0},Yt=t.refineFocalLength||t.refinePrincipalPoint||t.refineExtraParams,Pn=new Uint8Array(n.numCameras);if(Yt)for(let en=0;en<n.numCameras;en++)w[en].length===0||t.constantCamera?.[en]||Fr(T,en,n.cameraModel[en],n.cameraWidth[en],n.cameraHeight[en])&&(Pn[en]=1);let Nn=1e4,ie=2,Pe=0,St=0,Wt=0,Tt=!0,He=!1;for(;St<t.maxIterations;){St+=1;let en=!0;for(let an=0;an<c;an++){const gn=an*9,pn=an*3,En=eo(Q[pn])/Nn,vn=eo(Q[pn+1])/Nn,Qn=eo(Q[pn+2])/Nn;if(!tc(Z[gn]+En,Z[gn+1],Z[gn+2],Z[gn+4]+vn,Z[gn+5],Z[gn+8]+Qn,nn,gn)){en=!1;break}const Tn=Sn[pn],zn=Sn[pn+1],Xn=Sn[pn+2];_n[pn]=nn[gn]*Tn+nn[gn+1]*zn+nn[gn+2]*Xn,_n[pn+1]=nn[gn+3]*Tn+nn[gn+4]*zn+nn[gn+5]*Xn,_n[pn+2]=nn[gn+6]*Tn+nn[gn+7]*zn+nn[gn+8]*Xn}if(!en){if(Pe+=1,Nn/=ie,ie*=2,Pe>=10||Nn<1e-32)break;continue}for(let an=0;an<l;an++)Re[an]=eo(In[an])/Nn,ae[an]=-bn[an];for(let an=0;an<f;an++){const gn=U[an];if(gn===0)continue;const pn=A[an],En=u[an]*3,vn=_n[En],Qn=_n[En+1],Tn=_n[En+2];if(L){const zn=pn*3;for(let Xn=0;Xn<gn;Xn++)ae[_[pn+Xn]]+=D[zn+Xn*3]*vn+D[zn+Xn*3+1]*Qn+D[zn+Xn*3+2]*Tn}else{const zn=an*6,Xn=G[zn]*vn+G[zn+1]*Qn+G[zn+2]*Tn,ge=G[zn+3]*vn+G[zn+4]*Qn+G[zn+5]*Tn;for(let be=0;be<gn;be++){const wn=pn+be;ae[_[wn]]+=F[wn]*Xn+N[wn]*ge}}}if(!(l===0?!0:L?jt():Xt())){if(Pe+=1,Nn/=ie,ie*=2,Pe>=10||Nn<1e-32)break;continue}let mn=!0;for(let an=0;an<l;an++)if(!Number.isFinite(Yn[an])){mn=!1;break}if(!mn){if(Pe+=1,Nn/=ie,ie*=2,Pe>=10||Nn<1e-32)break;continue}Jn.fill(0);for(let an=0;an<f;an++){const gn=U[an];if(gn===0)continue;const pn=A[an],En=u[an]*3;if(L){const vn=pn*3;for(let Qn=0;Qn<gn;Qn++){const Tn=Yn[_[pn+Qn]];Jn[En]+=D[vn+Qn*3]*Tn,Jn[En+1]+=D[vn+Qn*3+1]*Tn,Jn[En+2]+=D[vn+Qn*3+2]*Tn}}else{let vn=0,Qn=0;for(let zn=0;zn<gn;zn++){const Xn=pn+zn,ge=Yn[_[Xn]];vn+=F[Xn]*ge,Qn+=N[Xn]*ge}const Tn=an*6;Jn[En]+=G[Tn]*vn+G[Tn+3]*Qn,Jn[En+1]+=G[Tn+1]*vn+G[Tn+4]*Qn,Jn[En+2]+=G[Tn+2]*vn+G[Tn+5]*Qn}}for(let an=0;an<c;an++){const gn=an*9,pn=an*3,En=-Sn[pn]-Jn[pn],vn=-Sn[pn+1]-Jn[pn+1],Qn=-Sn[pn+2]-Jn[pn+2],Tn=nn[gn]*En+nn[gn+1]*vn+nn[gn+2]*Qn,zn=nn[gn+3]*En+nn[gn+4]*vn+nn[gn+5]*Qn,Xn=nn[gn+6]*En+nn[gn+7]*vn+nn[gn+8]*Qn;if(!Number.isFinite(Tn)||!Number.isFinite(zn)||!Number.isFinite(Xn)){mn=!1;break}pe[pn]=Tn,pe[pn+1]=zn,pe[pn+2]=Xn}if(!mn){if(Pe+=1,Nn/=ie,ie*=2,Pe>=10||Nn<1e-32)break;continue}Pe=0;let Rn=0,Fn=0;for(let an=0;an<f;an++){if(!v[an])continue;const gn=U[an],pn=A[an],En=an*6,vn=u[an]*3,Qn=pe[vn],Tn=pe[vn+1],zn=pe[vn+2];let Xn=G[En]*Qn+G[En+1]*Tn+G[En+2]*zn,ge=G[En+3]*Qn+G[En+4]*Tn+G[En+5]*zn;for(let be=0;be<gn;be++){const wn=pn+be,qn=Yn[_[wn]];Xn+=F[wn]*qn,ge+=N[wn]*qn}Rn+=j[an*2]*Xn+j[an*2+1]*ge,Fn+=Xn*Xn+ge*ge}const Bn=-(Rn+.5*Fn);O.set(S),x.set(E),M.set(T);for(let an=0;an<n.numImages;an++){if(!p[an])continue;const gn=an*6,pn=y[gn],En=y[gn+1],vn=y[gn+2],Qn=pn>=0?Yn[pn]:0,Tn=En>=0?Yn[En]:0,zn=vn>=0?Yn[vn]:0;(Qn!==0||Tn!==0||zn!==0)&&pa(Qn,Tn,zn,S,an*9,O,an*9);const Xn=y[gn+3],ge=y[gn+4],be=y[gn+5];Xn>=0&&(x[an*3]+=Yn[Xn]),ge>=0&&(x[an*3+1]+=Yn[ge]),be>=0&&(x[an*3+2]+=Yn[be])}for(let an=0;an<n.numCameras;an++){const gn=w[an];for(let pn=0;pn<gn.length;pn++){const En=gn[pn],vn=P[an*oe+En];vn>=0&&(M[an*oe+En]+=Yn[vn])}}for(let an=0;an<c*3;an++)I[an]=C[an]+pe[an];let Dn=!1;if(Yt){for(let an=0;an<n.numCameras;an++)if(!(w[an].length===0||t.constantCamera?.[an]||Pn[an])&&Fr(M,an,n.cameraModel[an],n.cameraWidth[an],n.cameraHeight[an])){Dn=!0;break}}if(Dn){if(Nn/=ie,ie*=2,Nn<1e-32)break;continue}const ee=Se(O,x,M,I,!1);if(!Number.isFinite(ee.cost)){if(Nn/=ie,ie*=2,Nn<1e-32)break;continue}const On=Hn.cost-ee.cost,te=Bn>0?On/Bn:-1;if(te>.001){Wt+=1,S.set(O),E.set(x),T.set(M),C.set(I);const an=Math.abs(On)<=t.functionTolerance*Math.max(1e-12,Hn.cost);if(an||St>=t.maxIterations){Hn=ee,Tt=!1,an&&(He=!0);break}Hn=Se(S,E,T,C,!0),Tt=!0;const gn=2*te-1,pn=Math.max(1/3,1-gn*gn*gn);if(Nn=Math.min(Nn/pn,1e16),ie=2,Ee()<=o){He=!0;break}}else if(Nn/=ie,ie*=2,Nn<1e-32)break}if(Wt>0){n.rotation.set(S),n.translation.set(E),Yt&&(n.cameraParams.set(T),n.raysDirty=!0);for(let en=0;en<c;en++){const un=s[en]*3;n.xyz[un]=C[en*3],n.xyz[un+1]=C[en*3+1],n.xyz[un+2]=C[en*3+2]}}const Dt=Tt?Hn.meanErr:ue(S,E,T,C);return{iterations:St,initialCost:Ze,finalCost:Hn.cost,numObservations:f,meanReprojErrorPx:Dt,converged:He}}var Cc=`// ---------------------------------------------------------------------------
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
`;const lo=new WeakMap;function le(n,e,t=!1){return{binding:n,visibility:GPUShaderStage.COMPUTE,buffer:t?{type:e,hasDynamicOffset:!0}:{type:e}}}async function wr(n,e,t,o){const r=n.createBindGroupLayout({label:`global-sfm:${t}:bgl`,entries:o}),s=n.createPipelineLayout({label:`global-sfm:${t}:pl`,bindGroupLayouts:[r]}),c=await n.createComputePipelineAsync({label:`global-sfm:${t}`,layout:s,compute:{module:e,entryPoint:t}});return{layout:r,pipeline:c}}function ga(n){const e=lo.get(n);if(e)return e;const t=(async()=>{n.pushErrorScope("validation"),n.pushErrorScope("out-of-memory");try{const o=n.createShaderModule({label:"global-sfm-wgsl",code:Cc}),[r,s,c,f,i,l,a,u]=await Promise.all([wr(n,o,"rotAvgZeroGrad",[le(0,"uniform",!0),le(4,"storage"),le(5,"storage"),le(6,"storage")]),wr(n,o,"rotAvgPairGrad",[le(0,"uniform",!0),le(1,"storage"),le(2,"read-only-storage"),le(3,"read-only-storage"),le(4,"storage")]),wr(n,o,"rotAvgAdamStep",[le(0,"uniform",!0),le(1,"storage"),le(4,"storage"),le(5,"storage"),le(6,"storage")]),wr(n,o,"epipolarZeroGrad",[le(7,"uniform",!0),le(9,"storage"),le(4,"storage"),le(13,"storage"),le(14,"storage")]),wr(n,o,"epipolarPairGrad",[le(7,"uniform",!0),le(1,"storage"),le(8,"storage"),le(10,"read-only-storage"),le(11,"read-only-storage"),le(9,"storage"),le(4,"storage")]),wr(n,o,"epipolarEdgeGrad",[le(7,"uniform",!0),le(1,"storage"),le(8,"storage"),le(2,"read-only-storage"),le(12,"read-only-storage"),le(9,"storage")]),wr(n,o,"epipolarAdamStep",[le(7,"uniform",!0),le(1,"storage"),le(8,"storage"),le(9,"storage"),le(4,"storage"),le(13,"storage"),le(14,"storage")]),wr(n,o,"triangulateTracks",[le(15,"uniform"),le(1,"storage"),le(8,"storage"),le(16,"read-only-storage"),le(17,"read-only-storage"),le(18,"read-only-storage"),le(19,"read-only-storage"),le(20,"storage")])]),d=await n.popErrorScope(),h=await n.popErrorScope();return d||h?(lo.delete(n),null):{rotAvgZeroGrad:r,rotAvgPairGrad:s,rotAvgAdamStep:c,epipolarZeroGrad:f,epipolarPairGrad:i,epipolarEdgeGrad:l,epipolarAdamStep:a,triangulateTracks:u}}catch{try{await n.popErrorScope()}catch{}try{await n.popErrorScope()}catch{}return lo.delete(n),null}})();return lo.set(n,t),t}function Ge(n,e,t,o,r){const s=Math.max(16,Math.ceil(o/16)*16),c=n.createBuffer({label:`global-sfm:${t}`,size:s,usage:r});return e.push(c),c}function vt(n,e,t){t.byteLength!==0&&n.queue.writeBuffer(e,0,t.buffer,t.byteOffset,t.byteLength)}function kr(n,e,t){return n.createBindGroup({layout:e.layout,entries:t.map(([o,r,s])=>({binding:o,resource:s!==void 0?{buffer:r,offset:0,size:s}:{buffer:r}}))})}async function Mo(n,e){await n.mapAsync(GPUMapMode.READ,0,e);const t=new Float32Array(n.getMappedRange(0,e).slice(0));return n.unmap(),t}function ya(n){const e=n.limits?.maxComputeWorkgroupsPerDimension;return typeof e=="number"&&Number.isFinite(e)&&e>0?e:65535}function ba(n){if(!(typeof n.pushErrorScope=="function"&&typeof n.popErrorScope=="function"))return async()=>!1;n.pushErrorScope("out-of-memory"),n.pushErrorScope("validation");let t=!0;return async()=>{if(!t)return!1;t=!1;const o=await n.popErrorScope().catch(()=>null),r=await n.popErrorScope().catch(()=>null);return!!(o||r)}}function ha(n,e){const t=new Float32Array(e*12);for(let o=0;o<e;o++){const r=o*9,s=o*12;t[s]=n[r],t[s+1]=n[r+1],t[s+2]=n[r+2],t[s+4]=n[r+3],t[s+5]=n[r+4],t[s+6]=n[r+5],t[s+8]=n[r+6],t[s+9]=n[r+7],t[s+10]=n[r+8]}return t}function Pi(n,e){const t=new Float64Array(e*9);for(let o=0;o<e;o++){const r=o*12,s=o*9;t[s]=n[r],t[s+1]=n[r+1],t[s+2]=n[r+2],t[s+3]=n[r+4],t[s+4]=n[r+5],t[s+5]=n[r+6],t[s+6]=n[r+8],t[s+7]=n[r+9],t[s+8]=n[r+10]}return t}function Si(n,e){const t=new Float32Array(e*4);for(let o=0;o<e;o++)t[o*4]=n[o*3],t[o*4+1]=n[o*3+1],t[o*4+2]=n[o*3+2];return t}function Ec(n,e){const t=new Float64Array(e*3);for(let o=0;o<e;o++)t[o*3]=n[o*4],t[o*3+1]=n[o*4+1],t[o*3+2]=n[o*4+2];return t}function Ai(n){const e=n.length,t=new ArrayBuffer(Math.max(16,e*16)),o=new Uint32Array(t),r=new Float32Array(t),s=new Float32Array(Math.max(16,e*12)),c=new Float32Array(Math.max(16,e*4));let f=0,i=0;for(let u=0;u<e;u++){const d=n[u];f+=d.weight;const h=d.parallaxDeg!==void 0?Math.max(.05,Math.min(1,Math.pow(d.parallaxDeg/2,2))):1;i+=d.weight*h}f=e>0?f/e:1,i=e>0?i/e:1;const l=f>1e-12?1/f:1,a=i>1e-12?1/i:1;for(let u=0;u<e;u++){const d=n[u],h=d.weight*l,g=d.parallaxDeg!==void 0?Math.max(.05,Math.min(1,Math.pow(d.parallaxDeg/2,2))):1,p=d.weight*g*a;o[u*4]=d.idxA,o[u*4+1]=d.idxB,r[u*4+2]=h,r[u*4+3]=0;const y=d.R_ab,m=u*12;s[m]=y[0],s[m+1]=y[1],s[m+2]=y[2],s[m+4]=y[3],s[m+5]=y[4],s[m+6]=y[5],s[m+8]=y[6],s[m+9]=y[7],s[m+10]=y[8];const b=d.t_ab,B=u*4;c[B]=b[0],c[B+1]=b[1],c[B+2]=b[2],c[B+3]=p}return{edgeRecs:t,edgeR:s,edgeT:c}}async function _c(n,e,t,o,r=0,s=250){if(e<2||o.length===0||s<=0)return{rotations:new Float64Array(t)};const c=await ga(n);if(!c)return null;const f=Math.ceil(e/128),i=Math.ceil(o.length/128),l=ya(n);if(f>l||i>l)return null;const a=[],u=ba(n);try{const d=ha(t,e),{edgeRecs:h,edgeR:g}=Ai(o),p=d.byteLength,y=Ge(n,a,"rotMats",p,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC),m=Ge(n,a,"rotEdges",h.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),b=Ge(n,a,"rotEdgeR",g.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),B=Ge(n,a,"gradOmega",e*12,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),w=Ge(n,a,"rotAdamM",e*16,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),P=Ge(n,a,"rotAdamV",e*16,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),A=Ge(n,a,"rotStage",p,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),S=48,E=Math.max(256,n.limits.minUniformBufferOffsetAlignment),T=new ArrayBuffer(s*E),C=.9,O=.999;for(let j=0;j<s;j++){const F=j*E,N=new Uint32Array(T,F,4),G=new Float32Array(T,F+16,8),q=j/Math.max(1,s-1),L=(15-12.5*q)*Math.PI/180,D=.002+.038*.5*(1+Math.cos(Math.PI*q));N[0]=e,N[1]=o.length,N[2]=r,N[3]=0,G[0]=D,G[1]=L,G[2]=C,G[3]=O,G[4]=1/(1-Math.pow(C,j+1)),G[5]=1/(1-Math.pow(O,j+1))}const x=Ge(n,a,"rotParamU",T.byteLength,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST);vt(n,y,d),vt(n,m,new Uint8Array(h)),vt(n,b,g),vt(n,x,new Uint8Array(T));const M=kr(n,c.rotAvgZeroGrad,[[0,x,S],[4,B],[5,w],[6,P]]),I=kr(n,c.rotAvgPairGrad,[[0,x,S],[1,y],[2,m],[3,b],[4,B]]),k=kr(n,c.rotAvgAdamStep,[[0,x,S],[1,y],[4,B],[5,w],[6,P]]),U=n.createCommandEncoder({label:"global-sfm:rotAvg"}),v=U.beginComputePass();for(let j=0;j<s;j++){const F=[j*E];j===0&&(v.setPipeline(c.rotAvgZeroGrad.pipeline),v.setBindGroup(0,M,F),v.dispatchWorkgroups(f)),v.setPipeline(c.rotAvgPairGrad.pipeline),v.setBindGroup(0,I,F),v.dispatchWorkgroups(i),v.setPipeline(c.rotAvgAdamStep.pipeline),v.setBindGroup(0,k,F),v.dispatchWorkgroups(f)}if(v.end(),U.copyBufferToBuffer(y,0,A,0,p),n.queue.submit([U.finish()]),await u())return null;const _=await Mo(A,p);return{rotations:Pi(_,e)}}catch{return await u(),null}finally{await u();for(const d of a)d.destroy()}}async function Oc(n,e,t,o,r,s,c,f=0,i=300){const l=c.length>>>2;if(e<2||r.length===0||l===0||i<=0)return{rotations:new Float64Array(t),centers:new Float64Array(o)};const a=await ga(n);if(!a)return null;const u=Math.ceil(e/128),d=Math.ceil(l/128),h=Math.ceil(r.length/128),g=ya(n);if(u>g||d>g||h>g)return null;const p=[],y=ba(n);try{const m=ha(t,e),b=Si(o,e),{edgeRecs:B,edgeT:w}=Ai(r),P=m.byteLength,A=b.byteLength,S=Ge(n,p,"epiRot",P,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC),E=Ge(n,p,"epiCenters",A,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC),T=Ge(n,p,"epiEdges",B.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),C=Ge(n,p,"epiEdgeT",w.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),O=Ge(n,p,"epiCorrMeta",s.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),x=Ge(n,p,"epiCorrRays",c.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),M=Ge(n,p,"epiGradC",e*12,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),I=Ge(n,p,"epiGradO",e*12,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),k=Ge(n,p,"epiAdamM",e*2*16,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),U=Ge(n,p,"epiAdamV",e*2*16,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),v=Ge(n,p,"epiRotStage",P,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),_=Ge(n,p,"epiCenterStage",A,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),j=48,F=Math.max(256,n.limits.minUniformBufferOffsetAlignment),N=new ArrayBuffer(i*F),G=.9,q=.999,L=Math.floor(i*.5);for(let J=0;J<i;J++){const rn=J*F,K=new Uint32Array(N,rn,4),on=new Float32Array(N,rn+16,8),tn=J<L,sn=tn?J/Math.max(1,L-1):(J-L)/Math.max(1,i-L-1),bn=tn?.03*(1-.5*sn):.008*(1-.75*sn),Sn=tn?.004*(1-.5*sn):.0015*(1-.75*sn),In=tn?.015:.004,Q=tn?12:2.5;K[0]=e,K[1]=l,K[2]=r.length,K[3]=f,on[0]=bn,on[1]=Sn,on[2]=In,on[3]=Q,on[4]=G,on[5]=q,on[6]=1/(1-Math.pow(G,J+1)),on[7]=1/(1-Math.pow(q,J+1))}const D=Ge(n,p,"epiParamU",N.byteLength,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST);vt(n,S,m),vt(n,E,b),vt(n,T,new Uint8Array(B)),vt(n,C,w),vt(n,O,s),vt(n,x,c),vt(n,D,new Uint8Array(N));const z=kr(n,a.epipolarZeroGrad,[[7,D,j],[9,M],[4,I],[13,k],[14,U]]),R=kr(n,a.epipolarPairGrad,[[7,D,j],[1,S],[8,E],[10,O],[11,x],[9,M],[4,I]]),V=kr(n,a.epipolarEdgeGrad,[[7,D,j],[1,S],[8,E],[2,T],[12,C],[9,M]]),$=kr(n,a.epipolarAdamStep,[[7,D,j],[1,S],[8,E],[9,M],[4,I],[13,k],[14,U]]),Y=n.createCommandEncoder({label:"global-sfm:epipolar"}),W=Y.beginComputePass();for(let J=0;J<i;J++){const rn=[J*F];J===0&&(W.setPipeline(a.epipolarZeroGrad.pipeline),W.setBindGroup(0,z,rn),W.dispatchWorkgroups(u)),W.setPipeline(a.epipolarPairGrad.pipeline),W.setBindGroup(0,R,rn),W.dispatchWorkgroups(d),W.setPipeline(a.epipolarEdgeGrad.pipeline),W.setBindGroup(0,V,rn),W.dispatchWorkgroups(h),W.setPipeline(a.epipolarAdamStep.pipeline),W.setBindGroup(0,$,rn),W.dispatchWorkgroups(1)}if(W.end(),Y.copyBufferToBuffer(S,0,v,0,P),Y.copyBufferToBuffer(E,0,_,0,A),n.queue.submit([Y.finish()]),await y())return null;const[X,H]=await Promise.all([Mo(v,P),Mo(_,A)]);return{rotations:Pi(X,e),centers:Ec(H,e)}}catch{return await y(),null}finally{await y();for(const m of p)m.destroy()}}async function ki(n,e,t,o,r,s,c,f){if(s.numTracks===0||e<2)return new Float32Array(0);const i=await ga(n);if(!i)return null;const l=Math.ceil(s.numTracks/64);if(l>ya(n))return null;const a=[],u=ba(n);try{const d=ha(t,e),h=Si(o,e),g=s.obsNormXY,p=s.numTracks*16,y=new ArrayBuffer(32),m=new Uint32Array(y,0,4),b=new Float32Array(y,16,4);m[0]=s.numTracks,m[1]=e,b[0]=c,b[1]=Math.cos(f*Math.PI/180);const B=Ge(n,a,"triParams",32,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST),w=Ge(n,a,"triRot",d.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),P=Ge(n,a,"triCenters",h.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),A=Ge(n,a,"triIntr",r.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),S=Ge(n,a,"triPtr",s.trackPtr.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),E=Ge(n,a,"triObsMeta",s.obsImg.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),T=Ge(n,a,"triObsData",g.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),C=Ge(n,a,"triOut",p,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),O=Ge(n,a,"triStage",p,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST);vt(n,B,new Uint8Array(y)),vt(n,w,d),vt(n,P,h),vt(n,A,r),vt(n,S,s.trackPtr),vt(n,E,s.obsImg),vt(n,T,g);const x=kr(n,i.triangulateTracks,[[15,B],[1,w],[8,P],[16,A],[17,S],[18,E],[19,T],[20,C]]),M=n.createCommandEncoder({label:"global-sfm:triangulate"}),I=M.beginComputePass();return I.setPipeline(i.triangulateTracks.pipeline),I.setBindGroup(0,x),I.dispatchWorkgroups(l),I.end(),M.copyBufferToBuffer(C,0,O,0,p),n.queue.submit([M.finish()]),await u()?null:await Mo(O,p)}catch{return await u(),null}finally{await u();for(const d of a)d.destroy()}}function fo(n){return n[0][0]*(n[1][1]*n[2][2]-n[1][2]*n[2][1])-n[0][1]*(n[1][0]*n[2][2]-n[1][2]*n[2][0])+n[0][2]*(n[1][0]*n[2][1]-n[1][1]*n[2][0])}function Rc(n,e,t=1e-12){const o=fo(n);if(!(Math.abs(o)>t))return null;const r=s=>n.map((c,f)=>c.map((i,l)=>l===s?e[f]:i));return[fo(r(0))/o,fo(r(1))/o,fo(r(2))/o]}const Co=[[3,0,0],[2,1,0],[2,0,1],[1,2,0],[1,1,1],[1,0,2],[0,3,0],[0,2,1],[0,1,2],[0,0,3],[2,0,0],[1,1,0],[1,0,1],[0,2,0],[0,1,1],[0,0,2],[1,0,0],[0,1,0],[0,0,1],[0,0,0]],wa=(n,e,t)=>n*16+e*4+t,Ii=new Map(Co.map((n,e)=>[wa(...n),e])),Fc=Co.slice(10),Tc=new Int8Array(400).fill(-1);for(let n=0;n<20;n++){const[e,t,o]=Co[n];for(let r=0;r<20;r++){const[s,c,f]=Co[r],i=Ii.get(wa(e+s,t+c,o+f));i!==void 0&&(Tc[n*20+r]=i)}}const rr=[[0,0,0],[0,0,0],[0,0,0]],mo=[0,0,0];function Uc(n,e,t,o){for(let r=0;r<6;r++){const s=e*e,c=t*t,f=o*o,i=e*t,l=e*o,a=t*o,u=s*e,d=s*t,h=s*o,g=e*c,p=i*o,y=e*f,m=c*t,b=c*o,B=t*f,w=f*o;let P=0,A=0,S=0,E=0,T=0,C=0,O=0,x=0,M=0,I=0;for(let U=0;U<10;U++){const v=n[U],_=v[0],j=v[1],F=v[2],N=v[3],G=v[4],q=v[5],L=v[6],D=v[7],z=v[8],R=v[9],V=v[10],$=v[11],Y=v[12],W=v[13],X=v[14],H=v[15],J=v[16],rn=v[17],K=v[18],on=v[19],tn=_*u+j*d+F*h+N*g+G*p+q*y+L*m+D*b+z*B+R*w+V*s+$*i+Y*l+W*c+X*a+H*f+J*e+rn*t+K*o+on,sn=3*_*s+2*j*i+2*F*l+N*c+G*a+q*f+2*V*e+$*t+Y*o+J,bn=j*s+2*N*i+G*l+3*L*c+2*D*a+z*f+$*e+2*W*t+X*o+rn,Sn=F*s+G*i+2*q*l+D*c+2*z*a+3*R*f+Y*e+X*t+2*H*o+K;I+=tn*tn,O+=sn*tn,x+=bn*tn,M+=Sn*tn,P+=sn*sn,A+=sn*bn,S+=sn*Sn,E+=bn*bn,T+=bn*Sn,C+=Sn*Sn}if(I<1e-30)break;rr[0][0]=P,rr[0][1]=A,rr[0][2]=S,rr[1][0]=A,rr[1][1]=E,rr[1][2]=T,rr[2][0]=S,rr[2][1]=T,rr[2][2]=C,mo[0]=O,mo[1]=x,mo[2]=M;const k=Rc(rr,mo,1e-300);if(!k)break;e-=k[0],t-=k[1],o-=k[2]}return[e,t,o]}function Mi(n){const e=n.length,t=n.map(c=>Float64Array.from(c)),o=Array.from({length:e},(c,f)=>{const i=new Float64Array(e);return i[f]=1,i});for(let c=0;c<60;c++){let f=0;for(let i=0;i<e;i++)for(let l=i+1;l<e;l++)f+=t[i][l]*t[i][l];if(f<1e-30)break;for(let i=0;i<e;i++)for(let l=i+1;l<e;l++){if(Math.abs(t[i][l])<1e-300)continue;const a=(t[l][l]-t[i][i])/(2*t[i][l]),u=Math.sign(a||1)/(Math.abs(a)+Math.sqrt(a*a+1)),d=1/Math.sqrt(u*u+1),h=u*d;for(let g=0;g<e;g++){const p=t[g][i],y=t[g][l];t[g][i]=d*p-h*y,t[g][l]=h*p+d*y}for(let g=0;g<e;g++){const p=t[i][g],y=t[l][g];t[i][g]=d*p-h*y,t[l][g]=h*p+d*y}for(let g=0;g<e;g++){const p=o[g][i],y=o[g][l];o[g][i]=d*p-h*y,o[g][l]=h*p+d*y}}}const r=t.map((c,f)=>c[f]),s=r.map((c,f)=>f).sort((c,f)=>r[c]-r[f]);return{values:s.map(c=>r[c]),vectors:s.map(c=>o.map(f=>f[c]))}}function Gc(n){const e=n.length,t=n.map(l=>Float64Array.from(l));for(let l=1;l<e-1;l++){let a=0,u=l;for(let d=l;d<e;d++)Math.abs(t[d][l-1])>Math.abs(a)&&(a=t[d][l-1],u=d);if(u!==l){for(let d=l-1;d<e;d++){const h=t[u][d];t[u][d]=t[l][d],t[l][d]=h}for(let d=0;d<e;d++){const h=t[d][u];t[d][u]=t[d][l],t[d][l]=h}}if(a!==0)for(u=l+1;u<e;u++){let d=t[u][l-1];if(d!==0){d/=a,t[u][l-1]=d;for(let h=l;h<e;h++)t[u][h]-=d*t[l][h];for(let h=0;h<e;h++)t[h][l]+=d*t[h][u]}}}for(let l=2;l<e;l++)for(let a=0;a<l-1;a++)t[l][a]=0;const o=new Float64Array(e),r=new Float64Array(e);let s=0;for(let l=0;l<e;l++)for(let a=Math.max(l-1,0);a<e;a++)s+=Math.abs(t[l][a]);let c=e-1,f=0;for(;c>=0;){let l=0,a;do{for(a=c;a>=1;a--){const d=Math.abs(t[a-1][a-1])+Math.abs(t[a][a]);if(Math.abs(t[a][a-1])<=1e-15*(d||s)){t[a][a-1]=0;break}}const u=t[c][c];if(a===c)o[c]=u+f,r[c--]=0;else{const d=t[c-1][c-1],h=t[c][c-1]*t[c-1][c];if(a===c-1){const g=.5*(d-u),p=g*g+h,y=Math.sqrt(Math.abs(p)),m=u+f;if(p>=0){const b=g+(g>=0?Math.abs(y):-Math.abs(y));o[c-1]=o[c]=m+b,b&&(o[c]=m-h/b),r[c-1]=r[c]=0}else o[c-1]=o[c]=m+g,r[c-1]=-(r[c]=y);c-=2}else{if(l===60)throw new Error("five-point: QR did not converge");let g=u,p=d,y=h;if(l===10||l===20){f+=u;for(let S=0;S<=c;S++)t[S][S]-=u;const A=Math.abs(t[c][c-1])+Math.abs(t[c-1][c-2]);g=p=.75*A,y=-.4375*A*A}++l;let m,b,B,w,P;for(m=c-2;m>=a;m--){P=t[m][m],w=g-P;const A=p-P;b=(w*A-y)/t[m+1][m]+t[m][m+1],B=t[m+1][m+1]-P-w-A,w=t[m+2][m+1];const S=Math.abs(b)+Math.abs(B)+Math.abs(w);if(b/=S,B/=S,w/=S,m===a)break;const E=Math.abs(t[m][m-1])*(Math.abs(B)+Math.abs(w)),T=Math.abs(b)*(Math.abs(t[m-1][m-1])+Math.abs(P)+Math.abs(t[m+1][m+1]));if(E<=1e-15*T)break}for(let A=m+2;A<=c;A++)t[A][A-2]=0,A!==m+2&&(t[A][A-3]=0);for(let A=m;A<=c-1;A++)if(A!==m){b=t[A][A-1],B=t[A+1][A-1],w=0,A!==c-1&&(w=t[A+2][A-1]);const S=Math.abs(b)+Math.abs(B)+Math.abs(w);if(S!==0)b/=S,B/=S,w/=S;else continue;const E=(b>=0?1:-1)*Math.sqrt(b*b+B*B+w*w);if(E===0)continue;t[A][A-1]=-E*S,b+=E;const T=b/E,C=B/E,O=w/E;B/=b,w/=b;for(let M=A;M<=c;M++)b=t[A][M]+B*t[A+1][M],A!==c-1&&(b+=w*t[A+2][M],t[A+2][M]-=b*O),t[A+1][M]-=b*C,t[A][M]-=b*T;const x=c<A+3?c:A+3;for(let M=a;M<=x;M++)b=T*t[M][A]+C*t[M][A+1],A!==c-1&&(b+=O*t[M][A+2],t[M][A+2]-=b*w),t[M][A+1]-=b*B,t[M][A]-=b}else{const S=(b>=0?1:-1)*Math.sqrt(b*b+B*B+w*w);if(S===0)continue;a!==m&&(t[A][A-1]=-t[A][A-1]),b+=S;const E=b/S,T=B/S,C=w/S;B/=b,w/=b;for(let x=A;x<=c;x++)b=t[A][x]+B*t[A+1][x],A!==c-1&&(b+=w*t[A+2][x],t[A+2][x]-=b*C),t[A+1][x]-=b*T,t[A][x]-=b*E;const O=c<A+3?c:A+3;for(let x=a;x<=O;x++)b=E*t[x][A]+T*t[x][A+1],A!==c-1&&(b+=C*t[x][A+2],t[x][A+2]-=b*w),t[x][A+1]-=b*B,t[x][A]-=b}}}}while(a<c-1)}const i=[];for(let l=0;l<e;l++)Math.abs(r[l])<=1e-9*(1+Math.abs(o[l]))&&i.push(o[l]);return i}const Nc=Array.from({length:10},()=>new Float64Array(10)),jc=new Int32Array(10),Dc=new Float64Array(10),Lc=new Float64Array(10);function zc(n,e){const t=n.length,o=t===10,r=o?Nc:Array.from({length:t},()=>new Float64Array(t));for(let a=0;a<t;a++){const u=n[a],d=r[a];for(let h=0;h<t;h++)d[h]=u[h]-(a===h?e:0)}const s=o?jc:new Int32Array(t);for(let a=0;a<t;a++)s[a]=a;const c=t-1;let f=!0;for(let a=0;a<c;a++){let u=a,d=a,h=0;for(let y=a;y<t;y++){const m=r[y];for(let b=a;b<t;b++){const B=Math.abs(m[b]);B>h&&(h=B,u=y,d=b)}}if(!(h>1e-14)||!Number.isFinite(h)){f=!1;break}if(u!==a){const y=r[a];r[a]=r[u],r[u]=y}if(d!==a){for(let m=0;m<t;m++){const b=r[m][a];r[m][a]=r[m][d],r[m][d]=b}const y=s[a];s[a]=s[d],s[d]=y}const g=r[a],p=g[a];for(let y=a+1;y<t;y++){const m=r[y],b=m[a]/p;if(b!==0){m[a]=0;for(let B=a+1;B<t;B++)m[B]-=b*g[B]}}}if(f){const a=o?Dc:new Float64Array(t);a[c]=1;for(let h=c-1;h>=0;h--){const g=r[h];let p=0;for(let y=h+1;y<t;y++)p+=g[y]*a[y];a[h]=-p/g[h]}const u=o?Lc:new Float64Array(t);let d=0;for(let h=0;h<t;h++){const g=a[h];if(!Number.isFinite(g)){f=!1;break}u[s[h]]=g,d+=g*g}if(f&&d>0&&Number.isFinite(d)){const h=1/Math.sqrt(d);for(let g=0;g<t;g++)u[g]*=h;return u}}const i=n.map((a,u)=>a.map((d,h)=>d-(u===h?e:0))),l=Array.from({length:t},(a,u)=>{const d=new Float64Array(t);for(let h=0;h<t;h++){let g=0;for(let p=0;p<t;p++)g+=i[p][u]*i[p][h];d[h]=g}return d});return Mi(l).vectors[0]}const Vc=new Float64Array(45),qc=new Int32Array(9),Ho=[new Float64Array(9),new Float64Array(9),new Float64Array(9),new Float64Array(9)],Yc=Array.from({length:9},()=>new Float64Array(4)),Wc=Array.from({length:9},()=>new Float64Array(10)),Kc=new Float64Array(10),Hc=new Float64Array(10),Xc=Array.from({length:10},()=>new Float64Array(20)),$c=Array.from({length:10},()=>new Float64Array(20)),Zc=Array.from({length:10},()=>new Float64Array(10));function lr(n,e,t,o){const r=n[0]*t,s=n[1]*t,c=n[2]*t,f=n[3]*t,i=e[0],l=e[1],a=e[2],u=e[3];o[0]+=r*i,o[1]+=r*l+s*i,o[2]+=r*a+c*i,o[3]+=s*l,o[4]+=s*a+c*l,o[5]+=c*a,o[6]+=r*u+f*i,o[7]+=s*u+f*l,o[8]+=c*u+f*a,o[9]+=f*u}function Er(n,e,t,o){const r=n[0],s=n[1],c=n[2],f=n[3],i=n[4],l=n[5],a=n[6],u=n[7],d=n[8],h=n[9],g=e[0]*t,p=e[1]*t,y=e[2]*t,m=e[3]*t;o[0]+=r*g,o[1]+=r*p+s*g,o[2]+=r*y+c*g,o[3]+=s*p+f*g,o[4]+=s*y+c*p+i*g,o[5]+=c*y+l*g,o[6]+=f*p,o[7]+=f*y+i*p,o[8]+=i*y+l*p,o[9]+=l*y,o[10]+=r*m+a*g,o[11]+=s*m+a*p+u*g,o[12]+=c*m+a*y+d*g,o[13]+=f*m+u*p,o[14]+=i*m+u*y+d*p,o[15]+=l*m+d*y,o[16]+=a*m+h*g,o[17]+=u*m+h*p,o[18]+=d*m+h*y,o[19]+=h*m}function Jc(n,e){const t=Vc;for(let r=0;r<5;r++){const s=n[r][0],c=n[r][1],f=e[r][0],i=e[r][1],l=r*9;t[l]=f*s,t[l+1]=f*c,t[l+2]=f,t[l+3]=i*s,t[l+4]=i*c,t[l+5]=i,t[l+6]=s,t[l+7]=c,t[l+8]=1}const o=qc;for(let r=0;r<9;r++)o[r]=r;for(let r=0;r<5;r++){let s=r,c=r,f=0;for(let a=r;a<5;a++){const u=a*9;for(let d=r;d<9;d++){const h=Math.abs(t[u+d]);h>f&&(f=h,s=a,c=d)}}if(!(f>1e-12)||!Number.isFinite(f))return null;if(s!==r){const a=r*9,u=s*9;for(let d=r;d<9;d++){const h=t[a+d];t[a+d]=t[u+d],t[u+d]=h}}if(c!==r){for(let u=0;u<5;u++){const d=u*9,h=t[d+r];t[d+r]=t[d+c],t[d+c]=h}const a=o[r];o[r]=o[c],o[c]=a}const i=r*9,l=1/t[i+r];t[i+r]=1;for(let a=r+1;a<9;a++)t[i+a]*=l;for(let a=0;a<5;a++){if(a===r)continue;const u=a*9,d=t[u+r];if(d!==0){t[u+r]=0;for(let h=r+1;h<9;h++)t[u+h]-=d*t[i+h]}}}for(let r=0;r<4;r++){const s=Ho[r];s.fill(0),s[o[5+r]]=1;for(let i=0;i<5;i++)s[o[i]]=-t[i*9+5+r];for(let i=0;i<r;i++){const l=Ho[i];let a=0;for(let u=0;u<9;u++)a+=l[u]*s[u];for(let u=0;u<9;u++)s[u]-=a*l[u]}let c=0;for(let i=0;i<9;i++)c+=s[i]*s[i];if(!(c>1e-24)||!Number.isFinite(c))return null;const f=1/Math.sqrt(c);for(let i=0;i<9;i++)s[i]*=f}return Ho}function Qc(n,e){let t=Jc(n,e);if(!t){const b=[];for(let w=0;w<5;w++){const[P,A]=n[w],[S,E]=e[w];b.push([S*P,S*A,S,E*P,E*A,E,P,A,1])}const B=Array.from({length:9},(w,P)=>Array.from({length:9},(A,S)=>{let E=0;for(let T=0;T<5;T++)E+=b[T][P]*b[T][S];return E}));t=Mi(B).vectors.slice(0,4)}const o=t[0],r=t[1],s=t[2],c=t[3],f=Yc;for(let b=0;b<9;b++){const B=f[b];B[0]=o[b],B[1]=r[b],B[2]=s[b],B[3]=c[b]}const i=Xc,l=i[0];l.fill(0);const a=Hc;a.fill(0),lr(f[4],f[8],1,a),lr(f[5],f[7],-1,a),Er(a,f[0],1,l),a.fill(0),lr(f[3],f[8],1,a),lr(f[5],f[6],-1,a),Er(a,f[1],-1,l),a.fill(0),lr(f[3],f[7],1,a),lr(f[4],f[6],-1,a),Er(a,f[2],1,l);const u=Wc;for(let b=0;b<3;b++)for(let B=b;B<3;B++){const w=u[b*3+B];w.fill(0),lr(f[b*3],f[B*3],1,w),lr(f[b*3+1],f[B*3+1],1,w),lr(f[b*3+2],f[B*3+2],1,w),B!==b&&u[B*3+b].set(w)}const d=Kc;for(let b=0;b<10;b++)d[b]=u[0][b]+u[4][b]+u[8][b];let h=1;for(let b=0;b<3;b++){const B=b*3;for(let w=0;w<3;w++){const P=i[h++];P.fill(0),Er(u[B],f[w],2,P),Er(u[B+1],f[3+w],2,P),Er(u[B+2],f[6+w],2,P),Er(d,f[B+w],-1,P)}}const g=$c;for(let b=0;b<10;b++)g[b].set(i[b]);for(let b=0;b<10;b++){let B=b,w=Math.abs(g[b][b]);for(let S=b+1;S<10;S++){const E=Math.abs(g[S][b]);E>w&&(w=E,B=S)}if(w<1e-14)return[];if(B!==b){const S=g[b];g[b]=g[B],g[B]=S}const P=g[b],A=1/P[b];for(let S=b;S<20;S++)P[S]*=A;for(let S=0;S<10;S++){if(S===b)continue;const E=g[S],T=E[b];if(T!==0)for(let C=b;C<20;C++)E[C]-=T*P[C]}}const p=Zc;for(let b=0;b<10;b++){const B=p[b];B.fill(0);const[w,P,A]=Fc[b],S=Ii.get(wa(w+1,P,A));if(S>=10)B[S-10]=1;else{const E=g[S];for(let T=0;T<10;T++)B[T]=-E[10+T]}}const y=[];let m;try{m=Gc(p)}catch{return[]}for(let b=0;b<m.length;b++){const B=zc(p,m[b]);if(Math.abs(B[9])<1e-12)continue;const w=1/B[9],[P,A,S]=Uc(i,B[6]*w,B[7]*w,B[8]*w),E=new Array(9);let T=0;for(let x=0;x<9;x++){const M=P*o[x]+A*r[x]+S*s[x]+c[x];E[x]=M,T+=M*M}const C=Math.sqrt(T);if(!(C>0)||!Number.isFinite(C))continue;const O=1/C;for(let x=0;x<9;x++)E[x]*=O;y.push(E)}return y}function Ha(n,e,t,o,r){const s=n[0],c=n[1],f=n[2],i=n[3],l=n[4],a=n[5],u=n[6],d=n[7],h=n[8],g=s*e+c*t+f,p=i*e+l*t+a,y=u*e+d*t+h,m=s*o+i*r+u,b=c*o+l*r+d,B=o*g+r*p+y,w=g*g+p*p+m*m+b*b;return w>0?B*B/w:1/0}function nu(n,e,{thresh:t=.001,maxIters:o=400,minIters:r=64,confidence:s=.999,altFrac:c=.9,maxAlternatives:f=4}={}){const i=Math.min(n.length,e.length);if(i<5)return null;const l=t*t,a=new Float64Array(i),u=new Float64Array(i),d=new Float64Array(i),h=new Float64Array(i);for(let O=0;O<i;O++)a[O]=n[O][0],u[O]=n[O][1],d[O]=e[O][0],h[O]=e[O][1];let g=(625341585^i)>>>0;const p=()=>(g=g*1664525+1013904223>>>0,g/2**32);let y=0,m=o;const b=[],B=(O,x)=>Math.abs(O.reduce((M,I,k)=>M+I*x[k],0))>.999,w=(O,x)=>{const M=b.findIndex(I=>B(I.E,O));M>=0?x>b[M].count&&(b[M]={E:O,count:x}):b.push({E:O,count:x}),b.sort((I,k)=>k.count-I.count),b.length>f*2&&(b.length=f*2)},P=new Int32Array(5),A=new Array(5),S=new Array(5);for(let O=0;O<m;O++){let x=0;for(;x<5;){const M=Math.floor(p()*i);let I=!1;for(let k=0;k<x;k++)if(P[k]===M){I=!0;break}I||(P[x]=M,A[x]=n[M],S[x]=e[M],x++)}for(const M of Qc(A,S)){let I=0;for(let k=0;k<i;k++)Ha(M,a[k],u[k],d[k],h[k])<=l&&I++;if(I>=c*y&&w(M,I),I>y){y=I;const k=I/i,U=Math.log(1-s)/Math.log(Math.max(1e-12,1-k**5));m=Math.min(o,Math.max(O+1,r,Math.ceil(U)))}}}if(!b.length)return null;const E=b[0].E,T=new Uint8Array(i);for(let O=0;O<i;O++)T[O]=Ha(E,a[O],u[O],d[O],h[O])<=l?1:0;const C=b.filter(O=>O.count>=c*y).slice(0,f);return{E,inliers:T,count:y,alternatives:C}}function Ht(n,e,t){const o=t??new Float64Array(9),r=n[0],s=n[1],c=n[2],f=n[3],i=n[4],l=n[5],a=n[6],u=n[7],d=n[8],h=e[0],g=e[1],p=e[2],y=e[3],m=e[4],b=e[5],B=e[6],w=e[7],P=e[8];return o[0]=r*h+s*y+c*B,o[1]=r*g+s*m+c*w,o[2]=r*p+s*b+c*P,o[3]=f*h+i*y+l*B,o[4]=f*g+i*m+l*w,o[5]=f*p+i*b+l*P,o[6]=a*h+u*y+d*B,o[7]=a*g+u*m+d*w,o[8]=a*p+u*b+d*P,o}function eu(n,e,t){const o=n[0],r=n[1],s=n[2],c=n[3],f=n[4],i=n[5],l=n[6],a=n[7],u=n[8],d=e[0],h=e[1],g=e[2],p=e[3],y=e[4],m=e[5],b=e[6],B=e[7],w=e[8];t[0]=o*d+c*p+l*b,t[1]=o*h+c*y+l*B,t[2]=o*g+c*m+l*w,t[3]=r*d+f*p+a*b,t[4]=r*h+f*y+a*B,t[5]=r*g+f*m+a*w,t[6]=s*d+i*p+u*b,t[7]=s*h+i*y+u*B,t[8]=s*g+i*m+u*w}function Xa(n,e,t){const o=n[0],r=n[1],s=n[2],c=n[3],f=n[4],i=n[5],l=n[6],a=n[7],u=n[8],d=e[0],h=e[1],g=e[2],p=e[3],y=e[4],m=e[5],b=e[6],B=e[7],w=e[8];t[0]=o*d+r*h+s*g,t[1]=o*p+r*y+s*m,t[2]=o*b+r*B+s*w,t[3]=c*d+f*h+i*g,t[4]=c*p+f*y+i*m,t[5]=c*b+f*B+i*w,t[6]=l*d+a*h+u*g,t[7]=l*p+a*y+u*m,t[8]=l*b+a*B+u*w}function aa(n){return n[0]*(n[4]*n[8]-n[5]*n[7])-n[1]*(n[3]*n[8]-n[5]*n[6])+n[2]*(n[3]*n[7]-n[4]*n[6])}function Wr(n,e){const t=n[0]*e[0]+n[1]*e[1]+n[2]*e[2]+n[3]*e[3]+n[4]*e[4]+n[5]*e[5]+n[6]*e[6]+n[7]*e[7]+n[8]*e[8],o=Math.max(-1,Math.min(1,(t-1)*.5));return Math.acos(o)}function ia(n,e,t,o,r,s,c,f){const i=f??new Float64Array(9),l=n[0],a=n[1],u=n[2],d=n[3],h=n[4],g=n[5],p=n[6],y=n[7],m=n[8],b=l*e,B=a*e,w=l*t+a*o+u,P=d*e,A=h*e,S=d*t+h*o+g,E=p*e,T=y*e,C=p*t+y*o+m;return i[0]=r*b,i[1]=r*B,i[2]=r*w,i[3]=r*P,i[4]=r*A,i[5]=r*S,i[6]=s*b+c*P+E,i[7]=s*B+c*A+T,i[8]=s*w+c*S+C,i}function xa(n){let e=0;for(let C=0;C<9;C++){const O=Math.abs(n[C]);O>e&&(e=O)}if(!(e>1e-30)||!Number.isFinite(e))return null;const t=1/e,o=new Float64Array(9);for(let C=0;C<9;C++)o[C]=n[C]*t;const r=new Float64Array(9);eu(o,o,r);const s=new Float64Array([1,0,0,0,1,0,0,0,1]);for(let C=0;C<30&&!(Math.abs(r[1])+Math.abs(r[2])+Math.abs(r[5])<=1e-15*(Math.abs(r[0])+Math.abs(r[4])+Math.abs(r[8])+1e-30));C++)for(let x=0;x<3;x++){const M=x===0||x===1?0:1,I=x===0?1:2,k=r[M*3+I];if(Math.abs(k)<=1e-18)continue;const U=r[M*3+M],v=r[I*3+I],_=(v-U)/(2*k),j=_>=0?1/(_+Math.sqrt(1+_*_)):-1/(-_+Math.sqrt(1+_*_)),F=1/Math.sqrt(1+j*j),N=j*F;r[M*3+M]=U-j*k,r[I*3+I]=v+j*k,r[M*3+I]=0,r[I*3+M]=0;const G=3-M-I,q=r[G*3+M],L=r[G*3+I];r[G*3+M]=r[M*3+G]=F*q-N*L,r[G*3+I]=r[I*3+G]=N*q+F*L;for(let D=0;D<3;D++){const z=s[D*3+M],R=s[D*3+I];s[D*3+M]=F*z-N*R,s[D*3+I]=N*z+F*R}}const c=[0,1,2],f=[Math.max(0,r[0]),Math.max(0,r[4]),Math.max(0,r[8])];c.sort((C,O)=>f[O]-f[C]);const i=new Float64Array([Math.sqrt(f[c[0]])*e,Math.sqrt(f[c[1]])*e,Math.sqrt(f[c[2]])*e]),l=new Float64Array(9);for(let C=0;C<3;C++){const O=c[C];l[C]=s[O],l[3+C]=s[3+O],l[6+C]=s[6+O]}aa(l)<0&&(l[2]=-l[2],l[5]=-l[5],l[8]=-l[8]);const a=new Float64Array(9),u=o[0]*l[0]+o[1]*l[3]+o[2]*l[6],d=o[3]*l[0]+o[4]*l[3]+o[5]*l[6],h=o[6]*l[0]+o[7]*l[3]+o[8]*l[6],g=Math.hypot(u,d,h);if(!(g>1e-12))return null;const p=u/g,y=d/g,m=h/g;let b=o[0]*l[1]+o[1]*l[4]+o[2]*l[7],B=o[3]*l[1]+o[4]*l[4]+o[5]*l[7],w=o[6]*l[1]+o[7]*l[4]+o[8]*l[7];const P=b*p+B*y+w*m;b-=P*p,B-=P*y,w-=P*m;const A=Math.hypot(b,B,w);if(!(A>1e-12))return null;b/=A,B/=A,w/=A;const S=y*w-m*B,E=m*b-p*w,T=p*B-y*b;return a[0]=p,a[1]=b,a[2]=S,a[3]=y,a[4]=B,a[5]=E,a[6]=m,a[7]=w,a[8]=T,{U:a,S:i,V:l}}const tu=new Float64Array(3),ru=new Float64Array(9);function ou(n,e){let t=0;for(let R=0;R<9;R++){const V=Math.abs(n[R]);V>t&&(t=V)}if(!(t>1e-30)||!Number.isFinite(t))return!1;const o=1/t,r=n[0]*o,s=n[1]*o,c=n[2]*o,f=n[3]*o,i=n[4]*o,l=n[5]*o,a=n[6]*o,u=n[7]*o,d=n[8]*o,h=r*r+f*f+a*a,g=s*s+i*i+u*u,p=c*c+l*l+d*d,y=r*s+f*i+a*u,m=r*c+f*l+a*d,b=s*c+i*l+u*d,B=y*y+m*m+b*b;if(B<=1e-30){let R=Math.max(0,h),V=Math.max(0,g),$=Math.max(0,p);if(R<V){const Y=R;R=V,V=Y}if(V<$){const Y=V;V=$,$=Y}if(R<V){const Y=R;R=V,V=Y}return e[0]=Math.sqrt(R)*t,e[1]=Math.sqrt(V)*t,e[2]=Math.sqrt($)*t,!0}const w=(h+g+p)/3,P=h-w,A=g-w,S=p-w,E=P*P+A*A+S*S+2*B,T=Math.sqrt(E/6);if(!(T>1e-30)||!Number.isFinite(T)){const R=Math.sqrt(Math.max(0,w))*t;return e[0]=R,e[1]=R,e[2]=R,!0}const C=1/T,O=P*C,x=A*C,M=S*C,I=y*C,k=m*C,U=b*C,v=.5*(O*(x*M-U*U)-I*(I*M-U*k)+k*(I*U-x*k)),_=v<=-1?-1:v>=1?1:v,j=Math.acos(_)/3,F=2*Math.PI/3,N=w+2*T*Math.cos(j),G=w+2*T*Math.cos(j+F),q=3*w-N-G;if(!Number.isFinite(N)||!Number.isFinite(q)||!Number.isFinite(G)){const R=xa(n);return R?(e[0]=R.S[0],e[1]=R.S[1],e[2]=R.S[2],!0):!1}let L=Math.max(0,N),D=Math.max(0,q),z=Math.max(0,G);if(L<D){const R=L;L=D,D=R}if(D<z){const R=D;D=z,z=R}if(L<D){const R=L;L=D,D=R}return e[0]=Math.sqrt(L)*t,e[1]=Math.sqrt(D)*t,e[2]=Math.sqrt(z)*t,!0}function ro(n,e,t){const o=Math.max(e,t,1);return Math.max(.3*o,Math.min(3*o,n))}function au(n,e){const t=ru,o=tu,r=[],s=[];for(let E=0;E<e.length;E++){const T=e[E];if(T.inlierCount<24||T.F.length!==9)continue;const C=n[T.idxA],O=n[T.idxB],x=ro(C.focalPriorPx,C.width,C.height),M=ro(O.focalPriorPx,O.width,O.height);ia(T.F,x,C.cx,C.cy,M,O.cx,O.cy,t);let I=0,k=0;for(let F=0;F<3;F++)for(let N=0;N<3;N++){const G=t[F*3+N];k+=G*G;const q=.5*(G+t[N*3+F]);I+=q*q}const U=k>1e-30?Math.sqrt(I/k):0;if(U<.04)continue;let v=1;const _=Math.min(T.inlierCount,T.inliers.length>>>1);if(_>=1){const F=Math.min(32,_);s.length=0;for(let G=0;G<F;G++){const q=F===_?G:Math.floor(G*_/F),L=T.inliers[q*2],D=T.inliers[q*2+1],z=C.xy[L*2]-O.xy[D*2],R=C.xy[L*2+1]-O.xy[D*2+1];s.push(Math.hypot(z,R))}s.sort((G,q)=>G-q);const N=Math.max(C.width,C.height,O.width,O.height,1);v=s[s.length>>1]/N}const j=Math.max(.01,v)*Math.sqrt(T.inlierCount);r.push({pair:T,pairScore:j,symFrac:U})}if(r.length<4)return 1;r.sort((E,T)=>T.pairScore-E.pairScore);const c=r.slice(0,48),f=E=>{let T=0,C=0;for(let O=0;O<c.length;O++){const x=c[O],M=x.pair,I=n[M.idxA],k=n[M.idxB],U=ro(I.focalPriorPx*E,I.width,I.height),v=ro(k.focalPriorPx*E,k.width,k.height);if(ia(M.F,U,I.cx,I.cy,v,k.cx,k.cy,t),!ou(t,o))continue;const _=o[0],j=o[1],F=_+j;if(!(F>1e-18))continue;const N=Math.abs(_-j)/F,G=M.inlierCount*Math.min(1,x.symFrac/.12);T+=G*N,C+=G}return C===0?1e9:T/C},i=E=>{const T=f(E);if(T>=1e9)return T;const C=Math.log(E);return T+.002*C*C},l=33,a=Math.log(.28),u=Math.log(2.2);let d=0,h=1/0,g=0,p=1/0;const y=new Float64Array(l);for(let E=0;E<l;E++){const T=Math.exp(a+(u-a)*(E/(l-1)));y[E]=T;const C=f(T);C<p&&(p=C,g=E);const O=Math.log(T),x=C>=1e9?C:C+.002*O*O;x<h&&(h=x,d=E)}if(g===0||g===l-1)return 1;let m=y[Math.max(0,d-1)],b=y[Math.min(l-1,d+1)];const B=.5*(Math.sqrt(5)-1);let w=b-B*(b-m),P=m+B*(b-m),A=i(w),S=i(P);for(let E=0;E<16;E++)A<S?(b=P,P=w,S=A,w=b-B*(b-m),A=i(w)):(m=w,w=P,A=S,P=m+B*(b-m),S=i(P));return A<S?w:P}function iu(n,e,t,o,r,s){const c=Math.hypot(n,e,1),f=n/c,i=e/c,l=1/c,a=Math.hypot(t,o,1),u=t/a,d=o/a,h=1/a,g=r[0]*u+r[3]*d+r[6]*h,p=r[1]*u+r[4]*d+r[7]*h,y=r[2]*u+r[5]*d+r[8]*h,m=-(r[0]*s[0]+r[3]*s[1]+r[6]*s[2]),b=-(r[1]*s[0]+r[4]*s[1]+r[7]*s[2]),B=-(r[2]*s[0]+r[5]*s[1]+r[8]*s[2]),w=f*g+i*p+l*y,P=1-w*w;if(!(P>1e-10))return null;const A=m*f+b*i+B*l,S=m*g+b*p+B*y,E=(A-w*S)/P,T=(w*A-S)/P;if(!Number.isFinite(E)||!Number.isFinite(T))return null;const C=E*l,O=T*h;return{zA:C,zB:O,cosAngle:w}}const su=new Float64Array([0,-1,0,1,0,0,0,0,1]),cu=new Float64Array([0,1,0,-1,0,0,0,0,1]),$a=new Float64Array(9),Za=new Float64Array(9),uu=new Float64Array(9),lu=new Float64Array(9),xr=new Float64Array(3),$r=new Float64Array(3);function Ja(n,e,t,o,r,s,c,f,i,l,a){const u=a!==void 0?a:xa(n);if(!u)return null;const{U:d,S:h,V:g}=u;if(!(h[0]>1e-15)||h[1]<1e-6*h[0])return null;Ht(d,su,$a),Ht(d,cu,Za);const p=uu,y=lu;if(Xa($a,g,p),Xa(Za,g,y),aa(p)<0)for(let F=0;F<9;F++)p[F]=-p[F];if(aa(y)<0)for(let F=0;F<9;F++)y[F]=-y[F];const m=Math.hypot(d[2],d[5],d[8]);if(!(m>1e-12))return null;xr[0]=d[2]/m,xr[1]=d[5]/m,xr[2]=d[8]/m,$r[0]=-xr[0],$r[1]=-xr[1],$r[2]=-xr[2];const b=[p,p,y,y],B=[xr,$r,xr,$r],w=o.length>>1;if(w===0)return null;const P=Math.min(64,w),A=1/r,S=1/f,E=Math.cos(.5*Math.PI/180),T=Math.cos(.1*Math.PI/180);let C=-1,O=-1,x=0,M=!1,I=0;const k=new Float64Array(P),U=new Float64Array(P),v=new Float64Array(P),_=[],j=[];for(let F=0;F<4;F++){const N=b[F],G=B[F];let q=0,L=0,D=0;for(let W=0;W<P;W++){const X=Math.floor(W*w/P),H=o[X*2],J=o[X*2+1],rn=(e[H*2]-s)*A,K=(e[H*2+1]-c)*A,on=(t[J*2]-i)*S,tn=(t[J*2+1]-l)*S,sn=iu(rn,K,on,tn,N,G);if(!sn)continue;k[q]=sn.zA,U[q]=sn.zB,v[q]=sn.cosAngle,q+=1;const bn=Math.abs(sn.cosAngle);bn<=E&&(L+=1),bn<=T&&(D+=1)}const z=L>=8?E:D>0?T:1/0;let R=0,V=0;_.length=0,j.length=0;for(let W=0;W<q;W++){if(z!==1/0&&Math.abs(v[W])>z)continue;const X=k[W],H=U[W];V+=1,_.push(X),z===1/0?X>1e-4&&H>1e-4&&(R+=1,j.push(v[W])):X>1e-4&&H>1e-4&&X<1e6&&H<1e6&&(R+=1,j.push(v[W]))}const $=V>0?R/V:0;if(R>C||R===C&&$>O)if(C=R,O=$,x=F,_.length>0?(_.sort((W,X)=>W-X),M=_[_.length>>1]>0):M=!1,j.length>0){j.sort((X,H)=>X-H);const W=j[j.length>>1];I=Math.acos(Math.max(-1,Math.min(1,W)))*180/Math.PI}else I=0}return{R:b[x].slice(),t:B[x].slice(),cheiralityScore:O,medianDepthOk:M,medianParallaxDeg:I}}function Ba(n){const e=new Map,t=(o,r,s,c)=>{let f=e.get(o);f||(f=new Map,e.set(o,f)),f.set(r,{R:s,forward:c})};for(const o of n)t(o.idxA,o.idxB,o.R_ab,!0),t(o.idxB,o.idxA,o.R_ab,!1);return e}function Yr(n,e){if(n.forward)e.set(n.R);else{const t=n.R;e[0]=t[0],e[1]=t[3],e[2]=t[6],e[3]=t[1],e[4]=t[4],e[5]=t[7],e[6]=t[2],e[7]=t[5],e[8]=t[8]}}const Eo=new Float64Array(9),_o=new Float64Array(9),Oo=new Float64Array(9),Ro=new Float64Array(9),Ci=new Float64Array([1,0,0,0,1,0,0,0,1]);function sa(n,e,t,o,r=24){const s=n.get(e),c=n.get(t);if(!s||!c)return{count:0,medianRad:1/0};const f=s.size<c.size?s:c,i=s.size<c.size?c:s,l=[];for(const a of f.keys()){if(a===e||a===t||!i.has(a))continue;const u=c.get(a),d=n.get(a)?.get(e);if(!(!u||!d)&&(Yr(u,Eo),Yr(d,_o),Ht(Eo,o,Ro),Ht(_o,Ro,Oo),l.push(Wr(Oo,Ci)),l.length>=r))break}return l.length===0?{count:0,medianRad:1/0}:(l.sort((a,u)=>a-u),{count:l.length,medianRad:l[l.length>>1]})}function fu(n,e,t){const o=()=>typeof performance<"u"?performance.now():Date.now(),r=o(),s=n.length,c=[],f=new Float64Array(9),i=[],l=[];for(let T=0;T<e.length;T++){const C=e[T];if(C.inlierCount<16||C.F.length!==9||C.idxA===C.idxB||C.idxA<0||C.idxB<0||C.idxA>=s||C.idxB>=s)continue;const O=n[C.idxA],x=n[C.idxB],M=t[C.idxA],I=t[C.idxB];ia(C.F,M,O.cx,O.cy,I,x.cx,x.cy,f);const k=xa(f),U=k&&k.S[0]>1e-15?k.S[1]/k.S[0]:0,v=C.inliers.subarray(0,C.inlierCount*2),_=U>1e-6?Ja(f,O.xy,x.xy,v,M,O.cx,O.cy,I,x.cx,x.cy,k):null,j=!!(_&&_.medianDepthOk&&(_.cheiralityScore>=.65||U>=.92&&_.cheiralityScore>=.55&&_.medianParallaxDeg<1.5));i.push({pair:C,svRatio:U,decomp:_,pass1Ok:j}),j&&_&&U>=.85&&C.inlierCount>=24&&l.push({idxA:C.idxA,idxB:C.idxB,R_ab:_.R})}const a=Ba(l),u=o()-r,d=o();let h=0;const g=5*Math.PI/180,p=96;for(let T=0;T<i.length;T++){const C=i[T],O=C.pair,x=n[O.idxA],M=n[O.idxB],I=t[O.idxA],k=t[O.idxB],U=O.inliers.subarray(0,O.inlierCount*2),v=C.pass1Ok&&C.decomp?sa(a,O.idxA,O.idxB,C.decomp.R):{count:0,medianRad:1/0};let _=C.pass1Ok?C.decomp:null;if(!(C.pass1Ok&&C.svRatio>=.7&&v.count>=1&&v.medianRad<=g)&&(!C.pass1Ok||C.svRatio<.85||v.count>0&&v.medianRad>g||v.count===0&&O.inlierCount<30)){h+=1;const N=U.length>>>1,G=Math.min(p,N),q=new Array(G),L=new Array(G),D=1/I,z=1/k;for(let H=0;H<G;H++){const J=G===N?H:Math.floor(H*N/G),rn=U[J*2],K=U[J*2+1];q[H]=[(x.xy[rn*2]-x.cx)*D,(x.xy[rn*2+1]-x.cy)*D],L[H]=[(M.xy[K*2]-M.cx)*z,(M.xy[K*2+1]-M.cy)*z]}const R=x.detectScale,V=M.detectScale,$=H=>typeof H=="number"&&Number.isFinite(H)&&H>0?Math.min(1,H):1,Y=Math.min($(R),$(V)),W=Y<1?Math.min(8,1/Y):1,X=nu(q,L,{thresh:1.2*W/Math.min(I,k),maxIters:C.pass1Ok?40:60,minIters:C.pass1Ok?12:16,confidence:.99,maxAlternatives:3});if(X&&X.count>=12){const H=X.alternatives.length>0?X.alternatives.map(tn=>tn.E):[X.E];let J=null,rn=0,K=1/0,on=-1;for(const tn of H){const sn=Ja(tn,x.xy,M.xy,U,I,x.cx,x.cy,k,M.cx,M.cy);if(!sn||sn.cheiralityScore<.65||!sn.medianDepthOk)continue;const bn=sa(a,O.idxA,O.idxB,sn.R);(!J||bn.count>0&&rn===0||bn.count>0&&rn>0&&(bn.medianRad<K-1e-9||Math.abs(bn.medianRad-K)<=1e-9&&sn.cheiralityScore>on)||bn.count===0&&rn===0&&sn.cheiralityScore>on)&&(J=sn,rn=bn.count,K=bn.medianRad,on=sn.cheiralityScore)}J&&(C.pass1Ok&&(v.count>0&&(rn===0||v.medianRad<=K)||C.svRatio>=.85&&!(v.count>0&&rn>0&&K<v.medianRad)||C.svRatio>=.92&&!(v.count>0&&rn>0&&K<v.medianRad-.001))||(_=J))}}_&&c.push({idxA:O.idxA,idxB:O.idxB,R_ab:_.R,t_ab:_.t,inliers:U,weight:O.inlierCount*_.cheiralityScore,cheiralityScore:_.cheiralityScore,parallaxDeg:_.medianParallaxDeg})}const y=o()-d,m=o(),b=yu(s,c,10*Math.PI/180),B=o()-m,w=Array.from({length:s},()=>[]);for(let T=0;T<b.length;T++){const C=b[T];w[C.idxA].push(C.idxB),w[C.idxB].push(C.idxA)}const P=new Uint8Array(s);let A=[];for(let T=0;T<s;T++){if(P[T]||w[T].length===0)continue;const C=[T];P[T]=1;const O=[];for(;C.length>0;){const x=C.pop();O.push(x);for(const M of w[x])P[M]||(P[M]=1,C.push(M))}O.length>A.length&&(A=O)}const S=new Uint8Array(s);for(const T of A)S[T]=1;const E=b.filter(T=>S[T.idxA]&&S[T.idxB]);return A.sort((T,C)=>T-C),{edges:E,componentImages:A,timing:{pass1Ms:u,pass2Ms:y,repairCount:h,pruneMs:B}}}function Qa(n,e,t,o){let r=n.get(e);r||(r=new Map,n.set(e,r)),r.set(t,{R:o,forward:!0});let s=n.get(t);s||(s=new Map,n.set(t,s)),s.set(e,{R:o,forward:!1})}function du(n,e,t,o,r=5){if(!n.get(e)||!n.has(t))return{found:!1,errRad:1/0};const c=new Map([[e,0]]),f=[{node:e,depth:0,R:new Float64Array([1,0,0,0,1,0,0,0,1])}],i=new Float64Array(9);let l=0,a=r+1,u=1/0;for(;l<f.length;){const d=f[l++];if(d.depth>=a||d.depth>=r)continue;const h=n.get(d.node);if(!h)continue;const g=d.depth+1;for(const[p,y]of h){if(p===d.node)continue;if(p===t){Yr(y,i);const b=Ht(i,d.R),B=Wr(b,o);g<a?(a=g,u=B):B<u&&(u=B);continue}if(g>=r||g>=a)continue;const m=c.get(p);m!==void 0&&m<g||m===void 0&&(c.set(p,g),Yr(y,i),f.push({node:p,depth:g,R:Ht(i,d.R)}))}}return u<1/0?{found:!0,errRad:u}:{found:!1,errRad:1/0}}function mu(n,e){const t=Array.from({length:n},()=>[]);for(let s=0;s<e.length;s++){const c=e[s];c.idxA<0||c.idxB<0||c.idxA>=n||c.idxB>=n||(t[c.idxA].push(c.idxB),t[c.idxB].push(c.idxA))}const o=new Uint8Array(n),r=[];for(let s=0;s<n;s++){if(o[s]||t[s].length===0)continue;const c=[s];o[s]=1;const f=[];for(;c.length>0;){const i=c.pop();f.push(i);for(const l of t[i])o[l]||(o[l]=1,c.push(l))}f.sort((i,l)=>i-l),r.push(f)}return r.sort((s,c)=>c.length-s.length),r}function pu(n){const e=new Map,t=(o,r,s,c,f)=>{let i=e.get(o);i||(i=new Map,e.set(o,i)),i.set(r,{R:s,forward:c,weight:f})};for(const o of n)t(o.idxA,o.idxB,o.R_ab,!0,o.weight),t(o.idxB,o.idxA,o.R_ab,!1,o.weight);return e}function gu(n,e,t){n.get(e)?.delete(t),n.get(t)?.delete(e)}function Xo(n,e,t){const o=n.get(e.idxA),r=n.get(e.idxB);if(!o||!r)return{count:0,wMed:1/0,goodCnt:0,goodFrac:0,minErr:1/0};const s=o.size<r.size?o:r,c=o.size<r.size?r:o,f=[];let i=0,l=0,a=0,u=1/0;for(const g of s.keys()){if(g===e.idxA||g===e.idxB||!c.has(g))continue;const p=r.get(g),y=n.get(g)?.get(e.idxA);if(!p||!y)continue;Yr(p,Eo),Yr(y,_o),Ht(Eo,e.R_ab,Ro),Ht(_o,Ro,Oo);const m=Wr(Oo,Ci),b=Math.min(p.weight,y.weight);f.push({err:m,tw:b}),i+=b,m<=t&&(l+=b,a+=1),m<u&&(u=m)}if(f.length===0)return{count:0,wMed:1/0,goodCnt:0,goodFrac:0,minErr:1/0};f.sort((g,p)=>g.err-p.err);let d=0,h=f[f.length-1].err;for(let g=0;g<f.length;g++)if(d+=f[g].tw,d>=i*.5){h=f[g].err;break}return{count:f.length,wMed:h,goodCnt:a,goodFrac:l/Math.max(1e-9,i),minErr:u}}function yu(n,e,t){if(e.length<3)return e;const o=22*Math.PI/180,r=[],s=[],c=[],f=new Map,i=new Int32Array(n);for(let b=0;b<n;b++)i[b]=b;const l=b=>{let B=b;for(;i[B]!==B;)B=i[B];let w=b;for(;i[w]!==B;){const P=i[w];i[w]=B,w=P}return B},a=(b,B)=>{const w=l(b),P=l(B);return w===P?!1:(i[P]=w,!0)},u=new Set(e),d=pu(e),h=new Map,g=(b,B)=>b<B?`${b}:${B}`:`${B}:${b}`,p=new Map;for(const b of e)h.set(g(b.idxA,b.idxB),b),p.set(b,Xo(d,b,t));const y=t*1.2;for(let b=0;b<e.length;b++){let B=null,w=null;for(const O of u){const x=p.get(O);if(x.count===0||x.wMed<=t)continue;x.goodCnt===0&&x.minErr>y&&(!B||x.minErr>B.st.minErr+1e-9||Math.abs(x.minErr-B.st.minErr)<=1e-9&&O.weight<B.e.weight)&&(B={e:O,st:x});const M=(1-x.goodFrac)*100+x.wMed*180/Math.PI-Math.min(20,Math.log2(Math.max(1,O.weight)));(!w||M>w.score+1e-9||Math.abs(M-w.score)<=1e-9&&O.weight<w.e.weight)&&(w={e:O,st:x,score:M})}const P=B??w;if(!P)break;const A=P.e.idxA,S=P.e.idxB,E=[],T=d.get(A),C=d.get(S);if(T&&C){const O=T.size<C.size?T:C,x=T.size<C.size?C:T;for(const M of O.keys())M!==A&&M!==S&&x.has(M)&&E.push(M)}u.delete(P.e),p.delete(P.e),gu(d,A,S),f.set(P.e,P.st.wMed),s.push(P.e);for(let O=0;O<E.length;O++){const x=E[O],M=h.get(g(A,x));M&&u.has(M)&&p.set(M,Xo(d,M,t));const I=h.get(g(S,x));I&&u.has(I)&&p.set(I,Xo(d,I,t))}}for(const b of u){const B=p.get(b);B.count>0?(f.set(b,B.wMed),r.push(b),a(b.idxA,b.idxB)):c.push(b)}const m=b=>{const B=b.inliers.length>>>1;return B===0||B>=40&&b.cheiralityScore>=.65||B>=24&&b.cheiralityScore>=.75};if(c.length>0){const b=Ba(r);c.sort((w,P)=>P.weight-w.weight);const B=t*1.5;for(const w of c){const P=du(b,w.idxA,w.idxB,w.R_ab,5);P.found?(f.set(w,P.errRad),P.errRad<=B?(r.push(w),Qa(b,w.idxA,w.idxB,w.R_ab),a(w.idxA,w.idxB)):s.push(w)):m(w)?(r.push(w),Qa(b,w.idxA,w.idxB,w.R_ab),a(w.idxA,w.idxB)):(f.set(w,Math.PI),s.push(w))}}if(s.length>0){const b=s.filter(B=>(f.get(B)??1/0)<=o&&m(B));b.sort((B,w)=>{const P=Math.floor((f.get(B)??Math.PI)*180/Math.PI/3),A=Math.floor((f.get(w)??Math.PI)*180/Math.PI/3);return P!==A?P-A:w.weight-B.weight});for(const B of b)a(B.idxA,B.idxB)&&r.push(B)}return r.length>0?r:e}function bu(n,e){const t=new Float64Array(n*9),o=new Float64Array(n*3),r=new Uint8Array(n);for(let S=0;S<n;S++)t[S*9]=1,t[S*9+4]=1,t[S*9+8]=1;if(e.length===0||n===0)return{rotations:t,centers:o,registered:r,componentImages:[],anchorIdx:0};const s=Ba(e),c=Array.from({length:n},()=>[]),f=new Float64Array(n);for(const S of e){const E=sa(s,S.idxA,S.idxB,S.R_ab),T=E.count>0?1/(1+E.medianRad*180/Math.PI/2):.35,C=S.parallaxDeg!==void 0?Math.max(.15,Math.min(1,S.parallaxDeg/2)):1,O=S.weight*T*C;c[S.idxA].push({to:S.idxB,edge:S,forward:!0,mstScore:O}),c[S.idxB].push({to:S.idxA,edge:S,forward:!1,mstScore:O}),f[S.idxA]+=O,f[S.idxB]+=O}let i=0,l=-1;for(let S=0;S<n;S++)f[S]>l&&(l=f[S],i=S);const a=[i];r[i]=1;const u=new Float64Array(n).fill(-1),d=new Array(n).fill(null),h=new Int32Array(n).fill(-1),g=S=>{for(const E of c[S])r[E.to]||E.mstScore>u[E.to]&&(u[E.to]=E.mstScore,d[E.to]=E,h[E.to]=S)};g(i);const p=new Float64Array(9),y=new Float64Array(9);for(;;){let S=-1,E=-1;for(let U=0;U<n;U++)!r[U]&&u[U]>E&&(E=u[U],S=U);if(S<0)break;const T=h[S],C=d[S],O=C.edge,x=t.subarray(T*9,T*9+9),M=o[T*3],I=o[T*3+1],k=o[T*3+2];if(C.forward){Ht(O.R_ab,x,p),t.set(p,S*9);const U=O.t_ab;o[S*3]=M-(p[0]*U[0]+p[3]*U[1]+p[6]*U[2]),o[S*3+1]=I-(p[1]*U[0]+p[4]*U[1]+p[7]*U[2]),o[S*3+2]=k-(p[2]*U[0]+p[5]*U[1]+p[8]*U[2])}else{const U=O.R_ab;y[0]=U[0],y[1]=U[3],y[2]=U[6],y[3]=U[1],y[4]=U[4],y[5]=U[7],y[6]=U[2],y[7]=U[5],y[8]=U[8],Ht(y,x,p),t.set(p,S*9);const v=O.t_ab;o[S*3]=M+(x[0]*v[0]+x[3]*v[1]+x[6]*v[2]),o[S*3+1]=I+(x[1]*v[0]+x[4]*v[1]+x[7]*v[2]),o[S*3+2]=k+(x[2]*v[0]+x[5]*v[1]+x[8]*v[2])}r[S]=1,a.push(S),g(S)}let m=0,b=0,B=0;for(const S of a)m+=o[S*3],b+=o[S*3+1],B+=o[S*3+2];const w=a.length;m/=w,b/=w,B/=w;let P=0;for(const S of a){const E=o[S*3]-m,T=o[S*3+1]-b,C=o[S*3+2]-B;o[S*3]=E,o[S*3+1]=T,o[S*3+2]=C,P+=E*E+T*T+C*C}const A=Math.sqrt(P/Math.max(1,w));if(A>1e-12){const S=1/A;for(const E of a)o[E*3]*=S,o[E*3+1]*=S,o[E*3+2]*=S}return{rotations:t,centers:o,registered:r,componentImages:a,anchorIdx:i}}const hu=8e4;function Ei(n,e,t,o,r=hu,s){const c=n.length,f=new Uint32Array(c+1);for(let k=0;k<c;k++)f[k+1]=f[k]+(n[k].xy.length>>>1);const i=f[c];if(i===0||e.length===0)return po();const l=new Int32Array(i).fill(-1),a=new Uint8Array(i),u=[],d=k=>{l[k]===-1&&(l[k]=k,u.push(k))},h=k=>{let U=k;for(;l[U]!==U;)U=l[U];let v=k;for(;l[v]!==U;){const _=l[v];l[v]=U,v=_}return U},g=(k,U)=>{const v=h(k),_=h(U);v!==_&&(a[v]<a[_]?l[v]=_:a[v]>a[_]?l[_]=v:(l[_]=v,a[v]+=1))},p=new Uint32Array(i);for(let k=0;k<c;k++)p.fill(k,f[k],f[k+1]);for(let k=0;k<e.length;k++){const U=e[k];if(!o[U.idxA]||!o[U.idxB])continue;const v=f[U.idxA],_=f[U.idxB],j=n[U.idxA].xy.length>>>1,F=n[U.idxB].xy.length>>>1,N=U.inliers;for(let G=0;G<N.length;G+=2){const q=N[G],L=N[G+1];if(q>=j||L>=F)continue;const D=v+q,z=_+L;d(D),d(z),g(D,z)}}if(u.length===0)return po();const y=new Map;for(let k=0;k<u.length;k++){const U=u[k],v=h(U);let _=y.get(v);_?_.push(U):(_=[U],y.set(v,_))}const m=[],b=new Int32Array(c),B=new Int32Array(c);let w=0;for(const k of y.values()){if(k.length<2)continue;if(k.length===2){p[k[0]]!==p[k[1]]&&m.push(k);continue}w+=1;let U=!1;for(let _=0;_<k.length;_++){const j=p[k[_]];b[j]===w?(B[j]=w,U=!0):b[j]=w}if(!U){m.push(k);continue}const v=[];for(let _=0;_<k.length;_++)B[p[k[_]]]!==w&&v.push(k[_]);v.length>=2&&m.push(v)}if(m.length===0)return po();let P=m;if(m.length>r){const k=new Int32Array(m.length),U=new Int32Array(m.length);for(let v=0;v<m.length;v++){U[v]=v;const _=m[v];let j=p[_[0]],F=j;for(let N=1;N<_.length;N++){const G=p[_[N]];G<j&&(j=G),G>F&&(F=G)}k[v]=F-j}U.sort((v,_)=>{const j=m[_].length-m[v].length;return j!==0?j:k[_]-k[v]}),P=new Array(r);for(let v=0;v<r;v++)P[v]=m[U[v]]}let A=0;for(let k=0;k<P.length;k++)A+=P[k].length;const S=P.length,E=new Uint32Array(S+1),T=new Uint32Array(A),C=new Float32Array(A*2),O=new Float32Array(A*2),x=new Uint32Array(A);let M=0,I=0;for(let k=0;k<S;k++){const U=P[k],v=I;for(let _=0;_<U.length;_++){const j=U[_],F=p[j],N=j-f[F],G=n[F].xy,q=G[N*2],L=G[N*2+1];let D,z;if(s){const R=s(F,q,L);if(!R)continue;D=R[0],z=R[1]}else{const R=1/t[F];D=(q-n[F].cx)*R,z=(L-n[F].cy)*R}T[I]=F,x[I]=N,O[I*2]=q,O[I*2+1]=L,C[I*2]=D,C[I*2+1]=z,I+=1}I-v>=2?(E[M]=v,M+=1):I=v}return M===0?po():(E[M]=I,{numTracks:M,numObs:I,trackPtr:M===S?E:E.subarray(0,M+1),obsImg:I===A?T:T.subarray(0,I),obsNormXY:I===A?C:C.subarray(0,I*2),obsPxXY:I===A?O:O.subarray(0,I*2),obsKp:I===A?x:x.subarray(0,I)})}function po(){return{numTracks:0,numObs:0,trackPtr:new Uint32Array(1),obsImg:new Uint32Array(0),obsNormXY:new Float32Array(0),obsPxXY:new Float32Array(0),obsKp:new Uint32Array(0)}}const Zr={rotAvgIters:250,epipolarIters:300,minTriangAngleDeg:1.5,maxReprojPx:4,focalSearch:!0};function wu(n){const e=[];for(let o=0;o<n.length;o++){const r=n[o].detectScale;typeof r=="number"&&Number.isFinite(r)&&r>0&&e.push(Math.min(1,r))}if(e.length===0)return 1;e.sort((o,r)=>o-r);const t=e[e.length>>1];return t<.99?Math.min(4,1/t):1}function xu(n){if(!n.allFinite)return{accepted:!1,reason:"Non-finite camera pose or 3D point"};if(n.covisComponents!==void 0&&n.covisComponents>1)return{accepted:!1,reason:`3D covisibility graph is disconnected into ${n.covisComponents} components`};if(n.multiViewScaleComponents!==void 0&&n.multiViewScaleComponents>1)return{accepted:!1,reason:`3+-view scale covisibility graph is disconnected into ${n.multiViewScaleComponents} multi-camera components`};if(n.hasBogusIntrinsics===!0)return{accepted:!1,reason:"Bogus camera intrinsics or excessive radial distortion"};if((n.wideBaselineChecked??0)>=10&&n.baselineAgreementFrac!==void 0&&!(n.baselineAgreementFrac>=.55))return{accepted:!1,reason:`Pose-graph baseline direction agreement too low (${(n.baselineAgreementFrac*100).toFixed(1)}% < 55%)`};if((n.checkedEdges??0)>=3){if(n.medianEdgeRotErrDeg!==void 0&&!(n.medianEdgeRotErrDeg<=6))return{accepted:!1,reason:`Pose-graph rotation residual too high (median=${n.medianEdgeRotErrDeg.toFixed(2)}°)`};if(n.edgeAgreementFrac!==void 0&&!(n.edgeAgreementFrac>=.7))return{accepted:!1,reason:`Pose-graph edge agreement too low (${(n.edgeAgreementFrac*100).toFixed(1)}% < 70%)`}}if(n.totalImages!==void 0&&n.totalImages>=6){const r=Math.floor(.5*n.totalImages);if(n.registered<r)return{accepted:!1,reason:`Primary model registered ${n.registered}/${n.totalImages} below 50% gate (${r})`};const s=Math.floor(.7*n.totalImages),c=n.totalRegisteredWithSecondary??n.registered;if(c<s)return{accepted:!1,reason:`Registered ${c}/${n.totalImages} below 70% total-image gate (${s})`}}const e=Math.max(3,Math.floor(.85*n.largestComponent));if(n.registered<e)return{accepted:!1,reason:`Registered ${n.registered}/${n.largestComponent} below 85% gate (${e})`};const t=Math.max(50,n.registered*25);if(n.points3D<t)return{accepted:!1,reason:`3D points ${n.points3D} below minimum gate (${t})`};const o=n.reprojScaleFactor&&n.reprojScaleFactor>1?n.reprojScaleFactor:1;return!(n.medianReprojPx<=2*o)||!(n.meanReprojPx<=3.5*o)?{accepted:!1,reason:`Reprojection error too high (median=${n.medianReprojPx.toFixed(2)}px, mean=${n.meanReprojPx.toFixed(2)}px)`}:{accepted:!0}}function ni(n){switch(n){case"pinhole":return yn.SIMPLE_PINHOLE;case"radial2":return yn.RADIAL;case"opencv":case"full_opencv":return yn.OPENCV;default:return yn.SIMPLE_RADIAL}}function Bu(n,e){const t=e??"auto",o=new Map,r=new Int32Array(n.length),s=[];for(let f=0;f<n.length;f++){const i=n[f],l=t==="per-image"?`img:${i.uuid}`:t==="shared"?`dim:${i.width}x${i.height}`:i.cameraGroupKey??(i.sensorId!==null&&i.sensorId!==void 0?`sensor:${String(i.sensorId)}`:`dim:${i.width}x${i.height}`);let a=o.get(l);if(a===void 0)a=s.length,o.set(l,a),s.push({groupKey:l,sensorId:t==="per-image"?null:i.sensorId??null,width:i.width,height:i.height,cxSum:i.cx,cySum:i.cy,fSum:i.focalPriorPx,imageIndices:[f]});else{const u=s[a];u.sensorId!==(i.sensorId??null)&&(u.sensorId=null),u.cxSum+=i.cx,u.cySum+=i.cy,u.fSum+=i.focalPriorPx,u.imageIndices.push(f)}r[f]=a}const c=s.map(f=>{const i=f.imageIndices.length;return{groupKey:f.groupKey,sensorId:f.sensorId,width:f.width,height:f.height,cx:f.cxSum/i,cy:f.cySum/i,focalPriorPx:f.fSum/i,imageIndices:f.imageIndices}});return{numCameras:c.length,imageCamera:r,camMeta:c}}function vu(n,e){const t=new Map;for(const r of e)r.sensorId!==null&&r.sensorId!==void 0&&t.set(r.sensorId,(t.get(r.sensorId)??0)+1);const o=[];for(let r=0;r<n.numCameras;r++){const s=n.cameraModel[r],c=r*oe;let f=0,i=0,l=0,a=0;if(s===yn.SIMPLE_RADIAL)f=n.cameraParams[c+3];else if(s===yn.RADIAL)f=n.cameraParams[c+3],i=n.cameraParams[c+4];else if(s===yn.OPENCV)f=n.cameraParams[c+4],i=n.cameraParams[c+5],l=n.cameraParams[c+6],a=n.cameraParams[c+7];else continue;if(Math.abs(f)===0&&Math.abs(i)===0&&Math.abs(l)===0&&Math.abs(a)===0)continue;const u=e[r],d={...Number.isFinite(f)&&f!==0?{k1:f}:{},...Number.isFinite(i)&&i!==0?{k2:i}:{},...Number.isFinite(l)&&l!==0?{p1:l}:{},...Number.isFinite(a)&&a!==0?{p2:a}:{}};if(Object.keys(d).length===0)continue;const h=u&&u.sensorId!==null&&u.sensorId!==void 0&&(t.get(u.sensorId)??0)>1;if(u&&u.sensorId!==null&&u.sensorId!==void 0&&!h)o.push({sensorId:u.sensorId,...u.groupKey?{cameraGroupKey:u.groupKey}:{},full:!0,...d});else if(u)for(const g of u.imageIndices)n.registered[g]&&o.push({sensorId:u.sensorId??null,...u.groupKey?{cameraGroupKey:u.groupKey}:{},imageUuid:n.imageUuids[g],full:!0,...d})}return o}function _i(n){return{status:"rejected",reason:n,cameras:[],points:{pos:new Float64Array(0),col:null,colorMask:null,viewUuids:[],vcount:new Uint32Array(0),vcam:new Uint32Array(0),vkp:new Uint32Array(0),vx:null,vy:null},summary:{solver:"fastmap-gpu",rejected:!0,reason:n},secondaryModels:[]}}function Br(n,e){return{accepted:!1,rejectReason:n,result:_i(n),stats:{registered:e.registered??0,largestComponent:e.largestComponent??0,points3D:e.points3D??0,medianReprojPx:e.medianReprojPx??1/0,meanReprojPx:e.meanReprojPx??1/0,focalScale:e.focalScale,stageMs:e.stageMs}}}function Pu(n,e,t,o,r,s){const c=e*oe;n.fill(0,c,c+oe),t===yn.OPENCV?(n[c]=o,n[c+1]=o,n[c+2]=r,n[c+3]=s):(n[c]=o,n[c+1]=r,n[c+2]=s)}function Su(n,e,t,o,r,s,c,f,i,l,a){const u=n.length,{numCameras:d,imageCamera:h,camMeta:g}=Bu(n,a),p=new Int32Array(d),y=new Uint8Array(d),m=new Int32Array(d),b=new Int32Array(d),B=new Int32Array(d),w=new Float64Array(d*oe),P=bi(l);for(let D=0;D<d;D++){const z=g[D];let R=0;for(const $ of z.imageIndices)R+=e[$];const V=R/z.imageIndices.length;p[D]=D+1,y[D]=l,m[D]=P,b[D]=z.width,B[D]=z.height,Pu(w,D,l,V,z.cx,z.cy)}const A=new Int32Array(u),S=new Array(u),E=new Array(u),T=new Int32Array(u),C=new Float64Array(u*3),O=new Int32Array(u+1);for(let D=0;D<u;D++){const z=n[D];A[D]=D+1,S[D]=z.uuid,E[D]=z.uuid,T[D]=r[D]?0:-1;const R=D*9,V=D*3,$=o[V],Y=o[V+1],W=o[V+2];C[V]=-(t[R]*$+t[R+1]*Y+t[R+2]*W),C[V+1]=-(t[R+3]*$+t[R+4]*Y+t[R+5]*W),C[V+2]=-(t[R+6]*$+t[R+7]*Y+t[R+8]*W),O[D+1]=O[D]+(z.xy.length>>>1)}const x=O[u],M=new Float64Array(x*2),I=new Int32Array(x);for(let D=0;D<u;D++){const z=n[D].xy,R=O[D],V=z.length>>>1;for(let $=0;$<V;$++)M[(R+$)*2]=z[$*2],M[(R+$)*2+1]=z[$*2+1],I[R+$]=D}const k=new Int32Array(x).fill(-1),U=new Int32Array(s.numTracks).fill(-1),v=[],_=[],j=[],F=new Float64Array(2),N=f*2;for(let D=0;D<s.numTracks;D++){if(!(c[D*4+3]>=0))continue;const z=c[D*4],R=c[D*4+1],V=c[D*4+2];if(!Number.isFinite(z)||!Number.isFinite(R)||!Number.isFinite(V))continue;const $=s.trackPtr[D],Y=s.trackPtr[D+1],W=[];let X=0,H=0,J=0,rn=0;for(let on=$;on<Y;on++){const tn=s.obsImg[on],sn=s.obsKp[on],bn=O[tn]+sn,Sn=tn*9,In=tn*3,Q=t[Sn]*z+t[Sn+1]*R+t[Sn+2]*V+C[In],Z=t[Sn+3]*z+t[Sn+4]*R+t[Sn+5]*V+C[In+1],nn=t[Sn+6]*z+t[Sn+7]*R+t[Sn+8]*V+C[In+2],fn=h[tn];if(!zt(w,fn,y[fn],Q,Z,nn,F,0))continue;const xn=Math.hypot(F[0]-M[bn*2],F[1]-M[bn*2+1]);if(!Number.isFinite(xn)||xn>N)continue;W.push(on);const Gn=n[tn].rgb;Gn&&sn*3+2<Gn.length&&(X+=Gn[sn*3],H+=Gn[sn*3+1],J+=Gn[sn*3+2],rn+=1)}if(W.length<2)continue;const K=v.length/3;U[D]=K,v.push(z,R,V);for(let on=0;on<W.length;on++){const tn=W[on];k[O[s.obsImg[tn]]+s.obsKp[tn]]=K}rn>0?(_.push(Math.round(X/rn),Math.round(H/rn),Math.round(J/rn)),j.push(1)):(_.push(180,180,180),j.push(0))}const G=v.length/3,q=new Uint8Array(G).fill(1);return{state:{numCameras:d,cameraIds:p,cameraModel:y,cameraColmapModelId:m,cameraWidth:b,cameraHeight:B,cameraParams:w,initialParams:new Float64Array(w),numImages:u,imageIds:A,imageNames:S,imageUuids:E,imageCamera:h,registered:new Uint8Array(r),rotation:new Float64Array(t),translation:C,component:T,imageOffset:O,numKeypoints:x,xy:M,imageOf:I,pointOf:k,rays:new Float64Array(x*3),raysDirty:!0,corrPtr:new Int32Array(x+1),corrTarget:new Int32Array(0),pairImages:new Int32Array(0),matchPtr:new Int32Array(1),matchKpA:new Int32Array(0),matchKpB:new Int32Array(0),pointCount:G,xyz:Float64Array.from(v),rgb:Uint8Array.from(_),hasColor:Uint8Array.from(j),alive:q,pixelCenterOffset:0,maxAngleErrorRad:2*Math.PI/180,minTriangulationAngleRad:i*Math.PI/180,maxReprojectionErrorPx:f},imgOffset:O,trackToPt:U,camMeta:g}}function $o(n,e){const t=new Uint8Array(n.numImages);t[e]=1;const o=e*9,r=e*3,s=-(n.rotation[o]*n.translation[r]+n.rotation[o+3]*n.translation[r+1]+n.rotation[o+6]*n.translation[r+2]),c=-(n.rotation[o+1]*n.translation[r]+n.rotation[o+4]*n.translation[r+1]+n.rotation[o+7]*n.translation[r+2]),f=-(n.rotation[o+2]*n.translation[r]+n.rotation[o+5]*n.translation[r+1]+n.rotation[o+8]*n.translation[r+2]);let i=-1,l=-1,a=0;for(let u=0;u<n.numImages;u++){if(u===e||!n.registered[u])continue;const d=u*9,h=u*3,g=-(n.rotation[d]*n.translation[h]+n.rotation[d+3]*n.translation[h+1]+n.rotation[d+6]*n.translation[h+2]),p=-(n.rotation[d+1]*n.translation[h]+n.rotation[d+4]*n.translation[h+1]+n.rotation[d+7]*n.translation[h+2]),y=-(n.rotation[d+2]*n.translation[h]+n.rotation[d+5]*n.translation[h+1]+n.rotation[d+8]*n.translation[h+2]),m=g-s,b=p-c,B=y-f,w=m*m+b*b+B*B;if(w>l){l=w,i=u;const P=Math.abs(n.translation[h]),A=Math.abs(n.translation[h+1]),S=Math.abs(n.translation[h+2]);a=P>=A&&P>=S?0:A>=S?1:2}}return{constantPose:t,fixedTranslation:i>=0?[{image:i,axis:a}]:[]}}function Jr(n,e,t){const o=[];let r=!0;const s=new Float64Array(2);for(let u=0;u<n.numImages;u++){if(!n.registered[u])continue;for(let m=0;m<9;m++)Number.isFinite(n.rotation[u*9+m])||(r=!1);for(let m=0;m<3;m++)Number.isFinite(n.translation[u*3+m])||(r=!1);const d=n.imageCamera[u],[h,g,p,y]=Vt(n.cameraParams,d,n.cameraModel[d]);(!Number.isFinite(h)||!(h>1)||!Number.isFinite(g)||!(g>1)||!Number.isFinite(p)||!Number.isFinite(y))&&(r=!1)}const c=new Uint32Array(n.pointCount),f=new Uint8Array(n.pointCount);for(let u=0;u<n.numKeypoints;u++){const d=n.pointOf[u];if(d<0)continue;if(!n.alive[d]){n.pointOf[u]=-1;continue}const h=n.imageOf[u];if(!n.registered[h])continue;const g=n.xyz[d*3],p=n.xyz[d*3+1],y=n.xyz[d*3+2];if(!Number.isFinite(g)||!Number.isFinite(p)||!Number.isFinite(y)){r=!1,f[d]=1,n.pointOf[u]=-1;continue}const m=h*9,b=h*3,B=n.rotation[m]*g+n.rotation[m+1]*p+n.rotation[m+2]*y+n.translation[b],w=n.rotation[m+3]*g+n.rotation[m+4]*p+n.rotation[m+5]*y+n.translation[b+1],P=n.rotation[m+6]*g+n.rotation[m+7]*p+n.rotation[m+8]*y+n.translation[b+2],A=n.imageCamera[h];if(!zt(n.cameraParams,A,n.cameraModel[A],B,w,P,s,0)){n.pointOf[u]=-1;continue}const E=Math.hypot(s[0]-n.xy[u*2],s[1]-n.xy[u*2+1]);if(!Number.isFinite(E)||E>e){n.pointOf[u]=-1;continue}c[d]+=1,o.push(E)}let i=0,l=!1;for(let u=0;u<n.pointCount;u++)if(n.alive[u]){if(f[u]||c[u]<2){n.alive[u]=0,l=!0;continue}c[u]>=2&&(i+=1)}if(l)for(let u=0;u<n.numKeypoints;u++){const d=n.pointOf[u];d>=0&&!n.alive[d]&&(n.pointOf[u]=-1)}if(o.length===0)return{livePoints:i,medianPx:1/0,meanPx:1/0,allFinite:r};let a=0;for(let u=0;u<o.length;u++)a+=o[u];return o.sort((u,d)=>u-d),{livePoints:i,medianPx:o[o.length>>1],meanPx:a/o.length,allFinite:r}}function Au(n,e){const t=[],o=[],r=new Int32Array(n.numImages).fill(-1);for(let B=0;B<n.numImages;B++){if(!n.registered[B])continue;const w=t.length;r[B]=w;const P=B*9,A=B*3,S=n.imageCamera[B],[E,T,C,O]=Vt(n.cameraParams,S,n.cameraModel[S]),x=n.cameraWidth[S],M=n.cameraHeight[S],I=e[B].uuid;o.push(I),t.push({uuid:I,...x>0&&M>0?{width:x,height:M}:{},R:[[n.rotation[P],n.rotation[P+1],n.rotation[P+2]],[n.rotation[P+3],n.rotation[P+4],n.rotation[P+5]],[n.rotation[P+6],n.rotation[P+7],n.rotation[P+8]]],t:[n.translation[A],n.translation[A+1],n.translation[A+2]],K:{fx:E,fy:T,cx:C,cy:O}})}const s=Array.from({length:n.pointCount},()=>[]);for(let B=0;B<n.numKeypoints;B++){const w=n.pointOf[B];w<0||!n.alive[w]||r[n.imageOf[B]]<0||s[w].push(B)}let c=0,f=0;for(let B=0;B<n.pointCount;B++)n.alive[B]&&s[B].length>=2&&(c+=1,f+=s[B].length);const i=new Float64Array(c*3),l=new Uint8Array(c*3),a=new Uint8Array(c),u=new Uint32Array(c),d=new Uint32Array(f),h=new Uint32Array(f),g=new Float32Array(f),p=new Float32Array(f);let y=0,m=0;const b=new Float64Array(2);for(let B=0;B<n.pointCount;B++){if(!n.alive[B]||s[B].length<2)continue;i[y*3]=n.xyz[B*3],i[y*3+1]=n.xyz[B*3+1],i[y*3+2]=n.xyz[B*3+2],l[y*3]=n.rgb[B*3],l[y*3+1]=n.rgb[B*3+1],l[y*3+2]=n.rgb[B*3+2],a[y]=n.hasColor[B];const w=s[B];u[y]=w.length;for(let P=0;P<w.length;P++){const A=w[P],S=n.imageOf[A],E=n.imageCamera[S],T=n.cameraModel[E],[C,O,x,M]=Vt(n.cameraParams,E,T),I=n.xy[A*2],k=n.xy[A*2+1];d[m]=r[S],h[m]=A-n.imageOffset[S];const U=C>1e-9?(I-x)/C:0,v=O>1e-9?(k-M)/O:0;Uo(n.cameraParams,E,T,U,v,b,0)?(g[m]=C*b[0]+x,p[m]=O*b[1]+M):(g[m]=I,p[m]=k),m+=1}y+=1}return{cameras:t,points:{pos:i,col:l,colorMask:a,viewUuids:o,vcount:u,vcam:d,vkp:h,vx:g,vy:p},registeredCount:t.length}}function Oi(n){const e=[];for(let p=0;p<n.numImages;p++)n.registered[p]&&e.push(p);const t=e.length;if(t<8)return null;const o=new Float64Array(n.numImages*3),r=new Array(t),s=new Array(t),c=new Array(t);for(let p=0;p<t;p++){const y=e[p],m=y*9,b=y*3,B=-(n.rotation[m]*n.translation[b]+n.rotation[m+3]*n.translation[b+1]+n.rotation[m+6]*n.translation[b+2]),w=-(n.rotation[m+1]*n.translation[b]+n.rotation[m+4]*n.translation[b+1]+n.rotation[m+7]*n.translation[b+2]),P=-(n.rotation[m+2]*n.translation[b]+n.rotation[m+5]*n.translation[b+1]+n.rotation[m+8]*n.translation[b+2]);o[y*3]=B,o[y*3+1]=w,o[y*3+2]=P,r[p]=B,s[p]=w,c[p]=P}r.sort((p,y)=>p-y),s.sort((p,y)=>p-y),c.sort((p,y)=>p-y);const f=t>>1,i=[r[f],s[f],c[f]],l=new Float64Array(n.numImages),a=new Array(t),u=new Float64Array(n.numImages),d=new Array(t),h=t>1024?Math.ceil(t/512):1;for(let p=0;p<t;p++){const y=e[p],m=o[y*3],b=o[y*3+1],B=o[y*3+2],w=Math.hypot(m-i[0],b-i[1],B-i[2]);l[y]=w,a[p]=w;let P=1/0;for(let S=0;S<t;S+=h){const E=e[S];if(E===y)continue;const T=m-o[E*3],C=b-o[E*3+1],O=B-o[E*3+2],x=T*T+C*C+O*O;x<P&&(P=x)}const A=Math.sqrt(P);u[y]=A,d[p]=A}a.sort((p,y)=>p-y),d.sort((p,y)=>p-y);const g=Math.min(t-1,Math.floor(t*.9));return{numRegistered:t,centers:o,medCenter:i,nnDist:u,distCenter:l,medNN:d[f],p90Radius:a[g]}}function Zo(n,e,t,o=12,r=t*.75,s){const c=new Uint32Array(n.pointCount);for(let P=0;P<n.numKeypoints;P++){const A=n.pointOf[P];if(!(A<0)){if(!n.alive[A]){n.pointOf[P]=-1;continue}n.registered[n.imageOf[P]]&&(c[A]+=1)}}const f=Array.from({length:n.numImages},()=>[]),i=new Uint32Array(n.numImages),l=new Float64Array(2);for(let P=0;P<n.numKeypoints;P++){const A=n.pointOf[P];if(A<0||!n.alive[A])continue;const S=n.imageOf[P];if(!n.registered[S])continue;const E=n.xyz[A*3],T=n.xyz[A*3+1],C=n.xyz[A*3+2];if(!Number.isFinite(E)||!Number.isFinite(T)||!Number.isFinite(C))continue;const O=S*9,x=S*3,M=n.rotation[O]*E+n.rotation[O+1]*T+n.rotation[O+2]*C+n.translation[x],I=n.rotation[O+3]*E+n.rotation[O+4]*T+n.rotation[O+5]*C+n.translation[x+1],k=n.rotation[O+6]*E+n.rotation[O+7]*T+n.rotation[O+8]*C+n.translation[x+2],U=n.imageCamera[S];if(!zt(n.cameraParams,U,n.cameraModel[U],M,I,k,l,0))continue;const v=Math.hypot(l[0]-n.xy[P*2],l[1]-n.xy[P*2+1]);Number.isFinite(v)&&v<=t*2&&(f[S].push(v),c[A]>=3&&(i[S]+=1))}let a=0;const u=[];for(let P=0;P<n.numImages;P++)n.registered[P]&&(a+=1,u.push(i[P]));let d=0;a>=6&&(u.sort((P,A)=>P-A),d=u[u.length>>1]);let h=null;const g=s?.maxCamEdgeRotDeg;if(s?.edges&&g!==void 0){h=Array.from({length:n.numImages},()=>[]);const P=new Float64Array(9),A=new Float64Array(9);for(let S=0;S<s.edges.length;S++){const E=s.edges[S];if(!n.registered[E.idxA]||!n.registered[E.idxB])continue;const T=n.rotation.subarray(E.idxA*9,E.idxA*9+9),C=n.rotation.subarray(E.idxB*9,E.idxB*9+9);P[0]=T[0],P[1]=T[3],P[2]=T[6],P[3]=T[1],P[4]=T[4],P[5]=T[7],P[6]=T[2],P[7]=T[5],P[8]=T[8],Ht(C,P,A);const O=Wr(A,E.R_ab)*180/Math.PI;Number.isFinite(O)&&(h[E.idxA].push(O),h[E.idxB].push(O))}}const p=s?.checkSpatialOutliers?Oi(n):null,y=d>0?Math.max(6,Math.min(40,Math.floor(.15*d))):6,m=d>0?Math.max(15,Math.min(80,Math.floor(.35*d))):15,b=d>0?Math.max(8,Math.min(50,Math.floor(.2*d))):8,B=d>0?Math.max(20,Math.min(100,Math.floor(.4*d))):20;let w=0;for(let P=0;P<n.numImages;P++){if(!n.registered[P]||P===e)continue;const A=f[P],S=A.length;let E=1/0;S>0&&(A.sort((C,O)=>C-O),E=A[S>>1]);let T=S<o||E>r;if(!T&&h&&g!==void 0){const C=h[P];if(C.length>=1){C.sort((M,I)=>M-I);const O=C[C.length>>1],x=i[P];(O>g&&x<y||C.length>=2&&O>Math.max(20,g*2.5)&&x<m)&&(T=!0)}}if(!T&&p&&p.medNN>1e-9&&p.p90Radius>1e-9){const C=p.nnDist[P],O=p.distCenter[P],x=i[P],{medNN:M,p90Radius:I}=p;((C>Math.max(6*M,1.2*I)||O>3.5*I)&&x<b||(C>Math.max(12*M,2.5*I)||O>6*I)&&x<B)&&(T=!0)}if(T){n.registered[P]=0,n.component[P]=-1;const C=n.imageOffset[P],O=n.imageOffset[P+1];for(let x=C;x<O;x++)n.pointOf[x]=-1;w+=1}}if(w>0){const P=new Uint32Array(n.pointCount);for(let S=0;S<n.numKeypoints;S++){const E=n.pointOf[S];E>=0&&n.alive[E]&&n.registered[n.imageOf[S]]&&(P[E]+=1)}let A=!1;for(let S=0;S<n.pointCount;S++)n.alive[S]&&P[S]<2&&(n.alive[S]=0,A=!0);if(A)for(let S=0;S<n.numKeypoints;S++){const E=n.pointOf[S];E>=0&&!n.alive[E]&&(n.pointOf[S]=-1)}}return w}function Ri(n){const e=new Uint32Array(n.pointCount);for(let o=0;o<n.numKeypoints;o++){const r=n.pointOf[o];r>=0&&n.alive[r]&&n.registered[n.imageOf[o]]&&(e[r]+=1)}let t=!1;for(let o=0;o<n.pointCount;o++)n.alive[o]&&e[o]<2&&(n.alive[o]=0,t=!0);if(t)for(let o=0;o<n.numKeypoints;o++){const r=n.pointOf[o];r>=0&&!n.alive[r]&&(n.pointOf[o]=-1)}}function ei(n,e=2,t=1.2){const o=Math.cos(e*Math.PI/180),r=Math.cos(t*Math.PI/180),s=new Float64Array(n.numImages*3);for(let i=0;i<n.numImages;i++){if(!n.registered[i])continue;const l=i*9,a=i*3;s[i*3]=-(n.rotation[l]*n.translation[a]+n.rotation[l+3]*n.translation[a+1]+n.rotation[l+6]*n.translation[a+2]),s[i*3+1]=-(n.rotation[l+1]*n.translation[a]+n.rotation[l+4]*n.translation[a+1]+n.rotation[l+7]*n.translation[a+2]),s[i*3+2]=-(n.rotation[l+2]*n.translation[a]+n.rotation[l+5]*n.translation[a+1]+n.rotation[l+8]*n.translation[a+2])}const c=Array.from({length:n.pointCount},()=>[]);for(let i=0;i<n.numKeypoints;i++){const l=n.pointOf[i];if(l<0||!n.alive[l])continue;const a=n.imageOf[i];n.registered[a]&&c[l].push(a)}let f=0;for(let i=0;i<n.pointCount;i++){if(!n.alive[i])continue;const l=c[i],a=l.length;if(a<2){n.alive[i]=0,f+=1;continue}const u=n.xyz[i*3],d=n.xyz[i*3+1],h=n.xyz[i*3+2],g=new Float64Array(a),p=new Float64Array(a),y=new Float64Array(a);let m=0;for(let w=0;w<a;w++){const P=l[w]*3,A=u-s[P],S=d-s[P+1],E=h-s[P+2],T=Math.hypot(A,S,E);T>1e-12&&Number.isFinite(T)&&(g[m]=A/T,p[m]=S/T,y[m]=E/T,m+=1)}if(m<2){n.alive[i]=0,f+=1;continue}let b=1;if(m<=8)for(let w=0;w<m;w++)for(let P=w+1;P<m;P++){const A=g[w]*g[P]+p[w]*p[P]+y[w]*y[P];A<b&&(b=A)}else{let w=1,P=1;for(let A=1;A<m;A++){const S=g[0]*g[A]+p[0]*p[A]+y[0]*y[A];S<P&&(P=S,w=A)}b=P;for(let A=0;A<m;A++){if(A===w)continue;const S=g[w]*g[A]+p[w]*p[A]+y[w]*y[A];S<b&&(b=S)}}b>(a===2?o:r)&&(n.alive[i]=0,f+=1)}if(f>0)for(let i=0;i<n.numKeypoints;i++){const l=n.pointOf[i];l>=0&&!n.alive[l]&&(n.pointOf[i]=-1)}return f}function go(n,e,t=6){const o=n.numImages,r=[],s=new Uint32Array(o);for(let p=0;p<o;p++)n.registered[p]&&r.push(p);if(r.length<=1)return{components:r.length===1?[r]:[],anchorIdx:e,demoted:0};const c=r.length>=8?t:Math.min(3,t),f=Array.from({length:n.pointCount},()=>[]);for(let p=0;p<n.numKeypoints;p++){const y=n.pointOf[p];if(y<0||!n.alive[y])continue;const m=n.imageOf[p];n.registered[m]&&(s[m]+=1,f[y].push(m))}const i=new Map;for(let p=0;p<n.pointCount;p++){if(!n.alive[p])continue;const y=f[p],m=y.length;if(!(m<2))for(let b=0;b<m;b++){const B=y[b];for(let w=b+1;w<m;w++){const P=y[w];if(B===P)continue;const A=B<P?B:P,S=B<P?P:B,E=A*o+S;i.set(E,(i.get(E)??0)+1)}}}const l=Array.from({length:o},()=>[]);for(const[p,y]of i){if(y<c)continue;const m=Math.floor(p/o),b=p-m*o;l[m].push(b),l[b].push(m)}const a=new Uint8Array(o),u=[];for(const p of r){if(a[p])continue;const y=[p];a[p]=1;const m=[];for(;y.length>0;){const b=y.pop();m.push(b);for(const B of l[b])!a[B]&&n.registered[B]&&(a[B]=1,y.push(B))}m.sort((b,B)=>b-B),u.push(m)}if(u.sort((p,y)=>y.length-p.length),u.length<=1)return{components:u,anchorIdx:e,demoted:0};const d=new Uint8Array(o);for(const p of u[0])d[p]=1;let h=0;for(const p of r){if(d[p])continue;n.registered[p]=0,n.component[p]=-1;const y=n.imageOffset[p],m=n.imageOffset[p+1];for(let b=y;b<m;b++)n.pointOf[b]=-1;h+=1}h>0&&Ri(n);let g=e;if(!d[g]){let p=-1;for(const y of u[0])s[y]>p&&(p=s[y],g=y)}return{components:u,anchorIdx:g,demoted:h}}function Jo(n,e,t=6){const o=n.numImages,r=[],s=new Uint32Array(o);for(let y=0;y<o;y++)n.registered[y]&&r.push(y);if(r.length<=2)return{multiCamComponents:r.length>=2?1:0,anchorIdx:e,demoted:0};const c=Array.from({length:n.pointCount},()=>[]);for(let y=0;y<n.numKeypoints;y++){const m=n.pointOf[y];if(m<0||!n.alive[m])continue;const b=n.imageOf[y];n.registered[b]&&(s[b]+=1,c[m].push(b))}const f=Array.from({length:o},()=>[]),i=new Map;for(let y=0;y<n.pointCount;y++){if(!n.alive[y])continue;const m=c[y],b=m.length;if(!(b<2))if(b>=3)for(let B=0;B<b;B++){const w=m[B];for(let P=B+1;P<b;P++){const A=m[P];w!==A&&(f[w].push(A),f[A].push(w))}}else{const B=m[0],w=m[1];if(B===w)continue;const P=B<w?B:w,A=B<w?w:B,S=P*o+A;i.set(S,(i.get(S)??0)+1)}}const l=new Uint8Array(o),a=[];for(const y of r){if(l[y])continue;const m=[y];l[y]=1;const b=[];for(;m.length>0;){const B=m.pop();b.push(B);for(const w of f[B])!l[w]&&n.registered[w]&&(l[w]=1,m.push(w))}b.sort((B,w)=>B-w),a.push(b)}const u=a.filter(y=>y.length>=2).sort((y,m)=>m.length-y.length);if(u.length<=1)return{multiCamComponents:u.length,anchorIdx:e,demoted:0};const d=u[0],h=new Uint8Array(o);for(const y of d)h[y]=1;for(const y of a){if(y.length!==1)continue;const m=y[0];let b=0;for(const B of d){const w=m<B?m:B,P=m<B?B:m;b+=i.get(w*o+P)??0}b>=t&&(h[m]=1)}let g=0;for(const y of r){if(h[y])continue;n.registered[y]=0,n.component[y]=-1;const m=n.imageOffset[y],b=n.imageOffset[y+1];for(let B=m;B<b;B++)n.pointOf[B]=-1;g+=1}g>0&&Ri(n);let p=e;if(!h[p]){let y=-1;for(const m of d)s[m]>y&&(y=s[m],p=m)}return{multiCamComponents:1,anchorIdx:p,demoted:g}}function Fi(n,e,t,o,r,s,c,f,i=.5){const l=n.length,a=[],u=new Set;if(f)for(const y of f){if(!s[y.idxA]||!s[y.idxB])continue;const m=y.idxA<y.idxB?y.idxA:y.idxB,b=y.idxA<y.idxB?y.idxB:y.idxA;u.add(m*l+b),a.push(y)}const d=new Float64Array([1,0,0,0,1,0,0,0,1]),h=new Float64Array(3),g=new Float64Array(9),p=new Float64Array(9);for(let y=0;y<e.length;y++){const m=e[y];if(!s[m.idxA]||!s[m.idxB]||m.idxA===m.idxB)continue;const b=m.idxA<m.idxB?m.idxA:m.idxB,B=m.idxA<m.idxB?m.idxB:m.idxA,w=b*l+B;if(u.has(w))continue;const P=Math.min(m.inlierCount,m.inliers.length>>>1);if(P<12)continue;const A=m.idxA,S=m.idxB,E=o.subarray(A*9,A*9+9),T=o.subarray(S*9,S*9+9),C=r[S*3]-r[A*3],O=r[S*3+1]-r[A*3+1],x=r[S*3+2]-r[A*3+2],M=-(T[0]*C+T[1]*O+T[2]*x),I=-(T[3]*C+T[4]*O+T[5]*x),k=-(T[6]*C+T[7]*O+T[8]*x),U=Math.hypot(M,I,k);if(!(U>1e-9))continue;const v=M/U,_=I/U,j=k/U;for(let X=0;X<3;X++)for(let H=0;H<3;H++)g[X*3+H]=T[X*3]*E[H*3]+T[X*3+1]*E[H*3+1]+T[X*3+2]*E[H*3+2];p[0]=-j*g[3]+_*g[6],p[1]=-j*g[4]+_*g[7],p[2]=-j*g[5]+_*g[8],p[3]=j*g[0]-v*g[6],p[4]=j*g[1]-v*g[7],p[5]=j*g[2]-v*g[8],p[6]=-_*g[0]+v*g[3],p[7]=-_*g[1]+v*g[4],p[8]=-_*g[2]+v*g[5];const F=n[A],N=n[S],G=t[A],q=t[S],L=1/G,D=1/q,z=c/Math.min(G,q),R=z*z,V=Math.min(64,P),$=Math.max(12,Math.ceil(i*V));let Y=0,W=0;for(let X=0;X<V;X++){const H=V===P?X:Math.floor(X*P/V),J=m.inliers[H*2],rn=m.inliers[H*2+1],K=(F.xy[J*2]-F.cx)*L,on=(F.xy[J*2+1]-F.cy)*L,tn=(N.xy[rn*2]-N.cx)*D,sn=(N.xy[rn*2+1]-N.cy)*D,bn=p[0]*K+p[1]*on+p[2],Sn=p[3]*K+p[4]*on+p[5],In=p[6]*K+p[7]*on+p[8],Q=p[0]*tn+p[3]*sn+p[6],Z=p[1]*tn+p[4]*sn+p[7],nn=tn*bn+sn*Sn+In,fn=bn*bn+Sn*Sn+Q*Q+Z*Z;if(!(fn>1e-18)||nn*nn/fn>R)continue;Y+=1;const xn=Math.hypot(K,on,1),Gn=K/xn,Vn=on/xn,ue=1/xn,Se=Math.hypot(tn,sn,1),Hn=tn/Se,Ze=sn/Se,Ee=1/Se,Re=g[0]*Hn+g[3]*Ze+g[6]*Ee,_n=g[1]*Hn+g[4]*Ze+g[7]*Ee,ae=g[2]*Hn+g[5]*Ze+g[8]*Ee,Yn=-(g[0]*v+g[3]*_+g[6]*j),pe=-(g[1]*v+g[4]*_+g[7]*j),Jn=-(g[2]*v+g[5]*_+g[8]*j),Cn=Gn*Re+Vn*_n+ue*ae,je=1-Cn*Cn;if(je>1e-10){const Ae=Yn*Gn+pe*Vn+Jn*ue,mt=Yn*Re+pe*_n+Jn*ae,Ft=(Ae-Cn*mt)/je,Te=(Cn*Ae-mt)/je;Ft*ue>1e-4&&Te*Ee>1e-4&&(W+=1)}}Y>=$&&W>=Math.max(8,Math.ceil(.5*Y))&&(u.add(w),a.push({idxA:A,idxB:S,R_ab:d,t_ab:h,inliers:m.inliers.subarray(0,P*2),weight:P,cheiralityScore:W/Math.max(1,Y)}))}return a}function ku(n,e,t=.65){const o=new Uint8Array(n.numCameras);for(let r=0;r<n.numImages;r++)n.registered[r]&&(o[n.imageCamera[r]]=1);for(let r=0;r<n.numCameras;r++){if(!o[r])continue;const s=n.cameraModel[r],c=n.cameraWidth[r],f=n.cameraHeight[r];if(Fr(n.cameraParams,r,s,c,f,.25,5,t))return!0;const i=e[r];if(i>0){const[l]=Vt(n.cameraParams,r,s),a=l/i;if(a>2.5||a<.4){const u=r*oe;let d=0;if(s===yn.SIMPLE_RADIAL)d=Math.abs(n.cameraParams[u+3]);else if(s===yn.RADIAL)d=Math.max(Math.abs(n.cameraParams[u+3]),Math.abs(n.cameraParams[u+4]));else if(s===yn.OPENCV)for(let h=4;h<8;h++){const g=Math.abs(n.cameraParams[u+h]);g>d&&(d=g)}else if(s===yn.FULL_OPENCV)for(let h=4;h<12;h++){const g=Math.abs(n.cameraParams[u+h]);g>d&&(d=g)}if(d>.35)return!0}}}return!1}function Iu(n,e){const t=[],o=new Float64Array(9),r=new Float64Array(9);let s=0,c=0,f=0;for(let l=0;l<e.length;l++){const a=e[l];if(!n.registered[a.idxA]||!n.registered[a.idxB])continue;const u=n.rotation.subarray(a.idxA*9,a.idxA*9+9),d=n.rotation.subarray(a.idxB*9,a.idxB*9+9);o[0]=u[0],o[1]=u[3],o[2]=u[6],o[3]=u[1],o[4]=u[4],o[5]=u[7],o[6]=u[2],o[7]=u[5],o[8]=u[8],Ht(d,o,r);const h=Wr(r,a.R_ab)*180/Math.PI;if(Number.isFinite(h)&&(t.push(h),h<=15&&(s+=1)),(a.parallaxDeg??0)>=2){const g=a.idxA*3,p=a.idxB*3,y=-(u[0]*n.translation[g]+u[3]*n.translation[g+1]+u[6]*n.translation[g+2]),m=-(u[1]*n.translation[g]+u[4]*n.translation[g+1]+u[7]*n.translation[g+2]),b=-(u[2]*n.translation[g]+u[5]*n.translation[g+1]+u[8]*n.translation[g+2]),B=-(d[0]*n.translation[p]+d[3]*n.translation[p+1]+d[6]*n.translation[p+2]),w=-(d[1]*n.translation[p]+d[4]*n.translation[p+1]+d[7]*n.translation[p+2]),P=-(d[2]*n.translation[p]+d[5]*n.translation[p+1]+d[8]*n.translation[p+2]),A=B-y,S=w-m,E=P-b,T=Math.hypot(A,S,E);if(T>1e-9&&Number.isFinite(T)){const C=a.t_ab,O=-(d[0]*C[0]+d[3]*C[1]+d[6]*C[2]),x=-(d[1]*C[0]+d[4]*C[1]+d[7]*C[2]),M=-(d[2]*C[0]+d[5]*C[1]+d[8]*C[2]);c+=1,(A*O+S*x+E*M)/T>0&&(f+=1)}}}const i=c>0?f/c:1;return t.length===0?{checkedEdges:0,medianEdgeRotErrDeg:0,edgeAgreementFrac:1,wideBaselineChecked:c,baselineAgreementFrac:i}:(t.sort((l,a)=>l-a),{checkedEdges:t.length,medianEdgeRotErrDeg:t[t.length>>1],edgeAgreementFrac:s/t.length,wideBaselineChecked:c,baselineAgreementFrac:i})}function Qo(n,e,t,o,r){const s=n.imageOffset,c=new Uint32Array(n.pointCount);for(let m=0;m<n.numKeypoints;m++){const b=n.pointOf[m];b>=0&&n.alive[b]&&n.registered[n.imageOf[m]]&&(c[b]+=1)}const f=Oi(n),i=[];if(f)for(let m=0;m<n.numImages;m++)n.registered[m]&&i.push(m);const l=i.length>1024?Math.ceil(i.length/512):1,a=r?Array.from({length:e.length},()=>[]):null;if(r&&a)for(let m=0;m<r.length;m++){const b=r[m];b.idxA>=0&&b.idxA<e.length&&a[b.idxA].push(b),b.idxB>=0&&b.idxB<e.length&&a[b.idxB].push(b)}const u=Array.from({length:e.length},()=>[]);for(const m of t){const b=n.registered[m.idxA]!==0,B=n.registered[m.idxB]!==0;if(b===B)continue;const w=b?m.idxB:m.idxA,P=b?m.idxA:m.idxB,A=m.inliers,S=Math.min(m.inlierCount,A.length>>>1);for(let E=0;E<S;E++){const T=b?A[E*2]:A[E*2+1],C=b?A[E*2+1]:A[E*2],O=n.pointOf[s[P]+T];O>=0&&n.alive[O]&&u[w].push([C,O])}}const d=new Float64Array(9),h=new Float64Array(9),g=new Float64Array(9),p=new Float64Array(3);let y=0;for(let m=0;m<e.length;m++){if(n.registered[m])continue;const b=u[m];if(b.length<12)continue;const B=new Map;for(const[D,z]of b){const R=B.get(D);(R===void 0||c[z]>c[R])&&B.set(D,z)}if(B.size<12)continue;let w=0;for(const D of B.values())c[D]>=3&&(w+=1);const P=w>=24,A=[],S=[],E=[];for(const[D,z]of B)P&&c[z]<3||(A.push(n.xyz[z*3],n.xyz[z*3+1],n.xyz[z*3+2]),S.push(n.xy[(s[m]+D)*2],n.xy[(s[m]+D)*2+1]),E.push(D));const T=E.length;if(T<12)continue;const C=Float64Array.from(A),O=Float64Array.from(S),x=n.imageCamera[m],M=Sc(C,O,T,n.cameraParams,x,n.cameraModel[x],o*2.5,150,m+1);if(!M||M.inlierCount<12)continue;const I=[],k=[];for(let D=0;D<T;D++)M.inliers[D]&&(I.push(A[D*3],A[D*3+1],A[D*3+2]),k.push(S[D*2],S[D*2+1]));const U=k.length>>>1;if(U<12)continue;const v=Float64Array.from(I),_=Float64Array.from(k);g.set(n.rotation.subarray(m*9,m*9+9)),p.set(n.translation.subarray(m*3,m*3+3)),n.rotation.set(M.R,m*9),n.translation.set(M.t,m*3);const j=Pc(n,m,v,_,U,!1,!1,40);if(!j.ok||!(j.meanErrPx<=o*1.5)){n.rotation.set(g,m*9),n.translation.set(p,m*3);continue}let F=!0;if(a){const D=a[m],z=[];let R=1/0;const V=n.rotation.subarray(m*9,m*9+9);for(let $=0;$<D.length;$++){const Y=D[$],W=Y.idxA===m?Y.idxB:Y.idxA;if(!n.registered[W])continue;const X=Y.idxA===m?V:n.rotation.subarray(Y.idxA*9,Y.idxA*9+9),H=Y.idxB===m?V:n.rotation.subarray(Y.idxB*9,Y.idxB*9+9);d[0]=X[0],d[1]=X[3],d[2]=X[6],d[3]=X[1],d[4]=X[4],d[5]=X[7],d[6]=X[2],d[7]=X[5],d[8]=X[8],Ht(H,d,h);const J=Wr(h,Y.R_ab)*180/Math.PI;Number.isFinite(J)&&(z.push(J),J<R&&(R=J))}z.length>=1&&(z.sort((Y,W)=>Y-W),z[z.length>>1]>12&&R>8&&(F=!1))}if(F&&f&&f.medNN>1e-9&&f.p90Radius>1e-9){const D=m*9,z=m*3,R=-(n.rotation[D]*n.translation[z]+n.rotation[D+3]*n.translation[z+1]+n.rotation[D+6]*n.translation[z+2]),V=-(n.rotation[D+1]*n.translation[z]+n.rotation[D+4]*n.translation[z+1]+n.rotation[D+7]*n.translation[z+2]),$=-(n.rotation[D+2]*n.translation[z]+n.rotation[D+5]*n.translation[z+1]+n.rotation[D+8]*n.translation[z+2]);if(!Number.isFinite(R)||!Number.isFinite(V)||!Number.isFinite($))F=!1;else{const Y=Math.hypot(R-f.medCenter[0],V-f.medCenter[1],$-f.medCenter[2]);let W=1/0;for(let H=0;H<i.length;H+=l){const J=i[H],rn=R-f.centers[J*3],K=V-f.centers[J*3+1],on=$-f.centers[J*3+2],tn=rn*rn+K*K+on*on;tn<W&&(W=tn)}(Math.sqrt(W)>Math.max(8*f.medNN,1.8*f.p90Radius)||Y>4*f.p90Radius)&&(F=!1)}}if(!F){n.rotation.set(g,m*9),n.translation.set(p,m*3);continue}const N=new Float64Array(2),G=m*9,q=m*3,L=[];for(const[D,z]of B){const R=n.xyz[z*3],V=n.xyz[z*3+1],$=n.xyz[z*3+2],Y=n.rotation[G]*R+n.rotation[G+1]*V+n.rotation[G+2]*$+n.translation[q],W=n.rotation[G+3]*R+n.rotation[G+4]*V+n.rotation[G+5]*$+n.translation[q+1],X=n.rotation[G+6]*R+n.rotation[G+7]*V+n.rotation[G+8]*$+n.translation[q+2];if(!zt(n.cameraParams,x,n.cameraModel[x],Y,W,X,N,0))continue;const H=n.xy[(s[m]+D)*2],J=n.xy[(s[m]+D)*2+1],rn=Math.hypot(N[0]-H,N[1]-J);Number.isFinite(rn)&&rn<=o*1.5&&L.push([D,z])}if(L.length<12){n.rotation.set(g,m*9),n.translation.set(p,m*3);continue}n.registered[m]=1,n.component[m]=0,y+=1;for(const[D,z]of L)n.pointOf[s[m]+D]=z}return y}async function yo(n,e,t,o,r,s,c){const f=new Int32Array(e.numImages).fill(-1),i=[];for(let N=0;N<e.numImages;N++)e.registered[N]&&(f[N]=i.length,i.push(N));const l=i.length;if(l<2)return{updated:0,added:0};const a=new Float64Array(e.numImages),u=new Float64Array(e.numImages*3),d=new Float64Array(e.numImages),h=new Float64Array(e.numImages),g=new Float64Array(e.numImages),p=new Float64Array(e.numImages);for(let N=0;N<e.numImages;N++){const G=e.imageCamera[N],[q,L,D,z]=Vt(e.cameraParams,G,e.cameraModel[G]);a[N]=q,d[N]=q,h[N]=L,g[N]=D,p[N]=z;const R=N*9,V=N*3;u[N*3]=-(e.rotation[R]*e.translation[V]+e.rotation[R+3]*e.translation[V+1]+e.rotation[R+6]*e.translation[V+2]),u[N*3+1]=-(e.rotation[R+1]*e.translation[V]+e.rotation[R+4]*e.translation[V+1]+e.rotation[R+7]*e.translation[V+2]),u[N*3+2]=-(e.rotation[R+2]*e.translation[V]+e.rotation[R+5]*e.translation[V+1]+e.rotation[R+8]*e.translation[V+2])}const y=Fi(t,o,a,e.rotation,u,e.registered,r*2,void 0,.35);if(y.length===0)return{updated:0,added:0};const m=new Float64Array(2),b=(N,G,q)=>{const L=e.imageCamera[N],D=(G-g[N])/d[N],z=(q-p[N])/h[N];return Uo(e.cameraParams,L,e.cameraModel[L],D,z,m,0)?[m[0],m[1]]:null},B=Ei(t,y,a,e.registered,8e4,b);if(B.numTracks===0)return{updated:0,added:0};const w=new Uint32Array(B.numObs);for(let N=0;N<B.numObs;N++)w[N]=f[B.obsImg[N]];const P={...B,obsImg:w},A=new Float64Array(l*9),S=new Float64Array(l*3),E=new Float32Array(l*4);for(let N=0;N<l;N++){const G=i[N],q=G*9,L=G*3;A.set(e.rotation.subarray(q,q+9),N*9),S[N*3]=-(e.rotation[q]*e.translation[L]+e.rotation[q+3]*e.translation[L+1]+e.rotation[q+6]*e.translation[L+2]),S[N*3+1]=-(e.rotation[q+1]*e.translation[L]+e.rotation[q+4]*e.translation[L+1]+e.rotation[q+7]*e.translation[L+2]),S[N*3+2]=-(e.rotation[q+2]*e.translation[L]+e.rotation[q+5]*e.translation[L+1]+e.rotation[q+8]*e.translation[L+2]),E[N*4]=d[G],E[N*4+1]=h[G],E[N*4+2]=g[G],E[N*4+3]=p[G]}const T=await ki(n,l,A,S,E,P,r,s);if(!T)return{updated:0,added:0};const C=new Float64Array(2),O=[],x=[],M=[],I=new Map,k=new Map;for(let N=0;N<e.numKeypoints;N++){const G=e.pointOf[N];if(G<0||!e.alive[G])continue;const q=e.imageOf[N];let L=I.get(G);L?(L.add(q),k.get(G).push(N)):(L=new Set([q]),I.set(G,L),k.set(G,[N]))}const U=N=>{const G=k.get(N);if(!G){e.alive[N]=0;return}const q=[];for(let L=0;L<G.length;L++){const D=G[L];e.pointOf[D]===N&&q.push(D)}if(q.length<2){e.alive[N]=0;for(let L=0;L<q.length;L++)e.pointOf[q[L]]=-1;k.delete(N),I.delete(N)}else k.set(N,q)},v=new Int32Array(e.numImages);let _=0,j=0,F=0;for(let N=0;N<B.numTracks;N++){if(!(T[N*4+3]>=0))continue;const G=T[N*4],q=T[N*4+1],L=T[N*4+2];if(!Number.isFinite(G)||!Number.isFinite(q)||!Number.isFinite(L))continue;const D=B.trackPtr[N],z=B.trackPtr[N+1],R=[],V=new Set;let $=0,Y=0,W=0,X=0,H=0;for(let J=D;J<z;J++){const rn=B.obsImg[J],K=B.obsKp[J],on=e.imageOffset[rn]+K,tn=rn*9,sn=rn*3,bn=e.rotation[tn]*G+e.rotation[tn+1]*q+e.rotation[tn+2]*L+e.translation[sn],Sn=e.rotation[tn+3]*G+e.rotation[tn+4]*q+e.rotation[tn+5]*L+e.translation[sn+1],In=e.rotation[tn+6]*G+e.rotation[tn+7]*q+e.rotation[tn+8]*L+e.translation[sn+2],Q=e.imageCamera[rn];if(!zt(e.cameraParams,Q,e.cameraModel[Q],bn,Sn,In,C,0))continue;const Z=Math.hypot(C[0]-e.xy[on*2],C[1]-e.xy[on*2+1]);if(!Number.isFinite(Z)||Z>r)continue;Z>H&&(H=Z),R.push(J);const nn=e.pointOf[on];nn>=0&&e.alive[nn]&&V.add(nn);const fn=t[rn].rgb;fn&&K*3+2<fn.length&&($+=fn[K*3],Y+=fn[K*3+1],W+=fn[K*3+2],X+=1)}if(!(R.length<2))if(V.size>0){let J=-1,rn=-1;for(const In of V){const Q=k.get(In)?.length??0;Q>rn&&(rn=Q,J=In)}const K=e.xyz[J*3],on=e.xyz[J*3+1],tn=e.xyz[J*3+2];let sn=I.get(J);sn||(sn=new Set,I.set(J,sn));let bn=k.get(J);bn||(bn=[],k.set(J,bn));let Sn=0;for(const In of V){if(In===J||!e.alive[In])continue;const Q=k.get(In);if(!Q)continue;const Z=I.get(In),nn=Q.slice(),fn=[];for(let xn=0;xn<nn.length;xn++){const Gn=nn[xn];if(e.pointOf[Gn]!==In)continue;const Vn=e.imageOf[Gn];if(sn.has(Vn)){fn.push(Gn);continue}const ue=Vn*9,Se=Vn*3,Hn=e.rotation[ue]*K+e.rotation[ue+1]*on+e.rotation[ue+2]*tn+e.translation[Se],Ze=e.rotation[ue+3]*K+e.rotation[ue+4]*on+e.rotation[ue+5]*tn+e.translation[Se+1],Ee=e.rotation[ue+6]*K+e.rotation[ue+7]*on+e.rotation[ue+8]*tn+e.translation[Se+2],Re=e.imageCamera[Vn];if(!zt(e.cameraParams,Re,e.cameraModel[Re],Hn,Ze,Ee,C,0)){fn.push(Gn);continue}const _n=Math.hypot(C[0]-e.xy[Gn*2],C[1]-e.xy[Gn*2+1]);if(!Number.isFinite(_n)||_n>r){fn.push(Gn);continue}e.pointOf[Gn]=J,sn.add(Vn),bn.push(Gn),Z?.delete(Vn),Sn+=1}k.set(In,fn),U(In)}for(let In=0;In<R.length;In++){const Q=R[In],Z=B.obsImg[Q],nn=e.imageOffset[Z]+B.obsKp[Q];if(e.pointOf[nn]>=0||sn.has(Z))continue;const fn=Z*9,xn=Z*3,Gn=e.rotation[fn]*K+e.rotation[fn+1]*on+e.rotation[fn+2]*tn+e.translation[xn],Vn=e.rotation[fn+3]*K+e.rotation[fn+4]*on+e.rotation[fn+5]*tn+e.translation[xn+1],ue=e.rotation[fn+6]*K+e.rotation[fn+7]*on+e.rotation[fn+8]*tn+e.translation[xn+2],Se=e.imageCamera[Z];if(!zt(e.cameraParams,Se,e.cameraModel[Se],Gn,Vn,ue,C,0))continue;const Hn=Math.hypot(C[0]-e.xy[nn*2],C[1]-e.xy[nn*2+1]);!Number.isFinite(Hn)||Hn>r||(e.pointOf[nn]=J,sn.add(Z),bn.push(nn),Sn+=1)}Sn>0&&(j+=1)}else{if(c)if(R.length>=3){if(H>c.maxMultiViewReprojPx)continue}else{const tn=B.obsImg[R[0]],sn=B.obsImg[R[1]],bn=G-u[tn*3],Sn=q-u[tn*3+1],In=L-u[tn*3+2],Q=G-u[sn*3],Z=q-u[sn*3+1],nn=L-u[sn*3+2],fn=Math.hypot(bn,Sn,In)*Math.hypot(Q,Z,nn),xn=Math.cos(c.minTwoViewDeg*Math.PI/180);if(!(fn>1e-12)||(bn*Q+Sn*Z+In*nn)/fn>xn)continue}_+=1;const J=e.pointCount+F,rn=new Set,K=[];let on=0;for(let tn=0;tn<R.length;tn++){const sn=R[tn],bn=B.obsImg[sn],Sn=e.imageOffset[bn]+B.obsKp[sn];e.pointOf[Sn]>=0||v[bn]===_||(v[bn]=_,e.pointOf[Sn]=J,rn.add(bn),K.push(Sn),on+=1)}if(on<2){for(let tn=0;tn<R.length;tn++){const sn=R[tn],bn=e.imageOffset[B.obsImg[sn]]+B.obsKp[sn];e.pointOf[bn]===J&&(e.pointOf[bn]=-1)}continue}I.set(J,rn),k.set(J,K),O.push(G,q,L),X>0?(x.push(Math.round($/X),Math.round(Y/X),Math.round(W/X)),M.push(1)):(x.push(180,180,180),M.push(0)),F+=1}}if(F>0){const N=e.pointCount,G=N+F,q=new Float64Array(G*3);q.set(e.xyz,0),q.set(O,N*3);const L=new Uint8Array(G*3);L.set(e.rgb,0),L.set(x,N*3);const D=new Uint8Array(G);D.set(e.hasColor,0),D.set(M,N);const z=new Uint8Array(G);z.set(e.alive,0),z.fill(1,N),e.xyz=q,e.rgb=L,e.hasColor=D,e.alive=z,e.pointCount=G}return{updated:j,added:F}}const Mu=145,Cu=12e5,Eu=12;async function Qr(n,e,t,o){let r=0;for(let c=0;c<e.numImages;c++)e.registered[c]&&(r+=1);if(r<=Mu){const f=Ic(e,o.includeImages)>Cu&&o.maxObsPerPoint===void 0?{...o,maxObsPerPoint:Eu}:o;return Ka(e,t,f)}return await yc(n,e,t,o)??Ka(e,t,o)}async function _u(n,e,t,o){return Ti(n,e,t,o,!0)}async function Ti(n,e,t,o,r){const s=wu(e),c={},f={rotAvgIters:o?.rotAvgIters??Zr.rotAvgIters,epipolarIters:o?.epipolarIters??Zr.epipolarIters,minTriangAngleDeg:o?.minTriangAngleDeg??Zr.minTriangAngleDeg,maxReprojPx:o?.maxReprojPx??Zr.maxReprojPx*s,focalSearch:o?.focalSearch??Zr.focalSearch,lensModel:o?.lensModel??"radial",cameraGrouping:o?.cameraGrouping??"auto",progressiveCameraModel:o?.progressiveCameraModel??!0},i=f.progressiveCameraModel&&(f.lensModel==="opencv"||f.lensModel==="full_opencv")?"radial":f.lensModel,l=ni(i),a=o?.onLog??(()=>{}),u=o?.onProgress??(()=>{});if(!n)return Br("WebGPU device unavailable",{stageMs:c});if(e.length<3||t.length<2)return Br("Too few images or verified pairs for Global SfM",{stageMs:c});const d=()=>typeof performance<"u"?performance.now():Date.now();u(0,6,"FastMap G0: Relative pose graph & MST init");const h=d(),g=d(),p=f.focalSearch?au(e,t):1;c.g0Focal=d()-g;const y=new Float64Array(e.length);for(let ln=0;ln<e.length;ln++)y[ln]=ro(e[ln].focalPriorPx*p,e[ln].width,e[ln].height);const m=d(),{edges:b,componentImages:B,timing:w}=fu(e,t,y);c.g0Graph=d()-m,w&&(c.g0Pass1=w.pass1Ms,c.g0Pass2=w.pass2Ms,c.g0RepairCount=w.repairCount,c.g0Prune=w.pruneMs);const P=B.length;if(P<3||b.length<2)return c.g0=d()-h,Br(`Insufficient connected component (${P} images)`,{largestComponent:P,focalScale:p,stageMs:c});const A=d(),S=bu(e.length,b);c.g0Mst=d()-A,c.g0=d()-h,a(`[FastMap] G0 done in ${c.g0.toFixed(1)} ms — focalScale=${p.toFixed(3)}, comp=${P}/${e.length}, edges=${b.length}`);const E=S.componentImages.length,T=new Int32Array(e.length).fill(-1),C=new Int32Array(E);let O=1;T[S.anchorIdx]=0,C[0]=S.anchorIdx;for(const ln of S.componentImages)ln!==S.anchorIdx&&(T[ln]=O,C[O]=ln,O+=1);const x=new Float64Array(E*9),M=new Float64Array(E*3),I=new Float32Array(E*4);for(let ln=0;ln<E;ln++){const me=C[ln];x.set(S.rotations.subarray(me*9,me*9+9),ln*9),M.set(S.centers.subarray(me*3,me*3+3),ln*3),I[ln*4]=y[me],I[ln*4+1]=y[me],I[ln*4+2]=e[me].cx,I[ln*4+3]=e[me].cy}const k=[];for(const ln of b){const me=T[ln.idxA],Wn=T[ln.idxB];me<0||Wn<0||k.push({...ln,idxA:me,idxB:Wn})}u(1,6,"FastMap G1: GPU global rotation averaging");const U=d(),v=await _c(n,E,x,k,0,f.rotAvgIters);if(c.g1=d()-U,!v)return Br("GPU rotation averaging failed",{largestComponent:P,focalScale:p,stageMs:c});u(2,6,"FastMap G2: GPU epipolar alignment");const _=d(),j=96;let F=0,N=0;for(const ln of k){F+=Math.min(j,ln.inliers.length>>>1);const me=ln.parallaxDeg!==void 0?Math.max(.25,Math.min(1,ln.parallaxDeg/1.5)):1;N+=ln.weight*me}N=k.length>0?N/k.length:1;const G=N>1e-12?1/N:1,q=new Uint32Array(Math.max(4,F*4)),L=new Float32Array(Math.max(4,F*4)),D=new Float32Array(q.buffer);let z=0;for(const ln of k){const me=ln.inliers.length>>>1,Wn=Math.min(j,me);if(Wn===0)continue;const fe=ln.parallaxDeg!==void 0?Math.max(.25,Math.min(1,ln.parallaxDeg/1.5)):1,Ne=ln.weight*fe*G/Wn,rt=C[ln.idxA],lt=C[ln.idxB],jt=e[rt],Et=e[lt],wt=1/y[rt],Ke=1/y[lt];for(let Pt=0;Pt<Wn;Pt++){const Xt=Math.floor(Pt*me/Wn),Yt=ln.inliers[Xt*2],Pn=ln.inliers[Xt*2+1];q[z*4]=ln.idxA,q[z*4+1]=ln.idxB,D[z*4+2]=Ne,q[z*4+3]=0,L[z*4]=(jt.xy[Yt*2]-jt.cx)*wt,L[z*4+1]=(jt.xy[Yt*2+1]-jt.cy)*wt,L[z*4+2]=(Et.xy[Pn*2]-Et.cx)*Ke,L[z*4+3]=(Et.xy[Pn*2+1]-Et.cy)*Ke,z+=1}}const R=await Oc(n,E,v.rotations,M,k,q,L,0,f.epipolarIters);if(c.g2=d()-_,!R)return Br("GPU epipolar alignment failed",{largestComponent:P,focalScale:p,stageMs:c});u(3,6,"FastMap G3: GPU multi-view triangulation");const V=d(),$=new Float64Array(S.rotations),Y=new Float64Array(S.centers);for(let ln=0;ln<E;ln++){const me=C[ln];$.set(R.rotations.subarray(ln*9,ln*9+9),me*9),Y.set(R.centers.subarray(ln*3,ln*3+3),me*3)}const W=Fi(e,t,y,$,Y,S.registered,f.maxReprojPx*3,b),X=Ei(e,W,y,S.registered);if(X.numTracks===0)return c.g3=d()-V,Br("No valid feature tracks formed",{largestComponent:P,focalScale:p,stageMs:c});const H=new Uint32Array(X.numObs);for(let ln=0;ln<X.numObs;ln++)H[ln]=T[X.obsImg[ln]];const J={...X,obsImg:H},rn=await ki(n,E,R.rotations,R.centers,I,J,f.maxReprojPx*2,f.minTriangAngleDeg);if(c.g3=d()-V,!rn)return Br("GPU triangulation failed",{largestComponent:P,focalScale:p,stageMs:c});const{state:K,camMeta:on}=Su(e,y,$,Y,S.registered,X,rn,f.maxReprojPx,f.minTriangAngleDeg,l,f.cameraGrouping),tn=Zo(K,S.anchorIdx,f.maxReprojPx,12,f.maxReprojPx*1.5,{edges:b,maxCamEdgeRotDeg:25,checkSpatialOutliers:!1});tn>0&&a(`[FastMap] Demoted ${tn} weak initial cameras for PnP re-localization`);const sn=d();await vc().catch(()=>!1);let bn=0;(E<e.length||tn>0)&&(bn+=Qo(K,e,t,f.maxReprojPx,b)),c.rescue=d()-sn,bn>0&&a(`[FastMap] PnP rescued ${bn} additional images`),u(4,6,"FastMap G4: Bundle Adjustment polish");const Sn=d();let Q=S.anchorIdx;const Z=e.length<=40?3:6,nn=Math.max(f.minTriangAngleDeg,1.5),fn=Math.min(f.minTriangAngleDeg,1),xn=Math.min(f.maxReprojPx,3*s),Gn=$o(K,Q),Vn=d(),ue=await Qr(n,K,Gn,{refineFocalLength:!0,refinePrincipalPoint:!1,refineExtraParams:!1,maxIterations:20,functionTolerance:5e-5,gradientTolerance:1e-4});if(c.g4Ba1=d()-Vn,c.g4Ba1Iters=ue?.iterations??0,!ue)return c.g4=d()-Sn,Br("Bundle Adjustment polish failed",{largestComponent:P,focalScale:p,stageMs:c});Jr(K,f.maxReprojPx),ei(K,nn,fn);const Se=d();let Hn=0;const Ze=await yo(n,K,e,t,f.maxReprojPx,f.minTriangAngleDeg);Hn+=Ze.added;const Ee=go(K,Q,Z);Q=Ee.anchorIdx,Ee.demoted>0&&a(`[FastMap] Demoted ${Ee.demoted} disconnected post-BA1 camera(s) for PnP re-localization`);const Re=Zo(K,Q,f.maxReprojPx,12,f.maxReprojPx*.75,{edges:b,maxCamEdgeRotDeg:5,checkSpatialOutliers:!0});Re>0&&a(`[FastMap] Demoted ${Re} post-BA1 outlier cameras for PnP re-localization`);for(let ln=0;ln<3;ln++){const me=Qo(K,e,t,f.maxReprojPx,b);if(me>0){bn+=me,a(`[FastMap] Post-BA pass ${ln+1} PnP rescued ${me} images`);const Wn=await yo(n,K,e,t,f.maxReprojPx,f.minTriangAngleDeg);Hn+=Wn.added}else break}c.g4Retri=d()-Se;let _n=l!==yn.SIMPLE_PINHOLE;const ae=$o(K,Q);let Yn=null,pe=null,Jn=null,Cn=null;const je=new Float64Array(K.numCameras);if(_n){Yn=new Float64Array(K.rotation),pe=new Float64Array(K.translation),Jn=new Float64Array(K.cameraParams),Cn=new Float64Array(K.xyz);for(let ln=0;ln<K.numCameras;ln++)je[ln]=Vt(K.cameraParams,ln,K.cameraModel[ln])[0]}const Ae=d(),mt=await Qr(n,K,ae,{refineFocalLength:!0,refinePrincipalPoint:!1,refineExtraParams:_n,maxIterations:30,functionTolerance:5e-6,gradientTolerance:1e-5});c.g4Ba2=d()-Ae,c.g4Ba2Iters=mt?.iterations??0,_n&&(!mt||ku(K,je,.65))&&(Yn&&pe&&Jn&&Cn&&(K.rotation.set(Yn),K.translation.set(pe),K.cameraParams.set(Jn),K.xyz.set(Cn),K.raysDirty=!0),_n=!1,a("[FastMap] BA2 distortion/focal runaway detected — retrying without radial distortion refinement","warn"),await Qr(n,K,ae,{refineFocalLength:!0,refinePrincipalPoint:!1,refineExtraParams:!1,maxIterations:25,functionTolerance:1e-5,gradientTolerance:1e-4}));const Ft=[];if(f.progressiveCameraModel&&f.lensModel!=="pinhole"&&_n){const ln=d(),me=f.lensModel==="radial2"||f.lensModel==="opencv"||f.lensModel==="full_opencv"?ni(f.lensModel):void 0,Wn=await Bc(K,(fe,Ne)=>Qr(n,K,fe,Ne),ae,{maxModelKind:yn.OPENCV,allowPromoteFromPinhole:!1,forcePromoteUpTo:me,onLog:(fe,Ne)=>{Ft.push(fe),a(`[FastMap] ${fe}`,Ne)}});c.g4ProgCam=d()-ln,Wn.promotions.length>0&&(_n=!0)}else c.g4ProgCam=0;let Te=Jr(K,xn);const hn=ei(K,nn,fn),kt=d(),yt=await yo(n,K,e,t,xn,.75,{minTwoViewDeg:nn,maxMultiViewReprojPx:xn*.65});Hn+=yt.added,c.g4PostRetri=d()-kt;const qt=yt.added>Math.max(100,Math.floor(K.pointCount*.08)),ct=go(K,Q,Z);Q=ct.anchorIdx,ct.demoted>0&&a(`[FastMap] Demoted ${ct.demoted} disconnected post-BA2 camera(s)`);const Qe=Zo(K,Q,xn,8,xn,{edges:b,maxCamEdgeRotDeg:5,checkSpatialOutliers:!0});Qe>0&&a(`[FastMap] Dropped ${Qe} under-constrained/outlier cameras after final BA`);const pt=Jo(K,Q,Z);if(Q=pt.anchorIdx,pt.demoted>0&&a(`[FastMap] Detached ${pt.demoted} camera(s) lacking 3+-view scale lock to primary component`),ct.demoted>0||Qe>0||pt.demoted>0){const ln=Qo(K,e,t,f.maxReprojPx,b);if(ln>0){bn+=ln,a(`[FastMap] Post-BA2 rescue re-localized ${ln} camera(s)`);const me=await yo(n,K,e,t,xn,f.minTriangAngleDeg);Hn+=me.added}}let ut=0;for(let ln=0;ln<K.numImages;ln++)K.registered[ln]&&(ut+=1);if((ct.demoted>0||Qe>0||pt.demoted>0||qt||hn>Math.max(50,Math.floor(K.pointCount*.05)))&&ut>=3){const ln=d(),me=$o(K,Q),Wn=ct.demoted>0||Qe>0||pt.demoted>0?15:8;await Qr(n,K,me,{refineFocalLength:!0,refinePrincipalPoint:!1,refineExtraParams:_n,maxIterations:Wn,functionTolerance:1e-5,gradientTolerance:1e-4}),c.g4Ba3=d()-ln,Te=Jr(K,xn);const fe=go(K,Q,Z);Q=fe.anchorIdx;const Ne=Jo(K,Q,Z);Q=Ne.anchorIdx,(fe.demoted>0||Ne.demoted>0)&&(Te=Jr(K,xn))}else yt.added>0||hn>0||ct.demoted>0||Qe>0||pt.demoted>0?(c.g4Ba3=0,Te=Jr(K,xn)):c.g4Ba3=0;c.g4=d()-Sn,u(5,6,"FastMap: Quality gate & packing");const _e=go(K,Q,Z),tt=Jo(K,_e.anchorIdx,Z),bt=Iu(K,b),ht=Au(K,e),De=vu(K,on),It=[];let it=0;if(r){const ln=new Int32Array(e.length).fill(-1),me=[];for(let Wn=0;Wn<e.length;Wn++)K.registered[Wn]||(ln[Wn]=me.length,me.push(Wn));if(me.length>=6){const Wn=[];for(const Ne of t){const rt=ln[Ne.idxA],lt=ln[Ne.idxB];rt>=0&&lt>=0&&rt!==lt&&Wn.push({idxA:rt,idxB:lt,pair:Ne})}const fe=mu(me.length,Wn).filter(Ne=>Ne.length>=6);for(let Ne=0;Ne<Math.min(4,fe.length);Ne++){const rt=fe[Ne],lt=new Int32Array(me.length).fill(-1),jt=[];for(let Ke=0;Ke<rt.length;Ke++){const Pt=me[rt[Ke]];lt[rt[Ke]]=Ke,jt.push(e[Pt])}const Et=[];for(const Ke of Wn){const Pt=lt[Ke.idxA],Xt=lt[Ke.idxB];Pt>=0&&Xt>=0&&Pt!==Xt&&Et.push({...Ke.pair,idxA:Pt,idxB:Xt})}if(Et.length<3)continue;const wt=await Ti(n,jt,Et,{...f,onLog:void 0,onProgress:void 0},!1);wt.accepted&&wt.result.cameras.length>=6&&(it+=wt.result.cameras.length,It.push({name:`Component ${It.length+2}`,cameras:wt.result.cameras,points:wt.result.points,componentImageUuids:jt.map(Ke=>Ke.uuid),summary:wt.result.summary}))}}}const Zn={registered:ht.registeredCount,largestComponent:P,points3D:ht.points.vcount.length,medianReprojPx:Te.medianPx,meanReprojPx:Te.meanPx,focalScale:p,stageMs:c},Mt=new Uint8Array(K.numCameras);for(let ln=0;ln<K.numImages;ln++)K.registered[ln]&&(Mt[K.imageCamera[ln]]=1);let Nt=!1;for(let ln=0;ln<K.numCameras;ln++)if(Mt[ln]&&Fr(K.cameraParams,ln,K.cameraModel[ln],K.cameraWidth[ln],K.cameraHeight[ln],.25,5,.75)){Nt=!0;break}const Ct=xu({registered:Zn.registered,largestComponent:Zn.largestComponent,totalImages:e.length,totalRegisteredWithSecondary:Zn.registered+it,points3D:Zn.points3D,medianReprojPx:Zn.medianReprojPx,meanReprojPx:Zn.meanReprojPx,allFinite:Te.allFinite,covisComponents:_e.components.length,medianEdgeRotErrDeg:bt.medianEdgeRotErrDeg,edgeAgreementFrac:bt.edgeAgreementFrac,checkedEdges:bt.checkedEdges,reprojScaleFactor:s,multiViewScaleComponents:tt.multiCamComponents,hasBogusIntrinsics:Nt,wideBaselineChecked:bt.wideBaselineChecked,baselineAgreementFrac:bt.baselineAgreementFrac});if(!Ct.accepted)return a(`[FastMap] Rejected: ${Ct.reason}`,"warn"),{accepted:!1,rejectReason:Ct.reason,result:_i(Ct.reason??"Quality gate failed"),stats:Zn};const Le=It.length>0?`, +${It.length} secondary (${it} cams, ${Zn.registered+it}/${e.length} total)`:"";return a(`[FastMap] Accepted: ${Zn.registered}/${e.length} cams (${K.numCameras} shared), ${Zn.points3D} pts (+${Hn} retri, -${hn} low-par), median=${Zn.medianReprojPx.toFixed(2)}px, mean=${Zn.meanReprojPx.toFixed(2)}px, edgeMed=${bt.medianEdgeRotErrDeg.toFixed(2)}°${Le}`),{accepted:!0,result:{status:"done",cameras:ht.cameras,points:ht.points,summary:{solver:"fastmap-gpu",finalReprojMean:Zn.meanReprojPx,finalReprojMedian:Zn.medianReprojPx,registered:Zn.registered,largestComponent:Zn.largestComponent,uniqueCameras:K.numCameras,points3D:Zn.points3D,focalScale:p,rescued:bn,retriAdded:Hn,...De.length>0?{selfCalDistortion:De}:{},...Ft.length>0?{progCamLogs:Ft}:{},stageMs:c},secondaryModels:It},stats:Zn}}var Ou=`// Batched PROSAC Fundamental-Matrix RANSAC geometric verification.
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
`;function Ru(n){return n instanceof Error?n.message:String(n)}function Fu(n){const e=n.length,t=new Uint32Array(e*2),o=new Float32Array(e);for(let r=0;r<e;r++){const s=n[r];t[r*2]=s.ia,t[r*2+1]=s.ib,o[r]=s.dist}return{pairs:t,distances:o,count:e}}const Tu=new Float32Array(1);new Uint32Array(Tu.buffer);function Uu(n,e,t){const r=(m,b)=>Math.abs(m)<33554432&&Math.abs(b)<33554432?m*67108864+b:`${m},${b}`,s=new Set,c=new Set;let f=1/0,i=1/0,l=-1/0,a=-1/0,u=1/0,d=1/0,h=-1/0,g=-1/0,p=0;const y=Math.min(n.length>>>1,e.length>>>1,t.length);for(let m=0;m<y;m++){if(t[m]<=.5)continue;const b=n[m*2],B=n[m*2+1],w=e[m*2],P=e[m*2+1];p+=1,s.add(r(Math.round(b),Math.round(B))),c.add(r(Math.round(w),Math.round(P))),b<f&&(f=b),B<i&&(i=B),b>l&&(l=b),B>a&&(a=B),w<u&&(u=w),P<d&&(d=P),w>h&&(h=w),P>g&&(g=P)}return{count:p,uniqueA:s.size,uniqueB:c.size,extentA:p>0?Math.hypot(l-f,a-i):0,extentB:p>0?Math.hypot(h-u,g-d):0}}const Ui=256,Gu=4,Gi=1369948382,Ni=2,Nu=16,ju=32,Du=8,Lu=16,zu=3,Vr=zu*4,Vu=16,qu=8,ji=1e-18,Yu=1e30;function Wu(n){let e=n>>>0;return()=>{e=e+1831565813>>>0;let t=Math.imul(e^e>>>15,1|e);return t=t+Math.imul(t^t>>>7,61|t)^t,((t^t>>>14)>>>0)/4294967296}}function ti(n,e,t){if(e<8||n.length<e*2)return null;let o=0,r=0;for(let i=0;i<e;i++){const l=n[i*2],a=n[i*2+1];if(!Number.isFinite(l)||!Number.isFinite(a))return null;o+=l,r+=a}o/=e,r/=e;let s=0;for(let i=0;i<e;i++){const l=n[i*2]-o,a=n[i*2+1]-r;s+=Math.hypot(l,a)}if(s/=e,!Number.isFinite(s)||s<1e-12)return null;const c=Math.SQRT2/s,f=new Float64Array(e*2);for(let i=0;i<e;i++)f[i*2]=(n[i*2]-o)*c,f[i*2+1]=(n[i*2+1]-r)*c;return{s:c,tx:-c*o,ty:-c*r,coords:f}}function ri(n,e,t,o){if(t<8)return null;let r=0,s=0;for(let i=0;i<t;i++){const l=e[i],a=n[l*2],u=n[l*2+1];if(!Number.isFinite(a)||!Number.isFinite(u))return null;r+=a,s+=u}r/=t,s/=t;let c=0;for(let i=0;i<t;i++){const l=e[i];c+=Math.hypot(n[l*2]-r,n[l*2+1]-s)}if(c/=t,!Number.isFinite(c)||c<1e-12)return null;const f=Math.SQRT2/c;for(let i=0;i<t;i++){const l=e[i];o[i*2]=(n[l*2]-r)*f,o[i*2+1]=(n[l*2+1]-s)*f}return{s:f,tx:-f*r,ty:-f*s,coords:o}}function Di(n,e){for(let t=0;t<9;t++){const o=e[t];if(o===0)continue;const r=t*9,s=n[r+t];if(s===0){n[r+t]=o;for(let l=t+1;l<9;l++)n[r+l]=e[l],e[l]=0;e[t]=0;return}const c=Math.hypot(s,o),f=s/c,i=o/c;n[r+t]=c,e[t]=0;for(let l=t+1;l<9;l++){const a=n[r+l],u=e[l];n[r+l]=f*a+i*u,e[l]=-i*a+f*u}}}function Li(n,e,t,o,r=30){e.fill(0);for(let s=0;s<o;s++)e[s*o+s]=1;for(let s=0;s<r;s++){let c=!0;for(let f=0;f<o-1;f++)for(let i=f+1;i<o;i++){let l=0,a=0,u=0;for(let m=0;m<t;m++){const b=m*o,B=n[b+f],w=n[b+i];l+=B*B,a+=w*w,u+=B*w}const d=Math.sqrt(l*a);if(d===0||Math.abs(u)<=1e-14*d)continue;c=!1;const h=(a-l)/(2*u),g=(h>=0?1:-1)/(Math.abs(h)+Math.hypot(1,h)),p=1/Math.hypot(1,g),y=p*g;for(let m=0;m<t;m++){const b=m*o,B=n[b+f],w=n[b+i];n[b+f]=p*B-y*w,n[b+i]=y*B+p*w}for(let m=0;m<o;m++){const b=m*o,B=e[b+f],w=e[b+i];e[b+f]=p*B-y*w,e[b+i]=y*B+p*w}}if(c)break}}function zi(){return{R:new Float64Array(81),V9:new Float64Array(81),row:new Float64Array(9),fNorm:new Float64Array(9),B3:new Float64Array(9),V3:new Float64Array(9)}}function Vi(n,e,t,o){const{fNorm:r,B3:s,V3:c}=n;let f=0;for(let G=0;G<9;G++){const q=Math.abs(r[G]);q>f&&(f=q)}if(!Number.isFinite(f)||f<1e-18)return!1;const i=1/f;for(let G=0;G<9;G++)s[G]=r[G]*i;Li(s,c,3,3,24);const l=s[0]*s[0]+s[3]*s[3]+s[6]*s[6],a=s[1]*s[1]+s[4]*s[4]+s[7]*s[7],u=s[2]*s[2]+s[5]*s[5]+s[8]*s[8];let d=0,h=1,g=2,p=l,y=a,m=u;if(y>p&&([d,h]=[h,d],[p,y]=[y,p]),m>y&&([h,g]=[g,h],[y,m]=[m,y]),y>p&&([d,h]=[h,d],[p,y]=[y,p]),p<1e-24||y<1e-24*p)return!1;for(let G=0;G<3;G++){const q=s[G*3+d],L=s[G*3+h];for(let D=0;D<3;D++)r[G*3+D]=q*c[D*3+d]+L*c[D*3+h]}const b=e.s,B=e.tx,w=e.ty,P=t.s,A=t.tx,S=t.ty,E=r[0]*b,T=r[1]*b,C=r[0]*B+r[1]*w+r[2],O=r[3]*b,x=r[4]*b,M=r[3]*B+r[4]*w+r[5],I=r[6]*b,k=r[7]*b,U=r[6]*B+r[7]*w+r[8];o[0]=P*E,o[1]=P*T,o[2]=P*C,o[3]=P*O,o[4]=P*x,o[5]=P*M,o[6]=A*E+S*O+I,o[7]=A*T+S*x+k,o[8]=A*C+S*M+U;let v=0,_=0,j=0;for(let G=0;G<9;G++){const q=o[G];if(!Number.isFinite(q))return!1;v+=q*q;const L=Math.abs(q);L>j&&(j=L,_=q)}const F=Math.sqrt(v);if(!Number.isFinite(F)||F<1e-18)return!1;const N=(_<0?-1:1)/F;for(let G=0;G<9;G++)o[G]*=N;return!0}function qi(n,e,t,o){const{R:r,V9:s,fNorm:c}=n;let f=0;for(let u=0;u<81;u++){const d=Math.abs(r[u]);d>f&&(f=d)}if(!Number.isFinite(f)||f<1e-18)return!1;const i=1/f;for(let u=0;u<81;u++)r[u]*=i;Li(r,s,9,9,30);let l=0,a=1/0;for(let u=0;u<9;u++){let d=0;for(let h=0;h<9;h++){const g=r[h*9+u];d+=g*g}d<a&&(a=d,l=u)}for(let u=0;u<9;u++)c[u]=s[u*9+l];return Vi(n,e,t,o)}const or=new Float64Array(72),Gr=new Int32Array(9),bo=new Float64Array(9);function Ku(n,e){for(let r=0;r<9;r++)Gr[r]=r;for(let r=0;r<8;r++){let s=r,c=r,f=0;for(let a=r;a<8;a++){const u=a*9;for(let d=r;d<9;d++){const h=Math.abs(n[u+d]);h>f&&(f=h,s=a,c=d)}}if(!(f>1e-12)||!Number.isFinite(f))return!1;if(s!==r){const a=r*9,u=s*9;for(let d=r;d<9;d++){const h=n[a+d];n[a+d]=n[u+d],n[u+d]=h}}if(c!==r){for(let u=0;u<8;u++){const d=u*9,h=n[d+r];n[d+r]=n[d+c],n[d+c]=h}const a=Gr[r];Gr[r]=Gr[c],Gr[c]=a}const i=r*9,l=n[i+r];for(let a=r+1;a<8;a++){const u=a*9,d=n[u+r]/l;if(d!==0){n[u+r]=0;for(let h=r+1;h<9;h++)n[u+h]-=d*n[i+h]}}}bo[8]=1;for(let r=7;r>=0;r--){const s=r*9;let c=0;for(let i=r+1;i<9;i++)c+=n[s+i]*bo[i];const f=-c/n[s+r];if(!Number.isFinite(f))return!1;bo[r]=f}let t=0;for(let r=0;r<9;r++){const s=bo[r];e[Gr[r]]=s,t+=s*s}if(!(t>0)||!Number.isFinite(t))return!1;const o=1/Math.sqrt(t);for(let r=0;r<9;r++)e[r]*=o;return!0}function Hu(n,e,t,o,r){const s=n.coords,c=e.coords;for(let l=0;l<8;l++){const a=t[l]*2,u=s[a],d=s[a+1],h=c[a],g=c[a+1],p=l*9;or[p+0]=h*u,or[p+1]=h*d,or[p+2]=h,or[p+3]=g*u,or[p+4]=g*d,or[p+5]=g,or[p+6]=u,or[p+7]=d,or[p+8]=1}if(Ku(or,o.fNorm))return Vi(o,n,e,r);const{R:f,row:i}=o;f.fill(0);for(let l=0;l<8;l++){const a=t[l]*2,u=s[a],d=s[a+1],h=c[a],g=c[a+1];i[0]=h*u,i[1]=h*d,i[2]=h,i[3]=g*u,i[4]=g*d,i[5]=g,i[6]=u,i[7]=d,i[8]=1,Di(f,i)}return qi(o,n,e,r)}function Xu(n,e,t,o,r){const s=Math.max(0,r?.hypCount??Ui);if(t<8||s===0||n.length<t*2||e.length<t*2)return{hyps:new Float32Array(0),count:0};const c=ti(n,t),f=ti(e,t);if(!c||!f)return{hyps:new Float32Array(0),count:0};const i=o!=null&&o.length>=t,l=Wu(r?.seed??Gi),a=zi(),u=new Int32Array(8),d=new Float64Array(9),h=new Float32Array(s*Vr),g=Math.max(1,Math.floor(s*.65)),p=t===8?1:s*4;let y=0;for(let m=0;m<p&&y<s;m++){const b=i&&m<g&&t>8,B=m/g,w=b?Math.min(t,8+Math.max(m,Math.floor((t-8)*B*B))):t;let P=0;if(b&&w<t){const T=o[w-1];T<t&&(u[0]=T,P=1)}const A=b&&w<t?w-1:w;let S=0;for(;P<8&&S<64;){S++;const T=Math.floor(l()*A),C=i?o[T]:T;if(C>=t)continue;let O=!1;const x=n[C*2],M=n[C*2+1],I=e[C*2],k=e[C*2+1];for(let U=0;U<P;U++){const v=u[U];if(v===C){O=!0;break}const _=Math.abs(n[v*2]-x)+Math.abs(n[v*2+1]-M),j=Math.abs(e[v*2]-I)+Math.abs(e[v*2+1]-k);if(_<1e-6||j<1e-6){O=!0;break}}O||(u[P++]=C)}if(P<8||!Hu(c,f,u,a,d))continue;const E=y*Vr;h[E+0]=d[0],h[E+1]=d[1],h[E+2]=d[2],h[E+3]=0,h[E+4]=d[3],h[E+5]=d[4],h[E+6]=d[5],h[E+7]=0,h[E+8]=d[6],h[E+9]=d[7],h[E+10]=d[8],h[E+11]=0,y++}return{hyps:y===s?h:h.subarray(0,y*Vr),count:y}}function $u(n,e,t,o){return n>t||n===t&&e<o}const Jt={cap:0,e2A:new Float64Array(0),denomA:new Float64Array(0),e2B:new Float64Array(0),denomB:new Float64Array(0),inlierIndices:new Int32Array(0),inlierWeights:new Float64Array(0),subNormA:new Float64Array(0),subNormB:new Float64Array(0),bestF:new Float64Array(9),candidateF:new Float64Array(9),solver:zi()};function Zu(n){if(Jt.cap<n){const e=Math.max(n,Math.ceil(Jt.cap*1.5),256);Jt.cap=e,Jt.e2A=new Float64Array(e),Jt.denomA=new Float64Array(e),Jt.e2B=new Float64Array(e),Jt.denomB=new Float64Array(e),Jt.inlierIndices=new Int32Array(e),Jt.inlierWeights=new Float64Array(e),Jt.subNormA=new Float64Array(e*2),Jt.subNormB=new Float64Array(e*2)}return Jt}function oi(n,e,t,o,r,s,c){const f=n[0],i=n[1],l=n[2],a=n[3],u=n[4],d=n[5],h=n[6],g=n[7],p=n[8];let y=0,m=0;for(let b=0;b<o;b++){const B=e[b*2],w=e[b*2+1],P=t[b*2],A=t[b*2+1],S=f*B+i*w+l,E=a*B+u*w+d,T=h*B+g*w+p,C=f*P+a*A+h,O=i*P+u*A+g,x=S*S+E*E+C*C+O*O;if(c[b]=x,!(x>ji)){s[b]=Yu,m+=r;continue}const M=P*S+A*E+T,I=M*M/x;s[b]=I,I<=r?(y++,m+=I):m+=r}return{inlierCount:y,truncCost:m}}function Ju(n){return[[n[0],n[1],n[2]],[n[3],n[4],n[5]],[n[6],n[7],n[8]]]}function Qu(n,e,t,o,r,s=Ni){if(t<8||n.length<t*2||e.length<t*2||o.length<9)return null;const c=Zu(t);let f=c.bestF,i=c.candidateF;for(let E=0;E<9;E++){const T=o[E];if(!Number.isFinite(T))return null;f[E]=T}let l=c.e2A,a=c.denomA,u=c.e2B,d=c.denomB,h=oi(f,n,e,t,r,l,a);if(h.inlierCount<8)return null;const{solver:g,inlierIndices:p,inlierWeights:y,subNormA:m,subNormB:b}=c,B=1/r;for(let E=0;E<s;E++){let T=0;for(let k=0;k<t;k++){const U=a[k];if(!(U>ji))continue;const v=l[k];if(v<=r){const _=1-v*B;if(_<=1e-4)continue;p[T]=k,y[T]=_/Math.sqrt(U),T++}}if(T<8)break;const C=ri(n,p,T,m),O=ri(e,p,T,b);if(!C||!O)break;const{R:x,row:M}=g;x.fill(0);for(let k=0;k<T;k++){const U=y[k],v=m[k*2],_=m[k*2+1],j=b[k*2],F=b[k*2+1];M[0]=U*j*v,M[1]=U*j*_,M[2]=U*j,M[3]=U*F*v,M[4]=U*F*_,M[5]=U*F,M[6]=U*v,M[7]=U*_,M[8]=U,Di(x,M)}if(!qi(g,C,O,i))break;const I=oi(i,n,e,t,r,u,d);if($u(I.inlierCount,I.truncCost,h.inlierCount,h.truncCost)){const k=f;f=i,i=k;const U=l;l=u,u=U;const v=a;a=d,d=v,h=I}else break}const w=new Float32Array(t);let P=0;for(let E=0;E<t;E++)l[E]<=r&&(w[E]=1,P++);if(P<8)return null;const A=Uu(n.subarray(0,t*2),e.subarray(0,t*2),w),S=f.slice();return{F:Ju(S),fFlat:S,inlierMask:w,inlierCount:P,truncCost:h.truncCost,spread:A}}function no(n,e,t){if(n>=e)return n;let o=Math.max(n,t);for(;o<e;)o=Math.ceil(o*1.5);return o+15&-16}function nl(n){const e=n.createShaderModule({label:"PROSAC F-RANSAC verify",code:Ou}),t=n.createBindGroupLayout({label:"gpuVerify.scoreBgl",entries:[{binding:0,visibility:GPUShaderStage.COMPUTE,buffer:{type:"uniform"}},{binding:1,visibility:GPUShaderStage.COMPUTE,buffer:{type:"read-only-storage"}},{binding:2,visibility:GPUShaderStage.COMPUTE,buffer:{type:"read-only-storage"}},{binding:3,visibility:GPUShaderStage.COMPUTE,buffer:{type:"read-only-storage"}},{binding:4,visibility:GPUShaderStage.COMPUTE,buffer:{type:"storage"}}]}),o=n.createBindGroupLayout({label:"gpuVerify.emptyBgl",entries:[]}),r=n.createBindGroupLayout({label:"gpuVerify.pickBgl",entries:[{binding:0,visibility:GPUShaderStage.COMPUTE,buffer:{type:"uniform"}},{binding:1,visibility:GPUShaderStage.COMPUTE,buffer:{type:"read-only-storage"}},{binding:2,visibility:GPUShaderStage.COMPUTE,buffer:{type:"read-only-storage"}},{binding:3,visibility:GPUShaderStage.COMPUTE,buffer:{type:"storage"}}]}),s=n.createComputePipeline({label:"gpuVerify.scoreFundamentalBatch",layout:n.createPipelineLayout({bindGroupLayouts:[t]}),compute:{module:e,entryPoint:"scoreFundamentalBatch"}}),c=n.createComputePipeline({label:"gpuVerify.pickBestHypothesis",layout:n.createPipelineLayout({bindGroupLayouts:[o,r]}),compute:{module:e,entryPoint:"pickBestHypothesis"}}),f=n.createBindGroup({label:"gpuVerify.emptyBg",layout:o,entries:[]}),i=n.createBuffer({label:"gpuVerify.params",size:Lu,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});let l=null,a=null,u=null,d=null,h=null,g=null,p=0,y=0,m=0,b=0,B=0,w=null,P=null,A=!1,S=Promise.resolve();const E=()=>{i.destroy(),l?.destroy(),a?.destroy(),u?.destroy(),d?.destroy(),h?.destroy(),g?.destroy(),l=null,a=null,u=null,d=null,h=null,g=null,w=null,P=null},T=(O,x,M,I,k)=>{let U=!w||!P;O>p&&(l?.destroy(),p=no(p,O,256),l=n.createBuffer({label:"gpuVerify.pairMeta",size:p,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST}),U=!0),x>y&&(a?.destroy(),y=no(y,x,65536),a=n.createBuffer({label:"gpuVerify.ptsAB",size:y,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST}),U=!0),M>m&&(u?.destroy(),m=no(m,M,98304),u=n.createBuffer({label:"gpuVerify.hyps",size:m,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST}),U=!0),I>b&&(d?.destroy(),b=no(b,I,16384),d=n.createBuffer({label:"gpuVerify.scores",size:b,usage:GPUBufferUsage.STORAGE}),U=!0),k>B&&(h?.destroy(),g?.destroy(),B=no(B,k,256),h=n.createBuffer({label:"gpuVerify.bestOut",size:B,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC}),g=n.createBuffer({label:"gpuVerify.readback",size:B,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST}),U=!0),U&&l&&a&&u&&d&&h&&(w=n.createBindGroup({label:"gpuVerify.scoreBg",layout:t,entries:[{binding:0,resource:{buffer:i}},{binding:1,resource:{buffer:l}},{binding:2,resource:{buffer:a}},{binding:3,resource:{buffer:u}},{binding:4,resource:{buffer:d}}]}),P=n.createBindGroup({label:"gpuVerify.pickBg",layout:r,entries:[{binding:0,resource:{buffer:i}},{binding:1,resource:{buffer:l}},{binding:2,resource:{buffer:d}},{binding:3,resource:{buffer:h}}]}))},C=async O=>{if(A)throw new Error("GpuVerifier has been disposed.");const x=new Array(O.length).fill(null);if(O.length===0)return x;const M=[];let I=0,k=0,U=0;for(let W=0;W<O.length;W++){const X=O[W],H=X.count??Math.min(X.ptsA.length>>>1,X.ptsB.length>>>1);if(H<Nu||X.ptsA.length<H*2||X.ptsB.length<H*2)continue;const J=X.ransacThreshPx??Gu,rn=J*J,K=Xu(X.ptsA,X.ptsB,H,X.order,{hypCount:X.hypCount??Ui,seed:X.seed??Gi});K.count<=0||(M.push({inputIndex:W,ptsA:X.ptsA,ptsB:X.ptsB,count:H,threshSq:rn,loRansacIters:X.loRansacIters??Ni,hyps:K.hyps,hypCount:K.count,ptOffset:I,hypOffset:k}),I+=H,k+=K.count,K.count>U&&(U=K.count))}if(M.length===0)return x;const v=M.length,_=new Uint32Array([v,U,0,0]),j=new ArrayBuffer(v*ju),F=new Uint32Array(j),N=new Float32Array(j),G=new Float32Array(I*4),q=new Float32Array(k*Vr);for(let W=0;W<v;W++){const X=M[W],H=W*Du;F[H+0]=X.ptOffset,F[H+1]=X.count,F[H+2]=X.hypOffset,F[H+3]=X.hypCount,N[H+4]=X.threshSq,N[H+5]=0,N[H+6]=0,N[H+7]=0;let J=X.ptOffset*4;const{ptsA:rn,ptsB:K,count:on}=X;for(let tn=0;tn<on;tn++)G[J++]=rn[tn*2],G[J++]=rn[tn*2+1],G[J++]=K[tn*2],G[J++]=K[tn*2+1];q.set(X.hyps,X.hypOffset*Vr)}const L=v*Vu;T(j.byteLength,G.byteLength,q.byteLength,k*qu,L),n.queue.writeBuffer(i,0,_),n.queue.writeBuffer(l,0,j),n.queue.writeBuffer(a,0,G),n.queue.writeBuffer(u,0,q);const D=n.createCommandEncoder({label:"gpuVerify.batch"}),z=D.beginComputePass({label:"gpuVerify.scorePass"});z.setPipeline(s),z.setBindGroup(0,w),z.dispatchWorkgroups(U,v,1),z.end();const R=D.beginComputePass({label:"gpuVerify.pickPass"});R.setPipeline(c),R.setBindGroup(0,f),R.setBindGroup(1,P),R.dispatchWorkgroups(v,1,1),R.end(),D.copyBufferToBuffer(h,0,g,0,L),n.queue.submit([D.finish()]);const V=g;await V.mapAsync(GPUMapMode.READ,0,L);let $;try{$=new Uint32Array(V.getMappedRange(0,L).slice(0))}finally{V.unmap()}const Y=new Float64Array(9);for(let W=0;W<v;W++){const X=M[W],H=$[W*4];if($[W*4+1]<8||H>=X.hypCount)continue;const rn=H*Vr;Y[0]=X.hyps[rn+0],Y[1]=X.hyps[rn+1],Y[2]=X.hyps[rn+2],Y[3]=X.hyps[rn+4],Y[4]=X.hyps[rn+5],Y[5]=X.hyps[rn+6],Y[6]=X.hyps[rn+8],Y[7]=X.hyps[rn+9],Y[8]=X.hyps[rn+10];const K=Qu(X.ptsA,X.ptsB,X.count,Y,X.threshSq,X.loRansacIters);K&&(x[X.inputIndex]={F:K.F,inlierMask:K.inlierMask,inlierCount:K.inlierCount,hInlierCount:null,spread:K.spread,truncCost:K.truncCost})}return x};return{verifyBatch(O){const x=S.then(async()=>{if(A)throw new Error("GpuVerifier has been disposed.");return C(O)});return S=x.then(()=>{},()=>{}),x},dispose(){A||(A=!0,S.finally(E))}}}const{beginGpuMatchRun:el,endGpuMatchRun:tl,matchDescriptorsGpu:rl}=yi,Ar=yi;let Pr=null,Sr=null,ar=null;function ol(){const n=Ar.getActiveMatchDevice?.()??null;if(!n)return Promise.resolve(null);if(ar&&ar.device===n)return ar.promise;ar?.runner?.dispose();const e={device:n,promise:Promise.resolve(null),runner:null};return e.promise=Ts(n).then(t=>ar!==e?(t?.dispose(),null):(e.runner=t,t)).catch(()=>(ar===e&&(ar=null),null)),ar=e,e.promise}function ho(){const n=Ar.getActiveMatchDevice?.()??null;if(!n)return null;if(Pr&&Pr.device===n)return Pr.runner;Pr?.runner.dispose();const e=Hs(n);return e?(Pr={device:n,runner:e},e):(Pr=null,null)}function al(){const n=Ar.getActiveMatchDevice?.()??null;if(!n)return null;if(Sr&&Sr.device===n)return Sr.verifier;Sr?.verifier.dispose();const e=nl(n);return e?(Sr={device:n,verifier:e},e):(Sr=null,null)}function il(){Pr?.runner.dispose(),Pr=null,Sr?.verifier.dispose(),Sr=null,ar?.runner?.dispose(),ar=null}const et=self;et.onmessage=n=>{sl(n.data)};async function sl(n){if(n)try{if(n.type==="begin"){const e=await el({runId:n.runId,cacheBudgetBytes:n.cacheBudgetBytes}),t={id:n.id,ok:!0,type:"begin",result:e};et.postMessage(t);return}if(n.type==="upload"){const e=Ar.uploadGpuDescriptors;if(!e)throw new Error("uploadGpuDescriptors is not available in websfm-core/gpu-match.");const t=await e({runId:n.runId,id:n.key,desc:n.desc,dim:n.dim}),o={id:n.id,ok:!0,type:"upload",result:t};et.postMessage(o);return}if(n.type==="matchBatch"){const e=Ar.matchDescriptorBatchGpu;if(!e)throw new Error("matchDescriptorBatchGpu is not available in websfm-core/gpu-match.");const t=await e({runId:n.runId,pairs:n.pairs}),o=new Set;for(const s of t.results)s&&(s.pairs.buffer instanceof ArrayBuffer&&o.add(s.pairs.buffer),s.distances.buffer instanceof ArrayBuffer&&o.add(s.distances.buffer));const r={id:n.id,ok:!0,type:"matchBatch",needs:t.needs,results:t.results};et.postMessage(r,o.size>0?[...o]:void 0);return}if(n.type==="match"){const e=await rl({runId:n.runId,idA:n.idA,idB:n.idB,descA:n.descA,descB:n.descB,dim:n.dim,ratioThreshold:n.ratioThreshold,crossCheck:n.crossCheck});if("needs"in e){const c={id:n.id,ok:!0,type:"match",needs:e.needs};et.postMessage(c);return}const{pairs:t,distances:o,count:r}=Fu(e.matches),s={id:n.id,ok:!0,type:"match",pairs:t,distances:o,count:r};et.postMessage(s,[t.buffer,o.buffer]);return}if(n.type==="vladEncodeBatch"){const e=ho();if(!e){et.postMessage({id:n.id,ok:!0,type:"vladEncodeBatch",vectors:null});return}const t=await e.encodeBatch(n.images,n.codebook,n.dim,n.words),o=t.buffer instanceof ArrayBuffer?[t.buffer]:void 0;et.postMessage({id:n.id,ok:!0,type:"vladEncodeBatch",vectors:t},o);return}if(n.type==="vladEncodeResidentBatch"){const e=ho(),t=Ar.getCachedGpuDescriptorEntry;if(!e||!t){et.postMessage({id:n.id,ok:!0,type:"vladEncodeResidentBatch",vectors:null});return}const o=n.ids.map(c=>{const f=t({runId:n.runId,id:c});return!f||!f.isU8||f.dim!==n.dim||f.n<=0?null:{descBuf:f.descBuf,count:f.n,isU8:f.isU8}}),r=await e.encodeResidentBatch(o,n.codebook,n.dim,n.words),s=new Set;for(const c of r)c&&c.buffer instanceof ArrayBuffer&&s.add(c.buffer);et.postMessage({id:n.id,ok:!0,type:"vladEncodeResidentBatch",vectors:r},s.size>0?[...s]:void 0);return}if(n.type==="runGlobalSfm"){const e=Ar.getActiveMatchDevice?.()??null;if(!e){et.postMessage({id:n.id,ok:!0,type:"runGlobalSfm",result:null});return}const t=await _u(e,n.images,n.pairs,n.options),o=new Set,r=t.result.points;for(const s of[r.pos,r.col,r.colorMask,r.vcount,r.vcam,r.vkp,r.vx,r.vy])s&&s.buffer instanceof ArrayBuffer&&o.add(s.buffer);et.postMessage({id:n.id,ok:!0,type:"runGlobalSfm",result:t},o.size>0?[...o]:void 0);return}if(n.type==="vladTopK"){const e=ho();if(!e){et.postMessage({id:n.id,ok:!0,type:"vladTopK",result:null});return}const t=await e.topK(n.vectors,n.count,n.dim,n.k),o=new Set;t.index.buffer instanceof ArrayBuffer&&o.add(t.index.buffer),t.score.buffer instanceof ArrayBuffer&&o.add(t.score.buffer),et.postMessage({id:n.id,ok:!0,type:"vladTopK",result:t},o.size>0?[...o]:void 0);return}if(n.type==="vladTrainCodebook"){const e=ho();if(!e){et.postMessage({id:n.id,ok:!0,type:"vladTrainCodebook",result:null});return}const t=await e.trainCodebook(n.samples,n.dim,n.words,n.iterations,n.seed),o=t?.codebook.buffer instanceof ArrayBuffer?[t.codebook.buffer]:void 0;et.postMessage({id:n.id,ok:!0,type:"vladTrainCodebook",result:t},o);return}if(n.type==="verifyBatch"){const e=al();if(!e){et.postMessage({id:n.id,ok:!0,type:"verifyBatch",results:null});return}const t=await e.verifyBatch(n.pairs),o=new Set;for(const r of t)r?.inlierMask.buffer instanceof ArrayBuffer&&o.add(r.inlierMask.buffer);et.postMessage({id:n.id,ok:!0,type:"verifyBatch",results:t},o.size>0?[...o]:void 0);return}if(n.type==="detectGpu"){const e=await ol();if(!e){n.bitmap?.close(),et.postMessage({id:n.id,ok:!0,type:"detectGpu",result:null});return}const t=n.bitmap??await createImageBitmap(n.blob);let o=null;try{o=await e.detect(t,{maxImageSize:n.maxImageSize,contrastThreshold:n.contrastThreshold,maxKeypoints:n.maxKeypoints,maxOrientations:n.maxOrientations,faintRetry:n.faintRetry,prewarmTarget:n.prewarmTarget})}finally{t.close()}if(!o){et.postMessage({id:n.id,ok:!0,type:"detectGpu",result:null});return}let r=!1;const s=Ar.registerGpuDescriptorsDirect;if(s&&o.count>0)try{r=!!(await s({runId:n.runId,id:n.uuid,descU32Buf:o.descU32Buf,n:o.count,dim:128})).ok,r||o.descU32Buf.destroy()}catch{o.descU32Buf.destroy()}else o.descU32Buf.destroy();const c={width:o.width,height:o.height,detectScale:o.detectScale,count:o.count,xyScaleRespAngle:o.xyScaleRespAngle,rgb:o.rgb,descriptorsU8:o.descriptorsU8,ms:o.ms,cachedOnGpu:r,...o.prewarmRgba&&o.prewarmWidth&&o.prewarmHeight?{prewarmRgba:o.prewarmRgba,prewarmWidth:o.prewarmWidth,prewarmHeight:o.prewarmHeight}:{}},f=new Set;c.xyScaleRespAngle.buffer instanceof ArrayBuffer&&f.add(c.xyScaleRespAngle.buffer),c.rgb.buffer instanceof ArrayBuffer&&f.add(c.rgb.buffer),c.descriptorsU8.buffer instanceof ArrayBuffer&&f.add(c.descriptorsU8.buffer),c.prewarmRgba?.buffer instanceof ArrayBuffer&&f.add(c.prewarmRgba.buffer),et.postMessage({id:n.id,ok:!0,type:"detectGpu",result:c},f.size>0?[...f]:void 0);return}if(n.type==="end"){il(),tl({runId:n.runId});const e={id:n.id,ok:!0,type:"end"};et.postMessage(e)}}catch(e){const t={id:n.id,ok:!1,error:Ru(e)};et.postMessage(t)}}
