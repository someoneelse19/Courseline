// A trial (iOS 27.2), on only while the five-tap readout is open (components/ViewportReadout.tsx starts and stops it).
//
// When a field gets the focus, iOS slides the whole page to center it above the keyboard, and the app's frame has to
// slide the other way to keep the header in place (viewport.ts): the two are never quite in step. WebKit does not slide
// to a field whose text is transparent. So a field marked `data-quiet-focus` is made transparent as it gets the focus,
// and shown again once it is above the keyboard; until then a copy that nothing can reach is drawn in its place. The
// tap, the caret and the selection stay iOS's own. Should iOS slide anyway, viewport.ts still follows it.

/** Marks a field for it. It needs a positioned parent, where the copy goes. */
export const QUIET = 'data-quiet-focus';
/** The least time a field is hidden, in ms: iOS decides whether to slide up to some 110 ms after the focus arrives. */
export const LEAST = 150;
/** Without a keyboard by now, in ms, none is coming (a hardware keyboard). */
export const NO_KEYBOARD = 300;
/** Shown by now, in ms, whatever happened. */
export const MOST = 700;

/** Hides marked fields as above until the returned function is called. `note`: told HIDE and SHOW, for the readout. */
export function watchQuietFocus(note: (what: 'HIDE' | 'SHOW') => void): () => void {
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
    field.addEventListener('input', sync);
    let frame = 0;
    const look = () => {
      const past = performance.now() - since;
      const keyboard = document.documentElement.hasAttribute('data-keyboard');
      if (!field.isConnected || (keyboard ? past >= LEAST && aboveKeyboard(field) : past >= NO_KEYBOARD)) show?.();
      else frame = requestAnimationFrame(look);
    };
    // Not only by frame: a page that is not being drawn gets none.
    const last = setTimeout(() => show?.(), MOST);
    show = () => {
      show = undefined;
      cancelAnimationFrame(frame);
      clearTimeout(last);
      field.removeEventListener('input', sync);
      field.style.opacity = '';
      copy.remove();
      note('SHOW');
    };
    frame = requestAnimationFrame(look);
    note('HIDE');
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
    pointerEvents: 'none',
    overflow: 'hidden', // a new scroll area flashes its scroll bar
    outline,
    outlineOffset,
  });
  return copy;
}
