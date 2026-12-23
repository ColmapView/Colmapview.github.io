// node scripts/kernelverify/capture.mjs <new-output-directory>
// KV_DATASET=../360_v2/bicycle uses every twelfth original photograph. Otherwise
// use a small calibrated card. KV_SOFTWARE=1 selects Playwright's SwiftShader.
import { createHash } from 'node:crypto';
import { glob, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { installTiming, readTiming } from './timing.mjs';

// Stable legacy file numbers, independent of the order async pipelines finish.
const order = [
  'stereo', 'preview', 'projection', 'raster', 'bins', 'mip', 'structure',
  'preprocessShaderSource', 'radixHistogramSource', 'radixScanSource', 'radixScatterSource',
  'radixIndirectHistogramSource', 'radixIndirectScanSource', 'radixIndirectScatterSource',
  'radixIndirectCopyBackSource', 'billboardShaderSource', 'compositeShaderSource',
  'splatPsnrMetric', 'psnrGroundTruthTexture', 'psnrTextureCompare', 'psnrTextureReduce',
  'tensorRasterShaderSource', 'bitonicSortSource', 'countHistogramSource', 'countPrefixSumSource',
  'countScatterSource', 'radix4HistogramSource', 'radix4ScanSource', 'radix4ScatterSource',
  'dofShaderSource', 'sideBySideShaderSource', 'xrPassthroughShaderSource', 'stochasticShaderSource',
  'blitSource', 'offsetEncodeSource', 'offsetFixSource', 'tileClearSource', 'tileIntersectSource', 'tiledRasterSource',
];

// Audit creation sites separately from observing them. In particular a new
// optional import must not disappear simply because the fixture never took it.
async function inventory() {
  const sites = {}, fragments = new Map(), vendor = [], errors = [];
  for await (const file of glob('{src,public,vendor/gs-toolbox/dist}/**/*.{js,mjs,ts,tsx,wgsl}')) {
    const path = file.replaceAll('\\', '/');
    if (/\.(test|spec|d)\.tsx?$|^src\/test\//.test(path)) continue;
    const source = await readFile(file, 'utf8');
    if (path.endsWith('.wgsl')) fragments.set(path, source);
    else {
      const count = source.match(/\bcreateShaderModule\s*\(/g)?.length;
      if (count) sites[path] = count;
      if (/@(?:compute|vertex|fragment)\b/.test(source)) {
        if (path.startsWith('vendor/')) vendor.push(path);
        else if (!count) errors.push(`Unmapped inline WGSL: ${path}`);
      }
    }
  }
  return { sites, fragments, vendor: vendor.sort(), errors };
}

// Runs in a fresh browser context, never in a production viewer tab. Track
// commands until *submit*: the trainer writes its frame staging buffer only
// after finishing encoding, and copies a different slice before each step.
function installCapture() {
  const { GPUDevice, GPUAdapter, GPUQueue, GPUBuffer, GPUTexture, GPUBufferUsage: usage, GPUMapMode,
    GPUCommandEncoder, GPUComputePassEncoder, GPURenderPassEncoder } = globalThis;
  if (!GPUDevice) throw new Error('WebGPU is unavailable');
  const modules = [], pipelines = [], calls = [], errors = [], validation = [], devices = [];
  const shaders = new WeakMap(), byCode = new Map(), pipelineIds = new WeakMap(), byDescriptor = new Map();
  const groups = new WeakMap(), layouts = new WeakMap(), views = new WeakMap(), ids = new WeakMap();
  const recordings = new WeakMap(), passes = new WeakMap(), shadows = new WeakMap(), mapped = new WeakMap();
  let serial = 0, submission = 0, passSerial = 0;
  const id = object => {
    if (!ids.has(object)) ids.set(object, ++serial);
    return ids.get(object);
  };
  const capture = globalThis.kvCapture = {
    modules, pipelines, calls, errors, pipelineIndex: pipeline => pipelineIds.get(pipeline),
    finish: async () => {
      await Promise.all(validation);
      for (const gpu of devices) {
        await gpu.queue.onSubmittedWorkDone();
        for (const error of await Promise.all([gpu.popErrorScope(), gpu.popErrorScope(), gpu.popErrorScope()])) {
          if (error) errors.push(error.message);
        }
      }
      return { modules, pipelines, calls, errors };
    },
  };
  function listen(prototype, name, record) {
    const original = prototype[name];
    prototype[name] = function (...args) {
      const result = original.apply(this, args);
      record(this, args, result);
      return result;
    };
  }
  const device = GPUDevice.prototype;
  listen(GPUAdapter.prototype, 'requestDevice', (_, __, result) => {
    result.then(gpu => {
      devices.push(gpu);
      for (const type of ['out-of-memory', 'internal', 'validation']) gpu.pushErrorScope(type);
      gpu.addEventListener('uncapturederror', event => errors.push(event.error.message));
      gpu.lost.then(info => { if (info.reason !== 'destroyed') errors.push(`Device lost: ${info.message}`); });
    }, error => errors.push(error.message));
  });
  listen(device, 'createShaderModule', (_, [{ code, label }], shader) => {
    const origin = new Error().stack.split('\n').filter(line => /\/(src|vendor)\//.test(line))
      .map(line => line.replace(globalThis.location.origin, '').replace(/\?[^:)\s]+/g, '')).slice(0, 4);
    let idx = byCode.get(code);
    if (idx === undefined) {
      idx = modules.length;
      byCode.set(code, idx);
      const module = { code, label, origin, sites: [], observed: !capture.inventoryOnly };
      modules.push(module);
      validation.push(shader.getCompilationInfo().then(info => {
        const messages = Array.from(info.messages, ({ type, message, lineNum, linePos }) => ({ type, message, lineNum, linePos }));
        module.validation = { status: messages.some(m => m.type === 'error') ? 'failed' : 'validated', messages };
      }, error => { module.validation = { status: 'failed', messages: [{ type: 'error', message: error.message }] }; }));
    }
    if (origin[0] && !modules[idx].sites.includes(origin[0])) modules[idx].sites.push(origin[0]);
    shaders.set(shader, idx);
  });
  capture.vendorSources = async (gpu, paths) => {
    for (const path of paths) {
      const exports = await import('/' + path);
      let found = false;
      for (const [name, code] of Object.entries(exports)) {
        if (typeof code !== 'string' || !/@(?:compute|vertex|fragment)\b/.test(code)) continue;
        found = true;
        if (!byCode.has(code)) {
          capture.inventoryOnly = true;
          gpu.createShaderModule({ code });
          capture.inventoryOnly = false;
        }
        const module = modules[byCode.get(code)];
        if (module.vendor) errors.push(`Duplicate vendor exports ${name} and ${module.vendor}`);
        Object.assign(module, { vendor: name, source: path });
      }
      if (!found) errors.push(`No WGSL export in ${path}`);
    }
  };
  for (const kind of ['Compute', 'Render']) for (const suffix of ['', 'Async']) {
    listen(device, `create${kind}Pipeline${suffix}`, (_, [desc], result) => {
      const stage = desc.compute ?? desc.vertex;
      const pipeline = {
        idx: shaders.get(stage.module), kind, label: desc.label, entry: stage.entryPoint, constants: stage.constants,
        fragment: desc.fragment?.entryPoint, fragmentConstants: desc.fragment?.constants,
        fragmentIdx: desc.fragment && shaders.get(desc.fragment.module), formats: desc.fragment?.targets.map(t => t?.format),
        targets: desc.fragment?.targets, vertexBuffers: desc.vertex?.buffers, primitive: desc.primitive,
        depth: desc.depthStencil?.format, depthStencil: desc.depthStencil, multisample: desc.multisample,
      };
      const key = JSON.stringify(pipeline);
      if (!byDescriptor.has(key)) {
        byDescriptor.set(key, pipelines.length);
        pipelines.push({ ...pipeline, submissions: 0 });
      }
      const save = object => pipelineIds.set(object, byDescriptor.get(key));
      if (suffix) validation.push(result.then(save, error => errors.push(error.message)));
      else save(result);
    });
  }

  // Only the probe device wrappers change usage bits. The tiled module's
  // internal storage allocations are anonymous; enable copying small ones
  // during that probe, but select inputs by the actual shader and bindings.
  const maxKeyBytes = 16 * 1024, maxPassBytes = 256 * 1024;
  const createBuffer = device.createBuffer;
  device.createBuffer = function (desc) {
    const mask = desc.usage;
    if (!(mask & usage.COPY_SRC) && ((mask & usage.INDIRECT)
      || ((mask & usage.UNIFORM) && desc.label === 'Training frame')
      || (capture.offsetEncode && mask === (usage.STORAGE | usage.COPY_DST) && desc.size <= maxKeyBytes))) {
      desc = { ...desc, usage: mask | usage.COPY_SRC };
    }
    return createBuffer.call(this, desc);
  };

  // WebGPU zero-initializes fresh buffers. Only shadow uniforms and small
  // upload-only staging buffers. Never infer GPU-generated words from a size,
  // from a previous upload, or from another dispatch's workgroup count.
  listen(device, 'createBuffer', (gpu, _, buffer) => {
    if ((buffer.usage & usage.UNIFORM) || (buffer.usage === (usage.COPY_SRC | usage.COPY_DST)
      && buffer.size <= gpu.limits.maxUniformBufferBindingSize)) {
      shadows.set(buffer, new Array(buffer.size / 4).fill(buffer.usage & usage.STORAGE ? null : 0));
    }
  });
  function upload(buffer, offset, bytes, start, size) {
    const shadow = shadows.get(buffer);
    if (!shadow) return;
    const view = new DataView(bytes, start, size);
    for (let i = 0; i < size; i += 4) shadow[(offset + i) / 4] = view.getUint32(i, true);
  }
  listen(GPUQueue.prototype, 'writeBuffer', (_, [buffer, offset, data, start = 0, count]) => {
    if (!shadows.has(buffer)) return;
    const unit = data.BYTES_PER_ELEMENT ?? 1;
    upload(buffer, offset, data.buffer ?? data, (data.byteOffset ?? 0) + start * unit,
      count === undefined ? data.byteLength - start * unit : count * unit);
  });
  listen(GPUBuffer.prototype, 'getMappedRange', (buffer, [offset = 0], range) => {
    if (!shadows.has(buffer)) return;
    if (!mapped.has(buffer)) mapped.set(buffer, []);
    mapped.get(buffer).push({ offset, range });
  });
  const unmap = GPUBuffer.prototype.unmap;
  GPUBuffer.prototype.unmap = function () {
    for (const { offset, range } of mapped.get(this) ?? []) upload(this, offset, range, 0, range.byteLength);
    mapped.delete(this);
    return unmap.call(this);
  };
  listen(GPUTexture.prototype, 'createView', (texture, [desc = {}], view) => {
    const mip = desc.baseMipLevel ?? 0;
    views.set(view, { id: id(texture), dims: [Math.max(1, texture.width >> mip), Math.max(1, texture.height >> mip)],
      layers: desc.arrayLayerCount ?? texture.depthOrArrayLayers - (desc.baseArrayLayer ?? 0),
      format: desc.format ?? texture.format, ...desc });
  });
  listen(device, 'createBindGroupLayout', (_, [desc], layout) => {
    layouts.set(layout, desc.entries.filter(e => e.buffer?.hasDynamicOffset).map(e => e.binding).sort((a, b) => a - b));
  });
  listen(device, 'createBindGroup', (_, [desc], group) => {
    const dynamic = layouts.get(desc.layout) ?? [];
    groups.set(group, Array.from(desc.entries, ({ binding, resource }) => {
      const { buffer, offset = 0 } = resource;
      if (!buffer) return { binding, ...(views.get(resource) ?? { id: id(resource), kind: resource.constructor.name }) };
      return { binding, buffer, id: id(buffer), bytes: resource.size ?? buffer.size - offset,
        allocation: buffer.size, label: buffer.label, offset, dynamic: dynamic.indexOf(binding) };
    }));
  });
  const effectiveOffset = (offset, dynamic, offsets) => dynamic < 0 ? offset : offset + offsets[dynamic];
  function snapshot(bound) {
    const result = {};
    for (const [group, { resources, offsets }] of Object.entries(bound)) {
      result[group] = resources.map(({ buffer, dynamic, ...entry }) => {
        if (buffer) {
          entry.offset = effectiveOffset(entry.offset, dynamic, offsets);
          if (buffer.usage & usage.UNIFORM) {
            entry.uniformWords = shadows.get(buffer).slice(entry.offset / 4, (entry.offset + entry.bytes) / 4);
          }
        }
        return entry;
      });
    }
    return result;
  }
  // Encode copies in the original command stream, outside the timed pass.
  // Mapping starts only on submission. One staging allocation per boundary
  // keeps even the many tiny merge commands independent of subsequent steps.
  function copyReads(encoder, reads, moment) {
    const { gpu, commands } = recordings.get(encoder);
    let size = 0;
    for (const { field, buffer, offset, bytes } of reads) {
      size += bytes;
      if (!(buffer.usage & usage.COPY_SRC) || !Number.isSafeInteger(offset) || offset < 0 || offset % 4
        || !Number.isSafeInteger(bytes) || bytes <= 0 || bytes % 4 || offset + bytes > buffer.size || size > maxPassBytes) {
        errors.push(`Cannot capture ${field} from buffer ${id(buffer)} at ${offset} + ${bytes} bytes`);
        return;
      }
    }
    const staging = gpu.createBuffer({ size, usage: usage.COPY_DST | usage.MAP_READ });
    let destination = 0;
    for (const { buffer, offset, bytes } of reads) {
      encoder.copyBufferToBuffer(buffer, offset, staging, destination, bytes);
      destination += bytes;
    }
    commands.push(() => {
      validation.push(staging.mapAsync(GPUMapMode.READ).then(() => {
        const words = new Uint32Array(staging.getMappedRange());
        let start = 0;
        for (const { target, field, buffer, offset, bytes } of reads) {
          // The counter is copied first. Never publish unused sentinel keys
          // as intersections, nor silently shorten an out-of-bounds prefix.
          const length = field === 'keys' ? target.counter.words[0] : bytes / 4;
          if (length > bytes / 4) errors.push(`Tile counter ${length} exceeds captured key capacity ${bytes / 4}`);
          else target[field] = { source: 'gpu-copy', moment, id: id(buffer), offset,
            words: Array.from(words.subarray(start, start + length)) };
          start += bytes / 4;
        }
      }, error => errors.push(`GPU ${moment} readback failed: ${error.message}`)).finally(() => staging.destroy()));
    });
  }

  // A compute dispatch can only modify buffers bound as storage. Conservatively
  // treat *any* later storage binding of a sampled buffer as a possible write.
  // The two exceptions at the sampled dispatch itself are producer outputs
  // (ranges) and offsetEncode's explicitly read-only inputs.
  function observeCompute(state, { idx, entry }, indirect, offset) {
    const position = ++state.position;
    const before = position === 1 && state.before;
    if (before && (entry !== 'visitTiles' || before.buffer !== indirect || before.offset !== offset)) {
      errors.push(`Pass ${state.id}: pre-pass copy does not match first indirect visit`);
      return;
    }
    const encode = capture.offsetEncode && modules[idx].code === capture.offsetEncode;
    if (!state.reads && !indirect && entry !== 'allocateTiles' && !encode) return;
    state.reads ??= [];
    state.lastBound ??= new Map();
    for (const { resources } of Object.values(state.bound)) {
      for (const { buffer } of resources) if (buffer?.usage & usage.STORAGE) state.lastBound.set(buffer, position);
    }
    if (!indirect && entry !== 'allocateTiles' && !encode) return;
    const fail = reason => { errors.push(`Pass ${state.id} ${entry}: ${reason}`); };
    const { resources, offsets } = state.bound[0];
    function binding(number) {
      const { buffer, bytes, offset, dynamic } = resources.find(r => r.binding === number);
      return { buffer, bytes, offset: effectiveOffset(offset, dynamic, offsets) };
    }
    const target = before ? before.target : {};
    const after = (field, range) => state.reads.push({ target, field, position, ...range });
    if (entry === 'allocateTiles') {
      state.producer = { idx, position, ...binding(6) };
      after('ranges', binding(4));
    } else if (encode) {
      const declarations = capture.offsetEncode.split('@compute', 1)[0];
      if (/\/[*/]/.test(declarations) || ![0, 2].every(b => declarations.includes(`@group(0) @binding(${b}) var<storage, read>`))
        || Object.keys(state.bound).length !== 1 || resources.length !== 3 || new Set(resources.map(r => r.buffer)).size !== 3) {
        return fail('unverified offsetEncode input access or alias');
      }
      const counter = binding(2), keys = binding(0);
      if (counter.bytes < 4 || keys.bytes > maxKeyBytes) return fail('unsupported tile input range');
      after('counter', { ...counter, bytes: 4 });
      after('keys', keys);
    } else {
      if (state.lastBound.get(indirect) === position) return fail('indirect buffer also bound as storage');
      if (entry === 'sortRuns' || entry === 'mergeRuns') {
        const producer = state.producer;
        if (producer?.idx !== idx || producer.buffer !== indirect || state.lastBound.get(indirect) !== producer.position
          || offset < producer.offset || (offset - producer.offset) % 16 || offset + 12 > producer.offset + producer.bytes) {
          return fail('no matching allocateTiles command producer');
        }
      } else if (['smoothGaussians', 'projectGaussians', 'visitTiles', 'updateGaussians'].includes(entry)) {
        const frame = binding(entry === 'smoothGaussians' ? 2 : 0);
        if (!(frame.buffer.usage & usage.UNIFORM) || (frame.buffer.usage & usage.STORAGE) || frame.bytes < 96) {
          return fail('unverified training frame');
        }
        after('frameCount', { buffer: frame.buffer, offset: frame.offset + 92, bytes: 4 });
      }
      if (!before) after('indirect', { buffer: indirect, offset, bytes: 12 });
    }
    return target;
  }

  const encoder = GPUCommandEncoder.prototype;
  listen(device, 'createCommandEncoder', (gpu, _, out) => recordings.set(out, { gpu, commands: [] }));
  // The first indirect visit precedes allocateTiles, which binds the same
  // stats buffer read-write. Sample just before beginComputePass, after the
  // encoder's clears, and use it only for that pass's very first dispatch.
  capture.beforeBins = (encoder, buffer, offset) => {
    recordings.get(encoder).before = { target: {}, field: 'indirect', buffer, offset, bytes: 12 };
  };
  listen(encoder, 'copyBufferToBuffer', (e, [src, from, dst, to, size]) => {
    if (!shadows.has(dst)) return;
    recordings.get(e).commands.push(() => {
      const source = shadows.get(src), target = shadows.get(dst);
      for (let i = 0; i < size; i += 4) target[(to + i) / 4] = source?.[(from + i) / 4] ?? null;
    });
  });
  listen(encoder, 'clearBuffer', (e, [buffer, offset = 0, size = buffer.size - offset]) => {
    if (shadows.has(buffer)) recordings.get(e).commands.push(() => shadows.get(buffer).fill(0, offset / 4, (offset + size) / 4));
  });
  listen(encoder, 'finish', (e, _, out) => recordings.set(out, recordings.get(e)));
  listen(GPUQueue.prototype, 'submit', (_, [buffers]) => {
    submission++;
    for (const buffer of buffers) for (const command of recordings.get(buffer).commands) command();
  });
  for (const [kind, proto, methods] of [
    ['Compute', GPUComputePassEncoder.prototype, ['dispatchWorkgroups', 'dispatchWorkgroupsIndirect']],
    ['Render', GPURenderPassEncoder.prototype, ['draw', 'drawIndexed', 'drawIndirect', 'drawIndexedIndirect']],
  ]) {
    const name = `begin${kind}Pass`, begin = encoder[name];
    encoder[name] = function (...args) {
      const recording = recordings.get(this);
      const before = kind === 'Compute' && recording.before;
      if (before) {
        copyReads(this, [before], 'before-pass');
        recording.before = undefined;
      }
      const pass = begin.apply(this, args);
      passes.set(pass, { id: ++passSerial, encoder: this, commands: recording.commands, bound: {}, position: 0, before });
      return pass;
    };
    if (kind === 'Compute') listen(proto, 'end', pass => {
      const state = passes.get(pass);
      if (!state.reads?.length) return;
      for (const { field, buffer, position } of state.reads) {
        if (state.lastBound.get(buffer) > position) {
          errors.push(`Pass ${state.id}: possible intervening write to ${field} buffer ${id(buffer)}`);
          return;
        }
      }
      copyReads(state.encoder, state.reads, 'after-pass');
    });
    listen(proto, 'setPipeline', (pass, [pipeline]) => { passes.get(pass).index = pipelineIds.get(pipeline); });
    listen(proto, 'setBindGroup', (pass, [index, group, offsets = [], start = 0, length = offsets.length]) => {
      const { bound } = passes.get(pass);
      if (!group) delete bound[index];
      else bound[index] = { resources: groups.get(group), offsets: offsets.slice(start, start + length) };
    });
    for (const method of methods) listen(proto, method, (pass, args) => {
      const state = passes.get(pass);
      const { commands, index, bound, id: passId } = state;
      const bindings = { ...bound };
      const [first, second = 1, third = 1] = args;
      const invocation = method.endsWith('Indirect')
        ? { indirect: { id: id(first), label: first.label, bytes: first.size, offset: second } }
        : kind === 'Compute' ? { dispatch: [first, second, third] } : { draw: args };
      const readback = kind === 'Compute' ? observeCompute(state, pipelines[index], invocation.indirect && first, second) : undefined;
      commands.push(() => {
        const pipeline = pipelines[index];
        const call = { ...invocation, groups: snapshot(bindings) };
        if (!pipeline.submissions++) Object.assign(pipeline, call);
        calls.push({ pipeline: index, submission, pass: passId, method, ...call, readback });
      });
    });
  }
}

async function captureTraining({ photos, maxImageSize }) {
  const { navigator, GPUBufferUsage, GPUMapMode, GPUTextureUsage, Worker, kvCapture } = globalThis;
  const { trainingDeviceDescriptor, createKernelContext, createFrameBatch, DENSIFY_FROM, DENSIFY_EVERY,
    RESET_EVERY, STATS_BYTES } = await import('/src/splat/training/kernels.ts');
  const { augmentSeeds } = await import('/src/splat/training/stereo.ts');
  const { seedGaussians } = await import('/src/splat/training/seed.ts');
  const { createTrainingPreview, previewBounds } = await import('/src/splat/training/preview.ts');
  const { getTrainingPreview } = await import('/src/splat/training/previewChannel.ts');
  const { createProjection } = await import('/src/splat/training/projection.ts');
  const { createRaster } = await import('/src/splat/training/raster.ts');
  const { createMipFilter } = await import('/src/splat/training/mip.ts');
  const { createStructure } = await import('/src/splat/training/structure.ts');
  const { createSplatRenderSession } = await import('/src/splat/webgpu/gaussianRenderer.ts');
  const { createColmapMetricWebGpuSplatFrame } = await import('/src/splat/webgpu/cameraFrames.ts');
  const adapter = await navigator.gpu.requestAdapter();
  if (!adapter) throw new Error('No WebGPU adapter');
  const device = kvCapture.device = await adapter.requestDevice(trainingDeviceDescriptor(adapter.limits));
  const { signal } = new AbortController();
  async function dataset() {
    const { parseCamerasBinary } = await import('/src/parsers/cameras.ts');
    const { parseImagesBinary } = await import('/src/parsers/images.ts');
    const { parsePoints3DBinary } = await import('/src/parsers/points3d.ts');
    const { trainingSeeds, trainingExtent } = await import('/src/splat/training/trainingPoints.ts');
    const { trainingPhotoBytes } = await import('/src/splat/training/photoBudget.ts');
    const load = async name => {
      const response = await fetch('/__capture__/' + encodeURIComponent(name));
      if (!response.ok) throw new Error(`Could not read ${name}: ${response.status}`);
      return response;
    };
    const cameras = parseCamerasBinary(await (await load('cameras.bin')).arrayBuffer());
    const images = [...parseImagesBinary(await (await load('images.bin')).arrayBuffer(), true).values()]
      .filter(image => photos.includes(image.name));
    if (images.length !== photos.length) throw new Error('Not all selected photos have registered poses');
    const points3D = parsePoints3DBinary(await (await load('points3D.bin')).arrayBuffer());
    const seeds = await trainingSeeds({ points3D }, null, signal);
    const views = [];
    const worker = new Worker('/src/splat/training/trainingPhoto.worker.ts', { type: 'module' });
    try {
      for (const { name, cameraId, qvec, tvec } of images) {
        const file = new File([await (await load(name)).blob()], name, { type: 'image/jpeg' });
        const view = await new Promise((resolve, reject) => {
          worker.onerror = event => reject(new Error(event.message));
          worker.onmessage = ({ data }) => data.error ? reject(new Error(data.error)) : resolve(data);
          worker.postMessage({ camera: cameras.get(cameraId), qvec, tvec, file, maxImageSize,
            maxPixels: Math.floor(trainingPhotoBytes() / (4 * images.length)) });
        });
        views.push(view);
      }
    } finally { worker.terminate(); }
    return { views, seeds, extent: trainingExtent(seeds, views), image: images[0], camera: cameras.get(images[0].cameraId) };
  }
  function card() {
    const width = 48, height = 36, focal = 60, z = 3;
    const params = [focal, focal, width / 2, height / 2];
    const color = (x, y) => [80 + ((x + 21) * 17 + (y + 17) * 31) % 149, 140 + 3 * y, x < 0 ? 80 : 210];
    const views = [-2, 0, 2].map(shift => {
      const camera = new Float32Array([1, 0, 0, shift * z / focal, 0, 1, 0, 0, 0, 0, 1, 0, ...params]);
      const rgba = new Uint8Array(width * height * 4);
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        const u = x - width / 2 - shift, v = y - height / 2;
        const p = 4 * (y * width + x);
        if (Math.abs(u) <= 18 && Math.abs(v) <= 14) rgba.set(color(u, v), p);
        rgba[p + 3] = 255;
      }
      return { camera, width, height, rgba };
    });
    const seeds = new Float32Array(37 * 29 * 6);
    for (let y = -14, i = 0; y <= 14; y++) for (let x = -18; x <= 18; x++, i += 6) {
      seeds.set([(x + 0.5) * z / focal, (y + 0.5) * z / focal, z, ...color(x, y).map(v => v / 255)], i);
    }
    return { views, seeds, extent: 1.5, camera: { cameraId: 1, modelId: 1, width, height, params },
      image: { imageId: 1, cameraId: 1, name: 'card', points2D: [], qvec: [1, 0, 0, 0], tvec: [0, 0, 0] } };
  }
  const data = photos ? await dataset() : card();
  const { views, image, camera } = data;
  const stereo = await augmentSeeds(device, data, signal);
  // Keep the small specialization independent of floating-point stereo results.
  if (photos) Object.assign(data, stereo);
  let count = data.seeds.length / 6;
  const ctx = createKernelContext(device, count, views, RESET_EVERY);
  const preview = await createTrainingPreview(ctx, previewBounds(data), signal);
  const projection = await createProjection(ctx);
  const [raster, filter, observe] = await Promise.all([
    createRaster(ctx), createMipFilter(ctx, views), createStructure(ctx, projection.history),
  ]);
  device.queue.writeBuffer(ctx.params, 0, seedGaussians(data.seeds, data.extent, data.stereoRadii));
  const frames = createFrameBatch(ctx, data, RESET_EVERY);
  const stats = ctx.createBuffer({ size: STATS_BYTES, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
  const growth = DENSIFY_FROM + DENSIFY_EVERY;
  // Probe selected optimizer phases, not a claim to have trained for RESET_EVERY
  // steps. Populate the whole first photo epoch before sampling later frames.
  if (views.length >= growth) throw new Error('Training probe requires one photo epoch before growth');
  const steps = [...views.map((_, i) => i + 1), growth, growth + 1, RESET_EVERY];
  let population = count;
  for (const step of steps) {
    const encoder = device.createCommandEncoder({ label: `Training probe ${step}` });
    const { width, height } = frames.beginStep(encoder, 0, step, population);
    if (step === 1) filter(encoder, population);
    projection.project(encoder, population);
    if (typeof population !== 'number') kvCapture.beforeBins(encoder, population, STATS_BYTES);
    raster(encoder, population, width, height);
    if (step === growth || step === RESET_EVERY) observe(encoder, population, width, height);
    projection.update(encoder, population);
    if (step === growth) {
      population = projection.grow(encoder, population);
      filter(encoder, population);
    }
    if (step === RESET_EVERY) projection.reset(encoder, population);
    encoder.copyBufferToBuffer(ctx.stats, 0, stats, 0, STATS_BYTES);
    frames.submit(encoder, 1);
    await stats.mapAsync(GPUMapMode.READ);
    const [, pixels, overflow, live] = new Uint32Array(stats.getMappedRange());
    stats.unmap();
    if (!pixels || overflow || !live || live > ctx.capacity) throw new Error(`Invalid training counters at ${step}`);
    count = live;
    if (step !== growth) population = count;
    if (step === 1 || step === RESET_EVERY) preview.pack(count, step);
  }
  ctx.destroyScratch();
  ctx.params.destroy();
  ctx.bands.destroy();
  const { width, height } = views[0];
  const format = 'rgba8unorm';
  const target = device.createTexture({ size: [width, height], format, usage: GPUTextureUsage.RENDER_ATTACHMENT });
  const session = createSplatRenderSession({ device, scene: getTrainingPreview().scene, width, height, format, debugValidation: true });
  try {
    session.setCamera(createColmapMetricWebGpuSplatFrame({ image, camera, width, height }));
    await session.renderToTexture(target);
    await session.renderToTexture(target);
  } finally { session.dispose(); target.destroy(); preview.dispose(); }
  const { vendor, architecture, description, isFallbackAdapter } = adapter.info;
  return { adapter: { vendor, architecture, description, isFallbackAdapter },
    fixture: photos ? 'dataset' : 'card', photos, views: views.map(({ width, height }) => [width, height]),
    steps, capacity: ctx.capacity, count, stereoSeeds: stereo.seeds.length / 6, usedStereoSeeds: !!photos };
}

async function captureMetrics() {
  const { kvCapture: { device }, createImageBitmap, ImageData } = globalThis;
  const { computePsnrFromRgbaWebGpu } = await import('/src/components/viewer3d/splatPsnrMetric.ts');
  const { createWebGpuPsnrGroundTruthTextureFromBitmap: resize } = await import('/src/splat/webgpu/psnrGroundTruthTexture.ts');
  const { computePsnrFromRgbaTexturesWebGpu: compare } = await import('/src/splat/webgpu/psnrTextureCompute.ts');
  const pixels = new Uint8ClampedArray(65 * 51 * 4).fill(255);
  await computePsnrFromRgbaWebGpu(pixels, pixels);
  const source = await createImageBitmap(new ImageData(pixels, 65, 51));
  try {
    for (const [width, height] of [[57, 39], [65, 57]]) {
      const textures = Array.from({ length: 3 }, () => resize({ device, source, targetWidth: width, targetHeight: height }));
      try {
        for (const masked of [false, true]) {
          const metric = await compare({ device, width, height, renderedTexture: textures[0].texture,
            groundTruthTexture: textures[1].texture, maskTexture: masked ? textures[2].texture : undefined });
          if (metric.validPixelCount !== width * height || metric.sumSquaredError !== 0) throw new Error('Invalid PSNR self-comparison');
        }
      } finally { for (const t of textures) t.dispose(); }
    }
  } finally { source.close(); }
}

async function captureVendor() {
  const { kvCapture, GPUBufferUsage, GPUTextureUsage } = globalThis;
  const { device } = kvCapture;
  const { offsetEncodeSource } = await import('/vendor/gs-toolbox/dist/rasterization/gpu/tiled-shaders.js');
  const { createGPUSortModule, createGPUOutputModule, rasterizationGPU } = await import('/vendor/gs-toolbox/dist/index.js');
  const { createSplatRenderSession } = await import('/src/splat/webgpu/gaussianRenderer.ts');
  const { GaussianSceneResourceManager } = await import('/src/splat/webgpu/gaussianSceneResourceManager.ts');
  const { createColmapMetricWebGpuSplatFrame } = await import('/src/splat/webgpu/cameraFrames.ts');
  const width = 32, height = 24, format = 'rgba8unorm', count = 17;
  const camera = { cameraId: 1, modelId: 1, width, height, params: [24, 24, 16, 12] };
  const image = { cameraId: 1, imageId: 1, name: 'probe', qvec: [1, 0, 0, 0], tvec: [0, 0, 0], points2D: [] };
  const cloud = { count, positions: new Float32Array(3 * count), scales: new Float32Array(3 * count).fill(0.05),
    rotations: new Float32Array(4 * count), opacities: new Float32Array(count).fill(0.7),
    sh0: new Float32Array(3 * count).fill(0.5), shDegree: 0 };
  for (let i = 0; i < count; i++) {
    cloud.positions.set([(i % 5 - 2) / 3, (Math.floor(i / 5) - 1) / 3, 2 + i / 20], i * 3);
    cloud.rotations[4 * i] = 1;
  }
  const manager = new GaussianSceneResourceManager();
  const makeTarget = () => device.createTexture({ size: [width, height], format,
    usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
  const left = makeTarget(), right = makeTarget(), output = makeTarget();
  for (const [rasterAlgorithm, sortAlgorithm, target] of [
    ['billboard-btf', 'bitonic', left], ['stochastic', 'counting', right], ['tiled', 'radix4', output],
  ]) {
    const scene = manager.acquire(device, { sceneId: 'vendor', cloud });
    if (rasterAlgorithm === 'tiled') kvCapture.offsetEncode = offsetEncodeSource;
    const session = createSplatRenderSession({ device, scene, width, height, format, rasterAlgorithm, sortAlgorithm, debugValidation: true });
    try {
      session.setCamera(createColmapMetricWebGpuSplatFrame({ image, camera, width, height }));
      await session.renderToTexture(target);
    } finally { session.dispose(); kvCapture.offsetEncode = undefined; }
  }
  manager.dispose();
  for (const algorithm of ['dof', 'side-by-side', 'xr-passthrough']) {
    const effect = createGPUOutputModule(algorithm, device);
    effect.configure({ format, buffers: { colorTexture: left, colorTextureRight: right } });
    effect.setUniforms({ viewportWidth: width, viewportHeight: height, nearPlane: 0.1, farPlane: 10, focalDistance: 2, aperture: 0.5 });
    const encoder = device.createCommandEncoder();
    effect.execute(encoder, output.createView());
    device.queue.submit([encoder.finish()]);
    effect.destroy();
  }
  left.destroy(); right.destroy(); output.destroy();
  const upload = data => {
    const buffer = device.createBuffer({ size: data.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC });
    device.queue.writeBuffer(buffer, 0, data);
    return buffer;
  };
  const depth = upload(Uint32Array.from({ length: count }, (_, i) => (count - i) << 24));
  const index = upload(Uint32Array.from({ length: count }, (_, i) => i));
  const countBuffer = upload(new Uint32Array([count - 1, 0, 0, 0]));
  // Odd-pass indirect sort is the only path through indirect copy-back.
  const sort = createGPUSortModule('radix-8bit', device);
  sort.configure({ count, buffers: { depth, index } });
  const encoder = device.createCommandEncoder();
  sort.executeIndirect(encoder, { countBuffer, maxCount: count });
  device.queue.submit([encoder.finish()]);
  sort.destroy(); depth.destroy(); index.destroy(); countBuffer.destroy();
  await rasterizationGPU({ device, cloud, width, height,
    viewmats: new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]),
    Ks: new Float32Array([24, 0, 0, 0, 24, 0, 16, 12, 1]) });
  await device.queue.onSubmittedWorkDone();
}

function finalize(capture, audit) {
  const { modules, pipelines, errors } = capture;
  const seenSites = new Map(), usedFragments = new Set();
  const originPath = line => line?.match(/\/((?:src|vendor)\/[^?:)]+)/)?.[1];
  for (const module of modules) {
    for (const line of module.sites) {
      const path = originPath(line);
      if (!seenSites.has(path)) seenSites.set(path, new Set());
      seenSites.get(path).add(line);
    }
    module.source ??= originPath(module.origin[0]);
    const name = module.source?.split('/').at(-1).split('.')[0];
    const key = module.vendor ?? (name === 'psnrTextureCompute'
      ? module.code.includes('struct CompareParams') ? 'psnrTextureCompare' : 'psnrTextureReduce' : name);
    module.slot = order.indexOf(key);
    if (module.slot < 0) errors.push(`Unmapped shader: ${module.source} (${key})`);
    module.sha256 = createHash('sha256').update(module.code).digest('hex');
    module.origins = [module.source];
    for (const [path, text] of audit.fragments) {
      if (text && module.code.includes(text)) {
        usedFragments.add(path);
        module.origins.push(path);
      }
    }
    const source = module.code.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '');
    module.entries = Array.from(source.matchAll(/@(compute|vertex|fragment)\b[^{};]*?\bfn\s+(\w+)\s*\(/g),
      ([, stage, entry]) => ({ stage, entry }));
    if (!module.entries.length || module.validation.status !== 'validated') errors.push(`Invalid WGSL: ${module.source} (${key})`);
    if (!module.observed) errors.push(`Inventory-only shader: ${module.source} (${key})`);
  }
  for (const [path, count] of Object.entries(audit.sites)) {
    const seen = seenSites.get(path)?.size ?? 0;
    // raster.ts conditionally creates the BACKWARD_SUBGROUPS module only when the adapter enables 'subgroups'.
    const optionalSubgroups = path === 'src/splat/training/raster.ts' && count === 2 && seen === 1;
    if (seen !== count && !optionalSubgroups) errors.push(`Expected ${count} shader creation sites in ${path}, saw ${seen}`);
  }
  for (const path of audit.fragments.keys()) if (!usedFragments.has(path)) errors.push(`Unused WGSL source: ${path}`);
  for (const [slot, name] of order.entries()) {
    if (modules.filter(m => m.slot === slot).length !== 1) errors.push(`Expected exactly one ${name} specialization`);
  }
  const original = modules.slice();
  modules.sort((a, b) => a.slot - b.slot);
  const remap = original.map(m => modules.indexOf(m));
  for (const pipeline of pipelines) {
    pipeline.idx = remap[pipeline.idx];
    if (pipeline.fragment !== undefined) pipeline.fragmentIdx = remap[pipeline.fragmentIdx];
    if (!Number.isInteger(pipeline.idx) || (pipeline.fragment && !Number.isInteger(pipeline.fragmentIdx))) errors.push('Unidentified pipeline module');
  }
  for (const [idx, module] of modules.entries()) {
    const stem = module.source?.split('/').at(-1).split('.')[0];
    const name = module.vendor ? module.slot < 17 ? 'gaussianRenderer' : module.vendor : module.label ?? stem ?? 'module';
    module.file = String(idx).padStart(2, '0') + '-' + name.replace(/[^A-Za-z0-9]+/g, '-').slice(0, 50) + '.wgsl';
    for (const entry of module.entries) {
      const matching = pipelines.filter(p => entry.stage === 'fragment' ? p.fragmentIdx === idx && p.fragment === entry.entry
        : p.idx === idx && p.entry === entry.entry && p.kind === (entry.stage === 'compute' ? 'Compute' : 'Render'));
      entry.submissions = matching.reduce((n, p) => n + p.submissions, 0);
      entry.status = entry.submissions ? 'submitted' : matching.length ? 'pipeline-only' : 'unobserved';
      // Structure includes the shared projection source but never creates these pipelines.
      if (!entry.submissions && !(module.slot === 6 && ['projectGaussians', 'updateGaussians', 'prepareCoast'].includes(entry.entry))) {
        errors.push(`No submitted invocation: ${module.file}:${entry.entry}`);
      }
    }
    delete module.slot;
  }
}

async function run(output) {
  if (!output || process.argv.length !== 3) throw new Error('Usage: node scripts/kernelverify/capture.mjs <outputDir>');
  const dataset = process.env.KV_DATASET;
  const photos = dataset ? (await readdir(join(dataset, 'images'))).filter(n => /\.jpe?g$/i.test(n)).sort().filter((_, i) => i % 12 === 0) : null;
  if (photos && photos.length < 3) throw new Error('Expected at least three selected dataset photos');
  const maxImageSize = Number(process.env.KV_MAX_IMAGE_SIZE ?? 1280);
  if (!Number.isSafeInteger(maxImageSize) || maxImageSize <= 0) throw new Error('Invalid KV_MAX_IMAGE_SIZE');
  const audit = await inventory();
  const directory = resolve(output);
  await mkdir(directory, { recursive: true });
  if ((await readdir(directory)).some(file => file === 'wgsl' || file === 'capture.json')) throw new Error('Refusing to overwrite a capture');
  const server = await createServer({ base: '/', logLevel: 'error',
    server: { host: '127.0.0.1', port: 0, open: false, hmr: false, watch: null },
    resolve: { alias: [{ find: /^gs-toolbox$/, replacement: resolve('vendor/gs-toolbox/dist/index.js').replaceAll('\\', '/') }] },
  });
  let browser;
  try {
    await server.listen();
    const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
    const args = ['--enable-webgl', '--use-gl=angle', '--ignore-gpu-blocklist', '--enable-unsafe-webgpu', '--enable-webgpu-developer-features'];
    const software = process.env.KV_SOFTWARE === '1';
    if (software) args.push('--enable-features=Vulkan', '--use-vulkan=swiftshader');
    else if (process.platform === 'win32') args.push('--use-angle=d3d11');
    // On Windows the full Chromium distribution includes DXIL for Dawn/D3D12.
    const channel = process.env.COLMAP_WEBVIEW_WEBGPU_CHANNEL || (process.platform === 'win32' ? 'chromium' : undefined);
    browser = await chromium.launch({ headless: true, channel, args });
    const page = await browser.newPage();
    page.on('pageerror', error => audit.errors.push(error.message));
    if (photos) {
      const files = new Map(photos.map(name => [name, join(dataset, 'images', name)]));
      for (const name of ['cameras.bin', 'images.bin', 'points3D.bin']) files.set(name, join(dataset, 'sparse', '0', name));
      await page.route(`${origin}/__capture__/*`, route => {
        const file = files.get(decodeURIComponent(new URL(route.request().url()).pathname.split('/').at(-1)));
        return file ? route.fulfill({ path: file }) : route.abort();
      });
    }
    await page.addInitScript(installCapture);
    await installTiming(page);
    await page.goto(`${origin}/e2e-webgpu-harness.html`, { waitUntil: 'domcontentloaded' });
    let workload;
    try {
      workload = await page.evaluate(captureTraining, { photos, maxImageSize });
      await page.evaluate(captureMetrics);
      await page.evaluate(captureVendor);
    } catch (error) { audit.errors.push(error.message); }
    const common = await page.evaluate(async paths => {
      const capture = globalThis.kvCapture;
      if (!capture) throw new Error('No WebGPU capture context; check Chromium WebGPU availability');
      if (!capture.device) return;
      await capture.vendorSources(capture.device, paths);
      return (await import('/src/splat/training/kernels.ts')).COMMON;
    }, audit.vendor);
    if (common) audit.fragments.set('src/splat/training/kernels.ts', common);
    const timing = await readTiming(page);
    const capture = await page.evaluate(() => globalThis.kvCapture.finish());
    Object.assign(capture, { workload, timing });
    capture.errors.push(...audit.errors);
    finalize(capture, audit);
    await mkdir(join(directory, 'wgsl'));
    for (const module of capture.modules) {
      await writeFile(join(directory, 'wgsl', module.file), module.code, { flag: 'wx' });
      delete module.code;
    }
    await writeFile(join(directory, 'capture.json'), JSON.stringify(capture, null, 2) + '\n', { flag: 'wx' });
    console.log(`${capture.modules.length} WGSL modules, ${capture.pipelines.length} pipelines, ${capture.calls.length} submitted calls`);
    if (capture.errors.length) throw new Error(capture.errors.join('\n'));
  } finally {
    await browser?.close();
    await server.close();
  }
}

await run(process.argv[2]);
