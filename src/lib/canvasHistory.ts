// Canvas's history (GET /users/self/history), kept in this browser and brought up to date a page at a time.
//
// QUIRK: Canvas pages through every page view and only then drops the ones that are not history (visits through the
// API, so everything Courseline asks), so most pages come back empty and the history sits hundreds of pages deep:
// at about a day per 25 pages, Canvas's three weeks are some 500 pages. Each `next` link carries a bookmark with the
// time of the last page view it covered (`bookmarkTime`), which tells how far back a page reached.
//
// So the first sync reads back three weeks once (saving after every page, so a closed tab carries on where it
// stopped), and every later one reads only what is new: from the top until it reaches the time the last one began.

import type { HistoryEntry } from '../api/types';

/** Canvas keeps three weeks of history. */
export const HISTORY_KEEP_MS = 21 * 86_400_000;

export interface HistoryRecord {
  /** What has been read, newest first, each visit once. */
  entries: HistoryEntry[];
  /** Everything from here back to `reached` has been read (when the last finished sync began; ISO). */
  newest: string | null;
  /** How far back the record goes (the time of the last page view read; ISO), null before the first page. */
  reached: string | null;
  /** Where the read back in time goes on; null once it has reached three weeks or Canvas's end. */
  resume: string | null;
}

export const EMPTY_RECORD: HistoryRecord = { entries: [], newest: null, reached: null, resume: null };

/**
 * The time a `next` link's bookmark carries (`page=bookmark:<base64 of [time, id]>`), as an ISO string, or null when
 * there is none (no next page, or a page number instead of a bookmark).
 */
export function bookmarkTime(next: string | null): string | null {
  if (!next) return null;
  try {
    const page = new URL(next, 'https://x.invalid').searchParams.get('page');
    if (!page?.startsWith('bookmark:')) return null;
    const raw = atob(page.slice('bookmark:'.length).replace(/-/g, '+').replace(/_/g, '/'));
    const [time] = JSON.parse(raw) as unknown[];
    return typeof time === 'string' && !Number.isNaN(Date.parse(time)) ? new Date(time).toISOString() : null;
  } catch {
    return null;
  }
}

const visitKey = (e: HistoryEntry) => `${e.visited_at}|${e.visited_url}`;

/** `entries` added to a record's, newest first, each visit once, and none older than three weeks before `now`. */
export function mergeEntries(old: readonly HistoryEntry[], added: readonly HistoryEntry[], now: number): HistoryEntry[] {
  const since = now - HISTORY_KEEP_MS;
  const seen = new Set<string>();
  return [...added, ...old]
    .filter((e) => Date.parse(e.visited_at) >= since && !seen.has(visitKey(e)) && (seen.add(visitKey(e)), true))
    .sort((a, b) => b.visited_at.localeCompare(a.visited_at));
}

/** Whether a page whose next bookmark reached `time` is far enough back: older than three weeks before `now`. */
export const pastKeep = (time: string | null, now: number) => time !== null && Date.parse(time) < now - HISTORY_KEEP_MS;

const keyOf = (owner: string) => `courseline.canvasHistory.${owner}`;

/** The saved record of an account (owner: draftOwner), its entries older than three weeks left out. */
export function loadRecord(owner: string, now = Date.now(), storage: Storage = localStorage): HistoryRecord {
  try {
    const saved = JSON.parse(storage.getItem(keyOf(owner)) ?? 'null') as Partial<HistoryRecord> | null;
    if (!saved || !Array.isArray(saved.entries)) return EMPTY_RECORD;
    const str = (v: unknown) => (typeof v === 'string' ? v : null);
    return { entries: mergeEntries(saved.entries.filter((e) => e && typeof e.visited_at === 'string' && typeof e.visited_url === 'string'), [], now), newest: str(saved.newest), reached: str(saved.reached), resume: str(saved.resume) };
  } catch {
    return EMPTY_RECORD;
  }
}

export function saveRecord(owner: string, record: HistoryRecord, storage: Storage = localStorage): void {
  try {
    storage.setItem(keyOf(owner), JSON.stringify(record));
  } catch {
    // storage full or blocked: the next visit reads Canvas again
  }
}

export function clearRecord(owner: string, storage: Storage = localStorage): void {
  try {
    storage.removeItem(keyOf(owner));
  } catch {
    // nothing to do
  }
}

/** One page of Canvas's history: `next` undefined for the first. */
export type HistoryPager = (next?: string) => Promise<{ items: HistoryEntry[]; next: string | null }>;

/**
 * Brings a record up to date: what is new since the last sync, then on back in time until three weeks are read.
 * `onRecord` gets the record after every page (to save it and show it). Stops early when `stopped()` says so.
 */
export async function syncHistory(
  start: HistoryRecord,
  page: HistoryPager,
  onRecord: (r: HistoryRecord) => void,
  { now = Date.now(), stopped = () => false }: { now?: number; stopped?: () => boolean } = {},
): Promise<HistoryRecord> {
  const began = new Date(now).toISOString();
  let record = start;

  if (!record.newest) {
    // First sync: from the top, back in time; every page saved, so it can carry on later.
    record = { ...record, newest: began, reached: null, resume: null };
    let next: string | undefined;
    for (;;) {
      if (stopped()) return record;
      const got = await page(next);
      const reached = bookmarkTime(got.next);
      const done = !got.next || pastKeep(reached, now);
      record = { ...record, entries: mergeEntries(record.entries, got.items, now), reached: reached ?? record.reached, resume: done ? null : got.next };
      onRecord(record);
      if (done) return record;
      next = got.next!;
    }
  }

  // What is new: from the top until the time the last sync began. `newest` moves up only once that is all in.
  let next: string | undefined;
  for (;;) {
    if (stopped()) return record;
    const got = await page(next);
    record = { ...record, entries: mergeEntries(record.entries, got.items, now) };
    const reached = bookmarkTime(got.next);
    if (!got.next || reached === null || reached <= record.newest!) break;
    onRecord(record);
    next = got.next;
  }
  record = { ...record, newest: began };
  onRecord(record);

  // Then on back in time, where the first sync stopped before three weeks.
  while (record.resume && !pastKeep(record.reached, now)) {
    if (stopped()) return record;
    const got = await page(record.resume);
    const reached = bookmarkTime(got.next);
    const done = !got.next || pastKeep(reached, now);
    record = { ...record, entries: mergeEntries(record.entries, got.items, now), reached: reached ?? record.reached, resume: done ? null : got.next };
    onRecord(record);
  }
  return record;
}
