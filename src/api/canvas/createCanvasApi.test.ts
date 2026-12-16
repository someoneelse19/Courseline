import { afterEach, describe, expect, it, vi } from 'vitest';
import { installFetch, json } from '../../test/fakeFetch';
import { createCanvasApi } from './createCanvasApi';
import { CanvasApiError } from '../client';
import { isCut } from '../cutList';

afterEach(() => vi.unstubAllGlobals());

const api = () => createCanvasApi({ baseUrl: 'https://school.test', token: 'T' });
const err = (status: number, message: string) => new Response(JSON.stringify({ errors: [{ message }] }), { status });

describe('getCourses', () => {
  it('drops date-restricted stubs that come back without a name', async () => {
    installFetch(({ url }) => (url.pathname === '/api/v1/courses' ? json([{ id: 1, name: 'Bio' }, { id: 3, access_restricted_by_date: true }, { id: 4 }]) : undefined));
    expect((await api().getCourses()).map((c) => c.id)).toEqual([1]);
  });
});

describe('getCoursePeople', () => {
  const kinds = (url: URL) => url.searchParams.getAll('enrollment_type[]').join(',');

  it('lists teachers first, then by name, with email and student id only when Canvas gives them', async () => {
    const { calls } = installFetch(({ url }) =>
      url.pathname !== '/api/v1/courses/9/users'
        ? undefined
        : kinds(url) === 'teacher,ta'
          ? json([{ id: 1, name: 'Prof Ruiz', sortable_name: 'Ruiz, Prof', sis_user_id: 'T-1', login_id: 'pruiz', avatar_url: 'https://school.test/a.png', enrollments: [{ type: 'TeacherEnrollment' }] }])
          : json([
              { id: 3, name: 'Zoe Student', sortable_name: 'Student, Zoe', enrollments: [{ type: 'StudentEnrollment' }] },
              { id: 2, name: 'Ana Student', sortable_name: 'Student, Ana', email: 'ana@school.test', login_id: '226L0001', enrollments: [{ type: 'StudentEnrollment' }] },
            ]),
    );
    expect(await api().getCoursePeople(9)).toEqual({
      people: [
        { id: 1, name: 'Prof Ruiz', role: 'teacher', avatar_url: 'https://school.test/a.png', student_id: 'T-1' },
        { id: 2, name: 'Ana Student', role: 'student', email: 'ana@school.test', student_id: '226L0001' },
        { id: 3, name: 'Zoe Student', role: 'student' },
      ],
      complete: true,
      more: false,
    });
    expect(calls[0].url.searchParams.getAll('include[]')).toEqual(['enrollments', 'email', 'avatar_url']);
  });

  it('reads the first 500 students of a huge course, says there are more, and reads them all when asked', async () => {
    // A university-wide course: always another page of 100 students, up to 30 pages.
    const page = (n: number) => Array.from({ length: 100 }, (_, i) => ({ id: 1000 + n * 100 + i, name: `S ${n}-${i}`, enrollments: [{ type: 'StudentEnrollment' }] }));
    const { calls } = installFetch(({ url }) => {
      if (kinds(url) === 'teacher,ta') return json([{ id: 1, name: 'Librarian', enrollments: [{ type: 'TeacherEnrollment' }] }]);
      const n = Number(url.searchParams.get('page') ?? 0);
      const next = n < 29 ? { Link: `<https://school.test/api/v1/courses/9/users?enrollment_type[]=student&page=${n + 1}&per_page=100>; rel="next"` } : undefined;
      return json(page(n), { headers: next });
    });
    const first = await api().getCoursePeople(9);
    expect(first.people).toHaveLength(501);
    expect(first.people[0].name).toBe('Librarian'); // staff are read apart, so never cut off
    expect(first).toMatchObject({ complete: false, more: true });
    expect(calls.filter((c) => kinds(c.url) === 'student')).toHaveLength(5);

    const all = await api().getCoursePeople(9, true);
    expect(all.people).toHaveLength(3001);
    expect(all).toMatchObject({ complete: true, more: false });
  });

  it('lists someone who is both a TA and a student once, as a TA', async () => {
    installFetch(({ url }) =>
      json(kinds(url) === 'teacher,ta' ? [{ id: 5, name: 'Sam', enrollments: [{ type: 'TaEnrollment' }] }] : [{ id: 5, name: 'Sam', enrollments: [{ type: 'StudentEnrollment' }] }]),
    );
    expect((await api().getCoursePeople(9)).people).toEqual([{ id: 5, name: 'Sam', role: 'ta' }]);
  });
});

describe('New message recipients', () => {
  it('searches the class with Canvas, one page of at most 30, and reads only the given ids', async () => {
    const { calls } = installFetch(() => json([{ id: 4, name: 'Ana Gómez' }], { headers: { Link: '<https://school.test/api/v1/courses/9/users?page=2>; rel="next"' } }));
    expect(await api().findClassmates(9, { term: 'go' })).toEqual([{ id: 4, name: 'Ana Gómez', role: 'student' }]);
    expect(calls).toHaveLength(1); // never follows the next page
    expect(calls[0].url.searchParams.get('search_term')).toBe('go');
    expect(calls[0].url.searchParams.get('per_page')).toBe('30');
    expect(calls[0].url.searchParams.getAll('enrollment_type[]')).toEqual(['student']);

    await api().findClassmates(9, { term: 'g' }); // too short for Canvas: the first by name instead
    expect(calls[1].url.searchParams.has('search_term')).toBe(false);

    await api().findClassmates(9, { userIds: [4, 7] });
    expect(calls[2].url.searchParams.getAll('user_ids[]')).toEqual(['4', '7']);
    expect(await api().findClassmates(9, { userIds: [] })).toEqual([]);
    expect(calls).toHaveLength(3);
  });

  it('reads teachers and TAs in full', async () => {
    installFetch(() => json([{ id: 1, name: 'Prof', enrollments: [{ type: 'TeacherEnrollment' }] }, { id: 2, name: 'Help', enrollments: [{ type: 'TaEnrollment' }] }]));
    expect(await api().getCourseStaff(9)).toEqual([{ id: 1, name: 'Prof', role: 'teacher' }, { id: 2, name: 'Help', role: 'ta' }]);
  });
});

describe('getAssignmentGroups', () => {
  const group = { id: 1, name: 'HW', position: 1, group_weight: 30, assignments: [] };

  it('retries without score_statistics when this Canvas rejects it', async () => {
    const { calls } = installFetch(({ url }) =>
      url.searchParams.getAll('include[]').includes('score_statistics') ? err(400, 'invalid include') : json([group]),
    );
    expect(await api().getAssignmentGroups(7)).toHaveLength(1);
    expect(calls).toHaveLength(2);
    expect(calls[1].url.searchParams.getAll('include[]')).toEqual(['assignments', 'submission']);
    expect(calls[0].url.searchParams.get('scope_assignments_to_student')).toBe('true');
  });

  it('does not retry on a real failure like a permission error', async () => {
    const { calls } = installFetch(() => err(403, 'denied'));
    await expect(api().getAssignmentGroups(7)).rejects.toMatchObject({ kind: 'forbidden' });
    expect(calls).toHaveLength(1);
  });
});

describe('getAssignment', () => {
  it('asks for the class statistics, and retries without them when this Canvas rejects them', async () => {
    const { calls } = installFetch(({ url }) =>
      url.searchParams.getAll('include[]').includes('score_statistics') ? err(400, 'invalid include') : json({ id: 5, name: 'Set 1' }),
    );
    expect(await api().getAssignment(7, 5)).toMatchObject({ id: 5 });
    expect(calls[0].url.searchParams.getAll('include[]')).toEqual(['submission', 'score_statistics']);
    expect(calls[1].url.searchParams.getAll('include[]')).toEqual(['submission']);
  });
});

describe('getCourseFiles', () => {
  it('returns null (not an error) when the course hides its Files tab', async () => {
    installFetch(() => err(401, 'user not authorized to perform that action'));
    expect(await api().getCourseFiles(1)).toBeNull();
  });
  it('still throws for real failures', async () => {
    installFetch(() => new Response('', { status: 500 }));
    await expect(api().getCourseFiles(1)).rejects.toBeInstanceOf(CanvasApiError);
  });
});

describe('getModules', () => {
  it('refetches the items of modules where Canvas dropped them (more than 50 items)', async () => {
    const { calls } = installFetch(
      ({ url }) =>
        url.pathname === '/api/v1/courses/1/modules'
          ? json([
              { id: 10, name: 'small', position: 1, items_count: 1, items: [{ id: 1, title: 'a' }] },
              { id: 11, name: 'big', position: 2, items_count: 60 },
              { id: 12, name: 'empty', position: 3, items_count: 0 },
            ])
          : undefined,
      ({ url }) => (url.pathname === '/api/v1/courses/1/modules/11/items' ? json([{ id: 99, title: 'late' }]) : undefined),
    );
    const modules = await api().getModules(1);
    expect(modules[1].items).toEqual([{ id: 99, title: 'late' }]);
    expect(modules[0].items).toHaveLength(1);
    expect(modules[2].items).toBeUndefined();
    expect(calls.filter((c) => c.url.pathname.endsWith('/items'))).toHaveLength(1);
  });
});

describe('getPages', () => {
  const page = (slug: string, id: number, body = `<p>${slug}</p>`) => ({ title: slug, url: slug, page_id: id, body });

  it('uses the normal index when it is available', async () => {
    installFetch(
      ({ url }) => (url.pathname === '/api/v1/courses/1/pages' ? json([{ url: 'a' }, { url: 'b' }]) : undefined),
      ({ url }) => (url.pathname === '/api/v1/courses/1/pages/a' ? json(page('a', 1)) : undefined),
      ({ url }) => (url.pathname === '/api/v1/courses/1/pages/b' ? json(page('b', 2)) : undefined),
    );
    expect((await api().getPages(1)).map((p) => p.url)).toEqual(['a', 'b']);
  });

  it('leaves out one page Canvas refuses, instead of failing the whole list (bug 9)', async () => {
    installFetch(
      ({ url }) => (url.pathname === '/api/v1/courses/1/pages' ? json([{ title: 'a', url: 'a', page_id: 1 }, { title: 'b', url: 'b', page_id: 2 }]) : undefined),
      ({ url }) => (url.pathname === '/api/v1/courses/1/pages/a' ? err(403, 'locked') : undefined),
      ({ url }) => (url.pathname === '/api/v1/courses/1/pages/b' ? json(page('b', 2)) : undefined),
    );
    expect((await api().getPages(1)).map((p) => p.url)).toEqual(['b']);
  });

  it('takes bodies from the index (include[]=body) and fetches only the pages that come without one', async () => {
    const { calls } = installFetch(
      ({ url }) => (url.pathname === '/api/v1/courses/1/pages' ? json([page('a', 1), { title: 'b', url: 'b', page_id: 2 }]) : undefined),
      ({ url }) => (url.pathname === '/api/v1/courses/1/pages/b' ? json(page('b', 2)) : undefined),
    );
    const pages = await api().getPages(1);
    expect(pages.map((p) => p.body)).toEqual(['<p>a</p>', '<p>b</p>']);
    expect(calls[0].url.searchParams.getAll('include[]')).toEqual(['body']);
    expect(calls.map((c) => c.url.pathname)).toEqual(['/api/v1/courses/1/pages', '/api/v1/courses/1/pages/b']);
  });

  it('in discovery mode, uses the modules list it is given and does not refetch the front page', async () => {
    const { calls } = installFetch(
      ({ url }) => (url.pathname === '/api/v1/courses/1/pages' ? err(404, 'disabled') : undefined),
      ({ url }) => (url.pathname === '/api/v1/courses/1/front_page' ? json(page('home', 1)) : undefined),
      ({ url }) => (url.pathname === '/api/v1/courses/1/pages/intro' ? json(page('intro', 10)) : undefined),
    );
    const modules = [{ id: 1, name: 'U1', position: 1, items: [{ id: 1, module_id: 1, position: 1, title: 'Intro', type: 'Page', page_url: 'intro' }] }];
    const pages = await api().getPages(1, async () => modules);
    expect(pages.map((p) => p.page_id).sort()).toEqual([1, 10]);
    expect(calls.some((c) => c.url.pathname.endsWith('/modules'))).toBe(false);
    expect(calls.some((c) => c.url.pathname.endsWith('/pages/home'))).toBe(false);
  });

  it('discovers pages itself when the Pages tab is disabled (index 404s), and de-duplicates', async () => {
    const { calls } = installFetch(
      ({ url }) => (url.pathname === '/api/v1/courses/1/pages' ? err(404, 'That page has been disabled for this course') : undefined),
      ({ url }) =>
        url.pathname === '/api/v1/courses/1/modules'
          ? json([{ id: 1, name: 'U1', position: 1, items_count: 2, items: [{ id: 1, type: 'Page', page_url: 'intro' }, { id: 2, type: 'File' }] }])
          : undefined,
      ({ url }) =>
        url.pathname === '/api/v1/courses/1/front_page'
          ? json(page('home', 1, '<a href="/courses/1/pages/second-page">s</a> <a href="/courses/1/pages/old-second">o</a> <a href="/courses/1/pages/gone">g</a>'))
          : undefined,
      ({ url }) => (url.pathname === '/api/v1/courses/1/pages/intro' ? json(page('intro', 10)) : undefined),
      ({ url }) => (url.pathname === '/api/v1/courses/1/pages/home' ? json(page('home', 1)) : undefined),
      // Two different slugs that are really the same page (renamed): must collapse to one.
      ({ url }) => (['second-page', 'old-second'].some((s) => url.pathname.endsWith('/' + s)) ? json(page('second-page', 7)) : undefined),
      // A linked page that no longer exists is skipped, not fatal (the default 404 route handles it).
    );
    const pages = await api().getPages(1);
    expect(pages.map((p) => p.page_id).sort((a, b) => (a ?? 0) - (b ?? 0))).toEqual([1, 7, 10]);
    expect(calls.some((c) => c.url.pathname.endsWith('/pages/gone'))).toBe(true);
  });

  it('does not swallow unrelated failures', async () => {
    installFetch(() => new Response('', { status: 500 }));
    await expect(api().getPages(1)).rejects.toMatchObject({ kind: 'server' });
  });
});

describe('announcements and discussions', () => {
  it('asks the course\'s own topic list for announcements (the account-wide endpoint only returns a short window)', async () => {
    const { calls } = installFetch(({ url }) => json(url.searchParams.get('only_announcements') === 'true' ? [{ id: 1, title: 'A' }] : [{ id: 2, title: 'D' }]));
    expect((await api().getAnnouncements(7))[0].title).toBe('A');
    expect(calls[0].url.pathname).toBe('/api/v1/courses/7/discussion_topics');
    expect(calls[0].url.searchParams.get('only_announcements')).toBe('true');
    expect(calls[0].url.pathname).not.toContain('/announcements');
    expect((await api().getDiscussions(7))[0].title).toBe('D');
    expect(calls[1].url.searchParams.get('only_announcements')).toBeNull();
  });

  it('lists announcements newest first, whatever order Canvas sends (a new reply lifts an old one there)', async () => {
    installFetch(() => json([{ id: 1, title: 'Old', posted_at: '2026-09-01T10:00:00Z' }, { id: 2, title: 'No date', posted_at: null }, { id: 3, title: 'New', posted_at: '2026-10-01T10:00:00Z' }]));
    expect((await api().getAnnouncements(7)).map((a) => a.title)).toEqual(['New', 'Old', 'No date']);
  });

  it('reads the replies as one list: names, what each answers, newer ones merged in, deleted ones left out', async () => {
    const { calls } = installFetch(() =>
      json({
        participants: [{ id: 1, display_name: 'Ana' }, { id: 2, display_name: 'Prof Ruiz' }],
        view: [
          { id: 12, user_id: 1, created_at: '2026-10-02T10:00:00Z', message: '<p>Second</p>' },
          { id: 10, user_id: 1, created_at: '2026-10-01T10:00:00Z', message: '<p>Which room?</p>', replies: [{ id: 11, user_id: 2, parent_id: 10, created_at: '2026-10-01T11:00:00Z', message: '<p>B12</p>' }] },
          { id: 13, deleted: true, created_at: '2026-10-03T10:00:00Z' },
          { id: 14, deleted: true, created_at: '2026-10-04T10:00:00Z', replies: [{ id: 15, user_id: 1, parent_id: 14, created_at: '2026-10-04T11:00:00Z', message: 'ok' }] },
        ],
        unread_entries: [11, 16],
        new_entries: [
          { id: 16, user_id: 1, parent_id: 11, created_at: '2026-10-05T10:00:00Z', message: '<p>Thanks</p>' },
          { id: 10, user_id: 1, parent_id: null, created_at: '2026-10-01T10:00:00Z', message: '<p>Which room is it?</p>' },
          { id: 17, user_id: 99, parent_id: null, created_at: '2026-10-06T10:00:00Z', message: 'Hi', attachment: { id: 5, display_name: 'map.pdf', url: 'https://school.test/files/5' } },
        ],
      }),
    );
    const replies = await api().getTopicReplies(7, 91);
    expect(calls[0].url.pathname).toBe('/api/v1/courses/7/discussion_topics/91/view');
    expect(calls[0].url.searchParams.get('include_new_entries')).toBe('1');
    // 15 answers a deleted reply: it stays, and its parent is not in the list.
    expect(replies.map((r) => [r.id, r.parent_id])).toEqual([[10, undefined], [11, 10], [12, undefined], [15, 14], [16, 11], [17, undefined]]);
    expect(replies[0]).toMatchObject({ author: 'Ana', author_id: 1, message: '<p>Which room is it?</p>' });
    expect(replies[1].author).toBe('Prof Ruiz');
    expect(replies.filter((r) => r.unread).map((r) => r.id)).toEqual([11, 16]);
    expect(replies[5].author).toBeUndefined();
    expect(replies[5].attachments).toMatchObject([{ display_name: 'map.pdf' }]);
  });

  it('posts a reply, with its file in the request itself', async () => {
    const { calls } = installFetch(() => json({ id: 30, user_id: 42, user_name: 'Sam', parent_id: 10, created_at: '2026-10-01T10:00:00Z', message: '<p>hi</p>', attachment: { id: 5, display_name: 'a.txt', url: 'u' } }, { status: 201 }));
    expect(await api().postReply(7, 91, '<p>hi</p>', { parentId: 10, file: new File(['x'], 'a.txt') })).toMatchObject({ id: 30, author: 'Sam', author_id: 42, parent_id: 10, attachments: [{ display_name: 'a.txt' }] });
    expect(calls[0].url.pathname).toBe('/api/v1/courses/7/discussion_topics/91/entries/10/replies');
    const body = calls[0].init!.body as FormData;
    expect(body.get('message')).toBe('<p>hi</p>');
    expect((body.get('attachment') as File).name).toBe('a.txt');
    expect(calls[0].headers['Content-Type']).toBeUndefined(); // the browser sets it, with the boundary
    await api().postReply(7, 91, '<p>hi</p>');
    expect(calls[1].url.pathname).toBe('/api/v1/courses/7/discussion_topics/91/entries');
    expect(calls[1].init?.body).toBe('{"message":"<p>hi</p>"}');
  });

  it('asks again while Canvas is still preparing the replies (503), but not after other failures', async () => {
    let n = 0;
    installFetch(() => (n++ === 0 ? new Response('', { status: 503 }) : json({ view: [{ id: 1, created_at: '2026-10-01T10:00:00Z', message: 'hi' }] })));
    expect(await api().getTopicReplies(7, 91)).toHaveLength(1);
    const { calls } = installFetch(() => new Response('"require_initial_post"', { status: 403 }));
    await expect(api().getTopicReplies(7, 91)).rejects.toMatchObject({ kind: 'forbidden', message: expect.stringContaining('require_initial_post') });
    expect(calls).toHaveLength(1);
  });
});

describe('writes', () => {
  it('marks a module item as read', async () => {
    const { calls } = installFetch(() => json({}));
    await api().markModuleItemRead(1, 2, 3);
    expect(calls[0].init?.method).toBe('POST');
    expect(calls[0].url.pathname).toBe('/api/v1/courses/1/modules/2/items/3/mark_read');
  });

  it('posts a text submission as nested JSON', async () => {
    const { calls } = installFetch(() => json({ workflow_state: 'submitted' }));
    await api().submitAssignment(1, 2, { submission_type: 'online_text_entry', body: 'my answer' });
    expect(calls[0].url.pathname).toBe('/api/v1/courses/1/assignments/2/submissions');
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({ submission: { submission_type: 'online_text_entry', body: 'my answer' } });
  });

  it('posts a comment with the real user id', async () => {
    const { calls } = installFetch(() => json({}));
    await api().postSubmissionComment(1, 2, 99, 'hello');
    expect(calls[0].init?.method).toBe('PUT');
    expect(calls[0].url.pathname).toBe('/api/v1/courses/1/assignments/2/submissions/99');
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({ comment: { text_comment: 'hello' } });
  });

  it('uploads a submission file through the slot endpoint for that assignment', async () => {
    const { calls } = installFetch(
      ({ url }) => (url.pathname.endsWith('/submissions/self/files') ? json({ upload_url: 'https://storage.test/u', upload_params: {} }) : undefined),
      ({ url }) => (url.host === 'storage.test' ? json({ id: 5 }, { status: 201 }) : undefined),
    );
    expect(await api().uploadSubmissionFile(1, 2, new File(['x'], 'a.txt'))).toMatchObject({ id: 5 });
    expect(calls[0].url.pathname).toBe('/api/v1/courses/1/assignments/2/submissions/self/files');
  });
});

describe('getConversations', () => {
  it('uses your own newest message for the sent folder (Canvas names it last_authored_message there)', async () => {
    const api = createCanvasApi({ baseUrl: 'https://school.test', token: 't' });
    installFetch(({ url }) =>
      url.pathname === '/api/v1/conversations'
        ? json([{ id: 1, subject: 'Q', workflow_state: 'read', last_message: null, last_message_at: null, last_authored_message: 'Mine', last_authored_message_at: '2026-10-29T10:42:00Z', message_count: 1, participants: [] }])
        : undefined,
    );
    const [sent] = await api.getConversations('sent');
    expect(sent).toMatchObject({ last_message: 'Mine', last_message_at: '2026-10-29T10:42:00Z' });
    expect(sent).not.toHaveProperty('last_authored_message');
  });

  // A mailbox of 4 pages of 50: Messages reads one page, marked as having more, and older pages only when asked.
  const mailbox = () =>
    installFetch(({ url }) => {
      if (url.pathname !== '/api/v1/conversations') return undefined;
      const page = Number(url.searchParams.get('page') ?? 1);
      const items = Array.from({ length: 50 }, (_, i) => ({ id: (page - 1) * 50 + i + 1, participants: [] }));
      const next = page < 4 ? { Link: `<https://school.test/api/v1/conversations?scope=inbox&page=${page + 1}&per_page=50>; rel="next"`, 'Content-Type': 'application/json' } : undefined;
      return json(items, next ? { headers: next } : {});
    });

  it('reads one page of a folder, marked as cut while Canvas has older conversations', async () => {
    const { calls } = mailbox();
    const list = await createCanvasApi({ baseUrl: 'https://school.test', token: 't' }).getConversations('inbox');
    expect(calls).toHaveLength(1);
    expect(list).toHaveLength(50);
    expect(isCut(list)).toBe(true);
    expect(Object.keys(list)).not.toContain('more'); // a plain array to everything else
  });

  it('reads as many pages as asked, and is not cut once the folder ends', async () => {
    const { calls } = mailbox();
    const api = createCanvasApi({ baseUrl: 'https://school.test', token: 't' });
    const two = await api.getConversations('inbox', [], 2);
    expect(calls).toHaveLength(2);
    expect(two.map((c) => c.id).slice(48, 52)).toEqual([49, 50, 51, 52]);
    expect(isCut(two)).toBe(true);
    const all = await api.getConversations('inbox', [], 4);
    expect(all).toHaveLength(200);
    expect(isCut(all)).toBe(false);
  });
});

describe('message attachments', () => {
  it('uploads each file to "conversation attachments" first, then replies with their ids', async () => {
    const api = createCanvasApi({ baseUrl: 'https://school.test', token: 't' });
    const { calls } = installFetch(
      ({ url }) => (url.pathname === '/api/v1/users/self/files' ? json({ upload_url: 'https://storage.test/up', upload_params: { k: 'v' } }) : undefined),
      ({ url }) => (url.host === 'storage.test' ? json({ id: 77 }, { status: 201 }) : undefined),
      ({ url }) => (url.pathname === '/api/v1/conversations/8/add_message' ? json({ id: 8, messages: [{ id: 1, body: 'hi' }] }) : undefined),
    );
    await api.replyToConversation(8, 'hi', [new File(['x'], 'a.txt', { type: 'text/plain' })]);
    expect(JSON.parse(String(calls[0].init?.body))).toMatchObject({ name: 'a.txt', parent_folder_path: 'conversation attachments' });
    expect(calls[1].headers.Authorization).toBeUndefined(); // the storage host never sees the token
    expect(JSON.parse(String(calls[2].init?.body))).toEqual({ body: 'hi', attachment_ids: ['77'] });
  });
});

describe('markConversationRead', () => {
  it('tells Canvas the conversation is read', async () => {
    const api = createCanvasApi({ baseUrl: 'https://school.test', token: 't' });
    const { calls } = installFetch(({ url }) => (url.pathname === '/api/v1/conversations/8' ? json({ id: 8, workflow_state: 'read' }) : undefined));
    await api.markConversationRead(8);
    expect(calls[0].init?.method).toBe('PUT');
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({ conversation: { workflow_state: 'read' } });
  });
});

// --- discussions: starting one, editing replies, likes, checkpoints, subscriptions, groups ---
describe('discussions', () => {
  it('reads a group discussion under /groups, with likes', async () => {
    const { calls } = installFetch(() =>
      json({ participants: [{ id: 1, display_name: 'Ana' }], view: [{ id: 10, user_id: 1, created_at: '2026-10-01T10:00:00Z', message: 'hi', rating_sum: 3 }, { id: 11, user_id: 1, created_at: '2026-10-02T10:00:00Z', message: 'yo' }], entry_ratings: { '10': 1 } }),
    );
    const replies = await api().getTopicReplies({ groupId: 5 }, 91);
    expect(calls[0].url.pathname).toBe('/api/v1/groups/5/discussion_topics/91/view');
    expect(replies[0]).toMatchObject({ id: 10, rating_sum: 3, liked: true });
    expect(replies[1].liked).toBeUndefined();
    expect(replies[1].rating_sum).toBeUndefined();
    await api().postReply({ groupId: 5 }, 91, 'x').catch(() => {});
    expect(calls[1].url.pathname).toBe('/api/v1/groups/5/discussion_topics/91/entries');
  });

  it('reads whether the student may start a discussion', async () => {
    const { calls } = installFetch(() => json({ id: 7, permissions: { create_discussion_topic: true } }));
    expect(await api().canStartDiscussion(7)).toBe(true);
    expect(calls[0].url.pathname).toBe('/api/v1/courses/7');
    expect(calls[0].url.searchParams.getAll('include[]')).toEqual(['permissions']);
    installFetch(() => json({ id: 7, permissions: {} }));
    expect(await api().canStartDiscussion(7)).toBe(false);
  });

  it('starts a discussion, as JSON or with its file in the request', async () => {
    const { calls } = installFetch(() => json({ id: 40, title: 'Q' }, { status: 201 }));
    expect(await api().createDiscussion(7, 'Q', '<p>hi</p>')).toMatchObject({ id: 40 });
    expect(calls[0].init?.method).toBe('POST');
    expect(calls[0].url.pathname).toBe('/api/v1/courses/7/discussion_topics');
    expect(JSON.parse(calls[0].init!.body as string)).toEqual({ title: 'Q', message: '<p>hi</p>' });
    await api().createDiscussion({ groupId: 5 }, 'Q', '<p>hi</p>', new File(['x'], 'a.txt'));
    expect(calls[1].url.pathname).toBe('/api/v1/groups/5/discussion_topics');
    const body = calls[1].init!.body as FormData;
    expect(body.get('title')).toBe('Q');
    expect((body.get('attachment') as File).name).toBe('a.txt');
  });

  it('edits, deletes, likes and marks a reply unread; subscribes and unsubscribes', async () => {
    const { calls } = installFetch(() => json({ id: 10, user_id: 1, user_name: 'Ana', created_at: '2026-10-01T10:00:00Z', message: '<p>new</p>' }));
    expect(await api().editReply(7, 91, 10, '<p>new</p>')).toMatchObject({ id: 10, author: 'Ana', message: '<p>new</p>' });
    await api().deleteReply(7, 91, 10);
    await api().rateReply(7, 91, 10, true);
    await api().rateReply(7, 91, 10, false);
    await api().markReplyUnread(7, 91, 10);
    await api().setTopicSubscribed(7, 91, true);
    await api().setTopicSubscribed(7, 91, false);
    const entry = '/api/v1/courses/7/discussion_topics/91/entries/10';
    expect(calls.map((c) => [c.init?.method, c.url.pathname])).toEqual([
      ['PUT', entry],
      ['DELETE', entry],
      ['POST', `${entry}/rating`],
      ['POST', `${entry}/rating`],
      ['DELETE', `${entry}/read`],
      ['PUT', '/api/v1/courses/7/discussion_topics/91/subscribed'],
      ['DELETE', '/api/v1/courses/7/discussion_topics/91/subscribed'],
    ]);
    expect(JSON.parse(calls[0].init!.body as string)).toEqual({ message: '<p>new</p>' });
    expect(JSON.parse(calls[2].init!.body as string)).toEqual({ rating: 1 });
    expect(JSON.parse(calls[3].init!.body as string)).toEqual({ rating: 0 });
  });

  it('reads a graded discussion’s checkpoints, [] without them', async () => {
    const { calls } = installFetch(() => json({ id: 3, has_sub_assignments: true, checkpoints: [{ tag: 'reply_to_topic', due_at: '2026-10-01T10:00:00Z' }, { tag: 'reply_to_entry', due_at: '2026-10-08T10:00:00Z' }] }));
    expect((await api().getDiscussionCheckpoints(7, 3)).map((c) => c.tag)).toEqual(['reply_to_topic', 'reply_to_entry']);
    expect(calls[0].url.pathname).toBe('/api/v1/courses/7/assignments/3');
    expect(calls[0].url.searchParams.getAll('include[]')).toEqual(['checkpoints']);
    installFetch(() => json({ id: 3, has_sub_assignments: false, checkpoints: [] }));
    expect(await api().getDiscussionCheckpoints(7, 3)).toEqual([]);
  });
});

// --- Course tabs (outcomes, conferences, collaborations) ---

describe('getOutcomeResults', () => {
  it('asks for the student’s own rollup and pairs each outcome with its score, mastery and rating', async () => {
    const { calls } = installFetch(({ url }) =>
      url.pathname === '/api/v1/courses/9/outcome_rollups'
        ? json({
            rollups: [{ scores: [{ score: 3, links: { outcome: 11 } }, { score: 2, links: { outcome: '12' } }] }],
            linked: {
              outcomes: [
                { id: 11, title: 'Lab safety', mastery_points: 3, points_possible: 4, ratings: [{ description: 'Exceeds', points: 4 }, { description: 'Meets', points: 3 }, { description: 'Below', points: 0 }] },
                { id: 12, title: 'x', display_name: 'Graphs', mastery_points: 3, points_possible: 4 },
                { id: 13, title: 'Statistics' },
              ],
            },
          })
        : undefined,
    );
    expect(await api().getOutcomeResults(9, 42)).toEqual([
      { id: 11, title: 'Lab safety', score: 3, points_possible: 4, mastery_points: 3, mastered: true, rating: 'Meets' },
      { id: 12, title: 'Graphs', score: 2, points_possible: 4, mastery_points: 3, mastered: false, rating: undefined },
      { id: 13, title: 'Statistics', score: null, points_possible: undefined, mastery_points: undefined, mastered: null, rating: undefined },
    ]);
    expect(calls[0].url.searchParams.getAll('user_ids[]')).toEqual(['42']);
    expect(calls[0].url.searchParams.getAll('include[]')).toEqual(['outcomes']);
  });

  it('is null when Canvas refuses the student, and still fails on other errors', async () => {
    installFetch(() => err(403, 'user not authorized to perform that action'));
    expect(await api().getOutcomeResults(9, 42)).toBeNull();
    installFetch(() => err(500, 'boom'));
    await expect(api().getOutcomeResults(9, 42)).rejects.toBeInstanceOf(CanvasApiError);
  });
});

describe('getCourseQuizzes', () => {
  it('lists the classic quizzes, practice ones included', async () => {
    installFetch(({ url }) => (url.pathname === '/api/v1/courses/9/quizzes' ? json([{ id: 1, title: 'Warm-up', quiz_type: 'practice_quiz' }]) : undefined));
    expect(await api().getCourseQuizzes(9)).toEqual([{ id: 1, title: 'Warm-up', quiz_type: 'practice_quiz' }]);
  });
  it('is null when the Quizzes tab is hidden', async () => {
    installFetch(({ url }) => (url.pathname === '/api/v1/courses/9/quizzes' ? err(404, 'disabled') : undefined));
    expect(await api().getCourseQuizzes(9)).toBeNull();
  });
});

describe('getConferences and getCollaborations', () => {
  it('unwraps the conferences list', async () => {
    installFetch(({ url }) => (url.pathname === '/api/v1/courses/9/conferences' ? json({ conferences: [{ id: 5, title: 'Office hours' }] }) : undefined));
    expect(await api().getConferences(9)).toEqual([{ id: 5, title: 'Office hours' }]);
  });

  it('lists collaborations', async () => {
    installFetch(({ url }) => (url.pathname === '/api/v1/courses/9/collaborations' ? json([{ id: 6, title: 'Lab report' }]) : undefined));
    expect(await api().getCollaborations(9)).toEqual([{ id: 6, title: 'Lab report' }]);
  });

  it('are null when the feature is off at the school', async () => {
    installFetch(() => err(404, 'The specified resource does not exist.'));
    expect(await api().getConferences(9)).toBeNull();
    expect(await api().getCollaborations(9)).toBeNull();
  });
});

// modules-links
describe('module progress and the item sequence', () => {
  it('reads module state, prerequisites and item requirements as Canvas sends them', async () => {
    const { calls } = installFetch(({ url }) =>
      url.pathname === '/api/v1/courses/3/modules'
        ? json([
            {
              id: 10,
              name: 'Week 2',
              position: 2,
              state: 'locked',
              unlock_at: '2026-12-20T08:00:00Z',
              prerequisite_module_ids: [9],
              require_sequential_progress: true,
              items_count: 1,
              items: [
                { id: 100, module_id: 10, position: 1, title: 'Read me', type: 'Page', page_url: 'read-me', completion_requirement: { type: 'must_mark_done', completed: false }, content_details: { locked_for_user: true, lock_explanation: 'This page is locked until <b>Dec 20</b>.' } },
              ],
            },
          ])
        : undefined,
    );
    const [m] = await api().getModules(3);
    expect(calls[0].url.searchParams.getAll('include[]')).toEqual(['items', 'content_details']);
    expect(m).toMatchObject({ state: 'locked', prerequisite_module_ids: [9], require_sequential_progress: true });
    expect(m.items?.[0].completion_requirement).toEqual({ type: 'must_mark_done', completed: false });
    expect(m.items?.[0].content_details?.locked_for_user).toBe(true);
  });

  it('marks an item done with PUT and undoes it with DELETE', async () => {
    const { calls } = installFetch(({ url }) => (url.pathname === '/api/v1/courses/3/modules/10/items/100/done' ? new Response(null, { status: 204 }) : undefined));
    await api().setModuleItemDone(3, 10, 100, true);
    await api().setModuleItemDone(3, 10, 100, false);
    expect(calls.map((c) => c.init?.method)).toEqual(['PUT', 'DELETE']);
  });

  it('asks for the sequence by asset, and treats a 404 as not in a module', async () => {
    const seq = { items: [{ prev: null, current: { id: 100, module_id: 10, position: 1, title: 'A', type: 'Assignment', content_id: 5 }, next: { id: 101, module_id: 10, position: 2, title: 'B', type: 'Page', page_url: 'b' } }], modules: [{ id: 10, name: 'Week 2' }] };
    const { calls } = installFetch(({ url }) =>
      url.pathname === '/api/v1/courses/3/module_item_sequence' ? (url.searchParams.get('asset_id') === '5' ? json(seq) : err(404, 'not found')) : undefined,
    );
    expect(await api().getModuleItemSequence(3, 'Assignment', 5)).toEqual(seq);
    expect(calls[0].url.searchParams.get('asset_type')).toBe('Assignment');
    expect(await api().getModuleItemSequence(3, 'Discussion', 6)).toEqual({ items: [] });
  });
});

// messages area
describe('Inbox folders, filters and thread actions', () => {
  it('reads a folder narrowed to a course and a person with filter[] and filter_mode=and', async () => {
    const api = createCanvasApi({ baseUrl: 'https://school.test', token: 't' });
    const { calls } = installFetch(({ url }) => (url.pathname === '/api/v1/conversations' ? json([]) : undefined));
    await api.getConversations('starred', ['course_12', 'user_5']);
    expect(calls[0].url.searchParams.get('scope')).toBe('starred');
    expect(calls[0].url.searchParams.getAll('filter[]')).toEqual(['course_12', 'user_5']);
    expect(calls[0].url.searchParams.get('filter_mode')).toBe('and');
  });

  it('sends no filter when none is chosen', async () => {
    const api = createCanvasApi({ baseUrl: 'https://school.test', token: 't' });
    const { calls } = installFetch(({ url }) => (url.pathname === '/api/v1/conversations' ? json([]) : undefined));
    await api.getConversations('archived');
    expect(calls[0].url.searchParams.has('filter[]')).toBe(false);
    expect(calls[0].url.searchParams.has('filter_mode')).toBe(false);
  });

  it('stars, archives or marks unread with PUT conversation[...], and deletes with DELETE', async () => {
    const api = createCanvasApi({ baseUrl: 'https://school.test', token: 't' });
    const { calls } = installFetch(({ url }) => (url.pathname === '/api/v1/conversations/8' ? json({ id: 8 }) : undefined));
    await api.updateConversation(8, { starred: true });
    await api.updateConversation(8, { workflow_state: 'archived' });
    await api.deleteConversation(8);
    expect(calls.map((c) => c.init?.method)).toEqual(['PUT', 'PUT', 'DELETE']);
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({ conversation: { starred: true } });
    expect(JSON.parse(String(calls[1].init?.body))).toEqual({ conversation: { workflow_state: 'archived' } });
    expect(calls[2].init?.body).toBeUndefined();
  });
});

// --- account-search ---

describe('getCanvasAccount', () => {
  it('joins the profile with what /users/self says the student may change', async () => {
    installFetch(({ url }) =>
      url.pathname === '/api/v1/users/self/profile'
        ? json({ id: 5, name: 'Elena Ruiz', short_name: 'Elena', bio: 'Hi', avatar_url: 'https://school.test/old.png' })
        : url.pathname === '/api/v1/users/self'
          ? json({ id: 5, avatar_url: 'https://school.test/a.png', pronouns: null, permissions: { can_update_name: true, can_update_avatar: false } })
          : undefined,
    );
    expect(await api().getCanvasAccount()).toEqual({
      id: 5,
      name: 'Elena Ruiz',
      short_name: 'Elena',
      bio: 'Hi',
      avatar_url: 'https://school.test/a.png',
      pronouns: null,
      pronounsEnabled: true,
      canUpdateName: true,
      canUpdateAvatar: false,
    });
  });

  it('reads pronouns as off and nothing as editable when Canvas says nothing', async () => {
    installFetch(({ url }) =>
      url.pathname === '/api/v1/users/self/profile' ? json({ id: 5, name: 'Elena Ruiz' }) : url.pathname === '/api/v1/users/self' ? json({ id: 5 }) : undefined,
    );
    expect(await api().getCanvasAccount()).toMatchObject({ pronounsEnabled: false, canUpdateName: false, canUpdateAvatar: false, bio: null });
  });
});

describe('getEPortfolios', () => {
  it('lists the student\'s ePortfolios that are not deleted', async () => {
    installFetch(({ url }) =>
      url.pathname === '/api/v1/users/self/eportfolios'
        ? json([
            { id: 1, user_id: 5, name: 'Lab work', workflow_state: 'active' },
            { id: 2, user_id: 5, name: 'Old', workflow_state: 'deleted' },
          ])
        : undefined,
    );
    expect((await api().getEPortfolios())?.map((e) => e.name)).toEqual(['Lab work']);
  });

  it('reads a refusal (ePortfolios off at the school) as null, apart from having none', async () => {
    installFetch(({ url }) => (url.pathname === '/api/v1/users/self/eportfolios' ? err(401, 'user not authorized to perform that action') : undefined));
    expect(await api().getEPortfolios()).toBeNull();
    vi.unstubAllGlobals();
    installFetch(({ url }) => (url.pathname === '/api/v1/users/self/eportfolios' ? json([]) : undefined));
    expect(await api().getEPortfolios()).toEqual([]);
  });
});

describe('smartSearch', () => {
  it('sends q and reads Canvas\'s { results } wrapper, closest first', async () => {
    const { calls } = installFetch(({ url }) =>
      url.pathname === '/api/v1/courses/3/smartsearch'
        ? json({ results: [{ content_id: 1, content_type: 'WikiPage', title: 'Far', html_url: 'x', distance: 0.8 }, { content_id: 2, content_type: 'Assignment', title: 'Near', html_url: 'y', distance: 0.2 }] })
        : undefined,
    );
    expect((await api().smartSearch(3, 'cell wall')).map((r) => r.title)).toEqual(['Near', 'Far']);
    expect(calls[0].url.searchParams.get('q')).toBe('cell wall');
  });

  it('reads a bare list too, and throws when Smart Search is off', async () => {
    installFetch(({ url }) => (url.pathname === '/api/v1/courses/3/smartsearch' ? json([{ content_id: 1, content_type: 'WikiPage', title: 'A', html_url: 'x' }]) : undefined));
    expect(await api().smartSearch(3, 'a')).toHaveLength(1);
    installFetch(({ url }) => (url.pathname === '/api/v1/courses/4/smartsearch' ? err(404, 'The specified resource does not exist.') : undefined));
    await expect(api().smartSearch(4, 'a')).rejects.toMatchObject({ kind: 'not_found' });
  });
});

describe('profile changes', () => {
  it('sends the changed fields as user[…] to /users/self', async () => {
    const { calls } = installFetch(({ url }) => (url.pathname === '/api/v1/users/self' ? json({ id: 5 }) : undefined));
    await api().updateCanvasProfile({ short_name: 'Ele', pronouns: 'she/her' });
    expect(calls[0].init?.method).toBe('PUT');
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({ user: { short_name: 'Ele', pronouns: 'she/her' } });
  });

  it('passes a refusal on as forbidden', async () => {
    installFetch(({ url }) => (url.pathname === '/api/v1/users/self' ? err(403, 'user not authorized to perform that action') : undefined));
    await expect(api().updateCanvasProfile({ bio: 'x' })).rejects.toMatchObject({ kind: 'forbidden' });
  });

  it('uploads a picture to "profile pictures", then chooses it by the token Canvas lists for it', async () => {
    const { calls } = installFetch(
      ({ url, init }) => (url.pathname === '/api/v1/users/self/files' && init?.method === 'POST' ? json({ upload_url: 'https://storage.test/up', upload_params: {} }) : undefined),
      ({ url }) => (url.host === 'storage.test' ? json({ id: 42 }, { status: 201 }) : undefined),
      ({ url }) =>
        url.pathname === '/api/v1/users/self/avatars'
          ? json([
              { type: 'gravatar', url: 'g', token: 'tg', display_name: 'gravatar' },
              { type: 'attachment', id: 42, url: 'a', token: 't42', display_name: 'me.png' },
            ])
          : undefined,
      ({ url }) => (url.pathname === '/api/v1/users/self' ? json({ id: 5 }) : undefined),
    );
    await api().uploadAvatar(new File(['x'], 'me.png', { type: 'image/png' }));
    expect(JSON.parse(String(calls[0].init?.body))).toMatchObject({ name: 'me.png', parent_folder_path: 'profile pictures' });
    expect(JSON.parse(String(calls.at(-1)?.init?.body))).toEqual({ user: { avatar: { token: 't42' } } });
  });
});

describe('notification preferences', () => {
  it('lists only email channels', async () => {
    installFetch(({ url }) =>
      url.pathname === '/api/v1/users/self/communication_channels'
        ? json([
            { id: 1, type: 'email', address: 'ana@school.test', workflow_state: 'active' },
            { id: 2, type: 'push', address: 'For All Devices', workflow_state: 'active' },
          ])
        : undefined,
    );
    expect((await api().getEmailChannels()).map((c) => c.id)).toEqual([1]);
  });

  it('reads a channel\'s preferences and sets a whole category', async () => {
    const { calls } = installFetch(({ url }) =>
      url.pathname === '/api/v1/users/self/communication_channels/1/notification_preferences'
        ? json({ notification_preferences: [{ notification: 'new_announcement', category: 'announcement', frequency: 'daily' }] })
        : url.pathname === '/api/v1/users/self/communication_channels/1/notification_preference_categories/due_date'
          ? json({ notification_preferences: [] })
          : undefined,
    );
    expect(await api().getNotificationPreferences(1)).toEqual([{ notification: 'new_announcement', category: 'announcement', frequency: 'daily' }]);
    await api().setNotificationCategory(1, 'due_date', 'never');
    expect(calls[1].init?.method).toBe('PUT');
    expect(JSON.parse(String(calls[1].init?.body))).toEqual({ notification_preferences: { frequency: 'never' } });
  });
});

// --- Grades area: grading periods ---

describe('grading periods', () => {
  it('reads the periods out of Canvas’s wrapper, by start date', async () => {
    installFetch(({ url }) =>
      url.pathname === '/api/v1/courses/7/grading_periods'
        ? json({ grading_periods: [{ id: 2, title: 'Q2', start_date: '2026-11-01T00:00:00Z' }, { id: 1, title: 'Q1', start_date: '2026-09-01T00:00:00Z' }] })
        : undefined,
    );
    expect((await api().getGradingPeriods(7)).map((p) => p.id)).toEqual([1, 2]);
  });

  it('gives [] when the course has none', async () => {
    installFetch(() => json({ grading_periods: [] }));
    expect(await api().getGradingPeriods(7)).toEqual([]);
  });

  it('asks for one period’s assignment groups, and your grade in that period', async () => {
    const { calls } = installFetch(({ url }) =>
      url.pathname.endsWith('/enrollments') ? json([{ type: 'StudentEnrollment', grades: { current_score: 88.5, current_grade: 'B+' } }]) : json([]),
    );
    await api().getAssignmentGroups(7, 3);
    expect(calls[0].url.searchParams.get('grading_period_id')).toBe('3');
    expect(await api().getPeriodGrades(7, 3)).toEqual({ current_score: 88.5, current_grade: 'B+' });
    const q = calls[1].url.searchParams;
    expect([q.get('user_id'), q.getAll('type[]'), q.get('grading_period_id')]).toEqual(['self', ['StudentEnrollment'], '3']);
  });

  it('asks every course for the current period’s scores and the letters-only setting', async () => {
    const { calls } = installFetch(() => json({ id: 7, name: 'Bio' }));
    await api().getCourse(7);
    expect(calls[0].url.searchParams.getAll('include[]')).toEqual(['total_scores', 'term', 'current_grading_period_scores', 'restrict_quantitative_data']);
  });
});

// --- Grades area: letter grading schemes ---

describe('grading standards', () => {
  const scheme = [{ name: 'B', value: 0.8 }, { name: 'A', value: 0.9 }, { name: 'F', value: 0 }];
  it('reads the course’s standard, letters from the highest bound down', async () => {
    installFetch(({ url }) => (url.pathname === '/api/v1/courses/7/grading_standards/5' ? json({ id: 5, title: 'Letters', grading_scheme: scheme }) : undefined));
    expect((await api().getGradingStandard(7, 5))?.grading_scheme.map((r) => r.name)).toEqual(['A', 'B', 'F']);
  });

  it('falls back to the list of visible standards when the single one is refused', async () => {
    const { calls } = installFetch(({ url }) =>
      url.pathname === '/api/v1/courses/7/grading_standards/5'
        ? new Response(JSON.stringify({ errors: [{ message: 'user not authorized to perform that action' }] }), { status: 401 })
        : url.pathname === '/api/v1/courses/7/grading_standards'
          ? json([{ id: 4, grading_scheme: [{ name: 'X', value: 0 }] }, { id: 5, grading_scheme: scheme }])
          : undefined,
    );
    expect((await api().getGradingStandard(7, 5))?.id).toBe(5);
    expect(calls).toHaveLength(2);
  });

  it('gives null when Canvas refuses both, or the scheme is empty', async () => {
    installFetch(() => new Response('{}', { status: 403 }));
    expect(await api().getGradingStandard(7, 5)).toBeNull();
    installFetch(() => json({ id: 5, grading_scheme: [] }));
    expect(await api().getGradingStandard(7, 5)).toBeNull();
  });
});

// --- gaps/assignments ---------------------------------------------------------------------------------------------------

describe('assignment page extras', () => {
  it('reads the peer reviews assigned to the student, keeping anonymous ones nameless', async () => {
    const { calls } = installFetch(({ url }) =>
      url.pathname === '/api/graphql'
        ? json({
            data: {
              assignment: {
                assessmentRequestsForCurrentUser: [
                  { _id: '11', workflowState: 'assigned', available: true, anonymousId: null, anonymizedUser: { _id: '7', name: 'Ana' } },
                  { _id: '12', workflowState: 'completed', available: true, anonymousId: 'xY1z', anonymizedUser: null },
                ],
              },
            },
          })
        : undefined,
    );
    expect(await api().getPeerReviewTasks(5)).toEqual([
      { id: '11', workflowState: 'assigned', available: true, userId: 7, userName: 'Ana' },
      { id: '12', workflowState: 'completed', available: true, anonymousId: 'xY1z' },
    ]);
    expect(JSON.parse(String(calls[0].init?.body)).variables).toEqual({ id: '5' });
  });

  it('reads whether the rubric takes a self-assessment', async () => {
    installFetch(({ url }) => (url.pathname === '/api/graphql' ? json({ data: { assignment: { rubricSelfAssessmentEnabled: true, canUpdateRubricSelfAssessment: false, rubricAssociation: { _id: '31' } } } }) : undefined));
    expect(await api().getRubricSelfAssessment(5)).toEqual({ enabled: true, canUpdate: false, associationId: 31 });
    installFetch(({ url }) => (url.pathname === '/api/graphql' ? json({ data: { assignment: { rubricSelfAssessmentEnabled: false, canUpdateRubricSelfAssessment: false, rubricAssociation: null } } }) : undefined));
    expect((await api().getRubricSelfAssessment(5)).associationId).toBeNull();
  });

  it('posts a comment with attached files, uploaded to the comment slot first', async () => {
    const { calls } = installFetch(
      ({ url }) => (url.pathname === '/api/v1/courses/1/assignments/2/submissions/99/comments/files' ? json({ upload_url: 'https://storage.test/u', upload_params: {} }) : undefined),
      ({ url }) => (url.host === 'storage.test' ? json({ id: 8 }, { status: 201 }) : undefined),
      ({ url }) => (url.pathname === '/api/v1/courses/1/assignments/2/submissions/99' ? json({}) : undefined),
    );
    const file = await api().uploadSubmissionCommentFile(1, 2, 99, new File(['x'], 'notes.txt'));
    await api().postSubmissionComment(1, 2, 99, 'see attached', [file.id]);
    const put = calls.find((c) => c.init?.method === 'PUT')!;
    expect(JSON.parse(String(put.init?.body))).toEqual({ comment: { text_comment: 'see attached', file_ids: [8] } });
  });

  it('submits a website address', async () => {
    const { calls } = installFetch(() => json({ workflow_state: 'submitted' }));
    await api().submitAssignment(1, 2, { submission_type: 'online_url', url: 'https://example.org/work' });
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({ submission: { submission_type: 'online_url', url: 'https://example.org/work' } });
  });
});

describe('getTopicReplies: an anonymous discussion (bug 21)', () => {
  it('reads the replies through GraphQL, every page, without the names Canvas hides', async () => {
    let page = 0;
    const { calls } = installFetch(({ url }) => {
      if (url.pathname !== '/api/graphql') return undefined;
      page++;
      return json({
        data: {
          legacyNode: {
            discussionEntriesConnection:
              page === 1
                ? {
                    nodes: [
                      { _id: '1', createdAt: '2026-12-01T10:00:00Z', message: '<p>First</p>', parentId: null, author: null, anonymousAuthor: { shortName: 'Anonymous 1' }, entryParticipant: { read: false, rating: null } },
                      { _id: '2', createdAt: '2026-12-01T11:00:00Z', message: '<p>Mine</p>', parentId: '1', author: null, anonymousAuthor: { shortName: 'current_user' }, entryParticipant: { read: true, rating: true }, ratingSum: 2 },
                    ],
                    pageInfo: { hasNextPage: true, endCursor: 'c1' },
                  }
                : {
                    nodes: [
                      { _id: '3', createdAt: '2026-12-01T12:00:00Z', message: '<p>Named</p>', author: { _id: '7', name: 'Ana' }, entryParticipant: { read: true } },
                      { _id: '4', createdAt: '2026-12-01T13:00:00Z', deleted: true },
                    ],
                    pageInfo: { hasNextPage: false, endCursor: null },
                  },
          },
        },
      });
    });
    const replies = await api().getTopicReplies(9, 50, { anonymous: true });
    expect(replies.map((r) => [r.id, r.author, r.author_id, r.parent_id, r.unread, r.mine, r.liked])).toEqual([
      [1, 'Anonymous 1', undefined, undefined, true, undefined, undefined],
      [2, undefined, undefined, 1, false, true, true],
      [3, 'Ana', 7, undefined, false, undefined, undefined],
    ]);
    expect(calls.every((c) => !c.url.pathname.endsWith('/view'))).toBe(true);
    expect(JSON.parse(String(calls[1].init?.body)).variables).toEqual({ id: '50', after: 'c1' });
  });
});

describe('getSubmittedFiles', () => {
  it('lists the files of every attempt of the student’s submissions in the course, newest first, once each', async () => {
    const file = (id: number, name: string) => ({ id, display_name: name, url: `https://school.test/files/${id}/download?verifier=v` });
    const { calls } = installFetch(({ url }) =>
      url.pathname === '/api/v1/courses/1/students/submissions'
        ? json([
            {
              assignment_id: 7,
              attempt: 2,
              submission_history: [
                { attempt: 1, submitted_at: '2026-11-01T10:00:00Z', attachments: [file(70, 'draft.pdf')] },
                { attempt: 2, submitted_at: '2026-11-03T10:00:00Z', attachments: [file(71, 'final.pdf')] },
              ],
            },
            // No history: the submission itself is the only attempt; a file it shares with another is listed once.
            { assignment_id: 8, attempt: 1, submitted_at: '2026-11-02T10:00:00Z', attachments: [file(80, 'lab.xlsx'), file(70, 'draft.pdf')] },
            { assignment_id: 9, workflow_state: 'unsubmitted', submission_history: [{ attempt: null }] },
          ])
        : undefined,
    );
    const list = await api().getSubmittedFiles(1);
    expect(calls[0].url.searchParams.getAll('student_ids[]')).toEqual(['self']);
    expect(calls[0].url.searchParams.getAll('include[]')).toEqual(['submission_history']);
    expect(list.map((f) => [f.file.display_name, f.assignmentId, f.attempt])).toEqual([
      ['final.pdf', 7, 2],
      ['lab.xlsx', 8, 1],
      ['draft.pdf', 7, 1],
    ]);
  });
});

describe('planner notes and missing work', () => {
  it('changes a note with PUT, and reads missing work that can still be handed in', async () => {
    const { calls } = installFetch(({ url, init }) =>
      url.pathname === '/api/v1/planner_notes/55' && init?.method === 'PUT' ? json({ id: 55 }) : url.pathname === '/api/v1/users/self/missing_submissions' ? json([{ id: 7 }]) : undefined,
    );
    await api().updatePlannerNote(55, { title: 'New title', course_id: null });
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({ title: 'New title', course_id: null });
    expect(await api().getMissingSubmissions()).toEqual([{ id: 7 }]);
    expect(calls[1].url.searchParams.getAll('filter[]')).toEqual(['submittable']);
  });
});

describe('repeating events', () => {
  it('changes or deletes one of a series with Canvas’s which', async () => {
    const { calls } = installFetch(({ url }) => (url.pathname === '/api/v1/calendar_events/9' ? json({ id: 9 }) : undefined));
    await api().updatePersonalEvent(9, { title: 'Study', start_at: 'a', end_at: 'b' }, 'one');
    expect(JSON.parse(String(calls[0].init?.body))).toMatchObject({ which: 'one', calendar_event: { title: 'Study' } });
    await api().deleteCalendarEvent(9, 'following');
    expect(calls[1].init?.method).toBe('DELETE');
    expect(calls[1].url.searchParams.get('which')).toBe('following');
    await api().deleteCalendarEvent(9);
    expect(calls[2].url.search).toBe('');
  });
});

describe('group assignments', () => {
  it('reads the student’s group for an assignment, and sends a comment to the whole group', async () => {
    const { calls } = installFetch(({ url }) =>
      url.pathname === '/api/v1/courses/1/assignments/5/users/9/group_members' ? json([{ id: 9, name: 'Sam' }, { id: 5, name: 'Ana' }]) : url.pathname === '/api/v1/courses/1/assignments/5/submissions/9' ? json({}) : undefined,
    );
    expect((await api().getAssignmentTeammates(1, 5, 9)).map((m) => m.name)).toEqual(['Sam', 'Ana']);
    await api().postSubmissionComment(1, 5, 9, 'Hi team', [], { group: true });
    expect(JSON.parse(String(calls[1].init?.body))).toEqual({ comment: { text_comment: 'Hi team', group_comment: true } });
    await api().postSubmissionComment(1, 5, 9, 'Just me');
    expect(JSON.parse(String(calls[2].init?.body))).toEqual({ comment: { text_comment: 'Just me' } });
  });
});

describe('getCustomGradeStatuses', () => {
  it('reads the course’s statuses from GraphQL, and gives none when Canvas refuses', async () => {
    installFetch(({ url }) => (url.pathname === '/api/graphql' ? json({ data: { course: { customGradeStatusesConnection: { nodes: [{ _id: '3', name: 'Incomplete', color: '#c00' }] } } } }) : undefined));
    expect(await api().getCustomGradeStatuses(1)).toEqual([{ id: 3, name: 'Incomplete', color: '#c00' }]);
    vi.unstubAllGlobals();
    installFetch(({ url }) => (url.pathname === '/api/graphql' ? json({ errors: [{ message: "Field 'customGradeStatusesConnection' doesn't exist" }] }) : undefined));
    expect(await api().getCustomGradeStatuses(1)).toEqual([]);
  });
});
