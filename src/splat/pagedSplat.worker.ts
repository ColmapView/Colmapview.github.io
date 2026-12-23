import { openPagedSplatIndex, type PagedSplatIndex } from './pagedSplatIndex';
import type { PagedSplatRequest, PagedSplatResponse, SplatReadRequest } from './pagedSplatProtocol';
import type { PackedWebGpuGaussianCloud } from './webgpu/gaussianCloudPacking';

const scope = self as unknown as {
  onmessage: (event: MessageEvent<PagedSplatRequest>) => void;
  postMessage(message: PagedSplatResponse, transfer?: Transferable[]): void;
  close(): void;
};
const controller = new AbortController();
let index: PagedSplatIndex | undefined;
let active: Promise<void> | undefined;

function packedTransfer(cloud: PackedWebGpuGaussianCloud): Transferable[] {
  return [
    cloud.gaussianData.buffer,
    ...(cloud.shData ? [cloud.shData.buffer] : []),
  ];
}

function postResponse(message: PagedSplatResponse): void {
  if ((message.type === 'packed' || message.type === 'preview-packed') && message.cloud) {
    scope.postMessage(message, packedTransfer(message.cloud));
    return;
  }
  scope.postMessage(message);
}

scope.onmessage = ({ data }) => {
  if (data.type === 'dispose') {
    controller.abort();
    void shutdown();
    return;
  }
  active = read(data).catch((error: unknown) => {
    if (!controller.signal.aborted) {
      postResponse({ type: 'error', message: error instanceof Error ? error.message : String(error) });
    }
  });
};

async function read(request: SplatReadRequest): Promise<void> {
  if (!index) {
    if (!request.file) throw new Error('Missing Gaussian source file');
    index = await openPagedSplatIndex(
      request.file,
      request,
      controller.signal,
      page => postResponse({ type: 'preview', page }),
      request.budget,
      cloud => postResponse({ type: 'preview-packed', cloud }),
    );
  }
  const result = await index.read(request);
  if (!controller.signal.aborted) postResponse(result);
}

async function shutdown(): Promise<void> {
  try {
    await active;
    await index?.dispose();
  } finally {
    postResponse({ type: 'disposed' });
    scope.close();
  }
}
