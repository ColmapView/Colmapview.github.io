enable f16;

// F16-staged brute-force descriptor matcher for GPUs without DP4A (e.g., Apple/Metal)
// that advertise `shader-f16`. Stores unpacked uint8 RootSIFT values (x 1/512, exact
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
