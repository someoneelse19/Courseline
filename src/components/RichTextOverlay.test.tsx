import { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RichTextOverlay } from './RichTextOverlay';
import { answer, question } from '../test/question';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('../context/AuthContext', () => ({ useApi: () => ({ uploadEditorFile: vi.fn() }), useAuth: () => ({ baseUrl: 'https://school.test', user: { id: 5 } }) }));
// The real editor (Tiptap) has its own tests; a plain box that holds HTML stands in for it.
vi.mock('./RichTextEditor', () => ({
  RichTextEditor: ({ value, onChange, onReady, onSend }: { value: string; onSend?: () => void; onChange: (html: string) => void; onReady?: (html: string) => void }) => {
    useEffect(() => void onReady?.(`${value}<!-- own -->`), []);
    return <textarea data-testid="editor" defaultValue={value} onChange={(e) => onChange(e.target.value)} onDoubleClick={onSend} />;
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
    await act(async () => root.render(<RichTextOverlay keepAs="reply 1" title="Edit your reply" initial={reply} ariaLabel="Edit" saveLabel="Save" onSave={onSave} onClose={() => {}} />));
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
    await act(async () => root.render(<RichTextOverlay keepAs="reply 1" title="Reply" initial="<p>Hi</p>" ariaLabel="Reply" saveLabel="Send" onSave={onSave} onClose={() => {}} />));
    await settle();
    await act(async () => button('Send').click());
    expect(document.body.textContent).toContain('Canvas said no');
    expect(document.querySelector<HTMLTextAreaElement>('[data-testid=editor]')!.value).toBe('<p>Hi</p>');
  });

  describe('closing it', () => {
    const write = (box: HTMLInputElement | HTMLTextAreaElement, value: string) =>
      act(async () => {
        Object.getOwnPropertyDescriptor(Object.getPrototypeOf(box), 'value')!.set!.call(box, value);
        box.dispatchEvent(new Event('input', { bubbles: true }));
      });
    const type = (value: string) => write(document.querySelector<HTMLTextAreaElement>('[data-testid=editor]')!, value);
    const dialog = () => document.querySelector('[role=dialog]')!;
    const ways = {
      Escape: () => dialog().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })),
      Close: () => document.querySelector<HTMLButtonElement>('button[aria-label=Close]')!.click(),
      Cancel: () => button('Cancel').click(),
      outside: () => dialog().dispatchEvent(new MouseEvent('mousedown', { bubbles: true })),
    };
    const close = (way: keyof typeof ways) => act(async () => void ways[way]());
    const onClose = vi.fn();
    const open = async (props: { heading?: string; onSave?: () => Promise<void> } = {}) => {
      await act(async () => root.render(<RichTextOverlay keepAs="reply 1" title="Reply" initial="<p>Hi</p>" ariaLabel="Reply" saveLabel="Send" onSave={vi.fn()} onClose={onClose} {...props} />));
      await settle();
    };
    beforeEach(() => void onClose.mockReset());

    it.each(['Escape', 'Close', 'Cancel'] as const)('%s asks before what was typed is lost', async (way) => {
      await open();
      await type('<p>Hi there</p>');
      await close(way);
      expect(question()).toBe('Discard what you typed?');
      await close('Escape'); // the question only
      expect(question()).toBeNull();
      expect(onClose).not.toHaveBeenCalled();
      expect(document.querySelector<HTMLTextAreaElement>('[data-testid=editor]')!.value).toBe('<p>Hi there</p>');
      await close(way);
      await answer('Discard');
      expect(onClose).toHaveBeenCalledOnce();
    });

    it('a click outside does nothing once something is typed, a title too', async () => {
      await open({ heading: 'Old' });
      await write(document.querySelector<HTMLInputElement>('input[aria-label=Title]')!, 'New');
      await close('outside');
      expect(onClose).not.toHaveBeenCalled();
      await close('Escape');
      await answer('Keep working');
      await type('<p>Hi there</p>');
      await close('outside');
      expect(question()).toBeNull();
      expect(onClose).not.toHaveBeenCalled();
    });

    it.each(['Escape', 'Close', 'Cancel', 'outside'] as const)('%s closes at once when nothing changed', async (way) => {
      await open();
      await type('<p>Hi there</p>');
      await type('<p>Hi</p><!-- own -->'); // undone: the editor's own writing of what it opened with
      await close(way);
      expect(question()).toBeNull();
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
      await answer('Keep working');
      await open({ onSave: async () => act(() => root.render(null)) }); // as its users do: gone once saved
      await act(async () => button('Send').click());
      expect(document.querySelector('[role=dialog]')).toBeNull();
      expect(question()).toBeNull();
    });
  });

  it('lets the editor send only where its button sends to people, and only when the button could be pressed', async () => {
    const onSave = vi.fn(async () => {});
    const show = async (props: { sends?: boolean; canSave?: boolean }) => {
      await act(async () => root.render(<RichTextOverlay keepAs="reply 1" title="Reply" initial="<p>Hi</p>" ariaLabel="Reply" saveLabel="Send" onSave={onSave} onClose={() => {}} {...props} />));
      await settle();
    };
    const send = () => act(async () => void document.querySelector('[data-testid=editor]')!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
    await show({});
    await send();
    expect(button('Send').title).toBe('');
    await show({ sends: true, canSave: false });
    await send();
    expect(onSave).not.toHaveBeenCalled();
    await show({ sends: true });
    expect(button('Send').title).toBe('Send (Shift+Enter)');
    await send();
    expect(onSave).toHaveBeenCalledOnce();
  });

  it('does not ask, nor close, while it is being sent; asks again once that failed', async () => {
    let fail = (_: Error) => {};
    const onClose = vi.fn();
    await act(async () => root.render(<RichTextOverlay keepAs="reply 1" title="Reply" initial="<p>Hi</p>" ariaLabel="Reply" saveLabel="Send" sends onSave={() => new Promise((_, no) => (fail = no))} onClose={onClose} />));
    await settle();
    const box = document.querySelector<HTMLTextAreaElement>('[data-testid=editor]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(box, '<p>Hi there</p>');
      box.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const escape = () => act(async () => void document.querySelector('[role=dialog]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    await act(async () => button('Send').click());
    await escape();
    await act(async () => document.querySelector<HTMLButtonElement>('button[aria-label=Close]')!.click());
    expect(question()).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => fail(new Error('Canvas said no')));
    await escape();
    expect(question()).toBe('Discard what you typed?');
    await answer('Keep working');
  });

  it('after sending, has the focus back when it failed, and gives it to the box that stays when it went', async () => {
    const stays = host.parentElement!.appendChild(document.createElement('textarea'));
    let end: { sent: () => void; failed: (e: Error) => void } | undefined;
    const onSave = () => new Promise<void>((sent, failed) => (end = { sent: () => (act(() => root.render(null)), sent()), failed }));
    await act(async () => root.render(<RichTextOverlay keepAs="reply 1" title="Reply" initial="<p>Hi</p>" ariaLabel="Reply" saveLabel="Send" sends boxAfter={() => stays} onSave={onSave} onClose={() => {}} />));
    await settle();
    const editor = document.querySelector<HTMLTextAreaElement>('[data-testid=editor]')!;
    const send = () => act(async () => (editor.focus(), void editor.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })), editor.blur())); // as `inert` does in a browser
    await send();
    await act(async () => end!.failed(new Error('no')));
    expect(document.activeElement).toBe(editor);
    await send();
    await act(async () => end!.sent());
    expect(document.activeElement).toBe(stays);
    stays.remove();
  });

  it('cannot save while something else is missing (a title)', async () => {
    await act(async () => root.render(<RichTextOverlay keepAs="reply 1" title="New" initial="<p>Hi</p>" ariaLabel="New" saveLabel="Start" canSave={false} onSave={vi.fn()} onClose={() => {}} />));
    await settle();
    expect(button('Start').disabled).toBe(true);
    await act(async () => root.render(<RichTextOverlay key="own" keepAs="new" title="New" initial="<p>Hi</p>" heading=" " ariaLabel="New" saveLabel="Start" onSave={vi.fn()} onClose={() => {}} />));
    await settle();
    expect(button('Start').disabled).toBe(true);
  });
});
