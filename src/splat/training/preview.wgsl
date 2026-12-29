// The viewer reads four vec4s per Gaussian, then a separate tightly packed
// array of RGB coefficients for the eight nonconstant degree-two SH bases.
struct ViewerGaussian {
  position: vec4f,
  scale: vec4f,
  rotation: vec4f,
  sh0: vec4f,
}

const SH_C0 = 0.2820947918;
@group(0) @binding(0) var<storage, read> params: array<Gaussian>;
@group(0) @binding(1) var<storage, read> bands: array<Bands>;
@group(0) @binding(2) var<storage, read_write> splats: array<ViewerGaussian>;
@group(0) @binding(3) var<storage, read_write> sh: array<array<vec4f, 6>>;
@group(0) @binding(4) var<storage, read_write> sh1: array<f32>;

fn packCore(i: u32) {
  let g = params[i];

  // Bake only the world-space mip filter, as in the final PLY. The viewer
  // applies its own screen-space blur and corresponding opacity correction.
  let s = exp(g.scale.xyz);
  var sigma = s;
  var mass = 1.0;
  if (g.scale.w != 0.0) {
    let wAbs = abs(g.scale.w);
    let s2 = s * s;
    let w2 = wAbs * wAbs;
    let sigma2 = s2 + vec3f(w2);
    let finite = (sigma2 > vec3f(0.0)) & (sigma2 < vec3f(3.4e38)) & (s < vec3f(1e19));
    let invSigma = select(vec3f(0.0), inverseSqrt(sigma2), finite);
    sigma = select(max(s, vec3f(wAbs)), sigma2 * invSigma, finite);
    let ratio = select(
      select(vec3f(0.0), vec3f(1.0), s >= vec3f(wAbs)),
      s * invSigma,
      finite,
    );
    mass = ratio.x * ratio.y * ratio.z;
  }
  let alpha = select(0.0, mass / (1.0 + exp(-g.position.w)), mass == mass);
  let dc = (g.color.xyz - vec3f(0.5)) / SH_C0;
  let qLen = max(1e-8, length(g.rotation));
  splats[i] = ViewerGaussian(vec4f(g.position.xyz, alpha), vec4f(sigma, 0.0),
                            g.rotation / qLen, vec4f(dc, 0.0));
}

@compute @workgroup_size(PREVIEW_GROUP)
fn packPreview(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= arrayLength(&params)) { return; }
  packCore(i);
  // Training SH2 bands are already tightly packed in viewer layout (96 B).
  sh[i] = bands[i];
}

@compute @workgroup_size(PREVIEW_GROUP)
fn packPreviewSh1(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= arrayLength(&params)) { return; }
  packCore(i);
  // Viewer SH1 layout stores 3 tightly packed RGB triples (9 floats = 36 B) per Gaussian.
  let b0 = bands[i][0];
  let b1 = bands[i][1];
  let b2 = bands[i][2];
  let dst = i * 9u;
  sh1[dst] = b0.x;
  sh1[dst + 1u] = b0.y;
  sh1[dst + 2u] = b0.z;
  sh1[dst + 3u] = b0.w;
  sh1[dst + 4u] = b1.x;
  sh1[dst + 5u] = b1.y;
  sh1[dst + 6u] = b1.z;
  sh1[dst + 7u] = b1.w;
  sh1[dst + 8u] = b2.x;
}

@compute @workgroup_size(PREVIEW_GROUP)
fn packPreviewCore(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= arrayLength(&params)) { return; }
  packCore(i);
}
