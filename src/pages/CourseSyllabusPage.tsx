import { useParams } from 'react-router-dom';
import { HtmlContent } from '../components/HtmlContent';
import { ReaderButton } from '../components/Reader';
import { SyllabusSummary } from '../components/SyllabusSummary';
import { Card, EmptyState, ErrorMessage, ExternalLabel, linkClass, Spinner } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useCourseSyllabus } from '../hooks/useCanvasData';
import { emptySyllabus } from '../lib/canvasTab';
import { t } from '../i18n';

// The "Syllabus" tab: the course's syllabus as the teacher wrote it. Its file links open in the viewer and its links to
// pages and assignments stay in Courseline (HtmlContent). Under it, as on Canvas's own syllabus page, the course
// summary: a table of the course's dates (SyllabusSummary).

export function CourseSyllabusPage() {
  const courseId = Number(useParams().courseId);
  const { baseUrl } = useAuth();
  const syllabus = useCourseSyllabus(courseId);
  const body = syllabus.data?.syllabus_body;

  return (
    <div className="space-y-6">
      <Card
        title={t('Syllabus')}
        action={
          <span className="flex flex-wrap items-center gap-3">
            {!emptySyllabus(body) && <ReaderButton title={t('Syllabus')} html={body} />}
            <a href={`${baseUrl ?? ''}/courses/${courseId}/assignments/syllabus`} target="_blank" rel="noreferrer" className={`text-xs ${linkClass}`}>
              <ExternalLabel>{t('Open in Canvas')}</ExternalLabel>
            </a>
          </span>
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
