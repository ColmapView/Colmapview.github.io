struct FilterCamera {
  rowX: vec4f,
  rowY: vec4f,
  rowZ: vec4f,
  slopes: vec4f,
}

override sigmaPerDepth: f32;
@group(0) @binding(0) var<storage, read> cameras: array<FilterCamera>;
@group(0) @binding(1) var<storage, read_write> params: array<Gaussian>;
@group(0) @binding(2) var<uniform> frame: Frame;

@compute @workgroup_size(PROJECTION_GROUP)
fn smoothGaussians(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= frame.count) { return; }
  let point = vec4f(params[id.x].position.xyz, 1.0);
  // Every lane in a wave visits the same camera. Reject worse depths before
  // checking its frustum; an unseen splat needs no smoothing.
  var nearest = 0.0;
  for (var i = 0u; i < arrayLength(&cameras); i++) {
    let z = dot(cameras[i].rowZ, point);
    if (z <= 0.2 || (nearest > 0.0 && z >= nearest)) { continue; }
    let xy = vec2f(dot(cameras[i].rowX, point), dot(cameras[i].rowY, point));
    let bounds = z * cameras[i].slopes;
    if (all(xy >= bounds.xy) && all(xy <= bounds.zw)) { nearest = z; }
  }
  params[id.x].scale.w = nearest * sigmaPerDepth;
}
