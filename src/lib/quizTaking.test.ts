import { afterEach, describe, expect, it } from 'vitest';
import type { QuizQuestion, QuizSubmission } from '../api/types';
import {
  attemptsOf,
  blanksOf,
  forgetReached,
  formatTimeLeft,
  inOrder,
  isAnswered,
  kindOf,
  numberBlanks,
  parseNumber,
  quizTakePath,
  readReached,
  saveReached,
  savedAnswer,
  takenInCanvas,
  toCanvas,
} from './quizTaking';

const q = (question_type: string, extra: Partial<QuizQuestion> = {}): QuizQuestion => ({ id: 1, question_type, ...extra });
const sub = (extra: Partial<QuizSubmission>): QuizSubmission => ({ id: 9, attempt: 1, ...extra }) as QuizSubmission;

describe('which quizzes Courseline takes', () => {
  it('takes a classic quiz graded as an assignment, not a New Quiz', () => {
    expect(quizTakePath(3, { quiz_id: 40, is_quiz_lti_assignment: false })).toBe('/courses/3/quizzes/40/take');
    expect(quizTakePath(3, { quiz_id: 41, is_quiz_lti_assignment: true })).toBeNull();
    expect(quizTakePath(3, { quiz_id: undefined })).toBeNull();
  });

  it('sends to Canvas a quiz that needs LockDown Browser or has a question kind it does not know', () => {
    expect(takenInCanvas({ question_types: ['multiple_choice_question', 'essay_question'] })).toBeNull();
    expect(takenInCanvas({ require_lockdown_browser: true })).toBe('lockdown');
    expect(takenInCanvas({ question_types: ['hot_spot_question'] })).toBe('questions');
    expect(kindOf(q('hot_spot_question'))).toBeNull();
    expect(kindOf(q('text_only_question'))).toBe('none');
  });
});

describe('attemptsOf', () => {
  it('counts nothing before the first attempt, and allows one by default', () => {
    expect(attemptsOf({}, [])).toEqual({ open: null, used: 0, left: 1, latest: null });
    // Only extra attempts given, nothing taken yet.
    expect(attemptsOf({ allowed_attempts: 1 }, [sub({ workflow_state: 'settings_only', attempt: 0, extra_attempts: 2 })]).left).toBe(3);
  });

  it('knows an open attempt, and what is left after it', () => {
    const open = sub({ workflow_state: 'untaken', attempt: 2 });
    const a = attemptsOf({ allowed_attempts: 3 }, [open]);
    expect(a.open).toBe(open);
    expect(a.used).toBe(1);
    expect(a.left).toBe(1);
  });

  it('counts the attempts handed in, with the extra ones and no limit', () => {
    expect(attemptsOf({ allowed_attempts: 2 }, [sub({ workflow_state: 'complete', attempt: 2 })]).left).toBe(0);
    expect(attemptsOf({ allowed_attempts: 2 }, [sub({ workflow_state: 'complete', attempt: 2, extra_attempts: 1 })]).left).toBe(1);
    expect(attemptsOf({ allowed_attempts: -1 }, [sub({ workflow_state: 'complete', attempt: 7 })]).left).toBeNull();
  });
});

describe('answers between the page and Canvas', () => {
  it('a choice: an answer id, and nothing until one is picked', () => {
    const choice = q('multiple_choice_question', { answer: 12 });
    expect(savedAnswer(choice)).toBe('12');
    expect(toCanvas(choice, '12')).toBe(12);
    expect(toCanvas(choice, null)).toBeUndefined();
    expect(savedAnswer(q('true_false_question', { answer: null }))).toBeNull();
  });

  it('several choices and files: a list of ids', () => {
    const many = q('multiple_answers_question', { answer: [3, '4'] });
    expect(savedAnswer(many)).toEqual(['3', '4']);
    expect(toCanvas(many, ['3', '4'])).toEqual([3, 4]);
    expect(isAnswered(many, [])).toBe(false);
    expect(savedAnswer(q('file_upload_question', { answer: [{ id: 77 }] }))).toEqual(['77']);
  });

  it('a number: sent once it is one, with a decimal comma too', () => {
    const num = q('numerical_question');
    expect(toCanvas(num, '3,5')).toBe(3.5);
    expect(toCanvas(num, '3,')).toBe(3);
    expect(toCanvas(num, 'abc')).toBeUndefined();
    expect(toCanvas(num, ' ')).toBe('');
    expect(isAnswered(num, '-2')).toBe(true);
  });

  it('an essay: HTML, and empty tags are not an answer but a picture is', () => {
    const essay = q('essay_question');
    expect(toCanvas(essay, '<p>Hi</p>')).toBe('<p>Hi</p>');
    expect(isAnswered(essay, '<p>&nbsp;</p>')).toBe(false);
    expect(isAnswered(essay, '<p><img src="x.png"></p>')).toBe(true);
  });

  it('blanks and dropdowns: each blank, answered only when all are', () => {
    const blanks = q('fill_in_multiple_blanks_question', { question_text: 'Roses are [color1], violets are [color2]', answer: { color1: 'red', color2: '' } });
    expect(blanksOf(blanks)).toEqual(['color1', 'color2']);
    expect(savedAnswer(blanks)).toEqual({ color1: 'red' });
    expect(isAnswered(blanks, { color1: 'red' })).toBe(false);
    expect(isAnswered(blanks, { color1: 'red', color2: 'blue' })).toBe(true);
    const drop = q('multiple_dropdowns_question', { question_text: '[b] then [a]', answers: [{ id: 1, blank_id: 'a' }, { id: 2, blank_id: 'b' }, { id: 3, blank_id: 'b' }] });
    expect(blanksOf(drop)).toEqual(['b', 'a']); // in the order the text gives them
    expect(toCanvas(drop, { a: '1', b: '' })).toEqual({ a: 1 });
  });

  it('matching: answer and match pairs', () => {
    const match = q('matching_question', { answers: [{ id: 5 }, { id: 6 }], answer: [{ answer_id: 5, match_id: 50 }, { answer_id: 6, match_id: '' }] });
    expect(savedAnswer(match)).toEqual({ '5': '50' });
    expect(toCanvas(match, { '5': '50', '6': '' })).toEqual([{ answer_id: 5, match_id: 50 }]);
    expect(isAnswered(match, { '5': '50' })).toBe(false);
    expect(isAnswered(match, { '5': '50', '6': '60' })).toBe(true);
  });
});

describe('small helpers', () => {
  afterEach(() => localStorage.clear());

  it('numbers the blanks in the text as the fields are labelled', () => {
    expect(numberBlanks('<p>[x] and [y] and [z]</p>', ['x', 'y'])).toBe('<p>[1] and [2] and [z]</p>');
  });

  it('reads numbers as students type them', () => {
    expect(parseNumber('1.234,5')).toBe(1234.5);
    expect(parseNumber('1,234.5')).toBe(1234.5);
    expect(parseNumber('1e3')).toBe(1000);
    expect(parseNumber('1,2,3')).toBe(123);
    expect(parseNumber('3 apples')).toBeNull();
    expect(parseNumber('')).toBeNull();
  });

  it('shows the time left', () => {
    expect(formatTimeLeft(3_849_000)).toBe('1:04:09');
    expect(formatTimeLeft(249_000)).toBe('4:09');
    expect(formatTimeLeft(8_100)).toBe('0:09');
    expect(formatTimeLeft(-5)).toBe('0:00');
  });

  it('keeps the questions in order and remembers how far a no-going-back attempt got', () => {
    expect(inOrder([q('a', { id: 2, position: 2 }), q('b', { id: 1, position: 1 })]).map((x) => x.id)).toEqual([1, 2]);
    expect(readReached(9, 1)).toBe(0);
    saveReached(9, 1, 3);
    expect(readReached(9, 1)).toBe(3);
    expect(readReached(9, 2)).toBe(0);
    forgetReached(9, 1);
    expect(readReached(9, 1)).toBe(0);
  });
});
