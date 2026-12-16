// calendar-dashboard endpoints: calendar events, planner, activity, account announcements, scheduler.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { installFetch, json } from '../../test/fakeFetch';
import { createCanvasApi } from './createCanvasApi';

afterEach(() => vi.unstubAllGlobals());

const api = () => createCanvasApi({ baseUrl: 'https://school.test', token: 'T' });
const err = (status: number, message: string) => new Response(JSON.stringify({ errors: [{ message }] }), { status });

describe('getCalendarEvents', () => {
  it('asks for at most 10 context codes at a time, drops deleted events and repeats', async () => {
    const codes = Array.from({ length: 12 }, (_, i) => `course_${i + 1}`);
    const { calls } = installFetch(({ url }) => {
      if (url.pathname !== '/api/v1/calendar_events') return undefined;
      const asked = url.searchParams.getAll('context_codes[]');
      return asked.includes('course_1')
        ? json([
            { id: 1, title: 'Lab', start_at: '2026-10-05T10:00:00Z', end_at: '2026-10-05T11:00:00Z', context_code: 'course_1' },
            { id: 2, title: 'Gone', start_at: null, end_at: null, context_code: 'course_2', workflow_state: 'deleted' },
          ])
        : json([{ id: 1, title: 'Lab', start_at: null, end_at: null, context_code: 'course_1' }, { id: 3, title: 'Talk', start_at: null, end_at: null, context_code: 'course_12' }]);
    });
    const events = await api().getCalendarEvents(codes, '2026-09-27', '2026-11-01');
    expect(events.map((e) => e.id)).toEqual([1, 3]);
    expect(calls.map((c) => c.url.searchParams.getAll('context_codes[]').length)).toEqual([10, 2]);
    expect(calls[0].url.searchParams.get('type')).toBe('event');
    expect(calls[0].url.searchParams.get('start_date')).toBe('2026-09-27');
    expect(calls[0].url.searchParams.get('end_date')).toBe('2026-11-01');
  });

  it('leaves out a group Canvas refuses instead of failing', async () => {
    installFetch(({ url }) => (url.pathname === '/api/v1/calendar_events' ? err(403, 'user not authorized to perform that action') : undefined));
    expect(await api().getCalendarEvents(['course_1'], '2026-10-01', '2026-10-31')).toEqual([]);
  });
});

describe('planner', () => {
  it('reads the To Do between dates, and is null where the school has no planner', async () => {
    const { calls } = installFetch(({ url }) => (url.pathname === '/api/v1/planner/items' ? json([{ plannable_id: 1, plannable_type: 'assignment', plannable: { id: 1, title: 'Lab' } }]) : undefined));
    expect(await api().getPlannerItems('2026-10-01', '2026-10-08')).toHaveLength(1);
    expect(calls[0].url.searchParams.get('start_date')).toBe('2026-10-01');
    installFetch(() => err(404, 'not found'));
    expect(await api().getPlannerItems('2026-10-01', '2026-10-08')).toBeNull();
  });

  it('ticks through an existing override, or makes one', async () => {
    const { calls } = installFetch(({ url }) => (url.pathname.startsWith('/api/v1/planner/overrides') ? json({ id: 3 }) : undefined));
    await api().setPlannerDone({ plannable_type: 'quiz', plannable_id: 4, planner_override: null }, true);
    await api().setPlannerDone({ plannable_type: 'quiz', plannable_id: 4, planner_override: { id: 3, plannable_type: 'quiz', plannable_id: 4, marked_complete: true } }, false);
    expect(calls.map((c) => `${c.init?.method} ${c.url.pathname}`)).toEqual(['POST /api/v1/planner/overrides', 'PUT /api/v1/planner/overrides/3']);
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({ plannable_type: 'quiz', plannable_id: 4, marked_complete: true });
    expect(JSON.parse(String(calls[1].init?.body))).toEqual({ marked_complete: false });
  });

  it('adds and deletes notes', async () => {
    const { calls } = installFetch(({ url }) => (url.pathname.startsWith('/api/v1/planner_notes') ? json({ id: 8, title: 'Read', todo_date: '2026-10-05T10:00:00Z' }) : undefined));
    await api().createPlannerNote({ title: 'Read', todo_date: '2026-10-05T10:00:00Z', course_id: 1 });
    await api().deletePlannerNote(8);
    expect(calls.map((c) => `${c.init?.method} ${c.url.pathname}`)).toEqual(['POST /api/v1/planner_notes', 'DELETE /api/v1/planner_notes/8']);
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({ title: 'Read', todo_date: '2026-10-05T10:00:00Z', course_id: 1 });
  });
});

describe('activity stream', () => {
  it('reads the newest entries and the summary, null when refused', async () => {
    const { calls } = installFetch(({ url }) =>
      url.pathname === '/api/v1/users/self/activity_stream'
        ? json([{ id: 1, type: 'Announcement', title: 'Hi', created_at: '2026-10-01T00:00:00Z', course_id: 1, announcement_id: 9 }])
        : url.pathname === '/api/v1/users/self/activity_stream/summary'
          ? json([{ type: 'Announcement', count: 3, unread_count: 1 }])
          : undefined,
    );
    expect(await api().getActivityStream(10)).toHaveLength(1);
    expect(calls[0].url.searchParams.get('per_page')).toBe('10');
    expect(await api().getActivitySummary()).toEqual([{ type: 'Announcement', count: 3, unread_count: 1 }]);
    installFetch(() => err(403, 'user not authorized to perform that action'));
    expect(await api().getActivityStream()).toBeNull();
  });
});

describe('account notifications', () => {
  it('lists them, dismisses one, and is empty when refused', async () => {
    const { calls } = installFetch(({ url }) => (url.pathname.startsWith('/api/v1/accounts/self/account_notifications') ? json([{ id: 4, subject: 'Closed Monday', message: '<p>Holiday</p>' }]) : undefined));
    expect(await api().getAccountNotifications()).toHaveLength(1);
    await api().dismissAccountNotification(4);
    expect(`${calls[1].init?.method} ${calls[1].url.pathname}`).toBe('DELETE /api/v1/accounts/self/account_notifications/4');
    installFetch(() => err(404, 'not found'));
    expect(await api().getAccountNotifications()).toEqual([]);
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
