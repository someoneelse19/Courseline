import type { CalItem } from '../../lib/calendarLayout';
import { useAppointmentGroups, useUndatedEvents, useUndatedWork } from '../../hooks/useCanvasData';
import { t } from '../../i18n';
import { ownBookings } from '../../lib/calendar';
import { courseCalendar, eventCalendar, NOTES_CALENDAR, showOrHideAll } from '../../lib/calendarFilter';
import { NEUTRAL_COURSE_COLOR } from '../../lib/courseColor';
import { CalendarFeedButton, SignupSlotsCard } from '../CalendarTools';
import { UiIcon } from '../icons';
import { RowGroup, Sheet } from '../Sheet';
import { ErrorMessage, Spinner } from '../ui';
import { usePhoneCalendar } from './CalendarContext';
import { ItemRow } from './ItemViews';
import { Switch } from '../Switch';

/** Which calendars show: tick a course, the student's own events, a group or their notes on or off. */
export function CalendarsSheet({ token, onHidden, onShowDone, onClose }: { token: boolean; onHidden: (next: Iterable<string>) => void; onShowDone: (show: boolean) => void; onClose: () => void }) {
  const { sources, hidden, showDone } = usePhoneCalendar();
  const courses = [...sources.names].map(([id, name]) => ({ code: courseCalendar(id), name, color: sources.colorOf(id) }));
  // The same names and headings as on a computer (Calendar/CalendarList.tsx).
  const groups = token ? sources.groups.map((g) => ({ code: `group_${g.id}`, name: g.name, color: g.course_id != null ? sources.colorOf(g.course_id) : NEUTRAL_COURSE_COLOR })) : [];
  const personal = token
    ? [...(sources.userId != null ? [{ code: `user_${sources.userId}`, name: t('My events'), color: NEUTRAL_COURSE_COLOR }] : []), { code: NOTES_CALENDAR, name: t('Notes'), color: NEUTRAL_COURSE_COLOR }]
    : [];
  const all = [...courses, ...groups, ...personal];
  const { some, next: allOrNone } = showOrHideAll(all.map((c) => c.code), hidden);
  const toggle = (code: string) => {
    const next = new Set(hidden);
    if (!next.delete(code)) next.add(code);
    onHidden(next);
  };
  const row = (c: { code: string; name: string; color: string }) => {
    const on = !hidden.has(c.code);
    return (
      <button key={c.code} type="button" role="checkbox" aria-checked={on} onClick={() => toggle(c.code)} className="flex min-h-12 w-full items-center gap-3 px-4 py-2 text-left active:bg-fill">
        <span aria-hidden className="grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 text-white" style={{ borderColor: c.color, backgroundColor: on ? c.color : undefined }}>
          {on && <UiIcon name="check" className="h-3.5 w-3.5 [stroke-width:3.5]" />}
        </span>
        <span className="min-w-0 flex-1">{c.name}</span>
      </button>
    );
  };
  return (
    <Sheet title={t('Calendars')} onClose={onClose}>
      <RowGroup title={t('Courses')}>{courses.map(row)}</RowGroup>
      {groups.length > 0 && <RowGroup title={t('Groups')}>{groups.map(row)}</RowGroup>}
      {personal.length > 0 && <RowGroup title={t('Personal')}>{personal.map(row)}</RowGroup>}
      <RowGroup>
        <label className="flex min-h-12 items-center gap-3 px-4 py-2">
          <span className="flex-1">{t('Show submitted work')}</span>
          <Switch checked={showDone} onChange={onShowDone} />
        </label>
      </RowGroup>
      <button type="button" onClick={() => onHidden(allOrNone)} className="mb-5 w-full rounded-xl bg-surface px-4 py-3 text-accent-600 active:bg-fill dark:text-accent-400">
        {some ? t('Show all') : t('Hide all')}
      </button>
      {token && <CalendarFeedButton />}
    </Sheet>
  );
}

/** What no day shows: sign-up slots to book, and work and events with no date. */
export function InboxSheet({ token, onChange, onClose }: { token: boolean; onChange: () => void; onClose: () => void }) {
  const { sources } = usePhoneCalendar();
  const slots = useAppointmentGroups();
  const events = useUndatedEvents(sources.contexts);
  const work = useUndatedWork([...sources.names.keys()], true);
  const undated: CalItem[] = [
    ...(events.data ?? []).map((event): CalItem => ({ key: `e${event.id}`, kind: 'event', event, title: event.title, color: sources.eventColor(event), calendar: eventCalendar(event), days: [], bar: true, start: null, end: null })),
    ...(work.data ?? []).map((a): CalItem => ({ key: `a${a.id}`, kind: 'work', work: a, title: a.name, color: sources.colorOf(a.course_id), calendar: courseCalendar(a.course_id), days: [], bar: false, start: null, end: null })),
  ];
  return (
    <Sheet title={t('Undated and sign-ups')} onClose={onClose}>
      {token && slots.data && slots.data.length > 0 && (
        <div className="mb-5">
          <SignupSlotsCard groups={slots.data} bookings={ownBookings(slots.data)} myGroups={sources.groups} onChange={onChange} />
        </div>
      )}
      <RowGroup title={t('Undated')}>
        {undated.map((i) => (
          <ItemRow key={i.key} item={i} />
        ))}
        {!work.error && events.error && <ErrorMessage error={events.error} onRetry={events.refetch} />}
        {work.error ? <ErrorMessage error={work.error} onRetry={work.refetch} /> : !work.data ? <Spinner /> : !undated.length && !events.error && <p className="px-4 py-6 text-center text-muted">{t('Nothing without a date.')}</p>}
      </RowGroup>
    </Sheet>
  );
}
