import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { SubmissionMarks } from './SubmissionMarks';
import type { Assignment, ScoreStatistics, Submission, SubmissionAttempt } from '../api/types';
import { useApi, useAuth } from '../context/AuthContext';
import { useUnsaved } from '../context/TrailContext';
import type { QueryResult } from '../hooks/useQuery';
import { formatDue, formatGradeText, formatNumber, formatPoints } from '../lib/format';
import { usePhone } from '../hooks/usePhone';
import { MiniRing, ScoreRing, StatsTrack } from './GradeCard';
import { ToolCard } from './ToolCard';
import { htmlText, shorten } from '../lib/html';
import { loadFailure } from '../lib/loadFailure';
import { Attachments } from './Attachments';
import { MediaComment } from './MediaComment';
import { Composer, useAttachments } from './Composer';
import { HtmlContent } from './HtmlContent';
import { Overlay, OverlayPanel } from './Overlay';
import { Select } from './Select';
import { TypedBack } from './TypedBack';
import { Card, EmptyState, ErrorMessage, ExternalLabel, FailedLine, NewPill, Spinner, linkClass } from './ui';
import { usePeerReviewTasks } from '../hooks/useCanvasData';
import { attemptSubmission, canvasHref, peerReviewPagePath, peerReviewPath, peerReviewStatus, similarityReports, similarityStatus, submittedAttempts, type PeerReviewStatus, type Similarity } from '../lib/submissionInfo';
import { t } from '../i18n';
import { OpenInCanvas } from './OpenInCanvas';

// What was handed in and the feedback on it: the "Your submission" and "Feedback" cards of the assignment page, also
// shown when an assignment is opened on the Grades screen. Which feedback is new comes from useOpenFeedback
// (hooks/useReadState.ts).

/** "Your submission": the grade (with the class's statistics) and what was handed in; a long one opens whole in an overlay. */
export function SubmissionCard({
  assignment: a,
  submission,
  sub,
  newGrade,
  children,
  history,
}: {
  assignment: Assignment;
  /** The full submission, as loading. */
  submission: QueryResult<Submission>;
  /** What to show: the full submission, or the one the assignment carries until it loads. */
  sub: Submission | undefined;
  newGrade?: boolean;
  /** Shown under the submission: a quiz's question results. */
  children?: ReactNode;
  /** Every attempt (`submission_history`); with two or more, a switcher picks the one shown. */
  history?: SubmissionAttempt[];
}) {
  const attempts = useMemo(() => submittedAttempts(history), [history]);
  // null: the latest (the submission itself, which carries the class statistics and the question results).
  const [picked, setPicked] = useState<number | null>(null);
  const latest = attempts[attempts.length - 1]?.attempt ?? null;
  const older = picked != null && picked !== latest ? attempts.find((h) => h.attempt === picked) : undefined;
  const switcher =
    attempts.length > 1 ? (
      <AttemptSwitcher attempts={attempts} value={older ? picked! : latest!} onChange={(n) => setPicked(n === latest ? null : n)} />
    ) : undefined;
  return (
    <Card title={t('Your submission')} action={switcher}>
      {submission.error && !a.submission ? (
        <ErrorMessage error={submission.error} onRetry={submission.refetch} />
      ) : !sub && submission.loading ? (
        <Spinner />
      ) : older ? (
        <div className="space-y-3 text-sm">
          <p className="text-xs text-muted">{t('An earlier attempt, as you submitted it.')}</p>
          <SubmissionView key={`attempt-${older.attempt}`} sub={attemptSubmission(older)} points={a.points_possible} />
        </div>
      ) : (
        <div className="space-y-3 text-sm">
          {sub && <SubmissionMarks courseId={Number(a.course_id)} sub={sub} />}
          <SubmissionView sub={sub} points={a.points_possible} stats={a.score_statistics} newGrade={newGrade} />
          {/* The assignment's own copy of it, without the files and comments. */}
          {!submission.data && loadFailure(submission.error) && (
            <FailedLine error={submission.error} onRetry={submission.refetch}>
              {t('Couldn’t load all of your submission.')}
            </FailedLine>
          )}
          {children}
        </div>
      )}
    </Card>
  );
}

/** Picks which attempt the submission card shows: "Attempt 2 · Nov 3, 10:00", the latest marked. */
function AttemptSwitcher({ attempts, value, onChange }: { attempts: SubmissionAttempt[]; value: number; onChange: (attempt: number) => void }) {
  const latest = attempts[attempts.length - 1]?.attempt;
  return (
    <Select
      label={t('Attempt')}
      size="sm"
      className="max-w-[14rem]"
      value={value}
      onChange={onChange}
      options={[...attempts].reverse().map((h) => {
        const short = t('Attempt {n}', { n: h.attempt! });
        const name = h.attempt === latest ? t('Attempt {n} (latest)', { n: h.attempt! }) : short;
        // The rest only in the list: beside the card's title there is no room for it, and the card says the date below.
        return { value: h.attempt!, short, label: h.submitted_at ? `${name} · ${formatDue(h.submitted_at)}` : name };
      })}
    />
  );
}

/** "Feedback": the comments on the submission, the new ones marked, and a reply box (with a token). */
export function FeedbackCard({
  courseId,
  assignmentId,
  submission,
  sub,
  newCommentIds,
  readOnly,
  groupAssignment,
}: {
  courseId: number;
  assignmentId: number;
  /** The full submission, as loading: only it has the comments. */
  submission: QueryResult<Submission>;
  /** As in SubmissionCard. */
  sub: Submission | undefined;
  newCommentIds: ReadonlySet<number>;
  /** No reply box (the extension cannot write to Canvas). */
  readOnly: boolean;
  /** A group assignment: a reply can go to the whole group (on by default when it is graded as a group). */
  groupAssignment?: { individually: boolean };
}) {
  const { user, baseUrl } = useAuth();
  // Undefined: not known, so never "No messages yet".
  const comments = sub?.submission_comments ?? (submission.data ? [] : undefined);
  // Where Canvas shows this submission and its comments (a recording plays there).
  const submissionInCanvas = user ? canvasHref(baseUrl, `/courses/${courseId}/assignments/${assignmentId}/submissions/${user.id}`) : undefined;
  return (
    <Card title={newCommentIds.size > 0 ? `${t('Feedback')} · ${t('{n} new', { n: newCommentIds.size })}` : t('Feedback')}>
      {!comments ? (
        submission.error ? (
          <FailedLine error={submission.error} onRetry={submission.refetch}>
            {t('Couldn’t load the feedback.')}
          </FailedLine>
        ) : (
          <Spinner />
        )
      ) : comments.length === 0 ? (
        <EmptyState>{t('No messages yet.')}</EmptyState>
      ) : (
        <ul className="space-y-3">
          {comments.map((c) => (
            <li key={c.id} className={`text-sm ${newCommentIds.has(c.id) ? '-ml-3 border-l-2 border-accent-500 pl-2.5' : ''}`}>
              <p className="flex items-center gap-2 text-xs text-muted">
                <span>
                  {c.author_id === user?.id ? t('You') : c.author_name} · {formatDue(c.created_at)}
                </span>
                {newCommentIds.has(c.id) && <NewPill small>{t('New')}</NewPill>}
              </p>
              {/* Comments are plain text: whitespace-pre-wrap keeps line breaks, React escapes the rest. */}
              <p className="whitespace-pre-wrap">{c.comment}</p>
              {c.media_comment && <MediaComment media={c.media_comment} fallback={submissionInCanvas} />}
              {c.attachments?.length ? (
                <div className="mt-1.5">
                  <Attachments list={c.attachments} />
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {!readOnly && <ReplyBox courseId={courseId} assignmentId={assignmentId} group={groupAssignment} onSent={submission.refetch} />}
    </Card>
  );
}

/**
 * Posts a comment on your own submission (visible to your instructor), with one optional file. On a group assignment it
 * can go to the whole group (Canvas's group_comment), as it does by default when the group gets one grade.
 */
function ReplyBox({ courseId, assignmentId, group, onSent }: { courseId: number; assignmentId: number; group?: { individually: boolean }; onSent: () => void }) {
  const api = useApi();
  const { user } = useAuth();
  const draft = useUnsaved(`comment ${courseId} ${assignmentId}`, { text: '', files: [] as File[], toGroup: !!group && !group.individually });
  const { text, toGroup } = draft.value;
  const attach = useAttachments(draft.value.files, (files) => draft.change({ files }), 1);
  const file = attach.files[0];
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async () => {
    if ((!text.trim() && !file) || !user || sending) return;
    setSending(true);
    setError(null);
    try {
      // The file goes up first (to the comment's own upload slot); the comment then carries its id.
      await draft.send(async () => {
        const fileIds = file ? [(await api.uploadSubmissionCommentFile(courseId, assignmentId, user.id, file)).id] : [];
        await api.postSubmissionComment(courseId, assignmentId, user.id, text.trim(), fileIds, { group: !!group && toGroup });
      });
      draft.restart();
      onSent(); // refetch so the new message appears
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSending(false);
    }
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
      className="mt-4 space-y-2 border-t border-separator pt-4"
    >
      <TypedBack back={draft.back} failed={draft.failed} restart={() => (draft.restart(), setError(null))} busy={sending} />
      <Composer
        text={text}
        onText={(text) => draft.change({ text })}
        attach={attach}
        fileAlone
        narrow
        sending={sending}
        error={error}
        onSend={() => void send()}
        label={t('Write a reply…')}
        hint={t('Reply…')}
      />
      {group && (
        <label className="flex w-fit items-center gap-2 text-xs text-muted">
          <input type="checkbox" checked={toGroup} disabled={sending} onChange={(e) => draft.change({ toGroup: e.target.checked })} />
          {t('Send to the whole group')}
        </label>
      )}
    </form>
  );
}

/** When it was handed in. Graded without anything handed in (an automatic zero, work on paper) there is no date to give. */
export function handedInText(sub: Pick<Submission, 'submitted_at' | 'late' | 'attempt' | 'missing'>): string {
  if (!sub.submitted_at) return sub.missing ? t('Not submitted (marked missing)') : t('Graded without a submission');
  return [
    t('Submitted {date}', { date: formatDue(sub.submitted_at) }) + (sub.late ? ` ${t('(late)')}` : ''),
    ...(sub.attempt ? [t('attempt {n}', { n: sub.attempt })] : []),
  ].join(' · ');
}

export function SubmissionView({
  sub,
  points,
  stats,
  newGrade,
}: {
  sub: Submission | undefined;
  points: number | null;
  stats?: ScoreStatistics;
  newGrade?: boolean;
}) {
  const phone = usePhone();
  const [full, setFull] = useState(false);
  const body = sub?.body ?? '';
  const bodyText = useMemo(() => (body ? htmlText(body) : ''), [body]);
  if (!sub || sub.workflow_state === 'unsubmitted') {
    return <EmptyState>{sub?.missing ? t('Marked missing.') : t('Nothing submitted yet.')}</EmptyState>;
  }

  const graded = sub.score != null;
  const isTruncated = bodyText.length > 300 || (sub.attachments?.length ?? 0) > 2;
  const truncatedBody = shorten(bodyText, 300);

  return (
    <div className="space-y-3 text-sm max-md:space-y-2">
      {graded && newGrade && <NewPill small>{t('New grade')}</NewPill>}
      {phone ? (
        <ScoreLine sub={sub} points={points} stats={stats} />
      ) : (
        <>
          {graded && <AssignmentScoreRing score={sub.score!} points={points} grade={sub.grade} />}
          {graded && stats && <ClassStats stats={stats} score={sub.score!} points={points} />}
          <p className="text-muted">
            {handedInText(sub)}
          </p>
        </>
      )}
      {sub.points_deducted ? <p className="text-amber-800 dark:text-amber-300">{t('Late penalty: −{n} pts', { n: pts(sub.points_deducted) })}</p> : null}
      {/* Outside SubmittedWork, so a long submission cut short in the card still shows its scores. */}
      <SimilarityList sub={sub} />
      {!isTruncated && <SubmittedWork sub={sub} />}
      {isTruncated && (
        <>
          {truncatedBody && <p className="text-label">{truncatedBody}</p>}
          {sub.attachments?.length ? <p className="text-muted">{t('+ {n} attachment(s)', { n: sub.attachments.length })}</p> : null}
          <button type="button" onClick={() => setFull(true)} className={linkClass}>
            {t('...view full submission')}
          </button>
        </>
      )}
      {full && (
        <Overlay onClose={() => setFull(false)} label={t('Your submission')}>
          <OverlayPanel title={t('Your submission')} onClose={() => setFull(false)} bodyClassName="px-4 py-4 sm:px-6">
            <div className="mx-auto max-w-3xl space-y-4 text-sm">
              <p className="text-muted">
                {handedInText(sub)}
              </p>
              <SubmittedWork sub={sub} />
            </div>
          </OverlayPanel>
        </Overlay>
      )}
    </div>
  );
}

/** What was handed in: the URL, the files (as cards) and the text. */
function SubmittedWork({ sub }: { sub: Submission }) {
  return (
    <>
      {sub.url && sub.submission_type === 'basic_lti_launch' ? (
        <ToolCard url={sub.url} name={t('Your answers')} icon="quiz" />
      ) : sub.url && (
        <a href={sub.url} target="_blank" rel="noreferrer" className={`block break-all ${linkClass}`}>
          {sub.url}
        </a>
      )}
      {sub.attachments?.length ? <Attachments list={sub.attachments} /> : null}
      <AnnotationLinks sub={sub} />
      {sub.body && <HtmlContent html={sub.body} />}
    </>
  );
}

// Canvas's bands for a similarity score (Turnitin's colors: low is fine, high needs a look).
const SIMILARITY_CLASS: Record<string, string> = {
  none: 'bg-green-50 text-green-800 dark:bg-green-950 dark:text-green-300',
  acceptable: 'bg-green-50 text-green-800 dark:bg-green-950 dark:text-green-300',
  warning: 'bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-200',
  problem: 'bg-red-50 text-red-800 dark:bg-red-950 dark:text-red-300',
  failure: 'bg-red-50 text-red-800 dark:bg-red-950 dark:text-red-300',
};

/** The plagiarism tool's result for each handed-in file (and the text entry): the score, its status, the report. */
function SimilarityList({ sub }: { sub: Submission }) {
  const { baseUrl } = useAuth();
  const list = useMemo(() => similarityReports(sub), [sub]);
  if (!list.length) return null;
  const label = (s: Similarity) => {
    const status = similarityStatus(s);
    if (status === 'scored') return t('Similarity {n}%', { n: formatNumber(s.score!) });
    return status === 'pending' ? t('Similarity check pending') : t('Similarity check failed');
  };
  return (
    <ul className="space-y-1" aria-label={t('Similarity')}>
      {list.map((s) => {
        const status = similarityStatus(s);
        const report = canvasHref(baseUrl, s.reportUrl);
        return (
          <li key={`${s.tool}-${s.attachmentId ?? 'text'}`} className="flex flex-wrap items-center gap-2 text-xs">
            <span className={`rounded-full px-2 py-0.5 font-medium ${status === 'scored' ? (SIMILARITY_CLASS[s.state ?? ''] ?? 'bg-fill text-label') : 'bg-fill text-muted'}`}>{label(s)}</span>
            <span className="min-w-0 truncate text-muted">{s.name ?? t('Your text')}</span>
            {report && (
              <a href={report} target="_blank" rel="noreferrer" className={linkClass}>
                <ExternalLabel>{t('Similarity report')}</ExternalLabel>
              </a>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Canvas's DocViewer for each file it can preview, where the instructor's annotations are (a new tab, in Canvas). */
function AnnotationLinks({ sub }: { sub: Submission }) {
  const { baseUrl } = useAuth();
  const files = (sub.attachments ?? []).filter((f) => f.preview_url);
  if (!files.length) return null;
  return (
    <ul className="space-y-1">
      {files.map((f) => (
        <li key={f.id}>
          <a href={canvasHref(baseUrl, f.preview_url)} target="_blank" rel="noreferrer" className={linkClass}>
            <ExternalLabel>{t('View feedback annotations: {name}', { name: f.display_name })}</ExternalLabel>
          </a>
        </li>
      ))}
    </ul>
  );
}

const pts = formatPoints;

/** A phone's version of the ring, the class's track and the date: a small ring with the score beside it, and a line each. */
function ScoreLine({ sub, points, stats }: { sub: Submission; points: number | null; stats?: ScoreStatistics }) {
  const graded = sub.score != null;
  const letter = sub.grade && Number.isNaN(Number(sub.grade)) ? sub.grade : null;
  return (
    <div className="flex items-center gap-3">
      {graded && points != null && points > 0 && <MiniRing score={(sub.score! / points) * 100} large />}
      <div className="min-w-0">
        {graded && (
          <p className="font-semibold tabular-nums">
            {points != null ? t('{score} of {points} pts', { score: pts(sub.score!), points: pts(points) }) : t('{n} pts', { n: pts(sub.score!) })}
            {letter && ` · ${formatGradeText(letter)}`}
          </p>
        )}
        <p className="text-xs text-muted">{handedInText(sub)}</p>
        {graded && stats && (
          <p className="text-xs tabular-nums text-muted">{t('Class: {low} to {high}, median {median}', { low: pts(stats.min), high: pts(stats.max), median: pts(stats.median) })}</p>
        )}
      </div>
    </div>
  );
}

/** The score inside a ring filled to the share of the points earned, with "Out of N pts" beside it. */
function AssignmentScoreRing({ score, points, grade }: { score: number; points: number | null; grade?: string | null }) {
  return (
    <ScoreRing share={points && points > 0 ? score / points : 0} value={pts(score)} unit={t('Points')}>
      <p>{points != null ? t('Out of {n} pts', { n: formatNumber(points) }) : null}</p>
      {/* Canvas's grade text, unless it is just the score again (a number, maybe with float noise). */}
      {grade && Number.isNaN(Number(grade)) && <p className="mt-1 font-medium text-label">{formatGradeText(grade)}</p>}
    </ScoreRing>
  );
}

/** The class's low, mean, median and high for this assignment (Canvas leaves them out when the instructor hides them). */
function ClassStats({ stats, score, points }: { stats: ScoreStatistics; score: number; points: number | null }) {
  return <StatsTrack low={stats.min} mean={stats.mean} median={stats.median} high={stats.max} you={score} top={points ?? 0} format={pts} />;
}

/**
 * "Peer reviews": classmates' work the student was asked to review. Each opens its review here (pages/PeerReviewPage.tsx)
 * once there is something to review; Canvas keeps a link for kinds of work Courseline cannot show.
 */
export function PeerReviewsCard({ courseId, assignment: a }: { courseId: number; assignment: Assignment }) {
  const { baseUrl } = useAuth();
  const tasks = usePeerReviewTasks(a.id, true);
  const statusLabel: Record<PeerReviewStatus, string> = { done: t('Reviewed'), todo: t('To do'), waiting: t('Waiting for their submission') };
  const statusClass: Record<PeerReviewStatus, string> = {
    done: 'bg-green-50 text-green-800 dark:bg-green-950 dark:text-green-300',
    todo: 'bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-200',
    waiting: 'bg-fill text-muted',
  };
  return (
    <Card title={t('Peer reviews')}>
      {tasks.error ? (
        <p className="text-sm text-muted">
          {t('Courseline could not read your peer reviews.')}{' '}
          <OpenInCanvas href={a.html_url} inText />
        </p>
      ) : !tasks.data ? (
        <Spinner />
      ) : tasks.data.length === 0 ? (
        <EmptyState>{t('No peer reviews assigned to you yet.')}</EmptyState>
      ) : (
        <ul className="space-y-2">
          {tasks.data.map((task) => {
            const status = peerReviewStatus(task);
            const path = peerReviewPath(courseId, a.id, task);
            const here = status !== 'waiting' ? peerReviewPagePath(courseId, a.id, task) : undefined;
            const name = task.userName ?? t('Anonymous classmate');
            return (
              <li key={task.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                {here ? (
                  <Link to={here} className={`min-w-0 truncate font-medium ${linkClass}`}>
                    {status === 'todo' ? t('Review {name}', { name }) : name}
                  </Link>
                ) : (
                  <span className="min-w-0 truncate font-medium">{name}</span>
                )}
                <span className="flex items-center gap-2">
                  <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${statusClass[status]}`}>{statusLabel[status]}</span>
                  <OpenInCanvas href={canvasHref(baseUrl, path) ?? a.html_url} />
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
