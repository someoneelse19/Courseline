import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CanvasApiError } from '../api/client';
import { forgetCookieKey, seal, setKeyStore } from '../lib/tokenVault';
import { json } from '../test/fakeFetch';
import { installHosted, PROXY, SCHOOL, type Hosted } from '../test/hostedProxy';
import { AuthProvider, useAuth } from './AuthContext';

// Several tabs on courseline.app when Canvas refuses a token, and a server that does not answer: the reason
// that is given, and that nothing waits for it. (What ends then: refused.hosted.test.tsx.)

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const KEY = 'courseline.credentials';
const SAM = '1234~SAMSECRETSECRET';
const SAM_ANEW = '1234~SAMSECONDSECOND';
const ANA = '1234~ANASECRETSECRET';
const REFUSED = 'Canvas rejected the token (invalid, expired, or revoked).';
const LOGGED_OUT = 'You logged out in another tab. Sign in again to go on here.';

let h: Hosted;
let revoked: string[];
let held: Promise<void> | null; // Canvas's answers to Sam's first token for the courses wait for it
let mounted: (() => void)[];

const pause = (ms: number) => act(async () => void (await new Promise((r) => setTimeout(r, ms))));
async function settle() {
  await pause(40);
  for (let i = 0; i < 100 && /loading/.test(document.body.textContent ?? ''); i++) await pause(20);
  await pause(20);
}

async function tab(done = settle) {
  const el = document.createElement('div');
  document.body.append(el);
  const root = createRoot(el);
  let auth!: ReturnType<typeof useAuth>;
  function Probe() {
    auth = useAuth();
    return <p>{auth.status}</p>;
  }
  await act(async () => root.render(<AuthProvider><Probe /></AuthProvider>));
  await done();
  mounted.push(() => act(() => root.unmount()));
  const does = async (what: () => unknown) => {
    await act(async () => void what());
    await settle();
  };
  return {
    /** Without waiting for what follows. */
    now: (what: (a: typeof auth) => void) => act(async () => what(auth)),
    is: () => [auth.status, auth.user?.name ?? null, auth.error],
    startError: () => auth.startError,
    baseUrl: () => auth.baseUrl,
    login: (token: string, address = SCHOOL) => does(() => auth.login(address, token)),
    logout: () => does(() => auth.logout()),
    asks: () => does(() => auth.api?.getCourses().catch(() => undefined)),
  };
}
/** What a browser does in the other tabs when the saved sign-in changes. */
const noticed = async () => {
  await act(async () => void window.dispatchEvent(new StorageEvent('storage', { key: KEY })));
  await settle();
};
const sealed = async (token: string) => JSON.stringify(await seal({ baseUrl: SCHOOL, token }));

beforeEach(() => {
  localStorage.clear();
  for (const [k, v] of Object.entries({ VITE_CANVAS_BASE_URL: '', VITE_CANVAS_API_TOKEN: '', VITE_USE_DEV_PROXY: '', VITE_CANVAS_PROXY_URL: PROXY })) vi.stubEnv(k, v);
  let key: CryptoKey | undefined;
  setKeyStore({ get: async () => key, put: async (k) => void (key = k) });
  revoked = [];
  held = null;
  mounted = [];
  h = installHosted(async ({ url, headers }) => {
    const token = headers.authorization?.replace('Bearer ', '');
    if (held && token === SAM && url.pathname.endsWith('/courses')) await held;
    if (!token || ![SAM, SAM_ANEW, ANA].includes(token) || revoked.includes(token)) return json({ errors: [{ message: 'Invalid access token.' }] }, { status: 401 });
    return /\/users\/self(\/profile)?$/.test(url.pathname) ? json(token === ANA ? { id: 2, name: 'Ana' } : { id: 1, name: 'Sam' }) : json([]);
  });
});
afterEach(() => {
  for (const close of mounted) close();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  setKeyStore(null);
  forgetCookieKey();
});

describe('the other tabs say why', () => {
  it('Canvas refused the token', async () => {
    const [a, b, c] = [await tab(), await tab(), await tab()];
    await a.login(SAM);
    await noticed();
    // Tabs opened on it:
    const [d, e] = [await tab(), await tab()];
    revoked = [SAM];
    await d.asks();
    expect(d.is()).toEqual(['unauthenticated', null, REFUSED]);
    await noticed();
    expect([a.is(), e.is()]).toEqual([['unauthenticated', null, REFUSED], ['unauthenticated', null, REFUSED]]);
    expect([b.is()[2], c.is()[2]]).toEqual([null, null]); // never signed in
  });

  it('also when a request finds it out', async () => {
    const a = await tab();
    await a.login(SAM);
    const b = await tab();
    revoked = [SAM];
    await a.asks();
    await b.asks();
    expect(b.is()).toEqual(['unauthenticated', null, REFUSED]);
  });

  it('a log out stays one, also after an earlier refusal', async () => {
    const a = await tab();
    await a.login(SAM);
    revoked = [SAM];
    await a.asks();
    await a.login(ANA);
    const b = await tab();
    await a.logout();
    await noticed();
    expect(b.is()).toEqual(['unauthenticated', null, LOGGED_OUT]);
  });

  it('to a tab that was just moving the same saved token', async () => {
    localStorage.setItem(KEY, await sealed(SAM));
    h.env = {};
    const a = await tab();
    const ask = globalThis.fetch;
    let go = () => {};
    const held = new Promise<void>((r) => (go = r));
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      const res = await ask(url, init);
      if (new URL(url).pathname === '/session') await held;
      return res;
    });
    const b = await tab(() => pause(60));
    revoked = [SAM];
    await a.asks();
    go();
    await settle();
    expect(b.is()).toEqual(['unauthenticated', null, REFUSED]);
  });
});

it('a late refusal of the session before does not end the newer one this tab has gone on with', async () => {
  const a = await tab();
  await a.login(SAM);
  const b = await tab();
  let go = () => {};
  held = new Promise<void>((r) => (go = r));
  let late: unknown;
  await a.now((auth) => void auth.api!.getCourses().catch((e: unknown) => (late = e)));
  await pause(30);
  await b.login(SAM_ANEW);
  await a.asks(); // finds its session gone, and goes on with the new one
  const saved = localStorage.getItem(KEY);
  revoked = [SAM];
  go();
  await settle();
  expect((late as CanvasApiError).message).toBe(REFUSED); // it did come
  expect([a.is(), b.is()]).toEqual([['authenticated', 'Sam', null], ['authenticated', 'Sam', null]]);
  expect([localStorage.getItem(KEY), h.jar.size]).toEqual([saved, 1]);
  revoked = [SAM, SAM_ANEW];
  await a.asks();
  expect(a.is()).toEqual(['unauthenticated', null, REFUSED]); // its own still does
});

describe('a server that does not answer', () => {
  /** The browser's locks; limits of seconds are cut to a hundredth. */
  function quick() {
    let before: Promise<unknown> = Promise.resolve();
    const request = (_: string, options: { signal?: AbortSignal } | (() => Promise<unknown>), work?: () => Promise<unknown>) => {
      const [signal, run] = typeof options === 'function' ? [undefined, options] : [options.signal, work!];
      const calledOff = new Promise<never>((_ok, no) => signal?.addEventListener('abort', () => no(signal.reason)));
      const mine = before.then(() => (signal?.aborted ? undefined : run()));
      before = mine.catch(() => undefined);
      return Promise.race([mine, calledOff]);
    };
    vi.stubGlobal('navigator', Object.create(navigator, { locks: { value: { request } }, onLine: { value: true } }));
    const wait = globalThis.setTimeout;
    vi.stubGlobal('setTimeout', (f: () => void, ms = 0, ...more: []) => wait(f, ms >= 4000 ? ms / 100 : ms, ...more));
  }
  /** Requests of this kind to the proxy get no answer until they are called off. */
  function hangs(method: string) {
    const ask = globalThis.fetch;
    vi.stubGlobal('fetch', (url: string, init?: RequestInit) =>
      new URL(url).pathname === '/session' && (init?.method ?? 'GET') === method
        ? new Promise((_, no) => init!.signal!.addEventListener('abort', () => no(new DOMException('aborted', 'AbortError'))))
        : ask(url, init),
    );
    return () => vi.stubGlobal('fetch', ask);
  }

  it('to a log out: signing in again in the only tab does not wait for it, and the cookie goes later', async () => {
    quick();
    const t = await tab();
    await t.login(SAM);
    const again = hangs('DELETE');
    await t.now((a) => a.logout());
    // More that wants to tidy up, and waits behind it.
    for (let i = 0; i < 3; i++) document.dispatchEvent(new Event('visibilitychange'));
    await t.login(ANA);
    expect(t.is()).toEqual(['authenticated', 'Ana', null]);
    expect([h.jar.size, localStorage.getItem('courseline.session-end')]).toEqual([2, expect.any(String)]);
    again();
    await pause(200);
    await act(async () => void window.dispatchEvent(new Event('online')));
    await settle();
    expect([h.jar.size, localStorage.getItem('courseline.session-end')]).toEqual([1, null]);
    await t.asks();
    expect(t.is()).toEqual(['authenticated', 'Ana', null]);
  });

  it('is not the student’s connection, and without one it is', async () => {
    const t = await tab();
    h.serverDown = true;
    await t.login(SAM);
    expect(t.is()).toEqual(['unauthenticated', null, 'Courseline’s server cannot be reached right now. Your connection works. Try again shortly.']);
    h.offline = true;
    await t.login(SAM);
    expect(t.is()[2]).toBe('Could not reach Canvas. Check the Canvas address and your connection, then try again.');
  });

  it('is said so when it is only late', async () => {
    quick();
    const t = await tab();
    hangs('POST');
    await t.now((a) => a.login(SCHOOL, SAM));
    await pause(400);
    expect(t.is()[2]).toBe('No answer came in time. Your connection works: the delay is at Canvas or at Courseline’s server. Try again shortly.');
  });

  it('at the start keeps the student signed in, with the same reason', async () => {
    const t = await tab();
    await t.login(SAM);
    h.serverDown = true;
    const next = await tab();
    expect(next.is()[0]).toBe('unreachable');
    expect((next.startError() as CanvasApiError).reach).toBe('connected');
    expect(next.startError()!.message).toContain('Courseline’s server cannot be reached');
  });
});

it('a course link pasted as the Canvas address: only the site’s address is kept, also from before', async () => {
  const link = `${SCHOOL}/courses/12/assignments?view=all#top`;
  const t = await tab();
  await t.login(SAM, link);
  expect([t.is()[0], t.baseUrl()]).toEqual(['authenticated', SCHOOL]);
  expect(JSON.parse(localStorage.getItem(KEY)!)).toMatchObject({ v: 3, baseUrl: SCHOOL });
  localStorage.setItem(KEY, JSON.stringify({ ...(JSON.parse(localStorage.getItem(KEY)!) as object), baseUrl: link }));
  expect((await tab()).baseUrl()).toBe(SCHOOL);
  h.env = {};
  localStorage.setItem(KEY, JSON.stringify(await seal({ baseUrl: link, token: SAM })));
  const old = await tab();
  expect([old.is()[0], old.baseUrl()]).toEqual(['authenticated', SCHOOL]);
});
