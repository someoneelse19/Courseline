import { Link } from 'react-router-dom';
import { UiIcon, type UiIconName } from '../../components/icons';
import { cardClass } from '../../components/ui';
import { t } from '../../i18n';
import { UnreadDot } from './GradeFilter';

/** The Grades tab's screens on a phone, besides its first one (the grade card and the links to these): `?view=`. */
const VIEWS = ['status', 'trend', 'assignments'] as const;
export type GradesView = (typeof VIEWS)[number];
export const gradesView = (view: string | null): GradesView | null => VIEWS.find((v) => v === view) ?? null;

/** Under the grade card on a phone: the way to the rest of the tab. `unread`: an assignment has feedback not looked at. */
export function GradeLinks({ unread }: { unread: boolean }) {
  const links: { view: GradesView; label: string; icon: UiIconName }[] = [
    { view: 'status', label: t('Work status'), icon: 'checklist' },
    { view: 'trend', label: t('Grade over time'), icon: 'grades' },
    { view: 'assignments', label: t('Assignments'), icon: 'assignment' },
  ];
  return (
    <ul className={`divide-y divide-separator overflow-hidden ${cardClass}`}>
      {links.map((l) => (
        <li key={l.view}>
          <Link to={`?view=${l.view}`} className="flex items-center gap-3 px-4 py-3 active:bg-fill">
            <UiIcon name={l.icon} className="h-5 w-5 shrink-0 text-accent-600 dark:text-accent-400" />
            <span className="min-w-0 flex-1 font-medium">{l.label}</span>
            {l.view === 'assignments' && unread && <UnreadDot />}
            <UiIcon name="chevronRight" className="h-4 w-4 shrink-0 text-faint" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
