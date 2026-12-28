import { useEffect, useState } from 'react';

function readNow(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

/** Return live elapsed milliseconds for an active job, ticking every 500 ms. */
export function useElapsedMs(
  startedAt: number | undefined,
  active: boolean,
  frozenMs?: number,
): number | undefined {
  const [, setTick] = useState(0);

  useEffect(() => {
    if (frozenMs !== undefined || !active || startedAt === undefined) return;
    const id = window.setInterval(() => {
      setTick((value) => value + 1);
    }, 500);
    return () => window.clearInterval(id);
  }, [active, frozenMs, startedAt]);

  if (frozenMs !== undefined) return Math.max(0, frozenMs);
  if (!active || startedAt === undefined) return undefined;
  return Math.max(0, readNow() - startedAt);
}
