let fn=null,rn=null,Nt=[];function dr(){return rn?`; device lost (${rn.reason||"unknown"}${rn.message?`: ${rn.message}`:""})`:""}async function je(e=250){return rn||await new Promise(n=>(Nt.push(n),setTimeout(n,e))),dr()}function pr(){return typeof navigator<"u"&&!!navigator.gpu}const gr=3e4;let _n=0;function mr({now:e=Date.now}={}){return pr()?(fn&&_n&&e()-_n>=gr&&(fn=null),fn||(_n=0,fn=yr().then(n=>(n||(_n=e()),n))),fn):Promise.resolve(null)}async function yr(){try{const e=await navigator.gpu.requestAdapter({powerPreference:"high-performance"});if(!e)return null;const n={};for(const i of["maxBufferSize","maxStorageBufferBindingSize","maxTextureDimension2D"]){const s=e.limits?.[i];typeof s=="number"&&(n[i]=s)}const t=[];e.features?.has?.("subgroups")&&t.push("subgroups"),e.features?.has?.("shader-f16")&&t.push("shader-f16");let o;try{o=await e.requestDevice(t.length?{requiredLimits:n,requiredFeatures:t}:{requiredLimits:n})}catch(i){if(!t.length)throw i;console.warn?.("WebGPU optional features rejected; retrying without optional features",i),o=await e.requestDevice({requiredLimits:n})}rn=null;const r={device:o,adapter:e,info:{},limits:o.limits,isFallback:!!e.isFallbackAdapter,lossInfo:null,hasDp4a:!!navigator.gpu?.wgslLanguageFeatures?.has?.("packed_4x8_integer_dot_product"),hasSubgroups:!!o.features?.has?.("subgroups"),hasF16:!!o.features?.has?.("shader-f16")};o.lost.then(i=>{if(r.lossInfo=i??{reason:"unknown",message:"WebGPU device lost without details"},i?.reason!=="destroyed"){rn=r.lossInfo;for(const s of Nt.splice(0))s()}i?.reason!=="destroyed"&&(fn=null)});let a={};try{a=e.info??(e.requestAdapterInfo?await e.requestAdapterInfo():{})}catch{}return r.info=a,r}catch(e){return console.warn?.("WebGPU device acquisition failed",e),null}}const Ft=4*2**20;function br(e){return e instanceof Uint8Array?e:ArrayBuffer.isView(e)?new Uint8Array(e.buffer,e.byteOffset,e.byteLength):new Uint8Array(e)}function Mn(e,n,t,o=0,r=Ft){const a=br(t);if(!a.byteLength)return 0;const i=Math.max(4,Math.floor(r/4)*4);let s=0;for(let u=0;u<a.byteLength;u+=i){const l=Math.min(i,a.byteLength-u);if(l%4===0)e.queue.writeBuffer(n,o+u,a,u,l);else{const d=new Uint8Array(Math.ceil(l/4)*4);d.set(a.subarray(u,u+l)),e.queue.writeBuffer(n,o+u,d,0,d.byteLength)}e.queue.submit([]),s++}return s}var wr=`// Brute-force descriptor nearest neighbours (WebGPU backend of crates/matching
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
`,ht=`// Exact integer DP4A (\`dot4U8Packed\`) brute-force descriptor matcher for stored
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
`,hr=`enable f16;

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
`;const Bt=34028234663852886e22,Ye=Math.fround;function Br(e,n){const t=Math.floor(e.length/n),o=new Float32Array(t);for(let r=0;r<t;r++){let a=0;const i=r*n;for(let s=0;s<n;s++)a=Ye(a+Ye(e[i+s]*e[i+s]));o[r]=a}return o}function xt(e,n,t){const o=e.best.length,r=new Uint8Array(o),a=new Float32Array(o);for(let i=0;i<o;i++){const s=Math.max(0,Ye(n[i]+e.s1[i])),u=Math.max(0,Ye(n[i]+e.s2[i]));s<Ye(t*u)&&(r[i]=1,a[i]=Ye(Math.sqrt(s)))}return{ok:r,dist:a}}function xr({rows:e,cols:n,normsA:t,normsB:o,ratioThreshold:r,crossCheck:a}){const i=Ye(Ye(r)*Ye(r)),s=xt(e,t,i);let u=null;if(a){if(!n)throw new Error("selectMatches: crossCheck needs column top-2");u=xt(n,o,i)}const l=[];for(let d=0;d<e.best.length;d++){if(!s.ok[d])continue;const w=e.best[d];u&&!(u.ok[w]&&n.best[w]===d)||l.push({ia:d,ib:w,dist:s.dist[d]})}return{matches:l,count:l.length}}const Dt=512;function kr(e){if(!(e instanceof Uint8Array))return e;const n=new Float32Array(e.length),t=1/Dt;for(let o=0;o<e.length;o++)n[o]=e[o]*t;return n}const zt=Object.freeze({tileA:64,tileB:64,workgroup:"16×16",microTile:"4×4",kChunk:16}),Nn=2**33,kt=16,ye=16,Oe=256,Tn=256,Sr=8,on=1/(512*512),St=2147483647,Ln=256,Pt=16,ot=4096,Pr=2,dn=16,pn=ot*ye,Fn=dn+pn,vr=`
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
`,vt=new WeakMap;async function Ar(e){const{device:n}=e,t=vt.get(n);if(t)return{pipes:t,err:null};n.pushErrorScope("validation");const o=n.createShaderModule({code:wr}),r={nn2:n.createComputePipeline({layout:"auto",compute:{module:o,entryPoint:"nn2Tile"}}),nn2U8:n.createComputePipeline({layout:"auto",compute:{module:o,entryPoint:"nn2TileU8"}}),unpackU8:n.createComputePipeline({layout:"auto",compute:{module:o,entryPoint:"unpackU8A"}}),reduce:n.createComputePipeline({layout:"auto",compute:{module:o,entryPoint:"colReduce"}}),selectF32:n.createComputePipeline({layout:"auto",compute:{module:o,entryPoint:"selectMutualMatchesF32"}}),computeNormsU8:null,dp4a:null,dp4aSg:null,reduceInt:null,selectInt:null,nn2F16:null},a=await n.popErrorScope();if(a)return{pipes:null,err:a.message};if(e.hasDp4a){n.pushErrorScope("validation");try{const s=n.createShaderModule({code:ht}),u=n.createComputePipeline({layout:"auto",compute:{module:s,entryPoint:"computeNormsU8"}}),l=n.createComputePipeline({layout:"auto",compute:{module:s,entryPoint:"nn2TileDp4a"}}),d=n.createComputePipeline({layout:"auto",compute:{module:s,entryPoint:"colReduceInt"}}),w=n.createComputePipeline({layout:"auto",compute:{module:s,entryPoint:"selectMutualMatches"}}),B=await n.popErrorScope();B?console.warn?.("DP4A shader validation failed; falling back to F16/FP32",B.message):(r.computeNormsU8=u,r.dp4a=l,r.reduceInt=d,r.selectInt=w)}catch(s){await n.popErrorScope().catch(()=>{}),console.warn?.("DP4A pipeline creation failed; falling back to F16/FP32",s)}}const i=e.info?.subgroupMinSize??e.limits?.minSubgroupSize??0;if(r.dp4a&&e.hasSubgroups&&typeof i=="number"&&i>=16){n.pushErrorScope("validation");try{const s=`enable subgroups;
${ht}
${vr}`,u=n.createShaderModule({code:s}),l=n.createComputePipeline({layout:"auto",compute:{module:u,entryPoint:"nn2TileDp4aSg"}}),d=await n.popErrorScope();d?console.warn?.("Subgroup DP4A pipeline failed; using portable DP4A",d.message):r.dp4aSg=l}catch(s){await n.popErrorScope().catch(()=>{}),console.warn?.("Subgroup DP4A pipeline creation failed; using portable DP4A",s)}}if(!r.dp4a&&e.hasF16){n.pushErrorScope("validation");try{const s=n.createShaderModule({code:hr}),u=n.createComputePipeline({layout:"auto",compute:{module:s,entryPoint:"nn2TileF16"}}),l=await n.popErrorScope();l?console.warn?.("F16 shader validation failed; falling back to FP32",l.message):r.nn2F16=u}catch(s){await n.popErrorScope().catch(()=>{}),console.warn?.("F16 pipeline creation failed; falling back to FP32",s)}}return vt.set(n,r),{pipes:r,err:null}}function Tr(){const e=Array.from({length:Sr},()=>({rowOut:null,rowCap:0,colPart:null,partCap:0,colOut:null,colCap:0,readBuf:null,readCap:0,paramBuf:null,paramCap:0,dead:!1}));return{slots:e,free:[...e],waiters:[]}}function Vt(e){e.rowOut&&e.rowOut.destroy(),e.colPart&&e.colPart.destroy(),e.colOut&&e.colOut.destroy(),e.readBuf&&e.readBuf.destroy(),e.paramBuf&&e.paramBuf.destroy(),e.rowOut=null,e.rowCap=0,e.colPart=null,e.partCap=0,e.colOut=null,e.colCap=0,e.readBuf=null,e.readCap=0,e.paramBuf=null,e.paramCap=0}function Cr(){return{rowOut:null,rowCap:0,colPart:null,partCap:0,colOut:null,colCap:0,paramBuf:null,paramCap:0,selectParamBuf:null,selectParamCap:0,headerBuf:null,headerCap:0,compactBuf:null,compactCap:0,stagingBuf:null,stagingCap:0}}function Lt(e){e&&(e.rowOut&&e.rowOut.destroy(),e.colPart&&e.colPart.destroy(),e.colOut&&e.colOut.destroy(),e.paramBuf&&e.paramBuf.destroy(),e.selectParamBuf&&e.selectParamBuf.destroy(),e.headerBuf&&e.headerBuf.destroy(),e.compactBuf&&e.compactBuf.destroy(),e.stagingBuf&&e.stagingBuf.destroy(),e.rowOut=null,e.rowCap=0,e.colPart=null,e.partCap=0,e.colOut=null,e.colCap=0,e.paramBuf=null,e.paramCap=0,e.selectParamBuf=null,e.selectParamCap=0,e.headerBuf=null,e.headerCap=0,e.compactBuf=null,e.compactCap=0,e.stagingBuf=null,e.stagingCap=0)}function Ur(){const e=Array.from({length:Pr},()=>Cr());return{slots:e,free:[...e],waiters:[]}}function Ir(e){const n=e.batchScratchPool;return n.free.length>0?n.free.pop():new Promise(t=>n.waiters.push(t))}function _r(e,n){if(!n||!e.batchScratchPool)return;const t=e.batchScratchPool;t.waiters.length>0?t.waiters.shift()(n):t.free.push(n)}function Mr(e){const n=e.scratchPool;return n.free.length>0?n.free.pop():new Promise(t=>n.waiters.push(t))}function Jn(e,n){n.dead&&(Vt(n),n.dead=!1);const t=e.scratchPool;t.waiters.length>0?t.waiters.shift()(n):t.free.push(n)}function at(e,n){return e instanceof Uint8Array&&(e.byteLength&3)===0&&(n&3)===0}function Er(e,n){const t=Math.floor(e.length/n),o=new Float32Array(t);for(let r=0;r<t;r++){let a=0;const i=r*n;for(let s=0;s<n;s++){const u=e[i+s];a+=u*u}o[r]=a*on}return o}let Pe=null;function Or(){return{calls:0,uploads:0,uploadBytes:0,hits:0,misses:0,evictions:0,peakBytes:0,gpuMs:0,selectMs:0}}function Rr(e){const n=e.info??{};return`${[...new Set([n.vendor,n.architecture||n.description].filter(Boolean))].join(" ")||"unknown adapter"}${e.isFallback?" [software adapter]":""}`}async function Gr({runId:e,cacheBudgetBytes:n}){const t=await mr();if(!t)return{ok:!1,reason:"no WebGPU adapter"};const{device:o}=t,{pipes:r,err:a}=await Ar(t);if(a||!r)return{ok:!1,reason:`shader/pipeline: ${a}`};Pe&&qt(Pe);const i=o.limits,s=Math.max(16*2**20,Math.min(n,i.maxBufferSize??1/0));return Pe={runId:e,device:o,state:t,pipes:r,entries:new Map,bytes:0,budgetBytes:s,stats:Or(),seq:0,settledSeq:0,stagedBytes:0,gate:null,scratchPool:Tr(),batchScratchPool:Ur(),normParamBuf:null},{ok:!0,adapter:Rr(t),budgetBytes:s,geometry:zt,macPerDispatch:Nn,capabilities:{dp4a:!!r.dp4a,subgroups:!!r.dp4aSg,f16:!!r.nn2F16},limits:{maxStorageBufferBindingSize:i.maxStorageBufferBindingSize,maxComputeWorkgroupStorageSize:i.maxComputeWorkgroupStorageSize}}}function Nr(){return Pe?.device??null}function Fr({runId:e,id:n}){const t=Pe;if(!t||t.runId!==e||n==null)return null;const o=t.entries.get(n);return!o||o.evicted||o.destroyed||!o.buf?null:{descBuf:o.buf,n:o.n,isU8:!!o.isU8,dim:o.dim}}function Dr({runId:e}){if(!Pe||Pe.runId!==e)return null;const n={...Pe.stats,cachedAtEnd:Pe.entries.size};return qt(Pe),Pe=null,n}function qt(e){for(const n of e.entries.values())n.evicted=!0,yn(n);if(e.entries.clear(),e.bytes=0,e.scratchPool){for(const n of e.scratchPool.slots)Vt(n);for(e.scratchPool.free.length=0;e.scratchPool.waiters.length>0;)e.scratchPool.waiters.shift()(null)}if(e.batchScratchPool){for(const n of e.batchScratchPool.slots)Lt(n);for(e.batchScratchPool.free.length=0;e.batchScratchPool.waiters.length>0;)e.batchScratchPool.waiters.shift()(null)}e.normParamBuf&&(e.normParamBuf.destroy(),e.normParamBuf=null)}function Kt(e){e.destroyed||(e.destroyed=!0,e.buf.destroy(),e.normBuf.destroy())}function Dn(e){e&&e.refs++}function zn(e){e&&(e.refs--,e.refs<=0&&(e.evicted||e.ephemeral)&&Kt(e))}function yn(e){e.refs<=0&&Kt(e)}function zr(e,n,t,o,{ephemeral:r=!1}={}){const{device:a,pipes:i}=e,s=at(n,t),u=!!(s&&i.dp4a&&i.computeNormsU8&&t<=Ln),l=Math.floor(n.length/t),d=l*t,w=Math.max(ye,s?d:d*4),B=Math.max(ye,l*4),S=GPUBufferUsage;a.pushErrorScope("out-of-memory"),a.pushErrorScope("validation");let g,m,p=null;try{g=a.createBuffer({size:w,usage:S.STORAGE|S.COPY_DST}),m=a.createBuffer({size:B,usage:S.STORAGE|S.COPY_DST|(u?S.COPY_SRC:0)}),u&&l>0&&(p=a.createBuffer({size:32,usage:S.UNIFORM|S.COPY_DST}))}finally{const x=a.popErrorScope(),U=a.popErrorScope();o&&o.push(x,U)}let h=null;if(s){if(l){const x=n.subarray(0,d);e.seq+=Mn(a,g,x),e.stagedBytes+=x.byteLength}if(u){if(l>0){e.normParamBuf||(e.normParamBuf=a.createBuffer({size:32,usage:S.UNIFORM|S.COPY_DST}));const x=t/4,U=new Uint32Array([l,0,x,0,0,0,0,0]);a.queue.writeBuffer(e.normParamBuf,0,U),e.stagedBytes+=U.byteLength;const v=a.createBindGroup({layout:i.computeNormsU8.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:e.normParamBuf,offset:0,size:32}},{binding:1,resource:{buffer:g}},{binding:7,resource:{buffer:m}}]}),F=a.createCommandEncoder(),N=F.beginComputePass();N.setPipeline(i.computeNormsU8),N.setBindGroup(0,v),N.dispatchWorkgroups(Math.ceil(l/64)),N.end(),a.queue.submit([F.finish()]),e.seq++}p&&(p.destroy(),p=null)}else h=Er(n,t),l&&(e.seq+=Mn(a,m,h),e.stagedBytes+=h.byteLength)}else{const x=kr(n);if(l){const U=x.subarray(0,d);e.seq+=Mn(a,g,U),e.stagedBytes+=U.byteLength}h=Br(x,t),l&&(e.seq+=Mn(a,m,h),e.stagedBytes+=h.byteLength)}return{buf:g,normBuf:m,norms:h,n:l,dim:t,isU8:s,normIsU32:u,bytes:w+B,refs:0,evicted:!1,ephemeral:r,destroyed:!1}}function Fe(e,n,t){return n!=null&&e.entries.get(n)?.dim===t}function gn(e,n,t,o){return!Fe(e,n,o)&&!t}function an(e,n,t,o){if(Fe(e,n,o)||!t)return 0;const r=Math.floor(t.length/o);return at(t,o)?!!(e.pipes.dp4a&&e.pipes.computeNormsU8&&o<=Ln)?r*o+32:r*(o+4):r*(o+1)*4}function Vr(e,n,t,o,r,a){let i=an(e,n,t,a);return n!=null&&o===n&&t||(i+=an(e,o,r,a)),i}async function st(e,n){const{device:t}=e;let o=n();for(;e.gate||o>0&&o+e.stagedBytes>Ft;){if(e.gate){if(await e.gate,Pe!==e)throw new Error("GPU match run ended (call beginGpuMatchRun)");o=n();continue}let r;e.gate=new Promise(a=>r=a);try{if(e.seq>e.settledSeq||e.stagedBytes>0){const a=e.seq;await t.queue.onSubmittedWorkDone().catch(()=>{}),a>e.settledSeq&&(e.settledSeq=a),e.settledSeq===e.seq&&(e.stagedBytes=0)}}finally{e.gate=null,r()}if(Pe!==e)throw new Error("GPU match run ended (call beginGpuMatchRun)");break}}function He(e,n,t,o,r,a){if(n!=null&&e.entries.has(n)){const u=e.entries.get(n);if(u.dim===o)return e.entries.delete(n),e.entries.set(n,u),e.stats.hits++,{entry:u,ephemeral:!1};e.entries.delete(n),e.bytes-=u.bytes,u.evicted=!0,yn(u)}if(!t)return e.stats.misses++,{miss:!0};const i=n==null,s=zr(e,t,o,a,{ephemeral:i});if(e.stats.uploads++,e.stats.uploadBytes+=s.bytes,i)return{entry:s,ephemeral:!0};for(const[u,l]of e.entries){if(e.bytes+s.bytes<=e.budgetBytes)break;r.has(u)||(e.entries.delete(u),e.bytes-=l.bytes,l.evicted=!0,yn(l),e.stats.evictions++)}return e.entries.set(n,s),e.bytes+=s.bytes,e.stats.peakBytes=Math.max(e.stats.peakBytes,e.bytes),{entry:s,ephemeral:!1}}function _e(e,n){const t=n!=null?e.entries.get(n):null;t&&(e.entries.delete(n),e.bytes-=t.bytes,t.evicted=!0,yn(t))}function ut(e,n,t){if(!(n>0)||n%kt!==0)throw new Error(`descriptor width ${n} is not a multiple of ${kt} — GPU kernel needs it`);const o=e.device.limits,r=Math.min(o.maxStorageBufferBindingSize??1/0,o.maxBufferSize??1/0);for(const a of t){if(!a)continue;const i=at(a,n)?1:4,s=Math.floor(a.length/n)*n*i;if(s>r)throw new Error(`descriptor buffer ${Math.round(s/2**20)} MB exceeds GPU binding limit ${Math.round(r/2**20)} MB`)}return r}async function Vn(e,n){const t=n.n,o=Math.max(ye,t*4),r=GPUBufferUsage,a=e.createBuffer({size:o,usage:r.STORAGE|r.COPY_DST});if(t===0)return a;if(n.norms)return e.queue.writeBuffer(a,0,n.norms),a;const i=t*4,s=e.createBuffer({size:i,usage:r.COPY_DST|r.MAP_READ}),u=e.createCommandEncoder();u.copyBufferToBuffer(n.normBuf,0,s,0,i);const l=u.finish();e.queue.submit([l]);try{await s.mapAsync(GPUMapMode.READ,0,i);const d=new Uint32Array(s.getMappedRange(0,i)),w=new Float32Array(t);for(let B=0;B<t;B++)w[B]=d[B]*on;n.norms=w,e.queue.writeBuffer(a,0,w)}finally{s.unmap(),s.destroy()}return a}async function Lr({runId:e,id:n,desc:t,dim:o}){const r=Pe;if(!r||r.runId!==e)throw new Error("GPU match run not started (call beginGpuMatchRun)");if(n==null)return{ok:!1,reason:"missing cache id"};if(ut(r,o,[t]),Fe(r,n,o)){const l=r.entries.get(n);return r.entries.delete(n),r.entries.set(n,l),r.stats.hits++,{ok:!0,n:l.n,dim:o,bytes:l.bytes,isU8:l.isU8,cached:!0}}if(!t)return{ok:!1,reason:"missing descriptors"};if(await st(r,()=>an(r,n,t,o)),Fe(r,n,o)){const l=r.entries.get(n);return r.entries.delete(n),r.entries.set(n,l),r.stats.hits++,{ok:!0,n:l.n,dim:o,bytes:l.bytes,isU8:l.isU8,cached:!0}}const a=[],s=He(r,n,t,o,new Set([n]),a);if(a.length>0){const d=(await Promise.all(a)).find(Boolean);if(d)throw _e(r,n),new Error(`GPU descriptor upload failed: ${d.message??d}${await je()}`)}const u=s.entry;return{ok:!0,n:u.n,dim:o,bytes:u.bytes,isU8:u.isU8,cached:!0}}async function qr({runId:e,id:n,descU32Buf:t,n:o,dim:r}){const a=Pe;if(!a||a.runId!==e)throw new Error("GPU match run not started (call beginGpuMatchRun)");if(n==null||!t)return{ok:!1,reason:"missing cache id or buffer"};const{device:i,pipes:s}=a;if(!!!(s.dp4a&&s.computeNormsU8&&r<=Ln))return{ok:!1,reason:"DP4A norm kernel unavailable"};const l=Math.max(0,Math.floor(o)),d=Math.max(ye,l*r),w=Math.max(ye,l*4),B=GPUBufferUsage,S=i.createBuffer({size:w,usage:B.STORAGE|B.COPY_DST|B.COPY_SRC});if(l>0){a.normParamBuf||(a.normParamBuf=i.createBuffer({size:32,usage:B.UNIFORM|B.COPY_DST}));const p=r/4;i.queue.writeBuffer(a.normParamBuf,0,new Uint32Array([l,0,p,0,0,0,0,0]));const h=i.createBindGroup({layout:s.computeNormsU8.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:a.normParamBuf,offset:0,size:32}},{binding:1,resource:{buffer:t}},{binding:7,resource:{buffer:S}}]}),x=i.createCommandEncoder(),U=x.beginComputePass();U.setPipeline(s.computeNormsU8),U.setBindGroup(0,h),U.dispatchWorkgroups(Math.ceil(l/64)),U.end(),i.queue.submit([x.finish()]),a.seq++}const g={buf:t,normBuf:S,norms:null,n:l,dim:r,isU8:!0,normIsU32:!0,bytes:d+w,refs:0,evicted:!1,ephemeral:!1,destroyed:!1},m=a.entries.get(n);m&&(a.entries.delete(n),a.bytes-=m.bytes,m.evicted=!0,yn(m));for(const[p,h]of a.entries){if(a.bytes+g.bytes<=a.budgetBytes)break;a.entries.delete(p),a.bytes-=h.bytes,h.evicted=!0,yn(h),a.stats.evictions++}return a.entries.set(n,g),a.bytes+=g.bytes,a.stats.uploads++,a.stats.uploadBytes+=g.bytes,a.stats.peakBytes=Math.max(a.stats.peakBytes,a.bytes),{ok:!0,n:l,dim:r,bytes:g.bytes,isU8:!0,cached:!0}}function Wt(e,n,t,o){const r=!!(e.dp4a&&n.isU8&&t.isU8&&n.normIsU32&&t.normIsU32&&o<=Ln),a=!!(!r&&e.nn2F16&&n.isU8&&t.isU8),i=!!(!r&&!a&&n.isU8&&t.isU8),s=n.isU8!==t.isU8;return{useDp4a:r,useF16:a,useU8F32:i,mixedMode:s}}function Yt(e,n,t,o,r,a,i,s,u){e.setUint32(n+0,t,!0),e.setUint32(n+4,o,!0),e.setUint32(n+8,r,!0),e.setUint32(n+12,a,!0),e.setUint32(n+16,i,!0),e.setUint32(n+20,s?1:0,!0),e.setUint32(n+24,u?1:0,!0),e.setUint32(n+28,0,!0)}function Kr(e,n,t,o,r,a){const i=Math.fround(Math.fround(a)*Math.fround(a));e.setUint32(n+0,t,!0),e.setUint32(n+4,o,!0),e.setUint32(n+8,r?1:0,!0),e.setUint32(n+12,ot,!0),e.setFloat32(n+16,i,!0),e.setFloat32(n+20,on,!0),e.setUint32(n+24,0,!0),e.setUint32(n+28,0,!0)}async function Ht(e,n,t,o,r,a,i,s,u=[],l=null){const{device:d,pipes:w}=e,B=d.limits,S=Math.min(B.maxStorageBufferBindingSize??1/0,B.maxBufferSize??1/0),g=n.n,m=t.n;if(!g||!m){if(l&&l(),u.length>0){const fe=(await Promise.all(u)).find(Boolean);if(fe)throw _e(e,o),_e(e,r),new Error(`GPU buffer allocation failed: ${fe.message??fe}${await je()}`)}return{matches:[],count:0,nA:g,nB:m,gpuMs:0,selectMs:0,chunks:0}}let p=Mr(e);if(p&&typeof p.then=="function"&&(p=await p,!p||Pe!==e))throw l&&l(),new Error("GPU match run ended (call beginGpuMatchRun)");const h=!!s,x=a/4,U=Math.ceil(g/64),v=64*m*a;let F=Math.max(1,Math.min(U,Math.floor(Nn/v),B.maxComputeWorkgroupsPerDimension??65535));h&&(F=Math.max(1,Math.min(F,Math.floor(S/(m*ye)))));const N=Math.ceil(U/F),{useDp4a:Q,useF16:$,useU8F32:Z,mixedMode:Y}=Wt(w,n,t,a),ne=g*ye,c=h?m*ye:ye,y=h?F*m*ye:ye;if(ne>S||y>S)throw l&&l(),Jn(e,p),new Error(`top-2 buffers exceed GPU binding limit (${g}×${m} kp)`);const b=Q&&!n.norms,k=Q&&h&&!t.norms,T=ne,f=h?c:0,P=T+f,C=b?g*4:0,A=P+C,q=k?m*4:0,_=A+q,O=N*Oe,R=[];let G=n.normBuf,V=t.normBuf;Y&&n.isU8&&n.normIsU32&&(G=await Vn(d,n),R.push(G)),Y&&t.isU8&&t.normIsU32&&(V=await Vn(d,t),R.push(V));const L=p.rowCap<ne||p.partCap<y||p.colCap<c||p.readCap<_||p.paramCap<O,z=GPUBufferUsage;let H=n.buf,M=t.buf,I=null;(L||Y)&&(d.pushErrorScope("out-of-memory"),d.pushErrorScope("validation"));try{if(p.rowCap<ne&&(p.rowOut&&p.rowOut.destroy(),p.rowOut=d.createBuffer({size:ne,usage:z.STORAGE|z.COPY_SRC}),p.rowCap=ne),p.partCap<y&&(p.colPart&&p.colPart.destroy(),p.colPart=d.createBuffer({size:y,usage:z.STORAGE}),p.partCap=y),p.colCap<c&&(p.colOut&&p.colOut.destroy(),p.colOut=d.createBuffer({size:c,usage:z.STORAGE|z.COPY_SRC}),p.colCap=c),p.readCap<_&&(p.readBuf&&p.readBuf.destroy(),p.readBuf=d.createBuffer({size:_,usage:z.COPY_DST|z.MAP_READ}),p.readCap=_),p.paramCap<O&&(p.paramBuf&&p.paramBuf.destroy(),p.paramBuf=d.createBuffer({size:O,usage:z.UNIFORM|z.COPY_DST}),p.paramCap=O),Y){const J=n.isU8,fe=J?n:t,pe=Math.max(ye,fe.n*a*4);if(pe>S){for(const Te of R)Te.destroy();throw l&&l(),Jn(e,p),new Error(`mixed descriptor buffer exceeds GPU binding limit (${fe.n}×${a})`)}const be=d.createBuffer({size:pe,usage:z.STORAGE});R.push(be);const ge=J?p.paramBuf:d.createBuffer({size:32,usage:z.UNIFORM|z.COPY_DST});if(!J){R.push(ge);const Te=new Uint32Array([fe.n,0,x,0,0,0,0,0]);d.queue.writeBuffer(ge,0,Te),e.stagedBytes+=Te.byteLength}I={bgUnpack:d.createBindGroup({layout:w.unpackU8.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:ge,offset:0,size:32}},{binding:8,resource:{buffer:fe.buf}},{binding:10,resource:{buffer:be}}]}),workgroups:Math.ceil(fe.n*x/64)},J?H=be:M=be}}finally{(L||Y)&&u.push(d.popErrorScope(),d.popErrorScope())}const{rowOut:E,colPart:W,colOut:ee,readBuf:j,paramBuf:X}=p,oe=new ArrayBuffer(O),te=new DataView(oe);for(let J=0;J<N;J++){const fe=J*F;Yt(te,J*Oe,g,m,x,fe,Math.min(F,U-fe),h,J===0)}d.queue.writeBuffer(X,0,oe),e.stagedBytes+=O;const se=Q?w.dp4aSg||w.dp4a:$?w.nn2F16:Z?w.nn2U8:w.nn2,Be=Q?w.reduceInt:w.reduce,xe=Z?8:1,le=Z?9:2,K=performance.now();for(let J=0;J<N;J++){const fe=Math.min(F,U-J*F),pe={buffer:X,offset:J*Oe,size:32},be=d.createBindGroup({layout:se.getBindGroupLayout(0),entries:[{binding:0,resource:pe},{binding:xe,resource:{buffer:H}},{binding:le,resource:{buffer:M}},{binding:3,resource:{buffer:G}},{binding:4,resource:{buffer:V}},{binding:5,resource:{buffer:E}},{binding:6,resource:{buffer:W}}]}),ge=d.createCommandEncoder(),ae=ge.beginComputePass();if(J===0&&I&&(ae.setPipeline(w.unpackU8),ae.setBindGroup(0,I.bgUnpack),ae.dispatchWorkgroups(I.workgroups)),ae.setPipeline(se),ae.setBindGroup(0,be),ae.dispatchWorkgroups(fe),h){const Te=d.createBindGroup({layout:Be.getBindGroupLayout(0),entries:Q?[{binding:0,resource:pe},{binding:8,resource:{buffer:W}},{binding:9,resource:{buffer:ee}}]:[{binding:0,resource:pe},{binding:6,resource:{buffer:W}},{binding:7,resource:{buffer:ee}}]});ae.setPipeline(Be),ae.setBindGroup(0,Te),ae.dispatchWorkgroups(Math.ceil(m/64))}ae.end(),J===N-1&&(ge.copyBufferToBuffer(E,0,j,0,ne),h&&ge.copyBufferToBuffer(ee,0,j,T,f),b&&ge.copyBufferToBuffer(n.normBuf,0,j,P,C),k&&ge.copyBufferToBuffer(t.normBuf,0,j,A,q)),d.queue.submit([ge.finish()]),e.seq++}const ie=e.seq,ue=()=>{for(const J of R)J.destroy();R.length=0,l&&l(),Jn(e,p)};if(u.length>0){let J;try{J=(await Promise.all(u)).find(Boolean)}catch(fe){J=fe}if(J)throw p.dead=!0,ue(),_e(e,o),_e(e,r),new Error(`GPU match failed: ${J.message??J}${await je()}`)}try{await j.mapAsync(GPUMapMode.READ,0,_)}catch(J){throw p.dead=!0,ue(),_e(e,o),_e(e,r),new Error(`GPU match readback failed: ${J?.message??J}${await je()}`,{cause:J})}ie>e.settledSeq&&(e.settledSeq=ie),e.settledSeq===e.seq&&(e.stagedBytes=0);const ke=performance.now()-K,Se=(J,fe,pe,be)=>{const ge={best:new Uint32Array(J),s1:new Float32Array(J),s2:new Float32Array(J)};for(let ae=0;ae<J;ae++){const Te=(fe+ae)*4;ge.best[ae]=pe[Te],ge.s1[ae]=be[Te+1],ge.s2[ae]=be[Te+2]}return ge},ve=(J,fe,pe,be)=>{const ge={best:new Uint32Array(J),s1:new Float32Array(J),s2:new Float32Array(J)};for(let ae=0;ae<J;ae++){const Te=(fe+ae)*4;ge.best[ae]=pe[Te];const wn=be[Te+1],sn=be[Te+2];ge.s1[ae]=wn===St?Bt:Math.fround(wn*on),ge.s2[ae]=sn===St?Bt:Math.fround(sn*on)}return ge};let Ue,Me,Qe=n.norms,en=t.norms;try{const J=j.getMappedRange(0,_),fe=new Uint32Array(J);if(Q){const pe=new Int32Array(J);if(Ue=ve(g,0,fe,pe),Me=h?ve(m,g,fe,pe):null,b){const be=new Float32Array(g),ge=P>>2;for(let ae=0;ae<g;ae++)be[ae]=fe[ge+ae]*on;n.norms=be,Qe=be}if(k){const be=new Float32Array(m),ge=A>>2;for(let ae=0;ae<m;ae++)be[ae]=fe[ge+ae]*on;t.norms=be,en=be}}else{const pe=new Float32Array(J);Ue=Se(g,0,fe,pe),Me=h?Se(m,g,fe,pe):null}}finally{j.unmap(),ue()}const qn=performance.now(),bn=xr({rows:Ue,cols:Me,normsA:Qe,normsB:en,ratioThreshold:i,crossCheck:h}),De=performance.now()-qn;return e.stats.calls++,e.stats.gpuMs+=ke,e.stats.selectMs+=De,{...bn,nA:g,nB:m,gpuMs:ke,selectMs:De,chunks:N}}async function Wr({runId:e,idA:n,idB:t,descA:o,descB:r,dim:a,ratioThreshold:i,crossCheck:s}){const u=Pe;if(!u||u.runId!==e)throw new Error("GPU match run not started (call beginGpuMatchRun)");ut(u,a,[o,r]),await st(u,()=>Vr(u,n,o,t,r,a));const l=[],d=new Set([n,t].filter(p=>p!=null));if(gn(u,n,o,a)||gn(u,t,r,a)){const p=gn(u,n,o,a),h=gn(u,t,r,a);if(!p)if(Fe(u,n,a)){const U=u.entries.get(n);u.entries.delete(n),u.entries.set(n,U),u.stats.hits++}else n!=null&&o&&He(u,n,o,a,d,l);if(!h&&!(n!=null&&t===n))if(Fe(u,t,a)){const U=u.entries.get(t);u.entries.delete(t),u.entries.set(t,U),u.stats.hits++}else t!=null&&r&&He(u,t,r,a,d,l);if(l.length>0){const v=(await Promise.all(l)).find(Boolean);if(v)throw p||_e(u,n),h||_e(u,t),new Error(`GPU buffer allocation failed: ${v.message??v}${await je()}`)}p&&u.stats.misses++,h&&!(n!=null&&t===n)&&u.stats.misses++;const x=[];return p&&n!=null&&x.push(n),h&&t!=null&&t!==n&&x.push(t),{needs:x}}const w=He(u,n,o,a,d,l),B=He(u,t,r,a,d,l),S=w.entry,g=B.entry;return Dn(S),Dn(g),Ht(u,S,g,n,t,a,i,s,l,()=>{zn(S),zn(g)})}function Yr(e,n,t,o,r,a,i){const{device:s}=e,u=GPUBufferUsage,l=Math.max(Oe,a*Oe),d=Math.max(Oe,i*Oe),w=Math.max(Tn,i*Tn),B=Math.max(ye,i*pn),S=Math.max(ye,i*Fn),g=Math.max(ye,t),m=Math.max(ye,o),p=Math.max(ye,r);return n.rowCap<g&&(n.rowOut&&n.rowOut.destroy(),n.rowOut=s.createBuffer({size:g,usage:u.STORAGE|u.COPY_SRC}),n.rowCap=g),n.partCap<m&&(n.colPart&&n.colPart.destroy(),n.colPart=s.createBuffer({size:m,usage:u.STORAGE}),n.partCap=m),n.colCap<p&&(n.colOut&&n.colOut.destroy(),n.colOut=s.createBuffer({size:p,usage:u.STORAGE|u.COPY_SRC}),n.colCap=p),n.paramCap<l&&(n.paramBuf&&n.paramBuf.destroy(),n.paramBuf=s.createBuffer({size:l,usage:u.UNIFORM|u.COPY_DST}),n.paramCap=l),n.selectParamCap<d&&(n.selectParamBuf&&n.selectParamBuf.destroy(),n.selectParamBuf=s.createBuffer({size:d,usage:u.UNIFORM|u.COPY_DST}),n.selectParamCap=d),n.headerCap<w&&(n.headerBuf&&n.headerBuf.destroy(),n.headerBuf=s.createBuffer({size:w,usage:u.STORAGE|u.COPY_DST|u.COPY_SRC}),n.headerCap=w),n.compactCap<B&&(n.compactBuf&&n.compactBuf.destroy(),n.compactBuf=s.createBuffer({size:B,usage:u.STORAGE|u.COPY_SRC}),n.compactCap=B),n.stagingCap<S&&(n.stagingBuf&&n.stagingBuf.destroy(),n.stagingBuf=s.createBuffer({size:S,usage:u.COPY_DST|u.MAP_READ}),n.stagingCap=S),{paramBytes:l,selectParamBytes:d,stagingBytes:i*Fn}}async function Hr({runId:e,pairs:n}){const t=Pe;if(!t||t.runId!==e)throw new Error("GPU match run not started (call beginGpuMatchRun)");if(!n||n.length===0)return{needs:[],results:[]};for(const a of n)ut(t,a.dim,[a.descA,a.descB]);await st(t,()=>{const a=new Set;let i=0;for(const s of n)s.idA!=null?!a.has(s.idA)&&!Fe(t,s.idA,s.dim)&&s.descA&&(a.add(s.idA),i+=an(t,s.idA,s.descA,s.dim)):s.descA&&(i+=an(t,null,s.descA,s.dim)),s.idB!=null?!a.has(s.idB)&&!Fe(t,s.idB,s.dim)&&s.descB&&(a.add(s.idB),i+=an(t,s.idB,s.descB,s.dim)):s.descB&&(i+=an(t,null,s.descB,s.dim));return i});let r=Ir(t);if(r&&typeof r.then=="function"&&(r=await r,!r||Pe!==t))throw new Error("GPU match run ended (call beginGpuMatchRun)");try{if(Pe!==t)throw new Error("GPU match run ended (call beginGpuMatchRun)");return await jr(t,n,r)}finally{_r(t,r)}}async function jr(e,n,t){const{device:o,pipes:r}=e,a=o.limits,i=Math.min(a.maxStorageBufferBindingSize??1/0,a.maxBufferSize??1/0),s=new Set;for(const g of n)g.idA!=null&&s.add(g.idA),g.idB!=null&&s.add(g.idB);const u=[],l=new Map;for(const g of n){const{idA:m,idB:p,descA:h,descB:x,dim:U}=g;if(m!=null&&!l.has(m))if(Fe(e,m,U)){const v=e.entries.get(m);e.entries.delete(m),e.entries.set(m,v),e.stats.hits++,l.set(m,U)}else h&&(He(e,m,h,U,s,u),l.set(m,U));if(p!=null&&!l.has(p))if(Fe(e,p,U)){const v=e.entries.get(p);e.entries.delete(p),e.entries.set(p,v),e.stats.hits++,l.set(p,U)}else x&&(He(e,p,x,U,s,u),l.set(p,U))}const d=new Set;for(const g of n){const{idA:m,idB:p,descA:h,descB:x,dim:U}=g;gn(e,m,h,U)&&m!=null&&d.add(m),gn(e,p,x,U)&&p!=null&&d.add(p)}if(d.size>0){if(u.length>0){const m=(await Promise.all(u)).find(Boolean);if(m){for(const p of l.keys())_e(e,p);throw new Error(`GPU buffer allocation failed: ${m.message??m}${await je()}`)}}return e.stats.misses+=d.size,{needs:[...d],results:[]}}const w=n.map(g=>{const m=g.idA!=null&&l.has(g.idA)?{entry:e.entries.get(g.idA)}:He(e,g.idA,g.descA,g.dim,s,u),p=g.idB!=null&&l.has(g.idB)?{entry:e.entries.get(g.idB)}:He(e,g.idB,g.descB,g.dim,s,u);return Dn(m.entry),Dn(p.entry),{...g,A:m.entry,B:p.entry}}),B=()=>{for(const g of w)zn(g.A),zn(g.B)};if(u.length>0){const m=(await Promise.all(u)).find(Boolean);if(m){B();for(const p of s)_e(e,p);throw new Error(`GPU buffer allocation failed: ${m.message??m}${await je()}`)}}const S=new Array(w.length);try{for(let g=0;g<w.length;g+=Pt){const m=Math.min(w.length,g+Pt),p=w.slice(g,m),h=await Xr(e,p,i,t);for(let x=0;x<p.length;x++)S[g+x]=h[x]}}finally{B()}return{needs:[],results:S}}async function Xr(e,n,t,o){const{device:r,pipes:a}=e,i=r.limits,s=GPUBufferUsage,u=n.length,l=[],d=[];let w=0,B=0,S=0,g=0,m=0;for(let f=0;f<u;f++){const P=n[f],{A:C,B:A,dim:q,ratioThreshold:_,crossCheck:O}=P,R=C.n,G=A.n;if(!R||!G){d.push({active:!1,p:f,item:P,nA:R,nB:G});continue}m++;const V=!!O,L=q/4,z=Math.ceil(R/64),H=64*G*q;let M=Math.max(1,Math.min(z,Math.floor(Nn/H),i.maxComputeWorkgroupsPerDimension??65535));V&&(M=Math.max(1,Math.min(M,Math.floor(t/(G*ye)))));const I=Math.ceil(z/M),E=R*ye,W=V?G*ye:ye,ee=V?M*G*ye:ye;if(E>t||ee>t){for(const ie of l)ie.destroy();throw new Error(`top-2 buffers exceed GPU binding limit (${R}×${G} kp)`)}const{useDp4a:j,useF16:X,useU8F32:oe,mixedMode:te}=Wt(a,C,A,q);let se=C.buf,Be=A.buf,xe=C.normBuf,le=A.normBuf,K=null;if(te){C.isU8&&C.normIsU32&&(xe=await Vn(r,C),l.push(xe)),A.isU8&&A.normIsU32&&(le=await Vn(r,A),l.push(le));const ie=C.isU8,ue=ie?C:A,ke=Math.max(ye,ue.n*q*4);if(ke>t){for(const Qe of l)Qe.destroy();throw new Error(`mixed descriptor buffer exceeds GPU binding limit (${ue.n}×${q})`)}const Se=r.createBuffer({size:ke,usage:s.STORAGE}),ve=r.createBuffer({size:32,usage:s.UNIFORM|s.COPY_DST});l.push(Se,ve);const Ue=new Uint32Array([ue.n,0,L,0,0,0,0,0]);r.queue.writeBuffer(ve,0,Ue),e.stagedBytes+=Ue.byteLength,K={bgUnpack:r.createBindGroup({layout:a.unpackU8.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:ve,offset:0,size:32}},{binding:8,resource:{buffer:ue.buf}},{binding:10,resource:{buffer:Se}}]}),workgroups:Math.ceil(ue.n*L/64)},ie?se=Se:Be=Se}w=Math.max(w,E),B=Math.max(B,ee),S=Math.max(S,W),d.push({active:!0,p:f,item:P,nA:R,nB:G,dim:q,dim4:L,doCols:V,ratioThreshold:_,totalBlocks:z,blocksPerChunk:M,nChunks:I,paramBaseSlot:g,useDp4a:j,useF16:X,useU8F32:oe,bufA:se,bufB:Be,normBufA:xe,normBufB:le,mixedUnpackPass:K}),g+=I}if(m===0){for(const f of l)f.destroy();return d.map(f=>({pairs:new Uint32Array(0),distances:new Float32Array(0),count:0,nA:f.nA,nB:f.nB,gpuMs:0,overflowFallback:!1}))}r.pushErrorScope("out-of-memory"),r.pushErrorScope("validation");let p;try{p=Yr(e,o,w,B,S,g,u)}finally{const f=r.popErrorScope(),P=r.popErrorScope(),A=(await Promise.all([f,P])).find(Boolean);if(A){for(const q of l)q.destroy();throw Lt(o),new Error(`GPU batch buffer allocation failed: ${A.message??A}${await je()}`)}}const{paramBytes:h,selectParamBytes:x,stagingBytes:U}=p,v=new ArrayBuffer(h),F=new DataView(v),N=new ArrayBuffer(x),Q=new DataView(N);for(const f of d)if(f.active){for(let P=0;P<f.nChunks;P++){const C=P*f.blocksPerChunk;Yt(F,(f.paramBaseSlot+P)*Oe,f.nA,f.nB,f.dim4,C,Math.min(f.blocksPerChunk,f.totalBlocks-C),f.doCols,P===0)}Kr(Q,f.p*Oe,f.nA,f.nB,f.doCols,f.ratioThreshold)}r.queue.writeBuffer(o.paramBuf,0,v),r.queue.writeBuffer(o.selectParamBuf,0,N),e.stagedBytes+=h+x;const $=performance.now();let Z=r.createCommandEncoder();for(const f of d)f.active&&Z.clearBuffer(o.headerBuf,f.p*Tn,dn);let Y=Z.beginComputePass(),ne=0;for(const f of d){if(!f.active)continue;const P=f.useDp4a?a.dp4aSg||a.dp4a:f.useF16?a.nn2F16:f.useU8F32?a.nn2U8:a.nn2,C=f.useDp4a?a.reduceInt:a.reduce,A=f.useDp4a?a.selectInt:a.selectF32,q=f.useU8F32?8:1,_=f.useU8F32?9:2;for(let O=0;O<f.nChunks;O++){const R=Math.min(f.blocksPerChunk,f.totalBlocks-O*f.blocksPerChunk),G=R*64*f.nB*f.dim;ne>0&&ne+G>Nn&&(Y.end(),r.queue.submit([Z.finish()]),e.seq++,Z=r.createCommandEncoder(),Y=Z.beginComputePass(),ne=0);const V={buffer:o.paramBuf,offset:(f.paramBaseSlot+O)*Oe,size:32};O===0&&f.mixedUnpackPass&&(Y.setPipeline(a.unpackU8),Y.setBindGroup(0,f.mixedUnpackPass.bgUnpack),Y.dispatchWorkgroups(f.mixedUnpackPass.workgroups));const L=r.createBindGroup({layout:P.getBindGroupLayout(0),entries:[{binding:0,resource:V},{binding:q,resource:{buffer:f.bufA}},{binding:_,resource:{buffer:f.bufB}},{binding:3,resource:{buffer:f.normBufA}},{binding:4,resource:{buffer:f.normBufB}},{binding:5,resource:{buffer:o.rowOut}},{binding:6,resource:{buffer:o.colPart}}]});if(Y.setPipeline(P),Y.setBindGroup(0,L),Y.dispatchWorkgroups(R),f.doCols){const z=r.createBindGroup({layout:C.getBindGroupLayout(0),entries:f.useDp4a?[{binding:0,resource:V},{binding:8,resource:{buffer:o.colPart}},{binding:9,resource:{buffer:o.colOut}}]:[{binding:0,resource:V},{binding:6,resource:{buffer:o.colPart}},{binding:7,resource:{buffer:o.colOut}}]});Y.setPipeline(C),Y.setBindGroup(0,z),Y.dispatchWorkgroups(Math.ceil(f.nB/64))}if(O===f.nChunks-1){const z={buffer:o.selectParamBuf,offset:f.p*Oe,size:32},H={buffer:o.headerBuf,offset:f.p*Tn,size:dn},M={buffer:o.compactBuf,offset:f.p*pn,size:pn},I=r.createBindGroup({layout:A.getBindGroupLayout(0),entries:f.useDp4a?[{binding:10,resource:z},{binding:3,resource:{buffer:f.normBufA}},{binding:4,resource:{buffer:f.normBufB}},{binding:11,resource:{buffer:o.rowOut}},{binding:12,resource:{buffer:o.colOut}},{binding:13,resource:H},{binding:14,resource:M}]:[{binding:11,resource:z},{binding:3,resource:{buffer:f.normBufA}},{binding:4,resource:{buffer:f.normBufB}},{binding:12,resource:{buffer:o.rowOut}},{binding:13,resource:{buffer:o.colOut}},{binding:14,resource:H},{binding:15,resource:M}]});Y.setPipeline(A),Y.setBindGroup(0,I),Y.dispatchWorkgroups(Math.ceil(f.nA/64))}ne+=G}}Y.end();for(const f of d){if(!f.active)continue;const P=f.p*Fn;Z.copyBufferToBuffer(o.headerBuf,f.p*Tn,o.stagingBuf,P,dn),Z.copyBufferToBuffer(o.compactBuf,f.p*pn,o.stagingBuf,P+dn,pn)}r.queue.submit([Z.finish()]);const c=++e.seq;try{await o.stagingBuf.mapAsync(GPUMapMode.READ,0,U)}catch(f){for(const P of l)P.destroy();for(const P of d)P.active&&(_e(e,P.item.idA),_e(e,P.item.idB));throw new Error(`GPU batch match readback failed: ${f?.message??f}${await je()}`,{cause:f})}c>e.settledSeq&&(e.settledSeq=c),e.settledSeq===e.seq&&(e.stagedBytes=0);const y=performance.now()-$,b=y/m,k=new Array(u),T=[];try{const f=o.stagingBuf.getMappedRange(0,U),P=new Uint32Array(f),C=new Float32Array(f);for(const A of d){if(!A.active){k[A.p]={pairs:new Uint32Array(0),distances:new Float32Array(0),count:0,nA:A.nA,nB:A.nB,gpuMs:0,overflowFallback:!1};continue}const q=A.p*Fn>>2,_=P[q];if(_>ot){T.push(A.p);continue}const O=q+(dn>>2),R=_;if(R===0){k[A.p]={pairs:new Uint32Array(0),distances:new Float32Array(0),count:0,nA:A.nA,nB:A.nB,gpuMs:b,overflowFallback:!1};continue}const G=new Int32Array(R);let V=!0,L=-1;for(let M=0;M<R;M++){G[M]=M;const I=P[O+M*4];I<L&&(V=!1),L=I}V||G.sort((M,I)=>P[O+M*4]-P[O+I*4]);const z=new Uint32Array(R*2),H=new Float32Array(R);for(let M=0;M<R;M++){const I=O+G[M]*4;z[M*2]=P[I],z[M*2+1]=P[I+1],H[M]=C[I+2]}k[A.p]={pairs:z,distances:H,count:R,nA:A.nA,nB:A.nB,gpuMs:b,overflowFallback:!1}}}finally{o.stagingBuf.unmap();for(const f of l)f.destroy()}e.stats.calls+=m-T.length,e.stats.gpuMs+=y;for(const f of T){const P=n[f],C=await Ht(e,P.A,P.B,P.idA,P.idB,P.dim,P.ratioThreshold,P.crossCheck),A=C.count,q=new Uint32Array(A*2),_=new Float32Array(A);for(let O=0;O<A;O++){const R=C.matches[O];q[O*2]=R.ia,q[O*2+1]=R.ib,_[O]=R.dist}k[f]={pairs:q,distances:_,count:A,nA:C.nA,nB:C.nB,gpuMs:b+C.gpuMs,overflowFallback:!0}}return k}var jt=Object.freeze({__proto__:null,MATCH_GPU_GEOMETRY:zt,beginGpuMatchRun:Gr,endGpuMatchRun:Dr,getActiveMatchDevice:Nr,getCachedGpuDescriptorEntry:Fr,matchDescriptorBatchGpu:Hr,matchDescriptorsGpu:Wr,registerGpuDescriptorsDirect:qr,uploadGpuDescriptors:Lr}),$r=`// Zero-Copy WebGPU SIFT / DoG Front-End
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
`;const cn=128,At=5;function Tt(e,n){const t=Number.isFinite(n)&&n>0?n:1;return(e+.5)/t-.5}const We=3,qe=We+3,En=1.6,Ct=.5,Ut=Math.pow(2,1/We),Zr=6,Pn=16,Qn=16384,et=24576,Jr=16,Qr=32,vn=32,It=new WeakMap;function ce(e,n){return{binding:e,visibility:GPUShaderStage.COMPUTE,buffer:{type:n}}}async function Ke(e,n,t,o){const r=e.createBindGroupLayout({label:`gpuSift:${t}:bgl`,entries:o}),a=e.createPipelineLayout({label:`gpuSift:${t}:pl`,bindGroupLayouts:[r]}),i=await e.createComputePipelineAsync({label:`gpuSift:${t}`,layout:a,compute:{module:n,entryPoint:t}});return{layout:r,pipeline:i}}function eo(e){const n=It.get(e);if(n)return n;const t=(async()=>{e.pushErrorScope("validation"),e.pushErrorScope("out-of-memory");try{const o=e.createShaderModule({label:"gpu-sift-dog",code:$r}),[r,a,i,s,u,l,d,w,B]=await Promise.all([Ke(e,o,"rgbaTexToLuma",[ce(0,"uniform"),{binding:1,visibility:GPUShaderStage.COMPUTE,texture:{sampleType:"float"}},{binding:2,visibility:GPUShaderStage.COMPUTE,sampler:{type:"filtering"}},ce(3,"storage")]),Ke(e,o,"rgbaTexToPrewarmRgba",[ce(0,"uniform"),{binding:1,visibility:GPUShaderStage.COMPUTE,texture:{sampleType:"float"}},{binding:2,visibility:GPUShaderStage.COMPUTE,sampler:{type:"filtering"}},ce(33,"storage")]),Ke(e,o,"gaussBlurH",[ce(4,"uniform"),ce(5,"read-only-storage"),ce(6,"read-only-storage"),ce(7,"storage")]),Ke(e,o,"gaussBlurV",[ce(4,"uniform"),ce(5,"read-only-storage"),ce(6,"read-only-storage"),ce(7,"storage"),ce(12,"read-only-storage"),ce(14,"storage")]),Ke(e,o,"downsample2x",[ce(8,"uniform"),ce(9,"read-only-storage"),ce(10,"storage")]),Ke(e,o,"detectExtremaNms",[ce(15,"uniform"),ce(16,"read-only-storage"),ce(17,"read-only-storage"),ce(18,"read-only-storage"),ce(19,"storage"),ce(20,"storage")]),Ke(e,o,"assignOrientations",[ce(21,"uniform"),ce(22,"read-only-storage"),ce(23,"read-only-storage"),ce(24,"storage"),ce(25,"storage")]),Ke(e,o,"extractRootSiftU8",[ce(26,"uniform"),ce(27,"read-only-storage"),ce(28,"read-only-storage"),ce(29,"storage")]),Ke(e,o,"sampleKeypointRgb",[ce(30,"uniform"),{binding:1,visibility:GPUShaderStage.COMPUTE,texture:{sampleType:"float"}},{binding:2,visibility:GPUShaderStage.COMPUTE,sampler:{type:"filtering"}},ce(31,"read-only-storage"),ce(32,"storage")])]),S=e.createSampler({magFilter:"linear",minFilter:"linear",addressModeU:"clamp-to-edge",addressModeV:"clamp-to-edge"}),g=await e.popErrorScope(),m=await e.popErrorScope();return g||m?(console.warn?.("[gpuSift] pipeline validation failed:",m?.message??g?.message),null):{rgbaTexToLuma:r,rgbaTexToPrewarmRgba:a,gaussBlurH:i,gaussBlurV:s,downsample2x:u,detectExtremaNms:l,assignOrientations:d,extractRootSiftU8:w,sampleKeypointRgb:B,sampler:S}}catch(o){return await e.popErrorScope().catch(()=>{}),await e.popErrorScope().catch(()=>{}),console.warn?.("[gpuSift] pipeline init error:",o),null}})();return It.set(e,t),t}function _t(e){const n=Math.min(Jr,Math.max(1,Math.ceil(3*e))),t=new Float32Array(n+1),o=1/(2*e*e);let r=1;t[0]=1;for(let i=1;i<=n;i++){const s=Math.exp(-(i*i)*o);t[i]=s,r+=2*s}const a=1/r;for(let i=0;i<=n;i++)t[i]*=a;return{data:t,radius:n}}function no(e,n,t){const o=Math.max(e,n);if(t>=1200&&o>0&&o<900){const r=Math.min(2,t/o),a=Math.max(1,Math.round(e*r)),i=Math.max(1,Math.round(n*r));return{targetW:a,targetH:i,detectScale:1,scaleX:a/e,scaleY:i/n}}if(t>0&&o>t){const r=t/o,a=Math.max(1,Math.round(e*r)),i=Math.max(1,Math.round(n*r)),s=a/e,u=i/n;return{targetW:a,targetH:i,detectScale:Math.min(s,u),scaleX:s,scaleY:u}}return{targetW:e,targetH:n,detectScale:1,scaleX:1,scaleY:1}}async function to(e){const n=await eo(e);if(!n)return null;const t=new Float32Array(qe);t[0]=En;for(let c=1;c<qe;c++)t[c]=t[c-1]*Ut;const o=Math.sqrt(Math.max(1e-6,En*En-Ct*Ct)),r=_t(o),a=Array.from({length:qe-1},(c,y)=>{const b=t[y],k=t[y+1];return _t(Math.sqrt(Math.max(1e-6,k*k-b*b)))}),i=c=>{const y=e.createBuffer({size:Math.max(16,c.byteLength),usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST});return e.queue.writeBuffer(y,0,c.buffer,c.byteOffset,c.byteLength),y},s=i(r.data),u=a.map(c=>i(c.data)),l=new Uint32Array([0,0,0,0]),d=4,w=c=>{if(c){c.baseLuma.destroy(),c.rszParam.destroy(),c.countStage.destroy(),c.oriCountStage.destroy();for(const y of c.levels){for(const b of y.gauss)b.destroy();for(const b of y.dogs)b.destroy();y.blurTmp.destroy();for(const b of y.blurParams)b.destroy();y.downParam.destroy();for(const b of y.candBufs)b.destroy();for(const b of y.countBufs)b.destroy();for(const b of y.extParams)b.destroy();for(const b of y.oriCountBufs)b.destroy();for(const b of y.oriOutBufs)b.destroy();for(const b of y.oriParams)b.destroy()}}},B=c=>{c.prewarmParam?.destroy(),c.prewarmOutBuf?.destroy(),c.prewarmStage?.destroy(),c.prewarmParam=null,c.prewarmOutBuf=null,c.prewarmStage=null,c.prewarmW=0,c.prewarmH=0},S=(c,y,b)=>{const k=y*b*4;return c.prewarmW===y&&c.prewarmH===b&&c.prewarmParam&&c.prewarmOutBuf&&c.prewarmStage?{paramBuf:c.prewarmParam,outBuf:c.prewarmOutBuf,stageBuf:c.prewarmStage,bytes:k}:(B(c),c.prewarmParam=e.createBuffer({size:16,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST}),c.prewarmOutBuf=e.createBuffer({size:Math.max(16,k),usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC}),c.prewarmStage=e.createBuffer({size:Math.max(16,k),usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST}),c.prewarmW=y,c.prewarmH=b,{paramBuf:c.prewarmParam,outBuf:c.prewarmOutBuf,stageBuf:c.prewarmStage,bytes:k})},g=c=>{c.inputTex?.destroy(),c.inputTex=null,c.texW=0,c.texH=0,w(c.pyramid),c.pyramid=null,B(c),c.dead=!1},m=(c,y,b)=>{if(c.inputTex&&c.texW===y&&c.texH===b)return c.inputTex;c.inputTex?.destroy();const k=e.createTexture({size:[y,b],format:"rgba8unorm",usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST|GPUTextureUsage.RENDER_ATTACHMENT});return c.inputTex=k,c.texW=y,c.texH=b,k},p=(c,y,b)=>{if(c.pyramid&&c.pyramid.targetW===y&&c.pyramid.targetH===b)return c.pyramid;w(c.pyramid),c.pyramid=null;const k=(G,V)=>e.createBuffer({size:Math.max(16,G),usage:V}),T=k(y*b*4,GPUBufferUsage.STORAGE),f=k(16,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST),P=[];let C=y,A=b;for(let G=0;G<Zr&&Math.min(C,A)>=Pn;G++){const V=C*A*4,L=[];for(let K=0;K<=We;K++)L.push(k(V,GPUBufferUsage.STORAGE));const z=[],H=[];for(let K=0;K<qe;K++)H.push(k(16,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST)),K>0&&z.push(k(V,GPUBufferUsage.STORAGE));const M=k(V,GPUBufferUsage.STORAGE),I=k(16,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST),E=[],W=[],ee=[],j=[],X=[],oe=[],te=[],se=[];for(let K=1;K<=We;K++){const ie=k(Qn*Qr,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),ue=k(16,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC),ke=k(48,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST),Se=k(16,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC),ve=k(et*vn,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),Ue=k(48,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST);E.push(ie),W.push(ue),ee.push(ke),j.push(Se),X.push(ve),oe.push(Ue),te.push(e.createBindGroup({layout:n.detectExtremaNms.layout,entries:[{binding:15,resource:{buffer:ke}},{binding:16,resource:{buffer:z[K-1]}},{binding:17,resource:{buffer:z[K]}},{binding:18,resource:{buffer:z[K+1]}},{binding:19,resource:{buffer:ue}},{binding:20,resource:{buffer:ie}}]})),se.push(e.createBindGroup({layout:n.assignOrientations.layout,entries:[{binding:21,resource:{buffer:Ue}},{binding:22,resource:{buffer:L[K]}},{binding:23,resource:{buffer:ie}},{binding:24,resource:{buffer:Se}},{binding:25,resource:{buffer:ve}}]}))}const Be=new Array(qe).fill(null),xe=new Array(qe).fill(null);let le=null;if(G===0)e.queue.writeBuffer(H[0],0,new Uint32Array([C,A,r.radius,0])),Be[0]=e.createBindGroup({layout:n.gaussBlurH.layout,entries:[{binding:4,resource:{buffer:H[0]}},{binding:5,resource:{buffer:T}},{binding:6,resource:{buffer:s}},{binding:7,resource:{buffer:M}}]}),xe[0]=e.createBindGroup({layout:n.gaussBlurV.layout,entries:[{binding:4,resource:{buffer:H[0]}},{binding:5,resource:{buffer:M}},{binding:6,resource:{buffer:s}},{binding:7,resource:{buffer:L[0]}},{binding:12,resource:{buffer:M}},{binding:14,resource:{buffer:z[0]}}]});else{const K=P[G-1];e.queue.writeBuffer(I,0,new Uint32Array([C,A,K.w,K.h])),le=e.createBindGroup({layout:n.downsample2x.layout,entries:[{binding:8,resource:{buffer:I}},{binding:9,resource:{buffer:K.gauss[We]}},{binding:10,resource:{buffer:L[0]}}]})}for(let K=1;K<qe;K++){const ie=K===qe-1?2:1,ue=K===5?L[0]:L[K-1],ke=K<=We?L[K]:K===4?L[0]:L[1];e.queue.writeBuffer(H[K],0,new Uint32Array([C,A,a[K-1].radius,ie])),Be[K]=e.createBindGroup({layout:n.gaussBlurH.layout,entries:[{binding:4,resource:{buffer:H[K]}},{binding:5,resource:{buffer:ue}},{binding:6,resource:{buffer:u[K-1]}},{binding:7,resource:{buffer:M}}]}),xe[K]=e.createBindGroup({layout:n.gaussBlurV.layout,entries:[{binding:4,resource:{buffer:H[K]}},{binding:5,resource:{buffer:M}},{binding:6,resource:{buffer:u[K-1]}},{binding:7,resource:{buffer:ke}},{binding:12,resource:{buffer:ue}},{binding:14,resource:{buffer:z[K-1]}}]})}P.push({w:C,h:A,octaveScale:1<<G,gauss:L,dogs:z,blurTmp:M,blurParams:H,downParam:I,candBufs:E,countBufs:W,extParams:ee,oriCountBufs:j,oriOutBufs:X,oriParams:oe,blurHBindGroups:Be,blurVBindGroups:xe,downBindGroup:le,extBindGroups:te,oriBindGroups:se}),C=Math.floor(C/2),A=Math.floor(A/2)}const q=P.length*We,_=k(q*16,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),O=k(q*16,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),R={targetW:y,targetH:b,baseLuma:T,rszParam:f,levels:P,countStage:_,oriCountStage:O};return c.pyramid=R,R};let h=!1,x=0,U=!1;const v=()=>{if(h&&x===0&&!U){U=!0,s.destroy();for(const c of u)c.destroy()}},F=Array.from({length:d},()=>({inputTex:null,texW:0,texH:0,pyramid:null,prewarmW:0,prewarmH:0,prewarmParam:null,prewarmOutBuf:null,prewarmStage:null,dead:!1})),N=[],Q=async()=>{if(h)return null;const c=F.pop();return c?(x++,c):await new Promise(y=>N.push(y))},$=c=>{if(h){x=Math.max(0,x-1),g(c),v();return}c.dead&&g(c);const y=N.shift();y?y(c):(x=Math.max(0,x-1),F.push(c))},Z=(c,y,b,k)=>{const T=c.levels,f=[];y.setPipeline(n.detectExtremaNms.pipeline);for(let P=0;P<T.length;P++){const C=T[P];for(let A=1;A<=We;A++){const q=A-1,_=C.countBufs[q],O=C.candBufs[q],R=C.extParams[q];e.queue.writeBuffer(_,0,l);const G=new ArrayBuffer(48),V=new Uint32Array(G),L=new Float32Array(G);V[0]=C.w,V[1]=C.h,V[2]=A,V[3]=P,L[4]=b/We,L[5]=k,V[6]=Qn,L[7]=En,L[8]=Ut,L[9]=C.octaveScale,e.queue.writeBuffer(R,0,G),y.setBindGroup(0,C.extBindGroups[q]),y.dispatchWorkgroups(Math.ceil(C.w/16),Math.ceil(C.h/16)),f.push({oct:P,scaleIdx:A,candBuf:O,countBuf:_})}}return f},Y=async(c,y)=>{const b=c.countStage;await b.mapAsync(GPUMapMode.READ,0,y.length*16);const k=new Uint32Array(b.getMappedRange(0,y.length*16));let T=0;const f=y.map((P,C)=>{const A=Math.min(Qn,k[C*4]);return T+=A,{...P,count:A}});return b.unmap(),{totalCands:T,perSlot:f}},ne=async(c,y,b)=>{const k=e.createCommandEncoder(),T=k.beginComputePass(),f=Z(c,T,y,b);T.end();for(let P=0;P<f.length;P++)k.copyBufferToBuffer(f[P].countBuf,0,c.countStage,P*16,4);return e.queue.submit([k.finish()]),Y(c,f)};return{async detect(c,y){if(h)return null;const b=await Q();if(!b)return null;if(h)return $(b),null;const k=performance.now(),T=c.width,f=c.height,P=e.limits?.maxTextureDimension2D??8192,C=e.limits?.maxStorageBufferBindingSize??128*1024*1024;if(T<Pn||f<Pn||T>P||f>P)return $(b),null;const{targetW:A,targetH:q,detectScale:_,scaleX:O,scaleY:R}=no(T,f,y.maxImageSize);if(A<Pn||q<Pn||A*q*4>C)return $(b),null;const G=y.contrastThreshold??.01,V=y.edgeThreshold??10,L=Math.min(1e4,Math.max(1,y.maxKeypoints??1e4)),z=Math.min(2,Math.max(1,y.maxOrientations??2)),H=Math.min(Math.floor(L*.4),Math.max(1500,Math.round(A*q*.0036))),M=[];let I=null,E=!1,W=0;const ee=()=>{typeof e.pushErrorScope=="function"&&(e.pushErrorScope("validation"),e.pushErrorScope("out-of-memory"),W=2)},j=async()=>{if(W===0)return null;W=0;const oe=e.popErrorScope(),te=e.popErrorScope(),[se,Be]=await Promise.all([oe.catch(()=>null),te.catch(()=>null)]);return se??Be??null},X=(oe,te)=>{const se=e.createBuffer({size:Math.max(16,oe),usage:te});return M.push(se),se};try{ee();const oe=m(b,T,f);e.queue.copyExternalImageToTexture({source:c},{texture:oe},[T,f]);const te=p(b,A,q),se=te.levels,Be=te.baseLuma,xe=te.rszParam;e.queue.writeBuffer(xe,0,new Uint32Array([A,q,T,f]));const le=e.createCommandEncoder(),K=le.beginComputePass();K.setPipeline(n.rgbaTexToLuma.pipeline),K.setBindGroup(0,e.createBindGroup({layout:n.rgbaTexToLuma.layout,entries:[{binding:0,resource:{buffer:xe}},{binding:1,resource:oe.createView()},{binding:2,resource:n.sampler},{binding:3,resource:{buffer:Be}}]})),K.dispatchWorkgroups(Math.ceil(A/16),Math.ceil(q/16));const ie=y.prewarmTarget,ue=ie?Math.round(ie.targetWidth):0,ke=ie?Math.round(ie.targetHeight):0,Se=ue>=2&&ke>=2&&ue*ke*4<=C;let ve=0,Ue=null,Me=null;if(Se){const D=S(b,ue,ke);ve=D.bytes,e.queue.writeBuffer(D.paramBuf,0,new Uint32Array([ue,ke,T,f])),Ue=D.outBuf,Me=D.stageBuf,K.setPipeline(n.rgbaTexToPrewarmRgba.pipeline),K.setBindGroup(0,e.createBindGroup({layout:n.rgbaTexToPrewarmRgba.layout,entries:[{binding:0,resource:{buffer:D.paramBuf}},{binding:1,resource:oe.createView()},{binding:2,resource:n.sampler},{binding:33,resource:{buffer:Ue}}]})),K.dispatchWorkgroups(Math.ceil(ue/16),Math.ceil(ke/16))}const Qe=(D,re)=>{const de=Math.ceil(D.w/16),we=Math.ceil(D.h/16);K.setPipeline(n.gaussBlurH.pipeline),K.setBindGroup(0,D.blurHBindGroups[re]),K.dispatchWorkgroups(de,we),K.setPipeline(n.gaussBlurV.pipeline),K.setBindGroup(0,D.blurVBindGroups[re]),K.dispatchWorkgroups(de,we)};for(let D=0;D<se.length;D++){const re=se[D];D===0?Qe(re,0):(K.setPipeline(n.downsample2x.pipeline),K.setBindGroup(0,re.downBindGroup),K.dispatchWorkgroups(Math.ceil(re.w/16),Math.ceil(re.h/16)));for(let de=1;de<qe;de++)Qe(re,de)}const en=Z(te,K,G,V);K.end();for(let D=0;D<en.length;D++)le.copyBufferToBuffer(en[D].countBuf,0,te.countStage,D*16,4);Se&&Ue&&Me&&le.copyBufferToBuffer(Ue,0,Me,0,ve),e.queue.submit([le.finish()]);const qn=j();let bn,De=null;if(Se&&Me){const D=Me.mapAsync(GPUMapMode.READ,0,ve).then(()=>{const re=new Uint8Array(new ArrayBuffer(ve));return re.set(new Uint8Array(Me.getMappedRange(0,ve))),Me.unmap(),re}).catch(()=>{});[De,bn]=await Promise.all([Y(te,en).catch(()=>null),D])}else De=await Y(te,en).catch(()=>null);const J=await qn;if(J||!De)return b.dead=!0,J&&console.warn?.("[gpuSift] pass1 GPU error:",J.message),null;if(h)return null;const fe=bn?{prewarmRgba:bn,prewarmWidth:ue,prewarmHeight:ke}:{};if(y.faintRetry!==!1&&De.totalCands<H){ee();const D=ne(te,G*.5,V).catch(()=>null),re=j(),[de,we]=await Promise.all([D,re]);if(we||!de)return b.dead=!0,we&&console.warn?.("[gpuSift] faint-retry GPU error:",we.message),null;if(De=de,h)return null}ee();const pe=[],be=e.createCommandEncoder(),ge=be.beginComputePass();ge.setPipeline(n.assignOrientations.pipeline);for(const D of De.perSlot){if(D.count===0)continue;const re=se[D.oct],de=D.scaleIdx-1,we=re.oriCountBufs[de],Re=re.oriOutBufs[de],Xe=re.oriParams[de];e.queue.writeBuffer(we,0,l);const Ve=new ArrayBuffer(48),Ie=new Uint32Array(Ve),Le=new Float32Array(Ve);Ie[0]=re.w,Ie[1]=re.h,Ie[2]=D.count,Ie[3]=et,Ie[4]=D.oct,Ie[5]=D.scaleIdx,Ie[6]=z,Le[7]=re.octaveScale,Le[8]=A,Le[9]=q,e.queue.writeBuffer(Xe,0,Ve),ge.setBindGroup(0,re.oriBindGroups[de]),ge.dispatchWorkgroups(D.count),pe.push({oct:D.oct,scaleIdx:D.scaleIdx,outBuf:Re,countBuf:we})}if(ge.end(),pe.length===0){const D=e.createBuffer({size:16,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC});return await j()?(D.destroy(),b.dead=!0,null):{width:T,height:f,detectScale:_,count:0,xyScaleRespAngle:new Float32Array(0),rgb:new Uint8Array(0),descriptorsU8:new Uint8Array(0),descU32Buf:D,...fe,ms:performance.now()-k}}const ae=te.oriCountStage;for(let D=0;D<pe.length;D++)be.copyBufferToBuffer(pe[D].countBuf,0,ae,D*16,4);e.queue.submit([be.finish()]);const Te=j(),wn=await ae.mapAsync(GPUMapMode.READ,0,pe.length*16).then(()=>!0).catch(()=>!1),sn=await Te;if(sn||!wn)return wn&&ae.unmap(),b.dead=!0,sn&&console.warn?.("[gpuSift] orientation GPU error:",sn.message),null;const or=new Uint32Array(ae.getMappedRange(0,pe.length*16)),Kn=pe.map((D,re)=>Math.min(et,or[re*4]));if(ae.unmap(),h)return null;const ze=Kn.reduce((D,re)=>D+re,0);if(ze===0){const D=e.createBuffer({size:16,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC});return{width:T,height:f,detectScale:_,count:0,xyScaleRespAngle:new Float32Array(0),rgb:new Uint8Array(0),descriptorsU8:new Uint8Array(0),descU32Buf:D,...fe,ms:performance.now()-k}}ee();const ar=Math.max(16,ze*vn),hn=X(ar,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),it=e.createCommandEncoder(),sr=new Int32Array(pe.length);let Wn=0;for(let D=0;D<pe.length;D++){const re=Kn[D];if(sr[D]=Wn,re===0)continue;const de=re*vn;it.copyBufferToBuffer(pe[D].outBuf,0,hn,Wn,de),Wn+=de}e.queue.submit([it.finish()]);const ur=j(),ct=await hn.mapAsync(GPUMapMode.READ,0,ze*vn).then(()=>!0).catch(()=>!1);if(await ur||!ct)return ct&&hn.unmap(),b.dead=!0,null;const Ae=new Float32Array(ze*8);if(Ae.set(new Float32Array(hn.getMappedRange(0,ze*vn))),hn.unmap(),h)return null;const lt=new Int32Array(ze);let Yn=0;for(let D=0;D<pe.length;D++){const re=Kn[D];re!==0&&(lt.fill(D,Yn,Yn+re),Yn+=re)}const Hn=new Int32Array(ze);for(let D=0;D<ze;D++)Hn[D]=D;Hn.sort((D,re)=>{const de=D*8,we=re*8,Re=Ae[we+3]-Ae[de+3];if(Re!==0)return Re;const Xe=Ae[de+4]-Ae[we+4];if(Xe!==0)return Xe;const Ve=Ae[de+5]-Ae[we+5];if(Ve!==0)return Ve;const Ie=Ae[de+6]-Ae[we+6];return Ie!==0?Ie:Ae[de+7]-Ae[we+7]});const Ce=Math.min(ze,L),jn=new Map;for(let D=0;D<Ce;D++){const re=Hn[D],de=lt[re];let we=jn.get(de);we||(we=[],jn.set(de,we)),we.push(re)}ee();const ir=Math.max(16,Ce*cn);I=e.createBuffer({size:ir,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST});const un=new Float32Array(Ce*At),Cn=new Float32Array(Ce*2),cr=Math.sqrt(O*R),Un=e.createCommandEncoder(),nn=Un.beginComputePass();nn.setPipeline(n.extractRootSiftU8.pipeline);let Xn=0;for(const[D,re]of jn){const de=pe[D],we=se[de.oct],Re=re.length,Xe=new Float32Array(Re*8);for(let Le=0;Le<Re;Le++){const tn=re[Le]*8;Xe.set(Ae.subarray(tn,tn+8),Le*8);const Zn=Xn+Le,Sn=Zn*At,bt=Tt(Ae[tn+4],O),wt=Tt(Ae[tn+5],R);un[Sn]=bt,un[Sn+1]=wt,un[Sn+2]=Ae[tn+6]/cr,un[Sn+3]=Ae[tn+3],un[Sn+4]=Ae[tn+7],Cn[Zn*2]=bt,Cn[Zn*2+1]=wt}const Ve=X(Xe.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST);e.queue.writeBuffer(Ve,0,Xe);const Ie=X(32,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST);e.queue.writeBuffer(Ie,0,new Uint32Array([we.w,we.h,Re,de.oct,de.scaleIdx,Xn,0,0])),nn.setBindGroup(0,e.createBindGroup({layout:n.extractRootSiftU8.layout,entries:[{binding:26,resource:{buffer:Ie}},{binding:27,resource:{buffer:we.gauss[de.scaleIdx]}},{binding:28,resource:{buffer:Ve}},{binding:29,resource:{buffer:I}}]})),nn.dispatchWorkgroups(Re),Xn+=Re}const ft=X(16,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST);e.queue.writeBuffer(ft,0,new Uint32Array([Ce,T,f,0]));const dt=X(Cn.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST);e.queue.writeBuffer(dt,0,Cn);const Bn=Ce*4,pt=X(Bn,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),xn=X(Bn,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST);nn.setPipeline(n.sampleKeypointRgb.pipeline),nn.setBindGroup(0,e.createBindGroup({layout:n.sampleKeypointRgb.layout,entries:[{binding:30,resource:{buffer:ft}},{binding:1,resource:oe.createView()},{binding:2,resource:n.sampler},{binding:31,resource:{buffer:dt}},{binding:32,resource:{buffer:pt}}]})),nn.dispatchWorkgroups(Math.ceil(Ce/64)),nn.end(),Un.copyBufferToBuffer(pt,0,xn,0,Bn);const kn=X(Ce*cn,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST);Un.copyBufferToBuffer(I,0,kn,0,Ce*cn),e.queue.submit([Un.finish()]);const lr=j(),[gt,mt]=await Promise.all([kn.mapAsync(GPUMapMode.READ,0,Ce*cn).then(()=>!0).catch(()=>!1),xn.mapAsync(GPUMapMode.READ,0,Bn).then(()=>!0).catch(()=>!1)]),$n=await lr;if($n||!gt||!mt)return gt&&kn.unmap(),mt&&xn.unmap(),b.dead=!0,$n&&console.warn?.("[gpuSift] descriptor GPU error:",$n.message),null;const yt=new Uint8Array(Ce*cn);yt.set(new Uint8Array(kn.getMappedRange(0,Ce*cn))),kn.unmap();const fr=new Uint32Array(xn.getMappedRange(0,Bn)),In=new Uint8Array(Ce*3);for(let D=0;D<Ce;D++){const re=fr[D];In[D*3]=re&255,In[D*3+1]=re>>>8&255,In[D*3+2]=re>>>16&255}return xn.unmap(),E=!0,{width:T,height:f,detectScale:_,count:Ce,xyScaleRespAngle:un,rgb:In,descriptorsU8:yt,descU32Buf:I,...fe,ms:performance.now()-k}}catch(oe){return b.dead=!0,console.warn?.("[gpuSift] detection failed:",oe),null}finally{W>0&&await j(),E||I?.destroy();for(const oe of M)oe.destroy();$(b)}},dispose(){if(!h){for(h=!0;N.length>0;)N.shift()(null);for(;F.length>0;)g(F.pop());v()}}}}var ro=`// WebGPU VLAD encoding (packed u8 RootSIFT descriptors) and top-K cosine similarity.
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
`;const rt=4e3,oo=8;function ao(e=1){let n=e>>>0;return()=>{n=n+1831565813>>>0;let t=n;return t=Math.imul(t^t>>>15,t|1),t^=t+Math.imul(t^t>>>7,t|61),((t^t>>>14)>>>0)/4294967296}}function so(e,n,t,o=1){const r=n>0?Math.floor(e.length/n):0,a=Math.max(1,Math.min(t,r)),i=new Float32Array(a*n);if(r===0)return{codebook:i,words:0,sampleCount:0};const s=ao(o),u=new Float64Array(r),l=new Float64Array(r),d=n&-4;for(let g=0;g<r;g++){const m=g*n;let p=0,h=0,x=0,U=0,v=0;for(;v<d;v+=4){const N=e[m+v],Q=e[m+v+1],$=e[m+v+2],Z=e[m+v+3];p+=N*N,h+=Q*Q,x+=$*$,U+=Z*Z}let F=p+h+(x+U);for(;v<n;v++){const N=e[m+v];F+=N*N}l[g]=F}const w=Math.min(r-1,Math.floor(s()*r)),B=w*n;for(let g=0;g<n;g++)i[g]=e[B+g];const S=l[w];for(let g=0;g<r;g++){const m=g*n;let p=0,h=0,x=0,U=0,v=0;for(;v<d;v+=4)p+=e[m+v]*i[v],h+=e[m+v+1]*i[v+1],x+=e[m+v+2]*i[v+2],U+=e[m+v+3]*i[v+3];let F=p+h+(x+U);for(;v<n;v++)F+=e[m+v]*i[v];const N=l[g]+S-2*F;u[g]=N>0?N:0}for(let g=1;g<a;g++){let m=0;for(let v=0;v<r;v++)m+=u[v];let p=r-1;if(m>0){let v=s()*m;for(let F=0;F<r;F++)if(v-=u[F],v<=0){p=F;break}}else p=Math.min(r-1,Math.floor(s()*r));const h=p*n,x=g*n;for(let v=0;v<n;v++)i[x+v]=e[h+v];const U=l[p];for(let v=0;v<r;v++){const F=v*n;let N=0,Q=0,$=0,Z=0,Y=0;for(;Y<d;Y+=4)N+=e[F+Y]*i[x+Y],Q+=e[F+Y+1]*i[x+Y+1],$+=e[F+Y+2]*i[x+Y+2],Z+=e[F+Y+3]*i[x+Y+3];let ne=N+Q+($+Z);for(;Y<n;Y++)ne+=e[F+Y]*i[x+Y];const c=l[v]+U-2*ne,y=c>0?c:0;y<u[v]&&(u[v]=y)}}return{codebook:i,words:a,sampleCount:r}}function Gn(e,n,t,o=-1){const r=t*n,a=new Float32Array(r);for(let s=0;s<r;s++)a[s]=e[s]*Dt;const i=new Float64Array(t);for(let s=0;s<t;s++){const u=s*n;let l=0;for(let d=0;d<n;d++){const w=a[u+d];l+=w*w}i[s]=l}return{id:o,codebook:e,dim:n,words:t,cbScaled:a,norms:i}}function Mt(e,n,t,o,r){const a=n>0?Math.floor(e.length/n):0,i=o*n;if(a===0||o===0||n<=0)return new Float32Array(i);const s=r&&r.dim===n&&r.words===o?r:Gn(t,n,o),{cbScaled:u,norms:l}=s,d=new Float64Array(i),w=Math.min(a,rt),B=a/w,S=n&-4;for(let p=0;p<w;p++){const x=(w===a?p:Math.min(a-1,Math.floor(p*B)))*n;let U=0,v=1/0;for(let N=0;N<o;N++){const Q=N*n;let $=0,Z=0,Y=0,ne=0,c=0;for(;c<S;c+=4)$+=e[x+c]*u[Q+c],Z+=e[x+c+1]*u[Q+c+1],Y+=e[x+c+2]*u[Q+c+2],ne+=e[x+c+3]*u[Q+c+3];let y=$+Z+(Y+ne);for(;c<n;c++)y+=e[x+c]*u[Q+c];const b=l[N]-2*y;b<v&&(v=b,U=N)}const F=U*n;for(let N=0;N<n;N++)d[F+N]+=e[x+N]-u[F+N]}const g=new Float32Array(i);let m=0;for(let p=0;p<o;p++){const h=p*n;let x=0;for(let v=0;v<n;v++)x+=d[h+v]*d[h+v];if(!(x>0))continue;const U=1/Math.sqrt(x);for(let v=0;v<n;v++){const F=d[h+v]*U,N=Math.sign(F)*Math.sqrt(Math.abs(F));g[h+v]=N,m+=N*N}}if(m>0){const p=1/Math.sqrt(m);for(let h=0;h<i;h++)g[h]*=p}return g}function uo(e,n,t,o){const r=Math.max(0,Math.floor(o)),a=t>0?Math.min(Math.max(0,Math.floor(n)),Math.floor(e.length/t)):0;if(a===0||r===0)return{index:new Int32Array(0),score:new Float32Array(0),k:r};const i=a*r,s=new Int32Array(i).fill(-1),u=new Float32Array(i).fill(NaN);if(a===1)return{index:s,score:u,k:r};const l=new Int32Array(i),d=new Float64Array(i),w=new Int32Array(a),B=(g,m,p)=>{const h=w[g],x=g*r;if(h===r&&!(p>d[x+r-1]))return;let U=h<r?h:r-1;for(h<r&&(w[g]=h+1);U>0&&d[x+U-1]<p;)d[x+U]=d[x+U-1],l[x+U]=l[x+U-1],U--;d[x+U]=p,l[x+U]=m},S=t&-4;for(let g=0;g<a;g++){const m=g*t;for(let p=g+1;p<a;p++){const h=p*t;let x=0,U=0,v=0,F=0,N=0;for(;N<S;N+=4)x+=e[m+N]*e[h+N],U+=e[m+N+1]*e[h+N+1],v+=e[m+N+2]*e[h+N+2],F+=e[m+N+3]*e[h+N+3];let Q=x+U+(v+F);for(;N<t;N++)Q+=e[m+N]*e[h+N];B(g,p,Q),B(p,g,Q)}}for(let g=0;g<a;g++){const m=g*r,p=w[g];for(let h=0;h<p;h++)s[m+h]=l[m+h],u[m+h]=d[m+h]}return{index:s,score:u,k:r}}const io=64,co=65536,me=16,nt=64*1024*1024,tt=64,lo=1024;function fo(e,n){const t=new Uint32Array(e.buffer,e.byteOffset,n);let o=2166136261;for(let r=0;r<n;r++)o^=t[r],o=Math.imul(o,16777619)>>>0;return{fp:o,view:t}}function po(e,n){if(e.length!==n.length)return!1;for(let t=0;t<e.length;t++)if(e[t]!==n[t])return!1;return!0}function go(e,n,t){const o=n*t,r=new Int32Array(o).fill(-1),a=new Float32Array(o).fill(NaN),i=new Int32Array(t),s=new Float64Array(t);for(let u=0;u<n;u++){const l=u*n;let d=0;for(let B=0;B<n;B++){if(B===u)continue;const S=e[l+B],g=Number.isFinite(S)?S:0;if(d===t&&!(g>s[t-1]))continue;let m=d<t?d:t-1;for(d<t&&d++;m>0&&s[m-1]<g;)s[m]=s[m-1],i[m]=i[m-1],m--;s[m]=g,i[m]=B}const w=u*t;for(let B=0;B<d;B++)r[w+B]=i[B],a[w+B]=s[B]}return{index:r,score:a,k:t}}function Et(e,n){return Math.ceil(e/n)*n}function mo(e,n){if(e<=0||n<=0)return{index:new Int32Array(0),score:new Float32Array(0),k:n};const t=e*n;return{index:new Int32Array(t).fill(-1),score:new Float32Array(t).fill(NaN),k:n}}function yo(e){if(!e||typeof e.createShaderModule!="function"||typeof e.createComputePipeline!="function"||typeof e.createBuffer!="function")return null;const n=e.limits;if(typeof n?.maxComputeWorkgroupStorageSize=="number"&&n.maxComputeWorkgroupStorageSize<lo)return null;const t=typeof e.pushErrorScope=="function"&&typeof e.popErrorScope=="function";t&&(e.pushErrorScope("out-of-memory"),e.pushErrorScope("validation"));let o,r,a,i,s,u;try{const c=e.createShaderModule({code:ro});o=e.createComputePipeline({layout:"auto",compute:{module:c,entryPoint:"assignAndAccumVlad"}}),r=e.createComputePipeline({layout:"auto",compute:{module:c,entryPoint:"normalizeVlad"}}),a=e.createComputePipeline({layout:"auto",compute:{module:c,entryPoint:"topKCosine"}}),i=e.createComputePipeline({layout:"auto",compute:{module:c,entryPoint:"computeSimSymmetric"}}),s=e.createComputePipeline({layout:"auto",compute:{module:c,entryPoint:"kmeansAssignAccum"}}),u=e.createComputePipeline({layout:"auto",compute:{module:c,entryPoint:"kmeansUpdateCentroids"}})}catch{return t&&(e.popErrorScope().catch(()=>null),e.popErrorScope().catch(()=>null)),null}const l=t?Promise.all([e.popErrorScope().catch(()=>null),e.popErrorScope().catch(()=>null)]).then(([c,y])=>!!(c||y)):Promise.resolve(!1),d=Math.min(n?.maxStorageBufferBindingSize??nt,n?.maxBufferSize??nt),w=n?.maxComputeWorkgroupsPerDimension??65535,B=Math.max(me,Math.min(nt,d)),S=Math.max(256,n?.minStorageBufferOffsetAlignment??256);let g=!1,m=Promise.resolve(),p=null;const h=c=>{const y=m.then(async()=>{if(g)throw new Error("GpuVladRunner has been disposed.");return await l,c()});return m=y.then(()=>{},()=>{}),y},x=()=>{p&&(p.cbBuf.destroy(),p.normBuf.destroy(),p=null)},U=(c,y,b)=>{const k=b*y,{fp:T,view:f}=fo(c,k);if(p&&p.fp===T&&p.dim===y&&p.words===b&&po(p.cbU32,f))return p;x();const P=Gn(c,y,b),C=new Float32Array(b);for(let _=0;_<b;_++)C[_]=P.norms[_];const A=e.createBuffer({size:Math.max(me,P.cbScaled.byteLength),usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST}),q=e.createBuffer({size:Math.max(me,C.byteLength),usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST});return e.queue.writeBuffer(A,0,P.cbScaled.buffer,P.cbScaled.byteOffset,P.cbScaled.byteLength),e.queue.writeBuffer(q,0,C.buffer,C.byteOffset,C.byteLength),p={fp:T,cbU32:f.slice(),dim:y,words:b,cbBuf:A,normBuf:q},p},v=(c,y,b,k)=>{const T=Math.max(0,k*b),f=new Float32Array(c.length*T);if(T===0||c.length===0)return f;const P=Gn(y,b,k);for(let C=0;C<c.length;C++){const A=Mt(c[C],b,y,k,P);f.set(A,C*T)}return f},F=async(c,y,b,k,T)=>{const f=c.length,P=b>>>2,C=k*b;let A=0,q=0;const _=new Uint32Array(f*4);for(let I=0;I<f;I++){const E=c[I],W=E.totalRows*b;_[I*4+0]=A>>>2,_[I*4+1]=E.totalRows,_[I*4+2]=E.useRows,_[I*4+3]=0,A+=W,E.useRows>q&&(q=E.useRows)}const O=f*C*4;if(q===0)return;const R=GPUBufferUsage,G=e.createBuffer({size:16,usage:R.UNIFORM|R.COPY_DST}),V=e.createBuffer({size:Math.max(me,_.byteLength),usage:R.STORAGE|R.COPY_DST}),L=e.createBuffer({size:Math.max(me,A),usage:R.STORAGE|R.COPY_DST}),z=e.createBuffer({size:Math.max(me,O),usage:R.STORAGE|R.COPY_DST}),H=e.createBuffer({size:Math.max(me,O),usage:R.STORAGE|R.COPY_SRC}),M=e.createBuffer({size:Math.max(me,O),usage:R.COPY_DST|R.MAP_READ});try{const I=new Uint32Array([f,P,k,0]);e.queue.writeBuffer(G,0,I),e.queue.writeBuffer(V,0,_);let E=0;for(let oe=0;oe<f;oe++){const te=c[oe],se=te.totalRows*b;se>0&&(e.queue.writeBuffer(L,E,te.desc.buffer,te.desc.byteOffset,se),E+=se)}const W=e.createBindGroup({layout:o.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:G}},{binding:1,resource:{buffer:V}},{binding:2,resource:{buffer:L}},{binding:3,resource:{buffer:y.cbBuf}},{binding:4,resource:{buffer:y.normBuf}},{binding:5,resource:{buffer:z}}]}),ee=e.createBindGroup({layout:r.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:G}},{binding:6,resource:{buffer:z}},{binding:7,resource:{buffer:H}}]}),j=e.createCommandEncoder();j.clearBuffer(z,0,O);const X=j.beginComputePass();X.setPipeline(o),X.setBindGroup(0,W),X.dispatchWorkgroups(Math.ceil(q/tt),f,1),X.setPipeline(r),X.setBindGroup(0,ee),X.dispatchWorkgroups(f,1,1),X.end(),j.copyBufferToBuffer(H,0,M,0,O),e.queue.submit([j.finish()]),await M.mapAsync(GPUMapMode.READ,0,O);try{const oe=new Float32Array(M.getMappedRange(0,O));for(let te=0;te<f;te++){const se=te*C;T.set(oe.subarray(se,se+C),c[te].index*C)}}finally{M.unmap()}}finally{G.destroy(),V.destroy(),L.destroy(),z.destroy(),H.destroy(),M.destroy()}},N=async(c,y,b,k)=>{if(g)throw new Error("GpuVladRunner has been disposed.");const T=Math.max(0,k*b),f=new Float32Array(c.length*T);if(c.length===0||T===0)return f;const P=k*b*4,C=k*4;if(await l||b<=0||(b&3)!==0||k<=0||y.length<k*b||P>d||C>d||T*4>d)return v(c,y,b,k);const A=U(y,b,k),q=Math.max(1,Math.floor(B/(T*4))),_=Math.min(q,w);let O=[],R=0;const G=[],V=async()=>{if(O.length===0)return;const L=O;O=[],R=0,await F(L,A,b,k,f)};for(let L=0;L<c.length;L++){const z=c[L],H=Math.floor(z.length/b),M=Math.min(H,rt),I=H*b;if(I>B){G.push({index:L,desc:z,totalRows:H,useRows:M});continue}O.length>0&&(O.length>=_||R+I>B)&&await V(),O.push({index:L,desc:z,totalRows:H,useRows:M}),R+=I}if(await V(),G.length>0){const L=Gn(y,b,k);for(const z of G){const H=Mt(z.desc,b,y,k,L);f.set(H,z.index*T)}}return f},Q=async(c,y,b,k,T,f,P)=>{const C=GPUBufferUsage,A=c.length,q=A*S,_=A*f,O=e.createBuffer({size:Math.max(me,q),usage:C.STORAGE|C.COPY_DST}),R=e.createBuffer({size:Math.max(me,_),usage:C.STORAGE|C.COPY_DST}),G=e.createBuffer({size:Math.max(me,_),usage:C.STORAGE|C.COPY_SRC}),V=e.createBuffer({size:Math.max(me,_),usage:C.COPY_DST|C.MAP_READ});try{const L=new Uint32Array(q>>>2),z=S>>>2;for(let I=0;I<A;I++){const E=I*z;L[E+0]=0,L[E+1]=c[I].totalRows,L[E+2]=c[I].useRows,L[E+3]=0}e.queue.writeBuffer(O,0,L);const H=e.createCommandEncoder();H.clearBuffer(R,0,_);const M=H.beginComputePass();M.setPipeline(o);for(let I=0;I<A;I++){const E=c[I],W=e.createBindGroup({layout:o.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:y}},{binding:1,resource:{buffer:O,offset:I*S,size:16}},{binding:2,resource:{buffer:E.descBuf}},{binding:3,resource:{buffer:b.cbBuf}},{binding:4,resource:{buffer:b.normBuf}},{binding:5,resource:{buffer:R,offset:I*f,size:T}}]});M.setBindGroup(0,W),M.dispatchWorkgroups(Math.ceil(E.useRows/tt),1,1)}M.setPipeline(r);for(let I=0;I<A;I++){const E=e.createBindGroup({layout:r.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:y}},{binding:6,resource:{buffer:R,offset:I*f,size:T}},{binding:7,resource:{buffer:G,offset:I*f,size:T}}]});M.setBindGroup(0,E),M.dispatchWorkgroups(1,1,1)}M.end(),H.copyBufferToBuffer(G,0,V,0,_),e.queue.submit([H.finish()]),await V.mapAsync(GPUMapMode.READ,0,_);try{const I=new Float32Array(V.getMappedRange(0,_)),E=f>>>2;for(let W=0;W<A;W++){const ee=W*E;P[c[W].index]=I.slice(ee,ee+k)}}finally{V.unmap()}}finally{O.destroy(),R.destroy(),G.destroy(),V.destroy()}},$=async(c,y,b,k)=>{if(g)throw new Error("GpuVladRunner has been disposed.");const T=new Array(c.length).fill(null);if(c.length===0)return T;const f=Math.max(0,k*b),P=f*4,C=k*b*4,A=k*4;if(await l||b<=0||(b&3)!==0||k<=0||f===0||y.length<f||C>d||A>d||P>d)return T;const q=[];for(let z=0;z<c.length;z++){const H=c[z];if(!H||!H.isU8||!H.descBuf)continue;const M=Math.floor(H.count);M<=0||M*b>d||q.push({index:z,descBuf:H.descBuf,totalRows:M,useRows:Math.min(M,rt)})}if(q.length===0)return T;const _=U(y,b,k),O=b>>>2,R=Et(Math.max(me,P),S),G=Math.max(1,Math.floor(B/R)),V=Math.min(G,w),L=e.createBuffer({size:16,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});try{e.queue.writeBuffer(L,0,new Uint32Array([1,O,k,0]));for(let z=0;z<q.length;z+=V){const H=q.slice(z,z+V);await Q(H,L,_,f,P,R,T)}}finally{L.destroy()}return T},Z=async(c,y,b,k)=>{if(g)throw new Error("GpuVladRunner has been disposed.");const T=Math.max(0,Math.floor(k)),f=b>0?Math.min(Math.max(0,Math.floor(y)),Math.floor(c.length/b)):0;if(f===0||T===0||f===1)return mo(f,T);const P=f*b*4,C=f*f*4,A=Math.ceil(f/16);if(!await l&&(b&3)===0&&P<=d&&C<=d&&C<=B&&A<=w){const E=b>>>2,W=GPUBufferUsage,ee=e.createBuffer({size:16,usage:W.UNIFORM|W.COPY_DST}),j=e.createBuffer({size:Math.max(me,P),usage:W.STORAGE|W.COPY_DST}),X=e.createBuffer({size:Math.max(me,C),usage:W.STORAGE|W.COPY_SRC}),oe=e.createBuffer({size:Math.max(me,C),usage:W.COPY_DST|W.MAP_READ});try{e.queue.writeBuffer(ee,0,new Uint32Array([f,E,0,0])),e.queue.writeBuffer(j,0,c.buffer,c.byteOffset,P);const te=e.createBindGroup({layout:i.getBindGroupLayout(0),entries:[{binding:9,resource:{buffer:j}},{binding:18,resource:{buffer:ee}},{binding:19,resource:{buffer:X}}]}),se=e.createCommandEncoder(),Be=se.beginComputePass();Be.setPipeline(i),Be.setBindGroup(0,te),Be.dispatchWorkgroups(A,A,1),Be.end(),se.copyBufferToBuffer(X,0,oe,0,C),e.queue.submit([se.finish()]),await oe.mapAsync(GPUMapMode.READ,0,C);let xe;try{xe=new Float32Array(oe.getMappedRange(0,C).slice(0))}finally{oe.unmap()}const le=go(xe,f,Math.min(T,f-1));if(le.k===T)return{...le,similarity:xe};const K=new Int32Array(f*T).fill(-1),ie=new Float32Array(f*T).fill(NaN);for(let ue=0;ue<f;ue++)K.set(le.index.subarray(ue*le.k,(ue+1)*le.k),ue*T),ie.set(le.score.subarray(ue*le.k,(ue+1)*le.k),ue*T);return{index:K,score:ie,k:T,similarity:xe}}finally{ee.destroy(),j.destroy(),X.destroy(),oe.destroy()}}const _=Et(f*T*4,4),O=f;if(await l||T>io||(b&3)!==0||P>d||_>d||O>w)return uo(c,f,b,T);const R=b>>>2,G=GPUBufferUsage,V=e.createBuffer({size:16,usage:G.UNIFORM|G.COPY_DST}),L=e.createBuffer({size:Math.max(me,P),usage:G.STORAGE|G.COPY_DST}),z=e.createBuffer({size:Math.max(me,_),usage:G.STORAGE|G.COPY_SRC}),H=e.createBuffer({size:Math.max(me,_),usage:G.STORAGE|G.COPY_SRC}),M=e.createBuffer({size:Math.max(me,_),usage:G.COPY_DST|G.MAP_READ}),I=e.createBuffer({size:Math.max(me,_),usage:G.COPY_DST|G.MAP_READ});try{const E=new Uint32Array([f,R,T,0]);e.queue.writeBuffer(V,0,E),e.queue.writeBuffer(L,0,c.buffer,c.byteOffset,P);const W=e.createBindGroup({layout:a.getBindGroupLayout(0),entries:[{binding:8,resource:{buffer:V}},{binding:9,resource:{buffer:L}},{binding:10,resource:{buffer:z}},{binding:11,resource:{buffer:H}}]}),ee=e.createCommandEncoder(),j=ee.beginComputePass();j.setPipeline(a),j.setBindGroup(0,W),j.dispatchWorkgroups(O,1,1),j.end(),ee.copyBufferToBuffer(z,0,M,0,_),ee.copyBufferToBuffer(H,0,I,0,_),e.queue.submit([ee.finish()]),await Promise.all([M.mapAsync(GPUMapMode.READ,0,_),I.mapAsync(GPUMapMode.READ,0,_)]);const X=f*T;let oe,te;try{oe=new Int32Array(new Int32Array(M.getMappedRange(0,_)).subarray(0,X)),te=new Float32Array(new Float32Array(I.getMappedRange(0,_)).subarray(0,X))}finally{M.unmap(),I.unmap()}return{index:oe,score:te,k:T}}finally{V.destroy(),L.destroy(),z.destroy(),H.destroy(),M.destroy(),I.destroy()}},Y=(c,y,b,k,T,f,P)=>{let C=0,A=-1;const q=b&-4;for(let _=0;_<y;_++){if(P.has(_))continue;const O=_*b;let R=1/0;for(let G=0;G<T;G++){if(f.has(G))continue;const V=G*b;let L=0,z=0,H=0,M=0,I=0;for(;I<q;I+=4){const W=c[O+I]-k[V+I],ee=c[O+I+1]-k[V+I+1],j=c[O+I+2]-k[V+I+2],X=c[O+I+3]-k[V+I+3];L+=W*W,z+=ee*ee,H+=j*j,M+=X*X}let E=L+z+(H+M);for(;I<b;I++){const W=c[O+I]-k[V+I];E+=W*W}E<R&&(R=E)}R>A&&(A=R,C=_)}return C},ne=async(c,y,b,k=oo,T=1)=>{if(g)throw new Error("GpuVladRunner has been disposed.");const f=y>0?Math.floor(c.length/y):0,P=Math.floor(b);if(await l||y<=0||(y&3)!==0||P<1||f<P||f>co)return null;const C=f*y*4,A=P*y*4,q=P*4,_=A,O=q,R=A+O,G=Math.ceil(f/tt);if(C>d||A>d||q>d||G>w||P>w)return null;const{codebook:V}=so(c,y,P,T);if(k<=0)return{codebook:V,words:P,iterations:0};const L=y>>>2,z=P*y,H=new Float32Array(P);for(let se=0;se<P;se++){const Be=se*y;let xe=0;for(let le=0;le<y;le++){const K=V[Be+le];xe+=K*K}H[se]=xe}const M=GPUBufferUsage,I=e.createBuffer({size:16,usage:M.UNIFORM|M.COPY_DST}),E=e.createBuffer({size:Math.max(me,C),usage:M.STORAGE|M.COPY_DST}),W=e.createBuffer({size:Math.max(me,A),usage:M.STORAGE|M.COPY_DST|M.COPY_SRC}),ee=e.createBuffer({size:Math.max(me,q),usage:M.STORAGE|M.COPY_DST}),j=e.createBuffer({size:Math.max(me,_),usage:M.STORAGE|M.COPY_DST}),X=e.createBuffer({size:Math.max(me,O),usage:M.STORAGE|M.COPY_DST|M.COPY_SRC}),oe=e.createBuffer({size:Math.max(me,R),usage:M.COPY_DST|M.MAP_READ});let te=0;try{const se=new Uint32Array([f,L,P,0]);e.queue.writeBuffer(I,0,se),e.queue.writeBuffer(E,0,c.buffer,c.byteOffset,C),e.queue.writeBuffer(W,0,V.buffer,V.byteOffset,A),e.queue.writeBuffer(ee,0,H.buffer,H.byteOffset,q);const Be=e.createBindGroup({layout:s.getBindGroupLayout(0),entries:[{binding:12,resource:{buffer:I}},{binding:13,resource:{buffer:E}},{binding:14,resource:{buffer:W}},{binding:15,resource:{buffer:ee}},{binding:16,resource:{buffer:j}},{binding:17,resource:{buffer:X}}]}),xe=e.createBindGroup({layout:u.getBindGroupLayout(0),entries:[{binding:12,resource:{buffer:I}},{binding:20,resource:{buffer:j}},{binding:21,resource:{buffer:X}},{binding:22,resource:{buffer:W}},{binding:23,resource:{buffer:ee}}]}),le=e.createCommandEncoder();for(;te<k;te++){le.clearBuffer(j,0,_),le.clearBuffer(X,0,O);const ie=le.beginComputePass();ie.setPipeline(s),ie.setBindGroup(0,Be),ie.dispatchWorkgroups(G,1,1),ie.setPipeline(u),ie.setBindGroup(0,xe),ie.dispatchWorkgroups(P,1,1),ie.end()}le.copyBufferToBuffer(W,0,oe,0,A),le.copyBufferToBuffer(X,0,oe,A,O),e.queue.submit([le.finish()]),await oe.mapAsync(GPUMapMode.READ,0,R);const K=[];try{const ie=oe.getMappedRange(0,R),ue=new Float32Array(ie,0,z),ke=new Uint32Array(ie,A,P);V.set(ue);for(let Se=0;Se<P;Se++)ke[Se]===0&&K.push(Se)}finally{oe.unmap()}if(K.length>0){const ie=new Set(K),ue=new Set;for(const ke of K){const Se=Y(c,f,y,V,P,ie,ue);ue.add(Se),ie.delete(ke);const ve=Se*y;V.set(c.subarray(ve,ve+y),ke*y)}}}finally{I.destroy(),E.destroy(),W.destroy(),ee.destroy(),j.destroy(),X.destroy(),oe.destroy()}return{codebook:V,words:P,iterations:te}};return{encodeBatch:(c,y,b,k)=>h(()=>N(c,y,b,k)),encodeResidentBatch:(c,y,b,k)=>h(()=>$(c,y,b,k)),topK:(c,y,b,k)=>h(()=>Z(c,y,b,k)),trainCodebook:(c,y,b,k,T)=>h(()=>ne(c,y,b,k,T)),dispose(){g||(g=!0,m.finally(x))}}}var bo=`// Batched PROSAC Fundamental-Matrix RANSAC geometric verification.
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
`;function wo(e){return e instanceof Error?e.message:String(e)}function ho(e){const n=e.length,t=new Uint32Array(n*2),o=new Float32Array(n);for(let r=0;r<n;r++){const a=e[r];t[r*2]=a.ia,t[r*2+1]=a.ib,o[r]=a.dist}return{pairs:t,distances:o,count:n}}const Bo=new Float32Array(1);new Uint32Array(Bo.buffer);function xo(e,n,t){const r=(h,x)=>Math.abs(h)<33554432&&Math.abs(x)<33554432?h*67108864+x:`${h},${x}`,a=new Set,i=new Set;let s=1/0,u=1/0,l=-1/0,d=-1/0,w=1/0,B=1/0,S=-1/0,g=-1/0,m=0;const p=Math.min(e.length>>>1,n.length>>>1,t.length);for(let h=0;h<p;h++){if(t[h]<=.5)continue;const x=e[h*2],U=e[h*2+1],v=n[h*2],F=n[h*2+1];m+=1,a.add(r(Math.round(x),Math.round(U))),i.add(r(Math.round(v),Math.round(F))),x<s&&(s=x),U<u&&(u=U),x>l&&(l=x),U>d&&(d=U),v<w&&(w=v),F<B&&(B=F),v>S&&(S=v),F>g&&(g=F)}return{count:m,uniqueA:a.size,uniqueB:i.size,extentA:m>0?Math.hypot(l-s,d-u):0,extentB:m>0?Math.hypot(S-w,g-B):0}}const Xt=256,ko=4,$t=1369948382,Zt=2,So=16,Po=32,vo=8,Ao=16,To=3,mn=To*4,Co=16,Uo=8,Jt=1e-18,Io=1e30;function _o(e){let n=e>>>0;return()=>{n=n+1831565813>>>0;let t=Math.imul(n^n>>>15,1|n);return t=t+Math.imul(t^t>>>7,61|t)^t,((t^t>>>14)>>>0)/4294967296}}function Ot(e,n,t){if(n<8||e.length<n*2)return null;let o=0,r=0;for(let u=0;u<n;u++){const l=e[u*2],d=e[u*2+1];if(!Number.isFinite(l)||!Number.isFinite(d))return null;o+=l,r+=d}o/=n,r/=n;let a=0;for(let u=0;u<n;u++){const l=e[u*2]-o,d=e[u*2+1]-r;a+=Math.hypot(l,d)}if(a/=n,!Number.isFinite(a)||a<1e-12)return null;const i=Math.SQRT2/a,s=new Float64Array(n*2);for(let u=0;u<n;u++)s[u*2]=(e[u*2]-o)*i,s[u*2+1]=(e[u*2+1]-r)*i;return{s:i,tx:-i*o,ty:-i*r,coords:s}}function Rt(e,n,t,o){if(t<8)return null;let r=0,a=0;for(let u=0;u<t;u++){const l=n[u],d=e[l*2],w=e[l*2+1];if(!Number.isFinite(d)||!Number.isFinite(w))return null;r+=d,a+=w}r/=t,a/=t;let i=0;for(let u=0;u<t;u++){const l=n[u];i+=Math.hypot(e[l*2]-r,e[l*2+1]-a)}if(i/=t,!Number.isFinite(i)||i<1e-12)return null;const s=Math.SQRT2/i;for(let u=0;u<t;u++){const l=n[u];o[u*2]=(e[l*2]-r)*s,o[u*2+1]=(e[l*2+1]-a)*s}return{s,tx:-s*r,ty:-s*a,coords:o}}function Qt(e,n){for(let t=0;t<9;t++){const o=n[t];if(o===0)continue;const r=t*9,a=e[r+t];if(a===0){e[r+t]=o;for(let l=t+1;l<9;l++)e[r+l]=n[l],n[l]=0;n[t]=0;return}const i=Math.hypot(a,o),s=a/i,u=o/i;e[r+t]=i,n[t]=0;for(let l=t+1;l<9;l++){const d=e[r+l],w=n[l];e[r+l]=s*d+u*w,n[l]=-u*d+s*w}}}function er(e,n,t,o,r=30){n.fill(0);for(let a=0;a<o;a++)n[a*o+a]=1;for(let a=0;a<r;a++){let i=!0;for(let s=0;s<o-1;s++)for(let u=s+1;u<o;u++){let l=0,d=0,w=0;for(let h=0;h<t;h++){const x=h*o,U=e[x+s],v=e[x+u];l+=U*U,d+=v*v,w+=U*v}const B=Math.sqrt(l*d);if(B===0||Math.abs(w)<=1e-14*B)continue;i=!1;const S=(d-l)/(2*w),g=(S>=0?1:-1)/(Math.abs(S)+Math.hypot(1,S)),m=1/Math.hypot(1,g),p=m*g;for(let h=0;h<t;h++){const x=h*o,U=e[x+s],v=e[x+u];e[x+s]=m*U-p*v,e[x+u]=p*U+m*v}for(let h=0;h<o;h++){const x=h*o,U=n[x+s],v=n[x+u];n[x+s]=m*U-p*v,n[x+u]=p*U+m*v}}if(i)break}}function nr(){return{R:new Float64Array(81),V9:new Float64Array(81),row:new Float64Array(9),fNorm:new Float64Array(9),B3:new Float64Array(9),V3:new Float64Array(9)}}function tr(e,n,t,o){const{fNorm:r,B3:a,V3:i}=e;let s=0;for(let _=0;_<9;_++){const O=Math.abs(r[_]);O>s&&(s=O)}if(!Number.isFinite(s)||s<1e-18)return!1;const u=1/s;for(let _=0;_<9;_++)a[_]=r[_]*u;er(a,i,3,3,24);const l=a[0]*a[0]+a[3]*a[3]+a[6]*a[6],d=a[1]*a[1]+a[4]*a[4]+a[7]*a[7],w=a[2]*a[2]+a[5]*a[5]+a[8]*a[8];let B=0,S=1,g=2,m=l,p=d,h=w;if(p>m&&([B,S]=[S,B],[m,p]=[p,m]),h>p&&([S,g]=[g,S],[p,h]=[h,p]),p>m&&([B,S]=[S,B],[m,p]=[p,m]),m<1e-24||p<1e-24*m)return!1;for(let _=0;_<3;_++){const O=a[_*3+B],R=a[_*3+S];for(let G=0;G<3;G++)r[_*3+G]=O*i[G*3+B]+R*i[G*3+S]}const x=n.s,U=n.tx,v=n.ty,F=t.s,N=t.tx,Q=t.ty,$=r[0]*x,Z=r[1]*x,Y=r[0]*U+r[1]*v+r[2],ne=r[3]*x,c=r[4]*x,y=r[3]*U+r[4]*v+r[5],b=r[6]*x,k=r[7]*x,T=r[6]*U+r[7]*v+r[8];o[0]=F*$,o[1]=F*Z,o[2]=F*Y,o[3]=F*ne,o[4]=F*c,o[5]=F*y,o[6]=N*$+Q*ne+b,o[7]=N*Z+Q*c+k,o[8]=N*Y+Q*y+T;let f=0,P=0,C=0;for(let _=0;_<9;_++){const O=o[_];if(!Number.isFinite(O))return!1;f+=O*O;const R=Math.abs(O);R>C&&(C=R,P=O)}const A=Math.sqrt(f);if(!Number.isFinite(A)||A<1e-18)return!1;const q=(P<0?-1:1)/A;for(let _=0;_<9;_++)o[_]*=q;return!0}function rr(e,n,t,o){const{R:r,V9:a,fNorm:i}=e;let s=0;for(let w=0;w<81;w++){const B=Math.abs(r[w]);B>s&&(s=B)}if(!Number.isFinite(s)||s<1e-18)return!1;const u=1/s;for(let w=0;w<81;w++)r[w]*=u;er(r,a,9,9,30);let l=0,d=1/0;for(let w=0;w<9;w++){let B=0;for(let S=0;S<9;S++){const g=r[S*9+w];B+=g*g}B<d&&(d=B,l=w)}for(let w=0;w<9;w++)i[w]=a[w*9+l];return tr(e,n,t,o)}const Ge=new Float64Array(72),ln=new Int32Array(9),On=new Float64Array(9);function Mo(e,n){for(let r=0;r<9;r++)ln[r]=r;for(let r=0;r<8;r++){let a=r,i=r,s=0;for(let d=r;d<8;d++){const w=d*9;for(let B=r;B<9;B++){const S=Math.abs(e[w+B]);S>s&&(s=S,a=d,i=B)}}if(!(s>1e-12)||!Number.isFinite(s))return!1;if(a!==r){const d=r*9,w=a*9;for(let B=r;B<9;B++){const S=e[d+B];e[d+B]=e[w+B],e[w+B]=S}}if(i!==r){for(let w=0;w<8;w++){const B=w*9,S=e[B+r];e[B+r]=e[B+i],e[B+i]=S}const d=ln[r];ln[r]=ln[i],ln[i]=d}const u=r*9,l=e[u+r];for(let d=r+1;d<8;d++){const w=d*9,B=e[w+r]/l;if(B!==0){e[w+r]=0;for(let S=r+1;S<9;S++)e[w+S]-=B*e[u+S]}}}On[8]=1;for(let r=7;r>=0;r--){const a=r*9;let i=0;for(let u=r+1;u<9;u++)i+=e[a+u]*On[u];const s=-i/e[a+r];if(!Number.isFinite(s))return!1;On[r]=s}let t=0;for(let r=0;r<9;r++){const a=On[r];n[ln[r]]=a,t+=a*a}if(!(t>0)||!Number.isFinite(t))return!1;const o=1/Math.sqrt(t);for(let r=0;r<9;r++)n[r]*=o;return!0}function Eo(e,n,t,o,r){const a=e.coords,i=n.coords;for(let l=0;l<8;l++){const d=t[l]*2,w=a[d],B=a[d+1],S=i[d],g=i[d+1],m=l*9;Ge[m+0]=S*w,Ge[m+1]=S*B,Ge[m+2]=S,Ge[m+3]=g*w,Ge[m+4]=g*B,Ge[m+5]=g,Ge[m+6]=w,Ge[m+7]=B,Ge[m+8]=1}if(Mo(Ge,o.fNorm))return tr(o,e,n,r);const{R:s,row:u}=o;s.fill(0);for(let l=0;l<8;l++){const d=t[l]*2,w=a[d],B=a[d+1],S=i[d],g=i[d+1];u[0]=S*w,u[1]=S*B,u[2]=S,u[3]=g*w,u[4]=g*B,u[5]=g,u[6]=w,u[7]=B,u[8]=1,Qt(s,u)}return rr(o,e,n,r)}function Oo(e,n,t,o,r){const a=Math.max(0,r?.hypCount??Xt);if(t<8||a===0||e.length<t*2||n.length<t*2)return{hyps:new Float32Array(0),count:0};const i=Ot(e,t),s=Ot(n,t);if(!i||!s)return{hyps:new Float32Array(0),count:0};const u=o!=null&&o.length>=t,l=_o(r?.seed??$t),d=nr(),w=new Int32Array(8),B=new Float64Array(9),S=new Float32Array(a*mn),g=Math.max(1,Math.floor(a*.65)),m=t===8?1:a*4;let p=0;for(let h=0;h<m&&p<a;h++){const x=u&&h<g&&t>8,U=h/g,v=x?Math.min(t,8+Math.max(h,Math.floor((t-8)*U*U))):t;let F=0;if(x&&v<t){const Z=o[v-1];Z<t&&(w[0]=Z,F=1)}const N=x&&v<t?v-1:v;let Q=0;for(;F<8&&Q<64;){Q++;const Z=Math.floor(l()*N),Y=u?o[Z]:Z;if(Y>=t)continue;let ne=!1;const c=e[Y*2],y=e[Y*2+1],b=n[Y*2],k=n[Y*2+1];for(let T=0;T<F;T++){const f=w[T];if(f===Y){ne=!0;break}const P=Math.abs(e[f*2]-c)+Math.abs(e[f*2+1]-y),C=Math.abs(n[f*2]-b)+Math.abs(n[f*2+1]-k);if(P<1e-6||C<1e-6){ne=!0;break}}ne||(w[F++]=Y)}if(F<8||!Eo(i,s,w,d,B))continue;const $=p*mn;S[$+0]=B[0],S[$+1]=B[1],S[$+2]=B[2],S[$+3]=0,S[$+4]=B[3],S[$+5]=B[4],S[$+6]=B[5],S[$+7]=0,S[$+8]=B[6],S[$+9]=B[7],S[$+10]=B[8],S[$+11]=0,p++}return{hyps:p===a?S:S.subarray(0,p*mn),count:p}}function Ro(e,n,t,o){return e>t||e===t&&n<o}const Ee={cap:0,e2A:new Float64Array(0),denomA:new Float64Array(0),e2B:new Float64Array(0),denomB:new Float64Array(0),inlierIndices:new Int32Array(0),inlierWeights:new Float64Array(0),subNormA:new Float64Array(0),subNormB:new Float64Array(0),bestF:new Float64Array(9),candidateF:new Float64Array(9),solver:nr()};function Go(e){if(Ee.cap<e){const n=Math.max(e,Math.ceil(Ee.cap*1.5),256);Ee.cap=n,Ee.e2A=new Float64Array(n),Ee.denomA=new Float64Array(n),Ee.e2B=new Float64Array(n),Ee.denomB=new Float64Array(n),Ee.inlierIndices=new Int32Array(n),Ee.inlierWeights=new Float64Array(n),Ee.subNormA=new Float64Array(n*2),Ee.subNormB=new Float64Array(n*2)}return Ee}function Gt(e,n,t,o,r,a,i){const s=e[0],u=e[1],l=e[2],d=e[3],w=e[4],B=e[5],S=e[6],g=e[7],m=e[8];let p=0,h=0;for(let x=0;x<o;x++){const U=n[x*2],v=n[x*2+1],F=t[x*2],N=t[x*2+1],Q=s*U+u*v+l,$=d*U+w*v+B,Z=S*U+g*v+m,Y=s*F+d*N+S,ne=u*F+w*N+g,c=Q*Q+$*$+Y*Y+ne*ne;if(i[x]=c,!(c>Jt)){a[x]=Io,h+=r;continue}const y=F*Q+N*$+Z,b=y*y/c;a[x]=b,b<=r?(p++,h+=b):h+=r}return{inlierCount:p,truncCost:h}}function No(e){return[[e[0],e[1],e[2]],[e[3],e[4],e[5]],[e[6],e[7],e[8]]]}function Fo(e,n,t,o,r,a=Zt){if(t<8||e.length<t*2||n.length<t*2||o.length<9)return null;const i=Go(t);let s=i.bestF,u=i.candidateF;for(let $=0;$<9;$++){const Z=o[$];if(!Number.isFinite(Z))return null;s[$]=Z}let l=i.e2A,d=i.denomA,w=i.e2B,B=i.denomB,S=Gt(s,e,n,t,r,l,d);if(S.inlierCount<8)return null;const{solver:g,inlierIndices:m,inlierWeights:p,subNormA:h,subNormB:x}=i,U=1/r;for(let $=0;$<a;$++){let Z=0;for(let k=0;k<t;k++){const T=d[k];if(!(T>Jt))continue;const f=l[k];if(f<=r){const P=1-f*U;if(P<=1e-4)continue;m[Z]=k,p[Z]=P/Math.sqrt(T),Z++}}if(Z<8)break;const Y=Rt(e,m,Z,h),ne=Rt(n,m,Z,x);if(!Y||!ne)break;const{R:c,row:y}=g;c.fill(0);for(let k=0;k<Z;k++){const T=p[k],f=h[k*2],P=h[k*2+1],C=x[k*2],A=x[k*2+1];y[0]=T*C*f,y[1]=T*C*P,y[2]=T*C,y[3]=T*A*f,y[4]=T*A*P,y[5]=T*A,y[6]=T*f,y[7]=T*P,y[8]=T,Qt(c,y)}if(!rr(g,Y,ne,u))break;const b=Gt(u,e,n,t,r,w,B);if(Ro(b.inlierCount,b.truncCost,S.inlierCount,S.truncCost)){const k=s;s=u,u=k;const T=l;l=w,w=T;const f=d;d=B,B=f,S=b}else break}const v=new Float32Array(t);let F=0;for(let $=0;$<t;$++)l[$]<=r&&(v[$]=1,F++);if(F<8)return null;const N=xo(e.subarray(0,t*2),n.subarray(0,t*2),v),Q=s.slice();return{F:No(Q),fFlat:Q,inlierMask:v,inlierCount:F,truncCost:S.truncCost,spread:N}}function An(e,n,t){if(e>=n)return e;let o=Math.max(e,t);for(;o<n;)o=Math.ceil(o*1.5);return o+15&-16}function Do(e){const n=e.createShaderModule({label:"PROSAC F-RANSAC verify",code:bo}),t=e.createBindGroupLayout({label:"gpuVerify.scoreBgl",entries:[{binding:0,visibility:GPUShaderStage.COMPUTE,buffer:{type:"uniform"}},{binding:1,visibility:GPUShaderStage.COMPUTE,buffer:{type:"read-only-storage"}},{binding:2,visibility:GPUShaderStage.COMPUTE,buffer:{type:"read-only-storage"}},{binding:3,visibility:GPUShaderStage.COMPUTE,buffer:{type:"read-only-storage"}},{binding:4,visibility:GPUShaderStage.COMPUTE,buffer:{type:"storage"}}]}),o=e.createBindGroupLayout({label:"gpuVerify.emptyBgl",entries:[]}),r=e.createBindGroupLayout({label:"gpuVerify.pickBgl",entries:[{binding:0,visibility:GPUShaderStage.COMPUTE,buffer:{type:"uniform"}},{binding:1,visibility:GPUShaderStage.COMPUTE,buffer:{type:"read-only-storage"}},{binding:2,visibility:GPUShaderStage.COMPUTE,buffer:{type:"read-only-storage"}},{binding:3,visibility:GPUShaderStage.COMPUTE,buffer:{type:"storage"}}]}),a=e.createComputePipeline({label:"gpuVerify.scoreFundamentalBatch",layout:e.createPipelineLayout({bindGroupLayouts:[t]}),compute:{module:n,entryPoint:"scoreFundamentalBatch"}}),i=e.createComputePipeline({label:"gpuVerify.pickBestHypothesis",layout:e.createPipelineLayout({bindGroupLayouts:[o,r]}),compute:{module:n,entryPoint:"pickBestHypothesis"}}),s=e.createBindGroup({label:"gpuVerify.emptyBg",layout:o,entries:[]}),u=e.createBuffer({label:"gpuVerify.params",size:Ao,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});let l=null,d=null,w=null,B=null,S=null,g=null,m=0,p=0,h=0,x=0,U=0,v=null,F=null,N=!1,Q=Promise.resolve();const $=()=>{u.destroy(),l?.destroy(),d?.destroy(),w?.destroy(),B?.destroy(),S?.destroy(),g?.destroy(),l=null,d=null,w=null,B=null,S=null,g=null,v=null,F=null},Z=(ne,c,y,b,k)=>{let T=!v||!F;ne>m&&(l?.destroy(),m=An(m,ne,256),l=e.createBuffer({label:"gpuVerify.pairMeta",size:m,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST}),T=!0),c>p&&(d?.destroy(),p=An(p,c,65536),d=e.createBuffer({label:"gpuVerify.ptsAB",size:p,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST}),T=!0),y>h&&(w?.destroy(),h=An(h,y,98304),w=e.createBuffer({label:"gpuVerify.hyps",size:h,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST}),T=!0),b>x&&(B?.destroy(),x=An(x,b,16384),B=e.createBuffer({label:"gpuVerify.scores",size:x,usage:GPUBufferUsage.STORAGE}),T=!0),k>U&&(S?.destroy(),g?.destroy(),U=An(U,k,256),S=e.createBuffer({label:"gpuVerify.bestOut",size:U,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC}),g=e.createBuffer({label:"gpuVerify.readback",size:U,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST}),T=!0),T&&l&&d&&w&&B&&S&&(v=e.createBindGroup({label:"gpuVerify.scoreBg",layout:t,entries:[{binding:0,resource:{buffer:u}},{binding:1,resource:{buffer:l}},{binding:2,resource:{buffer:d}},{binding:3,resource:{buffer:w}},{binding:4,resource:{buffer:B}}]}),F=e.createBindGroup({label:"gpuVerify.pickBg",layout:r,entries:[{binding:0,resource:{buffer:u}},{binding:1,resource:{buffer:l}},{binding:2,resource:{buffer:B}},{binding:3,resource:{buffer:S}}]}))},Y=async ne=>{if(N)throw new Error("GpuVerifier has been disposed.");const c=new Array(ne.length).fill(null);if(ne.length===0)return c;const y=[];let b=0,k=0,T=0;for(let I=0;I<ne.length;I++){const E=ne[I],W=E.count??Math.min(E.ptsA.length>>>1,E.ptsB.length>>>1);if(W<So||E.ptsA.length<W*2||E.ptsB.length<W*2)continue;const ee=E.ransacThreshPx??ko,j=ee*ee,X=Oo(E.ptsA,E.ptsB,W,E.order,{hypCount:E.hypCount??Xt,seed:E.seed??$t});X.count<=0||(y.push({inputIndex:I,ptsA:E.ptsA,ptsB:E.ptsB,count:W,threshSq:j,loRansacIters:E.loRansacIters??Zt,hyps:X.hyps,hypCount:X.count,ptOffset:b,hypOffset:k}),b+=W,k+=X.count,X.count>T&&(T=X.count))}if(y.length===0)return c;const f=y.length,P=new Uint32Array([f,T,0,0]),C=new ArrayBuffer(f*Po),A=new Uint32Array(C),q=new Float32Array(C),_=new Float32Array(b*4),O=new Float32Array(k*mn);for(let I=0;I<f;I++){const E=y[I],W=I*vo;A[W+0]=E.ptOffset,A[W+1]=E.count,A[W+2]=E.hypOffset,A[W+3]=E.hypCount,q[W+4]=E.threshSq,q[W+5]=0,q[W+6]=0,q[W+7]=0;let ee=E.ptOffset*4;const{ptsA:j,ptsB:X,count:oe}=E;for(let te=0;te<oe;te++)_[ee++]=j[te*2],_[ee++]=j[te*2+1],_[ee++]=X[te*2],_[ee++]=X[te*2+1];O.set(E.hyps,E.hypOffset*mn)}const R=f*Co;Z(C.byteLength,_.byteLength,O.byteLength,k*Uo,R),e.queue.writeBuffer(u,0,P),e.queue.writeBuffer(l,0,C),e.queue.writeBuffer(d,0,_),e.queue.writeBuffer(w,0,O);const G=e.createCommandEncoder({label:"gpuVerify.batch"}),V=G.beginComputePass({label:"gpuVerify.scorePass"});V.setPipeline(a),V.setBindGroup(0,v),V.dispatchWorkgroups(T,f,1),V.end();const L=G.beginComputePass({label:"gpuVerify.pickPass"});L.setPipeline(i),L.setBindGroup(0,s),L.setBindGroup(1,F),L.dispatchWorkgroups(f,1,1),L.end(),G.copyBufferToBuffer(S,0,g,0,R),e.queue.submit([G.finish()]);const z=g;await z.mapAsync(GPUMapMode.READ,0,R);let H;try{H=new Uint32Array(z.getMappedRange(0,R).slice(0))}finally{z.unmap()}const M=new Float64Array(9);for(let I=0;I<f;I++){const E=y[I],W=H[I*4];if(H[I*4+1]<8||W>=E.hypCount)continue;const j=W*mn;M[0]=E.hyps[j+0],M[1]=E.hyps[j+1],M[2]=E.hyps[j+2],M[3]=E.hyps[j+4],M[4]=E.hyps[j+5],M[5]=E.hyps[j+6],M[6]=E.hyps[j+8],M[7]=E.hyps[j+9],M[8]=E.hyps[j+10];const X=Fo(E.ptsA,E.ptsB,E.count,M,E.threshSq,E.loRansacIters);X&&(c[E.inputIndex]={F:X.F,inlierMask:X.inlierMask,inlierCount:X.inlierCount,hInlierCount:null,spread:X.spread,truncCost:X.truncCost})}return c};return{verifyBatch(ne){const c=Q.then(async()=>{if(N)throw new Error("GpuVerifier has been disposed.");return Y(ne)});return Q=c.then(()=>{},()=>{}),c},dispose(){N||(N=!0,Q.finally($))}}}const{beginGpuMatchRun:zo,endGpuMatchRun:Vo,matchDescriptorsGpu:Lo}=jt,Je=jt;let $e=null,Ze=null,Ne=null;function qo(){const e=Je.getActiveMatchDevice?.()??null;if(!e)return Promise.resolve(null);if(Ne&&Ne.device===e)return Ne.promise;Ne?.runner?.dispose();const n={device:e,promise:Promise.resolve(null),runner:null};return n.promise=to(e).then(t=>Ne!==n?(t?.dispose(),null):(n.runner=t,t)).catch(()=>(Ne===n&&(Ne=null),null)),Ne=n,n.promise}function Rn(){const e=Je.getActiveMatchDevice?.()??null;if(!e)return null;if($e&&$e.device===e)return $e.runner;$e?.runner.dispose();const n=yo(e);return n?($e={device:e,runner:n},n):($e=null,null)}function Ko(){const e=Je.getActiveMatchDevice?.()??null;if(!e)return null;if(Ze&&Ze.device===e)return Ze.verifier;Ze?.verifier.dispose();const n=Do(e);return n?(Ze={device:e,verifier:n},n):(Ze=null,null)}function Wo(){$e?.runner.dispose(),$e=null,Ze?.verifier.dispose(),Ze=null,Ne?.runner?.dispose(),Ne=null}const he=self;he.onmessage=e=>{Yo(e.data)};async function Yo(e){if(e)try{if(e.type==="begin"){const n=await zo({runId:e.runId,cacheBudgetBytes:e.cacheBudgetBytes}),t={id:e.id,ok:!0,type:"begin",result:n};he.postMessage(t);return}if(e.type==="upload"){const n=Je.uploadGpuDescriptors;if(!n)throw new Error("uploadGpuDescriptors is not available in websfm-core/gpu-match.");const t=await n({runId:e.runId,id:e.key,desc:e.desc,dim:e.dim}),o={id:e.id,ok:!0,type:"upload",result:t};he.postMessage(o);return}if(e.type==="matchBatch"){const n=Je.matchDescriptorBatchGpu;if(!n)throw new Error("matchDescriptorBatchGpu is not available in websfm-core/gpu-match.");const t=await n({runId:e.runId,pairs:e.pairs}),o=new Set;for(const a of t.results)a&&(a.pairs.buffer instanceof ArrayBuffer&&o.add(a.pairs.buffer),a.distances.buffer instanceof ArrayBuffer&&o.add(a.distances.buffer));const r={id:e.id,ok:!0,type:"matchBatch",needs:t.needs,results:t.results};he.postMessage(r,o.size>0?[...o]:void 0);return}if(e.type==="match"){const n=await Lo({runId:e.runId,idA:e.idA,idB:e.idB,descA:e.descA,descB:e.descB,dim:e.dim,ratioThreshold:e.ratioThreshold,crossCheck:e.crossCheck});if("needs"in n){const i={id:e.id,ok:!0,type:"match",needs:n.needs};he.postMessage(i);return}const{pairs:t,distances:o,count:r}=ho(n.matches),a={id:e.id,ok:!0,type:"match",pairs:t,distances:o,count:r};he.postMessage(a,[t.buffer,o.buffer]);return}if(e.type==="vladEncodeBatch"){const n=Rn();if(!n){he.postMessage({id:e.id,ok:!0,type:"vladEncodeBatch",vectors:null});return}const t=await n.encodeBatch(e.images,e.codebook,e.dim,e.words),o=t.buffer instanceof ArrayBuffer?[t.buffer]:void 0;he.postMessage({id:e.id,ok:!0,type:"vladEncodeBatch",vectors:t},o);return}if(e.type==="vladEncodeResidentBatch"){const n=Rn(),t=Je.getCachedGpuDescriptorEntry;if(!n||!t){he.postMessage({id:e.id,ok:!0,type:"vladEncodeResidentBatch",vectors:null});return}const o=e.ids.map(i=>{const s=t({runId:e.runId,id:i});return!s||!s.isU8||s.dim!==e.dim||s.n<=0?null:{descBuf:s.descBuf,count:s.n,isU8:s.isU8}}),r=await n.encodeResidentBatch(o,e.codebook,e.dim,e.words),a=new Set;for(const i of r)i&&i.buffer instanceof ArrayBuffer&&a.add(i.buffer);he.postMessage({id:e.id,ok:!0,type:"vladEncodeResidentBatch",vectors:r},a.size>0?[...a]:void 0);return}if(e.type==="runGlobalSfm"){const n=Je.getActiveMatchDevice?.()??null;if(!n){he.postMessage({id:e.id,ok:!0,type:"runGlobalSfm",result:null});return}const{runGlobalSfm:t}=await import("./runGlobalSfm-UUPD7r6P.js"),o=await t(n,e.images,e.pairs,e.options),r=new Set,a=o.result.points;for(const i of[a.pos,a.col,a.colorMask,a.vcount,a.vcam,a.vkp,a.vx,a.vy])i&&i.buffer instanceof ArrayBuffer&&r.add(i.buffer);he.postMessage({id:e.id,ok:!0,type:"runGlobalSfm",result:o},r.size>0?[...r]:void 0);return}if(e.type==="vladTopK"){const n=Rn();if(!n){he.postMessage({id:e.id,ok:!0,type:"vladTopK",result:null});return}const t=await n.topK(e.vectors,e.count,e.dim,e.k),o=new Set;t.index.buffer instanceof ArrayBuffer&&o.add(t.index.buffer),t.score.buffer instanceof ArrayBuffer&&o.add(t.score.buffer),he.postMessage({id:e.id,ok:!0,type:"vladTopK",result:t},o.size>0?[...o]:void 0);return}if(e.type==="vladTrainCodebook"){const n=Rn();if(!n){he.postMessage({id:e.id,ok:!0,type:"vladTrainCodebook",result:null});return}const t=await n.trainCodebook(e.samples,e.dim,e.words,e.iterations,e.seed),o=t?.codebook.buffer instanceof ArrayBuffer?[t.codebook.buffer]:void 0;he.postMessage({id:e.id,ok:!0,type:"vladTrainCodebook",result:t},o);return}if(e.type==="verifyBatch"){const n=Ko();if(!n){he.postMessage({id:e.id,ok:!0,type:"verifyBatch",results:null});return}const t=await n.verifyBatch(e.pairs),o=new Set;for(const r of t)r?.inlierMask.buffer instanceof ArrayBuffer&&o.add(r.inlierMask.buffer);he.postMessage({id:e.id,ok:!0,type:"verifyBatch",results:t},o.size>0?[...o]:void 0);return}if(e.type==="detectGpu"){const n=await qo();if(!n){e.bitmap?.close(),he.postMessage({id:e.id,ok:!0,type:"detectGpu",result:null});return}const t=e.bitmap??await createImageBitmap(e.blob);let o=null;try{o=await n.detect(t,{maxImageSize:e.maxImageSize,contrastThreshold:e.contrastThreshold,maxKeypoints:e.maxKeypoints,maxOrientations:e.maxOrientations,faintRetry:e.faintRetry,prewarmTarget:e.prewarmTarget})}finally{t.close()}if(!o){he.postMessage({id:e.id,ok:!0,type:"detectGpu",result:null});return}let r=!1;const a=Je.registerGpuDescriptorsDirect;if(a&&o.count>0)try{r=!!(await a({runId:e.runId,id:e.uuid,descU32Buf:o.descU32Buf,n:o.count,dim:128})).ok,r||o.descU32Buf.destroy()}catch{o.descU32Buf.destroy()}else o.descU32Buf.destroy();const i={width:o.width,height:o.height,detectScale:o.detectScale,count:o.count,xyScaleRespAngle:o.xyScaleRespAngle,rgb:o.rgb,descriptorsU8:o.descriptorsU8,ms:o.ms,cachedOnGpu:r,...o.prewarmRgba&&o.prewarmWidth&&o.prewarmHeight?{prewarmRgba:o.prewarmRgba,prewarmWidth:o.prewarmWidth,prewarmHeight:o.prewarmHeight}:{}},s=new Set;i.xyScaleRespAngle.buffer instanceof ArrayBuffer&&s.add(i.xyScaleRespAngle.buffer),i.rgb.buffer instanceof ArrayBuffer&&s.add(i.rgb.buffer),i.descriptorsU8.buffer instanceof ArrayBuffer&&s.add(i.descriptorsU8.buffer),i.prewarmRgba?.buffer instanceof ArrayBuffer&&s.add(i.prewarmRgba.buffer),he.postMessage({id:e.id,ok:!0,type:"detectGpu",result:i},s.size>0?[...s]:void 0);return}if(e.type==="end"){Wo(),Vo({runId:e.runId});const n={id:e.id,ok:!0,type:"end"};he.postMessage(n)}}catch(n){const t={id:e.id,ok:!1,error:wo(n)};he.postMessage(t)}}
