import type { Course } from '../api/types';
import { t } from '../i18n';
import { courseGradeText } from '../lib/letterGrades';

/** A phone's course title: the name (two lines at most, or one) and the current grade at its right. */
export function CourseTitle({ course, oneLine }: { course: Course; oneLine?: boolean }) {
  const grade = courseGradeText(course);
  return (
    <div className="mb-1 flex items-baseline justify-between gap-3">
      <h1 className={`min-w-0 text-xl font-bold leading-tight tracking-tight ${oneLine ? 'truncate' : 'line-clamp-2'}`}>{course.name}</h1>
      <p className="shrink-0 text-sm font-medium tabular-nums text-muted">
        <span className="sr-only">{t('Current grade: {grade}', { grade })}</span>
        <span aria-hidden>{grade}</span>
      </p>
    </div>
  );
}
