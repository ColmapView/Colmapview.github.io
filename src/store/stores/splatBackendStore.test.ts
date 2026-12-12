import { beforeEach, describe, expect, it } from 'vitest';
import { useSplatBackendStore } from './splatBackendStore';
import {
  isSparkSplatRuntimePreloadPending,
  PREPARING_SPARK_FOR_FORMAT_REASON,
} from '../../utils/splatBackendPolicy';

describe('splat backend store', () => {
  beforeEach(() => {
    useSplatBackendStore.setState(useSplatBackendStore.getInitialState(), true);
    useSplatBackendStore.getState().setRequestedBackend('auto');
    useSplatBackendStore.getState().setWebGpuBackendState('unavailable');
    useSplatBackendStore.getState().setSparkBackendAvailable(false);
  });

  it('stays pending in auto mode while WebGPU is still preparing', () => {
    useSplatBackendStore.getState().setSparkBackendAvailable(true);

    expect(useSplatBackendStore.getState().resolution).toMatchObject({
      status: 'unavailable',
      backend: null,
      gpuPsnr: false,
      reason: 'Preparing WebGPU splat renderer',
    });
  });

  it('ignores redundant Spark availability updates', () => {
    useSplatBackendStore.getState().setSparkBackendAvailable(true);
    const readyState = useSplatBackendStore.getState();

    useSplatBackendStore.getState().setSparkBackendAvailable(true);

    expect(useSplatBackendStore.getState()).toBe(readyState);
  });

  it('records a failed Spark download so the preload stops being pending', () => {
    // The failure path used to call setSparkBackendAvailable(false), which is a
    // no-op while spark is already false: the state never changed, so the
    // sticky "Preparing splat renderer..." note stayed up forever and the
    // honest no-renderer warning never fired.
    useSplatBackendStore.getState().setWebGpuBackendState('unsupported');
    const beforeFailure = useSplatBackendStore.getState();
    expect(isSparkSplatRuntimePreloadPending(
      beforeFailure.requestedBackend,
      beforeFailure.availability
    )).toBe(true);

    useSplatBackendStore.getState().setSparkPreloadFailed();

    const afterFailure = useSplatBackendStore.getState();
    expect(afterFailure).not.toBe(beforeFailure);
    expect(afterFailure.availability.sparkPreloadFailed).toBe(true);
    expect(isSparkSplatRuntimePreloadPending(
      afterFailure.requestedBackend,
      afterFailure.availability
    )).toBe(false);
  });

  it('clears a recorded Spark failure when a later load succeeds', () => {
    useSplatBackendStore.getState().setSparkPreloadFailed();
    useSplatBackendStore.getState().setSparkBackendAvailable(true);

    expect(useSplatBackendStore.getState().availability).toMatchObject({
      spark: true,
      sparkPreloadFailed: false,
    });
  });

  it('preserves adapter-unavailable details while staying pending in auto mode', () => {
    useSplatBackendStore.getState().setSparkBackendAvailable(true);
    useSplatBackendStore.getState().setWebGpuBackendState('unavailable', 'WebGPU adapter is unavailable');

    expect(useSplatBackendStore.getState().resolution).toMatchObject({
      status: 'unavailable',
      backend: null,
      gpuPsnr: false,
      reason: 'WebGPU adapter is unavailable',
    });
    expect(useSplatBackendStore.getState().availability.webGpuFailureReason)
      .toBe('WebGPU adapter is unavailable');

    useSplatBackendStore.getState().setWebGpuBackendState('unavailable');

    expect(useSplatBackendStore.getState().availability.webGpuFailureReason).toBeNull();
  });

  it('uses Spark fallback in auto mode when WebGPU is unsupported', () => {
    useSplatBackendStore.getState().setSparkBackendAvailable(true);
    useSplatBackendStore.getState().setWebGpuBackendState('unsupported');

    expect(useSplatBackendStore.getState().resolution).toMatchObject({
      status: 'resolved',
      backend: 'spark',
      gpuPsnr: false,
      reason: 'Spark fallback selected because WebGPU is unsupported',
    });
  });

  it('switches auto mode to WebGPU when the WebGPU backend becomes ready', () => {
    useSplatBackendStore.getState().setSparkBackendAvailable(true);
    useSplatBackendStore.getState().setWebGpuBackendState('ready');

    expect(useSplatBackendStore.getState().resolution).toMatchObject({
      status: 'resolved',
      backend: 'webgpu',
      gpuPsnr: true,
    });
  });

  it('keeps paged views renderable but excludes both metric backends until the complete scene is active', () => {
    const store = useSplatBackendStore.getState();
    store.setActiveSplatRenderer('any', true);
    store.setWebGpuBackendState('ready');
    store.setWebGpuMetricState('ready');
    expect(useSplatBackendStore.getState().resolution).toMatchObject({ backend: 'webgpu', gpuPsnr: false });
    expect(useSplatBackendStore.getState().metricCapability).toMatchObject({
      status: 'unavailable', gpuPsnr: false, reason: expect.stringMatching(/paged/i),
    });
    store.setSparkBackendAvailable(true);
    store.setRequestedBackend('spark');
    expect(useSplatBackendStore.getState().resolution).toMatchObject({ backend: 'spark' });
    expect(useSplatBackendStore.getState().metricCapability).toMatchObject({
      status: 'unavailable', gpuPsnr: false, reason: expect.stringMatching(/paged/i),
    });
    store.setRequestedBackend('auto');
    store.setActiveSplatRenderer('any');
    expect(useSplatBackendStore.getState().resolution).toMatchObject({ backend: 'webgpu', gpuPsnr: true });
    expect(useSplatBackendStore.getState().metricCapability).toMatchObject({ status: 'available', gpuPsnr: true });
  });

  it('keeps forced Spark even when WebGPU is ready', () => {
    useSplatBackendStore.getState().setSparkBackendAvailable(true);
    useSplatBackendStore.getState().setWebGpuBackendState('ready');
    useSplatBackendStore.getState().setWebGpuMetricState('ready');
    useSplatBackendStore.getState().setRequestedBackend('spark');

    expect(useSplatBackendStore.getState().resolution).toMatchObject({
      status: 'resolved',
      backend: 'spark',
      gpuPsnr: false,
    });
    expect(useSplatBackendStore.getState().metricCapability).toMatchObject({
      status: 'available',
      backend: 'spark',
      gpuPsnr: false,
      reason: 'Spark PSNR/SSIM metric capability is ready',
    });
  });

  it('surfaces forced WebGPU unavailability instead of using Spark', () => {
    useSplatBackendStore.getState().setSparkBackendAvailable(true);
    useSplatBackendStore.getState().setWebGpuBackendState('unsupported');
    useSplatBackendStore.getState().setRequestedBackend('webgpu');

    expect(useSplatBackendStore.getState().resolution).toMatchObject({
      status: 'unavailable',
      backend: null,
      reason: 'WebGPU is unsupported in this browser',
    });
  });

  it('preserves runtime failure details in backend resolution', () => {
    useSplatBackendStore.getState().setSparkBackendAvailable(true);
    useSplatBackendStore.getState().setRequestedBackend('webgpu');
    useSplatBackendStore.getState().setWebGpuBackendState('failed', 'adapter lost');

    expect(useSplatBackendStore.getState().resolution).toMatchObject({
      status: 'unavailable',
      backend: null,
      reason: 'WebGPU splat renderer failed to initialize: adapter lost',
    });

    useSplatBackendStore.getState().setWebGpuBackendState('unavailable');

    expect(useSplatBackendStore.getState().availability.webGpuFailureReason).toBeNull();
  });

  it('keeps Spark visible in auto mode after a WebGPU runtime failure', () => {
    useSplatBackendStore.getState().setSparkBackendAvailable(true);
    useSplatBackendStore.getState().setWebGpuBackendState('failed', 'adapter lost');

    expect(useSplatBackendStore.getState().resolution).toMatchObject({
      status: 'resolved',
      backend: 'spark',
      gpuPsnr: false,
      reason: 'Spark fallback selected because WebGPU splat renderer failed to initialize: adapter lost',
    });
  });

  it('uses Spark metric capability while Spark is the visible backend', () => {
    useSplatBackendStore.getState().setSparkBackendAvailable(true);
    useSplatBackendStore.getState().setWebGpuBackendState('unsupported');
    useSplatBackendStore.getState().setWebGpuMetricState('ready');

    expect(useSplatBackendStore.getState().resolution).toMatchObject({
      status: 'resolved',
      backend: 'spark',
      gpuPsnr: false,
    });
    expect(useSplatBackendStore.getState().metricCapability).toMatchObject({
      status: 'available',
      backend: 'spark',
      gpuPsnr: false,
      reason: 'Spark PSNR/SSIM metric capability is ready',
    });
  });

  it('preserves metric WebGPU failure details separately from visible backend failure', () => {
    useSplatBackendStore.getState().setWebGpuMetricState('failed', 'device lost');

    expect(useSplatBackendStore.getState().metricCapability).toMatchObject({
      status: 'unavailable',
      backend: null,
      gpuPsnr: false,
      reason: 'WebGPU PSNR failed to initialize: device lost',
    });

    useSplatBackendStore.getState().setWebGpuMetricState('unavailable');

    expect(useSplatBackendStore.getState().metricAvailability.webGpuFailureReason).toBeNull();
  });

  it('resolves an active SOG with Spark while WebGPU stays ready, and returns to WebGPU for PLY', () => {
    useSplatBackendStore.setState({
      requestedBackend: 'auto',
      availability: { webGpu: 'ready', webGpuFailureReason: null, spark: false },
    });
    useSplatBackendStore.getState().setActiveSplatRenderer('spark-only');
    expect(useSplatBackendStore.getState().resolution).toMatchObject({ status: 'unavailable', reason: PREPARING_SPARK_FOR_FORMAT_REASON });

    useSplatBackendStore.getState().setSparkBackendAvailable(true);
    expect(useSplatBackendStore.getState().resolution).toMatchObject({ status: 'resolved', backend: 'spark' });
    expect(useSplatBackendStore.getState().availability.webGpu).toBe('ready');

    useSplatBackendStore.getState().setActiveSplatRenderer('any');
    expect(useSplatBackendStore.getState().resolution).toMatchObject({ status: 'resolved', backend: 'webgpu' });
  });
});
