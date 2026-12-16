// Pure helpers for editing a page where the teacher lets students: who may, and what a change refreshes.
import type { Page } from '../api/types';

/**
 * May the student edit this page? Canvas's `editing_roles`: "students" or "public" in a course, "members" or "public"
 * in a group; never while the page is locked for them.
 */
export function canEditPage(page: Pick<Page, 'editing_roles' | 'locked_for_user'>, where: 'course' | 'group'): boolean {
  if (page.locked_for_user) return false;
  const roles = (page.editing_roles ?? '').split(',').map((r) => r.trim());
  return roles.includes('public') || roles.includes(where === 'course' ? 'students' : 'members');
}

/** A page's context path for the API: `courses/<id>` or `groups/<id>`. */
export const pageContext = (where: 'course' | 'group', id: number) => `${where === 'course' ? 'courses' : 'groups'}/${id}`;

/** Does saving or restoring this page change the data under `key`? Its list, the page itself, its versions. */
export function changedByPageEdit(key: string, where: 'course' | 'group', id: number, slug: string): boolean {
  const context = pageContext(where, id);
  if (key === `pageRevisions:${context}:${slug}`) return true;
  if (where === 'group') return key === `groupPages:${id}`;
  return key === `pages:${id}` || key === `page:${id}:${slug}` || key === `page:${id}:${encodeURIComponent(slug)}`;
}
