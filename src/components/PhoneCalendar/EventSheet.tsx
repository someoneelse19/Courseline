import { useState, type FormEvent, type ReactNode } from 'react';
import type { CalendarEvent, Course, PlannerNote } from '../../api/types';
import { useApi } from '../../context/AuthContext';
import { t } from '../../i18n';
import { dateKey, inSeries, personalEventFields, personalEventInput, REPEAT_MAX, REPEATS, type PersonalEventFields, type Repeat } from '../../lib/calendar';
import { UiIcon } from '../icons';
import { barButton, RowGroup, Sheet } from '../Sheet';
import { ErrorMessage } from '../ui';

const FORM = 'phone-calendar-form';
const pad = (n: number) => String(n).padStart(2, '0');
const clock = (minute: number) => `${pad(Math.floor(minute / 60) % 24)}:${pad(minute % 60)}`;
const repeatName = (r: Repeat) => ({ none: t('Does not repeat'), daily: t('Every day'), weekly: t('Every week'), biweekly: t('Every two weeks'), monthly: t('Every month') })[r];

/** What a field in a row looks like: no box of its own, the row is one. */
const bare = 'min-w-0 bg-transparent text-base outline-none';
const pick = 'rounded-md bg-fill px-2 py-1 text-base';

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex min-h-12 items-center gap-3 px-4 py-1.5">
      <span className="flex-1">{label}</span>
      {children}
    </label>
  );
}

function SaveButton({ label, disabled }: { label: string; disabled: boolean }) {
  return (
    <button type="submit" form={FORM} disabled={disabled} aria-label={label} title={label} className={`${barButton} bg-accent-600! text-white! disabled:bg-fill! disabled:text-muted!`}>
      <UiIcon name="check" />
    </button>
  );
}

/**
 * New event or note, or a change to one of the student's own. A new one starts on `day`, from the timeline at
 * `minute`; its two tabs are Event and Note, as Apple's are Event and Reminder.
 */
export function EventSheet({
  userId,
  courses,
  day,
  minute,
  event,
  note,
  notes,
  onSaved,
  onClose,
}: {
  userId: number;
  courses: Course[];
  day: string;
  minute?: number;
  event?: CalendarEvent;
  note?: PlannerNote;
  /** Whether this school has notes. */
  notes: boolean;
  onSaved: () => void;
  onClose: () => void;
}) {
  const [kind, setKind] = useState<'event' | 'note'>(note ? 'note' : 'event');
  const fresh = !event && !note;
  const title =
    fresh && notes ? (
      <span role="group" aria-label={t('New')} className="mx-auto grid w-48 grid-cols-2 rounded-full bg-fill p-0.5 text-sm">
        {(['event', 'note'] as const).map((k) => (
          <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className={`rounded-full py-1 ${kind === k ? 'bg-surface shadow-sm' : 'text-muted'}`}>
            {k === 'event' ? t('Event') : t('Note')}
          </button>
        ))}
      </span>
    ) : event ? (
      t('Edit event')
    ) : note ? (
      t('Edit note')
    ) : (
      t('New event')
    );
  return kind === 'event' ? (
    <EventForm title={title} userId={userId} day={day} minute={minute} event={event} onSaved={onSaved} onClose={onClose} />
  ) : (
    <NoteForm title={title} courses={courses} day={day} note={note} onSaved={onSaved} onClose={onClose} />
  );
}

function EventForm({ title, userId, day, minute, event, onSaved, onClose }: { title: ReactNode; userId: number; day: string; minute?: number; event?: CalendarEvent; onSaved: () => void; onClose: () => void }) {
  const api = useApi();
  const [fields, setFields] = useState<PersonalEventFields>(() => {
    if (event) return personalEventFields(event);
    // The next full hour, as on the iPhone; one that would end after midnight ends just before it.
    const start = minute ?? Math.min(23, new Date().getHours() + 1) * 60;
    return { title: '', date: day, start: clock(start), end: start >= 23 * 60 ? '23:59' : clock(start + 60), location: '', allDay: false, repeat: 'none', count: 8 };
  });
  const { busy, failed, save } = useSave(onSaved);
  const input = personalEventInput(fields);
  const set = (key: keyof PersonalEventFields) => (e: { target: { value: string } }) => setFields((f) => ({ ...f, [key]: e.target.value }));
  const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
  /** Another start keeps how long it lasts. */
  const setStart = (e: { target: { value: string } }) => {
    const start = e.target.value;
    setFields((f) => {
      const long = minutes(f.end) - minutes(f.start);
      return { ...f, start, end: start && long > 0 ? clock(Math.min(24 * 60 - 1, minutes(start) + long)) : f.end };
    });
  };
  const backwards = !fields.allDay && !!fields.start && !!fields.end && fields.end <= fields.start;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (input) void save(() => (event ? api.updatePersonalEvent(event.id, input, inSeries(event) ? 'one' : undefined) : api.createPersonalEvent(userId, input)));
  };

  return (
    <Sheet title={title} onClose={onClose} action={<SaveButton label={event ? t('Save') : t('Add event')} disabled={busy || !input} />}>
      <form id={FORM} onSubmit={submit}>
        <RowGroup>
          <input value={fields.title} onChange={set('title')} placeholder={t('Event title')} aria-label={t('Event title')} required className={`${bare} block w-full px-4 py-3`} />
          <input value={fields.location} onChange={set('location')} placeholder={t('Location (optional)')} aria-label={t('Location (optional)')} className={`${bare} block w-full px-4 py-3`} />
        </RowGroup>
        <RowGroup>
          <Row label={t('All day')}>
            <Switch checked={!!fields.allDay} onChange={(allDay) => setFields((f) => ({ ...f, allDay }))} />
          </Row>
          <Row label={t('Day')}>
            <input type="date" value={fields.date} onChange={set('date')} required className={pick} />
          </Row>
          {!fields.allDay && (
            <>
              <Row label={t('Starts')}>
                <input type="time" value={fields.start} onChange={setStart} required className={pick} />
              </Row>
              <Row label={t('Ends')}>
                <input type="time" value={fields.end} onChange={set('end')} required className={`${pick} ${backwards ? 'text-red-700 line-through dark:text-red-400' : ''}`} />
              </Row>
            </>
          )}
        </RowGroup>
        {backwards && <p className="-mt-3 mb-4 px-4 text-sm text-red-700 dark:text-red-400">{t('The end must be after the start.')}</p>}
        {!event && (
          <RowGroup>
            <Row label={t('Repeats')}>
              <select value={fields.repeat ?? 'none'} onChange={(e) => setFields((f) => ({ ...f, repeat: e.target.value as Repeat }))} className={pick}>
                {REPEATS.map((r) => (
                  <option key={r} value={r}>
                    {repeatName(r)}
                  </option>
                ))}
              </select>
            </Row>
            {fields.repeat && fields.repeat !== 'none' && (
              <Row label={t('times in all')}>
                <input type="number" inputMode="numeric" min={2} max={REPEAT_MAX} value={fields.count ?? 8} onChange={(e) => setFields((f) => ({ ...f, count: Number(e.target.value) }))} className={`${pick} w-20 text-right`} />
              </Row>
            )}
          </RowGroup>
        )}
        {event && inSeries(event) && <p className="px-4 pb-4 text-sm text-muted">{t('Changes this event only, not the rest of the series.')}</p>}
        {failed && <ErrorMessage error={failed} />}
      </form>
    </Sheet>
  );
}

function NoteForm({ title, courses, day, note, onSaved, onClose }: { title: ReactNode; courses: Course[]; day: string; note?: PlannerNote; onSaved: () => void; onClose: () => void }) {
  const api = useApi();
  const [text, setText] = useState(note?.title ?? '');
  const [date, setDate] = useState(note ? dateKey(new Date(note.todo_date)) : day);
  const [course, setCourse] = useState(note?.course_id != null ? String(note.course_id) : '');
  const { busy, failed, save } = useSave(onSaved);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim() || !date) return;
    // Noon local time, so the note stays on the chosen day in any time zone Canvas reads it in.
    const change = { title: text.trim(), todo_date: new Date(`${date}T12:00:00`).toISOString() };
    void save(() => (note ? api.updatePlannerNote(note.id, { ...change, course_id: course ? Number(course) : null }) : api.createPlannerNote({ ...change, ...(course ? { course_id: Number(course) } : {}) })));
  };
  return (
    <Sheet title={title} onClose={onClose} action={<SaveButton label={note ? t('Save') : t('Add note')} disabled={busy || !text.trim() || !date} />}>
      <form id={FORM} onSubmit={submit}>
        <RowGroup>
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder={t('Note')} aria-label={t('Note')} required className={`${bare} block w-full px-4 py-3`} />
        </RowGroup>
        <RowGroup>
          <Row label={t('Day')}>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required className={pick} />
          </Row>
          <Row label={t('Course')}>
            <select value={course} onChange={(e) => setCourse(e.target.value)} className={`${pick} max-w-52`}>
              <option value="">{t('No course')}</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name ?? c.course_code}
                </option>
              ))}
            </select>
          </Row>
        </RowGroup>
        {failed && <ErrorMessage error={failed} />}
      </form>
    </Sheet>
  );
}

function useSave(onSaved: () => void) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<Error | null>(null);
  const save = async (send: () => Promise<unknown>) => {
    setBusy(true);
    setFailed(null);
    try {
      await send();
      onSaved();
    } catch (err) {
      setFailed(err as Error);
      setBusy(false);
    }
  };
  return { busy, failed, save };
}

/** An on/off switch, as on the iPhone. Inside a <label> that names it. */
export function Switch({ checked, onChange }: { checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <span className="relative inline-flex h-7 w-12 shrink-0">
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer absolute inset-0 z-10 cursor-pointer opacity-0" />
      <span aria-hidden className="h-full w-full rounded-full bg-fill-strong transition-colors peer-checked:bg-green-500 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent-500 motion-reduce:transition-none" />
      <span aria-hidden className="absolute top-0.5 left-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5 motion-reduce:transition-none" />
    </span>
  );
}
