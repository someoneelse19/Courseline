import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Quiz, QuizQuestion, QuizSubmission } from '../../api/types';
import { watchQuietFocus } from '../../lib/quietFocus';
import { QuizTakePage } from './QuizTakePage';
import { TYPING_PAUSE_MS } from './useAnswerSaver';

// Taking a classic quiz: the start screen, an attempt answered and handed in, and the quizzes sent to Canvas.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const api = {
  startQuizAttempt: vi.fn(),
  answerQuizQuestions: vi.fn(async () => ({})),
  flagQuizQuestion: vi.fn(async () => ({})),
  completeQuizAttempt: vi.fn(),
  getQuizTimeLeft: vi.fn(async () => ({ time_left: 600 })),
  uploadQuizFile: vi.fn(),
};
const store = { refreshStartingWith: vi.fn(), refreshMatching: vi.fn() };
let source = 'token';
vi.mock('../../context/AuthContext', () => ({ useApi: () => api, useAuth: () => ({ source, baseUrl: 'https://school.test' }) }));
vi.mock('../../context/DataContext', () => ({ useQueryStore: () => store }));
vi.mock('../../hooks/useRecordVisit', () => ({ useRecordVisit: () => {} }));
vi.mock('../../components/HtmlContent', () => ({ HtmlContent: ({ html }: { html: string }) => <div>{html.replace(/<[^>]*>/g, '')}</div> }));
vi.mock('../../components/ToolCard', () => ({ ToolCard: ({ url }: { url: string }) => <a href={url}>open in canvas</a> }));
vi.mock('../../components/RichTextOverlay', () => ({ RichTextOverlay: () => null }));

const loaded = <T,>(data: T) => ({ data, error: undefined, loading: false, refetch: vi.fn() });
let quiz: Quiz;
let subs: QuizSubmission[];
// The same array on every render, as the query store gives it.
const questions: QuizQuestion[] = [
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
  source = 'token';
  quiz = { id: 40, title: 'Gases', assignment_id: 7, allowed_attempts: 2, question_count: 2, points_possible: 2, question_types: ['multiple_choice_question', 'short_answer_question'] };
  subs = [];
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.clearAllMocks();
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

    await click(button('Hand in quiz'));
    expect(host.textContent).toContain('1 of 2 questions is not answered. Hand in anyway?');
    await click(button('Hand in'));
    expect(api.completeQuizAttempt).toHaveBeenCalledWith(3, 40, expect.objectContaining({ submissionId: 900, validationToken: 'tok' }));
    expect(host.textContent).toContain('Handed in');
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

  it('one question at a time with no going back: no Previous, and how far it got is kept', async () => {
    quiz = { ...quiz, one_question_at_a_time: true, cant_go_back: true };
    subs = [{ id: 900, attempt: 1, validation_token: 'tok', workflow_state: 'untaken' } as QuizSubmission];
    await render();
    await click(button('Resume attempt'));
    expect(host.textContent).toContain('Two plus two?');
    expect(host.textContent).not.toContain('Name a gas');
    expect(button('Previous').disabled).toBe(true);
    await click(button('Next'));
    expect(host.textContent).toContain('Name a gas');
    expect(button('Previous').disabled).toBe(true);
    expect(localStorage.getItem('courseline.quizReached.900.1')).toBe('1');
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
