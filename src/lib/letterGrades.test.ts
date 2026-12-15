import { describe, expect, it } from 'vitest';
import type { Assignment, AssignmentGroup, Course } from '../api/types';
import {
  CANVAS_DEFAULT_SCHEME,
  courseGradeText,
  courseLetter,
  fillScoresFromLetters,
  letterFloor,
  letterFor,
  letterMidpoint,
  lettersOnly,
  schemeFor,
  submissionLetter,
} from './letterGrades';

const passFail = [
  { name: 'Pass', value: 0.6 },
  { name: 'Fail', value: 0 },
];

describe('letterFor (scheme lookup)', () => {
  it('gives the letter whose lower bound the percentage reaches', () => {
    expect(letterFor(100, CANVAS_DEFAULT_SCHEME)).toBe('A');
    expect(letterFor(94, CANVAS_DEFAULT_SCHEME)).toBe('A');
    expect(letterFor(93.9, CANVAS_DEFAULT_SCHEME)).toBe('A-');
    expect(letterFor(90, CANVAS_DEFAULT_SCHEME)).toBe('A-');
    expect(letterFor(89.99, CANVAS_DEFAULT_SCHEME)).toBe('B+');
    expect(letterFor(61, CANVAS_DEFAULT_SCHEME)).toBe('D-');
    expect(letterFor(60.9, CANVAS_DEFAULT_SCHEME)).toBe('F');
    expect(letterFor(0, CANVAS_DEFAULT_SCHEME)).toBe('F');
  });

  it('rounds as Canvas does (four significant digits), so floating-point sums do not fall below a bound', () => {
    expect(letterFor(93.996, CANVAS_DEFAULT_SCHEME)).toBe('A');
    expect(letterFor(((0.94 * 10) / 10) * 100, CANVAS_DEFAULT_SCHEME)).toBe('A');
    expect(letterFor(93.94, CANVAS_DEFAULT_SCHEME)).toBe('A-');
  });

  it('handles extra credit, negative scores and a scheme in any order', () => {
    expect(letterFor(112, CANVAS_DEFAULT_SCHEME)).toBe('A');
    expect(letterFor(-5, CANVAS_DEFAULT_SCHEME)).toBe('F');
    expect(letterFor(60, [...passFail].reverse())).toBe('Pass');
    expect(letterFor(59.9, passFail)).toBe('Fail');
  });

  it('gives the lowest letter even when its bound is above 0', () => {
    expect(letterFor(10, [{ name: 'S', value: 0.5 }, { name: 'U', value: 0.2 }])).toBe('U');
  });

  it('gives null without a percentage or a scheme', () => {
    expect(letterFor(null, CANVAS_DEFAULT_SCHEME)).toBeNull();
    expect(letterFor(undefined, CANVAS_DEFAULT_SCHEME)).toBeNull();
    expect(letterFor(NaN, CANVAS_DEFAULT_SCHEME)).toBeNull();
    expect(letterFor(90, null)).toBeNull();
    expect(letterFor(90, [])).toBeNull();
  });
});

describe('letter ranges', () => {
  it('gives the middle of a letter’s range and its floor', () => {
    expect(letterMidpoint('A', CANVAS_DEFAULT_SCHEME)).toBeCloseTo(0.97);
    expect(letterMidpoint('B', CANVAS_DEFAULT_SCHEME)).toBeCloseTo(0.855);
    expect(letterMidpoint('f', CANVAS_DEFAULT_SCHEME)).toBeCloseTo(0.305);
    expect(letterMidpoint('Z', CANVAS_DEFAULT_SCHEME)).toBeNull();
    expect(letterFloor('B+', CANVAS_DEFAULT_SCHEME)).toBe(0.87);
    expect(letterFloor('Z', CANVAS_DEFAULT_SCHEME)).toBeNull();
  });

  it('keeps each midpoint inside its own letter', () => {
    for (const r of CANVAS_DEFAULT_SCHEME) expect(letterFor(letterMidpoint(r.name, CANVAS_DEFAULT_SCHEME)! * 100, CANVAS_DEFAULT_SCHEME)).toBe(r.name);
  });
});

const student = (more: object = {}) => ({ type: 'student', enrollment_state: 'active', ...more });
const course = (more: Partial<Course> = {}, enrollment: object = {}): Course => ({ id: 1, name: 'Bio', enrollments: [student(enrollment)], ...more });

describe('which scheme a course goes by', () => {
  const standard = { id: 5, grading_scheme: passFail };
  it('uses the course’s own standard when it was read', () => {
    expect(schemeFor(course({ grading_standard_id: 5 }), standard)).toBe(passFail);
  });
  it('guesses nothing when the course names a standard that could not be read', () => {
    expect(schemeFor(course({ grading_standard_id: 5, restrict_quantitative_data: true }, { computed_current_grade: 'B' }), null)).toBeNull();
  });
  it('uses Canvas’s default scheme for letters with no standard named', () => {
    expect(schemeFor(course({}, { computed_current_grade: 'B' }), null)).toBe(CANVAS_DEFAULT_SCHEME);
    expect(schemeFor(course({ restrict_quantitative_data: true }), null)).toBe(CANVAS_DEFAULT_SCHEME);
  });
  it('has no scheme for a course without letters', () => {
    expect(schemeFor(course({}, { computed_current_score: 88 }), null)).toBeNull();
    expect(schemeFor(undefined, null)).toBeNull();
  });
});

const assignment = (more: Partial<Assignment>): Assignment => ({ id: 1, course_id: 1, name: 'Lab', due_at: null, points_possible: 10, html_url: '', ...more });

describe('submissionLetter', () => {
  it('prefers Canvas’s own letter', () => {
    expect(submissionLetter(assignment({ grading_type: 'letter_grade', submission: { workflow_state: 'graded', grade: 'B-', score: 9.9 } }), CANVAS_DEFAULT_SCHEME)).toBe('B-');
    // A letters-only course: Canvas sends the letter on a points assignment, maybe with no score.
    expect(submissionLetter(assignment({ grading_type: 'points', submission: { workflow_state: 'graded', grade: 'C+' } }), CANVAS_DEFAULT_SCHEME)).toBe('C+');
  });
  it('works the letter out from a numeric grade’s score', () => {
    expect(submissionLetter(assignment({ grading_type: 'points', submission: { workflow_state: 'graded', grade: '9.4', score: 9.4 } }), CANVAS_DEFAULT_SCHEME)).toBe('A');
    expect(submissionLetter(assignment({ grading_type: 'percent', submission: { workflow_state: 'graded', grade: '85%', score: 8.5 } }), CANVAS_DEFAULT_SCHEME)).toBe('B');
  });
  it('translates pass/fail', () => {
    expect(submissionLetter(assignment({ grading_type: 'pass_fail', submission: { workflow_state: 'graded', grade: 'complete', score: 10 } }), null)).toBe('Complete');
  });
  it('gives null when not graded, excused, or with nothing to go by', () => {
    expect(submissionLetter(assignment({}), CANVAS_DEFAULT_SCHEME)).toBeNull();
    expect(submissionLetter(assignment({ submission: { workflow_state: 'graded', excused: true, grade: 'EX' } }), CANVAS_DEFAULT_SCHEME)).toBeNull();
    expect(submissionLetter(assignment({ submission: { workflow_state: 'graded', grade: '9', score: 9 } }), null)).toBeNull();
    expect(submissionLetter(assignment({ points_possible: 0, submission: { workflow_state: 'graded', score: 2 } }), CANVAS_DEFAULT_SCHEME)).toBeNull();
  });
});

describe('fillScoresFromLetters', () => {
  const groups = (subs: Assignment['submission'][]): AssignmentGroup[] => [
    { id: 1, name: 'Labs', position: 1, group_weight: 0, assignments: subs.map((submission, i) => assignment({ id: i + 1, submission })) },
  ];
  it('gives a letter with no score the middle of its range', () => {
    const out = fillScoresFromLetters(groups([{ workflow_state: 'graded', grade: 'A' }, { workflow_state: 'graded', grade: '7', score: 7 }]), CANVAS_DEFAULT_SCHEME);
    expect(out[0].assignments![0].submission!.score).toBeCloseTo(9.7);
    expect(out[0].assignments![1].submission!.score).toBe(7);
  });
  it('returns the same array when nothing changes', () => {
    const g = groups([{ workflow_state: 'graded', grade: 'Z' }, { workflow_state: 'unsubmitted' }]);
    expect(fillScoresFromLetters(g, CANVAS_DEFAULT_SCHEME)).toBe(g);
    expect(fillScoresFromLetters(g, null)).toBe(g);
  });
});

describe('course letters', () => {
  it('knows a letters-only course', () => {
    expect(lettersOnly(course({ restrict_quantitative_data: true }))).toBe(true);
    expect(lettersOnly(course())).toBe(false);
    expect(lettersOnly(undefined)).toBe(false);
  });
  it('shows the letter alone in a letters-only course, Canvas’s first', () => {
    expect(courseGradeText(course({ restrict_quantitative_data: true }, { computed_current_score: 95, computed_current_grade: 'B' }))).toBe('B');
    expect(courseGradeText(course({ restrict_quantitative_data: true }, { computed_current_score: 95 }))).toBe('A');
    expect(courseGradeText(course({ restrict_quantitative_data: true, grading_standard_id: 3 }, { computed_current_score: 95 }))).toBe('—');
    expect(courseGradeText(course({ restrict_quantitative_data: true }))).toBe('—');
  });
  it('shows percentage and letter otherwise', () => {
    expect(courseGradeText(course({}, { computed_current_score: 92.44, computed_current_grade: 'A-' }))).toBe('92.4% (A-)');
  });
  it('shows no letter for a total the teacher hides', () => {
    expect(courseLetter(course({ restrict_quantitative_data: true, hide_final_grades: true }, { computed_current_grade: 'A' }))).toBeNull();
  });
});
