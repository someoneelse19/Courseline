import { afterEach, describe, expect, it, vi } from 'vitest';
import { isIOS, keepStillOnFocus, KEYBOARD_STILL } from './stillFocus';

describe('isIOS()', () => {
  const nav = (userAgent: string, platform = '', maxTouchPoints = 0) => ({ userAgent, platform, maxTouchPoints });
  it('is an iPhone, or an iPad that says it is a Mac, and nothing else', () => {
    expect(isIOS(nav('Mozilla/5.0 (iPhone; CPU iPhone OS 27_2 like Mac OS X)', 'iPhone', 5))).toBe(true);
    expect(isIOS(nav('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel', 5))).toBe(true);
    expect(isIOS(nav('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel', 0))).toBe(false);
    expect(isIOS(nav('Mozilla/5.0 (Linux; Android 15; Pixel 9)', 'Linux armv8l', 5))).toBe(false);
  });
});

describe('keepStillOnFocus()', () => {
  let stop = () => {};
  afterEach(() => {
    stop();
    document.body.replaceChildren();
  });

  /** A marked message box with "Hello there" in it. */
  function box(mark = true) {
    const field = document.body.appendChild(document.createElement('textarea'));
    if (mark) field.setAttribute(KEYBOARD_STILL, '');
    field.value = 'Hello there';
    return field;
  }
  /** A finger taps the field: the tap focuses it with the caret at 5, then its click. */
  function tap(field: HTMLTextAreaElement, touch = true) {
    if (touch) document.dispatchEvent(new Event('touchstart'));
    field.focus();
    field.setSelectionRange(5, 5);
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    field.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    const calls = focus.mock.calls.length;
    const options = focus.mock.calls.map((c) => c[0]);
    focus.mockRestore();
    return { calls, options };
  }

  it('focuses a tapped box again without a slide, keeping the caret where the tap put it', () => {
    stop = keepStillOnFocus(true);
    const field = box();
    const { calls, options } = tap(field);
    expect(calls).toBe(2); // the spare field, then the box again
    expect(options).toEqual([{ preventScroll: true }, { preventScroll: true }]);
    expect(document.activeElement).toBe(field);
    expect(field.selectionStart).toBe(5);
    const spare = document.querySelector('input[aria-hidden=true]') as HTMLInputElement;
    expect(spare.tabIndex).toBe(-1);
  });
  it('does nothing off iOS, for a field not marked, or for a focus no finger gave', () => {
    stop = keepStillOnFocus(false);
    expect(tap(box()).calls).toBe(0);
    stop();
    stop = keepStillOnFocus(true);
    expect(tap(box(false)).calls).toBe(0);
    expect(tap(box(), false).calls).toBe(0); // the keyboard's Tab, or a script
  });
  it('does nothing for a tap in a box that already had the focus (moving the caret)', () => {
    stop = keepStillOnFocus(true);
    const field = box();
    tap(field);
    document.dispatchEvent(new Event('touchstart'));
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    field.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(focus).not.toHaveBeenCalled();
    focus.mockRestore();
  });
});
