import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReconstructionSnapshot } from '../wasm/reconstructionService';
import type { ReconstructionExportFiles } from '../wasm/reconstructionProtocol';
import { downloadBlob, downloadFile } from '../utils/download';
import { downloadReconstructionZipFromWriters } from './reconstructionZipExport';
import { exportReconstructionSnapshot, exportSnapshotZip } from './reconstructionSnapshotExport';

vi.mock('../utils/download', () => ({ downloadBlob: vi.fn(), downloadFile: vi.fn() }));
vi.mock('./reconstructionZipExport', () => ({
  downloadReconstructionZipFromWriters: vi.fn(),
  exportReconstructionZipFromWriters: vi.fn(),
}));
afterEach(() => vi.clearAllMocks());

describe('snapshot export cancellation', () => {
  it.each(['text', 'zip', 'zip-blob'] as const)('settles %s cancellation before serialization finishes and ignores late files', async format => {
    let finish!: (files: ReconstructionExportFiles) => void;
    const exportFiles = vi.fn(() => new Promise<ReconstructionExportFiles>(resolve => { finish = resolve; }));
    const snapshot = { export: exportFiles } as unknown as ReconstructionSnapshot;
    const controller = new AbortController();
    const signal = controller.signal;
    const pending = format === 'zip-blob'
      ? exportSnapshotZip(snapshot, { format: 'binary', signal })
      : exportReconstructionSnapshot(snapshot, format, undefined, undefined, signal);
    expect(exportFiles).toHaveBeenCalledWith(expect.objectContaining({ format: format === 'text' ? 'text' : 'binary' }), signal);
    const rejected = expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    controller.abort();
    await rejected;
    finish({ 'points3D.txt': new Uint8Array([42]) });
    await Promise.resolve();
    expect(downloadFile).not.toHaveBeenCalled();
    expect(downloadReconstructionZipFromWriters).not.toHaveBeenCalled();
  });

  it('hands file-backed output directly to the browser and respects byte view boundaries', async () => {
    const file = new File(['original bytes'], 'export-ffab');
    const bytes = new Uint8Array([1, 2, 3, 4]);
    const snapshot = { export: async () => ({ 'points3D.bin': file, 'cameras.bin': bytes.subarray(1, 3) }) } as unknown as ReconstructionSnapshot;
    await exportReconstructionSnapshot(snapshot, 'binary');
    expect(downloadBlob).toHaveBeenCalledWith(file, 'points3D.bin');
    expect(vi.mocked(downloadBlob).mock.calls[0][0]).toBe(file);
    expect(downloadFile).toHaveBeenCalledWith(new Uint8Array([2, 3]).buffer, 'cameras.bin');
  });

  it('downloads completed text files and reports completion', async () => {
    const bytes = new TextEncoder().encode('# Number of points: 0\n');
    const snapshot = { export: vi.fn().mockResolvedValue({ 'points3D.txt': bytes }) } as unknown as ReconstructionSnapshot;
    const progress = vi.fn();
    await exportReconstructionSnapshot(snapshot, 'text', undefined, undefined, undefined, progress);
    expect(downloadFile).toHaveBeenCalledWith(bytes.buffer, 'points3D.txt');
    expect(progress.mock.calls).toEqual([[0, 'Preparing COLMAP files...'], [100, 'Done']]);
  });
});
