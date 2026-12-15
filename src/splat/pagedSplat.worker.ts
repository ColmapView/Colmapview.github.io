import { openPagedSplatIndex, type PagedSplatIndex } from './pagedSplatIndex';
import type { PagedSplatRequest, PagedSplatResponse, SplatReadRequest } from './pagedSplatProtocol';

const scope = self as unknown as {
  onmessage: (event: MessageEvent<PagedSplatRequest>) => void;
  postMessage(message: PagedSplatResponse): void;
  close(): void;
};
const controller = new AbortController();
let index: PagedSplatIndex | undefined;
let active: Promise<void> | undefined;

scope.onmessage = ({ data }) => {
  if (data.type === 'dispose') {
    controller.abort();
    void shutdown();
    return;
  }
  active = read(data).catch((error: unknown) => {
    if (!controller.signal.aborted) {
      scope.postMessage({ type: 'error', message: error instanceof Error ? error.message : String(error) });
    }
  });
};

async function read(request: SplatReadRequest): Promise<void> {
  if (!index) {
    if (!request.file) throw new Error('Missing Gaussian source file');
    index = await openPagedSplatIndex(request.file, request, controller.signal,
      page => scope.postMessage({ type: 'preview', page }), request.budget);
  }
  const result = await index.read(request);
  if (!controller.signal.aborted) scope.postMessage(result);
}

async function shutdown(): Promise<void> {
  try {
    await active;
    await index?.dispose();
  } finally {
    scope.postMessage({ type: 'disposed' });
    scope.close();
  }
}
