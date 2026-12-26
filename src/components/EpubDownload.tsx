// Files tab → Offline copy: Canvas makes an ePub of the course (its pages, assignments and other content, as Canvas's
// own "Download course content" does) for the student to read without a connection. Shown only for a course Canvas
// offers it for (the school's ePub export on); while Canvas makes the copy it is asked about again every few seconds.

import { useEffect, useState } from 'react';
import type { EpubCourse, EpubExport } from '../api/types';
import { useApi } from '../context/AuthContext';
import { useQueryStore } from '../context/DataContext';
import { useEpubCourses } from '../hooks/useCanvasData';
import { EPUB_POLL_MS, epubStatus, withEpubCopy } from '../lib/epub';
import { formatDay } from '../lib/format';
import { t } from '../i18n';
import { buttonClass, cardClass, ExternalLabel } from './ui';

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

export function EpubDownload({ courseId }: { courseId: number }) {
  const api = useApi();
  const store = useQueryStore();
  const list = useEpubCourses();
  const entry = list.data?.find((c) => c.id === courseId);
  const copy = entry?.epub_export ?? null;
  const status = epubStatus(copy);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const copyId = copy?.id;
  useEffect(() => {
    if (status !== 'making' || copyId === undefined || error) return;
    const save = (next: EpubExport | null) => store.update<EpubCourse[]>('epubCourses', (l) => withEpubCopy(l, courseId, next));
    const timer = setInterval(() => {
      api.getEpubExport(courseId, copyId).then((next) => next && save(next), (err) => setError(message(err)));
    }, EPUB_POLL_MS);
    return () => clearInterval(timer);
  }, [status, copyId, error, courseId, api, store]);

  if (!entry) return null;

  const start = async () => {
    setBusy(true);
    setError(null);
    try {
      const next = await api.startEpubExport(courseId);
      if (next) store.update<EpubCourse[]>('epubCourses', (l) => withEpubCopy(l, courseId, next));
      else list.refetch();
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={`${cardClass} mt-4 p-4 md:mt-6`} aria-label={t('Offline copy')}>
      <h2 className="text-sm font-semibold">{t('Offline copy')}</h2>
      <p className="mt-1 text-xs text-muted">{t('Canvas can make an ePub of this course, with its pages, assignments and other content, to read without a connection.')}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        {status === 'making' && (
          <span role="status" className="text-muted">
            {t('Canvas is making the ePub. This can take a few minutes.')}
          </span>
        )}
        {status === 'ready' && copy?.attachment?.url && (
          <>
            <a href={copy.attachment.url} target="_blank" rel="noreferrer" className={buttonClass('primary', 'sm')}>
              <ExternalLabel>{t('Download the ePub')}</ExternalLabel>
            </a>
            {copy.created_at && <span className="text-xs text-muted">{t('Made {date}', { date: formatDay(copy.created_at) })}</span>}
          </>
        )}
        {status === 'failed' && <span className="text-red-600 dark:text-red-400">{t('Canvas could not make the ePub.')}</span>}
        {status !== 'making' && (
          <button type="button" disabled={busy} onClick={() => void start()} className={buttonClass(status === 'ready' ? 'secondary' : 'primary', 'sm')}>
            {status === 'ready' ? t('Make a new copy') : status === 'failed' ? t('Try again') : t('Make an ePub')}
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-2 text-xs text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
    </section>
  );
}
