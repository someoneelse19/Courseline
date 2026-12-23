import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Composer } from './Composer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const box = (onSend: () => void) => <Composer text="Hello" onText={() => {}} sending={false} error={null} onSend={onSend} label="Message" />;
const key = (shiftKey = false) => new KeyboardEvent('keydown', { key: 'Enter', shiftKey, bubbles: true, cancelable: true });

describe('Composer without a form around it (a conversation: iOS may then leave out its bar above the keyboard)', () => {
  it('sends on Enter, keeps Shift+Enter for a new line, and sends from the Send button', async () => {
    const onSend = vi.fn();
    await act(async () => root.render(box(onSend)));
    const area = host.querySelector('textarea')!;
    const shifted = key(true);
    await act(async () => void area.dispatchEvent(shifted));
    expect(onSend).not.toHaveBeenCalled();
    expect(shifted.defaultPrevented).toBe(false); // the new line is typed
    await act(async () => void area.dispatchEvent(key()));
    expect(onSend).toHaveBeenCalledTimes(1);
    const send = [...host.querySelectorAll('button')].find((b) => b.textContent?.includes('Send'))!;
    await act(async () => send.click());
    expect(onSend).toHaveBeenCalledTimes(2);
  });
  it('is still found by a screen reader: the box by its name, Send as a button', async () => {
    await act(async () => root.render(box(vi.fn())));
    expect(host.querySelector('textarea')!.getAttribute('aria-label')).toBe('Message');
    const send = [...host.querySelectorAll('button')].find((b) => b.textContent?.includes('Send'))!;
    expect(send.tagName).toBe('BUTTON');
    expect(send.textContent).toContain('Send');
  });
});

describe('Composer inside a form', () => {
  it('leaves the Send button to submit the form, so a message is sent once', async () => {
    const onSend = vi.fn();
    const onSubmit = vi.fn((e: { preventDefault: () => void }) => e.preventDefault());
    await act(async () => root.render(<form onSubmit={onSubmit}>{box(onSend)}</form>));
    const send = [...host.querySelectorAll('button')].find((b) => b.textContent?.includes('Send'))!;
    await act(async () => send.click());
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSend).not.toHaveBeenCalled();
  });
});
