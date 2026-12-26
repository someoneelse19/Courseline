import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, vi } from 'vitest';
import { act, bodyEnded, it } from '../../test/oneAtATime';
import { question } from '../../test/question';
import { CanvasApiError } from '../../api/client';
import type { Quiz, QuizQuestion, QuizSubmission } from '../../api/types';
import { watchQuietFocus } from '../../lib/quietFocus';
import { QuizTakePage } from './QuizTakePage';
import { forgetAttempts, TYPING_PAUSE_MS } from './useAnswerSaver';

// Taking a classic quiz: the start screen, an attempt answered and handed in, and the quizzes sent to Canvas.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// The long ones go through minutes of a quiz in half seconds, five times over: on a busy computer more than the usual 5 s.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

const api = {
  startQuizAttempt: vi.fn(),
  answerQuizQuestions: vi.fn(async () => ({})),
  flagQuizQuestion: vi.fn(async () => ({})),
  completeQuizAttempt: vi.fn(),
  getQuizTimeLeft: vi.fn(async () => ({ time_left: 600 })),
  uploadQuizFile: vi.fn(),
  getMyQuizSubmissions: vi.fn(async (): Promise<unknown[]> => []),
};
const store = { refreshStartingWith: vi.fn(), refreshMatching: vi.fn() };
let source = 'token';
vi.mock('../../context/AuthContext', () => ({ useApi: () => api, useAuth: () => ({ source, baseUrl: 'https://school.test' }) }));
vi.mock('../../context/DataContext', () => ({ useQueryStore: () => store }));
vi.mock('../../hooks/useRecordVisit', () => ({ useRecordVisit: () => {} }));
vi.mock('../../components/HtmlContent', () => ({ HtmlContent: ({ html }: { html: string }) => <div>{html.replace(/<[^>]*>/g, '')}</div> }));
vi.mock('../../components/ToolCard', () => ({ ToolCard: ({ url }: { url: string }) => <a href={url}>open in canvas</a> }));
// The real editor (Tiptap) has its own tests; a plain box that holds HTML stands in for it.
vi.mock('../../components/RichTextEditor', () => ({
  RichTextEditor: ({ value, onChange }: { value: string; onChange: (html: string) => void }) => <textarea data-testid="editor" defaultValue={value} onChange={(e) => onChange(e.target.value)} />,
}));

const loaded = <T,>(data: T) => ({ data, error: undefined, loading: false, refetch: vi.fn() });
let quiz: Quiz;
let subs: QuizSubmission[];
// The same array on every render, as the query store gives it.
let questions: QuizQuestion[];
const twoQuestions: QuizQuestion[] = [
  { id: 101, position: 1, question_type: 'multiple_choice_question', question_text: '<p>Two plus two?</p>', points_possible: 1, answers: [{ id: 1, text: 'Three' }, { id: 2, text: 'Four' }] },
  { id: 102, position: 2, question_type: 'short_answer_question', question_text: '<p>Name a gas</p>', points_possible: 1 },
];
vi.mock('../../hooks/useCanvasData', () => ({
  useQuiz: () => loaded(quiz),
  useMyQuizSubmissions: () => loaded(subs),
  useCourse: () => loaded({ name: 'Chemistry' }),
  useAttemptQuestions: (id: number | null) => loaded(id == null ? [] : questions),
}));

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  forgetAttempts();
  source = 'token';
  questions = twoQuestions;
  quiz = { id: 40, title: 'Gases', assignment_id: 7, allowed_attempts: 2, question_count: 2, points_possible: 2, question_types: ['multiple_choice_question', 'short_answer_question'] };
  subs = [];
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(async () => {
  await bodyEnded();
  vi.useRealTimers();
  act(() => root.unmount());
  host.remove();
  // What a failed test left: Canvas's answers go back to the usual ones above.
  vi.restoreAllMocks();
  vi.resetAllMocks();
  localStorage.clear();
});

const render = async () => {
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={['/courses/3/quizzes/40/take']}>
        <Routes>
          <Route path="/courses/:courseId/quizzes/:quizId/take" element={<QuizTakePage />} />
        </Routes>
      </MemoryRouter>,
    ),
  );
};
const button = (text: string) => [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === text)!;
const click = (el: HTMLElement) => act(async () => el.click());

describe('QuizTakePage', () => {
  it('starts an attempt, saves each answer with the attempt token, and hands it in', async () => {
    api.startQuizAttempt.mockResolvedValue({ id: 900, attempt: 1, validation_token: 'tok', workflow_state: 'untaken' });
    api.completeQuizAttempt.mockResolvedValue({ id: 900, attempt: 1, workflow_state: 'complete', score: 2, quiz_points_possible: 2 });
    await render();
    expect(host.textContent).toContain('2 questions');
    expect(host.textContent).toContain('2 attempts left');

    await click(button('Start quiz'));
    expect(api.startQuizAttempt).toHaveBeenCalledWith(3, 40, undefined);
    expect(host.textContent).toContain('Two plus two?');

    const four = [...host.querySelectorAll<HTMLInputElement>('input[type=radio]')][1];
    await click(four);
    expect(api.answerQuizQuestions).toHaveBeenCalledWith({ submissionId: 900, attempt: 1, validationToken: 'tok', accessCode: undefined }, [{ id: 101, answer: 2 }]);
    expect(host.textContent).toContain('1 of 2 answered');

    await click(button('Flag'));
    expect(api.flagQuizQuestion).toHaveBeenCalledWith(expect.objectContaining({ submissionId: 900 }), 101, true);

    await click(button('Submit quiz'));
    expect(host.textContent).toContain('1 of 2 questions is not answered. Submit anyway?');
    await click(button('Submit'));
    expect(api.completeQuizAttempt).toHaveBeenCalledWith(3, 40, expect.objectContaining({ submissionId: 900, validationToken: 'tok' }));
    expect(host.textContent).toContain('Quiz submitted');
    expect(host.textContent).toContain('Score: 2 / 2');
    expect(store.refreshStartingWith).toHaveBeenCalledWith('quizSubmissions:3:40', 'quizResult:3:40:');
    expect(store.refreshMatching).toHaveBeenCalled(); // the assignment it is graded as
  });

  it('saves what is typed while an iPhone opens its keyboard, once and unchanged', async () => {
    const stop = watchQuietFocus(true); // lib/quietFocus.ts hides the field and draws a copy meanwhile
    subs = [{ id: 900, attempt: 1, validation_token: 'tok', workflow_state: 'untaken' } as QuizSubmission];
    await render();
    await click(button('Resume attempt'));
    const field = host.querySelector<HTMLInputElement>('input[type=text]:not([inert])')!;
    const type = (text: string) =>
      act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, text);
        field.dispatchEvent(new Event('input', { bubbles: true }));
      });
    vi.useFakeTimers();
    try {
      await act(async () => field.focus());
      expect(host.querySelectorAll('input[inert]')).toHaveLength(1);
      await type('ne');
      await act(async () => vi.advanceTimersByTime(400)); // shown again, with the answer still waiting to be sent
      expect(host.querySelectorAll('input[inert]')).toHaveLength(0);
      expect(field.value).toBe('ne');
      expect(api.answerQuizQuestions).not.toHaveBeenCalled();
      await type('neon');
      await act(async () => field.blur());
      await act(async () => vi.advanceTimersByTime(TYPING_PAUSE_MS));
      expect(api.answerQuizQuestions).toHaveBeenCalledTimes(1);
      expect(api.answerQuizQuestions).toHaveBeenCalledWith(expect.objectContaining({ submissionId: 900 }), [{ id: 102, answer: 'neon' }]);
      expect(host.querySelector('input[type=text]')).toBe(field);
    } finally {
      vi.useRealTimers();
      stop();
    }
  });

  it('resumes an open attempt, asking for the access code again', async () => {
    quiz = { ...quiz, has_access_code: true };
    subs = [{ id: 900, attempt: 1, validation_token: 'tok', workflow_state: 'untaken' } as QuizSubmission];
    await render();
    const resume = button('Resume attempt');
    expect(resume.disabled).toBe(true);
    const code = host.querySelector<HTMLInputElement>('input[type=text]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(code, 'open sesame');
      code.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await click(button('Resume attempt'));
    expect(api.startQuizAttempt).not.toHaveBeenCalled();
    const radio = host.querySelector<HTMLInputElement>('input[type=radio]')!;
    await click(radio);
    expect(api.answerQuizQuestions).toHaveBeenCalledWith(expect.objectContaining({ accessCode: 'open sesame' }), [{ id: 101, answer: 1 }]);
  });

  it('sends a quiz that shows one question at a time to Canvas, also with an attempt open', async () => {
    quiz = { ...quiz, one_question_at_a_time: true };
    subs = [{ id: 900, attempt: 1, validation_token: 'tok', workflow_state: 'untaken' } as QuizSubmission];
    await render();
    expect(host.textContent).toContain('This quiz shows one question at a time.');
    expect(host.querySelector('a[href="https://school.test/courses/3/quizzes/40"]')).not.toBeNull();
    expect(button('Resume attempt')).toBeUndefined();
  });

  describe('a written answer', () => {
    const essay: QuizQuestion[] = [{ id: 103, position: 1, question_type: 'essay_question', question_text: '<p>Why?</p>', points_possible: 1 }];
    const editor = () => document.querySelector<HTMLTextAreaElement>('[data-testid=editor]');
    const write = (html: string) =>
      act(async () => {
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(editor()!, html);
        editor()!.dispatchEvent(new Event('input', { bubbles: true }));
      });
    const later = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
    const sent = () => (api.answerQuizQuestions.mock.calls as unknown as [unknown, { answer: unknown }[]][]).map(([, [w]]) => w.answer);
    const inDialog = (text: string) => [...document.querySelectorAll<HTMLElement>('[role=dialog] button')].find((b) => b.textContent === text);
    const openEditor = async (sub: Partial<QuizSubmission> = {}) => {
      questions = essay;
      subs = [{ id: 900, attempt: 1, validation_token: 'tok', workflow_state: 'untaken', ...sub } as QuizSubmission];
      await render();
      await click(button('Resume attempt'));
      await click(button('Write your answer'));
      await later(0);
      await later(0); // the editor loads when it is first opened
      expect(editor()).not.toBeNull();
    };
    beforeEach(() => {
      vi.useFakeTimers();
      api.completeQuizAttempt.mockResolvedValue({ id: 900, attempt: 1, workflow_state: 'pending_review' });
    });
    afterEach(() => vi.useRealTimers());

    it('is handed in as it stands in the open editor when time runs out, once', async () => {
      quiz = { ...quiz, time_limit: 30 };
      api.getQuizTimeLeft.mockResolvedValueOnce({ time_left: 5 });
      await openEditor({ end_at: new Date(Date.now() + 5000).toISOString() });
      await later(3800);
      await write('<p>half a <b>thought</b><script>x()</script></p>');
      await later(1300); // the end comes before the pause that would have sent it
      await later(5000);
      expect(new Set(sent())).toEqual(new Set(['<p>half a <b>thought</b></p>']));
      expect(api.completeQuizAttempt).toHaveBeenCalledTimes(1);
      expect(api.answerQuizQuestions.mock.invocationCallOrder.at(-1)).toBeLessThan(api.completeQuizAttempt.mock.invocationCallOrder[0]);
      expect(editor()).toBeNull();
      expect(host.textContent).toContain('Quiz submitted');
    });

    it('has the time left in its editor, not read out as it changes, and red in the last minute', async () => {
      quiz = { ...quiz, time_limit: 30 };
      api.getQuizTimeLeft.mockResolvedValueOnce({ time_left: 63 });
      await openEditor({ end_at: new Date(Date.now() + 63_000).toISOString() });
      const clock = () => document.querySelector('[role=dialog] [role=timer]')!;
      expect(clock().textContent).toMatch(/Time left: 1:0\d/);
      expect(clock().className).not.toContain('text-red');
      expect(clock().closest('[aria-live], [role=status], [role=alert]')).toBeNull();
      await later(10_000);
      expect(clock().textContent).toMatch(/Time left: 0:5\d/);
      expect(clock().className).toContain('text-red');
      expect(clock().className.replace(/ mr-auto/, '')).toBe(host.querySelector('aside [role=timer]')!.className.trimEnd());
    });

    it('is saved once typing pauses, and closing the editor never asks or loses it', async () => {
      await openEditor();
      expect(document.querySelector('[role=timer]')).toBeNull(); // no time limit
      await write('<p>one</p>');
      await later(TYPING_PAUSE_MS - 100);
      await write('<p>one two</p>');
      await later(TYPING_PAUSE_MS - 100);
      expect(sent()).toEqual([]);
      await later(100);
      expect(sent()).toEqual(['<p>one two</p>']);
      expect(document.querySelector('[role=dialog]')!.textContent).toContain('Saved');
      expect(inDialog('Cancel')).toBeUndefined();

      await write('<p>one two three</p>');
      await click(document.querySelector<HTMLElement>('button[aria-label=Close]')!);
      expect(editor()).toBeNull();
      expect(question()).toBeNull();
      expect(host.textContent).toContain('one two three');
      await later(TYPING_PAUSE_MS);
      expect(sent()).toEqual(['<p>one two</p>', '<p>one two three</p>']);
    });

    it('says in the editor that Canvas refused it, and a cleared answer is sent empty', async () => {
      await openEditor();
      api.answerQuizQuestions.mockRejectedValueOnce(new Error('no'));
      await write('<p>one</p>');
      await later(TYPING_PAUSE_MS);
      expect(document.querySelector('[role=dialog]')!.textContent).toContain('Not saved');
      await write('<p> </p>');
      await later(TYPING_PAUSE_MS);
      expect(sent()).toEqual(['<p>one</p>', '']);
      expect(document.querySelector('[role=dialog]')!.textContent).not.toContain('Not saved');
      await click(inDialog('Back to the quiz')!);
      expect(editor()).toBeNull();
    });
  });

  describe('the line that stays on top, where the side column is below the questions', () => {
    const line = () => button('Questions and Submit')?.parentElement;
    beforeEach(() => {
      subs = [{ id: 900, attempt: 1, validation_token: 'tok', workflow_state: 'untaken' } as QuizSubmission];
    });

    it('has the time left, not read out, and goes to the question list and Submit', async () => {
      const jumps: Element[] = [];
      Element.prototype.scrollIntoView = function () {
        jumps.push(this);
      };
      subs = [{ ...subs[0], end_at: new Date(Date.now() + 600_000).toISOString() }];
      await render();
      await click(button('Resume attempt'));
      expect(line()!.querySelector('[role=timer]')!.textContent).toContain('Time left: ');
      expect(line()!.closest('[aria-live], [role=status], [role=alert]')).toBeNull();
      await click(button('Questions and Submit'));
      const side = button('Submit quiz').closest('aside')!;
      expect(jumps).toEqual([side]);
      expect(document.activeElement).toBe(side);
      delete (Element.prototype as Partial<Element>).scrollIntoView;
    });

    it('is not there for an attempt with no end', async () => {
      await render();
      await click(button('Resume attempt'));
      expect(button('Submit quiz')).toBeDefined();
      expect(line()).toBeUndefined();
    });
  });

  describe('when the time is up', () => {
    type Write = { id: number; answer: unknown };
    // In steps, so the page shows each second as it would.
    const later = async (ms: number) => {
      for (; ms > 0; ms -= 500) await act(async () => void (await vi.advanceTimersByTimeAsync(Math.min(ms, 500))));
    };
    const complete = { id: 900, attempt: 1, workflow_state: 'complete' };
    const refuse = (message = 'refused') => Promise.reject(new Error(message));
    const never = () => new Promise<never>(() => {});
    /** Every save in order, as [question id, answer] pairs. */
    const saves = () => (api.answerQuizQuestions.mock.calls as unknown as [unknown, Write[]][]).map(([, writes]) => writes.map((w) => [w.id, w.answer]));
    /** How Canvas answers a save. */
    const canvas = (answer: (writes: Write[]) => Promise<unknown>) => api.answerQuizQuestions.mockImplementation(((_: unknown, writes: Write[]) => answer(writes)) as never);
    const begin = async (seconds: number) => {
      api.getQuizTimeLeft.mockResolvedValueOnce({ time_left: seconds });
      subs = [{ id: 900, attempt: 1, validation_token: 'tok', workflow_state: 'untaken', end_at: new Date(Date.now() + seconds * 1000).toISOString() } as QuizSubmission];
      await render();
      await click(button('Resume attempt'));
    };
    const choose = (n: number) => click(host.querySelectorAll<HTMLInputElement>('input[type=radio]')[n]);
    const type = (text: string) =>
      act(async () => {
        const field = host.querySelector<HTMLInputElement>('input[type=text]')!;
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, text);
        field.dispatchEvent(new Event('input', { bubbles: true }));
      });
    beforeEach(() => {
      vi.useFakeTimers();
      quiz = { ...quiz, time_limit: 30 };
      api.completeQuizAttempt.mockReset().mockResolvedValue(complete);
      api.getMyQuizSubmissions.mockReset().mockResolvedValue([]);
      canvas(async () => ({}));
    });
    afterEach(() => vi.useRealTimers());

    it('is handed in although Canvas refuses an answer, and says which question', async () => {
      canvas((writes) => (writes.some((w) => w.id === 102) ? refuse() : Promise.resolve({})));
      await begin(30);
      await choose(1);
      await type('neon');
      await later(TYPING_PAUSE_MS);
      expect(host.textContent).toContain('Not saved');
      expect(api.completeQuizAttempt).not.toHaveBeenCalled();
      await later(31_000);
      expect(api.completeQuizAttempt).toHaveBeenCalledTimes(1);
      expect(saves().at(-1)).toEqual([[102, 'neon']]); // its last try, on its own
      expect(host.textContent).toContain('Quiz submitted');
      expect(host.textContent).toContain('did not take your last answer to question 2.');
      expect(api.startQuizAttempt).not.toHaveBeenCalled();
    });

    it('says nothing when Canvas takes a refused answer on its last try', async () => {
      let refusing = true;
      canvas(() => (refusing ? refuse() : Promise.resolve({})));
      await begin(20);
      await choose(1);
      await type('neon');
      await later(18_000);
      refusing = false;
      await later(3000);
      expect(saves().at(-1)).toEqual([[101, 2], [102, 'neon']]); // together
      expect(host.textContent).toContain('Quiz submitted');
      expect(host.textContent).not.toContain('did not take');
    });

    it('sends what is typed at once in the last seconds, and refused answers again', async () => {
      canvas(() => refuse());
      await begin(30);
      await choose(1);
      await later(15_000);
      expect(saves()).toEqual([[[101, 2]]]);
      canvas(async () => ({}));
      await later(6000); // under ten seconds left
      expect(saves()).toEqual([[[101, 2]], [[101, 2]]]);
      await type('neon');
      expect(saves().at(-1)).toEqual([[102, 'neon']]);
    });

    it('never clears an answer Canvas took before: only the newest version is tried again', async () => {
      canvas((writes) => (writes.some((w) => w.answer === 'neon!') ? refuse() : Promise.resolve({})));
      await begin(30);
      await type('neon');
      await later(TYPING_PAUSE_MS);
      await type('neon!');
      await later(31_000);
      expect(new Set(saves().flat().map(([, answer]) => answer))).toEqual(new Set(['neon', 'neon!']));
      expect(host.textContent).toContain('did not take your last answer to question 2.');
    });

    it('is handed in within seconds although a save never answers', async () => {
      canvas((writes) => (writes.some((w) => w.id === 101) ? never() : Promise.resolve({})));
      await begin(20);
      await choose(1);
      await type('neon');
      await later(20_000);
      expect(host.querySelector('[role=status]')!.textContent).toContain('Time is up. Submitting your answers…');
      expect(host.querySelector('#question-101')!.closest('[inert]')).not.toBeNull();
      await later(11_000);
      expect(api.completeQuizAttempt).toHaveBeenCalledTimes(1);
      expect(host.textContent).toContain('Canvas was slow when the time was up. For questions 1, 2 it may have');
    });

    it('hands in again after two failures, still one attempt', async () => {
      api.completeQuizAttempt.mockRejectedValueOnce(new Error('offline')).mockRejectedValueOnce(new Error('offline'));
      await begin(5);
      await later(5500);
      expect(api.completeQuizAttempt).toHaveBeenCalledTimes(1);
      expect(host.textContent).toContain('Submitting your answers…');
      expect(host.textContent).not.toContain('offline');
      await later(3500);
      expect(api.completeQuizAttempt).toHaveBeenCalledTimes(3);
      expect(host.textContent).toContain('Quiz submitted');
      await later(60_000);
      expect(api.completeQuizAttempt).toHaveBeenCalledTimes(3);
      expect(api.startQuizAttempt).not.toHaveBeenCalled();
    });

    it('takes an attempt Canvas has handed in already as handed in, not an earlier one', async () => {
      api.completeQuizAttempt.mockRejectedValue(new Error('quiz submission is already complete'));
      api.getMyQuizSubmissions.mockResolvedValue([{ ...complete, attempt: 0, score: 1 }, { ...complete, score: 2 }]);
      await begin(5);
      await later(5500);
      expect(host.textContent).toContain('Quiz submitted');
      expect(host.textContent).toContain('Score: 2');
      expect(api.completeQuizAttempt).toHaveBeenCalledTimes(1);
    });

    it('goes by the attempt Canvas shows when it does not say that it is complete, not by an earlier one', async () => {
      api.completeQuizAttempt.mockRejectedValue(new Error('offline'));
      api.getMyQuizSubmissions.mockResolvedValueOnce([{ ...complete, attempt: 0 }]).mockResolvedValue([{ ...complete, attempt: 0 }, { ...complete, score: 2 }]);
      await begin(5);
      await later(5500);
      expect(host.textContent).not.toContain('Quiz submitted');
      await later(1000);
      expect(host.textContent).toContain('Score: 2');
      expect(api.completeQuizAttempt).toHaveBeenCalledTimes(2);
    });

    describe('a hand-in Canvas does not answer', () => {
      const submit = async () => {
        const first = button('Submit quiz');
        if (first) await click(first);
        await click(button('Submit'));
      };
      const comeBack = async () => {
        act(() => root.unmount());
        root = createRoot(host);
        await render();
        await click(button('Resume attempt'));
      };

      it.each(['stays', 'leaves and returns'])('gives Submit back after half a minute; the student %s', async (how) => {
        api.completeQuizAttempt.mockImplementationOnce(never);
        await begin(600);
        await choose(1);
        await submit();
        await later(5000);
        if (how !== 'stays') await comeBack();
        await later(24_000);
        expect(host.textContent).toContain('Submitting…');
        await later(1500);
        expect(host.textContent).toContain('Canvas has not confirmed that the quiz is submitted.');
        expect(host.textContent).not.toContain('Submitting…');
        await comeBack(); // a page opened now does not wait for it
        expect(host.textContent).not.toContain('Submitting…');
        await submit();
        await later(500);
        expect(host.textContent).toContain('Quiz submitted');
        expect(api.completeQuizAttempt).toHaveBeenCalledTimes(2);
      });

      it('is submitted when Canvas has it, and when Canvas cannot be asked either there is a Submit', async () => {
        api.completeQuizAttempt.mockImplementation(never);
        api.getMyQuizSubmissions.mockImplementation(never);
        await begin(600);
        await choose(1);
        await submit();
        await later(41_000);
        expect(host.textContent).toContain('Canvas has not confirmed');
        api.getMyQuizSubmissions.mockResolvedValue([{ ...complete, score: 2 }]);
        await submit(); // it has: nothing is sent
        await later(500);
        expect(host.textContent).toContain('Score: 2');
        expect(api.completeQuizAttempt).toHaveBeenCalledTimes(1);
      });

      it.each([1, 60_000])('is given up on by its timer, not by the clock: set back %i ms', async (back) => {
        api.completeQuizAttempt.mockImplementation(never);
        await begin(600);
        await choose(1);
        await submit();
        vi.setSystemTime(Date.now() - back);
        await later(31_000);
        expect(host.textContent).toContain('Canvas has not confirmed');
        api.getMyQuizSubmissions.mockResolvedValue([complete]);
        await submit();
        await later(500);
        expect(host.textContent).toContain('Quiz submitted');
        expect(api.completeQuizAttempt).toHaveBeenCalledTimes(1);
      });

      it.each([
        ['the network fails', new CanvasApiError('offline', 0, 'network'), true],
        ['a server error', new CanvasApiError('bad gateway', 502, 'server'), true],
        ['a refusal', new CanvasApiError('no', 400, 'unknown'), false],
      ])('after %s, the next Submit asks Canvas first unless it said no', async (_, err, asks) => {
        api.completeQuizAttempt.mockRejectedValueOnce(err).mockResolvedValue(complete);
        await begin(600);
        await choose(1);
        await submit();
        await later(500);
        expect(host.textContent).toContain(err.message);
        api.getMyQuizSubmissions.mockResolvedValue([complete]);
        await submit();
        await later(500);
        expect(host.textContent).toContain('Quiz submitted');
        expect(api.completeQuizAttempt).toHaveBeenCalledTimes(asks ? 1 : 2);
      });

      it('ends on "Quiz submitted" when the answer comes late, and names what was answered since', async () => {
        api.completeQuizAttempt.mockImplementation(() => new Promise((resolve) => setTimeout(() => resolve(complete), 45_000)));
        await begin(600);
        await choose(1);
        await submit();
        await later(31_000);
        expect(host.textContent).toContain('Canvas has not confirmed');
        canvas(() => refuse('quiz submission is already complete'));
        await choose(0);
        await later(15_000);
        expect(host.textContent).toContain('Quiz submitted');
        expect(host.textContent).toContain('already submitted when you gave your last answer to question 1');
        expect(host.textContent).not.toContain('The time was up');
      });

      it('"already complete" is enough, although the attempt cannot be read', async () => {
        api.completeQuizAttempt.mockRejectedValue(new Error('quiz submission is already complete'));
        api.getMyQuizSubmissions.mockRejectedValue(new Error('offline'));
        await begin(600);
        await choose(1);
        await submit();
        await later(500);
        expect(host.textContent).toContain('Quiz submitted');
        expect(host.textContent).not.toContain('Score');
      });

      it.each([
        ['stays', 5000],
        ['leaves and returns', 5000],
        ['stays', 26_500], // just before: it still gets some seconds, not those of the next hand-in
      ])('is sent again before the quiz closes; the student %s, sent after %i ms', async (how, after) => {
        const end = Date.now() + 34_000;
        quiz = { ...quiz, time_limit: null, lock_at: new Date(end).toISOString() };
        const sentAt: number[] = [];
        api.completeQuizAttempt.mockImplementation(() => {
          sentAt.push(Date.now());
          return sentAt.length === 1 ? never() : new Promise((resolve, reject) => setTimeout(() => (Date.now() < end ? resolve(complete) : reject(new Error('quiz is locked'))), 700));
        });
        canvas(() => new Promise((resolve) => setTimeout(() => resolve({}), 300)));
        await begin(34);
        await choose(1);
        await later(after);
        await submit();
        await later(500);
        if (how !== 'stays') {
          api.getQuizTimeLeft.mockResolvedValueOnce({ time_left: (end - Date.now()) / 1000 });
          await comeBack();
        }
        await later(end - Date.now());
        expect(sentAt).toHaveLength(2);
        expect(end - sentAt[1]).toBeGreaterThanOrEqual(2000);
        expect(host.textContent).toContain('Quiz submitted');
        expect(host.textContent).not.toContain('did not take');
      });

      it('with a time limit, one that is older than ten seconds is not waited for again', async () => {
        api.completeQuizAttempt.mockImplementationOnce(never);
        await begin(20);
        await choose(1);
        await submit();
        await later(21_000);
        expect(api.completeQuizAttempt).toHaveBeenCalledTimes(2);
        expect(host.textContent).toContain('Quiz submitted');
      });
    });

    it('says so when Canvas keeps failing, and goes on until it is handed in', async () => {
      api.completeQuizAttempt.mockRejectedValue(new Error('offline'));
      await begin(5);
      await later(25_000);
      expect(host.querySelector('[role=alert]')!.textContent).toContain('offline');
      expect(host.textContent).toContain('Canvas has not confirmed it yet.');
      api.completeQuizAttempt.mockResolvedValue(complete);
      await later(31_000);
      expect(host.textContent).toContain('Quiz submitted');
    });

    it('takes over from a Submit whose save never answers', async () => {
      canvas(never);
      await begin(20);
      await choose(1);
      await click(button('Submit quiz'));
      await click(button('Submit'));
      await later(19_000);
      expect(api.completeQuizAttempt).not.toHaveBeenCalled();
      await later(13_000);
      expect(api.completeQuizAttempt).toHaveBeenCalledTimes(1);
      expect(host.textContent).toContain('Canvas was slow when the time was up. For question 1 it may have');
    });

    it('a Submit waits for a save Canvas has not answered, says so, and goes on by itself', async () => {
      let slow = true;
      canvas(() => new Promise((resolve) => setTimeout(() => resolve({}), slow ? 30_000 : 100)));
      await begin(600);
      await choose(1);
      await later(12_000);
      expect(host.textContent).toContain('No answer from Canvas yet');
      expect(host.textContent).not.toContain('Not saved');
      slow = false;
      await click(button('Submit quiz'));
      await click(button('Submit'));
      await later(1000);
      expect(host.textContent).toContain('This can take about a minute.');
      expect(api.completeQuizAttempt).not.toHaveBeenCalled();
      await later(20_000);
      expect(host.textContent).toContain('Quiz submitted');
    });

    it('a Submit that Canvas never answers says that, not that an answer was not saved', async () => {
      canvas(never);
      await begin(600);
      await choose(1);
      await click(button('Submit quiz'));
      await click(button('Submit'));
      await later(130_000);
      expect(api.completeQuizAttempt).not.toHaveBeenCalled();
      expect(host.textContent).toContain('Canvas has not answered yet for 1 question');
      expect(host.textContent).not.toContain('did not save');
      expect(button('Submit quiz') ?? button('Submit')).toBeDefined();
    });

    it('a refusal after twelve seconds is one too: for Submit, and when the time is up', async () => {
      canvas((writes) => new Promise((resolve, reject) => setTimeout(() => (writes.some((w) => w.id === 102) ? reject(new Error('not a number')) : resolve({})), 12_000)));
      await begin(120);
      await type('neon');
      await later(14_000);
      expect(host.querySelector('[role=alert][title="not a number"]')!.textContent).toBe('Not saved');
      expect(host.textContent).not.toContain('No answer from Canvas yet');
      await click(button('Submit quiz'));
      await click(button('Submit'));
      await later(14_000);
      expect(api.completeQuizAttempt).not.toHaveBeenCalled();
      expect(host.textContent).toContain('Canvas did not save 1 answer. Look at the question marked in red');
      await later(120_000);
      expect(host.textContent).toContain('Quiz submitted');
      expect(host.textContent).toContain('did not take your last answer to question 2.');
      expect(host.textContent).not.toContain('Canvas was slow');
    });

    it.each(['takes', 'refuses'])('left and opened again while Canvas answers the hand-in, which it %s: waits for it', async (how) => {
      api.completeQuizAttempt.mockImplementation(() => new Promise((resolve, reject) => setTimeout(() => (how === 'takes' ? resolve(complete) : reject(new Error('try later'))), 6000)));
      await begin(600);
      await choose(1);
      await click(button('Submit quiz'));
      await click(button('Submit'));
      await later(1000);
      act(() => root.unmount());
      root = createRoot(host);
      await render();
      await click(button('Resume attempt'));
      expect(host.textContent).toContain('Submitting…');
      await later(6000);
      expect(host.textContent).toContain(how === 'takes' ? 'Quiz submitted' : 'try later');
      expect(host.textContent).not.toContain('Submitting…');
      expect(api.completeQuizAttempt).toHaveBeenCalledTimes(1);
    });

    it('left and opened again with a save still on its way: shows the last answers, and "Saved" only once Canvas has them', async () => {
      let stored: Record<number, unknown> = {};
      canvas((writes) => {
        const read = { ...stored };
        return new Promise((resolve) =>
          setTimeout(() => {
            stored = { ...read, ...Object.fromEntries(writes.map((w) => [w.id, w.answer])) };
            resolve({});
          }, writes[0].answer === 'neon' && !read[102] ? 18_000 : 100),
        );
      });
      await begin(600);
      await choose(0);
      await later(500);
      await type('neon');
      await later(1000);
      await choose(1);
      await later(10_500);
      expect(stored).toEqual({ 101: 2 });
      act(() => root.unmount());
      root = createRoot(host);
      await render(); // Canvas's own answers are the old ones: none
      await click(button('Resume attempt'));
      expect(host.querySelectorAll<HTMLInputElement>('input[type=radio]')[1].checked).toBe(true);
      expect(host.querySelector<HTMLInputElement>('input[type=text]')!.value).toBe('neon');
      await choose(0);
      await later(1000);
      expect(host.textContent).not.toMatch(/Saved/);
      await later(30_000);
      expect(stored).toEqual({ 101: 1, 102: 'neon' });
      expect(host.textContent).toMatch(/Saved/);
    });

    it('a refused answer still stops a Submit before that', async () => {
      canvas(() => refuse());
      await begin(600);
      await choose(1);
      await click(button('Submit quiz'));
      await click(button('Submit'));
      expect(api.completeQuizAttempt).not.toHaveBeenCalled();
      expect(host.textContent).toContain('Look at the question marked in red');
      expect(host.textContent).toContain('Not saved');
    });

    it('is handed in some seconds early when the quiz closes at the end, as Canvas takes nothing after that', async () => {
      quiz = { ...quiz, time_limit: null, lock_at: new Date(Date.now() + 20_000).toISOString() };
      canvas(never);
      await begin(20);
      await choose(1);
      expect(host.querySelector('[role=timer]')!.textContent).toContain('0:14'); // the time there is, not Canvas's
      expect(host.textContent).toContain('The quiz closes 6 seconds after that.');
      await later(14_500);
      expect(host.textContent).toContain('The quiz is closing. Submitting your answers…');
      await later(4000);
      expect(api.completeQuizAttempt).toHaveBeenCalledTimes(1);
      expect(host.textContent).toContain('Quiz submitted');
    });

    // Canvas as its code works (docs/canvas-quirks.md, "The end of a quiz"): each save reads all the answers as it starts
    // and writes them back when it ends, and once the quiz has closed everything is refused.
    describe.each(['a quiz that closes', 'a time limit'])('with saves of any speed, %s', (kind) => {
      it.each([700, 1000, 1300, 1600, 2000, 2500, 4000])('%i ms: no answer is lost without a word', async (speed) => {
        const six = [1, 2, 3, 4, 5, 6];
        questions = six.map((id): QuizQuestion => ({ id, position: id, question_type: 'multiple_choice_question', question_text: `<p>${id}?</p>`, points_possible: 1, answers: [{ id: 1, text: 'A' }, { id: 2, text: 'B' }] }));
        for (let round = 0; round < 5; round++) {
          const end = Date.now() + 40_000;
          const closed = () => kind === 'a quiz that closes' && Date.now() >= end;
          let stored: Record<number, unknown> = {};
          let done: Record<number, unknown> | null = null;
          // The first saves are quick or as slow as the last ones: a slowness that is known, or comes at the end.
          const pace = () => (round % 2 && Date.now() < end - 20_000 ? 200 : speed);
          canvas((writes) => {
            const read = { ...stored };
            return new Promise((resolve, reject) =>
              setTimeout(() => {
                if (closed()) return reject(new Error('quiz is locked'));
                if (!done) stored = { ...read, ...Object.fromEntries(writes.map((w) => [w.id, w.answer])) };
                resolve({});
              }, pace()),
            );
          });
          api.completeQuizAttempt.mockReset().mockImplementation(
            () => new Promise((resolve, reject) => setTimeout(() => (closed() ? reject(new Error('quiz is locked')) : ((done ??= { ...stored }), resolve(complete))), pace())),
          );
          api.getMyQuizSubmissions.mockImplementation(async () => (closed() ? ((done ??= { ...stored }), [complete]) : []));
          quiz = { ...quiz, ...(kind === 'a quiz that closes' ? { time_limit: null, lock_at: new Date(end).toISOString() } : { time_limit: 30, lock_at: null }) };
          await begin(40);
          for (const id of six) await choose(2 * (id - 1));
          await later(18_000 + round * 370);
          const early = Number(/closes (\d+) seconds after/.exec(host.textContent!)?.[1] ?? 0) * 1000;
          // Four changed in the last second before the hand-in.
          await later(end - Date.now() - early - 900 - ((round * 230) % 900));
          for (const id of [1, 2, 3, 4]) {
            if (host.querySelector(`#question-${id}`)?.closest('[inert]') === null) await choose(2 * (id - 1) + 1);
            await later(200);
          }
          const shown = Object.fromEntries(six.map((id) => [id, host.querySelectorAll<HTMLInputElement>(`#question-${id} input`)[1]?.checked ? 2 : 1]));
          await later(60_000);
          expect(host.textContent).toContain('Quiz submitted');
          const named = [...host.querySelectorAll('[role=alert]')].flatMap((e) => e.textContent!.match(/questions? ([\d, ]+)/)?.[1].split(', ').map(Number) ?? []);
          const lost = six.filter((id) => done![id] !== shown[id]);
          expect(named).toEqual(expect.arrayContaining(lost));
          if (speed <= 1600) expect([lost, named]).toEqual([[], []]);
          await click(button('Back to the quiz'));
          forgetAttempts();
        }
      });
    });

    it('names a question whose file is still uploading, and does not wait for it', async () => {
      questions = [{ id: 105, position: 1, question_type: 'file_upload_question', question_text: '<p>Your drawing</p>', points_possible: 1 }];
      let uploaded!: (file: unknown) => void;
      api.uploadQuizFile.mockReturnValueOnce(new Promise((resolve) => (uploaded = resolve)));
      await begin(20);
      const input = host.querySelector<HTMLInputElement>('input[type=file]')!;
      Object.defineProperty(input, 'files', { value: [new File(['x'], 'drawing.png')] });
      await act(async () => void input.dispatchEvent(new Event('change', { bubbles: true })));
      await later(21_000);
      expect(api.completeQuizAttempt).toHaveBeenCalledTimes(1);
      expect(host.textContent).toContain('The file for question 1 was still uploading when the quiz was submitted');
      expect(host.textContent).not.toContain('did not take');
      await act(async () => uploaded({ id: 5 }));
      expect(api.answerQuizQuestions).not.toHaveBeenCalled();
    });

    it.each(['submits anyway', 'waits for it'])('says before a Submit that a file is still uploading; the student %s', async (how) => {
      questions = [{ id: 105, position: 1, question_type: 'file_upload_question', question_text: '<p>Your drawing</p>', points_possible: 1 }];
      let uploaded!: (file: unknown) => void;
      api.uploadQuizFile.mockReturnValueOnce(new Promise((resolve) => (uploaded = resolve)));
      await begin(600);
      const input = host.querySelector<HTMLInputElement>('input[type=file]')!;
      Object.defineProperty(input, 'files', { value: [new File(['x'], 'drawing.png')] });
      await act(async () => void input.dispatchEvent(new Event('change', { bubbles: true })));
      await click(button('Submit quiz'));
      expect(host.textContent).toContain('The file for question 1 is still uploading.');
      if (how === 'waits for it') {
        await act(async () => uploaded({ id: 5 }));
        expect(host.textContent).not.toContain('still uploading');
      }
      await click(button('Submit'));
      await later(500);
      expect(host.textContent).toContain('Quiz submitted');
      expect(host.textContent!.includes('was still uploading when the quiz was submitted')).toBe(how === 'submits anyway');
      expect(host.textContent).not.toContain('already submitted');
      expect(saves().at(-1)).toEqual(how === 'submits anyway' ? undefined : [[105, [5]]]);
    });

    it('names a number that was never one, and so never sent', async () => {
      questions = [{ id: 104, position: 1, question_type: 'numerical_question', question_text: '<p>How many?</p>', points_possible: 1 }];
      await begin(20);
      await type('12');
      await later(TYPING_PAUSE_MS);
      await type('12x');
      await later(21_000);
      expect(new Set(saves().flat().map(([, answer]) => answer))).toEqual(new Set([12]));
      expect(host.textContent).toContain('did not take your last answer to question 1.');
    });
  });

  it('is handed in once when time runs out while the hand-in is on its way', async () => {
    vi.useFakeTimers();
    try {
      quiz = { ...quiz, time_limit: 30 };
      let answer!: (sub: unknown) => void;
      api.completeQuizAttempt.mockReturnValue(new Promise((resolve) => (answer = resolve)));
      api.getQuizTimeLeft.mockResolvedValueOnce({ time_left: 3 });
      subs = [{ id: 900, attempt: 1, validation_token: 'tok', workflow_state: 'untaken', end_at: new Date(Date.now() + 3000).toISOString() } as QuizSubmission];
      await render();
      await click(button('Resume attempt'));
      await click(button('Submit quiz'));
      await click(button('Submit'));
      await act(async () => void (await vi.advanceTimersByTimeAsync(6000)));
      expect(host.textContent).toContain('Time is up');
      expect(api.completeQuizAttempt).toHaveBeenCalledTimes(1);
      await act(async () => answer({ id: 900, attempt: 1, workflow_state: 'complete' }));
      expect(api.completeQuizAttempt).toHaveBeenCalledTimes(1);
      expect(host.textContent).toContain('Quiz submitted');
    } finally {
      vi.useRealTimers();
    }
  });

  it('with the computer\'s clock ahead of Canvas\'s, goes by the time Canvas says is left', async () => {
    api.getQuizTimeLeft.mockResolvedValueOnce({ time_left: 1500 });
    subs = [{ id: 900, attempt: 1, validation_token: 'tok', workflow_state: 'untaken', end_at: new Date(Date.now() - 2_100_000).toISOString() } as QuizSubmission];
    await render();
    await click(button('Resume attempt'));
    expect(api.completeQuizAttempt).not.toHaveBeenCalled();
    expect(host.querySelector('[role=timer]')!.textContent).toMatch(/Time left: 2[45]:/);
  });

  it('says when it ends until Canvas has said how much time is left, and never hands in for that', async () => {
    vi.useFakeTimers();
    try {
      api.getQuizTimeLeft.mockRejectedValueOnce(new Error('offline')).mockReturnValueOnce(new Promise(() => {})).mockResolvedValueOnce({ time_left: 90 });
      subs = [{ id: 900, attempt: 1, validation_token: 'tok', workflow_state: 'untaken', end_at: new Date(Date.now() + 2000).toISOString() } as QuizSubmission];
      await render();
      await click(button('Resume attempt'));
      const later = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
      await later(20_000); // the end has passed by this computer's clock; one request failed, one hangs
      expect(host.textContent).toMatch(/Ends at .*\d:\d\d/);
      expect(host.querySelector('[role=timer]')).toBeNull();
      expect(api.completeQuizAttempt).not.toHaveBeenCalled();
      await later(12_000);
      expect(host.textContent).not.toContain('Ends at');
      expect(host.querySelector('[role=timer]')!.textContent).toMatch(/Time left: 1:(30|2\d)/);
      await later(60_000);
      expect(api.getQuizTimeLeft).toHaveBeenCalledTimes(3); // not asked again once it has said
    } finally {
      vi.useRealTimers();
    }
  });

  describe('when the computer\'s clock is set, or it slept', () => {
    const later = async (ms: number) => {
      for (; ms > 0; ms -= 500) await act(async () => void (await vi.advanceTimersByTimeAsync(Math.min(ms, 500))));
    };
    const timer = () => host.querySelector('[role=timer]')?.textContent ?? '';
    /** What Canvas says from now on; null: it does not answer. */
    const canvasSays = (left: (() => number) | null) =>
      api.getQuizTimeLeft.mockImplementation(() => (left ? Promise.resolve({ time_left: left() }) : new Promise(() => {})));
    const begin = async (seconds: number, closes = false) => {
      vi.useFakeTimers();
      const end = Date.now() + seconds * 1000;
      const start = performance.now();
      quiz = closes ? { ...quiz, time_limit: null, lock_at: new Date(end).toISOString() } : { ...quiz, time_limit: 30 };
      api.completeQuizAttempt.mockReset().mockResolvedValue({ id: 900, attempt: 1, workflow_state: 'complete' });
      canvasSays(() => seconds - (performance.now() - start) / 1000);
      subs = [{ id: 900, attempt: 1, validation_token: 'tok', workflow_state: 'untaken', end_at: new Date(end).toISOString() } as QuizSubmission];
      await render();
      await click(button('Resume attempt'));
      await later(5000);
      api.getQuizTimeLeft.mockClear();
    };
    /** The computer's clock moves, the time that passed does not: set by hand, or a sleep the page's own clock missed. */
    const jump = (ms: number) => void vi.setSystemTime(Date.now() + ms);
    afterEach(() => {
      vi.useRealTimers();
      api.getQuizTimeLeft.mockReset().mockImplementation(async () => ({ time_left: 600 }));
    });

    it.each([
      ['ahead', 3_600_000, 'answers'],
      ['ahead', 3_600_000, 'does not answer'],
      ['back', -3_600_000, 'answers'],
      ['back', -3_600_000, 'does not answer'],
    ])('set %s (%i ms), Canvas %s: the time shown stays right, and it is handed in on time, not before', async (_, ms, how) => {
      await begin(120);
      expect(timer()).toContain('1:55');
      if (how !== 'answers') canvasSays(null);
      jump(ms);
      await later(2000);
      expect(api.getQuizTimeLeft).toHaveBeenCalledTimes(1);
      expect(timer()).toMatch(/1:5[23]/);
      await later(110_000);
      expect(api.completeQuizAttempt).not.toHaveBeenCalled();
      await later(4500);
      expect(api.completeQuizAttempt).toHaveBeenCalledTimes(1);
      expect(host.textContent).toContain('Quiz submitted');
    });

    it('a quiz that closes is handed in before that, also after a jump', async () => {
      await begin(60, true);
      jump(600_000);
      await later(48_000);
      expect(api.completeQuizAttempt).not.toHaveBeenCalled();
      await later(3000);
      expect(api.completeQuizAttempt).toHaveBeenCalledTimes(1);
    });

    it('after a sleep goes by what Canvas says, asked every few seconds until it answers', async () => {
      await begin(600);
      api.getQuizTimeLeft.mockRejectedValueOnce(new Error('offline')).mockRejectedValueOnce(new Error('offline'));
      canvasSays(() => 200);
      jump(395_000);
      await later(2000);
      expect(timer()).toMatch(/9:5\d/); // the time that passed for the page
      await later(10_000);
      expect(timer()).toMatch(/3:(20|1\d)/);
      expect(api.getQuizTimeLeft).toHaveBeenCalledTimes(3);
      await later(60_000);
      expect(api.getQuizTimeLeft).toHaveBeenCalledTimes(3);
    });

    it('a sleep past the end: handed in once Canvas says so', async () => {
      await begin(600);
      canvasSays(() => -30);
      jump(700_000);
      await later(2000);
      expect(api.completeQuizAttempt).toHaveBeenCalledTimes(1);
    });

    it('asks after a pause that both clocks saw', async () => {
      await begin(600);
      const now = performance.now.bind(performance);
      const spy = vi.spyOn(performance, 'now').mockImplementation(() => now() + 120_000);
      jump(120_000);
      canvasSays(() => 300); // the teacher gave less, or more, meanwhile
      await later(2000);
      expect(api.getQuizTimeLeft).toHaveBeenCalledTimes(1);
      expect(timer()).toMatch(/(5:00|4:5\d)/);
      spy.mockRestore();
    });

    describe('with slow answers', () => {
      /** Canvas works out the time as the question comes in, or only just before its answer arrives; `slow`: how many are. */
      const slowly = (end: number, ms: number, when: 'at once' | 'late', slow = Infinity) =>
        api.getQuizTimeLeft.mockImplementation(async () => {
          const wait = slow-- > 0 ? ms : 100;
          const left = () => (end - performance.now()) / 1000;
          const early = left();
          await new Promise((resolve) => setTimeout(resolve, wait));
          return { time_left: when === 'late' ? left() : early };
        });

      describe.each(['on opening', 'after a sleep'])('%s', (at) => {
        describe.each(['a time limit', 'a quiz that closes'])('%s', (kind) => {
          it.each(([4000, 6000, 8000] as const).flatMap((ms) => (['at once', 'late'] as const).flatMap((when) => [[ms, when, Infinity] as const, [ms, when, 1] as const])))(
            '%i ms, worked out %s, %d slow: handed in in time, never early by more than that',
            async (ms, when, slow) => {
              vi.useFakeTimers();
              const closes = kind === 'a quiz that closes';
              const sleep = at === 'after a sleep' ? 60_000 : 0;
              // As the page's clock counts it; it misses the sleep.
              const end = performance.now() + 60_000;
              quiz = closes ? { ...quiz, time_limit: null, lock_at: new Date(Date.now() + 60_000 + sleep).toISOString() } : { ...quiz, time_limit: 30 };
              const sentAt: number[] = [];
              api.completeQuizAttempt.mockReset().mockImplementation(() => {
                sentAt.push(performance.now());
                return new Promise((resolve, reject) => setTimeout(() => (closes && performance.now() >= end ? reject(new Error('quiz is locked')) : resolve({ id: 900, attempt: 1, workflow_state: 'complete' })), 300));
              });
              subs = [{ id: 900, attempt: 1, validation_token: 'tok', workflow_state: 'untaken', end_at: new Date(Date.now() + 60_000 + sleep).toISOString() } as QuizSubmission];
              if (sleep) canvasSays(() => (end + sleep - performance.now()) / 1000);
              else slowly(end, ms, when, slow);
              await render();
              await click(button('Resume attempt'));
              if (sleep) {
                await later(1000);
                jump(sleep);
                slowly(end, ms, when, slow);
              }
              await later(70_000);
              expect(host.textContent).toContain('Quiz submitted');
              expect(sentAt).toHaveLength(1);
              const before = end - sentAt[0];
              const early = closes ? 6000 : 0; // it is handed in before the close on purpose
              const off = when === 'at once' || slow === 1 ? 200 : ms;
              expect(before).toBeGreaterThan(closes ? 0 : -1500);
              expect(before).toBeLessThanOrEqual(early + off + 1000);
              expect(api.getQuizTimeLeft.mock.calls.length).toBeLessThanOrEqual(8);
            },
          );
        });
      });

      it('the time shown never goes up in the last seconds, but goes down when the end is earlier', async () => {
        await begin(36);
        const end = performance.now() + 31_000;
        jump(3_600_000);
        slowly(end, 4000, 'late', 1);
        await later(9500); // the exact answer is there too: 21.5 seconds
        expect(timer()).toMatch(/0:1[78]/); // four seconds early
        await later(3000);
        expect(timer()).toMatch(/0:1[45]/);
        jump(3_600_000);
        canvasSays(() => 5);
        await later(1000);
        expect(timer()).toMatch(/0:0[45]/);
      });

      describe('slower than the time that is left', () => {
        const open = async (seconds: number, wait: number, slow: number, closes = false) => {
          vi.useFakeTimers();
          const end = performance.now() + seconds * 1000;
          const at = new Date(Date.now() + seconds * 1000).toISOString();
          quiz = closes ? { ...quiz, time_limit: null, lock_at: at } : { ...quiz, time_limit: 30 };
          api.completeQuizAttempt.mockReset().mockResolvedValue({ id: 900, attempt: 1, workflow_state: 'complete' });
          slowly(end, wait, 'late', slow);
          subs = [{ id: 900, attempt: 1, validation_token: 'tok', workflow_state: 'untaken', end_at: at } as QuizSubmission];
          await render();
          await click(button('Resume attempt'));
          return end;
        };

        it.each([45_000, 44_000, 60_000])('%i ms of 90 s: not handed in then; the end is shown until a better answer', async (wait) => {
          const end = await open(90, wait, Math.ceil(wait / 15_000)); // those asked before the first answer are as slow
          await later(wait + 50);
          expect(host.textContent).toMatch(/Ends at .*\d:\d\d/);
          await later(1500);
          expect(api.completeQuizAttempt).not.toHaveBeenCalled();
          expect(host.querySelector('[role=timer]')).not.toBeNull();
          await later(end - performance.now() - 1000);
          expect(api.completeQuizAttempt).not.toHaveBeenCalled();
          await later(2500);
          expect(api.completeQuizAttempt).toHaveBeenCalledTimes(1);
          expect(host.textContent).toContain('Quiz submitted');
        });

        it.each([45_000, 44_000, 60_000, 89_000])('every answer after %i ms of 90 s: handed in once the time is up for sure', async (wait) => {
          const end = await open(90, wait, Infinity);
          await later(end - performance.now() - 500);
          expect(api.completeQuizAttempt).not.toHaveBeenCalled();
          await later(3000);
          expect(api.completeQuizAttempt).toHaveBeenCalledTimes(1);
        });

        it('after a sleep too: the old end does not count, nor is it handed in at once', async () => {
          await begin(600);
          const end = performance.now() + 60_000;
          slowly(end, 40_000, 'late');
          jump(535_000);
          await later(42_000);
          expect(host.textContent).toMatch(/Ends at .*\d:\d\d/);
          expect(api.completeQuizAttempt).not.toHaveBeenCalled();
          await later(end - performance.now() + 2000);
          expect(api.completeQuizAttempt).toHaveBeenCalledTimes(1);
        });

        it('a time that is over already is over, however slow the answer', async () => {
          await open(20, 30_000, Infinity);
          await later(31_000);
          expect(api.completeQuizAttempt).toHaveBeenCalledTimes(1);
        });

        it('a quiz that closes is handed in at once: late would be refused', async () => {
          await open(90, 45_000, Infinity, true);
          await later(46_500);
          expect(api.completeQuizAttempt).toHaveBeenCalledTimes(1);
        });
      });

      it('an end that is earlier by a further answer counts at once', async () => {
        await begin(600);
        jump(3_600_000);
        slowly(performance.now() + 500_000, 3000, 'at once');
        await later(2000);
        canvasSays(() => 90);
        await later(3000);
        expect(timer()).toMatch(/1:(30|2\d)/);
      });

      it('the time shown gets exact with a better answer, and stays so with a worse one', async () => {
        await begin(600);
        const end = performance.now() + 595_000;
        const shown = () => {
          const [, m, s] = /(\d+):(\d\d)/.exec(timer())!;
          return performance.now() + (Number(m) * 60 + Number(s)) * 1000 - end;
        };
        const waits = [4900, 3000, 7000, 4000];
        api.getQuizTimeLeft.mockImplementation(async () => {
          await new Promise((resolve) => setTimeout(resolve, waits.shift() ?? 5000));
          return { time_left: (end - performance.now()) / 1000 };
        });
        jump(3_600_000);
        await later(7000);
        expect(shown()).toBeLessThan(-3500);
        await later(4000);
        expect(Math.abs(shown() + 3000)).toBeLessThan(1600);
        const asked = api.getQuizTimeLeft.mock.calls.length;
        await later(30_000);
        expect(Math.abs(shown() + 3000)).toBeLessThan(1600);
        expect(api.getQuizTimeLeft.mock.calls.length).toBeLessThanOrEqual(Math.max(asked, 5));
        await later(60_000);
        expect(api.getQuizTimeLeft.mock.calls.length).toBeLessThanOrEqual(5);
      });
    });

    it('an answer Canvas gave before the jump does not count', async () => {
      await begin(600);
      let first!: (r: { time_left: number }) => void;
      api.getQuizTimeLeft.mockReturnValueOnce(new Promise((resolve) => (first = resolve)));
      canvasSays(() => 100);
      jump(60_000);
      await later(1000); // asked
      jump(400_000); // asleep before it answered
      await later(1000);
      expect(timer()).toMatch(/1:(40|3\d)/);
      await act(async () => first({ time_left: 500 }));
      expect(timer()).toMatch(/1:(40|3\d)/);
    });

    it('small differences between the clocks are not a jump', async () => {
      await begin(600);
      for (let i = 0; i < 5; i++) {
        jump(i % 2 ? -900 : 900);
        await later(1000);
      }
      expect(api.getQuizTimeLeft).not.toHaveBeenCalled();
    });

    it('a jump during the last chance does not cut it short', async () => {
      const slow = () => new Promise((resolve) => setTimeout(() => resolve({}), 3000));
      await begin(20);
      api.answerQuizQuestions.mockImplementation(slow as never);
      await later(14_000);
      await click(host.querySelectorAll<HTMLInputElement>('input[type=radio]')[1]);
      await later(1500); // the time is up, the answer is on its way
      expect(host.textContent).toContain('Time is up');
      jump(3_600_000);
      await later(12_000);
      expect(host.textContent).toContain('Quiz submitted');
      expect(host.textContent).not.toContain('Canvas was slow');
      expect(host.textContent).not.toContain('did not take');
      api.answerQuizQuestions.mockReset().mockImplementation(async () => ({}));
    });
  });

  it('says when every attempt is used', async () => {
    subs = [{ id: 900, attempt: 2, workflow_state: 'complete', kept_score: 1, quiz_points_possible: 2 } as QuizSubmission];
    await render();
    expect(host.textContent).toContain('You have used all your attempts at this quiz.');
    expect(host.textContent).toContain('Kept score: 1 / 2');
    expect(button('Start quiz')).toBeUndefined();
  });

  it('sends to Canvas a quiz it cannot take, and everything without a token', async () => {
    quiz = { ...quiz, require_lockdown_browser: true };
    await render();
    expect(host.textContent).toContain('LockDown Browser');
    expect([...host.querySelectorAll('a')].find((a) => a.textContent === 'open in canvas')!.getAttribute('href')).toBe('https://school.test/courses/3/quizzes/40');

    source = 'extension';
    quiz = { ...quiz, require_lockdown_browser: false };
    await render();
    expect(host.textContent).toContain('needs a Canvas access token');
  });
});
