// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { previewType } from './useResolvedFile';
import { getFileTypeCategory, getMonacoLanguage } from './fileTypes';
import { MediaViewer } from './MediaViewer';
import { MarkdownViewer, NotebookViewer, TextViewer } from './TextViewers';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('../HtmlContent', () => ({ HtmlContent: ({ html }: { html: string }) => <div data-testid="html">{html}</div> }));

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});
const serve = (body: string) => vi.stubGlobal('fetch', vi.fn(async () => new Response(body)));
const show = (el: JSX.Element) => act(async () => root.render(el));

describe('file types', () => {
  it('previews text, MATLAB, Markdown, notebooks, video and audio', () => {
    expect(getFileTypeCategory('txt')).toBe('text');
    expect(getFileTypeCategory('m')).toBe('code');
    expect(getMonacoLanguage('m')).toBe('plaintext');
    expect(getFileTypeCategory('md')).toBe('markdown');
    expect(getFileTypeCategory('ipynb')).toBe('notebook');
    expect(getFileTypeCategory('mp4')).toBe('video');
    expect(getFileTypeCategory('mp3')).toBe('audio');
    expect(getFileTypeCategory('', 'audio/mpeg')).toBe('audio');
    expect(getFileTypeCategory('readme', 'text/plain; charset=utf-8')).toBe('text');
    expect(getFileTypeCategory('zip', 'application/zip')).toBe('unsupported');
  });
});

describe('text previews', () => {
  it('shows a text file as it is', async () => {
    serve('line one\n<b>not bold</b>');
    await show(<TextViewer fileUrl="blob:x" zoom={1} />);
    expect(host.querySelector('pre')?.textContent).toBe('line one\n<b>not bold</b>');
    expect(host.querySelector('b')).toBeNull();
  });

  it('draws a Markdown file through HtmlContent', async () => {
    serve('# Notes\n\nSome *text*.');
    await show(<MarkdownViewer fileUrl="blob:x" zoom={1} />);
    expect(host.querySelector('[data-testid=html]')?.textContent).toContain('<h1>Notes</h1>');
  });

  it('draws a notebook cell by cell: run numbers, code, outputs', async () => {
    serve(
      JSON.stringify({
        nbformat: 4,
        metadata: {},
        cells: [
          { cell_type: 'markdown', source: '## Part 1' },
          { cell_type: 'code', execution_count: 2, source: 'print(1)', outputs: [{ output_type: 'stream', name: 'stdout', text: '1\n' }, { output_type: 'display_data', data: { 'image/png': 'AAAA' } }] },
        ],
      }),
    );
    await show(<NotebookViewer fileUrl="blob:x" zoom={1} />);
    expect(host.textContent).toContain('[2]:');
    expect(host.textContent).toContain('print(1)');
    expect([...host.querySelectorAll('pre')].map((p) => p.textContent)).toContain('1\n');
    expect(host.querySelector('img')?.getAttribute('src')).toBe('data:image/png;base64,AAAA');
    expect(host.querySelector('[data-testid=html]')?.textContent).toContain('<h2>Part 1</h2>');
  });

  it('says so when a notebook cannot be read', async () => {
    serve('{ not json');
    await show(<NotebookViewer fileUrl="blob:x" zoom={1} />);
    expect(host.textContent).toContain('This notebook could not be read.');
  });
});

describe('MediaViewer', () => {
  it('plays video and audio with the browser’s controls, and says when it cannot', async () => {
    await show(<MediaViewer fileUrl="blob:v" fileName="lecture.mp4" kind="video" />);
    const video = host.querySelector('video')!;
    expect(video.getAttribute('src')).toBe('blob:v');
    expect(video.hasAttribute('controls')).toBe(true);
    await act(async () => void video.dispatchEvent(new Event('error')));
    expect(host.textContent).toContain('Your browser cannot play this file.');
    await show(<MediaViewer fileUrl="blob:a" fileName="talk.mp3" kind="audio" />);
    expect(host.querySelector('audio')?.getAttribute('src')).toBe('blob:a');
  });
});

it('never gives an HTML or XML file’s local copy a type the browser shows as a page', () => {
  for (const type of ['text/html', 'TEXT/HTML; charset=utf-8', 'application/xhtml+xml', 'text/xml', 'application/xml; charset=utf-8']) expect(previewType(type)).toBe('text/plain');
  // <img> needs SVG's own type; Office files have "xml" in theirs and are read as bytes.
  const docx = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  for (const type of ['image/svg+xml', 'application/pdf', docx]) expect(previewType(type)).toBe(type);
  expect(previewType(undefined)).toBe('application/octet-stream');
});
