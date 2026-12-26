import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isCut, withMore } from '../api/cutList';
import { QueryStore } from '../context/DataContext';
import { decode, deleteSavedData, encode, isKept, openSavedData, setKeepsData, setRecordStore, type RecordStore, type SavedRecord } from './savedData';
import { saveUserId } from './savedUser';
import { forgetCookieKey, seal, setKeyStore } from './tokenVault';

/** The records in memory (the browser keeps them in IndexedDB). */
function memoryRecords() {
  const map = new Map<string, SavedRecord>();
  let arrived = () => {};
  const store: RecordStore = {
    get: async (id) => map.get(id),
    put: async (records, still) => {
      if (still()) for (const r of records) map.set(r.id, r);
      arrived();
    },
    clear: async () => map.clear(),
    prune: async (time, owner) => {
      for (const [id, r] of map) if (r.savedAt <= time || !id.startsWith(`${owner}|`)) map.delete(id);
    },
  };
  /** Resolves with the next save that comes through. */
  const nextPut = () => new Promise<void>((resolve) => (arrived = resolve));
  return { map, store, nextPut };
}

let kept: ReturnType<typeof memoryRecords>;
beforeEach(async () => {
  localStorage.clear();
  let key: CryptoKey | undefined;
  setKeyStore({ get: async () => key, put: async (k) => void (key = k) });
  await seal({ baseUrl: 'https://school.test', token: 'T' }); // signed in: the keys exist
  saveUserId(42);
  kept = memoryRecords();
  setRecordStore(kept.store);
});
afterEach(() => {
  setRecordStore(null);
  setKeyStore(null);
  forgetCookieKey();
});

/** Writes `data` and saves it at once (leaving the page does); done once it is in the records, however long sealing it takes. */
async function save(owner: string, key: string, data: unknown) {
  const saved = openSavedData(owner)!;
  const leave = saved.start();
  saved.write(key, data);
  const put = kept.nextPut();
  leave();
  await put;
}
/** The same for data that is not to be saved: anything on its way has arrived once an entry that is kept, saved after it, has. */
async function saveNothing(owner: string, key: string, data: unknown) {
  const saved = openSavedData(owner)!;
  const leave = saved.start();
  saved.write(key, data);
  leave();
  setKeepsData(true);
  await save(owner, 'groups', []);
  kept.map.delete(`${owner}|groups`);
}
const ME = 'school.test~42';

describe('saved data', () => {
  it('keeps an entry sealed, and gives it back to the same account only', async () => {
    await save(ME, 'course:1', { id: 1, name: 'Algebra secret' });
    const [record] = kept.map.values();
    expect(new TextDecoder().decode(record.data)).not.toContain('Algebra');
    expect(await openSavedData(ME)!.read('course:1')).toEqual({ id: 1, name: 'Algebra secret' });
    expect(await openSavedData('school.test~43')!.read('course:1')).toBeUndefined();
    // Moved to another entry, it does not open.
    kept.map.set(`${ME}|course:2`, { ...record, id: `${ME}|course:2` });
    expect(await openSavedData(ME)!.read('course:2')).toBeUndefined();
  });

  it('never keeps messages, people or tokens', async () => {
    for (const key of ['conversations:inbox', 'conversation:5', 'commentThreads', 'people:1', 'canvasTokens', 'canvasContacts', 'quizAttempt:1:1', 'gradedScores:none', 'coursesOther']) expect(isKept(key)).toBe(false);
    for (const key of ['courses', 'course:1', 'assignments:1', 'page:1:intro', 'plannerItems:a:b', 'groups']) expect(isKept(key)).toBe(true);
    await saveNothing(ME, 'conversations:inbox', [{ id: 1 }]);
    expect(kept.map.size).toBe(0);
  });

  it('keeps what a list says about itself (Canvas had more), and skips what JSON would change', () => {
    const back = decode(encode({ a: withMore([1, { b: withMore([], true) }], true), c: [2] })!) as { a: [number, { b: unknown[] }]; c: number[] };
    expect(back).toEqual({ a: [1, { b: [] }], c: [2] });
    expect([isCut(back.a), isCut(back.a[1].b), isCut(back.c)]).toEqual([true, true, false]);
    expect(encode(new Set([1]))).toBeNull();
    expect(encode({ at: new Date() })).toBeNull();
    expect(encode(undefined)).toBeNull();
  });

  it('forgets after a week, on sign-out, and when it is turned off', async () => {
    await save(ME, 'courses', [1]);
    kept.map.get(`${ME}|courses`)!.savedAt -= 8 * 24 * 3600_000;
    expect(await openSavedData(ME)!.read('courses')).toBeUndefined();
    openSavedData(ME)!.start()();
    expect(kept.map.size).toBe(0);

    await save(ME, 'courses', [1]);
    await deleteSavedData();
    expect(kept.map.size).toBe(0);

    await save(ME, 'courses', [1]);
    setKeepsData(false);
    await Promise.resolve();
    expect(kept.map.size).toBe(0);
    await saveNothing(ME, 'courses', [1]);
    expect(kept.map.size).toBe(0);
  });

  it('saves nothing that was still waiting when the student signed out, and makes no new key', async () => {
    const saved = openSavedData(ME)!;
    const leave = saved.start();
    saved.write('courses', [1]);
    forgetCookieKey();
    void deleteSavedData();
    leave();
    await new Promise((r) => setTimeout(r, 30));
    expect(kept.map.size).toBe(0);
    expect(document.cookie).not.toContain('courseline_vault=');
  });
});

describe('the cache with saved data', () => {
  const until = (check: () => void) => vi.waitFor(check, { timeout: 1000, interval: 5 });

  it('shows the last copy while the request runs, then what Canvas says', async () => {
    await save(ME, 'courses', ['old']);
    const store = new QueryStore(openSavedData(ME));
    let answer!: (v: unknown) => void;
    store.load('courses', () => new Promise((r) => (answer = r)));
    expect(store.get('courses')).toMatchObject({ loading: true });
    await until(() => expect(store.get('courses')).toMatchObject({ data: ['old'], loading: true }));
    answer(['new']);
    await until(() => expect(store.get('courses')).toMatchObject({ data: ['new'], loading: false }));
  });

  it('does not put an old copy over an answer that was faster', async () => {
    await save(ME, 'courses', ['old']);
    const saved = openSavedData(ME)!;
    const read = vi.spyOn(saved, 'read');
    const store = new QueryStore(saved);
    store.load('courses', async () => ['new']);
    expect(await read.mock.results[0].value).toEqual(['old']); // the copy is there, late
    await new Promise((r) => setTimeout(r, 0));
    expect(store.get('courses')).toMatchObject({ data: ['new'], loading: false });
  });

  it('a reader that waits for the data gets Canvas’s, never the copy', async () => {
    await save(ME, 'courses', ['old']);
    const store = new QueryStore(openSavedData(ME));
    expect(await store.ensure('courses', () => new Promise<string[]>((r) => setTimeout(() => r(['new']), 40)))).toEqual(['new']);
  });
});
