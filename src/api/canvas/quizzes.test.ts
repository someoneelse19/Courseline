import { afterEach, describe, expect, it, vi } from 'vitest';
import { installFetch, json } from '../../test/fakeFetch';
import { createCanvasApi } from './createCanvasApi';

// Taking a classic quiz (api/canvas/quizzes.ts): every write in an attempt carries its number, its validation token and
// the access code when there is one.

afterEach(() => vi.unstubAllGlobals());

const api = () => createCanvasApi({ baseUrl: 'https://school.test', token: 'T' });
const body = (init: RequestInit | undefined) => JSON.parse(String(init?.body));
const attempt = { submissionId: 900, attempt: 2, validationToken: 'tok', accessCode: 'sesame' };

describe('quiz attempts', () => {
  it('starts an attempt with the access code, and answers with the attempt proof', async () => {
    const { calls } = installFetch(({ url }) =>
      url.pathname.endsWith('/quizzes/40/submissions') ? json({ quiz_submissions: [{ id: 900, attempt: 2, validation_token: 'tok' }] }) : json({ quiz_submission_questions: [] }),
    );
    expect((await api().startQuizAttempt(3, 40, 'sesame')).validation_token).toBe('tok');
    expect(calls[0].init?.method).toBe('POST');
    expect(body(calls[0].init)).toEqual({ access_code: 'sesame' });

    await api().answerQuizQuestions(attempt, [{ id: 101, answer: 2 }]);
    expect(calls[1].url.pathname).toBe('/api/v1/quiz_submissions/900/questions');
    expect(body(calls[1].init)).toEqual({ attempt: 2, validation_token: 'tok', access_code: 'sesame', quiz_questions: [{ id: 101, answer: 2 }] });
  });

  it('flags a question and hands the attempt in, at their own addresses', async () => {
    const { calls } = installFetch(({ url }) => (url.pathname.endsWith('/complete') ? json({ quiz_submissions: [{ id: 900, workflow_state: 'complete' }] }) : json({})));
    await api().flagQuizQuestion({ ...attempt, accessCode: undefined }, 101, true);
    await api().flagQuizQuestion({ ...attempt, accessCode: undefined }, 101, false);
    expect(calls.map((c) => [c.init?.method, c.url.pathname])).toEqual([
      ['PUT', '/api/v1/quiz_submissions/900/questions/101/flag'],
      ['PUT', '/api/v1/quiz_submissions/900/questions/101/unflag'],
    ]);
    expect(body(calls[0].init)).toEqual({ attempt: 2, validation_token: 'tok' }); // no access code: none given
    expect((await api().completeQuizAttempt(3, 40, attempt)).workflow_state).toBe('complete');
    expect(calls[2].url.pathname).toBe('/api/v1/courses/3/quizzes/40/submissions/900/complete');
  });

  it("reads the attempt's questions merged or under quiz_question, as Canvas versions give them", async () => {
    const { calls } = installFetch(() =>
      json({
        quiz_submission_questions: [
          { id: 101, flagged: true, answer: 2, quiz_question: { id: 101, question_type: 'multiple_choice_question', position: 1 } },
          { id: 102, flagged: false, question_type: 'essay_question', position: 2 },
        ],
      }),
    );
    const questions = await api().getAttemptQuestions(900);
    expect(calls[0].url.searchParams.getAll('include[]')).toEqual(['quiz_question']);
    expect(questions).toEqual([
      { id: 101, flagged: true, answer: 2, question_type: 'multiple_choice_question', position: 1 },
      { id: 102, flagged: false, question_type: 'essay_question', position: 2 },
    ]);
  });
});
