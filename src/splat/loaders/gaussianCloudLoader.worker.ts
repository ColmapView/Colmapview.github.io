import { decodeGaussianCloudBuffer } from './gaussianCloudDecode';
import { validateGaussianCloud, type GaussianCloud } from '../core/gaussianCloud';
import {
  createPackedWebGpuGaussianCloud,
  type PackedWebGpuGaussianCloud,
} from '../core/gaussianCloudPacking';
import type {
  GaussianCloudWorkerDecodeRequest,
  GaussianCloudWorkerLoadedResponse,
  GaussianCloudWorkerResponse,
} from './gaussianCloudLoaderWorkerProtocol';

type WorkerDecodeRequest =
  | GaussianCloudWorkerDecodeRequest
  | (Omit<GaussianCloudWorkerDecodeRequest, 'buffer'> & { file: Blob; buffer?: undefined });

type GaussianCloudLoaderWorkerGlobal = {
  onmessage: ((event: MessageEvent<WorkerDecodeRequest>) => void) | null;
  postMessage: (message: GaussianCloudWorkerResponse, transfer?: Transferable[]) => void;
};

const workerSelf = self as unknown as GaussianCloudLoaderWorkerGlobal;

workerSelf.onmessage = (event: MessageEvent<WorkerDecodeRequest>) => {
  const request = event.data;
  if (request.type !== 'decode') {
    return;
  }

  void decodeGaussianCloudInWorker(request)
    .catch((error: unknown) => {
      workerSelf.postMessage({
        type: 'error',
        id: request.id,
        message: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined,
      } satisfies GaussianCloudWorkerResponse);
    });
};

async function decodeGaussianCloudInWorker(request: WorkerDecodeRequest): Promise<void> {
  const buffer = 'file' in request && request.file
    ? await request.file.arrayBuffer()
    : request.buffer;
  if (!buffer) {
    throw new Error('Missing Gaussian cloud payload');
  }

  workerSelf.postMessage({
    type: 'progress',
    id: request.id,
    phase: 'decoding',
  } satisfies GaussianCloudWorkerResponse);

  const cloud = decodeGaussianCloudBuffer(request.format, buffer);

  try {
    validateGaussianCloud(cloud);
    workerSelf.postMessage({
      type: 'progress',
      id: request.id,
      phase: 'packing',
    } satisfies GaussianCloudWorkerResponse);
    const packed = createPackedWebGpuGaussianCloud(cloud);
    const response: GaussianCloudWorkerLoadedResponse = {
      type: 'loaded',
      id: request.id,
      cloud,
      packed,
    };
    workerSelf.postMessage(response, collectTransferList(cloud, packed));
  } catch (error) {
    workerSelf.postMessage({
      type: 'error',
      id: request.id,
      message: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    } satisfies GaussianCloudWorkerResponse);
  }
}

function collectTransferList(
  cloud: GaussianCloud,
  packed: PackedWebGpuGaussianCloud
): Transferable[] {
  const buffers = new Set<ArrayBuffer>();
  addFloat32ArrayBuffer(buffers, cloud.positions);
  addFloat32ArrayBuffer(buffers, cloud.scales);
  addFloat32ArrayBuffer(buffers, cloud.rotations);
  addFloat32ArrayBuffer(buffers, cloud.opacities);
  addFloat32ArrayBuffer(buffers, cloud.sh0);
  addFloat32ArrayBuffer(buffers, cloud.shN);
  addFloat32ArrayBuffer(buffers, packed.gaussianData);
  addFloat32ArrayBuffer(buffers, packed.shData);
  return Array.from(buffers);
}

function addFloat32ArrayBuffer(
  buffers: Set<ArrayBuffer>,
  value: Float32Array | null | undefined
): void {
  if (value?.buffer instanceof ArrayBuffer) {
    buffers.add(value.buffer);
  }
}
