import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useAuth } from '../context/AuthContext';
import { useQueryStore, type Entry } from '../context/DataContext';
import { todoSpan } from '../lib/dashboard';
import { sameReason } from '../lib/loadFailure';
import { useActivity, useMissingSubmissions, usePlannerItems } from './useCanvasData';

/**
 * What a dashboard card does about its own failure. `all`: everything that answered failed for one reason, said once at
 * the top, so it says nothing. `waiting`: so far everything did, and the rest is still loading, so it goes on as if loading, for PATIENCE at most.
 * Null: it says so itself.
 */
export type Failing = 'all' | 'waiting' | null;

type State = Pick<Entry, 'loading' | 'error'>;
const LOADING: State = { loading: true };
/** How long (ms) after the first failure a request that does not answer holds back the message. */
const PATIENCE = 3000;

/** Whether all that the dashboard asks for fails for one reason, and one way to ask again for what failed. Token mode only. */
export function useDashboardFailure(courseIds: number[]): { failing: Failing; error?: Error; busy: boolean; retry: () => void } {
  const store = useQueryStore();
  const token = useAuth().source === 'token';
  const { start, end } = todoSpan(new Date());
  const items = usePlannerItems(start, end);
  const missing = useMissingSubmissions();
  const { stream, summary } = useActivity();

  // The courses' cards load these themselves (useAssignmentGroups); here they are only watched.
  const keys = courseIds.map((id) => `assignmentGroups:${id}`).join(' ');
  const subscribe = useCallback(
    (onChange: () => void) => {
      const ends = keys.split(' ').map((key) => store.subscribe(key, onChange));
      return () => ends.forEach((end) => end());
    },
    [store, keys],
  );
  const last = useRef<(Entry | undefined)[]>([]);
  const groups = useSyncExternalStore(subscribe, () => {
    const now = keys.split(' ').map((key) => store.get(key));
    if (now.length !== last.current.length || now.some((entry, i) => entry !== last.current[i])) last.current = now;
    return last.current;
  });

  const parts: State[] = [items, missing, stream, ...groups.map((g) => g ?? LOADING)];
  const errors = parts.flatMap((p) => p.error ?? []);
  const loading = parts.some((p) => !p.error && p.loading);
  // Nothing has arrived, and what failed did so for one reason.
  const alike = token && parts.every((p) => p.error || p.loading) && errors.every((e) => sameReason(e, errors[0]));
  // Asking again keeps the message until something arrives, with its button busy, for PATIENCE at most.
  const said = useRef<Error>();
  const [tired, setTired] = useState(false);
  const [asked, setAsked] = useState(0);
  if (!alike) said.current = undefined;
  else if (errors.length > 0 && (!loading || tired)) said.current = errors[0];

  const waiting = alike && loading && (errors.length > 0 || !!said.current);
  useEffect(() => {
    setTired(false);
    if (!waiting) return;
    const timer = setTimeout(() => setTired(true), PATIENCE);
    return () => clearTimeout(timer);
  }, [waiting, asked]);

  const retry = () => {
    setAsked((n) => n + 1);
    // Only what failed: what is still open goes on, or its answer would be dropped.
    for (const query of [items, missing, stream, summary]) if (query.error) query.refetch();
    store.refreshMatching((key) => keys.split(' ').includes(key) && !!store.get(key)?.error);
  };
  return { failing: said.current ? 'all' : waiting ? 'waiting' : null, error: said.current, busy: loading && !tired, retry };
}
