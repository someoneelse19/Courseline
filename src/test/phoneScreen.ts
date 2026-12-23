import { act } from 'react';
import { vi } from 'vitest';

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
