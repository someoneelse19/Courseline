import { describe, expect, it } from 'vitest';
import { cleanEditorHtml } from './editorHtml';
import { insertMention, mentionAt, withMentions } from './mentions';
import { textToHtml } from './messages';

const ana = { id: 5, name: 'Ana Pérez' };

describe('mentionAt', () => {
  it('finds the name being typed after an @, spaces included', () => {
    expect(mentionAt('Hi @an', 6)).toEqual({ start: 3, term: 'an' });
    expect(mentionAt('@Ana Pé', 7)).toEqual({ start: 0, term: 'Ana Pé' });
    expect(mentionAt('@', 1)).toEqual({ start: 0, term: '' });
  });
  it('leaves email addresses, finished names and plain text alone', () => {
    expect(mentionAt('me@school', 9)).toBeNull();
    expect(mentionAt('no at sign', 10)).toBeNull();
    expect(mentionAt('@Ana Pérez thanks', 17, [ana])).toBeNull();
  });
});

describe('insertMention', () => {
  it('puts the whole name where the @ was, with the caret after it', () => {
    expect(insertMention('Hi @an, ok', 3, 6, ana)).toEqual({ text: 'Hi @Ana Pérez , ok', caret: 14 });
    expect(insertMention('@an', 0, 3, ana)).toEqual({ text: '@Ana Pérez ', caret: 11 });
  });
});

describe('withMentions', () => {
  const span = '<span class="mceNonEditable mention" data-mention="5">@Ana Pérez</span>';
  it('writes the people picked as Canvas does, each time they are named', () => {
    expect(withMentions(textToHtml('@Ana Pérez and @Ana Pérez, hi'), [ana])).toBe(`<p>${span} and ${span}, hi</p>`);
  });
  it('touches no one who was not picked, nor a name that only starts the same', () => {
    expect(withMentions('<p>@Ana Pérez</p>', [])).toBe('<p>@Ana Pérez</p>');
    expect(withMentions('<p>@Anabel</p>', [{ id: 1, name: 'Ana' }])).toBe('<p>@Anabel</p>');
    expect(withMentions('<p>@Ana Pérez @Ana</p>', [{ id: 1, name: 'Ana' }, ana])).toBe(`<p>${span} <span class="mceNonEditable mention" data-mention="1">@Ana</span></p>`);
  });
  it('keeps the rest of the text escaped', () => {
    expect(withMentions(textToHtml('<b> @Ana Pérez'), [ana])).toBe(`<p>&lt;b&gt; ${span}</p>`);
  });
  it('survives the editor’s cleaning, and only with a person’s id', () => {
    expect(cleanEditorHtml(`<p>${span}</p>`)).toBe(`<p>${span}</p>`);
    expect(cleanEditorHtml('<p data-mention="5">a <span data-mention="x" class="mention">b</span></p>')).toBe('<p>a <span>b</span></p>');
  });
});
