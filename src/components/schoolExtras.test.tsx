// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CatalogueCourse, EpubCourse } from '../api/types';
import { CourseCatalogue, catalogueLink } from './CourseCatalogue';
import { EpubDownload } from './EpubDownload';

// What only some schools have on: the course catalogue (Courses page) and a course's ePub copy (Files tab).

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const api = { startEpubExport: vi.fn(), getEpubExport: vi.fn() };
vi.mock('../context/AuthContext', () => ({ useApi: () => api, useAuth: () => ({ source: 'token', baseUrl: 'https://school.test' }) }));
// The ePub list as the store keeps it: a change shows at once, as useQuery's subscription does.
let epubList: EpubCourse[] | undefined;
const listeners = new Set<() => void>();
const store = {
  update: vi.fn((key: string, change: (l: EpubCourse[]) => EpubCourse[]) => {
    if (key === 'epubCourses' && epubList) epubList = change(epubList);
    listeners.forEach((l) => l());
  }),
};
vi.mock('../context/DataContext', () => ({ useQueryStore: () => store }));
// A copy being made is asked about again quickly here, on real timers.
vi.mock('../lib/epub', async (original) => ({ ...(await original<typeof import('../lib/epub')>()), EPUB_POLL_MS: 20 }));
const searches: (string | null)[] = [];
let catalogue: { courses: CatalogueCourse[]; more: boolean } | undefined;
vi.mock('../hooks/useCanvasData', async () => {
  const { useEffect, useState } = await import('react');
  return {
    useEpubCourses: () => {
      const [, setTick] = useState(0);
      useEffect(() => {
        const changed = () => setTick((n) => n + 1);
        listeners.add(changed);
        return () => void listeners.delete(changed);
      }, []);
      return { data: epubList, error: undefined, refetch: vi.fn() };
    },
    useCourseCatalogue: (search: string | null) => {
      searches.push(search);
      return { data: catalogue, error: undefined, refetch: vi.fn() };
    },
  };
});

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  api.startEpubExport.mockReset();
  api.getEpubExport.mockReset();
  store.update.mockClear();
  searches.length = 0;
  epubList = undefined;
  catalogue = undefined;
  listeners.clear();
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});

const render = (element: React.ReactNode) => act(async () => root.render(<MemoryRouter>{element}</MemoryRouter>));
const button = (label: string) => [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === label);

describe('EpubDownload', () => {
  it('shows nothing for a course Canvas offers no ePub for', async () => {
    epubList = [{ id: 8 }];
    await render(<EpubDownload courseId={7} />);
    expect(host.textContent).toBe('');
  });

  it('asks Canvas for a copy, waits while it is made, then offers the download', async () => {
    epubList = [{ id: 7, name: 'Physics', epub_export: null }];
    api.startEpubExport.mockResolvedValue({ id: 3, workflow_state: 'created' });
    api.getEpubExport.mockResolvedValue({ id: 3, workflow_state: 'generated', created_at: '2026-12-01T10:00:00Z', attachment: { url: 'https://school.test/files/9/download' } });
    await render(<EpubDownload courseId={7} />);
    await act(async () => button('Make an ePub')!.click());
    expect(api.startEpubExport).toHaveBeenCalledWith(7);
    expect(host.querySelector('[role="status"]')?.textContent).toContain('making the ePub');
    expect(api.getEpubExport).not.toHaveBeenCalled();
    await act(() => new Promise((done) => setTimeout(done, 60)));
    expect(api.getEpubExport).toHaveBeenCalledWith(7, 3);
    const link = host.querySelector('a');
    expect(link?.getAttribute('href')).toBe('https://school.test/files/9/download');
    expect(link?.textContent).toContain('Download the ePub');
    expect(button('Make a new copy')).toBeTruthy();
  });

  it('says when Canvas could not make it, and offers to try again', async () => {
    epubList = [{ id: 7, epub_export: { id: 3, workflow_state: 'failed' } }];
    api.startEpubExport.mockRejectedValue(new Error('An export is already running.'));
    await render(<EpubDownload courseId={7} />);
    expect(host.textContent).toContain('Canvas could not make the ePub.');
    await act(async () => button('Try again')!.click());
    expect(host.querySelector('[role="alert"]')?.textContent).toBe('An export is already running.');
  });
});

describe('CourseCatalogue', () => {
  const robotics: CatalogueCourse = { id: 5, name: 'Open Robotics', course_code: 'ROB', public_description: 'Build one.', open_enrollment: true };

  it('lists the catalogue: a course the student is in opens here, another in Canvas', async () => {
    catalogue = { courses: [robotics, { id: 6, name: 'Chess club', self_enrollment_code: 'ABC 1' }, { id: 7, name: 'Physics' }], more: true };
    await render(<CourseCatalogue enrolled={new Set([7])} />);
    const links = [...host.querySelectorAll('a')].map((a) => [a.textContent, a.getAttribute('href')]);
    expect(links).toEqual([
      ['Join in Canvas', 'https://school.test/courses/5'],
      ['Join in Canvas', 'https://school.test/enroll/ABC%201'],
      ['Open', '/courses/7'],
    ]);
    expect(host.textContent).toContain('Build one.');
    expect(host.textContent).toContain('Showing the first 3.');
  });

  it('searches once the typing settles', async () => {
    vi.useFakeTimers();
    catalogue = { courses: [], more: false };
    await render(<CourseCatalogue enrolled={new Set()} />);
    expect(host.textContent).toContain('The catalogue has no courses.');
    const input = host.querySelector('input')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, ' chess ');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(searches.at(-1)).toBe('');
    await act(async () => vi.advanceTimersByTimeAsync(400));
    expect(searches.at(-1)).toBe('chess');
    expect(host.textContent).toContain('Nothing matches.');
  });

  it('opens a course without a code at its Canvas page', () => {
    expect(catalogueLink('https://s.test', { id: 1, name: 'A' })).toEqual({ href: 'https://s.test/courses/1', join: false });
    expect(catalogueLink('https://s.test', { id: 1, name: 'A', self_enrollment: true })).toEqual({ href: 'https://s.test/courses/1', join: true });
  });
});
