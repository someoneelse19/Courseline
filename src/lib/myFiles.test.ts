import { describe, expect, it } from 'vitest';
import type { Folder } from '../api/types';
import { changedByMyFiles, moveTargets, quotaShare } from './myFiles';

const folder = (id: number, full_name: string, o: Partial<Folder> = {}): Folder => ({ id, name: full_name.split('/').pop()!, full_name, ...o });
const all = [folder(1, 'my files'), folder(2, 'my files/Notes'), folder(3, 'my files/Notes/Week 1'), folder(4, 'my files/Photos'), folder(5, 'my files/Submissions', { locked_for_user: true })];

describe('My files helpers', () => {
  it('gives the share of the space used, kept between 0 and 1', () => {
    expect(quotaShare({ quota: 100, quota_used: 25 })).toBe(0.25);
    expect(quotaShare({ quota: 100, quota_used: 250 })).toBe(1);
    expect(quotaShare({ quota: 0, quota_used: 5 })).toBe(0);
  });

  it('moves a file anywhere but where it is (and not into a locked folder)', () => {
    expect(moveTargets(all, { parentId: 2 }).map((f) => f.id)).toEqual([1, 3, 4]);
  });

  it('moves a folder anywhere but where it is, itself or a folder inside it', () => {
    expect(moveTargets(all, { folderId: 2, parentId: 1 }).map((f) => f.id)).toEqual([4]);
  });

  it('refreshes the folders, the list of all folders and the quota', () => {
    expect(['myFolder:root', 'myFolder:7', 'myFolders:all', 'fileQuota'].every(changedByMyFiles)).toBe(true);
    expect(['folder:courses/1:root', 'files:1'].some(changedByMyFiles)).toBe(false);
  });
});
