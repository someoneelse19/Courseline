// Pure helpers for mastery paths (Canvas's conditional release): what a unit item's paths offer the student now.
import type { MasteryPaths, ModuleItem } from '../api/types';

/** One choice: its set id and the assignments it releases. */
export interface PathOption {
  id: number;
  assignments: { id: number; name: string; points: number | null }[];
}

/**
 * Where the student is on an item's mastery paths: `locked` until it is graded; `choose` while several sets are offered
 * and none is chosen; `chosen` once one is; `assigned` when the score leads to one set only (Canvas gives it);
 * `none` when the score unlocks nothing.
 */
export type PathState = 'locked' | 'choose' | 'chosen' | 'assigned' | 'none';

export function pathOptions(paths: MasteryPaths): PathOption[] {
  return [...(paths.assignment_sets ?? [])]
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
    .map((set) => ({
      id: Number(set.id),
      assignments: (set.assignment_set_associations ?? set.assignments ?? []).map((x) => ({
        id: Number(x.model?.id ?? x.assignment_id),
        name: x.model?.name ?? '',
        points: x.model?.points_possible ?? null,
      })),
    }));
}

export function pathState(paths: MasteryPaths): PathState {
  if (paths.locked) return 'locked';
  if (paths.selected_set_id != null) return 'chosen';
  const sets = paths.assignment_sets ?? [];
  if (sets.length > 1) return 'choose';
  return sets.length === 1 ? 'assigned' : 'none';
}

/** Items that can lead to a mastery path (graded content): a unit without them is not asked about paths. */
export function mayHavePaths(items: Pick<ModuleItem, 'type'>[]): boolean {
  return items.some((it) => it.type === 'Assignment' || it.type === 'Quiz' || it.type === 'Discussion');
}

/** Does choosing a path change the data under `key`? The units, their paths and items, and the assignment lists. */
export function changedByPath(key: string, courseId: number): boolean {
  if ([`modules:${courseId}`, `assignments:${courseId}`, `assignmentGroups:${courseId}`, 'missingSubmissions'].includes(key)) return true;
  return [`masteryPaths:${courseId}:`, `moduleItems:${courseId}:`, 'assignments:all:', 'plannerItems:', `assignmentGroups:${courseId}:`].some((p) => key.startsWith(p));
}
