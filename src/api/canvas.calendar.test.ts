// calendar-dashboard endpoints: calendar events, planner, activity, account announcements, scheduler.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { installFetch, json } from '../test/fakeFetch';
import { createCanvasApi } from './canvas';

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
