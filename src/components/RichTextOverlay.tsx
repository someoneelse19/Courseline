import { lazy, Suspense, useRef, useState, type ReactNode } from 'react';
import { useApi, useAuth } from '../context/AuthContext';
import { t } from '../i18n';
import { cleanEditorHtml, isEditorEmpty } from '../lib/editorHtml';
import { Overlay, OverlayPanel, overlayButton } from './Overlay';
import { buttonClass, ErrorMessage, Spinner } from './ui';

// The editor (and Tiptap with it) loads the first time it is opened.
const RichTextEditor = lazy(() => import('./RichTextEditor').then((m) => ({ default: m.RichTextEditor })));

/**
 * The text-entry editor in the app's overlay, for writing or editing formatted text that is not a submission: a
 * discussion reply, a reply being edited, a new discussion. `onSave` gets the cleaned HTML; when it throws, the error
 * shows and the text stays. Once something is changed, a click outside does nothing and the other ways to close ask first.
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
  canSave = true,
  header,
  headerChanged = false,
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
  /** Something else must be filled in too (a title). */
  canSave?: boolean;
  /** Something to fill in above the text (a title). */
  header?: ReactNode;
  /** Something was typed in `header`: closing asks, as it does for the text. */
  headerChanged?: boolean;
  /** Next to the buttons (whether the text is saved, with `onTyped`). */
  note?: ReactNode;
  onClose: () => void;
} & ({ onSave: (html: string) => Promise<void>; onTyped?: undefined } | { onTyped: (html: string) => void; onSave?: undefined })) {
  const api = useApi();
  const { baseUrl, user } = useAuth();
  const [html, setHtml] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  // The editor writes the same text its own way as soon as it is touched: that alone is no change.
  const asOpened = useRef(initial);
  const changed = !onTyped && (headerChanged || (html !== initial && html !== asOpened.current));
  const leave = () => {
    if (!changed || window.confirm(t('Discard what you typed?'))) onClose();
  };
  const type = (next: string) => {
    setHtml(next);
    onTyped?.(isEditorEmpty(next) ? '' : cleanEditorHtml(next));
  };
  const save = async () => {
    if (!onSave) return onClose();
    if (saving || !canSave || isEditorEmpty(html)) return;
    setSaving(true);
    setError(null);
    try {
      await onSave(cleanEditorHtml(html));
    } catch (e) {
      setError(e as Error);
      setSaving(false);
    }
  };
  return (
    <Overlay onClose={leave} onPressOutside={() => !changed && onClose()} label={title}>
      <OverlayPanel
        tall
        title={title}
        onClose={leave}
        bodyClassName=""
        footer={
          <div className="space-y-2">
            {error && <ErrorMessage error={error} />}
            <div className="flex flex-wrap items-center justify-end gap-2">
              {note}
              {onSave && (
                <button type="button" onClick={leave} disabled={saving} className={overlayButton}>
                  {t('Cancel')}
                </button>
              )}
              <button type="button" onClick={() => void save()} disabled={!!onSave && (saving || !canSave || isEditorEmpty(html))} className={buttonClass('primary')}>
                {saving ? t('Saving…') : saveLabel}
              </button>
            </div>
          </div>
        }
      >
        <div className="flex h-full min-h-0 flex-col">
          {header && <div className="shrink-0 border-b border-separator px-4 py-2">{header}</div>}
          <div className="min-h-0 flex-1">
            <Suspense fallback={<Spinner label={t('Opening the editor…')} />}>
              <RichTextEditor value={html} onChange={type} onReady={(own) => (asOpened.current = own)} ariaLabel={ariaLabel} placeholder={placeholder} baseUrl={baseUrl} userId={user?.id ?? null} upload={(file) => api.uploadEditorFile(file)} />
            </Suspense>
          </div>
        </div>
      </OverlayPanel>
    </Overlay>
  );
}
