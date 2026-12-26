// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { CanvasApiError } from '../api/client';
import type { CourseFile, Module } from '../api/types';
import { CourseFilesPage } from './CourseFilesPage';

// The Files tab in a course without units.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let units: Module[];
let files: CourseFile[] | null | undefined;
let error: Error | null;
let submitted: object[] | undefined;
vi.mock('../hooks/useCanvasData', () => ({
  useModules: () => ({ data: units, error: null, refetch: vi.fn() }),
  useCourseFiles: () => ({ data: files, error, refetch: vi.fn() }),
  useSubmittedFiles: () => ({ data: submitted }),
  useAssignments: () => ({ data: [] }),
  usePage: () => ({}),
  useRefreshModules: () => vi.fn(),
}));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ source: 'token', baseUrl: 'https://school.test' }), useApi: () => ({}) }));
vi.mock('../context/FileViewerContext', () => ({ useFileViewer: () => ({ openFile: vi.fn() }) }));
vi.mock('../components/EpubDownload', () => ({ EpubDownload: () => null }));

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  sessionStorage.clear();
  units = [];
  files = [{ id: 9, display_name: 'Syllabus.pdf', filename: 'Syllabus.pdf', url: '', size: 1024 } as CourseFile];
  error = null;
  submitted = [];
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});
const show = (query = '') =>
  act(async () =>
    root.render(
      <MemoryRouter initialEntries={[`/courses/1/files${query}`]}>
        <Routes>
          <Route path="/courses/:courseId/files" element={<CourseFilesPage />} />
        </Routes>
      </MemoryRouter>,
    ),
  );

const search = (text: string) =>
  act(async () => {
    const field = host.querySelector('input')!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, text);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });

it.each(['', '?view=all'])('is just the files, with no heading and no explanation (%s)', async (view) => {
  await show(view);
  expect(host.textContent).toContain('Syllabus.pdf');
  expect(host.querySelector('details')).toBeNull();
  expect(host.textContent).not.toMatch(/Not in a unit|No files|Nothing matches/);
});

it('says when there are none, or when the course hides them', async () => {
  files = [];
  await show();
  expect(host.textContent).toContain('No files in this course.');
  files = null;
  await show();
  expect(host.textContent).toContain('This course hides its Files area.');
  expect(host.textContent).not.toContain('No files in this course.');
});

it('does not call the course empty under the files the student handed in', async () => {
  files = [];
  submitted = [{ file: { id: 5, display_name: 'Essay.docx', url: '' }, assignmentId: 1 }];
  await show();
  expect(host.textContent).toContain('Your submitted files');
  expect(host.textContent).not.toContain('No files in this course.');
  await search('essay');
  expect(host.textContent).not.toContain('Nothing matches.');
  await search('zzz');
  expect(host.textContent).toContain('Nothing matches.');
});

it('says nothing of an empty course while the files the student handed in are loading', async () => {
  files = [];
  submitted = undefined;
  await show();
  expect(host.textContent).not.toContain('No files in this course.');
});

it('still says that units are hidden when only the files the student handed in show', async () => {
  units = [{ id: 1, name: 'Week 1', position: 1, items: [{ id: 2, type: 'Assignment', title: 'Lab' }] } as unknown as Module];
  files = [];
  submitted = [{ file: { id: 5, display_name: 'Essay.docx', url: '' }, assignmentId: 1 }];
  await show();
  expect(host.textContent).toContain('1 unit hidden because it contains no files.');
  // Or only files in no unit.
  files = [{ id: 9, display_name: 'Syllabus.pdf', filename: 'Syllabus.pdf', url: '', size: 1024 } as CourseFile];
  submitted = [];
  await show();
  expect(host.textContent).toContain('1 unit hidden because it contains no files.');
});

it('says when a search finds nothing', async () => {
  await show();
  await search('zzz');
  expect(host.textContent).toContain('Nothing matches.');
  expect(host.textContent).not.toContain('Syllabus.pdf');
});

it("keeps the extension's own notice, and does not call the course empty then", async () => {
  files = undefined;
  error = new CanvasApiError('Not synced', 404, 'not_found');
  await show();
  expect(host.textContent).toContain('has not been synced yet');
  expect(host.textContent).not.toContain('No files in this course.');
});

it('keeps the heading for files in no unit where there are units', async () => {
  units = [{ id: 1, name: 'Week 1', position: 1, items: [] } as unknown as Module];
  await show();
  expect(host.querySelector('summary')!.textContent).toContain('Not in a unit');
});
