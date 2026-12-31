import { useCallback, useEffect, useRef, useState } from 'react';
import { formatDuration, getRunningTimer, startTimer, stopTimer } from '../lib/db';

export function useTimeTracker(issueId: string, userId: string) {
  const [running, setRunning] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [loading, setLoading] = useState(false);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopTick = () => {
    if (tickRef.current) { clearInterval(tickRef.current); tickRef.current = null; }
  };

  const startTick = (from: Date) => {
    stopTick();
    const update = () => setElapsed(Math.max(0, Math.round((Date.now() - from.getTime()) / 1000)));
    update();
    tickRef.current = setInterval(update, 1000);
  };

  useEffect(() => {
    let active = true;
    getRunningTimer(issueId, userId).then((entry) => {
      if (active && entry) {
        setRunning(true);
        startTick(new Date(entry.started_at));
      }
    }).catch(console.error);
    return () => { active = false; stopTick(); };
  }, [issueId, userId]);

  const start = useCallback(async () => {
    setLoading(true);
    const entry = await startTimer(issueId, userId);
    if (entry) {
      setRunning(true);
      startTick(new Date(entry.started_at));
    }
    setLoading(false);
  }, [issueId, userId]);

  const stop = useCallback(async () => {
    setLoading(true);
    stopTick();
    await stopTimer(issueId, userId);
    setRunning(false);
    setElapsed(0);
    setLoading(false);
  }, [issueId, userId]);

  return { running, elapsedFormatted: formatDuration(elapsed), loading, start, stop };
}
