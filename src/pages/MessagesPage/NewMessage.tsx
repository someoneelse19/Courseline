import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Composer, useAttachments } from '../../components/Composer';
import { TypedBack } from '../../components/TypedBack';
import { UiIcon } from '../../components/icons';
import { iconButtonClass, fieldClass } from '../../components/ui';
import { useApi, useAuth } from '../../context/AuthContext';
import { SignatureNote } from '../../components/SignatureNote';
import { useMyGroups, useSignature } from '../../hooks/useCanvasData';
import { composeTarget, withSignature } from '../../lib/messages';
import { t } from '../../i18n';
import { useMailRefresh } from './mailActions';
import { CourseSelect, RecipientPicker } from './RecipientPicker';
import { useBack, useOnScreen, useUnsaved } from '../../context/TrailContext';

// Messages: starting a new message (course, recipients, subject, text). With a token, a group the student is in can
// be written to as a whole (`?group=<id>` picks one, from its page).

export function NewMessage({ search }: { search: string }) {
  const api = useApi();
  const navigate = useNavigate();
  const onScreen = useOnScreen();
  const back = useBack('/messages');
  const refresh = useMailRefresh();
  const { source } = useAuth();
  const target = useMemo(() => composeTarget(search), [search]);
  // Kept apart by who it was opened for, and with the people chosen since: it never comes back addressed to someone else.
  const draft = useUnsaved(`new message ${target.courseId} ${target.userId} ${target.groupId}`, {
    subject: '',
    body: '',
    files: [] as File[],
    sign: true,
    to: { courseId: target.courseId as number | null, people: target.userId ? [target.userId] : [], groups: target.groupId ? [target.groupId] : [] },
  });
  const { subject, body, sign } = draft.value;
  const { courseId, people: to, groups } = draft.value.to;
  const address = (part: Partial<typeof draft.value.to>) => draft.change({ to: { ...draft.now().to, ...part } });
  const myGroups = useMyGroups(source === 'token').data;
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const attach = useAttachments(draft.value.files, (files) => draft.change({ files }));
  const signature = useSignature();

  const toggled = (list: number[], id: number) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  const toggle = (id: number) => address({ people: toggled(to, id) });
  const toggleGroup = (id: number) => address({ groups: toggled(groups, id) });
  const anyone = to.length > 0 || groups.length > 0;

  const send = async () => {
    if (sending || !anyone || !body.trim()) return;
    setSending(true);
    setError(null);
    try {
      // A group alone, with no course chosen (a group outside any course): the conversation is the group's.
      const contextCode = courseId ? `course_${courseId}` : groups.length === 1 && !to.length ? `group_${groups[0]}` : undefined;
      const created = await draft.send(() => api.createConversation({ recipients: to, ...(groups.length ? { groups } : {}), subject: subject.trim(), body: withSignature(body, sign ? signature : null), contextCode, files: attach.files }));
      draft.restart();
      refresh();
      const first = created[0];
      if (onScreen()) navigate(first ? `/messages/${first.id}` : '/messages', { replace: true });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSending(false);
    }
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
      className="flex min-h-0 flex-1 flex-col"
    >
      <header className="flex items-center gap-3 border-b border-separator bg-surface px-4 py-3">
        <Link to={back.to} onClick={back.onClick} className={`-ml-2 panes:hidden ${iconButtonClass()}`} aria-label={back.label ?? t('Back to conversations')} title={back.label ?? t('Back to conversations')}>
          <UiIcon name="chevronLeft" className="h-5 w-5" />
        </Link>
        <h2 className="text-sm font-semibold">{t('New message')}</h2>
      </header>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">
        <TypedBack back={draft.back} failed={draft.failed} restart={() => (draft.restart(), setError(null))} busy={sending} />
        <CourseSelect value={courseId} onChange={(courseId) => address({ courseId })} />
        <RecipientPicker courseId={courseId} target={target} to={to} onToggle={toggle} groups={source === 'token' ? { offered: myGroups ?? [], chosen: groups, onToggle: toggleGroup } : undefined} />
        <label className="block text-sm">
          <span className="mb-1 block text-xs font-medium text-muted">{t('Subject')}</span>
          <input value={subject} onChange={(e) => draft.change({ subject: e.target.value })} maxLength={255} className={`w-full px-3 py-2 ${fieldClass}`} />
        </label>
      </div>
      <div className="border-t border-separator px-4 py-3 pb-[calc(0.75rem+var(--safe-bottom))]">
        <Composer text={body} onText={(body) => draft.change({ body })} attach={attach} sending={sending} error={error} canSend={anyone} onSend={() => void send()} label={t('Message')} />
        <SignatureNote signature={signature} on={sign} onChange={(sign) => draft.change({ sign })} />
      </div>
    </form>
  );
}
