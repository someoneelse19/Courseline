import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useCanvasTab } from '../hooks/useCanvasTab';
import { t } from '../i18n';
import { UiIcon, type UiIconName } from './icons';
import { TabBlocked } from './ui';

// A quiz or an external tool drawn like a file card (components/Attachments.tsx): a kind icon, the name and a detail
// line, opening in a new tab (lib/canvasTab.ts) since Canvas will not let it be shown inside Courseline. With `to`, it
// opens that screen of Courseline's instead (a classic quiz, taken here).

export function ToolCard({ url, to, name, icon, detail, aside }: { url: string; to?: string; name: string; icon: UiIconName; detail?: string; aside?: ReactNode }) {
  const { open, blocked } = useCanvasTab();
  const cardClass = 'flex w-full min-w-[12rem] items-center gap-2.5 rounded-xl bg-fill px-3 py-2 text-left transition-colors hover:bg-fill-strong';
  if (to)
    return (
      <Link to={to} className={cardClass}>
        <span className="text-accent-600 dark:text-accent-400">
          <UiIcon name={icon} className="h-6 w-6" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-xs font-medium">{name}</span>
          {detail && <span className="block text-[11px] text-muted">{detail}</span>}
        </span>
        {aside}
      </Link>
    );
  return (
    <div>
      <button
        type="button"
        onClick={() => open(url, { clear: true })}
        title={t('Opens in a new tab')}
        className={cardClass}
      >
        <span className="text-accent-600 dark:text-accent-400">
          <UiIcon name={icon} className="h-6 w-6" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-xs font-medium">{name}</span>
          <span className="block text-[11px] text-muted">{detail ?? t('Opens in a new tab')}</span>
        </span>
        {aside}
        <span className="text-faint">
          <UiIcon name="newWindow" />
        </span>
      </button>
      {blocked && <div className="mt-2"><TabBlocked /></div>}
    </div>
  );
}
