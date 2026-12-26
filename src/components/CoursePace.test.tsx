import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import type { Assignment } from '../api/types';
import { FADED_NAME } from '../lib/assignmentState';
import { CoursePace } from './CoursePace';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock('../hooks/useCanvasData', () => ({ useModules: () => ({ data: [] }), useMySubmission: () => ({}) }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 42 } }) }));
let isNew = (_: { id: number }): object | null => null;
vi.mock('../hooks/useReadState', () => ({ useNewFeedbackKind: () => (a: { id: number }) => isNew(a), resolveNewGrade: () => false }));

it('fades finished work, and only that, as the list by date does', () => {
  const work = (id: number, name: string, submission: object, due = '2020-01-01T10:00:00Z') => ({ id, name, course_id: 1, due_at: due, points_possible: 10, submission }) as unknown as Assignment;
  const host = document.createElement('div');
  const root = createRoot(host);
  act(() =>
    root.render(
      <MemoryRouter>
        <CoursePace courseId={1} assignments={[work(1, 'Lab', { workflow_state: 'graded', score: 8 }), work(2, 'Essay', { workflow_state: 'unsubmitted', missing: true }), work(3, 'Early', { workflow_state: 'submitted' }, '2999-01-01T10:00:00Z')]} />
      </MemoryRouter>,
    ),
  );
  const faded = [...host.querySelectorAll('li')].filter((li) => li.querySelector('a')!.classList.contains(FADED_NAME));
  expect(faded.map((li) => li.querySelector('a')!.textContent)).toEqual(['Lab', 'Early']); // also before it is due
  // One word for work not handed in: in the sum, on the unit and on the row.
  expect(host.textContent).toMatch(/^1 missing · \d+ days behind/);
  expect(host.querySelector('summary')!.textContent).toMatch(/1 missing$/);
  expect(host.textContent).not.toMatch(/\blate\b/);
  // The rest keep the heavier name, so gray is not the only difference.
  const heavy = [...host.querySelectorAll('li a')].filter((a) => a.classList.contains('font-medium'));
  expect(heavy.map((a) => a.textContent)).toEqual(['Essay']);
  // Missing without a due date: no "0 days behind".
  act(() => root.render(<MemoryRouter><CoursePace courseId={1} assignments={[{ ...work(5, 'Undated', { workflow_state: 'unsubmitted', missing: true }), due_at: null }]} /></MemoryRouter>));
  expect(host.querySelector('p')!.textContent).toBe('1 missing');
  // Past its date but not marked missing by Canvas: the row says so, and the unit how much is done.
  act(() => root.render(<MemoryRouter><CoursePace courseId={1} assignments={[work(4, 'On paper', { workflow_state: 'unsubmitted' })]} /></MemoryRouter>));
  expect(host.querySelector('li')!.textContent).toContain('Past due');
  expect(host.querySelector('summary')!.textContent).toMatch(/0 of 1 done$/);
  expect(host.textContent).not.toMatch(/missing|behind/);
  act(() => root.unmount());
});

it('says what is new on the work and marks its unit, and leaves this year out of the dates', () => {
  const year = new Date().getFullYear();
  const work = (id: number, name: string, due_at: string) => ({ id, name, course_id: 1, due_at, points_possible: 10, submission: { workflow_state: 'graded', score: 8 } }) as unknown as Assignment;
  const host = document.createElement('div');
  const root = createRoot(host);
  const show = (first: number) => act(() => root.render(<MemoryRouter><CoursePace courseId={1} assignments={[work(1, 'Lab', `${first}-01-10T12:00:00Z`), work(2, 'Essay', `${year}-01-20T12:00:00Z`)]} /></MemoryRouter>));
  isNew = (a) => (a.id === 1 ? { grade: true, comments: false } : null);
  show(year);
  const rows = [...host.querySelectorAll('li')].map((li) => li.textContent);
  expect(rows[0]).toContain('New grade');
  expect(rows[1]).not.toContain('New');
  expect(host.querySelector('summary')!.textContent).toContain('New grade or feedback');
  expect(host.querySelector('summary')!.textContent).toContain('Jan 10 – Jan 20');
  isNew = () => null;
  show(year - 1);
  expect(host.querySelector('summary')!.textContent).toContain(`Jan 10, ${year - 1} – Jan 20, ${year}`);
  expect(host.querySelector('summary')!.textContent).not.toContain('New');
  act(() => root.unmount());
});
