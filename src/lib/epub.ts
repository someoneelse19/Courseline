// An ePub copy of a course (Files tab → Offline copy, only where the school has ePub exports on): what state Canvas's
// copy is in, and the list entry once Canvas answers about it.

import type { EpubCourse, EpubExport } from '../api/types';

/** How often a copy being made is asked about again. */
export const EPUB_POLL_MS = 5000;

/** none: never asked for (or deleted); making: Canvas is still at it; ready: the file can be downloaded; failed. */
export type EpubStatus = 'none' | 'making' | 'ready' | 'failed';

export function epubStatus(copy: EpubExport | null | undefined): EpubStatus {
  if (!copy || copy.workflow_state === 'deleted') return 'none';
  if (copy.workflow_state === 'failed') return 'failed';
  if (copy.workflow_state === 'generated') return copy.attachment?.url ? 'ready' : 'failed';
  return 'making';
}

/** The ePub list with one course's latest copy replaced (the list Canvas answered with, otherwise unchanged). */
export function withEpubCopy(list: EpubCourse[], courseId: number, copy: EpubExport | null): EpubCourse[] {
  return list.map((c) => (c.id === courseId ? { ...c, epub_export: copy } : c));
}
