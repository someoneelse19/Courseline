// Reading captured JSON, whose shape is not known until it is checked.
import type { CapturedRecord } from '../bridge';
import { normalizeInstant } from '../valueChecks';

export type Obj = Record<string, unknown>;
export const isObj = (v: unknown): v is Obj => v !== null && typeof v === 'object' && !Array.isArray(v);
export const asArray = (v: unknown): Obj[] => (Array.isArray(v) ? v.filter(isObj) : []);

/** Canvas's own pages return most ids as strings; the app's types use numbers. Converts `id` and `*_id` fields, deeply. */
export function normalizeIds<T>(value: T): T {
  if (Array.isArray(value)) return value.map(normalizeIds) as T;
  if (!isObj(value)) return value;
  const out: Obj = {};
  for (const [key, v] of Object.entries(value)) {
    const isIdKey = key === 'id' || key.endsWith('_id');
    out[key] = isIdKey && typeof v === 'string' && /^\d{1,15}$/.test(v) ? Number(v) : normalizeIds(v);
  }
  return out as T;
}

/** First defined value among the given keys (Canvas's REST uses snake_case, its GraphQL camelCase). */
export function pick(o: Obj, ...keys: string[]): unknown {
  for (const k of keys) if (o[k] !== undefined && o[k] !== null) return o[k];
  return undefined;
}

/**
 * Every object anywhere in the captured bodies that has this id (as `id` or `_id`), indexed once. A page opened by a
 * pull can bring the same item back in Canvas's newer GraphQL form, which has no reader of its own; looking it up by
 * id lets the screens use what is there without a reader per query.
 */
export function indexById(records: CapturedRecord[]): Map<string, Obj[]> {
  const index = new Map<string, Obj[]>();
  let budget = 400_000;
  const walk = (v: unknown, depth: number) => {
    if (budget-- < 0 || depth > 14 || v === null || typeof v !== 'object') return;
    if (Array.isArray(v)) {
      for (const x of v) walk(x, depth + 1);
      return;
    }
    const o = v as Obj;
    for (const key of ['id', '_id']) {
      const id = o[key];
      if ((typeof id === 'string' || typeof id === 'number') && String(id).length < 20) {
        const list = index.get(String(id)) ?? [];
        list.push(o);
        index.set(String(id), list);
      }
    }
    for (const x of Object.values(o)) walk(x, depth + 1);
  };
  for (const r of records) walk(r.body, 0);
  return index;
}

/** A date in UTC "Z" when it is one; anything else as it was (mail dates are only sorted, never dropped). */
export function utc<T>(v: T): T | string {
  const r = normalizeInstant(v);
  return r.ok && r.value !== null ? r.value : v;
}

/** Copy of `o` without the keys whose value is undefined, null or '' (so merging it never blanks a known field). */
export const defined = (o: Obj): Obj => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== ''));
