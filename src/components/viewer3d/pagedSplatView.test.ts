import { Matrix4, PerspectiveCamera, Vector3 } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPagedSplatView } from './pagedSplatView';

function setup() {
  const file = new File(['source'], 'scene.spz');
  const camera = new PerspectiveCamera(60, 1.5, 0.1, 100);
  camera.position.z = 10;
  const read = vi.fn<(clip: number[], limit: number) => Promise<File | null>>();
  const dispose = vi.fn();
  const open = vi.fn((_file: File, _preview: (page: File) => void) => ({ read, dispose }));
  const failure = vi.fn();
  const view = createPagedSplatView(file, failure, { limit: 80, open });
  const render = vi.fn<(page: File | null) => Promise<void>>().mockResolvedValue(undefined);
  const renderError = vi.fn();
  const disconnect = view.connect(render, renderError);
  return { view, camera, read, dispose, open, failure, render, renderError, disconnect };
}

describe('paged splat camera views', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows the preview while indexing, then requests only the latest settled model-space frustum', async () => {
    const { view, camera, read, open, render } = setup();
    const index = Promise.withResolvers<File | null>();
    const upload = Promise.withResolvers<void>();
    const preview = new File(['preview'], 'page.ply');
    const final = new File(['final'], 'page.ply');
    read.mockReturnValueOnce(index.promise).mockResolvedValue(final);
    render.mockReturnValueOnce(upload.promise);
    const scene = new Matrix4().makeScale(2, 2, 2);
    const model = scene.multiply(new Matrix4().makeTranslation(1, 0, 1));
    view.update(camera, model, true, 0);
    open.mock.calls[0][1](preview);
    expect(render).toHaveBeenCalledExactlyOnceWith(preview);
    camera.position.x = 3;
    view.update(camera, model, true, 0.016);
    model.makeTranslation(0.3, 1.2, 0);
    camera.zoom = 2;
    camera.updateProjectionMatrix();
    view.update(camera, model, true, 0.016);
    await vi.advanceTimersByTimeAsync(500);
    index.resolve(new File(['obsolete'], 'page.ply'));
    await vi.advanceTimersByTimeAsync(0);
    expect(read).toHaveBeenCalledTimes(1);
    upload.resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(read).toHaveBeenCalledTimes(2);
    const [clip, limit] = read.mock.calls[1];
    const point = new Vector3(2, -1, 0);
    const projected = point.clone().applyMatrix4(new Matrix4().fromArray(clip));
    expect(projected.distanceTo(point.applyMatrix4(model).project(camera))).toBeLessThan(1e-12);
    expect(limit).toBe(80);
    expect(render).toHaveBeenCalledTimes(2);
    expect(render.mock.calls[0][0]).toBe(preview);
    expect(render.mock.calls[1][0]).toBe(final);
    expect(open).toHaveBeenCalledTimes(1);
    view.dispose();
  });

  it.each(['preview upload', 'renderer handoff'])('skips a page that became stale during a slow %s', async delay => {
    const { view, camera, read, open, render, renderError, disconnect } = setup();
    const upload = Promise.withResolvers<void>();
    const preview = new File(['preview'], 'page.ply');
    const latest = new File(['latest'], 'page.ply');
    read.mockResolvedValueOnce(new File(['obsolete'], 'page.ply')).mockResolvedValue(latest);
    render.mockReturnValueOnce(upload.promise);
    view.update(camera, null, true, 0);
    open.mock.calls[0][1](preview);
    // Indexing finishes before the pose changes, but its result can't be
    // presented until the preview finishes or a new renderer takes over.
    await vi.advanceTimersByTimeAsync(0);
    if (delay === 'renderer handoff') disconnect();
    camera.position.x = 4;
    view.update(camera, null, true, 0.016);
    await vi.advanceTimersByTimeAsync(500);
    expect(render).toHaveBeenCalledExactlyOnceWith(preview);
    render.mockClear();
    if (delay === 'renderer handoff') view.connect(render, renderError);
    upload.resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(read).toHaveBeenCalledTimes(2);
    expect(read.mock.calls[1][0]).not.toEqual(read.mock.calls[0][0]);
    expect(render).toHaveBeenCalledTimes(1);
    expect(render.mock.calls[0][0]).toBe(latest);
    view.dispose();
  });

  it('bounds slow motion uploads, settles without another frame, and deduplicates identical payloads', async () => {
    const { view, camera, read, render } = setup();
    const page = new File(['same'], 'page.ply');
    read.mockResolvedValue(page);
    view.update(camera, null, true, 0);
    for (let i = 1; i <= 12; i++) {
      await vi.advanceTimersByTimeAsync(50);
      camera.position.x = i;
      view.update(camera, null, true, 0.08);
    }
    await vi.advanceTimersByTimeAsync(500);
    const limits = read.mock.calls.map(([, limit]) => limit);
    expect(limits).toHaveLength(3);
    expect(limits[1]).toBeGreaterThan(0);
    expect(limits[1]).toBeLessThan(40);
    expect(limits[2]).toBe(80);
    expect(render).toHaveBeenCalledExactlyOnceWith(page);
    view.update(camera, null, true, 0.01);
    camera.position.y += 2;
    view.update(camera, null, false, 0);
    await vi.advanceTimersByTimeAsync(500);
    expect(read).toHaveBeenCalledTimes(3);
    view.update(camera, null, true, 0);
    await vi.advanceTimersByTimeAsync(500);
    expect(read.mock.calls.at(-1)?.[0]).not.toEqual(read.mock.calls[2][0]);
    view.dispose();
  });

  it('reuses the index on renderer fallback and propagates empty and repopulated views', async () => {
    const { view, camera, read, open, render, renderError, failure, disconnect } = setup();
    const page = new File(['visible'], 'page.ply');
    read.mockResolvedValueOnce(page).mockResolvedValueOnce(null).mockResolvedValue(page);
    const lost = new Error('GPU device lost');
    render.mockRejectedValueOnce(lost);
    view.update(camera, null, true, 0);
    await vi.advanceTimersByTimeAsync(0);
    expect(renderError).toHaveBeenCalledExactlyOnceWith(lost);
    const fallback = vi.fn<(page: File | null) => Promise<void>>().mockResolvedValue(undefined);
    view.connect(fallback, renderError);
    disconnect();
    await vi.advanceTimersByTimeAsync(0);
    camera.position.x = 50;
    view.update(camera, null, true, 0);
    await vi.advanceTimersByTimeAsync(300);
    camera.position.x = 0;
    view.update(camera, null, true, 0);
    await vi.advanceTimersByTimeAsync(300);
    expect(fallback.mock.calls).toEqual([[page], [null], [page]]);
    expect(open).toHaveBeenCalledTimes(1);
    expect(failure).not.toHaveBeenCalled();
    view.dispose();
  });

  it('cancels a stale source without publishing late failures or previews to its replacement', async () => {
    const { view, camera, read, open, render, dispose, failure } = setup();
    const index = Promise.withResolvers<File | null>();
    read.mockReturnValue(index.promise);
    view.update(camera, null, true, 0);
    view.dispose();
    open.mock.calls[0][1](new File(['old'], 'old.ply'));
    index.reject(new DOMException('Stopped', 'AbortError'));
    await vi.advanceTimersByTimeAsync(0);
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(render).not.toHaveBeenCalled();
    expect(failure).not.toHaveBeenCalled();
  });

  it('surfaces a source failure even after a preview without assuming the renderer failed', async () => {
    const { view, camera, read, open, renderError, dispose, failure } = setup();
    const broken = new Error('Truncated Gaussian data');
    read.mockRejectedValue(broken);
    view.update(camera, null, true, 0);
    open.mock.calls[0][1](new File(['preview'], 'page.ply'));
    await vi.advanceTimersByTimeAsync(0);
    expect(failure).toHaveBeenCalledExactlyOnceWith(view.file, broken);
    expect(renderError).not.toHaveBeenCalled();
    expect(dispose).toHaveBeenCalledTimes(1);
  });
});
