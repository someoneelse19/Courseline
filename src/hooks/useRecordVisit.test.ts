import { describe, expect, it } from 'vitest';
import { courseTabTitle, screenTitle } from './useRecordVisit';

describe('what goes in Courseline\'s history', () => {
  it('names the main screens, and leaves Settings out', () => {
    expect(screenTitle('/')).toBe('Dashboard');
    expect(screenTitle('/calendar/')).toBe('Calendar');
    expect(screenTitle('/settings')).toBeNull();
    expect(screenTitle('/courses/1')).toBeNull();
  });

  it('names a course tab, but not an item inside it (items record themselves)', () => {
    expect(courseTabTitle('/courses/12', 12)).toBe('Pages');
    expect(courseTabTitle('/courses/12/grades', 12)).toBe('Grades');
    expect(courseTabTitle('/courses/12/assignments/5', 12)).toBeNull();
  });
});
