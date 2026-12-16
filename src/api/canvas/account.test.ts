import { afterEach, describe, expect, it, vi } from 'vitest';
import { installFetch, json } from '../../test/fakeFetch';
import { createCanvasApi } from './createCanvasApi';

// Settings' Canvas side (api/canvas/account.ts): muting a course's notifications, and the courses' nicknames, colors
// and dashboard order as Canvas keeps them.

afterEach(() => vi.unstubAllGlobals());

const api = () => createCanvasApi({ baseUrl: 'https://school.test', token: 'T' });
const body = (init: RequestInit | undefined) => JSON.parse(String(init?.body));

describe('notifications by course', () => {
  it('reads which courses may notify, and mutes one through GraphQL', async () => {
    const { calls } = installFetch(({ url, init }) => {
      if (url.pathname !== '/api/graphql') return undefined;
      const { query } = body(init);
      return query.includes('allCourses')
        ? json({ data: { allCourses: [{ _id: '7', notificationPreferencesEnabled: true }, { _id: '8', notificationPreferencesEnabled: false }, { _id: '9' }] } })
        : json({ data: { updateNotificationPreferences: { errors: null } } });
    });
    expect(await api().getCourseNotifications()).toEqual({ 7: true, 8: false });
    await api().setCourseNotifications(7, false);
    expect(body(calls[1].init).variables).toEqual({ courseId: '7', enabled: false });
    expect(body(calls[1].init).query).toContain('contextType: Course');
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
