import { useState } from 'react';
import type { CalendarEvent } from '../../api/types';
import { useAuth } from '../../context/AuthContext';
import type { CalendarSources } from '../../hooks/useCalendarRange';
import { useUndatedEvents, useUndatedWork } from '../../hooks/useCanvasData';
import { t } from '../../i18n';
import type { PlannedAssignment } from '../../lib/plannerWork';
import { AssignmentList } from '../AssignmentList';
import { Disclosure } from '../icons';
import { cardClass, EmptyState, ErrorMessage, Spinner } from '../ui';
import { EventDetails } from './ItemDetails';

const NO_WORK: PlannedAssignment[] = [];
const NO_EVENTS: CalendarEvent[] = [];

/**
 * Canvas's "Undated": events and assignments with no date, which no day shows. Closed until opened, and only then are
 * the courses asked for such assignments, so the count is not known before. Without a token, nothing when there are none.
 */
export function UndatedCard({ courseIds, sources }: { courseIds: number[]; sources: CalendarSources }) {
  const token = useAuth().source === 'token';
  const events = useUndatedEvents(sources.contexts).data ?? NO_EVENTS;
  const [opened, setOpened] = useState(false);
  const asked = opened || !token;
  const { data, error, refetch } = useUndatedWork(courseIds, asked);
  const assignments = (asked && data) || NO_WORK;
  const n = assignments.length + events.length;
  if (!token && !n) return null;
  return (
    <details className={`group ${cardClass}`} onToggle={(e) => e.currentTarget.open && setOpened(true)}>
      <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 font-semibold [&::-webkit-details-marker]:hidden">
        <Disclosure />
        <span>
          {t('Undated')} {asked && data && <span className="font-normal text-muted">· {n}</span>}
        </span>
      </summary>
      <div className="px-4 pb-4">
        {events.length > 0 && (
          <ul className="mb-4 space-y-3" aria-label={t('Undated events')}>
            {events.map((e) => (
              <li key={e.id} className="rounded-lg bg-surface-2 p-3">
                <EventDetails event={e} color={sources.eventColor(e)} sources={sources} />
              </li>
            ))}
          </ul>
        )}
        {error ? <ErrorMessage error={error} onRetry={refetch} /> : !data ? <Spinner /> : assignments.length > 0 ? <AssignmentList assignments={assignments} courseNames={sources.names} /> : !n && <EmptyState>{t('Nothing without a date.')}</EmptyState>}
      </div>
    </details>
  );
}
