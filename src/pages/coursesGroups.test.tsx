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
import { groupHas } from './GroupsPage';
import { splitGroups } from '../lib/groups';
import { orderCourseGroups } from '../components/CourseGroups';
import { folderTrail } from '../components/FolderRows';
import { courseMatches, groupCourses } from './CoursesPage';
import { stubPhone } from '../test/phoneScreen';
import { answer } from '../test/question';
import { choose, dropdown } from '../test/select';

// Groups (the list, one group's page: only the sections its Canvas menu has), and the Courses page's past and future
// courses, invitations, favorites and filter.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('groupHas', () => {
  it('follows the group’s menu, and shows everything when Canvas sent none', () => {
    expect(groupHas({ tabs: [{ id: 'files' }, { id: 'pages', hidden: true }] }, 'files')).toBe(true);
    expect(groupHas({ tabs: [{ id: 'files' }, { id: 'pages', hidden: true }] }, 'pages')).toBe(false);
    expect(groupHas({}, 'people')).toBe(true);
  });
});

describe('splitGroups', () => {
  it('puts groups of ended courses last, sorted by name', () => {
    const g = (id: number, name: string, extra = {}) => ({ id, name, context_type: 'Course', course_id: 1, ...extra });
    const { current, past } = splitGroups([g(1, 'Zeta'), g(2, 'Alpha'), g(3, 'Old', { course_id: 9 }), g(4, 'Done', { concluded: true })], new Set([1]));
    expect(current.map((x) => x.name)).toEqual(['Alpha', 'Zeta']);
    expect(past.map((x) => x.name)).toEqual(['Done', 'Old']);
  });
});

const routes: Record<string, unknown> = {
  '/api/v1/users/self/profile': { id: 42, name: 'Sam Student', short_name: 'Sam' },
  '/api/v1/courses': [{ id: 1, name: 'Biology', enrollments: [] }],
  '/api/v1/users/self/groups': [{ id: 7, name: 'Lab team', course_id: 1, context_type: 'Course', members_count: 3 }],
  '/api/v1/groups/7': { id: 7, name: 'Lab team', course_id: 1, context_type: 'Course', members_count: 3, tabs: [{ id: 'home' }, { id: 'announcements' }, { id: 'files' }, { id: 'people' }] },
  '/api/v1/groups/7/discussion_topics': [{ id: 70, title: 'Meet Tuesday', posted_at: '2026-10-01T10:00:00Z', author: { display_name: 'Ana' }, message: '<p>In the library.</p>', unread_count: 1 }],
  '/api/v1/groups/7/files': [{ id: 77, display_name: 'Plan.pdf', filename: 'plan.pdf', url: '', size: 1024 }],
  '/api/v1/groups/7/users': [{ id: 5, name: 'Ana Pérez', pronouns: 'she/her' }],
  '/api/v1/courses/1': { id: 1, name: 'Biology', enrollments: [] },
  '/api/v1/users/self/folders/root': { id: 100, name: 'my files', full_name: 'my files', parent_folder_id: null },
  '/api/v1/folders/100/folders': [
    { id: 101, name: 'Notes', full_name: 'my files/Notes', parent_folder_id: 100, files_count: 1 },
    { id: 102, name: 'Secret', full_name: 'my files/Secret', parent_folder_id: 100, hidden_for_user: true },
  ],
  '/api/v1/folders/100/files': [{ id: 200, display_name: 'CV.pdf', filename: 'cv.pdf', url: '', size: 2048 }],
  '/api/v1/folders/101': { id: 101, name: 'Notes', full_name: 'my files/Notes', parent_folder_id: 100 },
  '/api/v1/folders/101/folders': [],
  '/api/v1/folders/101/files': [{ id: 201, display_name: 'Lecture 1.docx', filename: 'l1.docx', url: '', size: 10 }],
  '/api/v1/courses/1/groups': [{ id: 8, name: 'Alpha team', members_count: 4 }, { id: 7, name: 'Lab team', members_count: 3 }],
};
const path = (c: Call) => c.url.pathname.replace(/^\/canvas-proxy/, '');

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
let calls: Call[];
/** A request that is answered when the test says so. */
let held: { path: string; answer: Promise<Response> } | null = null;

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('courseline.credentials', JSON.stringify({ baseUrl: 'https://school.test', token: 'T' }));
  localStorage.setItem('courseline.welcome', 'done'); // past the first run
  localStorage.setItem('theme', 'light');
  ({ calls } = installFetch((c) => {
    if (path(c) === held?.path) return held.answer;
    if (path(c) === '/api/v1/courses' && c.url.searchParams.get('enrollment_state') === 'invited_or_pending') return json([{ id: 3, name: 'Chemistry', term: { name: 'Spring' } }]);
    if (path(c) === '/api/v1/courses' && c.url.searchParams.get('enrollment_state') === 'completed') return json([{ id: 2, name: 'Old Physics' }]);
    if (path(c) === '/api/v1/users/self/enrollments') return json([{ id: 900, course_id: 3, enrollment_state: 'invited' }]);
    if (c.init?.method === 'POST' && path(c).startsWith('/api/v1/courses/3/enrollments/900/')) return json({ success: true });
    if (path(c) === '/api/v1/courses/1/users')
      return json(c.url.searchParams.getAll('enrollment_type[]').includes('teacher') ? [{ id: 9, name: 'Dr. Ruiz', enrollments: [{ type: 'TeacherEnrollment' }] }] : [{ id: 5, name: 'Ana Pérez', enrollments: [{ type: 'StudentEnrollment' }] }]);
    return path(c) in routes ? json(routes[path(c)]) : undefined;
  }));
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  held = null;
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

describe('groups screens', () => {
  it('lists the student’s groups with their course, and links to them from the sidebar', async () => {
    await show('/groups');
    await until('Lab team', 'Biology · 3 members');
    expect([...host.querySelectorAll('a')].some((a) => a.getAttribute('href') === '/groups')).toBe(true);
  }, 15_000);

  it('keeps the place of a section that is still loading, and shows none that the menu leaves out', async () => {
    let send = (_: Response) => {};
    held = { path: '/api/v1/groups/7/discussion_topics', answer: new Promise<Response>((r) => (send = r)) };
    await show('/groups/7');
    await until('Plan.pdf', 'Ana Pérez');
    const titles = () => [...host.querySelectorAll('main h2, main h3')].map((h) => h.textContent).filter((x) => ['Announcements', 'Discussions', 'Pages', 'Files', 'People'].includes(x!));
    expect(titles()).toEqual(['Announcements', 'Files', 'People']);
    send(json(routes['/api/v1/groups/7/discussion_topics']));
    await until('Meet Tuesday');
    expect(titles()).toEqual(['Announcements', 'Files', 'People']);
  }, 15_000);

  it('keeps the places on a community\u2019s page too', async () => {
    let send = (_: Response) => {};
    held = { path: '/api/v1/courses/1/modules', answer: new Promise<Response>((r) => (send = r)) };
    routes['/api/v1/courses/1/discussion_topics'] = [{ id: 71, title: 'Opening hours', posted_at: '2026-10-01T10:00:00Z', message: '<p>8 to 21.</p>' }];
    try {
      await show('/communities/1');
      await until('Opening hours');
      const titles = () => [...host.querySelectorAll('main h2, main h3')].map((h) => h.textContent).filter((x) => ['Resources', 'Discussions'].includes(x!));
      expect(titles()).toEqual(['Resources', 'Discussions']);
      send(json([{ id: 1, name: 'Guides', items: [{ id: 2, title: 'Printing', type: 'SubHeader' }] }]));
      await until('Guides');
      expect(titles()).toEqual(['Resources', 'Discussions']);
    } finally {
      delete routes['/api/v1/courses/1/discussion_topics'];
    }
  }, 15_000);

  it('has the search field as soon as the pages alone are enough for one, and says nothing matches only when all is there', async () => {
    let send = (_: Response) => {};
    held = { path: '/api/v1/courses/1/modules', answer: new Promise<Response>((r) => (send = r)) };
    routes['/api/v1/courses/1/pages'] = ['Welcome', 'Rooms', 'Hours', 'Loans', 'Printers', 'Staff'].map((title, i) => ({ page_id: i + 1, url: title.toLowerCase(), title, body: `<p>${title}</p>`, front_page: i === 0 }));
    try {
      await show('/communities/1');
      await until('Welcome');
      const field = () => host.querySelector<HTMLInputElement>('input[aria-label="Search resources"]');
      expect(field()).not.toBeNull();
      expect(host.textContent).not.toContain('Printers'); // the units go above it
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field(), 'zzz');
        field()!.dispatchEvent(new Event('input', { bubbles: true }));
      });
      expect(host.textContent).not.toContain('Nothing matches');
      send(json([]));
      await until('Nothing matches “zzz”.');
    } finally {
      delete routes['/api/v1/courses/1/pages'];
    }
  }, 15_000);

  it('leaves Groups out of the sidebar until the student is in a current group', async () => {
    const mine = routes['/api/v1/users/self/groups'];
    routes['/api/v1/users/self/groups'] = [{ id: 9, name: 'Old team', course_id: 2, context_type: 'Course', concluded: true }];
    try {
      await show('/settings');
      await until('Biology');
      await act(() => new Promise((r) => setTimeout(r, 50))); // the groups are in
      expect(calls.some((c) => path(c) === '/api/v1/users/self/groups')).toBe(true);
      expect(host.querySelector('a[href="/groups"]')).toBeNull();
    } finally {
      routes['/api/v1/users/self/groups'] = mine;
    }
  }, 15_000);

  it('leaves Groups out of the sidebar when switched off, without asking for the groups', async () => {
    localStorage.setItem('courseline.sidebar', JSON.stringify({ groups: false }));
    await show('/settings');
    await until('Biology');
    await act(() => new Promise((r) => setTimeout(r, 50)));
    expect(host.querySelector('a[href="/groups"]')).toBeNull();
    expect(calls.some((c) => path(c) === '/api/v1/users/self/groups')).toBe(false);
  }, 15_000);

  it('shows a group’s announcements, files and people, and asks only for what its menu has', async () => {
    await show('/groups/7');
    await until('Lab team', 'Meet Tuesday', 'Plan.pdf', 'Ana Pérez', '(she/her)');
    expect(host.querySelector('a[href="/groups/7/announcements/70"]')).not.toBeNull();
    // The rows of a course: the start of the post, its new replies, and a person's profile and Message button.
    expect(host.textContent).toContain('In the library.');
    expect(host.textContent).toContain('1 new reply');
    expect(host.querySelector('button[aria-label="Open the profile of Ana Pérez"]')).not.toBeNull();
    expect(host.querySelector('a[aria-label="Message Ana Pérez"]')!.getAttribute('href')).toBe('/messages/new?context_id=course_1&user_id=5');
    expect(calls.some((c) => path(c) === '/api/v1/groups/7/pages')).toBe(false); // not in the menu
    expect(host.textContent).not.toContain('Discussions');
  }, 15_000);
});

describe('orderCourseGroups', () => {
  it('puts the student’s own groups first, then the rest by name', () => {
    const g = (id: number, name: string) => ({ id, name });
    expect(orderCourseGroups([g(1, 'Zeta'), g(2, 'Beta'), g(3, 'Alpha')], new Set([1])).map((x) => x.id)).toEqual([1, 3, 2]);
  });
});

describe('People tab: groups view', () => {
  it('lists the course’s groups, marks the student’s own and links to each', async () => {
    await show('/courses/1/people?view=groups');
    await until('Alpha team', 'Lab team', 'Your group', '4 members');
    expect(host.querySelector('a[href="/groups/8"]')).not.toBeNull();
    expect(host.textContent!.indexOf('Lab team')).toBeLessThan(host.textContent!.indexOf('Alpha team'));
  }, 15_000);

  it('says so, with a Canvas link, when Canvas does not list the groups', async () => {
    delete routes['/api/v1/courses/1/groups'];
    try {
      await show('/courses/1/people?view=groups');
      await until('Canvas does not list this course’s groups to students.');
      expect(host.querySelector('a[href="https://school.test/courses/1/groups"]')).not.toBeNull();
    } finally {
      routes['/api/v1/courses/1/groups'] = [{ id: 8, name: 'Alpha team', members_count: 4 }, { id: 7, name: 'Lab team', members_count: 3 }];
    }
  }, 15_000);
});

describe('People tab on a phone', () => {
  it('has the roles beside the switch to Groups: the tab says People, and Everyone how many', async () => {
    stubPhone();
    await show('/courses/1/people');
    await until('Ana Pérez', 'Everyone · 2');
    const main = host.querySelector('main')!;
    expect([...main.querySelectorAll('h2')].map((h) => h.textContent)).not.toContain('People');
    expect(main.textContent).not.toContain('2 people');
    expect(main.querySelector('thead th')!.textContent).toBe('Name');
    const roles = dropdown('Role')!;
    expect(roles.textContent).toBe('Everyone · 2');
    expect(main.querySelector('[role=group]')!.parentElement!.contains(roles)).toBe(true);
    await choose(roles, 'Teachers · 1');
    expect(roles.textContent).toBe('Teachers'); // its number has no room on the narrowest phones
    expect(main.querySelectorAll('tbody tr')).toHaveLength(1);
    await act(async () => [...main.querySelectorAll('button')].find((b) => b.textContent === 'Groups')!.click());
    await until('2 groups', 'Lab team');
    expect([...main.querySelectorAll('h2')].map((h) => h.textContent)).not.toContain('Groups');
  }, 15_000);
});

describe('People tab: profile card', () => {
  // (Not querySelector: jsdom reads the `&` of an address in a selector as CSS nesting.)
  const hrefs = (el: Element) => [...el.querySelectorAll('a')].map((a) => a.getAttribute('href'));
  const openCard = async (name: string) => {
    await show('/courses/1/people');
    await until(name);
    await act(async () => (host.querySelector(`button[aria-label="Open the profile of ${name}"]`) as HTMLButtonElement).click());
  };

  it('opens on a name with the Canvas profile’s title and bio, and the Message button', async () => {
    routes['/api/v1/users/9/profile'] = { id: 9, name: 'Dr. Ruiz', title: 'Professor of Biology', bio: 'Plants and more plants.', pronouns: 'he/him' };
    try {
      await openCard('Dr. Ruiz');
      await until('Professor of Biology', 'Plants and more plants.', '(he/him)');
      const dialog = document.querySelector('[role="dialog"]')!;
      expect(dialog.textContent).toContain('Teacher');
      expect(hrefs(dialog)).toContain('/messages/new?context_id=course_1&user_id=9');
    } finally {
      delete routes['/api/v1/users/9/profile'];
    }
  }, 15_000);

  it('opens from any cell of the row on a touch screen, and only from the name with a mouse', async () => {
    const mine = window.matchMedia;
    let touch = false;
    window.matchMedia = ((query: string) => ({ matches: touch && query === '(pointer: coarse)', addEventListener() {}, removeEventListener() {} })) as never;
    try {
      await show('/courses/1/people');
      await until('Ana Pérez');
      const row = host.querySelector('button[aria-label="Open the profile of Ana Pérez"]')!.closest('tr')!;
      const role = () => act(async () => row.querySelectorAll('td')[1].click());
      await role();
      expect(document.querySelector('[role="dialog"]')).toBeNull();
      touch = true;
      await role();
      expect(document.querySelector('[role="dialog"]')!.textContent).toContain('Ana Pérez');
    } finally {
      window.matchMedia = mine;
    }
  }, 15_000);

  it('falls back to the roster when Canvas refuses the profile', async () => {
    await openCard('Ana Pérez');
    await until('Profile');
    for (let i = 0; i < 50 && calls.every((c) => path(c) !== '/api/v1/users/5/profile'); i++) await act(() => new Promise((r) => setTimeout(r, 10)));
    await act(() => new Promise((r) => setTimeout(r, 30)));
    const dialog = document.querySelector('[role="dialog"]')!;
    expect(dialog.textContent).toContain('Ana Pérez');
    expect(dialog.textContent).toContain('Student');
    expect(hrefs(dialog)).toContain('/messages/new?context_id=course_1&user_id=5');
    expect(dialog.textContent).not.toContain('Loading');
  }, 15_000);
});

describe('folderTrail', () => {
  it('names Canvas’s root “My files” and keeps the rest of the path', () => {
    expect(folderTrail({ name: 'my files', full_name: 'my files', parent_folder_id: null })).toEqual(['My files']);
    expect(folderTrail({ name: 'Week 1', full_name: 'my files/Notes/Week 1', parent_folder_id: 5 })).toEqual(['My files', 'Notes', 'Week 1']);
    expect(folderTrail({ name: 'Slides', full_name: 'course files/Week 1/Slides', parent_folder_id: 8 }, 'Course files')).toEqual(['Course files', 'Week 1', 'Slides']);
  });
});

describe('My files', () => {
  it('is in the sidebar once switched on in Settings → General', async () => {
    await show('/settings');
    await until('Sidebar', 'My files');
    expect(host.querySelector('a[href="/files"]')).toBeNull();
    const box = [...host.querySelectorAll('label')].find((l) => l.textContent?.startsWith('My files'))!.querySelector('input')!;
    expect(box.checked).toBe(false);
    await act(async () => box.click());
    expect(host.querySelector('a[href="/files"]')).not.toBeNull();
    expect(JSON.parse(localStorage.getItem('courseline.sidebar')!)).toMatchObject({ myFiles: true });
  }, 15_000);

  it('browses the student’s folders, leaving hidden folders out; the sidebar has no link until it is switched on', async () => {
    await show('/files');
    await until('My files', 'Notes', 'CV.pdf', '1 file');
    expect(host.querySelector('a[href="/files"]')).toBeNull();
    expect(host.textContent).not.toContain('Secret');
    await act(async () => (host.querySelector('a[href="/files?folder=101"]') as HTMLAnchorElement).click());
    await until('Lecture 1.docx');
    expect(host.querySelector('h1')!.textContent).toBe('Notes');
    expect(host.textContent).not.toContain('CV.pdf');
  }, 15_000);

  it('says how much is used after the files on a phone', async () => {
    stubPhone();
    routes['/api/v1/users/self/files/quota'] = { quota: 1000, quota_used: 250 };
    try {
      await show('/files');
      await until('CV.pdf', ' used');
      const files = [...host.querySelectorAll('h2')].find((h) => h.textContent === 'Files')!;
      expect(isAfter(host.querySelector('[role=meter]')!, files)).toBe(true);
    } finally {
      delete routes['/api/v1/users/self/files/quota'];
    }
  }, 15_000);
});

const isAfter = (el: Element, other: Element) => !!(other.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);
const click = (text: string) => act(async () => [...host.querySelectorAll('button')].find((b) => b.textContent === text)!.click());

describe('no courses to show', () => {
  it.each(['/', '/assignments', '/calendar', '/courses'])('links to Choose your courses from %s', async (at) => {
    const mine = routes['/api/v1/courses'];
    routes['/api/v1/courses'] = [];
    try {
      await show(at);
      await until('No courses to show.');
      const link = [...host.querySelectorAll('main a')].find((a) => a.textContent === 'Choose your courses');
      expect(link?.getAttribute('href')).toBe('/settings?tab=courses');
    } finally {
      routes['/api/v1/courses'] = mine;
    }
  }, 15_000);
});

describe('the Files tab', () => {
  it.each([false, true])('names the dropdown’s own choice in the note about hidden units (on a phone, where it comes last: %s)', async (phone) => {
    if (phone) stubPhone();
    const mine = {
      '/api/v1/courses/1/modules': [
        { id: 1, name: 'Unit 1', position: 1, items_count: 1, items: [{ id: 11, module_id: 1, type: 'File', title: 'Plan.pdf', content_id: 300, position: 1, indent: 0 }] },
        { id: 2, name: 'Unit 2', position: 2, items_count: 1, items: [{ id: 12, module_id: 2, type: 'ExternalUrl', title: 'A site', position: 1, indent: 0, external_url: 'https://site.test' }] },
      ],
      '/api/v1/courses/1/files': [{ id: 300, display_name: 'Plan.pdf', filename: 'plan.pdf', url: '', size: 10 }],
    };
    Object.assign(routes, mine);
    try {
      await show('/courses/1/files');
      await until('1 unit hidden');
      expect(host.textContent).toContain('Switch to “Everything in each unit” to see it.');
      const menu = dropdown('Files to show')!;
      expect(isAfter(menu, [...host.querySelectorAll('p')].find((p) => p.textContent!.startsWith('1 unit hidden'))!)).toBe(phone);
      await choose(menu, 'Everything in each unit');
      await until('A site');
      if (!phone) return;
      // The keyboard's focus stays on the dropdown, into the folders and back.
      await choose(menu, 'Folders');
      expect(host.textContent).not.toContain('A site');
      expect(document.activeElement).toBe(menu);
      await choose(menu, 'Files only');
      await until('1 unit hidden');
      expect(document.activeElement).toBe(menu);
      expect(menu.isConnected).toBe(true);
    } finally {
      for (const key of Object.keys(mine)) delete routes[key];
    }
  }, 15_000);
});

describe('courses page', () => {
  it('shows past courses only when asked', async () => {
    await show('/courses');
    await until('Biology', 'Show past courses');
    expect(calls.some((c) => c.url.searchParams.get('enrollment_state') === 'completed')).toBe(false);
    await click('Show past courses');
    await until('Old Physics');
  }, 15_000);

  it('accepts an invitation, and asks before declining one', async () => {
    await show('/courses');
    await until('Show future courses');
    await click('Show future courses');
    await until('Chemistry', 'Spring', 'Accept');
    await click('Decline');
    expect(await answer('Cancel')).toBe('Decline the invitation to Chemistry?');
    expect(calls.some((c) => c.init?.method === 'POST')).toBe(false);
    await click('Accept');
    await until('Biology');
    expect(calls.filter((c) => c.init?.method === 'POST').map(path)).toEqual(['/api/v1/courses/3/enrollments/900/accept']);
  }, 15_000);
});

describe('groupCourses', () => {
  const c = (id: number, term?: string) => ({ id, name: `C${id}`, term: term ? { id: 1, name: term } : undefined });
  it('puts starred courses first, then one group per term in order, keeping the student’s order', () => {
    const groups = groupCourses([c(1, 'Fall'), c(2, 'Spring'), c(3, 'Fall'), c(4)], new Set([3]), 'Other');
    expect(groups.map((g) => [g.key, g.courses.map((x) => x.id)])).toEqual([['starred', [3]], ['term:Fall', [1]], ['term:Spring', [2]], ['term:Other', [4]]]);
  });
  it('drops the heading when there is only one term and nothing starred', () => {
    expect(groupCourses([c(1, 'Fall'), c(2, 'Fall')], new Set(), 'Other')[0].title).toBeNull();
  });
  it('filters on name, code and term', () => {
    expect(courseMatches({ id: 1, name: 'Biology', course_code: 'BIO101' }, 'bio1')).toBe(true);
    expect(courseMatches({ id: 1, name: 'Biology', term: { id: 1, name: 'Fall' } } as never, 'fall')).toBe(true);
    expect(courseMatches({ id: 1, name: 'Biology' }, 'chem')).toBe(false);
  });
});
