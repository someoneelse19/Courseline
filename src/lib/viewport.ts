// The part of the screen the app may use, as CSS variables on <html> (read in index.css, `.app-shell` and `--safe-bottom`).
//
// iOS does not make the page shorter when the keyboard opens: it slides the whole page up behind it, which takes the
// header and the top of a conversation off the screen. The visual viewport does say what is left over, so the app's
// frame is made exactly that tall and the page is put back in place. While pinched in (a zoomed page also has a small
// visual viewport) nothing is touched.

/** Less than this much shorter is the browser's own bars coming and going, not a keyboard. */
const KEYBOARD_FROM = 120;

export interface VisibleArea {
  /** The frame's height in px, or null to leave it to the browser (100dvh). */
  height: number | null;
  keyboard: boolean;
}

/** What is left of a window `inner` px tall when the visual viewport is `visible` px tall at `scale`. */
export function visibleArea(inner: number, visible: number, scale: number): VisibleArea {
  if (Math.abs(scale - 1) > 0.02) return { height: null, keyboard: false };
  const keyboard = inner - visible > KEYBOARD_FROM;
  return { height: keyboard ? Math.round(visible) : null, keyboard };
}

const isField = (el: Element | null): el is HTMLElement => el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

/** Keeps the variables up to date for as long as the app runs. */
export function watchViewport(): void {
  const view = window.visualViewport;
  if (!view) return;
  const root = document.documentElement;
  let open = false;
  const update = () => {
    const { height, keyboard } = visibleArea(window.innerHeight, view.height, view.scale);
    if (height === null) root.style.removeProperty('--app-height');
    else root.style.setProperty('--app-height', `${height}px`);
    root.toggleAttribute('data-keyboard', keyboard);
    // iOS has slid the page up to show the field: put it back, now that the frame fits above the keyboard.
    if (keyboard && (window.scrollY !== 0 || view.offsetTop !== 0)) window.scrollTo(0, 0);
    if (keyboard && !open) {
      const field = document.activeElement;
      // Once the frame has its new height; a field already in view stays where it is.
      if (isField(field)) requestAnimationFrame(() => field.scrollIntoView?.({ block: 'nearest' }));
    }
    open = keyboard;
  };
  view.addEventListener('resize', update);
  view.addEventListener('scroll', update);
  update();
}
