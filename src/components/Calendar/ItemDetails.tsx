import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { Assignment, CalendarEvent, Course, PlannerNote, SeriesScope } from '../../api/types';
import { useApi } from '../../context/AuthContext';
import { useCalendarRefresh, useRemoveEvent, type CalendarSources } from '../../hooks/useCalendarRange';
import { t } from '../../i18n';
import { dateKey, eventTime, inSeries, isOwnPersonalEvent, keyDate, lastWholeDay } from '../../lib/calendar';
import type { CalItem } from '../../lib/calendarLayout';
import { formatPoints } from '../../lib/format';
import { assignmentStatus } from '../AssignmentList';
import { PersonalEventForm } from '../CalendarTools';
import { HtmlContent } from '../HtmlContent';
import { EditNoteForm } from '../TodoCard';
import { buttonClass, ErrorMessage, ExternalLabel, linkClass, NewPill } from '../ui';
import { clockTime, dayLabel } from './pieces';

const NO_BOOKINGS: ReadonlyMap<number, number> = new Map();

/**
 * What an item on the calendar is, and what can be done with it: the time, place and description of an event, with Edit
 * and Delete on the student's own and Cancel booking on a sign-up; the standing of a piece of work, with a link to it; a
 * note, with Edit and Delete. For a popover, a side panel or a sheet: it draws no box of its own.
 */
export function ItemDetails({
  item,
  courses,
  sources,
  cancels,
  unread,
  onClose,
}: {
  item: CalItem;
  /** To choose from when a note is edited. */
  courses: Course[];
  sources: CalendarSources;
  /** From useCalendarRange: which booking an event cancels. */
  cancels: ReadonlyMap<number, number>;
  unread?: (a: Assignment) => boolean;
  /** After it was changed or deleted. */
  onClose: () => void;
}) {
  if (item.kind === 'event') return <EventDetails key={item.key} event={item.event} color={item.color} sources={sources} cancels={cancels} onClose={onClose} />;
  if (item.kind === 'work') return <WorkDetails work={item.work} color={item.color} course={sources.names.get(item.work.course_id)} unread={!!unread?.(item.work)} />;
  return <NoteDetails key={item.key} note={item.note} courses={courses} color={item.color} course={item.note.course_id != null ? sources.names.get(item.note.course_id) : undefined} onClose={onClose} />;
}

/** The name with its calendar's color and name, then a line of facts. */
function Heading({ title, color, calendar, children }: { title: string; color: string; calendar: string; children?: ReactNode }) {
  return (
    <div className="flex gap-3">
      <span aria-hidden className="w-1 shrink-0 rounded-full" style={{ backgroundColor: color }} />
      <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
        <h3 className="font-semibold leading-snug">{title}</h3>
        <p className="text-xs text-muted">{calendar}</p>
        {children}
      </div>
    </div>
  );
}

const dayOf = (iso: string) => dayLabel(new Date(iso), { weekday: 'long', month: 'long', day: 'numeric' });
const shortDay = (d: Date) => dayLabel(d, { weekday: 'short', month: 'short', day: 'numeric' });

/** An event's details; `onClose` missing: only shown (the Undated card's). */
export function EventDetails({ event: e, color, sources, cancels = NO_BOOKINGS, onClose }: { event: CalendarEvent; color: string; sources: CalendarSources; cancels?: ReadonlyMap<number, number>; onClose?: () => void }) {
  const { userId, eventPlace } = sources;
  const refresh = useCalendarRefresh();
  const remove = useRemoveEvent(cancels);
  const [editing, setEditing] = useState(false);
  const [asking, setAsking] = useState(false);
  const [failed, setFailed] = useState<Error | null>(null);
  const booked = cancels.has(e.id);
  const own = !!onClose && !booked && isOwnPersonalEvent(e, userId);
  const series = inSeries(e);
  const place = [e.location_name, e.location_address].filter(Boolean).join(', ');
  const dated = !!(e.start_at || e.all_day);
  const last = lastWholeDay(e);
  const day = e.all_day && e.all_day_date ? `${e.all_day_date}T12:00:00` : e.start_at;

  const removeIt = async (which?: SeriesScope) => {
    // One of a series: which ones was asked already.
    const question = booked ? t('Cancel your booking “{name}”?', { name: e.title }) : t('Delete the event “{name}”? This cannot be undone.', { name: e.title });
    if (!which && !window.confirm(question)) return;
    setFailed(null);
    try {
      await remove(e, which);
      onClose?.();
    } catch (err) {
      setFailed(err as Error);
    }
  };

  if (editing && userId != null)
    return (
      <PersonalEventForm
        userId={userId}
        day=""
        event={e}
        onDone={() => {
          refresh();
          onClose?.();
        }}
        onCancel={() => setEditing(false)}
      />
    );
  return (
    <div className="space-y-3 text-sm">
      <Heading title={e.title} color={color} calendar={[booked ? t('Your booking') : null, eventPlace(e) ?? (e.context_code.startsWith('user_') ? t('My events') : ''), series ? t('Repeats') : null].filter(Boolean).join(' · ')}>
        <p className="mt-2">
          {!dated && t('No date')}
          {day && <span className="block first-letter:uppercase">{last && last !== dateKey(new Date(day)) ? `${shortDay(new Date(day))} – ${shortDay(keyDate(last))}` : dayOf(day)}</span>}
          {dated && <span className="block text-muted">{last ? t('All day') : eventTime(e)}</span>}
        </p>
        {place && <p className="mt-2 text-muted">{place}</p>}
      </Heading>
      {e.description && (
        <div className="max-h-72 overflow-y-auto border-t border-separator pt-3">
          <HtmlContent html={e.description} />
        </div>
      )}
      {failed && <ErrorMessage error={failed} />}
      {asking ? (
        <div role="group" aria-label={t('Delete which events?')} className="space-y-2 border-t border-separator pt-3">
          <p className="text-muted">{t('Delete which events?')}</p>
          <div className="flex flex-wrap gap-2">
            {(
              [
                ['one', t('This event')],
                ['following', t('This and the following')],
                ['all', t('All in the series')],
              ] as [SeriesScope, string][]
            ).map(([which, label]) => (
              <button key={which} type="button" onClick={() => removeIt(which)} className={buttonClass('secondary', 'sm')}>
                {label}
              </button>
            ))}
            <button type="button" onClick={() => setAsking(false)} className={buttonClass('ghost', 'sm')}>
              {t('Cancel')}
            </button>
          </div>
        </div>
      ) : (
        (own || (booked && onClose) || e.html_url) && (
          <div className="flex flex-wrap items-center gap-2">
            {own && (
              <>
                <button type="button" onClick={() => setEditing(true)} className={buttonClass('secondary', 'sm')}>
                  {t('Edit')}
                </button>
                <button type="button" onClick={() => (series ? setAsking(true) : removeIt())} className={buttonClass('secondary', 'sm')}>
                  {t('Delete')}
                </button>
              </>
            )}
            {booked && onClose && (
              <button type="button" onClick={() => removeIt()} className={buttonClass('secondary', 'sm')}>
                {t('Cancel booking')}
              </button>
            )}
            {e.html_url && (
              <a href={e.html_url} target="_blank" rel="noreferrer" className={`text-xs ${linkClass}`}>
                <ExternalLabel>{t('Open in Canvas')}</ExternalLabel>
              </a>
            )}
          </div>
        )
      )}
    </div>
  );
}

function WorkDetails({ work: a, color, course, unread }: { work: Assignment; color: string; course?: string; unread: boolean }) {
  const status = assignmentStatus(a);
  return (
    <div className="space-y-3 text-sm">
      <Heading title={a.name} color={color} calendar={course ?? ''}>
        {a.due_at && (
          <p className="mt-2">
            <span className="block first-letter:uppercase">{dayOf(a.due_at)}</span>
            <span className="block text-muted">{t('Due {time}', { time: clockTime(new Date(a.due_at).getTime()) })}</span>
          </p>
        )}
        {a.points_possible != null && <p className="mt-2 text-muted">{t('{n} pts', { n: formatPoints(a.points_possible) })}</p>}
      </Heading>
      <div className="flex flex-wrap items-center gap-2">
        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${status.className}`}>{status.label}</span>
        {unread && <NewPill small>{t('New feedback')}</NewPill>}
        <Link to={`/courses/${a.course_id}/assignments/${a.id}`} className={`ml-auto ${buttonClass('primary', 'sm')}`}>
          {t('View assignment')}
        </Link>
      </div>
    </div>
  );
}

function NoteDetails({ note: n, courses, color, course, onClose }: { note: PlannerNote; courses: Course[]; color: string; course?: string; onClose: () => void }) {
  const api = useApi();
  const refresh = useCalendarRefresh();
  const [editing, setEditing] = useState(false);
  const [failed, setFailed] = useState<Error | null>(null);
  const changed = () => {
    refresh();
    onClose();
  };
  const remove = async () => {
    setFailed(null);
    try {
      await api.deletePlannerNote(n.id);
      changed();
    } catch (err) {
      setFailed(err as Error);
    }
  };
  if (editing) return <EditNoteForm courses={courses} note={{ id: n.id, title: n.title, day: dateKey(new Date(n.todo_date)), courseId: n.course_id }} onSaved={changed} onCancel={() => setEditing(false)} />;
  return (
    <div className="space-y-3 text-sm">
      <Heading title={n.title} color={color} calendar={[t('Note'), course].filter(Boolean).join(' · ')}>
        <p className="mt-2 first-letter:uppercase">{dayOf(n.todo_date)}</p>
        {n.description && <p className="mt-2 whitespace-pre-wrap">{n.description}</p>}
      </Heading>
      {failed && <ErrorMessage error={failed} />}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setEditing(true)} aria-label={t('Edit note {name}', { name: n.title })} className={buttonClass('secondary', 'sm')}>
          {t('Edit')}
        </button>
        <button type="button" onClick={remove} aria-label={t('Delete note {name}', { name: n.title })} className={buttonClass('secondary', 'sm')}>
          {t('Delete')}
        </button>
      </div>
    </div>
  );
}
