import { afterEach, describe, expect, it, vi } from 'vitest';
import { installFetch, json } from '../../test/fakeFetch';
import { createCanvasApi } from './createCanvasApi';

// What the assignment and units pages added: peer review and rubric assessments (api/canvas/assignments.ts: a
// classmate's work, comments on it, the rubric filled in for it or for one's own work) and mastery paths
// (api/canvas/modules.ts).

afterEach(() => vi.unstubAllGlobals());

const api = () => createCanvasApi({ baseUrl: 'https://school.test', token: 'T' });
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
