import { describe, expect, it } from 'vitest';
import { canEditPage, changedByPageEdit, pageContext } from './pageEditing';

describe('page editing', () => {
  it("follows the page's editing roles: students in a course, members in a group, anyone when public", () => {
    expect(canEditPage({ editing_roles: 'teachers' }, 'course')).toBe(false);
    expect(canEditPage({ editing_roles: 'teachers,students' }, 'course')).toBe(true);
    expect(canEditPage({ editing_roles: 'members' }, 'course')).toBe(false);
    expect(canEditPage({ editing_roles: 'members' }, 'group')).toBe(true);
    expect(canEditPage({ editing_roles: 'public' }, 'group')).toBe(true);
    expect(canEditPage({ editing_roles: 'teachers, students', locked_for_user: true }, 'course')).toBe(false);
    expect(canEditPage({}, 'course')).toBe(false);
  });

  it('refreshes the page, its list and its versions', () => {
    expect(pageContext('group', 5)).toBe('groups/5');
    const course = (k: string) => changedByPageEdit(k, 'course', 1, 'lab notes');
    expect(['pages:1', 'page:1:lab notes', 'page:1:lab%20notes', 'pageRevisions:courses/1:lab notes'].every(course)).toBe(true);
    expect(['pages:2', 'page:1:other', 'groupPages:1'].some(course)).toBe(false);
    expect(changedByPageEdit('groupPages:5', 'group', 5, 'x')).toBe(true);
  });
});
