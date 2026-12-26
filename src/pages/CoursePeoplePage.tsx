import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useParams, useSearchParams } from 'react-router-dom';
import type { CoursePerson } from '../api/types';
import { MessagePersonLink } from '../components/MessagePersonLink';
import { PullDown } from '../components/PullDown';
import { buttonClass, Card, pillClass, EmptyState, ErrorMessage, Spinner, linkClass, rowLinkClass } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { PEOPLE_SEARCH_MAX, STUDENTS_FIRST } from '../api/canvas';
import { loadCoursePeople } from '../extension/bridge';
import { useCoursePeople, useCoursePeopleSearch } from '../hooks/useCanvasData';
import { t, tc, tn } from '../i18n';
import { CourseGroups } from '../components/CourseGroups';
import { PersonCard } from '../components/PersonCard';
import { PersonAvatar } from '../components/PersonAvatar';
import { usePhone, useSmallPhone } from '../hooks/usePhone';
import { useSettled } from '../hooks/useSettled';
import { useKept } from '../context/TrailContext';
import { SearchField } from '../components/SearchField';
import { Segmented } from '../components/Segmented';
import { Select } from '../components/Select';

// The "People" tab of a course: its teachers, TAs and students, each with a Message button (Messages' compose, with
// the course and the person filled in). Student id and email show only where Canvas gives them to the student: many
// schools do not (permissions read_sis / view_user_logins), and then only the student's own row has them, from their
// profile.

type Role = 'teacher' | 'ta' | 'student';
const ROLES: Role[] = ['teacher', 'ta', 'student'];
/** Anyone Canvas does not list as a teacher or TA is shown (and counted) as a student. */
const roleOf = (role: string | undefined): Role => (role === 'teacher' || role === 'ta' ? role : 'student');

function roleLabel(role: string | undefined): string {
  const r = roleOf(role);
  return r === 'teacher' ? t('Teacher') : r === 'ta' ? t('TA') : t('Student');
}

const roleGroup = (r: Role) => (r === 'teacher' ? t('Teachers') : r === 'ta' ? t('TAs') : t('Students'));

/** One chip of the role filter: the role, how many there are, and whether the list is narrowed to it. */
function RoleChip({ label, n, active, onClick }: { label: string; n: number | string; active: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={pillClass(active)}
    >
      {label} · {n}
    </button>
  );
}

/** Rows drawn at first, and per "Show more": a university-wide list is tens of thousands. Search and counts use all. */
const ROWS_PAGE = 300;

const matches = (p: CoursePerson, q: string) => `${p.name} ${p.email ?? ''} ${p.student_id ?? ''}`.toLowerCase().includes(q);

/**
 * courses-groups: with a token the tab has two views, the people (the default) and the course's groups (`?view=groups`).
 */
export function CoursePeoplePage() {
  const courseId = Number(useParams().courseId);
  const { source } = useAuth();
  const [params, setParams] = useSearchParams();
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  if (source !== 'token') return <PeopleList />;
  const groups = params.get('view') === 'groups';
  return (
    <>
      <div className="mb-3 flex items-center justify-between gap-2">
        <Segmented
          label={tc('View', 'noun')}
          options={[
            { value: 'people', label: t('People') },
            { value: 'groups', label: t('Groups') },
          ]}
          value={groups ? 'groups' : 'people'}
          onChange={(view) => setParams(view === 'groups' ? { view } : {}, { replace: true })}
          className="shrink-0"
        />
        {/* On a phone what the list under it narrows down by, or how many it has. */}
        <div ref={setSlot} className="flex min-w-0 md:hidden" />
      </div>
      {groups ? <CourseGroups courseId={courseId} slot={slot} /> : <PeopleList slot={slot} />}
    </>
  );
}

/** `slot`: a place on the line over the list, where a phone has the roles as a dropdown. */
function PeopleList({ slot }: { slot?: HTMLElement | null }) {
  const courseId = Number(useParams().courseId);
  const { user, source } = useAuth();
  const phone = usePhone();
  const small = useSmallPhone();
  const [query, setQuery] = useKept('search', '');
  const [role, setRole] = useKept<Role | null>('role', null);
  const [limit, setLimit] = useKept('limit', ROWS_PAGE);
  const [card, setCard] = useState<(CoursePerson & { self: boolean }) | null>(null); // courses-groups: the open profile card

  // A big course comes back cut short (the first STUDENTS_FIRST students with a token; with the extension, whoever
  // Canvas's own People page loaded). "Load everyone" reads the rest: with a token, the same list without the cut;
  // with the extension, the extension reads it from Canvas and it arrives as new captured data.
  const [everyone, setEveryone] = useState(false);
  const first = useCoursePeople(courseId);
  const all = useCoursePeople(courseId, everyone);
  const people = everyone && all.data ? all : first;
  const [extLoading, setExtLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const loadingEveryone = extLoading || (everyone && !all.data && !all.error);
  const loadEveryone = async () => {
    setLoadError(null);
    if (source !== 'extension') return setEveryone(true);
    setExtLoading(true);
    const result = await loadCoursePeople(courseId);
    setExtLoading(false);
    if (!result.ok) setLoadError(result.error);
  };

  // A list cut short (token mode) is searched in Canvas too, as New message does, so a search reaches the whole class:
  // what Canvas finds joins the rows already loaded that match.
  const typed = query.trim().toLowerCase();
  const settled = useSettled(typed, 250);
  const searchCanvas = source === 'token' && !!people.data?.more;
  const found = useCoursePeopleSearch(courseId, settled, searchCanvas);
  const searchingCanvas = searchCanvas && typed.length >= 2 && (typed !== settled || (!found.data && !found.error));

  // The student's own row: what their profile knows (their email, and their login, which is the student id at many schools).
  const rows = useMemo(
    () =>
      (people.data?.people ?? []).map((p) =>
        user && p.id === user.id ? { ...p, email: p.email ?? user.primary_email, student_id: p.student_id ?? user.login_id, self: true } : { ...p, self: false },
      ),
    [people.data, user],
  );
  // Found by Canvas's search and not among the rows loaded (only while the search box still says what was searched).
  const extra = useMemo(() => {
    if (!searchCanvas || !found.data || settled !== typed) return [];
    const have = new Set(rows.map((p) => p.id));
    return found.data.people.filter((p) => !have.has(p.id)).map((p) => ({ ...p, self: !!user && p.id === user.id }));
  }, [searchCanvas, found.data, settled, typed, rows, user]);

  if (people.error) return <ErrorMessage error={people.error} onRetry={people.refetch} />;
  if (!people.data) return <Spinner />;
  const { more, complete } = people.data;
  // With a token, a list read to its end is complete; with the extension, only once "Load everyone" has been done.
  const offerEveryone = source === 'extension' ? !complete : more;
  const plus = (n: number) => (more ? `${n}+` : n);

  const counts = new Map<Role, number>();
  for (const p of rows) counts.set(roleOf(p.role), (counts.get(roleOf(p.role)) ?? 0) + 1);
  const q = typed;
  // Canvas's search may match on more than the name (a login, an email it does not show): its finds are kept as found.
  const shown = [...rows.filter((p) => !q || matches(p, q)), ...extra].filter((p) => !role || roleOf(p.role) === role);
  const searchCapped = searchCanvas && q.length >= 2 && !!found.data?.more && settled === typed;
  const hasId = rows.some((p) => p.student_id);
  const hasEmail = rows.some((p) => p.email);
  const othersHidden = !rows.some((p) => !p.self && (p.student_id || p.email));

  return (
    // On a phone no title: the tab above says it, and "Everyone" how many there are.
    <Card
      title={phone ? undefined : t('People')}
      action={!phone && <span className="text-xs text-muted">{more ? t('{n} people', { n: plus(rows.length) }) : tn(rows.length, '{n} person', '{n} people')}</span>}
    >
      <PullDown>
        <SearchField label={t('Search people')} value={query} onChange={setQuery} className="mb-3" />
      </PullDown>
      {phone && slot ? (
        createPortal(
          <Select
            label={t('Role')}
            value={role ?? 'everyone'}
            onChange={(r) => setRole(r === 'everyone' ? null : r)}
            options={[
              { value: 'everyone' as const, label: `${t('Everyone')} · ${plus(rows.length)}` },
              // On the narrowest phones the button has no room for a role's number: it stays in the list.
              ...ROLES.filter((r) => counts.has(r)).map((r) => ({ value: r, label: `${roleGroup(r)} · ${r === 'student' ? plus(counts.get(r)!) : counts.get(r)!}`, short: small ? roleGroup(r) : undefined })),
            ]}
          />,
          slot,
        )
      ) : (
        <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label={t('Role')}>
          <RoleChip label={t('Everyone')} n={plus(rows.length)} active={role === null} onClick={() => setRole(null)} />
          {ROLES.filter((r) => counts.has(r)).map((r) => (
            <RoleChip key={r} label={roleGroup(r)} n={r === 'student' ? plus(counts.get(r)!) : counts.get(r)!} active={role === r} onClick={() => setRole(role === r ? null : r)} />
          ))}
        </div>
      )}
      {(offerEveryone || loadingEveryone || loadError || all.error) && (
        <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md bg-fill px-3 py-2 text-xs text-muted">
          <span className="min-w-0 flex-1">
            {loadingEveryone
              ? t('Loading everyone… A very big class can take a few minutes.')
              : loadError || all.error
                ? (loadError ?? all.error?.message)
                : source === 'extension'
                  ? t('This is who Canvas’s People page loaded, which in a big class is only the first few.')
                  : t('Showing the first {n} students.', { n: STUDENTS_FIRST })}
          </span>
          {!loadingEveryone && (offerEveryone || loadError || all.error) && (
            <button
              onClick={() => (all.error ? all.refetch() : void loadEveryone())}
              className={buttonClass('secondary', 'sm')}
            >
              {loadError || all.error ? t('Try again') : t('Load everyone')}
            </button>
          )}
        </div>
      )}
      {searchCanvas && q && (
        <p role="status" className="mb-3 text-xs text-muted">
          {searchingCanvas
            ? t('Searching the whole class…')
            : q.length < 2
              ? t('Type another letter to search the whole class.')
              : found.error
                ? t('Could not search the class: {error}', { error: found.error.message })
                : searchCapped
                  ? t('Showing the first {n} matches in the class. Type more to narrow it down.', { n: PEOPLE_SEARCH_MAX })
                  : t('Searched the whole class.')}
        </p>
      )}
      {shown.length === 0 ? (
        searchingCanvas ? null : <EmptyState>{t('No people found.')}</EmptyState>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            {/* On a phone the role goes under the name instead, so the table fits without scrolling sideways, and the one
                heading left is for a screen reader. */}
            <thead className="text-left text-xs text-muted max-sm:[&_th]:p-0">
              <tr>
                <th className="py-2 pr-3 font-medium"><span className="max-sm:sr-only">{t('Name')}</span></th>
                <th className="hidden px-3 py-2 font-medium sm:table-cell">{t('Role')}</th>
                {hasId && <th className="hidden px-3 py-2 font-medium sm:table-cell">{t('Student ID')}</th>}
                {hasEmail && <th className="hidden px-3 py-2 font-medium md:table-cell">{t('Email')}</th>}
                <th className="py-2 pl-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-separator">
              {shown.slice(0, limit).map((p) => (
                // The name's area fills only its own cell (rowLinkClass): on a touch screen the other cells open the person too.
                <tr
                  key={p.id}
                  onClick={(e) => {
                    if (!(e.target as Element).closest('a, button') && window.matchMedia?.('(pointer: coarse)').matches) setCard(p);
                  }}
                >
                  {/* The cell takes the room there is, not the name's length, so a long name ends in "…". */}
                  <td className="relative w-full max-w-0 py-2 pr-3 sm:min-w-48 lg:w-1/2">
                    <span className="flex items-center gap-2.5">
                      <PersonAvatar person={p} />
                      <span className="min-w-0">
                        <button
                          type="button"
                          onClick={() => setCard(p)}
                          aria-label={t('Open the profile of {name}', { name: p.name })}
                          className={`block max-w-full truncate text-left font-medium hover:underline ${rowLinkClass}`}
                        >
                          {p.name}
                          {p.self && <span className="ml-1.5 text-xs font-normal text-muted">({t('you')})</span>}
                        </button>
                        <span className="block text-xs text-muted sm:hidden">{roleLabel(p.role)}</span>
                      </span>
                    </span>
                  </td>
                  <td className="hidden px-3 py-2 text-muted sm:table-cell">{roleLabel(p.role)}</td>
                  {hasId && <td className="hidden px-3 py-2 tabular-nums text-muted sm:table-cell">{p.student_id ?? '—'}</td>}
                  {hasEmail && (
                    <td className="hidden px-3 py-2 md:table-cell">
                      {p.email ? (
                        <a href={`mailto:${p.email}`} className={linkClass}>
                          {p.email}
                        </a>
                      ) : (
                        <span className="text-faint">—</span>
                      )}
                    </td>
                  )}
                  <td className="py-2 pl-3 text-right">
                    {!p.self && <MessagePersonLink courseId={courseId} person={p} />}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {shown.length > limit && (
            <button onClick={() => setLimit((n) => n + ROWS_PAGE)} className={`mt-2 text-sm ${linkClass}`}>
              {t('Show more ({n} more)', { n: shown.length - limit })}
            </button>
          )}
        </div>
      )}
      {card && <PersonCard person={card} role={roleLabel(card.role)} courseId={courseId} self={card.self} onClose={() => setCard(null)} />}
      {othersHidden && (
        <p className="mt-3 text-xs text-muted">
          {hasId || hasEmail
            ? t('Your school’s Canvas does not show students other people’s student IDs or emails, so only yours is listed.')
            : t('Your school’s Canvas does not show students other people’s student IDs or emails.')}
        </p>
      )}
    </Card>
  );
}
