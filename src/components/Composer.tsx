import { useRef, useState } from 'react';
import { useFocusBack } from '../hooks/useFocusBack';
import { t } from '../i18n';
import type { QuotedMessage } from '../lib/messages';
import { withSendKey } from '../lib/sendKey';
import { Quote } from './ChatBubbles';
import { UiIcon } from './icons';
import { MessageInput, type MentionSupport } from './MessageInput';
import { RemoveButton } from './ui';

// The box a message is written in: the attach button, the text (Shift+Enter sends, Enter is a new line) and Send. Used wherever the student writes
// to someone: Messages, the replies to announcements and discussions, the comments on a submission and a peer review.

const MAX_FILES = 10;
const MAX_FILES_BYTES = 25 * 1024 * 1024; // the extension takes the same (extension/lib/message.js)

/**
 * Files to attach: adding (within the limits), removing, and an error when a limit is hit. With `max` 1, a new one replaces it.
 * `files` and `setFiles` are the draft's, so that the files are kept with the text (`useUnsaved`).
 */
export function useAttachments(files: File[], setFiles: (files: File[]) => void, max = MAX_FILES) {
  const [problem, setProblem] = useState<string | null>(null);
  const add = (picked: FileList | null) => {
    if (!picked?.length) return;
    const next = max === 1 ? [picked[0]] : [...files, ...Array.from(picked)];
    if (next.length > max) return setProblem(t('Up to {n} files per message.', { n: max }));
    if (next.reduce((n, f) => n + f.size, 0) > MAX_FILES_BYTES) return setProblem(t('Attachments can be up to 25 MB in all.'));
    setProblem(null);
    setFiles(next);
  };
  const remove = (i: number) => setFiles(files.filter((_, j) => j !== i));
  return { files, add, remove, problem, max };
}

/**
 * A round icon button of the composer's row. The first one of the row is pulled out by its inner space, so its icon is
 * as far from the edge as the Send button is at the other end.
 */
const iconSlot = 'flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-muted hover:bg-fill hover:text-label disabled:opacity-50';

export function AttachButton({ onPick, disabled, multiple }: { onPick: (files: FileList | null) => void; disabled: boolean; multiple: boolean }) {
  const label = multiple ? t('Attach files') : t('Attach a file');
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button
        type="button"
        disabled={disabled}
        onClick={() => input.current?.click()}
        aria-label={label}
        title={label}
        className={`${iconSlot} first:-ml-2.5`}
      >
        <UiIcon name="paperclip" className="h-5 w-5" />
      </button>
      <input
        ref={input}
        type="file"
        multiple={multiple}
        hidden
        onChange={(e) => {
          onPick(e.target.files);
          e.target.value = ''; // the same file can be picked again after removing it
        }}
      />
    </>
  );
}

export function AttachedFiles({ files, onRemove, disabled }: { files: File[]; onRemove: (i: number) => void; disabled: boolean }) {
  if (!files.length) return null;
  return (
    <ul className="mb-2 flex flex-wrap gap-1.5" aria-label={t('Attached files')}>
      {files.map((f, i) => (
        <li key={`${f.name}-${i}`} className="flex items-center gap-1 rounded-full bg-fill py-0.5 pl-2.5 pr-1 text-xs">
          <UiIcon name="paperclip" className="h-3.5 w-3.5" />
          <span className="max-w-[12rem] truncate">{f.name}</span>
          <RemoveButton label={t('Remove {name}', { name: f.name })} onClick={() => onRemove(i)} disabled={disabled} />
        </li>
      ))}
    </ul>
  );
}

/**
 * The whole box, to put inside a <form> whose onSubmit sends (the Send button); `onSend` is for Shift+Enter, and only called when the button could be pressed. `attach` (from useAttachments) left out: no files can be added. `canSend`: anything else the caller
 * needs before sending (recipients). `answering`: the message being answered, quoted above with a × to drop it. `focusOn`: the text gets the focus when this changes to something.
 */
export function Composer({
  text,
  onText,
  attach,
  sending,
  error,
  canSend = true,
  fileAlone = false,
  narrow = false,
  answering,
  onSend,
  label,
  hint,
  focusOn,
  onFormat,
  mentions,
}: {
  text: string;
  onText: (v: string) => void;
  attach?: ReturnType<typeof useAttachments>;
  sending: boolean;
  error: string | null;
  canSend?: boolean;
  /** A file can be sent without any text. */
  fileAlone?: boolean;
  /** In a narrow column: Send is the round icon of a phone on a computer too, so the text has the room. */
  narrow?: boolean;
  answering?: { quoted: QuotedMessage; cancelLabel: string; onCancel: () => void } | null;
  onSend: () => void;
  label: string;
  /** As in MessageInput. */
  hint?: string;
  focusOn?: unknown;
  /** Offers to write it with formatting instead, in the text editor (RichTextOverlay). */
  onFormat?: () => void;
  /** Typing @ names someone (discussion replies). */
  mentions?: MentionSupport;
}) {
  const problem = error ?? attach?.problem;
  const empty = !text.trim() && !(fileAlone && attach?.files.length);
  const blocked = sending || !canSend || empty;
  const row = useRef<HTMLDivElement>(null);
  const byKey = useFocusBack(sending, () => row.current?.querySelector('textarea'));
  const sendByKey = () => {
    if (blocked) return;
    byKey.current = true;
    onSend();
  };
  return (
    <>
      {problem && <p role="alert" className="mb-2 text-xs text-red-700 dark:text-red-300">{problem}</p>}
      {answering && (
        <div className="mb-2 flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <Quote quoted={answering.quoted} />
          </div>
          <RemoveButton label={answering.cancelLabel} onClick={answering.onCancel} disabled={sending} />
        </div>
      )}
      {attach && <AttachedFiles files={attach.files} onRemove={attach.remove} disabled={sending} />}
      <div ref={row} className="flex items-end gap-2">
        {attach && <AttachButton onPick={attach.add} disabled={sending} multiple={attach.max > 1} />}
        {onFormat && (
          <button
            type="button"
            disabled={sending}
            onClick={onFormat}
            aria-label={t('Write with formatting')}
            title={t('Write with formatting')}
            className={`${iconSlot} first:-ml-2.5`}
          >
            <UiIcon name="pencil" className="h-5 w-5" />
          </button>
        )}
        <MessageInput value={text} onChange={onText} onSend={sendByKey} disabled={sending} label={label} hint={hint} focusOn={focusOn} mentions={mentions} />
        <button
          type="submit"
          onClick={() => void (byKey.current = false)}
          disabled={blocked}
          title={withSendKey(t('Send'))}
          // As tall as the attach button and one line of the box, so the three line up; on a phone, a round icon.
          className={`inline-flex h-10 shrink-0 items-center justify-center rounded-full bg-accent-600 text-sm font-medium text-white hover:bg-accent-700 disabled:opacity-50 ${narrow ? 'w-10' : 'px-4 max-md:w-10 max-md:px-0'}`}
        >
          <UiIcon name="send" className={`h-5 w-5 ${narrow ? '' : 'md:hidden'} ${sending ? 'animate-pulse' : ''}`} />
          <span className={narrow ? 'sr-only' : 'max-md:sr-only'}>{sending ? t('Sending…') : t('Send')}</span>
        </button>
      </div>
    </>
  );
}
