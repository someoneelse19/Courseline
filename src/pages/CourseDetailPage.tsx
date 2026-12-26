import { useEffect } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { AssignmentList } from '../components/AssignmentList';
import { CoursePace } from '../components/CoursePace';
import { Card, ErrorMessage, Spinner } from '../components/ui';
import { useAssignments } from '../hooks/useCanvasData';
import { markSeen } from '../lib/seen';
import { t, tc } from '../i18n';
import { Segmented } from '../components/Segmented';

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
        <Segmented
          label={tc('View', 'noun')}
          options={[
            { value: 'date', label: t('By date') },
            { value: 'units', label: t('By unit') },
          ]}
          value={byUnit ? 'units' : 'date'}
          onChange={(view) => setParams(view === 'units' ? { view } : {}, { replace: true })}
        />
      }
    >
      {assignments.error ? (
        <ErrorMessage error={assignments.error} onRetry={assignments.refetch} />
      ) : !assignments.data ? (
        <Spinner />
      ) : byUnit ? (
        <CoursePace courseId={courseId} assignments={assignments.data} />
      ) : (
        <AssignmentList assignments={assignments.data} missingFirst />
      )}
    </Card>
  );
}
