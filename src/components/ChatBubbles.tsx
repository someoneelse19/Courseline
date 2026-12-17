import { useMemo, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { rubberBand, useSwipe } from '../hooks/useSwipe';
import { t } from '../i18n';
import { UiIcon } from './icons';
import { dayHeading, timeOf, type DayGroup, type QuotedMessage, type Threaded } from '../lib/messages';
import { buttonClass } from './ui';

// A thread of bubbles, like a texting app: days as headings, runs by one person together, the student's own on the
// right. Messages and the replies to announcements and discussions are both drawn with it.
// Swipes, as in Apple's Messages (hooks/useSwipe.ts: a finger, or two on a trackpad): the thread swiped left shows
// the time of every message, the student's own bubbles moving aside for it; a bubble swiped right answers it
// (`onReply`). The Reply control beside each bubble does the same without a swipe.

/** How far the student's own bubbles move aside for the times, and how far a bubble goes right to answer it, in px. */
const TIMES = 64;
const REPLY = 56;

/** What a message answers, on top of its text. `quoted` null: that message was deleted. */
export function Quote({ quoted, mine = false }: { quoted: QuotedMessage | null; mine?: boolean }) {
  return (
    <div className={`mb-1.5 border-l-2 pl-2 text-xs ${mine ? 'border-white/60 text-white/85' : 'border-accent-500 text-muted'}`}>
      {quoted ? (
        <>
          <p className="font-medium">{quoted.name}</p>
          <p className="line-clamp-2">{quoted.text}</p>
        </>
      ) : (
        <p>{t('Deleted reply')}</p>
      )}
    </div>
  );
}

/** The "Reply" control beside a bubble (ChatBubbles' `action`). */
export function ReplyAction({ name, onClick }: { name: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label={t('Reply to {name}', { name })} className={buttonClass('ghost', 'xs')}>
      {t('Reply')}
    </button>
  );
}

/**
 * `nameOf` gives the name above a run by someone else (nothing when empty: a conversation between two people).
 * `isNew` puts the unread dot beside a bubble. `action`: a control beside a bubble,
 * shown while the pointer is on it (always on a touch screen). `children` draws what is in a bubble. `onPanel`: the thread is on a gray panel, so the bubbles are white.
 * `onReply`: a bubble swiped right answers it. `swipeArea`: the element that takes the swipes, so one started between
 * or beside the bubbles counts too (the thread's scroll area; the bubbles themselves without it).
 */
export function ChatBubbles<M extends Threaded>({
  days,
  nameOf,
  isNew,
  action,
  onPanel,
  onReply,
  swipeArea,
  children,
}: {
  days: DayGroup<M>[];
  nameOf: (message: M) => string | null | undefined;
  isNew?: (message: M) => boolean;
  action?: (message: M) => ReactNode;
  onPanel?: boolean;
  onReply?: (message: M) => void;
  swipeArea?: RefObject<HTMLElement | null>;
  children: (message: M, mine: boolean) => ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [times, setTimes] = useState(0); // 0 to -TIMES: the thread swiped left
  const [reply, setReply] = useState<{ id: string; dx: number } | null>(null); // one bubble swiped right
  const [dragging, setDragging] = useState(false);
  const started = useRef<string | null>(null);
  const byId = useMemo(() => new Map(days.flatMap((d) => d.bubbles.map((b) => [String(b.message.id), b] as const))), [days]);
  useSwipe(swipeArea ?? box, {
    onStart: (target) => {
      started.current = (target as Element | null)?.closest?.('[data-message]')?.getAttribute('data-message') ?? null;
      setDragging(true);
    },
    onMove: (dx) => {
      setTimes(dx < 0 ? rubberBand(dx, TIMES) : 0);
      const on = started.current ? byId.get(started.current) : undefined;
      setReply(dx > 0 && onReply && on && !on.mine ? { id: started.current!, dx: rubberBand(dx, REPLY + 16) } : null);
    },
    onEnd: (dx) => {
      setDragging(false);
      setTimes(0);
      setReply(null);
      const on = started.current ? byId.get(started.current) : undefined;
      if (dx >= REPLY && on && !on.mine && onReply) onReply(on.message);
    },
  });
  const slide = dragging ? '' : 'transition-transform duration-200 ease-out';

  return (
    // contents: the days stay the parent's own children for its spacing; the swipe listens here all the same.
    <div ref={box} className="contents" style={{ '--times': `${times}px` } as CSSProperties}>
      {days.map((d) => (
    <div key={d.day} className="touch-pan-y space-y-1">
      <p className="py-2 text-center text-xs font-medium text-muted">{dayHeading(d.day)}</p>
      {d.bubbles.map(({ message: m, mine, first, last }) => {
        const name = !mine && first ? nameOf(m) : null;
        // Only someone else's bubble swipes right to answer (the student's own sit at the right edge).
        const swipedRight = reply?.id === String(m.id) ? reply.dx : 0;
        return (
          <div key={String(m.id)} data-message={m.id} className={`relative flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
            {/* Its time, at the right edge, shown as the thread is swiped left. */}
            <span aria-hidden className="pointer-events-none absolute bottom-2 right-0 text-[11px] text-muted" style={{ opacity: Math.min(1, -times / TIMES) }}>
              {timeOf(m.created_at)}
            </span>
            {swipedRight > 0 && (
              <span aria-hidden className="absolute bottom-2 left-0 flex h-6 w-6 items-center justify-center rounded-full bg-fill text-muted" style={{ opacity: Math.min(1, swipedRight / REPLY) }}>
                <UiIcon name="reply" className="h-3.5 w-3.5" />
              </span>
            )}
            {name && <span className="mb-0.5 px-3 text-xs text-muted">{name}</span>}
            {/* relative: it holds the hidden "New" (positioned), which would otherwise stretch the page outside its scroll area. */}
            <div
              className={`group/bubble relative flex w-full touch-pan-y items-center gap-2 ${mine ? 'flex-row-reverse' : ''} ${slide}`}
              style={{ transform: mine ? 'translateX(var(--times))' : swipedRight ? `translateX(${swipedRight}px)` : undefined }}
            >

              <div
                className={`min-w-0 max-w-[80%] break-words rounded-2xl px-3.5 py-2 text-sm ${
                  mine ? 'bubble-mine bg-accent-600 text-white' : `${onPanel ? 'bg-surface' : 'bg-fill'} text-label`
                } ${mine ? (last ? 'rounded-br-md' : '') : last ? 'rounded-bl-md' : ''}`}
              >
                {children(m, mine)}
              </div>
              {isNew?.(m) && (
                <>
                  <span aria-hidden title={t('New')} className="h-2 w-2 shrink-0 rounded-full bg-accent-600 dark:bg-accent-400" />
                  <span className="sr-only">{t('New')}</span>
                </>
              )}
              {action && (
                <span className="opacity-0 transition-opacity focus-within:opacity-100 group-hover/bubble:opacity-100 [@media(hover:none)]:opacity-100">{action(m)}</span>
              )}
            </div>
            {last && <span className="mt-0.5 px-2 text-[11px] text-muted">{timeOf(m.created_at)}</span>}
          </div>
        );
      })}
    </div>
      ))}
    </div>
  );
}
