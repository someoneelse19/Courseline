import { useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import type { Assignment } from '../api/types';
import { useAuth } from '../context/AuthContext';
import { useCourseColors } from '../hooks/useCanvasData';
import { startFeedbackRecord } from '../lib/feedback';
import { useNewFeedbackKind, type NewFeedbackKind } from '../hooks/useReadState';
import { assignmentTone, FADED_NAME, isDone, isSubmittedUndated, sortAssignments, TONE_CLASSES } from '../lib/assignmentState';
import { formatDay, formatDue, formatPoints, isPast } from '../lib/format';
import { NewLabels } from './NewLabels';
import { EmptyState, rowsClass } from './ui';
import { t } from '../i18n';

/** The badge for an assignment. Its color is the same scheme as the calendar (lib/assignmentState.ts). */
export function assignmentStatus(a: Assignment): { label: string; className: string } {
  const s = a.submission;
  const tone = assignmentTone(a);
  const className = TONE_CLASSES[tone];
  if (s?.excused) return { label: t('Excused'), className };
  // Before the score: an automatic zero is still missing. Closed: missing, and too late to hand in now.
  if (tone === 'missing') return { label: t('Missing'), className };
  if (tone === 'closed') return { label: t('Missing · closed'), className };
  if (s?.workflow_state === 'graded' && s.score != null) return { label: `${formatPoints(s.score)}/${a.points_possible != null ? formatPoints(a.points_possible) : '?'}`, className };
  if (s?.workflow_state === 'graded') return { label: t('Graded'), className };
  if (s?.workflow_state === 'submitted' || s?.workflow_state === 'pending_review')
    return { label: s.late ? t('Submitted (late)') : t('Submitted'), className };
  if (isPast(a.due_at)) return { label: t('Past due'), className };
  return { label: t('To do'), className };
}

const NO_COURSES: number[] = [];
/** The planner says that something is new, not what. */
const SOMETHING_NEW: NewFeedbackKind = { grade: false, comments: true };

/** Sorted by relevance (see sortAssignments): upcoming soonest first, then past most recent first, undated last. */
export function AssignmentList({
  assignments,
  courseNames,
  missingFirst = false,
  empty,
  unread: known,
}: {
  assignments: Assignment[];
  /** When given, each row shows its course name (for lists spanning several courses). */
  courseNames?: ReadonlyMap<number, string>;
  /** Missing work at the top (a course's list, and the Pending tab of All assignments). */
  missingFirst?: boolean;
  /** What an empty list says (default "No assignments."). */
  empty?: string;
  /** Whether a row has feedback not opened yet, when the screen knows already; else Canvas is asked course by course. */
  unread?: (a: Assignment) => boolean;
}) {
  const colorOf = useCourseColors();
  const { user } = useAuth();
  // A course seen for the first time starts its feedback record (the fallback when Canvas's read state is not known):
  // what is graded already is not "new".
  const courseKey = [...new Set(assignments.map((a) => a.course_id))].join(',');
  const courseIds = useMemo(() => (courseKey ? courseKey.split(',').map(Number) : []), [courseKey]);
  const asked = useNewFeedbackKind(user?.id, known ? NO_COURSES : courseIds);
  const kindOf = known ? (a: Assignment) => (known(a) ? SOMETHING_NEW : null) : asked;
  useEffect(() => {
    if (courseIds.length) startFeedbackRecord(courseIds);
  }, [courseIds]);
  if (assignments.length === 0) return <EmptyState>{empty ?? t('No assignments.')}</EmptyState>;

  const sorted = sortAssignments(assignments, Date.now(), { missingFirst });

  return (
    <ul className={rowsClass(3)}>
      {sorted.map((a) => {
        const st = assignmentStatus(a);
        const kind = kindOf(a);
        return (
          <li key={a.id} className="flex items-center justify-between gap-3 py-3">
            <div className="min-w-0">
              <Link to={`/courses/${a.course_id}/assignments/${a.id}`} className={`flex items-center gap-2 hover:underline ${isDone(a) ? FADED_NAME : 'font-medium'}`}>
                {kind && <span aria-hidden className="h-2 w-2 shrink-0 rounded-full bg-accent-600 dark:bg-accent-400" />}
                <span className="truncate">{a.name}</span>
              </Link>
              {/* On a phone the course has a line of its own: beside the date it would be cut to a few letters. */}
              <p className="flex items-center gap-1.5 text-xs text-muted max-md:flex-wrap max-md:gap-y-0.5">
                {courseNames?.has(a.course_id) && (
                  <>
                    <span className="flex min-w-0 items-center gap-1.5 max-md:basis-full">
                      <span aria-hidden className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: colorOf(a.course_id) }} />
                      <span className="truncate">{courseNames.get(a.course_id)}</span>
                    </span>
                    <span aria-hidden className="max-md:hidden">·</span>
                  </>
                )}
                <span className="md:shrink-0">
                  {isSubmittedUndated(a)
                    ? t('No due date · submitted {date}', { date: formatDay(a.submission!.submitted_at) })
                    : a.due_at || !(a.created_at ?? a.unlock_at)
                      ? formatDue(a.due_at)
                      : t('No due date · posted {date}', { date: formatDay(a.created_at ?? a.unlock_at) })}
                </span>
                {kind && <NewLabels courseId={a.course_id} assignment={a} kind={kind} />}
              </p>
            </div>
            <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${st.className}`}>{st.label}</span>
          </li>
        );
      })}
    </ul>
  );
}
