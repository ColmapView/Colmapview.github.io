struct FilterCamera {
  rowX: vec4f,
  rowY: vec4f,
  rowZ: vec4f,
  slopes: vec4f,
  invFocal: vec4f, // x = 1 / max(fx, fy)
}

override sigmaScale: f32;
const MIN_SCALE = 1e-6;
const MAX_SCALE = 16.0;
@group(0) @binding(0) var<storage, read> cameras: array<FilterCamera>;
@group(0) @binding(1) var<storage, read_write> params: array<Gaussian>;
@group(0) @binding(2) var<uniform> frame: Frame;

// Cooperative workgroup camera tile: 128 cameras * 80 B = 10,240 B shared memory.
var<workgroup> cameraTile: array<FilterCamera, PROJECTION_GROUP>;

@compute @workgroup_size(PROJECTION_GROUP)
fn smoothGaussians(@builtin(global_invocation_id) id: vec3u,
                   @builtin(local_invocation_index) lane: u32) {
  let isLive = id.x < frame.count;
  var point = vec4f(0.0, 0.0, 0.0, 1.0);
  if (isLive) { point = vec4f(params[id.x].position.xyz, 1.0); }
  let total = arrayLength(&cameras);
  // Every lane in a wave visits the same camera. Reject worse z/f before
  // checking its frustum; an unseen splat needs no smoothing.
  let near = max(1e-4, 0.005 * frame.extent);
  var nearest = 1e30;
  for (var base = 0u; base < total; base += PROJECTION_GROUP) {
    let tileCount = min(PROJECTION_GROUP, total - base);
    if (lane < tileCount) {
      cameraTile[lane] = cameras[base + lane];
    }
    workgroupBarrier();
    if (isLive) {
      for (var i = 0u; i < tileCount; i++) {
        let cam = cameraTile[i];
        let z = dot(cam.rowZ, point);
        if (z < near) { continue; }
        let scaled = z * cam.invFocal.x;
        if (scaled >= nearest) { continue; }
        let xy = vec2f(dot(cam.rowX, point), dot(cam.rowY, point));
        let bounds = z * cam.slopes;
        if (all(xy >= bounds.xy) && all(xy <= bounds.zw)) { nearest = scaled; }
      }
    }
    workgroupBarrier();
  }
  if (isLive) {
    let newW = select(0.0, nearest * sigmaScale, nearest < 1e30);
    let oldW = params[id.x].scale.w;
    if (frame.step > 1u && newW != oldW) {
      let oldScale = params[id.x].scale.xyz;
      let oldS = exp(oldScale);
      let oldS2 = oldS * oldS;
      let minS = max(1e-15, frame.extent * MIN_SCALE);
      let maxS = max(minS, frame.extent * MAX_SCALE);
      let bounds = log(vec2f(minS, maxS));
      var targetW = 0.0;
      var nextScale = oldScale;
      if (newW == 0.0) {
        // Clear filter when unseen, folding old filter variance into world scale.
        targetW = 0.0;
        let s2 = clamp(oldS2 + vec3f(oldW * oldW), vec3f(minS * minS), vec3f(maxS * maxS));
        nextScale = clamp(0.5 * log(max(vec3f(1e-30), s2)), vec3f(bounds.x), vec3f(bounds.y));
      } else if (oldW > 0.0) {
        targetW = clamp(newW, oldW * 0.8, oldW * 1.25);
        let delta2 = oldW * oldW - targetW * targetW;
        let s2 = clamp(oldS2 + vec3f(delta2), vec3f(minS * minS), vec3f(maxS * maxS));
        nextScale = clamp(0.5 * log(max(vec3f(1e-30), s2)), vec3f(bounds.x), vec3f(bounds.y));
      } else {
        targetW = newW;
      }
      // Conserve rendered alpha * prod(s / sigma) across (oldScale, oldW) -> (nextScale, targetW).
      let newS = exp(nextScale);
      let newS2 = newS * newS;
      let oldRatio = oldS * inverseSqrt(max(vec3f(1e-30), oldS2 + vec3f(oldW * oldW)));
      let newRatio = newS * inverseSqrt(max(vec3f(1e-30), newS2 + vec3f(targetW * targetW)));
      let oldMass = oldRatio.x * oldRatio.y * oldRatio.z;
      let newMass = newRatio.x * newRatio.y * newRatio.z;
      if (newMass > 0.0 && oldMass > 0.0) {
        let oldLogit = params[id.x].position.w;
        let oldAlpha = 1.0 / (1.0 + exp(-oldLogit));
        let newAlpha = clamp(oldAlpha * (oldMass / newMass), 1e-5, 1.0 - 1e-5);
        params[id.x].position.w = clamp(log(newAlpha / (1.0 - newAlpha)), -10.0, 10.0);
      }
      params[id.x].scale = vec4f(nextScale, targetW);
    } else if (newW != oldW) {
      params[id.x].scale.w = newW;
    }
  }
}
