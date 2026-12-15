import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useAssignmentTeammates } from '../hooks/useCanvasData';
import { t } from '../i18n';
import { Card, ErrorMessage, Spinner } from './ui';

/**
 * A group assignment's "Your group": who hands it in with the student (one submission for the group), each with a
 * Message link. Token mode only; nothing until Canvas names the group.
 */
export function TeammatesCard({ courseId, assignmentId, individually }: { courseId: number; assignmentId: number; individually?: boolean }) {
  const { user } = useAuth();
  const team = useAssignmentTeammates(courseId, assignmentId, true);
  const others = (team.data ?? []).filter((m) => Number(m.id) !== Number(user?.id));
  if (team.data && others.length === 0) return null;
  return (
    <Card title={t('Your group')}>
      <p className="-mt-1 mb-3 text-xs text-muted">
        {individually ? t('A group assignment: you hand it in together, and each of you gets a grade of your own.') : t('A group assignment: you hand it in together, and the grade is for the whole group.')}
      </p>
      {team.error ? (
        <ErrorMessage error={team.error} onRetry={team.refetch} />
      ) : !team.data ? (
        <Spinner />
      ) : (
        <ul className="divide-y divide-separator">
          {others.map((m) => (
            <li key={m.id} className="flex items-center gap-2 py-2 text-sm">
              <span className="min-w-0 flex-1 truncate font-medium">
                {m.name}
                {m.pronouns && <span className="ml-1.5 text-xs font-normal text-muted">({m.pronouns})</span>}
              </span>
              <Link to={`/messages/new?context_id=course_${courseId}&user_id=${m.id}`} className="text-xs font-medium text-accent-700 hover:underline dark:text-accent-300">
                {t('Message')}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
