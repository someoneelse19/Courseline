import { describe, expect, it } from 'vitest';
import { attachmentKind, chatName, composeTarget, contactedIds, mergeFolders, linkify, otherPeople, peopleLabel, pickRecipients, threadDays, splitQuote, textToHtml, withQuote } from './messages';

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
    expect(peopleLabel(otherPeople(c, 1))).toBe('Ana, Luis and 1 others');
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
    expect(composeTarget('?context_id=course_174290&user_id=4390&user_name=SILVIA%20LAVADO')).toEqual({ courseId: 174290, userId: 4390, userName: 'SILVIA LAVADO' });
    expect(composeTarget('?course=5&to=x')).toEqual({ courseId: 5, userId: null, userName: null });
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
