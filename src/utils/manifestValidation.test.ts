import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { formatManifestValidationIssues, validateColmapManifest } from './manifestValidation';

const manifest = {
  version: 1,
  baseUrl: 'https://example.com/colmap-data',
  files: {
    cameras: 'sparse/0/cameras.bin',
    images: 'sparse/0/images.bin',
    points3D: 'sparse/0/points3D.bin',
  },
};

describe('manifest validation helpers', () => {
  it('keeps the documented gated-scene template valid', () => {
    const example = JSON.parse(readFileSync('docs/examples/gated-scene.manifest.json', 'utf8'));
    expect(validateColmapManifest(example).success).toBe(true);
  });
  it('validates optional repository-scoped access hints without changing legacy manifests', () => {
    const access = [{ provider: 'huggingface', repository: 'owner/dataset', requirement: 'gated' }];
    const parsed = validateColmapManifest({ ...manifest, access });
    expect(parsed.success && parsed.manifest.access).toEqual(access);
    expect(validateColmapManifest(manifest).success).toBe(true);
    for (const invalid of [[], [...access, ...access], [{ ...access[0], token: 'secret' }],
      [{ ...access[0], repository: 'https://evil.example/a' }], [{ ...access[0], provider: 'unknown' }],
      [{ ...access[0], requirement: 'public' }]]) {
      expect(validateColmapManifest({ ...manifest, access: invalid }).success).toBe(false);
    }
  });
  it('supports v5 presentation-frame indices or times, without changing v4 timestamp parsing', () => {
    const source = { url: 'camera.mp4', bytes: 300000000 };
    const value = { ...manifest, version: 5, videoImages: {
      'cam/a.jpg': { ...source, frameIndex: 0 }, 'cam/b.jpg': { ...source, frameIndex: 240 },
      'other.png': { ...source, timestamp: 12.5, playbackRate: 30 },
    } };
    const parsed = validateColmapManifest(value);
    expect(parsed.success && parsed.manifest.videoImages?.['cam/b.jpg'].frameIndex).toBe(240);
    for (const selector of [{}, { frameIndex: -1 }, { frameIndex: 0.5 }, { frameIndex: Infinity },
      { frameIndex: Number.MAX_SAFE_INTEGER + 1 }, { timestamp: 0, frameIndex: 0 }]) {
      expect(validateColmapManifest({ ...value, videoImages: { 'a.jpg': { ...source, ...selector } } }).success).toBe(false);
    }
    expect(validateColmapManifest({ ...value, version: 4 }).success).toBe(false);
    expect(validateColmapManifest({ ...value, skipImages: true }).success).toBe(false);
    const legacy = validateColmapManifest({ ...manifest, version: 4,
      videoImages: { 'a.png': { ...source, timestamp: 0, frameIndex: 'historically ignored' } } });
    expect(legacy.success && legacy.manifest.videoImages?.['a.png']).toEqual({ ...source, timestamp: 0 });
  });

  it('requires explicit bounded video declarations and preserves version 1–3 contracts', () => {
    const video = { url: 'camera.mp4', bytes: 123456, timestamp: 240 };
    const value = { ...manifest, version: 4, videoImages: { '0028.png': video } };
    expect(validateColmapManifest(value).success).toBe(true);
    const timed = validateColmapManifest({ ...value, videoImages: { '0028.png': { ...video, playbackRate: 30 } } });
    expect(timed.success && timed.manifest.videoImages?.['0028.png'].playbackRate).toBe(30);
    for (const change of [
      { version: 3 }, { skipImages: true }, { videoImages: {} },
      { videoImages: { '0028.png': { ...video, bytes: -1 } } },
      { videoImages: { '0028.png': { ...video, timestamp: Infinity } } },
      { videoImages: { '0028.png': { ...video, timestamp: -1 } } },
      ...[0, -1, Infinity, 121].map(playbackRate => ({ videoImages: { '0028.png': { ...video, playbackRate } } })),
      { videoImages: { '0028.png': { ...video, url: 'file:///camera.mp4' } } },
      { videoImages: { '0028.png': { ...video, url: 'https://user:secret@media.test/video.mp4' } } },
      { videoImages: { '0028.png': { ...video, url: 'camera.mp4#ambiguous' } } },
    ]) expect(validateColmapManifest({ ...value, ...change }).success).toBe(false);
  });
  const geometry = { url: 'https://example.com/frames.tar.zst', bytes: 5000000000, format: 'tar.zst', role: 'points3D',
    member: { path: 'frame.ply', bytes: 100, sha256: 'a'.repeat(64) }, prefix: { bytes: 1024, sha256: 'b'.repeat(64) } };
  const frameManifest = { version: 3, baseUrl: manifest.baseUrl, files: { cameras: 'cameras.bin', images: 'images.bin' }, geometryFiles: [geometry] };
  it('accepts a bounded archived frame alongside old media archive layouts', () => {
    expect(validateColmapManifest(frameManifest).success).toBe(true);
    expect(validateColmapManifest({ ...frameManifest, mediaArchives: [{ url: 'https://example.com/photos.zip', bytes: 5000, mountPath: 'images' }] }).success).toBe(true);
  });
  it('rejects unsafe, ambiguous, oversized and mismatched archive frame declarations', () => {
    for (const file of [
      { ...geometry, url: 'https://]' }, { ...geometry, url: 'file:///frames.tar.zst' },
      { ...geometry, member: { ...geometry.member, path: '../frame.ply' } },
      { ...geometry, member: { ...geometry.member, bytes: 65 * 1024 * 1024 } },
      { ...geometry, member: { ...geometry.member, sha256: 'not-a-hash' } },
      { ...geometry, prefix: undefined }, { ...geometry, prefix: { ...geometry.prefix, bytes: 17 * 1024 * 1024 } },
      { ...geometry, bytes: 100 }, { ...geometry, format: 'zip' },
    ]) expect(validateColmapManifest({ ...frameManifest, geometryFiles: [file] }).success).toBe(false);
    expect(validateColmapManifest({ ...frameManifest, version: 1 }).success).toBe(false);
    expect(validateColmapManifest({ ...frameManifest, files: manifest.files }).success).toBe(false);
    expect(validateColmapManifest({ ...frameManifest, geometryFiles: [geometry, geometry] }).success).toBe(false);
    expect(validateColmapManifest({ ...frameManifest, splats: ['cloud.ply'], geometryFiles: [{ ...geometry, role: 'splat' }] }).success).toBe(false);
  });
  it('returns typed manifests for valid manifest-like data', () => {
    const result = validateColmapManifest({
      ...manifest,
      splats: ['splats/model.ply'],
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.manifest.files?.points3D).toBe('sparse/0/points3D.bin');
      expect(result.manifest.splats).toEqual(['splats/model.ply']);
    }
  });

  it('returns shared issue details for invalid manifest data', () => {
    const result = validateColmapManifest({
      ...manifest,
      baseUrl: 'not-a-url',
      files: {
        cameras: '',
        images: 'sparse/0/images.bin',
        points3D: 'sparse/0/points3D.bin',
      },
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.details).toContain('baseUrl');
      expect(result.details).toContain('files.cameras');
    }
  });

  it('rejects empty manifest splat paths', () => {
    const result = validateColmapManifest({
      ...manifest,
      splats: [''],
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.details).toContain('splats.0');
    }
  });

  it('accepts valid pose-free manifests for images, videos, masks, and mediaArchives', () => {
    const baseUrl = 'https://example.com/unposed';

    const imageOnly = validateColmapManifest({
      version: 1,
      name: 'Photos only',
      baseUrl,
      images: ['images/001.jpg', 'images/002.jpg'],
    });
    expect(imageOnly.success).toBe(true);
    if (imageOnly.success) {
      expect(imageOnly.manifest.files).toBeUndefined();
      expect(imageOnly.manifest.images).toEqual(['images/001.jpg', 'images/002.jpg']);
    }

    const videoOnly = validateColmapManifest({
      version: 1,
      baseUrl,
      videos: ['videos/clip.mp4'],
    });
    expect(videoOnly.success).toBe(true);
    if (videoOnly.success) {
      expect(videoOnly.manifest.videos).toEqual(['videos/clip.mp4']);
    }

    const mixed = validateColmapManifest({
      version: 1,
      baseUrl,
      images: ['images/001.jpg'],
      videos: ['videos/clip.mp4'],
      masks: ['masks/001.jpg.png'],
      imageNameToPath: { 'cam/a.jpg': 'https://cdn.example.com/a.jpg' },
      maskNameToPath: { 'cam/a.jpg': 'https://cdn.example.com/a.png' },
    });
    expect(mixed.success).toBe(true);

    const archiveV1 = validateColmapManifest({
      version: 1,
      baseUrl,
      mediaArchives: [{ url: 'https://example.com/photos.zip', bytes: 1024, mountPath: 'images' }],
    });
    expect(archiveV1.success).toBe(true);

    const archiveV2 = validateColmapManifest({
      version: 2,
      baseUrl,
      mediaArchives: [{ url: 'https://example.com/photos.zip', bytes: 1024, mountPath: 'images' }],
    });
    expect(archiveV2.success).toBe(true);
  });

  it('rejects empty or invalid pose-free manifests', () => {
    const baseUrl = 'https://example.com/unposed';
    expect(validateColmapManifest({ version: 1, baseUrl }).success).toBe(false);
    expect(validateColmapManifest({ version: 1, baseUrl, images: [] }).success).toBe(false);
    expect(validateColmapManifest({ version: 1, baseUrl, videos: [] }).success).toBe(false);
    expect(validateColmapManifest({ version: 1, baseUrl, videos: [''] }).success).toBe(false);
    expect(validateColmapManifest({ version: 2, baseUrl, images: ['a.jpg'] }).success).toBe(false);
    expect(validateColmapManifest({
      version: 1,
      baseUrl,
      videoImages: { 'a.png': { url: 'clip.mp4', bytes: 1000, timestamp: 0 } },
    }).success).toBe(false);
  });

  it('formats validation issues using schema paths', () => {
    const result = validateColmapManifest({ version: 1 });
    expect(result.success).toBe(false);

    if (!result.success) {
      expect(formatManifestValidationIssues([])).toBe('');
      expect(result.details).toContain('baseUrl');
    }

    const missingMedia = validateColmapManifest({ version: 1, baseUrl: 'https://example.com/empty' });
    expect(missingMedia.success).toBe(false);
    if (!missingMedia.success) {
      expect(missingMedia.details).toContain('files');
    }
  });
});
