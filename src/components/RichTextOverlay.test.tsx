import { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RichTextOverlay } from './RichTextOverlay';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('../context/AuthContext', () => ({ useApi: () => ({ uploadEditorFile: vi.fn() }), useAuth: () => ({ baseUrl: 'https://school.test', user: { id: 5 } }) }));
// The real editor (Tiptap) has its own tests; a plain box that holds HTML stands in for it.
vi.mock('./RichTextEditor', () => ({
  RichTextEditor: ({ value, onChange, onReady }: { value: string; onChange: (html: string) => void; onReady?: (html: string) => void }) => {
    useEffect(() => void onReady?.(`${value}<!-- own -->`), []);
    return <textarea data-testid="editor" defaultValue={value} onChange={(e) => onChange(e.target.value)} />;
  },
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

  describe('closing it', () => {
    const type = (value: string) =>
      act(async () => {
        const box = document.querySelector<HTMLTextAreaElement>('[data-testid=editor]')!;
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(box, value);
        box.dispatchEvent(new Event('input', { bubbles: true }));
      });
    const dialog = () => document.querySelector('[role=dialog]')!;
    const ways = {
      Escape: () => dialog().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })),
      Close: () => document.querySelector<HTMLButtonElement>('button[aria-label=Close]')!.click(),
      Cancel: () => button('Cancel').click(),
      outside: () => dialog().dispatchEvent(new MouseEvent('mousedown', { bubbles: true })),
    };
    const close = (way: keyof typeof ways) => act(async () => void ways[way]());
    const onClose = vi.fn();
    const confirm = vi.fn();
    const open = async (props: { headerChanged?: boolean; onSave?: () => Promise<void> } = {}) => {
      await act(async () => root.render(<RichTextOverlay title="Reply" initial="<p>Hi</p>" ariaLabel="Reply" saveLabel="Send" onSave={vi.fn()} onClose={onClose} {...props} />));
      await settle();
    };
    beforeEach(() => {
      onClose.mockReset();
      vi.stubGlobal('confirm', confirm.mockReset().mockReturnValue(false));
    });
    afterEach(() => vi.unstubAllGlobals());

    it.each(['Escape', 'Close', 'Cancel'] as const)('%s asks before what was typed is lost', async (way) => {
      await open();
      await type('<p>Hi there</p>');
      await close(way);
      expect(confirm).toHaveBeenCalledWith('Discard what you typed?');
      expect(onClose).not.toHaveBeenCalled();
      expect(document.querySelector<HTMLTextAreaElement>('[data-testid=editor]')!.value).toBe('<p>Hi there</p>');
      confirm.mockReturnValue(true);
      await close(way);
      expect(onClose).toHaveBeenCalledOnce();
    });

    it('a click outside does nothing once something is typed, a title too', async () => {
      await open({ headerChanged: true });
      await close('outside');
      await open();
      await type('<p>Hi there</p>');
      await close('outside');
      expect(confirm).not.toHaveBeenCalled();
      expect(onClose).not.toHaveBeenCalled();
      await open({ headerChanged: true });
      await close('Escape');
      expect(confirm).toHaveBeenCalledOnce();
    });

    it.each(['Escape', 'Close', 'Cancel', 'outside'] as const)('%s closes at once when nothing changed', async (way) => {
      await open();
      await type('<p>Hi there</p>');
      await type('<p>Hi</p><!-- own -->'); // undone: the editor's own writing of what it opened with
      await close(way);
      expect(confirm).not.toHaveBeenCalled();
      expect(onClose).toHaveBeenCalledOnce();
    });

    it('does not ask after a save, and still asks after one that failed', async () => {
      const onSave = vi.fn(async () => {
        throw new Error('Canvas said no');
      });
      await open({ onSave });
      await type('<p>Hi there</p>');
      await act(async () => button('Send').click());
      await close('Escape');
      expect(confirm).toHaveBeenCalledOnce();
      await open({ onSave: async () => act(() => root.render(null)) }); // as its users do: gone once saved
      await act(async () => button('Send').click());
      expect(document.querySelector('[role=dialog]')).toBeNull();
      expect(confirm).toHaveBeenCalledOnce();
    });
  });

  it('cannot save while something else is missing (a title)', async () => {
    await act(async () => root.render(<RichTextOverlay title="New" initial="<p>Hi</p>" ariaLabel="New" saveLabel="Start" canSave={false} onSave={vi.fn()} onClose={() => {}} />));
    await settle();
    expect(button('Start').disabled).toBe(true);
  });
});
