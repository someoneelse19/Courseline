// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccessibilitySettings } from './AppearanceTab';
import { CanvasSyncControls, useCanvasSync } from './CanvasSync';
import { CourseNotifications } from './CourseNotifications';

// Settings → Courses (in step with Canvas), Canvas account (notifications by course) and Appearance (accessibility).

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const api = {
  setCourseNotifications: vi.fn(),
  getCanvasCourseStyles: vi.fn(),
  setCanvasNickname: vi.fn(),
  setCanvasCourseColor: vi.fn(),
  setCanvasCourseOrder: vi.fn(),
};
vi.mock('../../context/AuthContext', () => ({ useApi: () => api, useAuth: () => ({ source: 'token' }) }));
const store = { update: vi.fn(), refreshMatching: vi.fn() };
vi.mock('../../context/DataContext', () => ({ useQueryStore: () => store }));
const loaded = <T,>(data: T) => ({ data, error: undefined, loading: false, refetch: vi.fn() });
vi.mock('../../hooks/useCanvasData', () => ({
  useVisibleCourses: () => loaded([{ id: 7, name: 'Physics' }, { id: 8, name: 'Chemistry' }, { id: 9, name: 'Art' }]),
  useCourseNotifications: () => loaded({ 7: true, 8: false }),
  courseNotificationsKey: (ids: number[]) => `courseNotifications:${ids.join(',')}`,
}));
const applyStyles = vi.fn();
vi.mock('../../context/CourseStyleContext', () => ({ useCourseStyles: () => ({ applyStyles }) }));
const setOrder = vi.fn();
vi.mock('../../context/CourseFilterContext', () => ({ useCourseFilter: () => ({ order: [9, 7, 8, 5], setOrder }) }));

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  localStorage.clear();
  for (const f of [...Object.values(api), store.update, store.refreshMatching, applyStyles, setOrder]) f.mockReset();
  for (const f of Object.values(api)) f.mockResolvedValue({});
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});

const render = (element: React.ReactNode) => act(async () => root.render(element));
const button = (label: string) => [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === label);
const click = (label: string) => act(async () => button(label)!.click());
const box = (label: string) => [...host.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')].find((i) => i.closest('label')?.textContent?.includes(label) || i.getAttribute('aria-label') === label)!;

describe('notifications by course', () => {
  it('lists the courses Canvas answered for, and mutes one', async () => {
    await render(<CourseNotifications />);
    expect(host.textContent).not.toContain('Art'); // Canvas said nothing about it
    expect(box('Notifications from Physics').checked).toBe(true);
    expect(box('Notifications from Chemistry').checked).toBe(false);
    await act(async () => box('Notifications from Physics').click());
    expect(api.setCourseNotifications).toHaveBeenCalledWith(7, false);
    expect(store.update.mock.calls[0][0]).toMatch(/^courseNotifications:/);
    const change = store.update.mock.calls[0][1] as (all: Record<number, boolean>) => Record<number, boolean>;
    expect(change({ 7: true, 8: false })).toEqual({ 7: false, 8: false });
  });

  it('puts the switch back and says why when Canvas refuses', async () => {
    api.setCourseNotifications.mockRejectedValue(new Error('Not allowed'));
    await render(<CourseNotifications />);
    await act(async () => box('Notifications from Physics').click());
    expect(box('Notifications from Physics').checked).toBe(true);
    expect(host.querySelector('[role="alert"]')!.textContent).toBe('Not allowed');
  });
});

function SyncHarness() {
  const sync = useCanvasSync();
  return (
    <>
      <CanvasSyncControls sync={sync} courseIds={[7, 8, 9]} />
      <button type="button" onClick={() => sync.nickname(7, '  Physics, the long way round  ')}>nickname</button>
      <button type="button" onClick={() => (sync.color(7, '#aa0000'), sync.color(7, '#bb0000'))}>color</button>
      <button type="button" onClick={() => sync.order([8, 7, 9])}>order</button>
    </>
  );
}

describe('keeping courses in step with Canvas', () => {
  it('sends nothing until switched on', async () => {
    await render(<SyncHarness />);
    await click('nickname');
    await click('order');
    expect(api.setCanvasNickname).not.toHaveBeenCalled();
    expect(api.setCanvasCourseOrder).not.toHaveBeenCalled();
  });

  it('once on, sends a nickname (and reloads the courses), the last color it settles on, and the order', async () => {
    vi.useFakeTimers();
    await render(<SyncHarness />);
    await act(async () => box('Keep in step with Canvas').click());
    expect(localStorage.getItem('courseline.sync-course-styles')).toBe('1');
    await click('nickname');
    expect(api.setCanvasNickname).toHaveBeenCalledWith(7, 'Physics, the long way round');
    expect((store.refreshMatching.mock.calls[0][0] as (k: string) => boolean)('courses')).toBe(true);
    await click('color');
    expect(api.setCanvasCourseColor).not.toHaveBeenCalled();
    await act(async () => void vi.advanceTimersByTime(700));
    expect(api.setCanvasCourseColor.mock.calls).toEqual([[7, '#bb0000']]);
    await click('order');
    expect(api.setCanvasCourseOrder).toHaveBeenCalledWith([8, 7, 9]);
  });

  it("brings in Canvas's nicknames, colors and order after a confirm", async () => {
    api.getCanvasCourseStyles.mockResolvedValue({ nicknames: { 7: 'Physics' }, colors: { 8: '#00AA00' }, positions: { 8: 0, 7: 1 } });
    await render(<SyncHarness />);
    await click('Bring in Canvas’s nicknames, colors and order');
    expect(api.getCanvasCourseStyles).not.toHaveBeenCalled();
    await click('Bring them in');
    expect(applyStyles).toHaveBeenCalledWith({ 7: { nickname: 'Physics' }, 8: { color: '#00aa00' } });
    expect(setOrder).toHaveBeenCalledWith([8, 7, 9, 5]);
    expect(host.textContent).toContain('Brought in from Canvas.');
  });
});

describe('accessibility', () => {
  it('switches high contrast and the dyslexia-friendly font on the page at once', async () => {
    await render(<AccessibilitySettings />);
    await act(async () => box('High contrast').click());
    expect(document.documentElement.dataset.contrast).toBe('more');
    await act(async () => box('Dyslexia-friendly font').click());
    expect(document.documentElement.dataset.font).toBe('dyslexic');
    await act(async () => box('High contrast').click());
    await act(async () => box('Dyslexia-friendly font').click());
    expect(document.documentElement.dataset.contrast).toBeUndefined();
    expect(localStorage.getItem('courseline.a11y')).toBeNull();
  });
});
