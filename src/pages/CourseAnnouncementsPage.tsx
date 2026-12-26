import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { DiscussionTopic, TopicContext } from '../api/types';
import { ArrangedTopics } from '../components/ArrangedTopics';
import { Attachments } from '../components/Attachments';
import { CutNote } from '../components/CutNote';
import { HtmlContent } from '../components/HtmlContent';
import { NewDiscussion } from '../components/NewDiscussion';
import { TopicReplies } from '../components/TopicReplies';
import { Card, EmptyState, ErrorMessage, linkClass, NewPill, rowsClass, Spinner } from '../components/ui';
import { Disclosure, UiIcon } from '../components/icons';
import { usePhone, useSmallPhone } from '../hooks/usePhone';
import { useAuth } from '../context/AuthContext';
import { useAnnouncements, useCanStartDiscussion, useDiscussions } from '../hooks/useCanvasData';
import { formatDue } from '../lib/format';
import { previewText } from '../lib/html';
import { useIsNewPost, useMarkPostsRead, useUnreadReplies } from '../hooks/useReadState';
import { t, tn } from '../i18n';
import { OpenInCanvas } from '../components/OpenInCanvas';

// Per-course announcements (what the instructor posted) and, on their own tab, discussions (conversations), which the
// student can search and sort (ArrangedTopics). Messages
// are instructor-written HTML, so they go through HtmlContent. A post's title opens it on its own page (TopicPage.tsx);
// the rest of its row opens it in place. Replies load when asked for ("Show replies"), with a token;
// in extension mode "Open in Canvas" goes to them.

/**
 * One announcement or discussion: title, author and date, and a short preview; opening it swaps the preview for the full
 * message in its own panel, so the start of the text is not shown twice. `context` goes above the title (the community
 * a post comes from, in the communities feed). `where` is the course or group it is in, `to` is the post's own page.
 */
export function Topic({ where, to, topic, fresh = false, context }: { where: TopicContext; to: string; topic: DiscussionTopic; fresh?: boolean; context?: ReactNode }) {
  const { source } = useAuth();
  const [showReplies, setShowReplies] = useState(false);
  const replies = topic.discussion_subentry_count ?? 0;
  const unread = useUnreadReplies()(where, topic);
  const preview = useMemo(() => previewText(topic.message ?? ''), [topic.message]);
  const phone = usePhone();
  const small = useSmallPhone();
  const meta = [topic.author?.display_name, topic.posted_at ? formatDue(topic.posted_at) : null, replies > 0 ? tn(replies, '{n} reply', '{n} replies') : null].filter(Boolean).join(' · ');
  // On a phone the row goes to the post's own page.
  if (phone) {
    const labels = (
      <>
        {fresh && <NewPill small>{t('New')}</NewPill>}
        {unread > 0 && <NewPill small>{tn(unread, '{n} new reply', '{n} new replies')}</NewPill>}
      </>
    );
    return (
      <li>
        {context && <div className="pt-3">{context}</div>}
        <Link to={to} className="-mx-4 flex items-center gap-2 px-4 py-3 active:bg-fill">
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1">
              <span className="min-w-0 grow basis-40 font-medium">{topic.title}</span>
              {!small && (fresh || unread > 0) && <span className="flex flex-wrap gap-1">{labels}</span>}
            </span>
            {/* The narrowest phones have no room for the labels beside the title: they follow the date, on its line. */}
            <span className="block text-xs text-muted">
              <span className="mr-2">{meta}</span>{' '}
              {small && (fresh || unread > 0) && <span className="inline-flex flex-wrap gap-1 align-middle">{labels}</span>}
            </span>
            {preview && <span className="mt-0.5 line-clamp-2 text-sm text-muted">{preview}</span>}
          </span>
          <UiIcon name="chevronRight" className="h-4 w-4 shrink-0 text-faint" />
        </Link>
      </li>
    );
  }
  return (
    <li className="py-3">
      {context}
      <details className="group">
        <summary className="flex cursor-pointer list-none gap-2 [&::-webkit-details-marker]:hidden">
          <span aria-hidden className="mt-0.5">
            <Disclosure />
          </span>
          <span className="min-w-0 flex-1">
            {/* One line of text, which an upright tablet has no room for: there, as on a phone, what is new stands at the end
                of the title's line and the date is under it. */}
            <span className="max-lg:flex max-lg:flex-wrap max-lg:items-start max-lg:gap-x-2">
              <span className="max-lg:min-w-0 max-lg:grow max-lg:basis-40">
                <Link to={to} className="font-medium hover:underline">{topic.title}</Link>
              </span>
              {fresh && <NewPill small className="align-middle max-lg:mt-0.5 lg:ml-2">{t('New')}</NewPill>}
              <span className="text-xs text-muted max-lg:order-last max-lg:basis-full lg:ml-2">{meta}</span>
              {unread > 0 && <NewPill small className="align-middle max-lg:mt-0.5 lg:ml-2">{tn(unread, '{n} new reply', '{n} new replies')}</NewPill>}
            </span>
            {preview && <p className="mt-0.5 line-clamp-2 text-sm text-muted group-open:hidden">{preview}</p>}
          </span>
        </summary>
        <div className="ml-6 mt-2 rounded-lg bg-fill p-3">
          {topic.message ? <HtmlContent html={topic.message} /> : <EmptyState>{t('No message.')}</EmptyState>}
          {!!topic.attachments?.length && (
            <div className="mt-3 max-w-sm">
              <Attachments list={topic.attachments} tone="bubble" thumbnails={false} onMissing={() => topic.html_url && window.open(topic.html_url, '_blank', 'noopener,noreferrer')} />
            </div>
          )}
          <p className="mt-2 flex flex-wrap gap-3 text-xs text-muted">
            <Link to={to} className={linkClass}>
              {t('Open page')}
            </Link>
            {replies > 0 && source === 'token' && (
              <button type="button" onClick={() => setShowReplies(!showReplies)} aria-expanded={showReplies} className={linkClass}>
                {showReplies ? t('Hide replies') : t('Show replies')}
              </button>
            )}
            {topic.html_url && (
              <OpenInCanvas href={topic.html_url} inText />
            )}
          </p>
          {showReplies && (
            <div className="mt-3 border-t border-separator pt-3">
              <TopicReplies context={where} topic={topic} onPanel />
            </div>
          )}
        </div>
      </details>
    </li>
  );
}

function Section({ courseId, tab, empty, query, fresh }: { courseId: number; tab: 'announcements' | 'discussions'; empty: string; query: ReturnType<typeof useAnnouncements>; fresh?: ReadonlySet<number> }) {
  const rows = (list: DiscussionTopic[]) => (
    <ul className={rowsClass(3)}>
      {list.map((topic) => (
        <Topic key={topic.id} where={courseId} to={`/courses/${courseId}/${tab}/${topic.id}`} topic={topic} fresh={fresh?.has(topic.id)} />
      ))}
    </ul>
  );
  return (
    <Card>
      {query.error ? (
        <ErrorMessage error={query.error} onRetry={query.refetch} />
      ) : !query.data ? (
        <Spinner />
      ) : query.data.length === 0 ? (
        <EmptyState>{empty}</EmptyState>
      ) : tab === 'discussions' ? (
        <ArrangedTopics topics={query.data}>{rows}</ArrangedTopics>
      ) : (
        rows(query.data)
      )}
      <CutNote list={query.data} />
    </Card>
  );
}

export function CourseAnnouncementsPage() {
  const courseId = Number(useParams().courseId);
  const announcements = useAnnouncements(courseId);
  const isNewPost = useIsNewPost();
  const markPostsRead = useMarkPostsRead();
  // What was new when the tab opened keeps its "New" label for this visit; opening the tab marks it all read (in Canvas
  // too, with a token: the announcements are shown in full here).
  const [fresh, setFresh] = useState<ReadonlySet<number> | null>(null);
  useEffect(() => {
    if (!announcements.data || fresh) return;
    setFresh(new Set(announcements.data.filter((a) => isNewPost(courseId, a)).map((a) => a.id)));
    markPostsRead(courseId, announcements.data);
  }, [courseId, announcements.data, isNewPost, markPostsRead, fresh]);
  return <Section courseId={courseId} tab="announcements" empty={t('No announcements.')} query={announcements} fresh={fresh ?? undefined} />;
}

/** The Discussions tab, shown only when the course's Canvas menu has Discussions (see CourseTabs). */
export function CourseDiscussionsPage() {
  const courseId = Number(useParams().courseId);
  const { source } = useAuth();
  const canStart = useCanStartDiscussion(courseId) && source === 'token';
  return (
    <NewDiscussion context={courseId} allowed={canStart}>
      <Section courseId={courseId} tab="discussions" empty={t('No discussions.')} query={useDiscussions(courseId)} />
    </NewDiscussion>
  );
}
