// Exact integer DP4A (`dot4U8Packed`) brute-force descriptor matcher for stored
// uint8 RootSIFT descriptors (dim <= 256). Computes exact integer squared norms
// and exact integer s-space top-2 records:
//
//   norm_u32(v) = sum(v_k^2)                  (<= 256 * 255^2 = 16,646,400)
//   s_row(i,j)  = normB[j] - 2 * dot(a_i,b_j) (fits comfortably in signed i32)
//   s_col(i,j)  = normA[i] - 2 * dot(a_i,b_j)
//
// Note: 2^-18 = 1/512^2 is an exact power of two in IEEE-754 float32, so
// converting back via f32(normA[i] + sInt) * invScaleSq preserves exact parity
// with core/features/nnSelect.js `selectMatches`.
//
// Shared memory is a single 16 KiB array (`array<vec4<u32>, 1024>`) with two lives:
//   - dot phase:    [0,256) A tile, [256,512) B tile (64 rows x 16 u32 = 64 u8 dims)
//   - reduce phase: [0,1024) one top-2 record per (row|col, lane)
//
// Bindings are split so every entry point only references read-only storage for
// inputs and read_write storage for buffers it actually writes (zero
// `gpu.readwrite_binding_unused_write` validation warnings).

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
