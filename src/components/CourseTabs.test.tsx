import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import { CourseTabs } from './CourseTabs';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const quiz = { id: 5, name: 'Midterm', quiz_id: 60, submission_types: ['online_quiz'] };
type Answer = { data?: unknown; error?: Error };
let canvas: { menu: Answer; assignments: Answer; syllabus: Answer; discussions?: boolean };
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ baseUrl: 'https://school.test', user: { id: 42 } }) }));
vi.mock('../hooks/useCanvasData', () => ({
  useAssignments: () => canvas.assignments,
  useCourseTabs: () => canvas.menu,
  useCourseSyllabus: (_: number, on: boolean) => (on ? canvas.syllabus : { data: null }),
  useHasDiscussions: (_: number, on: boolean) => (on ? canvas.discussions : undefined),
  useNewInCourse: () => ({}),
}));

beforeEach(() => {
  localStorage.clear();
  canvas = { menu: { data: [] }, assignments: { data: [quiz] }, syllabus: {} };
});

/** The tabs at an address: all, or only the highlighted ones. */
function tabs(at: string, which = 'a') {
  const host = document.createElement('div');
  const root = createRoot(host);
  act(() => root.render(<MemoryRouter initialEntries={[at]}><CourseTabs courseId={1} /></MemoryRouter>));
  const names = [...host.querySelectorAll(which)].map((a) => a.textContent);
  act(() => root.unmount());
  return names;
}
const current = (at: string) => tabs(at, '[aria-current="page"]');

it('highlights the tab a quiz is listed in: Assignments when it is one, else Tools', () => {
  expect(current('/courses/1/quizzes/60/take')).toEqual(['Assignments']);
  expect(current('/courses/1/quizzes/70/take')).toEqual(['Tools']);
  expect(current('/courses/1/quizzes')).toEqual([]);
  expect(current('/courses/1')).toEqual(['Pages']);
});

const ALWAYS = ['Pages', 'Assignments', 'Announcements', 'People', 'Files', 'Grades'];
const ALL = ['Pages', 'Assignments', 'Announcements', 'Discussions', 'People', 'Files', 'Syllabus', 'Grades', 'Tools'];
const loading = () => ({ menu: {}, assignments: {}, syllabus: {} });
const full = () => ({ menu: { data: [{ id: 'discussions' }, { id: 'syllabus' }] }, assignments: { data: [quiz] }, syllabus: { data: { syllabus_body: '<p>Plan</p>' } }, discussions: true });

it('shows the tabs a course had last time while Canvas has not answered, and drops one that is gone', () => {
  canvas = loading();
  expect(tabs('/courses/1')).toEqual(ALWAYS); // never opened here
  canvas = full();
  expect(tabs('/courses/1')).toEqual(ALL);
  canvas = loading();
  expect(tabs('/courses/1')).toEqual(ALL);
  // The menu is there, without the syllabus; the discussions are still on their way.
  canvas = { ...full(), menu: { data: [{ id: 'discussions' }] }, discussions: undefined };
  expect(tabs('/courses/1')).toEqual(ALL.filter((x) => x !== 'Syllabus'));
  canvas = { ...full(), menu: { data: [] }, assignments: { data: [] } };
  expect(tabs('/courses/1')).toEqual(ALWAYS);
  canvas = loading();
  expect(tabs('/courses/1')).toEqual(ALWAYS);
});

it('does not remember what a failed request leaves out', () => {
  canvas = full();
  tabs('/courses/1');
  canvas = { menu: { error: new Error('down') }, assignments: { error: new Error('down') }, syllabus: { error: new Error('down') }, discussions: true };
  expect(tabs('/courses/1')).toEqual([...ALWAYS.slice(0, 3), 'Discussions', ...ALWAYS.slice(3)]); // as without a memory
  canvas = loading();
  expect(tabs('/courses/1')).toEqual(ALL);
});

it('does not remember a tab only because its address is open', () => {
  canvas = { ...full(), menu: { data: [] }, assignments: { data: [] } };
  expect(tabs('/courses/1/quizzes/70/take')).toContain('Tools');
  canvas = loading();
  expect(tabs('/courses/1')).toEqual(ALWAYS);
});
