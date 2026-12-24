// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Assignment, AssignmentGroup, Course } from '../../api/types';
import { DataProvider } from '../../context/DataContext';
import { CourseGradesPage } from './CourseGradesPage';
import { choose, dropdown, optionsOf } from '../../test/select';

// Grades area: letter grades on the Grades screen. A letters-only course (restrict_quantitative_data) shows letters
// instead of points and percentages, with a what-if by letter; otherwise the what-if shows the letter beside the percent.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const data: { course: Course | undefined; groups: AssignmentGroup[] | undefined } = { course: undefined, groups: undefined };
const query = <T,>(d: T | undefined) => ({ data: d, error: null, refetch: vi.fn(), isLoading: false });
vi.mock('../../hooks/useCanvasData', () => ({
  useCourse: () => query(data.course),
  useAssignmentGroups: () => query(data.groups),
  useGradingPeriods: () => query([]),
  usePeriodGrades: () => query(null),
  useGradingStandard: () => query(null),
  useMySubmission: () => query(undefined),
}));
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ source: 'token', user: { id: 42, name: 'Me' } }), useApi: () => ({}) }));
vi.mock('../../hooks/useReadState', () => ({ useNewFeedbackKind: () => () => null, useOpenFeedback: () => ({}), resolveNewGrade: () => false }));

let cleanup: (() => void) | null = null;
afterEach(() => {
  cleanup?.();
  cleanup = null;
});

async function render() {
  const el = document.createElement('div');
  document.body.append(el);
  const root = createRoot(el);
  await act(async () =>
    root.render(
      <DataProvider>
        <MemoryRouter initialEntries={['/courses/9/grades']}>
          <Routes>
            <Route path="/courses/:courseId/grades" element={<CourseGradesPage />} />
          </Routes>
        </MemoryRouter>
      </DataProvider>,
    ),
  );
  cleanup = () => {
    act(() => root.unmount());
    el.remove();
  };
  return el;
}

const assignment = (id: number, name: string, submission: object) =>
  ({ id, name, course_id: 9, points_possible: 10, due_at: null, grading_type: 'points', submission_types: ['online_upload'], submission: { assignment_id: id, workflow_state: 'graded', ...submission } }) as unknown as Assignment;
const groupsOf = (assignments: Assignment[]): AssignmentGroup[] => [{ id: 90, name: 'Labs', position: 1, group_weight: 0, rules: {}, assignments } as AssignmentGroup];
const courseWith = (more: object, enrollment: object) =>
  ({ id: 9, name: 'Bio', apply_assignment_group_weights: false, ...more, enrollments: [{ type: 'student', enrollment_state: 'active', ...enrollment }] }) as unknown as Course;

function type(input: HTMLInputElement, value: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

describe('a letters-only course on the Grades screen', () => {
  it('shows letters, never points or percentages, and a what-if by letter', async () => {
    // Canvas sends the letter and no score on the first; the second has a score.
    data.groups = groupsOf([assignment(1, 'Lab 1', { grade: 'A' }), assignment(2, 'Lab 2', { grade: 'C-', score: 7 })]);
    data.course = courseWith({ restrict_quantitative_data: true }, { computed_current_grade: 'B' });
    const el = await render();
    const text = el.textContent ?? '';
    expect(text).toContain('This course shows letter grades only.');
    expect(text).toContain('This course shows letter grades only, so there is no grade over time to show.');
    expect(text).not.toContain('/ 10');
    expect(text).not.toMatch(/\d+\.\d%/);
    expect(text).not.toContain('Class percentile');
    const cells = [...el.querySelectorAll('tbody tr')].map((r) => r.textContent ?? '');
    expect(cells.find((c) => c.includes('Lab 1'))).toContain('A');
    expect(cells.find((c) => c.includes('Lab 2'))).toContain('C-');
    // The ring holds Canvas's letter.
    const card = [...el.querySelectorAll('section')].find((x) => x.textContent?.startsWith('Current grade'))!;
    expect(card.querySelector('.tabular-nums')?.textContent).toBe('B');

    const select = dropdown('What-if letter for Lab 2')!;
    expect(await optionsOf(select)).toContain('A-');
    await choose(select, 'A');
    const bar = el.querySelector('[role="status"]')?.textContent ?? '';
    expect(bar).toContain('What-if: current A');
    expect(bar).not.toContain('%');
  });
});

describe('a course with letters and percentages', () => {
  it('shows the what-if letter beside the percentage', async () => {
    data.groups = groupsOf([assignment(1, 'Lab 1', { grade: '8', score: 8 })]);
    data.course = courseWith({}, { computed_current_score: 80, computed_current_grade: 'B-' });
    const el = await render();
    expect(el.textContent).toContain('B-');
    type(el.querySelector<HTMLInputElement>('input[aria-label="What-if score for Lab 1"]')!, '9.5');
    expect(el.querySelector('[role="status"]')?.textContent).toContain('95.0% (A)');
  });

  it.each(['9.5', '9,5'])('takes a what-if score typed as %s, and leaves it as typed', async (text) => {
    data.groups = groupsOf([assignment(1, 'Lab 1', { grade: '8', score: 8 })]);
    data.course = courseWith({}, { computed_current_score: 80 });
    const el = await render();
    const field = el.querySelector<HTMLInputElement>('input[aria-label="What-if score for Lab 1"]')!;
    type(field, text.slice(0, 2)); // "9," on the way
    expect(field.value).toBe(text.slice(0, 2));
    type(field, text);
    expect(field.value).toBe(text);
    expect(el.querySelector('[role="status"]')?.textContent).toContain('95.0%');
    type(field, 'x');
    expect(field.value).toBe(text);
    type(field, '');
    expect(field.value).toBe('');
    expect(el.querySelector('[role="status"]')?.textContent ?? '').not.toContain('95.0%');
  });

  it('shows no letters where the course uses none', async () => {
    data.groups = groupsOf([assignment(1, 'Lab 1', { grade: '8', score: 8 })]);
    data.course = courseWith({}, { computed_current_score: 80 });
    const el = await render();
    type(el.querySelector<HTMLInputElement>('input[aria-label="What-if score for Lab 1"]')!, '9.5');
    expect(el.querySelector('[role="status"]')?.textContent).not.toContain('(A)');
  });
});
