import { Fragment, useEffect, useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { Assignment } from '../api/types';
import { FeedbackCard, PeerReviewsCard, SubmissionCard } from '../components/AssignmentFeedback';
import { assignmentStatus } from '../components/AssignmentList';
import { Attachments } from '../components/Attachments';
import { HtmlContent } from '../components/HtmlContent';
import { UiIcon } from '../components/icons';
import { QuizResultsSummary } from '../components/QuizResultsView';
import { RubricCard } from '../components/RubricCard';
import { SubmissionForm } from '../components/SubmissionForm';
import { ModuleItemNav } from '../components/ModuleProgress';
import { ToolCard } from '../components/ToolCard';
import { BackLink, buttonClass, Card, NewPill, EmptyState, ErrorMessage, ExternalLabel, linkClass, Spinner, TabBlocked } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useAfterSubmit } from '../hooks/useAfterSubmit';
import { useAssignment, useMySubmission, useQuizResult, useSubmissionHistory, useCourse } from '../hooks/useCanvasData';
import { useRecordVisit } from '../hooks/useRecordVisit';
import { TeammatesCard } from '../components/Teammates';
import { useOpenFeedback } from '../hooks/useReadState';
import { useCanvasTab } from '../hooks/useCanvasTab';
import { usePhone } from '../hooks/usePhone';
import { isQuiz, isToolAssignment } from '../lib/canvasTab';
import { quizTakePath } from '../lib/quizTaking';
import { markSeen } from '../lib/seen';
import { attemptsInfo, gradedDiscussionPath } from '../lib/submissionInfo';
import { formatDue } from '../lib/format';
import { linkedFiles } from '../lib/html';
import { t } from '../i18n';

// Header + course tabs come from CourseLayout. Layout: title with status, the Canvas button and a line of facts (due,
// points, availability) on top; instructions, files and rubric on the left; on the right the submission form, your submission and feedback (with reply), ordered by whether
// anything is handed in yet (see sideCards).
// Types the form doesn't handle (media, annotation...) go through the "Submit in Canvas" button; quizzes and tools open
// in a new tab; a graded discussion is answered on its own page here (replying there is the submission).

const typeLabels: Record<string, string> = {
  online_upload: 'File upload',
  online_text_entry: 'Text entry',
  online_url: 'Website URL',
  online_quiz: 'Quiz',
  discussion_topic: 'Discussion',
  media_recording: 'Media recording',
  student_annotation: 'Student annotation',
  external_tool: 'External tool',
  on_paper: 'On paper',
  none: 'No submission',
};

export function AssignmentDetailPage() {
  const params = useParams();
  const courseId = Number(params.courseId);
  const assignmentId = Number(params.assignmentId);
  const { source } = useAuth();
  // Submitting and replying write to Canvas, which the extension cannot do: they need an access token.
  const readOnly = source === 'extension';

  const assignment = useAssignment(courseId, assignmentId);
  useRecordVisit(assignment.data?.name, useCourse(courseId).data?.name);
  useEffect(() => {
    if (assignment.data) markSeen(courseId, 'assignments', [assignmentId]);
  }, [courseId, assignmentId, assignment.data]);
  const submission = useMySubmission(courseId, assignmentId);
  // Unread feedback: marked for this visit, then marked read (hooks/useReadState.ts).
  const { sub, newGrade, newCommentIds, hasNew: hasNewFeedback } = useOpenFeedback(courseId, assignmentId, submission, assignment.data?.submission);
  const description = assignment.data?.description ?? '';
  const attachedFiles = useMemo(() => linkedFiles(description), [description]);
  const canvasTab = useCanvasTab();
  const phone = usePhone();
  const afterSubmit = useAfterSubmit(courseId, assignmentId);
  // Every attempt (token mode, once something is handed in): the attempt switcher and a classic quiz's question results.
  const handedIn = !!sub && sub.workflow_state !== 'unsubmitted';
  const classicQuizId = assignment.data?.quiz_id;
  const history = useSubmissionHistory(courseId, assignmentId, !readOnly && handedIn && (classicQuizId != null || (sub?.attempt ?? 0) > 1));
  const quizResult = useQuizResult(
    courseId,
    classicQuizId != null && assignment.data ? { id: classicQuizId, title: assignment.data.name, assignmentId, points: assignment.data.points_possible } : null,
    history.data,
  );

  if (assignment.error) return <ErrorMessage error={assignment.error} onRetry={assignment.refetch} />;
  if (!assignment.data) return <Spinner />;
  const a = assignment.data;

  const st = assignmentStatus({ ...a, submission: sub });
  // Handed in (or graded): the same test as SubmissionView's "Nothing submitted yet." (handedIn, above).
  const submitted = handedIn;

  // The form shows its own tabs (upload / text) and allowed file types, so the facts line skips those while it is shown.
  const formShown = !readOnly && !a.locked_for_user && (a.submission_types ?? []).some((ty) => ty === 'online_upload' || ty === 'online_text_entry' || ty === 'online_url');

  // A graded discussion: the reply in the topic is the submission, so the page links to the topic instead of a form.
  const topicPath = gradedDiscussionPath(courseId, a);
  const attempts = attemptsInfo(a, sub);
  // A classic quiz is taken here, with a token (pages/QuizTakePage/); a New Quiz opens in Canvas.
  const takePath = readOnly ? null : quizTakePath(courseId, a);

  const submitCard = topicPath ? (
    <Card title={t('Graded discussion')}>
      <p className="mb-3 text-sm text-muted">{t('Your reply in the discussion is your submission.')}</p>
      <Link to={topicPath} className={buttonClass('secondary')}>
        {t('Go to the discussion')}
      </Link>
    </Card>
  ) : a.locked_for_user ? (
    // Not open yet, closed, or behind a module requirement: Canvas refuses a submission, so no form.
    // (Why it is locked is in the banner over the instructions.)
    <Card title={t('Submit assignment')}>
      <p className="text-sm text-muted">{t('This assignment is locked, so it cannot be submitted now.')}</p>
    </Card>
  ) : attempts && attempts.left === 0 && !readOnly ? (
    <Card title={t('Resubmit assignment')}>
      <p className="text-sm text-muted">{t('You have used all {n} attempts for this assignment.', { n: attempts.allowed })}</p>
    </Card>
  ) : readOnly ? (
    <Card title={t('Submit your work')}>
      <p className="text-sm text-muted">
        {t('Submitting and replying need a Canvas access token, which you are not using. Use the Canvas button at the top to do it in Canvas, or add a token in Settings → Account.')}
      </p>
    </Card>
  ) : (
    <SubmissionForm courseId={courseId} assignmentId={assignmentId} assignment={a} onSubmitted={afterSubmit} resubmit={submitted} />
  );
  const submissionCard = (
    <SubmissionCard assignment={a} submission={submission} sub={sub} newGrade={newGrade} history={history.data}>
      {/* Not shown when Canvas refuses: the quiz's own card still opens it in Canvas. */}
      {quizResult.data && <QuizResultsSummary result={quizResult.data} />}
    </SubmissionCard>
  );
  const feedbackCard = (
    <FeedbackCard
      courseId={courseId}
      assignmentId={assignmentId}
      comments={sub?.submission_comments ?? []}
      newCommentIds={newCommentIds}
      readOnly={readOnly}
      groupAssignment={a.group_category_id != null ? { individually: !!a.grade_group_students_individually } : undefined}
      onSent={submission.refetch}
    />
  );
  // Right column: once something is handed in, what you handed in and the feedback on it come first and the form moves
  // to the bottom as "Resubmit"; before that, the form leads.
  // Keyed by card, so a card keeps its state (a half-written reply) when the order flips.
  // Peer reviews need GraphQL with a token; the extension has no such data.
  const peerCard = a.peer_reviews && !readOnly ? <PeerReviewsCard courseId={courseId} assignment={a} /> : null;
  // A group assignment: who hands it in with the student (token mode).
  const groupCard = a.group_category_id != null && !readOnly ? <TeammatesCard courseId={courseId} assignmentId={assignmentId} individually={!!a.grade_group_students_individually} /> : null;
  const sideCards = submitted
    ? { ...(phone ? {} : { group: groupCard }), submission: submissionCard, feedback: feedbackCard, peer: peerCard, ...(phone ? { group: groupCard } : {}), submit: submitCard }
    : { group: groupCard, submit: submitCard, feedback: feedbackCard, submission: submissionCard, peer: peerCard };

  const locked = (
    <>
      {a.locked_for_user && (
        <div className="max-md:order-none! rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200">
          <p className="font-medium">{t('Locked')}</p>
          {a.lock_explanation && <HtmlContent html={a.lock_explanation} />}
        </div>
      )}
    </>
  );
  // What to do: the activity, the instructions, their files and the rubric.
  const work = (
    <>
      {isToolAssignment(a) && (
        <Card title={isQuiz(a) ? t('Quiz') : t('Activity')}>
          <ToolCard url={a.html_url} to={takePath ?? undefined} name={a.name} icon={isQuiz(a) ? 'quiz' : 'externalTool'} detail={takePath ? t('Take it here in Courseline') : undefined} />
          {takePath && (
            <a href={a.html_url} target="_blank" rel="noreferrer" className={`mt-2 inline-block text-xs ${linkClass}`}>
              <ExternalLabel>{t('Open in Canvas')}</ExternalLabel>
            </a>
          )}
        </Card>
      )}

      <Card title={t('Instructions')}>
        {a.description ? (
          <HtmlContent html={a.description} />
        ) : a.description_removed ? (
          <EmptyState>{t('These instructions contain a link that works without signing in, so Courseline does not keep them. Open this assignment in Canvas to read them.')}</EmptyState>
        ) : a.instructions_unknown ? (
          <EmptyState>{t('Instructions have not been synced yet. Press Sync now, or open this assignment in Canvas.')}</EmptyState>
        ) : (
          <EmptyState>{t('No instructions provided.')}</EmptyState>
        )}
      </Card>

      {attachedFiles.length > 0 && (
        <Card title={t('Files')}>
          {/* Plain Canvas file links (no signed address), so cards without thumbnails. */}
          <Attachments list={attachedFiles.map((f) => ({ id: f.id, display_name: f.name, url: f.url }))} thumbnails={false} />
        </Card>
      )}

      {a.rubric && a.rubric.length > 0 && <RubricCard courseId={courseId} assignment={a} sub={sub} readOnly={readOnly} />}
    </>
  );

  return (
    <>
      <BackLink to={`/courses/${courseId}/assignments`}>{t('All assignments')}</BackLink>
      <div className="mb-4 mt-1">
        <div className="flex flex-wrap items-start justify-between gap-3 max-md:flex-nowrap max-md:gap-2">
          <h2 className="min-w-0 text-xl font-bold tracking-tight wrap-break-word max-md:text-lg max-md:leading-tight">{a.name}</h2>
          <div className="flex flex-wrap items-center gap-2 max-md:shrink-0 max-md:flex-nowrap">
            {hasNewFeedback && !(phone && submitted) && <NewPill>{t('New feedback')}</NewPill>}
            <span className={`rounded-full px-3 py-1 text-sm font-medium ${st.className}`}>{st.label}</span>
            {/* A quiz or another tool opens in a new tab, without Canvas's menus (lib/canvasTab.ts). */}
            {topicPath ? (
              <Link to={topicPath} className={buttonClass('primary')}>
                {t('Open discussion')}
              </Link>
            ) : takePath ? (
              <Link to={takePath} className={buttonClass('primary')}>
                {t('Take quiz')}
              </Link>
            ) : isToolAssignment(a) ? (
              <button type="button" onClick={() => canvasTab.open(a.html_url)} className={buttonClass('primary')}>
                {isQuiz(a) ? t('Open quiz') : t('Open activity')}
              </button>
            ) : (
              <a
                href={a.html_url}
                target="_blank"
                rel="noreferrer"
                title={submitted || formShown ? t('Open in Canvas') : undefined}
                // An icon on a phone, unless it is the only way to hand this in.
                className={submitted || formShown ? `${buttonClass(phone ? 'secondary' : 'primary')} max-md:h-8 max-md:w-8 max-md:p-0` : buttonClass('primary')}
              >
                {(submitted || formShown) && phone ? (
                  <>
                    <span data-leave-label className="sr-only">{t('Open in Canvas')}</span>
                    <UiIcon name="newWindow" />
                  </>
                ) : (
                  <ExternalLabel>{submitted ? t('Open in Canvas') : t('Submit in Canvas')}</ExternalLabel>
                )}
              </a>
            )}
          </div>
        </div>
        <Facts a={a} formShown={formShown} attempts={attempts} />
        {canvasTab.blocked && <div className="mt-2"><TabBlocked /></div>}
      </div>

      {/* Handed in, on a phone: how it went first, then what was asked, and handing it in again last. The two columns
          dissolve (`contents`) and `order` does it, so the cards are the same ones in every layout: turning the phone, or
          handing in, does not drop a chosen file or a half-written comment. */}
      <div className={`grid grid-cols-1 gap-6 lg:grid-cols-3 ${submitted ? 'max-md:gap-4' : ''}`}>
        <div className={`space-y-6 lg:col-span-2 ${submitted ? 'max-md:contents max-md:*:order-2 max-md:[&>*]:my-0' : ''}`}>
          {locked}
          {work}
        </div>

        <div className={`space-y-6 ${submitted ? 'max-md:contents max-md:*:order-1 max-md:[&>*]:my-0' : ''}`}>
          {Object.entries(sideCards).map(([key, card]) =>
            key === 'submit' ? (
              <div key={key} className={submitted ? 'max-md:order-3!' : ''}>
                {card}
              </div>
            ) : (
              <Fragment key={key}>{card}</Fragment>
            ),
          )}
        </div>
      </div>
      <ModuleItemNav courseId={courseId} assetType="Assignment" assetId={assignmentId} />
    </>
  );
}

/** The assignment's facts as one wrapping line under the title: "Due … · 10 pts · Closes …". How to submit and which
 *  file types are allowed only appear when the submission form (which says both) is not on the page. */
function Facts({ a, formShown, attempts }: { a: Assignment; formShown: boolean; attempts: ReturnType<typeof attemptsInfo> }) {
  const facts: { label?: string; value: string }[] = [
    a.due_at ? { label: t('Due'), value: formatDue(a.due_at) } : { value: t('No due date') },
    { value: a.points_possible != null ? t('{n} pts', { n: a.points_possible }) : t('No points') },
  ];
  if (a.unlock_at) facts.push({ label: t('Available from'), value: formatDue(a.unlock_at) });
  if (a.lock_at) facts.push({ label: t('Closes'), value: formatDue(a.lock_at) });
  if (attempts) facts.push({ label: t('Attempts'), value: t('{used} of {allowed} used', { used: attempts.used, allowed: attempts.allowed }) });
  if (!formShown) {
    const types = (a.submission_types ?? []).map((ty) => t(typeLabels[ty] ?? ty));
    if (types.length > 0) facts.push({ label: t('Submit via'), value: types.join(', ') });
    if (a.allowed_extensions && a.allowed_extensions.length > 0) facts.push({ label: t('File types'), value: a.allowed_extensions.join(', ') });
  }
  return (
    <ul className="mt-1.5 flex flex-wrap items-center gap-x-1 gap-y-1 text-sm text-muted">
      {facts.map((f, i) => (
        <li key={f.label ?? f.value} className="min-w-0 break-words">
          {f.label && <span className="text-muted">{f.label} </span>}
          <span className="font-medium text-label">{f.value}</span>
          {/* At the end, so a line never starts with one. */}
          {i < facts.length - 1 && <span aria-hidden="true" className="ml-1 text-faint">·</span>}
        </li>
      ))}
    </ul>
  );
}
