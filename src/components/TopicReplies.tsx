import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { DiscussionTopic, TopicContext, TopicReply } from '../api/types';
import { CanvasApiError } from '../api/client';
import { useApi, useAuth } from '../context/AuthContext';
import { useQueryStore } from '../context/DataContext';
import { useTopicReplies } from '../hooks/useCanvasData';
import { useFreshReplies } from '../hooks/useReadState';
import { htmlText } from '../lib/html';
import { canRate, contextKey, editableText, groupCopyOf } from '../lib/discussions';
import { textToHtml, threadDays } from '../lib/messages';
import { t, tn } from '../i18n';
import { Attachments } from './Attachments';
import { ChatBubbles } from './ChatBubbles';
import { Composer, useAttachments } from './Composer';
import { HtmlContent } from './HtmlContent';
import { UiIcon } from './icons';
import { buttonClass, EmptyState, ErrorMessage, ExternalLabel, linkClass, NewPill, RemoveButton, Spinner } from './ui';

// The replies to an announcement or a discussion, drawn like a conversation in Messages: bubbles in the order they were
// written, yours on the right. One that answers another reply quotes it on top, and unread ones have the dot for this visit. Under them, the
// same box as Messages to write one, to the whole class or answering one of them.
// Needs a token: see getTopicReplies in api/canvas.ts. Other students write these, so they go through HtmlContent.
// The student's own replies can be edited and deleted from a small menu beside them (others' can be marked unread
// there), and liked where the topic allows it. `context` is the course id, or `{ groupId }` for a group's discussion.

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

/**
 * May the student reply here? Not when it is closed, nor on a course's group discussion, where each group talks in its
 * own copy (a group's copy itself, opened in its group, can be answered).
 */
export function canReply(topic: DiscussionTopic, context: TopicContext = 0): boolean {
  const groupRoot = !!topic.group_category_id && !topic.root_topic_id && typeof context === 'number';
  return topic.permissions?.reply !== false && !topic.locked && !topic.locked_for_user && !groupRoot;
}

/** In place of replies on a course's group discussion: a link to the student's group's copy, else to Canvas. */
export function GroupCopyNote({ topic }: { topic: DiscussionTopic }) {
  const copy = groupCopyOf(topic);
  return (
    <p className="text-sm text-muted">
      {t('Your group has its own copy of this discussion.')}{' '}
      {copy ? (
        <Link to={`/groups/${copy.groupId}/discussions/${copy.topicId}`} className={linkClass}>
          {t("Go to your group's discussion")}
        </Link>
      ) : (
        topic.html_url && (
          <a href={topic.html_url} target="_blank" rel="noreferrer" className={linkClass}>
            <ExternalLabel>{t('Open it in Canvas')}</ExternalLabel>
          </a>
        )
      )}
    </p>
  );
}

function ReplyBox({ context, topic, to, onCancelTo, onSent }: { context: TopicContext; topic: DiscussionTopic; to: TopicReply | null; onCancelTo: () => void; onSent: (reply: TopicReply) => void }) {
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
      const sent = await api.postReply(context, topic.id, textToHtml(text), { parentId: to?.id, file: attach.files[0] });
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

/** Changing the text of one of the student's own replies, in its bubble. */
function EditReply({ reply, onSave, onCancel }: { reply: TopicReply; onSave: (html: string) => Promise<void>; onCancel: () => void }) {
  const [text, setText] = useState(() => editableText(reply.message));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    if (!text.trim() || saving) return;
    setSaving(true);
    setError(null);
    try {
      await onSave(textToHtml(text));
    } catch (e) {
      setError((e as Error).message);
      setSaving(false);
    }
  };
  return (
    <form
      className="min-w-[14rem]"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      {error && <p role="alert" className="mb-1 text-xs">{error}</p>}
      <textarea
        value={text}
        autoFocus
        rows={3}
        disabled={saving}
        aria-label={t('Edit your reply')}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => e.key === 'Escape' && onCancel()}
        className="w-full resize-y rounded-lg border border-control bg-surface px-2.5 py-1.5 text-sm text-label"
      />
      <div className="mt-1 flex justify-end gap-2">
        <button type="button" onClick={onCancel} disabled={saving} className={buttonClass('ghost', 'xs')}>
          {t('Cancel')}
        </button>
        <button type="submit" disabled={saving || !text.trim()} className={buttonClass('secondary', 'xs')}>
          {saving ? t('Saving…') : t('Save')}
        </button>
      </div>
    </form>
  );
}

/** The ⋯ beside a reply: Edit and Delete on the student's own, Mark as unread on someone else's. */
function ReplyMenu({ name, items }: { name: string; items: { label: string; onClick: () => void }[] }) {
  const [open, setOpen] = useState(false);
  if (!items.length) return null;
  return (
    <span
      className="relative"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOpen(false);
      }}
      onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
    >
      <button type="button" aria-label={t('More for the reply by {name}', { name })} aria-expanded={open} onClick={() => setOpen(!open)} className={buttonClass('ghost', 'xs')}>
        <UiIcon name="more" className="h-4 w-4" />
      </button>
      {open && (
        <span role="menu" className="absolute right-0 top-full z-10 mt-1 flex min-w-[9rem] flex-col rounded-lg border border-edge bg-surface py-1 text-sm shadow-lg">
          {items.map((it) => (
            <button
              key={it.label}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                it.onClick();
              }}
              className="px-3 py-1.5 text-left hover:bg-fill"
            >
              {it.label}
            </button>
          ))}
        </span>
      )}
    </span>
  );
}

/** A reply's likes: the count, and a toggle when the student may like replies. */
function Likes({ reply, mine, canLike, onToggle }: { reply: TopicReply; mine: boolean; canLike: boolean; onToggle: () => void }) {
  const n = reply.rating_sum ?? 0;
  if (!canLike && !n) return null;
  const tone = mine ? 'text-white/85' : 'text-muted';
  const body = (
    <>
      <UiIcon name="heart" className={`h-3.5 w-3.5 ${reply.liked ? 'fill-current' : ''}`} />
      {n > 0 && <span>{n}</span>}
    </>
  );
  return canLike ? (
    <button type="button" aria-pressed={!!reply.liked} aria-label={reply.liked ? t('Unlike') : t('Like')} title={tn(n, '{n} like', '{n} likes')} onClick={onToggle} className={`mt-1 flex items-center gap-1 text-xs hover:opacity-80 ${tone}`}>
      {body}
    </button>
  ) : (
    <span title={tn(n, '{n} like', '{n} likes')} className={`mt-1 flex items-center gap-1 text-xs ${tone}`}>
      {body}
    </span>
  );
}

/**
 * `context`: the course id, or `{ groupId }` for a group's discussion. `onPanel`: inside an opened post in a list (a
 * gray panel), not on the post's own page.
 */
export function TopicReplies({ context, topic, onPanel }: { context: TopicContext; topic: DiscussionTopic; onPanel?: boolean }) {
  const { data: loaded, error, refetch } = useTopicReplies(context, topic);
  const api = useApi();
  const store = useQueryStore();
  const [sent, setSent] = useState<TopicReply[]>([]); // written here, maybe not in the loaded replies yet
  const [to, setTo] = useState<TopicReply | null>(null); // the reply being answered
  // While newer replies load (the list says there are some), the ones already here stay up.
  const last = useRef<TopicReply[] | undefined>(undefined);
  if (loaded) last.current = loaded;
  const known = loaded ?? last.current;
  // Changed here since they loaded: edited or liked (the reply as it is now), deleted, marked unread again.
  const [changed, setChanged] = useState<ReadonlyMap<number, TopicReply>>(new Map());
  const [removed, setRemoved] = useState<ReadonlySet<number>>(new Set());
  const [unreadAgain, setUnreadAgain] = useState<ReadonlySet<number>>(new Set());
  const [editing, setEditing] = useState<number | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const data = useMemo(() => {
    if (!known) return undefined;
    const ids = new Set(known.map((r) => r.id));
    return [...known, ...sent.filter((r) => !ids.has(r.id))].filter((r) => !removed.has(r.id)).map((r) => changed.get(r.id) ?? r);
  }, [known, sent, changed, removed]);
  const fresh = useFreshReplies(context, topic, loaded);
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

  const open = canReply(topic, context);
  /** The course's list (or the topic on its own) has the new count and last reply; with a newer last reply, the replies load again too. */
  const reloadTopic = () => {
    if (typeof context === 'number') {
      for (const [key, load] of [[`announcements:${context}`, api.getAnnouncements], [`discussions:${context}`, api.getDiscussions]] as const) {
        const list = store.get(key)?.data as DiscussionTopic[] | undefined;
        if (list?.some((x) => x.id === topic.id)) store.load(key, () => load(context), true);
      }
    }
    const own = `discussionTopic:${contextKey(context)}:${topic.id}`;
    if (store.get(own)) store.load(own, () => api.getDiscussionTopic(context, topic.id), true);
  };
  const onSent = (reply: TopicReply) => {
    setSent((list) => [...list, reply]);
    setTo(null);
    reloadTopic();
    if (error) refetch(); // the others can be seen now (see mustReply)
  };
  const change = (reply: TopicReply) => setChanged((m) => new Map(m).set(reply.id, reply));
  const act = async (run: () => Promise<unknown>) => {
    setActionError(null);
    try {
      await run();
    } catch (e) {
      setActionError((e as Error).message);
    }
  };
  const edit = async (r: TopicReply, html: string) => {
    const saved = await api.editReply(context, topic.id, r.id, html);
    change({ ...r, message: saved.message || html });
    setEditing(null);
  };
  const remove = (r: TopicReply) => {
    if (!window.confirm(t('Delete this reply? This cannot be undone.'))) return;
    void act(async () => {
      await api.deleteReply(context, topic.id, r.id);
      setRemoved((s) => new Set([...s, r.id]));
      if (to?.id === r.id) setTo(null);
      reloadTopic();
    });
  };
  const markUnread = (r: TopicReply) =>
    void act(async () => {
      await api.markReplyUnread(context, topic.id, r.id);
      setUnreadAgain((s) => new Set([...s, r.id]));
    });
  const likable = canRate(topic);
  const toggleLike = (r: TopicReply) => {
    const liked = !r.liked;
    change({ ...r, liked, rating_sum: Math.max(0, (r.rating_sum ?? 0) + (liked ? 1 : -1)) });
    void act(() => api.rateReply(context, topic.id, r.id, liked).catch((e) => (change(r), Promise.reject(e))));
  };
  const replyBox = <ReplyBox context={context} topic={topic} to={to} onCancelTo={() => setTo(null)} onSent={onSent} />;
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
        {actionError && <p role="alert" className="text-xs text-red-700 dark:text-red-300">{actionError}</p>}
        {data.length === 0 && <EmptyState>{t('No replies.')}</EmptyState>}
        <ChatBubbles
          days={days}
          nameOf={(r) => r.author ?? t('Unknown author')}
          isNew={(r) => fresh.has(r.id) || unreadAgain.has(r.id)}
          action={(r) => {
            const mine = meId !== null && r.author_id === meId;
            const name = r.author ?? t('Unknown author');
            return (
              <span className="flex items-center">
                {open && topic.discussion_type !== 'not_threaded' && (
                  <button type="button" onClick={() => setTo(r)} aria-label={t('Reply to {name}', { name })} className={buttonClass('ghost', 'xs')}>
                    {t('Reply')}
                  </button>
                )}
                <ReplyMenu
                  name={name}
                  items={
                    mine
                      ? [
                          { label: t('Edit'), onClick: () => setEditing(r.id) },
                          { label: t('Delete'), onClick: () => remove(r) },
                        ]
                      : unreadAgain.has(r.id)
                        ? []
                        : [{ label: t('Mark as unread'), onClick: () => markUnread(r) }]
                  }
                />
              </span>
            );
          }}
          onPanel={onPanel}
        >
          {(r, mine) => (
            <>
              {r.parent_id != null && <Quote of={byId.get(r.parent_id)} mine={mine} />}
              {editing === r.id ? <EditReply reply={r} onSave={(html) => edit(r, html)} onCancel={() => setEditing(null)} /> : r.message && <HtmlContent html={r.message} />}
              {r.attachments.length > 0 && (
                <div className={r.message ? 'mt-2' : ''}>
                  <Attachments list={r.attachments} tone={mine ? 'mine' : onPanel ? 'plain' : 'bubble'} thumbnails={false} />
                </div>
              )}
              {topic.allow_rating && <Likes reply={r} mine={mine} canLike={likable && !mine} onToggle={() => toggleLike(r)} />}
            </>
          )}
        </ChatBubbles>
      </div>
      {box ||
        (topic.group_category_id && !topic.root_topic_id && typeof context === 'number' ? (
          <div className="mt-4">
            <GroupCopyNote topic={topic} />
          </div>
        ) : (
          <p className="mt-4 text-xs text-muted">{t('Replies are closed.')}</p>
        ))}
    </>
  );
}
