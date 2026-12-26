import { Link } from 'react-router-dom';
import type { Assignment } from '../api/types';
import { useModules } from '../hooks/useCanvasData';
import { FADED_NAME, isDone } from '../lib/assignmentState';
import { formatDay, formatDue } from '../lib/format';
import { paceOf, type PaceUnit } from '../lib/pace';
import { t, tc, tn } from '../i18n';
import { assignmentStatus } from './AssignmentList';
import { Disclosure } from './icons';
import { EmptyState, ErrorMessage, Spinner } from './ui';

/**
 * The Assignments tab **By unit**: how the student is doing against their own due dates, then each unit with its dates
 * and its work (lib/pace.ts). A unit with something still to do is open; a finished one is closed.
 */
export function CoursePace({ courseId, assignments }: { courseId: number; assignments: Assignment[] }) {
  const modules = useModules(courseId);
  // A course that hides its units still has dates: everything is then in one group.
  if (!modules.data && !modules.error) return <Spinner />;
  const pace = paceOf(modules.data ?? [], assignments, modules.data?.length ? t('Not in a unit') : t('All work'));
  if (!pace.total) return <EmptyState>{t('No assignments.')}</EmptyState>;
  return (
    <div className="space-y-4">
      {modules.error && <ErrorMessage error={modules.error} onRetry={modules.refetch} />}
      <div>
        <p className="text-sm font-medium">
          {pace.missing
            ? // Missing work with no due date has no days to count.
              [tn(pace.missing, '1 missing', '{n} missing'), pace.daysBehind > 0 && tn(pace.daysBehind, '1 day behind', '{n} days behind')].filter(Boolean).join(' · ')
            : pace.done === pace.total
              ? t('All done')
              : t('On schedule')}
        </p>
        <div role="progressbar" aria-label={t('Work done')} aria-valuemin={0} aria-valuemax={pace.total} aria-valuenow={pace.done} className="mt-2 h-2 overflow-hidden rounded-full bg-fill">
          <div className="h-full rounded-full bg-accent-600 dark:bg-accent-400" style={{ width: `${(pace.done / pace.total) * 100}%` }} />
        </div>
        <p className="mt-1.5 text-xs text-muted">
          {tc('{done} of {total} done', 'assignments', { done: pace.done, total: pace.total })}
          {pace.next && (
            <>
              {' · '}
              {t('Next:')}{' '}
              <Link to={`/courses/${courseId}/assignments/${pace.next.id}`} className="font-medium hover:underline">
                {pace.next.name}
              </Link>
              {`, ${formatDue(pace.next.due_at)}`}
            </>
          )}
        </p>
      </div>
      <div className="-mb-3 divide-y divide-separator border-t border-separator">
        {pace.units.map((u) => (
          <Unit key={u.id ?? 'other'} unit={u} courseId={courseId} />
        ))}
      </div>
    </div>
  );
}

function Unit({ unit: u, courseId }: { unit: PaceUnit; courseId: number }) {
  const complete = u.done === u.work.length;
  const dates = !u.from ? t('No due dates') : formatDay(u.from) === formatDay(u.to) ? formatDay(u.from) : `${formatDay(u.from)} – ${formatDay(u.to)}`;
  return (
    <details open={!complete} className="group py-2">
      <summary className="flex cursor-pointer list-none items-center gap-2 py-1 [&::-webkit-details-marker]:hidden">
        <Disclosure />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold">{u.name}</span>
          <span className="block text-xs text-muted">{dates}</span>
        </span>
        <span className={`shrink-0 text-xs ${u.missing ? 'font-medium text-red-700 dark:text-red-400' : complete ? 'text-green-700 dark:text-green-400' : 'text-muted'}`}>
          {u.missing ? tn(u.missing, '1 missing', '{n} missing') : tc('{done} of {total} done', 'assignments', { done: u.done, total: u.work.length })}
        </span>
      </summary>
      <ul className="ml-6 mt-1">
        {u.work.map((a) => {
          const st = assignmentStatus(a);
          return (
            <li key={a.id} className="flex items-center justify-between gap-3 py-1.5 text-sm">
              <div className="min-w-0">
                <Link to={`/courses/${courseId}/assignments/${a.id}`} className={`block truncate hover:underline ${isDone(a) ? FADED_NAME : 'font-medium'}`}>
                  {a.name}
                </Link>
                <p className="text-xs text-muted">{formatDue(a.due_at)}</p>
              </div>
              <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${st.className}`}>{st.label}</span>
            </li>
          );
        })}
      </ul>
    </details>
  );
}
