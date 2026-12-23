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
