import { Link } from 'react-router-dom';
import type { SubmittedFile } from '../api/types';
import { useFileViewer } from '../context/FileViewerContext';
import { useAssignments, useSubmittedFiles } from '../hooks/useCanvasData';
import { formatBytes, formatDay } from '../lib/format';
import { t } from '../i18n';
import { fileIcon } from './Attachments';
import { Disclosure, UiIcon } from './icons';
import { cardClass } from './ui';

/**
 * A course's Files tab: "Your submitted files", what the student handed in to its assignments (every attempt, newest
 * first), each with its assignment. Token mode only; nothing while none are known. `query` narrows by file name or
 * assignment name, as the tab's search box does for the rest.
 */
export function SubmittedFiles({ courseId, query }: { courseId: number; query: string }) {
  const files = useSubmittedFiles(courseId);
  const assignments = useAssignments(courseId);
  const nameOf = new Map((assignments.data ?? []).map((a) => [Number(a.id), a.name]));
  const q = query.trim().toLowerCase();
  const shown = (files.data ?? []).filter((f) => !q || f.file.display_name.toLowerCase().includes(q) || (nameOf.get(f.assignmentId) ?? '').toLowerCase().includes(q));
  if (!shown.length) return null;
  return (
    <details className={`group ${cardClass}`}>
      <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 font-semibold [&::-webkit-details-marker]:hidden">
        <Disclosure />
        <span>
          {t('Your submitted files')} <span className="font-normal text-muted">· {shown.length}</span>
        </span>
      </summary>
      <ul className="divide-y divide-separator px-4">
        {shown.map((f) => (
          <SubmittedRow key={String(f.file.id)} courseId={courseId} item={f} assignment={nameOf.get(f.assignmentId)} />
        ))}
      </ul>
    </details>
  );
}

function SubmittedRow({ courseId, item, assignment }: { courseId: number; item: SubmittedFile; assignment?: string }) {
  const { openFile } = useFileViewer();
  const { file } = item;
  const kind = fileIcon(file);
  const meta = [item.attempt ? t('Attempt {n}', { n: item.attempt }) : null, formatDay(item.submittedAt), formatBytes(file.size)].filter(Boolean).join(' · ');
  return (
    <li className="flex items-center gap-3 py-2.5 text-sm">
      <span className={kind.className}>
        <UiIcon name={kind.name} />
      </span>
      <span className="min-w-0 flex-1">
        <button type="button" onClick={() => openFile(file.url, file.display_name, file['content-type'])} className="text-left font-medium hover:underline">
          {file.display_name}
        </button>
        <span className="block text-xs text-muted">
          <Link to={`/courses/${courseId}/assignments/${item.assignmentId}`} className="hover:underline">
            {assignment ?? t('Assignment')}
          </Link>
          {meta && ` · ${meta}`}
        </span>
      </span>
    </li>
  );
}
