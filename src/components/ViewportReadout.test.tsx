import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { watchQuietFocus } from '../lib/quietFocus';
import { ViewportReadout } from './ViewportReadout';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

it('puts the focus coming and going on its timeline, for a recording of the keyboard', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  await act(async () => root.render(<ViewportReadout />));
  const field = document.body.appendChild(document.createElement('textarea'));
  await act(async () => field.focus());
  await act(async () => field.blur());
  expect(document.body.textContent).toMatch(/\d+ IN textarea \| \d+ OUT textarea/);
  act(() => root.unmount());
});

it('says which build this is, and when a box is hidden and shown', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  const stop = watchQuietFocus(true);
  const box = document.body.appendChild(document.createElement('div')).appendChild(document.createElement('textarea'));
  box.setAttribute('data-quiet-focus', '');
  const root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => root.render(<ViewportReadout />));
  expect(document.body.textContent).toContain('dev · browser');
  await act(async () => box.focus());
  await act(async () => box.blur());
  expect(document.body.textContent).toMatch(/\d+ HIDE.*\d+ SHOW/);
  act(() => root.unmount());
  stop();
});
