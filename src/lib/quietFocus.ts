// iPhone and iPad: keeps iOS from sliding the page as the keyboard opens, for the boxes one writes messages in.
//
// When a field gets the focus, iOS slides the whole page to center it above the keyboard, and the app's frame has to
// slide the other way to keep the header in place (viewport.ts): the two are never quite in step. WebKit does not slide
// to a field whose text is transparent (seen on iOS 27.2: `offsetTop` stays 0 and the header does not move at all). So a
// field marked `data-quiet-focus` is made transparent as it gets the focus, and shown again once it is above the
// keyboard; until then a copy that nothing can reach is drawn in its place. The tap, the caret and the selection stay
// iOS's own. Should iOS slide anyway, viewport.ts still follows it.
//
// As iOS no longer brings the field into view, one inside a scroll area rides up on the area's bottom edge (`rideUp`).

/** Marks a field for it. It needs a positioned parent, where the copy goes. */
export const QUIET = 'data-quiet-focus';
/** The least time a field is hidden, in ms: iOS decides whether to slide up to some 125 ms after the focus arrives. */
export const LEAST = 150;
/** Without a keyboard by now, in ms, none is coming (a hardware keyboard). */
export const NO_KEYBOARD = 300;
/** Shown by now, in ms, whatever happened. */
export const MOST = 700;
/** Room kept under a field in a scroll area, in px. */
const ROOM = 12;

type Note = (what: 'HIDE' | 'SHOW') => void;
const listeners = new Set<Note>();
/** Tells when a field is hidden and shown again, for the five-tap readout, until the returned function is called. */
export function onQuietFocus(note: Note): () => void {
  listeners.add(note);
  return () => void listeners.delete(note);
}
const tell: Note = (what) => listeners.forEach((note) => note(what));

/** An iPhone or iPad, whatever the browser (an iPad says it is a Mac, but has a touch screen). */
export function isIOS(nav: Pick<Navigator, 'userAgent' | 'platform' | 'maxTouchPoints'> = navigator): boolean {
  return /iP(hone|od|ad)/.test(nav.userAgent) || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1);
}

const root = document.documentElement;
const keyboardUp = () => root.hasAttribute('data-keyboard');

/** Hides marked fields as above until the returned function is called. Does nothing but on iOS. */
export function watchQuietFocus(ios = isIOS()): () => void {
  if (!ios) return () => undefined;
  /** Brings back the field that is hidden now. */
  let show: (() => void) | undefined;

  const hide = (field: HTMLTextAreaElement) => {
    show?.();
    const since = performance.now();
    const copy = standIn(field);
    const sync = () => {
      copy.value = field.value;
      copy.style.height = `${field.offsetHeight}px`;
      copy.scrollTop = field.scrollTop;
    };
    field.before(copy);
    sync();
    field.style.opacity = '0';
    let frame = 0;
    const look = () => {
      const past = performance.now() - since;
      if (!field.isConnected || (keyboardUp() ? past >= LEAST && aboveKeyboard(field) : past >= NO_KEYBOARD)) return show?.();
      sync();
      frame = requestAnimationFrame(look);
    };
    // Not only by frame: a page that is not being drawn gets none.
    const last = setTimeout(() => show?.(), MOST);
    show = () => {
      show = undefined;
      cancelAnimationFrame(frame);
      clearTimeout(last);
      field.style.opacity = '';
      copy.remove();
      tell('SHOW');
    };
    frame = requestAnimationFrame(look);
    rideUp(field, since + MOST);
    tell('HIDE');
  };

  const focused = (e: FocusEvent) => {
    if (e.target instanceof HTMLTextAreaElement && e.target.hasAttribute(QUIET)) hide(e.target);
  };
  const back = () => show?.();
  document.addEventListener('focusin', focused);
  document.addEventListener('focusout', back);
  document.addEventListener('visibilitychange', back);
  window.addEventListener('pagehide', back);
  return () => {
    show?.();
    document.removeEventListener('focusin', focused);
    document.removeEventListener('focusout', back);
    document.removeEventListener('visibilitychange', back);
    window.removeEventListener('pagehide', back);
  };
}

/** The closest thing around `field` that scrolls up and down, if any. */
function scrollArea(field: HTMLElement): HTMLElement | null {
  for (let el = field.parentElement; el && el !== document.body; el = el.parentElement) {
    if (/^(auto|scroll)$/.test(getComputedStyle(el).overflowY)) return el;
  }
  return null;
}

/**
 * While the frame gets shorter for the keyboard, scrolls the area `field` is in so that the area's bottom edge takes the
 * field up with it, instead of covering it. Until the frame rests, the field loses the focus or `until` has passed.
 */
function rideUp(field: HTMLElement, until: number) {
  const area = scrollArea(field);
  if (!area) return;
  const step = () => {
    if (document.activeElement !== field || performance.now() > until) return;
    if (keyboardUp()) {
      const at = field.getBoundingClientRect();
      const edges = area.getBoundingClientRect();
      // Never so far that the top of a tall field goes out of sight.
      const by = Math.min(at.bottom + ROOM - edges.bottom, at.top - edges.top);
      if (by > 0) area.scrollTop += by;
      if (!root.hasAttribute('data-viewport-moving')) return;
    }
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/** Whether the frame has finished getting shorter, so that the field is in what the keyboard leaves of the page. */
function aboveKeyboard(field: HTMLElement): boolean {
  const view = window.visualViewport;
  return !view || field.getBoundingClientRect().bottom <= view.offsetTop + view.height + 1;
}

/** What is drawn where the hidden field is: the same text, outline and focus ring, out of reach of everything. */
function standIn(field: HTMLTextAreaElement): HTMLTextAreaElement {
  const copy = field.cloneNode() as HTMLTextAreaElement;
  for (const name of ['id', 'name', 'aria-label', QUIET]) copy.removeAttribute(name);
  copy.setAttribute('aria-hidden', 'true');
  copy.setAttribute('inert', '');
  copy.tabIndex = -1;
  copy.readOnly = true;
  const { outline, outlineOffset } = getComputedStyle(field);
  Object.assign(copy.style, {
    position: 'absolute',
    top: `${field.offsetTop}px`,
    left: `${field.offsetLeft}px`,
    width: `${field.offsetWidth}px`,
    margin: '0',
    pointerEvents: 'none',
    overflow: 'hidden', // a new scroll area flashes its scroll bar
    outline,
    outlineOffset,
  });
  return copy;
}
