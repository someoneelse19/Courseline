// @vitest-environment jsdom
import { act, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { stubPhone, stubWidth } from '../../test/phoneScreen';
import { CourseStylePicker } from './CoursesTab';

// Settings → Courses, the order list: where its arrows are, and the focus after a move.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let order: number[];
const heard = new Set<() => void>();
const useOrder = () => useSyncExternalStore((f) => (heard.add(f), () => void heard.delete(f)), () => order);
const setOrder = (to: number[]) => {
  order = to;
  heard.forEach((f) => f());
};
const names: Record<number, string> = { 1: 'Biology', 2: 'Statistics', 3: 'Anatomy' };
vi.mock('../../hooks/useCanvasData', () => ({
  useVisibleCourses: () => ({ data: useOrder().map((id) => ({ id, name: names[id] })) }),
  useCourseColors: () => () => '#2563eb',
  useCourseIcons: () => () => 'book',
}));
vi.mock('../../context/CourseFilterContext', () => ({ useCourseFilter: () => ({ order, setOrder }) }));
vi.mock('../../context/CourseStyleContext', () => ({ NICKNAME_MAX: 100, useCourseStyles: () => ({ styles: {}, setStyle: vi.fn(), reset: vi.fn(), setNickname: vi.fn() }) }));
vi.mock('./CanvasSync', () => ({ CanvasSyncControls: () => null, useCanvasSync: () => ({ on: false, order: vi.fn(), nickname: vi.fn(), color: vi.fn() }) }));
vi.mock('../../context/TrailContext', () => ({ useLeaving: vi.fn() }));

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  order = [1, 2, 3];
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});
const show = () => act(async () => root.render(<CourseStylePicker />));
const button = (name: string) => host.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`);
const press = (name: string) =>
  act(async () => {
    button(name)!.focus();
    button(name)!.click();
  });
const listed = () => [...host.querySelectorAll('li .truncate.font-medium')].map((e) => e.textContent);

it('keeps the arrows in what the pencil opens on a phone, with the focus on the one used', async () => {
  stubPhone();
  await show();
  expect(host.querySelector('button[aria-label^="Move"]')).toBeNull();
  await press('Change the order, name, color and icon of Statistics');
  expect(host.querySelectorAll('button[aria-label^="Move"]')).toHaveLength(2); // the open course's only
  await press('Move Statistics up');
  expect(listed()).toEqual(['Statistics', 'Biology', 'Anatomy']);
  // At the top it goes no further, and still has the focus.
  expect(document.activeElement).toBe(button('Move Statistics up'));
  expect(button('Move Statistics up')!.getAttribute('aria-disabled')).toBe('true');
  await press('Move Statistics up');
  expect(listed()).toEqual(['Statistics', 'Biology', 'Anatomy']);
  await press('Move Statistics down');
  expect(listed()).toEqual(['Biology', 'Statistics', 'Anatomy']);
  expect(document.activeElement).toBe(button('Move Statistics down'));
});

it('scrolls the page with the course on a phone, so a second tap finds the arrow where it was', async () => {
  stubPhone();
  await show();
  await press('Change the order, name, color and icon of Statistics');
  const page = document.documentElement;
  page.scrollTop = 500;
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const top = 600 + [...host.querySelectorAll('[data-reorder-row]')].indexOf(this) * 50 - page.scrollTop;
    return { top, height: 50, bottom: top + 50 } as DOMRect;
  });
  await press('Move Statistics up');
  expect(page.scrollTop).toBe(450);
  await press('Move Statistics down');
  expect(page.scrollTop).toBe(500);
  vi.restoreAllMocks();
});

it('takes a second tap in the same place for the same arrow where the page cannot scroll, and then lets go', async () => {
  vi.useFakeTimers();
  stubPhone();
  await show();
  await press('Change the order, name, color and icon of Anatomy');
  // The page does not scroll: a row is where it is in the list.
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const top = 100 + [...host.querySelectorAll('[data-reorder-row]')].indexOf(this) * 50;
    return { top, height: 50, bottom: top + 50 } as DOMRect;
  });
  vi.spyOn(document.documentElement, 'scrollTop', 'set').mockImplementation(() => {});
  const list = host.querySelector('ol')!;
  const tap = (at: Element, y: number) => act(async () => void at.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 300, clientY: y })));
  await tap(button('Move Anatomy up')!, 220);
  expect(listed()).toEqual(['Biology', 'Anatomy', 'Statistics']);
  expect(list.classList).toContain('pointer-events-none'); // so a tap lands on what is behind the list
  await tap(list.parentElement!, 100); // somewhere else: nothing
  expect(listed()).toEqual(['Biology', 'Anatomy', 'Statistics']);
  await tap(list.parentElement!, 222);
  expect(listed()).toEqual(['Anatomy', 'Biology', 'Statistics']);
  await tap(list.parentElement!, 222); // at the top it goes no further
  expect(listed()).toEqual(['Anatomy', 'Biology', 'Statistics']);
  await act(async () => void vi.advanceTimersByTime(900));
  expect(list.classList).not.toContain('pointer-events-none');
  await tap(list.parentElement!, 222);
  expect(listed()).toEqual(['Anatomy', 'Biology', 'Statistics']);
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it.each([390, 1280])('drags a course by its handle, or Alt and an arrow, and closes the open one at %i px', async (width) => {
  stubWidth(width);
  await show();
  await press(`Change the ${width < 768 ? 'order, ' : ''}name, color and icon of Biology`);
  // Rows 50 px high from 100 px down; the open one 300 more, until it closes.
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const rows = [...host.querySelectorAll('[data-reorder-row]')];
    const more = host.querySelector('[aria-expanded="true"]') ? 300 : 0;
    const i = rows.indexOf(this);
    const [top, height] = i >= 0 ? [100 + i * 50 + (i ? more : 0) - document.documentElement.scrollTop, i ? 50 : 50 + more] : this.localName === 'ol' ? [100, 150 + more] : [0, 700];
    return { top, height, bottom: top + height, left: 0, right: 300, width: 300, x: 0, y: top } as DOMRect;
  });
  const pointer = (name: string, type: string, y: number) =>
    act(async () => void button(`Drag ${name} to reorder`)!.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, pointerType: 'touch', isPrimary: true, clientY: y })));
  document.documentElement.scrollTop = 0;
  await pointer('Anatomy', 'pointerdown', 525);
  await pointer('Anatomy', 'pointermove', 527);
  expect(host.querySelector('[aria-expanded="true"]')).not.toBeNull(); // a press is not a drag
  await pointer('Anatomy', 'pointermove', 515);
  expect(host.querySelector('[aria-expanded="true"]')).toBeNull();
  document.documentElement.scrollTop = 0;
  await pointer('Anatomy', 'pointermove', 105);
  await pointer('Anatomy', 'pointerup', 105);
  expect(listed()).toEqual(['Anatomy', 'Biology', 'Statistics']);
  const handle = button('Drag Anatomy to reorder')!;
  handle.focus();
  await act(async () => void handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true })));
  expect(listed()).toEqual(['Biology', 'Anatomy', 'Statistics']);
  expect(document.activeElement).toBe(handle);
  vi.restoreAllMocks();
});

it.each([820, 1280])('has them on every row at %i px', async (width) => {
  stubWidth(width);
  await show();
  expect(host.querySelectorAll('button[aria-label^="Move"]')).toHaveLength(6);
  expect(button('Move Biology up')!.disabled).toBe(true);
  await press('Change the name, color and icon of Statistics');
  expect(host.querySelectorAll('button[aria-label^="Move"]')).toHaveLength(6);
});
