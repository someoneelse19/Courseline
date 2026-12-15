import { useParams } from 'react-router-dom';
import { HtmlContent } from '../components/HtmlContent';
import { Card, EmptyState, ErrorMessage, ExternalLabel, linkClass, Spinner } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useCourseSyllabus } from '../hooks/useCanvasData';
import { emptySyllabus } from '../lib/canvasTab';
import { t } from '../i18n';

// The "Syllabus" tab: the course's syllabus as the teacher wrote it. Its file links open in the viewer and its links to
// pages and assignments stay in Courseline (HtmlContent). Canvas's own syllabus page also lists the course's dates,
// which the Assignments tab and the calendar already show.

export function CourseSyllabusPage() {
  const courseId = Number(useParams().courseId);
  const { baseUrl } = useAuth();
  const syllabus = useCourseSyllabus(courseId);
  const body = syllabus.data?.syllabus_body;

  return (
    <Card
      title={t('Syllabus')}
      action={
        <a href={`${baseUrl ?? ''}/courses/${courseId}/assignments/syllabus`} target="_blank" rel="noreferrer" className={`text-xs ${linkClass}`}>
          <ExternalLabel>{t('Open in Canvas')}</ExternalLabel>
        </a>
      }
    >
      {syllabus.error ? (
        <ErrorMessage error={syllabus.error} onRetry={syllabus.refetch} />
      ) : !syllabus.data ? (
        <Spinner />
      ) : emptySyllabus(body) ? (
        <EmptyState>{t('This course has no syllabus in Canvas.')}</EmptyState>
      ) : (
        <HtmlContent html={body ?? ''} />
      )}
    </Card>
  );
}
