import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FilePageContext } from '../context/FilePageContext';
import { Sheet } from './Sheet';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const onClose = vi.fn();
let root: ReturnType<typeof createRoot>;
const render = (file: { url: string; name: string } | null) =>
  act(async () => root.render(<FilePageContext.Provider value={file && { file, close: vi.fn() }}><Sheet title="New event" onClose={onClose}><form><input /></form></Sheet></FilePageContext.Provider>));
beforeEach(async () => {
  onClose.mockReset();
  root = createRoot(document.createElement('div'));
  await render(null);
});
afterEach(() => act(() => root.unmount()));
const back = () => act(async () => void window.dispatchEvent(new PopStateEvent('popstate')));

it('closes when Back stays within the page', async () => {
  await back();
  expect(onClose).toHaveBeenCalledOnce();
});

it('stays open, with the text, once something is typed in it', async () => {
  await act(async () => void document.querySelector('input')!.dispatchEvent(new InputEvent('input', { bubbles: true })));
  await back();
  expect(onClose).not.toHaveBeenCalled();
});

it('is there again when Back closes a file opened from it', async () => {
  await render({ url: '/files/1', name: 'a.pdf' });
  await back();
  expect(onClose).not.toHaveBeenCalled();
  await render(null);
  await back();
  expect(onClose).toHaveBeenCalledOnce();
});
