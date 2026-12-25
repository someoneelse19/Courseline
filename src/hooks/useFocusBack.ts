import { useEffect, useRef } from 'react';

// A box is disabled while its text is being sent, which takes the focus from it. This gives it back once Canvas has
// answered, sent or not, so the next message can be written at once.
//
// Not when the person has gone on to something else meanwhile: pressed or focused anything outside the box's form (or
// dialog), or gone to another page.
//
// With a touch screen, only after a send made by key (lib/sendKey.ts: a real keyboard). After a tap on Send it would
// open a keyboard that was closed, or make one that is closing open again, and what an iPhone does then can only be
// seen on one (docs/subsystems/phones.md).

const touch = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

/**
 * `find`: the box, looked up as the sending starts. `next`: when the box is gone by the end (its dialog closed), what to
 * focus in its place. Set the ref it returns to whether the send is made by key, before each send.
 */
export function useFocusBack(sending: boolean, find: () => HTMLElement | null | undefined, next?: () => HTMLElement | null | undefined): { current: boolean } {
  const byKey = useRef(false);
  const latest = useRef({ find, next });
  latest.current = { find, next };
  useEffect(() => {
    const box = sending ? latest.current.find() : null;
    if (!box) return;
    const place = window.location.href;
    const from = document.activeElement;
    const area = box.closest('form, [role=dialog]') ?? box;
    let left = false;
    // Once the area is gone, the focus is only being put back by the dialog that closed.
    const look = (e: Event) => {
      if (area.isConnected && !area.contains(e.target as Node)) left = true;
    };
    document.addEventListener('pointerdown', look, true);
    document.addEventListener('focusin', look, true);
    return () => {
      document.removeEventListener('pointerdown', look, true);
      document.removeEventListener('focusin', look, true);
      if (left || window.location.href !== place || (touch() && !byKey.current)) return;
      if (!box.isConnected) return latest.current.next?.()?.focus({ preventScroll: true });
      // Still where it was, or nowhere in particular (the page, the dialog around it).
      const now = document.activeElement;
      if (!now || now === from || now.contains(box)) box.focus({ preventScroll: true });
    };
  }, [sending]);
  return byKey;
}
