import { useCallback, useSyncExternalStore } from 'react';

/** Narrower than Tailwind's `md`: where the sidebar becomes a drawer. */
const PHONE = '(max-width: 47.99rem)';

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
 * True on a phone-size screen. For what a phone does differently (a link instead of a row that opens in place, another
 * order of cards); where only the look differs, use Tailwind's `md:` classes.
 */
export const usePhone = (): boolean => useMedia(PHONE);
