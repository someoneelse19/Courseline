import { lazy, Suspense, useCallback, useId, useRef, useState, type FormEvent } from 'react';
import type { Assignment } from '../api/types';
import { useApi, useAuth } from '../context/AuthContext';
import { cleanEditorHtml, countWords, draftOwner, isEditorEmpty, loadDraft, saveDraft } from '../lib/editorHtml';
import { HtmlContent } from './HtmlContent';
import { Overlay, OverlayPanel, overlayButton } from './Overlay';
import { TabBar } from './TabBar';
import { actionsClass, buttonClass, Card, ErrorMessage, fieldClass, RemoveButton, Spinner, tabClass, linkClass } from './ui';
import { htmlText } from '../lib/html';
import { formatNumber } from '../lib/format';
import { t, tc } from '../i18n';
import { UiIcon } from './icons';

// The editor (and Tiptap with it) loads the first time it is opened.
const RichTextEditor = lazy(() => import('./RichTextEditor').then((m) => ({ default: m.RichTextEditor })));

interface SubmissionFormProps {
  courseId: number;
  assignmentId: number;
  assignment: Assignment;
  onSubmitted?: () => void;
  /** Something is already handed in: the card offers to resubmit (a new attempt). */
  resubmit?: boolean;
}

// One picked file. `uploadedId` is set once Canvas has confirmed the upload, so a retry after a
// failed submit never uploads the same file twice.
interface PickedFile {
  key: number;
  file: File;
  uploadedId?: number;
  status: 'ready' | 'uploading' | 'uploaded' | 'error';
  error?: string;
  /** Not one of the assignment's allowed file types: never uploaded, and blocks the submit until removed. */
  blocked?: boolean;
}

const extensionOf = (name: string) => name.split('.').pop()?.toLowerCase() ?? '';
const megabytes = (bytes: number) => formatNumber(bytes / 1024 / 1024, 1);

export function SubmissionForm({ courseId, assignmentId, assignment, onSubmitted, resubmit = false }: SubmissionFormProps) {
  const api = useApi();
  const { baseUrl, user } = useAuth();
  const [tab, setTab] = useState<'upload' | 'text' | 'url'>('upload');
  const [url, setUrl] = useState('');
  const [files, setFiles] = useState<PickedFile[]>([]);
  // Text entry: written in the editor overlay, kept as a draft in this browser until it is submitted.
  const owner = draftOwner(baseUrl, user?.id);
  const [text, setTextState] = useState(() => loadDraft(owner, courseId, assignmentId));
  const [editorOpen, setEditorOpen] = useState(false);
  const setText = useCallback(
    (html: string) => {
      setTextState(html);
      saveDraft(owner, courseId, assignmentId, html);
    },
    [owner, courseId, assignmentId],
  );
  const closeEditor = useCallback(() => setEditorOpen(false), []);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const nextKey = useRef(0);
  const formId = useId();

  const types = assignment.submission_types ?? [];
  const canUpload = types.includes('online_upload');
  const canText = types.includes('online_text_entry');
  const canUrl = types.includes('online_url');
  const allowed = (assignment.allowed_extensions ?? []).map((e) => e.toLowerCase().replace(/^\./, ''));

  if (!canUpload && !canText && !canUrl) return null;
  // Whichever tab is not offered must not be the active one.
  const offered = { upload: canUpload, text: canText, url: canUrl };
  const activeTab = offered[tab] ? tab : canUpload ? 'upload' : canText ? 'text' : 'url';

  const update = (key: number, patch: Partial<PickedFile>) => setFiles((prev) => prev.map((f) => (f.key === key ? { ...f, ...patch } : f)));

  const addFiles = (picked: FileList | null) => {
    if (!picked) return;
    const next: PickedFile[] = Array.from(picked).map((file) => {
      const blocked = allowed.length > 0 && !allowed.includes(extensionOf(file.name));
      return {
        key: nextKey.current++,
        file,
        status: blocked ? 'error' : 'ready',
        blocked,
        error: blocked ? t('Not an allowed file type (allowed: {allowed})', { allowed: allowed.join(', ') }) : undefined,
      };
    });
    setFiles((prev) => [...prev, ...next]);
  };

  const removeFile = (key: number) => setFiles((prev) => prev.filter((f) => f.key !== key));

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      if (activeTab === 'upload') {
        if (files.some((f) => f.blocked)) {
          throw new Error(t('Remove the files with the wrong type, then submit again.'));
        }
        // Upload one at a time (gentle on Canvas's rate limit); skip anything already uploaded.
        const ids: number[] = [];
        let failed = 0;
        for (const item of files) {
          if (item.uploadedId !== undefined) {
            ids.push(item.uploadedId);
            continue;
          }
          update(item.key, { status: 'uploading', error: undefined });
          try {
            const uploaded = await api.uploadSubmissionFile(courseId, assignmentId, item.file);
            ids.push(uploaded.id);
            update(item.key, { status: 'uploaded', uploadedId: uploaded.id });
          } catch (err) {
            failed++;
            update(item.key, { status: 'error', error: err instanceof Error ? err.message : t('Upload failed') });
          }
        }
        if (failed > 0) throw new Error(failed === 1 ? t('1 file could not be uploaded, so nothing was submitted. Fix or remove it and submit again.') : t('{n} files could not be uploaded, so nothing was submitted. Fix or remove them and submit again.', { n: failed }));
        if (ids.length === 0) throw new Error(t('Choose at least one file.'));
        await api.submitAssignment(courseId, assignmentId, { submission_type: 'online_upload', file_ids: ids });
        setFiles([]);
        onSubmitted?.();
      } else if (activeTab === 'url') {
        if (!/^https?:\/\/\S+$/i.test(url.trim())) throw new Error(t('Enter a full web address, starting with https://'));
        await api.submitAssignment(courseId, assignmentId, { submission_type: 'online_url', url: url.trim() });
        setUrl('');
        onSubmitted?.();
      } else {
        if (isEditorEmpty(text)) throw new Error(t('Write something to submit.'));
        await api.submitAssignment(courseId, assignmentId, { submission_type: 'online_text_entry', body: cleanEditorHtml(text) });
        setText('');
        setEditorOpen(false);
        onSubmitted?.();
      }
    } catch (err) {
      setError(err as Error);
    } finally {
      setSubmitting(false);
    }
  };

  const canSubmit = activeTab === 'upload' ? files.length > 0 : activeTab === 'url' ? url.trim() !== '' : !isEditorEmpty(text);

  return (
    <Card title={resubmit ? t('Resubmit assignment') : t('Submit assignment')}>
      <TabBar className="mb-4">
        {canUpload && (
          <button type="button" aria-pressed={activeTab === 'upload'} onClick={() => setTab('upload')} className={tabClass(activeTab === 'upload')}>
            <UiIcon name="upload" />
            {t('File upload')}
          </button>
        )}
        {canText && (
          <button type="button" aria-pressed={activeTab === 'text'} onClick={() => setTab('text')} className={tabClass(activeTab === 'text')}>
            <UiIcon name="pencil" />
            {t('Text entry')}
          </button>
        )}
        {canUrl && (
          <button type="button" aria-pressed={activeTab === 'url'} onClick={() => setTab('url')} className={tabClass(activeTab === 'url')}>
            {t('Website URL')}
          </button>
        )}
      </TabBar>

      <form id={formId} onSubmit={handleSubmit} noValidate className="space-y-4">
        {activeTab === 'upload' && (
          <>
            <label className="block cursor-pointer rounded-lg border-2 border-dashed border-control p-6 text-center text-sm text-muted">
              <span className="font-medium text-accent-600 dark:text-accent-400">{t('Click to choose files')}</span>
              <input
                type="file"
                multiple
                aria-label={t('Choose files to submit')}
                onChange={(e) => {
                  addFiles(e.target.files);
                  e.target.value = ''; // lets the same file be picked again after removing it
                }}
                className="hidden"
              />
            </label>

            {files.length > 0 && (
              <ul className="space-y-2">
                {files.map((item) => (
                  <li
                    key={item.key}
                    className="flex items-center justify-between gap-2 rounded-lg bg-fill p-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{item.file.name}</p>
                      <p className="text-xs text-muted">{megabytes(item.file.size)} MB</p>
                      {item.status === 'uploading' && <p className="text-xs text-accent-600 dark:text-accent-400">{t('Uploading…')}</p>}
                      {item.status === 'uploaded' && <p className="flex items-center gap-1 text-xs text-green-700 dark:text-green-400"><UiIcon name="check" className="h-3.5 w-3.5" />{t('Uploaded')}</p>}
                      {item.status === 'error' && <p className="text-xs text-red-700 dark:text-red-400">{item.error}</p>}
                    </div>
                    <RemoveButton label={t('Remove {name}', { name: item.file.name })} onClick={() => removeFile(item.key)} disabled={item.status === 'uploading'} />
                  </li>
                ))}
              </ul>
            )}
          </>
        )}

        {activeTab === 'url' && (
          <input
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://"
            aria-label={t('Website URL')}
            className={`w-full px-3 py-2 ${fieldClass}`}
          />
        )}

        {activeTab === 'text' &&
          (isEditorEmpty(text) ? (
            <button
              type="button"
              onClick={() => setEditorOpen(true)}
              className="block w-full rounded-lg border-2 border-dashed border-control p-6 text-center text-sm text-muted hover:bg-fill"
            >
              <span className="inline-flex items-center gap-1.5 font-medium text-accent-600 dark:text-accent-400"><UiIcon name="pencil" />{t('Open the editor')}</span>
              <span className="mt-1 block text-xs">{t('Write your submission with the same tools as Canvas')}</span>
            </button>
          ) : (
            <div className="overflow-hidden rounded-lg border border-separator">
              {/* The draft, cut short; a click anywhere on it reopens the editor. */}
              <div onClick={() => setEditorOpen(true)} className="relative max-h-40 cursor-text overflow-hidden px-3 py-2">
                <div className="pointer-events-none">
                  <HtmlContent html={text} />
                </div>
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-surface" />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-separator px-3 py-1.5 text-xs text-muted">
                <span>
                  {t('{n} words', { n: countWords(htmlText(text)) })} · {t('Draft kept in this browser')}
                </span>
                <button type="button" onClick={() => setEditorOpen(true)} className={`inline-flex items-center gap-1 font-medium ${linkClass}`}>
                  <UiIcon name="pencil" className="h-3.5 w-3.5" />
                  {t('Continue editing')}
                </button>
              </div>
            </div>
          ))}

        {editorOpen && (
          <Overlay onClose={closeEditor} label={t('Text entry')}>
            <OverlayPanel
              tall
              title={`${assignment.name} · ${t('Text entry')}`}
              onClose={closeEditor}
              bodyClassName=""
              footer={
                <div className="space-y-2">
                  {error && <ErrorMessage action error={error} />}
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <p className="mr-auto text-xs text-muted">{t('Your draft is kept in this browser until you submit it.')}</p>
                    <button type="button" onClick={closeEditor} className={overlayButton}>
                      {tc('Done', 'button')}
                    </button>
                    <button
                      type="submit"
                      form={formId} // the overlay is not inside it (Overlay.tsx)
                      disabled={submitting || isEditorEmpty(text)}
                      className={buttonClass('primary')}
                    >
                      {submitting ? t('Submitting…') : resubmit ? t('Resubmit') : t('Submit')}
                    </button>
                  </div>
                </div>
              }
            >
              <Suspense fallback={<Spinner label={t('Opening the editor…')} />}>
                <RichTextEditor
                  value={text}
                  onChange={setText}
                  ariaLabel={t('Your submission')}
                  placeholder={t('Write your submission here…')}
                  baseUrl={baseUrl}
                  userId={user?.id ?? null}
                  upload={(file) => api.uploadEditorFile(file)}
                />
              </Suspense>
            </OverlayPanel>
          </Overlay>
        )}

        {error && !editorOpen && <ErrorMessage action error={error} />}

        <div className={actionsClass}>
          {activeTab === 'upload' && allowed.length > 0 && (
            <p className="mr-auto text-xs text-muted">{t('Allowed: {allowed}', { allowed: allowed.join(', ') })}</p>
          )}
          <button
            type="submit"
            disabled={submitting || !canSubmit}
            className={buttonClass('primary')}
          >
            {submitting ? t('Submitting…') : resubmit ? t('Resubmit') : t('Submit')}
          </button>
        </div>
      </form>
    </Card>
  );
}
