import { useState } from 'react';
import type { Page } from '../api/types';
import { useApi } from '../context/AuthContext';
import { useQueryStore } from '../context/DataContext';
import { usePageRevision, usePageRevisions } from '../hooks/useCanvasData';
import { formatDue } from '../lib/format';
import { canEditPage, changedByPageEdit, pageContext } from '../lib/pageEditing';
import { HtmlContent } from './HtmlContent';
import { Overlay, OverlayPanel } from './Overlay';
import { RichTextOverlay } from './RichTextOverlay';
import { buttonClass, EmptyState, ErrorMessage, Spinner } from './ui';
import { t } from '../i18n';

// Edit and History for a page the teacher lets students edit (Canvas's editing_roles): the page's text in the rich
// text editor (only the body changes; Canvas keeps the title), and its saved versions, each one to read and restore.
// In a group, where Canvas lets every member, Delete too.
// Shown above the page's text in a course's Pages tab and on a group's page. Token mode (the caller decides).

export function PageTools({ where, id, page }: { where: 'course' | 'group'; id: number; page: Page }) {
  const api = useApi();
  const store = useQueryStore();
  const [editing, setEditing] = useState(false);
  const [history, setHistory] = useState(false);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const slug = page.url ?? '';
  if (!slug || !canEditPage(page, where)) return null;
  const context = pageContext(where, id);
  const refresh = () => store.refreshMatching((key) => changedByPageEdit(key, where, id, slug));

  const save = async (html: string) => {
    await api.updatePage(context, slug, html);
    setEditing(false);
    refresh();
  };

  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.deletePage(context, slug);
      refresh();
    } catch (err) {
      setError(err as Error);
      setBusy(false);
    }
  };

  return (
    <div className="mb-3 flex flex-wrap items-center gap-2">
      <button type="button" onClick={() => setEditing(true)} className={buttonClass('secondary', 'sm')}>
        {t('Edit page')}
      </button>
      <button type="button" onClick={() => setHistory(true)} className={buttonClass('ghost', 'sm')}>
        {t('History')}
      </button>
      {where === 'group' && !asking && (
        <button type="button" onClick={() => setAsking(true)} className={buttonClass('ghost', 'sm')}>
          {t('Delete page')}
        </button>
      )}
      {asking && (
        <div role="group" aria-label={t('Delete page')} className="flex w-full flex-wrap items-center gap-2 rounded-md bg-fill p-3 text-sm">
          <span className="w-full">{t('Delete this page for everyone in the group?')}</span>
          <button type="button" disabled={busy} onClick={() => void remove()} className={`${buttonClass('secondary', 'sm')} text-red-700 dark:text-red-400`}>
            {t('Delete')}
          </button>
          <button type="button" disabled={busy} onClick={() => setAsking(false)} className={buttonClass('ghost', 'sm')}>
            {t('Cancel')}
          </button>
          {error && <ErrorMessage error={error} />}
        </div>
      )}
      {editing && (
        <RichTextOverlay
          title={t('Edit {title}', { title: page.title ?? slug })}
          initial={page.body ?? ''}
          ariaLabel={t('Page text')}
          saveLabel={t('Save page')}
          onSave={save}
          onClose={() => setEditing(false)}
        />
      )}
      {history && <PageHistory context={context} slug={slug} title={page.title ?? slug} onRestored={refresh} onClose={() => setHistory(false)} />}
    </div>
  );
}

/** The page's versions, newest first; picking one shows it, and an older one can be made current again. */
function PageHistory({ context, slug, title, onRestored, onClose }: { context: string; slug: string; title: string; onRestored: () => void; onClose: () => void }) {
  const api = useApi();
  const revisions = usePageRevisions(context, slug, true);
  const [picked, setPicked] = useState<number | null>(null);
  const revision = usePageRevision(context, slug, picked);
  const [restoring, setRestoring] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const list = [...(revisions.data ?? [])].sort((a, b) => Number(b.revision_id) - Number(a.revision_id));
  const current = list.find((r) => r.latest) ?? list[0];
  const shown = picked ?? (current ? Number(current.revision_id) : null);
  const restore = async () => {
    if (shown == null) return;
    setRestoring(true);
    setError(null);
    try {
      await api.revertPage(context, slug, shown);
      onRestored();
      onClose();
    } catch (err) {
      setError(err as Error);
      setRestoring(false);
    }
  };
  const isCurrent = current != null && shown === Number(current.revision_id);

  return (
    <Overlay onClose={onClose} label={t('History of {title}', { title })}>
      <OverlayPanel tall title={t('History of {title}', { title })} onClose={onClose} bodyClassName="px-4 py-4 sm:px-6">
        {revisions.error ? (
          <ErrorMessage error={revisions.error} onRetry={revisions.refetch} />
        ) : !revisions.data ? (
          <Spinner />
        ) : list.length === 0 ? (
          <EmptyState>{t('Canvas has no earlier versions of this page.')}</EmptyState>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-[15rem_1fr]">
            <ol className="space-y-1" aria-label={t('Versions')}>
              {list.map((r) => {
                const on = Number(r.revision_id) === shown;
                return (
                  <li key={r.revision_id}>
                    <button
                      type="button"
                      aria-pressed={on}
                      onClick={() => setPicked(Number(r.revision_id))}
                      className={`w-full rounded-md px-3 py-2 text-left text-sm ${on ? 'bg-accent-50 text-accent-900 ring-1 ring-accent-500 dark:bg-accent-950 dark:text-accent-100' : 'hover:bg-fill'}`}
                    >
                      <span className="block font-medium">{formatDue(r.updated_at)}</span>
                      <span className="block text-xs text-muted">
                        {r.edited_by?.display_name ?? t('Someone')}
                        {r.latest ? ` · ${t('Current')}` : ''}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
            <div className="min-w-0 space-y-3">
              {!isCurrent && (
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" disabled={restoring} onClick={() => void restore()} className={buttonClass('primary', 'sm')}>
                    {restoring ? t('Restoring…') : t('Restore this version')}
                  </button>
                  <span className="text-xs text-muted">{t('Canvas keeps the current text as a version too.')}</span>
                </div>
              )}
              {error && <ErrorMessage error={error} />}
              {picked != null && revision.error ? (
                <ErrorMessage error={revision.error} onRetry={revision.refetch} />
              ) : picked != null && !revision.data ? (
                <Spinner />
              ) : picked != null && revision.data ? (
                revision.data.body ? <HtmlContent html={revision.data.body} /> : <EmptyState>{t('This version is empty.')}</EmptyState>
              ) : (
                <p className="text-sm text-muted">{t('Pick a version to read it.')}</p>
              )}
            </div>
          </div>
        )}
      </OverlayPanel>
    </Overlay>
  );
}
