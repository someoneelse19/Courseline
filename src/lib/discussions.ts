// Pure helpers for discussions: where one lives (a course or a group), its checkpoints, likes and group copies.
import { htmlText } from './html';
import type { DiscussionCheckpoint, DiscussionTopic, TopicContext, TopicReply } from '../api/types';

/** A short key for a context, for cache and read-state keys: `12` for course 12 (as before groups), `g34` for group 34. */
export const contextKey = (context: TopicContext): string => (typeof context === 'number' ? String(context) : `g${context.groupId}`);

/** The app's address of a context's discussion: `/courses/:id/discussions/:topicId` or `/groups/:id/discussions/:topicId`. */
export const discussionRoute = (context: TopicContext, topicId: number): string =>
  typeof context === 'number' ? `/courses/${context}/discussions/${topicId}` : `/groups/${context.groupId}/discussions/${topicId}`;

/**
 * The student's own group's copy of a course's group discussion, from `group_topic_children` (Canvas lists only the
 * groups the student is in). Undefined for a topic that is not a group discussion, or when the student is in no group.
 */
export function groupCopyOf(topic: DiscussionTopic): { groupId: number; topicId: number } | undefined {
  if (!topic.group_category_id || topic.root_topic_id) return undefined;
  const child = topic.group_topic_children?.[0];
  return child ? { groupId: Number(child.group_id), topicId: Number(child.id) } : undefined;
}

/** May the student like replies here? */
export const canRate = (topic: DiscussionTopic): boolean => !!topic.allow_rating && !topic.only_graders_can_rate;

export interface CheckpointProgress {
  tag: 'reply_to_topic' | 'reply_to_entry';
  due_at?: string | null;
  points_possible?: number | null;
  /** Replies the student has written that count for it. */
  done: number;
  /** Replies it asks for (1 for the reply to the topic). */
  required: number;
}

/**
 * Each checkpoint with how far the student is, from the replies they can see: a reply to the topic itself for
 * `reply_to_topic`, replies to someone else's reply for `reply_to_entry` (`requiredCount`, the topic's
 * `reply_to_entry_required_count`, 1 when unknown). Checkpoints of other kinds are left out.
 */
export function checkpointProgress(checkpoints: readonly DiscussionCheckpoint[], requiredCount: number | undefined, replies: readonly TopicReply[] | undefined, meId: number | null): CheckpointProgress[] {
  const mine = (replies ?? []).filter((r) => meId !== null && r.author_id === meId);
  const authorOf = new Map((replies ?? []).map((r) => [r.id, r.author_id]));
  const toTopic = mine.filter((r) => r.parent_id == null).length;
  // An answer to one's own reply is not a reply to a classmate; one to a reply since deleted still counts.
  const toOthers = mine.filter((r) => r.parent_id != null && authorOf.get(r.parent_id) !== meId).length;
  return checkpoints.flatMap((c): CheckpointProgress[] => {
    const base = { due_at: c.due_at, points_possible: c.points_possible };
    if (c.tag === 'reply_to_topic') return [{ tag: c.tag, ...base, done: toTopic, required: 1 }];
    if (c.tag === 'reply_to_entry') return [{ tag: c.tag, ...base, done: toOthers, required: Math.max(1, requiredCount ?? 1) }];
    return [];
  });
}

/** A reply's HTML as text to edit: paragraphs and line breaks kept, the rest of the formatting dropped. */
export const editableText = (html: string): string =>
  htmlText(html.replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>\s*<p[^>]*>/gi, '\n\n')).trim();
