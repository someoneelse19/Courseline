// Courseline's own record of what the student opened in it, since Canvas's history (GET /users/self/history) leaves
// out visits through the API: the screens Canvas's record also has (the main screens, each course tab, an assignment,
// an announcement or discussion, a group), per account, in this browser, kept as long as Canvas keeps its own (three
// weeks). Shown with Canvas's history in Settings → Canvas account. State, not a setting: never exported.

export interface Visit {
  /** The Courseline address, e.g. /courses/1/assignments/7. */
  path: string;
  title: string;
  /** Where it is: the course or group name. */
  context?: string;
  /** When it was last opened (ISO). */
  at: string;
}

export const VISITS_MAX = 200;
/** Canvas keeps three weeks of history; so does this record. */
export const VISITS_KEEP_MS = 21 * 86_400_000;
const PREFIX = 'courseline.visits.';
/** `owner` is draftOwner(baseUrl, userId) (lib/editorHtml.ts): one record per account. */
const keyOf = (owner: string) => PREFIX + owner;

export function loadVisits(owner: string, storage: Storage = localStorage, now = new Date()): Visit[] {
  try {
    const list: unknown = JSON.parse(storage.getItem(keyOf(owner)) ?? '[]');
    if (!Array.isArray(list)) return [];
    const since = now.getTime() - VISITS_KEEP_MS;
    return list.filter(
      (v): v is Visit => !!v && typeof v.path === 'string' && v.path.startsWith('/') && typeof v.title === 'string' && typeof v.at === 'string' && Date.parse(v.at) >= since,
    );
  } catch {
    return [];
  }
}

/** Put a visit at the top (an earlier visit to the same address goes), keeping the newest VISITS_MAX. */
export function recordVisit(owner: string, visit: Omit<Visit, 'at'>, now = new Date(), storage: Storage = localStorage): void {
  const list = [{ ...visit, at: now.toISOString() }, ...loadVisits(owner, storage, now).filter((v) => v.path !== visit.path)].slice(0, VISITS_MAX);
  try {
    storage.setItem(keyOf(owner), JSON.stringify(list));
  } catch {
    // storage full or blocked: the record is only a convenience
  }
}

export function clearVisits(owner: string, storage: Storage = localStorage): void {
  try {
    storage.removeItem(keyOf(owner));
  } catch {
    // nothing to do
  }
}
