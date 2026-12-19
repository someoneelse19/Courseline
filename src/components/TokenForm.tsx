import { useState, type FormEvent } from 'react';
import { useAuth } from '../context/AuthContext';
import { t } from '../i18n';
import { proxyTargetMismatch } from '../lib/devProxy';
import { saveTokenExpiry } from '../lib/tokenExpiry';
import { TokenExpiryInput } from './TokenExpiry';
import { UiIcon } from './icons';
import { buttonClass, fieldClass } from './ui';

const input =
  `mt-1 w-full px-3 py-2 ${fieldClass}`;

// The hosted proxy every request goes through on courseline.app (proxy/worker.js): whoever signs in should know.
const relay = import.meta.env.VITE_CANVAS_PROXY_URL?.replace(/^https?:\/\/|\/+$/g, '');

/** Sign in with a Canvas access token. Used on the login page and in Settings → Connection. */
export function TokenForm() {
  const { login, status } = useAuth();
  const [baseUrl, setBaseUrl] = useState(import.meta.env.VITE_CANVAS_BASE_URL ?? '');
  const [token, setToken] = useState('');
  const [expires, setExpires] = useState('');
  const proxyHost = proxyTargetMismatch(baseUrl, import.meta.env.VITE_CANVAS_BASE_URL, import.meta.env.VITE_USE_DEV_PROXY === 'true');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    saveTokenExpiry(expires || null); // belongs to this token: the old one's day goes with it
    login(baseUrl, token);
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <label className="block text-sm font-medium">
        {t('Canvas URL')}
        <input className={input} value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder="https://yourschool.instructure.com" required />
      </label>
      {proxyHost && (
        <p role="alert" className="flex gap-1.5 text-xs font-medium text-red-700 dark:text-red-400">
          <UiIcon name="warning" className="mt-px h-3.5 w-3.5 shrink-0" />
          {t('The dev proxy is on, so your token will be sent to {host}, not to the address above. Set VITE_CANVAS_BASE_URL in .env to this Canvas and restart npm run dev, or turn VITE_USE_DEV_PROXY off.', { host: proxyHost })}
        </p>
      )}

      <label className="block text-sm font-medium">
        {t('Access token')}
        <input className={input} type="password" value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off" required />
        <span className="mt-1 block text-xs font-normal text-muted">
          {t('Canvas → Account → Settings → “+ New Access Token”. See the README.')}
        </span>
      </label>

      <TokenExpiryInput value={expires} onChange={setExpires} />

      <button
        disabled={status === 'loading'}
        className={`w-full ${buttonClass('primary', 'lg')}`}
      >
        {status === 'loading' ? t('Checking…') : t('Sign in')}
      </button>

      <p className="flex gap-1.5 text-xs text-amber-700 dark:text-amber-400">
        <UiIcon name="warning" className="mt-px h-3.5 w-3.5" />
        {t('The token is saved encrypted in this browser. Only use this on a device you trust, and revoke it in Canvas when done.')}
      </p>
      {relay && (
        <p className="text-xs text-muted">
          {t('Canvas does not accept requests straight from this site, so your token and your Canvas data pass through Courseline’s own server ({host}), which keeps no copy.', { host: relay })}
        </p>
      )}
    </form>
  );
}
