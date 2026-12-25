import { Link, useLocation } from 'react-router-dom';
import { CanvasApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useUp } from '../context/TrailContext';
import { useFolder } from '../hooks/useCanvasData';
import { FileRows } from './FileRows';
import { FolderRows, folderTrail } from './FolderRows';
import { cardClass, EmptyCard, EmptyState, ErrorMessage, linkClass, Spinner } from './ui';
import { UiIcon } from './icons';
import { t } from '../i18n';

// The course Files tab's folder view (?view=folders&folder=<id>): the Files area as the teacher arranged it, one
// folder at a time, like My files. The search box filters the open folder. Token mode: the extension has no folders.

/** Where a folder of this view opens: the same tab, in folder view. */
export const folderHref = (folderId: number) => `?view=folders&folder=${folderId}`;

export function CourseFolders({ courseId, folderId, query }: { courseId: number; folderId: number | null; query: string }) {
  const { source } = useAuth();
  const token = source === 'token';
  const { data, error, refetch } = useFolder(`courses/${courseId}`, folderId, token);
  const names = data ? folderTrail(data.folder, t('Course files')) : [];
  const parent = data?.folder.parent_folder_id;
  const upTo = parent == null ? null : names.length > 2 ? folderHref(Number(parent)) : '?view=folders';
  const { pathname } = useLocation();
  const goUp = useUp(upTo && pathname + upTo);

  if (!token) return <EmptyCard>{t('Folders need a Canvas access token.')}</EmptyCard>;
  if (error instanceof CanvasApiError && ['forbidden', 'unauthorized', 'not_found'].includes(error.kind))
    return <EmptyCard>{t('This course hides its Files area, so its folders cannot be shown. Its files are still listed by unit.')}</EmptyCard>;
  if (error) return <ErrorMessage error={error} onRetry={refetch} />;
  if (!data) return <Spinner />;

  const q = query.trim().toLowerCase();
  const folders = data.folders.filter((f) => !q || f.name.toLowerCase().includes(q));
  const files = data.files.filter((f) => !f.hidden && (!q || f.display_name.toLowerCase().includes(q)));

  return (
    <div className={`${cardClass} p-4`}>
      {/* The list under it starts 10 px higher than it looks (rowsClass), so the gap is wide and the link's taps reach mostly up. */}
      <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
        {upTo !== null && (
          <Link to={upTo} onClick={goUp} className={`relative inline-flex items-center gap-0.5 pointer-coarse:after:absolute pointer-coarse:after:-inset-x-2 pointer-coarse:after:-bottom-1.5 pointer-coarse:after:-top-2.5 pointer-coarse:after:content-[''] ${linkClass}`}>
            <UiIcon name="chevronLeft" />
            {names[names.length - 2]}
          </Link>
        )}
        <span className="min-w-0 truncate font-semibold">{names.join(' / ')}</span>
      </div>
      {folders.length === 0 && files.length === 0 ? (
        <EmptyState>{q ? t('Nothing matches.') : t('This folder is empty.')}</EmptyState>
      ) : (
        <>
          {folders.length > 0 && <FolderRows folders={folders} hrefFor={folderHref} />}
          {files.length > 0 && (
            <div className={folders.length > 0 ? 'mt-5 border-t border-separator pt-2.5' : ''}>
              <FileRows files={files} />
            </div>
          )}
        </>
      )}
    </div>
  );
}
