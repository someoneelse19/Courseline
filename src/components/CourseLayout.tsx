import { Suspense, useEffect, useRef } from 'react';
import { Outlet, useLocation, useNavigate, useParams } from 'react-router-dom';
import type { CourseTab } from '../api/types';
import { useCourse, useCourseSyllabus, useCourseTabs } from '../hooks/useCanvasData';
import { CourseSearch } from './CourseSearch';
import { courseGradeText } from '../lib/letterGrades';
import { CourseTabs } from './CourseTabs';
import { emptySyllabus } from '../lib/canvasTab';
import { ErrorMessage, PageTitle, Spinner } from './ui';
import { t } from '../i18n';

/**
 * modules-links: where a course opens, following its Canvas home page (`default_view`). Assignments → the Assignments
 * tab; Syllabus → the Syllabus tab when the course menu has it (or the menu cannot be read) and the course has written
 * one (`syllabusEmpty` false; as the tab bar, CourseTabs.tsx); anything else (modules, pages, the activity stream) →
 * null, the Pages tab. undefined: the course menu or the syllabus is still loading, so ask again.
 */
export function courseHome(
  courseId: number,
  defaultView: string | undefined,
  menu: { tabs?: CourseTab[]; failed?: boolean; syllabusEmpty?: boolean },
): string | null | undefined {
  const base = `/courses/${courseId}`;
  if (defaultView === 'assignments') return `${base}/assignments`;
  if (defaultView !== 'syllabus') return null;
  if (!menu.failed && !menu.tabs) return undefined;
  if (!menu.failed && !menu.tabs!.some((tab) => tab.id === 'syllabus' && !tab.hidden)) return null;
  if (menu.syllabusEmpty === undefined) return undefined;
  return menu.syllabusEmpty ? null : `${base}/syllabus`;
}

/** Shared header for everything inside one course: title, grade, tabs. Child routes render below. */
export function CourseLayout() {
  const courseId = Number(useParams().courseId);
  const course = useCourse(courseId);
  const menu = useCourseTabs(courseId);
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const view = course.data?.default_view;
  // Only a course whose Canvas home is the syllabus needs it read here (the tab bar reads it too: same request).
  const syllabus = useCourseSyllabus(courseId, view === 'syllabus');
  const syllabusEmpty = syllabus.error ? false : syllabus.data ? emptySyllabus(syllabus.data.syllabus_body) : undefined;

  // modules-links: arriving at the bare course address (from outside the course, with no ?page=) opens the course's
  // Canvas home tab. Once per arrival: the Pages tab clicked inside the course stays on Pages.
  const arrived = useRef<number | null>(null);
  useEffect(() => {
    if (arrived.current === courseId || !course.data) return;
    const bare = pathname.replace(/\/+$/, '') === `/courses/${courseId}` && !new URLSearchParams(search).has('page');
    const home = bare ? courseHome(courseId, view, { tabs: menu.data, failed: !!menu.error, syllabusEmpty }) : null;
    if (home === undefined) return; // the course menu decides; it is still loading
    arrived.current = courseId;
    if (home) navigate(home, { replace: true });
  }, [courseId, course.data, view, pathname, search, menu.data, menu.error, syllabusEmpty, navigate]);

  if (course.error) return <ErrorMessage error={course.error} onRetry={course.refetch} />;
  if (!course.data) return <Spinner />;

  return (
    <>
      <PageTitle>{course.data.name}</PageTitle>
      <p className="-mt-3 mb-4 text-sm text-muted">{t('Current grade: {grade}', { grade: courseGradeText(course.data) })}</p>
      <CourseSearch courseId={courseId} />
      <CourseTabs courseId={courseId} />
      {/* Tabs load on first visit; keep the course header up meanwhile. */}
      <Suspense fallback={<Spinner />}>
        <Outlet />
      </Suspense>
    </>
  );
}
