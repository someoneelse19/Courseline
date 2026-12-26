import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { Folder } from '../api/types';
import { navIcons, UiIcon } from './icons';
import { t, tn } from '../i18n';
import { rowLinkClass, rowsClass } from './ui';

// A list of folders that open in place (My files, a course's Files tab in folder view), and a folder's path as names.

/** A folder's path as names to show, the root (Canvas's "my files", "course files") named `rootName`. */
export function folderTrail(folder: Pick<Folder, 'full_name' | 'name' | 'parent_folder_id'>, rootName = t('My files')): string[] {
  const parts = (folder.full_name ?? folder.name).split('/').filter(Boolean);
  if (folder.parent_folder_id == null || parts.length <= 1) return [rootName];
  return [rootName, ...parts.slice(1)];
}

/** Folders with how many folders and files each holds; a locked one is named but does not open. */
export function FolderRows({ folders, hrefFor, actions }: { folders: Folder[]; hrefFor: (folderId: number) => string; actions?: (folder: Folder) => ReactNode }) {
  return (
    <ul className={rowsClass(2.5)}>
      {folders.map((f) => {
        const counts = [f.folders_count ? tn(f.folders_count, '{n} folder', '{n} folders') : null, f.files_count != null ? tn(f.files_count, '{n} file', '{n} files') : null]
          .filter(Boolean)
          .join(' · ');
        return (
          <li key={f.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-sm">
            {/* The part a tap opens, as tall as the row; the buttons, and a form of theirs under it, are outside. */}
            <span className="relative -my-2.5 flex min-w-0 flex-1 items-center self-stretch gap-3 py-2.5">
              <span className="text-muted">{navIcons.myFiles}</span>
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                {f.locked_for_user ? (
                  <span className="text-muted">
                    {f.name} <UiIcon name="lock" className="inline h-3.5 w-3.5 align-[-2px]" />
                  </span>
                ) : (
                  <Link to={hrefFor(Number(f.id))} className={`font-medium hover:underline ${rowLinkClass}`}>
                    {f.name}
                  </Link>
                )}
                {counts && <span className="block text-xs text-muted">{counts}</span>}
              </span>
            </span>
            {actions?.(f)}
          </li>
        );
      })}
    </ul>
  );
}
