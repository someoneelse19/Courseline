// Assignments pieced together from several captures, and the Grades page's groups.
import type { Assignment, AssignmentGroup } from '../../api/types';
import { checkedInstant, checkedNumber, checkedStatistics, ignoreIssues, type IssueContext, type IssueSink } from '../valueChecks';
import { asArray, defined, isObj, normalizeIds, type Obj, pick } from './objects';

/** An assignment's fields, from any object that looks like it (REST or GraphQL spelling). Fills only what it finds. */
export function assignmentFromObjects(candidates: Obj[]): Partial<Assignment> {
  const out: Partial<Assignment> = {};
  const fields: Array<[keyof Assignment, string[]]> = [
    ['name', ['name']],
    ['description', ['description']],
    ['due_at', ['due_at', 'dueAt']],
    ['points_possible', ['points_possible', 'pointsPossible']],
    ['html_url', ['html_url', 'htmlUrl']],
    ['submission_types', ['submission_types', 'submissionTypes']],
    ['lock_at', ['lock_at', 'lockAt']],
    ['unlock_at', ['unlock_at', 'unlockAt']],
    ['allowed_extensions', ['allowed_extensions', 'allowedExtensions']],
    ['grading_type', ['grading_type', 'gradingType']],
    ['rubric', ['rubric']],
  ];
  for (const o of candidates) {
    for (const [target, keys] of fields) {
      if (out[target] !== undefined) continue;
      const value = pick(o, ...keys);
      if (value === undefined) continue;
      // Types must match what the screens expect.
      if (target === 'description' || target === 'name' || target === 'html_url' || target === 'grading_type') {
        if (typeof value === 'string') (out as Obj)[target] = value;
      } else if (target === 'points_possible') {
        if (typeof value === 'number') out.points_possible = value;
      } else if (target === 'submission_types' || target === 'allowed_extensions') {
        if (Array.isArray(value) && value.every((x) => typeof x === 'string')) (out as Obj)[target] = value;
      } else if (target === 'rubric') {
        if (Array.isArray(value) && value.length && value.every((c) => isObj(c) && Array.isArray(c.ratings))) out.rubric = value as Assignment['rubric'];
      } else if (typeof value === 'string') {
        (out as Obj)[target] = value;
      }
    }
  }
  return out;
}

/** A rubric as the screens draw it: criteria, each with its ratings. */
export const validRubric = (v: unknown): v is NonNullable<Assignment['rubric']> => Array.isArray(v) && v.length > 0 && v.every((c) => isObj(c) && Array.isArray(c.ratings));

/**
 * What an assignment's own page (kind `assignmentPage`) adds to an assignment known from elsewhere: only the fields
 * that are still empty. The page carries no dates (its date text is in the student's language and is never read).
 */
export function fillFromPage(target: Obj, page: Obj): void {
  if (!target.name && typeof page.name === 'string' && page.name) target.name = page.name;
  if (target.points_possible == null && typeof page.points_possible === 'number') target.points_possible = page.points_possible;
  if (target.description == null && typeof page.description === 'string') target.description = page.description;
  if (target.rubric == null && validRubric(page.rubric)) target.rubric = page.rubric;
  if (!target.html_url && typeof page.html_url === 'string' && page.html_url) target.html_url = page.html_url;
}

/**
 * An assignment's dates in UTC "Z", as the API gives them, so they sort and compare with each other whatever source
 * they came from. A date that does not add up is removed (and told to `onIssue`); null stays null.
 */
export function normalizeAssignmentDates(a: Obj, courseId: number, onIssue: IssueSink): void {
  for (const field of ['due_at', 'unlock_at', 'lock_at', 'created_at']) {
    if (!(field in a)) continue;
    const ctx = defined({ courseId, itemId: typeof a.id === 'number' ? a.id : undefined, item: typeof a.name === 'string' ? a.name : undefined, field }) as unknown as IssueContext;
    const v = checkedInstant(a[field], ctx, onIssue);
    if (v === undefined) delete a[field];
    else if (v !== null) a[field] = v;
  }
}

/**
 * Assignment groups from a captured Grades page (kind `gradesPage`, read from the page by the extension): Canvas's
 * ENV.assignment_groups (weights, drop rules, and per assignment its points, due date and omit flag), with the names
 * and links from the page's table. Shaped like the API's assignment_groups, so the grade maths reads it as is.
 * Due dates come in UTC (ENV writes them with the course's offset); a value that does not add up is left out and told
 * to `onIssue`.
 */
export function gradesPageGroups(body: unknown, courseId?: number, onIssue: IssueSink = ignoreIssues): AssignmentGroup[] {
  if (!isObj(body)) return [];
  const rows = new Map(asArray(body.assignments).map((a) => [String(a.id), a] as const));
  const groupNames = isObj(body.group_names) ? body.group_names : {};
  return asArray(body.assignment_groups).map((g, index) => {
    const assignments = asArray(g.assignments).map((a) => {
      const row = rows.get(String(a.id)) ?? {};
      const name = typeof row.name === 'string' ? row.name : undefined;
      const ctx = (field: string): IssueContext => defined({ courseId, itemId: Number(a.id) || undefined, item: name, field }) as unknown as IssueContext;
      const points = checkedNumber(a.points_possible, ctx('points_possible'), onIssue);
      return normalizeIds(
        defined({
          id: a.id,
          name,
          html_url: row.html_url,
          points_possible: points,
          due_at: checkedInstant(a.due_at, ctx('due_at'), onIssue),
          omit_from_final_grade: a.omit_from_final_grade,
          submission_types: a.submission_types,
          assignment_group_id: g.id,
          course_id: courseId,
          score_statistics: checkedStatistics(row.score_statistics, points ?? undefined, ctx('score_statistics'), onIssue),
        }),
      ) as unknown as Assignment;
    });
    const name = groupNames[String(g.id)];
    return normalizeIds(
      defined({ id: g.id, name: typeof name === 'string' ? name : undefined, position: index + 1, group_weight: g.group_weight, rules: g.rules, assignments }),
    ) as unknown as AssignmentGroup;
  });
}
