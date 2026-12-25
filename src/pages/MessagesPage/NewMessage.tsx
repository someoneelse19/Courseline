import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Composer, useAttachments } from '../../components/Composer';
import { UiIcon } from '../../components/icons';
import { iconButtonClass, fieldClass } from '../../components/ui';
import { useApi, useAuth } from '../../context/AuthContext';
import { SignatureNote } from '../../components/SignatureNote';
import { useMyGroups, useSignature } from '../../hooks/useCanvasData';
import { composeTarget, withSignature } from '../../lib/messages';
import { t } from '../../i18n';
import { useMailRefresh } from './mailActions';
import { CourseSelect, RecipientPicker } from './RecipientPicker';
import { useBack, useOnScreen } from '../../context/TrailContext';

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
  const [courseId, setCourseId] = useState<number | null>(target.courseId);
  const [to, setTo] = useState<number[]>(target.userId ? [target.userId] : []);
  const [groups, setGroups] = useState<number[]>(target.groupId ? [target.groupId] : []);
  const myGroups = useMyGroups(source === 'token').data;
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const attach = useAttachments();
  const signature = useSignature();
  const [sign, setSign] = useState(true);

  const toggle = (id: number) => setTo((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));
  const toggleGroup = (id: number) => setGroups((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));
  const anyone = to.length > 0 || groups.length > 0;

  const send = async () => {
    if (sending || !anyone || !body.trim()) return;
    setSending(true);
    setError(null);
    try {
      // A group alone, with no course chosen (a group outside any course): the conversation is the group's.
      const contextCode = courseId ? `course_${courseId}` : groups.length === 1 && !to.length ? `group_${groups[0]}` : undefined;
      const created = await api.createConversation({ recipients: to, ...(groups.length ? { groups } : {}), subject: subject.trim(), body: withSignature(body, sign ? signature : null), contextCode, files: attach.files });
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
        <CourseSelect value={courseId} onChange={setCourseId} />
        <RecipientPicker courseId={courseId} target={target} to={to} onToggle={toggle} groups={source === 'token' ? { offered: myGroups ?? [], chosen: groups, onToggle: toggleGroup } : undefined} />
        <label className="block text-sm">
          <span className="mb-1 block text-xs font-medium text-muted">{t('Subject')}</span>
          <input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={255} className={`w-full px-3 py-2 ${fieldClass}`} />
        </label>
      </div>
      <div className="border-t border-separator px-4 py-3 pb-[calc(0.75rem+var(--safe-bottom))]">
        <Composer text={body} onText={setBody} attach={attach} sending={sending} error={error} canSend={anyone} onSend={() => void send()} label={t('Message')} />
        <SignatureNote signature={signature} on={sign} onChange={setSign} />
      </div>
    </form>
  );
}
