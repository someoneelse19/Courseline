import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import type { Assignment } from '../api/types';
import { useAuth } from '../context/AuthContext';
import { useAssignments, useCourseColors } from '../hooks/useCanvasData';
import { isQuiz } from '../lib/canvasTab';
import { formatDue, formatPoints } from '../lib/format';
import { canvasLinkRoute, linkedAssignments, type LinkedAssignment } from '../lib/html';
import { t } from '../i18n';
import { assignmentStatus } from './AssignmentList';
import { UiIcon } from './icons';

// The assignments and quizzes a page links to, as cards under it, the way an assignment shows the files its
// instructions link to (components/Attachments.tsx): the icon in the course's color, the name, when it is due and
// how it stands. Each opens the assignment in Courseline.

export function LinkedAssignments({ html }: { html: string }) {
  const { baseUrl } = useAuth();
  const links = useMemo(() => linkedAssignments(html, baseUrl), [html, baseUrl]);
  if (links.length === 0) return null;
  return (
    <div className="mt-4">
      <h3 className="mb-1.5 text-xs font-medium text-muted">{t('Linked assignments')}</h3>
      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
        {links.map((l) => (
          <AssignmentLinkCard key={`${l.link.kind}:${l.link.courseId}:${l.link.kind === 'assignment' ? l.link.assignmentId : l.link.quizId}`} linked={l} />
        ))}
      </div>
    </div>
  );
}

function AssignmentLinkCard({ linked }: { linked: LinkedAssignment }) {
  const { link, text } = linked;
  // The course's assignment list (usually loaded already), not one request per card.
  const { data } = useAssignments(link.courseId);
  const colorOf = useCourseColors();
  const a: Assignment | undefined = data?.find((x) =>
    link.kind === 'assignment' ? Number(x.id) === link.assignmentId : x.quiz_id != null && Number(x.quiz_id) === link.quizId,
  );
  const name = a?.name ?? (text || (link.kind === 'quiz' ? t('Quiz') : t('Assignment')));
  const status = a ? assignmentStatus(a) : null;
  const meta = a ? [formatDue(a.due_at), a.points_possible != null ? t('{n} pts', { n: formatPoints(a.points_possible) }) : null].filter(Boolean).join(' · ') : null;
  const quiz = link.kind === 'quiz' || (a ? isQuiz(a) : false);
  return (
    <Link
      to={a ? `/courses/${link.courseId}/assignments/${a.id}` : canvasLinkRoute(link)}
      className="flex min-w-0 items-center gap-2.5 rounded-xl bg-fill px-3 py-2 text-left transition-colors hover:bg-fill-strong"
    >
      <span style={{ color: colorOf(link.courseId) }}>
        <UiIcon name={quiz ? 'quiz' : 'assignment'} className="h-6 w-6" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-xs font-medium">{name}</span>
        {meta && <span className="block truncate text-[11px] text-muted">{meta}</span>}
      </span>
      {status && <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${status.className}`}>{status.label}</span>}
    </Link>
  );
}
