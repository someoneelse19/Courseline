// Courses and groups endpoints (past and future courses, invitations, favorites, groups, personal files).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { installFetch, json } from '../../test/fakeFetch';
import { createCanvasApi } from './createCanvasApi';
import { CanvasApiError } from '../client';

afterEach(() => vi.unstubAllGlobals());

const api = () => createCanvasApi({ baseUrl: 'https://school.test', token: 'T' });
const err = (status: number, message: string) => new Response(JSON.stringify({ errors: [{ message }] }), { status });
const refuse = (status: number) => new Response(JSON.stringify({ errors: [{ message: 'no' }] }), { status });

describe('getOtherCourses', () => {
  it('asks for past courses with their term and drops date-restricted stubs', async () => {
    const { calls } = installFetch(({ url }) =>
      url.pathname === '/api/v1/courses' ? json([{ id: 1, name: 'Old Bio', term: { name: 'Spring' } }, { id: 2, access_restricted_by_date: true }]) : undefined,
    );
    expect((await api().getOtherCourses('completed')).map((c) => c.id)).toEqual([1]);
    expect(calls[0].url.searchParams.get('enrollment_state')).toBe('completed');
    expect(calls[0].url.searchParams.getAll('include[]')).toEqual(['term']);
    expect(calls).toHaveLength(1); // no invitations to look up for past courses
  });

  it('gives a future course the enrollment id of its invitation, so it can be accepted', async () => {
    installFetch(({ url }) => {
      if (url.pathname === '/api/v1/courses') return json([{ id: 5, name: 'Chem' }, { id: 6, name: 'Physics' }]);
      if (url.pathname === '/api/v1/users/self/enrollments') {
        expect(url.searchParams.getAll('state[]')).toEqual(['invited', 'creation_pending']);
        return json([{ id: 900, course_id: 5, enrollment_state: 'invited' }]);
      }
    });
    expect(await api().getOtherCourses('invited_or_pending')).toEqual([{ id: 5, name: 'Chem', invitation: { enrollmentId: 900 } }, { id: 6, name: 'Physics' }]);
  });

  it('still lists future courses when the enrollments cannot be read', async () => {
    installFetch(({ url }) => (url.pathname === '/api/v1/courses' ? json([{ id: 5, name: 'Chem' }]) : refuse(403)));
    expect(await api().getOtherCourses('invited_or_pending')).toEqual([{ id: 5, name: 'Chem' }]);
  });
});

describe('answerInvitation', () => {
  it('posts accept or reject for the enrollment', async () => {
    const { calls } = installFetch(({ init }) => (init?.method === 'POST' ? json({ success: true }) : undefined));
    await api().answerInvitation(5, 900, true);
    await api().answerInvitation(5, 900, false);
    expect(calls.map((c) => c.url.pathname)).toEqual(['/api/v1/courses/5/enrollments/900/accept', '/api/v1/courses/5/enrollments/900/reject']);
  });
});

describe('favorites', () => {
  it('reads is_favorite from the course list, and only trusts an explicit true', async () => {
    const { calls } = installFetch(({ url }) =>
      url.pathname === '/api/v1/courses' ? json([{ id: 1, name: 'A', is_favorite: true }, { id: 2, name: 'B', is_favorite: false }, { id: 3, name: 'C' }]) : undefined,
    );
    expect(await api().getFavoriteCourseIds()).toEqual([1]);
    expect(calls[0].url.searchParams.getAll('include[]')).toEqual(['favorites']);
  });

  it('stars with POST and unstars with DELETE', async () => {
    const { calls } = installFetch(() => json({}));
    await api().setFavoriteCourse(4, true);
    await api().setFavoriteCourse(4, false);
    expect(calls.map((c) => `${c.init?.method} ${c.url.pathname}`)).toEqual(['POST /api/v1/users/self/favorites/courses/4', 'DELETE /api/v1/users/self/favorites/courses/4']);
  });
});

describe('groups', () => {
  it('lists the student’s groups with their menus', async () => {
    const { calls } = installFetch(({ url }) => (url.pathname === '/api/v1/users/self/groups' ? json([{ id: 7, name: 'Lab team', tabs: [{ id: 'home' }] }]) : undefined));
    expect(await api().getMyGroups()).toEqual([{ id: 7, name: 'Lab team', tabs: [{ id: 'home' }] }]);
    expect(calls[0].url.searchParams.getAll('include[]')).toEqual(['tabs']);
  });

  it('answers null for a part of a group Canvas refuses, and throws other failures', async () => {
    installFetch(({ url }) => (url.pathname.endsWith('/files') ? refuse(403) : url.pathname.endsWith('/users') ? refuse(404) : refuse(500)));
    expect(await api().getGroupFiles(7)).toBeNull();
    expect(await api().getGroupMembers(7)).toBeNull();
    await expect(api().getGroupPages(7)).rejects.toThrow();
  });

  it('sorts a group’s announcements newest first', async () => {
    const { calls } = installFetch(({ url }) =>
      url.pathname === '/api/v1/groups/7/discussion_topics'
        ? json([{ id: 1, title: 'Old', posted_at: '2026-09-01T00:00:00Z' }, { id: 2, title: 'New', posted_at: '2026-10-01T00:00:00Z' }])
        : undefined,
    );
    expect((await api().getGroupAnnouncements(7))!.map((p) => p.id)).toEqual([2, 1]);
    expect(calls[0].url.searchParams.get('only_announcements')).toBe('true');
  });
});

describe('personal files', () => {
  it('reads the root folder of the student’s files, then its folders and files', async () => {
    const { calls } = installFetch(({ url }) => {
      if (url.pathname === '/api/v1/users/self/folders/root') return json({ id: 30, name: 'my files' });
      if (url.pathname === '/api/v1/folders/30/folders') return json([{ id: 31, name: 'Notes' }]);
      if (url.pathname === '/api/v1/folders/30/files') return json([{ id: 77, display_name: 'a.pdf' }]);
    });
    const root = await api().getRootFolder('users/self');
    expect(root.id).toBe(30);
    expect((await api().getSubfolders(30)).map((f) => f.name)).toEqual(['Notes']);
    expect((await api().getFolderFiles(30)).map((f) => f.id)).toEqual([77]);
    expect(calls.map((c) => c.url.pathname)).toHaveLength(3);
  });
});

describe('joining, leaving and adding files to a group', () => {
  it('joins as the student, leaves, and uploads through the group’s own slot', async () => {
    const { calls } = installFetch(
      ({ url }) => (url.pathname === '/api/v1/groups/34/memberships' ? json({ id: 1, group_id: 34, workflow_state: 'accepted' }) : undefined),
      ({ url }) => (url.pathname === '/api/v1/groups/34/users/self' ? json({}) : undefined),
      ({ url }) => (url.pathname === '/api/v1/groups/34/files' ? json({ upload_url: 'https://storage.test/u', upload_params: {} }) : undefined),
      ({ url }) => (url.host === 'storage.test' ? json({ id: 12 }, { status: 201 }) : undefined),
    );
    expect((await api().joinGroup(34)).workflow_state).toBe('accepted');
    await api().leaveGroup(34);
    expect((await api().uploadGroupFile(34, new File(['x'], 'plan.pdf'))).id).toBe(12);
    expect(calls.map((c) => [c.init?.method ?? 'GET', c.url.pathname]).slice(0, 3)).toEqual([
      ['POST', '/api/v1/groups/34/memberships'],
      ['DELETE', '/api/v1/groups/34/users/self'],
      ['POST', '/api/v1/groups/34/files'],
    ]);
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({ user_id: 'self' });
  });
});

describe('getOutcomeHistory', () => {
  it("asks for the student's results on one outcome and names what each was on, newest first", async () => {
    const { calls } = installFetch(({ url }) =>
      url.pathname === '/api/v1/courses/3/outcome_results'
        ? json({
            outcome_results: [
              { id: 1, score: 2, possible: 4, submitted_or_assessed_at: '2026-10-01T10:00:00Z', links: { alignment: 'assignment_7' } },
              { id: 2, score: 3, possible: 4, submitted_or_assessed_at: '2026-11-01T10:00:00Z', links: { alignment: 'assignment_8' } },
              { id: 3, score: null },
            ],
            linked: { alignments: [{ id: 'assignment_7', name: 'Essay 1', html_url: 'https://school.test/courses/3/assignments/7' }, { id: 'assignment_8', name: 'Essay 2' }] },
          })
        : undefined,
    );
    expect(await api().getOutcomeHistory(3, 5, 11)).toEqual([
      { id: '2', score: 3, possible: 4, assessedAt: '2026-11-01T10:00:00Z', on: 'Essay 2', url: undefined },
      { id: '1', score: 2, possible: 4, assessedAt: '2026-10-01T10:00:00Z', on: 'Essay 1', url: 'https://school.test/courses/3/assignments/7' },
      { id: '3', score: null, possible: undefined, assessedAt: undefined, on: undefined, url: undefined },
    ]);
    expect(calls[0].url.searchParams.getAll('user_ids[]')).toEqual(['5']);
    expect(calls[0].url.searchParams.getAll('outcome_ids[]')).toEqual(['11']);
    expect(calls[0].url.searchParams.getAll('include[]')).toEqual(['alignments']);
  });

  it('is null where the school refuses past results to students', async () => {
    installFetch(() => refuse(403));
    expect(await api().getOutcomeHistory(3, 5, 11)).toBeNull();
  });
});

describe('getOutcomeResults', () => {
  it('asks for the student’s own rollup and pairs each outcome with its score, mastery and rating', async () => {
    const { calls } = installFetch(({ url }) =>
      url.pathname === '/api/v1/courses/9/outcome_rollups'
        ? json({
            rollups: [{ scores: [{ score: 3, links: { outcome: 11 } }, { score: 2, links: { outcome: '12' } }] }],
            linked: {
              outcomes: [
                { id: 11, title: 'Lab safety', mastery_points: 3, points_possible: 4, ratings: [{ description: 'Exceeds', points: 4 }, { description: 'Meets', points: 3 }, { description: 'Below', points: 0 }] },
                { id: 12, title: 'x', display_name: 'Graphs', mastery_points: 3, points_possible: 4 },
                { id: 13, title: 'Statistics' },
              ],
            },
          })
        : undefined,
    );
    expect(await api().getOutcomeResults(9, 42)).toEqual([
      { id: 11, title: 'Lab safety', score: 3, points_possible: 4, mastery_points: 3, mastered: true, rating: 'Meets' },
      { id: 12, title: 'Graphs', score: 2, points_possible: 4, mastery_points: 3, mastered: false, rating: undefined },
      { id: 13, title: 'Statistics', score: null, points_possible: undefined, mastery_points: undefined, mastered: null, rating: undefined },
    ]);
    expect(calls[0].url.searchParams.getAll('user_ids[]')).toEqual(['42']);
    expect(calls[0].url.searchParams.getAll('include[]')).toEqual(['outcomes']);
  });

  it('is null when Canvas refuses the student, and still fails on other errors', async () => {
    installFetch(() => err(403, 'user not authorized to perform that action'));
    expect(await api().getOutcomeResults(9, 42)).toBeNull();
    installFetch(() => err(500, 'boom'));
    await expect(api().getOutcomeResults(9, 42)).rejects.toBeInstanceOf(CanvasApiError);
  });
});

describe('getConferences and getCollaborations', () => {
  it('unwraps the conferences list', async () => {
    installFetch(({ url }) => (url.pathname === '/api/v1/courses/9/conferences' ? json({ conferences: [{ id: 5, title: 'Office hours' }] }) : undefined));
    expect(await api().getConferences(9)).toEqual([{ id: 5, title: 'Office hours' }]);
  });

  it('lists collaborations', async () => {
    installFetch(({ url }) => (url.pathname === '/api/v1/courses/9/collaborations' ? json([{ id: 6, title: 'Lab report' }]) : undefined));
    expect(await api().getCollaborations(9)).toEqual([{ id: 6, title: 'Lab report' }]);
  });

  it('are null when the feature is off at the school', async () => {
    installFetch(() => err(404, 'The specified resource does not exist.'));
    expect(await api().getConferences(9)).toBeNull();
    expect(await api().getCollaborations(9)).toBeNull();
  });
});

// modules-links
