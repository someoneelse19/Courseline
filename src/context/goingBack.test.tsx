import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { installFetch, json, type Call } from '../test/fakeFetch';
import { AuthProvider } from './AuthContext';
import { LanguageProvider } from './LanguageContext';
import { PullProvider } from './PullContext';
import { ThemeProvider } from './ThemeContext';

// Going back in the whole app, with the browser's own history: from Grades to an assignment and back, on a phone and a
// computer, after a reload, and in the home-screen app after it was closed; and screens found as they were left.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const work = (id: number, name: string, score: number | null) => ({
  id,
  name,
  course_id: 1,
  due_at: '2026-10-01T21:59:00Z',
  points_possible: 10,
  submission_types: ['online_upload'],
  published: true,
  submission: score === null ? { workflow_state: 'unsubmitted' } : { workflow_state: 'graded', score, grade: String(score), submitted_at: '2026-10-01T10:00:00Z', graded_at: '2026-10-02T10:00:00Z' },
});
const list = [work(5, 'Lab report', 9), work(6, 'Essay', null)];

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
let standalone = false;

const media = (phone: boolean) =>
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('display-mode') ? standalone : query.includes('max-width') && phone,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));

// Screens load on demand: have the two here ready, so a busy computer does not time the tests out.
beforeAll(async () => void (await Promise.all([import('../pages/CourseGradesPage'), import('../pages/AssignmentDetailPage')])), 60_000);
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  standalone = false;
  localStorage.setItem('courseline.welcome', 'done');
  localStorage.setItem('theme', 'light');
  installFetch((c: Call) => {
    const p = c.url.pathname.replace(/^\/canvas-proxy/, '');
    const course = { id: 1, name: 'Biology', enrollments: [{ type: 'student', enrollment_state: 'active', computed_current_score: 90 }] };
    if (p === '/api/v1/users/self/profile') return json({ id: 42, name: 'Sam Student', short_name: 'Sam' });
    if (p === '/api/v1/courses') return json([course]);
    if (p === '/api/v1/courses/1') return json(course);
    if (p === '/api/v1/courses/1/assignments') return json(list);
    if (p === '/api/v1/courses/1/assignment_groups') return json([{ id: 1, name: 'Labs', position: 1, group_weight: 0, assignments: list }]);
    const one = /^\/api\/v1\/courses\/1\/assignments\/(\d+)$/.exec(p);
    if (one) return json(list.find((a) => a.id === Number(one[1])));
    return undefined;
  });
  host = document.createElement('div');
  document.body.appendChild(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  history.replaceState(null, '', '/');
});

const start = () => {
  // jsdom has nowhere to keep the encrypted token, so each start signs in from the plain one.
  localStorage.setItem('courseline.credentials', JSON.stringify({ baseUrl: 'https://school.test', token: 'T' }));
  root = createRoot(host);
  return act(async () =>
    root.render(
      <ThemeProvider>
        <AuthProvider>
          <BrowserRouter>
            <LanguageProvider>
              <PullProvider>
                <App />
              </PullProvider>
            </LanguageProvider>
          </BrowserRouter>
        </AuthProvider>
      </ThemeProvider>,
    ),
  );
};
/** A reload, or with `closed` the home-screen app closed and opened again on the same address with nothing behind it. */
const again = async (closed: boolean) => {
  act(() => root.unmount());
  if (closed) {
    sessionStorage.clear();
    history.replaceState(null, '', location.href); // the browser starts a new history: nothing of the app behind this
  }
  await start();
};
const wait = (ok: () => boolean, what: string) =>
  act(async () => {
    for (let i = 0; i < 500 && !ok(); i++) await new Promise((r) => setTimeout(r, 10));
    if (!ok()) throw new Error(`Never: ${what}. At ${location.pathname}: ${host.textContent}`);
  });
const has = (text: string) => wait(() => !!host.querySelector('main')?.textContent?.includes(text), text);
const back = () => [...host.querySelectorAll<HTMLAnchorElement>('main a')].find((a) => a.querySelector('svg path[d="m15 18-6-6 6-6"]'))!;
/** Where Back from the assignment lands: on a phone, the Grades screen the assignment was opened from. */
const grades = (phone: boolean) => (phone ? '/courses/1/grades?view=assignments' : '/courses/1/grades');
const at = (path: string) => wait(() => location.pathname + location.search === path, path);

async function fromGrades(phone: boolean) {
  media(phone);
  history.replaceState(null, '', '/courses/1/grades');
  await start();
  if (phone) {
    // A phone opens Grades on the grade card; the assignments are a screen of their own.
    await wait(() => !!host.querySelector('main a[href$="?view=assignments"]'), 'the link to the assignments');
    await act(async () => host.querySelector<HTMLElement>('main a[href$="?view=assignments"]')!.click());
    await at(grades(true));
  }
  await has('Lab report');
  await act(async () => {
    const row = [...host.querySelectorAll<HTMLElement>('main tr, main li')].find((r) => r.textContent?.includes('Lab report'))!;
    if (phone) (row.querySelector('td') ?? row).click();
    else (row.querySelector<HTMLElement>('a') ?? row).click();
  });
  if (!phone && location.pathname.endsWith('/grades')) await act(async () => host.querySelector<HTMLElement>('main a[href="/courses/1/assignments/5"]')!.click());
  await at('/courses/1/assignments/5');
  await wait(() => !!back(), 'the back link');
}

describe('from Grades to an assignment and back', () => {
  for (const phone of [true, false]) {
    const where = phone ? 'on a phone' : 'on a computer';
    it(`goes back to Grades ${where}`, async () => {
      await fromGrades(phone);
      expect(back().textContent).toBe('Grades');
      await act(async () => back().click());
      await at(grades(phone));
    }, 15_000);

    it(`goes back to Grades after a reload ${where}`, async () => {
      await fromGrades(phone);
      await again(false);
      await wait(() => !!back(), 'the back link');
      expect(back().textContent).toBe('Grades');
      await act(async () => back().click());
      await at(grades(phone));
    }, 15_000);
  }

  it('goes back to Grades after the home-screen app was closed', async () => {
    standalone = true;
    await fromGrades(true);
    await again(true);
    await wait(() => !!back(), 'the back link');
    expect(back().textContent).toBe('Grades');
    const go = vi.spyOn(history, 'go');
    await act(async () => back().click());
    await at(grades(true));
    expect(go).not.toHaveBeenCalled(); // that would leave the app
  }, 15_000);

  it('opens Grades in place when the browser does not go back', async () => {
    await fromGrades(true);
    vi.spyOn(history, 'go').mockImplementation(() => undefined);
    await wait(() => !!back(), 'the back link');
    expect(back().textContent).toBe('Grades');
    await act(async () => back().click());
    await at(grades(true));
  }, 15_000);
});
