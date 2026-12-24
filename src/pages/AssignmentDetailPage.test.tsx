// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Assignment, Submission } from '../api/types';
import { stubPhone } from '../test/phoneScreen';
import { AssignmentDetailPage } from './AssignmentDetailPage';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const data: { assignment?: Assignment; sub?: Submission } = {};
const query = <T,>(d: T | undefined) => ({ data: d, error: undefined, refetch: vi.fn(), loading: false });
vi.mock('../hooks/useCanvasData', () => ({
  useAssignment: () => query(data.assignment),
  useCourse: () => query({ id: 1, name: 'Biology' }),
  useMySubmission: () => query(data.sub),
  useQuizResult: () => query(undefined),
  useSubmissionHistory: () => query(undefined),
}));
vi.mock('../hooks/useReadState', () => ({ useOpenFeedback: () => ({ sub: data.sub, newGrade: false, newCommentIds: new Set(), hasNew: false }) }));
vi.mock('../hooks/useCanvasTab', () => ({ useCanvasTab: () => ({ open: vi.fn(), blocked: false }) }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ source: 'token', baseUrl: 'https://school.test', user: { id: 5 } }), useApi: () => ({}) }));
const afterSubmit = vi.fn();
vi.mock('../hooks/useAfterSubmit', () => ({ useAfterSubmit: () => afterSubmit }));
vi.mock('../components/SubmissionForm', () => ({
  SubmissionForm: ({ onSubmitted }: { onSubmitted: () => void }) => (
    <>
      <button type="button" data-testid="form" onClick={onSubmitted}>
        form
      </button>
      <input data-testid="typed" />
    </>
  ),
}));
vi.mock('../components/AssignmentFeedback', () => ({ FeedbackCard: () => null, PeerReviewsCard: () => null, SubmissionCard: () => null }));
vi.mock('../components/ModuleProgress', () => ({ ModuleItemNav: () => null }));
vi.mock('../components/HtmlContent', () => ({ HtmlContent: ({ html }: { html: string }) => <div>{html}</div> }));

let cleanup: (() => void) | null = null;
afterEach(() => {
  cleanup?.();
  cleanup = null;
  afterSubmit.mockReset();
});

async function render() {
  const el = document.createElement('div');
  document.body.append(el);
  const root = createRoot(el);
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={['/courses/1/assignments/7']}>
        <Routes>
          <Route path="/courses/:courseId/assignments/:assignmentId" element={<AssignmentDetailPage />} />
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

const assignment = (o: Partial<Assignment> = {}): Assignment =>
  ({ id: 7, course_id: 1, name: 'Essay', due_at: null, points_possible: 10, html_url: 'https://school.test/courses/1/assignments/7', submission_types: ['online_upload'], ...o }) as Assignment;

describe('AssignmentDetailPage: the submit card', () => {
  it('has no form for a locked assignment, and says why', async () => {
    data.assignment = assignment({ locked_for_user: true, lock_explanation: 'This assignment was locked Dec 1.' });
    data.sub = { workflow_state: 'unsubmitted' } as Submission;
    const el = await render();
    expect(el.querySelector('[data-testid=form]')).toBeNull();
    expect(el.textContent).toContain('This assignment is locked, so it cannot be submitted now.');
    expect(el.textContent).toContain('This assignment was locked Dec 1.');
  });

  it('shows the form when open, and refreshes every list once something is submitted', async () => {
    data.assignment = assignment();
    data.sub = { workflow_state: 'unsubmitted' } as Submission;
    const el = await render();
    const form = el.querySelector<HTMLButtonElement>('[data-testid=form]')!;
    expect(form).not.toBeNull();
    await act(async () => form.click());
    expect(afterSubmit).toHaveBeenCalledOnce();
  });

  it('keeps the form after an automatic zero when an attempt is left', async () => {
    data.assignment = assignment({ allowed_attempts: 1 });
    data.sub = { workflow_state: 'graded', score: 0, missing: true, attempt: null } as Submission;
    const el = await render();
    expect(el.querySelector('[data-testid=form]')).not.toBeNull();
  });

  it('is blue to Canvas only when that is the only way to hand in', async () => {
    const toCanvas = (el: HTMLElement) => [...el.querySelectorAll('a')].find((a) => a.href === data.assignment!.html_url)!;
    data.assignment = assignment();
    data.sub = { workflow_state: 'unsubmitted' } as Submission;
    const open = toCanvas(await render());
    expect([open.textContent, open.className.includes('bg-accent-600')]).toEqual(['Open in Canvas', false]);
    cleanup!();
    data.assignment = assignment({ submission_types: ['media_recording'] });
    const only = toCanvas(await render());
    expect([only.textContent, only.className.includes('bg-accent-600')]).toEqual(['Submit in Canvas', true]);
  });
});

describe('AssignmentDetailPage: history', () => {
  it('adds the assignment to Courseline’s own history, with its course', async () => {
    localStorage.clear();
    data.assignment = assignment();
    data.sub = { workflow_state: 'unsubmitted' } as Submission;
    await render();
    const visits = JSON.parse(localStorage.getItem('courseline.visits.school.test~5') ?? '[]');
    expect(visits).toMatchObject([{ path: '/courses/1/assignments/7', title: 'Essay', context: 'Biology' }]);
  });
});

describe('AssignmentDetailPage: turning a phone', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('keeps the same form, with what is in it, for work already handed in', async () => {
    const screen = stubPhone();
    data.assignment = assignment();
    data.sub = { workflow_state: 'submitted', submitted_at: '2026-10-01T10:00:00Z', attempt: 1 } as Submission;
    const el = await render();
    const field = () => el.querySelector<HTMLInputElement>('[data-testid=typed]')!;
    const before = field();
    before.value = 'https://my.site';
    await screen.turn(true);
    expect(field()).toBe(before);
    await screen.turn(false);
    expect(field()).toBe(before);
    expect(field().value).toBe('https://my.site');
  });
});
