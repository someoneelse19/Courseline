// Inbox endpoints: conversations, attachments, read state, folders, filters and thread actions.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { installFetch, json } from '../../test/fakeFetch';
import { createCanvasApi } from './createCanvasApi';
import { isCut } from '../cutList';

afterEach(() => vi.unstubAllGlobals());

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
