import { describe, expect, it } from 'vitest';
import type { Assignment } from '../api/types';
import { assignmentStatus } from '../components/AssignmentList';
import { assignmentDate, assignmentTone, isDone, isFaded, isMissing, sortAssignments, TONE_CLASSES, upcomingOf } from './assignmentState';

const DAY = 86_400_000;
const make = (submission: Partial<NonNullable<Assignment['submission']>> | undefined, dueOffsetDays: number): Assignment =>
  ({
    id: 1,
    course_id: 1,
    name: 'A',
    due_at: new Date(Date.now() + dueOffsetDays * DAY).toISOString(),
    points_possible: 10,
    html_url: '',
    submission: submission && { workflow_state: 'unsubmitted', ...submission },
  }) as Assignment;

describe('assignmentTone', () => {
  it('is red for missing work', () => expect(assignmentTone(make({ missing: true }, -2))).toBe('missing'));
  it('is closed for missing work that can no longer be handed in, and still counts as missing', () => {
    const shut = { ...make({ missing: true }, -3), lock_at: new Date(Date.now() - DAY).toISOString() };
    expect(assignmentTone(shut)).toBe('closed');
    expect(isMissing(shut)).toBe(true);
    expect(assignmentStatus(shut).label).toBe('Missing · closed');
    expect(assignmentTone({ ...make({ missing: true }, -3), locked_for_user: true })).toBe('closed'); // locked after its due date
    expect(assignmentTone({ ...make({ missing: true }, -3), lock_at: new Date(Date.now() + DAY).toISOString() })).toBe('missing'); // still open
    expect(assignmentTone({ ...make({}, -3), lock_at: new Date(Date.now() - DAY).toISOString() })).toBe('todo'); // closed, but not missing
  });
  it('is blue for work still to do, past due or not', () => {
    expect(assignmentTone(make({}, 3))).toBe('todo');
    expect(assignmentTone(make(undefined, -1))).toBe('todo');
    expect(assignmentTone(make({}, -1))).toBe('todo');
  });
  it('is green once handed in, graded or excused', () => {
    expect(assignmentTone(make({ workflow_state: 'submitted' }, 3))).toBe('done');
    expect(assignmentTone(make({ workflow_state: 'pending_review' }, 3))).toBe('done');
    expect(assignmentTone(make({ workflow_state: 'graded' }, -3))).toBe('done');
    expect(assignmentTone(make({ excused: true }, -3))).toBe('done');
  });
});

describe('isFaded', () => {
  it('fades only finished work whose due date has passed', () => {
    expect(isFaded(make({ workflow_state: 'submitted' }, -2))).toBe(true);
    expect(isFaded(make({ workflow_state: 'submitted' }, 2))).toBe(false); // handed in early, due later
    expect(isFaded(make({ missing: true }, -2))).toBe(false);
    expect(isFaded(make({}, -2))).toBe(false);
    expect(isFaded({ ...make({ workflow_state: 'submitted' }, 0), due_at: null })).toBe(true); // handed in, never had a due date
    expect(isFaded({ ...make({}, 0), due_at: null })).toBe(false);
  });
});

describe('isDone', () => {
  it('is false without a submission', () => expect(isDone(make(undefined, 1))).toBe(false));
  it('is false for missing work Canvas gave an automatic zero, which stays in the Missing list', () => {
    const autoZero = make({ workflow_state: 'graded', score: 0, missing: true, submitted_at: null }, -2);
    expect(isDone(autoZero)).toBe(false);
    expect(isMissing(autoZero)).toBe(true);
    expect(assignmentStatus(autoZero).label).toBe('Missing');
  });
  it('is true for work graded without being handed in when Canvas does not mark it missing', () =>
    expect(isDone(make({ workflow_state: 'graded', score: 7 }, -2))).toBe(true));
});

describe('assignmentStatus badges use the same colors as the calendar', () => {
  it.each([
    ['missing', make({ missing: true }, -2)],
    ['todo', make({}, 3)],
    ['todo', make({}, -3)], // past due but not marked missing: still blue, labelled "Past due"
    ['done', make({ workflow_state: 'submitted' }, 3)],
    ['done', make({ workflow_state: 'graded', score: 8 }, -3)],
    ['done', make({ excused: true }, -3)],
  ] as const)('%s', (tone, a) => expect(assignmentStatus(a).className).toBe(TONE_CLASSES[tone]));
});

describe('isMissing', () => {
  it('is work Canvas marked missing that is still not handed in', () => {
    expect(isMissing(make({ missing: true }, -2))).toBe(true);
    expect(isMissing(make({ missing: true, workflow_state: 'submitted' }, -2))).toBe(false);
    expect(isMissing(make({}, -2))).toBe(false); // past due but not marked
    expect(isMissing(make(undefined, 3))).toBe(false);
  });
});

describe('sortAssignments', () => {
  const NOW = Date.parse('2026-10-08T12:00:00Z');
  const at = (name: string, iso: string | null, extra: Partial<Assignment> = {}) =>
    ({ id: name.length * 31 + name.charCodeAt(0), course_id: 1, name, due_at: iso, points_possible: 1, html_url: '', ...extra }) as Assignment;
  const names = (list: Assignment[]) => sortAssignments(list, NOW).map((a) => a.name);

  it('puts upcoming work first (soonest first), then past work (most recent first)', () => {
    const list = [at('old', '2026-09-01T00:00:00Z'), at('later', '2026-10-20T00:00:00Z'), at('recent', '2026-10-07T00:00:00Z'), at('soon', '2026-10-09T00:00:00Z')];
    expect(names(list)).toEqual(['soon', 'later', 'recent', 'old']);
  });

  it('places an undated assignment by its post date, and fully undated ones last', () => {
    const list = [at('none', null), at('posted-soon', null, { created_at: '2026-10-10T00:00:00Z' }), at('due', '2026-10-15T00:00:00Z')];
    expect(names(list)).toEqual(['posted-soon', 'due', 'none']);
    expect(assignmentDate(list[1])).toBe('2026-10-10T00:00:00Z');
  });

  it('prefers the due date over the post date, and does not change the input', () => {
    const a = at('a', '2026-10-09T00:00:00Z', { created_at: '2026-01-01T00:00:00Z' });
    expect(assignmentDate(a)).toBe('2026-10-09T00:00:00Z');
    const input = [at('x', null), a];
    sortAssignments(input, NOW);
    expect(input.map((i) => i.name)).toEqual(['x', 'a']);
  });

  it('with missingFirst, puts missing work (most recent first) ahead of everything else', () => {
    const missing = (name: string, iso: string) => at(name, iso, { submission: { workflow_state: 'unsubmitted', missing: true } as Assignment['submission'] });
    const list = [at('soon', '2026-10-09T00:00:00Z'), missing('missed-old', '2026-09-01T00:00:00Z'), at('past', '2026-10-07T00:00:00Z'), missing('missed-recent', '2026-10-06T00:00:00Z')];
    expect(sortAssignments(list, NOW, { missingFirst: true }).map((a) => a.name)).toEqual(['missed-recent', 'missed-old', 'soon', 'past']);
    expect(names(list)).toEqual(['soon', 'past', 'missed-recent', 'missed-old']); // without it, by date only
  });
});

describe('submitted work with no due date', () => {
  const NOW = Date.parse('2026-10-08T12:00:00Z');
  const undated = (name: string, submittedAt: string) =>
    ({ id: name.length, course_id: 1, name, due_at: null, points_possible: 1, html_url: '', created_at: '2026-01-01T00:00:00Z', submission: { workflow_state: 'submitted', submitted_at: submittedAt } }) as unknown as Assignment;

  it('is placed by when it was handed in, not when it was posted', () => {
    const a = undated('a', '2026-10-05T00:00:00Z');
    expect(assignmentDate(a)).toBe('2026-10-05T00:00:00Z');
  });

  it('sorts among dated work as if that were its due date', () => {
    const dated = (name: string, iso: string) => ({ id: name.length + 100, course_id: 1, name, due_at: iso, points_possible: 1, html_url: '' }) as Assignment;
    const list = [dated('older', '2026-10-01T00:00:00Z'), undated('handed-in', '2026-10-05T00:00:00Z'), dated('newer', '2026-10-07T00:00:00Z')];
    expect(sortAssignments(list, NOW).map((a) => a.name)).toEqual(['newer', 'handed-in', 'older']);
  });
});

describe('upcomingOf', () => {
  it('keeps work still to hand in that is due from now on, soonest first', () => {
    const later = { ...make(undefined, 5), id: 2, name: 'Later' };
    const soon = { ...make({ workflow_state: 'unsubmitted' }, 1), id: 3, name: 'Soon' };
    const handedIn = { ...make({ workflow_state: 'submitted' }, 2), id: 4 };
    const past = { ...make(undefined, -1), id: 5 };
    const undated = { ...make(undefined, 3), id: 6, due_at: null };
    expect(upcomingOf([later, handedIn, past, soon, undated]).map((a) => a.name)).toEqual(['Soon', 'Later']);
  });
});
