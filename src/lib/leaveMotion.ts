// Dialogs and menus leave with motion as they came (index.css: `animate-dialog`, `animate-menu`). React takes them out of
// the page at once, so that nothing waits: not the tap, the focus or the keyboard. What fades is then only the picture:
// the same elements put back for a moment, out of reach of everything, until they have faded.
import { useLayoutEffect, type RefObject } from 'react';

type Kind = 'dialog' | 'menu' | 'sheet';

/** Reloads or goes silent when it is put back, so there is nothing to fade. */
const NOT_PUT_BACK = 'iframe, video, audio, embed, object';

/** How long `kind` moves, in ms, as index.css says it: 0 with reduced motion. */
function lasts(kind: Kind): number {
  const value = getComputedStyle(document.documentElement).getPropertyValue(kind === 'menu' ? '--motion-menu' : '--motion-dialog').trim();
  return (parseFloat(value) || 0) * (value.endsWith('ms') ? 1 : 1000);
}

/**
 * The element in `ref` fades away when its component goes: a `dialog` sinks a little, a `menu` shrinks to its button, and a
 * `sheet` slides down from where it is, which is where the finger let go when it was pulled. */
export function useLeaveMotion(ref: RefObject<HTMLElement | null>, kind: Kind) {
  useLayoutEffect(() => {
    const el = ref.current;
    return () => {
      if (el) leave(el, kind);
    };
  }, [ref, kind]);
}

function leave(el: HTMLElement, kind: Kind) {
  const { parentNode: parent, nextSibling: next } = el;
  if (!parent || !el.animate || !el.getClientRects().length || el.querySelector(NOT_PUT_BACK)) return;
  const duration = lasts(kind);
  if (!duration) return;
  // Taking an element out loses how far it is scrolled, and the rich text editor takes its text with it.
  const scrolled = [el, ...el.querySelectorAll('*')].filter((e) => e.scrollTop || e.scrollLeft).map((e) => [e, e.scrollTop, e.scrollLeft] as const);
  // From where it is now, which may be halfway through opening.
  const inner = el.firstElementChild;
  const { opacity, scale } = getComputedStyle(el);
  const from = inner && { translate: getComputedStyle(inner).translate, transform: getComputedStyle(inner).transform };
  const texts = [...el.querySelectorAll('.ProseMirror')].map((e) => [e.parentElement!, e.cloneNode(true)] as const);
  // Once React has taken it out, and before the next frame is drawn.
  queueMicrotask(() => {
    if (el.isConnected || !parent.isConnected) return; // only a second run of the effects (StrictMode), or all of it is gone
    el.inert = true;
    el.setAttribute('aria-hidden', 'true');
    for (const e of [el, ...el.querySelectorAll('[id], [role], [aria-label]')]) for (const name of ['id', 'role', 'aria-label']) e.removeAttribute(name);
    el.style.pointerEvents = 'none';
    el.dataset.leaving = ''; // or it would come in again, as it is put back (index.css)
    for (const [box, text] of texts) if (!box.querySelector('.ProseMirror')) box.append(text);
    parent.insertBefore(el, next?.parentNode === parent ? next : null);
    for (const [e, top, left] of scrolled) [e.scrollTop, e.scrollLeft] = [top, left];
    const how = { duration, easing: getComputedStyle(document.documentElement).getPropertyValue('--motion-ease').trim() || 'ease-out', fill: 'forwards' } as const;
    // A sheet stays solid as it slides: only the dimming behind it fades.
    const to = { menu: [{ opacity, scale }, { opacity: 0, scale: 0.95 }], dialog: [{ opacity }, { opacity: 0 }], sheet: { backgroundColor: 'transparent' } }[kind];
    const fading = el.animate(to, how);
    if (kind !== 'menu' && from) inner.animate([from, { translate: kind === 'sheet' ? '0 100%' : '0 0.5rem', transform: 'none' }], how);
    fading.onfinish = fading.oncancel = () => el.remove();
  });
}
