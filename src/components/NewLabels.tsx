import type { Assignment } from '../api/types';
import { useAuth } from '../context/AuthContext';
import { useMySubmission } from '../hooks/useCanvasData';
import { resolveNewGrade, type NewFeedbackKind } from '../hooks/useReadState';
import { t } from '../i18n';
import { NewPill } from './ui';

/** "New grade", "New feedback" or both, beside an assignment's name: the same words in Grades, Assignments and By unit. */
export function NewLabels({ courseId, assignment, kind }: { courseId: number; assignment: Assignment; kind: NewFeedbackKind }) {
  return (
    <span className="inline-flex gap-1">
      {kind.grade === undefined && kind.canvas ? (
        <ResolvedGradeLabel courseId={courseId} assignmentId={assignment.id} canvas={kind.canvas} />
      ) : (
        kind.grade && <NewPill small dot={false}>{t('New grade')}</NewPill>
      )}
      {/* Unread, but neither a grade nor a comment: still said, or the dot would have no words. */}
      {(kind.comments || kind.grade === false) && <NewPill small dot={false}>{t('New feedback')}</NewPill>}
    </span>
  );
}

/** Graded and with unread comments: whether the grade is new too takes the comments' times (one request, cached for the assignment's page). */
function ResolvedGradeLabel({ courseId, assignmentId, canvas }: { courseId: number; assignmentId: number; canvas: NonNullable<NewFeedbackKind['canvas']> }) {
  const { user } = useAuth();
  const full = useMySubmission(courseId, assignmentId);
  return resolveNewGrade(full.data, user?.id, canvas) ? <NewPill small dot={false}>{t('New grade')}</NewPill> : null;
}
