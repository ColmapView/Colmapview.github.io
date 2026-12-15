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

@compute @workgroup_size(PREVIEW_GROUP)
fn packPreview(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= arrayLength(&params)) { return; }
  let g = params[i];

  // Bake only the world-space mip filter, as in the final PLY. The viewer
  // applies its own screen-space blur and corresponding opacity correction.
  let s = exp(g.scale.xyz);
  let sigma = sqrt(s * s + vec3f(g.scale.w * g.scale.w));
  let ratio = s / sigma;
  let alpha = (ratio.x * ratio.y * ratio.z) / (1.0 + exp(-g.position.w));
  let dc = (g.color.xyz - vec3f(0.5)) / SH_C0;
  splats[i] = ViewerGaussian(vec4f(g.position.xyz, alpha), vec4f(sigma, 0.0),
                            normalize(g.rotation), vec4f(dc, 0.0));

  // Strip the training padding without introducing WGSL's vec3 array stride.
  let b = bands[i];
  sh[i][0] = vec4f(b.sh1.xyz, b.sh2.x);
  sh[i][1] = vec4f(b.sh2.yz, b.sh3.xy);
  sh[i][2] = vec4f(b.sh3.z, b.sh4.xyz);
  sh[i][3] = vec4f(b.sh5.xyz, b.sh6.x);
  sh[i][4] = vec4f(b.sh6.yz, b.sh7.xy);
  sh[i][5] = vec4f(b.sh7.z, b.sh8.xyz);
}
