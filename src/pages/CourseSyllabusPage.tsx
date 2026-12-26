import { useParams } from 'react-router-dom';
import { HtmlContent } from '../components/HtmlContent';
import { SyllabusSummary } from '../components/SyllabusSummary';
import { Card, EmptyState, ErrorMessage, Spinner, stackClass } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useCourseSyllabus } from '../hooks/useCanvasData';
import { emptySyllabus } from '../lib/canvasTab';
import { t } from '../i18n';
import { OpenInCanvas } from '../components/OpenInCanvas';

// The "Syllabus" tab: the course's syllabus as the teacher wrote it. Its file links open in the viewer and its links to
// pages and assignments stay in Courseline (HtmlContent). Under it, as on Canvas's own syllabus page, the course
// summary: a table of the course's dates (SyllabusSummary).

export function CourseSyllabusPage() {
  const courseId = Number(useParams().courseId);
  const { baseUrl } = useAuth();
  const syllabus = useCourseSyllabus(courseId);
  const body = syllabus.data?.syllabus_body;

  return (
    <div className={stackClass}>
      <Card
        title={t('Syllabus')}
        action={
          <OpenInCanvas href={`${baseUrl ?? ''}/courses/${courseId}/assignments/syllabus`} />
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
      <SyllabusSummary courseId={courseId} />
    </div>
  );
}
