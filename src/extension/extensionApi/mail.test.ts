import { describe, expect, it } from 'vitest';
import { createExtensionApi, mailFrom } from './index';
import { card, rec, snap, T0 } from './fixtures';

describe('the inbox, from what Canvas\'s own Inbox loaded', () => {
  const gql = (nodes: unknown[], variables?: object, at = T0) =>
    Object.assign(rec('other', null, { data: { legacyNode: { _id: '42', conversationsConnection: { nodes } } } }, at, 'https://school.test/api/graphql'), { route: 'POST /api/graphql GetConversationsQuery', variables });
  const node = (id: string, subject: string, state: string, msg: object, people: string[], count = 1) => ({
    workflowState: state,
    conversation: {
      _id: id,
      subject,
      conversationMessagesCount: count,
      conversationParticipantsConnection: { nodes: people.map((n) => ({ user: { shortName: n } })) },
      conversationMessagesConnection: { nodes: [msg] },
    },
  });
  const m = (id: string, author: string, authorId: string, at: string, body: string) => ({ id, body, createdAt: at, author: { _id: authorId, name: author } });

  it('lists conversations with their newest message, unread state and senders first', () => {
    const mail = mailFrom([
      gql([node('7', 'Pi', 'unread', m('a', 'Prof ', '5', '2026-09-26T16:16:28+02:00', 'Here'), ['Ana', 'Me ', 'Prof '], 3)], { scope: 'inbox' }),
    ]);
    const c = mail.get(7)!.conversation;
    expect(c).toMatchObject({ subject: 'Pi', workflow_state: 'unread', last_message: 'Here', message_count: 3 });
    expect(c.participants.map((p) => p.name)).toEqual(['Prof', 'Ana', 'Me']);
    expect([...mail.get(7)!.scopes]).toEqual(['inbox']);
  });

  it('knows the sent folder from the query\'s variables, and adds what the extension sent', () => {
    const sentRest = rec('conversation', null, { id: 8, subject: 'Q', workflow_state: 'read', participants: [{ id: 42, name: 'Me' }, { id: 5, name: 'Prof' }], messages: [{ id: 99, created_at: '2026-10-01T10:00:00Z', body: 'My question', author_id: 42 }] }, T0 + 5, 'https://school.test/api/v1/conversations/8');
    const mail = mailFrom([gql([node('8', 'Q', 'read', m('b', 'Prof', '5', '2026-09-30T10:00:00Z', 'Ask'), ['Me', 'Prof'])], { scope: 'sent' }), sentRest]);
    const e = mail.get(8)!;
    expect([...e.scopes]).toEqual(['sent']);
    expect([...e.messages.values()].map((x) => x.body).sort()).toEqual(['Ask', 'My question']);
    expect(e.conversation.last_message).toBe('My question');
  });

  it('sorts GraphQL messages (with an offset) and REST messages (in UTC) by when they were written, not as text', async () => {
    // 07:32 in Madrid is 05:32 UTC: before the REST message at 06:00 UTC, though "07:32" sorts after "06:00" as text.
    const rest = rec('conversation', null, { id: 7, subject: 'Pi', workflow_state: 'read', participants: [], messages: [{ id: 99, created_at: '2026-10-02T06:00:00Z', body: 'Later (REST)', author_id: 42 }] }, T0 + 5, 'https://school.test/api/v1/conversations/7');
    const api = createExtensionApi(snap([gql([node('7', 'Pi', 'read', m('a', 'Prof', '5', '2026-10-02T07:32:43+02:00', 'Earlier (GraphQL)'), ['Prof', 'Me'])], { scope: 'inbox' }), rest]));
    const thread = await api.getConversation(7);
    expect(thread.messages?.map((x) => [x.body, x.created_at])).toEqual([['Later (REST)', '2026-10-02T06:00:00Z'], ['Earlier (GraphQL)', '2026-10-02T05:32:43Z']]);
    expect(thread.last_message).toBe('Later (REST)');
  });

  it('orders the inbox by a REST list\'s last_message_at in UTC', async () => {
    // A REST list says 07:00+02:00 (05:00 UTC); a GraphQL conversation's newest message is 06:00 UTC, so it is newer.
    const list = Object.assign(rec('other', null, [{ id: 20, subject: 'Older', workflow_state: 'read', last_message: 'x', last_message_at: '2026-10-02T07:00:00+02:00', participants: [] }], T0, 'https://school.test/api/v1/conversations?scope=inbox'), { route: 'GET /conversations' });
    const api = createExtensionApi(snap([list, gql([node('21', 'Newer', 'read', m('n', 'Prof', '5', '2026-10-02T06:00:00Z', 'y'), ['Prof'])], { scope: 'inbox' })]));
    const inbox = await api.getConversations('inbox');
    expect(inbox.map((c) => [c.subject, c.last_message_at])).toEqual([['Newer', '2026-10-02T06:00:00Z'], ['Older', '2026-10-02T05:00:00Z']]);
  });

  it('serves the inbox, a thread (newest first) and the unread count through the API', async () => {
    const api = createExtensionApi(snap([rec('dashboardCards', null, [card('1', 'Bio')]), gql([node('7', 'Pi', 'unread', m('a', 'Prof', '5', '2026-09-26T16:16:28+02:00', 'Here'), ['Prof', 'Me'])])]));
    expect((await api.getConversations('inbox')).map((c) => c.subject)).toEqual(['Pi']);
    expect((await api.getConversation(7)).messages?.map((x) => x.body)).toEqual(['Here']);
    expect(await api.getUnreadCount()).toBe(1);
    await expect(createExtensionApi(snap([])).getConversations('inbox')).rejects.toThrow(/not been synced/);
  });
});

describe('a thread opened in Canvas\'s Inbox, and its newest message from the list', () => {
  it('is one message, not two, and its attachment keeps its name', () => {
    const list = Object.assign(rec('other', null, { data: { legacyNode: { conversationsConnection: { nodes: [{ workflowState: 'read', conversation: { _id: '9', subject: 'Photo', conversationMessagesCount: 2, conversationParticipantsConnection: { nodes: [] }, conversationMessagesConnection: { nodes: [{ id: btoa('ConversationMessage-61'), body: 'here', createdAt: '2026-10-02T07:32:43+02:00', author: { _id: '42', name: 'Me' } }] } } }] } } } }, T0, 'https://school.test/api/graphql'), { route: 'POST /api/graphql GetConversationsQuery' });
    const thread = Object.assign(rec('other', null, { data: { legacyNode: { __typename: 'Conversation', _id: '9', subject: 'Photo', contextName: 'Programming', conversationMessagesConnection: { nodes: [
      { _id: '61', id: btoa('ConversationMessage-61'), body: 'here', createdAt: '2026-10-02T07:32:43+02:00', author: { _id: '42', name: 'Me' }, attachments: [{ _id: '5', displayName: 'photo.jpg' }] },
      { _id: '60', id: btoa('ConversationMessage-60'), body: 'please send it', createdAt: '2026-10-02T05:31:00+02:00', author: { _id: '7', name: 'Ignacio' } },
    ] } } } }, T0 + 1, 'https://school.test/api/graphql'), { route: 'POST /api/graphql GetConversationMessagesQuery' });
    const e = mailFrom([list, thread]).get(9)!;
    expect([...e.messages.values()].map((m) => [m.id, m.body]).sort()).toEqual([['60', 'please send it'], ['61', 'here']]);
    expect(e.messages.get('61')?.attachments).toEqual([{ id: 5, display_name: 'photo.jpg' }]);
    // Kept in UTC "Z", so they sort with REST messages.
    expect(e.messages.get('61')?.created_at).toBe('2026-10-02T05:32:43Z');
    expect(e.messages.get('60')?.created_at).toBe('2026-10-02T03:31:00Z');
    expect(e.conversation.last_message_at).toBe('2026-10-02T05:32:43Z');
    expect(e.conversation.context_name).toBe('Programming');
  });
});
