// Units, pages and their history, course files, announcements and discussions, what is new in a course.

import { useEffect, useMemo, useRef, useState } from 'react';
import { useApi, useAuth } from '../../context/AuthContext';
import { useQueryStore } from '../../context/DataContext';
import type { DiscussionTopic, TopicContext } from '../../api/types';
import { contextKey } from '../../lib/discussions';
import { type Mentionable } from '../../lib/mentions';
import { foldName } from '../../lib/messages';
import { isNew, markSeen, useSeen } from '../../lib/seen';
import { useIsNewPost, useUnreadFeedback, useUnreadReplies } from '../useReadState';
import { startFeedbackRecord } from '../../lib/feedback';
import { useQuery } from '../useQuery';
import { useAssignments } from './assignments';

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
 * Whether the course has any discussion, for the tab bar: true / false, undefined while loading or when `enabled` is
 * false, and true when the list cannot be read (the tab then shows its error). Shares `discussions:<id>` with the tab.
 */
export function useHasDiscussions(courseId: number, enabled: boolean): boolean | undefined {
  const api = useApi();
  const { data, error } = useQuery(enabled ? `discussions:${courseId}` : 'discussions:none', async () => (enabled ? api.getDiscussions(courseId) : null));
  if (!enabled) return undefined;
  if (error) return true;
  return data ? data.length > 0 : undefined;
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

const NO_ONE: Mentionable[] = [];

/**
 * Who can be named with @ in a topic's replies, for what is typed after the @ (null: nothing typed, nothing asked).
 * Asked once the typing pauses; meanwhile the last answer, narrowed to what matches. No one when Canvas can't say.
 */
export function useMentionable(topicId: number, term: string | null): Mentionable[] {
  const api = useApi();
  const meId = Number(useAuth().user?.id ?? 0);
  const [asked, setAsked] = useState<string | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => setAsked(term === null ? null : term.trim().toLowerCase()), term ? 200 : 0);
    return () => clearTimeout(timer);
  }, [term]);
  const { data } = useQuery(asked === null ? 'mentionable:none' : `mentionable:${topicId}:${asked}`, async () => (asked === null ? NO_ONE : api.getMentionable(topicId, asked).catch(() => NO_ONE)));
  const last = useRef<Mentionable[]>(NO_ONE);
  if (data && asked !== null) last.current = data;
  const people = last.current;
  return useMemo(() => (term === null ? NO_ONE : people.filter((p) => p.id !== meId && foldName(p.name).includes(foldName(term)))), [people, term, meId]);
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
