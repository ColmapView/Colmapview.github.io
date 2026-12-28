let ir=null,tr=null,ea=[];function La(){return tr?`; device lost (${tr.reason||"unknown"}${tr.message?`: ${tr.message}`:""})`:""}async function zt(n=250){return tr||await new Promise(e=>(ea.push(e),setTimeout(e,n))),La()}function za(){return typeof navigator<"u"&&!!navigator.gpu}const ja=3e4;let Ar=0;function qa({now:n=Date.now}={}){return za()?(ir&&Ar&&n()-Ar>=ja&&(ir=null),ir||(Ar=0,ir=Va().then(e=>(e||(Ar=n()),e))),ir):Promise.resolve(null)}async function Va(){try{const n=await navigator.gpu.requestAdapter({powerPreference:"high-performance"});if(!n)return null;const e={};for(const s of["maxBufferSize","maxStorageBufferBindingSize","maxTextureDimension2D"]){const l=n.limits?.[s];typeof l=="number"&&(e[s]=l)}const t=[];n.features?.has?.("subgroups")&&t.push("subgroups"),n.features?.has?.("shader-f16")&&t.push("shader-f16");let o;try{o=await n.requestDevice(t.length?{requiredLimits:e,requiredFeatures:t}:{requiredLimits:e})}catch(s){if(!t.length)throw s;console.warn?.("WebGPU optional features rejected; retrying without optional features",s),o=await n.requestDevice({requiredLimits:e})}tr=null;const r={device:o,adapter:n,info:{},limits:o.limits,isFallback:!!n.isFallbackAdapter,lossInfo:null,hasDp4a:!!navigator.gpu?.wgslLanguageFeatures?.has?.("packed_4x8_integer_dot_product"),hasSubgroups:!!o.features?.has?.("subgroups"),hasF16:!!o.features?.has?.("shader-f16")};o.lost.then(s=>{if(r.lossInfo=s??{reason:"unknown",message:"WebGPU device lost without details"},s?.reason!=="destroyed"){tr=r.lossInfo;for(const l of ea.splice(0))l()}s?.reason!=="destroyed"&&(ir=null)});let u={};try{u=n.info??(n.requestAdapterInfo?await n.requestAdapterInfo():{})}catch{}return r.info=u,r}catch(n){return console.warn?.("WebGPU device acquisition failed",n),null}}const ta=4*2**20;function Ya(n){return n instanceof Uint8Array?n:ArrayBuffer.isView(n)?new Uint8Array(n.buffer,n.byteOffset,n.byteLength):new Uint8Array(n)}function Cr(n,e,t,o=0,r=ta){const u=Ya(t);if(!u.byteLength)return 0;const s=Math.max(4,Math.floor(r/4)*4);let l=0;for(let i=0;i<u.byteLength;i+=s){const a=Math.min(s,u.byteLength-i);if(a%4===0)n.queue.writeBuffer(e,o+i,u,i,a);else{const c=new Uint8Array(Math.ceil(a/4)*4);c.set(u.subarray(i,i+a)),n.queue.writeBuffer(e,o+i,c,0,c.byteLength)}n.queue.submit([]),l++}return l}var Wa=`// Brute-force descriptor nearest neighbours (WebGPU backend of crates/matching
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
`,ho=`// Exact integer DP4A (\`dot4U8Packed\`) brute-force descriptor matcher for stored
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

fn colTop2Int(d0: u32, d1: u32, d2: u32, d3: u32, row0: u32) -> T2I {
  var c2 = T2I(NONE, SENT_I32, SENT_I32);
  if (row0 < P.nA) {
    c2 = mergeInt(c2, T2I(row0, i32(normA[row0]) - 2 * i32(d0), SENT_I32));
  }
  let r1 = row0 + 16u;
  if (r1 < P.nA) {
    c2 = mergeInt(c2, T2I(r1, i32(normA[r1]) - 2 * i32(d1), SENT_I32));
  }
  let r2 = row0 + 32u;
  if (r2 < P.nA) {
    c2 = mergeInt(c2, T2I(r2, i32(normA[r2]) - 2 * i32(d2), SENT_I32));
  }
  let r3 = row0 + 48u;
  if (r3 < P.nA) {
    c2 = mergeInt(c2, T2I(r3, i32(normA[r3]) - 2 * i32(d3), SENT_I32));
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
      let row0 = rowBase + ty;
      sh[tx * 16u + ty] = packInt(colTop2Int(acc0.x, acc1.x, acc2.x, acc3.x, row0));
      sh[(tx + 16u) * 16u + ty] = packInt(colTop2Int(acc0.y, acc1.y, acc2.y, acc3.y, row0));
      sh[(tx + 32u) * 16u + ty] = packInt(colTop2Int(acc0.z, acc1.z, acc2.z, acc3.z, row0));
      sh[(tx + 48u) * 16u + ty] = packInt(colTop2Int(acc0.w, acc1.w, acc2.w, acc3.w, row0));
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
`,Ha=`enable f16;

// F16-staged brute-force descriptor matcher for GPUs without DP4A (e.g., Apple/Metal)
// that advertise \`shader-f16\`. Stores unpacked uint8 RootSIFT values (x 1/512, exact
// in f16 since 2^-9 and 0..255 are exact) packed two vec4<f16> per vec4<u32> in the
// shared 16 KiB tile buffer — doubling K-tile width to 32 dims per barrier while
// accumulating dot products in f32 registers for zero overflow and exact parity.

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
const KV: u32 = 4u;            // 4 vec4<u32> per row = 8 vec4<f16> = 32 u8 dims per K-tile
const KV_U32: u32 = 8u;        // 8 u32 words per row per K-tile
const NONE: u32 = 0xffffffffu;
const SENT: f32 = 0x1.fffffep+127f;

// Exact 16 KiB shared memory: dot phase uses [0,256) A + [256,512) B (8 KiB total);
// reduce phase reuses [0,1024).
var<workgroup> sh: array<vec4<u32>, 1024>;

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

fn pack2x4F16(lo: vec4<f16>, hi: vec4<f16>) -> vec4<u32> {
  return vec4<u32>(
    pack2x16float(vec2<f32>(lo.xy)),
    pack2x16float(vec2<f32>(lo.zw)),
    pack2x16float(vec2<f32>(hi.xy)),
    pack2x16float(vec2<f32>(hi.zw)),
  );
}

fn unpackF16Lo(p: vec4<u32>) -> vec4<f32> {
  return vec4<f32>(unpack2x16float(p.x), unpack2x16float(p.y));
}

fn unpackF16Hi(p: vec4<u32>) -> vec4<f32> {
  return vec4<f32>(unpack2x16float(p.z), unpack2x16float(p.w));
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

fn colTop2(d0: f32, d1: f32, d2: f32, d3: f32, row0: u32) -> T2 {
  var c2 = T2(NONE, SENT, SENT);
  if (row0 < P.nA) { c2 = merge(c2, T2(row0, normA[row0] - 2.0 * d0, SENT)); }
  let r1 = row0 + 16u;
  if (r1 < P.nA) { c2 = merge(c2, T2(r1, normA[r1] - 2.0 * d1, SENT)); }
  let r2 = row0 + 32u;
  if (r2 < P.nA) { c2 = merge(c2, T2(r2, normA[r2] - 2.0 * d2, SENT)); }
  let r3 = row0 + 48u;
  if (r3 < P.nA) { c2 = merge(c2, T2(r3, normA[r3] - 2.0 * d3, SENT)); }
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
      sh[t] = pack2x4F16(aLo, aHi);

      let bc = colBase + lr;
      var bLo = vec4<f16>(0.0h);
      var bHi = vec4<f16>(0.0h);
      if (bc < P.nB) {
        let colOff = bc * dim4;
        if (kIdx < dim4) { bLo = unpack4xU8ToF16(Bu8[colOff + kIdx]); }
        if (kIdx + 1u < dim4) { bHi = unpack4xU8ToF16(Bu8[colOff + kIdx + 1u]); }
      }
      sh[256u + t] = pack2x4F16(bLo, bHi);
      workgroupBarrier();

      for (var kk = 0u; kk < KV; kk++) {
        let pa0 = sh[ty * KV + kk];
        let pa1 = sh[(ty + 16u) * KV + kk];
        let pa2 = sh[(ty + 32u) * KV + kk];
        let pa3 = sh[(ty + 48u) * KV + kk];
        let pb0 = sh[256u + tx * KV + kk];
        let pb1 = sh[256u + (tx + 16u) * KV + kk];
        let pb2 = sh[256u + (tx + 32u) * KV + kk];
        let pb3 = sh[256u + (tx + 48u) * KV + kk];

        let a0l = unpackF16Lo(pa0);
        let a1l = unpackF16Lo(pa1);
        let a2l = unpackF16Lo(pa2);
        let a3l = unpackF16Lo(pa3);
        let b0l = unpackF16Lo(pb0);
        let b1l = unpackF16Lo(pb1);
        let b2l = unpackF16Lo(pb2);
        let b3l = unpackF16Lo(pb3);
        acc0 += vec4<f32>(dot(a0l, b0l), dot(a0l, b1l), dot(a0l, b2l), dot(a0l, b3l));
        acc1 += vec4<f32>(dot(a1l, b0l), dot(a1l, b1l), dot(a1l, b2l), dot(a1l, b3l));
        acc2 += vec4<f32>(dot(a2l, b0l), dot(a2l, b1l), dot(a2l, b2l), dot(a2l, b3l));
        acc3 += vec4<f32>(dot(a3l, b0l), dot(a3l, b1l), dot(a3l, b2l), dot(a3l, b3l));

        let a0h = unpackF16Hi(pa0);
        let a1h = unpackF16Hi(pa1);
        let a2h = unpackF16Hi(pa2);
        let a3h = unpackF16Hi(pa3);
        let b0h = unpackF16Hi(pb0);
        let b1h = unpackF16Hi(pb1);
        let b2h = unpackF16Hi(pb2);
        let b3h = unpackF16Hi(pb3);
        acc0 += vec4<f32>(dot(a0h, b0h), dot(a0h, b1h), dot(a0h, b2h), dot(a0h, b3h));
        acc1 += vec4<f32>(dot(a1h, b0h), dot(a1h, b1h), dot(a1h, b2h), dot(a1h, b3h));
        acc2 += vec4<f32>(dot(a2h, b0h), dot(a2h, b1h), dot(a2h, b2h), dot(a2h, b3h));
        acc3 += vec4<f32>(dot(a3h, b0h), dot(a3h, b1h), dot(a3h, b2h), dot(a3h, b3h));
      }
      workgroupBarrier();
    }

    sh[ty * 16u + tx] = pack(rowTop2(acc0, colBase + tx));
    sh[(ty + 16u) * 16u + tx] = pack(rowTop2(acc1, colBase + tx));
    sh[(ty + 32u) * 16u + tx] = pack(rowTop2(acc2, colBase + tx));
    sh[(ty + 48u) * 16u + tx] = pack(rowTop2(acc3, colBase + tx));
    workgroupBarrier();
    if (t < TA) {
      for (var k = 0u; k < 16u; k++) {
        let v = sh[t * 16u + k];
        run = merge(run, T2(v.x, bitcast<f32>(v.y), bitcast<f32>(v.z)));
      }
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
        for (var k = 0u; k < 16u; k++) {
          let v = sh[t * 16u + k];
          cr = merge(cr, T2(v.x, bitcast<f32>(v.y), bitcast<f32>(v.z)));
        }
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
`;const wo=34028234663852886e22,Nt=Math.fround;function Ka(n,e){const t=Math.floor(n.length/e),o=new Float32Array(t);for(let r=0;r<t;r++){let u=0;const s=r*e;for(let l=0;l<e;l++)u=Nt(u+Nt(n[s+l]*n[s+l]));o[r]=u}return o}function xo(n,e,t){const o=n.best.length,r=new Uint8Array(o),u=new Float32Array(o);for(let s=0;s<o;s++){const l=Math.max(0,Nt(e[s]+n.s1[s])),i=Math.max(0,Nt(e[s]+n.s2[s]));l<Nt(t*i)&&(r[s]=1,u[s]=Nt(Math.sqrt(l)))}return{ok:r,dist:u}}function Xa({rows:n,cols:e,normsA:t,normsB:o,ratioThreshold:r,crossCheck:u}){const s=Nt(Nt(r)*Nt(r)),l=xo(n,t,s);let i=null;if(u){if(!e)throw new Error("selectMatches: crossCheck needs column top-2");i=xo(e,o,s)}const a=[];for(let c=0;c<n.best.length;c++){if(!l.ok[c])continue;const f=n.best[c];i&&!(i.ok[f]&&e.best[f]===c)||a.push({ia:c,ib:f,dist:l.dist[c]})}return{matches:a,count:a.length}}const ra=512;function Za(n){if(!(n instanceof Uint8Array))return n;const e=new Float32Array(n.length),t=1/ra;for(let o=0;o<n.length;o++)e[o]=n[o]*t;return e}const oa=Object.freeze({tileA:64,tileB:64,workgroup:"16×16",microTile:"4×4",kChunk:16}),Rr=2**33,Bo=16,xe=16,kt=256,Sr=256,$a=8,rr=1/(512*512),vo=2147483647,qr=256,Po=16,so=4096,cr=16,ur=so*xe,Fr=cr+ur,Ja=`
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
      let row0 = rowBase + ty;
      sh[tx * 16u + ty] = packInt(colTop2Int(acc0.x, acc1.x, acc2.x, acc3.x, row0));
      sh[(tx + 16u) * 16u + ty] = packInt(colTop2Int(acc0.y, acc1.y, acc2.y, acc3.y, row0));
      sh[(tx + 32u) * 16u + ty] = packInt(colTop2Int(acc0.z, acc1.z, acc2.z, acc3.z, row0));
      sh[(tx + 48u) * 16u + ty] = packInt(colTop2Int(acc0.w, acc1.w, acc2.w, acc3.w, row0));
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
    let r0 = rowBase + ty;
    if (r0 < P.nA) { rowOut[r0] = packInt(run0); }
    let r1 = r0 + 16u;
    if (r1 < P.nA) { rowOut[r1] = packInt(run1); }
    let r2 = r0 + 32u;
    if (r2 < P.nA) { rowOut[r2] = packInt(run2); }
    let r3 = r0 + 48u;
    if (r3 < P.nA) { rowOut[r3] = packInt(run3); }
  }
}
`,So=new WeakMap;async function Qa(n){const{device:e}=n,t=So.get(e);if(t)return{pipes:t,err:null};e.pushErrorScope("validation");const o=e.createShaderModule({code:Wa}),r={nn2:e.createComputePipeline({layout:"auto",compute:{module:o,entryPoint:"nn2Tile"}}),nn2U8:e.createComputePipeline({layout:"auto",compute:{module:o,entryPoint:"nn2TileU8"}}),unpackU8:e.createComputePipeline({layout:"auto",compute:{module:o,entryPoint:"unpackU8A"}}),reduce:e.createComputePipeline({layout:"auto",compute:{module:o,entryPoint:"colReduce"}}),selectF32:e.createComputePipeline({layout:"auto",compute:{module:o,entryPoint:"selectMutualMatchesF32"}}),computeNormsU8:null,dp4a:null,dp4aSg:null,reduceInt:null,selectInt:null,nn2F16:null},u=await e.popErrorScope();if(u)return{pipes:null,err:u.message};if(n.hasDp4a){e.pushErrorScope("validation");try{const l=e.createShaderModule({code:ho}),i=e.createComputePipeline({layout:"auto",compute:{module:l,entryPoint:"computeNormsU8"}}),a=e.createComputePipeline({layout:"auto",compute:{module:l,entryPoint:"nn2TileDp4a"}}),c=e.createComputePipeline({layout:"auto",compute:{module:l,entryPoint:"colReduceInt"}}),f=e.createComputePipeline({layout:"auto",compute:{module:l,entryPoint:"selectMutualMatches"}}),d=await e.popErrorScope();d?console.warn?.("DP4A shader validation failed; falling back to F16/FP32",d.message):(r.computeNormsU8=i,r.dp4a=a,r.reduceInt=c,r.selectInt=f)}catch(l){await e.popErrorScope().catch(()=>{}),console.warn?.("DP4A pipeline creation failed; falling back to F16/FP32",l)}}const s=n.info?.subgroupMinSize??n.limits?.minSubgroupSize??0;if(r.dp4a&&n.hasSubgroups&&typeof s=="number"&&s>=16){e.pushErrorScope("validation");try{const l=`enable subgroups;
${ho}
${Ja}`,i=e.createShaderModule({code:l}),a=e.createComputePipeline({layout:"auto",compute:{module:i,entryPoint:"nn2TileDp4aSg"}}),c=await e.popErrorScope();c?console.warn?.("Subgroup DP4A pipeline failed; using portable DP4A",c.message):r.dp4aSg=a}catch(l){await e.popErrorScope().catch(()=>{}),console.warn?.("Subgroup DP4A pipeline creation failed; using portable DP4A",l)}}if(!r.dp4a&&n.hasF16){e.pushErrorScope("validation");try{const l=e.createShaderModule({code:Ha}),i=e.createComputePipeline({layout:"auto",compute:{module:l,entryPoint:"nn2TileF16"}}),a=await e.popErrorScope();a?console.warn?.("F16 shader validation failed; falling back to FP32",a.message):r.nn2F16=i}catch(l){await e.popErrorScope().catch(()=>{}),console.warn?.("F16 pipeline creation failed; falling back to FP32",l)}}return So.set(e,r),{pipes:r,err:null}}function ns(){const n=Array.from({length:$a},()=>({rowOut:null,rowCap:0,colPart:null,partCap:0,colOut:null,colCap:0,readBuf:null,readCap:0,paramBuf:null,paramCap:0,dead:!1}));return{slots:n,free:[...n],waiters:[]}}function aa(n){n.rowOut&&n.rowOut.destroy(),n.colPart&&n.colPart.destroy(),n.colOut&&n.colOut.destroy(),n.readBuf&&n.readBuf.destroy(),n.paramBuf&&n.paramBuf.destroy(),n.rowOut=null,n.rowCap=0,n.colPart=null,n.partCap=0,n.colOut=null,n.colCap=0,n.readBuf=null,n.readCap=0,n.paramBuf=null,n.paramCap=0}function es(){return{rowOut:null,rowCap:0,colPart:null,partCap:0,colOut:null,colCap:0,paramBuf:null,paramCap:0,selectParamBuf:null,selectParamCap:0,headerBuf:null,headerCap:0,compactBuf:null,compactCap:0,stagingBuf:null,stagingCap:0}}function sa(n){n&&(n.rowOut&&n.rowOut.destroy(),n.colPart&&n.colPart.destroy(),n.colOut&&n.colOut.destroy(),n.paramBuf&&n.paramBuf.destroy(),n.selectParamBuf&&n.selectParamBuf.destroy(),n.headerBuf&&n.headerBuf.destroy(),n.compactBuf&&n.compactBuf.destroy(),n.stagingBuf&&n.stagingBuf.destroy(),n.rowOut=null,n.rowCap=0,n.colPart=null,n.partCap=0,n.colOut=null,n.colCap=0,n.paramBuf=null,n.paramCap=0,n.selectParamBuf=null,n.selectParamCap=0,n.headerBuf=null,n.headerCap=0,n.compactBuf=null,n.compactCap=0,n.stagingBuf=null,n.stagingCap=0)}function ts(n){const e=n.scratchPool;return e.free.length>0?e.free.pop():new Promise(t=>e.waiters.push(t))}function Vr(n,e){e.dead&&(aa(e),e.dead=!1);const t=n.scratchPool;t.waiters.length>0?t.waiters.shift()(e):t.free.push(e)}function io(n,e){return n instanceof Uint8Array&&(n.byteLength&3)===0&&(e&3)===0}function rs(n,e){const t=Math.floor(n.length/e),o=new Float32Array(t);for(let r=0;r<t;r++){let u=0;const s=r*e;for(let l=0;l<e;l++){const i=n[s+l];u+=i*i}o[r]=u*rr}return o}let Ge=null;function os(){return{calls:0,uploads:0,uploadBytes:0,hits:0,misses:0,evictions:0,peakBytes:0,gpuMs:0,selectMs:0}}function as(n){const e=n.info??{};return`${[...new Set([e.vendor,e.architecture||e.description].filter(Boolean))].join(" ")||"unknown adapter"}${n.isFallback?" [software adapter]":""}`}async function ss({runId:n,cacheBudgetBytes:e}){const t=await qa();if(!t)return{ok:!1,reason:"no WebGPU adapter"};const{device:o}=t,{pipes:r,err:u}=await Qa(t);if(u||!r)return{ok:!1,reason:`shader/pipeline: ${u}`};Ge&&ia(Ge);const s=o.limits,l=Math.max(16*2**20,Math.min(e,s.maxBufferSize??1/0));return Ge={runId:n,device:o,state:t,pipes:r,entries:new Map,bytes:0,budgetBytes:l,stats:os(),seq:0,settledSeq:0,stagedBytes:0,gate:null,scratchPool:ns(),batchScratch:es(),batchChain:Promise.resolve()},{ok:!0,adapter:as(t),budgetBytes:l,geometry:oa,macPerDispatch:Rr,capabilities:{dp4a:!!r.dp4a,subgroups:!!r.dp4aSg,f16:!!r.nn2F16},limits:{maxStorageBufferBindingSize:s.maxStorageBufferBindingSize,maxComputeWorkgroupStorageSize:s.maxComputeWorkgroupStorageSize}}}function is(){return Ge?.device??null}function cs({runId:n,id:e}){const t=Ge;if(!t||t.runId!==n||e==null)return null;const o=t.entries.get(e);return!o||o.evicted||o.destroyed||!o.buf?null:{descBuf:o.buf,n:o.n,isU8:!!o.isU8,dim:o.dim}}function us({runId:n}){if(!Ge||Ge.runId!==n)return null;const e={...Ge.stats,cachedAtEnd:Ge.entries.size};return ia(Ge),Ge=null,e}function ia(n){for(const e of n.entries.values())e.evicted=!0,dr(e);if(n.entries.clear(),n.bytes=0,n.scratchPool){for(const e of n.scratchPool.slots)aa(e);for(n.scratchPool.free.length=0;n.scratchPool.waiters.length>0;)n.scratchPool.waiters.shift()(null)}sa(n.batchScratch),n.batchScratch=null}function ca(n){n.destroyed||(n.destroyed=!0,n.buf.destroy(),n.normBuf.destroy())}function Gr(n){n&&n.refs++}function Dr(n){n&&(n.refs--,n.refs<=0&&(n.evicted||n.ephemeral)&&ca(n))}function dr(n){n.refs<=0&&ca(n)}function ls(n,e,t,o,{ephemeral:r=!1}={}){const{device:u,pipes:s}=n,l=io(e,t),i=!!(l&&s.dp4a&&s.computeNormsU8&&t<=qr),a=Math.floor(e.length/t),c=a*t,f=Math.max(xe,l?c:c*4),d=Math.max(xe,a*4),p=GPUBufferUsage;u.pushErrorScope("out-of-memory"),u.pushErrorScope("validation");let g,y,B=null;try{g=u.createBuffer({size:f,usage:p.STORAGE|p.COPY_DST}),y=u.createBuffer({size:d,usage:p.STORAGE|p.COPY_DST|(i?p.COPY_SRC:0)}),i&&a>0&&(B=u.createBuffer({size:32,usage:p.UNIFORM|p.COPY_DST}))}finally{const m=u.popErrorScope(),S=u.popErrorScope();o&&o.push(m,S)}let w=null;if(l){if(a){const m=e.subarray(0,c);n.seq+=Cr(u,g,m),n.stagedBytes+=m.byteLength}if(i){if(a>0){const m=t/4,S=new Uint32Array([a,0,m,0,0,0,0,0]);u.queue.writeBuffer(B,0,S),n.stagedBytes+=S.byteLength;const P=u.createBindGroup({layout:s.computeNormsU8.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:B,offset:0,size:32}},{binding:1,resource:{buffer:g}},{binding:7,resource:{buffer:y}}]}),T=u.createCommandEncoder(),x=T.beginComputePass();x.setPipeline(s.computeNormsU8),x.setBindGroup(0,P),x.dispatchWorkgroups(Math.ceil(a/64)),x.end(),u.queue.submit([T.finish()]),n.seq++,B.destroy()}}else w=rs(e,t),a&&(n.seq+=Cr(u,y,w),n.stagedBytes+=w.byteLength)}else{const m=Za(e);if(a){const S=m.subarray(0,c);n.seq+=Cr(u,g,S),n.stagedBytes+=S.byteLength}w=Ka(m,t),a&&(n.seq+=Cr(u,y,w),n.stagedBytes+=w.byteLength)}return{buf:g,normBuf:y,norms:w,n:a,dim:t,isU8:l,normIsU32:i,bytes:f+d,refs:0,evicted:!1,ephemeral:r,destroyed:!1}}function Ot(n,e,t){return e!=null&&n.entries.get(e)?.dim===t}function lr(n,e,t,o){return!Ot(n,e,o)&&!t}function or(n,e,t,o){if(Ot(n,e,o)||!t)return 0;const r=Math.floor(t.length/o);return io(t,o)?!!(n.pipes.dp4a&&n.pipes.computeNormsU8&&o<=qr)?r*o+32:r*(o+4):r*(o+1)*4}function fs(n,e,t,o,r,u){let s=or(n,e,t,u);return e!=null&&o===e&&t||(s+=or(n,o,r,u)),s}async function co(n,e){const{device:t}=n;let o=e();for(;n.gate||o>0&&o+n.stagedBytes>ta;){if(n.gate){if(await n.gate,Ge!==n)throw new Error("GPU match run ended (call beginGpuMatchRun)");o=e();continue}let r;n.gate=new Promise(u=>r=u);try{if(n.seq>n.settledSeq||n.stagedBytes>0){const u=n.seq;await t.queue.onSubmittedWorkDone().catch(()=>{}),u>n.settledSeq&&(n.settledSeq=u),n.settledSeq===n.seq&&(n.stagedBytes=0)}}finally{n.gate=null,r()}if(Ge!==n)throw new Error("GPU match run ended (call beginGpuMatchRun)");break}}function Lt(n,e,t,o,r,u){if(e!=null&&n.entries.has(e)){const i=n.entries.get(e);if(i.dim===o)return n.entries.delete(e),n.entries.set(e,i),n.stats.hits++,{entry:i,ephemeral:!1};n.entries.delete(e),n.bytes-=i.bytes,i.evicted=!0,dr(i)}if(!t)return n.stats.misses++,{miss:!0};const s=e==null,l=ls(n,t,o,u,{ephemeral:s});if(n.stats.uploads++,n.stats.uploadBytes+=l.bytes,s)return{entry:l,ephemeral:!0};for(const[i,a]of n.entries){if(n.bytes+l.bytes<=n.budgetBytes)break;r.has(i)||(n.entries.delete(i),n.bytes-=a.bytes,a.evicted=!0,dr(a),n.stats.evictions++)}return n.entries.set(e,l),n.bytes+=l.bytes,n.stats.peakBytes=Math.max(n.stats.peakBytes,n.bytes),{entry:l,ephemeral:!1}}function ut(n,e){const t=e!=null?n.entries.get(e):null;t&&(n.entries.delete(e),n.bytes-=t.bytes,t.evicted=!0,dr(t))}function uo(n,e,t){if(!(e>0)||e%Bo!==0)throw new Error(`descriptor width ${e} is not a multiple of ${Bo} — GPU kernel needs it`);const o=n.device.limits,r=Math.min(o.maxStorageBufferBindingSize??1/0,o.maxBufferSize??1/0);for(const u of t){if(!u)continue;const s=io(u,e)?1:4,l=Math.floor(u.length/e)*e*s;if(l>r)throw new Error(`descriptor buffer ${Math.round(l/2**20)} MB exceeds GPU binding limit ${Math.round(r/2**20)} MB`)}return r}async function Nr(n,e){const t=e.n,o=Math.max(xe,t*4),r=GPUBufferUsage,u=n.createBuffer({size:o,usage:r.STORAGE|r.COPY_DST});if(t===0)return u;if(e.norms)return n.queue.writeBuffer(u,0,e.norms),u;const s=t*4,l=n.createBuffer({size:s,usage:r.COPY_DST|r.MAP_READ}),i=n.createCommandEncoder();i.copyBufferToBuffer(e.normBuf,0,l,0,s);const a=i.finish();n.queue.submit([a]);try{await l.mapAsync(GPUMapMode.READ,0,s);const c=new Uint32Array(l.getMappedRange(0,s)),f=new Float32Array(t);for(let d=0;d<t;d++)f[d]=c[d]*rr;e.norms=f,n.queue.writeBuffer(u,0,f)}finally{l.unmap(),l.destroy()}return u}async function ds({runId:n,id:e,desc:t,dim:o}){const r=Ge;if(!r||r.runId!==n)throw new Error("GPU match run not started (call beginGpuMatchRun)");if(e==null)return{ok:!1,reason:"missing cache id"};if(uo(r,o,[t]),Ot(r,e,o)){const a=r.entries.get(e);return r.entries.delete(e),r.entries.set(e,a),r.stats.hits++,{ok:!0,n:a.n,dim:o,bytes:a.bytes,isU8:a.isU8,cached:!0}}if(!t)return{ok:!1,reason:"missing descriptors"};if(await co(r,()=>or(r,e,t,o)),Ot(r,e,o)){const a=r.entries.get(e);return r.entries.delete(e),r.entries.set(e,a),r.stats.hits++,{ok:!0,n:a.n,dim:o,bytes:a.bytes,isU8:a.isU8,cached:!0}}const u=[],l=Lt(r,e,t,o,new Set([e]),u);if(u.length>0){const c=(await Promise.all(u)).find(Boolean);if(c)throw ut(r,e),new Error(`GPU descriptor upload failed: ${c.message??c}${await zt()}`)}const i=l.entry;return{ok:!0,n:i.n,dim:o,bytes:i.bytes,isU8:i.isU8,cached:!0}}async function ps({runId:n,id:e,descU32Buf:t,n:o,dim:r}){const u=Ge;if(!u||u.runId!==n)throw new Error("GPU match run not started (call beginGpuMatchRun)");if(e==null||!t)return{ok:!1,reason:"missing cache id or buffer"};const{device:s,pipes:l}=u;if(!!!(l.dp4a&&l.computeNormsU8&&r<=qr))return{ok:!1,reason:"DP4A norm kernel unavailable"};const a=Math.max(0,Math.floor(o)),c=Math.max(xe,a*r),f=Math.max(xe,a*4),d=GPUBufferUsage,p=s.createBuffer({size:f,usage:d.STORAGE|d.COPY_DST|d.COPY_SRC});if(a>0){const B=r/4,w=s.createBuffer({size:32,usage:d.UNIFORM|d.COPY_DST});s.queue.writeBuffer(w,0,new Uint32Array([a,0,B,0,0,0,0,0]));const m=s.createBindGroup({layout:l.computeNormsU8.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:w,offset:0,size:32}},{binding:1,resource:{buffer:t}},{binding:7,resource:{buffer:p}}]}),S=s.createCommandEncoder(),P=S.beginComputePass();P.setPipeline(l.computeNormsU8),P.setBindGroup(0,m),P.dispatchWorkgroups(Math.ceil(a/64)),P.end(),s.queue.submit([S.finish()]),u.seq++,w.destroy()}const g={buf:t,normBuf:p,norms:null,n:a,dim:r,isU8:!0,normIsU32:!0,bytes:c+f,refs:0,evicted:!1,ephemeral:!1,destroyed:!1},y=u.entries.get(e);y&&(u.entries.delete(e),u.bytes-=y.bytes,y.evicted=!0,dr(y));for(const[B,w]of u.entries){if(u.bytes+g.bytes<=u.budgetBytes)break;u.entries.delete(B),u.bytes-=w.bytes,w.evicted=!0,dr(w),u.stats.evictions++}return u.entries.set(e,g),u.bytes+=g.bytes,u.stats.uploads++,u.stats.uploadBytes+=g.bytes,u.stats.peakBytes=Math.max(u.stats.peakBytes,u.bytes),{ok:!0,n:a,dim:r,bytes:g.bytes,isU8:!0,cached:!0}}function ua(n,e,t,o){const r=!!(n.dp4a&&e.isU8&&t.isU8&&e.normIsU32&&t.normIsU32&&o<=qr),u=!!(!r&&n.nn2F16&&e.isU8&&t.isU8),s=!!(!r&&!u&&e.isU8&&t.isU8),l=e.isU8!==t.isU8;return{useDp4a:r,useF16:u,useU8F32:s,mixedMode:l}}function la(n,e,t,o,r,u,s,l,i){n.setUint32(e+0,t,!0),n.setUint32(e+4,o,!0),n.setUint32(e+8,r,!0),n.setUint32(e+12,u,!0),n.setUint32(e+16,s,!0),n.setUint32(e+20,l?1:0,!0),n.setUint32(e+24,i?1:0,!0),n.setUint32(e+28,0,!0)}function gs(n,e,t,o,r,u){const s=Math.fround(Math.fround(u)*Math.fround(u));n.setUint32(e+0,t,!0),n.setUint32(e+4,o,!0),n.setUint32(e+8,r?1:0,!0),n.setUint32(e+12,so,!0),n.setFloat32(e+16,s,!0),n.setFloat32(e+20,rr,!0),n.setUint32(e+24,0,!0),n.setUint32(e+28,0,!0)}async function fa(n,e,t,o,r,u,s,l,i=[],a=null){const{device:c,pipes:f}=n,d=c.limits,p=Math.min(d.maxStorageBufferBindingSize??1/0,d.maxBufferSize??1/0),g=e.n,y=t.n;if(!g||!y){if(a&&a(),i.length>0){const vn=(await Promise.all(i)).find(Boolean);if(vn)throw ut(n,o),ut(n,r),new Error(`GPU buffer allocation failed: ${vn.message??vn}${await zt()}`)}return{matches:[],count:0,nA:g,nB:y,gpuMs:0,selectMs:0,chunks:0}}let B=ts(n);if(B&&typeof B.then=="function"&&(B=await B,!B||Ge!==n))throw a&&a(),new Error("GPU match run ended (call beginGpuMatchRun)");const w=!!l,m=u/4,S=Math.ceil(g/64),P=64*y*u;let T=Math.max(1,Math.min(S,Math.floor(Rr/P),d.maxComputeWorkgroupsPerDimension??65535));w&&(T=Math.max(1,Math.min(T,Math.floor(p/(y*xe)))));const x=Math.ceil(S/T),{useDp4a:M,useF16:O,useU8F32:v,mixedMode:b}=ua(f,e,t,u),h=g*xe,A=w?y*xe:xe,C=w?T*y*xe:xe;if(h>p||C>p)throw a&&a(),Vr(n,B),new Error(`top-2 buffers exceed GPU binding limit (${g}×${y} kp)`);const E=M&&!e.norms,U=M&&w&&!t.norms,_=h,k=w?A:0,I=_+k,R=E?g*4:0,G=I+R,q=U?y*4:0,D=G+q,N=x*kt,L=[];let j=e.normBuf,H=t.normBuf;b&&e.isU8&&e.normIsU32&&(j=await Nr(c,e),L.push(j)),b&&t.isU8&&t.normIsU32&&(H=await Nr(c,t),L.push(H));const F=B.rowCap<h||B.partCap<C||B.colCap<A||B.readCap<D||B.paramCap<N,z=GPUBufferUsage;let Y=e.buf,W=t.buf,K=null;(F||b)&&(c.pushErrorScope("out-of-memory"),c.pushErrorScope("validation"));try{if(B.rowCap<h&&(B.rowOut&&B.rowOut.destroy(),B.rowOut=c.createBuffer({size:h,usage:z.STORAGE|z.COPY_SRC}),B.rowCap=h),B.partCap<C&&(B.colPart&&B.colPart.destroy(),B.colPart=c.createBuffer({size:C,usage:z.STORAGE}),B.partCap=C),B.colCap<A&&(B.colOut&&B.colOut.destroy(),B.colOut=c.createBuffer({size:A,usage:z.STORAGE|z.COPY_SRC}),B.colCap=A),B.readCap<D&&(B.readBuf&&B.readBuf.destroy(),B.readBuf=c.createBuffer({size:D,usage:z.COPY_DST|z.MAP_READ}),B.readCap=D),B.paramCap<N&&(B.paramBuf&&B.paramBuf.destroy(),B.paramBuf=c.createBuffer({size:N,usage:z.UNIFORM|z.COPY_DST}),B.paramCap=N),b){const An=e.isU8,vn=An?e:t,ce=Math.max(xe,vn.n*u*4);if(ce>p){for(const ae of L)ae.destroy();throw a&&a(),Vr(n,B),new Error(`mixed descriptor buffer exceeds GPU binding limit (${vn.n}×${u})`)}const Xn=c.createBuffer({size:ce,usage:z.STORAGE});L.push(Xn);const Zn=An?B.paramBuf:c.createBuffer({size:32,usage:z.UNIFORM|z.COPY_DST});if(!An){L.push(Zn);const ae=new Uint32Array([vn.n,0,m,0,0,0,0,0]);c.queue.writeBuffer(Zn,0,ae),n.stagedBytes+=ae.byteLength}K={bgUnpack:c.createBindGroup({layout:f.unpackU8.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:Zn,offset:0,size:32}},{binding:8,resource:{buffer:vn.buf}},{binding:10,resource:{buffer:Xn}}]}),workgroups:Math.ceil(vn.n*m/64)},An?Y=Xn:W=Xn}}finally{(F||b)&&i.push(c.popErrorScope(),c.popErrorScope())}const{rowOut:X,colPart:un,colOut:bn,readBuf:nn,paramBuf:Bn}=B,Mn=new ArrayBuffer(N),Pn=new DataView(Mn);for(let An=0;An<x;An++){const vn=An*T;la(Pn,An*kt,g,y,m,vn,Math.min(T,S-vn),w,An===0)}c.queue.writeBuffer(Bn,0,Mn),n.stagedBytes+=N;const te=M?f.dp4aSg||f.dp4a:O?f.nn2F16:v?f.nn2U8:f.nn2,dn=M?f.reduceInt:f.reduce,$=v?8:1,rn=v?9:2,wn=performance.now();for(let An=0;An<x;An++){const vn=Math.min(T,S-An*T),ce={buffer:Bn,offset:An*kt,size:32},Xn=c.createBindGroup({layout:te.getBindGroupLayout(0),entries:[{binding:0,resource:ce},{binding:$,resource:{buffer:Y}},{binding:rn,resource:{buffer:W}},{binding:3,resource:{buffer:j}},{binding:4,resource:{buffer:H}},{binding:5,resource:{buffer:X}},{binding:6,resource:{buffer:un}}]}),Zn=c.createCommandEncoder(),qn=Zn.beginComputePass();if(An===0&&K&&(qn.setPipeline(f.unpackU8),qn.setBindGroup(0,K.bgUnpack),qn.dispatchWorkgroups(K.workgroups)),qn.setPipeline(te),qn.setBindGroup(0,Xn),qn.dispatchWorkgroups(vn),w){const ae=c.createBindGroup({layout:dn.getBindGroupLayout(0),entries:M?[{binding:0,resource:ce},{binding:8,resource:{buffer:un}},{binding:9,resource:{buffer:bn}}]:[{binding:0,resource:ce},{binding:6,resource:{buffer:un}},{binding:7,resource:{buffer:bn}}]});qn.setPipeline(dn),qn.setBindGroup(0,ae),qn.dispatchWorkgroups(Math.ceil(y/64))}qn.end(),An===x-1&&(Zn.copyBufferToBuffer(X,0,nn,0,h),w&&Zn.copyBufferToBuffer(bn,0,nn,_,k),E&&Zn.copyBufferToBuffer(e.normBuf,0,nn,I,R),U&&Zn.copyBufferToBuffer(t.normBuf,0,nn,G,q)),c.queue.submit([Zn.finish()]),n.seq++}const cn=n.seq,Tn=()=>{for(const An of L)An.destroy();L.length=0,a&&a(),Vr(n,B)};if(i.length>0){let An;try{An=(await Promise.all(i)).find(Boolean)}catch(vn){An=vn}if(An)throw B.dead=!0,Tn(),ut(n,o),ut(n,r),new Error(`GPU match failed: ${An.message??An}${await zt()}`)}try{await nn.mapAsync(GPUMapMode.READ,0,D)}catch(An){throw B.dead=!0,Tn(),ut(n,o),ut(n,r),new Error(`GPU match readback failed: ${An?.message??An}${await zt()}`,{cause:An})}cn>n.settledSeq&&(n.settledSeq=cn),n.settledSeq===n.seq&&(n.stagedBytes=0);const In=performance.now()-wn,pn=(An,vn,ce,Xn)=>{const Zn={best:new Uint32Array(An),s1:new Float32Array(An),s2:new Float32Array(An)};for(let qn=0;qn<An;qn++){const ae=(vn+qn)*4;Zn.best[qn]=ce[ae],Zn.s1[qn]=Xn[ae+1],Zn.s2[qn]=Xn[ae+2]}return Zn},Z=(An,vn,ce,Xn)=>{const Zn={best:new Uint32Array(An),s1:new Float32Array(An),s2:new Float32Array(An)};for(let qn=0;qn<An;qn++){const ae=(vn+qn)*4;Zn.best[qn]=ce[ae];const ue=Xn[ae+1],at=Xn[ae+2];Zn.s1[qn]=ue===vo?wo:Math.fround(ue*rr),Zn.s2[qn]=at===vo?wo:Math.fround(at*rr)}return Zn};let kn,oe,Kn=e.norms,qe=t.norms;try{const An=nn.getMappedRange(0,D),vn=new Uint32Array(An);if(M){const ce=new Int32Array(An);if(kn=Z(g,0,vn,ce),oe=w?Z(y,g,vn,ce):null,E){const Xn=new Float32Array(g),Zn=I>>2;for(let qn=0;qn<g;qn++)Xn[qn]=vn[Zn+qn]*rr;e.norms=Xn,Kn=Xn}if(U){const Xn=new Float32Array(y),Zn=G>>2;for(let qn=0;qn<y;qn++)Xn[qn]=vn[Zn+qn]*rr;t.norms=Xn,qe=Xn}}else{const ce=new Float32Array(An);kn=pn(g,0,vn,ce),oe=w?pn(y,g,vn,ce):null}}finally{nn.unmap(),Tn()}const Ve=performance.now(),Ee=Xa({rows:kn,cols:oe,normsA:Kn,normsB:qe,ratioThreshold:s,crossCheck:w}),_e=performance.now()-Ve;return n.stats.calls++,n.stats.gpuMs+=In,n.stats.selectMs+=_e,{...Ee,nA:g,nB:y,gpuMs:In,selectMs:_e,chunks:x}}async function ms({runId:n,idA:e,idB:t,descA:o,descB:r,dim:u,ratioThreshold:s,crossCheck:l}){const i=Ge;if(!i||i.runId!==n)throw new Error("GPU match run not started (call beginGpuMatchRun)");uo(i,u,[o,r]),await co(i,()=>fs(i,e,o,t,r,u));const a=[],c=new Set([e,t].filter(B=>B!=null));if(lr(i,e,o,u)||lr(i,t,r,u)){const B=lr(i,e,o,u),w=lr(i,t,r,u);if(!B)if(Ot(i,e,u)){const S=i.entries.get(e);i.entries.delete(e),i.entries.set(e,S),i.stats.hits++}else e!=null&&o&&Lt(i,e,o,u,c,a);if(!w&&!(e!=null&&t===e))if(Ot(i,t,u)){const S=i.entries.get(t);i.entries.delete(t),i.entries.set(t,S),i.stats.hits++}else t!=null&&r&&Lt(i,t,r,u,c,a);if(a.length>0){const P=(await Promise.all(a)).find(Boolean);if(P)throw B||ut(i,e),w||ut(i,t),new Error(`GPU buffer allocation failed: ${P.message??P}${await zt()}`)}B&&i.stats.misses++,w&&!(e!=null&&t===e)&&i.stats.misses++;const m=[];return B&&e!=null&&m.push(e),w&&t!=null&&t!==e&&m.push(t),{needs:m}}const f=Lt(i,e,o,u,c,a),d=Lt(i,t,r,u,c,a),p=f.entry,g=d.entry;return Gr(p),Gr(g),fa(i,p,g,e,t,u,s,l,a,()=>{Dr(p),Dr(g)})}function ys(n,e,t,o,r,u,s){const{device:l}=n,i=GPUBufferUsage,a=Math.max(kt,u*kt),c=Math.max(kt,s*kt),f=Math.max(Sr,s*Sr),d=Math.max(xe,s*ur),p=Math.max(xe,s*Fr),g=Math.max(xe,t),y=Math.max(xe,o),B=Math.max(xe,r);return e.rowCap<g&&(e.rowOut&&e.rowOut.destroy(),e.rowOut=l.createBuffer({size:g,usage:i.STORAGE|i.COPY_SRC}),e.rowCap=g),e.partCap<y&&(e.colPart&&e.colPart.destroy(),e.colPart=l.createBuffer({size:y,usage:i.STORAGE}),e.partCap=y),e.colCap<B&&(e.colOut&&e.colOut.destroy(),e.colOut=l.createBuffer({size:B,usage:i.STORAGE|i.COPY_SRC}),e.colCap=B),e.paramCap<a&&(e.paramBuf&&e.paramBuf.destroy(),e.paramBuf=l.createBuffer({size:a,usage:i.UNIFORM|i.COPY_DST}),e.paramCap=a),e.selectParamCap<c&&(e.selectParamBuf&&e.selectParamBuf.destroy(),e.selectParamBuf=l.createBuffer({size:c,usage:i.UNIFORM|i.COPY_DST}),e.selectParamCap=c),e.headerCap<f&&(e.headerBuf&&e.headerBuf.destroy(),e.headerBuf=l.createBuffer({size:f,usage:i.STORAGE|i.COPY_DST|i.COPY_SRC}),e.headerCap=f),e.compactCap<d&&(e.compactBuf&&e.compactBuf.destroy(),e.compactBuf=l.createBuffer({size:d,usage:i.STORAGE|i.COPY_SRC}),e.compactCap=d),e.stagingCap<p&&(e.stagingBuf&&e.stagingBuf.destroy(),e.stagingBuf=l.createBuffer({size:p,usage:i.COPY_DST|i.MAP_READ}),e.stagingCap=p),{paramBytes:a,selectParamBytes:c,stagingBytes:s*Fr}}async function bs({runId:n,pairs:e}){const t=Ge;if(!t||t.runId!==n)throw new Error("GPU match run not started (call beginGpuMatchRun)");if(!e||e.length===0)return{needs:[],results:[]};for(const s of e)uo(t,s.dim,[s.descA,s.descB]);await co(t,()=>{const s=new Set;let l=0;for(const i of e)i.idA!=null?!s.has(i.idA)&&!Ot(t,i.idA,i.dim)&&i.descA&&(s.add(i.idA),l+=or(t,i.idA,i.descA,i.dim)):i.descA&&(l+=or(t,null,i.descA,i.dim)),i.idB!=null?!s.has(i.idB)&&!Ot(t,i.idB,i.dim)&&i.descB&&(s.add(i.idB),l+=or(t,i.idB,i.descB,i.dim)):i.descB&&(l+=or(t,null,i.descB,i.dim));return l});let r;const u=t.batchChain;t.batchChain=new Promise(s=>r=s),await u;try{if(Ge!==t)throw new Error("GPU match run ended (call beginGpuMatchRun)");return await hs(t,e)}finally{r()}}async function hs(n,e){const{device:t,pipes:o}=n,r=t.limits,u=Math.min(r.maxStorageBufferBindingSize??1/0,r.maxBufferSize??1/0),s=new Set;for(const p of e)p.idA!=null&&s.add(p.idA),p.idB!=null&&s.add(p.idB);const l=[],i=new Map;for(const p of e){const{idA:g,idB:y,descA:B,descB:w,dim:m}=p;if(g!=null&&!i.has(g))if(Ot(n,g,m)){const S=n.entries.get(g);n.entries.delete(g),n.entries.set(g,S),n.stats.hits++,i.set(g,m)}else B&&(Lt(n,g,B,m,s,l),i.set(g,m));if(y!=null&&!i.has(y))if(Ot(n,y,m)){const S=n.entries.get(y);n.entries.delete(y),n.entries.set(y,S),n.stats.hits++,i.set(y,m)}else w&&(Lt(n,y,w,m,s,l),i.set(y,m))}const a=new Set;for(const p of e){const{idA:g,idB:y,descA:B,descB:w,dim:m}=p;lr(n,g,B,m)&&g!=null&&a.add(g),lr(n,y,w,m)&&y!=null&&a.add(y)}if(a.size>0){if(l.length>0){const g=(await Promise.all(l)).find(Boolean);if(g){for(const y of i.keys())ut(n,y);throw new Error(`GPU buffer allocation failed: ${g.message??g}${await zt()}`)}}return n.stats.misses+=a.size,{needs:[...a],results:[]}}const c=e.map(p=>{const g=p.idA!=null&&i.has(p.idA)?{entry:n.entries.get(p.idA)}:Lt(n,p.idA,p.descA,p.dim,s,l),y=p.idB!=null&&i.has(p.idB)?{entry:n.entries.get(p.idB)}:Lt(n,p.idB,p.descB,p.dim,s,l);return Gr(g.entry),Gr(y.entry),{...p,A:g.entry,B:y.entry}}),f=()=>{for(const p of c)Dr(p.A),Dr(p.B)};if(l.length>0){const g=(await Promise.all(l)).find(Boolean);if(g){f();for(const y of s)ut(n,y);throw new Error(`GPU buffer allocation failed: ${g.message??g}${await zt()}`)}}const d=new Array(c.length);try{for(let p=0;p<c.length;p+=Po){const g=Math.min(c.length,p+Po),y=c.slice(p,g),B=await ws(n,y,u);for(let w=0;w<y.length;w++)d[p+w]=B[w]}}finally{f()}return{needs:[],results:d}}async function ws(n,e,t){const{device:o,pipes:r}=n,u=o.limits,s=n.batchScratch,l=GPUBufferUsage,i=e.length,a=[],c=[];let f=0,d=0,p=0,g=0,y=0;for(let k=0;k<i;k++){const I=e[k],{A:R,B:G,dim:q,ratioThreshold:D,crossCheck:N}=I,L=R.n,j=G.n;if(!L||!j){c.push({active:!1,p:k,item:I,nA:L,nB:j});continue}y++;const H=!!N,F=q/4,z=Math.ceil(L/64),Y=64*j*q;let W=Math.max(1,Math.min(z,Math.floor(Rr/Y),u.maxComputeWorkgroupsPerDimension??65535));H&&(W=Math.max(1,Math.min(W,Math.floor(t/(j*xe)))));const K=Math.ceil(z/W),X=L*xe,un=H?j*xe:xe,bn=H?W*j*xe:xe;if(X>t||bn>t){for(const cn of a)cn.destroy();throw new Error(`top-2 buffers exceed GPU binding limit (${L}×${j} kp)`)}const{useDp4a:nn,useF16:Bn,useU8F32:Mn,mixedMode:Pn}=ua(r,R,G,q);let te=R.buf,dn=G.buf,$=R.normBuf,rn=G.normBuf,wn=null;if(Pn){R.isU8&&R.normIsU32&&($=await Nr(o,R),a.push($)),G.isU8&&G.normIsU32&&(rn=await Nr(o,G),a.push(rn));const cn=R.isU8,Tn=cn?R:G,In=Math.max(xe,Tn.n*q*4);if(In>t){for(const Kn of a)Kn.destroy();throw new Error(`mixed descriptor buffer exceeds GPU binding limit (${Tn.n}×${q})`)}const pn=o.createBuffer({size:In,usage:l.STORAGE}),Z=o.createBuffer({size:32,usage:l.UNIFORM|l.COPY_DST});a.push(pn,Z);const kn=new Uint32Array([Tn.n,0,F,0,0,0,0,0]);o.queue.writeBuffer(Z,0,kn),n.stagedBytes+=kn.byteLength,wn={bgUnpack:o.createBindGroup({layout:r.unpackU8.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:Z,offset:0,size:32}},{binding:8,resource:{buffer:Tn.buf}},{binding:10,resource:{buffer:pn}}]}),workgroups:Math.ceil(Tn.n*F/64)},cn?te=pn:dn=pn}f=Math.max(f,X),d=Math.max(d,bn),p=Math.max(p,un),c.push({active:!0,p:k,item:I,nA:L,nB:j,dim:q,dim4:F,doCols:H,ratioThreshold:D,totalBlocks:z,blocksPerChunk:W,nChunks:K,paramBaseSlot:g,useDp4a:nn,useF16:Bn,useU8F32:Mn,bufA:te,bufB:dn,normBufA:$,normBufB:rn,mixedUnpackPass:wn}),g+=K}if(y===0){for(const k of a)k.destroy();return c.map(k=>({pairs:new Uint32Array(0),distances:new Float32Array(0),count:0,nA:k.nA,nB:k.nB,gpuMs:0,overflowFallback:!1}))}o.pushErrorScope("out-of-memory"),o.pushErrorScope("validation");let B;try{B=ys(n,s,f,d,p,g,i)}finally{const k=o.popErrorScope(),I=o.popErrorScope(),G=(await Promise.all([k,I])).find(Boolean);if(G){for(const q of a)q.destroy();throw sa(s),new Error(`GPU batch buffer allocation failed: ${G.message??G}${await zt()}`)}}const{paramBytes:w,selectParamBytes:m,stagingBytes:S}=B,P=new ArrayBuffer(w),T=new DataView(P),x=new ArrayBuffer(m),M=new DataView(x);for(const k of c)if(k.active){for(let I=0;I<k.nChunks;I++){const R=I*k.blocksPerChunk;la(T,(k.paramBaseSlot+I)*kt,k.nA,k.nB,k.dim4,R,Math.min(k.blocksPerChunk,k.totalBlocks-R),k.doCols,I===0)}gs(M,k.p*kt,k.nA,k.nB,k.doCols,k.ratioThreshold)}o.queue.writeBuffer(s.paramBuf,0,P),o.queue.writeBuffer(s.selectParamBuf,0,x),n.stagedBytes+=w+m;const O=performance.now();let v=o.createCommandEncoder();for(const k of c)k.active&&v.clearBuffer(s.headerBuf,k.p*Sr,cr);let b=v.beginComputePass(),h=0;for(const k of c){if(!k.active)continue;const I=k.useDp4a?r.dp4aSg||r.dp4a:k.useF16?r.nn2F16:k.useU8F32?r.nn2U8:r.nn2,R=k.useDp4a?r.reduceInt:r.reduce,G=k.useDp4a?r.selectInt:r.selectF32,q=k.useU8F32?8:1,D=k.useU8F32?9:2;for(let N=0;N<k.nChunks;N++){const L=Math.min(k.blocksPerChunk,k.totalBlocks-N*k.blocksPerChunk),j=L*64*k.nB*k.dim;h>0&&h+j>Rr&&(b.end(),o.queue.submit([v.finish()]),n.seq++,v=o.createCommandEncoder(),b=v.beginComputePass(),h=0);const H={buffer:s.paramBuf,offset:(k.paramBaseSlot+N)*kt,size:32};N===0&&k.mixedUnpackPass&&(b.setPipeline(r.unpackU8),b.setBindGroup(0,k.mixedUnpackPass.bgUnpack),b.dispatchWorkgroups(k.mixedUnpackPass.workgroups));const F=o.createBindGroup({layout:I.getBindGroupLayout(0),entries:[{binding:0,resource:H},{binding:q,resource:{buffer:k.bufA}},{binding:D,resource:{buffer:k.bufB}},{binding:3,resource:{buffer:k.normBufA}},{binding:4,resource:{buffer:k.normBufB}},{binding:5,resource:{buffer:s.rowOut}},{binding:6,resource:{buffer:s.colPart}}]});if(b.setPipeline(I),b.setBindGroup(0,F),b.dispatchWorkgroups(L),k.doCols){const z=o.createBindGroup({layout:R.getBindGroupLayout(0),entries:k.useDp4a?[{binding:0,resource:H},{binding:8,resource:{buffer:s.colPart}},{binding:9,resource:{buffer:s.colOut}}]:[{binding:0,resource:H},{binding:6,resource:{buffer:s.colPart}},{binding:7,resource:{buffer:s.colOut}}]});b.setPipeline(R),b.setBindGroup(0,z),b.dispatchWorkgroups(Math.ceil(k.nB/64))}if(N===k.nChunks-1){const z={buffer:s.selectParamBuf,offset:k.p*kt,size:32},Y={buffer:s.headerBuf,offset:k.p*Sr,size:cr},W={buffer:s.compactBuf,offset:k.p*ur,size:ur},K=o.createBindGroup({layout:G.getBindGroupLayout(0),entries:k.useDp4a?[{binding:10,resource:z},{binding:3,resource:{buffer:k.normBufA}},{binding:4,resource:{buffer:k.normBufB}},{binding:11,resource:{buffer:s.rowOut}},{binding:12,resource:{buffer:s.colOut}},{binding:13,resource:Y},{binding:14,resource:W}]:[{binding:11,resource:z},{binding:3,resource:{buffer:k.normBufA}},{binding:4,resource:{buffer:k.normBufB}},{binding:12,resource:{buffer:s.rowOut}},{binding:13,resource:{buffer:s.colOut}},{binding:14,resource:Y},{binding:15,resource:W}]});b.setPipeline(G),b.setBindGroup(0,K),b.dispatchWorkgroups(Math.ceil(k.nA/64))}h+=j}}b.end();for(const k of c){if(!k.active)continue;const I=k.p*Fr;v.copyBufferToBuffer(s.headerBuf,k.p*Sr,s.stagingBuf,I,cr),v.copyBufferToBuffer(s.compactBuf,k.p*ur,s.stagingBuf,I+cr,ur)}o.queue.submit([v.finish()]);const A=++n.seq;try{await s.stagingBuf.mapAsync(GPUMapMode.READ,0,S)}catch(k){for(const I of a)I.destroy();for(const I of c)I.active&&(ut(n,I.item.idA),ut(n,I.item.idB));throw new Error(`GPU batch match readback failed: ${k?.message??k}${await zt()}`,{cause:k})}A>n.settledSeq&&(n.settledSeq=A),n.settledSeq===n.seq&&(n.stagedBytes=0);const C=performance.now()-O,E=C/y,U=new Array(i),_=[];try{const k=s.stagingBuf.getMappedRange(0,S),I=new Uint32Array(k),R=new Float32Array(k);for(const G of c){if(!G.active){U[G.p]={pairs:new Uint32Array(0),distances:new Float32Array(0),count:0,nA:G.nA,nB:G.nB,gpuMs:0,overflowFallback:!1};continue}const q=G.p*Fr>>2,D=I[q];if(D>so){_.push(G.p);continue}const N=q+(cr>>2),L=D;if(L===0){U[G.p]={pairs:new Uint32Array(0),distances:new Float32Array(0),count:0,nA:G.nA,nB:G.nB,gpuMs:E,overflowFallback:!1};continue}const j=new Int32Array(L);let H=!0,F=-1;for(let W=0;W<L;W++){j[W]=W;const K=I[N+W*4];K<F&&(H=!1),F=K}H||j.sort((W,K)=>I[N+W*4]-I[N+K*4]);const z=new Uint32Array(L*2),Y=new Float32Array(L);for(let W=0;W<L;W++){const K=N+j[W]*4;z[W*2]=I[K],z[W*2+1]=I[K+1],Y[W]=R[K+2]}U[G.p]={pairs:z,distances:Y,count:L,nA:G.nA,nB:G.nB,gpuMs:E,overflowFallback:!1}}}finally{s.stagingBuf.unmap();for(const k of a)k.destroy()}n.stats.calls+=y-_.length,n.stats.gpuMs+=C;for(const k of _){const I=e[k],R=await fa(n,I.A,I.B,I.idA,I.idB,I.dim,I.ratioThreshold,I.crossCheck),G=R.count,q=new Uint32Array(G*2),D=new Float32Array(G);for(let N=0;N<G;N++){const L=R.matches[N];q[N*2]=L.ia,q[N*2+1]=L.ib,D[N]=L.dist}U[k]={pairs:q,distances:D,count:G,nA:R.nA,nB:R.nB,gpuMs:E+R.gpuMs,overflowFallback:!0}}return U}var da=Object.freeze({__proto__:null,MATCH_GPU_GEOMETRY:oa,beginGpuMatchRun:ss,endGpuMatchRun:us,getActiveMatchDevice:is,getCachedGpuDescriptorEntry:cs,matchDescriptorBatchGpu:bs,matchDescriptorsGpu:ms,registerGpuDescriptorsDirect:ps,uploadGpuDescriptors:ds}),xs=`// Zero-Copy WebGPU SIFT / DoG Front-End
//
// Pipeline:
//   1. rgbaTexToLuma      : texture_2d<f32> -> [0, 1] luma (bilinear resize / 2x upsample)
//   2. gaussBlurH / V     : shared-memory tiled separable Gaussian blur (max radius 16)
//   3. downsample2x       : 2x decimation between octaves
//   4. buildDog           : DoG = nextScale - prevScale
//   5. detectExtremaNms   : 3x3x3 NMS + 5-iter 3D Taylor refinement + Harris edge filter
//   6. assignOrientations : 36-bin Gaussian histogram, 2x smooth, up to 2 peaks
//   7. extractRootSiftU8  : 1 workgroup (64 threads) per kp -> 4x4x8 RootSIFT packed u32 (matchDp4a layout)
//   8. sampleKeypointRgb  : GPU bilinear RGB sampling at native-px coords -> packed RGB u32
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
  _pad: u32,
};

struct DownParams {
  dstW: u32,
  dstH: u32,
  srcW: u32,
  srcH: u32,
};

struct DogParams {
  w: u32,
  h: u32,
  _p0: u32,
  _p1: u32,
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
  _p0: u32,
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

@compute @workgroup_size(16, 16)
fn rgbaTexToLuma(@builtin(global_invocation_id) gid: vec3u) {
  let x = gid.x;
  let y = gid.y;
  if (x >= rszP.dstW || y >= rszP.dstH) { return; }
  let u = (f32(x) + 0.5) / f32(rszP.dstW);
  let v = (f32(y) + 0.5) / f32(rszP.dstH);
  let c = textureSampleLevel(inputTex, inputSampler, vec2f(u, v), 0.0);
  // Rec. 601 luma matching websfm-core grayscale conversion.
  let g = 0.299 * c.r + 0.587 * c.g + 0.114 * c.b;
  lumaOut[y * rszP.dstW + x] = g;
}

// ---------------------------------------------------------------------------
// 2. Separable Gaussian blur (horizontal & vertical, clamped border)
// ---------------------------------------------------------------------------
// 2. gaussBlurH / gaussBlurV: U4, R5, R6, RW7  [3 storage]
@group(0) @binding(4) var<uniform> blurP: BlurParams;
@group(0) @binding(5) var<storage, read> blurIn: array<f32>;
@group(0) @binding(6) var<storage, read> blurKernel: array<f32>;
@group(0) @binding(7) var<storage, read_write> blurOut: array<f32>;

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
    blurOut[u32(y) * blurP.w + u32(x)] = sum;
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
    blurOut[u32(y) * blurP.w + u32(x)] = sum;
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
// 4. buildDog: D = upper - lower
// ---------------------------------------------------------------------------
// 4. buildDog: U11, R12, R13, RW14  [3 storage]
@group(0) @binding(11) var<uniform> dogP: DogParams;
@group(0) @binding(12) var<storage, read> dogLo: array<f32>;
@group(0) @binding(13) var<storage, read> dogHi: array<f32>;
@group(0) @binding(14) var<storage, read_write> dogOut: array<f32>;

@compute @workgroup_size(16, 16)
fn buildDog(@builtin(global_invocation_id) gid: vec3u) {
  let x = gid.x;
  let y = gid.y;
  if (x >= dogP.w || y >= dogP.h) { return; }
  let idx = y * dogP.w + x;
  dogOut[idx] = dogHi[idx] - dogLo[idx];
}

// ---------------------------------------------------------------------------
// 5. detectExtremaNms: 3x3x3 extrema + 5-iter 3D quadratic refinement + Harris edge filter
// ---------------------------------------------------------------------------
// 5. detectExtremaNms: U15, R16, R17, R18, RW19, RW20  [5 storage]
@group(0) @binding(15) var<uniform> extP: ExtremaParams;
@group(0) @binding(16) var<storage, read> dogPrev: array<f32>;
@group(0) @binding(17) var<storage, read> dogCurr: array<f32>;
@group(0) @binding(18) var<storage, read> dogNext: array<f32>;
@group(0) @binding(19) var<storage, read_write> candCount: array<atomic<u32>>;
@group(0) @binding(20) var<storage, read_write> candOut: array<CandKp>;

fn readDog(layer: i32, x: u32, y: u32) -> f32 {
  let idx = y * extP.w + x;
  if (layer == 0) { return dogPrev[idx]; }
  if (layer == 1) { return dogCurr[idx]; }
  return dogNext[idx];
}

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
  var converged = false;
  let maxX = i32(w) - 2;
  let maxY = i32(h) - 2;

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
    if (abs(ox) < 0.5 && abs(oy) < 0.5 && abs(os) < 0.5) {
      refVal = cc + 0.5 * (dx * ox + dy * oy + ds * os);
      converged = true;
      break;
    }
    ix = ix + i32(round(ox));
    iy = iy + i32(round(oy));
    if (ix < 2 || iy < 2 || ix > maxX || iy > maxY) { return; }
  }

  if (!converged || abs(refVal) < extP.contrastThresh) { return; }

  // Edge response rejection (trace^2 / det < (r+1)^2 / r).
  let ux = u32(ix);
  let uy = u32(iy);
  let cc = dogCurr[uy * w + ux];
  let dxx = dogCurr[uy * w + ux + 1u] + dogCurr[uy * w + ux - 1u] - 2.0 * cc;
  let dyy = dogCurr[(uy + 1u) * w + ux] + dogCurr[(uy - 1u) * w + ux] - 2.0 * cc;
  let dxy = 0.25 * (
    dogCurr[(uy + 1u) * w + ux + 1u] - dogCurr[(uy + 1u) * w + ux - 1u] -
    dogCurr[(uy - 1u) * w + ux + 1u] + dogCurr[(uy - 1u) * w + ux - 1u]
  );
  let tr = dxx + dyy;
  let det = dxx * dyy - dxy * dxy;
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

  // 2x circular [0.25, 0.5, 0.25] smoothing (unrolled for strictly uniform barriers).
  if (tid < 36u) {
    let prev = (tid + 35u) % 36u;
    let next = (tid + 1u) % 36u;
    oriSmooth[tid] = 0.25 * oriHist[prev] + 0.5 * oriHist[tid] + 0.25 * oriHist[next];
  }
  workgroupBarrier();
  if (tid < 36u) {
    oriHist[tid] = oriSmooth[tid];
  }
  workgroupBarrier();
  if (tid < 36u) {
    let prev = (tid + 35u) % 36u;
    let next = (tid + 1u) % 36u;
    oriSmooth[tid] = 0.25 * oriHist[prev] + 0.5 * oriHist[tid] + 0.25 * oriHist[next];
  }
  workgroupBarrier();
  if (tid < 36u) {
    oriHist[tid] = oriSmooth[tid];
  }
  workgroupBarrier();

  if (activeCand && tid == 0u) {
    var maxPeak = 0.0;
    for (var b = 0u; b < 36u; b++) {
      maxPeak = max(maxPeak, oriHist[b]);
    }
    if (maxPeak <= 1e-7) { return; }
    let thresh = 0.8 * maxPeak;
    var bestB = 0u;
    var bestV = -1.0;
    var secB = 0u;
    var secV = -1.0;

    for (var b = 0u; b < 36u; b++) {
      let v = oriHist[b];
      let vl = oriHist[(b + 35u) % 36u];
      let vr = oriHist[(b + 1u) % 36u];
      if (v > vl && v > vr && v >= thresh) {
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
      let vl = oriHist[(b + 35u) % 36u];
      let vc = oriHist[b];
      let vr = oriHist[(b + 1u) % 36u];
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
    let span = 2 * rad + 1;
    let totalPix = u32(span * span);
    let baseX = i32(round(kp.xOct));
    let baseY = i32(round(kp.yOct));

    for (var p = tid; p < totalPix; p += 64u) {
      let dy = i32(p / u32(span)) - rad;
      let dx = i32(p % u32(span)) - rad;
      let px = baseX + dx;
      let py = baseY + dy;
      if (px < 1 || py < 1 || px >= w - 1 || py >= h - 1) { continue; }

      let dxf = f32(px) - kp.xOct;
      let dyf = f32(py) - kp.yOct;
      let rRot = (-(dxf * sinT) + dyf * cosT) / histWidth;
      let cRot = (dxf * cosT + dyf * sinT) / histWidth;
      let rBin = rRot + 1.5;
      let cBin = cRot + 1.5;
      if (rBin <= -1.0 || rBin >= 4.0 || cBin <= -1.0 || cBin >= 4.0) { continue; }

      let row = u32(py) * descP.w;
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
    descOutU32[kpIdx * 32u + tid] = packed;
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
  let u = (f32(x) + 0.5) / f32(rszP.dstW);
  let v = (f32(y) + 0.5) / f32(rszP.dstH);
  let c = textureSampleLevel(inputTex, inputSampler, vec2f(u, v), 0.0);
  let a = clamp(c.a, 0.0, 1.0);
  let r = u32(round(clamp(c.r * a, 0.0, 1.0) * 255.0));
  let g = u32(round(clamp(c.g * a, 0.0, 1.0) * 255.0));
  let b = u32(round(clamp(c.b * a, 0.0, 1.0) * 255.0));
  prewarmOutU32[y * rszP.dstW + x] = r | (g << 8u) | (b << 16u) | (255u << 24u);
}
`;const Dt=128,ko=5;function Ao(n,e){const t=Number.isFinite(e)&&e>0?e:1;return(n+.5)/t-.5}const er=3,hr=er+3,Ir=1.6,Co=.5,Io=Math.pow(2,1/er),Bs=6,Yr=16,Wr=16384,Hr=24576,vs=16,Ps=32,wr=32,Mo=new WeakMap;function re(n,e){return{binding:n,visibility:GPUShaderStage.COMPUTE,buffer:{type:e}}}async function It(n,e,t,o){const r=n.createBindGroupLayout({label:`gpuSift:${t}:bgl`,entries:o}),u=n.createPipelineLayout({label:`gpuSift:${t}:pl`,bindGroupLayouts:[r]}),s=await n.createComputePipelineAsync({label:`gpuSift:${t}`,layout:u,compute:{module:e,entryPoint:t}});return{layout:r,pipeline:s}}function Ss(n){const e=Mo.get(n);if(e)return e;const t=(async()=>{n.pushErrorScope("validation"),n.pushErrorScope("out-of-memory");try{const o=n.createShaderModule({label:"gpu-sift-dog",code:xs}),[r,u,s,l,i,a,c,f,d,p]=await Promise.all([It(n,o,"rgbaTexToLuma",[re(0,"uniform"),{binding:1,visibility:GPUShaderStage.COMPUTE,texture:{sampleType:"float"}},{binding:2,visibility:GPUShaderStage.COMPUTE,sampler:{type:"filtering"}},re(3,"storage")]),It(n,o,"rgbaTexToPrewarmRgba",[re(0,"uniform"),{binding:1,visibility:GPUShaderStage.COMPUTE,texture:{sampleType:"float"}},{binding:2,visibility:GPUShaderStage.COMPUTE,sampler:{type:"filtering"}},re(33,"storage")]),It(n,o,"gaussBlurH",[re(4,"uniform"),re(5,"read-only-storage"),re(6,"read-only-storage"),re(7,"storage")]),It(n,o,"gaussBlurV",[re(4,"uniform"),re(5,"read-only-storage"),re(6,"read-only-storage"),re(7,"storage")]),It(n,o,"downsample2x",[re(8,"uniform"),re(9,"read-only-storage"),re(10,"storage")]),It(n,o,"buildDog",[re(11,"uniform"),re(12,"read-only-storage"),re(13,"read-only-storage"),re(14,"storage")]),It(n,o,"detectExtremaNms",[re(15,"uniform"),re(16,"read-only-storage"),re(17,"read-only-storage"),re(18,"read-only-storage"),re(19,"storage"),re(20,"storage")]),It(n,o,"assignOrientations",[re(21,"uniform"),re(22,"read-only-storage"),re(23,"read-only-storage"),re(24,"storage"),re(25,"storage")]),It(n,o,"extractRootSiftU8",[re(26,"uniform"),re(27,"read-only-storage"),re(28,"read-only-storage"),re(29,"storage")]),It(n,o,"sampleKeypointRgb",[re(30,"uniform"),{binding:1,visibility:GPUShaderStage.COMPUTE,texture:{sampleType:"float"}},{binding:2,visibility:GPUShaderStage.COMPUTE,sampler:{type:"filtering"}},re(31,"read-only-storage"),re(32,"storage")])]),g=n.createSampler({magFilter:"linear",minFilter:"linear",addressModeU:"clamp-to-edge",addressModeV:"clamp-to-edge"}),y=await n.popErrorScope(),B=await n.popErrorScope();return y||B?(console.warn?.("[gpuSift] pipeline validation failed:",B?.message??y?.message),null):{rgbaTexToLuma:r,rgbaTexToPrewarmRgba:u,gaussBlurH:s,gaussBlurV:l,downsample2x:i,buildDog:a,detectExtremaNms:c,assignOrientations:f,extractRootSiftU8:d,sampleKeypointRgb:p,sampler:g}}catch(o){return await n.popErrorScope().catch(()=>{}),await n.popErrorScope().catch(()=>{}),console.warn?.("[gpuSift] pipeline init error:",o),null}})();return Mo.set(n,t),t}function Eo(n){const e=Math.min(vs,Math.max(1,Math.ceil(3*n))),t=new Float32Array(e+1),o=1/(2*n*n);let r=1;t[0]=1;for(let s=1;s<=e;s++){const l=Math.exp(-(s*s)*o);t[s]=l,r+=2*l}const u=1/r;for(let s=0;s<=e;s++)t[s]*=u;return{data:t,radius:e}}function ks(n,e,t){const o=Math.max(n,e);if(t>=1200&&o>0&&o<900){const r=Math.min(2,t/o),u=Math.max(1,Math.round(n*r)),s=Math.max(1,Math.round(e*r));return{targetW:u,targetH:s,detectScale:1,scaleX:u/n,scaleY:s/e}}if(t>0&&o>t){const r=t/o,u=Math.max(1,Math.round(n*r)),s=Math.max(1,Math.round(e*r)),l=u/n,i=s/e;return{targetW:u,targetH:s,detectScale:Math.min(l,i),scaleX:l,scaleY:i}}return{targetW:n,targetH:e,detectScale:1,scaleX:1,scaleY:1}}async function As(n){const e=await Ss(n);if(!e)return null;const t=new Float32Array(hr);t[0]=Ir;for(let v=1;v<hr;v++)t[v]=t[v-1]*Io;const o=Math.sqrt(Math.max(1e-6,Ir*Ir-Co*Co)),r=Eo(o),u=Array.from({length:hr-1},(v,b)=>{const h=t[b],A=t[b+1];return Eo(Math.sqrt(Math.max(1e-6,A*A-h*h)))}),s=v=>{const b=n.createBuffer({size:Math.max(16,v.byteLength),usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST});return n.queue.writeBuffer(b,0,v.buffer,v.byteOffset,v.byteLength),b},l=s(r.data),i=u.map(v=>s(v.data)),a=new Uint32Array([0,0,0,0]),c=4,f=v=>{if(v){v.baseLuma.destroy(),v.rszParam.destroy(),v.countStage.destroy(),v.oriCountStage.destroy();for(const b of v.levels){for(const h of b.gauss)h.destroy();for(const h of b.dogs)h.destroy();b.blurTmp.destroy();for(const h of b.blurParams)h.destroy();b.downParam.destroy(),b.dogParam.destroy();for(const h of b.candBufs)h.destroy();for(const h of b.countBufs)h.destroy();for(const h of b.extParams)h.destroy();for(const h of b.oriCountBufs)h.destroy();for(const h of b.oriOutBufs)h.destroy();for(const h of b.oriParams)h.destroy()}}},d=v=>{v.prewarmParam?.destroy(),v.prewarmOutBuf?.destroy(),v.prewarmStage?.destroy(),v.prewarmParam=null,v.prewarmOutBuf=null,v.prewarmStage=null,v.prewarmW=0,v.prewarmH=0},p=(v,b,h)=>{const A=b*h*4;return v.prewarmW===b&&v.prewarmH===h&&v.prewarmParam&&v.prewarmOutBuf&&v.prewarmStage?{paramBuf:v.prewarmParam,outBuf:v.prewarmOutBuf,stageBuf:v.prewarmStage,bytes:A}:(d(v),v.prewarmParam=n.createBuffer({size:16,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST}),v.prewarmOutBuf=n.createBuffer({size:Math.max(16,A),usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC}),v.prewarmStage=n.createBuffer({size:Math.max(16,A),usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST}),v.prewarmW=b,v.prewarmH=h,{paramBuf:v.prewarmParam,outBuf:v.prewarmOutBuf,stageBuf:v.prewarmStage,bytes:A})},g=v=>{v.inputTex?.destroy(),v.inputTex=null,v.texW=0,v.texH=0,f(v.pyramid),v.pyramid=null,d(v),v.dead=!1},y=(v,b,h)=>{if(v.inputTex&&v.texW===b&&v.texH===h)return v.inputTex;v.inputTex?.destroy();const A=n.createTexture({size:[b,h],format:"rgba8unorm",usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST|GPUTextureUsage.RENDER_ATTACHMENT});return v.inputTex=A,v.texW=b,v.texH=h,A},B=(v,b,h)=>{if(v.pyramid&&v.pyramid.targetW===b&&v.pyramid.targetH===h)return v.pyramid;f(v.pyramid),v.pyramid=null;const A=(D,N)=>n.createBuffer({size:Math.max(16,D),usage:N}),C=A(b*h*4,GPUBufferUsage.STORAGE),E=A(16,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST),U=[];let _=b,k=h;for(let D=0;D<Bs&&Math.min(_,k)>=Yr;D++){const N=_*k*4,L=[],j=[],H=[];for(let Bn=0;Bn<hr;Bn++)L.push(A(N,GPUBufferUsage.STORAGE)),H.push(A(16,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST)),Bn>0&&j.push(A(N,GPUBufferUsage.STORAGE));const F=A(N,GPUBufferUsage.STORAGE),z=A(16,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST),Y=A(16,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST),W=[],K=[],X=[],un=[],bn=[],nn=[];for(let Bn=1;Bn<=er;Bn++)W.push(A(Wr*Ps,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC)),K.push(A(16,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC)),X.push(A(48,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST)),un.push(A(16,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC)),bn.push(A(Hr*wr,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC)),nn.push(A(48,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST));U.push({w:_,h:k,octaveScale:1<<D,gauss:L,dogs:j,blurTmp:F,blurParams:H,downParam:z,dogParam:Y,candBufs:W,countBufs:K,extParams:X,oriCountBufs:un,oriOutBufs:bn,oriParams:nn}),_=Math.floor(_/2),k=Math.floor(k/2)}const I=U.length*er,R=A(I*16,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),G=A(I*16,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),q={targetW:b,targetH:h,baseLuma:C,rszParam:E,levels:U,countStage:R,oriCountStage:G};return v.pyramid=q,q};let w=!1;const m=Array.from({length:c},()=>({inputTex:null,texW:0,texH:0,pyramid:null,prewarmW:0,prewarmH:0,prewarmParam:null,prewarmOutBuf:null,prewarmStage:null,dead:!1})),S=[],P=async()=>{const v=m.pop();return v||await new Promise(b=>S.push(b))},T=v=>{if((w||v.dead)&&(g(v),w))return;const b=S.shift();b?b(v):m.push(v)},x=(v,b,h,A)=>{const C=v.levels,E=[];b.setPipeline(e.detectExtremaNms.pipeline);for(let U=0;U<C.length;U++){const _=C[U];for(let k=1;k<=er;k++){const I=k-1,R=_.countBufs[I],G=_.candBufs[I],q=_.extParams[I];n.queue.writeBuffer(R,0,a);const D=new ArrayBuffer(48),N=new Uint32Array(D),L=new Float32Array(D);N[0]=_.w,N[1]=_.h,N[2]=k,N[3]=U,L[4]=h/er,L[5]=A,N[6]=Wr,L[7]=Ir,L[8]=Io,L[9]=_.octaveScale,n.queue.writeBuffer(q,0,D),b.setBindGroup(0,n.createBindGroup({layout:e.detectExtremaNms.layout,entries:[{binding:15,resource:{buffer:q}},{binding:16,resource:{buffer:_.dogs[k-1]}},{binding:17,resource:{buffer:_.dogs[k]}},{binding:18,resource:{buffer:_.dogs[k+1]}},{binding:19,resource:{buffer:R}},{binding:20,resource:{buffer:G}}]})),b.dispatchWorkgroups(Math.ceil(_.w/16),Math.ceil(_.h/16)),E.push({oct:U,scaleIdx:k,candBuf:G,countBuf:R})}}return E},M=async(v,b)=>{const h=v.countStage;await h.mapAsync(GPUMapMode.READ,0,b.length*16);const A=new Uint32Array(h.getMappedRange(0,b.length*16));let C=0;const E=b.map((U,_)=>{const k=Math.min(Wr,A[_*4]);return C+=k,{...U,count:k}});return h.unmap(),{totalCands:C,perSlot:E}},O=async(v,b,h)=>{const A=n.createCommandEncoder(),C=A.beginComputePass(),E=x(v,C,b,h);C.end();for(let U=0;U<E.length;U++)A.copyBufferToBuffer(E[U].countBuf,0,v.countStage,U*16,4);return n.queue.submit([A.finish()]),M(v,E)};return{async detect(v,b){if(w)return null;const h=await P();if(w)return T(h),null;const A=performance.now(),C=v.width,E=v.height;if(C<Yr||E<Yr)return T(h),null;const{targetW:U,targetH:_,detectScale:k,scaleX:I,scaleY:R}=ks(C,E,b.maxImageSize),G=b.contrastThreshold??.01,q=b.edgeThreshold??10,D=Math.min(1e4,Math.max(1,b.maxKeypoints??1e4)),N=Math.min(2,Math.max(1,b.maxOrientations??2)),L=Math.min(Math.floor(D*.4),Math.max(1500,Math.round(U*_*.0022))),j=[];let H=null,F=!1;const z=(Y,W)=>{const K=n.createBuffer({size:Math.max(16,Y),usage:W});return j.push(K),K};try{const Y=y(h,C,E);n.queue.copyExternalImageToTexture({source:v},{texture:Y},[C,E]);const W=B(h,U,_),K=W.levels,X=W.baseLuma,un=W.rszParam;n.queue.writeBuffer(un,0,new Uint32Array([U,_,C,E]));const bn=n.createCommandEncoder(),nn=bn.beginComputePass();nn.setPipeline(e.rgbaTexToLuma.pipeline),nn.setBindGroup(0,n.createBindGroup({layout:e.rgbaTexToLuma.layout,entries:[{binding:0,resource:{buffer:un}},{binding:1,resource:Y.createView()},{binding:2,resource:e.sampler},{binding:3,resource:{buffer:X}}]})),nn.dispatchWorkgroups(Math.ceil(U/16),Math.ceil(_/16));const Bn=b.prewarmTarget,Mn=Bn?Math.round(Bn.targetWidth):0,Pn=Bn?Math.round(Bn.targetHeight):0,te=Mn>=2&&Pn>=2;let dn=0,$=null,rn=null;if(te){const en=p(h,Mn,Pn);dn=en.bytes,n.queue.writeBuffer(en.paramBuf,0,new Uint32Array([Mn,Pn,C,E])),$=en.outBuf,rn=en.stageBuf,nn.setPipeline(e.rgbaTexToPrewarmRgba.pipeline),nn.setBindGroup(0,n.createBindGroup({layout:e.rgbaTexToPrewarmRgba.layout,entries:[{binding:0,resource:{buffer:en.paramBuf}},{binding:1,resource:Y.createView()},{binding:2,resource:e.sampler},{binding:33,resource:{buffer:$}}]})),nn.dispatchWorkgroups(Math.ceil(Mn/16),Math.ceil(Pn/16))}const wn=(en,Cn,me,Ln,$n,be)=>{const ve=en.blurTmp,Pe=en.blurParams[Cn];n.queue.writeBuffer(Pe,0,new Uint32Array([en.w,en.h,be,0])),nn.setPipeline(e.gaussBlurH.pipeline),nn.setBindGroup(0,n.createBindGroup({layout:e.gaussBlurH.layout,entries:[{binding:4,resource:{buffer:Pe}},{binding:5,resource:{buffer:me}},{binding:6,resource:{buffer:$n}},{binding:7,resource:{buffer:ve}}]})),nn.dispatchWorkgroups(Math.ceil(en.w/16),Math.ceil(en.h/16)),nn.setPipeline(e.gaussBlurV.pipeline),nn.setBindGroup(0,n.createBindGroup({layout:e.gaussBlurV.layout,entries:[{binding:4,resource:{buffer:Pe}},{binding:5,resource:{buffer:ve}},{binding:6,resource:{buffer:$n}},{binding:7,resource:{buffer:Ln}}]})),nn.dispatchWorkgroups(Math.ceil(en.w/16),Math.ceil(en.h/16))};let cn=null,Tn=0,In=0;for(let en=0;en<K.length;en++){const Cn=K[en],me=Cn.gauss[0];en===0?wn(Cn,0,X,me,l,r.radius):(n.queue.writeBuffer(Cn.downParam,0,new Uint32Array([Cn.w,Cn.h,Tn,In])),nn.setPipeline(e.downsample2x.pipeline),nn.setBindGroup(0,n.createBindGroup({layout:e.downsample2x.layout,entries:[{binding:8,resource:{buffer:Cn.downParam}},{binding:9,resource:{buffer:cn}},{binding:10,resource:{buffer:me}}]})),nn.dispatchWorkgroups(Math.ceil(Cn.w/16),Math.ceil(Cn.h/16))),n.queue.writeBuffer(Cn.dogParam,0,new Uint32Array([Cn.w,Cn.h,0,0]));for(let Ln=1;Ln<hr;Ln++){const $n=Cn.gauss[Ln];wn(Cn,Ln,Cn.gauss[Ln-1],$n,i[Ln-1],u[Ln-1].radius);const be=Cn.dogs[Ln-1];nn.setPipeline(e.buildDog.pipeline),nn.setBindGroup(0,n.createBindGroup({layout:e.buildDog.layout,entries:[{binding:11,resource:{buffer:Cn.dogParam}},{binding:12,resource:{buffer:Cn.gauss[Ln-1]}},{binding:13,resource:{buffer:$n}},{binding:14,resource:{buffer:be}}]})),nn.dispatchWorkgroups(Math.ceil(Cn.w/16),Math.ceil(Cn.h/16))}cn=Cn.gauss[er],Tn=Cn.w,In=Cn.h}const pn=x(W,nn,G,q);nn.end();for(let en=0;en<pn.length;en++)bn.copyBufferToBuffer(pn[en].countBuf,0,W.countStage,en*16,4);te&&$&&rn&&bn.copyBufferToBuffer($,0,rn,0,dn),n.queue.submit([bn.finish()]);let Z,kn;if(te&&rn){const en=rn.mapAsync(GPUMapMode.READ,0,dn).then(()=>{const Cn=new Uint8Array(new ArrayBuffer(dn));return Cn.set(new Uint8Array(rn.getMappedRange(0,dn))),rn.unmap(),Cn});[kn,Z]=await Promise.all([M(W,pn),en])}else kn=await M(W,pn);const oe=Z?{prewarmRgba:Z,prewarmWidth:Mn,prewarmHeight:Pn}:{};if(b.faintRetry!==!1&&kn.totalCands<L){const en=await O(W,G*.5,q);en.totalCands>kn.totalCands&&(kn=en)}const Kn=[],qe=n.createCommandEncoder(),Ve=qe.beginComputePass();Ve.setPipeline(e.assignOrientations.pipeline);for(const en of kn.perSlot){if(en.count===0)continue;const Cn=K[en.oct],me=en.scaleIdx-1,Ln=Cn.oriCountBufs[me],$n=Cn.oriOutBufs[me],be=Cn.oriParams[me];n.queue.writeBuffer(Ln,0,a);const ve=new ArrayBuffer(48),Pe=new Uint32Array(ve),ht=new Float32Array(ve);Pe[0]=Cn.w,Pe[1]=Cn.h,Pe[2]=en.count,Pe[3]=Hr,Pe[4]=en.oct,Pe[5]=en.scaleIdx,Pe[6]=N,ht[7]=Cn.octaveScale,ht[8]=U,ht[9]=_,n.queue.writeBuffer(be,0,ve),Ve.setBindGroup(0,n.createBindGroup({layout:e.assignOrientations.layout,entries:[{binding:21,resource:{buffer:be}},{binding:22,resource:{buffer:Cn.gauss[en.scaleIdx]}},{binding:23,resource:{buffer:en.candBuf}},{binding:24,resource:{buffer:Ln}},{binding:25,resource:{buffer:$n}}]})),Ve.dispatchWorkgroups(en.count),Kn.push({oct:en.oct,scaleIdx:en.scaleIdx,outBuf:$n,countBuf:Ln})}if(Ve.end(),Kn.length===0){const en=n.createBuffer({size:16,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC});return{width:C,height:E,detectScale:k,count:0,xyScaleRespAngle:new Float32Array(0),rgb:new Uint8Array(0),descriptorsU8:new Uint8Array(0),descU32Buf:en,...oe,ms:performance.now()-A}}const Ee=W.oriCountStage;for(let en=0;en<Kn.length;en++)qe.copyBufferToBuffer(Kn[en].countBuf,0,Ee,en*16,4);n.queue.submit([qe.finish()]),await Ee.mapAsync(GPUMapMode.READ,0,Kn.length*16);const _e=new Uint32Array(Ee.getMappedRange(0,Kn.length*16)),An=Kn.map((en,Cn)=>Math.min(Hr,_e[Cn*4]));Ee.unmap();const vn=An.reduce((en,Cn)=>en+Cn,0);if(vn===0){const en=n.createBuffer({size:16,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC});return{width:C,height:E,detectScale:k,count:0,xyScaleRespAngle:new Float32Array(0),rgb:new Uint8Array(0),descriptorsU8:new Uint8Array(0),descU32Buf:en,...oe,ms:performance.now()-A}}const ce=Math.max(16,vn*wr),Xn=z(ce,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),Zn=n.createCommandEncoder(),qn=new Int32Array(Kn.length);let ae=0;for(let en=0;en<Kn.length;en++){const Cn=An[en];if(qn[en]=ae,Cn===0)continue;const me=Cn*wr;Zn.copyBufferToBuffer(Kn[en].outBuf,0,Xn,ae,me),ae+=me}n.queue.submit([Zn.finish()]),await Xn.mapAsync(GPUMapMode.READ,0,vn*wr);const ue=new Float32Array(vn*8);ue.set(new Float32Array(Xn.getMappedRange(0,vn*wr))),Xn.unmap();const at=new Int32Array(vn);let ke=0;for(let en=0;en<Kn.length;en++){const Cn=An[en];Cn!==0&&(at.fill(en,ke,ke+Cn),ke+=Cn)}const pe=new Int32Array(vn);for(let en=0;en<vn;en++)pe[en]=en;pe.sort((en,Cn)=>{const me=en*8,Ln=Cn*8,$n=ue[Ln+3]-ue[me+3];if($n!==0)return $n;const be=ue[me+4]-ue[Ln+4];if(be!==0)return be;const ve=ue[me+5]-ue[Ln+5];if(ve!==0)return ve;const Pe=ue[me+6]-ue[Ln+6];return Pe!==0?Pe:ue[me+7]-ue[Ln+7]});const Be=Math.min(vn,D),De=new Map;for(let en=0;en<Be;en++){const Cn=pe[en],me=at[Cn];let Ln=De.get(me);Ln||(Ln=[],De.set(me,Ln)),Ln.push(Cn)}const yt=Math.max(16,Be*Dt);H=n.createBuffer({size:yt,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST});const Ye=new Float32Array(Be*ko),Xe=new Float32Array(Be*2),Tt=Math.sqrt(I*R),lt=n.createCommandEncoder(),Ie=lt.beginComputePass();Ie.setPipeline(e.extractRootSiftU8.pipeline);const Ut=[];let ft=0;for(const[en,Cn]of De){const me=Kn[en],Ln=K[me.oct],$n=Cn.length,be=new Float32Array($n*8);for(let st=0;st<$n;st++){const wt=Cn[st]*8;be.set(ue.subarray(wt,wt+8),st*8);const V=ft+st,on=V*ko,mn=Ao(ue[wt+4],I),Un=Ao(ue[wt+5],R);Ye[on]=mn,Ye[on+1]=Un,Ye[on+2]=ue[wt+6]/Tt,Ye[on+3]=ue[wt+3],Ye[on+4]=ue[wt+7],Xe[V*2]=mn,Xe[V*2+1]=Un}const ve=z(be.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST);n.queue.writeBuffer(ve,0,be);const Pe=z($n*Dt,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),ht=z(32,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST);n.queue.writeBuffer(ht,0,new Uint32Array([Ln.w,Ln.h,$n,me.oct,me.scaleIdx,0,0,0])),Ie.setBindGroup(0,n.createBindGroup({layout:e.extractRootSiftU8.layout,entries:[{binding:26,resource:{buffer:ht}},{binding:27,resource:{buffer:Ln.gauss[me.scaleIdx]}},{binding:28,resource:{buffer:ve}},{binding:29,resource:{buffer:Pe}}]})),Ie.dispatchWorkgroups($n),Ut.push({src:Pe,dstOffset:ft*Dt,bytes:$n*Dt}),ft+=$n}const ze=z(16,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST);n.queue.writeBuffer(ze,0,new Uint32Array([Be,C,E,0]));const ge=z(Xe.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST);n.queue.writeBuffer(ge,0,Xe);const Ke=Be*4,Rt=z(Ke,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),Ze=z(Ke,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST);Ie.setPipeline(e.sampleKeypointRgb.pipeline),Ie.setBindGroup(0,n.createBindGroup({layout:e.sampleKeypointRgb.layout,entries:[{binding:30,resource:{buffer:ze}},{binding:1,resource:Y.createView()},{binding:2,resource:e.sampler},{binding:31,resource:{buffer:ge}},{binding:32,resource:{buffer:Rt}}]})),Ie.dispatchWorkgroups(Math.ceil(Be/64)),Ie.end();for(const en of Ut)lt.copyBufferToBuffer(en.src,0,H,en.dstOffset,en.bytes);lt.copyBufferToBuffer(Rt,0,Ze,0,Ke);const je=z(Be*Dt,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST);lt.copyBufferToBuffer(H,0,je,0,Be*Dt),n.queue.submit([lt.finish()]),await Promise.all([je.mapAsync(GPUMapMode.READ,0,Be*Dt),Ze.mapAsync(GPUMapMode.READ,0,Ke)]);const Qt=new Uint8Array(Be*Dt);Qt.set(new Uint8Array(je.getMappedRange(0,Be*Dt))),je.unmap();const nr=new Uint32Array(Ze.getMappedRange(0,Ke)),bt=new Uint8Array(Be*3);for(let en=0;en<Be;en++){const Cn=nr[en];bt[en*3]=Cn&255,bt[en*3+1]=Cn>>>8&255,bt[en*3+2]=Cn>>>16&255}return Ze.unmap(),F=!0,{width:C,height:E,detectScale:k,count:Be,xyScaleRespAngle:Ye,rgb:bt,descriptorsU8:Qt,descU32Buf:H,...oe,ms:performance.now()-A}}catch(Y){return h.dead=!0,console.warn?.("[gpuSift] detection failed:",Y),null}finally{F||H?.destroy();for(const Y of j)Y.destroy();T(h)}},dispose(){w=!0,l.destroy();for(const v of i)v.destroy();for(;m.length>0;)g(m.pop())}}}var Cs=`// WebGPU VLAD encoding (packed u8 RootSIFT descriptors) and top-K cosine similarity.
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
    // Preload 128-dim packed descriptor into private registers once.
    var descLocal: array<u32, 32>;
    for (var d4: u32 = 0u; d4 < 32u; d4 = d4 + 1u) {
      descLocal[d4] = descPacked[od4 + d4];
    }
    for (var w: u32 = 0u; w < params.words; w = w + 1u) {
      let oc4 = w * 32u;
      var dotSum: f32 = 0.0;
      for (var d4: u32 = 0u; d4 < 32u; d4 = d4 + 1u) {
        let x = unpackU8Vec4(descLocal[d4]);
        dotSum = dotSum + dot(x, cbScaled[oc4 + d4]);
      }
      let dist = wordNorms[w] - 2.0 * dotSum;
      if (w == 0u || dist < bestD) {
        bestD = dist;
        best = w;
      }
    }
    let wordAccumBase = imgIdx * params.words * dim + best * dim;
    let bestCbBase = best * 32u;
    for (var d4: u32 = 0u; d4 < 32u; d4 = d4 + 1u) {
      let x = unpackU8Vec4(descLocal[d4]);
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

// ── Entry point 3: topKCosine ────────────────────────────────────────────────
// Dispatch: (ceil(n / 64), 1, 1) — one thread per query image, k <= 64.
// All lanes in a workgroup read the same candidate vector element per iteration
// (uniform L1/broadcast load) with zero workgroup barriers.
@group(0) @binding(8) var<uniform> tkParams: TopKParams;
@group(0) @binding(9) var<storage, read> vectors: array<vec4<f32>>;
@group(0) @binding(10) var<storage, read_write> topKIndex: array<i32>;
@group(0) @binding(11) var<storage, read_write> topKScore: array<f32>;

@compute @workgroup_size(64)
fn topKCosine(
  @builtin(global_invocation_id) gid: vec3<u32>,
) {
  let i = gid.x;
  let n = tkParams.n;
  let dim4 = tkParams.dim4;
  let k = tkParams.k;
  if (i >= n) {
    return;
  }
  let baseI = i * dim4;

  var bestI: array<i32, 64>;
  var bestS: array<f32, 64>;
  var have: u32 = 0u;

  for (var j: u32 = 0u; j < n; j = j + 1u) {
    if (j == i) {
      continue;
    }
    let baseJ = j * dim4;
    var dotSum: f32 = 0.0;
    for (var d: u32 = 0u; d < dim4; d = d + 1u) {
      dotSum = dotSum + dot(vectors[baseI + d], vectors[baseJ + d]);
    }

    if (have < k || dotSum > bestS[k - 1u]) {
      var p: u32 = select(k - 1u, have, have < k);
      if (have < k) {
        have = have + 1u;
      }
      while (p > 0u && bestS[p - 1u] < dotSum) {
        bestS[p] = bestS[p - 1u];
        bestI[p] = bestI[p - 1u];
        p = p - 1u;
      }
      bestS[p] = dotSum;
      bestI[p] = i32(j);
    }
  }

  let outBase = i * k;
  let qNaN = bitcast<f32>(0x7fc00000u | (i & 0u));
  for (var q: u32 = 0u; q < k; q = q + 1u) {
    if (q < have) {
      topKIndex[outBase + q] = bestI[q];
      topKScore[outBase + q] = bestS[q];
    } else {
      topKIndex[outBase + q] = -1;
      topKScore[outBase + q] = qNaN;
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

// Fixed-point scale for centroid sum accumulation into atomic<i32>.
// Each scaled component is clamped to [-65536, 65536] so <= 25,000 samples
// (and RootSIFT values in [0, 1] up to 65,536 samples) cannot overflow i32.
const KM_SCALE: f32 = 1024.0;
const KM_CLAMP: f32 = 65536.0;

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
`;const eo=4e3,Is=8;function Ms(n=1){let e=n>>>0;return()=>{e=e+1831565813>>>0;let t=e;return t=Math.imul(t^t>>>15,t|1),t^=t+Math.imul(t^t>>>7,t|61),((t^t>>>14)>>>0)/4294967296}}function Es(n,e,t,o=1){const r=e>0?Math.floor(n.length/e):0,u=Math.max(1,Math.min(t,r)),s=new Float32Array(u*e);if(r===0)return{codebook:s,words:0,sampleCount:0};const l=Ms(o),i=new Float64Array(r),a=new Float64Array(r),c=e&-4;for(let g=0;g<r;g++){const y=g*e;let B=0,w=0,m=0,S=0,P=0;for(;P<c;P+=4){const x=n[y+P],M=n[y+P+1],O=n[y+P+2],v=n[y+P+3];B+=x*x,w+=M*M,m+=O*O,S+=v*v}let T=B+w+(m+S);for(;P<e;P++){const x=n[y+P];T+=x*x}a[g]=T}const f=Math.min(r-1,Math.floor(l()*r)),d=f*e;for(let g=0;g<e;g++)s[g]=n[d+g];const p=a[f];for(let g=0;g<r;g++){const y=g*e;let B=0,w=0,m=0,S=0,P=0;for(;P<c;P+=4)B+=n[y+P]*s[P],w+=n[y+P+1]*s[P+1],m+=n[y+P+2]*s[P+2],S+=n[y+P+3]*s[P+3];let T=B+w+(m+S);for(;P<e;P++)T+=n[y+P]*s[P];const x=a[g]+p-2*T;i[g]=x>0?x:0}for(let g=1;g<u;g++){let y=0;for(let P=0;P<r;P++)y+=i[P];let B=r-1;if(y>0){let P=l()*y;for(let T=0;T<r;T++)if(P-=i[T],P<=0){B=T;break}}else B=Math.min(r-1,Math.floor(l()*r));const w=B*e,m=g*e;for(let P=0;P<e;P++)s[m+P]=n[w+P];const S=a[B];for(let P=0;P<r;P++){const T=P*e;let x=0,M=0,O=0,v=0,b=0;for(;b<c;b+=4)x+=n[T+b]*s[m+b],M+=n[T+b+1]*s[m+b+1],O+=n[T+b+2]*s[m+b+2],v+=n[T+b+3]*s[m+b+3];let h=x+M+(O+v);for(;b<e;b++)h+=n[T+b]*s[m+b];const A=a[P]+S-2*h,C=A>0?A:0;C<i[P]&&(i[P]=C)}}return{codebook:s,words:u,sampleCount:r}}function _s(n,e,t,o){const r=e*t,u=new Float64Array(r),s=new Int32Array(e);let l=0;for(let a=0;a<n.length;a++){const c=n[a];l+=c.changed;for(let f=0;f<e;f++)s[f]+=c.counts[f];for(let f=0;f<r;f++)u[f]+=c.sums[f]}const i=[];if(l===0)return{changed:0,emptyWords:i};for(let a=0;a<e;a++)if(s[a]>0){const c=a*t,f=s[a];for(let d=0;d<t;d++)o[c+d]=u[c+d]/f}else i.push(a);return{changed:l,emptyWords:i}}function Ur(n,e,t,o=-1){const r=t*e,u=new Float32Array(r);for(let l=0;l<r;l++)u[l]=n[l]*ra;const s=new Float64Array(t);for(let l=0;l<t;l++){const i=l*e;let a=0;for(let c=0;c<e;c++){const f=u[i+c];a+=f*f}s[l]=a}return{id:o,codebook:n,dim:e,words:t,cbScaled:u,norms:s}}function _o(n,e,t,o,r){const u=e>0?Math.floor(n.length/e):0,s=o*e;if(u===0||o===0||e<=0)return new Float32Array(s);const l=r&&r.dim===e&&r.words===o?r:Ur(t,e,o),{cbScaled:i,norms:a}=l,c=new Float64Array(s),f=Math.min(u,eo),d=u/f,p=e&-4;for(let B=0;B<f;B++){const m=(f===u?B:Math.min(u-1,Math.floor(B*d)))*e;let S=0,P=1/0;for(let x=0;x<o;x++){const M=x*e;let O=0,v=0,b=0,h=0,A=0;for(;A<p;A+=4)O+=n[m+A]*i[M+A],v+=n[m+A+1]*i[M+A+1],b+=n[m+A+2]*i[M+A+2],h+=n[m+A+3]*i[M+A+3];let C=O+v+(b+h);for(;A<e;A++)C+=n[m+A]*i[M+A];const E=a[x]-2*C;E<P&&(P=E,S=x)}const T=S*e;for(let x=0;x<e;x++)c[T+x]+=n[m+x]-i[T+x]}const g=new Float32Array(s);let y=0;for(let B=0;B<o;B++){const w=B*e;let m=0;for(let P=0;P<e;P++)m+=c[w+P]*c[w+P];if(!(m>0))continue;const S=1/Math.sqrt(m);for(let P=0;P<e;P++){const T=c[w+P]*S,x=Math.sign(T)*Math.sqrt(Math.abs(T));g[w+P]=x,y+=x*x}}if(y>0){const B=1/Math.sqrt(y);for(let w=0;w<s;w++)g[w]*=B}return g}function Os(n,e,t,o){const r=Math.max(0,Math.floor(o)),u=t>0?Math.min(Math.max(0,Math.floor(e)),Math.floor(n.length/t)):0;if(u===0||r===0)return{index:new Int32Array(0),score:new Float32Array(0),k:r};const s=u*r,l=new Int32Array(s).fill(-1),i=new Float32Array(s).fill(NaN);if(u===1)return{index:l,score:i,k:r};const a=new Int32Array(s),c=new Float64Array(s),f=new Int32Array(u),d=(g,y,B)=>{const w=f[g],m=g*r;if(w===r&&!(B>c[m+r-1]))return;let S=w<r?w:r-1;for(w<r&&(f[g]=w+1);S>0&&c[m+S-1]<B;)c[m+S]=c[m+S-1],a[m+S]=a[m+S-1],S--;c[m+S]=B,a[m+S]=y},p=t&-4;for(let g=0;g<u;g++){const y=g*t;for(let B=g+1;B<u;B++){const w=B*t;let m=0,S=0,P=0,T=0,x=0;for(;x<p;x+=4)m+=n[y+x]*n[w+x],S+=n[y+x+1]*n[w+x+1],P+=n[y+x+2]*n[w+x+2],T+=n[y+x+3]*n[w+x+3];let M=m+S+(P+T);for(;x<t;x++)M+=n[y+x]*n[w+x];d(g,B,M),d(B,g,M)}}for(let g=0;g<u;g++){const y=g*r,B=f[g];for(let w=0;w<B;w++)l[y+w]=a[y+w],i[y+w]=c[y+w]}return{index:l,score:i,k:r}}const Ts=64,Us=65536,Rs=1/1024,Fs=1e-10,Se=16,Kr=64*1024*1024,Mr=64,Gs=1024;function Oo(n,e){return Math.ceil(n/e)*e}function Ds(n,e){if(n<=0||e<=0)return{index:new Int32Array(0),score:new Float32Array(0),k:e};const t=n*e;return{index:new Int32Array(t).fill(-1),score:new Float32Array(t).fill(NaN),k:e}}function Ns(n){if(!n||typeof n.createShaderModule!="function"||typeof n.createComputePipeline!="function"||typeof n.createBuffer!="function")return null;const e=n.limits;if(typeof e?.maxComputeWorkgroupStorageSize=="number"&&e.maxComputeWorkgroupStorageSize<Gs)return null;let t,o,r,u;try{const O=n.createShaderModule({code:Cs});t=n.createComputePipeline({layout:"auto",compute:{module:O,entryPoint:"assignAndAccumVlad"}}),o=n.createComputePipeline({layout:"auto",compute:{module:O,entryPoint:"normalizeVlad"}}),r=n.createComputePipeline({layout:"auto",compute:{module:O,entryPoint:"topKCosine"}}),u=n.createComputePipeline({layout:"auto",compute:{module:O,entryPoint:"kmeansAssignAccum"}})}catch{return null}const s=Math.min(e?.maxStorageBufferBindingSize??Kr,e?.maxBufferSize??Kr),l=e?.maxComputeWorkgroupsPerDimension??65535,i=Math.max(Se,Math.min(Kr,s)),a=Math.max(256,e?.minStorageBufferOffsetAlignment??256);let c=!1,f=Promise.resolve(),d=null;const p=O=>{const v=f.then(()=>{if(c)throw new Error("GpuVladRunner has been disposed.");return O()});return f=v.then(()=>{},()=>{}),v},g=()=>{d&&(d.cbBuf.destroy(),d.normBuf.destroy(),d=null)},y=(O,v,b)=>{if(d&&d.codebook===O&&d.dim===v&&d.words===b)return d;g();const h=Ur(O,v,b),A=new Float32Array(b);for(let U=0;U<b;U++)A[U]=h.norms[U];const C=n.createBuffer({size:Math.max(Se,h.cbScaled.byteLength),usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST}),E=n.createBuffer({size:Math.max(Se,A.byteLength),usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST});return n.queue.writeBuffer(C,0,h.cbScaled.buffer,h.cbScaled.byteOffset,h.cbScaled.byteLength),n.queue.writeBuffer(E,0,A.buffer,A.byteOffset,A.byteLength),d={codebook:O,dim:v,words:b,cbBuf:C,normBuf:E},d},B=(O,v,b,h)=>{const A=Math.max(0,h*b),C=new Float32Array(O.length*A);if(A===0||O.length===0)return C;const E=Ur(v,b,h);for(let U=0;U<O.length;U++){const _=_o(O[U],b,v,h,E);C.set(_,U*A)}return C},w=async(O,v,b,h,A)=>{const C=O.length,E=b>>>2,U=h*b;let _=0,k=0;const I=new Uint32Array(C*4);for(let F=0;F<C;F++){const z=O[F],Y=z.totalRows*b;I[F*4+0]=_>>>2,I[F*4+1]=z.totalRows,I[F*4+2]=z.useRows,I[F*4+3]=0,_+=Y,z.useRows>k&&(k=z.useRows)}const R=C*U*4;if(k===0)return;const G=GPUBufferUsage,q=n.createBuffer({size:16,usage:G.UNIFORM|G.COPY_DST}),D=n.createBuffer({size:Math.max(Se,I.byteLength),usage:G.STORAGE|G.COPY_DST}),N=n.createBuffer({size:Math.max(Se,_),usage:G.STORAGE|G.COPY_DST}),L=n.createBuffer({size:Math.max(Se,R),usage:G.STORAGE|G.COPY_DST}),j=n.createBuffer({size:Math.max(Se,R),usage:G.STORAGE|G.COPY_SRC}),H=n.createBuffer({size:Math.max(Se,R),usage:G.COPY_DST|G.MAP_READ});try{const F=new Uint32Array([C,E,h,0]);n.queue.writeBuffer(q,0,F),n.queue.writeBuffer(D,0,I);let z=0;for(let un=0;un<C;un++){const bn=O[un],nn=bn.totalRows*b;nn>0&&(n.queue.writeBuffer(N,z,bn.desc.buffer,bn.desc.byteOffset,nn),z+=nn)}const Y=n.createBindGroup({layout:t.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:q}},{binding:1,resource:{buffer:D}},{binding:2,resource:{buffer:N}},{binding:3,resource:{buffer:v.cbBuf}},{binding:4,resource:{buffer:v.normBuf}},{binding:5,resource:{buffer:L}}]}),W=n.createBindGroup({layout:o.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:q}},{binding:6,resource:{buffer:L}},{binding:7,resource:{buffer:j}}]}),K=n.createCommandEncoder();K.clearBuffer(L,0,R);const X=K.beginComputePass();X.setPipeline(t),X.setBindGroup(0,Y),X.dispatchWorkgroups(Math.ceil(k/Mr),C,1),X.setPipeline(o),X.setBindGroup(0,W),X.dispatchWorkgroups(C,1,1),X.end(),K.copyBufferToBuffer(j,0,H,0,R),n.queue.submit([K.finish()]),await H.mapAsync(GPUMapMode.READ,0,R);try{const un=new Float32Array(H.getMappedRange(0,R));for(let bn=0;bn<C;bn++){const nn=bn*U;A.set(un.subarray(nn,nn+U),O[bn].index*U)}}finally{H.unmap()}}finally{q.destroy(),D.destroy(),N.destroy(),L.destroy(),j.destroy(),H.destroy()}},m=async(O,v,b,h)=>{if(c)throw new Error("GpuVladRunner has been disposed.");const A=Math.max(0,h*b),C=new Float32Array(O.length*A);if(O.length===0||A===0)return C;const E=h*b*4,U=h*4;if(b<=0||(b&3)!==0||h<=0||v.length<h*b||E>s||U>s||A*4>s)return B(O,v,b,h);const _=y(v,b,h),k=Math.max(1,Math.floor(i/(A*4))),I=Math.min(k,l);let R=[],G=0;const q=[],D=async()=>{if(R.length===0)return;const N=R;R=[],G=0,await w(N,_,b,h,C)};for(let N=0;N<O.length;N++){const L=O[N],j=Math.floor(L.length/b),H=Math.min(j,eo),F=j*b;if(F>i){q.push({index:N,desc:L,totalRows:j,useRows:H});continue}R.length>0&&(R.length>=I||G+F>i)&&await D(),R.push({index:N,desc:L,totalRows:j,useRows:H}),G+=F}if(await D(),q.length>0){const N=Ur(v,b,h);for(const L of q){const j=_o(L.desc,b,v,h,N);C.set(j,L.index*A)}}return C},S=async(O,v,b,h,A,C,E)=>{const U=GPUBufferUsage,_=O.length,k=_*a,I=_*C,R=n.createBuffer({size:Math.max(Se,k),usage:U.STORAGE|U.COPY_DST}),G=n.createBuffer({size:Math.max(Se,I),usage:U.STORAGE|U.COPY_DST}),q=n.createBuffer({size:Math.max(Se,I),usage:U.STORAGE|U.COPY_SRC}),D=n.createBuffer({size:Math.max(Se,I),usage:U.COPY_DST|U.MAP_READ});try{const N=new Uint32Array(k>>>2),L=a>>>2;for(let F=0;F<_;F++){const z=F*L;N[z+0]=0,N[z+1]=O[F].totalRows,N[z+2]=O[F].useRows,N[z+3]=0}n.queue.writeBuffer(R,0,N);const j=n.createCommandEncoder();j.clearBuffer(G,0,I);const H=j.beginComputePass();H.setPipeline(t);for(let F=0;F<_;F++){const z=O[F],Y=n.createBindGroup({layout:t.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:v}},{binding:1,resource:{buffer:R,offset:F*a,size:16}},{binding:2,resource:{buffer:z.descBuf}},{binding:3,resource:{buffer:b.cbBuf}},{binding:4,resource:{buffer:b.normBuf}},{binding:5,resource:{buffer:G,offset:F*C,size:A}}]});H.setBindGroup(0,Y),H.dispatchWorkgroups(Math.ceil(z.useRows/Mr),1,1)}H.setPipeline(o);for(let F=0;F<_;F++){const z=n.createBindGroup({layout:o.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:v}},{binding:6,resource:{buffer:G,offset:F*C,size:A}},{binding:7,resource:{buffer:q,offset:F*C,size:A}}]});H.setBindGroup(0,z),H.dispatchWorkgroups(1,1,1)}H.end(),j.copyBufferToBuffer(q,0,D,0,I),n.queue.submit([j.finish()]),await D.mapAsync(GPUMapMode.READ,0,I);try{const F=new Float32Array(D.getMappedRange(0,I)),z=C>>>2;for(let Y=0;Y<_;Y++){const W=Y*z;E[O[Y].index]=F.slice(W,W+h)}}finally{D.unmap()}}finally{R.destroy(),G.destroy(),q.destroy(),D.destroy()}},P=async(O,v,b,h)=>{if(c)throw new Error("GpuVladRunner has been disposed.");const A=new Array(O.length).fill(null);if(O.length===0)return A;const C=Math.max(0,h*b),E=C*4,U=h*b*4,_=h*4;if(b<=0||(b&3)!==0||h<=0||C===0||v.length<C||U>s||_>s||E>s)return A;const k=[];for(let L=0;L<O.length;L++){const j=O[L];if(!j||!j.isU8||!j.descBuf)continue;const H=Math.floor(j.count);H<=0||H*b>s||k.push({index:L,descBuf:j.descBuf,totalRows:H,useRows:Math.min(H,eo)})}if(k.length===0)return A;const I=y(v,b,h),R=b>>>2,G=Oo(Math.max(Se,E),a),q=Math.max(1,Math.floor(i/G)),D=Math.min(q,l),N=n.createBuffer({size:16,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});try{n.queue.writeBuffer(N,0,new Uint32Array([1,R,h,0]));for(let L=0;L<k.length;L+=D){const j=k.slice(L,L+D);await S(j,N,I,C,E,G,A)}}finally{N.destroy()}return A},T=async(O,v,b,h)=>{if(c)throw new Error("GpuVladRunner has been disposed.");const A=Math.max(0,Math.floor(h)),C=b>0?Math.min(Math.max(0,Math.floor(v)),Math.floor(O.length/b)):0;if(C===0||A===0||C===1)return Ds(C,A);const E=C*b*4,U=Oo(C*A*4,4),_=Math.ceil(C/Mr);if(A>Ts||(b&3)!==0||E>s||U>s||_>l)return Os(O,C,b,A);const k=b>>>2,I=GPUBufferUsage,R=n.createBuffer({size:16,usage:I.UNIFORM|I.COPY_DST}),G=n.createBuffer({size:Math.max(Se,E),usage:I.STORAGE|I.COPY_DST}),q=n.createBuffer({size:Math.max(Se,U),usage:I.STORAGE|I.COPY_SRC}),D=n.createBuffer({size:Math.max(Se,U),usage:I.STORAGE|I.COPY_SRC}),N=n.createBuffer({size:Math.max(Se,U),usage:I.COPY_DST|I.MAP_READ}),L=n.createBuffer({size:Math.max(Se,U),usage:I.COPY_DST|I.MAP_READ});try{const j=new Uint32Array([C,k,A,0]);n.queue.writeBuffer(R,0,j),n.queue.writeBuffer(G,0,O.buffer,O.byteOffset,E);const H=n.createBindGroup({layout:r.getBindGroupLayout(0),entries:[{binding:8,resource:{buffer:R}},{binding:9,resource:{buffer:G}},{binding:10,resource:{buffer:q}},{binding:11,resource:{buffer:D}}]}),F=n.createCommandEncoder(),z=F.beginComputePass();z.setPipeline(r),z.setBindGroup(0,H),z.dispatchWorkgroups(_,1,1),z.end(),F.copyBufferToBuffer(q,0,N,0,U),F.copyBufferToBuffer(D,0,L,0,U),n.queue.submit([F.finish()]),await Promise.all([N.mapAsync(GPUMapMode.READ,0,U),L.mapAsync(GPUMapMode.READ,0,U)]);const Y=C*A;let W,K;try{W=new Int32Array(new Int32Array(N.getMappedRange(0,U)).subarray(0,Y)),K=new Float32Array(new Float32Array(L.getMappedRange(0,U)).subarray(0,Y))}finally{N.unmap(),L.unmap()}return{index:W,score:K,k:A}}finally{R.destroy(),G.destroy(),q.destroy(),D.destroy(),N.destroy(),L.destroy()}},x=(O,v,b,h,A,C,E)=>{let U=0,_=-1;const k=b&-4;for(let I=0;I<v;I++){if(E.has(I))continue;const R=I*b;let G=1/0;for(let q=0;q<A;q++){if(C.has(q))continue;const D=q*b;let N=0,L=0,j=0,H=0,F=0;for(;F<k;F+=4){const Y=O[R+F]-h[D+F],W=O[R+F+1]-h[D+F+1],K=O[R+F+2]-h[D+F+2],X=O[R+F+3]-h[D+F+3];N+=Y*Y,L+=W*W,j+=K*K,H+=X*X}let z=N+L+(j+H);for(;F<b;F++){const Y=O[R+F]-h[D+F];z+=Y*Y}z<G&&(G=z)}G>_&&(_=G,U=I)}return U},M=async(O,v,b,h=Is,A=1)=>{if(c)throw new Error("GpuVladRunner has been disposed.");const C=v>0?Math.floor(O.length/v):0,E=Math.floor(b);if(v<=0||(v&3)!==0||E<1||C<E||C>Us)return null;const U=C*v*4,_=E*v*4,k=E*4,I=_,R=k,G=I,q=I+R,D=Math.ceil(C/Mr);if(U>s||_>s||k>s||D>l)return null;const{codebook:N}=Es(O,v,E,A);if(h<=0)return{codebook:N,words:E,iterations:0};const L=v>>>2,j=E*v,H=new Float32Array(E),F=new Float32Array(j),z=new Float64Array(j),Y=new Int32Array(E),W=GPUBufferUsage,K=n.createBuffer({size:16,usage:W.UNIFORM|W.COPY_DST}),X=n.createBuffer({size:Math.max(Se,U),usage:W.STORAGE|W.COPY_DST}),un=n.createBuffer({size:Math.max(Se,_),usage:W.STORAGE|W.COPY_DST}),bn=n.createBuffer({size:Math.max(Se,k),usage:W.STORAGE|W.COPY_DST}),nn=n.createBuffer({size:Math.max(Se,I),usage:W.STORAGE|W.COPY_DST|W.COPY_SRC}),Bn=n.createBuffer({size:Math.max(Se,R),usage:W.STORAGE|W.COPY_DST|W.COPY_SRC}),Mn=n.createBuffer({size:Math.max(Se,q),usage:W.COPY_DST|W.MAP_READ});let Pn=0;try{const te=new Uint32Array([C,L,E,0]);n.queue.writeBuffer(K,0,te),n.queue.writeBuffer(X,0,O.buffer,O.byteOffset,U);const dn=n.createBindGroup({layout:u.getBindGroupLayout(0),entries:[{binding:12,resource:{buffer:K}},{binding:13,resource:{buffer:X}},{binding:14,resource:{buffer:un}},{binding:15,resource:{buffer:bn}},{binding:16,resource:{buffer:nn}},{binding:17,resource:{buffer:Bn}}]}),$=async()=>{for(let cn=0;cn<E;cn++){const Tn=cn*v;let In=0;for(let pn=0;pn<v;pn++){const Z=N[Tn+pn];In+=Z*Z}H[cn]=In}n.queue.writeBuffer(un,0,N.buffer,N.byteOffset,_),n.queue.writeBuffer(bn,0,H.buffer,H.byteOffset,k);const rn=n.createCommandEncoder();rn.clearBuffer(nn,0,I),rn.clearBuffer(Bn,0,R);const wn=rn.beginComputePass();wn.setPipeline(u),wn.setBindGroup(0,dn),wn.dispatchWorkgroups(D,1,1),wn.end(),rn.copyBufferToBuffer(nn,0,Mn,0,I),rn.copyBufferToBuffer(Bn,0,Mn,G,R),n.queue.submit([rn.finish()]),await Mn.mapAsync(GPUMapMode.READ,0,q);try{const cn=Mn.getMappedRange(0,q),Tn=new Int32Array(cn,0,j),In=new Uint32Array(cn,G,E);for(let pn=0;pn<j;pn++)z[pn]=Tn[pn]*Rs;for(let pn=0;pn<E;pn++)Y[pn]=In[pn]}finally{Mn.unmap()}};for(;Pn<h;Pn++){await $(),F.set(N);const rn=_s([{sums:z,counts:Y,changed:1}],E,v,N);if(rn.emptyWords.length>0){const wn=new Set(rn.emptyWords),cn=new Set;for(const Tn of rn.emptyWords){const In=x(O,C,v,N,E,wn,cn);cn.add(In),wn.delete(Tn);const pn=In*v;N.set(O.subarray(pn,pn+v),Tn*v)}}else{let wn=0;for(let cn=0;cn<E;cn++){const Tn=cn*v;let In=0;for(let pn=0;pn<v;pn++){const Z=N[Tn+pn]-F[Tn+pn];In+=Z*Z}In>wn&&(wn=In)}if(wn<=Fs)break}}}finally{K.destroy(),X.destroy(),un.destroy(),bn.destroy(),nn.destroy(),Bn.destroy(),Mn.destroy()}return{codebook:N,words:E,iterations:Pn}};return{encodeBatch:(O,v,b,h)=>p(()=>m(O,v,b,h)),encodeResidentBatch:(O,v,b,h)=>p(()=>P(O,v,b,h)),topK:(O,v,b,h)=>p(()=>T(O,v,b,h)),trainCodebook:(O,v,b,h,A)=>p(()=>M(O,v,b,h,A)),dispose(){c||(c=!0,f.finally(g))}}}const Qn={SIMPLE_PINHOLE:0,PINHOLE:1,SIMPLE_RADIAL:2,RADIAL:3,OPENCV:4,OPENCV_FISHEYE:5,FULL_OPENCV:6,FOV:7,SIMPLE_RADIAL_FISHEYE:8,RADIAL_FISHEYE:9,THIN_PRISM_FISHEYE:10,RAD_TAN_THIN_PRISM_FISHEYE:11,SIMPLE_DIVISION:12,DIVISION:13,SIMPLE_FISHEYE:14,FISHEYE:15,EUCM:16,EQUIRECTANGULAR:17};BigInt(-1);const lo={[Qn.SIMPLE_PINHOLE]:{id:Qn.SIMPLE_PINHOLE,colmapName:"SIMPLE_PINHOLE",displayName:"Simple Pinhole",paramNames:["f","cx","cy"],family:"pinhole",projectionClass:"none"},[Qn.PINHOLE]:{id:Qn.PINHOLE,colmapName:"PINHOLE",displayName:"Pinhole",paramNames:["fx","fy","cx","cy"],family:"pinhole",projectionClass:"none"},[Qn.SIMPLE_RADIAL]:{id:Qn.SIMPLE_RADIAL,colmapName:"SIMPLE_RADIAL",displayName:"Simple Radial",paramNames:["f","cx","cy","k"],family:"pinhole",projectionClass:"perspective-radial"},[Qn.RADIAL]:{id:Qn.RADIAL,colmapName:"RADIAL",displayName:"Radial",paramNames:["f","cx","cy","k1","k2"],family:"pinhole",projectionClass:"perspective-radial"},[Qn.OPENCV]:{id:Qn.OPENCV,colmapName:"OPENCV",displayName:"OpenCV",paramNames:["fx","fy","cx","cy","k1","k2","p1","p2"],family:"pinhole",projectionClass:"perspective-radial"},[Qn.OPENCV_FISHEYE]:{id:Qn.OPENCV_FISHEYE,colmapName:"OPENCV_FISHEYE",displayName:"OpenCV Fisheye",paramNames:["fx","fy","cx","cy","k1","k2","k3","k4"],family:"fisheye",projectionClass:"fisheye"},[Qn.FULL_OPENCV]:{id:Qn.FULL_OPENCV,colmapName:"FULL_OPENCV",displayName:"Full OpenCV",paramNames:["fx","fy","cx","cy","k1","k2","p1","p2","k3","k4","k5","k6"],family:"pinhole",projectionClass:"perspective-radial"},[Qn.FOV]:{id:Qn.FOV,colmapName:"FOV",displayName:"FOV",paramNames:["fx","fy","cx","cy","ω"],family:"pinhole",projectionClass:"fov"},[Qn.SIMPLE_RADIAL_FISHEYE]:{id:Qn.SIMPLE_RADIAL_FISHEYE,colmapName:"SIMPLE_RADIAL_FISHEYE",displayName:"Simple Radial Fisheye",paramNames:["f","cx","cy","k"],family:"fisheye",projectionClass:"fisheye"},[Qn.RADIAL_FISHEYE]:{id:Qn.RADIAL_FISHEYE,colmapName:"RADIAL_FISHEYE",displayName:"Radial Fisheye",paramNames:["f","cx","cy","k1","k2"],family:"fisheye",projectionClass:"fisheye"},[Qn.THIN_PRISM_FISHEYE]:{id:Qn.THIN_PRISM_FISHEYE,colmapName:"THIN_PRISM_FISHEYE",displayName:"Thin Prism Fisheye",paramNames:["fx","fy","cx","cy","k1","k2","p1","p2","k3","k4","sx1","sy1"],family:"fisheye",projectionClass:"fisheye"},[Qn.RAD_TAN_THIN_PRISM_FISHEYE]:{id:Qn.RAD_TAN_THIN_PRISM_FISHEYE,colmapName:"RAD_TAN_THIN_PRISM_FISHEYE",displayName:"Rad-Tan Thin Prism",paramNames:["fx","fy","cx","cy","k1","k2","k3","k4","k5","k6","p1","p2","sx1","sy1","sx2","sy2"],family:"fisheye",projectionClass:"fisheye-radtan"},[Qn.SIMPLE_DIVISION]:{id:Qn.SIMPLE_DIVISION,colmapName:"SIMPLE_DIVISION",displayName:"Simple Division",paramNames:["f","cx","cy","k"],family:"pinhole",projectionClass:"division"},[Qn.DIVISION]:{id:Qn.DIVISION,colmapName:"DIVISION",displayName:"Division",paramNames:["fx","fy","cx","cy","k"],family:"pinhole",projectionClass:"division"},[Qn.SIMPLE_FISHEYE]:{id:Qn.SIMPLE_FISHEYE,colmapName:"SIMPLE_FISHEYE",displayName:"Simple Fisheye",paramNames:["f","cx","cy"],family:"fisheye",projectionClass:"fisheye"},[Qn.FISHEYE]:{id:Qn.FISHEYE,colmapName:"FISHEYE",displayName:"Fisheye",paramNames:["fx","fy","cx","cy"],family:"fisheye",projectionClass:"fisheye"},[Qn.EUCM]:{id:Qn.EUCM,colmapName:"EUCM",displayName:"EUCM",paramNames:["fx","fy","cx","cy","alpha","beta"],family:"pinhole",projectionClass:"eucm"},[Qn.EQUIRECTANGULAR]:{id:Qn.EQUIRECTANGULAR,colmapName:"EQUIRECTANGULAR",displayName:"Equirectangular",paramNames:["w","h"],family:"spherical",projectionClass:"spherical"}};Object.values(lo).forEach(n=>{Object.freeze(n),Object.freeze(n.paramNames)});Object.freeze(lo);new Map(Object.values(lo).map(n=>[n.colmapName,n.id]));const Lr={x:0,y:0,j11:1,j12:0,j22:1,det:1,valid:!0};function Ls(n,e,t,o,r,u,s=0,l=0,i=0,a=0,c=Lr){const f=n*n+e*e,d=f*f,p=d*f,g=l!==0||i!==0||a!==0,y=1+t*f+o*d+s*p,B=g?1+l*f+i*d+a*p:1;if(!Number.isFinite(B)||Math.abs(B)<1e-12)return c.x=NaN,c.y=NaN,!1;const w=g?y/B:y,m=2*n*e;return c.x=n*w+r*m+u*(f+2*n*n),c.y=e*w+r*(f+2*e*e)+u*m,Number.isFinite(c.x)&&Number.isFinite(c.y)}function pa(n,e,t,o,r,u,s=0,l=0,i=0,a=0,c=Lr){const f=n*n+e*e,d=f*f,p=d*f,g=l!==0||i!==0||a!==0,y=1+t*f+o*d+s*p,B=g?1+l*f+i*d+a*p:1;if(!Number.isFinite(B)||Math.abs(B)<1e-12)return c.x=NaN,c.y=NaN,c.j11=NaN,c.j12=NaN,c.j22=NaN,c.det=NaN,c.valid=!1,!1;const w=g?y/B:y,m=t+2*o*f+3*s*d,S=g?(m*B-y*(l+2*i*f+3*a*d))/(B*B):m,P=2*n*e,T=2*r*e,x=2*u*n;return c.x=n*w+r*P+u*(f+2*n*n),c.y=e*w+r*(f+2*e*e)+u*P,c.j11=w+2*n*n*S+T+6*u*n,c.j12=P*S+2*r*n+u*e*2,c.j22=w+2*e*e*S+6*r*e+x,c.det=c.j11*c.j22-c.j12*c.j12,c.valid=Number.isFinite(c.x)&&Number.isFinite(c.y)&&c.det>0&&c.j11>0&&c.j22>0,c.valid}function zs(n,e,t,o,r,u,s=0,l=0,i=0,a=0,c=Lr,f=20,d=1e-20,p=js){if(t===0&&o===0&&r===0&&u===0&&s===0&&l===0&&i===0&&a===0)return c.x=n,c.y=e,c.valid=!0,!0;let g=n,y=e,B=!1;const w=Lr;for(let T=0;T<f;T++){const x=g*g+y*y,M=x*x,O=M*x,v=l!==0||i!==0||a!==0,b=1+t*x+o*M+s*O,h=v?1+l*x+i*M+a*O:1;if(!Number.isFinite(h)||Math.abs(h)<1e-12){B=!0;break}const A=v?b/h:b,C=t+2*o*x+3*s*M,E=v?(C*h-b*(l+2*i*x+3*a*M))/(h*h):C,U=2*g*y,_=g*A+r*U+u*(x+2*g*g)-n,k=y*A+r*(x+2*y*y)+u*U-e,I=A+2*g*g*E+2*r*y+6*u*g,R=U*E+2*r*g+2*u*y,G=A+2*y*y*E+6*r*y+2*u*g,q=I*G-R*R;if(!Number.isFinite(q)||Math.abs(q)<1e-15)break;const D=(G*_-R*k)/q,N=(I*k-R*_)/q;if(g-=D,y-=N,D*D+N*N<d)break}if(B||!Number.isFinite(g)||!Number.isFinite(y))return c.x=n,c.y=e,c.valid=!1,!1;const m=pa(g,y,t,o,r,u,s,l,i,a,w),S=Math.hypot(w.x-n,w.y-e),P=m&&S<=p;return P?(c.x=g,c.y=y,c.valid=!0):(c.x=n,c.y=e,c.valid=!1),P}const js=.001,Nn={SIMPLE_PINHOLE:0,PINHOLE:1,SIMPLE_RADIAL:2,RADIAL:3,OPENCV:4,FULL_OPENCV:5},Hn=12,jt=1e-9,ga=[{kind:Nn.SIMPLE_PINHOLE,numFocal:1,numExtra:0,numParams:3},{kind:Nn.PINHOLE,numFocal:2,numExtra:0,numParams:4},{kind:Nn.SIMPLE_RADIAL,numFocal:1,numExtra:1,numParams:4},{kind:Nn.RADIAL,numFocal:1,numExtra:2,numParams:5},{kind:Nn.OPENCV,numFocal:2,numExtra:4,numParams:8},{kind:Nn.FULL_OPENCV,numFocal:2,numExtra:8,numParams:12}],Ne={x:0,y:0,j11:1,j12:0,j22:1,det:1,valid:!0};function qs(n){switch(n){case Nn.SIMPLE_PINHOLE:return Qn.SIMPLE_PINHOLE;case Nn.PINHOLE:return Qn.PINHOLE;case Nn.SIMPLE_RADIAL:return Qn.SIMPLE_RADIAL;case Nn.RADIAL:return Qn.RADIAL;case Nn.OPENCV:return Qn.OPENCV;case Nn.FULL_OPENCV:return Qn.FULL_OPENCV}}function kr(n,e,t){const o=e*Hn;if(t===Nn.PINHOLE||t===Nn.OPENCV||t===Nn.FULL_OPENCV)return[n[o],n[o+1],n[o+2],n[o+3]];const r=n[o];return[r,r,n[o+1],n[o+2]]}function fo(n,e,t,o){const r=ga[n],u=[];if(e)for(let s=0;s<r.numFocal;s++)u.push(s);if(t&&u.push(r.numFocal,r.numFocal+1),o)for(let s=0;s<r.numExtra;s++)u.push(r.numFocal+2+s);return u}function qt(n,e,t,o,r,u,s,l){if(!(u>jt))return!1;const i=1/u,a=o*i,c=r*i,f=e*Hn;let d=a,p=c,g,y,B,w;if(t===Nn.SIMPLE_PINHOLE){if(g=n[f],!(g>0))return!1;y=g,B=n[f+1],w=n[f+2]}else if(t===Nn.PINHOLE){if(g=n[f],y=n[f+1],!(g>0)||!(y>0))return!1;B=n[f+2],w=n[f+3]}else if(t===Nn.SIMPLE_RADIAL){if(g=n[f],!(g>0))return!1;y=g,B=n[f+1],w=n[f+2];const P=n[f+3],T=a*a+c*c,x=1+P*T;d=a*x,p=c*x}else if(t===Nn.RADIAL){if(g=n[f],!(g>0))return!1;y=g,B=n[f+1],w=n[f+2];const P=n[f+3],T=n[f+4],x=a*a+c*c,M=1+P*x+T*x*x;d=a*M,p=c*M}else{let P=0,T=0,x=0,M=0,O=0,v=0,b=0,h=0;if(t===Nn.OPENCV){if(g=n[f],y=n[f+1],!(g>0)||!(y>0))return!1;B=n[f+2],w=n[f+3],P=n[f+4],T=n[f+5],x=n[f+6],M=n[f+7]}else{if(g=n[f],y=n[f+1],!(g>0)||!(y>0))return!1;B=n[f+2],w=n[f+3],P=n[f+4],T=n[f+5],x=n[f+6],M=n[f+7],O=n[f+8],v=n[f+9],b=n[f+10],h=n[f+11]}if(!Ls(a,c,P,T,x,M,O,v,b,h,Ne))return!1;d=Ne.x,p=Ne.y}const m=g*d+B,S=y*p+w;return!Number.isFinite(m)||!Number.isFinite(S)?!1:(s[l]=m,s[l+1]=S,!0)}function ma(n,e,t,o,r,u,s,l,i){if(!(u>jt))return!1;const a=1/u,c=o*a,f=r*a,d=e*Hn,p=Hn;let g=c,y=f,B=1,w=0,m=0,S=1,P,T,x,M;if(t===Nn.SIMPLE_PINHOLE){if(P=n[d],!(P>0))return!1;T=P,x=n[d+1],M=n[d+2],i[0]=g,i[1]=1,i[2]=0,i[p]=y,i[p+1]=0,i[p+2]=1}else if(t===Nn.PINHOLE){if(P=n[d],T=n[d+1],!(P>0)||!(T>0))return!1;x=n[d+2],M=n[d+3],i[0]=g,i[1]=0,i[2]=1,i[3]=0,i[p]=0,i[p+1]=y,i[p+2]=0,i[p+3]=1}else if(t===Nn.SIMPLE_RADIAL){if(P=n[d],!(P>0))return!1;T=P,x=n[d+1],M=n[d+2];const E=n[d+3],U=c*c+f*f,_=1+E*U;g=c*_,y=f*_,B=_+2*c*c*E,w=2*c*f*E,m=w,S=_+2*f*f*E;const k=B*S-w*w;if(!Number.isFinite(g)||!Number.isFinite(y)||!(k>0)||!(B>0)||!(S>0))return!1;i[0]=g,i[1]=1,i[2]=0,i[3]=P*c*U,i[p]=y,i[p+1]=0,i[p+2]=1,i[p+3]=T*f*U}else if(t===Nn.RADIAL){if(P=n[d],!(P>0))return!1;T=P,x=n[d+1],M=n[d+2];const E=n[d+3],U=n[d+4],_=c*c+f*f,k=_*_,I=1+E*_+U*k,R=E+2*U*_;g=c*I,y=f*I,B=I+2*c*c*R,w=2*c*f*R,m=w,S=I+2*f*f*R;const G=B*S-w*w;if(!Number.isFinite(g)||!Number.isFinite(y)||!(G>0)||!(B>0)||!(S>0))return!1;i[0]=g,i[1]=1,i[2]=0,i[3]=P*c*_,i[4]=P*c*k,i[p]=y,i[p+1]=0,i[p+2]=1,i[p+3]=T*f*_,i[p+4]=T*f*k}else{i.fill(0);let E=0,U=0,_=0,k=0,I=0,R=0,G=0,q=0;if(t===Nn.OPENCV){if(P=n[d],T=n[d+1],!(P>0)||!(T>0))return!1;x=n[d+2],M=n[d+3],E=n[d+4],U=n[d+5],_=n[d+6],k=n[d+7]}else{if(P=n[d],T=n[d+1],!(P>0)||!(T>0))return!1;x=n[d+2],M=n[d+3],E=n[d+4],U=n[d+5],_=n[d+6],k=n[d+7],I=n[d+8],R=n[d+9],G=n[d+10],q=n[d+11]}if(!pa(c,f,E,U,_,k,I,R,G,q,Ne)||!Ne.valid)return!1;g=Ne.x,y=Ne.y,B=Ne.j11,w=Ne.j12,m=Ne.j12,S=Ne.j22;const D=c*c+f*f,N=D*D;if(t===Nn.OPENCV){const L=2*c*f;i[0]=g,i[2]=1,i[4]=P*c*D,i[5]=P*c*N,i[6]=P*L,i[7]=P*(D+2*c*c),i[p+1]=y,i[p+3]=1,i[p+4]=T*f*D,i[p+5]=T*f*N,i[p+6]=T*(D+2*f*f),i[p+7]=T*L}else{const L=N*D,j=1+E*D+U*N+I*L,F=1/(1+R*D+G*N+q*L),z=j*F*F,Y=2*c*f;i[0]=g,i[2]=1,i[4]=P*c*D*F,i[5]=P*c*N*F,i[6]=P*Y,i[7]=P*(D+2*c*c),i[8]=P*c*L*F,i[9]=-P*c*D*z,i[10]=-P*c*N*z,i[11]=-P*c*L*z,i[p+1]=y,i[p+3]=1,i[p+4]=T*f*D*F,i[p+5]=T*f*N*F,i[p+6]=T*(D+2*f*f),i[p+7]=T*Y,i[p+8]=T*f*L*F,i[p+9]=-T*f*D*z,i[p+10]=-T*f*N*z,i[p+11]=-T*f*L*z}}const O=P*g+x,v=T*y+M;if(!Number.isFinite(O)||!Number.isFinite(v))return!1;s[0]=O,s[1]=v;const b=P*B,h=P*w,A=T*m,C=T*S;return l[0]=b*a,l[1]=h*a,l[2]=-(b*c+h*f)*a,l[3]=A*a,l[4]=C*a,l[5]=-(A*c+C*f)*a,!0}function ya(n,e,t,o,r,u,s){if(t===Nn.SIMPLE_PINHOLE||t===Nn.PINHOLE)return u[s]=o,u[s+1]=r,!0;const l=e*Hn;let i=0,a=0,c=0,f=0,d=0,p=0,g=0,y=0;return t===Nn.SIMPLE_RADIAL?i=n[l+3]:t===Nn.RADIAL?(i=n[l+3],a=n[l+4]):t===Nn.OPENCV?(i=n[l+4],a=n[l+5],c=n[l+6],f=n[l+7]):t===Nn.FULL_OPENCV&&(i=n[l+4],a=n[l+5],c=n[l+6],f=n[l+7],d=n[l+8],p=n[l+9],g=n[l+10],y=n[l+11]),zs(o,r,i,a,c,f,d,p,g,y,Ne,20,1e-20,.001)&&Ne.x*Ne.x+Ne.y*Ne.y<=100?(u[s]=Ne.x,u[s+1]=Ne.y,!0):(u[s]=o,u[s+1]=r,!1)}function zr(n,e,t,o,r,u=.1,s=10,l=1){const i=e*Hn,a=ga[t];for(let y=0;y<a.numParams;y++)if(!Number.isFinite(n[i+y]))return!0;const c=Math.max(1,o,r),[f,d,p,g]=kr(n,e,t);if(f<u*c||f>s*c||d<u*c||d>s*c||o>0&&(p<-o*.5||p>o*1.5)||r>0&&(g<-r*.5||g>r*1.5))return!0;for(let y=0;y<a.numExtra;y++)if(Math.abs(n[i+a.numFocal+2+y])>l)return!0;return!1}var Vs=`// ---------------------------------------------------------------------------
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
// Coordinate centering:
//   - 3D points \`ptXyz\` and image translations \`imgPose[9..11]\` are shifted
//     on the host in Float64 around the scene median point.
//   - Observed keypoints \`obsStatic.u/v\` are centered by each camera's
//     initial principal point \`(cx0, cy0)\` in Float64; \`camParams[2..3]\`
//     (or \`[1..2]\` for 1-focal models) store \`(cx - cx0, cy - cy0)\`.
//
// NOTE: Each entry point uses its own explicit GPUBindGroupLayout in
// \`gpuSchurBa.ts\`, binds at most 8 storage buffers (within WebGPU's baseline
// guarantee), and writes every bound \`read_write\` buffer.
// ---------------------------------------------------------------------------

const WG_SIZE: u32 = 64u;
const CAM_PARAM_STRIDE: u32 = 12u;
const IMG_POSE_STRIDE: u32 = 12u;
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

struct ImgStatic {
  poseIdx0: i32,
  poseIdx1: i32,
  poseIdx2: i32,
  poseIdx3: i32,
  poseIdx4: i32,
  poseIdx5: i32,
  obsStart: u32,
  obsEnd: u32,
  poseStart: i32,
  poseLen: u32,
  blockOff: u32,
  _pad: u32,
};

struct CamStatic {
  kind: u32,
  obsStart: u32,
  obsEnd: u32,
  blockOff: u32,
  numFree: u32,
  blockStart: i32,
  _pad0: u32,
  _pad1: u32,
  paramIdx: array<i32, 12>,
  freeCols: array<u32, 8>,
};

struct ObsEval {
  jx0: vec3f,
  wrx: f32,
  jx1: vec3f,
  wry: f32,
  s0: f32,
  s1: f32,
  valid: u32,
  _pad: u32,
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
@group(0) @binding(2)  var<storage, read> imgStatic: array<ImgStatic>;
@group(0) @binding(3)  var<storage, read> camStatic: array<CamStatic>;
@group(0) @binding(4)  var<storage, read> sceneParams: array<f32>; // [imgPose (12*numImages), camParams (12*numCameras)]
@group(0) @binding(5)  var<storage, read> ptXyz: array<vec4f>;
@group(0) @binding(6)  var<storage, read_write> obsEvalRW: array<ObsEval>;
@group(0) @binding(7)  var<storage, read_write> obsJyRW: array<vec4f>;
@group(0) @binding(8)  var<storage, read_write> wgStats: array<vec4f>;
@group(0) @binding(9)  var<storage, read> ptPtr: array<u32>;
@group(0) @binding(10) var<storage, read> obsEvalR: array<ObsEval>;
@group(0) @binding(11) var<storage, read_write> ptNormalRW: array<PtNormal>;
@group(0) @binding(12) var<storage, read> ptNormalR: array<PtNormal>;
@group(0) @binding(13) var<storage, read_write> ptVinvRW: array<PtVinv>;
@group(0) @binding(14) var<storage, read> ptVinvR: array<PtVinv>;
@group(0) @binding(15) var<storage, read> obsJyR: array<vec4f>;
@group(0) @binding(16) var<storage, read> imgObsList: array<u32>;
@group(0) @binding(17) var<storage, read> camObsList: array<u32>;
@group(0) @binding(18) var<storage, read> camChunks: array<vec4u>; // (cam, start, end, outOff)
@group(0) @binding(19) var<storage, read_write> outY: array<f32>;
@group(0) @binding(20) var<storage, read_write> poseBlocks: array<f32>;
@group(0) @binding(21) var<storage, read_write> diagY: array<f32>;
@group(0) @binding(22) var<storage, read_write> camPartials: array<f32>;
@group(0) @binding(23) var<storage, read_write> camBlockPartials: array<f32>;
@group(0) @binding(24) var<storage, read> inY: array<f32>;
@group(0) @binding(25) var<storage, read_write> deltaXRW: array<vec4f>;
@group(0) @binding(26) var<storage, read> deltaXR: array<vec4f>;
// Resident-GPU batched PCG bindings (explicit per-entry layouts in gpuSchurBa.ts).
@group(0) @binding(27) var<uniform> pcgParams: vec4u; // (numY, numBlocks, numCamChunks, maxIters)
@group(0) @binding(28) var<storage, read_write> pcgScalars: array<f32>; // [rz, pAp, rNormSq, tolSq, done, qPrev, iter, pad]
@group(0) @binding(29) var<storage, read_write> pcgXRZ: array<vec4f>; // (xY, rY, zOrApY, dampY)
@group(0) @binding(30) var<storage, read> outYR: array<f32>;
@group(0) @binding(31) var<storage, read_write> inYRW: array<f32>;
@group(0) @binding(32) var<storage, read> pcgBlocks: array<vec4u>; // (start, len, lOff, invDOff)
@group(0) @binding(33) var<storage, read> pcgBlockData: array<f32>;
@group(0) @binding(34) var<storage, read> camPartialsR: array<f32>;
@group(0) @binding(35) var<storage, read> rhsYR: array<f32>;
@group(0) @binding(36) var<storage, read_write> pcgIndirect: array<u32>;

var<workgroup> wgBuf0: array<f32, 64>;
var<workgroup> wgBuf1: array<f32, 64>;
var<workgroup> wgU32: array<u32, 64>;
var<workgroup> wgVec: array<f32, 64u * 8u>;

fn isFiniteF32(v: f32) -> bool {
  return (v == v) && (abs(v) < 3.4e38);
}

fn lmDampDiagonal(diag: f32) -> f32 {
  var safeDiag = 0.0;
  if (diag > 0.0 && isFiniteF32(diag)) {
    safeDiag = diag;
  }
  return clamp(safeDiag, 1e-6, 1e32);
}

fn softL1Cost(sq: f32) -> f32 {
  // Numerically stable form of sqrt(1 + sq) - 1 (avoids cancellation for small sq).
  return sq / (sqrt(1.0 + sq) + 1.0);
}

fn getImgPoseIdx(img: ImgStatic, d: u32) -> i32 {
  switch (d) {
    case 0u: { return img.poseIdx0; }
    case 1u: { return img.poseIdx1; }
    case 2u: { return img.poseIdx2; }
    case 3u: { return img.poseIdx3; }
    case 4u: { return img.poseIdx4; }
    default: { return img.poseIdx5; }
  }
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
  } else if (kind == MODEL_RADIAL) {
    fx = sceneParams[camOff];
    if (!(fx > 0.0)) { return vec3f(0.0, 0.0, 0.0); }
    fy = fx;
    dcx = sceneParams[camOff + 1u];
    dcy = sceneParams[camOff + 2u];
    let k1 = sceneParams[camOff + 3u];
    let k2 = sceneParams[camOff + 4u];
    let r2 = a * a + b * b;
    let radial = 1.0 + k1 * r2 + k2 * r2 * r2;
    mx = a * radial;
    my = b * radial;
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
    let ab2 = 2.0 * a * b;
    mx = a * radial + p1 * ab2 + p2 * (r2 + 2.0 * a * a);
    my = b * radial + p1 * (r2 + 2.0 * b * b) + p2 * ab2;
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

  if (kind == MODEL_SIMPLE_PINHOLE) {
    fx = sceneParams[camOff];
    if (!(fx > 0.0)) { return res; }
    fy = fx;
    dcx = sceneParams[camOff + 1u];
    dcy = sceneParams[camOff + 2u];
    res.dParam0[0] = mx;  res.dParam1[0] = my;
    res.dParam0[1] = 1.0; res.dParam1[1] = 0.0;
    res.dParam0[2] = 0.0; res.dParam1[2] = 1.0;
  } else if (kind == MODEL_PINHOLE) {
    fx = sceneParams[camOff];
    fy = sceneParams[camOff + 1u];
    if (!(fx > 0.0) || !(fy > 0.0)) { return res; }
    dcx = sceneParams[camOff + 2u];
    dcy = sceneParams[camOff + 3u];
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
  res.dPoint0 = vec3f(fxJ00 * invZ, fxJ01 * invZ, -(fxJ00 * a + fxJ01 * b) * invZ);
  res.dPoint1 = vec3f(fyJ10 * invZ, fyJ11 * invZ, -(fyJ10 * a + fyJ11 * b) * invZ);
  res.ok = true;
  return res;
}

// ---------------------------------------------------------------------------
// 1. evalObs: per-observation Soft-L1 residual, cost, J_p, J_y (ZERO atomics)
// Bindings: U0, S1..S5 (read), S6..S8 (read_write)  [8 storage buffers]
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
    let img = imgStatic[obs.img];
    let cam = camStatic[obs.cam];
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

    let pr = projectWithJacobian(camOff, cam.kind, xc, yc, zc);
    var ev: ObsEval;
    ev.jx0 = vec3f(0.0);
    ev.wrx = 0.0;
    ev.jx1 = vec3f(0.0);
    ev.wry = 0.0;
    ev.s0 = 0.0;
    ev.s1 = 0.0;
    ev.valid = 0u;
    ev._pad = 0u;

    if (pr.ok) {
      let rx = pr.u - obs.u;
      let ry = pr.v - obs.v;
      let sq = rx * rx + ry * ry;
      let s1 = sqrt(1.0 + sq);
      let w = 1.0 / sqrt(s1);
      let wrx = rx * w;
      let wry = ry * w;

      localCost = softL1Cost(sq);
      localErr = sqrt(sq);
      localValid = 1.0;

      let p0 = pr.dPoint0;
      let p1 = pr.dPoint1;

      ev.jx0 = vec3f(
        (p0.x * r0.x + p0.y * r1.x + p0.z * r2.x) * w,
        (p0.x * r0.y + p0.y * r1.y + p0.z * r2.y) * w,
        (p0.x * r0.z + p0.y * r1.z + p0.z * r2.z) * w,
      );
      ev.jx1 = vec3f(
        (p1.x * r0.x + p1.y * r1.x + p1.z * r2.x) * w,
        (p1.x * r0.y + p1.y * r1.y + p1.z * r2.y) * w,
        (p1.x * r0.z + p1.y * r1.z + p1.z * r2.z) * w,
      );
      ev.wrx = wrx;
      ev.wry = wry;
      ev.s0 = wrx;
      ev.s1 = wry;
      ev.valid = 1u;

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

      var localLen = 0u;
      let csrBase = obs.csrStart;
      for (var d = 0u; d < 6u; d++) {
        let gIdx = getImgPoseIdx(img, d);
        if (gIdx < 0) { continue; }
        obsJyRW[csrBase + localLen] = vec4f(dPose0[d] * w, dPose1[d] * w, bitcast<f32>(u32(gIdx)), 0.0);
        localLen += 1u;
      }
      for (var j = 0u; j < cam.numFree; j++) {
        let col = cam.freeCols[j];
        let gIdx = cam.paramIdx[col];
        if (gIdx < 0) { continue; }
        obsJyRW[csrBase + localLen] = vec4f(pr.dParam0[col] * w, pr.dParam1[col] * w, bitcast<f32>(u32(gIdx)), 0.0);
        localLen += 1u;
      }
    } else {
      let csrBase = obs.csrStart;
      for (var i = 0u; i < obs.csrLen; i++) {
        obsJyRW[csrBase + i] = vec4f(0.0);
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
// 2a. reducePoints: deterministic point-grouped V_p (sym 3x3) and gX_p
// Bindings: U0, S9 (read), S10 (read), S11 (rw), S8 (rw)  [4 storage buffers]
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
      if (ev.valid == 0u) { continue; }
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
// 2b. invertPointsAndRhsObs: damp V_p, diagonally equilibrated 3x3 inverse,
//     compute vInvGx, and write obsEval.s0/s1 = Jx_o * vInvGx for rhsY.
// Bindings: U0, S9 (read), S12 (read), S13 (rw), S6 (rw), S8 (rw) [5 storage]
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

      if (!isFiniteF32(det) || abs(det) <= 1e-12) {
        singular = 1u;
      } else {
        let invDet = 1.0 / det;
        out.v00 = c00 * invDet * s0 * s0;
        out.v01 = c01 * invDet * s0 * s1;
        out.v02 = c02 * invDet * s0 * s2;
        out.v11 = c11 * invDet * s1 * s1;
        out.v12 = c12 * invDet * s1 * s2;
        out.v22 = c22 * invDet * s2 * s2;

        let vgx0 = out.v00 * n.gx0 + out.v01 * n.gx1 + out.v02 * n.gx2;
        let vgx1 = out.v01 * n.gx0 + out.v11 * n.gx1 + out.v12 * n.gx2;
        let vgx2 = out.v02 * n.gx0 + out.v12 * n.gx1 + out.v22 * n.gx2;
        if (!isFiniteF32(vgx0) || !isFiniteF32(vgx1) || !isFiniteF32(vgx2)) {
          singular = 1u;
        } else {
          out.vgx0 = vgx0;
          out.vgx1 = vgx1;
          out.vgx2 = vgx2;
          out.ok = 1.0;

          let start = ptPtr[p];
          let end = ptPtr[p + 1u];
          let vg = vec3f(vgx0, vgx1, vgx2);
          for (var o = start; o < end; o++) {
            let ev = obsEvalRW[o];
            if (ev.valid == 0u) {
              obsEvalRW[o].s0 = 0.0;
              obsEvalRW[o].s1 = 0.0;
            } else {
              obsEvalRW[o].s0 = dot(ev.jx0, vg);
              obsEvalRW[o].s1 = dot(ev.jx1, vg);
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
// 3a. buildPoseBlocks: 1 workgroup per image -> lower-tri pose block + diagY
// Bindings: U0, S2, S16, S1, S10, S15 (read), S20, S21 (rw)  [7 storage]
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
  var blockOff = 0u;
  var pStart = 0u;
  if (validImg) {
    let img = imgStatic[imgIdx];
    k = min(img.poseLen, MAX_POSE_FREE);
    obsStart = img.obsStart;
    obsEnd = img.obsEnd;
    blockOff = img.blockOff;
    if (k > 0u) {
      pStart = u32(img.poseStart);
    }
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
      if (obsEvalR[o].valid == 0u) { continue; }
      let csrBase = obsStatic[o].csrStart;
      var j0: array<f32, MAX_POSE_FREE>;
      var j1: array<f32, MAX_POSE_FREE>;
      for (var i = 0u; i < k; i++) {
        let e = obsJyR[csrBase + i];
        j0[i] = e.x;
        j1[i] = e.y;
      }
      var tIdx = 0u;
      for (var j = 0u; j < k; j++) {
        let jx = j0[j];
        let jy = j1[j];
        for (var i = 0u; i <= j; i++) {
          let x = j0[i] * jx + j1[i] * jy;
          let s = tri[tIdx];
          let t = s + x;
          if (abs(s) >= abs(x)) {
            comp[tIdx] += (s - t) + x;
          } else {
            comp[tIdx] += (x - t) + s;
          }
          tri[tIdx] = t;
          tIdx += 1u;
        }
      }
    }
  }

  // Unrolled pair reductions (11 calls vs 21): identical tree order, ~48% fewer barriers, strictly uniform.
  let p0 = wgReduceSumPair(tid, tri[0] + comp[0], tri[1] + comp[1]);
  let p1 = wgReduceSumPair(tid, tri[2] + comp[2], tri[3] + comp[3]);
  let p2 = wgReduceSumPair(tid, tri[4] + comp[4], tri[5] + comp[5]);
  let p3 = wgReduceSumPair(tid, tri[6] + comp[6], tri[7] + comp[7]);
  let p4 = wgReduceSumPair(tid, tri[8] + comp[8], tri[9] + comp[9]);
  let p5 = wgReduceSumPair(tid, tri[10] + comp[10], tri[11] + comp[11]);
  let p6 = wgReduceSumPair(tid, tri[12] + comp[12], tri[13] + comp[13]);
  let p7 = wgReduceSumPair(tid, tri[14] + comp[14], tri[15] + comp[15]);
  let p8 = wgReduceSumPair(tid, tri[16] + comp[16], tri[17] + comp[17]);
  let p9 = wgReduceSumPair(tid, tri[18] + comp[18], tri[19] + comp[19]);
  let p10 = wgReduceSum(tid, tri[20] + comp[20]);
  if (tid == 0u && isActive) {
    if (0u < k) {
      poseBlocks[blockOff + 0u] = p0.x; diagY[pStart + 0u] = p0.x;
    }
    if (1u < k) {
      poseBlocks[blockOff + 1u * k + 0u] = p0.y;
      poseBlocks[blockOff + 1u * k + 1u] = p1.x; diagY[pStart + 1u] = p1.x;
    }
    if (2u < k) {
      poseBlocks[blockOff + 2u * k + 0u] = p1.y;
      poseBlocks[blockOff + 2u * k + 1u] = p2.x;
      poseBlocks[blockOff + 2u * k + 2u] = p2.y; diagY[pStart + 2u] = p2.y;
    }
    if (3u < k) {
      poseBlocks[blockOff + 3u * k + 0u] = p3.x;
      poseBlocks[blockOff + 3u * k + 1u] = p3.y;
      poseBlocks[blockOff + 3u * k + 2u] = p4.x;
      poseBlocks[blockOff + 3u * k + 3u] = p4.y; diagY[pStart + 3u] = p4.y;
    }
    if (4u < k) {
      poseBlocks[blockOff + 4u * k + 0u] = p5.x;
      poseBlocks[blockOff + 4u * k + 1u] = p5.y;
      poseBlocks[blockOff + 4u * k + 2u] = p6.x;
      poseBlocks[blockOff + 4u * k + 3u] = p6.y;
      poseBlocks[blockOff + 4u * k + 4u] = p7.x; diagY[pStart + 4u] = p7.x;
    }
    if (5u < k) {
      poseBlocks[blockOff + 5u * k + 0u] = p7.y;
      poseBlocks[blockOff + 5u * k + 1u] = p8.x;
      poseBlocks[blockOff + 5u * k + 2u] = p8.y;
      poseBlocks[blockOff + 5u * k + 3u] = p9.x;
      poseBlocks[blockOff + 5u * k + 4u] = p9.y;
      poseBlocks[blockOff + 5u * k + 5u] = p10; diagY[pStart + 5u] = p10;
    }
  }
}

// ---------------------------------------------------------------------------
// 3b. buildCamBlocksChunked: 1 workgroup per cam chunk -> partial lower-tri
// Bindings: U0, S18, S3, S17, S1, S2, S10, S15 (read), S23 (rw)  [8 storage]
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
    let cam = camStatic[ch.x];
    cLen = min(cam.numFree, MAX_CAM_FREE);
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
      if (obsEvalR[o].valid == 0u) { continue; }
      let obs = obsStatic[o];
      let pLen = imgStatic[obs.img].poseLen;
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
          let x = j0[i] * jx + j1[i] * jy;
          let s = tri[tIdx];
          let t = s + x;
          if (abs(s) >= abs(x)) {
            comp[tIdx] += (s - t) + x;
          } else {
            comp[tIdx] += (x - t) + s;
          }
          tri[tIdx] = t;
          tIdx += 1u;
        }
      }
    }
  }

  // Unrolled pair reductions (18 calls vs 36): identical tree order, 50% fewer barriers, strictly uniform.
  let c0 = wgReduceSumPair(tid, tri[0] + comp[0], tri[1] + comp[1]);
  let c1 = wgReduceSumPair(tid, tri[2] + comp[2], tri[3] + comp[3]);
  let c2 = wgReduceSumPair(tid, tri[4] + comp[4], tri[5] + comp[5]);
  let c3 = wgReduceSumPair(tid, tri[6] + comp[6], tri[7] + comp[7]);
  let c4 = wgReduceSumPair(tid, tri[8] + comp[8], tri[9] + comp[9]);
  let c5 = wgReduceSumPair(tid, tri[10] + comp[10], tri[11] + comp[11]);
  let c6 = wgReduceSumPair(tid, tri[12] + comp[12], tri[13] + comp[13]);
  let c7 = wgReduceSumPair(tid, tri[14] + comp[14], tri[15] + comp[15]);
  let c8 = wgReduceSumPair(tid, tri[16] + comp[16], tri[17] + comp[17]);
  let c9 = wgReduceSumPair(tid, tri[18] + comp[18], tri[19] + comp[19]);
  let c10 = wgReduceSumPair(tid, tri[20] + comp[20], tri[21] + comp[21]);
  let c11 = wgReduceSumPair(tid, tri[22] + comp[22], tri[23] + comp[23]);
  let c12 = wgReduceSumPair(tid, tri[24] + comp[24], tri[25] + comp[25]);
  let c13 = wgReduceSumPair(tid, tri[26] + comp[26], tri[27] + comp[27]);
  let c14 = wgReduceSumPair(tid, tri[28] + comp[28], tri[29] + comp[29]);
  let c15 = wgReduceSumPair(tid, tri[30] + comp[30], tri[31] + comp[31]);
  let c16 = wgReduceSumPair(tid, tri[32] + comp[32], tri[33] + comp[33]);
  let c17 = wgReduceSumPair(tid, tri[34] + comp[34], tri[35] + comp[35]);
  let cTri = (cLen * (cLen + 1u)) >> 1u;
  if (tid == 0u && isActive) {
    if (0u < cTri) { camBlockPartials[outOff + 0u] = c0.x; }
    if (1u < cTri) { camBlockPartials[outOff + 1u] = c0.y; }
    if (2u < cTri) { camBlockPartials[outOff + 2u] = c1.x; }
    if (3u < cTri) { camBlockPartials[outOff + 3u] = c1.y; }
    if (4u < cTri) { camBlockPartials[outOff + 4u] = c2.x; }
    if (5u < cTri) { camBlockPartials[outOff + 5u] = c2.y; }
    if (6u < cTri) { camBlockPartials[outOff + 6u] = c3.x; }
    if (7u < cTri) { camBlockPartials[outOff + 7u] = c3.y; }
    if (8u < cTri) { camBlockPartials[outOff + 8u] = c4.x; }
    if (9u < cTri) { camBlockPartials[outOff + 9u] = c4.y; }
    if (10u < cTri) { camBlockPartials[outOff + 10u] = c5.x; }
    if (11u < cTri) { camBlockPartials[outOff + 11u] = c5.y; }
    if (12u < cTri) { camBlockPartials[outOff + 12u] = c6.x; }
    if (13u < cTri) { camBlockPartials[outOff + 13u] = c6.y; }
    if (14u < cTri) { camBlockPartials[outOff + 14u] = c7.x; }
    if (15u < cTri) { camBlockPartials[outOff + 15u] = c7.y; }
    if (16u < cTri) { camBlockPartials[outOff + 16u] = c8.x; }
    if (17u < cTri) { camBlockPartials[outOff + 17u] = c8.y; }
    if (18u < cTri) { camBlockPartials[outOff + 18u] = c9.x; }
    if (19u < cTri) { camBlockPartials[outOff + 19u] = c9.y; }
    if (20u < cTri) { camBlockPartials[outOff + 20u] = c10.x; }
    if (21u < cTri) { camBlockPartials[outOff + 21u] = c10.y; }
    if (22u < cTri) { camBlockPartials[outOff + 22u] = c11.x; }
    if (23u < cTri) { camBlockPartials[outOff + 23u] = c11.y; }
    if (24u < cTri) { camBlockPartials[outOff + 24u] = c12.x; }
    if (25u < cTri) { camBlockPartials[outOff + 25u] = c12.y; }
    if (26u < cTri) { camBlockPartials[outOff + 26u] = c13.x; }
    if (27u < cTri) { camBlockPartials[outOff + 27u] = c13.y; }
    if (28u < cTri) { camBlockPartials[outOff + 28u] = c14.x; }
    if (29u < cTri) { camBlockPartials[outOff + 29u] = c14.y; }
    if (30u < cTri) { camBlockPartials[outOff + 30u] = c15.x; }
    if (31u < cTri) { camBlockPartials[outOff + 31u] = c15.y; }
    if (32u < cTri) { camBlockPartials[outOff + 32u] = c16.x; }
    if (33u < cTri) { camBlockPartials[outOff + 33u] = c16.y; }
    if (34u < cTri) { camBlockPartials[outOff + 34u] = c17.x; }
    if (35u < cTri) { camBlockPartials[outOff + 35u] = c17.y; }
  }
}

// ---------------------------------------------------------------------------
// 4a. reducePoses: 1 workgroup per image -> outY[poseStart..+k] = sum Jy^T * s
// Bindings: U0, S2, S16, S1, S10, S15 (read), S19 (rw)  [6 storage]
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
    let img = imgStatic[imgIdx];
    k = min(img.poseLen, MAX_POSE_FREE);
    obsStart = img.obsStart;
    obsEnd = img.obsEnd;
    if (k > 0u) {
      pStart = u32(img.poseStart);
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
      let ev = obsEvalR[o];
      if (ev.valid == 0u) { continue; }
      let s0 = ev.s0;
      let s1 = ev.s1;
      let csrBase = obsStatic[o].csrStart;
      for (var i = 0u; i < k; i++) {
        let e = obsJyR[csrBase + i];
        let x = e.x * s0 + e.y * s1;
        let s = acc[i];
        let t = s + x;
        if (abs(s) >= abs(x)) {
          comp[i] += (s - t) + x;
        } else {
          comp[i] += (x - t) + s;
        }
        acc[i] = t;
      }
    }
  }

  // Single 6-step parallel tree reduction (7 barriers vs 24).
  let base = tid * 8u;
  wgVec[base + 0u] = acc[0] + comp[0];
  wgVec[base + 1u] = acc[1] + comp[1];
  wgVec[base + 2u] = acc[2] + comp[2];
  wgVec[base + 3u] = acc[3] + comp[3];
  wgVec[base + 4u] = acc[4] + comp[4];
  wgVec[base + 5u] = acc[5] + comp[5];
  workgroupBarrier();
  for (var stride = 32u; stride > 0u; stride >>= 1u) {
    if (tid < stride) {
      let dst = tid * 8u;
      let src = (tid + stride) * 8u;
      for (var j = 0u; j < 6u; j++) {
        wgVec[dst + j] += wgVec[src + j];
      }
    }
    workgroupBarrier();
  }
  if (tid == 0u && isActive) {
    for (var j = 0u; j < k; j++) {
      outY[pStart + j] = wgVec[j];
    }
  }
}

// ---------------------------------------------------------------------------
// 4b. reduceCamsChunked: 1 workgroup per cam chunk -> camPartials[outOff*8+i]
// Bindings: U0, S18, S17, S3, S1, S2, S10, S15 (read), S22 (rw)  [8 storage]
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
    let cam = camStatic[ch.x];
    cLen = min(cam.numFree, MAX_CAM_FREE);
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
      let ev = obsEvalR[o];
      if (ev.valid == 0u) { continue; }
      let obs = obsStatic[o];
      let pLen = imgStatic[obs.img].poseLen;
      let cBase = obs.csrStart + pLen;
      let s0 = ev.s0;
      let s1 = ev.s1;
      for (var i = 0u; i < cLen; i++) {
        let e = obsJyR[cBase + i];
        let x = e.x * s0 + e.y * s1;
        let s = acc[i];
        let t = s + x;
        if (abs(s) >= abs(x)) {
          comp[i] += (s - t) + x;
        } else {
          comp[i] += (x - t) + s;
        }
        acc[i] = t;
      }
    }
  }

  // Single 6-step parallel tree reduction (7 barriers vs 32).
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
  for (var stride = 32u; stride > 0u; stride >>= 1u) {
    if (tid < stride) {
      let dst = tid * 8u;
      let src = (tid + stride) * 8u;
      for (var j = 0u; j < 8u; j++) {
        wgVec[dst + j] += wgVec[src + j];
      }
    }
    workgroupBarrier();
  }
  if (tid == 0u && isActive) {
    for (var j = 0u; j < cLen; j++) {
      camPartials[outOff + j] = wgVec[j];
    }
  }
}

// ---------------------------------------------------------------------------
// 5. schurMatVecPoints: 1 thread per point -> obsEval.s = Jy*vec - Jx*Vinv*b
// Bindings: U0, S9, S1, S15, S14, S24 (read), S6 (rw)  [6 storage]
// ---------------------------------------------------------------------------
@compute @workgroup_size(64)
fn schurMatVecPoints(@builtin(global_invocation_id) gid: vec3u) {
  let p = gid.x;
  if (p >= uniforms.numPts) { return; }

  let start = ptPtr[p];
  let end = ptPtr[p + 1u];
  var b = vec3f(0.0);

  for (var o = start; o < end; o++) {
    let ev = obsEvalRW[o];
    if (ev.valid == 0u) {
      obsEvalRW[o].s0 = 0.0;
      obsEvalRW[o].s1 = 0.0;
      continue;
    }
    let obs = obsStatic[o];
    let csrBase = obs.csrStart;
    var jv0 = 0.0;
    var jv1 = 0.0;
    for (var i = 0u; i < obs.csrLen; i++) {
      let e = obsJyR[csrBase + i];
      let vi = inY[bitcast<u32>(e.z)];
      jv0 += e.x * vi;
      jv1 += e.y * vi;
    }
    obsEvalRW[o].s0 = jv0;
    obsEvalRW[o].s1 = jv1;
    b += ev.jx0 * jv0 + ev.jx1 * jv1;
  }

  let vi = ptVinvR[p];
  let t = vec3f(
    vi.v00 * b.x + vi.v01 * b.y + vi.v02 * b.z,
    vi.v01 * b.x + vi.v11 * b.y + vi.v12 * b.z,
    vi.v02 * b.x + vi.v12 * b.y + vi.v22 * b.z,
  );

  for (var o = start; o < end; o++) {
    let ev = obsEvalRW[o];
    if (ev.valid == 0u) { continue; }
    obsEvalRW[o].s0 = ev.s0 - dot(ev.jx0, t);
    obsEvalRW[o].s1 = ev.s1 - dot(ev.jx1, t);
  }
}

// ---------------------------------------------------------------------------
// 6. backSubstituteX: deltaX_p = -Vinv_p * gX_p - Vinv_p * (W_p^T * deltaY)
// Bindings: U0, S9, S1, S15, S10, S14, S24 (read), S25, S8 (rw)  [8 storage]
// ---------------------------------------------------------------------------
@compute @workgroup_size(64)
fn backSubstituteX(
  @builtin(global_invocation_id) gid: vec3u,
  @builtin(local_invocation_id) lid: vec3u,
  @builtin(workgroup_id) wid: vec3u,
) {
  let p = gid.x;
  var bad = 0u;

  if (p < uniforms.numPts) {
    let start = ptPtr[p];
    let end = ptPtr[p + 1u];
    var wt0 = 0.0;
    var wt1 = 0.0;
    var wt2 = 0.0;

    for (var o = start; o < end; o++) {
      let ev = obsEvalR[o];
      if (ev.valid == 0u) { continue; }
      let obs = obsStatic[o];
      let csrBase = obs.csrStart;
      var jv0 = 0.0;
      var jv1 = 0.0;
      for (var i = 0u; i < obs.csrLen; i++) {
        let e = obsJyR[csrBase + i];
        let dyi = inY[bitcast<u32>(e.z)];
        jv0 += e.x * dyi;
        jv1 += e.y * dyi;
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
      bad = 1u;
      deltaXRW[p] = vec4f(0.0);
    } else {
      deltaXRW[p] = vec4f(dx0, dx1, dx2, 1.0);
    }
  }

  let anyBad = wgReduceOrU32(lid.x, bad);
  if (lid.x == 0u) {
    wgStats[wid.x] = vec4f(0.0, 0.0, 0.0, f32(anyBad));
  }
}

// ---------------------------------------------------------------------------
// 7. evalModelChange: predicted decrease -(r^T J d + 0.5 ||J d||^2)
// Bindings: U0, S1, S10, S15, S26, S24 (read), S8 (rw)  [6 storage]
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

  if (o < uniforms.numObs) {
    let ev = obsEvalR[o];
    if (ev.valid != 0u) {
      let obs = obsStatic[o];
      let dx = deltaXR[obs.pt].xyz;
      var jd0 = dot(ev.jx0, dx);
      var jd1 = dot(ev.jx1, dx);
      let csrBase = obs.csrStart;
      for (var i = 0u; i < obs.csrLen; i++) {
        let e = obsJyR[csrBase + i];
        let dyi = inY[bitcast<u32>(e.z)];
        jd0 += e.x * dyi;
        jd1 += e.y * dyi;
      }
      rJd = ev.wrx * jd0 + ev.wry * jd1;
      jdSq = jd0 * jd0 + jd1 * jd1;
    }
  }

  let pairSum = wgReduceSumPair(lid.x, rJd, jdSq);
  if (lid.x == 0u) {
    wgStats[wid.x] = vec4f(pairSum.x, pairSum.y, 0.0, 0.0);
  }
}

// ---------------------------------------------------------------------------
// 8. evalTrialCost: Soft-L1 cost & depth validity on candidate params + X+dX
// Bindings: U0, S1, S3, S4, S5, S26, S10 (read), S8 (rw)  [7 storage]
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
    let obs = obsStatic[o];
    let cam = camStatic[obs.cam];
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

    let pr = projectOnly(camOff, cam.kind, xc, yc, zc);
    if (pr.z > 0.5) {
      let rx = pr.x - obs.u;
      let ry = pr.y - obs.v;
      let sq = rx * rx + ry * ry;
      localCost = softL1Cost(sq);
    } else if (obsEvalR[o].valid != 0u) {
      invalid = 1u;
    }
  }

  let costSum = wgReduceSum(lid.x, localCost);
  let anyInvalid = wgReduceOrU32(lid.x, invalid);
  if (lid.x == 0u) {
    wgStats[wid.x] = vec4f(costSum, 0.0, 0.0, f32(anyInvalid));
  }
}

// ---------------------------------------------------------------------------
// 9. Resident-GPU Batched PCG (block-Jacobi preconditioned, 1 workgroup)
// Eliminates per-PCG-iteration mapAsync() round-trips.
// ---------------------------------------------------------------------------

// Solve L * L^T * z = r in place into pcgXRZ[start..start+len].z (exact match with factorBlockInPlace).
// Assumes pcgXRZ[start..start+len].y holds r; falls back to diagonal when lOff == 0xffffffffu.
fn applyPcgBlock(blk: vec4u) {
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
    for (var i = 0u; i < MAX_CAM_FREE; i++) {
      if (i < k) {
        pcgXRZ[start + i].z = pcgXRZ[start + i].y * pcgBlockData[dOff + i];
      }
    }
    return;
  }
  let kk = k * k;
  if (lOff > dataLen || kk > dataLen - lOff) {
    return;
  }
  // Forward substitution: L * y = r (store y in .z)
  for (var i = 0u; i < MAX_CAM_FREE; i++) {
    if (i < k) {
      var s = pcgXRZ[start + i].y;
      let rowOff = lOff + i * k;
      for (var j = 0u; j < MAX_CAM_FREE; j++) {
        if (j < i) {
          s -= pcgBlockData[rowOff + j] * pcgXRZ[start + j].z;
        }
      }
      pcgXRZ[start + i].z = s * pcgBlockData[dOff + i];
    }
  }
  // Backward substitution: L^T * z = y
  for (var rev = 0u; rev < MAX_CAM_FREE; rev++) {
    if (rev < k) {
      let i = k - 1u - rev;
      let val = pcgXRZ[start + i].z * pcgBlockData[dOff + i];
      pcgXRZ[start + i].z = val;
      let rowOff = lOff + i * k;
      for (var j = 0u; j < MAX_CAM_FREE; j++) {
        if (j < i) {
          pcgXRZ[start + j].z -= pcgBlockData[rowOff + j] * val;
        }
      }
    }
  }
}

// 9a. pcgInit: U27, S28(rw), S29(rw), S31(rw), S32(r), S33(r)  [5 storage]
@compute @workgroup_size(64)
fn pcgInit(@builtin(local_invocation_id) lid: vec3u) {
  let tid = lid.x;
  let numY = pcgParams.x;
  let numBlocks = pcgParams.y;

  // Initialize x=0, compute rNormSq; r is pre-loaded in pcgXRZ[i].y and damp in .w.
  var rNormLocal = 0.0;
  for (var i = tid; i < numY; i += WG_SIZE) {
    let ri = pcgXRZ[i].y;
    pcgXRZ[i].x = 0.0;
    pcgXRZ[i].z = 0.0;
    rNormLocal += ri * ri;
  }
  let rNormSq = wgReduceSum(tid, rNormLocal);
  workgroupBarrier();

  for (var b = tid; b < numBlocks; b += WG_SIZE) {
    applyPcgBlock(pcgBlocks[b]);
  }
  workgroupBarrier();

  var rzLocal = 0.0;
  for (var i = tid; i < numY; i += WG_SIZE) {
    let ri = pcgXRZ[i].y;
    let zi = pcgXRZ[i].z;
    inYRW[i] = zi;
    rzLocal += ri * zi;
  }
  let rz = wgReduceSum(tid, rzLocal);

  if (tid == 0u) {
    let tolSq = pcgScalars[3];
    let done = select(0.0, 1.0, rNormSq <= tolSq || !isFiniteF32(rz) || rNormSq <= 1e-24);
    pcgScalars[0] = rz;
    pcgScalars[1] = 0.0;
    pcgScalars[2] = rNormSq;
    pcgScalars[4] = done;
    pcgScalars[5] = 0.0;
    pcgScalars[6] = 0.0;
    pcgScalars[7] = select(1.0, 0.0, isFiniteF32(rz));
    if (done > 0.5) {
      pcgIndirect[0] = 0u;
      pcgIndirect[4] = 0u;
      pcgIndirect[8] = 0u;
    }
  }
}

// 9b. pcgFoldApAndDot: U27, S3(r), S18(r), S24(r), S28(rw), S29(rw), S30(r), S34(r)  [7 storage]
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

  // Fold camPartialsR deterministically on lane 0 (few chunks/free params).
  if (!done && tid == 0u && numCamChunks > 0u) {
    for (var ch = 0u; ch < numCamChunks; ch++) {
      let cInfo = camChunks[ch];
      let cam = camStatic[cInfo.x];
      let cLen = cam.numFree;
      if (cLen == 0u) { continue; }
      let start = u32(cam.blockStart);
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
        pcgIndirect[0] = 0u;
        pcgIndirect[4] = 0u;
        pcgIndirect[8] = 0u;
        if (pcgScalars[6] < 0.5) {
          pcgScalars[7] = 0.0;
        }
      }
    }
  }
}

// 9c. pcgStepUpdate: U27, S28(rw), S29(rw), S31(rw), S32(r), S33(r), S35(r)  [6 storage]
@compute @workgroup_size(64)
fn pcgStepUpdate(@builtin(local_invocation_id) lid: vec3u) {
  let tid = lid.x;
  let numY = pcgParams.x;
  let numBlocks = pcgParams.y;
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
      let pi = inYRW[i];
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
  workgroupBarrier();

  let convergedEarly =
    wasDone ||
    badAlpha ||
    !isFiniteF32(rNormSq) ||
    rNormSq <= tolSq ||
    iter >= maxIters ||
    (iter >= 2.0 && qCur != 0.0 && (iter * (qCur - qPrev)) / qCur < 0.1);

  if (!convergedEarly) {
    for (var b = tid; b < numBlocks; b += WG_SIZE) {
      applyPcgBlock(pcgBlocks[b]);
    }
  }
  workgroupBarrier();

  var rzNewLocal = 0.0;
  if (!convergedEarly) {
    for (var i = tid; i < numY; i += WG_SIZE) {
      rzNewLocal += pcgXRZ[i].y * pcgXRZ[i].z;
    }
  }
  let rzNew = wgReduceSum(tid, rzNewLocal);
  let badBeta = !isFiniteF32(rzNew);
  let beta = select(rzNew / max(rz, 1e-30), 0.0, badBeta);

  if (!convergedEarly) {
    for (var i = tid; i < numY; i += WG_SIZE) {
      inYRW[i] = pcgXRZ[i].z + beta * inYRW[i];
    }
  }

  if (tid == 0u) {
    if (wasDone) {
      pcgScalars[4] = doneFlag;
    } else if (convergedEarly) {
      pcgScalars[2] = rNormSq;
      pcgScalars[4] = 1.0;
      pcgIndirect[0] = 0u;
      pcgIndirect[4] = 0u;
      pcgIndirect[8] = 0u;
      pcgScalars[5] = qCur;
      pcgScalars[6] = iter;
      if (badAlpha || !isFiniteF32(rNormSq)) {
        pcgScalars[7] = 0.0;
      }
    } else {
      pcgScalars[0] = rzNew;
      pcgScalars[2] = rNormSq;
      pcgScalars[4] = select(0.0, 1.0, badBeta);
      if (badBeta) {
        pcgIndirect[0] = 0u;
        pcgIndirect[4] = 0u;
        pcgIndirect[8] = 0u;
      }
      pcgScalars[5] = qCur;
      pcgScalars[6] = iter;
      if (badBeta) {
        pcgScalars[7] = 0.0;
      }
    }
  }
}
`;const To=new WeakMap;function tn(n,e){return{binding:n,visibility:GPUShaderStage.COMPUTE,buffer:{type:e}}}async function ot(n,e,t,o){const r=n.createBindGroupLayout({label:`keystone-ba:${t}:bgl`,entries:o}),u=n.createPipelineLayout({label:`keystone-ba:${t}:pl`,bindGroupLayouts:[r]}),s=await n.createComputePipelineAsync({label:`keystone-ba:${t}`,layout:u,compute:{module:e,entryPoint:t}});return{layout:r,pipeline:s}}function Ys(n){const e=To.get(n);if(e)return e;const t=(async()=>{n.pushErrorScope("validation"),n.pushErrorScope("out-of-memory");try{const o=n.createShaderModule({label:"keystone-gpu-schur-ba",code:Vs}),r=tn(0,"uniform"),[u,s,l,i,a,c,f,d,p,g,y,B,w,m]=await Promise.all([ot(n,o,"evalObs",[r,tn(1,"read-only-storage"),tn(2,"read-only-storage"),tn(3,"read-only-storage"),tn(4,"read-only-storage"),tn(5,"read-only-storage"),tn(6,"storage"),tn(7,"storage"),tn(8,"storage")]),ot(n,o,"reducePoints",[r,tn(9,"read-only-storage"),tn(10,"read-only-storage"),tn(11,"storage"),tn(8,"storage")]),ot(n,o,"invertPointsAndRhsObs",[r,tn(9,"read-only-storage"),tn(12,"read-only-storage"),tn(13,"storage"),tn(6,"storage"),tn(8,"storage")]),ot(n,o,"buildPoseBlocks",[r,tn(2,"read-only-storage"),tn(16,"read-only-storage"),tn(1,"read-only-storage"),tn(10,"read-only-storage"),tn(15,"read-only-storage"),tn(20,"storage"),tn(21,"storage")]),ot(n,o,"buildCamBlocksChunked",[r,tn(18,"read-only-storage"),tn(3,"read-only-storage"),tn(17,"read-only-storage"),tn(1,"read-only-storage"),tn(2,"read-only-storage"),tn(10,"read-only-storage"),tn(15,"read-only-storage"),tn(23,"storage")]),ot(n,o,"reducePoses",[r,tn(2,"read-only-storage"),tn(16,"read-only-storage"),tn(1,"read-only-storage"),tn(10,"read-only-storage"),tn(15,"read-only-storage"),tn(19,"storage")]),ot(n,o,"reduceCamsChunked",[r,tn(18,"read-only-storage"),tn(17,"read-only-storage"),tn(3,"read-only-storage"),tn(1,"read-only-storage"),tn(2,"read-only-storage"),tn(10,"read-only-storage"),tn(15,"read-only-storage"),tn(22,"storage")]),ot(n,o,"schurMatVecPoints",[r,tn(9,"read-only-storage"),tn(1,"read-only-storage"),tn(15,"read-only-storage"),tn(14,"read-only-storage"),tn(24,"read-only-storage"),tn(6,"storage")]),ot(n,o,"backSubstituteX",[r,tn(9,"read-only-storage"),tn(1,"read-only-storage"),tn(15,"read-only-storage"),tn(10,"read-only-storage"),tn(14,"read-only-storage"),tn(24,"read-only-storage"),tn(25,"storage"),tn(8,"storage")]),ot(n,o,"evalModelChange",[r,tn(1,"read-only-storage"),tn(10,"read-only-storage"),tn(15,"read-only-storage"),tn(26,"read-only-storage"),tn(24,"read-only-storage"),tn(8,"storage")]),ot(n,o,"evalTrialCost",[r,tn(1,"read-only-storage"),tn(3,"read-only-storage"),tn(4,"read-only-storage"),tn(5,"read-only-storage"),tn(26,"read-only-storage"),tn(10,"read-only-storage"),tn(8,"storage")]),ot(n,o,"pcgInit",[tn(27,"uniform"),tn(28,"storage"),tn(29,"storage"),tn(31,"storage"),tn(32,"read-only-storage"),tn(33,"read-only-storage"),tn(36,"storage")]),ot(n,o,"pcgFoldApAndDot",[tn(27,"uniform"),tn(3,"read-only-storage"),tn(18,"read-only-storage"),tn(24,"read-only-storage"),tn(28,"storage"),tn(29,"storage"),tn(30,"read-only-storage"),tn(34,"read-only-storage"),tn(36,"storage")]),ot(n,o,"pcgStepUpdate",[tn(27,"uniform"),tn(28,"storage"),tn(29,"storage"),tn(31,"storage"),tn(32,"read-only-storage"),tn(33,"read-only-storage"),tn(35,"read-only-storage"),tn(36,"storage")])]),S=await n.popErrorScope(),P=await n.popErrorScope();return S||P?null:{evalObs:u,reducePoints:s,invertPointsAndRhsObs:l,buildPoseBlocks:i,buildCamBlocksChunked:a,reducePoses:c,reduceCamsChunked:f,schurMatVecPoints:d,backSubstituteX:p,evalModelChange:g,evalTrialCost:y,pcgInit:B,pcgFoldApAndDot:w,pcgStepUpdate:m}}catch{try{await n.popErrorScope()}catch{}try{await n.popErrorScope()}catch{}return null}})();return To.set(n,t),t}function Ws(n,e,t,o,r){const u=n.createBuffer({label:`keystone-ba:${t}`,size:o,usage:r});return e.push(u),u}function ct(n,e,t){t instanceof ArrayBuffer?n.queue.writeBuffer(e,0,t):n.queue.writeBuffer(e,0,t.buffer,t.byteOffset,t.byteLength)}function Hs(n,e,t){return n.createBindGroup({layout:e.layout,entries:t.map(([o,r])=>({binding:o,resource:{buffer:r}}))})}function ba(n){const{pointCount:e,alive:t,numKeypoints:o,pointOf:r}=n,u=new Int32Array(e);let s=0;for(let d=0;d<e;d++)t[d]&&(s+=1);for(let d=0;d<o;d++){const p=r[d];p>=0&&t[p]&&(u[p]+=1)}const l=new Int32Array(e+1);for(let d=0;d<e;d++)l[d+1]=l[d]+u[d];const i=l[e],a=new Int32Array(i),c=new Int32Array(i),f=new Int32Array(l.subarray(0,e));for(let d=0;d<o;d++){const p=r[d];if(p>=0&&t[p]){const g=f[p]++;a[g]=d,c[g]=p}}return{numLivePoints:s,obsKp:a,obsPt:c,ptPtr:l}}const Uo=64,to=12,Kt=8,vr=36,Ro=2048,Xr=128,Fo=1e-6,Go=32;function Ks(n){for(let e=0;e<n.numCameras;e++){const t=n.cameraModel[e];if(t!==Nn.SIMPLE_PINHOLE&&t!==Nn.PINHOLE&&t!==Nn.SIMPLE_RADIAL&&t!==Nn.RADIAL&&t!==Nn.OPENCV)return!1}return!0}function Xs(n,e,t){const{obsKp:o,ptPtr:r}=t.existingCsr??ba(n),u=t.existingCsr!==void 0,s=[],l=[],i=[],a=[0],c=[];for(let F=0;F<n.pointCount;F++){if(!n.alive[F])continue;const z=r[F],Y=r[F+1];c.length=0;let W=!0,K=-1;for(let un=z;un<Y;un++){const bn=o[un];if(u&&n.pointOf[bn]!==F)continue;const nn=n.imageOf[bn];n.registered[nn]&&(t.includeImages&&!t.includeImages[nn]||(nn<K&&(W=!1),K=nn,c.push(bn)))}if(c.length<2)continue;W||c.sort((un,bn)=>n.imageOf[un]-n.imageOf[bn]);const X=s.length;s.push(F);for(let un=0;un<c.length;un++)l.push(c[un]),i.push(X);a.push(l.length)}const f=s.length,d=l.length,p=Int32Array.from(l),g=Int32Array.from(i),y=Int32Array.from(a),B=new Int32Array(d),w=new Int32Array(d),m=new Uint8Array(n.numImages),S=new Uint8Array(n.numCameras),P=new Uint32Array(n.numImages),T=new Uint32Array(n.numCameras);for(let F=0;F<d;F++){const z=n.imageOf[p[F]];B[F]=z;const Y=n.imageCamera[z];w[F]=Y,m[z]=1,S[Y]=1,P[z]+=1,T[Y]+=1}const x=new Uint8Array(n.numImages*6);for(let F=0;F<n.numImages;F++)if(!m[F]||e.constantPose[F])for(let z=0;z<6;z++)x[F*6+z]=1;for(const F of e.fixedTranslation)F.image>=0&&F.image<n.numImages&&(x[F.image*6+3+F.axis]=1);let M=0;const O=new Int32Array(n.numImages*6).fill(-1),v=new Int32Array(n.numImages).fill(-1),b=new Int32Array(n.numImages),h=new Int32Array(n.numImages);let A=0;for(let F=0;F<n.numImages;F++){let z=0;for(let Y=0;Y<6;Y++)x[F*6+Y]||(z===0&&(v[F]=M),O[F*6+Y]=M++,z+=1);b[F]=z,h[F]=A,A+=z*z}const C=new Array(n.numCameras),E=new Int32Array(n.numCameras*Hn).fill(-1),U=new Int32Array(n.numCameras).fill(-1),_=new Int32Array(n.numCameras);let k=0;for(let F=0;F<n.numCameras;F++){if(!S[F]||t.constantCamera?.[F]){C[F]=[],_[F]=k;continue}const z=fo(n.cameraModel[F],t.refineFocalLength,t.refinePrincipalPoint,t.refineExtraParams);if(C[F]=z,_[F]=k,z.length>0){U[F]=M;for(let Y=0;Y<z.length;Y++)E[F*Hn+z[Y]]=M++;k+=z.length*z.length}}const I=new Int32Array(n.numImages+1);for(let F=0;F<n.numImages;F++)I[F+1]=I[F]+P[F];const R=new Uint32Array(d),G=new Uint32Array(n.numImages);for(let F=0;F<n.numImages;F++)G[F]=I[F];const q=new Int32Array(n.numCameras+1);for(let F=0;F<n.numCameras;F++)q[F+1]=q[F]+T[F];const D=new Uint32Array(d),N=new Uint32Array(n.numCameras);for(let F=0;F<n.numCameras;F++)N[F]=q[F];const L=new Int32Array(d+1);for(let F=0;F<d;F++){const z=B[F],Y=w[F];R[G[z]++]=F,D[N[Y]++]=F,L[F+1]=L[F]+b[z]+C[Y].length}const j=[],H=[];for(let F=0;F<n.numCameras;F++){if(C[F].length===0)continue;const z=q[F],Y=q[F+1];for(let W=z;W<Y;W+=Ro){const K=Math.min(W+Ro,Y),X=j.length;j.push(F),H.push(F,W,K,X)}}return{activePts:s,numPts:f,numObs:d,numY:M,obsKp:p,obsPt:g,obsImg:B,obsCam:w,activePtPtr:y,usedImg:m,usedCam:S,poseParamIdx:O,imgPoseStart:v,imgPoseLen:b,poseBlockOff:h,totalPoseBlockCells:A,imgObsPtr:I,imgObsList:R,camFreeCols:C,camParamIdx:E,camBlockStart:U,camBlockOff:_,totalCamBlockCells:k,camObsPtr:q,camObsList:D,camChunks:Uint32Array.from(H),camChunkCam:Int32Array.from(j),numCamChunks:j.length,obsPtr:L}}function Zs(n,e,t,o,r,u,s,l,i){return{obsStaticBytes:Math.max(32,n*32),imgStaticBytes:Math.max(48,o*48),camStaticBytes:Math.max(112,r*112),sceneParamsBytes:Math.max(48,(o+r)*to*4),ptXyzBytes:Math.max(16,e*16),obsEvalBytes:Math.max(48,n*48),obsJyBytes:Math.max(16,s*16),wgStatsBytes:Math.max(16,i*16),ptPtrBytes:Math.max(16,(e+1)*4),ptNormalBytes:Math.max(48,e*48),ptVinvBytes:Math.max(48,e*48),imgObsListBytes:Math.max(16,n*4),camObsListBytes:Math.max(16,n*4),camChunksBytes:Math.max(16,u*16),vecYBytes:Math.max(16,t*4),poseBlocksBytes:Math.max(16,l*4),camPartialsBytes:Math.max(16,u*Kt*4),camBlockPartialsBytes:Math.max(16,u*vr*4),deltaXBytes:Math.max(16,e*16)}}function $s(n,e,t,o,r){const u=n.maxStorageBufferBindingSize,s=n.maxBufferSize,l=n.maxComputeWorkgroupsPerDimension;if(t>l||o>l||r>l)return!1;const i=Object.values(e);for(const a of i)if(a>u||a>s)return!1;return!0}function Js(n,e,t,o,r){const{numPts:u,numObs:s,numY:l,obsKp:i,obsPt:a,obsImg:c,obsCam:f,activePtPtr:d,poseParamIdx:p,imgPoseStart:g,imgPoseLen:y,poseBlockOff:B,imgObsPtr:w,camFreeCols:m,camParamIdx:S,camBlockStart:P,camBlockOff:T,camObsPtr:x,numCamChunks:M,obsPtr:O}=e,v=new ArrayBuffer(t.obsStaticBytes),b=new Uint32Array(v),h=new Float32Array(v);for(let I=0;I<s;I++){const R=I*8,G=i[I],q=f[I];b[R]=a[I],b[R+1]=c[I],b[R+2]=q,b[R+3]=O[I],h[R+4]=n.xy[G*2]-o[q],h[R+5]=n.xy[G*2+1]-r[q],b[R+6]=O[I+1]-O[I],b[R+7]=0}const A=new Int32Array(t.imgStaticBytes/4);for(let I=0;I<n.numImages;I++){const R=I*12,G=I*6;A[R]=p[G],A[R+1]=p[G+1],A[R+2]=p[G+2],A[R+3]=p[G+3],A[R+4]=p[G+4],A[R+5]=p[G+5],A[R+6]=w[I],A[R+7]=w[I+1],A[R+8]=g[I],A[R+9]=y[I],A[R+10]=B[I],A[R+11]=0}const C=new Int32Array(t.camStaticBytes/4);for(let I=0;I<n.numCameras;I++){const R=I*28,G=m[I];C[R]=n.cameraModel[I],C[R+1]=x[I],C[R+2]=x[I+1],C[R+3]=T[I],C[R+4]=G.length,C[R+5]=P[I],C[R+6]=0,C[R+7]=0;const q=I*Hn;for(let D=0;D<Hn;D++)C[R+8+D]=S[q+D];for(let D=0;D<G.length&&D<Kt;D++)C[R+20+D]=G[D]}const E=new ArrayBuffer(32),U=new Uint32Array(E),_=new Float32Array(E);U[0]=s,U[1]=u,U[2]=l,U[3]=n.numImages,U[4]=n.numCameras,U[5]=M,_[6]=1e-4,_[7]=jt;const k=new Uint32Array(d.buffer,d.byteOffset,d.length);return{obsStaticBufData:v,imgStaticData:A,camStaticData:C,uniformsData:E,uniformsU32:U,uniformsF32:_,ptPtrU32:k}}function Qs(n,e,t,o){let r=0,u=0;for(let s=0;s<n;s++){const l=t[s];l>0&&(r+=1,u+=l*l+l)}for(let s=0;s<e;s++){const l=o[s].length;l>0&&(r+=1,u+=l*l+l)}return{pcgBlockCount:r,pcgDataLen:u}}function ni(n,e,t,o,r,u,s,l,i,a,c,f){const{imgPoseLen:d,imgPoseStart:p,poseBlockOff:g,camFreeCols:y,camBlockStart:B,camBlockOff:w}=t;let m=0,S=0;for(let P=0;P<n;P++){const T=d[P];if(T===0)continue;const x=p[P],M=m*4;if(o[P]){const O=S,v=g[P];for(let h=0;h<T*T;h++)f[O+h]=r[v+h];S+=T*T;const b=S;for(let h=0;h<T;h++)f[b+h]=u[P*6+h];S+=T,c[M]=x,c[M+1]=T,c[M+2]=O,c[M+3]=b}else{c[M]=x,c[M+1]=T,c[M+2]=4294967295,c[M+3]=S;for(let O=0;O<T;O++)f[S+O]=a[x+O];S+=T}m+=1}for(let P=0;P<e;P++){const T=y[P].length;if(T===0)continue;const x=B[P],M=m*4;if(s[P]){const O=S,v=w[P];for(let h=0;h<T*T;h++)f[O+h]=l[v+h];S+=T*T;const b=S;for(let h=0;h<T;h++)f[b+h]=i[P*Hn+h];S+=T,c[M]=x,c[M+1]=T,c[M+2]=O,c[M+3]=b}else{c[M]=x,c[M+1]=T,c[M+2]=4294967295,c[M+3]=S;for(let O=0;O<T;O++)f[S+O]=a[x+O];S+=T}m+=1}return S}function ei(n,e){if(e===0)return[0,0,0];const t=new Float64Array(e),o=new Float64Array(e),r=new Float64Array(e);for(let s=0;s<e;s++)t[s]=n[s*3],o[s]=n[s*3+1],r[s]=n[s*3+2];t.sort(),o.sort(),r.sort();const u=e>>1;return[Number.isFinite(t[u])?t[u]:0,Number.isFinite(o[u])?o[u]:0,Number.isFinite(r[u])?r[u]:0]}function ha(n){return n===Nn.PINHOLE||n===Nn.OPENCV?[2,3]:[1,2]}function Do(n,e,t,o,r,u,s){for(let l=0;l<r;l++)n[e+l*r+l]+=u[s+l];for(let l=0;l<r;l++)for(let i=0;i<=l;i++){let a=n[e+l*r+i];for(let c=0;c<i;c++)a-=n[e+l*r+c]*n[e+i*r+c];if(l===i){if(!(a>1e-18)||!Number.isFinite(a))return!1;const c=Math.sqrt(a);n[e+l*r+l]=c,t[o+l]=1/c}else n[e+l*r+i]=a*t[o+i]}return!0}function No(n,e,t,o,r,u){const s=new Float64Array(2);let l=0,i=0,a=0;for(let c=0;c<e.numObs;c++){const f=e.obsKp[c],d=e.obsImg[c],p=e.obsCam[c],g=e.obsPt[c],y=d*9,B=d*3,w=g*3,m=u[w],S=u[w+1],P=u[w+2],T=t[y]*m+t[y+1]*S+t[y+2]*P+o[B],x=t[y+3]*m+t[y+4]*S+t[y+5]*P+o[B+1],M=t[y+6]*m+t[y+7]*S+t[y+8]*P+o[B+2];if(!(M>jt)||!qt(r,p,n.cameraModel[p],T,x,M,s,0))continue;const O=s[0]-n.xy[f*2],v=s[1]-n.xy[f*2+1],b=O*O+v*v;l+=b/(Math.sqrt(1+b)+1),i+=Math.sqrt(b),a+=1}return{cost:l,meanErr:a>0?i/a:0}}function wa(n,e,t,o,r,u,s){const l=n.numImages;for(let a=0;a<l;a++){const c=a*9,f=a*3,d=a*to;s[d]=e[c],s[d+1]=e[c+1],s[d+2]=e[c+2],s[d+3]=e[c+3],s[d+4]=e[c+4],s[d+5]=e[c+5],s[d+6]=e[c+6],s[d+7]=e[c+7],s[d+8]=e[c+8],s[d+9]=t[f],s[d+10]=t[f+1],s[d+11]=t[f+2]}const i=l*to;for(let a=0;a<n.numCameras;a++){const c=a*Hn,f=i+a*Hn,[d,p]=ha(n.cameraModel[a]);for(let g=0;g<Hn;g++)s[f+g]=o[c+g];s[f+d]=o[c+d]-r[a],s[f+p]=o[c+p]-u[a]}}function ti(n,e,t,o,r,u,s,l,i,a,c,f,d){wa(n,e,t,o,r,u,s);for(let p=0;p<i;p++){const g=p*3,y=p*4;d[y]=l[g]-a,d[y+1]=l[g+1]-c,d[y+2]=l[g+2]-f,d[y+3]=0}}function po(n,e,t,o,r,u,s){const l=n*n+e*e+t*t;let i,a;if(l<1e-12)i=1-l/6,a=.5-l/24;else{const I=Math.sqrt(l);i=Math.sin(I)/I,a=(1-Math.cos(I))/l}const c=n*n,f=e*e,d=t*t,p=n*e,g=n*t,y=e*t,B=1-a*(f+d),w=a*p-i*t,m=a*g+i*e,S=a*p+i*t,P=1-a*(c+d),T=a*y-i*n,x=a*g-i*e,M=a*y+i*n,O=1-a*(c+f),v=o[r],b=o[r+1],h=o[r+2],A=o[r+3],C=o[r+4],E=o[r+5],U=o[r+6],_=o[r+7],k=o[r+8];u[s]=B*v+w*A+m*U,u[s+1]=B*b+w*C+m*_,u[s+2]=B*h+w*E+m*k,u[s+3]=S*v+P*A+T*U,u[s+4]=S*b+P*C+T*_,u[s+5]=S*h+P*E+T*k,u[s+6]=x*v+M*A+O*U,u[s+7]=x*b+M*C+O*_,u[s+8]=x*h+M*E+O*k}function ri(n,e,t,o,r,u,s,l){const i=o*u-r*r,a=-(e*u-r*t),c=e*r-o*t,f=n*u-t*t,d=-(n*r-e*t),p=n*o-e*e,g=n*i+e*a+t*c;if(!Number.isFinite(g)||Math.abs(g)<=1e-30)return!1;const y=1/g;return s[l]=i*y,s[l+1]=a*y,s[l+2]=c*y,s[l+3]=a*y,s[l+4]=f*y,s[l+5]=d*y,s[l+6]=c*y,s[l+7]=d*y,s[l+8]=p*y,!0}function xa(n,e,t,o,r){if(o===0)return!0;const u=r&&r.length>=o?r:new Float64Array(o);for(let s=0;s<o;s++){const l=s*o;for(let i=0;i<=s;i++){const a=i*o;let c=n[l+i],f=0;for(;f+3<i;f+=4)c-=n[l+f]*n[a+f]+n[l+f+1]*n[a+f+1]+n[l+f+2]*n[a+f+2]+n[l+f+3]*n[a+f+3];for(;f<i;f++)c-=n[l+f]*n[a+f];if(s===i){if(!(c>0)||!Number.isFinite(c))return!1;const d=Math.sqrt(c);n[l+s]=d,u[s]=1/d}else n[l+i]=c*u[i]}}for(let s=0;s<o;s++){const l=s*o;let i=e[s],a=0;for(;a+3<s;a+=4)i-=n[l+a]*t[a]+n[l+a+1]*t[a+1]+n[l+a+2]*t[a+2]+n[l+a+3]*t[a+3];for(;a<s;a++)i-=n[l+a]*t[a];t[s]=i*u[s]}for(let s=o-1;s>=0;s--){const l=t[s]*u[s];if(!Number.isFinite(l))return!1;t[s]=l;const i=s*o;for(let a=0;a<s;a++)t[a]-=n[i+a]*l}return!0}function Pr(n){const e=n>0&&Number.isFinite(n)?n:0;return e<1e-6?1e-6:e>1e32?1e32:e}function oi(n){const e=new Float64Array(9);for(let t=0;t<8;t++){const o=n[0],r=n[1],u=n[2],s=n[3],l=n[4],i=n[5],a=n[6],c=n[7],f=n[8],d=l*f-i*c,p=-(s*f-i*a),g=s*c-l*a,y=o*d+r*p+u*g;if(Math.abs(y)<1e-18||!Number.isFinite(y))break;const B=1/y;e[0]=d*B,e[1]=p*B,e[2]=g*B,e[3]=-(r*f-u*c)*B,e[4]=(o*f-u*a)*B,e[5]=-(o*c-r*a)*B,e[6]=(r*i-u*l)*B,e[7]=-(o*i-u*s)*B,e[8]=(o*l-r*s)*B;for(let w=0;w<9;w++)n[w]=.5*(n[w]+e[w])}}function ai(n,e){const t=new Float64Array(n),o=new Float64Array(e*e);for(let l=0;l<e;l++)o[l*e+l]=1;for(let l=0;l<25;l++){let i=0,a=0;for(let c=0;c<e;c++){a+=t[c*e+c]*t[c*e+c];for(let f=c+1;f<e;f++){const d=t[c*e+f];i+=d*d}}if(i<=1e-24*(a+i)||i===0)break;for(let c=0;c<e-1;c++)for(let f=c+1;f<e;f++){const d=t[c*e+f];if(Math.abs(d)<=1e-24)continue;const p=t[c*e+c],g=t[f*e+f],y=(g-p)/(2*d),B=y===0?1:(y>0?1:-1)/(Math.abs(y)+Math.sqrt(y*y+1)),w=1/Math.sqrt(B*B+1),m=B*w;t[c*e+c]=p-B*d,t[f*e+f]=g+B*d,t[c*e+f]=0,t[f*e+c]=0;for(let S=0;S<e;S++){if(S===c||S===f)continue;const P=t[S*e+c],T=t[S*e+f],x=w*P-m*T,M=m*P+w*T;t[S*e+c]=x,t[c*e+S]=x,t[S*e+f]=M,t[f*e+S]=M}for(let S=0;S<e;S++){const P=o[S*e+c],T=o[S*e+f];o[S*e+c]=w*P-m*T,o[S*e+f]=m*P+w*T}}}let r=0,u=t[0];for(let l=1;l<e;l++){const i=t[l*e+l];i<u&&(u=i,r=l)}const s=new Float64Array(e);for(let l=0;l<e;l++)s[l]=o[l*e+r];return s}async function si(n,e,t,o){if(!n||!Ks(e))return null;const r=await Ys(n);if(!r)return null;const u=o.gradientTolerance??1e-4,s=Xs(e,t,o),{activePts:l,numPts:i,numObs:a,numY:c,usedImg:f,usedCam:d,poseParamIdx:p,imgPoseStart:g,imgPoseLen:y,poseBlockOff:B,totalPoseBlockCells:w,imgObsList:m,camFreeCols:S,camParamIdx:P,camBlockStart:T,camBlockOff:x,totalCamBlockCells:M,camObsList:O,camChunks:v,camChunkCam:b,numCamChunks:h,obsPtr:A}=s;if(i===0||a===0)return{iterations:0,initialCost:0,finalCost:0,numObservations:0,meanReprojErrorPx:0,converged:!0};for(let $=0;$<e.numCameras;$++)if(d[$]&&e.cameraModel[$]>Nn.OPENCV)return null;const C=Math.ceil(a/Uo),E=Math.ceil(i/Uo),U=Math.max(C,E),_=A[a],k=Zs(a,i,c,e.numImages,e.numCameras,h,_,w,U);if(!$s(n.limits,k,U,e.numImages,h))return null;const I=new Float64Array(e.rotation),R=new Float64Array(e.translation),G=new Float64Array(e.cameraParams),q=new Float64Array(i*3);for(let $=0;$<i;$++){const rn=l[$]*3,wn=e.xyz[rn],cn=e.xyz[rn+1],Tn=e.xyz[rn+2];if(!Number.isFinite(wn)||!Number.isFinite(cn)||!Number.isFinite(Tn))return null;q[$*3]=wn,q[$*3+1]=cn,q[$*3+2]=Tn}const[D,N,L]=ei(q,i),j=new Float64Array(e.numImages*3);for(let $=0;$<e.numImages;$++){const rn=$*9,wn=$*3;j[wn]=R[wn]+I[rn]*D+I[rn+1]*N+I[rn+2]*L,j[wn+1]=R[wn+1]+I[rn+3]*D+I[rn+4]*N+I[rn+5]*L,j[wn+2]=R[wn+2]+I[rn+6]*D+I[rn+7]*N+I[rn+8]*L}const H=new Float64Array(e.numCameras),F=new Float64Array(e.numCameras);for(let $=0;$<e.numCameras;$++){const[rn,wn]=ha(e.cameraModel[$]);H[$]=G[$*Hn+rn],F[$]=G[$*Hn+wn]}const z=No(e,s,I,R,G,q),Y=z.cost;if(!Number.isFinite(Y))return null;const W=new Float64Array(I.length),K=new Float64Array(j.length),X=new Float64Array(G.length),un=new Float64Array(q.length),bn=Js(e,s,k,H,F),{uniformsData:nn,uniformsF32:Bn}=bn,Mn=new Float32Array(k.sceneParamsBytes/4),Pn=new Float32Array(k.ptXyzBytes/4),te=[],dn=($,rn,wn)=>Ws(n,te,$,rn,wn);try{const $=dn("uniforms",32,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST),rn=dn("obsStatic",k.obsStaticBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),wn=dn("imgStatic",k.imgStaticBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),cn=dn("camStatic",k.camStaticBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),Tn=dn("sceneParams",k.sceneParamsBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),In=dn("ptXyz",k.ptXyzBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),pn=dn("obsEval",k.obsEvalBytes,GPUBufferUsage.STORAGE),Z=dn("obsJy",k.obsJyBytes,GPUBufferUsage.STORAGE),kn=dn("wgStats",k.wgStatsBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),oe=dn("ptPtr",k.ptPtrBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),Kn=dn("ptNormal",k.ptNormalBytes,GPUBufferUsage.STORAGE),qe=dn("ptVinv",k.ptVinvBytes,GPUBufferUsage.STORAGE),Ve=dn("imgObsList",k.imgObsListBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),Ee=dn("camObsList",k.camObsListBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),_e=dn("camChunks",k.camChunksBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),An=dn("outY",k.vecYBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),vn=dn("inY",k.vecYBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),ce=dn("poseBlocks",k.poseBlocksBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),Xn=dn("diagY",k.vecYBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),Zn=dn("camPartials",k.camPartialsBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),qn=dn("camBlockPartials",k.camBlockPartialsBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),ae=dn("deltaX",k.deltaXBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),ue=dn("wgStatsStage",k.wgStatsBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),at=dn("wgStatsStage2",k.wgStatsBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),ke=dn("outYStage",k.vecYBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),pe=dn("poseBlocksStage",k.poseBlocksBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),Be=dn("diagYStage",k.vecYBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),De=dn("camPartialsStage",k.camPartialsBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),yt=dn("camBlockPartialsStage",k.camBlockPartialsBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),Ye=dn("deltaXStage",k.deltaXBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),{pcgBlockCount:Xe,pcgDataLen:Tt}=Qs(e.numImages,e.numCameras,y,S),lt=dn("pcgParams",16,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST),Ie=dn("pcgScalars",32,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC),Ut=dn("pcgScalarsStage",32,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),ft=dn("pcgXRZ",Math.max(16,c*16),GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC),ze=dn("pcgXRZStage",Math.max(16,c*16),GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),ge=dn("pcgBlocks",Math.max(16,Xe*16),GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),Ke=dn("pcgBlockData",Math.max(16,Tt*4),GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),Rt=dn("rhsY",k.vecYBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),Ze=dn("pcgIndirect",48,GPUBufferUsage.STORAGE|GPUBufferUsage.INDIRECT|GPUBufferUsage.COPY_DST),je=new Uint32Array(12),Qt=new Uint32Array([c,Xe,h,Xr]),nr=new Float32Array(8),bt=new Float32Array(8),en=new Float32Array(Math.max(4,c*4)),Cn=new Uint32Array(Math.max(4,Xe*4)),me=new Float32Array(Math.max(4,Tt));n.queue.writeBuffer(lt,0,Qt),ct(n,rn,bn.obsStaticBufData),ct(n,wn,bn.imgStaticData),ct(n,cn,bn.camStaticData),ct(n,oe,bn.ptPtrU32),ct(n,Ve,m),ct(n,Ee,O),h>0&&ct(n,_e,v);const Ln=(sn,ln)=>Hs(n,sn,ln),$n=Ln(r.evalObs,[[0,$],[1,rn],[2,wn],[3,cn],[4,Tn],[5,In],[6,pn],[7,Z],[8,kn]]),be=Ln(r.reducePoints,[[0,$],[9,oe],[10,pn],[11,Kn],[8,kn]]),ve=Ln(r.invertPointsAndRhsObs,[[0,$],[9,oe],[12,Kn],[13,qe],[6,pn],[8,kn]]),Pe=Ln(r.buildPoseBlocks,[[0,$],[2,wn],[16,Ve],[1,rn],[10,pn],[15,Z],[20,ce],[21,Xn]]),ht=Ln(r.buildCamBlocksChunked,[[0,$],[18,_e],[3,cn],[17,Ee],[1,rn],[2,wn],[10,pn],[15,Z],[23,qn]]),st=Ln(r.reducePoses,[[0,$],[2,wn],[16,Ve],[1,rn],[10,pn],[15,Z],[19,An]]),Vt=Ln(r.reduceCamsChunked,[[0,$],[18,_e],[17,Ee],[3,cn],[1,rn],[2,wn],[10,pn],[15,Z],[22,Zn]]),wt=Ln(r.schurMatVecPoints,[[0,$],[9,oe],[1,rn],[15,Z],[14,qe],[24,vn],[6,pn]]),V=Ln(r.backSubstituteX,[[0,$],[9,oe],[1,rn],[15,Z],[10,pn],[14,qe],[24,vn],[25,ae],[8,kn]]),on=Ln(r.evalModelChange,[[0,$],[1,rn],[10,pn],[15,Z],[26,ae],[24,vn],[8,kn]]),mn=Ln(r.evalTrialCost,[[0,$],[1,rn],[3,cn],[4,Tn],[5,In],[26,ae],[10,pn],[8,kn]]),Un=Ln(r.pcgInit,[[27,lt],[28,Ie],[29,ft],[31,vn],[32,ge],[33,Ke],[36,Ze]]),zn=Ln(r.pcgFoldApAndDot,[[27,lt],[3,cn],[18,_e],[24,vn],[28,Ie],[29,ft],[30,An],[34,Zn],[36,Ze]]),Sn=Ln(r.pcgStepUpdate,[[27,lt],[28,Ie],[29,ft],[31,vn],[32,ge],[33,Ke],[35,Rt],[36,Ze]]),En=async sn=>{if(sn.length!==0){await Promise.all(sn.map(ln=>ln.buf.mapAsync(GPUMapMode.READ,0,ln.bytes)));try{for(const ln of sn)ln.dst.set(new Float32Array(ln.buf.getMappedRange(0,ln.bytes)))}finally{for(const ln of sn)try{ln.buf.unmap()}catch{}}}},Rn=sn=>{if(c!==0){for(let ln=0;ln<c;ln++)sn[ln]=gn[ln];if(h>0){for(let ln=0;ln<e.numCameras;ln++){const Jn=S[ln].length;if(Jn===0)continue;const Vn=T[ln];for(let Te=0;Te<Jn;Te++)sn[Vn+Te]=0}for(let ln=0;ln<h;ln++){const Jn=b[ln],Vn=S[Jn].length,Te=T[Jn],Ue=ln*Kt;for(let le=0;le<Vn;le++)sn[Te+le]+=se[Ue+le]}}}},gn=new Float32Array(Math.max(1,c)),se=new Float32Array(Math.max(1,h*Kt)),J=new Float32Array(Math.max(1,h*vr)),xn=new Float32Array(Math.max(1,w)),Q=new Float32Array(U*4),Fn=new Float32Array(U*4),hn=new Float32Array(i*4),On=new Float64Array(c),_n=new Float64Array(c),an=new Float64Array(c),yn=new Float64Array(c),Gn=new Float64Array(c),Dn=new Float64Array(c),ne=new Float64Array(c),jn=new Float64Array(w),he=new Float64Array(w),Me=new Float64Array(e.numImages*6),Oe=new Uint8Array(e.numImages),$e=new Float64Array(M),Je=new Float64Array(M),ar=new Float64Array(e.numCameras*Hn),mr=new Uint8Array(e.numCameras),yr=async()=>{ti(e,I,j,G,H,F,Mn,q,i,D,N,L,Pn),n.queue.writeBuffer(Tn,0,Mn),n.queue.writeBuffer(In,0,Pn),n.queue.writeBuffer($,0,nn);const sn=n.createCommandEncoder(),ln=sn.beginComputePass();ln.setPipeline(r.evalObs.pipeline),ln.setBindGroup(0,$n),ln.dispatchWorkgroups(C),ln.end(),sn.copyBufferToBuffer(kn,0,ue,0,C*16);const Jn=sn.beginComputePass();Jn.setPipeline(r.reducePoints.pipeline),Jn.setBindGroup(0,be),Jn.dispatchWorkgroups(E),c>0&&e.numImages>0&&(Jn.setPipeline(r.buildPoseBlocks.pipeline),Jn.setBindGroup(0,Pe),Jn.dispatchWorkgroups(e.numImages),Jn.setPipeline(r.reducePoses.pipeline),Jn.setBindGroup(0,st),Jn.dispatchWorkgroups(e.numImages)),c>0&&h>0&&(Jn.setPipeline(r.buildCamBlocksChunked.pipeline),Jn.setBindGroup(0,ht),Jn.dispatchWorkgroups(h),Jn.setPipeline(r.reduceCamsChunked.pipeline),Jn.setBindGroup(0,Vt),Jn.dispatchWorkgroups(h)),Jn.end(),sn.copyBufferToBuffer(kn,0,at,0,E*16);const Vn=[{buf:ue,bytes:C*16,dst:Q},{buf:at,bytes:E*16,dst:Fn}];c>0&&(w>0&&(sn.copyBufferToBuffer(ce,0,pe,0,w*4),Vn.push({buf:pe,bytes:w*4,dst:xn})),sn.copyBufferToBuffer(Xn,0,Be,0,c*4),Vn.push({buf:Be,bytes:c*4,dst:gn}),sn.copyBufferToBuffer(An,0,ke,0,c*4),h>0&&(sn.copyBufferToBuffer(qn,0,yt,0,h*vr*4),Vn.push({buf:yt,bytes:h*vr*4,dst:J}),sn.copyBufferToBuffer(Zn,0,De,0,h*Kt*4),Vn.push({buf:De,bytes:h*Kt*4,dst:se}))),n.queue.submit([sn.finish()]);const Te=c>0?ke.mapAsync(GPUMapMode.READ,0,c*4):null;await En(Vn);let Ue=0,le=0,pt=0;for(let ee=0;ee<C;ee++)Ue+=Q[ee*4],le+=Q[ee*4+1],pt+=Q[ee*4+3];if(!Number.isFinite(Ue)){if(Te){await Te.catch(()=>{});try{ke.unmap()}catch{}}return null}let Pt=0;for(let ee=0;ee<E;ee++){const ye=Fn[ee*4+2];ye>Pt&&(Pt=ye)}if(c>0){if(w>0)for(let ee=0;ee<w;ee++)jn[ee]=xn[ee];for(let ee=0;ee<c;ee++)_n[ee]=gn[ee];if(h>0){$e.fill(0);for(let ee=0;ee<h;ee++){const ye=b[ee],Fe=S[ye].length,it=x[ye],rt=ee*vr;let fn=0;for(let fe=0;fe<Fe;fe++)for(let de=0;de<=fe;de++)$e[it+fe*Fe+de]+=J[rt+fn],fn+=1}for(let ee=0;ee<e.numCameras;ee++){const ye=S[ee].length;if(ye===0)continue;const Fe=T[ee],it=x[ee];for(let rt=0;rt<ye;rt++)_n[Fe+rt]=$e[it+rt*ye+rt]}}await Te;try{gn.set(new Float32Array(ke.getMappedRange(0,c*4)))}finally{try{ke.unmap()}catch{}}Rn(On);for(let ee=0;ee<c;ee++){const ye=Math.abs(On[ee]);ye>Pt&&(Pt=ye)}}return{cost:Ue,meanErr:pt>0?le/pt:0,maxGrad:Pt}},Qe=()=>{he.set(jn);for(let sn=0;sn<e.numImages;sn++){const ln=y[sn];ln!==0&&(Oe[sn]=Do(he,B[sn],Me,sn*6,ln,an,g[sn])?1:0)}if($e.length>0){Je.set($e);for(let sn=0;sn<e.numCameras;sn++){const ln=S[sn].length;ln!==0&&(mr[sn]=Do(Je,x[sn],ar,sn*Hn,ln,an,T[sn])?1:0)}}},Yt=async()=>{let sn=0;for(let Vn=0;Vn<c;Vn++){const Te=_n[Vn]+an[Vn];ne[Vn]=Te>1e-12?1/Te:1;const Ue=Gn[Vn];gn[Vn]=Ue,en[Vn*4]=0,en[Vn*4+1]=Ue,en[Vn*4+2]=0,en[Vn*4+3]=an[Vn],sn+=Ue*Ue}if(sn<=1e-24)return Dn.fill(0),!0;Qe();const ln=ni(e.numImages,e.numCameras,s,Oe,he,Me,mr,Je,ar,ne,Cn,me);Xe>0&&(ct(n,ge,Cn.subarray(0,Xe*4)),ct(n,Ke,me.subarray(0,Math.max(4,ln))));const Jn=Math.max(1e-20,Fo*Fo*sn);nr.fill(0),nr[3]=Jn,ct(n,Ie,nr),ct(n,ft,en.subarray(0,c*4)),ct(n,Rt,gn.subarray(0,c)),je[0]=E,je[1]=1,je[2]=1,je[4]=e.numImages,je[5]=1,je[6]=1,je[8]=h,je[9]=1,je[10]=1,ct(n,Ze,je);for(let Vn=0;Vn<Xr;Vn+=Go){const Te=Math.min(Go,Xr-Vn),Ue=n.createCommandEncoder(),le=Ue.beginComputePass();Vn===0&&(le.setPipeline(r.pcgInit.pipeline),le.setBindGroup(0,Un),le.dispatchWorkgroups(1));for(let pt=0;pt<Te;pt++)le.setPipeline(r.schurMatVecPoints.pipeline),le.setBindGroup(0,wt),le.dispatchWorkgroupsIndirect(Ze,0),e.numImages>0&&(le.setPipeline(r.reducePoses.pipeline),le.setBindGroup(0,st),le.dispatchWorkgroupsIndirect(Ze,16)),h>0&&(le.setPipeline(r.reduceCamsChunked.pipeline),le.setBindGroup(0,Vt),le.dispatchWorkgroupsIndirect(Ze,32)),le.setPipeline(r.pcgFoldApAndDot.pipeline),le.setBindGroup(0,zn),le.dispatchWorkgroups(1),le.setPipeline(r.pcgStepUpdate.pipeline),le.setBindGroup(0,Sn),le.dispatchWorkgroups(1);if(le.end(),Ue.copyBufferToBuffer(Ie,0,Ut,0,32),Ue.copyBufferToBuffer(ft,0,ze,0,c*16),n.queue.submit([Ue.finish()]),await En([{buf:Ut,bytes:32,dst:bt},{buf:ze,bytes:c*16,dst:en}]),bt[4]>.5)break}if(bt[7]>.5)return!1;for(let Vn=0;Vn<c;Vn++){const Te=en[Vn*4];if(!Number.isFinite(Te))return!1;Dn[Vn]=Te}return!0},At=o.refineFocalLength||o.refinePrincipalPoint||o.refineExtraParams,Ft=new Uint8Array(e.numCameras);if(At)for(let sn=0;sn<e.numCameras;sn++)S[sn].length===0||o.constantCamera?.[sn]||zr(G,sn,e.cameraModel[sn],e.cameraWidth[sn],e.cameraHeight[sn])&&(Ft[sn]=1);let nt=await yr();if(!nt)return null;if(nt.maxGrad<=u)return{iterations:0,initialCost:Y,finalCost:Y,numObservations:a,meanReprojErrorPx:z.meanErr,converged:!0};let Ae=1e4,Re=2,et=0,xt=0,Bt=0,dt=!1;for(;xt<o.maxIterations;){xt+=1,Bn[6]=1/Ae,n.queue.writeBuffer($,0,nn);let sn=n.createCommandEncoder(),ln=sn.beginComputePass();ln.setPipeline(r.invertPointsAndRhsObs.pipeline),ln.setBindGroup(0,ve),ln.dispatchWorkgroups(E),c>0&&e.numImages>0&&(ln.setPipeline(r.reducePoses.pipeline),ln.setBindGroup(0,st),ln.dispatchWorkgroups(e.numImages)),c>0&&h>0&&(ln.setPipeline(r.reduceCamsChunked.pipeline),ln.setBindGroup(0,Vt),ln.dispatchWorkgroups(h)),ln.end(),sn.copyBufferToBuffer(kn,0,ue,0,E*16);const Jn=[{buf:ue,bytes:E*16,dst:Q}];c>0&&(sn.copyBufferToBuffer(An,0,ke,0,c*4),Jn.push({buf:ke,bytes:c*4,dst:gn}),h>0&&(sn.copyBufferToBuffer(Zn,0,De,0,h*Kt*4),Jn.push({buf:De,bytes:h*Kt*4,dst:se}))),n.queue.submit([sn.finish()]),await En(Jn);let Vn=!1;for(let fn=0;fn<E;fn++)if(Q[fn*4+3]>.5){Vn=!0;break}if(Vn){if(et+=1,Ae/=Re,Re*=2,et>=10||Ae<1e-32)break;continue}if(c>0){Rn(yn);for(let fn=0;fn<c;fn++)an[fn]=Pr(_n[fn])/Ae,Gn[fn]=-On[fn]+yn[fn]}if(!(c===0?!0:await Yt())){if(et+=1,Ae/=Re,Re*=2,et>=10||Ae<1e-32)break;continue}if(c>0){for(let fn=0;fn<c;fn++)gn[fn]=Dn[fn];n.queue.writeBuffer(vn,0,gn.subarray(0,c))}sn=n.createCommandEncoder(),ln=sn.beginComputePass(),ln.setPipeline(r.backSubstituteX.pipeline),ln.setBindGroup(0,V),ln.dispatchWorkgroups(E),ln.end(),sn.copyBufferToBuffer(kn,0,ue,0,E*16),ln=sn.beginComputePass(),ln.setPipeline(r.evalModelChange.pipeline),ln.setBindGroup(0,on),ln.dispatchWorkgroups(C),ln.end(),sn.copyBufferToBuffer(kn,0,at,0,C*16),n.queue.submit([sn.finish()]),await En([{buf:ue,bytes:E*16,dst:Q},{buf:at,bytes:C*16,dst:Fn}]);let Ue=!1;for(let fn=0;fn<E;fn++)if(Q[fn*4+3]>.5){Ue=!0;break}if(Ue){if(et+=1,Ae/=Re,Re*=2,et>=10||Ae<1e-32)break;continue}et=0;let le=0,pt=0;for(let fn=0;fn<C;fn++)le+=Fn[fn*4],pt+=Fn[fn*4+1];const Pt=-(le+.5*pt);W.set(I),K.set(j),X.set(G);for(let fn=0;fn<e.numImages;fn++){if(!f[fn])continue;const fe=fn*6,de=p[fe],ie=p[fe+1],Yn=p[fe+2],We=de>=0?Dn[de]:0,Gt=ie>=0?Dn[ie]:0,gt=Yn>=0?Dn[Yn]:0;(We!==0||Gt!==0||gt!==0)&&po(We,Gt,gt,I,fn*9,W,fn*9);const Ct=p[fe+3],br=p[fe+4],bo=p[fe+5];Ct>=0&&(K[fn*3]+=Dn[Ct]),br>=0&&(K[fn*3+1]+=Dn[br]),bo>=0&&(K[fn*3+2]+=Dn[bo])}for(let fn=0;fn<e.numCameras;fn++){const fe=S[fn];for(let de=0;de<fe.length;de++){const ie=fe[de],Yn=P[fn*Hn+ie];Yn>=0&&(X[fn*Hn+ie]+=Dn[Yn])}}let ee=!1;if(At){for(let fn=0;fn<e.numCameras;fn++)if(!(S[fn].length===0||o.constantCamera?.[fn]||Ft[fn])&&zr(X,fn,e.cameraModel[fn],e.cameraWidth[fn],e.cameraHeight[fn])){ee=!0;break}}if(ee){if(Ae/=Re,Re*=2,Ae<1e-32)break;continue}wa(e,W,K,X,H,F,Mn),n.queue.writeBuffer(Tn,0,Mn),sn=n.createCommandEncoder(),ln=sn.beginComputePass(),ln.setPipeline(r.evalTrialCost.pipeline),ln.setBindGroup(0,mn),ln.dispatchWorkgroups(C),ln.end(),sn.copyBufferToBuffer(kn,0,ue,0,C*16),sn.copyBufferToBuffer(ae,0,Ye,0,i*16),n.queue.submit([sn.finish()]),await En([{buf:ue,bytes:C*16,dst:Q},{buf:Ye,bytes:i*16,dst:hn}]);let ye=0,Fe=!1;for(let fn=0;fn<C;fn++){if(Q[fn*4+3]>.5){Fe=!0;break}ye+=Q[fn*4]}if(Fe||!Number.isFinite(ye)){if(Ae/=Re,Re*=2,Ae<1e-32)break;continue}const it=nt.cost-ye,rt=Pt>0?it/Pt:-1;if(rt>.001){let fn=!0;for(let Yn=0;Yn<i;Yn++){const We=q[Yn*3]+hn[Yn*4],Gt=q[Yn*3+1]+hn[Yn*4+1],gt=q[Yn*3+2]+hn[Yn*4+2];if(!Number.isFinite(We)||!Number.isFinite(Gt)||!Number.isFinite(gt)){fn=!1;break}un[Yn*3]=We,un[Yn*3+1]=Gt,un[Yn*3+2]=gt}if(!fn)return null;Bt+=1,I.set(W),j.set(K),G.set(X),q.set(un);const fe=Math.abs(it)<=o.functionTolerance*Math.max(1e-12,nt.cost);if(fe||xt>=o.maxIterations){fe&&(dt=!0);break}if(nt=await yr(),!nt)return null;const de=2*rt-1,ie=Math.max(1/3,1-de*de*de);if(Ae=Math.min(Ae/ie,1e16),Re=2,nt.maxGrad<=u){dt=!0;break}}else if(Ae/=Re,Re*=2,Ae<1e-32)break}const tt=new Float64Array(R);if(Bt>0){for(let sn=0;sn<e.numImages;sn++){if(!f[sn])continue;const ln=sn*9,Jn=sn*3;tt[Jn]=j[Jn]-(I[ln]*D+I[ln+1]*N+I[ln+2]*L),tt[Jn+1]=j[Jn+1]-(I[ln+3]*D+I[ln+4]*N+I[ln+5]*L),tt[Jn+2]=j[Jn+2]-(I[ln+6]*D+I[ln+7]*N+I[ln+8]*L)}e.rotation.set(I),e.translation.set(tt),At&&(e.cameraParams.set(G),e.raysDirty=!0);for(let sn=0;sn<i;sn++){const ln=l[sn]*3;e.xyz[ln]=q[sn*3],e.xyz[ln+1]=q[sn*3+1],e.xyz[ln+2]=q[sn*3+2]}}const vt=No(e,s,I,tt,G,q);return{iterations:xt,initialCost:Y,finalCost:vt.cost,numObservations:a,meanReprojErrorPx:vt.meanErr,converged:dt}}catch{return null}finally{for(const $ of te)try{$.destroy()}catch{}}}function ii(n,e,t,o,r,u,s,l=100){const i=n.imageCamera[e],a=n.cameraModel[i],c=fo(a,u,!1,s),f=6+c.length,d=n.rotation.slice(e*9,e*9+9),p=n.translation.slice(e*3,e*3+3),g=n.cameraParams.slice(i*Hn,(i+1)*Hn),y=new Float64Array(9),B=new Float64Array(3),w=new Float64Array(Hn),m=new Float64Array(Hn),S=new Float64Array(2),P=new Float64Array(6),T=new Float64Array(2*Hn),x=new Float64Array(f),M=new Float64Array(f),O=new Float64Array(f*f),v=new Float64Array(f*f),b=new Float64Array(f),h=new Float64Array(f),A=new Float64Array(f),C=new Uint8Array(r),E=(k,I,R,G)=>{let q=0,D=0,N=0;G&&(O.fill(0),b.fill(0),C.fill(0));for(let L=0;L<r;L++){const j=t[L*3],H=t[L*3+1],F=t[L*3+2],z=k[0]*j+k[1]*H+k[2]*F,Y=k[3]*j+k[4]*H+k[5]*F,W=k[6]*j+k[7]*H+k[8]*F,K=z+I[0],X=Y+I[1],un=W+I[2];if(!(un>jt)){if(!G&&C[L])return{cost:1/0,meanErr:1/0,valid:0};continue}if(!(G?ma(R,0,a,K,X,un,S,P,T):qt(R,0,a,K,X,un,S,0))){if(!G&&C[L])return{cost:1/0,meanErr:1/0,valid:0};continue}G&&(C[L]=1);const nn=S[0]-o[L*2],Bn=S[1]-o[L*2+1],Mn=nn*nn+Bn*Bn;if(q+=Math.log1p(Mn),D+=Math.sqrt(Mn),N+=1,!G)continue;const Pn=1/Math.sqrt(1+Mn),te=nn*Pn,dn=Bn*Pn,$=P[0],rn=P[1],wn=P[2],cn=P[3],Tn=P[4],In=P[5];x[0]=(-rn*W+wn*Y)*Pn,x[1]=($*W-wn*z)*Pn,x[2]=(-$*Y+rn*z)*Pn,x[3]=$*Pn,x[4]=rn*Pn,x[5]=wn*Pn,M[0]=(-Tn*W+In*Y)*Pn,M[1]=(cn*W-In*z)*Pn,M[2]=(-cn*Y+Tn*z)*Pn,M[3]=cn*Pn,M[4]=Tn*Pn,M[5]=In*Pn;for(let pn=0;pn<c.length;pn++){const Z=c[pn];x[6+pn]=T[Z]*Pn,M[6+pn]=T[Hn+Z]*Pn}for(let pn=0;pn<f;pn++){b[pn]+=x[pn]*te+M[pn]*dn;for(let Z=pn;Z<f;Z++){const kn=x[pn]*x[Z]+M[pn]*M[Z];O[pn*f+Z]+=kn,pn!==Z&&(O[Z*f+pn]+=kn)}}}return{cost:q,meanErr:N>0?D/N:1/0,valid:N}};let U=1e-4,_=E(d,p,g,!0);if(_.valid<4)return{ok:!1,meanErrPx:1/0};for(let k=0;k<l;k++){v.set(O);for(let R=0;R<f;R++){const G=Math.max(O[R*f+R],1e-12);v[R*f+R]+=U*G,h[R]=-b[R]}if(!xa(v,h,A,f)){if(U*=10,U>1e8)break;continue}po(A[0],A[1],A[2],d,0,y,0),B[0]=p[0]+A[3],B[1]=p[1]+A[4],B[2]=p[2]+A[5],w.set(g);for(let R=0;R<c.length;R++)w[c[R]]+=A[6+R];const I=E(y,B,w,!1);if(I.valid>=4&&I.valid>=_.valid&&I.cost<_.cost){const R=_.cost-I.cost<=1e-10*Math.max(1e-12,_.cost);if(d.set(y),p.set(B),g.set(w),_=E(d,p,g,!0),U=Math.max(U/10,1e-12),R)break}else if(U*=10,U>1e8)break}for(let k=0;k<9;k++)if(!Number.isFinite(d[k]))return{ok:!1,meanErrPx:1/0};for(let k=0;k<3;k++)if(!Number.isFinite(p[k]))return{ok:!1,meanErrPx:1/0};for(let k=0;k<Hn;k++)if(!Number.isFinite(g[k]))return{ok:!1,meanErrPx:1/0};return m.set(g),n.rotation.set(d,e*9),n.translation.set(p,e*3),c.length>0&&(n.cameraParams.set(m,i*Hn),n.raysDirty=!0),{ok:!0,meanErrPx:_.meanErr}}function ci(n,e,t,o,r,u,s=12,l=500,i=0){if(t<6)return null;const[a,c,f,d]=kr(o,r,u),p=a>1e-9?1/a:1,g=c>1e-9?1/c:1,y=s*s,B=new Float64Array(2),w=new Uint8Array(t),m=(L,j)=>{let H=0;for(let F=0;F<t;F++){const z=n[F*3],Y=n[F*3+1],W=n[F*3+2],K=L[0]*z+L[1]*Y+L[2]*W+j[0],X=L[3]*z+L[4]*Y+L[5]*W+j[1],un=L[6]*z+L[7]*Y+L[8]*W+j[2];if(!(un>jt)){w[F]=0;continue}if(!qt(o,r,u,K,X,un,B,0)){w[F]=0;continue}const bn=B[0]-e[F*2],nn=B[1]-e[F*2+1];bn*bn+nn*nn<=y?(w[F]=1,H+=1):w[F]=0}return H},S=new Float64Array(2),P=[],T=new Int32Array(t).fill(-1),x=new Float64Array(t*2);for(let L=0;L<t;L++){const j=(e[L*2]-f)*p,H=(e[L*2+1]-d)*g;if(ya(o,r,u,j,H,S,0)){const F=P.length;T[L]=F,P.push(L),x[F*2]=S[0],x[F*2+1]=S[1]}}const M=P.length;if(M<6)return null;const O=new Float64Array(144),v=new Float64Array(12),b=new Float64Array(9),h=new Float64Array(9),A=new Float64Array(3),C=L=>{const j=L.length;if(j<6)return!1;let H=0,F=0,z=0;for(let $=0;$<j;$++){const rn=L[$]*3;H+=n[rn],F+=n[rn+1],z+=n[rn+2]}H/=j,F/=j,z/=j;let Y=0;for(let $=0;$<j;$++){const rn=L[$]*3;Y+=Math.hypot(n[rn]-H,n[rn+1]-F,n[rn+2]-z)}const W=Y>1e-12?Math.sqrt(3)*j/Y:1;O.fill(0);for(let $=0;$<j;$++){const rn=L[$],wn=T[rn];if(wn<0)continue;const cn=(n[rn*3]-H)*W,Tn=(n[rn*3+1]-F)*W,In=(n[rn*3+2]-z)*W,pn=x[wn*2],Z=x[wn*2+1];v[0]=cn,v[1]=Tn,v[2]=In,v[3]=1,v[4]=0,v[5]=0,v[6]=0,v[7]=0,v[8]=-pn*cn,v[9]=-pn*Tn,v[10]=-pn*In,v[11]=-pn;for(let kn=0;kn<12;kn++){const oe=v[kn];for(let Kn=kn;Kn<12;Kn++)O[kn*12+Kn]+=oe*v[Kn]}v[0]=0,v[1]=0,v[2]=0,v[3]=0,v[4]=cn,v[5]=Tn,v[6]=In,v[7]=1,v[8]=-Z*cn,v[9]=-Z*Tn,v[10]=-Z*In,v[11]=-Z;for(let kn=0;kn<12;kn++){const oe=v[kn];for(let Kn=kn;Kn<12;Kn++)O[kn*12+Kn]+=oe*v[Kn]}}for(let $=0;$<12;$++)for(let rn=$+1;rn<12;rn++)O[rn*12+$]=O[$*12+rn];const K=ai(O,12);if(!K)return!1;b[0]=K[0],b[1]=K[1],b[2]=K[2],b[3]=K[4],b[4]=K[5],b[5]=K[6],b[6]=K[8],b[7]=K[9],b[8]=K[10];let X=K[3],un=K[7],bn=K[11];if(bn<0){for(let $=0;$<9;$++)b[$]=-b[$];X=-X,un=-un,bn=-bn}const nn=Math.hypot(b[0],b[1],b[2],b[3],b[4],b[5],b[6],b[7],b[8])/Math.sqrt(3);if(!(nn>1e-12)||!Number.isFinite(nn))return!1;for(let $=0;$<9;$++)h[$]=b[$]/nn;let Bn=X/nn,Mn=un/nn,Pn=bn/nn;if(h[0]*(h[4]*h[8]-h[5]*h[7])-h[1]*(h[3]*h[8]-h[5]*h[6])+h[2]*(h[3]*h[7]-h[4]*h[6])<0){for(let $=0;$<9;$++)h[$]=-h[$];Bn=-Bn,Mn=-Mn,Pn=-Pn}oi(h),A[0]=Bn/W-(h[0]*H+h[1]*F+h[2]*z),A[1]=Mn/W-(h[3]*H+h[4]*F+h[5]*z),A[2]=Pn/W-(h[6]*H+h[7]*F+h[8]*z);let dn=0;for(let $=0;$<j;$++){const rn=L[$]*3;h[6]*n[rn]+h[7]*n[rn+1]+h[8]*n[rn+2]+A[2]>jt&&(dn+=1)}return!(dn<j*.5)},E=new Float64Array(9),U=new Float64Array(3);let _=!1;const k=new Uint8Array(t);let I=0,R=(i^2654435769)>>>0||12345;const G=L=>(R^=R<<13,R^=R>>>17,R^=R<<5,(R>>>0)%L),q=Math.min(l,M<=10?20:120),D=[];if(C(P)){const L=m(h,A);L>I&&(I=L,_=!0,E.set(h),U.set(A),k.set(w))}for(let L=0;L<q&&I<t*.9;L++){for(D.length=0;D.length<6;){const H=P[G(M)];D.includes(H)||D.push(H)}if(!C(D))continue;const j=m(h,A);j>I&&(I=j,_=!0,E.set(h),U.set(A),k.set(w))}if(!_||I<6)return null;const N=[];for(let L=0;L<t;L++)k[L]&&T[L]>=0&&N.push(L);if(C(N)){const L=m(h,A);L>=I&&(I=L,E.set(h),U.set(A),k.set(w))}return{R:E,t:U,inliers:k,inlierCount:I}}const ui=900;function li(n,e,t){const{obsKp:o,ptPtr:r}=t.existingCsr??ba(n),u=t.existingCsr!==void 0,s=[],l=[],i=[],a=[0],c=[];for(let E=0;E<n.pointCount;E++){if(!n.alive[E])continue;const U=r[E],_=r[E+1];c.length=0;let k=!0,I=-1;for(let G=U;G<_;G++){const q=o[G];if(u&&n.pointOf[q]!==E)continue;const D=n.imageOf[q];n.registered[D]&&(t.includeImages&&!t.includeImages[D]||(D<I&&(k=!1),I=D,c.push(q)))}if(c.length<2)continue;k||c.sort((G,q)=>n.imageOf[G]-n.imageOf[q]);const R=s.length;s.push(E);for(let G=0;G<c.length;G++)l.push(c[G]),i.push(R);a.push(l.length)}const f=s.length,d=l.length,p=Int32Array.from(l),g=Int32Array.from(i),y=Int32Array.from(a),B=new Int32Array(d),w=new Int32Array(d),m=new Uint8Array(n.numImages),S=new Uint8Array(n.numCameras);for(let E=0;E<d;E++){const U=n.imageOf[p[E]];B[E]=U;const _=n.imageCamera[U];w[E]=_,m[U]=1,S[_]=1}const P=new Uint8Array(n.numImages*6);for(let E=0;E<n.numImages;E++)if(!m[E]||e.constantPose[E])for(let U=0;U<6;U++)P[E*6+U]=1;for(const E of e.fixedTranslation)E.image>=0&&E.image<n.numImages&&(P[E.image*6+3+E.axis]=1);let T=0;const x=new Int32Array(n.numImages*6).fill(-1),M=new Int32Array(n.numImages).fill(-1),O=new Int32Array(n.numImages);for(let E=0;E<n.numImages;E++){let U=0;for(let _=0;_<6;_++)P[E*6+_]||(U===0&&(M[E]=T),x[E*6+_]=T++,U+=1);O[E]=U}const v=T,b=new Array(n.numCameras),h=new Int32Array(n.numCameras*Hn).fill(-1);for(let E=0;E<n.numCameras;E++){if(!S[E]||t.constantCamera?.[E]){b[E]=[];continue}const U=fo(n.cameraModel[E],t.refineFocalLength,t.refinePrincipalPoint,t.refineExtraParams);b[E]=U;for(let _=0;_<U.length;_++)h[E*Hn+U[_]]=T++}const A=new Int32Array(T).fill(-1);for(let E=0;E<n.numImages;E++){const U=M[E],_=O[E];for(let k=0;k<_;k++)A[U+k]=E}const C=new Int32Array(d+1);for(let E=0;E<d;E++)C[E+1]=C[E]+O[B[E]]+b[w[E]].length;return{activePts:s,numPts:f,numObs:d,numPoseY:v,numY:T,obsKp:p,obsPt:g,obsImg:B,obsCam:w,activePtPtr:y,usedImg:m,poseParamIdx:x,imgPoseStart:M,imgPoseLen:O,yToImg:A,camFreeCols:b,camParamIdx:h,obsPtr:C}}function Lo(n,e,t){const o=t.gradientTolerance??1e-4,r=li(n,e,t),{activePts:u,numPts:s,numObs:l,numPoseY:i,numY:a,obsKp:c,obsPt:f,obsImg:d,obsCam:p,activePtPtr:g,usedImg:y,poseParamIdx:B,imgPoseStart:w,imgPoseLen:m,yToImg:S,camFreeCols:P,camParamIdx:T,obsPtr:x}=r;if(s===0||l===0)return{iterations:0,initialCost:0,finalCost:0,numObservations:0,meanReprojErrorPx:0,converged:!0};const M=new Float64Array(n.rotation),O=new Float64Array(n.translation),v=new Float64Array(n.cameraParams),b=new Float64Array(s*3);for(let V=0;V<s;V++){const on=u[V]*3;b[V*3]=n.xyz[on],b[V*3+1]=n.xyz[on+1],b[V*3+2]=n.xyz[on+2]}const h=new Float64Array(n.rotation.length),A=new Float64Array(n.translation.length),C=new Float64Array(n.cameraParams.length),E=new Float64Array(s*3),U=x[l],_=new Int32Array(l),k=new Uint8Array(l),I=new Int32Array(U),R=new Float64Array(l*2),G=new Float64Array(U),q=new Float64Array(U),D=new Float64Array(l*6),N=a<=ui,L=N?new Float64Array(U*3):new Float64Array(0),j=N?new Float64Array(a*a):new Float64Array(0),H=N?new Int32Array(0):new Int32Array(n.numImages),F=N?new Uint8Array(0):new Uint8Array(n.numImages);let z=0;const Y=N?new Int32Array(0):new Int32Array(n.numCameras).fill(-1),W=N?new Int32Array(0):new Int32Array(n.numCameras),K=N?new Uint8Array(0):new Uint8Array(n.numCameras);let X=0;if(!N){for(let V=0;V<n.numImages;V++){H[V]=z;const on=m[V];z+=on*on}for(let V=0;V<n.numCameras;V++){W[V]=X;const on=P[V];on.length>0&&(Y[V]=T[V*Hn+on[0]],X+=on.length*on.length)}}const un=N?new Float64Array(0):new Float64Array(z),bn=N?new Float64Array(0):new Float64Array(z),nn=N?new Float64Array(0):new Float64Array(n.numImages*6),Bn=N?new Float64Array(0):new Float64Array(X),Mn=N?new Float64Array(0):new Float64Array(X),Pn=N?new Float64Array(0):new Float64Array(n.numCameras*Hn),te=new Float64Array(a),dn=new Float64Array(s*3),$=new Float64Array(a),rn=new Float64Array(s*3),wn=new Float64Array(s*9),cn=new Float64Array(s*9),Tn=new Float64Array(2),In=new Float64Array(6),pn=new Float64Array(2*Hn),Z=new Float64Array(12),kn=(V,on,mn,Un)=>{let zn=0,Sn=0;for(let En=0;En<l;En++){const Rn=c[En],gn=d[En],se=p[En],J=f[En],xn=n.cameraModel[se],Q=gn*9,Fn=gn*3,hn=J*3,On=Un[hn],_n=Un[hn+1],an=Un[hn+2],yn=V[Q]*On+V[Q+1]*_n+V[Q+2]*an+on[Fn],Gn=V[Q+3]*On+V[Q+4]*_n+V[Q+5]*an+on[Fn+1],Dn=V[Q+6]*On+V[Q+7]*_n+V[Q+8]*an+on[Fn+2];if(!(Dn>jt)||!qt(mn,se,xn,yn,Gn,Dn,Tn,0))continue;const ne=Tn[0]-n.xy[Rn*2],jn=Tn[1]-n.xy[Rn*2+1];zn+=Math.hypot(ne,jn),Sn+=1}return Sn>0?zn/Sn:0},oe=(V,on,mn,Un,zn)=>{let Sn=0,En=0,Rn=0;zn&&(te.fill(0),dn.fill(0),$.fill(0),rn.fill(0),wn.fill(0),k.fill(0),N?j.fill(0):(un.fill(0),Bn.fill(0)));for(let gn=0;gn<l;gn++){const se=c[gn],J=d[gn],xn=p[gn],Q=f[gn],Fn=n.cameraModel[xn],hn=J*9,On=J*3,_n=Q*3,an=Un[_n],yn=Un[_n+1],Gn=Un[_n+2],Dn=V[hn]*an+V[hn+1]*yn+V[hn+2]*Gn,ne=V[hn+3]*an+V[hn+4]*yn+V[hn+5]*Gn,jn=V[hn+6]*an+V[hn+7]*yn+V[hn+8]*Gn,he=Dn+on[On],Me=ne+on[On+1],Oe=jn+on[On+2];if(!(Oe>jt)){if(!zn&&k[gn])return{cost:1/0,meanErr:1/0};zn&&(_[gn]=0,R[gn*2]=0,R[gn*2+1]=0,D.fill(0,gn*6,gn*6+6));continue}if(!(zn?ma(mn,xn,Fn,he,Me,Oe,Tn,In,pn):qt(mn,xn,Fn,he,Me,Oe,Tn,0))){if(!zn&&k[gn])return{cost:1/0,meanErr:1/0};zn&&(_[gn]=0,R[gn*2]=0,R[gn*2+1]=0,D.fill(0,gn*6,gn*6+6));continue}const Je=Tn[0]-n.xy[se*2],ar=Tn[1]-n.xy[se*2+1],mr=Je*Je+ar*ar,yr=Math.sqrt(1+mr);if(Sn+=yr-1,Rn+=1,!zn)continue;En+=Math.sqrt(mr),k[gn]=1;const Qe=1/Math.sqrt(yr),Yt=Je*Qe,At=ar*Qe;R[gn*2]=Yt,R[gn*2+1]=At;const Ft=In[0],nt=In[1],Ae=In[2],Re=In[3],et=In[4],xt=In[5],Bt=(Ft*V[hn]+nt*V[hn+3]+Ae*V[hn+6])*Qe,dt=(Ft*V[hn+1]+nt*V[hn+4]+Ae*V[hn+7])*Qe,tt=(Ft*V[hn+2]+nt*V[hn+5]+Ae*V[hn+8])*Qe,vt=(Re*V[hn]+et*V[hn+3]+xt*V[hn+6])*Qe,sn=(Re*V[hn+1]+et*V[hn+4]+xt*V[hn+7])*Qe,ln=(Re*V[hn+2]+et*V[hn+5]+xt*V[hn+8])*Qe,Jn=gn*6;D[Jn]=Bt,D[Jn+1]=dt,D[Jn+2]=tt,D[Jn+3]=vt,D[Jn+4]=sn,D[Jn+5]=ln,dn[_n]+=Bt*Yt+vt*At,dn[_n+1]+=dt*Yt+sn*At,dn[_n+2]+=tt*Yt+ln*At;const Vn=Q*9,Te=Bt*Bt+vt*vt,Ue=Bt*dt+vt*sn,le=Bt*tt+vt*ln,pt=dt*dt+sn*sn,Pt=dt*tt+sn*ln,ee=tt*tt+ln*ln;wn[Vn]+=Te,wn[Vn+1]+=Ue,wn[Vn+2]+=le,wn[Vn+3]+=Ue,wn[Vn+4]+=pt,wn[Vn+5]+=Pt,wn[Vn+6]+=le,wn[Vn+7]+=Pt,wn[Vn+8]+=ee,rn[_n]+=Te,rn[_n+1]+=pt,rn[_n+2]+=ee,Z[0]=-nt*jn+Ae*ne,Z[1]=Ft*jn-Ae*Dn,Z[2]=-Ft*ne+nt*Dn,Z[3]=Ft,Z[4]=nt,Z[5]=Ae,Z[6]=-et*jn+xt*ne,Z[7]=Re*jn-xt*Dn,Z[8]=-Re*ne+et*Dn,Z[9]=Re,Z[10]=et,Z[11]=xt;let ye=0;const Fe=x[gn],it=Fe*3;for(let fn=0;fn<6;fn++){const fe=B[J*6+fn];if(fe<0)continue;const de=Z[fn]*Qe,ie=Z[6+fn]*Qe,Yn=Fe+ye;I[Yn]=fe,G[Yn]=de,q[Yn]=ie,te[fe]+=de*Yt+ie*At,$[fe]+=de*de+ie*ie,N&&(L[it+ye*3]=de*Bt+ie*vt,L[it+ye*3+1]=de*dt+ie*sn,L[it+ye*3+2]=de*tt+ie*ln),ye+=1}const rt=P[xn];for(let fn=0;fn<rt.length;fn++){const fe=rt[fn],de=T[xn*Hn+fe];if(de<0)continue;const ie=pn[fe]*Qe,Yn=pn[Hn+fe]*Qe,We=Fe+ye;I[We]=de,G[We]=ie,q[We]=Yn,te[de]+=ie*Yt+Yn*At,$[de]+=ie*ie+Yn*Yn,N&&(L[it+ye*3]=ie*Bt+Yn*vt,L[it+ye*3+1]=ie*dt+Yn*sn,L[it+ye*3+2]=ie*tt+Yn*ln),ye+=1}if(_[gn]=ye,N&&ye>0)for(let fn=0;fn<ye;fn++){const fe=I[Fe+fn],de=G[Fe+fn],ie=q[Fe+fn];for(let Yn=fn;Yn<ye;Yn++){const We=I[Fe+Yn];j[We*a+fe]+=de*G[Fe+Yn]+ie*q[Fe+Yn]}}else if(!N&&ye>0){const fn=m[J];if(fn>0){const de=H[J];for(let ie=0;ie<fn;ie++){const Yn=Fe+ie,We=G[Yn],Gt=q[Yn];for(let gt=ie;gt<fn;gt++){const Ct=Fe+gt;un[de+gt*fn+ie]+=We*G[Ct]+Gt*q[Ct]}}}const fe=rt.length;if(fe>0){const de=W[xn],ie=Fe+fn;for(let Yn=0;Yn<fe;Yn++){const We=ie+Yn,Gt=G[We],gt=q[We];for(let Ct=Yn;Ct<fe;Ct++){const br=ie+Ct;Bn[de+Ct*fe+Yn]+=Gt*G[br]+gt*q[br]}}}}}return{cost:Sn,meanErr:Rn>0?En/Rn:0}};let Kn=oe(M,O,v,b,!0);const qe=Kn.cost,Ve=()=>{let V=0;for(let on=0;on<a;on++){const mn=Math.abs(te[on]);mn>V&&(V=mn)}for(let on=0;on<s*3;on++){const mn=Math.abs(dn[on]);mn>V&&(V=mn)}return V};if(Ve()<=o)return{iterations:0,initialCost:qe,finalCost:Kn.cost,numObservations:l,meanReprojErrorPx:Kn.meanErr,converged:!0};const Ee=new Float64Array(a),_e=new Float64Array(s*3),An=new Float64Array(a),vn=new Float64Array(a),ce=new Float64Array(s*3),Xn=new Float64Array(s*3),Zn=N?new Float64Array(a*a):new Float64Array(0),qn=N?new Float64Array(a):new Float64Array(0);let ae=N?new Float64Array(216):new Float64Array(0);const ue=N?new Int32Array(a):new Int32Array(0),at=N?new Int32Array(a):new Int32Array(0);let ke=N?new Int32Array(Math.min(a,128)):new Int32Array(0),pe=N?new Float64Array(216):new Float64Array(0),Be=0;const De=N?new Float64Array(0):new Float64Array(a),yt=N?new Float64Array(0):new Float64Array(a),Ye=N?new Float64Array(0):new Float64Array(a),Xe=N?new Float64Array(0):new Float64Array(a),Tt=N?new Float64Array(0):new Float64Array(a),lt=(V,on)=>{on.fill(0);for(let mn=0;mn<s;mn++){const Un=g[mn],zn=g[mn+1];let Sn=0,En=0,Rn=0;for(let Q=Un;Q<zn;Q++){const Fn=_[Q];if(Fn===0)continue;const hn=x[Q];let On=0,_n=0;for(let yn=0;yn<Fn;yn++){const Gn=hn+yn,Dn=V[I[Gn]];On+=G[Gn]*Dn,_n+=q[Gn]*Dn}const an=Q*6;Sn+=D[an]*On+D[an+3]*_n,En+=D[an+1]*On+D[an+4]*_n,Rn+=D[an+2]*On+D[an+5]*_n;for(let yn=0;yn<Fn;yn++){const Gn=hn+yn;on[I[Gn]]+=G[Gn]*On+q[Gn]*_n}}const gn=mn*9,se=cn[gn]*Sn+cn[gn+1]*En+cn[gn+2]*Rn,J=cn[gn+3]*Sn+cn[gn+4]*En+cn[gn+5]*Rn,xn=cn[gn+6]*Sn+cn[gn+7]*En+cn[gn+8]*Rn;for(let Q=Un;Q<zn;Q++){const Fn=_[Q];if(Fn===0)continue;const hn=x[Q],On=Q*6,_n=D[On]*se+D[On+1]*J+D[On+2]*xn,an=D[On+3]*se+D[On+4]*J+D[On+5]*xn;for(let yn=0;yn<Fn;yn++){const Gn=hn+yn;on[I[Gn]]-=G[Gn]*_n+q[Gn]*an}}}for(let mn=0;mn<a;mn++)on[mn]+=Ee[mn]*V[mn]},Ie=a-i,Ut=N&&Ie>0?new Int32Array(Ie):new Int32Array(0),ft=N&&Ie>0?new Int32Array(Ie):new Int32Array(0);let ze=N&&Ie>0?new Int32Array(Math.min(Ie,16)):new Int32Array(0),ge=N&&Ie>0?new Float64Array(Math.min(Ie,16)*3):new Float64Array(0),Ke=0;const Rt=V=>{if(V>ke.length){let on=ke.length;for(;on<V;)on*=2;const mn=new Int32Array(on);mn.set(ke),ke=mn}if(V*3>pe.length){let on=pe.length;for(;on<V*3;)on*=2;const mn=new Float64Array(on);mn.set(pe),pe=mn,ae=new Float64Array(on)}},Ze=V=>{if(V>ze.length){let on=ze.length;for(;on<V;)on*=2;const mn=new Int32Array(on);mn.set(ze),ze=mn}if(V*3>ge.length){let on=ge.length;for(;on<V*3;)on*=2;const mn=new Float64Array(on);mn.set(ge),ge=mn}},je=()=>{Zn.set(j);for(let V=0;V<a;V++)Zn[V*a+V]+=Ee[V];for(let V=0;V<s;V++){const on=g[V],mn=g[V+1];let Un=0,zn=-1,Sn=!0,En=0;Ke+=1,Ke===2147483647&&(Ut.fill(0),Ke=1);for(let an=on;an<mn;an++){const yn=_[an];if(yn===0)continue;const Gn=x[an],Dn=Gn*3;for(let ne=0;ne<yn;ne++){const jn=I[Gn+ne],he=Dn+ne*3;if(jn<i){if(jn<=zn){Sn=!1;break}zn=jn;const Me=Un++;Rt(Un),ke[Me]=jn;const Oe=Me*3;pe[Oe]=L[he],pe[Oe+1]=L[he+1],pe[Oe+2]=L[he+2]}else{const Me=jn-i;let Oe;if(Ut[Me]===Ke)Oe=ft[Me];else{Oe=En++,Ut[Me]=Ke,ft[Me]=Oe,Ze(En),ze[Oe]=jn;const Je=Oe*3;ge[Je]=0,ge[Je+1]=0,ge[Je+2]=0}const $e=Oe*3;ge[$e]+=L[he],ge[$e+1]+=L[he+1],ge[$e+2]+=L[he+2]}}if(!Sn)break}if(Sn){if(En>0){for(let an=1;an<En;an++){const yn=ze[an],Gn=ge[an*3],Dn=ge[an*3+1],ne=ge[an*3+2];let jn=an-1;for(;jn>=0&&ze[jn]>yn;)ze[jn+1]=ze[jn],ge[(jn+1)*3]=ge[jn*3],ge[(jn+1)*3+1]=ge[jn*3+1],ge[(jn+1)*3+2]=ge[jn*3+2],jn-=1;ze[jn+1]=yn,ge[(jn+1)*3]=Gn,ge[(jn+1)*3+1]=Dn,ge[(jn+1)*3+2]=ne}Rt(Un+En);for(let an=0;an<En;an++){const yn=Un++;ke[yn]=ze[an],pe[yn*3]=ge[an*3],pe[yn*3+1]=ge[an*3+1],pe[yn*3+2]=ge[an*3+2]}}}else{Be+=1,Be===2147483647&&(ue.fill(0),Be=1),Un=0;for(let an=on;an<mn;an++){const yn=_[an];if(yn===0)continue;const Gn=x[an],Dn=Gn*3;for(let ne=0;ne<yn;ne++){const jn=I[Gn+ne];let he;ue[jn]===Be?he=at[jn]:(he=Un++,ue[jn]=Be,at[jn]=he,Rt(Un),ke[he]=jn,pe[he*3]=0,pe[he*3+1]=0,pe[he*3+2]=0),pe[he*3]+=L[Dn+ne*3],pe[he*3+1]+=L[Dn+ne*3+1],pe[he*3+2]+=L[Dn+ne*3+2]}}}if(Un===0)continue;const Rn=V*9,gn=cn[Rn],se=cn[Rn+1],J=cn[Rn+2],xn=cn[Rn+3],Q=cn[Rn+4],Fn=cn[Rn+5],hn=cn[Rn+6],On=cn[Rn+7],_n=cn[Rn+8];for(let an=0;an<Un;an++){const yn=an*3,Gn=pe[yn],Dn=pe[yn+1],ne=pe[yn+2];ae[yn]=Gn*gn+Dn*xn+ne*hn,ae[yn+1]=Gn*se+Dn*Q+ne*On,ae[yn+2]=Gn*J+Dn*Fn+ne*_n}if(Sn)for(let an=0;an<Un;an++){const yn=an*3,Gn=ke[an]*a,Dn=ae[yn],ne=ae[yn+1],jn=ae[yn+2];for(let he=0;he<=an;he++){const Me=he*3;Zn[Gn+ke[he]]-=Dn*pe[Me]+ne*pe[Me+1]+jn*pe[Me+2]}}else for(let an=0;an<Un;an++){const yn=an*3,Gn=ke[an],Dn=Gn*a,ne=ae[yn],jn=ae[yn+1],he=ae[yn+2];for(let Me=an;Me<Un;Me++){const Oe=Me*3,$e=ke[Me],Je=ne*pe[Oe]+jn*pe[Oe+1]+he*pe[Oe+2];Gn>=$e?Zn[Dn+$e]-=Je:Zn[$e*a+Gn]-=Je}}}return xa(Zn,An,vn,a,qn)},Qt=(V,on,mn,Un,zn,Sn)=>{for(let En=0;En<zn;En++)V[on+En*zn+En]+=Ee[Sn+En];for(let En=0;En<zn;En++)for(let Rn=0;Rn<=En;Rn++){let gn=V[on+En*zn+Rn];for(let se=0;se<Rn;se++)gn-=V[on+En*zn+se]*V[on+Rn*zn+se];if(En===Rn){if(!(gn>1e-18)||!Number.isFinite(gn))return!1;const se=Math.sqrt(gn);V[on+En*zn+En]=se,mn[Un+En]=1/se}else V[on+En*zn+Rn]=gn*mn[Un+Rn]}return!0},nr=()=>{bn.set(un);for(let V=0;V<n.numImages;V++){const on=m[V];on!==0&&(F[V]=Qt(bn,H[V],nn,V*6,on,w[V])?1:0)}if(Bn.length>0){Mn.set(Bn);for(let V=0;V<n.numCameras;V++){const on=P[V].length;on!==0&&(K[V]=Qt(Mn,W[V],Pn,V*Hn,on,Y[V])?1:0)}}},bt=(V,on,mn,Un,zn,Sn,En,Rn)=>{for(let gn=0;gn<zn;gn++){let se=En[Sn+gn];for(let J=0;J<gn;J++)se-=V[on+gn*zn+J]*Rn[Sn+J];Rn[Sn+gn]=se*mn[Un+gn]}for(let gn=zn-1;gn>=0;gn--){const se=Rn[Sn+gn]*mn[Un+gn];Rn[Sn+gn]=se;for(let J=0;J<gn;J++)Rn[Sn+J]-=V[on+gn*zn+J]*se}},en=(V,on)=>{for(let mn=0;mn<n.numImages;mn++){const Un=m[mn];if(Un===0)continue;const zn=w[mn];if(!F[mn]){for(let Sn=0;Sn<Un;Sn++)on[zn+Sn]=V[zn+Sn]*Tt[zn+Sn];continue}bt(bn,H[mn],nn,mn*6,Un,zn,V,on)}if(Bn.length>0)for(let mn=0;mn<n.numCameras;mn++){const Un=P[mn].length;if(Un===0)continue;const zn=Y[mn];if(!K[mn]){for(let Sn=0;Sn<Un;Sn++)on[zn+Sn]=V[zn+Sn]*Tt[zn+Sn];continue}bt(Mn,W[mn],Pn,mn*Hn,Un,zn,V,on)}else for(let mn=0;mn<a;mn++)S[mn]<0&&(on[mn]=V[mn]*Tt[mn])},Cn=()=>{let V=!0,on=0;for(let Sn=0;Sn<a;Sn++){const En=$[Sn]+Ee[Sn];Tt[Sn]=En>1e-12?1/En:1,vn[Sn]=0;const Rn=An[Sn];De[Sn]=Rn,on+=Rn*Rn}if(on<=1e-24)return!0;nr(),en(De,yt),Ye.set(yt);const mn=Math.max(1e-20,1e-16*on);let Un=0;for(let Sn=0;Sn<a;Sn++)Un+=De[Sn]*yt[Sn];if(!Number.isFinite(Un))return!1;let zn=0;for(let Sn=1;Sn<=200;Sn++){lt(Ye,Xe);let En=0;for(let Q=0;Q<a;Q++)En+=Ye[Q]*Xe[Q];if(!(En>1e-30)||!Number.isFinite(En)){V=Sn>1;break}const Rn=Un/En;if(!Number.isFinite(Rn))return!1;let gn=0,se=0;for(let Q=0;Q<a;Q++)vn[Q]+=Rn*Ye[Q],De[Q]-=Rn*Xe[Q],gn-=vn[Q]*(An[Q]+De[Q]),se+=De[Q]*De[Q];if(se<=mn||gn!==0&&Sn*(gn-zn)/gn<.1)break;zn=gn,en(De,yt);let J=0;for(let Q=0;Q<a;Q++)J+=De[Q]*yt[Q];if(!Number.isFinite(J))return!1;const xn=J/Math.max(Un,1e-30);if(!Number.isFinite(xn))return!1;for(let Q=0;Q<a;Q++)Ye[Q]=yt[Q]+xn*Ye[Q];Un=J}if(!V)return!1;for(let Sn=0;Sn<a;Sn++)if(!Number.isFinite(vn[Sn]))return!1;return!0},me=t.refineFocalLength||t.refinePrincipalPoint||t.refineExtraParams,Ln=new Uint8Array(n.numCameras);if(me)for(let V=0;V<n.numCameras;V++)P[V].length===0||t.constantCamera?.[V]||zr(v,V,n.cameraModel[V],n.cameraWidth[V],n.cameraHeight[V])&&(Ln[V]=1);let $n=1e4,be=2,ve=0,Pe=0,ht=0,st=!0,Vt=!1;for(;Pe<t.maxIterations;){Pe+=1;let V=!0;for(let J=0;J<s;J++){const xn=J*9,Q=J*3,Fn=Pr(rn[Q])/$n,hn=Pr(rn[Q+1])/$n,On=Pr(rn[Q+2])/$n;if(!ri(wn[xn]+Fn,wn[xn+1],wn[xn+2],wn[xn+4]+hn,wn[xn+5],wn[xn+8]+On,cn,xn)){V=!1;break}const _n=dn[Q],an=dn[Q+1],yn=dn[Q+2];_e[Q]=cn[xn]*_n+cn[xn+1]*an+cn[xn+2]*yn,_e[Q+1]=cn[xn+3]*_n+cn[xn+4]*an+cn[xn+5]*yn,_e[Q+2]=cn[xn+6]*_n+cn[xn+7]*an+cn[xn+8]*yn}if(!V){if(ve+=1,$n/=be,be*=2,ve>=10||$n<1e-32)break;continue}for(let J=0;J<a;J++)Ee[J]=Pr($[J])/$n,An[J]=-te[J];for(let J=0;J<l;J++){const xn=_[J];if(xn===0)continue;const Q=x[J],Fn=f[J]*3,hn=_e[Fn],On=_e[Fn+1],_n=_e[Fn+2];if(N){const an=Q*3;for(let yn=0;yn<xn;yn++)An[I[Q+yn]]+=L[an+yn*3]*hn+L[an+yn*3+1]*On+L[an+yn*3+2]*_n}else{const an=J*6,yn=D[an]*hn+D[an+1]*On+D[an+2]*_n,Gn=D[an+3]*hn+D[an+4]*On+D[an+5]*_n;for(let Dn=0;Dn<xn;Dn++){const ne=Q+Dn;An[I[ne]]+=G[ne]*yn+q[ne]*Gn}}}if(!(a===0?!0:N?je():Cn())){if(ve+=1,$n/=be,be*=2,ve>=10||$n<1e-32)break;continue}let mn=!0;for(let J=0;J<a;J++)if(!Number.isFinite(vn[J])){mn=!1;break}if(!mn){if(ve+=1,$n/=be,be*=2,ve>=10||$n<1e-32)break;continue}Xn.fill(0);for(let J=0;J<l;J++){const xn=_[J];if(xn===0)continue;const Q=x[J],Fn=f[J]*3;if(N){const hn=Q*3;for(let On=0;On<xn;On++){const _n=vn[I[Q+On]];Xn[Fn]+=L[hn+On*3]*_n,Xn[Fn+1]+=L[hn+On*3+1]*_n,Xn[Fn+2]+=L[hn+On*3+2]*_n}}else{let hn=0,On=0;for(let an=0;an<xn;an++){const yn=Q+an,Gn=vn[I[yn]];hn+=G[yn]*Gn,On+=q[yn]*Gn}const _n=J*6;Xn[Fn]+=D[_n]*hn+D[_n+3]*On,Xn[Fn+1]+=D[_n+1]*hn+D[_n+4]*On,Xn[Fn+2]+=D[_n+2]*hn+D[_n+5]*On}}for(let J=0;J<s;J++){const xn=J*9,Q=J*3,Fn=-dn[Q]-Xn[Q],hn=-dn[Q+1]-Xn[Q+1],On=-dn[Q+2]-Xn[Q+2],_n=cn[xn]*Fn+cn[xn+1]*hn+cn[xn+2]*On,an=cn[xn+3]*Fn+cn[xn+4]*hn+cn[xn+5]*On,yn=cn[xn+6]*Fn+cn[xn+7]*hn+cn[xn+8]*On;if(!Number.isFinite(_n)||!Number.isFinite(an)||!Number.isFinite(yn)){mn=!1;break}ce[Q]=_n,ce[Q+1]=an,ce[Q+2]=yn}if(!mn){if(ve+=1,$n/=be,be*=2,ve>=10||$n<1e-32)break;continue}ve=0;let Un=0,zn=0;for(let J=0;J<l;J++){const xn=_[J];if(xn===0)continue;const Q=x[J],Fn=J*6,hn=f[J]*3,On=ce[hn],_n=ce[hn+1],an=ce[hn+2];let yn=D[Fn]*On+D[Fn+1]*_n+D[Fn+2]*an,Gn=D[Fn+3]*On+D[Fn+4]*_n+D[Fn+5]*an;for(let Dn=0;Dn<xn;Dn++){const ne=Q+Dn,jn=vn[I[ne]];yn+=G[ne]*jn,Gn+=q[ne]*jn}Un+=R[J*2]*yn+R[J*2+1]*Gn,zn+=yn*yn+Gn*Gn}const Sn=-(Un+.5*zn);h.set(M),A.set(O),C.set(v);for(let J=0;J<n.numImages;J++){if(!y[J])continue;const xn=J*6,Q=B[xn],Fn=B[xn+1],hn=B[xn+2],On=Q>=0?vn[Q]:0,_n=Fn>=0?vn[Fn]:0,an=hn>=0?vn[hn]:0;(On!==0||_n!==0||an!==0)&&po(On,_n,an,M,J*9,h,J*9);const yn=B[xn+3],Gn=B[xn+4],Dn=B[xn+5];yn>=0&&(A[J*3]+=vn[yn]),Gn>=0&&(A[J*3+1]+=vn[Gn]),Dn>=0&&(A[J*3+2]+=vn[Dn])}for(let J=0;J<n.numCameras;J++){const xn=P[J];for(let Q=0;Q<xn.length;Q++){const Fn=xn[Q],hn=T[J*Hn+Fn];hn>=0&&(C[J*Hn+Fn]+=vn[hn])}}for(let J=0;J<s*3;J++)E[J]=b[J]+ce[J];let En=!1;if(me){for(let J=0;J<n.numCameras;J++)if(!(P[J].length===0||t.constantCamera?.[J]||Ln[J])&&zr(C,J,n.cameraModel[J],n.cameraWidth[J],n.cameraHeight[J])){En=!0;break}}if(En){if($n/=be,be*=2,$n<1e-32)break;continue}const Rn=oe(h,A,C,E,!1);if(!Number.isFinite(Rn.cost)){if($n/=be,be*=2,$n<1e-32)break;continue}const gn=Kn.cost-Rn.cost,se=Sn>0?gn/Sn:-1;if(se>.001){ht+=1,M.set(h),O.set(A),v.set(C),b.set(E);const J=Math.abs(gn)<=t.functionTolerance*Math.max(1e-12,Kn.cost);if(J||Pe>=t.maxIterations){Kn=Rn,st=!1,J&&(Vt=!0);break}Kn=oe(M,O,v,b,!0),st=!0;const xn=2*se-1,Q=Math.max(1/3,1-xn*xn*xn);if($n=Math.min($n/Q,1e16),be=2,Ve()<=o){Vt=!0;break}}else if($n/=be,be*=2,$n<1e-32)break}if(ht>0){n.rotation.set(M),n.translation.set(O),me&&(n.cameraParams.set(v),n.raysDirty=!0);for(let V=0;V<s;V++){const on=u[V]*3;n.xyz[on]=b[V*3],n.xyz[on+1]=b[V*3+1],n.xyz[on+2]=b[V*3+2]}}const wt=st?Kn.meanErr:kn(M,O,v,b);return{iterations:Pe,initialCost:qe,finalCost:Kn.cost,numObservations:l,meanReprojErrorPx:wt,converged:Vt}}var fi=`// ---------------------------------------------------------------------------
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
const MAX_EPI_CORR_GRAD: f32 = 0.08;
const MAX_EPI_EDGE_GRAD: f32 = 1.0;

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
@group(0) @binding(19) var<storage, read> triObsData: array<vec4f>;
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
  let ne = sqrt(dot(eVec, eVec) + 1e-8);
  let eHat = eVec / ne;

  let r = dot(bHat, eHat);
  let invD = 1.0 / max(1e-5, epiParams.delta);
  let dLdr = w * r * inverseSqrt(1.0 + (r * invD) * (r * invD));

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
  let coeff = -epiParams.lambdaDir * tw.w;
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
      if (abs(apq) <= 1e-7) { continue; }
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

fn obsReprojErr(cam: u32, od: vec4f, X: vec3f) -> f32 {
  let R = loadRot(cam);
  let C = camCenters[cam].xyz;
  let xc = mulRotVec(R, X - C);
  if (!(xc.z > 1e-4)) {
    return 1e9;
  }
  let intr = triCamIntr[cam];
  // Compare in undistorted pixel space using od.xy so radial distortion doesn't falsely reject valid tracks.
  let up = intr.x * (xc.x / xc.z) + intr.z;
  let vp = intr.y * (xc.y / xc.z) + intr.w;
  let uo = intr.x * od.x + intr.z;
  let vo = intr.y * od.y + intr.w;
  return length(vec2f(up - uo, vp - vo));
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
        if (d0 < minDot) {
          minDot = d0;
          rayFar = ray;
        }
        let df = dot(rayFar, ray);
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
`;const Er=new WeakMap;function Wn(n,e,t=!1){return{binding:n,visibility:GPUShaderStage.COMPUTE,buffer:t?{type:e,hasDynamicOffset:!0}:{type:e}}}async function Wt(n,e,t,o){const r=n.createBindGroupLayout({label:`global-sfm:${t}:bgl`,entries:o}),u=n.createPipelineLayout({label:`global-sfm:${t}:pl`,bindGroupLayouts:[r]}),s=await n.createComputePipelineAsync({label:`global-sfm:${t}`,layout:u,compute:{module:e,entryPoint:t}});return{layout:r,pipeline:s}}function go(n){const e=Er.get(n);if(e)return e;const t=(async()=>{n.pushErrorScope("validation"),n.pushErrorScope("out-of-memory");try{const o=n.createShaderModule({label:"global-sfm-wgsl",code:fi}),[r,u,s,l,i,a,c,f]=await Promise.all([Wt(n,o,"rotAvgZeroGrad",[Wn(0,"uniform",!0),Wn(4,"storage")]),Wt(n,o,"rotAvgPairGrad",[Wn(0,"uniform",!0),Wn(1,"storage"),Wn(2,"read-only-storage"),Wn(3,"read-only-storage"),Wn(4,"storage")]),Wt(n,o,"rotAvgAdamStep",[Wn(0,"uniform",!0),Wn(1,"storage"),Wn(4,"storage"),Wn(5,"storage"),Wn(6,"storage")]),Wt(n,o,"epipolarZeroGrad",[Wn(7,"uniform",!0),Wn(9,"storage"),Wn(4,"storage")]),Wt(n,o,"epipolarPairGrad",[Wn(7,"uniform",!0),Wn(1,"storage"),Wn(8,"storage"),Wn(10,"read-only-storage"),Wn(11,"read-only-storage"),Wn(9,"storage"),Wn(4,"storage")]),Wt(n,o,"epipolarEdgeGrad",[Wn(7,"uniform",!0),Wn(1,"storage"),Wn(8,"storage"),Wn(2,"read-only-storage"),Wn(12,"read-only-storage"),Wn(9,"storage")]),Wt(n,o,"epipolarAdamStep",[Wn(7,"uniform",!0),Wn(1,"storage"),Wn(8,"storage"),Wn(9,"storage"),Wn(4,"storage"),Wn(13,"storage"),Wn(14,"storage")]),Wt(n,o,"triangulateTracks",[Wn(15,"uniform"),Wn(1,"storage"),Wn(8,"storage"),Wn(16,"read-only-storage"),Wn(17,"read-only-storage"),Wn(18,"read-only-storage"),Wn(19,"read-only-storage"),Wn(20,"storage")])]),d=await n.popErrorScope(),p=await n.popErrorScope();return d||p?(Er.delete(n),null):{rotAvgZeroGrad:r,rotAvgPairGrad:u,rotAvgAdamStep:s,epipolarZeroGrad:l,epipolarPairGrad:i,epipolarEdgeGrad:a,epipolarAdamStep:c,triangulateTracks:f}}catch{try{await n.popErrorScope()}catch{}try{await n.popErrorScope()}catch{}return Er.delete(n),null}})();return Er.set(n,t),t}function we(n,e,t,o,r){const u=Math.max(16,Math.ceil(o/16)*16),s=n.createBuffer({label:`global-sfm:${t}`,size:u,usage:r});return e.push(s),s}function Le(n,e,t){t.byteLength!==0&&n.queue.writeBuffer(e,0,t.buffer,t.byteOffset,t.byteLength)}function Jt(n,e,t){return n.createBindGroup({layout:e.layout,entries:t.map(([o,r,u])=>({binding:o,resource:u!==void 0?{buffer:r,offset:0,size:u}:{buffer:r}}))})}async function jr(n,e){await n.mapAsync(GPUMapMode.READ,0,e);const t=new Float32Array(n.getMappedRange(0,e).slice(0));return n.unmap(),t}function mo(n,e){const t=new Float32Array(e*12);for(let o=0;o<e;o++){const r=o*9,u=o*12;t[u]=n[r],t[u+1]=n[r+1],t[u+2]=n[r+2],t[u+4]=n[r+3],t[u+5]=n[r+4],t[u+6]=n[r+5],t[u+8]=n[r+6],t[u+9]=n[r+7],t[u+10]=n[r+8]}return t}function Ba(n,e){const t=new Float64Array(e*9);for(let o=0;o<e;o++){const r=o*12,u=o*9;t[u]=n[r],t[u+1]=n[r+1],t[u+2]=n[r+2],t[u+3]=n[r+4],t[u+4]=n[r+5],t[u+5]=n[r+6],t[u+6]=n[r+8],t[u+7]=n[r+9],t[u+8]=n[r+10]}return t}function va(n,e){const t=new Float32Array(e*4);for(let o=0;o<e;o++)t[o*4]=n[o*3],t[o*4+1]=n[o*3+1],t[o*4+2]=n[o*3+2];return t}function di(n,e){const t=new Float64Array(e*3);for(let o=0;o<e;o++)t[o*3]=n[o*4],t[o*3+1]=n[o*4+1],t[o*3+2]=n[o*4+2];return t}function Pa(n){const e=n.length,t=new ArrayBuffer(Math.max(16,e*16)),o=new Uint32Array(t),r=new Float32Array(t),u=new Float32Array(Math.max(16,e*12)),s=new Float32Array(Math.max(16,e*4));let l=0;for(let a=0;a<e;a++)l+=n[a].weight;l=e>0?l/e:1;const i=l>1e-12?1/l:1;for(let a=0;a<e;a++){const c=n[a],f=c.weight*i;o[a*4]=c.idxA,o[a*4+1]=c.idxB,r[a*4+2]=f,r[a*4+3]=0;const d=c.R_ab,p=a*12;u[p]=d[0],u[p+1]=d[1],u[p+2]=d[2],u[p+4]=d[3],u[p+5]=d[4],u[p+6]=d[5],u[p+8]=d[6],u[p+9]=d[7],u[p+10]=d[8];const g=c.t_ab,y=a*4;s[y]=g[0],s[y+1]=g[1],s[y+2]=g[2],s[y+3]=f}return{edgeRecs:t,edgeR:u,edgeT:s}}async function pi(n,e,t,o,r=0,u=250){if(e<2||o.length===0||u<=0)return{rotations:new Float64Array(t)};const s=await go(n);if(!s)return null;const l=[];try{const i=mo(t,e),{edgeRecs:a,edgeR:c}=Pa(o),f=i.byteLength,d=we(n,l,"rotMats",f,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC),p=we(n,l,"rotEdges",a.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),g=we(n,l,"rotEdgeR",c.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),y=we(n,l,"gradOmega",e*12,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),B=we(n,l,"rotAdamM",e*16,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),w=we(n,l,"rotAdamV",e*16,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),m=we(n,l,"rotStage",f,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),S=48,P=Math.max(256,n.limits.minUniformBufferOffsetAlignment),T=new ArrayBuffer(u*P),x=.9,M=.999;for(let k=0;k<u;k++){const I=k*P,R=new Uint32Array(T,I,4),G=new Float32Array(T,I+16,8),q=k/Math.max(1,u-1),D=(15-12.5*q)*Math.PI/180,N=.002+.038*.5*(1+Math.cos(Math.PI*q));R[0]=e,R[1]=o.length,R[2]=r,R[3]=0,G[0]=N,G[1]=D,G[2]=x,G[3]=M,G[4]=1/(1-Math.pow(x,k+1)),G[5]=1/(1-Math.pow(M,k+1))}const O=we(n,l,"rotParamU",T.byteLength,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST);Le(n,d,i),Le(n,p,new Uint8Array(a)),Le(n,g,c),Le(n,O,new Uint8Array(T));const v=Jt(n,s.rotAvgZeroGrad,[[0,O,S],[4,y]]),b=Jt(n,s.rotAvgPairGrad,[[0,O,S],[1,d],[2,p],[3,g],[4,y]]),h=Jt(n,s.rotAvgAdamStep,[[0,O,S],[1,d],[4,y],[5,B],[6,w]]),A=Math.ceil(e/128),C=Math.ceil(o.length/128),E=n.createCommandEncoder({label:"global-sfm:rotAvg"});E.clearBuffer(y),E.clearBuffer(B),E.clearBuffer(w);const U=E.beginComputePass();for(let k=0;k<u;k++){const I=[k*P];k===0&&(U.setPipeline(s.rotAvgZeroGrad.pipeline),U.setBindGroup(0,v,I),U.dispatchWorkgroups(A)),U.setPipeline(s.rotAvgPairGrad.pipeline),U.setBindGroup(0,b,I),U.dispatchWorkgroups(C),U.setPipeline(s.rotAvgAdamStep.pipeline),U.setBindGroup(0,h,I),U.dispatchWorkgroups(A)}U.end(),E.copyBufferToBuffer(d,0,m,0,f),n.queue.submit([E.finish()]);const _=await jr(m,f);return{rotations:Ba(_,e)}}catch{return null}finally{for(const i of l)i.destroy()}}async function gi(n,e,t,o,r,u,s,l=0,i=300){const a=s.length>>>2;if(e<2||r.length===0||a===0||i<=0)return{rotations:new Float64Array(t),centers:new Float64Array(o)};const c=await go(n);if(!c)return null;const f=[];try{const d=mo(t,e),p=va(o,e),{edgeRecs:g,edgeT:y}=Pa(r),B=d.byteLength,w=p.byteLength,m=we(n,f,"epiRot",B,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC),S=we(n,f,"epiCenters",w,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC),P=we(n,f,"epiEdges",g.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),T=we(n,f,"epiEdgeT",y.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),x=we(n,f,"epiCorrMeta",u.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),M=we(n,f,"epiCorrRays",s.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),O=we(n,f,"epiGradC",e*12,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),v=we(n,f,"epiGradO",e*12,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),b=we(n,f,"epiAdamM",e*2*16,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),h=we(n,f,"epiAdamV",e*2*16,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),A=we(n,f,"epiRotStage",B,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),C=we(n,f,"epiCenterStage",w,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),E=48,U=Math.max(256,n.limits.minUniformBufferOffsetAlignment),_=new ArrayBuffer(i*U),k=.9,I=.999,R=Math.floor(i*.5);for(let X=0;X<i;X++){const un=X*U,bn=new Uint32Array(_,un,4),nn=new Float32Array(_,un+16,8),Bn=X<R,Mn=Bn?X/Math.max(1,R-1):(X-R)/Math.max(1,i-R-1),Pn=Bn?.03*(1-.5*Mn):.008*(1-.75*Mn),te=Bn?.004*(1-.5*Mn):.0015*(1-.75*Mn),dn=Bn?.015:.004,$=Bn?.25:.03;bn[0]=e,bn[1]=a,bn[2]=r.length,bn[3]=l,nn[0]=Pn,nn[1]=te,nn[2]=dn,nn[3]=$,nn[4]=k,nn[5]=I,nn[6]=1/(1-Math.pow(k,X+1)),nn[7]=1/(1-Math.pow(I,X+1))}const G=we(n,f,"epiParamU",_.byteLength,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST);Le(n,m,d),Le(n,S,p),Le(n,P,new Uint8Array(g)),Le(n,T,y),Le(n,x,u),Le(n,M,s),Le(n,G,new Uint8Array(_));const q=Jt(n,c.epipolarZeroGrad,[[7,G,E],[9,O],[4,v]]),D=Jt(n,c.epipolarPairGrad,[[7,G,E],[1,m],[8,S],[10,x],[11,M],[9,O],[4,v]]),N=Jt(n,c.epipolarEdgeGrad,[[7,G,E],[1,m],[8,S],[2,P],[12,T],[9,O]]),L=Jt(n,c.epipolarAdamStep,[[7,G,E],[1,m],[8,S],[9,O],[4,v],[13,b],[14,h]]),j=Math.ceil(e/128),H=Math.ceil(a/128),F=Math.ceil(r.length/128),z=n.createCommandEncoder({label:"global-sfm:epipolar"});z.clearBuffer(O),z.clearBuffer(v),z.clearBuffer(b),z.clearBuffer(h);const Y=z.beginComputePass();for(let X=0;X<i;X++){const un=[X*U];X===0&&(Y.setPipeline(c.epipolarZeroGrad.pipeline),Y.setBindGroup(0,q,un),Y.dispatchWorkgroups(j)),Y.setPipeline(c.epipolarPairGrad.pipeline),Y.setBindGroup(0,D,un),Y.dispatchWorkgroups(H),Y.setPipeline(c.epipolarEdgeGrad.pipeline),Y.setBindGroup(0,N,un),Y.dispatchWorkgroups(F),Y.setPipeline(c.epipolarAdamStep.pipeline),Y.setBindGroup(0,L,un),Y.dispatchWorkgroups(1)}Y.end(),z.copyBufferToBuffer(m,0,A,0,B),z.copyBufferToBuffer(S,0,C,0,w),n.queue.submit([z.finish()]);const[W,K]=await Promise.all([jr(A,B),jr(C,w)]);return{rotations:Ba(W,e),centers:di(K,e)}}catch{return null}finally{for(const d of f)d.destroy()}}async function Sa(n,e,t,o,r,u,s,l){if(u.numTracks===0||e<2)return new Float32Array(0);const i=await go(n);if(!i)return null;const a=[];try{const c=mo(t,e),f=va(o,e),d=new Float32Array(u.numObs*4);for(let C=0;C<u.numObs;C++)d[C*4]=u.obsNormXY[C*2],d[C*4+1]=u.obsNormXY[C*2+1],d[C*4+2]=u.obsPxXY[C*2],d[C*4+3]=u.obsPxXY[C*2+1];const p=u.numTracks*16,g=new ArrayBuffer(32),y=new Uint32Array(g,0,4),B=new Float32Array(g,16,4);y[0]=u.numTracks,y[1]=e,B[0]=s,B[1]=Math.cos(l*Math.PI/180);const w=we(n,a,"triParams",32,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST),m=we(n,a,"triRot",c.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),S=we(n,a,"triCenters",f.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),P=we(n,a,"triIntr",r.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),T=we(n,a,"triPtr",u.trackPtr.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),x=we(n,a,"triObsMeta",u.obsImg.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),M=we(n,a,"triObsData",d.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),O=we(n,a,"triOut",p,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),v=we(n,a,"triStage",p,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST);Le(n,w,new Uint8Array(g)),Le(n,m,c),Le(n,S,f),Le(n,P,r),Le(n,T,u.trackPtr),Le(n,x,u.obsImg),Le(n,M,d);const b=Jt(n,i.triangulateTracks,[[15,w],[1,m],[8,S],[16,P],[17,T],[18,x],[19,M],[20,O]]),h=n.createCommandEncoder({label:"global-sfm:triangulate"}),A=h.beginComputePass();return A.setPipeline(i.triangulateTracks.pipeline),A.setBindGroup(0,b),A.dispatchWorkgroups(Math.ceil(u.numTracks/64)),A.end(),h.copyBufferToBuffer(O,0,v,0,p),n.queue.submit([h.finish()]),await jr(v,p)}catch{return null}finally{for(const c of a)c.destroy()}}function _r(n){return n[0][0]*(n[1][1]*n[2][2]-n[1][2]*n[2][1])-n[0][1]*(n[1][0]*n[2][2]-n[1][2]*n[2][0])+n[0][2]*(n[1][0]*n[2][1]-n[1][1]*n[2][0])}function mi(n,e,t=1e-12){const o=_r(n);if(!(Math.abs(o)>t))return null;const r=u=>n.map((s,l)=>s.map((i,a)=>a===u?e[l]:i));return[_r(r(0))/o,_r(r(1))/o,_r(r(2))/o]}const pr=[[3,0,0],[2,1,0],[2,0,1],[1,2,0],[1,1,1],[1,0,2],[0,3,0],[0,2,1],[0,1,2],[0,0,3],[2,0,0],[1,1,0],[1,0,1],[0,2,0],[0,1,1],[0,0,2],[1,0,0],[0,1,0],[0,0,1],[0,0,0]],St=(n,e,t)=>n*16+e*4+t,Et=new Map(pr.map((n,e)=>[St(...n),e])),yi=pr.slice(10),ka=new Int8Array(400).fill(-1);for(let n=0;n<20;n++){const[e,t,o]=pr[n];for(let r=0;r<20;r++){const[u,s,l]=pr[r],i=Et.get(St(e+u,t+s,o+l));i!==void 0&&(ka[n*20+r]=i)}}function He(n,e){const t=new Float64Array(20);for(let o=0;o<20;o++){const r=n[o];if(r===0)continue;const u=o*20;for(let s=0;s<20;s++){const l=e[s];if(l===0)continue;const i=ka[u+s];if(i<0)throw new Error("five-point: degree overflow");t[i]+=r*l}}return t}const mt=(n,e,t=1)=>n.map((o,r)=>o+t*e[r]),bi=(n,e)=>n.map(t=>t*e);function hi(n,e,t,o){let r=0;for(let u=0;u<20;u++)if(n[u]){const[s,l,i]=pr[u];r+=n[u]*e**s*t**l*o**i}return r}function wi(n,e,t,o){let r=0,u=0,s=0;for(let l=0;l<20;l++){if(!n[l])continue;const[i,a,c]=pr[l];i&&(r+=n[l]*i*e**(i-1)*t**a*o**c),a&&(u+=n[l]*a*e**i*t**(a-1)*o**c),c&&(s+=n[l]*c*e**i*t**a*o**(c-1))}return[r,u,s]}function xi(n,e,t,o){for(let r=0;r<6;r++){const u=[[0,0,0],[0,0,0],[0,0,0]],s=[0,0,0];let l=0;for(const a of n){const c=hi(a,e,t,o),f=wi(a,e,t,o);l+=c*c;for(let d=0;d<3;d++){s[d]+=f[d]*c;for(let p=0;p<3;p++)u[d][p]+=f[d]*f[p]}}if(l<1e-30)break;const i=mi(u,s,1e-300);if(!i)break;e-=i[0],t-=i[1],o-=i[2]}return[e,t,o]}function Aa(n){const e=n.length,t=n.map(s=>Float64Array.from(s)),o=Array.from({length:e},(s,l)=>{const i=new Float64Array(e);return i[l]=1,i});for(let s=0;s<60;s++){let l=0;for(let i=0;i<e;i++)for(let a=i+1;a<e;a++)l+=t[i][a]*t[i][a];if(l<1e-30)break;for(let i=0;i<e;i++)for(let a=i+1;a<e;a++){if(Math.abs(t[i][a])<1e-300)continue;const c=(t[a][a]-t[i][i])/(2*t[i][a]),f=Math.sign(c||1)/(Math.abs(c)+Math.sqrt(c*c+1)),d=1/Math.sqrt(f*f+1),p=f*d;for(let g=0;g<e;g++){const y=t[g][i],B=t[g][a];t[g][i]=d*y-p*B,t[g][a]=p*y+d*B}for(let g=0;g<e;g++){const y=t[i][g],B=t[a][g];t[i][g]=d*y-p*B,t[a][g]=p*y+d*B}for(let g=0;g<e;g++){const y=o[g][i],B=o[g][a];o[g][i]=d*y-p*B,o[g][a]=p*y+d*B}}}const r=t.map((s,l)=>s[l]),u=r.map((s,l)=>l).sort((s,l)=>r[s]-r[l]);return{values:u.map(s=>r[s]),vectors:u.map(s=>o.map(l=>l[s]))}}function Bi(n){const e=n.length,t=n.map(a=>Float64Array.from(a));for(let a=1;a<e-1;a++){let c=0,f=a;for(let d=a;d<e;d++)Math.abs(t[d][a-1])>Math.abs(c)&&(c=t[d][a-1],f=d);if(f!==a){for(let d=a-1;d<e;d++){const p=t[f][d];t[f][d]=t[a][d],t[a][d]=p}for(let d=0;d<e;d++){const p=t[d][f];t[d][f]=t[d][a],t[d][a]=p}}if(c!==0)for(f=a+1;f<e;f++){let d=t[f][a-1];if(d!==0){d/=c,t[f][a-1]=d;for(let p=a;p<e;p++)t[f][p]-=d*t[a][p];for(let p=0;p<e;p++)t[p][a]+=d*t[p][f]}}}for(let a=2;a<e;a++)for(let c=0;c<a-1;c++)t[a][c]=0;const o=new Float64Array(e),r=new Float64Array(e);let u=0;for(let a=0;a<e;a++)for(let c=Math.max(a-1,0);c<e;c++)u+=Math.abs(t[a][c]);let s=e-1,l=0;for(;s>=0;){let a=0,c;do{for(c=s;c>=1;c--){const d=Math.abs(t[c-1][c-1])+Math.abs(t[c][c]);if(Math.abs(t[c][c-1])<=1e-15*(d||u)){t[c][c-1]=0;break}}const f=t[s][s];if(c===s)o[s]=f+l,r[s--]=0;else{const d=t[s-1][s-1],p=t[s][s-1]*t[s-1][s];if(c===s-1){const g=.5*(d-f),y=g*g+p,B=Math.sqrt(Math.abs(y)),w=f+l;if(y>=0){const m=g+(g>=0?Math.abs(B):-Math.abs(B));o[s-1]=o[s]=w+m,m&&(o[s]=w-p/m),r[s-1]=r[s]=0}else o[s-1]=o[s]=w+g,r[s-1]=-(r[s]=B);s-=2}else{if(a===60)throw new Error("five-point: QR did not converge");let g=f,y=d,B=p;if(a===10||a===20){l+=f;for(let M=0;M<=s;M++)t[M][M]-=f;const x=Math.abs(t[s][s-1])+Math.abs(t[s-1][s-2]);g=y=.75*x,B=-.4375*x*x}++a;let w,m,S,P,T;for(w=s-2;w>=c;w--){T=t[w][w],P=g-T;const x=y-T;m=(P*x-B)/t[w+1][w]+t[w][w+1],S=t[w+1][w+1]-T-P-x,P=t[w+2][w+1];const M=Math.abs(m)+Math.abs(S)+Math.abs(P);if(m/=M,S/=M,P/=M,w===c)break;const O=Math.abs(t[w][w-1])*(Math.abs(S)+Math.abs(P)),v=Math.abs(m)*(Math.abs(t[w-1][w-1])+Math.abs(T)+Math.abs(t[w+1][w+1]));if(O<=1e-15*v)break}for(let x=w+2;x<=s;x++)t[x][x-2]=0,x!==w+2&&(t[x][x-3]=0);for(let x=w;x<=s-1;x++)if(x!==w){m=t[x][x-1],S=t[x+1][x-1],P=0,x!==s-1&&(P=t[x+2][x-1]);const M=Math.abs(m)+Math.abs(S)+Math.abs(P);if(M!==0)m/=M,S/=M,P/=M;else continue;const O=(m>=0?1:-1)*Math.sqrt(m*m+S*S+P*P);if(O===0)continue;t[x][x-1]=-O*M,m+=O;const v=m/O,b=S/O,h=P/O;S/=m,P/=m;for(let C=x;C<=s;C++)m=t[x][C]+S*t[x+1][C],x!==s-1&&(m+=P*t[x+2][C],t[x+2][C]-=m*h),t[x+1][C]-=m*b,t[x][C]-=m*v;const A=s<x+3?s:x+3;for(let C=c;C<=A;C++)m=v*t[C][x]+b*t[C][x+1],x!==s-1&&(m+=h*t[C][x+2],t[C][x+2]-=m*P),t[C][x+1]-=m*S,t[C][x]-=m}else{const M=(m>=0?1:-1)*Math.sqrt(m*m+S*S+P*P);if(M===0)continue;c!==w&&(t[x][x-1]=-t[x][x-1]),m+=M;const O=m/M,v=S/M,b=P/M;S/=m,P/=m;for(let A=x;A<=s;A++)m=t[x][A]+S*t[x+1][A],x!==s-1&&(m+=P*t[x+2][A],t[x+2][A]-=m*b),t[x+1][A]-=m*v,t[x][A]-=m*O;const h=s<x+3?s:x+3;for(let A=c;A<=h;A++)m=O*t[A][x]+v*t[A][x+1],x!==s-1&&(m+=b*t[A][x+2],t[A][x+2]-=m*P),t[A][x+1]-=m*S,t[A][x]-=m}}}}while(c<s-1)}const i=[];for(let a=0;a<e;a++)Math.abs(r[a])<=1e-9*(1+Math.abs(o[a]))&&i.push(o[a]);return i}function vi(n,e){const t=n.length,o=Array.from({length:t},(a,c)=>{const f=new Float64Array(t);for(let d=0;d<t;d++)f[d]=n[c][d]-(c===d?e:0);return f}),r=new Int32Array(t);for(let a=0;a<t;a++)r[a]=a;const u=t-1;let s=!0;for(let a=0;a<u;a++){let c=a,f=a,d=0;for(let y=a;y<t;y++){const B=o[y];for(let w=a;w<t;w++){const m=Math.abs(B[w]);m>d&&(d=m,c=y,f=w)}}if(!(d>1e-14)||!Number.isFinite(d)){s=!1;break}if(c!==a){const y=o[a];o[a]=o[c],o[c]=y}if(f!==a){for(let B=0;B<t;B++){const w=o[B][a];o[B][a]=o[B][f],o[B][f]=w}const y=r[a];r[a]=r[f],r[f]=y}const p=o[a],g=p[a];for(let y=a+1;y<t;y++){const B=o[y],w=B[a]/g;if(w!==0){B[a]=0;for(let m=a+1;m<t;m++)B[m]-=w*p[m]}}}if(s){const a=new Float64Array(t);a[u]=1;for(let d=u-1;d>=0;d--){const p=o[d];let g=0;for(let y=d+1;y<t;y++)g+=p[y]*a[y];a[d]=-g/p[d]}const c=new Float64Array(t);let f=0;for(let d=0;d<t;d++){const p=a[d];if(!Number.isFinite(p)){s=!1;break}c[r[d]]=p,f+=p*p}if(s&&f>0&&Number.isFinite(f)){const d=1/Math.sqrt(f);for(let p=0;p<t;p++)c[p]*=d;return c}}const l=n.map((a,c)=>a.map((f,d)=>f-(c===d?e:0))),i=Array.from({length:t},(a,c)=>{const f=new Float64Array(t);for(let d=0;d<t;d++){let p=0;for(let g=0;g<t;g++)p+=l[g][c]*l[g][d];f[d]=p}return f});return Aa(i).vectors[0]}function Pi(n,e){const t=[];for(let x=0;x<5;x++){const[M,O]=n[x],[v,b]=e[x];t.push([v*M,v*O,v,b*M,b*O,b,M,O,1])}const o=Array.from({length:9},(x,M)=>Array.from({length:9},(O,v)=>{let b=0;for(let h=0;h<5;h++)b+=t[h][M]*t[h][v];return b})),r=Aa(o).vectors.slice(0,4),u=Et.get(St(1,0,0)),s=Et.get(St(0,1,0)),l=Et.get(St(0,0,1)),i=Et.get(St(0,0,0)),a=Array.from({length:3},(x,M)=>Array.from({length:3},(O,v)=>{const b=new Float64Array(20);return b[u]=r[0][3*M+v],b[s]=r[1][3*M+v],b[l]=r[2][3*M+v],b[i]=r[3][3*M+v],b})),c=[],f=mt(mt(He(a[0][0],mt(He(a[1][1],a[2][2]),He(a[1][2],a[2][1]),-1)),He(a[0][1],mt(He(a[1][0],a[2][2]),He(a[1][2],a[2][0]),-1)),-1),He(a[0][2],mt(He(a[1][0],a[2][1]),He(a[1][1],a[2][0]),-1)));c.push(f);const d=Array.from({length:3},(x,M)=>Array.from({length:3},(O,v)=>{let b=He(a[M][0],a[v][0]);return b=mt(b,He(a[M][1],a[v][1])),mt(b,He(a[M][2],a[v][2]))})),p=mt(mt(d[0][0],d[1][1]),d[2][2]);for(let x=0;x<3;x++)for(let M=0;M<3;M++){let O=He(d[x][0],a[0][M]);O=mt(O,He(d[x][1],a[1][M])),O=mt(O,He(d[x][2],a[2][M])),c.push(mt(bi(O,2),He(p,a[x][M]),-1))}const g=c.map(x=>Float64Array.from(x));for(let x=0;x<10;x++){let M=x;for(let v=x+1;v<10;v++)Math.abs(g[v][x])>Math.abs(g[M][x])&&(M=v);if(Math.abs(g[M][x])<1e-14)return[];[g[x],g[M]]=[g[M],g[x]];const O=g[x][x];for(let v=x;v<20;v++)g[x][v]/=O;for(let v=0;v<10;v++){if(v===x||g[v][x]===0)continue;const b=g[v][x];for(let h=x;h<20;h++)g[v][h]-=b*g[x][h]}}const y=yi.map(([x,M,O])=>{const v=new Float64Array(10),b=Et.get(St(x+1,M,O));if(b>=10)v[b-10]=1;else for(let h=0;h<10;h++)v[h]=-g[b][10+h];return v}),B=[],w=Et.get(St(1,0,0))-10,m=Et.get(St(0,1,0))-10,S=Et.get(St(0,0,1))-10,P=Et.get(St(0,0,0))-10;let T;try{T=Bi(y.map(x=>Array.from(x)))}catch{return[]}for(const x of T){const M=vi(y.map(C=>Array.from(C)),x);if(Math.abs(M[P])<1e-12)continue;const[O,v,b]=xi(c,M[w]/M[P],M[m]/M[P],M[S]/M[P]),h=new Array(9);for(let C=0;C<9;C++)h[C]=O*r[0][C]+v*r[1][C]+b*r[2][C]+r[3][C];const A=Math.hypot(...h);!(A>0)||!Number.isFinite(A)||B.push(h.map(C=>C/A))}return B}function zo(n,e,t,o,r){const u=n[0],s=n[1],l=n[2],i=n[3],a=n[4],c=n[5],f=n[6],d=n[7],p=n[8],g=u*e+s*t+l,y=i*e+a*t+c,B=f*e+d*t+p,w=u*o+i*r+f,m=s*o+a*r+d,S=o*g+r*y+B,P=g*g+y*y+w*w+m*m;return P>0?S*S/P:1/0}function Si(n,e,{thresh:t=.001,maxIters:o=400,minIters:r=64,confidence:u=.999,altFrac:s=.9,maxAlternatives:l=4}={}){const i=Math.min(n.length,e.length);if(i<5)return null;const a=t*t,c=new Float64Array(i),f=new Float64Array(i),d=new Float64Array(i),p=new Float64Array(i);for(let h=0;h<i;h++)c[h]=n[h][0],f[h]=n[h][1],d[h]=e[h][0],p[h]=e[h][1];let g=(625341585^i)>>>0;const y=()=>(g=g*1664525+1013904223>>>0,g/2**32);let B=0,w=o;const m=[],S=(h,A)=>Math.abs(h.reduce((C,E,U)=>C+E*A[U],0))>.999,P=(h,A)=>{const C=m.findIndex(E=>S(E.E,h));C>=0?A>m[C].count&&(m[C]={E:h,count:A}):m.push({E:h,count:A}),m.sort((E,U)=>U.count-E.count),m.length>l*2&&(m.length=l*2)},T=new Int32Array(5),x=new Array(5),M=new Array(5);for(let h=0;h<w;h++){let A=0;for(;A<5;){const C=Math.floor(y()*i);let E=!1;for(let U=0;U<A;U++)if(T[U]===C){E=!0;break}E||(T[A]=C,x[A]=n[C],M[A]=e[C],A++)}for(const C of Pi(x,M)){let E=0;for(let U=0;U<i;U++)zo(C,c[U],f[U],d[U],p[U])<=a&&E++;if(E>=s*B&&P(C,E),E>B){B=E;const U=E/i,_=Math.log(1-u)/Math.log(Math.max(1e-12,1-U**5));w=Math.min(o,Math.max(h+1,r,Math.ceil(_)))}}}if(!m.length)return null;const O=m[0].E,v=new Uint8Array(i);for(let h=0;h<i;h++)v[h]=zo(O,c[h],f[h],d[h],p[h])<=a?1:0;const b=m.filter(h=>h.count>=s*B).slice(0,l);return{E:O,inliers:v,count:B,alternatives:b}}function gr(n,e,t){const o=t??new Float64Array(9),r=n[0],u=n[1],s=n[2],l=n[3],i=n[4],a=n[5],c=n[6],f=n[7],d=n[8],p=e[0],g=e[1],y=e[2],B=e[3],w=e[4],m=e[5],S=e[6],P=e[7],T=e[8];return o[0]=r*p+u*B+s*S,o[1]=r*g+u*w+s*P,o[2]=r*y+u*m+s*T,o[3]=l*p+i*B+a*S,o[4]=l*g+i*w+a*P,o[5]=l*y+i*m+a*T,o[6]=c*p+f*B+d*S,o[7]=c*g+f*w+d*P,o[8]=c*y+f*m+d*T,o}function ki(n,e,t){const o=n[0],r=n[1],u=n[2],s=n[3],l=n[4],i=n[5],a=n[6],c=n[7],f=n[8],d=e[0],p=e[1],g=e[2],y=e[3],B=e[4],w=e[5],m=e[6],S=e[7],P=e[8];t[0]=o*d+s*y+a*m,t[1]=o*p+s*B+a*S,t[2]=o*g+s*w+a*P,t[3]=r*d+l*y+c*m,t[4]=r*p+l*B+c*S,t[5]=r*g+l*w+c*P,t[6]=u*d+i*y+f*m,t[7]=u*p+i*B+f*S,t[8]=u*g+i*w+f*P}function jo(n,e,t){const o=n[0],r=n[1],u=n[2],s=n[3],l=n[4],i=n[5],a=n[6],c=n[7],f=n[8],d=e[0],p=e[1],g=e[2],y=e[3],B=e[4],w=e[5],m=e[6],S=e[7],P=e[8];t[0]=o*d+r*p+u*g,t[1]=o*y+r*B+u*w,t[2]=o*m+r*S+u*P,t[3]=s*d+l*p+i*g,t[4]=s*y+l*B+i*w,t[5]=s*m+l*S+i*P,t[6]=a*d+c*p+f*g,t[7]=a*y+c*B+f*w,t[8]=a*m+c*S+f*P}function ro(n){return n[0]*(n[4]*n[8]-n[5]*n[7])-n[1]*(n[3]*n[8]-n[5]*n[6])+n[2]*(n[3]*n[7]-n[4]*n[6])}function Ai(n,e){const t=n[0]*e[0]+n[1]*e[1]+n[2]*e[2]+n[3]*e[3]+n[4]*e[4]+n[5]*e[5]+n[6]*e[6]+n[7]*e[7]+n[8]*e[8],o=Math.max(-1,Math.min(1,(t-1)*.5));return Math.acos(o)}function Ca(n,e,t,o,r,u,s,l){const i=l??new Float64Array(9),a=n[0],c=n[1],f=n[2],d=n[3],p=n[4],g=n[5],y=n[6],B=n[7],w=n[8],m=a*e,S=c*e,P=a*t+c*o+f,T=d*e,x=p*e,M=d*t+p*o+g,O=y*e,v=B*e,b=y*t+B*o+w;return i[0]=r*m,i[1]=r*S,i[2]=r*P,i[3]=r*T,i[4]=r*x,i[5]=r*M,i[6]=u*m+s*T+O,i[7]=u*S+s*x+v,i[8]=u*P+s*M+b,i}function yo(n){let e=0;for(let b=0;b<9;b++){const h=Math.abs(n[b]);h>e&&(e=h)}if(!(e>1e-30)||!Number.isFinite(e))return null;const t=1/e,o=new Float64Array(9);for(let b=0;b<9;b++)o[b]=n[b]*t;const r=new Float64Array(9);ki(o,o,r);const u=new Float64Array([1,0,0,0,1,0,0,0,1]);for(let b=0;b<30&&!(Math.abs(r[1])+Math.abs(r[2])+Math.abs(r[5])<=1e-15*(Math.abs(r[0])+Math.abs(r[4])+Math.abs(r[8])+1e-30));b++)for(let A=0;A<3;A++){const C=A===0||A===1?0:1,E=A===0?1:2,U=r[C*3+E];if(Math.abs(U)<=1e-18)continue;const _=r[C*3+C],k=r[E*3+E],I=(k-_)/(2*U),R=I>=0?1/(I+Math.sqrt(1+I*I)):-1/(-I+Math.sqrt(1+I*I)),G=1/Math.sqrt(1+R*R),q=R*G;r[C*3+C]=_-R*U,r[E*3+E]=k+R*U,r[C*3+E]=0,r[E*3+C]=0;const D=3-C-E,N=r[D*3+C],L=r[D*3+E];r[D*3+C]=r[C*3+D]=G*N-q*L,r[D*3+E]=r[E*3+D]=q*N+G*L;for(let j=0;j<3;j++){const H=u[j*3+C],F=u[j*3+E];u[j*3+C]=G*H-q*F,u[j*3+E]=q*H+G*F}}const s=[0,1,2],l=[Math.max(0,r[0]),Math.max(0,r[4]),Math.max(0,r[8])];s.sort((b,h)=>l[h]-l[b]);const i=new Float64Array([Math.sqrt(l[s[0]])*e,Math.sqrt(l[s[1]])*e,Math.sqrt(l[s[2]])*e]),a=new Float64Array(9);for(let b=0;b<3;b++){const h=s[b];a[b]=u[h],a[3+b]=u[3+h],a[6+b]=u[6+h]}ro(a)<0&&(a[2]=-a[2],a[5]=-a[5],a[8]=-a[8]);const c=new Float64Array(9),f=o[0]*a[0]+o[1]*a[3]+o[2]*a[6],d=o[3]*a[0]+o[4]*a[3]+o[5]*a[6],p=o[6]*a[0]+o[7]*a[3]+o[8]*a[6],g=Math.hypot(f,d,p);if(!(g>1e-12))return null;const y=f/g,B=d/g,w=p/g;let m=o[0]*a[1]+o[1]*a[4]+o[2]*a[7],S=o[3]*a[1]+o[4]*a[4]+o[5]*a[7],P=o[6]*a[1]+o[7]*a[4]+o[8]*a[7];const T=m*y+S*B+P*w;m-=T*y,S-=T*B,P-=T*w;const x=Math.hypot(m,S,P);if(!(x>1e-12))return null;m/=x,S/=x,P/=x;const M=B*P-w*S,O=w*m-y*P,v=y*S-B*m;return c[0]=y,c[1]=m,c[2]=M,c[3]=B,c[4]=S,c[5]=O,c[6]=w,c[7]=P,c[8]=v,{U:c,S:i,V:a}}function oo(n,e,t){const o=Math.max(e,t,1);return Math.max(.55*o,Math.min(3*o,n))}function Ci(n,e){const t=e.filter(m=>m.inlierCount>=24&&m.F.length===9).slice().sort((m,S)=>S.inlierCount-m.inlierCount).slice(0,48);if(t.length===0)return 1;const o=new Float64Array(9),r=m=>{let S=0,P=0;for(let x=0;x<t.length;x++){const M=t[x],O=n[M.idxA],v=n[M.idxB],b=oo(O.focalPriorPx*m,O.width,O.height),h=oo(v.focalPriorPx*m,v.width,v.height);Ca(M.F,b,O.cx,O.cy,h,v.cx,v.cy,o);const A=yo(o);if(!A)continue;const C=A.S[0],E=A.S[1],U=C+E;if(!(U>1e-18))continue;const _=Math.abs(C-E)/U;S+=M.inlierCount*_,P+=M.inlierCount}if(P===0)return 1e9;const T=Math.log(m);return S/P+.0015*T*T},u=25,s=Math.log(.5),l=Math.log(2);let i=0,a=1/0;const c=new Float64Array(u);for(let m=0;m<u;m++){const S=Math.exp(s+(l-s)*(m/(u-1)));c[m]=S;const P=r(S);P<a&&(a=P,i=m)}let f=c[Math.max(0,i-1)],d=c[Math.min(u-1,i+1)];const p=.5*(Math.sqrt(5)-1);let g=d-p*(d-f),y=f+p*(d-f),B=r(g),w=r(y);for(let m=0;m<16;m++)B<w?(d=y,y=g,w=B,g=d-p*(d-f),B=r(g)):(f=g,g=y,B=w,y=f+p*(d-f),w=r(y));return B<w?g:y}function qo(n,e,t,o,r,u){const s=Math.hypot(n,e,1),l=n/s,i=e/s,a=1/s,c=Math.hypot(t,o,1),f=t/c,d=o/c,p=1/c,g=r[0]*f+r[3]*d+r[6]*p,y=r[1]*f+r[4]*d+r[7]*p,B=r[2]*f+r[5]*d+r[8]*p,w=-(r[0]*u[0]+r[3]*u[1]+r[6]*u[2]),m=-(r[1]*u[0]+r[4]*u[1]+r[7]*u[2]),S=-(r[2]*u[0]+r[5]*u[1]+r[8]*u[2]),P=l*g+i*y+a*B,T=1-P*P;if(!(T>1e-10))return null;const x=w*l+m*i+S*a,M=w*g+m*y+S*B,O=(x-P*M)/T,v=(P*x-M)/T;if(!Number.isFinite(O)||!Number.isFinite(v))return null;const b=O*a,h=v*p;return{zA:b,zB:h,cosAngle:P}}function Vo(n,e,t,o,r,u,s,l,i,a){const c=yo(n);if(!c)return null;const{U:f,S:d,V:p}=c;if(!(d[0]>1e-15)||d[1]<1e-6*d[0])return null;const g=new Float64Array([0,-1,0,1,0,0,0,0,1]),y=new Float64Array([0,1,0,-1,0,0,0,0,1]),B=gr(f,g),w=gr(f,y),m=new Float64Array(9),S=new Float64Array(9);if(jo(B,p,m),jo(w,p,S),ro(m)<0)for(let _=0;_<9;_++)m[_]=-m[_];if(ro(S)<0)for(let _=0;_<9;_++)S[_]=-S[_];const P=Math.hypot(f[2],f[5],f[8]);if(!(P>1e-12))return null;const T=new Float64Array([f[2]/P,f[5]/P,f[8]/P]),x=new Float64Array([-T[0],-T[1],-T[2]]),M=[{R:m,t:T},{R:m,t:x},{R:S,t:T},{R:S,t:x}],O=o.length>>1;if(O===0)return null;const v=Math.min(64,O),b=1/r,h=1/l,A=Math.cos(.1*Math.PI/180);let C=-1,E=0,U=!1;for(let _=0;_<4;_++){const{R:k,t:I}=M[_];let R=0,G=0;const q=[];for(let N=0;N<v;N++){const L=Math.floor(N*O/v),j=o[L*2],H=o[L*2+1],F=(e[j*2]-u)*b,z=(e[j*2+1]-s)*b,Y=(t[H*2]-i)*h,W=(t[H*2+1]-a)*h,K=qo(F,z,Y,W,k,I);K&&(Math.abs(K.cosAngle)>A||(G+=1,q.push(K.zA),K.zA>1e-4&&K.zB>1e-4&&K.zA<1e6&&K.zB<1e6&&(R+=1)))}if(G===0)for(let N=0;N<v;N++){const L=Math.floor(N*O/v),j=o[L*2],H=o[L*2+1],F=(e[j*2]-u)*b,z=(e[j*2+1]-s)*b,Y=(t[H*2]-i)*h,W=(t[H*2+1]-a)*h,K=qo(F,z,Y,W,k,I);K&&(G+=1,q.push(K.zA),K.zA>1e-4&&K.zB>1e-4&&(R+=1))}const D=G>0?R/G:0;D>C&&(C=D,E=_,q.length>0?(q.sort((N,L)=>N-L),U=q[q.length>>1]>0):U=!1)}return{R:M[E].R,t:M[E].t,cheiralityScore:C,medianDepthOk:U}}function Ia(n){const e=new Map,t=(o,r,u,s)=>{let l=e.get(o);l||(l=new Map,e.set(o,l)),l.set(r,{R:u,forward:s})};for(const o of n)t(o.idxA,o.idxB,o.R_ab,!0),t(o.idxB,o.idxA,o.R_ab,!1);return e}function Yo(n,e){if(n.forward)e.set(n.R);else{const t=n.R;e[0]=t[0],e[1]=t[3],e[2]=t[6],e[3]=t[1],e[4]=t[4],e[5]=t[7],e[6]=t[2],e[7]=t[5],e[8]=t[8]}}const Wo=new Float64Array(9),Ho=new Float64Array(9),Ko=new Float64Array(9),Xo=new Float64Array(9),Ii=new Float64Array([1,0,0,0,1,0,0,0,1]);function ao(n,e,t,o,r=24){const u=n.get(e),s=n.get(t);if(!u||!s)return{count:0,medianRad:1/0};const l=u.size<s.size?u:s,i=u.size<s.size?s:u,a=[];for(const c of l.keys()){if(c===e||c===t||!i.has(c))continue;const f=s.get(c),d=n.get(c)?.get(e);if(!(!f||!d)&&(Yo(f,Wo),Yo(d,Ho),gr(Wo,o,Xo),gr(Ho,Xo,Ko),a.push(Ai(Ko,Ii)),a.length>=r))break}return a.length===0?{count:0,medianRad:1/0}:(a.sort((c,f)=>c-f),{count:a.length,medianRad:a[a.length>>1]})}function Mi(n,e,t){const o=n.length,r=[],u=new Float64Array(9),s=[],l=[];for(let w=0;w<e.length;w++){const m=e[w];if(m.inlierCount<16||m.F.length!==9||m.idxA===m.idxB||m.idxA<0||m.idxB<0||m.idxA>=o||m.idxB>=o)continue;const S=n[m.idxA],P=n[m.idxB],T=t[m.idxA],x=t[m.idxB];Ca(m.F,T,S.cx,S.cy,x,P.cx,P.cy,u);const M=yo(u),O=M&&M.S[0]>1e-15?M.S[1]/M.S[0]:0,v=m.inliers.subarray(0,m.inlierCount*2),b=O>1e-6?Vo(u,S.xy,P.xy,v,T,S.cx,S.cy,x,P.cx,P.cy):null,h=!!(b&&b.cheiralityScore>=.65&&b.medianDepthOk);s.push({pair:m,svRatio:O,decomp:b,pass1Ok:h}),h&&b&&O>=.85&&m.inlierCount>=60&&l.push({idxA:m.idxA,idxB:m.idxB,R_ab:b.R})}const i=Ia(l),a=5*Math.PI/180,c=96;for(let w=0;w<s.length;w++){const m=s[w],S=m.pair,P=n[S.idxA],T=n[S.idxB],x=t[S.idxA],M=t[S.idxB],O=S.inliers.subarray(0,S.inlierCount*2),v=m.pass1Ok&&m.decomp?ao(i,S.idxA,S.idxB,m.decomp.R):{count:0,medianRad:1/0};let b=m.pass1Ok?m.decomp:null;if(!m.pass1Ok||m.svRatio<.85||S.inlierCount<80||v.count>0&&v.medianRad>a){const A=O.length>>>1,C=Math.min(c,A),E=new Array(C),U=new Array(C),_=1/x,k=1/M;for(let R=0;R<C;R++){const G=C===A?R:Math.floor(R*A/C),q=O[G*2],D=O[G*2+1];E[R]=[(P.xy[q*2]-P.cx)*_,(P.xy[q*2+1]-P.cy)*_],U[R]=[(T.xy[D*2]-T.cx)*k,(T.xy[D*2+1]-T.cy)*k]}const I=Si(E,U,{thresh:1.2/Math.min(x,M),maxIters:32,minIters:12,confidence:.99,maxAlternatives:2});if(I&&I.count>=12){const R=I.alternatives.length>0?I.alternatives.map(L=>L.E):[I.E];let G=null,q=0,D=1/0,N=-1;for(const L of R){const j=Vo(L,P.xy,T.xy,O,x,P.cx,P.cy,M,T.cx,T.cy);if(!j||j.cheiralityScore<.65||!j.medianDepthOk)continue;const H=ao(i,S.idxA,S.idxB,j.R);(!G||H.count>0&&q===0||H.count>0&&q>0&&(H.medianRad<D-1e-9||Math.abs(H.medianRad-D)<=1e-9&&j.cheiralityScore>N)||H.count===0&&q===0&&j.cheiralityScore>N)&&(G=j,q=H.count,D=H.medianRad,N=j.cheiralityScore)}G&&(m.pass1Ok&&m.svRatio>=.85&&v.count>0&&(q===0||v.medianRad<D)||(b=G))}}b&&r.push({idxA:S.idxA,idxB:S.idxB,R_ab:b.R,t_ab:b.t,inliers:O,weight:S.inlierCount*b.cheiralityScore,cheiralityScore:b.cheiralityScore})}const f=Ei(o,r,10*Math.PI/180),d=Array.from({length:o},()=>[]);for(let w=0;w<f.length;w++){const m=f[w];d[m.idxA].push(m.idxB),d[m.idxB].push(m.idxA)}const p=new Uint8Array(o);let g=[];for(let w=0;w<o;w++){if(p[w]||d[w].length===0)continue;const m=[w];p[w]=1;const S=[];for(;m.length>0;){const P=m.pop();S.push(P);for(const T of d[P])p[T]||(p[T]=1,m.push(T))}S.length>g.length&&(g=S)}const y=new Uint8Array(o);for(const w of g)y[w]=1;const B=f.filter(w=>y[w.idxA]&&y[w.idxB]);return g.sort((w,m)=>w-m),{edges:B,componentImages:g}}function Ei(n,e,t){if(e.length<3)return e;const o=Ia(e),r=30*Math.PI/180,u=[],s=[],l=new Map,i=new Int32Array(n);for(let f=0;f<n;f++)i[f]=f;const a=f=>{let d=f;for(;i[d]!==d;)d=i[d];let p=f;for(;i[p]!==d;){const g=i[p];i[p]=d,p=g}return d},c=(f,d)=>{const p=a(f),g=a(d);return p===g?!1:(i[g]=p,!0)};for(const f of e){const d=ao(o,f.idxA,f.idxB,f.R_ab);l.set(f,d),d.count===0||d.medianRad<=t?(u.push(f),c(f.idxA,f.idxB)):s.push(f)}if(s.length>0){const f=d=>{const p=l.get(d),g=p.count===0||p.medianRad<=r?0:1,y=p.count>0?p.medianRad*180/Math.PI:12;return{tier:g,bucket:Math.floor(y/3)}};s.sort((d,p)=>{const g=f(d),y=f(p);return g.tier!==y.tier?g.tier-y.tier:g.bucket!==y.bucket?g.bucket-y.bucket:p.weight-d.weight});for(const d of s)c(d.idxA,d.idxB)&&u.push(d)}return u.length>=Math.min(e.length,Math.max(1,n-1))?u:e}function _i(n,e){const t=new Float64Array(n*9),o=new Float64Array(n*3),r=new Uint8Array(n);for(let x=0;x<n;x++)t[x*9]=1,t[x*9+4]=1,t[x*9+8]=1;if(e.length===0||n===0)return{rotations:t,centers:o,registered:r,componentImages:[],anchorIdx:0};const u=Array.from({length:n},()=>[]),s=new Float64Array(n);for(const x of e)u[x.idxA].push({to:x.idxB,edge:x,forward:!0}),u[x.idxB].push({to:x.idxA,edge:x,forward:!1}),s[x.idxA]+=x.weight,s[x.idxB]+=x.weight;let l=0,i=-1;for(let x=0;x<n;x++)s[x]>i&&(i=s[x],l=x);const a=[l];r[l]=1;const c=new Float64Array(n).fill(-1),f=new Array(n).fill(null),d=new Int32Array(n).fill(-1),p=x=>{for(const M of u[x])r[M.to]||M.edge.weight>c[M.to]&&(c[M.to]=M.edge.weight,f[M.to]=M,d[M.to]=x)};p(l);const g=new Float64Array(9),y=new Float64Array(9);for(;;){let x=-1,M=-1;for(let U=0;U<n;U++)!r[U]&&c[U]>M&&(M=c[U],x=U);if(x<0)break;const O=d[x],v=f[x],b=v.edge,h=t.subarray(O*9,O*9+9),A=o[O*3],C=o[O*3+1],E=o[O*3+2];if(v.forward){gr(b.R_ab,h,g),t.set(g,x*9);const U=b.t_ab;o[x*3]=A-(g[0]*U[0]+g[3]*U[1]+g[6]*U[2]),o[x*3+1]=C-(g[1]*U[0]+g[4]*U[1]+g[7]*U[2]),o[x*3+2]=E-(g[2]*U[0]+g[5]*U[1]+g[8]*U[2])}else{const U=b.R_ab;y[0]=U[0],y[1]=U[3],y[2]=U[6],y[3]=U[1],y[4]=U[4],y[5]=U[7],y[6]=U[2],y[7]=U[5],y[8]=U[8],gr(y,h,g),t.set(g,x*9);const _=b.t_ab;o[x*3]=A+(h[0]*_[0]+h[3]*_[1]+h[6]*_[2]),o[x*3+1]=C+(h[1]*_[0]+h[4]*_[1]+h[7]*_[2]),o[x*3+2]=E+(h[2]*_[0]+h[5]*_[1]+h[8]*_[2])}r[x]=1,a.push(x),p(x)}let B=0,w=0,m=0;for(const x of a)B+=o[x*3],w+=o[x*3+1],m+=o[x*3+2];const S=a.length;B/=S,w/=S,m/=S;let P=0;for(const x of a){const M=o[x*3]-B,O=o[x*3+1]-w,v=o[x*3+2]-m;o[x*3]=M,o[x*3+1]=O,o[x*3+2]=v,P+=M*M+O*O+v*v}const T=Math.sqrt(P/Math.max(1,S));if(T>1e-12){const x=1/T;for(const M of a)o[M*3]*=x,o[M*3+1]*=x,o[M*3+2]*=x}return{rotations:t,centers:o,registered:r,componentImages:a,anchorIdx:l}}const Oi=8e4;function Ma(n,e,t,o,r=Oi,u){const s=n.length,l=new Uint32Array(s+1);for(let b=0;b<s;b++)l[b+1]=l[b]+(n[b].xy.length>>>1);const i=l[s];if(i===0||e.length===0)return Zr();const a=new Int32Array(i).fill(-1),c=new Uint8Array(i),f=[],d=b=>{a[b]===-1&&(a[b]=b,f.push(b))},p=b=>{let h=b;for(;a[h]!==h;)h=a[h];let A=b;for(;a[A]!==h;){const C=a[A];a[A]=h,A=C}return h},g=(b,h)=>{const A=p(b),C=p(h);A!==C&&(c[A]<c[C]?a[A]=C:c[A]>c[C]?a[C]=A:(a[C]=A,c[A]+=1))},y=new Uint32Array(i);for(let b=0;b<s;b++)y.fill(b,l[b],l[b+1]);for(let b=0;b<e.length;b++){const h=e[b];if(!o[h.idxA]||!o[h.idxB])continue;const A=l[h.idxA],C=l[h.idxB],E=n[h.idxA].xy.length>>>1,U=n[h.idxB].xy.length>>>1,_=h.inliers;for(let k=0;k<_.length;k+=2){const I=_[k],R=_[k+1];if(I>=E||R>=U)continue;const G=A+I,q=C+R;d(G),d(q),g(G,q)}}if(f.length===0)return Zr();const B=new Map;for(let b=0;b<f.length;b++){const h=f[b],A=p(h);let C=B.get(A);C?C.push(h):(C=[h],B.set(A,C))}const w=[];for(const b of B.values()){if(b.length<2)continue;if(b.length===2){y[b[0]]!==y[b[1]]&&w.push(b);continue}const h=new Map;let A=!1;for(let E=0;E<b.length;E++){const U=y[b[E]],_=(h.get(U)??0)+1;h.set(U,_),_>1&&(A=!0)}if(!A){w.push(b);continue}const C=[];for(let E=0;E<b.length;E++)h.get(y[b[E]])===1&&C.push(b[E]);C.length>=2&&w.push(C)}if(w.length===0)return Zr();w.length>r&&(w.sort((b,h)=>{if(h.length!==b.length)return h.length-b.length;const A=y[b[b.length-1]]-y[b[0]];return y[h[h.length-1]]-y[h[0]]-A}),w.length=r);let m=0;for(let b=0;b<w.length;b++)m+=w[b].length;const S=w.length,P=new Uint32Array(S+1),T=new Uint32Array(m),x=new Float32Array(m*2),M=new Float32Array(m*2),O=new Uint32Array(m);let v=0;for(let b=0;b<S;b++){P[b]=v;const h=w[b];for(let A=0;A<h.length;A++){const C=h[A],E=y[C],U=C-l[E],_=n[E].xy,k=_[U*2],I=_[U*2+1],R=1/t[E];if(T[v]=E,O[v]=U,M[v*2]=k,M[v*2+1]=I,u){const[G,q]=u(E,k,I);x[v*2]=G,x[v*2+1]=q}else x[v*2]=(k-n[E].cx)*R,x[v*2+1]=(I-n[E].cy)*R;v+=1}}return P[S]=v,{numTracks:S,numObs:m,trackPtr:P,obsImg:T,obsNormXY:x,obsPxXY:M,obsKp:O}}function Zr(){return{numTracks:0,numObs:0,trackPtr:new Uint32Array(1),obsImg:new Uint32Array(0),obsNormXY:new Float32Array(0),obsPxXY:new Float32Array(0),obsKp:new Uint32Array(0)}}const xr={rotAvgIters:250,epipolarIters:300,minTriangAngleDeg:1.5,maxReprojPx:4,focalSearch:!0};function Ti(n){if(!n.allFinite)return{accepted:!1,reason:"Non-finite camera pose or 3D point"};if(n.totalImages!==void 0&&n.totalImages>=6){const o=Math.floor(.7*n.totalImages);if(n.registered<o)return{accepted:!1,reason:`Registered ${n.registered}/${n.totalImages} below 70% total-image gate (${o})`}}const e=Math.max(3,Math.floor(.85*n.largestComponent));if(n.registered<e)return{accepted:!1,reason:`Registered ${n.registered}/${n.largestComponent} below 85% gate (${e})`};const t=Math.max(50,n.registered*25);return n.points3D<t?{accepted:!1,reason:`3D points ${n.points3D} below minimum gate (${t})`}:!(n.medianReprojPx<=2)||!(n.meanReprojPx<=3.5)?{accepted:!1,reason:`Reprojection error too high (median=${n.medianReprojPx.toFixed(2)}px, mean=${n.meanReprojPx.toFixed(2)}px)`}:{accepted:!0}}function Ui(n){switch(n){case"pinhole":return Nn.SIMPLE_PINHOLE;case"radial2":return Nn.RADIAL;case"opencv":case"full_opencv":return Nn.OPENCV;default:return Nn.SIMPLE_RADIAL}}function Ri(n,e){const t=e??"auto",o=new Map,r=new Int32Array(n.length),u=[];for(let l=0;l<n.length;l++){const i=n[l],a=t==="per-image"?`img:${i.uuid}`:t==="shared"?`dim:${i.width}x${i.height}`:i.cameraGroupKey??(i.sensorId!==null&&i.sensorId!==void 0?`sensor:${String(i.sensorId)}`:`dim:${i.width}x${i.height}`);let c=o.get(a);if(c===void 0)c=u.length,o.set(a,c),u.push({sensorId:t==="per-image"?null:i.sensorId??null,width:i.width,height:i.height,cxSum:i.cx,cySum:i.cy,fSum:i.focalPriorPx,imageIndices:[l]});else{const f=u[c];f.sensorId!==(i.sensorId??null)&&(f.sensorId=null),f.cxSum+=i.cx,f.cySum+=i.cy,f.fSum+=i.focalPriorPx,f.imageIndices.push(l)}r[l]=c}const s=u.map(l=>{const i=l.imageIndices.length;return{sensorId:l.sensorId,width:l.width,height:l.height,cx:l.cxSum/i,cy:l.cySum/i,focalPriorPx:l.fSum/i,imageIndices:l.imageIndices}});return{numCameras:s.length,imageCamera:r,camMeta:s}}function Fi(n,e){const t=[];for(let o=0;o<n.numCameras;o++){const r=n.cameraModel[o],u=o*Hn;let s=0,l=0,i=0,a=0;if(r===Nn.SIMPLE_RADIAL)s=n.cameraParams[u+3];else if(r===Nn.RADIAL)s=n.cameraParams[u+3],l=n.cameraParams[u+4];else if(r===Nn.OPENCV)s=n.cameraParams[u+4],l=n.cameraParams[u+5],i=n.cameraParams[u+6],a=n.cameraParams[u+7];else continue;if(Math.abs(s)===0&&Math.abs(l)===0&&Math.abs(i)===0&&Math.abs(a)===0)continue;const c=e[o],f={...Number.isFinite(s)&&s!==0?{k1:s}:{},...Number.isFinite(l)&&l!==0?{k2:l}:{},...Number.isFinite(i)&&i!==0?{p1:i}:{},...Number.isFinite(a)&&a!==0?{p2:a}:{}};if(Object.keys(f).length!==0){if(c&&c.sensorId!==null&&c.sensorId!==void 0)t.push({sensorId:c.sensorId,full:!0,...f});else if(c)for(const d of c.imageIndices)n.registered[d]&&t.push({sensorId:null,imageUuid:n.imageUuids[d],full:!0,...f})}}return t}function Ea(n){return{status:"rejected",reason:n,cameras:[],points:{pos:new Float64Array(0),col:null,colorMask:null,viewUuids:[],vcount:new Uint32Array(0),vcam:new Uint32Array(0),vkp:new Uint32Array(0),vx:null,vy:null},summary:{solver:"fastmap-gpu",rejected:!0,reason:n},secondaryModels:[]}}function Ht(n,e){return{accepted:!1,rejectReason:n,result:Ea(n),stats:{registered:e.registered??0,largestComponent:e.largestComponent??0,points3D:e.points3D??0,medianReprojPx:e.medianReprojPx??1/0,meanReprojPx:e.meanReprojPx??1/0,focalScale:e.focalScale,stageMs:e.stageMs}}}function Gi(n,e,t,o,r,u){const s=e*Hn;n.fill(0,s,s+Hn),t===Nn.OPENCV?(n[s]=o,n[s+1]=o,n[s+2]=r,n[s+3]=u):(n[s]=o,n[s+1]=r,n[s+2]=u)}function Di(n,e,t,o,r,u,s,l,i,a,c){const f=n.length,{numCameras:d,imageCamera:p,camMeta:g}=Ri(n,c),y=new Int32Array(d),B=new Uint8Array(d),w=new Int32Array(d),m=new Int32Array(d),S=new Int32Array(d),P=new Float64Array(d*Hn),T=qs(a);for(let j=0;j<d;j++){const H=g[j];let F=0;for(const Y of H.imageIndices)F+=e[Y];const z=F/H.imageIndices.length;y[j]=j+1,B[j]=a,w[j]=T,m[j]=H.width,S[j]=H.height,Gi(P,j,a,z,H.cx,H.cy)}const x=new Int32Array(f),M=new Array(f),O=new Array(f),v=new Int32Array(f),b=new Float64Array(f*3),h=new Int32Array(f+1);for(let j=0;j<f;j++){const H=n[j];x[j]=j+1,M[j]=H.uuid,O[j]=H.uuid,v[j]=r[j]?0:-1;const F=j*9,z=j*3,Y=o[z],W=o[z+1],K=o[z+2];b[z]=-(t[F]*Y+t[F+1]*W+t[F+2]*K),b[z+1]=-(t[F+3]*Y+t[F+4]*W+t[F+5]*K),b[z+2]=-(t[F+6]*Y+t[F+7]*W+t[F+8]*K),h[j+1]=h[j]+(H.xy.length>>>1)}const A=h[f],C=new Float64Array(A*2),E=new Int32Array(A);for(let j=0;j<f;j++){const H=n[j].xy,F=h[j],z=H.length>>>1;for(let Y=0;Y<z;Y++)C[(F+Y)*2]=H[Y*2],C[(F+Y)*2+1]=H[Y*2+1],E[F+Y]=j}const U=new Int32Array(A).fill(-1),_=new Int32Array(u.numTracks).fill(-1),k=[],I=[],R=[],G=new Float64Array(2),q=l*2;for(let j=0;j<u.numTracks;j++){if(!(s[j*4+3]>=0))continue;const H=s[j*4],F=s[j*4+1],z=s[j*4+2];if(!Number.isFinite(H)||!Number.isFinite(F)||!Number.isFinite(z))continue;const Y=u.trackPtr[j],W=u.trackPtr[j+1],K=[];let X=0,un=0,bn=0,nn=0;for(let Mn=Y;Mn<W;Mn++){const Pn=u.obsImg[Mn],te=u.obsKp[Mn],dn=h[Pn]+te,$=Pn*9,rn=Pn*3,wn=t[$]*H+t[$+1]*F+t[$+2]*z+b[rn],cn=t[$+3]*H+t[$+4]*F+t[$+5]*z+b[rn+1],Tn=t[$+6]*H+t[$+7]*F+t[$+8]*z+b[rn+2],In=p[Pn];if(!qt(P,In,B[In],wn,cn,Tn,G,0))continue;const pn=Math.hypot(G[0]-C[dn*2],G[1]-C[dn*2+1]);if(!Number.isFinite(pn)||pn>q)continue;K.push(Mn);const Z=n[Pn].rgb;Z&&te*3+2<Z.length&&(X+=Z[te*3],un+=Z[te*3+1],bn+=Z[te*3+2],nn+=1)}if(K.length<2)continue;const Bn=k.length/3;_[j]=Bn,k.push(H,F,z);for(let Mn=0;Mn<K.length;Mn++){const Pn=K[Mn];U[h[u.obsImg[Pn]]+u.obsKp[Pn]]=Bn}nn>0?(I.push(Math.round(X/nn),Math.round(un/nn),Math.round(bn/nn)),R.push(1)):(I.push(180,180,180),R.push(0))}const D=k.length/3,N=new Uint8Array(D).fill(1);return{state:{numCameras:d,cameraIds:y,cameraModel:B,cameraColmapModelId:w,cameraWidth:m,cameraHeight:S,cameraParams:P,initialParams:new Float64Array(P),numImages:f,imageIds:x,imageNames:M,imageUuids:O,imageCamera:p,registered:new Uint8Array(r),rotation:new Float64Array(t),translation:b,component:v,imageOffset:h,numKeypoints:A,xy:C,imageOf:E,pointOf:U,rays:new Float64Array(A*3),raysDirty:!0,corrPtr:new Int32Array(A+1),corrTarget:new Int32Array(0),pairImages:new Int32Array(0),matchPtr:new Int32Array(1),matchKpA:new Int32Array(0),matchKpB:new Int32Array(0),pointCount:D,xyz:Float64Array.from(k),rgb:Uint8Array.from(I),hasColor:Uint8Array.from(R),alive:N,pixelCenterOffset:0,maxAngleErrorRad:2*Math.PI/180,minTriangulationAngleRad:i*Math.PI/180,maxReprojectionErrorPx:l},imgOffset:h,trackToPt:_,camMeta:g}}function Zo(n,e){const t=new Uint8Array(n.numImages);t[e]=1;const o=e*9,r=e*3,u=-(n.rotation[o]*n.translation[r]+n.rotation[o+3]*n.translation[r+1]+n.rotation[o+6]*n.translation[r+2]),s=-(n.rotation[o+1]*n.translation[r]+n.rotation[o+4]*n.translation[r+1]+n.rotation[o+7]*n.translation[r+2]),l=-(n.rotation[o+2]*n.translation[r]+n.rotation[o+5]*n.translation[r+1]+n.rotation[o+8]*n.translation[r+2]);let i=-1,a=-1,c=0;for(let f=0;f<n.numImages;f++){if(f===e||!n.registered[f])continue;const d=f*9,p=f*3,g=-(n.rotation[d]*n.translation[p]+n.rotation[d+3]*n.translation[p+1]+n.rotation[d+6]*n.translation[p+2]),y=-(n.rotation[d+1]*n.translation[p]+n.rotation[d+4]*n.translation[p+1]+n.rotation[d+7]*n.translation[p+2]),B=-(n.rotation[d+2]*n.translation[p]+n.rotation[d+5]*n.translation[p+1]+n.rotation[d+8]*n.translation[p+2]),w=g-u,m=y-s,S=B-l,P=w*w+m*m+S*S;if(P>a){a=P,i=f;const T=Math.abs(n.translation[p]),x=Math.abs(n.translation[p+1]),M=Math.abs(n.translation[p+2]);c=T>=x&&T>=M?0:x>=M?1:2}}return{constantPose:t,fixedTranslation:i>=0?[{image:i,axis:c}]:[]}}function $r(n,e,t){const o=[];let r=!0;const u=new Float64Array(2);for(let c=0;c<n.numImages;c++){if(!n.registered[c])continue;for(let B=0;B<9;B++)Number.isFinite(n.rotation[c*9+B])||(r=!1);for(let B=0;B<3;B++)Number.isFinite(n.translation[c*3+B])||(r=!1);const f=n.imageCamera[c],[d,p,g,y]=kr(n.cameraParams,f,n.cameraModel[f]);(!Number.isFinite(d)||!(d>1)||!Number.isFinite(p)||!(p>1)||!Number.isFinite(g)||!Number.isFinite(y))&&(r=!1)}const s=new Uint32Array(n.pointCount),l=new Uint8Array(n.pointCount);for(let c=0;c<n.numKeypoints;c++){const f=n.pointOf[c];if(f<0||!n.alive[f])continue;const d=n.imageOf[c];if(!n.registered[d])continue;const p=n.xyz[f*3],g=n.xyz[f*3+1],y=n.xyz[f*3+2];if(!Number.isFinite(p)||!Number.isFinite(g)||!Number.isFinite(y)){r=!1,l[f]=1,n.pointOf[c]=-1;continue}const B=d*9,w=d*3,m=n.rotation[B]*p+n.rotation[B+1]*g+n.rotation[B+2]*y+n.translation[w],S=n.rotation[B+3]*p+n.rotation[B+4]*g+n.rotation[B+5]*y+n.translation[w+1],P=n.rotation[B+6]*p+n.rotation[B+7]*g+n.rotation[B+8]*y+n.translation[w+2],T=n.imageCamera[d];if(!qt(n.cameraParams,T,n.cameraModel[T],m,S,P,u,0)){n.pointOf[c]=-1;continue}const M=Math.hypot(u[0]-n.xy[c*2],u[1]-n.xy[c*2+1]);if(!Number.isFinite(M)||M>e){n.pointOf[c]=-1;continue}s[f]+=1,o.push(M)}let i=0;for(let c=0;c<n.pointCount;c++)if(n.alive[c]){if(l[c]||s[c]<2){n.alive[c]=0;continue}s[c]>=2&&(i+=1)}if(o.length===0)return{livePoints:i,medianPx:1/0,meanPx:1/0,allFinite:r};let a=0;for(let c=0;c<o.length;c++)a+=o[c];return o.sort((c,f)=>c-f),{livePoints:i,medianPx:o[o.length>>1],meanPx:a/o.length,allFinite:r}}function Ni(n,e){const t=[],o=[],r=new Int32Array(n.numImages).fill(-1);for(let m=0;m<n.numImages;m++){if(!n.registered[m])continue;const S=t.length;r[m]=S;const P=m*9,T=m*3,x=n.imageCamera[m],[M,O,v,b]=kr(n.cameraParams,x,n.cameraModel[x]),h=e[m].uuid;o.push(h),t.push({uuid:h,R:[[n.rotation[P],n.rotation[P+1],n.rotation[P+2]],[n.rotation[P+3],n.rotation[P+4],n.rotation[P+5]],[n.rotation[P+6],n.rotation[P+7],n.rotation[P+8]]],t:[n.translation[T],n.translation[T+1],n.translation[T+2]],K:{fx:M,fy:O,cx:v,cy:b}})}const u=Array.from({length:n.pointCount},()=>[]);for(let m=0;m<n.numKeypoints;m++){const S=n.pointOf[m];S<0||!n.alive[S]||r[n.imageOf[m]]<0||u[S].push(m)}let s=0,l=0;for(let m=0;m<n.pointCount;m++)n.alive[m]&&u[m].length>=2&&(s+=1,l+=u[m].length);const i=new Float64Array(s*3),a=new Uint8Array(s*3),c=new Uint8Array(s),f=new Uint32Array(s),d=new Uint32Array(l),p=new Uint32Array(l),g=new Float32Array(l),y=new Float32Array(l);let B=0,w=0;for(let m=0;m<n.pointCount;m++){if(!n.alive[m]||u[m].length<2)continue;i[B*3]=n.xyz[m*3],i[B*3+1]=n.xyz[m*3+1],i[B*3+2]=n.xyz[m*3+2],a[B*3]=n.rgb[m*3],a[B*3+1]=n.rgb[m*3+1],a[B*3+2]=n.rgb[m*3+2],c[B]=n.hasColor[m];const S=u[m];f[B]=S.length;for(let P=0;P<S.length;P++){const T=S[P],x=n.imageOf[T];d[w]=r[x],p[w]=T-n.imageOffset[x],g[w]=n.xy[T*2],y[w]=n.xy[T*2+1],w+=1}B+=1}return{cameras:t,points:{pos:i,col:a,colorMask:c,viewUuids:o,vcount:f,vcam:d,vkp:p,vx:g,vy:y},registeredCount:t.length}}function Jr(n,e,t,o=12,r=t*.75){const u=Array.from({length:n.numImages},()=>[]),s=new Float64Array(2);for(let i=0;i<n.numKeypoints;i++){const a=n.pointOf[i];if(a<0||!n.alive[a])continue;const c=n.imageOf[i];if(!n.registered[c])continue;const f=n.xyz[a*3],d=n.xyz[a*3+1],p=n.xyz[a*3+2];if(!Number.isFinite(f)||!Number.isFinite(d)||!Number.isFinite(p))continue;const g=c*9,y=c*3,B=n.rotation[g]*f+n.rotation[g+1]*d+n.rotation[g+2]*p+n.translation[y],w=n.rotation[g+3]*f+n.rotation[g+4]*d+n.rotation[g+5]*p+n.translation[y+1],m=n.rotation[g+6]*f+n.rotation[g+7]*d+n.rotation[g+8]*p+n.translation[y+2],S=n.imageCamera[c];if(!qt(n.cameraParams,S,n.cameraModel[S],B,w,m,s,0))continue;const P=Math.hypot(s[0]-n.xy[i*2],s[1]-n.xy[i*2+1]);Number.isFinite(P)&&P<=t*2&&u[c].push(P)}let l=0;for(let i=0;i<n.numImages;i++){if(!n.registered[i]||i===e)continue;const a=u[i],c=a.length;let f=1/0;if(c>0&&(a.sort((d,p)=>d-p),f=a[c>>1]),c<o||f>r){n.registered[i]=0,n.component[i]=-1;const d=n.imageOffset[i],p=n.imageOffset[i+1];for(let g=d;g<p;g++)n.pointOf[g]=-1;l+=1}}if(l>0){const i=new Uint32Array(n.pointCount);for(let a=0;a<n.numKeypoints;a++){const c=n.pointOf[a];c>=0&&n.alive[c]&&n.registered[n.imageOf[a]]&&(i[c]+=1)}for(let a=0;a<n.pointCount;a++)n.alive[a]&&i[a]<2&&(n.alive[a]=0)}return l}function $o(n,e,t,o){const r=n.imageOffset,u=Array.from({length:e.length},()=>[]);for(const l of t){const i=n.registered[l.idxA]!==0,a=n.registered[l.idxB]!==0;if(i===a)continue;const c=i?l.idxB:l.idxA,f=i?l.idxA:l.idxB,d=l.inliers,p=Math.min(l.inlierCount,d.length>>>1);for(let g=0;g<p;g++){const y=i?d[g*2]:d[g*2+1],B=i?d[g*2+1]:d[g*2],w=n.pointOf[r[f]+y];w>=0&&n.alive[w]&&u[c].push([B,w])}}let s=0;for(let l=0;l<e.length;l++){if(n.registered[l])continue;const i=u[l];if(i.length<12)continue;const a=new Map,c=[],f=[],d=[];for(const[S,P]of i)a.has(S)||(a.set(S,P),c.push(n.xyz[P*3],n.xyz[P*3+1],n.xyz[P*3+2]),f.push(n.xy[(r[l]+S)*2],n.xy[(r[l]+S)*2+1]),d.push(S));const p=d.length;if(p<12)continue;const g=Float64Array.from(c),y=Float64Array.from(f),B=n.imageCamera[l],w=ci(g,y,p,n.cameraParams,B,n.cameraModel[B],o*2.5,150,l+1);if(!w||w.inlierCount<12)continue;n.rotation.set(w.R,l*9),n.translation.set(w.t,l*3);const m=ii(n,l,g,y,p,!1,!1,40);if(m.ok&&m.meanErrPx<=o*1.5){n.registered[l]=1,n.component[l]=0,s+=1;for(let S=0;S<p;S++)if(w.inliers[S]){const P=d[S];n.pointOf[r[l]+P]=a.get(P)}}}return s}async function Jo(n,e,t,o,r,u){const s=new Int32Array(e.numImages).fill(-1),l=[];for(let _=0;_<e.numImages;_++)e.registered[_]&&(s[_]=l.length,l.push(_));const i=l.length;if(i<2)return{updated:0,added:0};const a=new Float64Array([1,0,0,0,1,0,0,0,1]),c=new Float64Array(3),f=[];for(const _ of o){if(!e.registered[_.idxA]||!e.registered[_.idxB])continue;const k=Math.min(_.inlierCount,_.inliers.length>>>1);k<2||f.push({idxA:_.idxA,idxB:_.idxB,R_ab:a,t_ab:c,inliers:_.inliers.subarray(0,k*2),weight:k,cheiralityScore:1})}if(f.length===0)return{updated:0,added:0};const d=new Float64Array(e.numImages),p=new Float64Array(e.numImages),g=new Float64Array(e.numImages),y=new Float64Array(e.numImages),B=new Float64Array(e.numImages);for(let _=0;_<e.numImages;_++){const k=e.imageCamera[_],[I,R,G,q]=kr(e.cameraParams,k,e.cameraModel[k]);d[_]=I,p[_]=I,g[_]=R,y[_]=G,B[_]=q}const w=new Float64Array(2),m=(_,k,I)=>{const R=e.imageCamera[_],G=(k-y[_])/p[_],q=(I-B[_])/g[_];return ya(e.cameraParams,R,e.cameraModel[R],G,q,w,0),[w[0],w[1]]},S=Ma(t,f,d,e.registered,8e4,m);if(S.numTracks===0)return{updated:0,added:0};const P=new Uint32Array(S.numObs);for(let _=0;_<S.numObs;_++)P[_]=s[S.obsImg[_]];const T={...S,obsImg:P},x=new Float64Array(i*9),M=new Float64Array(i*3),O=new Float32Array(i*4);for(let _=0;_<i;_++){const k=l[_],I=k*9,R=k*3;x.set(e.rotation.subarray(I,I+9),_*9),M[_*3]=-(e.rotation[I]*e.translation[R]+e.rotation[I+3]*e.translation[R+1]+e.rotation[I+6]*e.translation[R+2]),M[_*3+1]=-(e.rotation[I+1]*e.translation[R]+e.rotation[I+4]*e.translation[R+1]+e.rotation[I+7]*e.translation[R+2]),M[_*3+2]=-(e.rotation[I+2]*e.translation[R]+e.rotation[I+5]*e.translation[R+1]+e.rotation[I+8]*e.translation[R+2]),O[_*4]=p[k],O[_*4+1]=g[k],O[_*4+2]=y[k],O[_*4+3]=B[k]}const v=await Sa(n,i,x,M,O,T,r,u);if(!v)return{updated:0,added:0};const b=new Float64Array(2),h=[],A=[],C=[];let E=0,U=0;for(let _=0;_<S.numTracks;_++){if(!(v[_*4+3]>=0))continue;const k=v[_*4],I=v[_*4+1],R=v[_*4+2];if(!Number.isFinite(k)||!Number.isFinite(I)||!Number.isFinite(R))continue;const G=S.trackPtr[_],q=S.trackPtr[_+1],D=[];let N=-1,L=0,j=0,H=0,F=0;for(let z=G;z<q;z++){const Y=S.obsImg[z],W=S.obsKp[z],K=e.imageOffset[Y]+W,X=Y*9,un=Y*3,bn=e.rotation[X]*k+e.rotation[X+1]*I+e.rotation[X+2]*R+e.translation[un],nn=e.rotation[X+3]*k+e.rotation[X+4]*I+e.rotation[X+5]*R+e.translation[un+1],Bn=e.rotation[X+6]*k+e.rotation[X+7]*I+e.rotation[X+8]*R+e.translation[un+2],Mn=e.imageCamera[Y];if(!qt(e.cameraParams,Mn,e.cameraModel[Mn],bn,nn,Bn,b,0))continue;const Pn=Math.hypot(b[0]-e.xy[K*2],b[1]-e.xy[K*2+1]);if(!Number.isFinite(Pn)||Pn>r)continue;D.push(z);const te=e.pointOf[K];N<0&&te>=0&&e.alive[te]&&(N=te);const dn=t[Y].rgb;dn&&W*3+2<dn.length&&(L+=dn[W*3],j+=dn[W*3+1],H+=dn[W*3+2],F+=1)}if(!(D.length<2))if(N>=0){e.xyz[N*3]=k,e.xyz[N*3+1]=I,e.xyz[N*3+2]=R;for(let z=0;z<D.length;z++){const Y=D[z],W=e.imageOffset[S.obsImg[Y]]+S.obsKp[Y];e.pointOf[W]<0&&(e.pointOf[W]=N)}E+=1}else{const z=e.pointCount+U;h.push(k,I,R),F>0?(A.push(Math.round(L/F),Math.round(j/F),Math.round(H/F)),C.push(1)):(A.push(180,180,180),C.push(0));for(let Y=0;Y<D.length;Y++){const W=D[Y],K=e.imageOffset[S.obsImg[W]]+S.obsKp[W];e.pointOf[K]<0&&(e.pointOf[K]=z)}U+=1}}if(U>0){const _=e.pointCount,k=_+U,I=new Float64Array(k*3);I.set(e.xyz,0),I.set(h,_*3);const R=new Uint8Array(k*3);R.set(e.rgb,0),R.set(A,_*3);const G=new Uint8Array(k);G.set(e.hasColor,0),G.set(C,_);const q=new Uint8Array(k);q.set(e.alive,0),q.fill(1,_),e.xyz=I,e.rgb=R,e.hasColor=G,e.alive=q,e.pointCount=k}return{updated:E,added:U}}const Li=145;async function Qr(n,e,t,o){let r=0;for(let s=0;s<e.numImages;s++)e.registered[s]&&(r+=1);return r<=Li?Lo(e,t,o):await si(n,e,t,o)??Lo(e,t,o)}async function zi(n,e,t,o){const r={},u={rotAvgIters:o?.rotAvgIters??xr.rotAvgIters,epipolarIters:o?.epipolarIters??xr.epipolarIters,minTriangAngleDeg:o?.minTriangAngleDeg??xr.minTriangAngleDeg,maxReprojPx:o?.maxReprojPx??xr.maxReprojPx,focalSearch:o?.focalSearch??xr.focalSearch,lensModel:o?.lensModel??"radial",cameraGrouping:o?.cameraGrouping??"auto"},s=Ui(u.lensModel),l=o?.onLog??(()=>{}),i=o?.onProgress??(()=>{});if(!n)return Ht("WebGPU device unavailable",{stageMs:r});if(e.length<3||t.length<2)return Ht("Too few images or verified pairs for Global SfM",{stageMs:r});const a=()=>typeof performance<"u"?performance.now():Date.now();i(0,6,"FastMap G0: Relative pose graph & MST init");const c=a(),f=u.focalSearch?Ci(e,t):1,d=new Float64Array(e.length);for(let Z=0;Z<e.length;Z++)d[Z]=oo(e[Z].focalPriorPx*f,e[Z].width,e[Z].height);const{edges:p,componentImages:g}=Mi(e,t,d),y=g.length;if(y<3||p.length<2)return r.g0=a()-c,Ht(`Insufficient connected component (${y} images)`,{largestComponent:y,focalScale:f,stageMs:r});const B=_i(e.length,p);r.g0=a()-c,l(`[FastMap] G0 done in ${r.g0.toFixed(1)} ms — focalScale=${f.toFixed(3)}, comp=${y}/${e.length}, edges=${p.length}`);const w=B.componentImages.length,m=new Int32Array(e.length).fill(-1),S=new Int32Array(w);let P=1;m[B.anchorIdx]=0,S[0]=B.anchorIdx;for(const Z of B.componentImages)Z!==B.anchorIdx&&(m[Z]=P,S[P]=Z,P+=1);const T=new Float64Array(w*9),x=new Float64Array(w*3),M=new Float32Array(w*4);for(let Z=0;Z<w;Z++){const kn=S[Z];T.set(B.rotations.subarray(kn*9,kn*9+9),Z*9),x.set(B.centers.subarray(kn*3,kn*3+3),Z*3),M[Z*4]=d[kn],M[Z*4+1]=d[kn],M[Z*4+2]=e[kn].cx,M[Z*4+3]=e[kn].cy}const O=[];for(const Z of p){const kn=m[Z.idxA],oe=m[Z.idxB];kn<0||oe<0||O.push({...Z,idxA:kn,idxB:oe})}i(1,6,"FastMap G1: GPU global rotation averaging");const v=a(),b=await pi(n,w,T,O,0,u.rotAvgIters);if(r.g1=a()-v,!b)return Ht("GPU rotation averaging failed",{largestComponent:y,focalScale:f,stageMs:r});i(2,6,"FastMap G2: GPU epipolar alignment");const h=a(),A=96;let C=0,E=0;for(const Z of O)C+=Math.min(A,Z.inliers.length>>>1),E+=Z.weight;E=O.length>0?E/O.length:1;const U=E>1e-12?1/E:1,_=new Uint32Array(Math.max(4,C*4)),k=new Float32Array(Math.max(4,C*4)),I=new Float32Array(_.buffer);let R=0;for(const Z of O){const kn=Z.inliers.length>>>1,oe=Math.min(A,kn);if(oe===0)continue;const Kn=Z.weight*U/oe,qe=S[Z.idxA],Ve=S[Z.idxB],Ee=e[qe],_e=e[Ve],An=1/d[qe],vn=1/d[Ve];for(let ce=0;ce<oe;ce++){const Xn=Math.floor(ce*kn/oe),Zn=Z.inliers[Xn*2],qn=Z.inliers[Xn*2+1];_[R*4]=Z.idxA,_[R*4+1]=Z.idxB,I[R*4+2]=Kn,_[R*4+3]=0,k[R*4]=(Ee.xy[Zn*2]-Ee.cx)*An,k[R*4+1]=(Ee.xy[Zn*2+1]-Ee.cy)*An,k[R*4+2]=(_e.xy[qn*2]-_e.cx)*vn,k[R*4+3]=(_e.xy[qn*2+1]-_e.cy)*vn,R+=1}}const G=await gi(n,w,b.rotations,x,O,_,k,0,u.epipolarIters);if(r.g2=a()-h,!G)return Ht("GPU epipolar alignment failed",{largestComponent:y,focalScale:f,stageMs:r});i(3,6,"FastMap G3: GPU multi-view triangulation");const q=a(),D=Ma(e,p,d,B.registered);if(D.numTracks===0)return r.g3=a()-q,Ht("No valid feature tracks formed",{largestComponent:y,focalScale:f,stageMs:r});const N=new Uint32Array(D.numObs);for(let Z=0;Z<D.numObs;Z++)N[Z]=m[D.obsImg[Z]];const L={...D,obsImg:N},j=await Sa(n,w,G.rotations,G.centers,M,L,u.maxReprojPx*2,u.minTriangAngleDeg);if(r.g3=a()-q,!j)return Ht("GPU triangulation failed",{largestComponent:y,focalScale:f,stageMs:r});const H=new Float64Array(B.rotations),F=new Float64Array(B.centers);for(let Z=0;Z<w;Z++){const kn=S[Z];H.set(G.rotations.subarray(Z*9,Z*9+9),kn*9),F.set(G.centers.subarray(Z*3,Z*3+3),kn*3)}const{state:z,camMeta:Y}=Di(e,d,H,F,B.registered,D,j,u.maxReprojPx,u.minTriangAngleDeg,s,u.cameraGrouping),W=Jr(z,B.anchorIdx,u.maxReprojPx,12,u.maxReprojPx*1.5);W>0&&l(`[FastMap] Demoted ${W} weak initial cameras for PnP re-localization`);const K=a();let X=0;(w<e.length||W>0)&&(X+=$o(z,e,t,u.maxReprojPx)),r.rescue=a()-K,X>0&&l(`[FastMap] PnP rescued ${X} additional images`),i(4,6,"FastMap G4: Bundle Adjustment polish");const un=a(),bn=Zo(z,B.anchorIdx);if(!await Qr(n,z,bn,{refineFocalLength:!0,refinePrincipalPoint:!1,refineExtraParams:!1,maxIterations:25,functionTolerance:1e-5,gradientTolerance:1e-4}))return r.g4=a()-un,Ht("Bundle Adjustment polish failed",{largestComponent:y,focalScale:f,stageMs:r});$r(z,u.maxReprojPx);const Bn=Jr(z,B.anchorIdx,u.maxReprojPx,12,u.maxReprojPx*.75);Bn>0&&l(`[FastMap] Demoted ${Bn} post-BA1 outlier cameras for PnP re-localization`);let Mn=0,Pn=0;for(let Z=0;Z<3;Z++){const kn=await Jo(n,z,e,t,u.maxReprojPx,u.minTriangAngleDeg);Mn+=kn.added;const oe=$o(z,e,t,u.maxReprojPx);if(oe>0)X+=oe,Pn+=oe,l(`[FastMap] Post-BA pass ${Z+1} PnP rescued ${oe} images`);else{Pn=0;break}}if(Pn>0){const Z=await Jo(n,z,e,t,u.maxReprojPx,u.minTriangAngleDeg);Mn+=Z.added}const te=s!==Nn.SIMPLE_PINHOLE,dn=Zo(z,B.anchorIdx);!await Qr(n,z,dn,{refineFocalLength:!0,refinePrincipalPoint:!1,refineExtraParams:te,maxIterations:30,functionTolerance:1e-6,gradientTolerance:1e-5})&&te&&await Qr(n,z,dn,{refineFocalLength:!0,refinePrincipalPoint:!1,refineExtraParams:!1,maxIterations:15,functionTolerance:1e-5,gradientTolerance:1e-4});let rn=$r(z,u.maxReprojPx);const wn=Jr(z,B.anchorIdx,u.maxReprojPx,8,u.maxReprojPx);wn>0&&(l(`[FastMap] Dropped ${wn} under-constrained/outlier cameras after final BA`),rn=$r(z,u.maxReprojPx)),r.g4=a()-un,i(5,6,"FastMap: Quality gate & packing");const cn=Ni(z,e),Tn=Fi(z,Y),In={registered:cn.registeredCount,largestComponent:y,points3D:cn.points.vcount.length,medianReprojPx:rn.medianPx,meanReprojPx:rn.meanPx,focalScale:f,stageMs:r},pn=Ti({registered:In.registered,largestComponent:In.largestComponent,totalImages:e.length,points3D:In.points3D,medianReprojPx:In.medianReprojPx,meanReprojPx:In.meanReprojPx,allFinite:rn.allFinite});return pn.accepted?(l(`[FastMap] Accepted: ${In.registered}/${e.length} cams (${z.numCameras} shared), ${In.points3D} pts (+${Mn} retri), median=${In.medianReprojPx.toFixed(2)}px, mean=${In.meanReprojPx.toFixed(2)}px`),{accepted:!0,result:{status:"done",cameras:cn.cameras,points:cn.points,summary:{solver:"fastmap-gpu",finalReprojMean:In.meanReprojPx,finalReprojMedian:In.medianReprojPx,registered:In.registered,largestComponent:In.largestComponent,uniqueCameras:z.numCameras,points3D:In.points3D,focalScale:f,rescued:X,retriAdded:Mn,...Tn.length>0?{selfCalDistortion:Tn}:{},stageMs:r},secondaryModels:[]},stats:In}):(l(`[FastMap] Rejected: ${pn.reason}`,"warn"),{accepted:!1,rejectReason:pn.reason,result:Ea(pn.reason??"Quality gate failed"),stats:In})}var ji=`// Batched PROSAC Fundamental-Matrix RANSAC geometric verification.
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
`;function qi(n){return n instanceof Error?n.message:String(n)}function Vi(n){const e=n.length,t=new Uint32Array(e*2),o=new Float32Array(e);for(let r=0;r<e;r++){const u=n[r];t[r*2]=u.ia,t[r*2+1]=u.ib,o[r]=u.dist}return{pairs:t,distances:o,count:e}}const Yi=new Float32Array(1);new Uint32Array(Yi.buffer);function Wi(n,e,t){const r=(w,m)=>Math.abs(w)<33554432&&Math.abs(m)<33554432?w*67108864+m:`${w},${m}`,u=new Set,s=new Set;let l=1/0,i=1/0,a=-1/0,c=-1/0,f=1/0,d=1/0,p=-1/0,g=-1/0,y=0;const B=Math.min(n.length>>>1,e.length>>>1,t.length);for(let w=0;w<B;w++){if(t[w]<=.5)continue;const m=n[w*2],S=n[w*2+1],P=e[w*2],T=e[w*2+1];y+=1,u.add(r(Math.round(m),Math.round(S))),s.add(r(Math.round(P),Math.round(T))),m<l&&(l=m),S<i&&(i=S),m>a&&(a=m),S>c&&(c=S),P<f&&(f=P),T<d&&(d=T),P>p&&(p=P),T>g&&(g=T)}return{count:y,uniqueA:u.size,uniqueB:s.size,extentA:y>0?Math.hypot(a-l,c-i):0,extentB:y>0?Math.hypot(p-f,g-d):0}}const _a=256,Hi=4,Oa=1369948382,Ta=2,Ki=16,Xi=32,Zi=8,$i=16,Ji=3,fr=Ji*4,Qi=16,nc=8,Ua=1e-18,ec=1e30;function tc(n){let e=n>>>0;return()=>{e=e+1831565813>>>0;let t=Math.imul(e^e>>>15,1|e);return t=t+Math.imul(t^t>>>7,61|t)^t,((t^t>>>14)>>>0)/4294967296}}function Qo(n,e,t){if(e<8||n.length<e*2)return null;let o=0,r=0;for(let i=0;i<e;i++){const a=n[i*2],c=n[i*2+1];if(!Number.isFinite(a)||!Number.isFinite(c))return null;o+=a,r+=c}o/=e,r/=e;let u=0;for(let i=0;i<e;i++){const a=n[i*2]-o,c=n[i*2+1]-r;u+=Math.hypot(a,c)}if(u/=e,!Number.isFinite(u)||u<1e-12)return null;const s=Math.SQRT2/u,l=new Float64Array(e*2);for(let i=0;i<e;i++)l[i*2]=(n[i*2]-o)*s,l[i*2+1]=(n[i*2+1]-r)*s;return{s,tx:-s*o,ty:-s*r,coords:l}}function na(n,e,t,o){if(t<8)return null;let r=0,u=0;for(let i=0;i<t;i++){const a=e[i],c=n[a*2],f=n[a*2+1];if(!Number.isFinite(c)||!Number.isFinite(f))return null;r+=c,u+=f}r/=t,u/=t;let s=0;for(let i=0;i<t;i++){const a=e[i];s+=Math.hypot(n[a*2]-r,n[a*2+1]-u)}if(s/=t,!Number.isFinite(s)||s<1e-12)return null;const l=Math.SQRT2/s;for(let i=0;i<t;i++){const a=e[i];o[i*2]=(n[a*2]-r)*l,o[i*2+1]=(n[a*2+1]-u)*l}return{s:l,tx:-l*r,ty:-l*u,coords:o}}function Ra(n,e){for(let t=0;t<9;t++){const o=e[t];if(o===0)continue;const r=t*9,u=n[r+t];if(u===0){n[r+t]=o;for(let a=t+1;a<9;a++)n[r+a]=e[a],e[a]=0;e[t]=0;return}const s=Math.hypot(u,o),l=u/s,i=o/s;n[r+t]=s,e[t]=0;for(let a=t+1;a<9;a++){const c=n[r+a],f=e[a];n[r+a]=l*c+i*f,e[a]=-i*c+l*f}}}function Fa(n,e,t,o,r=30){e.fill(0);for(let u=0;u<o;u++)e[u*o+u]=1;for(let u=0;u<r;u++){let s=!0;for(let l=0;l<o-1;l++)for(let i=l+1;i<o;i++){let a=0,c=0,f=0;for(let w=0;w<t;w++){const m=w*o,S=n[m+l],P=n[m+i];a+=S*S,c+=P*P,f+=S*P}const d=Math.sqrt(a*c);if(d===0||Math.abs(f)<=1e-14*d)continue;s=!1;const p=(c-a)/(2*f),g=(p>=0?1:-1)/(Math.abs(p)+Math.hypot(1,p)),y=1/Math.hypot(1,g),B=y*g;for(let w=0;w<t;w++){const m=w*o,S=n[m+l],P=n[m+i];n[m+l]=y*S-B*P,n[m+i]=B*S+y*P}for(let w=0;w<o;w++){const m=w*o,S=e[m+l],P=e[m+i];e[m+l]=y*S-B*P,e[m+i]=B*S+y*P}}if(s)break}}function Ga(){return{R:new Float64Array(81),V9:new Float64Array(81),row:new Float64Array(9),fNorm:new Float64Array(9),B3:new Float64Array(9),V3:new Float64Array(9)}}function Da(n,e,t,o){const{fNorm:r,B3:u,V3:s}=n;let l=0;for(let D=0;D<9;D++){const N=Math.abs(r[D]);N>l&&(l=N)}if(!Number.isFinite(l)||l<1e-18)return!1;const i=1/l;for(let D=0;D<9;D++)u[D]=r[D]*i;Fa(u,s,3,3,24);const a=u[0]*u[0]+u[3]*u[3]+u[6]*u[6],c=u[1]*u[1]+u[4]*u[4]+u[7]*u[7],f=u[2]*u[2]+u[5]*u[5]+u[8]*u[8];let d=0,p=1,g=2,y=a,B=c,w=f;if(B>y&&([d,p]=[p,d],[y,B]=[B,y]),w>B&&([p,g]=[g,p],[B,w]=[w,B]),B>y&&([d,p]=[p,d],[y,B]=[B,y]),y<1e-24||B<1e-24*y)return!1;for(let D=0;D<3;D++){const N=u[D*3+d],L=u[D*3+p];for(let j=0;j<3;j++)r[D*3+j]=N*s[j*3+d]+L*s[j*3+p]}const m=e.s,S=e.tx,P=e.ty,T=t.s,x=t.tx,M=t.ty,O=r[0]*m,v=r[1]*m,b=r[0]*S+r[1]*P+r[2],h=r[3]*m,A=r[4]*m,C=r[3]*S+r[4]*P+r[5],E=r[6]*m,U=r[7]*m,_=r[6]*S+r[7]*P+r[8];o[0]=T*O,o[1]=T*v,o[2]=T*b,o[3]=T*h,o[4]=T*A,o[5]=T*C,o[6]=x*O+M*h+E,o[7]=x*v+M*A+U,o[8]=x*b+M*C+_;let k=0,I=0,R=0;for(let D=0;D<9;D++){const N=o[D];if(!Number.isFinite(N))return!1;k+=N*N;const L=Math.abs(N);L>R&&(R=L,I=N)}const G=Math.sqrt(k);if(!Number.isFinite(G)||G<1e-18)return!1;const q=(I<0?-1:1)/G;for(let D=0;D<9;D++)o[D]*=q;return!0}function Na(n,e,t,o){const{R:r,V9:u,fNorm:s}=n;let l=0;for(let f=0;f<81;f++){const d=Math.abs(r[f]);d>l&&(l=d)}if(!Number.isFinite(l)||l<1e-18)return!1;const i=1/l;for(let f=0;f<81;f++)r[f]*=i;Fa(r,u,9,9,30);let a=0,c=1/0;for(let f=0;f<9;f++){let d=0;for(let p=0;p<9;p++){const g=r[p*9+f];d+=g*g}d<c&&(c=d,a=f)}for(let f=0;f<9;f++)s[f]=u[f*9+a];return Da(n,e,t,o)}const Mt=new Float64Array(72),sr=new Int32Array(9),Or=new Float64Array(9);function rc(n,e){for(let r=0;r<9;r++)sr[r]=r;for(let r=0;r<8;r++){let u=r,s=r,l=0;for(let c=r;c<8;c++){const f=c*9;for(let d=r;d<9;d++){const p=Math.abs(n[f+d]);p>l&&(l=p,u=c,s=d)}}if(!(l>1e-12)||!Number.isFinite(l))return!1;if(u!==r){const c=r*9,f=u*9;for(let d=r;d<9;d++){const p=n[c+d];n[c+d]=n[f+d],n[f+d]=p}}if(s!==r){for(let f=0;f<8;f++){const d=f*9,p=n[d+r];n[d+r]=n[d+s],n[d+s]=p}const c=sr[r];sr[r]=sr[s],sr[s]=c}const i=r*9,a=n[i+r];for(let c=r+1;c<8;c++){const f=c*9,d=n[f+r]/a;if(d!==0){n[f+r]=0;for(let p=r+1;p<9;p++)n[f+p]-=d*n[i+p]}}}Or[8]=1;for(let r=7;r>=0;r--){const u=r*9;let s=0;for(let i=r+1;i<9;i++)s+=n[u+i]*Or[i];const l=-s/n[u+r];if(!Number.isFinite(l))return!1;Or[r]=l}let t=0;for(let r=0;r<9;r++){const u=Or[r];e[sr[r]]=u,t+=u*u}if(!(t>0)||!Number.isFinite(t))return!1;const o=1/Math.sqrt(t);for(let r=0;r<9;r++)e[r]*=o;return!0}function oc(n,e,t,o,r){const u=n.coords,s=e.coords;for(let a=0;a<8;a++){const c=t[a]*2,f=u[c],d=u[c+1],p=s[c],g=s[c+1],y=a*9;Mt[y+0]=p*f,Mt[y+1]=p*d,Mt[y+2]=p,Mt[y+3]=g*f,Mt[y+4]=g*d,Mt[y+5]=g,Mt[y+6]=f,Mt[y+7]=d,Mt[y+8]=1}if(rc(Mt,o.fNorm))return Da(o,n,e,r);const{R:l,row:i}=o;l.fill(0);for(let a=0;a<8;a++){const c=t[a]*2,f=u[c],d=u[c+1],p=s[c],g=s[c+1];i[0]=p*f,i[1]=p*d,i[2]=p,i[3]=g*f,i[4]=g*d,i[5]=g,i[6]=f,i[7]=d,i[8]=1,Ra(l,i)}return Na(o,n,e,r)}function ac(n,e,t,o,r){const u=Math.max(0,r?.hypCount??_a);if(t<8||u===0||n.length<t*2||e.length<t*2)return{hyps:new Float32Array(0),count:0};const s=Qo(n,t),l=Qo(e,t);if(!s||!l)return{hyps:new Float32Array(0),count:0};const i=o!=null&&o.length>=t,a=tc(r?.seed??Oa),c=Ga(),f=new Int32Array(8),d=new Float64Array(9),p=new Float32Array(u*fr),g=Math.max(1,Math.floor(u*.65)),y=u*4;let B=0;for(let w=0;w<y&&B<u;w++){const m=i&&w<g&&t>8,S=m?Math.min(t,8+Math.floor((t-8)*(w/g)*(w/g))):t;let P=0;m&&S<t&&(f[0]=o[S-1],P=1);const T=m&&S<t?S-1:S;let x=0;for(;P<8&&x<64;){x++;const O=Math.floor(a()*T),v=i?o[O]:O;if(v>=t)continue;let b=!1;const h=n[v*2],A=n[v*2+1],C=e[v*2],E=e[v*2+1];for(let U=0;U<P;U++){const _=f[U];if(_===v){b=!0;break}const k=Math.abs(n[_*2]-h)+Math.abs(n[_*2+1]-A),I=Math.abs(e[_*2]-C)+Math.abs(e[_*2+1]-E);if(k<1e-6||I<1e-6){b=!0;break}}b||(f[P++]=v)}if(P<8||!oc(s,l,f,c,d))continue;const M=B*fr;p[M+0]=d[0],p[M+1]=d[1],p[M+2]=d[2],p[M+3]=0,p[M+4]=d[3],p[M+5]=d[4],p[M+6]=d[5],p[M+7]=0,p[M+8]=d[6],p[M+9]=d[7],p[M+10]=d[8],p[M+11]=0,B++}return{hyps:B===u?p:p.subarray(0,B*fr),count:B}}function sc(n,e,t,o,r){const u=n[0]*e+n[1]*t+n[2],s=n[3]*e+n[4]*t+n[5],l=n[6]*e+n[7]*t+n[8],i=n[0]*o+n[3]*r+n[6],a=n[1]*o+n[4]*r+n[7],c=o*u+r*s+l,f=u*u+s*s+i*i+a*a;return f>Ua?c*c/f:ec}function ic(n,e,t,o){return n>t||n===t&&e<o}function no(n,e,t,o,r,u){let s=0,l=0;for(let i=0;i<o;i++){const a=sc(n,e[i*2],e[i*2+1],t[i*2],t[i*2+1]);a<=r?(s++,l+=a,u&&(u[i]=1)):(l+=r,u&&(u[i]=0))}return{inlierCount:s,truncCost:l}}function cc(n){return[[n[0],n[1],n[2]],[n[3],n[4],n[5]],[n[6],n[7],n[8]]]}function uc(n,e,t,o,r,u=Ta){if(t<8||n.length<t*2||e.length<t*2||o.length<9)return null;const s=new Float64Array(9);for(let w=0;w<9;w++){const m=o[w];if(!Number.isFinite(m))return null;s[w]=m}let l=no(s,n,e,t,r);if(l.inlierCount<8)return null;const i=Ga(),a=new Int32Array(t),c=new Float64Array(t),f=new Float64Array(t*2),d=new Float64Array(t*2),p=new Float64Array(9);for(let w=0;w<u;w++){let m=0;for(let O=0;O<t;O++){const v=n[O*2],b=n[O*2+1],h=e[O*2],A=e[O*2+1],C=s[0]*v+s[1]*b+s[2],E=s[3]*v+s[4]*b+s[5],U=s[6]*v+s[7]*b+s[8],_=s[0]*h+s[3]*A+s[6],k=s[1]*h+s[4]*A+s[7],I=C*C+E*E+_*_+k*k;if(!(I>Ua))continue;const R=h*C+A*E+U,G=R*R/I;if(G<=r){const q=1-G/r;if(q<=1e-4)continue;a[m]=O,c[m]=q/Math.sqrt(I),m++}}if(m<8)break;const S=na(n,a,m,f),P=na(e,a,m,d);if(!S||!P)break;const{R:T,row:x}=i;T.fill(0);for(let O=0;O<m;O++){const v=c[O],b=f[O*2],h=f[O*2+1],A=d[O*2],C=d[O*2+1];x[0]=v*A*b,x[1]=v*A*h,x[2]=v*A,x[3]=v*C*b,x[4]=v*C*h,x[5]=v*C,x[6]=v*b,x[7]=v*h,x[8]=v,Ra(T,x)}if(!Na(i,S,P,p))break;const M=no(p,n,e,t,r);if(ic(M.inlierCount,M.truncCost,l.inlierCount,l.truncCost))s.set(p),l=M;else break}const g=new Float32Array(t),y=no(s,n,e,t,r,g);if(y.inlierCount<8)return null;const B=Wi(n.subarray(0,t*2),e.subarray(0,t*2),g);return{F:cc(s),fFlat:s,inlierMask:g,inlierCount:y.inlierCount,truncCost:y.truncCost,spread:B}}function Br(n,e,t){if(n>=e)return n;let o=Math.max(n,t);for(;o<e;)o=Math.ceil(o*1.5);return o+15&-16}function lc(n){const e=n.createShaderModule({label:"PROSAC F-RANSAC verify",code:ji}),t=n.createBindGroupLayout({label:"gpuVerify.scoreBgl",entries:[{binding:0,visibility:GPUShaderStage.COMPUTE,buffer:{type:"uniform"}},{binding:1,visibility:GPUShaderStage.COMPUTE,buffer:{type:"read-only-storage"}},{binding:2,visibility:GPUShaderStage.COMPUTE,buffer:{type:"read-only-storage"}},{binding:3,visibility:GPUShaderStage.COMPUTE,buffer:{type:"read-only-storage"}},{binding:4,visibility:GPUShaderStage.COMPUTE,buffer:{type:"storage"}}]}),o=n.createBindGroupLayout({label:"gpuVerify.emptyBgl",entries:[]}),r=n.createBindGroupLayout({label:"gpuVerify.pickBgl",entries:[{binding:0,visibility:GPUShaderStage.COMPUTE,buffer:{type:"uniform"}},{binding:1,visibility:GPUShaderStage.COMPUTE,buffer:{type:"read-only-storage"}},{binding:2,visibility:GPUShaderStage.COMPUTE,buffer:{type:"read-only-storage"}},{binding:3,visibility:GPUShaderStage.COMPUTE,buffer:{type:"storage"}}]}),u=n.createComputePipeline({label:"gpuVerify.scoreFundamentalBatch",layout:n.createPipelineLayout({bindGroupLayouts:[t]}),compute:{module:e,entryPoint:"scoreFundamentalBatch"}}),s=n.createComputePipeline({label:"gpuVerify.pickBestHypothesis",layout:n.createPipelineLayout({bindGroupLayouts:[o,r]}),compute:{module:e,entryPoint:"pickBestHypothesis"}}),l=n.createBindGroup({label:"gpuVerify.emptyBg",layout:o,entries:[]}),i=n.createBuffer({label:"gpuVerify.params",size:$i,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});let a=null,c=null,f=null,d=null,p=null,g=null,y=0,B=0,w=0,m=0,S=0,P=null,T=null,x=!1,M=Promise.resolve();const O=()=>{i.destroy(),a?.destroy(),c?.destroy(),f?.destroy(),d?.destroy(),p?.destroy(),g?.destroy(),a=null,c=null,f=null,d=null,p=null,g=null,P=null,T=null},v=(h,A,C,E,U)=>{let _=!P||!T;h>y&&(a?.destroy(),y=Br(y,h,256),a=n.createBuffer({label:"gpuVerify.pairMeta",size:y,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST}),_=!0),A>B&&(c?.destroy(),B=Br(B,A,65536),c=n.createBuffer({label:"gpuVerify.ptsAB",size:B,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST}),_=!0),C>w&&(f?.destroy(),w=Br(w,C,98304),f=n.createBuffer({label:"gpuVerify.hyps",size:w,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST}),_=!0),E>m&&(d?.destroy(),m=Br(m,E,16384),d=n.createBuffer({label:"gpuVerify.scores",size:m,usage:GPUBufferUsage.STORAGE}),_=!0),U>S&&(p?.destroy(),g?.destroy(),S=Br(S,U,256),p=n.createBuffer({label:"gpuVerify.bestOut",size:S,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC}),g=n.createBuffer({label:"gpuVerify.readback",size:S,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST}),_=!0),_&&a&&c&&f&&d&&p&&(P=n.createBindGroup({label:"gpuVerify.scoreBg",layout:t,entries:[{binding:0,resource:{buffer:i}},{binding:1,resource:{buffer:a}},{binding:2,resource:{buffer:c}},{binding:3,resource:{buffer:f}},{binding:4,resource:{buffer:d}}]}),T=n.createBindGroup({label:"gpuVerify.pickBg",layout:r,entries:[{binding:0,resource:{buffer:i}},{binding:1,resource:{buffer:a}},{binding:2,resource:{buffer:d}},{binding:3,resource:{buffer:p}}]}))},b=async h=>{if(x)throw new Error("GpuVerifier has been disposed.");const A=new Array(h.length).fill(null);if(h.length===0)return A;const C=[];let E=0,U=0,_=0;for(let K=0;K<h.length;K++){const X=h[K],un=X.count??Math.min(X.ptsA.length>>>1,X.ptsB.length>>>1);if(un<Ki||X.ptsA.length<un*2||X.ptsB.length<un*2)continue;const bn=X.ransacThreshPx??Hi,nn=bn*bn,Bn=ac(X.ptsA,X.ptsB,un,X.order,{hypCount:X.hypCount??_a,seed:X.seed??Oa});Bn.count<=0||(C.push({inputIndex:K,ptsA:X.ptsA,ptsB:X.ptsB,count:un,threshSq:nn,loRansacIters:X.loRansacIters??Ta,hyps:Bn.hyps,hypCount:Bn.count,ptOffset:E,hypOffset:U}),E+=un,U+=Bn.count,Bn.count>_&&(_=Bn.count))}if(C.length===0)return A;const k=C.length,I=new Uint32Array([k,_,0,0]),R=new ArrayBuffer(k*Xi),G=new Uint32Array(R),q=new Float32Array(R),D=new Float32Array(E*4),N=new Float32Array(U*fr);for(let K=0;K<k;K++){const X=C[K],un=K*Zi;G[un+0]=X.ptOffset,G[un+1]=X.count,G[un+2]=X.hypOffset,G[un+3]=X.hypCount,q[un+4]=X.threshSq,q[un+5]=0,q[un+6]=0,q[un+7]=0;let bn=X.ptOffset*4;const{ptsA:nn,ptsB:Bn,count:Mn}=X;for(let Pn=0;Pn<Mn;Pn++)D[bn++]=nn[Pn*2],D[bn++]=nn[Pn*2+1],D[bn++]=Bn[Pn*2],D[bn++]=Bn[Pn*2+1];N.set(X.hyps,X.hypOffset*fr)}const L=k*Qi;v(R.byteLength,D.byteLength,N.byteLength,U*nc,L),n.queue.writeBuffer(i,0,I),n.queue.writeBuffer(a,0,R),n.queue.writeBuffer(c,0,D),n.queue.writeBuffer(f,0,N);const j=n.createCommandEncoder({label:"gpuVerify.batch"}),H=j.beginComputePass({label:"gpuVerify.scorePass"});H.setPipeline(u),H.setBindGroup(0,P),H.dispatchWorkgroups(_,k,1),H.end();const F=j.beginComputePass({label:"gpuVerify.pickPass"});F.setPipeline(s),F.setBindGroup(0,l),F.setBindGroup(1,T),F.dispatchWorkgroups(k,1,1),F.end(),j.copyBufferToBuffer(p,0,g,0,L),n.queue.submit([j.finish()]);const z=g;await z.mapAsync(GPUMapMode.READ,0,L);let Y;try{Y=new Uint32Array(z.getMappedRange(0,L).slice(0))}finally{z.unmap()}const W=new Float64Array(9);for(let K=0;K<k;K++){const X=C[K],un=Y[K*4];if(Y[K*4+1]<8||un>=X.hypCount)continue;const nn=un*fr;W[0]=X.hyps[nn+0],W[1]=X.hyps[nn+1],W[2]=X.hyps[nn+2],W[3]=X.hyps[nn+4],W[4]=X.hyps[nn+5],W[5]=X.hyps[nn+6],W[6]=X.hyps[nn+8],W[7]=X.hyps[nn+9],W[8]=X.hyps[nn+10];const Bn=uc(X.ptsA,X.ptsB,X.count,W,X.threshSq,X.loRansacIters);Bn&&(A[X.inputIndex]={F:Bn.F,inlierMask:Bn.inlierMask,inlierCount:Bn.inlierCount,hInlierCount:null,spread:Bn.spread,truncCost:Bn.truncCost})}return A};return{verifyBatch(h){const A=M.then(async()=>{if(x)throw new Error("GpuVerifier has been disposed.");return b(h)});return M=A.then(()=>{},()=>{}),A},dispose(){x||(x=!0,M.finally(O))}}}const{beginGpuMatchRun:fc,endGpuMatchRun:dc,matchDescriptorsGpu:pc}=da,$t=da;let Xt=null,Zt=null,_t=null;function gc(){const n=$t.getActiveMatchDevice?.()??null;if(!n)return Promise.resolve(null);if(_t&&_t.device===n)return _t.promise;_t?.runner?.dispose();const e={device:n,promise:Promise.resolve(null),runner:null};return e.promise=As(n).then(t=>_t!==e?(t?.dispose(),null):(e.runner=t,t)).catch(()=>(_t===e&&(_t=null),null)),_t=e,e.promise}function Tr(){const n=$t.getActiveMatchDevice?.()??null;if(!n)return null;if(Xt&&Xt.device===n)return Xt.runner;Xt?.runner.dispose();const e=Ns(n);return e?(Xt={device:n,runner:e},e):(Xt=null,null)}function mc(){const n=$t.getActiveMatchDevice?.()??null;if(!n)return null;if(Zt&&Zt.device===n)return Zt.verifier;Zt?.verifier.dispose();const e=lc(n);return e?(Zt={device:n,verifier:e},e):(Zt=null,null)}function yc(){Xt?.runner.dispose(),Xt=null,Zt?.verifier.dispose(),Zt=null,_t?.runner?.dispose(),_t=null}const Ce=self;Ce.onmessage=n=>{bc(n.data)};async function bc(n){if(n)try{if(n.type==="begin"){const e=await fc({runId:n.runId,cacheBudgetBytes:n.cacheBudgetBytes}),t={id:n.id,ok:!0,type:"begin",result:e};Ce.postMessage(t);return}if(n.type==="upload"){const e=$t.uploadGpuDescriptors;if(!e)throw new Error("uploadGpuDescriptors is not available in websfm-core/gpu-match.");const t=await e({runId:n.runId,id:n.key,desc:n.desc,dim:n.dim}),o={id:n.id,ok:!0,type:"upload",result:t};Ce.postMessage(o);return}if(n.type==="matchBatch"){const e=$t.matchDescriptorBatchGpu;if(!e)throw new Error("matchDescriptorBatchGpu is not available in websfm-core/gpu-match.");const t=await e({runId:n.runId,pairs:n.pairs}),o=new Set;for(const u of t.results)u&&(u.pairs.buffer instanceof ArrayBuffer&&o.add(u.pairs.buffer),u.distances.buffer instanceof ArrayBuffer&&o.add(u.distances.buffer));const r={id:n.id,ok:!0,type:"matchBatch",needs:t.needs,results:t.results};Ce.postMessage(r,o.size>0?[...o]:void 0);return}if(n.type==="match"){const e=await pc({runId:n.runId,idA:n.idA,idB:n.idB,descA:n.descA,descB:n.descB,dim:n.dim,ratioThreshold:n.ratioThreshold,crossCheck:n.crossCheck});if("needs"in e){const s={id:n.id,ok:!0,type:"match",needs:e.needs};Ce.postMessage(s);return}const{pairs:t,distances:o,count:r}=Vi(e.matches),u={id:n.id,ok:!0,type:"match",pairs:t,distances:o,count:r};Ce.postMessage(u,[t.buffer,o.buffer]);return}if(n.type==="vladEncodeBatch"){const e=Tr();if(!e){Ce.postMessage({id:n.id,ok:!0,type:"vladEncodeBatch",vectors:null});return}const t=await e.encodeBatch(n.images,n.codebook,n.dim,n.words),o=t.buffer instanceof ArrayBuffer?[t.buffer]:void 0;Ce.postMessage({id:n.id,ok:!0,type:"vladEncodeBatch",vectors:t},o);return}if(n.type==="vladEncodeResidentBatch"){const e=Tr(),t=$t.getCachedGpuDescriptorEntry;if(!e||!t){Ce.postMessage({id:n.id,ok:!0,type:"vladEncodeResidentBatch",vectors:null});return}const o=n.ids.map(s=>{const l=t({runId:n.runId,id:s});return!l||!l.isU8||l.dim!==n.dim||l.n<=0?null:{descBuf:l.descBuf,count:l.n,isU8:l.isU8}}),r=await e.encodeResidentBatch(o,n.codebook,n.dim,n.words),u=new Set;for(const s of r)s&&s.buffer instanceof ArrayBuffer&&u.add(s.buffer);Ce.postMessage({id:n.id,ok:!0,type:"vladEncodeResidentBatch",vectors:r},u.size>0?[...u]:void 0);return}if(n.type==="runGlobalSfm"){const e=$t.getActiveMatchDevice?.()??null;if(!e){Ce.postMessage({id:n.id,ok:!0,type:"runGlobalSfm",result:null});return}const t=await zi(e,n.images,n.pairs,n.options),o=new Set,r=t.result.points;for(const u of[r.pos,r.col,r.colorMask,r.vcount,r.vcam,r.vkp,r.vx,r.vy])u&&u.buffer instanceof ArrayBuffer&&o.add(u.buffer);Ce.postMessage({id:n.id,ok:!0,type:"runGlobalSfm",result:t},o.size>0?[...o]:void 0);return}if(n.type==="vladTopK"){const e=Tr();if(!e){Ce.postMessage({id:n.id,ok:!0,type:"vladTopK",result:null});return}const t=await e.topK(n.vectors,n.count,n.dim,n.k),o=new Set;t.index.buffer instanceof ArrayBuffer&&o.add(t.index.buffer),t.score.buffer instanceof ArrayBuffer&&o.add(t.score.buffer),Ce.postMessage({id:n.id,ok:!0,type:"vladTopK",result:t},o.size>0?[...o]:void 0);return}if(n.type==="vladTrainCodebook"){const e=Tr();if(!e){Ce.postMessage({id:n.id,ok:!0,type:"vladTrainCodebook",result:null});return}const t=await e.trainCodebook(n.samples,n.dim,n.words,n.iterations,n.seed),o=t?.codebook.buffer instanceof ArrayBuffer?[t.codebook.buffer]:void 0;Ce.postMessage({id:n.id,ok:!0,type:"vladTrainCodebook",result:t},o);return}if(n.type==="verifyBatch"){const e=mc();if(!e){Ce.postMessage({id:n.id,ok:!0,type:"verifyBatch",results:null});return}const t=await e.verifyBatch(n.pairs),o=new Set;for(const r of t)r?.inlierMask.buffer instanceof ArrayBuffer&&o.add(r.inlierMask.buffer);Ce.postMessage({id:n.id,ok:!0,type:"verifyBatch",results:t},o.size>0?[...o]:void 0);return}if(n.type==="detectGpu"){const e=await gc();if(!e){n.bitmap?.close(),Ce.postMessage({id:n.id,ok:!0,type:"detectGpu",result:null});return}const t=n.bitmap??await createImageBitmap(n.blob);let o=null;try{o=await e.detect(t,{maxImageSize:n.maxImageSize,contrastThreshold:n.contrastThreshold,maxKeypoints:n.maxKeypoints,maxOrientations:n.maxOrientations,faintRetry:n.faintRetry,prewarmTarget:n.prewarmTarget})}finally{t.close()}if(!o){Ce.postMessage({id:n.id,ok:!0,type:"detectGpu",result:null});return}let r=!1;const u=$t.registerGpuDescriptorsDirect;if(u&&o.count>0)try{r=!!(await u({runId:n.runId,id:n.uuid,descU32Buf:o.descU32Buf,n:o.count,dim:128})).ok,r||o.descU32Buf.destroy()}catch{o.descU32Buf.destroy()}else o.descU32Buf.destroy();const s={width:o.width,height:o.height,detectScale:o.detectScale,count:o.count,xyScaleRespAngle:o.xyScaleRespAngle,rgb:o.rgb,descriptorsU8:o.descriptorsU8,ms:o.ms,cachedOnGpu:r,...o.prewarmRgba&&o.prewarmWidth&&o.prewarmHeight?{prewarmRgba:o.prewarmRgba,prewarmWidth:o.prewarmWidth,prewarmHeight:o.prewarmHeight}:{}},l=new Set;s.xyScaleRespAngle.buffer instanceof ArrayBuffer&&l.add(s.xyScaleRespAngle.buffer),s.rgb.buffer instanceof ArrayBuffer&&l.add(s.rgb.buffer),s.descriptorsU8.buffer instanceof ArrayBuffer&&l.add(s.descriptorsU8.buffer),s.prewarmRgba?.buffer instanceof ArrayBuffer&&l.add(s.prewarmRgba.buffer),Ce.postMessage({id:n.id,ok:!0,type:"detectGpu",result:s},l.size>0?[...l]:void 0);return}if(n.type==="end"){yc(),dc({runId:n.runId});const e={id:n.id,ok:!0,type:"end"};Ce.postMessage(e)}}catch(e){const t={id:n.id,ok:!1,error:qi(e)};Ce.postMessage(t)}}
