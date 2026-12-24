// iPhone and iPad: keeps iOS from sliding the page as the keyboard opens for a text field.
//
// When a field gets the focus, iOS slides the whole page to center it above the keyboard, and the app's frame has to
// slide the other way to keep the header in place (viewport.ts): the two are never quite in step. WebKit does not slide
// to a field whose text is transparent (seen on iOS 27.2: `offsetTop` stays 0 and the header does not move at all). So
// every field one types in (`isQuiet`) is made transparent as it gets the focus, and shown again once it is above the
// keyboard; until then a copy that nothing can reach is drawn in its place. The tap, the caret and the selection stay
// iOS's own. Should iOS slide anyway, viewport.ts still follows it.
//
// As iOS no longer brings the field into view, one inside a scroll area rides up on the area's bottom edge (`rideUp`).
//
// Nothing here touches what is in the field or sends an event: only how it looks, for less than a second.

type Field = HTMLTextAreaElement | HTMLInputElement;

/** The inputs one types in. Not a password, which is not to be copied, nor those iOS opens a picker or nothing for. */
const TYPED = ['text', 'search', 'email', 'tel', 'url', 'number'];
/** Where iOS is left to itself: the rich text editor with its menus, and the code viewer. */
const NOT_IN = '[data-own-focus], .monaco-editor';

/** Whether the keyboard opens for `el` and it is a field this looks after. */
export function isQuiet(el: EventTarget | null): el is Field {
  if (!(el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && TYPED.includes(el.type)))) return false;
  if (el.readOnly || el.disabled || el.closest(NOT_IN)) return false;
  return !el.form?.querySelector('[type="password"]'); // signing in: iOS may fill in the whole form
}
/** Marks what scrolls itself, and the fields in it, over the keyboard (hooks/useCardBox.ts): `rideUp` leaves it alone. */
export const RIDES = 'data-rides-itself';
/** The least time a field is hidden, in ms: iOS decides whether to slide up to some 125 ms after the focus arrives. */
export const LEAST = 150;
/** Without a keyboard by now, in ms, none is coming (a hardware keyboard). */
export const NO_KEYBOARD = 300;
/** Shown by now, in ms, whatever happened. */
export const MOST = 700;
/** Room kept under a field in a scroll area, in px. */
const ROOM = 12;
/** With less than this of it in sight, in px, a field counts as out of sight. */
const LINE = 20;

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

  const hide = (field: Field) => {
    show?.();
    const since = performance.now();
    const copy = standIn(field);
    const sync = () => {
      if (copy.value !== field.value) copy.value = field.value;
      // Over the field, wherever the closest positioned element is. To the fraction of a pixel, or the text shifts by one.
      const at = field.getBoundingClientRect();
      copy.style.width = `${at.width}px`;
      copy.style.height = `${at.height}px`;
      copy.scrollTop = field.scrollTop;
      copy.scrollLeft = field.scrollLeft;
      const is = copy.getBoundingClientRect();
      copy.style.left = `${parseFloat(copy.style.left) + at.left - is.left}px`;
      copy.style.top = `${parseFloat(copy.style.top) + at.top - is.top}px`;
    };
    // Outside a label: in it, the copy would be the field the label names. And under what is drawn over the field, such
    // as the magnifying glass of a search box.
    let next: Element = field.closest('label') ?? field;
    while (next.previousElementSibling && getComputedStyle(next.previousElementSibling).position === 'absolute') next = next.previousElementSibling;
    next.before(copy);
    sync();
    // At once, whatever the field's own transition says.
    const { opacity, transition } = field.style;
    field.style.transition = 'none';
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
      field.style.opacity = opacity;
      void field.offsetWidth; // taken in before its transition is back
      field.style.transition = transition;
      copy.remove();
      tell('SHOW');
    };
    rideUp(field, since + MOST); // first, so the copy follows in the same frame
    frame = requestAnimationFrame(look);
    tell('HIDE');
  };

  const focused = (e: FocusEvent) => {
    if (isQuiet(e.target)) hide(e.target);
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

/** What scrolls up and down around `field`, the closest first. */
function scrollAreas(field: HTMLElement): HTMLElement[] {
  const areas: HTMLElement[] = [];
  for (let el = field.parentElement; el && el !== document.body; el = el.parentElement) {
    if (/^(auto|scroll)$/.test(getComputedStyle(el).overflowY)) areas.push(el);
  }
  return areas;
}

/**
 * While the frame gets shorter for the keyboard, scrolls what `field` is in so that its bottom edge takes the field up
 * with it, instead of covering it, and brings back one out of sight above (the up arrow over the keyboard goes there). A
 * field in view is left where it is. Until the frame rests, the field loses the focus
 * or `until` has passed. Not a field in what scrolls itself over the keyboard (hooks/useCardBox.ts).
 */
function rideUp(field: HTMLElement, until: number) {
  if (field.closest(`[${RIDES}]`)) return;
  const areas = scrollAreas(field);
  if (!areas.length) return;
  const step = () => {
    if (document.activeElement !== field || performance.now() > until) return;
    if (keyboardUp()) {
      for (const area of areas) {
        const at = field.getBoundingClientRect();
        const edges = area.getBoundingClientRect();
        // Never so far that the top of a tall field goes out of sight.
        const by = Math.min(at.bottom + ROOM - edges.bottom, at.top - edges.top);
        if (by > 0) area.scrollTop += by;
        else if (at.bottom < edges.top + LINE) area.scrollTop += at.top - ROOM - edges.top;
      }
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

/** What the copy takes from how the field is drawn now, as it stands elsewhere and is not the one in focus. */
const LOOKS = [
  'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'lineHeight', 'letterSpacing', 'wordSpacing', 'textAlign', 'textTransform', 'color', 'padding', 'border', 'borderRadius',
  'background', 'boxShadow', 'outline', 'outlineOffset', 'boxSizing', 'zIndex',
] as const;

/** What is drawn where the hidden field is: the same text and looks, out of reach of everything. */
function standIn(field: Field): Field {
  const copy = field.cloneNode() as Field;
  for (const name of ['id', 'name', 'aria-label', 'autofocus', 'required']) copy.removeAttribute(name);
  copy.setAttribute('form', ''); // in no form: it is not sent, checked, or counted
  copy.setAttribute('aria-hidden', 'true');
  copy.setAttribute('inert', '');
  copy.setAttribute('autocomplete', 'off');
  copy.tabIndex = -1;
  copy.readOnly = true;
  const looks = getComputedStyle(field);
  for (const name of LOOKS) copy.style[name] = looks[name];
  Object.assign(copy.style, {
    position: 'absolute',
    left: '0px',
    top: '0px',
    minWidth: '0',
    maxWidth: 'none',
    minHeight: '0',
    maxHeight: 'none',
    margin: '0',
    pointerEvents: 'none',
    overflow: 'hidden', // a new scroll area flashes its scroll bar
    transition: 'none',
  });
  return copy;
}
