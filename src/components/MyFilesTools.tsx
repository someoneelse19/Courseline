import { useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import type { FileQuota, Folder } from '../api/types';
import { useApi } from '../context/AuthContext';
import { useQueryStore } from '../context/DataContext';
import { useAllMyFolders } from '../hooks/useCanvasData';
import { usePhone } from '../hooks/usePhone';
import { formatBytes } from '../lib/format';
import { changedByMyFiles, moveTargets, quotaShare } from '../lib/myFiles';
import { folderTrail } from './FolderRows';
import { AddButton } from './AddButton';
import { UiIcon } from './icons';
import { Menu } from './Menu';
import { Select } from './Select';
import { ask, discardFirst } from './Question';
import { actionsClass, buttonClass, ErrorMessage, fieldClass, iconButtonClass } from './ui';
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

/**
 * Upload files into the open folder, one after another, and make a folder in it: two buttons, or on a phone one + with
 * both in a menu, drawn in `slot` (a place in the page's title row).
 */
export function FolderTools({ folderId, slot }: { folderId: number; slot?: HTMLElement | null }) {
  const phone = usePhone() && !!slot;
  const [menuAt, setMenuAt] = useState<HTMLElement | null>(null);
  const api = useApi();
  const refresh = useRefreshMyFiles();
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<{ done: number; total: number; name: string } | null>(null);
  const [failed, setFailed] = useState<{ name: string; error: Error }[]>([]);
  // The folder the new one is for: another may open under these buttons, and it must not be made in that one.
  const [namingIn, setNamingIn] = useState<number | null>(null);
  const naming = namingIn === folderId;
  const [name, setName] = useState('');
  const [creating, setCreating] = useState(false);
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
    if (!name.trim() || creating) return;
    setError(null);
    setCreating(true);
    try {
      await api.createFolder(folderId, name.trim());
      setNamingIn((now) => (now === folderId ? null : now));
      refresh();
    } catch (err) {
      setError(err as Error);
    } finally {
      setCreating(false);
    }
  };

  const pickFiles = () => input.current?.click();
  const nameFolder = () => discardFirst(naming && !!name, () => (setName(''), setError(null), setNamingIn(naming ? null : folderId)));
  const quiet = phone && !progress && !naming && !failed.length; // nothing but the +, which is in the title row

  return (
    <div className={quiet ? 'hidden' : 'space-y-2'}>
      {phone &&
        createPortal(
          <>
            <AddButton label={t('Add')} menu={!!menuAt} disabled={!!progress || creating} onClick={(e) => setMenuAt(e.currentTarget)} />
            {menuAt && (
              <Menu
                at={menuAt}
                label={t('Add')}
                items={[
                  { label: t('Upload files'), icon: 'upload', onClick: pickFiles },
                  { label: t('New folder'), icon: 'folder', onClick: nameFolder },
                ]}
                onClose={() => setMenuAt(null)}
              />
            )}
          </>,
          slot!,
        )}
      <div className="flex flex-wrap items-center gap-2">
        <input ref={input} type="file" multiple className="hidden" onChange={(e) => void upload(e.target.files)} aria-label={t('Files to upload')} />
        {!phone && (
          <>
            <button type="button" disabled={!!progress} onClick={pickFiles} className={buttonClass('primary', 'sm')}>
              <UiIcon name="upload" />
              {t('Upload files')}
            </button>
            <button type="button" disabled={!!progress || creating} onClick={nameFolder} className={buttonClass('secondary', 'sm')}>
              <UiIcon name="plus" />
              {t('New folder')}
            </button>
          </>
        )}
        {progress && (
          <span role="status" className="text-xs text-muted">
            {t('Uploading {n} of {total}: {name}', { n: progress.done + 1, total: progress.total, name: progress.name })}
          </span>
        )}
      </div>
      {naming && (
        <form onSubmit={create} className={actionsClass}>
          <input value={name} onChange={(e) => setName(e.target.value)} autoFocus placeholder={t('Folder name')} aria-label={t('Folder name')} className={`min-w-0 flex-1 px-3 py-1.5 ${fieldClass}`} />
          <button type="button" disabled={creating} onClick={() => discardFirst(!!name, () => setNamingIn(null))} className={buttonClass('secondary', 'sm')}>
            {t('Cancel')}
          </button>
          <button disabled={creating || !name.trim()} className={buttonClass('primary', 'sm')}>
            {t('Create')}
          </button>
        </form>
      )}
      {naming && error && <ErrorMessage action error={error} />}
      {failed.map((f) => (
        <p key={f.name} role="alert" className="text-xs text-red-700 dark:text-red-300">
          {t('{name} was not uploaded: {reason}', { name: f.name, reason: f.error.message })}
        </p>
      ))}
    </div>
  );
}

type Mode = 'rename' | 'move' | null;

/**
 * Rename, move and delete for one file or folder of My files: three buttons at the row's end. Rename and move
 * open a form on a line of its own under the row (the row wraps); delete asks first.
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
  const run = async (e: FormEvent | null, change: () => Promise<unknown>) => {
    e?.preventDefault();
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
  const remove = async () => {
    open(null);
    const text = kind === 'folder' && (folder?.files_count || folder?.folders_count) ? t('Delete {name} and everything in it? Canvas cannot bring it back.', { name }) : t('Delete {name}? Canvas cannot bring it back.', { name });
    if (await ask({ text, action: t('Delete') })) void run(null, () => (kind === 'file' ? api.deleteFile(id) : api.deleteFolder(id)));
  };

  const button = (m: Exclude<Mode, null>, icon: 'pencil' | 'folderMove', label: string) => (
    <button type="button" disabled={busy} onClick={() => discardFirst(mode === 'rename' && value !== name, () => open(m))} aria-label={label} title={label} aria-pressed={mode === m} className={iconButtonClass('sm')}>
      <UiIcon name={icon} className="h-3.5 w-3.5" />
    </button>
  );

  return (
    <>
      <span className="flex shrink-0 items-center">
        {button('rename', 'pencil', t('Rename {name}', { name }))}
        {button('move', 'folderMove', t('Move {name}', { name }))}
        <button type="button" disabled={busy} onClick={() => void remove()} aria-label={t('Delete {name}', { name })} title={t('Delete {name}', { name })} className={iconButtonClass('sm')}>
          <UiIcon name="trash" className="h-3.5 w-3.5" />
        </button>
      </span>
      {(mode || error) && (
        <div className="relative min-w-0 basis-full space-y-2 pb-1 pl-7">
          {mode === 'rename' && (
            <form onSubmit={rename} className={actionsClass}>
              <input value={value} onChange={(e) => setValue(e.target.value)} autoFocus aria-label={t('New name')} className={`min-w-0 flex-1 px-3 py-1.5 ${fieldClass}`} />
              <button type="button" disabled={busy} onClick={() => discardFirst(value !== name, () => open(null))} className={buttonClass('secondary', 'sm')}>
                {t('Cancel')}
              </button>
              <button disabled={busy || !value.trim() || value.trim() === name} className={buttonClass('primary', 'sm')}>
                {t('Rename')}
              </button>
            </form>
          )}
          {mode === 'move' && (
            <form onSubmit={move} className={actionsClass}>
              <Select
                label={t('Move to')}
                className="flex-1 max-md:basis-full"
                value={target}
                onChange={setTarget}
                options={[{ value: '', label: folders.data ? t('Choose a folder') : t('Loading…') }, ...targets.map((f) => ({ value: String(f.id), label: folderTrail(f).join(' / ') }))]}
              />
              <button type="button" onClick={() => open(null)} className={buttonClass('secondary', 'sm')}>
                {t('Cancel')}
              </button>
              <button disabled={busy || !target} className={buttonClass('primary', 'sm')}>
                {t('Move')}
              </button>
            </form>
          )}
          {error && <ErrorMessage action error={error} />}
        </div>
      )}
    </>
  );
}
