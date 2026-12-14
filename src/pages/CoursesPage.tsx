import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { CourseState, OtherCourse } from '../api/types';
import { CourseCard } from '../components/CourseCard';
import { buttonClass, Card, EmptyState, ErrorMessage, PageTitle, Spinner } from '../components/ui';
import { useApi, useAuth } from '../context/AuthContext';
import { useQueryStore } from '../context/DataContext';
import { useOtherCourses, useVisibleCourses } from '../hooks/useCanvasData';
import { t } from '../i18n';

// The course list (the student's selection, from Settings), and on demand their past and future courses. A future
// course the student is invited to can be accepted or declined here (declining asks first).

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

function OtherCourses({ state, title }: { state: CourseState; title: string }) {
  const query = useOtherCourses(state, true);
  const store = useQueryStore();
  const api = useApi();
  const { baseUrl } = useAuth();
  // An accepted course joins the course list: reload it (same key and fetcher as useCourses).
  const answered = () => {
    query.refetch();
    store.load('courses', api.getCourses, true);
  };
  return (
    <Card title={title}>
      {query.error ? (
        <ErrorMessage error={query.error} onRetry={query.refetch} />
      ) : !query.data ? (
        <Spinner />
      ) : query.data.length === 0 ? (
        <EmptyState>{state === 'completed' ? t('No past courses.') : t('No future courses.')}</EmptyState>
      ) : (
        <ul className="divide-y divide-separator">
          {query.data.map((c) => (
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
  const [past, setPast] = useState(false);
  const [future, setFuture] = useState(false);

  // TODO: group by term (course.term.name), add search, favorites (/users/self/favorites/courses)
  return (
    <>
      <PageTitle>{t('Courses')}</PageTitle>
      {error ? (
        <ErrorMessage error={error} onRetry={refetch} />
      ) : !data ? (
        <Spinner />
      ) : data.length === 0 ? (
        <EmptyState>
          {t('No courses to show.')} <Link to="/settings?tab=courses" className="underline">{t('Choose courses')}</Link>
        </EmptyState>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {data.map((c) => (
            <CourseCard key={c.id} course={c} />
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
          </div>
          {future && <OtherCourses state="invited_or_pending" title={t('Future courses and invitations')} />}
          {past && <OtherCourses state="completed" title={t('Past courses')} />}
        </div>
      )}
    </>
  );
}
