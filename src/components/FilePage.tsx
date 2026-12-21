import { lazy, Suspense } from 'react';
import { useLocation } from 'react-router-dom';
import { useFilePage } from '../context/FilePageContext';
import { useCourse } from '../hooks/useCanvasData';
import { t } from '../i18n';
import { CourseTitle } from './CourseTitle';
import { CourseTabs } from './CourseTabs';
import { Spinner } from './ui';

const FileViewer = lazy(() => import('./FileViewer').then((m) => ({ default: m.FileViewer })));

/**
 * A file open as a screen (phones): over the page it was opened from, which stays as it was underneath, with the
 * course's title and tabs still on top. The browser's Back closes it. Layout.tsx puts it over the page area.
 */
export function FilePage() {
  const open = useFilePage();
  const { pathname } = useLocation();
  if (!open) return null;
  const courseId = Number(/^\/courses\/(\d+)/.exec(pathname)?.[1] ?? 0);
  return (
    <section aria-label={open.file.name} className="absolute inset-0 z-10 flex flex-col bg-page">
      {courseId > 0 && <CourseTop courseId={courseId} />}
      <Suspense fallback={<div className="px-4"><Spinner label={t('Opening viewer…')} /></div>}>
        <FileViewer key={open.file.url} page fileUrl={open.file.url} fileName={open.file.name} contentType={open.file.type} onClose={open.close} />
      </Suspense>
    </section>
  );
}

/** Not on a phone held sideways, where the document needs the height. */
function CourseTop({ courseId }: { courseId: number }) {
  const course = useCourse(courseId);
  return (
    <div className="shrink-0 px-4 pt-2 [@media(max-height:480px)]:hidden">
      {course.data && <CourseTitle course={course.data} oneLine />}
      <CourseTabs courseId={courseId} />
    </div>
  );
}
