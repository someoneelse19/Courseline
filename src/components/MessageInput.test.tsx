import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mentionable } from '../lib/mentions';
import { pressShiftEnter } from '../test/keys';
import { stubPhone } from '../test/phoneScreen';
import { MessageInput } from './MessageInput';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const people: Mentionable[] = [{ id: 5, name: 'Ana Pérez' }, { id: 6, name: 'Andrés Gil' }];
const onSend = vi.fn();
const onTerm = vi.fn();
let host: HTMLElement;
let root: ReturnType<typeof createRoot>;

function Box() {
  const [text, setText] = useState('');
  const [picked, setPicked] = useState<Mentionable[]>([]);
  return (
    <>
      <MessageInput value={text} onChange={setText} onSend={onSend} disabled={false} label="Reply" mentions={{ onTerm, people, picked, onPick: (p) => setPicked([...picked, p]) }} />
      <output>{picked.map((p) => p.id).join(',')}</output>
    </>
  );
}
beforeEach(async () => {
  onSend.mockReset();
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(<Box />));
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});
const box = () => host.querySelector('textarea')!;
const type = (value: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(box(), value);
    box().setSelectionRange(value.length, value.length);
    box().dispatchEvent(new Event('input', { bubbles: true }));
  });
/** Whether the box is left to do with the key what a text box does (Enter: a new line). */
const key = async (k: string, init: KeyboardEventInit = {}) => {
  let free = true;
  await act(async () => void (free = box().dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init }))));
  return free;
};
const shiftEnter = () => act(async () => void pressShiftEnter(box()));
const options = () => [...host.querySelectorAll('[role=option]')].map((o) => o.textContent);

describe('MessageInput', () => {
  it('sends on Shift+Enter; Enter is a new line', async () => {
    await type('Hi');
    expect(await key('Enter')).toBe(true);
    expect(onSend).not.toHaveBeenCalled();
    await shiftEnter();
    expect(onSend).toHaveBeenCalledTimes(1);
  });

  it('is a new line when an iPhone says Shift by itself, before a capital', async () => {
    await type('Hi.');
    expect(await key('Enter', { shiftKey: true })).toBe(true);
    expect(onSend).not.toHaveBeenCalled();
    expect(box().getAttribute('enterkeyhint')).toBe('enter');
  });
});

describe('MessageInput with mentions', () => {
  it('lists people after an @; arrows and Enter pick one instead of sending', async () => {
    await type('Thanks @an');
    expect(onTerm).toHaveBeenLastCalledWith('an');
    expect(options()).toEqual(['Ana Pérez', 'Andrés Gil']);
    await key('ArrowDown');
    expect(host.querySelector('[aria-selected=true]')!.textContent).toBe('Andrés Gil');
    await key('Enter');
    expect(onSend).not.toHaveBeenCalled();
    expect(box().value).toBe('Thanks @Andrés Gil ');
    expect(host.querySelector('output')!.textContent).toBe('6');
    expect(options()).toEqual([]);
    expect(await key('Enter')).toBe(true);
    expect(onSend).not.toHaveBeenCalled();
    await shiftEnter();
    expect(onSend).toHaveBeenCalledTimes(1);
  });

  it('closes on Escape, and Shift+Enter then sends', async () => {
    await type('@an');
    await key('Escape');
    expect(options()).toEqual([]);
    expect(await key('Enter')).toBe(true);
    expect(onSend).not.toHaveBeenCalled();
    await shiftEnter();
    expect(onSend).toHaveBeenCalledTimes(1);
  });
});

describe('the empty box on the narrowest phones', () => {
  afterEach(() => vi.unstubAllGlobals());
  const show = () =>
    act(async () => root.render(<MessageInput key="short" value="" onChange={() => {}} onSend={onSend} disabled={false} label="Reply to your teacher" hint="Reply…" />));

  it('shows the shorter words, and keeps its full name', async () => {
    stubPhone();
    await show();
    expect(box().placeholder).toBe('Reply…');
    expect(box().getAttribute('aria-label')).toBe('Reply to your teacher');
  });

  it('shows the full words elsewhere', async () => {
    await show();
    expect(box().placeholder).toBe('Reply to your teacher');
  });
});
