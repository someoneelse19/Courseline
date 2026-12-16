import { afterEach, describe, expect, it, vi } from 'vitest';
import { installFetch, json } from '../../test/fakeFetch';
import { createCanvasApi } from './createCanvasApi';

// Changing a topic the student may change (api/canvas/discussions.ts). The rest of the discussion calls are tested in
// createCanvasApi.test.ts.

afterEach(() => vi.unstubAllGlobals());

const api = () => createCanvasApi({ baseUrl: 'https://school.test', token: 'T' });

describe('editing and deleting a topic', () => {
  it("changes a course topic's title and text, and deletes a group's", async () => {
    const { calls } = installFetch(({ url }) => (url.pathname.includes('/discussion_topics/') ? json({ id: 91, title: 'New title' }) : undefined));
    expect(await api().updateDiscussion(7, 91, { title: 'New title', message: '<p>new</p>' })).toMatchObject({ id: 91, title: 'New title' });
    await api().deleteDiscussion({ groupId: 34 }, 92);
    expect(calls.map((c) => [c.init?.method, c.url.pathname])).toEqual([
      ['PUT', '/api/v1/courses/7/discussion_topics/91'],
      ['DELETE', '/api/v1/groups/34/discussion_topics/92'],
    ]);
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({ title: 'New title', message: '<p>new</p>' });
  });
});
