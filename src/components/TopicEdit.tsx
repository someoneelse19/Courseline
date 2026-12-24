import { useState } from 'react';
import type { DiscussionTopic, TopicContext } from '../api/types';
import { useApi } from '../context/AuthContext';
import { useQueryStore } from '../context/DataContext';
import { t } from '../i18n';
import { changedByTopic } from '../lib/discussions';
import { RichTextOverlay } from './RichTextOverlay';
import { buttonClass, fieldClass } from './ui';

/**
 * **Edit** and **Delete** on a discussion or announcement the student may change: Canvas says so on the topic
 * (`permissions.update`, `permissions.delete`), normally for their own where the course lets students edit. Edit opens
 * the title and the text in the rich text overlay; Delete asks first and then calls `onDeleted` (the page goes back to
 * the list). Token mode only: the caller leaves it out otherwise.
 */
export function TopicEdit({ context, topic, onDeleted }: { context: TopicContext; topic: DiscussionTopic; onDeleted: () => void }) {
  const api = useApi();
  const store = useQueryStore();
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(topic.title);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canEdit = !!topic.permissions?.update;
  const canDelete = !!topic.permissions?.delete;
  if (!canEdit && !canDelete) return null;

  const save = async (html: string) => {
    await api.updateDiscussion(context, topic.id, { title: title.trim(), message: html });
    store.refreshMatching((key) => changedByTopic(key, context, topic.id));
    setEditing(false);
  };
  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.deleteDiscussion(context, topic.id);
      store.refreshMatching((key) => changedByTopic(key, context, topic.id, true));
      onDeleted();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <>
      {canEdit && (
        <button
          type="button"
          onClick={() => {
            setTitle(topic.title);
            setEditing(true);
          }}
          className={buttonClass()}
        >
          {t('Edit')}
        </button>
      )}
      {canDelete && !confirming && (
        <button type="button" onClick={() => setConfirming(true)} className={buttonClass()}>
          {t('Delete')}
        </button>
      )}
      {confirming && (
        <div className="flex w-full flex-wrap items-center justify-end gap-2 text-sm">
          <span>{t('Delete “{title}”? Its replies go too, and Canvas cannot bring it back.', { title: topic.title })}</span>
          <button type="button" onClick={() => void remove()} disabled={busy} className={`${buttonClass('secondary', 'sm')} text-red-700 dark:text-red-300`}>
            {busy ? t('Deleting…') : t('Delete')}
          </button>
          <button type="button" onClick={() => setConfirming(false)} disabled={busy} className={buttonClass('ghost', 'sm')}>
            {t('Cancel')}
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="w-full text-right text-xs text-red-700 dark:text-red-300">
          {error}
        </p>
      )}
      {editing && (
        <RichTextOverlay
          title={t('Edit {title}', { title: topic.title })}
          initial={topic.message ?? ''}
          ariaLabel={t('Text')}
          saveLabel={t('Save changes')}
          canSave={!!title.trim()}
          header={
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              aria-label={t('Title')}
              placeholder={t('Title')}
              className={`w-full px-3 py-1.5 ${fieldClass}`}
            />
          }
          headerChanged={title !== topic.title}
          onSave={save}
          onClose={() => setEditing(false)}
        />
      )}
    </>
  );
}
