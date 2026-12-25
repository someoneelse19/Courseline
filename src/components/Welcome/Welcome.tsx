import { lazy, Suspense, useEffect, useRef, useState, type RefObject } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { usePhone } from '../../hooks/usePhone';
import { t, LANGUAGES } from '../../i18n';
import { closeWelcome, openWelcome, useWelcome } from '../../lib/welcome';
import { UiIcon } from '../icons';
import { Overlay, OverlayPanel } from '../Overlay';
import { Select } from '../Select';
import { buttonClass } from '../ui';
import { Tour } from './Tour';

// The first run (lib/welcome.ts), over whatever screen is open: "show me around" (Tour) or "I know my way around"
// (Setup: import a settings file, or pick courses, their icons and colors, and the look). Token mode only: in extension
// mode the sign-in already walks through its own setup. Either way Settings → General opens it again.

// Made of the Settings cards, so it loads with them, not with the app.
const Setup = lazy(() => import('./Setup').then((m) => ({ default: m.Setup })));

export function Welcome({ onMenu, menuButton }: { onMenu: (open: boolean) => void; menuButton: RefObject<HTMLButtonElement | null> }) {
  const { source } = useAuth();
  const step = useWelcome();
  if (source !== 'token' || !step) return null;
  return (
    <>
      <FocusAfter menuButton={menuButton} />
      {step === 'choose' && <Choice />}
      {step === 'tour' && <Tour onMenu={onMenu} />}
      {step !== 'choose' && step !== 'tour' && (
        <Suspense fallback={null}>
          <Setup step={step} />
        </Suspense>
      )}
    </>
  );
}

/**
 * There from the first step to the last, whichever they are: each dialog only knows the one before it, which is gone by
 * then. Gives the focus back to what opened the first one (a button in Settings); when it opened by itself, to where the
 * screen starts: the first item of the sidebar, or on a phone the menu button.
 */
function FocusAfter({ menuButton }: { menuButton: RefObject<HTMLButtonElement | null> }) {
  const [before] = useState(() => document.activeElement as HTMLElement | null);
  const phone = usePhone();
  const start = useRef<() => HTMLElement | null>(() => null);
  start.current = () => (phone ? menuButton.current : document.querySelector<HTMLElement>('[data-tour="dashboard"]'));
  useEffect(
    () => () => {
      if (document.activeElement && document.activeElement !== document.body) return;
      const to = before?.isConnected && before !== document.body ? before : start.current();
      to?.focus({ preventScroll: true });
    },
    [before],
  );
  return null;
}

function Choice() {
  const { user } = useAuth();
  const { language, setLanguage } = useLanguage();
  const name = user?.short_name ?? user?.name;
  const option = (icon: 'search' | 'check', title: string, detail: string, onClick: () => void) => (
    <button type="button" onClick={onClick} className="flex w-full items-center gap-3 rounded-lg bg-fill p-4 text-left transition-colors hover:bg-fill-strong">
      <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-accent-600 text-white">
        <UiIcon name={icon} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">{title}</span>
        <span className="block text-sm text-muted">{detail}</span>
      </span>
      <UiIcon name="chevronRight" className="h-4 w-4 shrink-0 text-faint" />
    </button>
  );
  return (
    <Overlay onClose={closeWelcome} label={t('Welcome to Courseline')}>
      <div className="mx-auto max-w-lg">
        <OverlayPanel title={t('Welcome to Courseline')} onClose={closeWelcome} bodyClassName="space-y-3 p-5">
          <p className="text-lg font-semibold">{name ? t('Hi, {name}. How do you want to start?', { name }) : t('How do you want to start?')}</p>
          {option('search', t('Show me around'), t('A short tour of the screens, then your courses.'), () => openWelcome('tour'))}
          {option('check', t('I know my way around'), t('Import your settings, or set up the essentials.'), () => openWelcome('import'))}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <Select label={t('Language')} value={language} onChange={setLanguage} options={LANGUAGES.map((l) => ({ value: l.code, label: l.label }))} />
            <button type="button" onClick={closeWelcome} className={buttonClass('ghost')}>
              {t('Skip for now')}
            </button>
          </div>
        </OverlayPanel>
      </div>
    </Overlay>
  );
}
