// Taking a classic quiz (pages/QuizTakePage): the quiz, the student's attempts, and the questions of the open one.
// Token mode only: taking a quiz writes to Canvas, which the extension cannot do.

import { useState } from 'react';
import { useApi, useAuth } from '../../context/AuthContext';
import { useQuery } from '../useQuery';

/** The quiz with what taking it needs (time limit, attempts, one question at a time…). */
export function useQuiz(courseId: number, quizId: number) {
  const api = useApi();
  const { source } = useAuth();
  const on = source === 'token';
  return useQuery(on ? `quiz:${courseId}:${quizId}` : 'quiz:none', async () => (on ? api.getQuiz(courseId, quizId) : null));
}

/** The student's quiz submission (Canvas keeps one, whose `attempt` counts up), as a list. Key `quizSubmissions:`. */
export function useMyQuizSubmissions(courseId: number, quizId: number) {
  const api = useApi();
  const { source } = useAuth();
  const on = source === 'token';
  return useQuery(on ? `quizSubmissions:${courseId}:${quizId}` : 'quizSubmissions:none', async () => (on ? api.getMyQuizSubmissions(courseId, quizId) : []));
}

let openings = 0;

/**
 * The open attempt's questions, each with the answer saved so far and its flag. Null: no attempt open. Read from Canvas
 * each time the attempt is opened (so the key counts openings): a cached copy would show the answers from before the last
 * ones given, and typing in one of those would replace the newer answer in Canvas.
 */
export function useAttemptQuestions(submissionId: number | null, attempt: number | null) {
  const api = useApi();
  const [opening] = useState(() => ++openings);
  const on = submissionId != null && attempt != null;
  return useQuery(on ? `quizAttempt:${submissionId}:${attempt}:${opening}` : 'quizAttempt:none', async () => (on ? api.getAttemptQuestions(submissionId) : []));
}
