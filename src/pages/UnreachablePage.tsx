import { CanvasApiError } from '../api/client';
import { LogoutButton } from '../components/LogoutButton';
import { buttonClass, cardClass, ErrorMessage } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { t } from '../i18n';

const hostOf = (url: string) => {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
};

/**
 * The app was opened with a saved token and Canvas could not be asked about it (no connection, a server error, the rate
 * limit): the student is still signed in, and StartPage tries again. The address stays, so they land where they were going.
 */
export function UnreachablePage({ onOtherToken }: { onOtherToken: () => void }) {
  const { startError, checking, retry, baseUrl } = useAuth();
  const offline = startError instanceof CanvasApiError && startError.kind === 'network' && startError.reach !== 'connected';
  const ours = startError instanceof CanvasApiError && startError.reach === 'connected';
  return (
    <div className="flex min-h-dvh items-center justify-center p-4">
      <main className={`w-full max-w-md space-y-4 p-6 ${cardClass}`}>
        <h1 className="text-2xl font-bold">Courseline</h1>
        <p className="text-sm">
          {ours ? t('You are still signed in. Courseline just cannot get your courses right now.') : offline ? t('You are still signed in. Only Canvas could not be reached.') : t('You are still signed in. Canvas just did not answer as it should.')}
        </p>
        {startError && (
          <ErrorMessage
            action
            error={offline ? new Error(t('Check your connection. When it comes back, Courseline tries again by itself.')) : startError}
            onRetry={retry}
            busy={checking}
          />
        )}
        {baseUrl && (
          <p className="text-xs text-muted [overflow-wrap:anywhere]">
            {t('Your Canvas address')}: {hostOf(baseUrl)}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onOtherToken}
            className={buttonClass('secondary')}
          >
            {t('Sign in with another token')}
          </button>
          <LogoutButton className={buttonClass('secondary')} />
        </div>
      </main>
    </div>
  );
}
