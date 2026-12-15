// Grades area: letter grades. A course's grading scheme (Canvas's "grading standard": letters with the lowest share of
// the points each needs), the letter a percentage earns in it, and the "letters only" courses
// (`restrict_quantitative_data`), where students see letters instead of points and percentages. Pure, no React.

import type { Assignment, AssignmentGroup, Course, GradingSchemeRow, GradingStandard, Submission } from '../api/types';
import { formatGrade, getGrade, totalHidden } from './format';
import { t } from '../i18n';

/** Canvas's default grading scheme, used by a course that turns letter grades on without choosing a scheme. */
export const CANVAS_DEFAULT_SCHEME: GradingSchemeRow[] = [
  { name: 'A', value: 0.94 },
  { name: 'A-', value: 0.9 },
  { name: 'B+', value: 0.87 },
  { name: 'B', value: 0.84 },
  { name: 'B-', value: 0.8 },
  { name: 'C+', value: 0.77 },
  { name: 'C', value: 0.74 },
  { name: 'C-', value: 0.7 },
  { name: 'D+', value: 0.67 },
  { name: 'D', value: 0.64 },
  { name: 'D-', value: 0.61 },
  { name: 'F', value: 0 },
];

const byValue = (rows: GradingSchemeRow[]) => [...rows].sort((a, b) => b.value - a.value);

/**
 * The letter `percent` (0 to 100, or above with extra credit) earns: the first letter, from the top, whose lower bound
 * it reaches; below every bound, the lowest letter. Rounded as Canvas's scoreToGrade does (four significant digits on
 * both sides), so 93.996% is an A where the A starts at 94%. null for no percentage or no scheme.
 */
export function letterFor(percent: number | null | undefined, scheme: GradingSchemeRow[] | null | undefined): string | null {
  if (percent == null || !Number.isFinite(percent) || !scheme?.length) return null;
  const rows = byValue(scheme);
  const score = Math.max(0, parseFloat(percent.toPrecision(4)));
  const row = rows.find((r, i) => score >= parseFloat((r.value * 100).toPrecision(4)) || i === rows.length - 1);
  return row?.name ?? null;
}

/** The middle of a letter's range, as a share (0 to 1): what a letter alone stands for in a what-if. null if not in the scheme. */
export function letterMidpoint(letter: string | null | undefined, scheme: GradingSchemeRow[] | null | undefined): number | null {
  if (!letter || !scheme?.length) return null;
  const rows = byValue(scheme);
  const i = rows.findIndex((r) => r.name.trim().toLowerCase() === letter.trim().toLowerCase());
  if (i < 0) return null;
  const top = i === 0 ? Math.max(1, rows[0].value) : rows[i - 1].value;
  return (rows[i].value + top) / 2;
}

/** The lowest share (0 to 1) a letter needs, for drawing a ring; null if the letter is not in the scheme. */
export function letterFloor(letter: string | null | undefined, scheme: GradingSchemeRow[] | null | undefined): number | null {
  if (!letter || !scheme?.length) return null;
  return scheme.find((r) => r.name.trim().toLowerCase() === letter.trim().toLowerCase())?.value ?? null;
}

/** The course shows students letters only: no points, no percentages (Canvas's "Restrict quantitative data"). */
export function lettersOnly(course: Course | undefined | null): boolean {
  return !!course?.restrict_quantitative_data;
}

/**
 * The scheme a course's letters come from: the one Canvas returned for its `grading_standard_id`; with no standard id,
 * Canvas's default scheme when the course uses letters (letters only, or Canvas gave a letter grade); else none.
 * A standard that could not be read gives none: its letters are unknown, so nothing is guessed.
 */
export function schemeFor(course: Course | undefined | null, standard: GradingStandard | null | undefined): GradingSchemeRow[] | null {
  if (!course) return null;
  if (standard?.grading_scheme?.length) return standard.grading_scheme;
  if (course.grading_standard_id != null) return null;
  const e = course.enrollments?.find((x) => x.type === 'student');
  const usesLetters = lettersOnly(course) || !!(e?.computed_current_grade || e?.current_period_computed_current_grade);
  return usesLetters ? CANVAS_DEFAULT_SCHEME : null;
}

/** Grading types whose `grade` is not a number of points or a percentage. */
const LETTER_TYPES = new Set(['letter_grade', 'gpa_scale', 'pass_fail']);

/** "complete" / "incomplete" (pass/fail) in the app's language; any other grade as Canvas wrote it. */
function shownGrade(grade: string): string {
  if (grade === 'complete') return t('Complete');
  if (grade === 'incomplete') return t('Incomplete');
  return grade;
}

/** A grade that is a number or a percentage ("8.5", "85%"), not a letter. */
const numeric = (grade: string) => /^-?\d+(\.\d+)?%?$/.test(grade.trim());

/**
 * An assignment's grade as a letter: Canvas's own `grade` when it is one (a letter-graded assignment, pass/fail, or a
 * letters-only course, where Canvas sends the letter), else the letter its score earns in `scheme`. null when not graded,
 * excused, or no letter can be told.
 */
export function submissionLetter(a: Assignment, scheme: GradingSchemeRow[] | null | undefined, sub: Submission | undefined = a.submission): string | null {
  if (!sub || sub.excused) return null;
  const grade = sub.grade?.trim();
  if (grade && (LETTER_TYPES.has(a.grading_type ?? '') || !numeric(grade))) return shownGrade(grade);
  const points = a.points_possible ?? 0;
  if (sub.score == null || points <= 0) return null;
  return letterFor((sub.score / points) * 100, scheme);
}

/**
 * Letters-only courses: Canvas may send a letter (`grade`) and no score. For the grade maths (the what-ifs), each such
 * submission is given the middle of its letter's range as its score. Assignments with a score, or a letter outside the
 * scheme, are left as they are. Returns the same array when nothing changes.
 */
export function fillScoresFromLetters(groups: AssignmentGroup[], scheme: GradingSchemeRow[] | null | undefined): AssignmentGroup[] {
  if (!scheme?.length) return groups;
  let changed = false;
  const out = groups.map((g) => {
    if (!g.assignments?.length) return g;
    let groupChanged = false;
    const assignments = g.assignments.map((a) => {
      const sub = a.submission;
      const points = a.points_possible ?? 0;
      if (!sub || sub.score != null || sub.excused || !sub.grade || points <= 0) return a;
      const mid = letterMidpoint(sub.grade, scheme);
      if (mid == null) return a;
      groupChanged = true;
      return { ...a, submission: { ...sub, score: mid * points } };
    });
    if (!groupChanged) return g;
    changed = true;
    return { ...g, assignments };
  });
  return changed ? out : groups;
}

/**
 * Letters-only courses: a course's letter as the course list carries it (header, cards, sidebar, dashboard): Canvas's
 * letter, else the letter its percentage earns in Canvas's default scheme when the course chose no scheme of its own.
 * null for none (or a total the teacher hides).
 */
export function courseLetter(course: Course): string | null {
  if (totalHidden(course)) return null;
  const g = getGrade(course);
  if (g.letter) return g.letter;
  return course.grading_standard_id == null ? letterFor(g.score, CANVAS_DEFAULT_SCHEME) : null;
}

/** A course's grade as text: the letter alone in a letters-only course, else percentage and letter (formatGrade). */
export function courseGradeText(course: Course): string {
  if (lettersOnly(course)) return courseLetter(course) ?? '—';
  return formatGrade(getGrade(course));
}
