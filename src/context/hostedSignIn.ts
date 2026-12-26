// Signing in where the hosted proxy keeps the token (courseline.app; api/session.ts, proxy/worker.js). After it, the
// token is only in a cookie no script can read. Saved here, in the place of the sealed token: the Canvas address, the
// session's number, and the token's first characters (Canvas shows the same ones in its list).
//
// Which session is still to be ended is written down before anything is asked, so that a cookie never outlives a
// sign-out: not without a connection, and not when the page is closed halfway.

import { CanvasApiError, normalizeBaseUrl } from '../api/client';
import { t } from '../i18n';
import { callOff, checkToken, endSession, newSession, renewSession, sessionsOffered, sessionWorks, startSession } from '../api/session';
import type { Credentials } from '../lib/tokenVault';

export const STORAGE_KEY = 'courseline.credentials';
const ENDING_KEY = 'courseline.session-end';
const NO_COOKIE_KEY = 'courseline.no-cookie';
const SIGN_OUTS_KEY = 'courseline.sign-outs';
const REFUSED_KEY = 'courseline.refused';
/** After the browser refused the cookie, a start with a saved token does not ask again for this long (ms). */
const NO_COOKIE_FOR = 7 * 24 * 3600_000;
/** The cookie is set anew this often (ms): Safari may keep it for a week only, counted from the last time it was set. */
const RENEW_AFTER = 24 * 3600_000;

export interface SessionCredentials {
  baseUrl: string;
  session: string;
  hint: string;
  /** When the cookie was last set. */
  at: number;
}

/** The proxy that may keep tokens, where this build talks to Canvas through it. */
export const hostedProxy = (): string | undefined =>
  import.meta.env.VITE_USE_DEV_PROXY === 'true' ? undefined : import.meta.env.VITE_CANVAS_PROXY_URL || undefined;

/** Enough of a token to find it in Canvas's list (lib/accountSettings.ts, isTokenInUse), and no more. */
export const tokenHint = (token: string): string => token.slice(0, (/^\d+~/.exec(token)?.[0].length ?? 0) + 5);

const read = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, value: string | null) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* no storage: the session lasts this visit */
  }
};

export function savedSession(): SessionCredentials | null {
  try {
    const v = JSON.parse(read(STORAGE_KEY) ?? 'null') as ({ v?: number } & Partial<SessionCredentials>) | null;
    if (v?.v === 3 && typeof v.baseUrl === 'string' && typeof v.session === 'string') return { baseUrl: normalizeBaseUrl(v.baseUrl), session: v.session, hint: String(v.hint ?? ''), at: Number(v.at) || 0 };
  } catch {
    /* corrupt */
  }
  return null;
}

const saveSession = (s: SessionCredentials) => write(STORAGE_KEY, JSON.stringify({ v: 3, ...s }));

/** Another value after every log out in any tab: what was begun before one must not sign the student in after it. */
const signOuts = (): string => read(SIGN_OUTS_KEY) ?? '';
export const noteSignOut = (): void => write(SIGN_OUTS_KEY, newSession());

/**
 * Canvas refused the token and the sign-in it belongs to is deleted: noted first, for the other tabs to give the reason.
 * The session's number, or for a token in the app any new value.
 */
export const noteRefused = (session: string | null): void => write(REFUSED_KEY, session ?? newSession());
const refused = (): string | null => read(REFUSED_KEY);
const refusedReason = () => t('Canvas rejected the token (invalid, expired, or revoked).');
/** Why this session is gone, when Canvas refusing its token in another tab is the reason. */
export const refusedElsewhere = (session: string | null): string | null => (session && refused() === session ? refusedReason() : null);

/** The student logged out, in another tab, while this one was signing in or moving the saved token. Or `reason`. */
export class SignedOutMeanwhile extends Error {
  constructor(reason = t('You logged out in another tab. Sign in again to go on here.')) {
    super(reason);
  }
}
/** The saved sign-in as it is written down, of any kind. */
export const rawSaved = (): string | null => read(STORAGE_KEY);
/**
 * To call when something is begun; what it returns throws when the student has logged out since. `from`: the saved token a move
 * began with: when nothing is saved any more, that is a log out too (a tab on the app from before the cookie deletes only that).
 * Another value there is none: another tab has moved the token, or sealed it again.
 */
export function signOutCheck(from?: string | null): () => void {
  const since = signOuts();
  const refusedBefore = refused();
  return () => {
    if (signOuts() !== since) throw new SignedOutMeanwhile();
    if (from && rawSaved() === null) throw new SignedOutMeanwhile(refused() === refusedBefore ? undefined : refusedReason());
  };
}

// --- One at a time ------------------------------------------------------------------------------------------------

/** How long to wait for another tab (ms). A phone can freeze a tab in the background in the middle of its turn. */
const TURN_LIMIT = 10_000;
let last: Promise<unknown> = Promise.resolve();
/** Sign-ins the student waits for in this tab. What is only tidying up then gives its turn away, and is done after them. */
let signingIn = 0;
/**
 * What sets or deletes cookies waits for its turn, in the other tabs too. Rejects without having asked anything when the
 * turn does not come: going on without one could set a cookie anew that another tab is just deleting.
 */
async function inTurn<T>(work: () => Promise<T>): Promise<T> {
  if (navigator.locks) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), TURN_LIMIT);
    let begun = false;
    try {
      return (await navigator.locks.request('courseline-session', { signal: ctl.signal }, () => {
        begun = true;
        clearTimeout(timer);
        return work();
      })) as T;
    } catch (err) {
      if (begun || !ctl.signal.aborted) throw err;
      throw new CanvasApiError(t('Courseline is busy in another tab. Close its other tabs, then try again.'), 0, 'unknown');
    } finally {
      clearTimeout(timer);
    }
  }
  const mine = last.then(work, work); // an older browser: at least within this tab, where each request has its limit
  last = mine.catch(() => undefined);
  return mine;
}

/** Sealing takes turns too: two tabs that both make the key would leave a token sealed with the one that is lost. */
export async function sealInTurn(work: () => Promise<void>): Promise<void> {
  if (navigator.locks) await navigator.locks.request('courseline-seal', work);
  else await work();
}

// --- Ending -------------------------------------------------------------------------------------------------------

function endings(): string[] {
  try {
    const list = JSON.parse(read(ENDING_KEY) ?? '[]') as unknown;
    return Array.isArray(list) ? list.filter((s): s is string => typeof s === 'string') : [];
  } catch {
    return [];
  }
}
const setEndings = (list: string[]) => write(ENDING_KEY, list.length ? JSON.stringify(list) : null);

/** Writes down that this session is over. `finishEndings` then has its cookie deleted. */
export const markEnded = (session: string): void => setEndings([...endings().filter((s) => s !== session), session].slice(-50));

/** Has the cookies of ended sessions deleted; what cannot be done now stays written down. */
export async function finishEndings(proxy: string): Promise<void> {
  if (!endings().length) return;
  await inTurn(async () => {
    for (const session of endings()) {
      if (signingIn) return;
      await endSession(proxy, session);
      setEndings(endings().filter((s) => s !== session));
    }
  }).catch(() => undefined);
}

/**
 * What there is to do about the cookie now and then: ended sessions first, then the one in use set anew once a day. In
 * turn with signing in and out, so a cookie is never set anew after it was to go.
 */
export async function tendSession(proxy: string): Promise<void> {
  await finishEndings(proxy);
  const due = () => {
    const now = savedSession();
    return now && !endings().includes(now.session) && Math.abs(Date.now() - now.at) >= RENEW_AFTER ? now : null;
  };
  if (!due()) return;
  await inTurn(async () => {
    const now = due(); // another tab may have done it, or signed out, while this one waited
    if (!now || signingIn) return;
    await renewSession(proxy, now.session);
    if (savedSession()?.session === now.session) saveSession({ ...now, at: Date.now() });
  }).catch(() => undefined); // the next request says it when the session is gone
}

// --- Beginning ----------------------------------------------------------------------------------------------------

/**
 * Hands the token to the proxy and saves the session, which also deletes the sealed token, but only once a request with
 * the cookie has worked. Null: the token stays with the app as before, because the proxy keeps none or the browser did
 * not send the cookie back. The session before it is ended at that same moment, and not touched if this one does not come
 * about. Rejects when Canvas refuses the token or could not be asked. `still`: whether the student is still waiting for
 * this. `moving`: the token was saved before, so another tab may have moved it already.
 * `check`: a log out in any tab after that was made wins: it rejects with SignedOutMeanwhile, and the session stays to be ended.
 */
export function beginSession(proxy: string, { baseUrl, token }: Credentials, still: () => boolean, moving = false, check = signOutCheck()): Promise<SessionCredentials | null> {
  if (moving) return begin(proxy, { baseUrl, token }, still, moving, check);
  signingIn++;
  callOff();
  return begin(proxy, { baseUrl, token }, still, moving, check).finally(() => signingIn--);
}

function begin(proxy: string, { baseUrl, token }: Credentials, still: () => boolean, moving: boolean, check: () => void): Promise<SessionCredentials | null> {
  return inTurn(async () => {
    if (!still()) return null;
    const other = moving && savedSession();
    if (other) return other;
    check();
    checkToken(token);
    if (moving) {
      if (Date.now() - Number(read(NO_COOKIE_KEY) ?? 0) < NO_COOKIE_FOR) return null;
    }
    if (!(await sessionsOffered(proxy)) || !still()) return null;
    const session = newSession();
    markEnded(session); // until all of it has worked
    try {
      await startSession(proxy, baseUrl, token, session);
    } catch (err) {
      if (err instanceof CanvasApiError && err.status === 501) return null;
      throw err;
    }
    if (!(await sessionWorks(proxy, baseUrl, session))) {
      write(NO_COOKIE_KEY, String(Date.now()));
      return null;
    }
    if (!still()) return null;
    const next = { baseUrl, session, hint: tokenHint(token), at: Date.now() };
    check(); // nothing is waited for between this and saving
    // All at once: whenever the page is closed, one of the two is saved and the other is to be ended.
    const before = savedSession()?.session;
    if (before) markEnded(before);
    setEndings(endings().filter((s) => s !== session));
    saveSession(next);
    write(NO_COOKIE_KEY, null);
    return next;
  });
}
