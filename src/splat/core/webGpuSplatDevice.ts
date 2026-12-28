import {
  assertWebGpuDeviceMeetsSplatRequiredLimits,
  createWebGpuRequiredLimitsDescriptor,
  type WebGpuSplatRequiredLimits,
} from './webGpuSplatLimits';
import { trackWebGpuSplatDebugCounter } from './webGpuSplatDebugCounters';

export interface WebGpuSplatGpuProvider {
  requestAdapter: (
    options?: GPURequestAdapterOptions
  ) => Promise<Pick<GPUAdapter, 'limits' | 'requestDevice'> | null>;
  getPreferredCanvasFormat?: () => GPUTextureFormat;
  getPlatform?: () => string | undefined;
}

export interface WebGpuSplatCanvasHandle {
  device: GPUDevice;
  context: GPUCanvasContext;
  format: GPUTextureFormat;
  dispose: () => void;
}

export interface WebGpuSplatDeviceHandle extends WebGpuSplatCanvasHandle {
  adapter: Pick<GPUAdapter, 'limits' | 'requestDevice'>;
}

export interface WebGpuSplatDeviceOptions {
  signal?: AbortSignal;
  gpu?: WebGpuSplatGpuProvider | null;
  adapter?: Pick<GPUAdapter, 'limits' | 'requestDevice'>;
  adapterOptions?: GPURequestAdapterOptions;
  adapterRequestTimeoutMs?: number;
  deviceRequestTimeoutMs?: number;
  alphaMode?: GPUCanvasAlphaMode;
  requiredLimits?: Partial<WebGpuSplatRequiredLimits> | null;
  onDeviceLost?: (info: GPUDeviceLostInfo) => void;
}

export const WEBGPU_SPLAT_PREFERRED_ADAPTER_OPTIONS: GPURequestAdapterOptions = {
  powerPreference: 'high-performance',
};
export const WEBGPU_SPLAT_ADAPTER_UNAVAILABLE_REASON = 'WebGPU adapter is unavailable';
export const WEBGPU_SPLAT_ADAPTER_REQUEST_TIMEOUT_MS = 10000;
export const WEBGPU_SPLAT_DEVICE_REQUEST_TIMEOUT_REASON = 'WebGPU device request timed out';
export const WEBGPU_SPLAT_DEVICE_REQUEST_TIMEOUT_MS = 10000;

export function getBrowserWebGpuProvider(): WebGpuSplatGpuProvider | null {
  if (typeof navigator === 'undefined' || !navigator.gpu) {
    return null;
  }

  const gpu = navigator.gpu;
  return {
    requestAdapter: (adapterOptions) => adapterOptions
      ? gpu.requestAdapter(adapterOptions)
      : gpu.requestAdapter(),
    getPreferredCanvasFormat: () => gpu.getPreferredCanvasFormat(),
    getPlatform: getBrowserPlatform,
  };
}

type AdapterRequestResult =
  | { adapter: WebGpuSplatDeviceHandle['adapter'] }
  | { adapter: null; reason: 'unavailable' }
  | { adapter: null; reason: 'timeout'; timeoutMs: number }
  | { adapter: null; reason: 'rejected'; errorName?: string };

export async function requestPreferredWebGpuSplatAdapter(
  gpu: WebGpuSplatGpuProvider,
  adapterOptions?: GPURequestAdapterOptions,
  requestTimeoutMs?: number
): Promise<WebGpuSplatDeviceHandle['adapter'] | null> {
  const result = await requestWebGpuSplatAdapterWithStatus(gpu, {
    adapterOptions, adapterRequestTimeoutMs: requestTimeoutMs,
  });
  return result.adapter;
}

export function requestWebGpuSplatAdapterWithStatus(
  gpu: WebGpuSplatGpuProvider,
  {
    adapterOptions = WEBGPU_SPLAT_PREFERRED_ADAPTER_OPTIONS,
    adapterRequestTimeoutMs: timeoutMs = WEBGPU_SPLAT_ADAPTER_REQUEST_TIMEOUT_MS,
    signal,
  }: Pick<WebGpuSplatDeviceOptions, 'adapterOptions' | 'adapterRequestTimeoutMs' | 'signal'> = {}
): Promise<AdapterRequestResult> {
  const attempts: (GPURequestAdapterOptions | undefined)[] =
    !adapterOptions || shouldUseDefaultAdapterRequestOnly(gpu, adapterOptions)
      ? [undefined]
      : [adapterOptions, undefined, { powerPreference: 'low-power' }];
  const deadline = Number.isFinite(timeoutMs) && timeoutMs > 0 ? Date.now() + timeoutMs : Infinity;

  const { promise, resolve, reject } = Promise.withResolvers<AdapterRequestResult>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let next = 0;
  let pending = 0;
  let settled = false;
  let rejected = false;
  let errorName: string | undefined;

  function stop() {
    settled = true;
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }

  function abort() {
    stop();
    reject(signal?.reason);
  }

  function finish(result: AdapterRequestResult) {
    stop();
    resolve(result);
  }

  // Each slice starts the next preference, not a timeout for the previous
  // request. All pending requests can still win until the shared deadline.
  async function startNext() {
    if (settled) return;
    const remaining = deadline - Date.now();
    if (remaining <= 0 || next === attempts.length) {
      finish({ adapter: null, reason: 'timeout', timeoutMs });
      return;
    }
    if (Number.isFinite(remaining)) {
      clearTimeout(timer);
      timer = setTimeout(startNext, Math.ceil(remaining / (attempts.length - next)));
    }

    const index = next++;
    const options = attempts[index];
    pending++;
    let adapter: WebGpuSplatDeviceHandle['adapter'] | null = null;
    try {
      adapter = await (options ? gpu.requestAdapter(options) : gpu.requestAdapter());
    } catch (error) {
      if (settled) return;
      rejected = true;
      errorName ??= adapterRequestErrorName(error);
    }
    if (settled) return;
    pending--;
    if (Date.now() > deadline) {
      finish({ adapter: null, reason: 'timeout', timeoutMs });
    } else if (adapter) {
      finish({ adapter });
    } else if (index === next - 1 && next < attempts.length) {
      // Only the most recently started request can advance the schedule.
      void startNext();
    } else if (!pending) {
      finish(rejected
        ? { adapter: null, reason: 'rejected', errorName }
        : { adapter: null, reason: 'unavailable' });
    }
  }

  if (signal?.aborted) abort();
  else {
    signal?.addEventListener('abort', abort, { once: true });
    void startNext();
  }
  return promise;
}

export async function requestWebGpuSplatDevice(
  adapter: Pick<GPUAdapter, 'requestDevice'>,
  descriptor?: GPUDeviceDescriptor,
  requestTimeoutMs = WEBGPU_SPLAT_DEVICE_REQUEST_TIMEOUT_MS
): Promise<GPUDevice> {
  const device = await withWebGpuDeviceRequestTimeout(
    adapter.requestDevice(descriptor),
    requestTimeoutMs
  );
  if (!device) {
    throw new Error(WEBGPU_SPLAT_DEVICE_REQUEST_TIMEOUT_REASON);
  }
  return device;
}

export function isWebGpuAdapterUnavailableReason(reason: string): boolean {
  return /WebGPU adapter is unavailable|adapter is unavailable|No available adapters/i.test(reason);
}

export function isWebGpuAdapterUnavailableError(error: unknown): boolean {
  const reason = error instanceof Error ? error.message : String(error);
  return isWebGpuAdapterUnavailableReason(reason);
}

export function getWebGpuAdapterUnavailableDetailReason(gpu?: WebGpuSplatGpuProvider | null): string {
  if (gpu && shouldUseDefaultAdapterRequestOnly(gpu, WEBGPU_SPLAT_PREFERRED_ADAPTER_OPTIONS)) {
    return `${WEBGPU_SPLAT_ADAPTER_UNAVAILABLE_REASON}: navigator.gpu exists, but Windows returned no adapter from the default requestAdapter call or the request timed out`;
  }

  return `${WEBGPU_SPLAT_ADAPTER_UNAVAILABLE_REASON}: navigator.gpu exists, but high-performance, default, and low-power requestAdapter attempts returned no adapter or timed out`;
}

function requireCanvasContext(canvas: HTMLCanvasElement): GPUCanvasContext {
  const context = canvas.getContext('webgpu') as GPUCanvasContext | null;
  if (!context) throw new Error('WebGPU canvas context is unavailable');
  return context;
}

/** Bind a canvas to a device owned by the caller, not by the canvas. */
export function attachWebGpuSplatCanvas(
  canvas: HTMLCanvasElement,
  device: GPUDevice,
  options: Pick<WebGpuSplatDeviceOptions, 'alphaMode' | 'onDeviceLost'> = {}
): WebGpuSplatCanvasHandle {
  return configureCanvas(requireCanvasContext(canvas), device, navigator.gpu.getPreferredCanvasFormat(), options);
}

export async function initializeWebGpuSplatDevice(
  canvas: HTMLCanvasElement,
  options: WebGpuSplatDeviceOptions = {}
): Promise<WebGpuSplatDeviceHandle> {
  const gpu = options.gpu ?? getBrowserWebGpuProvider();
  if (!gpu) {
    throw new Error('WebGPU is not supported by this browser');
  }

  const context = requireCanvasContext(canvas);

  const adapter = options.adapter ?? (await requestWebGpuSplatAdapterWithStatus(gpu, options)).adapter;
  if (!adapter) {
    throw new Error(WEBGPU_SPLAT_ADAPTER_UNAVAILABLE_REASON);
  }

  options.signal?.throwIfAborted();
  const deviceDescriptor = createWebGpuRequiredLimitsDescriptor(adapter, options.requiredLimits);
  const device = await requestWebGpuSplatDevice(
    adapter,
    deviceDescriptor,
    options.deviceRequestTimeoutMs
  );
  try {
    // requestDevice cannot be aborted. A superseded file must never configure
    // the shared canvas (or unconfigure its replacement during late cleanup).
    options.signal?.throwIfAborted();
    assertWebGpuDeviceMeetsSplatRequiredLimits(device, options.requiredLimits);
    const format = gpu.getPreferredCanvasFormat?.() ?? 'bgra8unorm';
    return { adapter, ...configureCanvas(context, device, format, options, true) };
  } catch (error) {
    destroyGpuDevice(device);
    throw error;
  }
}

function configureCanvas(
  context: GPUCanvasContext,
  device: GPUDevice,
  format: GPUTextureFormat,
  { alphaMode = 'premultiplied', signal, onDeviceLost }: WebGpuSplatDeviceOptions,
  ownsDevice = false
): WebGpuSplatCanvasHandle {
  context.configure({ device, format, alphaMode });
  const releaseDeviceCounter = ownsDevice ? trackWebGpuSplatDebugCounter('devices') : undefined;
  const releaseCanvasCounter = trackWebGpuSplatDebugCounter('canvases');
  const stopWatching = onDeviceLost && watchDeviceLoss(device, onDeviceLost);
  let disposed = false;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    stopWatching?.();
    signal?.removeEventListener('abort', dispose);
    try {
      context.unconfigure();
    } finally {
      try {
        if (ownsDevice) destroyGpuDevice(device);
      } finally {
        releaseCanvasCounter();
        releaseDeviceCounter?.();
      }
    }
  };
  signal?.addEventListener('abort', dispose, { once: true });
  return { device, context, format, dispose };
}

// A borrowed device can outlive several views. Its promise must not retain
// their renderers (or report an old view's failure) after disposal.
function watchDeviceLoss(device: GPUDevice, callback: WebGpuSplatDeviceOptions['onDeviceLost']) {
  void device.lost.then(info => callback?.(info));
  return () => { callback = undefined; };
}

function destroyGpuDevice(device: GPUDevice): void {
  (device as GPUDevice & { destroy?: () => void }).destroy?.();
}

export function getBrowserPlatform(): string | undefined {
  const navigatorWithUserAgentData = navigator as Navigator & {
    userAgentData?: { platform?: string };
  };
  return navigatorWithUserAgentData.userAgentData?.platform
    ?? navigator.platform
    ?? navigator.userAgent;
}

function shouldUseDefaultAdapterRequestOnly(
  gpu: WebGpuSplatGpuProvider,
  adapterOptions?: GPURequestAdapterOptions
): boolean {
  return Boolean(adapterOptions?.powerPreference && isWindowsPlatform(gpu.getPlatform?.()));
}

function isWindowsPlatform(platform: string | undefined): boolean {
  return typeof platform === 'string' && (/^win/i.test(platform) || /\bwindows\b/i.test(platform));
}

// Exception text and custom names can contain site or device details.
function adapterRequestErrorName(error: unknown): string | undefined {
  if (!(error instanceof DOMException || error instanceof Error)) return;
  const name = error.name;
  if (/^(Abort|InvalidState|NotAllowed|NotFound|NotSupported|Operation|Range|Security|Timeout|Type|Unknown)Error$/.test(name)) {
    return name;
  }
}

function withWebGpuDeviceRequestTimeout(
  promise: Promise<GPUDevice>,
  timeoutMs: number
): Promise<GPUDevice | null> {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    return promise;
  }

  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  let timedOut = false;
  return new Promise<GPUDevice | null>((resolve, reject) => {
    timeoutId = setTimeout(() => {
      timeoutId = undefined;
      timedOut = true;
      resolve(null);
    }, timeoutMs);

    promise.then(
      (device) => {
        if (timedOut) {
          destroyGpuDevice(device);
          return;
        }
        if (timeoutId !== undefined) {
          clearTimeout(timeoutId);
          timeoutId = undefined;
        }
        resolve(device);
      },
      (error: unknown) => {
        if (timedOut) {
          return;
        }
        if (timeoutId !== undefined) {
          clearTimeout(timeoutId);
          timeoutId = undefined;
        }
        reject(error);
      }
    );
  });
}
