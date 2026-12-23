// The runner matches the captured WGSL by SHA before calling this module. These
// are additional *safety* contracts; never change the dispatch, binding sizes,
// aliases, overrides or semantics of the original profile.
const projection = {
  projectGaussians: ['projected', 'derivatives'],
  updateGaussians: ['gaussians', 'moments', 'history', 'bands', 'bandMoments'],
};
const scatter = { main: ['depthsOut', 'indicesOut'] };
// Stores and modifying atomics, including those in helpers. In particular,
// atomicLoad and a read_write declaration alone do not make an output.
const writes = {
  '00': { projectSparse: ['covered'], selectDepth: ['depths'], matchStereo: ['matches'] },
  '01': { packPreview: ['splats', 'sh'] },
  '02': {
    ...projection,
    prepareCoast: ['coastTable'],
    resetOpacity: ['gaussians', 'moments'],
    classifyGaussians: ['growth', 'candidates'],
    budgetGrowth: ['growth'],
    collectVacancies: ['growth', 'vacancies'],
    compactGaussians: ['gaussians', 'moments', 'history', 'growth', 'candidates', 'bands', 'bandMoments'],
    splitGaussians: ['gaussians', 'moments', 'history', 'growth', 'bands', 'bandMoments'],
    publishGrowth: ['population'],
  },
  '03': { render: ['masks', 'image', 'rays'], ssim: ['maps'], loss: ['stats', 'rays'], backward: ['gradients'] },
  '04': {
    visitTiles: ['cursors', 'pairs', 'scratch'],
    allocateTiles: ['cursors', 'ranges', 'stats', 'commands', 'jobs'],
    sortRuns: ['pairs', 'scratch'],
  },
  '05': { smoothGaussians: ['params'] },
  '06': {
    ...projection,
    prepareCoast: ['coastTable'],
    scoreStructure: ['history'],
    structureRows: ['stHorizontal'],
    structureColumns: ['stImage', 'stBase', 'stField', 'stPeak'],
    structureSobel: ['stBase'],
  },
  '07': { main: ['splatData', 'depths', 'indices'] },
  '09': { main: ['histograms', 'globalOffsets'] },
  '10': scatter,
  '12': { main: ['histograms', 'globalOffsets'] },
  '13': scatter,
  '18': { main: ['targetTexture'] },
  '19': { main: ['partials'] },
  '27': { main: ['histograms', 'globalOffsets'] },
  '28': scatter,
};

// Strides in the host layouts (including the vec3 array stride). Uniforms
// use the bound size, not the allocation behind a dynamic offset.
const bytesPerElement = {
  rig: 272, points: 4, covered: 4, matches: 8, depths: 4,
  frame: 96, gaussians: 64, projected: 48, derivatives: 64, moments: 64, history: 48,
  growth: (6 + 256 * 3) * 4, candidates: 32, vacancies: 4, population: 4, bands: 96, bandMoments: 96, coastTable: 64,
  photographs: 4, gradients: 64, masks: 8, image: 12, rays: 32, maps: 12, stats: 4,
  ranges: 8, pairs: 8, scratch: 8, commands: 16, jobs: 16, cameras: 80, photos: 4,
  stImage: 16, stBase: 16, stHorizontal: 16, stField: 16, stPeak: 4, stBlur: 688,
  uniforms: 256, shCoeffs: 4, splatData: 48, indices: 4, partials: 32,
};

function resource(pipeline, binding) {
  return pipeline?.groups?.[binding.group]?.find(item => item.binding === binding.binding);
}

function matchingLaunch(spec, id, pipelines) {
  return pipelines.find(pipeline => {
    if (pipeline.entry !== spec.entry || !spec.dispatch.every((n, axis) => pipeline.dispatch?.[axis] === n)) return false;
    return Object.entries(spec.bindings).every(([name, binding]) => {
      const item = resource(pipeline, binding);
      if (!item) return false;
      if (binding.sampler) return item.kind === 'GPUSampler';
      if (binding.dims) {
        const [w, h, layers = 1] = binding.dims;
        return item.dims?.[0] === w && item.dims[1] === h && (item.layers ?? 1) === layers;
      }
      if (name === 'cursors') return item.bytes === (1 + binding.tail_elements) * 4;
      if (name === 'params') return item.bytes === ({ '05': binding.elements * 64, '18': 16, '19': 64 })[id];
      return item.bytes === binding.elements * bytesPerElement[name];
    });
  });
}

// Null GPU-written words are unknown, not zero. KernelVerify accepts partial
// top-level values with elements:1, but nested Camera values must be complete.
function floats(words, offset, length) {
  const bits = words.slice(offset, offset + length);
  if (bits.length !== length || bits.some(word => word == null)) return;
  const values = Array.from(new Float32Array(Uint32Array.from(bits).buffer));
  if (values.every(Number.isFinite)) return values;
}

function stereo(bindings, launch, notes) {
  const words = resource(launch, bindings.rig)?.uniformWords;
  const values = {};
  if (words?.[64] != null && words[65] != null) {
    values.grid = [words[64], words[65]];
    if (words[66] != null) values.start = words[66];
    const maxDepth = floats(words, 67, 1);
    if (maxDepth) values.maxDepth = maxDepth[0];
    const sphere = floats(words, 60, 4);
    if (sphere) values.sphere = sphere;
    for (const [index, name] of ['anchor', 'partner', 'witness'].entries()) {
      const base = index * 20;
      const camera = floats(words, base, 18);
      if (camera && words[base + 18] != null) {
        values[name] = {
          right: camera.slice(0, 4), down: camera.slice(4, 8), forward: camera.slice(8, 12),
          lens: camera.slice(12, 16), size: camera.slice(16), layer: words[base + 18] | 0,
        };
      }
    }
    notes.push('Rig fields from known words of one matching 272-byte stereo launch.');
  } else {
    // The array texture also supplies the modeled anchor dimensions for
    // projectSparse, whose static interface does not include that texture.
    const [width, height] = bindings.photos?.dims ?? [1237, 822];
    values.grid = [Math.floor((width - 4) / 3), Math.floor((height - 4) / 3)];
    notes.push(`Modeled full-size ${width}×${height} anchor: stereo.ts stride 3, grid ${values.grid.join('×')}; camera data unknown.`);
  }
  const rig = { ...bindings.rig, values };
  if (bindings.depths && values.start == null) {
    const last = bindings.depths.elements - values.grid[0] * values.grid[1];
    if (last >= 0) {
      rig.ranges = { start: [0, last] };
      notes.push(`Triplet start in [0,${last}]: stereo.ts concatenates whole depth grids.`);
    }
  }
  bindings.rig = rig;
}

const growthEntries = new Set(['classifyGaussians', 'budgetGrowth', 'collectVacancies', 'compactGaussians', 'splitGaussians', 'publishGrowth']);

function training(spec, bindings, launch, notes) {
  const { entry } = spec;
  const words = resource(launch, bindings.frame)?.uniformWords;
  const values = {};
  const ranges = {};
  const fields = ['width', 'height', 'capacity', 'step', 'steps', 'phase'];
  if (words && fields.every((_, i) => words[16 + i] != null)) {
    fields.forEach((name, i) => { values[name] = words[16 + i]; });
    for (const [i, name] of ['row0', 'row1', 'row2', 'intrinsics'].entries()) {
      const vector = floats(words, i * 4, 4);
      if (vector) values[name] = vector;
    }
    const extent = floats(words, 22, 1);
    if (extent) values.extent = extent[0];
    if (words[23] != null) values.count = words[23];
    notes.push(`Frame from one size- and dispatch-matched launch (step ${values.step}/${values.steps}); only known words pinned.`);
  } else {
    // Bicycle corpus: 17 photos, largest RGBA target 1,016,814 pixels;
    // frame capacity is the 64-byte Gaussian array length, NOT its live prefix.
    const reset = entry === 'resetOpacity';
    const observe = entry.startsWith('structure') || entry === 'scoreStructure';
    values.width = 1237;
    values.height = 822;
    values.capacity = (bindings.gaussians ?? bindings.projected ?? bindings.params)?.elements ?? 1_850_000;
    values.step = reset ? 1200 : growthEntries.has(entry) ? 200 : observe ? 110 : 1;
    values.steps = reset ? 3000 : 1000;
    ranges.phase = [0, 3];
    notes.push(`Modeled Bicycle frame 1237×822, capacity ${values.capacity}, step ${values.step}/${values.steps}, phase 0–3 (kernels.ts, train.ts). Camera and extent unknown.`);
    if (reset) notes.push('Reset requires a longer run than the 1000-step trace; using settings.ts default duration.');
  }
  const imagePass = ['render', 'backward', 'ssim', 'loss', 'allocateTiles'].includes(entry) || entry.startsWith('structure');
  if (values.count == null && !imagePass && entry !== 'budgetGrowth' && entry !== 'publishGrowth' && entry !== 'prepareCoast') {
    const groups = spec.dispatch[0];
    const low = 128 * (groups - 1) + 1;
    const high = Math.min(128 * groups, values.capacity);
    if (low <= high) {
      ranges.count = [low, high];
      notes.push(`Assume direct dispatchGaussians: ceil(live count/128)=${groups}, count in [${low},${high}].`);
    }
  } else if (values.count == null && !words) {
    // The first packPreview binds exactly this prefix. This models the
    // pre-growth population, not a count inferred from a one-group launch.
    values.count = 190_825;
    notes.push('Modeled pre-growth count 190825 from the original packPreview input length.');
  }
  bindings.frame = { ...bindings.frame, values };
  if (Object.keys(ranges).length) bindings.frame.ranges = ranges;
  if (entry === 'updateGaussians' && values.step < 500) {
    notes.push('SH updates are dormant before SH1_START=500.');
    return ['gaussians', 'moments', 'history'];
  }
  if (entry !== 'structureRows' && entry !== 'structureColumns') return;
  const blur = resource(launch, bindings.stBlur)?.uniformWords;
  let filter;
  if (blur?.[0] != null && blur[1] != null && blur[2] != null) {
    filter = { stage: blur[0], radius: blur[1], level: blur[2] };
    notes.push(`Captured StructureFilter stage ${filter.stage}, radius ${filter.radius}, level ${filter.level}; taps unconstrained.`);
  } else {
    filter = { stage: 0, radius: Math.round(4 * 1.5), level: 0 };
    notes.push('Modeled first structure.ts filter: PREBLUR, sigma 1.5, radius 6, level 0; taps unconstrained.');
  }
  bindings.stBlur = { ...bindings.stBlur, values: filter };
  if (entry === 'structureColumns') {
    switch (filter.stage) {
      case 0: return ['stImage'];
      case 1: return ['stBase', 'stPeak'];
      case 2: return filter.level + 1 < 4 ? ['stImage', 'stBase'] : ['stBase'];
      default: return ['stField'];
    }
  }
}

function preprocess(bindings, launch, notes) {
  const { uniforms } = bindings;
  const words = resource(launch, uniforms)?.uniformWords;
  const values = { ...uniforms.values };
  // Counts vary across runs, even with the same input dataset. Never mix
  // matrices or culling parameters across conflicting renderer contracts.
  if (words && ['shDegree', 'antialiasing', 'numGaussians', 'linearOutput', 'writeIndices']
    .every((key, i) => words[[39, 43, 46, 49, 53][i]] === values[key]) && words[44] != null) {
    for (const [name, offset, length] of [['viewMatrix', 0, 16], ['projMatrix', 16, 16], ['viewport', 32, 4], ['camPos', 36, 3]]) {
      const field = floats(words, offset, length);
      if (field) values[name] = field;
    }
    for (const [name, offset] of [['nearPlane', 40], ['farPlane', 41], ['eps2d', 42], ['cullNear', 50], ['cullAlpha', 51], ['cullMargin', 52]]) {
      const field = floats(words, offset, 1);
      if (field) values[name] = field[0];
    }
    values.cameraModel = words[44];
    bindings.uniforms = { ...uniforms, values };
    notes.push('Renderer camera and clipping fields from a matching preprocess.js upload, including the original live count and sort flags.');
  } else {
    values.eps2d = Math.fround(0.3);
    values.cullNear = Math.fround(-0.1);
    values.cullAlpha = Math.fround(1 / 255);
    values.cullMargin = Math.fround(1.2);
    bindings.uniforms = { ...uniforms, values, ranges: { cameraModel: [0, 1] } };
    notes.push('Modeled gaussianRenderer.ts pinhole or ortho camera and preprocess.js f32 blur/culling defaults. Original live prefix and output capacities retained.');
  }
}

function textureRanges(bindings, launch, notes) {
  for (const [name, binding] of Object.entries(bindings)) {
    if (!binding.dims || name === 'targetTexture') continue;
    const texture = resource(launch, binding);
    if (!texture?.format?.endsWith('unorm') && !texture?.format?.endsWith('unorm-srgb')) continue;
    // Without a mask, the host binds the truth view twice. Its format is
    // not evidence about the separately modeled mask in 19-main-masked.
    if (name === 'maskTexture' && bindings.params.values.hasMask &&
        resource(launch, bindings.params)?.uniformWords?.[12] !== 1) continue;
    bindings[name] = { ...binding, range: [0, 1] };
    notes.push(`${name} sampled in [0,1] under the matching ${texture.format} format.`);
  }
}

function derive(spec, shader, profilePath, pipelines) {
  const id = /(?:^|\/)(\d\d)-[^/]+\.safety\.json$/.exec(profilePath)?.[1];
  let outputs = writes[id]?.[spec.entry];
  if (spec.goal !== 'safety' || !Array.isArray(outputs) || !shader.includes(`fn ${spec.entry}(`)) return null;
  const bindings = { ...spec.bindings };
  const notes = [];
  const launch = matchingLaunch(spec, id, pipelines);
  if (id === '00') stereo(bindings, launch, notes);
  if (id === '01') {
    bindings.params = { ...bindings.params, nonzero_norms: ['rotation'] };
    notes.push('Conditional: every rotation in the bound live prefix has nonzero norm. No assumption about reserved output slots.');
  }
  if (bindings.frame) outputs = training(spec, bindings, launch, notes) ?? outputs;
  if (id === '07') preprocess(bindings, launch, notes);
  if (id === '00' || id === '18' || id === '19') textureRanges(bindings, launch, notes);
  if (id === '09') {
    // p028/p048 use the histogram banks of p027/p047. The 1024-group
    // shape is shared by many sizes; this is only the paired modeled run.
    const count = { 'vendor/specs/09-p028.safety.json': 220_309, 'vendor/specs/09-p048.safety.json': 285_161 }[profilePath];
    const groups = bindings.uniforms.values.numWorkgroups;
    if (groups !== Math.min(1024, Math.ceil(count / 256)) || bindings.histograms.elements !== groups * 256) return null;
    const bound = Math.ceil(count / groups);
    bindings.histograms = { ...bindings.histograms, range: [0, bound] };
    notes.push(`Conditional 08→09 prestate for N=${count}, G=${groups}: each zero-initialized bin receives at most ceil(N/G)=${bound} increments, one per item in its chunk. All 256 bins are stored, including empty chunks. Assumes the preceding histogram ran correctly; not a cross-pass proof.`);
  }
  if (id === '12' || id === '27') {
    // Companion to 11-modeled and 26-modeled respectively. Both have one
    // partition of eight keys, not a constraint on arbitrary scan inputs.
    const bins = id === '12' ? 256 : 16;
    const u = bindings.uniforms.values;
    if (bindings.histograms.elements !== bins || bindings.globalOffsets.elements !== bins ||
        (id === '12' ? u.maxWorkgroups !== 1 || u.maxCount !== 8 : u.numWorkgroups !== 1)) return null;
    bindings.histograms = { ...bindings.histograms, range: [0, 8] };
    notes.push('Conditional single-partition scan: each input bin counts at most the eight modeled keys. Assumes a correctly initialized histogram; no cross-pass proof.');
  }
  if (id === '10') {
    const count = bindings.uniforms.values.count;
    bindings.histograms = { ...bindings.histograms, range: [0, count] };
    notes.push(`Conditional 08→09→10 prestate: assume a correct exclusive scan over ${count} items. A bucket start is in [0,${count}], including empty trailing buckets. No rank/offset correlation or cross-pass proof assumed.`);
  }
  if (id === '04' && spec.entry === 'sortRuns') notes.push('Original one-group model retained; indirect job count and job contents not inferred.');
  if (id === '13' || id === '28') notes.push('Original modeled scatter launch; no histogram contents inferred.');
  if (!notes.length || !outputs.every(name => spec.outputs.includes(name))) return null;
  const readOnly = spec.outputs.filter(name => !outputs.includes(name));
  if (readOnly.length) notes.push(`No modifying operation in this domain: ${readOnly.join(', ')}. All bindings retained.`);
  const domain = { ...spec, bindings, outputs };
  if (id === '03' && spec.semantics === 'f32-real' && ['render', 'ssim', 'loss'].includes(spec.entry)) {
    domain.integer_semantics = 'wrapping';
    const reason = spec.entry === 'render' ? 'pixel hash and edge-cell offsets' : 'five-pixel apron coordinates';
    notes.push(`Additional f32-real safety contract: runtime 32-bit integers wrap modulo 2^32 (${reason}). Accesses must still be in bounds after wrapping. The original contract remains checked.`);
  }
  return { spec: domain, notes: notes.join(' ') };
}

export function withDomain(spec, shader, profilePath, pipelines = []) {
  return derive(spec, shader, profilePath, pipelines)?.spec ?? null;
}

export function domainNotes(spec, shader, profilePath, pipelines = []) {
  return derive(spec, shader, profilePath, pipelines)?.notes ?? '';
}
