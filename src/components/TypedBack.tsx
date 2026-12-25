import { getLocale, t } from '../i18n';
import { keyDate } from '../lib/calendar';
import { discardFirst } from './Question';
import { linkClass } from './ui';

/**
 * Says that a form opened with what was typed in it before (`useUnsaved`), with Discard to start over (`restart` also clears
 * the form's error, which was about that text). `changed` is what to
 * say when the form would otherwise start from something else than it did then; `day` ("2026-10-14"), the day it is on when
 * that is not the one the form was opened for. `busy`: it is being sent, so it cannot be discarded.
 */
export function TypedBack({ back, failed, restart, changed, day, busy, className = '' }: { back: 'same' | 'changed' | null; failed: boolean; restart: () => void; changed?: string; day?: string; busy?: boolean; className?: string }) {
  if (!back) return null;
  return (
    <p role="status" className={`text-sm text-muted ${className}`}>
      {(back === 'changed' && changed) || t('What you typed before is back.')} {day && `${t('It is on {day}.', { day: keyDate(day).toLocaleDateString(getLocale(), { weekday: 'long', month: 'long', day: 'numeric' }) })} `}
      {failed && `${t('It could not be sent to Canvas.')} `}
      <button type="button" disabled={busy} onClick={() => discardFirst(true, restart)} className={linkClass}>
        {t('Discard')}
      </button>
    </p>
  );
}

/** For a change to something that is in Canvas already. */
export const changedInCanvas = () => t('What you typed before is back, but this was changed in Canvas since then. Saving replaces that change.');
