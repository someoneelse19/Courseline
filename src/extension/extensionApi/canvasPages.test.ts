import { describe, expect, it } from 'vitest';
import type { CapturedRecord } from '../bridge';
import { createExtensionApi, freshnessByType, gradesPageGroups, hiddenSections, modulesFromPage } from './index';
import { card, dueFuture, dueOld, rec, snap, T0 } from './fixtures';

// What the extension reads from Canvas's own pages (ENV and the grades table), for a course whose school hides the
// Assignments, Modules, Pages and Files tabs: only Home, Announcements, Grades and People are in its menu.
describe('a course read from its pages, with tabs the school hides', () => {
  const page = (kind: string, body: unknown, at = T0) => rec(kind, 9, body, at, `https://school.test/courses/9#page:${kind}`);
  const nav = page('courseNav', { tabs: ['/courses/9', '/courses/9/announcements', '/courses/9/grades', '/courses/9/users'].map((href) => ({ href, label: href })) });
  const grades = page('gradesPage', {
    assignment_groups: [
      { id: '70', group_weight: 40, rules: {}, assignments: [{ id: '700', points_possible: 10, due_at: dueOld, submission_types: ['online_upload'], omit_from_final_grade: false }] },
      { id: '71', group_weight: 60, rules: {}, assignments: [{ id: '701', points_possible: 20, due_at: dueFuture, submission_types: ['none'] }] },
      { id: '72', group_weight: 0, rules: {}, assignments: [] },
    ],
    submissions: [
      { assignment_id: '700', score: 8, workflow_state: 'graded', excused: false },
      { assignment_id: '701', score: null, workflow_state: 'unsubmitted', excused: false },
    ],
    assignments: [
      { id: '700', name: 'Problem set 1', html_url: 'https://school.test/courses/9/assignments/700', assignment_group_id: '70' },
      { id: '701', name: 'Midterm', html_url: 'https://school.test/courses/9/assignments/701', assignment_group_id: '71' },
    ],
    group_names: { '70': 'Homework', '71': 'Exams' },
  });
  const records = [rec('dashboardCards', null, [card('9', 'Calculus')]), nav, grades];
  const api = createExtensionApi(snap(records));

  it('builds the gradebook from the Grades page: names, weights, points and scores', async () => {
    const groups = await api.getAssignmentGroups(9);
    expect(groups.map((g) => [g.name, g.group_weight, g.assignments?.map((a) => a.name)])).toEqual([
      ['Homework', 40, ['Problem set 1']],
      ['Exams', 60, ['Midterm']],
      ['Assignment group', 0, []],
    ]);
    expect(groups[0].assignments?.[0]).toMatchObject({ id: 700, points_possible: 10, submission: { score: 8, workflow_state: 'graded' } });
    expect((await api.getAssignments(9)).map((a) => a.name)).toEqual(['Problem set 1', 'Midterm']);
  });

  it('works out the grade from it (graded work only, weights rescaled)', async () => {
    const course = await api.getCourse(9);
    expect(course.enrollments?.find((e) => e.type === 'student')?.computed_current_score).toBeCloseTo(80);
  });

  it('knows which tabs the school hides, and says so instead of "not synced"', async () => {
    expect([...hiddenSections(snap(records), 9)].sort()).toEqual(['assignments', 'discussions', 'files', 'modules', 'pages', 'quizzes', 'syllabus']);
    await expect(api.getModules(9)).rejects.toMatchObject({ kind: 'hidden', message: expect.stringMatching(/Units is not in this course’s Canvas menu/) });
    expect(await api.getCourseFiles(9)).toBeNull(); // as the API answers a hidden Files area: only files in units
    await expect(api.getCourseSyllabus(9)).rejects.toMatchObject({ kind: 'hidden' });
    await expect(api.getAnnouncements(9)).rejects.toThrow(/not been synced/); // shown in the menu, just not opened yet
    const fresh = freshnessByType(snap(records), 9);
    expect(fresh.find((f) => f.key === 'units')).toMatchObject({ updatedAt: null, hidden: true });
    expect(fresh.find((f) => f.key === 'assignments')).toMatchObject({ updatedAt: T0 });
    expect(fresh.find((f) => f.key === 'grades')?.hidden).toBeUndefined();
  });

  it('assumes nothing is hidden before the course menu was captured', () => {
    expect(hiddenSections(snap([grades]), 9).size).toBe(0);
  });

  it('serves the syllabus read from the syllabus page', async () => {
    const withSyllabus = createExtensionApi(snap([...records.filter((r) => r !== nav), page('syllabus', { syllabus_body: '<p>Outline</p>' })]));
    expect((await withSyllabus.getCourseSyllabus(9)).syllabus_body).toBe('<p>Outline</p>');
  });

  it('never blanks a field an API capture already had', () => {
    const [g] = gradesPageGroups({ assignment_groups: [{ id: '1', assignments: [{ id: '2' }] }], submissions: [], assignments: [] });
    expect(g).not.toHaveProperty('name');
    expect(g.assignments?.[0]).not.toHaveProperty('name');
  });
});

describe('more read from the page: modules, files, who is signed in, missing/late and class statistics', () => {
  const page = (kind: string, body: unknown, at = T0, courseId: number | null = 9) =>
    rec(kind, courseId, body, at, courseId ? `https://school.test/courses/${courseId}#page:${kind}` : `https://school.test/#page:${kind}`);
  const card = { id: '9', originalName: 'Calculus (C1)', longName: 'Calculus (C1) - CALC', shortName: 'Calculus (C1)', courseCode: 'CALC', term: 'Fall', assetString: 'course_9' };

  it('turns the Modules page into units, mapping Canvas model names to item types and page ids to slugs', () => {
    const body = {
      modules: [
        {
          id: '50',
          name: 'Unit 1',
          position: 1,
          items: [
            { id: '500', canvas_type: 'ContextModuleSubHeader', content_id: '0', title: 'Theory', indent: 0, position: 1 },
            { id: '501', canvas_type: 'Attachment', content_id: '77', title: 'Notes.pdf', indent: 1, position: 2, html_url: 'https://school.test/courses/9/modules/items/501' },
            { id: '502', canvas_type: 'WikiPage', content_id: '88', title: 'Welcome', indent: 0, position: 3 },
            { id: '503', canvas_type: 'ExternalUrl', content_id: '1', title: 'Teams', external_url: 'https://teams.example', indent: 0, position: 4 },
          ],
        },
      ],
    };
    const [unit] = modulesFromPage(body, 9, new Map([[88, 'welcome']]));
    expect(unit).toMatchObject({ id: 50, name: 'Unit 1', items_count: 4 });
    expect(unit.items?.map((i) => [i.type, i.content_id, i.page_url, i.external_url, i.indent])).toEqual([
      ['SubHeader', undefined, undefined, undefined, 0],
      ['File', 77, undefined, undefined, 1],
      ['Page', 88, 'welcome', undefined, 0],
      ['ExternalUrl', undefined, undefined, 'https://teams.example', 0],
    ]);
  });

  it('serves units from the Modules page when no API module list was captured', async () => {
    const api = createExtensionApi(
      snap([
        rec('dashboardCards', null, [card]),
        page('modulesPage', { modules: [{ id: '50', name: 'Unit 1', position: 1, items: [{ id: '501', canvas_type: 'Attachment', content_id: '77', title: 'Notes.pdf', position: 1 }] }] }),
      ]),
    );
    expect((await api.getModules(9)).map((m) => [m.name, m.items?.length])).toEqual([['Unit 1', 1]]);
  });

  it('lists the files the Files page loaded folder by folder, only for this course', async () => {
    const file = (id: string, course: string) => ({ id, display_name: `f${id}.pdf`, size: 10, context_asset_string: `course_${course}`, updated_at: '2026-10-01T00:00:00Z' });
    const folder = { id: '3', name: 'course files', full_name: 'course files', context_asset_string: 'course_9' };
    const records = [rec('dashboardCards', null, [card]), rec('other', null, [file('1', '9'), file('2', '8'), folder], T0, 'https://school.test/api/v1/folders/4/all')];
    records[1].route = 'GET /folders/:id/all';
    const files = await createExtensionApi(snap(records)).getCourseFiles(9);
    expect(files?.map((f) => [f.id, f.display_name])).toEqual([[1, 'f1.pdf']]);
  });

  it('says files are not synced (not hidden) when the Files tab is shown but was never opened', async () => {
    const nav = page('courseNav', { tabs: ['/courses/9', '/courses/9/files'].map((href) => ({ href })) });
    await expect(createExtensionApi(snap([rec('dashboardCards', null, [card]), nav])).getCourseFiles(9)).rejects.toThrow(/not been synced/);
    const hiddenNav = page('courseNav', { tabs: [{ href: '/courses/9' }] });
    expect(await createExtensionApi(snap([rec('dashboardCards', null, [card]), hiddenNav])).getCourseFiles(9)).toBeNull();
  });

  it('greets the student by the name Canvas shows, and names courses as the API does', async () => {
    const api = createExtensionApi(snap([rec('dashboardCards', null, [card]), page('currentUser', { id: '42', display_name: 'Ada L' }, T0, null)]));
    expect(await api.getProfile()).toMatchObject({ id: 42, name: 'Ada L' });
    expect(await api.getCourse(9)).toMatchObject({ name: 'Calculus (C1)', course_code: 'CALC', term: { name: 'Fall' } });
  });

  it('keeps fields the Grades page lacks from an older capture, and adds missing, late and class statistics', async () => {
    const older = rec('courseSubmissions', 9, [{ id: 's1', assignment_id: '700', submitted_at: '2026-10-02T00:00:00Z', graded_at: '2026-10-03T00:00:00Z', score: 5, workflow_state: 'graded' }], T0 - 1000, 'https://school.test/api/v1/courses/9/students/submissions');
    const grades = page('gradesPage', {
      assignment_groups: [{ id: '70', group_weight: 0, rules: {}, assignments: [{ id: '700', points_possible: 10 }, { id: '701', points_possible: 10, due_at: dueOld }] }],
      submissions: [
        { assignment_id: '700', score: 8, workflow_state: 'graded', excused: false },
        { assignment_id: '701', score: null, workflow_state: 'unsubmitted', excused: false },
      ],
      assignments: [
        { id: '700', name: 'Set 1', late: true, missing: false, score_statistics: { mean: 6, median: 7, max: 10, min: 1, upper_q: 8, lower_q: 4 } },
        { id: '701', name: 'Set 2', late: false, missing: true },
      ],
      group_names: { '70': 'Homework' },
    });
    const api = createExtensionApi(snap([rec('dashboardCards', null, [card]), older, grades]));
    const [group] = await api.getAssignmentGroups(9);
    const [a700, a701] = group.assignments ?? [];
    expect(a700).toMatchObject({ course_id: 9, score_statistics: { median: 7 }, submission: { score: 8, late: true, submitted_at: '2026-10-02T00:00:00Z', graded_at: '2026-10-03T00:00:00Z' } });
    expect(a701.submission).toMatchObject({ missing: true, score: null });
  });
});

describe('a restricted course: each assignment read from its own page', () => {
  const at4 = (kind: string, body: unknown, at = T0) => rec(kind, 4, body, at, `https://school.test/courses/4#page:${kind}`);
  // The live school's menu for such a course: Home, Announcements, Grades, People.
  const nav = at4('courseNav', { tabs: ['/courses/4', '/courses/4/announcements', '/courses/4/grades', '/courses/4/users'].map((href) => ({ href, label: href })) });
  const due41 = '2026-11-20T11:15:00+01:00';
  const due41Utc = '2026-11-20T10:15:00Z'; // as the app keeps it: in UTC
  const grades = at4('gradesPage', {
    assignment_groups: [{ id: '40', group_weight: 0, rules: {}, assignments: [{ id: '41', points_possible: 10, due_at: due41, submission_types: ['online_upload'] }, { id: '42', points_possible: 5, due_at: null, submission_types: ['none'] }] }],
    submissions: [{ assignment_id: '41', score: 7, workflow_state: 'graded' }],
    assignments: [{ id: '41', name: 'Ecuaciones', html_url: 'https://school.test/courses/4/assignments/41', assignment_group_id: '40' }, { id: '42', name: '', assignment_group_id: '40' }],
  });
  const rubric = [{ id: 'c1', description: 'Procedimiento', points: 10, ratings: [{ id: 'r1a', description: 'Completo', points: 10 }] }];
  const page41 = (extra: object = {}, at = T0 + 1000) =>
    at4('assignmentPage', { id: '41', course_id: '4', name: 'Ecuaciones (página)', html_url: 'https://school.test/courses/4/assignments/41', description: '<p>Resuelve los ejercicios.</p>', points_possible: 12, rubric, ...extra }, at);
  const page42 = at4('assignmentPage', { id: '42', course_id: '4', name: 'Práctica', html_url: 'https://school.test/courses/4/assignments/42', description: '' });
  const cards = rec('dashboardCards', null, [card('4', 'Álgebra')]);
  const api = (...more: CapturedRecord[]) => createExtensionApi(snap([cards, nav, grades, ...more]));

  it('fills instructions, points and the rubric from the assignment page, keeping the Grades page due date', async () => {
    const a = await api(page41({ points_possible: undefined })).getAssignment(4, 41);
    expect(a).toMatchObject({ id: 41, name: 'Ecuaciones', description: '<p>Resuelve los ejercicios.</p>', points_possible: 10, due_at: due41Utc });
    expect(a.rubric?.map((c) => c.description)).toEqual(['Procedimiento']);
    expect(a.instructions_unknown).toBeUndefined();
    // The list carries the same, from the page.
    const listed = (await api(page41()).getAssignments(4)).find((x) => x.id === 41);
    expect(listed).toMatchObject({ description: '<p>Resuelve los ejercicios.</p>', due_at: due41Utc, submission: { score: 7 } });
  });

  it('a newer page record beats an older API detail for the instructions, and an older one does not', async () => {
    const detail = (at: number) => rec('assignment', 4, { id: '41', name: 'Ecuaciones', description: '<p>From the API</p>', due_at: '2026-11-20T10:15:00Z' }, at, 'https://school.test/api/v1/courses/4/assignments/41');
    const newerPage = await api(detail(T0), page41({}, T0 + 5000)).getAssignment(4, 41);
    expect(newerPage.description).toBe('<p>Resuelve los ejercicios.</p>');
    expect(newerPage.due_at).toBe('2026-11-20T10:15:00Z'); // the page never carries a date
    const olderPage = await api(detail(T0 + 5000), page41({}, T0)).getAssignment(4, 41);
    expect(olderPage.description).toBe('<p>From the API</p>');
    expect(olderPage.rubric?.[0].id).toBe('c1'); // the API's detail had no rubric: the page's fills it
  });

  it('page title and points only fill gaps (the Grades page values stay); a row with no name gets the page title', async () => {
    const s = api(page41(), page42);
    const a = await s.getAssignment(4, 41);
    expect(a.name).toBe('Ecuaciones');
    expect(a.points_possible).toBe(10);
    const groups = await s.getAssignmentGroups(4);
    expect(groups[0].assignments?.map((x) => x.name)).toEqual(['Ecuaciones', 'Práctica']);
    // Without its page, the unnamed row still gets a placeholder.
    expect((await api().getAssignmentGroups(4))[0].assignments?.[1].name).toBe('Assignment 42');
  });

  it('lists an assignment only its page knows about, due date from planner items, outside the grade', async () => {
    const page43 = at4('assignmentPage', { id: '43', course_id: '4', name: 'Repaso', html_url: 'https://school.test/courses/4/assignments/43', points_possible: 100 });
    const planner = rec('plannerItems', null, [{ plannable_type: 'assignment', plannable_id: '43', course_id: '4', plannable: { title: 'Repaso', due_at: '2026-12-01T09:00:00Z' } }], T0, 'https://school.test/api/v1/planner/items');
    const s = api(page43, planner);
    const listed = await s.getAssignments(4);
    expect(listed.map((x) => x.id)).toEqual([41, 43, 42]); // by due date, undated last
    expect(listed.find((x) => x.id === 43)).toEqual({ id: 43, course_id: 4, name: 'Repaso', html_url: 'https://school.test/courses/4/assignments/43', points_possible: 100, due_at: '2026-12-01T09:00:00Z' });
    expect((await s.getAssignmentGroups(4)).flatMap((g) => g.assignments?.map((x) => x.id))).toEqual([41, 42]);
    const grade = (await s.getCourse(4)).enrollments?.find((e) => e.type === 'student')?.computed_current_score;
    expect(grade).toBeCloseTo(70); // 7 of 10; the 100 points of the page-only assignment are not counted
    expect(await s.getAssignment(4, 43)).toMatchObject({ name: 'Repaso', points_possible: 100 });
    expect((await s.getAssignment(4, 43)).instructions_unknown).toBe(true); // its page had no instructions element
  });

  it('says instructions are not synced (not "none") until a source carried them; an empty description reads as none', async () => {
    const before = await api().getAssignment(4, 41);
    expect(before.description).toBeUndefined();
    expect(before.instructions_unknown).toBe(true);
    const empty = await api(page42).getAssignment(4, 42);
    expect(empty.description).toBe('');
    expect(empty.instructions_unknown).toBeUndefined();
    // An API detail that says "none" (null) is an answer too.
    const none = await api(rec('assignment', 4, { id: '41', name: 'Ecuaciones', description: null }, T0, 'https://school.test/api/v1/courses/4/assignments/41')).getAssignment(4, 41);
    expect(none.instructions_unknown).toBeUndefined();
  });

  it('instructions dropped for a link that works without a login are known to exist, not "not synced yet"', async () => {
    // As stored after stripSensitive: the description is gone and a marker stands in its place.
    const stripped = at4('assignmentPage', { id: '41', course_id: '4', name: 'Ecuaciones', html_url: 'https://school.test/courses/4/assignments/41', description_removed: true }, T0 + 1000);
    const a = await api(stripped).getAssignment(4, 41);
    expect(a.description).toBeUndefined();
    expect(a.description_removed).toBe(true);
    expect(a.instructions_unknown).toBeUndefined();
    // Another source that kept the instructions wins, and the marker goes.
    const detail = rec('assignment', 4, { id: '41', name: 'Ecuaciones', description: '<p>From the API</p>' }, T0, 'https://school.test/api/v1/courses/4/assignments/41');
    const kept = await api(detail, stripped).getAssignment(4, 41);
    expect(kept.description).toBe('<p>From the API</p>');
    expect(kept.description_removed).toBeUndefined();
  });

  it('counts assignment pages as assignments data in the freshness chip', () => {
    const s = snap([cards, nav, page41({}, T0 + 7000)]);
    expect(freshnessByType(s, 4, T0 + 8000).find((f) => f.key === 'assignments')).toMatchObject({ updatedAt: T0 + 7000 });
    expect(freshnessByType(s, 4, T0 + 8000).find((f) => f.key === 'assignments')?.hidden).toBeUndefined();
  });

  it('discussions: an opened page (listPage) means none; a redirect leaves the hidden note; visited alone counts only when the menu shows the tab', async () => {
    const visited = { 'https://school.test/courses/4/discussion_topics': T0, 'https://school.test/courses/4/announcements': T0 };
    // Opened, and the landed page was the list: no discussions.
    const opened = createExtensionApi({ ...snap([cards, nav, at4('listPage', { path: 'discussion_topics' })]), visited });
    expect(await opened.getDiscussions(4)).toEqual([]);
    // Asked for, but Canvas redirected to the course home (no listPage): the menu leaves it out, so it is hidden.
    const redirected = createExtensionApi({ ...snap([cards, nav]), visited });
    await expect(redirected.getDiscussions(4)).rejects.toMatchObject({ kind: 'hidden' });
    // The menu shows Announcements: having opened it is enough (its list sends nothing when empty).
    expect(await redirected.getAnnouncements(4)).toEqual([]);
    // No menu captured: nothing is assumed hidden, so a visit still counts.
    expect(await createExtensionApi({ ...snap([cards]), visited }).getDiscussions(4)).toEqual([]);
  });
});
