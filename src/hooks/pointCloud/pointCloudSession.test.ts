import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildPoint3D, buildWasmReconstructionWrapper } from '../../test/builders';
import { appLogger } from '../../utils/logger';
import { createPointCloudKernel, type PointCloudFrame, type PointCloudRequest } from './pointCloudKernel';
import { createPointCloudSession, preparePointCloudColumns } from './pointCloudSession';
import {
  createPointCloudWorkerRenderer,
  type PointCloudWorkerReply,
  type PointCloudWorkerRequest,
} from './pointCloudWorkerProtocol';

const full: PointCloudRequest = {
  filters: { minTrackLength: 1, maxReprojectionError: Infinity, thinning: 0 },
  style: { colorMode: 'rgb', floorColorMode: 'off', pointDistances: null, distanceThreshold: 0 },
  limit: Infinity,
};
const preview = { ...full, limit: 2 };
const filtered = { ...full, filters: { ...full.filters, minTrackLength: 2 } };
const highId = 18_446_744_073_709_551_614n;

function example(immutableBuffers = true) {
  const arrays = {
    positions: new Float32Array([-1, 1, 2, 3, 4, 5, 6, 7, 8, 9, -1]).subarray(1, 10),
    colors: new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]),
    errors: new Float32Array([2, 1, 3]),
    trackLengths: new Uint32Array([3, 1, 2]),
    point3DIds: new BigUint64Array([highId, 8n, 63n]),
  };
  const wasmReconstruction = Object.assign(buildWasmReconstructionWrapper(arrays), { immutableBuffers });
  return { arrays, input: { wasmReconstruction, points3D: undefined } };
}

function largeExample() {
  const count = 100_001;
  const positions = new Float32Array(count * 3 + 2).subarray(1, -1);
  const colors = new Float32Array(count * 3);
  const point3DIds = new BigUint64Array(count);
  const errors = new Float32Array(count);
  const trackLengths = new Uint32Array(count);
  for (let i = 0; i < count; i++) {
    positions[i * 3] = i;
    colors[i * 3] = i / (count - 1);
    point3DIds[i] = highId - BigInt(i);
    errors[i] = i;
    trackLengths[i] = 1 + i % 3;
  }

  // Distinguish the bounded gather from scanning source arrays on the UI thread.
  let reads = 0;
  function observe<T extends Float32Array | BigUint64Array | Uint32Array>(array: T) {
    return new Proxy(array, {
      get(target, key) {
        if (typeof key === 'string' && Number.isInteger(Number(key))) reads++;
        return Reflect.get(target, key, target);
      },
    });
  }
  const wasmReconstruction = Object.assign(buildWasmReconstructionWrapper({
    positions: observe(positions), colors: observe(colors), point3DIds: observe(point3DIds),
    errors: observe(errors), trackLengths: observe(trackLengths),
  }), { immutableBuffers: true });
  return {
    input: { wasmReconstruction, points3D: undefined },
    columns: { positions, colors, point3DIds, errors, trackLengths, fromMap: false },
    get reads() { return reads; },
  };
}

// Exercise the actual renderer and ownership transfer in both directions. Hold
// a reply when a test needs to change the scene while the worker is busy.
function installWorker(hold?: 'received' | 'frame') {
  const held = Promise.withResolvers<() => void>();
  const workers: RenderingWorker[] = [];
  const uploaded: Record<string, number> = {};
  const frames: Extract<PointCloudWorkerReply, { type: 'frame' }>[] = [];
  class RenderingWorker {
    onmessage?: (event: { data: PointCloudWorkerReply }) => void;
    onerror?: (event: ErrorEvent) => void;
    terminated = false;
    constructor() {
      workers.push(this);
    }
    render = createPointCloudWorkerRenderer((reply, transfer) => {
      const data = structuredClone(reply, { transfer });
      // A queued callback can still run after its worker has been retired.
      const receive = this.onmessage;
      const release = () => receive?.({ data });
      if (data.type === 'frame') frames.push(data);
      if (data.type === hold) {
        hold = undefined;
        held.resolve(release);
        return;
      }
      queueMicrotask(release);
    });
    postMessage(message: PointCloudWorkerRequest, transfer: Transferable[]) {
      const data = structuredClone(message, { transfer });
      if (data.type === 'column') {
        uploaded[data.column] = (uploaded[data.column] ?? 0) + data.bytes.byteLength;
      }
      this.render(data);
    }
    terminate() {
      this.terminated = true;
    }
  }
  vi.stubGlobal('Worker', RenderingWorker);
  return { held: held.promise, workers, uploaded, frames };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// Worker transfers in jsdom use Node's typed-array prototypes. Compare the
// payloads in one realm; the ownership assertions below use the original views.
function expectFrame(actual: PointCloudFrame, expected: PointCloudFrame) {
  expect(structuredClone(actual)).toEqual(structuredClone(expected));
}

describe('point-cloud source and transfer ownership', () => {
  it('reuses immutable identity buffers and only sends additional channels when needed', async () => {
    const { uploaded, frames } = installWorker();
    const { arrays, input } = example();
    const columns = preparePointCloudColumns(input).read(full.filters);
    expect(columns.positions).toBe(arrays.positions);
    expect(columns.colors).toBe(arrays.colors);
    expect(columns.point3DIds).toBe(arrays.point3DIds);
    const reference = createPointCloudKernel(columns);
    const session = createPointCloudSession(input);
    expectFrame(await session.render(preview, true), reference.render(preview, true));
    const exact = await session.render(full, true);
    expectFrame(exact, reference.render(full, true));
    expect(exact.geometry?.positions).toBe(arrays.positions);
    expect(exact.geometry?.point3DIds).toBe(arrays.point3DIds);
    expect(Array.from(arrays.point3DIds)).toEqual([highId, 8n, 63n]);
    expect(frames[1].frame.geometry).not.toHaveProperty('positions');
    expect(frames[1].frame.geometry).not.toHaveProperty('point3DIds');
    expect(uploaded).toEqual({ positions: 36, point3DIds: 24, colors: 36 });

    const distances = new Float32Array([-1, 0, 2]);
    const floor: PointCloudRequest = {
      ...full, style: { ...full.style, floorColorMode: 'binary', pointDistances: distances },
    };
    const recolors: PointCloudRequest[] = [
      { ...full, style: { ...full.style, colorMode: 'trackLength' } },
      floor,
      { ...floor, style: { ...floor.style, distanceThreshold: 1 } },
    ];
    for (const request of recolors) {
      expectFrame(await session.render(request, false), reference.render(request, false));
    }
    expect(uploaded).toEqual({ positions: 36, point3DIds: 24, colors: 36, trackLengths: 12, pointDistances: 12 });
    expect(Array.from(distances)).toEqual([-1, 0, 2]);
    expectFrame(await session.render(filtered, true), reference.render(filtered, true));
    const replaced = { ...floor, style: { ...floor.style, pointDistances: new Float32Array([0, 2, 0]) } };
    expectFrame(await session.render(replaced, true), reference.render(replaced, true));
    expect(uploaded.errors).toBe(12);
    expect(uploaded.pointDistances).toBe(24);
    session.dispose();
  });

  it('captures live heap views before they can detach, including later filter and color inputs', async () => {
    installWorker();
    const { arrays, input } = example(false);
    const session = createPointCloudSession(input);
    const transfer = Object.values(arrays).map(array => array.buffer);
    structuredClone(arrays, { transfer });
    const frame = await session.render(filtered, true);
    expect(Array.from(frame.geometry!.positions)).toEqual([1, 2, 3, 7, 8, 9]);
    expect(Array.from(frame.geometry!.point3DIds!)).toEqual([highId, 63n]);
    expect(Array.from(frame.colors)).toEqual([1, 0, 0, 0, 0, 1]);
    session.dispose();
  });

  it('assembles a large offset view across chunk boundaries without copying adjacent bytes', async () => {
    const { uploaded } = installWorker();
    const count = 360_000;
    const positions = new Float32Array(count * 3 + 2).subarray(1, -1);
    positions[0] = 1;
    positions[positions.length - 1] = 9;
    const wasmReconstruction = Object.assign(buildWasmReconstructionWrapper({
      positions, errors: new Float32Array(count), trackLengths: new Uint32Array(count).fill(1),
    }), { immutableBuffers: true });
    const session = createPointCloudSession({ wasmReconstruction, points3D: undefined });
    const request = { ...preview, filters: { ...preview.filters, thinning: count - 2 } };
    const { geometry } = await session.render(request, true);
    expect(Array.from(geometry!.positions)).toEqual([1, 0, 0, 0, 0, 9]);
    expect(Array.from(geometry!.point3DIds!)).toEqual([1n, BigInt(count)]);
    expect(uploaded.positions).toBe(positions.byteLength);
    session.dispose();
  });

  it('falls back from unusable WASM positions to the Map without rounding filter values', async () => {
    installWorker();
    const wasmReconstruction = buildWasmReconstructionWrapper({ positions: new Float32Array([NaN, 0, 0]) });
    const points3D = new Map([
      [8n, buildPoint3D({ point3DId: 8n, error: 1 + Number.EPSILON })],
      [highId, buildPoint3D({ point3DId: highId, error: 1, rgb: [255, 0, 0], xyz: [1, 2, 3] })],
    ]);
    const session = createPointCloudSession({ wasmReconstruction, points3D });
    const { geometry, colors } = await session.render({
      ...full, filters: { ...full.filters, minTrackLength: 0, maxReprojectionError: 1 },
    }, true);
    expect(Array.from(geometry!.point3DIds!)).toEqual([highId]);
    expect(Array.from(geometry!.positions)).toEqual([1, 2, 3]);
    expect(Array.from(colors)).toEqual([1, 0, 0]);
    session.dispose();
    expect(preparePointCloudColumns({ wasmReconstruction, points3D: undefined }).read(full.filters).positions).toHaveLength(0);
  });

  it.each(['errors', 'trackLengths'] as const)('switches entire row sources when WASM lacks %s', async missing => {
    installWorker();
    const { arrays } = example();
    const wasmReconstruction = Object.assign(buildWasmReconstructionWrapper({ ...arrays, [missing]: null }), {
      immutableBuffers: true,
    });
    const track = [{ imageId: 1, point2DIdx: 0 }, { imageId: 2, point2DIdx: 0 }];
    const points3D = new Map([
      [63n, buildPoint3D({ point3DId: 63n, xyz: [7, 8, 9], rgb: [0, 0, 255], track })],
      [8n, buildPoint3D({ point3DId: 8n, track: [] })],
      [highId, buildPoint3D({ point3DId: highId, xyz: [1, 2, 3], rgb: [255, 0, 0], track })],
    ]);
    const session = createPointCloudSession({ wasmReconstruction, points3D });
    const initial = await session.render(full, true);
    expect(initial.geometry!.positions).toBe(arrays.positions);
    expect(initial.geometry!.point3DIds).toBe(arrays.point3DIds);

    const result = await session.render(filtered, true);
    expect(Array.from(result.geometry!.point3DIds!)).toEqual([63n, highId]);
    expect(Array.from(result.geometry!.positions)).toEqual([7, 8, 9, 1, 2, 3]);
    expect(Array.from(result.colors)).toEqual([0, 0, 1, 1, 0, 0]);

    const unfiltered = await session.render(full, true);
    expect(unfiltered.geometry!.positions).toBe(arrays.positions);
    expect(unfiltered.geometry!.point3DIds).toBe(arrays.point3DIds);
    session.dispose();
  });
});

describe('bounded point-cloud previews', () => {
  it('gathers just the sampled positions, IDs and RGB before the exact worker upload', async () => {
    const { workers, uploaded, frames } = installWorker();
    const source = largeExample();
    const { input, columns } = source;
    const session = createPointCloudSession(input);
    const request = { ...full, limit: 5 };
    const first = await session.render(request, true);
    expect(workers).toHaveLength(0);
    expect(uploaded).toEqual({});
    expect(source.reads).toBeLessThanOrEqual(1 + 7 * request.limit);
    expectFrame(first, createPointCloudKernel(columns).render(request, true));

    const exact = await session.render(full, true);
    expect(frames).toHaveLength(1);
    expect(uploaded).toEqual({
      positions: columns.positions.byteLength, point3DIds: columns.point3DIds.byteLength, colors: columns.colors.byteLength,
    });
    expect(exact.geometry!.positions).toBe(input.wasmReconstruction.getPositions());
    expect(exact.geometry!.point3DIds).toBe(input.wasmReconstruction.getPoint3DIds());
    expect(exact.colors).toHaveLength(columns.colors.length);
    for (let i = 0; i < request.limit; i++) {
      const row = i * 25_000;
      expect(first.geometry!.positions[i * 3]).toBe(row);
      expect(first.geometry!.point3DIds![i]).toBe(highId - BigInt(row));
      expect(first.colors[i * 3]).toBe(exact.colors[row * 3]);
    }
    session.dispose();
  });

  it('keeps implicit IDs and white colors at the preview cap, then offloads larger jobs', async () => {
    const { uploaded, frames } = installWorker();
    const positions = new Float32Array(120_000 * 3);
    const wasmReconstruction = Object.assign(buildWasmReconstructionWrapper({ positions }), { immutableBuffers: true });
    const session = createPointCloudSession({ wasmReconstruction, points3D: undefined });
    const first = await session.render({ ...full, limit: 32_768 }, true);
    expect(uploaded).toEqual({});
    expect(first.geometry!.point3DIds!.at(-1)).toBe(120_000n);
    expect(first.colors).toHaveLength(32_768 * 3);
    expect(Array.from(first.colors.subarray(-3))).toEqual([1, 1, 1]);
    const larger = await session.render({ ...full, limit: 32_769 }, true);
    expect(larger.geometry!.point3DIds!).toHaveLength(32_769);
    expect(uploaded.positions).toBe(positions.byteLength);
    expect(frames).toHaveLength(1);
    session.dispose();
  });

  it.each(['error', 'trackLength', 'distance', 'binary'] as const)('keeps %s previews on the worker', async mode => {
    const { frames } = installWorker();
    const { input, columns } = largeExample();
    const style = mode === 'error' || mode === 'trackLength'
      ? { ...full.style, colorMode: mode }
      : { ...full.style, floorColorMode: mode, pointDistances: columns.errors };
    const request = { ...preview, style };
    const session = createPointCloudSession(input);
    expectFrame(await session.render(request, true), createPointCloudKernel(columns).render(request, true));
    expect(frames).toHaveLength(1);
    session.dispose();
  });

  it('coalesces a deferred preview and refinement into the latest filtered worker request', async () => {
    const { frames } = installWorker();
    const paused = Promise.withResolvers<void>();
    const resume = Promise.withResolvers<void>();
    vi.stubGlobal('scheduler', { yield() { paused.resolve(); return resume.promise; } });
    const source = largeExample();
    const session = createPointCloudSession(source.input);
    const initialReads = source.reads;
    const first = expect(session.render(preview, true)).rejects.toMatchObject({ name: 'AbortError' });
    await paused.promise;
    const middle = expect(session.render(full, true)).rejects.toMatchObject({ name: 'AbortError' });
    const request = { ...filtered, limit: 7 };
    const latest = session.render(request, true);
    resume.resolve();
    await Promise.all([first, middle]);
    expectFrame(await latest, createPointCloudKernel(source.columns).render(request, true));
    expect(source.reads).toBe(initialReads);
    expect(frames).toHaveLength(1);
    session.dispose();
  });

  it('pauses an in-flight upload for a new preview and resumes without copying the same column twice', async () => {
    const { held, uploaded, frames } = installWorker('received');
    const { input, columns } = largeExample();
    const session = createPointCloudSession(input);
    const first = expect(session.render(full, true)).rejects.toMatchObject({ name: 'AbortError' });
    const release = await held;
    const latest = session.render(preview, true);
    release();
    await first;
    expectFrame(await latest, createPointCloudKernel(columns).render(preview, true));
    expect(uploaded).toEqual({ positions: columns.positions.byteLength });
    expect(frames).toHaveLength(0);
    const exact = await session.render(full, true);
    expect(exact.colors).toHaveLength(columns.colors.length);
    expect(uploaded.positions).toBe(columns.positions.byteLength);
    expect(frames).toHaveLength(1);
    session.dispose();
  });
});

describe('point-cloud session lifecycle', () => {
  it('recovers the newest request when startup stalls and ignores late worker events', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const warn = vi.spyOn(appLogger, 'warn').mockImplementation(() => undefined);
    const { held, workers } = installWorker('received');
    const session = createPointCloudSession(example().input);
    const first = expect(session.render(preview, true)).rejects.toMatchObject({ name: 'AbortError' });
    const release = await held;
    const lateError = workers[0].onerror!;
    const latest = session.render(filtered, true);
    await first;
    await vi.runAllTimersAsync();
    expect(workers[0].terminated).toBe(true);
    expect(Array.from((await latest).geometry!.point3DIds!)).toEqual([highId, 63n]);

    const next = session.render(preview, true);
    release();
    lateError(new ErrorEvent('error', { message: 'late startup error' }));
    await vi.runAllTimersAsync();
    expect(Array.from((await next).geometry!.positions)).toEqual([1, 2, 3, 7, 8, 9]);
    expect(warn).toHaveBeenCalledOnce();
    session.dispose();
  });

  it('does not time out a slow frame after the worker acknowledges its first upload', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { held, workers } = installWorker('frame');
    const session = createPointCloudSession(example().input);
    const frame = session.render(preview, true);
    const release = await held;
    await vi.runAllTimersAsync();
    expect(workers[0].terminated).toBe(false);
    release();
    expect(Array.from((await frame).geometry!.point3DIds!)).toEqual([highId, 63n]);
    session.dispose();
  });

  it('disposes a stalled worker without starting a local render later', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const warn = vi.spyOn(appLogger, 'warn').mockImplementation(() => undefined);
    const { held, workers } = installWorker('received');
    const session = createPointCloudSession(example().input);
    const frame = session.render(preview, true);
    const release = await held;
    session.dispose();
    await expect(frame).rejects.toMatchObject({ name: 'AbortError' });
    expect(workers[0].terminated).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    release();
    await vi.runAllTimersAsync();
    expect(warn).not.toHaveBeenCalled();
  });

  it('reselects the Map if filters change while local rendering is deferred', async () => {
    vi.stubGlobal('Worker', undefined);
    const paused = Promise.withResolvers<void>();
    const resume = Promise.withResolvers<void>();
    vi.stubGlobal('scheduler', { yield() { paused.resolve(); return resume.promise; } });
    const wasmReconstruction = buildWasmReconstructionWrapper({ positions: new Float32Array([1, 2, 3]) });
    const points3D = new Map([[highId, buildPoint3D({
      point3DId: highId, xyz: [7, 8, 9], track: [{ imageId: 1, point2DIdx: 0 }, { imageId: 2, point2DIdx: 0 }],
    })]]);
    const session = createPointCloudSession({ wasmReconstruction, points3D });
    const first = expect(session.render(preview, true)).rejects.toMatchObject({ name: 'AbortError' });
    await paused.promise;
    const latest = session.render(filtered, true);
    resume.resolve();
    await first;
    const { geometry } = await latest;
    expect(Array.from(geometry!.positions)).toEqual([7, 8, 9]);
    expect(Array.from(geometry!.point3DIds!)).toEqual([highId]);
    session.dispose();
  });

  it('stops packing a large Map at the next yield when its scene is disposed', async () => {
    vi.stubGlobal('Worker', undefined);
    const paused = Promise.withResolvers<void>();
    const resume = Promise.withResolvers<void>();
    vi.stubGlobal('scheduler', {
      yield() {
        paused.resolve();
        return resume.promise;
      },
    });
    let visited = 0;
    const point = {
      ...buildPoint3D(),
      get error() {
        visited++;
        return 0;
      },
    };
    const points3D = new Map<bigint, typeof point>();
    for (let i = 0; i < 100_000; i++) points3D.set(BigInt(i), point);
    const session = createPointCloudSession({ wasmReconstruction: null, points3D });
    const frame = session.render(preview, true);
    await paused.promise;
    const packed = visited;
    expect(packed).toBeGreaterThan(0);
    expect(packed).toBeLessThan(points3D.size);
    session.dispose();
    resume.resolve();
    await expect(frame).rejects.toMatchObject({ name: 'AbortError' });
    expect(visited).toBe(packed);
  });

  it('drops superseded frames and coalesces churn while a worker is busy', async () => {
    const { held, frames, workers } = installWorker('frame');
    const session = createPointCloudSession(example().input);
    const first = expect(session.render(full, true)).rejects.toMatchObject({ name: 'AbortError' });
    const release = await held;
    const middle = expect(session.render(preview, true)).rejects.toMatchObject({ name: 'AbortError' });
    const latest = session.render(filtered, true);
    await Promise.all([first, middle]);
    release();
    expect(Array.from((await latest).geometry!.point3DIds!)).toEqual([highId, 63n]);
    expect(frames).toHaveLength(2);
    const cancelled = session.render(full, true);
    session.cancel();
    await expect(cancelled).rejects.toMatchObject({ name: 'AbortError' });
    expect((await session.render(preview, true)).geometry?.positions).toHaveLength(6);
    expect(workers).toHaveLength(1);
    session.dispose();
  });

  it('terminates an active worker and refuses late frames and future requests after disposal', async () => {
    const { held, workers } = installWorker('frame');
    const session = createPointCloudSession(example().input);
    const frame = session.render(preview, true);
    const release = await held;
    session.dispose();
    release();
    await expect(frame).rejects.toMatchObject({ name: 'AbortError' });
    await expect(session.render(full, true)).rejects.toMatchObject({ name: 'AbortError' });
    expect(workers[0].terminated).toBe(true);
  });

  it('recovers only the latest job from a crash using the retained snapshot', async () => {
    vi.spyOn(appLogger, 'warn').mockImplementation(() => undefined);
    const { held, workers } = installWorker('frame');
    const { input, arrays } = example();
    const session = createPointCloudSession(input);
    const first = expect(session.render(preview, true)).rejects.toMatchObject({ name: 'AbortError' });
    const release = await held;
    const latest = session.render(full, true);
    workers[0].onerror!(new ErrorEvent('error', { message: 'worker crashed' }));
    release();
    await first;
    expect((await latest).geometry?.positions).toBe(arrays.positions);
    expect(Array.from((await session.render(filtered, true)).geometry!.point3DIds!)).toEqual([highId, 63n]);
    expect(workers[0].terminated).toBe(true);
    expect(workers).toHaveLength(1);
    session.dispose();
  });

  it.each(['missing', 'blocked', 'postMessage'])('uses the local kernel when the worker is %s', async failure => {
    vi.spyOn(appLogger, 'warn').mockImplementation(() => undefined);
    vi.stubGlobal('Worker', failure === 'missing' ? undefined : class {
      constructor() {
        if (failure === 'blocked') throw new DOMException('Blocked', 'SecurityError');
      }
      postMessage() { throw new DOMException('Failed', 'DataCloneError'); }
      terminate = vi.fn();
    });
    const session = createPointCloudSession(example().input);
    const cancelled = expect(session.render(preview, true)).rejects.toMatchObject({ name: 'AbortError' });
    const frame = await session.render(filtered, true);
    await cancelled;
    expect(Array.from(frame.geometry!.point3DIds!)).toEqual([highId, 63n]);
    expect(Array.from(frame.colors)).toEqual([1, 0, 0, 0, 0, 1]);
    session.dispose();
  });
});
