import { t } from '../i18n';
import { UiIcon } from './icons';
import { barButton } from './Sheet';
import { buttonClass, linkClass } from './ui';

/**
 * "Open in Canvas", in a new tab: a small link in a card, or with `button` the gray button of a page's title row (only
 * its icon on a phone). `inText`: in a sentence, at its size. `iconOnPhone`: a link beside a title that needs the room.
 * `inBar`: the round icon button of a phone screen's bar (Sheet.tsx). The words stay for a screen reader.
 */
export function OpenInCanvas({ href, button, inText, iconOnPhone, inBar }: { href: string; button?: boolean; inText?: boolean; iconOnPhone?: boolean; inBar?: boolean }) {
  const short = button || iconOnPhone;
  const look = inBar ? barButton : button ? `${buttonClass()} max-md:h-9 max-md:w-9 max-md:p-0` : `shrink-0 ${inText ? '' : 'text-xs'} ${iconOnPhone ? 'max-md:-m-2 max-md:p-2' : ''} ${linkClass}`;
  return (
    <a href={href} target="_blank" rel="noreferrer" title={t('Open in Canvas')} className={look}>
      {/* data-leave-label: it says that it leaves, so it opens without asking first (context/LeaveContext.tsx). */}
      <span data-leave-label className="inline-flex items-center gap-1 whitespace-nowrap">
        <span className={inBar ? 'sr-only' : short ? 'max-md:sr-only' : ''}>{t('Open in Canvas')}</span>
        <UiIcon name="newWindow" className={inBar ? undefined : short ? 'h-3.5 w-3.5 max-md:h-4 max-md:w-4' : 'h-3.5 w-3.5'} />
      </span>
    </a>
  );
}
