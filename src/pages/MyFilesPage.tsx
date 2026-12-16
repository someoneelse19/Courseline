import { useSearchParams } from 'react-router-dom';
import { FileRows } from '../components/FileRows';
import { FolderRows, folderTrail } from '../components/FolderRows';
import { BackLink, Card, EmptyState, ErrorMessage, ExternalLabel, PageTitle, Spinner } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useMyFolder } from '../hooks/useCanvasData';
import { t } from '../i18n';

// courses-groups: "My files" (/files), the student's own Canvas files, one folder at a time (`?folder=<id>`; the root
// when absent). folderTrail and FolderRows are shared with a course's folder view (components/FolderRows.tsx). Subfolders open in place; files open in the shared viewer (FileRows). Token mode only: the extension
// edition has no reader for personal files. Read-only: uploading, moving and deleting stay in Canvas.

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
              <FolderRows folders={data.folders} hrefFor={(id) => `/files?folder=${id}`} />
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
