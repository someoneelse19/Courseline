import { useRef, useState, type RefObject } from 'react';
import { useAuth } from '../context/AuthContext';
import { t } from '../i18n';
import { UiIcon } from './icons';
import { LogoutButton } from './LogoutButton';
import { buttonClass, iconButtonClass } from './ui';
import { ViewportReadout } from './ViewportReadout';

export function Header({ menuOpen, menuButton, onMenu }: { menuOpen: boolean; menuButton: RefObject<HTMLButtonElement>; onMenu: () => void }) {
  const { user } = useAuth();
  const [readout, setReadout] = useState(false);
  const taps = useRef<number[]>([]);
  const tap = () => {
    const now = Date.now();
    taps.current = [...taps.current.filter((at) => now - at < 3000), now];
    if (taps.current.length < 5) return;
    taps.current = [];
    setReadout((r) => !r);
  };

  return (
    // Sticky and opaque although nothing scrolls behind it: a web app on an iPhone's home screen blurs the top of the page
    // unless a sticky or fixed element with a solid background, as wide as the screen, is there (docs/subsystems/styling.md).
    <header className="sticky top-0 z-40 flex min-h-14 shrink-0 items-center gap-3 border-b border-edge bg-surface pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pt-[env(safe-area-inset-top)] max-md:min-h-[calc(3rem+env(safe-area-inset-top))]">
      <button ref={menuButton} type="button" onClick={onMenu} className={`md:hidden ${iconButtonClass()}`} aria-label={t('Toggle menu')} aria-expanded={menuOpen}>
        <UiIcon name="menu" className="h-5 w-5" />
      </button>
      {/* Five taps: what the phone says about the keyboard (ViewportReadout.tsx). */}
      <span className="text-lg font-bold" onClick={tap}>
        Courseline
      </span>
      {readout && <ViewportReadout />}
      <div className="flex-1" />
      <span className="hidden text-sm text-muted sm:inline">{user?.short_name ?? user?.name}</span>
      {/* On a phone, only its icon. */}
      <LogoutButton className={`${buttonClass('secondary', 'sm')} max-md:h-8 max-md:w-8 max-md:bg-transparent max-md:p-0 max-md:text-muted`}>
        <UiIcon name="logOut" className="h-5 w-5 md:hidden" />
        <span className="max-md:sr-only">{t('Log out')}</span>
      </LogoutButton>
    </header>
  );
}
