import { useEffect, useMemo, useRef, useState } from 'react';
import type { DiscussionTopic, TopicReply } from '../api/types';
import { CanvasApiError } from '../api/client';
import { useApi, useAuth } from '../context/AuthContext';
import { useQueryStore } from '../context/DataContext';
import { useTopicReplies } from '../hooks/useCanvasData';
import { useFreshReplies } from '../hooks/useReadState';
import { htmlText } from '../lib/html';
import { textToHtml, threadDays } from '../lib/messages';
import { t, tn } from '../i18n';
import { Attachments } from './Attachments';
import { ChatBubbles } from './ChatBubbles';
import { Composer, useAttachments } from './Composer';
import { HtmlContent } from './HtmlContent';
import { buttonClass, EmptyState, ErrorMessage, NewPill, RemoveButton, Spinner } from './ui';

// The replies to an announcement or a discussion, drawn like a conversation in Messages: bubbles in the order they were
// written, yours on the right. One that answers another reply quotes it on top, and unread ones have the dot for this visit. Under them, the
// same box as Messages to write one, to the whole class or answering one of them.
// Needs a token: see getTopicReplies in api/canvas.ts. Other students write these, so they go through HtmlContent.

/** What a reply answers, as a short quote. `of` is undefined when that reply was deleted. */
function Quote({ of, mine }: { of: TopicReply | undefined; mine: boolean }) {
  const text = useMemo(() => (of ? htmlText(of.message).slice(0, 140) || of.attachments[0]?.display_name : null), [of]);
  return (
    <div className={`mb-1.5 border-l-2 pl-2 text-xs ${mine ? 'border-white/60 text-white/85' : 'border-accent-500 text-muted'}`}>
      {of ? (
        <>
          <p className="font-medium">{of.author ?? t('Unknown author')}</p>
          <p className="line-clamp-2">{text}</p>
        </>
      ) : (
        <p>{t('Deleted reply')}</p>
      )}
    </div>
  );
}

/** May the student reply here? Not when it is closed, nor where each group has its own copy of the topic (only Canvas knows which). */
export function canReply(topic: DiscussionTopic): boolean {
  return topic.permissions?.reply !== false && !topic.locked && !topic.locked_for_user && !topic.group_category_id;
}

function ReplyBox({ courseId, topic, to, onCancelTo, onSent }: { courseId: number; topic: DiscussionTopic; to: TopicReply | null; onCancelTo: () => void; onSent: (reply: TopicReply) => void }) {
  const api = useApi();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const attach = useAttachments(1); // Canvas takes one file per reply

  const send = async () => {
    if (!text.trim() || sending) return;
    setSending(true);
    setError(null);
    try {
      const sent = await api.postReply(courseId, topic.id, textToHtml(text), { parentId: to?.id, file: attach.files[0] });
      setText('');
      attach.clear();
      onSent(sent);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSending(false);
    }
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      {to && (
        <div className="mb-2 flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <Quote of={to} mine={false} />
          </div>
          <RemoveButton label={t('Reply to everyone instead')} onClick={onCancelTo} disabled={sending} />
        </div>
      )}
      <Composer
        text={text}
        onText={setText}
        attach={topic.permissions?.attach ? attach : undefined}
        sending={sending}
        error={error}
        onSend={() => void send()}
        label={to ? t('Reply to {name} (the class sees it)', { name: to.author ?? t('Unknown author') }) : t('Reply to the class')}
        focusOn={to}
      />
    </form>
  );
}

/** `onPanel`: inside an opened post in a list (a gray panel), not on the post's own page. */
export function TopicReplies({ courseId, topic, onPanel }: { courseId: number; topic: DiscussionTopic; onPanel?: boolean }) {
  const { data: loaded, error, refetch } = useTopicReplies(courseId, topic);
  const api = useApi();
  const store = useQueryStore();
  const [sent, setSent] = useState<TopicReply[]>([]); // written here, maybe not in the loaded replies yet
  const [to, setTo] = useState<TopicReply | null>(null); // the reply being answered
  // While newer replies load (the list says there are some), the ones already here stay up.
  const last = useRef<TopicReply[] | undefined>(undefined);
  if (loaded) last.current = loaded;
  const known = loaded ?? last.current;
  const data = useMemo(() => {
    if (!known) return undefined;
    const ids = new Set(known.map((r) => r.id));
    return [...known, ...sent.filter((r) => !ids.has(r.id))];
  }, [known, sent]);
  const fresh = useFreshReplies(courseId, topic, loaded);
  const thread = useRef<HTMLDivElement>(null);
  const { user } = useAuth();
  const meId = user ? Number(user.id) : null;
  const days = useMemo(() => threadDays(data ?? [], meId), [data, meId]);
  // What was just sent is brought into view: the box stays on screen, so it may have been written from far above.
  const newest = sent.at(-1)?.id;
  useEffect(() => {
    if (newest) thread.current?.querySelector(`[data-message="${newest}"]`)?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
  }, [newest]);
  const byId = useMemo(() => new Map((data ?? []).map((r) => [r.id, r])), [data]);

  const open = canReply(topic);
  const onSent = (reply: TopicReply) => {
    setSent((list) => [...list, reply]);
    setTo(null);
    // The course's list has the new count and last reply; with a newer last reply, the replies load again too.
    for (const [key, load] of [[`announcements:${courseId}`, api.getAnnouncements], [`discussions:${courseId}`, api.getDiscussions]] as const) {
      const list = store.get(key)?.data as DiscussionTopic[] | undefined;
      if (list?.some((x) => x.id === topic.id)) store.load(key, () => load(courseId), true);
    }
    if (error) refetch(); // the others can be seen now (see mustReply)
  };
  const replyBox = <ReplyBox courseId={courseId} topic={topic} to={to} onCancelTo={() => setTo(null)} onSent={onSent} />;
  const box = open && (onPanel ? (
    <div className="mt-3 border-t border-separator pt-3">{replyBox}</div>
  ) : (
    // On the post's page it stays at the bottom of the screen and always looks like the end of the card: it draws the
    // card's own bottom edge (the 17px are the card's padding and border), and the page color behind its corners and in
    // the page's padding below hides the replies that scroll under it.
    <div className="sticky bottom-0 -mx-[17px] -mb-[17px] mt-4 bg-page after:absolute after:inset-x-0 after:top-full after:h-4 after:bg-page md:after:h-6">
      <div className="rounded-b-xl border border-edge border-t-separator bg-surface px-4 py-3">{replyBox}</div>
    </div>
  ));

  const mustReply = error instanceof CanvasApiError && /require_initial_post/.test(error.message);
  if (!data && mustReply) {
    return (
      <>
        <EmptyState>{t('Your teacher set this so you have to reply before you can see the other replies.')}</EmptyState>
        {box}
      </>
    );
  }
  if (!data && error) return <ErrorMessage error={error} onRetry={refetch} />;
  if (!data) return <Spinner />;
  return (
    <>
      <div ref={thread} className="space-y-4">
        {fresh.size > 0 && (
          <button
            type="button"
            title={t('Go to the first new reply')}
            onClick={() => {
              const first = data.find((r) => fresh.has(r.id));
              if (first) thread.current?.querySelector(`[data-message="${first.id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }}
          >
            <NewPill small>{tn(fresh.size, '{n} new reply', '{n} new replies')}</NewPill>
          </button>
        )}
        {data.length === 0 && <EmptyState>{t('No replies.')}</EmptyState>}
        <ChatBubbles
          days={days}
          nameOf={(r) => r.author ?? t('Unknown author')}
          isNew={(r) => fresh.has(r.id)}
          action={
            open && topic.discussion_type !== 'not_threaded'
              ? (r) => (
                  <button type="button" onClick={() => setTo(r)} aria-label={t('Reply to {name}', { name: r.author ?? t('Unknown author') })} className={buttonClass('ghost', 'xs')}>
                    {t('Reply')}
                  </button>
                )
              : undefined
          }
          onPanel={onPanel}
        >
          {(r, mine) => (
            <>
              {r.parent_id != null && <Quote of={byId.get(r.parent_id)} mine={mine} />}
              {r.message && <HtmlContent html={r.message} />}
              {r.attachments.length > 0 && (
                <div className={r.message ? 'mt-2' : ''}>
                  <Attachments list={r.attachments} tone={mine ? 'mine' : onPanel ? 'plain' : 'bubble'} thumbnails={false} />
                </div>
              )}
            </>
          )}
        </ChatBubbles>
      </div>
      {box || <p className="mt-4 text-xs text-muted">{topic.group_category_id ? t('Your group has its own copy of this discussion. Open it in Canvas to reply.') : t('Replies are closed.')}</p>}
    </>
  );
}
