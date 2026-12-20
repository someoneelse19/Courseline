// The inbox: folders, threads, replies, new messages with attachments, and who the student can write to.

import { type CanvasClient } from '../client';
import { withMore, type CutList } from '../cutList';
import type { CommentThread, Conversation, MailScope, NewMessage, Recipient, ConversationChange } from '../types';

/** Conversations per page of a folder. */
const PAGE = 50;

/** The student's submissions with comments, as Canvas's own inbox lists them, each with its newest comment. GraphQL only. */
const SUBMISSION_COMMENTS = `query CourselineSubmissionComments($userId: ID!, $after: String) {
  legacyNode(_id: $userId, type: User) {
    ... on User {
      viewableSubmissionsConnection(first: 50, after: $after) {
        nodes {
          _id
          userId
          unreadCommentCount
          assignment { _id name course { _id name } }
          commentsConnection(first: 1, sortOrder: desc, filter: { allComments: true }) { nodes { comment createdAt mediaCommentId author { _id name } } }
        }
        pageInfo { hasNextPage endCursor }
      }
    }
  }
}`;
/** Pages of 50 submissions read at most. */
const COMMENT_PAGES = 5;

export function messagesApi(client: CanvasClient) {
  /** Message attachments go to the student's own "conversation attachments" folder, one at a time, as Canvas does. */
  async function uploadAttachments(files: File[]): Promise<string[]> {
    const ids: string[] = [];
    for (const file of files) ids.push(String((await client.uploadFile('/users/self/files', file, { parent_folder_path: 'conversation attachments' })).id));
    return ids;
  }

  return {
    // --- Inbox ---------------------------------------------------------------------------------------------------

    /**
     * A folder (inbox, sent, unread, starred, archived), newest activity first, its first `pages` pages of 50 (the
     * list is marked `more` when Canvas has older ones: Messages loads them as the student scrolls). `filter` narrows
     * it to a course and/or a person ("course_12", "user_5"; Canvas's documented `filter[]`); with both, a
     * conversation must match both.
     */
    getConversations: async (scope: MailScope, filter: readonly string[] = [], pages = 1): Promise<CutList<Conversation>> => {
      // QUIRK: in the sent folder Canvas describes your own newest message as last_authored_message(_at) and may leave
      // last_message(_at) empty; the list wants one pair either way.
      const { items, more } = await client.getUpTo<Conversation & { last_authored_message?: string | null; last_authored_message_at?: string | null }>(
        '/conversations',
        { scope, per_page: PAGE, ...(filter.length ? { filter: [...filter], filter_mode: 'and' } : {}) },
        pages * PAGE,
        pages,
      );
      const list = items.map(({ last_authored_message, last_authored_message_at, ...c }) =>
        scope === 'sent' ? { ...c, last_message: last_authored_message ?? c.last_message, last_message_at: last_authored_message_at ?? c.last_message_at } : c,
      );
      return withMore(list, more);
    },

    /** One conversation with its whole thread (newest message first). Opening it marks it read, as in Canvas. */
    getConversation: (id: number) => client.get<Conversation>(`/conversations/${id}`),

    /** Mark a conversation read (opening it with GET already does; this makes sure, and says so at once). */
    markConversationRead: (id: number) => client.send<Conversation>('PUT', `/conversations/${id}`, { conversation: { workflow_state: 'read' } }),

    // messages area: thread actions.
    /** Star / unstar, archive / unarchive (back to read) or mark unread (PUT /conversations/:id). */
    updateConversation: (id: number, change: ConversationChange) => client.send<Conversation>('PUT', `/conversations/${id}`, { conversation: change }),

    /**
     * Delete a conversation for the student only (Canvas keeps it for everyone else). `keepalive`: it may be sent as
     * the page closes (a deletion that could still be undone until then).
     */
    deleteConversation: (id: number) => client.send<Conversation>('DELETE', `/conversations/${id}`, undefined, { keepalive: true }),

    /** Unread conversations in the inbox (Canvas sends the number as a string). */
    getUnreadCount: async () => Number((await client.get<{ unread_count: string | number }>('/conversations/unread_count')).unread_count) || 0,

    /** Reply in a conversation (files are uploaded first); Canvas answers with the conversation and the new message. */
    replyToConversation: async (id: number, body: string, files: File[] = []) => {
      const attachmentIds = await uploadAttachments(files);
      return client.send<Conversation>('POST', `/conversations/${id}/add_message`, { body, ...(attachmentIds.length ? { attachment_ids: attachmentIds } : {}) });
    },

    /**
     * Start a conversation. Several recipients get one shared conversation (group_conversation), as in Canvas; a group
     * goes as `group_<id>`, which reaches each member. With `forwardedMessageIds` it forwards those messages.
     */
    createConversation: async (m: NewMessage) => {
      const attachmentIds = await uploadAttachments(m.files ?? []);
      return client.send<Conversation[]>('POST', '/conversations', {
        recipients: [...m.recipients.map(String), ...(m.groups ?? []).map((id) => `group_${id}`)],
        subject: m.subject,
        body: m.body,
        group_conversation: true,
        ...(m.contextCode ? { context_code: m.contextCode } : {}),
        ...(attachmentIds.length ? { attachment_ids: attachmentIds } : {}),
        // QUIRK: not in Canvas's API documentation; Canvas's own inbox forwards this way.
        ...(m.forwardedMessageIds?.length ? { forwarded_message_ids: m.forwardedMessageIds } : {}),
      });
    },

    /** Adds people to a group conversation (not a private one); Canvas answers with it and its "added" message. */
    addRecipients: (id: number, recipients: number[]) => client.send<Conversation>('POST', `/conversations/${id}/add_recipients`, { recipients: recipients.map(String) }),

    /** Marks every conversation read. */
    markAllConversationsRead: () => client.send<void>('POST', '/conversations/mark_all_as_read'),

    /** A course's teachers and TAs, for New message: always few, so read in full. */
    getCourseStaff: async (courseId: number): Promise<Recipient[]> => {
      const users = await client.getAll<{ id: number; name: string; enrollments?: Array<{ type: string }> }>(`/courses/${courseId}/users`, {
        enrollment_type: ['teacher', 'ta'],
        include: ['enrollments'],
      });
      return users.map((u) => ({ id: u.id, name: u.name, role: u.enrollments?.some((e) => e.type === 'TeacherEnrollment') ? 'teacher' : 'ta' }));
    },

    /**
     * Some of a course's students, for New message, without reading a class that can be thousands long: Canvas's own
     * name search (`term`, which Canvas needs to be two characters or more), the ones among `userIds`, or else the first
     * by name. One request, at most `limit` people.
     */
    findClassmates: async (courseId: number, q: { term?: string; userIds?: number[]; limit?: number }): Promise<Recipient[]> => {
      const limit = q.limit ?? 30;
      const term = q.term?.trim();
      if (q.userIds && !q.userIds.length) return [];
      const { items } = await client.getUpTo<{ id: number; name: string }>(
        `/courses/${courseId}/users`,
        {
          enrollment_type: ['student'],
          ...(term && term.length >= 2 ? { search_term: term } : {}),
          ...(q.userIds ? { user_ids: q.userIds.map(String) } : {}),
          per_page: Math.min(limit, 100),
        },
        limit,
        1,
      );
      return items.map((u) => ({ id: u.id, name: u.name, role: 'student' }));
    },

    /**
     * The inbox's "Submission comments": the student's own submissions that have comments, newest comment first, over
     * every course. Only the newest comment of each; the assignment page shows them all. At most 250 (`more` beyond).
     */
    getCommentThreads: async (userId: number): Promise<CutList<CommentThread>> => {
      type Node = {
        _id: string;
        userId?: string | null;
        unreadCommentCount?: number | null;
        assignment?: { _id: string; name?: string | null; course?: { _id: string; name?: string | null } | null } | null;
        commentsConnection?: { nodes?: ({ comment?: string | null; createdAt: string; mediaCommentId?: string | null; author?: { _id: string; name?: string | null } | null } | null)[] | null } | null;
      };
      type Page = { legacyNode?: { viewableSubmissionsConnection?: { nodes: (Node | null)[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } } | null } | null };
      const threads: CommentThread[] = [];
      let after: string | null = null;
      let more = true;
      for (let page = 0; more && page < COMMENT_PAGES; page++) {
        // partial: a submission of a course that is closed to the student may come with an error; the rest still count.
        const data: Page = await client.graphql<Page>(SUBMISSION_COMMENTS, { userId: String(userId), after }, { partial: true });
        const conn = data.legacyNode?.viewableSubmissionsConnection;
        for (const n of conn?.nodes ?? []) {
          const last = n?.commentsConnection?.nodes?.[0];
          // Someone else's submission is one the student reviewed: not theirs.
          if (!n || !last || !n.assignment?.course || (n.userId && Number(n.userId) !== userId)) continue;
          threads.push({
            submissionId: Number(n._id),
            courseId: Number(n.assignment.course._id),
            courseName: n.assignment.course.name ?? '',
            assignmentId: Number(n.assignment._id),
            assignmentName: n.assignment.name ?? '',
            unread: (n.unreadCommentCount ?? 0) > 0,
            authorId: last.author ? Number(last.author._id) : null,
            author: last.author?.name?.trim() || null,
            text: last.comment ?? '',
            at: last.createdAt,
          });
        }
        after = conn?.pageInfo.endCursor ?? null;
        more = !!conn?.pageInfo.hasNextPage && after !== null;
      }
      return withMore(threads.sort((a, b) => b.at.localeCompare(a.at)), more);
    },

    /** Who the student can write to about a course: its teachers, TAs and classmates (the course's class list). */
    getCourseRecipients: async (courseId: number): Promise<Recipient[]> => {
      const users = await client.getAll<{ id: number; name: string; enrollments?: Array<{ type: string }> }>(`/courses/${courseId}/users`, {
        enrollment_type: ['teacher', 'ta', 'student'],
        include: ['enrollments'],
      });
      const roleOf = (u: (typeof users)[number]) => {
        const types = u.enrollments?.map((e) => e.type) ?? [];
        return types.includes('TeacherEnrollment') ? 'teacher' : types.includes('TaEnrollment') ? 'ta' : 'student';
      };
      return users.map((u) => ({ id: u.id, name: u.name, role: roleOf(u) }));
    },
  };
}
