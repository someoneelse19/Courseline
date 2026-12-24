// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Assignment, PeerReviewTask, RubricAssessmentRecord, Submission } from '../api/types';
import { PeerReviewPage } from './PeerReviewPage';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const data: { assignment?: Assignment; tasks?: PeerReviewTask[]; work?: Submission | null; records?: RubricAssessmentRecord[]; source: string } = { source: 'token' };
const query = <T,>(d: T | undefined) => ({ data: d, error: undefined, refetch: vi.fn(), loading: false });
const asked: { work?: unknown } = {};
vi.mock('../hooks/useCanvasData', () => ({
  useAssignment: () => query(data.assignment),
  usePeerReviewTasks: () => query(data.tasks),
  useClassmateSubmission: (_c: number, _a: number, who: unknown) => {
    asked.work = who;
    return query(data.work ?? undefined);
  },
  useRubricSelfAssessment: () => query({ enabled: false, canUpdate: false, associationId: 31 }),
  useRubricAssessments: () => query(data.records ?? []),
}));
const api = { assessWithRubric: vi.fn(), postPeerReviewComment: vi.fn() };
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ source: data.source, baseUrl: 'https://school.test', user: { id: 9 } }), useApi: () => api }));
const refreshMatching = vi.fn();
vi.mock('../context/DataContext', () => ({ useQueryStore: () => ({ refreshMatching }) }));
vi.mock('../context/FileViewerContext', () => ({ useFileViewer: () => ({ openFile: vi.fn() }) }));
vi.mock('../components/HtmlContent', () => ({ HtmlContent: ({ html }: { html: string }) => <div data-testid="html">{html}</div> }));

let cleanup: (() => void) | null = null;
beforeEach(() => {
  data.source = 'token';
  data.records = [];
  api.assessWithRubric.mockReset().mockResolvedValue({ id: 5 });
  api.postPeerReviewComment.mockReset().mockResolvedValue({});
  refreshMatching.mockReset();
});
afterEach(() => {
  cleanup?.();
  cleanup = null;
});

async function render(path = '/courses/1/assignments/2/peer-reviews/user-7') {
  const el = document.createElement('div');
  document.body.append(el);
  const root = createRoot(el);
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/courses/:courseId/assignments/:assignmentId/peer-reviews/:reviewee" element={<PeerReviewPage />} />
        </Routes>
      </MemoryRouter>,
    ),
  );
  cleanup = () => {
    act(() => root.unmount());
    el.remove();
  };
  return el;
}

const rubric = [
  { id: '_a', description: 'Argument', points: 4, ratings: [{ id: 'a4', description: 'Strong', points: 4 }, { id: 'a0', description: 'Weak', points: 0 }] },
  { id: '_b', description: 'Sources', points: 2, ratings: [{ id: 'b2', description: 'Cited', points: 2 }, { id: 'b0', description: 'None', points: 0 }] },
];
const assignment = (o: Partial<Assignment> = {}) =>
  ({ id: 2, course_id: 1, name: 'Essay', due_at: null, points_possible: 6, html_url: 'https://school.test/courses/1/assignments/2', peer_reviews: true, rubric, ...o }) as Assignment;
const work = (o: Partial<Submission> = {}) =>
  ({ id: 70, workflow_state: 'submitted', submitted_at: '2026-12-01T10:00:00Z', body: '<p>My essay</p>', submission_comments: [{ id: 1, author_id: 9, author_name: 'Me', comment: 'Earlier note', created_at: '2026-12-02T10:00:00Z' }], ...o }) as Submission;
const click = (el: Element | null | undefined) => act(async () => void (el as HTMLElement).click());
const button = (el: HTMLElement, text: string) => [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === text);

describe('PeerReviewPage', () => {
  it("shows the classmate's work, the rubric to fill in and the comments", async () => {
    data.assignment = assignment();
    data.tasks = [{ id: '11', workflowState: 'assigned', available: true, userId: 7, userName: 'Ana' }];
    data.work = work();
    const el = await render();
    expect(asked.work).toEqual({ userId: 7 });
    expect(el.querySelector('h2')?.textContent).toBe('Peer review: Ana');
    expect(el.textContent).toContain('To do');
    expect(el.querySelector('[data-testid=html]')?.textContent).toBe('<p>My essay</p>');
    expect(el.textContent).toContain('Argument');
    expect(el.textContent).toContain('Earlier note');
    expect(el.textContent).toContain('You ·');
    expect(el.querySelector('a[href="https://school.test/courses/1/assignments/2/submissions/7"]')).not.toBeNull();
  });

  it('asks for every criterion, then sends the review and refreshes the review list', async () => {
    data.assignment = assignment();
    data.tasks = [{ id: '11', workflowState: 'assigned', available: true, userId: 7, userName: 'Ana' }];
    data.work = work();
    const el = await render();
    await click(button(el, 'Strong · 4'));
    await click(button(el, 'Submit review'));
    expect(api.assessWithRubric).not.toHaveBeenCalled();
    expect(el.textContent).toContain('Choose a rating for this criterion.');
    await click(button(el, 'Cited · 2'));
    expect(el.textContent).toContain('Total: 6 / 6');
    await click(button(el, 'Submit review'));
    expect(api.assessWithRubric).toHaveBeenCalledWith(1, 31, { userId: 7 }, 'peer_review', { _a: { rating_id: 'a4', points: 4 }, _b: { rating_id: 'b2', points: 2 } }, undefined);
    const refreshed = refreshMatching.mock.calls[0][0] as (key: string) => boolean;
    expect(['peerReviews:2', 'classmateSubmission:1:2:user-7', 'rubricAssessments:70', 'peerReviews:3'].map(refreshed)).toEqual([true, true, true, false]);
  });

  it("shows the student's earlier review, and changes it (a PUT to the same assessment)", async () => {
    data.assignment = assignment();
    data.tasks = [{ id: '11', workflowState: 'completed', available: true, userId: 7, userName: 'Ana' }];
    data.work = work();
    data.records = [{ id: 44, type: 'peer_review', assessorId: 9, scores: { _a: { points: 0, description: 'Weak' }, _b: { points: 2, description: 'Cited' } } }];
    const el = await render();
    expect(el.textContent).toContain('Reviewed');
    expect(button(el, 'Save review')).toBeUndefined();
    await click(button(el, 'Change your review'));
    expect(button(el, 'Weak · 0')?.getAttribute('aria-pressed')).toBe('true');
    await click(button(el, 'Strong · 4'));
    await click(button(el, 'Save review'));
    expect(api.assessWithRubric).toHaveBeenCalledWith(1, 31, { userId: 7 }, 'peer_review', { _a: { points: 4, rating_id: 'a4', comments: '' }, _b: { points: 2, rating_id: 'b2', comments: '' } }, 44);
  });

  it('sends a comment to the classmate, by anonymous id when the reviews are anonymous', async () => {
    data.assignment = assignment({ rubric: undefined });
    data.tasks = [{ id: '12', workflowState: 'assigned', available: true, anonymousId: 'xY' }];
    data.work = work({ submission_comments: [] });
    const el = await render('/courses/1/assignments/2/peer-reviews/anonymous-xY');
    expect(el.querySelector('h2')?.textContent).toBe('Peer review: Anonymous classmate');
    expect(el.textContent).not.toContain('Rubric');
    const box = el.querySelector('textarea')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(box, '  Good structure ');
      box.dispatchEvent(new Event('input', { bubbles: true }));
    });
    // Enter sends, as in every other message box (components/Composer.tsx).
    await act(async () => void box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })));
    expect(api.postPeerReviewComment).toHaveBeenCalledWith(1, 2, { anonymousId: 'xY' }, 'Good structure');
    expect(refreshMatching).toHaveBeenCalled();
  });

  it('says so when nothing is handed in yet, when the link is not a review of theirs, and without a token', async () => {
    data.assignment = assignment();
    data.tasks = [{ id: '11', workflowState: 'assigned', available: false, userId: 7, userName: 'Ana' }];
    data.work = work({ workflow_state: 'unsubmitted', submitted_at: null, body: null });
    let el = await render();
    expect(el.textContent).toContain('They have not submitted anything yet.');
    cleanup?.();
    el = await render('/courses/1/assignments/2/peer-reviews/user-8');
    expect(el.textContent).toContain('This work is not among the peer reviews Canvas gave you.');
    cleanup?.();
    el = await render('/courses/1/assignments/2/peer-reviews/nobody');
    expect(el.textContent).toContain('This peer review link is not one Courseline can open.');
    cleanup?.();
    data.source = 'extension';
    el = await render();
    expect(el.textContent).toContain('Peer reviews need a Canvas access token');
  });
});
