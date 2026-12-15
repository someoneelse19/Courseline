import { Link, useSearchParams } from 'react-router-dom';
import type { Folder } from '../api/types';
import { FileRows } from '../components/FileRows';
import { navIcons, UiIcon } from '../components/icons';
import { BackLink, Card, EmptyState, ErrorMessage, ExternalLabel, PageTitle, Spinner } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useMyFolder } from '../hooks/useCanvasData';
import { t, tn } from '../i18n';

// courses-groups: "My files" (/files), the student's own Canvas files, one folder at a time (`?folder=<id>`; the root
// when absent). Subfolders open in place; files open in the shared viewer (FileRows). Token mode only: the extension
// edition has no reader for personal files. Read-only: uploading, moving and deleting stay in Canvas.

/** A folder's path as names to show: Canvas's root ("my files") becomes "My files". */
export function folderTrail(folder: Pick<Folder, 'full_name' | 'name' | 'parent_folder_id'>): string[] {
  const parts = (folder.full_name ?? folder.name).split('/').filter(Boolean);
  if (folder.parent_folder_id == null || parts.length <= 1) return [t('My files')];
  return [t('My files'), ...parts.slice(1)];
}

function FolderRows({ folders }: { folders: Folder[] }) {
  return (
    <ul className="divide-y divide-separator">
      {folders.map((f) => {
        const counts = [f.folders_count ? tn(f.folders_count, '{n} folder', '{n} folders') : null, f.files_count != null ? tn(f.files_count, '{n} file', '{n} files') : null]
          .filter(Boolean)
          .join(' · ');
        return (
          <li key={f.id} className="flex items-center gap-3 py-2.5 text-sm">
            <span className="text-muted">{navIcons.myFiles}</span>
            <span className="min-w-0 flex-1">
              {f.locked_for_user ? (
                <span className="text-muted">
                  {f.name} <UiIcon name="lock" className="inline h-3.5 w-3.5 align-[-2px]" />
                </span>
              ) : (
                <Link to={`/files?folder=${f.id}`} className="font-medium hover:underline">
                  {f.name}
                </Link>
              )}
              {counts && <span className="block text-xs text-muted">{counts}</span>}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export function MyFilesPage() {
  const { source, baseUrl } = useAuth();
  const [params] = useSearchParams();
  const raw = Number(params.get('folder'));
  const folderId = Number.isInteger(raw) && raw > 0 ? raw : null;
  const token = source === 'token';
  const { data, error, refetch } = useMyFolder(folderId, token);
  const trail = data ? folderTrail(data.folder) : [];
  const parent = data?.folder.parent_folder_id;

  return (
    <>
      {parent != null && <BackLink to={trail.length > 2 ? `/files?folder=${parent}` : '/files'}>{trail[trail.length - 2]}</BackLink>}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageTitle>{trail.length > 1 ? trail[trail.length - 1] : t('My files')}</PageTitle>
        {baseUrl && token && (
          <a href={`${baseUrl}/files`} target="_blank" rel="noreferrer" className="mt-1 text-sm text-accent-700 underline dark:text-accent-300">
            <ExternalLabel>{t('Open in Canvas')}</ExternalLabel>
          </a>
        )}
      </div>
      {!token ? (
        <EmptyState>{t('My files need a Canvas access token.')}</EmptyState>
      ) : error ? (
        <ErrorMessage error={error} onRetry={refetch} />
      ) : !data ? (
        <Spinner />
      ) : data.folders.length === 0 && data.files.length === 0 ? (
        <EmptyState>{t('This folder is empty.')}</EmptyState>
      ) : (
        <div className="space-y-6">
          {trail.length > 2 && <p className="text-xs text-muted">{trail.join(' / ')}</p>}
          {data.folders.length > 0 && (
            <Card title={t('Folders')}>
              <FolderRows folders={data.folders} />
            </Card>
          )}
          {data.files.length > 0 && (
            <Card title={t('Files')}>
              <FileRows files={data.files} />
            </Card>
          )}
        </div>
      )}
    </>
  );
}
