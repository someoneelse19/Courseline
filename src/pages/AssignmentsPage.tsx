import { useMemo } from 'react';
import type { Course } from '../api/types';
import { AssignmentList } from '../components/AssignmentList';
import { Card, EmptyState, ErrorMessage, ghostEndClass, PageTitle, Spinner, tabClass } from '../components/ui';
import { TabBar } from '../components/TabBar';
import { isDone, isMissing } from '../lib/assignmentState';
import { useAuth } from '../context/AuthContext';
import { useDatedWork, useUndatedWork, useUnreadWork, useVisibleCourses, useWithScores } from '../hooks/useCanvasData';
import { formatDay } from '../lib/format';
import { onePerAssignment, workSpan, type PlannedAssignment } from '../lib/plannerWork';
import { t } from '../i18n';
import { useKept } from '../context/TrailContext';

// Work with a due date comes from Canvas's planner, one list for every course (hooks/useCanvasData/work.ts). The
// planner has no work without one: that is read course by course when the student asks for it.
export function AssignmentsPage() {
  const courses = useVisibleCourses();

  if (courses.error) return <ErrorMessage error={courses.error} onRetry={courses.refetch} />;
  if (!courses.data) return <Spinner />;
  if (courses.data.length === 0) return <EmptyState>{t('No courses to show. Pick some under “Choose courses”.')}</EmptyState>;

  return (
    <>
      <PageTitle>{t('Assignments')}</PageTitle>
      <Card>
        <AllAssignments courses={courses.data} />
      </Card>
    </>
  );
}

// Pending is everything not handed in, missing work first; Missing is only that work (it stays under Pending too).
type Tab = 'pending' | 'missing' | 'done';

const NONE: PlannedAssignment[] = [];

function AllAssignments({ courses }: { courses: Course[] }) {
  const names = useMemo(() => new Map(courses.map((c) => [c.id, c.name ?? c.course_code ?? `Course ${c.id}`])), [courses]);
  const courseIds = useMemo(() => courses.map((c) => c.id), [courses]);
  const token = useAuth().source === 'token';
  const span = useMemo(() => workSpan(courses, new Date()), [courses]);
  const { data: dated, error, refetch } = useDatedWork(courseIds, span.start, span.end);
  const data = useWithScores(useMemo(() => dated && onePerAssignment(dated, isDone), [dated]));
  // The extension has every course's list at hand, so there is nothing to ask for.
  const [asked, setAsked] = useKept('undated', false);
  const withUndated = asked || !token;
  const undated = useUndatedWork(courseIds, withUndated);
  const [tab, setTab] = useKept<Tab>('tab', 'pending');
  const all = useMemo(() => [...(data ?? NONE), ...((withUndated && undated.data) || NONE)], [data, undated.data, withUndated]);
  const unread = useUnreadWork(all);
  const lists = useMemo(() => ({ pending: all.filter((a) => !isDone(a)), missing: all.filter(isMissing), done: all.filter(isDone) }), [all]);
  if (error) return <ErrorMessage error={error} onRetry={refetch} />;
  if (!data) return <Spinner />;

  // Graded work sits under Done, so its tab shows when any of it has feedback not opened yet.
  const tabs: { id: Tab; label: string; count: number; unread: boolean }[] = [
    { id: 'pending', label: t('Pending'), count: lists.pending.length, unread: lists.pending.some(unread) },
    { id: 'missing', label: t('Missing'), count: lists.missing.length, unread: lists.missing.some(unread) },
    { id: 'done', label: t('Done'), count: lists.done.length, unread: lists.done.some(unread) },
  ];
  return (
    <>
      <TabBar role="tablist" className="mb-6 max-md:mb-3">
        {tabs.map((tb) => (
          <button
            key={tb.id}
            role="tab"
            aria-selected={tab === tb.id}
            onClick={() => setTab(tb.id)}
            className={tabClass(tab === tb.id)}
          >
            {tb.label}{' '}
            {/* Missing work counts in red, so it is seen from any tab. */}
            <span className={tb.id === 'missing' && tb.count > 0 ? 'text-red-600 dark:text-red-400' : ''}>({tb.count})</span>
            {tb.unread && (
              <span className="ml-1.5 inline-block h-2 w-2 rounded-full bg-accent-600 align-middle dark:bg-accent-400" title={t('New feedback')}>
                <span className="sr-only">{t('New feedback')}</span>
              </span>
            )}
          </button>
        ))}
      </TabBar>
      <AssignmentList assignments={lists[tab]} courseNames={names} missingFirst={tab === 'pending'} empty={tab === 'missing' ? t('Nothing missing.') : undefined} unread={unread} />
      {withUndated && undated.error && <ErrorMessage error={undated.error} onRetry={undated.refetch} />}
      {withUndated && !undated.data && !undated.error && <Spinner />}
      {!withUndated && tab !== 'missing' && (
        <button type="button" onClick={() => setAsked(true)} className={`mt-6 ${ghostEndClass}`}>
          {t('Show work with no due date')}
        </button>
      )}
      {token && span.cut && <p className="mt-3 text-xs text-muted">{t('Work due before {date} is in each course’s Assignments tab.', { date: formatDay(`${span.start}T12:00:00`) })}</p>}
    </>
  );
}
