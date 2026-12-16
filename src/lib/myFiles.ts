// Pure helpers for changing My files: where a file or folder can move, and what a change refreshes.
import type { FileQuota, Folder } from '../api/types';

/** The share of the file space used, 0–1 (0 when Canvas gives no quota). */
export function quotaShare(q: FileQuota): number {
  return q.quota > 0 ? Math.min(Math.max(q.quota_used / q.quota, 0), 1) : 0;
}

/**
 * The folders something can move to: not where it already is and, for a folder, not itself or a folder inside it
 * (Canvas would refuse). Folders that do not take files (locked) are left out.
 */
export function moveTargets(all: Folder[], item: { folderId?: number; parentId: number | null }): Folder[] {
  const self = item.folderId != null ? all.find((f) => Number(f.id) === item.folderId) : undefined;
  const inside = self?.full_name ? `${self.full_name}/` : null;
  return all.filter((f) => {
    if (f.locked_for_user) return false;
    if (Number(f.id) === item.parentId) return false;
    if (item.folderId != null && Number(f.id) === item.folderId) return false;
    return !(inside && (f.full_name ?? '').startsWith(inside));
  });
}

/** Does a change to My files change the data under `key`? Its folders, the list of all folders, the quota. */
export function changedByMyFiles(key: string): boolean {
  return key.startsWith('myFolder:') || key === 'myFolders:all' || key === 'fileQuota';
}
