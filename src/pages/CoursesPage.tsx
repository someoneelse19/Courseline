import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Course, CourseState, OtherCourse } from '../api/types';
import { CourseCard } from '../components/CourseCard';
import { CourseCatalogue } from '../components/CourseCatalogue';
import { UiIcon } from '../components/icons';
import { PullDown } from '../components/PullDown';
import { buttonClass, Card, EmptyState, ErrorMessage, fieldClass, PageTitle, rowsClass, Spinner } from '../components/ui';
import { useApi, useAuth } from '../context/AuthContext';
import { useQueryStore } from '../context/DataContext';
import { useCourses, useFavoriteCourseIds, useHasCatalogue, useOtherCourses, useVisibleCourses } from '../hooks/useCanvasData';
import { t } from '../i18n';
import { useKept } from '../context/TrailContext';

// The course list (the student's selection, from Settings, in their order): starred courses first, then one group per
// term, with a filter box. On demand, their past and future courses; a future course the student is invited to can be
// accepted or declined here (declining asks first). Stars are Canvas's favorites, so they match Canvas's own menu.
// Where the school's course catalogue lists courses, it can be browsed here too (components/CourseCatalogue.tsx).

/** Show the filter box from this many courses. */
const FILTER_FROM = 5;

/** Whether a course matches the filter box (name, Canvas's own name, code or term). */
export function courseMatches(c: Course, needle: string): boolean {
  if (!needle) return true;
  return [c.name, c.original_name, c.course_code, c.term?.name].some((x) => !!x && x.toLocaleLowerCase().includes(needle));
}

/**
 * Starred courses first, then one group per term in the order the terms first appear (the student's order is kept inside
 * each). A course with no term goes under `other`.
 */
export function groupCourses<C extends Course>(courses: C[], favorites: ReadonlySet<number>, other: string): { key: string; title: string | null; courses: C[] }[] {
  const starred = courses.filter((c) => favorites.has(c.id));
  const terms = new Map<string, C[]>();
  for (const c of courses) {
    if (favorites.has(c.id)) continue;
    const term = c.term?.name ?? other;
    terms.set(term, [...(terms.get(term) ?? []), c]);
  }
  const groups = [...terms].map(([term, list]) => ({ key: `term:${term}`, title: term as string | null, courses: list }));
  if (groups.length === 1 && !starred.length) groups[0].title = null; // one term and nothing starred: no headings needed
  return [...(starred.length ? [{ key: 'starred', title: null as string | null, courses: starred }] : []), ...groups];
}

/** The star on a course card: Canvas's favorite, set or cleared at once (and put back if Canvas refuses). */
function Star({ course, on, onChange }: { course: Course; on: boolean; onChange: (on: boolean) => void }) {
  const api = useApi();
  const label = on ? t('Remove {name} from favorites', { name: course.name ?? '' }) : t('Add {name} to favorites', { name: course.name ?? '' });
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={label}
      title={label}
      onClick={() => {
        onChange(!on);
        api.setFavoriteCourse(course.id, !on).catch(() => onChange(on));
      }}
      className={`absolute right-2 top-4 grid h-8 w-8 place-items-center rounded-md transition-colors hover:bg-fill ${on ? 'text-amber-500' : 'text-faint hover:text-label'}`}
    >
      <UiIcon name="star" className={`h-4 w-4 ${on ? 'fill-current' : ''}`} />
    </button>
  );
}

/** A course invitation: Accept, or Decline after a second click that says what it does. */
function Invitation({ course, onAnswered }: { course: OtherCourse; onAnswered: () => void }) {
  const api = useApi();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const answer = async (accept: boolean) => {
    setBusy(true);
    setError(null);
    try {
      await api.answerInvitation(course.id, course.invitation!.enrollmentId, accept);
      onAnswered();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };
  return (
    <span className="flex flex-col items-end gap-1">
      {confirming ? (
        <span className="flex flex-wrap items-center justify-end gap-2 text-xs">
          <span className="text-muted">{t('Decline the invitation to {name}?', { name: course.name ?? '' })}</span>
          <button type="button" disabled={busy} onClick={() => void answer(false)} className={buttonClass('primary', 'xs')}>
            {t('Decline')}
          </button>
          <button type="button" disabled={busy} onClick={() => setConfirming(false)} className={buttonClass('secondary', 'xs')}>
            {t('Cancel')}
          </button>
        </span>
      ) : (
        <span className="flex gap-2">
          <button type="button" disabled={busy} onClick={() => void answer(true)} className={buttonClass('primary', 'xs')}>
            {t('Accept')}
          </button>
          <button type="button" disabled={busy} onClick={() => setConfirming(true)} className={buttonClass('secondary', 'xs')}>
            {t('Decline')}
          </button>
        </span>
      )}
      {error && (
        <span role="alert" className="text-xs text-red-600 dark:text-red-400">
          {error}
        </span>
      )}
    </span>
  );
}

function OtherCourses({ state, title, needle }: { state: CourseState; title: string; needle: string }) {
  const query = useOtherCourses(state, true);
  const store = useQueryStore();
  const api = useApi();
  const { baseUrl } = useAuth();
  // An accepted course joins the course list: reload it (same key and fetcher as useCourses).
  const answered = () => {
    query.refetch();
    store.load('courses', api.getCourses, true);
  };
  const shown = query.data?.filter((c) => courseMatches(c, needle));
  return (
    <Card title={title}>
      {query.error ? (
        <ErrorMessage error={query.error} onRetry={query.refetch} />
      ) : !shown ? (
        <Spinner />
      ) : shown.length === 0 ? (
        <EmptyState>{needle ? t('Nothing matches.') : state === 'completed' ? t('No past courses.') : t('No future courses.')}</EmptyState>
      ) : (
        <ul className={rowsClass(2.5)}>
          {shown.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-3 py-2.5 text-sm">
              <span className="min-w-0 flex-1">
                {c.invitation ? (
                  <span className="font-medium">{c.name}</span>
                ) : (
                  <Link to={`/courses/${c.id}`} className="font-medium hover:underline">
                    {c.name}
                  </Link>
                )}
                <span className="block truncate text-xs text-muted">{[c.course_code, c.term?.name].filter(Boolean).join(' · ')}</span>
              </span>
              {c.invitation ? (
                <Invitation course={c} onAnswered={answered} />
              ) : (
                baseUrl && (
                  <a href={`${baseUrl}/courses/${c.id}`} target="_blank" rel="noreferrer" className="text-xs text-muted hover:underline">
                    {t('Open in Canvas')}
                  </a>
                )
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function CoursesPage() {
  const { data, error, refetch } = useVisibleCourses();
  const { source } = useAuth();
  const favorites = useFavoriteCourseIds();
  // Stars changed here show at once; Canvas's answer is read again the next time the list loads.
  const [starred, setStarred] = useState<Map<number, boolean>>(new Map());
  const isStarred = (id: number) => starred.get(id) ?? favorites.data?.has(id) ?? false;
  const [query, setQuery] = useKept('search', '');
  const needle = query.trim().toLocaleLowerCase();
  const [past, setPast] = useKept('past', false);
  const [future, setFuture] = useKept('future', false);
  const [catalogue, setCatalogue] = useKept('catalogue', false);
  const hasCatalogue = useHasCatalogue().data === true;
  const allCourses = useCourses().data;
  const enrolled = useMemo(() => new Set((allCourses ?? []).map((c) => c.id)), [allCourses]);

  // Grouped once per load, so a star clicked now does not make the card jump away under the pointer.
  const favoriteIds = favorites.data;
  const groups = useMemo(
    () => groupCourses((data ?? []).filter((c) => courseMatches(c, needle)), favoriteIds ?? new Set<number>(), t('Other')),
    [data, needle, favoriteIds],
  );

  return (
    <>
      <PageTitle>{t('Courses')}</PageTitle>
      {!!data && data.length >= FILTER_FROM && (
        <PullDown>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('Filter courses')}
            aria-label={t('Filter courses')}
            className={`mb-4 w-full px-3 py-1.5 sm:max-w-xs ${fieldClass}`}
          />
        </PullDown>
      )}
      {error ? (
        <ErrorMessage error={error} onRetry={refetch} />
      ) : !data ? (
        <Spinner />
      ) : data.length === 0 ? (
        <EmptyState>
          {t('No courses to show.')} <Link to="/settings?tab=courses" className="underline">{t('Choose courses')}</Link>
        </EmptyState>
      ) : groups.length === 0 ? (
        <EmptyState>{t('Nothing matches.')}</EmptyState>
      ) : (
        <div className="space-y-6">
          {groups.map((g) => (
            <section key={g.key}>
              {(g.title || g.key === 'starred') && (
                <h2 className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-muted">
                  {g.key === 'starred' && <UiIcon name="star" className="h-3.5 w-3.5 fill-current text-amber-500" />}
                  {g.key === 'starred' ? t('Favorites') : g.title}
                </h2>
              )}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {g.courses.map((c) => (
                  <div key={c.id} className="relative">
                    <CourseCard course={c} />
                    {source === 'token' && favorites.data && <Star course={c} on={isStarred(c.id)} onChange={(on) => setStarred((m) => new Map(m).set(c.id, on))} />}
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
      {source === 'token' && (
        <div className="mt-6 space-y-4">
          <div className="flex flex-wrap gap-2">
            <button type="button" aria-expanded={past} onClick={() => setPast(!past)} className={buttonClass()}>
              {past ? t('Hide past courses') : t('Show past courses')}
            </button>
            <button type="button" aria-expanded={future} onClick={() => setFuture(!future)} className={buttonClass()}>
              {future ? t('Hide future courses') : t('Show future courses')}
            </button>
            {hasCatalogue && (
              <button type="button" aria-expanded={catalogue} onClick={() => setCatalogue(!catalogue)} className={buttonClass()}>
                {catalogue ? t('Hide the course catalogue') : t('Browse the course catalogue')}
              </button>
            )}
          </div>
          {future && <OtherCourses state="invited_or_pending" title={t('Future courses and invitations')} needle={needle} />}
          {past && <OtherCourses state="completed" title={t('Past courses')} needle={needle} />}
          {catalogue && <CourseCatalogue enrolled={enrolled} />}
        </div>
      )}
    </>
  );
}
