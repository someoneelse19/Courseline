import { Link } from 'react-router-dom';
import type { Course } from '../api/types';
import { CourseIcon } from './icons';
import { cardClass } from './ui';
import { useCourseColors } from '../hooks/useCanvasData';
import { totalHidden } from '../lib/format';
import { courseGradeText } from '../lib/letterGrades';
import { t } from '../i18n';

export function CourseCard({ course }: { course: Course }) {
  const colorOf = useCourseColors();
  return (
    <Link
      to={`/courses/${course.id}`}
      className={`block overflow-hidden transition-colors hover:tint ${cardClass}`}
    >
      <div className="h-2" style={{ backgroundColor: colorOf(course.id) }} />
      <div className="p-4">
        <h3 className="flex items-center gap-2 pr-7 font-semibold">
          <CourseIcon courseId={course.id} className="h-5 w-5" />
          <span className="truncate">{course.name}</span>
        </h3>
        <p className="truncate text-xs text-muted">
          {[course.course_code, course.term?.name].filter(Boolean).join(' · ')}
        </p>
        <p className="mt-3 text-sm text-muted">{totalHidden(course) ? t('Course total hidden by your teacher') : t('Grade: {grade}', { grade: courseGradeText(course) })}</p>
      </div>
    </Link>
  );
}
