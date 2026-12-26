import { useCallback, useRef, useSyncExternalStore } from 'react';
import { useAuth } from '../context/AuthContext';
import { useQueryStore, type Entry } from '../context/DataContext';
import { todoSpan } from '../lib/dashboard';
import { sameReason } from '../lib/loadFailure';
import { useActivity, useMissingSubmissions, usePlannerItems } from './useCanvasData';

/**
 * What a dashboard card does about its own failure. `all`: everything failed for one reason, said once at the top, so it
 * says nothing. `waiting`: so far everything did, and the rest is still loading, so it goes on as if loading. Null: it says so itself.
 */
export type Failing = 'all' | 'waiting' | null;

type State = Pick<Entry, 'loading' | 'error'>;
const LOADING: State = { loading: true };

/** Whether all that the dashboard asks for fails for one reason, and one way to ask for all of it again. Token mode only. */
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
  // Asking again keeps the message, with its button busy, until something arrives.
  const said = useRef<Error>();
  if (!alike) said.current = undefined;
  else if (!loading) said.current = errors[0];

  const retry = () => {
    for (const query of [items, missing, stream, summary]) query.refetch();
    store.refreshMatching((key) => keys.split(' ').includes(key));
  };
  return { failing: said.current ? 'all' : alike && errors.length > 0 ? 'waiting' : null, error: said.current, busy: loading, retry };
}
