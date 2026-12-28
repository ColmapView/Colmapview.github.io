export interface StageTiming {
  readonly label: string;
  readonly durationMs: number;
}

export interface JobTimingSummary {
  readonly totalMs: number;
  readonly stages: readonly StageTiming[];
}

export interface StageTimer {
  enter: (label: string) => void;
  finish: () => JobTimingSummary;
}

const MIN_VISIBLE_STAGE_MS = 50;

function sanitizeMs(ms: number): number {
  return Number.isFinite(ms) && ms > 0 ? ms : 0;
}

/** Format a completed duration (e.g. `0.4s`, `12.3s`, `2m 15s`, `1h 05m`). */
export function formatDurationMs(ms: number): string {
  const safe = sanitizeMs(ms);
  const roundedTenths = Math.round(safe / 100);
  if (roundedTenths < 600) {
    return `${(roundedTenths / 10).toFixed(1)}s`;
  }
  const totalSeconds = Math.round(safe / 1000);
  if (totalSeconds < 3600) {
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${minutes}m ${String(seconds).padStart(2, '0')}s`;
  }
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  return `${hours}h ${String(minutes).padStart(2, '0')}m`;
}

/** Format a ticking live elapsed time at 1s resolution to avoid sub-second jitter. */
export function formatLiveElapsedMs(ms: number): string {
  const totalSeconds = Math.floor(sanitizeMs(ms) / 1000);
  if (totalSeconds < 60) {
    return `${totalSeconds}s`;
  }
  if (totalSeconds < 3600) {
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${minutes}m ${String(seconds).padStart(2, '0')}s`;
  }
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  return `${hours}h ${String(minutes).padStart(2, '0')}m`;
}

/** Linearly estimate remaining time once enough progress and elapsed time exist. */
export function estimateRemainingMs(
  elapsedMs: number,
  completed: number,
  total: number,
): number | null {
  if (
    !Number.isFinite(elapsedMs)
    || !Number.isFinite(completed)
    || !Number.isFinite(total)
    || elapsedMs < 1000
    || completed < 10
    || total <= completed
  ) {
    return null;
  }
  return Math.max(0, (elapsedMs / completed) * (total - completed));
}

/** Format a compact single-line breakdown of stages lasting at least 50 ms. */
export function formatStageTimings(stages: readonly StageTiming[]): string {
  return stages
    .filter((stage) => Number.isFinite(stage.durationMs) && stage.durationMs >= MIN_VISIBLE_STAGE_MS)
    .map((stage) => `${stage.label} ${formatDurationMs(stage.durationMs)}`)
    .join(' · ');
}

function defaultNow(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

/** Track cumulative wall time per named stage in first-seen order. */
export function createStageTimer(now: () => number = defaultNow): StageTimer {
  const startedAt = now();
  const totals = new Map<string, number>();
  let activeLabel: string | null = null;
  let activeStartedAt = startedAt;

  const closeActive = (timestamp: number) => {
    if (activeLabel === null) return;
    const delta = Math.max(0, timestamp - activeStartedAt);
    totals.set(activeLabel, (totals.get(activeLabel) ?? 0) + delta);
    activeLabel = null;
  };

  return {
    enter(label: string) {
      if (label === activeLabel) return;
      const timestamp = now();
      closeActive(timestamp);
      activeLabel = label;
      activeStartedAt = timestamp;
    },
    finish(): JobTimingSummary {
      const timestamp = now();
      closeActive(timestamp);
      const stages: StageTiming[] = [];
      for (const [label, durationMs] of totals) {
        if (durationMs >= MIN_VISIBLE_STAGE_MS) {
          stages.push({ label, durationMs });
        }
      }
      return {
        totalMs: Math.max(0, timestamp - startedAt),
        stages,
      };
    },
  };
}
