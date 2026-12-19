import { useEffect, useState } from 'react';
import { CanvasConnection } from '../../components/CanvasConnection';
import { CapturedDataBrowser } from '../../components/CapturedDataBrowser';
import { MicrosoftTest } from '../../components/MicrosoftTest';
import { TokenForm } from '../../components/TokenForm';
import { microsoftConfigured } from '../../lib/microsoft';
import { useAuth } from '../../context/AuthContext';
import { usePull } from '../../context/PullContext';
import { API_ONLY } from '../../edition';
import { useExtensionSetup } from '../../extension/useExtensionSetup';
import { useSearchParams } from 'react-router-dom';
import { buttonClass, Card, fieldClass } from '../../components/ui';
import { t } from '../../i18n';
import { LogoutButton } from '../../components/LogoutButton';
import { TokenExpirySetting } from '../../components/TokenExpiry';

// Settings → Account, first: how Courseline gets the Canvas data (the sign-in, and the extension's tools).

// How Courseline gets your Canvas data, and everything to set it up: the extension, the Canvas address, a sync, and
// the alternative of an access token.
function PullAPage() {
  const { pullAddress, running } = usePull();
  const [address, setAddress] = useState('');
  const [error, setError] = useState<string | null>(null);

  return (
    <Card title={t('Pull a page')}>
      <p className="-mt-1 mb-3 text-sm text-muted">
        {t('Paste any page from your Canvas (or a path like /courses/12/announcements). It loads in a background tab and what it brings in is saved.')}
      </p>
      <form
        className="flex gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          setError(await pullAddress(address));
        }}
      >
        <input
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          placeholder="https://yourschool.instructure.com/courses/12/announcements"
          aria-label={t('Canvas page address')}
          className={`min-w-0 flex-1 px-3 py-2 ${fieldClass}`}
        />
        <button
          disabled={running || !address.trim()}
          className={buttonClass()}
        >
          {t('Pull')}
        </button>
      </form>
      {error && <p role="alert" className="mt-2 text-xs text-red-700 dark:text-red-300">{error}</p>}
    </Card>
  );
}

export function ConnectionCards() {
  const { source, baseUrl, enableExtension } = useAuth();
  const setup = useExtensionSetup();
  const { requestSync } = usePull();
  const [params, setParams] = useSearchParams();
  const usingExtension = source === 'extension';

  // The extension's "Sync in Courseline" button lands here with ?sync=1: show the plan to confirm.
  useEffect(() => {
    if (params.get('sync') !== '1') return;
    requestSync();
    const next = new URLSearchParams(params);
    next.delete('sync');
    setParams(next, { replace: true });
  }, [params, requestSync, setParams]);

  return (
    <>
      <Card title={t('How Courseline gets your data')}>
        <p className="text-sm">
          {usingExtension
            ? t('Right now: the Courseline browser extension. No access token is stored.')
            : t('Right now: an access token for {host}.', { host: baseUrl ?? '—' })}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {!usingExtension && setup.installed && (
            <button
              type="button"
              onClick={enableExtension}
              className={buttonClass()}
            >
              {t('Use the extension instead')}
            </button>
          )}
          <LogoutButton className={buttonClass()} />
        </div>
        {!usingExtension && <TokenExpirySetting />}
      </Card>

      {microsoftConfigured && <MicrosoftTest />}

      {/* The extension's own setup and tools: only while the data comes from it. With a token they do nothing; "Use
          the extension instead" above leads to its sign-in, which sets it up. */}
      {!API_ONLY && usingExtension && (
        <Card title={t('Browser extension')}>
          <CanvasConnection variant="settings" />
        </Card>
      )}

      {usingExtension && <PullAPage />}

      {usingExtension && setup.snapshot && (
        <Card title={t('Everything captured')}>
          <p className="-mt-1 mb-3 text-sm text-muted">
            {t('Every response Canvas’s own pages loaded, saved on this computer. Courseline shows some of it; the rest is kept so nothing is lost.')}
          </p>
          <CapturedDataBrowser snapshot={setup.snapshot} />
        </Card>
      )}

      {usingExtension && (
        <Card title={t('Use an access token instead')}>
          <p className="-mt-1 mb-3 text-sm text-muted">
            {t('A token gives full access, including opening files and submitting work, which the extension cannot do.')}
          </p>
          <TokenForm />
        </Card>
      )}
    </>
  );
}
