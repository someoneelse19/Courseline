import { useState } from 'react';
import type { CalendarEvent } from '../../api/types';
import { useAuth } from '../../context/AuthContext';
import type { CalendarSources } from '../../hooks/useCalendarRange';
import { useUndatedEvents, useUndatedWork } from '../../hooks/useCanvasData';
import { t } from '../../i18n';
import type { PlannedAssignment } from '../../lib/plannerWork';
import { AssignmentList } from '../AssignmentList';
import { cardClass, EmptyState, ErrorMessage, Spinner, FoldTitle, Count } from '../ui';
import { EventDetails } from './ItemDetails';

const NO_WORK: PlannedAssignment[] = [];
const NO_EVENTS: CalendarEvent[] = [];

/**
 * Canvas's "Undated": events and assignments with no date, which no day shows. Closed until opened, and only then are
 * the courses asked for such assignments, so the count is not known before. Without a token, nothing when there are none.
 */
export function UndatedCard({ courseIds, sources }: { courseIds: number[]; sources: CalendarSources }) {
  const token = useAuth().source === 'token';
  const undated = useUndatedEvents(sources.contexts);
  const events = undated.data ?? NO_EVENTS;
  const [opened, setOpened] = useState(false);
  const asked = opened || !token;
  const { data, error, refetch } = useUndatedWork(courseIds, asked);
  const assignments = (asked && data) || NO_WORK;
  const n = assignments.length + events.length;
  if (!token && !n) return null;
  return (
    <details className={`group ${cardClass}`} onToggle={(e) => e.currentTarget.open && setOpened(true)}>
      <FoldTitle className="px-4 py-3 font-semibold">
        {t('Undated')}
        {asked && data && <Count n={n} />}
      </FoldTitle>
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
        {!error && undated.error && <ErrorMessage error={undated.error} onRetry={undated.refetch} />}
        {error ? <ErrorMessage error={error} onRetry={refetch} /> : !data ? <Spinner /> : assignments.length > 0 ? <AssignmentList assignments={assignments} courseNames={sources.names} /> : !n && !undated.error && <EmptyState>{t('Nothing without a date.')}</EmptyState>}
      </div>
    </details>
  );
}
