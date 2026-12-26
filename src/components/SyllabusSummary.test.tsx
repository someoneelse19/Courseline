import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubPhone } from '../test/phoneScreen';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const asked: string[][] = [];
/** Other answers for the course's work and its events, instead of the usual ones. */
let work: object | null = null;
let events: object | null = null;
/** Events besides the midterm. */
let more: object[] = [];
const midnight = (day: number) => new Date(2026, 9, day).toISOString();
vi.mock('../hooks/useCanvasData', () => ({
  useCourse: () => ({ data: { id: 1, name: 'Biology', start_at: '2026-09-01T00:00:00Z', end_at: '2026-12-20T00:00:00Z' } }),
  useAssignments: () => work ?? ({ data: [{ id: 7, name: 'Lab report', course_id: 1, due_at: new Date(2026, 9, 2, 23, 59).toISOString() }] }),
  useCalendarEvents: (codes: string[]) => {
    asked.push(codes);
    if (events) return events;
    return { data: codes.length ? [{ id: 10, title: 'Midterm', start_at: new Date(2026, 9, 5, 10).toISOString(), end_at: new Date(2026, 9, 5, 12).toISOString(), context_code: 'course_1' }, ...more] : [], loading: false };
  },
}));
const { SyllabusSummary } = await import('./SyllabusSummary');

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  vi.setSystemTime(new Date(2026, 9, 5, 11));
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  more = [];
  work = events = null;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('SyllabusSummary', () => {
  it('tables the course’s dates: work due, linking into Courseline, and its events', () => {
    act(() => root.render(<MemoryRouter><SyllabusSummary courseId={1} /></MemoryRouter>));
    const rows = [...host.querySelectorAll('tbody tr')];
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain('Lab report');
    expect(rows[0].querySelector('a')!.getAttribute('href')).toBe('/courses/1/assignments/7');
    expect(rows[1].textContent).toContain('Midterm');
    expect(asked.at(-1)).toEqual(['course_1']);
  });

  it('gives the year of a date that is not in this one', () => {
    vi.setSystemTime(new Date(2027, 0, 8));
    act(() => root.render(<MemoryRouter><SyllabusSummary courseId={1} /></MemoryRouter>));
    expect(host.querySelector('tbody td')!.textContent).toBe('Fri, Oct 2, 2026');
  });

  it('says when loading them failed, never that there are none, and asks for both again', () => {
    const again = vi.fn();
    work = { data: undefined, error: new Error('Canvas had a server error.'), refetch: again };
    events = { data: undefined, error: new Error('Canvas had a server error.'), refetch: again };
    act(() => root.render(<MemoryRouter><SyllabusSummary courseId={1} /></MemoryRouter>));
    expect(host.textContent).toContain('Canvas had a server error.');
    expect(host.textContent).not.toContain('No dates');
    act(() => host.querySelector('button')!.click());
    expect(again).toHaveBeenCalledTimes(2);
  });

  it('shows the dates that did load under what failed', () => {
    events = { data: undefined, error: new Error('Canvas had a server error.'), refetch: vi.fn() };
    act(() => root.render(<MemoryRouter><SyllabusSummary courseId={1} /></MemoryRouter>));
    expect(host.textContent).toContain('Canvas had a server error.');
    expect(host.querySelectorAll('tbody tr')).toHaveLength(1);
  });

  it('lists them on a phone, each with its date and time under its name', () => {
    stubPhone();
    act(() => root.render(<MemoryRouter><SyllabusSummary courseId={1} /></MemoryRouter>));
    expect(host.querySelector('table')).toBeNull();
    const rows = [...host.querySelectorAll('li')].map((r) => r.textContent!);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatch(/^Lab report.*Oct 2 · Due \d/);
    expect(rows[1]).toMatch(/^Midterm.*Oct 5 · /);
    expect(host.querySelector('li a')!.getAttribute('href')).toBe('/courses/1/assignments/7');
  });

  describe('events of whole days', () => {
    beforeEach(() => {
      more = [
        { id: 11, title: 'Field trip', start_at: midnight(5), end_at: midnight(8), context_code: 'course_1' },
        { id: 12, title: 'Open day', start_at: midnight(9), end_at: midnight(10), context_code: 'course_1' },
      ];
    });
    const show = () => act(() => root.render(<MemoryRouter><SyllabusSummary courseId={1} /></MemoryRouter>));

    it('have their days and All day in the table, and the others their own day', () => {
      show();
      const rows = [...host.querySelectorAll('tbody tr')].map((r) => [...r.querySelectorAll('td')].map((c) => c.textContent!));
      expect(rows.map((r) => r.slice(0, 2))).toEqual([
        ['Fri, Oct 2', 'Lab report'],
        ['Mon, Oct 5 – Wed, Oct 7', 'Field trip'],
        ['Mon, Oct 5', 'Midterm'],
        ['Fri, Oct 9', 'Open day'],
      ]);
      expect([rows[1][2], rows[3][2]]).toEqual(['All day', 'All day']);
    });

    it('and in a phone’s list', () => {
      stubPhone();
      show();
      const rows = [...host.querySelectorAll('li')].map((r) => r.textContent!);
      expect(rows[1]).toBe('Field tripMon, Oct 5 – Wed, Oct 7 · All day');
      expect(rows[3]).toBe('Open dayFri, Oct 9 · All day');
    });
  });
});
