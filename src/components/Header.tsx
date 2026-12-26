import { useEffect, useRef, useState, type RefObject } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useBar } from '../context/BarContext';
import { usePhone } from '../hooks/usePhone';
import { placeName } from '../lib/trail';
import { t } from '../i18n';
import { UiIcon } from './icons';
import { LogoutButton } from './LogoutButton';
import { buttonClass, iconButtonClass } from './ui';
import { ViewportReadout } from './ViewportReadout';

/**
 * What the bar of a phone says while the page has no title in it: the part of the app it is in (a page still loading, a
 * group or a community, whose own name is in the page). Messages and the calendar have their titles right under the bar.
 */
function barName(pathname: string): string {
  const area = pathname.split('/')[1];
  const name = area && area !== 'messages' && area !== 'calendar' ? placeName(`/${area}`, pathname) : null;
  return !name || name === t('Back') ? 'Courseline' : name;
}

export function Header({ menuOpen, menuButton, onMenu }: { menuOpen: boolean; menuButton: RefObject<HTMLButtonElement>; onMenu: () => void }) {
  const { user } = useAuth();
  const bar = useBar();
  const phone = usePhone();
  const { pathname } = useLocation();
  const [readout, setReadout] = useState(false);
  const taps = useRef<number[]>([]);
  const title = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = title.current!;
    const tap = () => {
      const now = Date.now();
      taps.current = [...taps.current.filter((at) => now - at < 3000), now];
      if (taps.current.length < 5) return;
      taps.current = [];
      setReadout((r) => !r);
    };
    // Not `onClick`: React hands a tap on the page's title to the page that drew it, not to the bar it stands in.
    el.addEventListener('click', tap);
    return () => el.removeEventListener('click', tap);
  }, []);

  return (
    // Sticky and opaque although nothing scrolls behind it: a web app on an iPhone's home screen blurs the top of the page
    // unless a sticky or fixed element with a solid background, as wide as the screen, is there (docs/subsystems/styling.md).
    <header className="sticky top-0 z-40 flex min-h-14 shrink-0 items-center gap-3 border-b border-edge bg-surface pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pt-[env(safe-area-inset-top)] max-md:min-h-[calc(3rem+env(safe-area-inset-top))]">
      <button ref={menuButton} type="button" onClick={onMenu} className={`md:hidden ${iconButtonClass()}`} aria-label={t('Toggle menu')} aria-expanded={menuOpen}>
        <UiIcon name="menu" className="h-5 w-5" />
      </button>
      {/* On a phone, the page's title (context/BarContext.tsx). Five taps on it: what the phone says about the keyboard
          (ViewportReadout.tsx). */}
      <div ref={title} className="flex min-w-0 flex-1 items-baseline gap-3">
        {!bar?.titled && <span className="truncate text-lg font-bold">{phone ? barName(pathname) : 'Courseline'}</span>}
        <div ref={bar?.setTitle} className="contents" />
      </div>
      {readout && <ViewportReadout />}
      <div ref={bar?.setAction} className="flex shrink-0 items-center gap-2 empty:hidden" />
      <span className="hidden text-sm text-muted sm:inline">{user?.short_name ?? user?.name}</span>
      {/* On a phone, only its icon. */}
      <LogoutButton className={`${buttonClass('secondary', 'sm')} max-md:h-8 max-md:w-8 max-md:bg-transparent max-md:p-0 max-md:text-muted`}>
        <UiIcon name="logOut" className="h-5 w-5 md:hidden" />
        <span className="max-md:sr-only">{t('Log out')}</span>
      </LogoutButton>
    </header>
  );
}
