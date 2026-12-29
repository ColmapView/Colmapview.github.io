enable f16;

// F16-staged brute-force descriptor matcher for GPUs without DP4A (e.g., Apple/Metal)
// that advertise `shader-f16`. Stores unpacked uint8 RootSIFT values (x 1/512, exact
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
