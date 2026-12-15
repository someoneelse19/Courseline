import type { Group } from '../api/types';

/**
 * The student's groups split into current and past: a group is past when Canvas says it has concluded, or its course
 * is not among the active ones (when those are known). Each part sorted by name.
 */
export function splitGroups(groups: Group[], activeCourseIds: ReadonlySet<number>): { current: Group[]; past: Group[] } {
  const isPast = (g: Group) => g.concluded === true || (g.context_type === 'Course' && g.course_id != null && activeCourseIds.size > 0 && !activeCourseIds.has(g.course_id));
  const byName = (a: Group, b: Group) => a.name.localeCompare(b.name);
  return { current: groups.filter((g) => !isPast(g)).sort(byName), past: groups.filter(isPast).sort(byName) };
}
