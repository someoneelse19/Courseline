import type { CourseFile } from '../api/types';
import { useAuth } from '../context/AuthContext';
import { useFileViewer } from '../context/FileViewerContext';
import { formatBytes, formatDay } from '../lib/format';
import { fileIcon } from './Attachments';
import { UiIcon } from './icons';

// A plain list of files outside a course (a group's, the student's own). Each opens in the shared viewer, which reads
// it through GET /files/:id, so the address only needs the file's id.

export function FileRows({ files }: { files: CourseFile[] }) {
  const { openFile } = useFileViewer();
  const { baseUrl } = useAuth();
  return (
    <ul className="divide-y divide-separator">
      {files.map((f) => {
        const kind = fileIcon(f);
        const meta = [formatBytes(f.size), formatDay(f.updated_at)].filter(Boolean).join(' · ');
        return (
          <li key={f.id} className="flex items-center gap-3 py-2.5 text-sm">
            <span className={kind.className}>
              <UiIcon name={kind.name} />
            </span>
            <span className="min-w-0 flex-1">
              {f.locked ? (
                <span className="text-muted">
                  {f.display_name} <UiIcon name="lock" className="inline h-3.5 w-3.5 align-[-2px]" />
                </span>
              ) : (
                <button type="button" onClick={() => openFile(`${baseUrl ?? ''}/files/${f.id}`, f.display_name, f['content-type'])} className="text-left font-medium hover:underline">
                  {f.display_name}
                </button>
              )}
              {meta && <span className="block text-xs text-muted">{meta}</span>}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
