import { describe, expect, it } from 'vitest';
import { createExtensionApi, sensibleStatistics } from './index';
import { assignment, base, card, dueFuture, dueOld, rec, snap, sub, T0 } from './fixtures';

describe('assignment detail from a page that was opened', () => {
  const list = rec('assignmentGroups', 1, [{ id: '10', name: 'Labs', position: 1, group_weight: 0, assignments: [assignment('5', 'Lab report', dueFuture)] }]);

  it('has no instructions until the assignment page is opened', async () => {
    const api = createExtensionApi(snap([...base.slice(0, 2), list]));
    expect((await api.getAssignment(1, 5)).description).toBeUndefined();
  });

  it('fills instructions, points and the rubric from the REST detail record', async () => {
    const detail = rec('assignment', 1, { id: '5', name: 'Lab report', description: '<p>Write it up</p>', rubric: [{ id: 'c1', description: 'Clarity', points: 5, ratings: [{ id: 'r', description: 'Good', points: 5 }] }] });
    const a = await createExtensionApi(snap([...base.slice(0, 2), list, detail])).getAssignment(1, 5);
    expect(a.description).toBe('<p>Write it up</p>');
    expect(a.rubric?.[0].id).toBe('c1');
  });

  it('finds the same assignment in a newer (GraphQL) response by its id, in either spelling', async () => {
    const graphql = rec('other', 1, {
      data: { assignment: { _id: '5', name: 'Lab report', description: '<p>From GraphQL</p>', dueAt: '2026-11-01T10:00:00Z', pointsPossible: 20, submissionTypes: ['online_upload'] } },
    });
    const a = await createExtensionApi(snap([...base.slice(0, 2), list, graphql])).getAssignment(1, 5);
    expect(a.description).toBe('<p>From GraphQL</p>');
    expect(a.points_possible).toBe(10); // the list already had it, so the list's value is kept
    expect(a.submission_types).toEqual(['online_upload']);
  });

  it('works for an assignment only the opened page knows about', async () => {
    const only = rec('other', 1, { data: { assignment: { _id: '99', name: 'Surprise', description: '<p>Hi</p>', pointsPossible: 3 } } });
    const a = await createExtensionApi(snap([only])).getAssignment(1, 99);
    expect(a).toMatchObject({ name: 'Surprise', description: '<p>Hi</p>', points_possible: 3 });
    await expect(createExtensionApi(snap([only])).getAssignment(1, 1234)).rejects.toMatchObject({ kind: 'not_found' });
  });
});

describe('the freshest capture wins when the same thing was captured twice', () => {
  const listed = (score: number | null, state: string) => rec('courseSubmissions', 1, [sub('5', { workflow_state: state, score })]);
  const groupWith = (embedded: object | undefined) =>
    rec('assignmentGroups', 1, [{ id: '10', name: 'Labs', position: 1, group_weight: 0, assignments: [assignment('5', 'Lab report', dueFuture, embedded ? { submission: embedded } : {})] }]);

  it('a newer submissions list beats an older embedded submission', async () => {
    const api = createExtensionApi(snap([{ ...groupWith({ workflow_state: 'unsubmitted', score: null }), capturedAt: T0 }, { ...listed(9, 'graded'), capturedAt: T0 + 1000 }]));
    expect((await api.getAssignments(1))[0].submission).toMatchObject({ workflow_state: 'graded', score: 9 });
  });

  it('a newer embedded submission beats an older list', async () => {
    const api = createExtensionApi(snap([{ ...listed(null, 'unsubmitted'), capturedAt: T0 }, { ...groupWith({ workflow_state: 'graded', score: 7 }), capturedAt: T0 + 1000 }]));
    expect((await api.getAssignments(1))[0].submission).toMatchObject({ workflow_state: 'graded', score: 7 });
  });

  it('of two captures of one submission detail, the newest is the one shown', async () => {
    const detail = (state: string, at: number) => ({ ...rec('submission', 1, { id: 's5', workflow_state: state }, at), url: 'https://school.test/api/v1/courses/1/assignments/5/submissions/self' });
    const api = createExtensionApi(snap([detail('graded', T0 + 5000), detail('unsubmitted', T0)]));
    expect(await api.getMySubmission(1, 5)).toMatchObject({ workflow_state: 'graded' });
  });
});

describe('the same list captured under different query strings', () => {
  const groupBody = [{ id: '10', name: 'Labs', position: 1, group_weight: 0, assignments: [assignment('5', 'Lab report', dueFuture), assignment('6', 'Essay', dueFuture)] }];
  const subs = rec('courseSubmissions', 1, [sub('5', { workflow_state: 'graded', score: 8 }), sub('6')]);

  it('lists each assignment once and counts each score once, however many times the groups were captured', async () => {
    const twice = [
      rec('dashboardCards', null, [card('1', 'Biology')]),
      { ...rec('assignmentGroups', 1, groupBody, T0), url: 'https://school.test/api/v1/courses/1/assignment_groups?include[]=assignments' },
      { ...rec('assignmentGroups', 1, groupBody, T0 + 1), url: 'https://school.test/api/v1/courses/1/assignment_groups?include[]=assignments&include[]=submission' },
      subs,
    ];
    const api = createExtensionApi(snap(twice));
    const groups = await api.getAssignmentGroups(1);
    expect(groups).toHaveLength(1);
    expect(groups[0].assignments?.map((a) => a.id)).toEqual([5, 6]);
    const bio = (await api.getCourses())[0];
    // 8 of 10 graded, once. Counted twice it would still be 80 % here, so check the points too.
    expect(bio.enrollments?.find((e) => e.type === 'student')?.computed_current_score).toBeCloseTo(80);
    const model = (await import('../../lib/grades')).toModel(groups);
    expect(model.items).toHaveLength(2);
  });

  it('lists module items once too', async () => {
    const items = [{ id: '30', module_id: '20', title: 'Read', type: 'Page', position: 1 }];
    const s = snap([
      rec('modules', 1, [{ id: '20', name: 'Unit', position: 1 }]),
      rec('moduleItems', 1, items, T0, 'https://school.test/api/v1/courses/1/modules/20/items?a=1'),
      rec('moduleItems', 1, items, T0 + 1, 'https://school.test/api/v1/courses/1/modules/20/items?a=2'),
    ]);
    expect((await createExtensionApi(s).getModules(1))[0].items).toHaveLength(1);
  });
});

describe('matching the API: posted dates, missing flags and the upcoming window', () => {
  const card9 = { id: '9', originalName: 'Calculus', assetString: 'course_9' };
  const grades = rec('gradesPage', 9, {
    assignment_groups: [{ id: '70', assignments: [{ id: '700', points_possible: 10 }, { id: '701', points_possible: 10, due_at: new Date(Date.now() + 3 * 86400e3).toISOString() }, { id: '702', points_possible: 10, due_at: new Date(Date.now() + 10 * 86400e3).toISOString() }] }],
    submissions: [{ assignment_id: '700', score: null, workflow_state: 'unsubmitted' }],
    assignments: [{ id: '700', name: 'Team formation' }, { id: '701', name: 'Soon' }, { id: '702', name: 'Later' }],
  }, T0, 'https://school.test/courses/9#page:gradesPage');
  const planner = rec('plannerItems', null, [
    { plannable_type: 'assignment', plannable_id: '700', course_id: '9', plannable: { created_at: '2026-09-27T10:00:00Z', title: 'Team formation' }, submissions: { missing: true, late: false } },
  ], T0, 'https://school.test/api/v1/planner/items');
  const api = createExtensionApi(snap([rec('dashboardCards', null, [card9]), grades, planner]));

  it('takes the posted date and Canvas\'s missing flag from planner items', async () => {
    const a = (await api.getAssignments(9)).find((x) => x.id === 700);
    expect(a).toMatchObject({ created_at: '2026-09-27T10:00:00Z', submission: { missing: true, late: false } });
  });

  it('lists as upcoming only what is due within the next week, as the API does', async () => {
    expect((await api.getUpcoming()).map((e) => e.title)).toEqual(['Soon']);
  });
});

describe('class statistics that do not add up are left out', () => {
  it('keeps statistics in order and drops misread ones', () => {
    expect(sensibleStatistics({ min: 0, lower_q: 3.75, median: 6.88, upper_q: 9.56, max: 10, mean: 6.17 })).toBeTruthy();
    // "6.88" read as 688: the median is above the high score.
    expect(sensibleStatistics({ min: 0, lower_q: 375, median: 688, upper_q: 956, max: 10, mean: 617 })).toBeUndefined();
    expect(sensibleStatistics({ min: 8, lower_q: 9, median: 9, upper_q: 10, max: 10, mean: 93 })).toBeUndefined(); // mean out of range
    expect(sensibleStatistics({ min: 1, max: 9, mean: 5 })).toBeUndefined(); // no median
  });
});

describe('review fixes: statistics against points, planner flags with no submission', () => {
  it('drops statistics that are all misread by the same factor (6.88 read as 688 on a 10-point assignment)', () => {
    const scaled = { min: 0, lower_q: 375, median: 688, upper_q: 956, max: 1000, mean: 617 };
    expect(sensibleStatistics(scaled)).toBeTruthy(); // in order, so only the points can tell
    expect(sensibleStatistics(scaled, 10)).toBeUndefined();
    expect(sensibleStatistics({ min: 0, lower_q: 3.75, median: 6.88, upper_q: 9.56, max: 10, mean: 6.17 }, 10)).toBeTruthy();
    expect(sensibleStatistics({ min: 0, lower_q: 8, median: 11, upper_q: 12, max: 12, mean: 10 }, 10)).toBeTruthy(); // extra credit
  });

  it('keeps Canvas\'s missing flag from planner items even when no submission was captured', async () => {
    const card9 = { id: '9', originalName: 'Calculus', assetString: 'course_9' };
    const groups = rec('assignmentGroups', 9, [{ id: '70', name: 'G', position: 1, group_weight: 0, assignments: [{ ...assignment('700', 'Set', dueOld), course_id: '9' }] }], T0, 'https://school.test/api/v1/courses/9/assignment_groups');
    const planner = rec('plannerItems', null, [{ plannable_type: 'assignment', plannable_id: '700', course_id: '9', plannable: {}, submissions: { missing: true } }], T0, 'https://school.test/api/v1/planner/items');
    const [a] = await createExtensionApi(snap([rec('dashboardCards', null, [card9]), groups, planner])).getAssignments(9);
    expect(a.submission).toEqual({ assignment_id: 700, missing: true });
  });
});
