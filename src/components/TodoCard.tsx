import { useEffect, useRef, useState, type FormEvent, type MutableRefObject, type Ref, type RefObject } from 'react';
import { Link } from 'react-router-dom';
import type { Course, PlannerItem } from '../api/types';
import { useApi, useAuth } from '../context/AuthContext';
import { usePhone } from '../hooks/usePhone';
import { useMissingSubmissions, usePlannerItems } from '../hooks/useCanvasData';
import type { Failing } from '../hooks/useDashboardFailure';
import { t, tc } from '../i18n';
import { dateKey } from '../lib/calendar';
import { isPlannerDone, plannerRoute, plannerTitle, TODO_DAYS, todoSpan, upcomingTodo } from '../lib/dashboard';
import { formatDue } from '../lib/format';
import { canvasLink, canvasLinkRoute } from '../lib/html';
import { loadFailure } from '../lib/loadFailure';
import { AddButton } from './AddButton';
import { UiIcon } from './icons';
import { Select } from './Select';
import { ask, discardFirst } from './Question';
import { changedInCanvas, TypedBack } from './TypedBack';
import { actionsClass, buttonClass, Card, EmptyState, ErrorMessage, ExternalLabel, fieldClass, ghostEndClass, iconButtonClass, RemoveButton, Spinner } from './ui';
import { useKept, useUnsaved, type Typed } from '../context/TrailContext';

/**
 * Gives the focus to `button` when what had it is gone from the page (a form that closed, a note that was deleted), not
 * when the student is somewhere else by then. Always a button: a field would open a phone's keyboard again.
 */
function handFocus(button: HTMLElement | null | undefined) {
  if (document.activeElement === document.body) button?.focus({ preventScroll: true });
}

/** How long (ms) the missing work or the week waits for the other. */
const PATIENCE = 2000;

/**
 * The dashboard's To do: past-due work not handed in (Missing), then Canvas's planner for the next week (assignments,
 * quizzes, discussions, pages, the student's notes), the first few not done until "Show all", which ends with the done
 * ones; each with a checkbox that marks it done in Canvas; notes can be
 * changed or deleted, and a form adds one: from the end of the card, or on a phone from a + in its title's line, with the
 * form right under it. Token mode only; hidden when the school has no planner, and with nothing to show while `failing`
 * says `all` (not while a note is being written).
 */
export function TodoCard({ courses, failing = null }: { courses: Course[]; failing?: Failing }) {
  const { source } = useAuth();
  const { start, end } = todoSpan(new Date());
  const items = usePlannerItems(start, end);
  const missing = useMissingSubmissions();
  const phone = usePhone();
  const [adding, setAdding] = useState(false);
  // The note just added, until the list has it: what is on screen may be from before it, or still on its way. By its
  // number, and only on a day of this week, so that nothing else ever opens the list.
  const added = useRef<number | null>(null);
  // The button is gone while the form is open: when that closes, the one that comes back gets the focus the form had.
  const opener = useRef<HTMLButtonElement>(null);
  const opened = useRef(false);
  useEffect(() => {
    if (!adding && opened.current) handFocus(opener.current);
    opened.current = adding;
  }, [adding]);

  // Shown once, when the missing work and the week have both come (or failed): one after the other would push down what is
  // below twice. One that does not answer holds the other back for PATIENCE at most.
  const come = [items, missing].filter((q) => q.data !== undefined || q.error).length;
  const [ready, setReady] = useState(come === 2);
  if (come === 2 && !ready) setReady(true);
  useEffect(() => {
    if (ready || come === 0) return;
    const timer = setTimeout(() => setReady(true), PATIENCE);
    return () => clearTimeout(timer);
  }, [ready, come]);

  if (source !== 'token' || items.data === null) return null;
  // An empty copy from the last visit is not "Nothing to do" while loading fails.
  const empty = !items.data || upcomingTodo(items.data, startOfToday(), TODO_DAYS).length === 0;
  if (failing === 'all' && empty && !missing.data?.length && !adding) return null;
  const failed = failing ? undefined : items.error ? items : loadFailure(missing.error) ? missing : undefined;
  return (
    <Card title={t('To do')} action={phone && !adding && <AddButton label={t('Add a note')} inCard onClick={() => setAdding(true)} buttonRef={opener} />} className="mb-4 md:mb-6">
      <div className="flex flex-col">
        {ready && <MissingWork courses={courses} />}
        {ready && failed && <ErrorMessage error={failed.error!} onRetry={failed.refetch} />}
        {/* No "Nothing to do" under what failed. */}
        {!ready ? <Spinner /> : (failed || failing === 'all') && empty ? null : !items.data ? <Spinner /> : <TodoList items={items.data} courses={courses} opener={opener} added={added} onChange={items.refetch} />}
        <NewNote
          opener={phone ? undefined : opener}
          courses={courses}
          open={adding}
          onOpen={setAdding}
          onAdded={(id, date) => {
            if (upcomingTodo([{ plannable_date: date } as PlannerItem], startOfToday(), TODO_DAYS).length) added.current = id;
            items.refetch();
          }}
        />
      </div>
    </Card>
  );
}

/** The line under a title: the date, always whole, then the course, cut when there is no room for it. */
function WhenAndWhere({ when, where }: { when: string | null; where?: string | null }) {
  return (
    <p className="flex text-xs text-muted">
      {when && <span className="shrink-0 whitespace-pre">{where ? `${when} · ` : when}</span>}
      {where && <span className="truncate">{where}</span>}
    </p>
  );
}

/** Rows shown before "Show all", of the missing work and of the rest. */
const SHORT = 5;

/** Past-due work the student has not handed in, in the courses shown, oldest due first. Nothing when there is none. */
export function MissingWork({ courses }: { courses: Course[] }) {
  const missing = useMissingSubmissions();
  const [all, setAll] = useKept('missing', false);
  const nameOf = new Map(courses.map((c) => [Number(c.id), c.name ?? c.course_code ?? '']));
  const list = (missing.data ?? []).filter((a) => nameOf.has(Number(a.course_id))).sort((a, b) => String(a.due_at ?? '').localeCompare(String(b.due_at ?? '')));
  if (!list.length) return null;
  const shown = all ? list : list.slice(0, SHORT);
  return (
    <section aria-label={tc('Missing', 'many')} className="mb-4">
      <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-red-700 dark:text-red-400">
        {tc('Missing', 'many')} · {list.length}
      </h3>
      <ul className="-mx-2 space-y-0.5">
        {shown.map((a) => (
          <li key={String(a.id)} className="flex items-center gap-3 rounded-md px-2 py-1.5 hover:bg-fill">
            {/* As wide as a checkbox, so the names line up with the rest. */}
            <span aria-hidden className="flex w-4 shrink-0 justify-center">
              <span className="h-2 w-2 rounded-full bg-red-600" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">
                <Link to={`/courses/${a.course_id}/assignments/${a.id}`} className="hover:underline">
                  {a.name}
                </Link>
              </p>
              <WhenAndWhere when={a.due_at ? t('Was due {date}', { date: formatDue(a.due_at) }) : null} where={nameOf.get(Number(a.course_id))} />
            </div>
          </li>
        ))}
      </ul>
      {list.length > SHORT && (
        <button type="button" onClick={() => setAll(!all)} className={`mt-1 ${ghostEndClass}`}>
          {all ? t('Show less') : t('Show all ({n})', { n: list.length })}
        </button>
      )}
    </section>
  );
}

/** The week's list. `added`: the number of the note just added, until it is in the list. */
function TodoList({ items, courses, opener, added, onChange }: { items: PlannerItem[]; courses: Course[]; opener: RefObject<HTMLButtonElement>; added: MutableRefObject<number | null>; onChange: () => void }) {
  const api = useApi();
  const { baseUrl } = useAuth();
  const [editing, setEditing] = useState<string | null>(null);
  // Ticks the student just made, shown at once while Canvas saves them.
  const [ticked, setTicked] = useState<Record<string, boolean>>({});
  const [failed, setFailed] = useState<Error | null>(null);
  // Whether each thing ticked or unticked here was done before that: it keeps its place, so a wrong tap can be undone.
  const [before, setBefore] = useState<Record<string, boolean>>({});
  const [all, setAll] = useKept('todo', false);
  const keyOf = (i: PlannerItem) => `${i.plannable_type}:${i.plannable_id}`;
  const list = upcomingTodo(items, startOfToday(), TODO_DAYS);
  const wasDone = (i: PlannerItem) => before[keyOf(i)] ?? isPlannerDone(i);
  const open = list.filter((i) => !wasDone(i));
  const shown = all ? [...open, ...list.filter(wasDone)] : open.slice(0, SHORT);
  // A note put on another day may be past the first few: with that many, the whole list opens, or it would look lost.
  const showNote = () => void (open.length >= SHORT && setAll(true));
  // One just added opens it when it has come and is past them.
  useEffect(() => {
    const note = list.find((i) => i.plannable_type === 'planner_note' && Number(i.plannable_id) === added.current);
    if (!note) return;
    added.current = null;
    if (!shown.includes(note)) setAll(true);
  });

  // Each note's pencil, by the note. It is gone while the note is being changed, and comes back with the focus.
  const pencils = useRef(new Map<string, HTMLButtonElement>()).current;
  const edited = useRef<string | null>(null);
  useEffect(() => {
    if (edited.current && edited.current !== editing) handFocus(pencils.get(edited.current));
    edited.current = editing;
  }, [editing, pencils]);
  // A note that is deleted, or put on a day that is not shown, leaves the list with the next answer from Canvas: the
  // focus goes to the note after it, else the one before, else to "Add a note".
  const leaving = useRef<{ note: string; next: string[] } | null>(null);
  const mayLeave = (note: string) => {
    const notes = shown.filter((i) => i.plannable_type === 'planner_note').map(keyOf);
    const at = notes.indexOf(note);
    leaving.current = { note, next: [...notes.slice(at + 1), ...notes.slice(0, at).reverse()] };
  };
  useEffect(() => {
    const left = leaving.current;
    if (!left || shown.some((i) => keyOf(i) === left.note)) return;
    leaving.current = null;
    const next = left.next.find((n) => pencils.has(n));
    handFocus(next ? pencils.get(next) : opener.current);
  }, [items, pencils, opener]);

  if (list.length === 0) return <EmptyState>{t('Nothing to do this week.')}</EmptyState>;

  const toggle = async (item: PlannerItem, done: boolean) => {
    setBefore((m) => ({ [keyOf(item)]: isPlannerDone(item), ...m }));
    setTicked((m) => ({ ...m, [keyOf(item)]: done }));
    setFailed(null);
    try {
      await api.setPlannerDone(item, done);
      onChange();
    } catch (err) {
      setTicked((m) => ({ ...m, [keyOf(item)]: !done }));
      setFailed(err as Error);
    }
  };
  const removeNote = async (item: PlannerItem, name: string) => {
    if (!(await ask({ text: t('Delete the note “{name}”? This cannot be undone.', { name }), action: t('Delete') }))) return;
    setFailed(null);
    try {
      await api.deletePlannerNote(item.plannable_id);
      mayLeave(keyOf(item));
      onChange();
    } catch (err) {
      setFailed(err as Error);
    }
  };

  return (
    <>
      {failed && <ErrorMessage action error={failed} />}
      {!shown.length && <EmptyState>{t('Nothing left to do this week.')}</EmptyState>}
      <ul className="-mx-2 space-y-0.5">
        {shown.map((item) => {
          const done = ticked[keyOf(item)] ?? isPlannerDone(item);
          const title = plannerTitle(item);
          const link = canvasLink(item.html_url, baseUrl);
          const route = plannerRoute(item) ?? (link ? canvasLinkRoute(link) : null);
          const external = !route && item.html_url ? new URL(item.html_url, baseUrl ?? undefined).href : null;
          if (editing === keyOf(item))
            return (
              <li key={keyOf(item)} className="mx-2 my-2 rounded-lg bg-surface-2 p-3">
                <EditNoteForm
                  focus
                  courses={courses}
                  note={{ id: Number(item.plannable_id), title, day: noteDay(item), courseId: item.course_id }}
                  onCancel={() => setEditing(null)}
                  onSaved={() => {
                    mayLeave(keyOf(item));
                    showNote();
                    setEditing(null);
                    onChange();
                  }}
                />
              </li>
            );
          return (
            <li key={keyOf(item)} className="flex items-center gap-3 rounded-md px-2 py-1.5 hover:bg-fill">
              <input
                type="checkbox"
                checked={done}
                onChange={(e) => toggle(item, e.target.checked)}
                aria-label={done ? t('Mark {name} as not done', { name: title }) : t('Mark {name} as done', { name: title })}
               
              />
              <div className="min-w-0 flex-1">
                <p className={`truncate text-sm font-medium ${done ? 'text-muted line-through' : ''}`}>
                  {route ? (
                    <Link to={route} className="hover:underline">
                      {title}
                    </Link>
                  ) : external ? (
                    <a href={external} target="_blank" rel="noreferrer" className="hover:underline">
                      <ExternalLabel>{title}</ExternalLabel>
                    </a>
                  ) : (
                    title
                  )}
                </p>
                <WhenAndWhere when={formatDue(item.plannable_date)} where={item.plannable_type === 'planner_note' ? t('Note') : item.context_name} />
              </div>
              {item.plannable_type === 'planner_note' && (
                <>
                  <button ref={(el) => void (el ? pencils.set(keyOf(item), el) : pencils.delete(keyOf(item)))} type="button" onClick={() => setEditing(keyOf(item))} aria-label={t('Edit note {name}', { name: title })} title={t('Edit note {name}', { name: title })} className={iconButtonClass()}>
                    <UiIcon name="pencil" className="h-3.5 w-3.5" />
                  </button>
                  <RemoveButton label={t('Delete note {name}', { name: title })} onClick={() => void removeNote(item, title)} />
                </>
              )}
            </li>
          );
        })}
      </ul>
      {(all ? open.length > SHORT || list.length > open.length : list.length > shown.length) && (
        <button type="button" onClick={() => setAll(!all)} className={`mt-1 ${ghostEndClass}`}>
          {all ? t('Show less') : t('Show all ({n})', { n: list.length })}
        </button>
      )}
    </>
  );
}

function startOfToday(): Date {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/** The day a note is on, for its date field (local). */
function noteDay(item: PlannerItem): string {
  const at = item.plannable.todo_date ?? item.plannable_date;
  return at ? dateKey(new Date(at)) : dateKey(new Date());
}

/** "Add a note": a title, a day and, optionally, a course; saved to Canvas's planner. */
function NewNote({ opener, courses, open, onOpen, onAdded }: { opener?: Ref<HTMLButtonElement>; courses: Course[]; open: boolean; onOpen: (open: boolean) => void; onAdded: (id: number, date: string) => void }) {
  if (!open)
    return (
      // On a phone, the + in the card's title row.
      <div className="max-md:hidden">
        <button ref={opener} type="button" onClick={() => onOpen(true)} className={`mt-3 ${ghostEndClass}`}>
          {t('Add a note')}
        </button>
      </div>
    );
  return (
    // First on a phone, under the + that opened it; the same form if the phone is turned.
    <div className="mt-3 max-md:order-first max-md:mb-3 max-md:mt-0 rounded-lg bg-surface-2 p-3">
      <AddNoteForm
        focus
        courses={courses}
        onCancel={() => onOpen(false)}
        onAdded={(id, date) => {
          onOpen(false);
          onAdded(id, date);
        }}
      />
    </div>
  );
}

interface NoteFields {
  title: string;
  date: string;
  course: string;
}

/** The form for a new To Do note, on `day` ("YYYY-MM-DD") or today. `focus`: its first field has it. `typed`: as in PersonalEventForm. */
export function AddNoteForm({ focus, courses, day, onAdded, onCancel, typed }: { focus?: boolean; courses: Course[]; day?: string; onAdded: (id: number, date: string) => void; onCancel: () => void; typed?: Typed<NoteFields> }) {
  const api = useApi();
  return (
    <NoteForm
      focus={focus}
      courses={courses}
      keepAs={`new note ${day ?? dateKey(new Date())}`}
      initial={{ title: '', date: day ?? dateKey(new Date()), course: '' }}
      submitLabel={t('Add note')}
      onCancel={onCancel}
      typed={typed}
      onSubmit={async (note) => {
        const made = await api.createPlannerNote({ title: note.title, todo_date: note.todo_date, ...(note.course_id ? { course_id: note.course_id } : {}) });
        onAdded(Number(made.id), note.todo_date);
      }}
    />
  );
}

/** The form to change a To Do note: here, and in the calendar on a computer. `focus`: as in AddNoteForm. */
export function EditNoteForm({ focus, courses, note, onSaved, onCancel }: { focus?: boolean; courses: Course[]; note: { id: number; title: string; day: string; courseId?: number | null }; onSaved: () => void; onCancel: () => void }) {
  const api = useApi();
  return (
    <NoteForm
      focus={focus}
      courses={courses}
      keepAs={`note ${note.id}`}
      changedNote={changedInCanvas()}
      initial={{ title: note.title, date: note.day, course: note.courseId != null ? String(note.courseId) : '' }}
      submitLabel={t('Save')}
      onCancel={onCancel}
      onSubmit={async (to) => {
        await api.updatePlannerNote(note.id, { title: to.title, todo_date: to.todo_date, course_id: to.course_id ?? null });
        onSaved();
      }}
    />
  );
}

/** A note's title, day and course, to add or to change one. `onSubmit` throwing keeps the form, with the error. */
function NoteForm({
  focus,
  courses,
  keepAs,
  changedNote,
  initial,
  submitLabel,
  onSubmit,
  onCancel,
  typed: given,
}: {
  focus?: boolean;
  courses: Course[];
  /** As in RichTextOverlay. */
  keepAs: string;
  changedNote?: string;
  initial: NoteFields;
  submitLabel: string;
  onSubmit: (note: { title: string; todo_date: string; course_id?: number }) => Promise<void>;
  onCancel: () => void;
  typed?: Typed<NoteFields>;
}) {
  const own = useUnsaved<NoteFields>(given ? null : keepAs, initial);
  const typed = given ?? own;
  const { title, date, course } = typed.value;
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<Error | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    setFailed(null);
    try {
      // Noon local time, so the note stays on the chosen day in any time zone Canvas reads it in.
      await typed.send(() => onSubmit({ title: title.trim(), todo_date: new Date(`${date}T12:00:00`).toISOString(), ...(course ? { course_id: Number(course) } : {}) }));
    } catch (err) {
      setFailed(err as Error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form data-typed={typed.typed || undefined} {...(busy && { inert: '' })} onSubmit={submit} onReset={typed.forget} className="space-y-3">
      <TypedBack back={typed.back} failed={typed.failed} restart={() => (typed.restart(), setFailed(null))} changed={changedNote} day={!changedNote && date !== initial.date ? date : undefined} />
      <div className="flex flex-wrap gap-2">
        <input autoFocus={focus} value={title} onChange={(e) => typed.change({ title: e.target.value })} placeholder={t('Note')} aria-label={t('Note')} required className={`${fieldClass} min-w-40 flex-1 px-2 py-1.5`} />
        <input type="date" value={date} onChange={(e) => typed.change({ date: e.target.value })} aria-label={t('Day')} required className={`${fieldClass} px-2 py-1.5`} />
        <Select label={t('Course')} value={course} onChange={(course) => typed.change({ course })} options={[{ value: '', label: t('No course') }, ...courses.map((c) => ({ value: String(c.id), label: c.name ?? c.course_code ?? '' }))]} />
      </div>
      {failed && <ErrorMessage action error={failed} />}
      <div className={actionsClass}>
        <button type="button" onClick={() => discardFirst(typed.typed, () => (typed.forget(), onCancel()))} className={buttonClass('secondary', 'sm')}>
          {t('Cancel')}
        </button>
        <button type="submit" disabled={busy || !title.trim()} className={buttonClass('primary', 'sm')}>
          {submitLabel}
        </button>
      </div>
    </form>
  );
}
