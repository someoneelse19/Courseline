import { useCallback, useSyncExternalStore } from 'react';

const PHONE = '(max-width: 47.99rem)';
const NARROW_THREAD = '(max-width: 67.49rem)';
const ONE_PANE = '(max-width: 50.61rem)';
const NARROW_LIST = '(min-width: 50.625rem) and (max-width: 59.99rem)';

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
 * True where an open conversation in Messages has little room: under 1080 px, on a phone, a tablet or in a narrow window.
 * From there its name keeps 200 px beside six buttons of the size they have on a touch screen.
 */
export const useNarrowThread = (): boolean => useMedia(NARROW_THREAD);

/** True where Messages' list is narrow, beside a conversation on an upright tablet: `panes:max-roomy:` (index.css). */
export const useNarrowList = (): boolean => useMedia(NARROW_LIST);

/** True where Messages shows the list or a conversation, not both: under 810 px, `max-panes:` (index.css). */
export const useOnePane = (): boolean => useMedia(ONE_PANE);
