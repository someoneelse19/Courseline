import { describe, expect, it } from 'vitest';
import type { CapturedRecord } from '../bridge';
import { createExtensionApi, valueIssues } from './index';
import { computeGrade, toModel } from '../../lib/grades';
import { base, card, rec, snap, T0 } from './fixtures';

describe('values that do not add up', () => {
  const at9 = (kind: string, body: unknown, at = T0) => rec(kind, 9, body, at, `https://school.test/courses/9#page:${kind}`);
  const cards9 = rec('dashboardCards', null, [card('9', 'Calculus')]);
  const gradesPage = (assignments: object[], extra: object = {}, at = T0) =>
    at9('gradesPage', {
      assignment_groups: [{ id: '90', group_weight: 0, rules: {}, assignments }],
      submissions: [],
      assignments: assignments.map((a) => ({ id: (a as { id: string }).id, name: `Set ${(a as { id: string }).id}`, assignment_group_id: '90' })),
      ...extra,
    }, at);

  it('a Grades-page due date with an offset is shown in UTC and sorts with the API\'s dates', async () => {
    const fromApi = rec('assignments', 9, [{ id: '700', name: 'From the API', due_at: '2026-11-20T10:30:00Z', points_possible: 10 }]);
    // 11:15 in Madrid is 10:15 UTC: before the API's 10:30 UTC, though "11:15" sorts after "10:30" as text.
    const api = createExtensionApi(snap([cards9, fromApi, gradesPage([{ id: '701', points_possible: 10, due_at: '2026-11-20T11:15:00+01:00' }])]));
    const list = await api.getAssignments(9);
    expect(list.map((a) => [a.id, a.due_at])).toEqual([[701, '2026-11-20T10:15:00Z'], [700, '2026-11-20T10:30:00Z']]);
    expect(valueIssues(snap([cards9, fromApi]))).toEqual([]);
  });

  it('a due date the Grades page could not give is taken from planner items', async () => {
    const planner = rec('plannerItems', null, [{ plannable_type: 'assignment', plannable_id: '701', course_id: '9', plannable: { title: 'Set 701', due_at: '2026-11-20T10:15:00Z', created_at: '2026-10-01T08:00:00+02:00' } }]);
    const s = snap([cards9, planner, gradesPage([{ id: '701', points_possible: 10, due_at: '2026-11-20T11:15:00' }])]);
    const [a] = await createExtensionApi(s).getAssignments(9);
    expect(a).toMatchObject({ id: 701, due_at: '2026-11-20T10:15:00Z', created_at: '2026-10-01T06:00:00Z' });
    expect(valueIssues(s)).toEqual([{ kind: 'date', courseId: 9, itemId: 701, item: 'Set 701', field: 'due_at', value: '2026-11-20T11:15:00', reason: 'no time zone' }]);
  });

  it('valueIssues lists dropped statistics and unreadable dates for working courses only, once each', () => {
    const misread = { min: 0, lower_q: 375, median: 688, upper_q: 956, max: 1000, mean: 617 };
    const withStats = (stats: object, at: number) => {
      const r = gradesPage([{ id: '701', points_possible: 10, due_at: '20 de oct' }], {}, at);
      (r.body as { assignments: { score_statistics?: object }[] }).assignments[0].score_statistics = stats;
      return r;
    };
    // An older capture misread a score too; the newest one did not: only what the newest capture says is listed.
    const older = gradesPage([{ id: '702', points_possible: 'diez', due_at: null }], {}, T0 - 1000);
    const otherCourse = rec('gradesPage', 8, (gradesPage([{ id: '801', points_possible: 10, due_at: 'mañana' }]).body), T0, 'https://school.test/courses/8#page:gradesPage');
    const s = snap([cards9, rec('course', 8, { id: 8, name: 'Not pinned' }), older, withStats(misread, T0), otherCourse]);
    const issues = valueIssues(s);
    expect(issues.map((i) => [i.kind, i.courseId, i.itemId, i.field])).toEqual([
      ['date', 9, 701, 'due_at'],
      ['statistics', 9, 701, 'score_statistics'],
    ]);
    expect(valueIssues(s)).toBe(issues); // worked out once per snapshot
  });

  it('an object of another kind with the same id never fills an assignment', async () => {
    const other = (body: unknown) => Object.assign(rec('other', 9, body), { route: 'POST /api/graphql Something' });
    const s = snap([
      cards9,
      gradesPage([{ id: '41', points_possible: 10, due_at: null }]),
      other({ data: { user: { _id: '41', name: 'Ana', sortable_name: 'Ana', description: '<p>About me</p>' } } }),
      other({ data: { module: { id: '41', name: 'Unit 1', items_count: 2, description: '<p>Unit text</p>' } } }),
      other({ data: { assignment: { _id: '41', name: 'Elsewhere', description: '<p>Other course</p>', htmlUrl: 'https://school.test/courses/8/assignments/41' } } }),
    ]);
    const a = await createExtensionApi(s).getAssignment(9, 41);
    expect(a.name).toBe('Set 41');
    expect(a.description).toBeUndefined();
    expect(a.instructions_unknown).toBe(true);
  });

  it('announcements for course 17 do not pick up course 174293\'s list', async () => {
    const list = rec('announcements', null, [{ id: '1', title: 'Bienvenidos', context_code: 'course_174293', posted_at: '2026-10-01T10:00:00+02:00' }], T0, 'https://school.test/api/v1/announcements?context_codes[]=course_174293');
    const api = createExtensionApi(snap([list]));
    await expect(api.getAnnouncements(17)).rejects.toMatchObject({ kind: 'not_found' });
    expect((await api.getAnnouncements(174293)).map((x) => [x.title, x.posted_at])).toEqual([['Bienvenidos', '2026-10-01T08:00:00Z']]);
  });

  it('uses Canvas\'s own total from the Grades page (no grading periods) instead of an estimate', async () => {
    const page = (extra: object) => {
      const r = gradesPage([{ id: '701', points_possible: 10, due_at: null }], extra);
      (r.body as { submissions: object[] }).submissions = [{ assignment_id: '701', score: 7 }];
      return r;
    };
    const own = (await createExtensionApi(snap([cards9, page({ canvas_total: 72.5 })])).getCourse(9)).enrollments?.find((e) => e.type === 'student');
    expect(own).toMatchObject({ computed_current_score: 72.5 });
    expect(own?.estimated).toBeUndefined();
    expect(own?.computed_final_score).toBeUndefined();
    // A page showing one grading period shows that period's total, not the course's: worked out instead.
    const period = (await createExtensionApi(snap([cards9, page({ canvas_total: 72.5, grading_period_id: '12' })])).getCourse(9)).enrollments?.find((e) => e.type === 'student');
    expect(period).toMatchObject({ computed_current_score: 70, estimated: true });
    // "All grading periods" (0) shows the course's whole total: Canvas's own.
    const all = (await createExtensionApi(snap([cards9, page({ canvas_total: 72.5, grading_period_id: '0' })])).getCourse(9)).enrollments?.find((e) => e.type === 'student');
    expect(all).toMatchObject({ computed_current_score: 72.5 });
    expect(all?.estimated).toBeUndefined();
  });

  it('does not use the Grades page\'s total once a newer score was captured (it would be stale)', async () => {
    const page = gradesPage([{ id: '701', points_possible: 10, due_at: null }], { canvas_total: 80 });
    (page.body as { submissions: object[] }).submissions = [{ assignment_id: '701', score: 8 }];
    const enrollmentWith = async (records: CapturedRecord[]) => (await createExtensionApi(snap([cards9, page, ...records])).getCourse(9)).enrollments?.find((e) => e.type === 'student');
    // A day later the student's score came in through the submissions list: 2/10.
    const newer = rec('courseSubmissions', 9, [{ id: 's701', assignment_id: '701', workflow_state: 'graded', score: 2 }], T0 + 86400e3);
    expect(await enrollmentWith([newer])).toMatchObject({ computed_current_score: 20, estimated: true });
    // Or through gradebook groups that carry the submission.
    const groups = rec('assignmentGroups', 9, [{ id: '90', name: 'G', group_weight: 0, assignments: [{ id: '701', points_possible: 10, submission: { assignment_id: '701', score: 2 } }] }], T0 + 86400e3);
    expect(await enrollmentWith([groups])).toMatchObject({ estimated: true });
    // Groups without submissions say nothing about scores: Canvas's total still stands.
    const bare = rec('assignmentGroups', 9, [{ id: '90', name: 'G', group_weight: 0, assignments: [{ id: '701', points_possible: 10 }] }], T0 + 86400e3);
    expect(await enrollmentWith([bare])).toMatchObject({ computed_current_score: 80 });
    // A score captured before the Grades page is older than its total.
    const older = rec('courseSubmissions', 9, [{ id: 's701', assignment_id: '701', workflow_state: 'graded', score: 2 }], T0 - 86400e3);
    expect((await enrollmentWith([older]))?.estimated).toBeUndefined();
  });

  it('marks a worked-out grade as an estimate', async () => {
    const api = createExtensionApi(snap(base));
    const enrollment = (await api.getCourse(1)).enrollments?.find((e) => e.type === 'student');
    const model = toModel(await api.getAssignmentGroups(1));
    const expected = computeGrade(model.groups, model.items, { weighted: false });
    expect(enrollment).toMatchObject({ estimated: true, computed_current_score: expected.current, computed_final_score: expected.final });
  });

  it('takes the weighting from the Grades page when the course record does not say', async () => {
    const page = (scheme: string, course: CapturedRecord[] = []) => {
      const r = at9('gradesPage', {
        assignment_groups: [
          { id: '90', group_weight: 75, rules: {}, assignments: [{ id: '701', points_possible: 10 }] },
          { id: '91', group_weight: 25, rules: {}, assignments: [{ id: '702', points_possible: 10 }] },
        ],
        submissions: [{ assignment_id: '701', score: 10 }, { assignment_id: '702', score: 0 }],
        assignments: [],
        group_weighting_scheme: scheme,
      });
      return createExtensionApi(snap([cards9, ...course, r])).getCourse(9);
    };
    expect(await page('percent')).toMatchObject({ apply_assignment_group_weights: true, enrollments: [{ computed_current_score: 75 }] });
    expect(await page('equal')).toMatchObject({ apply_assignment_group_weights: false, enrollments: [{ computed_current_score: 50 }] });
    // The course record's own flag wins.
    expect(await page('percent', [rec('course', 9, { id: 9, name: 'Calculus', apply_assignment_group_weights: false })])).toMatchObject({ apply_assignment_group_weights: false });
  });

  it('names the term from a term object before the dashboard card', async () => {
    const cardFall = rec('dashboardCards', null, [{ ...card('9', 'Calculus'), term: 'Fall' }]);
    const course = rec('course', 9, { id: 9, name: 'Calculus' });
    const list = rec('userCourses', null, [{ id: '9', name: 'Calculus', term: { id: '3', name: '2026-27 First semester' } }]);
    const gql = rec('GetUserCourses', null, { data: { legacyNode: { enrollments: [{ concluded: false, course: { _id: '9', contextName: 'Calculus', term: { name: 'Primer semestre' } } }] } } });
    const termOf = async (records: CapturedRecord[]) => (await createExtensionApi(snap(records)).getCourse(9)).term?.name;
    expect(await termOf([cardFall, course, list, gql])).toBe('2026-27 First semester');
    expect(await termOf([cardFall, course, gql])).toBe('Primer semestre');
    expect(await termOf([cardFall, course])).toBe('Fall');
  });

  it('an unreadable rubric on an assignment page is listed', () => {
    const page = (extra: object, at = T0) => at9('assignmentPage', { id: '41', course_id: '9', name: 'Informe', html_url: 'https://school.test/courses/9/assignments/41', ...extra }, at);
    expect(valueIssues(snap([cards9, page({ rubric_unreadable: true })]))).toEqual([{ kind: 'rubric', courseId: 9, itemId: 41, item: 'Informe', field: 'rubric', value: null, reason: 'unreadable' }]);
    // Read again later, and readable this time: nothing to list.
    expect(valueIssues(snap([cards9, page({ rubric_unreadable: true }), page({}, T0 + 1000)]))).toEqual([]);
  });
});
