import { useMemo, useState } from 'react';
import type { Assignment, CalendarEvent, Course, PlannerNote } from '../api/types';
import { NewNote } from '../components/TodoCard';
import { AssignmentList } from '../components/AssignmentList';
import { buttonClass, Card, EmptyState, ErrorMessage, ExternalLabel, iconButtonClass, linkClass, PageTitle, RemoveButton, Spinner } from '../components/ui';
import { HtmlContent } from '../components/HtmlContent';
import { useApi, useAuth } from '../context/AuthContext';
import { UiIcon } from '../components/icons';
import { useAllAssignments, useCalendarEvents, useCourseColors, usePlannerNotes, useVisibleCourses } from '../hooks/useCanvasData';
import { getLanguage, getLocale, t } from '../i18n';
import { assignmentTone, isFaded, TONE_CLASSES, type Tone } from '../lib/assignmentState';
import { byDayOf, calendarContexts, dateKey, eventDays, eventTime, gridRange, monthGrid } from '../lib/calendar';
import { NEUTRAL_COURSE_COLOR } from '../lib/courseColor';
import { courseIdFromContext } from '../lib/format';
import { weekStartDay } from '../lib/systemClock';

// A month view of everything due, across the visible courses, with the Canvas calendar events of those courses and
// the student's own calendar (token mode). Click a day to list its assignments and events.

const MAX_CHIPS = 3;

export function CalendarPage() {
  const courses = useVisibleCourses();

  if (courses.error) return <ErrorMessage error={courses.error} onRetry={courses.refetch} />;
  if (!courses.data) return <Spinner />;
  if (courses.data.length === 0) return <EmptyState>{t('No courses to show. Pick some under “Choose courses”.')}</EmptyState>;

  return (
    <>
      <PageTitle>{t('Calendar')}</PageTitle>
      <Month courses={courses.data} />
    </>
  );
}

function Month({ courses }: { courses: Course[] }) {
  const { data, error, refetch } = useAllAssignments(courses.map((c) => c.id));
  const colorOf = useCourseColors();
  const { user } = useAuth();
  const today = new Date();
  const [cursor, setCursor] = useState({ year: today.getFullYear(), month: today.getMonth() });
  const [selected, setSelected] = useState(dateKey(today));
  // The computer's first weekday; if the browser can't tell, Spanish starts on Monday and the rest on Sunday.
  const weekStart = weekStartDay(getLanguage() === 'es' ? 1 : 0);
  const range = gridRange(cursor.year, cursor.month, weekStart);
  const contexts = useMemo(() => calendarContexts(courses.map((c) => c.id), user?.id), [courses, user?.id]);
  const events = useCalendarEvents(contexts, range.start, range.end);
  const eventsByDay = useMemo(() => byDayOf(events.data ?? [], eventDays), [events.data]);
  const notes = usePlannerNotes(range.start, range.end);
  const notesByDay = useMemo(() => byDayOf(notes.data ?? [], (n) => [dateKey(new Date(n.todo_date))]), [notes.data]);
  const { source } = useAuth();
  const eventColor = (e: CalendarEvent) => {
    const id = courseIdFromContext(e.effective_context_code ?? e.context_code);
    return id != null ? colorOf(id) : NEUTRAL_COURSE_COLOR;
  };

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
  const title = new Date(cursor.year, cursor.month, 1).toLocaleDateString(language, { month: 'long', year: 'numeric' });

  const go = (delta: number) => {
    const d = new Date(cursor.year, cursor.month + delta, 1);
    setCursor({ year: d.getFullYear(), month: d.getMonth() });
  };
  const goToday = () => {
    setCursor({ year: today.getFullYear(), month: today.getMonth() });
    setSelected(todayKey);
  };

  const selectedItems = byDay.get(selected) ?? [];
  const selectedEvents = eventsByDay.get(selected) ?? [];
  const selectedNotes = notesByDay.get(selected) ?? [];
  const selectedLabel = new Date(`${selected}T12:00:00`).toLocaleDateString(language, { weekday: 'long', month: 'long', day: 'numeric' });

  return (
    <div className="space-y-6">
      <Card>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <h2 className="mr-auto text-lg font-semibold capitalize">{title}</h2>
          <button type="button" onClick={() => go(-1)} aria-label={t('Previous month')} title={t('Previous month')} className={iconButtonClass()}>
            <UiIcon name="chevronLeft" />
          </button>
          <button type="button" onClick={goToday} className={buttonClass()}>
            {t('Today')}
          </button>
          <button type="button" onClick={() => go(1)} aria-label={t('Next month')} title={t('Next month')} className={iconButtonClass()}>
            <UiIcon name="chevronRight" />
          </button>
        </div>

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
                  <span
                    key={a.id}
                    title={`${names.get(a.course_id) ?? ''}: ${a.name}`}
                    className={`flex items-center gap-1 rounded-sm px-1 py-0.5 text-[11px] leading-tight ${TONE_CLASSES[assignmentTone(a)]} ${isFaded(a) ? 'opacity-50' : ''}`}
                  >
                    <span aria-hidden className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: colorOf(a.course_id) }} />
                    <span className="truncate">{a.name}</span>
                  </span>
                ))}
                {shownEvents.map((e) => (
                  <span key={`e${e.id}`} title={e.title} className="flex items-center gap-1 rounded-sm bg-fill px-1 py-0.5 text-[11px] leading-tight">
                    <span aria-hidden className="h-1.5 w-1.5 shrink-0 rounded-sm" style={{ backgroundColor: eventColor(e) }} />
                    <span className="truncate">{e.title}</span>
                  </span>
                ))}
                {shownNotes.map((n) => (
                  <span key={`n${n.id}`} title={n.title} className="flex items-center gap-1 rounded-sm border border-dashed border-control px-1 py-0.5 text-[11px] leading-tight">
                    <span className="truncate">{n.title}</span>
                  </span>
                ))}
                {hidden > 0 && <span className="px-1 text-[11px] text-muted">{t('+{n} more', { n: hidden })}</span>}
              </button>
            );
          })}
        </div>

        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs" aria-label={t('Status colors')}>
          {(
            [
              ['missing', t('Missing')],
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
                {selectedEvents.map((e) => (
                  <EventRow key={e.id} event={e} color={eventColor(e)} course={names.get(courseIdFromContext(e.effective_context_code ?? e.context_code) ?? -1)} />
                ))}
              </ul>
            )}
            {selectedNotes.length > 0 && <NoteList notes={selectedNotes} names={names} onChange={notes.refetch} />}
            {selectedItems.length > 0 && <AssignmentList assignments={selectedItems} courseNames={names} />}
          </>
        )}
        {source === 'token' && notes.data !== null && <NewNote courses={courses} onAdded={notes.refetch} day={selected} key={selected} />}
        {events.error && (
          <div className="mt-3">
            <ErrorMessage error={events.error} onRetry={events.refetch} />
          </div>
        )}
      </Card>
    </div>
  );
}

/** One Canvas calendar event in the day list: time, title, course, place, description and a link to Canvas. */
function EventRow({ event: e, color, course }: { event: CalendarEvent; color: string; course?: string }) {
  const place = [e.location_name, e.location_address].filter(Boolean).join(', ');
  return (
    <li className="flex gap-3 rounded-lg bg-surface-2 p-3">
      <span aria-hidden className="mt-1 h-3 w-1 shrink-0 self-stretch rounded-full" style={{ backgroundColor: color }} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <p className="font-medium">{e.title}</p>
          <p className="text-xs text-muted">{eventTime(e)}</p>
        </div>
        <p className="text-xs text-muted">{[course ?? (e.context_code.startsWith('user_') ? t('Personal') : ''), place].filter(Boolean).join(' · ')}</p>
        {e.description && (
          <div className="mt-2 text-sm">
            <HtmlContent html={e.description} />
          </div>
        )}
        {e.html_url && (
          <a href={e.html_url} target="_blank" rel="noreferrer" className={`mt-2 inline-block text-xs ${linkClass}`}>
            <ExternalLabel>{t('Open in Canvas')}</ExternalLabel>
          </a>
        )}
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
