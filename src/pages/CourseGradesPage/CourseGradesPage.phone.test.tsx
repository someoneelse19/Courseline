// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AssignmentGroup, Course } from '../../api/types';
import { DataProvider } from '../../context/DataContext';
import { TrailProvider } from '../../context/TrailContext';
import { FADED_NAME } from '../../lib/assignmentState';
import { stubPhone } from '../../test/phoneScreen';
import { CourseGradesPage } from './CourseGradesPage';
import { dropdown } from '../../test/select';

// The Grades tab on a phone: the grade card with links to the rest, each a screen that Back leaves, and the filter menu.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const course = { id: 9, name: 'Bio', enrollments: [{ type: 'student', enrollment_state: 'active', computed_current_score: 80 }] } as unknown as Course;
const work = (id: number, name: string, submission: object) => ({ id, name, course_id: 9, points_possible: 10, due_at: null, grading_type: 'points', submission_types: ['online_upload'], submission: { assignment_id: id, ...submission } });
const more = [work(3, 'Lab three', { workflow_state: 'submitted' }), work(4, 'Lab four', { workflow_state: 'submitted', late: true })];
const groups = [
  { id: 90, name: 'Labs', position: 1, group_weight: 0, rules: {}, assignments: [work(1, 'Lab one', { workflow_state: 'graded', score: 8 }), work(2, 'Lab two', { workflow_state: 'unsubmitted', missing: true }), ...more] },
] as unknown as AssignmentGroup[];
let periods: { id: number; title: string }[] = [];
let noWork = false;
const query = <T,>(d: T) => ({ data: d, error: null, refetch: vi.fn(), isLoading: false });
vi.mock('../../hooks/useCanvasData', () => ({
  useCourse: () => query(course),
  useAssignmentGroups: () => query(noWork ? [] : groups),
  useGradingPeriods: () => query(periods),
  usePeriodGrades: () => query(null),
  useGradingStandard: () => query(null),
}));
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ source: 'token', user: { id: 42, name: 'Me' } }), useApi: () => ({}) }));
vi.mock('../../hooks/useReadState', () => ({ useNewFeedbackKind: () => (a: { id: number }) => (a.id === 1 ? 'grade' : null), useOpenFeedback: () => ({}), resolveNewGrade: () => false }));

let el: HTMLElement;
let root: ReturnType<typeof createRoot>;
let screen: ReturnType<typeof stubPhone>;
const show = () =>
  act(async () =>
    root.render(
      <DataProvider>
        <MemoryRouter initialEntries={['/courses/9/grades']}>
          <TrailProvider>
            <Routes>
              <Route path="/courses/:courseId/grades" element={<CourseGradesPage />} />
            </Routes>
          </TrailProvider>
        </MemoryRouter>
      </DataProvider>,
    ),
  );
beforeEach(async () => {
  sessionStorage.clear();
  periods = [];
  noWork = false;
  screen = stubPhone();
  el = document.createElement('div');
  document.body.append(el);
  root = createRoot(el);
  await show();
});
afterEach(() => {
  act(() => root.unmount());
  el.remove();
  vi.unstubAllGlobals();
});

const click = (at: Element | null | undefined) => act(async () => void at!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })));
const link = (text: string) => [...el.querySelectorAll('a')].find((a) => a.textContent!.startsWith(text));
const headings = () => [...el.querySelectorAll('h2')].map((h) => h.textContent);

describe('CourseGradesPage on a phone', () => {
  it('opens on the grade, with the rest a screen each that Back leaves', async () => {
    expect(headings()).toEqual(['Current grade']);
    expect(link('Assignments')!.textContent).toContain('New feedback');
    for (const name of ['Work status', 'Grade over time', 'Assignments']) {
      await click(link(name));
      expect(headings()).toEqual([name]);
      await click(link('Grades'));
      expect(headings()).toEqual(['Current grade']);
    }
  });

  it('filters the assignments from a sheet, with how many each choice has', async () => {
    await click(link('Assignments'));
    const button = dropdown('Filter assignments')!;
    expect(button.textContent).toMatch(/^All · 4/);
    await click(button);
    expect(document.querySelector('[role="dialog"] [role="listbox"]')).not.toBeNull();
    const items = [...document.querySelectorAll<HTMLElement>('[role="option"]')];
    expect(items.map((i) => i.getAttribute('aria-selected'))).toEqual(['true', 'false', 'false', 'false']);
    expect(items[0].textContent).toMatch(/^All.*4$/);
    await click(items[2]);
    expect(document.querySelector('[role="listbox"]')).toBeNull();
    expect(document.activeElement).toBe(button);
    expect(el.querySelector('table')!.textContent).toContain('Lab two');
    expect(el.querySelector('table')!.textContent).not.toContain('Lab one');
  });

  it('says a state as the other lists do, with the names of finished work gray and its score not', async () => {
    await click(link('Assignments'));
    const row = (name: string) => link(name)!.closest('tr')!;
    expect(row('Lab two').textContent).toContain('Missing');
    expect(row('Lab three').textContent).toMatch(/Submitted(?! \(late\))/);
    expect(row('Lab four').textContent).toContain('Submitted (late)');
    expect(el.textContent).not.toContain('Awaiting grade');
    expect(['Lab one', 'Lab two', 'Lab three', 'Lab four'].map((n) => link(n)!.classList.contains(FADED_NAME))).toEqual([true, false, true, true]);
    expect([...row('Lab one').cells].find((c) => c.textContent!.includes('/ 10'))!.className).not.toContain(FADED_NAME);
  });

  it('has the grading period beside the title or the way back, and the headings only for a screen reader', async () => {
    periods = [{ id: 1, title: 'First term' }];
    await show();
    expect(el.querySelector('h2')!.parentElement!.contains(dropdown('Grading period')!)).toBe(true);
    await click(link('Assignments'));
    const picker = dropdown('Grading period')!;
    expect(picker.textContent).toMatch(/First term|All grading periods/);
    expect(el.textContent).not.toContain('Grading period'); // its name, not words beside it
    expect(link('Grades')!.parentElement!.parentElement!.contains(picker)).toBe(true);
    expect([...el.querySelectorAll('thead th')].map((th) => th.textContent)).toContain('Score');
  });

  it('keeps the grading period on the title’s line in a period with no graded assignments', async () => {
    periods = [{ id: 1, title: 'First term' }];
    noWork = true;
    await show();
    expect(headings()).toEqual(['Current grade']);
    expect(el.querySelector('h2')!.parentElement!.contains(dropdown('Grading period')!)).toBe(true);
    expect(el.textContent).toContain('No graded assignments');
  });

  it('shows everything at once when the phone is turned, and the same screen when it is turned back', async () => {
    await click(link('Work status'));
    await screen.turn(true);
    expect(headings()).toEqual(['Grade over time', 'Current grade', 'Work status', 'Assignments']);
    await screen.turn(false);
    expect(headings()).toEqual(['Work status']);
  });
});
