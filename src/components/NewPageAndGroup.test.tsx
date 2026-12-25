import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { AuthProvider } from '../context/AuthContext';
import { LanguageProvider } from '../context/LanguageContext';
import { PullProvider } from '../context/PullContext';
import { ThemeProvider } from '../context/ThemeContext';
import { parseEmails } from '../lib/groups';
import { installFetch, json, type Call } from '../test/fakeFetch';
import { answer, question } from '../test/question';
// The pages App loads when they are first shown: loaded here, before the clock of the first test on each starts.
import '../pages/CoursePagesPage';
import '../pages/GroupsPage';

// Writing a page where students may, and starting a group, against a fake Canvas.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock('./RichTextEditor', () => ({ RichTextEditor: ({ onChange }: { onChange: (h: string) => void }) => <button type="button" onClick={() => onChange('<p>Cells</p>')}>write</button> }));

const path = (c: Call) => c.url.pathname.replace(/^\/canvas-proxy/, '');
const method = (c: Call) => c.init?.method ?? 'GET';
const body = (c: Call) => JSON.parse(String(c.init?.body ?? '{}'));
let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
let calls: Call[];
let roles = 'teachers,students';
let inviteWorks = true;
let groupsAllowed = true;
let made: object[] = [];

Element.prototype.scrollIntoView = () => {}; // jsdom has none

beforeEach(() => {
  roles = 'teachers,students';
  inviteWorks = true;
  groupsAllowed = true;
  made = [];
  localStorage.clear();
  localStorage.setItem('courseline.credentials', JSON.stringify({ baseUrl: 'https://school.test', token: 'T' }));
  localStorage.setItem('courseline.welcome', 'done');
  localStorage.setItem('theme', 'light');
  ({ calls } = installFetch((c) => {
    const p = path(c);
    if (p === '/api/v1/users/self/profile') return json({ id: 42, name: 'Sam Student' });
    if (p === '/api/v1/courses') return json([{ id: 1, name: 'Biology', enrollments: [] }]);
    if (p === '/api/v1/courses/1') return json({ id: 1, name: 'Biology', enrollments: [] });
    if (p === '/api/v1/courses/1/modules') return json([]);
    if (p === '/api/v1/courses/1/pages' && method(c) === 'POST') {
      made.push({ page_id: 2, url: 'cells', editing_roles: roles, ...body(c).wiki_page });
      return json(made[0]);
    }
    if (p === '/api/v1/courses/1/pages') return json([{ page_id: 1, url: 'notes', title: 'Notes', body: '<p>Hi</p>', editing_roles: roles }, ...made]);
    if (p === '/api/v1/groups' && method(c) === 'POST') return groupsAllowed ? json({ id: 70, ...body(c) }) : json({ status: 'unauthorized', errors: [{ message: 'user not authorized to perform that action' }] }, { status: 403 });
    if (p === '/api/v1/groups/70/invite') return inviteWorks ? json([]) : json({ message: 'no' }, { status: 400 });
    if (p === '/api/v1/groups/70') return json({ id: 70, name: 'Chess club', tabs: [] });
    if (p === '/api/v1/users/self/groups') return json([]);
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
    if (texts.every((x) => document.body.textContent?.includes(x))) return;
    await act(() => new Promise((r) => setTimeout(r, 10)));
  }
  throw new Error(`Never showed ${JSON.stringify(texts)}. The page says: ${document.body.textContent}`);
}
const button = (text: string) => [...document.querySelectorAll('button')].find((b) => b.textContent === text);
const click = (text: string) => act(async () => button(text)!.click());
const fill = (el: HTMLInputElement | HTMLTextAreaElement, value: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')!.set!.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });

describe('New page', () => {
  it('writes a page in a course whose pages students edit, and shows it', async () => {
    await show('/courses/1/pages');
    await until('Notes', 'New page');
    await click('New page');
    await until('write');
    await fill(document.querySelector<HTMLInputElement>('input[aria-label="Title"]')!, 'Cells');
    await click('write');
    await click('Create page');
    await until('Notes', 'Cells');
    const sent = calls.find((c) => method(c) === 'POST' && path(c) === '/api/v1/courses/1/pages')!;
    expect(body(sent)).toEqual({ wiki_page: { title: 'Cells', body: '<p>Cells</p>' } });
    expect(host.textContent).not.toContain('not in this course’s Pages list');
  });

  it('asks before a title typed for it is thrown away, and starts empty after that', async () => {
    await show('/courses/1/pages');
    await until('Notes', 'New page');
    await click('New page');
    const title = () => document.querySelector<HTMLInputElement>('input[aria-label="Title"]');
    await fill(title()!, 'Cells');
    await click('Cancel');
    expect(await answer('Keep working')).toBe('Discard what you typed?');
    expect(title()!.value).toBe('Cells');
    await click('Cancel');
    await answer('Discard');
    expect(title()).toBeNull();
    await click('New page');
    expect(title()!.value).toBe('');
    await click('Cancel');
    expect(question()).toBeNull();
    expect(title()).toBeNull();
  });

  it('is not offered where only teachers write pages', async () => {
    roles = 'teachers';
    await show('/courses/1/pages');
    await until('Notes');
    expect(button('New page')).toBeUndefined();
  });
});

describe('New group', () => {
  const make = async () => {
    await show('/groups');
    await until('New group');
    await click('New group');
    await fill(host.querySelector<HTMLInputElement>('form input')!, 'Chess club');
    await fill(host.querySelectorAll('textarea')[1], 'ana@school.test, luis@school.test');
    await click('Create group');
  };
  it('makes it, invites people and opens it', async () => {
    await make();
    await until('Chess club', 'Message the group');
    expect(body(calls.find((c) => method(c) === 'POST' && path(c) === '/api/v1/groups')!)).toEqual({ name: 'Chess club', description: '', join_level: 'invitation_only', is_public: false });
    expect(body(calls.find((c) => path(c) === '/api/v1/groups/70/invite')!)).toEqual({ invitees: ['ana@school.test', 'luis@school.test'] });
  });
  it('asks before what is typed is thrown away, and starts empty after that', async () => {
    await show('/groups');
    await until('New group');
    await click('New group');
    const name = () => host.querySelector<HTMLInputElement>('form input');
    await fill(name()!, 'Chess club');
    await click('Cancel');
    expect(await answer('Keep working')).toBe('Discard what you typed?');
    expect(name()!.value).toBe('Chess club');
    await click('Cancel');
    await answer('Discard');
    expect(name()).toBeNull();
    await click('New group');
    expect(name()!.value).toBe('');
    await click('Cancel');
    expect([question(), name()]).toEqual([null, null]);
  });
  it('says so when the invitations do not go out', async () => {
    inviteWorks = false;
    await make();
    await until('Chess club', 'did not send the invitations to: ana@school.test, luis@school.test');
  });
  it('explains it when the school does not allow it', async () => {
    groupsAllowed = false;
    await make();
    await until('Your school does not let students make groups like this');
  });
  it('links to Canvas for a group inside a course', async () => {
    await show('/groups');
    await until('New group');
    await click('New group');
    await until('A group inside a course');
    expect(host.querySelector('a[href="https://school.test/courses/1/groups"]')).not.toBeNull();
  });
});

describe('parseEmails', () => {
  it('splits addresses and sets apart what is not one', () => {
    expect(parseEmails('a@b.es; c@d.com\n a@b.es,nope')).toEqual({ valid: ['a@b.es', 'c@d.com'], invalid: ['nope'] });
  });
});
