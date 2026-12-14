// Canvas's external tools (attendance, New Quizzes, …) cannot be shown inside Courseline: every Canvas page is sent with
// `frame-ancestors` limited to the school's own Canvas hosts (checked on the owner's school, Nov 19, 2026), and a tool
// can only be reached through Canvas's launch. So they open in a new tab, with Canvas's `display=borderless` (no Canvas
// menus: the tool fills the page).
import type { Assignment, CourseTab } from '../api/types';
import { htmlText } from './html';

/** The same address with display=borderless. Relative addresses are made absolute on `base` (the Canvas address). */
export function borderlessUrl(url: string, base?: string): string {
  const u = new URL(url, base);
  u.searchParams.set('display', 'borderless');
  return u.toString();
}

/** Opens a Canvas page in a new tab. False when the browser blocked it. */
export function openCanvasTab(url: string, base?: string): boolean {
  const tab = window.open(borderlessUrl(url, base), '_blank');
  if (!tab) return false;
  tab.opener = null; // the tool's page gets no handle on Courseline
  return true;
}

/** A quiz: classic (online_quiz) or New Quizzes (an external tool Canvas marks as a quiz). */
export const isQuiz = (a: Pick<Assignment, 'submission_types' | 'is_quiz_lti_assignment'>) => !!a.is_quiz_lti_assignment || !!a.submission_types?.includes('online_quiz');

/** Done in an external tool (a New Quiz, an interactive activity…), not by uploading or typing. */
export const isToolAssignment = (a: Pick<Assignment, 'submission_types' | 'is_quiz_lti_assignment'>) => isQuiz(a) || !!a.submission_types?.includes('external_tool');

/** The course's external tools, from its Canvas menu. */
export const externalTools = (tabs: readonly CourseTab[]) => tabs.filter((tab) => tab.type === 'external');

/** An attendance tool, by its name (the school's is "Asistencia"). */
export const isAttendanceTool = (label: string) => /asist[eê]nci|attendance|presen[cç]a/i.test(label);

// --- Which Courseline tab shows each entry of a course's Canvas menu ---

/** A course tab in Courseline: its path under /courses/:id ('' is the default tab, Pages). */
export type CourselineTab = '' | 'assignments' | 'announcements' | 'discussions' | 'people' | 'files' | 'grades' | 'syllabus' | 'tools';

/**
 * Canvas's built-in menu entries (`GET /courses/:id/tabs`, by `id`) that Courseline shows, and where. The single source of
 * truth: an internal entry missing here is listed on the Tools tab under "More from Canvas" (an "Open in Canvas" card),
 * so nothing in the course's menu vanishes. Home and Modules are the Pages tab (it shows the modules); quizzes,
 * outcomes, conferences and collaborations are sections of the Tools tab.
 */
export const COURSELINE_TAB: Readonly<Record<string, CourselineTab>> = {
  home: '',
  modules: '',
  pages: '',
  announcements: 'announcements',
  assignments: 'assignments',
  discussions: 'discussions',
  grades: 'grades',
  people: 'people',
  files: 'files',
  syllabus: 'syllabus',
  quizzes: 'tools',
  outcomes: 'tools',
  conferences: 'tools',
  collaborations: 'tools',
};

/** Where Courseline shows this menu entry; null when it does not (external tools are on the Tools tab). */
export const courselineTab = (tab: Pick<CourseTab, 'id' | 'type'>): CourselineTab | null =>
  tab.type === 'external' ? 'tools' : Object.prototype.hasOwnProperty.call(COURSELINE_TAB, tab.id) ? COURSELINE_TAB[tab.id] : null;

/** The menu's built-in entries Courseline has no screen for (rubrics, course analytics, anything new): opened in Canvas. */
export const unmappedTabs = (tabs: readonly CourseTab[]) => tabs.filter((tab) => tab.type !== 'external' && courselineTab(tab) === null);

/** Whether the course's menu has this entry (hidden ones are already left out by getCourseTabs). */
export const hasTab = (tabs: readonly CourseTab[] | undefined, id: string) => !!tabs?.some((tab) => tab.id === id);

/** The Tools tab has something from the menu to show: an external tool, a section it draws, or an entry it opens in Canvas. */
export const menuNeedsTools = (tabs: readonly CourseTab[]) => tabs.some((tab) => courselineTab(tab) === 'tools' || courselineTab(tab) === null);

/** A syllabus with no text and nothing embedded (Canvas keeps "<p></p>" when the teacher clears it). */
export const emptySyllabus = (html: string | null | undefined) => !html || (!htmlText(html).trim() && !/<(img|iframe|video|audio|object|embed|a)\b/i.test(html));

/** Where a web conference stands: live now, finished, or not started (a long-running one stays open). */
export function conferenceState(c: { started_at?: string | null; ended_at?: string | null; long_running?: boolean }): 'live' | 'ended' | 'notStarted' {
  if (c.ended_at && !c.long_running) return 'ended';
  return c.started_at || c.long_running ? 'live' : 'notStarted';
}
