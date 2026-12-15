import type { Snapshot } from '../bridge';
import { asArray, isObj } from './objects';
import { datasetOf, newestRecord } from './dataset';

/** The parts of a course whose Canvas tab can be hidden, and the course-menu address of each. */
export type CourseSection = 'assignments' | 'modules' | 'pages' | 'files' | 'syllabus' | 'announcements' | 'discussions' | 'quizzes' | 'people';
export const SECTION_PATHS: Record<CourseSection, string[]> = {
  assignments: ['/assignments'],
  modules: ['/modules'],
  pages: ['/pages', '/wiki'],
  files: ['/files'],
  syllabus: ['/assignments/syllabus'],
  announcements: ['/announcements'],
  discussions: ['/discussion_topics'],
  quizzes: ['/quizzes'],
  people: ['/users'],
};

/**
 * The sections Canvas's course menu does not show for this course (read from the menu on any captured course page).
 * Empty when the menu was never captured: nothing is assumed hidden.
 */
export function hiddenSections(snapshot: Snapshot, courseId: number): Set<CourseSection> {
  const nav = newestRecord(datasetOf(snapshot).of('courseNav', courseId));
  const tabs = isObj(nav?.body) ? asArray(nav.body.tabs) : [];
  if (!tabs.length) return new Set();
  const shown = new Set(
    tabs.map((tab) => {
      try {
        return new URL(String(tab.href), 'https://x').pathname.replace(new RegExp(`^/courses/${courseId}`), '').replace(/\/$/, '');
      } catch {
        return '';
      }
    }),
  );
  return new Set((Object.keys(SECTION_PATHS) as CourseSection[]).filter((sec) => !SECTION_PATHS[sec].some((p) => shown.has(p))));
}
