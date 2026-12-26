import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import type { TopicContext } from '../api/types';
import { useApi } from '../context/AuthContext';
import { useQueryStore } from '../context/DataContext';
import { useOnScreen, useUnsaved } from '../context/TrailContext';
import { t } from '../i18n';
import { contextKey, discussionRoute } from '../lib/discussions';
import { textToHtml } from '../lib/messages';
import { Composer, useAttachments } from './Composer';
import { discardFirst } from './Question';
import { RichTextOverlay } from './RichTextOverlay';
import { TypedBack } from './TypedBack';
import { buttonClass, Card } from './ui';
import { usePhone } from '../hooks/usePhone';
import { AddButton, EndButton, endButtonsClass } from './AddButton';

/**
 * "New discussion", a page's main button (token mode, where the student may start one: `allowed`), and the form it opens,
 * over the list (`children`). On a phone the button comes after the list; the form still opens over it.
 */
export function NewDiscussion({ context, allowed = true, children }: { context: TopicContext; allowed?: boolean; children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const phone = usePhone();
  const label = t('New discussion');
  return (
    <>
      {allowed && open && <DiscussionForm context={context} onClose={() => setOpen(false)} />}
      {allowed && !open && !phone && (
        <div className="mb-4 flex justify-end">
          <AddButton label={label} onClick={() => setOpen(true)} />
        </div>
      )}
      {children}
      {allowed && !open && phone && (
        <div className={endButtonsClass}>
          <EndButton label={label} onClick={() => setOpen(true)} />
        </div>
      )}
    </>
  );
}

/** Starting a discussion: a title, the text and one file at most. It opens on its own page once Canvas has it. */
export function DiscussionForm({ context, onClose }: { context: TopicContext; onClose: () => void }) {
  const api = useApi();
  const store = useQueryStore();
  const navigate = useNavigate();
  const onScreen = useOnScreen();
  const draft = useUnsaved(`new topic ${contextKey(context)}`, { title: '', text: '', files: [] as File[] });
  const { title, text } = draft.value;
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [formatting, setFormatting] = useState(false);
  const attach = useAttachments(draft.value.files, (files) => draft.change({ files }), 1); // Canvas takes one file, as for replies
  const create = async (html: string) => {
    const topic = await draft.send(() => api.createDiscussion(context, title.trim(), html, attach.files[0]));
    if (typeof context === 'number') store.load(`discussions:${context}`, () => api.getDiscussions(context), true);
    else store.refreshMatching((key) => key === `groupDiscussions:${context.groupId}`);
    if (onScreen()) navigate(discussionRoute(context, topic.id), { state: { topic } });
  };
  const send = async () => {
    if (!title.trim() || !text.trim() || sending) return;
    setSending(true);
    setError(null);
    try {
      await create(textToHtml(text));
    } catch (e) {
      setError((e as Error).message);
      setSending(false);
    }
  };
  return (
    <Card title={t('New discussion')} className="mb-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
        className="space-y-2"
      >
        <TypedBack back={draft.back} failed={draft.failed} restart={() => (draft.restart(), setError(null))} busy={sending} />
        <input
          value={title}
          autoFocus
          disabled={sending}
          aria-label={t('Title')}
          placeholder={t('Title')}
          onChange={(e) => draft.change({ title: e.target.value })}
          className="w-full rounded-lg border border-control bg-surface px-3.5 py-2 text-sm"
        />
        <Composer text={text} onText={(text) => draft.change({ text })} attach={attach} sending={sending} error={error} canSend={!!title.trim()} onSend={() => void send()} label={t('What do you want to discuss? (the class sees it)')} onFormat={() => setFormatting(true)} />
        {formatting && (
          <RichTextOverlay
            title={title.trim() || t('New discussion')}
            initial={text.trim() ? textToHtml(text) : ''}
            ariaLabel={t('What do you want to discuss? (the class sees it)')}
            saveLabel={t('Start the discussion')}
            sends
            canSave={!!title.trim()}
            keepAs={`new topic ${contextKey(context)} formatted`}
            changedNote={t('What you typed before is back, in place of what is in the box now.')}
            onSave={create}
            onClose={() => setFormatting(false)}
          />
        )}
        <div className="flex justify-end">
          <button type="button" onClick={() => discardFirst(draft.typed || attach.files.length > 0, () => (draft.forget(), onClose()))} disabled={sending} className={buttonClass('secondary', 'sm')}>
            {t('Cancel')}
          </button>
        </div>
      </form>
    </Card>
  );
}
