// Courseline's own record of what the student opened in it, since Canvas's history (GET /users/self/history) leaves
// out visits through the API: the newest item pages (an assignment, an announcement or discussion, a group), per
// account, in this browser. Shown with Canvas's history in Settings → Canvas account. State, not a setting: never
// exported with the settings.

export interface Visit {
  /** The Courseline address, e.g. /courses/1/assignments/7. */
  path: string;
  title: string;
  /** Where it is: the course or group name. */
  context?: string;
  /** When it was last opened (ISO). */
  at: string;
}

export const VISITS_MAX = 30;
const PREFIX = 'courseline.visits.';
/** `owner` is draftOwner(baseUrl, userId) (lib/editorHtml.ts): one record per account. */
const keyOf = (owner: string) => PREFIX + owner;

export function loadVisits(owner: string, storage: Storage = localStorage): Visit[] {
  try {
    const list: unknown = JSON.parse(storage.getItem(keyOf(owner)) ?? '[]');
    if (!Array.isArray(list)) return [];
    return list.filter((v): v is Visit => !!v && typeof v.path === 'string' && v.path.startsWith('/') && typeof v.title === 'string' && typeof v.at === 'string');
  } catch {
    return [];
  }
}

/** Put a visit at the top (an earlier visit to the same address goes), keeping the newest VISITS_MAX. */
export function recordVisit(owner: string, visit: Omit<Visit, 'at'>, now = new Date(), storage: Storage = localStorage): void {
  const list = [{ ...visit, at: now.toISOString() }, ...loadVisits(owner, storage).filter((v) => v.path !== visit.path)].slice(0, VISITS_MAX);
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
