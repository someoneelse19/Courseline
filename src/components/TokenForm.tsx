import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useAuth } from '../context/AuthContext';
import { t } from '../i18n';
import { proxyTargetMismatch } from '../lib/devProxy';
import { TokenExpiryInput } from './TokenExpiry';
import { UiIcon } from './icons';
import { buttonClass, ExternalLabel, fieldClass, linkClass } from './ui';

const input =
  `mt-1 w-full px-3 py-2 ${fieldClass}`;

// The hosted proxy every request goes through on courseline.app (proxy/worker.js): whoever signs in should know.
const relay = import.meta.env.VITE_CANVAS_PROXY_URL?.replace(/^https?:\/\/|\/+$/g, '');

// The README's steps for making a token, on GitHub.
const README_STEPS = 'https://github.com/someoneelse19/Courseline#start-using-it';

/** Sign in with a Canvas access token. Used on the login page and in Settings → Account. */
export function TokenForm() {
  const { login, status, tried, onForm } = useAuth();
  const hintId = useId();
  const [baseUrl, setBaseUrl] = useState(tried?.baseUrl ?? import.meta.env.VITE_CANVAS_BASE_URL ?? '');
  const [token, setToken] = useState('');
  // Filled in after the field is there: React keeps a field's first value for as long as the field, and that is not to be a token.
  const [again] = useState(tried);
  useEffect(() => setToken((now) => now || (again?.token ?? '')), [again]);
  const [asOpened] = useState(baseUrl);
  const tokenField = useRef<HTMLInputElement>(null);
  const [expires, setExpires] = useState(tried?.expires ?? '');
  const inUse = !!token || !!expires || baseUrl !== asOpened || !!tried;
  useEffect(() => {
    onForm(inUse);
    return () => onForm(false);
  }, [inUse, onForm]);
  const proxyHost = proxyTargetMismatch(baseUrl, import.meta.env.VITE_CANVAS_BASE_URL, import.meta.env.VITE_USE_DEV_PROXY === 'true');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    login(baseUrl, token, expires || null);
    // Signing in takes the form away, but the page keeps hold of the last field that was typed in, with its text.
    setToken('');
    if (tokenField.current) tokenField.current.value = tokenField.current.defaultValue = ''; // React writes both
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <label className="block text-sm font-medium">
        {t('Canvas address')}
        <input className={input} value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder="https://yourschool.instructure.com" required />
      </label>
      {proxyHost && (
        <p role="alert" className="flex gap-1.5 text-xs font-medium text-red-700 dark:text-red-400">
          <UiIcon name="warning" className="mt-px h-3.5 w-3.5 shrink-0" />
          {t('The dev proxy is on, so your token will be sent to {host}, not to the address above. Set VITE_CANVAS_BASE_URL in .env to this Canvas and restart npm run dev, or turn VITE_USE_DEV_PROXY off.', { host: proxyHost })}
        </p>
      )}

      <div>
        <label className="block text-sm font-medium">
          {t('Access token')}
          <input ref={tokenField} className={input} type="password" value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off" aria-describedby={hintId} required />
        </label>
        <p id={hintId} className="mt-1 text-xs text-muted">
          {t('Canvas → Account → Settings → “+ New Access Token”.')}{' '}
          <a href={README_STEPS} target="_blank" rel="noreferrer" className={linkClass}>
            <ExternalLabel>{t('How to get a token')}</ExternalLabel>
          </a>
        </p>
      </div>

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
          {t('Canvas does not accept requests straight from this site, so your token and your Canvas data pass through Courseline’s own server ({host}), which is set up to keep no copy and no log.', { host: relay })}
        </p>
      )}
    </form>
  );
}
