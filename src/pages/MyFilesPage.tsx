import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { FileRows } from '../components/FileRows';
import { FolderRows, folderTrail } from '../components/FolderRows';
import { BackRow, Card, ErrorMessage, PageTitle, pageTitleClass, Spinner, EmptyCard, stackClass, BackLink } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { BarAction } from '../context/BarContext';
import { usePhone } from '../hooks/usePhone';
import { useFileQuota, useMyFolder } from '../hooks/useCanvasData';
import { FolderTools, ItemActions, StorageUsed } from '../components/MyFilesTools';
import { t } from '../i18n';
import { OpenInCanvas } from '../components/OpenInCanvas';

// courses-groups: "My files" (/files), the student's own Canvas files, one folder at a time (`?folder=<id>`; the root
// when absent). folderTrail and FolderRows are shared with a course's folder view (components/FolderRows.tsx).
// With a token the folder can be changed (components/MyFilesTools.tsx): upload into it, make a folder in it, rename,
// move or delete what is in it; the storage used shows under the title. Subfolders open in place; files open in the shared viewer (FileRows). Token mode only: the extension
// edition has no reader for personal files.

export function MyFilesPage() {
  const { source, baseUrl } = useAuth();
  const [params] = useSearchParams();
  const raw = Number(params.get('folder'));
  const folderId = Number.isInteger(raw) && raw > 0 ? raw : null;
  const token = source === 'token';
  const { data, error, refetch } = useMyFolder(folderId, token);
  const quota = useFileQuota(token);
  const phone = usePhone(); // the storage used comes after the files there
  const [slot, setSlot] = useState<HTMLElement | null>(null); // the phone's + goes there
  const trail = data ? folderTrail(data.folder) : [];
  const parent = data?.folder.parent_folder_id;
  // A folder Canvas does not give has no name to show: the way back stands alone. One on screen that does not load again keeps its own.
  const unknown = error && !data && folderId !== null;
  const buttons = token && (
    <>
      <span ref={setSlot} className="empty:hidden" />
      {baseUrl && <OpenInCanvas href={`${baseUrl}/files`} button />}
    </>
  );

  return (
    <>
      {unknown && <BackLink to="/files">{t('My files')}</BackLink>}
      {/* A phone's top bar has the title of the page itself, and its buttons; a folder's stay with its way back. */}
      {trail.length > 1 ? (
        <BackRow to={trail.length > 2 ? `/files?folder=${parent}` : '/files'} label={trail[trail.length - 2]} size="page">
          <div className="flex items-start justify-between gap-3 md:flex-wrap">
            <h1 className={`mb-4 min-w-0 wrap-break-word ${pageTitleClass}`}>{trail[trail.length - 1]}</h1>
            <div className="flex shrink-0 items-center gap-2">{buttons}</div>
          </div>
        </BackRow>
      ) : (
        <div className="flex flex-wrap items-start justify-between gap-3">
          <PageTitle>{t('My files')}</PageTitle>
          <div className="flex shrink-0 items-center gap-2 empty:hidden">
            <BarAction>{buttons}</BarAction>
          </div>
        </div>
      )}
      {!token ? (
        <EmptyCard>{t('My files need a Canvas access token.')}</EmptyCard>
      ) : error ? (
        <div className={unknown ? 'max-md:mt-3' : ''}>
          <ErrorMessage error={error} onRetry={refetch} />
        </div>
      ) : !data ? (
        <Spinner />
      ) : (
        <div className={stackClass}>
          {trail.length > 2 && <p className="text-xs text-muted">{trail.join(' / ')}</p>}
          <div className="flex flex-col gap-3 has-[>.hidden:only-child]:hidden">
            {quota.data && !phone && <StorageUsed quota={quota.data} />}
            {!data.folder.locked_for_user && <FolderTools folderId={Number(data.folder.id)} slot={slot} />}
          </div>
          {data.folders.length === 0 && data.files.length === 0 && <EmptyCard>{t('This folder is empty.')}</EmptyCard>}
          {data.folders.length > 0 && (
            <Card title={t('Folders')}>
              <FolderRows
                folders={data.folders}
                hrefFor={(id) => `/files?folder=${id}`}
                actions={(f) => <ItemActions kind="folder" id={Number(f.id)} name={f.name} parentId={Number(data.folder.id)} folder={f} />}
              />
            </Card>
          )}
          {data.files.length > 0 && (
            <Card title={t('Files')}>
              <FileRows files={data.files} actions={(f) => <ItemActions kind="file" id={Number(f.id)} name={f.display_name} parentId={Number(data.folder.id)} />} />
            </Card>
          )}
          {quota.data && phone && <StorageUsed quota={quota.data} />}
        </div>
      )}
    </>
  );
}
