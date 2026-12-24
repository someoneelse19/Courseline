import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { AuthProvider } from '../context/AuthContext';
import { LanguageProvider } from '../context/LanguageContext';
import { PullProvider } from '../context/PullContext';
import { ThemeProvider } from '../context/ThemeContext';
import { installFetch, json, type Call } from '../test/fakeFetch';

// All assignments and the Calendar read Canvas's planner, not each course's assignment list; a school that refuses the
// planner, and work with no due date, still come from the course lists.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const today = new Date();
const due = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 12).toISOString();
const planned = [
  { plannable_type: 'assignment', plannable_id: 7, plannable_date: due, course_id: 1, html_url: '/courses/1/assignments/7', new_activity: false, submissions: {}, plannable: { id: 7, title: 'Lab report', points_possible: 10 } },
  { plannable_type: 'quiz', plannable_id: 90, plannable_date: due, course_id: 2, html_url: '/courses/2/quizzes/90', new_activity: true, submissions: { submitted: true, graded: true, posted_at: due }, plannable: { id: 90, assignment_id: 8, title: 'Unit quiz', points_possible: 20 } },
];
const path = (c: Call) => c.url.pathname.replace(/^\/canvas-proxy/, '');

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
let calls: Call[];
let planner = true;

beforeEach(() => {
  planner = true;
  localStorage.clear();
  localStorage.setItem('courseline.credentials', JSON.stringify({ baseUrl: 'https://school.test', token: 'T' }));
  localStorage.setItem('courseline.welcome', 'done');
  localStorage.setItem('theme', 'light');
  ({ calls } = installFetch((c) => {
    const p = path(c);
    if (p === '/api/v1/users/self/profile') return json({ id: 42, name: 'Sam Student' });
    if (p === '/api/v1/courses') return json([{ id: 1, name: 'Biology', enrollments: [] }, { id: 2, name: 'Chemistry', enrollments: [] }]);
    if (p === '/api/v1/planner/items' && c.url.searchParams.getAll('context_codes[]').length) {
      if (!planner) return json({ errors: [] }, { status: 403 });
      const [from, to] = ['start_date', 'end_date'].map((k) => new Date(`${c.url.searchParams.get(k)}T12:00:00`).getTime());
      return json(planned.filter((i) => Date.parse(i.plannable_date) >= from && Date.parse(i.plannable_date) <= to));
    }
    if (p === '/api/v1/users/self/missing_submissions') return json([]);
    if (p === '/api/v1/users/self/graded_submissions') return json([{ assignment_id: 8, score: 18, grade: '18' }]);
    if (p === '/api/v1/courses/1/assignments')
      return json([
        { id: 7, course_id: 1, name: 'Lab report', due_at: due, points_possible: 10, html_url: 'x' },
        { id: 9, course_id: 1, name: 'Reading log', due_at: null, points_possible: null, html_url: 'x' },
      ]);
    if (p === '/api/v1/courses/2/assignments') return json([]);
    return undefined;
  }));
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

const show = (at: string) =>
  act(async () =>
    root.render(
      <ThemeProvider>
        <AuthProvider>
          <MemoryRouter initialEntries={[at]}>
            <LanguageProvider>
              <PullProvider>
                <App />
              </PullProvider>
            </LanguageProvider>
          </MemoryRouter>
        </AuthProvider>
      </ThemeProvider>,
    ),
  );
async function until(...texts: string[]) {
  for (let i = 0; i < 400; i++) {
    if (texts.every((x) => host.textContent?.includes(x))) return;
    await act(() => new Promise((r) => setTimeout(r, 10)));
  }
  throw new Error(`Never showed ${JSON.stringify(texts)}. The page says: ${host.textContent}`);
}
const clickStarting = (text: string) => act(async () => [...host.querySelectorAll('button')].find((b) => b.textContent!.startsWith(text))!.click());
const perCourse = () => calls.filter((c) => /\/courses\/\d+\/assignments$/.test(path(c)));

describe('All assignments', () => {
  it('lists work from the planner with its score and new feedback, and asks no course for its list', async () => {
    await show('/assignments');
    await until('Lab report', 'Pending · 1', 'Done · 1');
    await clickStarting('Done');
    await until('Unit quiz', '18/20', 'New feedback');
    expect(host.querySelector('a[href$="/courses/2/assignments/8"]')).not.toBeNull();
    expect(perCourse()).toEqual([]);
    expect(calls.some((c) => path(c) === '/api/graphql')).toBe(false); // no read states asked for either
  });

  it('reads the courses for work with no due date when asked', async () => {
    await show('/assignments');
    await until('Lab report');
    expect(host.textContent).not.toContain('Reading log');
    await clickStarting('Show work with no due date');
    await until('Reading log', 'Pending · 2');
  });

  it('falls back to the course lists where the school refuses the planner', async () => {
    planner = false;
    await show('/assignments');
    await until('Lab report', 'Pending · 1');
    expect(perCourse()).toHaveLength(2);
  });
});

describe('Calendar', () => {
  it('shows the planner’s work, and reads undated work only when Undated is opened', async () => {
    await show('/calendar');
    await until('Lab report', 'Unit quiz', 'Undated');
    expect(perCourse()).toEqual([]);
    const card = [...host.querySelectorAll('details')].find((d) => d.textContent!.includes('Undated'))!;
    await act(async () => {
      card.open = true;
      card.dispatchEvent(new Event('toggle'));
    });
    await until('Reading log');
  });
});
