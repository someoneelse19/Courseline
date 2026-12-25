import { lazy, Suspense, useRef, useState, type ReactNode } from 'react';
import { useApi, useAuth } from '../context/AuthContext';
import { useUnsaved } from '../context/TrailContext';
import { useFocusBack } from '../hooks/useFocusBack';
import { t } from '../i18n';
import { cleanEditorHtml, isEditorEmpty } from '../lib/editorHtml';
import { withSendKey } from '../lib/sendKey';
import { discardFirst } from './Question';
import { Overlay, OverlayPanel, overlayButton } from './Overlay';
import { TypedBack } from './TypedBack';
import { buttonClass, ErrorMessage, fieldClass, Spinner } from './ui';

// The editor (and Tiptap with it) loads the first time it is opened.
const RichTextEditor = lazy(() => import('./RichTextEditor').then((m) => ({ default: m.RichTextEditor })));

/**
 * The text-entry editor in the app's overlay, for writing or editing formatted text that is not a submission: a
 * discussion reply, a reply being edited, a new discussion. `onSave` gets the cleaned HTML; when it throws, the error
 * shows and the text stays. Once something is changed, a click outside does nothing and the other ways to close ask first.
 * Leaving the page asks nothing: the text is kept for `keepAs`, and there again when the same is opened (`useUnsaved`).
 *
 * With `onTyped` instead of `onSave`, the text is kept as it is typed (a quiz's written answer): there is nothing to save or
 * to lose, so there is no Cancel, no way to close asks, and `saveLabel` names the button that closes it.
 */
export function RichTextOverlay({
  title,
  initial = '',
  ariaLabel,
  placeholder,
  saveLabel,
  sends = false,
  boxAfter,
  canSave = true,
  heading,
  keepAs,
  changedNote,
  note,
  onSave,
  onTyped,
  onClose,
}: {
  title: string;
  initial?: string;
  ariaLabel: string;
  placeholder?: string;
  saveLabel: string;
  /** The button sends the text to people, so Shift+Enter does too. Not where it saves, or is part of handing in work. */
  sends?: boolean;
  /** The box that stays on the page once this one has sent: the next text is written there. */
  boxAfter?: () => HTMLElement | null | undefined;
  /** Something else must be filled in too (a title). */
  canSave?: boolean;
  /** The title it has, or '': shows a field for it above the text, which must be filled in to save. */
  heading?: string;
  /** What to say when kept text comes back and `initial` or `heading` is no longer what it was (`TypedBack`). */
  changedNote?: string;
  /** Next to the buttons (whether the text is saved, with `onTyped`). */
  note?: ReactNode;
  onClose: () => void;
} & ({ onSave: (html: string, heading: string) => Promise<void>; keepAs: string; onTyped?: undefined } | { onTyped: (html: string) => void; keepAs?: undefined; onSave?: undefined })) {
  const api = useApi();
  const { baseUrl, user } = useAuth();
  const text = useUnsaved(keepAs ?? null, { html: initial, heading: heading ?? '' });
  const { html } = text.value;
  const [round, setRound] = useState(0); // another one: the editor starts over
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  // The editor writes the same text its own way as soon as it is touched: that alone is no change.
  const asOpened = useRef(initial);
  const changed = !onTyped && text.typed;
  const ready = canSave && !isEditorEmpty(html) && (heading === undefined || !!text.value.heading.trim());
  const editor = useRef<HTMLDivElement>(null);
  const byKey = useFocusBack(sends && saving, () => editor.current?.querySelector<HTMLElement>('[contenteditable=true], textarea'), boxAfter);
  // Not while it is being sent, as Cancel cannot be pressed then either: it may be gone before the question is answered.
  const leave = () => {
    if (saving) return;
    discardFirst(changed, () => {
      text.forget();
      onClose();
    });
  };
  const type = (next: string) => {
    text.change({ html: next === asOpened.current ? initial : next });
    onTyped?.(isEditorEmpty(next) ? '' : cleanEditorHtml(next));
  };
  const save = async (key = false) => {
    if (!onSave) return onClose();
    if (saving || !ready) return;
    byKey.current = key;
    setSaving(true);
    setError(null);
    try {
      await text.send(() => onSave(cleanEditorHtml(html), text.value.heading.trim()));
    } catch (e) {
      setError(e as Error);
      setSaving(false);
    }
  };
  return (
    <Overlay onClose={leave} onPressOutside={() => !changed && !saving && onClose()} label={title}>
      <OverlayPanel
        tall
        title={title}
        onClose={leave}
        bodyClassName=""
        footer={
          <div className="space-y-2">
            {error && <ErrorMessage action error={error} />}
            <div className="flex flex-wrap items-center justify-end gap-2">
              {note}
              {onSave && (
                <button type="button" onClick={leave} disabled={saving} className={overlayButton}>
                  {t('Cancel')}
                </button>
              )}
              <button type="button" onClick={() => void save()} disabled={!!onSave && (saving || !ready)} title={sends ? withSendKey(saveLabel) : undefined} className={buttonClass('primary')}>
                {saving ? t('Saving…') : saveLabel}
              </button>
            </div>
          </div>
        }
      >
        {/* Nothing more is typed in what is being sent: it would be neither sent nor kept. */}
        <div {...(saving && { inert: '' })} className="flex h-full min-h-0 flex-col">
          <TypedBack
            back={text.back}
            failed={text.failed}
            restart={() => {
              text.restart();
              setError(null);
              setRound(round + 1);
            }}
            changed={changedNote}
            className="shrink-0 border-b border-separator px-4 py-2"
          />
          {heading !== undefined && (
            <div className="shrink-0 border-b border-separator px-4 py-2">
              <input
                value={text.value.heading}
                autoFocus={!heading}
                maxLength={255}
                aria-label={t('Title')}
                placeholder={t('Title')}
                onChange={(e) => text.change({ heading: e.target.value })}
                className={`w-full px-3 py-2 text-sm ${fieldClass}`}
              />
            </div>
          )}
          <div ref={editor} className="min-h-0 flex-1">
            <Suspense fallback={<Spinner label={t('Opening the editor…')} />}>
              <RichTextEditor key={round} value={html} onChange={type} onSend={sends ? () => void save(true) : undefined} onReady={(own) => !text.back && (asOpened.current = own)} ariaLabel={ariaLabel} placeholder={placeholder} baseUrl={baseUrl} userId={user?.id ?? null} upload={(file) => api.uploadEditorFile(file)} />
            </Suspense>
          </div>
        </div>
      </OverlayPanel>
    </Overlay>
  );
}
