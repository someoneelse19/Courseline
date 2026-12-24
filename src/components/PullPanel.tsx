import { usePull, type PullRow } from '../context/PullContext';
import { estimateSeconds } from '../extension/pullPlan';
import { t, tn } from '../i18n';
import { actionsClass, buttonClass } from './ui';
import { UiIcon } from './icons';

const button = buttonClass();
const primary = buttonClass('primary');

function RowLine({ row }: { row: PullRow }) {
  const tone =
    row.state === 'error' ? 'text-red-700 dark:text-red-300' : row.state === 'done' ? 'text-label' : 'text-muted';
  const samples = row.items.flatMap((i) => i.sample).slice(0, 3);
  return (
    <li className={`flex gap-2 py-1 text-xs ${tone}`}>
      <span aria-hidden="true" className="grid h-4 w-4 shrink-0 place-items-center">
        {row.state === 'done' ? (
          <UiIcon name="check" className="h-3.5 w-3.5" />
        ) : row.state === 'error' ? (
          <UiIcon name="warning" className="h-3.5 w-3.5" />
        ) : row.state === 'visiting' ? (
          <span className="h-3 w-3 animate-spin rounded-full border-2 border-current border-t-transparent" />
        ) : (
          <span className="h-1 w-1 rounded-full bg-current" />
        )}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{row.step.label}</p>
        {row.state === 'visiting' && <p>{t('Loading in the background…')}</p>}
        {row.state === 'error' && <p>{row.error}</p>}
        {row.state === 'done' && (
          <p className="truncate">
            {row.captured > 0 ? tn(row.captured, '{n} response', '{n} responses') : t('No data on this page')}
            {samples.length > 0 && ` · ${samples.join(', ')}`}
          </p>
        )}
      </div>
    </li>
  );
}

/**
 * The preview and the confirmation, inside the app. Bottom-right, never blocks the page. Phases: confirm (the plan,
 * Start and Cancel), running (a live line per page, Stop), done (what happened).
 */
export function PullPanel() {
  const { state, setDepth, start, stop, close, requestDeepSync } = usePull();
  if (!state) return null;

  const done = state.rows.filter((r) => r.state === 'done' || r.state === 'error').length;
  const total = state.rows.length;
  const saved = state.rows.reduce((n, r) => n + r.captured, 0);
  const failed = state.rows.filter((r) => r.state === 'error').length;
  const empty = state.rows.filter((r) => r.state === 'done' && r.captured === 0).length;

  return (
    <aside
      role="dialog"
      aria-label={state.title}
      className="fixed bottom-[calc(1rem+var(--safe-bottom))] right-4 z-50 w-[min(24rem,calc(100vw-2rem))] rounded-xl border border-separator bg-surface p-4 shadow-lg"
    >
      <h2 className="text-sm font-semibold">{state.title}</h2>

      {state.phase === 'confirm' && (
        <div className="mt-2 space-y-3 text-sm">
          <p className="text-muted">
            {state.planCount === null
              ? t('Working out which pages to open…')
              : tn(
                  state.planCount,
                  'This will open {n} Canvas page, in a background tab of this window. It closes itself. About {min} min. The page opens as if you had visited it, so Canvas may record the visit (for example marking items as viewed).',
                  'This will open {n} Canvas pages, a few at a time, in background tabs of this window. Each closes itself. About {min} min. Pages open as if you had visited them, so Canvas may record the visits (for example marking items as viewed).',
                  { min: Math.max(1, Math.round(estimateSeconds(state.planCount) / 60)) },
                )}
          </p>
          {state.followsLinks && state.planCount !== null && (
            <p className="text-xs text-muted">
              {t('Then it opens every page those link to, and the pages linked from them, until nothing new turns up. Stop works at any time.')}
            </p>
          )}
          {state.depthChoice && (
            <label className="flex items-start gap-2 text-xs">
              <input type="checkbox" checked={state.depth === 'essential'} onChange={(e) => setDepth(e.target.checked ? 'essential' : 'everything')} className="mt-0.5" />
              <span>{t('Essentials only (faster): assignments, grades, units, pages and files; no linked pages')}</span>
            </label>
          )}
          {state.message && <p role="alert" className="text-xs text-red-700 dark:text-red-300">{state.message}</p>}
          <div className={actionsClass}>
            <button type="button" className={button} onClick={close}>
              {t('Cancel')}
            </button>
            <button type="button" className={primary} disabled={state.planCount === null} onClick={start}>
              {t('Start')}
            </button>
          </div>
        </div>
      )}

      {state.phase === 'running' && (
        <div className="mt-2 space-y-2">
          <div className="h-1.5 overflow-hidden rounded-full bg-fill-strong">
            <div className="h-full bg-accent-600 transition-[width]" style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
          </div>
          <p role="status" className="text-xs text-muted">
            {t('Page {done} of {total}', { done: Math.min(done + 1, total), total })}
            {state.message ? ` · ${state.message}` : ''}
          </p>
          <ul className="max-h-56 overflow-auto" aria-live="polite">
            {state.rows.map((r) => (
              <RowLine key={r.step.url + r.step.label} row={r} />
            ))}
          </ul>
          <button type="button" className={button} onClick={stop}>
            {t('Stop')}
          </button>
        </div>
      )}

      {state.phase === 'done' && (
        <div className="mt-2 space-y-2 text-sm">
          <p role="status">
            {state.cancelled ? t('Stopped.') : t('Done.')}{' '}
            {total > 0 && t('Visited {done} of {total} pages and saved {n} responses.', { done, total, n: saved })}
          </p>
          {state.message && <p role="alert" className="text-xs text-red-700 dark:text-red-300">{state.message}</p>}
          {empty > 0 && (
            <p className="text-xs text-muted">
              {t('{n} pages showed no data. They may be hidden in that course, or you may be signed out of Canvas.', { n: empty })}
            </p>
          )}
          {failed > 0 && <p className="text-xs text-red-700 dark:text-red-300">{t('{n} failed to load.', { n: failed })}</p>}
          <ul className="max-h-40 overflow-auto">
            {state.rows.map((r) => (
              <RowLine key={r.step.url + r.step.label} row={r} />
            ))}
          </ul>
          {state.remaining !== null && state.remaining > 0 && (
            <p className="text-xs text-muted">
              {tn(state.remaining, '{n} more linked page has not been opened yet (assignment instructions, page bodies, discussions…).', '{n} more linked pages have not been opened yet (assignment instructions, page bodies, discussions…).')}
            </p>
          )}
          <div className={actionsClass}>
            <button type="button" className={state.remaining ? button : primary} onClick={close}>
              {t('Close')}
            </button>
            {state.remaining !== null && state.remaining > 0 && !state.cancelled && (
              <button type="button" className={primary} onClick={requestDeepSync}>
                {t('Pull linked pages')}
              </button>
            )}
          </div>
        </div>
      )}
    </aside>
  );
}
