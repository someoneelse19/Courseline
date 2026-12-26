import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { QuizSubmission } from '../../api/types';
import { ToolCard } from '../../components/ToolCard';
import { actionsClass, BackRow, buttonClass, Card, EmptyState, Spinner, itemTitleClass, LoadError } from '../../components/ui';
import { HtmlContent } from '../../components/HtmlContent';
import { useAuth } from '../../context/AuthContext';
import { useQueryStore } from '../../context/DataContext';
import { useCourse, useMyQuizSubmissions, useQuiz } from '../../hooks/useCanvasData';
import { refreshAfterSubmit } from '../../hooks/useAfterSubmit';
import { useRecordVisit } from '../../hooks/useRecordVisit';
import { t, tn } from '../../i18n';
import { formatPoints } from '../../lib/format';
import { attemptsOf, takenInCanvas } from '../../lib/quizTaking';
import { QuizAttempt, type HandedIn } from './QuizAttempt';
import { QuizIntro } from './QuizIntro';

// /courses/:courseId/quizzes/:quizId/take: a classic quiz taken in Courseline (token mode). First what the quiz is and
// Start or Resume (QuizIntro), then the attempt (QuizAttempt), then what came of it. A quiz Courseline cannot take (it
// needs LockDown Browser, shows one question at a time, or has a kind of question Courseline does not know) opens in Canvas, as does a New Quiz,
// which never comes here (it is an external tool).

export function QuizTakePage() {
  const params = useParams();
  const courseId = Number(params.courseId);
  const quizId = Number(params.quizId);
  const { source, baseUrl } = useAuth();
  const store = useQueryStore();
  const quiz = useQuiz(courseId, quizId);
  const submissions = useMyQuizSubmissions(courseId, quizId);
  useRecordVisit(quiz.data?.title, useCourse(courseId).data?.name);
  const [taking, setTaking] = useState<{ sub: QuizSubmission; accessCode?: string } | null>(null);
  const [result, setResult] = useState<QuizSubmission | null>(null);
  const [{ forTime, notTaken, unsure, uploading }, setHandedIn] = useState<HandedIn>({ forTime: false, notTaken: [], unsure: [], uploading: [] });

  const canvasUrl = `${baseUrl ?? ''}/courses/${courseId}/quizzes/${quizId}`;
  const q = quiz.data;
  const back = q?.assignment_id != null ? { to: `/courses/${courseId}/assignments/${q.assignment_id}`, label: t('Assignment') } : { to: `/courses/${courseId}/tools`, label: t('Tools') };
  const inCanvas = (why: string) => (
    <Card title={t('Quiz')}>
      <p className="mb-3 text-sm text-muted">{why}</p>
      <ToolCard url={canvasUrl} name={q?.title ?? t('Quiz')} icon="quiz" />
    </Card>
  );

  if (source !== 'token') return inCanvas(t('Taking a quiz in Courseline needs a Canvas access token. Open it in Canvas, or add a token in Settings → Account.'));
  if (quiz.error) return <LoadError {...back} error={quiz.error} onRetry={quiz.refetch} />;
  if (submissions.error) return <LoadError {...back} error={submissions.error} onRetry={submissions.refetch} />;
  if (!q || !submissions.data) return <Spinner />;

  const attempts = attemptsOf(q, submissions.data);
  const reason = takenInCanvas(q);

  const done = (sub: QuizSubmission, how: HandedIn) => {
    setTaking(null);
    setResult(sub);
    // Handed in by the student, both are the same: answered while Canvas had the hand-in.
    setHandedIn(how.forTime ? how : { ...how, notTaken: [...how.notTaken, ...how.unsure].sort((a, b) => a - b), unsure: [] });
    store.refreshStartingWith(`quizSubmissions:${courseId}:${quizId}`, `quizResult:${courseId}:${quizId}:`);
    if (q.assignment_id != null) refreshAfterSubmit(store, courseId, Number(q.assignment_id));
  };

  let body;
  if (result) {
    const score = result.score ?? result.kept_score;
    body = (
      <Card title={t('Quiz submitted')}>
        {notTaken.length > 0 && (
          <p role="alert" className="mb-3 text-sm text-red-700 dark:text-red-300">
            {forTime
              ? tn(
                  notTaken.length,
                  'The time was up, and Canvas did not take your last answer to question {list}. If it had saved an earlier answer to it, that one counts.',
                  'The time was up, and Canvas did not take your last answers to questions {list}. Where it had saved an earlier answer, that one counts.',
                  { list: notTaken.join(', ') },
                )
              : tn(
                  notTaken.length,
                  'The quiz was already submitted when you gave your last answer to question {list}, so Canvas may not have it.',
                  'The quiz was already submitted when you gave your last answers to questions {list}, so Canvas may not have them.',
                  { list: notTaken.join(', ') },
                )}
          </p>
        )}
        {uploading.length > 0 && (
          <p role="alert" className="mb-3 text-sm text-red-700 dark:text-red-300">
            {tn(
              uploading.length,
              'The file for question {list} was still uploading when the quiz was submitted, so it is not in your attempt.',
              'The files for questions {list} were still uploading when the quiz was submitted, so they are not in your attempt.',
              { list: uploading.join(', ') },
            )}
          </p>
        )}
        {unsure.length > 0 && (
          <p role="alert" className="mb-3 text-sm text-red-700 dark:text-red-300">
            {tn(
              unsure.length,
              'Canvas was slow when the time was up. For question {list} it may have an earlier answer than your last one.',
              'Canvas was slow when the time was up. For questions {list} it may have earlier answers than your last ones.',
              { list: unsure.join(', ') },
            )}
          </p>
        )}
        {result.workflow_state === 'pending_review' && <p className="mb-2 text-sm">{t('Some answers wait for your teacher to grade them.')}</p>}
        {score != null && q.hide_results !== 'always' && (
          <p className="mb-3 text-sm">{t('Score: {score}', { score: `${formatPoints(score)}${result.quiz_points_possible != null ? ` / ${formatPoints(result.quiz_points_possible)}` : ''}` })}</p>
        )}
        <div className={actionsClass}>
          <button type="button" onClick={() => setResult(null)} className={buttonClass('secondary')}>
            {t('Back to the quiz')}
          </button>
          {q.assignment_id != null && (
            <Link to={`/courses/${courseId}/assignments/${q.assignment_id}`} className={buttonClass('primary')}>
              {t('See your results')}
            </Link>
          )}
        </div>
      </Card>
    );
  } else if (taking) {
    body = <QuizAttempt courseId={courseId} quizId={quizId} quiz={q} sub={taking.sub} accessCode={taking.accessCode} onDone={done} />;
  } else if (reason) {
    body = inCanvas(
      reason === 'lockdown'
        ? t('This quiz needs LockDown Browser, so it is taken in Canvas.')
        : reason === 'oneAtATime'
          ? t('This quiz shows one question at a time. Canvas only allows that on its own page, so it is taken in Canvas.')
          : t('This quiz has a kind of question Courseline cannot show, so it is taken in Canvas.'),
    );
  } else if (q.locked_for_user && !attempts.open) {
    body = (
      <Card title={t('Locked')}>
        {q.lock_explanation ? <HtmlContent html={q.lock_explanation} /> : <EmptyState>{t('This quiz is locked, so it cannot be taken now.')}</EmptyState>}
      </Card>
    );
  } else {
    body = (
      <QuizIntro
        courseId={courseId}
        quizId={quizId}
        quiz={q}
        attempts={attempts}
        onStale={submissions.refetch}
        onBegin={(sub, accessCode) => setTaking({ sub, accessCode })}
      />
    );
  }

  return (
    <>
      <BackRow to={back.to} label={back.label}>
        <h2 className={`mb-4 md:mt-1 ${itemTitleClass}`}>{q.title}</h2>
      </BackRow>
      {body}
    </>
  );
}
