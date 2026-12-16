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
