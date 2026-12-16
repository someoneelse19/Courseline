import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { DiscussionTopic } from '../api/types';
import { ArrangedTopics } from '../components/ArrangedTopics';
import { Attachments } from '../components/Attachments';
import { CutNote } from '../components/CutNote';
import { HtmlContent } from '../components/HtmlContent';
import { RichTextOverlay } from '../components/RichTextOverlay';
import { Composer, useAttachments } from '../components/Composer';
import { TopicReplies } from '../components/TopicReplies';
import { buttonClass, Card, EmptyState, ErrorMessage, ExternalLabel, linkClass, NewPill, Spinner } from '../components/ui';
import { Disclosure } from '../components/icons';
import { useApi, useAuth } from '../context/AuthContext';
import { useQueryStore } from '../context/DataContext';
import { useAnnouncements, useCanStartDiscussion, useDiscussions } from '../hooks/useCanvasData';
import { textToHtml } from '../lib/messages';
import { formatDue } from '../lib/format';
import { htmlText } from '../lib/html';
import { useIsNewPost, useMarkPostsRead, useUnreadReplies } from '../hooks/useReadState';
import { t, tn } from '../i18n';

// Per-course announcements (what the instructor posted) and, on their own tab, discussions (conversations), which the
// student can search and sort (ArrangedTopics). Messages
// are instructor-written HTML, so they go through HtmlContent. A post's title opens it on its own page (TopicPage.tsx);
// the rest of its row opens it in place. Replies load when asked for ("Show replies"), with a token;
// in extension mode "Open in Canvas" goes to them.

/**
 * One announcement or discussion: title, author and date, and a short preview; opening it swaps the preview for the full
 * message in its own panel, so the start of the text is not shown twice. `context` goes above the title (the community
 * a post comes from, in the communities feed). `to` is the post's own page.
 */
export function Topic({ courseId, to, topic, fresh = false, context }: { courseId: number; to: string; topic: DiscussionTopic; fresh?: boolean; context?: ReactNode }) {
  const { source } = useAuth();
  const [showReplies, setShowReplies] = useState(false);
  const replies = topic.discussion_subentry_count ?? 0;
  const unread = useUnreadReplies()(courseId, topic);
  const preview = useMemo(() => htmlText(topic.message ?? '').slice(0, 140), [topic.message]);
  return (
    <li className="py-3">
      {context}
      <details className="group">
        <summary className="flex cursor-pointer list-none gap-2 [&::-webkit-details-marker]:hidden">
          <span aria-hidden className="mt-0.5">
            <Disclosure />
          </span>
          <span className="min-w-0 flex-1">
            <Link to={to} className="font-medium hover:underline">{topic.title}</Link>
            {fresh && <NewPill small className="ml-2 align-middle">{t('New')}</NewPill>}
            <span className="ml-2 text-xs text-muted">
              {[topic.author?.display_name, topic.posted_at ? formatDue(topic.posted_at) : null, replies > 0 ? tn(replies, '{n} reply', '{n} replies') : null].filter(Boolean).join(' · ')}
            </span>
            {unread > 0 && <NewPill small className="ml-2 align-middle">{tn(unread, '{n} new reply', '{n} new replies')}</NewPill>}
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
              <a href={topic.html_url} target="_blank" rel="noreferrer" className={linkClass}>
                <ExternalLabel>{t('Open in Canvas')}</ExternalLabel>
              </a>
            )}
          </p>
          {showReplies && (
            <div className="mt-3 border-t border-separator pt-3">
              <TopicReplies context={courseId} topic={topic} onPanel />
            </div>
          )}
        </div>
      </details>
    </li>
  );
}

function Section({ courseId, tab, empty, query, fresh }: { courseId: number; tab: 'announcements' | 'discussions'; empty: string; query: ReturnType<typeof useAnnouncements>; fresh?: ReadonlySet<number> }) {
  const rows = (list: DiscussionTopic[]) => (
    <ul className="divide-y divide-separator">
      {list.map((topic) => (
        <Topic key={topic.id} courseId={courseId} to={`/courses/${courseId}/${tab}/${topic.id}`} topic={topic} fresh={fresh?.has(topic.id)} />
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

/**
 * Starting a discussion (token mode, where the course gives the student `create_discussion_topic`): a title, the text
 * and one file at most. It opens on its own page once Canvas has it.
 */
function NewDiscussion({ courseId }: { courseId: number }) {
  const api = useApi();
  const store = useQueryStore();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [formatting, setFormatting] = useState(false);
  const attach = useAttachments(1); // Canvas takes one file, as for replies
  if (!open)
    return (
      <div className="mb-4 flex justify-end">
        <button type="button" onClick={() => setOpen(true)} className={buttonClass('primary')}>
          {t('New discussion')}
        </button>
      </div>
    );
  const create = async (html: string) => {
    const topic = await api.createDiscussion(courseId, title.trim(), html, attach.files[0]);
    store.load(`discussions:${courseId}`, () => api.getDiscussions(courseId), true);
    navigate(`/courses/${courseId}/discussions/${topic.id}`, { state: { topic } });
  };
  const send = async () => {
    if (!title.trim() || !text.trim() || sending) return;
    setSending(true);
    setError(null);
    try {
      await create(textToHtml(text));
    } catch (e) {
      setError((e as Error).message);
      setSending(false);
    }
  };
  return (
    <Card title={t('New discussion')} className="mb-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
        className="space-y-2"
      >
        <input
          value={title}
          autoFocus
          disabled={sending}
          aria-label={t('Title')}
          placeholder={t('Title')}
          onChange={(e) => setTitle(e.target.value)}
          className="w-full rounded-lg border border-control bg-surface px-3.5 py-2 text-sm"
        />
        <Composer text={text} onText={setText} attach={attach} sending={sending} error={error} canSend={!!title.trim()} onSend={() => void send()} label={t('What do you want to discuss? (the class sees it)')} onFormat={() => setFormatting(true)} />
        {formatting && (
          <RichTextOverlay
            title={title.trim() || t('New discussion')}
            initial={text.trim() ? textToHtml(text) : ''}
            ariaLabel={t('What do you want to discuss? (the class sees it)')}
            saveLabel={t('Start the discussion')}
            canSave={!!title.trim()}
            onSave={create}
            onClose={() => setFormatting(false)}
          />
        )}
        <div className="flex justify-end">
          <button type="button" onClick={() => setOpen(false)} disabled={sending} className={buttonClass('ghost', 'xs')}>
            {t('Cancel')}
          </button>
        </div>
      </form>
    </Card>
  );
}

/** The Discussions tab, shown only when the course's Canvas menu has Discussions (see CourseTabs). */
export function CourseDiscussionsPage() {
  const courseId = Number(useParams().courseId);
  const { source } = useAuth();
  const canStart = useCanStartDiscussion(courseId) && source === 'token';
  return (
    <>
      {canStart && <NewDiscussion courseId={courseId} />}
      <Section courseId={courseId} tab="discussions" empty={t('No discussions.')} query={useDiscussions(courseId)} />
    </>
  );
}
