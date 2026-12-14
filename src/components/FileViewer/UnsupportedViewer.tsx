import { buttonClass } from '../ui';
import { t } from '../../i18n';
import { UiIcon } from '../icons';

export function UnsupportedViewer({ fileUrl, fileName, note }: { fileUrl: string; fileName: string; note?: string }) {
  return (
    <div className="flex flex-col items-center gap-3 p-6 rounded-lg bg-fill">
      <UiIcon name="file" className="h-10 w-10 text-faint" />
      <p className="text-sm text-muted">{fileName}</p>
      {note && <p className="max-w-md text-center text-xs text-muted">{note}</p>}
      <a
        href={fileUrl}
        download={fileName}
        className={buttonClass('primary', 'lg')}
      >
        {t('Download file')}
      </a>
    </div>
  );
}
