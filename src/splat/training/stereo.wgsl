// Rows of the world-to-camera rotation; the three w lanes hold the world
// camera center. Pixel centers are half-integers, including after undistortion.
struct Camera {
  right: vec4f, down: vec4f, forward: vec4f, lens: vec4f,
  size: vec2f, layer: i32,
}
struct Rig {
  anchor: Camera, partner: Camera, witness: Camera, sphere: vec4f,
  grid: vec2u, start: u32, maxDepth: f32,
}
@group(0) @binding(0) var<uniform> rig: Rig;
@group(0) @binding(1) var photos: texture_2d_array<f32>;
@group(0) @binding(2) var bilinear: sampler;
@group(0) @binding(3) var<storage, read> points: array<f32>;
@group(0) @binding(4) var<storage, read_write> covered: array<atomic<u32>>;
@group(0) @binding(5) var<storage, read_write> matches: array<vec2f>;
@group(0) @binding(6) var<storage, read_write> depths: array<f32>;

fn center(cam: Camera) -> vec3f { return vec3f(cam.right.w, cam.down.w, cam.forward.w); }
fn rotate(cam: Camera, v: vec3f) -> vec3f {
  return vec3f(dot(cam.right.xyz, v), dot(cam.down.xyz, v), dot(cam.forward.xyz, v));
}
fn ray(cam: Camera, pixel: vec2f) -> vec3f {
  let uv = (pixel - cam.lens.zw) / cam.lens.xy;
  return cam.right.xyz * uv.x + cam.down.xyz * uv.y + cam.forward.xyz;
}
fn project(cam: Camera, world: vec3f) -> vec3f {
  let v = rotate(cam, world - center(cam));
  if (v.z <= 0.0) { return vec3f(0.0); }
  return vec3f(cam.lens.xy * (v.xy / v.z) + cam.lens.zw, v.z);
}
fn inside(cam: Camera, uv: vec2f, margin: vec2f) -> bool {
  return all(uv >= margin) && all(uv <= cam.size - margin);
}
fn pixelAt(site: vec2u) -> vec2f { return vec2f((site + 1u) * STRIDE) + 0.5; }
fn rgb(cam: Camera, uv: vec2f) -> vec3f {
  return textureSampleLevel(photos, bilinear, uv / vec2f(textureDimensions(photos)), cam.layer, 0.0).rgb;
}
fn gray(cam: Camera, uv: vec2f) -> f32 {
  return dot(rgb(cam, uv), vec3f(0.299, 0.587, 0.114));
}

@compute @workgroup_size(128)
fn projectSparse(@builtin(global_invocation_id) id: vec3u) {
  let p = 6u * id.x;
  if (p >= arrayLength(&points)) { return; }
  let uv = project(rig.anchor, vec3f(points[p], points[p + 1u], points[p + 2u]));
  if (uv.z <= 0.0 || !inside(rig.anchor, uv.xy, vec2f(0.0))) { return; }
  let site = round((uv.xy - pixelAt(vec2u(0u))) / f32(STRIDE));
  let cell = vec2u(clamp(site, vec2f(0.0), vec2f(rig.grid - 1u)));
  atomicStore(&covered[cell.y * rig.grid.x + cell.x], 1u);
}

struct Window { axial: vec4f, diagonal: vec4f, mid: f32 }
fn gather(cam: Camera, p: vec2f, x: vec2f, y: vec2f) -> Window {
  return Window(
    vec4f(gray(cam, p - x), gray(cam, p + x), gray(cam, p - y), gray(cam, p + y)),
    vec4f(gray(cam, p - x - y), gray(cam, p + x - y), gray(cam, p - x + y), gray(cam, p + x + y)),
    gray(cam, p));
}
// Partial mean subtraction tolerates exposure differences without making
// unrelated flat patches appear to be perfect matches.
fn energy(a: Window, b: Window, compensation: f32) -> f32 {
  let x = a.axial - b.axial;
  let y = a.diagonal - b.diagonal;
  let z = a.mid - b.mid;
  let sum = dot(x + y, vec4f(1.0)) + z;
  return dot(x, x) + dot(y, y) + z * z - compensation * sum * sum / 9.0;
}

// Search along the actual epipolar line, not the horizontal image row. For a
// source depth Z the destination position is Z*r + t, so the pixel displacement
// from the point at infinity is epipolar / (Z*r.z + t.z). This handles vertical
// baselines, different calibrations and camera roll without rectified images.
fn search(src: Camera, dst: Camera, p: vec2f) -> vec2f {
  let r = rotate(dst, ray(src, p));
  if (r.z <= 0.0) { return vec2f(0.0); }
  let t = rotate(dst, center(src) - center(dst));
  let slope = r.xy / r.z;
  let epipolar = dst.lens.xy * (t.xy - slope * t.z);
  let span = length(epipolar);
  if (span <= 0.0) { return vec2f(0.0); }
  let direction = epipolar / span;
  let start = dst.lens.zw + dst.lens.xy * slope;
  let a = gather(src, p, vec2f(1.5, 0.0), vec2f(0.0, 1.5));
  let contrast = energy(a, Window(), 1.0);
  if (contrast < 0.0006 || a.mid < 3.0 / 255.0) { return vec2f(0.0); }
  let du = rotate(dst, src.right.xyz) * (1.5 / src.lens.x);
  let dv = rotate(dst, src.down.xyz) * (1.5 / src.lens.y);
  let limit = u32(clamp(max(dst.size.x, dst.size.y) / 6.0, 24.0, 128.0));
  var older = 10.0;
  var previous = 10.0;
  var best = 10.0;
  var second = 10.0;
  var disparity = 0.0;
  for (var d = 0u; d <= limit + 1u; d++) {
    let q = start + f32(d) * direction;
    // First-order fronto-parallel warp of the support window at this depth.
    let ratio = (1.0 - t.z * f32(d) / span) / r.z;
    let uv = (q - dst.lens.zw) / dst.lens.xy;
    let dx = (du.xy - du.z * uv) * ratio * dst.lens.xy;
    let dy = (dv.xy - dv.z * uv) * ratio * dst.lens.xy;
    var cost = 10.0;
    if (ratio > 0.0 && inside(dst, q, abs(dx) + abs(dy) + 0.5)) {
      cost = energy(a, gather(dst, q, dx, dy), 0.7);
    }
    // Compare distinct local minima, then fit a subpixel parabola to the
    // winning triplet. No image-sized cost volume is materialized.
    if (previous <= older && previous < cost) {
      if (previous < best) {
        second = best;
        best = previous;
        let curvature = max(older + cost - 2.0 * previous, 1e-8);
        disparity = f32(d) - 1.0 + 0.5 * (older - cost) / curvature;
      } else {
        second = min(second, previous);
      }
    }
    older = previous;
    previous = cost;
  }
  if (disparity <= 3.0 || best >= 0.81 * second || best > 0.015 + 0.5 * contrast) { return vec2f(0.0); }
  return vec2f((span / disparity - t.z) / r.z, disparity);
}

fn verifiedDepth(p: vec2f) -> vec2f {
  if (rig.maxDepth == 0.0) { return vec2f(0.0); }
  let f = search(rig.anchor, rig.partner, p);
  if (f.x <= 0.0 || f.x >= rig.maxDepth) { return vec2f(0.0); }
  let world = center(rig.anchor) + f.x * ray(rig.anchor, p);
  let q = project(rig.partner, world);
  let w = project(rig.witness, world);
  if (!inside(rig.partner, q.xy, vec2f(2.0)) || !inside(rig.witness, w.xy, vec2f(0.5))) { return vec2f(0.0); }
  let color = rgb(rig.anchor, p);
  if (any(abs(color - rgb(rig.partner, q.xy)) > vec3f(32.0 / 255.0))
    || dot(abs(color - rgb(rig.witness, w.xy)), vec3f(1.0 / 3.0)) > 18.0 / 255.0) { return vec2f(0.0); }
  let back = search(rig.partner, rig.anchor, q.xy);
  if (back.x <= 0.0) { return vec2f(0.0); }
  let reprojection = project(rig.anchor, center(rig.partner) + back.x * ray(rig.partner, q.xy));
  if (reprojection.z <= 0.0 || distance(reprojection.xy, p) >= 1.2) { return vec2f(0.0); }
  return f;
}

@compute @workgroup_size(8, 8)
fn matchStereo(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= rig.grid)) { return; }
  matches[id.y * rig.grid.x + id.x] = verifiedDepth(pixelAt(id.xy));
}

fn localColor(cam: Camera, p: vec2f) -> vec3f {
  let x = vec2f(1.5, 0.0);
  let y = x.yx;
  return (rgb(cam, p) + rgb(cam, p - x) + rgb(cam, p + x) + rgb(cam, p - y) + rgb(cam, p + y)) * 0.2;
}
fn colorError(cam: Camera, world: vec3f, color: vec3f) -> f32 {
  let q = project(cam, world);
  if (!inside(cam, q.xy, vec2f(2.0))) { return 1.0; }
  return dot(abs(color - localColor(cam, q.xy)), vec3f(1.0 / 3.0));
}
// Low-parallax/textureless sky and foliage are poor triangulation targets.
// Intersect the ray with a common distant shell, accepting it only when a
// second photograph closely agrees, or both neighbors support the local color.
fn distantDepth(p: vec2f) -> f32 {
  let origin = center(rig.anchor);
  let delta = origin - rig.sphere.xyz;
  let direction = ray(rig.anchor, p);
  let a = dot(direction, direction);
  let b = dot(delta, direction);
  let c = dot(delta, delta) - rig.sphere.w * rig.sphere.w;
  let z = (sqrt(b * b - a * c) - b) / a;
  let world = origin + z * direction;
  let color = localColor(rig.anchor, p);
  let left = colorError(rig.partner, world, color);
  let right = colorError(rig.witness, world, color);
  if (min(left, right) < 18.0 / 255.0 || max(left, right) < 32.0 / 255.0) { return -z; }
  return 0.0;
}

@compute @workgroup_size(8, 8)
fn selectDepth(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= rig.grid)) { return; }
  let site = id.y * rig.grid.x + id.x;
  let hit = matches[site];
  var occupied = false;
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let xy = vec2i(id.xy) + vec2i(x, y);
      if (any(xy < vec2i(0)) || any(xy >= vec2i(rig.grid))) { continue; }
      let k = u32(xy.y) * rig.grid.x + u32(xy.x);
      let other = matches[k];
      occupied = occupied || other.x > 0.0 || atomicLoad(&covered[k]) != 0u;
      // Suppress isolated disparity speckles but retain thin connected edges.
      if (k != site && hit.x > 0.0 && other.x > 0.0 && abs(hit.y - other.y) < 2.0 + 0.03 * hit.y) {
        depths[rig.start + site] = hit.x;
        return;
      }
    }
  }
  if (!occupied) { depths[rig.start + site] = distantDepth(pixelAt(id.xy)); }
}
