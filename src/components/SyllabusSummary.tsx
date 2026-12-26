import { Link } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useAssignments, useCalendarEvents, useCourse } from '../hooks/useCanvasData';
import { usePhone } from '../hooks/usePhone';
import { getLocale, t } from '../i18n';
import { assignmentTone, TONE_CLASSES } from '../lib/assignmentState';
import { daysText, eventTime, keyDate, summaryDays, summaryRange } from '../lib/calendar';
import { loadFailure } from '../lib/loadFailure';
import { withClock } from '../lib/systemClock';
import { Card, EmptyState, ErrorMessage, rowsClass, Spinner } from './ui';

const time = (iso: string) => new Date(iso).toLocaleTimeString(getLocale(), withClock({ hour: 'numeric', minute: '2-digit' }));

/**
 * The Syllabus tab's "Course summary", as on Canvas's own syllabus page: every date of the course, its assignments due
 * and its calendar events, oldest first, in a table (on a phone, the date and time under each name); undated assignments last. Assignments open in Courseline.
 */
export function SyllabusSummary({ courseId }: { courseId: number }) {
  const course = useCourse(courseId);
  const assignments = useAssignments(courseId);
  const range = summaryRange(course.data, assignments.data ?? []);
  const ready = assignments.data !== undefined || assignments.error !== undefined;
  const events = useCalendarEvents(ready ? [`course_${courseId}`] : [], range.start, range.end);
  const days = summaryDays(assignments.data ?? [], events.data ?? []);
  const failed = [assignments, events].filter((q) => loadFailure(q.error));
  const locale = getLocale();
  const phone = usePhone();
  type Item = (typeof days)[number]['items'][number];
  const dayText = (day: string | null) => (day ? keyDate(day).toLocaleDateString(locale, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) : t('No date'));
  const several = (item?: Item) => (item?.event ? daysText(item.event) : null);
  const timeText = (item: Item) => (item.event ? eventTime(item.event) : item.at ? t('Due {time}', { time: time(item.at) }) : '');
  const name = (item: Item): ReactNode =>
    item.assignment ? (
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
    );

  return (
    <Card title={t('Course summary')}>
      {/* Over the dates that did load, or the summary would look whole. */}
      {failed.length > 0 && (
        <div className={days.length ? 'mb-3' : undefined}>
          <ErrorMessage error={failed[0].error!} onRetry={() => failed.forEach((q) => q.refetch())} />
        </div>
      )}
      {!ready || (events.loading && !events.data) ? (
        <Spinner />
      ) : days.length === 0 ? (
        !failed.length && <EmptyState>{t('No dates in this course yet.')}</EmptyState>
      ) : phone ? (
        <ul className={rowsClass(2)}>
          {days.map(({ day, items }) =>
            items.map((item) => (
              <li key={`${day}:${item.kind}:${item.id}`} className="py-2 text-sm">
                {name(item)}
                <span className="block pl-4 text-xs text-muted">{[several(item) ?? dayText(day), timeText(item)].filter(Boolean).join(' · ')}</span>
              </li>
            )),
          )}
        </ul>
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
                    {/* The day once, for all of its rows, but an event of several days gives its own. */}
                    {several(item) ?? ((i === 0 || several(items[i - 1])) && dayText(day))}
                  </td>
                  <td className="py-1.5 pr-3">
                    {name(item)}
                  </td>
                  <td className="whitespace-nowrap py-1.5 text-xs text-muted">
                    {timeText(item)}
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
