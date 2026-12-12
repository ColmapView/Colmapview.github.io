/** Let the worker unlink temporary files, but bound the wait for a stuck storage operation. */
export function disposeWorker<Response>(worker: Worker, request: unknown, isDisposed: (data: Response) => boolean): void {
  const stop = () => {
    clearTimeout(deadline);
    worker.onmessage = worker.onmessageerror = worker.onerror = null;
    worker.terminate();
  };
  const deadline = setTimeout(stop, 5000);
  worker.onmessage = ({ data }: MessageEvent<Response>) => {
    if (isDisposed(data)) stop();
  };
  worker.onmessageerror = worker.onerror = stop;
  try { worker.postMessage(request); }
  catch { stop(); }
}
