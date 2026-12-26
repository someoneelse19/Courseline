import { useEffect, useState } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import type { DiscussionTopic, TopicContext } from '../api/types';
import { Attachments } from '../components/Attachments';
import { HtmlContent } from '../components/HtmlContent';
import { UiIcon } from '../components/icons';
import { TopicEdit } from '../components/TopicEdit';
import { canReply, GroupCopyNote, TopicReplies } from '../components/TopicReplies';
import { ModuleItemNav } from '../components/ModuleProgress';
import { BackLink, BackRow, buttonClass, Card, EmptyState, Spinner, EmptyCard, itemTitleClass, stackClass, LoadError } from '../components/ui';
import { useApi, useAuth } from '../context/AuthContext';
import { useAnnouncements, useCourse, useDiscussionCheckpoints, useDiscussions, useDiscussionTopic, useTopicReplies } from '../hooks/useCanvasData';
import { useRecordVisit } from '../hooks/useRecordVisit';
import { useMarkPostsRead } from '../hooks/useReadState';
import type { QueryResult } from '../hooks/useQuery';
import { checkpointProgress, type CheckpointProgress } from '../lib/discussions';
import { formatDue, formatNumber } from '../lib/format';
import { t, tc, tn } from '../i18n';
import { useLeaveTo } from '../context/TrailContext';
import { OpenInCanvas } from '../components/OpenInCanvas';

// One announcement or discussion on its own page: the whole post with its files, and the replies under it as a
// conversation. Routes: /courses/:courseId/announcements/:topicId and /discussions/:topicId (under the course's header
// and tabs), and the same two under /communities/:courseId, which go back to the community. The post comes from the
// course's list, so opening it from there asks Canvas only for the replies; opened before the list is in, the post is
// asked for on its own as well, alongside the list. A group's discussion
// (GroupDiscussionPage, for /groups/:groupId/discussions/:topicId) is asked for on its own.
// With a token, a discussion also has Subscribe, and a graded one with checkpoints shows them with the student's progress;
// a topic Canvas lets the student change (normally their own) has Edit and Delete (TopicEdit).

/** Subscribe / Unsubscribe to a discussion's new replies (not shown where Canvas does not say, nor where it will not let the student). */
function SubscribeButton({ context, topic }: { context: TopicContext; topic: DiscussionTopic }) {
  const api = useApi();
  const [subscribed, setSubscribed] = useState(!!topic.subscribed);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (topic.subscribed === undefined || topic.is_announcement || (!subscribed && topic.subscription_hold)) return null;
  const toggle = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.setTopicSubscribed(context, topic.id, !subscribed);
      setSubscribed(!subscribed);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <button type="button" onClick={() => void toggle()} disabled={busy} aria-pressed={subscribed} title={subscribed ? t('You get a notification for new replies') : undefined} className={buttonClass()}>
        {subscribed ? t('Unsubscribe') : t('Subscribe')}
      </button>
      {error && <p role="alert" className="w-full text-right text-xs text-red-700 dark:text-red-300">{error}</p>}
    </>
  );
}

function CheckpointList({ items }: { items: CheckpointProgress[] }) {
  return (
    <Card title={t('Checkpoints')}>
      <ul className="space-y-2 text-sm">
        {items.map((c) => {
          const met = c.done >= c.required;
          return (
            <li key={c.tag} className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${met ? 'bg-accent-600 text-white' : 'border border-control'}`}>
                {met && <UiIcon name="check" className="h-3.5 w-3.5" />}
              </span>
              <span className="font-medium">{c.tag === 'reply_to_topic' ? t('Reply to the topic') : tn(c.required, 'Reply to {n} classmate', 'Reply to {n} classmates')}</span>
              <span className="text-muted">
                {[c.due_at ? formatDue(c.due_at) : t('No due date'), c.points_possible != null ? tn(c.points_possible, '{n} pt', '{n} pts', { n: formatNumber(c.points_possible) }) : null].filter(Boolean).join(' · ')}
              </span>
              <span className="ml-auto text-xs text-muted">{met ? tc('Done', 'requirement') : t('{done} of {required}', { done: c.done, required: c.required })}</span>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

/** A graded discussion's checkpoints, with how many of each the student has written (from the replies they can see). */
function Checkpoints({ courseId, topic, assignmentId }: { courseId: number; topic: DiscussionTopic; assignmentId: number }) {
  const listed = topic.assignment?.checkpoints;
  const asked = useDiscussionCheckpoints(courseId, assignmentId).data;
  const replies = useTopicReplies(courseId, topic).data;
  const { user } = useAuth();
  const items = checkpointProgress(listed?.length ? listed : (asked ?? []), topic.reply_to_entry_required_count, replies, user ? Number(user.id) : null);
  return items.length ? <CheckpointList items={items} /> : null;
}

function TopicScreen({ context, query, back }: { context: TopicContext; query: Pick<QueryResult<DiscussionTopic[]>, 'data' | 'error' | 'refetch'>; back: { to: string; label: string } }) {
  const { courseId: course, topicId } = useParams();
  const courseId = typeof context === 'number' ? context : undefined;
  const { source, baseUrl } = useAuth();
  const location = useLocation();
  const leave = useLeaveTo();
  const community = location.pathname.startsWith('/communities/');
  const name = useCourse(Number(course)).data?.name;
  // A discussion just started here (NewDiscussion) comes along until the course's list has it.
  const started = (location.state as { topic?: DiscussionTopic } | null)?.topic;
  // Opened before the course's list is in (a link from the dashboard, a reload): the post is asked for on its own too, so
  // it and its replies need not wait for the whole list. Decided once, on arrival: from the list, the list has it.
  const [askPost] = useState(() => source === 'token' && courseId !== undefined && !query.data);
  const own = useDiscussionTopic(context, Number(topicId), askPost).data;
  const topic = query.data?.find((x) => x.id === Number(topicId)) ?? (started?.id === Number(topicId) ? started : undefined) ?? own ?? undefined;
  const replies = topic?.discussion_subentry_count ?? 0;
  const groupRoot = !!topic?.group_category_id && !topic.root_topic_id && courseId !== undefined;
  const assignmentId = topic?.assignment_id ?? topic?.assignment?.id;
  useRecordVisit(topic?.title, name);
  const canvasUrl = courseId !== undefined ? `${baseUrl ?? ''}/courses/${courseId}/discussion_topics/${topicId}` : `${baseUrl ?? ''}/groups/${(context as { groupId: number }).groupId}/discussion_topics/${topicId}`;

  // Under a course the page's own title is the course's; in a group or a community it is this one.
  const Title = courseId !== undefined && !community ? 'h2' : 'h1';
  const up = community ? { to: `/communities/${course}`, label: name ?? t('Communities') } : back;

  return (
    <>
      {!topic && !query.error && <BackLink to={up.to}>{up.label}</BackLink>}
      {!topic && query.error ? (
        <LoadError {...up} error={query.error} onRetry={query.refetch} />
      ) : !topic && !query.data ? (
        <Spinner />
      ) : !topic ? (
        <EmptyCard className="mt-3">
          {t('This post is not in the course anymore, or you cannot see it.')}{' '}
          <OpenInCanvas href={canvasUrl} inText />
        </EmptyCard>
      ) : (
        <>
          <BackRow to={up.to} label={up.label}>
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3 md:mt-1">
              <div className="min-w-0">
                <Title className={itemTitleClass}>{topic.title}</Title>
                <p className="mt-1 text-sm text-muted">{[topic.author?.display_name, topic.posted_at ? formatDue(topic.posted_at) : null].filter(Boolean).join(' · ')}</p>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2">
                {source === 'token' && !groupRoot && <SubscribeButton context={context} topic={topic} />}
                {source === 'token' && <TopicEdit context={context} topic={topic} onDeleted={() => leave(community ? `/communities/${course}` : back.to)} />}
                {topic.html_url && (
                  <OpenInCanvas href={topic.html_url} button />
                )}
              </div>
            </div>
          </BackRow>
          <div className={stackClass}>
            <Card>
              {topic.message ? <HtmlContent html={topic.message} /> : <EmptyState>{t('No message.')}</EmptyState>}
              {!!topic.attachments?.length && (
                <div className="mt-4 max-w-sm">
                  <Attachments list={topic.attachments} thumbnails={false} onMissing={() => topic.html_url && window.open(topic.html_url, '_blank', 'noopener,noreferrer')} />
                </div>
              )}
            </Card>
            {source === 'token' && courseId !== undefined && assignmentId != null && topic.assignment?.has_sub_assignments !== false && (
              <Checkpoints courseId={courseId} topic={topic} assignmentId={Number(assignmentId)} />
            )}
            {groupRoot && replies === 0 ? (
              <Card>
                <GroupCopyNote topic={topic} />
              </Card>
            ) : (
              (replies > 0 || (source === 'token' && canReply(topic, context))) && (
                <Card title={replies > 0 ? tn(replies, '{n} reply', '{n} replies') : t('Replies')}>
                  {source === 'token' ? (
                    <TopicReplies context={context} topic={topic} />
                  ) : (
                    <EmptyState>{t('Reading replies here needs a Canvas access token. Open this in Canvas to read them.')}</EmptyState>
                  )}
                </Card>
              )
            )}
          </div>
          {courseId !== undefined && <ModuleItemNav courseId={courseId} assetType="Discussion" assetId={topic.id} />}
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
  return <TopicScreen key={topicId} context={courseId} query={query} back={{ to: `/courses/${courseId}/announcements`, label: t('Announcements') }} />;
}

export function DiscussionPage() {
  const courseId = Number(useParams().courseId);
  return <TopicScreen key={useParams().topicId} context={courseId} query={useDiscussions(courseId)} back={{ to: `/courses/${courseId}/discussions`, label: t('Discussions') }} />;
}

/**
 * A group's discussion, for the route `/groups/:groupId/discussions/:topicId` (the Groups screens add it). Its API paths
 * are `/groups/:groupId/…`. `back` defaults to the group's page, `/groups/:groupId`. Also serves the group's announcements (they are topics too).
 */
export function GroupDiscussionPage({ back }: { back?: { to: string; label: string } }) {
  const { groupId: group, topicId } = useParams();
  const groupId = Number(group);
  const query = useDiscussionTopic({ groupId }, Number(topicId));
  const list = { data: query.data ? [query.data] : query.error ? undefined : query.loading ? undefined : [], error: query.error, refetch: query.refetch };
  return <TopicScreen key={topicId} context={{ groupId }} query={list} back={back ?? { to: `/groups/${groupId}`, label: t('Groups') }} />;
}
