import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { DiscussionTopic, TopicContext, TopicReply } from '../api/types';
import { CanvasApiError } from '../api/client';
import { useApi, useAuth } from '../context/AuthContext';
import { useQueryStore } from '../context/DataContext';
import { useUnsaved } from '../context/TrailContext';
import { useMentionable, useTopicReplies } from '../hooks/useCanvasData';
import { useCardBox } from '../hooks/useCardBox';
import { useFreshReplies } from '../hooks/useReadState';
import { previewText } from '../lib/html';
import { RIDES } from '../lib/quietFocus';
import { canRate, contextKey, groupCopyOf } from '../lib/discussions';
import { withMentions, type Mentionable } from '../lib/mentions';
import { textToHtml, threadDays, type QuotedMessage } from '../lib/messages';
import { t, tn } from '../i18n';
import { Attachments } from './Attachments';
import { ChatBubbles, Quote, ReplyAction } from './ChatBubbles';
import { Composer, useAttachments } from './Composer';
import { HtmlContent } from './HtmlContent';
import { RichTextOverlay } from './RichTextOverlay';
import { UiIcon } from './icons';
import { ask } from './Question';
import { changedInCanvas, TypedBack } from './TypedBack';
import { buttonClass, EmptyState, ErrorMessage, ExternalLabel, linkClass, NewPill, Spinner, tapAreaClass } from './ui';
import { Menu } from './Menu';

// The replies to an announcement or a discussion, drawn like a conversation in Messages: bubbles in the order they were
// written, yours on the right. One that answers another reply quotes it on top, and unread ones have the dot for this visit. Under them, the
// same box as Messages to write one, to the whole class or answering one of them.
// Needs a token: see getTopicReplies in api/canvas/discussions.ts. Other students write these, so they go through HtmlContent.
// The student's own replies can be edited and deleted from a small menu beside them (others' can be marked unread
// there), and liked where the topic allows it. `context` is the course id, or `{ groupId }` for a group's discussion.

const nameOf = (r: TopicReply) => r.author ?? t('Unknown author');

/** A reply as the quote on top of its answers. */
const quoteOf = (r: TopicReply): QuotedMessage => ({ name: nameOf(r), text: previewText(r.message, 140) || (r.attachments[0]?.display_name ?? '') });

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

/** What is in the box under the replies: the text, the reply it answers and the people it names. */
interface ReplyDraft {
  text: string;
  to: TopicReply | null;
  picked: Mentionable[];
  files: File[];
}
const NO_REPLY: ReplyDraft = { text: '', to: null, picked: [], files: [] };

function ReplyBox({ context, topic, draft, onSent }: { context: TopicContext; topic: DiscussionTopic; draft: ReturnType<typeof useUnsaved<ReplyDraft>>; onSent: (reply: TopicReply) => void }) {
  const api = useApi();
  const { text, to, picked } = draft.value;
  const [cameBack] = useState(to); // with kept text: no reason to put the cursor there, as choosing one is
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [formatting, setFormatting] = useState(false);
  const attach = useAttachments(draft.value.files, (files) => draft.change({ files }), 1); // Canvas takes one file per reply
  const form = useRef<HTMLFormElement>(null);
  // @Name tells that person in Canvas. Not where names are hidden.
  const [term, setTerm] = useState<string | null>(null);
  const people = useMentionable(topic.id, term);
  const html = () => withMentions(textToHtml(text), picked);

  const post = async (html: string) => {
    const sent = await draft.send(() => api.postReply(context, topic.id, html, { parentId: to?.id, file: attach.files[0] }));
    draft.restart();
    setFormatting(false);
    onSent(sent);
  };
  const send = async () => {
    if (!text.trim() || sending) return;
    setSending(true);
    setError(null);
    try {
      await post(html());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSending(false);
    }
  };

  return (
    <form
      ref={form}
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      <TypedBack back={draft.back} failed={draft.failed} restart={() => (draft.restart(), setError(null))} busy={sending} className="mb-2" />
      <Composer
        text={text}
        onText={(text) => draft.change({ text })}
        attach={topic.permissions?.attach ? attach : undefined}
        sending={sending}
        error={error}
        onSend={() => void send()}
        label={to ? t('Reply to {name} (the class sees it)', { name: nameOf(to) }) : t('Reply to the class')}
        hint={t('To the class')}
        answering={to && { quoted: quoteOf(to), cancelLabel: t('Reply to everyone instead'), onCancel: () => draft.change({ to: null }) }}
        focusOn={to === cameBack ? null : to}
        onFormat={() => setFormatting(true)}
        mentions={topic.anonymous_state ? undefined : { onTerm: setTerm, people, picked, onPick: (p) => draft.change({ picked: [...picked.filter((x) => x.id !== p.id), p] }) }}
      />
      {formatting && (
        <RichTextOverlay
          title={to ? t('Reply to {name} (the class sees it)', { name: nameOf(to) }) : t('Reply to the class')}
          initial={text.trim() ? html() : ''}
          ariaLabel={t('Your reply')}
          saveLabel={t('Send')}
          sends
          boxAfter={() => form.current?.querySelector('textarea')}
          keepAs={`reply ${contextKey(context)} ${topic.id} ${to?.id ?? 'all'}`}
          changedNote={t('What you typed before is back, in place of what is in the box now.')}
          onSave={post}
          onClose={() => setFormatting(false)}
        />
      )}
    </form>
  );
}

/** Changing one of the student's own replies, formatting and all, in the text editor. */
function EditReply({ context, topicId, reply, onSave, onCancel }: { context: TopicContext; topicId: number; reply: TopicReply; onSave: (html: string) => Promise<void>; onCancel: () => void }) {
  return <RichTextOverlay title={t('Edit your reply')} initial={reply.message} ariaLabel={t('Edit your reply')} saveLabel={t('Save')} keepAs={`own reply ${contextKey(context)} ${topicId} ${reply.id}`} changedNote={changedInCanvas()} onSave={onSave} onClose={onCancel} />;
}

/** The ⋯ beside a reply: Edit and Delete on the student's own, Mark as unread on someone else's. */
function ReplyMenu({ name, items }: { name: string; items: { label: string; onClick: () => void }[] }) {
  const [from, setFrom] = useState<HTMLElement | null>(null);
  if (!items.length) return null;
  const label = t('More for the reply by {name}', { name });
  return (
    <>
      <button type="button" aria-label={label} aria-haspopup="menu" aria-expanded={!!from} onClick={(e) => setFrom(e.currentTarget)} className={`${buttonClass('ghost', 'xs')} pointer-coarse:min-h-9 pointer-coarse:min-w-9`}>
        <UiIcon name="more" className="h-4 w-4" />
      </button>
      {from && <Menu at={from} label={label} items={items} onClose={() => setFrom(null)} />}
    </>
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
    <button type="button" aria-pressed={!!reply.liked} aria-label={reply.liked ? t('Unlike') : t('Like')} title={tn(n, '{n} like', '{n} likes')} onClick={onToggle} className={`${tapAreaClass} mt-1 flex items-center gap-1 text-xs hover:opacity-80 ${tone}`}>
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
  const draft = useUnsaved(`reply box ${contextKey(context)} ${topic.id}`, NO_REPLY);
  const { to } = draft.value; // the reply being answered
  const setTo = (to: TopicReply | null) => draft.change({ to });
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
  const { user } = useAuth();
  const meId = user ? Number(user.id) : null;
  const data = useMemo(() => {
    if (!known) return undefined;
    const ids = new Set(known.map((r) => r.id));
    return [...known, ...sent.filter((r) => !ids.has(r.id))]
      .filter((r) => !removed.has(r.id))
      .map((r) => changed.get(r.id) ?? r)
      .map((r) => (r.mine && meId !== null ? { ...r, author_id: meId } : r)); // an anonymous discussion's own replies
  }, [known, sent, changed, removed, meId]);
  const fresh = useFreshReplies(context, topic, loaded);
  const thread = useRef<HTMLDivElement>(null);
  const days = useMemo(() => threadDays(data ?? [], meId), [data, meId]);
  const { ref: place, showCard } = useCardBox();
  // What was just sent is brought into view: the box stays on screen, so it may have been written from far above. With the
  // whole card, where that fits.
  const newest = sent.at(-1)?.id;
  useEffect(() => {
    if (newest && !showCard()) thread.current?.querySelector(`[data-message="${newest}"]`)?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
  }, [newest, showCard]);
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
  const remove = async (r: TopicReply) => {
    if (!(await ask({ text: t('Delete this reply? This cannot be undone.'), action: t('Delete') }))) return;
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
  const replyBox = <ReplyBox context={context} topic={topic} draft={draft} onSent={onSent} />;
  const box = open && (onPanel ? (
    <div className="mt-3 border-t border-separator pt-3">{replyBox}</div>
  ) : (
    // On the post's page it is the end of the card. When the card is taller than the screen has room for (useCardBox), it
    // stays at the bottom of the screen and still looks like that end: it draws the
    // card's own bottom edge (the 17px are the card's padding and border), and the page color behind its corners and in
    // the page's padding below hides the replies that scroll under it.
    <div ref={place} {...{ [RIDES]: '' }} className="sticky bottom-0 -mx-[17px] -mb-[17px] mt-4 bg-page after:absolute after:inset-x-0 after:top-full after:h-4 after:bg-page md:after:h-6">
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
      <div ref={thread} className="touch-pan-y space-y-4">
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
          nameOf={nameOf}
          isNew={(r) => fresh.has(r.id) || unreadAgain.has(r.id)}
          action={(r) => {
            const mine = meId !== null && r.author_id === meId;
            const name = nameOf(r);
            return (
              <span className="flex items-center">
                {open && topic.discussion_type !== 'not_threaded' && <ReplyAction name={name} onClick={() => setTo(r)} />}
                <ReplyMenu
                  name={name}
                  items={
                    mine
                      ? [
                          { label: t('Edit'), onClick: () => setEditing(r.id) },
                          { label: t('Delete'), onClick: () => void remove(r) },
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
          onReply={open && topic.discussion_type !== 'not_threaded' ? (r) => setTo(r) : undefined}
          swipeArea={thread}
        >
          {(r, mine) => (
            <>
              {r.parent_id != null && <Quote quoted={byId.has(r.parent_id) ? quoteOf(byId.get(r.parent_id)!) : null} mine={mine} />}
              {r.message && <HtmlContent html={r.message} />}
              {editing === r.id && <EditReply context={context} topicId={topic.id} reply={r} onSave={(html) => edit(r, html)} onCancel={() => setEditing(null)} />}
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
