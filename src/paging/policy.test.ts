import { afterEach, expect, it, vi } from 'vitest';
import { sceneBudget } from './policy';

afterEach(() => { vi.unstubAllGlobals(); });

it('recognizes a touch-only iPad with a desktop UA, not a desktop with a secondary touch display', () => {
  vi.stubGlobal('navigator', { userAgent: 'iPad' });
  const mobile = sceneBudget();
  vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15)', maxTouchPoints: 5 });
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  expect(sceneBudget()).toEqual(mobile);
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(pointer: coarse)' }));
  expect(sceneBudget().splatLimit).toBeGreaterThan(mobile.splatLimit);
});

it('keeps mobile and low-memory devices below desktop budgets, even with many reported cores', () => {
  vi.stubGlobal('navigator', { userAgent: 'Android Mobile', deviceMemory: 8, hardwareConcurrency: 16 });
  const mobile = sceneBudget();
  vi.stubGlobal('navigator', { deviceMemory: 2, hardwareConcurrency: 32 });
  expect(sceneBudget()).toEqual(mobile);
  vi.stubGlobal('navigator', {});
  const unknown = sceneBudget();
  vi.stubGlobal('navigator', { deviceMemory: 8, hardwareConcurrency: 16 });
  const workstation = sceneBudget();
  for (const key of ['pointLimit', 'splatLimit', 'cacheBytes'] as const) {
    expect(mobile[key]).toBeGreaterThan(0);
    expect(mobile[key]).toBeLessThan(unknown[key]);
    expect(unknown[key]).toBeLessThan(workstation[key]);
  }
  vi.stubGlobal('navigator', { deviceMemory: 1024, hardwareConcurrency: 1024 });
  expect(sceneBudget()).toEqual(workstation);
});
