import { Link } from 'react-router-dom';
import type { UiIconName } from './icons';
import { UiIcon } from './icons';
import { buttonClass } from './ui';

/**
 * The button that adds something ("New discussion", "New page", "Upload files"): blue as a page's one main action, gray
 * with `inCard` in a card's title row. On a phone, a round button with only its icon (the words stay for a screen reader).
 */
export function AddButton({ label, inCard, icon = 'plus', to, onClick, disabled }: { label: string; inCard?: boolean; icon?: UiIconName; to?: string; onClick?: () => void; disabled?: boolean }) {
  const className = `${inCard ? `${buttonClass('secondary', 'sm')} -my-1` : buttonClass('primary')} max-md:h-9 max-md:w-9 max-md:rounded-full max-md:p-0`;
  const face = (
    <>
      <UiIcon name={icon} className="h-5 w-5 md:hidden" />
      <span className="max-md:sr-only">{label}</span>
    </>
  );
  return to ? (
    <Link to={to} title={label} className={className}>
      {face}
    </Link>
  ) : (
    <button type="button" onClick={onClick} disabled={disabled} title={label} className={className}>
      {face}
    </button>
  );
}
