import { useMemo, useRef, type ReactNode, type RefObject } from 'react';
import { useBubbleSwipe } from '../hooks/useBubbleSwipe';
import { t } from '../i18n';
import { UiIcon } from './icons';
import { dayHeading, timeOf, type DayGroup, type QuotedMessage, type Threaded } from '../lib/messages';
import { buttonClass } from './ui';

// A thread of bubbles, like a texting app: days as headings, runs by one person together, the student's own on the
// right. Messages and the replies to announcements and discussions are both drawn with it.
// Swipes, as in Apple's Messages (hooks/useBubbleSwipe.ts: a finger, or two on a trackpad): the thread swiped left
// shows the time of every message, the student's own bubbles moving aside for it; a bubble swiped right answers it
// (`onReply`). The Reply control beside each bubble does the same without a swipe. The data- names are what it moves.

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

/** The "Reply" control beside a bubble (ChatBubbles' `action`): only its arrow on a phone, where the word takes the bubble's room. */
export function ReplyAction({ name, onClick }: { name: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label={t('Reply to {name}', { name })} className={`${buttonClass('ghost', 'xs')} pointer-coarse:min-h-9 pointer-coarse:min-w-9`}>
      <UiIcon name="reply" className="h-4 w-4 md:hidden" />
      <span className="max-md:hidden">{t('Reply')}</span>
    </button>
  );
}

/**
 * `nameOf` gives the name above a run by someone else (nothing when empty: a conversation between two people).
 * `isNew` puts the unread dot beside a bubble. `action`: a control beside a bubble,
 * shown while the pointer is on it (always on a touch screen). `children` draws what is in a bubble. `onPanel`: the thread is on a gray panel, so the bubbles are white.
 * `onPage`: in dark mode the thread is on the black page, where the usual fill would be as dark as a file card in the bubble.
 * `onReply`: a bubble swiped right answers it, the student's own too. `swipeArea`: the element that takes the swipes, so one started between
 * or beside the bubbles counts too (the thread's scroll area; the bubbles themselves without it).
 */
export function ChatBubbles<M extends Threaded>({
  days,
  nameOf,
  isNew,
  action,
  onPanel,
  onPage,
  onReply,
  swipeArea,
  children,
}: {
  days: DayGroup<M>[];
  nameOf: (message: M) => string | null | undefined;
  isNew?: (message: M) => boolean;
  action?: (message: M) => ReactNode;
  onPanel?: boolean;
  onPage?: boolean;
  onReply?: (message: M) => void;
  swipeArea?: RefObject<HTMLElement | null>;
  children: (message: M, mine: boolean) => ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const byId = useMemo(() => new Map(days.flatMap((d) => d.bubbles.map((b) => [String(b.message.id), b.message] as const))), [days]);
  useBubbleSwipe(
    swipeArea ?? box,
    onReply
      ? (id) => {
          const message = byId.get(id);
          if (message) onReply(message);
        }
      : null,
  );

  return (
    // contents: the days stay the parent's own children for its spacing; the swipe listens here all the same.
    <div ref={box} className="contents">
      {days.map((d) => (
    <div key={d.day} className="touch-pan-y space-y-1">
      <p className="py-2 text-center text-xs font-medium text-muted">{dayHeading(d.day)}</p>
      {d.bubbles.map(({ message: m, mine, first, last }) => {
        const name = !mine && first ? nameOf(m) : null;
        return (
          <div key={String(m.id)} data-message={m.id} data-mine={mine || undefined} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
            {name && <span className="mb-0.5 px-3 text-xs text-muted">{name}</span>}
            {/* relative: it holds the hidden "New" (positioned), which would otherwise stretch the page outside its scroll area. */}
            <div className="relative w-full">
            {/* Behind the bubble: its time at the right edge, shown as the thread is swiped left, and the arrow that says a swipe right answers it. */}
            <span data-time aria-hidden className="pointer-events-none absolute right-0 top-1/2 -translate-y-1/2 text-[11px] text-muted opacity-0">
              {timeOf(m.created_at)}
            </span>
            {onReply && (
              <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center">
                <span data-arrow aria-hidden className="flex h-7 w-7 items-center justify-center rounded-full bg-fill text-muted opacity-0 data-armed:bg-accent-600 data-armed:text-white">
                  <UiIcon name="reply" className="h-4 w-4" />
                </span>
              </span>
            )}
            <div data-slide className={`group/bubble relative flex w-full touch-pan-y items-center gap-2 ${mine ? 'flex-row-reverse' : ''}`}>
              <div
                className={`min-w-0 max-w-[80%] break-words rounded-2xl px-3.5 py-2 text-sm ${
                  mine ? 'bubble-mine bg-accent-600 text-white' : `${onPanel ? 'bg-surface' : 'bg-fill'} ${onPage ? 'dark:bg-surface-2' : ''} text-label`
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
                <span data-action className="opacity-0 transition-opacity focus-within:opacity-100 group-hover/bubble:opacity-100 [@media(hover:none)]:opacity-100">{action(m)}</span>
              )}
            </div>
            </div>
            {last && <span data-still className="mt-0.5 px-2 text-[11px] text-muted">{timeOf(m.created_at)}</span>}
          </div>
        );
      })}
    </div>
      ))}
    </div>
  );
}
