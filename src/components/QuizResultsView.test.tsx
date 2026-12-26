import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { QuizResult } from '../lib/quizResults';
import { quizTally, QuizResultsSummary } from './QuizResultsView';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const result: QuizResult = {
  quizId: 3,
  title: 'Quiz 1',
  attempt: 2,
  questions: [
    { number: 1, text: 'What is 2+2?', outcome: 'correct', yourAnswer: '4', pointsPossible: 1, points: 1 },
    { number: 2, text: 'Capital of Spain?', outcome: 'incorrect', yourAnswer: 'Lisbon', correctAnswer: 'Madrid', pointsPossible: 1, points: 0 },
    { number: 3, outcome: 'ungraded', type: 'essay_question' },
    { number: 4, outcome: 'unknown' },
  ],
};

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe('quiz results on the submission card', () => {
  it('counts only the questions whose outcome Canvas shows', () => {
    expect(quizTally(result)).toBe('1 of 3 right · 1 not graded yet');
    expect(quizTally({ ...result, questions: [{ number: 1, outcome: 'unknown' }] })).toBe('');
  });

  it('keeps its line while it loads', async () => {
    await act(async () => root.render(<QuizResultsSummary result="loading" />));
    expect(host.textContent).toBe('Question resultsLoading…');
  });

  it('says so when Canvas does not show which were right, in the place of the tally', async () => {
    await act(async () => root.render(<QuizResultsSummary result={{ ...result, questions: [{ number: 1, outcome: 'unknown' }] }} />));
    expect(host.textContent).toBe('Question resultsCanvas does not show which were right.View question by question');
  });

  it('shows the tally, then every question with your answer and the right one in an overlay', async () => {
    await act(async () => root.render(<QuizResultsSummary result={result} />));
    expect(host.textContent).toContain('1 of 3 right');
    expect(host.textContent).not.toContain('Lisbon');
    await act(async () => void [...host.querySelectorAll('button')].find((b) => b.textContent?.includes('question by question'))!.click());
    const dialog = document.querySelector('[role=dialog]')!;
    expect(dialog.textContent).toContain('Capital of Spain?');
    expect(dialog.textContent).toContain('Lisbon');
    expect(dialog.textContent).toContain('Madrid');
    expect(dialog.textContent).toContain('Wrong');
  });
});
