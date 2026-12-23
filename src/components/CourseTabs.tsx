import { Link, useLocation } from 'react-router-dom';
import { useAssignments, useCourseSyllabus, useCourseTabs, useHasDiscussions, useNewInCourse } from '../hooks/useCanvasData';
import { emptySyllabus, hasTab, isQuiz, menuNeedsTools } from '../lib/canvasTab';
import { t } from '../i18n';
import { TabBar } from './TabBar';
import { tabClass } from './ui';

// Per-course sub-navigation. Add a tab here when a course gets a new section.
export function CourseTabs({ courseId }: { courseId: number }) {
  const { pathname } = useLocation();
  const fresh = useNewInCourse(courseId);
  const menu = useCourseTabs(courseId);
  const base = `/courses/${courseId}`;
  // Discussions only when the course's Canvas menu has it (or the menu cannot be read: extension mode) and the course
  // has at least one discussion. While the list loads the tab waits; if it cannot be read, the tab stays.
  const discussionsInMenu = menu.data ? hasTab(menu.data, 'discussions') : !!menu.error;
  const hasDiscussions = useHasDiscussions(courseId, discussionsInMenu);
  const inDiscussions = pathname.startsWith(`${base}/discussions`);
  const discussions = inDiscussions || hasDiscussions === true;
  // Syllabus only when the course has one written in Canvas: the menu has the tab (or cannot be read) and its text is
  // not empty. A course can leave the Syllabus tab on without ever adding one.
  const syllabus = useCourseSyllabus(courseId, !!menu.error || (!!menu.data && hasTab(menu.data, 'syllabus')));
  const showSyllabus = pathname.startsWith(`${base}/syllabus`) || (!!syllabus.data && !emptySyllabus(syllabus.data.syllabus_body));
  // Tools: the course's quizzes, and what its Canvas menu has that the other tabs do not show (lib/canvasTab.ts).
  const assignments = useAssignments(courseId);
  const tools = menuNeedsTools(menu.data ?? []) || !!assignments.data?.some(isQuiz);
  const tabs = [
    // Pages is the course's default tab (the bare course URL).
    { to: base, label: t('Pages'), active: pathname === base || pathname.startsWith(`${base}/pages`) },
    // The assignment detail page lives under this tab too, so it stays highlighted there.
    { to: `${base}/assignments`, label: t('Assignments'), active: pathname.startsWith(`${base}/assignments`), fresh: fresh.assignments },
    { to: `${base}/announcements`, label: t('Announcements'), active: pathname.startsWith(`${base}/announcements`), fresh: fresh.announcements },
    ...(discussions ? [{ to: `${base}/discussions`, label: t('Discussions'), active: inDiscussions }] : []),
    { to: `${base}/people`, label: t('People'), active: pathname.startsWith(`${base}/people`) },
    { to: `${base}/files`, label: t('Files'), active: pathname.startsWith(`${base}/files`) },
    ...(showSyllabus ? [{ to: `${base}/syllabus`, label: t('Syllabus'), active: pathname.startsWith(`${base}/syllabus`) }] : []),
    { to: `${base}/grades`, label: t('Grades'), active: pathname.startsWith(`${base}/grades`), fresh: fresh.feedback },
    ...(tools ? [{ to: `${base}/tools`, label: t('Tools'), active: pathname.startsWith(`${base}/tools`) }] : []),
  ] as Array<{ to: string; label: string; active: boolean; fresh?: number }>;
  return (
    <TabBar aria-label={t('Course sections')}>
      {tabs.map((tab) => (
        <Link
          key={tab.to}
          to={tab.to}
          aria-current={tab.active ? 'page' : undefined}
          className={tabClass(tab.active)}
        >
          {tab.label}
          {/* Something new since the student last opened this tab (see lib/seen.ts), or feedback not looked at yet (Grades). */}
          {!!tab.fresh && (
            <>
              <span aria-hidden className="h-2 w-2 rounded-full bg-accent-600 dark:bg-accent-400" />
              <span className="sr-only">{t('{n} new', { n: tab.fresh })}</span>
            </>
          )}
        </Link>
      ))}
    </TabBar>
  );
}
