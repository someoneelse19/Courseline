import { describe, expect, it } from 'vitest';
import { changedByPath, mayHavePaths, pathOptions, pathState } from './masteryPaths';

const set = (id: number, position: number, names: string[], key: 'assignment_set_associations' | 'assignments' = 'assignment_set_associations') => ({
  id,
  position,
  [key]: names.map((name, i) => ({ assignment_id: id * 10 + i, model: { id: id * 10 + i, name, points_possible: 5 } })),
});

describe('mastery paths', () => {
  it("reads each set's assignments in order, in Canvas's newer and older shapes", () => {
    expect(pathOptions({ assignment_sets: [set(2, 2, ['Extra practice']), set(1, 1, ['Challenge A', 'Challenge B'], 'assignments')] })).toEqual([
      { id: 1, assignments: [{ id: 10, name: 'Challenge A', points: 5 }, { id: 11, name: 'Challenge B', points: 5 }] },
      { id: 2, assignments: [{ id: 20, name: 'Extra practice', points: 5 }] },
    ]);
    expect(pathOptions({ assignment_sets: [{ id: 3, assignment_set_associations: [{ assignment_id: 31 }] }] })).toEqual([{ id: 3, assignments: [{ id: 31, name: '', points: null }] }]);
  });

  it('says what the student can do: wait for the grade, choose, or see what was chosen or given', () => {
    expect(pathState({ locked: true, assignment_sets: [set(1, 1, ['A']), set(2, 2, ['B'])] })).toBe('locked');
    expect(pathState({ locked: false, assignment_sets: [set(1, 1, ['A']), set(2, 2, ['B'])] })).toBe('choose');
    expect(pathState({ locked: false, assignment_sets: [set(1, 1, ['A']), set(2, 2, ['B'])], selected_set_id: 2 })).toBe('chosen');
    expect(pathState({ locked: false, assignment_sets: [set(1, 1, ['A'])] })).toBe('assigned');
    expect(pathState({ locked: false, assignment_sets: [] })).toBe('none');
    expect(pathState({})).toBe('none');
  });

  it('asks about paths only for units with graded items', () => {
    expect(mayHavePaths([{ type: 'Page' }, { type: 'File' }])).toBe(false);
    expect(mayHavePaths([{ type: 'Page' }, { type: 'Quiz' }])).toBe(true);
  });

  it('refreshes the units, their paths and the assignment lists after a choice', () => {
    expect(['modules:1', 'masteryPaths:1:4', 'moduleItems:1:4', 'assignments:1', 'assignments:all:1,2', 'plannerItems:x', 'missingSubmissions'].every((k) => changedByPath(k, 1))).toBe(true);
    expect(['modules:2', 'masteryPaths:2:4', 'pages:1', 'files:1'].some((k) => changedByPath(k, 1))).toBe(false);
  });
});
