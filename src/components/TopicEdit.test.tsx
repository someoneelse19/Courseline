// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DiscussionTopic, TopicContext } from '../api/types';
import { TopicEdit } from './TopicEdit';
import { answer } from '../test/question';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const api = { updateDiscussion: vi.fn(), deleteDiscussion: vi.fn() };
vi.mock('../context/AuthContext', () => ({ useApi: () => api }));
const refreshMatching = vi.fn();
vi.mock('../context/DataContext', () => ({ useQueryStore: () => ({ refreshMatching }) }));
vi.mock('./RichTextOverlay', () => ({
  RichTextOverlay: ({ initial, header, headerChanged, canSave, onSave, saveLabel }: { initial: string; header: React.ReactNode; headerChanged: boolean; canSave: boolean; onSave: (html: string) => Promise<void>; saveLabel: string }) => (
    <div data-testid="editor" data-title-changed={headerChanged}>
      {header}
      <span>{initial}</span>
      <button type="button" disabled={!canSave} onClick={() => void onSave('<p>new text</p>').catch(() => {})}>
        {saveLabel}
      </button>
    </div>
  ),
}));

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
const onDeleted = vi.fn();
beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  api.updateDiscussion.mockReset().mockResolvedValue({});
  api.deleteDiscussion.mockReset().mockResolvedValue(undefined);
  refreshMatching.mockReset();
  onDeleted.mockReset();
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const topic = (permissions: DiscussionTopic['permissions']): DiscussionTopic => ({ id: 91, title: 'My question', message: '<p>old text</p>', permissions });
const show = (tp: DiscussionTopic, context: TopicContext = 7) => act(async () => root.render(<TopicEdit context={context} topic={tp} onDeleted={onDeleted} />));
const button = (label: string) => [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === label);
const click = (label: string) => act(async () => void button(label)!.click());
const typeTitle = (value: string) =>
  act(async () => {
    const input = host.querySelector<HTMLInputElement>('input[aria-label="Title"]')!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });

describe('TopicEdit', () => {
  it('shows nothing where Canvas lets the student change nothing', async () => {
    await show(topic({ reply: true }));
    expect(host.textContent).toBe('');
  });

  it('edits the title and text, then refreshes the lists and the topic', async () => {
    await show(topic({ update: true }));
    expect(button('Delete')).toBeUndefined();
    await click('Edit');
    expect(host.querySelector('[data-testid="editor"]')!.textContent).toContain('<p>old text</p>');
    const asks = () => host.querySelector<HTMLElement>('[data-testid="editor"]')!.dataset.titleChanged; // before it is closed
    expect(asks()).toBe('false');
    await typeTitle('  ');
    expect(asks()).toBe('true');
    expect(button('Save changes')!.disabled).toBe(true);
    await typeTitle('Better title ');
    await click('Save changes');
    expect(api.updateDiscussion).toHaveBeenCalledWith(7, 91, { title: 'Better title', message: '<p>new text</p>' });
    const refreshed = refreshMatching.mock.calls[0][0] as (key: string) => boolean;
    expect(['discussions:7', 'discussionTopic:7:91', 'pages:7'].filter(refreshed)).toEqual(['discussions:7', 'discussionTopic:7:91']);
    expect(host.querySelector('[data-testid="editor"]')).toBeNull();
  });

  it('deletes only after asking, then leaves the page', async () => {
    await show(topic({ delete: true }), { groupId: 34 });
    await click('Delete');
    expect(await answer('Cancel')).toContain('Delete “My question”? Its replies go too');
    expect(api.deleteDiscussion).not.toHaveBeenCalled();
    await click('Delete');
    await answer('Delete');
    expect(api.deleteDiscussion).toHaveBeenCalledWith({ groupId: 34 }, 91);
    const refreshed = refreshMatching.mock.calls[0][0] as (key: string) => boolean;
    expect(['groupDiscussions:34', 'discussionTopic:g34:91'].filter(refreshed)).toEqual(['groupDiscussions:34']);
    expect(onDeleted).toHaveBeenCalled();
  });

  it('keeps the topic and says why when Canvas refuses to delete it', async () => {
    api.deleteDiscussion.mockRejectedValue(new Error('Not allowed'));
    await show(topic({ delete: true }));
    await click('Delete');
    await answer('Delete');
    expect(host.querySelector('[role="alert"]')!.textContent).toBe('Not allowed');
    expect(onDeleted).not.toHaveBeenCalled();
    expect(button('Delete')!.disabled).toBe(false);
  });
});
