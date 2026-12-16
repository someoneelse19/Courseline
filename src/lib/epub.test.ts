import { describe, expect, it } from 'vitest';
import { epubStatus, withEpubCopy } from './epub';

describe('epubStatus', () => {
  it('reads Canvas’s states', () => {
    expect(epubStatus(null)).toBe('none');
    expect(epubStatus({ id: 1, workflow_state: 'deleted' })).toBe('none');
    for (const s of ['created', 'exporting', 'exported', 'generating']) expect(epubStatus({ id: 1, workflow_state: s })).toBe('making');
    expect(epubStatus({ id: 1, workflow_state: 'generated', attachment: { url: 'https://x/files/1' } })).toBe('ready');
    expect(epubStatus({ id: 1, workflow_state: 'generated', attachment: null })).toBe('failed');
    expect(epubStatus({ id: 1, workflow_state: 'failed' })).toBe('failed');
  });

  it('replaces one course’s latest copy', () => {
    const list = [{ id: 7, epub_export: null }, { id: 8, epub_export: { id: 2, workflow_state: 'failed' } }];
    expect(withEpubCopy(list, 7, { id: 3, workflow_state: 'created' })).toEqual([{ id: 7, epub_export: { id: 3, workflow_state: 'created' } }, list[1]]);
  });
});
