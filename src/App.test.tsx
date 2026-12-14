import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { AuthProvider } from './context/AuthContext';
import { LanguageProvider } from './context/LanguageContext';
import { PullProvider } from './context/PullContext';
import { setLanguage } from './i18n';
import { ThemeProvider } from './context/ThemeContext';
import { installFetch, json, type Call } from './test/fakeFetch';
import { resetHiddenCommunities } from './lib/communities';
import { resetSeen } from './lib/seen';
import { resetReadHere } from './lib/canvasRead';
import { resetFeedbackSeen } from './lib/feedback';

// Smoke test for the screens: every route renders against a small fake Canvas, through the real providers,
// cache and lazy-loaded pages. It checks the screens come up with their data, not how they look.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const graded = (score: number, gradedAt: string) => ({ workflow_state: 'graded', score, grade: String(score), graded_at: gradedAt, submitted_at: gradedAt });
const enrollment = { type: 'student', enrollment_state: 'active', computed_current_score: 85, computed_current_grade: 'B' };
const course = { id: 1, name: 'Biology', course_code: 'BIO101', term: { id: 1, name: 'Fall' }, enrollments: [enrollment] };
const lab = {
  id: 5,
  course_id: 1,
  name: 'Lab report',
  due_at: '2026-09-20T23:59:00Z',
  points_possible: 10,
  html_url: 'https://school.test/courses/1/assignments/5',
  submission_types: ['online_upload'],
  description: '<p>Write it up using <a href="/courses/1/files/77">rubric.pdf</a>.</p>',
  submission: graded(8, '2026-09-22T10:00:00Z'),
};
const quiz = { ...lab, id: 7, name: 'Quiz 1', description: '', submission: graded(9, '2026-09-25T10:00:00Z') };
const essay = { ...lab, id: 6, name: 'Essay', due_at: null, points_possible: 20, description: '', submission: { workflow_state: 'unsubmitted' } };
const syllabus = { page_id: 3, url: 'syllabus', title: 'Syllabus', body: '<p>Welcome to Bio</p>' };

const routes: Record<string, unknown> = {
  '/api/v1/users/self/profile': { id: 42, name: 'Sam Student', short_name: 'Sam' },
  '/api/v1/courses': [course],
  '/api/v1/courses/1': { ...course, apply_assignment_group_weights: false },
  '/api/v1/users/self/upcoming_events': [{ id: 'assignment_6', title: 'Essay', type: 'assignment', html_url: '', start_at: null, end_at: null, context_code: 'course_1', assignment: essay }],
  '/api/v1/courses/1/assignments': [lab, quiz, essay],
  '/api/v1/courses/1/assignments/5': lab,
  '/api/v1/courses/1/assignments/5/submissions/self': { ...lab.submission, body: '<p>My lab</p>', submission_comments: [{ id: 1, author_id: 9, author_name: 'Prof', comment: 'Nice work', created_at: '2026-09-23T10:00:00Z' }] },
  '/api/v1/courses/1/assignment_groups': [{ id: 1, name: 'Labs', position: 1, group_weight: 0, assignments: [lab, quiz, essay] }],
  // The same address serves announcements (asked with only_announcements=true) and discussions: see the handler below.
  '/api/v1/courses/1/tabs': [
    { id: 'home', label: 'Home', type: 'internal', html_url: '/courses/1', position: 1 },
    { id: 'discussions', label: 'Discussions', type: 'internal', html_url: '/courses/1/discussion_topics', position: 2 },
  ],
  '/api/v1/courses/1/users': [{ id: 7, name: 'Prof Rivera', sortable_name: 'Rivera, Prof', enrollments: [{ type: 'TeacherEnrollment' }] }],
  '/api/v1/courses/1/discussion_topics': [{ id: 92, title: 'Week 2 questions', message: '<p>Ask here</p>', posted_at: '2026-10-02T10:00:00Z', discussion_subentry_count: 3, author: { display_name: 'Prof Rivera' } }],
  '/api/v1/courses/1/modules': [
    {
      id: 10,
      name: 'Week 1',
      position: 1,
      items_count: 2,
      items: [
        { id: 100, module_id: 10, position: 1, title: 'Slides.pdf', type: 'File', content_id: 77, content_details: { size: 2048 } },
        { id: 101, module_id: 10, position: 2, title: 'Syllabus', type: 'Page', page_url: 'syllabus' },
      ],
    },
  ],
  '/api/v1/courses/1/pages': [syllabus],
  '/api/v1/courses/1/pages/syllabus': syllabus,
  '/api/v1/courses/1/files': [
    { id: 77, display_name: 'Slides.pdf', filename: 'slides.pdf', url: 'https://school.test/files/77/download', size: 2048 },
    { id: 78, display_name: 'Extra.docx', filename: 'extra.docx', url: 'https://school.test/files/78/download', size: 4096 },
  ],
};
// The dev proxy (VITE_USE_DEV_PROXY in a local .env) puts every request under /canvas-proxy.
const path = (c: Call) => c.url.pathname.replace(/^\/canvas-proxy/, '');

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
let calls: Call[];

beforeEach(() => {
  localStorage.clear();
  // Kept in memory between tests otherwise.
  resetReadHere();
  resetFeedbackSeen();
  localStorage.setItem('courseline.credentials', JSON.stringify({ baseUrl: 'https://school.test', token: 'T' }));
  localStorage.setItem('theme', 'light');
  const announcements = [{ id: 91, title: 'Midterm moved', message: '<p>The midterm is now Friday.</p>', posted_at: '2026-10-01T10:00:00Z', is_announcement: true, author: { display_name: 'Prof Rivera' } }];
  ({ calls } = installFetch((c) => {
    if (path(c) === '/api/v1/courses/1/discussion_topics' && c.url.searchParams.get('only_announcements') === 'true') return json(announcements);
    return path(c) in routes ? json(routes[path(c)]) : undefined;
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
    if (texts.every((t) => host.textContent?.includes(t))) return;
    await act(() => new Promise((r) => setTimeout(r, 10)));
  }
  throw new Error(`Never showed ${JSON.stringify(texts)}. The page says: ${host.textContent}`);
}

describe('screens', () => {
  it.each([
    ['/', ['Welcome, Sam', 'Biology', 'Upcoming assignments', 'Nothing due soon.']],
    ['/courses', ['BIO101 · Fall']],
    ['/assignments', ['Pending (1)', 'Done (2)', 'Essay']],
    ['/courses/1', ['Week 1', 'Slides.pdf', 'Welcome to Bio']],
    ['/courses/1/assignments', ['Lab report', '8/10', 'Quiz 1']],
    ['/courses/1/files', ['Slides.pdf', 'Not in a unit', 'Extra.docx']],
    ['/courses/1/announcements', ['Midterm moved', 'Prof Rivera', 'Discussions']],
    ['/courses/1/discussions', ['Week 2 questions']],
    ['/courses/1/export', ['Week 1', 'Slides.pdf', 'Welcome to Bio']], // the old AI export address lands on the course
    ['/courses/1/grades', ['Current grade', 'Grade over time', 'Labs']],
    ['/courses/1/people', ['People', 'Prof Rivera', 'Everyone 1', 'Teachers 1', 'Message']],
    ['/courses/1/assignments/5', ['Instructions', 'rubric.pdf', 'Nice work']],
    ['/courses/1/assignments/5/submission', ['Instructions', 'rubric.pdf', 'Nice work']], // the old full-submission address lands on the assignment
    ['/calendar', ['Calendar', 'Today']],
    ['/communities', ['Communities', 'No communities.']],
    ['/settings', ['Appearance', 'Accent color']],
    ['/settings?tab=courses', ['Choose your courses', '1 of 1 selected', 'Course order, names, colors and icons']],
    ['/nowhere', ['Page not found']],
  ])('%s', async (at, texts) => {
    await show(at);
    await until(...texts);
  }, 15_000);
});

describe('replies to an announcement', () => {
  const canvas = (view: () => Response) =>
    ({ calls } = installFetch((c) => {
      if (path(c) === '/api/v1/courses/1/discussion_topics/91/view') return view();
      if (path(c) === '/api/v1/courses/1/discussion_topics') return json([{ id: 91, title: 'Midterm moved', message: '<p>Friday.</p>', posted_at: '2026-10-01T10:00:00Z', discussion_subentry_count: 2 }]);
      return path(c) in routes ? json(routes[path(c)]) : undefined;
    }));
  const open = async (view: () => Response) => {
    canvas(view);
    await show('/courses/1/announcements');
    await until('Midterm moved', '2 replies', 'Show replies');
    expect(calls.some((c) => path(c).endsWith('/view'))).toBe(false); // only when asked for
    await act(async () => [...host.querySelectorAll('button')].find((b) => b.textContent === 'Show replies')!.click());
  };

  // Ana asks, the teacher answers, the student (id 42) thanks them.
  const thread = () =>
    json({
      participants: [{ id: 1, display_name: 'Ana' }, { id: 2, display_name: 'Prof Rivera' }, { id: 42, display_name: 'Sam Student' }],
      view: [
        { id: 10, user_id: 1, created_at: '2026-10-01T11:00:00Z', message: '<p>Which room?</p>', replies: [{ id: 11, user_id: 2, created_at: '2026-10-01T12:00:00Z', message: '<p>B12</p>' }] },
        { id: 12, user_id: 42, created_at: '2026-10-01T13:00:00Z', message: '<p>Thanks!</p>' },
      ],
    });

  it('opens on its own page from its title, with the replies as a conversation', async () => {
    canvas(thread);
    await show('/courses/1/announcements');
    await until('Midterm moved');
    await act(async () => host.querySelector<HTMLAnchorElement>('a[href="/courses/1/announcements/91"]')!.click());
    await until('Friday.', '2 replies', 'Which room?', 'B12', 'Thanks!');
    expect(host.querySelector('h2')?.textContent).toBe('Midterm moved');
    // Like Messages: the student's own in the accent bubble, and an answer quotes what it answers.
    const bubbles = [...host.querySelectorAll('.rounded-2xl:not(textarea)')];
    expect(bubbles.map((b) => b.textContent)).toEqual(['Which room?', 'AnaWhich room?B12', 'Thanks!']);
    expect(bubbles.map((b) => b.classList.contains('bubble-mine'))).toEqual([false, false, true]);
    expect([...host.querySelectorAll('main a')].some((a) => a.getAttribute('href') === '/courses/1/announcements' && a.textContent === 'Announcements')).toBe(true);
  }, 15_000);

  it('unread replies: marked on the list and the tab, then in the conversation, and read in Canvas once opened', async () => {
    ({ calls } = installFetch((c) => {
      const p = path(c);
      if (c.init?.method === 'PUT') return new Response(null, { status: 204 });
      if (p.endsWith('/91/view')) return json({ unread_entries: [11], participants: [{ id: 2, display_name: 'Prof Rivera' }], view: [10, 11].map((id) => ({ id, user_id: 2, created_at: `2026-10-01T${id}:00:00Z`, message: `<p>Reply ${id}</p>` })) });
      if (p === '/api/v1/courses/1/discussion_topics') return json([{ id: 91, title: 'Midterm moved', message: '<p>Friday.</p>', posted_at: '2026-10-01T10:00:00Z', last_reply_at: '2026-10-01T11:00:00Z', read_state: 'read', discussion_subentry_count: 2, unread_count: 1 }]);
      return p in routes ? json(routes[p]) : undefined;
    }));
    const tab = () => [...host.querySelectorAll('nav a')].find((a) => a.textContent?.startsWith('Announcements'))!.textContent;
    const puts = () => calls.filter((c) => c.init?.method === 'PUT').map(path);
    await show('/courses/1/announcements');
    await until('Midterm moved', '1 new reply');
    expect(tab()).toContain('1 new');
    expect(puts()).toEqual([]); // seeing the list does not read the replies
    await act(async () => host.querySelector<HTMLAnchorElement>('a[href="/courses/1/announcements/91"]')!.click());
    await until('Reply 11', '1 new reply');
    expect([...host.querySelectorAll('[data-message]')].map((m) => m.textContent?.includes('New'))).toEqual([false, true]);
    expect(puts()).toEqual(['/api/v1/courses/1/discussion_topics/91/read_all']);
    expect(tab()).not.toContain('new');
    // Back on the list, and opened again: nothing is new anymore, and Canvas is not told twice.
    await act(async () => [...host.querySelectorAll<HTMLAnchorElement>('main a')].find((a) => a.textContent === 'Announcements' && !a.closest('nav'))!.click());
    await until('Show replies');
    expect(host.textContent).not.toContain('new reply');
    await act(async () => host.querySelector<HTMLAnchorElement>('a[href="/courses/1/announcements/91"]')!.click());
    await until('Reply 11');
    expect(host.textContent).not.toContain('new reply');
    expect(puts()).toHaveLength(1);
  }, 15_000);

  it('writes a reply to the class, and an answer to one of them', async () => {
    const entries = [{ id: 10, user_id: 1, created_at: '2026-10-01T11:00:00Z', message: '<p>Which room?</p>' }];
    let last = '2026-10-01T11:00:00Z';
    ({ calls } = installFetch((c) => {
      const p = path(c);
      if (c.init?.method === 'POST' && p.includes('/91/entries')) {
        last = `2026-10-02T1${entries.length}:00:00Z`;
        const entry = { id: 20 + entries.length, user_id: 42, parent_id: p.endsWith('/replies') ? 10 : null, created_at: last, message: JSON.parse(String(c.init.body)).message as string };
        entries.push(entry);
        return json({ ...entry, user_name: 'Sam Student' }, { status: 201 });
      }
      if (p.endsWith('/91/view')) return json({ participants: [{ id: 1, display_name: 'Ana' }], view: entries });
      if (p === '/api/v1/courses/1/discussion_topics') return json([{ id: 91, title: 'Midterm moved', message: '<p>Friday.</p>', posted_at: '2026-10-01T10:00:00Z', last_reply_at: last, discussion_subentry_count: entries.length, permissions: { reply: true } }]);
      return p in routes ? json(routes[p]) : undefined;
    }));
    const posts = () => calls.filter((c) => c.init?.method === 'POST' && path(c).includes('/entries')).map((c) => [path(c).replace('/api/v1/courses/1/discussion_topics/91', ''), JSON.parse(String(c.init!.body)).message]);
    const write = async (text: string) => {
      const box = host.querySelector('textarea')!;
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(box, text);
        box.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await act(async () => void box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
    };
    const bubbles = () => [...host.querySelectorAll('.rounded-2xl:not(textarea)')].map((b) => [b.textContent, b.classList.contains('bubble-mine')]);

    await show('/courses/1/announcements/91');
    await until('1 reply', 'Which room?');
    expect(host.querySelector('button[aria-label="Attach a file"]')).toBeNull(); // the course does not let students attach
    await write('Same <time>?');
    await until('2 replies'); // the list was read again
    expect(posts()).toEqual([['/entries', '<p>Same &lt;time&gt;?</p>']]);
    expect(host.querySelector('textarea')!.value).toBe('');
    expect(bubbles()).toEqual([['Which room?', false], ['Same <time>?', true]]);

    await act(async () => host.querySelector<HTMLElement>('button[aria-label="Reply to Ana"]')!.click());
    await write('B12');
    await until('3 replies');
    expect(posts()[1]).toEqual(['/entries/10/replies', '<p>B12</p>']);
    expect(bubbles()[2]).toEqual(['AnaWhich room?B12', true]);
    expect(bubbles()).toHaveLength(3); // once each: not again when Canvas's copy arrives
  }, 15_000);

  const oneReply = (locked: boolean) =>
    ({ calls } = installFetch((c) => {
      const p = path(c);
      if (c.init?.method === 'POST') return new Response('', { status: 500 });
      if (p.endsWith('/91/view')) return json({ view: [{ id: 10, user_id: 1, created_at: '2026-10-01T11:00:00Z', message: 'Hi' }] });
      if (p === '/api/v1/courses/1/discussion_topics') return json([{ id: 91, title: 'Midterm moved', locked, posted_at: '2026-10-01T10:00:00Z', discussion_subentry_count: 1 }]);
      return p in routes ? json(routes[p]) : undefined;
    }));

  it('a closed post shows its replies but no box', async () => {
    oneReply(true);
    await show('/courses/1/announcements/91');
    await until('Hi', 'Replies are closed.');
    expect(host.querySelector('textarea')).toBeNull();
  }, 15_000);

  it('a reply that fails keeps its text', async () => {
    oneReply(false);
    await show('/courses/1/announcements/91');
    await until('Send');
    const box = host.querySelector('textarea')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(box, 'hello');
      box.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => [...host.querySelectorAll('button')].find((b) => b.textContent === 'Send')!.click());
    await until('Canvas had a server error');
    expect(box.value).toBe('hello');
  }, 15_000);

  it('a page for a post that is gone says so', async () => {
    canvas(thread);
    await show('/courses/1/announcements/999');
    await until('This post is not in the course anymore');
  }, 15_000);

  it('shows them in the list too, and hides them again', async () => {
    await open(thread);
    await until('Ana', 'Which room?', 'Prof Rivera', 'B12', 'Hide replies');
    await act(async () => [...host.querySelectorAll('button')].find((b) => b.textContent === 'Hide replies')!.click());
    expect(host.textContent).not.toContain('Which room?');
  }, 15_000);

  it('says so when the teacher wants a reply first', async () => {
    await open(() => new Response('"require_initial_post"', { status: 403 }));
    await until('you have to reply before', 'Send');
  }, 15_000);
});

describe('answering one message in Messages', () => {
  it('quotes it in the text sent, and shows the quote in the thread', async () => {
    Element.prototype.scrollIntoView ??= () => {}; // jsdom has none
    const messages = [{ id: 1, author_id: 2, body: 'When can you meet?', created_at: '2026-10-01T10:00:00Z' }];
    const thread = () => ({ id: 501, subject: 'Lab', workflow_state: 'read', last_message: messages[0].body, last_message_at: messages[0].created_at, message_count: messages.length, participants: [{ id: 42, name: 'Sam Student' }, { id: 2, name: 'Prof Rivera' }], messages });
    ({ calls } = installFetch((c) => {
      const p = path(c);
      if (p === '/api/v1/conversations/501/add_message') {
        messages.unshift({ id: 2, author_id: 42, body: JSON.parse(String(c.init!.body)).body, created_at: '2026-10-01T11:00:00Z' });
        return json({ ...thread(), messages: messages.slice(0, 1) });
      }
      if (p === '/api/v1/conversations/501') return json(thread());
      if (p === '/api/v1/conversations') return json([thread()]);
      return p in routes ? json(routes[p]) : undefined;
    }));
    await show('/messages/501');
    await until('When can you meet?', 'Send');
    await act(async () => host.querySelector<HTMLElement>('button[aria-label="Reply to Prof Rivera"]')!.click());
    const box = host.querySelector('textarea')!;
    expect(box.placeholder).toBe('Reply to Prof Rivera');
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(box, 'Friday');
      box.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => void box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
    await until('Prof RiveraWhen can you meet?Friday');
    const post = calls.find((c) => path(c).endsWith('/add_message'))!;
    expect(JSON.parse(String(post.init!.body)).body).toBe('Friday\n\n> Prof Rivera: When can you meet?');
    expect(host.textContent).not.toContain('> Prof Rivera');
    expect(host.querySelector('textarea')!.placeholder).toBe('Message'); // the next one answers no one in particular
  }, 15_000);
});

describe('communities', () => {
  const library = { id: 2, name: 'Biblioteca Campus Madrid', enrollments: [enrollment] };
  const calculus2 = { id: 3, name: 'CÁLCULO II (2026PBOK001108M1100)', start_at: '2026-09-01T00:00:00Z', enrollments: [enrollment] };
  const hours = { id: 301, title: 'Extended opening hours', message: '<p>Open until 23:00</p>', posted_at: new Date(Date.now() - 86_400_000).toISOString(), read_state: 'unread', author: { display_name: 'Library' } };
  const forum = { id: 302, title: 'Study groups', message: '<p>Find a group</p>', posted_at: '2026-10-01T10:00:00Z', discussion_subentry_count: 4 };
  const home = { page_id: 9, url: 'home', title: 'Welcome to the library', body: '<p>Opening hours and loans</p>', front_page: true };
  const community: Record<string, unknown> = {
    // Library is a community; Calculus II is next semester's class, not chosen yet.
    '/api/v1/courses': [course, library, calculus2],
    '/api/v1/courses/2': library,
    '/api/v1/courses/2/pages': [home],
    '/api/v1/courses/2/modules': [],
    '/api/v1/courses/2/assignments': [],
    '/api/v1/courses/2/files': [],
  };
  beforeEach(() => {
    // localStorage is cleared before each test, but these keep a copy in memory.
    resetSeen();
    resetHiddenCommunities();
    localStorage.setItem('courseline.selected-courses', JSON.stringify([1]));
    ({ calls } = installFetch((c) => {
      const p = path(c);
      if (p === '/api/v1/courses/2/discussion_topics') return json(c.url.searchParams.get('only_announcements') === 'true' ? [hours] : [forum]);
      return p in community ? json(community[p]) : p in routes ? json(routes[p]) : undefined;
    }));
  });

  it('the hub: one feed with the news of every community, and a directory', async () => {
    await show('/communities');
    await until('Latest news', 'Extended opening hours', 'New', 'Your communities', 'Biblioteca Campus Madrid');
    expect(host.querySelector('a[href="/communities/2"]')).not.toBeNull();
    // Biology is one of the student's courses, not a community: no news fetched for it here.
    expect(host.querySelector('a[href="/communities/1"]')).toBeNull();
    // Next semester's class is listed apart, not as a community, and its news is not read.
    await until('Classes not in your list (1)');
    expect(host.querySelector('a[href="/communities/3"]')).toBeNull();
    expect(host.querySelector('a[href="/courses/3"]')?.textContent).toBe('CÁLCULO II (2026PBOK001108M1100)');
    expect(calls.some((c) => path(c).startsWith('/api/v1/courses/3/'))).toBe(false);
  }, 15_000);

  it('a community: news, resources and discussions on one page, with no grade', async () => {
    await show('/communities/2');
    await until('News', 'Extended opening hours', 'Resources', 'Opening hours and loans', 'Discussions', 'Study groups');
    // The page itself (the sidebar shows the classes' grades).
    expect(host.querySelector('main')!.textContent).not.toContain('Current grade');
    expect(host.textContent).not.toContain('Activities'); // it has no assignments
    expect(host.querySelector('a[href="https://school.test/courses/2"]')).not.toBeNull();
  }, 15_000);

  it('opening the feed marks the posts Canvas has unread as read there too', async () => {
    ({ calls } = installFetch((c) => {
      const p = path(c);
      if (c.init?.method === 'PUT' && p.endsWith('/read')) return new Response(null, { status: 204 });
      if (p === '/api/v1/courses/2/discussion_topics') return json(c.url.searchParams.get('only_announcements') === 'true' ? [hours] : [forum]);
      return p in community ? json(community[p]) : p in routes ? json(routes[p]) : undefined;
    }));
    await show('/communities');
    await until('Extended opening hours', 'New');
    for (let i = 0; i < 20 && !calls.some((c) => c.init?.method === 'PUT'); i++) await act(() => new Promise((r) => setTimeout(r, 25)));
    expect(calls.filter((c) => c.init?.method === 'PUT').map(path)).toEqual(['/api/v1/courses/2/discussion_topics/301/read']);
    // The sidebar's count goes at once, before Canvas's list is fetched again.
    const link = [...host.querySelectorAll('aside a')].find((a) => a.textContent?.startsWith('Communities'))!;
    expect(link.textContent).not.toMatch(/\d/);
  }, 15_000);

  it('the sidebar counts new community posts', async () => {
    await show('/');
    await until('Welcome, Sam');
    const link = [...host.querySelectorAll('aside a')].find((a) => a.textContent?.startsWith('Communities'))!;
    await until('1 new post');
    expect(link.textContent).toContain('1');
  }, 15_000);
});

describe('unread markers come from Canvas (with a token)', () => {
  // Canvas has the lab unread with one teacher comment (its grade is older than the comment: only the comment is new) and
  // the quiz unread with no comments (its grade is new); nothing else.
  const readStates = (courseId: string) => ({
    data: {
      course: {
        submissionsConnection: {
          nodes:
            courseId === '1'
              ? [
                  { readState: 'unread', unreadCommentCount: 1, hasUnreadRubricAssessment: false, assignment: { _id: '5' } },
                  { readState: 'unread', unreadCommentCount: 0, hasUnreadRubricAssessment: false, assignment: { _id: '7' } },
                ]
              : [],
          pageInfo: { hasNextPage: false, endCursor: null },
        },
      },
    },
  });
  beforeEach(() => {
    ({ calls } = installFetch((c) => {
      const p = path(c);
      if (p === '/api/graphql') return json(readStates(String(JSON.parse(String(c.init?.body)).variables.courseId)));
      if (c.init?.method === 'PUT' && /\/read(\/comment)?$/.test(p)) return new Response(null, { status: 204 });
      if (p === '/api/v1/courses/1/discussion_topics' && c.url.searchParams.get('only_announcements') === 'true') return json([]);
      return p in routes ? json(routes[p]) : undefined;
    }));
  });
  const puts = () => calls.filter((c) => c.init?.method === 'PUT').map(path);

  it('marks feedback new because Canvas has it unread, though it is older than anything recorded here', async () => {
    await show('/assignments');
    await until('Done (2)', 'New feedback');
  }, 15_000);

  it('opening the assignment shows what is new and marks it read in Canvas', async () => {
    await show('/courses/1/assignments/5');
    await until('Lab report', 'Nice work', 'New feedback');
    await until('New'); // the comment's own marker
    for (let i = 0; i < 20 && !puts().length; i++) await act(() => new Promise((r) => setTimeout(r, 25)));
    expect(puts()).toContain('/api/v1/courses/1/assignments/5/submissions/42/read');
  }, 15_000);

  it('the Grades screen marks the row; opening it shows the submission and feedback and marks them read', async () => {
    await show('/courses/1/grades');
    await until('Labs', 'Lab report', 'New feedback', 'New grade');
    const nameCell = (name: string) => [...host.querySelectorAll('tbody td:first-child')].find((td) => td.textContent?.includes(name))!;
    // Each row says what is new: the lab only its comment (its grade is older), the quiz only its grade.
    expect(nameCell('Lab report').textContent).toContain('New feedback');
    expect(nameCell('Quiz 1').textContent).toContain('New grade');
    expect(nameCell('Quiz 1').textContent).not.toContain('New feedback');
    // Once the lab's comments are loaded, its grade is known not to be new.
    for (let i = 0; i < 40 && calls.every((c) => !path(c).endsWith('/assignments/5/submissions/self')); i++) await act(() => new Promise((r) => setTimeout(r, 25)));
    await act(() => new Promise((r) => setTimeout(r, 25)));
    expect(nameCell('Lab report').textContent).not.toContain('New grade');
    // The Grades tab carries the dot too.
    const tab = [...host.querySelectorAll('nav a')].find((a) => a.textContent?.startsWith('Grades'))!;
    expect(tab.textContent).toContain('2 new');
    expect(puts()).toEqual([]);

    // The name is a link to the assignment; the arrow beside it (named after it) opens the row.
    expect(nameCell('Lab report').querySelector('a')?.getAttribute('href')).toBe('/courses/1/assignments/5');
    const row = [...host.querySelectorAll('button[aria-expanded]')].find((b) => b.getAttribute('aria-label')?.includes('Lab report'))!;
    expect(row.getAttribute('aria-expanded')).toBe('false');
    await act(async () => (row as HTMLElement).click());
    await until('Your submission', 'Nice work', 'View assignment');
    expect(row.getAttribute('aria-expanded')).toBe('true');
    expect([...host.querySelectorAll('a[href="/courses/1/assignments/5"]')].map((a) => a.textContent)).toContain('View assignment');
    for (let i = 0; i < 20 && !puts().length; i++) await act(() => new Promise((r) => setTimeout(r, 25)));
    expect(puts()).toContain('/api/v1/courses/1/assignments/5/submissions/42/read');
    // Read now: the row's marker goes, the comment keeps its own for this visit.
    await act(() => new Promise((r) => setTimeout(r, 25)));
    expect(nameCell('Lab report').textContent).not.toContain('New feedback');
    expect(host.textContent).toContain('1 new'); // "Feedback · 1 new"

    // A second click closes it.
    await act(async () => (row as HTMLElement).click());
    expect(host.textContent).not.toContain('View assignment');
  }, 15_000);
});

describe('people in a huge course', () => {
  it('shows the first 500 students, then everyone after a click on Load everyone', async () => {
    // A course of 700 students in pages of 100, and its teacher.
    installFetch((c) => {
      if (path(c) !== '/api/v1/courses/1/users') return path(c) in routes ? json(routes[path(c)]) : undefined;
      if (c.url.searchParams.getAll('enrollment_type[]').includes('teacher')) return json([{ id: 7, name: 'Prof Rivera', enrollments: [{ type: 'TeacherEnrollment' }] }]);
      const n = Number(c.url.searchParams.get('page') ?? 0);
      const body = Array.from({ length: 100 }, (_, i) => ({ id: 1000 + n * 100 + i, name: `Student ${n * 100 + i}`, enrollments: [{ type: 'StudentEnrollment' }] }));
      return json(body, n < 6 ? { headers: { Link: `<https://school.test/api/v1/courses/1/users?enrollment_type[]=student&page=${n + 1}&per_page=100>; rel="next"` } } : {});
    });
    await show('/courses/1/people');
    await until('Showing the first 500 students.', 'Students 500+', '501+ people');
    const button = [...host.querySelectorAll('button')].find((b) => b.textContent === 'Load everyone')!;
    await act(async () => button.click());
    await until('Students 700', '701 people');
    expect(host.textContent).not.toContain('Load everyone');
  }, 15_000);
});

describe('language', () => {
  afterEach(() => {
    localStorage.removeItem('courseline.language');
    setLanguage('en');
  });

  it('shows Spanish when it is the saved language', async () => {
    localStorage.setItem('courseline.language', 'es');
    await show('/settings?tab=courses');
    await until('Elige tus cursos', '1 de 1 seleccionados');
    expect(document.documentElement.lang).toBe('es');
  });

  it('switching language in Settings translates the page and is remembered', async () => {
    await show('/settings');
    await until('Accent color');
    const picker = host.querySelector<HTMLSelectElement>('select[aria-label="Language"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(picker, 'es');
      picker.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await until('Color de acento');
    expect(localStorage.getItem('courseline.language')).toBe('es');
  });
});

describe('data loading', () => {
  it('the Pages tab takes page bodies from the list, with no request per page', async () => {
    await show('/courses/1');
    await until('Welcome to Bio', 'Syllabus');
    expect(calls.map(path)).toContain('/api/v1/courses/1/pages');
    expect(calls.filter((c) => path(c).startsWith('/api/v1/courses/1/pages/'))).toEqual([]);
  }, 15_000);

  it('opens a course from the sidebar', async () => {
    await show('/');
    await until('Welcome, Sam');
    const link = [...host.querySelectorAll('aside a')].find((a) => a.textContent === 'Biology') as HTMLAnchorElement;
    // Beside it, its grade ring leads to its Grades screen.
    expect(host.querySelector('aside a[href="/courses/1/grades"]')?.textContent).toBe('Current grade: 85.0%');
    await act(async () => link.click());
    await until('Current grade: 85.0% (B)', 'Welcome to Bio');
  }, 15_000);
});
