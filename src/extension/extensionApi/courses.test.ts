import { describe, expect, it } from 'vitest';
import { coverage, courseUpdatedAt, createExtensionApi, failingKinds, freshnessByType, knownCourses, lastUpdatedAt, normalizeIds, pinnedIds } from './index';
import { assignment, base, dueFuture, rec, snap, T0 } from './fixtures';

describe('normalizeIds', () => {
  it('turns numeric id strings into numbers, deeply, and leaves everything else', () => {
    expect(normalizeIds({ id: '5', course_id: '1', lti_context_id: 'abc', name: '12', nested: [{ user_id: '9' }] })).toEqual({
      id: 5,
      course_id: 1,
      lti_context_id: 'abc',
      name: '12',
      nested: [{ user_id: 9 }],
    });
  });
});

describe('courses and coverage', () => {
  it('merges sources, flags concluded, and takes names from the dashboard', () => {
    const s = snap([
      ...base,
      rec('userCourses', null, [{ id: 3, name: 'Old Course', workflow_state: 'completed' }, { id: 2, name: 'History (list)', workflow_state: 'available' }]),
    ]);
    const courses = knownCourses(s);
    expect(courses.find((c) => c.id === 3)).toMatchObject({ concluded: true, name: 'Old Course' });
    expect(courses.find((c) => c.id === 2)).toMatchObject({ concluded: false, name: 'History' });
  });

  it('measures coverage against current courses only, naming the missing ones', () => {
    const s = snap([...base, rec('userCourses', null, [{ id: 3, name: 'Old', workflow_state: 'completed' }])]);
    const c = coverage(s);
    expect(c).toMatchObject({ total: 2, synced: 1 });
    expect(c.missing.map((m) => m.name)).toEqual(['History']);
  });

  it('counts and lists upcoming work for pinned courses only, while the course list still has every current course', async () => {
    const s = snap([
      ...base,
      rec('userCourses', null, [{ id: 7, name: 'Not pinned', workflow_state: 'available' }]),
      rec('assignmentGroups', 7, [{ id: '70', name: 'G', position: 1, group_weight: 0, assignments: [assignment('77', 'Hidden', dueFuture, { course_id: '7' })] }]),
    ]);
    expect([...(pinnedIds(s) ?? [])].sort()).toEqual([1, 2]);
    expect(coverage(s).total).toBe(2);
    const api = createExtensionApi(s);
    // Settings must be able to list every course to choose from.
    expect((await api.getCourses()).map((c) => c.id).sort()).toEqual([1, 2, 7]);
    expect((await api.getUpcoming()).map((u) => u.title)).not.toContain('Hidden');
  });

  it('the courses chosen in the app win over the dashboard', async () => {
    const s = snap(
      [
        ...base,
        rec('userCourses', null, [{ id: 7, name: 'Chosen', workflow_state: 'available' }]),
        rec('assignmentGroups', 7, [{ id: '70', name: 'G', position: 1, group_weight: 0, assignments: [assignment('77', 'Chosen work', dueFuture, { course_id: '7' })] }]),
      ],
      {},
      [7],
    );
    expect([...(pinnedIds(s) ?? [])]).toEqual([7]);
    expect(coverage(s)).toMatchObject({ total: 1, synced: 1 });
    expect((await createExtensionApi(s).getUpcoming()).map((u) => u.title)).toEqual(['Chosen work']);
  });

  it('has no pinned set until a dashboard was captured, so everything current is used', () => {
    const s = snap([rec('userCourses', null, [{ id: 7, name: 'A', workflow_state: 'available' }])]);
    expect(pinnedIds(s)).toBeNull();
    expect(coverage(s).total).toBe(1);
  });

  it('knows when a course and the whole set were last captured', () => {
    const s = snap([rec('course', 1, { id: 1 }, T0), rec('assignmentGroups', 1, [], T0 + 5000), rec('course', 2, { id: 2 }, T0 + 9000)]);
    expect(courseUpdatedAt(s, 1)).toBe(T0 + 5000);
    expect(courseUpdatedAt(s, 99)).toBeNull();
    expect(lastUpdatedAt(s)).toBe(T0 + 9000);
    expect(lastUpdatedAt(snap([]))).toBeNull();
  });

  it('lists kinds whose latest response was unexpected', () => {
    const s = snap([], {
      assignments: { ok: 2, badShape: 1, lastOkAt: 1, lastBadAt: 5 },
      modules: { ok: 2, badShape: 1, lastOkAt: 9, lastBadAt: 5 },
    });
    expect(failingKinds(s)).toEqual(['assignments']);
  });
});

describe('freshnessByType', () => {
  const NOW = T0 + 3 * 3600e3;
  const find = (list: ReturnType<typeof freshnessByType>, key: string) => list.find((f) => f.key === key);

  it('reports the newest capture per kind of data for one course, and flags missing core types', () => {
    const s = snap([
      ...base.map((r) => ({ ...r, capturedAt: T0 })),
      rec('assignments', 1, [], T0 + 3600e3),
      rec('modules', 1, [], T0 - 30 * 3600e3),
    ]);
    const list = freshnessByType(s, 1, NOW);
    expect(find(list, 'assignments')).toMatchObject({ updatedAt: T0 + 3600e3, stale: false, core: true });
    expect(find(list, 'grades')).toMatchObject({ updatedAt: T0, stale: false });
    expect(find(list, 'units')).toMatchObject({ stale: true });
    expect(find(list, 'pages')).toMatchObject({ updatedAt: null, core: true });
    expect(find(list, 'upcoming')).toBeUndefined(); // account-wide, not shown for one course
    expect(find(list, 'files')).toBeUndefined(); // optional and never captured
  });

  it('across courses it uses the pinned ones only, and includes account-wide data', () => {
    const s = snap([
      ...base,
      rec('plannerItems', null, [], T0 + 1000),
      rec('courseSubmissions', 9, [], T0 + 2000), // not pinned: must not make grades look fresher
    ]);
    const list = freshnessByType(s, null, NOW);
    expect(find(list, 'upcoming')).toMatchObject({ updatedAt: T0 + 1000 });
    expect(find(list, 'grades')?.updatedAt).toBe(T0);
  });
});
