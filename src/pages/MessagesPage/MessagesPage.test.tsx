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
import { stubWidth } from '../../test/phoneScreen';

// Messages on a mailbox of three pages of 50: the list reads one page, older ones as the student asks, and a reload
// after a change reads only the pages shown, never the whole mailbox.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const path = (c: Call) => c.url.pathname.replace(/^\/canvas-proxy/, '');
/** Conversation n of the inbox, newest first: n = 1 is today, every next one a day older. */
const conversation = (n: number) => ({
  id: n,
  subject: n === 5 ? '' : `Subject ${n}`,
  workflow_state: n === unread ? 'unread' : 'read',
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
let gone = false; // conversation 3 was deleted
let refuse = false; // ...or Canvas will not delete it
let unread: number; // this conversation is
let endRead: ((r: Response) => void) | null; // ends the request that marks it read
let endLoad: (() => void) | null; // conversation 4 arrives

beforeEach(() => {
  gone = refuse = false;
  unread = 0;
  endRead = endLoad = null;
  Element.prototype.scrollIntoView = () => {}; // jsdom has none; the thread scrolls to its newest message
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem('courseline.credentials', JSON.stringify({ baseUrl: 'https://school.test', token: 'T' }));
  localStorage.setItem('courseline.welcome', 'done'); // past the first run
  localStorage.setItem('theme', 'light');
  ({ calls } = installFetch((c) => {
    const p = path(c);
    if (p === '/api/v1/users/self/profile') return json({ id: 42, name: 'Sam Student' });
    if (p === '/api/v1/courses') return json([]);
    if (p === '/api/v1/conversations/unread_count') return json({ unread_count: '0' });
    if (p === '/api/v1/conversations') {
      if (c.url.searchParams.get('scope') === 'sent') return json([]);
      const page = Number(c.url.searchParams.get('page') ?? 1);
      const items = Array.from({ length: 50 }, (_, i) => conversation((page - 1) * 50 + i + 1)).filter((x) => !(gone && x.id === 3));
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
    if (p === '/api/v1/conversations/3' && c.init?.method === 'DELETE') return refuse ? json({ message: 'no' }, { status: 500 }) : ((gone = true), json({}));
    if (c.init?.method === 'PUT' && String(c.init.body).includes('"read"')) return new Promise<Response>((end) => (endRead = end));
    if (p === '/api/v1/conversations/1' && c.init?.method === 'PUT') return json({ ...conversation(1), starred: true });
    if (p === '/api/v1/conversations/4') return new Promise<Response>((end) => (endLoad = () => end(json({ ...conversation(4), messages: [{ id: 904, author_id: 5, body: 'Here at last', created_at: '2026-12-10T09:00:00Z' }] }))));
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

  it.each([['worked', () => json({})], ['failed', () => new Response('{}', { status: 500 })]] as const)('archives only once marking it read has %s, and shows it at once', async (_how, answer) => {
    unread = 1;
    await show('/messages/1');
    await until(() => !!endRead, 'marked it read');
    await until(says('Subject 50'), 'showed the list');
    const states = () => calls.filter((c) => c.init?.method === 'PUT').map((c) => JSON.parse(String(c.init!.body)).conversation.workflow_state);
    const rows = () => [...host.querySelectorAll('main a[href^="/messages/"]')].filter((a) => a.getAttribute('href') === '/messages/1').length;
    expect(rows()).toBe(1);
    const before = inboxPages().length;
    await act(async () => host.querySelector<HTMLElement>('main header button[aria-label="Archive"]')!.click());
    await act(() => new Promise((r) => setTimeout(r, 50)));
    expect([states(), rows()]).toEqual([['read'], 0]);
    await act(async () => endRead!(answer()));
    await until(() => states().length > 1, 'archived it');
    expect(states()).toEqual(['read', 'archived']);
    await until(() => inboxPages().length > before, 'reloaded the list');
    expect(inboxPages().slice(before)).toEqual([1]); // after the last change only
  }, 15_000);

  const arrow = () => host.querySelector<HTMLAnchorElement>('main header a.panes\\:hidden');
  const row = (n: number) => host.querySelector<HTMLElement>(`main li a[href="/messages/${n}"]`);

  it("has an arrow back to the screen the thread was opened from, and to the list when it was opened directly", async () => {
    sessionStorage.setItem('courseline.trail', JSON.stringify({ steps: [{ key: 'k', path: '/calendar' }, { key: 'default', path: '/messages/1' }], at: 1 }));
    await show('/messages/1');
    await until(() => !!arrow(), 'showed the arrow');
    expect(arrow()!.getAttribute('href')).toBe('/calendar');
    expect(arrow()!.getAttribute('aria-label')).toBe('Calendar');
    act(() => root.unmount());
    sessionStorage.clear();
    root = createRoot(host);
    localStorage.setItem('courseline.credentials', JSON.stringify({ baseUrl: 'https://school.test', token: 'T' }));
    await show('/messages/1');
    await until(() => !!arrow(), 'showed the arrow');
    expect(arrow()!.getAttribute('href')).toBe('/messages');
    expect(arrow()!.getAttribute('aria-label')).toBe('Back to conversations');
  });

  it('goes back to the list past the conversations opened one after another beside it', async () => {
    await show('/messages');
    for (const n of [2, 1]) {
      await until(() => !!row(n), 'showed the list');
      await act(async () => row(n)!.click());
      await until(() => host.querySelector('main header h2')?.textContent === `Subject ${n}`, 'opened it');
    }
    expect([arrow()!.getAttribute('href'), arrow()!.getAttribute('aria-label')]).toEqual(['/messages', 'Back to conversations']);
    await act(async () => arrow()!.click());
    await until(says('Choose a conversation'), 'went back to the list');
  }, 15_000);

  it('goes to the list, not a conversation, when the first one was opened from another screen', async () => {
    const steps = ['/calendar', '/messages/2', '/messages/new', '/messages/1'].map((path, i) => ({ key: i === 3 ? 'default' : `k${i}`, path }));
    sessionStorage.setItem('courseline.trail', JSON.stringify({ steps, at: 3 }));
    await show('/messages/1');
    await until(() => !!arrow(), 'showed the arrow');
    expect(arrow()!.getAttribute('href')).toBe('/messages');
    await act(async () => arrow()!.click());
    await until(says('Choose a conversation'), 'opened the list');
  }, 15_000);

  it('has its header with the way back when it cannot be loaded, named as in the list', async () => {
    await show('/messages/3'); // in the list; Canvas has no answer for it
    await until(() => !!button('Try again'), 'said it failed');
    await until(() => host.querySelector('main header h2')?.textContent === 'Subject 3', 'named it');
    expect(arrow()!.getAttribute('href')).toBe('/messages');
    await act(async () => arrow()!.click());
    await until(says('Choose a conversation'), 'went back to the list');
    expect(button('Try again')).toBeUndefined();
  }, 15_000);

  it('has its header with the way back while it loads, the same as once it is there', async () => {
    await show('/messages/4');
    const words = () => host.querySelector('main header h2')?.parentElement?.textContent;
    await until(() => !!endLoad && words() === 'Subject 4Ana Pérez', 'named it');
    expect(arrow()!.getAttribute('href')).toBe('/messages');
    const header = arrow()!.closest('header');
    await act(async () => endLoad!());
    await until(says('Here at last'), 'showed the conversation');
    expect([words(), arrow()!.closest('header') === header]).toEqual(['Subject 4Ana Pérez', true]);
  }, 15_000);

  it('names who a conversation without a subject is with once, and has the person’s initials beside every one', async () => {
    await show('/messages/5');
    await until(() => !!row(5) && host.querySelector('main header h2')?.textContent === 'Ana Pérez', 'named it');
    const times = (el: Element) => el.textContent!.split('Ana Pérez').length - 1;
    expect([times(row(5)!), times(host.querySelector('main header h2')!.parentElement!)]).toEqual([1, 1]);
    expect(times(row(4)!)).toBe(1); // under its subject
    const circle = (el: Element) => el.querySelector('span[aria-hidden].rounded-full')!.textContent;
    expect([circle(row(4)!), circle(row(5)!), circle(arrow()!.closest('header')!)]).toEqual(['AP', 'AP', 'AP']);
  }, 15_000);

  it('names no one in the header of a conversation the list does not have', async () => {
    await show('/messages/999');
    const words = () => host.querySelector('main header h2')?.parentElement?.textContent;
    await until(() => !!button('Try again') && !!row(1), 'said it failed');
    expect(words()).toBe('Conversation\u00a0');
  }, 15_000);

  it.each([
    ['/messages', 'Messages'],
    ['/messages/new', 'New message'],
    ['/messages/1', 'Subject 1'],
    ['/messages/4', 'Subject 4'], // does not arrive
    ['/messages/3', 'Subject 3'], // cannot be loaded
  ])('has one h1 at %s, also when a tablet is turned: the title of the list, or of what hides it', async (at, name) => {
    const tablet = stubWidth(390);
    await show(at);
    const h1s = () => [...host.querySelectorAll('h1')].map((h) => h.textContent);
    await until(() => h1s()[0] === name && !!row(1), 'showed the screen');
    if (at === '/messages/3') await until(() => !!button('Try again'), 'said it failed');
    for (const width of [390, 768, 809, 810, 1280, 809]) {
      await tablet.resize(width);
      expect([width, h1s()]).toEqual([width, [width < 810 ? name : 'Messages']]);
    }
  }, 15_000);

  it('has the actions in one menu button until 1080 px, and keeps a half-typed reply when a tablet is turned', async () => {
    const tablet = stubWidth(809);
    await show('/messages/1');
    await until(() => !!button('More actions'), 'showed the thread');
    const inHeader = (label: string) => !!host.querySelector(`main header [aria-label="${label}"]`); // the list's rows have an Archive too
    const box = host.querySelector('textarea')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(box, 'Half a reply');
      box.dispatchEvent(new Event('input', { bubbles: true }));
    });
    for (const width of [809, 810, 959, 960, 1079, 1080, 1180, 810, 768]) {
      await tablet.resize(width);
      expect([width, inHeader('More actions'), inHeader('Archive')]).toEqual([width, width < 1080, width >= 1080]);
      expect(host.querySelector<HTMLInputElement>('main [aria-label="Search messages"]')?.placeholder).toBe(width >= 810 && width < 960 ? 'Search' : 'Search messages');
      expect(host.querySelector('textarea')).toBe(box);
      expect(box.value).toBe('Half a reply');
    }
  }, 15_000);

  it('shows a forwarded message under the one it came with; a private conversation offers no Add people', async () => {
    await show('/messages/2');
    await until(says('The exam is on Friday'), 'showed the forwarded message');
    expect(host.textContent).toContain('Forwarded from Prof Ruiz');
    expect(button('Forward')).toBeDefined();
    expect(button('Add people')).toBeUndefined();
  }, 15_000);

  const deletes = () => calls.filter((c) => c.init?.method === 'DELETE').length;
  const listed = (subject: string) => [...host.querySelectorAll('a[href^="/messages/"] span')].some((s) => s.textContent === subject);
  /** Deletes conversation 3 from its row's menu. */
  const deleteThird = async () => {
    await until(() => listed('Subject 3'), 'showed the list');
    await act(async () => button('Actions for Subject 3')!.click());
    const item = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((b) => b.textContent === 'Delete')!;
    await act(async () => item.click());
    await until(says('Conversation deleted'), 'said it was deleted');
  };

  it("deletes from a row's menu, which Undo takes back before Canvas hears of it", async () => {
    await show('/messages');
    await deleteThird();
    expect(listed('Subject 3')).toBe(false);
    await act(async () => button('Undo')!.click());
    expect(listed('Subject 3')).toBe(true);
    expect(says('Conversation deleted')()).toBe(false);
    expect(deletes()).toBe(0);
  }, 15_000);

  it('tells Canvas once the time to undo is over', async () => {
    await show('/messages');
    await deleteThird();
    expect(deletes()).toBe(0);
    await act(() => new Promise((r) => setTimeout(r, 5100)));
    await until(() => deletes() === 1, 'told Canvas');
    await until(() => !says('Conversation deleted')(), 'took the message away');
    expect(listed('Subject 3')).toBe(false);
  }, 20_000);

  it('deletes at once when the page closes, and says so when Canvas refuses', async () => {
    refuse = true;
    await show('/messages');
    await deleteThird();
    await act(async () => void window.dispatchEvent(new Event('pagehide')));
    await until(() => deletes() === 1, 'told Canvas');
    await until(says('Not deleted'), 'said it was refused');
    await until(() => listed('Subject 3'), 'put it back');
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
