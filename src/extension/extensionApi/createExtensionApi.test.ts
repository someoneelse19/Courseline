import { describe, expect, it } from 'vitest';
import { CanvasApiError } from '../../api/client';
import { createExtensionApi, freshnessByType } from './index';
import { setLanguage } from '../../i18n';
import { assignment, base, card, dueOld, rec, snap, T0 } from './fixtures';

describe('createExtensionApi', () => {
  const api = createExtensionApi(snap(base));

  it('returns current courses with a grade worked out from the captured scores', async () => {
    const courses = await api.getCourses();
    expect(courses.map((c) => c.name)).toEqual(['Biology', 'History']);
    const bio = courses[0];
    expect(bio.id).toBe(1);
    expect(bio.enrollments?.find((e) => e.type === 'student')?.computed_current_score).toBeCloseTo(80); // 8 of 10 graded
  });

  it('lists assignments with ids as numbers, the submission attached and due dates ordered', async () => {
    const list = await api.getAssignments(1);
    expect(list.map((a) => a.id)).toEqual([5, 6, 7]);
    expect(list[0].submission).toMatchObject({ workflow_state: 'graded', score: 8 });
    expect(list[0].course_id).toBe(1);
  });

  it('returns the gradebook groups with submissions inside, and nothing for an unsynced course', async () => {
    const groups = await api.getAssignmentGroups(1);
    expect(groups[0].assignments?.[0].submission?.score).toBe(8);
    expect(await api.getAssignmentGroups(2)).toEqual([]);
    expect(await api.getAssignments(2)).toEqual([]);
  });

  it('upcoming leaves out past and already submitted work', async () => {
    const upcoming = await api.getUpcoming();
    expect(upcoming.map((u) => u.title)).toEqual(['Essay']);
    expect(upcoming[0].context_code).toBe('course_1');
  });

  it('says plainly when one specific thing was never captured', async () => {
    await expect(api.getAssignment(1, 999)).rejects.toMatchObject({ kind: 'not_found' });
    await expect(api.getCourse(404)).rejects.toBeInstanceOf(CanvasApiError);
    await expect(api.getMySubmission(1, 6)).resolves.toMatchObject({ workflow_state: 'unsubmitted' });
  });

  it('refuses writes and file downloads, which need a token', async () => {
    await expect(api.submitAssignment(1, 5, { submission_type: 'online_text_entry', body: 'x' })).rejects.toMatchObject({ kind: 'forbidden' });
    await expect(api.getFile(1)).rejects.toMatchObject({ kind: 'forbidden' });
  });

  it('assembles modules with their items, and pages including the front page', async () => {
    const s = snap([
      ...base,
      rec('modules', 1, [{ id: '20', name: 'Unit 1', position: 1 }]),
      rec('moduleItems', 1, [{ id: '30', module_id: '20', title: 'Read', type: 'Page', position: 1, page_url: 'intro' }], T0, 'https://school.test/api/v1/courses/1/modules/20/items'),
      rec('frontPage', 1, { page_id: '3', url: 'home', title: 'Home', body: '<p>Hi</p>' }),
    ]);
    const a = createExtensionApi(s);
    const modules = await a.getModules(1);
    expect(modules[0].items?.[0]).toMatchObject({ id: 30, module_id: 20, page_url: 'intro' });
    expect((await a.getPages(1)).map((p) => p.url)).toEqual(['home']);
    expect((await a.getPage(1, 'home')).title).toBe('Home');
    expect(await a.getCourseFiles(1)).toBeNull();
  });
});

describe('announcements and discussions from captured pages', () => {
  const url = (q: string) => `https://school.test/api/v1/courses/1/discussion_topics${q}`;
  const announcement = { id: '900', title: 'Welcome', message: '<p>Hi</p>', posted_at: '2026-09-01T00:00:00Z' };
  const discussion = { id: '901', title: 'Week 2', message: '<p>Q</p>', posted_at: '2026-09-08T00:00:00Z', is_announcement: false };

  it('says "not synced" instead of "empty" when that list was never captured', async () => {
    const api = createExtensionApi(snap([]));
    await expect(api.getAnnouncements(1)).rejects.toMatchObject({ kind: 'not_found' });
    await expect(api.getDiscussions(1)).rejects.toMatchObject({ kind: 'not_found' });
  });

  it('keeps the two lists apart by how they were asked for, newest first, with numeric ids', async () => {
    const newer = { ...announcement, id: '902', title: 'Midterm moved', posted_at: '2026-10-01T00:00:00Z' };
    const api = createExtensionApi(
      snap([
        { ...rec('discussions', 1, [announcement, newer]), url: url('?only_announcements=true') },
        { ...rec('discussions', 1, [discussion]), url: url('') },
      ]),
    );
    expect((await api.getAnnouncements(1)).map((x) => [x.id, x.title])).toEqual([[902, 'Midterm moved'], [900, 'Welcome']]);
    expect((await api.getDiscussions(1)).map((x) => [x.id, x.title])).toEqual([[901, 'Week 2']]);
  });

  it('an announcements capture alone leaves discussions "not synced", and the reverse', async () => {
    const onlyAnnouncements = createExtensionApi(snap([{ ...rec('discussions', 1, [announcement]), url: url('?only_announcements=true') }]));
    expect(await onlyAnnouncements.getAnnouncements(1)).toHaveLength(1);
    await expect(onlyAnnouncements.getDiscussions(1)).rejects.toMatchObject({ kind: 'not_found' });
    const onlyDiscussions = createExtensionApi(snap([{ ...rec('discussions', 1, [discussion]), url: url('') }]));
    expect(await onlyDiscussions.getDiscussions(1)).toHaveLength(1);
    await expect(onlyDiscussions.getAnnouncements(1)).rejects.toMatchObject({ kind: 'not_found' });
  });

  it('also reads the account-wide announcements list when it was asked for this course, and only that course', async () => {
    const list = [
      { id: '5', title: 'Mine', posted_at: '2026-10-01T00:00:00Z', context_code: 'course_1' },
      { id: '6', title: 'Not mine', posted_at: '2026-10-02T00:00:00Z', context_code: 'course_2' },
    ];
    const api = createExtensionApi(snap([{ ...rec('announcements', null, list), url: 'https://school.test/api/v1/announcements?context_codes[]=course_1' }]));
    expect((await api.getAnnouncements(1)).map((x) => x.title)).toEqual(['Mine']);
    await expect(api.getAnnouncements(3)).rejects.toMatchObject({ kind: 'not_found' });
  });
});

describe('fixes from review', () => {
  const page = (kind: string, body: unknown, at = T0) => rec(kind, 9, body, at, `https://school.test/courses/9#page:${kind}`);
  const card9 = { id: '9', originalName: 'Calculus', assetString: 'course_9' };

  it('keeps an embedded submission\'s fields when a newer Grades-page copy has fewer', async () => {
    const groupsOld = rec('assignmentGroups', 9, [{ id: '70', name: 'Homework', position: 1, group_weight: 0, assignments: [{ ...assignment('700', 'Set 1', dueOld), course_id: '9', assignment_group_id: '70', submission: { assignment_id: '700', score: 5, submitted_at: '2026-10-02T00:00:00Z', grade: '5', workflow_state: 'graded' } }] }], T0 - 1000, 'https://school.test/api/v1/courses/9/assignment_groups');
    const grades = page('gradesPage', { assignment_groups: [{ id: '70', assignments: [{ id: '700', points_possible: 10 }] }], submissions: [{ assignment_id: '700', score: 8, workflow_state: 'graded' }], assignments: [{ id: '700', name: 'Set 1' }] });
    const [g] = await createExtensionApi(snap([rec('dashboardCards', null, [card9]), groupsOld, grades])).getAssignmentGroups(9);
    expect(g.assignments?.[0].submission).toMatchObject({ score: 8, submitted_at: '2026-10-02T00:00:00Z', grade: '5' });
  });

  it('counts an assignment that moved group only in its newest group', async () => {
    const before = rec('assignmentGroups', 9, [{ id: '70', name: 'A', position: 1, group_weight: 0, assignments: [assignment('700', 'Set 1', dueOld)] }], T0 - 1000, 'https://school.test/api/v1/courses/9/assignment_groups');
    const after = page('gradesPage', { assignment_groups: [{ id: '70', assignments: [] }, { id: '71', assignments: [{ id: '700', points_possible: 10 }] }], submissions: [], assignments: [{ id: '700', name: 'Set 1' }], group_names: { '71': 'B' } });
    const groups = await createExtensionApi(snap([rec('dashboardCards', null, [card9]), before, after])).getAssignmentGroups(9);
    expect(groups.map((g) => [g.name, g.assignments?.map((a) => a.id)])).toEqual([['A', []], ['B', [700]]]);
    expect(groups[1].assignments?.[0].html_url).toBe('https://school.test/courses/1/assignments/700'); // carried over
  });

  it('works a course out once per snapshot, and again when the language changes', async () => {
    const grades = page('gradesPage', { assignment_groups: [{ id: '70', assignments: [] }], submissions: [], assignments: [] });
    const api = createExtensionApi(snap([rec('dashboardCards', null, [card9]), grades]));
    const first = await api.getAssignmentGroups(9);
    expect(await api.getAssignmentGroups(9)).toBe(first); // the same answer, not worked out again
    expect(first[0].name).toBe('Assignment group');
    setLanguage('es');
    try {
      expect((await api.getAssignmentGroups(9))[0].name).toBe('Grupo de tareas');
    } finally {
      setLanguage('en');
    }
  });

  it('dates units and files from the Modules page and the folder listings', () => {
    const listing = rec('folderContents', null, [{ id: '1', display_name: 'a.pdf', size: 1, context_asset_string: 'course_9' }], T0, 'https://school.test/api/v1/folders/3/all');
    const fresh = freshnessByType(snap([rec('dashboardCards', null, [card9]), page('modulesPage', { modules: [] }), listing]), 9);
    expect(fresh.find((f) => f.key === 'units')?.updatedAt).toBe(T0);
    expect(fresh.find((f) => f.key === 'files')?.updatedAt).toBe(T0);
  });

  it('shows a Files tab that is not in the menu as such, even with no files captured', () => {
    const nav = page('courseNav', { tabs: [{ href: '/courses/9' }] });
    expect(freshnessByType(snap([rec('dashboardCards', null, [card9]), nav]), 9).find((f) => f.key === 'files')).toMatchObject({ hidden: true });
  });
});

describe('matching the API: order of courses, files and pages; empty discussions', () => {
  const cards = [{ id: '2', originalName: 'Zoology', assetString: 'course_2' }, { id: '1', originalName: 'Algebra', assetString: 'course_1' }];

  it('lists courses by name, as /courses answers', async () => {
    expect((await createExtensionApi(snap([rec('dashboardCards', null, cards)])).getCourses()).map((c) => c.name)).toEqual(['Algebra', 'Zoology']);
  });

  it('lists files newest first', async () => {
    const listing = rec('folderContents', null, [
      { id: '1', display_name: 'old.pdf', size: 1, context_asset_string: 'course_1', updated_at: '2026-09-01T00:00:00Z' },
      { id: '2', display_name: 'new.pdf', size: 1, context_asset_string: 'course_1', updated_at: '2026-10-01T00:00:00Z' },
    ], T0, 'https://school.test/api/v1/folders/3/all');
    const files = await createExtensionApi(snap([rec('dashboardCards', null, cards), listing])).getCourseFiles(1);
    expect(files?.map((f) => f.display_name)).toEqual(['new.pdf', 'old.pdf']);
  });

  it('puts the front page first, then the pages in the order it links them', async () => {
    const page = (url: string, extra: object = {}) => rec('page', 1, { url, title: url, body: '', ...extra }, T0, `https://school.test/courses/1#page:wikiPage:${url}`);
    const front = rec('frontPage', 1, { url: 'index', title: 'Index', front_page: true, body: '<a href="/courses/1/pages/b">B</a> <a href="/courses/1/pages/a">A</a>' }, T0, 'https://school.test/courses/1#page:wikiPage');
    const pages = await createExtensionApi(snap([rec('dashboardCards', null, cards), page('a'), page('z'), page('b'), front])).getPages(1);
    expect(pages.map((p) => p.url)).toEqual(['index', 'b', 'a', 'z']);
  });

  it('a Discussions page that was opened and loaded nothing means no discussions', async () => {
    const s = { ...snap([rec('dashboardCards', null, cards)]), visited: { 'https://school.test/courses/1/discussion_topics': T0 } };
    expect(await createExtensionApi(s).getDiscussions(1)).toEqual([]);
    await expect(createExtensionApi(snap([rec('dashboardCards', null, cards)])).getDiscussions(1)).rejects.toThrow(/not been synced/);
  });

  it('reads a discussion opened on its own (GraphQL), for its course only', async () => {
    const node = (id: string, course: string, isAnnouncement = false) => ({ data: { legacyNode: { _id: id, title: `T${id}`, message: '<p>m</p>', postedAt: '2026-10-01T00:00:00Z', isAnnouncement, author: { displayName: 'Prof', htmlUrl: `https://school.test/courses/${course}/users/5` } } } });
    const g = (body: unknown) => Object.assign(rec('other', null, body, T0, 'https://school.test/api/graphql'), { route: 'POST /api/graphql GetDiscussionQuery' });
    const s = { ...snap([rec('dashboardCards', null, cards), g(node('10', '1')), g(node('11', '2')), g(node('12', '1', true))]), visited: { 'https://school.test/courses/1/discussion_topics': T0 } };
    const api = createExtensionApi(s);
    expect((await api.getDiscussions(1)).map((d) => [d.id, d.title, d.author?.display_name])).toEqual([[10, 'T10', 'Prof']]);
    expect((await api.getAnnouncements(1)).map((d) => d.id)).toEqual([12]);
  });
});

describe('responses that failed their shape check are kept aside, not used', () => {
  const cards9 = rec('dashboardCards', null, [card('9', 'Calculus')]);
  const groups = rec('assignmentGroups', 9, [{ id: '90', name: 'G', group_weight: 0, assignments: [{ id: '701', name: 'Set 701', points_possible: 10, course_id: '9' }] }]);
  const rejected = (body: unknown, route: string, rejectedAs: string) =>
    Object.assign(rec('other', 9, body, T0 + 1000, 'https://school.test/api/v1/courses/9/assignments/701'), { route, rejectedAs });

  it('no field of an assignment is filled from a rejected body found by its id', async () => {
    const odd = rejected({ id: '701', name: 'Renamed', course_id: '9', description: '<p>From the rejected body</p>', due_at: '2026-11-20T10:15:00Z', unusual: true }, 'GET /courses/:id/assignments/:id', 'assignment');
    const a = await createExtensionApi(snap([cards9, groups, odd])).getAssignment(9, 701);
    expect(a.name).toBe('Set 701');
    expect(a.description).toBeUndefined();
    expect(a.due_at).toBeUndefined();
    // The same body, accepted as an ordinary (unread) response, would have filled them.
    const plain = Object.assign(rec('other', 9, odd.body, T0 + 1000, odd.url), { route: odd.route });
    expect((await createExtensionApi(snap([cards9, groups, plain])).getAssignment(9, 701)).description).toBe('<p>From the rejected body</p>');
  });

  it('nor are people read from a rejected class list', async () => {
    const people = rejected([{ id: '5', name: 'Zoe Prof', enrollments: [{ type: 'TeacherEnrollment' }] }], 'GET /courses/:id/users', 'enrollments');
    expect(await createExtensionApi(snap([cards9, people])).getCourseRecipients(9)).toEqual([]);
  });
});
