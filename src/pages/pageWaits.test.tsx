import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useNavigate, type NavigateFunction } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { AuthProvider } from '../context/AuthContext';
import { LanguageProvider } from '../context/LanguageContext';
import { PullProvider } from '../context/PullContext';
import { ThemeProvider } from '../context/ThemeContext';
import { installFetch, json, type Call } from '../test/fakeFetch';

// What a page waits for before asking Canvas for its own data. A course page does not wait for the course record (the
// course list already carries it), and an announcement opened before its course's list is in does not wait for the list.
// The request that must not be waited on never answers here, so a page that waits for it never shows.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const never = () => new Promise<Response>(() => {});
const path = (c: Call) => c.url.pathname.replace(/^\/canvas-proxy/, '');
const announcement = {
  id: 50,
  title: 'Exam moved',
  message: '<p>Now on Friday</p>',
  posted_at: '2026-12-01T10:00:00Z',
  last_reply_at: '2026-12-02T10:00:00Z',
  discussion_subentry_count: 1,
  is_announcement: true,
  author: { display_name: 'Dr. Ruiz' },
};

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
let calls: Call[];
let go: NavigateFunction = () => {};
/** The course's announcements list: answers, or never does. */
let listAnswers = true;

function Nav() {
  go = useNavigate();
  return null;
}

beforeEach(() => {
  listAnswers = true;
  localStorage.clear();
  localStorage.setItem('courseline.credentials', JSON.stringify({ baseUrl: 'https://school.test', token: 'T' }));
  localStorage.setItem('courseline.welcome', 'done'); // past the first run
  localStorage.setItem('theme', 'light');
  ({ calls } = installFetch((c) => {
    const p = path(c);
    if (p === '/api/v1/users/self/profile') return json({ id: 42, name: 'Sam Student' });
    if (p === '/api/v1/courses' && c.url.searchParams.get('enrollment_state') === 'active') return json([{ id: 1, name: 'Biology', enrollments: [] }]);
    if (p === '/api/v1/courses/1' && c.url.searchParams.getAll('include[]').includes('total_scores')) return never(); // the course record on its own
    if (p === '/api/v1/courses/1/users') return json([{ id: 5, name: 'Ana Pérez', enrollments: [{ type: 'StudentEnrollment' }] }]);
    if (p === '/api/v1/courses/1/discussion_topics' && c.url.searchParams.get('only_announcements') === 'true') return listAnswers ? json([announcement]) : never();
    if (p === '/api/v1/courses/1/discussion_topics/50') return json(announcement);
    if (p === '/api/v1/courses/1/discussion_topics/50/view')
      return json({ participants: [{ id: 5, display_name: 'Ana Pérez' }], view: [{ id: 500, user_id: 5, message: '<p>Thanks for the heads-up</p>', created_at: '2026-12-02T10:00:00Z' }] });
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
                <Nav />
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

const asked = (p: string) => calls.some((c) => path(c) === p);

describe('a course page', () => {
  it('opens from the course list without waiting for the course on its own', async () => {
    await show('/settings');
    await until('Biology'); // the course list is in
    await act(async () => go('/courses/1/people'));
    await until('Current grade', 'Ana Pérez');
    // The course record (getCourse) is never asked for. (The syllabus is: with no course menu here, the tabs look for one.)
    expect(calls.some((c) => path(c) === '/api/v1/courses/1' && c.url.searchParams.getAll('include[]').includes('total_scores'))).toBe(false);
  }, 15_000);
});

describe('an announcement', () => {
  it('opened before its course’s list is in, shows the post and its replies without waiting for the list', async () => {
    await show('/settings');
    await until('Biology');
    listAnswers = false;
    await act(async () => go('/courses/1/announcements/50'));
    await until('Exam moved', 'Now on Friday', 'Thanks for the heads-up');
    expect(asked('/api/v1/courses/1/discussion_topics/50')).toBe(true);
  }, 15_000);

  it('opened from its course’s list, is not asked for again', async () => {
    await show('/settings');
    await until('Biology');
    await act(async () => go('/courses/1/announcements'));
    await until('Exam moved');
    await act(async () => go('/courses/1/announcements/50'));
    await until('Now on Friday', 'Thanks for the heads-up');
    expect(asked('/api/v1/courses/1/discussion_topics/50')).toBe(false);
  }, 15_000);
});
