import { useEffect, useRef, useState } from 'react';
import { CanvasApiError } from '../api/client';

/** The least time between the end of one try and the next one made by itself; after Canvas's rate limit, a minute. */
const GAP = 5_000;
const RATE_LIMIT_GAP = 60_000;

/**
 * Tries again by itself when the connection comes back or the app is looked at again after being hidden, one try at a
 * time. Where the connection still fails, once more: "online" often comes a moment before anything can be reached. After
 * that it waits for the next such moment, so it never goes round by itself. `paused` holds it back.
 */
export function useAutoRetry({ error, trying, paused, retry }: { error: Error | null; trying: boolean; paused: boolean; retry: () => void }) {
  // A new object each time, so that a second "look again" also counts when the first one is still waiting.
  const [owed, setOwed] = useState({ tries: 0 });
  const endedAt = useRef(0);
  const kind = error instanceof CanvasApiError ? error.kind : null;

  useEffect(() => {
    const again = () => setOwed({ tries: 2 });
    const seen = () => document.visibilityState === 'visible' && again();
    window.addEventListener('online', again);
    document.addEventListener('visibilitychange', seen);
    return () => {
      window.removeEventListener('online', again);
      document.removeEventListener('visibilitychange', seen);
    };
  }, []);

  useEffect(() => {
    if (!trying) endedAt.current = Date.now();
  }, [trying]);

  useEffect(() => {
    if (trying || paused || !owed.tries || (owed.tries === 1 && kind !== 'network')) return;
    const at = endedAt.current + (kind === 'rate_limit' ? RATE_LIMIT_GAP : GAP);
    const timer = setTimeout(() => {
      if (document.visibilityState === 'hidden') return; // when it is looked at again
      setOwed({ tries: owed.tries - 1 });
      retry();
    }, Math.max(0, at - Date.now()));
    return () => clearTimeout(timer);
  }, [owed, trying, paused, kind, retry]);
}
