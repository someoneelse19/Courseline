// The student's courses (under their nicknames, in their order), communities, course colors and icons, one course.

import { useCallback, useEffect, useMemo } from 'react';
import { useApi, useAuth } from '../../context/AuthContext';
import { pinnedIds } from '../../extension/extensionApi';
import { orderCourses, useCourseFilter } from '../../context/CourseFilterContext';
import { useQueryStore } from '../../context/DataContext';
import { useCourseStyles } from '../../context/CourseStyleContext';
import { DEFAULT_COURSE_ICON, type CourseIconKey } from '../../lib/courseIcons';
import { buildCourseColors, NEUTRAL_COURSE_COLOR } from '../../lib/courseColor';
import type { Course } from '../../api/types';
import { loadFailure } from '../../lib/loadFailure';
import { markSeen, useSeenAll } from '../../lib/seen';
import { useCourseKinds, type CommunityNews } from '../../lib/communities';
import { useQuery } from '../useQuery';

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
        } catch (err) {
          return { courseId, posts: null, error: loadFailure(err as Error) };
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
