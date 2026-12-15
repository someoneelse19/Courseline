// Which courses were captured, and which of them Courseline works with.
import type { Snapshot } from '../bridge';
import { asArray, isObj } from './objects';
import { datasetOf } from './dataset';

export interface CourseSummary {
  id: number;
  name: string | null;
  concluded: boolean;
}

/** Courses the student has, merged from every source the extension may have seen. Concluded ones are flagged. */
export function knownCourses(snapshot: Snapshot): CourseSummary[] {
  const ds = datasetOf(snapshot);
  const byId = new Map<number, CourseSummary>();
  const set = (id: unknown, name: unknown, concluded: boolean) => {
    const n = Number(id);
    if (!Number.isInteger(n) || n <= 0) return;
    const prev = byId.get(n);
    byId.set(n, { id: n, name: typeof name === 'string' && name ? name : prev?.name ?? null, concluded });
  };

  // Weakest source first.
  for (const r of ds.of('GetUserCourses')) {
    const enrollments = asArray((r.body as { data?: { legacyNode?: { enrollments?: unknown } } })?.data?.legacyNode?.enrollments);
    for (const e of enrollments) {
      const course = isObj(e.course) ? e.course : {};
      const prev = byId.get(Number(course._id));
      const concluded = Boolean(e.concluded);
      set(course._id, course.contextName, prev ? prev.concluded && concluded : concluded);
    }
  }
  for (const c of ds.items('userCourses')) {
    if (typeof c.name !== 'string' || c.access_restricted_by_date) continue;
    const enrollments = asArray(c.enrollments);
    const concluded = c.workflow_state === 'completed' || (enrollments.length > 0 && enrollments.every((e) => e.enrollment_state === 'completed'));
    set(c.id, c.name, concluded);
  }
  for (const r of ds.of('course')) if (isObj(r.body)) set(r.body.id, r.body.name, r.body.workflow_state === 'completed');
  // Whatever the dashboard shows is current.
  for (const card of ds.items('dashboardCards')) {
    const id = card.id ?? /^course_(\d+)$/.exec(String(card.assetString ?? ''))?.[1];
    // longName is "<name> - <course code>"; the API's `name` is the card's originalName.
    set(id, card.originalName ?? card.shortName ?? card.longName, false);
  }
  return [...byId.values()];
}

/**
 * The courses the extension works with: the ones the student chose in the app, or until they have chosen, the ones
 * on their Canvas dashboard. Null when neither is known yet (then nothing is filtered).
 */
export function pinnedIds(snapshot: Snapshot): Set<number> | null {
  if (snapshot.appPinned && snapshot.appPinned.length) return new Set(snapshot.appPinned);
  const cards = datasetOf(snapshot).newest('dashboardCards');
  if (!cards) return null;
  const ids = asArray(cards.body)
    .map((c) => Number(c.id ?? /^course_(\d+)$/.exec(String(c.assetString ?? ''))?.[1]))
    .filter((n) => Number.isInteger(n) && n > 0);
  return ids.length ? new Set(ids) : null;
}

/** Current courses, narrowed to the pinned ones once those are known. Used for coverage, freshness and upcoming work. */
export function workingCourses(snapshot: Snapshot): CourseSummary[] {
  const pinned = pinnedIds(snapshot);
  return knownCourses(snapshot).filter((c) => !c.concluded && (!pinned || pinned.has(c.id)));
}

/** "3 of 4 current courses synced", and which are missing. A course counts as synced once any course data was captured. */
export function coverage(snapshot: Snapshot) {
  const courses = workingCourses(snapshot);
  const withData = new Set(snapshot.records.filter((r) => r.courseId !== null && r.kind !== 'GetUserCourses').map((r) => r.courseId));
  const missing = courses.filter((c) => !withData.has(c.id));
  return { total: courses.length, synced: courses.length - missing.length, missing };
}

/** When a course's data was last captured (ms), or null if never. */
export function courseUpdatedAt(snapshot: Snapshot, courseId: number): number | null {
  let at: number | null = null;
  for (const r of snapshot.records) if (r.courseId === courseId && (at === null || r.capturedAt > at)) at = r.capturedAt;
  return at;
}
