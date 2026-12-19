import { describe, expect, it } from 'vitest';
import { canvasLocales, fromInboxForm, inboxFormProblem, isTokenInUse, timeZones, toInboxForm } from './accountSettings';
import { splitQuote, withQuote, withSignature } from './messages';

describe('isTokenInUse', () => {
  it('matches the characters Canvas shows, with or without the "1234~" in front', () => {
    expect(isTokenInUse({ visible_token: 'abcde...' }, '1234~abcdefgh')).toBe(true);
    expect(isTokenInUse({ visible_token: '1234~...' }, '1234~abcdefgh')).toBe(true);
    expect(isTokenInUse({ visible_token: 'zzzzz...' }, '1234~abcdefgh')).toBe(false);
    expect(isTokenInUse({ visible_token: null }, '1234~abcdefgh')).toBe(false);
    expect(isTokenInUse({ visible_token: 'abcde...' }, null)).toBe(false);
  });
});

describe('time zones and languages', () => {
  it('always offers the one in use', () => {
    expect(timeZones('Madrid')[0]).toBe('Madrid');
    expect(timeZones('Europe/Madrid').filter((z) => z === 'Europe/Madrid')).toHaveLength(1);
    expect(canvasLocales('da-x-k12').some((l) => l.code === 'da-x-k12')).toBe(true);
    expect(canvasLocales(null).find((l) => l.code === 'es')!.name).toMatch(/español/i);
  });
});

describe('the automatic reply', () => {
  const form = { useSignature: false, signature: '', useReply: true, first: '2026-12-21', last: '2026-12-31', subject: ' Away ', message: 'Back in January' };
  it('covers its first and last day whole, and reads back the same', () => {
    const saved = fromInboxForm(form);
    expect(new Date(saved.outOfOfficeFirstDate!).getHours()).toBe(0);
    expect(new Date(saved.outOfOfficeLastDate!).getHours()).toBe(23);
    expect(toInboxForm(saved)).toEqual({ ...form, subject: 'Away' });
  });
  it('says what is missing', () => {
    expect(inboxFormProblem(form)).toBeNull();
    expect(inboxFormProblem({ ...form, last: '' })).toBe('dates');
    expect(inboxFormProblem({ ...form, last: '2026-12-01' })).toBe('order');
    expect(inboxFormProblem({ ...form, message: ' ' })).toBe('message');
    expect(inboxFormProblem({ ...form, useSignature: true })).toBe('signature');
    expect(inboxFormProblem({ ...form, useReply: false, first: '' })).toBeNull();
  });
});

describe('withSignature', () => {
  it('goes under the text, once, and before the quote of an answer', () => {
    expect(withSignature(' Hi ', 'Sam')).toBe('Hi\n\nSam');
    expect(withSignature('Hi\n\nSam', 'Sam')).toBe('Hi\n\nSam');
    expect(withSignature('Hi', null)).toBe('Hi');
    expect(splitQuote(withQuote(withSignature('Hi', 'Sam'), { name: 'Ana', text: 'When?' }))).toEqual({ text: 'Hi\n\nSam', quoted: { name: 'Ana', text: 'When?' } });
  });
});
