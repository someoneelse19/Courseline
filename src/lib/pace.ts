// A course's schedule by unit: the student's own due dates grouped by the unit each is in, with how far along they are.
// Canvas's course pacing is the teacher's tool and has no student side in its API, but the dates it gives a student are
// the due dates of their assignments, so this shows the same plan.

import type { Assignment, Module, ModuleItem } from '../api/types';
import { isDone, isMissing } from './assignmentState';
import { isPast } from './format';

export interface PaceUnit {
  /** The unit's id, or null for the work in no unit. */
  id: number | null;
  name: string;
  work: Assignment[];
  done: number;
  late: number;
  /** The first and last due dates in it (ISO), when any has one. */
  from: string | null;
  to: string | null;
}

export interface Pace {
  units: PaceUnit[];
  done: number;
  total: number;
  late: number;
  /** Whole days since the oldest work that is late was due; 0 when nothing is. */
  daysBehind: number;
  /** The next work due and not done. */
  next: Assignment | null;
}

/** Past its due date and not handed in (whether or not Canvas has marked it missing yet). */
export const isLate = (a: Assignment): boolean => !isDone(a) && (isMissing(a) || isPast(a.due_at));

function workOf(item: ModuleItem, assignments: readonly Assignment[]): Assignment | undefined {
  const id = Number(item.content_id);
  switch (item.type) {
    case 'Assignment':
      return assignments.find((a) => Number(a.id) === id);
    case 'Quiz':
      return assignments.find((a) => a.quiz_id != null && Number(a.quiz_id) === id);
    case 'Discussion':
      return assignments.find((a) => a.discussion_topic != null && Number(a.discussion_topic.id) === id);
    default:
      return undefined;
  }
}

/** `otherName`: what to call the work in no unit. Units with no graded work are left out. */
export function paceOf(modules: readonly Module[], assignments: readonly Assignment[], otherName: string, now = Date.now()): Pace {
  const placed = new Set<number>();
  const unit = (id: number | null, name: string, work: Assignment[]): PaceUnit => {
    const dates = work.flatMap((a) => (a.due_at ? [a.due_at] : [])).sort();
    return { id, name, work, done: work.filter(isDone).length, late: work.filter(isLate).length, from: dates[0] ?? null, to: dates.at(-1) ?? null };
  };
  const units = [...modules]
    .sort((a, b) => a.position - b.position)
    .map((m) => {
      const work: Assignment[] = [];
      for (const item of m.items ?? []) {
        const a = workOf(item, assignments);
        if (!a || placed.has(a.id)) continue; // in two units: under the first
        placed.add(a.id);
        work.push(a);
      }
      return unit(m.id, m.name, work);
    });
  const rest = assignments.filter((a) => !placed.has(a.id)).sort((a, b) => (a.due_at ?? '9').localeCompare(b.due_at ?? '9'));
  const all = [...units, unit(null, otherName, rest)].filter((u) => u.work.length > 0);
  const late = assignments.filter(isLate).flatMap((a) => (a.due_at ? [Date.parse(a.due_at)] : []));
  const ahead = assignments.filter((a) => a.due_at && !isDone(a) && Date.parse(a.due_at) >= now).sort((a, b) => a.due_at!.localeCompare(b.due_at!));
  return {
    units: all,
    done: assignments.filter(isDone).length,
    total: assignments.length,
    late: assignments.filter(isLate).length,
    daysBehind: late.length ? Math.max(1, Math.floor((now - Math.min(...late)) / (24 * 3600e3))) : 0,
    next: ahead[0] ?? null,
  };
}
