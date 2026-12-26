import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { AuthProvider } from '../context/AuthContext';
import { LanguageProvider } from '../context/LanguageContext';
import { PullProvider } from '../context/PullContext';
import { ThemeProvider } from '../context/ThemeContext';
import { installFetch, json } from '../test/fakeFetch';
import { canvasPath } from '../test/fakeCanvas';

// What every page about one thing has in common: one <h1>, and a way back also when Canvas does not give the thing.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const post = { id: 92, title: 'Who brings the slides?', message: '<p>Tell us here.</p>', posted_at: '2026-10-02T10:00:00Z', discussion_subentry_count: 0, author: { display_name: 'Ana' } };
const routes: Record<string, unknown> = {
  '/api/v1/users/self/profile': { id: 42, name: 'Sam Student', short_name: 'Sam' },
  '/api/v1/courses': [{ id: 1, name: 'Biology', enrollments: [] }],
  '/api/v1/courses/1': { id: 1, name: 'Biology', enrollments: [] },
  '/api/v1/courses/1/discussion_topics': [post],
  '/api/v1/folders/4': { id: 4, name: 'Notes', full_name: 'my files/Notes', parent_folder_id: 1 },
  '/api/v1/folders/4/folders': [],
  '/api/v1/folders/4/files': [],
  '/api/v1/groups/7': { id: 7, name: 'Lab team' },
  '/api/v1/groups/7/discussion_topics': [post],
  '/api/v1/groups/7/discussion_topics/92': post,
};

/** Canvas stops answering, but for what is sent to it. */
let gone = false;
let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem('courseline.credentials', JSON.stringify({ baseUrl: 'https://school.test', token: 'T' }));
  localStorage.setItem('courseline.welcome', 'done');
  gone = false;
  installFetch((c) => {
    const path = canvasPath(c.url);
    if (c.init?.method === 'POST') return json({ id: 9 });
    if (gone) return json({ errors: [{ message: 'Not now' }] }, { status: 500 });
    if (c.url.searchParams.get('only_announcements') === 'true') return json({ errors: [{ message: 'Not here' }] }, { status: 500 });
    return path in routes ? json(routes[path]) : json({ errors: [{ message: 'Not here' }] }, { status: 404 });
  });
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});
afterEach(async () => {
  // The code of the screen, before the test ends: React warns about what arrives later.
  for (let i = 0; i < 200 && host.querySelector('.animate-spin'); i++) await act(() => new Promise((r) => setTimeout(r, 10)));
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});
async function show(at: string, text: string) {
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
  const main = () => host.querySelector('main');
  for (let i = 0; i < 400 && !main()?.textContent!.includes(text); i++) await act(() => new Promise((r) => setTimeout(r, 10)));
  expect(main()!.textContent).toContain(text);
  return main()!;
}

describe('the title of a post', () => {
  it.each(['/groups/7/discussions/92', '/communities/1/discussions/92'])('is the title of the page at %s', async (at) => {
    const main = await show(at, 'Tell us here.');
    expect([...main.querySelectorAll('h1')].map((h) => h.textContent)).toEqual([post.title]);
  }, 15_000);

  it("comes under the course's in a course", async () => {
    const main = await show('/courses/1/discussions/92', 'Tell us here.');
    expect([...main.querySelectorAll('h1')].map((h) => h.textContent)).toEqual(['Biology']);
    expect([...main.querySelectorAll('h2')].map((h) => h.textContent)).toContain(post.title);
  }, 15_000);
});

describe('something Canvas does not give', () => {
  it.each([
    ['an assignment', '/courses/1/assignments/5', '/courses/1/assignments', 'Assignments'],
    ['a peer review', '/courses/1/assignments/5/peer-reviews/user-7', '/courses/1/assignments/5', 'Back to the assignment'],
    ['a quiz', '/courses/1/quizzes/70/take', '/courses/1/tools', 'Tools'],
    ['a quiz link', '/courses/1/quizzes/70', '/courses/1', 'Pages'],
    ['a post in a group', '/groups/9/discussions/92', '/groups/9', 'Groups'],
    ['a post in a course', '/courses/1/announcements/92', '/courses/1/announcements', 'Announcements'],
    ['a post in a community', '/communities/1/announcements/92', '/communities/1', 'Biology'],
    ['a group', '/groups/9', '/groups', 'Groups'],
    ['a community', '/communities/9', '/communities', 'Communities'],
    ['a folder', '/files?folder=3', '/files', 'My files'],
  ])('%s: one way back, above what went wrong', async (_, at, to, label) => {
    const main = await show(at, 'Something went wrong');
    const links = [...main.querySelectorAll('a')].filter((a) => a.getAttribute('href') === to && !a.closest('[data-course-header]'));
    expect(links).toHaveLength(1);
    expect(links[0].textContent).toBe(label);
    const wrong = [...main.querySelectorAll('p')].find((p) => p.textContent === 'Something went wrong')!;
    expect(links[0].compareDocumentPosition(wrong) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  }, 15_000);

  it('a folder on screen that does not load again keeps its own way back, and no other', async () => {
    const main = await show('/files?folder=4', 'This folder is empty.');
    const button = (name: string) => [...main.querySelectorAll('button')].find((b) => b.textContent!.trim() === name)!;
    await act(async () => button('New folder').click());
    const input = main.querySelector<HTMLInputElement>('input[aria-label="Folder name"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'Labs');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    gone = true;
    await act(async () => button('Create').click()); // which loads the folder again
    for (let i = 0; i < 400 && !main.textContent!.includes('Something went wrong'); i++) await act(() => new Promise((r) => setTimeout(r, 10)));
    expect(main.textContent).toContain('Something went wrong');
    expect(main.querySelector('h1')!.textContent).toBe('Notes');
    expect([...main.querySelectorAll('a')].filter((a) => a.getAttribute('href') === '/files')).toHaveLength(1);
  }, 15_000);
});
