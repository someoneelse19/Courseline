import type { Assignment, CalendarEvent, PlannerNote } from '../api/types';
import type { DayItems } from '../hooks/useCalendarRange';
import { isDone } from './assignmentState';
import { courseCalendar, eventCalendar, NOTES_CALENDAR } from './calendarFilter';
import { NEUTRAL_COURSE_COLOR } from './courseColor';

// Where things go on the calendar, with no React in it: which are bars across days, which line of a week each one
// takes, and how events at the same time share the width of a day.

interface Base {
  key: string;
  title: string;
  color: string;
  /** Its calendar (lib/calendarFilter.ts). */
  calendar: string;
  /** Local days ("YYYY-MM-DD") it shows on, in order. */
  days: string[];
  /** Drawn as a bar across its days: all day, or a day long and more. */
  bar: boolean;
  /** When it starts, or is due (ms); null for a note, which only has a day. */
  start: number | null;
  end: number | null;
}
export type CalItem = Base & ({ kind: 'event'; event: CalendarEvent } | { kind: 'work'; work: Assignment } | { kind: 'note'; note: PlannerNote });

const DAY = 24 * 60 * 60 * 1000;
const ms = (iso: string | null | undefined): number | null => (iso ? new Date(iso).getTime() : null);

/** Everything on the calendar as one list, without the hidden calendars and, unless `showDone`, the work handed in. */
export function calItems(items: DayItems, hidden: ReadonlySet<string> = new Set(), showDone = true): CalItem[] {
  const out = new Map<string, CalItem>();
  const add = (day: string, item: CalItem) => {
    if (hidden.has(item.calendar) || (!showDone && item.kind === 'work' && isDone(item.work))) return;
    const known = out.get(item.key);
    if (known) known.days.push(day);
    else out.set(item.key, item);
  };
  for (const [day, list] of items.events)
    for (const event of list) {
      const start = ms(event.start_at);
      const end = ms(event.end_at) ?? start;
      const bar = !!event.all_day || (start !== null && end !== null && end - start >= DAY);
      add(day, { key: `e${event.id}`, kind: 'event', event, title: event.title, color: items.eventColor(event), calendar: eventCalendar(event), days: [day], bar, start, end });
    }
  for (const [day, list] of items.assignments)
    for (const work of list) add(day, { key: `a${work.id}`, kind: 'work', work, title: work.name, color: items.colorOf(work.course_id), calendar: courseCalendar(work.course_id), days: [day], bar: false, start: ms(work.due_at), end: null });
  for (const [day, list] of items.notes)
    for (const note of list) add(day, { key: `n${note.id}`, kind: 'note', note, title: note.title, color: note.course_id != null ? items.colorOf(note.course_id) : NEUTRAL_COURSE_COLOR, calendar: NOTES_CALENDAR, days: [day], bar: false, start: null, end: null });
  for (const item of out.values()) item.days.sort();
  return [...out.values()];
}

const KIND = { event: 0, work: 1, note: 2 } as const;
/** The order within a day: bars, then by time (events before work due at the same time), then notes. */
export function byTime(a: CalItem, b: CalItem): number {
  return Number(b.bar) - Number(a.bar) || (a.start ?? Infinity) - (b.start ?? Infinity) || KIND[a.kind] - KIND[b.kind] || a.title.localeCompare(b.title);
}

export interface Placed {
  item: CalItem;
  /** The line it is on, from the top (0). */
  line: number;
  /** The first and last day of the week it covers (0 to 6). */
  from: number;
  to: number;
  /** Its first and last day are in this week (a bar has a round end there). */
  starts: boolean;
  ends: boolean;
  /** Its name takes two lines: this one and the next. */
  tall?: boolean;
}

/**
 * One week's items on lines, for days with room for `lines` of them: a bar keeps one line across its days, and the rest
 * fill the free lines of their day. A day with more than fit keeps its last line for "`more[i]` more". In a day with
 * lines to spare, a name that is `long` takes two, from the top down; no item gives up its place for it.
 */
export function weekLines(items: readonly CalItem[], week: readonly string[], lines: number, long: (item: CalItem) => boolean = () => false): { placed: Placed[]; more: number[] } {
  const taken: Set<number>[] = week.map(() => new Set());
  const all: Placed[] = [];
  const place = (item: CalItem, from: number, to: number) => {
    let line = 0;
    while (taken.slice(from, to + 1).some((day) => day.has(line))) line++;
    for (let i = from; i <= to; i++) taken[i].add(line);
    all.push({ item, line, from, to, starts: item.days[0] === week[from], ends: item.days[item.days.length - 1] === week[to] });
  };
  const columns = (item: CalItem) => week.flatMap((day, i) => (item.days.includes(day) ? [i] : []));
  const bars = items.filter((i) => i.bar).map((item) => ({ item, at: columns(item) })).filter((x) => x.at.length > 0);
  bars.sort((a, b) => a.at[0] - b.at[0] || b.at.length - a.at.length || byTime(a.item, b.item));
  for (const { item, at } of bars) place(item, at[0], at[at.length - 1]);
  // One that runs past midnight but is not a bar shows on the day it starts.
  const singles = items.filter((i) => !i.bar).sort(byTime);
  for (const item of singles) {
    const i = week.indexOf(item.days[0]);
    if (i >= 0) place(item, i, i);
  }

  const over = taken.map((day) => Math.max(-1, ...day) >= lines);
  const cut = (p: Placed) => p.line >= lines || (p.line === lines - 1 && over.slice(p.from, p.to + 1).some(Boolean));
  const more = week.map((_, i) => all.filter((p) => cut(p) && p.from <= i && i <= p.to).length);
  const placed = all.filter((p) => !cut(p));
  week.forEach((_, i) => {
    if (more[i]) return;
    const day = placed.filter((p) => p.from <= i && i <= p.to);
    const bars = new Set(day.filter((p) => p.item.bar).map((p) => p.line));
    const names = day.filter((p) => !p.item.bar).sort((a, b) => a.line - b.line);
    let spare = lines - bars.size - names.length;
    let line = 0;
    for (const p of names) {
      while (bars.has(line)) line++;
      p.line = line;
      p.tall = spare > 0 && line + 1 < lines && !bars.has(line + 1) && long(p.item);
      if (p.tall) spare--;
      line += p.tall ? 2 : 1;
    }
  });
  return { placed, more };
}

export interface Block {
  item: CalItem;
  /** Minutes from the day's midnight. */
  top: number;
  bottom: number;
  /** Its place among the `columns` side by side at that time. */
  column: number;
  columns: number;
}

/** An event shorter than this is drawn this long (minutes), so its name can be read. */
const SHORTEST = 25;

/** The timed events of one day for a time grid; those that overlap share the width. Bars, work and notes are not in it. */
export function dayBlocks(items: readonly CalItem[], day: string): Block[] {
  const [y, m, d] = day.split('-').map(Number);
  const from = new Date(y, m - 1, d).getTime();
  const to = new Date(y, m - 1, d + 1).getTime();
  // By the clock, not by hours passed: 10:00 is drawn at 10 also on the day the clocks change.
  const minutes = (at: number) => (at <= from ? 0 : at >= to ? 1440 : new Date(at).getHours() * 60 + new Date(at).getMinutes());
  const blocks = items
    .filter((i) => i.kind === 'event' && !i.bar && i.start !== null && i.days.includes(day))
    .map((item) => {
      const top = Math.min(minutes(item.start!), 1440 - SHORTEST);
      return { item, top, bottom: Math.min(1440, Math.max(minutes(item.end!), top + SHORTEST)), column: 0, columns: 1 };
    })
    .sort((a, b) => a.top - b.top || b.bottom - a.bottom || a.item.title.localeCompare(b.item.title));
  let cluster: Block[] = [];
  let until = -1;
  const close = () => {
    const columns = Math.max(0, ...cluster.map((b) => b.column + 1));
    for (const b of cluster) b.columns = columns;
    cluster = [];
  };
  for (const b of blocks) {
    if (b.top >= until) close();
    const busy = new Set(cluster.filter((x) => x.bottom > b.top).map((x) => x.column));
    while (busy.has(b.column)) b.column++;
    cluster.push(b);
    until = Math.max(until, b.bottom);
  }
  close();
  return blocks;
}
