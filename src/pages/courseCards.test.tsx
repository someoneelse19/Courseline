import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Assignment, Course } from '../api/types';
import { DataProvider } from '../context/DataContext';
import { stubPhone } from '../test/phoneScreen';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const course = (id: number, name: string, more: Partial<Course> = {}) =>
  ({ id, name, course_code: `C${id}`, term: { id: 1, name: 'Autumn' }, enrollments: [{ type: 'student', computed_current_score: 91 }], ...more }) as Course;
const biology = course(1, 'Biology');
const history = course(2, 'History');
const essay = { id: 7, name: 'Essay', course_id: 1, due_at: new Date(Date.now() + 86_400_000).toISOString() } as Assignment;

vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ source: 'token', baseUrl: 'https://school.test', user: { id: 1, name: 'Ana' } }), useApi: () => ({}) }));
vi.mock('../components/icons', async (original) => ({ ...(await original<object>()), CourseIcon: () => null }));
vi.mock('../hooks/useCanvasData', async (original) => ({
  ...(await original<object>()),
  useVisibleCourses: () => ({ data: [biology, history] }),
  useCourseColors: () => () => '#2563eb',
  useAssignmentGroups: (id: number) => ({ data: [{ id, name: 'Work', assignments: id === 1 ? [essay] : [] }] }),
  useMissingSubmissions: () => ({ data: [] }),
  usePlannerItems: () => ({ data: [] }),
  useActivity: () => ({ stream: { data: null }, summary: { data: null } }),
}));
const { DashboardPage } = await import('./DashboardPage');
const { CourseCard } = await import('../components/CourseCard');

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});
const show = (what: React.ReactElement) => act(async () => root.render(<DataProvider><MemoryRouter>{what}</MemoryRouter></DataProvider>));

describe("the dashboard's cards", () => {
  /** A course's card, from its name's link. */
  const card = (id: number) => host.querySelector(`h2 a[href="/courses/${id}"]`)!.closest('h2')!.parentElement!.parentElement!.parentElement!;

  it('on a phone say that nothing is due under the name, once, and still lead to the course and its grades', async () => {
    const screen = stubPhone();
    await show(<DashboardPage />);
    const underName = () => card(2).querySelector('h2')!.parentElement!.textContent;
    expect(underName()).toBe('HistoryNothing due soon.');
    expect(card(2).textContent!.match(/Nothing due soon/g)).toHaveLength(1);
    expect(card(2).querySelector('h3')).toBeNull();
    expect(card(2).querySelector('a[href="/courses/2/grades"]')).not.toBeNull();
    expect(card(1).querySelector('a[href="/courses/1/assignments/7"]')).not.toBeNull();

    await screen.turn(true);
    expect(underName()).toBe('History');
    expect(card(2).querySelector('h3')!.textContent).toBe('Upcoming assignments');
    expect(card(2).textContent!.match(/Nothing due soon/g)).toHaveLength(1);
  });
});

describe("a course's card in the list", () => {
  it('on a phone shows the grade alone beside the code, and still names it for a screen reader', async () => {
    const screen = stubPhone();
    await show(<CourseCard course={biology} />);
    const seen = host.querySelector('[aria-hidden="true"]:not(svg):not(div)')!;
    expect(seen.textContent).toMatch(/^91/);
    expect(host.querySelector('.sr-only')!.textContent).toMatch(/^Grade: 91/);

    await screen.turn(true);
    expect(host.querySelector('.sr-only')).toBeNull();
    expect(host.textContent).toContain('Grade: 91');
  });

  it('says that the teacher hides the total, on a phone too', async () => {
    stubPhone();
    await show(<CourseCard course={course(3, 'Art', { hide_final_grades: true })} />);
    expect(host.textContent).toContain('Course total hidden by your teacher');
    expect(host.textContent).not.toContain('Grade:');
  });
});
