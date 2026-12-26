import { describe, expect, it } from 'vitest';
import { isCut, withMore } from '../api/cutList';
import { attachmentKind, chatFaces, chatName, composeTarget, contactedIds, forwardSubject, mergeFolders, linkify, otherPeople, peopleLabel, pickRecipients, threadDays, splitQuote, textToHtml, withQuote } from './messages';
import type { Conversation } from '../api/types';
import { actionChange, correspondents, listAfterAction, mailFilter, matchesMailFilter, searchConversations, unreadDelta } from './messages';

const msg = (id: number, author: number, at: string, body = 'x') => ({ id, author_id: author, created_at: at, body });

describe('threadDays', () => {
  it('orders oldest first, splits by day, and marks runs by one person', () => {
    const days = threadDays(
      [msg(3, 1, '2026-10-02T09:05:00'), msg(1, 2, '2026-10-01T10:00:00'), msg(2, 1, '2026-10-02T09:00:00'), msg(4, 2, '2026-10-02T12:00:00')],
      1,
    );
    expect(days.map((d) => d.day)).toEqual(['2026-10-01', '2026-10-02']);
    expect(days[1].bubbles.map((b) => [b.message.id, b.mine, b.first, b.last])).toEqual([
      [2, true, true, false],
      [3, true, false, true],
      [4, false, true, true],
    ]);
  });
});

describe('people', () => {
  it('leaves the student out, and says who else is there', () => {
    const c = { participants: [{ id: 1, name: 'Me' }, { id: 2, name: 'Ana' }, { id: 3, name: 'Luis' }, { id: 4, name: 'Eva' }] };
    expect(otherPeople(c, 1).map((p) => p.name)).toEqual(['Ana', 'Luis', 'Eva']);
    expect(otherPeople({ participants: [{ id: -1, name: 'Me' }, { id: -2, name: 'Ana' }] }, 9, 'Me').map((p) => p.name)).toEqual(['Ana']);
    expect(peopleLabel(otherPeople(c, 1))).toBe('Ana, Luis and Eva');
    expect(peopleLabel([...c.participants.slice(1), { id: 5, name: 'Sara' }])).toBe('Ana, Luis and 2 others');
    expect(peopleLabel(c.participants.slice(1, 3))).toBe('Ana and Luis');
    expect(peopleLabel([{ id: 2, name: 'Ana' }])).toBe('Ana');
  });
});

describe('linkify', () => {
  it('turns http(s) addresses into links and leaves the rest as text', () => {
    expect(linkify('See https://x.test/a?b=1. Thanks')).toEqual([{ text: 'See ' }, { href: 'https://x.test/a?b=1', text: 'https://x.test/a?b=1' }, { text: '. Thanks' }]);
    expect(linkify('javascript:alert(1)')).toEqual([{ text: 'javascript:alert(1)' }]);
  });
});

describe('composeTarget', () => {
  it('reads Canvas\'s own compose link', () => {
    expect(composeTarget('?context_id=course_174290&user_id=4390&user_name=SILVIA%20LAVADO')).toEqual({ courseId: 174290, userId: 4390, userName: 'SILVIA LAVADO', groupId: null });
    expect(composeTarget('?course=5&to=x')).toEqual({ courseId: 5, userId: null, userName: null, groupId: null });
    expect(composeTarget('?group=34&context_id=course_5')).toEqual({ courseId: 5, userId: null, userName: null, groupId: 34 });
  });
});

describe('chatFaces', () => {
  it('is the person, or the first names of the first two', () => {
    expect(chatFaces([{ id: 2, name: 'Ana María Pérez' }])).toBe('Ana María Pérez');
    expect(chatFaces([{ id: 2, name: 'Ana Pérez' }, { id: 3, name: ' Luis Gil' }, { id: 4, name: 'Eva' }])).toBe('Ana Luis');
    expect(chatFaces([])).toBe('');
  });
});

describe('chatName', () => {
  it('is the subject, or who it is with when there is none', () => {
    expect(chatName({ subject: ' Pi ' }, [{ id: 2, name: 'Ana' }])).toBe('Pi');
    expect(chatName({ subject: '' }, [{ id: 2, name: 'Ana' }])).toBe('Ana');
    expect(chatName({ subject: null }, [{ id: 2, name: 'Ana' }, { id: 3, name: 'Luis' }])).toBe('Ana and Luis');
  });
});

describe('mergeFolders', () => {
  const c = (id: number, at: string, last: string, state = 'read', people = 1) => ({ id, subject: `S${id}`, workflow_state: state, last_message: last, last_message_at: at, message_count: 1, participants: Array.from({ length: people }, (_, i) => ({ id: i, name: `P${i}` })) });
  it('lists received and sent together, once each, newest first', () => {
    const merged = mergeFolders([c(1, '2026-10-01', 'theirs', 'unread', 2), c(2, '2026-10-05', 'b')], [c(1, '2026-10-03', 'mine'), c(3, '2026-10-04', 'c')]);
    expect(merged.map((x) => x.id)).toEqual([2, 3, 1]);
    expect(merged[2]).toMatchObject({ last_message: 'mine', last_message_at: '2026-10-03', workflow_state: 'unread' });
    expect(merged[2].participants).toHaveLength(2);
  });

  it('leaves out what was archived, which Canvas keeps in the sent folder', () => {
    expect(mergeFolders([c(1, '2026-10-01', 'a')], [c(1, '2026-10-01', 'a', 'archived'), c(2, '2026-10-05', 'b', 'archived')]).map((x) => x.id)).toEqual([1]);
  });

  it('ends at the oldest conversation of a folder read only in part, and says there is more', () => {
    // The inbox's first page reaches back to Oct 4; the sent folder is whole. Its Oct 2 conversation would show
    // before inbox conversations from Oct 3 that are still to load, so it waits for them.
    const inbox = withMore([c(1, '2026-10-06', 'a'), c(2, '2026-10-04', 'b')], true);
    const merged = mergeFolders(inbox, [c(3, '2026-10-05', 'c'), c(4, '2026-10-02', 'd')]);
    expect(merged.map((x) => x.id)).toEqual([1, 3, 2]);
    expect(isCut(merged)).toBe(true);
    expect(isCut(mergeFolders([c(1, '2026-10-06', 'a')], [c(4, '2026-10-02', 'd')]))).toBe(false);
  });
});

describe('attachmentKind', () => {
  it('tells images and documents apart from Canvas\'s mime class, the content type, or the name', () => {
    expect(attachmentKind({ display_name: '1790919129.920741.jpg' })).toBe('image');
    expect(attachmentKind({ display_name: 'x', 'content-type': 'image/png' })).toBe('image');
    expect(attachmentKind({ display_name: 'Instructor guide.docx' })).toBe('doc');
    expect(attachmentKind({ display_name: 'Rubric.xlsx' })).toBe('sheet');
    expect(attachmentKind({ display_name: 'Calculat_trig_functions_and_pi.java' })).toBe('code');
    expect(attachmentKind({ display_name: 'notes', mime_class: 'pdf' })).toBe('pdf');
    expect(attachmentKind({ display_name: 'thing.bin' })).toBe('file');
  });
});

describe('New message recipients', () => {
  const convo = (at: string, ...ids: number[]) => ({ last_message_at: at, participants: [{ id: 1, name: 'Me' }, ...ids.map((id) => ({ id, name: `P${id}` }))] });

  it('lists who the student has written with, most recent first, without the student', () => {
    expect(contactedIds([convo('2026-01-01', 5), convo('2026-03-01', 7), convo('2026-02-01', 5, 9)], 1)).toEqual([7, 5, 9]);
  });

  const people = [
    { id: 1, name: 'Zoe Álvarez' },
    { id: 2, name: 'Ana Gómez' },
    { id: 3, name: 'Bruno Gomes' },
    { id: 4, name: 'Carla Agomez' },
    { id: 2, name: 'Ana Gómez' },
  ];

  it('puts people written with first, then names starting with the query, then the rest by name; each once, up to the limit', () => {
    expect(pickRecipients(people, '', [3], 30).map((p) => p.id)).toEqual([3, 2, 4, 1]);
    expect(pickRecipients(people, 'gom', [4], 30).map((p) => p.id)).toEqual([4, 2, 3]); // "gom" matches Gómez without the accent
    expect(pickRecipients(people, 'alv', [], 30).map((p) => p.id)).toEqual([1]);
    expect(pickRecipients(people, '', [], 2)).toHaveLength(2);
  });
});

describe('textToHtml', () => {
  it('escapes everything, links web addresses and keeps line breaks', () => {
    expect(textToHtml(' a <b> & "c"\nsee https://x.test/?a=1&b=2. \n')).toBe('<p>a &lt;b&gt; &amp; &quot;c&quot;<br>see <a href="https://x.test/?a=1&amp;b=2">https://x.test/?a=1&amp;b=2</a>.</p>');
  });
});

// messages area
describe('folders, thread actions, filters and search', () => {
  const conv = (id: number, extra: Record<string, unknown> = {}) =>
    ({ id, subject: `S${id}`, workflow_state: 'read', last_message: null, last_message_at: null, message_count: 1, participants: [], ...extra }) as Conversation;

  it('actionChange: the PUT body for each action, none for delete', () => {
    expect(actionChange('star')).toEqual({ starred: true });
    expect(actionChange('unstar')).toEqual({ starred: false });
    expect(actionChange('archive')).toEqual({ workflow_state: 'archived' });
    expect(actionChange('unarchive')).toEqual({ workflow_state: 'read' });
    expect(actionChange('unread')).toEqual({ workflow_state: 'unread' });
    expect(actionChange('delete')).toBeNull();
  });

  it('listAfterAction: changes the conversation, or drops it when it leaves the folder or is deleted', () => {
    const list = [conv(1), conv(2, { starred: true })];
    expect(listAfterAction(list, 'inbox', 1, 'star')[0]).toMatchObject({ id: 1, starred: true });
    expect(listAfterAction(list, 'inbox', 1, 'archive').map((c) => c.id)).toEqual([2]);
    expect(listAfterAction(list, 'starred', 2, 'unstar').map((c) => c.id)).toEqual([1]);
    expect(listAfterAction(list, 'sent', 1, 'delete').map((c) => c.id)).toEqual([2]);
    expect(listAfterAction([conv(1, { workflow_state: 'archived' })], 'archived', 1, 'unarchive')).toEqual([]);
    expect(listAfterAction([conv(1, { workflow_state: 'unread' })], 'unread', 1, 'archive')).toEqual([]);
    expect(listAfterAction(list, 'inbox', 9, 'delete')).toEqual(list); // not loaded here: left for the reload
  });

  it('unreadDelta: how the badge moves', () => {
    expect(unreadDelta({ workflow_state: 'read' }, 'unread')).toBe(1);
    expect(unreadDelta({ workflow_state: 'unread' }, 'unread')).toBe(0);
    expect(unreadDelta({ workflow_state: 'unread' }, 'archive')).toBe(-1);
    expect(unreadDelta({ workflow_state: 'unread' }, 'delete')).toBe(-1);
    expect(unreadDelta({ workflow_state: 'unread' }, 'star')).toBe(0);
    expect(unreadDelta({ workflow_state: 'archived' }, 'unarchive')).toBe(0);
  });

  it('mailFilter and matchesMailFilter: Canvas filter[] values, and the same test on loaded data', () => {
    expect(mailFilter(null, null)).toEqual([]);
    expect(mailFilter(12, 5)).toEqual(['course_12', 'user_5']);
    const c = conv(1, { context_code: 'course_12', participants: [{ id: 5, name: 'Ana' }] });
    expect(matchesMailFilter(c, ['course_12', 'user_5'])).toBe(true);
    expect(matchesMailFilter(c, ['course_13'])).toBe(false);
    expect(matchesMailFilter(c, ['user_6'])).toBe(false);
  });

  it('correspondents: everyone but the student, once each, by name', () => {
    const list = [conv(1, { participants: [{ id: 1, name: 'Me' }, { id: 7, name: 'Zoe' }] }), conv(2, { participants: [{ id: 3, name: 'Ana' }, { id: 7, name: 'Zoe' }] })];
    expect(correspondents(list, 1).map((p) => p.name)).toEqual(['Ana', 'Zoe']);
  });

  it('searchConversations: every word, accents and case ignored, over subject, last message, people and course', () => {
    const list = [
      conv(1, { subject: 'Lab report', participants: [{ id: 2, name: 'José Gómez' }] }),
      conv(2, { subject: 'Exam', last_message: 'See you Monday', context_name: 'Biología' }),
    ];
    expect(searchConversations(list, '').map((c) => c.id)).toEqual([1, 2]);
    expect(searchConversations(list, 'gomez lab').map((c) => c.id)).toEqual([1]);
    expect(searchConversations(list, 'BIOLOGIA monday').map((c) => c.id)).toEqual([2]);
    expect(searchConversations(list, 'lab monday')).toEqual([]);
  });
});

describe('withQuote and splitQuote', () => {
  it('puts the message answered in a last line, and reads it back', () => {
    const body = withQuote(' Friday.\nSee you ', { name: 'Ana López', text: 'When is it due?\nAt: 10:00?' });
    expect(body).toBe('Friday.\nSee you\n\n> Ana López: When is it due? At: 10:00?');
    expect(splitQuote(body)).toEqual({ text: 'Friday.\nSee you', quoted: { name: 'Ana López', text: 'When is it due? At: 10:00?' } });
  });

  it('shortens a long one, and leaves other messages alone', () => {
    expect(splitQuote(withQuote('ok', { name: 'A', text: 'x'.repeat(300) })).quoted!.text).toBe(`${'x'.repeat(140)}…`);
    for (const body of ['plain', '> Ana: only a quote', 'a\n> Ana: no blank line', 'a\n\n> no name', 'a\n\n> Ana: quoted\n\nthen more']) expect(splitQuote(body)).toEqual({ text: body });
  });
});

describe('forwarding', () => {
  it('puts "Fwd:" before a subject once', () => {
    expect(forwardSubject('Lab')).toBe('Fwd: Lab');
    expect(forwardSubject('Fwd: Lab')).toBe('Fwd: Lab');
    expect(forwardSubject('FW: Lab')).toBe('FW: Lab');
    expect(forwardSubject(null)).toBe('Fwd:');
  });
});
