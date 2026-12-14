import { describe, expect, it } from 'vitest';
import type { ActivityItem, PlannerItem } from '../api/types';
import { activityRoute, activityTitle, isPlannerDone, plannerRoute, plannerTitle, upcomingTodo } from './dashboard';

const item = (over: Partial<PlannerItem>): PlannerItem => ({ plannable_id: 5, plannable_type: 'assignment', course_id: 1, plannable: { id: 5, title: 'Lab' }, ...over });

describe('To Do items', () => {
  it('routes assignments, quizzes, discussions and announcements in the app', () => {
    expect(plannerRoute(item({}))).toBe('/courses/1/assignments/5');
    expect(plannerRoute(item({ plannable_type: 'quiz' }))).toBe('/courses/1/quizzes/5');
    expect(plannerRoute(item({ plannable_type: 'discussion_topic' }))).toBe('/courses/1/discussions/5');
    expect(plannerRoute(item({ plannable_type: 'announcement' }))).toBe('/courses/1/announcements/5');
    expect(plannerRoute(item({ plannable_type: 'planner_note', course_id: null }))).toBe('/calendar');
    expect(plannerRoute(item({ plannable_type: 'wiki_page' }))).toBeNull();
  });

  it('is done when ticked, or submitted unless unticked', () => {
    expect(isPlannerDone(item({}))).toBe(false);
    expect(isPlannerDone(item({ submissions: { submitted: true } }))).toBe(true);
    expect(isPlannerDone(item({ submissions: { submitted: true }, planner_override: { id: 1, plannable_type: 'assignment', plannable_id: 5, marked_complete: false } }))).toBe(false);
    expect(isPlannerDone(item({ submissions: false, planner_override: { id: 1, plannable_type: 'assignment', plannable_id: 5, marked_complete: true } }))).toBe(true);
  });

  it('titles come from title or name', () => {
    expect(plannerTitle(item({ plannable: { id: 1, name: 'Quiz 1' } }))).toBe('Quiz 1');
  });

  it('keeps the next days, soonest first, without announcements or dismissed items', () => {
    const from = new Date('2026-10-05T00:00:00Z');
    const list = [
      item({ plannable_id: 1, plannable_date: '2026-10-08T10:00:00Z' }),
      item({ plannable_id: 2, plannable_date: '2026-10-06T10:00:00Z' }),
      item({ plannable_id: 3, plannable_date: '2026-10-20T10:00:00Z' }),
      item({ plannable_id: 4, plannable_date: '2026-10-06T10:00:00Z', plannable_type: 'announcement' }),
      item({ plannable_id: 6, plannable_date: '2026-10-06T10:00:00Z', planner_override: { id: 9, plannable_type: 'assignment', plannable_id: 6, marked_complete: false, dismissed: true } }),
      item({ plannable_id: 7, plannable_date: '2026-10-01T10:00:00Z' }),
    ];
    expect(upcomingTodo(list, from, 7).map((i) => i.plannable_id)).toEqual([2, 1]);
  });
});

describe('Recent activity', () => {
  const a = (over: Partial<ActivityItem>): ActivityItem => ({ id: 1, type: 'Announcement', created_at: '2026-10-01T00:00:00Z', course_id: 1, ...over });
  it('routes what Courseline shows in the app', () => {
    expect(activityRoute(a({ announcement_id: 9 }))).toBe('/courses/1/announcements/9');
    expect(activityRoute(a({ type: 'DiscussionTopic', discussion_topic_id: 8 }))).toBe('/courses/1/discussions/8');
    expect(activityRoute(a({ type: 'Conversation', conversation_id: 7, course_id: undefined }))).toBe('/messages/7');
    expect(activityRoute(a({ type: 'Submission', assignment: { id: 6, name: 'Lab' } }))).toBe('/courses/1/assignments/6');
    expect(activityRoute(a({ type: 'Conference' }))).toBeNull();
  });
  it('titles fall back to the assignment name', () => {
    expect(activityTitle(a({ title: null, assignment: { id: 6, name: 'Lab' } }))).toBe('Lab');
  });
});
