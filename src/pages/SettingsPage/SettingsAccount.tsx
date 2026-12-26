// Settings → Account: the student's Canvas profile, ways to contact them, time zone and language, inbox settings and
// access tokens (a file each beside this one), their recent history and More in Canvas (help, the Canvas app's QR
// code, ePortfolios); and Settings → Notifications: notification preferences, by category and by course. Everything here
// is Canvas's own data, read and changed with the token; each field is editable only where Canvas
// says the school allows it, and turns read-only when Canvas refuses a change (401/403).
import { useId, useRef, useState } from 'react';
import type { CanvasProfileChange } from '../../api/types';
import { useApi, useAuth } from '../../context/AuthContext';
import { useQueryStore } from '../../context/DataContext';
import { useHasUnsaved, useUnsaved } from '../../context/TrailContext';
import { useAvatarOptions, useCanvasAccount } from '../../hooks/useCanvasData';
import { discardFirst } from '../../components/Question';
import { changedInCanvas, TypedBack } from '../../components/TypedBack';
import { PersonAvatar } from '../../components/PersonAvatar';
import { actionsClass, buttonClass, Card, EmptyState, ErrorMessage, fieldClass, linkClass, rowsClass, Spinner, tapAreaClass } from '../../components/ui';
import { t } from '../../i18n';
import { RecentHistory } from './SettingsHistory';
import { CourseNotifications } from './CourseNotifications';
import { NotificationSettings } from './NotificationSettings';
import { OpenCanvasSettings, refusedByCanvas } from './AccountShared';
import { CanvasLinks } from './CanvasLinks';
import { ContactsCard } from './ContactsCard';
import { InboxCard } from './InboxCard';
import { RegionCard } from './RegionCard';
import { TokensCard } from './TokensCard';

/** What needs a token says so instead, in extension mode. */
function NeedsToken({ title }: { title: string }) {
  return (
    <Card title={title}>
      <p className="text-sm text-muted">{t('Your Canvas profile and notification settings need a Canvas access token.')}</p>
    </Card>
  );
}

/** Settings → Account, under the sign-in (ConnectionCards). */
export function AccountCards() {
  const { source } = useAuth();
  if (source !== 'token') return <NeedsToken title={t('Canvas profile')} />;
  return (
    <>
      <CanvasProfile />
      <ContactsCard />
      <RegionCard />
      <InboxCard />
      <TokensCard />
      <RecentHistory />
      <CanvasLinks />
    </>
  );
}

/** Settings → Notifications: what Canvas sends, by category and by course. */
export function NotificationCards() {
  const { source } = useAuth();
  if (source !== 'token') return <NeedsToken title={t('Notifications')} />;
  return (
    <>
      <NotificationSettings />
      <CourseNotifications />
    </>
  );
}

function CanvasProfile() {
  const { data, error, refetch } = useCanvasAccount();
  const api = useApi();
  const store = useQueryStore();
  const [picking, setPicking] = useState(false);

  // Its title from the start, and about the room it will need, so that the cards below do not jump.
  if (error || !data)
    return (
      <Card title={t('Canvas profile')} action={<OpenCanvasSettings />}>
        {error ? (
          <ErrorMessage error={error} onRetry={refetch} />
        ) : (
          <div className="grid min-h-72 place-items-center">
            <Spinner />
          </div>
        )}
      </Card>
    );

  const save = async (change: CanvasProfileChange) => {
    await api.updateCanvasProfile(change);
    store.load('canvasAccount', () => api.getCanvasAccount(), true);
  };

  return (
    <Card title={t('Canvas profile')} action={<OpenCanvasSettings />}>
      <p className="-mt-1 mb-4 text-sm text-muted">
        {t('How teachers and classmates see you in Canvas. Your school decides what you can change.')}
      </p>
      <div className="mb-4 flex items-center gap-3">
        <PersonAvatar person={{ name: data.name ?? data.short_name ?? '', avatar_url: data.avatar_url }} size="md" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{data.short_name || data.name}</p>
          {data.canUpdateAvatar ? (
            <button type="button" onClick={() => setPicking(!picking)} aria-expanded={picking} className={`text-sm ${linkClass} ${tapAreaClass}`}>
              {picking ? t('Close') : t('Change picture')}
            </button>
          ) : (
            <p className="text-xs text-muted">{t('Your school does not let you change your picture here.')}</p>
          )}
        </div>
      </div>
      {picking && <AvatarPicker onDone={() => setPicking(false)} />}
      <dl className={rowsClass(2.5)}>
        <ProfileField name="name" label={t('Full name')} value={data.name} editable={data.canUpdateName} onSave={(v) => save({ name: v })} required />
        <ProfileField
          name="short name"
          label={t('Display name')}
          hint={t('The name others see in discussions, messages and comments.')}
          value={data.short_name ?? ''}
          editable={data.canUpdateName}
          onSave={(v) => save({ short_name: v })}
          required
        />
        {data.pronounsEnabled && (
          <ProfileField
            name="pronouns"
            label={t('Pronouns')}
            hint={t('Your school has a list of allowed pronouns; Canvas refuses others.')}
            value={data.pronouns ?? ''}
            editable
            onSave={(v) => save({ pronouns: v })}
          />
        )}
        <ProfileField name="bio" label={t('Bio')} value={data.bio ?? ''} editable onSave={(v) => save({ bio: v })} multiline />
      </dl>
    </Card>
  );
}

/**
 * One profile line: its value, and an Edit button where `editable`. Saving shows Canvas's refusal in place; a 401/403
 * means the school does not allow the change, so the field becomes read-only.
 */
export function ProfileField({
  name,
  label,
  hint,
  value,
  editable,
  onSave,
  multiline,
  required,
}: {
  /** What it is called where typed text is kept, the same in every language. */
  name: string;
  label: string;
  hint?: string;
  value: string;
  editable: boolean;
  onSave: (value: string) => Promise<void>;
  multiline?: boolean;
  required?: boolean;
}) {
  const id = useId();
  const keepAs = `profile ${name}`;
  const has = useHasUnsaved();
  const [open, setOpen] = useState(() => editable && has(keepAs));
  const [refused, setRefused] = useState(false);
  const canEdit = editable && !refused;

  return (
    <div className="py-2.5">
      <div className="flex items-start justify-between gap-3">
        <dt className="text-xs font-medium text-muted">
          <label htmlFor={id}>{label}</label>
        </dt>
        {canEdit && !open && (
          <button type="button" onClick={() => setOpen(true)} className={buttonClass('ghost', 'xs')} aria-label={t('Edit {field}', { field: label })}>
            {t('Edit')}
          </button>
        )}
      </div>
      <dd className="mt-0.5">
        {open ? (
          <ProfileForm id={id} keepAs={keepAs} hint={hint} value={value} onSave={onSave} multiline={multiline} required={required} onClose={() => setOpen(false)} onRefused={() => setRefused(true)} />
        ) : (
          <p className={`whitespace-pre-wrap text-sm ${value ? '' : 'text-faint'}`}>{value || t('Not set')}</p>
        )}
        {refused && <p className="mt-1 text-xs text-muted">{t('Canvas did not allow this change. Your school decides what can be changed.')}</p>}
      </dd>
    </div>
  );
}

/** The field being edited. Left with the page, what is typed is kept (`useUnsaved`). */
function ProfileForm({
  id,
  keepAs,
  hint,
  value,
  onSave,
  multiline,
  required,
  onClose,
  onRefused,
}: {
  id: string;
  keepAs: string;
  hint?: string;
  value: string;
  onSave: (value: string) => Promise<void>;
  multiline?: boolean;
  required?: boolean;
  onClose: () => void;
  onRefused: () => void;
}) {
  const typed = useUnsaved(keepAs, { text: value });
  const { text } = typed.value;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await typed.send(() => onSave(text.trim()));
      onClose();
    } catch (err) {
      if (refusedByCanvas(err)) {
        typed.forget();
        onRefused();
        onClose();
      } else {
        setError(err instanceof Error ? err.message : String(err));
        setBusy(false);
      }
    }
  };

  const field = `w-full px-2.5 py-1.5 ${fieldClass}`;
  return (
    <form
      {...(busy && { inert: '' })}
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      className="mt-1 space-y-2"
    >
      <TypedBack back={typed.back} failed={typed.failed} restart={() => (typed.restart(), setError(null))} changed={changedInCanvas()} busy={busy} />
      {multiline ? (
        <textarea id={id} value={text} rows={4} onChange={(e) => typed.change({ text: e.target.value })} className={field} />
      ) : (
        <input id={id} value={text} onChange={(e) => typed.change({ text: e.target.value })} className={`max-w-sm ${field}`} />
      )}
      {hint && <p className="text-xs text-muted">{hint}</p>}
      <div className={actionsClass}>
        <button type="button" disabled={busy} onClick={() => discardFirst(typed.typed, () => (typed.forget(), onClose()))} className={buttonClass('secondary', 'sm')}>
          {t('Cancel')}
        </button>
        <button disabled={busy || (required && !text.trim()) || text.trim() === value} className={buttonClass('primary', 'sm')}>
          {busy ? t('Saving…') : t('Save')}
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-1 text-xs text-red-700 dark:text-red-300">
          {error}
        </p>
      )}
    </form>
  );
}

/** The pictures Canvas offers (an uploaded one, Gravatar, none) and an upload of a new one. */
function AvatarPicker({ onDone }: { onDone: () => void }) {
  const api = useApi();
  const store = useQueryStore();
  const { data, error, refetch } = useAvatarOptions(true);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const after = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setProblem(null);
    try {
      await work();
      store.load('canvasAccount', () => api.getCanvasAccount(), true);
      store.load('avatars', () => api.getAvatarOptions(), true);
      onDone();
    } catch (err) {
      setProblem(refusedByCanvas(err) ? t('Canvas did not allow this change. Your school decides what can be changed.') : err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  if (error) return refusedByCanvas(error) ? <EmptyState>{t('Your school does not let you change your picture here.')} <OpenCanvasSettings /></EmptyState> : <ErrorMessage error={error} onRetry={refetch} />;
  if (!data) return <Spinner />;

  return (
    <div className="mb-4 rounded-lg bg-surface-2 p-3">
      <div role="group" aria-label={t('Pictures')} className="flex flex-wrap gap-2">
        {data.map((o) => (
          <button
            key={o.token}
            type="button"
            disabled={busy}
            onClick={() => void after(() => api.setAvatar(o.token))}
            title={o.display_name}
            aria-label={t('Use {name}', { name: o.display_name })}
            className="rounded-full ring-offset-2 ring-offset-surface-2 hover:ring-2 hover:ring-faint"
          >
            <img src={o.url} alt="" className="h-12 w-12 rounded-full bg-fill object-cover" />
          </button>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" disabled={busy} onClick={() => input.current?.click()} className={buttonClass('secondary', 'sm')}>
          {busy ? t('Saving…') : t('Upload a picture…')}
        </button>
        <input
          ref={input}
          type="file"
          accept="image/*"
          aria-label={t('Picture file')}
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void after(() => api.uploadAvatar(file));
          }}
        />
      </div>
      {problem && (
        <p role="alert" className="mt-2 text-xs text-red-700 dark:text-red-300">
          {problem}
        </p>
      )}
    </div>
  );
}
