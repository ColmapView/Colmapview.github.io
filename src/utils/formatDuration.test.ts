import { describe, expect, it } from 'vitest';
import {
  createStageTimer,
  estimateRemainingMs,
  formatDurationMs,
  formatLiveElapsedMs,
  formatStageTimings,
} from './formatDuration';

describe('formatDuration utilities', () => {
  it('formats completed durations across sub-second, second, minute, and hour boundaries', () => {
    expect(formatDurationMs(-50)).toBe('0.0s');
    expect(formatDurationMs(Number.NaN)).toBe('0.0s');
    expect(formatDurationMs(0)).toBe('0.0s');
    expect(formatDurationMs(420)).toBe('0.4s');
    expect(formatDurationMs(9950)).toBe('10.0s');
    expect(formatDurationMs(59950)).toBe('1m 00s');
    expect(formatDurationMs(65000)).toBe('1m 05s');
    expect(formatDurationMs(3660000)).toBe('1h 01m');
  });

  it('formats live elapsed durations at 1s resolution', () => {
    expect(formatLiveElapsedMs(0)).toBe('0s');
    expect(formatLiveElapsedMs(14900)).toBe('14s');
    expect(formatLiveElapsedMs(65000)).toBe('1m 05s');
    expect(formatLiveElapsedMs(3660000)).toBe('1h 01m');
  });

  it('estimates remaining time only after enough progress and elapsed time', () => {
    expect(estimateRemainingMs(500, 20, 100)).toBeNull();
    expect(estimateRemainingMs(2000, 9, 100)).toBeNull();
    expect(estimateRemainingMs(2000, 100, 100)).toBeNull();
    expect(estimateRemainingMs(2000, 20, 100)).toBe(8000);
  });

  it('accumulates re-entered stages, preserves first-seen order, and filters stages under 50ms', () => {
    let clock = 100;
    const timer = createStageTimer(() => clock);
    timer.enter('Detect');
    clock = 1300;
    timer.enter('Match');
    clock = 1330; // 30ms -> filtered out
    timer.enter('Solve');
    clock = 3330;
    timer.enter('Detect'); // re-enter Detect -> 1200 + 800 = 2000ms
    clock = 4130;
    const summary = timer.finish();

    expect(summary.totalMs).toBe(4030);
    expect(summary.stages).toEqual([
      { label: 'Detect', durationMs: 2000 },
      { label: 'Solve', durationMs: 2000 },
    ]);
    expect(formatStageTimings(summary.stages)).toBe('Detect 2.0s · Solve 2.0s');
  });
});
