import { useCallback, useLayoutEffect, useState } from 'react';
import { NO_KEYBOARD } from '../lib/quietFocus';

// The reply box at the end of a card (components/TopicReplies.tsx), in the page's scroll area (`main`).
//
// A card that fits between the course's tabs and the bottom of what is visible needs no stuck box: the box is simply
// its end, wherever that is on the page. A taller one has the box stuck to the bottom of the screen (`sticky`), over
// the replies that scroll under it. Which of the two it is, is the box's `bottom`: far below the screen, or 0.
//
// What makes the room smaller is mostly the keyboard. It is decided on the room there will be once the keyboard has
// opened or closed (lib/viewport.ts), not on each frame's, so the box changes over once and in step with the keyboard.
// As the keyboard opens for the box, the page scrolls with it, frame by frame:
// - a card that fits comes whole into view, its heading under the tabs and its end over the keyboard;
// - a taller one keeps in view what is being read: it only goes up while its heading is still under the tabs, or to
//   keep its end in view if it was.
// What scrolls a field above the keyboard elsewhere (`rideUp` in lib/quietFocus.ts) leaves this box alone, as it has `RIDES`.
//
// All of it happens in a ResizeObserver: after the page is laid out and before it is painted, so no frame shows it halfway.

/** `bottom` of a box that is never stuck, in px. */
const LOOSE = '-99999px';
/** How long the box takes from stuck to its place or back without a keyboard moving, and until any such move is over. */
const MOVE = '200ms ease-out';
const MOVED = 400;

const px = (value: string) => parseFloat(value) || 0;

/** Where things are, in px from the top of the window. */
interface Room {
  /** Under the course's header, when it stays at the top. */
  top: number;
  /** The lowest the box goes: the end of `main`, less its padding. */
  edge: number;
  /** The same once the keyboard rests. */
  finalEdge: number;
  /** How much shorter the app's frame still gets (taller: less than 0). */
  left: number;
  shell: number;
}

/**
 * Keeps the box in its place; `ref` goes on it. It is a `sticky bottom-0` child of the card's <section>, at its end.
 * `showCard` brings a card that fits whole into view, and says whether it fits.
 */
export function useCardBox(): { ref: (el: HTMLElement | null) => void; showCard: () => boolean } {
  const [box, ref] = useState<HTMLElement | null>(null);

  const showCard = useCallback(() => {
    const parts = box && partsOf(box);
    if (!parts) return false;
    const room = roomIn(parts, null);
    const by = needed(parts.card, room, false);
    const fits = fitsIn(parts.card, room);
    if (fits && by) parts.main.scrollBy({ top: by, behavior: 'smooth' });
    return fits;
  }, [box]);

  useLayoutEffect(() => {
    const parts = box && partsOf(box);
    if (!parts || typeof ResizeObserver === 'undefined') return;
    const { main, card } = parts;
    const root = document.documentElement;
    /** The frame with no keyboard, to know how tall it gets as one closes. */
    let rest: Rest | null = null;
    let stuck: boolean | null = null;
    let was: { edge: number; shell: number; width: number; card: number } | null = null;
    /** As the keyboard started to open: how much shorter the frame would get, and how far the page has to scroll. */
    let start: { left: number; need: number; atEnd: boolean } | null = null;
    let moved: ReturnType<typeof setTimeout> | undefined;

    const moving = () => root.hasAttribute('data-viewport-moving');
    const keyboard = () => root.hasAttribute('data-keyboard');
    const typing = () => box.contains(document.activeElement);
    const end = () => card.getBoundingClientRect().bottom;
    const scroll = (by: number) => {
      if (Math.abs(by) > 0.5) main.scrollTop += by;
    };

    /** The box goes from `from` px under the edge to `to`, in step with the keyboard if one is moving, then has `then`. */
    const slide = (from: number, to: number, then: string) => {
      clearTimeout(moved);
      box.style.transition = 'none';
      box.style.bottom = `${-from}px`;
      if (from !== to && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        void box.offsetHeight; // starts there
        box.style.transition = `bottom var(--slide, ${MOVE})`;
      }
      box.style.bottom = `${-to}px`;
      moved = setTimeout(() => {
        box.style.transition = '';
        box.style.bottom = then;
      }, MOVED);
    };

    const place = () => {
      const width = window.innerWidth;
      if (!moving() && !keyboard()) rest = { width, shell: parts.shell.offsetHeight, safe: safeBottom() };
      const room = roomIn(parts, rest);
      const fits = fitsIn(card, room);
      const height = card.offsetHeight;

      if (was && typing() && (room.shell < was.shell - 0.5 || width !== was.width)) {
        // The keyboard opens (or the phone turns, or the window gets shorter): as much of the way as the frame has gone.
        const atEnd: boolean = start?.atEnd ?? end() <= was.edge + 1;
        const need = needed(card, room, atEnd);
        start ??= { left: was.shell - room.shell + room.left, need, atEnd };
        const part = start.left > 0 && width === was.width ? Math.max(0, Math.min(1, room.left / start.left)) : 0;
        scroll(need - start.need * part);
      } else if (was && height > was.card && typing()) {
        // Another line, a quote, a file, or a reply that came in: an end that was in view stays there, not covered.
        if (end() - (height - was.card) <= was.edge + 1) scroll(Math.max(0, end() - room.edge));
        else if (keyboard() && box.getBoundingClientRect().bottom > room.edge + 1) scroll(needed(card, room, false));
      }
      if (room.left <= 0) start = null;

      // No further under the edge than out of sight.
      const under = (edge: number) => Math.max(0, Math.min(end() - edge, box.offsetHeight + main.getBoundingClientRect().bottom - room.edge));
      if (stuck === null) box.style.bottom = fits ? LOOSE : '0px';
      else if (stuck && fits) slide(0, under(room.finalEdge), LOOSE);
      else if (!stuck && !fits) slide(under(room.edge), 0, '0px');
      stuck = !fits;
      was = { edge: room.edge, shell: room.shell, width, card: height };
    };

    place();
    const watch = new ResizeObserver(place);
    for (const el of [main, card, parts.header]) if (el) watch.observe(el);
    // Focused with nothing changing size: the keyboard is already up for another field, or there is none (a computer).
    // Then a box out of sight, as after "Reply" on a message, comes into view with its card; in a card too tall it is stuck, so in sight.
    let waiting: ReturnType<typeof setTimeout> | undefined;
    const reveal = () => {
      if (moving() || !typing()) return;
      const room = roomIn(parts, null);
      const at = box.getBoundingClientRect();
      if (!keyboard() && (!fitsIn(card, room) || (at.top >= room.top && at.bottom <= room.edge + 1))) return;
      const by = needed(card, room, false);
      if (by) main.scrollBy({ top: by, behavior: 'smooth' });
    };
    const focused = () => {
      clearTimeout(waiting);
      if (keyboard()) reveal();
      else waiting = setTimeout(reveal, matchMedia('(pointer: coarse)').matches ? NO_KEYBOARD : 0); // a keyboard may be coming, and brings it up
    };
    box.addEventListener('focusin', focused);
    return () => {
      watch.disconnect();
      clearTimeout(moved);
      clearTimeout(waiting);
      box.removeEventListener('focusin', focused);
    };
  }, [box]);

  return { ref, showCard };
}

const fitsIn = (card: HTMLElement, room: Room) => card.offsetHeight <= room.finalEdge - room.top;

/**
 * How far the page has to scroll (+ is down) for a card that fits to be whole in view. For a taller one, for its heading
 * to go up as far as it can without leaving: what was being read is still there. With `toEnd`, for its end to be in view.
 */
function needed(card: HTMLElement, room: Room, toEnd: boolean): number {
  const at = card.getBoundingClientRect();
  const fits = fitsIn(card, room);
  const past = at.bottom - room.finalEdge;
  const above = at.top - room.top;
  if (past > 0) return toEnd && !fits ? past : Math.max(0, Math.min(past, above));
  return fits ? Math.min(0, above) : 0;
}

interface Parts {
  main: HTMLElement;
  card: HTMLElement;
  shell: HTMLElement;
  header: HTMLElement | null;
}
function partsOf(box: HTMLElement): Parts | null {
  const main = box.closest<HTMLElement>('main');
  const card = box.closest<HTMLElement>('section');
  return main && card && { main, card, shell: main.closest<HTMLElement>('.app-shell') ?? main, header: main.querySelector<HTMLElement>('[data-course-header]') };
}

interface Rest {
  width: number;
  shell: number;
  safe: number;
}
const safeBottom = () => px(getComputedStyle(document.documentElement).getPropertyValue('--safe-bottom'));

function roomIn({ main, shell, header }: Parts, rest: Rest | null): Room {
  const root = document.documentElement;
  const area = main.getBoundingClientRect();
  const style = getComputedStyle(main);
  const now = shell.getBoundingClientRect().height;
  // While it slides, the frame's height is on its way to `--app-height`, or to all of the window.
  const opening = px(root.style.getPropertyValue('--app-height'));
  const known = rest?.width === window.innerWidth ? rest : null;
  const isMoving = root.hasAttribute('data-viewport-moving');
  const to = !isMoving ? now : opening || known?.shell || now;
  const safeAfter = !isMoving ? safeBottom() : opening ? 0 : (known?.safe ?? safeBottom());
  const edge = area.bottom - px(style.paddingBottom);
  // A sticky element is held inside its scroll area's padding.
  const kept = header && getComputedStyle(header);
  const top = area.top + (header && kept?.position === 'sticky' ? px(style.paddingTop) + px(kept.top) + header.offsetHeight : 0);
  return { top, edge, finalEdge: edge - (now - to) + safeBottom() - safeAfter, left: now - to, shell: now };
}
