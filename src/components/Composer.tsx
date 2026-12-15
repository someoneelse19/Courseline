import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { t } from '../i18n';
import type { QuotedMessage } from '../lib/messages';
import { Quote } from './ChatBubbles';
import { UiIcon } from './icons';
import { RemoveButton } from './ui';

// The box a message is written in: the attach button, the text (Enter sends) and Send. Used by Messages and by the
// replies to announcements and discussions.

const MAX_FILES = 10;
const MAX_FILES_BYTES = 25 * 1024 * 1024; // the extension takes the same (extension/lib/message.js)

/** Files to attach: adding (within the limits), removing, and an error when a limit is hit. With `max` 1, a new one replaces it. */
export function useAttachments(max = MAX_FILES) {
  const [files, setFiles] = useState<File[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const add = (picked: FileList | null) => {
    if (!picked?.length) return;
    const next = max === 1 ? [picked[0]] : [...files, ...Array.from(picked)];
    if (next.length > max) return setProblem(t('Up to {n} files per message.', { n: max }));
    if (next.reduce((n, f) => n + f.size, 0) > MAX_FILES_BYTES) return setProblem(t('Attachments can be up to 25 MB in all.'));
    setProblem(null);
    setFiles(next);
  };
  const remove = (i: number) => setFiles((list) => list.filter((_, j) => j !== i));
  return { files, add, remove, clear: () => setFiles([]), problem, max };
}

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
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-muted hover:bg-fill hover:text-label disabled:opacity-50"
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

/** A textarea that sends on Enter (Shift+Enter for a new line) and grows with its text. */
function MessageInput({ value, onChange, onSend, disabled, label, focusOn }: { value: string; onChange: (v: string) => void; onSend: () => void; disabled: boolean; label: string; focusOn?: unknown }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (focusOn) ref.current?.focus();
  }, [focusOn]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [value]);
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      onSend();
    }
  };
  return (
    <textarea
      ref={ref}
      rows={1}
      value={value}
      disabled={disabled}
      aria-label={label}
      placeholder={label}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={onKeyDown}
      className="max-h-40 min-h-[2.5rem] w-full resize-none rounded-2xl border border-control bg-surface px-3.5 py-2 text-sm"
    />
  );
}

/**
 * The whole box, to put inside a <form> whose onSubmit sends (the Send button); `onSend` is for Enter. `attach` (from useAttachments) left out: no files can be added. `canSend`: anything else the caller
 * needs before sending (recipients). `answering`: the message being answered, quoted above with a × to drop it. `focusOn`: the text gets the focus when this changes to something.
 */
export function Composer({
  text,
  onText,
  attach,
  sending,
  error,
  canSend = true,
  answering,
  onSend,
  label,
  focusOn,
  onFormat,
}: {
  text: string;
  onText: (v: string) => void;
  attach?: ReturnType<typeof useAttachments>;
  sending: boolean;
  error: string | null;
  canSend?: boolean;
  answering?: { quoted: QuotedMessage; cancelLabel: string; onCancel: () => void } | null;
  onSend: () => void;
  label: string;
  focusOn?: unknown;
  /** Offers to write it with formatting instead, in the text editor (RichTextOverlay). */
  onFormat?: () => void;
}) {
  const problem = error ?? attach?.problem;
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
      <div className="flex items-end gap-2">
        {attach && <AttachButton onPick={attach.add} disabled={sending} multiple={attach.max > 1} />}
        {onFormat && (
          <button
            type="button"
            disabled={sending}
            onClick={onFormat}
            aria-label={t('Write with formatting')}
            title={t('Write with formatting')}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-muted hover:bg-fill hover:text-label disabled:opacity-50"
          >
            <UiIcon name="pencil" className="h-5 w-5" />
          </button>
        )}
        <MessageInput value={text} onChange={onText} onSend={onSend} disabled={sending} label={label} focusOn={focusOn} />
        <button
          type="submit"
          disabled={sending || !canSend || !text.trim()}
          className="shrink-0 rounded-full bg-accent-600 px-4 py-2 text-sm font-medium text-white hover:bg-accent-700 disabled:opacity-50"
        >
          {sending ? t('Sending…') : t('Send')}
        </button>
      </div>
    </>
  );
}
