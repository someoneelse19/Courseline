// The part of the screen the app may use, as CSS variables on <html> (read in index.css, `.app-shell` and `--safe-bottom`).
//
// iOS makes neither the page nor `position: fixed` shorter when the keyboard opens. It moves the part of the page that is
// visible (the visual viewport) down, until the field shows: `offsetTop` grows, while the page has not scrolled, so
// scrolling it back does nothing. What is fixed to the top stays with the page, off the screen. So the app's frame is
// put where the visual viewport is: as far down, and as tall. While pinched in (which also makes it small) nothing is
// touched. A page pulled past its end reports an offset too, but takes nothing fixed with it: that is not followed.
//
// iOS knows where the keyboard ends at once, but takes a moment to get there: opening, it slides the visible part down
// for about 250 ms; closing, back up for about 300 ms, starting as the field loses its focus and telling the page only
// some 50-70 ms later. Measured on an iPhone screen recording (iOS 27), the frame put there in one step jumps by the
// keyboard's height and slides back with it. So while the keyboard comes or goes, `data-viewport-moving` on <html> has
// index.css move the frame on the same curves, and the closing starts with the focus leaving. A second recording, of
// that, showed the page hears of it late, so each slide starts some way into its curve. A third, with the five-tap
// readout open (iOS 27.2, Dec 23, 2026), gave iOS's curves to the frame and the timing: iOS starts sliding about 80 ms
// after the focus arrives and tells the page some 20 ms later; it starts sliding back as the focus leaves; and what
// the page changes reaches the screen about 45 ms after that. Hence index.css's curves and how far in each starts
// (-42 ms opening, -37 ms closing). The first 2 or 3 frames of each slide still trail iOS: nothing reaches the screen
// sooner. While the keyboard is up, a finger cannot drag the
// page around either (keyboardDrag.ts).

import { holdPage } from './keyboardDrag';

/** Less than this much shorter is the browser's own bars coming and going, not a keyboard. */
const KEYBOARD_FROM = 120;
/** A home-screen app has been seen to report a negative height after switching apps: less than this is not believed. */
const LEAST = 100;
/** How long after a field gets or loses the focus the keyboard may still be moving, in ms. Its events can come late. */
const MOVING = 700;
/** How long iOS takes to slide the page as the keyboard opens and closes, in ms: the transitions in index.css. */
export const SLIDE = { open: 248, close: 304 } as const;
/** A move of the frame's top by more than this, in px, is iOS sliding the page to a field: it slides too. */
const SLIDES_FROM = 40;

export interface VisibleArea {
  /** How far down the page the frame starts, in px, or null for its top. */
  top: number | null;
  /** The frame's height in px, or null to leave it to the browser (100dvh). */
  height: number | null;
  keyboard: boolean;
}

/** Where the frame goes in a page `full` px tall, from the visual viewport. */
export function visibleArea(full: number, view: { height: number; offsetTop: number; scale: number }): VisibleArea {
  if (Math.abs(view.scale - 1) > 0.02 || view.height < LEAST) return { top: null, height: null, keyboard: false };
  const keyboard = full - view.height > KEYBOARD_FROM;
  // No further than the page can slide. Past that a finger is pulling the page beyond its end (one with nothing to scroll),
  // which leaves what is fixed where it is on the screen: following it moved the frame the other way from the finger.
  const slid = Math.min(view.offsetTop, full - view.height);
  const top = slid > 1 ? Math.round(slid) : null;
  return { top, height: keyboard || top !== null ? Math.round(view.height) : null, keyboard };
}

const isField = (el: Element | null): el is HTMLElement => el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

/** Keeps the variables up to date for as long as the app runs. */
export function watchViewport(): () => void {
  const view = window.visualViewport;
  if (!view) return () => undefined;
  const root = document.documentElement;
  let open = false;
  let tallest = { width: 0, height: 0 };
  let shownTop: number | null = null;
  /** Until when the keyboard is taken as closed although the visual viewport does not say so yet (`performance.now()`). */
  let closing = 0;
  let still: ReturnType<typeof setTimeout> | undefined;
  let reveal: ReturnType<typeof setTimeout> | undefined;
  let after: ReturnType<typeof setTimeout> | undefined;
  /** Lets the page be dragged again, while the keyboard is up. */
  let release: (() => void) | undefined;
  /** The frame slides to where it goes next, on the curve of the keyboard opening or closing. */
  const slide = (way: keyof typeof SLIDE) => {
    root.setAttribute('data-viewport-moving', way);
    clearTimeout(still);
    still = setTimeout(() => root.removeAttribute('data-viewport-moving'), SLIDE[way] + 50);
  };
  const apply = (top: number | null, height: number | null, keyboard: boolean) => {
    if (keyboard !== open) slide(keyboard ? 'open' : 'close');
    else if (Math.abs((top ?? 0) - (shownTop ?? 0)) > SLIDES_FROM) slide(keyboard ? 'open' : 'close');
    shownTop = top;
    set('--app-height', height);
    set('--app-top', top);
    root.toggleAttribute('data-keyboard', keyboard);
    if (keyboard && !release) release = holdPage();
    else if (!keyboard && release) {
      release();
      release = undefined;
    }
  };
  const set = (name: string, px: number | null) => {
    const value = px === null ? '' : `${px}px`;
    if (root.style.getPropertyValue(name) !== value) root.style.setProperty(name, value);
  };
  const update = () => {
    // Accounts differ on whether `innerHeight`, or the page itself, shrinks with the keyboard. If either does, what tells
    // is that it was taller before the field was tapped, at this width (turning the phone starts again).
    const now = Math.max(window.innerHeight, root.clientHeight);
    const typing = isField(document.activeElement);
    if (!typing || tallest.width !== window.innerWidth) tallest = { width: window.innerWidth, height: now };
    else tallest.height = Math.max(tallest.height, now);
    // The keyboard is on its way down: what the visual viewport says is from before.
    if (!typing && performance.now() < closing) return;
    const { top, height, keyboard } = visibleArea(tallest.height, view);
    const opened = keyboard && !open;
    apply(top, height, keyboard);
    open = keyboard;
    if (opened) {
      const field = document.activeElement;
      // Once the frame has its new height; a field already in view stays where it is.
      clearTimeout(reveal);
      if (isField(field)) reveal = setTimeout(() => field.scrollIntoView?.({ block: 'nearest' }), SLIDE.open + 20);
    }
  };
  /**
   * The field lost its focus: unless another one gets it, the keyboard is closing, so the frame goes with it at once
   * (by the time that reaches the screen, iOS has been sliding for some 37 ms: index.css starts the slide that far in). Should a field still get the
   * focus without saying so here, its focusin opens the frame again.
   */
  const left = (e: FocusEvent) => {
    if (open && !isField(e.relatedTarget as Element | null)) {
      closing = performance.now() + MOVING;
      apply(null, null, false);
      open = false;
      // Then whatever iOS says once the keyboard is gone (it can leave an offset behind).
      clearTimeout(after);
      after = setTimeout(update, MOVING + 20);
    }
    moving();
  };
  let until = 0;
  let frame = 0;
  const follow = () => {
    update();
    frame = performance.now() < until ? requestAnimationFrame(follow) : 0;
  };
  const moving = () => {
    until = performance.now() + MOVING;
    update();
    if (!frame) frame = requestAnimationFrame(follow);
  };
  view.addEventListener('resize', moving);
  view.addEventListener('scroll', update);
  document.addEventListener('focusin', moving);
  document.addEventListener('focusout', left);
  update();
  return () => {
    cancelAnimationFrame(frame);
    clearTimeout(still);
    clearTimeout(reveal);
    clearTimeout(after);
    release?.();
    root.removeAttribute('data-viewport-moving');
    view.removeEventListener('resize', moving);
    view.removeEventListener('scroll', update);
    document.removeEventListener('focusin', moving);
    document.removeEventListener('focusout', left);
  };
}
