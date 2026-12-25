import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createCanvasApi, type CanvasApi } from '../api/canvas';
import { CanvasApiError, hostedProxyPrefix, normalizeBaseUrl } from '../api/client';
import type { SessionEnd } from '../api/session';
import type { UserProfile } from '../api/types';
import { extensionInstalled, loadSnapshot, onExtensionChange, type Snapshot } from '../extension/bridge';
import { baseUrlOf, createExtensionApi, lastUpdatedAt } from '../extension/extensionApi';
import { t } from '../i18n';
import { deleteSavedData } from '../lib/savedData';
import { saveUserId } from '../lib/savedUser';
import { saveTokenExpiry } from '../lib/tokenExpiry';
import { forgetCookieKey, open, outdated, seal, vaultAvailable, type Credentials } from '../lib/tokenVault';
import { forgetTrail } from '../lib/trail';
import { beginSession, finishEndings, hostedProxy, markEnded, savedSession, STORAGE_KEY, tendSession, tokenHint, type SessionCredentials } from './hostedSignIn';
import { forgetSaved, readSaved, sessionOf, type SignIn } from './savedSignIn';

// ⚠️ SECURITY. On courseline.app the token goes to the hosted proxy as soon as Canvas has taken it, and is from then on
// only in a cookie no script can read (hostedSignIn.ts); a script can still act as the student while the page is open.
// Everywhere else (a local run, a proxy without its key, a browser that refuses the cookie) this holds:
// The token is saved in localStorage encrypted (lib/tokenVault.ts: AES-GCM under a key in IndexedDB and a
// secret in a cookie, which Chrome encrypts with the OS key store), so a copy of the storage does not reveal it. A script running on this origin (an
// XSS bug or a malicious npm dependency) can still use it: it can ask the browser to decrypt, or read it in memory.
// A Canvas personal token acts as YOU, with full access, until it expires/is revoked.
// What is still open: risk 1 in docs/security.md.
const USE_PROXY = import.meta.env.VITE_USE_DEV_PROXY === 'true';
// Set when someone logs out of extension mode, so they get the token form instead of being signed straight back in.
const SKIP_EXTENSION_KEY = 'courseline.skip-extension';

function skipExtension(): boolean {
  try {
    return localStorage.getItem(SKIP_EXTENSION_KEY) === '1';
  } catch {
    return false;
  }
}

/** 'unreachable': a token is saved, but Canvas could not be asked about it at the start (pages/UnreachablePage.tsx). */
type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated' | 'unreachable';

/** How long moving a saved token to the hosted proxy may hold up the start (ms). After that it waits for the next one. */
const MOVE_LIMIT = 8_000;
/** A repeated check that fails takes at least this long (ms), so that the student sees it was made. */
const MIN_RETRY = 600;
/** How long the check may go without an answer (ms) before the student is told. Its answer still counts after that. */
const CHECK_LIMIT = 15_000;

const noAnswer = () => new CanvasApiError(t('Could not reach Canvas. Check the Canvas address and your connection, then try again.'), 0, 'network');
/** `answer`, or no answer when it takes longer than a check may. */
const inTime = <T,>(answer: Promise<T>): Promise<T> => Promise.race([answer, new Promise<never>((_, no) => setTimeout(() => no(noAnswer()), CHECK_LIMIT))]);

interface AuthValue {
  status: AuthStatus;
  user: UserProfile | null;
  /** Non-null only when `status` is 'authenticated'. Prefer the useApi() hook. */
  api: CanvasApi | null;
  baseUrl: string | null;
  /** The first characters of the token in use, to tell it from others in Canvas's list. The token itself is not given out. */
  tokenHint: string | null;
  error: string | null;
  /** While 'unreachable': why Canvas could not be asked, whether it is being asked again, and how to do or stop that. */
  startError: Error | null;
  checking: boolean;
  retry: () => void;
  stopRetry: () => void;
  /** 'token': data comes from Canvas's API. 'extension': from what the browser extension captured. */
  source: 'token' | 'extension';
  /** What the extension captured (extension mode only). */
  snapshot: Snapshot | null;
  /** Bumps whenever new captured data arrives, so cached screens can be rebuilt. */
  dataVersion: string;
  /** The extension is installed but the student chose a token last time. */
  extensionAvailable: boolean;
  enableExtension: () => void;
  /** `expires`: the day the token ends (YYYY-MM-DD), kept with it. On the hosted build a sign-in that fails leaves the one before it as it was. */
  login: (baseUrl: string, token: string, expires?: string | null) => void;
  /** After a sign-in that failed: back to the one before it. Null when there was none. */
  resume: (() => void) | null;
  logout: () => void;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [saved] = useState(readSaved);
  // Saved plain or sealed: opened first, and moved to the hosted proxy where there is one.
  const toOpen = saved.sealed !== null || (saved.resave && !!hostedProxy());
  const [creds, setCreds] = useState<SignIn | null>(toOpen ? null : saved.creds);
  // A token is being opened, or handed to the hosted proxy: neither signed in nor out yet (and not extension mode either).
  const [unsealing, setUnsealing] = useState(toOpen);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [skip, setSkip] = useState(skipExtension);
  // No token saved and the extension is installed: sign in with its data. Checked once, synchronously.
  const wantsExtension = !creds && !unsealing && !skip && extensionInstalled();
  const [status, setStatus] = useState<AuthStatus>(creds || unsealing || wantsExtension ? 'loading' : 'unauthenticated');
  const [error, setError] = useState<string | null>(null);
  const [startError, setStartError] = useState<Error | null>(null);
  const [checking, setChecking] = useState(false);
  // Bumped to check the same token again.
  const [attempt, setAttempt] = useState(0);
  // Changed when a check has let the student in or was called off: the answers still on their way no longer count.
  const round = useRef(0);
  // The token was typed in this visit: where its first check fails, the form stays, to correct the address.
  const typed = useRef(false);
  // Latest value for callbacks that must not re-create on every change.
  const credsRef = useRef(creds);
  credsRef.current = creds;
  // Bumped by every sign-in and sign-out, so a save that finishes after the student moved on is dropped.
  const generation = useRef(0);

  // The sign-in there was before one that failed.
  const [kept, setKept] = useState<SignIn | null>(null);

  /** Saves the token sealed, or not at all where there is nowhere to keep the key (then it lasts this visit). */
  const save = useCallback(async (next: Credentials) => {
    const gen = generation.current;
    if (!vaultAvailable()) return forgetSaved();
    await seal(next)
      .then((sealed) => {
        if (generation.current !== gen) return;
        localStorage.setItem(STORAGE_KEY, JSON.stringify(sealed));
      })
      .catch(() => {
        if (generation.current === gen) forgetSaved(); // never leave a plain token behind
      });
  }, []);

  /** Notes that the hosted session is over, and has its cookie deleted now or as soon as there is a connection. */
  const endSessions = useCallback((...sessions: (string | null | undefined)[]) => {
    const proxy = hostedProxy();
    if (!proxy) return;
    for (const s of sessions) if (s) markEnded(s);
    void finishEndings(proxy);
  }, []);
  useEffect(() => {
    const proxy = hostedProxy();
    if (!proxy) return;
    const tend = () => void tendSession(proxy);
    tend();
    window.addEventListener('online', tend);
    document.addEventListener('visibilitychange', tend);
    return () => {
      window.removeEventListener('online', tend);
      document.removeEventListener('visibilitychange', tend);
    };
  }, []);

  /** Signs out. `mineOnly`: this tab's session was gone already, and what another tab has saved since is not touched. */
  const leave = useCallback((mineOnly: boolean) => {
    const mine = sessionOf(credsRef.current);
    const other = savedSession()?.session;
    generation.current++;
    round.current++; // a check still on its way ends with this, and has nothing more to say
    setChecking(false);
    endSessions(mine, mineOnly ? null : other);
    if (!mineOnly || other === mine) forgetSaved();
    saveTokenExpiry(null); // the reminder belongs to the token
    forgetCookieKey();
    void deleteSavedData();
    forgetTrail();
    // Signing out of extension mode means "let me use a token": remember it so the form shows.
    if (extensionInstalled()) {
      try {
        localStorage.setItem(SKIP_EXTENSION_KEY, '1');
      } catch {
        /* ignore */
      }
      setSkip(true);
    }
    setUnsealing(false);
    setKept(null);
    setCreds(null);
    setSnapshot(null);
    setUser(null);
    setError(null);
    setStatus('unauthenticated');
  }, [endSessions]);
  const logout = useCallback(() => leave(false), [leave]);

  // Open the saved token once, on start: move it to the hosted proxy, or go on with it here (sealed again where it was
  // saved before encryption, or under one key).
  useEffect(() => {
    if (!saved.sealed && !(saved.resave && saved.creds)) return;
    let cancelled = false;
    const gen = generation.current;
    const { sealed } = saved;
    const start = async () => {
      const opened = sealed ? await open(sealed) : (saved.creds as Credentials);
      if (cancelled) return;
      if (!opened) {
        forgetSaved(); // the key is gone (site data partly cleared) or the value was changed: sign in again
        setStatus('unauthenticated');
        setUnsealing(false);
        return;
      }
      const proxy = hostedProxy();
      let session: SessionCredentials | null = null;
      if (proxy) {
        // Whatever goes wrong here but a token Canvas refuses, the student goes on with it as before.
        let waiting = true;
        const late = new Promise<null>((done) => setTimeout(done, MOVE_LIMIT, null));
        try {
          session = await Promise.race([beginSession(proxy, opened, () => waiting && !cancelled && generation.current === gen, true), late]);
        } catch (err) {
          if (cancelled || generation.current !== gen) return;
          if (err instanceof CanvasApiError && err.kind === 'unauthorized') {
            logout();
            setError(err.message);
            return;
          }
        } finally {
          waiting = false;
        }
        if (cancelled || generation.current !== gen) return;
        if (!session) void finishEndings(proxy);
      }
      setCreds(session ?? opened);
      if (!session && (!sealed || outdated(sealed))) save(opened);
      setUnsealing(false);
    };
    void start();
    return () => {
      cancelled = true;
    };
  }, [saved, save, logout]);

  const skipRef = useRef(skip);
  skipRef.current = skip;
  // Bumped to make the extension load run again even though nothing else about extension mode changed.
  const [reloadNonce, setReloadNonce] = useState(0);

  // Switch to the extension: forget any saved token, stop skipping the extension, and load its data.
  const enableExtension = useCallback(() => {
    const wasAlreadyExtension = !credsRef.current && !skipRef.current;
    generation.current++;
    endSessions(sessionOf(credsRef.current), savedSession()?.session);
    try {
      localStorage.removeItem(SKIP_EXTENSION_KEY);
    } catch {
      /* ignore */
    }
    forgetSaved();
    saveTokenExpiry(null);
    forgetCookieKey();
    void deleteSavedData();
    setUnsealing(false);
    setError(null);
    setCreds(null);
    setUser(null);
    setSkip(false);
    // Already in extension mode (the login page): stay on it and just load again. Coming from a token, or from
    // having skipped the extension, there is nothing to show yet, so wait on the spinner for the load.
    if (!wasAlreadyExtension) setStatus('loading');
    setReloadNonce((n) => n + 1);
  }, [endSessions]);

  // Extension mode: load what the extension captured, and again whenever it saves something new.
  const extensionActive = !creds && !unsealing && !skip && extensionInstalled();
  useEffect(() => {
    if (!extensionActive) return;
    let cancelled = false;
    const load = async () => {
      const next = await loadSnapshot();
      if (cancelled) return;
      if (next === null) {
        // The extension did not answer in time (busy, or just reloaded). That is not the same as "nothing captured":
        // a signed-in student stays signed in with what they have, and the next change tries again.
        setStatus((s) => (s === 'authenticated' ? s : 'unauthenticated'));
        return;
      }
      if (next.records.length > 0) {
        setSnapshot(next);
      } else {
        // Nothing captured yet: the login page explains what to do, and this keeps listening, so the first
        // capture signs the student in without a reload.
        setSnapshot(null);
        setStatus('unauthenticated');
      }
    };
    void load();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = onExtensionChange(() => {
      clearTimeout(timer);
      timer = setTimeout(load, 1500);
    });
    return () => {
      cancelled = true;
      clearTimeout(timer);
      stop();
    };
  }, [extensionActive, reloadNonce]);

  /** This tab's session is gone: go on with the one another tab has begun since, or back to login, saying why. */
  const sessionGone = useCallback(
    (reason: string) => {
      const end = () => {
        leave(true);
        setError(reason);
      };
      const other = savedSession();
      const { sealed } = readSaved();
      if (!sealed && (!other || other.session === sessionOf(credsRef.current))) return end();
      const gen = ++generation.current;
      round.current++;
      typed.current = false;
      setUser(null);
      setStatus('loading');
      if (!sealed) return setCreds(other);
      // The other tab signed in where the proxy or the browser could not keep the cookie.
      void open(sealed).then((opened) => {
        if (generation.current !== gen) return;
        if (opened) setCreds(opened);
        else end();
      });
    },
    [leave],
  );

  const api = useMemo(() => {
    const proxy = hostedProxy();
    return creds
      ? createCanvasApi({
          ...creds,
          proxyPrefix: USE_PROXY ? '/canvas-proxy' : proxy ? hostedProxyPrefix(creds.baseUrl, proxy) : undefined,
          // Canvas rejected this token → back to login, saying why, unless the student logged out or signed in with
          // another one meanwhile.
          onUnauthorized: (reason: string, ended?: SessionEnd) => {
            if (credsRef.current !== creds) return;
            if (ended) return sessionGone(reason);
            logout();
            setError(reason);
          },
        })
      : snapshot && extensionActive
        ? createExtensionApi(snapshot)
        : null;
  }, [creds, logout, sessionGone, snapshot, extensionActive]);

  const apiRef = useRef(api);
  apiRef.current = api;
  // Validate credentials by fetching the profile whenever they change, or when asked to try again. A good answer lets the
  // student in even when it comes after the limit, or after another try began; only the newest try says what is wrong.
  useEffect(() => {
    if (!api) return;
    let newest = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const mine = round.current;
    const counts = () => apiRef.current === api && round.current === mine;
    const startedAt = Date.now();
    setChecking(true);
    // New captured data refreshes in place, and so does another try; only a first load or a new token shows the spinner.
    setStatus((s) => (s === 'authenticated' || s === 'unreachable' ? s : 'loading'));
    const fail = (err: Error) => {
      if (!newest || !counts()) return;
      const rejected = err instanceof CanvasApiError && err.kind === 'unauthorized';
      if (rejected || typed.current || !credsRef.current) {
        setError(err.message);
        setChecking(false);
        setStatus('unauthenticated');
      } else {
        setStartError(err);
        setChecking(false);
        setStatus('unreachable');
      }
    };
    if (credsRef.current) {
      timer = setTimeout(() => fail(noAnswer()), CHECK_LIMIT);
    }
    api
      .getProfile()
      .then((profile) => {
        if (!counts()) return;
        round.current++;
        clearTimeout(timer);
        if (credsRef.current) saveUserId(profile.id);
        setUser(profile);
        setError(null);
        setStartError(null);
        setChecking(false);
        setStatus('authenticated');
      })
      .catch((err: Error) => {
        clearTimeout(timer);
        const left = attempt && !typed.current ? startedAt + MIN_RETRY - Date.now() : 0;
        if (left > 0 && newest) timer = setTimeout(() => fail(err), left);
        else fail(err);
      });
    return () => {
      newest = false;
      clearTimeout(timer);
    };
  }, [api, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const stopRetry = useCallback(() => {
    round.current++;
    setChecking(false);
  }, []);

  const login = useCallback((baseUrl: string, token: string, expires: string | null = null) => {
    const next = { baseUrl: normalizeBaseUrl(baseUrl), token: token.trim() };
    const proxy = hostedProxy();
    const gen = ++generation.current;
    const current = () => generation.current === gen;
    const before = credsRef.current;
    const savedBefore = proxy ? savedSession() : null;
    typed.current = true;
    setError(null);
    // A new way of getting data: forget what the old one gave (the cache is rebuilt, see DataProvider's key in App).
    setUser(null);
    setSnapshot(null);
    /** What was kept on this computer for the old sign-in goes; what is saved of the new one is up to the caller. */
    const take = (creds: SignIn) => {
      saveUserId(null);
      saveTokenExpiry(expires);
      void deleteSavedData();
      setKept(null);
      setUnsealing(false);
      setCreds(creds);
    };
    if (!proxy) {
      forgetSaved();
      setStatus((s) => (s === 'unreachable' ? 'loading' : s));
      take(next);
      void save(next); // sealed, in the background; storage unavailable: session-only login still works
      return;
    }
    // The sign-in there was stays saved, and good in the other tabs, until the new one has worked.
    // 'loading' takes the form away, and with it the token typed in it.
    setStatus('loading');
    setUnsealing(true);
    setCreds(null);
    const start = async () => {
      const session = await beginSession(proxy, next, current);
      if (!current()) return;
      if (session) {
        take(session);
        endSessions(sessionOf(before));
        return;
      }
      // With the token itself, once Canvas has taken it.
      await inTime(createCanvasApi({ ...next, proxyPrefix: hostedProxyPrefix(next.baseUrl, proxy) }).getProfile());
      if (!current()) return;
      take(next);
      await save(next);
      endSessions(sessionOf(before), savedBefore?.session);
    };
    start()
      .catch((err: Error) => {
        if (!current()) return;
        if (extensionInstalled()) setSkip(true);
        setKept((k) => before ?? savedBefore ?? k);
        setUnsealing(false);
        setError(err.message);
        setStatus('unauthenticated');
      })
      .finally(() => void finishEndings(proxy)); // a session that did not come to be used
  }, [save, endSessions]);

  const goBack = useCallback(() => {
    const to = savedSession() ?? kept; // another tab may have signed in since
    generation.current++;
    typed.current = false;
    setError(null);
    setKept(null);
    setStatus('loading');
    setCreds(to);
  }, [kept]);
  const resume = kept ? goBack : null;

  const source = creds || !snapshot ? 'token' : 'extension';
  const value = useMemo<AuthValue>(
    () => ({
      status,
      user,
      api,
      baseUrl: creds?.baseUrl ?? (snapshot && source === 'extension' ? baseUrlOf(snapshot) : null),
      tokenHint: creds ? ('session' in creds ? creds.hint : tokenHint(creds.token)) : null,
      error,
      startError,
      checking,
      retry,
      stopRetry,
      source,
      snapshot: source === 'extension' ? snapshot : null,
      dataVersion: snapshot ? `${snapshot.records.length}:${lastUpdatedAt(snapshot) ?? 0}:${(snapshot.appPinned ?? []).join(',')}:${snapshot.canvasHost ?? ''}` : '',
      extensionAvailable: extensionInstalled() && skip,
      enableExtension,
      login,
      resume,
      logout,
    }),
    [status, user, api, creds, snapshot, source, skip, error, startError, checking, retry, stopRetry, enableExtension, login, resume, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}

/** For components that only render when logged in. */
export function useApi(): CanvasApi {
  const { api } = useAuth();
  if (!api) throw new Error('useApi called while logged out');
  return api;
}
