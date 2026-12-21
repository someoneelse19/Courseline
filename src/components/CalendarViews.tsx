import type { Assignment, CalendarEvent, PlannerNote } from '../api/types';
import { getLocale, t } from '../i18n';
import { assignmentTone, isFaded, TONE_CLASSES } from '../lib/assignmentState';
import { dateKey, eventTime } from '../lib/calendar';
import { withClock } from '../lib/systemClock';
import { EmptyState } from './ui';

// The calendar's Week and Agenda views (the month grid is in CalendarPage). Both show every item of their days, where
// the month grid shows three; clicking a day (or an item in the agenda) selects it, and the day card below lists it.

/** What a view needs about the items: each map keyed by local day ("YYYY-MM-DD"). */
export interface DayItems {
  assignments: ReadonlyMap<string, Assignment[]>;
  events: ReadonlyMap<string, CalendarEvent[]>;
  notes: ReadonlyMap<string, PlannerNote[]>;
  courseName: (courseId: number) => string | undefined;
  colorOf: (courseId: number) => string;
  eventColor: (e: CalendarEvent) => string;
}

export function AssignmentChip({ a, items }: { a: Assignment; items: DayItems }) {
  return (
    <span
      title={`${items.courseName(a.course_id) ?? ''}: ${a.name}`}
      className={`flex items-center gap-1 rounded-sm px-1 py-0.5 text-[11px] leading-tight ${TONE_CLASSES[assignmentTone(a)]} ${isFaded(a) ? 'opacity-50' : ''}`}
    >
      <span aria-hidden className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: items.colorOf(a.course_id) }} />
      <span className="truncate">{a.name}</span>
    </span>
  );
}

export function EventChip({ e, items, withTime }: { e: CalendarEvent; items: DayItems; withTime?: boolean }) {
  return (
    <span title={e.title} className="flex items-center gap-1 rounded-sm bg-fill px-1 py-0.5 text-[11px] leading-tight">
      <span aria-hidden className="h-1.5 w-1.5 shrink-0 rounded-sm" style={{ backgroundColor: items.eventColor(e) }} />
      <span className="truncate">
        {withTime && !e.all_day && <span className="text-muted">{eventTime(e).split(' – ')[0]} </span>}
        {e.title}
      </span>
    </span>
  );
}

export function NoteChip({ n }: { n: PlannerNote }) {
  return (
    <span title={n.title} className="flex items-center gap-1 rounded-sm border border-dashed border-control px-1 py-0.5 text-[11px] leading-tight">
      <span className="truncate">{n.title}</span>
    </span>
  );
}

const dayLabel = (d: Date, opts: Intl.DateTimeFormatOptions) => d.toLocaleDateString(getLocale(), opts);
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString(getLocale(), withClock({ hour: 'numeric', minute: '2-digit' }));

/** One week in seven columns (stacked on a phone), every item of each day. */
export function WeekView({ days, items, selected, onSelect }: { days: Date[]; items: DayItems; selected: string; onSelect: (key: string) => void }) {
  const today = dateKey(new Date());
  return (
    <div className="grid grid-cols-1 gap-px overflow-hidden rounded-lg border border-separator bg-separator text-xs md:grid-cols-7">
      {days.map((d) => {
        const key = dateKey(d);
        const due = items.assignments.get(key) ?? [];
        const events = [...(items.events.get(key) ?? [])].sort((a, b) => Number(!a.all_day) - Number(!b.all_day) || String(a.start_at).localeCompare(String(b.start_at)));
        const notes = items.notes.get(key) ?? [];
        return (
          <button
            key={key}
            type="button"
            onClick={() => onSelect(key)}
            aria-pressed={selected === key}
            aria-label={dayLabel(d, { weekday: 'long', month: 'long', day: 'numeric' })}
            className={`flex min-h-28 flex-col items-stretch gap-0.5 bg-surface p-1.5 text-left hover:bg-surface-2 ${selected === key ? 'ring-2 ring-inset ring-accent-500' : ''}`}
          >
            <span className="mb-1 flex items-center justify-between gap-1">
              <span className="font-medium capitalize text-muted">{dayLabel(d, { weekday: 'short' })}</span>
              <span className={`flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[11px] ${key === today ? 'bg-accent-600 font-semibold text-white' : 'text-muted'}`}>{d.getDate()}</span>
            </span>
            {events.map((e) => (
              <EventChip key={`e${e.id}`} e={e} items={items} withTime />
            ))}
            {due.map((a) => (
              <AssignmentChip key={a.id} a={a} items={items} />
            ))}
            {notes.map((n) => (
              <NoteChip key={`n${n.id}`} n={n} />
            ))}
          </button>
        );
      })}
    </div>
  );
}

/** The days ahead as a list: only days with something, each item with its time and course. */
export function AgendaView({ days, items, onSelect }: { days: Date[]; items: DayItems; onSelect: (key: string) => void }) {
  const today = dateKey(new Date());
  const shown = days
    .map((d) => {
      const key = dateKey(d);
      return { d, key, due: items.assignments.get(key) ?? [], events: items.events.get(key) ?? [], notes: items.notes.get(key) ?? [] };
    })
    .filter((x) => x.due.length + x.events.length + x.notes.length > 0);
  if (shown.length === 0) return <EmptyState>{t('Nothing in these two weeks.')}</EmptyState>;
  const row = (key: string, when: string, title: string, sub: string | undefined, marker: React.ReactNode, id: string) => (
    <li key={id}>
      <button type="button" onClick={() => onSelect(key)} className="flex w-full items-baseline gap-3 rounded-md px-2 py-1.5 text-left text-sm hover:bg-fill">
        <span className="w-24 shrink-0 text-xs text-muted">{when}</span>
        <span className="self-center">{marker}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{title}</span>
          {sub && <span className="block truncate text-xs text-muted">{sub}</span>}
        </span>
      </button>
    </li>
  );
  return (
    <div className="space-y-4">
      {shown.map(({ d, key, due, events, notes }) => (
        <section key={key} aria-label={dayLabel(d, { weekday: 'long', month: 'long', day: 'numeric' })}>
          <h3 className={`mb-1 text-xs font-semibold uppercase tracking-wide ${key === today ? 'text-accent-700 dark:text-accent-300' : 'text-muted'}`}>
            {key === today ? `${t('Today')} · ` : ''}
            {dayLabel(d, { weekday: 'long', month: 'short', day: 'numeric' })}
          </h3>
          <ul className="space-y-0.5">
            {events.map((e) =>
              row(key, eventTime(e), e.title, undefined, <span aria-hidden className="block h-2 w-2 rounded-sm" style={{ backgroundColor: items.eventColor(e) }} />, `e${e.id}`),
            )}
            {due.map((a) =>
              row(
                key,
                a.due_at ? t('Due {time}', { time: timeOf(a.due_at) }) : '',
                a.name,
                items.courseName(a.course_id),
                <span aria-hidden className={`block h-2 w-2 rounded-full ${TONE_CLASSES[assignmentTone(a)]}`} style={{ backgroundColor: items.colorOf(a.course_id) }} />,
                `a${a.id}`,
              ),
            )}
            {notes.map((n) => row(key, t('Note'), n.title, n.course_id != null ? items.courseName(n.course_id) : undefined, <span aria-hidden className="block h-2 w-2 rounded-sm border border-dashed border-control" />, `n${n.id}`))}
          </ul>
        </section>
      ))}
    </div>
  );
}
