import { Link } from 'react-router-dom';
import { UiIcon } from '../../components/icons';
import { iconButtonClass } from '../../components/ui';
import { useBack } from '../../context/TrailContext';
import { t } from '../../i18n';

/** A conversation, or a new message: what the list opens beside itself, or in its place. */
const besideList = (path: string) => path.startsWith('/messages/');

/**
 * The way back at the start of a conversation's header, or New message's, where the list is not beside it. To the screen
 * it was opened from; to the list when that was another conversation (opened one after the other beside the list, before
 * the tablet was turned).
 */
export function BackArrow() {
  const back = useBack('/messages', besideList);
  const label = back.label ?? t('Back to conversations');
  return (
    <Link to={back.to} onClick={back.onClick} className={`-ml-2 panes:hidden ${iconButtonClass()}`} aria-label={label} title={label}>
      <UiIcon name="chevronLeft" className="h-5 w-5" />
    </Link>
  );
}
