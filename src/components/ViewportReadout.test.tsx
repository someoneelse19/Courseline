import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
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

it('hides a marked box as it gets the focus only while it is open, and says which build this is', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  const box = document.body.appendChild(document.createElement('div')).appendChild(document.createElement('textarea'));
  box.setAttribute('data-quiet-focus', '');
  box.focus();
  expect(box.style.opacity).toBe('');
  box.blur();

  const root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => root.render(<ViewportReadout />));
  expect(document.body.textContent).toContain('dev · browser');
  await act(async () => box.focus());
  expect(box.style.opacity).toBe('0');
  await act(async () => box.blur());
  expect(box.style.opacity).toBe('');
  expect(document.body.textContent).toMatch(/\d+ HIDE.*\d+ SHOW/);

  await act(async () => box.focus());
  act(() => root.unmount());
  expect(box.style.opacity).toBe('');
  expect(document.querySelector('textarea[inert]')).toBeNull();
});
