// Tools tab → Outcomes → Past results: each time an outcome was assessed, newest first, with what it was assessed on
// and the score. Read when opened; where Canvas refuses past results to students, it says so. Unverified on the
// school's Canvas.

import type { OutcomeAttempt } from '../api/types';
import { useAuth } from '../context/AuthContext';
import { useOutcomeHistory } from '../hooks/useCanvasData';
import { formatDay, formatPoints } from '../lib/format';
import { canvasHref } from '../lib/submissionInfo';
import { t } from '../i18n';
import { EmptyState, ErrorMessage, ExternalLabel, linkClass, Spinner } from './ui';

function Attempt({ a }: { a: OutcomeAttempt }) {
  const { baseUrl } = useAuth();
  const href = canvasHref(baseUrl, a.url);
  const what = a.on ?? t('An assessment');
  return (
    <li className="flex flex-wrap items-baseline gap-x-3 text-xs">
      <span className="min-w-0 flex-1">
        {href ? (
          <a href={href} target="_blank" rel="noreferrer" className={linkClass}>
            <ExternalLabel>{what}</ExternalLabel>
          </a>
        ) : (
          what
        )}
        {a.assessedAt && <span className="text-muted"> · {formatDay(a.assessedAt)}</span>}
      </span>
      {a.score !== null && (
        <span className="tabular-nums text-muted">
          {a.possible !== undefined ? t('{score} of {points}', { score: formatPoints(a.score), points: formatPoints(a.possible) }) : formatPoints(a.score)}
        </span>
      )}
    </li>
  );
}

export function OutcomeHistory({ courseId, outcomeId }: { courseId: number; outcomeId: number }) {
  const { user } = useAuth();
  const history = useOutcomeHistory(courseId, user?.id, outcomeId, true);
  if (history.error) return <ErrorMessage error={history.error} onRetry={history.refetch} />;
  if (history.data === undefined) return <Spinner />;
  if (history.data === null) return <p className="text-xs text-muted">{t('Your school does not let students see past results.')}</p>;
  if (!history.data.length) return <EmptyState>{t('No past results.')}</EmptyState>;
  return (
    <ul className="space-y-1">
      {history.data.map((a) => (
        <Attempt key={a.id} a={a} />
      ))}
    </ul>
  );
}
