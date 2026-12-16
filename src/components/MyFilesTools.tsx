import { useRef, useState, type FormEvent } from 'react';
import type { FileQuota, Folder } from '../api/types';
import { useApi } from '../context/AuthContext';
import { useQueryStore } from '../context/DataContext';
import { useAllMyFolders } from '../hooks/useCanvasData';
import { formatBytes } from '../lib/format';
import { changedByMyFiles, moveTargets, quotaShare } from '../lib/myFiles';
import { folderTrail } from './FolderRows';
import { UiIcon } from './icons';
import { buttonClass, ErrorMessage, fieldClass, iconButtonClass } from './ui';
import { t } from '../i18n';

// Changing My files (pages/MyFilesPage.tsx): the storage used, uploading into the open folder and making a folder in
// it, and each file's and folder's rename, move and delete. After any change the folders, the list of all folders
// and the quota refresh (changedByMyFiles).

function useRefreshMyFiles() {
  const store = useQueryStore();
  return () => store.refreshMatching(changedByMyFiles);
}

/** "12.3 MB of 500 MB used", with a bar (amber from 90%). */
export function StorageUsed({ quota }: { quota: FileQuota }) {
  const share = quotaShare(quota);
  return (
    <div className="space-y-1">
      <p className="text-xs text-muted">{t('{used} of {total} used', { used: formatBytes(quota.quota_used) || '0 B', total: formatBytes(quota.quota) || '0 B' })}</p>
      <div className="h-1.5 overflow-hidden rounded-full bg-fill" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share * 100)} aria-label={t('Storage used')}>
        <div className={`h-full rounded-full ${share >= 0.9 ? 'bg-amber-500' : 'bg-accent-500'}`} style={{ width: `${share * 100}%` }} />
      </div>
    </div>
  );
}

/** Upload files into the open folder, one after another, and make a folder in it. */
export function FolderTools({ folderId }: { folderId: number }) {
  const api = useApi();
  const refresh = useRefreshMyFiles();
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<{ done: number; total: number; name: string } | null>(null);
  const [failed, setFailed] = useState<{ name: string; error: Error }[]>([]);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const [error, setError] = useState<Error | null>(null);

  const upload = async (files: FileList | null) => {
    const list = [...(files ?? [])];
    if (!list.length) return;
    setFailed([]);
    const errors: { name: string; error: Error }[] = [];
    for (const [i, file] of list.entries()) {
      setProgress({ done: i, total: list.length, name: file.name });
      try {
        await api.uploadToFolder(folderId, file);
      } catch (err) {
        errors.push({ name: file.name, error: err as Error });
      }
    }
    setProgress(null);
    setFailed(errors);
    if (input.current) input.current.value = '';
    refresh();
  };

  const create = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setError(null);
    try {
      await api.createFolder(folderId, name.trim());
      setName('');
      setNaming(false);
      refresh();
    } catch (err) {
      setError(err as Error);
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <input ref={input} type="file" multiple className="hidden" onChange={(e) => void upload(e.target.files)} aria-label={t('Files to upload')} />
        <button type="button" disabled={!!progress} onClick={() => input.current?.click()} className={buttonClass('primary', 'sm')}>
          <UiIcon name="upload" />
          {t('Upload files')}
        </button>
        <button type="button" disabled={!!progress} onClick={() => setNaming((n) => !n)} className={buttonClass('secondary', 'sm')}>
          <UiIcon name="plus" />
          {t('New folder')}
        </button>
        {progress && (
          <span role="status" className="text-xs text-muted">
            {t('Uploading {n} of {total}: {name}', { n: progress.done + 1, total: progress.total, name: progress.name })}
          </span>
        )}
      </div>
      {naming && (
        <form onSubmit={create} className="flex flex-wrap items-center gap-2">
          <input value={name} onChange={(e) => setName(e.target.value)} autoFocus placeholder={t('Folder name')} aria-label={t('Folder name')} className={`min-w-0 flex-1 px-3 py-1.5 ${fieldClass}`} />
          <button disabled={!name.trim()} className={buttonClass('primary', 'sm')}>
            {t('Create')}
          </button>
          <button type="button" onClick={() => setNaming(false)} className={buttonClass('secondary', 'sm')}>
            {t('Cancel')}
          </button>
        </form>
      )}
      {error && <ErrorMessage error={error} />}
      {failed.map((f) => (
        <p key={f.name} role="alert" className="text-xs text-red-700 dark:text-red-300">
          {t('{name} was not uploaded: {reason}', { name: f.name, reason: f.error.message })}
        </p>
      ))}
    </div>
  );
}

type Mode = 'rename' | 'move' | 'delete' | null;

/**
 * Rename, move and delete for one file or folder of My files: three buttons at the row's end; the one pressed opens
 * its form on a line of its own under the row (the row wraps).
 */
export function ItemActions({ kind, id, name, parentId, folder }: { kind: 'file' | 'folder'; id: number; name: string; parentId: number | null; folder?: Folder }) {
  const api = useApi();
  const refresh = useRefreshMyFiles();
  const [mode, setMode] = useState<Mode>(null);
  const [value, setValue] = useState(name);
  const [target, setTarget] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const folders = useAllMyFolders(mode === 'move');
  const targets = folders.data ? moveTargets(folders.data, { folderId: kind === 'folder' ? id : undefined, parentId }) : [];

  const open = (m: Mode) => {
    setMode((now) => (now === m ? null : m));
    setValue(name);
    setTarget('');
    setError(null);
  };
  const run = async (e: FormEvent, change: () => Promise<unknown>) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await change();
      setMode(null);
      refresh();
    } catch (err) {
      setError(err as Error);
    } finally {
      setBusy(false);
    }
  };
  const rename = (e: FormEvent) =>
    run(e, () => (kind === 'file' ? api.updateFile(id, { name: value.trim() }) : api.updateFolder(id, { name: value.trim() })));
  const move = (e: FormEvent) =>
    run(e, () => (kind === 'file' ? api.updateFile(id, { parent_folder_id: Number(target) }) : api.updateFolder(id, { parent_folder_id: Number(target) })));
  const remove = (e: FormEvent) => run(e, () => (kind === 'file' ? api.deleteFile(id) : api.deleteFolder(id)));

  const button = (m: Exclude<Mode, null>, icon: 'pencil' | 'folder' | 'trash', label: string) => (
    <button type="button" onClick={() => open(m)} aria-label={label} title={label} aria-pressed={mode === m} className={iconButtonClass('sm')}>
      <UiIcon name={icon} className="h-3.5 w-3.5" />
    </button>
  );

  return (
    <>
      <span className="flex shrink-0 items-center">
        {button('rename', 'pencil', t('Rename {name}', { name }))}
        {button('move', 'folder', t('Move {name}', { name }))}
        {button('delete', 'trash', t('Delete {name}', { name }))}
      </span>
      {mode && (
        <div className="basis-full space-y-2 pb-1 pl-7">
          {mode === 'rename' && (
            <form onSubmit={rename} className="flex flex-wrap items-center gap-2">
              <input value={value} onChange={(e) => setValue(e.target.value)} autoFocus aria-label={t('New name')} className={`min-w-0 flex-1 px-3 py-1.5 ${fieldClass}`} />
              <button disabled={busy || !value.trim() || value.trim() === name} className={buttonClass('primary', 'sm')}>
                {t('Rename')}
              </button>
              <button type="button" onClick={() => setMode(null)} className={buttonClass('secondary', 'sm')}>
                {t('Cancel')}
              </button>
            </form>
          )}
          {mode === 'move' && (
            <form onSubmit={move} className="flex flex-wrap items-center gap-2">
              <select value={target} onChange={(e) => setTarget(e.target.value)} aria-label={t('Move to')} className={`min-w-0 flex-1 px-3 py-1.5 ${fieldClass}`}>
                <option value="">{folders.data ? t('Choose a folder') : t('Loading…')}</option>
                {targets.map((f) => (
                  <option key={f.id} value={f.id}>
                    {folderTrail(f).join(' / ')}
                  </option>
                ))}
              </select>
              <button disabled={busy || !target} className={buttonClass('primary', 'sm')}>
                {t('Move')}
              </button>
              <button type="button" onClick={() => setMode(null)} className={buttonClass('secondary', 'sm')}>
                {t('Cancel')}
              </button>
            </form>
          )}
          {mode === 'delete' && (
            <form onSubmit={remove} className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-muted">
                {kind === 'folder' && (folder?.files_count || folder?.folders_count)
                  ? t('Delete {name} and everything in it? Canvas cannot bring it back.', { name })
                  : t('Delete {name}? Canvas cannot bring it back.', { name })}
              </span>
              <button disabled={busy} className={`${buttonClass('secondary', 'sm')} text-red-700 dark:text-red-300`}>
                {t('Delete')}
              </button>
              <button type="button" onClick={() => setMode(null)} className={buttonClass('secondary', 'sm')}>
                {t('Cancel')}
              </button>
            </form>
          )}
          {error && <ErrorMessage error={error} />}
        </div>
      )}
    </>
  );
}
