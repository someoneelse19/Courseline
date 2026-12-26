// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Folder } from '../api/types';
import { FolderTools, ItemActions, StorageUsed } from './MyFilesTools';
import { choose, dropdown, optionsOf } from '../test/select';
import { answer, question } from '../test/question';
import { stubPhone } from '../test/phoneScreen';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const api = {
  uploadToFolder: vi.fn(),
  createFolder: vi.fn(),
  updateFile: vi.fn(),
  updateFolder: vi.fn(),
  deleteFile: vi.fn(),
  deleteFolder: vi.fn(),
};
vi.mock('../context/AuthContext', () => ({ useApi: () => api }));
const refreshMatching = vi.fn();
vi.mock('../context/DataContext', () => ({ useQueryStore: () => ({ refreshMatching }) }));
const folders: Folder[] = [
  { id: 1, name: 'my files', full_name: 'my files', parent_folder_id: null },
  { id: 2, name: 'Notes', full_name: 'my files/Notes', parent_folder_id: 1 },
  { id: 3, name: 'Week 1', full_name: 'my files/Notes/Week 1', parent_folder_id: 2 },
  { id: 4, name: 'Photos', full_name: 'my files/Photos', parent_folder_id: 1 },
];
vi.mock('../hooks/useCanvasData', () => ({ useAllMyFolders: (on: boolean) => ({ data: on ? folders : [], error: undefined, loading: false, refetch: vi.fn() }) }));

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  for (const fn of Object.values(api)) fn.mockReset().mockResolvedValue({ id: 1 });
  refreshMatching.mockReset();
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});
const show = (el: JSX.Element) => act(async () => root.render(<ul>{el}</ul>));
const button = (label: string) => [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === label || b.getAttribute('aria-label') === label);
const click = (label: string) => act(async () => void button(label)!.click());
const type = (el: HTMLInputElement, value: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });

describe('StorageUsed', () => {
  it('says how much of the space is used, with a bar', async () => {
    await act(async () => root.render(<StorageUsed quota={{ quota: 500 * 1024 * 1024, quota_used: 450 * 1024 * 1024 }} />));
    expect(host.textContent).toContain('450.0 MB of 500.0 MB used');
    expect(host.querySelector('[role=meter]')?.getAttribute('aria-valuenow')).toBe('90');
  });
});

describe('FolderTools', () => {
  it('uploads each file into the folder, says which failed, and refreshes', async () => {
    api.uploadToFolder.mockResolvedValueOnce({ id: 8 }).mockRejectedValueOnce(new Error('Over quota'));
    await act(async () => root.render(<FolderTools folderId={7} />));
    const input = host.querySelector<HTMLInputElement>('input[type=file]')!;
    const files = [new File(['a'], 'a.pdf'), new File(['b'], 'b.pdf')];
    Object.defineProperty(input, 'files', { value: files, configurable: true });
    await act(async () => void input.dispatchEvent(new Event('change', { bubbles: true })));
    expect(api.uploadToFolder.mock.calls.map((c) => [c[0], (c[1] as File).name])).toEqual([[7, 'a.pdf'], [7, 'b.pdf']]);
    expect(host.textContent).toContain('b.pdf was not uploaded: Over quota');
    expect(refreshMatching).toHaveBeenCalled();
  });

  it('does not carry a name being typed over to another folder', async () => {
    await act(async () => root.render(<FolderTools folderId={7} />));
    await click('New folder');
    await type(host.querySelector<HTMLInputElement>('input[placeholder]')!, 'Week 2');
    await act(async () => root.render(<FolderTools folderId={8} />)); // Back, to a folder already loaded
    expect(host.querySelector('input[placeholder]')).toBeNull();
    await click('New folder');
    const input = host.querySelector<HTMLInputElement>('input[placeholder]')!;
    expect(input.value).toBe('');
    await type(input, 'Labs');
    await click('Create');
    expect(api.createFolder.mock.calls).toEqual([[8, 'Labs']]);
  });

  it('makes a folder in the open one', async () => {
    await act(async () => root.render(<FolderTools folderId={7} />));
    await click('New folder');
    await type(host.querySelector<HTMLInputElement>('input[aria-label="Folder name"]')!, ' Lab reports ');
    await click('Create');
    expect(api.createFolder).toHaveBeenCalledWith(7, 'Lab reports');
  });

  it('is one + with a menu in the title row on a phone', async () => {
    const phone = stubPhone();
    const slot = host.parentElement!.appendChild(document.createElement('span'));
    await act(async () => root.render(<FolderTools folderId={7} slot={slot} />));
    const plus = () => slot.querySelector<HTMLButtonElement>('button')!;
    const items = () => [...document.querySelectorAll<HTMLElement>('[role=menuitem]')];
    expect([plus().title, button('New folder')]).toEqual(['Add', undefined]);
    await act(async () => plus().click());
    expect(items().map((i) => i.textContent)).toEqual(['Upload files', 'New folder']);
    const picker = vi.spyOn(host.querySelector<HTMLInputElement>('input[type=file]')!, 'click').mockImplementation(() => {});
    await act(async () => items()[0].click());
    expect(picker).toHaveBeenCalledOnce();
    await act(async () => plus().click());
    await act(async () => items()[1].click());
    expect(document.activeElement).toBe(host.querySelector('input[aria-label="Folder name"]'));
    await type(host.querySelector<HTMLInputElement>('input[aria-label="Folder name"]')!, 'Labs');
    await phone.turn(true); // the two buttons, and the same form
    expect(plus()).toBeNull();
    expect(host.querySelector<HTMLInputElement>('input[aria-label="Folder name"]')!.value).toBe('Labs');
    await click('Create');
    expect(api.createFolder).toHaveBeenCalledWith(7, 'Labs');
    slot.remove();
  });
});

describe('ItemActions', () => {
  it('asks before a new name typed is thrown away, here and for a new folder', async () => {
    await show(<li><FolderTools folderId={7} /><ItemActions kind="file" id={9} name="draft.docx" parentId={2} /></li>);
    for (const [open, name, at] of [['New folder', 'Folder name', ''], ['Rename draft.docx', 'New name', 'draft.docx']]) {
      const input = () => host.querySelector<HTMLInputElement>(`input[aria-label="${name}"]`);
      await click(open);
      await click('Cancel');
      expect([question(), input()]).toEqual([null, null]);
      await click(open);
      await type(input()!, 'Labs');
      for (const way of ['Cancel', open]) {
        await click(way);
        expect(await answer('Keep working')).toBe('Discard what you typed?');
        expect(input()!.value).toBe('Labs');
      }
      await click(open);
      await answer('Discard');
      expect(input()).toBeNull();
      await click(open);
      expect(input()!.value).toBe(at);
      await type(input()!, 'Labs');
      await click('Cancel');
      await answer('Discard');
      await click(open);
      expect(input()!.value).toBe(at);
      await click('Cancel');
    }
  });

  it('Cancel takes the error with it: a new name, a move, a new folder', async () => {
    for (const fn of [api.updateFile, api.createFolder]) fn.mockRejectedValue(new Error('Canvas said no'));
    await show(<li><FolderTools folderId={7} /><ItemActions kind="file" id={9} name="draft.docx" parentId={2} /></li>);
    for (const [open, name, send] of [['New folder', 'Folder name', 'Create'], ['Rename draft.docx', 'New name', 'Rename'], ['Move draft.docx', '', 'Move']]) {
      await click(open);
      if (name) await type(host.querySelector<HTMLInputElement>(`input[aria-label="${name}"]`)!, 'Labs');
      else await choose(dropdown('Move to')!, 'My files / Photos');
      await click(send);
      expect(host.textContent).toContain('Canvas said no');
      await click('Cancel');
      if (name) await answer('Discard');
      expect(host.textContent).not.toContain('Canvas said no');
    }
  });

  it('renames a file', async () => {
    await show(<li><ItemActions kind="file" id={9} name="draft.docx" parentId={2} /></li>);
    await click('Rename draft.docx');
    await type(host.querySelector<HTMLInputElement>('input[aria-label="New name"]')!, 'final.docx');
    await click('Rename');
    expect(api.updateFile).toHaveBeenCalledWith(9, { name: 'final.docx' });
    expect(refreshMatching).toHaveBeenCalled();
  });

  it('moves a folder, offering no folder inside it or where it is', async () => {
    await show(<li><ItemActions kind="folder" id={2} name="Notes" parentId={1} /></li>);
    await click('Move Notes');
    const select = dropdown('Move to')!;
    expect(await optionsOf(select)).toEqual(['Choose a folder', 'My files / Photos']);
    await choose(select, 'My files / Photos');
    await click('Move');
    expect(api.updateFolder).toHaveBeenCalledWith(2, { parent_folder_id: 4 });
  });

  it('deletes after asking, warning when a folder has things in it', async () => {
    await show(<li><ItemActions kind="folder" id={2} name="Notes" parentId={1} folder={{ id: 2, name: 'Notes', files_count: 3 }} /></li>);
    await click('Delete Notes');
    expect(await answer('Delete')).toContain('Delete Notes and everything in it?');
    expect(api.deleteFolder).toHaveBeenCalledWith(2);
  });

  it("shows Canvas's refusal under the row", async () => {
    api.deleteFile.mockRejectedValue(new Error('This file is locked'));
    await show(<li><ItemActions kind="file" id={9} name="a.pdf" parentId={2} /></li>);
    await click('Delete a.pdf');
    await answer('Delete');
    expect(host.textContent).toContain('This file is locked');
  });
});
