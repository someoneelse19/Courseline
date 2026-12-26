import { useState } from 'react';

// How the student last had the phone calendar: kept on this device, and in the settings file (lib/settingsTransfer.ts).
// Whether submitted work shows is the desktop calendar's too.

export const MONTH_MODES = ['compact', 'details', 'list'] as const;
export type MonthMode = (typeof MONTH_MODES)[number];
export const DAY_MODES = ['single', 'multi', 'list'] as const;
export type DayMode = (typeof DAY_MODES)[number];

export interface CalendarOptions {
  month: MonthMode;
  day: DayMode;
  /** Whether work already handed in shows. */
  done: boolean;
}

export const OPTIONS_KEY = 'courseline.calendar.phone';
const USUAL: CalendarOptions = { month: 'details', day: 'single', done: true };

/** What was saved, with the usual in place of a view there no longer is. */
export function loadOptions(): CalendarOptions {
  try {
    const saved = JSON.parse(localStorage.getItem(OPTIONS_KEY) ?? '{}') as Partial<CalendarOptions>;
    return {
      month: MONTH_MODES.includes(saved.month!) ? saved.month! : USUAL.month,
      day: DAY_MODES.includes(saved.day!) ? saved.day! : USUAL.day,
      done: saved.done !== false,
    };
  } catch {
    return USUAL;
  }
}

export function saveOptions(options: CalendarOptions): void {
  try {
    localStorage.setItem(OPTIONS_KEY, JSON.stringify(options));
  } catch {
    /* storage unavailable */
  }
}

/** Whether work handed in shows, on the desktop calendar; the same choice as the phone's. */
export function useShowDone(): [boolean, (show: boolean) => void] {
  const [done, setDone] = useState(() => loadOptions().done);
  const change = (next: boolean) => {
    saveOptions({ ...loadOptions(), done: next });
    setDone(next);
  };
  return [done, change];
}
