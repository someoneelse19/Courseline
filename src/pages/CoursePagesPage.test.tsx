// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CanvasApiError } from '../api/client';
import type { Module, Page } from '../api/types';
import { DataProvider } from '../context/DataContext';
import { CoursePagesPage } from './CoursePagesPage';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const data: { pages: { data?: Page[]; error?: Error }; modules: { data?: Module[]; error?: Error } } = { pages: {}, modules: {} };
const query = (q: { data?: unknown; error?: Error }) => ({ data: q.data, error: q.error, refetch: vi.fn(), loading: false });
vi.mock('../hooks/useCanvasData', () => ({
  usePages: () => query(data.pages),
  useModules: () => query(data.modules),
  useCourseFiles: () => query({ data: [] }),
  useMasteryPaths: () => query({ data: {} }),
}));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ baseUrl: 'https://school.test', source: 'token' }), useApi: () => ({}) }));
vi.mock('./CourseFilesPage', () => ({ UnitItems: ({ items }: { items: { title: string }[] }) => <ul>{items.map((i) => <li key={i.title}>{i.title}</li>)}</ul> }));
vi.mock('../components/HtmlContent', () => ({ HtmlContent: ({ html }: { html: string }) => <div>{html}</div> }));
vi.mock('../components/LinkedAssignments', () => ({ LinkedAssignments: () => null }));

let cleanup: (() => void) | null = null;
afterEach(() => {
  cleanup?.();
  cleanup = null;
  localStorage.clear();
});

async function render() {
  const el = document.createElement('div');
  document.body.append(el);
  const root = createRoot(el);
  await act(async () =>
    root.render(
      <DataProvider>
        <MemoryRouter initialEntries={['/courses/1']}>
          <Routes>
            <Route path="/courses/:courseId" element={<CoursePagesPage />} />
          </Routes>
        </MemoryRouter>
      </DataProvider>,
    ),
  );
  cleanup = () => {
    act(() => root.unmount());
    el.remove();
  };
  return el;
}

const unit = (o: Partial<Module>): Module => ({ id: 1, name: 'Unit 1', position: 1, items: [{ id: 9, module_id: 1, position: 1, title: 'Reading', type: 'Page' }], ...o }) as Module;

describe('CoursePagesPage', () => {
  it('says so when only Pages fails, instead of showing the units as if there were no pages (bug 9)', async () => {
    data.pages = { error: new CanvasApiError('Canvas had a problem', 500, 'server') };
    data.modules = { data: [unit({})] };
    const el = await render();
    expect(el.querySelector('[role=alert]')?.textContent ?? el.textContent).toContain('Canvas had a problem');
    expect(el.textContent).toContain('Unit 1');
  });

  it('does not call a hidden Modules tab an error', async () => {
    data.pages = { data: [{ title: 'Home', url: 'home', page_id: 1, body: '<p>Welcome</p>' } as Page] };
    data.modules = { error: new CanvasApiError('disabled', 404, 'not_found') };
    const el = await render();
    expect(el.textContent).toContain('Home');
    expect(el.textContent).not.toContain('disabled');
  });

  it('shows a unit with no items, with its lock note (bug 18)', async () => {
    data.pages = { data: [] };
    data.modules = { data: [unit({ id: 2, name: 'Unit 2', state: 'locked', unlock_at: '2099-01-01T00:00:00Z', items: [] })] };
    const el = await render();
    expect(el.textContent).toContain('Unit 2');
    expect(el.textContent).toContain('Locked until');
    expect(el.textContent).toContain('No items in this unit yet.');
  });

  it('moves a section with Alt+Arrow on its drag handle, and saves the order', async () => {
    data.pages = {
      data: [
        { title: 'Home', url: 'home', page_id: 1, body: '<p>Welcome</p>' } as Page,
        { title: 'About', url: 'about', page_id: 2, body: '<p>Us</p>' } as Page,
      ],
    };
    data.modules = { data: [] };
    const el = await render();
    const handle = el.querySelector<HTMLButtonElement>('button[aria-label="Drag Home to reorder"]');
    expect(handle).not.toBeNull();
    await act(async () => {
      handle!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true }));
    });
    expect(JSON.parse(localStorage.getItem('courseline.pages.1') ?? '{}').order).toEqual(['about', 'home']);
    const titles = Array.from(el.querySelectorAll('h2')).map((h) => h.textContent);
    expect(titles).toEqual(['About', 'Home']);
  });
});
