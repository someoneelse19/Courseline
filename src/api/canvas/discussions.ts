// Announcements and discussions: topics, their replies, and what the student can do with them.

import { CanvasApiError, type CanvasClient } from '../client';
import type { DiscussionCheckpoint, DiscussionTopic, FileAttachment, TopicContext, TopicReply } from '../types';
import type { Mentionable } from '../../lib/mentions';

/** An entry of a topic's /view, as Canvas sends it. `new_entries` has no `replies`: those name their `parent_id`. */
interface TopicEntry {
  id: number;
  user_id?: number;
  parent_id?: number | null;
  created_at: string;
  message?: string;
  deleted?: boolean;
  attachment?: FileAttachment;
  attachments?: FileAttachment[];
  replies?: TopicEntry[];
  rating_sum?: number | null;
}
interface TopicView {
  participants?: { id: number; display_name?: string }[];
  view?: TopicEntry[];
  new_entries?: TopicEntry[];
  /** Ids the student has not read. */
  unread_entries?: number[];
  /** The replies the student liked: `{ "<id>": 1 }`. */
  entry_ratings?: Record<string, number>;
}

/** The start of a discussion's API paths: `/courses/:id` (a bare id) or `/groups/:id`. */
const MENTIONABLE = `query CourselineMentionable($topicId: ID!, $term: String) {
  legacyNode(_id: $topicId, type: Discussion) {
    ... on Discussion { mentionableUsersConnection(first: 8, searchTerm: $term) { nodes { _id name } } }
  }
}`;

export const contextPath = (context: TopicContext) => (typeof context === 'number' ? `/courses/${context}` : `/groups/${context.groupId}`);

const toTopicReply = (e: TopicEntry, author: string | undefined, parent?: number): TopicReply => ({
  id: e.id,
  author_id: e.user_id,
  author,
  created_at: e.created_at,
  message: e.message ?? '',
  attachments: e.attachments ?? (e.attachment ? [e.attachment] : []),
  parent_id: parent ?? e.parent_id ?? undefined,
  ...(e.rating_sum != null && { rating_sum: e.rating_sum }),
});

/** Every reply in one list, oldest first, with its author's name and which reply it answers. Deleted ones are left out. */
function toTopicReplies({ participants = [], view = [], new_entries = [], unread_entries = [], entry_ratings = {} }: TopicView): TopicReply[] {
  const names = new Map(participants.map((p) => [p.id, p.display_name]));
  const unread = new Set(unread_entries);
  const byId = new Map<number, TopicReply>();
  const add = (e: TopicEntry, parent?: number) => {
    if (e.deleted) byId.delete(e.id);
    else byId.set(e.id, { ...toTopicReply(e, e.user_id === undefined ? undefined : names.get(e.user_id), parent), unread: unread.has(e.id), ...(entry_ratings[e.id] === 1 && { liked: true }) });
    e.replies?.forEach((r) => add(r, e.id));
  };
  view.forEach((e) => add(e));
  // Written, edited or deleted since Canvas built the view: these win.
  new_entries.forEach((e) => add(e));
  return [...byId.values()].sort((a, b) => a.created_at.localeCompare(b.created_at));
}

/** An anonymous discussion's replies (its REST /view is refused): every entry, nested ones too, oldest first. */
const ANONYMOUS_ENTRIES = `query AnonymousEntries($id: ID!, $after: String) {
  legacyNode(_id: $id, type: Discussion) {
    ... on Discussion {
      discussionEntriesConnection(first: 100, after: $after, sortOrder: asc, rootEntries: false) {
        nodes {
          _id
          createdAt
          message
          deleted
          parentId
          ratingSum
          author { _id name }
          anonymousAuthor { shortName }
          entryParticipant { read rating }
          attachment { _id displayName url contentType }
        }
        pageInfo { hasNextPage endCursor }
      }
    }
  }
}`;

interface AnonymousEntry {
  _id: string;
  createdAt: string;
  message?: string | null;
  deleted?: boolean | null;
  parentId?: string | null;
  ratingSum?: number | null;
  author?: { _id: string; name?: string | null } | null;
  /** "current_user" for the student's own replies. */
  anonymousAuthor?: { shortName?: string | null } | null;
  entryParticipant?: { read?: boolean | null; rating?: boolean | number | null } | null;
  attachment?: { _id: string; displayName?: string | null; url?: string | null; contentType?: string | null } | null;
}
interface AnonymousPage {
  legacyNode: { discussionEntriesConnection?: { nodes: AnonymousEntry[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } } } | null;
}

/** One GraphQL entry as a reply. The author's id and name only where the discussion shows them (partial anonymity). */
export function anonymousReply(e: AnonymousEntry): TopicReply | null {
  if (e.deleted) return null;
  const own = e.anonymousAuthor?.shortName === 'current_user';
  const rating = e.entryParticipant?.rating;
  return {
    id: Number(e._id),
    ...(e.author && { author_id: Number(e.author._id) }),
    author: e.author?.name ?? (own ? undefined : e.anonymousAuthor?.shortName ?? undefined),
    created_at: e.createdAt,
    message: e.message ?? '',
    attachments: e.attachment?.url ? [{ id: Number(e.attachment._id), display_name: e.attachment.displayName ?? '', url: e.attachment.url, 'content-type': e.attachment.contentType ?? undefined }] : [],
    ...(e.parentId && { parent_id: Number(e.parentId) }),
    ...(e.ratingSum != null && { rating_sum: e.ratingSum }),
    unread: e.entryParticipant?.read === false,
    ...((rating === true || rating === 1) && { liked: true }),
    ...(own && { mine: true }),
  };
}

/** How long to wait before asking again for replies Canvas is still putting together (see getTopicReplies). */
const REPLIES_RETRY_MS = [1000, 2500];

export function discussionsApi(client: CanvasClient) {
  return {
    /** Marks an announcement or discussion read in Canvas, as opening it there does. */
    markTopicRead: (courseId: number, topicId: number) => client.send<void>('PUT', `/courses/${courseId}/discussion_topics/${topicId}/read`),

    /**
     * Reply to an announcement or discussion (the whole class sees it), or with `parentId` to one of its replies.
     * `html` is the text (textToHtml). Canvas takes one file, in the request itself rather than through an upload.
     */
    postReply: async (context: TopicContext, topicId: number, html: string, { parentId, file }: { parentId?: number; file?: File } = {}): Promise<TopicReply> => {
      const path = `${contextPath(context)}/discussion_topics/${topicId}/entries${parentId ? `/${parentId}/replies` : ''}`;
      let body: FormData | { message: string } = { message: html };
      if (file) {
        body = new FormData();
        body.append('message', html);
        body.append('attachment', file);
      }
      const entry = await client.send<TopicEntry & { user_name?: string }>('POST', path, body);
      return toTopicReply(entry, entry.user_name);
    },

    /** People who can be named with @ in a topic's replies (those who can see it), by part of their name. GraphQL only. */
    getMentionable: async (topicId: number, term: string): Promise<Mentionable[]> => {
      type Answer = { legacyNode?: { mentionableUsersConnection?: { nodes?: ({ _id: string; name?: string | null } | null)[] | null } | null } | null };
      const data = await client.graphql<Answer>(MENTIONABLE, { topicId: String(topicId), term: term || null });
      return (data.legacyNode?.mentionableUsersConnection?.nodes ?? []).flatMap((u) => {
        const name = u?.name?.replace(/\s+/g, ' ').trim(); // Canvas keeps stray spaces typed into names ("Ana Pérez ")
        return u && name ? [{ id: Number(u._id), name }] : [];
      });
    },

    /** Marks an announcement or discussion and every reply to it read in Canvas. */
    markRepliesRead: (context: TopicContext, topicId: number) => client.send<void>('PUT', `${contextPath(context)}/discussion_topics/${topicId}/read_all`),

    /**
     * Announcements for one course. QUIRK: the account-wide /announcements endpoint only returns a window around today
     * (two weeks back, four ahead) unless dates are given, so older ones would silently vanish; the course's own
     * topic list with only_announcements has no such window.
     * Newest first by the date they were posted: Canvas's own orders follow the last reply or the teacher's arrangement.
     */
    getAnnouncements: async (courseId: number) =>
      (await client.getAll<DiscussionTopic>(`/courses/${courseId}/discussion_topics`, { only_announcements: true, order_by: 'recent_activity' })).sort((a, b) =>
        (b.posted_at ?? '').localeCompare(a.posted_at ?? ''),
      ),

    /** Discussion topics for one course (Canvas leaves announcements out of this list). */
    getDiscussions: (courseId: number) => client.getAll<DiscussionTopic>(`/courses/${courseId}/discussion_topics`, { order_by: 'recent_activity' }),

    /**
     * The replies to an announcement or discussion, in one list (see toTopicReplies).
     * QUIRK: Canvas serves a copy it prepares in the background: 503 until the first one is ready (so it is asked again),
     * and replies newer than the copy come apart, in `new_entries`.
     * QUIRK: 403 "require_initial_post" when the teacher wants students to reply before reading the others.
     */
    getTopicReplies: async (context: TopicContext, topicId: number, { anonymous = false }: { anonymous?: boolean } = {}): Promise<TopicReply[]> => {
      // QUIRK: an anonymous discussion's /view is refused; GraphQL has its replies, without the names it hides.
      if (anonymous) {
        const replies: TopicReply[] = [];
        let after: string | null = null;
        for (let page = 0; page < 50; page++) {
          const data: AnonymousPage = await client.graphql<AnonymousPage>(ANONYMOUS_ENTRIES, { id: String(topicId), after });
          const conn = data.legacyNode?.discussionEntriesConnection;
          for (const e of conn?.nodes ?? []) {
            const r = anonymousReply(e);
            if (r) replies.push(r);
          }
          if (!conn?.pageInfo.hasNextPage) break;
          after = conn.pageInfo.endCursor;
        }
        return replies.sort((a, b) => a.created_at.localeCompare(b.created_at));
      }
      for (let attempt = 0; ; attempt++) {
        try {
          return toTopicReplies(await client.get<TopicView>(`${contextPath(context)}/discussion_topics/${topicId}/view`, { include_new_entries: 1 }));
        } catch (err) {
          if (!(err instanceof CanvasApiError) || err.status !== 503 || attempt >= REPLIES_RETRY_MS.length) throw err;
          await new Promise((r) => setTimeout(r, REPLIES_RETRY_MS[attempt]));
        }
      }
    },

    // --- discussions: starting one, editing replies, likes, checkpoints, subscriptions, groups ---

    /** One announcement or discussion on its own (a group's discussions have no course list to find it in). */
    getDiscussionTopic: (context: TopicContext, topicId: number) => client.get<DiscussionTopic>(`${contextPath(context)}/discussion_topics/${topicId}`),

    /** Whether the course (or group) lets the student start a discussion: `permissions.create_discussion_topic`. */
    canStartDiscussion: async (context: TopicContext): Promise<boolean> =>
      (await client.get<{ permissions?: { create_discussion_topic?: boolean } }>(contextPath(context), { include: ['permissions'] })).permissions?.create_discussion_topic === true,

    /** Starts a discussion: `html` is the text (textToHtml); one file at most, in the request itself as for replies. */
    createDiscussion: (context: TopicContext, title: string, html: string, file?: File): Promise<DiscussionTopic> => {
      let body: FormData | { title: string; message: string } = { title, message: html };
      if (file) {
        body = new FormData();
        body.append('title', title);
        body.append('message', html);
        body.append('attachment', file);
      }
      return client.send<DiscussionTopic>('POST', `${contextPath(context)}/discussion_topics`, body);
    },

    /** Changes the title and text of a topic the student may edit (`permissions.update`, normally their own). */
    updateDiscussion: (context: TopicContext, topicId: number, change: { title: string; message: string }) =>
      client.send<DiscussionTopic>('PUT', `${contextPath(context)}/discussion_topics/${topicId}`, change),

    /** Deletes a topic the student may delete (`permissions.delete`), with its replies. */
    deleteDiscussion: (context: TopicContext, topicId: number) => client.send<void>('DELETE', `${contextPath(context)}/discussion_topics/${topicId}`),

    /** Changes the text of one of the student's own replies. Canvas answers with the reply as it is now. */
    editReply: async (context: TopicContext, topicId: number, replyId: number, html: string): Promise<TopicReply> => {
      const entry = await client.send<TopicEntry & { user_name?: string }>('PUT', `${contextPath(context)}/discussion_topics/${topicId}/entries/${replyId}`, { message: html });
      return toTopicReply(entry, entry.user_name);
    },

    /** Deletes one of the student's own replies (Canvas keeps a "deleted" placeholder, which getTopicReplies leaves out). */
    deleteReply: (context: TopicContext, topicId: number, replyId: number) =>
      client.send<void>('DELETE', `${contextPath(context)}/discussion_topics/${topicId}/entries/${replyId}`),

    /** Likes a reply (true) or takes the like back, where the topic has `allow_rating`. */
    rateReply: (context: TopicContext, topicId: number, replyId: number, liked: boolean) =>
      client.send<void>('POST', `${contextPath(context)}/discussion_topics/${topicId}/entries/${replyId}/rating`, { rating: liked ? 1 : 0 }),

    /** Marks one reply unread again. */
    markReplyUnread: (context: TopicContext, topicId: number, replyId: number) =>
      client.send<void>('DELETE', `${contextPath(context)}/discussion_topics/${topicId}/entries/${replyId}/read`),

    /** Subscribes to a topic's new replies (true) or unsubscribes. */
    setTopicSubscribed: (context: TopicContext, topicId: number, subscribed: boolean) =>
      client.send<void>(subscribed ? 'PUT' : 'DELETE', `${contextPath(context)}/discussion_topics/${topicId}/subscribed`),

    /**
     * The checkpoints of a graded discussion (reply to the topic, reply to classmates), each with its own due date;
     * [] when it has none. QUIRK: the topic's own `assignment` may leave them out, so the assignment is asked with them.
     */
    getDiscussionCheckpoints: async (courseId: number, assignmentId: number): Promise<DiscussionCheckpoint[]> => {
      const a = await client.get<{ has_sub_assignments?: boolean; checkpoints?: DiscussionCheckpoint[] }>(`/courses/${courseId}/assignments/${assignmentId}`, { include: ['checkpoints'] });
      return a.has_sub_assignments === false ? [] : (a.checkpoints ?? []);
    },
  };
}
