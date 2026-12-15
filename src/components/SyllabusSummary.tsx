import { Link } from 'react-router-dom';
import { useAssignments, useCalendarEvents, useCourse } from '../hooks/useCanvasData';
import { getLocale, t } from '../i18n';
import { assignmentTone, TONE_CLASSES } from '../lib/assignmentState';
import { eventTime, keyDate, summaryDays, summaryRange } from '../lib/calendar';
import { withClock } from '../lib/systemClock';
import { Card, EmptyState, Spinner } from './ui';

const time = (iso: string) => new Date(iso).toLocaleTimeString(getLocale(), withClock({ hour: 'numeric', minute: '2-digit' }));

/**
 * The Syllabus tab's "Course summary", as on Canvas's own syllabus page: every date of the course, its assignments due
 * and its calendar events, oldest first, in a table; undated assignments last. Assignments open in Courseline.
 */
export function SyllabusSummary({ courseId }: { courseId: number }) {
  const course = useCourse(courseId);
  const assignments = useAssignments(courseId);
  const range = summaryRange(course.data, assignments.data ?? []);
  const ready = assignments.data !== undefined || assignments.error !== undefined;
  const events = useCalendarEvents(ready ? [`course_${courseId}`] : [], range.start, range.end);
  const days = summaryDays(assignments.data ?? [], events.data ?? []);
  const locale = getLocale();

  return (
    <Card title={t('Course summary')}>
      {!ready || (events.loading && !events.data) ? (
        <Spinner />
      ) : days.length === 0 ? (
        <EmptyState>{t('No dates in this course yet.')}</EmptyState>
      ) : (
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-muted">
            <tr className="border-b border-separator">
              <th scope="col" className="py-2 pr-3 font-medium">{t('Date')}</th>
              <th scope="col" className="py-2 pr-3 font-medium">{t('Details')}</th>
              <th scope="col" className="py-2 font-medium">{t('Time')}</th>
            </tr>
          </thead>
          <tbody>
            {days.map(({ day, items }) =>
              items.map((item, i) => (
                <tr key={`${day}:${item.kind}:${item.id}`} className={i === 0 ? 'border-t border-separator align-top' : 'align-top'}>
                  <td className="py-1.5 pr-3 text-muted">
                    {i === 0 && (day ? keyDate(day).toLocaleDateString(locale, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) : t('No date'))}
                  </td>
                  <td className="py-1.5 pr-3">
                    {item.assignment ? (
                      <span className="flex items-center gap-2">
                        <span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${TONE_CLASSES[assignmentTone(item.assignment)]}`} />
                        <Link to={`/courses/${courseId}/assignments/${item.id}`} className="font-medium hover:underline">
                          {item.title}
                        </Link>
                      </span>
                    ) : (
                      <span className="flex items-center gap-2">
                        <span aria-hidden className="h-2 w-2 shrink-0 rounded-sm bg-fill-strong" />
                        <span>{item.title}</span>
                      </span>
                    )}
                  </td>
                  <td className="whitespace-nowrap py-1.5 text-xs text-muted">
                    {item.event ? eventTime(item.event) : item.at ? t('Due {time}', { time: time(item.at) }) : ''}
                  </td>
                </tr>
              )),
            )}
          </tbody>
        </table>
      )}
    </Card>
  );
}
