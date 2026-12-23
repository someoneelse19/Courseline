// A field at the bottom of an iPhone's screen makes iOS slide the whole page up as the keyboard opens, and the app's
// frame has to slide with it (viewport.ts), never quite in step: the header wobbles. Focused with `preventScroll`,
// iOS does not slide: the visible part of the page only gets shorter, and nothing above the field moves. Safari takes
// `preventScroll` from the last focus of a tap, so right after the tap has focused the field (in its `click`), the
// focus goes to a spare, invisible field and back, both with `preventScroll` (react-native-keyboard-controller's
// Safari work does the same, on iOS 27.3). Should iOS slide anyway, viewport.ts still follows.
//
// Only on iOS, only after a tap, and only for fields marked `data-keyboard-still` (the message, discussion reply and
// assignment reply boxes): moving the focus away and back runs the field's blur handlers, which other fields may use
// to save or cancel.

/** The attribute that asks for it, on a text field (`<textarea>` or a text `<input>`). */
export const KEYBOARD_STILL = 'data-keyboard-still';

/** Safari on an iPhone or iPad (an iPad says it is a Mac, but has a touch screen). */
export function isIOS(nav: Pick<Navigator, 'userAgent' | 'platform' | 'maxTouchPoints'> = navigator): boolean {
  return /iP(hone|od|ad)/.test(nav.userAgent) || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1);
}

type TextField = HTMLInputElement | HTMLTextAreaElement;

const marked = (el: EventTarget | null): el is TextField =>
  (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) && el.hasAttribute(KEYBOARD_STILL) && !el.disabled && !el.readOnly;

/** Watches for taps on marked fields until the returned function is called. Does nothing but on iOS. */
export function keepStillOnFocus(ios = isIOS()): () => void {
  if (!ios) return () => undefined;
  /** When the last finger touched the screen (`performance.now()`). */
  let touched = -Infinity;
  /** A marked field the current tap has just given the focus to. */
  let fresh: TextField | null = null;
  let spare: HTMLInputElement | null = null;
  const start = () => {
    touched = performance.now();
    fresh = null;
  };
  const focused = (e: FocusEvent) => {
    // Only what a finger just gave the focus to: never a field focused by the keyboard, a script or a mouse.
    if (e.target !== spare && marked(e.target) && performance.now() - touched < 1000) fresh = e.target;
  };
  const clicked = () => {
    const field = fresh;
    fresh = null;
    // The tap is over: a focus after this is not its.
    touched = -Infinity;
    if (!field || document.activeElement !== field) return;
    const { selectionStart, selectionEnd, selectionDirection } = field;
    spare ??= makeSpare();
    spare.focus({ preventScroll: true });
    field.focus({ preventScroll: true });
    // Where the tap put the caret.
    try {
      if (selectionStart !== null && selectionEnd !== null) field.setSelectionRange(selectionStart, selectionEnd, selectionDirection ?? undefined);
    } catch {
      // A field type without a caret position (email, number).
    }
  };
  document.addEventListener('touchstart', start, { capture: true, passive: true });
  document.addEventListener('focusin', focused, true);
  document.addEventListener('click', clicked, true);
  return () => {
    document.removeEventListener('touchstart', start, { capture: true });
    document.removeEventListener('focusin', focused, true);
    document.removeEventListener('click', clicked, true);
    spare?.remove();
  };
}

/** A text field nobody sees or reaches: at the top, so focusing it has nothing to slide to; 16 px, so iOS does not zoom. */
function makeSpare(): HTMLInputElement {
  const el = document.createElement('input');
  el.type = 'text';
  el.tabIndex = -1;
  el.setAttribute('aria-hidden', 'true');
  el.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;font-size:16px;border:0;padding:0;pointer-events:none';
  document.body.appendChild(el);
  return el;
}
