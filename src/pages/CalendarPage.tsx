import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { Assignment, CalendarEvent, Course, PlannerNote, SeriesScope } from '../api/types';
import { NewNote } from '../components/TodoCard';
import { AssignmentList } from '../components/AssignmentList';
import { buttonClass, Card, cardClass, EmptyState, ErrorMessage, ExternalLabel, iconButtonClass, linkClass, PageTitle, pillClass, RemoveButton, Spinner } from '../components/ui';
import { HtmlContent } from '../components/HtmlContent';
import { PhoneCalendar } from '../components/PhoneCalendar';
import { usePhone } from '../hooks/usePhone';
import { useApi, useAuth } from '../context/AuthContext';
import { Disclosure, UiIcon } from '../components/icons';
import { useAppointmentGroups, useCalendarEvents, useCourseColors, useCourses, useDatedWork, useMyGroups, usePlannerNotes, useUndatedEvents, useUndatedWork, useUnreadWork, useVisibleCourses, useWithScores } from '../hooks/useCanvasData';
import { splitGroups } from '../lib/groups';
import type { PlannedAssignment } from '../lib/plannerWork';
import { getLanguage, getLocale, t } from '../i18n';
import { TONE_CLASSES, type Tone } from '../lib/assignmentState';
import { addDays, AGENDA_DAYS, byDayOf, CALENDAR_VIEWS, calendarContexts, dateKey, daysFrom, eventDays, groupIdFromContext, eventTime, gridRange, inSeries, isOwnPersonalEvent, monthGrid, ownBookings, rangeOf, weekOf, withBookings, type CalendarView } from '../lib/calendar';
import { AgendaView, AssignmentChip, EventChip, NoteChip, WeekView, type DayItems } from '../components/CalendarViews';
import { CalendarFeedButton, PersonalEventForm, SignupSlotsCard } from '../components/CalendarTools';
import { NEUTRAL_COURSE_COLOR } from '../lib/courseColor';
import { courseIdFromContext } from '../lib/format';
import { weekStartDay } from '../lib/systemClock';

// A month view of everything due, across the visible courses, with the Canvas calendar events of those courses and
// the student's own calendar (token mode). Click a day to list its assignments and events.

const MAX_CHIPS = 3;
const NO_WORK: PlannedAssignment[] = [];

export function CalendarPage() {
  const courses = useVisibleCourses();
  const phone = usePhone();

  if (courses.error) return <ErrorMessage error={courses.error} onRetry={courses.refetch} />;
  if (!courses.data) return <Spinner />;
  if (courses.data.length === 0) return <EmptyState>{t('No courses to show. Pick some under “Choose courses”.')}</EmptyState>;
  if (phone) return <PhoneCalendar courses={courses.data} />;

  return (
    <>
      <PageTitle>{t('Calendar')}</PageTitle>
      <Month courses={courses.data} />
    </>
  );
}

function Month({ courses }: { courses: Course[] }) {
  const courseIds = useMemo(() => courses.map((c) => c.id), [courses]);
  const colorOf = useCourseColors();
  const { user } = useAuth();
  const api = useApi();
  const today = new Date();
  const [cursor, setCursor] = useState({ year: today.getFullYear(), month: today.getMonth() });
  const [selected, setSelected] = useState(dateKey(today));
  // Week and Agenda go from an anchor day of their own, so selecting a day does not move them.
  const [anchor, setAnchor] = useState(dateKey(today));
  const [params, setParams] = useSearchParams();
  const asked = params.get('view') as CalendarView | null;
  const view: CalendarView = asked && CALENDAR_VIEWS.includes(asked) ? asked : 'month';
  const setView = (v: CalendarView) => {
    setAnchor(selected);
    setParams(v === 'month' ? {} : { view: v }, { replace: true });
  };
  // The computer's first weekday; if the browser can't tell, Spanish starts on Monday and the rest on Sunday.
  const weekStart = weekStartDay(getLanguage() === 'es' ? 1 : 0);
  const shownDays = view === 'week' ? weekOf(anchor, weekStart) : view === 'agenda' ? daysFrom(anchor, AGENDA_DAYS) : null;
  const range = shownDays ? rangeOf(shownDays) : gridRange(cursor.year, cursor.month, weekStart);
  // A day more at each end: Canvas reads the dates in the student's Canvas time zone, which may not be the computer's.
  const { data: dated, error, refetch } = useDatedWork(courseIds, addDays(range.start, -1), addDays(range.end, 1));
  const data = useWithScores(dated);
  const unread = useUnreadWork(data ?? NO_WORK);
  // The student's current groups have calendars of their own (token mode).
  const { source: dataSource } = useAuth();
  const myGroups = useMyGroups(dataSource === 'token');
  const allCourses = useCourses();
  const groups = useMemo(() => splitGroups(myGroups.data ?? [], new Set((allCourses.data ?? []).map((c) => c.id))).current, [myGroups.data, allCourses.data]);
  const contexts = useMemo(() => calendarContexts(courses.map((c) => c.id), user?.id, groups.map((g) => g.id)), [courses, user?.id, groups]);
  const undated = useUndatedEvents(contexts);
  const events = useCalendarEvents(contexts, range.start, range.end);
  const slots = useAppointmentGroups();
  const bookings = useMemo(() => ownBookings(slots.data ?? []), [slots.data]);
  // The student's scheduler bookings show as events; `cancels` says which booking each such event cancels.
  const merged = useMemo(() => withBookings(events.data ?? [], bookings), [events.data, bookings]);
  const eventsByDay = useMemo(() => byDayOf(merged.events, eventDays), [merged.events]);
  const [editing, setEditing] = useState<number | 'new' | null>(null);
  const [eventFailed, setEventFailed] = useState<Error | null>(null);
  const refreshEvents = () => {
    setEditing(null);
    events.refetch();
    slots.refetch();
  };
  const removeEvent = async (e: CalendarEvent, booking: boolean, which?: SeriesScope) => {
    // One of a series: the row has asked which ones already.
    const question = booking ? t('Cancel your booking “{name}”?', { name: e.title }) : t('Delete the event “{name}”? This cannot be undone.', { name: e.title });
    if (!which && !window.confirm(question)) return;
    setEventFailed(null);
    try {
      await api.deleteCalendarEvent(merged.cancels.get(e.id) ?? e.id, which);
      refreshEvents();
    } catch (err) {
      setEventFailed(err as Error);
    }
  };
  const notes = usePlannerNotes(range.start, range.end);
  const notesByDay = useMemo(() => byDayOf(notes.data ?? [], (n) => [dateKey(new Date(n.todo_date))]), [notes.data]);
  const { source } = useAuth();
  const groupOf = (e: CalendarEvent) => groups.find((g) => g.id === groupIdFromContext(e.effective_context_code ?? e.context_code));
  // A group's event takes its course's color; the student's own and other groups' events are gray.
  const eventColor = (e: CalendarEvent) => {
    const id = courseIdFromContext(e.effective_context_code ?? e.context_code) ?? groupOf(e)?.course_id ?? null;
    return id != null ? colorOf(id) : NEUTRAL_COURSE_COLOR;
  };
  const eventPlace = (e: CalendarEvent) => names.get(courseIdFromContext(e.effective_context_code ?? e.context_code) ?? -1) ?? groupOf(e)?.name;

  const names = useMemo(() => new Map(courses.map((c) => [c.id, c.name ?? c.course_code ?? `Course ${c.id}`])), [courses]);
  const byDay = useMemo(() => {
    const map = new Map<string, Assignment[]>();
    for (const a of data ?? []) {
      if (!a.due_at) continue;
      const key = dateKey(new Date(a.due_at));
      map.set(key, [...(map.get(key) ?? []), a]);
    }
    return map;
  }, [data]);

  if (error) return <ErrorMessage error={error} onRetry={refetch} />;
  if (!data) return <Spinner />;

  const language = getLocale();
  const days = monthGrid(cursor.year, cursor.month, weekStart);
  const todayKey = dateKey(today);
  // 2023-01-01 was a Sunday: a fixed reference for the weekday names.
  const weekdays = Array.from({ length: 7 }, (_, i) =>
    new Date(2023, 0, 1 + ((i + weekStart) % 7)).toLocaleDateString(language, { weekday: 'short' }),
  );
  const span = (a: Date, b: Date) => `${a.toLocaleDateString(language, { month: 'short', day: 'numeric' })} – ${b.toLocaleDateString(language, { month: 'short', day: 'numeric', year: 'numeric' })}`;
  const title = shownDays ? span(shownDays[0], shownDays[shownDays.length - 1]) : new Date(cursor.year, cursor.month, 1).toLocaleDateString(language, { month: 'long', year: 'numeric' });
  const [prevLabel, nextLabel] = view === 'week' ? [t('Previous week'), t('Next week')] : view === 'agenda' ? [t('Earlier'), t('Later')] : [t('Previous month'), t('Next month')];

  const go = (delta: number) => {
    if (view !== 'month') return setAnchor(addDays(anchor, delta * (view === 'week' ? 7 : AGENDA_DAYS)));
    const d = new Date(cursor.year, cursor.month + delta, 1);
    setCursor({ year: d.getFullYear(), month: d.getMonth() });
  };
  const goToday = () => {
    setCursor({ year: today.getFullYear(), month: today.getMonth() });
    setAnchor(todayKey);
    setSelected(todayKey);
  };
  const dayItems: DayItems = {
    assignments: byDay,
    events: eventsByDay,
    notes: notesByDay,
    courseName: (id) => names.get(id),
    colorOf,
    eventColor,
  };
  const viewLabel = (v: CalendarView) => ({ month: t('Month'), week: t('Week'), agenda: t('Agenda') })[v];

  const selectedItems = byDay.get(selected) ?? [];
  const selectedEvents = eventsByDay.get(selected) ?? [];
  const selectedNotes = notesByDay.get(selected) ?? [];
  const selectedLabel = new Date(`${selected}T12:00:00`).toLocaleDateString(language, { weekday: 'long', month: 'long', day: 'numeric' });

  return (
    <div className="space-y-6">
      <Card>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <h2 className="mr-auto text-lg font-semibold capitalize">{title}</h2>
          <div role="group" aria-label={t('View')} className="flex gap-1">
            {CALENDAR_VIEWS.map((v) => (
              <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} className={pillClass(view === v)}>
                {viewLabel(v)}
              </button>
            ))}
          </div>
          <button type="button" onClick={() => go(-1)} aria-label={prevLabel} title={prevLabel} className={iconButtonClass()}>
            <UiIcon name="chevronLeft" />
          </button>
          <button type="button" onClick={goToday} className={buttonClass()}>
            {t('Today')}
          </button>
          <button type="button" onClick={() => go(1)} aria-label={nextLabel} title={nextLabel} className={iconButtonClass()}>
            <UiIcon name="chevronRight" />
          </button>
          {source === 'token' && <CalendarFeedButton />}
        </div>

        {view === 'week' && shownDays && <WeekView days={shownDays} items={dayItems} selected={selected} onSelect={setSelected} />}
        {view === 'agenda' && shownDays && <AgendaView days={shownDays} items={dayItems} onSelect={setSelected} />}
        {view === 'month' && (
        <div className="grid grid-cols-7 gap-px overflow-hidden rounded-lg border border-separator bg-separator text-xs">
          {weekdays.map((w) => (
            <div key={w} className="bg-surface-2 px-1 py-1.5 text-center font-medium capitalize text-muted">
              {w}
            </div>
          ))}
          {days.map((d) => {
            const key = dateKey(d);
            const items = byDay.get(key) ?? [];
            const dayEvents = eventsByDay.get(key) ?? [];
            const dayNotes = notesByDay.get(key) ?? [];
            const shownEvents = dayEvents.slice(0, Math.max(0, MAX_CHIPS - items.length));
            const shownNotes = dayNotes.slice(0, Math.max(0, MAX_CHIPS - items.length - shownEvents.length));
            const hidden = items.length + dayEvents.length + dayNotes.length - Math.min(items.length, MAX_CHIPS) - shownEvents.length - shownNotes.length;
            const inMonth = d.getMonth() === cursor.month;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setSelected(key)}
                aria-pressed={selected === key}
                aria-label={`${d.toLocaleDateString(language, { weekday: 'long', month: 'long', day: 'numeric' })}${
                  items.length ? `, ${items.length === 1 ? t('1 assignment') : t('{n} assignments', { n: items.length })}` : ''
                }${dayEvents.length ? `, ${dayEvents.length === 1 ? t('1 event') : t('{n} events', { n: dayEvents.length })}` : ''}${
                  dayNotes.length ? `, ${dayNotes.length === 1 ? t('1 note') : t('{n} notes', { n: dayNotes.length })}` : ''
                }`}
                className={`flex min-h-20 flex-col items-stretch gap-0.5 bg-surface p-1 text-left align-top hover:bg-surface-2 ${
                  inMonth ? '' : '*:opacity-50'
                } ${selected === key ? 'ring-2 ring-inset ring-accent-500' : ''}`}
              >
                <span
                  className={`flex h-5 w-5 items-center justify-center self-end rounded-full text-[11px] ${
                    key === todayKey ? 'bg-accent-600 font-semibold text-white' : 'text-muted'
                  }`}
                >
                  {d.getDate()}
                </span>
                {items.slice(0, MAX_CHIPS).map((a) => (
                  <AssignmentChip key={a.id} a={a} items={dayItems} />
                ))}
                {shownEvents.map((e) => (
                  <EventChip key={`e${e.id}`} e={e} items={dayItems} />
                ))}
                {shownNotes.map((n) => (
                  <NoteChip key={`n${n.id}`} n={n} />
                ))}
                {hidden > 0 && <span className="px-1 text-[11px] text-muted">{t('+{n} more', { n: hidden })}</span>}
              </button>
            );
          })}
        </div>
        )}

        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs" aria-label={t('Status colors')}>
          {(
            [
              ['missing', t('Missing')],
              ['closed', t('Missing · closed')],
              ['todo', t('To do')],
              ['done', t('Submitted')],
            ] as [Tone, string][]
          ).map(([tone, label]) => (
            <li key={tone} className={`rounded-sm px-1.5 py-0.5 ${TONE_CLASSES[tone]}`}>
              {label}
            </li>
          ))}
          <li className="px-1.5 py-0.5 text-muted">{t('Faded = submitted and past due')}</li>
        </ul>

        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted" aria-label={t('Courses')}>
          {courses.map((c) => (
            <li key={c.id} className="flex items-center gap-1.5">
              <span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: colorOf(c.id) }} />
              {names.get(c.id)}
            </li>
          ))}
        </ul>
      </Card>

      <Card title={selectedLabel}>
        {selectedItems.length === 0 && selectedEvents.length === 0 && selectedNotes.length === 0 ? (
          <EmptyState>{t('Nothing due on this day.')}</EmptyState>
        ) : (
          <>
            {selectedEvents.length > 0 && (
              <ul className="mb-4 space-y-3" aria-label={t('Events')}>
                {selectedEvents.map((e) =>
                  editing === e.id && user ? (
                    <li key={e.id}>
                      <PersonalEventForm userId={user.id} day={selected} event={e} onDone={refreshEvents} onCancel={() => setEditing(null)} />
                    </li>
                  ) : (
                    <EventRow
                      key={e.id}
                      event={e}
                      color={eventColor(e)}
                      course={eventPlace(e)}
                      booked={merged.cancels.has(e.id)}
                      onCancelBooking={merged.cancels.has(e.id) ? () => removeEvent(e, true) : undefined}
                      onEdit={!merged.cancels.has(e.id) && isOwnPersonalEvent(e, user?.id) ? () => setEditing(e.id) : undefined}
                      onDelete={!merged.cancels.has(e.id) && isOwnPersonalEvent(e, user?.id) ? (which) => removeEvent(e, false, which) : undefined}
                    />
                  ),
                )}
              </ul>
            )}
            {selectedNotes.length > 0 && <NoteList notes={selectedNotes} names={names} onChange={notes.refetch} />}
            {selectedItems.length > 0 && <AssignmentList assignments={selectedItems} courseNames={names} unread={unread} />}
          </>
        )}
        {eventFailed && <ErrorMessage error={eventFailed} />}
        {source === 'token' && user && editing === 'new' && (
          <PersonalEventForm userId={user.id} day={selected} key={`new${selected}`} onDone={refreshEvents} onCancel={() => setEditing(null)} />
        )}
        <div className="flex flex-wrap gap-2">
          {source === 'token' && user && editing !== 'new' && (
            <button type="button" onClick={() => setEditing('new')} className={`mt-3 ${buttonClass('ghost', 'sm')}`}>
              {t('Add an event')}
            </button>
          )}
          {source === 'token' && notes.data !== null && <NewNote courses={courses} onAdded={notes.refetch} day={selected} key={selected} />}
        </div>
        {events.error && (
          <div className="mt-3">
            <ErrorMessage error={events.error} onRetry={events.refetch} />
          </div>
        )}
      </Card>

      <UndatedCard courseIds={courseIds} events={undated.data ?? []} names={names} eventColor={eventColor} eventPlace={eventPlace} />

      {slots.data && slots.data.length > 0 && <SignupSlotsCard groups={slots.data} bookings={bookings} myGroups={groups} onChange={refreshEvents} />}
    </div>
  );
}

/**
 * Canvas's "Undated": events and assignments with no date, which no day shows. Closed until opened, and only then are
 * the courses asked for such assignments, so the count is not known before. Without a token, nothing when there are none.
 */
function UndatedCard({
  courseIds,
  events,
  names,
  eventColor,
  eventPlace,
}: {
  courseIds: number[];
  events: CalendarEvent[];
  names: ReadonlyMap<number, string>;
  eventColor: (e: CalendarEvent) => string;
  eventPlace: (e: CalendarEvent) => string | undefined;
}) {
  const token = useAuth().source === 'token';
  const [opened, setOpened] = useState(false);
  const asked = opened || !token;
  const { data, error, refetch } = useUndatedWork(courseIds, asked);
  const assignments = (asked && data) || NO_WORK;
  const n = assignments.length + events.length;
  if (!token && !n) return null;
  return (
    <details className={`group ${cardClass}`} onToggle={(e) => e.currentTarget.open && setOpened(true)}>
      <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 font-semibold [&::-webkit-details-marker]:hidden">
        <Disclosure />
        <span>
          {t('Undated')} {asked && data && <span className="font-normal text-muted">· {n}</span>}
        </span>
      </summary>
      <div className="px-4 pb-4">
        {events.length > 0 && (
          <ul className="mb-4 space-y-3" aria-label={t('Undated events')}>
            {events.map((e) => (
              <EventRow key={e.id} event={e} color={eventColor(e)} course={eventPlace(e)} />
            ))}
          </ul>
        )}
        {error ? <ErrorMessage error={error} onRetry={refetch} /> : !data ? <Spinner /> : assignments.length > 0 ? <AssignmentList assignments={assignments} courseNames={names} /> : !n && <EmptyState>{t('Nothing without a date.')}</EmptyState>}
      </div>
    </details>
  );
}

/** One Canvas calendar event in the day list: time, title, course, place, description and a link to Canvas. */
function EventRow({
  event: e,
  color,
  course,
  booked,
  onCancelBooking,
  onEdit,
  onDelete,
}: {
  event: CalendarEvent;
  color: string;
  course?: string;
  /** The student's own scheduler booking. */
  booked?: boolean;
  onCancelBooking?: () => void;
  onEdit?: () => void;
  /** For one of a series, with the events it applies to (asked in the row). */
  onDelete?: (which?: SeriesScope) => void;
}) {
  const place = [e.location_name, e.location_address].filter(Boolean).join(', ');
  const series = inSeries(e);
  const [asking, setAsking] = useState(false);
  return (
    <li className="flex gap-3 rounded-lg bg-surface-2 p-3">
      <span aria-hidden className="mt-1 h-3 w-1 shrink-0 self-stretch rounded-full" style={{ backgroundColor: color }} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <p className="font-medium">{e.title}</p>
          <p className="text-xs text-muted">{e.start_at || e.all_day ? eventTime(e) : t('No date')}</p>
        </div>
        <p className="text-xs text-muted">
          {[booked ? t('Your booking') : null, course ?? (e.context_code.startsWith('user_') ? t('Personal') : ''), series ? t('Repeats') : null, place].filter(Boolean).join(' · ')}
        </p>
        {e.description && (
          <div className="mt-2 text-sm">
            <HtmlContent html={e.description} />
          </div>
        )}
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          {e.html_url && (
            <a href={e.html_url} target="_blank" rel="noreferrer" className={linkClass}>
              <ExternalLabel>{t('Open in Canvas')}</ExternalLabel>
            </a>
          )}
          {onEdit && (
            <button type="button" onClick={onEdit} className={linkClass}>
              {t('Edit')}
            </button>
          )}
          {onDelete && !asking && (
            <button type="button" onClick={() => (series ? setAsking(true) : onDelete())} className={linkClass}>
              {t('Delete')}
            </button>
          )}
          {onDelete && asking && (
            <span role="group" aria-label={t('Delete which events?')} className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="text-muted">{t('Delete:')}</span>
              <button type="button" onClick={() => onDelete('one')} className={linkClass}>
                {t('This event')}
              </button>
              <button type="button" onClick={() => onDelete('following')} className={linkClass}>
                {t('This and the following')}
              </button>
              <button type="button" onClick={() => onDelete('all')} className={linkClass}>
                {t('All in the series')}
              </button>
              <button type="button" onClick={() => setAsking(false)} className={linkClass}>
                {t('Cancel')}
              </button>
            </span>
          )}
          {onCancelBooking && (
            <button type="button" onClick={onCancelBooking} className={linkClass}>
              {t('Cancel booking')}
            </button>
          )}
        </div>
      </div>
    </li>
  );
}

/** The student's To Do notes for a day, each with a delete button. */
function NoteList({ notes, names, onChange }: { notes: PlannerNote[]; names: ReadonlyMap<number, string>; onChange: () => void }) {
  const api = useApi();
  const [failed, setFailed] = useState<Error | null>(null);
  const remove = async (id: number) => {
    setFailed(null);
    try {
      await api.deletePlannerNote(id);
      onChange();
    } catch (err) {
      setFailed(err as Error);
    }
  };
  return (
    <ul className="mb-4 space-y-2" aria-label={t('Notes')}>
      {failed && <ErrorMessage error={failed} />}
      {notes.map((n) => (
        <li key={n.id} className="flex items-start gap-3 rounded-lg border border-dashed border-control p-3">
          <div className="min-w-0 flex-1">
            <p className="font-medium">{n.title}</p>
            <p className="text-xs text-muted">{[t('Note'), n.course_id != null ? names.get(n.course_id) : null].filter(Boolean).join(' · ')}</p>
            {n.description && <p className="mt-1 whitespace-pre-wrap text-sm">{n.description}</p>}
          </div>
          <RemoveButton label={t('Delete note {name}', { name: n.title })} onClick={() => remove(n.id)} />
        </li>
      ))}
    </ul>
  );
}
