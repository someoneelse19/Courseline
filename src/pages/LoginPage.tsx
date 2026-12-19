import { CanvasConnection } from '../components/CanvasConnection';
import { TokenForm } from '../components/TokenForm';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { API_ONLY } from '../edition';
import { extensionInstalled } from '../extension/bridge';
import { t } from '../i18n';
import { Disclosure } from '../components/icons';
import { cardClass } from '../components/ui';

export function LoginPage() {
  const { error } = useAuth();
  const installed = extensionInstalled();

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className={`w-full max-w-md space-y-4 p-6 ${cardClass}`}>
        <h1 className="text-2xl font-bold">Courseline</h1>

        {error && (
          <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">
            {error}
          </p>
        )}

        {API_ONLY ? (
          <TokenForm />
        ) : installed ? (
          <>
            <CanvasConnection variant="login" />
            <details className="group rounded-lg bg-fill p-3">
              <summary className="flex cursor-pointer list-none items-center gap-1.5 text-sm font-medium [&::-webkit-details-marker]:hidden">
                <Disclosure />
                {t('Sign in with an access token instead')}
              </summary>
              <div className="mt-3">
                <TokenForm />
              </div>
            </details>
          </>
        ) : (
          <>
            <TokenForm />
            <details className="group rounded-lg bg-fill p-3">
              <summary className="flex cursor-pointer list-none items-center gap-1.5 text-sm font-medium [&::-webkit-details-marker]:hidden">
                <Disclosure />
                {t('No access token? Use the browser extension')}
              </summary>
              <div className="mt-3">
                <CanvasConnection variant="login" />
              </div>
            </details>
          </>
        )}

        <p className="text-center text-xs">
          <Link to="/privacy" className="text-muted underline hover:text-label">
            {t('Privacy')}
          </Link>
        </p>
      </div>
    </div>
  );
}
