import { Link } from 'react-router-dom';
import type { ActivityItem, ActivitySummary, Course } from '../api/types';
import { useAuth } from '../context/AuthContext';
import { useActivity } from '../hooks/useCanvasData';
import type { Failing } from '../hooks/useDashboardFailure';
import { t } from '../i18n';
import { activityRoute, activityTitle } from '../lib/dashboard';
import { formatAgo } from '../lib/format';
import { Card, chipClass, EmptyState, ErrorMessage, ExternalLabel, Spinner } from './ui';

/** How many entries the card lists. */
const SHOWN = 8;

/** A kind of activity, as the student would name it. */
function kindLabel(type: string): string {
  const labels: Record<string, string> = {
    Announcement: t('Announcements'),
    DiscussionTopic: t('Discussions'),
    Conversation: t('Messages'),
    Message: t('Canvas notifications'),
    Submission: t('Feedback'),
    Conference: t('Web conferences'),
    Collaboration: t('Shared documents'),
    AssessmentRequest: t('Peer review requests'),
  };
  return labels[type] ?? type;
}

/**
 * The dashboard's Recent activity: Canvas's activity stream (announcements, discussions, messages, feedback…), newest
 * first, each opening in Courseline where it can, with the unread counts per kind on top. Token mode only; hidden
 * when Canvas refuses it, and with nothing to show while `failing` says `all`.
 */
export function ActivityCard({ courses, failing = null }: { courses: Course[]; failing?: Failing }) {
  const { source } = useAuth();
  const { stream, summary } = useActivity();
  if (source !== 'token' || stream.data === null || (failing === 'all' && !stream.data?.length)) return null;
  const names = new Map(courses.map((c) => [c.id, c.name ?? c.course_code ?? '']));

  return (
    <Card title={t('Recent activity')} className="mt-4 md:mt-6">
      {summary.data && <Summary summary={summary.data} />}
      {stream.error && !failing ? (
        <ErrorMessage error={stream.error} onRetry={stream.refetch} />
      ) : !stream.data ? (
        <Spinner />
      ) : stream.data.length === 0 ? (
        <EmptyState>{t('No recent activity.')}</EmptyState>
      ) : (
        <ul className="-mx-2 space-y-0.5">
          {stream.data.slice(0, SHOWN).map((item) => (
            <Entry key={item.id} item={item} course={item.course_id != null ? names.get(item.course_id) : undefined} />
          ))}
        </ul>
      )}
    </Card>
  );
}

function Summary({ summary }: { summary: ActivitySummary[] }) {
  const unread = summary.filter((s) => s.unread_count > 0);
  if (unread.length === 0) return null;
  return (
    <ul className="mb-3 flex flex-wrap gap-2" aria-label={t('Unread by kind')}>
      {unread.map((s) => (
        <li key={s.type} className={chipClass}>
          {t('{kind}: {n} unread', { kind: kindLabel(s.type), n: s.unread_count })}
        </li>
      ))}
    </ul>
  );
}

function Entry({ item, course }: { item: ActivityItem; course?: string }) {
  const route = activityRoute(item);
  const title = activityTitle(item) || kindLabel(item.type);
  const when = formatAgo(new Date(item.updated_at ?? item.created_at).getTime());
  const body = (
    <>
      <span className="flex min-w-0 items-center gap-2">
        {item.read_state === false && <span aria-label={t('Unread')} className="h-2 w-2 shrink-0 rounded-full bg-accent-600 dark:bg-accent-400" />}
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium">{route || !item.html_url ? title : <ExternalLabel>{title}</ExternalLabel>}</span>
          <span className="block truncate text-xs text-muted">{[kindLabel(item.type), course].filter(Boolean).join(' · ')}</span>
        </span>
      </span>
      <span className="shrink-0 text-xs text-muted">{when}</span>
    </>
  );
  const row = 'flex items-center justify-between gap-3 rounded-md px-2 py-2 hover:bg-fill';
  return (
    <li>
      {route ? (
        <Link to={route} className={row}>
          {body}
        </Link>
      ) : item.html_url ? (
        <a href={item.html_url} target="_blank" rel="noreferrer" className={row}>
          {body}
        </a>
      ) : (
        <div className={row}>{body}</div>
      )}
    </li>
  );
}
