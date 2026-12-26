import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CanvasApiError } from '../api/client';
import type { SubmittedFile } from '../api/types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const openFile = vi.fn();
let files: SubmittedFile[] = [];
let error: Error | undefined;
const refetch = vi.fn();
vi.mock('../context/FileViewerContext', () => ({ useFileViewer: () => ({ openFile }) }));
vi.mock('../hooks/useCanvasData', () => ({
  useSubmittedFiles: () => ({ data: error ? undefined : files, error, refetch }),
  useAssignments: () => ({ data: [{ id: 7, name: 'Lab report' }, { id: 8, name: 'Essay' }] }),
}));
const { SubmittedFiles } = await import('./SubmittedFiles');

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  openFile.mockClear();
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});
const show = (query = '') =>
  act(() =>
    root.render(
      <MemoryRouter>
        <SubmittedFiles courseId={1} query={query} />
      </MemoryRouter>,
    ),
  );
const file = (id: number, name: string, assignmentId: number, attempt: number): SubmittedFile => ({
  file: { id, display_name: name, url: `https://school.test/files/${id}?verifier=v`, size: 2048 },
  assignmentId,
  attempt,
  submittedAt: '2026-11-03T10:00:00Z',
});

describe('SubmittedFiles', () => {
  it('shows nothing when the student handed in no files', () => {
    files = [];
    show();
    expect(host.innerHTML).toBe('');
  });

  it('says so when they did not load, with Try again; nothing when Canvas refuses them', () => {
    error = new Error('Down');
    show();
    expect(host.textContent).toBe('Couldn’t load your submitted files. Try again');
    act(() => host.querySelector('button')!.click());
    expect(refetch).toHaveBeenCalledOnce();
    error = new CanvasApiError('Refused', 403, 'forbidden');
    show();
    expect(host.innerHTML).toBe('');
    error = undefined;
  });

  it('lists each file with its assignment and attempt, and opens it in the viewer', () => {
    files = [file(71, 'final.pdf', 7, 2), file(80, 'essay.docx', 8, 1)];
    show();
    expect(host.querySelector('summary')!.textContent).toContain('Your submitted files');
    expect(host.querySelector('summary')!.textContent).toContain('2');
    const row = host.querySelector('li')!;
    expect(row.textContent).toContain('final.pdf');
    expect(row.textContent).toContain('Attempt 2');
    expect(row.querySelector('a')!.getAttribute('href')).toBe('/courses/1/assignments/7');
    expect(row.querySelector('a')!.textContent).toBe('Lab report');
    act(() => row.querySelector('button')!.click());
    expect(openFile).toHaveBeenCalledWith('https://school.test/files/71?verifier=v', 'final.pdf', undefined);
  });

  it('narrows to the search, by file or assignment name', () => {
    files = [file(71, 'final.pdf', 7, 2), file(80, 'essay.docx', 8, 1)];
    show('lab');
    expect(host.querySelectorAll('li')).toHaveLength(1);
    expect(host.textContent).toContain('final.pdf');
    show('nothing like it');
    expect(host.innerHTML).toBe('');
  });
});
