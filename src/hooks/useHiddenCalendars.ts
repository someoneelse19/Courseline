import { useSyncExternalStore } from 'react';
import { hiddenCalendars, onHiddenCalendars, setHiddenCalendars } from '../lib/calendarFilter';

/** The calendars the student has hidden (lib/calendarFilter.ts), and how to change them. */
export function useHiddenCalendars(): [ReadonlySet<string>, (next: Iterable<string>) => void] {
  return [useSyncExternalStore(onHiddenCalendars, hiddenCalendars), setHiddenCalendars];
}
