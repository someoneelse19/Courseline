import { useId, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CanvasApiError } from '../api/client';
import type { NewGroupInput } from '../api/types';
import { useApi, useAuth } from '../context/AuthContext';
import { useQueryStore } from '../context/DataContext';
import { BarAction } from '../context/BarContext';
import { useOnScreen, useUnsaved } from '../context/TrailContext';
import { TypedBack } from './TypedBack';
import { useCourses } from '../hooks/useCanvasData';
import { t } from '../i18n';
import { parseEmails } from '../lib/groups';
import { discardFirst } from './Question';
import { Select } from './Select';
import { actionsClass, buttonClass, Card, ExternalLabel, fieldClass, linkClass, FoldTitle } from './ui';
import { AddButton } from './AddButton';

/**
 * **New group** on the Groups page (token mode). What Canvas lets a token make is a group of the whole school, not of a
 * course: the form says so, and links to Canvas's own page for a group inside a course.
 */
export function NewGroup() {
  const api = useApi();
  const { baseUrl } = useAuth();
  const store = useQueryStore();
  const navigate = useNavigate();
  const onScreen = useOnScreen();
  const courses = useCourses().data ?? [];
  const id = useId();
  const [open, setOpen] = useState(false);
  const draft = useUnsaved('new group', { name: '', description: '', joinLevel: 'invitation_only' as NewGroupInput['join_level'], emails: '' });
  const { name, description, joinLevel, emails } = draft.value;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const invited = parseEmails(emails);

  if (!open)
    return (
      <BarAction>
        <AddButton label={t('New group')} onClick={() => setOpen(true)} />
      </BarAction>
    );

  const close = () => {
    setOpen(false);
    draft.restart();
    setError(null);
  };
  const create = async () => {
    if (busy || !name.trim() || invited.invalid.length) return;
    setBusy(true);
    setError(null);
    try {
      const group = await draft.send(() => api.createGroup({ name: name.trim(), description: description.trim(), join_level: joinLevel }));
      store.refreshMatching((key) => key === 'groups');
      // The group is there whatever happens to the invitations, so it opens and says when they did not go out.
      const uninvited = invited.valid.length > 0 && (await api.inviteToGroup(group.id, invited.valid).then(() => false, () => true));
      if (onScreen()) navigate(`/groups/${group.id}`, { state: uninvited ? { uninvited: invited.valid } : undefined });
    } catch (e) {
      const refused = e instanceof CanvasApiError && (e.status === 401 || e.status === 403);
      setError(refused ? t('Your school does not let students make groups like this. A teacher may allow them inside a course: see below.') : (e as Error).message);
      setBusy(false);
    }
  };
  const field = `mt-1 w-full px-3 py-2 text-sm ${fieldClass}`;
  return (
    <Card title={t('New group')} className="mb-4 w-full md:mb-6">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void create();
        }}
        className="max-w-xl space-y-3 text-sm"
      >
        <p className="text-muted">{t('This makes a group of the whole school, outside any course. You run it.')}</p>
        <TypedBack back={draft.back} failed={draft.failed} restart={() => (draft.restart(), setError(null))} busy={busy} />
        <div>
          <label htmlFor={`${id}-name`}>{t('Name')}</label>
          <input id={`${id}-name`} value={name} autoFocus maxLength={255} onChange={(e) => draft.change({ name: e.target.value })} className={field} />
        </div>
        <div>
          <label htmlFor={`${id}-about`}>{t('What it is for (optional)')}</label>
          <textarea id={`${id}-about`} rows={2} value={description} onChange={(e) => draft.change({ description: e.target.value })} className={field} />
        </div>
        <div>
          <label htmlFor={`${id}-join`}>{t('Who can join')}</label>
          <Select
            id={`${id}-join`}
            label={t('Who can join')}
            size="lg"
            className="mt-1 w-full"
            value={joinLevel}
            onChange={(joinLevel) => draft.change({ joinLevel })}
            options={[
              { value: 'invitation_only', label: t('Only people I invite') },
              { value: 'parent_context_request', label: t('Anyone at the school who asks, if I accept') },
              { value: 'parent_context_auto_join', label: t('Anyone at the school') },
            ]}
          />
        </div>
        <div>
          <label htmlFor={`${id}-mails`}>{t('Invite by email (optional)')}</label>
          <textarea id={`${id}-mails`} rows={2} value={emails} onChange={(e) => draft.change({ emails: e.target.value })} className={field} />
          <p className={`mt-1 text-xs ${invited.invalid.length ? 'text-red-700 dark:text-red-300' : 'text-muted'}`}>
            {invited.invalid.length ? t('Not an email address: {list}', { list: invited.invalid.join(', ') }) : t('Separate addresses with commas. Canvas sends each one an invitation.')}
          </p>
        </div>
        {error && (
          <p role="alert" className="text-xs text-red-700 dark:text-red-300">
            {error}
          </p>
        )}
        <div className={actionsClass}>
          <button type="button" disabled={busy} onClick={() => discardFirst(!!(name || description || emails), close)} className={buttonClass('secondary', 'sm')}>
            {t('Cancel')}
          </button>
          <button disabled={busy || !name.trim() || invited.invalid.length > 0} className={buttonClass('primary', 'sm')}>
            {busy ? t('Creating…') : t('Create group')}
          </button>
        </div>
      </form>
      {baseUrl && courses.length > 0 && (
        <details className="mt-4 text-sm">
          <FoldTitle className="text-muted">{t('A group inside a course')}</FoldTitle>
          <p className="mt-2 text-muted">{t('Canvas makes these only on its own page, in courses whose teacher lets students create groups.')}</p>
          <ul className="mt-2 space-y-1">
            {courses.map((c) => (
              <li key={c.id}>
                <a href={`${baseUrl}/courses/${c.id}/groups`} target="_blank" rel="noreferrer" className={linkClass}>
                  <ExternalLabel>{c.name ?? c.course_code}</ExternalLabel>
                </a>
              </li>
            ))}
          </ul>
        </details>
      )}
    </Card>
  );
}
