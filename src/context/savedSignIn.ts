// The sign-in saved on this computer: a session on the hosted proxy, a sealed token, or one from .env.

import { saveUserId } from '../lib/savedUser';
import { open, parseStored, type Credentials, type SealedCredentials } from '../lib/tokenVault';
import { hostedProxy, rawSaved, savedSession, STORAGE_KEY, type SessionCredentials } from './hostedSignIn';

/** What signs the requests: the token itself, or a session whose token the hosted proxy keeps. */
export type SignIn = Credentials | SessionCredentials;
export const sessionOf = (creds: SignIn | null) => (creds && 'session' in creds ? creds.session : null);

/**
 * What is saved, read synchronously: plain credentials (from .env, or saved before the token was encrypted), or sealed
 * ones that still have to be opened (async). A plain saved token is sealed again on the first load.
 */
export function readSaved(): { creds: SignIn | null; sealed: SealedCredentials | null; resave: boolean; raw?: string | null } {
  const session = hostedProxy() ? savedSession() : null;
  if (session) return { creds: session, sealed: null, resave: false };
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch {
    /* unavailable storage — fall through to env */
  }
  const saved = parseStored(raw);
  if (saved && 'sealed' in saved) return { creds: null, sealed: saved.sealed, resave: false, raw };
  if (saved) return { creds: saved.plain, sealed: null, resave: true, raw };
  // Dev convenience: .env values skip the login screen (see .env.example warning).
  const { VITE_CANVAS_BASE_URL: baseUrl, VITE_CANVAS_API_TOKEN: token } = import.meta.env;
  return { creds: baseUrl && token ? { baseUrl, token } : null, sealed: null, resave: false };
}

/** Whether storage works and holds no sign-in of any kind. */
export function nothingSaved(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === null;
  } catch {
    return false;
  }
}

/** Whether what is saved is this sign-in, or nothing at all: not one that another tab has saved since. */
export async function isSaved(mine: SignIn): Promise<boolean> {
  const raw = rawSaved();
  if (raw === null) return true;
  const { creds, sealed } = readSaved();
  const now = sealed ? await open(sealed) : creds;
  if (rawSaved() !== raw) return rawSaved() === null;
  if (!now) return false;
  return 'token' in mine && 'token' in now ? now.token === mine.token : sessionOf(now) === sessionOf(mine);
}

/** Deletes the saved sign-in. */
export function forgetSaved() {
  saveUserId(null);
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}
