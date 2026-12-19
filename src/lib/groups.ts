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

/** What the student can do about a group: join it, ask to, switch to it from another of its set, leave it, or nothing. */
export type MembershipChoice = 'join' | 'request' | 'switch' | 'leave' | 'full' | null;

/**
 * The membership button a group gets (`mine`: the student's own groups). Only self sign-up groups
 * (`parent_context_auto_join`) can be left or switched to; a teacher's groups (`invitation_only`) offer nothing. A
 * self sign-up group at its `max_membership` is full.
 */
export function membershipChoice(group: Group, mine: readonly Group[]): MembershipChoice {
  const selfSignup = group.join_level === 'parent_context_auto_join';
  if (mine.some((g) => g.id === group.id)) return selfSignup ? 'leave' : null;
  if (group.join_level === 'parent_context_request') return 'request';
  if (!selfSignup) return null;
  if (group.max_membership != null && (group.members_count ?? 0) >= group.max_membership) return 'full';
  const sameSet = group.group_category_id != null && mine.some((g) => g.group_category_id === group.group_category_id);
  return sameSet ? 'switch' : 'join';
}

/** Whether a cache key changes when the student joins or leaves group `groupId`: their groups, course group lists, that group. */
export const changedByMembership = (key: string, groupId: number): boolean =>
  key === 'groups' || key.startsWith('courseGroups:') || key === `group:${groupId}` || key === `groupMembers:${groupId}`;

/** The addresses typed in an invitation (commas, semicolons, spaces or lines between them), each once; what is not one apart. */
export function parseEmails(text: string): { valid: string[]; invalid: string[] } {
  const all = [...new Set(text.split(/[\s,;]+/).filter(Boolean))];
  const isEmail = (s: string) => /^[^@\s]+@[^@\s.]+(\.[^@\s.]+)+$/.test(s);
  return { valid: all.filter(isEmail), invalid: all.filter((s) => !isEmail(s)) };
}
