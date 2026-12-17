// account-search: "Search this course", a field at the right of the course header's title row. Typing shows the
// results (useCourseSearch: Canvas Smart Search, else Courseline's word search) in a panel under the field; they open
// in the app: pages on the Pages tab (?page=), assignments, announcements and discussions on their own screens, files
// in the file viewer. Esc or a click outside closes the panel; opening a result clears the field.
import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useFileViewer } from '../context/FileViewerContext';
import { useCourseSearch } from '../hooks/useCanvasData';
import type { CourseSearchKind, CourseSearchResult } from '../lib/courseSearch';
import { UiIcon } from './icons';
import { cardClass, chipClass, EmptyState, ErrorMessage, fieldClass, Spinner } from './ui';
import { t } from '../i18n';
import { useSettled } from '../hooks/useSettled';

const KIND_LABELS: Record<CourseSearchKind, () => string> = {
  syllabus: () => t('Syllabus'),
  page: () => t('Page'),
  assignment: () => t('Assignment'),
  announcement: () => t('Announcement'),
  discussion: () => t('Discussion'),
  file: () => t('File'),
};

export function CourseSearch({ courseId }: { courseId: number }) {
  const fieldId = useId();
  const box = useRef<HTMLDivElement>(null);
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const query = useSettled(text).trim();
  const { data, error, refetch } = useCourseSearch(courseId, query);
  const typing = text.trim() !== query;

  // A click or tap outside the field and its panel closes the panel (the text stays, to come back to).
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);

  const done = () => {
    setText('');
    setOpen(false);
  };

  return (
    <div ref={box} className="relative w-full sm:w-64">
      <label htmlFor={fieldId} className="sr-only">
        {t('Search this course')}
      </label>
      <span aria-hidden className="pointer-events-none absolute inset-y-0 left-2.5 flex items-center text-muted">
        <UiIcon name="search" />
      </span>
      <input
        id={fieldId}
        type="search"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key !== 'Escape') return;
          if (open && text) return setOpen(false);
          setText('');
          e.currentTarget.blur();
        }}
        placeholder={t('Search this course')}
        className={`w-full py-1.5 pl-8 pr-3 text-sm ${fieldClass}`}
      />
      {open && query && (
        <div className={`absolute right-0 top-full z-30 mt-2 max-h-[min(28rem,60vh)] w-[min(28rem,calc(100vw-2rem))] overflow-y-auto overscroll-contain p-3 shadow-lg ${cardClass}`}>
          {error ? (
            <ErrorMessage error={error} onRetry={refetch} />
          ) : !data || typing ? (
            <Spinner label={t('Searching…')} />
          ) : (
            <SearchResults results={data.results} via={data.via} onOpen={done} />
          )}
        </div>
      )}
    </div>
  );
}

function SearchResults({ results, via, onOpen }: { results: CourseSearchResult[]; via: 'smart' | 'local'; onOpen: () => void }) {
  const { openFile } = useFileViewer();
  return (
    <>
      {results.length ? (
        <ul className="divide-y divide-separator">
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
