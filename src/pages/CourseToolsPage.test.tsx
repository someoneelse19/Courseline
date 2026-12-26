// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Assignment, Quiz } from '../api/types';
import { CourseToolsPage } from './CourseToolsPage';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const data: { assignments: Assignment[]; quizzes: Quiz[] | null } = { assignments: [], quizzes: [] };
const query = (d: unknown) => ({ data: d, error: undefined, refetch: vi.fn(), loading: false });
vi.mock('../hooks/useCanvasData', () => ({
  useCourseTabs: () => query([{ id: 'quizzes', label: 'Quizzes', type: 'internal', html_url: '/courses/1/quizzes', position: 3 }]),
  useAssignments: () => query(data.assignments),
  useCourseQuizzes: () => query(data.quizzes),
  useOutcomeResults: () => query(null),
  useConferences: () => query(null),
  useCollaborations: () => query(null),
}));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 5 }, source: 'token', baseUrl: 'https://school.test' }), useApi: () => ({}) }));
vi.mock('../components/ToolCard', () => ({ ToolCard: ({ name, detail }: { name: string; detail?: string }) => <span>{`${name}|${detail ?? ''}`}</span> }));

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
      <MemoryRouter initialEntries={['/courses/1/tools']}>
        <Routes>
          <Route path="/courses/:courseId/tools" element={<CourseToolsPage />} />
        </Routes>
      </MemoryRouter>,
    ),
  );
  cleanup = () => {
    act(() => root.unmount());
    el.remove();
  };
  return el;
}

describe('CourseToolsPage: quizzes', () => {
  it('lists practice quizzes and ungraded surveys, which are not assignments (bug 10)', async () => {
    data.assignments = [];
    data.quizzes = [
      { id: 1, title: 'Warm-up', quiz_type: 'practice_quiz', assignment_id: null },
      { id: 2, title: 'Course feedback', quiz_type: 'survey', assignment_id: null },
      { id: 3, title: 'Midterm', quiz_type: 'assignment', assignment_id: 30 }, // graded: comes from the assignments
    ];
    const el = await render();
    expect(el.textContent).toContain('Warm-up|Practice quiz');
    expect(el.textContent).toContain('Course feedback|Survey');
    expect(el.textContent).not.toContain('Midterm');
  });

  it('shows no quiz card when there are none and Canvas refuses the quiz list (hidden Quizzes tab)', async () => {
    data.assignments = [];
    data.quizzes = null;
    const el = await render();
    expect(el.querySelector('h2, h3')?.textContent).not.toBe('Quizzes');
    expect(el.textContent).not.toContain('Practice quiz');
    // No tools: nothing about how tools open.
    expect(el.textContent).toContain('This course has no tools');
    expect(el.textContent).not.toContain('opens in a new tab');
  });
});
