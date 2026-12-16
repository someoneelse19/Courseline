import { describe, expect, it } from 'vitest';
import type { DiscussionTopic, TopicReply } from '../api/types';
import { arrangeTopics, canRate, changedByTopic, checkpointProgress, contextKey, discussionRoute, groupCopyOf, topicSearchText } from './discussions';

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

describe('arrangeTopics', () => {
  const list = [
    topic({ id: 1, title: 'Week 10: lab report', posted_at: '2026-11-02T10:00:00Z', author: { display_name: 'Ana Pérez' }, message: '<p>Share your <b>results</b></p>' }),
    topic({ id: 2, title: 'Exam questions', posted_at: '2026-12-01T10:00:00Z', message: '<p>Revisión del examen</p>' }),
    topic({ id: 3, title: 'week 9: Café chat', author: { display_name: 'Luis' } }),
    topic({ id: 4, title: 'Week 2: intro', posted_at: '2026-09-10T10:00:00Z' }),
  ];
  const ids = (l: DiscussionTopic[]) => l.map((t) => t.id);

  it('keeps Canvas order, or sorts by date (undated last) or by title (numbers in order)', () => {
    expect(ids(arrangeTopics(list, '', 'activity'))).toEqual([1, 2, 3, 4]);
    expect(ids(arrangeTopics(list, '', 'newest'))).toEqual([2, 1, 4, 3]);
    expect(ids(arrangeTopics(list, '', 'oldest'))).toEqual([4, 1, 2, 3]);
    expect(ids(arrangeTopics(list, '', 'title'))).toEqual([2, 4, 3, 1]);
  });

  it('finds every word in the title, author or text, ignoring case and accents', () => {
    expect(ids(arrangeTopics(list, 'RESULTS', 'activity'))).toEqual([1]);
    expect(ids(arrangeTopics(list, 'perez', 'activity'))).toEqual([1]);
    expect(ids(arrangeTopics(list, 'cafe', 'activity'))).toEqual([3]);
    expect(ids(arrangeTopics(list, 'revision examen', 'activity'))).toEqual([2]);
    expect(ids(arrangeTopics(list, 'week lab', 'newest'))).toEqual([1]);
    expect(ids(arrangeTopics(list, 'week', 'oldest'))).toEqual([4, 1, 3]);
    expect(arrangeTopics(list, 'nothing here', 'activity')).toEqual([]);
    expect(topicSearchText(list[0])).toBe('week 10: lab report ana perez share your results');
  });

  it('leaves the list it was given as it was', () => {
    const before = ids(list);
    arrangeTopics(list, '', 'title');
    expect(ids(list)).toEqual(before);
  });
});

describe('changedByTopic', () => {
  it("refreshes the course's or group's lists and the topic, but not a deleted topic", () => {
    expect(['discussions:7', 'announcements:7', 'discussionTopic:7:91', 'discussions:8', 'discussionTopic:7:92'].filter((k) => changedByTopic(k, 7, 91))).toEqual(['discussions:7', 'announcements:7', 'discussionTopic:7:91']);
    expect(['groupDiscussions:34', 'groupAnnouncements:34', 'discussionTopic:g34:5', 'discussions:34'].filter((k) => changedByTopic(k, { groupId: 34 }, 5, true))).toEqual(['groupDiscussions:34', 'groupAnnouncements:34']);
  });
});
