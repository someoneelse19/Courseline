import { useEffect } from 'react';
import { createCanvasApi } from '../api/canvas';
import { CanvasApiError, hostedProxyPrefix } from '../api/client';
import { open } from '../lib/tokenVault';
import { hostedProxy, savedSession, STORAGE_KEY } from './hostedSignIn';
import { nothingSaved, readSaved, sessionOf, type SignIn } from './savedSignIn';

const hostOf = (creds: SignIn) => new URL(creds.baseUrl).host;

/**
 * The sign-in another tab has saved since this one's session (`gone`) ended, when it is the same student's (`userId`) at
 * the same Canvas; else null. Canvas is asked whose it is, never guessed. Rejects when Canvas does not say (no
 * connection): then this page keeps what it has, and the next request tries again.
 */
export async function sameStudentSince(gone: SignIn, userId: string | number, limit: <T>(answer: Promise<T>) => Promise<T>): Promise<SignIn | null> {
  const { creds, sealed } = readSaved();
  const other = sealed ? await open(sealed) : creds;
  if (!other || sessionOf(other) === sessionOf(gone) || hostOf(other) !== hostOf(gone)) return null;
  const proxy = hostedProxy();
  try {
    const { id } = await limit(createCanvasApi({ ...other, proxyPrefix: proxy && hostedProxyPrefix(other.baseUrl, proxy) }).getProfile());
    return String(id) === String(userId) ? other : null;
  } catch (err) {
    if (err instanceof CanvasApiError && err.kind === 'unauthorized') return null; // that one is over too
    throw err;
  }
}

/** Runs `look` now, when another tab changes the saved sign-in, and when this tab is looked at. Returns what stops it. */
function onSavedChange(look: () => void): () => void {
  const onStorage = (e: StorageEvent) => (e.key === STORAGE_KEY || e.key === null) && look();
  look();
  window.addEventListener('storage', onStorage);
  window.addEventListener('focus', look);
  document.addEventListener('visibilitychange', look);
  return () => {
    window.removeEventListener('storage', onStorage);
    window.removeEventListener('focus', look);
    document.removeEventListener('visibilitychange', look);
  };
}

/** While the form shows because the sign-in ended by itself (`waiting`): `look` at what another tab may have saved. */
export function useSignInElsewhere(waiting: boolean, look: () => void): void {
  useEffect(() => (waiting ? onSavedChange(look) : undefined), [waiting, look]);
}

/**
 * Notices that another tab deleted the saved sign-in: a log out there. A tab still on the app from before the cookie deletes
 * only that and knows nothing of the session, so this one ends it (`end`), without waiting for a request to be refused, and
 * shows it (`out`). A tab in the background shows it when it is looked at: the same student may have signed in again by then.
 */
export function useSignOutElsewhere(session: string | null, end: (session: string) => void, out: () => void): void {
  useEffect(() => {
    if (!session) return;
    let was = false; // saved at all: not where the browser keeps nothing
    let ended = false; // once: each tab's note of it would otherwise wake the others again
    const look = () => {
      if (savedSession()?.session === session) was = true;
      else if (!was || !nothingSaved()) return;
      else if (!document.hidden) out();
      else if (!ended) {
        ended = true;
        end(session);
      }
    };
    return onSavedChange(look);
  }, [session, end, out]);
}
