import { useState } from 'react';
import { CanvasApiError } from '../api/client';
import { LogoutButton } from '../components/LogoutButton';
import { buttonClass, cardClass, ErrorMessage } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useAutoRetry } from '../hooks/useAutoRetry';
import { t } from '../i18n';
import { LoginPage } from './LoginPage';

const hostOf = (url: string) => {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
};

/**
 * The app was opened with a saved token and Canvas could not be asked about it (no connection, a server error, the rate
 * limit): the student is still signed in, and this tries again. The address stays, so they land where they were going.
 */
export function UnreachablePage() {
  const { startError, checking, retry, stopRetry, baseUrl } = useAuth();
  const [form, setForm] = useState(false);
  // Not while a new token is being typed: the form would go from under it.
  useAutoRetry({ error: startError, trying: checking, paused: form, retry });

  if (form) return <LoginPage onBack={() => setForm(false)} />;

  const offline = startError instanceof CanvasApiError && startError.kind === 'network';
  return (
    <div className="flex min-h-dvh items-center justify-center p-4">
      <main className={`w-full max-w-md space-y-4 p-6 ${cardClass}`}>
        <h1 className="text-2xl font-bold">Courseline</h1>
        <p className="text-sm">
          {offline ? t('You are still signed in. Only Canvas could not be reached.') : t('You are still signed in. Canvas just did not answer as it should.')}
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
            onClick={() => {
              stopRetry();
              setForm(true);
            }}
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
