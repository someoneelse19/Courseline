// account-search: "Search this course", a field at the right of the course header's title row (SearchBox). Typing shows the
// results (useCourseSearch: Canvas Smart Search, else Courseline's word search) in a panel under the field; they open
// in the app: pages on the Pages tab (?page=), assignments, announcements and discussions on their own screens, files
// in the file viewer.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useFileViewer } from '../context/FileViewerContext';
import { useCourseSearch } from '../hooks/useCanvasData';
import type { CourseSearchKind, CourseSearchResult } from '../lib/courseSearch';
import { SearchBox } from './SearchBox';
import { chipClass, EmptyState, ErrorMessage, Spinner } from './ui';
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
  const [text, setText] = useState('');
  const query = useSettled(text).trim();
  const { data, error, refetch } = useCourseSearch(courseId, query);
  const typing = text.trim() !== query;

  return (
    <SearchBox label={t('Search this course')} text={text} onText={setText}>
      {(done) =>
        error ? (
          <ErrorMessage error={error} onRetry={refetch} />
        ) : !data || typing ? (
          <Spinner label={t('Searching…')} />
        ) : (
          <SearchResults results={data.results} via={data.via} onOpen={done} />
        )
      }
    </SearchBox>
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
