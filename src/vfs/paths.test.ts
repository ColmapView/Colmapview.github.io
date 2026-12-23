import { describe, expect, it } from 'vitest';
import {
  VFS_ROOT,
  VfsPathError,
  assertVfsPath,
  basenameVfsPath,
  detectNormalizedCollisions,
  dirnameVfsPath,
  hasPrefixVfsPath,
  joinVfsPath,
  normalizeVfsPath,
  stripPrefixVfsPath,
} from './paths';

describe('vfs paths', () => {
  it('normalizes separators, leading slashes, dots, and repeated slashes while preserving case', () => {
    expect(normalizeVfsPath('')).toBe(VFS_ROOT);
    expect(normalizeVfsPath('/')).toBe(VFS_ROOT);
    expect(normalizeVfsPath('./')).toBe(VFS_ROOT);
    expect(normalizeVfsPath('/./images//Cam_A\\0001.JPG')).toBe('images/Cam_A/0001.JPG');
    expect(normalizeVfsPath('calibration/../images/a.png')).toBe('images/a.png');
    expect(normalizeVfsPath('a/b/./c/../d.txt')).toBe('a/b/d.txt');
    expect(normalizeVfsPath('S Ω#%/left #/a 100%.PNG')).toBe('S Ω#%/left #/a 100%.PNG');
  });

  it('rejects NUL bytes and paths escaping above root', () => {
    expect(normalizeVfsPath('a\0b')).toBeNull();
    expect(normalizeVfsPath('..')).toBeNull();
    expect(normalizeVfsPath('../secret.txt')).toBeNull();
    expect(normalizeVfsPath('a/../../b')).toBeNull();
    expect(() => assertVfsPath('../escape')).toThrow(VfsPathError);
    expect(assertVfsPath('./sparse/0/cameras.bin')).toBe('sparse/0/cameras.bin');
  });

  it('joins paths and blocks escaping above root', () => {
    expect(joinVfsPath('calibration', '../images/001.jpg')).toBe('images/001.jpg');
    expect(joinVfsPath('calibration', '../../outside.jpg')).toBeNull();
    expect(joinVfsPath(VFS_ROOT, 'images/001.jpg')).toBe('images/001.jpg');
    expect(joinVfsPath('images', '')).toBe('images');
    expect(joinVfsPath('a', 'b\0c')).toBeNull();
  });

  it('extracts dirname and basename', () => {
    expect(dirnameVfsPath(assertVfsPath('images/cam0/001.jpg'))).toBe('images/cam0');
    expect(dirnameVfsPath(assertVfsPath('001.jpg'))).toBe(VFS_ROOT);
    expect(basenameVfsPath(assertVfsPath('images/cam0/001.jpg'))).toBe('001.jpg');
    expect(basenameVfsPath(assertVfsPath('001.jpg'))).toBe('001.jpg');
  });

  it('checks and strips directory prefixes on segment boundaries', () => {
    const p = assertVfsPath('images/cam0/001.jpg');
    const other = assertVfsPath('images_2/cam0/001.jpg');
    expect(hasPrefixVfsPath(p, VFS_ROOT)).toBe(true);
    expect(hasPrefixVfsPath(p, assertVfsPath('images'))).toBe(true);
    expect(hasPrefixVfsPath(other, assertVfsPath('images'))).toBe(false);
    expect(stripPrefixVfsPath(p, assertVfsPath('images'))).toBe('cam0/001.jpg');
    expect(stripPrefixVfsPath(assertVfsPath('images'), assertVfsPath('images'))).toBe(VFS_ROOT);
    expect(stripPrefixVfsPath(other, assertVfsPath('images'))).toBeNull();
    expect(stripPrefixVfsPath(p, VFS_ROOT)).toBe(p);
  });

  it('detects collisions between distinct raw paths while ignoring exact duplicates', () => {
    const result = detectNormalizedCollisions([
      'images/a.png',
      'images/a.png',
      './images/a.png',
      'images\\b.png',
      'images/b.png',
      'images/A.png',
      '../invalid.png',
    ]);
    expect(result.normalized.get(assertVfsPath('images/a.png'))).toBe('images/a.png');
    expect(result.normalized.get(assertVfsPath('images/A.png'))).toBe('images/A.png');
    expect(result.normalized.size).toBe(3);
    expect(result.collisions).toEqual([
      { canonical: 'images/a.png', originals: ['images/a.png', './images/a.png'] },
      { canonical: 'images/b.png', originals: ['images\\b.png', 'images/b.png'] },
    ]);
  });
});
