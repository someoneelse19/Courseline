// Settings → Account: the Canvas inbox's signature and automatic reply. Both are saved in Canvas, which sends the
// automatic reply itself; a signature is added by whatever writes the message, so Messages adds it (components/SignatureNote.tsx).
import { useState } from 'react';
import type { InboxSettings } from '../../api/types';
import { useApi } from '../../context/AuthContext';
import { useQueryStore } from '../../context/DataContext';
import { useUnsaved } from '../../context/TrailContext';
import { useInboxSettings } from '../../hooks/useCanvasData';
import { fromInboxForm, INBOX_TEXT_MAX, inboxFormProblem, toInboxForm, type InboxForm } from '../../lib/accountSettings';
import { actionsClass, buttonClass, Card, EmptyState, ErrorMessage, fieldClass, Spinner } from '../../components/ui';
import { changedInCanvas, TypedBack } from '../../components/TypedBack';
import { t } from '../../i18n';
import { changeProblem, OpenCanvasSettings } from './AccountShared';

export function InboxCard() {
  const { data, error, refetch } = useInboxSettings();
  const [done, setDone] = useState(false);
  return (
    <Card title={t('Signature and automatic reply')} action={<OpenCanvasSettings path="/conversations" />}>
      {error ? (
        <ErrorMessage error={error} onRetry={refetch} />
      ) : data === undefined ? (
        <Spinner />
      ) : data === null ? (
        <EmptyState>{t('Your school has not turned these on in Canvas.')}</EmptyState>
      ) : (
        // Anew when what is saved is another: the form starts from that.
        <InboxFormFields key={JSON.stringify(toInboxForm(data))} saved={data} done={done} setDone={setDone} />
      )}
    </Card>
  );
}

function InboxFormFields({ saved, done, setDone }: { saved: InboxSettings; done: boolean; setDone: (done: boolean) => void }) {
  const api = useApi();
  const store = useQueryStore();
  const typed = useUnsaved<InboxForm>('inbox settings', toInboxForm(saved));
  const form = typed.value;
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const set = (change: Partial<InboxForm>) => {
    typed.change(change);
    setDone(false);
  };
  const missing = inboxFormProblem(form);
  const changed = JSON.stringify(form) !== JSON.stringify(toInboxForm(saved));
  const save = async () => {
    if (missing || busy) return;
    setBusy(true);
    setProblem(null);
    try {
      const now = await typed.send(() => api.saveInboxSettings(fromInboxForm(form)));
      typed.restart(); // without the note; the form starts anew from what Canvas saved
      store.update('inboxSettings', () => now);
      setDone(true);
    } catch (err) {
      setProblem(changeProblem(err));
    } finally {
      setBusy(false);
    }
  };
  const field = `w-full px-2.5 py-1.5 ${fieldClass}`;
  const why = {
    signature: t('Write the signature first.'),
    dates: t('Choose the first and last day.'),
    order: t('The last day is before the first.'),
    message: t('Write the reply first.'),
  };
  return (
    <form
      {...(busy && { inert: '' })}
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      className="max-w-xl space-y-5 text-sm"
    >
      <TypedBack back={typed.back} failed={typed.failed} restart={() => (typed.restart(), setProblem(null))} changed={changedInCanvas()} busy={busy} />
      <fieldset className="space-y-2">
        <label className="flex items-center gap-2 font-medium">
          <input type="checkbox" checked={form.useSignature} onChange={(e) => set({ useSignature: e.target.checked })} />
          {t('Sign my messages')}
        </label>
        {form.useSignature && (
          <>
            <textarea rows={3} maxLength={INBOX_TEXT_MAX} aria-label={t('Signature')} value={form.signature} onChange={(e) => set({ signature: e.target.value })} className={field} />
            <p className="text-xs text-muted">{t('Goes at the end of what you write in Messages and in Canvas’s inbox.')}</p>
          </>
        )}
      </fieldset>
      <fieldset className="space-y-2">
        <label className="flex items-center gap-2 font-medium">
          <input type="checkbox" checked={form.useReply} onChange={(e) => set({ useReply: e.target.checked })} />
          {t('Reply automatically while I am away')}
        </label>
        {form.useReply && (
          <>
            <div className="flex flex-wrap gap-3">
              <label>
                <span className="mb-1 block text-xs text-muted">{t('First day')}</span>
                <input type="date" value={form.first} onChange={(e) => set({ first: e.target.value })} className={`px-2.5 py-1.5 ${fieldClass}`} />
              </label>
              <label>
                <span className="mb-1 block text-xs text-muted">{t('Last day')}</span>
                <input type="date" value={form.last} min={form.first} onChange={(e) => set({ last: e.target.value })} className={`px-2.5 py-1.5 ${fieldClass}`} />
              </label>
            </div>
            <input maxLength={INBOX_TEXT_MAX} aria-label={t('Subject')} placeholder={t('Subject')} value={form.subject} onChange={(e) => set({ subject: e.target.value })} className={field} />
            <textarea rows={3} maxLength={INBOX_TEXT_MAX} aria-label={t('Automatic reply')} placeholder={t('Automatic reply')} value={form.message} onChange={(e) => set({ message: e.target.value })} className={field} />
          </>
        )}
      </fieldset>
      {problem && (
        <p role="alert" className="text-xs text-red-700 dark:text-red-300">
          {problem}
        </p>
      )}
      <div className={actionsClass}>
        <span role="status" className="mr-auto text-xs text-muted">
          {done ? t('Saved in Canvas.') : changed && missing ? why[missing] : ''}
        </span>
        <button disabled={busy || !changed || !!missing} className={buttonClass('primary', 'sm')}>
          {busy ? t('Saving…') : t('Save')}
        </button>
      </div>
    </form>
  );
}
