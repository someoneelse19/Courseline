import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import type { Conversation, ConversationMessage, MailScope, MessageAttachment, Recipient } from '../api/types';
import { isCut, withMore } from '../api/cutList';
import { Attachments } from '../components/Attachments';
import { ChatBubbles, Quote, ReplyAction } from '../components/ChatBubbles';
import { Composer, useAttachments } from '../components/Composer';
import { UiIcon } from '../components/icons';
import { buttonClass, ErrorMessage, iconButtonClass, pillClass, RemoveButton, Spinner, fieldClass } from '../components/ui';
import { useApi, useAuth } from '../context/AuthContext';
import { useQueryStore } from '../context/DataContext';
import { refreshMail } from '../extension/bridge';
import { conversationsKey, useClassmates, useConversation, useConversations, useLoadOlderConversations, useCourseColors, useCourseRecipients, useCourseStaff, useCourses, useVisibleCourses } from '../hooks/useCanvasData';
import { chatName, composeTarget, contactedIds, foldName, mergeFolders, pickRecipients, linkify, listTime, otherPeople, peopleLabel, splitQuote, threadDays, withQuote, type QuotedMessage } from '../lib/messages';
import { actionChange, applyAction, correspondents, listAfterAction, MAIL_VIEWS, mailFilter, searchConversations, unreadDelta, type ConversationAction, type MailView } from '../lib/messages';
import { t } from '../i18n';

// Messages, made to feel like texting: every conversation (received or sent) in one list on the left, the open one as a thread of bubbles on the right
// (yours on the right), and a reply box that sends on Enter. Canvas conversations also have a subject: it heads the
// thread and is asked for when starting a new message. Routes: /messages, /messages/:conversationId, /messages/new
// (?context_id=course_1&user_id=5, Canvas's own compose link, works too).

/**
 * After sending or a thread action: the lists and the thread load again (in place, the old copy stays until the new
 * one arrives). Every folder, filtered list and the unread badge: reloaded if shown, each to as many pages as it
 * shows, else stale until it is. Only what is shown is read again, never the whole mailbox.
 */
function useMailRefresh() {
  const store = useQueryStore();
  const api = useApi();
  return (conversationId?: number) => {
    store.refreshStartingWith('conversations:');
    if (conversationId) store.load(`conversation:${conversationId}`, () => api.getConversation(conversationId), true);
  };
}

/**
 * A thread action (star, archive, mark unread, delete): every loaded list, the unread badge and the thread change at
 * once, then Canvas is told and the lists reload. Marking unread never reloads the thread, since reading a thread
 * marks it read again.
 */
function useConversationAction() {
  const store = useQueryStore();
  const api = useApi();
  const refresh = useMailRefresh();
  return async (c: Conversation, action: ConversationAction) => {
    const id = Number(c.id);
    for (const key of store.keysStartingWith('conversations:')) {
      if (key === 'conversations:unread') store.update<number>(key, (n) => Math.max(0, n + unreadDelta(c, action)));
      else store.update<Conversation[]>(key, (list) => withMore(listAfterAction(list, key.slice('conversations:'.length).split('|')[0] as MailScope, id, action), isCut(list)));
    }
    store.update<Conversation>(`conversation:${id}`, (conv) => applyAction(conv, action) ?? conv);
    const change = actionChange(action);
    try {
      await (change ? api.updateConversation(id, change) : api.deleteConversation(id));
    } finally {
      refresh(action === 'unread' || action === 'delete' ? undefined : id);
    }
  };
}

/** The folders offered: Canvas's starred and archived ones only with a token (the extension reads neither). */
const viewLabel = (v: MailView) => ({ all: t('All'), unread: t('Unread'), starred: t('Starred'), archived: t('Archived'), sent: t('Sent') })[v];

/** What the list shows: a folder, a course and a person to narrow it to, and a search over what is loaded. */
interface ListChoice {
  view: MailView;
  courseId: number | null;
  personId: number | null;
  query: string;
}

// Extension mode: opening Messages has the extension read the inbox, the sent folder and every thread from Canvas (in a
// background Canvas tab). Once per visit to Messages, not again for every conversation opened (the extension also waits
// two minutes between reads). The new data arrives through the extension's usual change notice.
let mailAskedAt = 0;
type MailState = { state: 'idle' | 'loading' | 'done' | 'needsClick' } | { state: 'error'; error: string };
function useExtensionMail(): [MailState, () => void] {
  const { source } = useAuth();
  const [status, setStatus] = useState<MailState>({ state: 'idle' });
  const run = useCallback(() => {
    mailAskedAt = Date.now();
    setStatus({ state: 'loading' });
    void refreshMail().then((r) => {
      if (r.ok) return setStatus({ state: 'done' });
      if (r.needsClick) mailAskedAt = 0;
      setStatus(r.needsClick ? { state: 'needsClick' } : { state: 'error', error: r.error });
    });
  }, []);
  useEffect(() => {
    if (source === 'extension' && Date.now() - mailAskedAt > 2 * 60e3) run();
  }, [source, run]);
  return [status, run];
}

function MailStatus({ status, retry }: { status: MailState; retry: () => void }) {
  if (status.state === 'idle' || status.state === 'done') return null;
  return (
    <div role="status" className="flex items-center gap-2 border-b border-separator px-4 py-2 text-xs text-muted">
      {status.state === 'loading' && <span>{t('Updating messages from Canvas…')}</span>}
      {status.state === 'needsClick' && (
        <button type="button" onClick={retry} className={buttonClass('secondary', 'xs')}>
          {t('Load latest messages')}
        </button>
      )}
      {status.state === 'error' && (
        <>
          <span className="min-w-0 flex-1 text-red-700 dark:text-red-300">{status.error}</span>
          <button type="button" onClick={retry} className="shrink-0 underline">
            {t('Try again')}
          </button>
        </>
      )}
    </div>
  );
}

export function MessagesPage() {
  const params = useParams();
  const { pathname, search } = useLocation();
  const composing = pathname.endsWith('/messages/new');
  const openId = !composing && params.conversationId ? Number(params.conversationId) : null;
  const [mail, reloadMail] = useExtensionMail();
  const paneOpen = composing || openId !== null;
  // Kept here, so it stays while conversations are opened (the routes share this screen).
  const [choice, setChoice] = useState<ListChoice>({ view: 'all', courseId: null, personId: null, query: '' });

  return (
    <div className="flex min-h-0 flex-1">
      {/* The list: always on wide screens, alone on a phone until a conversation is opened. */}
      <section aria-label={t('Conversations')} className={`${paneOpen ? 'hidden md:flex' : 'flex'} w-full min-w-0 flex-col border-r border-edge bg-surface-2 md:w-80 md:shrink-0`}>
        <div className="flex items-center justify-between gap-2 border-b border-separator px-4 py-3">
          <h1 className="text-lg font-semibold">{t('Messages')}</h1>
          <Link to="/messages/new" className={buttonClass('primary')}>
            {t('New message')}
          </Link>
        </div>
        <MailStatus status={mail} retry={reloadMail} />
        <ListControls choice={choice} onChoice={setChoice} />
        <ConversationList openId={openId} choice={choice} />
      </section>

      <section aria-label={composing ? t('New message') : t('Conversation')} className={`${paneOpen ? 'flex' : 'hidden md:flex'} min-w-0 flex-1 flex-col bg-surface`}>
        {composing ? <NewMessage search={search} /> : openId ? <Thread key={openId} id={openId} /> : <EmptyPane />}
      </section>
    </div>
  );
}

function EmptyPane() {
  return (
    <div className="flex flex-1 items-center justify-center p-8 text-center text-sm text-muted">
      <p>{t('Choose a conversation, or start a new message.')}</p>
    </div>
  );
}

/** Folder pills, a search box, and a course and a person to narrow the list to. */
function ListControls({ choice, onChoice }: { choice: ListChoice; onChoice: (c: ListChoice) => void }) {
  const { source, user } = useAuth();
  const meId = user ? Number(user.id) : null;
  const { data: courses } = useVisibleCourses();
  // The person filter offers whoever the student has conversations with (from the unfiltered lists, already loaded).
  const inbox = useConversations('inbox');
  const sent = useConversations('sent');
  const people = useMemo(() => correspondents([...(inbox.data ?? []), ...(sent.data ?? [])], meId), [inbox.data, sent.data, meId]);
  const views = MAIL_VIEWS.filter((v) => source === 'token' || (v !== 'starred' && v !== 'archived'));
  const set = (part: Partial<ListChoice>) => onChoice({ ...choice, ...part });
  const select = `min-w-0 flex-1 px-2 py-1 text-xs ${fieldClass}`;
  return (
    <div className="space-y-2 border-b border-separator px-4 py-2">
      <div role="group" aria-label={t('Folders')} className="flex flex-wrap gap-1">
        {views.map((v) => (
          <button key={v} type="button" aria-pressed={choice.view === v} onClick={() => set({ view: v })} className={pillClass(choice.view === v)}>
            {viewLabel(v)}
          </button>
        ))}
      </div>
      <input
        type="search"
        value={choice.query}
        onChange={(e) => set({ query: e.target.value })}
        placeholder={t('Search messages')}
        aria-label={t('Search messages')}
        className={`w-full px-3 py-1.5 ${fieldClass}`}
      />
      <div className="flex gap-2">
        <select aria-label={t('Course')} value={choice.courseId ?? ''} onChange={(e) => set({ courseId: e.target.value ? Number(e.target.value) : null })} className={select}>
          <option value="">{t('All courses')}</option>
          {(courses ?? []).map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select aria-label={t('Person')} value={choice.personId ?? ''} onChange={(e) => set({ personId: e.target.value ? Number(e.target.value) : null })} className={select}>
          <option value="">{t('Everyone')}</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

/**
 * The chosen folder. "All" is every conversation, received or sent, in one list (Canvas keeps two folders; texting
 * does not); the others are Canvas's own. A course or person narrows it on Canvas's side (`filter[]`); the search box
 * only looks through what is loaded.
 */
function ConversationList({ openId, choice }: { openId: number | null; choice: ListChoice }) {
  const filter = useMemo(() => mailFilter(choice.courseId, choice.personId), [choice.courseId, choice.personId]);
  const all = choice.view === 'all';
  const mainScope = choice.view === 'all' ? 'inbox' : choice.view;
  const main = useConversations(mainScope, filter);
  const sent = useConversations('sent', filter, all);
  const loadOlder = useLoadOlderConversations();
  const older = () => loadOlder([...(isCut(main.data) ? [conversationsKey(mainScope, filter)] : []), ...(all && isCut(sent.data) ? [conversationsKey('sent', filter)] : [])]);
  const { user } = useAuth();
  const meId = user ? Number(user.id) : null;
  const data = useMemo(
    () => (!all ? main.data : main.data && sent.data ? mergeFolders(main.data, sent.data) : main.data && sent.error ? main.data : undefined),
    [all, main.data, sent.data, sent.error],
  );
  const shown = useMemo(() => (data ? searchConversations(data, choice.query) : undefined), [data, choice.query]);
  if (main.error) return <div className="p-4"><ErrorMessage error={main.error} onRetry={main.refetch} /></div>;
  if (!shown) return <Spinner />;
  if (shown.length === 0) return <p className="p-4 text-sm text-muted">{choice.query.trim() || filter.length ? t('No conversations match.') : t('No messages.')}</p>;
  return (
    <ul className="min-h-0 flex-1 divide-y divide-separator overflow-y-auto">
      {shown.map((c) => {
        const unread = c.workflow_state === 'unread';
        const active = c.id === openId;
        const people = otherPeople(c, meId, user?.name);
        return (
          <li key={c.id}>
            <Link
              to={`/messages/${c.id}`}
              aria-current={active ? 'page' : undefined}
              className={`flex gap-3 px-4 py-3 ${active ? 'bg-accent-50 dark:bg-accent-950' : 'hover:bg-fill'}`}
            >
              <Avatar name={chatName(c, people)} contextCode={c.context_code} />
              <span className="min-w-0 flex-1">
                {/* Named like a group chat: the subject, with who it is with underneath. */}
                <span className="flex items-baseline justify-between gap-2">
                  <span className={`truncate text-sm ${unread ? 'font-semibold' : 'font-medium'}`}>{chatName(c, people)}</span>
                  <span className="shrink-0 text-xs text-muted">{listTime(c.last_message_at)}</span>
                </span>
                <span className={`block truncate text-xs ${unread ? 'font-semibold text-label' : 'text-muted'}`}>{peopleLabel(people)}</span>
                <span className="flex items-center gap-2">
                  <span className="truncate text-xs text-muted">{splitQuote(c.last_message ?? '').text}</span>
                  {c.starred && <span title={t('Starred')} className="ml-auto shrink-0 text-amber-500"><UiIcon name="star" className="h-3 w-3 fill-current" /></span>}
                  {unread && <span aria-label={t('Unread')} className={`${c.starred ? '' : 'ml-auto '}h-2 w-2 shrink-0 rounded-full bg-accent-600`} />}
                </span>
              </span>
            </Link>
          </li>
        );
      })}
      {isCut(data) && <LoadOlder loading={main.loading || (all && sent.loading)} onLoad={older} />}
    </ul>
  );
}

/**
 * The end of a folder Canvas has more of: the next 50 load when it scrolls into view (where the browser can tell),
 * or on a click. Only what is loaded is searched, which the button's place at the end makes plain.
 */
function LoadOlder({ loading, onLoad }: { loading: boolean; onLoad: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  const load = useRef(onLoad);
  load.current = onLoad;
  useEffect(() => {
    const el = ref.current;
    if (!el || loading || typeof IntersectionObserver === 'undefined') return;
    const seen = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) load.current();
    });
    seen.observe(el);
    return () => seen.disconnect();
  }, [loading]);
  return (
    <li className="p-3 text-center">
      <button ref={ref} type="button" disabled={loading} onClick={onLoad} className="text-sm font-medium text-accent-700 hover:underline disabled:opacity-60 dark:text-accent-300">
        {loading ? t('Loading…') : t('Load older conversations')}
      </button>
    </li>
  );
}

/** The course a conversation is about ("course_123" -> 123), or null for one with no course or a group. */
const courseOfContext = (code: string | undefined): number | null => {
  const m = /^course_(\d+)$/.exec(code ?? '');
  return m ? Number(m[1]) : null;
};

/** Initials in a circle, filled with the color of the course the conversation is about (gray when it has none). */
function Avatar({ name, contextCode }: { name: string; contextCode?: string }) {
  // Initials from the words that start with a letter ("Class 30 Oct." -> "CO").
  const initials = name.split(/\s+/).filter((w) => /^\p{L}/u.test(w)).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';
  const colorOf = useCourseColors();
  const { data: courses } = useCourses();
  const courseId = courseOfContext(contextCode);
  // Only a course of the student's own has a color; an old or unknown one stays gray.
  const color = courseId !== null && courses?.some((c) => c.id === courseId) ? colorOf(courseId) : null;
  return (
    <span
      aria-hidden
      style={color ? { backgroundColor: color } : undefined}
      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${color ? 'text-white' : 'bg-fill-strong text-label'}`}
    >
      {initials}
    </span>
  );
}

function Body({ text }: { text: string }) {
  return (
    <>
      {linkify(text).map((s, i) =>
        'href' in s ? (
          <a key={i} href={s.href} target="_blank" rel="noopener noreferrer" className="underline">
            {s.text}
          </a>
        ) : (
          <span key={i}>{s.text}</span>
        ),
      )}
    </>
  );
}

/** A message's attachments, like a texting app. Without a file link a card opens the conversation in Canvas. */
function MessageAttachments({ list, mine }: { list: MessageAttachment[]; mine: boolean }) {
  const { baseUrl } = useAuth();
  return (
    <div className="mt-2">
      <Attachments list={list} tone={mine ? 'mine' : 'bubble'} onMissing={() => baseUrl && window.open(`${baseUrl}/conversations`, '_blank', 'noopener,noreferrer')} />
    </div>
  );
}

function Thread({ id }: { id: number }) {
  const { data, error, refetch } = useConversation(id);
  const { user } = useAuth();
  const meId = user ? Number(user.id) : null;
  const [to, setTo] = useState<QuotedMessage | null>(null); // the message being answered
  const [pending, setPending] = useState<ConversationMessage[]>([]); // sent, not yet in the loaded thread
  const bottom = useRef<HTMLDivElement>(null);

  const messages = useMemo(() => {
    const loaded = data?.messages ?? [];
    const ids = new Set(loaded.map((m) => String(m.id)));
    return [...loaded, ...pending.filter((m) => !ids.has(String(m.id)))];
  }, [data, pending]);
  const days = useMemo(() => threadDays(messages, meId), [messages, meId]);
  const group = (data?.participants.length ?? 0) > 2;
  const byId = useMemo(() => new Map((data?.participants ?? []).map((p) => [Number(p.id), p.name])), [data]);

  // Opening an unread conversation marks it read (token mode; in Canvas too), and the list and the sidebar count update.
  const api = useApi();
  const { source } = useAuth();
  const refresh = useMailRefresh();
  // Canvas marks it read while answering the GET, so the thread itself may already say "read": the inbox list's copy
  // is the one that still says unread.
  const inbox = useConversations('inbox');
  const listedUnread = inbox.data?.some((c) => Number(c.id) === id && c.workflow_state === 'unread') ?? false;
  const markedRef = useRef(false);
  useEffect(() => {
    if (!data || markedRef.current || source !== 'token' || !(listedUnread || data.workflow_state === 'unread')) return;
    markedRef.current = true;
    void api.markConversationRead(id).then(() => refresh(), () => refresh());
  }, [data, source, api, id, refresh, listedUnread]);

  // Braces on purpose: an effect's return value is its cleanup, and scrollIntoView() returns a Promise in recent
  // Chrome, which React would then try to call when the thread closes.
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end' });
  }, [messages.length]);

  if (error) return <div className="p-4"><ErrorMessage error={error} onRetry={refetch} /></div>;
  if (!data) return <Spinner />;
  const people = otherPeople(data, meId, user?.name);
  const authorOf = (m: ConversationMessage) => byId.get(Number(m.author_id)) ?? m.author_name ?? (Number(m.author_id) === meId ? user?.name : null) ?? t('Unknown author');

  return (
    <>
      <header className="flex items-center gap-3 border-b border-separator px-4 py-3">
        <Link to="/messages" className={`-ml-2 md:hidden ${iconButtonClass()}`} aria-label={t('Back to conversations')} title={t('Back to conversations')}>
          <UiIcon name="chevronLeft" className="h-5 w-5" />
        </Link>
        <Avatar name={chatName(data, people)} contextCode={data.context_code} />
        {/* The conversation's name (its subject) heads the chat, as in a group chat; who and which course below. */}
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-lg font-semibold leading-tight">{chatName(data, people)}</h2>
          <p className="truncate text-xs text-muted">
            {peopleLabel(people)}
            {data.context_name ? ` · ${data.context_name}` : ''}
          </p>
        </div>
        {source === 'token' && <ThreadActions conversation={data} />}
      </header>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">
        {data.message_count > messages.length && (
          <p className="text-center text-xs text-muted">
            {t('Only the newest messages of this conversation have come through yet. They load when you open Messages (the extension reads them from Canvas).')}
          </p>
        )}
        <ChatBubbles
          days={days}
          nameOf={(m) => (group ? (byId.get(Number(m.author_id)) ?? m.author_name) : null)}
          // A new object each time, so pressing it again puts the cursor back in the box.
          action={(m) => <ReplyAction name={authorOf(m)} onClick={() => setTo({ name: authorOf(m), text: splitQuote(m.body).text.trim() || (m.attachments?.[0]?.display_name ?? '') })} />}
        >
          {(m, mine) => {
            const { text, quoted } = splitQuote(m.body);
            return (
              <>
                {quoted && <Quote quoted={quoted} mine={mine} />}
                <div className="whitespace-pre-wrap"><Body text={text} /></div>
                {m.attachments?.length ? <MessageAttachments list={m.attachments} mine={mine} /> : null}
              </>
            );
          }}
        </ChatBubbles>
        <div ref={bottom} />
      </div>

      <ReplyBox conversation={data} to={to} onCancelTo={() => setTo(null)} onSent={(m) => (setPending((p) => [...p, m]), setTo(null))} />
    </>
  );
}

/** Star, mark unread, archive and delete (with a token; the extension leaves Canvas's state alone). */
function ThreadActions({ conversation: c }: { conversation: Conversation }) {
  const act = useConversationAction();
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const archived = c.workflow_state === 'archived';
  const run = async (action: ConversationAction) => {
    setBusy(true);
    setError(null);
    setConfirming(false);
    // Marking unread leaves the thread first (while it is open it would be marked read again); archiving and deleting
    // leave it once Canvas has agreed.
    if (action === 'unread') navigate('/messages');
    try {
      await act(c, action);
      if (action === 'archive' || action === 'unarchive' || action === 'delete') navigate('/messages');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const button = (action: ConversationAction, icon: 'star' | 'mailUnread' | 'archive' | 'trash', label: string, extra = '') => (
    <button type="button" disabled={busy} onClick={() => (action === 'delete' ? setConfirming(true) : void run(action))} aria-label={label} title={label} className={`${iconButtonClass('sm')} ${extra}`}>
      <UiIcon name={icon} className={`h-4 w-4 ${action === 'unstar' ? 'fill-current text-amber-500' : ''}`} />
    </button>
  );
  return (
    <div className="relative flex shrink-0 items-center gap-0.5">
      {c.starred ? button('unstar', 'star', t('Unstar')) : button('star', 'star', t('Star'))}
      {button('unread', 'mailUnread', t('Mark as unread'))}
      {archived ? button('unarchive', 'archive', t('Move to inbox')) : button('archive', 'archive', t('Archive'))}
      {button('delete', 'trash', t('Delete'))}
      {(confirming || error) && (
        <div role="alert" className="absolute right-0 top-full z-10 mt-2 w-64 rounded-lg border border-edge bg-surface p-3 shadow-lg">
          {error ? (
            <>
              <p className="text-sm text-red-700 dark:text-red-300">{error}</p>
              <button type="button" onClick={() => setError(null)} className={`mt-3 ${buttonClass('secondary', 'sm')}`}>
                {t('Close')}
              </button>
            </>
          ) : (
            <>
              <p className="text-sm">{t('Delete this conversation? It goes from your messages only; the others keep it.')}</p>
              <div className="mt-3 flex gap-2">
                <button type="button" onClick={() => void run('delete')} className={buttonClass('primary', 'sm')}>
                  {t('Delete')}
                </button>
                <button type="button" onClick={() => setConfirming(false)} className={buttonClass('secondary', 'sm')}>
                  {t('Cancel')}
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** `to`: the message being answered; it goes in the text as a quote (withQuote in lib/messages.ts). */
function ReplyBox({ conversation, to, onCancelTo, onSent }: { conversation: Conversation; to: QuotedMessage | null; onCancelTo: () => void; onSent: (m: ConversationMessage) => void }) {
  const api = useApi();
  const { user } = useAuth();
  const refresh = useMailRefresh();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const attach = useAttachments();

  const send = async () => {
    if (!text.trim() || sending) return;
    const body = to ? withQuote(text, to) : text.trim();
    setSending(true);
    setError(null);
    try {
      const answer = await api.replyToConversation(Number(conversation.id), body, attach.files);
      const sent = answer?.messages?.[0];
      const local = { id: `local-${Date.now()}`, body, created_at: new Date().toISOString(), author_id: Number(user?.id ?? 0), attachments: attach.files.map((f, i) => ({ id: -i - 1, display_name: f.name, 'content-type': f.type, size: f.size, url: URL.createObjectURL(f) })) };
      onSent(sent ?? local);
      setText('');
      attach.clear();
      refresh(Number(conversation.id));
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
      className="border-t border-separator px-4 py-3"
    >
      <Composer
        text={text}
        onText={setText}
        attach={attach}
        sending={sending}
        error={error}
        onSend={() => void send()}
        label={to ? t('Reply to {name}', { name: to.name }) : t('Message')}
        answering={to && { quoted: to, cancelLabel: t('Cancel reply'), onCancel: onCancelTo }}
        focusOn={to}
      />
    </form>
  );
}

function PeopleChips({ people, chosen, onToggle }: { people: Recipient[]; chosen: number[]; onToggle: (id: number) => void }) {
  return (
    <ul className="flex flex-wrap gap-1.5">
      {people.map((p) => {
        const on = chosen.includes(Number(p.id));
        return (
          <li key={p.id}>
            <button
              type="button"
              aria-pressed={on}
              onClick={() => onToggle(Number(p.id))}
              className={pillClass(on)}
            >
              {p.name}
              {p.role === 'ta' ? ` · ${t('TA')}` : ''}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

const SHOWN = 30; // classmates offered at once; a search reaches everyone else

/** Waits until `value` has stopped changing for `ms`. */
function useSettled<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

/**
 * Who New message offers for a course. With a token the class is never read in full (a university-wide course has
 * thousands): teachers and TAs in full, then at most SHOWN classmates, from Canvas's own search while typing, else the
 * people the student has written with and the first by name. In extension mode, the captured class list.
 */
function useRecipientChoices(courseId: number | null, query: string, target: ReturnType<typeof composeTarget>) {
  const { source, user } = useAuth();
  const tokenMode = source === 'token';
  const meId = user ? Number(user.id) : null;
  const notMe = <T extends Recipient>(list: readonly T[] | undefined) => (list ?? []).filter((p) => Number(p.id) !== meId);

  const inbox = useConversations('inbox');
  const sent = useConversations('sent');
  const mailDone = inbox.data !== undefined && (sent.data !== undefined || sent.error !== undefined);
  const contacted = useMemo(() => contactedIds([...(inbox.data ?? []), ...(sent.data ?? [])], meId), [inbox.data, sent.data, meId]);

  const settled = useSettled(query.trim(), 250);
  const canSearch = foldName(settled).length >= 2; // Canvas's search needs two characters
  const roster = useCourseRecipients(tokenMode ? null : courseId);
  const staff = useCourseStaff(courseId, tokenMode);
  const firstByName = useClassmates(courseId, {}, tokenMode);
  const known = useClassmates(courseId, { userIds: contacted.slice(0, 50) }, tokenMode && mailDone);
  const found = useClassmates(courseId, { term: settled }, tokenMode && canSearch);

  const staffList = tokenMode ? notMe(staff.data) : notMe(roster.data).filter((p) => p.role !== 'student');
  const pool = tokenMode ? notMe([...(known.data ?? []), ...(canSearch ? (found.data ?? []) : []), ...(firstByName.data ?? [])]) : notMe(roster.data).filter((p) => p.role === 'student');

  // Names of everyone seen so far, so a chosen person keeps their name when the list changes.
  const names = useRef(new Map<number, string>());
  for (const p of [...staffList, ...pool]) names.current.set(Number(p.id), p.name);
  if (target.userId && target.userName && !names.current.has(target.userId)) names.current.set(target.userId, target.userName);

  const typing = query.trim();
  const teachers = pickRecipients(staffList, typing, contacted, Infinity);
  const classmates = pickRecipients(pool, typing, contacted, SHOWN);
  const searching = tokenMode && foldName(typing).length >= 2 && (typing !== settled || found.data === undefined) && !found.error;
  const fullPage = (firstByName.data?.length ?? 0) >= SHOWN;
  const moreHint = found.error && canSearch && typing
    ? t('Could not search the class: {error}', { error: found.error.message })
    : !typing
    ? (tokenMode ? fullPage : pool.length > SHOWN)
      ? t('Search to find anyone else in the class.')
      : null
    : tokenMode && foldName(typing).length < 2
      ? t('Type another letter to search the whole class.')
      : null;

  const failed = tokenMode ? staff.error ?? firstByName.error : roster.error;
  const retry = tokenMode ? () => [staff, firstByName].forEach((q) => q.error && q.refetch()) : roster.refetch;
  return {
    teachers,
    classmates,
    loading: tokenMode ? !staff.data || !firstByName.data : !roster.data,
    problem: failed ? { error: failed, retry } : null,
    searching,
    moreHint,
    nameOf: (id: number) => names.current.get(id) ?? t('Person {id}', { id }),
  };
}

function NewMessage({ search }: { search: string }) {
  const api = useApi();
  const navigate = useNavigate();
  const refresh = useMailRefresh();
  const target = useMemo(() => composeTarget(search), [search]);
  const { data: courses } = useVisibleCourses();
  const [courseId, setCourseId] = useState<number | null>(target.courseId);
  const [to, setTo] = useState<number[]>(target.userId ? [target.userId] : []);
  const [query, setQuery] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const attach = useAttachments();
  const { teachers, classmates, loading, problem, searching, moreHint, nameOf } = useRecipientChoices(courseId, query, target);

  useEffect(() => setQuery(''), [courseId]);

  const toggle = (id: number) => setTo((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));

  const send = async () => {
    if (sending || !to.length || !body.trim()) return;
    setSending(true);
    setError(null);
    try {
      const created = await api.createConversation({ recipients: to, subject: subject.trim(), body: body.trim(), contextCode: courseId ? `course_${courseId}` : undefined, files: attach.files });
      refresh();
      const first = created[0];
      navigate(first ? `/messages/${first.id}` : '/messages', { replace: true });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSending(false);
    }
  };

  const field = `w-full px-3 py-2 ${fieldClass}`;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
      className="flex min-h-0 flex-1 flex-col"
    >
      <header className="flex items-center gap-3 border-b border-separator px-4 py-3">
        <Link to="/messages" className={`-ml-2 md:hidden ${iconButtonClass()}`} aria-label={t('Back to conversations')} title={t('Back to conversations')}>
          <UiIcon name="chevronLeft" className="h-5 w-5" />
        </Link>
        <h2 className="text-sm font-semibold">{t('New message')}</h2>
      </header>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">
        <label className="block text-sm">
          <span className="mb-1 block text-xs font-medium text-muted">{t('Course')}</span>
          <select value={courseId ?? ''} onChange={(e) => setCourseId(e.target.value ? Number(e.target.value) : null)} className={field}>
            <option value="">{t('Choose a course')}</option>
            {(courses ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>

        <fieldset className="space-y-3">
          <legend className="mb-1 text-xs font-medium text-muted">{t('To')}</legend>
          {/* Who is chosen, removable. */}
          {to.length > 0 && (
            <ul className="flex flex-wrap gap-1.5" aria-label={t('Recipients')}>
              {to.map((id) => (
                <li key={id} className="flex items-center gap-1 rounded-full bg-accent-600 py-0.5 pl-3 pr-1 text-xs text-white">
                  {nameOf(id)}
                  <RemoveButton label={t('Remove {name}', { name: nameOf(id) })} onClick={() => toggle(id)} onAccent />
                </li>
              ))}
            </ul>
          )}
          {!courseId ? (
            <p className="text-xs text-muted">{t('Choose a course to see its teachers and classmates.')}</p>
          ) : problem ? (
            <ErrorMessage error={problem.error} onRetry={problem.retry} />
          ) : loading ? (
            <Spinner />
          ) : (
            <>
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('Search people in this course')}
                aria-label={t('Search people in this course')}
                className={`w-full px-3 py-1.5 ${fieldClass}`}
              />
              {teachers.length > 0 && (
                <div>
                  <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted">{t('Teachers')}</p>
                  <PeopleChips people={teachers} chosen={to} onToggle={toggle} />
                </div>
              )}
              <div>
                <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted">{t('Classmates')}</p>
                {classmates.length ? (
                  <PeopleChips people={classmates} chosen={to} onToggle={toggle} />
                ) : searching ? null : (
                  <p className="text-xs text-muted">{query.trim() ? t('No one matches.') : t('No one found for this course. Open its People page in Canvas, or press Sync now.')}</p>
                )}
                {searching ? (
                  <p role="status" className="mt-1.5 text-xs text-muted">{t('Searching the class…')}</p>
                ) : moreHint ? (
                  <p className="mt-1.5 text-xs text-muted">{moreHint}</p>
                ) : null}
              </div>
            </>
          )}
        </fieldset>

        <label className="block text-sm">
          <span className="mb-1 block text-xs font-medium text-muted">{t('Subject')}</span>
          <input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={255} className={field} />
        </label>
      </div>
      <div className="border-t border-separator px-4 py-3">
        <Composer text={body} onText={setBody} attach={attach} sending={sending} error={error} canSend={to.length > 0} onSend={() => void send()} label={t('Message')} />
      </div>
    </form>
  );
}
