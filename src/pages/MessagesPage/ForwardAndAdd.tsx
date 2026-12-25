import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import type { Conversation } from '../../api/types';
import { Composer, useAttachments } from '../../components/Composer';
import { discardFirst } from '../../components/Question';
import { TypedBack } from '../../components/TypedBack';
import { buttonClass, ErrorMessage } from '../../components/ui';
import { useApi } from '../../context/AuthContext';
import { useOnScreen, useUnsaved } from '../../context/TrailContext';
import { forwardSubject } from '../../lib/messages';
import { t, tn } from '../../i18n';
import { useMailRefresh } from './mailActions';
import { CourseSelect, RecipientPicker } from './RecipientPicker';

// Messages: forwarding a conversation, and adding people to a group conversation (token mode; ThreadActions offers
// them). Both take the thread's place until they are sent or cancelled.

/** The course a conversation is about ("course_123" -> 123), or null for one with no course or a group. */
const courseOf = (code: string | undefined): number | null => {
  const m = /^course_(\d+)$/.exec(code ?? '');
  return m ? Number(m[1]) : null;
};

const toggled = (list: number[], id: number) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

function Pane({ title, onClose, busy, children, footer }: { title: string; onClose: () => void; busy?: boolean; children: ReactNode; footer: ReactNode }) {
  return (
    <>
      <div className="flex items-center justify-between gap-2 border-b border-separator bg-surface px-4 py-2">
        <h3 className="truncate text-sm font-semibold">{title}</h3>
        <button type="button" onClick={onClose} disabled={busy} className={buttonClass('secondary', 'sm')}>
          {t('Cancel')}
        </button>
      </div>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">{children}</div>
      <div className="border-t border-separator px-4 py-3 pb-[calc(0.75rem+var(--safe-bottom))]">{footer}</div>
    </>
  );
}

/**
 * Forward: the people to send the conversation to (from a course, the conversation's own to start with) and a message;
 * every message of the thread goes along as Canvas's forwarded messages, in a new conversation ("Fwd: subject"),
 * which then opens.
 */
export function ForwardForm({ conversation, onClose }: { conversation: Conversation; onClose: () => void }) {
  const api = useApi();
  const navigate = useNavigate();
  const onScreen = useOnScreen();
  const refresh = useMailRefresh();
  const draft = useUnsaved(`forward ${conversation.id}`, { text: '', files: [] as File[], to: { courseId: courseOf(conversation.context_code), people: [] as number[] } });
  const { text } = draft.value;
  const { courseId, people: to } = draft.value.to;
  const address = (part: Partial<typeof draft.value.to>) => draft.change({ to: { ...draft.now().to, ...part } });
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const attach = useAttachments(draft.value.files, (files) => draft.change({ files }));
  const ids = (conversation.messages ?? []).map((m) => String(m.id));
  const send = async () => {
    if (sending || !to.length || !text.trim()) return;
    setSending(true);
    setError(null);
    try {
      const created = await draft.send(() => api.createConversation({
        recipients: to,
        subject: forwardSubject(conversation.subject),
        body: text.trim(),
        contextCode: courseId ? `course_${courseId}` : undefined,
        files: attach.files,
        forwardedMessageIds: ids,
      }));
      draft.restart();
      refresh();
      if (onScreen()) navigate(created[0] ? `/messages/${created[0].id}` : '/messages');
    } catch (e) {
      setError((e as Error).message);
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
      <Pane
        title={t('Forward “{subject}”', { subject: conversation.subject?.trim() || t('No subject') })}
        busy={sending}
        onClose={() => discardFirst(!!text.trim() || attach.files.length > 0, () => (draft.forget(), onClose()))}
        footer={<Composer text={text} onText={(text) => draft.change({ text })} attach={attach} sending={sending} error={error} canSend={to.length > 0} onSend={() => void send()} label={t('Add a message')} />}
      >
        <TypedBack back={draft.back} failed={draft.failed} restart={() => (draft.restart(), setError(null))} busy={sending} />
        <CourseSelect value={courseId} onChange={(courseId) => address({ courseId })} />
        <RecipientPicker courseId={courseId} to={to} onToggle={(id) => address({ people: toggled(to, id) })} />
        <p className="text-xs text-muted">{tn(ids.length, 'The message goes along with yours.', 'The {n} messages of this conversation go along with yours.')}</p>
      </Pane>
    </form>
  );
}

/** Add people: chosen from a course (the conversation's own to start with), leaving out who is already in it. */
export function AddPeopleForm({ conversation, onClose }: { conversation: Conversation; onClose: () => void }) {
  const api = useApi();
  const refresh = useMailRefresh();
  const [courseId, setCourseId] = useState<number | null>(courseOf(conversation.context_code));
  const [to, setTo] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const add = async () => {
    if (busy || !to.length) return;
    setBusy(true);
    setError(null);
    try {
      await api.addRecipients(Number(conversation.id), to);
      refresh(Number(conversation.id));
      onClose();
    } catch (e) {
      setError(e as Error);
      setBusy(false);
    }
  };
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Pane
        title={t('Add people')}
        onClose={onClose}
        footer={
          <div className="space-y-2">
            {error && <ErrorMessage action error={error} />}
            <div className="flex items-center justify-end gap-2">
              <p className="mr-auto text-xs text-muted">{t('They see the whole conversation.')}</p>
              <button type="button" onClick={() => void add()} disabled={busy || !to.length} className={buttonClass('primary')}>
                {busy ? t('Adding…') : to.length ? tn(to.length, 'Add {n} person', 'Add {n} people') : t('Add people')}
              </button>
            </div>
          </div>
        }
      >
        <CourseSelect value={courseId} onChange={setCourseId} />
        <RecipientPicker courseId={courseId} to={to} onToggle={(id) => setTo((l) => toggled(l, id))} exclude={conversation.participants.map((p) => Number(p.id))} />
      </Pane>
    </div>
  );
}
