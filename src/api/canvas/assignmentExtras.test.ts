import { afterEach, describe, expect, it, vi } from 'vitest';
import { installFetch, json } from '../../test/fakeFetch';
import { createCanvasApi } from './createCanvasApi';

// What the assignment and units pages added: peer review and rubric assessments (api/canvas/assignments.ts: a
// classmate's work, comments on it, the rubric filled in for it or for one's own work) and mastery paths
// (api/canvas/modules.ts).

afterEach(() => vi.unstubAllGlobals());

const api = () => createCanvasApi({ baseUrl: 'https://school.test', token: 'T' });
const err = (status: number, message: string) => new Response(JSON.stringify({ errors: [{ message }] }), { status });
const body = (init: RequestInit | undefined) => JSON.parse(String(init?.body));

describe("a classmate's work", () => {
  it('reads it by user id, or by anonymous id when the reviews are anonymous, with the comments', async () => {
    const { calls } = installFetch(({ url }) => (url.pathname.includes('/assignments/2/') ? json({ id: 70, workflow_state: 'submitted', body: '<p>hi</p>' }) : undefined));
    expect((await api().getClassmateSubmission(1, 2, { userId: 7 })).id).toBe(70);
    await api().getClassmateSubmission(1, 2, { anonymousId: 'aB 3' });
    expect(calls.map((c) => c.url.pathname)).toEqual(['/api/v1/courses/1/assignments/2/submissions/7', '/api/v1/courses/1/assignments/2/anonymous_submissions/aB%203']);
    expect(calls[0].url.searchParams.getAll('include[]')).toEqual(['submission_comments']);
  });

  it('comments on it with a PUT to the same address', async () => {
    const { calls } = installFetch(({ url }) => (url.pathname.includes('/submissions/') || url.pathname.includes('/anonymous_submissions/') ? json({}) : undefined));
    await api().postPeerReviewComment(1, 2, { userId: 7 }, 'Nice intro');
    await api().postPeerReviewComment(1, 2, { anonymousId: 'xY' }, 'Good');
    expect(calls.map((c) => [c.init?.method, c.url.pathname])).toEqual([
      ['PUT', '/api/v1/courses/1/assignments/2/submissions/7'],
      ['PUT', '/api/v1/courses/1/assignments/2/anonymous_submissions/xY'],
    ]);
    expect(body(calls[0].init)).toEqual({ comment: { text_comment: 'Nice intro' } });
  });
});

describe('assessWithRubric', () => {
  it("sends a peer review as Canvas's criterion_<id> rows, leaving out empty fields", async () => {
    const { calls } = installFetch(({ url }) => (url.pathname.includes('/rubric_associations/31/rubric_assessments') ? json({ id: 5 }) : undefined));
    await api().assessWithRubric(1, 31, { userId: 7 }, 'peer_review', {
      _a1: { points: 4, rating_id: 'r1', comments: '  Clear  ' },
      _b2: { points: null, rating_id: null, comments: '' },
      _c3: { points: 0, rating_id: 'r9' },
    });
    expect(calls[0].init?.method).toBe('POST');
    expect(calls[0].url.pathname).toBe('/api/v1/courses/1/rubric_associations/31/rubric_assessments');
    expect(body(calls[0].init)).toEqual({
      rubric_assessment: { user_id: 7, assessment_type: 'peer_review', criterion__a1: { points: 4, rating_id: 'r1', comments: 'Clear' }, criterion__c3: { points: 0, rating_id: 'r9' } },
    });
  });

  it('changes an earlier assessment with a PUT, and names an anonymous classmate by anonymous id', async () => {
    const { calls } = installFetch(({ url }) => (url.pathname.includes('/rubric_assessments') ? json({ id: 5 }) : undefined));
    await api().assessWithRubric(1, 31, { anonymousId: 'xY' }, 'peer_review', { _a1: { points: 2 } }, 5);
    expect(calls[0].init?.method).toBe('PUT');
    expect(calls[0].url.pathname).toBe('/api/v1/courses/1/rubric_associations/31/rubric_assessments/5');
    expect(body(calls[0].init).rubric_assessment).toEqual({ anonymous_id: 'xY', assessment_type: 'peer_review', criterion__a1: { points: 2 } });
  });

  it('sends a self-assessment for the student themselves', async () => {
    const { calls } = installFetch(({ url }) => (url.pathname.includes('/rubric_assessments') ? json({ id: 6 }) : undefined));
    await api().assessWithRubric(1, 31, { userId: 9 }, 'self_assessment', { _a1: { points: 3, rating_id: 'r2' } });
    expect(body(calls[0].init).rubric_assessment).toMatchObject({ user_id: 9, assessment_type: 'self_assessment' });
  });
});

describe('getRubricAssessments', () => {
  it("reads a submission's filled-in rubrics by its id, keyed by criterion", async () => {
    const { calls } = installFetch(({ url }) =>
      url.pathname === '/api/graphql'
        ? json({
            data: {
              legacyNode: {
                rubricAssessmentsConnection: {
                  nodes: [
                    { _id: '40', assessmentType: 'self_assessment', assessor: { _id: '9' }, assessmentRatings: [{ points: 3, comments: 'ok', description: 'Good', criterion: { _id: '_a1' } }, { points: null, criterion: null }] },
                    { _id: '41', assessmentType: 'peer_review', assessor: null, assessmentRatings: [] },
                  ],
                },
              },
            },
          })
        : undefined,
    );
    expect(await api().getRubricAssessments(70)).toEqual([
      { id: 40, type: 'self_assessment', assessorId: 9, scores: { _a1: { points: 3, comments: 'ok', description: 'Good' } } },
      { id: 41, type: 'peer_review', assessorId: null, scores: {} },
    ]);
    expect(body(calls[0].init).variables).toEqual({ id: '70' });
  });

  it('gives none when Canvas refuses, so the page falls back to the teacher’s rubric alone', async () => {
    installFetch(({ url }) => (url.pathname === '/api/graphql' ? json({ errors: [{ message: "Field 'rubricAssessmentsConnection' doesn't exist" }] }) : undefined));
    expect(await api().getRubricAssessments(70)).toEqual([]);
  });
});

describe('mastery paths', () => {
  it("reads a unit's mastery paths by item, from the unit's own items list", async () => {
    const paths = { locked: false, assignment_sets: [{ id: 1 }], selected_set_id: null };
    const { calls } = installFetch(({ url }) => (url.pathname === '/api/v1/courses/1/modules/4/items' ? json([{ id: 9, mastery_paths: paths }, { id: 10 }]) : undefined));
    expect(await api().getMasteryPaths(1, 4)).toEqual({ 9: paths });
    expect(calls[0].url.searchParams.getAll('include[]')).toEqual(['mastery_paths']);
  });

  it('chooses a set with the item it follows', async () => {
    const { calls } = installFetch(({ url }) => (url.pathname.endsWith('/select_mastery_path') ? json({ assignments: [] }) : undefined));
    await api().selectMasteryPath(1, 4, 9, 2);
    expect(calls[0].init?.method).toBe('POST');
    expect(calls[0].url.pathname).toBe('/api/v1/courses/1/modules/4/items/9/select_mastery_path');
    expect(body(calls[0].init)).toEqual({ assignment_set_id: 2 });
  });
});

describe('My files', () => {
  it('reads the quota and every folder', async () => {
    const { calls } = installFetch(({ url }) =>
      url.pathname === '/api/v1/users/self/files/quota' ? json({ quota: 100, quota_used: 5 }) : url.pathname === '/api/v1/users/self/folders' ? json([{ id: 1, name: 'my files' }]) : undefined,
    );
    expect(await api().getFileQuota()).toEqual({ quota: 100, quota_used: 5 });
    expect((await api().getAllFolders('users/self')).length).toBe(1);
    expect(calls).toHaveLength(2);
  });

  it('renames and moves with a PUT (a clashing name gets a number), and deletes a folder with what is in it', async () => {
    const { calls } = installFetch(({ url }) => (url.pathname.startsWith('/api/v1/files/') || url.pathname.startsWith('/api/v1/folders/') ? json({ id: 1 }) : undefined));
    await api().updateFile(9, { name: 'final.docx' });
    await api().updateFolder(2, { parent_folder_id: 4 });
    await api().deleteFile(9);
    await api().deleteFolder(2);
    await api().createFolder(7, 'Labs');
    expect(calls.map((c) => [c.init?.method, `${c.url.pathname}${c.url.search}`])).toEqual([
      ['PUT', '/api/v1/files/9'],
      ['PUT', '/api/v1/folders/2'],
      ['DELETE', '/api/v1/files/9'],
      ['DELETE', '/api/v1/folders/2?force=true'],
      ['POST', '/api/v1/folders/7/folders'],
    ]);
    expect(body(calls[0].init)).toEqual({ name: 'final.docx', on_duplicate: 'rename' });
    expect(body(calls[4].init)).toEqual({ name: 'Labs' });
  });

  it('uploads into a folder through its own upload slot', async () => {
    const { calls } = installFetch(
      ({ url }) => (url.pathname === '/api/v1/folders/7/files' ? json({ upload_url: 'https://storage.test/u', upload_params: {} }) : undefined),
      ({ url }) => (url.host === 'storage.test' ? json({ id: 12 }, { status: 201 }) : undefined),
    );
    expect((await api().uploadToFolder(7, new File(['x'], 'notes.txt'))).id).toBe(12);
    expect(body(calls[0].init)).toMatchObject({ name: 'notes.txt', on_duplicate: 'rename' });
  });
});

describe('editing pages', () => {
  it("saves a page's body, reads its versions and restores one, in a course or a group", async () => {
    const { calls } = installFetch(({ url }) => (url.pathname.includes('/pages/') ? json(url.pathname.endsWith('/revisions') ? [{ revision_id: 2 }] : {}) : undefined));
    await api().updatePage('courses/1', 'lab notes', '<p>x</p>');
    await api().getPageRevisions('groups/5', 'plan');
    await api().getPageRevision('courses/1', 'lab notes', 2);
    await api().revertPage('courses/1', 'lab notes', 2);
    expect(calls.map((c) => [c.init?.method ?? 'GET', c.url.pathname])).toEqual([
      ['PUT', '/api/v1/courses/1/pages/lab%20notes'],
      ['GET', '/api/v1/groups/5/pages/plan/revisions'],
      ['GET', '/api/v1/courses/1/pages/lab%20notes/revisions/2'],
      ['POST', '/api/v1/courses/1/pages/lab%20notes/revisions/2'],
    ]);
    expect(body(calls[0].init)).toEqual({ wiki_page: { body: '<p>x</p>' } });
  });
});

describe('getAssignmentGroups', () => {
  const group = { id: 1, name: 'HW', position: 1, group_weight: 30, assignments: [] };

  it('retries without score_statistics when this Canvas rejects it', async () => {
    const { calls } = installFetch(({ url }) =>
      url.searchParams.getAll('include[]').includes('score_statistics') ? err(400, 'invalid include') : json([group]),
    );
    expect(await api().getAssignmentGroups(7)).toHaveLength(1);
    expect(calls).toHaveLength(2);
    expect(calls[1].url.searchParams.getAll('include[]')).toEqual(['assignments', 'submission']);
    expect(calls[0].url.searchParams.get('scope_assignments_to_student')).toBe('true');
  });

  it('does not retry on a real failure like a permission error', async () => {
    const { calls } = installFetch(() => err(403, 'denied'));
    await expect(api().getAssignmentGroups(7)).rejects.toMatchObject({ kind: 'forbidden' });
    expect(calls).toHaveLength(1);
  });
});

describe('getAssignment', () => {
  it('asks for the class statistics, and retries without them when this Canvas rejects them', async () => {
    const { calls } = installFetch(({ url }) =>
      url.searchParams.getAll('include[]').includes('score_statistics') ? err(400, 'invalid include') : json({ id: 5, name: 'Set 1' }),
    );
    expect(await api().getAssignment(7, 5)).toMatchObject({ id: 5 });
    expect(calls[0].url.searchParams.getAll('include[]')).toEqual(['submission', 'score_statistics']);
    expect(calls[1].url.searchParams.getAll('include[]')).toEqual(['submission']);
  });
});

describe('getCourseQuizzes', () => {
  it('lists the classic quizzes, practice ones included', async () => {
    installFetch(({ url }) => (url.pathname === '/api/v1/courses/9/quizzes' ? json([{ id: 1, title: 'Warm-up', quiz_type: 'practice_quiz' }]) : undefined));
    expect(await api().getCourseQuizzes(9)).toEqual([{ id: 1, title: 'Warm-up', quiz_type: 'practice_quiz' }]);
  });
  it('is null when the Quizzes tab is hidden', async () => {
    installFetch(({ url }) => (url.pathname === '/api/v1/courses/9/quizzes' ? err(404, 'disabled') : undefined));
    expect(await api().getCourseQuizzes(9)).toBeNull();
  });
});

describe('grading periods', () => {
  it('reads the periods out of Canvas’s wrapper, by start date', async () => {
    installFetch(({ url }) =>
      url.pathname === '/api/v1/courses/7/grading_periods'
        ? json({ grading_periods: [{ id: 2, title: 'Q2', start_date: '2026-11-01T00:00:00Z' }, { id: 1, title: 'Q1', start_date: '2026-09-01T00:00:00Z' }] })
        : undefined,
    );
    expect((await api().getGradingPeriods(7)).map((p) => p.id)).toEqual([1, 2]);
  });

  it('gives [] when the course has none', async () => {
    installFetch(() => json({ grading_periods: [] }));
    expect(await api().getGradingPeriods(7)).toEqual([]);
  });

  it('asks for one period’s assignment groups, and your grade in that period', async () => {
    const { calls } = installFetch(({ url }) =>
      url.pathname.endsWith('/enrollments') ? json([{ type: 'StudentEnrollment', grades: { current_score: 88.5, current_grade: 'B+' } }]) : json([]),
    );
    await api().getAssignmentGroups(7, 3);
    expect(calls[0].url.searchParams.get('grading_period_id')).toBe('3');
    expect(await api().getPeriodGrades(7, 3)).toEqual({ current_score: 88.5, current_grade: 'B+' });
    const q = calls[1].url.searchParams;
    expect([q.get('user_id'), q.getAll('type[]'), q.get('grading_period_id')]).toEqual(['self', ['StudentEnrollment'], '3']);
  });

  it('asks every course for the current period’s scores and the letters-only setting', async () => {
    const { calls } = installFetch(() => json({ id: 7, name: 'Bio' }));
    await api().getCourse(7);
    expect(calls[0].url.searchParams.getAll('include[]')).toEqual(['total_scores', 'term', 'current_grading_period_scores', 'restrict_quantitative_data']);
  });
});

// --- Grades area: letter grading schemes ---

describe('grading standards', () => {
  const scheme = [{ name: 'B', value: 0.8 }, { name: 'A', value: 0.9 }, { name: 'F', value: 0 }];
  it('reads the course’s standard, letters from the highest bound down', async () => {
    installFetch(({ url }) => (url.pathname === '/api/v1/courses/7/grading_standards/5' ? json({ id: 5, title: 'Letters', grading_scheme: scheme }) : undefined));
    expect((await api().getGradingStandard(7, 5))?.grading_scheme.map((r) => r.name)).toEqual(['A', 'B', 'F']);
  });

  it('falls back to the list of visible standards when the single one is refused', async () => {
    const { calls } = installFetch(({ url }) =>
      url.pathname === '/api/v1/courses/7/grading_standards/5'
        ? new Response(JSON.stringify({ status: 'unauthorized', errors: [{ message: 'user not authorized to perform that action' }] }), { status: 401 })
        : url.pathname === '/api/v1/courses/7/grading_standards'
          ? json([{ id: 4, grading_scheme: [{ name: 'X', value: 0 }] }, { id: 5, grading_scheme: scheme }])
          : undefined,
    );
    expect((await api().getGradingStandard(7, 5))?.id).toBe(5);
    expect(calls).toHaveLength(2);
  });

  it('gives null when Canvas refuses both, or the scheme is empty', async () => {
    installFetch(() => new Response('{}', { status: 403 }));
    expect(await api().getGradingStandard(7, 5)).toBeNull();
    installFetch(() => json({ id: 5, grading_scheme: [] }));
    expect(await api().getGradingStandard(7, 5)).toBeNull();
  });
});

// --- gaps/assignments ---------------------------------------------------------------------------------------------------

describe('assignment page extras', () => {
  it('reads the peer reviews assigned to the student, keeping anonymous ones nameless', async () => {
    const { calls } = installFetch(({ url }) =>
      url.pathname === '/api/graphql'
        ? json({
            data: {
              assignment: {
                assessmentRequestsForCurrentUser: [
                  { _id: '11', workflowState: 'assigned', available: true, anonymousId: null, anonymizedUser: { _id: '7', name: 'Ana' } },
                  { _id: '12', workflowState: 'completed', available: true, anonymousId: 'xY1z', anonymizedUser: null },
                ],
              },
            },
          })
        : undefined,
    );
    expect(await api().getPeerReviewTasks(5)).toEqual([
      { id: '11', workflowState: 'assigned', available: true, userId: 7, userName: 'Ana' },
      { id: '12', workflowState: 'completed', available: true, anonymousId: 'xY1z' },
    ]);
    expect(JSON.parse(String(calls[0].init?.body)).variables).toEqual({ id: '5' });
  });

  it('reads whether the rubric takes a self-assessment', async () => {
    installFetch(({ url }) => (url.pathname === '/api/graphql' ? json({ data: { assignment: { rubricSelfAssessmentEnabled: true, canUpdateRubricSelfAssessment: false, rubricAssociation: { _id: '31' } } } }) : undefined));
    expect(await api().getRubricSelfAssessment(5)).toEqual({ enabled: true, canUpdate: false, associationId: 31 });
    installFetch(({ url }) => (url.pathname === '/api/graphql' ? json({ data: { assignment: { rubricSelfAssessmentEnabled: false, canUpdateRubricSelfAssessment: false, rubricAssociation: null } } }) : undefined));
    expect((await api().getRubricSelfAssessment(5)).associationId).toBeNull();
  });

  it('posts a comment with attached files, uploaded to the comment slot first', async () => {
    const { calls } = installFetch(
      ({ url }) => (url.pathname === '/api/v1/courses/1/assignments/2/submissions/99/comments/files' ? json({ upload_url: 'https://storage.test/u', upload_params: {} }) : undefined),
      ({ url }) => (url.host === 'storage.test' ? json({ id: 8 }, { status: 201 }) : undefined),
      ({ url }) => (url.pathname === '/api/v1/courses/1/assignments/2/submissions/99' ? json({}) : undefined),
    );
    const file = await api().uploadSubmissionCommentFile(1, 2, 99, new File(['x'], 'notes.txt'));
    await api().postSubmissionComment(1, 2, 99, 'see attached', [file.id]);
    const put = calls.find((c) => c.init?.method === 'PUT')!;
    expect(JSON.parse(String(put.init?.body))).toEqual({ comment: { text_comment: 'see attached', file_ids: [8] } });
  });

  it('submits a website address', async () => {
    const { calls } = installFetch(() => json({ workflow_state: 'submitted' }));
    await api().submitAssignment(1, 2, { submission_type: 'online_url', url: 'https://example.org/work' });
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({ submission: { submission_type: 'online_url', url: 'https://example.org/work' } });
  });
});

describe('getSubmittedFiles', () => {
  it('lists the files of every attempt of the student’s submissions in the course, newest first, once each', async () => {
    const file = (id: number, name: string) => ({ id, display_name: name, url: `https://school.test/files/${id}/download?verifier=v` });
    const { calls } = installFetch(({ url }) =>
      url.pathname === '/api/v1/courses/1/students/submissions'
        ? json([
            {
              assignment_id: 7,
              attempt: 2,
              submission_history: [
                { attempt: 1, submitted_at: '2026-11-01T10:00:00Z', attachments: [file(70, 'draft.pdf')] },
                { attempt: 2, submitted_at: '2026-11-03T10:00:00Z', attachments: [file(71, 'final.pdf')] },
              ],
            },
            // No history: the submission itself is the only attempt; a file it shares with another is listed once.
            { assignment_id: 8, attempt: 1, submitted_at: '2026-11-02T10:00:00Z', attachments: [file(80, 'lab.xlsx'), file(70, 'draft.pdf')] },
            { assignment_id: 9, workflow_state: 'unsubmitted', submission_history: [{ attempt: null }] },
          ])
        : undefined,
    );
    const list = await api().getSubmittedFiles(1);
    expect(calls[0].url.searchParams.getAll('student_ids[]')).toEqual(['self']);
    expect(calls[0].url.searchParams.getAll('include[]')).toEqual(['submission_history']);
    expect(list.map((f) => [f.file.display_name, f.assignmentId, f.attempt])).toEqual([
      ['final.pdf', 7, 2],
      ['lab.xlsx', 8, 1],
      ['draft.pdf', 7, 1],
    ]);
  });
});

describe('group assignments', () => {
  it('reads the student’s group for an assignment, and sends a comment to the whole group', async () => {
    const { calls } = installFetch(({ url }) =>
      url.pathname === '/api/v1/courses/1/assignments/5/users/9/group_members' ? json([{ id: 9, name: 'Sam' }, { id: 5, name: 'Ana' }]) : url.pathname === '/api/v1/courses/1/assignments/5/submissions/9' ? json({}) : undefined,
    );
    expect((await api().getAssignmentTeammates(1, 5, 9)).map((m) => m.name)).toEqual(['Sam', 'Ana']);
    await api().postSubmissionComment(1, 5, 9, 'Hi team', [], { group: true });
    expect(JSON.parse(String(calls[1].init?.body))).toEqual({ comment: { text_comment: 'Hi team', group_comment: true } });
    await api().postSubmissionComment(1, 5, 9, 'Just me');
    expect(JSON.parse(String(calls[2].init?.body))).toEqual({ comment: { text_comment: 'Just me' } });
  });
});

describe('getCustomGradeStatuses', () => {
  it('reads the course’s statuses from GraphQL, and gives none when Canvas refuses', async () => {
    installFetch(({ url }) => (url.pathname === '/api/graphql' ? json({ data: { course: { customGradeStatusesConnection: { nodes: [{ _id: '3', name: 'Incomplete', color: '#c00' }] } } } }) : undefined));
    expect(await api().getCustomGradeStatuses(1)).toEqual([{ id: 3, name: 'Incomplete', color: '#c00' }]);
    vi.unstubAllGlobals();
    installFetch(({ url }) => (url.pathname === '/api/graphql' ? json({ errors: [{ message: "Field 'customGradeStatusesConnection' doesn't exist" }] }) : undefined));
    expect(await api().getCustomGradeStatuses(1)).toEqual([]);
  });
});
