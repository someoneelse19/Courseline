import { useEffect, useMemo, useRef, useState } from 'react';
import type { Group, Recipient } from '../../api/types';
import { ErrorMessage, pillClass, RemoveButton, Spinner, fieldClass } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useClassmates, useConversations, useCourseRecipients, useCourseStaff, useVisibleCourses } from '../../hooks/useCanvasData';
import { contactedIds, foldName, pickRecipients, type ComposeTarget } from '../../lib/messages';
import { t } from '../../i18n';

// Messages: choosing who a message goes to, shared by New message, Forward and Add people.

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
function useRecipientChoices(courseId: number | null, query: string, target: Pick<ComposeTarget, 'userId' | 'userName'>) {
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

/** The course whose people are offered (the visible courses). */
export function CourseSelect({ value, onChange }: { value: number | null; onChange: (courseId: number | null) => void }) {
  const { data: courses } = useVisibleCourses();
  return (
    <label className="block text-sm">
      <span className="mb-1 block text-xs font-medium text-muted">{t('Course')}</span>
      <select value={value ?? ''} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)} className={`w-full px-3 py-2 ${fieldClass}`}>
        <option value="">{t('Choose a course')}</option>
        {(courses ?? []).map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
    </label>
  );
}

/**
 * The "To" part of a message form: who is chosen (removable), then the course's teachers and classmates to pick from
 * (useRecipientChoices). With `groups`, the student's groups in the course too, each written to as a whole. `exclude`:
 * people already in the conversation (Add people), not offered.
 */
export function RecipientPicker({
  courseId,
  target = { userId: null, userName: null },
  to,
  onToggle,
  groups,
  exclude = [],
}: {
  courseId: number | null;
  target?: Pick<ComposeTarget, 'userId' | 'userName'>;
  to: number[];
  onToggle: (id: number) => void;
  groups?: { offered: Group[]; chosen: number[]; onToggle: (id: number) => void };
  exclude?: number[];
}) {
  const [query, setQuery] = useState('');
  useEffect(() => setQuery(''), [courseId]);
  const { teachers, classmates, loading, problem, searching, moreHint, nameOf } = useRecipientChoices(courseId, query, target);
  const offered = (list: Recipient[]) => list.filter((p) => !exclude.includes(Number(p.id)));
  const groupName = (id: number) => groups?.offered.find((g) => g.id === id)?.name ?? t('Group {id}', { id });
  const chips = (id: number, name: string, remove: () => void) => (
    <li key={name + id} className="flex items-center gap-1 rounded-full bg-accent-600 py-0.5 pl-3 pr-1 text-xs text-white">
      {name}
      <RemoveButton label={t('Remove {name}', { name })} onClick={remove} onAccent />
    </li>
  );
  const shownTeachers = offered(teachers);
  const shownClassmates = offered(classmates);
  const groupsHere = (groups?.offered ?? []).filter((g) => courseId !== null && Number(g.course_id) === courseId);
  return (
    <fieldset className="space-y-3">
      <legend className="mb-1 text-xs font-medium text-muted">{t('To')}</legend>
      {/* Who is chosen, removable. */}
      {(to.length > 0 || !!groups?.chosen.length) && (
        <ul className="flex flex-wrap gap-1.5" aria-label={t('Recipients')}>
          {groups?.chosen.map((id) => chips(id, t('Everyone in {name}', { name: groupName(id) }), () => groups.onToggle(id)))}
          {to.map((id) => chips(id, nameOf(id), () => onToggle(id)))}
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
          {groups && groupsHere.length > 0 && (
            <div>
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted">{t('Your groups')}</p>
              <ul className="flex flex-wrap gap-1.5">
                {groupsHere.map((g) => (
                  <li key={g.id}>
                    <button type="button" aria-pressed={groups.chosen.includes(g.id)} onClick={() => groups.onToggle(g.id)} className={pillClass(groups.chosen.includes(g.id))}>
                      {t('Everyone in {name}', { name: g.name })}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {shownTeachers.length > 0 && (
            <div>
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted">{t('Teachers')}</p>
              <PeopleChips people={shownTeachers} chosen={to} onToggle={onToggle} />
            </div>
          )}
          <div>
            <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted">{t('Classmates')}</p>
            {shownClassmates.length ? (
              <PeopleChips people={shownClassmates} chosen={to} onToggle={onToggle} />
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
  );
}
