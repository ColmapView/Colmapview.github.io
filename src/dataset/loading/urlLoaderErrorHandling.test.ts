import { describe, expect, it, vi } from 'vitest';
import type { UrlLoadError } from '../../types/manifest';
import {
  formatUrlLoadError,
  handleUrlLoadFailure,
  isUrlLoadError,
  resolveUrlLoadError,
} from './urlLoaderErrorHandling';
import { HfError } from '../../utils/huggingFaceHttpError';

describe('URL loader error handling', () => {
  it('gives a local-file recovery route without asserting that an opaque fetch failure proves CORS',()=>{
    const error=resolveUrlLoadError(new TypeError('Failed to fetch'),'https://public.test/scene.zip');
    expect(error.message).toBe('Browser could not read the dataset');
    expect(error.details).toContain('local folder or archive');
  });
  it('preserves provider access context through required-file classification', () => {
    const error = new HfError('Sign in to read this dataset.', 401, false, { provider: 'hf' });
    expect(resolveUrlLoadError(error, 'https://huggingface.co/datasets/owner/private/resolve/main/cameras.bin')).toMatchObject({
      type: 'auth', access: { provider: 'hf' }, message: error.message,
    });
  });
  it('opens recovery instead of writing a duplicate warning for supported access failures', () => {
    const urlError: UrlLoadError = { type: 'auth', message: 'Connect to this bucket.',
      access: { provider: 'bucket', bucketUrl: 'https://account.r2.cloudflarestorage.com/bucket/' } };
    const deps = { clearCaches: vi.fn(), errorLog: vi.fn(), setError: vi.fn(), setUrlError: vi.fn() };
    handleUrlLoadFailure(urlError, deps);
    expect(deps.setUrlError).toHaveBeenCalledWith(urlError);
    expect(deps.setError).toHaveBeenCalledWith(null);
    expect(isUrlLoadError({ type: 'auth', message: 'Sign in' })).toBe(false);
  });
  it('formats URL load errors for the shared store error string', () => {
    expect(formatUrlLoadError({
      type: 'network',
      message: 'Failed to load',
    })).toBe('Failed to load');

    expect(formatUrlLoadError({
      type: 'network',
      message: 'Failed to load',
      details: 'server unavailable',
    })).toBe('Failed to load: server unavailable');
  });

  it('identifies only valid URL load error objects', () => {
    expect(isUrlLoadError({
      type: 'not_found',
      message: 'missing',
      failedFile: 'https://example.com/missing.bin',
    })).toBe(true);

    expect(isUrlLoadError({ type: 'other', message: 'bad' })).toBe(false);
    expect(isUrlLoadError({ type: 'network' })).toBe(false);
    expect(isUrlLoadError({ type: 'network', message: 'bad', details: 500 })).toBe(false);
    expect(isUrlLoadError({
      type: 'network',
      message: 'bad',
      failedFile: new URL('https://example.com/missing.bin'),
    })).toBe(false);
    expect(isUrlLoadError(new Error('plain'))).toBe(false);
    expect(isUrlLoadError(null)).toBe(false);
  });

  it('preserves existing URL load errors without reclassification', () => {
    const expectedError: UrlLoadError = {
      type: 'timeout',
      message: 'Request timed out',
      details: 'slow server',
    };
    const classifyError = vi.fn();

    expect(resolveUrlLoadError(expectedError, 'https://example.com', classifyError)).toBe(expectedError);
    expect(classifyError).not.toHaveBeenCalled();
  });

  it('classifies unknown errors with the supplied context URL', () => {
    const sourceError = new TypeError('Failed to fetch');
    const classified: UrlLoadError = {
      type: 'cors',
      message: 'Cross-origin request blocked',
      details: 'missing CORS headers',
      failedFile: 'https://example.com/data',
    };
    const classifyError = vi.fn(() => classified);

    expect(resolveUrlLoadError(sourceError, 'https://example.com/data', classifyError)).toBe(classified);
    expect(classifyError).toHaveBeenCalledWith(sourceError, 'https://example.com/data');
  });

  it('logs, clears partial cache state, and writes both error stores', () => {
    const urlError: UrlLoadError = {
      type: 'invalid_manifest',
      message: 'Invalid manifest format',
      details: 'files.cameras: Required',
      failedFile: 'https://example.com/manifest.json',
    };
    const deps = {
      clearCaches: vi.fn(),
      errorLog: vi.fn(),
      setError: vi.fn(),
      setUrlError: vi.fn(),
    };

    expect(handleUrlLoadFailure(urlError, deps)).toBe(urlError);

    expect(deps.errorLog).toHaveBeenCalledWith('[URL Loader] Error:', urlError);
    expect(deps.clearCaches).toHaveBeenCalledTimes(1);
    expect(deps.setUrlError).toHaveBeenCalledWith(urlError);
    expect(deps.setError).toHaveBeenCalledWith('Invalid manifest format: files.cameras: Required');
  });
});
