// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Page, PageRevision } from '../api/types';
import { PageTools } from './PageTools';
import { answer } from '../test/question';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const api = { updatePage: vi.fn(), revertPage: vi.fn(), deletePage: vi.fn() };
vi.mock('../context/AuthContext', () => ({ useApi: () => api }));
const refreshMatching = vi.fn();
vi.mock('../context/DataContext', () => ({ useQueryStore: () => ({ refreshMatching }) }));
const revisions: PageRevision[] = [
  { revision_id: 3, updated_at: '2026-12-10T10:00:00Z', latest: true, edited_by: { id: 9, display_name: 'Ana' } },
  { revision_id: 2, updated_at: '2026-12-01T10:00:00Z', edited_by: { id: 4, display_name: 'Prof Ruiz' } },
];
vi.mock('../hooks/useCanvasData', () => ({
  usePageRevisions: (_c: string, _s: string, on: boolean) => ({ data: on ? revisions : [], error: undefined, loading: false, refetch: vi.fn() }),
  usePageRevision: (_c: string, _s: string, id: number | null) => ({ data: id == null ? null : { revision_id: id, updated_at: '', body: `<p>version ${id}</p>` }, error: undefined, loading: false, refetch: vi.fn() }),
}));
vi.mock('./HtmlContent', () => ({ HtmlContent: ({ html }: { html: string }) => <div data-testid="html">{html}</div> }));
vi.mock('./RichTextOverlay', () => ({
  RichTextOverlay: ({ initial, onSave, saveLabel }: { initial: string; onSave: (html: string) => Promise<void>; saveLabel: string }) => (
    <div data-testid="editor">
      {initial}
      <button type="button" onClick={() => void onSave('<p>new text</p>')}>
        {saveLabel}
      </button>
    </div>
  ),
}));

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  api.updatePage.mockReset().mockResolvedValue({});
  api.revertPage.mockReset().mockResolvedValue({});
  api.deletePage.mockReset().mockResolvedValue({});
  refreshMatching.mockReset();
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});
const page = (o: Partial<Page> = {}): Page => ({ url: 'lab-notes', title: 'Lab notes', body: '<p>old text</p>', editing_roles: 'teachers,students', ...o });
const show = (p: Page, where: 'course' | 'group' = 'course') => act(async () => root.render(<PageTools where={where} id={1} page={p} />));
const click = (label: string) => act(async () => void [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === label)!.click());

describe('PageTools', () => {
  it('shows nothing on a page only teachers edit', async () => {
    await show(page({ editing_roles: 'teachers' }));
    expect(host.textContent).toBe('');
  });

  it("deletes a group's page after asking, and never offers it in a course", async () => {
    await show(page());
    expect(host.textContent).not.toContain('Delete page');
    await show(page({ editing_roles: 'members' }), 'group');
    await click('Delete page');
    expect(api.deletePage).not.toHaveBeenCalled();
    await answer('Delete page');
    expect(api.deletePage).toHaveBeenCalledWith('groups/1', 'lab-notes');
    expect(refreshMatching).toHaveBeenCalled();
  });

  it("edits the page's text and saves only the body, then refreshes the page", async () => {
    await show(page());
    await click('Edit page');
    expect(host.querySelector('[data-testid=editor]')?.textContent).toContain('<p>old text</p>');
    await click('Save page');
    expect(api.updatePage).toHaveBeenCalledWith('courses/1', 'lab-notes', '<p>new text</p>');
    const refreshed = refreshMatching.mock.calls[0][0] as (key: string) => boolean;
    expect(refreshed('pages:1')).toBe(true);
    expect(host.querySelector('[data-testid=editor]')).toBeNull();
  });

  it('lists the versions, shows one, and restores an older one', async () => {
    await show(page({ editing_roles: 'members' }), 'group');
    await click('Page history');
    const dialog = document.querySelector('[role=dialog]')!;
    expect(dialog.textContent).toContain('Ana · Current');
    expect(dialog.textContent).toContain('Prof Ruiz');
    expect(dialog.textContent).not.toContain('Restore this version'); // the current one is shown first
    const older = [...dialog.querySelectorAll('button')].find((b) => b.textContent?.includes('Prof Ruiz'))!;
    await act(async () => void older.click());
    expect(dialog.querySelector('[data-testid=html]')?.textContent).toBe('<p>version 2</p>');
    await click('Restore this version');
    expect(api.revertPage).toHaveBeenCalledWith('groups/1', 'lab-notes', 2);
    expect(refreshMatching).toHaveBeenCalled();
  });
});
