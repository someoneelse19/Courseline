import type { ReactNode } from 'react';
import type { CourseFile } from '../api/types';
import { useAuth } from '../context/AuthContext';
import { useFileViewer } from '../context/FileViewerContext';
import { formatBytes, formatDay } from '../lib/format';
import { fileIcon } from './Attachments';
import { UiIcon } from './icons';
import { rowLinkClass, rowsClass } from './ui';

// A plain list of files outside a course (a group's, the student's own). Each opens in the shared viewer, which reads
// it through GET /files/:id, so the address only needs the file's id.

/** `actions`: buttons at a row's end (My files' rename, move, delete); the row wraps, so they can open a form under it. */
export function FileRows({ files, actions }: { files: CourseFile[]; actions?: (file: CourseFile) => ReactNode }) {
  const { openFile } = useFileViewer();
  const { baseUrl } = useAuth();
  return (
    <ul className={rowsClass(2.5)}>
      {files.map((f) => {
        const kind = fileIcon(f);
        const meta = [formatBytes(f.size), formatDay(f.updated_at)].filter(Boolean).join(' · ');
        return (
          <li key={f.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-sm">
            {/* The part a tap opens, as tall as the row; the buttons, and a form of theirs under it, are outside. */}
            <span className="relative -my-2.5 flex min-w-0 flex-1 items-center self-stretch gap-3 py-2.5">
              <span className={kind.className}>
                <UiIcon name={kind.name} />
              </span>
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                {f.locked ? (
                  <span className="text-muted">
                    {f.display_name} <UiIcon name="lock" className="inline h-3.5 w-3.5 align-[-2px]" />
                  </span>
                ) : (
                  <button type="button" onClick={() => openFile(`${baseUrl ?? ''}/files/${f.id}`, f.display_name, f['content-type'])} className={`text-left font-medium hover:underline ${rowLinkClass}`}>
                    {f.display_name}
                  </button>
                )}
                {meta && <span className="block text-xs text-muted">{meta}</span>}
              </span>
            </span>
            {actions?.(f)}
          </li>
        );
      })}
    </ul>
  );
}
