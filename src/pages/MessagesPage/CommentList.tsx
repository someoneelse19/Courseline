import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { isCut } from '../../api/cutList';
import type { CommentThread } from '../../api/types';
import { ErrorMessage, Spinner } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useCommentThreads, useCourses } from '../../hooks/useCanvasData';
import { t } from '../../i18n';
import { foldText } from '../../lib/courseSearch';
import { listTime } from '../../lib/messages';
import { Avatar, type ListChoice } from './ConversationList';

// Messages → Submission comments: the student's submissions with comments, newest first, as in Canvas's inbox. Each
// opens its assignment, where the comments are read and answered (opening it marks them read).

export function CommentList({ choice }: { choice: ListChoice }) {
  const { user } = useAuth();
  const { data, error, refetch } = useCommentThreads();
  // The student's own name for the course, where it is one of theirs now.
  const { data: courses } = useCourses();
  const nameOf = (c: CommentThread) => courses?.find((x) => x.id === c.courseId)?.name ?? c.courseName;
  const query = foldText(choice.query.trim());
  const shown = useMemo(
    () =>
      data?.filter(
        (c) =>
          (choice.courseId === null || c.courseId === choice.courseId) &&
          (choice.personId === null || c.authorId === choice.personId) &&
          (!query || foldText([c.assignmentName, c.courseName, c.author ?? '', c.text].join(' ')).includes(query)),
      ),
    [data, choice.courseId, choice.personId, query],
  );
  if (error) return <div className="p-4"><ErrorMessage error={error} onRetry={refetch} /></div>;
  if (!shown) return <Spinner />;
  if (!shown.length) return <p className="p-4 text-sm text-muted">{data!.length ? t('No comments match.') : t('No comments on your submissions yet.')}</p>;
  return (
    <ul className="min-h-0 flex-1 divide-y divide-separator overflow-y-auto">
      {shown.map((c) => {
        const author = c.authorId !== null && c.authorId === Number(user?.id) ? t('You') : (c.author ?? t('Anonymous'));
        return (
          <li key={c.submissionId}>
            <Link to={`/courses/${c.courseId}/assignments/${c.assignmentId}`} className="flex gap-3 px-4 py-3 hover:bg-fill">
              <Avatar name={c.assignmentName} contextCode={`course_${c.courseId}`} />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2">
                  <span className={`truncate text-sm ${c.unread ? 'font-semibold' : 'font-medium'}`}>{c.assignmentName}</span>
                  <span className="shrink-0 text-xs text-muted">{listTime(c.at)}</span>
                </span>
                <span className="block truncate text-xs text-muted">{nameOf(c)}</span>
                <span className="flex items-center gap-2">
                  <span className={`truncate text-xs ${c.unread ? 'font-semibold text-label' : 'text-muted'}`}>{`${author}: ${c.text || t('Recorded comment')}`}</span>
                  {c.unread && <span role="img" aria-label={t('Unread')} className="ml-auto h-2 w-2 shrink-0 rounded-full bg-accent-600" />}
                </span>
              </span>
            </Link>
          </li>
        );
      })}
      {isCut(data) && <li className="p-3 text-center text-xs text-muted">{t('Older ones are on each assignment’s page.')}</li>}
    </ul>
  );
}
