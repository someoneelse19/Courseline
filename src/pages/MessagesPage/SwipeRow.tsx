// A conversation in the list that swipes like a row in Apple's Messages (useSwipe: a finger, or two on a trackpad).
// Swiped right: Read / Unread and Star behind it, and a long swipe right changes read at once. Swiped left: Archive
// and Delete (Delete asks once more). One row is open at a time; a tap on an open row closes it. Token only: without
// one the row is a plain link, and the thread's own buttons do the same things for keyboard and mouse.
import { useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import type { Conversation } from '../../api/types';
import { UiIcon } from '../../components/icons';
import { rubberBand, useSwipe } from '../../hooks/useSwipe';
import type { ConversationAction } from '../../lib/messages';
import { t } from '../../i18n';
import { useConversationAction } from './mailActions';

export type RowSide = 'left' | 'right';

/** One action button's width, in px; two sit on each side. */
const ACTION = 76;
const OPEN = ACTION * 2;
/** A swipe right this far does the first action (read / unread) without stopping. */
const FULL = OPEN + 90;

/**
 * Where a row settles when the swipe ends at `x` (its offset in px): `full` does the right side's first action, a side
 * stays open, null closes it.
 */
export function rowSwipeEnd(x: number): 'full' | RowSide | null {
  if (x >= FULL) return 'full';
  if (x > OPEN / 2) return 'right';
  if (x < -OPEN / 2) return 'left';
  return null;
}

export function SwipeRow({
  conversation: c,
  active,
  open,
  onOpen,
  enabled,
  children,
}: {
  conversation: Conversation;
  /** It is the conversation shown in the thread pane (leaving it is then the way back to the list). */
  active: boolean;
  open: RowSide | null;
  onOpen: (side: RowSide | null) => void;
  enabled: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const act = useConversationAction();
  const navigate = useNavigate();
  const [drag, setDrag] = useState<number | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const rest = open === 'right' ? OPEN : open === 'left' ? -OPEN : 0;
  const x = drag ?? rest;
  const unread = c.workflow_state === 'unread';
  const archived = c.workflow_state === 'archived';

  const run = (action: ConversationAction) => {
    onOpen(null);
    setConfirmDelete(false);
    if (active && (action === 'archive' || action === 'unarchive' || action === 'delete' || action === 'unread')) navigate('/messages');
    // The lists show the change at once and reload either way; a refusal shows there.
    act(c, action).catch(() => {});
  };

  useSwipe(
    ref,
    {
      onStart: () => setConfirmDelete(false),
      onMove: (dx) => setDrag(rubberBand(rest + dx, FULL + 30)),
      onEnd: (dx) => {
        setDrag(null);
        const end = rowSwipeEnd(rubberBand(rest + dx, FULL + 30));
        if (end === 'full') run(unread ? 'read' : 'unread');
        else onOpen(end);
      },
    },
    enabled,
  );

  if (!enabled) return <>{children}</>;
  const button = (label: string, icon: Parameters<typeof UiIcon>[0]['name'], tone: string, onClick: () => void) => (
    <button
      type="button"
      tabIndex={open ? 0 : -1}
      onClick={onClick}
      className={`flex h-full flex-col items-center justify-center gap-1 text-[11px] font-medium text-white ${tone}`}
      style={{ width: ACTION }}
    >
      <UiIcon name={icon} className={`h-5 w-5 ${icon === 'star' ? 'fill-current' : ''}`} />
      {label}
    </button>
  );

  return (
    <div ref={ref} className="relative touch-pan-y overflow-hidden">
      {/* Behind the row: what a swipe right shows (left edge), and a swipe left (right edge). */}
      <div aria-hidden={open !== 'right'} className="absolute inset-y-0 left-0 flex" style={{ visibility: x > 0 ? 'visible' : 'hidden' }}>
        {button(unread ? t('Read') : t('Unread'), 'mailUnread', 'bg-accent-600', () => run(unread ? 'read' : 'unread'))}
        {button(c.starred ? t('Unstar') : t('Star'), 'star', 'bg-amber-500', () => run(c.starred ? 'unstar' : 'star'))}
      </div>
      <div aria-hidden={open !== 'left'} className="absolute inset-y-0 right-0 flex" style={{ visibility: x < 0 ? 'visible' : 'hidden' }}>
        {button(archived ? t('Inbox') : t('Archive'), 'archive', 'bg-neutral-500', () => run(archived ? 'unarchive' : 'archive'))}
        {button(confirmDelete ? t('Delete?') : t('Delete'), 'trash', 'bg-red-600', () => (confirmDelete ? run('delete') : setConfirmDelete(true)))}
      </div>
      <div
        className={`relative bg-surface-2 ${drag === null ? 'transition-transform duration-200 ease-out' : ''}`}
        style={{ transform: x ? `translateX(${x}px)` : undefined }}
        // An open row closes on a tap instead of opening the conversation.
        onClickCapture={(e) => {
          if (!open) return;
          e.preventDefault();
          e.stopPropagation();
          onOpen(null);
        }}
      >
        {children}
      </div>
    </div>
  );
}
