import { Suspense, useEffect, useRef, useState, type CSSProperties } from 'react';
import type { CourseTab } from '../api/types';
import { Link, Outlet, useLocation, useNavigate, useNavigationType, useParams } from 'react-router-dom';
import { useCourse, useCourseSyllabus, useCourseTabs, useVisibleCourses } from '../hooks/useCanvasData';
import { CourseSearch } from './CourseSearch';
import { totalHidden } from '../lib/format';
import { courseGradeText } from '../lib/letterGrades';
import { CourseTabs } from './CourseTabs';
import { CourseTitle } from './CourseTitle';
import { courseTabTitle, useRecordVisit } from '../hooks/useRecordVisit';
import { emptySyllabus } from '../lib/canvasTab';
import { PullDown } from './PullDown';
import { UiIcon } from './icons';
import { ErrorMessage, pageTitleClass, Spinner, tapAreaClass } from './ui';
import { usePhone } from '../hooks/usePhone';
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
  const { pathname, search, key } = useLocation();
  // Back, forward or a reload onto an address already visited ('default' is a first visit's key).
  const returning = useNavigationType() === 'POP' && key !== 'default';
  const navigate = useNavigate();
  const view = course.data?.default_view;
  // Only a course whose Canvas home is the syllabus needs it read here (the tab bar reads it too: same request).
  const syllabus = useCourseSyllabus(courseId, view === 'syllabus');
  const syllabusEmpty = syllabus.error ? false : syllabus.data ? emptySyllabus(syllabus.data.syllabus_body) : undefined;
  // Each course tab goes in Courseline's history, as Canvas records its own ("Course Grades"…); items record themselves.
  useRecordVisit(courseTabTitle(pathname, courseId), course.data?.name);

  // modules-links: arriving at the bare course address (from outside the course, with no ?page=) opens the course's
  // Canvas home tab. Once per arrival: the Pages tab clicked inside the course stays on Pages, also
  // when the student comes back to it later (the first arrival's address was replaced by the home tab's).
  const arrived = useRef<number | null>(null);
  useEffect(() => {
    if (arrived.current === courseId || !course.data) return;
    const bare = !returning && pathname.replace(/\/+$/, '') === `/courses/${courseId}` && !new URLSearchParams(search).has('page');
    const home = bare ? courseHome(courseId, view, { tabs: menu.data, failed: !!menu.error, syllabusEmpty }) : null;
    if (home === undefined) return; // the course menu decides; it is still loading
    arrived.current = courseId;
    if (home) navigate(home, { replace: true });
  }, [courseId, course.data, view, pathname, search, returning, menu.data, menu.error, syllabusEmpty, navigate]);

  // The header's height, for what sticks under it (`--course-header`: the quiz's timer and question list; a card's reply box finds it by `data-course-header`).
  const header = useRef<HTMLElement>(null);
  const [headerHeight, setHeaderHeight] = useState(0);
  const phone = usePhone();
  const loaded = !!course.data;
  useEffect(() => {
    const el = header.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(() => setHeaderHeight(el.offsetHeight));
    watch.observe(el);
    return () => watch.disconnect();
  }, [loaded, phone]);

  // While the course loads, or fails to, a phone's title is the name the sidebar has for it.
  const known = useVisibleCourses().data?.find((c) => c.id === courseId)?.name;
  if (course.error || !course.data)
    return (
      <>
        {phone && known && <CourseTitle name={known} />}
        {course.error ? <ErrorMessage error={course.error} onRetry={course.refetch} /> : <Spinner />}
      </>
    );

  // The grade leads to the Grades tab, where it is explained; not where the teacher hides the total.
  const gradesPath = totalHidden(course.data) ? undefined : `/courses/${courseId}/grades`;
  const gradeLine = t('Current grade: {grade}', { grade: courseGradeText(course.data) });

  // `key`: turning the phone changes what is above the tab, not the tab itself, which may have something half written.
  const page = (
    <div key="page" style={{ '--course-header': `${headerHeight}px` } as CSSProperties}>
      {/* Tabs load on first visit; keep the course header up meanwhile. */}
      <Suspense fallback={<Spinner />}>
        <Outlet />
      </Suspense>
    </div>
  );
  // On a phone the title is in the top bar and the tabs are right under it, where they stay; the search comes out under
  // them when the page is pulled down. -mt-4 takes back the scroll area's padding (Layout.tsx's), so the tabs start where
  // they stick and do not move when the page does.
  if (phone)
    return (
      <>
        <CourseTitle key="title" name={course.data.name ?? ''} grade={courseGradeText(course.data)} to={gradesPath} />
        <header key="tabs" ref={header} data-course-header="" className="sticky -top-4 z-20 -mx-4 -mt-4 mb-4 bg-page px-4 pt-1">
          <CourseTabs courseId={courseId} />
        </header>
        <PullDown key="search" className="mb-3">
          <CourseSearch courseId={courseId} />
        </PullDown>
        {page}
      </>
    );

  return (
    <>
      {/* The course's header: title and grade, the search at the right of the same row, then the tabs. It stays at the
          top while the tab scrolls, except on a screen too short to spare the room. A sticky element is held inside its
          scroll area's padding (Layout.tsx's), so its top is minus that padding plus 12px of room above the title, room
          the ::before strip covers; -mx/px let it cover the side padding so nothing shows beside it. */}
      <header key="header" ref={header} data-course-header="" className="relative z-20 -mx-4 mb-4 bg-page px-4 before:absolute before:inset-x-0 before:bottom-full before:h-3 before:bg-page md:-mx-6 md:px-6 [@media(min-height:640px)]:sticky [@media(min-height:640px)_and_(min-width:48rem)]:-top-3">
        <div className="mb-3 flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
          <div className="min-w-0">
            <h1 className={pageTitleClass}>{course.data.name}</h1>
            <p className="mt-1 text-sm text-muted">
              {gradesPath ? (
                <Link to={gradesPath} className={`inline-flex items-center gap-0.5 hover:text-label hover:underline ${tapAreaClass}`}>
                  {gradeLine}
                  <UiIcon name="chevronRight" className="h-3.5 w-3.5 text-faint" />
                </Link>
              ) : (
                gradeLine
              )}
            </p>
          </div>
          <CourseSearch courseId={courseId} />
        </div>
        <CourseTabs courseId={courseId} />
      </header>
      {page}
    </>
  );
}
