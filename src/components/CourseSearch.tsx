// account-search: "Search this course" in the course header. A button that opens a panel with a search field; the
// results (useCourseSearch: Canvas Smart Search, else Courseline's word search) open in the app: pages on the Pages
// tab (?page=), assignments, announcements and discussions on their own screens, files in the file viewer.
import { useEffect, useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { useFileViewer } from '../context/FileViewerContext';
import { useCourseSearch } from '../hooks/useCanvasData';
import type { CourseSearchKind, CourseSearchResult } from '../lib/courseSearch';
import { UiIcon } from './icons';
import { buttonClass, Card, chipClass, EmptyState, ErrorMessage, fieldClass, iconButtonClass, Spinner } from './ui';
import { t } from '../i18n';

const KIND_LABELS: Record<CourseSearchKind, () => string> = {
  syllabus: () => t('Syllabus'),
  page: () => t('Page'),
  assignment: () => t('Assignment'),
  announcement: () => t('Announcement'),
  discussion: () => t('Discussion'),
  file: () => t('File'),
};

/** The typed text, once it has stopped changing for `ms`. */
function useSettled(value: string, ms = 350): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return settled;
}

export function CourseSearch({ courseId }: { courseId: number }) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className={`-mt-2 mb-4 inline-flex items-center gap-1.5 ${buttonClass('ghost', 'sm')}`}>
        <UiIcon name="search" />
        {t('Search this course')}
      </button>
    );
  }
  return <SearchPanel courseId={courseId} onClose={() => setOpen(false)} />;
}

function SearchPanel({ courseId, onClose }: { courseId: number; onClose: () => void }) {
  const fieldId = useId();
  const [text, setText] = useState('');
  const query = useSettled(text).trim();
  const { data, error, refetch } = useCourseSearch(courseId, query);
  const typing = text.trim() !== query;

  return (
    <Card
      className="mb-4"
      title={t('Search this course')}
      action={
        <button type="button" onClick={onClose} className={iconButtonClass('sm')} aria-label={t('Close')} title={t('Close')}>
          <UiIcon name="close" />
        </button>
      }
    >
      <label htmlFor={fieldId} className="sr-only">
        {t('Search this course')}
      </label>
      <input
        id={fieldId}
        type="search"
        autoFocus
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => e.key === 'Escape' && onClose()}
        placeholder={t('Search…')}
        className={`w-full px-3 py-2 ${fieldClass}`}
      />
      {query &&
        (error ? (
          <div className="mt-3">
            <ErrorMessage error={error} onRetry={refetch} />
          </div>
        ) : !data || typing ? (
          <Spinner label={t('Searching…')} />
        ) : (
          <SearchResults results={data.results} via={data.via} onOpen={onClose} />
        ))}
    </Card>
  );
}

function SearchResults({ results, via, onOpen }: { results: CourseSearchResult[]; via: 'smart' | 'local'; onOpen: () => void }) {
  const { openFile } = useFileViewer();
  return (
    <>
      {results.length ? (
        <ul className="mt-3 divide-y divide-separator">
          {results.map((r, i) => (
            <li key={`${r.kind}:${r.to ?? r.file?.url}:${i}`} className="py-2.5">
              <div className="flex items-center gap-2">
                <span className={chipClass}>{KIND_LABELS[r.kind]()}</span>
                {r.file ? (
                  <button
                    type="button"
                    onClick={() => {
                      openFile(r.file!.url, r.file!.name);
                      onOpen();
                    }}
                    className="text-left font-medium hover:underline"
                  >
                    {r.file.name}
                  </button>
                ) : (
                  <Link to={r.to!} onClick={onOpen} className="font-medium hover:underline">
                    {r.kind === 'syllabus' ? t('Syllabus') : r.title}
                  </Link>
                )}
              </div>
              {r.snippet && r.kind !== 'file' && <p className="mt-1 line-clamp-2 text-sm text-muted">{r.snippet}</p>}
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState>{t('Nothing in this course matches your search.')}</EmptyState>
      )}
      <p className="mt-2 text-xs text-muted">
        {via === 'smart' ? t('Found by Canvas Smart Search.') : t('Searched the syllabus, pages, assignments, announcements, discussions and file names.')}
      </p>
    </>
  );
}
