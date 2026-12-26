import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FilePageContext } from '../context/FilePageContext';
import { Popover } from './Calendar';
import { Overlay, OverlayPanel } from './Overlay';
import { Select } from './Select';
import { Sheet } from './Sheet';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});
const render = (ui: React.ReactNode) => act(async () => root.render(ui));
const dialog = (name: string) => document.querySelector<HTMLElement>(`[role="dialog"][aria-label="${name}"]`);
const escape = (on: Element = document.activeElement ?? document.body) => act(async () => void on.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));

it('is drawn outside the page area, whose layers stay under the header and the sidebar', async () => {
  await render(
    <main className="isolate">
      <Overlay label="Card" onClose={() => {}}>
        text
      </Overlay>
    </main>,
  );
  expect(dialog('Card')!.closest('main')).toBeNull();
  expect(dialog('Card')!.parentElement).toBe(document.body);
});

it('takes the focus as it opens and gives it back as it closes, and leaves it to a field that asks for it', async () => {
  function Page({ field }: { field?: boolean }) {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button id="open" onClick={() => setOpen(true)}>
          Open
        </button>
        {open && (
          <Overlay label="Card" onClose={() => setOpen(false)}>
            {field && <input autoFocus id="field" />}
          </Overlay>
        )}
      </>
    );
  }
  for (const field of [false, true]) {
    await render(<Page key={String(field)} field={field} />);
    const button = document.querySelector<HTMLButtonElement>('#open')!;
    button.focus();
    await act(async () => button.click());
    expect(document.activeElement).toBe(field ? document.querySelector('#field') : dialog('Card'));
    await escape();
    expect(dialog('Card')).toBeNull();
    expect(document.activeElement).toBe(button);
  }
});

it('closes one layer per Escape, the top one first', async () => {
  const closed: string[] = [];
  function Page() {
    const [shown, setShown] = useState(['popover', 'card', 'sheet', 'file']);
    const close = (name: string) => () => {
      closed.push(name);
      setShown((s) => s.filter((x) => x !== name));
    };
    return (
      <>
        {shown.includes('popover') && (
          <Popover at={new DOMRect()} label="popover" onClose={close('popover')}>
            details
          </Popover>
        )}
        {shown.includes('card') && (
          <Overlay label="card" onClose={close('card')}>
            card
          </Overlay>
        )}
        {shown.includes('sheet') && (
          <Sheet title="sheet" onClose={close('sheet')}>
            sheet
          </Sheet>
        )}
        {shown.includes('file') && (
          <Overlay label="file" onClose={close('file')}>
            <Select label="Zoom" value={1} options={[{ value: 1, label: 'One' }]} onChange={() => {}} />
          </Overlay>
        )}
      </>
    );
  }
  await render(<Page />);
  // A list open in the top one goes before it.
  await act(async () => document.querySelector<HTMLButtonElement>('button[aria-label="Zoom"]')!.click());
  await escape();
  expect(document.querySelector('[role="listbox"]')).toBeNull();
  expect(closed).toEqual([]);
  // A press in a dialog over the popover is not one outside the popover.
  await act(async () => void dialog('file')!.querySelector('button')!.dispatchEvent(new Event('pointerdown', { bubbles: true })));
  expect(closed).toEqual([]);
  for (const n of [1, 2, 3, 4]) {
    await escape();
    expect(closed).toEqual(['file', 'sheet', 'card', 'popover'].slice(0, n));
  }
});

it('waits behind a file opened from it with its text kept, out of reach of Escape; one opened over a file is shown', async () => {
  const onClose = vi.fn();
  const file = { file: { url: '/f/1', name: 'a.pdf' }, close: () => {} };
  const page = (open: boolean, more = false) => (
    <FilePageContext.Provider value={open ? file : null}>
      <Overlay label="Card" onClose={onClose}>
        <OverlayPanel title="Card" onClose={onClose}>
          <textarea />
        </OverlayPanel>
      </Overlay>
      {more && (
        <Overlay label="Log out" onClose={() => {}}>
          Sure?
        </Overlay>
      )}
    </FilePageContext.Provider>
  );
  await render(page(false));
  document.querySelector('textarea')!.value = 'half a thought';
  await render(page(true));
  expect(dialog('Card')!.hidden).toBe(true);
  await escape(document.body);
  expect(onClose).not.toHaveBeenCalled();
  await render(page(true, true));
  expect(dialog('Log out')!.hidden).toBe(false);
  await render(page(false));
  expect(dialog('Card')!.hidden).toBe(false);
  expect(document.querySelector('textarea')!.value).toBe('half a thought');
  await escape();
  expect(onClose).toHaveBeenCalledOnce();
});

it('a popover stays inside the window when a tablet is turned, with its text and the focus', async () => {
  const size = (width: number, height: number) => {
    vi.stubGlobal('innerWidth', width);
    vi.stubGlobal('innerHeight', height);
  };
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(320);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(400);
  try {
    size(1180, 820);
    await render(
      <Popover at={new DOMRect(1100, 700, 36, 36)} label="New event" onClose={() => {}}>
        <input />
      </Popover>,
    );
    const box = dialog('New event')!;
    const input = box.querySelector('input')!;
    input.value = 'Study group';
    input.focus();
    const place = () => [parseFloat(box.style.left), parseFloat(box.style.top)];
    expect(place()).toEqual([1100 - 8 - 320, 820 - 400 - 8]);
    // Upright: the button was further right than the window now reaches.
    size(820, 1180);
    await act(async () => void window.dispatchEvent(new Event('resize')));
    expect(place()).toEqual([820 - 320 - 8, 700 - 12]);
    // Split view, then back.
    size(590, 820);
    await act(async () => void window.dispatchEvent(new Event('resize')));
    expect(place()).toEqual([590 - 320 - 8, 820 - 400 - 8]);
    size(1180, 820);
    await act(async () => void window.dispatchEvent(new Event('resize')));
    expect(place()).toEqual([1100 - 8 - 320, 820 - 400 - 8]);
    expect(input.value).toBe('Study group');
    expect(document.activeElement).toBe(input);
  } finally {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
});

it('a popover takes the focus once it can be seen, as a browser gives none to what is hidden, and gives it back', async () => {
  const at = { left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 } as DOMRect;
  const page = (open: boolean) => (
    <>
      <button id="open">Open</button>
      {open && (
        <Popover at={at} label="Event" onClose={() => {}}>
          text
        </Popover>
      )}
    </>
  );
  await render(page(false));
  const button = document.querySelector<HTMLButtonElement>('#open')!;
  button.focus();
  const seen: string[] = [];
  const focus = vi.spyOn(HTMLElement.prototype, 'focus').mockImplementation(function (this: HTMLElement) {
    seen.push(`${this.getAttribute('aria-label') ?? this.id} ${this.style.visibility || 'visible'}`);
  });
  await render(page(true));
  expect(seen).toEqual(['Event visible']);
  focus.mockRestore();
  dialog('Event')!.focus();
  await render(page(false));
  expect(document.activeElement).toBe(button);
});
