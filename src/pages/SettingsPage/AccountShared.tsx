// Small pieces the Settings → Account and Notifications tabs share: the refusal check and the
// "Open in Canvas" link.
import { CanvasApiError } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { ExternalLabel, linkClass } from '../../components/ui';
import { t } from '../../i18n';

/** Canvas refused because the school does not allow it (as opposed to a network or server failure). */
export const refusedByCanvas = (err: unknown) => err instanceof CanvasApiError && (err.kind === 'forbidden' || err.kind === 'unauthorized');

/** Why a change did not go through, to show by it: the school does not allow it, or what Canvas said. */
export const changeProblem = (err: unknown): string =>
  refusedByCanvas(err) ? t('Canvas did not allow this change. Your school decides what can be changed.') : err instanceof Error ? err.message : String(err);

/** "Open in Canvas" to the student's own Canvas settings page, where the school's rules are applied as Canvas sees fit. */
export function OpenCanvasSettings({ path = '/profile/settings' }: { path?: string }) {
  const { baseUrl } = useAuth();
  return (
    // On a phone only its icon, so the card's title keeps the row (the words are still there for a screen reader).
    <a href={`${baseUrl ?? ''}${path}`} target="_blank" rel="noreferrer" title={t('Open in Canvas')} className={`shrink-0 text-sm whitespace-nowrap max-md:-m-2 max-md:p-2 ${linkClass}`}>
      <ExternalLabel>
        <span className="max-md:sr-only">{t('Open in Canvas')}</span>
      </ExternalLabel>
    </a>
  );
}
