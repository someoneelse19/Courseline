import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import type { Course, PlannerItem } from '../api/types';
import { useApi, useAuth } from '../context/AuthContext';
import { usePlannerItems } from '../hooks/useCanvasData';
import { t } from '../i18n';
import { dateKey } from '../lib/calendar';
import { isPlannerDone, plannerRoute, plannerTitle, upcomingTodo } from '../lib/dashboard';
import { formatDue } from '../lib/format';
import { canvasLink, canvasLinkRoute } from '../lib/html';
import { buttonClass, Card, EmptyState, ErrorMessage, ExternalLabel, fieldClass, RemoveButton, Spinner } from './ui';

/** Days the dashboard's To do card looks ahead. */
const TODO_DAYS = 7;

/**
 * The dashboard's To do: Canvas's planner for the next week (assignments, quizzes, discussions, pages, the student's
 * notes), each with a checkbox that marks it done in Canvas, and a form to add a note. Token mode only; hidden when the
 * school has no planner.
 */
export function TodoCard({ courses }: { courses: Course[] }) {
  const { source } = useAuth();
  const now = new Date();
  const start = dateKey(now);
  const end = dateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + TODO_DAYS + 1));
  const items = usePlannerItems(start, end);

  if (source !== 'token' || items.data === null) return null;
  return (
    <Card title={t('To do')} className="mb-6">
      {items.error ? <ErrorMessage error={items.error} onRetry={items.refetch} /> : !items.data ? <Spinner /> : <TodoList items={items.data} onChange={items.refetch} />}
      <NewNote courses={courses} onAdded={items.refetch} />
    </Card>
  );
}

function TodoList({ items, onChange }: { items: PlannerItem[]; onChange: () => void }) {
  const api = useApi();
  const { baseUrl } = useAuth();
  // Ticks the student just made, shown at once while Canvas saves them.
  const [ticked, setTicked] = useState<Record<string, boolean>>({});
  const [failed, setFailed] = useState<Error | null>(null);
  const shown = upcomingTodo(items, startOfToday(), TODO_DAYS);
  if (shown.length === 0) return <EmptyState>{t('Nothing to do this week.')}</EmptyState>;

  const keyOf = (i: PlannerItem) => `${i.plannable_type}:${i.plannable_id}`;
  const toggle = async (item: PlannerItem, done: boolean) => {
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
  const removeNote = async (item: PlannerItem) => {
    setFailed(null);
    try {
      await api.deletePlannerNote(item.plannable_id);
      onChange();
    } catch (err) {
      setFailed(err as Error);
    }
  };

  return (
    <>
      {failed && <ErrorMessage error={failed} />}
      <ul className="-mx-2 space-y-0.5">
        {shown.map((item) => {
          const done = ticked[keyOf(item)] ?? isPlannerDone(item);
          const title = plannerTitle(item);
          const link = canvasLink(item.html_url, baseUrl);
          const route = plannerRoute(item) ?? (link ? canvasLinkRoute(link) : null);
          const external = !route && item.html_url ? new URL(item.html_url, baseUrl ?? undefined).href : null;
          return (
            <li key={keyOf(item)} className="flex items-center gap-3 rounded-md px-2 py-1.5 hover:bg-fill">
              <input
                type="checkbox"
                checked={done}
                onChange={(e) => toggle(item, e.target.checked)}
                aria-label={done ? t('Mark {name} as not done', { name: title }) : t('Mark {name} as done', { name: title })}
                className="h-4 w-4 shrink-0 accent-accent-600"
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
                <p className="truncate text-xs text-muted">
                  {[item.plannable_type === 'planner_note' ? t('Note') : item.context_name, formatDue(item.plannable_date)].filter(Boolean).join(' · ')}
                </p>
              </div>
              {item.plannable_type === 'planner_note' && <RemoveButton label={t('Delete note {name}', { name: title })} onClick={() => removeNote(item)} />}
            </li>
          );
        })}
      </ul>
    </>
  );
}

function startOfToday(): Date {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/** "Add a note": a title, a day and, optionally, a course; saved to Canvas's planner. */
export function NewNote({ courses, onAdded, day }: { courses: Course[]; onAdded: () => void; day?: string }) {
  const api = useApi();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(day ?? dateKey(new Date()));
  const [course, setCourse] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<Error | null>(null);

  if (!open)
    return (
      <button
        type="button"
        onClick={() => {
          setDate(day ?? dateKey(new Date()));
          setOpen(true);
        }}
        className={`mt-3 ${buttonClass('ghost', 'sm')}`}
      >
        {t('Add a note')}
      </button>
    );

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    setFailed(null);
    try {
      // Noon local time, so the note stays on the chosen day in any time zone Canvas reads it in.
      await api.createPlannerNote({ title: title.trim(), todo_date: new Date(`${date}T12:00:00`).toISOString(), ...(course ? { course_id: Number(course) } : {}) });
      setTitle('');
      setOpen(false);
      onAdded();
    } catch (err) {
      setFailed(err as Error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="mt-3 space-y-2 rounded-lg bg-surface-2 p-3">
      <div className="flex flex-wrap gap-2">
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t('Note')} aria-label={t('Note')} required className={`${fieldClass} min-w-40 flex-1 px-2 py-1.5`} />
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label={t('Day')} required className={`${fieldClass} px-2 py-1.5`} />
        <select value={course} onChange={(e) => setCourse(e.target.value)} aria-label={t('Course')} className={`${fieldClass} px-2 py-1.5`}>
          <option value="">{t('No course')}</option>
          {courses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name ?? c.course_code}
            </option>
          ))}
        </select>
      </div>
      {failed && <ErrorMessage error={failed} />}
      <div className="flex gap-2">
        <button type="submit" disabled={busy || !title.trim()} className={buttonClass('primary', 'sm')}>
          {t('Add note')}
        </button>
        <button type="button" onClick={() => setOpen(false)} className={buttonClass('secondary', 'sm')}>
          {t('Cancel')}
        </button>
      </div>
    </form>
  );
}
