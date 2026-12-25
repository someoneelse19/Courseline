import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { t } from '../i18n';
import { useUnsentOfOthers } from '../lib/unsent';
import { linkClass } from './ui';

/**
 * Above every screen: this tab went on as another student who signed in in another tab, or the one before typed something
 * here that was not sent (lib/unsent.ts). Never what, or who.
 */
export function UnsentNote({ owner }: { owner: string | null }) {
  const others = useUnsentOfOthers(owner);
  const [seen, setSeen] = useState(false);
  const { switched } = useAuth();
  if (!(others || switched) || seen) return null;
  return (
    <p role="status" className="border-b border-separator bg-fill px-4 py-2 text-sm">
      {switched && `${t('Another student signed in in another tab, so this tab is theirs now too.')} `}
      {others && `${t('The student signed in here before typed something that was not sent. It comes back when they sign in again in this tab.')} `}
      <button type="button" onClick={() => setSeen(true)} className={linkClass}>
        {t('OK')}
      </button>
    </p>
  );
}
