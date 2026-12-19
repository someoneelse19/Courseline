// Settings → Account: the access tokens the student made in Canvas, and deleting one. Deleting the one Courseline uses
// signs the student out, and says so first.
import { useState } from 'react';
import type { CanvasToken } from '../../api/types';
import { useApi, useAuth } from '../../context/AuthContext';
import { useTokens } from '../../hooks/useCanvasData';
import { isTokenInUse } from '../../lib/accountSettings';
import { formatDay } from '../../lib/format';
import { buttonClass, Card, chipClass, EmptyState, ErrorMessage, Spinner } from '../../components/ui';
import { t } from '../../i18n';
import { changeProblem, OpenCanvasSettings } from './AccountShared';

export function TokensCard() {
  const { data, error, refetch } = useTokens();
  const { token: inUse, logout } = useAuth();
  const matches = (data ?? []).filter((k) => isTokenInUse(k, inUse)).length;
  return (
    <Card title={t('Access tokens')} action={<OpenCanvasSettings />}>
      <p className="-mt-1 mb-3 text-sm text-muted">{t('Each one opens your whole Canvas account to whoever has it. Delete the ones you do not use.')}</p>
      {error ? (
        <ErrorMessage error={error} onRetry={refetch} />
      ) : data === undefined ? (
        <Spinner />
      ) : data === null ? (
        <EmptyState>{t('Canvas shows your tokens only on its own settings page.')}</EmptyState>
      ) : data.length === 0 ? (
        <EmptyState>{t('None yet.')}</EmptyState>
      ) : (
        <ul className="divide-y divide-separator">
          {data.map((k) => (
            // Canvas tells tokens apart by their first characters only: when two match, either may be Courseline's.
            <TokenRow key={k.id} token={k} inUse={isTokenInUse(k, inUse)} sure={matches === 1} onDeleted={isTokenInUse(k, inUse) && matches === 1 ? logout : refetch} />
          ))}
        </ul>
      )}
    </Card>
  );
}

function TokenRow({ token: k, inUse, sure, onDeleted }: { token: CanvasToken; inUse: boolean; sure: boolean; onDeleted: () => void }) {
  const api = useApi();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const name = k.purpose?.trim() || k.visible_token || String(k.id);
  const expired = !!k.expires_at && Date.parse(k.expires_at) < Date.now();
  const remove = async () => {
    setBusy(true);
    setProblem(null);
    try {
      await api.deleteToken(k.id);
      onDeleted();
    } catch (err) {
      setProblem(changeProblem(err));
      setBusy(false);
    }
  };
  return (
    <li className="py-2.5 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 font-medium">
            <span className="truncate">{name}</span>
            {inUse && <span className={chipClass}>{sure ? t('Courseline uses this one') : t('Courseline may use this one')}</span>}
            {expired && <span className={chipClass}>{t('Expired')}</span>}
          </p>
          <p className="text-xs text-muted">
            {[
              k.purpose?.trim() ? k.visible_token : null,
              k.expires_at ? (expired ? t('Expired {date}', { date: formatDay(k.expires_at) }) : t('Expires {date}', { date: formatDay(k.expires_at) })) : t('Never expires'),
              k.last_used_at ? t('Last used {date}', { date: formatDay(k.last_used_at) }) : t('Never used'),
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
        {!asking && (
          <button type="button" onClick={() => setAsking(true)} aria-label={t('Delete {name}', { name })} className={buttonClass('ghost', 'xs')}>
            {t('Delete')}
          </button>
        )}
      </div>
      {asking && (
        <div className="mt-2 rounded-md bg-surface-2 p-3">
          <p>
            {!inUse
              ? t('Whatever uses this token stops working at once. Delete it?')
              : sure
                ? t('Courseline signs in with this token: deleting it signs you out. Delete it?')
                : t('Courseline may be signed in with this token: deleting it may sign you out. Delete it?')}
          </p>
          <div className="mt-2 flex gap-2">
            <button type="button" disabled={busy} onClick={() => void remove()} className={`${buttonClass('secondary', 'sm')} text-red-700 dark:text-red-300`}>
              {busy ? t('Deleting…') : t('Delete token')}
            </button>
            <button type="button" disabled={busy} onClick={() => setAsking(false)} className={buttonClass('ghost', 'sm')}>
              {t('Cancel')}
            </button>
          </div>
        </div>
      )}
      {problem && (
        <p role="alert" className="mt-1 text-xs text-red-700 dark:text-red-300">
          {problem}
        </p>
      )}
    </li>
  );
}
