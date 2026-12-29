let Fr=null,Mr=null,qa=[];function Mi(){return Mr?`; device lost (${Mr.reason||"unknown"}${Mr.message?`: ${Mr.message}`:""})`:""}async function ir(n=250){return Mr||await new Promise(e=>(qa.push(e),setTimeout(e,n))),Mi()}function Ei(){return typeof navigator<"u"&&!!navigator.gpu}const _i=3e4;let to=0;function Oi({now:n=Date.now}={}){return Ei()?(Fr&&to&&n()-to>=_i&&(Fr=null),Fr||(to=0,Fr=Ti().then(e=>(e||(to=n()),e))),Fr):Promise.resolve(null)}async function Ti(){try{const n=await navigator.gpu.requestAdapter({powerPreference:"high-performance"});if(!n)return null;const e={};for(const i of["maxBufferSize","maxStorageBufferBindingSize","maxTextureDimension2D"]){const l=n.limits?.[i];typeof l=="number"&&(e[i]=l)}const t=[];n.features?.has?.("subgroups")&&t.push("subgroups"),n.features?.has?.("shader-f16")&&t.push("shader-f16");let o;try{o=await n.requestDevice(t.length?{requiredLimits:e,requiredFeatures:t}:{requiredLimits:e})}catch(i){if(!t.length)throw i;console.warn?.("WebGPU optional features rejected; retrying without optional features",i),o=await n.requestDevice({requiredLimits:e})}Mr=null;const r={device:o,adapter:n,info:{},limits:o.limits,isFallback:!!n.isFallbackAdapter,lossInfo:null,hasDp4a:!!navigator.gpu?.wgslLanguageFeatures?.has?.("packed_4x8_integer_dot_product"),hasSubgroups:!!o.features?.has?.("subgroups"),hasF16:!!o.features?.has?.("shader-f16")};o.lost.then(i=>{if(r.lossInfo=i??{reason:"unknown",message:"WebGPU device lost without details"},i?.reason!=="destroyed"){Mr=r.lossInfo;for(const l of qa.splice(0))l()}i?.reason!=="destroyed"&&(Fr=null)});let c={};try{c=n.info??(n.requestAdapterInfo?await n.requestAdapterInfo():{})}catch{}return r.info=c,r}catch(n){return console.warn?.("WebGPU device acquisition failed",n),null}}const Va=4*2**20;function Ri(n){return n instanceof Uint8Array?n:ArrayBuffer.isView(n)?new Uint8Array(n.buffer,n.byteOffset,n.byteLength):new Uint8Array(n)}function ro(n,e,t,o=0,r=Va){const c=Ri(t);if(!c.byteLength)return 0;const i=Math.max(4,Math.floor(r/4)*4);let l=0;for(let s=0;s<c.byteLength;s+=i){const u=Math.min(i,c.byteLength-s);if(u%4===0)n.queue.writeBuffer(e,o+s,c,s,u);else{const a=new Uint8Array(Math.ceil(u/4)*4);a.set(c.subarray(s,s+u)),n.queue.writeBuffer(e,o+s,a,0,a.byteLength)}n.queue.submit([]),l++}return l}var Fi=`// Brute-force descriptor nearest neighbours (WebGPU backend of crates/matching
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
`,ca=`// Exact integer DP4A (\`dot4U8Packed\`) brute-force descriptor matcher for stored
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
`,Ui=`enable f16;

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
`;const ua=34028234663852886e22,or=Math.fround;function Gi(n,e){const t=Math.floor(n.length/e),o=new Float32Array(t);for(let r=0;r<t;r++){let c=0;const i=r*e;for(let l=0;l<e;l++)c=or(c+or(n[i+l]*n[i+l]));o[r]=c}return o}function la(n,e,t){const o=n.best.length,r=new Uint8Array(o),c=new Float32Array(o);for(let i=0;i<o;i++){const l=Math.max(0,or(e[i]+n.s1[i])),s=Math.max(0,or(e[i]+n.s2[i]));l<or(t*s)&&(r[i]=1,c[i]=or(Math.sqrt(l)))}return{ok:r,dist:c}}function ji({rows:n,cols:e,normsA:t,normsB:o,ratioThreshold:r,crossCheck:c}){const i=or(or(r)*or(r)),l=la(n,t,i);let s=null;if(c){if(!e)throw new Error("selectMatches: crossCheck needs column top-2");s=la(e,o,i)}const u=[];for(let a=0;a<n.best.length;a++){if(!l.ok[a])continue;const f=n.best[a];s&&!(s.ok[f]&&e.best[f]===a)||u.push({ia:a,ib:f,dist:l.dist[a]})}return{matches:u,count:u.length}}const Ya=512;function Di(n){if(!(n instanceof Uint8Array))return n;const e=new Float32Array(n.length),t=1/Ya;for(let o=0;o<n.length;o++)e[o]=n[o]*t;return e}const Wa=Object.freeze({tileA:64,tileB:64,workgroup:"16×16",microTile:"4×4",kChunk:16}),go=2**33,fa=16,Xe=16,Wt=256,eo=256,Ni=8,Er=1/(512*512),da=2147483647,Io=256,pa=16,Wo=4096,Li=2,Ur=16,Gr=Wo*Xe,yo=Ur+Gr,zi=`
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
`,ma=new WeakMap;async function qi(n){const{device:e}=n,t=ma.get(e);if(t)return{pipes:t,err:null};e.pushErrorScope("validation");const o=e.createShaderModule({code:Fi}),r={nn2:e.createComputePipeline({layout:"auto",compute:{module:o,entryPoint:"nn2Tile"}}),nn2U8:e.createComputePipeline({layout:"auto",compute:{module:o,entryPoint:"nn2TileU8"}}),unpackU8:e.createComputePipeline({layout:"auto",compute:{module:o,entryPoint:"unpackU8A"}}),reduce:e.createComputePipeline({layout:"auto",compute:{module:o,entryPoint:"colReduce"}}),selectF32:e.createComputePipeline({layout:"auto",compute:{module:o,entryPoint:"selectMutualMatchesF32"}}),computeNormsU8:null,dp4a:null,dp4aSg:null,reduceInt:null,selectInt:null,nn2F16:null},c=await e.popErrorScope();if(c)return{pipes:null,err:c.message};if(n.hasDp4a){e.pushErrorScope("validation");try{const l=e.createShaderModule({code:ca}),s=e.createComputePipeline({layout:"auto",compute:{module:l,entryPoint:"computeNormsU8"}}),u=e.createComputePipeline({layout:"auto",compute:{module:l,entryPoint:"nn2TileDp4a"}}),a=e.createComputePipeline({layout:"auto",compute:{module:l,entryPoint:"colReduceInt"}}),f=e.createComputePipeline({layout:"auto",compute:{module:l,entryPoint:"selectMutualMatches"}}),d=await e.popErrorScope();d?console.warn?.("DP4A shader validation failed; falling back to F16/FP32",d.message):(r.computeNormsU8=s,r.dp4a=u,r.reduceInt=a,r.selectInt=f)}catch(l){await e.popErrorScope().catch(()=>{}),console.warn?.("DP4A pipeline creation failed; falling back to F16/FP32",l)}}const i=n.info?.subgroupMinSize??n.limits?.minSubgroupSize??0;if(r.dp4a&&n.hasSubgroups&&typeof i=="number"&&i>=16){e.pushErrorScope("validation");try{const l=`enable subgroups;
${ca}
${zi}`,s=e.createShaderModule({code:l}),u=e.createComputePipeline({layout:"auto",compute:{module:s,entryPoint:"nn2TileDp4aSg"}}),a=await e.popErrorScope();a?console.warn?.("Subgroup DP4A pipeline failed; using portable DP4A",a.message):r.dp4aSg=u}catch(l){await e.popErrorScope().catch(()=>{}),console.warn?.("Subgroup DP4A pipeline creation failed; using portable DP4A",l)}}if(!r.dp4a&&n.hasF16){e.pushErrorScope("validation");try{const l=e.createShaderModule({code:Ui}),s=e.createComputePipeline({layout:"auto",compute:{module:l,entryPoint:"nn2TileF16"}}),u=await e.popErrorScope();u?console.warn?.("F16 shader validation failed; falling back to FP32",u.message):r.nn2F16=s}catch(l){await e.popErrorScope().catch(()=>{}),console.warn?.("F16 pipeline creation failed; falling back to FP32",l)}}return ma.set(e,r),{pipes:r,err:null}}function Vi(){const n=Array.from({length:Ni},()=>({rowOut:null,rowCap:0,colPart:null,partCap:0,colOut:null,colCap:0,readBuf:null,readCap:0,paramBuf:null,paramCap:0,dead:!1}));return{slots:n,free:[...n],waiters:[]}}function Ka(n){n.rowOut&&n.rowOut.destroy(),n.colPart&&n.colPart.destroy(),n.colOut&&n.colOut.destroy(),n.readBuf&&n.readBuf.destroy(),n.paramBuf&&n.paramBuf.destroy(),n.rowOut=null,n.rowCap=0,n.colPart=null,n.partCap=0,n.colOut=null,n.colCap=0,n.readBuf=null,n.readCap=0,n.paramBuf=null,n.paramCap=0}function Yi(){return{rowOut:null,rowCap:0,colPart:null,partCap:0,colOut:null,colCap:0,paramBuf:null,paramCap:0,selectParamBuf:null,selectParamCap:0,headerBuf:null,headerCap:0,compactBuf:null,compactCap:0,stagingBuf:null,stagingCap:0}}function Xa(n){n&&(n.rowOut&&n.rowOut.destroy(),n.colPart&&n.colPart.destroy(),n.colOut&&n.colOut.destroy(),n.paramBuf&&n.paramBuf.destroy(),n.selectParamBuf&&n.selectParamBuf.destroy(),n.headerBuf&&n.headerBuf.destroy(),n.compactBuf&&n.compactBuf.destroy(),n.stagingBuf&&n.stagingBuf.destroy(),n.rowOut=null,n.rowCap=0,n.colPart=null,n.partCap=0,n.colOut=null,n.colCap=0,n.paramBuf=null,n.paramCap=0,n.selectParamBuf=null,n.selectParamCap=0,n.headerBuf=null,n.headerCap=0,n.compactBuf=null,n.compactCap=0,n.stagingBuf=null,n.stagingCap=0)}function Wi(){const n=Array.from({length:Li},()=>Yi());return{slots:n,free:[...n],waiters:[]}}function Ki(n){const e=n.batchScratchPool;return e.free.length>0?e.free.pop():new Promise(t=>e.waiters.push(t))}function Xi(n,e){if(!e||!n.batchScratchPool)return;const t=n.batchScratchPool;t.waiters.length>0?t.waiters.shift()(e):t.free.push(e)}function Hi(n){const e=n.scratchPool;return e.free.length>0?e.free.pop():new Promise(t=>e.waiters.push(t))}function Co(n,e){e.dead&&(Ka(e),e.dead=!1);const t=n.scratchPool;t.waiters.length>0?t.waiters.shift()(e):t.free.push(e)}function Ko(n,e){return n instanceof Uint8Array&&(n.byteLength&3)===0&&(e&3)===0}function $i(n,e){const t=Math.floor(n.length/e),o=new Float32Array(t);for(let r=0;r<t;r++){let c=0;const i=r*e;for(let l=0;l<e;l++){const s=n[i+l];c+=s*s}o[r]=c*Er}return o}let lt=null;function Zi(){return{calls:0,uploads:0,uploadBytes:0,hits:0,misses:0,evictions:0,peakBytes:0,gpuMs:0,selectMs:0}}function Ji(n){const e=n.info??{};return`${[...new Set([e.vendor,e.architecture||e.description].filter(Boolean))].join(" ")||"unknown adapter"}${n.isFallback?" [software adapter]":""}`}async function Qi({runId:n,cacheBudgetBytes:e}){const t=await Oi();if(!t)return{ok:!1,reason:"no WebGPU adapter"};const{device:o}=t,{pipes:r,err:c}=await qi(t);if(c||!r)return{ok:!1,reason:`shader/pipeline: ${c}`};lt&&Ha(lt);const i=o.limits,l=Math.max(16*2**20,Math.min(e,i.maxBufferSize??1/0));return lt={runId:n,device:o,state:t,pipes:r,entries:new Map,bytes:0,budgetBytes:l,stats:Zi(),seq:0,settledSeq:0,stagedBytes:0,gate:null,scratchPool:Vi(),batchScratchPool:Wi(),normParamBuf:null},{ok:!0,adapter:Ji(t),budgetBytes:l,geometry:Wa,macPerDispatch:go,capabilities:{dp4a:!!r.dp4a,subgroups:!!r.dp4aSg,f16:!!r.nn2F16},limits:{maxStorageBufferBindingSize:i.maxStorageBufferBindingSize,maxComputeWorkgroupStorageSize:i.maxComputeWorkgroupStorageSize}}}function ns(){return lt?.device??null}function es({runId:n,id:e}){const t=lt;if(!t||t.runId!==n||e==null)return null;const o=t.entries.get(e);return!o||o.evicted||o.destroyed||!o.buf?null:{descBuf:o.buf,n:o.n,isU8:!!o.isU8,dim:o.dim}}function ts({runId:n}){if(!lt||lt.runId!==n)return null;const e={...lt.stats,cachedAtEnd:lt.entries.size};return Ha(lt),lt=null,e}function Ha(n){for(const e of n.entries.values())e.evicted=!0,Nr(e);if(n.entries.clear(),n.bytes=0,n.scratchPool){for(const e of n.scratchPool.slots)Ka(e);for(n.scratchPool.free.length=0;n.scratchPool.waiters.length>0;)n.scratchPool.waiters.shift()(null)}if(n.batchScratchPool){for(const e of n.batchScratchPool.slots)Xa(e);for(n.batchScratchPool.free.length=0;n.batchScratchPool.waiters.length>0;)n.batchScratchPool.waiters.shift()(null)}n.normParamBuf&&(n.normParamBuf.destroy(),n.normParamBuf=null)}function $a(n){n.destroyed||(n.destroyed=!0,n.buf.destroy(),n.normBuf.destroy())}function bo(n){n&&n.refs++}function ho(n){n&&(n.refs--,n.refs<=0&&(n.evicted||n.ephemeral)&&$a(n))}function Nr(n){n.refs<=0&&$a(n)}function rs(n,e,t,o,{ephemeral:r=!1}={}){const{device:c,pipes:i}=n,l=Ko(e,t),s=!!(l&&i.dp4a&&i.computeNormsU8&&t<=Io),u=Math.floor(e.length/t),a=u*t,f=Math.max(Xe,l?a:a*4),d=Math.max(Xe,u*4),x=GPUBufferUsage;c.pushErrorScope("out-of-memory"),c.pushErrorScope("validation");let g,p,b=null;try{g=c.createBuffer({size:f,usage:x.STORAGE|x.COPY_DST}),p=c.createBuffer({size:d,usage:x.STORAGE|x.COPY_DST|(s?x.COPY_SRC:0)}),s&&u>0&&(b=c.createBuffer({size:32,usage:x.UNIFORM|x.COPY_DST}))}finally{const y=c.popErrorScope(),B=c.popErrorScope();o&&o.push(y,B)}let m=null;if(l){if(u){const y=e.subarray(0,a);n.seq+=ro(c,g,y),n.stagedBytes+=y.byteLength}if(s){if(u>0){n.normParamBuf||(n.normParamBuf=c.createBuffer({size:32,usage:x.UNIFORM|x.COPY_DST}));const y=t/4,B=new Uint32Array([u,0,y,0,0,0,0,0]);c.queue.writeBuffer(n.normParamBuf,0,B),n.stagedBytes+=B.byteLength;const h=c.createBindGroup({layout:i.computeNormsU8.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:n.normParamBuf,offset:0,size:32}},{binding:1,resource:{buffer:g}},{binding:7,resource:{buffer:p}}]}),P=c.createCommandEncoder(),S=P.beginComputePass();S.setPipeline(i.computeNormsU8),S.setBindGroup(0,h),S.dispatchWorkgroups(Math.ceil(u/64)),S.end(),c.queue.submit([P.finish()]),n.seq++}b&&(b.destroy(),b=null)}else m=$i(e,t),u&&(n.seq+=ro(c,p,m),n.stagedBytes+=m.byteLength)}else{const y=Di(e);if(u){const B=y.subarray(0,a);n.seq+=ro(c,g,B),n.stagedBytes+=B.byteLength}m=Gi(y,t),u&&(n.seq+=ro(c,p,m),n.stagedBytes+=m.byteLength)}return{buf:g,normBuf:p,norms:m,n:u,dim:t,isU8:l,normIsU32:s,bytes:f+d,refs:0,evicted:!1,ephemeral:r,destroyed:!1}}function Jt(n,e,t){return e!=null&&n.entries.get(e)?.dim===t}function jr(n,e,t,o){return!Jt(n,e,o)&&!t}function _r(n,e,t,o){if(Jt(n,e,o)||!t)return 0;const r=Math.floor(t.length/o);return Ko(t,o)?!!(n.pipes.dp4a&&n.pipes.computeNormsU8&&o<=Io)?r*o+32:r*(o+4):r*(o+1)*4}function os(n,e,t,o,r,c){let i=_r(n,e,t,c);return e!=null&&o===e&&t||(i+=_r(n,o,r,c)),i}async function Xo(n,e){const{device:t}=n;let o=e();for(;n.gate||o>0&&o+n.stagedBytes>Va;){if(n.gate){if(await n.gate,lt!==n)throw new Error("GPU match run ended (call beginGpuMatchRun)");o=e();continue}let r;n.gate=new Promise(c=>r=c);try{if(n.seq>n.settledSeq||n.stagedBytes>0){const c=n.seq;await t.queue.onSubmittedWorkDone().catch(()=>{}),c>n.settledSeq&&(n.settledSeq=c),n.settledSeq===n.seq&&(n.stagedBytes=0)}}finally{n.gate=null,r()}if(lt!==n)throw new Error("GPU match run ended (call beginGpuMatchRun)");break}}function ar(n,e,t,o,r,c){if(e!=null&&n.entries.has(e)){const s=n.entries.get(e);if(s.dim===o)return n.entries.delete(e),n.entries.set(e,s),n.stats.hits++,{entry:s,ephemeral:!1};n.entries.delete(e),n.bytes-=s.bytes,s.evicted=!0,Nr(s)}if(!t)return n.stats.misses++,{miss:!0};const i=e==null,l=rs(n,t,o,c,{ephemeral:i});if(n.stats.uploads++,n.stats.uploadBytes+=l.bytes,i)return{entry:l,ephemeral:!0};for(const[s,u]of n.entries){if(n.bytes+l.bytes<=n.budgetBytes)break;r.has(s)||(n.entries.delete(s),n.bytes-=u.bytes,u.evicted=!0,Nr(u),n.stats.evictions++)}return n.entries.set(e,l),n.bytes+=l.bytes,n.stats.peakBytes=Math.max(n.stats.peakBytes,n.bytes),{entry:l,ephemeral:!1}}function jt(n,e){const t=e!=null?n.entries.get(e):null;t&&(n.entries.delete(e),n.bytes-=t.bytes,t.evicted=!0,Nr(t))}function Ho(n,e,t){if(!(e>0)||e%fa!==0)throw new Error(`descriptor width ${e} is not a multiple of ${fa} — GPU kernel needs it`);const o=n.device.limits,r=Math.min(o.maxStorageBufferBindingSize??1/0,o.maxBufferSize??1/0);for(const c of t){if(!c)continue;const i=Ko(c,e)?1:4,l=Math.floor(c.length/e)*e*i;if(l>r)throw new Error(`descriptor buffer ${Math.round(l/2**20)} MB exceeds GPU binding limit ${Math.round(r/2**20)} MB`)}return r}async function wo(n,e){const t=e.n,o=Math.max(Xe,t*4),r=GPUBufferUsage,c=n.createBuffer({size:o,usage:r.STORAGE|r.COPY_DST});if(t===0)return c;if(e.norms)return n.queue.writeBuffer(c,0,e.norms),c;const i=t*4,l=n.createBuffer({size:i,usage:r.COPY_DST|r.MAP_READ}),s=n.createCommandEncoder();s.copyBufferToBuffer(e.normBuf,0,l,0,i);const u=s.finish();n.queue.submit([u]);try{await l.mapAsync(GPUMapMode.READ,0,i);const a=new Uint32Array(l.getMappedRange(0,i)),f=new Float32Array(t);for(let d=0;d<t;d++)f[d]=a[d]*Er;e.norms=f,n.queue.writeBuffer(c,0,f)}finally{l.unmap(),l.destroy()}return c}async function as({runId:n,id:e,desc:t,dim:o}){const r=lt;if(!r||r.runId!==n)throw new Error("GPU match run not started (call beginGpuMatchRun)");if(e==null)return{ok:!1,reason:"missing cache id"};if(Ho(r,o,[t]),Jt(r,e,o)){const u=r.entries.get(e);return r.entries.delete(e),r.entries.set(e,u),r.stats.hits++,{ok:!0,n:u.n,dim:o,bytes:u.bytes,isU8:u.isU8,cached:!0}}if(!t)return{ok:!1,reason:"missing descriptors"};if(await Xo(r,()=>_r(r,e,t,o)),Jt(r,e,o)){const u=r.entries.get(e);return r.entries.delete(e),r.entries.set(e,u),r.stats.hits++,{ok:!0,n:u.n,dim:o,bytes:u.bytes,isU8:u.isU8,cached:!0}}const c=[],l=ar(r,e,t,o,new Set([e]),c);if(c.length>0){const a=(await Promise.all(c)).find(Boolean);if(a)throw jt(r,e),new Error(`GPU descriptor upload failed: ${a.message??a}${await ir()}`)}const s=l.entry;return{ok:!0,n:s.n,dim:o,bytes:s.bytes,isU8:s.isU8,cached:!0}}async function is({runId:n,id:e,descU32Buf:t,n:o,dim:r}){const c=lt;if(!c||c.runId!==n)throw new Error("GPU match run not started (call beginGpuMatchRun)");if(e==null||!t)return{ok:!1,reason:"missing cache id or buffer"};const{device:i,pipes:l}=c;if(!!!(l.dp4a&&l.computeNormsU8&&r<=Io))return{ok:!1,reason:"DP4A norm kernel unavailable"};const u=Math.max(0,Math.floor(o)),a=Math.max(Xe,u*r),f=Math.max(Xe,u*4),d=GPUBufferUsage,x=i.createBuffer({size:f,usage:d.STORAGE|d.COPY_DST|d.COPY_SRC});if(u>0){c.normParamBuf||(c.normParamBuf=i.createBuffer({size:32,usage:d.UNIFORM|d.COPY_DST}));const b=r/4;i.queue.writeBuffer(c.normParamBuf,0,new Uint32Array([u,0,b,0,0,0,0,0]));const m=i.createBindGroup({layout:l.computeNormsU8.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:c.normParamBuf,offset:0,size:32}},{binding:1,resource:{buffer:t}},{binding:7,resource:{buffer:x}}]}),y=i.createCommandEncoder(),B=y.beginComputePass();B.setPipeline(l.computeNormsU8),B.setBindGroup(0,m),B.dispatchWorkgroups(Math.ceil(u/64)),B.end(),i.queue.submit([y.finish()]),c.seq++}const g={buf:t,normBuf:x,norms:null,n:u,dim:r,isU8:!0,normIsU32:!0,bytes:a+f,refs:0,evicted:!1,ephemeral:!1,destroyed:!1},p=c.entries.get(e);p&&(c.entries.delete(e),c.bytes-=p.bytes,p.evicted=!0,Nr(p));for(const[b,m]of c.entries){if(c.bytes+g.bytes<=c.budgetBytes)break;c.entries.delete(b),c.bytes-=m.bytes,m.evicted=!0,Nr(m),c.stats.evictions++}return c.entries.set(e,g),c.bytes+=g.bytes,c.stats.uploads++,c.stats.uploadBytes+=g.bytes,c.stats.peakBytes=Math.max(c.stats.peakBytes,c.bytes),{ok:!0,n:u,dim:r,bytes:g.bytes,isU8:!0,cached:!0}}function Za(n,e,t,o){const r=!!(n.dp4a&&e.isU8&&t.isU8&&e.normIsU32&&t.normIsU32&&o<=Io),c=!!(!r&&n.nn2F16&&e.isU8&&t.isU8),i=!!(!r&&!c&&e.isU8&&t.isU8),l=e.isU8!==t.isU8;return{useDp4a:r,useF16:c,useU8F32:i,mixedMode:l}}function Ja(n,e,t,o,r,c,i,l,s){n.setUint32(e+0,t,!0),n.setUint32(e+4,o,!0),n.setUint32(e+8,r,!0),n.setUint32(e+12,c,!0),n.setUint32(e+16,i,!0),n.setUint32(e+20,l?1:0,!0),n.setUint32(e+24,s?1:0,!0),n.setUint32(e+28,0,!0)}function ss(n,e,t,o,r,c){const i=Math.fround(Math.fround(c)*Math.fround(c));n.setUint32(e+0,t,!0),n.setUint32(e+4,o,!0),n.setUint32(e+8,r?1:0,!0),n.setUint32(e+12,Wo,!0),n.setFloat32(e+16,i,!0),n.setFloat32(e+20,Er,!0),n.setUint32(e+24,0,!0),n.setUint32(e+28,0,!0)}async function Qa(n,e,t,o,r,c,i,l,s=[],u=null){const{device:a,pipes:f}=n,d=a.limits,x=Math.min(d.maxStorageBufferBindingSize??1/0,d.maxBufferSize??1/0),g=e.n,p=t.n;if(!g||!p){if(u&&u(),s.length>0){const te=(await Promise.all(s)).find(Boolean);if(te)throw jt(n,o),jt(n,r),new Error(`GPU buffer allocation failed: ${te.message??te}${await ir()}`)}return{matches:[],count:0,nA:g,nB:p,gpuMs:0,selectMs:0,chunks:0}}let b=Hi(n);if(b&&typeof b.then=="function"&&(b=await b,!b||lt!==n))throw u&&u(),new Error("GPU match run ended (call beginGpuMatchRun)");const m=!!l,y=c/4,B=Math.ceil(g/64),h=64*p*c;let P=Math.max(1,Math.min(B,Math.floor(go/h),d.maxComputeWorkgroupsPerDimension??65535));m&&(P=Math.max(1,Math.min(P,Math.floor(x/(p*Xe)))));const S=Math.ceil(B/P),{useDp4a:A,useF16:_,useU8F32:R,mixedMode:M}=Za(f,e,t,c),E=g*Xe,w=m?p*Xe:Xe,I=m?P*p*Xe:Xe;if(E>x||I>x)throw u&&u(),Co(n,b),new Error(`top-2 buffers exceed GPU binding limit (${g}×${p} kp)`);const C=A&&!e.norms,F=A&&m&&!t.norms,j=E,v=m?w:0,T=j+v,G=C?g*4:0,k=T+G,N=F?p*4:0,U=k+N,z=S*Wt,L=[];let D=e.normBuf,q=t.normBuf;M&&e.isU8&&e.normIsU32&&(D=await wo(a,e),L.push(D)),M&&t.isU8&&t.normIsU32&&(q=await wo(a,t),L.push(q));const O=b.rowCap<E||b.partCap<I||b.colCap<w||b.readCap<U||b.paramCap<z,V=GPUBufferUsage;let $=e.buf,K=t.buf,Y=null;(O||M)&&(a.pushErrorScope("out-of-memory"),a.pushErrorScope("validation"));try{if(b.rowCap<E&&(b.rowOut&&b.rowOut.destroy(),b.rowOut=a.createBuffer({size:E,usage:V.STORAGE|V.COPY_SRC}),b.rowCap=E),b.partCap<I&&(b.colPart&&b.colPart.destroy(),b.colPart=a.createBuffer({size:I,usage:V.STORAGE}),b.partCap=I),b.colCap<w&&(b.colOut&&b.colOut.destroy(),b.colOut=a.createBuffer({size:w,usage:V.STORAGE|V.COPY_SRC}),b.colCap=w),b.readCap<U&&(b.readBuf&&b.readBuf.destroy(),b.readBuf=a.createBuffer({size:U,usage:V.COPY_DST|V.MAP_READ}),b.readCap=U),b.paramCap<z&&(b.paramBuf&&b.paramBuf.destroy(),b.paramBuf=a.createBuffer({size:z,usage:V.UNIFORM|V.COPY_DST}),b.paramCap=z),M){const Gn=e.isU8,te=Gn?e:t,Vn=Math.max(Xe,te.n*c*4);if(Vn>x){for(const Te of L)Te.destroy();throw u&&u(),Co(n,b),new Error(`mixed descriptor buffer exceeds GPU binding limit (${te.n}×${c})`)}const ge=a.createBuffer({size:Vn,usage:V.STORAGE});L.push(ge);const Jn=Gn?b.paramBuf:a.createBuffer({size:32,usage:V.UNIFORM|V.COPY_DST});if(!Gn){L.push(Jn);const Te=new Uint32Array([te.n,0,y,0,0,0,0,0]);a.queue.writeBuffer(Jn,0,Te),n.stagedBytes+=Te.byteLength}Y={bgUnpack:a.createBindGroup({layout:f.unpackU8.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:Jn,offset:0,size:32}},{binding:8,resource:{buffer:te.buf}},{binding:10,resource:{buffer:ge}}]}),workgroups:Math.ceil(te.n*y/64)},Gn?$=ge:K=ge}}finally{(O||M)&&s.push(a.popErrorScope(),a.popErrorScope())}const{rowOut:X,colPart:H,colOut:Q,readBuf:W,paramBuf:tn}=b,on=new ArrayBuffer(z),rn=new DataView(on);for(let Gn=0;Gn<S;Gn++){const te=Gn*P;Ja(rn,Gn*Wt,g,p,y,te,Math.min(P,B-te),m,Gn===0)}a.queue.writeBuffer(tn,0,on),n.stagedBytes+=z;const un=A?f.dp4aSg||f.dp4a:_?f.nn2F16:R?f.nn2U8:f.nn2,Bn=A?f.reduceInt:f.reduce,ln=R?8:1,On=R?9:2,en=performance.now();for(let Gn=0;Gn<S;Gn++){const te=Math.min(P,B-Gn*P),Vn={buffer:tn,offset:Gn*Wt,size:32},ge=a.createBindGroup({layout:un.getBindGroupLayout(0),entries:[{binding:0,resource:Vn},{binding:ln,resource:{buffer:$}},{binding:On,resource:{buffer:K}},{binding:3,resource:{buffer:D}},{binding:4,resource:{buffer:q}},{binding:5,resource:{buffer:X}},{binding:6,resource:{buffer:H}}]}),Jn=a.createCommandEncoder(),Cn=Jn.beginComputePass();if(Gn===0&&Y&&(Cn.setPipeline(f.unpackU8),Cn.setBindGroup(0,Y.bgUnpack),Cn.dispatchWorkgroups(Y.workgroups)),Cn.setPipeline(un),Cn.setBindGroup(0,ge),Cn.dispatchWorkgroups(te),m){const Te=a.createBindGroup({layout:Bn.getBindGroupLayout(0),entries:A?[{binding:0,resource:Vn},{binding:8,resource:{buffer:H}},{binding:9,resource:{buffer:Q}}]:[{binding:0,resource:Vn},{binding:6,resource:{buffer:H}},{binding:7,resource:{buffer:Q}}]});Cn.setPipeline(Bn),Cn.setBindGroup(0,Te),Cn.dispatchWorkgroups(Math.ceil(p/64))}Cn.end(),Gn===S-1&&(Jn.copyBufferToBuffer(X,0,W,0,E),m&&Jn.copyBufferToBuffer(Q,0,W,j,v),C&&Jn.copyBufferToBuffer(e.normBuf,0,W,T,G),F&&Jn.copyBufferToBuffer(t.normBuf,0,W,k,N)),a.queue.submit([Jn.finish()]),n.seq++}const Z=n.seq,nn=()=>{for(const Gn of L)Gn.destroy();L.length=0,u&&u(),Co(n,b)};if(s.length>0){let Gn;try{Gn=(await Promise.all(s)).find(Boolean)}catch(te){Gn=te}if(Gn)throw b.dead=!0,nn(),jt(n,o),jt(n,r),new Error(`GPU match failed: ${Gn.message??Gn}${await ir()}`)}try{await W.mapAsync(GPUMapMode.READ,0,U)}catch(Gn){throw b.dead=!0,nn(),jt(n,o),jt(n,r),new Error(`GPU match readback failed: ${Gn?.message??Gn}${await ir()}`,{cause:Gn})}Z>n.settledSeq&&(n.settledSeq=Z),n.settledSeq===n.seq&&(n.stagedBytes=0);const xn=performance.now()-en,Pn=(Gn,te,Vn,ge)=>{const Jn={best:new Uint32Array(Gn),s1:new Float32Array(Gn),s2:new Float32Array(Gn)};for(let Cn=0;Cn<Gn;Cn++){const Te=(te+Cn)*4;Jn.best[Cn]=Vn[Te],Jn.s1[Cn]=ge[Te+1],Jn.s2[Cn]=ge[Te+2]}return Jn},Fn=(Gn,te,Vn,ge)=>{const Jn={best:new Uint32Array(Gn),s1:new Float32Array(Gn),s2:new Float32Array(Gn)};for(let Cn=0;Cn<Gn;Cn++){const Te=(te+Cn)*4;Jn.best[Cn]=Vn[Te];const Pe=ge[Te+1],et=ge[Te+2];Jn.s1[Cn]=Pe===da?ua:Math.fround(Pe*Er),Jn.s2[Cn]=et===da?ua:Math.fround(et*Er)}return Jn};let zn,Be,_e=e.norms,ae=t.norms;try{const Gn=W.getMappedRange(0,U),te=new Uint32Array(Gn);if(A){const Vn=new Int32Array(Gn);if(zn=Fn(g,0,te,Vn),Be=m?Fn(p,g,te,Vn):null,C){const ge=new Float32Array(g),Jn=T>>2;for(let Cn=0;Cn<g;Cn++)ge[Cn]=te[Jn+Cn]*Er;e.norms=ge,_e=ge}if(F){const ge=new Float32Array(p),Jn=k>>2;for(let Cn=0;Cn<p;Cn++)ge[Cn]=te[Jn+Cn]*Er;t.norms=ge,ae=ge}}else{const Vn=new Float32Array(Gn);zn=Pn(g,0,te,Vn),Be=m?Pn(p,g,te,Vn):null}}finally{W.unmap(),nn()}const De=performance.now(),Oe=ji({rows:zn,cols:Be,normsA:_e,normsB:ae,ratioThreshold:i,crossCheck:m}),Ne=performance.now()-De;return n.stats.calls++,n.stats.gpuMs+=xn,n.stats.selectMs+=Ne,{...Oe,nA:g,nB:p,gpuMs:xn,selectMs:Ne,chunks:S}}async function cs({runId:n,idA:e,idB:t,descA:o,descB:r,dim:c,ratioThreshold:i,crossCheck:l}){const s=lt;if(!s||s.runId!==n)throw new Error("GPU match run not started (call beginGpuMatchRun)");Ho(s,c,[o,r]),await Xo(s,()=>os(s,e,o,t,r,c));const u=[],a=new Set([e,t].filter(b=>b!=null));if(jr(s,e,o,c)||jr(s,t,r,c)){const b=jr(s,e,o,c),m=jr(s,t,r,c);if(!b)if(Jt(s,e,c)){const B=s.entries.get(e);s.entries.delete(e),s.entries.set(e,B),s.stats.hits++}else e!=null&&o&&ar(s,e,o,c,a,u);if(!m&&!(e!=null&&t===e))if(Jt(s,t,c)){const B=s.entries.get(t);s.entries.delete(t),s.entries.set(t,B),s.stats.hits++}else t!=null&&r&&ar(s,t,r,c,a,u);if(u.length>0){const h=(await Promise.all(u)).find(Boolean);if(h)throw b||jt(s,e),m||jt(s,t),new Error(`GPU buffer allocation failed: ${h.message??h}${await ir()}`)}b&&s.stats.misses++,m&&!(e!=null&&t===e)&&s.stats.misses++;const y=[];return b&&e!=null&&y.push(e),m&&t!=null&&t!==e&&y.push(t),{needs:y}}const f=ar(s,e,o,c,a,u),d=ar(s,t,r,c,a,u),x=f.entry,g=d.entry;return bo(x),bo(g),Qa(s,x,g,e,t,c,i,l,u,()=>{ho(x),ho(g)})}function us(n,e,t,o,r,c,i){const{device:l}=n,s=GPUBufferUsage,u=Math.max(Wt,c*Wt),a=Math.max(Wt,i*Wt),f=Math.max(eo,i*eo),d=Math.max(Xe,i*Gr),x=Math.max(Xe,i*yo),g=Math.max(Xe,t),p=Math.max(Xe,o),b=Math.max(Xe,r);return e.rowCap<g&&(e.rowOut&&e.rowOut.destroy(),e.rowOut=l.createBuffer({size:g,usage:s.STORAGE|s.COPY_SRC}),e.rowCap=g),e.partCap<p&&(e.colPart&&e.colPart.destroy(),e.colPart=l.createBuffer({size:p,usage:s.STORAGE}),e.partCap=p),e.colCap<b&&(e.colOut&&e.colOut.destroy(),e.colOut=l.createBuffer({size:b,usage:s.STORAGE|s.COPY_SRC}),e.colCap=b),e.paramCap<u&&(e.paramBuf&&e.paramBuf.destroy(),e.paramBuf=l.createBuffer({size:u,usage:s.UNIFORM|s.COPY_DST}),e.paramCap=u),e.selectParamCap<a&&(e.selectParamBuf&&e.selectParamBuf.destroy(),e.selectParamBuf=l.createBuffer({size:a,usage:s.UNIFORM|s.COPY_DST}),e.selectParamCap=a),e.headerCap<f&&(e.headerBuf&&e.headerBuf.destroy(),e.headerBuf=l.createBuffer({size:f,usage:s.STORAGE|s.COPY_DST|s.COPY_SRC}),e.headerCap=f),e.compactCap<d&&(e.compactBuf&&e.compactBuf.destroy(),e.compactBuf=l.createBuffer({size:d,usage:s.STORAGE|s.COPY_SRC}),e.compactCap=d),e.stagingCap<x&&(e.stagingBuf&&e.stagingBuf.destroy(),e.stagingBuf=l.createBuffer({size:x,usage:s.COPY_DST|s.MAP_READ}),e.stagingCap=x),{paramBytes:u,selectParamBytes:a,stagingBytes:i*yo}}async function ls({runId:n,pairs:e}){const t=lt;if(!t||t.runId!==n)throw new Error("GPU match run not started (call beginGpuMatchRun)");if(!e||e.length===0)return{needs:[],results:[]};for(const c of e)Ho(t,c.dim,[c.descA,c.descB]);await Xo(t,()=>{const c=new Set;let i=0;for(const l of e)l.idA!=null?!c.has(l.idA)&&!Jt(t,l.idA,l.dim)&&l.descA&&(c.add(l.idA),i+=_r(t,l.idA,l.descA,l.dim)):l.descA&&(i+=_r(t,null,l.descA,l.dim)),l.idB!=null?!c.has(l.idB)&&!Jt(t,l.idB,l.dim)&&l.descB&&(c.add(l.idB),i+=_r(t,l.idB,l.descB,l.dim)):l.descB&&(i+=_r(t,null,l.descB,l.dim));return i});let r=Ki(t);if(r&&typeof r.then=="function"&&(r=await r,!r||lt!==t))throw new Error("GPU match run ended (call beginGpuMatchRun)");try{if(lt!==t)throw new Error("GPU match run ended (call beginGpuMatchRun)");return await fs(t,e,r)}finally{Xi(t,r)}}async function fs(n,e,t){const{device:o,pipes:r}=n,c=o.limits,i=Math.min(c.maxStorageBufferBindingSize??1/0,c.maxBufferSize??1/0),l=new Set;for(const g of e)g.idA!=null&&l.add(g.idA),g.idB!=null&&l.add(g.idB);const s=[],u=new Map;for(const g of e){const{idA:p,idB:b,descA:m,descB:y,dim:B}=g;if(p!=null&&!u.has(p))if(Jt(n,p,B)){const h=n.entries.get(p);n.entries.delete(p),n.entries.set(p,h),n.stats.hits++,u.set(p,B)}else m&&(ar(n,p,m,B,l,s),u.set(p,B));if(b!=null&&!u.has(b))if(Jt(n,b,B)){const h=n.entries.get(b);n.entries.delete(b),n.entries.set(b,h),n.stats.hits++,u.set(b,B)}else y&&(ar(n,b,y,B,l,s),u.set(b,B))}const a=new Set;for(const g of e){const{idA:p,idB:b,descA:m,descB:y,dim:B}=g;jr(n,p,m,B)&&p!=null&&a.add(p),jr(n,b,y,B)&&b!=null&&a.add(b)}if(a.size>0){if(s.length>0){const p=(await Promise.all(s)).find(Boolean);if(p){for(const b of u.keys())jt(n,b);throw new Error(`GPU buffer allocation failed: ${p.message??p}${await ir()}`)}}return n.stats.misses+=a.size,{needs:[...a],results:[]}}const f=e.map(g=>{const p=g.idA!=null&&u.has(g.idA)?{entry:n.entries.get(g.idA)}:ar(n,g.idA,g.descA,g.dim,l,s),b=g.idB!=null&&u.has(g.idB)?{entry:n.entries.get(g.idB)}:ar(n,g.idB,g.descB,g.dim,l,s);return bo(p.entry),bo(b.entry),{...g,A:p.entry,B:b.entry}}),d=()=>{for(const g of f)ho(g.A),ho(g.B)};if(s.length>0){const p=(await Promise.all(s)).find(Boolean);if(p){d();for(const b of l)jt(n,b);throw new Error(`GPU buffer allocation failed: ${p.message??p}${await ir()}`)}}const x=new Array(f.length);try{for(let g=0;g<f.length;g+=pa){const p=Math.min(f.length,g+pa),b=f.slice(g,p),m=await ds(n,b,i,t);for(let y=0;y<b.length;y++)x[g+y]=m[y]}}finally{d()}return{needs:[],results:x}}async function ds(n,e,t,o){const{device:r,pipes:c}=n,i=r.limits,l=GPUBufferUsage,s=e.length,u=[],a=[];let f=0,d=0,x=0,g=0,p=0;for(let v=0;v<s;v++){const T=e[v],{A:G,B:k,dim:N,ratioThreshold:U,crossCheck:z}=T,L=G.n,D=k.n;if(!L||!D){a.push({active:!1,p:v,item:T,nA:L,nB:D});continue}p++;const q=!!z,O=N/4,V=Math.ceil(L/64),$=64*D*N;let K=Math.max(1,Math.min(V,Math.floor(go/$),i.maxComputeWorkgroupsPerDimension??65535));q&&(K=Math.max(1,Math.min(K,Math.floor(t/(D*Xe)))));const Y=Math.ceil(V/K),X=L*Xe,H=q?D*Xe:Xe,Q=q?K*D*Xe:Xe;if(X>t||Q>t){for(const Z of u)Z.destroy();throw new Error(`top-2 buffers exceed GPU binding limit (${L}×${D} kp)`)}const{useDp4a:W,useF16:tn,useU8F32:on,mixedMode:rn}=Za(c,G,k,N);let un=G.buf,Bn=k.buf,ln=G.normBuf,On=k.normBuf,en=null;if(rn){G.isU8&&G.normIsU32&&(ln=await wo(r,G),u.push(ln)),k.isU8&&k.normIsU32&&(On=await wo(r,k),u.push(On));const Z=G.isU8,nn=Z?G:k,xn=Math.max(Xe,nn.n*N*4);if(xn>t){for(const _e of u)_e.destroy();throw new Error(`mixed descriptor buffer exceeds GPU binding limit (${nn.n}×${N})`)}const Pn=r.createBuffer({size:xn,usage:l.STORAGE}),Fn=r.createBuffer({size:32,usage:l.UNIFORM|l.COPY_DST});u.push(Pn,Fn);const zn=new Uint32Array([nn.n,0,O,0,0,0,0,0]);r.queue.writeBuffer(Fn,0,zn),n.stagedBytes+=zn.byteLength,en={bgUnpack:r.createBindGroup({layout:c.unpackU8.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:Fn,offset:0,size:32}},{binding:8,resource:{buffer:nn.buf}},{binding:10,resource:{buffer:Pn}}]}),workgroups:Math.ceil(nn.n*O/64)},Z?un=Pn:Bn=Pn}f=Math.max(f,X),d=Math.max(d,Q),x=Math.max(x,H),a.push({active:!0,p:v,item:T,nA:L,nB:D,dim:N,dim4:O,doCols:q,ratioThreshold:U,totalBlocks:V,blocksPerChunk:K,nChunks:Y,paramBaseSlot:g,useDp4a:W,useF16:tn,useU8F32:on,bufA:un,bufB:Bn,normBufA:ln,normBufB:On,mixedUnpackPass:en}),g+=Y}if(p===0){for(const v of u)v.destroy();return a.map(v=>({pairs:new Uint32Array(0),distances:new Float32Array(0),count:0,nA:v.nA,nB:v.nB,gpuMs:0,overflowFallback:!1}))}r.pushErrorScope("out-of-memory"),r.pushErrorScope("validation");let b;try{b=us(n,o,f,d,x,g,s)}finally{const v=r.popErrorScope(),T=r.popErrorScope(),k=(await Promise.all([v,T])).find(Boolean);if(k){for(const N of u)N.destroy();throw Xa(o),new Error(`GPU batch buffer allocation failed: ${k.message??k}${await ir()}`)}}const{paramBytes:m,selectParamBytes:y,stagingBytes:B}=b,h=new ArrayBuffer(m),P=new DataView(h),S=new ArrayBuffer(y),A=new DataView(S);for(const v of a)if(v.active){for(let T=0;T<v.nChunks;T++){const G=T*v.blocksPerChunk;Ja(P,(v.paramBaseSlot+T)*Wt,v.nA,v.nB,v.dim4,G,Math.min(v.blocksPerChunk,v.totalBlocks-G),v.doCols,T===0)}ss(A,v.p*Wt,v.nA,v.nB,v.doCols,v.ratioThreshold)}r.queue.writeBuffer(o.paramBuf,0,h),r.queue.writeBuffer(o.selectParamBuf,0,S),n.stagedBytes+=m+y;const _=performance.now();let R=r.createCommandEncoder();for(const v of a)v.active&&R.clearBuffer(o.headerBuf,v.p*eo,Ur);let M=R.beginComputePass(),E=0;for(const v of a){if(!v.active)continue;const T=v.useDp4a?c.dp4aSg||c.dp4a:v.useF16?c.nn2F16:v.useU8F32?c.nn2U8:c.nn2,G=v.useDp4a?c.reduceInt:c.reduce,k=v.useDp4a?c.selectInt:c.selectF32,N=v.useU8F32?8:1,U=v.useU8F32?9:2;for(let z=0;z<v.nChunks;z++){const L=Math.min(v.blocksPerChunk,v.totalBlocks-z*v.blocksPerChunk),D=L*64*v.nB*v.dim;E>0&&E+D>go&&(M.end(),r.queue.submit([R.finish()]),n.seq++,R=r.createCommandEncoder(),M=R.beginComputePass(),E=0);const q={buffer:o.paramBuf,offset:(v.paramBaseSlot+z)*Wt,size:32};z===0&&v.mixedUnpackPass&&(M.setPipeline(c.unpackU8),M.setBindGroup(0,v.mixedUnpackPass.bgUnpack),M.dispatchWorkgroups(v.mixedUnpackPass.workgroups));const O=r.createBindGroup({layout:T.getBindGroupLayout(0),entries:[{binding:0,resource:q},{binding:N,resource:{buffer:v.bufA}},{binding:U,resource:{buffer:v.bufB}},{binding:3,resource:{buffer:v.normBufA}},{binding:4,resource:{buffer:v.normBufB}},{binding:5,resource:{buffer:o.rowOut}},{binding:6,resource:{buffer:o.colPart}}]});if(M.setPipeline(T),M.setBindGroup(0,O),M.dispatchWorkgroups(L),v.doCols){const V=r.createBindGroup({layout:G.getBindGroupLayout(0),entries:v.useDp4a?[{binding:0,resource:q},{binding:8,resource:{buffer:o.colPart}},{binding:9,resource:{buffer:o.colOut}}]:[{binding:0,resource:q},{binding:6,resource:{buffer:o.colPart}},{binding:7,resource:{buffer:o.colOut}}]});M.setPipeline(G),M.setBindGroup(0,V),M.dispatchWorkgroups(Math.ceil(v.nB/64))}if(z===v.nChunks-1){const V={buffer:o.selectParamBuf,offset:v.p*Wt,size:32},$={buffer:o.headerBuf,offset:v.p*eo,size:Ur},K={buffer:o.compactBuf,offset:v.p*Gr,size:Gr},Y=r.createBindGroup({layout:k.getBindGroupLayout(0),entries:v.useDp4a?[{binding:10,resource:V},{binding:3,resource:{buffer:v.normBufA}},{binding:4,resource:{buffer:v.normBufB}},{binding:11,resource:{buffer:o.rowOut}},{binding:12,resource:{buffer:o.colOut}},{binding:13,resource:$},{binding:14,resource:K}]:[{binding:11,resource:V},{binding:3,resource:{buffer:v.normBufA}},{binding:4,resource:{buffer:v.normBufB}},{binding:12,resource:{buffer:o.rowOut}},{binding:13,resource:{buffer:o.colOut}},{binding:14,resource:$},{binding:15,resource:K}]});M.setPipeline(k),M.setBindGroup(0,Y),M.dispatchWorkgroups(Math.ceil(v.nA/64))}E+=D}}M.end();for(const v of a){if(!v.active)continue;const T=v.p*yo;R.copyBufferToBuffer(o.headerBuf,v.p*eo,o.stagingBuf,T,Ur),R.copyBufferToBuffer(o.compactBuf,v.p*Gr,o.stagingBuf,T+Ur,Gr)}r.queue.submit([R.finish()]);const w=++n.seq;try{await o.stagingBuf.mapAsync(GPUMapMode.READ,0,B)}catch(v){for(const T of u)T.destroy();for(const T of a)T.active&&(jt(n,T.item.idA),jt(n,T.item.idB));throw new Error(`GPU batch match readback failed: ${v?.message??v}${await ir()}`,{cause:v})}w>n.settledSeq&&(n.settledSeq=w),n.settledSeq===n.seq&&(n.stagedBytes=0);const I=performance.now()-_,C=I/p,F=new Array(s),j=[];try{const v=o.stagingBuf.getMappedRange(0,B),T=new Uint32Array(v),G=new Float32Array(v);for(const k of a){if(!k.active){F[k.p]={pairs:new Uint32Array(0),distances:new Float32Array(0),count:0,nA:k.nA,nB:k.nB,gpuMs:0,overflowFallback:!1};continue}const N=k.p*yo>>2,U=T[N];if(U>Wo){j.push(k.p);continue}const z=N+(Ur>>2),L=U;if(L===0){F[k.p]={pairs:new Uint32Array(0),distances:new Float32Array(0),count:0,nA:k.nA,nB:k.nB,gpuMs:C,overflowFallback:!1};continue}const D=new Int32Array(L);let q=!0,O=-1;for(let K=0;K<L;K++){D[K]=K;const Y=T[z+K*4];Y<O&&(q=!1),O=Y}q||D.sort((K,Y)=>T[z+K*4]-T[z+Y*4]);const V=new Uint32Array(L*2),$=new Float32Array(L);for(let K=0;K<L;K++){const Y=z+D[K]*4;V[K*2]=T[Y],V[K*2+1]=T[Y+1],$[K]=G[Y+2]}F[k.p]={pairs:V,distances:$,count:L,nA:k.nA,nB:k.nB,gpuMs:C,overflowFallback:!1}}}finally{o.stagingBuf.unmap();for(const v of u)v.destroy()}n.stats.calls+=p-j.length,n.stats.gpuMs+=I;for(const v of j){const T=e[v],G=await Qa(n,T.A,T.B,T.idA,T.idB,T.dim,T.ratioThreshold,T.crossCheck),k=G.count,N=new Uint32Array(k*2),U=new Float32Array(k);for(let z=0;z<k;z++){const L=G.matches[z];N[z*2]=L.ia,N[z*2+1]=L.ib,U[z]=L.dist}F[v]={pairs:N,distances:U,count:k,nA:G.nA,nB:G.nB,gpuMs:C+G.gpuMs,overflowFallback:!0}}return F}var ni=Object.freeze({__proto__:null,MATCH_GPU_GEOMETRY:Wa,beginGpuMatchRun:Qi,endGpuMatchRun:ts,getActiveMatchDevice:ns,getCachedGpuDescriptorEntry:es,matchDescriptorBatchGpu:ls,matchDescriptorsGpu:cs,registerGpuDescriptorsDirect:is,uploadGpuDescriptors:as}),ps=`// Zero-Copy WebGPU SIFT / DoG Front-End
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
`;const Tr=128,ga=5;function ya(n,e){const t=Number.isFinite(e)&&e>0?e:1;return(n+.5)/t-.5}const rr=3,nr=rr+3,oo=1.6,ba=.5,ha=Math.pow(2,1/rr),ms=6,Wr=16,Mo=16384,Eo=24576,gs=16,ys=32,Kr=32,wa=new WeakMap;function Ce(n,e){return{binding:n,visibility:GPUShaderStage.COMPUTE,buffer:{type:e}}}async function er(n,e,t,o){const r=n.createBindGroupLayout({label:`gpuSift:${t}:bgl`,entries:o}),c=n.createPipelineLayout({label:`gpuSift:${t}:pl`,bindGroupLayouts:[r]}),i=await n.createComputePipelineAsync({label:`gpuSift:${t}`,layout:c,compute:{module:e,entryPoint:t}});return{layout:r,pipeline:i}}function bs(n){const e=wa.get(n);if(e)return e;const t=(async()=>{n.pushErrorScope("validation"),n.pushErrorScope("out-of-memory");try{const o=n.createShaderModule({label:"gpu-sift-dog",code:ps}),[r,c,i,l,s,u,a,f,d]=await Promise.all([er(n,o,"rgbaTexToLuma",[Ce(0,"uniform"),{binding:1,visibility:GPUShaderStage.COMPUTE,texture:{sampleType:"float"}},{binding:2,visibility:GPUShaderStage.COMPUTE,sampler:{type:"filtering"}},Ce(3,"storage")]),er(n,o,"rgbaTexToPrewarmRgba",[Ce(0,"uniform"),{binding:1,visibility:GPUShaderStage.COMPUTE,texture:{sampleType:"float"}},{binding:2,visibility:GPUShaderStage.COMPUTE,sampler:{type:"filtering"}},Ce(33,"storage")]),er(n,o,"gaussBlurH",[Ce(4,"uniform"),Ce(5,"read-only-storage"),Ce(6,"read-only-storage"),Ce(7,"storage")]),er(n,o,"gaussBlurV",[Ce(4,"uniform"),Ce(5,"read-only-storage"),Ce(6,"read-only-storage"),Ce(7,"storage"),Ce(12,"read-only-storage"),Ce(14,"storage")]),er(n,o,"downsample2x",[Ce(8,"uniform"),Ce(9,"read-only-storage"),Ce(10,"storage")]),er(n,o,"detectExtremaNms",[Ce(15,"uniform"),Ce(16,"read-only-storage"),Ce(17,"read-only-storage"),Ce(18,"read-only-storage"),Ce(19,"storage"),Ce(20,"storage")]),er(n,o,"assignOrientations",[Ce(21,"uniform"),Ce(22,"read-only-storage"),Ce(23,"read-only-storage"),Ce(24,"storage"),Ce(25,"storage")]),er(n,o,"extractRootSiftU8",[Ce(26,"uniform"),Ce(27,"read-only-storage"),Ce(28,"read-only-storage"),Ce(29,"storage")]),er(n,o,"sampleKeypointRgb",[Ce(30,"uniform"),{binding:1,visibility:GPUShaderStage.COMPUTE,texture:{sampleType:"float"}},{binding:2,visibility:GPUShaderStage.COMPUTE,sampler:{type:"filtering"}},Ce(31,"read-only-storage"),Ce(32,"storage")])]),x=n.createSampler({magFilter:"linear",minFilter:"linear",addressModeU:"clamp-to-edge",addressModeV:"clamp-to-edge"}),g=await n.popErrorScope(),p=await n.popErrorScope();return g||p?(console.warn?.("[gpuSift] pipeline validation failed:",p?.message??g?.message),null):{rgbaTexToLuma:r,rgbaTexToPrewarmRgba:c,gaussBlurH:i,gaussBlurV:l,downsample2x:s,detectExtremaNms:u,assignOrientations:a,extractRootSiftU8:f,sampleKeypointRgb:d,sampler:x}}catch(o){return await n.popErrorScope().catch(()=>{}),await n.popErrorScope().catch(()=>{}),console.warn?.("[gpuSift] pipeline init error:",o),null}})();return wa.set(n,t),t}function xa(n){const e=Math.min(gs,Math.max(1,Math.ceil(3*n))),t=new Float32Array(e+1),o=1/(2*n*n);let r=1;t[0]=1;for(let i=1;i<=e;i++){const l=Math.exp(-(i*i)*o);t[i]=l,r+=2*l}const c=1/r;for(let i=0;i<=e;i++)t[i]*=c;return{data:t,radius:e}}function hs(n,e,t){const o=Math.max(n,e);if(t>=1200&&o>0&&o<900){const r=Math.min(2,t/o),c=Math.max(1,Math.round(n*r)),i=Math.max(1,Math.round(e*r));return{targetW:c,targetH:i,detectScale:1,scaleX:c/n,scaleY:i/e}}if(t>0&&o>t){const r=t/o,c=Math.max(1,Math.round(n*r)),i=Math.max(1,Math.round(e*r)),l=c/n,s=i/e;return{targetW:c,targetH:i,detectScale:Math.min(l,s),scaleX:l,scaleY:s}}return{targetW:n,targetH:e,detectScale:1,scaleX:1,scaleY:1}}async function ws(n){const e=await bs(n);if(!e)return null;const t=new Float32Array(nr);t[0]=oo;for(let w=1;w<nr;w++)t[w]=t[w-1]*ha;const o=Math.sqrt(Math.max(1e-6,oo*oo-ba*ba)),r=xa(o),c=Array.from({length:nr-1},(w,I)=>{const C=t[I],F=t[I+1];return xa(Math.sqrt(Math.max(1e-6,F*F-C*C)))}),i=w=>{const I=n.createBuffer({size:Math.max(16,w.byteLength),usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST});return n.queue.writeBuffer(I,0,w.buffer,w.byteOffset,w.byteLength),I},l=i(r.data),s=c.map(w=>i(w.data)),u=new Uint32Array([0,0,0,0]),a=4,f=w=>{if(w){w.baseLuma.destroy(),w.rszParam.destroy(),w.countStage.destroy(),w.oriCountStage.destroy();for(const I of w.levels){for(const C of I.gauss)C.destroy();for(const C of I.dogs)C.destroy();I.blurTmp.destroy();for(const C of I.blurParams)C.destroy();I.downParam.destroy();for(const C of I.candBufs)C.destroy();for(const C of I.countBufs)C.destroy();for(const C of I.extParams)C.destroy();for(const C of I.oriCountBufs)C.destroy();for(const C of I.oriOutBufs)C.destroy();for(const C of I.oriParams)C.destroy()}}},d=w=>{w.prewarmParam?.destroy(),w.prewarmOutBuf?.destroy(),w.prewarmStage?.destroy(),w.prewarmParam=null,w.prewarmOutBuf=null,w.prewarmStage=null,w.prewarmW=0,w.prewarmH=0},x=(w,I,C)=>{const F=I*C*4;return w.prewarmW===I&&w.prewarmH===C&&w.prewarmParam&&w.prewarmOutBuf&&w.prewarmStage?{paramBuf:w.prewarmParam,outBuf:w.prewarmOutBuf,stageBuf:w.prewarmStage,bytes:F}:(d(w),w.prewarmParam=n.createBuffer({size:16,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST}),w.prewarmOutBuf=n.createBuffer({size:Math.max(16,F),usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC}),w.prewarmStage=n.createBuffer({size:Math.max(16,F),usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST}),w.prewarmW=I,w.prewarmH=C,{paramBuf:w.prewarmParam,outBuf:w.prewarmOutBuf,stageBuf:w.prewarmStage,bytes:F})},g=w=>{w.inputTex?.destroy(),w.inputTex=null,w.texW=0,w.texH=0,f(w.pyramid),w.pyramid=null,d(w),w.dead=!1},p=(w,I,C)=>{if(w.inputTex&&w.texW===I&&w.texH===C)return w.inputTex;w.inputTex?.destroy();const F=n.createTexture({size:[I,C],format:"rgba8unorm",usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST|GPUTextureUsage.RENDER_ATTACHMENT});return w.inputTex=F,w.texW=I,w.texH=C,F},b=(w,I,C)=>{if(w.pyramid&&w.pyramid.targetW===I&&w.pyramid.targetH===C)return w.pyramid;f(w.pyramid),w.pyramid=null;const F=(D,q)=>n.createBuffer({size:Math.max(16,D),usage:q}),j=F(I*C*4,GPUBufferUsage.STORAGE),v=F(16,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST),T=[];let G=I,k=C;for(let D=0;D<ms&&Math.min(G,k)>=Wr;D++){const q=G*k*4,O=[];for(let en=0;en<=rr;en++)O.push(F(q,GPUBufferUsage.STORAGE));const V=[],$=[];for(let en=0;en<nr;en++)$.push(F(16,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST)),en>0&&V.push(F(q,GPUBufferUsage.STORAGE));const K=F(q,GPUBufferUsage.STORAGE),Y=F(16,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST),X=[],H=[],Q=[],W=[],tn=[],on=[],rn=[],un=[];for(let en=1;en<=rr;en++){const Z=F(Mo*ys,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),nn=F(16,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC),xn=F(48,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST),Pn=F(16,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC),Fn=F(Eo*Kr,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),zn=F(48,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST);X.push(Z),H.push(nn),Q.push(xn),W.push(Pn),tn.push(Fn),on.push(zn),rn.push(n.createBindGroup({layout:e.detectExtremaNms.layout,entries:[{binding:15,resource:{buffer:xn}},{binding:16,resource:{buffer:V[en-1]}},{binding:17,resource:{buffer:V[en]}},{binding:18,resource:{buffer:V[en+1]}},{binding:19,resource:{buffer:nn}},{binding:20,resource:{buffer:Z}}]})),un.push(n.createBindGroup({layout:e.assignOrientations.layout,entries:[{binding:21,resource:{buffer:zn}},{binding:22,resource:{buffer:O[en]}},{binding:23,resource:{buffer:Z}},{binding:24,resource:{buffer:Pn}},{binding:25,resource:{buffer:Fn}}]}))}const Bn=new Array(nr).fill(null),ln=new Array(nr).fill(null);let On=null;if(D===0)n.queue.writeBuffer($[0],0,new Uint32Array([G,k,r.radius,0])),Bn[0]=n.createBindGroup({layout:e.gaussBlurH.layout,entries:[{binding:4,resource:{buffer:$[0]}},{binding:5,resource:{buffer:j}},{binding:6,resource:{buffer:l}},{binding:7,resource:{buffer:K}}]}),ln[0]=n.createBindGroup({layout:e.gaussBlurV.layout,entries:[{binding:4,resource:{buffer:$[0]}},{binding:5,resource:{buffer:K}},{binding:6,resource:{buffer:l}},{binding:7,resource:{buffer:O[0]}},{binding:12,resource:{buffer:K}},{binding:14,resource:{buffer:V[0]}}]});else{const en=T[D-1];n.queue.writeBuffer(Y,0,new Uint32Array([G,k,en.w,en.h])),On=n.createBindGroup({layout:e.downsample2x.layout,entries:[{binding:8,resource:{buffer:Y}},{binding:9,resource:{buffer:en.gauss[rr]}},{binding:10,resource:{buffer:O[0]}}]})}for(let en=1;en<nr;en++){const Z=en===nr-1?2:1,nn=en===5?O[0]:O[en-1],xn=en<=rr?O[en]:en===4?O[0]:O[1];n.queue.writeBuffer($[en],0,new Uint32Array([G,k,c[en-1].radius,Z])),Bn[en]=n.createBindGroup({layout:e.gaussBlurH.layout,entries:[{binding:4,resource:{buffer:$[en]}},{binding:5,resource:{buffer:nn}},{binding:6,resource:{buffer:s[en-1]}},{binding:7,resource:{buffer:K}}]}),ln[en]=n.createBindGroup({layout:e.gaussBlurV.layout,entries:[{binding:4,resource:{buffer:$[en]}},{binding:5,resource:{buffer:K}},{binding:6,resource:{buffer:s[en-1]}},{binding:7,resource:{buffer:xn}},{binding:12,resource:{buffer:nn}},{binding:14,resource:{buffer:V[en-1]}}]})}T.push({w:G,h:k,octaveScale:1<<D,gauss:O,dogs:V,blurTmp:K,blurParams:$,downParam:Y,candBufs:X,countBufs:H,extParams:Q,oriCountBufs:W,oriOutBufs:tn,oriParams:on,blurHBindGroups:Bn,blurVBindGroups:ln,downBindGroup:On,extBindGroups:rn,oriBindGroups:un}),G=Math.floor(G/2),k=Math.floor(k/2)}const N=T.length*rr,U=F(N*16,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),z=F(N*16,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),L={targetW:I,targetH:C,baseLuma:j,rszParam:v,levels:T,countStage:U,oriCountStage:z};return w.pyramid=L,L};let m=!1,y=0,B=!1;const h=()=>{if(m&&y===0&&!B){B=!0,l.destroy();for(const w of s)w.destroy()}},P=Array.from({length:a},()=>({inputTex:null,texW:0,texH:0,pyramid:null,prewarmW:0,prewarmH:0,prewarmParam:null,prewarmOutBuf:null,prewarmStage:null,dead:!1})),S=[],A=async()=>{if(m)return null;const w=P.pop();return w?(y++,w):await new Promise(I=>S.push(I))},_=w=>{if(m){y=Math.max(0,y-1),g(w),h();return}w.dead&&g(w);const I=S.shift();I?I(w):(y=Math.max(0,y-1),P.push(w))},R=(w,I,C,F)=>{const j=w.levels,v=[];I.setPipeline(e.detectExtremaNms.pipeline);for(let T=0;T<j.length;T++){const G=j[T];for(let k=1;k<=rr;k++){const N=k-1,U=G.countBufs[N],z=G.candBufs[N],L=G.extParams[N];n.queue.writeBuffer(U,0,u);const D=new ArrayBuffer(48),q=new Uint32Array(D),O=new Float32Array(D);q[0]=G.w,q[1]=G.h,q[2]=k,q[3]=T,O[4]=C/rr,O[5]=F,q[6]=Mo,O[7]=oo,O[8]=ha,O[9]=G.octaveScale,n.queue.writeBuffer(L,0,D),I.setBindGroup(0,G.extBindGroups[N]),I.dispatchWorkgroups(Math.ceil(G.w/16),Math.ceil(G.h/16)),v.push({oct:T,scaleIdx:k,candBuf:z,countBuf:U})}}return v},M=async(w,I)=>{const C=w.countStage;await C.mapAsync(GPUMapMode.READ,0,I.length*16);const F=new Uint32Array(C.getMappedRange(0,I.length*16));let j=0;const v=I.map((T,G)=>{const k=Math.min(Mo,F[G*4]);return j+=k,{...T,count:k}});return C.unmap(),{totalCands:j,perSlot:v}},E=async(w,I,C)=>{const F=n.createCommandEncoder(),j=F.beginComputePass(),v=R(w,j,I,C);j.end();for(let T=0;T<v.length;T++)F.copyBufferToBuffer(v[T].countBuf,0,w.countStage,T*16,4);return n.queue.submit([F.finish()]),M(w,v)};return{async detect(w,I){if(m)return null;const C=await A();if(!C)return null;if(m)return _(C),null;const F=performance.now(),j=w.width,v=w.height,T=n.limits?.maxTextureDimension2D??8192,G=n.limits?.maxStorageBufferBindingSize??128*1024*1024;if(j<Wr||v<Wr||j>T||v>T)return _(C),null;const{targetW:k,targetH:N,detectScale:U,scaleX:z,scaleY:L}=hs(j,v,I.maxImageSize);if(k<Wr||N<Wr||k*N*4>G)return _(C),null;const D=I.contrastThreshold??.01,q=I.edgeThreshold??10,O=Math.min(1e4,Math.max(1,I.maxKeypoints??1e4)),V=Math.min(2,Math.max(1,I.maxOrientations??2)),$=Math.min(Math.floor(O*.4),Math.max(1500,Math.round(k*N*.0036))),K=[];let Y=null,X=!1,H=0;const Q=()=>{typeof n.pushErrorScope=="function"&&(n.pushErrorScope("validation"),n.pushErrorScope("out-of-memory"),H=2)},W=async()=>{if(H===0)return null;H=0;const on=n.popErrorScope(),rn=n.popErrorScope(),[un,Bn]=await Promise.all([on.catch(()=>null),rn.catch(()=>null)]);return un??Bn??null},tn=(on,rn)=>{const un=n.createBuffer({size:Math.max(16,on),usage:rn});return K.push(un),un};try{Q();const on=p(C,j,v);n.queue.copyExternalImageToTexture({source:w},{texture:on},[j,v]);const rn=b(C,k,N),un=rn.levels,Bn=rn.baseLuma,ln=rn.rszParam;n.queue.writeBuffer(ln,0,new Uint32Array([k,N,j,v]));const On=n.createCommandEncoder(),en=On.beginComputePass();en.setPipeline(e.rgbaTexToLuma.pipeline),en.setBindGroup(0,n.createBindGroup({layout:e.rgbaTexToLuma.layout,entries:[{binding:0,resource:{buffer:ln}},{binding:1,resource:on.createView()},{binding:2,resource:e.sampler},{binding:3,resource:{buffer:Bn}}]})),en.dispatchWorkgroups(Math.ceil(k/16),Math.ceil(N/16));const Z=I.prewarmTarget,nn=Z?Math.round(Z.targetWidth):0,xn=Z?Math.round(Z.targetHeight):0,Pn=nn>=2&&xn>=2&&nn*xn*4<=G;let Fn=0,zn=null,Be=null;if(Pn){const vn=x(C,nn,xn);Fn=vn.bytes,n.queue.writeBuffer(vn.paramBuf,0,new Uint32Array([nn,xn,j,v])),zn=vn.outBuf,Be=vn.stageBuf,en.setPipeline(e.rgbaTexToPrewarmRgba.pipeline),en.setBindGroup(0,n.createBindGroup({layout:e.rgbaTexToPrewarmRgba.layout,entries:[{binding:0,resource:{buffer:vn.paramBuf}},{binding:1,resource:on.createView()},{binding:2,resource:e.sampler},{binding:33,resource:{buffer:zn}}]})),en.dispatchWorkgroups(Math.ceil(nn/16),Math.ceil(xn/16))}const _e=(vn,Un)=>{const re=Math.ceil(vn.w/16),ke=Math.ceil(vn.h/16);en.setPipeline(e.gaussBlurH.pipeline),en.setBindGroup(0,vn.blurHBindGroups[Un]),en.dispatchWorkgroups(re,ke),en.setPipeline(e.gaussBlurV.pipeline),en.setBindGroup(0,vn.blurVBindGroups[Un]),en.dispatchWorkgroups(re,ke)};for(let vn=0;vn<un.length;vn++){const Un=un[vn];vn===0?_e(Un,0):(en.setPipeline(e.downsample2x.pipeline),en.setBindGroup(0,Un.downBindGroup),en.dispatchWorkgroups(Math.ceil(Un.w/16),Math.ceil(Un.h/16)));for(let re=1;re<nr;re++)_e(Un,re)}const ae=R(rn,en,D,q);en.end();for(let vn=0;vn<ae.length;vn++)On.copyBufferToBuffer(ae[vn].countBuf,0,rn.countStage,vn*16,4);Pn&&zn&&Be&&On.copyBufferToBuffer(zn,0,Be,0,Fn),n.queue.submit([On.finish()]);const De=W();let Oe,Ne=null;if(Pn&&Be){const vn=Be.mapAsync(GPUMapMode.READ,0,Fn).then(()=>{const Un=new Uint8Array(new ArrayBuffer(Fn));return Un.set(new Uint8Array(Be.getMappedRange(0,Fn))),Be.unmap(),Un}).catch(()=>{});[Ne,Oe]=await Promise.all([M(rn,ae).catch(()=>null),vn])}else Ne=await M(rn,ae).catch(()=>null);const Gn=await De;if(Gn||!Ne)return C.dead=!0,Gn&&console.warn?.("[gpuSift] pass1 GPU error:",Gn.message),null;if(m)return null;const te=Oe?{prewarmRgba:Oe,prewarmWidth:nn,prewarmHeight:xn}:{};if(I.faintRetry!==!1&&Ne.totalCands<$){Q();const vn=E(rn,D*.5,q).catch(()=>null),Un=W(),[re,ke]=await Promise.all([vn,Un]);if(ke||!re)return C.dead=!0,ke&&console.warn?.("[gpuSift] faint-retry GPU error:",ke.message),null;if(Ne=re,m)return null}Q();const Vn=[],ge=n.createCommandEncoder(),Jn=ge.beginComputePass();Jn.setPipeline(e.assignOrientations.pipeline);for(const vn of Ne.perSlot){if(vn.count===0)continue;const Un=un[vn.oct],re=vn.scaleIdx-1,ke=Un.oriCountBufs[re],St=Un.oriOutBufs[re],Gt=Un.oriParams[re];n.queue.writeBuffer(ke,0,u);const Et=new ArrayBuffer(48),We=new Uint32Array(Et),Rt=new Float32Array(Et);We[0]=Un.w,We[1]=Un.h,We[2]=vn.count,We[3]=Eo,We[4]=vn.oct,We[5]=vn.scaleIdx,We[6]=V,Rt[7]=Un.octaveScale,Rt[8]=k,Rt[9]=N,n.queue.writeBuffer(Gt,0,Et),Jn.setBindGroup(0,Un.oriBindGroups[re]),Jn.dispatchWorkgroups(vn.count),Vn.push({oct:vn.oct,scaleIdx:vn.scaleIdx,outBuf:St,countBuf:ke})}if(Jn.end(),Vn.length===0){const vn=n.createBuffer({size:16,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC});return await W()?(vn.destroy(),C.dead=!0,null):{width:j,height:v,detectScale:U,count:0,xyScaleRespAngle:new Float32Array(0),rgb:new Uint8Array(0),descriptorsU8:new Uint8Array(0),descU32Buf:vn,...te,ms:performance.now()-F}}const Cn=rn.oriCountStage;for(let vn=0;vn<Vn.length;vn++)ge.copyBufferToBuffer(Vn[vn].countBuf,0,Cn,vn*16,4);n.queue.submit([ge.finish()]);const Te=W(),Pe=await Cn.mapAsync(GPUMapMode.READ,0,Vn.length*16).then(()=>!0).catch(()=>!1),et=await Te;if(et||!Pe)return Pe&&Cn.unmap(),C.dead=!0,et&&console.warn?.("[gpuSift] orientation GPU error:",et.message),null;const At=new Uint32Array(Cn.getMappedRange(0,Vn.length*16)),Ue=Vn.map((vn,Un)=>Math.min(Eo,At[Un*4]));if(Cn.unmap(),m)return null;const bn=Ue.reduce((vn,Un)=>vn+Un,0);if(bn===0){const vn=n.createBuffer({size:16,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC});return{width:j,height:v,detectScale:U,count:0,xyScaleRespAngle:new Float32Array(0),rgb:new Uint8Array(0),descriptorsU8:new Uint8Array(0),descU32Buf:vn,...te,ms:performance.now()-F}}Q();const Mt=Math.max(16,bn*Kr),Bt=tn(Mt,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),Ut=n.createCommandEncoder(),ft=new Int32Array(Vn.length);let at=0;for(let vn=0;vn<Vn.length;vn++){const Un=Ue[vn];if(ft[vn]=at,Un===0)continue;const re=Un*Kr;Ut.copyBufferToBuffer(Vn[vn].outBuf,0,Bt,at,re),at+=re}n.queue.submit([Ut.finish()]);const Ot=W(),$e=await Bt.mapAsync(GPUMapMode.READ,0,bn*Kr).then(()=>!0).catch(()=>!1);if(await Ot||!$e)return $e&&Bt.unmap(),C.dead=!0,null;const ce=new Float32Array(bn*8);if(ce.set(new Float32Array(Bt.getMappedRange(0,bn*Kr))),Bt.unmap(),m)return null;const Ze=new Int32Array(bn);let Tt=0;for(let vn=0;vn<Vn.length;vn++){const Un=Ue[vn];Un!==0&&(Ze.fill(vn,Tt,Tt+Un),Tt+=Un)}const yt=new Int32Array(bn);for(let vn=0;vn<bn;vn++)yt[vn]=vn;yt.sort((vn,Un)=>{const re=vn*8,ke=Un*8,St=ce[ke+3]-ce[re+3];if(St!==0)return St;const Gt=ce[re+4]-ce[ke+4];if(Gt!==0)return Gt;const Et=ce[re+5]-ce[ke+5];if(Et!==0)return Et;const We=ce[re+6]-ce[ke+6];return We!==0?We:ce[re+7]-ce[ke+7]});const Le=Math.min(bn,O),fn=new Map;for(let vn=0;vn<Le;vn++){const Un=yt[vn],re=Ze[Un];let ke=fn.get(re);ke||(ke=[],fn.set(re,ke)),ke.push(Un)}Q();const ie=Math.max(16,Le*Tr);Y=n.createBuffer({size:ie,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST});const Yn=new Float32Array(Le*ga),it=new Float32Array(Le*2),Je=Math.sqrt(z*L),tt=n.createCommandEncoder(),Ae=tt.beginComputePass();Ae.setPipeline(e.extractRootSiftU8.pipeline);let dt=0;for(const[vn,Un]of fn){const re=Vn[vn],ke=un[re.oct],St=Un.length,Gt=new Float32Array(St*8);for(let Rt=0;Rt<St;Rt++){const cn=Un[Rt]*8;Gt.set(ce.subarray(cn,cn+8),Rt*8);const pn=dt+Rt,En=pn*ga,_n=ya(ce[cn+4],z),hn=ya(ce[cn+5],L);Yn[En]=_n,Yn[En+1]=hn,Yn[En+2]=ce[cn+6]/Je,Yn[En+3]=ce[cn+3],Yn[En+4]=ce[cn+7],it[pn*2]=_n,it[pn*2+1]=hn}const Et=tn(Gt.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST);n.queue.writeBuffer(Et,0,Gt);const We=tn(32,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST);n.queue.writeBuffer(We,0,new Uint32Array([ke.w,ke.h,St,re.oct,re.scaleIdx,dt,0,0])),Ae.setBindGroup(0,n.createBindGroup({layout:e.extractRootSiftU8.layout,entries:[{binding:26,resource:{buffer:We}},{binding:27,resource:{buffer:ke.gauss[re.scaleIdx]}},{binding:28,resource:{buffer:Et}},{binding:29,resource:{buffer:Y}}]})),Ae.dispatchWorkgroups(St),dt+=St}const vt=tn(16,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST);n.queue.writeBuffer(vt,0,new Uint32Array([Le,j,v,0]));const ye=tn(it.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST);n.queue.writeBuffer(ye,0,it);const ue=Le*4,ct=tn(ue,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),bt=tn(ue,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST);Ae.setPipeline(e.sampleKeypointRgb.pipeline),Ae.setBindGroup(0,n.createBindGroup({layout:e.sampleKeypointRgb.layout,entries:[{binding:30,resource:{buffer:vt}},{binding:1,resource:on.createView()},{binding:2,resource:e.sampler},{binding:31,resource:{buffer:ye}},{binding:32,resource:{buffer:ct}}]})),Ae.dispatchWorkgroups(Math.ceil(Le/64)),Ae.end(),tt.copyBufferToBuffer(ct,0,bt,0,ue);const Nt=tn(Le*Tr,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST);tt.copyBufferToBuffer(Y,0,Nt,0,Le*Tr),n.queue.submit([tt.finish()]);const cr=W(),[Sr,ur]=await Promise.all([Nt.mapAsync(GPUMapMode.READ,0,Le*Tr).then(()=>!0).catch(()=>!1),bt.mapAsync(GPUMapMode.READ,0,ue).then(()=>!0).catch(()=>!1)]),Kt=await cr;if(Kt||!Sr||!ur)return Sr&&Nt.unmap(),ur&&bt.unmap(),C.dead=!0,Kt&&console.warn?.("[gpuSift] descriptor GPU error:",Kt.message),null;const Pr=new Uint8Array(Le*Tr);Pr.set(new Uint8Array(Nt.getMappedRange(0,Le*Tr))),Nt.unmap();const Vr=new Uint32Array(bt.getMappedRange(0,ue)),Xt=new Uint8Array(Le*3);for(let vn=0;vn<Le;vn++){const Un=Vr[vn];Xt[vn*3]=Un&255,Xt[vn*3+1]=Un>>>8&255,Xt[vn*3+2]=Un>>>16&255}return bt.unmap(),X=!0,{width:j,height:v,detectScale:U,count:Le,xyScaleRespAngle:Yn,rgb:Xt,descriptorsU8:Pr,descU32Buf:Y,...te,ms:performance.now()-F}}catch(on){return C.dead=!0,console.warn?.("[gpuSift] detection failed:",on),null}finally{H>0&&await W(),X||Y?.destroy();for(const on of K)on.destroy();_(C)}},dispose(){if(!m){for(m=!0;S.length>0;)S.shift()(null);for(;P.length>0;)g(P.pop());h()}}}}var xs=`// WebGPU VLAD encoding (packed u8 RootSIFT descriptors) and top-K cosine similarity.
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
`;const No=4e3,Bs=8;function vs(n=1){let e=n>>>0;return()=>{e=e+1831565813>>>0;let t=e;return t=Math.imul(t^t>>>15,t|1),t^=t+Math.imul(t^t>>>7,t|61),((t^t>>>14)>>>0)/4294967296}}function Ss(n,e,t,o=1){const r=e>0?Math.floor(n.length/e):0,c=Math.max(1,Math.min(t,r)),i=new Float32Array(c*e);if(r===0)return{codebook:i,words:0,sampleCount:0};const l=vs(o),s=new Float64Array(r),u=new Float64Array(r),a=e&-4;for(let g=0;g<r;g++){const p=g*e;let b=0,m=0,y=0,B=0,h=0;for(;h<a;h+=4){const S=n[p+h],A=n[p+h+1],_=n[p+h+2],R=n[p+h+3];b+=S*S,m+=A*A,y+=_*_,B+=R*R}let P=b+m+(y+B);for(;h<e;h++){const S=n[p+h];P+=S*S}u[g]=P}const f=Math.min(r-1,Math.floor(l()*r)),d=f*e;for(let g=0;g<e;g++)i[g]=n[d+g];const x=u[f];for(let g=0;g<r;g++){const p=g*e;let b=0,m=0,y=0,B=0,h=0;for(;h<a;h+=4)b+=n[p+h]*i[h],m+=n[p+h+1]*i[h+1],y+=n[p+h+2]*i[h+2],B+=n[p+h+3]*i[h+3];let P=b+m+(y+B);for(;h<e;h++)P+=n[p+h]*i[h];const S=u[g]+x-2*P;s[g]=S>0?S:0}for(let g=1;g<c;g++){let p=0;for(let h=0;h<r;h++)p+=s[h];let b=r-1;if(p>0){let h=l()*p;for(let P=0;P<r;P++)if(h-=s[P],h<=0){b=P;break}}else b=Math.min(r-1,Math.floor(l()*r));const m=b*e,y=g*e;for(let h=0;h<e;h++)i[y+h]=n[m+h];const B=u[b];for(let h=0;h<r;h++){const P=h*e;let S=0,A=0,_=0,R=0,M=0;for(;M<a;M+=4)S+=n[P+M]*i[y+M],A+=n[P+M+1]*i[y+M+1],_+=n[P+M+2]*i[y+M+2],R+=n[P+M+3]*i[y+M+3];let E=S+A+(_+R);for(;M<e;M++)E+=n[P+M]*i[y+M];const w=u[h]+B-2*E,I=w>0?w:0;I<s[h]&&(s[h]=I)}}return{codebook:i,words:c,sampleCount:r}}function mo(n,e,t,o=-1){const r=t*e,c=new Float32Array(r);for(let l=0;l<r;l++)c[l]=n[l]*Ya;const i=new Float64Array(t);for(let l=0;l<t;l++){const s=l*e;let u=0;for(let a=0;a<e;a++){const f=c[s+a];u+=f*f}i[l]=u}return{id:o,codebook:n,dim:e,words:t,cbScaled:c,norms:i}}function Ba(n,e,t,o,r){const c=e>0?Math.floor(n.length/e):0,i=o*e;if(c===0||o===0||e<=0)return new Float32Array(i);const l=r&&r.dim===e&&r.words===o?r:mo(t,e,o),{cbScaled:s,norms:u}=l,a=new Float64Array(i),f=Math.min(c,No),d=c/f,x=e&-4;for(let b=0;b<f;b++){const y=(f===c?b:Math.min(c-1,Math.floor(b*d)))*e;let B=0,h=1/0;for(let S=0;S<o;S++){const A=S*e;let _=0,R=0,M=0,E=0,w=0;for(;w<x;w+=4)_+=n[y+w]*s[A+w],R+=n[y+w+1]*s[A+w+1],M+=n[y+w+2]*s[A+w+2],E+=n[y+w+3]*s[A+w+3];let I=_+R+(M+E);for(;w<e;w++)I+=n[y+w]*s[A+w];const C=u[S]-2*I;C<h&&(h=C,B=S)}const P=B*e;for(let S=0;S<e;S++)a[P+S]+=n[y+S]-s[P+S]}const g=new Float32Array(i);let p=0;for(let b=0;b<o;b++){const m=b*e;let y=0;for(let h=0;h<e;h++)y+=a[m+h]*a[m+h];if(!(y>0))continue;const B=1/Math.sqrt(y);for(let h=0;h<e;h++){const P=a[m+h]*B,S=Math.sign(P)*Math.sqrt(Math.abs(P));g[m+h]=S,p+=S*S}}if(p>0){const b=1/Math.sqrt(p);for(let m=0;m<i;m++)g[m]*=b}return g}function Ps(n,e,t,o){const r=Math.max(0,Math.floor(o)),c=t>0?Math.min(Math.max(0,Math.floor(e)),Math.floor(n.length/t)):0;if(c===0||r===0)return{index:new Int32Array(0),score:new Float32Array(0),k:r};const i=c*r,l=new Int32Array(i).fill(-1),s=new Float32Array(i).fill(NaN);if(c===1)return{index:l,score:s,k:r};const u=new Int32Array(i),a=new Float64Array(i),f=new Int32Array(c),d=(g,p,b)=>{const m=f[g],y=g*r;if(m===r&&!(b>a[y+r-1]))return;let B=m<r?m:r-1;for(m<r&&(f[g]=m+1);B>0&&a[y+B-1]<b;)a[y+B]=a[y+B-1],u[y+B]=u[y+B-1],B--;a[y+B]=b,u[y+B]=p},x=t&-4;for(let g=0;g<c;g++){const p=g*t;for(let b=g+1;b<c;b++){const m=b*t;let y=0,B=0,h=0,P=0,S=0;for(;S<x;S+=4)y+=n[p+S]*n[m+S],B+=n[p+S+1]*n[m+S+1],h+=n[p+S+2]*n[m+S+2],P+=n[p+S+3]*n[m+S+3];let A=y+B+(h+P);for(;S<t;S++)A+=n[p+S]*n[m+S];d(g,b,A),d(b,g,A)}}for(let g=0;g<c;g++){const p=g*r,b=f[g];for(let m=0;m<b;m++)l[p+m]=u[p+m],s[p+m]=a[p+m]}return{index:l,score:s,k:r}}const As=64,ks=65536,ze=16,_o=64*1024*1024,Oo=64,Is=1024;function Cs(n,e){const t=new Uint32Array(n.buffer,n.byteOffset,e);let o=2166136261;for(let r=0;r<e;r++)o^=t[r],o=Math.imul(o,16777619)>>>0;return{fp:o,view:t}}function Ms(n,e){if(n.length!==e.length)return!1;for(let t=0;t<n.length;t++)if(n[t]!==e[t])return!1;return!0}function Es(n,e,t){const o=e*t,r=new Int32Array(o).fill(-1),c=new Float32Array(o).fill(NaN),i=new Int32Array(t),l=new Float64Array(t);for(let s=0;s<e;s++){const u=s*e;let a=0;for(let d=0;d<e;d++){if(d===s)continue;const x=n[u+d],g=Number.isFinite(x)?x:0;if(a===t&&!(g>l[t-1]))continue;let p=a<t?a:t-1;for(a<t&&a++;p>0&&l[p-1]<g;)l[p]=l[p-1],i[p]=i[p-1],p--;l[p]=g,i[p]=d}const f=s*t;for(let d=0;d<a;d++)r[f+d]=i[d],c[f+d]=l[d]}return{index:r,score:c,k:t}}function va(n,e){return Math.ceil(n/e)*e}function _s(n,e){if(n<=0||e<=0)return{index:new Int32Array(0),score:new Float32Array(0),k:e};const t=n*e;return{index:new Int32Array(t).fill(-1),score:new Float32Array(t).fill(NaN),k:e}}function Os(n){if(!n||typeof n.createShaderModule!="function"||typeof n.createComputePipeline!="function"||typeof n.createBuffer!="function")return null;const e=n.limits;if(typeof e?.maxComputeWorkgroupStorageSize=="number"&&e.maxComputeWorkgroupStorageSize<Is)return null;const t=typeof n.pushErrorScope=="function"&&typeof n.popErrorScope=="function";t&&(n.pushErrorScope("out-of-memory"),n.pushErrorScope("validation"));let o,r,c,i,l,s;try{const w=n.createShaderModule({code:xs});o=n.createComputePipeline({layout:"auto",compute:{module:w,entryPoint:"assignAndAccumVlad"}}),r=n.createComputePipeline({layout:"auto",compute:{module:w,entryPoint:"normalizeVlad"}}),c=n.createComputePipeline({layout:"auto",compute:{module:w,entryPoint:"topKCosine"}}),i=n.createComputePipeline({layout:"auto",compute:{module:w,entryPoint:"computeSimSymmetric"}}),l=n.createComputePipeline({layout:"auto",compute:{module:w,entryPoint:"kmeansAssignAccum"}}),s=n.createComputePipeline({layout:"auto",compute:{module:w,entryPoint:"kmeansUpdateCentroids"}})}catch{return t&&(n.popErrorScope().catch(()=>null),n.popErrorScope().catch(()=>null)),null}const u=t?Promise.all([n.popErrorScope().catch(()=>null),n.popErrorScope().catch(()=>null)]).then(([w,I])=>!!(w||I)):Promise.resolve(!1),a=Math.min(e?.maxStorageBufferBindingSize??_o,e?.maxBufferSize??_o),f=e?.maxComputeWorkgroupsPerDimension??65535,d=Math.max(ze,Math.min(_o,a)),x=Math.max(256,e?.minStorageBufferOffsetAlignment??256);let g=!1,p=Promise.resolve(),b=null;const m=w=>{const I=p.then(async()=>{if(g)throw new Error("GpuVladRunner has been disposed.");return await u,w()});return p=I.then(()=>{},()=>{}),I},y=()=>{b&&(b.cbBuf.destroy(),b.normBuf.destroy(),b=null)},B=(w,I,C)=>{const F=C*I,{fp:j,view:v}=Cs(w,F);if(b&&b.fp===j&&b.dim===I&&b.words===C&&Ms(b.cbU32,v))return b;y();const T=mo(w,I,C),G=new Float32Array(C);for(let U=0;U<C;U++)G[U]=T.norms[U];const k=n.createBuffer({size:Math.max(ze,T.cbScaled.byteLength),usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST}),N=n.createBuffer({size:Math.max(ze,G.byteLength),usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST});return n.queue.writeBuffer(k,0,T.cbScaled.buffer,T.cbScaled.byteOffset,T.cbScaled.byteLength),n.queue.writeBuffer(N,0,G.buffer,G.byteOffset,G.byteLength),b={fp:j,cbU32:v.slice(),dim:I,words:C,cbBuf:k,normBuf:N},b},h=(w,I,C,F)=>{const j=Math.max(0,F*C),v=new Float32Array(w.length*j);if(j===0||w.length===0)return v;const T=mo(I,C,F);for(let G=0;G<w.length;G++){const k=Ba(w[G],C,I,F,T);v.set(k,G*j)}return v},P=async(w,I,C,F,j)=>{const v=w.length,T=C>>>2,G=F*C;let k=0,N=0;const U=new Uint32Array(v*4);for(let Y=0;Y<v;Y++){const X=w[Y],H=X.totalRows*C;U[Y*4+0]=k>>>2,U[Y*4+1]=X.totalRows,U[Y*4+2]=X.useRows,U[Y*4+3]=0,k+=H,X.useRows>N&&(N=X.useRows)}const z=v*G*4;if(N===0)return;const L=GPUBufferUsage,D=n.createBuffer({size:16,usage:L.UNIFORM|L.COPY_DST}),q=n.createBuffer({size:Math.max(ze,U.byteLength),usage:L.STORAGE|L.COPY_DST}),O=n.createBuffer({size:Math.max(ze,k),usage:L.STORAGE|L.COPY_DST}),V=n.createBuffer({size:Math.max(ze,z),usage:L.STORAGE|L.COPY_DST}),$=n.createBuffer({size:Math.max(ze,z),usage:L.STORAGE|L.COPY_SRC}),K=n.createBuffer({size:Math.max(ze,z),usage:L.COPY_DST|L.MAP_READ});try{const Y=new Uint32Array([v,T,F,0]);n.queue.writeBuffer(D,0,Y),n.queue.writeBuffer(q,0,U);let X=0;for(let on=0;on<v;on++){const rn=w[on],un=rn.totalRows*C;un>0&&(n.queue.writeBuffer(O,X,rn.desc.buffer,rn.desc.byteOffset,un),X+=un)}const H=n.createBindGroup({layout:o.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:D}},{binding:1,resource:{buffer:q}},{binding:2,resource:{buffer:O}},{binding:3,resource:{buffer:I.cbBuf}},{binding:4,resource:{buffer:I.normBuf}},{binding:5,resource:{buffer:V}}]}),Q=n.createBindGroup({layout:r.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:D}},{binding:6,resource:{buffer:V}},{binding:7,resource:{buffer:$}}]}),W=n.createCommandEncoder();W.clearBuffer(V,0,z);const tn=W.beginComputePass();tn.setPipeline(o),tn.setBindGroup(0,H),tn.dispatchWorkgroups(Math.ceil(N/Oo),v,1),tn.setPipeline(r),tn.setBindGroup(0,Q),tn.dispatchWorkgroups(v,1,1),tn.end(),W.copyBufferToBuffer($,0,K,0,z),n.queue.submit([W.finish()]),await K.mapAsync(GPUMapMode.READ,0,z);try{const on=new Float32Array(K.getMappedRange(0,z));for(let rn=0;rn<v;rn++){const un=rn*G;j.set(on.subarray(un,un+G),w[rn].index*G)}}finally{K.unmap()}}finally{D.destroy(),q.destroy(),O.destroy(),V.destroy(),$.destroy(),K.destroy()}},S=async(w,I,C,F)=>{if(g)throw new Error("GpuVladRunner has been disposed.");const j=Math.max(0,F*C),v=new Float32Array(w.length*j);if(w.length===0||j===0)return v;const T=F*C*4,G=F*4;if(await u||C<=0||(C&3)!==0||F<=0||I.length<F*C||T>a||G>a||j*4>a)return h(w,I,C,F);const k=B(I,C,F),N=Math.max(1,Math.floor(d/(j*4))),U=Math.min(N,f);let z=[],L=0;const D=[],q=async()=>{if(z.length===0)return;const O=z;z=[],L=0,await P(O,k,C,F,v)};for(let O=0;O<w.length;O++){const V=w[O],$=Math.floor(V.length/C),K=Math.min($,No),Y=$*C;if(Y>d){D.push({index:O,desc:V,totalRows:$,useRows:K});continue}z.length>0&&(z.length>=U||L+Y>d)&&await q(),z.push({index:O,desc:V,totalRows:$,useRows:K}),L+=Y}if(await q(),D.length>0){const O=mo(I,C,F);for(const V of D){const $=Ba(V.desc,C,I,F,O);v.set($,V.index*j)}}return v},A=async(w,I,C,F,j,v,T)=>{const G=GPUBufferUsage,k=w.length,N=k*x,U=k*v,z=n.createBuffer({size:Math.max(ze,N),usage:G.STORAGE|G.COPY_DST}),L=n.createBuffer({size:Math.max(ze,U),usage:G.STORAGE|G.COPY_DST}),D=n.createBuffer({size:Math.max(ze,U),usage:G.STORAGE|G.COPY_SRC}),q=n.createBuffer({size:Math.max(ze,U),usage:G.COPY_DST|G.MAP_READ});try{const O=new Uint32Array(N>>>2),V=x>>>2;for(let Y=0;Y<k;Y++){const X=Y*V;O[X+0]=0,O[X+1]=w[Y].totalRows,O[X+2]=w[Y].useRows,O[X+3]=0}n.queue.writeBuffer(z,0,O);const $=n.createCommandEncoder();$.clearBuffer(L,0,U);const K=$.beginComputePass();K.setPipeline(o);for(let Y=0;Y<k;Y++){const X=w[Y],H=n.createBindGroup({layout:o.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:I}},{binding:1,resource:{buffer:z,offset:Y*x,size:16}},{binding:2,resource:{buffer:X.descBuf}},{binding:3,resource:{buffer:C.cbBuf}},{binding:4,resource:{buffer:C.normBuf}},{binding:5,resource:{buffer:L,offset:Y*v,size:j}}]});K.setBindGroup(0,H),K.dispatchWorkgroups(Math.ceil(X.useRows/Oo),1,1)}K.setPipeline(r);for(let Y=0;Y<k;Y++){const X=n.createBindGroup({layout:r.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:I}},{binding:6,resource:{buffer:L,offset:Y*v,size:j}},{binding:7,resource:{buffer:D,offset:Y*v,size:j}}]});K.setBindGroup(0,X),K.dispatchWorkgroups(1,1,1)}K.end(),$.copyBufferToBuffer(D,0,q,0,U),n.queue.submit([$.finish()]),await q.mapAsync(GPUMapMode.READ,0,U);try{const Y=new Float32Array(q.getMappedRange(0,U)),X=v>>>2;for(let H=0;H<k;H++){const Q=H*X;T[w[H].index]=Y.slice(Q,Q+F)}}finally{q.unmap()}}finally{z.destroy(),L.destroy(),D.destroy(),q.destroy()}},_=async(w,I,C,F)=>{if(g)throw new Error("GpuVladRunner has been disposed.");const j=new Array(w.length).fill(null);if(w.length===0)return j;const v=Math.max(0,F*C),T=v*4,G=F*C*4,k=F*4;if(await u||C<=0||(C&3)!==0||F<=0||v===0||I.length<v||G>a||k>a||T>a)return j;const N=[];for(let V=0;V<w.length;V++){const $=w[V];if(!$||!$.isU8||!$.descBuf)continue;const K=Math.floor($.count);K<=0||K*C>a||N.push({index:V,descBuf:$.descBuf,totalRows:K,useRows:Math.min(K,No)})}if(N.length===0)return j;const U=B(I,C,F),z=C>>>2,L=va(Math.max(ze,T),x),D=Math.max(1,Math.floor(d/L)),q=Math.min(D,f),O=n.createBuffer({size:16,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});try{n.queue.writeBuffer(O,0,new Uint32Array([1,z,F,0]));for(let V=0;V<N.length;V+=q){const $=N.slice(V,V+q);await A($,O,U,v,T,L,j)}}finally{O.destroy()}return j},R=async(w,I,C,F)=>{if(g)throw new Error("GpuVladRunner has been disposed.");const j=Math.max(0,Math.floor(F)),v=C>0?Math.min(Math.max(0,Math.floor(I)),Math.floor(w.length/C)):0;if(v===0||j===0||v===1)return _s(v,j);const T=v*C*4,G=v*v*4,k=Math.ceil(v/16);if(!await u&&(C&3)===0&&T<=a&&G<=a&&G<=d&&k<=f){const X=C>>>2,H=GPUBufferUsage,Q=n.createBuffer({size:16,usage:H.UNIFORM|H.COPY_DST}),W=n.createBuffer({size:Math.max(ze,T),usage:H.STORAGE|H.COPY_DST}),tn=n.createBuffer({size:Math.max(ze,G),usage:H.STORAGE|H.COPY_SRC}),on=n.createBuffer({size:Math.max(ze,G),usage:H.COPY_DST|H.MAP_READ});try{n.queue.writeBuffer(Q,0,new Uint32Array([v,X,0,0])),n.queue.writeBuffer(W,0,w.buffer,w.byteOffset,T);const rn=n.createBindGroup({layout:i.getBindGroupLayout(0),entries:[{binding:9,resource:{buffer:W}},{binding:18,resource:{buffer:Q}},{binding:19,resource:{buffer:tn}}]}),un=n.createCommandEncoder(),Bn=un.beginComputePass();Bn.setPipeline(i),Bn.setBindGroup(0,rn),Bn.dispatchWorkgroups(k,k,1),Bn.end(),un.copyBufferToBuffer(tn,0,on,0,G),n.queue.submit([un.finish()]),await on.mapAsync(GPUMapMode.READ,0,G);let ln;try{ln=new Float32Array(on.getMappedRange(0,G).slice(0))}finally{on.unmap()}const On=Es(ln,v,Math.min(j,v-1));if(On.k===j)return{...On,similarity:ln};const en=new Int32Array(v*j).fill(-1),Z=new Float32Array(v*j).fill(NaN);for(let nn=0;nn<v;nn++)en.set(On.index.subarray(nn*On.k,(nn+1)*On.k),nn*j),Z.set(On.score.subarray(nn*On.k,(nn+1)*On.k),nn*j);return{index:en,score:Z,k:j,similarity:ln}}finally{Q.destroy(),W.destroy(),tn.destroy(),on.destroy()}}const U=va(v*j*4,4),z=v;if(await u||j>As||(C&3)!==0||T>a||U>a||z>f)return Ps(w,v,C,j);const L=C>>>2,D=GPUBufferUsage,q=n.createBuffer({size:16,usage:D.UNIFORM|D.COPY_DST}),O=n.createBuffer({size:Math.max(ze,T),usage:D.STORAGE|D.COPY_DST}),V=n.createBuffer({size:Math.max(ze,U),usage:D.STORAGE|D.COPY_SRC}),$=n.createBuffer({size:Math.max(ze,U),usage:D.STORAGE|D.COPY_SRC}),K=n.createBuffer({size:Math.max(ze,U),usage:D.COPY_DST|D.MAP_READ}),Y=n.createBuffer({size:Math.max(ze,U),usage:D.COPY_DST|D.MAP_READ});try{const X=new Uint32Array([v,L,j,0]);n.queue.writeBuffer(q,0,X),n.queue.writeBuffer(O,0,w.buffer,w.byteOffset,T);const H=n.createBindGroup({layout:c.getBindGroupLayout(0),entries:[{binding:8,resource:{buffer:q}},{binding:9,resource:{buffer:O}},{binding:10,resource:{buffer:V}},{binding:11,resource:{buffer:$}}]}),Q=n.createCommandEncoder(),W=Q.beginComputePass();W.setPipeline(c),W.setBindGroup(0,H),W.dispatchWorkgroups(z,1,1),W.end(),Q.copyBufferToBuffer(V,0,K,0,U),Q.copyBufferToBuffer($,0,Y,0,U),n.queue.submit([Q.finish()]),await Promise.all([K.mapAsync(GPUMapMode.READ,0,U),Y.mapAsync(GPUMapMode.READ,0,U)]);const tn=v*j;let on,rn;try{on=new Int32Array(new Int32Array(K.getMappedRange(0,U)).subarray(0,tn)),rn=new Float32Array(new Float32Array(Y.getMappedRange(0,U)).subarray(0,tn))}finally{K.unmap(),Y.unmap()}return{index:on,score:rn,k:j}}finally{q.destroy(),O.destroy(),V.destroy(),$.destroy(),K.destroy(),Y.destroy()}},M=(w,I,C,F,j,v,T)=>{let G=0,k=-1;const N=C&-4;for(let U=0;U<I;U++){if(T.has(U))continue;const z=U*C;let L=1/0;for(let D=0;D<j;D++){if(v.has(D))continue;const q=D*C;let O=0,V=0,$=0,K=0,Y=0;for(;Y<N;Y+=4){const H=w[z+Y]-F[q+Y],Q=w[z+Y+1]-F[q+Y+1],W=w[z+Y+2]-F[q+Y+2],tn=w[z+Y+3]-F[q+Y+3];O+=H*H,V+=Q*Q,$+=W*W,K+=tn*tn}let X=O+V+($+K);for(;Y<C;Y++){const H=w[z+Y]-F[q+Y];X+=H*H}X<L&&(L=X)}L>k&&(k=L,G=U)}return G},E=async(w,I,C,F=Bs,j=1)=>{if(g)throw new Error("GpuVladRunner has been disposed.");const v=I>0?Math.floor(w.length/I):0,T=Math.floor(C);if(await u||I<=0||(I&3)!==0||T<1||v<T||v>ks)return null;const G=v*I*4,k=T*I*4,N=T*4,U=k,z=N,L=k+z,D=Math.ceil(v/Oo);if(G>a||k>a||N>a||D>f||T>f)return null;const{codebook:q}=Ss(w,I,T,j);if(F<=0)return{codebook:q,words:T,iterations:0};const O=I>>>2,V=T*I,$=new Float32Array(T);for(let un=0;un<T;un++){const Bn=un*I;let ln=0;for(let On=0;On<I;On++){const en=q[Bn+On];ln+=en*en}$[un]=ln}const K=GPUBufferUsage,Y=n.createBuffer({size:16,usage:K.UNIFORM|K.COPY_DST}),X=n.createBuffer({size:Math.max(ze,G),usage:K.STORAGE|K.COPY_DST}),H=n.createBuffer({size:Math.max(ze,k),usage:K.STORAGE|K.COPY_DST|K.COPY_SRC}),Q=n.createBuffer({size:Math.max(ze,N),usage:K.STORAGE|K.COPY_DST}),W=n.createBuffer({size:Math.max(ze,U),usage:K.STORAGE|K.COPY_DST}),tn=n.createBuffer({size:Math.max(ze,z),usage:K.STORAGE|K.COPY_DST|K.COPY_SRC}),on=n.createBuffer({size:Math.max(ze,L),usage:K.COPY_DST|K.MAP_READ});let rn=0;try{const un=new Uint32Array([v,O,T,0]);n.queue.writeBuffer(Y,0,un),n.queue.writeBuffer(X,0,w.buffer,w.byteOffset,G),n.queue.writeBuffer(H,0,q.buffer,q.byteOffset,k),n.queue.writeBuffer(Q,0,$.buffer,$.byteOffset,N);const Bn=n.createBindGroup({layout:l.getBindGroupLayout(0),entries:[{binding:12,resource:{buffer:Y}},{binding:13,resource:{buffer:X}},{binding:14,resource:{buffer:H}},{binding:15,resource:{buffer:Q}},{binding:16,resource:{buffer:W}},{binding:17,resource:{buffer:tn}}]}),ln=n.createBindGroup({layout:s.getBindGroupLayout(0),entries:[{binding:12,resource:{buffer:Y}},{binding:20,resource:{buffer:W}},{binding:21,resource:{buffer:tn}},{binding:22,resource:{buffer:H}},{binding:23,resource:{buffer:Q}}]}),On=n.createCommandEncoder();for(;rn<F;rn++){On.clearBuffer(W,0,U),On.clearBuffer(tn,0,z);const Z=On.beginComputePass();Z.setPipeline(l),Z.setBindGroup(0,Bn),Z.dispatchWorkgroups(D,1,1),Z.setPipeline(s),Z.setBindGroup(0,ln),Z.dispatchWorkgroups(T,1,1),Z.end()}On.copyBufferToBuffer(H,0,on,0,k),On.copyBufferToBuffer(tn,0,on,k,z),n.queue.submit([On.finish()]),await on.mapAsync(GPUMapMode.READ,0,L);const en=[];try{const Z=on.getMappedRange(0,L),nn=new Float32Array(Z,0,V),xn=new Uint32Array(Z,k,T);q.set(nn);for(let Pn=0;Pn<T;Pn++)xn[Pn]===0&&en.push(Pn)}finally{on.unmap()}if(en.length>0){const Z=new Set(en),nn=new Set;for(const xn of en){const Pn=M(w,v,I,q,T,Z,nn);nn.add(Pn),Z.delete(xn);const Fn=Pn*I;q.set(w.subarray(Fn,Fn+I),xn*I)}}}finally{Y.destroy(),X.destroy(),H.destroy(),Q.destroy(),W.destroy(),tn.destroy(),on.destroy()}return{codebook:q,words:T,iterations:rn}};return{encodeBatch:(w,I,C,F)=>m(()=>S(w,I,C,F)),encodeResidentBatch:(w,I,C,F)=>m(()=>_(w,I,C,F)),topK:(w,I,C,F)=>m(()=>R(w,I,C,F)),trainCodebook:(w,I,C,F,j)=>m(()=>E(w,I,C,F,j)),dispose(){g||(g=!0,p.finally(y))}}}const we={SIMPLE_PINHOLE:0,PINHOLE:1,SIMPLE_RADIAL:2,RADIAL:3,OPENCV:4,OPENCV_FISHEYE:5,FULL_OPENCV:6,FOV:7,SIMPLE_RADIAL_FISHEYE:8,RADIAL_FISHEYE:9,THIN_PRISM_FISHEYE:10,RAD_TAN_THIN_PRISM_FISHEYE:11,SIMPLE_DIVISION:12,DIVISION:13,SIMPLE_FISHEYE:14,FISHEYE:15,EUCM:16,EQUIRECTANGULAR:17};BigInt(-1);const $o={[we.SIMPLE_PINHOLE]:{id:we.SIMPLE_PINHOLE,colmapName:"SIMPLE_PINHOLE",displayName:"Simple Pinhole",paramNames:["f","cx","cy"],family:"pinhole",projectionClass:"none"},[we.PINHOLE]:{id:we.PINHOLE,colmapName:"PINHOLE",displayName:"Pinhole",paramNames:["fx","fy","cx","cy"],family:"pinhole",projectionClass:"none"},[we.SIMPLE_RADIAL]:{id:we.SIMPLE_RADIAL,colmapName:"SIMPLE_RADIAL",displayName:"Simple Radial",paramNames:["f","cx","cy","k"],family:"pinhole",projectionClass:"perspective-radial"},[we.RADIAL]:{id:we.RADIAL,colmapName:"RADIAL",displayName:"Radial",paramNames:["f","cx","cy","k1","k2"],family:"pinhole",projectionClass:"perspective-radial"},[we.OPENCV]:{id:we.OPENCV,colmapName:"OPENCV",displayName:"OpenCV",paramNames:["fx","fy","cx","cy","k1","k2","p1","p2"],family:"pinhole",projectionClass:"perspective-radial"},[we.OPENCV_FISHEYE]:{id:we.OPENCV_FISHEYE,colmapName:"OPENCV_FISHEYE",displayName:"OpenCV Fisheye",paramNames:["fx","fy","cx","cy","k1","k2","k3","k4"],family:"fisheye",projectionClass:"fisheye"},[we.FULL_OPENCV]:{id:we.FULL_OPENCV,colmapName:"FULL_OPENCV",displayName:"Full OpenCV",paramNames:["fx","fy","cx","cy","k1","k2","p1","p2","k3","k4","k5","k6"],family:"pinhole",projectionClass:"perspective-radial"},[we.FOV]:{id:we.FOV,colmapName:"FOV",displayName:"FOV",paramNames:["fx","fy","cx","cy","ω"],family:"pinhole",projectionClass:"fov"},[we.SIMPLE_RADIAL_FISHEYE]:{id:we.SIMPLE_RADIAL_FISHEYE,colmapName:"SIMPLE_RADIAL_FISHEYE",displayName:"Simple Radial Fisheye",paramNames:["f","cx","cy","k"],family:"fisheye",projectionClass:"fisheye"},[we.RADIAL_FISHEYE]:{id:we.RADIAL_FISHEYE,colmapName:"RADIAL_FISHEYE",displayName:"Radial Fisheye",paramNames:["f","cx","cy","k1","k2"],family:"fisheye",projectionClass:"fisheye"},[we.THIN_PRISM_FISHEYE]:{id:we.THIN_PRISM_FISHEYE,colmapName:"THIN_PRISM_FISHEYE",displayName:"Thin Prism Fisheye",paramNames:["fx","fy","cx","cy","k1","k2","p1","p2","k3","k4","sx1","sy1"],family:"fisheye",projectionClass:"fisheye"},[we.RAD_TAN_THIN_PRISM_FISHEYE]:{id:we.RAD_TAN_THIN_PRISM_FISHEYE,colmapName:"RAD_TAN_THIN_PRISM_FISHEYE",displayName:"Rad-Tan Thin Prism",paramNames:["fx","fy","cx","cy","k1","k2","k3","k4","k5","k6","p1","p2","sx1","sy1","sx2","sy2"],family:"fisheye",projectionClass:"fisheye-radtan"},[we.SIMPLE_DIVISION]:{id:we.SIMPLE_DIVISION,colmapName:"SIMPLE_DIVISION",displayName:"Simple Division",paramNames:["f","cx","cy","k"],family:"pinhole",projectionClass:"division"},[we.DIVISION]:{id:we.DIVISION,colmapName:"DIVISION",displayName:"Division",paramNames:["fx","fy","cx","cy","k"],family:"pinhole",projectionClass:"division"},[we.SIMPLE_FISHEYE]:{id:we.SIMPLE_FISHEYE,colmapName:"SIMPLE_FISHEYE",displayName:"Simple Fisheye",paramNames:["f","cx","cy"],family:"fisheye",projectionClass:"fisheye"},[we.FISHEYE]:{id:we.FISHEYE,colmapName:"FISHEYE",displayName:"Fisheye",paramNames:["fx","fy","cx","cy"],family:"fisheye",projectionClass:"fisheye"},[we.EUCM]:{id:we.EUCM,colmapName:"EUCM",displayName:"EUCM",paramNames:["fx","fy","cx","cy","alpha","beta"],family:"pinhole",projectionClass:"eucm"},[we.EQUIRECTANGULAR]:{id:we.EQUIRECTANGULAR,colmapName:"EQUIRECTANGULAR",displayName:"Equirectangular",paramNames:["w","h"],family:"spherical",projectionClass:"spherical"}};Object.values($o).forEach(n=>{Object.freeze(n),Object.freeze(n.paramNames)});Object.freeze($o);new Map(Object.values($o).map(n=>[n.colmapName,n.id]));const Lo={x:0,y:0,j11:1,j12:0,j22:1,det:1,valid:!0};function Zo(n,e,t,o,r,c,i=0,l=0,s=0,u=0,a=Lo){const f=n*n+e*e,d=f*f,x=d*f,g=l!==0||s!==0||u!==0,p=1+t*f+o*d+i*x,b=g?1+l*f+s*d+u*x:1;if(!Number.isFinite(b)||Math.abs(b)<1e-12)return a.x=NaN,a.y=NaN,a.j11=NaN,a.j12=NaN,a.j22=NaN,a.det=NaN,a.valid=!1,!1;const m=g?p/b:p,y=t+2*o*f+3*i*d,B=g?(y*b-p*(l+2*s*f+3*u*d))/(b*b):y,h=2*n*e,P=2*r*e,S=2*c*n;return a.x=n*m+r*h+c*(f+2*n*n),a.y=e*m+r*(f+2*e*e)+c*h,a.j11=m+2*n*n*B+P+6*c*n,a.j12=h*B+2*r*n+c*e*2,a.j22=m+2*e*e*B+6*r*e+S,a.det=a.j11*a.j22-a.j12*a.j12,a.valid=Number.isFinite(a.x)&&Number.isFinite(a.y)&&a.det>0&&a.j11>0&&a.j22>0,a.valid}function Ts(n,e,t,o,r,c,i=0,l=0,s=0,u=0,a=Lo,f=20,d=1e-20,x=Rs){if(t===0&&o===0&&r===0&&c===0&&i===0&&l===0&&s===0&&u===0)return a.x=n,a.y=e,a.valid=!0,!0;let g=n,p=e,b=!1;const m=Lo;for(let P=0;P<f;P++){const S=g*g+p*p,A=S*S,_=A*S,R=l!==0||s!==0||u!==0,M=1+t*S+o*A+i*_,E=R?1+l*S+s*A+u*_:1;if(!Number.isFinite(E)||Math.abs(E)<1e-12){b=!0;break}const w=R?M/E:M,I=t+2*o*S+3*i*A,C=R?(I*E-M*(l+2*s*S+3*u*A))/(E*E):I,F=2*g*p,j=g*w+r*F+c*(S+2*g*g)-n,v=p*w+r*(S+2*p*p)+c*F-e,T=w+2*g*g*C+2*r*p+6*c*g,G=F*C+2*r*g+2*c*p,k=w+2*p*p*C+6*r*p+2*c*g,N=T*k-G*G;if(!Number.isFinite(N)||Math.abs(N)<1e-15)break;const U=(k*j-G*v)/N,z=(T*v-G*j)/N;if(g-=U,p-=z,U*U+z*z<d)break}if(b||!Number.isFinite(g)||!Number.isFinite(p))return a.x=n,a.y=e,a.valid=!1,!1;const y=Zo(g,p,t,o,r,c,i,l,s,u,m),B=Math.hypot(m.x-n,m.y-e),h=y&&B<=x;return h?(a.x=g,a.y=p,a.valid=!0):(a.x=n,a.y=e,a.valid=!1),h}const Rs=.001,$n={SIMPLE_PINHOLE:0,PINHOLE:1,SIMPLE_RADIAL:2,RADIAL:3,OPENCV:4,FULL_OPENCV:5},le=12,sr=1e-9,ei=[{kind:$n.SIMPLE_PINHOLE,numFocal:1,numExtra:0,numParams:3},{kind:$n.PINHOLE,numFocal:2,numExtra:0,numParams:4},{kind:$n.SIMPLE_RADIAL,numFocal:1,numExtra:1,numParams:4},{kind:$n.RADIAL,numFocal:1,numExtra:2,numParams:5},{kind:$n.OPENCV,numFocal:2,numExtra:4,numParams:8},{kind:$n.FULL_OPENCV,numFocal:2,numExtra:8,numParams:12}],mt={x:0,y:0,j11:1,j12:0,j22:1,det:1,valid:!0};function Fs(n){switch(n){case $n.SIMPLE_PINHOLE:return we.SIMPLE_PINHOLE;case $n.PINHOLE:return we.PINHOLE;case $n.SIMPLE_RADIAL:return we.SIMPLE_RADIAL;case $n.RADIAL:return we.RADIAL;case $n.OPENCV:return we.OPENCV;case $n.FULL_OPENCV:return we.FULL_OPENCV}}function vr(n,e,t){const o=e*le;if(t===$n.PINHOLE||t===$n.OPENCV||t===$n.FULL_OPENCV)return[n[o],n[o+1],n[o+2],n[o+3]];const r=n[o];return[r,r,n[o+1],n[o+2]]}function Jo(n,e,t,o){const r=ei[n],c=[];if(e)for(let i=0;i<r.numFocal;i++)c.push(i);if(t&&c.push(r.numFocal,r.numFocal+1),o)for(let i=0;i<r.numExtra;i++)c.push(r.numFocal+2+i);return c}function Vt(n,e,t,o,r,c,i,l){if(!(c>sr))return!1;const s=1/c,u=o*s,a=r*s,f=e*le;let d=u,x=a,g,p,b,m;if(t===$n.SIMPLE_PINHOLE){if(g=n[f],!(g>0))return!1;p=g,b=n[f+1],m=n[f+2]}else if(t===$n.PINHOLE){if(g=n[f],p=n[f+1],!(g>0)||!(p>0))return!1;b=n[f+2],m=n[f+3]}else if(t===$n.SIMPLE_RADIAL){if(g=n[f],!(g>0))return!1;p=g,b=n[f+1],m=n[f+2];const h=n[f+3],P=u*u+a*a,S=1+h*P;d=u*S,x=a*S;const A=S+2*u*u*h,_=2*u*a*h,R=S+2*a*a*h,M=A*R-_*_;if(!Number.isFinite(d)||!Number.isFinite(x)||!(M>0)||!(A>0)||!(R>0))return!1}else if(t===$n.RADIAL){if(g=n[f],!(g>0))return!1;p=g,b=n[f+1],m=n[f+2];const h=n[f+3],P=n[f+4],S=u*u+a*a,A=S*S,_=1+h*S+P*A,R=h+2*P*S;d=u*_,x=a*_;const M=_+2*u*u*R,E=2*u*a*R,w=_+2*a*a*R,I=M*w-E*E;if(!Number.isFinite(d)||!Number.isFinite(x)||!(I>0)||!(M>0)||!(w>0))return!1}else{let h=0,P=0,S=0,A=0,_=0,R=0,M=0,E=0;if(t===$n.OPENCV){if(g=n[f],p=n[f+1],!(g>0)||!(p>0))return!1;b=n[f+2],m=n[f+3],h=n[f+4],P=n[f+5],S=n[f+6],A=n[f+7]}else{if(g=n[f],p=n[f+1],!(g>0)||!(p>0))return!1;b=n[f+2],m=n[f+3],h=n[f+4],P=n[f+5],S=n[f+6],A=n[f+7],_=n[f+8],R=n[f+9],M=n[f+10],E=n[f+11]}if(!Zo(u,a,h,P,S,A,_,R,M,E,mt)||!mt.valid)return!1;d=mt.x,x=mt.y}const y=g*d+b,B=p*x+m;return!Number.isFinite(y)||!Number.isFinite(B)?!1:(i[l]=y,i[l+1]=B,!0)}function ti(n,e,t,o,r,c,i,l,s){if(!(c>sr))return!1;const u=1/c,a=o*u,f=r*u,d=e*le,x=le;let g=a,p=f,b=1,m=0,y=0,B=1,h,P,S,A;if(t===$n.SIMPLE_PINHOLE){if(h=n[d],!(h>0))return!1;P=h,S=n[d+1],A=n[d+2],s[0]=g,s[1]=1,s[2]=0,s[x]=p,s[x+1]=0,s[x+2]=1}else if(t===$n.PINHOLE){if(h=n[d],P=n[d+1],!(h>0)||!(P>0))return!1;S=n[d+2],A=n[d+3],s[0]=g,s[1]=0,s[2]=1,s[3]=0,s[x]=0,s[x+1]=p,s[x+2]=0,s[x+3]=1}else if(t===$n.SIMPLE_RADIAL){if(h=n[d],!(h>0))return!1;P=h,S=n[d+1],A=n[d+2];const C=n[d+3],F=a*a+f*f,j=1+C*F;g=a*j,p=f*j,b=j+2*a*a*C,m=2*a*f*C,y=m,B=j+2*f*f*C;const v=b*B-m*m;if(!Number.isFinite(g)||!Number.isFinite(p)||!(v>0)||!(b>0)||!(B>0))return!1;s[0]=g,s[1]=1,s[2]=0,s[3]=h*a*F,s[x]=p,s[x+1]=0,s[x+2]=1,s[x+3]=P*f*F}else if(t===$n.RADIAL){if(h=n[d],!(h>0))return!1;P=h,S=n[d+1],A=n[d+2];const C=n[d+3],F=n[d+4],j=a*a+f*f,v=j*j,T=1+C*j+F*v,G=C+2*F*j;g=a*T,p=f*T,b=T+2*a*a*G,m=2*a*f*G,y=m,B=T+2*f*f*G;const k=b*B-m*m;if(!Number.isFinite(g)||!Number.isFinite(p)||!(k>0)||!(b>0)||!(B>0))return!1;s[0]=g,s[1]=1,s[2]=0,s[3]=h*a*j,s[4]=h*a*v,s[x]=p,s[x+1]=0,s[x+2]=1,s[x+3]=P*f*j,s[x+4]=P*f*v}else{s.fill(0);let C=0,F=0,j=0,v=0,T=0,G=0,k=0,N=0;if(t===$n.OPENCV){if(h=n[d],P=n[d+1],!(h>0)||!(P>0))return!1;S=n[d+2],A=n[d+3],C=n[d+4],F=n[d+5],j=n[d+6],v=n[d+7]}else{if(h=n[d],P=n[d+1],!(h>0)||!(P>0))return!1;S=n[d+2],A=n[d+3],C=n[d+4],F=n[d+5],j=n[d+6],v=n[d+7],T=n[d+8],G=n[d+9],k=n[d+10],N=n[d+11]}if(!Zo(a,f,C,F,j,v,T,G,k,N,mt)||!mt.valid)return!1;g=mt.x,p=mt.y,b=mt.j11,m=mt.j12,y=mt.j12,B=mt.j22;const U=a*a+f*f,z=U*U;if(t===$n.OPENCV){const L=2*a*f;s[0]=g,s[2]=1,s[4]=h*a*U,s[5]=h*a*z,s[6]=h*L,s[7]=h*(U+2*a*a),s[x+1]=p,s[x+3]=1,s[x+4]=P*f*U,s[x+5]=P*f*z,s[x+6]=P*(U+2*f*f),s[x+7]=P*L}else{const L=z*U,D=1+C*U+F*z+T*L,O=1/(1+G*U+k*z+N*L),V=D*O*O,$=2*a*f;s[0]=g,s[2]=1,s[4]=h*a*U*O,s[5]=h*a*z*O,s[6]=h*$,s[7]=h*(U+2*a*a),s[8]=h*a*L*O,s[9]=-h*a*U*V,s[10]=-h*a*z*V,s[11]=-h*a*L*V,s[x+1]=p,s[x+3]=1,s[x+4]=P*f*U*O,s[x+5]=P*f*z*O,s[x+6]=P*(U+2*f*f),s[x+7]=P*$,s[x+8]=P*f*L*O,s[x+9]=-P*f*U*V,s[x+10]=-P*f*z*V,s[x+11]=-P*f*L*V}}const _=h*g+S,R=P*p+A;if(!Number.isFinite(_)||!Number.isFinite(R))return!1;i[0]=_,i[1]=R;const M=h*b,E=h*m,w=P*y,I=P*B;return l[0]=M*u,l[1]=E*u,l[2]=-(M*a+E*f)*u,l[3]=w*u,l[4]=I*u,l[5]=-(w*a+I*f)*u,!0}function Qo(n,e,t,o,r,c,i){if(t===$n.SIMPLE_PINHOLE||t===$n.PINHOLE)return c[i]=o,c[i+1]=r,!0;const l=e*le;let s=0,u=0,a=0,f=0,d=0,x=0,g=0,p=0;return t===$n.SIMPLE_RADIAL?s=n[l+3]:t===$n.RADIAL?(s=n[l+3],u=n[l+4]):t===$n.OPENCV?(s=n[l+4],u=n[l+5],a=n[l+6],f=n[l+7]):t===$n.FULL_OPENCV&&(s=n[l+4],u=n[l+5],a=n[l+6],f=n[l+7],d=n[l+8],x=n[l+9],g=n[l+10],p=n[l+11]),Ts(o,r,s,u,a,f,d,x,g,p,mt,20,1e-20,.001)&&mt.x*mt.x+mt.y*mt.y<=100?(c[i]=mt.x,c[i+1]=mt.y,!0):(c[i]=o,c[i+1]=r,!1)}function Lr(n,e,t,o,r,c=.1,i=10,l=1){const s=e*le,u=ei[t];for(let p=0;p<u.numParams;p++)if(!Number.isFinite(n[s+p]))return!0;const a=Math.max(1,o,r),[f,d,x,g]=vr(n,e,t);if(f<c*a||f>i*a||d<c*a||d>i*a||o>0&&(x<-o*.5||x>o*1.5)||r>0&&(g<-r*.5||g>r*1.5))return!0;for(let p=0;p<u.numExtra;p++)if(Math.abs(n[s+u.numFocal+2+p])>l)return!0;return!1}var Us=`// ---------------------------------------------------------------------------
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
`;const Sa=new WeakMap;function sn(n,e){return{binding:n,visibility:GPUShaderStage.COMPUTE,buffer:{type:e}}}async function wt(n,e,t,o){const r=n.createBindGroupLayout({label:`keystone-ba:${t}:bgl`,entries:o}),c=n.createPipelineLayout({label:`keystone-ba:${t}:pl`,bindGroupLayouts:[r]}),i=await n.createComputePipelineAsync({label:`keystone-ba:${t}`,layout:c,compute:{module:e,entryPoint:t}});return{layout:r,pipeline:i}}function Gs(n){const e=Sa.get(n);if(e)return e;const t=(async()=>{n.pushErrorScope("validation"),n.pushErrorScope("out-of-memory");try{const o=n.createShaderModule({label:"keystone-gpu-schur-ba",code:Us}),r=sn(0,"uniform"),c=sn(31,"uniform"),[i,l,s,u,a,f,d,x,g,p,b,m,y,B,h,P,S,A]=await Promise.all([wt(n,o,"evalObs",[r,sn(1,"read-only-storage"),sn(2,"read-only-storage"),sn(3,"read-only-storage"),sn(4,"read-only-storage"),sn(5,"storage"),sn(7,"storage"),sn(11,"storage")]),wt(n,o,"reducePoints",[r,sn(12,"read-only-storage"),sn(6,"read-only-storage"),sn(13,"storage"),sn(9,"storage"),sn(11,"storage")]),wt(n,o,"invertPointsAndRhsObs",[r,sn(12,"read-only-storage"),sn(14,"read-only-storage"),sn(6,"read-only-storage"),sn(15,"storage"),sn(9,"storage"),sn(11,"storage")]),wt(n,o,"buildPoseBlocks",[r,sn(2,"read-only-storage"),sn(17,"read-only-storage"),sn(1,"read-only-storage"),sn(8,"read-only-storage"),sn(23,"storage")]),wt(n,o,"buildPoseSchurBlocks",[r,sn(2,"read-only-storage"),sn(17,"read-only-storage"),sn(1,"read-only-storage"),sn(6,"read-only-storage"),sn(8,"read-only-storage"),sn(16,"read-only-storage"),sn(22,"storage")]),wt(n,o,"buildCamBlocksChunked",[r,sn(19,"read-only-storage"),sn(2,"read-only-storage"),sn(18,"read-only-storage"),sn(1,"read-only-storage"),sn(8,"read-only-storage"),sn(26,"storage")]),wt(n,o,"reducePoses",[r,sn(2,"read-only-storage"),sn(17,"read-only-storage"),sn(1,"read-only-storage"),sn(10,"read-only-storage"),sn(8,"read-only-storage"),sn(20,"storage")]),wt(n,o,"reduceCamsChunked",[r,sn(19,"read-only-storage"),sn(18,"read-only-storage"),sn(2,"read-only-storage"),sn(1,"read-only-storage"),sn(10,"read-only-storage"),sn(8,"read-only-storage"),sn(24,"storage")]),wt(n,o,"schurMatVecPoints",[r,sn(12,"read-only-storage"),sn(1,"read-only-storage"),sn(2,"read-only-storage"),sn(8,"read-only-storage"),sn(6,"read-only-storage"),sn(16,"read-only-storage"),sn(27,"read-only-storage"),sn(9,"storage")]),wt(n,o,"backSubstituteX",[r,sn(12,"read-only-storage"),sn(1,"read-only-storage"),sn(2,"read-only-storage"),sn(8,"read-only-storage"),sn(6,"read-only-storage"),sn(16,"read-only-storage"),sn(35,"read-only-storage"),sn(29,"storage")]),wt(n,o,"evalModelChange",[r,sn(1,"read-only-storage"),sn(2,"read-only-storage"),sn(6,"read-only-storage"),sn(8,"read-only-storage"),sn(30,"read-only-storage"),sn(35,"read-only-storage"),sn(11,"storage")]),wt(n,o,"evalTrialCost",[r,sn(1,"read-only-storage"),sn(2,"read-only-storage"),sn(3,"read-only-storage"),sn(4,"read-only-storage"),sn(30,"read-only-storage"),sn(6,"read-only-storage"),sn(11,"storage")]),wt(n,o,"pcgInitSetup",[c,sn(32,"storage"),sn(34,"storage"),sn(39,"storage")]),wt(n,o,"pcgApplyBlocks",[c,sn(33,"read-only-storage"),sn(34,"storage"),sn(36,"read-only-storage"),sn(37,"read-only-storage")]),wt(n,o,"pcgInitDot",[c,sn(32,"storage"),sn(34,"storage"),sn(28,"storage"),sn(39,"storage")]),wt(n,o,"pcgFoldApAndDot",[c,sn(2,"read-only-storage"),sn(19,"read-only-storage"),sn(27,"read-only-storage"),sn(32,"storage"),sn(34,"storage"),sn(21,"read-only-storage"),sn(25,"read-only-storage"),sn(39,"storage")]),wt(n,o,"pcgStepPrimal",[c,sn(32,"storage"),sn(34,"storage"),sn(27,"read-only-storage"),sn(38,"read-only-storage"),sn(39,"storage")]),wt(n,o,"pcgStepBeta",[c,sn(32,"storage"),sn(35,"read-only-storage"),sn(28,"storage"),sn(39,"storage")])]),_=await n.popErrorScope(),R=await n.popErrorScope();return _||R?null:{evalObs:i,reducePoints:l,invertPointsAndRhsObs:s,buildPoseBlocks:u,buildPoseSchurBlocks:a,buildCamBlocksChunked:f,reducePoses:d,reduceCamsChunked:x,schurMatVecPoints:g,backSubstituteX:p,evalModelChange:b,evalTrialCost:m,pcgInitSetup:y,pcgApplyBlocks:B,pcgInitDot:h,pcgFoldApAndDot:P,pcgStepPrimal:S,pcgStepBeta:A}}catch{try{await n.popErrorScope()}catch{}try{await n.popErrorScope()}catch{}return null}})();return Sa.set(n,t),t}function js(n,e,t,o,r){const c=n.createBuffer({label:`keystone-ba:${t}`,size:o,usage:r});return e.push(c),c}function zt(n,e,t){t instanceof ArrayBuffer?n.queue.writeBuffer(e,0,t):n.queue.writeBuffer(e,0,t.buffer,t.byteOffset,t.byteLength)}function Ds(n,e,t){return n.createBindGroup({layout:e.layout,entries:t.map(([o,r])=>({binding:o,resource:{buffer:r}}))})}function na(n,e,t,o,r,c,i){const l=n*n+e*e+t*t;let s,u;if(l<1e-12)s=1-l/6,u=.5-l/24;else{const T=Math.sqrt(l);s=Math.sin(T)/T,u=(1-Math.cos(T))/l}const a=n*n,f=e*e,d=t*t,x=n*e,g=n*t,p=e*t,b=1-u*(f+d),m=u*x-s*t,y=u*g+s*e,B=u*x+s*t,h=1-u*(a+d),P=u*p-s*n,S=u*g-s*e,A=u*p+s*n,_=1-u*(a+f),R=o[r],M=o[r+1],E=o[r+2],w=o[r+3],I=o[r+4],C=o[r+5],F=o[r+6],j=o[r+7],v=o[r+8];c[i]=b*R+m*w+y*F,c[i+1]=b*M+m*I+y*j,c[i+2]=b*E+m*C+y*v,c[i+3]=B*R+h*w+P*F,c[i+4]=B*M+h*I+P*j,c[i+5]=B*E+h*C+P*v,c[i+6]=S*R+A*w+_*F,c[i+7]=S*M+A*I+_*j,c[i+8]=S*E+A*C+_*v}function Ns(n,e,t,o,r,c,i,l){if(!(n>0)||!(o>0)||!(c>0)||!Number.isFinite(n)||!Number.isFinite(o)||!Number.isFinite(c)||!Number.isFinite(e)||!Number.isFinite(t)||!Number.isFinite(r))return!1;const s=1/Math.sqrt(n),u=1/Math.sqrt(o),a=1/Math.sqrt(c),f=e*s*u,d=t*s*a,x=r*u*a,g=1-x*x,p=-(f-x*d),b=f*x-d,m=1-d*d,y=-(x-f*d),B=1-f*f,h=g+f*p+d*b;if(!Number.isFinite(h)||!(h>1e-12)||!(g>0)||!(m>0)||!(B>0))return!1;const P=1/h,S=g*P*s*s,A=p*P*s*u,_=b*P*s*a,R=m*P*u*u,M=y*P*u*a,E=B*P*a*a;return!Number.isFinite(S)||!Number.isFinite(A)||!Number.isFinite(_)||!Number.isFinite(R)||!Number.isFinite(M)||!Number.isFinite(E)?!1:(i[l]=S,i[l+1]=A,i[l+2]=_,i[l+3]=A,i[l+4]=R,i[l+5]=M,i[l+6]=_,i[l+7]=M,i[l+8]=E,!0)}function ri(n,e,t,o,r){if(o===0)return!0;const c=r&&r.length>=o?r:new Float64Array(o);for(let i=0;i<o;i++){const l=i*o;for(let s=0;s<=i;s++){const u=s*o;let a=n[l+s],f=0;for(;f+3<s;f+=4)a-=n[l+f]*n[u+f]+n[l+f+1]*n[u+f+1]+n[l+f+2]*n[u+f+2]+n[l+f+3]*n[u+f+3];for(;f<s;f++)a-=n[l+f]*n[u+f];if(i===s){if(!(a>0)||!Number.isFinite(a))return!1;const d=Math.sqrt(a);n[l+i]=d,c[i]=1/d}else n[l+s]=a*c[s]}}for(let i=0;i<o;i++){const l=i*o;let s=e[i],u=0;for(;u+3<i;u+=4)s-=n[l+u]*t[u]+n[l+u+1]*t[u+1]+n[l+u+2]*t[u+2]+n[l+u+3]*t[u+3];for(;u<i;u++)s-=n[l+u]*t[u];t[i]=s*c[i]}for(let i=o-1;i>=0;i--){const l=t[i]*c[i];if(!Number.isFinite(l))return!1;t[i]=l;const s=i*o;for(let u=0;u<i;u++)t[u]-=n[s+u]*l}return!0}function Jr(n){const e=n>0&&Number.isFinite(n)?n:0;return e<1e-6?1e-6:e>1e32?1e32:e}const Ls=new Float64Array(9);function zs(n){const e=Ls;for(let x=0;x<8;x++){const g=n[0],p=n[1],b=n[2],m=n[3],y=n[4],B=n[5],h=n[6],P=n[7],S=n[8],A=y*S-B*P,_=-(m*S-B*h),R=m*P-y*h,M=g*A+p*_+b*R;if(Math.abs(M)<1e-18||!Number.isFinite(M))return!1;const E=1/M;e[0]=A*E,e[1]=_*E,e[2]=R*E,e[3]=-(p*S-b*P)*E,e[4]=(g*S-b*h)*E,e[5]=-(g*P-p*h)*E,e[6]=(p*B-b*y)*E,e[7]=-(g*B-b*m)*E,e[8]=(g*y-p*m)*E;for(let w=0;w<9;w++)n[w]=.5*(n[w]+e[w])}for(let x=0;x<9;x++)if(!Number.isFinite(n[x]))return!1;const t=n[0],o=n[1],r=n[2],c=n[3],i=n[4],l=n[5],s=n[6],u=n[7],a=n[8],f=t*(i*a-l*u)-o*(c*a-l*s)+r*(c*u-i*s);if(!Number.isFinite(f)||!(f>.99))return!1;let d=0;for(let x=0;x<3;x++)for(let g=0;g<3;g++){const p=n[x]*n[g]+n[3+x]*n[3+g]+n[6+x]*n[6+g],b=x===g?p-1:p;d+=b*b}return Number.isFinite(d)&&d<1e-12}function qs(n,e,t,o,r){const c=e*e,i=t&&t.length>=c?t:new Float64Array(c);i.set(n.subarray(0,c));const l=o&&o.length>=c?o:new Float64Array(c);l.fill(0,0,c);for(let f=0;f<e;f++)l[f*e+f]=1;for(let f=0;f<25;f++){let d=0,x=0;for(let g=0;g<e;g++){x+=i[g*e+g]*i[g*e+g];for(let p=g+1;p<e;p++){const b=i[g*e+p];d+=b*b}}if(d<=1e-24*(x+d)||d===0)break;for(let g=0;g<e-1;g++)for(let p=g+1;p<e;p++){const b=i[g*e+p];if(Math.abs(b)<=1e-24)continue;const m=i[g*e+g],y=i[p*e+p],B=(y-m)/(2*b),h=B===0?1:(B>0?1:-1)/(Math.abs(B)+Math.sqrt(B*B+1)),P=1/Math.sqrt(h*h+1),S=h*P;i[g*e+g]=m-h*b,i[p*e+p]=y+h*b,i[g*e+p]=0,i[p*e+g]=0;for(let A=0;A<e;A++){if(A===g||A===p)continue;const _=i[A*e+g],R=i[A*e+p],M=P*_-S*R,E=S*_+P*R;i[A*e+g]=M,i[g*e+A]=M,i[A*e+p]=E,i[p*e+A]=E}for(let A=0;A<e;A++){const _=l[A*e+g],R=l[A*e+p];l[A*e+g]=P*_-S*R,l[A*e+p]=S*_+P*R}}}let s=0,u=i[0];for(let f=1;f<e;f++){const d=i[f*e+f];d<u&&(u=d,s=f)}const a=r&&r.length>=e?r:new Float64Array(e);for(let f=0;f<e;f++)a[f]=l[f*e+s];return a}function oi(n){const{pointCount:e,alive:t,numKeypoints:o,pointOf:r}=n,c=new Int32Array(e);let i=0;for(let d=0;d<e;d++)t[d]&&(i+=1);for(let d=0;d<o;d++){const x=r[d];x>=0&&t[x]&&(c[x]+=1)}const l=new Int32Array(e+1);for(let d=0;d<e;d++)l[d+1]=l[d]+c[d];const s=l[e],u=new Int32Array(s),a=new Int32Array(s),f=new Int32Array(l.subarray(0,e));for(let d=0;d<o;d++){const x=r[d];if(x>=0&&t[x]){const g=f[x]++;u[g]=d,a[g]=x}}return{numLivePoints:i,obsKp:u,obsPt:a,ptPtr:l}}const To=64,zo=12,br=8,Qr=36,Pa=2048,Ro=128,Aa=1e-6,ka=32;function Vs(n){for(let e=0;e<n.numCameras;e++){const t=n.cameraModel[e];if(t!==$n.SIMPLE_PINHOLE&&t!==$n.PINHOLE&&t!==$n.SIMPLE_RADIAL&&t!==$n.RADIAL&&t!==$n.OPENCV)return!1}return!0}function Ys(n,e,t){const{obsKp:o,ptPtr:r}=t.existingCsr??oi(n),c=t.existingCsr!==void 0,i=[],l=[],s=[],u=[0],a=[];for(let O=0;O<n.pointCount;O++){if(!n.alive[O])continue;const V=r[O],$=r[O+1];a.length=0;let K=!0,Y=-1;for(let H=V;H<$;H++){const Q=o[H];if(c&&n.pointOf[Q]!==O)continue;const W=n.imageOf[Q];n.registered[W]&&(t.includeImages&&!t.includeImages[W]||(W<Y&&(K=!1),Y=W,a.push(Q)))}if(a.length<2)continue;K||a.sort((H,Q)=>n.imageOf[H]-n.imageOf[Q]);const X=i.length;i.push(O);for(let H=0;H<a.length;H++)l.push(a[H]),s.push(X);u.push(l.length)}const f=i.length,d=l.length,x=Int32Array.from(l),g=Int32Array.from(s),p=Int32Array.from(u),b=new Int32Array(d),m=new Int32Array(d),y=new Uint8Array(n.numImages),B=new Uint8Array(n.numCameras),h=new Uint32Array(n.numImages),P=new Uint32Array(n.numCameras);for(let O=0;O<d;O++){const V=n.imageOf[x[O]];b[O]=V;const $=n.imageCamera[V];m[O]=$,y[V]=1,B[$]=1,h[V]+=1,P[$]+=1}const S=new Uint8Array(n.numImages*6);for(let O=0;O<n.numImages;O++)if(!y[O]||e.constantPose[O])for(let V=0;V<6;V++)S[O*6+V]=1;for(const O of e.fixedTranslation)O.image>=0&&O.image<n.numImages&&(S[O.image*6+3+O.axis]=1);let A=0;const _=new Int32Array(n.numImages*6).fill(-1),R=new Int32Array(n.numImages).fill(-1),M=new Int32Array(n.numImages),E=new Int32Array(n.numImages);let w=0;for(let O=0;O<n.numImages;O++){let V=0;for(let $=0;$<6;$++)S[O*6+$]||(V===0&&(R[O]=A),_[O*6+$]=A++,V+=1);M[O]=V,E[O]=w,w+=V*V}const I=new Array(n.numCameras),C=new Int32Array(n.numCameras*le).fill(-1),F=new Int32Array(n.numCameras).fill(-1),j=new Int32Array(n.numCameras);let v=0;for(let O=0;O<n.numCameras;O++){if(!B[O]||t.constantCamera?.[O]){I[O]=[],j[O]=v;continue}const V=Jo(n.cameraModel[O],t.refineFocalLength,t.refinePrincipalPoint,t.refineExtraParams);if(I[O]=V,j[O]=v,V.length>0){F[O]=A;for(let $=0;$<V.length;$++)C[O*le+V[$]]=A++;v+=V.length*V.length}}const T=new Int32Array(n.numImages+1);for(let O=0;O<n.numImages;O++)T[O+1]=T[O]+h[O];const G=new Uint32Array(d),k=new Uint32Array(n.numImages);for(let O=0;O<n.numImages;O++)k[O]=T[O];const N=new Int32Array(n.numCameras+1);for(let O=0;O<n.numCameras;O++)N[O+1]=N[O]+P[O];const U=new Uint32Array(d),z=new Uint32Array(n.numCameras);for(let O=0;O<n.numCameras;O++)z[O]=N[O];const L=new Int32Array(d+1);for(let O=0;O<d;O++){const V=b[O],$=m[O];G[k[V]++]=O,U[z[$]++]=O,L[O+1]=L[O]+M[V]+I[$].length}const D=[],q=[];for(let O=0;O<n.numCameras;O++){if(I[O].length===0)continue;const V=N[O],$=N[O+1];for(let K=V;K<$;K+=Pa){const Y=Math.min(K+Pa,$),X=D.length;D.push(O),q.push(O,K,Y,X)}}return{activePts:i,numPts:f,numObs:d,numY:A,obsKp:x,obsPt:g,obsImg:b,obsCam:m,activePtPtr:p,usedImg:y,usedCam:B,poseParamIdx:_,imgPoseStart:R,imgPoseLen:M,poseBlockOff:E,totalPoseBlockCells:w,imgObsPtr:T,imgObsList:G,camFreeCols:I,camParamIdx:C,camBlockStart:F,camBlockOff:j,totalCamBlockCells:v,camObsPtr:N,camObsList:U,camChunks:Uint32Array.from(q),camChunkCam:Int32Array.from(D),numCamChunks:D.length,obsPtr:L}}function Ws(n,e,t,o,r,c,i,l,s,u,a){return{obsStaticBytes:Math.max(32,n*32),entityStaticBytes:Math.max(160,(o*12+r*28)*4),sceneParamsBytes:Math.max(48,(o+r)*zo*4),ptXyzBytes:Math.max(16,e*16),obsEvalBytes:Math.max(32,n*32),obsJyBytes:Math.max(8,i*8),obsSBytes:Math.max(8,n*8),wgStatsBytes:Math.max(16,s*16),ptPtrBytes:Math.max(16,(e+1)*4),ptNormalBytes:Math.max(48,e*48),ptVinvBytes:Math.max(48,e*48),imgObsListBytes:Math.max(16,n*4),camObsListBytes:Math.max(16,n*4),camChunksBytes:Math.max(16,c*16),vecYBytes:Math.max(16,t*4),poseBlocksBytes:Math.max(16,l*4),camPartialsBytes:Math.max(16,c*br*4),camBlockPartialsBytes:Math.max(16,c*Qr*4),deltaXBytes:Math.max(16,e*16),pcgScalarsBytes:32,pcgXRZBytes:Math.max(16,t*16),pcgBlocksBytes:Math.max(16,u*16),pcgBlockDataBytes:Math.max(16,a*4),rhsYBytes:Math.max(16,t*4),pcgIndirectBytes:64}}function Ks(n,e,t,o,r,c=0){const i=n.maxStorageBufferBindingSize,l=n.maxBufferSize,s=n.maxComputeWorkgroupsPerDimension;if(t>s||o>s||r>s||c>s)return!1;const u=Object.values(e);for(const a of u)if(a>i||a>l)return!1;return!0}function Xs(n,e,t,o,r){const{numPts:c,numObs:i,numY:l,obsKp:s,obsPt:u,obsImg:a,obsCam:f,activePtPtr:d,poseParamIdx:x,imgPoseStart:g,imgPoseLen:p,poseBlockOff:b,imgObsPtr:m,camFreeCols:y,camParamIdx:B,camBlockStart:h,camBlockOff:P,camObsPtr:S,numCamChunks:A,obsPtr:_}=e,R=new ArrayBuffer(t.obsStaticBytes),M=new Uint32Array(R),E=new Float32Array(R);for(let T=0;T<i;T++){const G=T*8,k=s[T],N=f[T];M[G]=u[T],M[G+1]=a[T],M[G+2]=N,M[G+3]=_[T],E[G+4]=n.xy[k*2]-o[N],E[G+5]=n.xy[k*2+1]-r[N],M[G+6]=_[T+1]-_[T],M[G+7]=0}const w=new Int32Array(t.entityStaticBytes/4);for(let T=0;T<n.numImages;T++){const G=T*12,k=T*6;w[G]=x[k],w[G+1]=x[k+1],w[G+2]=x[k+2],w[G+3]=x[k+3],w[G+4]=x[k+4],w[G+5]=x[k+5],w[G+6]=m[T],w[G+7]=m[T+1],w[G+8]=g[T],w[G+9]=p[T],w[G+10]=b[T],w[G+11]=0}const I=n.numImages*12;for(let T=0;T<n.numCameras;T++){const G=I+T*28,k=y[T];w[G]=n.cameraModel[T],w[G+1]=S[T],w[G+2]=S[T+1],w[G+3]=P[T],w[G+4]=k.length,w[G+5]=h[T],w[G+6]=0,w[G+7]=0;const N=T*le;for(let U=0;U<le;U++)w[G+8+U]=B[N+U];for(let U=0;U<k.length&&U<br;U++)w[G+20+U]=k[U]}const C=new ArrayBuffer(48),F=new Uint32Array(C),j=new Float32Array(C);F[0]=i,F[1]=c,F[2]=l,F[3]=n.numImages,F[4]=n.numCameras,F[5]=A,j[6]=1e-4,j[7]=sr,j[8]=1;const v=new Uint32Array(d.buffer,d.byteOffset,d.length);return{obsStaticBufData:R,entityStaticData:w,uniformsData:C,uniformsU32:F,uniformsF32:j,ptPtrU32:v}}function Hs(n,e,t,o){let r=0,c=0;for(let i=0;i<n;i++){const l=t[i];l>0&&(r+=1,c+=l*l+l)}for(let i=0;i<e;i++){const l=o[i].length;l>0&&(r+=1,c+=l*l+l)}return{pcgBlockCount:r,pcgDataLen:c}}function $s(n,e,t,o,r,c,i,l,s,u,a,f){const{imgPoseLen:d,imgPoseStart:x,poseBlockOff:g,camFreeCols:p,camBlockStart:b,camBlockOff:m}=t;let y=0,B=0;for(let h=0;h<n;h++){const P=d[h];if(P===0)continue;const S=x[h],A=y*4;if(o[h]){const _=B,R=g[h];for(let E=0;E<P*P;E++)f[_+E]=r[R+E];B+=P*P;const M=B;for(let E=0;E<P;E++)f[M+E]=c[h*6+E];B+=P,a[A]=S,a[A+1]=P,a[A+2]=_,a[A+3]=M}else{a[A]=S,a[A+1]=P,a[A+2]=4294967295,a[A+3]=B;for(let _=0;_<P;_++)f[B+_]=u[S+_];B+=P}y+=1}for(let h=0;h<e;h++){const P=p[h].length;if(P===0)continue;const S=b[h],A=y*4;if(i[h]){const _=B,R=m[h];for(let E=0;E<P*P;E++)f[_+E]=l[R+E];B+=P*P;const M=B;for(let E=0;E<P;E++)f[M+E]=s[h*le+E];B+=P,a[A]=S,a[A+1]=P,a[A+2]=_,a[A+3]=M}else{a[A]=S,a[A+1]=P,a[A+2]=4294967295,a[A+3]=B;for(let _=0;_<P;_++)f[B+_]=u[S+_];B+=P}y+=1}return B}function Zs(n,e){if(e===0)return[0,0,0];const t=new Float64Array(e),o=new Float64Array(e),r=new Float64Array(e);for(let i=0;i<e;i++)t[i]=n[i*3],o[i]=n[i*3+1],r[i]=n[i*3+2];t.sort(),o.sort(),r.sort();const c=e>>1;return[Number.isFinite(t[c])?t[c]:0,Number.isFinite(o[c])?o[c]:0,Number.isFinite(r[c])?r[c]:0]}function ai(n){return n===$n.PINHOLE||n===$n.OPENCV?[2,3]:[1,2]}function Ia(n,e,t,o,r,c,i){for(let l=0;l<r;l++)n[e+l*r+l]+=c[i+l];for(let l=0;l<r;l++)for(let s=0;s<=l;s++){let u=n[e+l*r+s];for(let a=0;a<s;a++)u-=n[e+l*r+a]*n[e+s*r+a];if(l===s){if(!(u>1e-18)||!Number.isFinite(u))return!1;const a=Math.sqrt(u);n[e+l*r+l]=a,t[o+l]=1/a}else n[e+l*r+s]=u*t[o+s]}return!0}function Ca(n,e,t,o,r,c){const i=new Float64Array(2);let l=0,s=0,u=0;for(let a=0;a<e.numObs;a++){const f=e.obsKp[a],d=e.obsImg[a],x=e.obsCam[a],g=e.obsPt[a],p=d*9,b=d*3,m=g*3,y=c[m],B=c[m+1],h=c[m+2],P=t[p]*y+t[p+1]*B+t[p+2]*h+o[b],S=t[p+3]*y+t[p+4]*B+t[p+5]*h+o[b+1],A=t[p+6]*y+t[p+7]*B+t[p+8]*h+o[b+2];if(!(A>sr)||!Vt(r,x,n.cameraModel[x],P,S,A,i,0))continue;const _=i[0]-n.xy[f*2],R=i[1]-n.xy[f*2+1],M=_*_+R*R;l+=M/(Math.sqrt(1+M)+1),s+=Math.sqrt(M),u+=1}return{cost:l,meanErr:u>0?s/u:0}}function ii(n,e,t,o,r,c,i){const l=n.numImages;for(let u=0;u<l;u++){const a=u*9,f=u*3,d=u*zo;i[d]=e[a],i[d+1]=e[a+1],i[d+2]=e[a+2],i[d+3]=e[a+3],i[d+4]=e[a+4],i[d+5]=e[a+5],i[d+6]=e[a+6],i[d+7]=e[a+7],i[d+8]=e[a+8],i[d+9]=t[f],i[d+10]=t[f+1],i[d+11]=t[f+2]}const s=l*zo;for(let u=0;u<n.numCameras;u++){const a=u*le,f=s+u*le,[d,x]=ai(n.cameraModel[u]);for(let g=0;g<le;g++)i[f+g]=o[a+g];i[f+d]=o[a+d]-r[u],i[f+x]=o[a+x]-c[u]}}function Js(n,e,t,o,r,c,i,l,s,u,a,f,d){ii(n,e,t,o,r,c,i);for(let x=0;x<s;x++){const g=x*3,p=x*4;d[p]=l[g]-u,d[p+1]=l[g+1]-a,d[p+2]=l[g+2]-f,d[p+3]=0}}async function Qs(n,e,t,o){if(!n||!Vs(e))return null;const r=await Gs(n);if(!r)return null;const c=o.gradientTolerance??1e-4,i=Ys(e,t,o),{activePts:l,numPts:s,numObs:u,numY:a,usedImg:f,usedCam:d,poseParamIdx:x,imgPoseStart:g,imgPoseLen:p,poseBlockOff:b,totalPoseBlockCells:m,imgObsList:y,camFreeCols:B,camParamIdx:h,camBlockStart:P,camBlockOff:S,totalCamBlockCells:A,camObsList:_,camChunks:R,camChunkCam:M,numCamChunks:E,obsPtr:w}=i;if(s===0||u===0)return{iterations:0,initialCost:0,finalCost:0,numObservations:0,meanReprojErrorPx:0,converged:!0};for(let Z=0;Z<e.numCameras;Z++)if(d[Z]&&e.cameraModel[Z]>$n.OPENCV)return null;const I=Math.ceil(u/To),C=Math.ceil(s/To),F=Math.max(I,C),j=w[u],{pcgBlockCount:v,pcgDataLen:T}=Hs(e.numImages,e.numCameras,p,B),G=Math.ceil(v/To),k=Ws(u,s,a,e.numImages,e.numCameras,E,j,m,F,v,T);if(!Ks(n.limits,k,F,e.numImages,E,G))return null;const N=new Float64Array(e.rotation),U=new Float64Array(e.translation),z=new Float64Array(e.cameraParams),L=new Float64Array(s*3);for(let Z=0;Z<s;Z++){const nn=l[Z]*3,xn=e.xyz[nn],Pn=e.xyz[nn+1],Fn=e.xyz[nn+2];if(!Number.isFinite(xn)||!Number.isFinite(Pn)||!Number.isFinite(Fn))return null;L[Z*3]=xn,L[Z*3+1]=Pn,L[Z*3+2]=Fn}const[D,q,O]=Zs(L,s),V=new Float64Array(e.numImages*3);for(let Z=0;Z<e.numImages;Z++){const nn=Z*9,xn=Z*3;V[xn]=U[xn]+N[nn]*D+N[nn+1]*q+N[nn+2]*O,V[xn+1]=U[xn+1]+N[nn+3]*D+N[nn+4]*q+N[nn+5]*O,V[xn+2]=U[xn+2]+N[nn+6]*D+N[nn+7]*q+N[nn+8]*O}const $=new Float64Array(e.numCameras),K=new Float64Array(e.numCameras);for(let Z=0;Z<e.numCameras;Z++){const[nn,xn]=ai(e.cameraModel[Z]);$[Z]=z[Z*le+nn],K[Z]=z[Z*le+xn]}const Y=Ca(e,i,N,U,z,L),X=Y.cost;if(!Number.isFinite(X))return null;const H=new Float64Array(N.length),Q=new Float64Array(V.length),W=new Float64Array(z.length),tn=new Float64Array(L.length),on=Xs(e,i,k,$,K),{uniformsData:rn,uniformsF32:un}=on,Bn=new Float32Array(k.sceneParamsBytes/4),ln=new Float32Array(k.ptXyzBytes/4),On=[],en=(Z,nn,xn)=>js(n,On,Z,nn,xn);try{const Z=en("uniforms",48,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST),nn=en("obsStatic",k.obsStaticBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),xn=en("entityStatic",k.entityStaticBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),Pn=en("sceneParams",k.sceneParamsBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),Fn=en("ptXyz",k.ptXyzBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),zn=en("obsEval",k.obsEvalBytes,GPUBufferUsage.STORAGE),Be=en("obsJy",k.obsJyBytes,GPUBufferUsage.STORAGE),_e=en("obsS",k.obsSBytes,GPUBufferUsage.STORAGE),ae=en("wgStats",k.wgStatsBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),De=en("ptPtr",k.ptPtrBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),Oe=en("ptNormal",k.ptNormalBytes,GPUBufferUsage.STORAGE),Ne=en("ptVinv",k.ptVinvBytes,GPUBufferUsage.STORAGE),Gn=en("imgObsList",k.imgObsListBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),te=en("camObsList",k.camObsListBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),Vn=en("camChunks",k.camChunksBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),ge=en("outY",k.vecYBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),Jn=en("inY",k.vecYBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),Cn=en("poseBlocks",k.poseBlocksBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),Te=en("diagY",k.vecYBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),Pe=en("camPartials",k.camPartialsBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),et=en("camBlockPartials",k.camBlockPartialsBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),At=en("deltaX",k.deltaXBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),Ue=en("wgStatsStage",k.wgStatsBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),bn=en("wgStatsStage2",k.wgStatsBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),Mt=en("outYStage",k.vecYBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),Bt=en("poseBlocksStage",k.poseBlocksBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),Ut=en("diagYStage",k.vecYBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),ft=en("camPartialsStage",k.camPartialsBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),at=en("camBlockPartialsStage",k.camBlockPartialsBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),Ot=en("deltaXStage",k.deltaXBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),$e=en("pcgParams",16,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST),gt=en("pcgScalars",k.pcgScalarsBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC),ce=en("pcgScalarsStage",k.pcgScalarsBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),Ze=en("pcgXRZ",k.pcgXRZBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC),Tt=en("pcgXRZStage",k.pcgXRZBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),yt=en("pcgBlocks",k.pcgBlocksBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),Le=en("pcgBlockData",k.pcgBlockDataBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),fn=en("rhsY",k.rhsYBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),ie=en("pcgIndirect",k.pcgIndirectBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.INDIRECT|GPUBufferUsage.COPY_DST),Yn=new Uint32Array(16),it=new Uint32Array([a,v,E,Ro]),Je=new Float32Array(8),tt=new Float32Array(8),Ae=new Float32Array(Math.max(4,a*4)),dt=new Uint32Array(Math.max(4,v*4)),vt=new Float32Array(Math.max(4,T));n.queue.writeBuffer($e,0,it),zt(n,nn,on.obsStaticBufData),zt(n,xn,on.entityStaticData),zt(n,De,on.ptPtrU32),zt(n,Gn,y),zt(n,te,_),E>0&&zt(n,Vn,R);const ye=(dn,kn)=>Ds(n,dn,kn),ue=ye(r.evalObs,[[0,Z],[1,nn],[2,xn],[3,Pn],[4,Fn],[5,zn],[7,Be],[11,ae]]),ct=ye(r.reducePoints,[[0,Z],[12,De],[6,zn],[13,Oe],[9,_e],[11,ae]]),bt=ye(r.invertPointsAndRhsObs,[[0,Z],[12,De],[14,Oe],[6,zn],[15,Ne],[9,_e],[11,ae]]),Nt=ye(r.buildPoseBlocks,[[0,Z],[2,xn],[17,Gn],[1,nn],[8,Be],[23,Te]]),cr=ye(r.buildPoseSchurBlocks,[[0,Z],[2,xn],[17,Gn],[1,nn],[6,zn],[8,Be],[16,Ne],[22,Cn]]),Sr=ye(r.buildCamBlocksChunked,[[0,Z],[19,Vn],[2,xn],[18,te],[1,nn],[8,Be],[26,et]]),ur=ye(r.reducePoses,[[0,Z],[2,xn],[17,Gn],[1,nn],[10,_e],[8,Be],[20,ge]]),Kt=ye(r.reduceCamsChunked,[[0,Z],[19,Vn],[18,te],[2,xn],[1,nn],[10,_e],[8,Be],[24,Pe]]),Pr=ye(r.schurMatVecPoints,[[0,Z],[12,De],[1,nn],[2,xn],[8,Be],[6,zn],[16,Ne],[27,Jn],[9,_e]]),Vr=ye(r.backSubstituteX,[[0,Z],[12,De],[1,nn],[2,xn],[8,Be],[6,zn],[16,Ne],[35,Ze],[29,At]]),Xt=ye(r.evalModelChange,[[0,Z],[1,nn],[2,xn],[6,zn],[8,Be],[30,At],[35,Ze],[11,ae]]),vn=ye(r.evalTrialCost,[[0,Z],[1,nn],[2,xn],[3,Pn],[4,Fn],[30,At],[6,zn],[11,ae]]),Un=ye(r.pcgInitSetup,[[31,$e],[32,gt],[34,Ze],[39,ie]]),re=ye(r.pcgApplyBlocks,[[31,$e],[33,gt],[34,Ze],[36,yt],[37,Le]]),ke=ye(r.pcgInitDot,[[31,$e],[32,gt],[34,Ze],[28,Jn],[39,ie]]),St=ye(r.pcgFoldApAndDot,[[31,$e],[2,xn],[19,Vn],[27,Jn],[32,gt],[34,Ze],[21,ge],[25,Pe],[39,ie]]),Gt=ye(r.pcgStepPrimal,[[31,$e],[32,gt],[34,Ze],[27,Jn],[38,fn],[39,ie]]),Et=ye(r.pcgStepBeta,[[31,$e],[32,gt],[35,Ze],[28,Jn],[39,ie]]),We=async dn=>{if(dn.length===0)return;const kn=dn.map(me=>me.buf.mapAsync(GPUMapMode.READ,0,me.bytes)),Ee=(await Promise.allSettled(kn)).find(me=>me.status==="rejected");try{if(Ee)throw Ee.reason;for(const me of dn)me.dst.set(new Float32Array(me.buf.getMappedRange(0,me.bytes)))}finally{for(const me of dn)try{me.buf.unmap()}catch{}}},Rt=dn=>{if(a!==0){for(let kn=0;kn<a;kn++)dn[kn]=J[kn];if(E>0){for(let kn=0;kn<e.numCameras;kn++){const ee=B[kn].length;if(ee===0)continue;const Ee=P[kn];for(let me=0;me<ee;me++)dn[Ee+me]=0}for(let kn=0;kn<E;kn++){const ee=M[kn],Ee=B[ee].length,me=P[ee],He=kn*br;for(let Ke=0;Ke<Ee;Ke++)dn[me+Ke]+=pn[He+Ke]}}}},J=new Float32Array(Math.max(1,a)),cn=new Float32Array(Math.max(1,a)),pn=new Float32Array(Math.max(1,E*br)),En=new Float32Array(Math.max(1,E*Qr)),_n=new Float32Array(Math.max(1,m)),hn=new Float32Array(F*4),Dn=new Float32Array(F*4),Qn=new Float32Array(s*4),Mn=new Float64Array(a),ne=new Float64Array(a),an=new Float64Array(a),gn=new Float64Array(a),mn=new Float64Array(a),In=new Float64Array(a),wn=new Float64Array(a),Hn=new Float64Array(m),Tn=new Float64Array(m),Nn=new Float64Array(e.numImages*6),Xn=new Uint8Array(e.numImages),pe=new Float64Array(A),be=new Float64Array(A),yn=new Float64Array(e.numCameras*le),qn=new Uint8Array(e.numCameras),xe=async()=>{Js(e,N,V,z,$,K,Bn,L,s,D,q,O,ln),n.queue.writeBuffer(Pn,0,Bn),n.queue.writeBuffer(Fn,0,ln),n.queue.writeBuffer(Z,0,rn);const dn=n.createCommandEncoder(),kn=dn.beginComputePass();kn.setPipeline(r.evalObs.pipeline),kn.setBindGroup(0,ue),kn.dispatchWorkgroups(I),kn.end(),dn.copyBufferToBuffer(ae,0,Ue,0,I*16);const ee=dn.beginComputePass();ee.setPipeline(r.reducePoints.pipeline),ee.setBindGroup(0,ct),ee.dispatchWorkgroups(C),a>0&&e.numImages>0&&(ee.setPipeline(r.buildPoseBlocks.pipeline),ee.setBindGroup(0,Nt),ee.dispatchWorkgroups(e.numImages)),a>0&&E>0&&(ee.setPipeline(r.buildCamBlocksChunked.pipeline),ee.setBindGroup(0,Sr),ee.dispatchWorkgroups(E)),ee.end(),dn.copyBufferToBuffer(ae,0,bn,0,C*16);const Ee=[{buf:Ue,bytes:I*16,dst:hn},{buf:bn,bytes:C*16,dst:Dn}];if(a>0){const jn=dn.beginComputePass();e.numImages>0&&(jn.setPipeline(r.reducePoses.pipeline),jn.setBindGroup(0,ur),jn.dispatchWorkgroups(e.numImages)),E>0&&(jn.setPipeline(r.reduceCamsChunked.pipeline),jn.setBindGroup(0,Kt),jn.dispatchWorkgroups(E)),jn.end(),dn.copyBufferToBuffer(Te,0,Ut,0,a*4),Ee.push({buf:Ut,bytes:a*4,dst:cn}),dn.copyBufferToBuffer(ge,0,Mt,0,a*4),Ee.push({buf:Mt,bytes:a*4,dst:J}),E>0&&(dn.copyBufferToBuffer(et,0,at,0,E*Qr*4),Ee.push({buf:at,bytes:E*Qr*4,dst:En}),dn.copyBufferToBuffer(Pe,0,ft,0,E*br*4),Ee.push({buf:ft,bytes:E*br*4,dst:pn}))}n.queue.submit([dn.finish()]),await We(Ee);let me=0,He=0,Ke=0;for(let jn=0;jn<I;jn++)me+=hn[jn*4],He+=hn[jn*4+1],Ke+=hn[jn*4+3];if(!Number.isFinite(me))return null;let oe=0;for(let jn=0;jn<C;jn++){const Re=Dn[jn*4+2];Re>oe&&(oe=Re)}if(a>0){for(let jn=0;jn<a;jn++)ne[jn]=cn[jn];if(E>0){pe.fill(0);for(let jn=0;jn<E;jn++){const Re=M[jn],Zn=B[Re].length,ut=S[Re],Pt=jn*Qr;let Lt=0;for(let Sn=0;Sn<Zn;Sn++)for(let qe=0;qe<=Sn;qe++)pe[ut+Sn*Zn+qe]+=En[Pt+Lt],Lt+=1}for(let jn=0;jn<e.numCameras;jn++){const Re=B[jn].length;if(Re===0)continue;const Zn=P[jn],ut=S[jn];for(let Pt=0;Pt<Re;Pt++)ne[Zn+Pt]=pe[ut+Pt*Re+Pt]}}Rt(Mn);for(let jn=0;jn<a;jn++){const Re=Math.abs(Mn[jn]);Re>oe&&(oe=Re)}}return{cost:me,meanErr:Ke>0?He/Ke:0,maxGrad:oe}},he=()=>{Tn.set(Hn);for(let dn=0;dn<e.numImages;dn++){const kn=p[dn];if(kn===0)continue;const ee=g[dn],Ee=b[dn];for(let me=0;me<kn;me++){const He=Tn[Ee+me*kn+me]+an[ee+me];wn[ee+me]=He>1e-12&&Number.isFinite(He)?1/He:wn[ee+me]}Xn[dn]=Ia(Tn,Ee,Nn,dn*6,kn,an,ee)?1:0}if(pe.length>0){be.set(pe);for(let dn=0;dn<e.numCameras;dn++){const kn=B[dn].length;if(kn===0)continue;const ee=P[dn],Ee=S[dn];qn[dn]=Ia(be,Ee,yn,dn*le,kn,an,ee)?1:0}}},de=async()=>{let dn=0;for(let oe=0;oe<a;oe++){const jn=ne[oe]+an[oe];wn[oe]=jn>1e-12?1/jn:1;const Re=Math.abs(mn[oe]);if(!Number.isFinite(Re))return-1;Re>dn&&(dn=Re)}if(dn===0)return In.fill(0),0;let kn=0;for(let oe=0;oe<a;oe++){const jn=mn[oe]/dn;kn+=jn*jn}const ee=dn*Math.sqrt(kn);if(!Number.isFinite(ee)||ee<=1e-12)return In.fill(0),0;const Ee=1/ee;for(let oe=0;oe<a;oe++){const jn=mn[oe]*Ee;J[oe]=jn,Ae[oe*4]=0,Ae[oe*4+1]=jn,Ae[oe*4+2]=0,Ae[oe*4+3]=an[oe]}he();const me=$s(e.numImages,e.numCameras,i,Xn,Tn,Nn,qn,be,yn,wn,dt,vt);v>0&&(zt(n,yt,dt.subarray(0,v*4)),zt(n,Le,vt.subarray(0,Math.max(4,me))));const He=Aa*Aa;Je.fill(0),Je[3]=He,zt(n,gt,Je),zt(n,Ze,Ae.subarray(0,a*4)),zt(n,fn,J.subarray(0,a)),Yn[0]=C,Yn[1]=1,Yn[2]=1,Yn[3]=0,Yn[4]=e.numImages,Yn[5]=1,Yn[6]=1,Yn[7]=0,Yn[8]=E,Yn[9]=1,Yn[10]=1,Yn[11]=0,Yn[12]=G,Yn[13]=1,Yn[14]=1,Yn[15]=e.numImages,zt(n,ie,Yn);for(let oe=0;oe<Ro;oe+=ka){const jn=Math.min(ka,Ro-oe),Re=n.createCommandEncoder(),Zn=Re.beginComputePass();oe===0&&(Zn.setPipeline(r.pcgInitSetup.pipeline),Zn.setBindGroup(0,Un),Zn.dispatchWorkgroups(1),G>0&&(Zn.setPipeline(r.pcgApplyBlocks.pipeline),Zn.setBindGroup(0,re),Zn.dispatchWorkgroupsIndirect(ie,48)),Zn.setPipeline(r.pcgInitDot.pipeline),Zn.setBindGroup(0,ke),Zn.dispatchWorkgroups(1));for(let ut=0;ut<jn;ut++)Zn.setPipeline(r.schurMatVecPoints.pipeline),Zn.setBindGroup(0,Pr),Zn.dispatchWorkgroupsIndirect(ie,0),e.numImages>0&&(Zn.setPipeline(r.reducePoses.pipeline),Zn.setBindGroup(0,ur),Zn.dispatchWorkgroupsIndirect(ie,16)),E>0&&(Zn.setPipeline(r.reduceCamsChunked.pipeline),Zn.setBindGroup(0,Kt),Zn.dispatchWorkgroupsIndirect(ie,32)),Zn.setPipeline(r.pcgFoldApAndDot.pipeline),Zn.setBindGroup(0,St),Zn.dispatchWorkgroups(1),Zn.setPipeline(r.pcgStepPrimal.pipeline),Zn.setBindGroup(0,Gt),Zn.dispatchWorkgroups(1),G>0&&(Zn.setPipeline(r.pcgApplyBlocks.pipeline),Zn.setBindGroup(0,re),Zn.dispatchWorkgroupsIndirect(ie,48)),Zn.setPipeline(r.pcgStepBeta.pipeline),Zn.setBindGroup(0,Et),Zn.dispatchWorkgroups(1);if(Zn.end(),Re.copyBufferToBuffer(gt,0,ce,0,32),n.queue.submit([Re.finish()]),await We([{buf:ce,bytes:32,dst:tt}]),tt[4]>.5)break}if(!Number.isFinite(tt[7])||tt[7]>.5)return-1;const Ke=n.createCommandEncoder();Ke.copyBufferToBuffer(Ze,0,Tt,0,a*16),n.queue.submit([Ke.finish()]),await We([{buf:Tt,bytes:a*16,dst:Ae}]);for(let oe=0;oe<a;oe++){const jn=Ae[oe*4]*ee;if(!Number.isFinite(jn))return-1;In[oe]=jn}return ee},Ln=o.refineFocalLength||o.refinePrincipalPoint||o.refineExtraParams,Kn=new Uint8Array(e.numCameras);if(Ln)for(let dn=0;dn<e.numCameras;dn++)B[dn].length===0||o.constantCamera?.[dn]||Lr(z,dn,e.cameraModel[dn],e.cameraWidth[dn],e.cameraHeight[dn])&&(Kn[dn]=1);let se=await xe();if(!se)return null;if(se.maxGrad<=c)return{iterations:0,initialCost:X,finalCost:X,numObservations:u,meanReprojErrorPx:Y.meanErr,converged:!0};let Rn=1e4,Wn=2,An=0,Me=0,rt=0,ht=!1;for(;Me<o.maxIterations;){Me+=1,un[6]=1/Rn,n.queue.writeBuffer(Z,0,rn);let dn=n.createCommandEncoder(),kn=dn.beginComputePass();kn.setPipeline(r.invertPointsAndRhsObs.pipeline),kn.setBindGroup(0,bt),kn.dispatchWorkgroups(C),kn.end(),dn.copyBufferToBuffer(ae,0,Ue,0,C*16);const ee=[{buf:Ue,bytes:C*16,dst:hn}];if(a>0){const Sn=dn.beginComputePass();e.numImages>0&&(Sn.setPipeline(r.buildPoseSchurBlocks.pipeline),Sn.setBindGroup(0,cr),Sn.dispatchWorkgroups(e.numImages),Sn.setPipeline(r.reducePoses.pipeline),Sn.setBindGroup(0,ur),Sn.dispatchWorkgroups(e.numImages)),E>0&&(Sn.setPipeline(r.reduceCamsChunked.pipeline),Sn.setBindGroup(0,Kt),Sn.dispatchWorkgroups(E)),Sn.end(),m>0&&(dn.copyBufferToBuffer(Cn,0,Bt,0,m*4),ee.push({buf:Bt,bytes:m*4,dst:_n})),dn.copyBufferToBuffer(ge,0,Mt,0,a*4),ee.push({buf:Mt,bytes:a*4,dst:J}),E>0&&(dn.copyBufferToBuffer(Pe,0,ft,0,E*br*4),ee.push({buf:ft,bytes:E*br*4,dst:pn}))}n.queue.submit([dn.finish()]),await We(ee);let Ee=!1;for(let Sn=0;Sn<C;Sn++)if(hn[Sn*4+3]>.5){Ee=!0;break}if(Ee){if(An+=1,Rn/=Wn,Wn*=2,An>=10||Rn<1e-32)break;continue}if(a>0){if(m>0)for(let Sn=0;Sn<m;Sn++)Hn[Sn]=_n[Sn];Rt(gn);for(let Sn=0;Sn<a;Sn++)an[Sn]=Jr(ne[Sn])/Rn,mn[Sn]=-Mn[Sn]+gn[Sn]}const me=a===0?0:await de();if(me<0){if(An+=1,Rn/=Wn,Wn*=2,An>=10||Rn<1e-32)break;continue}un[8]=me,n.queue.writeBuffer(Z,0,rn),dn=n.createCommandEncoder(),kn=dn.beginComputePass(),kn.setPipeline(r.backSubstituteX.pipeline),kn.setBindGroup(0,Vr),kn.dispatchWorkgroups(C),kn.end(),kn=dn.beginComputePass(),kn.setPipeline(r.evalModelChange.pipeline),kn.setBindGroup(0,Xt),kn.dispatchWorkgroups(I),kn.end(),dn.copyBufferToBuffer(ae,0,bn,0,I*16),n.queue.submit([dn.finish()]),await We([{buf:bn,bytes:I*16,dst:Dn}]);let He=!1,Ke=0,oe=0;for(let Sn=0;Sn<I;Sn++){if(Dn[Sn*4+3]>.5){He=!0;break}Ke+=Dn[Sn*4],oe+=Dn[Sn*4+1]}if(He){if(An+=1,Rn/=Wn,Wn*=2,An>=10||Rn<1e-32)break;continue}An=0;const jn=-(Ke+.5*oe);H.set(N),Q.set(V),W.set(z);for(let Sn=0;Sn<e.numImages;Sn++){if(!f[Sn])continue;const qe=Sn*6,pt=x[qe],Ve=x[qe+1],ve=x[qe+2],st=pt>=0?In[pt]:0,Qt=Ve>=0?In[Ve]:0,ot=ve>=0?In[ve]:0;(st!==0||Qt!==0||ot!==0)&&na(st,Qt,ot,N,Sn*9,H,Sn*9);const Ie=x[qe+3],Ge=x[qe+4],Se=x[qe+5];Ie>=0&&(Q[Sn*3]+=In[Ie]),Ge>=0&&(Q[Sn*3+1]+=In[Ge]),Se>=0&&(Q[Sn*3+2]+=In[Se])}for(let Sn=0;Sn<e.numCameras;Sn++){const qe=B[Sn];for(let pt=0;pt<qe.length;pt++){const Ve=qe[pt],ve=h[Sn*le+Ve];ve>=0&&(W[Sn*le+Ve]+=In[ve])}}let Re=!1;if(Ln){for(let Sn=0;Sn<e.numCameras;Sn++)if(!(B[Sn].length===0||o.constantCamera?.[Sn]||Kn[Sn])&&Lr(W,Sn,e.cameraModel[Sn],e.cameraWidth[Sn],e.cameraHeight[Sn])){Re=!0;break}}if(Re){if(Rn/=Wn,Wn*=2,Rn<1e-32)break;continue}ii(e,H,Q,W,$,K,Bn),n.queue.writeBuffer(Pn,0,Bn),dn=n.createCommandEncoder(),kn=dn.beginComputePass(),kn.setPipeline(r.evalTrialCost.pipeline),kn.setBindGroup(0,vn),kn.dispatchWorkgroups(I),kn.end(),dn.copyBufferToBuffer(ae,0,Ue,0,I*16),n.queue.submit([dn.finish()]),await We([{buf:Ue,bytes:I*16,dst:hn}]);let Zn=0,ut=!1;for(let Sn=0;Sn<I;Sn++){if(hn[Sn*4+3]>.5){ut=!0;break}Zn+=hn[Sn*4]}if(ut||!Number.isFinite(Zn)){if(Rn/=Wn,Wn*=2,Rn<1e-32)break;continue}const Pt=se.cost-Zn,Lt=jn>0?Pt/jn:-1;if(Lt>.001){const Sn=n.createCommandEncoder();Sn.copyBufferToBuffer(At,0,Ot,0,s*16),n.queue.submit([Sn.finish()]),await We([{buf:Ot,bytes:s*16,dst:Qn}]);let qe=!0;for(let st=0;st<s;st++){const Qt=L[st*3]+Qn[st*4],ot=L[st*3+1]+Qn[st*4+1],Ie=L[st*3+2]+Qn[st*4+2];if(!Number.isFinite(Qt)||!Number.isFinite(ot)||!Number.isFinite(Ie)){qe=!1;break}tn[st*3]=Qt,tn[st*3+1]=ot,tn[st*3+2]=Ie}if(!qe)return null;rt+=1,N.set(H),V.set(Q),z.set(W),L.set(tn);const pt=Math.abs(Pt)<=o.functionTolerance*Math.max(1e-12,se.cost);if(pt||Me>=o.maxIterations){pt&&(ht=!0);break}if(se=await xe(),!se)return null;const Ve=2*Lt-1,ve=Math.max(1/3,1-Ve*Ve*Ve);if(Rn=Math.min(Rn/ve,1e16),Wn=2,se.maxGrad<=c){ht=!0;break}}else if(Rn/=Wn,Wn*=2,Rn<1e-32)break}const kt=new Float64Array(U);if(rt>0){for(let dn=0;dn<e.numImages;dn++){if(!f[dn])continue;const kn=dn*9,ee=dn*3;kt[ee]=V[ee]-(N[kn]*D+N[kn+1]*q+N[kn+2]*O),kt[ee+1]=V[ee+1]-(N[kn+3]*D+N[kn+4]*q+N[kn+5]*O),kt[ee+2]=V[ee+2]-(N[kn+6]*D+N[kn+7]*q+N[kn+8]*O)}e.rotation.set(N),e.translation.set(kt),Ln&&(e.cameraParams.set(z),e.raysDirty=!0);for(let dn=0;dn<s;dn++){const kn=l[dn]*3;e.xyz[kn]=L[dn*3],e.xyz[kn+1]=L[dn*3+1],e.xyz[kn+2]=L[dn*3+2]}}const It=Ca(e,i,N,kt,z,L);return{iterations:Me,initialCost:X,finalCost:It.cost,numObservations:u,meanReprojErrorPx:It.meanErr,converged:ht}}catch{return null}finally{for(const Z of On)try{Z.destroy()}catch{}}}let xo=null,Ma=!1;async function nc(){if(xo)return!0;if(Ma)return!1;Ma=!0;try{const n=await import("./reconstruction-6aVF08-8.js");return typeof n.default=="function"&&await n.default(),xo=n,!0}catch{return!1}}function ec(n,e,t,o,r,c,i,l=100){const s=n.imageCamera[e],u=n.cameraModel[s],a=Jo(u,c,!1,i),f=6+a.length,d=n.rotation.slice(e*9,e*9+9),x=n.translation.slice(e*3,e*3+3),g=n.cameraParams.slice(s*le,(s+1)*le),p=new Float64Array(9),b=new Float64Array(3),m=new Float64Array(le),y=new Float64Array(le),B=new Float64Array(2),h=new Float64Array(6),P=new Float64Array(2*le),S=new Float64Array(f),A=new Float64Array(f),_=new Float64Array(f*f),R=new Float64Array(f*f),M=new Float64Array(f),E=new Float64Array(f),w=new Float64Array(f),I=new Uint8Array(r),C=(v,T,G,k)=>{let N=0,U=0,z=0;k&&(_.fill(0),M.fill(0),I.fill(0));for(let L=0;L<r;L++){const D=t[L*3],q=t[L*3+1],O=t[L*3+2],V=v[0]*D+v[1]*q+v[2]*O,$=v[3]*D+v[4]*q+v[5]*O,K=v[6]*D+v[7]*q+v[8]*O,Y=V+T[0],X=$+T[1],H=K+T[2];if(!k&&!I[L])continue;if(!(H>sr)){if(!k)return{cost:1/0,meanErr:1/0,valid:0};continue}if(!(k?ti(G,0,u,Y,X,H,B,h,P):Vt(G,0,u,Y,X,H,B,0))){if(!k)return{cost:1/0,meanErr:1/0,valid:0};continue}k&&(I[L]=1);const W=B[0]-o[L*2],tn=B[1]-o[L*2+1],on=W*W+tn*tn;if(N+=Math.log1p(on),U+=Math.sqrt(on),z+=1,!k)continue;const rn=1/Math.sqrt(1+on),un=W*rn,Bn=tn*rn,ln=h[0],On=h[1],en=h[2],Z=h[3],nn=h[4],xn=h[5];S[0]=(-On*K+en*$)*rn,S[1]=(ln*K-en*V)*rn,S[2]=(-ln*$+On*V)*rn,S[3]=ln*rn,S[4]=On*rn,S[5]=en*rn,A[0]=(-nn*K+xn*$)*rn,A[1]=(Z*K-xn*V)*rn,A[2]=(-Z*$+nn*V)*rn,A[3]=Z*rn,A[4]=nn*rn,A[5]=xn*rn;for(let Pn=0;Pn<a.length;Pn++){const Fn=a[Pn];S[6+Pn]=P[Fn]*rn,A[6+Pn]=P[le+Fn]*rn}for(let Pn=0;Pn<f;Pn++){M[Pn]+=S[Pn]*un+A[Pn]*Bn;for(let Fn=Pn;Fn<f;Fn++){const zn=S[Pn]*S[Fn]+A[Pn]*A[Fn];_[Pn*f+Fn]+=zn,Pn!==Fn&&(_[Fn*f+Pn]+=zn)}}}return{cost:N,meanErr:z>0?U/z:1/0,valid:z}};let F=1e-4,j=C(d,x,g,!0);if(j.valid<4)return{ok:!1,meanErrPx:1/0};for(let v=0;v<l;v++){R.set(_);for(let G=0;G<f;G++){const k=Math.max(_[G*f+G],1e-12);R[G*f+G]+=F*k,E[G]=-M[G]}if(!ri(R,E,w,f)){if(F*=10,F>1e8)break;continue}na(w[0],w[1],w[2],d,0,p,0),b[0]=x[0]+w[3],b[1]=x[1]+w[4],b[2]=x[2]+w[5],m.set(g);for(let G=0;G<a.length;G++)m[a[G]]+=w[6+G];const T=C(p,b,m,!1);if(T.valid>=4&&T.valid>=j.valid&&T.cost<j.cost){const G=j.cost-T.cost<=1e-10*Math.max(1e-12,j.cost);if(d.set(p),x.set(b),g.set(m),G||v+1>=l){j=T;break}j=C(d,x,g,!0),F=Math.max(F/10,1e-12)}else if(F*=10,F>1e8)break}for(let v=0;v<9;v++)if(!Number.isFinite(d[v]))return{ok:!1,meanErrPx:1/0};for(let v=0;v<3;v++)if(!Number.isFinite(x[v]))return{ok:!1,meanErrPx:1/0};for(let v=0;v<le;v++)if(!Number.isFinite(g[v]))return{ok:!1,meanErrPx:1/0};return y.set(g),n.rotation.set(d,e*9),n.translation.set(x,e*3),a.length>0&&(n.cameraParams.set(y,s*le),n.raysDirty=!0),{ok:!0,meanErrPx:j.meanErr}}function tc(n,e,t,o,r,c,i=12,l=500,s=0){if(t<6)return null;const[u,a,f,d]=vr(o,r,c),x=u>1e-9?1/u:1,g=a>1e-9?1/a:1,p=i*i,b=new Float64Array(2),m=new Uint8Array(t),y=(O,V)=>{let $=0;for(let K=0;K<t;K++){const Y=n[K*3],X=n[K*3+1],H=n[K*3+2],Q=O[0]*Y+O[1]*X+O[2]*H+V[0],W=O[3]*Y+O[4]*X+O[5]*H+V[1],tn=O[6]*Y+O[7]*X+O[8]*H+V[2];if(!(tn>sr)){m[K]=0;continue}if(!Vt(o,r,c,Q,W,tn,b,0)){m[K]=0;continue}const on=b[0]-e[K*2],rn=b[1]-e[K*2+1];on*on+rn*rn<=p?(m[K]=1,$+=1):m[K]=0}return $},B=new Float64Array(2),h=[],P=new Int32Array(t).fill(-1),S=new Float64Array(t*2);for(let O=0;O<t;O++){const V=(e[O*2]-f)*x,$=(e[O*2+1]-d)*g;if(Qo(o,r,c,V,$,B,0)){const K=h.length;P[O]=K,h.push(O),S[K*2]=B[0],S[K*2+1]=B[1]}}const A=h.length;if(A<6)return null;if(xo?.solve_pnp){let O=0,V=0,$=0;for(let H=0;H<A;H++){const Q=h[H]*3;O+=n[Q],V+=n[Q+1],$+=n[Q+2]}O/=A,V/=A,$/=A;const K=new Float32Array(A*3),Y=new Float32Array(A*2);for(let H=0;H<A;H++){const Q=h[H];K[H*3]=n[Q*3]-O,K[H*3+1]=n[Q*3+1]-V,K[H*3+2]=n[Q*3+2]-$,Y[H*2]=u*S[H*2]+f,Y[H*2+1]=a*S[H*2+1]+d}const X=xo.solve_pnp(K,Y,u,a,f,d,i,l,s>>>0);if(X&&X.length>=12+A){const H=new Float64Array(9);for(let tn=0;tn<9;tn++)H[tn]=X[tn];const Q=new Float64Array([X[9]-(H[0]*O+H[1]*V+H[2]*$),X[10]-(H[3]*O+H[4]*V+H[5]*$),X[11]-(H[6]*O+H[7]*V+H[8]*$)]),W=y(H,Q);if(W>=6)return{R:H,t:Q,inliers:m.slice(),inlierCount:W}}}const _=new Float64Array(144),R=new Float64Array(144),M=new Float64Array(144),E=new Float64Array(12),w=new Float64Array(12),I=new Float64Array(9),C=new Float64Array(9),F=new Float64Array(3),j=O=>{const V=O.length;if(V<6)return!1;let $=0,K=0,Y=0;for(let Z=0;Z<V;Z++){const nn=O[Z]*3;$+=n[nn],K+=n[nn+1],Y+=n[nn+2]}$/=V,K/=V,Y/=V;let X=0;for(let Z=0;Z<V;Z++){const nn=O[Z]*3;X+=Math.hypot(n[nn]-$,n[nn+1]-K,n[nn+2]-Y)}const H=X>1e-12?Math.sqrt(3)*V/X:1;_.fill(0);for(let Z=0;Z<V;Z++){const nn=O[Z],xn=P[nn];if(xn<0)continue;const Pn=(n[nn*3]-$)*H,Fn=(n[nn*3+1]-K)*H,zn=(n[nn*3+2]-Y)*H,Be=S[xn*2],_e=S[xn*2+1];w[0]=Pn,w[1]=Fn,w[2]=zn,w[3]=1,w[4]=0,w[5]=0,w[6]=0,w[7]=0,w[8]=-Be*Pn,w[9]=-Be*Fn,w[10]=-Be*zn,w[11]=-Be;for(let ae=0;ae<12;ae++){const De=w[ae];for(let Oe=ae;Oe<12;Oe++)_[ae*12+Oe]+=De*w[Oe]}w[0]=0,w[1]=0,w[2]=0,w[3]=0,w[4]=Pn,w[5]=Fn,w[6]=zn,w[7]=1,w[8]=-_e*Pn,w[9]=-_e*Fn,w[10]=-_e*zn,w[11]=-_e;for(let ae=0;ae<12;ae++){const De=w[ae];for(let Oe=ae;Oe<12;Oe++)_[ae*12+Oe]+=De*w[Oe]}}for(let Z=0;Z<12;Z++)for(let nn=Z+1;nn<12;nn++)_[nn*12+Z]=_[Z*12+nn];const Q=qs(_,12,R,M,E);if(!Q)return!1;I[0]=Q[0],I[1]=Q[1],I[2]=Q[2],I[3]=Q[4],I[4]=Q[5],I[5]=Q[6],I[6]=Q[8],I[7]=Q[9],I[8]=Q[10];let W=Q[3],tn=Q[7],on=Q[11];if(on<0){for(let Z=0;Z<9;Z++)I[Z]=-I[Z];W=-W,tn=-tn,on=-on}const rn=Math.hypot(I[0],I[1],I[2],I[3],I[4],I[5],I[6],I[7],I[8])/Math.sqrt(3);if(!(rn>1e-12)||!Number.isFinite(rn))return!1;for(let Z=0;Z<9;Z++)C[Z]=I[Z]/rn;let un=W/rn,Bn=tn/rn,ln=on/rn;if(C[0]*(C[4]*C[8]-C[5]*C[7])-C[1]*(C[3]*C[8]-C[5]*C[6])+C[2]*(C[3]*C[7]-C[4]*C[6])<0){for(let Z=0;Z<9;Z++)C[Z]=-C[Z];un=-un,Bn=-Bn,ln=-ln}if(!zs(C))return!1;F[0]=un/H-(C[0]*$+C[1]*K+C[2]*Y),F[1]=Bn/H-(C[3]*$+C[4]*K+C[5]*Y),F[2]=ln/H-(C[6]*$+C[7]*K+C[8]*Y);let en=0;for(let Z=0;Z<V;Z++){const nn=O[Z]*3;C[6]*n[nn]+C[7]*n[nn+1]+C[8]*n[nn+2]+F[2]>sr&&(en+=1)}return!(en<V*.5)},v=new Float64Array(9),T=new Float64Array(3);let G=!1;const k=new Uint8Array(t);let N=0,U=(s^2654435769)>>>0||12345;const z=O=>(U^=U<<13,U^=U>>>17,U^=U<<5,(U>>>0)%O),L=Math.max(0,l),D=[];if(j(h)){const O=y(C,F);O>N&&(N=O,G=!0,v.set(C),T.set(F),k.set(m))}for(let O=0;O<L&&N<t*.9;O++){for(D.length=0;D.length<6;){const $=h[z(A)];D.includes($)||D.push($)}if(!j(D))continue;const V=y(C,F);V>N&&(N=V,G=!0,v.set(C),T.set(F),k.set(m))}if(!G||N<6)return null;const q=[];for(let O=0;O<t;O++)k[O]&&P[O]>=0&&q.push(O);if(j(q)){const O=y(C,F);O>=N&&(N=O,v.set(C),T.set(F),k.set(m))}return{R:v,t:T,inliers:k,inlierCount:N}}const rc=900,oc=2e6;function ac(n,e){const t=new Uint32Array(n.pointCount);for(let r=0;r<n.numKeypoints;r++){const c=n.pointOf[r];if(c<0||!n.alive[c])continue;const i=n.imageOf[r];n.registered[i]&&(e&&!e[i]||(t[c]+=1))}let o=0;for(let r=0;r<n.pointCount;r++){const c=t[r];c>=2&&(o+=c*(c+1)*.5)}return o}function ic(n,e,t){const{obsKp:o,ptPtr:r}=t.existingCsr??oi(n),c=t.existingCsr!==void 0,i=t.maxObsPerPoint!==void 0&&t.maxObsPerPoint>=4?Math.floor(t.maxObsPerPoint):0;let l=null;if(i>0){l=new Uint32Array(n.numImages);for(let v=0;v<n.pointCount;v++){if(!n.alive[v])continue;const T=r[v],G=r[v+1];for(let k=T;k<G;k++){const N=o[k];if(c&&n.pointOf[N]!==v)continue;const U=n.imageOf[N];n.registered[U]&&(t.includeImages&&!t.includeImages[U]||(l[U]+=1))}}}const s=[],u=[],a=[],f=[0],d=[];let x=new Uint8Array(0);for(let v=0;v<n.pointCount;v++){if(!n.alive[v])continue;const T=r[v],G=r[v+1];d.length=0;let k=!0,N=-1;for(let z=T;z<G;z++){const L=o[z];if(c&&n.pointOf[L]!==v)continue;const D=n.imageOf[L];n.registered[D]&&(t.includeImages&&!t.includeImages[D]||(D<N&&(k=!1),N=D,d.push(L)))}if(d.length<2)continue;k||d.sort((z,L)=>n.imageOf[z]-n.imageOf[L]);const U=s.length;if(s.push(v),i>0&&l&&d.length>i){const z=d.length;x.length<z?x=new Uint8Array(z):x.fill(0,0,z),x[0]=1,x[z-1]=1;for(let L=1;L<i-1;L++)x[Math.round(L*(z-1)/(i-1))]=1;for(let L=0;L<z;L++){const D=d[L];(x[L]||l[n.imageOf[D]]<24)&&(u.push(D),a.push(U))}}else for(let z=0;z<d.length;z++)u.push(d[z]),a.push(U);f.push(u.length)}const g=s.length,p=u.length,b=Int32Array.from(u),m=Int32Array.from(a),y=Int32Array.from(f),B=new Int32Array(p),h=new Int32Array(p),P=new Uint8Array(n.numImages),S=new Uint8Array(n.numCameras);for(let v=0;v<p;v++){const T=n.imageOf[b[v]];B[v]=T;const G=n.imageCamera[T];h[v]=G,P[T]=1,S[G]=1}const A=new Uint8Array(n.numImages*6);for(let v=0;v<n.numImages;v++)if(!P[v]||e.constantPose[v])for(let T=0;T<6;T++)A[v*6+T]=1;for(const v of e.fixedTranslation)v.image>=0&&v.image<n.numImages&&(A[v.image*6+3+v.axis]=1);let _=0;const R=new Int32Array(n.numImages*6).fill(-1),M=new Int32Array(n.numImages).fill(-1),E=new Int32Array(n.numImages);for(let v=0;v<n.numImages;v++){let T=0;for(let G=0;G<6;G++)A[v*6+G]||(T===0&&(M[v]=_),R[v*6+G]=_++,T+=1);E[v]=T}const w=_,I=new Array(n.numCameras),C=new Int32Array(n.numCameras*le).fill(-1);for(let v=0;v<n.numCameras;v++){if(!S[v]||t.constantCamera?.[v]){I[v]=[];continue}const T=Jo(n.cameraModel[v],t.refineFocalLength,t.refinePrincipalPoint,t.refineExtraParams);I[v]=T;for(let G=0;G<T.length;G++)C[v*le+T[G]]=_++}const F=new Int32Array(_).fill(-1);for(let v=0;v<n.numImages;v++){const T=M[v],G=E[v];for(let k=0;k<G;k++)F[T+k]=v}const j=new Int32Array(p+1);for(let v=0;v<p;v++)j[v+1]=j[v]+E[B[v]]+I[h[v]].length;return{activePts:s,numPts:g,numObs:p,numPoseY:w,numY:_,obsKp:b,obsPt:m,obsImg:B,obsCam:h,activePtPtr:y,usedImg:P,poseParamIdx:R,imgPoseStart:M,imgPoseLen:E,yToImg:F,camFreeCols:I,camParamIdx:C,obsPtr:j}}function Ea(n,e,t){const o=t.gradientTolerance??1e-4,r=ic(n,e,t),{activePts:c,numPts:i,numObs:l,numPoseY:s,numY:u,obsKp:a,obsPt:f,obsImg:d,obsCam:x,activePtPtr:g,usedImg:p,poseParamIdx:b,imgPoseStart:m,imgPoseLen:y,yToImg:B,camFreeCols:h,camParamIdx:P,obsPtr:S}=r;if(i===0||l===0)return{iterations:0,initialCost:0,finalCost:0,numObservations:0,meanReprojErrorPx:0,converged:!0};const A=new Float64Array(n.rotation),_=new Float64Array(n.translation),R=new Float64Array(n.cameraParams),M=new Float64Array(i*3);for(let J=0;J<i;J++){const cn=c[J]*3;M[J*3]=n.xyz[cn],M[J*3+1]=n.xyz[cn+1],M[J*3+2]=n.xyz[cn+2]}const E=new Float64Array(n.rotation.length),w=new Float64Array(n.translation.length),I=new Float64Array(n.cameraParams.length),C=new Float64Array(i*3),F=S[l],j=new Int32Array(l),v=new Uint8Array(l),T=new Int32Array(F),G=new Float64Array(l*2),k=new Float64Array(F),N=new Float64Array(F),U=new Float64Array(l*6);let z=0;for(let J=0;J<i;J++){const cn=g[J+1]-g[J];z+=cn*(cn+1)*.5}const L=u<=rc&&z<=oc,D=L?new Float64Array(F*3):new Float64Array(0),q=L?new Float64Array(u*u):new Float64Array(0),O=L?new Int32Array(0):new Int32Array(n.numImages),V=L?new Uint8Array(0):new Uint8Array(n.numImages);let $=0;const K=L?new Int32Array(0):new Int32Array(n.numCameras).fill(-1),Y=L?new Int32Array(0):new Int32Array(n.numCameras),X=L?new Uint8Array(0):new Uint8Array(n.numCameras);let H=0;if(!L){for(let J=0;J<n.numImages;J++){O[J]=$;const cn=y[J];$+=cn*cn}for(let J=0;J<n.numCameras;J++){Y[J]=H;const cn=h[J];cn.length>0&&(K[J]=P[J*le+cn[0]],H+=cn.length*cn.length)}}const Q=L?new Float64Array(0):new Float64Array($),W=L?new Float64Array(0):new Float64Array($),tn=L?new Float64Array(0):new Float64Array(n.numImages*6),on=L?new Float64Array(0):new Float64Array(H),rn=L?new Float64Array(0):new Float64Array(H),un=L?new Float64Array(0):new Float64Array(n.numCameras*le),Bn=new Float64Array(u),ln=new Float64Array(i*3),On=new Float64Array(u),en=new Float64Array(i*3),Z=new Float64Array(i*9),nn=new Float64Array(i*9),xn=new Float64Array(2),Pn=new Float64Array(6),Fn=new Float64Array(2*le),zn=new Float64Array(12),Be=(J,cn,pn,En)=>{let _n=0,hn=0;for(let Dn=0;Dn<l;Dn++){const Qn=a[Dn],Mn=d[Dn],ne=x[Dn],an=f[Dn],gn=n.cameraModel[ne],mn=Mn*9,In=Mn*3,wn=an*3,Hn=En[wn],Tn=En[wn+1],Nn=En[wn+2],Xn=J[mn]*Hn+J[mn+1]*Tn+J[mn+2]*Nn+cn[In],pe=J[mn+3]*Hn+J[mn+4]*Tn+J[mn+5]*Nn+cn[In+1],be=J[mn+6]*Hn+J[mn+7]*Tn+J[mn+8]*Nn+cn[In+2];if(!(be>sr)||!Vt(pn,ne,gn,Xn,pe,be,xn,0))continue;const yn=xn[0]-n.xy[Qn*2],qn=xn[1]-n.xy[Qn*2+1];_n+=Math.hypot(yn,qn),hn+=1}return hn>0?_n/hn:0},_e=(J,cn,pn,En,_n)=>{let hn=0,Dn=0,Qn=0;_n&&(Bn.fill(0),ln.fill(0),On.fill(0),en.fill(0),Z.fill(0),v.fill(0),L?q.fill(0):(Q.fill(0),on.fill(0)));for(let Mn=0;Mn<l;Mn++){if(!_n&&!v[Mn])continue;const ne=a[Mn],an=d[Mn],gn=x[Mn],mn=f[Mn],In=n.cameraModel[gn],wn=an*9,Hn=an*3,Tn=mn*3,Nn=En[Tn],Xn=En[Tn+1],pe=En[Tn+2],be=J[wn]*Nn+J[wn+1]*Xn+J[wn+2]*pe,yn=J[wn+3]*Nn+J[wn+4]*Xn+J[wn+5]*pe,qn=J[wn+6]*Nn+J[wn+7]*Xn+J[wn+8]*pe,xe=be+cn[Hn],he=yn+cn[Hn+1],de=qn+cn[Hn+2];if(!(de>sr)){if(!_n)return{cost:1/0,meanErr:1/0};j[Mn]=0,G[Mn*2]=0,G[Mn*2+1]=0,U.fill(0,Mn*6,Mn*6+6);continue}if(!(_n?ti(pn,gn,In,xe,he,de,xn,Pn,Fn):Vt(pn,gn,In,xe,he,de,xn,0))){if(!_n)return{cost:1/0,meanErr:1/0};j[Mn]=0,G[Mn*2]=0,G[Mn*2+1]=0,U.fill(0,Mn*6,Mn*6+6);continue}const Kn=xn[0]-n.xy[ne*2],se=xn[1]-n.xy[ne*2+1],Rn=Kn*Kn+se*se,Wn=Math.sqrt(1+Rn);if(hn+=Rn/(Wn+1),Qn+=1,!_n)continue;Dn+=Math.sqrt(Rn),v[Mn]=1;const An=1/Math.sqrt(Wn),Me=Kn*An,rt=se*An;G[Mn*2]=Me,G[Mn*2+1]=rt;const ht=Pn[0],kt=Pn[1],It=Pn[2],dn=Pn[3],kn=Pn[4],ee=Pn[5],Ee=(ht*J[wn]+kt*J[wn+3]+It*J[wn+6])*An,me=(ht*J[wn+1]+kt*J[wn+4]+It*J[wn+7])*An,He=(ht*J[wn+2]+kt*J[wn+5]+It*J[wn+8])*An,Ke=(dn*J[wn]+kn*J[wn+3]+ee*J[wn+6])*An,oe=(dn*J[wn+1]+kn*J[wn+4]+ee*J[wn+7])*An,jn=(dn*J[wn+2]+kn*J[wn+5]+ee*J[wn+8])*An,Re=Mn*6;U[Re]=Ee,U[Re+1]=me,U[Re+2]=He,U[Re+3]=Ke,U[Re+4]=oe,U[Re+5]=jn,ln[Tn]+=Ee*Me+Ke*rt,ln[Tn+1]+=me*Me+oe*rt,ln[Tn+2]+=He*Me+jn*rt;const Zn=mn*9,ut=Ee*Ee+Ke*Ke,Pt=Ee*me+Ke*oe,Lt=Ee*He+Ke*jn,Sn=me*me+oe*oe,qe=me*He+oe*jn,pt=He*He+jn*jn;Z[Zn]+=ut,Z[Zn+1]+=Pt,Z[Zn+2]+=Lt,Z[Zn+3]+=Pt,Z[Zn+4]+=Sn,Z[Zn+5]+=qe,Z[Zn+6]+=Lt,Z[Zn+7]+=qe,Z[Zn+8]+=pt,en[Tn]+=ut,en[Tn+1]+=Sn,en[Tn+2]+=pt,zn[0]=-kt*qn+It*yn,zn[1]=ht*qn-It*be,zn[2]=-ht*yn+kt*be,zn[3]=ht,zn[4]=kt,zn[5]=It,zn[6]=-kn*qn+ee*yn,zn[7]=dn*qn-ee*be,zn[8]=-dn*yn+kn*be,zn[9]=dn,zn[10]=kn,zn[11]=ee;let Ve=0;const ve=S[Mn],st=ve*3;for(let ot=0;ot<6;ot++){const Ie=b[an*6+ot];if(Ie<0)continue;const Ge=zn[ot]*An,Se=zn[6+ot]*An,Fe=ve+Ve;T[Fe]=Ie,k[Fe]=Ge,N[Fe]=Se,Bn[Ie]+=Ge*Me+Se*rt,On[Ie]+=Ge*Ge+Se*Se,L&&(D[st+Ve*3]=Ge*Ee+Se*Ke,D[st+Ve*3+1]=Ge*me+Se*oe,D[st+Ve*3+2]=Ge*He+Se*jn),Ve+=1}const Qt=h[gn];for(let ot=0;ot<Qt.length;ot++){const Ie=Qt[ot],Ge=P[gn*le+Ie];if(Ge<0)continue;const Se=Fn[Ie]*An,Fe=Fn[le+Ie]*An,Qe=ve+Ve;T[Qe]=Ge,k[Qe]=Se,N[Qe]=Fe,Bn[Ge]+=Se*Me+Fe*rt,On[Ge]+=Se*Se+Fe*Fe,L&&(D[st+Ve*3]=Se*Ee+Fe*Ke,D[st+Ve*3+1]=Se*me+Fe*oe,D[st+Ve*3+2]=Se*He+Fe*jn),Ve+=1}if(j[Mn]=Ve,L&&Ve>0)if(y[an]===6){const Ie=m[an],Ge=k[ve],Se=N[ve],Fe=k[ve+1],Qe=N[ve+1],Ft=k[ve+2],_t=N[ve+2],Ct=k[ve+3],Yt=N[ve+3],lr=k[ve+4],fr=N[ve+4],dr=k[ve+5],pr=N[ve+5];let Ye=Ie*u+Ie;q[Ye]+=Ge*Ge+Se*Se,Ye+=u,q[Ye]+=Fe*Ge+Qe*Se,q[Ye+1]+=Fe*Fe+Qe*Qe,Ye+=u,q[Ye]+=Ft*Ge+_t*Se,q[Ye+1]+=Ft*Fe+_t*Qe,q[Ye+2]+=Ft*Ft+_t*_t,Ye+=u,q[Ye]+=Ct*Ge+Yt*Se,q[Ye+1]+=Ct*Fe+Yt*Qe,q[Ye+2]+=Ct*Ft+Yt*_t,q[Ye+3]+=Ct*Ct+Yt*Yt,Ye+=u,q[Ye]+=lr*Ge+fr*Se,q[Ye+1]+=lr*Fe+fr*Qe,q[Ye+2]+=lr*Ft+fr*_t,q[Ye+3]+=lr*Ct+fr*Yt,q[Ye+4]+=lr*lr+fr*fr,Ye+=u,q[Ye]+=dr*Ge+pr*Se,q[Ye+1]+=dr*Fe+pr*Qe,q[Ye+2]+=dr*Ft+pr*_t,q[Ye+3]+=dr*Ct+pr*Yt,q[Ye+4]+=dr*lr+pr*fr,q[Ye+5]+=dr*dr+pr*pr;for(let Or=6;Or<Ve;Or++){const Ar=T[ve+Or]*u,kr=k[ve+Or],Ir=N[ve+Or];q[Ar+Ie]+=kr*Ge+Ir*Se,q[Ar+Ie+1]+=kr*Fe+Ir*Qe,q[Ar+Ie+2]+=kr*Ft+Ir*_t,q[Ar+Ie+3]+=kr*Ct+Ir*Yt,q[Ar+Ie+4]+=kr*lr+Ir*fr,q[Ar+Ie+5]+=kr*dr+Ir*pr;for(let Yr=6;Yr<=Or;Yr++)q[Ar+T[ve+Yr]]+=kr*k[ve+Yr]+Ir*N[ve+Yr]}}else for(let Ie=0;Ie<Ve;Ie++){const Ge=T[ve+Ie],Se=k[ve+Ie],Fe=N[ve+Ie];for(let Qe=Ie;Qe<Ve;Qe++){const Ft=T[ve+Qe];q[Ft*u+Ge]+=Se*k[ve+Qe]+Fe*N[ve+Qe]}}else if(!L&&Ve>0){const ot=y[an];if(ot>0){const Ge=O[an];for(let Se=0;Se<ot;Se++){const Fe=ve+Se,Qe=k[Fe],Ft=N[Fe];for(let _t=Se;_t<ot;_t++){const Ct=ve+_t;Q[Ge+_t*ot+Se]+=Qe*k[Ct]+Ft*N[Ct]}}}const Ie=Qt.length;if(Ie>0){const Ge=Y[gn],Se=ve+ot;for(let Fe=0;Fe<Ie;Fe++){const Qe=Se+Fe,Ft=k[Qe],_t=N[Qe];for(let Ct=Fe;Ct<Ie;Ct++){const Yt=Se+Ct;on[Ge+Ct*Ie+Fe]+=Ft*k[Yt]+_t*N[Yt]}}}}}return{cost:hn,meanErr:Qn>0?Dn/Qn:0}};let ae=_e(A,_,R,M,!0);const De=ae.cost,Oe=()=>{let J=0;for(let cn=0;cn<u;cn++){const pn=Math.abs(Bn[cn]);pn>J&&(J=pn)}for(let cn=0;cn<i*3;cn++){const pn=Math.abs(ln[cn]);pn>J&&(J=pn)}return J};if(Oe()<=o)return{iterations:0,initialCost:De,finalCost:ae.cost,numObservations:l,meanReprojErrorPx:ae.meanErr,converged:!0};const Ne=new Float64Array(u),Gn=new Float64Array(i*3),te=new Float64Array(u),Vn=new Float64Array(u),ge=new Float64Array(i*3),Jn=new Float64Array(i*3),Cn=L?new Float64Array(u*u):new Float64Array(0),Te=L?new Float64Array(u):new Float64Array(0);let Pe=L?new Float64Array(216):new Float64Array(0);const et=L?new Int32Array(u):new Int32Array(0),At=L?new Int32Array(u):new Int32Array(0);let Ue=L?new Int32Array(Math.min(u,128)):new Int32Array(0),bn=L?new Float64Array(216):new Float64Array(0),Mt=L?new Int32Array(32):new Int32Array(0),Bt=L?new Int32Array(32):new Int32Array(0),Ut=L?new Int32Array(32):new Int32Array(0),ft=0;const at=L?new Float64Array(0):new Float64Array(u),Ot=L?new Float64Array(0):new Float64Array(u),$e=L?new Float64Array(0):new Float64Array(u),gt=L?new Float64Array(0):new Float64Array(u),ce=L?new Float64Array(0):new Float64Array(u);let Ze=L?new Float64Array(0):new Float64Array(32),Tt=L?new Float64Array(0):new Float64Array(32);const yt=L?new Float64Array(0):new Float64Array(18),Le=L?new Float64Array(0):new Float64Array(18),fn=L?new Int32Array(0):new Int32Array(n.numCameras),ie=L?new Int32Array(0):new Int32Array(n.numCameras),Yn=L?new Float64Array(0):new Float64Array(n.numCameras*le*3),it=L?new Float64Array(0):new Float64Array(le*3);let Je=0;const tt=(J,cn)=>{cn.fill(0);for(let pn=0;pn<i;pn++){const En=g[pn],_n=g[pn+1],hn=_n-En;if(hn>Ze.length){let In=Ze.length;for(;In<hn;)In*=2;Ze=new Float64Array(In),Tt=new Float64Array(In)}let Dn=0,Qn=0,Mn=0;for(let In=En;In<_n;In++){const wn=j[In],Hn=In-En;if(wn===0){Ze[Hn]=0,Tt[Hn]=0;continue}const Tn=S[In];let Nn=0,Xn=0;for(let be=0;be<wn;be++){const yn=Tn+be,qn=J[T[yn]];Nn+=k[yn]*qn,Xn+=N[yn]*qn}Ze[Hn]=Nn,Tt[Hn]=Xn;const pe=In*6;Dn+=U[pe]*Nn+U[pe+3]*Xn,Qn+=U[pe+1]*Nn+U[pe+4]*Xn,Mn+=U[pe+2]*Nn+U[pe+5]*Xn}const ne=pn*9,an=nn[ne]*Dn+nn[ne+1]*Qn+nn[ne+2]*Mn,gn=nn[ne+3]*Dn+nn[ne+4]*Qn+nn[ne+5]*Mn,mn=nn[ne+6]*Dn+nn[ne+7]*Qn+nn[ne+8]*Mn;for(let In=En;In<_n;In++){const wn=j[In];if(wn===0)continue;const Hn=In-En,Tn=In*6,Nn=Ze[Hn]-(U[Tn]*an+U[Tn+1]*gn+U[Tn+2]*mn),Xn=Tt[Hn]-(U[Tn+3]*an+U[Tn+4]*gn+U[Tn+5]*mn),pe=S[In];for(let be=0;be<wn;be++){const yn=pe+be;cn[T[yn]]+=k[yn]*Nn+N[yn]*Xn}}}for(let pn=0;pn<u;pn++)cn[pn]+=Ne[pn]*J[pn]},Ae=u-s,dt=L&&Ae>0?new Int32Array(Ae):new Int32Array(0),vt=L&&Ae>0?new Int32Array(Ae):new Int32Array(0);let ye=L&&Ae>0?new Int32Array(Math.min(Ae,16)):new Int32Array(0),ue=L&&Ae>0?new Float64Array(Math.min(Ae,16)*3):new Float64Array(0),ct=0;const bt=J=>{if(J>Ue.length){let cn=Ue.length;for(;cn<J;)cn*=2;const pn=new Int32Array(cn);pn.set(Ue),Ue=pn}if(J*3>bn.length){let cn=bn.length;for(;cn<J*3;)cn*=2;const pn=new Float64Array(cn);pn.set(bn),bn=pn,Pe=new Float64Array(cn)}},Nt=J=>{if(J>ye.length){let cn=ye.length;for(;cn<J;)cn*=2;const pn=new Int32Array(cn);pn.set(ye),ye=pn}if(J*3>ue.length){let cn=ue.length;for(;cn<J*3;)cn*=2;const pn=new Float64Array(cn);pn.set(ue),ue=pn}},cr=()=>{Cn.set(q);for(let J=0;J<u;J++)Cn[J*u+J]+=Ne[J];for(let J=0;J<i;J++){const cn=g[J],pn=g[J+1];let En=0,_n=-1,hn=!0,Dn=0;ct+=1,ct===2147483647&&(dt.fill(0),ct=1);let Qn=0;const Mn=pn-cn;for(let yn=cn;yn<pn;yn++)Qn+=j[yn];if(Qn===0)continue;if(bt(Qn),Mn>Mt.length){let yn=Mt.length;for(;yn<Mn;)yn*=2;Mt=new Int32Array(yn),Bt=new Int32Array(yn),Ut=new Int32Array(yn)}Ae>0&&Nt(Math.min(Ae,Qn));let ne=0;for(let yn=cn;yn<pn;yn++){const qn=j[yn];if(qn===0)continue;const xe=S[yn],he=xe*3,de=d[yn],Ln=y[de];if(Ln>0){const Kn=m[de];if(Kn<=_n){hn=!1;break}_n=Kn+Ln-1,Mt[ne]=Kn,Bt[ne]=Ln,Ut[ne]=En*3,ne+=1;for(let se=0;se<Ln;se++){const Rn=En++;Ue[Rn]=Kn+se;const Wn=Rn*3,An=he+se*3;bn[Wn]=D[An],bn[Wn+1]=D[An+1],bn[Wn+2]=D[An+2]}}for(let Kn=Ln;Kn<qn;Kn++){const se=T[xe+Kn],Rn=he+Kn*3,Wn=se-s;let An;if(dt[Wn]===ct)An=vt[Wn];else{An=Dn++,dt[Wn]=ct,vt[Wn]=An,ye[An]=se;const rt=An*3;ue[rt]=0,ue[rt+1]=0,ue[rt+2]=0}const Me=An*3;ue[Me]+=D[Rn],ue[Me+1]+=D[Rn+1],ue[Me+2]+=D[Rn+2]}}const an=En;if(hn){if(Dn>0){for(let yn=1;yn<Dn;yn++){const qn=ye[yn],xe=ue[yn*3],he=ue[yn*3+1],de=ue[yn*3+2];let Ln=yn-1;for(;Ln>=0&&ye[Ln]>qn;)ye[Ln+1]=ye[Ln],ue[(Ln+1)*3]=ue[Ln*3],ue[(Ln+1)*3+1]=ue[Ln*3+1],ue[(Ln+1)*3+2]=ue[Ln*3+2],Ln-=1;ye[Ln+1]=qn,ue[(Ln+1)*3]=xe,ue[(Ln+1)*3+1]=he,ue[(Ln+1)*3+2]=de}bt(En+Dn);for(let yn=0;yn<Dn;yn++){const qn=En++;Ue[qn]=ye[yn],bn[qn*3]=ue[yn*3],bn[qn*3+1]=ue[yn*3+1],bn[qn*3+2]=ue[yn*3+2]}}}else{ft+=1,ft===2147483647&&(et.fill(0),ft=1),En=0;for(let yn=cn;yn<pn;yn++){const qn=j[yn];if(qn===0)continue;const xe=S[yn],he=xe*3;for(let de=0;de<qn;de++){const Ln=T[xe+de];let Kn;et[Ln]===ft?Kn=At[Ln]:(Kn=En++,et[Ln]=ft,At[Ln]=Kn,bt(En),Ue[Kn]=Ln,bn[Kn*3]=0,bn[Kn*3+1]=0,bn[Kn*3+2]=0),bn[Kn*3]+=D[he+de*3],bn[Kn*3+1]+=D[he+de*3+1],bn[Kn*3+2]+=D[he+de*3+2]}}}if(En===0)continue;const gn=J*9,mn=nn[gn],In=nn[gn+1],wn=nn[gn+2],Hn=nn[gn+3],Tn=nn[gn+4],Nn=nn[gn+5],Xn=nn[gn+6],pe=nn[gn+7],be=nn[gn+8];for(let yn=0;yn<En;yn++){const qn=yn*3,xe=bn[qn],he=bn[qn+1],de=bn[qn+2];Pe[qn]=xe*mn+he*Hn+de*Xn,Pe[qn+1]=xe*In+he*Tn+de*pe,Pe[qn+2]=xe*wn+he*Nn+de*be}if(hn){for(let yn=0;yn<ne;yn++){const qn=Mt[yn],xe=Bt[yn],he=Ut[yn];for(let Ln=0;Ln<yn;Ln++){const Kn=Mt[Ln],se=Bt[Ln],Rn=Ut[Ln];if(se===6){const Wn=bn[Rn],An=bn[Rn+1],Me=bn[Rn+2],rt=bn[Rn+3],ht=bn[Rn+4],kt=bn[Rn+5],It=bn[Rn+6],dn=bn[Rn+7],kn=bn[Rn+8],ee=bn[Rn+9],Ee=bn[Rn+10],me=bn[Rn+11],He=bn[Rn+12],Ke=bn[Rn+13],oe=bn[Rn+14],jn=bn[Rn+15],Re=bn[Rn+16],Zn=bn[Rn+17];let ut=qn*u+Kn;for(let Pt=0;Pt<xe;Pt++){const Lt=he+Pt*3,Sn=Pe[Lt],qe=Pe[Lt+1],pt=Pe[Lt+2];Cn[ut]-=Sn*Wn+qe*An+pt*Me,Cn[ut+1]-=Sn*rt+qe*ht+pt*kt,Cn[ut+2]-=Sn*It+qe*dn+pt*kn,Cn[ut+3]-=Sn*ee+qe*Ee+pt*me,Cn[ut+4]-=Sn*He+qe*Ke+pt*oe,Cn[ut+5]-=Sn*jn+qe*Re+pt*Zn,ut+=u}}else{let Wn=qn*u+Kn;for(let An=0;An<xe;An++){const Me=he+An*3,rt=Pe[Me],ht=Pe[Me+1],kt=Pe[Me+2];for(let It=0;It<se;It++){const dn=Rn+It*3;Cn[Wn+It]-=rt*bn[dn]+ht*bn[dn+1]+kt*bn[dn+2]}Wn+=u}}}let de=qn*u+qn;for(let Ln=0;Ln<xe;Ln++){const Kn=he+Ln*3,se=Pe[Kn],Rn=Pe[Kn+1],Wn=Pe[Kn+2];for(let An=0;An<=Ln;An++){const Me=he+An*3;Cn[de+An]-=se*bn[Me]+Rn*bn[Me+1]+Wn*bn[Me+2]}de+=u}}for(let yn=0;yn<Dn;yn++){const qn=an+yn,xe=qn*3,he=Ue[qn]*u,de=Pe[xe],Ln=Pe[xe+1],Kn=Pe[xe+2];for(let se=0;se<ne;se++){const Rn=Mt[se],Wn=Bt[se],An=Ut[se],Me=he+Rn;if(Wn===6)Cn[Me]-=de*bn[An]+Ln*bn[An+1]+Kn*bn[An+2],Cn[Me+1]-=de*bn[An+3]+Ln*bn[An+4]+Kn*bn[An+5],Cn[Me+2]-=de*bn[An+6]+Ln*bn[An+7]+Kn*bn[An+8],Cn[Me+3]-=de*bn[An+9]+Ln*bn[An+10]+Kn*bn[An+11],Cn[Me+4]-=de*bn[An+12]+Ln*bn[An+13]+Kn*bn[An+14],Cn[Me+5]-=de*bn[An+15]+Ln*bn[An+16]+Kn*bn[An+17];else for(let rt=0;rt<Wn;rt++){const ht=An+rt*3;Cn[Me+rt]-=de*bn[ht]+Ln*bn[ht+1]+Kn*bn[ht+2]}}for(let se=0;se<=yn;se++){const Rn=an+se,Wn=Rn*3;Cn[he+Ue[Rn]]-=de*bn[Wn]+Ln*bn[Wn+1]+Kn*bn[Wn+2]}}}else for(let yn=0;yn<En;yn++){const qn=yn*3,xe=Ue[yn],he=xe*u,de=Pe[qn],Ln=Pe[qn+1],Kn=Pe[qn+2];for(let se=yn;se<En;se++){const Rn=se*3,Wn=Ue[se],An=de*bn[Rn]+Ln*bn[Rn+1]+Kn*bn[Rn+2];xe>=Wn?Cn[he+Wn]-=An:Cn[Wn*u+xe]-=An}}}return ri(Cn,te,Vn,u,Te)},Sr=(J,cn,pn,En,_n,hn)=>{for(let Dn=0;Dn<_n;Dn++)J[cn+Dn*_n+Dn]+=Ne[hn+Dn];for(let Dn=0;Dn<_n;Dn++)for(let Qn=0;Qn<=Dn;Qn++){let Mn=J[cn+Dn*_n+Qn];for(let ne=0;ne<Qn;ne++)Mn-=J[cn+Dn*_n+ne]*J[cn+Qn*_n+ne];if(Dn===Qn){if(!(Mn>1e-18)||!Number.isFinite(Mn))return!1;const ne=Math.sqrt(Mn);J[cn+Dn*_n+Dn]=ne,pn[En+Dn]=1/ne}else J[cn+Dn*_n+Qn]=Mn*pn[En+Qn]}return!0},ur=()=>{W.set(Q),on.length>0&&rn.set(on);for(let J=0;J<i;J++){const cn=g[J],pn=g[J+1],En=J*9,_n=nn[En],hn=nn[En+1],Dn=nn[En+2],Qn=nn[En+4],Mn=nn[En+5],ne=nn[En+8];Je+=1,Je===2147483647&&(fn.fill(0),Je=1);let an=0;for(let gn=cn;gn<pn;gn++){if(!v[gn]||j[gn]===0)continue;const In=S[gn],wn=gn*6,Hn=U[wn],Tn=U[wn+1],Nn=U[wn+2],Xn=U[wn+3],pe=U[wn+4],be=U[wn+5],yn=d[gn],qn=y[yn];if(qn>0){for(let he=0;he<qn;he++){const de=In+he,Ln=k[de],Kn=N[de],se=Ln*Hn+Kn*Xn,Rn=Ln*Tn+Kn*pe,Wn=Ln*Nn+Kn*be,An=he*3;yt[An]=se,yt[An+1]=Rn,yt[An+2]=Wn,Le[An]=se*_n+Rn*hn+Wn*Dn,Le[An+1]=se*hn+Rn*Qn+Wn*Mn,Le[An+2]=se*Dn+Rn*Mn+Wn*ne}const xe=O[yn];for(let he=0;he<qn;he++){const de=he*3,Ln=Le[de],Kn=Le[de+1],se=Le[de+2],Rn=xe+he*qn;for(let Wn=0;Wn<=he;Wn++){const An=Wn*3;W[Rn+Wn]-=Ln*yt[An]+Kn*yt[An+1]+se*yt[An+2]}}}if(on.length>0){const xe=x[gn],he=h[xe].length;if(he>0){const de=xe*le*3;fn[xe]!==Je&&(fn[xe]=Je,ie[an++]=xe,Yn.fill(0,de,de+he*3));const Ln=In+qn;for(let Kn=0;Kn<he;Kn++){const se=Ln+Kn,Rn=k[se],Wn=N[se],An=de+Kn*3;Yn[An]+=Rn*Hn+Wn*Xn,Yn[An+1]+=Rn*Tn+Wn*pe,Yn[An+2]+=Rn*Nn+Wn*be}}}}if(an>0)for(let gn=0;gn<an;gn++){const mn=ie[gn],In=h[mn].length,wn=mn*le*3;for(let Tn=0;Tn<In;Tn++){const Nn=Tn*3,Xn=Yn[wn+Nn],pe=Yn[wn+Nn+1],be=Yn[wn+Nn+2];it[Nn]=Xn*_n+pe*hn+be*Dn,it[Nn+1]=Xn*hn+pe*Qn+be*Mn,it[Nn+2]=Xn*Dn+pe*Mn+be*ne}const Hn=Y[mn];for(let Tn=0;Tn<In;Tn++){const Nn=Tn*3,Xn=it[Nn],pe=it[Nn+1],be=it[Nn+2],yn=Hn+Tn*In;for(let qn=0;qn<=Tn;qn++){const xe=qn*3;rn[yn+qn]-=Xn*Yn[wn+xe]+pe*Yn[wn+xe+1]+be*Yn[wn+xe+2]}}}}for(let J=0;J<n.numImages;J++){const cn=y[J];if(cn===0)continue;const pn=m[J],En=O[J];for(let _n=0;_n<cn;_n++){const hn=W[En+_n*cn+_n]+Ne[pn+_n];ce[pn+_n]=hn>1e-12&&Number.isFinite(hn)?1/hn:ce[pn+_n]}V[J]=Sr(W,En,tn,J*6,cn,pn)?1:0}if(on.length>0)for(let J=0;J<n.numCameras;J++){const cn=h[J].length;if(cn===0)continue;const pn=K[J],En=Y[J];for(let _n=0;_n<cn;_n++){const hn=rn[En+_n*cn+_n]+Ne[pn+_n];ce[pn+_n]=hn>1e-12&&Number.isFinite(hn)?1/hn:ce[pn+_n]}X[J]=Sr(rn,En,un,J*le,cn,pn)?1:0}},Kt=(J,cn,pn,En,_n,hn,Dn,Qn)=>{for(let Mn=0;Mn<_n;Mn++){let ne=Dn[hn+Mn];for(let an=0;an<Mn;an++)ne-=J[cn+Mn*_n+an]*Qn[hn+an];Qn[hn+Mn]=ne*pn[En+Mn]}for(let Mn=_n-1;Mn>=0;Mn--){const ne=Qn[hn+Mn]*pn[En+Mn];Qn[hn+Mn]=ne;for(let an=0;an<Mn;an++)Qn[hn+an]-=J[cn+Mn*_n+an]*ne}},Pr=(J,cn)=>{for(let pn=0;pn<n.numImages;pn++){const En=y[pn];if(En===0)continue;const _n=m[pn];if(!V[pn]){for(let hn=0;hn<En;hn++)cn[_n+hn]=J[_n+hn]*ce[_n+hn];continue}Kt(W,O[pn],tn,pn*6,En,_n,J,cn)}if(on.length>0)for(let pn=0;pn<n.numCameras;pn++){const En=h[pn].length;if(En===0)continue;const _n=K[pn];if(!X[pn]){for(let hn=0;hn<En;hn++)cn[_n+hn]=J[_n+hn]*ce[_n+hn];continue}Kt(rn,Y[pn],un,pn*le,En,_n,J,cn)}else for(let pn=0;pn<u;pn++)B[pn]<0&&(cn[pn]=J[pn]*ce[pn])},Vr=()=>{let J=!0,cn=0;for(let hn=0;hn<u;hn++){const Dn=On[hn]+Ne[hn];ce[hn]=Dn>1e-12?1/Dn:1,Vn[hn]=0;const Qn=te[hn];at[hn]=Qn,cn+=Qn*Qn}if(cn<=1e-24)return!0;ur(),Pr(at,Ot),$e.set(Ot);const pn=Math.max(1e-20,1e-16*cn);let En=0;for(let hn=0;hn<u;hn++)En+=at[hn]*Ot[hn];if(!Number.isFinite(En)||!(En>0))return!1;let _n=0;for(let hn=1;hn<=200;hn++){tt($e,gt);let Dn=0;for(let mn=0;mn<u;mn++)Dn+=$e[mn]*gt[mn];if(!(Dn>1e-30)||!Number.isFinite(Dn)){J=hn>1;break}const Qn=En/Dn;if(!Number.isFinite(Qn))return!1;let Mn=0,ne=0;for(let mn=0;mn<u;mn++)Vn[mn]+=Qn*$e[mn],at[mn]-=Qn*gt[mn],Mn-=Vn[mn]*(te[mn]+at[mn]),ne+=at[mn]*at[mn];if(!Number.isFinite(ne))return!1;if(ne<=pn||hn>=2&&Mn!==0&&hn*(Mn-_n)/Mn<.1)break;_n=Mn,Pr(at,Ot);let an=0;for(let mn=0;mn<u;mn++)an+=at[mn]*Ot[mn];if(!Number.isFinite(an)||!(an>=0))return!1;const gn=an/Math.max(En,1e-30);if(!Number.isFinite(gn)||gn<0)return!1;for(let mn=0;mn<u;mn++)$e[mn]=Ot[mn]+gn*$e[mn];En=an}if(!J)return!1;for(let hn=0;hn<u;hn++)if(!Number.isFinite(Vn[hn]))return!1;return!0},Xt=t.refineFocalLength||t.refinePrincipalPoint||t.refineExtraParams,vn=new Uint8Array(n.numCameras);if(Xt)for(let J=0;J<n.numCameras;J++)h[J].length===0||t.constantCamera?.[J]||Lr(R,J,n.cameraModel[J],n.cameraWidth[J],n.cameraHeight[J])&&(vn[J]=1);let Un=1e4,re=2,ke=0,St=0,Gt=0,Et=!0,We=!1;for(;St<t.maxIterations;){St+=1;let J=!0;for(let an=0;an<i;an++){const gn=an*9,mn=an*3,In=Jr(en[mn])/Un,wn=Jr(en[mn+1])/Un,Hn=Jr(en[mn+2])/Un;if(!Ns(Z[gn]+In,Z[gn+1],Z[gn+2],Z[gn+4]+wn,Z[gn+5],Z[gn+8]+Hn,nn,gn)){J=!1;break}const Tn=ln[mn],Nn=ln[mn+1],Xn=ln[mn+2];Gn[mn]=nn[gn]*Tn+nn[gn+1]*Nn+nn[gn+2]*Xn,Gn[mn+1]=nn[gn+3]*Tn+nn[gn+4]*Nn+nn[gn+5]*Xn,Gn[mn+2]=nn[gn+6]*Tn+nn[gn+7]*Nn+nn[gn+8]*Xn}if(!J){if(ke+=1,Un/=re,re*=2,ke>=10||Un<1e-32)break;continue}for(let an=0;an<u;an++)Ne[an]=Jr(On[an])/Un,te[an]=-Bn[an];for(let an=0;an<l;an++){const gn=j[an];if(gn===0)continue;const mn=S[an],In=f[an]*3,wn=Gn[In],Hn=Gn[In+1],Tn=Gn[In+2];if(L){const Nn=mn*3;for(let Xn=0;Xn<gn;Xn++)te[T[mn+Xn]]+=D[Nn+Xn*3]*wn+D[Nn+Xn*3+1]*Hn+D[Nn+Xn*3+2]*Tn}else{const Nn=an*6,Xn=U[Nn]*wn+U[Nn+1]*Hn+U[Nn+2]*Tn,pe=U[Nn+3]*wn+U[Nn+4]*Hn+U[Nn+5]*Tn;for(let be=0;be<gn;be++){const yn=mn+be;te[T[yn]]+=k[yn]*Xn+N[yn]*pe}}}if(!(u===0?!0:L?cr():Vr())){if(ke+=1,Un/=re,re*=2,ke>=10||Un<1e-32)break;continue}let pn=!0;for(let an=0;an<u;an++)if(!Number.isFinite(Vn[an])){pn=!1;break}if(!pn){if(ke+=1,Un/=re,re*=2,ke>=10||Un<1e-32)break;continue}Jn.fill(0);for(let an=0;an<l;an++){const gn=j[an];if(gn===0)continue;const mn=S[an],In=f[an]*3;if(L){const wn=mn*3;for(let Hn=0;Hn<gn;Hn++){const Tn=Vn[T[mn+Hn]];Jn[In]+=D[wn+Hn*3]*Tn,Jn[In+1]+=D[wn+Hn*3+1]*Tn,Jn[In+2]+=D[wn+Hn*3+2]*Tn}}else{let wn=0,Hn=0;for(let Nn=0;Nn<gn;Nn++){const Xn=mn+Nn,pe=Vn[T[Xn]];wn+=k[Xn]*pe,Hn+=N[Xn]*pe}const Tn=an*6;Jn[In]+=U[Tn]*wn+U[Tn+3]*Hn,Jn[In+1]+=U[Tn+1]*wn+U[Tn+4]*Hn,Jn[In+2]+=U[Tn+2]*wn+U[Tn+5]*Hn}}for(let an=0;an<i;an++){const gn=an*9,mn=an*3,In=-ln[mn]-Jn[mn],wn=-ln[mn+1]-Jn[mn+1],Hn=-ln[mn+2]-Jn[mn+2],Tn=nn[gn]*In+nn[gn+1]*wn+nn[gn+2]*Hn,Nn=nn[gn+3]*In+nn[gn+4]*wn+nn[gn+5]*Hn,Xn=nn[gn+6]*In+nn[gn+7]*wn+nn[gn+8]*Hn;if(!Number.isFinite(Tn)||!Number.isFinite(Nn)||!Number.isFinite(Xn)){pn=!1;break}ge[mn]=Tn,ge[mn+1]=Nn,ge[mn+2]=Xn}if(!pn){if(ke+=1,Un/=re,re*=2,ke>=10||Un<1e-32)break;continue}ke=0;let En=0,_n=0;for(let an=0;an<l;an++){if(!v[an])continue;const gn=j[an],mn=S[an],In=an*6,wn=f[an]*3,Hn=ge[wn],Tn=ge[wn+1],Nn=ge[wn+2];let Xn=U[In]*Hn+U[In+1]*Tn+U[In+2]*Nn,pe=U[In+3]*Hn+U[In+4]*Tn+U[In+5]*Nn;for(let be=0;be<gn;be++){const yn=mn+be,qn=Vn[T[yn]];Xn+=k[yn]*qn,pe+=N[yn]*qn}En+=G[an*2]*Xn+G[an*2+1]*pe,_n+=Xn*Xn+pe*pe}const hn=-(En+.5*_n);E.set(A),w.set(_),I.set(R);for(let an=0;an<n.numImages;an++){if(!p[an])continue;const gn=an*6,mn=b[gn],In=b[gn+1],wn=b[gn+2],Hn=mn>=0?Vn[mn]:0,Tn=In>=0?Vn[In]:0,Nn=wn>=0?Vn[wn]:0;(Hn!==0||Tn!==0||Nn!==0)&&na(Hn,Tn,Nn,A,an*9,E,an*9);const Xn=b[gn+3],pe=b[gn+4],be=b[gn+5];Xn>=0&&(w[an*3]+=Vn[Xn]),pe>=0&&(w[an*3+1]+=Vn[pe]),be>=0&&(w[an*3+2]+=Vn[be])}for(let an=0;an<n.numCameras;an++){const gn=h[an];for(let mn=0;mn<gn.length;mn++){const In=gn[mn],wn=P[an*le+In];wn>=0&&(I[an*le+In]+=Vn[wn])}}for(let an=0;an<i*3;an++)C[an]=M[an]+ge[an];let Dn=!1;if(Xt){for(let an=0;an<n.numCameras;an++)if(!(h[an].length===0||t.constantCamera?.[an]||vn[an])&&Lr(I,an,n.cameraModel[an],n.cameraWidth[an],n.cameraHeight[an])){Dn=!0;break}}if(Dn){if(Un/=re,re*=2,Un<1e-32)break;continue}const Qn=_e(E,w,I,C,!1);if(!Number.isFinite(Qn.cost)){if(Un/=re,re*=2,Un<1e-32)break;continue}const Mn=ae.cost-Qn.cost,ne=hn>0?Mn/hn:-1;if(ne>.001){Gt+=1,A.set(E),_.set(w),R.set(I),M.set(C);const an=Math.abs(Mn)<=t.functionTolerance*Math.max(1e-12,ae.cost);if(an||St>=t.maxIterations){ae=Qn,Et=!1,an&&(We=!0);break}ae=_e(A,_,R,M,!0),Et=!0;const gn=2*ne-1,mn=Math.max(1/3,1-gn*gn*gn);if(Un=Math.min(Un/mn,1e16),re=2,Oe()<=o){We=!0;break}}else if(Un/=re,re*=2,Un<1e-32)break}if(Gt>0){n.rotation.set(A),n.translation.set(_),Xt&&(n.cameraParams.set(R),n.raysDirty=!0);for(let J=0;J<i;J++){const cn=c[J]*3;n.xyz[cn]=M[J*3],n.xyz[cn+1]=M[J*3+1],n.xyz[cn+2]=M[J*3+2]}}const Rt=Et?ae.meanErr:Be(A,_,R,M);return{iterations:St,initialCost:De,finalCost:ae.cost,numObservations:l,meanReprojErrorPx:Rt,converged:We}}var sc=`// ---------------------------------------------------------------------------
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
`;const ao=new WeakMap;function fe(n,e,t=!1){return{binding:n,visibility:GPUShaderStage.COMPUTE,buffer:t?{type:e,hasDynamicOffset:!0}:{type:e}}}async function mr(n,e,t,o){const r=n.createBindGroupLayout({label:`global-sfm:${t}:bgl`,entries:o}),c=n.createPipelineLayout({label:`global-sfm:${t}:pl`,bindGroupLayouts:[r]}),i=await n.createComputePipelineAsync({label:`global-sfm:${t}`,layout:c,compute:{module:e,entryPoint:t}});return{layout:r,pipeline:i}}function ea(n){const e=ao.get(n);if(e)return e;const t=(async()=>{n.pushErrorScope("validation"),n.pushErrorScope("out-of-memory");try{const o=n.createShaderModule({label:"global-sfm-wgsl",code:sc}),[r,c,i,l,s,u,a,f]=await Promise.all([mr(n,o,"rotAvgZeroGrad",[fe(0,"uniform",!0),fe(4,"storage"),fe(5,"storage"),fe(6,"storage")]),mr(n,o,"rotAvgPairGrad",[fe(0,"uniform",!0),fe(1,"storage"),fe(2,"read-only-storage"),fe(3,"read-only-storage"),fe(4,"storage")]),mr(n,o,"rotAvgAdamStep",[fe(0,"uniform",!0),fe(1,"storage"),fe(4,"storage"),fe(5,"storage"),fe(6,"storage")]),mr(n,o,"epipolarZeroGrad",[fe(7,"uniform",!0),fe(9,"storage"),fe(4,"storage"),fe(13,"storage"),fe(14,"storage")]),mr(n,o,"epipolarPairGrad",[fe(7,"uniform",!0),fe(1,"storage"),fe(8,"storage"),fe(10,"read-only-storage"),fe(11,"read-only-storage"),fe(9,"storage"),fe(4,"storage")]),mr(n,o,"epipolarEdgeGrad",[fe(7,"uniform",!0),fe(1,"storage"),fe(8,"storage"),fe(2,"read-only-storage"),fe(12,"read-only-storage"),fe(9,"storage")]),mr(n,o,"epipolarAdamStep",[fe(7,"uniform",!0),fe(1,"storage"),fe(8,"storage"),fe(9,"storage"),fe(4,"storage"),fe(13,"storage"),fe(14,"storage")]),mr(n,o,"triangulateTracks",[fe(15,"uniform"),fe(1,"storage"),fe(8,"storage"),fe(16,"read-only-storage"),fe(17,"read-only-storage"),fe(18,"read-only-storage"),fe(19,"read-only-storage"),fe(20,"storage")])]),d=await n.popErrorScope(),x=await n.popErrorScope();return d||x?(ao.delete(n),null):{rotAvgZeroGrad:r,rotAvgPairGrad:c,rotAvgAdamStep:i,epipolarZeroGrad:l,epipolarPairGrad:s,epipolarEdgeGrad:u,epipolarAdamStep:a,triangulateTracks:f}}catch{try{await n.popErrorScope()}catch{}try{await n.popErrorScope()}catch{}return ao.delete(n),null}})();return ao.set(n,t),t}function je(n,e,t,o,r){const c=Math.max(16,Math.ceil(o/16)*16),i=n.createBuffer({label:`global-sfm:${t}`,size:c,usage:r});return e.push(i),i}function xt(n,e,t){t.byteLength!==0&&n.queue.writeBuffer(e,0,t.buffer,t.byteOffset,t.byteLength)}function Br(n,e,t){return n.createBindGroup({layout:e.layout,entries:t.map(([o,r,c])=>({binding:o,resource:c!==void 0?{buffer:r,offset:0,size:c}:{buffer:r}}))})}async function Bo(n,e){await n.mapAsync(GPUMapMode.READ,0,e);const t=new Float32Array(n.getMappedRange(0,e).slice(0));return n.unmap(),t}function ta(n){const e=n.limits?.maxComputeWorkgroupsPerDimension;return typeof e=="number"&&Number.isFinite(e)&&e>0?e:65535}function ra(n){if(!(typeof n.pushErrorScope=="function"&&typeof n.popErrorScope=="function"))return async()=>!1;n.pushErrorScope("out-of-memory"),n.pushErrorScope("validation");let t=!0;return async()=>{if(!t)return!1;t=!1;const o=await n.popErrorScope().catch(()=>null),r=await n.popErrorScope().catch(()=>null);return!!(o||r)}}function oa(n,e){const t=new Float32Array(e*12);for(let o=0;o<e;o++){const r=o*9,c=o*12;t[c]=n[r],t[c+1]=n[r+1],t[c+2]=n[r+2],t[c+4]=n[r+3],t[c+5]=n[r+4],t[c+6]=n[r+5],t[c+8]=n[r+6],t[c+9]=n[r+7],t[c+10]=n[r+8]}return t}function si(n,e){const t=new Float64Array(e*9);for(let o=0;o<e;o++){const r=o*12,c=o*9;t[c]=n[r],t[c+1]=n[r+1],t[c+2]=n[r+2],t[c+3]=n[r+4],t[c+4]=n[r+5],t[c+5]=n[r+6],t[c+6]=n[r+8],t[c+7]=n[r+9],t[c+8]=n[r+10]}return t}function ci(n,e){const t=new Float32Array(e*4);for(let o=0;o<e;o++)t[o*4]=n[o*3],t[o*4+1]=n[o*3+1],t[o*4+2]=n[o*3+2];return t}function cc(n,e){const t=new Float64Array(e*3);for(let o=0;o<e;o++)t[o*3]=n[o*4],t[o*3+1]=n[o*4+1],t[o*3+2]=n[o*4+2];return t}function ui(n){const e=n.length,t=new ArrayBuffer(Math.max(16,e*16)),o=new Uint32Array(t),r=new Float32Array(t),c=new Float32Array(Math.max(16,e*12)),i=new Float32Array(Math.max(16,e*4));let l=0,s=0;for(let f=0;f<e;f++){const d=n[f];l+=d.weight;const x=d.parallaxDeg!==void 0?Math.max(.05,Math.min(1,Math.pow(d.parallaxDeg/2,2))):1;s+=d.weight*x}l=e>0?l/e:1,s=e>0?s/e:1;const u=l>1e-12?1/l:1,a=s>1e-12?1/s:1;for(let f=0;f<e;f++){const d=n[f],x=d.weight*u,g=d.parallaxDeg!==void 0?Math.max(.05,Math.min(1,Math.pow(d.parallaxDeg/2,2))):1,p=d.weight*g*a;o[f*4]=d.idxA,o[f*4+1]=d.idxB,r[f*4+2]=x,r[f*4+3]=0;const b=d.R_ab,m=f*12;c[m]=b[0],c[m+1]=b[1],c[m+2]=b[2],c[m+4]=b[3],c[m+5]=b[4],c[m+6]=b[5],c[m+8]=b[6],c[m+9]=b[7],c[m+10]=b[8];const y=d.t_ab,B=f*4;i[B]=y[0],i[B+1]=y[1],i[B+2]=y[2],i[B+3]=p}return{edgeRecs:t,edgeR:c,edgeT:i}}async function uc(n,e,t,o,r=0,c=250){if(e<2||o.length===0||c<=0)return{rotations:new Float64Array(t)};const i=await ea(n);if(!i)return null;const l=Math.ceil(e/128),s=Math.ceil(o.length/128),u=ta(n);if(l>u||s>u)return null;const a=[],f=ra(n);try{const d=oa(t,e),{edgeRecs:x,edgeR:g}=ui(o),p=d.byteLength,b=je(n,a,"rotMats",p,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC),m=je(n,a,"rotEdges",x.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),y=je(n,a,"rotEdgeR",g.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),B=je(n,a,"gradOmega",e*12,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),h=je(n,a,"rotAdamM",e*16,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),P=je(n,a,"rotAdamV",e*16,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),S=je(n,a,"rotStage",p,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),A=48,_=Math.max(256,n.limits.minUniformBufferOffsetAlignment),R=new ArrayBuffer(c*_),M=.9,E=.999;for(let G=0;G<c;G++){const k=G*_,N=new Uint32Array(R,k,4),U=new Float32Array(R,k+16,8),z=G/Math.max(1,c-1),L=(15-12.5*z)*Math.PI/180,D=.002+.038*.5*(1+Math.cos(Math.PI*z));N[0]=e,N[1]=o.length,N[2]=r,N[3]=0,U[0]=D,U[1]=L,U[2]=M,U[3]=E,U[4]=1/(1-Math.pow(M,G+1)),U[5]=1/(1-Math.pow(E,G+1))}const w=je(n,a,"rotParamU",R.byteLength,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST);xt(n,b,d),xt(n,m,new Uint8Array(x)),xt(n,y,g),xt(n,w,new Uint8Array(R));const I=Br(n,i.rotAvgZeroGrad,[[0,w,A],[4,B],[5,h],[6,P]]),C=Br(n,i.rotAvgPairGrad,[[0,w,A],[1,b],[2,m],[3,y],[4,B]]),F=Br(n,i.rotAvgAdamStep,[[0,w,A],[1,b],[4,B],[5,h],[6,P]]),j=n.createCommandEncoder({label:"global-sfm:rotAvg"}),v=j.beginComputePass();for(let G=0;G<c;G++){const k=[G*_];G===0&&(v.setPipeline(i.rotAvgZeroGrad.pipeline),v.setBindGroup(0,I,k),v.dispatchWorkgroups(l)),v.setPipeline(i.rotAvgPairGrad.pipeline),v.setBindGroup(0,C,k),v.dispatchWorkgroups(s),v.setPipeline(i.rotAvgAdamStep.pipeline),v.setBindGroup(0,F,k),v.dispatchWorkgroups(l)}if(v.end(),j.copyBufferToBuffer(b,0,S,0,p),n.queue.submit([j.finish()]),await f())return null;const T=await Bo(S,p);return{rotations:si(T,e)}}catch{return await f(),null}finally{await f();for(const d of a)d.destroy()}}async function lc(n,e,t,o,r,c,i,l=0,s=300){const u=i.length>>>2;if(e<2||r.length===0||u===0||s<=0)return{rotations:new Float64Array(t),centers:new Float64Array(o)};const a=await ea(n);if(!a)return null;const f=Math.ceil(e/128),d=Math.ceil(u/128),x=Math.ceil(r.length/128),g=ta(n);if(f>g||d>g||x>g)return null;const p=[],b=ra(n);try{const m=oa(t,e),y=ci(o,e),{edgeRecs:B,edgeT:h}=ui(r),P=m.byteLength,S=y.byteLength,A=je(n,p,"epiRot",P,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC),_=je(n,p,"epiCenters",S,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC),R=je(n,p,"epiEdges",B.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),M=je(n,p,"epiEdgeT",h.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),E=je(n,p,"epiCorrMeta",c.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),w=je(n,p,"epiCorrRays",i.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),I=je(n,p,"epiGradC",e*12,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),C=je(n,p,"epiGradO",e*12,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),F=je(n,p,"epiAdamM",e*2*16,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),j=je(n,p,"epiAdamV",e*2*16,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),v=je(n,p,"epiRotStage",P,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),T=je(n,p,"epiCenterStage",S,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),G=48,k=Math.max(256,n.limits.minUniformBufferOffsetAlignment),N=new ArrayBuffer(s*k),U=.9,z=.999,L=Math.floor(s*.5);for(let Q=0;Q<s;Q++){const W=Q*k,tn=new Uint32Array(N,W,4),on=new Float32Array(N,W+16,8),rn=Q<L,un=rn?Q/Math.max(1,L-1):(Q-L)/Math.max(1,s-L-1),Bn=rn?.03*(1-.5*un):.008*(1-.75*un),ln=rn?.004*(1-.5*un):.0015*(1-.75*un),On=rn?.015:.004,en=rn?12:2.5;tn[0]=e,tn[1]=u,tn[2]=r.length,tn[3]=l,on[0]=Bn,on[1]=ln,on[2]=On,on[3]=en,on[4]=U,on[5]=z,on[6]=1/(1-Math.pow(U,Q+1)),on[7]=1/(1-Math.pow(z,Q+1))}const D=je(n,p,"epiParamU",N.byteLength,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST);xt(n,A,m),xt(n,_,y),xt(n,R,new Uint8Array(B)),xt(n,M,h),xt(n,E,c),xt(n,w,i),xt(n,D,new Uint8Array(N));const q=Br(n,a.epipolarZeroGrad,[[7,D,G],[9,I],[4,C],[13,F],[14,j]]),O=Br(n,a.epipolarPairGrad,[[7,D,G],[1,A],[8,_],[10,E],[11,w],[9,I],[4,C]]),V=Br(n,a.epipolarEdgeGrad,[[7,D,G],[1,A],[8,_],[2,R],[12,M],[9,I]]),$=Br(n,a.epipolarAdamStep,[[7,D,G],[1,A],[8,_],[9,I],[4,C],[13,F],[14,j]]),K=n.createCommandEncoder({label:"global-sfm:epipolar"}),Y=K.beginComputePass();for(let Q=0;Q<s;Q++){const W=[Q*k];Q===0&&(Y.setPipeline(a.epipolarZeroGrad.pipeline),Y.setBindGroup(0,q,W),Y.dispatchWorkgroups(f)),Y.setPipeline(a.epipolarPairGrad.pipeline),Y.setBindGroup(0,O,W),Y.dispatchWorkgroups(d),Y.setPipeline(a.epipolarEdgeGrad.pipeline),Y.setBindGroup(0,V,W),Y.dispatchWorkgroups(x),Y.setPipeline(a.epipolarAdamStep.pipeline),Y.setBindGroup(0,$,W),Y.dispatchWorkgroups(1)}if(Y.end(),K.copyBufferToBuffer(A,0,v,0,P),K.copyBufferToBuffer(_,0,T,0,S),n.queue.submit([K.finish()]),await b())return null;const[X,H]=await Promise.all([Bo(v,P),Bo(T,S)]);return{rotations:si(X,e),centers:cc(H,e)}}catch{return await b(),null}finally{await b();for(const m of p)m.destroy()}}async function li(n,e,t,o,r,c,i,l){if(c.numTracks===0||e<2)return new Float32Array(0);const s=await ea(n);if(!s)return null;const u=Math.ceil(c.numTracks/64);if(u>ta(n))return null;const a=[],f=ra(n);try{const d=oa(t,e),x=ci(o,e),g=c.obsNormXY,p=c.numTracks*16,b=new ArrayBuffer(32),m=new Uint32Array(b,0,4),y=new Float32Array(b,16,4);m[0]=c.numTracks,m[1]=e,y[0]=i,y[1]=Math.cos(l*Math.PI/180);const B=je(n,a,"triParams",32,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST),h=je(n,a,"triRot",d.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),P=je(n,a,"triCenters",x.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),S=je(n,a,"triIntr",r.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),A=je(n,a,"triPtr",c.trackPtr.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),_=je(n,a,"triObsMeta",c.obsImg.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),R=je(n,a,"triObsData",g.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),M=je(n,a,"triOut",p,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),E=je(n,a,"triStage",p,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST);xt(n,B,new Uint8Array(b)),xt(n,h,d),xt(n,P,x),xt(n,S,r),xt(n,A,c.trackPtr),xt(n,_,c.obsImg),xt(n,R,g);const w=Br(n,s.triangulateTracks,[[15,B],[1,h],[8,P],[16,S],[17,A],[18,_],[19,R],[20,M]]),I=n.createCommandEncoder({label:"global-sfm:triangulate"}),C=I.beginComputePass();return C.setPipeline(s.triangulateTracks.pipeline),C.setBindGroup(0,w),C.dispatchWorkgroups(u),C.end(),I.copyBufferToBuffer(M,0,E,0,p),n.queue.submit([I.finish()]),await f()?null:await Bo(E,p)}catch{return await f(),null}finally{await f();for(const d of a)d.destroy()}}function io(n){return n[0][0]*(n[1][1]*n[2][2]-n[1][2]*n[2][1])-n[0][1]*(n[1][0]*n[2][2]-n[1][2]*n[2][0])+n[0][2]*(n[1][0]*n[2][1]-n[1][1]*n[2][0])}function fc(n,e,t=1e-12){const o=io(n);if(!(Math.abs(o)>t))return null;const r=c=>n.map((i,l)=>i.map((s,u)=>u===c?e[l]:s));return[io(r(0))/o,io(r(1))/o,io(r(2))/o]}const vo=[[3,0,0],[2,1,0],[2,0,1],[1,2,0],[1,1,1],[1,0,2],[0,3,0],[0,2,1],[0,1,2],[0,0,3],[2,0,0],[1,1,0],[1,0,1],[0,2,0],[0,1,1],[0,0,2],[1,0,0],[0,1,0],[0,0,1],[0,0,0]],aa=(n,e,t)=>n*16+e*4+t,fi=new Map(vo.map((n,e)=>[aa(...n),e])),dc=vo.slice(10),pc=new Int8Array(400).fill(-1);for(let n=0;n<20;n++){const[e,t,o]=vo[n];for(let r=0;r<20;r++){const[c,i,l]=vo[r],s=fi.get(aa(e+c,t+i,o+l));s!==void 0&&(pc[n*20+r]=s)}}const Ht=[[0,0,0],[0,0,0],[0,0,0]],so=[0,0,0];function mc(n,e,t,o){for(let r=0;r<6;r++){const c=e*e,i=t*t,l=o*o,s=e*t,u=e*o,a=t*o,f=c*e,d=c*t,x=c*o,g=e*i,p=s*o,b=e*l,m=i*t,y=i*o,B=t*l,h=l*o;let P=0,S=0,A=0,_=0,R=0,M=0,E=0,w=0,I=0,C=0;for(let j=0;j<10;j++){const v=n[j],T=v[0],G=v[1],k=v[2],N=v[3],U=v[4],z=v[5],L=v[6],D=v[7],q=v[8],O=v[9],V=v[10],$=v[11],K=v[12],Y=v[13],X=v[14],H=v[15],Q=v[16],W=v[17],tn=v[18],on=v[19],rn=T*f+G*d+k*x+N*g+U*p+z*b+L*m+D*y+q*B+O*h+V*c+$*s+K*u+Y*i+X*a+H*l+Q*e+W*t+tn*o+on,un=3*T*c+2*G*s+2*k*u+N*i+U*a+z*l+2*V*e+$*t+K*o+Q,Bn=G*c+2*N*s+U*u+3*L*i+2*D*a+q*l+$*e+2*Y*t+X*o+W,ln=k*c+U*s+2*z*u+D*i+2*q*a+3*O*l+K*e+X*t+2*H*o+tn;C+=rn*rn,E+=un*rn,w+=Bn*rn,I+=ln*rn,P+=un*un,S+=un*Bn,A+=un*ln,_+=Bn*Bn,R+=Bn*ln,M+=ln*ln}if(C<1e-30)break;Ht[0][0]=P,Ht[0][1]=S,Ht[0][2]=A,Ht[1][0]=S,Ht[1][1]=_,Ht[1][2]=R,Ht[2][0]=A,Ht[2][1]=R,Ht[2][2]=M,so[0]=E,so[1]=w,so[2]=I;const F=fc(Ht,so,1e-300);if(!F)break;e-=F[0],t-=F[1],o-=F[2]}return[e,t,o]}function di(n){const e=n.length,t=n.map(i=>Float64Array.from(i)),o=Array.from({length:e},(i,l)=>{const s=new Float64Array(e);return s[l]=1,s});for(let i=0;i<60;i++){let l=0;for(let s=0;s<e;s++)for(let u=s+1;u<e;u++)l+=t[s][u]*t[s][u];if(l<1e-30)break;for(let s=0;s<e;s++)for(let u=s+1;u<e;u++){if(Math.abs(t[s][u])<1e-300)continue;const a=(t[u][u]-t[s][s])/(2*t[s][u]),f=Math.sign(a||1)/(Math.abs(a)+Math.sqrt(a*a+1)),d=1/Math.sqrt(f*f+1),x=f*d;for(let g=0;g<e;g++){const p=t[g][s],b=t[g][u];t[g][s]=d*p-x*b,t[g][u]=x*p+d*b}for(let g=0;g<e;g++){const p=t[s][g],b=t[u][g];t[s][g]=d*p-x*b,t[u][g]=x*p+d*b}for(let g=0;g<e;g++){const p=o[g][s],b=o[g][u];o[g][s]=d*p-x*b,o[g][u]=x*p+d*b}}}const r=t.map((i,l)=>i[l]),c=r.map((i,l)=>l).sort((i,l)=>r[i]-r[l]);return{values:c.map(i=>r[i]),vectors:c.map(i=>o.map(l=>l[i]))}}function gc(n){const e=n.length,t=n.map(u=>Float64Array.from(u));for(let u=1;u<e-1;u++){let a=0,f=u;for(let d=u;d<e;d++)Math.abs(t[d][u-1])>Math.abs(a)&&(a=t[d][u-1],f=d);if(f!==u){for(let d=u-1;d<e;d++){const x=t[f][d];t[f][d]=t[u][d],t[u][d]=x}for(let d=0;d<e;d++){const x=t[d][f];t[d][f]=t[d][u],t[d][u]=x}}if(a!==0)for(f=u+1;f<e;f++){let d=t[f][u-1];if(d!==0){d/=a,t[f][u-1]=d;for(let x=u;x<e;x++)t[f][x]-=d*t[u][x];for(let x=0;x<e;x++)t[x][u]+=d*t[x][f]}}}for(let u=2;u<e;u++)for(let a=0;a<u-1;a++)t[u][a]=0;const o=new Float64Array(e),r=new Float64Array(e);let c=0;for(let u=0;u<e;u++)for(let a=Math.max(u-1,0);a<e;a++)c+=Math.abs(t[u][a]);let i=e-1,l=0;for(;i>=0;){let u=0,a;do{for(a=i;a>=1;a--){const d=Math.abs(t[a-1][a-1])+Math.abs(t[a][a]);if(Math.abs(t[a][a-1])<=1e-15*(d||c)){t[a][a-1]=0;break}}const f=t[i][i];if(a===i)o[i]=f+l,r[i--]=0;else{const d=t[i-1][i-1],x=t[i][i-1]*t[i-1][i];if(a===i-1){const g=.5*(d-f),p=g*g+x,b=Math.sqrt(Math.abs(p)),m=f+l;if(p>=0){const y=g+(g>=0?Math.abs(b):-Math.abs(b));o[i-1]=o[i]=m+y,y&&(o[i]=m-x/y),r[i-1]=r[i]=0}else o[i-1]=o[i]=m+g,r[i-1]=-(r[i]=b);i-=2}else{if(u===60)throw new Error("five-point: QR did not converge");let g=f,p=d,b=x;if(u===10||u===20){l+=f;for(let A=0;A<=i;A++)t[A][A]-=f;const S=Math.abs(t[i][i-1])+Math.abs(t[i-1][i-2]);g=p=.75*S,b=-.4375*S*S}++u;let m,y,B,h,P;for(m=i-2;m>=a;m--){P=t[m][m],h=g-P;const S=p-P;y=(h*S-b)/t[m+1][m]+t[m][m+1],B=t[m+1][m+1]-P-h-S,h=t[m+2][m+1];const A=Math.abs(y)+Math.abs(B)+Math.abs(h);if(y/=A,B/=A,h/=A,m===a)break;const _=Math.abs(t[m][m-1])*(Math.abs(B)+Math.abs(h)),R=Math.abs(y)*(Math.abs(t[m-1][m-1])+Math.abs(P)+Math.abs(t[m+1][m+1]));if(_<=1e-15*R)break}for(let S=m+2;S<=i;S++)t[S][S-2]=0,S!==m+2&&(t[S][S-3]=0);for(let S=m;S<=i-1;S++)if(S!==m){y=t[S][S-1],B=t[S+1][S-1],h=0,S!==i-1&&(h=t[S+2][S-1]);const A=Math.abs(y)+Math.abs(B)+Math.abs(h);if(A!==0)y/=A,B/=A,h/=A;else continue;const _=(y>=0?1:-1)*Math.sqrt(y*y+B*B+h*h);if(_===0)continue;t[S][S-1]=-_*A,y+=_;const R=y/_,M=B/_,E=h/_;B/=y,h/=y;for(let I=S;I<=i;I++)y=t[S][I]+B*t[S+1][I],S!==i-1&&(y+=h*t[S+2][I],t[S+2][I]-=y*E),t[S+1][I]-=y*M,t[S][I]-=y*R;const w=i<S+3?i:S+3;for(let I=a;I<=w;I++)y=R*t[I][S]+M*t[I][S+1],S!==i-1&&(y+=E*t[I][S+2],t[I][S+2]-=y*h),t[I][S+1]-=y*B,t[I][S]-=y}else{const A=(y>=0?1:-1)*Math.sqrt(y*y+B*B+h*h);if(A===0)continue;a!==m&&(t[S][S-1]=-t[S][S-1]),y+=A;const _=y/A,R=B/A,M=h/A;B/=y,h/=y;for(let w=S;w<=i;w++)y=t[S][w]+B*t[S+1][w],S!==i-1&&(y+=h*t[S+2][w],t[S+2][w]-=y*M),t[S+1][w]-=y*R,t[S][w]-=y*_;const E=i<S+3?i:S+3;for(let w=a;w<=E;w++)y=_*t[w][S]+R*t[w][S+1],S!==i-1&&(y+=M*t[w][S+2],t[w][S+2]-=y*h),t[w][S+1]-=y*B,t[w][S]-=y}}}}while(a<i-1)}const s=[];for(let u=0;u<e;u++)Math.abs(r[u])<=1e-9*(1+Math.abs(o[u]))&&s.push(o[u]);return s}const yc=Array.from({length:10},()=>new Float64Array(10)),bc=new Int32Array(10),hc=new Float64Array(10),wc=new Float64Array(10);function xc(n,e){const t=n.length,o=t===10,r=o?yc:Array.from({length:t},()=>new Float64Array(t));for(let a=0;a<t;a++){const f=n[a],d=r[a];for(let x=0;x<t;x++)d[x]=f[x]-(a===x?e:0)}const c=o?bc:new Int32Array(t);for(let a=0;a<t;a++)c[a]=a;const i=t-1;let l=!0;for(let a=0;a<i;a++){let f=a,d=a,x=0;for(let b=a;b<t;b++){const m=r[b];for(let y=a;y<t;y++){const B=Math.abs(m[y]);B>x&&(x=B,f=b,d=y)}}if(!(x>1e-14)||!Number.isFinite(x)){l=!1;break}if(f!==a){const b=r[a];r[a]=r[f],r[f]=b}if(d!==a){for(let m=0;m<t;m++){const y=r[m][a];r[m][a]=r[m][d],r[m][d]=y}const b=c[a];c[a]=c[d],c[d]=b}const g=r[a],p=g[a];for(let b=a+1;b<t;b++){const m=r[b],y=m[a]/p;if(y!==0){m[a]=0;for(let B=a+1;B<t;B++)m[B]-=y*g[B]}}}if(l){const a=o?hc:new Float64Array(t);a[i]=1;for(let x=i-1;x>=0;x--){const g=r[x];let p=0;for(let b=x+1;b<t;b++)p+=g[b]*a[b];a[x]=-p/g[x]}const f=o?wc:new Float64Array(t);let d=0;for(let x=0;x<t;x++){const g=a[x];if(!Number.isFinite(g)){l=!1;break}f[c[x]]=g,d+=g*g}if(l&&d>0&&Number.isFinite(d)){const x=1/Math.sqrt(d);for(let g=0;g<t;g++)f[g]*=x;return f}}const s=n.map((a,f)=>a.map((d,x)=>d-(f===x?e:0))),u=Array.from({length:t},(a,f)=>{const d=new Float64Array(t);for(let x=0;x<t;x++){let g=0;for(let p=0;p<t;p++)g+=s[p][f]*s[p][x];d[x]=g}return d});return di(u).vectors[0]}const Bc=new Float64Array(45),vc=new Int32Array(9),Fo=[new Float64Array(9),new Float64Array(9),new Float64Array(9),new Float64Array(9)],Sc=Array.from({length:9},()=>new Float64Array(4)),Pc=Array.from({length:9},()=>new Float64Array(10)),Ac=new Float64Array(10),kc=new Float64Array(10),Ic=Array.from({length:10},()=>new Float64Array(20)),Cc=Array.from({length:10},()=>new Float64Array(20)),Mc=Array.from({length:10},()=>new Float64Array(10));function tr(n,e,t,o){const r=n[0]*t,c=n[1]*t,i=n[2]*t,l=n[3]*t,s=e[0],u=e[1],a=e[2],f=e[3];o[0]+=r*s,o[1]+=r*u+c*s,o[2]+=r*a+i*s,o[3]+=c*u,o[4]+=c*a+i*u,o[5]+=i*a,o[6]+=r*f+l*s,o[7]+=c*f+l*u,o[8]+=i*f+l*a,o[9]+=l*f}function Cr(n,e,t,o){const r=n[0],c=n[1],i=n[2],l=n[3],s=n[4],u=n[5],a=n[6],f=n[7],d=n[8],x=n[9],g=e[0]*t,p=e[1]*t,b=e[2]*t,m=e[3]*t;o[0]+=r*g,o[1]+=r*p+c*g,o[2]+=r*b+i*g,o[3]+=c*p+l*g,o[4]+=c*b+i*p+s*g,o[5]+=i*b+u*g,o[6]+=l*p,o[7]+=l*b+s*p,o[8]+=s*b+u*p,o[9]+=u*b,o[10]+=r*m+a*g,o[11]+=c*m+a*p+f*g,o[12]+=i*m+a*b+d*g,o[13]+=l*m+f*p,o[14]+=s*m+f*b+d*p,o[15]+=u*m+d*b,o[16]+=a*m+x*g,o[17]+=f*m+x*p,o[18]+=d*m+x*b,o[19]+=x*m}function Ec(n,e){const t=Bc;for(let r=0;r<5;r++){const c=n[r][0],i=n[r][1],l=e[r][0],s=e[r][1],u=r*9;t[u]=l*c,t[u+1]=l*i,t[u+2]=l,t[u+3]=s*c,t[u+4]=s*i,t[u+5]=s,t[u+6]=c,t[u+7]=i,t[u+8]=1}const o=vc;for(let r=0;r<9;r++)o[r]=r;for(let r=0;r<5;r++){let c=r,i=r,l=0;for(let a=r;a<5;a++){const f=a*9;for(let d=r;d<9;d++){const x=Math.abs(t[f+d]);x>l&&(l=x,c=a,i=d)}}if(!(l>1e-12)||!Number.isFinite(l))return null;if(c!==r){const a=r*9,f=c*9;for(let d=r;d<9;d++){const x=t[a+d];t[a+d]=t[f+d],t[f+d]=x}}if(i!==r){for(let f=0;f<5;f++){const d=f*9,x=t[d+r];t[d+r]=t[d+i],t[d+i]=x}const a=o[r];o[r]=o[i],o[i]=a}const s=r*9,u=1/t[s+r];t[s+r]=1;for(let a=r+1;a<9;a++)t[s+a]*=u;for(let a=0;a<5;a++){if(a===r)continue;const f=a*9,d=t[f+r];if(d!==0){t[f+r]=0;for(let x=r+1;x<9;x++)t[f+x]-=d*t[s+x]}}}for(let r=0;r<4;r++){const c=Fo[r];c.fill(0),c[o[5+r]]=1;for(let s=0;s<5;s++)c[o[s]]=-t[s*9+5+r];for(let s=0;s<r;s++){const u=Fo[s];let a=0;for(let f=0;f<9;f++)a+=u[f]*c[f];for(let f=0;f<9;f++)c[f]-=a*u[f]}let i=0;for(let s=0;s<9;s++)i+=c[s]*c[s];if(!(i>1e-24)||!Number.isFinite(i))return null;const l=1/Math.sqrt(i);for(let s=0;s<9;s++)c[s]*=l}return Fo}function _c(n,e){let t=Ec(n,e);if(!t){const y=[];for(let h=0;h<5;h++){const[P,S]=n[h],[A,_]=e[h];y.push([A*P,A*S,A,_*P,_*S,_,P,S,1])}const B=Array.from({length:9},(h,P)=>Array.from({length:9},(S,A)=>{let _=0;for(let R=0;R<5;R++)_+=y[R][P]*y[R][A];return _}));t=di(B).vectors.slice(0,4)}const o=t[0],r=t[1],c=t[2],i=t[3],l=Sc;for(let y=0;y<9;y++){const B=l[y];B[0]=o[y],B[1]=r[y],B[2]=c[y],B[3]=i[y]}const s=Ic,u=s[0];u.fill(0);const a=kc;a.fill(0),tr(l[4],l[8],1,a),tr(l[5],l[7],-1,a),Cr(a,l[0],1,u),a.fill(0),tr(l[3],l[8],1,a),tr(l[5],l[6],-1,a),Cr(a,l[1],-1,u),a.fill(0),tr(l[3],l[7],1,a),tr(l[4],l[6],-1,a),Cr(a,l[2],1,u);const f=Pc;for(let y=0;y<3;y++)for(let B=y;B<3;B++){const h=f[y*3+B];h.fill(0),tr(l[y*3],l[B*3],1,h),tr(l[y*3+1],l[B*3+1],1,h),tr(l[y*3+2],l[B*3+2],1,h),B!==y&&f[B*3+y].set(h)}const d=Ac;for(let y=0;y<10;y++)d[y]=f[0][y]+f[4][y]+f[8][y];let x=1;for(let y=0;y<3;y++){const B=y*3;for(let h=0;h<3;h++){const P=s[x++];P.fill(0),Cr(f[B],l[h],2,P),Cr(f[B+1],l[3+h],2,P),Cr(f[B+2],l[6+h],2,P),Cr(d,l[B+h],-1,P)}}const g=Cc;for(let y=0;y<10;y++)g[y].set(s[y]);for(let y=0;y<10;y++){let B=y,h=Math.abs(g[y][y]);for(let A=y+1;A<10;A++){const _=Math.abs(g[A][y]);_>h&&(h=_,B=A)}if(h<1e-14)return[];if(B!==y){const A=g[y];g[y]=g[B],g[B]=A}const P=g[y],S=1/P[y];for(let A=y;A<20;A++)P[A]*=S;for(let A=0;A<10;A++){if(A===y)continue;const _=g[A],R=_[y];if(R!==0)for(let M=y;M<20;M++)_[M]-=R*P[M]}}const p=Mc;for(let y=0;y<10;y++){const B=p[y];B.fill(0);const[h,P,S]=dc[y],A=fi.get(aa(h+1,P,S));if(A>=10)B[A-10]=1;else{const _=g[A];for(let R=0;R<10;R++)B[R]=-_[10+R]}}const b=[];let m;try{m=gc(p)}catch{return[]}for(let y=0;y<m.length;y++){const B=xc(p,m[y]);if(Math.abs(B[9])<1e-12)continue;const h=1/B[9],[P,S,A]=mc(s,B[6]*h,B[7]*h,B[8]*h),_=new Array(9);let R=0;for(let w=0;w<9;w++){const I=P*o[w]+S*r[w]+A*c[w]+i[w];_[w]=I,R+=I*I}const M=Math.sqrt(R);if(!(M>0)||!Number.isFinite(M))continue;const E=1/M;for(let w=0;w<9;w++)_[w]*=E;b.push(_)}return b}function _a(n,e,t,o,r){const c=n[0],i=n[1],l=n[2],s=n[3],u=n[4],a=n[5],f=n[6],d=n[7],x=n[8],g=c*e+i*t+l,p=s*e+u*t+a,b=f*e+d*t+x,m=c*o+s*r+f,y=i*o+u*r+d,B=o*g+r*p+b,h=g*g+p*p+m*m+y*y;return h>0?B*B/h:1/0}function Oc(n,e,{thresh:t=.001,maxIters:o=400,minIters:r=64,confidence:c=.999,altFrac:i=.9,maxAlternatives:l=4}={}){const s=Math.min(n.length,e.length);if(s<5)return null;const u=t*t,a=new Float64Array(s),f=new Float64Array(s),d=new Float64Array(s),x=new Float64Array(s);for(let E=0;E<s;E++)a[E]=n[E][0],f[E]=n[E][1],d[E]=e[E][0],x[E]=e[E][1];let g=(625341585^s)>>>0;const p=()=>(g=g*1664525+1013904223>>>0,g/2**32);let b=0,m=o;const y=[],B=(E,w)=>Math.abs(E.reduce((I,C,F)=>I+C*w[F],0))>.999,h=(E,w)=>{const I=y.findIndex(C=>B(C.E,E));I>=0?w>y[I].count&&(y[I]={E,count:w}):y.push({E,count:w}),y.sort((C,F)=>F.count-C.count),y.length>l*2&&(y.length=l*2)},P=new Int32Array(5),S=new Array(5),A=new Array(5);for(let E=0;E<m;E++){let w=0;for(;w<5;){const I=Math.floor(p()*s);let C=!1;for(let F=0;F<w;F++)if(P[F]===I){C=!0;break}C||(P[w]=I,S[w]=n[I],A[w]=e[I],w++)}for(const I of _c(S,A)){let C=0;for(let F=0;F<s;F++)_a(I,a[F],f[F],d[F],x[F])<=u&&C++;if(C>=i*b&&h(I,C),C>b){b=C;const F=C/s,j=Math.log(1-c)/Math.log(Math.max(1e-12,1-F**5));m=Math.min(o,Math.max(E+1,r,Math.ceil(j)))}}}if(!y.length)return null;const _=y[0].E,R=new Uint8Array(s);for(let E=0;E<s;E++)R[E]=_a(_,a[E],f[E],d[E],x[E])<=u?1:0;const M=y.filter(E=>E.count>=i*b).slice(0,l);return{E:_,inliers:R,count:b,alternatives:M}}function Dt(n,e,t){const o=t??new Float64Array(9),r=n[0],c=n[1],i=n[2],l=n[3],s=n[4],u=n[5],a=n[6],f=n[7],d=n[8],x=e[0],g=e[1],p=e[2],b=e[3],m=e[4],y=e[5],B=e[6],h=e[7],P=e[8];return o[0]=r*x+c*b+i*B,o[1]=r*g+c*m+i*h,o[2]=r*p+c*y+i*P,o[3]=l*x+s*b+u*B,o[4]=l*g+s*m+u*h,o[5]=l*p+s*y+u*P,o[6]=a*x+f*b+d*B,o[7]=a*g+f*m+d*h,o[8]=a*p+f*y+d*P,o}function Tc(n,e,t){const o=n[0],r=n[1],c=n[2],i=n[3],l=n[4],s=n[5],u=n[6],a=n[7],f=n[8],d=e[0],x=e[1],g=e[2],p=e[3],b=e[4],m=e[5],y=e[6],B=e[7],h=e[8];t[0]=o*d+i*p+u*y,t[1]=o*x+i*b+u*B,t[2]=o*g+i*m+u*h,t[3]=r*d+l*p+a*y,t[4]=r*x+l*b+a*B,t[5]=r*g+l*m+a*h,t[6]=c*d+s*p+f*y,t[7]=c*x+s*b+f*B,t[8]=c*g+s*m+f*h}function Oa(n,e,t){const o=n[0],r=n[1],c=n[2],i=n[3],l=n[4],s=n[5],u=n[6],a=n[7],f=n[8],d=e[0],x=e[1],g=e[2],p=e[3],b=e[4],m=e[5],y=e[6],B=e[7],h=e[8];t[0]=o*d+r*x+c*g,t[1]=o*p+r*b+c*m,t[2]=o*y+r*B+c*h,t[3]=i*d+l*x+s*g,t[4]=i*p+l*b+s*m,t[5]=i*y+l*B+s*h,t[6]=u*d+a*x+f*g,t[7]=u*p+a*b+f*m,t[8]=u*y+a*B+f*h}function qo(n){return n[0]*(n[4]*n[8]-n[5]*n[7])-n[1]*(n[3]*n[8]-n[5]*n[6])+n[2]*(n[3]*n[7]-n[4]*n[6])}function qr(n,e){const t=n[0]*e[0]+n[1]*e[1]+n[2]*e[2]+n[3]*e[3]+n[4]*e[4]+n[5]*e[5]+n[6]*e[6]+n[7]*e[7]+n[8]*e[8],o=Math.max(-1,Math.min(1,(t-1)*.5));return Math.acos(o)}function Vo(n,e,t,o,r,c,i,l){const s=l??new Float64Array(9),u=n[0],a=n[1],f=n[2],d=n[3],x=n[4],g=n[5],p=n[6],b=n[7],m=n[8],y=u*e,B=a*e,h=u*t+a*o+f,P=d*e,S=x*e,A=d*t+x*o+g,_=p*e,R=b*e,M=p*t+b*o+m;return s[0]=r*y,s[1]=r*B,s[2]=r*h,s[3]=r*P,s[4]=r*S,s[5]=r*A,s[6]=c*y+i*P+_,s[7]=c*B+i*S+R,s[8]=c*h+i*A+M,s}function ia(n){let e=0;for(let M=0;M<9;M++){const E=Math.abs(n[M]);E>e&&(e=E)}if(!(e>1e-30)||!Number.isFinite(e))return null;const t=1/e,o=new Float64Array(9);for(let M=0;M<9;M++)o[M]=n[M]*t;const r=new Float64Array(9);Tc(o,o,r);const c=new Float64Array([1,0,0,0,1,0,0,0,1]);for(let M=0;M<30&&!(Math.abs(r[1])+Math.abs(r[2])+Math.abs(r[5])<=1e-15*(Math.abs(r[0])+Math.abs(r[4])+Math.abs(r[8])+1e-30));M++)for(let w=0;w<3;w++){const I=w===0||w===1?0:1,C=w===0?1:2,F=r[I*3+C];if(Math.abs(F)<=1e-18)continue;const j=r[I*3+I],v=r[C*3+C],T=(v-j)/(2*F),G=T>=0?1/(T+Math.sqrt(1+T*T)):-1/(-T+Math.sqrt(1+T*T)),k=1/Math.sqrt(1+G*G),N=G*k;r[I*3+I]=j-G*F,r[C*3+C]=v+G*F,r[I*3+C]=0,r[C*3+I]=0;const U=3-I-C,z=r[U*3+I],L=r[U*3+C];r[U*3+I]=r[I*3+U]=k*z-N*L,r[U*3+C]=r[C*3+U]=N*z+k*L;for(let D=0;D<3;D++){const q=c[D*3+I],O=c[D*3+C];c[D*3+I]=k*q-N*O,c[D*3+C]=N*q+k*O}}const i=[0,1,2],l=[Math.max(0,r[0]),Math.max(0,r[4]),Math.max(0,r[8])];i.sort((M,E)=>l[E]-l[M]);const s=new Float64Array([Math.sqrt(l[i[0]])*e,Math.sqrt(l[i[1]])*e,Math.sqrt(l[i[2]])*e]),u=new Float64Array(9);for(let M=0;M<3;M++){const E=i[M];u[M]=c[E],u[3+M]=c[3+E],u[6+M]=c[6+E]}qo(u)<0&&(u[2]=-u[2],u[5]=-u[5],u[8]=-u[8]);const a=new Float64Array(9),f=o[0]*u[0]+o[1]*u[3]+o[2]*u[6],d=o[3]*u[0]+o[4]*u[3]+o[5]*u[6],x=o[6]*u[0]+o[7]*u[3]+o[8]*u[6],g=Math.hypot(f,d,x);if(!(g>1e-12))return null;const p=f/g,b=d/g,m=x/g;let y=o[0]*u[1]+o[1]*u[4]+o[2]*u[7],B=o[3]*u[1]+o[4]*u[4]+o[5]*u[7],h=o[6]*u[1]+o[7]*u[4]+o[8]*u[7];const P=y*p+B*b+h*m;y-=P*p,B-=P*b,h-=P*m;const S=Math.hypot(y,B,h);if(!(S>1e-12))return null;y/=S,B/=S,h/=S;const A=b*h-m*B,_=m*y-p*h,R=p*B-b*y;return a[0]=p,a[1]=y,a[2]=A,a[3]=b,a[4]=B,a[5]=_,a[6]=m,a[7]=h,a[8]=R,{U:a,S:s,V:u}}const Rc=new Float64Array(3),Fc=new Float64Array(9);function Uc(n,e){let t=0;for(let O=0;O<9;O++){const V=Math.abs(n[O]);V>t&&(t=V)}if(!(t>1e-30)||!Number.isFinite(t))return!1;const o=1/t,r=n[0]*o,c=n[1]*o,i=n[2]*o,l=n[3]*o,s=n[4]*o,u=n[5]*o,a=n[6]*o,f=n[7]*o,d=n[8]*o,x=r*r+l*l+a*a,g=c*c+s*s+f*f,p=i*i+u*u+d*d,b=r*c+l*s+a*f,m=r*i+l*u+a*d,y=c*i+s*u+f*d,B=b*b+m*m+y*y;if(B<=1e-30){let O=Math.max(0,x),V=Math.max(0,g),$=Math.max(0,p);if(O<V){const K=O;O=V,V=K}if(V<$){const K=V;V=$,$=K}if(O<V){const K=O;O=V,V=K}return e[0]=Math.sqrt(O)*t,e[1]=Math.sqrt(V)*t,e[2]=Math.sqrt($)*t,!0}const h=(x+g+p)/3,P=x-h,S=g-h,A=p-h,_=P*P+S*S+A*A+2*B,R=Math.sqrt(_/6);if(!(R>1e-30)||!Number.isFinite(R)){const O=Math.sqrt(Math.max(0,h))*t;return e[0]=O,e[1]=O,e[2]=O,!0}const M=1/R,E=P*M,w=S*M,I=A*M,C=b*M,F=m*M,j=y*M,v=.5*(E*(w*I-j*j)-C*(C*I-j*F)+F*(C*j-w*F)),T=v<=-1?-1:v>=1?1:v,G=Math.acos(T)/3,k=2*Math.PI/3,N=h+2*R*Math.cos(G),U=h+2*R*Math.cos(G+k),z=3*h-N-U;if(!Number.isFinite(N)||!Number.isFinite(z)||!Number.isFinite(U)){const O=ia(n);return O?(e[0]=O.S[0],e[1]=O.S[1],e[2]=O.S[2],!0):!1}let L=Math.max(0,N),D=Math.max(0,z),q=Math.max(0,U);if(L<D){const O=L;L=D,D=O}if(D<q){const O=D;D=q,q=O}if(L<D){const O=L;L=D,D=O}return e[0]=Math.sqrt(L)*t,e[1]=Math.sqrt(D)*t,e[2]=Math.sqrt(q)*t,!0}function no(n,e,t){const o=Math.max(e,t,1);return Math.max(.3*o,Math.min(3*o,n))}function Gc(n,e){const t=Fc,o=Rc,r=[],c=[];for(let _=0;_<e.length;_++){const R=e[_];if(R.inlierCount<24||R.F.length!==9)continue;const M=n[R.idxA],E=n[R.idxB],w=no(M.focalPriorPx,M.width,M.height),I=no(E.focalPriorPx,E.width,E.height);Vo(R.F,w,M.cx,M.cy,I,E.cx,E.cy,t);let C=0,F=0;for(let k=0;k<3;k++)for(let N=0;N<3;N++){const U=t[k*3+N];F+=U*U;const z=.5*(U+t[N*3+k]);C+=z*z}const j=F>1e-30?Math.sqrt(C/F):0;if(j<.04)continue;let v=1;const T=Math.min(R.inlierCount,R.inliers.length>>>1);if(T>=1){const k=Math.min(32,T);c.length=0;for(let U=0;U<k;U++){const z=k===T?U:Math.floor(U*T/k),L=R.inliers[z*2],D=R.inliers[z*2+1],q=M.xy[L*2]-E.xy[D*2],O=M.xy[L*2+1]-E.xy[D*2+1];c.push(Math.hypot(q,O))}c.sort((U,z)=>U-z);const N=Math.max(M.width,M.height,E.width,E.height,1);v=c[c.length>>1]/N}const G=Math.max(.01,v)*Math.sqrt(R.inlierCount);r.push({pair:R,pairScore:G,symFrac:j})}if(r.length<4)return 1;r.sort((_,R)=>R.pairScore-_.pairScore);const i=r.slice(0,48),l=_=>{let R=0,M=0;for(let E=0;E<i.length;E++){const w=i[E],I=w.pair,C=n[I.idxA],F=n[I.idxB],j=no(C.focalPriorPx*_,C.width,C.height),v=no(F.focalPriorPx*_,F.width,F.height);if(Vo(I.F,j,C.cx,C.cy,v,F.cx,F.cy,t),!Uc(t,o))continue;const T=o[0],G=o[1],k=T+G;if(!(k>1e-18))continue;const N=Math.abs(T-G)/k,U=I.inlierCount*Math.min(1,w.symFrac/.12);R+=U*N,M+=U}return M===0?1e9:R/M},s=_=>{const R=l(_);if(R>=1e9)return R;const M=Math.log(_);return R+.002*M*M},u=33,a=Math.log(.28),f=Math.log(2.2);let d=0,x=1/0,g=0,p=1/0;const b=new Float64Array(u);for(let _=0;_<u;_++){const R=Math.exp(a+(f-a)*(_/(u-1)));b[_]=R;const M=l(R);M<p&&(p=M,g=_);const E=Math.log(R),w=M>=1e9?M:M+.002*E*E;w<x&&(x=w,d=_)}if(g===0||g===u-1)return 1;let m=b[Math.max(0,d-1)],y=b[Math.min(u-1,d+1)];const B=.5*(Math.sqrt(5)-1);let h=y-B*(y-m),P=m+B*(y-m),S=s(h),A=s(P);for(let _=0;_<16;_++)S<A?(y=P,P=h,A=S,h=y-B*(y-m),S=s(h)):(m=h,h=P,S=A,P=m+B*(y-m),A=s(P));return S<A?h:P}function jc(n,e,t,o,r,c){const i=Math.hypot(n,e,1),l=n/i,s=e/i,u=1/i,a=Math.hypot(t,o,1),f=t/a,d=o/a,x=1/a,g=r[0]*f+r[3]*d+r[6]*x,p=r[1]*f+r[4]*d+r[7]*x,b=r[2]*f+r[5]*d+r[8]*x,m=-(r[0]*c[0]+r[3]*c[1]+r[6]*c[2]),y=-(r[1]*c[0]+r[4]*c[1]+r[7]*c[2]),B=-(r[2]*c[0]+r[5]*c[1]+r[8]*c[2]),h=l*g+s*p+u*b,P=1-h*h;if(!(P>1e-10))return null;const S=m*l+y*s+B*u,A=m*g+y*p+B*b,_=(S-h*A)/P,R=(h*S-A)/P;if(!Number.isFinite(_)||!Number.isFinite(R))return null;const M=_*u,E=R*x;return{zA:M,zB:E,cosAngle:h}}const Dc=new Float64Array([0,-1,0,1,0,0,0,0,1]),Nc=new Float64Array([0,1,0,-1,0,0,0,0,1]),Ta=new Float64Array(9),Ra=new Float64Array(9),Lc=new Float64Array(9),zc=new Float64Array(9),gr=new Float64Array(3),Xr=new Float64Array(3);function Fa(n,e,t,o,r,c,i,l,s,u,a){const f=a!==void 0?a:ia(n);if(!f)return null;const{U:d,S:x,V:g}=f;if(!(x[0]>1e-15)||x[1]<1e-6*x[0])return null;Dt(d,Dc,Ta),Dt(d,Nc,Ra);const p=Lc,b=zc;if(Oa(Ta,g,p),Oa(Ra,g,b),qo(p)<0)for(let k=0;k<9;k++)p[k]=-p[k];if(qo(b)<0)for(let k=0;k<9;k++)b[k]=-b[k];const m=Math.hypot(d[2],d[5],d[8]);if(!(m>1e-12))return null;gr[0]=d[2]/m,gr[1]=d[5]/m,gr[2]=d[8]/m,Xr[0]=-gr[0],Xr[1]=-gr[1],Xr[2]=-gr[2];const y=[p,p,b,b],B=[gr,Xr,gr,Xr],h=o.length>>1;if(h===0)return null;const P=Math.min(64,h),S=1/r,A=1/l,_=Math.cos(.5*Math.PI/180),R=Math.cos(.1*Math.PI/180);let M=-1,E=-1,w=0,I=!1,C=0;const F=new Float64Array(P),j=new Float64Array(P),v=new Float64Array(P),T=[],G=[];for(let k=0;k<4;k++){const N=y[k],U=B[k];let z=0,L=0,D=0;for(let Y=0;Y<P;Y++){const X=Math.floor(Y*h/P),H=o[X*2],Q=o[X*2+1],W=(e[H*2]-c)*S,tn=(e[H*2+1]-i)*S,on=(t[Q*2]-s)*A,rn=(t[Q*2+1]-u)*A,un=jc(W,tn,on,rn,N,U);if(!un)continue;F[z]=un.zA,j[z]=un.zB,v[z]=un.cosAngle,z+=1;const Bn=Math.abs(un.cosAngle);Bn<=_&&(L+=1),Bn<=R&&(D+=1)}const q=L>=8?_:D>0?R:1/0;let O=0,V=0;T.length=0,G.length=0;for(let Y=0;Y<z;Y++){if(q!==1/0&&Math.abs(v[Y])>q)continue;const X=F[Y],H=j[Y];V+=1,T.push(X),q===1/0?X>1e-4&&H>1e-4&&(O+=1,G.push(v[Y])):X>1e-4&&H>1e-4&&X<1e6&&H<1e6&&(O+=1,G.push(v[Y]))}const $=V>0?O/V:0;if(O>M||O===M&&$>E)if(M=O,E=$,w=k,T.length>0?(T.sort((Y,X)=>Y-X),I=T[T.length>>1]>0):I=!1,G.length>0){G.sort((X,H)=>X-H);const Y=G[G.length>>1];C=Math.acos(Math.max(-1,Math.min(1,Y)))*180/Math.PI}else C=0}return{R:y[w].slice(),t:B[w].slice(),cheiralityScore:E,medianDepthOk:I,medianParallaxDeg:C}}function sa(n){const e=new Map,t=(o,r,c,i)=>{let l=e.get(o);l||(l=new Map,e.set(o,l)),l.set(r,{R:c,forward:i})};for(const o of n)t(o.idxA,o.idxB,o.R_ab,!0),t(o.idxB,o.idxA,o.R_ab,!1);return e}function zr(n,e){if(n.forward)e.set(n.R);else{const t=n.R;e[0]=t[0],e[1]=t[3],e[2]=t[6],e[3]=t[1],e[4]=t[4],e[5]=t[7],e[6]=t[2],e[7]=t[5],e[8]=t[8]}}const So=new Float64Array(9),Po=new Float64Array(9),Ao=new Float64Array(9),ko=new Float64Array(9),pi=new Float64Array([1,0,0,0,1,0,0,0,1]);function Yo(n,e,t,o,r=24){const c=n.get(e),i=n.get(t);if(!c||!i)return{count:0,medianRad:1/0};const l=c.size<i.size?c:i,s=c.size<i.size?i:c,u=[];for(const a of l.keys()){if(a===e||a===t||!s.has(a))continue;const f=i.get(a),d=n.get(a)?.get(e);if(!(!f||!d)&&(zr(f,So),zr(d,Po),Dt(So,o,ko),Dt(Po,ko,Ao),u.push(qr(Ao,pi)),u.length>=r))break}return u.length===0?{count:0,medianRad:1/0}:(u.sort((a,f)=>a-f),{count:u.length,medianRad:u[u.length>>1]})}function qc(n,e,t){const o=()=>typeof performance<"u"?performance.now():Date.now(),r=o(),c=n.length,i=[],l=new Float64Array(9),s=[],u=[];for(let R=0;R<e.length;R++){const M=e[R];if(M.inlierCount<16||M.F.length!==9||M.idxA===M.idxB||M.idxA<0||M.idxB<0||M.idxA>=c||M.idxB>=c)continue;const E=n[M.idxA],w=n[M.idxB],I=t[M.idxA],C=t[M.idxB];Vo(M.F,I,E.cx,E.cy,C,w.cx,w.cy,l);const F=ia(l),j=F&&F.S[0]>1e-15?F.S[1]/F.S[0]:0,v=M.inliers.subarray(0,M.inlierCount*2),T=j>1e-6?Fa(l,E.xy,w.xy,v,I,E.cx,E.cy,C,w.cx,w.cy,F):null,G=!!(T&&T.medianDepthOk&&(T.cheiralityScore>=.65||j>=.92&&T.cheiralityScore>=.55&&T.medianParallaxDeg<1.5));s.push({pair:M,svRatio:j,decomp:T,pass1Ok:G}),G&&T&&j>=.85&&M.inlierCount>=24&&u.push({idxA:M.idxA,idxB:M.idxB,R_ab:T.R})}const a=sa(u),f=o()-r,d=o();let x=0;const g=5*Math.PI/180,p=96;for(let R=0;R<s.length;R++){const M=s[R],E=M.pair,w=n[E.idxA],I=n[E.idxB],C=t[E.idxA],F=t[E.idxB],j=E.inliers.subarray(0,E.inlierCount*2),v=M.pass1Ok&&M.decomp?Yo(a,E.idxA,E.idxB,M.decomp.R):{count:0,medianRad:1/0};let T=M.pass1Ok?M.decomp:null;if(!(M.pass1Ok&&M.svRatio>=.7&&v.count>=1&&v.medianRad<=g)&&(!M.pass1Ok||M.svRatio<.85||v.count>0&&v.medianRad>g||v.count===0&&E.inlierCount<30)){x+=1;const N=j.length>>>1,U=Math.min(p,N),z=new Array(U),L=new Array(U),D=1/C,q=1/F;for(let H=0;H<U;H++){const Q=U===N?H:Math.floor(H*N/U),W=j[Q*2],tn=j[Q*2+1];z[H]=[(w.xy[W*2]-w.cx)*D,(w.xy[W*2+1]-w.cy)*D],L[H]=[(I.xy[tn*2]-I.cx)*q,(I.xy[tn*2+1]-I.cy)*q]}const O=w.detectScale,V=I.detectScale,$=H=>typeof H=="number"&&Number.isFinite(H)&&H>0?Math.min(1,H):1,K=Math.min($(O),$(V)),Y=K<1?Math.min(8,1/K):1,X=Oc(z,L,{thresh:1.2*Y/Math.min(C,F),maxIters:M.pass1Ok?40:60,minIters:M.pass1Ok?12:16,confidence:.99,maxAlternatives:3});if(X&&X.count>=12){const H=X.alternatives.length>0?X.alternatives.map(rn=>rn.E):[X.E];let Q=null,W=0,tn=1/0,on=-1;for(const rn of H){const un=Fa(rn,w.xy,I.xy,j,C,w.cx,w.cy,F,I.cx,I.cy);if(!un||un.cheiralityScore<.65||!un.medianDepthOk)continue;const Bn=Yo(a,E.idxA,E.idxB,un.R);(!Q||Bn.count>0&&W===0||Bn.count>0&&W>0&&(Bn.medianRad<tn-1e-9||Math.abs(Bn.medianRad-tn)<=1e-9&&un.cheiralityScore>on)||Bn.count===0&&W===0&&un.cheiralityScore>on)&&(Q=un,W=Bn.count,tn=Bn.medianRad,on=un.cheiralityScore)}Q&&(M.pass1Ok&&(v.count>0&&(W===0||v.medianRad<=tn)||M.svRatio>=.85&&!(v.count>0&&W>0&&tn<v.medianRad)||M.svRatio>=.92&&!(v.count>0&&W>0&&tn<v.medianRad-.001))||(T=Q))}}T&&i.push({idxA:E.idxA,idxB:E.idxB,R_ab:T.R,t_ab:T.t,inliers:j,weight:E.inlierCount*T.cheiralityScore,cheiralityScore:T.cheiralityScore,parallaxDeg:T.medianParallaxDeg})}const b=o()-d,m=o(),y=Xc(c,i,10*Math.PI/180),B=o()-m,h=Array.from({length:c},()=>[]);for(let R=0;R<y.length;R++){const M=y[R];h[M.idxA].push(M.idxB),h[M.idxB].push(M.idxA)}const P=new Uint8Array(c);let S=[];for(let R=0;R<c;R++){if(P[R]||h[R].length===0)continue;const M=[R];P[R]=1;const E=[];for(;M.length>0;){const w=M.pop();E.push(w);for(const I of h[w])P[I]||(P[I]=1,M.push(I))}E.length>S.length&&(S=E)}const A=new Uint8Array(c);for(const R of S)A[R]=1;const _=y.filter(R=>A[R.idxA]&&A[R.idxB]);return S.sort((R,M)=>R-M),{edges:_,componentImages:S,timing:{pass1Ms:f,pass2Ms:b,repairCount:x,pruneMs:B}}}function Ua(n,e,t,o){let r=n.get(e);r||(r=new Map,n.set(e,r)),r.set(t,{R:o,forward:!0});let c=n.get(t);c||(c=new Map,n.set(t,c)),c.set(e,{R:o,forward:!1})}function Vc(n,e,t,o,r=5){if(!n.get(e)||!n.has(t))return{found:!1,errRad:1/0};const i=new Map([[e,0]]),l=[{node:e,depth:0,R:new Float64Array([1,0,0,0,1,0,0,0,1])}],s=new Float64Array(9);let u=0,a=r+1,f=1/0;for(;u<l.length;){const d=l[u++];if(d.depth>=a||d.depth>=r)continue;const x=n.get(d.node);if(!x)continue;const g=d.depth+1;for(const[p,b]of x){if(p===d.node)continue;if(p===t){zr(b,s);const y=Dt(s,d.R),B=qr(y,o);g<a?(a=g,f=B):B<f&&(f=B);continue}if(g>=r||g>=a)continue;const m=i.get(p);m!==void 0&&m<g||m===void 0&&(i.set(p,g),zr(b,s),l.push({node:p,depth:g,R:Dt(s,d.R)}))}}return f<1/0?{found:!0,errRad:f}:{found:!1,errRad:1/0}}function Yc(n,e){const t=Array.from({length:n},()=>[]);for(let c=0;c<e.length;c++){const i=e[c];i.idxA<0||i.idxB<0||i.idxA>=n||i.idxB>=n||(t[i.idxA].push(i.idxB),t[i.idxB].push(i.idxA))}const o=new Uint8Array(n),r=[];for(let c=0;c<n;c++){if(o[c]||t[c].length===0)continue;const i=[c];o[c]=1;const l=[];for(;i.length>0;){const s=i.pop();l.push(s);for(const u of t[s])o[u]||(o[u]=1,i.push(u))}l.sort((s,u)=>s-u),r.push(l)}return r.sort((c,i)=>i.length-c.length),r}function Wc(n){const e=new Map,t=(o,r,c,i,l)=>{let s=e.get(o);s||(s=new Map,e.set(o,s)),s.set(r,{R:c,forward:i,weight:l})};for(const o of n)t(o.idxA,o.idxB,o.R_ab,!0,o.weight),t(o.idxB,o.idxA,o.R_ab,!1,o.weight);return e}function Kc(n,e,t){n.get(e)?.delete(t),n.get(t)?.delete(e)}function Uo(n,e,t){const o=n.get(e.idxA),r=n.get(e.idxB);if(!o||!r)return{count:0,wMed:1/0,goodCnt:0,goodFrac:0,minErr:1/0};const c=o.size<r.size?o:r,i=o.size<r.size?r:o,l=[];let s=0,u=0,a=0,f=1/0;for(const g of c.keys()){if(g===e.idxA||g===e.idxB||!i.has(g))continue;const p=r.get(g),b=n.get(g)?.get(e.idxA);if(!p||!b)continue;zr(p,So),zr(b,Po),Dt(So,e.R_ab,ko),Dt(Po,ko,Ao);const m=qr(Ao,pi),y=Math.min(p.weight,b.weight);l.push({err:m,tw:y}),s+=y,m<=t&&(u+=y,a+=1),m<f&&(f=m)}if(l.length===0)return{count:0,wMed:1/0,goodCnt:0,goodFrac:0,minErr:1/0};l.sort((g,p)=>g.err-p.err);let d=0,x=l[l.length-1].err;for(let g=0;g<l.length;g++)if(d+=l[g].tw,d>=s*.5){x=l[g].err;break}return{count:l.length,wMed:x,goodCnt:a,goodFrac:u/Math.max(1e-9,s),minErr:f}}function Xc(n,e,t){if(e.length<3)return e;const o=22*Math.PI/180,r=[],c=[],i=[],l=new Map,s=new Int32Array(n);for(let y=0;y<n;y++)s[y]=y;const u=y=>{let B=y;for(;s[B]!==B;)B=s[B];let h=y;for(;s[h]!==B;){const P=s[h];s[h]=B,h=P}return B},a=(y,B)=>{const h=u(y),P=u(B);return h===P?!1:(s[P]=h,!0)},f=new Set(e),d=Wc(e),x=new Map,g=(y,B)=>y<B?`${y}:${B}`:`${B}:${y}`,p=new Map;for(const y of e)x.set(g(y.idxA,y.idxB),y),p.set(y,Uo(d,y,t));const b=t*1.2;for(let y=0;y<e.length;y++){let B=null,h=null;for(const E of f){const w=p.get(E);if(w.count===0||w.wMed<=t)continue;w.goodCnt===0&&w.minErr>b&&(!B||w.minErr>B.st.minErr+1e-9||Math.abs(w.minErr-B.st.minErr)<=1e-9&&E.weight<B.e.weight)&&(B={e:E,st:w});const I=(1-w.goodFrac)*100+w.wMed*180/Math.PI-Math.min(20,Math.log2(Math.max(1,E.weight)));(!h||I>h.score+1e-9||Math.abs(I-h.score)<=1e-9&&E.weight<h.e.weight)&&(h={e:E,st:w,score:I})}const P=B??h;if(!P)break;const S=P.e.idxA,A=P.e.idxB,_=[],R=d.get(S),M=d.get(A);if(R&&M){const E=R.size<M.size?R:M,w=R.size<M.size?M:R;for(const I of E.keys())I!==S&&I!==A&&w.has(I)&&_.push(I)}f.delete(P.e),p.delete(P.e),Kc(d,S,A),l.set(P.e,P.st.wMed),c.push(P.e);for(let E=0;E<_.length;E++){const w=_[E],I=x.get(g(S,w));I&&f.has(I)&&p.set(I,Uo(d,I,t));const C=x.get(g(A,w));C&&f.has(C)&&p.set(C,Uo(d,C,t))}}for(const y of f){const B=p.get(y);B.count>0?(l.set(y,B.wMed),r.push(y),a(y.idxA,y.idxB)):i.push(y)}const m=y=>{const B=y.inliers.length>>>1;return B===0||B>=40&&y.cheiralityScore>=.65||B>=24&&y.cheiralityScore>=.75};if(i.length>0){const y=sa(r);i.sort((h,P)=>P.weight-h.weight);const B=t*1.5;for(const h of i){const P=Vc(y,h.idxA,h.idxB,h.R_ab,5);P.found?(l.set(h,P.errRad),P.errRad<=B?(r.push(h),Ua(y,h.idxA,h.idxB,h.R_ab),a(h.idxA,h.idxB)):c.push(h)):m(h)?(r.push(h),Ua(y,h.idxA,h.idxB,h.R_ab),a(h.idxA,h.idxB)):(l.set(h,Math.PI),c.push(h))}}if(c.length>0){const y=c.filter(B=>(l.get(B)??1/0)<=o&&m(B));y.sort((B,h)=>{const P=Math.floor((l.get(B)??Math.PI)*180/Math.PI/3),S=Math.floor((l.get(h)??Math.PI)*180/Math.PI/3);return P!==S?P-S:h.weight-B.weight});for(const B of y)a(B.idxA,B.idxB)&&r.push(B)}return r.length>0?r:e}function Hc(n,e){const t=new Float64Array(n*9),o=new Float64Array(n*3),r=new Uint8Array(n);for(let A=0;A<n;A++)t[A*9]=1,t[A*9+4]=1,t[A*9+8]=1;if(e.length===0||n===0)return{rotations:t,centers:o,registered:r,componentImages:[],anchorIdx:0};const c=sa(e),i=Array.from({length:n},()=>[]),l=new Float64Array(n);for(const A of e){const _=Yo(c,A.idxA,A.idxB,A.R_ab),R=_.count>0?1/(1+_.medianRad*180/Math.PI/2):.35,M=A.parallaxDeg!==void 0?Math.max(.15,Math.min(1,A.parallaxDeg/2)):1,E=A.weight*R*M;i[A.idxA].push({to:A.idxB,edge:A,forward:!0,mstScore:E}),i[A.idxB].push({to:A.idxA,edge:A,forward:!1,mstScore:E}),l[A.idxA]+=E,l[A.idxB]+=E}let s=0,u=-1;for(let A=0;A<n;A++)l[A]>u&&(u=l[A],s=A);const a=[s];r[s]=1;const f=new Float64Array(n).fill(-1),d=new Array(n).fill(null),x=new Int32Array(n).fill(-1),g=A=>{for(const _ of i[A])r[_.to]||_.mstScore>f[_.to]&&(f[_.to]=_.mstScore,d[_.to]=_,x[_.to]=A)};g(s);const p=new Float64Array(9),b=new Float64Array(9);for(;;){let A=-1,_=-1;for(let j=0;j<n;j++)!r[j]&&f[j]>_&&(_=f[j],A=j);if(A<0)break;const R=x[A],M=d[A],E=M.edge,w=t.subarray(R*9,R*9+9),I=o[R*3],C=o[R*3+1],F=o[R*3+2];if(M.forward){Dt(E.R_ab,w,p),t.set(p,A*9);const j=E.t_ab;o[A*3]=I-(p[0]*j[0]+p[3]*j[1]+p[6]*j[2]),o[A*3+1]=C-(p[1]*j[0]+p[4]*j[1]+p[7]*j[2]),o[A*3+2]=F-(p[2]*j[0]+p[5]*j[1]+p[8]*j[2])}else{const j=E.R_ab;b[0]=j[0],b[1]=j[3],b[2]=j[6],b[3]=j[1],b[4]=j[4],b[5]=j[7],b[6]=j[2],b[7]=j[5],b[8]=j[8],Dt(b,w,p),t.set(p,A*9);const v=E.t_ab;o[A*3]=I+(w[0]*v[0]+w[3]*v[1]+w[6]*v[2]),o[A*3+1]=C+(w[1]*v[0]+w[4]*v[1]+w[7]*v[2]),o[A*3+2]=F+(w[2]*v[0]+w[5]*v[1]+w[8]*v[2])}r[A]=1,a.push(A),g(A)}let m=0,y=0,B=0;for(const A of a)m+=o[A*3],y+=o[A*3+1],B+=o[A*3+2];const h=a.length;m/=h,y/=h,B/=h;let P=0;for(const A of a){const _=o[A*3]-m,R=o[A*3+1]-y,M=o[A*3+2]-B;o[A*3]=_,o[A*3+1]=R,o[A*3+2]=M,P+=_*_+R*R+M*M}const S=Math.sqrt(P/Math.max(1,h));if(S>1e-12){const A=1/S;for(const _ of a)o[_*3]*=A,o[_*3+1]*=A,o[_*3+2]*=A}return{rotations:t,centers:o,registered:r,componentImages:a,anchorIdx:s}}const $c=8e4;function mi(n,e,t,o,r=$c,c){const i=n.length,l=new Uint32Array(i+1);for(let F=0;F<i;F++)l[F+1]=l[F]+(n[F].xy.length>>>1);const s=l[i];if(s===0||e.length===0)return co();const u=new Int32Array(s).fill(-1),a=new Uint8Array(s),f=[],d=F=>{u[F]===-1&&(u[F]=F,f.push(F))},x=F=>{let j=F;for(;u[j]!==j;)j=u[j];let v=F;for(;u[v]!==j;){const T=u[v];u[v]=j,v=T}return j},g=(F,j)=>{const v=x(F),T=x(j);v!==T&&(a[v]<a[T]?u[v]=T:a[v]>a[T]?u[T]=v:(u[T]=v,a[v]+=1))},p=new Uint32Array(s);for(let F=0;F<i;F++)p.fill(F,l[F],l[F+1]);for(let F=0;F<e.length;F++){const j=e[F];if(!o[j.idxA]||!o[j.idxB])continue;const v=l[j.idxA],T=l[j.idxB],G=n[j.idxA].xy.length>>>1,k=n[j.idxB].xy.length>>>1,N=j.inliers;for(let U=0;U<N.length;U+=2){const z=N[U],L=N[U+1];if(z>=G||L>=k)continue;const D=v+z,q=T+L;d(D),d(q),g(D,q)}}if(f.length===0)return co();const b=new Map;for(let F=0;F<f.length;F++){const j=f[F],v=x(j);let T=b.get(v);T?T.push(j):(T=[j],b.set(v,T))}const m=[],y=new Int32Array(i),B=new Int32Array(i);let h=0;for(const F of b.values()){if(F.length<2)continue;if(F.length===2){p[F[0]]!==p[F[1]]&&m.push(F);continue}h+=1;let j=!1;for(let T=0;T<F.length;T++){const G=p[F[T]];y[G]===h?(B[G]=h,j=!0):y[G]=h}if(!j){m.push(F);continue}const v=[];for(let T=0;T<F.length;T++)B[p[F[T]]]!==h&&v.push(F[T]);v.length>=2&&m.push(v)}if(m.length===0)return co();let P=m;if(m.length>r){const F=new Int32Array(m.length),j=new Int32Array(m.length);for(let v=0;v<m.length;v++){j[v]=v;const T=m[v];let G=p[T[0]],k=G;for(let N=1;N<T.length;N++){const U=p[T[N]];U<G&&(G=U),U>k&&(k=U)}F[v]=k-G}j.sort((v,T)=>{const G=m[T].length-m[v].length;return G!==0?G:F[T]-F[v]}),P=new Array(r);for(let v=0;v<r;v++)P[v]=m[j[v]]}let S=0;for(let F=0;F<P.length;F++)S+=P[F].length;const A=P.length,_=new Uint32Array(A+1),R=new Uint32Array(S),M=new Float32Array(S*2),E=new Float32Array(S*2),w=new Uint32Array(S);let I=0,C=0;for(let F=0;F<A;F++){const j=P[F],v=C;for(let T=0;T<j.length;T++){const G=j[T],k=p[G],N=G-l[k],U=n[k].xy,z=U[N*2],L=U[N*2+1];let D,q;if(c){const O=c(k,z,L);if(!O)continue;D=O[0],q=O[1]}else{const O=1/t[k];D=(z-n[k].cx)*O,q=(L-n[k].cy)*O}R[C]=k,w[C]=N,E[C*2]=z,E[C*2+1]=L,M[C*2]=D,M[C*2+1]=q,C+=1}C-v>=2?(_[I]=v,I+=1):C=v}return I===0?co():(_[I]=C,{numTracks:I,numObs:C,trackPtr:I===A?_:_.subarray(0,I+1),obsImg:C===S?R:R.subarray(0,C),obsNormXY:C===S?M:M.subarray(0,C*2),obsPxXY:C===S?E:E.subarray(0,C*2),obsKp:C===S?w:w.subarray(0,C)})}function co(){return{numTracks:0,numObs:0,trackPtr:new Uint32Array(1),obsImg:new Uint32Array(0),obsNormXY:new Float32Array(0),obsPxXY:new Float32Array(0),obsKp:new Uint32Array(0)}}const Hr={rotAvgIters:250,epipolarIters:300,minTriangAngleDeg:1.5,maxReprojPx:4,focalSearch:!0};function Zc(n){const e=[];for(let o=0;o<n.length;o++){const r=n[o].detectScale;typeof r=="number"&&Number.isFinite(r)&&r>0&&e.push(Math.min(1,r))}if(e.length===0)return 1;e.sort((o,r)=>o-r);const t=e[e.length>>1];return t<.99?Math.min(4,1/t):1}function Jc(n){if(!n.allFinite)return{accepted:!1,reason:"Non-finite camera pose or 3D point"};if(n.covisComponents!==void 0&&n.covisComponents>1)return{accepted:!1,reason:`3D covisibility graph is disconnected into ${n.covisComponents} components`};if(n.multiViewScaleComponents!==void 0&&n.multiViewScaleComponents>1)return{accepted:!1,reason:`3+-view scale covisibility graph is disconnected into ${n.multiViewScaleComponents} multi-camera components`};if(n.hasBogusIntrinsics===!0)return{accepted:!1,reason:"Bogus camera intrinsics or excessive radial distortion"};if((n.wideBaselineChecked??0)>=10&&n.baselineAgreementFrac!==void 0&&!(n.baselineAgreementFrac>=.55))return{accepted:!1,reason:`Pose-graph baseline direction agreement too low (${(n.baselineAgreementFrac*100).toFixed(1)}% < 55%)`};if((n.checkedEdges??0)>=3){if(n.medianEdgeRotErrDeg!==void 0&&!(n.medianEdgeRotErrDeg<=6))return{accepted:!1,reason:`Pose-graph rotation residual too high (median=${n.medianEdgeRotErrDeg.toFixed(2)}°)`};if(n.edgeAgreementFrac!==void 0&&!(n.edgeAgreementFrac>=.7))return{accepted:!1,reason:`Pose-graph edge agreement too low (${(n.edgeAgreementFrac*100).toFixed(1)}% < 70%)`}}if(n.totalImages!==void 0&&n.totalImages>=6){const r=Math.floor(.5*n.totalImages);if(n.registered<r)return{accepted:!1,reason:`Primary model registered ${n.registered}/${n.totalImages} below 50% gate (${r})`};const c=Math.floor(.7*n.totalImages),i=n.totalRegisteredWithSecondary??n.registered;if(i<c)return{accepted:!1,reason:`Registered ${i}/${n.totalImages} below 70% total-image gate (${c})`}}const e=Math.max(3,Math.floor(.85*n.largestComponent));if(n.registered<e)return{accepted:!1,reason:`Registered ${n.registered}/${n.largestComponent} below 85% gate (${e})`};const t=Math.max(50,n.registered*25);if(n.points3D<t)return{accepted:!1,reason:`3D points ${n.points3D} below minimum gate (${t})`};const o=n.reprojScaleFactor&&n.reprojScaleFactor>1?n.reprojScaleFactor:1;return!(n.medianReprojPx<=2*o)||!(n.meanReprojPx<=3.5*o)?{accepted:!1,reason:`Reprojection error too high (median=${n.medianReprojPx.toFixed(2)}px, mean=${n.meanReprojPx.toFixed(2)}px)`}:{accepted:!0}}function Qc(n){switch(n){case"pinhole":return $n.SIMPLE_PINHOLE;case"radial2":return $n.RADIAL;case"opencv":case"full_opencv":return $n.OPENCV;default:return $n.SIMPLE_RADIAL}}function nu(n,e){const t=e??"auto",o=new Map,r=new Int32Array(n.length),c=[];for(let l=0;l<n.length;l++){const s=n[l],u=t==="per-image"?`img:${s.uuid}`:t==="shared"?`dim:${s.width}x${s.height}`:s.cameraGroupKey??(s.sensorId!==null&&s.sensorId!==void 0?`sensor:${String(s.sensorId)}`:`dim:${s.width}x${s.height}`);let a=o.get(u);if(a===void 0)a=c.length,o.set(u,a),c.push({groupKey:u,sensorId:t==="per-image"?null:s.sensorId??null,width:s.width,height:s.height,cxSum:s.cx,cySum:s.cy,fSum:s.focalPriorPx,imageIndices:[l]});else{const f=c[a];f.sensorId!==(s.sensorId??null)&&(f.sensorId=null),f.cxSum+=s.cx,f.cySum+=s.cy,f.fSum+=s.focalPriorPx,f.imageIndices.push(l)}r[l]=a}const i=c.map(l=>{const s=l.imageIndices.length;return{groupKey:l.groupKey,sensorId:l.sensorId,width:l.width,height:l.height,cx:l.cxSum/s,cy:l.cySum/s,focalPriorPx:l.fSum/s,imageIndices:l.imageIndices}});return{numCameras:i.length,imageCamera:r,camMeta:i}}function eu(n,e){const t=new Map;for(const r of e)r.sensorId!==null&&r.sensorId!==void 0&&t.set(r.sensorId,(t.get(r.sensorId)??0)+1);const o=[];for(let r=0;r<n.numCameras;r++){const c=n.cameraModel[r],i=r*le;let l=0,s=0,u=0,a=0;if(c===$n.SIMPLE_RADIAL)l=n.cameraParams[i+3];else if(c===$n.RADIAL)l=n.cameraParams[i+3],s=n.cameraParams[i+4];else if(c===$n.OPENCV)l=n.cameraParams[i+4],s=n.cameraParams[i+5],u=n.cameraParams[i+6],a=n.cameraParams[i+7];else continue;if(Math.abs(l)===0&&Math.abs(s)===0&&Math.abs(u)===0&&Math.abs(a)===0)continue;const f=e[r],d={...Number.isFinite(l)&&l!==0?{k1:l}:{},...Number.isFinite(s)&&s!==0?{k2:s}:{},...Number.isFinite(u)&&u!==0?{p1:u}:{},...Number.isFinite(a)&&a!==0?{p2:a}:{}};if(Object.keys(d).length===0)continue;const x=f&&f.sensorId!==null&&f.sensorId!==void 0&&(t.get(f.sensorId)??0)>1;if(f&&f.sensorId!==null&&f.sensorId!==void 0&&!x)o.push({sensorId:f.sensorId,...f.groupKey?{cameraGroupKey:f.groupKey}:{},full:!0,...d});else if(f)for(const g of f.imageIndices)n.registered[g]&&o.push({sensorId:f.sensorId??null,...f.groupKey?{cameraGroupKey:f.groupKey}:{},imageUuid:n.imageUuids[g],full:!0,...d})}return o}function gi(n){return{status:"rejected",reason:n,cameras:[],points:{pos:new Float64Array(0),col:null,colorMask:null,viewUuids:[],vcount:new Uint32Array(0),vcam:new Uint32Array(0),vkp:new Uint32Array(0),vx:null,vy:null},summary:{solver:"fastmap-gpu",rejected:!0,reason:n},secondaryModels:[]}}function yr(n,e){return{accepted:!1,rejectReason:n,result:gi(n),stats:{registered:e.registered??0,largestComponent:e.largestComponent??0,points3D:e.points3D??0,medianReprojPx:e.medianReprojPx??1/0,meanReprojPx:e.meanReprojPx??1/0,focalScale:e.focalScale,stageMs:e.stageMs}}}function tu(n,e,t,o,r,c){const i=e*le;n.fill(0,i,i+le),t===$n.OPENCV?(n[i]=o,n[i+1]=o,n[i+2]=r,n[i+3]=c):(n[i]=o,n[i+1]=r,n[i+2]=c)}function ru(n,e,t,o,r,c,i,l,s,u,a){const f=n.length,{numCameras:d,imageCamera:x,camMeta:g}=nu(n,a),p=new Int32Array(d),b=new Uint8Array(d),m=new Int32Array(d),y=new Int32Array(d),B=new Int32Array(d),h=new Float64Array(d*le),P=Fs(u);for(let D=0;D<d;D++){const q=g[D];let O=0;for(const $ of q.imageIndices)O+=e[$];const V=O/q.imageIndices.length;p[D]=D+1,b[D]=u,m[D]=P,y[D]=q.width,B[D]=q.height,tu(h,D,u,V,q.cx,q.cy)}const S=new Int32Array(f),A=new Array(f),_=new Array(f),R=new Int32Array(f),M=new Float64Array(f*3),E=new Int32Array(f+1);for(let D=0;D<f;D++){const q=n[D];S[D]=D+1,A[D]=q.uuid,_[D]=q.uuid,R[D]=r[D]?0:-1;const O=D*9,V=D*3,$=o[V],K=o[V+1],Y=o[V+2];M[V]=-(t[O]*$+t[O+1]*K+t[O+2]*Y),M[V+1]=-(t[O+3]*$+t[O+4]*K+t[O+5]*Y),M[V+2]=-(t[O+6]*$+t[O+7]*K+t[O+8]*Y),E[D+1]=E[D]+(q.xy.length>>>1)}const w=E[f],I=new Float64Array(w*2),C=new Int32Array(w);for(let D=0;D<f;D++){const q=n[D].xy,O=E[D],V=q.length>>>1;for(let $=0;$<V;$++)I[(O+$)*2]=q[$*2],I[(O+$)*2+1]=q[$*2+1],C[O+$]=D}const F=new Int32Array(w).fill(-1),j=new Int32Array(c.numTracks).fill(-1),v=[],T=[],G=[],k=new Float64Array(2),N=l*2;for(let D=0;D<c.numTracks;D++){if(!(i[D*4+3]>=0))continue;const q=i[D*4],O=i[D*4+1],V=i[D*4+2];if(!Number.isFinite(q)||!Number.isFinite(O)||!Number.isFinite(V))continue;const $=c.trackPtr[D],K=c.trackPtr[D+1],Y=[];let X=0,H=0,Q=0,W=0;for(let on=$;on<K;on++){const rn=c.obsImg[on],un=c.obsKp[on],Bn=E[rn]+un,ln=rn*9,On=rn*3,en=t[ln]*q+t[ln+1]*O+t[ln+2]*V+M[On],Z=t[ln+3]*q+t[ln+4]*O+t[ln+5]*V+M[On+1],nn=t[ln+6]*q+t[ln+7]*O+t[ln+8]*V+M[On+2],xn=x[rn];if(!Vt(h,xn,b[xn],en,Z,nn,k,0))continue;const Pn=Math.hypot(k[0]-I[Bn*2],k[1]-I[Bn*2+1]);if(!Number.isFinite(Pn)||Pn>N)continue;Y.push(on);const Fn=n[rn].rgb;Fn&&un*3+2<Fn.length&&(X+=Fn[un*3],H+=Fn[un*3+1],Q+=Fn[un*3+2],W+=1)}if(Y.length<2)continue;const tn=v.length/3;j[D]=tn,v.push(q,O,V);for(let on=0;on<Y.length;on++){const rn=Y[on];F[E[c.obsImg[rn]]+c.obsKp[rn]]=tn}W>0?(T.push(Math.round(X/W),Math.round(H/W),Math.round(Q/W)),G.push(1)):(T.push(180,180,180),G.push(0))}const U=v.length/3,z=new Uint8Array(U).fill(1);return{state:{numCameras:d,cameraIds:p,cameraModel:b,cameraColmapModelId:m,cameraWidth:y,cameraHeight:B,cameraParams:h,initialParams:new Float64Array(h),numImages:f,imageIds:S,imageNames:A,imageUuids:_,imageCamera:x,registered:new Uint8Array(r),rotation:new Float64Array(t),translation:M,component:R,imageOffset:E,numKeypoints:w,xy:I,imageOf:C,pointOf:F,rays:new Float64Array(w*3),raysDirty:!0,corrPtr:new Int32Array(w+1),corrTarget:new Int32Array(0),pairImages:new Int32Array(0),matchPtr:new Int32Array(1),matchKpA:new Int32Array(0),matchKpB:new Int32Array(0),pointCount:U,xyz:Float64Array.from(v),rgb:Uint8Array.from(T),hasColor:Uint8Array.from(G),alive:z,pixelCenterOffset:0,maxAngleErrorRad:2*Math.PI/180,minTriangulationAngleRad:s*Math.PI/180,maxReprojectionErrorPx:l},imgOffset:E,trackToPt:j,camMeta:g}}function Go(n,e){const t=new Uint8Array(n.numImages);t[e]=1;const o=e*9,r=e*3,c=-(n.rotation[o]*n.translation[r]+n.rotation[o+3]*n.translation[r+1]+n.rotation[o+6]*n.translation[r+2]),i=-(n.rotation[o+1]*n.translation[r]+n.rotation[o+4]*n.translation[r+1]+n.rotation[o+7]*n.translation[r+2]),l=-(n.rotation[o+2]*n.translation[r]+n.rotation[o+5]*n.translation[r+1]+n.rotation[o+8]*n.translation[r+2]);let s=-1,u=-1,a=0;for(let f=0;f<n.numImages;f++){if(f===e||!n.registered[f])continue;const d=f*9,x=f*3,g=-(n.rotation[d]*n.translation[x]+n.rotation[d+3]*n.translation[x+1]+n.rotation[d+6]*n.translation[x+2]),p=-(n.rotation[d+1]*n.translation[x]+n.rotation[d+4]*n.translation[x+1]+n.rotation[d+7]*n.translation[x+2]),b=-(n.rotation[d+2]*n.translation[x]+n.rotation[d+5]*n.translation[x+1]+n.rotation[d+8]*n.translation[x+2]),m=g-c,y=p-i,B=b-l,h=m*m+y*y+B*B;if(h>u){u=h,s=f;const P=Math.abs(n.translation[x]),S=Math.abs(n.translation[x+1]),A=Math.abs(n.translation[x+2]);a=P>=S&&P>=A?0:S>=A?1:2}}return{constantPose:t,fixedTranslation:s>=0?[{image:s,axis:a}]:[]}}function $r(n,e,t){const o=[];let r=!0;const c=new Float64Array(2);for(let f=0;f<n.numImages;f++){if(!n.registered[f])continue;for(let m=0;m<9;m++)Number.isFinite(n.rotation[f*9+m])||(r=!1);for(let m=0;m<3;m++)Number.isFinite(n.translation[f*3+m])||(r=!1);const d=n.imageCamera[f],[x,g,p,b]=vr(n.cameraParams,d,n.cameraModel[d]);(!Number.isFinite(x)||!(x>1)||!Number.isFinite(g)||!(g>1)||!Number.isFinite(p)||!Number.isFinite(b))&&(r=!1)}const i=new Uint32Array(n.pointCount),l=new Uint8Array(n.pointCount);for(let f=0;f<n.numKeypoints;f++){const d=n.pointOf[f];if(d<0)continue;if(!n.alive[d]){n.pointOf[f]=-1;continue}const x=n.imageOf[f];if(!n.registered[x])continue;const g=n.xyz[d*3],p=n.xyz[d*3+1],b=n.xyz[d*3+2];if(!Number.isFinite(g)||!Number.isFinite(p)||!Number.isFinite(b)){r=!1,l[d]=1,n.pointOf[f]=-1;continue}const m=x*9,y=x*3,B=n.rotation[m]*g+n.rotation[m+1]*p+n.rotation[m+2]*b+n.translation[y],h=n.rotation[m+3]*g+n.rotation[m+4]*p+n.rotation[m+5]*b+n.translation[y+1],P=n.rotation[m+6]*g+n.rotation[m+7]*p+n.rotation[m+8]*b+n.translation[y+2],S=n.imageCamera[x];if(!Vt(n.cameraParams,S,n.cameraModel[S],B,h,P,c,0)){n.pointOf[f]=-1;continue}const _=Math.hypot(c[0]-n.xy[f*2],c[1]-n.xy[f*2+1]);if(!Number.isFinite(_)||_>e){n.pointOf[f]=-1;continue}i[d]+=1,o.push(_)}let s=0,u=!1;for(let f=0;f<n.pointCount;f++)if(n.alive[f]){if(l[f]||i[f]<2){n.alive[f]=0,u=!0;continue}i[f]>=2&&(s+=1)}if(u)for(let f=0;f<n.numKeypoints;f++){const d=n.pointOf[f];d>=0&&!n.alive[d]&&(n.pointOf[f]=-1)}if(o.length===0)return{livePoints:s,medianPx:1/0,meanPx:1/0,allFinite:r};let a=0;for(let f=0;f<o.length;f++)a+=o[f];return o.sort((f,d)=>f-d),{livePoints:s,medianPx:o[o.length>>1],meanPx:a/o.length,allFinite:r}}function ou(n,e){const t=[],o=[],r=new Int32Array(n.numImages).fill(-1);for(let B=0;B<n.numImages;B++){if(!n.registered[B])continue;const h=t.length;r[B]=h;const P=B*9,S=B*3,A=n.imageCamera[B],[_,R,M,E]=vr(n.cameraParams,A,n.cameraModel[A]),w=n.cameraWidth[A],I=n.cameraHeight[A],C=e[B].uuid;o.push(C),t.push({uuid:C,...w>0&&I>0?{width:w,height:I}:{},R:[[n.rotation[P],n.rotation[P+1],n.rotation[P+2]],[n.rotation[P+3],n.rotation[P+4],n.rotation[P+5]],[n.rotation[P+6],n.rotation[P+7],n.rotation[P+8]]],t:[n.translation[S],n.translation[S+1],n.translation[S+2]],K:{fx:_,fy:R,cx:M,cy:E}})}const c=Array.from({length:n.pointCount},()=>[]);for(let B=0;B<n.numKeypoints;B++){const h=n.pointOf[B];h<0||!n.alive[h]||r[n.imageOf[B]]<0||c[h].push(B)}let i=0,l=0;for(let B=0;B<n.pointCount;B++)n.alive[B]&&c[B].length>=2&&(i+=1,l+=c[B].length);const s=new Float64Array(i*3),u=new Uint8Array(i*3),a=new Uint8Array(i),f=new Uint32Array(i),d=new Uint32Array(l),x=new Uint32Array(l),g=new Float32Array(l),p=new Float32Array(l);let b=0,m=0;const y=new Float64Array(2);for(let B=0;B<n.pointCount;B++){if(!n.alive[B]||c[B].length<2)continue;s[b*3]=n.xyz[B*3],s[b*3+1]=n.xyz[B*3+1],s[b*3+2]=n.xyz[B*3+2],u[b*3]=n.rgb[B*3],u[b*3+1]=n.rgb[B*3+1],u[b*3+2]=n.rgb[B*3+2],a[b]=n.hasColor[B];const h=c[B];f[b]=h.length;for(let P=0;P<h.length;P++){const S=h[P],A=n.imageOf[S],_=n.imageCamera[A],R=n.cameraModel[_],[M,E,w,I]=vr(n.cameraParams,_,R),C=n.xy[S*2],F=n.xy[S*2+1];d[m]=r[A],x[m]=S-n.imageOffset[A];const j=M>1e-9?(C-w)/M:0,v=E>1e-9?(F-I)/E:0;Qo(n.cameraParams,_,R,j,v,y,0)?(g[m]=M*y[0]+w,p[m]=E*y[1]+I):(g[m]=C,p[m]=F),m+=1}b+=1}return{cameras:t,points:{pos:s,col:u,colorMask:a,viewUuids:o,vcount:f,vcam:d,vkp:x,vx:g,vy:p},registeredCount:t.length}}function yi(n){const e=[];for(let p=0;p<n.numImages;p++)n.registered[p]&&e.push(p);const t=e.length;if(t<8)return null;const o=new Float64Array(n.numImages*3),r=new Array(t),c=new Array(t),i=new Array(t);for(let p=0;p<t;p++){const b=e[p],m=b*9,y=b*3,B=-(n.rotation[m]*n.translation[y]+n.rotation[m+3]*n.translation[y+1]+n.rotation[m+6]*n.translation[y+2]),h=-(n.rotation[m+1]*n.translation[y]+n.rotation[m+4]*n.translation[y+1]+n.rotation[m+7]*n.translation[y+2]),P=-(n.rotation[m+2]*n.translation[y]+n.rotation[m+5]*n.translation[y+1]+n.rotation[m+8]*n.translation[y+2]);o[b*3]=B,o[b*3+1]=h,o[b*3+2]=P,r[p]=B,c[p]=h,i[p]=P}r.sort((p,b)=>p-b),c.sort((p,b)=>p-b),i.sort((p,b)=>p-b);const l=t>>1,s=[r[l],c[l],i[l]],u=new Float64Array(n.numImages),a=new Array(t),f=new Float64Array(n.numImages),d=new Array(t),x=t>1024?Math.ceil(t/512):1;for(let p=0;p<t;p++){const b=e[p],m=o[b*3],y=o[b*3+1],B=o[b*3+2],h=Math.hypot(m-s[0],y-s[1],B-s[2]);u[b]=h,a[p]=h;let P=1/0;for(let A=0;A<t;A+=x){const _=e[A];if(_===b)continue;const R=m-o[_*3],M=y-o[_*3+1],E=B-o[_*3+2],w=R*R+M*M+E*E;w<P&&(P=w)}const S=Math.sqrt(P);f[b]=S,d[p]=S}a.sort((p,b)=>p-b),d.sort((p,b)=>p-b);const g=Math.min(t-1,Math.floor(t*.9));return{numRegistered:t,centers:o,medCenter:s,nnDist:f,distCenter:u,medNN:d[l],p90Radius:a[g]}}function jo(n,e,t,o=12,r=t*.75,c){const i=new Uint32Array(n.pointCount);for(let P=0;P<n.numKeypoints;P++){const S=n.pointOf[P];if(!(S<0)){if(!n.alive[S]){n.pointOf[P]=-1;continue}n.registered[n.imageOf[P]]&&(i[S]+=1)}}const l=Array.from({length:n.numImages},()=>[]),s=new Uint32Array(n.numImages),u=new Float64Array(2);for(let P=0;P<n.numKeypoints;P++){const S=n.pointOf[P];if(S<0||!n.alive[S])continue;const A=n.imageOf[P];if(!n.registered[A])continue;const _=n.xyz[S*3],R=n.xyz[S*3+1],M=n.xyz[S*3+2];if(!Number.isFinite(_)||!Number.isFinite(R)||!Number.isFinite(M))continue;const E=A*9,w=A*3,I=n.rotation[E]*_+n.rotation[E+1]*R+n.rotation[E+2]*M+n.translation[w],C=n.rotation[E+3]*_+n.rotation[E+4]*R+n.rotation[E+5]*M+n.translation[w+1],F=n.rotation[E+6]*_+n.rotation[E+7]*R+n.rotation[E+8]*M+n.translation[w+2],j=n.imageCamera[A];if(!Vt(n.cameraParams,j,n.cameraModel[j],I,C,F,u,0))continue;const v=Math.hypot(u[0]-n.xy[P*2],u[1]-n.xy[P*2+1]);Number.isFinite(v)&&v<=t*2&&(l[A].push(v),i[S]>=3&&(s[A]+=1))}let a=0;const f=[];for(let P=0;P<n.numImages;P++)n.registered[P]&&(a+=1,f.push(s[P]));let d=0;a>=6&&(f.sort((P,S)=>P-S),d=f[f.length>>1]);let x=null;const g=c?.maxCamEdgeRotDeg;if(c?.edges&&g!==void 0){x=Array.from({length:n.numImages},()=>[]);const P=new Float64Array(9),S=new Float64Array(9);for(let A=0;A<c.edges.length;A++){const _=c.edges[A];if(!n.registered[_.idxA]||!n.registered[_.idxB])continue;const R=n.rotation.subarray(_.idxA*9,_.idxA*9+9),M=n.rotation.subarray(_.idxB*9,_.idxB*9+9);P[0]=R[0],P[1]=R[3],P[2]=R[6],P[3]=R[1],P[4]=R[4],P[5]=R[7],P[6]=R[2],P[7]=R[5],P[8]=R[8],Dt(M,P,S);const E=qr(S,_.R_ab)*180/Math.PI;Number.isFinite(E)&&(x[_.idxA].push(E),x[_.idxB].push(E))}}const p=c?.checkSpatialOutliers?yi(n):null,b=d>0?Math.max(6,Math.min(40,Math.floor(.15*d))):6,m=d>0?Math.max(15,Math.min(80,Math.floor(.35*d))):15,y=d>0?Math.max(8,Math.min(50,Math.floor(.2*d))):8,B=d>0?Math.max(20,Math.min(100,Math.floor(.4*d))):20;let h=0;for(let P=0;P<n.numImages;P++){if(!n.registered[P]||P===e)continue;const S=l[P],A=S.length;let _=1/0;A>0&&(S.sort((M,E)=>M-E),_=S[A>>1]);let R=A<o||_>r;if(!R&&x&&g!==void 0){const M=x[P];if(M.length>=1){M.sort((I,C)=>I-C);const E=M[M.length>>1],w=s[P];(E>g&&w<b||M.length>=2&&E>Math.max(20,g*2.5)&&w<m)&&(R=!0)}}if(!R&&p&&p.medNN>1e-9&&p.p90Radius>1e-9){const M=p.nnDist[P],E=p.distCenter[P],w=s[P],{medNN:I,p90Radius:C}=p;((M>Math.max(6*I,1.2*C)||E>3.5*C)&&w<y||(M>Math.max(12*I,2.5*C)||E>6*C)&&w<B)&&(R=!0)}if(R){n.registered[P]=0,n.component[P]=-1;const M=n.imageOffset[P],E=n.imageOffset[P+1];for(let w=M;w<E;w++)n.pointOf[w]=-1;h+=1}}if(h>0){const P=new Uint32Array(n.pointCount);for(let A=0;A<n.numKeypoints;A++){const _=n.pointOf[A];_>=0&&n.alive[_]&&n.registered[n.imageOf[A]]&&(P[_]+=1)}let S=!1;for(let A=0;A<n.pointCount;A++)n.alive[A]&&P[A]<2&&(n.alive[A]=0,S=!0);if(S)for(let A=0;A<n.numKeypoints;A++){const _=n.pointOf[A];_>=0&&!n.alive[_]&&(n.pointOf[A]=-1)}}return h}function bi(n){const e=new Uint32Array(n.pointCount);for(let o=0;o<n.numKeypoints;o++){const r=n.pointOf[o];r>=0&&n.alive[r]&&n.registered[n.imageOf[o]]&&(e[r]+=1)}let t=!1;for(let o=0;o<n.pointCount;o++)n.alive[o]&&e[o]<2&&(n.alive[o]=0,t=!0);if(t)for(let o=0;o<n.numKeypoints;o++){const r=n.pointOf[o];r>=0&&!n.alive[r]&&(n.pointOf[o]=-1)}}function Ga(n,e=2,t=1.2){const o=Math.cos(e*Math.PI/180),r=Math.cos(t*Math.PI/180),c=new Float64Array(n.numImages*3);for(let s=0;s<n.numImages;s++){if(!n.registered[s])continue;const u=s*9,a=s*3;c[s*3]=-(n.rotation[u]*n.translation[a]+n.rotation[u+3]*n.translation[a+1]+n.rotation[u+6]*n.translation[a+2]),c[s*3+1]=-(n.rotation[u+1]*n.translation[a]+n.rotation[u+4]*n.translation[a+1]+n.rotation[u+7]*n.translation[a+2]),c[s*3+2]=-(n.rotation[u+2]*n.translation[a]+n.rotation[u+5]*n.translation[a+1]+n.rotation[u+8]*n.translation[a+2])}const i=Array.from({length:n.pointCount},()=>[]);for(let s=0;s<n.numKeypoints;s++){const u=n.pointOf[s];if(u<0||!n.alive[u])continue;const a=n.imageOf[s];n.registered[a]&&i[u].push(a)}let l=0;for(let s=0;s<n.pointCount;s++){if(!n.alive[s])continue;const u=i[s],a=u.length;if(a<2){n.alive[s]=0,l+=1;continue}const f=n.xyz[s*3],d=n.xyz[s*3+1],x=n.xyz[s*3+2],g=new Float64Array(a),p=new Float64Array(a),b=new Float64Array(a);let m=0;for(let h=0;h<a;h++){const P=u[h]*3,S=f-c[P],A=d-c[P+1],_=x-c[P+2],R=Math.hypot(S,A,_);R>1e-12&&Number.isFinite(R)&&(g[m]=S/R,p[m]=A/R,b[m]=_/R,m+=1)}if(m<2){n.alive[s]=0,l+=1;continue}let y=1;if(m<=8)for(let h=0;h<m;h++)for(let P=h+1;P<m;P++){const S=g[h]*g[P]+p[h]*p[P]+b[h]*b[P];S<y&&(y=S)}else{let h=1,P=1;for(let S=1;S<m;S++){const A=g[0]*g[S]+p[0]*p[S]+b[0]*b[S];A<P&&(P=A,h=S)}y=P;for(let S=0;S<m;S++){if(S===h)continue;const A=g[h]*g[S]+p[h]*p[S]+b[h]*b[S];A<y&&(y=A)}}y>(a===2?o:r)&&(n.alive[s]=0,l+=1)}if(l>0)for(let s=0;s<n.numKeypoints;s++){const u=n.pointOf[s];u>=0&&!n.alive[u]&&(n.pointOf[s]=-1)}return l}function uo(n,e,t=6){const o=n.numImages,r=[],c=new Uint32Array(o);for(let p=0;p<o;p++)n.registered[p]&&r.push(p);if(r.length<=1)return{components:r.length===1?[r]:[],anchorIdx:e,demoted:0};const i=r.length>=8?t:Math.min(3,t),l=Array.from({length:n.pointCount},()=>[]);for(let p=0;p<n.numKeypoints;p++){const b=n.pointOf[p];if(b<0||!n.alive[b])continue;const m=n.imageOf[p];n.registered[m]&&(c[m]+=1,l[b].push(m))}const s=new Map;for(let p=0;p<n.pointCount;p++){if(!n.alive[p])continue;const b=l[p],m=b.length;if(!(m<2))for(let y=0;y<m;y++){const B=b[y];for(let h=y+1;h<m;h++){const P=b[h];if(B===P)continue;const S=B<P?B:P,A=B<P?P:B,_=S*o+A;s.set(_,(s.get(_)??0)+1)}}}const u=Array.from({length:o},()=>[]);for(const[p,b]of s){if(b<i)continue;const m=Math.floor(p/o),y=p-m*o;u[m].push(y),u[y].push(m)}const a=new Uint8Array(o),f=[];for(const p of r){if(a[p])continue;const b=[p];a[p]=1;const m=[];for(;b.length>0;){const y=b.pop();m.push(y);for(const B of u[y])!a[B]&&n.registered[B]&&(a[B]=1,b.push(B))}m.sort((y,B)=>y-B),f.push(m)}if(f.sort((p,b)=>b.length-p.length),f.length<=1)return{components:f,anchorIdx:e,demoted:0};const d=new Uint8Array(o);for(const p of f[0])d[p]=1;let x=0;for(const p of r){if(d[p])continue;n.registered[p]=0,n.component[p]=-1;const b=n.imageOffset[p],m=n.imageOffset[p+1];for(let y=b;y<m;y++)n.pointOf[y]=-1;x+=1}x>0&&bi(n);let g=e;if(!d[g]){let p=-1;for(const b of f[0])c[b]>p&&(p=c[b],g=b)}return{components:f,anchorIdx:g,demoted:x}}function Do(n,e,t=6){const o=n.numImages,r=[],c=new Uint32Array(o);for(let b=0;b<o;b++)n.registered[b]&&r.push(b);if(r.length<=2)return{multiCamComponents:r.length>=2?1:0,anchorIdx:e,demoted:0};const i=Array.from({length:n.pointCount},()=>[]);for(let b=0;b<n.numKeypoints;b++){const m=n.pointOf[b];if(m<0||!n.alive[m])continue;const y=n.imageOf[b];n.registered[y]&&(c[y]+=1,i[m].push(y))}const l=Array.from({length:o},()=>[]),s=new Map;for(let b=0;b<n.pointCount;b++){if(!n.alive[b])continue;const m=i[b],y=m.length;if(!(y<2))if(y>=3)for(let B=0;B<y;B++){const h=m[B];for(let P=B+1;P<y;P++){const S=m[P];h!==S&&(l[h].push(S),l[S].push(h))}}else{const B=m[0],h=m[1];if(B===h)continue;const P=B<h?B:h,S=B<h?h:B,A=P*o+S;s.set(A,(s.get(A)??0)+1)}}const u=new Uint8Array(o),a=[];for(const b of r){if(u[b])continue;const m=[b];u[b]=1;const y=[];for(;m.length>0;){const B=m.pop();y.push(B);for(const h of l[B])!u[h]&&n.registered[h]&&(u[h]=1,m.push(h))}y.sort((B,h)=>B-h),a.push(y)}const f=a.filter(b=>b.length>=2).sort((b,m)=>m.length-b.length);if(f.length<=1)return{multiCamComponents:f.length,anchorIdx:e,demoted:0};const d=f[0],x=new Uint8Array(o);for(const b of d)x[b]=1;for(const b of a){if(b.length!==1)continue;const m=b[0];let y=0;for(const B of d){const h=m<B?m:B,P=m<B?B:m;y+=s.get(h*o+P)??0}y>=t&&(x[m]=1)}let g=0;for(const b of r){if(x[b])continue;n.registered[b]=0,n.component[b]=-1;const m=n.imageOffset[b],y=n.imageOffset[b+1];for(let B=m;B<y;B++)n.pointOf[B]=-1;g+=1}g>0&&bi(n);let p=e;if(!x[p]){let b=-1;for(const m of d)c[m]>b&&(b=c[m],p=m)}return{multiCamComponents:1,anchorIdx:p,demoted:g}}function hi(n,e,t,o,r,c,i,l,s=.5){const u=n.length,a=[],f=new Set;if(l)for(const b of l){if(!c[b.idxA]||!c[b.idxB])continue;const m=b.idxA<b.idxB?b.idxA:b.idxB,y=b.idxA<b.idxB?b.idxB:b.idxA;f.add(m*u+y),a.push(b)}const d=new Float64Array([1,0,0,0,1,0,0,0,1]),x=new Float64Array(3),g=new Float64Array(9),p=new Float64Array(9);for(let b=0;b<e.length;b++){const m=e[b];if(!c[m.idxA]||!c[m.idxB]||m.idxA===m.idxB)continue;const y=m.idxA<m.idxB?m.idxA:m.idxB,B=m.idxA<m.idxB?m.idxB:m.idxA,h=y*u+B;if(f.has(h))continue;const P=Math.min(m.inlierCount,m.inliers.length>>>1);if(P<12)continue;const S=m.idxA,A=m.idxB,_=o.subarray(S*9,S*9+9),R=o.subarray(A*9,A*9+9),M=r[A*3]-r[S*3],E=r[A*3+1]-r[S*3+1],w=r[A*3+2]-r[S*3+2],I=-(R[0]*M+R[1]*E+R[2]*w),C=-(R[3]*M+R[4]*E+R[5]*w),F=-(R[6]*M+R[7]*E+R[8]*w),j=Math.hypot(I,C,F);if(!(j>1e-9))continue;const v=I/j,T=C/j,G=F/j;for(let X=0;X<3;X++)for(let H=0;H<3;H++)g[X*3+H]=R[X*3]*_[H*3]+R[X*3+1]*_[H*3+1]+R[X*3+2]*_[H*3+2];p[0]=-G*g[3]+T*g[6],p[1]=-G*g[4]+T*g[7],p[2]=-G*g[5]+T*g[8],p[3]=G*g[0]-v*g[6],p[4]=G*g[1]-v*g[7],p[5]=G*g[2]-v*g[8],p[6]=-T*g[0]+v*g[3],p[7]=-T*g[1]+v*g[4],p[8]=-T*g[2]+v*g[5];const k=n[S],N=n[A],U=t[S],z=t[A],L=1/U,D=1/z,q=i/Math.min(U,z),O=q*q,V=Math.min(64,P),$=Math.max(12,Math.ceil(s*V));let K=0,Y=0;for(let X=0;X<V;X++){const H=V===P?X:Math.floor(X*P/V),Q=m.inliers[H*2],W=m.inliers[H*2+1],tn=(k.xy[Q*2]-k.cx)*L,on=(k.xy[Q*2+1]-k.cy)*L,rn=(N.xy[W*2]-N.cx)*D,un=(N.xy[W*2+1]-N.cy)*D,Bn=p[0]*tn+p[1]*on+p[2],ln=p[3]*tn+p[4]*on+p[5],On=p[6]*tn+p[7]*on+p[8],en=p[0]*rn+p[3]*un+p[6],Z=p[1]*rn+p[4]*un+p[7],nn=rn*Bn+un*ln+On,xn=Bn*Bn+ln*ln+en*en+Z*Z;if(!(xn>1e-18)||nn*nn/xn>O)continue;K+=1;const Pn=Math.hypot(tn,on,1),Fn=tn/Pn,zn=on/Pn,Be=1/Pn,_e=Math.hypot(rn,un,1),ae=rn/_e,De=un/_e,Oe=1/_e,Ne=g[0]*ae+g[3]*De+g[6]*Oe,Gn=g[1]*ae+g[4]*De+g[7]*Oe,te=g[2]*ae+g[5]*De+g[8]*Oe,Vn=-(g[0]*v+g[3]*T+g[6]*G),ge=-(g[1]*v+g[4]*T+g[7]*G),Jn=-(g[2]*v+g[5]*T+g[8]*G),Cn=Fn*Ne+zn*Gn+Be*te,Te=1-Cn*Cn;if(Te>1e-10){const Pe=Vn*Fn+ge*zn+Jn*Be,et=Vn*Ne+ge*Gn+Jn*te,At=(Pe-Cn*et)/Te,Ue=(Cn*Pe-et)/Te;At*Be>1e-4&&Ue*Oe>1e-4&&(Y+=1)}}K>=$&&Y>=Math.max(8,Math.ceil(.5*K))&&(f.add(h),a.push({idxA:S,idxB:A,R_ab:d,t_ab:x,inliers:m.inliers.subarray(0,P*2),weight:P,cheiralityScore:Y/Math.max(1,K)}))}return a}function au(n,e,t=.65){const o=new Uint8Array(n.numCameras);for(let r=0;r<n.numImages;r++)n.registered[r]&&(o[n.imageCamera[r]]=1);for(let r=0;r<n.numCameras;r++){if(!o[r])continue;const c=n.cameraModel[r],i=n.cameraWidth[r],l=n.cameraHeight[r];if(Lr(n.cameraParams,r,c,i,l,.25,5,t))return!0;const s=e[r];if(s>0){const[u]=vr(n.cameraParams,r,c),a=u/s;if(a>2.5||a<.4){const f=r*le;let d=0;if(c===$n.SIMPLE_RADIAL)d=Math.abs(n.cameraParams[f+3]);else if(c===$n.RADIAL)d=Math.max(Math.abs(n.cameraParams[f+3]),Math.abs(n.cameraParams[f+4]));else if(c===$n.OPENCV)for(let x=4;x<8;x++){const g=Math.abs(n.cameraParams[f+x]);g>d&&(d=g)}else if(c===$n.FULL_OPENCV)for(let x=4;x<12;x++){const g=Math.abs(n.cameraParams[f+x]);g>d&&(d=g)}if(d>.35)return!0}}}return!1}function iu(n,e){const t=[],o=new Float64Array(9),r=new Float64Array(9);let c=0,i=0,l=0;for(let u=0;u<e.length;u++){const a=e[u];if(!n.registered[a.idxA]||!n.registered[a.idxB])continue;const f=n.rotation.subarray(a.idxA*9,a.idxA*9+9),d=n.rotation.subarray(a.idxB*9,a.idxB*9+9);o[0]=f[0],o[1]=f[3],o[2]=f[6],o[3]=f[1],o[4]=f[4],o[5]=f[7],o[6]=f[2],o[7]=f[5],o[8]=f[8],Dt(d,o,r);const x=qr(r,a.R_ab)*180/Math.PI;if(Number.isFinite(x)&&(t.push(x),x<=15&&(c+=1)),(a.parallaxDeg??0)>=2){const g=a.idxA*3,p=a.idxB*3,b=-(f[0]*n.translation[g]+f[3]*n.translation[g+1]+f[6]*n.translation[g+2]),m=-(f[1]*n.translation[g]+f[4]*n.translation[g+1]+f[7]*n.translation[g+2]),y=-(f[2]*n.translation[g]+f[5]*n.translation[g+1]+f[8]*n.translation[g+2]),B=-(d[0]*n.translation[p]+d[3]*n.translation[p+1]+d[6]*n.translation[p+2]),h=-(d[1]*n.translation[p]+d[4]*n.translation[p+1]+d[7]*n.translation[p+2]),P=-(d[2]*n.translation[p]+d[5]*n.translation[p+1]+d[8]*n.translation[p+2]),S=B-b,A=h-m,_=P-y,R=Math.hypot(S,A,_);if(R>1e-9&&Number.isFinite(R)){const M=a.t_ab,E=-(d[0]*M[0]+d[3]*M[1]+d[6]*M[2]),w=-(d[1]*M[0]+d[4]*M[1]+d[7]*M[2]),I=-(d[2]*M[0]+d[5]*M[1]+d[8]*M[2]);i+=1,(S*E+A*w+_*I)/R>0&&(l+=1)}}}const s=i>0?l/i:1;return t.length===0?{checkedEdges:0,medianEdgeRotErrDeg:0,edgeAgreementFrac:1,wideBaselineChecked:i,baselineAgreementFrac:s}:(t.sort((u,a)=>u-a),{checkedEdges:t.length,medianEdgeRotErrDeg:t[t.length>>1],edgeAgreementFrac:c/t.length,wideBaselineChecked:i,baselineAgreementFrac:s})}function ja(n,e,t,o,r){const c=n.imageOffset,i=new Uint32Array(n.pointCount);for(let m=0;m<n.numKeypoints;m++){const y=n.pointOf[m];y>=0&&n.alive[y]&&n.registered[n.imageOf[m]]&&(i[y]+=1)}const l=yi(n),s=[];if(l)for(let m=0;m<n.numImages;m++)n.registered[m]&&s.push(m);const u=s.length>1024?Math.ceil(s.length/512):1,a=r?Array.from({length:e.length},()=>[]):null;if(r&&a)for(let m=0;m<r.length;m++){const y=r[m];y.idxA>=0&&y.idxA<e.length&&a[y.idxA].push(y),y.idxB>=0&&y.idxB<e.length&&a[y.idxB].push(y)}const f=Array.from({length:e.length},()=>[]);for(const m of t){const y=n.registered[m.idxA]!==0,B=n.registered[m.idxB]!==0;if(y===B)continue;const h=y?m.idxB:m.idxA,P=y?m.idxA:m.idxB,S=m.inliers,A=Math.min(m.inlierCount,S.length>>>1);for(let _=0;_<A;_++){const R=y?S[_*2]:S[_*2+1],M=y?S[_*2+1]:S[_*2],E=n.pointOf[c[P]+R];E>=0&&n.alive[E]&&f[h].push([M,E])}}const d=new Float64Array(9),x=new Float64Array(9),g=new Float64Array(9),p=new Float64Array(3);let b=0;for(let m=0;m<e.length;m++){if(n.registered[m])continue;const y=f[m];if(y.length<12)continue;const B=new Map;for(const[D,q]of y){const O=B.get(D);(O===void 0||i[q]>i[O])&&B.set(D,q)}if(B.size<12)continue;let h=0;for(const D of B.values())i[D]>=3&&(h+=1);const P=h>=24,S=[],A=[],_=[];for(const[D,q]of B)P&&i[q]<3||(S.push(n.xyz[q*3],n.xyz[q*3+1],n.xyz[q*3+2]),A.push(n.xy[(c[m]+D)*2],n.xy[(c[m]+D)*2+1]),_.push(D));const R=_.length;if(R<12)continue;const M=Float64Array.from(S),E=Float64Array.from(A),w=n.imageCamera[m],I=tc(M,E,R,n.cameraParams,w,n.cameraModel[w],o*2.5,150,m+1);if(!I||I.inlierCount<12)continue;const C=[],F=[];for(let D=0;D<R;D++)I.inliers[D]&&(C.push(S[D*3],S[D*3+1],S[D*3+2]),F.push(A[D*2],A[D*2+1]));const j=F.length>>>1;if(j<12)continue;const v=Float64Array.from(C),T=Float64Array.from(F);g.set(n.rotation.subarray(m*9,m*9+9)),p.set(n.translation.subarray(m*3,m*3+3)),n.rotation.set(I.R,m*9),n.translation.set(I.t,m*3);const G=ec(n,m,v,T,j,!1,!1,40);if(!G.ok||!(G.meanErrPx<=o*1.5)){n.rotation.set(g,m*9),n.translation.set(p,m*3);continue}let k=!0;if(a){const D=a[m],q=[];let O=1/0;const V=n.rotation.subarray(m*9,m*9+9);for(let $=0;$<D.length;$++){const K=D[$],Y=K.idxA===m?K.idxB:K.idxA;if(!n.registered[Y])continue;const X=K.idxA===m?V:n.rotation.subarray(K.idxA*9,K.idxA*9+9),H=K.idxB===m?V:n.rotation.subarray(K.idxB*9,K.idxB*9+9);d[0]=X[0],d[1]=X[3],d[2]=X[6],d[3]=X[1],d[4]=X[4],d[5]=X[7],d[6]=X[2],d[7]=X[5],d[8]=X[8],Dt(H,d,x);const Q=qr(x,K.R_ab)*180/Math.PI;Number.isFinite(Q)&&(q.push(Q),Q<O&&(O=Q))}q.length>=1&&(q.sort((K,Y)=>K-Y),q[q.length>>1]>12&&O>8&&(k=!1))}if(k&&l&&l.medNN>1e-9&&l.p90Radius>1e-9){const D=m*9,q=m*3,O=-(n.rotation[D]*n.translation[q]+n.rotation[D+3]*n.translation[q+1]+n.rotation[D+6]*n.translation[q+2]),V=-(n.rotation[D+1]*n.translation[q]+n.rotation[D+4]*n.translation[q+1]+n.rotation[D+7]*n.translation[q+2]),$=-(n.rotation[D+2]*n.translation[q]+n.rotation[D+5]*n.translation[q+1]+n.rotation[D+8]*n.translation[q+2]);if(!Number.isFinite(O)||!Number.isFinite(V)||!Number.isFinite($))k=!1;else{const K=Math.hypot(O-l.medCenter[0],V-l.medCenter[1],$-l.medCenter[2]);let Y=1/0;for(let H=0;H<s.length;H+=u){const Q=s[H],W=O-l.centers[Q*3],tn=V-l.centers[Q*3+1],on=$-l.centers[Q*3+2],rn=W*W+tn*tn+on*on;rn<Y&&(Y=rn)}(Math.sqrt(Y)>Math.max(8*l.medNN,1.8*l.p90Radius)||K>4*l.p90Radius)&&(k=!1)}}if(!k){n.rotation.set(g,m*9),n.translation.set(p,m*3);continue}const N=new Float64Array(2),U=m*9,z=m*3,L=[];for(const[D,q]of B){const O=n.xyz[q*3],V=n.xyz[q*3+1],$=n.xyz[q*3+2],K=n.rotation[U]*O+n.rotation[U+1]*V+n.rotation[U+2]*$+n.translation[z],Y=n.rotation[U+3]*O+n.rotation[U+4]*V+n.rotation[U+5]*$+n.translation[z+1],X=n.rotation[U+6]*O+n.rotation[U+7]*V+n.rotation[U+8]*$+n.translation[z+2];if(!Vt(n.cameraParams,w,n.cameraModel[w],K,Y,X,N,0))continue;const H=n.xy[(c[m]+D)*2],Q=n.xy[(c[m]+D)*2+1],W=Math.hypot(N[0]-H,N[1]-Q);Number.isFinite(W)&&W<=o*1.5&&L.push([D,q])}if(L.length<12){n.rotation.set(g,m*9),n.translation.set(p,m*3);continue}n.registered[m]=1,n.component[m]=0,b+=1;for(const[D,q]of L)n.pointOf[c[m]+D]=q}return b}async function Da(n,e,t,o,r,c){const i=new Int32Array(e.numImages).fill(-1),l=[];for(let k=0;k<e.numImages;k++)e.registered[k]&&(i[k]=l.length,l.push(k));const s=l.length;if(s<2)return{updated:0,added:0};const u=new Float64Array(e.numImages),a=new Float64Array(e.numImages*3),f=new Float64Array(e.numImages),d=new Float64Array(e.numImages),x=new Float64Array(e.numImages),g=new Float64Array(e.numImages);for(let k=0;k<e.numImages;k++){const N=e.imageCamera[k],[U,z,L,D]=vr(e.cameraParams,N,e.cameraModel[N]);u[k]=U,f[k]=U,d[k]=z,x[k]=L,g[k]=D;const q=k*9,O=k*3;a[k*3]=-(e.rotation[q]*e.translation[O]+e.rotation[q+3]*e.translation[O+1]+e.rotation[q+6]*e.translation[O+2]),a[k*3+1]=-(e.rotation[q+1]*e.translation[O]+e.rotation[q+4]*e.translation[O+1]+e.rotation[q+7]*e.translation[O+2]),a[k*3+2]=-(e.rotation[q+2]*e.translation[O]+e.rotation[q+5]*e.translation[O+1]+e.rotation[q+8]*e.translation[O+2])}const p=hi(t,o,u,e.rotation,a,e.registered,r*2,void 0,.35);if(p.length===0)return{updated:0,added:0};const b=new Float64Array(2),m=(k,N,U)=>{const z=e.imageCamera[k],L=(N-x[k])/f[k],D=(U-g[k])/d[k];return Qo(e.cameraParams,z,e.cameraModel[z],L,D,b,0)?[b[0],b[1]]:null},y=mi(t,p,u,e.registered,8e4,m);if(y.numTracks===0)return{updated:0,added:0};const B=new Uint32Array(y.numObs);for(let k=0;k<y.numObs;k++)B[k]=i[y.obsImg[k]];const h={...y,obsImg:B},P=new Float64Array(s*9),S=new Float64Array(s*3),A=new Float32Array(s*4);for(let k=0;k<s;k++){const N=l[k],U=N*9,z=N*3;P.set(e.rotation.subarray(U,U+9),k*9),S[k*3]=-(e.rotation[U]*e.translation[z]+e.rotation[U+3]*e.translation[z+1]+e.rotation[U+6]*e.translation[z+2]),S[k*3+1]=-(e.rotation[U+1]*e.translation[z]+e.rotation[U+4]*e.translation[z+1]+e.rotation[U+7]*e.translation[z+2]),S[k*3+2]=-(e.rotation[U+2]*e.translation[z]+e.rotation[U+5]*e.translation[z+1]+e.rotation[U+8]*e.translation[z+2]),A[k*4]=f[N],A[k*4+1]=d[N],A[k*4+2]=x[N],A[k*4+3]=g[N]}const _=await li(n,s,P,S,A,h,r,c);if(!_)return{updated:0,added:0};const R=new Float64Array(2),M=[],E=[],w=[],I=new Map,C=new Map;for(let k=0;k<e.numKeypoints;k++){const N=e.pointOf[k];if(N<0||!e.alive[N])continue;const U=e.imageOf[k];let z=I.get(N);z?(z.add(U),C.get(N).push(k)):(z=new Set([U]),I.set(N,z),C.set(N,[k]))}const F=k=>{const N=C.get(k);if(!N){e.alive[k]=0;return}const U=[];for(let z=0;z<N.length;z++){const L=N[z];e.pointOf[L]===k&&U.push(L)}if(U.length<2){e.alive[k]=0;for(let z=0;z<U.length;z++)e.pointOf[U[z]]=-1;C.delete(k),I.delete(k)}else C.set(k,U)},j=new Int32Array(e.numImages);let v=0,T=0,G=0;for(let k=0;k<y.numTracks;k++){if(!(_[k*4+3]>=0))continue;const N=_[k*4],U=_[k*4+1],z=_[k*4+2];if(!Number.isFinite(N)||!Number.isFinite(U)||!Number.isFinite(z))continue;const L=y.trackPtr[k],D=y.trackPtr[k+1],q=[],O=new Set;let V=0,$=0,K=0,Y=0;for(let X=L;X<D;X++){const H=y.obsImg[X],Q=y.obsKp[X],W=e.imageOffset[H]+Q,tn=H*9,on=H*3,rn=e.rotation[tn]*N+e.rotation[tn+1]*U+e.rotation[tn+2]*z+e.translation[on],un=e.rotation[tn+3]*N+e.rotation[tn+4]*U+e.rotation[tn+5]*z+e.translation[on+1],Bn=e.rotation[tn+6]*N+e.rotation[tn+7]*U+e.rotation[tn+8]*z+e.translation[on+2],ln=e.imageCamera[H];if(!Vt(e.cameraParams,ln,e.cameraModel[ln],rn,un,Bn,R,0))continue;const On=Math.hypot(R[0]-e.xy[W*2],R[1]-e.xy[W*2+1]);if(!Number.isFinite(On)||On>r)continue;q.push(X);const en=e.pointOf[W];en>=0&&e.alive[en]&&O.add(en);const Z=t[H].rgb;Z&&Q*3+2<Z.length&&(V+=Z[Q*3],$+=Z[Q*3+1],K+=Z[Q*3+2],Y+=1)}if(!(q.length<2))if(O.size>0){let X=-1,H=-1;for(const Bn of O){const ln=C.get(Bn)?.length??0;ln>H&&(H=ln,X=Bn)}const Q=e.xyz[X*3],W=e.xyz[X*3+1],tn=e.xyz[X*3+2];let on=I.get(X);on||(on=new Set,I.set(X,on));let rn=C.get(X);rn||(rn=[],C.set(X,rn));let un=0;for(const Bn of O){if(Bn===X||!e.alive[Bn])continue;const ln=C.get(Bn);if(!ln)continue;const On=I.get(Bn),en=ln.slice(),Z=[];for(let nn=0;nn<en.length;nn++){const xn=en[nn];if(e.pointOf[xn]!==Bn)continue;const Pn=e.imageOf[xn];if(on.has(Pn)){Z.push(xn);continue}const Fn=Pn*9,zn=Pn*3,Be=e.rotation[Fn]*Q+e.rotation[Fn+1]*W+e.rotation[Fn+2]*tn+e.translation[zn],_e=e.rotation[Fn+3]*Q+e.rotation[Fn+4]*W+e.rotation[Fn+5]*tn+e.translation[zn+1],ae=e.rotation[Fn+6]*Q+e.rotation[Fn+7]*W+e.rotation[Fn+8]*tn+e.translation[zn+2],De=e.imageCamera[Pn];if(!Vt(e.cameraParams,De,e.cameraModel[De],Be,_e,ae,R,0)){Z.push(xn);continue}const Oe=Math.hypot(R[0]-e.xy[xn*2],R[1]-e.xy[xn*2+1]);if(!Number.isFinite(Oe)||Oe>r){Z.push(xn);continue}e.pointOf[xn]=X,on.add(Pn),rn.push(xn),On?.delete(Pn),un+=1}C.set(Bn,Z),F(Bn)}for(let Bn=0;Bn<q.length;Bn++){const ln=q[Bn],On=y.obsImg[ln],en=e.imageOffset[On]+y.obsKp[ln];if(e.pointOf[en]>=0||on.has(On))continue;const Z=On*9,nn=On*3,xn=e.rotation[Z]*Q+e.rotation[Z+1]*W+e.rotation[Z+2]*tn+e.translation[nn],Pn=e.rotation[Z+3]*Q+e.rotation[Z+4]*W+e.rotation[Z+5]*tn+e.translation[nn+1],Fn=e.rotation[Z+6]*Q+e.rotation[Z+7]*W+e.rotation[Z+8]*tn+e.translation[nn+2],zn=e.imageCamera[On];if(!Vt(e.cameraParams,zn,e.cameraModel[zn],xn,Pn,Fn,R,0))continue;const Be=Math.hypot(R[0]-e.xy[en*2],R[1]-e.xy[en*2+1]);!Number.isFinite(Be)||Be>r||(e.pointOf[en]=X,on.add(On),rn.push(en),un+=1)}un>0&&(T+=1)}else{v+=1;const X=e.pointCount+G,H=new Set,Q=[];let W=0;for(let tn=0;tn<q.length;tn++){const on=q[tn],rn=y.obsImg[on],un=e.imageOffset[rn]+y.obsKp[on];e.pointOf[un]>=0||j[rn]===v||(j[rn]=v,e.pointOf[un]=X,H.add(rn),Q.push(un),W+=1)}if(W<2){for(let tn=0;tn<q.length;tn++){const on=q[tn],rn=e.imageOffset[y.obsImg[on]]+y.obsKp[on];e.pointOf[rn]===X&&(e.pointOf[rn]=-1)}continue}I.set(X,H),C.set(X,Q),M.push(N,U,z),Y>0?(E.push(Math.round(V/Y),Math.round($/Y),Math.round(K/Y)),w.push(1)):(E.push(180,180,180),w.push(0)),G+=1}}if(G>0){const k=e.pointCount,N=k+G,U=new Float64Array(N*3);U.set(e.xyz,0),U.set(M,k*3);const z=new Uint8Array(N*3);z.set(e.rgb,0),z.set(E,k*3);const L=new Uint8Array(N);L.set(e.hasColor,0),L.set(w,k);const D=new Uint8Array(N);D.set(e.alive,0),D.fill(1,k),e.xyz=U,e.rgb=z,e.hasColor=L,e.alive=D,e.pointCount=N}return{updated:T,added:G}}const su=145,cu=12e5,uu=12;async function lo(n,e,t,o){let r=0;for(let i=0;i<e.numImages;i++)e.registered[i]&&(r+=1);if(r<=su){const l=ac(e,o.includeImages)>cu&&o.maxObsPerPoint===void 0?{...o,maxObsPerPoint:uu}:o;return Ea(e,t,l)}return await Qs(n,e,t,o)??Ea(e,t,o)}async function lu(n,e,t,o){return wi(n,e,t,o,!0)}async function wi(n,e,t,o,r){const c=Zc(e),i={},l={rotAvgIters:o?.rotAvgIters??Hr.rotAvgIters,epipolarIters:o?.epipolarIters??Hr.epipolarIters,minTriangAngleDeg:o?.minTriangAngleDeg??Hr.minTriangAngleDeg,maxReprojPx:o?.maxReprojPx??Hr.maxReprojPx*c,focalSearch:o?.focalSearch??Hr.focalSearch,lensModel:o?.lensModel??"radial",cameraGrouping:o?.cameraGrouping??"auto"},s=Qc(l.lensModel),u=o?.onLog??(()=>{}),a=o?.onProgress??(()=>{});if(!n)return yr("WebGPU device unavailable",{stageMs:i});if(e.length<3||t.length<2)return yr("Too few images or verified pairs for Global SfM",{stageMs:i});const f=()=>typeof performance<"u"?performance.now():Date.now();a(0,6,"FastMap G0: Relative pose graph & MST init");const d=f(),x=f(),g=l.focalSearch?Gc(e,t):1;i.g0Focal=f()-x;const p=new Float64Array(e.length);for(let fn=0;fn<e.length;fn++)p[fn]=no(e[fn].focalPriorPx*g,e[fn].width,e[fn].height);const b=f(),{edges:m,componentImages:y,timing:B}=qc(e,t,p);i.g0Graph=f()-b,B&&(i.g0Pass1=B.pass1Ms,i.g0Pass2=B.pass2Ms,i.g0RepairCount=B.repairCount,i.g0Prune=B.pruneMs);const h=y.length;if(h<3||m.length<2)return i.g0=f()-d,yr(`Insufficient connected component (${h} images)`,{largestComponent:h,focalScale:g,stageMs:i});const P=f(),S=Hc(e.length,m);i.g0Mst=f()-P,i.g0=f()-d,u(`[FastMap] G0 done in ${i.g0.toFixed(1)} ms — focalScale=${g.toFixed(3)}, comp=${h}/${e.length}, edges=${m.length}`);const A=S.componentImages.length,_=new Int32Array(e.length).fill(-1),R=new Int32Array(A);let M=1;_[S.anchorIdx]=0,R[0]=S.anchorIdx;for(const fn of S.componentImages)fn!==S.anchorIdx&&(_[fn]=M,R[M]=fn,M+=1);const E=new Float64Array(A*9),w=new Float64Array(A*3),I=new Float32Array(A*4);for(let fn=0;fn<A;fn++){const ie=R[fn];E.set(S.rotations.subarray(ie*9,ie*9+9),fn*9),w.set(S.centers.subarray(ie*3,ie*3+3),fn*3),I[fn*4]=p[ie],I[fn*4+1]=p[ie],I[fn*4+2]=e[ie].cx,I[fn*4+3]=e[ie].cy}const C=[];for(const fn of m){const ie=_[fn.idxA],Yn=_[fn.idxB];ie<0||Yn<0||C.push({...fn,idxA:ie,idxB:Yn})}a(1,6,"FastMap G1: GPU global rotation averaging");const F=f(),j=await uc(n,A,E,C,0,l.rotAvgIters);if(i.g1=f()-F,!j)return yr("GPU rotation averaging failed",{largestComponent:h,focalScale:g,stageMs:i});a(2,6,"FastMap G2: GPU epipolar alignment");const v=f(),T=96;let G=0,k=0;for(const fn of C){G+=Math.min(T,fn.inliers.length>>>1);const ie=fn.parallaxDeg!==void 0?Math.max(.25,Math.min(1,fn.parallaxDeg/1.5)):1;k+=fn.weight*ie}k=C.length>0?k/C.length:1;const N=k>1e-12?1/k:1,U=new Uint32Array(Math.max(4,G*4)),z=new Float32Array(Math.max(4,G*4)),L=new Float32Array(U.buffer);let D=0;for(const fn of C){const ie=fn.inliers.length>>>1,Yn=Math.min(T,ie);if(Yn===0)continue;const it=fn.parallaxDeg!==void 0?Math.max(.25,Math.min(1,fn.parallaxDeg/1.5)):1,Je=fn.weight*it*N/Yn,tt=R[fn.idxA],Ae=R[fn.idxB],dt=e[tt],vt=e[Ae],ye=1/p[tt],ue=1/p[Ae];for(let ct=0;ct<Yn;ct++){const bt=Math.floor(ct*ie/Yn),Nt=fn.inliers[bt*2],cr=fn.inliers[bt*2+1];U[D*4]=fn.idxA,U[D*4+1]=fn.idxB,L[D*4+2]=Je,U[D*4+3]=0,z[D*4]=(dt.xy[Nt*2]-dt.cx)*ye,z[D*4+1]=(dt.xy[Nt*2+1]-dt.cy)*ye,z[D*4+2]=(vt.xy[cr*2]-vt.cx)*ue,z[D*4+3]=(vt.xy[cr*2+1]-vt.cy)*ue,D+=1}}const q=await lc(n,A,j.rotations,w,C,U,z,0,l.epipolarIters);if(i.g2=f()-v,!q)return yr("GPU epipolar alignment failed",{largestComponent:h,focalScale:g,stageMs:i});a(3,6,"FastMap G3: GPU multi-view triangulation");const O=f(),V=new Float64Array(S.rotations),$=new Float64Array(S.centers);for(let fn=0;fn<A;fn++){const ie=R[fn];V.set(q.rotations.subarray(fn*9,fn*9+9),ie*9),$.set(q.centers.subarray(fn*3,fn*3+3),ie*3)}const K=hi(e,t,p,V,$,S.registered,l.maxReprojPx*3,m),Y=mi(e,K,p,S.registered);if(Y.numTracks===0)return i.g3=f()-O,yr("No valid feature tracks formed",{largestComponent:h,focalScale:g,stageMs:i});const X=new Uint32Array(Y.numObs);for(let fn=0;fn<Y.numObs;fn++)X[fn]=_[Y.obsImg[fn]];const H={...Y,obsImg:X},Q=await li(n,A,q.rotations,q.centers,I,H,l.maxReprojPx*2,l.minTriangAngleDeg);if(i.g3=f()-O,!Q)return yr("GPU triangulation failed",{largestComponent:h,focalScale:g,stageMs:i});const{state:W,camMeta:tn}=ru(e,p,V,$,S.registered,Y,Q,l.maxReprojPx,l.minTriangAngleDeg,s,l.cameraGrouping),on=jo(W,S.anchorIdx,l.maxReprojPx,12,l.maxReprojPx*1.5,{edges:m,maxCamEdgeRotDeg:25,checkSpatialOutliers:!1});on>0&&u(`[FastMap] Demoted ${on} weak initial cameras for PnP re-localization`);const rn=f();await nc().catch(()=>!1);let un=0;(A<e.length||on>0)&&(un+=ja(W,e,t,l.maxReprojPx,m)),i.rescue=f()-rn,un>0&&u(`[FastMap] PnP rescued ${un} additional images`),a(4,6,"FastMap G4: Bundle Adjustment polish");const Bn=f();let ln=S.anchorIdx;const On=Math.max(l.minTriangAngleDeg,1.5),en=Math.min(l.minTriangAngleDeg,1),Z=Math.min(l.maxReprojPx,3*c),nn=Go(W,ln),xn=f(),Pn=await lo(n,W,nn,{refineFocalLength:!0,refinePrincipalPoint:!1,refineExtraParams:!1,maxIterations:20,functionTolerance:5e-5,gradientTolerance:1e-4});if(i.g4Ba1=f()-xn,i.g4Ba1Iters=Pn?.iterations??0,!Pn)return i.g4=f()-Bn,yr("Bundle Adjustment polish failed",{largestComponent:h,focalScale:g,stageMs:i});$r(W,l.maxReprojPx),Ga(W,On,en);const Fn=f();let zn=0;const Be=await Da(n,W,e,t,l.maxReprojPx,l.minTriangAngleDeg);zn+=Be.added;const _e=uo(W,ln,6);ln=_e.anchorIdx,_e.demoted>0&&u(`[FastMap] Demoted ${_e.demoted} disconnected post-BA1 camera(s) for PnP re-localization`);const ae=jo(W,ln,l.maxReprojPx,12,l.maxReprojPx*.75,{edges:m,maxCamEdgeRotDeg:5,checkSpatialOutliers:!0});ae>0&&u(`[FastMap] Demoted ${ae} post-BA1 outlier cameras for PnP re-localization`);for(let fn=0;fn<3;fn++){const ie=ja(W,e,t,l.maxReprojPx,m);if(ie>0){un+=ie,u(`[FastMap] Post-BA pass ${fn+1} PnP rescued ${ie} images`);const Yn=await Da(n,W,e,t,l.maxReprojPx,l.minTriangAngleDeg);zn+=Yn.added}else break}i.g4Retri=f()-Fn;let De=s!==$n.SIMPLE_PINHOLE;const Oe=Go(W,ln);let Ne=null,Gn=null,te=null,Vn=null;const ge=new Float64Array(W.numCameras);if(De){Ne=new Float64Array(W.rotation),Gn=new Float64Array(W.translation),te=new Float64Array(W.cameraParams),Vn=new Float64Array(W.xyz);for(let fn=0;fn<W.numCameras;fn++)ge[fn]=vr(W.cameraParams,fn,W.cameraModel[fn])[0]}const Jn=f(),Cn=await lo(n,W,Oe,{refineFocalLength:!0,refinePrincipalPoint:!1,refineExtraParams:De,maxIterations:40,functionTolerance:1e-6,gradientTolerance:1e-5});i.g4Ba2=f()-Jn,i.g4Ba2Iters=Cn?.iterations??0,De&&(!Cn||au(W,ge,.65))&&(Ne&&Gn&&te&&Vn&&(W.rotation.set(Ne),W.translation.set(Gn),W.cameraParams.set(te),W.xyz.set(Vn),W.raysDirty=!0),De=!1,u("[FastMap] BA2 distortion/focal runaway detected — retrying without radial distortion refinement","warn"),await lo(n,W,Oe,{refineFocalLength:!0,refinePrincipalPoint:!1,refineExtraParams:!1,maxIterations:25,functionTolerance:1e-5,gradientTolerance:1e-4}));let Te=$r(W,Z);const Pe=Ga(W,On,en),et=uo(W,ln,6);ln=et.anchorIdx,et.demoted>0&&u(`[FastMap] Demoted ${et.demoted} disconnected post-BA2 camera(s)`);const At=jo(W,ln,Z,8,Z,{edges:m,maxCamEdgeRotDeg:5,checkSpatialOutliers:!0});At>0&&u(`[FastMap] Dropped ${At} under-constrained/outlier cameras after final BA`);const Ue=Do(W,ln,6);ln=Ue.anchorIdx,Ue.demoted>0&&u(`[FastMap] Detached ${Ue.demoted} camera(s) lacking 3+-view scale lock to primary component`);let bn=0;for(let fn=0;fn<W.numImages;fn++)W.registered[fn]&&(bn+=1);if((et.demoted>0||At>0||Ue.demoted>0||Pe>Math.max(50,Math.floor(W.pointCount*.05)))&&bn>=3){const fn=f(),ie=Go(W,ln);await lo(n,W,ie,{refineFocalLength:!0,refinePrincipalPoint:!1,refineExtraParams:De,maxIterations:15,functionTolerance:1e-5,gradientTolerance:1e-4}),i.g4Ba3=f()-fn,Te=$r(W,Z);const Yn=uo(W,ln,6);ln=Yn.anchorIdx;const it=Do(W,ln,6);ln=it.anchorIdx,(Yn.demoted>0||it.demoted>0)&&(Te=$r(W,Z))}else Pe>0||et.demoted>0||At>0||Ue.demoted>0?(i.g4Ba3=0,Te=$r(W,Z)):i.g4Ba3=0;i.g4=f()-Bn,a(5,6,"FastMap: Quality gate & packing");const Bt=uo(W,ln,6),Ut=Do(W,Bt.anchorIdx,6),ft=iu(W,m),at=ou(W,e),Ot=eu(W,tn),$e=[];let gt=0;if(r){const fn=new Int32Array(e.length).fill(-1),ie=[];for(let Yn=0;Yn<e.length;Yn++)W.registered[Yn]||(fn[Yn]=ie.length,ie.push(Yn));if(ie.length>=6){const Yn=[];for(const Je of t){const tt=fn[Je.idxA],Ae=fn[Je.idxB];tt>=0&&Ae>=0&&tt!==Ae&&Yn.push({idxA:tt,idxB:Ae,pair:Je})}const it=Yc(ie.length,Yn).filter(Je=>Je.length>=6);for(let Je=0;Je<Math.min(4,it.length);Je++){const tt=it[Je],Ae=new Int32Array(ie.length).fill(-1),dt=[];for(let ue=0;ue<tt.length;ue++){const ct=ie[tt[ue]];Ae[tt[ue]]=ue,dt.push(e[ct])}const vt=[];for(const ue of Yn){const ct=Ae[ue.idxA],bt=Ae[ue.idxB];ct>=0&&bt>=0&&ct!==bt&&vt.push({...ue.pair,idxA:ct,idxB:bt})}if(vt.length<3)continue;const ye=await wi(n,dt,vt,{...l,onLog:void 0,onProgress:void 0},!1);ye.accepted&&ye.result.cameras.length>=6&&(gt+=ye.result.cameras.length,$e.push({name:`Component ${$e.length+2}`,cameras:ye.result.cameras,points:ye.result.points,componentImageUuids:dt.map(ue=>ue.uuid),summary:ye.result.summary}))}}}const ce={registered:at.registeredCount,largestComponent:h,points3D:at.points.vcount.length,medianReprojPx:Te.medianPx,meanReprojPx:Te.meanPx,focalScale:g,stageMs:i},Ze=new Uint8Array(W.numCameras);for(let fn=0;fn<W.numImages;fn++)W.registered[fn]&&(Ze[W.imageCamera[fn]]=1);let Tt=!1;for(let fn=0;fn<W.numCameras;fn++)if(Ze[fn]&&Lr(W.cameraParams,fn,W.cameraModel[fn],W.cameraWidth[fn],W.cameraHeight[fn],.25,5,.75)){Tt=!0;break}const yt=Jc({registered:ce.registered,largestComponent:ce.largestComponent,totalImages:e.length,totalRegisteredWithSecondary:ce.registered+gt,points3D:ce.points3D,medianReprojPx:ce.medianReprojPx,meanReprojPx:ce.meanReprojPx,allFinite:Te.allFinite,covisComponents:Bt.components.length,medianEdgeRotErrDeg:ft.medianEdgeRotErrDeg,edgeAgreementFrac:ft.edgeAgreementFrac,checkedEdges:ft.checkedEdges,reprojScaleFactor:c,multiViewScaleComponents:Ut.multiCamComponents,hasBogusIntrinsics:Tt,wideBaselineChecked:ft.wideBaselineChecked,baselineAgreementFrac:ft.baselineAgreementFrac});if(!yt.accepted)return u(`[FastMap] Rejected: ${yt.reason}`,"warn"),{accepted:!1,rejectReason:yt.reason,result:gi(yt.reason??"Quality gate failed"),stats:ce};const Le=$e.length>0?`, +${$e.length} secondary (${gt} cams, ${ce.registered+gt}/${e.length} total)`:"";return u(`[FastMap] Accepted: ${ce.registered}/${e.length} cams (${W.numCameras} shared), ${ce.points3D} pts (+${zn} retri, -${Pe} low-par), median=${ce.medianReprojPx.toFixed(2)}px, mean=${ce.meanReprojPx.toFixed(2)}px, edgeMed=${ft.medianEdgeRotErrDeg.toFixed(2)}°${Le}`),{accepted:!0,result:{status:"done",cameras:at.cameras,points:at.points,summary:{solver:"fastmap-gpu",finalReprojMean:ce.meanReprojPx,finalReprojMedian:ce.medianReprojPx,registered:ce.registered,largestComponent:ce.largestComponent,uniqueCameras:W.numCameras,points3D:ce.points3D,focalScale:g,rescued:un,retriAdded:zn,...Ot.length>0?{selfCalDistortion:Ot}:{},stageMs:i},secondaryModels:$e},stats:ce}}var fu=`// Batched PROSAC Fundamental-Matrix RANSAC geometric verification.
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
`;function du(n){return n instanceof Error?n.message:String(n)}function pu(n){const e=n.length,t=new Uint32Array(e*2),o=new Float32Array(e);for(let r=0;r<e;r++){const c=n[r];t[r*2]=c.ia,t[r*2+1]=c.ib,o[r]=c.dist}return{pairs:t,distances:o,count:e}}const mu=new Float32Array(1);new Uint32Array(mu.buffer);function gu(n,e,t){const r=(m,y)=>Math.abs(m)<33554432&&Math.abs(y)<33554432?m*67108864+y:`${m},${y}`,c=new Set,i=new Set;let l=1/0,s=1/0,u=-1/0,a=-1/0,f=1/0,d=1/0,x=-1/0,g=-1/0,p=0;const b=Math.min(n.length>>>1,e.length>>>1,t.length);for(let m=0;m<b;m++){if(t[m]<=.5)continue;const y=n[m*2],B=n[m*2+1],h=e[m*2],P=e[m*2+1];p+=1,c.add(r(Math.round(y),Math.round(B))),i.add(r(Math.round(h),Math.round(P))),y<l&&(l=y),B<s&&(s=B),y>u&&(u=y),B>a&&(a=B),h<f&&(f=h),P<d&&(d=P),h>x&&(x=h),P>g&&(g=P)}return{count:p,uniqueA:c.size,uniqueB:i.size,extentA:p>0?Math.hypot(u-l,a-s):0,extentB:p>0?Math.hypot(x-f,g-d):0}}const xi=256,yu=4,Bi=1369948382,vi=2,bu=16,hu=32,wu=8,xu=16,Bu=3,Dr=Bu*4,vu=16,Su=8,Si=1e-18,Pu=1e30;function Au(n){let e=n>>>0;return()=>{e=e+1831565813>>>0;let t=Math.imul(e^e>>>15,1|e);return t=t+Math.imul(t^t>>>7,61|t)^t,((t^t>>>14)>>>0)/4294967296}}function Na(n,e,t){if(e<8||n.length<e*2)return null;let o=0,r=0;for(let s=0;s<e;s++){const u=n[s*2],a=n[s*2+1];if(!Number.isFinite(u)||!Number.isFinite(a))return null;o+=u,r+=a}o/=e,r/=e;let c=0;for(let s=0;s<e;s++){const u=n[s*2]-o,a=n[s*2+1]-r;c+=Math.hypot(u,a)}if(c/=e,!Number.isFinite(c)||c<1e-12)return null;const i=Math.SQRT2/c,l=new Float64Array(e*2);for(let s=0;s<e;s++)l[s*2]=(n[s*2]-o)*i,l[s*2+1]=(n[s*2+1]-r)*i;return{s:i,tx:-i*o,ty:-i*r,coords:l}}function La(n,e,t,o){if(t<8)return null;let r=0,c=0;for(let s=0;s<t;s++){const u=e[s],a=n[u*2],f=n[u*2+1];if(!Number.isFinite(a)||!Number.isFinite(f))return null;r+=a,c+=f}r/=t,c/=t;let i=0;for(let s=0;s<t;s++){const u=e[s];i+=Math.hypot(n[u*2]-r,n[u*2+1]-c)}if(i/=t,!Number.isFinite(i)||i<1e-12)return null;const l=Math.SQRT2/i;for(let s=0;s<t;s++){const u=e[s];o[s*2]=(n[u*2]-r)*l,o[s*2+1]=(n[u*2+1]-c)*l}return{s:l,tx:-l*r,ty:-l*c,coords:o}}function Pi(n,e){for(let t=0;t<9;t++){const o=e[t];if(o===0)continue;const r=t*9,c=n[r+t];if(c===0){n[r+t]=o;for(let u=t+1;u<9;u++)n[r+u]=e[u],e[u]=0;e[t]=0;return}const i=Math.hypot(c,o),l=c/i,s=o/i;n[r+t]=i,e[t]=0;for(let u=t+1;u<9;u++){const a=n[r+u],f=e[u];n[r+u]=l*a+s*f,e[u]=-s*a+l*f}}}function Ai(n,e,t,o,r=30){e.fill(0);for(let c=0;c<o;c++)e[c*o+c]=1;for(let c=0;c<r;c++){let i=!0;for(let l=0;l<o-1;l++)for(let s=l+1;s<o;s++){let u=0,a=0,f=0;for(let m=0;m<t;m++){const y=m*o,B=n[y+l],h=n[y+s];u+=B*B,a+=h*h,f+=B*h}const d=Math.sqrt(u*a);if(d===0||Math.abs(f)<=1e-14*d)continue;i=!1;const x=(a-u)/(2*f),g=(x>=0?1:-1)/(Math.abs(x)+Math.hypot(1,x)),p=1/Math.hypot(1,g),b=p*g;for(let m=0;m<t;m++){const y=m*o,B=n[y+l],h=n[y+s];n[y+l]=p*B-b*h,n[y+s]=b*B+p*h}for(let m=0;m<o;m++){const y=m*o,B=e[y+l],h=e[y+s];e[y+l]=p*B-b*h,e[y+s]=b*B+p*h}}if(i)break}}function ki(){return{R:new Float64Array(81),V9:new Float64Array(81),row:new Float64Array(9),fNorm:new Float64Array(9),B3:new Float64Array(9),V3:new Float64Array(9)}}function Ii(n,e,t,o){const{fNorm:r,B3:c,V3:i}=n;let l=0;for(let U=0;U<9;U++){const z=Math.abs(r[U]);z>l&&(l=z)}if(!Number.isFinite(l)||l<1e-18)return!1;const s=1/l;for(let U=0;U<9;U++)c[U]=r[U]*s;Ai(c,i,3,3,24);const u=c[0]*c[0]+c[3]*c[3]+c[6]*c[6],a=c[1]*c[1]+c[4]*c[4]+c[7]*c[7],f=c[2]*c[2]+c[5]*c[5]+c[8]*c[8];let d=0,x=1,g=2,p=u,b=a,m=f;if(b>p&&([d,x]=[x,d],[p,b]=[b,p]),m>b&&([x,g]=[g,x],[b,m]=[m,b]),b>p&&([d,x]=[x,d],[p,b]=[b,p]),p<1e-24||b<1e-24*p)return!1;for(let U=0;U<3;U++){const z=c[U*3+d],L=c[U*3+x];for(let D=0;D<3;D++)r[U*3+D]=z*i[D*3+d]+L*i[D*3+x]}const y=e.s,B=e.tx,h=e.ty,P=t.s,S=t.tx,A=t.ty,_=r[0]*y,R=r[1]*y,M=r[0]*B+r[1]*h+r[2],E=r[3]*y,w=r[4]*y,I=r[3]*B+r[4]*h+r[5],C=r[6]*y,F=r[7]*y,j=r[6]*B+r[7]*h+r[8];o[0]=P*_,o[1]=P*R,o[2]=P*M,o[3]=P*E,o[4]=P*w,o[5]=P*I,o[6]=S*_+A*E+C,o[7]=S*R+A*w+F,o[8]=S*M+A*I+j;let v=0,T=0,G=0;for(let U=0;U<9;U++){const z=o[U];if(!Number.isFinite(z))return!1;v+=z*z;const L=Math.abs(z);L>G&&(G=L,T=z)}const k=Math.sqrt(v);if(!Number.isFinite(k)||k<1e-18)return!1;const N=(T<0?-1:1)/k;for(let U=0;U<9;U++)o[U]*=N;return!0}function Ci(n,e,t,o){const{R:r,V9:c,fNorm:i}=n;let l=0;for(let f=0;f<81;f++){const d=Math.abs(r[f]);d>l&&(l=d)}if(!Number.isFinite(l)||l<1e-18)return!1;const s=1/l;for(let f=0;f<81;f++)r[f]*=s;Ai(r,c,9,9,30);let u=0,a=1/0;for(let f=0;f<9;f++){let d=0;for(let x=0;x<9;x++){const g=r[x*9+f];d+=g*g}d<a&&(a=d,u=f)}for(let f=0;f<9;f++)i[f]=c[f*9+u];return Ii(n,e,t,o)}const $t=new Float64Array(72),Rr=new Int32Array(9),fo=new Float64Array(9);function ku(n,e){for(let r=0;r<9;r++)Rr[r]=r;for(let r=0;r<8;r++){let c=r,i=r,l=0;for(let a=r;a<8;a++){const f=a*9;for(let d=r;d<9;d++){const x=Math.abs(n[f+d]);x>l&&(l=x,c=a,i=d)}}if(!(l>1e-12)||!Number.isFinite(l))return!1;if(c!==r){const a=r*9,f=c*9;for(let d=r;d<9;d++){const x=n[a+d];n[a+d]=n[f+d],n[f+d]=x}}if(i!==r){for(let f=0;f<8;f++){const d=f*9,x=n[d+r];n[d+r]=n[d+i],n[d+i]=x}const a=Rr[r];Rr[r]=Rr[i],Rr[i]=a}const s=r*9,u=n[s+r];for(let a=r+1;a<8;a++){const f=a*9,d=n[f+r]/u;if(d!==0){n[f+r]=0;for(let x=r+1;x<9;x++)n[f+x]-=d*n[s+x]}}}fo[8]=1;for(let r=7;r>=0;r--){const c=r*9;let i=0;for(let s=r+1;s<9;s++)i+=n[c+s]*fo[s];const l=-i/n[c+r];if(!Number.isFinite(l))return!1;fo[r]=l}let t=0;for(let r=0;r<9;r++){const c=fo[r];e[Rr[r]]=c,t+=c*c}if(!(t>0)||!Number.isFinite(t))return!1;const o=1/Math.sqrt(t);for(let r=0;r<9;r++)e[r]*=o;return!0}function Iu(n,e,t,o,r){const c=n.coords,i=e.coords;for(let u=0;u<8;u++){const a=t[u]*2,f=c[a],d=c[a+1],x=i[a],g=i[a+1],p=u*9;$t[p+0]=x*f,$t[p+1]=x*d,$t[p+2]=x,$t[p+3]=g*f,$t[p+4]=g*d,$t[p+5]=g,$t[p+6]=f,$t[p+7]=d,$t[p+8]=1}if(ku($t,o.fNorm))return Ii(o,n,e,r);const{R:l,row:s}=o;l.fill(0);for(let u=0;u<8;u++){const a=t[u]*2,f=c[a],d=c[a+1],x=i[a],g=i[a+1];s[0]=x*f,s[1]=x*d,s[2]=x,s[3]=g*f,s[4]=g*d,s[5]=g,s[6]=f,s[7]=d,s[8]=1,Pi(l,s)}return Ci(o,n,e,r)}function Cu(n,e,t,o,r){const c=Math.max(0,r?.hypCount??xi);if(t<8||c===0||n.length<t*2||e.length<t*2)return{hyps:new Float32Array(0),count:0};const i=Na(n,t),l=Na(e,t);if(!i||!l)return{hyps:new Float32Array(0),count:0};const s=o!=null&&o.length>=t,u=Au(r?.seed??Bi),a=ki(),f=new Int32Array(8),d=new Float64Array(9),x=new Float32Array(c*Dr),g=Math.max(1,Math.floor(c*.65)),p=t===8?1:c*4;let b=0;for(let m=0;m<p&&b<c;m++){const y=s&&m<g&&t>8,B=m/g,h=y?Math.min(t,8+Math.max(m,Math.floor((t-8)*B*B))):t;let P=0;if(y&&h<t){const R=o[h-1];R<t&&(f[0]=R,P=1)}const S=y&&h<t?h-1:h;let A=0;for(;P<8&&A<64;){A++;const R=Math.floor(u()*S),M=s?o[R]:R;if(M>=t)continue;let E=!1;const w=n[M*2],I=n[M*2+1],C=e[M*2],F=e[M*2+1];for(let j=0;j<P;j++){const v=f[j];if(v===M){E=!0;break}const T=Math.abs(n[v*2]-w)+Math.abs(n[v*2+1]-I),G=Math.abs(e[v*2]-C)+Math.abs(e[v*2+1]-F);if(T<1e-6||G<1e-6){E=!0;break}}E||(f[P++]=M)}if(P<8||!Iu(i,l,f,a,d))continue;const _=b*Dr;x[_+0]=d[0],x[_+1]=d[1],x[_+2]=d[2],x[_+3]=0,x[_+4]=d[3],x[_+5]=d[4],x[_+6]=d[5],x[_+7]=0,x[_+8]=d[6],x[_+9]=d[7],x[_+10]=d[8],x[_+11]=0,b++}return{hyps:b===c?x:x.subarray(0,b*Dr),count:b}}function Mu(n,e,t,o){return n>t||n===t&&e<o}const qt={cap:0,e2A:new Float64Array(0),denomA:new Float64Array(0),e2B:new Float64Array(0),denomB:new Float64Array(0),inlierIndices:new Int32Array(0),inlierWeights:new Float64Array(0),subNormA:new Float64Array(0),subNormB:new Float64Array(0),bestF:new Float64Array(9),candidateF:new Float64Array(9),solver:ki()};function Eu(n){if(qt.cap<n){const e=Math.max(n,Math.ceil(qt.cap*1.5),256);qt.cap=e,qt.e2A=new Float64Array(e),qt.denomA=new Float64Array(e),qt.e2B=new Float64Array(e),qt.denomB=new Float64Array(e),qt.inlierIndices=new Int32Array(e),qt.inlierWeights=new Float64Array(e),qt.subNormA=new Float64Array(e*2),qt.subNormB=new Float64Array(e*2)}return qt}function za(n,e,t,o,r,c,i){const l=n[0],s=n[1],u=n[2],a=n[3],f=n[4],d=n[5],x=n[6],g=n[7],p=n[8];let b=0,m=0;for(let y=0;y<o;y++){const B=e[y*2],h=e[y*2+1],P=t[y*2],S=t[y*2+1],A=l*B+s*h+u,_=a*B+f*h+d,R=x*B+g*h+p,M=l*P+a*S+x,E=s*P+f*S+g,w=A*A+_*_+M*M+E*E;if(i[y]=w,!(w>Si)){c[y]=Pu,m+=r;continue}const I=P*A+S*_+R,C=I*I/w;c[y]=C,C<=r?(b++,m+=C):m+=r}return{inlierCount:b,truncCost:m}}function _u(n){return[[n[0],n[1],n[2]],[n[3],n[4],n[5]],[n[6],n[7],n[8]]]}function Ou(n,e,t,o,r,c=vi){if(t<8||n.length<t*2||e.length<t*2||o.length<9)return null;const i=Eu(t);let l=i.bestF,s=i.candidateF;for(let _=0;_<9;_++){const R=o[_];if(!Number.isFinite(R))return null;l[_]=R}let u=i.e2A,a=i.denomA,f=i.e2B,d=i.denomB,x=za(l,n,e,t,r,u,a);if(x.inlierCount<8)return null;const{solver:g,inlierIndices:p,inlierWeights:b,subNormA:m,subNormB:y}=i,B=1/r;for(let _=0;_<c;_++){let R=0;for(let F=0;F<t;F++){const j=a[F];if(!(j>Si))continue;const v=u[F];if(v<=r){const T=1-v*B;if(T<=1e-4)continue;p[R]=F,b[R]=T/Math.sqrt(j),R++}}if(R<8)break;const M=La(n,p,R,m),E=La(e,p,R,y);if(!M||!E)break;const{R:w,row:I}=g;w.fill(0);for(let F=0;F<R;F++){const j=b[F],v=m[F*2],T=m[F*2+1],G=y[F*2],k=y[F*2+1];I[0]=j*G*v,I[1]=j*G*T,I[2]=j*G,I[3]=j*k*v,I[4]=j*k*T,I[5]=j*k,I[6]=j*v,I[7]=j*T,I[8]=j,Pi(w,I)}if(!Ci(g,M,E,s))break;const C=za(s,n,e,t,r,f,d);if(Mu(C.inlierCount,C.truncCost,x.inlierCount,x.truncCost)){const F=l;l=s,s=F;const j=u;u=f,f=j;const v=a;a=d,d=v,x=C}else break}const h=new Float32Array(t);let P=0;for(let _=0;_<t;_++)u[_]<=r&&(h[_]=1,P++);if(P<8)return null;const S=gu(n.subarray(0,t*2),e.subarray(0,t*2),h),A=l.slice();return{F:_u(A),fFlat:A,inlierMask:h,inlierCount:P,truncCost:x.truncCost,spread:S}}function Zr(n,e,t){if(n>=e)return n;let o=Math.max(n,t);for(;o<e;)o=Math.ceil(o*1.5);return o+15&-16}function Tu(n){const e=n.createShaderModule({label:"PROSAC F-RANSAC verify",code:fu}),t=n.createBindGroupLayout({label:"gpuVerify.scoreBgl",entries:[{binding:0,visibility:GPUShaderStage.COMPUTE,buffer:{type:"uniform"}},{binding:1,visibility:GPUShaderStage.COMPUTE,buffer:{type:"read-only-storage"}},{binding:2,visibility:GPUShaderStage.COMPUTE,buffer:{type:"read-only-storage"}},{binding:3,visibility:GPUShaderStage.COMPUTE,buffer:{type:"read-only-storage"}},{binding:4,visibility:GPUShaderStage.COMPUTE,buffer:{type:"storage"}}]}),o=n.createBindGroupLayout({label:"gpuVerify.emptyBgl",entries:[]}),r=n.createBindGroupLayout({label:"gpuVerify.pickBgl",entries:[{binding:0,visibility:GPUShaderStage.COMPUTE,buffer:{type:"uniform"}},{binding:1,visibility:GPUShaderStage.COMPUTE,buffer:{type:"read-only-storage"}},{binding:2,visibility:GPUShaderStage.COMPUTE,buffer:{type:"read-only-storage"}},{binding:3,visibility:GPUShaderStage.COMPUTE,buffer:{type:"storage"}}]}),c=n.createComputePipeline({label:"gpuVerify.scoreFundamentalBatch",layout:n.createPipelineLayout({bindGroupLayouts:[t]}),compute:{module:e,entryPoint:"scoreFundamentalBatch"}}),i=n.createComputePipeline({label:"gpuVerify.pickBestHypothesis",layout:n.createPipelineLayout({bindGroupLayouts:[o,r]}),compute:{module:e,entryPoint:"pickBestHypothesis"}}),l=n.createBindGroup({label:"gpuVerify.emptyBg",layout:o,entries:[]}),s=n.createBuffer({label:"gpuVerify.params",size:xu,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});let u=null,a=null,f=null,d=null,x=null,g=null,p=0,b=0,m=0,y=0,B=0,h=null,P=null,S=!1,A=Promise.resolve();const _=()=>{s.destroy(),u?.destroy(),a?.destroy(),f?.destroy(),d?.destroy(),x?.destroy(),g?.destroy(),u=null,a=null,f=null,d=null,x=null,g=null,h=null,P=null},R=(E,w,I,C,F)=>{let j=!h||!P;E>p&&(u?.destroy(),p=Zr(p,E,256),u=n.createBuffer({label:"gpuVerify.pairMeta",size:p,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST}),j=!0),w>b&&(a?.destroy(),b=Zr(b,w,65536),a=n.createBuffer({label:"gpuVerify.ptsAB",size:b,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST}),j=!0),I>m&&(f?.destroy(),m=Zr(m,I,98304),f=n.createBuffer({label:"gpuVerify.hyps",size:m,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST}),j=!0),C>y&&(d?.destroy(),y=Zr(y,C,16384),d=n.createBuffer({label:"gpuVerify.scores",size:y,usage:GPUBufferUsage.STORAGE}),j=!0),F>B&&(x?.destroy(),g?.destroy(),B=Zr(B,F,256),x=n.createBuffer({label:"gpuVerify.bestOut",size:B,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC}),g=n.createBuffer({label:"gpuVerify.readback",size:B,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST}),j=!0),j&&u&&a&&f&&d&&x&&(h=n.createBindGroup({label:"gpuVerify.scoreBg",layout:t,entries:[{binding:0,resource:{buffer:s}},{binding:1,resource:{buffer:u}},{binding:2,resource:{buffer:a}},{binding:3,resource:{buffer:f}},{binding:4,resource:{buffer:d}}]}),P=n.createBindGroup({label:"gpuVerify.pickBg",layout:r,entries:[{binding:0,resource:{buffer:s}},{binding:1,resource:{buffer:u}},{binding:2,resource:{buffer:d}},{binding:3,resource:{buffer:x}}]}))},M=async E=>{if(S)throw new Error("GpuVerifier has been disposed.");const w=new Array(E.length).fill(null);if(E.length===0)return w;const I=[];let C=0,F=0,j=0;for(let Y=0;Y<E.length;Y++){const X=E[Y],H=X.count??Math.min(X.ptsA.length>>>1,X.ptsB.length>>>1);if(H<bu||X.ptsA.length<H*2||X.ptsB.length<H*2)continue;const Q=X.ransacThreshPx??yu,W=Q*Q,tn=Cu(X.ptsA,X.ptsB,H,X.order,{hypCount:X.hypCount??xi,seed:X.seed??Bi});tn.count<=0||(I.push({inputIndex:Y,ptsA:X.ptsA,ptsB:X.ptsB,count:H,threshSq:W,loRansacIters:X.loRansacIters??vi,hyps:tn.hyps,hypCount:tn.count,ptOffset:C,hypOffset:F}),C+=H,F+=tn.count,tn.count>j&&(j=tn.count))}if(I.length===0)return w;const v=I.length,T=new Uint32Array([v,j,0,0]),G=new ArrayBuffer(v*hu),k=new Uint32Array(G),N=new Float32Array(G),U=new Float32Array(C*4),z=new Float32Array(F*Dr);for(let Y=0;Y<v;Y++){const X=I[Y],H=Y*wu;k[H+0]=X.ptOffset,k[H+1]=X.count,k[H+2]=X.hypOffset,k[H+3]=X.hypCount,N[H+4]=X.threshSq,N[H+5]=0,N[H+6]=0,N[H+7]=0;let Q=X.ptOffset*4;const{ptsA:W,ptsB:tn,count:on}=X;for(let rn=0;rn<on;rn++)U[Q++]=W[rn*2],U[Q++]=W[rn*2+1],U[Q++]=tn[rn*2],U[Q++]=tn[rn*2+1];z.set(X.hyps,X.hypOffset*Dr)}const L=v*vu;R(G.byteLength,U.byteLength,z.byteLength,F*Su,L),n.queue.writeBuffer(s,0,T),n.queue.writeBuffer(u,0,G),n.queue.writeBuffer(a,0,U),n.queue.writeBuffer(f,0,z);const D=n.createCommandEncoder({label:"gpuVerify.batch"}),q=D.beginComputePass({label:"gpuVerify.scorePass"});q.setPipeline(c),q.setBindGroup(0,h),q.dispatchWorkgroups(j,v,1),q.end();const O=D.beginComputePass({label:"gpuVerify.pickPass"});O.setPipeline(i),O.setBindGroup(0,l),O.setBindGroup(1,P),O.dispatchWorkgroups(v,1,1),O.end(),D.copyBufferToBuffer(x,0,g,0,L),n.queue.submit([D.finish()]);const V=g;await V.mapAsync(GPUMapMode.READ,0,L);let $;try{$=new Uint32Array(V.getMappedRange(0,L).slice(0))}finally{V.unmap()}const K=new Float64Array(9);for(let Y=0;Y<v;Y++){const X=I[Y],H=$[Y*4];if($[Y*4+1]<8||H>=X.hypCount)continue;const W=H*Dr;K[0]=X.hyps[W+0],K[1]=X.hyps[W+1],K[2]=X.hyps[W+2],K[3]=X.hyps[W+4],K[4]=X.hyps[W+5],K[5]=X.hyps[W+6],K[6]=X.hyps[W+8],K[7]=X.hyps[W+9],K[8]=X.hyps[W+10];const tn=Ou(X.ptsA,X.ptsB,X.count,K,X.threshSq,X.loRansacIters);tn&&(w[X.inputIndex]={F:tn.F,inlierMask:tn.inlierMask,inlierCount:tn.inlierCount,hInlierCount:null,spread:tn.spread,truncCost:tn.truncCost})}return w};return{verifyBatch(E){const w=A.then(async()=>{if(S)throw new Error("GpuVerifier has been disposed.");return M(E)});return A=w.then(()=>{},()=>{}),w},dispose(){S||(S=!0,A.finally(_))}}}const{beginGpuMatchRun:Ru,endGpuMatchRun:Fu,matchDescriptorsGpu:Uu}=ni,xr=ni;let hr=null,wr=null,Zt=null;function Gu(){const n=xr.getActiveMatchDevice?.()??null;if(!n)return Promise.resolve(null);if(Zt&&Zt.device===n)return Zt.promise;Zt?.runner?.dispose();const e={device:n,promise:Promise.resolve(null),runner:null};return e.promise=ws(n).then(t=>Zt!==e?(t?.dispose(),null):(e.runner=t,t)).catch(()=>(Zt===e&&(Zt=null),null)),Zt=e,e.promise}function po(){const n=xr.getActiveMatchDevice?.()??null;if(!n)return null;if(hr&&hr.device===n)return hr.runner;hr?.runner.dispose();const e=Os(n);return e?(hr={device:n,runner:e},e):(hr=null,null)}function ju(){const n=xr.getActiveMatchDevice?.()??null;if(!n)return null;if(wr&&wr.device===n)return wr.verifier;wr?.verifier.dispose();const e=Tu(n);return e?(wr={device:n,verifier:e},e):(wr=null,null)}function Du(){hr?.runner.dispose(),hr=null,wr?.verifier.dispose(),wr=null,Zt?.runner?.dispose(),Zt=null}const nt=self;nt.onmessage=n=>{Nu(n.data)};async function Nu(n){if(n)try{if(n.type==="begin"){const e=await Ru({runId:n.runId,cacheBudgetBytes:n.cacheBudgetBytes}),t={id:n.id,ok:!0,type:"begin",result:e};nt.postMessage(t);return}if(n.type==="upload"){const e=xr.uploadGpuDescriptors;if(!e)throw new Error("uploadGpuDescriptors is not available in websfm-core/gpu-match.");const t=await e({runId:n.runId,id:n.key,desc:n.desc,dim:n.dim}),o={id:n.id,ok:!0,type:"upload",result:t};nt.postMessage(o);return}if(n.type==="matchBatch"){const e=xr.matchDescriptorBatchGpu;if(!e)throw new Error("matchDescriptorBatchGpu is not available in websfm-core/gpu-match.");const t=await e({runId:n.runId,pairs:n.pairs}),o=new Set;for(const c of t.results)c&&(c.pairs.buffer instanceof ArrayBuffer&&o.add(c.pairs.buffer),c.distances.buffer instanceof ArrayBuffer&&o.add(c.distances.buffer));const r={id:n.id,ok:!0,type:"matchBatch",needs:t.needs,results:t.results};nt.postMessage(r,o.size>0?[...o]:void 0);return}if(n.type==="match"){const e=await Uu({runId:n.runId,idA:n.idA,idB:n.idB,descA:n.descA,descB:n.descB,dim:n.dim,ratioThreshold:n.ratioThreshold,crossCheck:n.crossCheck});if("needs"in e){const i={id:n.id,ok:!0,type:"match",needs:e.needs};nt.postMessage(i);return}const{pairs:t,distances:o,count:r}=pu(e.matches),c={id:n.id,ok:!0,type:"match",pairs:t,distances:o,count:r};nt.postMessage(c,[t.buffer,o.buffer]);return}if(n.type==="vladEncodeBatch"){const e=po();if(!e){nt.postMessage({id:n.id,ok:!0,type:"vladEncodeBatch",vectors:null});return}const t=await e.encodeBatch(n.images,n.codebook,n.dim,n.words),o=t.buffer instanceof ArrayBuffer?[t.buffer]:void 0;nt.postMessage({id:n.id,ok:!0,type:"vladEncodeBatch",vectors:t},o);return}if(n.type==="vladEncodeResidentBatch"){const e=po(),t=xr.getCachedGpuDescriptorEntry;if(!e||!t){nt.postMessage({id:n.id,ok:!0,type:"vladEncodeResidentBatch",vectors:null});return}const o=n.ids.map(i=>{const l=t({runId:n.runId,id:i});return!l||!l.isU8||l.dim!==n.dim||l.n<=0?null:{descBuf:l.descBuf,count:l.n,isU8:l.isU8}}),r=await e.encodeResidentBatch(o,n.codebook,n.dim,n.words),c=new Set;for(const i of r)i&&i.buffer instanceof ArrayBuffer&&c.add(i.buffer);nt.postMessage({id:n.id,ok:!0,type:"vladEncodeResidentBatch",vectors:r},c.size>0?[...c]:void 0);return}if(n.type==="runGlobalSfm"){const e=xr.getActiveMatchDevice?.()??null;if(!e){nt.postMessage({id:n.id,ok:!0,type:"runGlobalSfm",result:null});return}const t=await lu(e,n.images,n.pairs,n.options),o=new Set,r=t.result.points;for(const c of[r.pos,r.col,r.colorMask,r.vcount,r.vcam,r.vkp,r.vx,r.vy])c&&c.buffer instanceof ArrayBuffer&&o.add(c.buffer);nt.postMessage({id:n.id,ok:!0,type:"runGlobalSfm",result:t},o.size>0?[...o]:void 0);return}if(n.type==="vladTopK"){const e=po();if(!e){nt.postMessage({id:n.id,ok:!0,type:"vladTopK",result:null});return}const t=await e.topK(n.vectors,n.count,n.dim,n.k),o=new Set;t.index.buffer instanceof ArrayBuffer&&o.add(t.index.buffer),t.score.buffer instanceof ArrayBuffer&&o.add(t.score.buffer),nt.postMessage({id:n.id,ok:!0,type:"vladTopK",result:t},o.size>0?[...o]:void 0);return}if(n.type==="vladTrainCodebook"){const e=po();if(!e){nt.postMessage({id:n.id,ok:!0,type:"vladTrainCodebook",result:null});return}const t=await e.trainCodebook(n.samples,n.dim,n.words,n.iterations,n.seed),o=t?.codebook.buffer instanceof ArrayBuffer?[t.codebook.buffer]:void 0;nt.postMessage({id:n.id,ok:!0,type:"vladTrainCodebook",result:t},o);return}if(n.type==="verifyBatch"){const e=ju();if(!e){nt.postMessage({id:n.id,ok:!0,type:"verifyBatch",results:null});return}const t=await e.verifyBatch(n.pairs),o=new Set;for(const r of t)r?.inlierMask.buffer instanceof ArrayBuffer&&o.add(r.inlierMask.buffer);nt.postMessage({id:n.id,ok:!0,type:"verifyBatch",results:t},o.size>0?[...o]:void 0);return}if(n.type==="detectGpu"){const e=await Gu();if(!e){n.bitmap?.close(),nt.postMessage({id:n.id,ok:!0,type:"detectGpu",result:null});return}const t=n.bitmap??await createImageBitmap(n.blob);let o=null;try{o=await e.detect(t,{maxImageSize:n.maxImageSize,contrastThreshold:n.contrastThreshold,maxKeypoints:n.maxKeypoints,maxOrientations:n.maxOrientations,faintRetry:n.faintRetry,prewarmTarget:n.prewarmTarget})}finally{t.close()}if(!o){nt.postMessage({id:n.id,ok:!0,type:"detectGpu",result:null});return}let r=!1;const c=xr.registerGpuDescriptorsDirect;if(c&&o.count>0)try{r=!!(await c({runId:n.runId,id:n.uuid,descU32Buf:o.descU32Buf,n:o.count,dim:128})).ok,r||o.descU32Buf.destroy()}catch{o.descU32Buf.destroy()}else o.descU32Buf.destroy();const i={width:o.width,height:o.height,detectScale:o.detectScale,count:o.count,xyScaleRespAngle:o.xyScaleRespAngle,rgb:o.rgb,descriptorsU8:o.descriptorsU8,ms:o.ms,cachedOnGpu:r,...o.prewarmRgba&&o.prewarmWidth&&o.prewarmHeight?{prewarmRgba:o.prewarmRgba,prewarmWidth:o.prewarmWidth,prewarmHeight:o.prewarmHeight}:{}},l=new Set;i.xyScaleRespAngle.buffer instanceof ArrayBuffer&&l.add(i.xyScaleRespAngle.buffer),i.rgb.buffer instanceof ArrayBuffer&&l.add(i.rgb.buffer),i.descriptorsU8.buffer instanceof ArrayBuffer&&l.add(i.descriptorsU8.buffer),i.prewarmRgba?.buffer instanceof ArrayBuffer&&l.add(i.prewarmRgba.buffer),nt.postMessage({id:n.id,ok:!0,type:"detectGpu",result:i},l.size>0?[...l]:void 0);return}if(n.type==="end"){Du(),Fu({runId:n.runId});const e={id:n.id,ok:!0,type:"end"};nt.postMessage(e)}}catch(e){const t={id:n.id,ok:!1,error:du(e)};nt.postMessage(t)}}
