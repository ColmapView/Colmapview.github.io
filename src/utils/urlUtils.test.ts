import { describe, it, expect, vi, afterEach } from 'vitest';
import { File as NativeFile } from 'node:buffer';
import { readSceneFile } from './sceneFiles';
import {
  detectCloudProvider,
  isPreSignedUrl,
  normalizeCloudStorageUrl,
  normalizeGitHostingUrl,
  isManifestUrl,
  getCorsInstructions,
  fetchRemoteSplatFile,
  getFilenameFromUrl,
} from './urlUtils';

describe('large response Blob storage', () => {
  it('keeps native Blob streaming byte-exact and reports progress without preallocating the declared size', async () => {
    const progress = vi.fn();
    const body = new ReadableStream<Uint8Array>({ start(controller) {
      controller.enqueue(new Uint8Array([1, 2, 3])); controller.enqueue(new Uint8Array([4])); controller.close();
    } });
    const blob = await readSceneFile(new Response(body, { headers: { 'content-length': String(96 * 1024 ** 2) } }), 'points3D.bin', { onProgress: progress });
    const bytes = typeof blob.arrayBuffer === 'function' ? await blob.arrayBuffer() : await new Promise<ArrayBuffer>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.onerror = () => reject(reader.error);
      reader.readAsArrayBuffer(blob);
    });
    expect([...new Uint8Array(bytes)]).toEqual([1, 2, 3, 4]);
    expect(progress.mock.calls).toEqual([[0, 96 * 1024 ** 2], [3, 96 * 1024 ** 2], [4, 96 * 1024 ** 2]]);
  });

  it('cancels a large source stream if a progress consumer fails', async () => {
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({ pull(controller) { controller.enqueue(new Uint8Array([1])); }, cancel });
    await expect(readSceneFile(new Response(body, { headers: { 'content-length': String(96 * 1024 ** 2) } }), 'points3D.bin', {
      onProgress(loaded) { if (loaded) throw new Error('progress failed'); },
    })).rejects.toThrow('progress failed');
    expect(cancel).toHaveBeenCalledOnce();
  });
});

describe('detectCloudProvider', () => {
  describe('S3 URLs', () => {
    it('detects s3:// scheme', () => {
      expect(detectCloudProvider('s3://my-bucket/path/to/file')).toBe('s3');
    });

    it('detects bucket.s3.amazonaws.com format', () => {
      expect(detectCloudProvider('https://my-bucket.s3.amazonaws.com/path')).toBe('s3');
    });

    it('detects regional S3 URLs', () => {
      expect(detectCloudProvider('https://my-bucket.s3.us-west-2.amazonaws.com/path')).toBe('s3');
    });

    it('detects s3.amazonaws.com path-style URLs', () => {
      expect(detectCloudProvider('https://s3.amazonaws.com/my-bucket/path')).toBe('s3');
    });
  });

  describe('GCS URLs', () => {
    it('detects gs:// scheme', () => {
      expect(detectCloudProvider('gs://my-bucket/path/to/file')).toBe('gcs');
    });

    it('detects storage.googleapis.com', () => {
      expect(detectCloudProvider('https://storage.googleapis.com/my-bucket/path')).toBe('gcs');
    });

    it('detects storage.cloud.google.com', () => {
      expect(detectCloudProvider('https://storage.cloud.google.com/my-bucket/path')).toBe('gcs');
    });
  });

  describe('R2 URLs', () => {
    it('detects r2.cloudflarestorage.com', () => {
      expect(detectCloudProvider('https://account-id.r2.cloudflarestorage.com/bucket/path')).toBe('r2');
    });

    it('detects r2.dev URLs', () => {
      expect(detectCloudProvider('https://pub-abc123.r2.dev/path')).toBe('r2');
    });
  });

  describe('Dropbox URLs', () => {
    it('detects www.dropbox.com', () => {
      expect(detectCloudProvider('https://www.dropbox.com/s/abc123/file.txt?dl=0')).toBe('dropbox');
    });

    it('detects dropbox.com without www', () => {
      expect(detectCloudProvider('https://dropbox.com/s/abc123/file.txt?dl=0')).toBe('dropbox');
    });

    it('detects dl.dropboxusercontent.com', () => {
      expect(detectCloudProvider('https://dl.dropboxusercontent.com/s/abc123/file.txt')).toBe('dropbox');
    });

    it('detects new scl format URLs', () => {
      expect(detectCloudProvider('https://www.dropbox.com/scl/fi/abc123/file.txt?rlkey=xyz&dl=0')).toBe('dropbox');
    });
  });

  describe('non-cloud URLs', () => {
    it('returns null for regular HTTPS URLs', () => {
      expect(detectCloudProvider('https://example.com/path')).toBeNull();
    });

    it('returns null for HuggingFace URLs', () => {
      expect(detectCloudProvider('https://huggingface.co/datasets/user/repo')).toBeNull();
    });

    it('returns null for GitHub URLs', () => {
      expect(detectCloudProvider('https://github.com/user/repo')).toBeNull();
    });

    it('returns null for invalid URLs', () => {
      expect(detectCloudProvider('not-a-url')).toBeNull();
    });
  });
});

describe('isPreSignedUrl', () => {
  describe('S3 pre-signed URLs', () => {
    it('detects X-Amz-Signature parameter', () => {
      const url = 'https://bucket.s3.amazonaws.com/file?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Signature=abc123';
      expect(isPreSignedUrl(url)).toBe(true);
    });

    it('detects legacy Signature parameter', () => {
      const url = 'https://bucket.s3.amazonaws.com/file?Signature=abc123&Expires=12345';
      expect(isPreSignedUrl(url)).toBe(true);
    });
  });

  describe('GCS pre-signed URLs', () => {
    it('detects X-Goog-Signature parameter', () => {
      const url = 'https://storage.googleapis.com/bucket/file?X-Goog-Algorithm=GOOG4-RSA-SHA256&X-Goog-Signature=abc123';
      expect(isPreSignedUrl(url)).toBe(true);
    });
  });

  describe('generic signed URLs', () => {
    it('detects token parameter', () => {
      expect(isPreSignedUrl('https://example.com/file?token=abc123')).toBe(true);
    });

    it('detects sig parameter', () => {
      expect(isPreSignedUrl('https://example.com/file?sig=abc123')).toBe(true);
    });

    it('detects signature parameter (lowercase)', () => {
      expect(isPreSignedUrl('https://example.com/file?signature=abc123')).toBe(true);
    });
  });

  describe('non-signed URLs', () => {
    it('returns false for regular URLs', () => {
      expect(isPreSignedUrl('https://bucket.s3.amazonaws.com/file')).toBe(false);
    });

    it('returns false for URLs with unrelated query params', () => {
      expect(isPreSignedUrl('https://example.com/file?page=1&sort=name')).toBe(false);
    });

    it('returns false for invalid URLs', () => {
      expect(isPreSignedUrl('not-a-url')).toBe(false);
    });
  });
});

describe('normalizeCloudStorageUrl', () => {
  describe('s3:// scheme conversion', () => {
    it('converts s3://bucket/path to HTTPS', () => {
      expect(normalizeCloudStorageUrl('s3://my-bucket/path/to/file'))
        .toBe('https://my-bucket.s3.amazonaws.com/path/to/file');
    });

    it('handles bucket-only URLs', () => {
      expect(normalizeCloudStorageUrl('s3://my-bucket'))
        .toBe('https://my-bucket.s3.amazonaws.com/');
    });

    it('handles bucket with trailing slash', () => {
      expect(normalizeCloudStorageUrl('s3://my-bucket/'))
        .toBe('https://my-bucket.s3.amazonaws.com/');
    });
  });

  describe('gs:// scheme conversion', () => {
    it('converts gs://bucket/path to HTTPS', () => {
      expect(normalizeCloudStorageUrl('gs://my-bucket/path/to/file'))
        .toBe('https://storage.googleapis.com/my-bucket/path/to/file');
    });

    it('handles bucket-only URLs', () => {
      expect(normalizeCloudStorageUrl('gs://my-bucket'))
        .toBe('https://storage.googleapis.com/my-bucket/');
    });
  });

  describe('GCS console URL conversion', () => {
    it('converts console.cloud.google.com URLs', () => {
      expect(normalizeCloudStorageUrl('https://console.cloud.google.com/storage/browser/my-bucket/path'))
        .toBe('https://storage.googleapis.com/my-bucket/path');
    });

    it('converts storage.cloud.google.com URLs', () => {
      expect(normalizeCloudStorageUrl('https://storage.cloud.google.com/my-bucket/path'))
        .toBe('https://storage.googleapis.com/my-bucket/path');
    });
  });

  describe('pre-signed URL preservation', () => {
    it('does not modify pre-signed S3 URLs', () => {
      const signedUrl = 'https://bucket.s3.amazonaws.com/file?X-Amz-Signature=abc123';
      expect(normalizeCloudStorageUrl(signedUrl)).toBe(signedUrl);
    });

    it('does not modify pre-signed GCS URLs', () => {
      const signedUrl = 'https://storage.googleapis.com/bucket/file?X-Goog-Signature=abc123';
      expect(normalizeCloudStorageUrl(signedUrl)).toBe(signedUrl);
    });
  });

  describe('Dropbox URL conversion', () => {
    it('converts www.dropbox.com/s/ share links to direct download', () => {
      expect(normalizeCloudStorageUrl('https://www.dropbox.com/s/abc123/file.txt?dl=0'))
        .toBe('https://dl.dropboxusercontent.com/s/abc123/file.txt');
    });

    it('converts dropbox.com/s/ share links (without www)', () => {
      expect(normalizeCloudStorageUrl('https://dropbox.com/s/abc123/file.txt?dl=0'))
        .toBe('https://dl.dropboxusercontent.com/s/abc123/file.txt');
    });

    it('converts new scl format links preserving rlkey', () => {
      expect(normalizeCloudStorageUrl('https://www.dropbox.com/scl/fi/abc123/file.txt?rlkey=xyz123&dl=0'))
        .toBe('https://dl.dropboxusercontent.com/scl/fi/abc123/file.txt?rlkey=xyz123');
    });

    it('handles links with dl=1 parameter', () => {
      expect(normalizeCloudStorageUrl('https://www.dropbox.com/s/abc123/file.txt?dl=1'))
        .toBe('https://dl.dropboxusercontent.com/s/abc123/file.txt');
    });

    it('handles links without dl parameter', () => {
      expect(normalizeCloudStorageUrl('https://www.dropbox.com/s/abc123/file.txt'))
        .toBe('https://dl.dropboxusercontent.com/s/abc123/file.txt');
    });

    it('returns already-normalized dl.dropboxusercontent.com URLs unchanged', () => {
      const url = 'https://dl.dropboxusercontent.com/s/abc123/file.txt';
      expect(normalizeCloudStorageUrl(url)).toBe(url);
    });
  });

  describe('passthrough for other URLs', () => {
    it('returns HTTPS URLs unchanged', () => {
      const url = 'https://example.com/path/to/file';
      expect(normalizeCloudStorageUrl(url)).toBe(url);
    });

    it('returns already-normalized S3 URLs unchanged', () => {
      const url = 'https://my-bucket.s3.amazonaws.com/path';
      expect(normalizeCloudStorageUrl(url)).toBe(url);
    });

    it('returns already-normalized GCS URLs unchanged', () => {
      const url = 'https://storage.googleapis.com/my-bucket/path';
      expect(normalizeCloudStorageUrl(url)).toBe(url);
    });
  });
});

describe('normalizeGitHostingUrl', () => {
  describe('HuggingFace URLs', () => {
    it('converts tree/main to resolve/main', () => {
      expect(normalizeGitHostingUrl('https://huggingface.co/datasets/user/repo/tree/main/path'))
        .toBe('https://huggingface.co/datasets/user/repo/resolve/main/path');
    });

    it('converts blob/main to resolve/main', () => {
      expect(normalizeGitHostingUrl('https://huggingface.co/datasets/user/repo/blob/main/path'))
        .toBe('https://huggingface.co/datasets/user/repo/resolve/main/path');
    });
  });

  describe('GitHub URLs', () => {
    it('converts blob URLs to raw.githubusercontent.com', () => {
      expect(normalizeGitHostingUrl('https://github.com/user/repo/blob/main/path/file.txt'))
        .toBe('https://raw.githubusercontent.com/user/repo/main/path/file.txt');
    });

    it('converts tree URLs to raw.githubusercontent.com', () => {
      expect(normalizeGitHostingUrl('https://github.com/user/repo/tree/main/path'))
        .toBe('https://raw.githubusercontent.com/user/repo/main/path');
    });
  });

  describe('GitLab URLs', () => {
    it('converts blob to raw', () => {
      expect(normalizeGitHostingUrl('https://gitlab.com/user/repo/-/blob/main/path'))
        .toBe('https://gitlab.com/user/repo/-/raw/main/path');
    });

    it('converts tree to raw', () => {
      expect(normalizeGitHostingUrl('https://gitlab.com/user/repo/-/tree/main/path'))
        .toBe('https://gitlab.com/user/repo/-/raw/main/path');
    });
  });

  describe('Bitbucket URLs', () => {
    it('converts src to raw', () => {
      expect(normalizeGitHostingUrl('https://bitbucket.org/user/repo/src/main/path'))
        .toBe('https://bitbucket.org/user/repo/raw/main/path');
    });
  });

  describe('passthrough', () => {
    it('returns non-git URLs unchanged', () => {
      const url = 'https://example.com/path';
      expect(normalizeGitHostingUrl(url)).toBe(url);
    });
  });
});

describe('isManifestUrl', () => {
  it('returns true for .json URLs', () => {
    expect(isManifestUrl('https://example.com/manifest.json')).toBe(true);
  });

  it('returns true for .JSON URLs (case insensitive)', () => {
    expect(isManifestUrl('https://example.com/MANIFEST.JSON')).toBe(true);
  });

  it('returns false for non-JSON URLs', () => {
    expect(isManifestUrl('https://example.com/path/')).toBe(false);
    expect(isManifestUrl('https://example.com/file.txt')).toBe(false);
  });

  it('returns false for invalid URLs', () => {
    expect(isManifestUrl('not-a-url')).toBe(false);
  });
});

describe('getCorsInstructions', () => {
  it('returns S3 instructions for s3 provider', () => {
    const instructions = getCorsInstructions('s3');
    expect(instructions).toContain('AWS S3');
    expect(instructions).toContain('AllowedOrigins');
  });

  it('returns GCS instructions for gcs provider', () => {
    const instructions = getCorsInstructions('gcs');
    expect(instructions).toContain('Google Cloud Storage');
    expect(instructions).toContain('gsutil cors set');
  });

  it('returns R2 instructions for r2 provider', () => {
    const instructions = getCorsInstructions('r2');
    expect(instructions).toContain('Cloudflare R2');
    expect(instructions).toContain('CORS Policy');
  });

  it('returns Dropbox instructions for dropbox provider', () => {
    const instructions = getCorsInstructions('dropbox');
    expect(instructions).toContain('Dropbox');
    expect(instructions).toContain('Anyone with the link');
  });
});

describe('getFilenameFromUrl', () => {
  it('returns the last path segment', () => {
    expect(getFilenameFromUrl('https://host/dir/scene.ply')).toBe('scene.ply');
  });

  it('percent-decodes the segment so it matches the human-readable name', () => {
    // Tile names contain '#' which is percent-encoded in the fetch URL.
    expect(getFilenameFromUrl('https://host/splats/5x5%23-5_-10.ply')).toBe('5x5#-5_-10.ply');
    expect(getFilenameFromUrl('https://host/d/my%20splat.ply')).toBe('my splat.ply');
  });

  it('falls back to the raw segment on a malformed escape', () => {
    expect(getFilenameFromUrl('https://host/d/bad%ZZname.ply')).toBe('bad%ZZname.ply');
  });
});

describe('fetchRemoteSplatFile', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function streamingResponse(chunks: Uint8Array[], total: number): Response {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(chunk);
        controller.close();
      },
    });
    return new Response(body, { status: 200, headers: { 'content-length': String(total) } });
  }

  it('streams the body and reports cumulative byte progress with the total', async () => {
    const chunks = [new Uint8Array([1, 2, 3]), new Uint8Array([4, 5]), new Uint8Array([6, 7, 8, 9])];
    vi.stubGlobal('fetch', vi.fn(async () => streamingResponse(chunks, 9)));

    const progress: Array<[number, number]> = [];
    const file = await fetchRemoteSplatFile('https://host/dir/tile.ply', (loaded, total) =>
      progress.push([loaded, total])
    );

    expect(file.name).toBe('tile.ply');
    expect(file.size).toBe(9);
    // Begins at 0 and ends at the full size; every report carries the known total.
    expect(progress[0]).toEqual([0, 9]);
    expect(progress[progress.length - 1]).toEqual([9, 9]);
    expect(progress.every(([, total]) => total === 9)).toBe(true);
    // Loaded bytes never decrease.
    const loaded = progress.map(([n]) => n);
    expect(loaded).toEqual([...loaded].sort((a, b) => a - b));
  });

  it('preserves byte boundaries when the source exceeds the small-file buffer', async () => {
    vi.stubGlobal('File', NativeFile);
    const first = new Uint8Array(9 * 1024 * 1024).fill(17), second = new Uint8Array(first.length).fill(29);
    vi.stubGlobal('fetch', vi.fn(async () => streamingResponse([first, second, new Uint8Array([41])], first.length * 2 + 1)));
    const file = await fetchRemoteSplatFile('https://host/large.ply', () => {});
    expect(file.size).toBe(first.length * 2 + 1);
    expect(Array.from(new Uint8Array(await file.slice(first.length - 1, first.length + 1).arrayBuffer()))).toEqual([17, 29]);
    expect(Array.from(new Uint8Array(await file.slice(-2).arrayBuffer()))).toEqual([29, 41]);
  });

  it('streams the original file even when no progress callback is given', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('ten-bytes!', { status: 200 })));
    const file = await fetchRemoteSplatFile('https://host/dir/scene.ply');
    expect(file.size).toBe(10);
    expect(file.name).toBe('scene.ply');
  });

  it('throws when the response is not ok', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 404 })));
    await expect(
      fetchRemoteSplatFile('https://host/dir/missing.ply', () => {})
    ).rejects.toThrow(/404/);
  });

  it('cancels the underlying stream when the read loop aborts', async () => {
    const cancel = vi.fn(() => {});
    const body = new ReadableStream<Uint8Array>({
      // Never closes the stream, so a cancel has something real to tear down.
      pull(controller) {
        controller.enqueue(new Uint8Array([1, 2, 3]));
      },
      cancel,
    });
    vi.stubGlobal('fetch', vi.fn(async () =>
      new Response(body, { status: 200, headers: { 'content-length': '100' } })
    ));

    // A progress callback that throws aborts the loop while the stream is open.
    let calls = 0;
    await expect(
      fetchRemoteSplatFile('https://host/dir/tile.ply', () => {
        calls += 1;
        if (calls >= 2) throw new Error('callback failed');
      })
    ).rejects.toThrow('callback failed');

    expect(cancel).toHaveBeenCalled();
  });
});

describe('remote splat stream cleanup', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('cancels the response stream when the caller aborts mid-download', async () => {
    const abort = new AbortController();
    const cancel = vi.fn();
    let produced = 0;
    vi.stubGlobal('fetch', vi.fn(async () => new Response(new ReadableStream<Uint8Array>({
      pull(controller) {
        if (produced++ < 2) controller.enqueue(new Uint8Array([1, 2, 3]));
        else controller.close();
      },
      cancel,
    }))));

    await expect(fetchRemoteSplatFile('https://x/tile.ply', (loaded) => {
      if (loaded > 0) abort.abort();
    }, abort.signal)).rejects.toMatchObject({ name: 'AbortError' });

    expect(cancel).toHaveBeenCalledOnce();
  });

  it('cancels the response stream if the initial progress callback throws', async () => {
    const cancel = vi.fn();
    vi.stubGlobal('fetch', vi.fn(async () => new Response(new ReadableStream<Uint8Array>({ cancel }))));

    await expect(fetchRemoteSplatFile('https://x/tile.ply', () => {
      throw new Error('progress failed');
    })).rejects.toThrow('progress failed');

    expect(cancel).toHaveBeenCalledOnce();
  });
});

describe('urlUtils module surface', () => {
  it('leaves the transport timeout to fetchWithTimeout and fetchDatasetResource', async () => {
    const urlUtils = await import('./urlUtils');
    expect(urlUtils).not.toHaveProperty('fetchWithTimeout');
    expect(urlUtils).not.toHaveProperty('FETCH_TIMEOUT');
  });
});
