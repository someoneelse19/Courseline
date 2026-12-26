import { useCallback, useSyncExternalStore } from 'react';

const PHONE = '(max-width: 47.99rem)';
const ONE_PANE = '(max-width: 59.99rem)';

const media = (query: string) => (typeof window.matchMedia === 'function' ? window.matchMedia(query) : null);

/** Whether the window fits this media query, now and as it changes. */
export function useMedia(query: string): boolean {
  const subscribe = useCallback(
    (changed: () => void) => {
      const m = media(query);
      m?.addEventListener?.('change', changed);
      return () => m?.removeEventListener?.('change', changed);
    },
    [query],
  );
  return useSyncExternalStore(subscribe, () => media(query)?.matches ?? false, () => false);
}

/**
 * True on a phone-size screen: narrower than Tailwind's `md`, where the sidebar becomes a drawer. For what a phone does
 * differently (a link instead of a row that opens in place, another order of cards); where only the look differs, use
 * Tailwind's `md:` classes.
 */
export const usePhone = (): boolean => useMedia(PHONE);

/** True on the narrowest phones (320 to 360 px): for words that need a shorter form there. */
export const useSmallPhone = (): boolean => useMedia('(max-width: 23.43rem)');

/**
 * True where Messages shows the list or a conversation, not both: a phone, and an upright tablet. Narrower than `panes:`
 * (index.css), which is for what only looks different.
 */
export const useOnePane = (): boolean => useMedia(ONE_PANE);
