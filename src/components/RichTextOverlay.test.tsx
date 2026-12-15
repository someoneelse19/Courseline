import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RichTextOverlay } from './RichTextOverlay';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('../context/AuthContext', () => ({ useApi: () => ({ uploadEditorFile: vi.fn() }), useAuth: () => ({ baseUrl: 'https://school.test', user: { id: 5 } }) }));
// The real editor (Tiptap) has its own tests; a plain box that holds HTML stands in for it.
vi.mock('./RichTextEditor', () => ({
  RichTextEditor: ({ value, onChange }: { value: string; onChange: (html: string) => void }) => (
    <textarea data-testid="editor" defaultValue={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));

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
});

const button = (label: string) => [...document.querySelectorAll('button')].find((b) => b.textContent === label)!;
const settle = () => act(async () => new Promise((r) => setTimeout(r, 0)));

describe('RichTextOverlay', () => {
  it('edits a reply with its formatting, links, lists and equations kept (bug 11)', async () => {
    const reply = '<p>See <strong>this</strong> <a href="https://example.test">link</a></p><ul><li>one</li></ul><p><img class="equation_image" src="https://school.test/equation_images/x" alt="LaTeX: x"></p>';
    const onSave = vi.fn(async () => {});
    await act(async () => root.render(<RichTextOverlay title="Edit your reply" initial={reply} ariaLabel="Edit" saveLabel="Save" onSave={onSave} onClose={() => {}} />));
    await settle();
    const editor = document.querySelector<HTMLTextAreaElement>('[data-testid=editor]')!;
    expect(editor.value).toBe(reply); // the editor gets the reply as it is, not its plain text
    await act(async () => button('Save').click());
    const saved = (onSave.mock.calls[0] as unknown as [string])[0];
    expect(saved).toContain('<strong>this</strong>');
    expect(saved).toContain('href="https://example.test"');
    expect(saved).toContain('<li>one</li>');
    expect(saved).toContain('equation_image');
  });

  it('shows what went wrong and keeps the text', async () => {
    const onSave = vi.fn(async () => {
      throw new Error('Canvas said no');
    });
    await act(async () => root.render(<RichTextOverlay title="Reply" initial="<p>Hi</p>" ariaLabel="Reply" saveLabel="Send" onSave={onSave} onClose={() => {}} />));
    await settle();
    await act(async () => button('Send').click());
    expect(document.body.textContent).toContain('Canvas said no');
    expect(document.querySelector<HTMLTextAreaElement>('[data-testid=editor]')!.value).toBe('<p>Hi</p>');
  });

  it('cannot save while something else is missing (a title)', async () => {
    await act(async () => root.render(<RichTextOverlay title="New" initial="<p>Hi</p>" ariaLabel="New" saveLabel="Start" canSave={false} onSave={vi.fn()} onClose={() => {}} />));
    await settle();
    expect(button('Start').disabled).toBe(true);
  });
});
