import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../App';
import { AuthProvider } from '../../context/AuthContext';
import { LanguageProvider } from '../../context/LanguageContext';
import { PullProvider } from '../../context/PullContext';
import { ThemeProvider } from '../../context/ThemeContext';
import { installFetch, json, type Call } from '../../test/fakeFetch';

// Messages on a mailbox of three pages of 50: the list reads one page, older ones as the student asks, and a reload
// after a change reads only the pages shown, never the whole mailbox.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const path = (c: Call) => c.url.pathname.replace(/^\/canvas-proxy/, '');
/** Conversation n of the inbox, newest first: n = 1 is today, every next one a day older. */
const conversation = (n: number) => ({
  id: n,
  subject: `Subject ${n}`,
  workflow_state: 'read',
  last_message: `Message ${n}`,
  last_message_at: new Date(Date.UTC(2026, 11, 14) - n * 86_400_000).toISOString(),
  message_count: 1,
  starred: false,
  participants: [{ id: 42, name: 'Sam Student' }, { id: 5, name: 'Ana Pérez' }],
});

/** Submission comments, two pages; the last submission is a classmate's that the student reviewed. */
const submission = (id: number, over: object) => ({
  _id: String(id),
  userId: '42',
  unreadCommentCount: 0,
  assignment: { _id: String(id * 10), name: `Essay ${id}`, course: { _id: '7', name: 'History' } },
  commentsConnection: { nodes: [{ comment: `Comment ${id}`, createdAt: `2026-12-0${id}T09:00:00Z`, author: { _id: '5', name: 'Ana  Pérez' } }] },
  ...over,
});
const commentPage = ({ userId, after }: { userId?: string; after: string | null }) => ({
  legacyNode: userId !== '42' ? null : {
    viewableSubmissionsConnection: after
      ? { nodes: [submission(3, { unreadCommentCount: 1 }), submission(4, { userId: '77' })], pageInfo: { hasNextPage: false, endCursor: 'b' } }
      : { nodes: [submission(1, {}), null, submission(2, { commentsConnection: { nodes: [{ comment: null, mediaCommentId: 'm', createdAt: '2026-12-02T09:00:00Z', author: null }] } })], pageInfo: { hasNextPage: true, endCursor: 'a' } },
  },
});

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
let calls: Call[];
let unread = '0';

beforeEach(() => {
  unread = '0';
  Element.prototype.scrollIntoView = () => {}; // jsdom has none; the thread scrolls to its newest message
  localStorage.clear();
  localStorage.setItem('courseline.credentials', JSON.stringify({ baseUrl: 'https://school.test', token: 'T' }));
  localStorage.setItem('courseline.welcome', 'done'); // past the first run
  localStorage.setItem('theme', 'light');
  ({ calls } = installFetch((c) => {
    const p = path(c);
    if (p === '/api/v1/users/self/profile') return json({ id: 42, name: 'Sam Student' });
    if (p === '/api/v1/courses') return json([]);
    if (p === '/api/v1/conversations/unread_count') return json({ unread_count: unread });
    if (p === '/api/v1/conversations/mark_all_as_read') return (unread = '0'), json({});
    if (p === '/api/v1/conversations') {
      if (c.url.searchParams.get('scope') === 'sent') return json([]);
      const page = Number(c.url.searchParams.get('page') ?? 1);
      const items = Array.from({ length: 50 }, (_, i) => conversation((page - 1) * 50 + i + 1));
      const link = `<https://school.test/api/v1/conversations?scope=inbox&page=${page + 1}&per_page=50>; rel="next"`;
      return json(items, page < 3 ? { headers: { Link: link, 'Content-Type': 'application/json' } } : {});
    }
    if (p === '/api/graphql') {
      const { query, variables } = JSON.parse(String(c.init?.body)) as { query: string; variables: { userId?: string; after: string | null } };
      return query.includes('CourselineSubmissionComments') ? json({ data: commentPage(variables) }) : undefined;
    }
    if (p === '/api/v1/conversations/2')
      return json({
        ...conversation(2),
        private: true,
        participants: [...conversation(2).participants, { id: 9, name: 'Prof Ruiz' }],
        messages: [{ id: 950, author_id: 5, body: 'Look at this', created_at: '2026-12-12T09:00:00Z', forwarded_messages: [{ id: 940, author_id: 9, body: 'The exam is on Friday', created_at: '2026-12-11T09:00:00Z' }] }],
      });
    if (p === '/api/v1/conversations/1' && c.init?.method === 'PUT') return json({ ...conversation(1), starred: true });
    if (p === '/api/v1/conversations/1')
      return json({ ...conversation(1), messages: [{ id: 900, author_id: 5, body: 'See you in the lab', created_at: '2026-12-13T09:00:00Z', attachments: [] }] });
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

async function until(check: () => boolean, what: string) {
  for (let i = 0; i < 400; i++) {
    if (check()) return;
    await act(() => new Promise((r) => setTimeout(r, 10)));
  }
  throw new Error(`Never ${what}. The page says: ${host.textContent?.slice(0, 600)}`);
}
const says = (text: string) => () => host.textContent?.includes(text) ?? false;
/** The inbox pages asked for, in order. */
const inboxPages = () => calls.filter((c) => path(c) === '/api/v1/conversations' && c.url.searchParams.get('scope') === 'inbox').map((c) => Number(c.url.searchParams.get('page') ?? 1));
const button = (label: string) => [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === label || b.getAttribute('aria-label') === label);

describe('Messages', () => {
  it('reads one page of the inbox, and older conversations when asked', async () => {
    await show('/messages');
    await until(says('Subject 50'), 'showed the first page');
    expect(host.textContent).not.toContain('Subject 51');
    expect(inboxPages()).toEqual([1]);
    await act(async () => button('Load older conversations')!.click());
    await until(says('Subject 100'), 'showed the second page');
    expect(inboxPages()).toEqual([1, 1, 2]); // the second page is read with the first, which keeps the list current
    await act(async () => button('Load older conversations')!.click());
    await until(says('Subject 150'), 'showed the last page');
    await until(() => !button('Load older conversations'), 'dropped the button at the end of the folder');
  }, 15_000);

  it('opens a thread, and a change in it reloads only the pages shown', async () => {
    await show('/messages/1');
    await until(says('See you in the lab'), 'showed the thread');
    await until(says('Subject 50'), 'showed the list');
    const before = inboxPages().length;
    await act(async () => button('Star')!.click());
    await until(() => calls.some((c) => path(c) === '/api/v1/conversations/1' && c.init?.method === 'PUT'), 'told Canvas');
    await until(() => inboxPages().length > before, 'reloaded the list');
    expect(inboxPages().slice(before)).toEqual([1]); // one page, as shown, not the whole mailbox
  }, 15_000);

  it('marks every conversation read, and the button goes once none is unread', async () => {
    unread = '3';
    await show('/messages');
    await until(() => !!button('Mark all as read'), 'offered Mark all as read');
    await act(async () => button('Mark all as read')!.click());
    await until(() => calls.some((c) => path(c) === '/api/v1/conversations/mark_all_as_read' && c.init?.method === 'POST'), 'told Canvas');
    await until(() => !button('Mark all as read'), 'dropped the button');
  }, 15_000);

  it('shows a forwarded message under the one it came with; a private conversation offers no Add people', async () => {
    await show('/messages/2');
    await until(says('The exam is on Friday'), 'showed the forwarded message');
    expect(host.textContent).toContain('Forwarded from Prof Ruiz');
    expect(button('Forward')).toBeDefined();
    expect(button('Add people')).toBeUndefined();
  }, 15_000);

  it('lists the submissions with comments, newest first, each leading to its assignment', async () => {
    await show('/messages');
    await until(says('Subject 50'), 'showed the list');
    await act(async () => host.querySelector<HTMLButtonElement>('[aria-controls="messages-filter-menu"]')!.click());
    await act(async () => button('Submission comments')!.click());
    await until(says('Essay 1'), 'showed the comments');
    const links = [...host.querySelectorAll<HTMLAnchorElement>('a[href^="/courses/7/assignments/"]')];
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/courses/7/assignments/30', '/courses/7/assignments/20', '/courses/7/assignments/10']);
    expect(links[0].querySelector('[aria-label="Unread"]')).not.toBeNull();
    expect(links[1].textContent).toContain('Anonymous: Recorded comment');
    expect(links[2].textContent).toContain('Pérez: Comment 1');
  }, 15_000);
});
