import { describe, expect, it, vi } from 'vitest';
import { createFrustumDecodeQueue } from './frustumDecodeQueue';

describe('frustum decode scheduling', () => {
  it('bounds active work and dispatches selection before speculative work', async () => {
    const queue = createFrustumDecodeQueue(1);
    let finish!: (value: ImageBitmap | null) => void;
    const first = queue.run('first', 'visible', () => new Promise(resolve => { finish = resolve; }));
    const order: string[] = [];
    const background = queue.run('background', 'prefetch', async () => { order.push('background'); return null; });
    const selection = queue.run('selection', 'selected', async () => { order.push('selection'); return null; });
    await Promise.resolve();
    expect(queue.getStats()).toMatchObject({ active: 1, queued: 2 });
    finish(null);
    await Promise.all([first, background, selection]);
    expect(order).toEqual(['selection', 'background']);
  });

  it('pauses only speculation, and lets selected demand promote a queued decode', async () => {
    const queue = createFrustumDecodeQueue(1);
    queue.pause();
    const start = vi.fn(async () => null);
    const selected = queue.run('same', 'prefetch', start);
    const background = queue.run('other', 'prefetch', async () => null);
    await Promise.resolve();
    expect(start).not.toHaveBeenCalled();
    queue.promote('same', 'selected');
    await selected;
    expect(start).toHaveBeenCalledOnce();
    expect(queue.getStats().queued).toBe(1);
    queue.resume();
    await background;
  });

  it('settles all queued matches without interrupting a running decode of the same key', async () => {
    const queue = createFrustumDecodeQueue(1);
    const decode = Promise.withResolvers<ImageBitmap>();
    const active = queue.run('same', 'visible', () => decode.promise);
    await Promise.resolve();
    queue.pause();

    const start = vi.fn(async () => null);
    const order: string[] = [];
    const first = queue.run('same', 'selected', start);
    const second = queue.run('same', 'visible', start);
    const visible = queue.run('visible', 'visible', async () => { order.push('visible'); return null; });
    const background = queue.run('background', 'prefetch', async () => { order.push('background'); return null; });
    const promoted = queue.run('promoted', 'prefetch', async () => { order.push('promoted'); return null; });
    const last = queue.run('same', 'prefetch', start);

    queue.cancel('same');
    expect(queue.getStats()).toMatchObject({ active: 1, queued: 3, paused: true });
    await expect(Promise.all([first, second, last])).resolves.toEqual([null, null, null]);
    queue.promote('promoted', 'selected');
    expect(order).toEqual([]);

    const bitmap = { width: 1, height: 1, close: vi.fn() };
    decode.resolve(bitmap);
    await expect(active).resolves.toBe(bitmap);
    await Promise.all([promoted, visible]);
    expect(order).toEqual(['promoted', 'visible']);
    expect(queue.getStats().queued).toBe(1);
    queue.resume();
    await background;
    expect(order).toEqual(['promoted', 'visible', 'background']);
    expect(start).not.toHaveBeenCalled();
  });

  it('cancels thousands of interleaved duplicates without repeatedly shifting the queue tail', async () => {
    const queue = createFrustumDecodeQueue(1);
    const start = vi.fn(async () => null);
    const cancelled: Promise<ImageBitmap | null>[] = [];
    const order: number[] = [];
    const expected = Array.from({ length: 2048 }, (_, index) => index);
    const survivors = expected.map(index => {
      const job = queue.run(String(index), 'visible', async () => { order.push(index); return null; });
      cancelled.push(queue.run('duplicate', 'visible', start));
      return job;
    });

    // Count elements shifted by splice only during synchronous cancellation, not dispatch.
    const pending = queue.getStats().queued;
    let shifted = 0;
    const splice = Array.prototype.splice;
    const spy = vi.spyOn(Array.prototype, 'splice').mockImplementation(function (this: unknown[], ...args: [number, number?, ...unknown[]]) {
      const before = this.length;
      const removed: unknown[] = Reflect.apply(splice, this, args);
      if (this.length !== before) shifted += before - args[0] - removed.length;
      return removed;
    });
    try {
      queue.cancel('duplicate');
    } finally {
      spy.mockRestore();
    }
    expect(shifted).toBeLessThanOrEqual(pending);
    expect(queue.getStats().queued).toBe(survivors.length - 1);
    await expect(Promise.all(cancelled)).resolves.toEqual(expected.map(() => null));
    await Promise.all(survivors);
    expect(order).toEqual(expected);
    expect(start).not.toHaveBeenCalled();
  });

  it('settles queued work on clear and releases a slot after decode failure', async () => {
    const queue = createFrustumDecodeQueue(1);
    queue.pause();
    const oldStart = vi.fn(async () => null);
    const stale = queue.run('old', 'prefetch', oldStart);
    queue.clear();
    await expect(stale).resolves.toBeNull();
    expect(oldStart).not.toHaveBeenCalled();
    await expect(queue.run('bad', 'visible', () => { throw new Error('decode'); })).resolves.toBeNull();
    await expect(queue.run('new', 'visible', async () => null)).resolves.toBeNull();
  });
});
