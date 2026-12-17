import { describe, expect, it } from 'vitest';
import type { HistoryEntry } from '../api/types';
import { bookmarkTime, HISTORY_KEEP_MS, loadRecord, mergeEntries, saveRecord, syncHistory, type HistoryRecord } from './canvasHistory';

const DAY = 86_400_000;
const NOW = Date.parse('2026-12-30T12:00:00Z');
const iso = (daysAgo: number) => new Date(NOW - daysAgo * DAY).toISOString();
/** A next link whose bookmark says the page reached `daysAgo`. */
const link = (daysAgo: number) => `https://school.test/api/v1/users/1/history?page=bookmark:${btoa(JSON.stringify([iso(daysAgo), 'x']))}&per_page=100`;
const visit = (name: string, daysAgo: number): HistoryEntry => ({ asset_code: name, asset_name: name, visited_url: `/${name}`, visited_at: iso(daysAgo) });

/** Canvas's history as pages: each page's entries and how far back its next link reaches (null: the last page). */
function pager(pages: [HistoryEntry[], number | null][]) {
  const asked: (string | undefined)[] = [];
  const at = (next?: string) => (next === undefined ? 0 : pages.findIndex((_, i) => i > 0 && pages[i - 1][1] !== null && link(pages[i - 1][1]!) === next));
  return {
    asked,
    page: async (next?: string) => {
      asked.push(next);
      const i = at(next);
      const [items, reach] = pages[i];
      return { items, next: reach === null ? null : link(reach) };
    },
  };
}

describe('bookmarkTime', () => {
  it("reads the time a next link's bookmark carries, else null", () => {
    expect(bookmarkTime(link(2))).toBe(iso(2));
    expect(bookmarkTime('https://school.test/api/v1/x?page=2')).toBeNull();
    expect(bookmarkTime('https://school.test/api/v1/x?page=bookmark:%%%')).toBeNull();
    expect(bookmarkTime(null)).toBeNull();
  });
});

describe('mergeEntries', () => {
  it('keeps each visit once, newest first, none older than three weeks', () => {
    const merged = mergeEntries([visit('a', 1), visit('old', 22)], [visit('b', 0.5), visit('a', 1)], NOW);
    expect(merged.map((e) => e.asset_code)).toEqual(['b', 'a']);
  });
});

describe('syncHistory', () => {
  it('first reads back three weeks through the empty pages, saving every page', async () => {
    // Most pages are empty: Canvas drops the visits through the API after paging.
    const { page } = pager([[[visit('a', 0.1)], 5], [[], 12], [[visit('b', 15)], 22], [[visit('too old', 23)], 30]]);
    const saved: HistoryRecord[] = [];
    const record = await syncHistory({ entries: [], newest: null, reached: null, resume: null }, page, (r) => saved.push(r), { now: NOW });
    expect(record.entries.map((e) => e.asset_code)).toEqual(['a', 'b']);
    expect(record.resume).toBeNull(); // three weeks reached
    expect(record.newest).toBe(new Date(NOW).toISOString());
    expect(saved).toHaveLength(3); // the page past three weeks is never asked for
  });

  it('then reads only what is new, back to when the last sync began', async () => {
    const start: HistoryRecord = { entries: [visit('a', 1)], newest: iso(1), reached: iso(22), resume: null };
    const { page, asked } = pager([[[visit('new', 0.2)], 0.5], [[], 1.5], [[visit('a', 1)], 3]]);
    const record = await syncHistory(start, page, () => {}, { now: NOW });
    expect(record.entries.map((e) => e.asset_code)).toEqual(['new', 'a']);
    expect(asked).toHaveLength(2); // the second page reached past the last sync
    expect(record.newest).toBe(new Date(NOW).toISOString());
  });

  it('carries on reading back where a first sync stopped, after what is new', async () => {
    const pages = pager([[[visit('new', 0.1)], 0.5], [[], 2], [[visit('mid', 8)], 22]]);
    const start: HistoryRecord = { entries: [], newest: iso(1), reached: iso(2), resume: link(2) };
    const record = await syncHistory(start, pages.page, () => {}, { now: NOW });
    expect(record.entries.map((e) => e.asset_code)).toEqual(['new', 'mid']);
    expect(record.resume).toBeNull();
  });

  it('stops when told, and the saved record is kept in this browser for three weeks', async () => {
    let n = 0;
    const record = await syncHistory({ entries: [], newest: null, reached: null, resume: null }, async () => ({ items: [visit(`v${n}`, n++ * 0.1)], next: link(n) }), () => {}, { now: NOW, stopped: () => n >= 2 });
    expect(record.resume).not.toBeNull();
    saveRecord('o', { ...record, entries: [...record.entries, visit('old', 25)] });
    expect(loadRecord('o', NOW).entries.map((e) => e.asset_code)).toEqual(['v0', 'v1']);
    expect(HISTORY_KEEP_MS).toBe(21 * DAY);
  });
});
