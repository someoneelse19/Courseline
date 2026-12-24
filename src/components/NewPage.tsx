import { useState } from 'react';
import type { Page } from '../api/types';
import { useApi } from '../context/AuthContext';
import { useQueryStore } from '../context/DataContext';
import { changedByPageEdit, pageContext } from '../lib/pageEditing';
import { t } from '../i18n';
import { RichTextOverlay } from './RichTextOverlay';
import { UiIcon } from './icons';
import { buttonClass, fieldClass } from './ui';

/**
 * **New page** in a course or group whose pages students write (token mode; the caller decides): a title and its text,
 * in the rich text editor. Canvas publishes a student's page at once.
 */
export function NewPage({ where, id, onCreated }: { where: 'course' | 'group'; id: number; onCreated?: (page: Page) => void }) {
  const api = useApi();
  const store = useQueryStore();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const create = async (html: string) => {
    const page = await api.createPage(pageContext(where, id), title.trim(), html);
    setOpen(false);
    setTitle('');
    store.refreshMatching((key) => changedByPageEdit(key, where, id, page.url ?? ''));
    onCreated?.(page);
  };
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={t('New page')} title={t('New page')} className={buttonClass('secondary', 'sm')}>
        <UiIcon name="plus" className="h-4 w-4 md:hidden" />
        <span className="max-md:hidden">{t('New page')}</span>
      </button>
      {open && (
        <RichTextOverlay
          title={t('New page')}
          ariaLabel={t('Page text')}
          saveLabel={t('Create page')}
          canSave={!!title.trim()}
          header={
            <input
              value={title}
              autoFocus
              maxLength={255}
              aria-label={t('Title')}
              placeholder={t('Title')}
              onChange={(e) => setTitle(e.target.value)}
              className={`w-full px-3 py-2 text-sm ${fieldClass}`}
            />
          }
          headerChanged={title !== ''}
          onSave={create}
          onClose={() => {
            setOpen(false);
            setTitle('');
          }}
        />
      )}
    </>
  );
}
