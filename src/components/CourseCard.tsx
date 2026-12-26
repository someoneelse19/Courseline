import { Link } from 'react-router-dom';
import type { Course } from '../api/types';
import { CourseIcon } from './icons';
import { cardClass } from './ui';
import { useCourseColors } from '../hooks/useCanvasData';
import { usePhone } from '../hooks/usePhone';
import { totalHidden } from '../lib/format';
import { courseGradeText } from '../lib/letterGrades';
import { t } from '../i18n';

/** A course in the list. On a phone its grade stands at the end of the line with its code and term; that a teacher hides it keeps a line of its own. */
export function CourseCard({ course }: { course: Course }) {
  const colorOf = useCourseColors();
  const phone = usePhone();
  const hidden = totalHidden(course);
  const grade = courseGradeText(course);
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
        <div className={hidden ? '' : 'max-md:flex max-md:items-baseline max-md:justify-between max-md:gap-3'}>
          <p className="min-w-0 truncate text-xs text-muted">{[course.course_code, course.term?.name].filter(Boolean).join(' · ')}</p>
          <p className={`mt-3 text-sm text-muted ${hidden ? 'max-md:mt-1' : 'max-md:mt-0 max-md:shrink-0'}`}>
            {hidden ? (
              t('Course total hidden by your teacher')
            ) : phone ? (
              <>
                <span className="sr-only">{t('Grade: {grade}', { grade })}</span>
                <span aria-hidden>{grade}</span>
              </>
            ) : (
              t('Grade: {grade}', { grade })
            )}
          </p>
        </div>
      </div>
    </Link>
  );
}
