// @vitest-environment jsdom
import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Assignment, Submission } from '../api/types';
import { stubPhone } from '../test/phoneScreen';
import { AssignmentDetailPage } from './AssignmentDetailPage';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const query = <T,>(d: T | undefined) => ({ data: d, error: undefined as Error | undefined, refetch: vi.fn(), loading: false });
const data: { assignment?: Assignment; sub?: Submission; hidden?: boolean; history?: ReturnType<typeof query<unknown>>; result?: ReturnType<typeof query<unknown>> } = {};
vi.mock('../hooks/useCanvasData', () => ({
  useAssignment: () => query(data.assignment),
  useCourse: () => query({ id: 1, name: 'Biology' }),
  useMySubmission: () => ({ ...query(data.sub), loading: !data.sub }),
  useQuizResult: () => data.result ?? query(undefined),
  useResultsHidden: () => !!data.hidden,
  useSubmissionHistory: () => data.history ?? query(undefined),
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
vi.mock('../components/AssignmentFeedback', () => ({ FeedbackCard: () => null, PeerReviewsCard: () => null, SubmissionCard: ({ children }: { children?: ReactNode }) => <section>Your submission{children}</section> }));
vi.mock('../components/ModuleProgress', () => ({ ModuleItemNav: () => null }));
vi.mock('../components/HtmlContent', () => ({ HtmlContent: ({ html }: { html: string }) => <div>{html}</div> }));

let cleanup: (() => void) | null = null;
afterEach(() => {
  cleanup?.();
  cleanup = null;
  afterSubmit.mockReset();
  data.history = data.result = data.hidden = undefined;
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

describe('AssignmentDetailPage: a classic quiz\u2019s question results', () => {
  const quiz = () => assignment({ submission_types: ['online_quiz'], quiz_id: 60 });
  const line = 'Question results';
  it('keep their line until they are there, or until Canvas says there are none', async () => {
    data.assignment = quiz();
    data.sub = { workflow_state: 'graded', score: 2, attempt: 1 } as Submission;
    expect((await render()).textContent).toContain(line); // the attempts are loading
    cleanup?.();
    data.history = query([]);
    expect((await render()).textContent).toContain(line); // the results are
    cleanup?.();
    data.result = query(null);
    expect((await render()).textContent).not.toContain(line);
    cleanup?.();
    data.result = { ...query(undefined), error: new Error('refused') };
    expect((await render()).textContent).not.toContain(line);
  });

  it('have no line when the quiz is known never to show them', async () => {
    data.assignment = quiz();
    data.sub = { workflow_state: 'graded', score: 2, attempt: 1 } as Submission;
    data.hidden = true;
    expect((await render()).textContent).not.toContain(line);
  });

  it('have no line for other work', async () => {
    data.assignment = assignment();
    data.sub = { workflow_state: 'submitted', attempt: 1 } as Submission;
    expect((await render()).textContent).not.toContain(line);
  });
});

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

describe('AssignmentDetailPage: the top of the page', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  const isAfter = (a: Element, b: Element) => !!(b.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING);
  const toCanvas = (el: HTMLElement) => [...el.querySelectorAll('a')].find((a) => a.href === data.assignment!.html_url);
  const todo = { workflow_state: 'unsubmitted' } as Submission;

  it.each([
    [['on_paper'], 'Hand in on paper'],
    [['none'], 'No submission'],
    [['not_graded'], 'No submission'],
  ])('has no button to submit work that is %s, only the way to Canvas', async (submission_types, words) => {
    data.assignment = assignment({ submission_types });
    data.sub = todo;
    const el = await render();
    expect(el.textContent).toContain(words);
    expect(el.textContent).not.toContain('Submit');
    expect(toCanvas(el)!.textContent).toBe('Open in Canvas');
  });

  it.each([
    ['online_quiz', 'Open quiz'],
    ['external_tool', 'Open activity'],
    ['media_recording', 'Submit in Canvas'],
  ])('keeps the button of %s, on a phone under the facts', async (type, words) => {
    const find = (el: HTMLElement) => [...el.querySelectorAll('button, a')].find((b) => b.textContent === words)!;
    data.assignment = assignment({ submission_types: [type] });
    data.sub = todo;
    const wide = await render();
    expect(isAfter(wide.querySelector('ul')!, find(wide))).toBe(true);
    cleanup!();
    stubPhone();
    const el = await render();
    expect(isAfter(find(el), el.querySelector('ul')!)).toBe(true);
  });

  it.each([
    [200, 'title'], // the word, the status and the icon fit on the line
    [150, 'icon'], // the word and the icon
    [110, 'facts'], // only the word
  ])('on a phone %s px wide keeps the words of the title whole', async (width, place) => {
    stubPhone();
    data.assignment = assignment({ name: 'Presentation' });
    data.sub = todo;
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(width);
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
      return this.querySelector('a') ? 36 : 40;
    });
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ width: 100 } as DOMRect);
    const el = await render();
    const line = el.querySelector('h2')!.parentElement!;
    const facts = el.querySelector('ul')!;
    expect((place === 'title' ? line : facts).textContent).toContain('To do');
    expect((place === 'facts' ? facts : line).contains(toCanvas(el)!)).toBe(true);
  });

  it('watches the title’s width also when the window becomes a phone’s later', async () => {
    const watched = new Set<Element>();
    vi.stubGlobal('ResizeObserver', class {
      seen: Element[] = [];
      observe(el: Element) { this.seen.push(el); watched.add(el); }
      unobserve() {}
      disconnect() { this.seen.forEach((el) => watched.delete(el)); }
    });
    const screen = stubPhone();
    await screen.turn(true); // opened wide
    data.assignment = assignment();
    data.sub = todo;
    const el = await render();
    const row = () => el.querySelector('h2')!.parentElement!;
    for (let i = 0; i < 2; i++) {
      await screen.turn(false);
      expect(watched.has(row())).toBe(true);
      await screen.turn(true);
      expect([...watched].filter((w) => !w.isConnected)).toEqual([]);
    }
  });

  it.each([false, true])('has no "Your submission" until there is something in it (on a phone: %s)', async (phone) => {
    if (phone) stubPhone();
    const has = async (sub?: Partial<Submission>) => {
      data.assignment = assignment();
      data.sub = sub as Submission;
      const found = (await render()).textContent!.includes('Your submission');
      cleanup!();
      return found;
    };
    expect(await has(todo)).toBe(false);
    expect(await has(undefined)).toBe(false); // still loading
    expect(await has({ ...todo, missing: true })).toBe(false); // the status says it
    expect(await has({ ...todo, redo_request: true })).toBe(true);
    expect(await has({ workflow_state: 'submitted', attempt: 1 })).toBe(true);
    expect(await has({ workflow_state: 'graded', score: 0, missing: true })).toBe(true);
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
