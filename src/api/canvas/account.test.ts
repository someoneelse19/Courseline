import { afterEach, describe, expect, it, vi } from 'vitest';
import { installFetch, json } from '../../test/fakeFetch';
import { createCanvasApi } from './createCanvasApi';

// Settings' Canvas side (api/canvas/account.ts): muting a course's notifications, and the courses' nicknames, colors
// and dashboard order as Canvas keeps them.

afterEach(() => vi.unstubAllGlobals());

const api = () => createCanvasApi({ baseUrl: 'https://school.test', token: 'T' });
const err = (status: number, message: string) => new Response(JSON.stringify({ errors: [{ message }] }), { status });
const body = (init: RequestInit | undefined) => JSON.parse(String(init?.body));

describe('notifications by course', () => {
  it("reads each course's switch from the user, as Canvas's own page does, and mutes one through GraphQL", async () => {
    const { calls } = installFetch(({ url, init }) => {
      if (url.pathname !== '/api/graphql') return undefined;
      const { query } = body(init);
      return query.includes('legacyNode')
        ? json({ data: { legacyNode: { c7: true, c8: false } } })
        : json({ data: { updateNotificationPreferences: { errors: null } } });
    });
    expect(await api().getCourseNotifications(42, [7, 8, 9])).toEqual({ 7: true, 8: false });
    const read = body(calls[0].init);
    expect(read.variables).toEqual({ userId: '42' });
    expect(read.query).toContain('c7: notificationPreferencesEnabled(contextType: Course, courseId: "7")');
    expect(read.query).not.toContain('allCourses');
    await api().setCourseNotifications(7, false);
    expect(body(calls[1].init).variables).toEqual({ courseId: '7', enabled: false });
    expect(body(calls[1].init).query).toContain('contextType: Course');
  });

  it('keeps the courses Canvas answered for when it also reports errors, and asks nothing for no courses', async () => {
    const { calls } = installFetch(({ url }) =>
      url.pathname === '/api/graphql' ? json({ data: { legacyNode: { c7: true, c8: null } }, errors: [{ message: 'You are not authorized to perform this action' }] }) : undefined,
    );
    expect(await api().getCourseNotifications(42, [7, 8])).toEqual({ 7: true });
    expect(await api().getCourseNotifications(42, [])).toEqual({});
    expect(calls).toHaveLength(1);
  });

  it('says what Canvas refused', async () => {
    installFetch(({ url }) => (url.pathname === '/api/graphql' ? json({ data: { updateNotificationPreferences: { errors: [{ message: 'Not allowed' }] } } }) : undefined));
    await expect(api().setCourseNotifications(7, false)).rejects.toThrow('Not allowed');
  });
});

describe('help links', () => {
  it("keeps the school's links meant for students or everyone, else Canvas's own", async () => {
    installFetch(({ url }) =>
      url.pathname === '/api/v1/accounts/self/help_links'
        ? json({
            custom_help_links: [
              { id: 'instructor_question', text: 'Ask Your Instructor a Question', url: '#teacher_feedback', available_to: ['student'] },
              { id: 'link1', text: 'Campus IT', subtext: '24/7', url: 'https://it.school.test', available_to: ['user'] },
              { id: 'link2', text: 'Teaching tips', url: 'https://tips.school.test', available_to: ['teacher'] },
            ],
            default_help_links: [{ id: 'search_the_canvas_guides', text: 'Search the Canvas Guides', url: 'https://guides.test', available_to: ['user'] }],
          })
        : undefined,
    );
    expect((await api().getHelpLinks())?.map((l) => l.text)).toEqual(['Ask Your Instructor a Question', 'Campus IT']);
    vi.unstubAllGlobals();
    installFetch(({ url }) => (url.pathname === '/api/v1/accounts/self/help_links' ? json({ custom_help_links: [], default_help_links: [{ text: 'Guides', url: 'https://guides.test' }] }) : undefined));
    expect((await api().getHelpLinks())?.map((l) => l.text)).toEqual(['Guides']);
  });

  it('is null when Canvas keeps them to its own pages', async () => {
    installFetch(() => new Response('{"status":"unauthorized"}', { status: 401 }));
    expect(await api().getHelpLinks()).toBeNull();
  });
});

describe("Canvas's nicknames, colors and order", () => {
  it('reads all three by course id, ignoring other contexts', async () => {
    installFetch(({ url }) => {
      if (url.pathname === '/api/v1/users/self/course_nicknames') return json([{ course_id: 7, name: 'Physics I', nickname: 'Physics' }]);
      if (url.pathname === '/api/v1/users/self/colors') return json({ custom_colors: { course_7: '#AA0000', group_3: '#00AA00' } });
      if (url.pathname === '/api/v1/users/self/dashboard_positions') return json({ dashboard_positions: { course_8: 0, course_7: 1 } });
    });
    expect(await api().getCanvasCourseStyles()).toEqual({ nicknames: { 7: 'Physics' }, colors: { 7: '#AA0000' }, positions: { 8: 0, 7: 1 } });
  });

  it('sets and removes a nickname, sets a color, and puts the dashboard in order', async () => {
    const { calls } = installFetch(({ url }) => (url.pathname.startsWith('/api/v1/users/self/') ? json({}) : undefined));
    await api().setCanvasNickname(7, 'Physics');
    await api().setCanvasNickname(7, '');
    await api().setCanvasCourseColor(7, '#aa0000');
    await api().setCanvasCourseOrder([8, 7]);
    expect(calls.map((c) => [c.init?.method, c.url.pathname])).toEqual([
      ['PUT', '/api/v1/users/self/course_nicknames/7'],
      ['DELETE', '/api/v1/users/self/course_nicknames/7'],
      ['PUT', '/api/v1/users/self/colors/course_7'],
      ['PUT', '/api/v1/users/self/dashboard_positions'],
    ]);
    expect(body(calls[0].init)).toEqual({ nickname: 'Physics' });
    expect(body(calls[2].init)).toEqual({ hexcode: '#aa0000' });
    expect(body(calls[3].init)).toEqual({ dashboard_positions: { course_8: 0, course_7: 1 } });
  });
});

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
  it('lists email addresses and push devices, not text messages', async () => {
    installFetch(({ url }) =>
      url.pathname === '/api/v1/users/self/communication_channels'
        ? json([
            { id: 1, type: 'email', address: 'ana@school.test', workflow_state: 'active' },
            { id: 2, type: 'push', address: 'For All Devices', workflow_state: 'active' },
          ])
        : undefined,
    );
    expect((await api().getNotificationChannels()).map((c) => c.id)).toEqual([1, 2]);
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

describe('recent history', () => {
  it('reads one page at a time, the next address re-rooted on Canvas, and refuses one elsewhere', async () => {
    const next = '<https://school.test/api/v1/users/227/history?page=bookmark:abc&per_page=100>; rel="next"';
    const { calls } = installFetch(({ url }) =>
      url.pathname.endsWith('/history') ? json([{ asset_code: 'a', visited_url: '/a', visited_at: '2026-12-02T10:00:00Z' }], { headers: { Link: next, 'Content-Type': 'application/json' } }) : undefined,
    );
    const first = await api().getHistoryPage();
    expect(first.items.map((h) => h.visited_url)).toEqual(['/a']);
    expect(first.next).toBe('https://school.test/api/v1/users/227/history?page=bookmark:abc&per_page=100');
    await api().getHistoryPage(first.next!);
    expect(calls[1].url.searchParams.get('page')).toBe('bookmark:abc');
    await expect(api().getHistoryPage('https://elsewhere.test/api/v1/users/227/history')).rejects.toThrow();
    expect(calls).toHaveLength(2);
  });
});
