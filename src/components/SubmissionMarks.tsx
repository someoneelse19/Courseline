import type { Submission } from '../api/types';
import { useCustomGradeStatuses } from '../hooks/useCanvasData';
import { t } from '../i18n';

// What a teacher can put on a submission besides the grade and comments: a request to redo it, a status of the school's
// own (in place of late or missing), and a sticker. Canvas added these lately; each shows only when Canvas sends it.

/** Canvas's sticker names, as emoji. Others show as a star with their name. */
const STICKERS: Record<string, string> = {
  apple: '🍎', basketball: '🏀', bell: '🔔', book: '📖', bookbag: '🎒', briefcase: '💼', bus: '🚌', calculator: '🧮',
  calendar: '📅', chem: '🧪', beaker: '🧪', clock: '🕒', computer: '💻', globe: '🌍', grad: '🎓', gym: '🏋️', mail: '✉️',
  microscope: '🔬', mouse: '🖱️', music: '🎵', notebook: '📓', paintbrush: '🖌️', paperclip: '📎', pen: '🖊️', pencil: '✏️',
  presentation: '📊', ruler: '📏', science: '🔭', scissors: '✂️', star: '⭐', tablet: '📱', tag: '🏷️', tape: '📼',
  target: '🎯', telescope: '🔭', trophy: '🏆',
};
export const stickerEmoji = (name: string) => STICKERS[name] ?? (/^panda\d*$/.test(name) ? '🐼' : '⭐');

type Marked = Pick<Submission, 'redo_request' | 'custom_grade_status_id' | 'sticker'>;

export const hasMarks = (sub: Marked): boolean => !!sub.redo_request || sub.custom_grade_status_id != null || !!sub.sticker;

export function SubmissionMarks({ courseId, sub }: { courseId: number; sub: Marked }) {
  if (!hasMarks(sub)) return null;
  return (
    <div className="space-y-2">
      {sub.redo_request && (
        <p role="status" className="rounded-md bg-amber-50 px-3 py-2 text-amber-900 dark:bg-amber-950/60 dark:text-amber-100">
          {t('Your teacher asked you to redo this. Submit it again.')}
        </p>
      )}
      {sub.custom_grade_status_id != null && <CustomStatus courseId={courseId} statusId={Number(sub.custom_grade_status_id)} />}
      {sub.sticker && (
        <p className="flex items-center gap-2">
          <span aria-hidden className="text-xl leading-none">{stickerEmoji(sub.sticker)}</span>
          {t('A sticker from your teacher: {name}', { name: sub.sticker.replace(/_/g, ' ') })}
        </p>
      )}
    </div>
  );
}

/** The school's own status by name (asked only when a submission has one), or a plain line while it is unknown. */
function CustomStatus({ courseId, statusId }: { courseId: number; statusId: number }) {
  const statuses = useCustomGradeStatuses(courseId, true);
  const status = (statuses.data ?? []).find((s) => s.id === statusId);
  return (
    <p className="flex items-center gap-2">
      <span aria-hidden className="h-2.5 w-2.5 rounded-full bg-fill-strong" style={status?.color ? { backgroundColor: status.color } : undefined} />
      {status ? t('Status: {name}', { name: status.name }) : t('Your teacher gave this a status of the school’s own.')}
    </p>
  );
}
