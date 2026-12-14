import { useEffect } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import type { DiscussionTopic } from '../api/types';
import { Attachments } from '../components/Attachments';
import { HtmlContent } from '../components/HtmlContent';
import { ModuleItemNav } from '../components/ModuleProgress';
import { canReply, TopicReplies } from '../components/TopicReplies';
import { BackLink, buttonClass, Card, EmptyState, ErrorMessage, ExternalLabel, Spinner } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useAnnouncements, useCourse, useDiscussions } from '../hooks/useCanvasData';
import { useMarkPostsRead } from '../hooks/useReadState';
import type { QueryResult } from '../hooks/useQuery';
import { formatDue } from '../lib/format';
import { t, tn } from '../i18n';

// One announcement or discussion on its own page: the whole post with its files, and the replies under it as a
// conversation. Routes: /courses/:courseId/announcements/:topicId and /discussions/:topicId (under the course's header
// and tabs), and the same two under /communities/:courseId, which go back to the community. The post comes from the
// course's list, so opening it from there asks Canvas only for the replies.

function TopicScreen({ query, back }: { query: QueryResult<DiscussionTopic[]>; back: { to: string; label: string } }) {
  const { courseId: course, topicId } = useParams();
  const courseId = Number(course);
  const { source, baseUrl } = useAuth();
  const community = useLocation().pathname.startsWith('/communities/');
  const name = useCourse(courseId).data?.name;
  const topic = query.data?.find((x) => x.id === Number(topicId));
  const replies = topic?.discussion_subentry_count ?? 0;

  return (
    <>
      {community ? <BackLink to={`/communities/${courseId}`}>{name ?? t('Communities')}</BackLink> : <BackLink to={back.to}>{back.label}</BackLink>}
      {query.error ? (
        <ErrorMessage error={query.error} onRetry={query.refetch} />
      ) : !query.data ? (
        <Spinner />
      ) : !topic ? (
        <EmptyState>
          {t('This post is not in the course anymore, or you cannot see it.')}{' '}
          <a href={`${baseUrl ?? ''}/courses/${courseId}/discussion_topics/${topicId}`} target="_blank" rel="noreferrer" className="underline">
            <ExternalLabel>{t('Open in Canvas')}</ExternalLabel>
          </a>
        </EmptyState>
      ) : (
        <>
          <div className="mb-4 mt-1 flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-xl font-bold tracking-tight">{topic.title}</h2>
              <p className="mt-1 text-sm text-muted">{[topic.author?.display_name, topic.posted_at ? formatDue(topic.posted_at) : null].filter(Boolean).join(' · ')}</p>
            </div>
            {topic.html_url && (
              <a href={topic.html_url} target="_blank" rel="noreferrer" className={buttonClass()}>
                <ExternalLabel>{t('Open in Canvas')}</ExternalLabel>
              </a>
            )}
          </div>
          <div className="space-y-6">
            <Card>
              {topic.message ? <HtmlContent html={topic.message} /> : <EmptyState>{t('No message.')}</EmptyState>}
              {!!topic.attachments?.length && (
                <div className="mt-4 max-w-sm">
                  <Attachments list={topic.attachments} thumbnails={false} onMissing={() => topic.html_url && window.open(topic.html_url, '_blank', 'noopener,noreferrer')} />
                </div>
              )}
            </Card>
            {(replies > 0 || (source === 'token' && canReply(topic))) && (
              <Card title={replies > 0 ? tn(replies, '{n} reply', '{n} replies') : t('Replies')}>
                {source === 'token' ? (
                  <TopicReplies courseId={courseId} topic={topic} />
                ) : (
                  <EmptyState>{t('Reading replies here needs a Canvas access token. Open this in Canvas to read them.')}</EmptyState>
                )}
              </Card>
            )}
          </div>
          <ModuleItemNav courseId={courseId} assetType="Discussion" assetId={topic.id} />
        </>
      )}
    </>
  );
}

export function AnnouncementPage() {
  const courseId = Number(useParams().courseId);
  const query = useAnnouncements(courseId);
  const topicId = Number(useParams().topicId);
  const topic = query.data?.find((x) => x.id === topicId);
  const markPostsRead = useMarkPostsRead();
  useEffect(() => {
    if (topic) markPostsRead(courseId, [topic]);
  }, [courseId, topic, markPostsRead]);
  return <TopicScreen key={topicId} query={query} back={{ to: `/courses/${courseId}/announcements`, label: t('Announcements') }} />;
}

export function DiscussionPage() {
  const courseId = Number(useParams().courseId);
  return <TopicScreen key={useParams().topicId} query={useDiscussions(courseId)} back={{ to: `/courses/${courseId}/discussions`, label: t('Discussions') }} />;
}
