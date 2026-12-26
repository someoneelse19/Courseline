import { BarTitle } from '../context/BarContext';
import { t } from '../i18n';
import { barTitleClass } from './ui';

/** A course's name and grade on a phone, in the top bar. The name is cut when it is long, never the grade. */
export function CourseTitle({ name, grade }: { name: string; grade?: string }) {
  return (
    <BarTitle>
      <h1 title={name} className={`font-bold ${barTitleClass}`}>{name}</h1>
      {grade !== undefined && (
        <p className="ml-auto shrink-0 text-sm font-medium tabular-nums text-muted">
          <span className="sr-only">{t('Current grade: {grade}', { grade })}</span>
          <span aria-hidden>{grade}</span>
        </p>
      )}
    </BarTitle>
  );
}
