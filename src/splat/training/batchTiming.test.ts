import { expect, it } from 'vitest';
import { createBatchSizer } from './batchTiming';

it('uses the retired batch’s own GPU cost despite lookahead, slow maps and a single stall', () => {
  const next = createBatchSizer(50);
  let size = 1;
  for (const retired of [1, 4, 4, 16, 30]) size = next(retired, 250, retired * 4);
  expect(size * 4).toBeGreaterThanOrEqual(115);
  expect(size * 4).toBeLessThanOrEqual(130);
  const reduced = next(size, 1500, 1500);
  expect(reduced).toBeGreaterThanOrEqual(size / 2);
  expect(next(size, 140, size * 4)).toBe(size);
});

it('keeps two interactive batches within a preview interval despite paired map callbacks', () => {
  const next = createBatchSizer(50, true);
  let size = 1;
  for (const interval of [150, 0, 150, 0]) size = next(size, interval, size * 4);
  const queuedMs = 2 * size * 4;
  expect(queuedMs).toBeGreaterThanOrEqual(40);
  expect(queuedMs).toBeLessThanOrEqual(56);
});

it('respects streamed photo slots and backs off to one step on sustained slow GPU work', () => {
  const next = createBatchSizer(8);
  let size = 1;
  for (let i = 0; i < 4; i++) size = next(size, 80, size);
  expect(size).toBe(8);
  for (let i = 0; i < 4; i++) size = next(size, size * 300, size * 300);
  expect(size).toBe(1);
});

it.each([false, true])('amortizes delayed readbacks with missing or invalid timestamps (interactive: %s)', interactive => {
  const next = createBatchSizer(50, interactive);
  let size = 1;
  for (const gpuMs of [undefined, 0, -2, NaN, Infinity, 1e9, 0, undefined]) {
    const target = next(size, 123 + 4 * size, gpuMs);
    expect(target).toBeLessThanOrEqual(2 * size);
    size = target;
  }
  expect(size).toBeGreaterThan(8);
});

it('does not mistake paired map callbacks for a fast GPU without timestamps', () => {
  const next = createBatchSizer(50);
  for (let i = 0; i < 4; i++) {
    next(1, 500);
    expect(next(1, 0)).toBe(1);
  }
});

it('uses tighter wall targets and 2x growth cap on mobile', () => {
  const next = createBatchSizer(8, false, true);
  expect(next(1, 15, undefined)).toBe(2);
  expect(next(2, 15, 2)).toBe(4);
  expect(next(1, 200, undefined)).toBe(2);
});
