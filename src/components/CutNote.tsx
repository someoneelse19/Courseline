import { isCut } from '../api/cutList';
import { t } from '../i18n';

/**
 * Under a list Canvas had more of than Courseline read (`isCut`: a list longer than getAll's 50 pages, about 5,000
 * entries): says that some are not shown, so a long list never looks complete when it is not. Nothing otherwise.
 */
export function CutNote({ list, canvasUrl }: { list: unknown; canvasUrl?: string | null }) {
  if (!isCut(list)) return null;
  return (
    <p role="note" className="mt-3 rounded-lg bg-fill px-3 py-2 text-xs text-muted">
      {t('This list is longer than Courseline can load, so some of it is not shown.')}{' '}
      {canvasUrl && (
        <a href={canvasUrl} target="_blank" rel="noopener noreferrer" className="font-medium text-accent-700 hover:underline dark:text-accent-300">
          {t('See all of it in Canvas')}
        </a>
      )}
    </p>
  );
}
