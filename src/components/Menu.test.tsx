// @vitest-environment jsdom
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Menu } from './Menu';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLElement;
let root: Root;
const outside = vi.fn();
const picked = vi.fn();

function Demo({ checked }: { checked?: string }) {
  const [from, setFrom] = useState<HTMLElement | null>(null);
  return (
    <div onClick={outside} onKeyDown={outside}>
      <button id="more" onClick={(e) => (e.stopPropagation(), setFrom(e.currentTarget))} />
      {from && <Menu at={from} label="More" items={['Edit', 'Delete'].map((label) => ({ label, checked: checked === undefined ? undefined : checked === label, onClick: () => picked(label) }))} onClose={() => setFrom(null)} />}
    </div>
  );
}
const menu = () => document.querySelector<HTMLElement>('[role="menu"]');
const more = () => document.getElementById('more')!;
const press = (key: string) => act(async () => void document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })));
const show = async (checked?: string) => {
  await act(async () => root.render(<Demo checked={checked} />));
  await act(async () => more().click());
};

beforeEach(() => {
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  vi.clearAllMocks();
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

describe('Menu', () => {
  it('takes the focus, moves with the arrows, and gives the focus back once one is picked', async () => {
    await show();
    expect(document.activeElement!.textContent).toBe('Edit');
    await press('ArrowDown');
    expect(document.activeElement!.textContent).toBe('Delete');
    await press('ArrowDown');
    expect(document.activeElement!.textContent).toBe('Edit');
    await act(async () => (document.activeElement as HTMLElement).click());
    expect(picked).toHaveBeenCalledWith('Edit');
    expect([menu(), document.activeElement]).toEqual([null, more()]);
  });

  it('closes on Escape, Tab and a tap outside, which reach nothing else', async () => {
    await show();
    await press('Escape');
    expect([menu(), document.activeElement]).toEqual([null, more()]);
    await act(async () => more().click());
    await press('Tab');
    expect(menu()).toBeNull();
    await act(async () => more().click());
    await act(async () => menu()!.parentElement!.parentElement!.click());
    expect(menu()).toBeNull();
    expect(outside).not.toHaveBeenCalled();
    expect(picked).not.toHaveBeenCalled();
  });

  it('closes when the student goes back, also within a page', async () => {
    await show();
    await act(async () => void window.dispatchEvent(new PopStateEvent('popstate')));
    expect(menu()).toBeNull();
    expect(picked).not.toHaveBeenCalled();
  });

  it('starts on the view in use', async () => {
    await show('Delete');
    expect([...menu()!.querySelectorAll('[role="menuitemradio"]')].map((i) => i.getAttribute('aria-checked'))).toEqual(['false', 'true']);
    expect(document.activeElement!.textContent).toBe('Delete');
  });
});
