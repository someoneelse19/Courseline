import type { ReactNode } from 'react';
import { SWIPE, type RowSide } from '../lib/swipeMotion';

/**
 * One button behind a row that swipes (hooks/useRowSwipe.ts), two to a side: the one nearer the middle first, then the
 * one at the edge. It is as wide as the row, which covers what is not uncovered yet; the hook moves it.
 */
export function SwipeButton({ side, open, icon, tone, onClick, children }: { side: RowSide; open: RowSide | null; icon: ReactNode; tone: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      tabIndex={open === side ? 0 : -1}
      onClick={onClick}
      className={`absolute inset-y-0 w-full text-[11px] font-medium text-white ${side === 'left' ? 'left-0 text-left' : 'right-0 text-right'} ${tone}`}
      // Beside the row until it is first painted.
      style={{ transform: `translateX(${side === 'left' ? 100 : -100}%)` }}
    >
      <span className="inline-flex h-full flex-col items-center justify-center gap-1 text-center align-top" style={{ width: SWIPE.button }}>
        {icon}
        {children}
      </span>
    </button>
  );
}
