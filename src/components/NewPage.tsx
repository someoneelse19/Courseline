import { useState } from 'react';
import type { Page } from '../api/types';
import { useApi } from '../context/AuthContext';
import { useQueryStore } from '../context/DataContext';
import { useOnScreen } from '../context/TrailContext';
import { changedByPageEdit, pageContext } from '../lib/pageEditing';
import { t } from '../i18n';
import { RichTextOverlay } from './RichTextOverlay';
import { AddButton } from './AddButton';

/**
 * **New page** in a course or group whose pages students write (token mode; the caller decides): a title and its text,
 * in the rich text editor. Canvas publishes a student's page at once.
 */
export function NewPage(props: Omit<NewPageFormProps, 'onClose'>) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <AddButton label={t('New page')} inCard={props.where === 'group'} onClick={() => setOpen(true)} />
      {open && <NewPageForm {...props} onClose={() => setOpen(false)} />}
    </>
  );
}

interface NewPageFormProps {
  where: 'course' | 'group';
  id: number;
  onCreated?: (page: Page) => void;
  onClose: () => void;
}

/** The page being written, for a screen with a button of its own. */
export function NewPageForm({ where, id, onCreated, onClose }: NewPageFormProps) {
  const api = useApi();
  const store = useQueryStore();
  const onScreen = useOnScreen();
  const create = async (html: string, title: string) => {
    const page = await api.createPage(pageContext(where, id), title, html);
    onClose();
    store.refreshMatching((key) => changedByPageEdit(key, where, id, page.url ?? ''));
    if (onScreen()) onCreated?.(page);
  };
  return (
    <RichTextOverlay
      title={t('New page')}
      ariaLabel={t('Page text')}
      saveLabel={t('Create page')}
      heading=""
      keepAs={`new page ${pageContext(where, id)}`}
      onSave={create}
      onClose={onClose}
    />
  );
}
