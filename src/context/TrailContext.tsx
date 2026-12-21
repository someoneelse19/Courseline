import { createContext, useContext, useEffect, useState, type MouseEvent, type ReactNode } from 'react';
import { useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { advance, loadTrail, placeName, saveTrail, type Trail } from '../lib/trail';

const TrailContext = createContext<Trail | null>(null);

/** Follows the screens visited in this tab (lib/trail.ts), for the back links. */
export function TrailProvider({ children }: { children: ReactNode }) {
  const { key, pathname, search } = useLocation();
  const type = useNavigationType();
  const step = { key, path: pathname + search };
  const [trail, setTrail] = useState(() => advance(loadTrail(), step, 'POP'));
  // Worked out while rendering, so a screen's back link is right the first time it shows.
  const next = advance(trail, step, type);
  if (next !== trail) setTrail(next);
  useEffect(() => saveTrail(next), [next]);
  return <TrailContext.Provider value={next}>{children}</TrailContext.Provider>;
}

/**
 * Where Back goes: the screen the student came from, the same step as the browser's back button. `fallback` is for a
 * screen opened directly (a link from outside, a new tab), where there is nothing to go back to. `label` is null when
 * that is `fallback` itself, which the caller has a name for. Put `to` and `onClick` on a <Link>: a plain click goes
 * back in history, and opening it in a new tab still works.
 */
export function useBack(fallback: string): { to: string; label: string | null; onClick?: (e: MouseEvent) => void } {
  const trail = useContext(TrailContext);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const before = trail?.steps[trail.at - 1]?.path;
  if (!before) return { to: fallback, label: null };
  return {
    to: before,
    label: before === fallback ? null : placeName(before, pathname),
    onClick: (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      navigate(-1);
    },
  };
}
