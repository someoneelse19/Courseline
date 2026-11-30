import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useLeave } from '../context/LeaveContext';
import { borderlessUrl, openCanvasTab } from '../lib/canvasTab';

/**
 * Opens a Canvas page (a quiz, an external tool) in a new tab; `blocked` when the browser stopped the tab. It asks
 * first (context/LeaveContext.tsx) unless `clear`: the control itself says it opens a new tab (a ToolCard).
 */
export function useCanvasTab() {
  const { baseUrl } = useAuth();
  const { leave } = useLeave();
  const [blocked, setBlocked] = useState(false);
  const go = (url: string) => setBlocked(!openCanvasTab(url, baseUrl ?? undefined));
  return {
    open: (url: string, opts?: { clear?: boolean }) => {
      if (opts?.clear) return go(url);
      let target: string;
      try {
        target = borderlessUrl(url, baseUrl ?? undefined);
      } catch {
        return go(url);
      }
      leave(target, () => go(url));
    },
    blocked,
  };
}
