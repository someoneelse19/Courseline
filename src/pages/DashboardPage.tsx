import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import type { Course } from '../api/types';
import { MiniRing } from '../components/GradeCard';
import { UiIcon } from '../components/icons';
import { TodoCard } from '../components/TodoCard';
import { ActivityCard } from '../components/ActivityCard';
import { NoCourses } from '../components/NoCourses';
import { cardClass, EmptyState, ErrorMessage, FailedLine, PageTitle, Spinner } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useAssignmentGroups, useCourseColors, useVisibleCourses } from '../hooks/useCanvasData';
import { useDashboardFailure, type Failing } from '../hooks/useDashboardFailure';
import { usePhone } from '../hooks/usePhone';
import { upcomingOf } from '../lib/assignmentState';
import { formatDue, getGrade, totalHidden } from '../lib/format';
import { courseLetter, lettersOnly } from '../lib/letterGrades';
import { t } from '../i18n';

// The dashboard: one card per chosen course, two to a row. Each has the course's grade ring (in its color, leading to
// its Grades screen) and name on top, and its next assignments below (each leading to the assignment); a click
// anywhere else on the card leads to the course. On a phone the list has no heading, and a course with nothing due says so
// under its name, in one short card. Kept plain on purpose:
// the full grade card, with the class's statistics, is on each course's Grades screen.

/** How many upcoming assignments a card lists before "+N more". */
const SHOWN = 4;

export function DashboardPage() {
  const { user } = useAuth();
  const phone = usePhone(); // its top bar says where you are, as on every other page
  const courses = useVisibleCourses();

  return (
    <>
      <PageTitle>{phone ? t('Dashboard') : user ? t('Welcome, {name}', { name: user.short_name ?? user.name }) : t('Welcome')}</PageTitle>
      {courses.error ? (
        <ErrorMessage error={courses.error} onRetry={courses.refetch} />
      ) : !courses.data ? (
        <Spinner />
      ) : courses.data.length === 0 ? (
        <NoCourses />
      ) : (
        <Cards courses={courses.data} />
      )}
    </>
  );
}

/** The cards. When everything in them fails for the same reason, that is said once, above them. */
function Cards({ courses }: { courses: Course[] }) {
  const { failing, error, busy, retry } = useDashboardFailure(courses.map((c) => c.id));
  return (
    <>
      {error && (
        <div className="mb-4 md:mb-6">
          <ErrorMessage error={error} onRetry={retry} busy={busy} />
        </div>
      )}
      <TodoCard courses={courses} failing={failing} />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-6">
        {courses.map((c) => (
          <CourseCard key={c.id} course={c} failing={failing} />
        ))}
      </div>
      <ActivityCard courses={courses} failing={failing} />
    </>
  );
}

function CourseCard({ course: c, failing }: { course: Course; failing: Failing }) {
  const token = useAuth().source === 'token';
  const phone = usePhone();
  const colorOf = useCourseColors();
  const groups = useAssignmentGroups(c.id);
  // From the course's assignment groups: the request the Grades screen shares, and one that works in courses whose
  // Assignments tab is hidden.
  const upcoming = useMemo(() => (groups.data ? upcomingOf(groups.data.flatMap((g) => g.assignments ?? [])) : undefined), [groups.data]);
  const score = getGrade(c).score;
  // Grades area: no ring when the teacher hides the course total (an empty ring would read as "no grade yet").
  // Grades area: a letters-only course shows its letter in the ring, no figure.
  const letter = lettersOnly(c) ? courseLetter(c) : undefined;
  const hasGrade = letter === undefined ? score != null : !!letter;
  const ring = totalHidden(c) ? null : <MiniRing score={score} letter={letter} color={colorOf(c.id)} large />;
  const name = c.name ?? c.course_code ?? `Course ${c.id}`;

  // Not said of the last visit's copy while loading fails: something may be due since.
  const nothingDue = upcoming?.length === 0 && !groups.error && failing !== 'all';
  const failed = token && !!groups.error && !failing; // one line, under the last visit's copy
  const quiet = failing === 'all' && !upcoming?.length; // the page says it

  // The whole card is the course's link (its name's link stretched over the card, after:inset-0); the ring, each
  // assignment and "+N more" sit above it (relative z-10) as links of their own, each with its own hover.
  const above = 'relative z-10';
  return (
    <section className={`relative min-w-0 p-4 transition-colors hover:tint ${cardClass}`}>
      <div className="flex items-center gap-3">
        {hasGrade ? (
          <Link
            to={`/courses/${c.id}/grades`}
            aria-label={t('Grades for {name}', { name })}
            className={`${above} -m-1 grid h-12 w-12 shrink-0 place-items-center rounded-lg hover:bg-fill-strong`}
          >
            {ring}
          </Link>
        ) : (
          ring
        )}
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-semibold">
            <Link to={`/courses/${c.id}`} title={name} className="block truncate after:absolute after:inset-0 after:rounded-xl">
              {name}
            </Link>
          </h2>
          {phone && nothingDue && <EmptyState>{t('Nothing due soon.')}</EmptyState>}
        </div>
        <UiIcon name="chevronRight" className="-mx-1 h-4 w-4 shrink-0 text-faint md:hidden" />
      </div>

      {!(phone && nothingDue) && !quiet && (
        <h3 className="mb-1.5 mt-4 text-xs font-semibold uppercase tracking-wide text-muted max-md:sr-only">{t('Upcoming assignments')}</h3>
      )}
      {quiet ? null : groups.error && !failing && !token ? (
        // The extension's message says what to do about it (open the page in Canvas, sync).
        <div className={`${above} max-md:mt-3`}>
          <ErrorMessage error={groups.error} onRetry={groups.refetch} />
        </div>
      ) : !upcoming ? (
        !failed && (
          <div className="max-md:mt-3">
            <Spinner />
          </div>
        )
      ) : upcoming.length === 0 ? (
        nothingDue && !phone && <EmptyState>{t('Nothing due soon.')}</EmptyState>
      ) : (
        <ul className="-mx-2 -mb-2 space-y-0.5 max-md:mt-2">
          {upcoming.slice(0, SHOWN).map((a) => (
            <li key={a.id}>
              <Link
                to={`/courses/${c.id}/assignments/${a.id}`}
                // A tablet's two narrow cards to a row: the date under the name, or it leaves the name no room.
                className={`${above} flex items-baseline justify-between gap-3 md:max-lg:flex-col md:max-lg:items-stretch md:max-lg:gap-0.5 rounded-md px-2 py-2 text-sm hover:bg-fill-strong`}
              >
                <span className="min-w-0 truncate font-medium">{a.name}</span>
                <span className="shrink-0 text-xs text-muted">{formatDue(a.due_at)}</span>
              </Link>
            </li>
          ))}
          {upcoming.length > SHOWN && (
            <li>
              <Link
                to={`/courses/${c.id}/assignments`}
                className={`${above} inline-block rounded-md px-2 py-1.5 text-sm text-accent-600 hover:bg-fill-strong dark:text-accent-400`}
              >
                {t('+{n} more', { n: upcoming.length - SHOWN })}
              </Link>
            </li>
          )}
        </ul>
      )}
      {failed && (
        <FailedLine error={groups.error} onRetry={groups.refetch} className={upcoming?.length ? 'mt-3' : 'max-md:mt-1'} linkClassName={above}>
          {t('Couldn’t load its assignments.')}
        </FailedLine>
      )}
    </section>
  );
}
