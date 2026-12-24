import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { isIOS, LEAST, MOST, NO_KEYBOARD, onQuietFocus, QUIET, watchQuietFocus } from './quietFocus';

const root = document.documentElement;
let stop = () => {};
let deaf = () => {};
let notes: string[] = [];
let field: HTMLTextAreaElement;
/** Where the bottom of the field is, in px. */
let bottom = 780;

beforeEach(() => {
  vi.useFakeTimers();
  notes = [];
  bottom = 780;
  vi.stubGlobal('visualViewport', Object.assign(new EventTarget(), { height: 416, offsetTop: 0, scale: 1 }));
  const shell = document.body.appendChild(document.createElement('div'));
  field = shell.appendChild(document.createElement('textarea'));
  field.setAttribute(QUIET, '');
  field.setAttribute('aria-label', 'Message');
  field.value = 'a draft';
  field.getBoundingClientRect = () => ({ bottom }) as DOMRect;
  stop = watchQuietFocus(true);
  deaf = onQuietFocus((what) => notes.push(what));
});
afterEach(() => {
  stop();
  deaf();
  document.body.replaceChildren();
  root.removeAttribute('data-keyboard');
  root.removeAttribute('data-viewport-moving');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const hidden = () => field.style.opacity === '0';
const copies = () => document.querySelectorAll('textarea[inert]').length;
const shown = () => {
  expect(hidden()).toBe(false);
  expect(copies()).toBe(0);
  expect(notes).toEqual(['HIDE', 'SHOW']);
};

it('hides the field as it gets the focus, with a copy of it that nothing reaches', () => {
  field.focus();
  expect(hidden()).toBe(true);
  const copy = document.querySelector<HTMLTextAreaElement>('textarea[inert]')!;
  expect(copy.value).toBe('a draft');
  expect(copy.getAttribute('aria-hidden')).toBe('true');
  expect(copy.hasAttribute('aria-label')).toBe(false);
  expect(copy.hasAttribute(QUIET)).toBe(false);
  expect(copy.style.opacity).not.toBe('0');
  expect(document.activeElement).toBe(field);
  field.value = 'a draft, and more';
  vi.advanceTimersByTime(20);
  expect(copy.value).toBe('a draft, and more');
});

it('shows it once it is above the keyboard, not as soon as the keyboard is there', () => {
  field.focus();
  vi.advanceTimersByTime(100);
  root.setAttribute('data-keyboard', '');
  vi.advanceTimersByTime(LEAST);
  expect(hidden()).toBe(true); // the frame is still getting shorter
  bottom = 400;
  vi.advanceTimersByTime(40);
  shown();
});

it('stays hidden for the least time when the keyboard was already up', () => {
  root.setAttribute('data-keyboard', '');
  bottom = 400;
  field.focus();
  vi.advanceTimersByTime(LEAST - 20);
  expect(hidden()).toBe(true);
  vi.advanceTimersByTime(60);
  shown();
});

it('shows it when no keyboard comes, or the visual viewport never says so', () => {
  field.focus();
  vi.advanceTimersByTime(NO_KEYBOARD - 20);
  expect(hidden()).toBe(true);
  vi.advanceTimersByTime(60);
  shown();
});

it('shows it in the end when it never gets above the keyboard', () => {
  field.focus();
  root.setAttribute('data-keyboard', '');
  vi.advanceTimersByTime(MOST - 20);
  expect(hidden()).toBe(true);
  vi.advanceTimersByTime(40);
  shown();
});

it('shows it although no frame is drawn', () => {
  vi.stubGlobal('requestAnimationFrame', () => 1);
  field.focus();
  vi.advanceTimersByTime(MOST);
  shown();
});

it('shows it at once on blur, when the page is hidden, and when the watch stops', () => {
  const ways = [() => field.blur(), () => document.dispatchEvent(new Event('visibilitychange')), () => window.dispatchEvent(new Event('pagehide')), () => stop()];
  for (const way of ways) {
    field.blur();
    notes = [];
    field.focus();
    expect(hidden()).toBe(true);
    way();
    shown();
  }
  // Stopped: nothing is hidden any more.
  field.blur();
  field.focus();
  expect(hidden()).toBe(false);
});

it('leaves no copy or timer behind when the box goes away', () => {
  field.focus();
  field.parentElement!.remove();
  vi.advanceTimersByTime(40);
  shown();
  vi.advanceTimersByTime(MOST);
  expect(notes).toEqual(['HIDE', 'SHOW']);
});

it('leaves other fields alone', () => {
  const other = document.body.appendChild(document.createElement('textarea'));
  other.focus();
  expect(other.style.opacity).toBe('');
  expect(notes).toEqual([]);
});

it('takes a field in a scroll area up with the edge of the area, until the frame rests', () => {
  const area = field.parentElement!;
  area.style.overflowY = 'auto';
  let edge = 812;
  area.getBoundingClientRect = () => ({ top: 60, bottom: edge }) as DOMRect;
  field.getBoundingClientRect = () => ({ top: 500 - area.scrollTop, bottom: 570 - area.scrollTop }) as DOMRect;
  field.focus();
  vi.advanceTimersByTime(100);
  root.setAttribute('data-keyboard', '');
  root.setAttribute('data-viewport-moving', 'open');
  vi.advanceTimersByTime(20);
  expect(area.scrollTop).toBe(0); // still in view
  edge = 500;
  vi.advanceTimersByTime(20);
  expect(area.scrollTop).toBe(82);
  edge = 416;
  vi.advanceTimersByTime(40);
  expect(area.scrollTop).toBe(166);
  root.removeAttribute('data-viewport-moving');
  vi.advanceTimersByTime(40);
  area.scrollTop = 0; // the student scrolls: it is left there
  vi.advanceTimersByTime(MOST);
  expect(area.scrollTop).toBe(0);
});

it('does nothing but on an iPhone or iPad', () => {
  stop();
  stop = watchQuietFocus(false);
  field.focus();
  expect(hidden()).toBe(false);
  const nav = (userAgent: string, platform: string, maxTouchPoints: number) => ({ userAgent, platform, maxTouchPoints });
  expect(isIOS(nav('Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X)', 'iPhone', 5))).toBe(true);
  expect(isIOS(nav('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel', 5))).toBe(true); // an iPad
  expect(isIOS(nav('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel', 0))).toBe(false);
  expect(isIOS(nav('Mozilla/5.0 (Linux; Android 16; Pixel 10)', 'Linux armv81', 5))).toBe(false);
  expect(isIOS(nav('Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 'Win32', 10))).toBe(false);
});
