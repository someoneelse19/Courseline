import type { CanvasId } from '../api/types';
import { useFileViewer } from '../context/FileViewerContext';
import { formatBytes } from '../lib/format';
import { attachmentKind, type AttachmentKind } from '../lib/messages';
import { t } from '../i18n';
import { UiIcon, type UiIconName } from './icons';

// Files shown the way Messages shows them: images as thumbnails, other files as cards (a kind icon, the name, the
// size), all opening in the in-app viewer. Used for message attachments, an assignment's files, what you handed in and
// the files on feedback comments.

export interface AttachmentLike {
  id: CanvasId | string;
  display_name: string;
  /** Without one (the extension version leaves signed links out) the card calls `onMissing` instead. */
  url?: string;
  thumbnail_url?: string | null;
  'content-type'?: string;
  mime_class?: string;
  size?: number;
}

const KIND_ICON: Record<AttachmentKind, UiIconName> = { image: 'image', pdf: 'pdf', doc: 'fileText', sheet: 'sheet', slides: 'slides', code: 'code', video: 'video', audio: 'audio', archive: 'archive', file: 'file' };
// The colors these kinds usually have (PDF red, Word blue, Excel green, PowerPoint orange).
const KIND_COLOR: Partial<Record<AttachmentKind, string>> = {
  pdf: 'text-red-600 dark:text-red-400',
  doc: 'text-blue-600 dark:text-blue-400',
  sheet: 'text-green-600 dark:text-green-400',
  slides: 'text-orange-600 dark:text-orange-400',
};

/** The icon and color a file gets wherever it is listed (an attachment card, a row on the Files tab): by its type or name. */
export function fileIcon(a: Pick<AttachmentLike, 'display_name' | 'content-type' | 'mime_class'>): { name: UiIconName; className: string } {
  const kind = attachmentKind(a);
  return { name: KIND_ICON[kind], className: KIND_COLOR[kind] ?? 'text-muted' };
}

/**
 * `tone`: `plain` on a page or card (bordered), `bubble` inside someone else's message bubble, `mine` inside your own
 * (accent-colored) one. `thumbnails`: show images as pictures; only for signed links (a plain Canvas file link needs a
 * session to load as an image, so those stay cards).
 */
export function Attachments({
  list,
  tone = 'plain',
  thumbnails = true,
  onMissing,
}: {
  list: AttachmentLike[];
  tone?: 'plain' | 'bubble' | 'mine';
  thumbnails?: boolean;
  onMissing?: () => void;
}) {
  const { openFile } = useFileViewer();
  const images = thumbnails ? list.filter((a) => attachmentKind(a) === 'image' && a.url) : [];
  const others = list.filter((a) => !images.includes(a));
  const open = (a: AttachmentLike) => {
    if (a.url) openFile(a.url, a.display_name, a['content-type']);
    else onMissing?.();
  };
  const card =
    tone === 'mine'
      ? 'bg-white/15 hover:bg-white/25'
      : tone === 'bubble'
        ? 'bg-surface hover:tint'
        : 'bg-fill hover:bg-fill-strong';
  return (
    <div className="space-y-1.5">
      {images.length > 0 && (
        <div className={`grid gap-1.5 ${images.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
          {images.map((a) => (
            <button
              key={String(a.id)}
              type="button"
              onClick={() => open(a)}
              title={a.display_name}
              className="block overflow-hidden rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400"
            >
              <img src={a.thumbnail_url || a.url} alt={a.display_name} loading="lazy" className="max-h-64 w-full object-cover" />
            </button>
          ))}
        </div>
      )}
      {others.map((a) => {
        const meta = [a.size ? formatBytes(a.size) : null, a.url ? null : t('Open in Canvas')].filter(Boolean).join(' · ');
        return (
        <button
          key={String(a.id)}
          type="button"
          onClick={() => open(a)}
          title={a.url ? t('Open {name}', { name: a.display_name }) : t('Open in Canvas to see this file')}
          className={`flex w-full min-w-[12rem] items-center gap-2.5 rounded-xl px-3 py-2 text-left ${card}`}
        >
          <span className={tone === 'mine' ? '' : (KIND_COLOR[attachmentKind(a)] ?? 'text-muted')}>
            <UiIcon name={KIND_ICON[attachmentKind(a)]} className="h-6 w-6" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-xs font-medium">{a.display_name}</span>
            {meta && <span className={`block text-[11px] ${tone === 'mine' ? 'text-white/80' : 'text-muted'}`}>{meta}</span>}
          </span>
        </button>
        );
      })}
    </div>
  );
}
