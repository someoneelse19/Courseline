import { Navigate, useParams } from 'react-router-dom';
import { Spinner } from '../components/ui';
import { useAnnouncements, useDiscussions } from '../hooks/useCanvasData';

// /courses/:courseId/discussion_topics/:topicId, where a Canvas discussion link in a page lands (lib/html.ts
// canvasLinkRoute). Canvas links announcements the same way (an announcement is a discussion topic), and the two
// lists are apart, so the topic is looked for in both and opens on its own page. Found in neither (deleted, hidden
// from students): the discussion page, which says so and links to Canvas.

export function TopicRedirect() {
  const params = useParams();
  const courseId = Number(params.courseId);
  const topicId = Number(params.topicId);
  const discussions = useDiscussions(courseId);
  const announcements = useAnnouncements(courseId);
  const base = `/courses/${courseId}`;

  if (discussions.data?.some((x) => x.id === topicId)) return <Navigate to={`${base}/discussions/${topicId}`} replace />;
  if (announcements.data?.some((x) => x.id === topicId)) return <Navigate to={`${base}/announcements/${topicId}`} replace />;
  const settled = (q: { data?: unknown; error?: unknown }) => q.data !== undefined || q.error !== undefined;
  if (!settled(discussions) || !settled(announcements)) return <Spinner />;
  return <Navigate to={`${base}/discussions/${topicId}`} replace />;
}
