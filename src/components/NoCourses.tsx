import { Link } from 'react-router-dom';
import { t } from '../i18n';
import { EmptyCard, linkClass } from './ui';

/** What a screen shows when no course is chosen: a link to the card where they are, by its own name. */
export function NoCourses() {
  return (
    <EmptyCard>
      {t('No courses to show.')} <Link to="/settings?tab=courses" className={linkClass}>{t('Choose your courses')}</Link>
    </EmptyCard>
  );
}
