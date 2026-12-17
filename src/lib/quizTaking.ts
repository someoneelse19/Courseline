// Taking a classic quiz in Courseline (pages/QuizTakePage): whether it can be taken here, the student's attempts, and
// each kind of question's answer, between what the page holds and the shape Canvas takes (and sends back on resuming).

import type { Assignment, Quiz, QuizQuestion, QuizSubmission } from '../api/types';

/**
 * Where a classic quiz graded as this assignment is taken in Courseline, or null: not a classic quiz (a New Quiz is an
 * external tool, `is_quiz_lti_assignment`, and is taken in Canvas).
 */
export function quizTakePath(courseId: number, a: Pick<Assignment, 'quiz_id' | 'is_quiz_lti_assignment'>): string | null {
  return a.quiz_id != null && !a.is_quiz_lti_assignment ? `/courses/${courseId}/quizzes/${a.quiz_id}/take` : null;
}

/** How the page asks for an answer, by Canvas's question_type. */
export type QuestionKind = 'choice' | 'choices' | 'text' | 'essay' | 'number' | 'blanks' | 'dropdowns' | 'matching' | 'files' | 'none';

const KINDS: Record<string, QuestionKind> = {
  multiple_choice_question: 'choice',
  true_false_question: 'choice',
  multiple_answers_question: 'choices',
  short_answer_question: 'text', // "fill in the blank"
  essay_question: 'essay',
  numerical_question: 'number',
  calculated_question: 'number', // "formula": the numbers in its text are the student's own
  fill_in_multiple_blanks_question: 'blanks',
  multiple_dropdowns_question: 'dropdowns',
  matching_question: 'matching',
  file_upload_question: 'files',
  text_only_question: 'none', // text between questions, nothing to answer
};

/** A question's kind, or null for one Courseline cannot answer (a kind Canvas added later). */
export function kindOf(q: Pick<QuizQuestion, 'question_type'>): QuestionKind | null {
  return KINDS[q.question_type ?? ''] ?? null;
}

/** Why the quiz is taken in Canvas instead, or null when Courseline can take it. */
export function takenInCanvas(quiz: Pick<Quiz, 'require_lockdown_browser' | 'question_types'>): 'lockdown' | 'questions' | null {
  if (quiz.require_lockdown_browser) return 'lockdown';
  if ((quiz.question_types ?? []).some((type) => !(type in KINDS))) return 'questions';
  return null;
}

export interface Attempts {
  /** The attempt that is open (started, not handed in), if any. */
  open: QuizSubmission | null;
  /** Attempts handed in. */
  used: number;
  /** New attempts the student can still start; null when there is no limit. */
  left: number | null;
  /** The quiz submission, with the latest attempt's score; null before the first attempt. */
  latest: QuizSubmission | null;
}

/**
 * The student's attempts. Canvas keeps one quiz submission per student, whose `attempt` counts up: 'untaken' means that
 * attempt is open, 'settings_only' that nothing was taken yet (the teacher only gave extra attempts or time).
 */
export function attemptsOf(quiz: Pick<Quiz, 'allowed_attempts'>, submissions: QuizSubmission[]): Attempts {
  const latest = submissions.reduce<QuizSubmission | null>((a, b) => (!a || (b.attempt ?? 0) > (a.attempt ?? 0) ? b : a), null);
  const open = latest?.workflow_state === 'untaken' ? latest : null;
  const counted = !!latest && latest.workflow_state !== 'settings_only' && latest.workflow_state !== 'preview';
  const used = counted ? Math.max(0, (latest.attempt ?? 0) - (open ? 1 : 0)) : 0;
  const allowed = quiz.allowed_attempts ?? 1;
  const left = allowed < 0 ? null : Math.max(0, allowed + (latest?.extra_attempts ?? 0) - used - (open ? 1 : 0));
  return { open, used, left, latest };
}

/**
 * What the page holds for one question: a choice's answer id; the ids picked or files uploaded; the text typed (an
 * essay's HTML); each blank's text or chosen answer id; or each left-hand item's match id. Ids are strings so every
 * form field can hold them.
 */
export type Answer = string | string[] | Record<string, string> | null;

const str = (v: unknown): string => (v == null ? '' : String(v));
const isRecord = (v: unknown): v is Record<string, string> => !!v && typeof v === 'object' && !Array.isArray(v);
const idOf = (v: unknown): string => (isRecord(v) && 'id' in v ? str((v as { id: unknown }).id) : str(v));

/** The answer Canvas has saved for a question (a resumed attempt's), as the page holds it. */
export function savedAnswer(q: QuizQuestion): Answer {
  const a = q.answer;
  switch (kindOf(q)) {
    case 'choice':
      return a == null || a === '' ? null : str(a);
    case 'choices':
    case 'files':
      return Array.isArray(a) ? a.map(idOf).filter(Boolean) : [];
    case 'text':
    case 'essay':
    case 'number':
      return str(a);
    case 'blanks':
    case 'dropdowns':
      return isRecord(a) ? Object.fromEntries(Object.entries(a).map(([k, v]): [string, string] => [k, str(v)]).filter(([, v]) => v !== '')) : {};
    case 'matching':
      return Array.isArray(a)
        ? Object.fromEntries(
            a
              .filter((p): p is { answer_id: unknown; match_id: unknown } => isRecord(p) && p.answer_id != null && p.match_id != null && str(p.match_id) !== '')
              .map((p): [string, string] => [str(p.answer_id), str(p.match_id)]),
          )
        : {};
    default:
      return null;
  }
}

/**
 * The answer in the shape Canvas takes for the question's kind (Canvas's "Answering questions" formats): an answer id,
 * a list of ids, text or HTML, a number, a blank → text or blank → answer id map, or answer/match pairs. Undefined when
 * there is nothing valid to send yet (a number half typed).
 */
export function toCanvas(q: QuizQuestion, value: Answer): unknown {
  switch (kindOf(q)) {
    case 'choice':
      return typeof value === 'string' && value !== '' ? Number(value) : undefined;
    case 'choices':
    case 'files':
      return Array.isArray(value) ? value.map(Number) : [];
    case 'text':
    case 'essay':
      return typeof value === 'string' ? value : '';
    case 'number': {
      if (typeof value !== 'string' || value.trim() === '') return '';
      return parseNumber(value) ?? undefined;
    }
    case 'blanks':
      return isRecord(value) ? { ...value } : {};
    case 'dropdowns':
      return isRecord(value) ? Object.fromEntries(Object.entries(value).filter(([, v]) => v !== '').map(([k, v]) => [k, Number(v)])) : {};
    case 'matching':
      return isRecord(value)
        ? Object.entries(value)
            .filter(([, matchId]) => matchId !== '')
            .map(([answerId, matchId]) => ({ answer_id: Number(answerId), match_id: Number(matchId) }))
        : [];
    default:
      return undefined;
  }
}

/** Whether a question is fully answered (every blank, every pair), for the count shown before handing in. */
export function isAnswered(q: QuizQuestion, value: Answer): boolean {
  switch (kindOf(q)) {
    case 'choice':
      return typeof value === 'string' && value !== '';
    case 'choices':
    case 'files':
      return Array.isArray(value) && value.length > 0;
    case 'text':
      return typeof value === 'string' && value.trim() !== '';
    case 'number':
      return typeof value === 'string' && parseNumber(value) != null;
    case 'essay':
      // Tags and spaces are not an answer; a picture is.
      return typeof value === 'string' && value.replace(/<(?!img\b)[^>]*>/gi, '').replace(/&nbsp;/g, ' ').trim() !== '';
    case 'blanks':
    case 'dropdowns': {
      const blanks = blanksOf(q);
      return isRecord(value) && blanks.length > 0 && blanks.every((b) => (value[b] ?? '').trim() !== '');
    }
    case 'matching':
      return isRecord(value) && (q.answers ?? []).length > 0 && (q.answers ?? []).every((a) => !!value[str(a.id)]);
    case 'none':
      return true;
    default:
      return false;
  }
}

/** The blanks of a fill-in-multiple-blanks or dropdowns question ("[color]" in its text), in the order they come. */
export function blanksOf(q: QuizQuestion): string[] {
  const text = q.question_text ?? '';
  const fromAnswers = [...new Set((q.answers ?? []).map((a) => a.blank_id).filter((b): b is string => !!b))];
  // A student is not always sent the blanks' answers (they would give them away): then the text says which there are.
  const names = fromAnswers.length > 0 ? fromAnswers : [...new Set([...text.matchAll(/\[([^[\]<>"]+)\]/g)].map((m) => m[1]))];
  const at = (name: string) => {
    const i = text.indexOf(`[${name}]`);
    return i < 0 ? Infinity : i;
  };
  return [...names].sort((a, b) => at(a) - at(b));
}

/** The question's text with each blank shown by its number, [1], [2]…, as the fields under it are labelled. */
export function numberBlanks(html: string, blanks: string[]): string {
  const number = new Map(blanks.map((b, i) => [b, i + 1]));
  return html.replace(/\[([^[\]<>"]+)\]/g, (whole, name: string) => (number.has(name) ? `[${number.get(name)}]` : whole));
}

/** A dropdowns question's choices for one blank. */
export function optionsFor(q: QuizQuestion, blank: string) {
  return (q.answers ?? []).filter((a) => a.blank_id === blank);
}

/**
 * A number as the student typed it, with a decimal point or a decimal comma: "3.5", "3,5", "-2", "1e3", "1,234.5",
 * "1.234,5". Null when it is not a number.
 */
export function parseNumber(text: string): number | null {
  let s = text.trim().replace(/\s/g, '');
  if (s === '') return null;
  const comma = s.lastIndexOf(',');
  const dot = s.lastIndexOf('.');
  if (comma >= 0 && dot >= 0) s = comma > dot ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (comma >= 0) s = s.indexOf(',') === comma ? s.replace(',', '.') : s.replace(/,/g, '');
  if (!/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Time left as the timer shows it: "1:04:09", "4:09", "0:09". */
export function formatTimeLeft(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

/** The questions in the order the quiz gives them. */
export function inOrder(questions: QuizQuestion[]): QuizQuestion[] {
  return [...questions].sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
}

// One question at a time with no going back: how far the student has got, kept in this browser so that reloading the
// page does not reopen questions already left. Cleared when the attempt is handed in.
const reachedKey = (submissionId: number, attempt: number) => `courseline.quizReached.${submissionId}.${attempt}`;

export function readReached(submissionId: number, attempt: number): number {
  try {
    const n = Number(localStorage.getItem(reachedKey(submissionId, attempt)));
    return Number.isInteger(n) && n > 0 ? n : 0;
  } catch {
    return 0;
  }
}

export function saveReached(submissionId: number, attempt: number, index: number): void {
  try {
    localStorage.setItem(reachedKey(submissionId, attempt), String(index));
  } catch {
    /* not kept: a reload starts at the first unanswered question */
  }
}

export function forgetReached(submissionId: number, attempt: number): void {
  try {
    localStorage.removeItem(reachedKey(submissionId, attempt));
  } catch {
    /* nothing to clear */
  }
}
