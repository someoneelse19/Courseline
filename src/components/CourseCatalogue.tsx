// Courses → Browse the course catalogue (token mode, only where the school's catalogue lists courses): the courses
// teachers listed for anyone at the school, found by name. Joining happens in Canvas (its own page asks first): a
// course with a sign-up code goes to Canvas's sign-up page, any other to the course in Canvas. A course the student is
// already in opens in Courseline.

import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { CatalogueCourse } from '../api/types';
import { useAuth } from '../context/AuthContext';
import { useCourseCatalogue } from '../hooks/useCanvasData';
import { useSettled } from '../hooks/useSettled';
import { formatDay } from '../lib/format';
import { t } from '../i18n';
import { Card, EmptyState, ErrorMessage, ExternalLabel, fieldClass, linkClass, rowsClass, Spinner } from './ui';

/** "Sep 1, 2026 – Jan 31, 2027", "From Sep 1, 2026", or nothing. */
function datesText(c: CatalogueCourse): string {
  if (c.start_at && c.conclude_at) return `${formatDay(c.start_at)} – ${formatDay(c.conclude_at)}`;
  if (c.start_at) return t('From {date}', { date: formatDay(c.start_at) });
  if (c.conclude_at) return t('Until {date}', { date: formatDay(c.conclude_at) });
  return '';
}

/** Where a course the student is not in is opened in Canvas: its sign-up page when it has a code, else the course. */
export function catalogueLink(baseUrl: string, c: CatalogueCourse): { href: string; join: boolean } {
  if (c.self_enrollment_code) return { href: `${baseUrl}/enroll/${encodeURIComponent(c.self_enrollment_code)}`, join: true };
  return { href: `${baseUrl}/courses/${c.id}`, join: !!(c.open_enrollment || c.self_enrollment) };
}

function CatalogueRow({ course, mine }: { course: CatalogueCourse; mine: boolean }) {
  const { baseUrl } = useAuth();
  const link = baseUrl ? catalogueLink(baseUrl, course) : null;
  const details = [course.course_code, datesText(course)].filter(Boolean).join(' · ');
  return (
    <li className="flex flex-wrap items-start gap-3 py-2.5 text-sm">
      <span className="min-w-0 flex-1">
        <span className="font-medium">{course.name}</span>
        {details && <span className="block text-xs text-muted">{details}</span>}
        {course.public_description && <span className="mt-1 line-clamp-3 block whitespace-pre-line text-xs">{course.public_description}</span>}
      </span>
      {mine ? (
        <Link to={`/courses/${course.id}`} className={`text-xs ${linkClass}`}>
          {t('Open')}
        </Link>
      ) : (
        link && (
          <a href={link.href} target="_blank" rel="noreferrer" className={`text-xs ${linkClass}`}>
            <ExternalLabel>{link.join ? t('Join in Canvas') : t('Open in Canvas')}</ExternalLabel>
          </a>
        )
      )}
    </li>
  );
}

export function CourseCatalogue({ enrolled }: { enrolled: ReadonlySet<number> }) {
  const [query, setQuery] = useState('');
  const search = useSettled(query.trim(), 400);
  const found = useCourseCatalogue(search);
  return (
    <Card title={t('Course catalogue')}>
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={t('Search the catalogue')}
        aria-label={t('Search the catalogue')}
        className={`mb-2 w-full px-3 py-1.5 sm:max-w-xs ${fieldClass}`}
      />
      {found.error ? (
        <ErrorMessage error={found.error} onRetry={found.refetch} />
      ) : !found.data ? (
        <Spinner />
      ) : found.data.courses.length === 0 ? (
        <EmptyState>{search ? t('Nothing matches.') : t('The catalogue has no courses.')}</EmptyState>
      ) : (
        <>
          <ul className={rowsClass(2.5)}>
            {found.data.courses.map((c) => (
              <CatalogueRow key={c.id} course={c} mine={enrolled.has(c.id)} />
            ))}
          </ul>
          {found.data.more && <p className="mt-2 text-xs text-muted">{t('Showing the first {n}. Search by name to find the others.', { n: found.data.courses.length })}</p>}
        </>
      )}
    </Card>
  );
}
