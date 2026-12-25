import { HfError, boundedFetch } from '../huggingface/http';
import { fetchDatasetRequest } from '../../utils/fetchDatasetResource';
import { createTransferTimeout } from '../huggingface/transferTimeout';
import { disposeExport, MEMORY_EXPORT_LIMIT, registerStagedExport } from '../../parsers/exportStorage';
import { readDownloadedBlob } from '../../archive/sceneFiles';

/** Only a stalled transfer times out. The publication owns the result until disposeExport. */
export async function downloadRemoteFile(url: string, path: string, signal: AbortSignal, maxBytes = Infinity): Promise<Blob> {
  signal.throwIfAborted();
  const transfer = createTransferTimeout(signal);
  try {
    const response = await boundedFetch(transfer.signal, null, (input, init) =>
      fetchDatasetRequest(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, init))(url);
    transfer.activity();
    if (!response.ok || !response.body) throw new HfError(`Could not retrieve selected file ${path} (${response.status}).`);
    const { blob, temporaryName } = await readDownloadedBlob(response, {
      name: path, kind: 'download', signal: transfer.signal, memoryLimit: MEMORY_EXPORT_LIMIT,
      onProgress: transfer.activity,
      validateSize(bytes) {
        if (bytes > maxBytes) throw new HfError(`The file ${path} exceeds the ${Math.round(maxBytes / 1024 / 1024)} MiB publication limit.`, undefined, true);
      },
    });
    if (temporaryName) registerStagedExport(blob, temporaryName);
    if (transfer.signal.aborted) await disposeExport(blob);
    transfer.signal.throwIfAborted();
    return blob;
  } finally { transfer.dispose(); }
}
