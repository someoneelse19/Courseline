import { describe, expect, it } from 'vitest';
import type { PlannerItem } from '../api/types';
import { assignmentTone, isDone } from './assignmentState';
import { onePerAssignment, plannerWork, stretches, workSpan } from './plannerWork';

const DUE = '2026-12-10T20:00:00Z';
const item = (over: Partial<Omit<PlannerItem, 'plannable'>> & { plannable?: Partial<PlannerItem['plannable']> }): PlannerItem =>
  ({ plannable_type: 'assignment', plannable_id: 7, plannable_date: DUE, course_id: 1, html_url: '/courses/1/assignments/7', submissions: {}, new_activity: false, ...over, plannable: { id: 7, title: 'Essay', points_possible: 10, ...over.plannable } }) as PlannerItem;
const only = (i: PlannerItem, open?: ReadonlySet<number>) => plannerWork([i], open).work[0];

describe('plannerWork', () => {
  it('reads an assignment, and finds a quiz’s and a graded discussion’s by their assignment id', () => {
    expect(only(item({}))).toMatchObject({ id: 7, course_id: 1, name: 'Essay', due_at: DUE, points_possible: 10, newFeedback: false, submission: { workflow_state: 'unsubmitted' } });
    expect(only(item({ plannable_type: 'quiz', plannable_id: 90, plannable: { assignment_id: 8, due_at: '2026-12-01T00:00:00Z' } }))).toMatchObject({ id: 8, due_at: DUE });
    expect(only(item({ plannable_type: 'discussion_topic', plannable_id: 91, plannable: { assignment_id: 9 } }))).toMatchObject({ id: 9 });
  });

  it('leaves out what is not graded work', () => {
    const others = ['announcement', 'wiki_page', 'planner_note', 'calendar_event', 'assessment_request', 'peer_review_sub_assignment'].map((plannable_type) => item({ plannable_type }));
    const { work, unclear } = plannerWork([...others, item({ plannable_type: 'quiz', submissions: false }), item({ plannable_type: 'discussion_topic', submissions: false })]);
    expect(work).toEqual([]);
    expect(unclear.size).toBe(0);
  });

  it('names the course of graded work it cannot place, and leaves that course to its own list', () => {
    const { work, unclear } = plannerWork([item({}), item({ plannable_id: 12, course_id: 2 }), item({ course_id: 2, plannable_type: 'quiz', html_url: '/courses/2/quizzes/3' })]);
    expect([...unclear]).toEqual([2]);
    expect(work.map((a) => a.course_id)).toEqual([1]);
  });

  it('reads how the submission stands; a grade held back by the teacher is not shown as graded', () => {
    expect(only(item({ submissions: { submitted: true, graded: true, posted_at: DUE } })).submission?.workflow_state).toBe('graded');
    expect(only(item({ submissions: { submitted: true, graded: true, posted_at: null } })).submission?.workflow_state).toBe('submitted');
    expect(only(item({ submissions: { graded: true, posted_at: null } })).submission?.workflow_state).toBe('unsubmitted');
    expect(isDone(only(item({ submissions: { excused: true } })))).toBe(true);
  });

  it('calls missing work closed only when Canvas says it can no longer be handed in', () => {
    const missing = item({ plannable_date: '2026-01-01T00:00:00Z', submissions: { missing: true } });
    expect(assignmentTone(only(missing, new Set([7])))).toBe('missing');
    expect(assignmentTone(only(missing, new Set()))).toBe('closed');
    expect(assignmentTone(only(missing))).toBe('missing'); // not known
  });

  it('tells new feedback, except on a discussion, where "new" may be only a reply', () => {
    expect(only(item({ new_activity: true })).newFeedback).toBe(true);
    const topic = { plannable_type: 'discussion_topic', plannable: { assignment_id: 9 } };
    expect(only(item({ ...topic, new_activity: true })).newFeedback).toBeUndefined();
    expect(only(item({ ...topic, new_activity: false })).newFeedback).toBe(false);
  });

  it('keeps both dates of a discussion with checkpoints, and one row of it in a list', () => {
    const part = (id: number, plannable_date: string, submitted: boolean) =>
      item({ plannable_type: 'sub_assignment', plannable_id: id, plannable_date, html_url: '/courses/1/assignments/30/submissions/5', submissions: { submitted } });
    const { work } = plannerWork([part(31, '2026-12-01T00:00:00Z', true), part(32, '2026-12-08T00:00:00Z', false)]);
    expect(work.map((a) => [a.id, a.due_at])).toEqual([[30, '2026-12-01T00:00:00Z'], [30, '2026-12-08T00:00:00Z']]);
    expect(onePerAssignment(work, isDone)).toMatchObject([{ id: 30, due_at: '2026-12-08T00:00:00Z' }]);
    const both = plannerWork([part(31, '2026-12-01T00:00:00Z', false), part(32, '2026-12-08T00:00:00Z', false)]).work;
    expect(onePerAssignment(both, isDone)).toMatchObject([{ due_at: '2026-12-01T00:00:00Z' }]);
  });
});

describe('the dates All assignments covers', () => {
  const now = new Date(2026, 11, 20);
  it('goes from before the oldest course to a year ahead, at least one year back and at most two', () => {
    expect(workSpan([], now)).toEqual({ start: '2025-12-01', end: '2027-12-31', cut: false });
    expect(workSpan([{ start_at: '2026-09-01T10:00:00Z' }], now).start).toBe('2025-12-01');
    expect(workSpan([{ start_at: null, term: { start_at: '2025-09-10T10:00:00Z' } }], now)).toMatchObject({ start: '2025-08-01', cut: false });
    expect(workSpan([{ created_at: '2019-09-10T10:00:00Z' }], now)).toMatchObject({ start: '2024-12-01', cut: true });
  });

  it('is asked for in stretches that cover every day once', () => {
    const parts = stretches('2025-12-01', '2027-12-31');
    expect(parts[0].start).toBe('2025-12-01');
    expect(parts.at(-1)!.end).toBe('2027-12-31');
    for (let i = 1; i < parts.length; i++) expect(Date.parse(parts[i].start) - Date.parse(parts[i - 1].end)).toBe(24 * 3600e3);
    expect(stretches('2026-12-01', '2026-12-31')).toEqual([{ start: '2026-12-01', end: '2026-12-31' }]);
  });
});
