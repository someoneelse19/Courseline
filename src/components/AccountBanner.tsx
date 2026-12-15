import { useState } from 'react';
import type { AccountNotification } from '../api/types';
import { useApi } from '../context/AuthContext';
import { useAccountNotifications } from '../hooks/useCanvasData';
import { t } from '../i18n';
import { HtmlContent } from './HtmlContent';
import { UiIcon } from './icons';
import { RemoveButton } from './ui';

const TONES: Record<string, string> = {
  warning: 'bg-amber-50 text-amber-900 dark:bg-amber-950/60 dark:text-amber-100',
  error: 'bg-red-50 text-red-900 dark:bg-red-950/60 dark:text-red-100',
};
const DEFAULT_TONE = 'bg-accent-50 text-accent-900 dark:bg-accent-950 dark:text-accent-100';

/**
 * The school's announcements to everyone (GET /accounts/self/account_notifications), above every screen. Dismissing
 * one closes it for this student in Canvas too. Token mode only; nothing when Canvas refuses.
 */
export function AccountBanner() {
  const api = useApi();
  const { data, refetch } = useAccountNotifications();
  const [closed, setClosed] = useState<Set<number>>(new Set());
  const shown = (data ?? []).filter((n) => !closed.has(n.id));
  if (shown.length === 0) return null;

  const dismiss = (n: AccountNotification) => {
    setClosed((s) => new Set(s).add(n.id));
    // If Canvas does not save it, the banner comes back on the next load: nothing else to tell the student.
    api.dismissAccountNotification(n.id).then(refetch, () => {});
  };

  return (
    <div className="space-y-2 px-4 pt-4 md:px-6" role="region" aria-label={t('School announcements')}>
      {shown.map((n) => (
        <div key={n.id} className={`flex items-start gap-3 rounded-xl p-3 text-sm ${TONES[n.icon ?? ''] ?? DEFAULT_TONE}`}>
          {(n.icon === 'warning' || n.icon === 'error') && <UiIcon name="warning" className="mt-0.5 h-4 w-4 shrink-0" />}
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{n.subject}</p>
            <HtmlContent html={n.message} />
          </div>
          <RemoveButton label={t('Dismiss {name}', { name: n.subject })} onClick={() => dismiss(n)} />
        </div>
      ))}
    </div>
  );
}
