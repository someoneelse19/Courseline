// The session on the hosted proxy (proxy/worker.js, courseline.app only): the proxy keeps the Canvas token sealed in a
// cookie that no script can read, and the app only knows the session's number. What the app does with it:
// context/hostedSignIn.ts.

import { t } from '../i18n';
import { CanvasApiError, hostedProxyPrefix, normalizeBaseUrl, toApiError } from './client';

export const SESSION_HEADER = 'X-Courseline-Session';

/**
 * Why the proxy did not use its cookie. missing: there is none. changed: it is another sign-in's (another tab signed in
 * since). unreadable: it cannot be opened (the key was changed). off: the proxy has no key at the moment.
 */
export type SessionEnd = 'missing' | 'changed' | 'unreadable' | 'off';

/** What the proxy says of the session on this answer, or null when the answer is Canvas's. */
export const endOf = (res: Response): SessionEnd | null => (res.status === 401 || res.status === 503 ? (res.headers.get(SESSION_HEADER) as SessionEnd | null) : null);

/** The session's number. Not a secret: without the cookie it opens nothing. */
export const newSession = (): string => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');

/** How long one of these questions may take (ms). */
const LIMIT = 15_000;

const unreachable = () => new CanvasApiError(t('Could not reach Canvas. Check the Canvas address and your connection, then try again.'), 0, 'network');

async function call(proxy: string, path: string, init: RequestInit): Promise<Response> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), LIMIT);
  try {
    return await fetch(`${proxy.replace(/\/+$/, '')}${path}`, { ...init, signal: ctl.signal });
  } catch {
    throw unreachable();
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Whether the proxy can keep a token: false when it has no key (501), or is an older one that does not know the question
 * (404). Asked without the cookie, since an older proxy's answer to a request with one never reaches the page. Rejects
 * for anything else: a proxy that is down has not said no.
 */
export async function sessionsOffered(proxy: string): Promise<boolean> {
  const res = await call(proxy, '/session', { credentials: 'omit' });
  if (res.ok) return true;
  if (res.status === 501 || res.status === 404) return false;
  throw await toApiError(res, async () => false);
}

/** Hands the token over. Rejects with Canvas's reason when Canvas does not take it. */
export async function startSession(proxy: string, baseUrl: string, token: string, session: string): Promise<void> {
  const res = await call(proxy, '/session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ host: new URL(normalizeBaseUrl(baseUrl)).host, token, session }),
  });
  // Canvas was asked for the student themself, so a 401 can only be about the token.
  if (!res.ok) throw await toApiError(res, async () => true);
}

/** Has the cookie set anew, for longer. Rejects when that could not be done. */
export async function renewSession(proxy: string, session: string): Promise<void> {
  const res = await call(proxy, '/session', { headers: { [SESSION_HEADER]: session }, credentials: 'include' });
  if (!res.ok) throw await toApiError(res, async () => false);
}

/** Whether the browser sends the cookie back: false only when the proxy says that it did not come. */
export async function sessionWorks(proxy: string, baseUrl: string, session: string): Promise<boolean> {
  const res = await call(hostedProxyPrefix(baseUrl, proxy), '/api/v1/users/self', {
    headers: { [SESSION_HEADER]: session, Accept: 'application/json' },
    credentials: 'include',
  });
  if (res.ok) return true;
  const end = endOf(res);
  if (end && end !== 'off') return false;
  throw await toApiError(res, async () => true);
}

/** Has the browser delete the cookie, if it still is this session's. Rejects when the proxy could not be asked. */
export async function endSession(proxy: string, session: string): Promise<void> {
  const res = await call(proxy, '/session', { method: 'DELETE', headers: { [SESSION_HEADER]: session }, credentials: 'include' });
  if (!res.ok) throw await toApiError(res, async () => false);
}
