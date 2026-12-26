import { useState } from 'react';
import { TypedBack } from '../components/TypedBack';
import { useUnsaved } from '../context/TrailContext';
import { useParams } from 'react-router-dom';
import type { Assignment, Reviewee, RubricAssessmentRecord, RubricScores, Submission } from '../api/types';
import { Attachments } from '../components/Attachments';
import { Composer } from '../components/Composer';
import { HtmlContent } from '../components/HtmlContent';
import { RubricForm, RubricView } from '../components/Rubric';
import { BackLink, BackRow, buttonClass, Card, columnsClass, mainColumnClass, EmptyState, ErrorMessage, ExternalLabel, Spinner, linkClass, EmptyCard, itemTitleClass, stackClass, LoadError } from '../components/ui';
import { useApi, useAuth } from '../context/AuthContext';
import { useQueryStore } from '../context/DataContext';
import { useAssignment, useClassmateSubmission, usePeerReviewTasks, useRubricAssessments, useRubricSelfAssessment } from '../hooks/useCanvasData';
import { formatDue } from '../lib/format';
import { canvasHref, parseRevieweeKey, peerReviewPath, peerReviewStatus, revieweeKey, taskFor, type PeerReviewStatus } from '../lib/submissionInfo';
import { t } from '../i18n';
import { OpenInCanvas } from '../components/OpenInCanvas';

// One peer review (/courses/:courseId/assignments/:assignmentId/peer-reviews/:reviewee): a classmate's work, the rubric
// to fill in for it (when the assignment has one) and the comments to them. Token mode: the extension cannot write.
// The reviewee is "user-<id>", or "anonymous-<id>" when the reviews are anonymous (lib/submissionInfo.ts).

const statusClass: Record<PeerReviewStatus, string> = {
  done: 'bg-green-50 text-green-800 dark:bg-green-950 dark:text-green-300',
  todo: 'bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-200',
  waiting: 'bg-fill text-muted',
};

export function PeerReviewPage() {
  const params = useParams();
  const courseId = Number(params.courseId);
  const assignmentId = Number(params.assignmentId);
  const who = parseRevieweeKey(params.reviewee);
  const { source, baseUrl } = useAuth();
  const token = source === 'token';
  const assignment = useAssignment(courseId, assignmentId);
  const tasks = usePeerReviewTasks(assignmentId, token);
  const work = useClassmateSubmission(courseId, assignmentId, token ? who : null);
  const back = `/courses/${courseId}/assignments/${assignmentId}`;

  if (!who) {
    return (
      <>
        <BackLink to={back}>{t('Back to the assignment')}</BackLink>
        <EmptyCard className="mt-3">{t('This peer review link is not one Courseline can open.')}</EmptyCard>
      </>
    );
  }
  if (assignment.error) return <LoadError to={back} label={t('Back to the assignment')} error={assignment.error} onRetry={assignment.refetch} />;
  if (!assignment.data) return <Spinner />;
  const a = assignment.data;
  const task = tasks.data ? taskFor(tasks.data, who) : undefined;
  const status = task ? peerReviewStatus(task) : null;
  const name = task?.userName ?? t('Anonymous classmate');
  const inCanvas = canvasHref(baseUrl, peerReviewPath(courseId, assignmentId, who)) ?? a.html_url;
  const statusLabel: Record<PeerReviewStatus, string> = { done: t('Reviewed'), todo: t('To do'), waiting: t('Waiting for their submission') };

  return (
    <>
      <BackRow to={back} label={a.name}>
        {/* With no status beside it, the button alone stays on a phone's title line. */}
        <div className={`mb-4 flex flex-wrap items-start justify-between gap-3 md:mt-1 ${status ? '' : 'max-md:flex-nowrap'}`}>
          <h2 className={itemTitleClass}>{t('Peer review: {name}', { name })}</h2>
          <div className="flex flex-wrap items-center gap-2">
            {status && <span className={`rounded-full px-3 py-1 text-sm font-medium ${statusClass[status]}`}>{statusLabel[status]}</span>}
            <OpenInCanvas href={inCanvas} button />
          </div>
        </div>
      </BackRow>

      {!token ? (
        <Card>
          <p className="text-sm text-muted">{t('Peer reviews need a Canvas access token, which you are not using. Review in Canvas, or add a token in Settings → Account.')}</p>
        </Card>
      ) : tasks.data && !task ? (
        <Card>
          <p className="text-sm text-muted">{t('This work is not among the peer reviews Canvas gave you.')}</p>
        </Card>
      ) : work.error ? (
        <ErrorMessage error={work.error} onRetry={work.refetch} />
      ) : !work.data ? (
        <Spinner />
      ) : (
        <Review courseId={courseId} assignment={a} who={who} sub={work.data} done={status === 'done'} inCanvas={inCanvas} />
      )}
    </>
  );
}

/** The review itself, once the classmate's work has loaded: their work and the rubric on the left, comments on the right. */
function Review({ courseId, assignment: a, who, sub, done, inCanvas }: { courseId: number; assignment: Assignment; who: Reviewee; sub: Submission; done: boolean; inCanvas: string }) {
  const api = useApi();
  const store = useQueryStore();
  const { user } = useAuth();
  const assignmentId = a.id;
  const criteria = a.rubric ?? [];
  const rubricInfo = useRubricSelfAssessment(assignmentId, criteria.length > 0);
  const assessments = useRubricAssessments(criteria.length > 0 ? (sub.id ?? null) : null);
  // The student's own review of this work, to change. Canvas shows a reviewer only theirs, and maybe only once the
  // classmate's grade is posted: a review done without it showing can still be sent again (Canvas replaces it).
  const mine: RubricAssessmentRecord | undefined = assessments.data?.find((r) => r.type === 'peer_review' && (r.assessorId == null || r.assessorId === user?.id));
  const [editing, setEditing] = useState(false);

  // After a review or a comment: this work (its comments) and the list of reviews (done or not), and the rubric.
  const refresh = () =>
    store.refreshMatching(
      (key) => key === `classmateSubmission:${courseId}:${assignmentId}:${revieweeKey(who)}` || key === `peerReviews:${assignmentId}` || (sub.id != null && key === `rubricAssessments:${sub.id}`),
    );
  const associationId = rubricInfo.data?.associationId ?? null;
  const assess = async (scores: RubricScores) => {
    await api.assessWithRubric(courseId, associationId!, who, 'peer_review', scores, mine?.id);
    setEditing(false);
    refresh();
  };
  const hidePoints = !!a.rubric_settings?.hide_points;
  const freeForm = !!a.rubric_settings?.free_form_criterion_comments;

  return (
    <div className={columnsClass}>
      <div className={mainColumnClass}>
        <Card title={t('Their work')}>
          <ClassmateWork sub={sub} inCanvas={inCanvas} />
        </Card>
        {criteria.length > 0 && (
          <Card
            title={t('Rubric')}
            action={
              mine && !editing ? (
                <button type="button" onClick={() => setEditing(true)} className={`text-sm ${linkClass}`}>
                  {t('Change your review')}
                </button>
              ) : undefined
            }
          >
            {(!rubricInfo.data && !rubricInfo.error) || (!assessments.data && !assessments.error) ? (
              <Spinner />
            ) : !associationId ? (
              <>
                <RubricView criteria={criteria} scores={undefined} hidePoints={hidePoints} />
                <p className="mt-4 text-sm text-muted">
                  {t('Courseline could not find where Canvas takes this rubric.')}{' '}
                  <a href={inCanvas} target="_blank" rel="noreferrer" className={linkClass}>
                    <ExternalLabel>{t('Fill it in in Canvas')}</ExternalLabel>
                  </a>
                </p>
              </>
            ) : mine && !editing ? (
              <RubricView criteria={criteria} scores={mine.scores} hidePoints={hidePoints} />
            ) : done && !editing ? (
              <div className="space-y-3 text-sm">
                <p className="text-muted">{t('You have filled in the rubric for this work.')}</p>
                <button type="button" onClick={() => setEditing(true)} className={buttonClass('secondary')}>
                  {t('Fill it in again')}
                </button>
              </div>
            ) : (
              <RubricForm
                keepAs={`peer rubric ${courseId} ${assignmentId} ${JSON.stringify(who)}`}
                criteria={criteria}
                initial={mine?.scores}
                hidePoints={hidePoints}
                freeForm={freeForm}
                submitLabel={mine || done ? t('Save review') : t('Submit review')}
                onSubmit={assess}
                onCancel={mine || done ? () => setEditing(false) : undefined}
              />
            )}
          </Card>
        )}
      </div>
      <div className={stackClass}>
        <ReviewComments courseId={courseId} assignmentId={assignmentId} who={who} sub={sub} onSent={refresh} />
      </div>
    </div>
  );
}

/** What the classmate handed in: the text, the link, the files; kinds Courseline cannot show open in Canvas. */
function ClassmateWork({ sub, inCanvas }: { sub: Submission; inCanvas: string }) {
  if (sub.workflow_state === 'unsubmitted' || !sub.submitted_at) return <EmptyState>{t('They have not submitted anything yet.')}</EmptyState>;
  const shown = !!sub.body || !!sub.url || !!sub.attachments?.length;
  return (
    <div className="space-y-3 text-sm">
      <p className="text-muted">{t('Submitted {date}', { date: formatDue(sub.submitted_at) })}</p>
      {sub.url && (
        <a href={sub.url} target="_blank" rel="noreferrer" className={`block break-all ${linkClass}`}>
          {sub.url}
        </a>
      )}
      {sub.attachments?.length ? <Attachments list={sub.attachments} /> : null}
      {sub.body && <HtmlContent html={sub.body} />}
      {!shown && (
        <p className="text-muted">
          {t('Courseline cannot show this kind of work.')}{' '}
          <a href={inCanvas} target="_blank" rel="noreferrer" className={linkClass}>
            <ExternalLabel>{t('See it in Canvas')}</ExternalLabel>
          </a>
        </p>
      )}
    </div>
  );
}

/** The comments the student may see on the classmate's work, and a box to send one (to the classmate and the teacher). */
function ReviewComments({ courseId, assignmentId, who, sub, onSent }: { courseId: number; assignmentId: number; who: Reviewee; sub: Submission; onSent: () => void }) {
  const api = useApi();
  const { user } = useAuth();
  const draft = useUnsaved(`peer comment ${courseId} ${assignmentId} ${JSON.stringify(who)}`, { text: '' });
  const { text } = draft.value;
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const comments = sub.submission_comments ?? [];
  const send = async () => {
    if (!text.trim() || sending) return;
    setSending(true);
    setError(null);
    try {
      await draft.send(() => api.postPeerReviewComment(courseId, assignmentId, who, text.trim()));
      draft.restart();
      onSent();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSending(false);
    }
  };
  return (
    <Card title={t('Comments')}>
      {comments.length === 0 ? (
        <EmptyState>{t('No comments yet.')}</EmptyState>
      ) : (
        <ul className="space-y-3">
          {comments.map((c) => (
            <li key={c.id} className="text-sm">
              <p className="text-xs text-muted">
                {c.author_id != null && c.author_id === user?.id ? t('You') : c.author_name || t('Anonymous classmate')} · {formatDue(c.created_at)}
              </p>
              <p className="whitespace-pre-wrap">{c.comment}</p>
              {c.attachments?.length ? (
                <div className="mt-1.5">
                  <Attachments list={c.attachments} />
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
        className="mt-4 border-t border-separator pt-4"
      >
        <TypedBack back={draft.back} failed={draft.failed} restart={() => (draft.restart(), setError(null))} busy={sending} className="mb-2" />
        <Composer narrow text={text} onText={(text) => draft.change({ text })} sending={sending} error={error} onSend={() => void send()} label={t('Write a comment for them…')} hint={t('Comment…')} />
      </form>
    </Card>
  );
}
