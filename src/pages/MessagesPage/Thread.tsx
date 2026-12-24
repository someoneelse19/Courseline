import { useEffect, useMemo, useRef, useState, type ComponentProps } from 'react';
import { Link } from 'react-router-dom';
import type { Conversation, ConversationMessage, MessageAttachment } from '../../api/types';
import { Attachments } from '../../components/Attachments';
import { ChatBubbles, Quote, ReplyAction } from '../../components/ChatBubbles';
import { Composer, useAttachments } from '../../components/Composer';
import { UiIcon } from '../../components/icons';
import { SignatureNote } from '../../components/SignatureNote';
import { buttonClass, ErrorMessage, iconButtonClass, Spinner } from '../../components/ui';
import { useApi, useAuth } from '../../context/AuthContext';
import { useConversation, useConversations, useSignature } from '../../hooks/useCanvasData';
import { chatName, linkify, listTime, otherPeople, peopleLabel, splitQuote, threadDays, withQuote, withSignature, type QuotedMessage, type ConversationAction } from '../../lib/messages';
import { t } from '../../i18n';
import { useMailRefresh, useConversationAction, useActionShown } from './mailActions';
import { useDeleteWithUndo } from './undoDelete';
import { usePhone } from '../../hooks/usePhone';
import { Avatar } from './ConversationList';
import { RowMenu } from './RowMenu';
import { AddPeopleForm, ForwardForm } from './ForwardAndAdd';
import { useBack, useLeaveTo } from '../../context/TrailContext';

// Messages: one conversation as a thread of bubbles (with any messages forwarded in it), its actions and the reply box.

/** On a phone in dark mode the thread and its message bar are the page's black, which also shows around iOS's keyboard bar. */
const ground = 'max-md:dark:bg-page';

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

/** Messages forwarded with one (Canvas's `forwarded_messages`), each with who wrote it and when, as a quote. */
function Forwarded({ list, nameOf, mine }: { list: ConversationMessage[]; nameOf: (m: ConversationMessage) => string; mine: boolean }) {
  return (
    <>
      {list.map((f) => (
        <div key={f.id} className={`mt-2 border-l-2 pl-2 ${mine ? 'border-white/60' : 'border-control'}`}>
          <p className="text-xs opacity-80">{t('Forwarded from {name}, {date}', { name: nameOf(f), date: listTime(f.created_at) })}</p>
          <div className="whitespace-pre-wrap">
            <Body text={splitQuote(f.body).text} />
          </div>
          {f.attachments?.length ? <MessageAttachments list={f.attachments} mine={mine} /> : null}
          {f.forwarded_messages?.length ? <Forwarded list={f.forwarded_messages} nameOf={nameOf} mine={mine} /> : null}
        </div>
      ))}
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

export function Thread({ id }: { id: number }) {
  const { data, error, refetch } = useConversation(id);
  const back = useBack('/messages');
  const { user } = useAuth();
  const meId = user ? Number(user.id) : null;
  const [to, setTo] = useState<QuotedMessage | null>(null); // the message being answered
  const [pending, setPending] = useState<ConversationMessage[]>([]); // sent, not yet in the loaded thread
  const [pane, setPane] = useState<'forward' | 'add' | null>(null); // Forward or Add people in the thread's place
  const bottom = useRef<HTMLDivElement>(null);
  const transcript = useRef<HTMLDivElement>(null);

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
  const show = useActionShown();
  // Canvas marks it read while answering the GET, so the thread itself may already say "read": the inbox list's copy
  // is the one that still says unread.
  const inbox = useConversations('inbox');
  const listedUnread = inbox.data?.some((c) => Number(c.id) === id && c.workflow_state === 'unread') ?? false;
  const markedRef = useRef(false);
  useEffect(() => {
    if (!data || markedRef.current || source !== 'token' || !(listedUnread || data.workflow_state === 'unread')) return;
    markedRef.current = true;
    // The dot and the count go at once, from the list's copy (the thread's may say read already, and count for nothing).
    show(inbox.data?.find((c) => Number(c.id) === id) ?? data, 'read');
    void api.markConversationRead(id).then(() => refresh(), () => refresh());
  }, [data, source, api, id, refresh, listedUnread, show, inbox.data]);

  // Braces on purpose: an effect's return value is its cleanup, and scrollIntoView() returns a Promise in recent
  // Chrome, which React would then try to call when the thread closes.
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end' });
  }, [messages.length]);

  // The keyboard opening takes half of the transcript: the newest message stays in view if it was, as in a texting app.
  const loaded = !!data;
  useEffect(() => {
    const el = transcript.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    let atEnd = true;
    const look = () => (atEnd = el.scrollHeight - el.scrollTop - el.clientHeight < 40);
    const size = new ResizeObserver(() => atEnd && el.scrollTo({ top: el.scrollHeight }));
    look();
    el.addEventListener('scroll', look, { passive: true });
    size.observe(el);
    return () => {
      el.removeEventListener('scroll', look);
      size.disconnect();
    };
  }, [loaded, pane]);

  if (error) return <div className={`flex-1 p-4 ${ground}`}><ErrorMessage error={error} onRetry={refetch} /></div>;
  if (!data) return <div className={`flex-1 ${ground}`}><Spinner /></div>;
  const people = otherPeople(data, meId, user?.name);
  const authorOf = (m: ConversationMessage) => byId.get(Number(m.author_id)) ?? m.author_name ?? (Number(m.author_id) === meId ? user?.name : null) ?? t('Unknown author');
  // A new object each time, so answering the same message again puts the cursor back in the box.
  const answer = (m: ConversationMessage) => setTo({ name: authorOf(m), text: splitQuote(m.body).text.trim() || (m.attachments?.[0]?.display_name ?? '') });

  return (
    <>
      <header className="flex items-center gap-3 border-b border-separator px-4 py-3 max-md:gap-2.5 max-md:py-2">
        <Link to={back.to} onClick={back.onClick} className={`-ml-2 md:hidden ${iconButtonClass()}`} aria-label={back.label ?? t('Back to conversations')} title={back.label ?? t('Back to conversations')}>
          <UiIcon name="chevronLeft" className="h-5 w-5" />
        </Link>
        <Avatar name={chatName(data, people)} contextCode={data.context_code} />
        {/* The conversation's name (its subject) heads the chat, as in a group chat; who and which course below. */}
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-lg font-semibold leading-tight max-md:text-base">{chatName(data, people)}</h2>
          <p className="truncate text-xs text-muted">
            {peopleLabel(people)}
            {data.context_name ? ` · ${data.context_name}` : ''}
          </p>
        </div>
        {source === 'token' && <ThreadActions conversation={data} onForward={() => setPane('forward')} onAddPeople={data.private === false ? () => setPane('add') : undefined} />}
      </header>

      {pane === 'forward' ? (
        <ForwardForm conversation={data} onClose={() => setPane(null)} />
      ) : pane === 'add' ? (
        <AddPeopleForm conversation={data} onClose={() => setPane(null)} />
      ) : (
        <>
          <div ref={transcript} className={`relative isolate min-h-0 flex-1 touch-pan-y space-y-4 overflow-x-hidden overflow-y-auto px-4 py-4 ${ground}`}>
            {data.message_count > messages.length && (
              <p className="text-center text-xs text-muted">
                {t('Only the newest messages of this conversation have come through yet. They load when you open Messages (the extension reads them from Canvas).')}
              </p>
            )}
            <ChatBubbles
              days={days}
              nameOf={(m) => (group ? (byId.get(Number(m.author_id)) ?? m.author_name) : null)}
              action={(m) => <ReplyAction name={authorOf(m)} onClick={() => answer(m)} />}
              onReply={answer}
              onPage
              swipeArea={transcript}
            >
              {(m, mine) => {
                const { text, quoted } = splitQuote(m.body);
                return (
                  <>
                    {quoted && <Quote quoted={quoted} mine={mine} />}
                    <div className="whitespace-pre-wrap"><Body text={text} /></div>
                    {m.attachments?.length ? <MessageAttachments list={m.attachments} mine={mine} /> : null}
                    {m.forwarded_messages?.length ? <Forwarded list={m.forwarded_messages} nameOf={authorOf} mine={mine} /> : null}
                  </>
                );
              }}
            </ChatBubbles>
            <div ref={bottom} />
          </div>

          <ReplyBox conversation={data} to={to} onCancelTo={() => setTo(null)} onSent={(m) => (setPending((p) => [...p, m]), setTo(null))} />
        </>
      )}
    </>
  );
}

/**
 * Forward, add people (a group conversation only), star, mark unread, archive and delete (with a token; the extension
 * leaves Canvas's state alone).
 */
function ThreadActions({ conversation: c, onForward, onAddPeople }: { conversation: Conversation; onForward: () => void; onAddPeople?: () => void }) {
  const act = useConversationAction();
  const deleteWithUndo = useDeleteWithUndo();
  const leave = useLeaveTo();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const archived = c.workflow_state === 'archived';
  const run = async (action: ConversationAction) => {
    if (action === 'delete') {
      leave('/messages');
      return deleteWithUndo(c);
    }
    setBusy(true);
    setError(null);
    setConfirming(false);
    // Marking unread leaves the thread first (while it is open it would be marked read again); archiving
    // leaves it once Canvas has agreed.
    if (action === 'unread') leave('/messages');
    try {
      await act(c, action);
      if (action === 'archive' || action === 'unarchive') leave('/messages');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  // On a phone, one button with the rest in a menu.
  const phone = usePhone();
  const more = useRef<HTMLButtonElement>(null);
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null);
  const items: ComponentProps<typeof RowMenu>['items'] = [
    { label: t('Forward'), icon: 'forward', onClick: onForward },
    ...(onAddPeople ? [{ label: t('Add people'), icon: 'userPlus' as const, onClick: onAddPeople }] : []),
    { label: c.starred ? t('Unstar') : t('Star'), icon: 'star', onClick: () => void run(c.starred ? 'unstar' : 'star') },
    { label: t('Mark as unread'), icon: 'mailUnread', onClick: () => void run('unread') },
    { label: archived ? t('Move to inbox') : t('Archive'), icon: 'archive', onClick: () => void run(archived ? 'unarchive' : 'archive') },
    { label: t('Delete'), icon: 'trash', onClick: () => setConfirming(true) },
  ];
  const button = (action: ConversationAction, icon: 'star' | 'mailUnread' | 'archive' | 'trash', label: string, extra = '') => (
    <button type="button" disabled={busy} onClick={() => (action === 'delete' ? setConfirming(true) : void run(action))} aria-label={label} title={label} className={`${iconButtonClass('sm')} ${extra}`}>
      <UiIcon name={icon} className={`h-4 w-4 ${action === 'unstar' ? 'fill-current text-amber-500' : ''}`} />
    </button>
  );
  const open = (icon: 'forward' | 'userPlus', label: string, onClick: () => void) => (
    <button type="button" disabled={busy} onClick={onClick} aria-label={label} title={label} className={iconButtonClass('sm')}>
      <UiIcon name={icon} className="h-4 w-4" />
    </button>
  );
  return (
    <div className="relative flex shrink-0 items-center gap-0.5">
      {phone ? (
        <>
          <button
            ref={more}
            type="button"
            disabled={busy}
            aria-haspopup="menu"
            aria-expanded={!!menuAt}
            aria-label={t('More actions')}
            title={t('More actions')}
            onClick={() => {
              const r = more.current!.getBoundingClientRect();
              setMenuAt({ x: r.right, y: r.bottom + 4 });
            }}
            className={iconButtonClass()}
          >
            <UiIcon name="more" className="h-5 w-5" />
          </button>
          {menuAt && (
            <RowMenu
              at={menuAt}
              label={t('More actions')}
              items={items}
              onClose={(refocus) => {
                setMenuAt(null);
                if (refocus) more.current?.focus();
              }}
            />
          )}
        </>
      ) : (
        <>
          {open('forward', t('Forward'), onForward)}
          {onAddPeople && open('userPlus', t('Add people'), onAddPeople)}
          {c.starred ? button('unstar', 'star', t('Unstar')) : button('star', 'star', t('Star'))}
          {button('unread', 'mailUnread', t('Mark as unread'))}
          {archived ? button('unarchive', 'archive', t('Move to inbox')) : button('archive', 'archive', t('Archive'))}
          {button('delete', 'trash', t('Delete'))}
        </>
      )}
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
  const signature = useSignature();
  const [sign, setSign] = useState(true);

  const send = async () => {
    if (!text.trim() || sending) return;
    const signed = withSignature(text, sign ? signature : null);
    const body = to ? withQuote(signed, to) : signed;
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
      className={`border-t border-separator px-4 py-3 pb-[calc(0.75rem+var(--safe-bottom))] max-md:px-3 max-md:pt-2 ${ground}`}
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
      <SignatureNote signature={signature} on={sign} onChange={setSign} />
    </form>
  );
}
