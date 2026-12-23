import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it } from 'vitest';
import { AuthProvider } from '../context/AuthContext';
import { PersonAvatar } from './PersonAvatar';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLElement;
afterEach(() => host.remove());
const show = async (avatar_url?: string) => {
  host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => root.render(<AuthProvider><PersonAvatar person={{ name: 'Marta Díaz', avatar_url }} /></AuthProvider>));
  return root;
};

it("shows initials for Canvas's placeholder, and a photo until it fails to load, then initials", async () => {
  const a = await show('https://school.test/images/messages/avatar-50.png');
  expect(host.querySelector('img')).toBeNull();
  expect(host.textContent).toBe('MD');
  act(() => a.unmount());

  const b = await show('https://school.test/images/thumbnails/7/AbC');
  const img = host.querySelector('img')!;
  expect(img.getAttribute('src')).toBe('https://school.test/images/thumbnails/7/AbC');
  expect(img.className).toContain('object-cover');
  await act(async () => void img.dispatchEvent(new Event('error')));
  expect(host.querySelector('img')).toBeNull();
  expect(host.textContent).toBe('MD');
  act(() => b.unmount());
});
