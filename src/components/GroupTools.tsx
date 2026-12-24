import { useRef, useState } from 'react';
import type { Group } from '../api/types';
import { useApi } from '../context/AuthContext';
import { useQueryStore } from '../context/DataContext';
import { useMyGroups } from '../hooks/useCanvasData';
import { t } from '../i18n';
import { changedByMembership, membershipChoice } from '../lib/groups';
import { ask } from './Question';
import { buttonClass, chipClass } from './ui';

// courses-groups: what a student can change about a group (token mode): joining or leaving it (the People tab's
// Groups view and the group's page), and adding files to it (the group's page).

/**
 * Join, Ask to join, Switch to this group, or Leave (after a confirm), as Canvas allows for the group
 * (membershipChoice); "Full" when a self sign-up group has no room. Then the student's groups, the course's groups and
 * this group load again; `onLeft` runs once the student has left.
 */
export function MembershipButton({ group, onLeft }: { group: Group; onLeft?: () => void }) {
  const api = useApi();
  const store = useQueryStore();
  const mine = useMyGroups().data;
  const [busy, setBusy] = useState(false);
  const [asked, setAsked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!mine) return null;
  const choice = membershipChoice(group, mine);
  if (!choice) return null;
  if (choice === 'full') return <span className={chipClass}>{t('Full')}</span>;
  if (asked) return <span className={chipClass}>{t('Asked to join')}</span>;

  const run = async () => {
    if (choice === 'leave' && !(await ask({ text: t('Leave {name}?', { name: group.name }), action: t('Leave') }))) return;
    setBusy(true);
    setError(null);
    try {
      if (choice === 'leave') await api.leaveGroup(group.id);
      else if ((await api.joinGroup(group.id)).workflow_state === 'requested') setAsked(true);
      store.refreshMatching((key) => changedByMembership(key, group.id));
      if (choice === 'leave') onLeft?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const label = { join: t('Join'), request: t('Ask to join'), switch: t('Switch to this group'), leave: t('Leave') }[choice];
  return (
    <span className="flex flex-wrap items-center justify-end gap-2">
      <button
        type="button"
        onClick={() => void run()}
        disabled={busy}
        aria-label={`${label}: ${group.name}`}
        className={buttonClass(choice === 'leave' ? 'secondary' : 'primary', 'xs')}
      >
        {!busy ? label : choice === 'leave' ? t('Leaving…') : t('Joining…')}
      </button>
      {error && (
        <span role="alert" className="w-full text-right text-xs text-red-700 dark:text-red-300">
          {error}
        </span>
      )}
    </span>
  );
}

/** **Upload files** to a group's files, one at a time, saying which one is going and which failed; then the list reloads. */
export function GroupFileUpload({ groupId }: { groupId: number }) {
  const api = useApi();
  const store = useQueryStore();
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [failed, setFailed] = useState<{ name: string; reason: string }[]>([]);
  const upload = async (files: File[]) => {
    const failures: { name: string; reason: string }[] = [];
    for (const [i, file] of files.entries()) {
      setProgress(t('Uploading {n} of {total}: {name}', { n: i + 1, total: files.length, name: file.name }));
      try {
        await api.uploadGroupFile(groupId, file);
      } catch (e) {
        failures.push({ name: file.name, reason: (e as Error).message });
      }
    }
    setProgress(null);
    setFailed(failures);
    store.refreshMatching((key) => key === `groupFiles:${groupId}`);
  };
  return (
    <span className="flex flex-col items-end gap-1">
      <input
        ref={input}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = '';
          if (files.length) void upload(files);
        }}
      />
      <button type="button" onClick={() => input.current?.click()} disabled={progress !== null} className={buttonClass('secondary', 'xs')}>
        {t('Upload files')}
      </button>
      {progress && (
        <span role="status" className="text-xs text-muted">
          {progress}
        </span>
      )}
      {failed.map((f) => (
        <span key={f.name} role="alert" className="text-xs text-red-700 dark:text-red-300">
          {t('{name} was not uploaded: {reason}', f)}
        </span>
      ))}
    </span>
  );
}
