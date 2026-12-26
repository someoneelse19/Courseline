import { Link } from 'react-router-dom';
import type { SubmittedFile } from '../api/types';
import { useFileViewer } from '../context/FileViewerContext';
import { useAssignments, useSubmittedFiles } from '../hooks/useCanvasData';
import { formatBytes, formatDay } from '../lib/format';
import { loadFailure } from '../lib/loadFailure';
import { t } from '../i18n';
import { fileIcon } from './Attachments';
import { UiIcon } from './icons';
import { cardClass, FailedLine, FoldTitle, Count, rowLinkClass } from './ui';

/** The files the student handed in that `query` leaves, by file or assignment name; `nameOf`: the assignments' names; `pending`: not known yet. */
export function useShownSubmitted(courseId: number, query: string) {
  const files = useSubmittedFiles(courseId);
  const assignments = useAssignments(courseId);
  const nameOf = new Map((assignments.data ?? []).map((a) => [Number(a.id), a.name]));
  const q = query.trim().toLowerCase();
  const shown = (files.data ?? []).filter((f) => !q || f.file.display_name.toLowerCase().includes(q) || (nameOf.get(f.assignmentId) ?? '').toLowerCase().includes(q));
  const failed = files.data?.length ? undefined : loadFailure(files.error);
  return { shown, nameOf, pending: !files.data && !files.error, failed, retry: files.refetch };
}

/**
 * A course's Files tab: "Your submitted files", what the student handed in to its assignments (every attempt, newest
 * first), each with its assignment. Token mode only; nothing while none are known, a line when they
 * did not load. `query` narrows by file name or
 * assignment name, as the tab's search box does for the rest.
 */
export function SubmittedFiles({ courseId, query }: { courseId: number; query: string }) {
  const { shown, nameOf, failed, retry } = useShownSubmitted(courseId, query);
  if (failed)
    return (
      <FailedLine error={failed} onRetry={retry}>
        {t('Couldn’t load your submitted files.')}
      </FailedLine>
    );
  if (!shown.length) return null;
  return (
    <details className={`group ${cardClass}`}>
      <FoldTitle className="px-4 py-3 font-semibold">
        {t('Your submitted files')}
        <Count n={shown.length} />
      </FoldTitle>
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
    <li className="relative flex items-center gap-3 py-2.5 text-sm">
      <span className={kind.className}>
        <UiIcon name={kind.name} />
      </span>
      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
        <button type="button" onClick={() => openFile(file.url, file.display_name, file['content-type'])} className={`text-left font-medium hover:underline ${rowLinkClass}`}>
          {file.display_name}
        </button>
        <span className="block text-xs text-muted">
          {/* Its taps reach down to the row's edge, and only a little up, where the file's name is. */}
          <Link
            to={`/courses/${courseId}/assignments/${item.assignmentId}`}
            className="relative hover:underline pointer-coarse:after:absolute pointer-coarse:after:-inset-x-2 pointer-coarse:after:-bottom-2.5 pointer-coarse:after:-top-1 pointer-coarse:after:content-['']"
          >
            {assignment ?? t('Assignment')}
          </Link>
          {meta && ` · ${meta}`}
        </span>
      </span>
    </li>
  );
}
