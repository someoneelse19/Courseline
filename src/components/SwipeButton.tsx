import type { ReactNode } from 'react';
import { SWIPE, type RowSide } from '../lib/swipeMotion';

/**
 * One round button beside a row that swipes (hooks/useRowSwipe.ts), two to a side: the one nearer the middle first, then
 * the one at the edge. The hook moves, grows and stretches it.
 */
export function SwipeButton({ side, open, icon, label, tone, onClick }: { side: RowSide; open: RowSide | null; icon: ReactNode; label: string; tone: string; onClick: () => void }) {
  return (
    <button
      type="button"
      tabIndex={open === side ? 0 : -1}
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`absolute top-1/2 z-10 flex items-center justify-center rounded-full text-white ${side === 'left' ? 'right-0' : 'left-0'} ${tone}`}
      // Not there until the row is first painted.
      style={{ width: SWIPE.button, height: SWIPE.button, marginTop: -SWIPE.button / 2, transform: 'scale(0)' }}
    >
      <span>{icon}</span>
    </button>
  );
}
