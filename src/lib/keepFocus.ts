import type { KeyboardEvent } from 'react';

/** For `onKeyDown` of what covers the page: Tab goes round the buttons in `box` and never out to the page under it. */
export function keepFocus(e: KeyboardEvent, box: HTMLElement) {
  if (e.key !== 'Tab') return;
  e.preventDefault();
  const buttons = [...box.querySelectorAll('button')];
  const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
  buttons.at(e.shiftKey ? (at < 0 ? -1 : at - 1) : (at + 1) % buttons.length)?.focus();
}
