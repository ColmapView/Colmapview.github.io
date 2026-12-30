import * as gpuMatchNs from 'websfm-core/gpu-match';
import { createGpuSiftRunner, type GpuSiftRunner } from '../gpuSift';
import {
  createGpuVladRunner,
  type GpuResidentVladInput,
  type GpuVladRunner,
} from '../gpuVlad';
import {
  createGpuVerifier,
  type GpuVerifier,
} from '../gpuVerify';
import { packMatchPairs, toErrorMessage } from '../workerUtils';
import type {
  GpuMatchBatchPairInput,
  GpuMatchBatchResult,
  GpuMatchWorkerRequest,
  GpuMatchWorkerResponse,
  GpuSiftWorkerOutput,
  GpuUploadResult,
} from '../matchGpuProtocol';

const { beginGpuMatchRun, endGpuMatchRun, matchDescriptorsGpu } = gpuMatchNs;
const gpuMatchExtras = gpuMatchNs as unknown as {
  getActiveMatchDevice?: () => GPUDevice | null;
  uploadGpuDescriptors?: (args: {
    runId: string;
    id: string;
    desc: Float32Array | Uint8Array;
    dim: number;
  }) => Promise<GpuUploadResult>;
  registerGpuDescriptorsDirect?: (args: {
    runId: string;
    id: string;
    descU32Buf: GPUBuffer;
    n: number;
    dim: number;
  }) => Promise<GpuUploadResult | { readonly ok: false; readonly reason: string }>;
  matchDescriptorBatchGpu?: (args: {
    runId: string;
    pairs: readonly GpuMatchBatchPairInput[];
  }) => Promise<GpuMatchBatchResult>;
  getCachedGpuDescriptorEntry?: (args: {
    runId: string;
    id: string;
  }) => { descBuf: GPUBuffer; n: number; isU8: boolean; dim: number } | null;
};

let cachedVladRunner: { device: GPUDevice; runner: GpuVladRunner } | null = null;
let cachedGpuVerifier: { device: GPUDevice; verifier: GpuVerifier } | null = null;
let cachedSiftRunner: {
  device: GPUDevice;
  promise: Promise<GpuSiftRunner | null>;
  runner: GpuSiftRunner | null;
} | null = null;

function getOrCreateSiftRunner(): Promise<GpuSiftRunner | null> {
  const device = gpuMatchExtras.getActiveMatchDevice?.() ?? null;
  if (!device) return Promise.resolve(null);
  if (cachedSiftRunner && cachedSiftRunner.device === device) {
    return cachedSiftRunner.promise;
  }
  cachedSiftRunner?.runner?.dispose();
  const entry: {
    device: GPUDevice;
    promise: Promise<GpuSiftRunner | null>;
    runner: GpuSiftRunner | null;
  } = {
    device,
    promise: Promise.resolve(null),
    runner: null,
  };
  entry.promise = createGpuSiftRunner(device)
    .then((runner) => {
      if (cachedSiftRunner !== entry) {
        runner?.dispose();
        return null;
      }
      entry.runner = runner;
      return runner;
    })
    .catch(() => {
      if (cachedSiftRunner === entry) cachedSiftRunner = null;
      return null;
    });
  cachedSiftRunner = entry;
  return entry.promise;
}

function getOrCreateVladRunner(): GpuVladRunner | null {
  const device = gpuMatchExtras.getActiveMatchDevice?.() ?? null;
  if (!device) return null;
  if (cachedVladRunner && cachedVladRunner.device === device) return cachedVladRunner.runner;
  cachedVladRunner?.runner.dispose();
  const runner = createGpuVladRunner(device);
  if (!runner) {
    cachedVladRunner = null;
    return null;
  }
  cachedVladRunner = { device, runner };
  return runner;
}

function getOrCreateGpuVerifier(): GpuVerifier | null {
  const device = gpuMatchExtras.getActiveMatchDevice?.() ?? null;
  if (!device) return null;
  if (cachedGpuVerifier && cachedGpuVerifier.device === device) return cachedGpuVerifier.verifier;
  cachedGpuVerifier?.verifier.dispose();
  const verifier = createGpuVerifier(device);
  if (!verifier) {
    cachedGpuVerifier = null;
    return null;
  }
  cachedGpuVerifier = { device, verifier };
  return verifier;
}

function disposeAuxiliaryRunners(): void {
  cachedVladRunner?.runner.dispose();
  cachedVladRunner = null;
  cachedGpuVerifier?.verifier.dispose();
  cachedGpuVerifier = null;
  cachedSiftRunner?.runner?.dispose();
  cachedSiftRunner = null;
}

const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<GpuMatchWorkerRequest>) => void) | null;
  postMessage(message: GpuMatchWorkerResponse, transfer?: Transferable[]): void;
};

/**
 * Ephemeral WebGPU matcher worker.
 * Callers MUST terminate this worker in a `finally` block after each matching
 * run so upstream `device.js`'s cached singleton GPU device releases VRAM.
 */
workerScope.onmessage = (event: MessageEvent<GpuMatchWorkerRequest>) => {
  void handleMessage(event.data);
};

async function handleMessage(msg: GpuMatchWorkerRequest): Promise<void> {
  if (!msg) return;

  try {
    if (msg.type === 'begin') {
      const result = await beginGpuMatchRun({
        runId: msg.runId,
        cacheBudgetBytes: msg.cacheBudgetBytes,
      });
      const response: GpuMatchWorkerResponse = { id: msg.id, ok: true, type: 'begin', result };
      workerScope.postMessage(response);
      return;
    }

    if (msg.type === 'upload') {
      const uploadFn = gpuMatchExtras.uploadGpuDescriptors;
      if (!uploadFn) {
        throw new Error('uploadGpuDescriptors is not available in websfm-core/gpu-match.');
      }
      const result = await uploadFn({
        runId: msg.runId,
        id: msg.key,
        desc: msg.desc,
        dim: msg.dim,
      });
      const response: GpuMatchWorkerResponse = { id: msg.id, ok: true, type: 'upload', result };
      workerScope.postMessage(response);
      return;
    }

    if (msg.type === 'matchBatch') {
      const batchFn = gpuMatchExtras.matchDescriptorBatchGpu;
      if (!batchFn) {
        throw new Error('matchDescriptorBatchGpu is not available in websfm-core/gpu-match.');
      }
      const result = await batchFn({
        runId: msg.runId,
        pairs: msg.pairs,
      });
      const transferSet = new Set<ArrayBuffer>();
      for (const item of result.results) {
        if (!item) continue;
        if (item.pairs.buffer instanceof ArrayBuffer) transferSet.add(item.pairs.buffer);
        if (item.distances.buffer instanceof ArrayBuffer) transferSet.add(item.distances.buffer);
      }
      const response: GpuMatchWorkerResponse = {
        id: msg.id,
        ok: true,
        type: 'matchBatch',
        needs: result.needs,
        results: result.results,
      };
      workerScope.postMessage(response, transferSet.size > 0 ? [...transferSet] : undefined);
      return;
    }

    if (msg.type === 'match') {
      const result = await matchDescriptorsGpu({
        runId: msg.runId,
        idA: msg.idA,
        idB: msg.idB,
        descA: msg.descA,
        descB: msg.descB,
        dim: msg.dim,
        ratioThreshold: msg.ratioThreshold,
        crossCheck: msg.crossCheck,
      });

      if ('needs' in result) {
        const response: GpuMatchWorkerResponse = {
          id: msg.id,
          ok: true,
          type: 'match',
          needs: result.needs,
        };
        workerScope.postMessage(response);
        return;
      }

      const { pairs, distances, count } = packMatchPairs(result.matches);

      const response: GpuMatchWorkerResponse = {
        id: msg.id,
        ok: true,
        type: 'match',
        pairs,
        distances,
        count,
      };
      workerScope.postMessage(response, [pairs.buffer, distances.buffer]);
      return;
    }

    if (msg.type === 'vladEncodeBatch') {
      const runner = getOrCreateVladRunner();
      if (!runner) {
        workerScope.postMessage({ id: msg.id, ok: true, type: 'vladEncodeBatch', vectors: null });
        return;
      }
      const vectors = await runner.encodeBatch(msg.images, msg.codebook, msg.dim, msg.words);
      const transfer = vectors.buffer instanceof ArrayBuffer ? [vectors.buffer] : undefined;
      workerScope.postMessage({ id: msg.id, ok: true, type: 'vladEncodeBatch', vectors }, transfer);
      return;
    }

    if (msg.type === 'vladEncodeResidentBatch') {
      const runner = getOrCreateVladRunner();
      const lookup = gpuMatchExtras.getCachedGpuDescriptorEntry;
      if (!runner || !lookup) {
        workerScope.postMessage({ id: msg.id, ok: true, type: 'vladEncodeResidentBatch', vectors: null });
        return;
      }
      const entries: (GpuResidentVladInput | null)[] = msg.ids.map((id) => {
        const hit = lookup({ runId: msg.runId, id });
        if (!hit || !hit.isU8 || hit.dim !== msg.dim || hit.n <= 0) return null;
        return { descBuf: hit.descBuf, count: hit.n, isU8: hit.isU8 };
      });
      const vectors = await runner.encodeResidentBatch(entries, msg.codebook, msg.dim, msg.words);
      const transferSet = new Set<ArrayBuffer>();
      for (const v of vectors) {
        if (v && v.buffer instanceof ArrayBuffer) transferSet.add(v.buffer);
      }
      workerScope.postMessage(
        { id: msg.id, ok: true, type: 'vladEncodeResidentBatch', vectors },
        transferSet.size > 0 ? [...transferSet] : undefined,
      );
      return;
    }

    if (msg.type === 'runGlobalSfm') {
      const device = gpuMatchExtras.getActiveMatchDevice?.() ?? null;
      if (!device) {
        workerScope.postMessage({ id: msg.id, ok: true, type: 'runGlobalSfm', result: null });
        return;
      }
      const { runGlobalSfm } = await import('../globalSfm/runGlobalSfm');
      const res = await runGlobalSfm(device, msg.images, msg.pairs, msg.options);
      const transferSet = new Set<ArrayBuffer>();
      const pts = res.result.points;
      for (const arr of [pts.pos, pts.col, pts.colorMask, pts.vcount, pts.vcam, pts.vkp, pts.vx, pts.vy]) {
        if (arr && arr.buffer instanceof ArrayBuffer) transferSet.add(arr.buffer);
      }
      workerScope.postMessage(
        { id: msg.id, ok: true, type: 'runGlobalSfm', result: res },
        transferSet.size > 0 ? [...transferSet] : undefined,
      );
      return;
    }

    if (msg.type === 'vladTopK') {
      const runner = getOrCreateVladRunner();
      if (!runner) {
        workerScope.postMessage({ id: msg.id, ok: true, type: 'vladTopK', result: null });
        return;
      }
      const result = await runner.topK(msg.vectors, msg.count, msg.dim, msg.k);
      const transferSet = new Set<ArrayBuffer>();
      if (result.index.buffer instanceof ArrayBuffer) transferSet.add(result.index.buffer);
      if (result.score.buffer instanceof ArrayBuffer) transferSet.add(result.score.buffer);
      workerScope.postMessage(
        { id: msg.id, ok: true, type: 'vladTopK', result },
        transferSet.size > 0 ? [...transferSet] : undefined,
      );
      return;
    }

    if (msg.type === 'vladTrainCodebook') {
      const runner = getOrCreateVladRunner();
      if (!runner) {
        workerScope.postMessage({ id: msg.id, ok: true, type: 'vladTrainCodebook', result: null });
        return;
      }
      const result = await runner.trainCodebook(
        msg.samples,
        msg.dim,
        msg.words,
        msg.iterations,
        msg.seed,
      );
      const transfer =
        result?.codebook.buffer instanceof ArrayBuffer ? [result.codebook.buffer] : undefined;
      workerScope.postMessage(
        { id: msg.id, ok: true, type: 'vladTrainCodebook', result },
        transfer,
      );
      return;
    }

    if (msg.type === 'verifyBatch') {
      const verifier = getOrCreateGpuVerifier();
      if (!verifier) {
        workerScope.postMessage({ id: msg.id, ok: true, type: 'verifyBatch', results: null });
        return;
      }
      const results = await verifier.verifyBatch(msg.pairs);
      const transferSet = new Set<ArrayBuffer>();
      for (const item of results) {
        if (item?.inlierMask.buffer instanceof ArrayBuffer) transferSet.add(item.inlierMask.buffer);
      }
      workerScope.postMessage(
        { id: msg.id, ok: true, type: 'verifyBatch', results },
        transferSet.size > 0 ? [...transferSet] : undefined,
      );
      return;
    }

    if (msg.type === 'detectGpu') {
      const runner = await getOrCreateSiftRunner();
      if (!runner) {
        msg.bitmap?.close();
        workerScope.postMessage({ id: msg.id, ok: true, type: 'detectGpu', result: null });
        return;
      }
      const bitmap = msg.bitmap ?? await createImageBitmap(msg.blob);
      let res: Awaited<ReturnType<GpuSiftRunner['detect']>> = null;
      try {
        res = await runner.detect(bitmap, {
          maxImageSize: msg.maxImageSize,
          contrastThreshold: msg.contrastThreshold,
          maxKeypoints: msg.maxKeypoints,
          maxOrientations: msg.maxOrientations,
          faintRetry: msg.faintRetry,
          prewarmTarget: msg.prewarmTarget,
        });
      } finally {
        bitmap.close();
      }
      if (!res) {
        workerScope.postMessage({ id: msg.id, ok: true, type: 'detectGpu', result: null });
        return;
      }
      let cachedOnGpu = false;
      const registerFn = gpuMatchExtras.registerGpuDescriptorsDirect;
      if (registerFn && res.count > 0) {
        try {
          const reg = await registerFn({
            runId: msg.runId,
            id: msg.uuid,
            descU32Buf: res.descU32Buf,
            n: res.count,
            dim: 128,
          });
          cachedOnGpu = Boolean(reg.ok);
          if (!cachedOnGpu) {
            res.descU32Buf.destroy();
          }
        } catch {
          res.descU32Buf.destroy();
        }
      } else {
        res.descU32Buf.destroy();
      }
      const output: GpuSiftWorkerOutput = {
        width: res.width,
        height: res.height,
        detectScale: res.detectScale,
        count: res.count,
        xyScaleRespAngle: res.xyScaleRespAngle,
        rgb: res.rgb,
        descriptorsU8: res.descriptorsU8,
        ms: res.ms,
        cachedOnGpu,
        ...(res.prewarmRgba && res.prewarmWidth && res.prewarmHeight
          ? {
              prewarmRgba: res.prewarmRgba,
              prewarmWidth: res.prewarmWidth,
              prewarmHeight: res.prewarmHeight,
            }
          : {}),
      };
      const transferSet = new Set<ArrayBuffer>();
      if (output.xyScaleRespAngle.buffer instanceof ArrayBuffer) {
        transferSet.add(output.xyScaleRespAngle.buffer);
      }
      if (output.rgb.buffer instanceof ArrayBuffer) {
        transferSet.add(output.rgb.buffer);
      }
      if (output.descriptorsU8.buffer instanceof ArrayBuffer) {
        transferSet.add(output.descriptorsU8.buffer);
      }
      if (output.prewarmRgba?.buffer instanceof ArrayBuffer) {
        transferSet.add(output.prewarmRgba.buffer);
      }
      workerScope.postMessage(
        { id: msg.id, ok: true, type: 'detectGpu', result: output },
        transferSet.size > 0 ? [...transferSet] : undefined,
      );
      return;
    }

    if (msg.type === 'end') {
      disposeAuxiliaryRunners();
      endGpuMatchRun({ runId: msg.runId });
      const response: GpuMatchWorkerResponse = { id: msg.id, ok: true, type: 'end' };
      workerScope.postMessage(response);
    }
  } catch (error) {
    const response: GpuMatchWorkerResponse = {
      id: msg.id,
      ok: false,
      error: toErrorMessage(error),
    };
    workerScope.postMessage(response);
  }
}
