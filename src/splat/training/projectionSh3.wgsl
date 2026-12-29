// Spherical harmonics degree-3 helpers, injected only when ctx.shDegree === 3
// (where Bands = array<vec4f, 12> and BandMoments = array<vec4u, 12>).
// Constants and signs match viewer (gs-toolbox evalSH_Degree3) exactly.
const SH_C3_0 = 2.285228997322329;
const SH_C3_1 = 0.4570457994644658;
const SH_C3_2 = 1.445305721320277;
const SH_C3_3 = 1.865881662950577;
const SH_C3_4 = 1.119528997770346;
const SH_C3_5 = 0.5900435899266435;

fn sh3BasisA(n: vec3f) -> vec4f {
  let x2 = n.x * n.x;
  let y2 = n.y * n.y;
  let z2 = n.z * n.z;
  let fC1 = x2 - y2;
  let fS1 = 2.0 * n.x * n.y;
  let fTmp0C = -SH_C3_0 * z2 + SH_C3_1;
  let fTmp1B = SH_C3_2 * n.z;
  let fS2 = n.x * fS1 + n.y * fC1;
  // (pSH9, pSH10, pSH11, pSH12)
  return vec4f(-SH_C3_5 * fS2, fTmp1B * fS1, fTmp0C * n.y, n.z * (SH_C3_3 * z2 - SH_C3_4));
}

fn sh3BasisB(n: vec3f) -> vec3f {
  let x2 = n.x * n.x;
  let y2 = n.y * n.y;
  let z2 = n.z * n.z;
  let fC1 = x2 - y2;
  let fS1 = 2.0 * n.x * n.y;
  let fTmp0C = -SH_C3_0 * z2 + SH_C3_1;
  let fTmp1B = SH_C3_2 * n.z;
  let fC2 = n.x * fC1 - n.y * fS1;
  // (pSH13, pSH14, pSH15)
  return vec3f(fTmp0C * n.x, fTmp1B * fC1, -SH_C3_5 * fC2);
}

fn addSh3Color(n: vec3f, i: u32) -> vec3f {
  let b6 = bands[i][6];
  let b7 = bands[i][7];
  let b8 = bands[i][8];
  let b9 = bands[i][9];
  let b10 = bands[i][10];
  let b11 = bands[i][11];
  let ba = sh3BasisA(n);
  let bb = sh3BasisB(n);
  return ba.x * b6.xyz
    + ba.y * vec3f(b6.w, b7.xy)
    + ba.z * vec3f(b7.zw, b8.x)
    + ba.w * b8.yzw
    + bb.x * b9.xyz
    + bb.y * vec3f(b9.w, b10.xy)
    + bb.z * vec3f(b10.zw, b11.x);
}

fn addSh3ColorLoaded(n: vec3f, sh: Bands) -> vec3f {
  let b6 = sh[6];
  let b7 = sh[7];
  let b8 = sh[8];
  let b9 = sh[9];
  let b10 = sh[10];
  let b11 = sh[11];
  let ba = sh3BasisA(n);
  let bb = sh3BasisB(n);
  return ba.x * b6.xyz
    + ba.y * vec3f(b6.w, b7.xy)
    + ba.z * vec3f(b7.zw, b8.x)
    + ba.w * b8.yzw
    + bb.x * b9.xyz
    + bb.y * vec3f(b9.w, b10.xy)
    + bb.z * vec3f(b10.zw, b11.x);
}

fn addSh3ViewGrad(n: vec3f, sh: Bands, dc: vec3f) -> vec3f {
  let b6 = sh[6];
  let b7 = sh[7];
  let b8 = sh[8];
  let b9 = sh[9];
  let b10 = sh[10];
  let b11 = sh[11];
  let d9 = dot(dc, b6.xyz);
  let d10 = dot(dc, vec3f(b6.w, b7.xy));
  let d11 = dot(dc, vec3f(b7.zw, b8.x));
  let d12 = dot(dc, b8.yzw);
  let d13 = dot(dc, b9.xyz);
  let d14 = dot(dc, vec3f(b9.w, b10.xy));
  let d15 = dot(dc, vec3f(b10.zw, b11.x));
  let fC1 = n.x * n.x - n.y * n.y;
  let fS1 = 2.0 * n.x * n.y;
  let z2 = n.z * n.z;
  let fTmp0C = -SH_C3_0 * z2 + SH_C3_1;
  let dx = -3.0 * SH_C3_5 * (d9 * fS1 + d15 * fC1)
    + (2.0 * SH_C3_2 * n.z) * (d10 * n.y + d14 * n.x)
    + fTmp0C * d13;
  let dy = 3.0 * SH_C3_5 * (d15 * fS1 - d9 * fC1)
    + (2.0 * SH_C3_2 * n.z) * (d10 * n.x - d14 * n.y)
    + fTmp0C * d11;
  let dz = SH_C3_2 * (d10 * fS1 + d14 * fC1)
    - (2.0 * SH_C3_0 * n.z) * (d11 * n.y + d13 * n.x)
    + (3.0 * SH_C3_3 * z2 - SH_C3_4) * d12;
  return vec3f(dx, dy, dz);
}

fn updateSh3Bands(i: u32, sh: Bands, shLoaded: bool, n: vec3f, dc3: vec3f,
                  rates: AdamRates, missed: Coast, seed: u32) {
  let stepF = f32(frame.step);
  let w3 = bandWarmup(stepF, frame.sh3Start);
  let mw3 = select(1.0, bandWarmup(missed.meanStep, frame.sh3Start), missed.meanStep > 0.0);
  let r3 = vec4f(rates.rest * w3);
  let mr3 = vec4f(missed.rates.rest * mw3);
  let v3 = select(0.0, 1e-15, frame.step > frame.sh3Start);
  let f3 = vec4f(v3);
  let ba = sh3BasisA(n);
  let bb = sh3BasisB(n);
  let g9 = ba.x * dc3;
  let g10 = ba.y * dc3;
  let g11 = ba.z * dc3;
  let g12 = ba.w * dc3;
  let g13 = bb.x * dc3;
  let g14 = bb.y * dc3;
  let g15 = bb.z * dc3;
  updateBandSlot(i, 6u, sh, shLoaded, vec4f(g9, g10.x), r3, mr3, rates.epsilon, missed, seed + 40u, f3);
  updateBandSlot(i, 7u, sh, shLoaded, vec4f(g10.yz, g11.xy), r3, mr3, rates.epsilon, missed, seed + 44u, f3);
  updateBandSlot(i, 8u, sh, shLoaded, vec4f(g11.z, g12), r3, mr3, rates.epsilon, missed, seed + 48u, f3);
  updateBandSlot(i, 9u, sh, shLoaded, vec4f(g13, g14.x), r3, mr3, rates.epsilon, missed, seed + 52u, f3);
  updateBandSlot(i, 10u, sh, shLoaded, vec4f(g14.yz, g15.xy), r3, mr3, rates.epsilon, missed, seed + 56u, f3);
  updateBandSlot(i, 11u, sh, shLoaded, vec4f(g15.z, 0.0, 0.0, 0.0), r3, mr3, rates.epsilon, missed, seed + 60u, vec4f(v3, 0.0, 0.0, 0.0));
}
