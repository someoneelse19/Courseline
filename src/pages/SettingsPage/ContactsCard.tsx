// Settings → Account: the email addresses and phones Canvas reaches the student at. What each one is sent is set in
// Settings → Notifications.
import { useState } from 'react';
import type { CommunicationChannel } from '../../api/types';
import { useApi } from '../../context/AuthContext';
import { useQueryStore } from '../../context/DataContext';
import { useHasUnsaved, useUnsaved } from '../../context/TrailContext';
import { useContacts } from '../../hooks/useCanvasData';
import { ask, discardFirst } from '../../components/Question';
import { actionsClass, buttonClass, Card, chipClass, EmptyState, ErrorMessage, fieldClass, rowsClass, Spinner } from '../../components/ui';
import { TypedBack } from '../../components/TypedBack';
import { t } from '../../i18n';
import { changeProblem, OpenCanvasSettings } from './AccountShared';

export function ContactsCard() {
  const { data, error, refetch } = useContacts();
  const store = useQueryStore();
  const changed = () => store.refreshMatching((key) => key === 'canvasContacts' || key === 'notificationChannels');
  return (
    <Card title={t('Ways to contact you')} action={<OpenCanvasSettings />}>
      <p className="-mt-1 mb-3 text-sm text-muted">{t('The email addresses and phones in your Canvas account.')}</p>
      {error ? (
        <ErrorMessage error={error} onRetry={refetch} />
      ) : !data ? (
        <Spinner />
      ) : data.length === 0 ? (
        <EmptyState>{t('None yet.')}</EmptyState>
      ) : (
        <ul className={rowsClass(2.5)}>
          {data.map((c) => (
            <ContactRow key={c.id} contact={c} onRemoved={changed} />
          ))}
        </ul>
      )}
      <AddContact onAdded={changed} />
    </Card>
  );
}

function ContactRow({ contact: c, onRemoved }: { contact: CommunicationChannel; onRemoved: () => void }) {
  const api = useApi();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const remove = async () => {
    if (!(await ask({ text: `${c.address}: ${t('Canvas will stop writing to it. Remove it?')}`, action: t('Remove') }))) return;
    setBusy(true);
    setProblem(null);
    try {
      await api.removeContact(c.id);
      onRemoved();
    } catch (err) {
      setProblem(changeProblem(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <li className="py-2.5 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-0 flex-1 truncate">{c.address}</span>
        {c.workflow_state !== 'active' && <span className={chipClass}>{t('Not confirmed')}</span>}
        <button type="button" disabled={busy} onClick={() => void remove()} aria-label={t('Remove {name}', { name: c.address })} className={buttonClass('ghost', 'xs')}>
          {t('Remove')}
        </button>
      </div>
      {c.workflow_state !== 'active' && (
        <p className="mt-1 text-xs text-muted">{c.type === 'sms' ? t('Enter the code Canvas sent it, on Canvas’s settings page.') : t('Open the link in the email Canvas sent to it.')}</p>
      )}
      {problem && (
        <p role="alert" className="mt-1 text-xs text-red-700 dark:text-red-300">
          {problem}
        </p>
      )}
    </li>
  );
}

type ContactType = 'email' | 'sms';
const keepAs = (type: ContactType) => `new ${type} address`;

function AddContact({ onAdded }: { onAdded: () => void }) {
  const has = useHasUnsaved();
  const [type, setType] = useState<ContactType | null>(() => (['email', 'sms'] as const).find((kind) => has(keepAs(kind))) ?? null);
  if (type) return <ContactForm key={type} type={type} onAdded={onAdded} onClose={() => setType(null)} />;
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      <button type="button" onClick={() => setType('email')} className={buttonClass('secondary', 'sm')}>
        {t('Add an email')}
      </button>
      <button type="button" onClick={() => setType('sms')} className={buttonClass('secondary', 'sm')}>
        {t('Add a phone')}
      </button>
    </div>
  );
}

function ContactForm({ type, onAdded, onClose }: { type: ContactType; onAdded: () => void; onClose: () => void }) {
  const api = useApi();
  const typed = useUnsaved(keepAs(type), { address: '' });
  const { address } = typed.value;
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // Canvas wants a phone as + and digits.
  const value = type === 'sms' ? address.replace(/[\s().-]/g, '') : address.trim();
  const valid = type === 'sms' ? /^\+\d{7,15}$/.test(value) : /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value);
  const add = async () => {
    if (!valid || busy) return;
    setBusy(true);
    setProblem(null);
    try {
      await typed.send(() => api.addContact(type, value));
      onClose();
      onAdded();
    } catch (err) {
      setProblem(changeProblem(err));
      setBusy(false);
    }
  };
  const label = type === 'sms' ? t('Phone, with the country code') : t('Email address');
  return (
    <form
      {...(busy && { inert: '' })}
      onSubmit={(e) => {
        e.preventDefault();
        void add();
      }}
      className="mt-3 max-w-md space-y-2 text-sm"
    >
      <TypedBack back={typed.back} failed={typed.failed} restart={() => (typed.restart(), setProblem(null))} busy={busy} />
      <input type={type === 'sms' ? 'tel' : 'email'} autoFocus={!typed.back} value={address} aria-label={label} placeholder={type === 'sms' ? '+34 600 000 000' : label} onChange={(e) => typed.change({ address: e.target.value })} className={`w-full px-2.5 py-1.5 ${fieldClass}`} />
      <p className="text-xs text-muted">{type === 'sms' ? t('Canvas texts it a code to confirm it.') : t('Canvas sends it an email to confirm it.')}</p>
      {problem && (
        <p role="alert" className="text-xs text-red-700 dark:text-red-300">
          {problem}
        </p>
      )}
      <div className={actionsClass}>
        <button type="button" disabled={busy} onClick={() => discardFirst(typed.typed, () => (typed.forget(), onClose()))} className={buttonClass('secondary', 'sm')}>
          {t('Cancel')}
        </button>
        <button disabled={busy || !valid} className={buttonClass('primary', 'sm')}>
          {busy ? t('Saving…') : t('Add')}
        </button>
      </div>
    </form>
  );
}
