import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { CourseTabs } from './CourseTabs';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('../hooks/useCanvasData', () => ({
  useAssignments: () => ({ data: [{ id: 5, name: 'Midterm', quiz_id: 60, submission_types: ['online_quiz'] }] }),
  useCourseTabs: () => ({ data: [] }),
  useCourseSyllabus: () => ({}),
  useHasDiscussions: () => false,
  useNewInCourse: () => ({}),
}));

/** The highlighted tabs at an address. */
function current(at: string) {
  const host = document.createElement('div');
  const root = createRoot(host);
  act(() => root.render(<MemoryRouter initialEntries={[at]}><CourseTabs courseId={1} /></MemoryRouter>));
  const names = [...host.querySelectorAll('[aria-current="page"]')].map((a) => a.textContent);
  act(() => root.unmount());
  return names;
}

it('highlights the tab a quiz is listed in: Assignments when it is one, else Tools', () => {
  expect(current('/courses/1/quizzes/60/take')).toEqual(['Assignments']);
  expect(current('/courses/1/quizzes/70/take')).toEqual(['Tools']);
  expect(current('/courses/1/quizzes')).toEqual([]);
  expect(current('/courses/1')).toEqual(['Pages']);
});
