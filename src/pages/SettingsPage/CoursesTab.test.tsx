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
  await press('Change the name, color and icon of Statistics');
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

it.each([820, 1280])('has them on every row at %i px', async (width) => {
  stubWidth(width);
  await show();
  expect(host.querySelectorAll('button[aria-label^="Move"]')).toHaveLength(6);
  expect(button('Move Biology up')!.disabled).toBe(true);
  await press('Change the name, color and icon of Statistics');
  expect(host.querySelectorAll('button[aria-label^="Move"]')).toHaveLength(6);
});
