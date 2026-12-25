import { useSyncExternalStore } from 'react';

/** A hook that says whether the window matches a media query, and follows it. False where there is no `matchMedia`. */
function mediaHook(asked: string): () => boolean {
  const query = () => (typeof window.matchMedia === 'function' ? window.matchMedia(asked) : null);
  const subscribe = (changed: () => void) => {
    const media = query();
    media?.addEventListener?.('change', changed);
    return () => media?.removeEventListener?.('change', changed);
  };
  const read = () => query()?.matches ?? false;
  return () => useSyncExternalStore(subscribe, read, () => false);
}

/**
 * True on a phone-size screen: narrower than Tailwind's `md`, where the sidebar becomes a drawer. For what a phone does
 * differently (a link instead of a row that opens in place, another order of cards); where only the look differs, use
 * Tailwind's `md:` classes.
 */
export const usePhone = mediaHook('(max-width: 47.99rem)');

/**
 * True where Messages shows the list or a conversation, not both: a phone, and an upright tablet. Narrower than `panes:`
 * (index.css), which is for what only looks different.
 */
export const useOnePane = mediaHook('(max-width: 59.99rem)');
