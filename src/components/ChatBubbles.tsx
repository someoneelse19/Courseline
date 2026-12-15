import type { ReactNode } from 'react';
import { t } from '../i18n';
import { dayHeading, timeOf, type DayGroup, type QuotedMessage, type Threaded } from '../lib/messages';
import { buttonClass } from './ui';

// A thread of bubbles, like a texting app: days as headings, runs by one person together, the student's own on the
// right. Messages and the replies to announcements and discussions are both drawn with it.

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
 */
export function ChatBubbles<M extends Threaded>({
  days,
  nameOf,
  isNew,
  action,
  onPanel,
  children,
}: {
  days: DayGroup<M>[];
  nameOf: (message: M) => string | null | undefined;
  isNew?: (message: M) => boolean;
  action?: (message: M) => ReactNode;
  onPanel?: boolean;
  children: (message: M, mine: boolean) => ReactNode;
}) {
  return days.map((d) => (
    <div key={d.day} className="space-y-1">
      <p className="py-2 text-center text-xs font-medium text-muted">{dayHeading(d.day)}</p>
      {d.bubbles.map(({ message: m, mine, first, last }) => {
        const name = !mine && first ? nameOf(m) : null;
        return (
          <div key={String(m.id)} data-message={m.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
            {name && <span className="mb-0.5 px-3 text-xs text-muted">{name}</span>}
            {/* relative: it holds the hidden "New" (positioned), which would otherwise stretch the page outside its scroll area. */}
            <div className={`group/bubble relative flex w-full items-center gap-2 ${mine ? 'flex-row-reverse' : ''}`}>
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
  ));
}
