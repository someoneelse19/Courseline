import { useEffect } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { AssignmentList } from '../components/AssignmentList';
import { CoursePace } from '../components/CoursePace';
import { Card, ErrorMessage, pillClass, Spinner } from '../components/ui';
import { useAssignments } from '../hooks/useCanvasData';
import { markSeen } from '../lib/seen';
import { t } from '../i18n';

// The "Assignments" tab of a course: a list by date, or the schedule by unit (?view=units, components/CoursePace.tsx). Header + tabs come from CourseLayout.
export function CourseDetailPage() {
  const courseId = Number(useParams().courseId);
  const assignments = useAssignments(courseId);
  const [params, setParams] = useSearchParams();
  const byUnit = params.get('view') === 'units';
  // Opening the tab is seeing what is on it: the tab's dot goes.
  useEffect(() => {
    if (assignments.data) markSeen(courseId, 'assignments', assignments.data.map((a) => a.id));
  }, [courseId, assignments.data]);

  return (
    <Card
      title={t('Assignments')}
      action={
        <div role="group" aria-label={t('View')} className="flex gap-1">
          <button type="button" aria-pressed={!byUnit} onClick={() => setParams({}, { replace: true })} className={pillClass(!byUnit)}>
            {t('By date')}
          </button>
          <button type="button" aria-pressed={byUnit} onClick={() => setParams({ view: 'units' }, { replace: true })} className={pillClass(byUnit)}>
            {t('By unit')}
          </button>
        </div>
      }
    >
      {assignments.error ? (
        <ErrorMessage error={assignments.error} onRetry={assignments.refetch} />
      ) : !assignments.data ? (
        <Spinner />
      ) : byUnit ? (
        <CoursePace courseId={courseId} assignments={assignments.data} />
      ) : (
        <AssignmentList assignments={assignments.data} />
      )}
    </Card>
  );
}
