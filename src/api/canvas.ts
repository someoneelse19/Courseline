// Canvas endpoints. One small function per resource; add new features here.
import { CanvasApiError, createClient, type ClientConfig } from './client';
import type { Assignment, AssignmentGroup, CoursePerson, CourseRoster, CourseTab, Conversation, Course, CourseFile, DiscussionCheckpoint, DiscussionTopic, FileAttachment, MailScope, Module, ModuleItem, NewMessage, Page, Quiz, QuizQuestion, QuizSubmission, Recipient, Submission, TopicContext, TopicReply, UpcomingEvent, UserProfile, Collaboration, Conference, OutcomeResult, ModuleItemSequence, ConversationChange, AccountNotification, ActivityItem, ActivitySummary, AppointmentGroup, CalendarEvent, NewPlannerNote, PersonalEventInput, PlannerItem, PlannerNote, ProfileWithFeed, AvatarOption, CanvasAccount, CanvasProfileChange, CommunicationChannel, EPortfolio, SmartSearchResult, NotificationFrequency, NotificationPreference, CourseState, Folder, Group, GroupMember, OtherCourse, PersonProfile, Enrollment, GradingPeriod, PeerReviewTask, RubricSelfAssessment, GradingStandard } from './types';
// account-search

/**
 * Grades area: asked for with every course. current_grading_period_scores adds the current grading period's score and
 * whether students may see the all-periods total; restrict_quantitative_data says whether students see letters only.
 */
const GRADE_INCLUDES = ['current_grading_period_scores', 'restrict_quantitative_data'];

/** Students read before the People tab offers "Load everyone". */
export const STUDENTS_FIRST = 500;
/** A safety valve even for "everyone": 1,000 pages of 100. */
const PEOPLE_SAFETY_MAX = 100_000;

/** At most this many students per People search (searchCoursePeople): a search that finds more needs more letters. */
export const PEOPLE_SEARCH_MAX = 200;

/** A user of /courses/:id/users as the People tab asks for them (PERSON_INCLUDE). */
type CanvasPersonUser = { id: number; name: string; sortable_name?: string; avatar_url?: string; email?: string; login_id?: string; sis_user_id?: string; enrollments?: Array<{ type: string }> };
const PERSON_INCLUDE = ['enrollments', 'email', 'avatar_url'];

/** Email and student id (sis_user_id, else login_id) only when this Canvas gives them to students. */
function toCoursePerson(u: CanvasPersonUser): CoursePerson & { sortable: string } {
  const types = u.enrollments?.map((e) => e.type) ?? [];
  return {
    id: u.id,
    name: u.name,
    role: types.includes('TeacherEnrollment') ? 'teacher' : types.includes('TaEnrollment') ? 'ta' : 'student',
    sortable: u.sortable_name ?? u.name,
    ...(u.avatar_url ? { avatar_url: u.avatar_url } : {}),
    ...(u.email ? { email: u.email } : {}),
    ...(u.sis_user_id || u.login_id ? { student_id: u.sis_user_id || u.login_id } : {}),
  };
}

/** Teachers first, then TAs, then students, each by sortable name. */
function sortPeople(list: (CoursePerson & { sortable: string })[]): CoursePerson[] {
  const rank: Record<string, number> = { teacher: 0, ta: 1, student: 2 };
  return [...list].sort((a, b) => rank[a.role ?? 'student'] - rank[b.role ?? 'student'] || a.sortable.localeCompare(b.sortable)).map(({ sortable: _sortable, ...p }) => p);
}

// --- calendar-dashboard helpers ---
/** Canvas's limit on context_codes[] per /calendar_events request. */
export const CONTEXT_CODES_MAX = 10;
const refused = (err: unknown) => err instanceof CanvasApiError && ['forbidden', 'not_found'].includes(err.kind);
/** A feature the school turned off, or this student may not use: null instead of an error. */
async function orNull<T>(p: Promise<T>): Promise<T | null> {
  try {
    return await p;
  } catch (err) {
    if (refused(err)) return null;
    throw err;
  }
}
const orEmpty = async <T>(p: Promise<T[]>): Promise<T[]> => (await orNull(p)) ?? [];

/** One submission's read state in Canvas (see getSubmissionReadStates). */
export interface SubmissionReadState {
  assignmentId: number;
  /** Something on it is unread in Canvas: the grade, a comment or the rubric. */
  unread: boolean;
  /** Comments not yet seen (Canvas counts 0 once the submission is read). */
  unreadComments: number;
}

const SUBMISSION_READ_STATES = `query CourselineSubmissionReadStates($courseId: ID!, $after: String) {
  course(id: $courseId) {
    submissionsConnection(first: 100, after: $after, filter: { states: [unsubmitted, submitted, pending_review, graded] }) {
      nodes { readState unreadCommentCount hasUnreadRubricAssessment assignment { _id } }
      pageInfo { hasNextPage endCursor }
    }
  }
}`;

// gaps/assignments: GraphQL for the assignment page.
const PEER_REVIEW_TASKS = `query CourselinePeerReviews($id: ID!) {
  assignment(id: $id) {
    assessmentRequestsForCurrentUser { _id workflowState available anonymousId anonymizedUser { _id name } }
  }
}`;
const RUBRIC_SELF_ASSESSMENT = `query CourselineRubricSelfAssessment($id: ID!) {
  assignment(id: $id) { rubricSelfAssessmentEnabled canUpdateRubricSelfAssessment }
}`;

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

/** How long to wait before asking again for replies Canvas is still putting together (see getTopicReplies). */
const REPLIES_RETRY_MS = [1000, 2500];

// --- Course tabs (outcomes and the rest) ---

/** Canvas will not show this to the student (a hidden tab, a feature off, a permission the student lacks). */
const refusedTab = (err: unknown) => err instanceof CanvasApiError && ['forbidden', 'unauthorized', 'not_found'].includes(err.kind);

interface CanvasOutcome {
  id: number | string;
  title?: string;
  display_name?: string | null;
  points_possible?: number | null;
  mastery_points?: number | null;
  ratings?: { description?: string; points?: number }[];
}
interface OutcomeRollups {
  rollups?: { scores?: { score: number | null; links?: { outcome?: number | string } }[] }[];
  linked?: { outcomes?: CanvasOutcome[] };
}

/** One row per outcome of the course (assessed or not), in Canvas's order, with the student's score and mastery. */
export function toOutcomeResults({ rollups = [], linked }: OutcomeRollups): OutcomeResult[] {
  const scores = new Map<string, number | null>();
  for (const s of rollups[0]?.scores ?? []) if (s.links?.outcome !== undefined) scores.set(String(s.links.outcome), s.score);
  return (linked?.outcomes ?? []).map((o) => {
    const score = scores.get(String(o.id)) ?? null;
    const mastery = o.mastery_points ?? undefined;
    const reached = score === null ? undefined : [...(o.ratings ?? [])].sort((a, b) => (b.points ?? 0) - (a.points ?? 0)).find((r) => (r.points ?? 0) <= score);
    return {
      id: Number(o.id),
      title: o.display_name || o.title || '',
      score,
      points_possible: o.points_possible ?? undefined,
      mastery_points: mastery,
      mastered: score === null || mastery === undefined ? null : score >= mastery,
      rating: reached?.description || undefined,
    };
  });
}
// --- end course tabs ---

/** (courses-groups) Null instead of an error when Canvas hides something from the student (a tab turned off, no permission). */
async function orHidden<T>(load: () => Promise<T>): Promise<T | null> {
  try {
    return await load();
  } catch (err) {
    if (err instanceof CanvasApiError && ['forbidden', 'unauthorized', 'not_found'].includes(err.kind)) return null;
    throw err;
  }
}

export function createCanvasApi(config: ClientConfig) {
  const client = createClient(config);

  /** Message attachments go to the student's own "conversation attachments" folder, one at a time, as Canvas does. */
  async function uploadAttachments(files: File[]): Promise<string[]> {
    const ids: string[] = [];
    for (const file of files) ids.push(String((await client.uploadFile('/users/self/files', file, { parent_folder_path: 'conversation attachments' })).id));
    return ids;
  }

  const api = {
    /** Also doubles as the "is this token valid?" check at login. */
    getProfile: () => client.get<UserProfile>('/users/self/profile'),

    /**
     * Active courses the user is enrolled in, with current grades.
     *
     * - enrollment_state=active hides concluded/invited courses.
     * - include[]=total_scores puts computed_current_score/grade on each enrollment,
     *   so we get ALL grades in this single request instead of one call per course.
     * - include[]=term gives us the term name for grouping later.
     */
    getCourses: async (): Promise<Course[]> => {
      const courses = await client.getAll<Course>('/courses', {
        enrollment_state: 'active',
        include: ['total_scores', 'term', ...GRADE_INCLUDES],
      });
      // QUIRK: date-restricted courses are returned as stubs with no `name`.
      return courses.filter((c) => c.name && !c.access_restricted_by_date);
    },

    getCourse: (courseId: number) =>
      client.get<Course>(`/courses/${courseId}`, { include: ['total_scores', 'term', ...GRADE_INCLUDES] }),

    /** A course with its syllabus (HTML). Kept apart from getCourse because the body can be large. */
    getCourseSyllabus: (courseId: number) => client.get<Course>(`/courses/${courseId}`, { include: ['syllabus_body', 'term'] }),

    /**
     * Assignments for one course, including the user's own submission (score, status).
     * Fanning this out across every course is how you hit rate limits — only
     * fetch per course when the user opens it.
     * TODO: `bucket` param (upcoming/overdue/undated) can filter server-side.
     */
    getAssignments: (courseId: number) =>
      client.getAll<Assignment>(`/courses/${courseId}/assignments`, {
        include: ['submission'],
        order_by: 'due_at',
      }),

    /**
     * The gradebook structure: assignment groups (with weights and drop rules), each with its
     * assignments and your submission to them. One call instead of a fan-out per group.
     * score_statistics (class min/median/max) is requested too, but some Canvas installs reject it,
     * so on a plain 400 we retry without it.
     */
    getAssignmentGroups: async (courseId: number, gradingPeriodId?: number): Promise<AssignmentGroup[]> => {
      const path = `/courses/${courseId}/assignment_groups`;
      // grading_period_id (grades area): only that period's assignments, as Canvas's Grades page shows them.
      const base = { scope_assignments_to_student: true, ...(gradingPeriodId != null ? { grading_period_id: gradingPeriodId } : {}) };
      try {
        return await client.getAll<AssignmentGroup>(path, { ...base, include: ['assignments', 'submission', 'score_statistics'] });
      } catch (err) {
        if (!(err instanceof CanvasApiError) || err.kind !== 'unknown') throw err;
        return client.getAll<AssignmentGroup>(path, { ...base, include: ['assignments', 'submission'] });
      }
    },

    /**
     * Course units (modules) with their items, in the instructor's order.
     * When ?include=items is passed, Canvas pre-populates the items array on each module.
     * content_details adds lock state and file size to each item.
     * QUIRK: Canvas drops `items` for modules with >50 items; this function fetches those separately.
     */
    getModules: async (courseId: number): Promise<Module[]> => {
      const modules = await client.getAll<Module>(`/courses/${courseId}/modules`, {
        include: ['items', 'content_details'],
      });
      // QUIRK: Canvas drops `items` for modules with >50 items; fetch those one by one.
      return Promise.all(
        modules.map(async (m) =>
          m.items || !m.items_count
            ? m
            : {
                ...m,
                items: await client.getAll<ModuleItem>(`/courses/${courseId}/modules/${m.id}/items`, {
                  include: ['content_details'],
                }),
              },
        ),
      );
    },

    /**
     * Items within a single module. Useful for refetching just one module's items.
     * Item types can be: "Assignment", "Page", "Discussion", "Quiz", "ExternalTool",
     * "ExternalUrl", "File", "SubHeader", etc. Some items have no content_id
     * (e.g., SubHeader section headers).
     */
    getModuleItems: (courseId: number, moduleId: number) =>
      client.getAll<ModuleItem>(`/courses/${courseId}/modules/${moduleId}/items`, {
        include: ['content_details'],
      }),

    /**
     * Wiki pages in a course, with bodies.
     * include[]=body puts every body in the list itself; pages that still come without one (block-editor
     * pages, or a Canvas that ignores the include) are fetched one by one.
     * QUIRK: many schools hide the Pages tab, which makes the /pages index 404
     * ("that page has been disabled for this course") even though individual pages
     * (/pages/:slug) still load. In that case we discover slugs ourselves: Page items
     * in modules (item.page_url) plus pages linked from the course front page.
     * `loadModules` lets the caller share a modules list it loads anyway.
     */
    getPages: async (courseId: number, loadModules: () => Promise<Module[]> = () => api.getModules(courseId)): Promise<Page[]> => {
      try {
        const list = await client.getAll<Page>(`/courses/${courseId}/pages`, { sort: 'title', include: ['body'] });
        return Promise.all(list.map((p) => (p.body !== undefined ? p : client.get<Page>(`/courses/${courseId}/pages/${p.url}`))));
      } catch (err) {
        if (!(err instanceof CanvasApiError) || !['not_found', 'forbidden'].includes(err.kind)) throw err;
      }

      const orNull = async <T,>(p: Promise<T>): Promise<T | null> => {
        try {
          return await p;
        } catch (e) {
          if (e instanceof CanvasApiError && ['not_found', 'forbidden', 'unauthorized'].includes(e.kind)) return null;
          throw e;
        }
      };

      const [modules, front] = await Promise.all([orNull(loadModules()), orNull(client.get<Page>(`/courses/${courseId}/front_page`))]);
      const slugs = new Set<string>();
      for (const m of modules ?? []) for (const i of m.items ?? []) if (i.type === 'Page' && i.page_url) slugs.add(i.page_url);
      if (front?.url) slugs.add(front.url);
      for (const m of (front?.body ?? '').matchAll(/\/courses\/\d+\/pages\/([^"'?#\s<>/]+)/g)) slugs.add(decodeURIComponent(m[1]));

      const pages = await Promise.all(
        [...slugs].map(async (slug) => {
          if (slug === front?.url) return front; // already have it, body and all
          const page = await orNull(client.get<Page>(`/courses/${courseId}/pages/${slug}`));
          return page ? { ...page, url: page.url ?? slug } : null;
        }),
      );
      // Different slugs (old/renamed, case, encoding) can resolve to the same page; keep one per page.
      const seen = new Set<string>();
      return (pages.filter((p) => p !== null) as Page[]).filter((p) => {
        const id = String(p.page_id ?? p.url);
        if (seen.has(id)) return false;
        seen.add(id);
        return true;
      });
    },

    /**
     * Fetch a single wiki page's content (HTML body with embedded files/links).
     * Pages are module items of type 'Page'; this fetches the full HTML so you can
     * extract embedded files, links, etc. The url parameter is the page slug (not the full path).
     */
    getPage: (courseId: number, url: string) =>
      client.get<Page>(`/courses/${courseId}/pages/${url}`),

    /** One file's metadata, including `url`: a pre-signed download link that works without a session. */
    getFile: (fileId: number | string) => client.get<CourseFile>(`/files/${fileId}`),

    /** Marks a module item as viewed (satisfies "must view" requirements). Only matters for items that have one. */
    markModuleItemRead: (courseId: number, moduleId: number, itemId: number) =>
      client.send<unknown>('POST', `/courses/${courseId}/modules/${moduleId}/items/${itemId}/mark_read`),

    /** Bytes of a file from its signed URL (see client.getBlob). */
    downloadFile: (url: string) => client.getBlob(url),

    /**
     * Every file in the course's Files area, or null if the course hides it.
     * QUIRK: many courses disable the Files tab, which makes this 401/403 even though
     * the same files are reachable through modules — so callers must treat null as
     * "use module item links instead", not as an error.
     */
    getCourseFiles: async (courseId: number): Promise<CourseFile[] | null> => {
      try {
        return await client.getAll<CourseFile>(`/courses/${courseId}/files`, { sort: 'updated_at', order: 'desc' });
      } catch (err) {
        if (err instanceof CanvasApiError && ['forbidden', 'unauthorized', 'not_found'].includes(err.kind)) return null;
        throw err;
      }
    },

    /** One assignment with full details (description HTML, rubric, lock info). */
    /** One assignment with your submission and the class statistics (high/low/median), retried without them on a 400. */
    getAssignment: async (courseId: number, assignmentId: number) => {
      const path = `/courses/${courseId}/assignments/${assignmentId}`;
      try {
        return await client.get<Assignment>(path, { include: ['submission', 'score_statistics'] });
      } catch (err) {
        if (!(err instanceof CanvasApiError) || err.kind !== 'unknown') throw err;
        return client.get<Assignment>(path, { include: ['submission'] });
      }
    },

    /**
     * The current user's submission, with teacher comments and rubric scores.
     * `self` is an alias for the current user. QUIRK: comments/rubric_assessment are
     * only returned when explicitly included here — the `include[]=submission` on the
     * assignment endpoint doesn't carry them.
     */
    getMySubmission: (courseId: number, assignmentId: number, opts: { history?: boolean } = {}) =>
      client.get<Submission>(`/courses/${courseId}/assignments/${assignmentId}/submissions/self`, {
        include: ['submission_comments', 'rubric_assessment', ...(opts.history ? ['submission_history'] : [])],
      }),

    // --- Quizzes (classic only; New Quizzes are an external tool with no student API) ---------------------------

    getQuizzes: (courseId: number) => client.getAll<Quiz>(`/courses/${courseId}/quizzes`),

    /** The student's own submission to a quiz (Canvas answers with just theirs). */
    getMyQuizSubmissions: async (courseId: number, quizId: number): Promise<QuizSubmission[]> =>
      (await client.get<{ quiz_submissions?: QuizSubmission[] }>(`/courses/${courseId}/quizzes/${quizId}/submissions`)).quiz_submissions ?? [],

    /**
     * The questions as they were in one attempt, with the answers' weights (which ones are right) when Canvas
     * lets the student see them. Many schools refuse this to students; getQuizSubmissionQuestions is the fallback.
     */
    getQuizQuestionsForAttempt: (courseId: number, quizId: number, quizSubmissionId: number, attempt: number) =>
      client.getAll<QuizQuestion>(`/courses/${courseId}/quizzes/${quizId}/questions`, { quiz_submission_id: quizSubmissionId, quiz_submission_attempt: attempt }),

    /** The questions of the student's quiz submission, each with the answer they gave (no weights). */
    getQuizSubmissionQuestions: async (quizSubmissionId: number): Promise<QuizQuestion[]> => {
      const res = await client.get<{ quiz_submission_questions?: (QuizQuestion & { quiz_question?: QuizQuestion })[] }>(`/quiz_submissions/${quizSubmissionId}/questions`, {
        include: ['quiz_question'],
      });
      // Depending on the Canvas version the question comes merged in or nested under quiz_question.
      return (res.quiz_submission_questions ?? []).map(({ quiz_question, ...q }) => ({ ...quiz_question, ...q, id: q.id ?? quiz_question?.id }) as QuizQuestion);
    },

    /**
     * Post a comment on your own submission (what the Reply box does). Students are
     * allowed to comment on their own submissions, even before submitting anything.
     * QUIRK: the user id must be the real id; `self` isn't accepted on this PUT.
     */
    // --- Inbox ---------------------------------------------------------------------------------------------------

    /**
     * A folder (inbox, sent, unread, starred, archived), newest activity first. `filter` narrows it to a course and/or a
     * person ("course_12", "user_5"; Canvas's documented `filter[]`); with both, a conversation must match both.
     */
    getConversations: async (scope: MailScope, filter: readonly string[] = []) => {
      // QUIRK: in the sent folder Canvas describes your own newest message as last_authored_message(_at) and may leave
      // last_message(_at) empty; the list wants one pair either way.
      const list = await client.getAll<Conversation & { last_authored_message?: string | null; last_authored_message_at?: string | null }>('/conversations', {
        scope,
        per_page: 50,
        ...(filter.length ? { filter: [...filter], filter_mode: 'and' } : {}),
      });
      return list.map(({ last_authored_message, last_authored_message_at, ...c }) =>
        scope === 'sent' ? { ...c, last_message: last_authored_message ?? c.last_message, last_message_at: last_authored_message_at ?? c.last_message_at } : c,
      );
    },

    /** One conversation with its whole thread (newest message first). Opening it marks it read, as in Canvas. */
    getConversation: (id: number) => client.get<Conversation>(`/conversations/${id}`),

    /** Mark a conversation read (opening it with GET already does; this makes sure, and says so at once). */
    markConversationRead: (id: number) => client.send<Conversation>('PUT', `/conversations/${id}`, { conversation: { workflow_state: 'read' } }),

    // messages area: thread actions.
    /** Star / unstar, archive / unarchive (back to read) or mark unread (PUT /conversations/:id). */
    updateConversation: (id: number, change: ConversationChange) => client.send<Conversation>('PUT', `/conversations/${id}`, { conversation: change }),

    /** Delete a conversation for the student only (Canvas keeps it for everyone else). */
    deleteConversation: (id: number) => client.send<Conversation>('DELETE', `/conversations/${id}`),

    /** Unread conversations in the inbox (Canvas sends the number as a string). */
    getUnreadCount: async () => Number((await client.get<{ unread_count: string | number }>('/conversations/unread_count')).unread_count) || 0,

    /** Reply in a conversation (files are uploaded first); Canvas answers with the conversation and the new message. */
    replyToConversation: async (id: number, body: string, files: File[] = []) => {
      const attachmentIds = await uploadAttachments(files);
      return client.send<Conversation>('POST', `/conversations/${id}/add_message`, { body, ...(attachmentIds.length ? { attachment_ids: attachmentIds } : {}) });
    },

    /** Start a conversation. Several recipients get one shared conversation (group_conversation), as in Canvas. */
    createConversation: async (m: NewMessage) => {
      const attachmentIds = await uploadAttachments(m.files ?? []);
      return client.send<Conversation[]>('POST', '/conversations', {
        recipients: m.recipients.map(String),
        subject: m.subject,
        body: m.body,
        group_conversation: true,
        ...(m.contextCode ? { context_code: m.contextCode } : {}),
        ...(attachmentIds.length ? { attachment_ids: attachmentIds } : {}),
      });
    },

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

    /**
     * Everyone in a course (teachers, TAs, students), for its People tab: teachers first, then by name. Email and
     * student id (sis_user_id, else login_id) come only when this Canvas lets students see them; many do not (the
     * school's permissions read_sis / view_user_logins), and then they are simply absent.
     */
    /**
     * A course's teachers, TAs and students. A university-wide course can have tens of thousands of students, so unless
     * `everyone` is set only the first STUDENTS_FIRST students are read (`more` says Canvas has others). Teachers and
     * TAs are read apart and always in full, so they are never the ones cut off.
     */
    getCoursePeople: async (courseId: number, everyone = false): Promise<CourseRoster> => {
      const path = `/courses/${courseId}/users`;
      const include = PERSON_INCLUDE;
      const [staff, students] = await Promise.all([
        client.getAll<CanvasPersonUser>(path, { enrollment_type: ['teacher', 'ta'], include }),
        client.getUpTo<CanvasPersonUser>(path, { enrollment_type: ['student'], include }, everyone ? PEOPLE_SAFETY_MAX : STUDENTS_FIRST),
      ]);
      // Someone in both lists (a TA who is also enrolled as a student) is listed once, by their staff role.
      const byId = new Map<number, CanvasPersonUser>();
      for (const u of [...students.items, ...staff]) byId.set(u.id, { ...u, enrollments: [...(byId.get(u.id)?.enrollments ?? []), ...(u.enrollments ?? [])] });
      return { people: sortPeople([...byId.values()].map(toCoursePerson)), complete: !students.more, more: students.more };
    },

    /**
     * A course's students that Canvas's own search finds for `term` (two characters or more): the name, and the login,
     * SIS id or email where this Canvas lets students search by them. For the People tab when its list was cut short
     * (see getCoursePeople), so a search still reaches the whole class without reading it. At most PEOPLE_SEARCH_MAX.
     */
    searchCoursePeople: async (courseId: number, term: string): Promise<CourseRoster> => {
      const q = term.trim();
      if (q.length < 2) return { people: [], complete: true, more: false };
      const found = await client.getUpTo<CanvasPersonUser>(
        `/courses/${courseId}/users`,
        { enrollment_type: ['student'], include: PERSON_INCLUDE, search_term: q },
        PEOPLE_SEARCH_MAX,
      );
      return { people: sortPeople(found.items.map(toCoursePerson)), complete: !found.more, more: found.more };
    },

    // --- Read state (what Canvas shows as unread) ------------------------------------------------------------------

    /**
     * Canvas's read state of every submission of the student's in a course: unread when a grade, comment or rubric
     * score came in that the student has not looked at. GraphQL, because REST gives a submission's read_status only by
     * marking it read. A student is answered with their own submissions only. Paged by 100.
     */
    getSubmissionReadStates: async (courseId: number): Promise<SubmissionReadState[]> => {
      type Page = {
        course: {
          submissionsConnection: {
            nodes: { readState?: string | null; unreadCommentCount?: number | null; hasUnreadRubricAssessment?: boolean | null; assignment?: { _id: string } | null }[];
            pageInfo: { hasNextPage: boolean; endCursor: string | null };
          } | null;
        } | null;
      };
      const out: SubmissionReadState[] = [];
      let after: string | null = null;
      for (let page = 0; page < 50; page++) {
        const data: Page = await client.graphql<Page>(SUBMISSION_READ_STATES, { courseId: String(courseId), after });
        const conn = data.course?.submissionsConnection;
        if (!conn) break;
        for (const n of conn.nodes) {
          const id = Number(n.assignment?._id);
          if (!Number.isInteger(id)) continue;
          const unreadComments = n.unreadCommentCount ?? 0;
          out.push({ assignmentId: id, unread: n.readState === 'unread' || unreadComments > 0 || !!n.hasUnreadRubricAssessment, unreadComments });
        }
        if (!conn.pageInfo.hasNextPage || !conn.pageInfo.endCursor) break;
        after = conn.pageInfo.endCursor;
      }
      return out;
    },

    /**
     * Marks the student's submission read in Canvas (grade, comments and rubric: the dot in Canvas goes too), then its
     * comments as viewed, which Canvas counts apart and an older Canvas may not know (that second step may fail quietly).
     * QUIRK: needs the real user id, like the comment PUT.
     */
    markSubmissionRead: async (courseId: number, assignmentId: number, userId: number) => {
      const path = `/courses/${courseId}/assignments/${assignmentId}/submissions/${userId}/read`;
      await client.send<void>('PUT', path);
      await client.send<void>('PUT', `${path}/comment`).catch(() => {});
    },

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

    /** Marks an announcement or discussion and every reply to it read in Canvas. */
    markRepliesRead: (context: TopicContext, topicId: number) => client.send<void>('PUT', `${contextPath(context)}/discussion_topics/${topicId}/read_all`),

    postSubmissionComment: (courseId: number, assignmentId: number, userId: number, text: string, fileIds: number[] = []) =>
      client.send<Submission>('PUT', `/courses/${courseId}/assignments/${assignmentId}/submissions/${userId}`, {
        comment: { text_comment: text, ...(fileIds.length ? { file_ids: fileIds } : {}) },
      }),

    /** Upload one file for a submission (all three steps); returns the new file's id. Pass the ids to submitAssignment. */
    uploadSubmissionFile: (courseId: number, assignmentId: number, file: File) =>
      client.uploadFile(`/courses/${courseId}/assignments/${assignmentId}/submissions/self/files`, file),

    /**
     * Upload an image or document to put in a text entry, into your files' "Uploaded Media" folder, as Canvas's editor
     * does. Returns the file (its `uuid` is the verifier the embedded address needs).
     */
    uploadEditorFile: (file: File) => client.uploadFile('/users/self/files', file, { parent_folder_path: 'Uploaded Media' }),

    /** Submit an assignment via text entry, file upload or a website address (`online_url`). */
    submitAssignment: (
      courseId: number,
      assignmentId: number,
      submission: { submission_type: string; body?: string; file_ids?: number[]; url?: string }
    ) =>
      client.send<Submission>('POST', `/courses/${courseId}/assignments/${assignmentId}/submissions`, {
        submission,
      }),

    /**
     * Upcoming assignments + calendar events across all courses in one call.
     * Cheaper than per-course assignment fetches for the dashboard.
     * QUIRK: returns events too (type 'event'); we keep only type 'assignment'.
     * QUIRK: this endpoint isn't paginated the same way and may include
     * already-submitted work; check assignment.submission if you add that include.
     */
    getUpcoming: async (): Promise<UpcomingEvent[]> => {
      const events = await client.get<UpcomingEvent[]>('/users/self/upcoming_events');
      return events.filter((e) => e.type === 'assignment' && e.assignment);
    },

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

    /** The course's Canvas menu as the student sees it: what the school hides is left out, external tools included. */
    getCourseTabs: async (courseId: number): Promise<CourseTab[]> =>
      (await client.getAll<CourseTab>(`/courses/${courseId}/tabs`)).filter((tab) => !tab.hidden).sort((a, b) => (a.position ?? 0) - (b.position ?? 0)),

    // --- Course tabs (syllabus, outcomes, conferences, collaborations) ---
    // Each returns null when Canvas refuses the student (401/403/404: the school or teacher keeps it closed), and the
    // Tools tab then shows the Canvas menu entry as an "Open in Canvas" card instead.

    /** The student's own result on each of the course's outcomes. QUIRK: many schools refuse this to students (403). */
    getOutcomeResults: async (courseId: number, userId: number): Promise<OutcomeResult[] | null> => {
      try {
        return toOutcomeResults(await client.get<OutcomeRollups>(`/courses/${courseId}/outcome_rollups`, { user_ids: [String(userId)], include: ['outcomes'] }));
      } catch (err) {
        if (refusedTab(err)) return null;
        throw err;
      }
    },

    /** The course's web conferences. QUIRK: the list comes wrapped, as `{ conferences: [...] }`, so one page is read. */
    getConferences: async (courseId: number): Promise<Conference[] | null> => {
      try {
        return (await client.get<{ conferences?: Conference[] }>(`/courses/${courseId}/conferences`, { per_page: 100 })).conferences ?? [];
      } catch (err) {
        if (refusedTab(err)) return null;
        throw err;
      }
    },

    /** The collaborations the student has access to in the course. */
    getCollaborations: async (courseId: number): Promise<Collaboration[] | null> => {
      try {
        return await client.getAll<Collaboration>(`/courses/${courseId}/collaborations`);
      } catch (err) {
        if (refusedTab(err)) return null;
        throw err;
      }
    },
    // --- end course tabs ---

    /** Discussion topics for one course (Canvas leaves announcements out of this list). */
    getDiscussions: (courseId: number) => client.getAll<DiscussionTopic>(`/courses/${courseId}/discussion_topics`, { order_by: 'recent_activity' }),

    /**
     * The replies to an announcement or discussion, in one list (see toTopicReplies).
     * QUIRK: Canvas serves a copy it prepares in the background: 503 until the first one is ready (so it is asked again),
     * and replies newer than the copy come apart, in `new_entries`.
     * QUIRK: 403 "require_initial_post" when the teacher wants students to reply before reading the others.
     */
    getTopicReplies: async (context: TopicContext, topicId: number): Promise<TopicReply[]> => {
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

    // ── modules-links: module progress and the item sequence ──

    /** Marks a module item done (its requirement is "mark as done"), or undoes that. Canvas answers 204. */
    setModuleItemDone: (courseId: number, moduleId: number, itemId: number, done: boolean) =>
      client.send<void>(done ? 'PUT' : 'DELETE', `/courses/${courseId}/modules/${moduleId}/items/${itemId}/done`),

    /**
     * Where an assignment, discussion, page or quiz (or one module item, `ModuleItem` with its id) sits in the course's
     * modules, with the items before and after it. Not in any module: no items (Canvas answers an empty list, or 404).
     */
    getModuleItemSequence: async (courseId: number, assetType: 'Assignment' | 'Discussion' | 'Page' | 'Quiz' | 'ModuleItem', assetId: number | string): Promise<ModuleItemSequence> => {
      try {
        return await client.get<ModuleItemSequence>(`/courses/${courseId}/module_item_sequence`, { asset_type: assetType, asset_id: assetId });
      } catch (err) {
        if (err instanceof CanvasApiError && err.kind === 'not_found') return { items: [] };
        throw err;
      }
    },

    // --- account-search: Canvas profile, notification preferences, ePortfolios, course search ---

    /**
     * The student's Canvas profile for Settings. The profile has the bio; only /users/self says what the school lets
     * the student change (`permissions`) and whether pronouns are on (the field is sent only then).
     */
    getCanvasAccount: async (): Promise<CanvasAccount> => {
      const [profile, user] = await Promise.all([
        client.get<UserProfile & { bio?: string | null }>('/users/self/profile'),
        client.get<{ pronouns?: string | null; avatar_url?: string; permissions?: { can_update_name?: boolean; can_update_avatar?: boolean } }>('/users/self'),
      ]);
      return toCanvasAccount(profile, user);
    },

    /** Changes the student's own name, display name, bio or pronouns; Canvas answers 401/403 where the school does not allow it. */
    updateCanvasProfile: (change: CanvasProfileChange) => client.send<unknown>('PUT', '/users/self', { user: change }),

    getAvatarOptions: () => client.get<AvatarOption[]>('/users/self/avatars'),

    setAvatar: (token: string) => client.send<unknown>('PUT', '/users/self', { user: { avatar: { token } } }),

    /**
     * A new profile picture: uploaded to the student's "profile pictures" folder (as Canvas's own page does), then
     * chosen through the token Canvas lists for it among the avatar options.
     */
    uploadAvatar: async (file: File) => {
      const uploaded = await client.uploadFile('/users/self/files', file, { parent_folder_path: 'profile pictures' });
      const option = (await client.get<AvatarOption[]>('/users/self/avatars')).find((o) => o.type === 'attachment' && o.id === uploaded.id);
      if (!option) throw new CanvasApiError('Canvas did not offer the uploaded picture as a profile picture.', 0, 'unknown');
      await client.send<unknown>('PUT', '/users/self', { user: { avatar: { token: option.token } } });
    },

    /** The student's email addresses in Canvas (the channels notifications are sent to), confirmed or not. */
    getEmailChannels: async (): Promise<CommunicationChannel[]> =>
      (await client.getAll<CommunicationChannel>('/users/self/communication_channels')).filter((c) => c.type === 'email'),

    getNotificationPreferences: async (channelId: number): Promise<NotificationPreference[]> =>
      (await client.get<{ notification_preferences: NotificationPreference[] }>(`/users/self/communication_channels/${channelId}/notification_preferences`))
        .notification_preferences ?? [],

    /** Every notification of one category (its parameterized name, lib/notifications.ts categoryKey) to one frequency. */
    setNotificationCategory: (channelId: number, category: string, frequency: NotificationFrequency) =>
      client.send<unknown>('PUT', `/users/self/communication_channels/${channelId}/notification_preference_categories/${encodeURIComponent(category)}`, {
        notification_preferences: { frequency },
      }),

    /** The student's own ePortfolios that are not deleted ([] when Canvas refuses: ePortfolios off at the school). */
    getEPortfolios: async (): Promise<EPortfolio[]> =>
      ((await orHidden(() => client.getAll<EPortfolio>('/users/self/eportfolios'))) ?? []).filter((e) => e.workflow_state !== 'deleted'),

    /**
     * Canvas Smart Search (beta, semantic): the course's pages, assignments, announcements and discussions closest to
     * `q`, closest first. Canvas sends `{ results: [...] }` (the docs show a bare list; both are read). Throws when the
     * feature is off at the school, so the caller can fall back to its own word search.
     */
    smartSearch: async (courseId: number, q: string): Promise<SmartSearchResult[]> => {
      const data = await client.get<SmartSearchResult[] | { results?: SmartSearchResult[] }>(`/courses/${courseId}/smartsearch`, { q });
      const results = Array.isArray(data) ? data : (data?.results ?? []);
      return [...results].sort((a, b) => (a.distance ?? 0) - (b.distance ?? 0));
    },

    // --- Courses and groups (past and future courses, favorites, student groups, personal files) ---------------------

    /** The student's groups (with Canvas's menu for each). Groups of courses that have ended are left to the caller. */
    getMyGroups: () => client.getAll<Group>('/users/self/groups', { include: ['tabs'] }),

    getGroup: (groupId: number) => client.get<Group>(`/groups/${groupId}`, { include: ['tabs'] }),

    /** A group's announcements, newest first; null when the group does not show them to the student. */
    getGroupAnnouncements: (groupId: number) =>
      orHidden(async () =>
        (await client.getAll<DiscussionTopic>(`/groups/${groupId}/discussion_topics`, { only_announcements: true, order_by: 'recent_activity' })).sort((a, b) =>
          (b.posted_at ?? '').localeCompare(a.posted_at ?? ''),
        ),
      ),

    getGroupDiscussions: (groupId: number) => orHidden(() => client.getAll<DiscussionTopic>(`/groups/${groupId}/discussion_topics`, { order_by: 'recent_activity' })),

    getGroupPages: (groupId: number) => orHidden(() => client.getAll<Page>(`/groups/${groupId}/pages`, { sort: 'title', include: ['body'] })),

    getGroupFiles: (groupId: number) => orHidden(() => client.getAll<CourseFile>(`/groups/${groupId}/files`, { sort: 'updated_at', order: 'desc' })),

    getGroupMembers: (groupId: number) => orHidden(() => client.getAll<GroupMember>(`/groups/${groupId}/users`, { include: ['avatar_url'] })),

    /** A course's groups (null when Canvas does not list them to students). */
    getCourseGroups: (courseId: number) => orHidden(() => client.getAll<Group>(`/courses/${courseId}/groups`)),

    /**
     * Past (`completed`) or future (`invited_or_pending`) courses. Date-restricted stubs (no name) are left out. A course
     * the student is invited to carries the invitation's enrollment id, from their own enrollments, so it can be accepted.
     */
    getOtherCourses: async (state: CourseState): Promise<OtherCourse[]> => {
      const courses = (await client.getAll<Course>('/courses', { enrollment_state: state, include: ['term'] })).filter((c) => c.name && !c.access_restricted_by_date);
      if (state !== 'invited_or_pending' || !courses.length) return courses;
      const invites = await client
        .getAll<{ id: number; course_id: number; enrollment_state: string }>('/users/self/enrollments', { state: ['invited', 'creation_pending'] })
        .catch(() => []);
      const byCourse = new Map(invites.map((e) => [e.course_id, e.id]));
      return courses.map((c) => (byCourse.has(c.id) ? { ...c, invitation: { enrollmentId: byCourse.get(c.id)! } } : c));
    },

    /** Accept or decline an invitation to a course. */
    answerInvitation: (courseId: number, enrollmentId: number, accept: boolean) =>
      client.send<{ success?: boolean }>('POST', `/courses/${courseId}/enrollments/${enrollmentId}/${accept ? 'accept' : 'reject'}`),

    /**
     * Ids of the student's favorite (starred) active courses, from GET /courses?include[]=favorites (each says
     * is_favorite). Not /users/self/favorites/courses: with no favorites chosen it answers with a selection of current
     * courses instead, which would look as if they were all starred.
     */
    getFavoriteCourseIds: async (): Promise<number[]> =>
      (await client.getAll<Course & { is_favorite?: boolean }>('/courses', { enrollment_state: 'active', include: ['favorites'] })).filter((c) => c.is_favorite === true).map((c) => c.id),

    setFavoriteCourse: (courseId: number, favorite: boolean) => client.send<unknown>(favorite ? 'POST' : 'DELETE', `/users/self/favorites/courses/${courseId}`),

    /** Someone's profile (title, bio, pronouns). Many schools refuse it for anyone but the student: then null. */
    getPersonProfile: (userId: number) => orHidden(() => client.get<PersonProfile>(`/users/${userId}/profile`)),

    /** The root folder of the student's own files (`users/self`) or of a group's (`groups/<id>`). */
    getRootFolder: (context: string) => client.get<Folder>(`/${context}/folders/root`),
    getFolder: (folderId: number) => client.get<Folder>(`/folders/${folderId}`),
    getSubfolders: (folderId: number) => client.getAll<Folder>(`/folders/${folderId}/folders`),
    getFolderFiles: (folderId: number) => client.getAll<CourseFile>(`/folders/${folderId}/files`),

    // --- Grades area: grading periods ---

    /** The course's grading periods, by start date. Not paginated in practice (one page of 100); [] when none. */
    getGradingPeriods: async (courseId: number): Promise<GradingPeriod[]> => {
      const res = await client.get<{ grading_periods?: GradingPeriod[] }>(`/courses/${courseId}/grading_periods`, { per_page: 100 });
      return [...(res.grading_periods ?? [])].sort((a, b) => (a.start_date ?? '').localeCompare(b.start_date ?? ''));
    },

    /** Your grade in one grading period (Canvas's own figures), from your student enrollment; null when there is none. */
    getPeriodGrades: async (courseId: number, gradingPeriodId: number): Promise<NonNullable<Enrollment['grades']> | null> => {
      const list = await client.getAll<Enrollment>(`/courses/${courseId}/enrollments`, { user_id: 'self', type: ['StudentEnrollment'], grading_period_id: gradingPeriodId });
      return list.find((e) => e.grades)?.grades ?? null;
    },

    // --- Grades area: letter grading schemes ---

    /**
     * The course's letter grading scheme (its `grading_standard_id`), the letters sorted from the highest bound down.
     * Read from the course's own standard; when Canvas refuses that (some schools let students list standards only),
     * found in the list of standards visible in the course. null when Canvas refuses both or the scheme is empty.
     */
    getGradingStandard: async (courseId: number, standardId: number): Promise<GradingStandard | null> => {
      const usable = (s: GradingStandard | null | undefined) =>
        s && Array.isArray(s.grading_scheme) && s.grading_scheme.length ? { ...s, grading_scheme: [...s.grading_scheme].sort((a, b) => b.value - a.value) } : null;
      const one = await orNull(client.get<GradingStandard>(`/courses/${courseId}/grading_standards/${standardId}`));
      if (one) return usable(one);
      const list = await orNull(client.getAll<GradingStandard>(`/courses/${courseId}/grading_standards`));
      return usable(list?.find((s) => s.id === standardId));
    },

    // --- Assignment page and submissions (gaps/assignments) -------------------------------------------------------

    /**
     * The classmates' work the student was asked to review on one assignment. GraphQL, because the REST peer_reviews
     * list answers a student only with the reviews of their own work. `anonymizedUser` is null when reviews are anonymous.
     */
    getPeerReviewTasks: async (assignmentId: number): Promise<PeerReviewTask[]> => {
      type Answer = {
        assignment: {
          assessmentRequestsForCurrentUser:
            | { _id: string; workflowState: string; available?: boolean | null; anonymousId?: string | null; anonymizedUser?: { _id: string; name?: string | null } | null }[]
            | null;
        } | null;
      };
      const data = await client.graphql<Answer>(PEER_REVIEW_TASKS, { id: String(assignmentId) });
      return (data.assignment?.assessmentRequestsForCurrentUser ?? []).map((r) => ({
        id: r._id,
        workflowState: r.workflowState,
        ...(r.available != null ? { available: r.available } : {}),
        ...(r.anonymizedUser ? { userId: Number(r.anonymizedUser._id), userName: r.anonymizedUser.name ?? undefined } : {}),
        ...(r.anonymousId ? { anonymousId: r.anonymousId } : {}),
      }));
    },

    /** Whether the rubric can be filled in by the student (GraphQL only; the assessing itself happens in Canvas). */
    getRubricSelfAssessment: async (assignmentId: number): Promise<RubricSelfAssessment> => {
      const data = await client.graphql<{ assignment: { rubricSelfAssessmentEnabled?: boolean | null; canUpdateRubricSelfAssessment?: boolean | null } | null }>(
        RUBRIC_SELF_ASSESSMENT,
        { id: String(assignmentId) },
      );
      return { enabled: !!data.assignment?.rubricSelfAssessmentEnabled, canUpdate: !!data.assignment?.canUpdateRubricSelfAssessment };
    },

    /**
     * Upload one file to attach to a comment on the student's submission (all three steps); pass the ids to
     * postSubmissionComment. QUIRK: like the comment itself, this takes the real user id.
     */
    uploadSubmissionCommentFile: (courseId: number, assignmentId: number, userId: number, file: File) =>
      client.uploadFile(`/courses/${courseId}/assignments/${assignmentId}/submissions/${userId}/comments/files`, file),

    // --- end of gaps/assignments -----------------------------------------------------------------------------------

    // TODO(calendar): GET /calendar_events?start_date=&end_date=&context_codes[]=
    // --- Calendar and dashboard (calendar-dashboard): calendar events, planner, activity, account announcements ------

    /**
     * Calendar events (not assignments) between two dates for these contexts ("course_1", "user_42"…).
     * QUIRK: Canvas takes at most 10 context_codes per request, so the codes are asked in groups of 10.
     * A group Canvas refuses (a course that hides its calendar) is left out rather than failing the rest.
     */
    getCalendarEvents: async (contextCodes: string[], startDate: string, endDate: string): Promise<CalendarEvent[]> => {
      const groups: string[][] = [];
      for (let i = 0; i < contextCodes.length; i += CONTEXT_CODES_MAX) groups.push(contextCodes.slice(i, i + CONTEXT_CODES_MAX));
      const lists = await Promise.all(
        groups.map((codes) =>
          orEmpty(client.getAll<CalendarEvent>('/calendar_events', { type: 'event', start_date: startDate, end_date: endDate, context_codes: codes })),
        ),
      );
      const seen = new Set<number>();
      return lists.flat().filter((e) => e.workflow_state !== 'deleted' && !seen.has(e.id) && !!seen.add(e.id));
    },

    /** Personal events, in the student's own calendar (`user_<id>`). */
    createPersonalEvent: (userId: number, event: PersonalEventInput) =>
      client.send<CalendarEvent>('POST', '/calendar_events', { calendar_event: { context_code: `user_${userId}`, ...event } }),
    updatePersonalEvent: (eventId: number, event: PersonalEventInput) => client.send<CalendarEvent>('PUT', `/calendar_events/${eventId}`, { calendar_event: event }),
    /** Deletes a personal event, or cancels the student's own scheduler booking (the booking is an event of its own). */
    deleteCalendarEvent: (eventId: number) => client.send<CalendarEvent>('DELETE', `/calendar_events/${eventId}`),

    /** The profile with the calendar feed address (`calendar.ics`), which works without a login: show it only on request. */
    getCalendarFeed: async (): Promise<string | null> => (await client.get<ProfileWithFeed>('/users/self/profile')).calendar?.ics ?? null,

    /** Scheduler sign-up sheets the student can book, with their slots and the student's bookings; null when refused. */
    getAppointmentGroups: () =>
      orNull(client.getAll<AppointmentGroup>('/appointment_groups', { scope: 'reservable', include: ['appointments', 'child_events', 'reserved_times'] })),
    /** Book a slot (a calendar event of an appointment group). */
    reserveSlot: (slotId: number) => client.send<CalendarEvent>('POST', `/calendar_events/${slotId}/reservations`, {}),

    /** The To Do (planner items: assignments, quizzes, discussions, pages, notes…) between two dates; null when refused. */
    getPlannerItems: (startDate: string, endDate: string) => orNull(client.getAll<PlannerItem>('/planner/items', { start_date: startDate, end_date: endDate })),
    getPlannerNotes: (startDate: string, endDate: string) => orNull(client.getAll<PlannerNote>('/planner_notes', { start_date: startDate, end_date: endDate })),
    createPlannerNote: (note: NewPlannerNote) => client.send<PlannerNote>('POST', '/planner_notes', note),
    deletePlannerNote: (noteId: number) => client.send<PlannerNote>('DELETE', `/planner_notes/${noteId}`),
    /** Tick or untick a To Do item: updates its planner override, or makes one. */
    setPlannerDone: (item: Pick<PlannerItem, 'plannable_type' | 'plannable_id' | 'planner_override'>, done: boolean) =>
      item.planner_override
        ? client.send('PUT', `/planner/overrides/${item.planner_override.id}`, { marked_complete: done })
        : client.send('POST', '/planner/overrides', { plannable_type: item.plannable_type, plannable_id: item.plannable_id, marked_complete: done }),

    /** The student's recent activity across courses, newest first; null when refused. */
    getActivityStream: (count = 15) => orNull(client.get<ActivityItem[]>('/users/self/activity_stream', { per_page: count })),
    getActivitySummary: () => orNull(client.get<ActivitySummary[]>('/users/self/activity_stream/summary')),

    /** School-wide announcements shown to this student now (dismissed ones excluded); [] when refused. */
    getAccountNotifications: () => orEmpty(client.getAll<AccountNotification>('/accounts/self/account_notifications')),
    /** Dismiss one for this student only. */
    dismissAccountNotification: (id: number) => client.send('DELETE', `/accounts/self/account_notifications/${id}`),

    // --- end calendar-dashboard ---------------------------------------------------------------------------------
    // TODO(folders): GET /courses/:id/folders for a folder-tree view of files
    // TODO(inbox): GET /conversations
  };
  return api;
}

export type CanvasApi = ReturnType<typeof createCanvasApi>;

// --- account-search ---

/** See getCanvasAccount. */
export function toCanvasAccount(
  profile: UserProfile & { bio?: string | null },
  user: { pronouns?: string | null; avatar_url?: string; permissions?: { can_update_name?: boolean; can_update_avatar?: boolean } },
): CanvasAccount {
  return {
    id: profile.id,
    name: profile.name,
    short_name: profile.short_name,
    bio: profile.bio ?? null,
    avatar_url: user.avatar_url ?? profile.avatar_url,
    pronouns: user.pronouns ?? null,
    pronounsEnabled: 'pronouns' in user,
    canUpdateName: user.permissions?.can_update_name === true,
    canUpdateAvatar: user.permissions?.can_update_avatar === true,
  };
}
