import { numerical } from './references.mjs';

// Every expression describes a complete output element, including preserved
// fields and inactive slots. Reads of these RW arrays denote dispatch-entry
// values; an array outside the output list must remain read-only in this pass.
function poststate(spec, prestate, expressions) {
  const contract = numerical(spec, expressions);
  if (contract) contract.prestate = prestate;
  return contract;
}

// The expression language has no fold or shared temporaries. Keep the tree
// shallow and expand only small, known extents.
function fold(n, term, combine, start = 0) {
  if (n === 1) return term(start);
  const left = Math.floor(n / 2);
  return combine(fold(left, term, combine, start), fold(n - left, term, combine, start + left));
}
const plus = (a, b) => `(${a} + ${b})`;
const minimum = (a, b) => `min(${a}, ${b})`;
const positive = n => Number.isInteger(n) && n > 0;

function liveCount(frame) {
  return frame.values?.count ?? frame.ranges?.count?.[1];
}

function resetOpacity(spec) {
  const { frame, gaussians, moments } = spec.bindings;
  const count = liveCount(frame);
  if (!positive(count) || count > gaussians.elements || count > moments.elements) return null;
  // Reduce the probability by a factor of ten (subject to its floor), then
  // map back to log odds. Only the corresponding optimizer word is reset.
  const p = 'max(1e-5, 0.1 / (1.0 + exp(-gaussians[i].position.w)))';
  const logit = `log(${p}) - log(1.0 - ${p})`;
  return poststate(spec, ['gaussians', 'moments'], {
    gaussians: `Gaussian(vec4f(gaussians[i].position.xyz, select(gaussians[i].position.w, ${logit}, i < frame.count)),
      gaussians[i].scale, gaussians[i].rotation, gaussians[i].color)`,
    moments: `Moments(vec4u(moments[i].position.xyz, select(moments[i].position.w, 0u, i < frame.count)),
      moments[i].scale, moments[i].rotation, moments[i].color)`,
  });
}

function smoothGaussians(spec) {
  const { frame, params, cameras } = spec.bindings;
  const count = liveCount(frame);
  if (!positive(count) || count > params.elements || !positive(cameras.elements) || cameras.elements > 64 ||
      !Number.isFinite(spec.overrides?.sigmaScale)) return null;
  // The nearest visible camera minimizes scaled depth z / max(fx, fy). Test
  // the four signed frustum half-spaces without a perspective divide.
  const nearest = fold(cameras.elements, k => {
    const camera = `cameras[${k}u]`;
    const axis = c => `dot(${camera}.row${c}, vec4f(params[i].position.xyz, 1.0))`;
    const z = axis('Z');
    const sides = `(vec2f(${axis('X')}, ${axis('Y')}).xyxy - ${z} * ${camera}.slopes)`;
    const visible = `${z} >= 0.1 && all(${sides} * vec4f(1.0, 1.0, -1.0, -1.0) >= vec4f(0.0))`;
    return `select(1e30, ${z} * ${camera}.invFocal.x, ${visible})`;
  }, minimum);
  const sigma = `select(0.0, ${nearest} * sigmaScale, ${nearest} < 1e30)`;
  return poststate(spec, ['params'], {
    params: `Gaussian(params[i].position, vec4f(params[i].scale.xyz, select(params[i].scale.w, ${sigma}, i < frame.count)),
      params[i].rotation, params[i].color)`,
  });
}

// Extend the image by its boundary pixels, in image coordinates rather than
// invocation or workgroup coordinates. Saturate before unsigned subtraction.
function pixel(dx, dy) {
  function shift(coord, delta, size) {
    if (delta < 0) return `(max(${coord}, ${-delta}u) - ${-delta}u)`;
    if (delta > 0) return `min(${coord} + ${delta}u, ${size} - 1u)`;
    return coord;
  }
  if (!dx && !dy) return 'i';
  const x = shift('(i % frame.width)', dx, 'frame.width');
  const y = shift('(i / frame.width)', dy, 'frame.height');
  return `(${y} * frame.width + ${x})`;
}

function sobel(spec, pixels) {
  const { stBase, stImage } = spec.bindings;
  if (stImage.elements < pixels || stBase.elements !== pixels) return null;
  // Tensor of the RGB gradients. Each Sobel stencil is a central difference
  // along one axis and the unnormalized binomial [1,2,1] along the other.
  function gradient(vertical) {
    const tap = (d, s) => `stImage[${vertical ? pixel(s, d) : pixel(d, s)}].xyz`;
    const diff = s => `(${tap(1, s)} - ${tap(-1, s)})`;
    return `(${diff(-1)} + 2.0 * ${diff(0)} + ${diff(1)})`;
  }
  const x = gradient(false), y = gradient(true);
  return poststate(spec, ['stImage'], { stBase: `vec4f(dot(${x}, ${x}), dot(${x}, ${y}), dot(${y}, ${y}), 0.0)` });
}

function structure(spec) {
  const { frame, stBlur, stHorizontal, stBase, stImage, photos } = spec.bindings;
  const { width, height } = frame.values ?? {};
  if (!positive(width) || !positive(height)) return null;
  const pixels = width * height;
  if (spec.entry === 'structureSobel') return sobel(spec, pixels);
  const rows = spec.entry === 'structureRows';
  if (!rows && spec.entry !== 'structureColumns') return null;
  const { stage, radius, level } = stBlur.values ?? {};
  if (![0, 1, 2, 3].includes(stage) || ![0, 1, 2, 3].includes(level) ||
      !Number.isInteger(radius) || radius < 0 || radius >= 42) return null;
  // BASE columns update a global atomic peak; INTEGRATE reads that peak.
  // Neither has a value contract in the non-atomic prestate language.
  const cascade = stage === 0 || stage === 2;
  if (!rows && !cascade) return null;
  if ((rows || stage === 2) && (cascade ? (level ? stImage : photos) : stBase).elements < pixels) return null;
  if (rows ? stHorizontal.elements !== pixels : stHorizontal.elements < pixels) return null;
  const image = at => level ? `stImage[${at}]` : `unpack4x8unorm(photos[${at}])`;
  // Full 1-D convolution, with independent taps for RGB and the fourth
  // channel. Taps remain symbolic; no Gaussian weights are guessed here.
  const value = fold(2 * radius + 1, k => {
    const d = k - radius;
    const at = rows ? pixel(d, 0) : pixel(0, d);
    const sample = rows ? (cascade ? image(at) : `stBase[${at}]`) : `stHorizontal[${at}]`;
    return `(stBlur.taps[${Math.abs(d)}u].xxxy * ${sample})`;
  }, plus);
  if (rows) return poststate(spec, ['stImage', 'stBase'], { stHorizontal: value });
  const outputs = {};
  if (stage === 0 || level < 3) {
    if (stImage.elements !== pixels) return null;
    outputs.stImage = value;
  }
  if (stage === 2) {
    if (stBase.elements !== pixels) return null;
    outputs.stBase = `vec4f(stBase[i].xyz, distance(${image('i')}.xyz, ${value}.xyz))`;
  }
  // Include the non-atomic RW inputs of all statically reachable helpers,
  // even the stage-dependent ones. The full binding set (including stPeak)
  // is unchanged, and any reachable write outside outputs must fail proof.
  return poststate(spec, ['stHorizontal', 'stImage', 'stBase', 'stField'], outputs);
}

function singlePartitionScan(spec, bins) {
  const { uniforms, countBuffer, histograms, globalOffsets } = spec.bindings;
  const u = uniforms.values;
  if (countBuffer) {
    if (u.maxWorkgroups !== 1 || !positive(u.maxCount) || !positive(countBuffer.range?.[0])) return null;
  } else if (u.numWorkgroups !== 1) return null;
  if (histograms.elements !== bins || globalOffsets.elements !== bins) return null;
  // With one occupied partition both outputs are the number of keys with a
  // strictly smaller digit. No assumption about the distribution of counts.
  const prefix = fold(bins - 1, k => `select(0u, histograms[${k}u], ${k}u < i)`, plus);
  return poststate(spec, ['histograms'], { histograms: prefix, globalOffsets: prefix });
}

function bitonicStage(spec) {
  const { uniforms, depths, indices } = spec.bindings;
  const { count, j, k } = uniforms.values;
  const powerOfTwo = n => positive(n) && (n & (n - 1)) === 0;
  if (!powerOfTwo(j) || !powerOfTwo(k) || j >= k || count % (2 * j) !== 0 ||
      depths.elements !== count || indices.elements !== count) return null;
  // The two stage bits determine the rank at this output. Keep both indices
  // in their original positions on an equal-key comparison.
  const other = '(i ^ uniforms.j)';
  const pair = `depths[i], depths[${other}]`;
  const low = '((i & uniforms.j) == 0u) == ((i & uniforms.k) == 0u)';
  const key = `select(max(${pair}), min(${pair}), ${low})`;
  return poststate(spec, ['depths', 'indices'], {
    depths: key, indices: `select(indices[${other}], indices[i], ${key} == depths[i])`,
  });
}

function offsetEncode(spec) {
  const { counter, isectKeys } = spec.bindings;
  const limit = counter.range?.[1];
  if (!positive(limit) || limit > 256 || limit > isectKeys.elements) return null;
  // First occurrence in the live prefix, preserving empty offsets. This does
  // not grant the shader sorted keys, valid tile IDs, or unique writers.
  const first = fold(limit, k =>
    `select(${limit}u, ${k}u, ${k}u < counter[0] && (isectKeys[${k}u] >> 16u) == i)`, minimum);
  return poststate(spec, ['tileOffsets'], { tileOffsets: `select(tileOffsets[i], ${first}, ${first} < ${limit}u)` });
}

function offsetFix(spec) {
  const { params, tileOffsets } = spec.bindings;
  const tiles = params.values?.[0];
  if (!positive(tiles) || tiles > 256 || tileOffsets.elements !== tiles + 1) return null;
  // Find the nearest nonempty tile at or to the right of i, by *index*,
  // not by offset value. The sentinel terminates even an entirely empty row.
  const next = fold(tiles, k =>
    `select(${tiles}u, ${k}u, i <= ${k}u && tileOffsets[${k}u] != 0xffffffffu)`, minimum);
  return poststate(spec, ['tileOffsets'], {
    tileOffsets: `select(tileOffsets[${next}], counter[0], ${next} == ${tiles}u)`,
  });
}

// The runner already matches the captured module. No part of these targets
// depends on the shader text, even if an implementation helper is mutated.
export function extraReference(spec, shader, id) {
  if (spec.goal !== 'safety') return null;
  if (spec.semantics === 'f32-real') {
    if (id === '02' && spec.entry === 'resetOpacity') return resetOpacity(spec);
    if (id === '05' && spec.entry === 'smoothGaussians') return smoothGaussians(spec);
    if (id === '06') return structure(spec);
    return null;
  }
  if (spec.entry !== 'main' || !['u32-checked', 'u32-wrapping'].includes(spec.semantics)) return null;
  switch (id) {
    case '12': return singlePartitionScan(spec, 256);
    case '22': return bitonicStage(spec);
    case '27': return singlePartitionScan(spec, 16);
    case '34': return offsetEncode(spec);
    case '35': return offsetFix(spec);
    // 09 and 24 need full prefixes of hundreds of thousands and 65,536
    // counts, respectively. A small subscan would not cover the output.
    default: return null;
  }
}
