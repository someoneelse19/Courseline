// Dialogs that do not go by themselves when their page is left. Not in TrailContext, which says when: the components would
// then import each other in a circle.
import { useEffect, useRef } from 'react';

const waiting = new Set<() => void>();

/** The page was left. They hear it a moment later: a React root cannot go while React is drawing another. */
export const pageLeft = () => {
  for (const close of waiting) queueMicrotask(() => waiting.has(close) && close());
};

/**
 * Calls `close` when the page is left: at once when going back, before the other screen has loaded, and at every other
 * change of address or signing out (TrailProvider). Returns what to call when that no longer matters.
 */
export function onPageLeft(close: () => void): () => void {
  if (!waiting.size) window.addEventListener('popstate', pageLeft);
  waiting.add(close);
  return () => {
    waiting.delete(close);
    if (!waiting.size) window.removeEventListener('popstate', pageLeft);
  };
}

/**
 * Calls `close` when the student goes back, for a dialog of the app's own parts (the header, "Leave Courseline?") and for
 * a sheet or a list a page draws: that goes with its page, but Back may stay within it (from a day to its month). Only
 * going back counts: nothing under a dialog can be pressed, and a page or a redirect may still be writing its own address.
 */
export function useWentBack(close: () => void) {
  const latest = useRef(close);
  latest.current = close;
  useEffect(() => {
    const went = () => latest.current();
    window.addEventListener('popstate', went);
    return () => window.removeEventListener('popstate', went);
  }, []);
}
