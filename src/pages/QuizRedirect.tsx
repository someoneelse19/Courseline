import { Navigate, useParams } from 'react-router-dom';
import { ToolCard } from '../components/ToolCard';
import { BackLink, Card, Spinner, LoadError } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useAssignments } from '../hooks/useCanvasData';
import { t } from '../i18n';

// /courses/:courseId/quizzes/:quizId, where a Canvas quiz link in a page lands (lib/html.ts canvasLinkRoute). A
// graded classic quiz is an assignment too (its quiz_id): that assignment opens. A quiz with no assignment (a practice
// quiz, a survey) is taken in Courseline with a token, and is otherwise a card that opens it in Canvas, in a new tab.

export function QuizRedirect() {
  const params = useParams();
  const courseId = Number(params.courseId);
  const quizId = Number(params.quizId);
  const { baseUrl, source } = useAuth();
  const assignments = useAssignments(courseId);

  if (assignments.error && !assignments.data) return <LoadError to={`/courses/${courseId}`} label={t('Pages')} error={assignments.error} onRetry={assignments.refetch} />;
  if (!assignments.data) return <Spinner />;
  const a = assignments.data.find((x) => x.quiz_id != null && Number(x.quiz_id) === quizId);
  if (a) return <Navigate to={`/courses/${courseId}/assignments/${a.id}`} replace />;
  // With a token, a practice quiz or a survey is taken here (pages/QuizTakePage/, which sends to Canvas what it cannot take).
  if (source === 'token') return <Navigate to={`/courses/${courseId}/quizzes/${quizId}/take`} replace />;
  return (
    <>
      <BackLink to={`/courses/${courseId}`}>{t('Pages')}</BackLink>
      <Card title={t('Quiz')}>
        <ToolCard url={`${baseUrl ?? ''}/courses/${courseId}/quizzes/${quizId}`} name={t('Quiz')} icon="quiz" detail={t('This quiz is not graded as an assignment, so it opens in Canvas.')} />
      </Card>
    </>
  );
}
