// Settings → Canvas account: the student's Canvas profile (and, below it, their notification preferences and
// ePortfolios). Everything here is Canvas's own data, read and changed with the token; each field is editable only
// where Canvas says the school allows it, and turns read-only when Canvas refuses a change (401/403).
import { useId, useRef, useState } from 'react';
import { CanvasApiError } from '../../api/client';
import type { CanvasProfileChange, NotificationFrequency } from '../../api/types';
import { useApi, useAuth } from '../../context/AuthContext';
import { useQueryStore } from '../../context/DataContext';
import { useAvatarOptions, useCanvasAccount, useEmailChannels, useEPortfolios, useNotificationPreferences } from '../../hooks/useCanvasData';
import { categoryLabel, FREQUENCIES, groupNotificationCategories } from '../../lib/notifications';
import { buttonClass, Card, EmptyState, ErrorMessage, ExternalLabel, Spinner, fieldClass, linkClass } from '../../components/ui';
import { t } from '../../i18n';
import { RecentHistory } from './SettingsHistory';
import { CourseNotifications } from './CourseNotifications';

/** Canvas refused because the school does not allow it (as opposed to a network or server failure). */
export const refusedByCanvas = (err: unknown) => err instanceof CanvasApiError && (err.kind === 'forbidden' || err.kind === 'unauthorized');

/** "Open in Canvas" to the student's own Canvas settings page, where the school's rules are applied as Canvas sees fit. */
function OpenCanvasSettings({ path = '/profile/settings' }: { path?: string }) {
  const { baseUrl } = useAuth();
  return (
    <a href={`${baseUrl ?? ''}${path}`} target="_blank" rel="noreferrer" className={`text-sm ${linkClass}`}>
      <ExternalLabel>{t('Open in Canvas')}</ExternalLabel>
    </a>
  );
}

export function AccountTab() {
  const { source } = useAuth();
  if (source !== 'token') {
    return (
      <Card title={t('Canvas account')}>
        <p className="text-sm text-muted">{t('Your Canvas profile and notification settings need a Canvas access token.')}</p>
      </Card>
    );
  }
  return (
    <>
      <CanvasProfile />
      <RecentHistory />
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

  if (error) return <ErrorMessage error={error} onRetry={refetch} />;
  if (!data) return <Spinner />;

  const save = async (change: CanvasProfileChange) => {
    await api.updateCanvasProfile(change);
    store.load('canvasAccount', () => api.getCanvasAccount(), true);
  };

  return (
    <Card title={t('Canvas profile')} action={<OpenCanvasSettings />}>
      <p className="-mt-1 mb-4 text-sm text-muted">
        {t('How you appear to your teachers and classmates in Canvas. What you can change here is what your school lets you change.')}
      </p>
      <div className="mb-4 flex items-center gap-3">
        {data.avatar_url ? (
          <img src={data.avatar_url} alt="" className="h-14 w-14 shrink-0 rounded-full bg-fill object-cover" />
        ) : (
          <span aria-hidden className="h-14 w-14 shrink-0 rounded-full bg-fill" />
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{data.short_name || data.name}</p>
          {data.canUpdateAvatar ? (
            <button type="button" onClick={() => setPicking(!picking)} aria-expanded={picking} className={`text-sm ${linkClass}`}>
              {picking ? t('Close') : t('Change picture')}
            </button>
          ) : (
            <p className="text-xs text-muted">{t('Your school does not let you change your picture here.')}</p>
          )}
        </div>
      </div>
      {picking && <AvatarPicker onDone={() => setPicking(false)} />}
      <dl className="divide-y divide-separator">
        <ProfileField label={t('Full name')} value={data.name} editable={data.canUpdateName} onSave={(v) => save({ name: v })} required />
        <ProfileField
          label={t('Display name')}
          hint={t('The name others see in discussions, messages and comments.')}
          value={data.short_name ?? ''}
          editable={data.canUpdateName}
          onSave={(v) => save({ short_name: v })}
          required
        />
        {data.pronounsEnabled && (
          <ProfileField
            label={t('Pronouns')}
            hint={t('Your school has a list of allowed pronouns; Canvas refuses others.')}
            value={data.pronouns ?? ''}
            editable
            onSave={(v) => save({ pronouns: v })}
          />
        )}
        <ProfileField label={t('Bio')} value={data.bio ?? ''} editable onSave={(v) => save({ bio: v })} multiline />
      </dl>
      <EPortfoliosLink />
    </Card>
  );
}

/** account-search: "ePortfolios ↗" to Canvas's list, only when the student has any (none, or refused: nothing shown). */
export function EPortfoliosLink() {
  const { baseUrl } = useAuth();
  const { data } = useEPortfolios();
  if (!data?.length) return null;
  return (
    <p className="mt-3 border-t border-separator pt-3 text-sm">
      <a href={`${baseUrl ?? ''}/dashboard/eportfolios`} target="_blank" rel="noreferrer" className={linkClass}>
        <ExternalLabel>{t('ePortfolios')}</ExternalLabel>
      </a>
    </p>
  );
}

/**
 * One profile line: its value, and an Edit button where `editable`. Saving shows Canvas's refusal in place; a 401/403
 * means the school does not allow the change, so the field becomes read-only.
 */
export function ProfileField({
  label,
  hint,
  value,
  editable,
  onSave,
  multiline,
  required,
}: {
  label: string;
  hint?: string;
  value: string;
  editable: boolean;
  onSave: (value: string) => Promise<void>;
  multiline?: boolean;
  required?: boolean;
}) {
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refused, setRefused] = useState(false);
  const canEdit = editable && !refused;

  const submit = async () => {
    if (draft === null) return;
    setBusy(true);
    setError(null);
    try {
      await onSave(draft.trim());
      setDraft(null);
    } catch (err) {
      if (refusedByCanvas(err)) {
        setRefused(true);
        setDraft(null);
      } else setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const field = `w-full px-2.5 py-1.5 ${fieldClass}`;
  return (
    <div className="py-2.5">
      <div className="flex items-start justify-between gap-3">
        <dt className="text-xs font-medium text-muted">
          <label htmlFor={id}>{label}</label>
        </dt>
        {canEdit && draft === null && (
          <button type="button" onClick={() => setDraft(value)} className={buttonClass('ghost', 'xs')} aria-label={t('Edit {field}', { field: label })}>
            {t('Edit')}
          </button>
        )}
      </div>
      <dd className="mt-0.5">
        {draft === null ? (
          <p className={`whitespace-pre-wrap text-sm ${value ? '' : 'text-faint'}`}>{value || t('Not set')}</p>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
            className="mt-1 space-y-2"
          >
            {multiline ? (
              <textarea id={id} value={draft} rows={4} onChange={(e) => setDraft(e.target.value)} className={field} />
            ) : (
              <input id={id} value={draft} onChange={(e) => setDraft(e.target.value)} className={`max-w-sm ${field}`} />
            )}
            {hint && <p className="text-xs text-muted">{hint}</p>}
            <div className="flex gap-2">
              <button disabled={busy || (required && !draft.trim()) || draft.trim() === value} className={buttonClass('primary', 'sm')}>
                {busy ? t('Saving…') : t('Save')}
              </button>
              <button type="button" onClick={() => setDraft(null)} className={buttonClass('secondary', 'sm')}>
                {t('Cancel')}
              </button>
            </div>
          </form>
        )}
        {refused && <p className="mt-1 text-xs text-muted">{t('Canvas did not allow this change. Your school decides what can be changed.')}</p>}
        {error && (
          <p role="alert" className="mt-1 text-xs text-red-700 dark:text-red-300">
            {error}
          </p>
        )}
      </dd>
    </div>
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

const FREQUENCY_LABELS: Record<NotificationFrequency, string> = {
  immediately: 'Right away',
  daily: 'Daily summary',
  weekly: 'Weekly summary',
  never: 'Off',
};

/**
 * How often Canvas emails the student about each kind of thing (Canvas's Notifications page, email only). A change is
 * shown at once and sent to Canvas, then the list is read again; if Canvas refuses, the old choice comes back with the
 * reason.
 * Muting one course is not offered: Canvas documents no REST endpoint for it.
 */
function NotificationSettings() {
  const channels = useEmailChannels();
  const [chosen, setChosen] = useState<number | null>(null);
  const list = channels.data ?? [];
  const channel = list.find((c) => c.id === chosen) ?? list.find((c) => c.workflow_state === 'active') ?? list[0] ?? null;

  return (
    <Card title={t('Email notifications')} action={<OpenCanvasSettings path="/profile/communication" />}>
      <p className="-mt-1 mb-3 text-sm text-muted">{t('How often Canvas emails you about each kind of update. Saved in Canvas, for every course.')}</p>
      {channels.error ? (
        refusedByCanvas(channels.error) ? (
          <EmptyState>{t('Canvas did not let Courseline read your notification settings.')}</EmptyState>
        ) : (
          <ErrorMessage error={channels.error} onRetry={channels.refetch} />
        )
      ) : !channels.data ? (
        <Spinner />
      ) : !channel ? (
        <EmptyState>{t('No email address in your Canvas account.')}</EmptyState>
      ) : (
        <>
          {list.length > 1 && (
            <select
              value={channel.id}
              onChange={(e) => setChosen(Number(e.target.value))}
              aria-label={t('Email address')}
              className={`mb-3 max-w-full px-3 py-1.5 ${fieldClass}`}
            >
              {list.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.address}
                </option>
              ))}
            </select>
          )}
          {list.length === 1 && <p className="mb-3 text-sm">{channel.address}</p>}
          <CategoryList channelId={channel.id} />
        </>
      )}
    </Card>
  );
}

function CategoryList({ channelId }: { channelId: number }) {
  const api = useApi();
  const store = useQueryStore();
  const { data, error, refetch } = useNotificationPreferences(channelId);
  const [problem, setProblem] = useState<string | null>(null);
  // Shown while Canvas saves, so the menu does not jump back.
  const [pending, setPending] = useState<Record<string, NotificationFrequency>>({});

  if (error) return refusedByCanvas(error) ? <EmptyState>{t('Canvas did not let Courseline read your notification settings.')}</EmptyState> : <ErrorMessage error={error} onRetry={refetch} />;
  if (!data) return <Spinner />;
  const categories = groupNotificationCategories(data).map((c) => ({ ...c, frequency: (pending[c.key] as NotificationFrequency | undefined) ?? c.frequency }));
  if (!categories.length) return <EmptyState>{t('Canvas lists no notifications for this address.')}</EmptyState>;

  const change = async (category: string, frequency: NotificationFrequency) => {
    setProblem(null);
    setPending((p) => ({ ...p, [category]: frequency }));
    try {
      await api.setNotificationCategory(channelId, category, frequency);
      store.load(`notificationPrefs:${channelId}`, () => api.getNotificationPreferences(channelId), true);
    } catch (err) {
      setPending(({ [category]: _dropped, ...rest }) => rest);
      setProblem(refusedByCanvas(err) ? t('Canvas did not allow this change. Your school decides what can be changed.') : err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <>
      {problem && (
        <p role="alert" className="mb-2 text-xs text-red-700 dark:text-red-300">
          {problem}
        </p>
      )}
      <ul className="divide-y divide-separator">
        {categories.map((c) => (
          <li key={c.key} className="flex items-center justify-between gap-3 py-2">
            <span className="min-w-0 text-sm">{t(categoryLabel(c.key))}</span>
            <select
              value={c.frequency}
              onChange={(e) => void change(c.key, e.target.value as NotificationFrequency)}
              aria-label={t('How often to email about {category}', { category: t(categoryLabel(c.key)) })}
              className={`shrink-0 px-2 py-1 ${fieldClass}`}
            >
              {c.frequency === 'mixed' && (
                <option value="mixed" disabled>
                  {t('Mixed')}
                </option>
              )}
              {FREQUENCIES.map((f) => (
                <option key={f} value={f}>
                  {t(FREQUENCY_LABELS[f])}
                </option>
              ))}
            </select>
          </li>
        ))}
      </ul>
    </>
  );
}
