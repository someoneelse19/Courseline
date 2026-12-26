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
import { settled, watchRequests } from '../test/settled';

// The last visit's copies, by cache key (there is no IndexedDB here).
const kept = vi.hoisted(() => ({ copies: null as null | ((key: string) => unknown) }));
vi.mock('../lib/savedData', async (original) => ({
  ...(await original<typeof import('../lib/savedData')>()),
  openSavedData: () => (kept.copies ? { read: async (key: string) => kept.copies!(key), write: () => {}, start: () => () => {} } : null),
}));

// Screens while Canvas fails (its server answers 500), through the app: never "nothing here", and on the dashboard one
// message when everything fails.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });

const path = (c: Call) => c.url.pathname.replace(/^\/canvas-proxy/, '');
const course = (id: number, name: string) => ({ id, name, enrollments: [{ type: 'student', enrollment_state: 'active' }] });
const BASE: Record<string, unknown> = {
  '/api/v1/users/self/profile': { id: 42, name: 'Sam Student', short_name: 'Sam' },
  '/api/v1/courses': [course(1, 'Biology'), course(2, 'History')],
  '/api/v1/courses/1': course(1, 'Biology'),
  '/api/v1/courses/2': course(2, 'History'),
};
const essay = { id: 7, course_id: 1, name: 'Essay', due_at: new Date(Date.now() + 86_400_000).toISOString(), submission_types: ['online_upload'] };
const WORKS: Record<string, unknown> = {
  '/api/v1/courses/1/assignment_groups': [{ id: 1, name: 'Work', position: 1, assignments: [essay] }],
  '/api/v1/courses/2/assignment_groups': [],
  '/api/v1/planner/items': [],
  '/api/v1/users/self/missing_submissions': [],
  '/api/v1/users/self/activity_stream': [],
  '/api/v1/users/self/activity_stream/summary': [],
};

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
/** What Canvas answers now; anything else gets a 500 (a 404 under `gone`). */
let answers: Record<string, unknown>;
let gone: string;

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('courseline.credentials', JSON.stringify({ baseUrl: 'https://school.test', token: 'T' }));
  localStorage.setItem('courseline.welcome', 'done');
  answers = { ...BASE };
  gone = '';
  kept.copies = null;
  installFetch((c) => (path(c) in answers ? json(answers[path(c)]) : json({}, { status: gone && path(c).startsWith(gone) ? 404 : 500 })));
  watchRequests();
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

const pause = (ms: number) => act(() => new Promise((r) => setTimeout(r, ms)));
const ready = () => settled(pause, () => [...host.querySelectorAll('main [role=status]')].map((s) => s.textContent ?? 'spinner'));
const show = async (at: string) => {
  await act(async () =>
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
  await ready();
};
const page = () => host.querySelector('main')!;
const boxes = () => page().textContent!.split('Something went wrong').length - 1;
const again = () => [...page().querySelectorAll('button')].filter((b) => b.textContent === 'Try again');

describe('the dashboard', () => {
  it('says once that everything failed, and one Try again brings all of it back', async () => {
    await show('/');
    expect(boxes()).toBe(1);
    expect(again()).toHaveLength(1);
    expect(page().textContent).toContain('Biology');
    expect(page().textContent).toContain('History');
    for (const none of ['To do', 'Recent activity', 'Nothing', 'Upcoming assignments', 'Couldn’t load']) expect(page().textContent).not.toContain(none);

    Object.assign(answers, WORKS);
    await act(async () => again()[0].click());
    await ready();
    expect(boxes()).toBe(0);
    for (const back of ['To do', 'Nothing to do this week.', 'Essay', 'Nothing due soon.', 'Recent activity']) expect(page().textContent).toContain(back);
  });

  it('the last visit had nothing due: that is not said again while everything fails', async () => {
    kept.copies = (key) => (/^(assignmentGroups:|plannerItems:|missingSubmissions|activity)/.test(key) ? [] : undefined);
    await show('/');
    expect(boxes()).toBe(1);
    for (const none of ['Nothing', 'No recent']) expect(page().textContent).not.toContain(none);
  });

  it('the last visit had work due: it stays, under the message', async () => {
    kept.copies = (key) => (key === 'assignmentGroups:1' ? WORKS['/api/v1/courses/1/assignment_groups'] : undefined);
    await show('/');
    expect(boxes()).toBe(1);
    expect(page().textContent).toContain('Essay');
  });

  it('one course fails with an empty copy from the last visit: only the line', async () => {
    Object.assign(answers, WORKS, { '/api/v1/courses/2/assignment_groups': WORKS['/api/v1/courses/1/assignment_groups'] });
    delete answers['/api/v1/courses/1/assignment_groups'];
    kept.copies = (key) => (key === 'assignmentGroups:1' ? [] : undefined);
    await show('/');
    expect(page().textContent).toContain('Couldn’t load its assignments.');
    expect(page().textContent).not.toContain('Nothing due soon.');
  });

  it('one course fails with work from the last visit: it stays, with the line under it', async () => {
    Object.assign(answers, WORKS);
    delete answers['/api/v1/courses/1/assignment_groups'];
    kept.copies = (key) => (key === 'assignmentGroups:1' ? WORKS['/api/v1/courses/1/assignment_groups'] : undefined);
    await show('/');
    expect(page().textContent).toMatch(/Essay.*Couldn’t load its assignments\./);
    expect(again()).toHaveLength(1);
  });

  it('still down after Try again: the same message, never gone meanwhile', async () => {
    await show('/');
    act(() => again()[0].click());
    expect(boxes()).toBe(1);
    expect(page().textContent).toContain('Checking…');
    await ready();
    expect(boxes()).toBe(1);
    expect(again()).toHaveLength(1);
  });

  it('one request never answers: the message comes after a few seconds, and Try again can be pressed again', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const later = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
    let answer = () => {};
    installFetch((c) => {
      if (path(c) === '/api/v1/courses/1/assignment_groups') return new Promise((done) => (answer = () => done(json(WORKS['/api/v1/courses/1/assignment_groups']))));
      return path(c) in answers ? json(answers[path(c)]) : json({}, { status: 500 });
    });
    try {
      await show('/').catch(() => {}); // it never settles
      await later(3000);
      expect(boxes()).toBe(1);
      expect(again()).toHaveLength(1);
      expect(page().textContent).not.toContain('Couldn’t load');
      // Asked again, and it hangs again.
      act(() => again()[0].click());
      await later(1000);
      expect(again()).toHaveLength(0);
      await later(3000);
      expect(boxes()).toBe(1);
      expect(again()).toHaveLength(1);
      act(() => again()[0].click());
      await later(1000);
      expect(again()).toHaveLength(0);
      // It arrives after all: shown as usual, and the others say it themselves.
      answer();
      await later(100);
      expect(page().textContent).toContain('Essay');
      expect(page().textContent).toContain('Couldn’t load its assignments.');
    } finally {
      vi.useRealTimers();
    }
  });

  it('one course fails: its card says so in a line, with its own Try again', async () => {
    Object.assign(answers, WORKS);
    delete answers['/api/v1/courses/2/assignment_groups'];
    await show('/');
    expect(boxes()).toBe(0);
    expect(page().textContent).toContain('Couldn’t load its assignments. Try again');
    expect(again()).toHaveLength(1);
    expect(page().textContent).toContain('Essay');
    answers['/api/v1/courses/2/assignment_groups'] = [];
    await act(async () => again()[0].click());
    await ready();
    expect(page().textContent).not.toContain('Couldn’t load');
    expect(page().textContent).toContain('Nothing due soon.');
  });

  it('the missing work alone fails: To do says so, and not that there is nothing to do', async () => {
    Object.assign(answers, WORKS);
    delete answers['/api/v1/users/self/missing_submissions'];
    await show('/');
    expect(boxes()).toBe(1);
    expect(page().textContent).not.toContain('Nothing to do this week.');
  });
});

describe('the grades', () => {
  it('without the grading periods, a line by the grade says so, until they load', async () => {
    Object.assign(answers, WORKS);
    await show('/courses/1/grades');
    const line = 'Couldn’t load the grading periods';
    expect(page().textContent).toContain(line);
    answers['/api/v1/courses/1/grading_periods'] = { grading_periods: [] };
    await act(async () => again().find((b) => b.parentElement!.textContent!.includes(line))!.click());
    await ready();
    expect(page().textContent).not.toContain(line);
  });

  it('says nothing of them when Canvas refuses them', async () => {
    Object.assign(answers, WORKS);
    gone = '/api/v1/courses/1/grading_periods';
    await show('/courses/1/grades');
    expect(page().textContent).toContain('Current grade');
    expect(page().textContent).not.toContain('grading periods');
  });
});

describe('an assignment', () => {
  it('says when the files and comments of it did not load', async () => {
    answers['/api/v1/courses/1/assignments/7'] = { ...essay, submission: { id: 1, workflow_state: 'submitted', submitted_at: '2026-10-01T10:00:00Z', attempt: 1 } };
    await show('/courses/1/assignments/7');
    expect(page().textContent).toContain('Couldn’t load all of your submission. Try again');
  });

  it('nor says that there are no messages when the comments did not load; Try again keeps the focus in the card', async () => {
    answers['/api/v1/courses/1/assignments/7'] = { ...essay, submission: { id: 1, workflow_state: 'unsubmitted' } };
    await show('/courses/1/assignments/7');
    expect(page().textContent).toContain('Couldn’t load the feedback. Try again');
    expect(page().textContent).not.toContain('No messages yet.');
    expect(again()).toHaveLength(1);
    const card = again()[0].closest('section');
    answers['/api/v1/courses/1/assignments/7/submissions/self'] = { id: 1, workflow_state: 'unsubmitted', submission_comments: [{ id: 3, author_id: 9, author_name: 'Ms. Reed', comment: 'See me about this', created_at: '2026-10-01T10:00:00Z' }] };
    again()[0].focus();
    await act(async () => again()[0].click());
    await ready();
    expect(page().textContent).toContain('See me about this');
    expect(document.activeElement).toBe(card);
  });
});

describe('a community', () => {
  const parts = ['pages', 'modules', 'assignments', 'discussion_topics', 'files'].map((p) => `/api/v1/courses/2/${p}`);
  it('says that it could not be loaded, once, and not that it has nothing', async () => {
    await show('/communities/2');
    expect(boxes()).toBe(1);
    expect(page().textContent).not.toContain('nothing to show');
    for (const p of parts) answers[p] = [];
    await act(async () => again()[0].click());
    await ready();
    expect(boxes()).toBe(0);
  });

  it('has nothing when Canvas shows the student none of it', async () => {
    gone = '/api/v1/courses/2/';
    await show('/communities/2');
    expect(boxes()).toBe(0);
    expect(page().textContent).toContain('This community has nothing to show yet.');
  });
});
