// @vitest-environment jsdom
import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useNavigate, type NavigateFunction } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CanvasApiError } from '../api/client';
import type { Module, Page } from '../api/types';
import { DataProvider } from '../context/DataContext';
import { stubPhone } from '../test/phoneScreen';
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
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ baseUrl: 'https://school.test', source: 'token' }), useApi: () => api }));
const api = { updatePage: vi.fn() };
// Keeps the text it opened with, as the real one does.
vi.mock('../components/RichTextOverlay', () => ({
  RichTextOverlay: ({ initial, onSave, saveLabel }: { initial: string; onSave: (html: string) => Promise<void>; saveLabel: string }) => {
    const [text] = useState(initial);
    return <button type="button" onClick={() => void onSave(text)}>{saveLabel}</button>;
  },
}));
vi.mock('./CourseFilesPage', () => ({ UnitItems: ({ items }: { items: { title: string }[] }) => <ul>{items.map((i) => <li key={i.title}>{i.title}</li>)}</ul> }));
vi.mock('../components/HtmlContent', () => ({ HtmlContent: ({ html }: { html: string }) => <div>{html}</div> }));
vi.mock('../components/LinkedAssignments', () => ({ LinkedAssignments: () => null }));

let cleanup: (() => void) | null = null;
afterEach(() => {
  cleanup?.();
  cleanup = null;
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

let go: NavigateFunction;
function Go() {
  go = useNavigate();
  return null;
}

async function render() {
  const el = document.createElement('div');
  document.body.append(el);
  const root = createRoot(el);
  await act(async () =>
    root.render(
      <DataProvider>
        <MemoryRouter initialEntries={['/courses/1']}>
          <Go />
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

  it('on a phone starts with every section open, and puts them in order by dragging a finger', async () => {
    stubPhone();
    data.pages = { data: [{ title: 'Home', url: 'home', page_id: 1, body: '<p>Welcome</p>' } as Page] };
    data.modules = { data: [unit({}), unit({ id: 2, name: 'Unit 2' })] };
    const el = await render();
    const button = (label: string) => [...el.querySelectorAll('button')].find((b) => b.textContent === label)!;
    // Nothing stands over the first card: what changes the list comes after it.
    expect([...el.querySelectorAll('button')].map((b) => b.textContent).slice(-1)).toEqual(['Change the order']);
    expect([...el.querySelectorAll('[aria-expanded]')].map((b) => b.getAttribute('aria-expanded'))).toEqual(['true', 'true', 'true']);
    expect(el.textContent).toContain('Welcome');
    expect(el.querySelector('[data-drag-handle]')).toBeNull();
    await act(async () => button('Change the order').click());
    expect(el.textContent).not.toContain('Welcome');
    expect(document.activeElement).toBe(button('Done'));

    // Rows 50 px high, one under another; jsdom draws nothing.
    const rows = () => [...el.querySelectorAll('[data-reorder-row]')];
    const bar = button('Done').parentElement!;
    let barTop = 600;
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const i = rows().indexOf(this);
      // The page that scrolls is much taller than the list: near its end the drag would scroll it, a step with every frame.
      const [top, height] = i >= 0 ? [i * 50, 50] : this === bar ? [barTop, 60] : [0, this === document.documentElement ? 700 : 150];
      return { top, height, bottom: top + height, left: 0, right: 300, width: 300, x: 0, y: top } as DOMRect;
    });
    const handle = el.querySelector('button[aria-label="Drag Unit 1 to reorder"]')!;
    const finger = (type: string, y: number, more = {}) => act(async () => void handle.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, pointerType: 'touch', isPrimary: true, clientY: y, ...more })));
    await finger('pointerdown', 25);
    await finger('pointermove', 110);
    expect(rows()[0].querySelector<HTMLElement>('[style]')!.style.getPropertyValue('translate')).toBe('0 85px');
    await finger('pointerdown', 25, { pointerId: 2, isPrimary: false }); // a second finger changes nothing
    await finger('pointerup', 110);
    expect(JSON.parse(localStorage.getItem('courseline.pages.1')!).order).toEqual(['module:2', 'module:1', 'home']);

    // Done's bar covers the list from 120 px down: the list scrolls while the finger is still above it, and the row stays above it.
    barTop = 120;
    const page = document.scrollingElement ?? document.documentElement;
    const start = page.scrollTop;
    const first = el.querySelector('button[aria-label="Drag Unit 2 to reorder"]')!;
    const drag = (type: string, y: number) => act(async () => void first.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, pointerType: 'touch', isPrimary: true, clientY: y })));
    await drag('pointerdown', 25);
    await drag('pointermove', 160); // on Done
    expect(rows()[0].querySelector<HTMLElement>('[style]')!.style.getPropertyValue('translate')).toBe('0 70px');
    await drag('pointermove', 110); // just above it
    await act(() => new Promise((done) => setTimeout(done, 60)));
    expect(page.scrollTop).toBeGreaterThan(start);
    await drag('pointercancel', 110);
    await act(async () => button('Done').click());
    expect(el.textContent).toContain('Welcome');
    expect(document.activeElement).toBe(button('Change the order'));
  });

  it('writes a new page from under the cards on a phone, and keeps the form when it is turned', async () => {
    const screen = stubPhone();
    data.pages = { data: [{ title: 'Home', url: 'home', page_id: 1, body: '<p>Welcome</p>', editing_roles: 'teachers,students' } as Page] };
    data.modules = { data: [] };
    const el = await render();
    const button = (label: string) => [...el.querySelectorAll('button')].find((b) => b.textContent === label);
    expect(button('Change the order')).toBeUndefined(); // one page has no order
    await act(async () => button('New page')!.click());
    const form = button('Create page');
    expect(form).toBeDefined();
    await screen.turn(true);
    expect(button('Create page')).toBe(form);
  });

  it('on a phone, an editor open on one page is gone after Back to another, so its text cannot be saved there', async () => {
    stubPhone();
    api.updatePage.mockReset().mockResolvedValue({});
    const mine = (url: string, page_id: number) => ({ title: url, url, page_id, body: `<p>text of ${url}</p>`, editing_roles: 'teachers,students' }) as Page;
    data.pages = { data: [mine('first', 1), mine('second', 2)] };
    data.modules = { data: [] };
    const el = await render();
    const click = (label: string) => act(async () => [...el.querySelectorAll('button')].find((b) => b.textContent === label)!.click());
    await act(async () => go('?open=first'));
    await act(async () => go('?open=second')); // a link in the first page
    await click('Edit page');
    expect(el.textContent).toContain('Save page');
    await act(async () => go(-1));
    expect(el.querySelector('h2')!.textContent).toBe('first');
    expect(el.textContent).not.toContain('Save page');
    await click('Edit page');
    await click('Save page');
    expect(api.updatePage.mock.calls).toEqual([['courses/1', 'first', '<p>text of first</p>']]);
  });
});
