import { useSyncExternalStore } from 'react';

/** Narrower than Tailwind's `md`: where the sidebar becomes a drawer. */
const PHONE = '(max-width: 47.99rem)';

const query = () => (typeof window.matchMedia === 'function' ? window.matchMedia(PHONE) : null);
const subscribe = (changed: () => void) => {
  const media = query();
  media?.addEventListener?.('change', changed);
  return () => media?.removeEventListener?.('change', changed);
};
const read = () => query()?.matches ?? false;

/**
 * True on a phone-size screen. For what a phone does differently (a link instead of a row that opens in place, another
 * order of cards); where only the look differs, use Tailwind's `md:` classes.
 */
export const usePhone = (): boolean => useSyncExternalStore(subscribe, read, () => false);
