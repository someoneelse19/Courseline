// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useNavigate, useParams, type NavigateFunction } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { DiscussionTopic, Page, TopicReply } from '../api/types';
import { NewDiscussion } from '../components/NewDiscussion';
import { NewPage } from '../components/NewPage';
import { PageTools } from '../components/PageTools';
import { TopicEdit } from '../components/TopicEdit';
import { TopicReplies } from '../components/TopicReplies';
import { answer, question } from '../test/question';
import { TrailProvider } from './TrailContext';

// Text typed in an editor, left without saving, and opened again (useUnsaved).

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const api = { updatePage: vi.fn(), createPage: vi.fn(), updateDiscussion: vi.fn(), createDiscussion: vi.fn(), postReply: vi.fn(), editReply: vi.fn(), getDiscussions: vi.fn() };
vi.mock('./AuthContext', () => ({ useApi: () => api, useAuth: () => ({ source: 'token', baseUrl: 'https://school.test', user: { id: '42' } }) }));
vi.mock('./DataContext', () => ({ useQueryStore: () => ({ get: () => undefined, load: vi.fn(), refreshMatching: vi.fn() }) }));
vi.mock('../hooks/useReadState', () => ({ useFreshReplies: () => new Set() }));
const replies = [
  { id: 1, author: 'Ana', author_id: 7, message: '<p>Hello</p>', created_at: '2026-10-01T10:00:00Z', attachments: [], parent_id: null },
  { id: 2, author: 'Sam', author_id: 42, message: '<p>Mine</p>', created_at: '2026-10-01T11:00:00Z', attachments: [], parent_id: null },
] as unknown as TopicReply[];
vi.mock('../hooks/useCanvasData', () => ({ useTopicReplies: () => ({ data: replies, error: undefined, refetch: vi.fn() }), useMentionable: () => [], usePageRevisions: vi.fn(), usePageRevision: vi.fn() }));
vi.mock('../components/HtmlContent', () => ({ HtmlContent: ({ html }: { html: string }) => <p>{html}</p> }));
// The real editor (Tiptap) has its own tests; a plain box that holds HTML stands in for it.
vi.mock('../components/RichTextEditor', () => ({
  RichTextEditor: ({ value, onChange }: { value: string; onChange: (html: string) => void }) => <textarea data-testid="editor" defaultValue={value} onChange={(e) => onChange(e.target.value)} />,
}));

let body = '<p>As it was</p>';
const topic = (id: number): DiscussionTopic => ({ id, title: 'My question', message: '<p>Text</p>', permissions: { update: true, reply: true } }) as DiscussionTopic;
function Screen() {
  const { kind, id } = useParams();
  const n = Number(id);
  if (kind === 'page') return <PageTools key={id} where="course" id={1} page={{ url: `p${id}`, title: 'Cells', body, editing_roles: 'teachers,students' } as Page} />;
  if (kind === 'pages') return <NewPage key={id} where="course" id={n} />;
  if (kind === 'topics') return <NewDiscussion key={id} context={n} />;
  if (kind === 'edit') return <TopicEdit key={id} context={1} topic={topic(n)} onDeleted={() => {}} />;
  return kind === 'topic' ? <TopicReplies key={id} context={1} topic={topic(n)} /> : null;
}

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
let navigate: NavigateFunction;
const Nav = () => ((navigate = useNavigate()), null);
const start = () =>
  act(async () =>
    root.render(
      <MemoryRouter>
        <TrailProvider>
          <Nav />
          <Routes>
            <Route path="/" element={null} />
            <Route path="/:kind/:id" element={<Screen />} />
          </Routes>
        </TrailProvider>
      </MemoryRouter>,
    ),
  );
beforeEach(async () => {
  body = '<p>As it was</p>';
  for (const f of Object.values(api)) f.mockReset().mockResolvedValue({ id: 9 });
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await start();
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

const settle = () => act(async () => new Promise((r) => setTimeout(r, 0)));
const go = (to: string) => act(async () => void navigate(to));
const back = async () => {
  await act(async () => void navigate(-1));
  await settle();
  expect(editor()).toBeNull();
};
const press = async (label: string) => {
  await act(async () => [...document.querySelectorAll<HTMLElement>('button')].filter((b) => (b.getAttribute('aria-label') ?? b.textContent) === label).at(-1)!.click());
  await settle();
};
const editor = () => document.querySelector<HTMLTextAreaElement>('[data-testid=editor]');
const box = () => host.querySelector<HTMLTextAreaElement>('form textarea')!;
const title = () => document.querySelector<HTMLInputElement>('input[aria-label=Title]')!;
const type = (el: HTMLInputElement | HTMLTextAreaElement, value: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')!.set!.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
const note = () => document.querySelector('p[role=status]')?.textContent ?? null;

it('a page left with something typed opens with it again, and only that page', async () => {
  await go('/page/1');
  await press('Edit page');
  expect(note()).toBeNull();
  await type(editor()!, '<p>Mine</p>');
  await back();
  expect(question()).toBeNull();
  await go('/page/2');
  await press('Edit page');
  expect([editor()!.value, note()]).toEqual(['<p>As it was</p>', null]);
  await go('/page/1');
  await press('Edit page');
  expect([editor()!.value, note()]).toEqual(['<p>Mine</p>', 'What you typed before is back. Discard']);
  await press('Save page');
  expect(api.updatePage).toHaveBeenCalledWith(expect.anything(), 'p1', '<p>Mine</p>');
  await press('Edit page');
  expect([editor()!.value, note()]).toEqual(['<p>As it was</p>', null]);
});

it('says when the page was changed in Canvas meanwhile; Discard in the note shows that', async () => {
  await go('/page/1');
  await press('Edit page');
  await type(editor()!, '<p>Mine</p>');
  await back();
  body = '<p>By the teacher</p>';
  await go('/page/1');
  await press('Edit page');
  expect(editor()!.value).toBe('<p>Mine</p>');
  expect(note()).toContain('this was changed in Canvas since then');
  await act(async () => document.querySelector<HTMLElement>('p[role=status] button')!.click());
  await answer('Keep working');
  expect(editor()!.value).toBe('<p>Mine</p>');
  await act(async () => document.querySelector<HTMLElement>('p[role=status] button')!.click());
  await answer('Discard');
  expect([editor()!.value, note()]).toEqual(['<p>By the teacher</p>', null]);
  await back();
  await go('/page/1');
  await press('Edit page');
  expect(note()).toBeNull();
});

it('text that was discarded, or typed and undone, does not come back', async () => {
  await go('/page/1');
  await press('Edit page');
  await type(editor()!, '<p>Mine</p>');
  await press('Close');
  await answer('Discard');
  await press('Edit page');
  expect([editor()!.value, note()]).toEqual(['<p>As it was</p>', null]);
  await type(editor()!, '<p>Mine</p>');
  await type(editor()!, '<p>As it was</p>');
  await back();
  await go('/page/1');
  await press('Edit page');
  expect(note()).toBeNull();
});

it('a save that fails keeps the text, also when the page is left before the answer; one that works does not', async () => {
  for (const works of [false, true]) {
    let done = () => {};
    api.updatePage.mockImplementation(() => new Promise<void>((yes, no) => (done = works ? yes : () => no(new Error('No')))));
    await go('/page/1');
    await press('Edit page');
    if (!works) await type(editor()!, '<p>Mine</p>');
    expect(editor()).not.toBeNull();
    await press('Save page');
    await back();
    await act(async () => done());
    await go('/page/1');
    await press('Edit page');
    expect(editor()!.value).toBe(works ? '<p>As it was</p>' : '<p>Mine</p>');
    await back();
  }
});

it('signing out drops it', async () => {
  await go('/page/1');
  await press('Edit page');
  await type(editor()!, '<p>Mine</p>');
  await back();
  await act(async () => root.render(null)); // the providers go with the session
  await start();
  await go('/page/1');
  await press('Edit page');
  expect(note()).toBeNull();
});

it('keeps the title with the text: a new page, and a discussion being edited', async () => {
  await go('/pages/1');
  await press('New page');
  await type(title(), 'Notes');
  await back();
  await go('/pages/2');
  await press('New page');
  expect(title().value).toBe('');
  await go('/pages/1');
  await press('New page');
  expect(title().value).toBe('Notes');
  await go('/edit/5');
  await press('Edit');
  await type(title(), 'Better');
  await back();
  await go('/edit/5');
  await press('Edit');
  expect([title().value, editor()!.value]).toEqual(['Better', '<p>Text</p>']);
});

it('a new discussion keeps its title and text, in the card and in the editor, until it is started', async () => {
  await go('/topics/1');
  await press('New discussion');
  await type(title(), 'Week 3');
  await type(box(), 'plain');
  await press('Write with formatting');
  await type(editor()!, '<p><strong>formatted</strong></p>');
  await back();
  await go('/topics/1');
  await press('New discussion');
  expect([title().value, box().value, note()]).toEqual(['Week 3', 'plain', 'What you typed before is back. Discard']);
  await press('Cancel'); // only puts the form away
  await press('New discussion');
  expect([title().value, box().value]).toEqual(['Week 3', 'plain']);
  await press('Write with formatting');
  expect(document.querySelectorAll('[role=dialog] input[aria-label=Title]')).toHaveLength(0);
  expect(editor()!.value).toBe('<p><strong>formatted</strong></p>');
  await press('Start the discussion');
  expect(api.createDiscussion).toHaveBeenCalledWith(1, 'Week 3', '<p><strong>formatted</strong></p>', undefined);
  await go('/topics/1');
  await press('New discussion');
  expect([title().value, box().value, note()]).toEqual(['', '', null]);
});

it('a reply comes back with the one it answers, never in another discussion, and is gone once sent', async () => {
  await go('/topic/5');
  await press('Reply to Ana');
  await type(box(), 'To Ana');
  await back();
  await go('/topic/6');
  expect(box().value).toBe('');
  await go('/topic/5');
  expect([box().value, note()]).toEqual(['To Ana', 'What you typed before is back. Discard']);
  expect(document.activeElement).not.toBe(box()); // no keyboard over a page just opened
  api.postReply.mockResolvedValue({ ...replies[0], id: 3 });
  await press('Send');
  expect(api.postReply).toHaveBeenCalledWith(1, 5, expect.stringContaining('To Ana'), { parentId: 1, file: undefined });
  expect([box().value, note()]).toEqual(['', null]);
  await back();
  await go('/topic/5');
  expect([box().value, note()]).toEqual(['', null]);
});

it('choosing a reply to answer, without typing, keeps nothing', async () => {
  await go('/topic/5');
  await press('Reply to Ana');
  await back();
  await go('/topic/5');
  expect(note()).toBeNull();
  expect(host.textContent).not.toContain('Reply to everyone instead');
});

it('a reply written with formatting comes back for the same reply only', async () => {
  await go('/topic/5');
  await press('Reply to Ana');
  await press('Write with formatting');
  await type(editor()!, '<p>To Ana</p>');
  await back();
  await go('/topic/5');
  await press('Write with formatting');
  expect(editor()!.value).toBe('');
  await press('Cancel');
  await press('Reply to Ana');
  await type(box(), 'Another');
  await press('Write with formatting');
  expect(editor()!.value).toBe('<p>To Ana</p>');
  expect(note()).toBe('What you typed before is back, in place of what is in the box now. Discard');
});
