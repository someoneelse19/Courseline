import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { isIOS, isQuiet, LEAST, MOST, NO_KEYBOARD, onQuietFocus, RIDES, watchQuietFocus } from './quietFocus';

const root = document.documentElement;
let stop = () => {};
let deaf = () => {};
let notes: string[] = [];
let field: HTMLTextAreaElement;
/** Where the bottom of the field is, in px. */
let bottom = 780;
const rect = (top: number, bottom: number, left = 0) => ({ top, bottom, left, width: 300, height: bottom - top }) as DOMRect;

beforeEach(() => {
  vi.useFakeTimers();
  notes = [];
  bottom = 780;
  vi.stubGlobal('visualViewport', Object.assign(new EventTarget(), { height: 416, offsetTop: 0, scale: 1 }));
  const shell = document.body.appendChild(document.createElement('div'));
  field = shell.appendChild(document.createElement('textarea'));
  field.setAttribute('aria-label', 'Message');
  field.value = 'a draft';
  field.getBoundingClientRect = () => rect(bottom - 70, bottom);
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

it('looks after every field one types in, but not in the rich text editor or a form with a password', () => {
  const add = (html: string) => {
    const box = document.body.appendChild(document.createElement('div'));
    box.innerHTML = html;
    return box.querySelector('input, textarea, select, [contenteditable]')!;
  };
  expect(isQuiet(add('<textarea></textarea>'))).toBe(true);
  for (const type of ['', 'text', 'search', 'email', 'tel', 'url', 'number']) expect(isQuiet(add(`<input type="${type}">`))).toBe(true);
  for (const type of ['password', 'date', 'time', 'datetime-local', 'checkbox', 'radio', 'range', 'color', 'file', 'button', 'submit'])
    expect(isQuiet(add(`<input type="${type}">`))).toBe(false);
  for (const html of ['<input readonly>', '<input disabled>', '<form><input><input type="password"></form>', '<textarea readonly></textarea>', '<div data-own-focus><p><textarea></textarea></p></div>', '<select></select>', '<div contenteditable></div>'])
    expect(isQuiet(add(html))).toBe(false);
});

it('puts the copy over the field, wherever its closest positioned element is', () => {
  field.getBoundingClientRect = () => rect(700, 770, 16);
  const measured = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    return rect(100 + parseFloat(this.style.top), 0, 5 + parseFloat(this.style.left)); // from a corner at 5, 100
  });
  field.focus();
  const copy = document.querySelector<HTMLTextAreaElement>('textarea[inert]')!;
  expect([copy.style.left, copy.style.top]).toEqual(['11px', '600px']);
  field.getBoundingClientRect = () => rect(400, 470, 16);
  vi.advanceTimersByTime(20);
  expect([copy.style.left, copy.style.top]).toEqual(['11px', '300px']);
  measured.mockRestore();
});

it('leaves the label, the form and the value of a field as they are', () => {
  const form = document.body.appendChild(document.createElement('form'));
  form.innerHTML = `<label><span>[1]</span><input name="blank" required style="opacity: 0.9; transition: opacity 1s"></label>`;
  const input = form.querySelector('input')!;
  input.value = 'mitosis';
  const events: string[] = [];
  for (const type of ['input', 'change', 'submit', 'blur']) form.addEventListener(type, () => events.push(type), true);
  input.focus();
  const copy = document.querySelector<HTMLInputElement>('input[inert]')!;
  expect(copy.value).toBe('mitosis');
  expect(input.style.opacity).toBe('0');
  expect(input.style.transition).toBe('none');
  expect(copy.closest('label')).toBeNull();
  expect(form.querySelector('label')!.control).toBe(input);
  expect([...form.elements]).toEqual([input]);
  expect([...new FormData(form)]).toEqual([['blank', 'mitosis']]);
  input.setSelectionRange(2, 4);
  vi.advanceTimersByTime(MOST);
  expect(document.querySelector('input[inert]')).toBeNull();
  expect([input.value, input.selectionStart, input.selectionEnd]).toEqual(['mitosis', 2, 4]);
  expect(input.style.opacity).toBe('0.9');
  expect(input.style.transition).toBe('opacity 1s');
  expect(document.activeElement).toBe(input);
  expect(events).toEqual([]);
});

it('puts the copy under what is drawn over the field', () => {
  const box = document.body.appendChild(document.createElement('div'));
  box.innerHTML = '<label>Search</label><span style="position: absolute">🔍</span><input type="search">';
  box.querySelector('input')!.focus();
  expect([...box.children].map((el) => el.tagName + (el.hasAttribute('inert') ? ' copy' : ''))).toEqual(['LABEL', 'INPUT copy', 'SPAN', 'INPUT']);
});

it('brings back a field out of sight above, and leaves one in view', () => {
  const area = field.parentElement!;
  area.style.overflowY = 'auto';
  area.scrollTop = 300;
  area.getBoundingClientRect = () => rect(60, 416);
  field.getBoundingClientRect = () => rect(300 - area.scrollTop, 340 - area.scrollTop);
  root.setAttribute('data-keyboard', '');
  field.focus();
  vi.advanceTimersByTime(40);
  expect(area.scrollTop).toBe(228);
  field.blur();
  area.scrollTop = 150;
  field.focus();
  vi.advanceTimersByTime(40);
  expect(area.scrollTop).toBe(150);
});

it('leaves alone what scrolls itself over the keyboard', () => {
  const area = field.parentElement!;
  area.style.overflowY = 'auto';
  area.getBoundingClientRect = () => rect(60, 416);
  const card = document.createElement('div');
  card.setAttribute(RIDES, '');
  field.before(card);
  card.append(field);
  root.setAttribute('data-keyboard', '');
  field.focus();
  expect(hidden()).toBe(true);
  vi.advanceTimersByTime(100);
  expect(area.scrollTop).toBe(0);
});

it('scrolls an area inside another one, and that one too', () => {
  const inner = field.parentElement!;
  const outer = document.createElement('div');
  inner.before(outer);
  outer.append(inner);
  for (const area of [inner, outer]) area.style.overflowY = 'auto';
  outer.getBoundingClientRect = () => rect(60, 416);
  inner.getBoundingClientRect = () => rect(200 - outer.scrollTop, 600 - outer.scrollTop);
  field.getBoundingClientRect = () => rect(700 - inner.scrollTop - outer.scrollTop, 740 - inner.scrollTop - outer.scrollTop);
  root.setAttribute('data-keyboard', '');
  field.focus();
  vi.advanceTimersByTime(20);
  expect([inner.scrollTop, outer.scrollTop]).toEqual([152, 184]);
});

it('takes a field in a scroll area up with the edge of the area, until the frame rests', () => {
  const area = field.parentElement!;
  area.style.overflowY = 'auto';
  let edge = 812;
  area.getBoundingClientRect = () => rect(60, edge);
  field.getBoundingClientRect = () => rect(500 - area.scrollTop, 570 - area.scrollTop);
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
