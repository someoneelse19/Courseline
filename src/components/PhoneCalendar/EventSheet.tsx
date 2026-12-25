import { useState, type FormEvent, type ReactNode } from 'react';
import type { CalendarEvent, Course, PlannerNote } from '../../api/types';
import { useApi } from '../../context/AuthContext';
import { useUnsaved } from '../../context/TrailContext';
import { t } from '../../i18n';
import { dateKey, inSeries, personalEventFields, personalEventInput, REPEAT_MAX, REPEATS, type PersonalEventFields, type Repeat } from '../../lib/calendar';
import { UiIcon } from '../icons';
import { barButton, RowGroup, Sheet } from '../Sheet';
import { Select } from '../Select';
import { changedInCanvas, TypedBack } from '../TypedBack';
import { ErrorMessage } from '../ui';
import { Switch } from '../Switch';
import { Segmented } from '../Segmented';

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

/** Its two tabs' fields. */
type SheetFields = PersonalEventFields & { kind: 'event' | 'note'; course: string };

/**
 * New event or note, or a change to one of the student's own. A new one starts on `day`, from the timeline at
 * `minute`; its two tabs are Event and Note, as Apple's are Event and Reminder. Both are one form, sharing the title and
 * the day, so going from one to the other loses nothing.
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
  const api = useApi();
  const [initial] = useState((): SheetFields => {
    const other = { kind: note ? ('note' as const) : ('event' as const), course: note?.course_id != null ? String(note.course_id) : '' };
    if (event) return { ...personalEventFields(event), ...other };
    // The next full hour, as on the iPhone; one that would end after midnight ends just before it.
    const start = minute ?? Math.min(23, new Date().getHours() + 1) * 60;
    const date = note ? dateKey(new Date(note.todo_date)) : day;
    return { ...other, title: note?.title ?? '', date, start: clock(start), end: start >= 23 * 60 ? '23:59' : clock(start + 60), location: '', allDay: false, repeat: 'none', count: 8 };
  });
  const typed = useUnsaved(event ? `sheet event ${event.id}` : note ? `sheet note ${note.id}` : `new on ${day}`, initial);
  const { value: fields, change } = typed;
  const { kind, course } = fields;
  const { busy, failed, save, clear } = useSave(typed.send, onSaved);
  const input = personalEventInput(fields);
  const ready = kind === 'event' ? !!input : !!fields.title.trim() && !!fields.date;

  const saveNote = () => {
    // Noon local time, so the note stays on the chosen day in any time zone Canvas reads it in.
    const to = { title: fields.title.trim(), todo_date: new Date(`${fields.date}T12:00:00`).toISOString() };
    return note ? api.updatePlannerNote(note.id, { ...to, course_id: course ? Number(course) : null }) : api.createPlannerNote({ ...to, ...(course ? { course_id: Number(course) } : {}) });
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    if (kind === 'note') void save(saveNote);
    else if (input) void save(() => (event ? api.updatePersonalEvent(event.id, input, inSeries(event) ? 'one' : undefined) : api.createPersonalEvent(userId, input)));
  };

  const title =
    !event && !note && notes ? (
      <Segmented
        label={t('New')}
        options={[
          { value: 'event', label: t('Event') },
          { value: 'note', label: t('Note') },
        ]}
        value={kind}
        onChange={(kind) => change({ kind })}
        className="mx-auto w-48"
      />
    ) : event ? (
      t('Edit event')
    ) : note ? (
      t('Edit note')
    ) : (
      t('New event')
    );
  const name = kind === 'event' ? t('Event title') : t('Note');
  return (
    <Sheet title={title} label={typeof title === 'string' ? title : t('New event or note')} onClose={onClose} action={<SaveButton label={event || note ? t('Save') : kind === 'event' ? t('Add event') : t('Add note')} disabled={busy || !ready} />}>
      <form id={FORM} data-typed={typed.typed || undefined} {...(busy && { inert: '' })} onSubmit={submit} onReset={typed.forget}>
        <TypedBack back={typed.back} failed={typed.failed} restart={() => (typed.restart(), clear())} changed={event || note ? changedInCanvas() : undefined} day={!event && !note && fields.date !== day ? fields.date : undefined} className="px-4 pb-4" />
        <RowGroup>
          <input value={fields.title} onChange={(e) => change({ title: e.target.value })} placeholder={name} aria-label={name} required className={`${bare} block w-full px-4 py-3`} />
          {kind === 'event' && (
            <input value={fields.location} onChange={(e) => change({ location: e.target.value })} placeholder={t('Location (optional)')} aria-label={t('Location (optional)')} className={`${bare} block w-full px-4 py-3`} />
          )}
        </RowGroup>
        {kind === 'event' ? <EventRows fields={fields} change={change} event={event} /> : <NoteRows courses={courses} date={fields.date} onDate={(date) => change({ date })} course={course} onCourse={(course) => change({ course })} />}
        {failed && <ErrorMessage action error={failed} />}
      </form>
    </Sheet>
  );
}

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

function EventRows({ fields, change, event }: { fields: PersonalEventFields; change: (next: Partial<PersonalEventFields>) => void; event?: CalendarEvent }) {
  /** Another start keeps how long it lasts. */
  const setStart = (start: string) => {
    const long = minutes(fields.end) - minutes(fields.start);
    change({ start, end: start && long > 0 ? clock(Math.min(24 * 60 - 1, minutes(start) + long)) : fields.end });
  };
  const backwards = !fields.allDay && !!fields.start && !!fields.end && fields.end <= fields.start;
  return (
    <>
      <RowGroup>
        <Row label={t('All day')}>
          <Switch checked={!!fields.allDay} onChange={(allDay) => change({ allDay })} />
        </Row>
        <Row label={t('Day')}>
          <input type="date" value={fields.date} onChange={(e) => change({ date: e.target.value })} required className={pick} />
        </Row>
        {!fields.allDay && (
          <>
            <Row label={t('Starts')}>
              <input type="time" value={fields.start} onChange={(e) => setStart(e.target.value)} required className={pick} />
            </Row>
            <Row label={t('Ends')}>
              <input type="time" value={fields.end} onChange={(e) => change({ end: e.target.value })} required className={`${pick} ${backwards ? 'text-red-700 line-through dark:text-red-400' : ''}`} />
            </Row>
          </>
        )}
      </RowGroup>
      {backwards && <p className="-mt-3 mb-4 px-4 text-sm text-red-700 dark:text-red-400">{t('The end must be after the start.')}</p>}
      {!event && (
        <RowGroup>
          <Row label={t('Repeats')}>
            <Select inRow label={t('Repeats')} value={fields.repeat ?? 'none'} onChange={(repeat) => change({ repeat })} options={REPEATS.map((r) => ({ value: r, label: repeatName(r) }))} />
          </Row>
          {fields.repeat && fields.repeat !== 'none' && (
            <Row label={t('times in all')}>
              <input type="number" inputMode="numeric" min={2} max={REPEAT_MAX} value={fields.count ?? 8} onChange={(e) => change({ count: Number(e.target.value) })} className={`${pick} w-20 text-right`} />
            </Row>
          )}
        </RowGroup>
      )}
      {event && inSeries(event) && <p className="px-4 pb-4 text-sm text-muted">{t('Changes this event only, not the rest of the series.')}</p>}
    </>
  );
}

function NoteRows({ courses, date, onDate, course, onCourse }: { courses: Course[]; date: string; onDate: (date: string) => void; course: string; onCourse: (course: string) => void }) {
  return (
    <RowGroup>
      <Row label={t('Day')}>
        <input type="date" value={date} onChange={(e) => onDate(e.target.value)} required className={pick} />
      </Row>
      <Row label={t('Course')}>
        <Select inRow label={t('Course')} className="max-w-52" value={course} onChange={onCourse} options={[{ value: '', label: t('No course') }, ...courses.map((c) => ({ value: String(c.id), label: c.name ?? c.course_code ?? '' }))]} />
      </Row>
    </RowGroup>
  );
}

function useSave(send: (run: () => Promise<unknown>) => Promise<unknown>, onSaved: () => void) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<Error | null>(null);
  const save = async (run: () => Promise<unknown>) => {
    setBusy(true);
    setFailed(null);
    try {
      await send(run);
      onSaved();
    } catch (err) {
      setFailed(err as Error);
      setBusy(false);
    }
  };
  return { busy, failed, save, clear: () => setFailed(null) };
}
