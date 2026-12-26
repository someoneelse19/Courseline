import type { MouseEvent, Ref } from 'react';
import { Link } from 'react-router-dom';
import type { UiIconName } from './icons';
import { UiIcon } from './icons';
import { buttonClass } from './ui';

/**
 * The button that adds something ("New discussion", "New page", "Upload files"): blue as a page's one main action, gray
 * with `inCard` in a card's title row. On a phone, a round button with only its icon (the words stay for a screen reader);
 * with `inNarrowList` (Messages) also on an upright tablet, where the words would cover the list's title.
 * `menu`: it opens a menu of what can be added (Menu.tsx), and whether that is open. `buttonRef`: to give it the focus back.
 */
export function AddButton({ label, inCard, inNarrowList, icon = 'plus', to, onClick, disabled, menu, buttonRef }: { label: string; inCard?: boolean; inNarrowList?: boolean; icon?: UiIconName; to?: string; onClick?: (e: MouseEvent<HTMLButtonElement>) => void; disabled?: boolean; menu?: boolean; buttonRef?: Ref<HTMLButtonElement> }) {
  const className = `${inCard ? `${buttonClass('secondary', 'sm')} -my-1` : buttonClass('primary')} max-md:h-9 max-md:w-9 max-md:rounded-full max-md:p-0 ${inNarrowList ? 'panes:max-roomy:h-9 panes:max-roomy:w-9 panes:max-roomy:rounded-full panes:max-roomy:p-0' : ''}`;
  const face = (
    <>
      <UiIcon name={icon} className={`h-5 w-5 ${inNarrowList ? 'md:max-panes:hidden roomy:hidden' : 'md:hidden'}`} />
      <span className={`max-md:sr-only ${inNarrowList ? 'panes:max-roomy:sr-only' : ''}`}>{label}</span>
    </>
  );
  return to ? (
    <Link to={to} title={label} className={className}>
      {face}
    </Link>
  ) : (
    <button ref={buttonRef} type="button" onClick={onClick} disabled={disabled} title={label} aria-haspopup={menu === undefined ? undefined : 'menu'} aria-expanded={menu} className={className}>
      {face}
    </button>
  );
}

/**
 * On a phone, what changes a list comes after it, in words: nothing small stands alone over the first card. Several stand
 * side by side in `endButtonsClass`.
 */
export function EndButton({ label, icon = 'plus', onClick, buttonRef }: { label: string; icon?: UiIconName; onClick: () => void; buttonRef?: Ref<HTMLButtonElement> }) {
  return (
    <button ref={buttonRef} type="button" onClick={onClick} className={`min-h-11 ${buttonClass('ghost')}`}>
      <UiIcon name={icon} className="h-4 w-4" />
      {label}
    </button>
  );
}
export const endButtonsClass = '-mx-2.5 mt-4 flex flex-wrap justify-center';
