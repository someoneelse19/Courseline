import { useAuth } from '../context/AuthContext';
import { t } from '../i18n';
import { UiIcon } from './icons';
import { buttonClass, iconButtonClass } from './ui';

export function Header({ onMenu }: { onMenu: () => void }) {
  const { user, logout } = useAuth();

  return (
    <header className="flex h-14 shrink-0 items-center gap-3 border-b border-edge bg-surface px-4">
      <button onClick={onMenu} className={`md:hidden ${iconButtonClass()}`} aria-label={t('Toggle menu')}>
        <UiIcon name="menu" className="h-5 w-5" />
      </button>
      <span className="text-lg font-bold">Courseline</span>
      <div className="flex-1" />
      <span className="hidden text-sm text-muted sm:inline">{user?.short_name ?? user?.name}</span>
      <button onClick={logout} className={buttonClass('secondary', 'sm')}>
        {t('Log out')}
      </button>
    </header>
  );
}
