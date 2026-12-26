// The session on the hosted proxy (proxy/worker.js, courseline.app only): the proxy keeps the Canvas token sealed in a
// cookie that no script can read, and the app only knows the session's number. What the app does with it:
// context/hostedSignIn.ts.

import { t } from '../i18n';
import { CanvasApiError, hostedProxyPrefix, normalizeBaseUrl, toApiError } from './client';
import { noAnswer } from './noAnswer';

export const SESSION_HEADER = 'X-Courseline-Session';

/**
 * Why the proxy did not use its cookie. missing: there is none (another tab may have signed in or out since). changed: it
 * is for another Canvas. unreadable: it cannot be opened (the key was changed). off: the proxy has no key at the moment.
 */
export type SessionEnd = 'missing' | 'changed' | 'unreadable' | 'off';

/** What the proxy says of the session on this answer, or null when the answer is Canvas's. */
export const endOf = (res: Response): SessionEnd | null => (res.status === 401 || res.status === 503 ? (res.headers.get(SESSION_HEADER) as SessionEnd | null) : null);

const oddToken = () => t('That does not look like an access token. Copy it again from Canvas, without spaces.');
/** Rejects a token with a space or a letter no token has, which could not even be sent. */
export function checkToken(token: string): void {
  if (!/^[\x21-\x7e]+$/.test(token)) throw new CanvasApiError(oddToken(), 400, 'unknown');
}

/**
 * What the proxy says for itself, in the student's language, or null when the answer is Canvas's. By its header; an older
 * proxy has none, and only its words about the address are known. `signedIn`: the address has worked, so an answer that is not
 * Canvas's is a fault of the server, not of the address.
 */
export function serverProblem(res: Response, text: string, signedIn = false): string | null {
  const problem = res.headers.get('X-Courseline-Problem') ?? (res.status === 400 && /not a (valid )?canvas address/i.test(text) ? 'address' : null);
  if (problem === 'address') return t('Courseline knows no Canvas at this address. Check it: it looks like yourschool.instructure.com.');
  if (problem === 'token') return oddToken();
  if (problem === 'no-canvas' && !signedIn) return t('No Canvas answered at this address. Check the address, or try again shortly.');
  if (problem === 'not-passed-on') return t('Courseline cannot do this at the moment. Do it in Canvas instead.');
  return null;
}

/** The session's number. Not a secret: without the cookie it opens nothing. */
export const newSession = (): string => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');

/** How long one of these questions may take (ms). */
const LIMIT = 15_000;

const underWay = new Set<AbortController>();
/**
 * Calls off this tab's questions about sessions, so that a new sign-in need not wait for a server that does not answer.
 * Nothing is undone by it: an ended session stays written down until its cookie is gone, and each has a cookie of its own.
 */
export const callOff = (): void => underWay.forEach((ctl) => ctl.abort());

async function call(proxy: string, path: string, init: RequestInit): Promise<Response> {
  const ctl = new AbortController();
  let late = false;
  const timer = setTimeout(() => {
    late = true;
    ctl.abort();
  }, LIMIT);
  underWay.add(ctl);
  try {
    return await fetch(`${proxy.replace(/\/+$/, '')}${path}`, { ...init, signal: ctl.signal });
  } catch {
    throw noAnswer(late);
  } finally {
    underWay.delete(ctl);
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

/** The host of a typed address; for what is no address, words the proxy refuses as such. */
function hostOf(baseUrl: string): string {
  try {
    return new URL(normalizeBaseUrl(baseUrl)).host;
  } catch {
    return '-';
  }
}

/** Hands the token over. Rejects with Canvas's reason when Canvas does not take it. */
export async function startSession(proxy: string, baseUrl: string, token: string, session: string): Promise<void> {
  const res = await call(proxy, '/session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ host: hostOf(baseUrl), token, session }),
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
