import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { Recipient } from '../../api/types';
import { Composer, useAttachments } from '../../components/Composer';
import { UiIcon } from '../../components/icons';
import { ErrorMessage, iconButtonClass, pillClass, RemoveButton, Spinner, fieldClass } from '../../components/ui';
import { useApi, useAuth } from '../../context/AuthContext';
import { useClassmates, useConversations, useCourseRecipients, useCourseStaff, useVisibleCourses } from '../../hooks/useCanvasData';
import { composeTarget, contactedIds, foldName, pickRecipients } from '../../lib/messages';
import { t } from '../../i18n';
import { useMailRefresh } from './mailActions';

// Messages: starting a new message (course, recipients, subject, text).

function PeopleChips({ people, chosen, onToggle }: { people: Recipient[]; chosen: number[]; onToggle: (id: number) => void }) {
  return (
    <ul className="flex flex-wrap gap-1.5">
      {people.map((p) => {
        const on = chosen.includes(Number(p.id));
        return (
          <li key={p.id}>
            <button
              type="button"
              aria-pressed={on}
              onClick={() => onToggle(Number(p.id))}
              className={pillClass(on)}
            >
              {p.name}
              {p.role === 'ta' ? ` · ${t('TA')}` : ''}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

const SHOWN = 30; // classmates offered at once; a search reaches everyone else

/** Waits until `value` has stopped changing for `ms`. */
function useSettled<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

/**
 * Who New message offers for a course. With a token the class is never read in full (a university-wide course has
 * thousands): teachers and TAs in full, then at most SHOWN classmates, from Canvas's own search while typing, else the
 * people the student has written with and the first by name. In extension mode, the captured class list.
 */
function useRecipientChoices(courseId: number | null, query: string, target: ReturnType<typeof composeTarget>) {
  const { source, user } = useAuth();
  const tokenMode = source === 'token';
  const meId = user ? Number(user.id) : null;
  const notMe = <T extends Recipient>(list: readonly T[] | undefined) => (list ?? []).filter((p) => Number(p.id) !== meId);

  const inbox = useConversations('inbox');
  const sent = useConversations('sent');
  const mailDone = inbox.data !== undefined && (sent.data !== undefined || sent.error !== undefined);
  const contacted = useMemo(() => contactedIds([...(inbox.data ?? []), ...(sent.data ?? [])], meId), [inbox.data, sent.data, meId]);

  const settled = useSettled(query.trim(), 250);
  const canSearch = foldName(settled).length >= 2; // Canvas's search needs two characters
  const roster = useCourseRecipients(tokenMode ? null : courseId);
  const staff = useCourseStaff(courseId, tokenMode);
  const firstByName = useClassmates(courseId, {}, tokenMode);
  const known = useClassmates(courseId, { userIds: contacted.slice(0, 50) }, tokenMode && mailDone);
  const found = useClassmates(courseId, { term: settled }, tokenMode && canSearch);

  const staffList = tokenMode ? notMe(staff.data) : notMe(roster.data).filter((p) => p.role !== 'student');
  const pool = tokenMode ? notMe([...(known.data ?? []), ...(canSearch ? (found.data ?? []) : []), ...(firstByName.data ?? [])]) : notMe(roster.data).filter((p) => p.role === 'student');

  // Names of everyone seen so far, so a chosen person keeps their name when the list changes.
  const names = useRef(new Map<number, string>());
  for (const p of [...staffList, ...pool]) names.current.set(Number(p.id), p.name);
  if (target.userId && target.userName && !names.current.has(target.userId)) names.current.set(target.userId, target.userName);

  const typing = query.trim();
  const teachers = pickRecipients(staffList, typing, contacted, Infinity);
  const classmates = pickRecipients(pool, typing, contacted, SHOWN);
  const searching = tokenMode && foldName(typing).length >= 2 && (typing !== settled || found.data === undefined) && !found.error;
  const fullPage = (firstByName.data?.length ?? 0) >= SHOWN;
  const moreHint = found.error && canSearch && typing
    ? t('Could not search the class: {error}', { error: found.error.message })
    : !typing
    ? (tokenMode ? fullPage : pool.length > SHOWN)
      ? t('Search to find anyone else in the class.')
      : null
    : tokenMode && foldName(typing).length < 2
      ? t('Type another letter to search the whole class.')
      : null;

  const failed = tokenMode ? staff.error ?? firstByName.error : roster.error;
  const retry = tokenMode ? () => [staff, firstByName].forEach((q) => q.error && q.refetch()) : roster.refetch;
  return {
    teachers,
    classmates,
    loading: tokenMode ? !staff.data || !firstByName.data : !roster.data,
    problem: failed ? { error: failed, retry } : null,
    searching,
    moreHint,
    nameOf: (id: number) => names.current.get(id) ?? t('Person {id}', { id }),
  };
}

export function NewMessage({ search }: { search: string }) {
  const api = useApi();
  const navigate = useNavigate();
  const refresh = useMailRefresh();
  const target = useMemo(() => composeTarget(search), [search]);
  const { data: courses } = useVisibleCourses();
  const [courseId, setCourseId] = useState<number | null>(target.courseId);
  const [to, setTo] = useState<number[]>(target.userId ? [target.userId] : []);
  const [query, setQuery] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const attach = useAttachments();
  const { teachers, classmates, loading, problem, searching, moreHint, nameOf } = useRecipientChoices(courseId, query, target);

  useEffect(() => setQuery(''), [courseId]);

  const toggle = (id: number) => setTo((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));

  const send = async () => {
    if (sending || !to.length || !body.trim()) return;
    setSending(true);
    setError(null);
    try {
      const created = await api.createConversation({ recipients: to, subject: subject.trim(), body: body.trim(), contextCode: courseId ? `course_${courseId}` : undefined, files: attach.files });
      refresh();
      const first = created[0];
      navigate(first ? `/messages/${first.id}` : '/messages', { replace: true });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSending(false);
    }
  };

  const field = `w-full px-3 py-2 ${fieldClass}`;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
      className="flex min-h-0 flex-1 flex-col"
    >
      <header className="flex items-center gap-3 border-b border-separator px-4 py-3">
        <Link to="/messages" className={`-ml-2 md:hidden ${iconButtonClass()}`} aria-label={t('Back to conversations')} title={t('Back to conversations')}>
          <UiIcon name="chevronLeft" className="h-5 w-5" />
        </Link>
        <h2 className="text-sm font-semibold">{t('New message')}</h2>
      </header>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">
        <label className="block text-sm">
          <span className="mb-1 block text-xs font-medium text-muted">{t('Course')}</span>
          <select value={courseId ?? ''} onChange={(e) => setCourseId(e.target.value ? Number(e.target.value) : null)} className={field}>
            <option value="">{t('Choose a course')}</option>
            {(courses ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>

        <fieldset className="space-y-3">
          <legend className="mb-1 text-xs font-medium text-muted">{t('To')}</legend>
          {/* Who is chosen, removable. */}
          {to.length > 0 && (
            <ul className="flex flex-wrap gap-1.5" aria-label={t('Recipients')}>
              {to.map((id) => (
                <li key={id} className="flex items-center gap-1 rounded-full bg-accent-600 py-0.5 pl-3 pr-1 text-xs text-white">
                  {nameOf(id)}
                  <RemoveButton label={t('Remove {name}', { name: nameOf(id) })} onClick={() => toggle(id)} onAccent />
                </li>
              ))}
            </ul>
          )}
          {!courseId ? (
            <p className="text-xs text-muted">{t('Choose a course to see its teachers and classmates.')}</p>
          ) : problem ? (
            <ErrorMessage error={problem.error} onRetry={problem.retry} />
          ) : loading ? (
            <Spinner />
          ) : (
            <>
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('Search people in this course')}
                aria-label={t('Search people in this course')}
                className={`w-full px-3 py-1.5 ${fieldClass}`}
              />
              {teachers.length > 0 && (
                <div>
                  <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted">{t('Teachers')}</p>
                  <PeopleChips people={teachers} chosen={to} onToggle={toggle} />
                </div>
              )}
              <div>
                <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted">{t('Classmates')}</p>
                {classmates.length ? (
                  <PeopleChips people={classmates} chosen={to} onToggle={toggle} />
                ) : searching ? null : (
                  <p className="text-xs text-muted">{query.trim() ? t('No one matches.') : t('No one found for this course. Open its People page in Canvas, or press Sync now.')}</p>
                )}
                {searching ? (
                  <p role="status" className="mt-1.5 text-xs text-muted">{t('Searching the class…')}</p>
                ) : moreHint ? (
                  <p className="mt-1.5 text-xs text-muted">{moreHint}</p>
                ) : null}
              </div>
            </>
          )}
        </fieldset>

        <label className="block text-sm">
          <span className="mb-1 block text-xs font-medium text-muted">{t('Subject')}</span>
          <input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={255} className={field} />
        </label>
      </div>
      <div className="border-t border-separator px-4 py-3">
        <Composer text={body} onText={setBody} attach={attach} sending={sending} error={error} canSend={to.length > 0} onSend={() => void send()} label={t('Message')} />
      </div>
    </form>
  );
}
