import { describe, expect, it } from 'vitest';
import type { DiscussionTopic, TopicReply } from '../api/types';
import { canRate, checkpointProgress, contextKey, discussionRoute, editableText, groupCopyOf } from './discussions';

const topic = (extra: Partial<DiscussionTopic>) => ({ id: 1, title: 'T', ...extra }) as DiscussionTopic;
const reply = (id: number, author_id: number, parent_id?: number): TopicReply => ({ id, author_id, created_at: '2026-10-01T10:00:00Z', message: '', attachments: [], parent_id });

describe('contexts', () => {
  it('keys and routes a course or a group', () => {
    expect(contextKey(12)).toBe('12');
    expect(contextKey({ groupId: 34 })).toBe('g34');
    expect(discussionRoute(12, 5)).toBe('/courses/12/discussions/5');
    expect(discussionRoute({ groupId: 34 }, 5)).toBe('/groups/34/discussions/5');
  });

  it('finds the student’s group copy of a course group discussion', () => {
    expect(groupCopyOf(topic({ group_category_id: 9, group_topic_children: [{ id: 50, group_id: 34 }] }))).toEqual({ groupId: 34, topicId: 50 });
    expect(groupCopyOf(topic({ group_category_id: 9, group_topic_children: [] }))).toBeUndefined();
    expect(groupCopyOf(topic({ group_topic_children: [{ id: 50, group_id: 34 }] }))).toBeUndefined();
    expect(groupCopyOf(topic({ group_category_id: 9, root_topic_id: 1, group_topic_children: [{ id: 50, group_id: 34 }] }))).toBeUndefined();
  });
});

describe('canRate', () => {
  it('needs allow_rating, and not only graders', () => {
    expect(canRate(topic({ allow_rating: true }))).toBe(true);
    expect(canRate(topic({ allow_rating: true, only_graders_can_rate: true }))).toBe(false);
    expect(canRate(topic({}))).toBe(false);
  });
});

describe('checkpointProgress', () => {
  const checkpoints = [
    { tag: 'reply_to_topic', due_at: 'a', points_possible: 5 },
    { tag: 'reply_to_entry', due_at: 'b' },
    { tag: 'something_else' },
  ];
  it('counts the student’s replies to the topic and to classmates', () => {
    const replies = [reply(1, 7), reply(2, 8), reply(3, 7, 2), reply(4, 7, 1), reply(5, 7, 99)];
    expect(checkpointProgress(checkpoints, 3, replies, 7)).toEqual([
      { tag: 'reply_to_topic', due_at: 'a', points_possible: 5, done: 1, required: 1 },
      // 3 answers a classmate, 4 answers the student's own reply, 5 answers a deleted reply (counts).
      { tag: 'reply_to_entry', due_at: 'b', points_possible: undefined, done: 2, required: 3 },
    ]);
  });
  it('is empty without checkpoints and counts nothing without replies', () => {
    expect(checkpointProgress([], 2, [], 7)).toEqual([]);
    expect(checkpointProgress(checkpoints, undefined, undefined, 7).map((c) => [c.done, c.required])).toEqual([[0, 1], [0, 1]]);
  });
});

describe('editableText', () => {
  it('keeps paragraphs and line breaks', () => {
    expect(editableText('<p>One<br>two</p><p>Three <b>bold</b></p>')).toBe('One\ntwo\n\nThree bold');
  });
});
