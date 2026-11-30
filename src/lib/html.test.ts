import { describe, expect, it } from 'vitest';
import { canvasLink, linkedAssignments, htmlText, linkedFiles } from './html';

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

  it('ignores other hosts, lists and sub-pages', () => {
    for (const href of ['https://else.test/courses/3/assignments/40', '/courses/3/assignments', '/courses/3/assignments/40/submissions/1', '/courses/3/assignments/new', '/courses/3/files/2']) expect(canvasLink(href, BASE)).toBeNull();
    expect(canvasLink('/courses/3/assignments/40', null)).toBeNull();
  });
});

describe('linkedAssignments', () => {
  it('lists linked assignments and quizzes once each, in order, with their link text', () => {
    const html = '<a href="/courses/1/quizzes/5">Quiz 1</a> <a href="/courses/1/pages/x">page</a> <a href="/courses/1/assignments/2"> Essay </a> <a href="/courses/1/assignments/2">again</a>';
    expect(linkedAssignments(html, 'https://school.test')).toEqual([
      { link: { kind: 'quiz', courseId: 1, quizId: 5 }, text: 'Quiz 1' },
      { link: { kind: 'assignment', courseId: 1, assignmentId: 2 }, text: 'Essay' },
    ]);
  });
});
