// A conversation in the list that swipes like a row in Apple's Messages (useRowSwipe: a finger, or two on a trackpad).
// Swiped right: Read / Unread and Star behind it, and a long swipe right changes read at once. Swiped left: Delete
// (which can be undone for a moment, undoDelete.tsx) and Archive, and a long swipe left archives. One row is open at a
// time; a tap on an open row closes it. The same actions are in a menu (right click, or the row's ⋯ button), for
// mouse, keyboard and screen reader. Token only: without one the row is a plain link.
import { useRef, useState, type ReactNode } from 'react';
import type { Conversation, MailScope } from '../../api/types';
import { UiIcon } from '../../components/icons';
import { SwipeButton } from '../../components/SwipeButton';
import { useRowSwipe } from '../../hooks/useRowSwipe';
import type { RowSide } from '../../lib/swipeMotion';
import { applyAction, belongsIn, type ConversationAction } from '../../lib/messages';
import { t } from '../../i18n';
import { useConversationAction } from './mailActions';
import { RowMenu } from './RowMenu';
import { useDeleteWithUndo } from './undoDelete';
import { useLeaveTo } from '../../context/TrailContext';

export function SwipeRow({
  conversation: c,
  name,
  scope,
  active,
  open,
  onOpen,
  onGrab,
  enabled,
  children,
}: {
  conversation: Conversation;
  /** What the list calls it. */
  name: string;
  /** The Canvas folder the list shows (All is the inbox's). */
  scope: MailScope;
  /** It is the conversation shown in the thread pane (leaving it is then the way back to the list). */
  active: boolean;
  open: RowSide | null;
  onOpen: (side: RowSide | null) => void;
  /** It starts to be swiped. */
  onGrab: () => void;
  enabled: boolean;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const left = useRef<HTMLDivElement>(null);
  const right = useRef<HTMLDivElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  const act = useConversationAction();
  const deleteWithUndo = useDeleteWithUndo();
  const leave = useLeaveTo();
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null);
  const read: ConversationAction = c.workflow_state === 'unread' ? 'read' : 'unread';
  const star: ConversationAction = c.starred ? 'unstar' : 'star';
  const archive: ConversationAction = c.workflow_state === 'archived' ? 'unarchive' : 'archive';

  const run = (action: ConversationAction) => {
    onOpen(null);
    if (active && action !== 'star' && action !== 'unstar' && action !== 'read') leave('/messages');
    if (action === 'delete') return deleteWithUndo(c);
    // The lists show the change at once and reload either way; a refusal shows there.
    act(c, action).catch(() => {});
  };

  // Archiving takes it off some lists (All, the inbox's) and not others (Sent, Starred).
  const leaves = !belongsIn(applyAction(c, archive)!, scope);
  const { slideOut } = useRowSwipe({ box, content, left, right }, { open, onOpen, onGrab, enabled, leaves, onFull: (side) => run(side === 'left' ? archive : read) });
  const archiveNow = () => (leaves ? slideOut('edge', () => run(archive)) : run(archive));
  const deleteNow = () => slideOut('inner', () => run('delete'));

  if (!enabled) return <>{children}</>;

  const button = (side: RowSide, label: string, icon: Parameters<typeof UiIcon>[0]['name'], tone: string, onClick: () => void) => (
    <SwipeButton side={side} open={open} tone={tone} onClick={onClick} icon={<UiIcon name={icon} className={`h-5 w-5 ${icon === 'star' ? 'fill-current' : ''}`} />}>
      {label}
    </SwipeButton>
  );

  return (
    <>
      <div
        ref={box}
        className="group/row relative touch-pan-y overflow-hidden"
        onContextMenu={(e) => {
          e.preventDefault();
          // The keyboard's menu key gives no place: under the row's own button then.
          const at = e.currentTarget.getBoundingClientRect();
          setMenuAt(e.clientX || e.clientY ? { x: e.clientX, y: e.clientY } : { x: at.right - 12, y: at.top + 32 });
        }}
      >
        {/* Behind the row: the button nearer the middle first, then the one at the edge, which a long swipe spreads over it. */}
        <div ref={right} aria-hidden={open !== 'right'} style={{ visibility: 'hidden' }}>
          {button('right', c.starred ? t('Unstar') : t('Star'), 'star', 'bg-amber-500', () => run(star))}
          {button('right', read === 'read' ? t('Read') : t('Unread'), 'mailUnread', 'bg-accent-600', () => run(read))}
        </div>
        <div ref={left} aria-hidden={open !== 'left'} style={{ visibility: 'hidden' }}>
          {button('left', t('Delete'), 'trash', 'bg-red-600', deleteNow)}
          {button('left', archive === 'unarchive' ? t('Inbox') : t('Archive'), 'archive', 'bg-neutral-500', archiveNow)}
        </div>
        <div
          ref={content}
          // Opaque, over the buttons, in the list's own color (MessagesPage).
          // A finger held on it, or slow, is still a swipe: iOS would lift the link out or offer to open it.
          className="relative select-none bg-surface dark:bg-page md:bg-surface-2 md:dark:bg-page [-webkit-touch-callout:none] [&_a]:[-webkit-user-drag:none]"
          // An open row closes on a tap instead of opening the conversation.
          onClickCapture={(e) => {
            if (!open) return;
            e.preventDefault();
            e.stopPropagation();
            onOpen(null);
          }}
        >
          {children}
          <button
            ref={more}
            type="button"
            aria-haspopup="menu"
            aria-expanded={menuAt !== null}
            aria-label={t('Actions for {name}', { name })}
            onClick={() => {
              const at = more.current!.getBoundingClientRect();
              setMenuAt({ x: at.right, y: at.bottom + 4 });
            }}
            className={`absolute right-2 top-2 flex w-12 justify-center rounded-md bg-surface py-1 text-muted shadow-sm hover:text-label focus-visible:opacity-100 [@media(hover:hover)]:group-hover/row:opacity-100 ${menuAt ? 'opacity-100' : 'opacity-0 [@media(hover:none)]:pointer-events-none'}`}
          >
            <UiIcon name="more" className="h-4 w-4" />
          </button>
        </div>
      </div>
      {menuAt && (
        <RowMenu
          at={menuAt}
          label={t('Actions for {name}', { name })}
          onClose={(refocus) => {
            setMenuAt(null);
            if (refocus) more.current?.focus();
          }}
          items={[
            { label: read === 'read' ? t('Mark as read') : t('Mark as unread'), icon: 'mailUnread', onClick: () => run(read) },
            { label: c.starred ? t('Unstar') : t('Star'), icon: 'star', onClick: () => run(star) },
            { label: archive === 'unarchive' ? t('Move to inbox') : t('Archive'), icon: 'archive', onClick: archiveNow },
            { label: t('Delete'), icon: 'trash', onClick: deleteNow },
          ]}
        />
      )}
    </>
  );
}
