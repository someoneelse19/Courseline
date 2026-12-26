import { Link } from 'react-router-dom';
import { BarTitle } from '../context/BarContext';
import { t } from '../i18n';
import { barTitleClass, tapAreaClass } from './ui';

/** A course's name and grade on a phone, in the top bar. The name is cut when it is long, never the grade, which links to `to` (the Grades tab). */
export function CourseTitle({ name, grade, to }: { name: string; grade?: string; to?: string }) {
  const text = grade !== undefined && (
    <>
      <span className="sr-only">{t('Current grade: {grade}', { grade })}</span>
      <span aria-hidden>{grade}</span>
    </>
  );
  return (
    <BarTitle>
      <h1 title={name} className={`font-bold ${barTitleClass}`}>{name}</h1>
      {text && (
        <p className="ml-auto shrink-0 text-sm font-medium tabular-nums text-muted">
          {to ? <Link to={to} className={tapAreaClass}>{text}</Link> : text}
        </p>
      )}
    </BarTitle>
  );
}
