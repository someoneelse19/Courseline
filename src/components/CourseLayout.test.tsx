import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Course, CourseTab } from '../api/types';
import { courseHome, CourseLayout } from './CourseLayout';
import { stubPhone } from '../test/phoneScreen';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let course: Partial<Course> = {};
let courseState: { data?: undefined; error?: Error } | null = null; // still loading, or failed
let visible: { id: number; name: string }[] = [];
let tabs: { data?: CourseTab[]; error?: Error } = {};
let syllabusBody: string | null = '<p>Week by week</p>';
vi.mock('../hooks/useCanvasData', () => ({
  useCourse: () => courseState ?? { data: { id: 3, name: 'Biology', ...course } },
  useVisibleCourses: () => ({ data: visible }),
  useCourseTabs: () => tabs,
  useCourseSyllabus: (_id: number, enabled: boolean) => ({ data: enabled ? { syllabus_body: syllabusBody } : undefined }),
}));
vi.mock('./CourseTabs', () => ({ CourseTabs: () => null }));
vi.mock('./CourseSearch', () => ({ CourseSearch: () => null }));
vi.mock('../hooks/useRecordVisit', () => ({ useRecordVisit: () => {}, courseTabTitle: () => null }));

const tab = (id: string, hidden = false) => ({ id, label: id, type: 'internal', html_url: `/courses/3/${id}`, hidden });

describe('courseHome', () => {
  it('follows the Canvas home page, and Pages for anything else', () => {
    expect(courseHome(3, 'assignments', {})).toBe('/courses/3/assignments');
    expect(courseHome(3, 'modules', {})).toBeNull();
    expect(courseHome(3, 'wiki', {})).toBeNull();
    expect(courseHome(3, undefined, {})).toBeNull();
  });

  it('opens the syllabus only when the course menu has it (or cannot be read) and the course wrote one', () => {
    expect(courseHome(3, 'syllabus', {})).toBeUndefined(); // the menu is still loading
    expect(courseHome(3, 'syllabus', { tabs: [tab('syllabus')] })).toBeUndefined(); // the syllabus is still loading
    expect(courseHome(3, 'syllabus', { tabs: [tab('syllabus')], syllabusEmpty: false })).toBe('/courses/3/syllabus');
    expect(courseHome(3, 'syllabus', { tabs: [tab('syllabus')], syllabusEmpty: true })).toBeNull();
    expect(courseHome(3, 'syllabus', { tabs: [tab('syllabus', true)] })).toBeNull();
    expect(courseHome(3, 'syllabus', { failed: true, syllabusEmpty: false })).toBe('/courses/3/syllabus');
  });
});

describe('CourseLayout', () => {
  let host: HTMLElement;
  let root: ReturnType<typeof createRoot>;
  let where = '';
  let go: (to: string | number) => void = () => {};
  function Spy({ name }: { name: string }) {
    const loc = useLocation();
    go = useNavigate() as (to: string | number) => void;
    where = `${name} ${loc.pathname}${loc.search}`;
    return null;
  }
  beforeEach(() => {
    course = {};
    courseState = null;
    visible = [];
    syllabusBody = '<p>Week by week</p>';
    tabs = { data: [] };
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });
  const render = (at: string) =>
    act(async () =>
      root.render(
        <MemoryRouter initialEntries={[at]}>
          <Routes>
            <Route path="courses/:courseId" element={<CourseLayout />}>
              <Route index element={<Spy name="pages" />} />
              <Route path="assignments" element={<Spy name="assignments" />} />
              <Route path="syllabus" element={<Spy name="syllabus" />} />
            </Route>
          </Routes>
        </MemoryRouter>,
      ),
    );

  it('opens the Assignments tab on arrival, but the Pages tab stays when clicked afterwards', async () => {
    course = { default_view: 'assignments' };
    await render('/courses/3');
    expect(where).toBe('assignments /courses/3/assignments');
    await act(async () => go('/courses/3'));
    expect(where).toBe('pages /courses/3');
  });

  it('comes back to the Pages tab after leaving the course from it', async () => {
    course = { default_view: 'assignments' };
    await render('/courses/3');
    await act(async () => go('/courses/3'));
    await act(async () => go('/courses/4/syllabus'));
    await act(async () => go(-1));
    expect(where).toBe('pages /courses/3');
  });

  it('keeps the tab, and what is typed in it, when a phone is turned', async () => {
    const screen = stubPhone();
    course = { default_view: 'assignments' };
    await act(async () =>
      root.render(
        <MemoryRouter initialEntries={['/courses/3/people']}>
          <Routes>
            <Route path="courses/:courseId" element={<CourseLayout />}>
              <Route path="people" element={<input />} />
            </Route>
          </Routes>
        </MemoryRouter>,
      ),
    );
    const field = host.querySelector('input')!;
    await screen.turn(true);
    expect(host.querySelector('input')).toBe(field);
    await screen.turn(false);
    expect(host.querySelector('input')).toBe(field);
    vi.unstubAllGlobals();
  });

  it('on a phone names the course while it loads or fails, as the sidebar does, and has one title', async () => {
    const screen = stubPhone();
    visible = [{ id: 3, name: 'Biology' }];
    courseState = {};
    await render('/courses/3/assignments');
    expect(host.querySelector('h1')?.textContent).toBe('Biology');
    courseState = { error: new Error('Canvas is down') };
    await render('/courses/3/assignments');
    expect(host.querySelector('h1')?.textContent).toBe('Biology');
    expect(host.textContent).toContain('Canvas is down');
    courseState = null;
    await render('/courses/3/assignments');
    expect([...host.querySelectorAll('h1')].map((h) => h.textContent)).toEqual(['Biology']);
    await screen.turn(true);
    expect([...host.querySelectorAll('h1')].map((h) => h.textContent)).toEqual(['Biology']);
    vi.unstubAllGlobals();
  });

  it('links the grade to the Grades tab, on a phone too, but not when the teacher hides the total', async () => {
    const link = () => host.querySelector('a[href="/courses/3/grades"]');
    await render('/courses/3/assignments');
    expect(link()!.textContent).toContain('Current grade');
    const screen = stubPhone();
    await render('/courses/3/syllabus');
    await screen.turn(false);
    expect(link()!.textContent).toContain('Current grade');
    course = { hide_final_grades: true };
    await render('/courses/3/assignments');
    expect(link()).toBeNull();
    vi.unstubAllGlobals();
    await render('/courses/3/syllabus');
    expect([link(), host.textContent!.includes('Current grade')]).toEqual([null, true]);
  }, 15_000);

  it('keeps a ?page= link on Pages', async () => {
    course = { default_view: 'assignments' };
    await render('/courses/3?page=intro');
    expect(where).toBe('pages /courses/3?page=intro');
  });

  it('opens the syllabus when the menu has it', async () => {
    course = { default_view: 'syllabus' };
    tabs = { data: [tab('syllabus')] };
    await render('/courses/3');
    expect(where).toBe('syllabus /courses/3/syllabus');
  });

  it('stays on Pages when the syllabus is the home page but the course never wrote one', async () => {
    course = { default_view: 'syllabus' };
    tabs = { data: [tab('syllabus')] };
    syllabusBody = '<p> </p>';
    await render('/courses/3');
    expect(where).toBe('pages /courses/3');
  });
});
