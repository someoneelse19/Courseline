// Canvas's planner read as graded work, for the Calendar and All assignments: one list across every course, instead of
// each course's whole assignment list. An item carries the due date, the points and how the student's submission stands,
// but not the score, the date it closes, or work with no due date (see hooks/useCanvasData/work.ts for those).

import type { Assignment, PlannerItem, PlannerSubmissions, Submission } from '../api/types';

export interface PlannedAssignment extends Assignment {
  /**
   * Feedback the student has not opened. Undefined when the planner can't tell (a graded discussion, whose "new" may be
   * only a reply; work that came from the course's own list): ask the course's read states.
   */
  newFeedback?: boolean;
}

export interface PlannerWork {
  work: PlannedAssignment[];
  /** Courses with graded work in the planner whose assignment can't be told: read their own list instead. */
  unclear: Set<number>;
}

/** Courses ask for their work in the planner as `course_<id>`. */
export const workContexts = (courseIds: readonly number[]): string[] => courseIds.map((id) => `course_${id}`);

const ASSIGNMENT_PATH = /\/assignments\/(\d+)/;

/** The assignment a planner item is about: undefined when it is graded but does not say; null when it is not graded work. */
function assignmentIdOf(item: PlannerItem): number | null | undefined {
  switch (item.plannable_type) {
    case 'assignment':
      return Number(item.plannable_id);
    case 'sub_assignment': {
      // One part of a discussion with checkpoints: an id of its own, under the assignment its address names.
      const parent = ASSIGNMENT_PATH.exec(item.html_url ?? '')?.[1];
      return parent ? Number(parent) : undefined;
    }
    case 'quiz':
    case 'discussion_topic': {
      // `plannable_id` is the quiz's or discussion's. Without a submission it is not graded (a practice quiz).
      if (!item.submissions) return null;
      const id = item.plannable.assignment_id ?? ASSIGNMENT_PATH.exec(item.html_url ?? '')?.[1];
      return id != null ? Number(id) : undefined;
    }
    default:
      return null;
  }
}

/** A grade the teacher has not released yet is told as graded, with no `posted_at`: to the student it is not graded. */
function submissionOf(s: PlannerSubmissions | false | undefined): Submission {
  if (!s) return { workflow_state: 'unsubmitted' };
  const graded = !!s.graded && s.posted_at !== null;
  return {
    workflow_state: graded ? 'graded' : s.submitted ? 'submitted' : 'unsubmitted',
    excused: !!s.excused,
    late: !!s.late,
    missing: !!s.missing,
  };
}

/**
 * The graded work among planner items. `stillOpen`: the missing work Canvas says can still be handed in (its ids); the
 * rest of what is missing is closed. Undefined when not known: then nothing is called closed.
 */
export function plannerWork(items: readonly PlannerItem[], stillOpen?: ReadonlySet<number>): PlannerWork {
  const work = new Map<string, PlannedAssignment>();
  const unclear = new Set<number>();
  for (const item of items) {
    if (item.course_id == null) continue;
    const courseId = Number(item.course_id);
    const id = assignmentIdOf(item);
    if (id === null) continue;
    if (id === undefined) {
      unclear.add(courseId);
      continue;
    }
    const submission = submissionOf(item.submissions);
    // The item's own date is the student's; a quiz's `due_at` is everyone's.
    const due = item.plannable_date ?? item.plannable.due_at ?? null;
    const isTopic = item.plannable_type === 'discussion_topic' || item.plannable_type === 'sub_assignment';
    // The parts of a discussion with checkpoints are two entries with the same id, told apart by their dates.
    work.set(`${id}:${due}`, {
      id,
      course_id: courseId,
      name: item.plannable.title ?? item.plannable.name ?? '',
      due_at: due,
      points_possible: item.plannable.points_possible ?? null,
      html_url: item.html_url ?? '',
      submission,
      ...(submission.missing && stillOpen && !stillOpen.has(id) ? { locked_for_user: true } : {}),
      ...(isTopic && item.new_activity ? {} : { newFeedback: !!item.new_activity }),
    });
  }
  return { work: [...work.values()].filter((a) => !unclear.has(a.course_id)), unclear };
}

/** For a list with one row per assignment: of a discussion's parts, the first still to do, else the last. */
export function onePerAssignment(list: readonly PlannedAssignment[], isDone: (a: Assignment) => boolean): PlannedAssignment[] {
  const rows = new Map<number, PlannedAssignment>();
  for (const a of [...list].sort((x, y) => (x.due_at ?? '').localeCompare(y.due_at ?? ''))) {
    const kept = rows.get(a.id);
    if (!kept || isDone(kept)) rows.set(a.id, a);
  }
  return [...rows.values()];
}

/** Dates are asked for in stretches of about this many days, at the same time: Canvas gives a long list page by page. */
const STRETCH_DAYS = 92;
/** How far back and ahead All assignments looks. */
const MONTHS_BACK_MAX = 24;
const MONTHS_AHEAD = 12;

const dayOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** The dates All assignments covers. `cut`: a course may have older work than that. */
export interface WorkSpan {
  start: string;
  end: string;
  cut: boolean;
}

/**
 * From a month before the oldest course shown began (its own date, else its term's, else when it was made) to a year
 * from now; at least a year back, at most two.
 */
export function workSpan(courses: readonly { start_at?: string | null; created_at?: string | null; term?: { start_at?: string | null } | null }[], now: Date): WorkSpan {
  const back = (months: number) => new Date(now.getFullYear(), now.getMonth() - months, 1);
  const starts = courses.map((c) => Date.parse(c.start_at ?? c.term?.start_at ?? c.created_at ?? '')).filter((ms) => !Number.isNaN(ms));
  const monthBefore = (ms: number) => new Date(new Date(ms).getFullYear(), new Date(ms).getMonth() - 1, 1);
  const oldest = starts.length ? monthBefore(Math.min(...starts)) : back(12);
  const limit = back(MONTHS_BACK_MAX);
  const start = oldest < limit ? limit : oldest > back(12) ? back(12) : oldest;
  return { start: dayOf(start), end: dayOf(new Date(now.getFullYear(), now.getMonth() + MONTHS_AHEAD + 1, 0)), cut: oldest < limit };
}

/** A span in stretches that follow each other with no day in two of them. */
export function stretches(start: string, end: string): { start: string; end: string }[] {
  const out: { start: string; end: string }[] = [];
  const last = new Date(`${end}T12:00:00`);
  for (let from = new Date(`${start}T12:00:00`); from <= last; ) {
    const to = new Date(from);
    to.setDate(to.getDate() + STRETCH_DAYS - 1);
    out.push({ start: dayOf(from), end: dayOf(to < last ? to : last) });
    from = new Date(to);
    from.setDate(from.getDate() + 1);
  }
  return out;
}
