// While the keyboard is up, iOS lets a finger drag the visible part of the page around (the visual viewport), and the
// app's frame goes with it: on an iPhone screen recording (iOS 27, a conversation with one message) a drag moved the
// whole frame up to 100 px down, black above the header and the message box under the keyboard, and it sprang back
// when let go. `touch-action: none` on the frame stops at the nearest scroll area, and a scroll area with nothing left
// to scroll that way hands the drag on to the page; `overscroll-behavior` does not stop it there. So a one-finger drag
// is cancelled unless something under the finger can still scroll that way (chat web apps do the same). A finger on
// a field or anything editable is left alone: it may be moving the caret or a selection handle, or scrolling a long
// draft.

const SCROLLS = /^(auto|scroll)$/;

/** Whether `target` is in a field or editable text (an input, a textarea, the Tiptap editor). */
export function inEditable(target: Element | null): boolean {
  const el = target instanceof HTMLElement ? target : target?.parentElement;
  return !!el && (el.isContentEditable || !!el.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])'));
}

/** Whether a finger moving by `dx`, `dy` px (+ is right and down) on `target` scrolls something inside the page. */
export function scrollsUnder(target: Element | null, dx: number, dy: number): boolean {
  const sideways = Math.abs(dx) > Math.abs(dy);
  for (let el = target; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
    const style = getComputedStyle(el);
    if (sideways) {
      if (!SCROLLS.test(style.overflowX)) continue;
      const end = el.scrollWidth - el.clientWidth;
      if (end > 1 && (dx > 0 ? el.scrollLeft > 0 : el.scrollLeft < end - 1)) return true;
    } else {
      if (!SCROLLS.test(style.overflowY)) continue;
      const end = el.scrollHeight - el.clientHeight;
      // A finger moving down shows what is above.
      if (end > 1 && (dy > 0 ? el.scrollTop > 0 : el.scrollTop < end - 1)) return true;
    }
  }
  return false;
}

/** Holds the page still under the finger until the returned function is called. */
export function holdPage(): () => void {
  let from: { x: number; y: number } | null = null;
  /** Decided on the gesture's first move, then kept: iOS sticks to what it chose then too. */
  let hold: boolean | null = null;
  const start = (e: TouchEvent) => {
    const touch = e.touches.length === 1 ? e.touches[0] : undefined;
    from = touch ? { x: touch.clientX, y: touch.clientY } : null;
    hold = null;
  };
  const move = (e: TouchEvent) => {
    // Two fingers are a pinch: the page's own handlers and iOS keep those.
    if (!from || e.touches.length !== 1) return;
    const touch = e.touches[0];
    const target = e.target as Element | null;
    hold ??= !inEditable(target) && !scrollsUnder(target, touch.clientX - from.x, touch.clientY - from.y);
    if (hold && e.cancelable) e.preventDefault();
  };
  document.addEventListener('touchstart', start, { passive: true, capture: true });
  document.addEventListener('touchmove', move, { passive: false, capture: true });
  return () => {
    document.removeEventListener('touchstart', start, { capture: true });
    document.removeEventListener('touchmove', move, { capture: true });
  };
}
