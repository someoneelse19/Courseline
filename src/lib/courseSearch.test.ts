import { describe, expect, it } from 'vitest';
import { foldText, searchCourseContent, searchSources, searchWords, smartSearchResult } from './courseSearch';

describe('searchWords', () => {
  it('folds case and accents and drops one-letter words', () => {
    expect(searchWords('  Fotosíntesis a  CÉLULA ')).toEqual(['fotosintesis', 'celula']);
    expect(searchWords('a b')).toEqual([]);
    expect(foldText('Ñandú')).toBe('nandu');
  });
});

describe('searchSources', () => {
  const sources = [
    { item: 'one', text: 'The cell wall.' },
    { item: 'two', text: 'Cell, cell and\n\nmore   cell wall' },
    { item: 'three', text: 'Only the wall' },
  ];

  it('keeps the sources that mention every word, most mentions first', () => {
    const hits = searchSources(searchWords('cell wall'), sources);
    expect(hits.map((h) => [h.item, h.count])).toEqual([
      ['two', 4],
      ['one', 2],
    ]);
    expect(hits[0].snippet).toBe('Cell, cell and more cell wall'); // whitespace collapsed
  });

  it('matches nothing without words, and stops at the limit', () => {
    expect(searchSources([], sources)).toEqual([]);
    expect(searchSources(['wall'], sources, 2)).toHaveLength(2);
  });

  it('cuts a long text around the first mention', () => {
    const text = `${'x '.repeat(200)}needle${' y'.repeat(200)}`;
    const [hit] = searchSources(['needle'], [{ item: 1, text }]);
    expect(hit.snippet.startsWith('…')).toBe(true);
    expect(hit.snippet.endsWith('…')).toBe(true);
    expect(hit.snippet).toContain('needle');
  });
});

describe('searchCourseContent', () => {
  const toText = (html: string) => html.replace(/<[^>]+>/g, ' ');
  const content = {
    syllabus: '<p>Exams cover photosynthesis.</p>',
    pages: [{ url: 'week-1', title: 'Week 1', body: '<p>Photosynthesis in leaves</p>' }, { title: 'No slug', body: 'photosynthesis' }],
    assignments: [{ id: 7, name: 'Photosynthesis lab', description: null }] as never,
    announcements: [{ id: 8, title: 'Lab moved', message: '<p>The photosynthesis lab moved.</p>' }],
    discussions: [{ id: 9, title: 'Questions', message: 'nothing here' }],
    files: [{ id: 5, display_name: 'Photosynthesis notes.pdf', filename: 'p.pdf', url: 'https://school.test/files/5/download', size: 1 }],
  };

  it('links each match inside the app, files to the viewer', () => {
    const results = searchCourseContent(3, 'photosynthesis', content, toText);
    expect(results.map((r) => [r.kind, r.to ?? r.file?.name])).toEqual([
      ['syllabus', '/courses/3/syllabus'], // one mention each: the sources' order
      ['page', '/courses/3?page=week-1'], // the page without a slug cannot be opened, so it is left out
      ['assignment', '/courses/3/assignments/7'],
      ['announcement', '/courses/3/announcements/8'],
      ['file', 'Photosynthesis notes.pdf'],
    ]);
  });

  it('reads whatever parts Canvas gave', () => {
    expect(searchCourseContent(3, 'questions', { discussions: content.discussions, pages: null }, toText)).toMatchObject([{ kind: 'discussion', to: '/courses/3/discussions/9' }]);
  });
});

describe('smartSearchResult', () => {
  const base = 'https://school.test';
  const r = (content_type: string, html_url: string, body = '') => ({ content_id: 4, content_type, title: 'T', body, html_url });

  it('opens pages, assignments and topics in the app, by their Canvas address or their id', () => {
    expect(smartSearchResult(r('WikiPage', 'https://school.test/courses/3/pages/cell-wall'), 3, base, (s) => s)?.to).toBe('/courses/3?page=cell-wall');
    expect(smartSearchResult(r('Assignment', 'https://school.test/courses/3/assignments/4'), 3, base, (s) => s)?.to).toBe('/courses/3/assignments/4');
    expect(smartSearchResult(r('DiscussionTopic', ''), 3, base, (s) => s)?.to).toBe('/courses/3/discussion_topics/4');
    expect(smartSearchResult(r('Announcement', 'elsewhere'), 3, null, (s) => s)?.to).toBe('/courses/3/announcements/4');
    expect(smartSearchResult(r('WikiPage', ''), 3, base, (s) => s)).toBeNull();
    expect(smartSearchResult(r('Quiz', ''), 3, base, (s) => s)).toBeNull();
  });

  it('shortens the body to a snippet', () => {
    const hit = smartSearchResult(r('Assignment', '', 'word '.repeat(100)), 3, base, (s) => s)!;
    expect(hit.snippet.length).toBeLessThanOrEqual(301);
    expect(hit.snippet.endsWith('…')).toBe(true);
  });
});
