import type { NotificationPreference } from '../../api/types';
import { useApi, useAuth } from '../../context/AuthContext';
import { useQueryStore } from '../../context/DataContext';
import { useQuery } from '../useQuery';
import { htmlText } from '../../lib/html';
import { loadFailure } from '../../lib/loadFailure';
import { searchCourseContent, smartSearchResult, type CourseSearchResult } from '../../lib/courseSearch';

// --- account-search: Canvas profile, notification preferences, ePortfolios, course search (token mode) ---

/** The student's Canvas profile and what the school lets them change (Settings → Account). */
export function useCanvasAccount() {
  const api = useApi();
  return useQuery('canvasAccount', () => api.getCanvasAccount());
}

/** The pictures Canvas offers as the student's avatar; loaded only once the picker is opened. */
export function useAvatarOptions(enabled: boolean) {
  const api = useApi();
  return useQuery(enabled ? 'avatars' : 'avatars:none', async () => (enabled ? api.getAvatarOptions() : []));
}

/** The student's email addresses and push devices in Canvas, for Settings → Notifications (one column each). */
export function useNotificationChannels() {
  const api = useApi();
  return useQuery('notificationChannels', () => api.getNotificationChannels());
}

/**
 * The notification preferences of each given channel, by channel id (one list per channel). Keys start with
 * `notificationPrefs`, so a change can reload them all with refreshStartingWith.
 */
export function useChannelNotificationPreferences(channelIds: number[]) {
  const api = useApi();
  const ids = channelIds.join(',') || 'none';
  return useQuery(`notificationPrefs:${ids}`, async (): Promise<Record<number, NotificationPreference[]>> => {
    const lists = await Promise.all(channelIds.map((id) => api.getNotificationPreferences(id)));
    return Object.fromEntries(channelIds.map((id, i) => [id, lists[i]]));
  });
}

/** Whether each course may send the student notifications (token mode; `{}` otherwise). Key `courseNotifications`. */
export function useCourseNotifications(courseIds: readonly number[] | undefined) {
  const api = useApi();
  const { source, user } = useAuth();
  const ask = source === 'token' && !!user && !!courseIds;
  return useQuery(ask ? courseNotificationsKey(courseIds!) : 'courseNotifications:none', async (): Promise<Record<number, boolean>> =>
    ask ? api.getCourseNotifications(Number(user!.id), courseIds!) : {},
  );
}

/** The cache key of the courses' notification switches (`courseNotifications:<ids>`). */
export const courseNotificationsKey = (courseIds: readonly number[]) => `courseNotifications:${[...courseIds].sort((a, b) => a - b).join(',')}`;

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
    let failed: Error | undefined;
    const quiet = <T,>(p: Promise<T>) => p.catch((err) => ((failed ??= loadFailure(err)), null));
    const [syllabus, pages, assignments, announcements, discussions, files] = await Promise.all([
      quiet(store.ensure(`syllabus:${courseId}`, () => api.getCourseSyllabus(courseId))),
      quiet(store.ensure(`pages:${courseId}`, () => api.getPages(courseId, () => store.ensure(`modules:${courseId}`, () => api.getModules(courseId))))),
      quiet(store.ensure(`assignments:${courseId}`, () => api.getAssignments(courseId))),
      quiet(store.ensure(`announcements:${courseId}`, () => api.getAnnouncements(courseId))),
      quiet(store.ensure(`discussions:${courseId}`, () => api.getDiscussions(courseId))),
      quiet(store.ensure(`files:${courseId}`, () => api.getCourseFiles(courseId))),
    ]);
    const content = { syllabus: syllabus?.syllabus_body, pages, assignments, announcements, discussions, files };
    const results = searchCourseContent(courseId, q, content, htmlText);
    if (!results.length && failed) throw failed; // it may be in what did not load
    return { via: 'local', results };
  });
}
