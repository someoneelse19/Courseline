// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CanvasApiError } from '../api/client';
import type { CourseFile, Folder } from '../api/types';
import { CourseFolders } from './CourseFolders';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const state: { data?: { folder: Folder; folders: Folder[]; files: CourseFile[] } | null; error?: Error; source: string; asked?: unknown[] } = { source: 'token' };
vi.mock('../hooks/useCanvasData', () => ({
  useFolder: (...args: unknown[]) => {
    state.asked = args;
    return { data: state.data, error: state.error, loading: false, refetch: vi.fn() };
  },
}));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ source: state.source, baseUrl: 'https://school.test' }) }));
vi.mock('../context/FileViewerContext', () => ({ useFileViewer: () => ({ openFile: vi.fn() }) }));

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  state.source = 'token';
  state.error = undefined;
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const render = (folderId: number | null, query = '') =>
  act(async () => root.render(<MemoryRouter><CourseFolders courseId={1} folderId={folderId} query={query} /></MemoryRouter>));
// jsdom's selector engine misreads "&" inside an attribute value, so links are found by their address.
const linkTo = (href: string) => [...host.querySelectorAll('a')].find((a) => a.getAttribute('href') === href);
const file = (id: number, name: string, o: Partial<CourseFile> = {}) => ({ id, display_name: name, filename: name, url: `https://files.test/${id}`, size: 1024, ...o }) as CourseFile;

describe('CourseFolders', () => {
  it("opens the course's root folder, its folders opening in place", async () => {
    state.data = {
      folder: { id: 2, name: 'course files', full_name: 'course files', parent_folder_id: null },
      folders: [{ id: 5, name: 'Week 1', files_count: 3 }],
      files: [file(9, 'Syllabus.pdf'), file(10, 'secret.pdf', { hidden: true })],
    };
    await render(null);
    expect(state.asked).toEqual(['courses/1', null, true]);
    expect(host.textContent).toContain('Course files');
    expect(linkTo('/?view=folders&folder=5')?.textContent).toBe('Week 1');
    expect(host.textContent).toContain('3 files');
    expect(host.textContent).toContain('Syllabus.pdf');
    expect(host.textContent).not.toContain('secret.pdf');
  });

  it('shows the path inside a folder with a way back up, and filters by the search', async () => {
    state.data = {
      folder: { id: 6, name: 'Slides', full_name: 'course files/Week 1/Slides', parent_folder_id: 5 },
      folders: [],
      files: [file(11, 'Intro.pptx'), file(12, 'Cells.pptx')],
    };
    await render(6, 'cell');
    expect(host.textContent).toContain('Course files / Week 1 / Slides');
    expect(linkTo('/?view=folders&folder=5')?.textContent).toBe('Week 1');
    expect(host.textContent).toContain('Cells.pptx');
    expect(host.textContent).not.toContain('Intro.pptx');
    await render(6, 'nothing like it');
    expect(host.textContent).toContain('Nothing matches.');
  });

  it('says when the course hides its Files area, and asks nothing without a token', async () => {
    state.data = undefined;
    state.error = new CanvasApiError('That page has been disabled', 404, 'not_found');
    await render(null);
    expect(host.textContent).toContain('This course hides its Files area');
    state.source = 'extension';
    await render(null);
    expect(state.asked?.[2]).toBe(false);
    expect(host.textContent).toContain('Folders need a Canvas access token.');
  });
});
