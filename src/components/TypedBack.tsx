import { t } from '../i18n';
import { discardFirst } from './Question';
import { linkClass } from './ui';

/**
 * Says that a form opened with what was typed in it before (`useUnsaved`), with Discard to start over. `changed` is what to
 * say when the form would otherwise start from something else than it did then.
 */
export function TypedBack({ back, failed, restart, changed, className = '' }: { back: 'same' | 'changed' | null; failed: boolean; restart: () => void; changed?: string; className?: string }) {
  if (!back) return null;
  return (
    <p role="status" className={`text-sm text-muted ${className}`}>
      {(back === 'changed' && changed) || t('What you typed before is back.')} {failed && `${t('It could not be sent to Canvas.')} `}
      <button type="button" onClick={() => discardFirst(true, restart)} className={linkClass}>
        {t('Discard')}
      </button>
    </p>
  );
}

/** For a change to something that is in Canvas already. */
export const changedInCanvas = () => t('What you typed before is back, but this was changed in Canvas since then. Saving replaces that change.');
