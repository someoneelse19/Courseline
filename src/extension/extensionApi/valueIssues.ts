import type { Snapshot } from '../bridge';
import { dedupeIssues, type ValueIssue } from '../valueChecks';
import { isObj, type Obj } from './objects';
import { datasetOf } from './dataset';
import { workingCourses } from './courses';
import { createReaders } from './readers';

const issuesBySnapshot = new WeakMap<Snapshot, ValueIssue[]>();

/**
 * The values Courseline left out because they did not add up (see valueChecks.ts), for the working courses: what
 * every screen would read, checked once per snapshot. Each value once.
 */
export function valueIssues(snapshot: Snapshot): ValueIssue[] {
  const cached = issuesBySnapshot.get(snapshot);
  if (cached) return cached;
  const found: ValueIssue[] = [];
  const x = createReaders(snapshot, (i) => found.push(i));
  const working = workingCourses(snapshot);
  for (const c of working) {
    x.assignmentsOf(c.id);
    x.topicsOf(c.id);
    x.courseWithGrade(c);
  }
  // A rubric the assignment's own page had but could not be read (the newest page of each assignment).
  const ds = datasetOf(snapshot);
  for (const c of working) {
    const newest = new Map<number, Obj>();
    for (const r of ds.of('assignmentPage', c.id)) if (isObj(r.body)) newest.set(Number(r.body.id), r.body);
    for (const [itemId, body] of newest) {
      if (body.rubric_unreadable !== true || !Number.isInteger(itemId)) continue;
      found.push({ kind: 'rubric', courseId: c.id, itemId, ...(typeof body.name === 'string' ? { item: body.name } : {}), field: 'rubric', value: null, reason: 'unreadable' });
    }
  }
  const out = dedupeIssues(found);
  issuesBySnapshot.set(snapshot, out);
  return out;
}
