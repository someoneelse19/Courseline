import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type Dispatch, type MouseEvent, type ReactNode, type SetStateAction } from 'react';
import { useLocation, useNavigate, useNavigationType, type NavigateFunction } from 'react-router-dom';
import { onPageLeft, pageLeft } from '../lib/pageLeft';
import { advance, loadTrail, placeName, resume, saveTrail, type Trail } from '../lib/trail';

interface TrailValue {
  trail: Trail;
  /** What useKept keeps, by the history entry's key and its name. Gone with the provider, so at signing out too. */
  kept: Map<string, unknown>;
}
const TrailContext = createContext<TrailValue | null>(null);

/** Follows the screens visited in this tab (lib/trail.ts), for the back links. */
export function TrailProvider({ children }: { children: ReactNode }) {
  const { key, pathname, search } = useLocation();
  const type = useNavigationType();
  const step = { key, path: pathname + search };
  const [trail, setTrail] = useState(() => resume(loadTrail(), step));
  // Worked out while rendering, so a screen's back link is right the first time it shows.
  const next = advance(trail, step, type);
  if (next !== trail) setTrail(next);
  useEffect(() => saveTrail(next), [next]);
  useEffect(() => pageLeft, [key]); // a question belongs to the screen that asked it
  const kept = useRef(new Map<string, unknown>()).current;
  const value = useMemo(() => ({ trail: next, kept }), [next, kept]);
  return <TrailContext.Provider value={value}>{children}</TrailContext.Provider>;
}

/** How long the browser may take to go back before it is taken to have nowhere to go, in ms. */
const STUCK = 400;

/**
 * `n` entries back in the browser's history, to `path`. After the home-screen app was closed and opened again, the trail
 * still has the screens from before but the browser's history does not: going back then does nothing, and `path` opens
 * in this screen's place instead.
 */
function stepBack(navigate: NavigateFunction, n: number, path: string): void {
  const open = () => void navigate(path, { replace: true });
  // React Router numbers the app's own entries, from 0. Never go back past the first: that would leave the app.
  const own = (window.history.state as { idx?: number } | null)?.idx;
  if (typeof own === 'number' && own < n) return open();
  // It moved, or the student opened something else meanwhile: then that stays.
  const settled = onPageLeft(() => {
    clearTimeout(timer);
    settled();
  });
  const timer = setTimeout(() => {
    settled();
    open();
  }, STUCK);
  void navigate(-n);
}

const plain = (e: MouseEvent) => !(e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey);

/**
 * Where Back goes: the screen the student came from, the same step as the browser's back button. `fallback` is for a
 * screen opened directly (a link from outside, a new tab), where there is nothing to go back to. `label` is null when
 * that is `fallback` itself, which the caller has a name for. Put `to` and `onClick` on a <Link>: a plain click goes
 * back in history, and opening it in a new tab still works.
 */
export function useBack(fallback: string): { to: string; label: string | null; onClick?: (e: MouseEvent) => void } {
  const trail = useContext(TrailContext)?.trail;
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  // Steps within the same address (a file opened over it, a part of the page) are passed over.
  let at = (trail?.at ?? 0) - 1;
  while (at >= 0 && trail!.steps[at].path === pathname + search) at--;
  if (!trail || at < 0) return { to: fallback, label: null };
  const before = trail.steps[at].path;
  const n = trail.at - at;
  return {
    to: before,
    label: before === fallback ? null : placeName(before, pathname),
    onClick: (e) => {
      if (!plain(e)) return;
      e.preventDefault();
      stepBack(navigate, n, before);
    },
  };
}

/**
 * Leaves a screen that is finished with (a conversation archived, a post deleted) for `path`: a step back when the
 * student came from there, else in this screen's place, so Back does not return to it.
 */
export function useLeaveTo(): (path: string) => void {
  const trail = useContext(TrailContext)?.trail;
  const navigate = useNavigate();
  const before = trail?.steps[trail.at - 1]?.path;
  return useCallback((path) => (before === path ? stepBack(navigate, 1, path) : navigate(path, { replace: true })), [before, navigate]);
}

/**
 * For a link one level up (the folder this one is in): a step back when the student came from there, so going in and
 * out of folders does not pile up screens to go back through. Put it on the <Link>.
 */
export function useUp(to: string | null): (e: MouseEvent) => void {
  const trail = useContext(TrailContext)?.trail;
  const navigate = useNavigate();
  const before = trail?.steps[trail.at - 1]?.path;
  return (e) => {
    if (to === null || before !== to || !plain(e)) return;
    e.preventDefault();
    stepBack(navigate, 1, to);
  };
}

/**
 * useState for how a screen is set: its tab, its filter, what is searched for. Going back (or forward) to the screen
 * finds it as it was; arriving anew starts from `initial`. `name` tells the screen's own apart.
 */
export function useKept<T>(name: string, initial: T): [T, Dispatch<SetStateAction<T>>] {
  const kept = useContext(TrailContext)?.kept;
  const { key, pathname } = useLocation();
  const type = useNavigationType();
  const id = `${key} ${pathname} ${name}`;
  const [value, setValue] = useState<T>(() => (type === 'POP' && kept?.has(id) ? (kept.get(id) as T) : initial));
  useEffect(() => void kept?.set(id, value), [kept, id, value]);
  return [value, setValue];
}
