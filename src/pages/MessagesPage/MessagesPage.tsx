import { useCallback, useEffect, useState } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import { buttonClass, PageTitle } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { BarAction } from '../../context/BarContext';
import { refreshMail } from '../../extension/bridge';
import { t } from '../../i18n';
import { useOnePane, usePhone } from '../../hooks/usePhone';
import { ConversationList, ListControls, ListFilterMenu, type ListChoice } from './ConversationList';
import { CommentList } from './CommentList';
import { Thread } from './Thread';
import { NewMessage } from './NewMessage';
import { DeleteWithUndo } from './undoDelete';
import { useKept } from '../../context/TrailContext';
import { AddButton } from '../../components/AddButton';

// Messages, made to feel like texting: every conversation (received or sent) in one list on the left, the open one as a thread of bubbles on the right
// (yours on the right), and a reply box that sends on Enter. Canvas conversations also have a subject: it heads the
// thread and is asked for when starting a new message. Routes: /messages, /messages/:conversationId, /messages/new
// (?context_id=course_1&user_id=5, Canvas's own compose link, works too).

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
  const phone = usePhone();
  const paneOpen = composing || openId !== null;
  // A page has one h1: with the list hidden, what hides it has that (PaneTitle), and on a phone the bar has neither the
  // list's title nor its buttons.
  const ListTitle = useOnePane() && paneOpen ? 'h2' : 'h1';
  // Kept here, so it stays while conversations are opened (the routes share this screen).
  const [choice, setChoice] = useKept<ListChoice>('list', { view: 'all', courseId: null, personId: null, query: '' });
  const compose = <AddButton label={t('New message')} icon="compose" to="/messages/new" inNarrowList />;

  return (
    <DeleteWithUndo>
      <div className="flex min-h-0 flex-1">
        {/* The list: from the `panes` width always there, narrow until `roomy` (an upright tablet); under it (a phone, a
            small tablet) alone until a conversation is opened. In dark mode it is the page's black like the pane below,
            under a title row the color of a conversation's header; in light mode it is gray beside the white
            conversation, and white on a phone. SwipeRow's rows match it. */}
        <section aria-label={t('Conversations')} data-pull-area className={`${paneOpen ? 'hidden panes:flex' : 'flex'} w-full min-w-0 flex-col border-edge bg-surface dark:bg-page md:bg-surface-2 md:dark:bg-page panes:w-60 panes:shrink-0 panes:border-r roomy:w-80`}>
          {!phone ? (
            <div className="flex items-center justify-between gap-2 border-b border-separator px-4 py-3 dark:bg-surface">
              <ListTitle className="min-w-0 flex-1 text-2xl font-bold tracking-tight">{t('Messages')}</ListTitle>
              {compose}
            </div>
          ) : (
            !paneOpen && (
              <>
                <PageTitle>{t('Messages')}</PageTitle>
                <BarAction>
                  <ListFilterMenu choice={choice} onChoice={setChoice} />
                  {compose}
                </BarAction>
              </>
            )
          )}
          <MailStatus status={mail} retry={reloadMail} />
          <ListControls choice={choice} onChoice={setChoice} />
          {choice.view === 'comments' ? <CommentList choice={choice} /> : <ConversationList openId={openId} choice={choice} />}
        </section>

        {/* In dark mode, the page's black, which iOS also shows around the bar above the keyboard. The headers inside stay
            bg-surface. In light mode a line parts it from the sidebar where the gray list is not between them. */}
        <section aria-label={composing ? t('New message') : t('Conversation')} className={`${paneOpen ? 'flex' : 'hidden panes:flex'} min-w-0 flex-1 flex-col border-separator bg-surface dark:bg-page md:max-panes:not-dark:border-l`}>
          {composing ? <NewMessage search={search} /> : openId ? <Thread key={openId} id={openId} /> : <EmptyPane />}
        </section>
      </div>
    </DeleteWithUndo>
  );
}

function EmptyPane() {
  return (
    <div className="flex flex-1 items-center justify-center p-8 text-center text-sm text-muted">
      <p>{t('Choose a conversation, or start a new message.')}</p>
    </div>
  );
}
