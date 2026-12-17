// Taking a classic quiz (pages/QuizTakePage): start or resume an attempt, answer and flag its questions, hand it in.
// Every write in an attempt carries the attempt's number and its validation token, and the access code when the quiz
// has one: Canvas refuses it otherwise. New Quizzes are an external tool with no student API, so they stay in Canvas.

import type { CanvasClient } from '../client';
import type { Quiz, QuizQuestion, QuizSubmission } from '../types';

/** The attempt being taken: what every write in it has to carry. */
export interface QuizAttempt {
  /** The quiz submission's id (one per student and quiz; `attempt` counts its attempts). */
  submissionId: number;
  attempt: number;
  validationToken: string;
  accessCode?: string;
}

/** One question's answer, in the shape Canvas takes for its kind (lib/quizTaking.ts toCanvas). */
export interface QuizAnswerWrite {
  id: number;
  answer: unknown;
}

const proof = (a: QuizAttempt) => ({ attempt: a.attempt, validation_token: a.validationToken, ...(a.accessCode ? { access_code: a.accessCode } : {}) });

function onlySubmission(res: { quiz_submissions?: QuizSubmission[] }): QuizSubmission {
  const sub = res.quiz_submissions?.[0];
  if (!sub) throw new Error('Canvas answered without the quiz submission.');
  return sub;
}

export function quizzesApi(client: CanvasClient) {
  return {
    /** The quiz with its settings: time limit, attempts, one question at a time, access code, LockDown Browser. */
    getQuiz: (courseId: number, quizId: number) => client.get<Quiz>(`/courses/${courseId}/quizzes/${quizId}`),

    /**
     * Starts a new attempt (409 when one is already open: resume that one instead). A wrong access code, an address the
     * quiz does not allow or a locked quiz are refused with Canvas's own message.
     */
    startQuizAttempt: async (courseId: number, quizId: number, accessCode?: string): Promise<QuizSubmission> =>
      onlySubmission(await client.send<{ quiz_submissions?: QuizSubmission[] }>('POST', `/courses/${courseId}/quizzes/${quizId}/submissions`, accessCode ? { access_code: accessCode } : {})),

    /**
     * The questions of the open attempt, each with the answer saved so far and whether it is flagged. As in
     * getQuizSubmissionQuestions, the question comes merged in or under `quiz_question`, by Canvas version.
     */
    getAttemptQuestions: async (submissionId: number): Promise<QuizQuestion[]> => {
      const res = await client.get<{ quiz_submission_questions?: (QuizQuestion & { quiz_question?: QuizQuestion })[] }>(`/quiz_submissions/${submissionId}/questions`, {
        include: ['quiz_question'],
      });
      return (res.quiz_submission_questions ?? []).map(({ quiz_question, ...q }) => ({ ...quiz_question, ...q, id: q.id ?? quiz_question?.id }) as QuizQuestion);
    },

    /** Saves answers in the open attempt (each replaces that question's earlier answer). */
    answerQuizQuestions: (attempt: QuizAttempt, answers: QuizAnswerWrite[]) =>
      client.send<{ quiz_submission_questions?: QuizQuestion[] }>('POST', `/quiz_submissions/${attempt.submissionId}/questions`, { ...proof(attempt), quiz_questions: answers }),

    /** Flags a question to come back to, or takes the flag off. */
    flagQuizQuestion: (attempt: QuizAttempt, questionId: number, flagged: boolean) =>
      client.send<unknown>('PUT', `/quiz_submissions/${attempt.submissionId}/questions/${questionId}/${flagged ? 'flag' : 'unflag'}`, proof(attempt)),

    /** Hands the attempt in. Canvas grades what it can at once; essays and file uploads wait for the teacher. */
    completeQuizAttempt: async (courseId: number, quizId: number, attempt: QuizAttempt): Promise<QuizSubmission> =>
      onlySubmission(await client.send<{ quiz_submissions?: QuizSubmission[] }>('POST', `/courses/${courseId}/quizzes/${quizId}/submissions/${attempt.submissionId}/complete`, proof(attempt))),

    /** Seconds left in a timed attempt by Canvas's clock (the computer's may be off). */
    getQuizTimeLeft: (courseId: number, quizId: number, submissionId: number) =>
      client.get<{ end_at?: string | null; time_left?: number | null }>(`/courses/${courseId}/quizzes/${quizId}/submissions/${submissionId}/time`),

    /** A file for a file-upload question; the question's answer is then the file's id. */
    uploadQuizFile: (courseId: number, quizId: number, file: File) => client.uploadFile(`/courses/${courseId}/quizzes/${quizId}/submissions/self/files`, file),
  };
}
