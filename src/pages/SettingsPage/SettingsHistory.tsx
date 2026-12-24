// Settings → Account → Recent history: what the student opened lately, in Canvas (Canvas's own record, the
// last three weeks, which leaves out visits through the API) and in Courseline (its own record of the same kinds of
// screen, also three weeks, lib/visits.ts), as one list, newest first; a screen opened in both is listed once.
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { HistoryEntry } from '../../api/types';
import { ask } from '../../components/Question';
import { buttonClass, Card, ErrorMessage, ExternalLabel, rowsClass, Spinner } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useCanvasHistorySync } from '../../hooks/useCanvasData';
import { draftOwner } from '../../lib/editorHtml';
import { canvasLink, canvasLinkRoute } from '../../lib/html';
import { formatDay } from '../../lib/format';
import { listTime } from '../../lib/messages';
import { clearVisits, loadVisits, type Visit } from '../../lib/visits';
import { t } from '../../i18n';

export interface HistoryRow {
  key: string;
  title: string;
  context?: string;
  at: string;
  where: 'canvas' | 'courseline';
  /** A Courseline address, or (`external`) a Canvas one. */
  to: string;
  external?: boolean;
}

const SHORT = 8;

/**
 * The two records as one list, newest first. A Canvas entry opens in Courseline when Courseline has a screen for it
 * (an assignment, a discussion…), else in Canvas; Canvas lists a page once per visit, so each address is kept once,
 * and a screen in both records (the same Courseline address) once, at its newest visit.
 */
export function historyRows(canvas: readonly HistoryEntry[], visits: readonly Visit[], baseUrl: string | null): HistoryRow[] {
  const rows: HistoryRow[] = visits.map((v) => ({ key: `c:${v.path}`, title: v.title, context: v.context, at: v.at, where: 'courseline', to: v.path }));
  const seen = new Set<string>();
  for (const h of [...canvas].sort((a, b) => b.visited_at.localeCompare(a.visited_at))) {
    if (seen.has(h.visited_url)) continue;
    seen.add(h.visited_url);
    const link = canvasLink(h.visited_url, baseUrl);
    rows.push({
      key: `k:${h.visited_url}`,
      title: h.asset_name || h.asset_readable_category || h.visited_url,
      context: h.context_name ?? undefined,
      at: h.visited_at,
      where: 'canvas',
      ...(link ? { to: canvasLinkRoute(link) } : { to: h.visited_url, external: true }),
    });
  }
  const once = new Set<string>();
  return rows
    .sort((a, b) => b.at.localeCompare(a.at))
    .filter((r) => {
      const where = r.external ? `x:${r.to}` : r.to.replace(/\/+$/, '') || '/';
      if (once.has(where)) return false;
      once.add(where);
      return true;
    });
}

export function RecentHistory() {
  const { baseUrl, user } = useAuth();
  const canvas = useCanvasHistorySync();
  const owner = user ? draftOwner(baseUrl, user.id) : null;
  const [visits, setVisits] = useState(() => (owner ? loadVisits(owner) : []));
  const [all, setAll] = useState(false);
  const entries = canvas.record.entries;
  const rows = useMemo(() => historyRows(entries, visits, baseUrl), [entries, visits, baseUrl]);
  const shown = all ? rows : rows.slice(0, SHORT);

  return (
    <Card title={t('Recent history')}>
      <p className="-mt-1 mb-3 text-sm text-muted">
        {t('What you opened lately: in Canvas (its record keeps three weeks) and in Courseline (kept in this browser).')}
      </p>
      {/* The first read goes back three weeks, which takes Canvas a while: what is in shows meanwhile. */}
      {canvas.syncing && (
        <p className="mb-2 text-xs text-muted" role="status">
          {canvas.record.reached ? t('Reading your Canvas history… back to {date} so far.', { date: formatDay(canvas.record.reached) }) : t('Reading your Canvas history…')}
        </p>
      )}
      {canvas.error && <ErrorMessage error={canvas.error} />}
      {canvas.syncing && rows.length === 0 ? (
        <Spinner />
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted">{t('Nothing yet.')}</p>
      ) : (
        <ul className={rowsClass(2)}>
          {shown.map((r) => (
            <li key={r.key} className="flex items-baseline gap-3 py-2 text-sm">
              <span className="min-w-0 flex-1">
                {r.external ? (
                  <a href={r.to} target="_blank" rel="noopener noreferrer" className="font-medium hover:underline">
                    <ExternalLabel>{r.title}</ExternalLabel>
                  </a>
                ) : (
                  <Link to={r.to} className="font-medium hover:underline">
                    {r.title}
                  </Link>
                )}
                <span className="block truncate text-xs text-muted">
                  {[r.context, r.where === 'canvas' ? t('Opened in Canvas') : t('Opened in Courseline')].filter(Boolean).join(' · ')}
                </span>
              </span>
              <span className="shrink-0 text-xs text-muted">{listTime(r.at)}</span>
            </li>
          ))}
        </ul>
      )}
      {/* Only with a button in it: empty, its margin would make the card's bottom deeper than its top. */}
      {(rows.length > SHORT || (owner && visits.length > 0)) && (
        <div className="mt-3 flex flex-wrap gap-2">
          {rows.length > SHORT && (
            <button type="button" onClick={() => setAll(!all)} className={buttonClass('secondary', 'sm')}>
              {all ? t('Show less') : t('Show all ({n})', { n: rows.length })}
            </button>
          )}
          {owner && visits.length > 0 && (
            <button
              type="button"
              onClick={async () => {
                if (!(await ask({ text: t('Clear what Courseline remembers you opened? This cannot be undone.'), action: t('Clear') }))) return;
                clearVisits(owner);
                setVisits([]);
              }}
              className={buttonClass('ghost', 'sm')}
            >
              {t('Clear Courseline’s record')}
            </button>
          )}
        </div>
      )}
    </Card>
  );
}
