// One-liner hooks per resource. Adding a feature = adding a function here
// (plus the endpoint in api/canvas/). Keys must include every fetcher input.
import { useCallback, useEffect, useMemo } from 'react';
import { useApi, useAuth } from '../context/AuthContext';
import { pinnedIds } from '../extension/extensionApi';
import { orderCourses, useCourseFilter } from '../context/CourseFilterContext';
import { useQueryStore, type QueryStore } from '../context/DataContext';
import { useCourseStyles } from '../context/CourseStyleContext';
import { DEFAULT_COURSE_ICON, type CourseIconKey } from '../lib/courseIcons';
import { buildCourseColors, NEUTRAL_COURSE_COLOR } from '../lib/courseColor';
import type { Course, DiscussionTopic, MailScope, TopicContext, CourseState, Reviewee, Submission } from '../api/types';
import { contextKey } from '../lib/discussions';
import { readQuizResult } from '../lib/quizResults';
import { isNew, markSeen, useSeen, useSeenAll } from '../lib/seen';
import { useIsNewPost, useUnreadFeedback, useUnreadReplies } from './useReadState';
import { startFeedbackRecord } from '../lib/feedback';
import { useCourseKinds, type CommunityNews } from '../lib/communities';
import { useQuery } from './useQuery';
import { htmlText } from '../lib/html';
import { searchCourseContent, smartSearchResult, type CourseSearchResult } from '../lib/courseSearch';

/** A course under the nickname chosen in Settings (if any), with Canvas's name kept as `original_name`. */
function withNickname(c: Course, nickname: string | undefined): Course {
  return nickname ? { ...c, name: nickname, original_name: c.original_name ?? c.name } : c;
}

/**
 * Every course, under the user's nicknames. Use useVisibleCourses() in views.
 * With a token, each course in the list is the same record as getCourse's (same `include[]`), so it also fills that
 * course's entry: a course page opens with its header at once, and its own requests go out without waiting for it.
 */
export function useCourses() {
  const api = useApi();
  const store = useQueryStore();
  const { source } = useAuth();
  const result = useQuery('courses', async () => {
    const courses = await api.getCourses();
    // Extension mode builds the list from other captures than a course's own page, so it is not the same record there.
    if (source === 'token') for (const c of courses) store.prime(`course:${c.id}`, c);
    return courses;
  });
  const { styles } = useCourseStyles();
  const data = useMemo(() => result.data?.map((c) => withNickname(c, styles[c.id]?.nickname)), [result.data, styles]);
  return { ...result, data };
}

/** Courses limited to the user's selection, in the user's order (Settings page). Use this in views; useCourses() is the full list. */
export function useVisibleCourses() {
  const result = useCourses();
  const { isVisible, selected, order } = useCourseFilter();
  const { source, snapshot } = useAuth();
  // With the extension and no choice made in Settings yet, show the courses that were captured (the pinned ones),
  // not every course Canvas lists, most of which would be empty.
  const captured = useMemo(
    () => (source === 'extension' && snapshot && selected === null ? pinnedIds(snapshot) : null),
    [source, snapshot, selected],
  );
  const data = useMemo(
    () => (result.data ? orderCourses(result.data.filter((c) => isVisible(c.id) && (!captured || captured.has(c.id))), order) : undefined),
    [result.data, isVisible, captured, order],
  );
  return { ...result, data };
}

/**
 * The school's communities (library, student life, the degree-wide space…): what the student is enrolled in besides
 * their course list, minus what looks like a class (lib/communities.ts looksLikeClass, or the student's correction).
 * `otherClasses`: those classes, say next semester's, not in the course list yet. Both sorted by name.
 */
export function useCommunities() {
  const all = useCourses();
  const { data: visible } = useVisibleCourses();
  const { isClass } = useCourseKinds();
  const split = useMemo(() => {
    if (!all.data || !visible) return undefined;
    const mine = new Set(visible.map((c) => c.id));
    const rest = all.data.filter((c) => !mine.has(c.id)).sort((a, b) => (a.name ?? '').localeCompare(b.name ?? ''));
    return { communities: rest.filter((c) => !isClass(c)), otherClasses: rest.filter((c) => isClass(c)) };
  }, [all.data, visible, isClass]);
  return { ...all, data: split?.communities, otherClasses: split?.otherClasses };
}

/** Posts older than this are not "new" the first time a community is seen, even if Canvas still has them unread. */
const COMMUNITY_BACKLOG_MS = 14 * 24 * 3600_000;

/**
 * Every community's announcements, for the feed and the sidebar count. Each goes through its own entry (the one
 * useAnnouncements reads), so the community's own page shares it. One that cannot be loaded (not synced yet, or hidden
 * by the school) comes back with `posts: null` instead of failing the rest.
 *
 * The first time a community's posts load, what is there becomes the starting point of the record kept here:
 * communities pile up posts nobody opens in Canvas, so for the extension only Canvas-unread ones from the last two weeks
 * stay new. With a token Canvas decides (hooks/useReadState.ts): every post it has unread is new, until the feed is
 * opened, which marks them read in Canvas.
 */
export function useCommunityNews(courseIds: number[]) {
  const api = useApi();
  const store = useQueryStore();
  const result = useQuery(`communityNews:${courseIds.join(',')}`, () =>
    Promise.all(
      courseIds.map(async (courseId): Promise<CommunityNews> => {
        try {
          return { courseId, posts: await store.ensure(`announcements:${courseId}`, () => api.getAnnouncements(courseId)) };
        } catch {
          return { courseId, posts: null };
        }
      }),
    ),
  );
  const seenOf = useSeenAll();
  useEffect(() => {
    const cutoff = Date.now() - COMMUNITY_BACKLOG_MS;
    for (const { courseId, posts } of result.data ?? []) {
      if (!posts || seenOf(courseId, 'announcements')) continue;
      const old = posts.filter((p) => p.read_state !== 'unread' || !(Date.parse(p.posted_at ?? '') >= cutoff));
      markSeen(courseId, 'announcements', old.map((p) => p.id));
    }
  }, [result.data, seenOf]);
  return result;
}

/** `colorOf(courseId)`: that course's unique color (see lib/courseColor.ts) unless the user picked one in Settings. Based on the full course list, so Settings filters don't shift colors. */
export function useCourseColors(): (courseId: number) => string {
  const { data } = useCourses();
  const { styles } = useCourseStyles();
  const colors = useMemo(() => buildCourseColors((data ?? []).map((c) => c.id)), [data]);
  return useCallback((courseId) => styles[courseId]?.color ?? colors.get(courseId) ?? NEUTRAL_COURSE_COLOR, [styles, colors]);
}

/** `iconOf(courseId)`: the icon the user picked for that course (a book by default). */
export function useCourseIcons(): (courseId: number) => CourseIconKey {
  const { styles } = useCourseStyles();
  return useCallback((courseId) => styles[courseId]?.icon ?? DEFAULT_COURSE_ICON, [styles]);
}

export function useCourse(courseId: number) {
  const api = useApi();
  const result = useQuery(`course:${courseId}`, () => api.getCourse(courseId));
  const nickname = useCourseStyles().styles[courseId]?.nickname;
  const data = useMemo(() => (result.data ? withNickname(result.data, nickname) : undefined), [result.data, nickname]);
  return { ...result, data };
}

export function useAssignments(courseId: number) {
  const api = useApi();
  return useQuery(`assignments:${courseId}`, () => api.getAssignments(courseId));
}

/** The student's group for a group assignment (them included). Token mode only; `enabled: false` asks nothing. */
export function useAssignmentTeammates(courseId: number, assignmentId: number, enabled: boolean) {
  const api = useApi();
  const { source, user } = useAuth();
  const ask = enabled && source === 'token' && !!user;
  return useQuery(ask ? `teammates:${courseId}:${assignmentId}` : 'teammates:none', async () => (ask ? api.getAssignmentTeammates(courseId, assignmentId, Number(user!.id)) : []));
}

/** The files the student handed in to a course's assignments (its Files tab). Token mode only: none otherwise. */
export function useSubmittedFiles(courseId: number) {
  const api = useApi();
  const { source } = useAuth();
  const ask = source === 'token';
  return useQuery(ask ? `submittedFiles:${courseId}` : 'submittedFiles:none', async () => (ask ? api.getSubmittedFiles(courseId) : []));
}

/**
 * Assignments across several courses at once (one request per course, in parallel). Each course goes through its own
 * entry, the one useAssignments reads, so the course screens and the cross-course ones share one copy.
 */
export function useAllAssignments(courseIds: number[]) {
  const api = useApi();
  const store = useQueryStore();
  return useQuery(`assignments:all:${courseIds.join(',')}`, async () =>
    (await Promise.all(courseIds.map((id) => store.ensure(`assignments:${id}`, () => api.getAssignments(id))))).flat(),
  );
}

export function useAssignment(courseId: number, assignmentId: number) {
  const api = useApi();
  return useQuery(`assignment:${courseId}:${assignmentId}`, () => api.getAssignment(courseId, assignmentId));
}

export function useMySubmission(courseId: number, assignmentId: number) {
  const api = useApi();
  return useQuery(`submission:${courseId}:${assignmentId}`, () => api.getMySubmission(courseId, assignmentId));
}

export function useModules(courseId: number) {
  const api = useApi();
  return useQuery(`modules:${courseId}`, () => api.getModules(courseId));
}

/** One unit's mastery paths, by item id (token mode; asked only while the unit is open and has graded items). */
export function useMasteryPaths(courseId: number, moduleId: number, enabled: boolean) {
  const api = useApi();
  const { source } = useAuth();
  const ask = enabled && source === 'token';
  return useQuery(ask ? `masteryPaths:${courseId}:${moduleId}` : 'masteryPaths:none', async () => (ask ? api.getMasteryPaths(courseId, moduleId) : {}));
}

export function useModuleItems(courseId: number, moduleId: number) {
  const api = useApi();
  return useQuery(`moduleItems:${courseId}:${moduleId}`, () => api.getModuleItems(courseId, moduleId));
}

export function usePage(courseId: number, pageUrl: string) {
  const api = useApi();
  return useQuery(`page:${courseId}:${pageUrl}`, () => api.getPage(courseId, pageUrl));
}

/** A page's saved versions (token mode, only once its history is opened). */
export function usePageRevisions(context: string, slug: string, enabled: boolean) {
  const api = useApi();
  const { source } = useAuth();
  const ask = enabled && source === 'token';
  return useQuery(ask ? `pageRevisions:${context}:${slug}` : 'pageRevisions:none', async () => (ask ? api.getPageRevisions(context, slug) : []));
}

/** One saved version of a page, with its body (null: none picked). */
export function usePageRevision(context: string, slug: string, revisionId: number | null) {
  const api = useApi();
  return useQuery(revisionId != null ? `pageRevision:${context}:${slug}:${revisionId}` : 'pageRevision:none', async () =>
    revisionId != null ? api.getPageRevision(context, slug, revisionId) : null,
  );
}

export function usePages(courseId: number) {
  const api = useApi();
  const store = useQueryStore();
  return useQuery(`pages:${courseId}`, async () => {
    // Discovery reads the modules list: share useModules' copy (same key and fetcher) instead of fetching it twice.
    const pages = await api.getPages(courseId, () => store.ensure(`modules:${courseId}`, () => api.getModules(courseId)));
    // These carry their bodies, so module rows that look a page up (usePage) don't fetch it again.
    for (const p of pages) if (p.url) store.prime(`page:${courseId}:${p.url}`, p);
    return pages;
  });
}

export function useCourseFiles(courseId: number) {
  const api = useApi();
  return useQuery(`files:${courseId}`, () => api.getCourseFiles(courseId));
}

export function useAnnouncements(courseId: number) {
  const api = useApi();
  return useQuery(`announcements:${courseId}`, () => api.getAnnouncements(courseId));
}

export function useDiscussions(courseId: number) {
  const api = useApi();
  return useQuery(`discussions:${courseId}`, () => api.getDiscussions(courseId));
}

/**
 * The replies to one announcement or discussion (token mode only). Kept per last reply: when the course's list says there
 * is a newer one, they are read again instead of showing the older copy.
 */
export function useTopicReplies(context: TopicContext, topic: Pick<DiscussionTopic, 'id' | 'last_reply_at' | 'anonymous_state'>) {
  const api = useApi();
  const anonymous = !!topic.anonymous_state;
  return useQuery(`topicReplies:${contextKey(context)}:${topic.id}:${topic.last_reply_at ?? ''}${anonymous ? ':anonymous' : ''}`, () => api.getTopicReplies(context, topic.id, { anonymous }));
}

// --- discussions: one topic on its own, starting one, checkpoints ---

/**
 * One topic on its own (a group's discussion page: there is no course list to find it in; a course's topic opened
 * before its course's list is in). Key `discussionTopic:<context>:<id>`. `enabled: false` asks for nothing (data null).
 */
export function useDiscussionTopic(context: TopicContext, topicId: number, enabled = true) {
  const api = useApi();
  return useQuery(enabled ? `discussionTopic:${contextKey(context)}:${topicId}` : 'discussionTopic:none', async () =>
    enabled ? api.getDiscussionTopic(context, topicId) : null,
  );
}

/** Whether the student may start a discussion here (token mode; an error, as in extension mode, means no). */
export function useCanStartDiscussion(context: TopicContext) {
  const api = useApi();
  return useQuery(`canStartDiscussion:${contextKey(context)}`, () => api.canStartDiscussion(context)).data === true;
}

/** A graded discussion's checkpoints ([] when none). Only asked when the topic is graded and in a course. */
export function useDiscussionCheckpoints(courseId: number, assignmentId: number) {
  const api = useApi();
  return useQuery(`checkpoints:${courseId}:${assignmentId}`, () => api.getDiscussionCheckpoints(courseId, assignmentId));
}

/**
 * How many announcements, assignments and pieces of feedback in a course are new to the student, for the dots on the
 * course tabs.
 * Announcements: Canvas's read state with a token (hooks/useReadState.ts), else lib/seen.ts. Assignments: lib/seen.ts
 * (Canvas has no read state for them). The first time a course's list loads, what is there becomes the starting point
 * of the record kept here (an announcement Canvas says is unread stays new). Feedback: see useUnreadFeedback.
 */
export function useNewInCourse(courseId: number) {
  const announcements = useAnnouncements(courseId);
  const assignments = useAssignments(courseId);
  const seenAnnouncements = useSeen(courseId, 'announcements');
  const seenAssignments = useSeen(courseId, 'assignments');
  const isNewPost = useIsNewPost();
  const unreadReplies = useUnreadReplies();
  const courseIds = useMemo(() => [courseId], [courseId]);
  const unreadFeedback = useUnreadFeedback(useAuth().user?.id, courseIds);
  useEffect(() => startFeedbackRecord(courseIds), [courseIds]);
  useEffect(() => {
    if (announcements.data && !seenAnnouncements) markSeen(courseId, 'announcements', announcements.data.filter((a) => a.read_state !== 'unread').map((a) => a.id));
  }, [courseId, announcements.data, seenAnnouncements]);
  useEffect(() => {
    if (assignments.data && !seenAssignments) markSeen(courseId, 'assignments', assignments.data.map((a) => a.id));
  }, [courseId, assignments.data, seenAssignments]);
  return {
    /** New posts, and older ones with replies not read yet. */
    announcements: (announcements.data ?? []).filter((a) => isNewPost(courseId, a) || unreadReplies(courseId, a) > 0).length,
    assignments: (assignments.data ?? []).filter((a) => isNew({ id: a.id, date: a.created_at }, seenAssignments)).length,
    /** Assignments with feedback not looked at yet (shown on the Grades tab). */
    feedback: (assignments.data ?? []).filter(unreadFeedback).length,
  };
}

/** The gradebook: every assignment, or with `gradingPeriodId` only that grading period's (grades area). */
export function useAssignmentGroups(courseId: number, gradingPeriodId?: number | null) {
  const api = useApi();
  const period = gradingPeriodId ?? undefined;
  return useQuery(period == null ? `assignmentGroups:${courseId}` : `assignmentGroups:${courseId}:period:${period}`, () => api.getAssignmentGroups(courseId, period));
}

// --- Grades area: grading periods ---

/** The course's grading periods; `skip` (Canvas said the course has none) asks nothing and gives []. */
export function useGradingPeriods(courseId: number, skip = false) {
  const api = useApi();
  return useQuery(skip ? `gradingPeriods:none` : `gradingPeriods:${courseId}`, () => (skip ? Promise.resolve([]) : api.getGradingPeriods(courseId)));
}

/** Canvas's own grade for one grading period (null period: nothing asked). */
export function usePeriodGrades(courseId: number, gradingPeriodId: number | null) {
  const api = useApi();
  return useQuery(gradingPeriodId == null ? 'periodGrades:none' : `periodGrades:${courseId}:${gradingPeriodId}`, () =>
    gradingPeriodId == null ? Promise.resolve(null) : api.getPeriodGrades(courseId, gradingPeriodId),
  );
}

// --- Grades area: letter grading schemes ---

/**
 * The course's letter grading scheme, when it names one (`grading_standard_id`); null when it names none, or Canvas
 * refuses it (and always in extension mode). Use `schemeFor` (lib/letterGrades.ts) for the letters to go by.
 */
export function useGradingStandard(courseId: number, standardId: number | null | undefined, enabled = true) {
  const api = useApi();
  const { source } = useAuth();
  const ask = enabled && standardId != null && source === 'token';
  return useQuery(ask ? `gradingStandard:${courseId}:${standardId}` : 'gradingStandard:none', () =>
    ask ? api.getGradingStandard(courseId, standardId!) : Promise.resolve(null),
  );
}

// --- Inbox -------------------------------------------------------------------------------------------------------

/**
 * A folder's cache key. The inbox and the sent folder unfiltered keep their old keys; every other list (messages area:
 * unread, starred, archived, and any filtered list) is `conversations:<scope>|<filter>`, apart from the badge's
 * `conversations:unread`. All start with `conversations:`, which is what Messages reloads after a change.
 */
export const conversationsKey = (scope: MailScope, filter: readonly string[] = []) =>
  (scope === 'inbox' || scope === 'sent') && !filter.length ? `conversations:${scope}` : `conversations:${scope}|${filter.join(',')}`;

/** How many pages of each folder Messages has asked for (one, until older conversations are loaded), per store. */
const mailPages = new WeakMap<QueryStore, Map<string, number>>();
const pagesOf = (store: QueryStore, key: string) => mailPages.get(store)?.get(key) ?? 1;

/**
 * A folder, its first page of 50 until older conversations are asked for (`useLoadOlderConversations`); the list is
 * marked `more` (isCut) while Canvas has older ones. A reload reads as many pages as are shown.
 */
export function useConversations(scope: MailScope, filter: readonly string[] = [], enabled = true) {
  const api = useApi();
  const store = useQueryStore();
  const key = conversationsKey(scope, filter);
  // Disabled (a folder that is not shown): one shared empty key, no request.
  return useQuery(enabled ? key : 'conversations-off', async () => (enabled ? api.getConversations(scope, filter, pagesOf(store, key)) : []));
}

/** One more page of each of these folders (keys from conversationsKey); what is shown stays until it arrives. */
export function useLoadOlderConversations() {
  const store = useQueryStore();
  return useCallback(
    (keys: readonly string[]) => {
      let pages = mailPages.get(store);
      if (!pages) mailPages.set(store, (pages = new Map()));
      for (const key of keys) pages.set(key, pagesOf(store, key) + 1);
      store.refreshMatching((key) => keys.includes(key));
    },
    [store],
  );
}

export function useConversation(id: number) {
  const api = useApi();
  return useQuery(`conversation:${id}`, () => api.getConversation(id));
}

export function useUnreadCount() {
  const api = useApi();
  return useQuery('conversations:unread', api.getUnreadCount);
}

/** Everyone in a course, for its People tab (teachers first). */
export function useCoursePeople(courseId: number, everyone = false) {
  const api = useApi();
  return useQuery(`people:${courseId}${everyone ? ':everyone' : ''}`, () => api.getCoursePeople(courseId, everyone));
}

/** Canvas's own search of a course's students (token mode; the People tab once its list was cut short). */
export function useCoursePeopleSearch(courseId: number, term: string, enabled = true) {
  const api = useApi();
  const q = term.trim().toLowerCase();
  const on = enabled && q.length >= 2;
  return useQuery(on ? `people-search:${courseId}:${q}` : 'people-search:none', async () => (on ? api.searchCoursePeople(courseId, q) : null));
}

/** The course's Canvas menu (token mode; in extension mode it fails, and screens show what they did before). */
export function useCourseTabs(courseId: number) {
  const api = useApi();
  return useQuery(`tabs:${courseId}`, () => api.getCourseTabs(courseId));
}

// --- Course tabs (syllabus, outcomes, conferences, collaborations) ---

/** The course with its syllabus HTML. `enabled` false keeps it from loading (the tab bar asks only when it must). */
export function useCourseSyllabus(courseId: number, enabled = true) {
  const api = useApi();
  return useQuery(enabled ? `syllabus:${courseId}` : 'syllabus:none', async () => (enabled ? api.getCourseSyllabus(courseId) : null));
}

/** The student's past results on one outcome, once asked for (`enabled`); null when Canvas refuses them (token mode). */
export function useOutcomeHistory(courseId: number, userId: number | undefined, outcomeId: number, enabled: boolean) {
  const api = useApi();
  const on = enabled && userId !== undefined;
  return useQuery(on ? `outcomeHistory:${courseId}:${userId}:${outcomeId}` : 'outcomeHistory:none', async () => (on ? api.getOutcomeHistory(courseId, userId, outcomeId) : null));
}

/** The student's outcome results; null when Canvas refuses them (token mode). */
export function useOutcomeResults(courseId: number, userId: number | undefined, enabled = true) {
  const api = useApi();
  const on = enabled && userId !== undefined;
  return useQuery(on ? `outcomes:${courseId}:${userId}` : 'outcomes:none', async () => (on ? api.getOutcomeResults(courseId, userId) : null));
}

/** The course's classic quizzes, practice quizzes and surveys included; null when Canvas refuses them or without a token. */
export function useCourseQuizzes(courseId: number) {
  const api = useApi();
  const { source } = useAuth();
  const token = source === 'token';
  return useQuery(token ? `courseQuizzes:${courseId}` : 'courseQuizzes:none', async () => (token ? api.getCourseQuizzes(courseId) : null));
}

/** The course's web conferences; null when Canvas refuses them (token mode). */
export function useConferences(courseId: number, enabled = true) {
  const api = useApi();
  return useQuery(enabled ? `conferences:${courseId}` : 'conferences:none', async () => (enabled ? api.getConferences(courseId) : null));
}

/** The course's collaborations; null when Canvas refuses them (token mode). */
export function useCollaborations(courseId: number, enabled = true) {
  const api = useApi();
  return useQuery(enabled ? `collaborations:${courseId}` : 'collaborations:none', async () => (enabled ? api.getCollaborations(courseId) : null));
}
// --- end course tabs ---

/** A course's teachers and TAs (token mode; New message). */
export function useCourseStaff(courseId: number | null, enabled = true) {
  const api = useApi();
  const on = enabled && courseId !== null;
  return useQuery(on ? `staff:${courseId}` : 'staff:none', async () => (on ? api.getCourseStaff(courseId) : []));
}

/** Some of a course's students: a name search, given ids, or the first by name (token mode; New message). */
export function useClassmates(courseId: number | null, q: { term?: string; userIds?: number[] }, enabled = true) {
  const api = useApi();
  const key = q.userIds ? `ids=${q.userIds.join(',')}` : `term=${(q.term ?? '').trim().toLowerCase()}`;
  const on = enabled && courseId !== null;
  return useQuery(on ? `classmates:${courseId}:${key}` : 'classmates:none', async () => (on ? api.findClassmates(courseId, q) : []));
}

/** Teachers, TAs and classmates of a course: who the student can message about it. */
export function useCourseRecipients(courseId: number | null) {
  const api = useApi();
  return useQuery(`recipients:${courseId ?? 'none'}`, async () => (courseId ? api.getCourseRecipients(courseId) : []));
}

// ── modules-links: module progress and the item sequence ──

/** Reloads a course's modules (after marking an item done or viewed), with useModules' own key and fetcher. */
export function useRefreshModules(courseId: number) {
  const api = useApi();
  const store = useQueryStore();
  return useCallback(() => store.load(`modules:${courseId}`, () => api.getModules(courseId), true), [store, api, courseId]);
}

/**
 * Where an item sits in the course's modules (prev / next), with a token only: the extension cannot ask. `assetType`
 * `ModuleItem` asks for one module item by its id (the row it was opened from).
 */
export function useModuleItemSequence(courseId: number, assetType: 'Assignment' | 'Discussion' | 'Page' | 'Quiz' | 'ModuleItem', assetId: number | string | null) {
  const api = useApi();
  const on = useAuth().source === 'token' && assetId !== null && assetId !== '';
  return useQuery(on ? `moduleSequence:${courseId}:${assetType}:${assetId}` : 'moduleSequence:none', async () =>
    on ? api.getModuleItemSequence(courseId, assetType, assetId) : { items: [] },
  );
}

// --- Calendar and dashboard (calendar-dashboard). Token mode only: in extension mode these answer empty. -----------

/** Canvas calendar events between two "YYYY-MM-DD" dates for these contexts ("course_1", "user_42"). */
export function useCalendarEvents(contextCodes: string[], startDate: string, endDate: string) {
  const api = useApi();
  const token = useAuth().source === 'token';
  return useQuery(`calendarEvents:${contextCodes.join(',')}:${startDate}:${endDate}`, async () =>
    token && contextCodes.length ? api.getCalendarEvents(contextCodes, startDate, endDate) : [],
  );
}

/** Events with no date, for the calendar's Undated list. Token mode only: [] otherwise. */
export function useUndatedEvents(contextCodes: string[]) {
  const api = useApi();
  const token = useAuth().source === 'token';
  return useQuery(`undatedEvents:${contextCodes.join(',')}`, async () => (token && contextCodes.length ? api.getUndatedEvents(contextCodes) : []));
}

/** Scheduler sign-up sheets the student can book (null: the school does not offer them to this student). */
export function useAppointmentGroups() {
  const api = useApi();
  const token = useAuth().source === 'token';
  return useQuery('appointmentGroups', async () => (token ? api.getAppointmentGroups() : null));
}

/** The To Do between two dates (null: no planner at this school, or extension mode). */
export function usePlannerItems(startDate: string, endDate: string) {
  const api = useApi();
  const token = useAuth().source === 'token';
  return useQuery(`plannerItems:${startDate}:${endDate}`, async () => (token ? api.getPlannerItems(startDate, endDate) : null));
}

/** The student's own To Do notes between two dates. */
/** Past-due work not handed in, every course (the To do card). Token mode only: [] otherwise. */
export function useMissingSubmissions() {
  const api = useApi();
  const { source } = useAuth();
  const ask = source === 'token';
  return useQuery(ask ? 'missingSubmissions' : 'missingSubmissions:none', async () => (ask ? api.getMissingSubmissions() : []));
}

export function usePlannerNotes(startDate: string, endDate: string) {
  const api = useApi();
  const token = useAuth().source === 'token';
  return useQuery(`plannerNotes:${startDate}:${endDate}`, async () => (token ? api.getPlannerNotes(startDate, endDate) : null));
}

/** Recent activity and its counts per kind (null when refused or in extension mode). */
export function useActivity() {
  const api = useApi();
  const token = useAuth().source === 'token';
  const stream = useQuery('activity', async () => (token ? api.getActivityStream() : null));
  const summary = useQuery('activity:summary', async () => (token ? api.getActivitySummary() : null));
  return { stream, summary };
}

/** School-wide announcements for this student. */
export function useAccountNotifications() {
  const api = useApi();
  const token = useAuth().source === 'token';
  return useQuery('accountNotifications', async () => (token ? api.getAccountNotifications() : []));
}


// --- account-search: Canvas profile, notification preferences, ePortfolios, course search (token mode) ---

/** The student's Canvas profile and what the school lets them change (Settings → Canvas account). */
export function useCanvasAccount() {
  const api = useApi();
  return useQuery('canvasAccount', () => api.getCanvasAccount());
}

/** The pictures Canvas offers as the student's avatar; loaded only once the picker is opened. */
export function useAvatarOptions(enabled: boolean) {
  const api = useApi();
  return useQuery(enabled ? 'avatars' : 'avatars:none', async () => (enabled ? api.getAvatarOptions() : []));
}

/** The student's email addresses in Canvas, for Settings → Notifications. */
export function useEmailChannels() {
  const api = useApi();
  return useQuery('emailChannels', () => api.getEmailChannels());
}

/** Every notification preference of one email address (null: none chosen yet). */
export function useNotificationPreferences(channelId: number | null) {
  const api = useApi();
  return useQuery(`notificationPrefs:${channelId ?? 'none'}`, async () => (channelId === null ? [] : api.getNotificationPreferences(channelId)));
}

/** Whether each course may send the student notifications (token mode; `{}` otherwise). Key `courseNotifications`. */
export function useCourseNotifications() {
  const api = useApi();
  const { source } = useAuth();
  const ask = source === 'token';
  return useQuery(ask ? 'courseNotifications' : 'courseNotifications:none', async (): Promise<Record<number, boolean>> => (ask ? api.getCourseNotifications() : {}));
}

/** The student's ePortfolios (null when the school has them off); Settings → More in Canvas links to Canvas's list. */
export function useEPortfolios() {
  const api = useApi();
  return useQuery('eportfolios', () => api.getEPortfolios());
}

/** The school's Help menu from Canvas (token mode; null when Canvas keeps it to its own pages, and elsewhere). */
export function useHelpLinks() {
  const api = useApi();
  const ask = useAuth().source === 'token';
  return useQuery(ask ? 'helpLinks' : 'helpLinks:none', async () => (ask ? api.getHelpLinks() : null));
}

/** What the student opened in Canvas lately (Settings → Canvas account). Token mode only. */
export function useCanvasHistory() {
  const api = useApi();
  return useQuery('history', () => api.getHistory());
}

/** What the course search panel found, and how: Canvas Smart Search, or Courseline's own word search. */
export interface CourseSearchOutcome {
  via: 'smart' | 'local';
  results: CourseSearchResult[];
}

/**
 * Searches one course for `query` (empty: nothing is fetched). Canvas Smart Search first; when it fails (off at the
 * school, extension edition) or finds nothing, the word search (lib/courseSearch) over the syllabus, pages, assignments,
 * announcements, discussions and file names, read through the same cache entries the course tabs use.
 */
export function useCourseSearch(courseId: number, query: string) {
  const api = useApi();
  const { baseUrl } = useAuth();
  const store = useQueryStore();
  const q = query.trim();
  return useQuery<CourseSearchOutcome | null>(q ? `courseSearch:${courseId}:${q}` : 'courseSearch:none', async () => {
    if (!q) return null;
    try {
      const smart = (await api.smartSearch(courseId, q)).map((r) => smartSearchResult(r, courseId, baseUrl, htmlText)).filter((r): r is CourseSearchResult => r !== null);
      if (smart.length) return { via: 'smart', results: smart };
    } catch {
      // Smart Search is a beta feature most schools leave off: search locally instead.
    }
    const quiet = <T,>(p: Promise<T>) => p.catch(() => null);
    const [syllabus, pages, assignments, announcements, discussions, files] = await Promise.all([
      quiet(store.ensure(`syllabus:${courseId}`, () => api.getCourseSyllabus(courseId))),
      quiet(store.ensure(`pages:${courseId}`, () => api.getPages(courseId, () => store.ensure(`modules:${courseId}`, () => api.getModules(courseId))))),
      quiet(store.ensure(`assignments:${courseId}`, () => api.getAssignments(courseId))),
      quiet(store.ensure(`announcements:${courseId}`, () => api.getAnnouncements(courseId))),
      quiet(store.ensure(`discussions:${courseId}`, () => api.getDiscussions(courseId))),
      quiet(store.ensure(`files:${courseId}`, () => api.getCourseFiles(courseId))),
    ]);
    const content = { syllabus: syllabus?.syllabus_body, pages, assignments, announcements, discussions, files };
    return { via: 'local', results: searchCourseContent(courseId, q, content, htmlText) };
  });
}

// --- Courses and groups (past and future courses, favorites, student groups, personal files) -------------------------

/** The student's groups, each with Canvas's menu for it (token mode). */
/** The student's groups. `enabled: false` (the sidebar with Groups switched off) asks nothing. */
export function useMyGroups(enabled = true) {
  const api = useApi();
  return useQuery(enabled ? 'groups' : 'groups:off', async () => (enabled ? api.getMyGroups() : []));
}

export function useGroup(groupId: number) {
  const api = useApi();
  return useQuery(`group:${groupId}`, () => api.getGroup(groupId));
}

/** The parts of a group's page; each null when the group does not show it. `enabled: false` (not in the group's menu) skips the request. */
function useGroupPart<T>(part: string, groupId: number, enabled: boolean, load: () => Promise<T | null>) {
  return useQuery(enabled ? `group${part}:${groupId}` : 'groupPart:none', async () => (enabled ? load() : null));
}
export function useGroupAnnouncements(groupId: number, enabled = true) {
  const api = useApi();
  return useGroupPart('Announcements', groupId, enabled, () => api.getGroupAnnouncements(groupId));
}
export function useGroupDiscussions(groupId: number, enabled = true) {
  const api = useApi();
  return useGroupPart('Discussions', groupId, enabled, () => api.getGroupDiscussions(groupId));
}
export function useGroupPages(groupId: number, enabled = true) {
  const api = useApi();
  return useGroupPart('Pages', groupId, enabled, () => api.getGroupPages(groupId));
}
export function useGroupFiles(groupId: number, enabled = true) {
  const api = useApi();
  return useGroupPart('Files', groupId, enabled, () => api.getGroupFiles(groupId));
}
export function useGroupMembers(groupId: number, enabled = true) {
  const api = useApi();
  return useGroupPart('Members', groupId, enabled, () => api.getGroupMembers(groupId));
}

/** A course's groups (null when Canvas does not list them to students). */
export function useCourseGroups(courseId: number, enabled = true) {
  const api = useApi();
  return useQuery(enabled ? `courseGroups:${courseId}` : 'courseGroups:none', async () => (enabled ? api.getCourseGroups(courseId) : null));
}

/** Someone's Canvas profile, read once their card opens (`userId` null: nothing). Null when the school refuses it. */
export function usePersonProfile(userId: number | null) {
  const api = useApi();
  return useQuery(userId == null ? 'personProfile:none' : `personProfile:${userId}`, async () => (userId == null ? null : api.getPersonProfile(userId)));
}

/**
 * One folder of `context`'s files (`users/self`: the student's own, "My files"; `courses/<id>`: a course's Files area),
 * with its subfolders and files: the root folder when `folderId` is null. Folders Canvas hides from the student are
 * left out. `enabled: false` (no token) reads nothing.
 */
export function useFolder(context: string, folderId: number | null, enabled = true) {
  const api = useApi();
  const prefix = context === 'users/self' ? 'myFolder' : `folder:${context}`;
  return useQuery(!enabled ? `${prefix}:none` : `${prefix}:${folderId ?? 'root'}`, async () => {
    if (!enabled) return null;
    const folder = folderId == null ? await api.getRootFolder(context) : await api.getFolder(folderId);
    const [folders, files] = await Promise.all([api.getSubfolders(folder.id), api.getFolderFiles(folder.id)]);
    return {
      folder,
      folders: folders.filter((f) => !f.hidden_for_user).sort((a, b) => a.name.localeCompare(b.name)),
      files: [...files].sort((a, b) => a.display_name.localeCompare(b.display_name)),
    };
  });
}

/** The student's own files, one folder at a time (My files). */
export function useMyFolder(folderId: number | null, enabled = true) {
  return useFolder('users/self', folderId, enabled);
}

/** How much of the student's file space is used (token mode). */
export function useFileQuota(enabled: boolean) {
  const api = useApi();
  return useQuery(enabled ? 'fileQuota' : 'fileQuota:none', async () => (enabled ? api.getFileQuota() : null));
}

/** Every folder of the student's files, by full name: where something can be moved (asked once a move starts). */
export function useAllMyFolders(enabled: boolean) {
  const api = useApi();
  return useQuery(enabled ? 'myFolders:all' : 'myFolders:none', async () =>
    enabled ? [...(await api.getAllFolders('users/self'))].filter((f) => !f.hidden_for_user).sort((a, b) => (a.full_name ?? a.name).localeCompare(b.full_name ?? b.name)) : [],
  );
}

/** Past (`completed`) or future (`invited_or_pending`) courses, read only once the student asks for them. */
export function useOtherCourses(state: CourseState, enabled: boolean) {
  const api = useApi();
  return useQuery(enabled ? `courses:${state}` : 'courses:none', async () => (enabled ? api.getOtherCourses(state) : null));
}

/**
 * The school's course catalogue, the courses whose name matches `search` (token mode; null until asked for, and
 * elsewhere). Keyed by the quoted search, so no search can look like another key.
 */
export function useCourseCatalogue(search: string | null) {
  const api = useApi();
  const ask = useAuth().source === 'token' && search !== null;
  return useQuery(ask ? `catalogue:${JSON.stringify(search)}` : 'catalogue:none', async () => (ask ? api.searchCatalogue(search!) : null));
}

/** Whether the school's course catalogue lists any course (token mode; elsewhere false). Asks for one course. */
export function useHasCatalogue() {
  const api = useApi();
  const ask = useAuth().source === 'token';
  return useQuery(ask ? 'catalogueAny' : 'catalogueAny:none', async () => (ask ? (await api.searchCatalogue('', 1)).courses.length > 0 : false));
}

/** The courses the student may have Canvas make an ePub of, with the latest one (token mode; elsewhere []). */
export function useEpubCourses() {
  const api = useApi();
  const ask = useAuth().source === 'token';
  return useQuery(ask ? 'epubCourses' : 'epubCourses:none', async () => (ask ? api.getEpubCourses() : []));
}

/** The ids of the student's starred courses (token mode; elsewhere an empty set). */
export function useFavoriteCourseIds() {
  const api = useApi();
  const token = useAuth().source === 'token';
  return useQuery(token ? 'favorites' : 'favorites:none', async () => (token ? new Set(await api.getFavoriteCourseIds()) : new Set<number>()));
}

// --- Assignment page and submissions (gaps/assignments) ---------------------------------------------------------------

/** Every attempt of the student's submission (`submission_history`), for the attempt switcher and quiz results. Token mode. */
export function useSubmissionHistory(courseId: number, assignmentId: number, enabled: boolean) {
  const api = useApi();
  return useQuery(enabled ? `submissionHistory:${courseId}:${assignmentId}` : 'submissionHistory:none', async () =>
    enabled ? ((await api.getMySubmission(courseId, assignmentId, { history: true })).submission_history ?? []) : [],
  );
}

/** Classmates' work the student was asked to review (token mode, assignments with peer reviews). */
export function usePeerReviewTasks(assignmentId: number, enabled: boolean) {
  const api = useApi();
  return useQuery(enabled ? `peerReviews:${assignmentId}` : 'peerReviews:none', async () => (enabled ? api.getPeerReviewTasks(assignmentId) : []));
}

/** The school's own submission statuses for a course (only asked when a submission has one). Token mode only. */
export function useCustomGradeStatuses(courseId: number, enabled: boolean) {
  const api = useApi();
  const { source } = useAuth();
  const ask = enabled && source === 'token';
  return useQuery(ask ? `customStatuses:${courseId}` : 'customStatuses:none', async () => (ask ? api.getCustomGradeStatuses(courseId) : []));
}

/** Whether the rubric takes a self-assessment, and where assessments go (token mode, assignments with a rubric). */
export function useRubricSelfAssessment(assignmentId: number, enabled: boolean) {
  const api = useApi();
  return useQuery(enabled ? `rubricSelf:${assignmentId}` : 'rubricSelf:none', async () => (enabled ? api.getRubricSelfAssessment(assignmentId) : null));
}

/** The rubrics filled in for one submission that the student may see (token mode; [] when Canvas will not say). */
export function useRubricAssessments(submissionId: number | null | undefined) {
  const api = useApi();
  const { source } = useAuth();
  const ask = submissionId != null && source === 'token';
  return useQuery(ask ? `rubricAssessments:${submissionId}` : 'rubricAssessments:none', async () => (ask ? api.getRubricAssessments(submissionId) : []));
}

/** A classmate's work under peer review, with the comments the student may see (token mode). */
export function useClassmateSubmission(courseId: number, assignmentId: number, who: Reviewee | null) {
  const api = useApi();
  const key = who ? `classmateSubmission:${courseId}:${assignmentId}:${'userId' in who ? `user-${who.userId}` : `anonymous-${who.anonymousId}`}` : 'classmateSubmission:none';
  return useQuery(key, async () => (who ? api.getClassmateSubmission(courseId, assignmentId, who) : null));
}

/**
 * A classic quiz's latest finished attempt, question by question (lib/quizResults.ts, read as the Claude connector
 * reads it). Null when there is nothing to show. Token mode; `attempt` is in the key so a new attempt reloads it.
 */
export function useQuizResult(courseId: number, quiz: { id: number; title: string; assignmentId: number; points: number | null } | null, history: NonNullable<Submission['submission_history']> | undefined) {
  const api = useApi();
  const on = !!quiz && !!history;
  const latest = history?.[history.length - 1]?.attempt ?? 0;
  return useQuery(on ? `quizResult:${courseId}:${quiz.id}:${latest}` : 'quizResult:none', async () =>
    on ? readQuizResult(api, courseId, { id: quiz.id, title: quiz.title, assignment_id: quiz.assignmentId, points_possible: quiz.points }, history) : null,
  );
}
