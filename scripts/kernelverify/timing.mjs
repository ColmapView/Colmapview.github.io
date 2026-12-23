import { stats } from '../performance/metrics.mjs';

export async function installTiming(page) {
  await page.addInitScript(() => {
    const feature = 'timestamp-query';
    const passesPerSet = 2048; // The WebGPU limit is 4096 queries per set.
    const passLimit = 4 * passesPerSet;
    const devices = new Map();
    const encoders = new WeakMap();
    const passes = new WeakMap();
    const { GPUAdapter, GPUDevice, GPUCommandEncoder, GPUComputePassEncoder, GPURenderPassEncoder,
      GPUBufferUsage, GPUMapMode } = globalThis;

    // Each pass owns a fresh pair until collection. Queue order lets one final
    // copy per device collect all submissions without stalling the training loop.
    async function collect(device, { sets, samples, skipped }) {
      const result = { label: device.label, skipped, stages: [] };
      if (!device.features.has(feature)) return { ...result, reason: 'Device lacks timestamp-query' };
      if (!samples.length) return { ...result, reason: 'No eligible GPU passes' };
      let resolve, readback;
      try {
        const size = samples.length * 16;
        resolve = device.createBuffer({ size, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC });
        readback = device.createBuffer({ size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
        const encoder = device.createCommandEncoder();
        for (const [i, set] of sets.entries()) {
          const first = i * passesPerSet;
          const count = Math.min(samples.length - first, passesPerSet);
          encoder.resolveQuerySet(set, 0, count * 2, resolve, first * 16);
        }
        encoder.copyBufferToBuffer(resolve, 0, readback, 0, size);
        device.queue.submit([encoder.finish()]);
        await readback.mapAsync(GPUMapMode.READ);
        const times = new BigUint64Array(readback.getMappedRange());
        const stages = new Map();
        for (const [i, sample] of samples.entries()) {
          const start = times[2 * i], end = times[2 * i + 1];
          // Unsubmitted/unwritten queries resolve to zero. Equal nonzero timestamps
          // are real quantized readings; dropping them would bias timings upwards.
          const elapsed = end - start;
          if (!start || elapsed < 0n || elapsed > BigInt(Number.MAX_SAFE_INTEGER)) {
            skipped.invalidTimestamps++;
          } else if (!sample.pipelineIndices.length) {
            skipped.noDrawOrDispatch++;
          } else if (sample.pipelineIndices.includes(null)) {
            skipped.unidentifiedPipeline++;
          } else {
            const key = JSON.stringify(sample);
            if (!stages.has(key)) stages.set(key, { ...sample, durations: [] });
            stages.get(key).durations.push(Number(elapsed));
          }
        }
        result.stages = [...stages.values()];
        if (!result.stages.length) result.reason = 'No attributable GPU pass timestamps';
      } catch (error) {
        if (!(error instanceof DOMException)) throw error;
        result.reason = `GPU timestamp readback failed: ${error.message}`;
      } finally {
        readback?.destroy();
        resolve?.destroy();
        for (const set of sets) set.destroy();
      }
      return result;
    }

    globalThis.kvReadTiming = async () => {
      const report = { source: feature, scope: 'whole pass', passLimitPerDevice: passLimit, devices: [] };
      if (!GPUAdapter) report.reason = 'WebGPU unavailable';
      else if (!devices.size) report.reason = 'No WebGPU command encoders observed';
      else report.devices = await Promise.all(Array.from(devices, ([device, data]) => collect(device, data)));
      return report;
    };
    if (!GPUAdapter) return;

    const request = GPUAdapter.prototype.requestDevice;
    GPUAdapter.prototype.requestDevice = function (descriptor) {
      if (!this.features.has(feature)) return request.call(this, descriptor);
      const requiredFeatures = Array.from(descriptor?.requiredFeatures ?? []);
      if (!requiredFeatures.includes(feature)) requiredFeatures.push(feature);
      return request.call(this, { ...descriptor, requiredFeatures });
    };

    const createEncoder = GPUDevice.prototype.createCommandEncoder;
    GPUDevice.prototype.createCommandEncoder = function (descriptor) {
      const encoder = createEncoder.call(this, descriptor);
      if (!devices.has(this)) devices.set(this, {
        sets: [], samples: [],
        skipped: { existingTimestampWrites: 0, passLimit: 0, invalidTimestamps: 0, noDrawOrDispatch: 0, unidentifiedPipeline: 0 },
      });
      if (this.features.has(feature)) encoders.set(encoder, this);
      return encoder;
    };

    function observe(kind, prototype, commands) {
      const name = `begin${kind}Pass`;
      const begin = GPUCommandEncoder.prototype[name];
      GPUCommandEncoder.prototype[name] = function (descriptor) {
        const device = encoders.get(this);
        if (!device) return begin.call(this, descriptor);
        const { sets, samples, skipped } = devices.get(device);
        // Production's adaptive batch timer owns its descriptors and query set.
        if (descriptor?.timestampWrites) skipped.existingTimestampWrites++;
        else if (samples.length >= passLimit) skipped.passLimit++;
        else {
          const index = (samples.length % passesPerSet) * 2;
          if (!index) sets.push(device.createQuerySet({ type: 'timestamp', count: passesPerSet * 2 }));
          const timestampWrites = { querySet: sets.at(-1), beginningOfPassWriteIndex: index, endOfPassWriteIndex: index + 1 };
          const pass = begin.call(this, { ...descriptor, timestampWrites });
          const sample = { kind, label: pass.label, pipelineIndices: [] };
          samples.push(sample);
          passes.set(pass, { sample });
          return pass;
        }
        return begin.call(this, descriptor);
      };

      const setPipeline = prototype.setPipeline;
      prototype.setPipeline = function (pipeline) {
        setPipeline.call(this, pipeline);
        const current = passes.get(this);
        if (current) current.pipeline = pipeline;
      };
      for (const command of commands) {
        const issue = prototype[command];
        prototype[command] = function (...args) {
          issue.apply(this, args);
          const current = passes.get(this);
          if (!current) return;
          // Ordered indices into capture.pipelines, one per issued command. A
          // fused pass has one duration, never one copy per constituent shader.
          const index = command === 'executeBundles' ? null : globalThis.kvCapture?.pipelineIndex(current.pipeline);
          current.sample.pipelineIndices.push(Number.isInteger(index) && index >= 0 ? index : null);
        };
      }
    }
    observe('Compute', GPUComputePassEncoder.prototype, ['dispatchWorkgroups', 'dispatchWorkgroupsIndirect']);
    observe('Render', GPURenderPassEncoder.prototype, ['draw', 'drawIndexed', 'drawIndirect', 'drawIndexedIndirect', 'executeBundles']);
  });
}

export async function readTiming(page) {
  const report = await page.evaluate(() => globalThis.kvReadTiming());
  for (const device of report.devices) {
    device.stages = device.stages.map(({ durations, ...stage }) => {
      const equalTimestamps = durations.reduce((count, ns) => count + Number(ns === 0), 0);
      return {
        ...stage,
        samples: durations.length,
        equalTimestamps,
        durationNs: stats(durations),
        ...(equalTimestamps === durations.length && { reason: 'No elapsed time resolved at GPU timestamp precision' }),
      };
    });
  }
  return report;
}
