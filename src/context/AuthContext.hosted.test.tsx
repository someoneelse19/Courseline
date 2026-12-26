import { act, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { saveUserId, savedUserId } from '../lib/savedUser';
import { forgetCookieKey, seal, setKeyStore } from '../lib/tokenVault';
import { setLanguage } from '../i18n';
import { TOKEN_EXPIRY_KEY } from '../lib/tokenExpiry';
import { json } from '../test/fakeFetch';
import { installHosted, PROXY, SCHOOL, testKey, type Hosted } from '../test/hostedProxy';
import { AuthProvider, useAuth } from './AuthContext';
import { LanguageProvider } from './LanguageContext';
import { PullProvider } from './PullContext';
import { ThemeProvider } from './ThemeContext';

// Signing in where the hosted proxy keeps the token (courseline.app): the real proxy, a browser that keeps its cookie,
// and a fake Canvas (test/hostedProxy.ts).

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 }); // settle() says first what is still waiting

const KEY = 'courseline.credentials';
const ENDING = 'courseline.session-end';
const SAM = '1234~SAMSECRETSECRET';
const ANA = '1234~ANASECRETSECRET';

let h: Hosted;
let revoked: string[];
let typed: string;
let mounted: (() => void)[];
let auth: ReturnType<typeof useAuth>;

function Probe() {
  const a = useAuth();
  auth = a;
  return (
    <div>
      <p>{[a.status, a.user?.name ?? '-', a.tokenHint ?? '-'].join('|')}</p>
      <output>{a.error}</output>
      <button onClick={() => a.login(SCHOOL, typed)}>login</button>
      <button onClick={a.logout}>logout</button>
      <button onClick={() => void a.api?.getCourses().catch(() => undefined)}>courses</button>
      <button onClick={a.retry}>retry</button>
      {a.resume && <button onClick={a.resume}>back</button>}
    </div>
  );
}

/** Until no tab is waiting any more, and what follows from that is done; fails, with what the tabs say, if that never comes. */
async function settle() {
  const pause = (ms: number) => act(async () => void (await new Promise((r) => setTimeout(r, ms))));
  await pause(40);
  const waiting = () => /loading|Signing in/.test(document.body.textContent ?? '');
  for (let i = 0; i < 400 && waiting(); i++) await pause(20);
  if (waiting()) throw new Error(`Still waiting. The tabs say: ${[...document.body.children].map((tab) => tab.textContent).join(' / ')}`);
  await pause(20);
}

/** One tab. Tabs share the storage and the cookie, as in a browser. */
async function tab() {
  const el = document.createElement('div');
  document.body.append(el);
  const root = createRoot(el);
  await act(async () => root.render(<StrictMode><AuthProvider><Probe /></AuthProvider></StrictMode>));
  await settle();
  const close = () => act(() => root.unmount());
  mounted.push(close);
  return {
    text: () => el.querySelector('p')?.textContent,
    error: () => el.querySelector('output')?.textContent,
    press: async (label: string) => {
      await act(async () => [...el.querySelectorAll('button')].find((b) => b.textContent === label)!.click());
      await settle();
    },
    close: () => {
      close();
      mounted = mounted.filter((c) => c !== close);
    },
  };
}

const canvasAuths = () => new Set(h.canvas.map((c) => c.headers.get('Authorization')));
/** Everything the page's scripts can read that stays: storage, cookies. */
const kept = () => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.cookie]);

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.stubEnv('VITE_CANVAS_BASE_URL', '');
  vi.stubEnv('VITE_CANVAS_API_TOKEN', '');
  vi.stubEnv('VITE_USE_DEV_PROXY', '');
  vi.stubEnv('VITE_CANVAS_PROXY_URL', PROXY);
  let key: CryptoKey | undefined;
  setKeyStore({ get: async () => key, put: async (k) => void (key = k) });
  revoked = [];
  typed = SAM;
  mounted = [];
  h = installHosted(({ url, headers }) => {
    const token = headers.authorization?.replace('Bearer ', '');
    if (!token || ![SAM, ANA].includes(token) || revoked.includes(token)) return json({ errors: [{ message: 'Invalid access token.' }] }, { status: 401 });
    const me = token === SAM ? { id: 1, name: 'Sam' } : { id: 2, name: 'Ana' };
    return /\/users\/self(\/profile)?$/.test(url.pathname) ? json(me) : json([]);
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

describe('signing in', () => {
  it('leaves the token in the cookie only, and signs in with it on the next visit', async () => {
    const first = await tab();
    await first.press('login');
    expect(first.text()).toBe('authenticated|Sam|1234~SAMSE');
    expect(h.cookie).toContain('__Host-courseline-');
    expect(kept()).not.toContain('SAMSECRET');
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({ v: 3, baseUrl: SCHOOL, session: expect.any(String), hint: '1234~SAMSE', at: expect.any(Number) });
    expect(JSON.stringify(auth)).not.toContain('SAMSECRET');
    expect(localStorage.getItem(ENDING)).toBeNull();
    // The token crossed once, in the sign-in itself.
    expect(h.asked.filter((r) => (JSON.stringify([...r.headers]) + r.body).includes('SAMSECRET')).map((r) => `${r.method} ${r.url.pathname}`)).toEqual(['POST /session']);
    first.close();

    h.asked = [];
    const second = await tab();
    expect(second.text()).toBe('authenticated|Sam|1234~SAMSE');
    expect(h.asked.some((r) => r.headers.has('Authorization') || r.url.pathname === '/session')).toBe(false);
  });

  it('says what Canvas said of a token it refuses, and keeps nothing', async () => {
    typed = '1234~WRONG';
    const t = await tab();
    await t.press('login');
    expect(t.text()).toBe('unauthenticated|-|-');
    expect(t.error()).toBe('Canvas rejected the token (invalid, expired, or revoked).');
    expect([h.cookie, localStorage.getItem(KEY)]).toEqual([null, null]);
  });

  it('takes the place of the sign-in before it', async () => {
    const t = await tab();
    await t.press('login');
    typed = ANA;
    await t.press('login');
    expect(t.text()).toBe('authenticated|Ana|1234~ANASE');
    h.canvas = [];
    await t.press('courses');
    expect([...canvasAuths()]).toEqual([`Bearer ${ANA}`]);
    expect(h.jar.size).toBe(1);
    expect(localStorage.getItem(ENDING)).toBeNull();
  });

  it('says in the student’s language what is wrong with the address', async () => {
    setLanguage('es');
    try {
      const t = await tab();
      for (const address of ['nonsense', 'two words', 'localhost']) {
        act(() => auth.login(address, SAM));
        await settle();
        expect([address, t.error()]).toEqual([address, 'Courseline no conoce ningún Canvas en esta dirección. Compruébala: es parecida a tuescuela.instructure.com.']);
      }
      typed = 'two words';
      await t.press('login');
      const said = t.error();
      h.oldWorker = true;
      typed = '1234~é';
      await t.press('login');
      expect(t.error()).toBe(said);
      expect(t.error()).toBe('Eso no parece un token de acceso. Cópialo de nuevo desde Canvas, sin espacios.');
    } finally {
      setLanguage('en');
    }
  });

  it.each([
    ['a proxy without its key', () => (h.env = {})],
    ['an older proxy', () => (h.oldWorker = true)],
    ['a browser that refuses the cookie', () => (h.refusesCookies = true)],
  ])('goes on as before with %s', async (_what, set) => {
    set();
    const t = await tab();
    await t.press('login');
    expect(t.text()).toBe('authenticated|Sam|1234~SAMSE');
    expect(JSON.parse(localStorage.getItem(KEY)!)).toMatchObject({ v: 2 });
    expect(kept()).not.toContain('SAMSECRET');
    t.close();
    expect((await tab()).text()).toBe('authenticated|Sam|1234~SAMSE');
  });

  it.each([
    ['no connection', () => (h.offline = true)],
    ['a server error at the question', () => (h.broken = (p) => (p === '/session' ? new Response('', { status: 502 }) : undefined))],
    ['a server error at the sign-in', () => (h.broken = (p, m) => (p === '/session' && m === 'POST' ? new Response('', { status: 503 }) : undefined))],
    ['a server error at the first use', () => (h.broken = (p) => (p.endsWith('/users/self') ? new Response('', { status: 502 }) : undefined))],
  ])('does not fall back to the old way for %s', async (_what, set) => {
    const t = await tab();
    set();
    await t.press('login');
    expect(t.text()).toBe('unauthenticated|-|-');
    expect(t.error()).not.toBe('');
    expect(localStorage.getItem(KEY)).toBeNull();
    expect(h.asked.some((r) => r.headers.has('Authorization'))).toBe(false);
    // Whatever came of it is ended as soon as that can be.
    h.offline = false;
    h.broken = null;
    await act(async () => void window.dispatchEvent(new Event('online')));
    await settle();
    expect([h.cookie, localStorage.getItem(ENDING)]).toEqual([null, null]);
  });
});

describe('a student signed in before this', () => {
  const sealed = async () => localStorage.setItem(KEY, JSON.stringify(await seal({ baseUrl: SCHOOL, token: SAM })));
  const version = () => (JSON.parse(localStorage.getItem(KEY)!) as { v?: number }).v;

  it('is moved to the cookie without noticing', async () => {
    await sealed();
    saveUserId(1);
    const t = await tab();
    expect(t.text()).toBe('authenticated|Sam|1234~SAMSE');
    expect(version()).toBe(3);
    expect(savedUserId()).toBe('1');
    h.asked = [];
    await t.press('courses');
    expect(h.asked.every((r) => r.headers.has('X-Courseline-Session') && !r.headers.has('Authorization'))).toBe(true);
  });

  it('is moved from a token saved in plain text too', async () => {
    localStorage.setItem(KEY, JSON.stringify({ baseUrl: SCHOOL, token: SAM }));
    expect((await tab()).text()).toBe('authenticated|Sam|1234~SAMSE');
    expect(version()).toBe(3);
    expect(kept()).not.toContain('SAMSECRET');
  });

  it.each([
    ['the proxy has no key', () => (h.env = {})],
    ['the proxy is an older one', () => (h.oldWorker = true)],
    ['the browser refuses the cookie', () => (h.refusesCookies = true)],
    ['the sign-in fails', () => (h.broken = (p) => (p === '/session' ? new Response('', { status: 502 }) : undefined))],
    ['the first use of the cookie fails', () => (h.broken = (p) => (p.endsWith('/users/self') ? new Response('', { status: 502 }) : undefined))],
  ])('stays signed in with the sealed token when %s', async (_what, set) => {
    await sealed();
    set();
    expect((await tab()).text()).toBe('authenticated|Sam|1234~SAMSE');
    expect(version()).toBe(2);
    expect(h.cookie).toBeNull(); // nothing half-made is left behind
  });

  it('stays signed in without a connection, and is moved at a later start', async () => {
    await sealed();
    h.offline = true;
    const t = await tab();
    expect(t.text()).toBe('unreachable|-|1234~SAMSE');
    expect(version()).toBe(2);
    t.close();
    h.offline = false;
    await tab();
    expect(version()).toBe(3);
  });

  it('is told when Canvas no longer takes the token', async () => {
    await sealed();
    revoked = [SAM];
    const t = await tab();
    expect(t.text()).toBe('unauthenticated|-|-');
    expect(t.error()).toBe('Canvas rejected the token (invalid, expired, or revoked).');
    expect(localStorage.getItem(KEY)).toBeNull();
  });
});

describe('when the sign-in is gone', () => {
  it('asks to sign in again when the cookie is, and not for a server without its key', async () => {
    const t = await tab();
    await t.press('login');
    h.env = {};
    await t.press('courses');
    expect(t.text()).toBe('authenticated|Sam|1234~SAMSE');
    h.env = { TOKEN_KEY: testKey(9) }; // another key, and the old one not kept
    await t.press('courses');
    expect(t.text()).toBe('unauthenticated|-|-');
    expect(t.error()).toBe('This browser no longer has your sign-in. Sign in again with your token.');
    expect(h.cookie).toBeNull();
  });

  it('asks to at the start too', async () => {
    const t = await tab();
    await t.press('login');
    t.close();
    h.jar.clear();
    const again = await tab();
    expect(again.text()).toBe('unauthenticated|-|-');
    expect(again.error()).toBe('This browser no longer has your sign-in. Sign in again with your token.');
  });

  it('says so of a revoked token as before, and clears the cookie', async () => {
    const t = await tab();
    await t.press('login');
    revoked = [SAM];
    await t.press('courses');
    expect([t.text(), h.cookie]).toEqual(['unauthenticated|-|-', null]);
    expect(t.error()).toBe('Canvas rejected the token (invalid, expired, or revoked).');
  });

  // A way back must never end on "You are still signed in" with no way forward.
  it.each([
    ['put back to an older one', () => (h.oldWorker = true)],
    ['left without its key', () => (h.env = {})],
  ])('still lets a student sign in with a token after the proxy is %s', async (_what, set) => {
    const t = await tab();
    await t.press('login');
    t.close();
    set();
    const again = await tab();
    expect(again.text()).toBe('unreachable|-|1234~SAMSE');
    expect(localStorage.getItem(KEY)).toContain('"v":3');
    await again.press('login');
    expect(again.text()).toBe('authenticated|Sam|1234~SAMSE');
    expect(localStorage.getItem(KEY)).toContain('"v":2');
    // Once the proxy is right again, the old cookie goes and the token moves.
    h.oldWorker = false;
    h.env = { TOKEN_KEY: testKey(7) };
    again.close();
    expect((await tab()).text()).toBe('authenticated|Sam|1234~SAMSE');
    expect(localStorage.getItem(KEY)).toContain('"v":3');
  });
});

describe('logging out', () => {
  it('clears the cookie', async () => {
    const t = await tab();
    await t.press('login');
    await t.press('logout');
    expect([t.text(), h.cookie, localStorage.getItem(KEY), localStorage.getItem(ENDING)]).toEqual(['unauthenticated|-|-', null, null, null]);
  });

  it('without a connection logs out at once, and clears the cookie before anything else is sent', async () => {
    const t = await tab();
    await t.press('login');
    h.offline = true;
    await t.press('logout');
    expect(t.text()).toBe('unauthenticated|-|-');
    expect(localStorage.getItem(KEY)).toBeNull();
    expect(h.cookie).not.toBeNull();
    t.close();
    expect((await tab()).text()).toBe('unauthenticated|-|-'); // closed and opened again, still offline
    h.offline = false;
    h.asked = [];
    await act(async () => void window.dispatchEvent(new Event('online')));
    await settle();
    expect(h.asked[0]).toMatchObject({ method: 'DELETE' });
    expect([h.cookie, localStorage.getItem(ENDING)]).toEqual([null, null]);
  });

  it('waits for a renewal under way, so that the cookie stays gone', async () => {
    const t = await tab();
    await t.press('login');
    const age = () => localStorage.setItem(KEY, JSON.stringify({ ...JSON.parse(localStorage.getItem(KEY)!), at: 1 }));
    const renewals = () => h.asked.filter((r) => r.method === 'GET' && r.url.pathname === '/session' && r.headers.has('X-Courseline-Session')).length;
    const look = () => act(async () => void document.dispatchEvent(new Event('visibilitychange')));
    await look();
    await settle();
    expect(renewals()).toBe(0); // set a moment ago
    age();
    await look();
    await look();
    await settle();
    expect(renewals()).toBe(1);
    expect(t.text()).toBe('authenticated|Sam|1234~SAMSE');
    age();
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      auth.logout();
    });
    await settle();
    expect([t.text(), h.cookie, localStorage.getItem(KEY), localStorage.getItem(ENDING)]).toEqual(['unauthenticated|-|-', null, null, null]);
  });
});

describe('a sign-in that does not come about leaves the one before it alone', () => {
  const lost = (path: string, method: string) => () => {
    // The answer gets lost after the other end did its work.
    const real = globalThis.fetch;
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      const res = await real(url, init);
      if (new URL(url).pathname.endsWith(path) && (init?.method ?? 'GET') === method) throw new TypeError('Failed to fetch');
      return res;
    });
    return () => vi.stubGlobal('fetch', real);
  };
  const during = (set: () => void, undo: () => void) => () => (set(), undo);

  it.each([
    ['a wrong token', during(() => (typed = '1234~WRONG'), () => {})],
    ['a wrong token and a proxy without its key', during(() => ((typed = '1234~WRONG'), (h.env = {})), () => (h.env = { TOKEN_KEY: testKey(7) }))],
    ['a wrong token and an older proxy', during(() => ((typed = '1234~WRONG'), (h.oldWorker = true)), () => (h.oldWorker = false))],
    ['a wrong token and a browser that refuses the cookie', during(() => ((typed = '1234~WRONG'), (h.refusesCookies = true)), () => (h.refusesCookies = false))],
    ['no connection', during(() => (h.offline = true), () => (h.offline = false))],
    ['the proxy failing', during(() => (h.broken = (_p, m) => (m === 'POST' ? new Response('', { status: 502 }) : undefined)), () => (h.broken = null))],
    ['the answer to the sign-in lost', lost('/session', 'POST')],
    ['the first use of the new cookie failing', lost('/users/self', 'GET')],
  ])('%s', async (_what, set) => {
    const a = await tab();
    const b = await tab(); // still on the form
    act(() => auth.login(SCHOOL, SAM, '2027-01-10')); // in b
    await settle();
    await a.close();
    const other = await tab(); // signed in as Sam
    const saved = localStorage.getItem(KEY);
    expect(other.text()).toBe('authenticated|Sam|1234~SAMSE');

    typed = ANA;
    const undo = set();
    await b.press('login');
    undo();
    expect(b.text()).toBe('unauthenticated|-|-');
    expect(b.error()).not.toBe('');
    expect(localStorage.getItem(KEY)).toBe(saved);
    expect(localStorage.getItem(TOKEN_EXPIRY_KEY)).toBe('2027-01-10');
    expect(savedUserId()).toBe('1');

    h.canvas = [];
    await other.press('courses');
    expect(other.text()).toBe('authenticated|Sam|1234~SAMSE');
    expect([...canvasAuths()]).toEqual([`Bearer ${SAM}`]);
    await b.press('back');
    expect(b.text()).toBe('authenticated|Sam|1234~SAMSE');
    // Nothing of the failed one is left.
    await act(async () => void window.dispatchEvent(new Event('online')));
    await settle();
    expect([h.jar.size, localStorage.getItem(ENDING)]).toEqual([1, null]);
  });

  it('also when the page is closed halfway', async () => {
    let giveUp = (_: Error) => {};
    const t = await tab();
    await t.press('login');
    const real = globalThis.fetch;
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      const res = await real(url, init);
      return init?.method === 'POST' ? new Promise((_, no) => (giveUp = no)) : res;
    });
    await act(async () => auth.login(SCHOOL, ANA));
    await new Promise((r) => setTimeout(r, 50));
    expect(h.jar.size).toBe(2);
    t.close();
    // A new page has a chain of its own; here the old one still waits for its answer.
    vi.resetModules();
    vi.stubGlobal('fetch', real);
    const { tendSession } = await import('./hostedSignIn');
    await tendSession(PROXY);
    expect([h.jar.size, localStorage.getItem(ENDING)]).toEqual([1, null]);
    giveUp(new Error('closed'));
    expect((await tab()).text()).toBe('authenticated|Sam|1234~SAMSE');
  });
});

describe('a log out in another tab wins', () => {
  /** Holds the answer to the sign-in until `go` is called. */
  function slow(path: string, method: string) {
    let go = () => {};
    const held = new Promise<void>((r) => (go = r));
    const real = globalThis.fetch;
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      const res = await real(url, init);
      if (new URL(url).pathname.endsWith(path) && (init?.method ?? 'GET') === method) await held;
      return res;
    });
    return async () => {
      await act(async () => go());
      await settle();
      vi.stubGlobal('fetch', real);
    };
  }
  const nobody = async (t: Awaited<ReturnType<typeof tab>>) => {
    expect([t.text(), t.error()]).toEqual(['unauthenticated|-|-', 'You logged out in another tab. Sign in again to go on here.']);
    expect([localStorage.getItem(KEY), h.jar.size, localStorage.getItem(ENDING)]).toEqual([null, 0, null]);
    expect((await tab()).text()).toBe('unauthenticated|-|-');
  };
  const begun = () => act(async () => void (await new Promise((r) => setTimeout(r, 60))));

  it.each([['/session', 'POST'], ['/users/self', 'GET']])('over a saved token being moved (%s %s)', async (path, method) => {
    h.env = {};
    const a = await tab();
    await a.press('login'); // the old way
    h.env = { TOKEN_KEY: testKey(7) };
    const go = slow(path, method);
    const el = document.createElement('div');
    document.body.append(el);
    const root = createRoot(el);
    mounted.push(() => act(() => root.unmount()));
    await act(async () => root.render(<AuthProvider><Probe /></AuthProvider>));
    await begun();
    await act(async () => [...document.querySelectorAll('button')].find((b) => b.textContent === 'logout')!.click()); // in a
    await go();
    await nobody({ text: () => el.querySelector('p')?.textContent, error: () => el.querySelector('output')?.textContent } as never);
  });

  it.each([
    ['handing the token over', '/session', 'POST', true, false],
    ['trying the cookie', '/users/self', 'GET', true, false],
    ['a proxy that keeps no tokens', '/session', 'GET', false, false],
    ['a proxy that keeps no tokens, the token saved as it was long ago', '/session', 'GET', false, true],
  ])('over a move also from a tab on the older app, which only deletes the saved token: %s', async (_what, path, method, key, plain) => {
    localStorage.setItem(KEY, JSON.stringify(plain ? { baseUrl: SCHOOL, token: SAM } : await seal({ baseUrl: SCHOOL, token: SAM })));
    if (!key) h.env = {};
    const go = slow(path, method);
    const el = document.createElement('div');
    document.body.append(el);
    const root = createRoot(el);
    mounted.push(() => act(() => root.unmount()));
    await act(async () => root.render(<AuthProvider><Probe /></AuthProvider>));
    await begun();
    localStorage.removeItem(KEY);
    await go();
    await nobody({ text: () => el.querySelector('p')?.textContent, error: () => el.querySelector('output')?.textContent } as never);
  });

  it.each([
    ['', '/session', 'POST', () => {}],
    ['the old way', '/users/self/profile', 'GET', () => (h.env = {})],
  ])('over a sign-in under way %s', async (_way, path, method, set) => {
    const a = await tab();
    const b = await tab();
    await a.press('login');
    set();
    const go = slow(path, method);
    typed = ANA;
    const [, inB] = [...document.querySelectorAll('button')].filter((x) => x.textContent === 'login');
    await act(async () => inB.click());
    await begun();
    await act(async () => [...document.querySelectorAll('button')].find((x) => x.textContent === 'logout')!.click());
    await go();
    h.env = { TOKEN_KEY: testKey(7) };
    await act(async () => void window.dispatchEvent(new Event('online')));
    await settle();
    await nobody(b);
  });
});

describe('a log out in a tab still on the older app, which deletes only the saved sign-in', () => {
  const oldAppLogsOut = async () => {
    localStorage.removeItem(KEY);
    await act(async () => void window.dispatchEvent(new StorageEvent('storage', { key: KEY })));
    await settle();
  };

  it('ends the session of a tab that is looked at', async () => {
    const t = await tab();
    await t.press('login');
    await oldAppLogsOut();
    expect([t.text(), t.error(), h.jar.size]).toEqual(['unauthenticated|-|-', 'You logged out in another tab. Sign in again to go on here.', 0]);
  });

  it('ends it in the background too, and shows it once looked at', async () => {
    const t = await tab();
    await t.press('login');
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    await oldAppLogsOut();
    expect([t.text(), h.jar.size]).toEqual(['authenticated|Sam|1234~SAMSE', 0]);
    // Other tabs do the same, and what each writes down reaches this one: it does not start over.
    h.asked = [];
    for (const key of [ENDING, KEY]) await act(async () => void window.dispatchEvent(new StorageEvent('storage', { key })));
    await settle();
    expect(h.asked.filter((a) => a.method === 'DELETE')).toEqual([]);
    hidden.mockRestore();
    await act(async () => void document.dispatchEvent(new Event('visibilitychange')));
    await settle();
    expect(t.text()).toBe('unauthenticated|-|-');
  });

  it('is not seen where the browser never kept the sign-in', async () => {
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });
    const t = await tab();
    await t.press('login');
    await act(async () => void window.dispatchEvent(new Event('focus')));
    await settle();
    expect(t.text()).toBe('authenticated|Sam|1234~SAMSE');
    set.mockRestore();
  });
});

describe('while another tab has the turn and does not give it back (a phone froze it)', () => {
  /** Navigator.locks with someone else's turn, which `free` ends. Limits of seconds are cut short here. */
  function frozen() {
    let free = () => {};
    let before: Promise<unknown> = new Promise<void>((done) => (free = done));
    const request = (_: string, { signal }: { signal: AbortSignal }, work: () => Promise<unknown>) => {
      const calledOff = new Promise<never>((_ok, no) => signal.addEventListener('abort', () => no(signal.reason)));
      const mine = before.then(() => (signal.aborted ? undefined : work()));
      before = mine.catch(() => undefined);
      return Promise.race([mine, calledOff]);
    };
    vi.stubGlobal('navigator', Object.create(navigator, { locks: { value: { request } } }));
    const real = globalThis.setTimeout;
    vi.stubGlobal('setTimeout', (f: () => void, ms = 0, ...more: []) => real(f, ms >= 8000 && ms <= 10_000 ? ms / 100 : ms, ...more));
    return () => free();
  }

  it('gives the form back, saying why, and changes nothing', async () => {
    const free = frozen();
    const t = await tab();
    await t.press('login');
    expect([t.text(), t.error()]).toEqual(['unauthenticated|-|-', 'Courseline is busy in another tab. Close its other tabs, then try again.']);
    free();
    await settle();
    expect([h.asked, h.cookie, localStorage.getItem(KEY)]).toEqual([[], null, null]);
    await t.press('login');
    expect(t.text()).toBe('authenticated|Sam|1234~SAMSE');
  });

  it('goes on with a token saved before', async () => {
    localStorage.setItem(KEY, JSON.stringify(await seal({ baseUrl: SCHOOL, token: SAM })));
    frozen();
    const t = await tab();
    expect(t.text()).toBe('authenticated|Sam|1234~SAMSE');
    expect([h.cookie, localStorage.getItem(KEY)?.includes('"v":2')]).toEqual([null, true]);
  });

  it('logs out at once, and the cookie goes when the turn comes', async () => {
    const t = await tab();
    await t.press('login');
    const free = frozen();
    await t.press('logout');
    expect([t.text(), localStorage.getItem(KEY)]).toEqual(['unauthenticated|-|-', null]);
    await act(async () => void (await new Promise((r) => setTimeout(r, 150)))); // it has given up
    expect([h.jar.size, localStorage.getItem(ENDING)]).toEqual([1, expect.any(String)]);
    free();
    await act(async () => void window.dispatchEvent(new Event('online')));
    await settle();
    expect([h.jar.size, localStorage.getItem(ENDING)]).toEqual([0, null]);
  });
});

describe('two tabs', () => {
  it.each([
    ['the browser refuses the cookie', () => (h.refusesCookies = true)],
    ['the proxy lost its key', () => (h.env = {})],
  ])('another student signs in the old way when %s: the old session ends, and no tab shows the first student', async (_what, set) => {
    const a = await tab();
    await a.press('login');
    const b = await tab();
    set();
    typed = ANA;
    await b.press('login');
    expect(b.text()).toBe('authenticated|Ana|1234~ANASE');
    expect(localStorage.getItem(KEY)).toContain('"v":2');
    h.env = { TOKEN_KEY: testKey(7) };
    h.refusesCookies = false;
    await act(async () => void window.dispatchEvent(new Event('online')));
    await settle();
    expect([h.cookie, localStorage.getItem(ENDING)]).toEqual([null, null]);
    h.canvas = [];
    await a.press('courses');
    expect(a.text()).toBe('authenticated|Ana|1234~ANASE');
    expect([...canvasAuths()]).toEqual([`Bearer ${ANA}`]);
    expect(b.text()).toBe('authenticated|Ana|1234~ANASE');
    expect(localStorage.getItem(KEY)).toContain('"v":2');
  });

  it('go on when the same student signs in again', async () => {
    const a = await tab();
    await a.press('login');
    const b = await tab();
    await b.press('login');
    await a.press('courses');
    expect([a.text(), b.text(), h.jar.size]).toEqual(['authenticated|Sam|1234~SAMSE', 'authenticated|Sam|1234~SAMSE', 1]);
  });

  it('go on as the student who signed in last', async () => {
    const a = await tab();
    await a.press('login');
    const b = await tab();
    expect(b.text()).toBe('authenticated|Sam|1234~SAMSE');
    typed = ANA;
    await b.press('login');
    h.canvas = [];
    await a.press('courses');
    expect(a.text()).toBe('authenticated|Ana|1234~ANASE');
    expect([...canvasAuths()]).toEqual([`Bearer ${ANA}`]);
    expect(b.text()).toBe('authenticated|Ana|1234~ANASE');
  });

  it('are both signed out by one', async () => {
    const a = await tab();
    await a.press('login');
    const b = await tab();
    await a.press('logout');
    await b.press('courses');
    expect(b.text()).toBe('unauthenticated|-|-');
  });

  it('move a saved token once', async () => {
    localStorage.setItem(KEY, JSON.stringify(await seal({ baseUrl: SCHOOL, token: SAM })));
    const el = document.createElement('div');
    document.body.append(el);
    const root = createRoot(el);
    mounted.push(() => act(() => root.unmount()));
    await act(async () => root.render([1, 2].map((n) => <AuthProvider key={n}><Probe /></AuthProvider>)));
    await settle();
    expect([...el.querySelectorAll('p')].map((p) => p.textContent)).toEqual(['authenticated|Sam|1234~SAMSE', 'authenticated|Sam|1234~SAMSE']);
    expect(h.asked.filter((r) => r.method === 'POST' && r.url.pathname === '/session')).toHaveLength(1);
  });
});

describe('tabs that load together with a saved token, when the move does not come about', () => {
  const plain = async () => ({ baseUrl: SCHOOL, token: SAM });
  /** Under the IndexedDB key only, as it was saved for a while. */
  const oneKey = async () => {
    const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    setKeyStore({ get: async () => key, put: async () => {} });
    const text = new TextEncoder();
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: text.encode(SCHOOL) }, key, text.encode(SAM));
    const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
    return { v: 1, baseUrl: SCHOOL, iv: b64(iv), token: b64(new Uint8Array(data)) };
  };
  /** Each answer of the proxy's /session takes `ms`; limits of seconds are cut to a hundredth. */
  function slowly(ms: number) {
    const [ask, wait] = [globalThis.fetch, globalThis.setTimeout];
    vi.stubGlobal('setTimeout', (f: () => void, t = 0, ...more: []) => wait(f, t >= 8000 && t <= 10_000 ? t / 100 : t, ...more));
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      const res = await ask(url, init);
      if (new URL(url).pathname === '/session') await new Promise<void>((r) => wait(r, ms));
      return res;
    });
  }
  const noKey = () => {
    h.env = {};
    slowly(20);
  };
  const tooSlow = () => slowly(95);

  /** `n` tabs opened one just after the other. */
  async function together(n: number) {
    const all: HTMLElement[] = [];
    for (let i = 0; i < n; i++) {
      const el = document.createElement('div');
      document.body.append(el);
      const root = createRoot(el);
      mounted.push(() => act(() => root.unmount()));
      await act(async () => root.render(<AuthProvider><Probe /></AuthProvider>));
      all.push(el);
      await act(async () => void (await new Promise((r) => setTimeout(r, 15))));
    }
    await settle();
    await act(async () => void (await new Promise((r) => setTimeout(r, 400))));
    return all.map((el) => el.querySelector('p')?.textContent);
  }

  it.each([
    ['plain, no key', plain, noKey, 2],
    ['plain, no key', plain, noKey, 3],
    ['plain, too slow', plain, tooSlow, 2],
    ['plain, too slow', plain, tooSlow, 3],
    ['under one key, no key', oneKey, noKey, 2],
    ['under one key, no key', oneKey, noKey, 3],
    ['under one key, too slow', oneKey, tooSlow, 2],
    ['under one key, too slow', oneKey, tooSlow, 3],
  ])('all stay signed in, and after a reload: %s (%#)', async (_what, record, set, n) => {
    localStorage.setItem(KEY, JSON.stringify(await record()));
    set();
    const signedIn = Array<string>(n).fill('authenticated|Sam|1234~SAMSE');
    expect(await together(n)).toEqual(signedIn);
    expect(JSON.parse(localStorage.getItem(KEY)!)).toMatchObject({ v: 2 });
    for (const close of mounted.splice(0)) close();
    document.body.replaceChildren();
    expect(await together(n)).toEqual(signedIn);
  });

  it.each([
    ['taken by Canvas', () => {}],
    ['refused by Canvas', () => revoked.push(SAM)],
  ])('go on with what another student signed in with meanwhile, the token of before %s', async (_what, set) => {
    localStorage.setItem(KEY, JSON.stringify(await plain()));
    set();
    slowly(60);
    const all = together(1);
    await new Promise((r) => setTimeout(r, 30));
    const ana = JSON.stringify(await seal({ baseUrl: SCHOOL, token: ANA }));
    localStorage.setItem(KEY, ana);
    expect(await all).toEqual(['authenticated|Ana|1234~ANASE']);
    expect(localStorage.getItem(KEY)).toBe(ana);
    expect(localStorage.getItem(ENDING)).toBeNull();
  });
});

describe('the form after a sign-in that failed', () => {
  it.each([
    ['refused by Canvas', '1234~WRONG', () => {}, () => {}, ''],
    ['no connection', SAM, () => (h.offline = true), () => (h.offline = false), SAM],
    ['the server failing', SAM, () => (h.broken = () => new Response('', { status: 502 })), () => (h.broken = null), SAM],
  ])('%s: has what was typed again', async (_what, token, set, undo, back) => {
    const t = await tab();
    typed = token;
    set();
    act(() => auth.login('school.instructure.com', token, '2027-01-10'));
    await settle();
    undo();
    const { tried } = auth;
    expect({ ...tried }).toEqual({ baseUrl: 'school.instructure.com', token: back, expires: '2027-01-10' });
    expect(kept()).not.toContain('SAMSECRET');
    typed = ANA;
    await t.press('login');
    expect([auth.tried, tried!.token]).toEqual([null, '']);
  });
});

it('the whole app: signs in from the form, and the token is in nothing the page keeps', async () => {
  localStorage.setItem('courseline.welcome', 'done');
  localStorage.setItem('theme', 'light');
  const el = document.createElement('div');
  document.body.append(el);
  const root = createRoot(el);
  mounted.push(() => act(() => root.unmount()));
  await act(async () => root.render(<ThemeProvider><LanguageProvider><MemoryRouter><AuthProvider><PullProvider><App /></PullProvider></AuthProvider></MemoryRouter></LanguageProvider></ThemeProvider>));
  await settle();
  const type = (input: HTMLInputElement, value: string) =>
    act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  await type(el.querySelector('input[placeholder^="https"]')!, SCHOOL);
  const field = el.querySelector<HTMLInputElement>('input[type=password]')!;
  await type(field, SAM);
  await act(async () => el.querySelector('form')!.requestSubmit());
  await settle();
  expect(el.querySelector('input[type=password]')).toBeNull();
  expect(JSON.parse(localStorage.getItem(KEY)!)).toMatchObject({ v: 3 });
  expect(kept() + el.innerHTML).not.toContain('SAMSECRET');
  expect(field.value + field.outerHTML).not.toContain('SECRET'); // React holds on to the last field that had the focus
});
