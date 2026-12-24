import { describe, expect, it } from 'vitest';
import { canvasLink, canvasLinkRoute, linkedAssignments, htmlText, linkedFiles, previewText, shorten } from './html';

describe('linkedFiles', () => {
  it('finds Canvas file links, named by their screen-reader label without the Download prefix', () => {
    const html = `
      <p>Read <a href="/courses/1/files/7?wrap=1">notes.pdf</a> first.</p>
      <a class="file_download_btn" href="/courses/1/files/8/download"><span class="screenreader-only">Download slides.pptx</span></a>
      <a href="/courses/1/files/9" aria-label="Descargar tarea.docx"></a>
      <a href="https://example.com/page">not a file</a>`;
    expect(linkedFiles(html)).toEqual([
      { id: '7', name: 'notes.pdf', url: '/courses/1/files/7?wrap=1' },
      { id: '8', name: 'slides.pptx', url: '/courses/1/files/8/download' },
      { id: '9', name: 'tarea.docx', url: '/courses/1/files/9' },
    ]);
  });

  it('lists a file once even when it is linked several times, and prefers data-id', () => {
    const html = '<a href="/files/5">a.pdf</a><a href="/files/5/download">a.pdf again</a><a data-id="6" href="/courses/1/files/x">b.pdf</a>';
    expect(linkedFiles(html).map((f) => [f.id, f.name])).toEqual([
      ['5', 'a.pdf'],
      ['6', 'b.pdf'],
    ]);
  });

  it('skips links with no readable name, and handles empty input', () => {
    expect(linkedFiles('<a href="/files/3"><img src="x.png"></a>')).toEqual([]);
    expect(linkedFiles('')).toEqual([]);
  });
});

describe('shorten and previewText', () => {
  it('cuts at the end of a word, with "…", only when it is too long', () => {
    expect(shorten('keeps some time', 15)).toBe('keeps some time');
    expect(shorten('keeps some time, always', 13)).toBe('keeps some…');
    expect(shorten('keeps some, always', 12)).toBe('keeps some…');
    expect(shorten('https://school.test/very/long', 10)).toBe('https://sc…');
  });
  it('keeps paragraphs and lines apart', () => {
    expect(previewText('<p>Before Thursday.</p><p>Bring<br>the notebook.</p>')).toBe('Before Thursday. Bring the notebook.');
    expect(previewText('<p>one two</p>', 5)).toBe('one…');
  });
});

describe('htmlText', () => {
  it('returns the text without running anything in it', () => {
    expect(htmlText('<p>Hello <b>there</b></p><script>window.ran = true</script>')).toBe('Hello therewindow.ran = true');
    expect((window as { ran?: boolean }).ran).toBeUndefined();
  });
});

describe('canvasLink', () => {
  const BASE = 'https://school.test';
  it('reads assignment, quiz and page links on this Canvas, relative or not', () => {
    expect(canvasLink('/courses/3/assignments/40', BASE)).toEqual({ kind: 'assignment', courseId: 3, assignmentId: 40 });
    expect(canvasLink('https://school.test/courses/3/quizzes/9/', BASE)).toEqual({ kind: 'quiz', courseId: 3, quizId: 9 });
    expect(canvasLink('/courses/3/wiki/front%20page?x=1#h', BASE)).toEqual({ kind: 'page', courseId: 3, slug: 'front page' });
  });

  it('reads a link to one unit item, which opens that item (bug 19)', () => {
    expect(canvasLink('/courses/3/modules/items/55', BASE)).toEqual({ kind: 'moduleItem', courseId: 3, itemId: 55 });
    expect(canvasLinkRoute({ kind: 'moduleItem', courseId: 3, itemId: 55 })).toBe('/courses/3/modules/items/55');
  });

  it('reads group links, and their discussions and announcements, as Courseline’s group screens (bug 19)', () => {
    expect(canvasLink('/groups/8', BASE)).toEqual({ kind: 'group', groupId: 8 });
    expect(canvasLink('https://school.test/groups/8/files', BASE)).toEqual({ kind: 'group', groupId: 8 });
    expect(canvasLink('/groups/8/discussion_topics/21', BASE)).toEqual({ kind: 'group', groupId: 8, topicId: 21 });
    expect(canvasLink('/groups/8/announcements/22', BASE)).toEqual({ kind: 'group', groupId: 8, topicId: 22, announcement: true });
    expect(canvasLinkRoute({ kind: 'group', groupId: 8 })).toBe('/groups/8');
    expect(canvasLinkRoute({ kind: 'group', groupId: 8, topicId: 21 })).toBe('/groups/8/discussions/21');
    expect(canvasLinkRoute({ kind: 'group', groupId: 8, topicId: 22, announcement: true })).toBe('/groups/8/announcements/22');
    expect(canvasLink('https://other.test/groups/8', BASE)).toBeNull();
  });

  it('reads discussion and announcement links', () => {
    expect(canvasLink('/courses/3/discussion_topics/12', BASE)).toEqual({ kind: 'discussion', courseId: 3, topicId: 12 });
    expect(canvasLink('/courses/3/announcements/13/', BASE)).toEqual({ kind: 'announcement', courseId: 3, topicId: 13 });
    expect(canvasLinkRoute({ kind: 'discussion', courseId: 3, topicId: 12 })).toBe('/courses/3/discussion_topics/12');
    expect(canvasLinkRoute({ kind: 'announcement', courseId: 3, topicId: 13 })).toBe('/courses/3/announcements/13');
  });

  it('reads links to course lists as the tab that shows them', () => {
    const cases: Array<[string, string, string]> = [
      ['/courses/3', 'home', '/courses/3'],
      ['/courses/3/modules', 'pages', '/courses/3'],
      ['/courses/3/modules/7', 'pages', '/courses/3'],
      ['/courses/3/pages', 'pages', '/courses/3'],
      ['/courses/3/assignments', 'assignments', '/courses/3/assignments'],
      ['/courses/3/assignments/syllabus', 'syllabus', '/courses/3/syllabus'],
      ['/courses/3/grades', 'grades', '/courses/3/grades'],
      ['/courses/3/files', 'files', '/courses/3/files'],
      ['/courses/3/files/folder/Week%201/Labs', 'files', '/courses/3/files'],
      ['/courses/3/announcements', 'announcements', '/courses/3/announcements'],
      ['/courses/3/discussion_topics', 'discussions', '/courses/3/discussions'],
      ['/courses/3/users', 'people', '/courses/3/people'],
      ['/courses/3/users/77', 'people', '/courses/3/people'],
    ];
    for (const [href, section, route] of cases) {
      const link = canvasLink(href, BASE);
      expect(link).toEqual({ kind: 'section', courseId: 3, section });
      expect(canvasLinkRoute(link!)).toBe(route);
    }
  });

  it('ignores other hosts and sub-pages', () => {
    for (const href of ['https://else.test/courses/3/assignments/40', '/courses/3/assignments/40/submissions/1', '/courses/3/assignments/new', '/courses/3/files/2', '/courses/3/files/2/download', '/courses/3/discussion_topics/new', '/courses/3/users/x/edit']) expect(canvasLink(href, BASE)).toBeNull();
    expect(canvasLink('/courses/3/assignments/40', null)).toBeNull();
  });
});

describe('linkedAssignments', () => {
  it('lists linked assignments and quizzes once each, in order, with their link text', () => {
    const html = '<a href="/courses/1/quizzes/5">Quiz 1</a> <a href="/courses/1/pages/x">page</a> <a href="/courses/1/discussion_topics/4">topic</a> <a href="/courses/1/modules">units</a> <a href="/courses/1/assignments/2"> Essay </a> <a href="/courses/1/assignments/2">again</a>';
    expect(linkedAssignments(html, 'https://school.test')).toEqual([
      { link: { kind: 'quiz', courseId: 1, quizId: 5 }, text: 'Quiz 1' },
      { link: { kind: 'assignment', courseId: 1, assignmentId: 2 }, text: 'Essay' },
    ]);
  });
});
