import { Link } from 'react-router-dom';
import { t } from '../i18n';
import { UiIcon } from './icons';
import { buttonClass } from './ui';

/** The Message button of someone in a list (a course's or a group's People): a round icon on a phone. */
export function MessagePersonLink({ courseId, person }: { courseId: number; person: { id: number | string; name: string } }) {
  const label = t('Message {name}', { name: person.name });
  return (
    <Link
      to={`/messages/new?context_id=course_${courseId}&user_id=${person.id}`}
      aria-label={label}
      title={label}
      className={`${buttonClass('secondary', 'xs')} max-sm:h-8 max-sm:w-8 max-sm:rounded-full max-sm:p-0`}
    >
      <UiIcon name="discussion" className="h-4 w-4 sm:hidden" />
      <span className="max-sm:sr-only">{t('Message')}</span>
    </Link>
  );
}
