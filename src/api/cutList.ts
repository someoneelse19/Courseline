// A list read only in part: what Canvas had more of. Plain arrays everywhere, with a flag on the side.

/**
 * A list Canvas had more of than was read: getAll's page limit, or a list read one page at a time. The flag is
 * not enumerable, so it never shows up in a copy or a comparison; a transformed copy (map, filter) loses it, so
 * carry it over with `withMore`.
 */
export type CutList<T> = T[] & { readonly more?: true };

/** `list`, marked as having more on Canvas's side when `more`. */
export function withMore<T>(list: T[], more: boolean): CutList<T> {
  if (more) Object.defineProperty(list, 'more', { value: true, enumerable: false, configurable: true });
  return list;
}

/** Did Canvas have more of this list than was read? */
export const isCut = (list: unknown): boolean => Array.isArray(list) && (list as CutList<unknown>).more === true;
