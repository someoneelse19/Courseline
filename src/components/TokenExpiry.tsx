import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { getLocale, t, tn } from '../i18n';
import { dayFromToday, expiryWarning, saveTokenExpiry, TOKEN_MAX_DAYS, useTokenExpiry } from '../lib/tokenExpiry';
import { UiIcon } from './icons';
import { buttonClass, fieldClass, RemoveButton } from './ui';

const dayLabel = (day: string) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(getLocale(), { month: 'short', day: 'numeric', year: 'numeric' });
};

/** The sign-in form's "Token expires on": optional, for the reminder a week before. */
export function TokenExpiryInput({ value, onChange }: { value: string; onChange: (day: string) => void }) {
  return (
    <label className="block text-sm font-medium">
      {t('Token expires on (optional)')}
      <input type="date" className={`mt-1 w-full px-3 py-2 ${fieldClass}`} value={value} min={dayFromToday(0)} onChange={(e) => onChange(e.target.value)} />
      <span className="mt-1 block text-xs font-normal text-muted">
        {t('Canvas shows it next to the token. Student tokens last at most {n} days. Courseline reminds you a week before.', { n: TOKEN_MAX_DAYS })}
      </span>
    </label>
  );
}

/** Above every screen, from a week before the token expires: say so, and where to get a new one. */
export function TokenExpiryBanner() {
  const { source } = useAuth();
  const day = useTokenExpiry();
  const [closed, setClosed] = useState(false);
  const left = expiryWarning(day);
  if (source !== 'token' || closed || left === null || !day) return null;
  const text =
    left < 0
      ? t('Your access token expired on {day}. Make a new one in Canvas (Account → Settings) and sign in with it.', { day: dayLabel(day) })
      : left === 0
        ? t('Your access token expires today. Make a new one in Canvas (Account → Settings) and sign in with it.')
        : tn(left, 'Your access token expires tomorrow ({day}). Make a new one in Canvas (Account → Settings) and sign in with it.', 'Your access token expires in {n} days ({day}). Make a new one in Canvas (Account → Settings) and sign in with it.', { day: dayLabel(day) });
  return (
    <div role="status" className="flex items-start gap-2 bg-amber-50 px-4 py-2.5 text-sm text-amber-900 dark:bg-amber-950/60 dark:text-amber-100">
      <UiIcon name="warning" className="mt-0.5 h-4 w-4 shrink-0" />
      <p className="min-w-0 flex-1">
        {text}{' '}
        <Link to="/settings?tab=connection" className="font-medium underline">
          {t('Settings → Connection')}
        </Link>
      </p>
      <RemoveButton onClick={() => setClosed(true)} label={t('Dismiss')} />
    </div>
  );
}

/** Settings → Connection: the day the token expires, changeable (or cleared) at any time. */
export function TokenExpirySetting() {
  const day = useTokenExpiry();
  const [draft, setDraft] = useState(day ?? '');
  const changed = draft !== (day ?? '');
  return (
    <div className="mt-4 border-t border-separator pt-4">
      <p className="text-sm">
        {day ? t('The token expires on {day}.', { day: dayLabel(day) }) : t('Courseline does not know when this token expires, so it cannot remind you.')}
      </p>
      <div className="mt-2 flex flex-wrap items-end gap-2">
        <input type="date" aria-label={t('Token expires on')} className={`px-3 py-1.5 ${fieldClass}`} value={draft} onChange={(e) => setDraft(e.target.value)} />
        <button type="button" disabled={!changed} onClick={() => saveTokenExpiry(draft || null)} className={buttonClass('secondary', 'sm')}>
          {t('Save')}
        </button>
      </div>
    </div>
  );
}
