import { useEffect, useRef, useState } from 'react';

export function formatElapsedSec(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  if (safe >= 60) {
    const mins = Math.floor(safe / 60);
    const secs = Math.floor(safe % 60);
    return `${mins}m ${String(secs).padStart(2, '0')}s`;
  }
  return `${safe.toFixed(1)}s`;
}

/**
 * Tracks real wall-clock elapsed seconds while `active` is true,
 * and remembers the exact `lastDuration` when the operation finishes.
 */
export function useElapsedTimer(active: boolean) {
  const startRef = useRef<number | null>(null);
  const [elapsed, setElapsed] = useState<number>(0);
  const [lastDuration, setLastDuration] = useState<number | null>(null);

  useEffect(() => {
    if (active) {
      const startedAt = Date.now();
      startRef.current = startedAt;
      setElapsed(0);

      const id = window.setInterval(() => {
        if (startRef.current !== null) {
          setElapsed((Date.now() - startRef.current) / 1000);
        }
      }, 100);

      return () => {
        window.clearInterval(id);
      };
    }

    if (startRef.current !== null) {
      const finalSec = (Date.now() - startRef.current) / 1000;
      startRef.current = null;
      setElapsed(finalSec);
      setLastDuration(finalSec);
    }
    return undefined;
  }, [active]);

  return {
    elapsed,
    lastDuration,
    label: formatElapsedSec(elapsed),
    lastLabel: lastDuration !== null ? formatElapsedSec(lastDuration) : '',
  };
}
