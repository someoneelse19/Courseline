import { act } from 'react';
import { vi } from 'vitest';

/** Makes `matchMedia` answer for a window this many px wide (`min-width` and `max-width`, in rem); `resize()` changes it. */
export function stubWidth(px: number): { resize: (px: number) => Promise<void> } {
  let width = px;
  const listeners = new Set<() => void>();
  const fits = (query: string) =>
    [...query.matchAll(/\((min|max)-width: ([\d.]+)rem\)/g)].every(([, end, rem]) => (end === 'max' ? width <= Number(rem) * 16 : width >= Number(rem) * 16));
  vi.stubGlobal('matchMedia', (query: string) => ({
    get matches() {
      return /-width: [\d.]+rem/.test(query) && fits(query);
    },
    addEventListener: (_: string, l: () => void) => listeners.add(l),
    removeEventListener: (_: string, l: () => void) => listeners.delete(l),
  }));
  return {
    resize: (px) =>
      act(async () => {
        width = px;
        listeners.forEach((l) => l());
      }),
  };
}

/** Makes `matchMedia` say the screen is a phone's; `turn()` turns it sideways (wider than the phone layout) and back. */
export function stubPhone(): { turn: (sideways: boolean) => Promise<void> } {
  let narrow = true;
  const listeners = new Set<() => void>();
  vi.stubGlobal('matchMedia', (query: string) => ({
    get matches() {
      return query.includes('max-width') && narrow;
    },
    addEventListener: (_: string, l: () => void) => listeners.add(l),
    removeEventListener: (_: string, l: () => void) => listeners.delete(l),
  }));
  return {
    turn: (sideways) =>
      act(async () => {
        narrow = !sideways;
        listeners.forEach((l) => l());
      }),
  };
}
