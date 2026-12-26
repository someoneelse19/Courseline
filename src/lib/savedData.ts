import { isCut, withMore } from '../api/cutList';
import { savedUserId } from './savedUser';
import { openText, sealText, vaultAvailable, type SealedText } from './tokenVault';

// What Canvas sent, kept for the next visit, so a reload shows the last copy at once while the new one loads
// (context/DataContext.tsx). Token mode only. In IndexedDB, each entry sealed with the token's two keys
// (lib/tokenVault.ts; a session on the hosted proxy has them made for this, context/savedSignIn.ts) and deleted on sign-out, after a week, or when the setting is turned off (Settings → General).
// Each entry is read when a screen first asks for it, so starting up never waits for this.

/**
 * The cache keys that are kept (docs/subsystems/cache-and-hooks.md): courses, their work, grades and pages, and the
 * calendar. Never messages, people, tokens or quiz questions. A key ending in `:` stands for everything starting with it.
 */
const KEPT = [
  'courses', 'course:', 'assignments:', 'assignment:', 'assignmentGroups:', 'gradedScores', 'missingSubmissions', 'gradingPeriods:', 'periodGrades:',
  'modules:', 'moduleItems:', 'pages:', 'page:', 'tabs:', 'syllabus:', 'announcements:', 'discussions:', 'plannerItems:', 'plannerNotes:', 'calendarEvents:', 'groups',
];
export const isKept = (key: string) => !key.endsWith(':none') && KEPT.some((k) => (k.endsWith(':') ? key.startsWith(k) : key === k));

const MAX_AGE = 7 * 24 * 3600_000;
const MAX_CHARS = 2_000_000; // an entry longer than this is not kept
const WRITE_DELAY = 1500;

// --- The setting --------------------------------------------------------------------------------------------------

const SETTING_KEY = 'courseline.keep-data';

/** On unless turned off. */
export function keepsData(): boolean {
  try {
    return localStorage.getItem(SETTING_KEY) !== 'off';
  } catch {
    return false;
  }
}

/** Turning it off deletes what was kept. */
export function setKeepsData(on: boolean): void {
  try {
    if (on) localStorage.removeItem(SETTING_KEY);
    else localStorage.setItem(SETTING_KEY, 'off');
  } catch {
    /* storage unavailable: nothing is kept either */
  }
  if (!on) void deleteSavedData();
}

// --- The text form --------------------------------------------------------------------------------------------------

const CUT = '$cut';

/**
 * `data` as JSON, with lists Canvas had more of marked (api/cutList.ts; the flag is lost in plain JSON). Null for what
 * JSON would change on the way (a Set, a Map, a Date): that entry is not kept.
 */
export function encode(data: unknown): string | null {
  let plain = true;
  const mark = (v: unknown): unknown => {
    if (Array.isArray(v)) {
      const list = v.map(mark);
      return isCut(v) ? { [CUT]: list } : list;
    }
    if (v && typeof v === 'object') {
      const proto = Object.getPrototypeOf(v) as unknown;
      if ((proto !== Object.prototype && proto !== null) || CUT in v) plain = false;
      return plain ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, mark(x)])) : null;
    }
    return v;
  };
  const text = JSON.stringify(mark(data)) as string | undefined;
  return plain && text !== undefined ? text : null;
}

export function decode(text: string): unknown {
  return JSON.parse(text, (_key, v: unknown) => {
    const cut = v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>)[CUT] : undefined;
    return Array.isArray(cut) ? withMore(cut, true) : v;
  }) as unknown;
}

// --- Where it is kept ----------------------------------------------------------------------------------------------

export interface SavedRecord extends SealedText {
  id: string; // `<owner>|<cache key>`
  savedAt: number;
}

/** IndexedDB in the browser; tests pass their own. */
export interface RecordStore {
  get(id: string): Promise<SavedRecord | undefined>;
  /** Saves them all, unless `still` says no by the time the database is open. */
  put(records: SavedRecord[], still: () => boolean): Promise<void>;
  clear(): Promise<void>;
  /** Deletes what was saved before `time`, and what is not `owner`'s. */
  prune(time: number, owner: string): Promise<void>;
}

const DB = 'courseline-data';
const STORE = 'entries';
const BY_TIME = 'savedAt';

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

async function withDb<T>(use: (db: IDBDatabase) => Promise<T>): Promise<T> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' }).createIndex(BY_TIME, 'savedAt');
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  try {
    return await use(db);
  } finally {
    db.close(); // after the transactions already asked for
  }
}

const indexedDbRecords: RecordStore = {
  get: (id) =>
    withDb((db) => {
      const r = db.transaction(STORE, 'readonly').objectStore(STORE).get(id) as IDBRequest<SavedRecord | undefined>;
      return new Promise((resolve, reject) => {
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      });
    }),
  put: (records, still) =>
    withDb(async (db) => {
      if (!still()) return;
      const tx = db.transaction(STORE, 'readwrite');
      for (const record of records) tx.objectStore(STORE).put(record);
      await done(tx);
    }),
  clear: () =>
    withDb(async (db) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).clear();
      await done(tx);
    }),
  prune: (time, owner) =>
    withDb(async (db) => {
      const tx = db.transaction(STORE, 'readwrite');
      const store = tx.objectStore(STORE);
      const old = store.index(BY_TIME).getAllKeys(IDBKeyRange.upperBound(time));
      old.onsuccess = () => old.result.forEach((id) => store.delete(id));
      const all = store.getAllKeys();
      all.onsuccess = () => all.result.forEach((id) => !String(id).startsWith(`${owner}|`) && store.delete(id));
      await done(tx);
    }),
};

let records: RecordStore | null = typeof indexedDB !== 'undefined' ? indexedDbRecords : null;
/** Bumped by every deletion, so a save already on its way is dropped. */
let generation = 0;

/** Tests: keep the entries somewhere else (null = nowhere). */
export function setRecordStore(store: RecordStore | null): void {
  records = store;
}

/** Deletes everything kept, for every account: signing in or out, or turning the setting off. */
export async function deleteSavedData(): Promise<void> {
  generation++;
  await records?.clear().catch(() => {}); // storage blocked: nothing was kept
}

// --- One account's copies -------------------------------------------------------------------------------------------

export interface SavedData {
  /** The copy of `key`, or undefined: none, too old, or it cannot be opened. Never rejects. */
  read(key: string): Promise<unknown>;
  /** Keeps `data`, a moment later and together with whatever else arrives by then. */
  write(key: string, data: unknown): void;
  /** Deletes what is too old or another account's, and saves what is waiting when the page is hidden. Returns the undo. */
  start(): () => void;
}

export function openSavedData(owner: string): SavedData | null {
  if (!records || !vaultAvailable()) return null;
  const store = records;
  const waiting = new Map<string, unknown>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let waitingSince = generation;

  async function flush() {
    clearTimeout(timer);
    timer = undefined;
    const entries = [...waiting];
    const since = waitingSince;
    waiting.clear();
    // Another tab can have logged out, or signed in as someone else: this student's data is not kept after that.
    const still = () => generation === since && keepsData() && owner.endsWith(`~${savedUserId()}`);
    if (!entries.length || !still()) return;
    const savedAt = Date.now();
    try {
      const sealed: SavedRecord[] = [];
      for (const [key, data] of entries) {
        const text = encode(data);
        if (text === null || text.length > MAX_CHARS) continue;
        const id = `${owner}|${key}`;
        sealed.push({ id, savedAt, ...(await sealText(text, id)) });
      }
      await store.put(sealed, still);
    } catch {
      /* signed out meanwhile, or storage full or blocked: the next visit loads from Canvas */
    }
  }

  return {
    async read(key) {
      if (!isKept(key) || !keepsData()) return undefined;
      try {
        const id = `${owner}|${key}`;
        const record = await store.get(id);
        if (!record || Date.now() - record.savedAt > MAX_AGE) return undefined;
        return decode(await openText(record, id));
      } catch {
        return undefined;
      }
    },
    write(key, data) {
      if (!isKept(key) || !keepsData()) return;
      if (waitingSince !== generation) {
        waiting.clear(); // from before a deletion
        waitingSince = generation;
      }
      waiting.set(key, data);
      timer ??= setTimeout(() => void flush(), WRITE_DELAY);
    },
    start() {
      store.prune(Date.now() - MAX_AGE, owner).catch(() => {});
      const onHide = () => {
        if (document.visibilityState === 'hidden') void flush();
      };
      document.addEventListener('visibilitychange', onHide);
      return () => {
        document.removeEventListener('visibilitychange', onHide);
        void flush();
      };
    },
  };
}
