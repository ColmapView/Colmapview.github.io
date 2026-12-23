// These are specifications, not translations of the module under test. Use only
// the public buffer layout, declared dimensions/uniforms, WGSL constructors and
// builtins. In particular a mutant of a shader helper must not change its oracle.
// A returned contract is a proof *obligation*, never a successful receipt.
export function numerical(spec, expressions, bindings = spec.bindings) {
  const names = spec.output ? [spec.output]
    : Array.isArray(spec.outputs) ? spec.outputs : Object.keys(spec.outputs ?? {});
  if (names.length !== Object.keys(expressions).length ||
      !names.every(name => Object.hasOwn(expressions, name))) return null;
  const result = { ...spec, bindings };
  delete result.goal;
  delete result.expression;
  delete result.expressions;
  if (spec.output) result.expression = expressions[spec.output];
  else {
    result.outputs = names;
    result.expressions = expressions;
  }
  return result;
}

function preview(spec, shader) {
  const { params, bands, splats, sh } = spec.bindings;
  const count = params.elements;
  // createTrainingPreview publishes exactly the input prefix; the two output
  // allocations have reserve capacity. Only the numerical obligation is for
  // that prefix. Full allocation bounds/races belong to the unmodified safety
  // profile. Do not rebind if either output's extent could affect the program.
  if (bands.elements !== count || splats.elements < count || sh.elements < count ||
      /&\s*(?:splats|sh)\b/.test(shader)) return null;
  const width = c => `exp(params[i].scale.${c})`;
  const sigma = c => `sqrt(${width(c)} * ${width(c)} + params[i].scale.w * params[i].scale.w)`;
  const axes = ['x', 'y', 'z'];
  const mass = axes.map(c => `(${width(c)} / ${sigma(c)})`).join(' * ');
  const alpha = `(${mass}) / (1.0 + exp(-params[i].position.w))`;
  // SH0 is RGB relative to mid-grey in units of Y00. Higher coefficients
  // are an 8-by-3 row-major matrix, not eight padded vec3s in the viewer.
  const dc = '(params[i].color.xyz - vec3f(0.5)) / 0.2820947918';
  return numerical(spec, {
    splats: `ViewerGaussian(vec4f(params[i].position.xyz, ${alpha}),
      vec4f(${axes.map(sigma)}, 0.0), normalize(params[i].rotation), vec4f(${dc}, 0.0))`,
    sh: 'bands[i]',
  }, {
    ...spec.bindings,
    params: { ...params, nonzero_norms: ['rotation'] },
    splats: { ...splats, elements: count },
    sh: { ...sh, elements: count },
  });
}

// Balanced expressions avoid a linear parser stack. In a 64-lane reduction
// the root partitions even/odd leaves, then each half by the next higher bit.
function reduction(leaf, add, first = 0, stride = 1, limit = 64) {
  if (stride === limit) return leaf(first);
  return add(reduction(leaf, add, first, stride * 2, limit), reduction(leaf, add, first + stride, stride * 2, limit));
}

const sum = (a, b) => `(${a} + ${b})`;

function packedPsnr(spec) {
  const { params, partials, renderedPixels, groundTruthPixels } = spec.bindings;
  const n = params.values?.pixelCount;
  if (!Number.isInteger(n) || n < 1 || partials.elements !== Math.ceil(n / 64)) return null;
  // The historical example constrained *both* inputs to opaque white. Widen
  // the domain to every RGBA8 word, including transparent and valid black.
  function allWords(binding) {
    const copy = { ...binding };
    delete copy.min;
    delete copy.max;
    delete copy.range;
    return copy;
  }
  const expression = reduction(lane => {
    const index = `(64u * i + ${lane}u)`;
    const tail = (partials.elements - 1) * 64 + lane >= n;
    // select evaluates both branches. Never load beyond a partial group.
    const at = tail ? `min(${index}, ${n - 1}u)` : index;
    const valid = `${tail ? `${index} < ${n}u && ` : ''}(groundTruthPixels[${at}] >> 24u) != 0u`;
    const squares = [0, 8, 16].map(shift => {
      const channel = src => `i32((${src}[${at}] >> ${shift}u) & 255u)`;
      const delta = `(${channel('renderedPixels')} - ${channel('groundTruthPixels')})`;
      return `${delta} * ${delta}`;
    });
    return `select(vec2u(0u), vec2u(u32(${squares.join(' + ')}), 1u), ${valid})`;
  }, sum);
  return numerical(spec, { partials: expression }, {
    ...spec.bindings, renderedPixels: allWords(renderedPixels), groundTruthPixels: allWords(groundTruthPixels),
  });
}

function resize(spec) {
  // Sample texel centers, not corners. This checks the requested normalized
  // coordinates and mip level; sampler filtering/UNORM conversion are tested
  // separately on the GPU, not inferred from textureSampleLevel equivalence.
  const [width, height] = spec.bindings.targetTexture.dims;
  const uv = `vec2f((f32(x) + 0.5) / ${width}.0, (f32(y) + 0.5) / ${height}.0)`;
  return numerical(spec, { targetTexture: `textureSampleLevel(sourceTexture, sourceSampler, ${uv}, 0.0)` });
}

function metricReduction(spec) {
  const { inputPartials, outputPartials } = spec.bindings;
  const n = inputPartials.elements;
  if (spec.semantics !== 'u32-wrapping' || outputPartials.elements !== Math.ceil(n / 256)) return null;
  // Four independent base-2^32 integers, modulo 2^64. Compute each carry
  // from its low limbs, never by calling either of the shader's add helpers.
  const add = (a, b) => {
    const lo = sum(a.lo, b.lo);
    return { lo, hi: sum(sum(a.hi, b.hi), `select(0u, 1u, ${lo} < ${a.lo})`) };
  };
  function total(field) {
    const { lo, hi } = reduction(lane => {
      if (lane >= n) return { lo: '0u', hi: '0u' };
      const index = n <= 256 ? `${lane}u` : `(256u * i + ${lane}u)`;
      const tail = (outputPartials.elements - 1) * 256 + lane >= n;
      const at = tail ? `min(${index}, ${n - 1}u)` : index;
      const pair = `inputPartials[${at}].${field}`;
      const value = tail ? `select(vec2u(0u), ${pair}, ${index} < ${n}u)` : pair;
      return { lo: `${value}.x`, hi: `${value}.y` };
    }, add, 0, 1, 256);
    return `vec2u(${lo}, ${hi})`;
  }
  const fields = ['sumSquaredError', 'validPixelCount', 'ssimScaledSum', 'ssimWindowCount'];
  return numerical(spec, { outputPartials: `MetricPartial(${fields.map(total)})` });
}

// Count every matching key in the contiguous partition, independently of
// thread assignment, workgroup atomics, and the order of their updates.
function histogram(spec, bins) {
  const { uniforms, countBuffer, histograms } = spec.bindings;
  const u = uniforms.values;
  let count = u.count, groups = u.numWorkgroups;
  if (countBuffer) {
    const [lo, hi] = countBuffer.range ?? [];
    if (lo === undefined || lo !== hi) return null;
    count = Math.min(lo, u.maxCount);
    groups = Math.min(u.maxWorkgroups, Math.ceil(count / 256));
  }
  if (!Number.isInteger(groups) || groups < 1 || !Number.isInteger(count) || count < 1 ||
      histograms.elements !== bins * groups || !Number.isInteger(u.shift)) return null;
  const size = Math.ceil(count / groups);
  function range(begin, end) {
    if (end - begin > 1) {
      const mid = Math.floor((begin + end) / 2);
      return sum(range(begin, mid), range(mid, end));
    }
    const index = groups === 1 ? `${begin}u` : `((i / ${bins}u) * ${size}u + ${begin}u)`;
    const tail = (groups - 1) * size + begin >= count;
    const at = tail ? `min(${index}, ${count - 1}u)` : index;
    const digit = `((depths[${at}] >> ${u.shift}u) & ${bins - 1}u)`;
    return `select(0u, 1u, ${tail ? `${index} < ${count}u && ` : ''}${digit} == i % ${bins}u)`;
  }
  return numerical(spec, { histograms: range(0, size) });
}

// Degree-two, nonlinear RGB projection used by the captured viewer. Compose
// the projection Jacobian with the Gaussian's principal axes, rather than
// constructing and transforming a pair of covariance matrices. Uniforms not
// present in the profile stay symbolic, including camera matrices and planes.
// This is an ideal real-arithmetic target: no FP error budget or promise of
// bit-identical radii/keys near a rounding boundary. Plane separation and
// cullAlpha are NOT supplied here; missing denominator bounds must fail closed.
function viewerProjection(spec) {
  const u = spec.bindings.uniforms.values;
  if (u.shDegree !== 2 || u.linearOutput !== 0 || u.writeIndices !== 1 || u.antialiasing !== 1) return null;
  const g = 'gaussians[i]';
  const view = `(uniforms.viewMatrix * vec4f(${g}.position, 1.0))`;
  const clip = `(uniforms.projMatrix * ${view})`;
  const basis = 'mat3x3f(uniforms.viewMatrix[0].xyz, uniforms.viewMatrix[1].xyz, uniforms.viewMatrix[2].xyz)';
  const q = `${g}.rotation`;
  // R = I + 2w[v]x + 2[v]x^2, where [v]x denotes cross product with v.
  const rotation = `mat3x3f(${['vec3f(1,0,0)', 'vec3f(0,1,0)', 'vec3f(0,0,1)'].map(e =>
    `${e} + 2.0 * cross(${q}.yzw, ${q}.x * ${e} + cross(${q}.yzw, ${e}))`)})`;
  // Totalize eager select operands for the orthographic and culled branches.
  const nonzero = x => `select(1.0, ${x}, ${x} != 0.0)`;
  const z = nonzero(`${view}.z`);
  const row = (eye, axis, focal) => {
    const pinhole = `((${eye} - vec3f(0.0, 0.0, ${view}.${axis} / ${z})) / ${z})`;
    const j = `select(${pinhole}, ${eye}, uniforms.cameraModel == 1u)`;
    return `(uniforms.viewport.${focal} * (${j} * ${basis} * ${rotation}) * ${g}.scale)`;
  };
  const x = row('vec3f(1,0,0)', 'x', 'z'), y = row('vec3f(0,1,0)', 'y', 'w');
  const xx = `dot(${x}, ${x})`, xy = `dot(${x}, ${y})`, yy = `dot(${y}, ${y})`;
  const trace = `(${xx} + ${yy})`;
  const area = `cross(${x}, ${y})`;
  const raw = `dot(${area}, ${area})`;
  const det = `(${raw} + uniforms.eps2d * (${trace} + uniforms.eps2d))`;
  const compensation = `sqrt(max(0.0, ${raw} / ${nonzero(det)}))`;
  const ellipse = `0.5 * (${trace} + length(vec2f(${xx} - ${yy}, 2.0 * ${xy}))) + uniforms.eps2d`;
  const support = `min(3.33, sqrt(2.0 * log(max(1.0, ${g}.opacity * ${compensation} / uniforms.cullAlpha))))`;
  const radius = `ceil(${support} * sqrt(max(0.0, ${ellipse})))`;
  const visible = `(${view}.z <= uniforms.cullNear && abs(${clip}.z) <= ${clip}.w &&
    all(abs(${clip}.xy) <= vec2f(uniforms.cullMargin * ${clip}.w)) && ${det} > 0.0 && ${radius} > 0.0)`;
  const center = `uniforms.viewport.xy * (vec2f(0.5) + vec2f(0.5, -0.5) * ${clip}.xy / ${nonzero(`${clip}.w`)})`;
  const conic = `(vec3f(${yy} + uniforms.eps2d, -${xy}, ${xx} + uniforms.eps2d) / ${nonzero(det)})`;
  const ray = `(${g}.position - uniforms.camPos)`;
  const dir = `(${ray} / ${nonzero(`length(${ray})`)})`;
  const a = `${dir}.x`, b = `${dir}.y`, c = `${dir}.z`;
  const sh = [`-0.48860251190292 * ${b}`, `0.48860251190292 * ${c}`, `-0.48860251190292 * ${a}`,
    `1.092548430592079 * ${a} * ${b}`, `-1.092548430592079 * ${b} * ${c}`,
    `(0.9461746957575601 * ${c} * ${c} - 0.3153915652525201)`, `-1.092548430592079 * ${a} * ${c}`,
    `0.5462742152960395 * (${a} * ${a} - ${b} * ${b})`];
  const terms = sh.map((basis, k) => {
    const rgb = [0, 1, 2].map(j => `shCoeffs[24u * i + ${3 * k + j}u]`);
    return `(${basis}) * vec3f(${rgb})`;
  });
  const color = `clamp(vec3f(0.5) + 0.2820947917738781 * ${g}.sh0 + ${terms.join(' + ')}, vec3f(0.0), vec3f(1.0))`;
  const fields = [center, `-${view}.z`, radius, conic, compensation, `vec4f(${color}, ${g}.opacity)`];
  const zero = ['vec2f()', '0.0', '0.0', 'vec3f()', '0.0', 'vec4f()'];
  const distance = `(-${view}.z - uniforms.nearPlane) / max(uniforms.farPlane - uniforms.nearPlane, 1e-6)`;
  return numerical(spec, {
    indices: 'i',
    depths: `u32(4294967040.0 * clamp(${distance}, 0.0, 1.0))`,
    splatData: `SplatData(${fields.map((field, k) => `select(${zero[k]}, ${field}, ${visible})`)})`,
  });
}

function tensorRaster(spec) {
  const p = spec.bindings.params.values;
  // One RGB camera, no background. The four-element model permits a direct
  // sum over all layers rather than simulating the in-place accumulation.
  if (p.cameraCount !== 1 || p.renderMode !== 0 || p.backgroundMode !== 0 || p.sourceChannels !== 3 ||
      p.outputChannels !== 3 || p.gaussianCount !== 4 || p.alphaThreshold !== 0) return null;
  function composite(pixel, channel) {
    const center = `(vec2f(f32(${pixel} % ${p.width}u), f32(${pixel} / ${p.width}u)) + vec2f(0.5))`;
    let transmission = '1.0';
    const terms = [];
    for (let k = 0; k < p.gaussianCount; k++) {
      const id = `sortedIndices[${k}u]`;
      // Don't assume the list is a permutation, or even in range. Mask empty
      // entries in the reference; shader-side OOB must still fail safety.
      const at = `min(${id}, ${p.gaussianCount - 1}u)`;
      const g = `projected[${at}]`;
      const delta = `(${center} - ${g}.meanRadius.xy)`;
      const q = `mat2x2f(${g}.depthConic.yz, ${g}.depthConic.zw)`;
      const sigma = `(0.5 * dot(${delta}, ${q} * ${delta}))`;
      const inside = `(${id} < ${p.gaussianCount}u && all(${g}.meanRadius.zw > vec2f(0.0)) &&
        all(abs(${delta}) <= ${g}.meanRadius.zw) && ${sigma} >= 0.0)`;
      const alpha = `select(0.0, clamp(opacities[${at}] * exp(-max(0.0, ${sigma})), 0.0, 0.99), ${inside})`;
      const value = channel ? `features[3u * ${at} + ${channel}]` : '1.0';
      terms.push(`select(0.0, ${value} * ${alpha} * ${transmission}, ${transmission} > 0.0001)`);
      // Once below the cutoff this non-increasing product cannot revive.
      transmission += ` * (1.0 - ${alpha})`;
    }
    return terms.join(' + ');
  }
  return numerical(spec, { renderColors: composite('(i / 3u)', 'i % 3u'), renderAlphas: composite('i') });
}

export function withReferences(spec, shader, profilePath) {
  const profile = profilePath.replaceAll('\\', '/').match(/(?:^|\/)(compute|vendor\/specs)\/(\d+)-[^/]+\.json$/);
  if (!profile || /-mutant\b/.test(profilePath)) return null;
  const id = profile[2];
  if (profile[1] === 'compute') {
    if (id === '01' && spec.entry === 'packPreview') return preview(spec, shader);
    if (spec.entry !== 'main') return null;
    if (id === '17') return packedPsnr(spec);
    if (id === '18') return resize(spec);
    if (id === '20') return metricReduction(spec);
    // 19: a tile needs 64 overlapping, masked 11x11 moment estimates. The
    // expression DSL has no shared temporaries and can't reference workgroup
    // rows. Differential tests evaluate the independent 2-D definition.
    return null;
  }
  if (spec.entry !== 'main') return null;
  switch (id) {
    case '07': return viewerProjection(spec);
    case '08': case '11': return histogram(spec, 256);
    case '14': return numerical(spec, { depthsOut: 'depthsIn[i]', indicesOut: 'indicesIn[i]' });
    case '21': return tensorRaster(spec);
    case '26': return histogram(spec, 16);
    case '36': return numerical(spec, { isectKeys: '0xffffffffu', tileOffsets: '0xffffffffu' });
    // In-place transforms require a pre-dispatch snapshot, atomic outputs
    // have no value claim, and scatter requires a relation to a preceding
    // scan. Never use a writable binding itself as its reference value.
    default: return null;
  }
}
