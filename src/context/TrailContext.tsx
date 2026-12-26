import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type Dispatch, type MouseEvent, type ReactNode, type SetStateAction } from 'react';
import { useLocation, useNavigate, useNavigationType, type NavigateFunction } from 'react-router-dom';
import { onPageLeft, pageLeft } from '../lib/pageLeft';
import { unsentOf, type Unsent } from '../lib/unsent';
import { advance, loadTrail, placeName, resume, saveTrail, type Trail } from '../lib/trail';

interface TrailValue {
  trail: Trail;
  /** What useKept keeps, by the history entry's key and its name. Gone with the provider, so at signing out too. */
  kept: Map<string, unknown>;
  /** What useUnsaved keeps, by what is written (lib/unsent.ts). */
  unsent: Unsent;
  /** The student's app is going: signed out, or another student's comes in its place. */
  gone: { current: boolean };
}
const TrailContext = createContext<TrailValue | null>(null);

/** Follows the screens visited in this tab (lib/trail.ts), for the back links. `owner`: whose app it is (draftOwner). */
export function TrailProvider({ owner = null, children }: { owner?: string | null; children: ReactNode }) {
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
  const [unsent] = useState(() => unsentOf(owner));
  const gone = useRef(false);
  // A layout effect: it ends before any effect of the screens does, which then know (useLeaving).
  useLayoutEffect(() => {
    gone.current = false;
    return () => void (gone.current = true);
  }, []);
  const value = useMemo(() => ({ trail: next, kept, unsent, gone }), [next, kept, unsent]);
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
 * back in history, and opening it in a new tab still works. `over`: screens shown beside `fallback`, one after another
 * (Messages' conversations); coming from one of those, Back goes past them all, to `fallback`.
 */
export function useBack(fallback: string, over?: (path: string) => boolean): { to: string; label: string | null; onClick?: (e: MouseEvent) => void } {
  const trail = useContext(TrailContext)?.trail;
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  // Steps within the same address (a file opened over it, a part of the page) are passed over.
  let at = (trail?.at ?? 0) - 1;
  while (at >= 0 && trail!.steps[at].path === pathname + search) at--;
  if (at >= 0 && over?.(trail!.steps[at].path)) {
    while (at >= 0 && over(trail!.steps[at].path)) at--;
    if (trail!.steps[at]?.path !== fallback) at = -1; // it was not opened from there: a link to it then
  }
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
 * For what opens once a request is done (the new discussion, the group just made): says whether the form that asked is
 * still on screen. If not, the student went elsewhere meanwhile and stays there.
 */
export function useOnScreen(): () => boolean {
  const shown = useRef(true);
  useEffect(() => {
    shown.current = true;
    return () => void (shown.current = false);
  }, []);
  return useCallback(() => shown.current, []);
}

/**
 * Leaves a screen that is finished with (a conversation archived, a post deleted) for `path`: a step back when the
 * student came from there, else in this screen's place, so Back does not return to it.
 * Does nothing when it was left already, before the request was done.
 */
export function useLeaveTo(): (path: string) => void {
  const trail = useContext(TrailContext)?.trail;
  const navigate = useNavigate();
  const onScreen = useOnScreen();
  const before = trail?.steps[trail.at - 1]?.path;
  return useCallback(
    (path) => {
      if (onScreen()) void (before === path ? stepBack(navigate, 1, path) : navigate(path, { replace: true }));
    },
    [before, navigate, onScreen],
  );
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

/** What is kept of what this student types here (lib/unsent.ts), for what has its own way of keeping it (a quiz). */
export const useUnsent = () => useContext(TrailContext)?.unsent;

interface Unsaved<T> {
  value: T;
  /** What the form started from when it was typed. */
  from: T;
  /** It was sent and that failed. */
  failed?: boolean;
}
/** Kept with the text, but nothing typed by themselves: who a reply answers and names, the tab a form is on, and what follows from its times. */
const ASIDE = ['minutes', 'to', 'picked', 'kind', 'toGroup', 'sign'];
const same = (a: unknown, b: unknown) => {
  const text = (v: unknown) => JSON.stringify(v, (key, x: unknown) => (ASIDE.includes(key) ? undefined : x));
  return text(a) === text(b);
};

/**
 * Runs `save` when this goes with its page or its section, for a field that has no Save. Not when the sign-in ends or
 * another student takes the tab over: what is half typed is then dropped.
 */
export function useLeaving(save: () => void): void {
  const gone = useContext(TrailContext)?.gone;
  const latest = useRef(save);
  latest.current = save;
  useEffect(() => () => void (!gone?.current && latest.current()), [gone]);
}

/** Whether something typed is kept for this `id` of useUnsaved, for a form that a button opens: it opens by itself then. */
export const useHasUnsaved = () => {
  const kept = useUnsent();
  return (id: string) => !!kept?.has(`unsaved ${id}`);
};

/** What useUnsaved gives, for a form whose fields its parent keeps. */
export type Typed<T extends object> = ReturnType<typeof useUnsaved<T>>;

/**
 * useState for a form's fields that outlives the form: left with something typed (Back, a swipe, a link), the same form
 * opens with it again. `id` says what is written, with its number, so that it never comes back in another one ("new …" for
 * what has none yet); null keeps nothing. In memory only (lib/unsent.ts): it also outlives a
 * sign-in that ends by itself, for the same student. Save it through `send`, and call `forget` when it is discarded. `back`: it came back, and with "changed", what the
 * form starts from (`now`) is no longer what it was then; `failed`: sending it had failed; `restart` drops it. Show both with <TypedBack>.
 */
export function useUnsaved<T extends object>(id: string | null, now: T) {
  const kept = useContext(TrailContext)?.unsent;
  // Both as they were when the form opened: a form never moves to another thing.
  const key = useRef(id && `unsaved ${id}`).current;
  const start = useRef(now).current;
  const [was] = useState(() => (key ? (kept?.get(key) as Unsaved<T> | undefined) : undefined));
  const from = useRef(was?.from ?? start);
  const latest = useRef(was?.value ?? start);
  const [value, setValue] = useState(latest.current);
  const [back, setBack] = useState(was ? (same(was.from, start) ? ('same' as const) : ('changed' as const)) : null);
  const show = (next: T) => {
    latest.current = next;
    setValue(next);
  };
  /** What is kept, when this form put it there: not what was typed in a newer one while this one was being saved. */
  const own = () => {
    const entry = key ? (kept?.get(key) as Unsaved<T> | undefined) : undefined;
    return entry?.value === latest.current ? entry : undefined;
  };
  const forget = () => void (own() && kept!.delete(key!));
  /** Runs what saves it. Another form does not start with it meanwhile, or it could be sent twice: only once that failed. */
  const send = async <R,>(run: () => Promise<R>): Promise<R> => {
    const entry = own();
    forget();
    try {
      return await run();
    } catch (e) {
      if (entry && !kept!.has(key!)) kept!.set(key!, { ...entry, failed: true });
      throw e;
    }
  };
  const change = (part: Partial<T>) => {
    show({ ...latest.current, ...part });
    if (!key) return;
    if (same(latest.current, start)) kept?.delete(key);
    else kept?.set(key, { value: latest.current, from: from.current });
  };
  const restart = () => {
    forget();
    from.current = start;
    show(start);
    setBack(null);
  };
  /** The fields as they are now, for what runs over several renders. */
  const latestValue = () => latest.current;
  return { value, now: latestValue, change, typed: !same(value, start), back, failed: !!was?.failed, restart, forget, send };
}
