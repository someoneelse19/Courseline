import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pressShiftEnter } from '../test/keys';
import { Composer } from './Composer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
let answer: { sent: () => void; failed: () => void };

/** As its users send: the text goes once Canvas has it, and stays with an error when it does not. */
function Page() {
  const [text, setText] = useState('Hi');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = async () => {
    setSending(true);
    try {
      await new Promise<void>((sent, failed) => (answer = { sent, failed: () => failed(new Error('Canvas said no')) }));
      setText('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSending(false);
    }
  };
  return (
    <>
      <form onSubmit={(e) => (e.preventDefault(), void send())}>
        <Composer text={text} onText={setText} sending={sending} error={error} onSend={() => void send()} label="Message" />
      </form>
      <input aria-label="Search" />
      <p>Elsewhere</p>
    </>
  );
}
const box = () => host.querySelector('textarea')!;
/** A browser takes the focus from what gets disabled; jsdom leaves it there, and does not let it be blurred either. */
const loseFocus = () => {
  const other = host.querySelector('form')!.appendChild(document.createElement('input'));
  other.focus();
  other.remove();
  expect(document.activeElement).toBe(document.body);
};
const byKey = async () => {
  await act(async () => (box().focus(), void pressShiftEnter(box())));
  loseFocus();
};
const byButton = async () => {
  await act(async () => host.querySelector<HTMLButtonElement>('button[type=submit]')!.click());
  loseFocus();
};
const sent = () => act(async () => answer.sent());
const touchScreen = () => vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(pointer: coarse)' }));

beforeEach(async () => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(<Page />));
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

describe('the focus after sending', () => {
  it.each([['Shift+Enter', byKey], ['the button', byButton]])('is in the empty box again, sent with %s', async (_, send) => {
    await send();
    expect(box().disabled).toBe(true);
    await sent();
    expect(box().value).toBe('');
    expect(document.activeElement).toBe(box());
  });

  it('is in the box again when it failed, with the text', async () => {
    await byKey();
    await act(async () => answer.failed());
    expect(host.textContent).toContain('Canvas said no');
    expect(box().value).toBe('Hi');
    expect(document.activeElement).toBe(box());
  });

  it('stays in another field the person went to', async () => {
    await byKey();
    const search = host.querySelector('input')!;
    await act(async () => search.focus());
    await sent();
    expect(document.activeElement).toBe(search);
  });

  it('is not taken after a press elsewhere, or on another page', async () => {
    await byKey();
    await act(async () => void host.querySelector('p')!.dispatchEvent(new Event('pointerdown', { bubbles: true })));
    await sent();
    expect(document.activeElement).not.toBe(box());

    await act(async () => root.render(<Page key="again" />));
    await byKey();
    window.history.replaceState(null, '', '/messages/502');
    await sent();
    expect(document.activeElement).not.toBe(box());
  });

  it('on a touch screen comes back after Shift+Enter, not after a tap on Send, which could open the keyboard', async () => {
    touchScreen();
    await byButton();
    await sent();
    expect(document.activeElement).not.toBe(box());

    await act(async () => root.render(<Page key="again" />));
    await byKey();
    await sent();
    expect(document.activeElement).toBe(box());
  });
});
